import { useCallback, useEffect, useRef, useState } from 'react';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
}

export function useWakeLock(enabled: boolean) {
  const [supported] = useState<boolean>(
    typeof navigator !== 'undefined' && 'wakeLock' in navigator
  );
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  const releaseWakeLock = useCallback(async () => {
    const current = sentinelRef.current;
    sentinelRef.current = null;
    setActive(false);
    if (current && !current.released) {
      try {
        await current.release();
      } catch {
        // Ignore release errors
      }
    }
  }, []);

  const acquireWakeLock = useCallback(async () => {
    if (!supported || !enabled) {
      await releaseWakeLock();
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return;
    }
    if (sentinelRef.current && !sentinelRef.current.released) {
      setActive(true);
      return;
    }
    try {
      const wakeLockApi = (
        navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
        }
      ).wakeLock;
      if (!wakeLockApi) return;

      const sentinel = await wakeLockApi.request('screen');
      sentinelRef.current = sentinel;
      setActive(true);
      setError(null);
      sentinel.addEventListener?.('release', () => {
        setActive(false);
        sentinelRef.current = null;
      });
    } catch {
      setActive(false);
      setError('Screen Wake Lock unavailable on this browser session');
    }
  }, [enabled, releaseWakeLock, supported]);

  useEffect(() => {
    if (enabled) {
      void acquireWakeLock();
    } else {
      void releaseWakeLock();
    }
  }, [enabled, acquireWakeLock, releaseWakeLock]);

  useEffect(() => {
    if (!enabled) return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled, acquireWakeLock]);

  useEffect(() => {
    return () => {
      void releaseWakeLock();
    };
  }, [releaseWakeLock]);

  return {
    supported,
    active,
    error,
  };
}
