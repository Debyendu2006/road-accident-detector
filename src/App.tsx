import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Hospital,
  Moon,
  PhoneCall,
  Settings2,
  Shield,
  Sun,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  COUNTDOWN_SECONDS,
  CRASH_THRESHOLDS,
  MEDICAL_SAFETY_DISCLAIMER,
} from './constants/safety';
import {
  AlertLogEntry,
  AppTab,
  BuildChecklistState,
  CrashDetectionSignals,
  CrashMatrixDecision,
  CustomEmergencyNumber,
  EmergencyContact,
  GeoLocationState,
  MedicalProfile,
  ThemePreference,
  VehicleMode,
  WearableEvidence,
} from './types/safety';
import {
  loadAlertLogs,
  loadBuildChecklist,
  loadContacts,
  loadCustomNumbers,
  loadMedicalProfile,
  loadOnboardingDone,
  loadThemePreference,
  saveAlertLogs,
  saveBuildChecklist,
  saveContacts,
  saveCustomNumbers,
  saveMedicalProfile,
  saveOnboardingDone,
  saveThemePreference,
} from './utils/storage';
import { computeHeartRateTrend } from './utils/crashEngine';
import { useWakeLock } from './hooks/useWakeLock';
import {
  MockWearableProvider,
  WebBluetoothHeartRateProvider,
  WearableProvider,
  isWebBluetoothSupported,
} from './services/wearable';
import { DriveMonitorView } from './components/DriveMonitorView';
import { HospitalMapView } from './components/HospitalMapView';
import { ContactsMedicalView } from './components/ContactsMedicalView';
import { BuildGuideView } from './components/BuildGuideView';
import { CountdownOverlay } from './components/CountdownOverlay';
import { OnboardingWizard } from './components/OnboardingWizard';
import { PWAInstallButton } from './components/PWAInstallButton';

const INITIAL_ACQUIRING_LOCATION: GeoLocationState = {
  lat: 20.5937,
  lng: 78.9629,
  accuracyMeters: null,
  speedKmh: null,
  source: 'acquiring',
  label: 'Acquiring live GPS…',
};

const EMPTY_WEARABLE_EVIDENCE: WearableEvidence = {
  connected: false,
  lastHeartRate: null,
  heartRateTrend: 'unknown',
  watchImpactAt: null,
  watchStillMoving: null,
  disconnectedAt: null,
  lastReadingAt: null,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('monitor');
  const [theme, setTheme] = useState<ThemePreference>(() => loadThemePreference());

  const [contacts, setContacts] = useState<EmergencyContact[]>(() => loadContacts());
  const [customNumbers, setCustomNumbers] = useState<CustomEmergencyNumber[]>(() =>
    loadCustomNumbers()
  );
  const [medicalProfile, setMedicalProfile] = useState<MedicalProfile>(() => loadMedicalProfile());
  const [alertLogs, setAlertLogs] = useState<AlertLogEntry[]>(() => loadAlertLogs());
  const [checklist, setChecklist] = useState<BuildChecklistState>(() => loadBuildChecklist());
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => !loadOnboardingDone());

  const canArmDrivingMode = contacts.length > 0;
  const [drivingModeRequested, setDrivingModeRequested] = useState<boolean>(
    () => loadContacts().length > 0
  );
  const drivingMode = canArmDrivingMode && drivingModeRequested;
  const [vehicleMode, setVehicleMode] = useState<VehicleMode>('car');

  const { active: wakeLockActive, supported: wakeLockSupported } = useWakeLock(drivingMode);

  const [location, setLocation] = useState<GeoLocationState>(INITIAL_ACQUIRING_LOCATION);
  const [liveGpsActive, setLiveGpsActive] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(true);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const gpsWatchIdRef = useRef<number | null>(null);

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Stage C: In-memory Wearable & 10-minute rolling HR baseline (never written to disk)
  const webBluetoothSupported = isWebBluetoothSupported();
  const [wearableEvidence, setWearableEvidence] =
    useState<WearableEvidence>(EMPTY_WEARABLE_EVIDENCE);
  const [wearableDeviceName, setWearableDeviceName] = useState<string | null>(null);
  const [wearableStatusMsg, setWearableStatusMsg] = useState<string | null>(null);
  const [activeProviderKind, setActiveProviderKind] = useState<'none' | 'ble' | 'mock'>('none');
  const [hrBaselineAvg, setHrBaselineAvg] = useState<number | null>(null);
  const [hrSampleCount, setHrSampleCount] = useState<number>(0);

  const hrHistoryRef = useRef<Array<{ bpm: number; timestamp: number }>>([]);
  const activeProviderRef = useRef<WearableProvider | null>(null);
  const mockProviderRef = useRef<MockWearableProvider | null>(null);
  const unsubscribersRef = useRef<Array<() => void>>([]);

  const [countdownState, setCountdownState] = useState<{
    open: boolean;
    initialDispatched: boolean;
    isTestMode: boolean;
    triggerLabel: string;
    triggerType: 'Crash Sensor' | 'Bike Fall' | 'Manual SOS' | 'Test Simulation';
    signals: CrashDetectionSignals | null;
    matrixDecision: CrashMatrixDecision | null;
  }>({
    open: false,
    initialDispatched: false,
    isTestMode: false,
    triggerLabel: 'Manual SOS',
    triggerType: 'Manual SOS',
    signals: null,
    matrixDecision: null,
  });

  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  const cleanupWearableListeners = useCallback(() => {
    unsubscribersRef.current.forEach((fn) => fn());
    unsubscribersRef.current = [];
  }, []);

  const attachProvider = useCallback(
    (provider: WearableProvider, kind: 'ble' | 'mock') => {
      cleanupWearableListeners();
      activeProviderRef.current = provider;
      setActiveProviderKind(kind);

      const unsubHr = provider.onHeartRate((reading) => {
        const now = reading.timestamp || Date.now();
        const cutoff = now - CRASH_THRESHOLDS.hrBaselineWindowMs;
        const nextHistory = [
          ...hrHistoryRef.current.filter((item) => item.timestamp >= cutoff),
          { bpm: reading.bpm, timestamp: now },
        ];
        hrHistoryRef.current = nextHistory;

        const avg = Math.round(
          nextHistory.reduce((sum, item) => sum + item.bpm, 0) / Math.max(1, nextHistory.length)
        );
        setHrBaselineAvg(avg);
        setHrSampleCount(nextHistory.length);

        const trend = computeHeartRateTrend(reading.bpm, nextHistory.slice(0, -1));
        setWearableEvidence((prev) => ({
          ...prev,
          lastHeartRate: reading.bpm,
          heartRateTrend: trend,
          lastReadingAt: now,
        }));
      });

      const unsubStatus = provider.onStatusChange((status) => {
        setWearableDeviceName(status.deviceName);
        setWearableStatusMsg(status.message || null);
        setWearableEvidence((prev) => ({
          ...prev,
          connected: status.connected,
          disconnectedAt: status.disconnectedAt,
        }));
      });

      const unsubs = [unsubHr, unsubStatus];

      if (provider.onWatchTelemetry) {
        const unsubTelemetry = provider.onWatchTelemetry((telemetry) => {
          setWearableEvidence((prev) => ({
            ...prev,
            ...(telemetry.watchImpactAt !== undefined
              ? { watchImpactAt: telemetry.watchImpactAt }
              : {}),
            ...(telemetry.watchStillMoving !== undefined
              ? { watchStillMoving: telemetry.watchStillMoving }
              : {}),
            ...(telemetry.simulatedTrend !== undefined && telemetry.simulatedTrend !== null
              ? {
                  heartRateTrend: telemetry.simulatedTrend,
                  lastHeartRate:
                    telemetry.simulatedTrend === 'unknown' ? null : prev.lastHeartRate,
                }
              : {}),
          }));
        });
        unsubs.push(unsubTelemetry);
      }

      unsubscribersRef.current = unsubs;
    },
    [cleanupWearableListeners]
  );

  const handleConnectBluetooth = useCallback(async () => {
    if (activeProviderRef.current) {
      await activeProviderRef.current.disconnect().catch(() => {});
    }
    const bleProvider = new WebBluetoothHeartRateProvider();
    attachProvider(bleProvider, 'ble');
    await bleProvider.connect();
  }, [attachProvider]);

  const handleDisconnectWearable = useCallback(async () => {
    if (activeProviderRef.current) {
      await activeProviderRef.current.disconnect().catch(() => {});
    }
    cleanupWearableListeners();
    activeProviderRef.current = null;
    setActiveProviderKind('none');
    setWearableEvidence((prev) => ({
      ...prev,
      connected: false,
      disconnectedAt: Date.now(),
    }));
  }, [cleanupWearableListeners]);

  const handleConnectMockWatch = useCallback(async () => {
    if (activeProviderRef.current) {
      await activeProviderRef.current.disconnect().catch(() => {});
    }
    const mock = new MockWearableProvider();
    mockProviderRef.current = mock;
    attachProvider(mock, 'mock');
    await mock.connect();
  }, [attachProvider]);

  const ensureMockConnected = useCallback(async () => {
    if (!mockProviderRef.current || activeProviderKind !== 'mock') {
      await handleConnectMockWatch();
    }
  }, [activeProviderKind, handleConnectMockWatch]);

  useEffect(() => {
    return () => {
      cleanupWearableListeners();
      void activeProviderRef.current?.disconnect().catch(() => {});
    };
  }, [cleanupWearableListeners]);

  const startLiveGpsWatch = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation unavailable in this browser');
      setGpsLoading(false);
      setLocation((prev) => ({
        ...prev,
        speedKmh: null,
        source: 'fallback',
        label: 'GPS unavailable · select city',
      }));
      return;
    }

    if (gpsWatchIdRef.current !== null) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }

    setGpsLoading(true);
    setGpsError(null);
    setLiveGpsActive(true);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const speedKmh =
          typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
            ? Math.round(pos.coords.speed * 3.6)
            : null;
        setLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy),
          speedKmh,
          source: 'gps',
          label: 'Live Device GPS',
        });
        setGpsLoading(false);
      },
      (err) => {
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? 'Allow Location permission in browser for real GPS'
            : 'Unable to lock GPS fix'
        );
        setGpsLoading(false);
        setLiveGpsActive(false);
        setLocation((prev) =>
          prev.source === 'gps'
            ? prev
            : { ...prev, speedKmh: null, source: 'fallback', label: 'Location permission needed' }
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );

    gpsWatchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const speedKmh =
          typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
            ? Math.round(pos.coords.speed * 3.6)
            : null;
        const nextLat = pos.coords.latitude;
        const nextLng = pos.coords.longitude;
        const nextAccuracy = Math.round(pos.coords.accuracy);

        setLocation((prev) => {
          const movedEnough =
            prev.source !== 'gps' ||
            Math.abs(prev.lat - nextLat) > 0.0001 ||
            Math.abs(prev.lng - nextLng) > 0.0001 ||
            prev.speedKmh !== speedKmh;
          if (!movedEnough) {
            return prev;
          }
          return {
            lat: nextLat,
            lng: nextLng,
            accuracyMeters: nextAccuracy,
            speedKmh,
            source: 'gps',
            label: 'Live Device GPS',
          };
        });
        setGpsLoading(false);
        setGpsError(null);
      },
      () => {
        // Keep last valid GPS position if watch drops transiently
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
    );
  }, []);

  const requestSingleLocationForOnboarding = useCallback((): Promise<{
    granted: boolean;
    message: string;
  }> => {
    return new Promise((resolve) => {
      if (!('geolocation' in navigator)) {
        resolve({
          granted: false,
          message: 'Geolocation API is not supported on this browser.',
        });
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const speedKmh =
            typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
              ? Math.round(pos.coords.speed * 3.6)
              : null;
          setLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyMeters: Math.round(pos.coords.accuracy),
            speedKmh,
            source: 'gps',
            label: 'Live Device GPS',
          });
          setGpsError(null);
          setGpsLoading(false);
          startLiveGpsWatch();
          resolve({
            granted: true,
            message: `GPS locked (±${Math.round(pos.coords.accuracy)}m accuracy).`,
          });
        },
        (err) => {
          const deniedMsg =
            err.code === err.PERMISSION_DENIED
              ? 'Location access was denied. Enable Location for this site in your browser settings so emergency coordinates and nearby hospitals work accurately.'
              : 'Could not lock GPS right now. You can retry outdoors or select a city fallback on the map.';
          setGpsError(deniedMsg);
          setGpsLoading(false);
          resolve({ granted: false, message: deniedMsg });
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });
  }, [startLiveGpsWatch]);

  // Always acquire the user's real GPS location on app open
  useEffect(() => {
    startLiveGpsWatch();
    return () => {
      if (gpsWatchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      }
    };
  }, [startLiveGpsWatch]);

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    saveThemePreference(theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#020617' : '#0F172A');
    }
  }, [theme]);

  useEffect(() => {
    const handleQuotaExceeded = () => setGmpQuotaExceeded(true);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const appendLog = useCallback((entry: Omit<AlertLogEntry, 'id' | 'timestamp'>) => {
    const next: AlertLogEntry = {
      ...entry,
      id: `log-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    };
    setAlertLogs((prev) => {
      const updated = [next, ...prev].slice(0, 25);
      saveAlertLogs(updated);
      return updated;
    });
  }, []);

  const toggleLiveGpsWatch = useCallback(() => {
    if (liveGpsActive) {
      if (gpsWatchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        gpsWatchIdRef.current = null;
      }
      setLiveGpsActive(false);
      setGpsLoading(false);
      return;
    }
    startLiveGpsWatch();
  }, [liveGpsActive, startLiveGpsWatch]);

  const handleSelectPresetLocation = useCallback((nextLoc: GeoLocationState) => {
    if (gpsWatchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
    setLiveGpsActive(false);
    setGpsLoading(false);
    setGpsError(null);
    setLocation(nextLoc);
  }, []);

  const handleSaveContacts = (next: EmergencyContact[]) => {
    setContacts(next);
    saveContacts(next);
    if (next.length === 0) {
      setDrivingModeRequested(false);
    }
  };

  const handleSaveCustomNumbers = (next: CustomEmergencyNumber[]) => {
    setCustomNumbers(next);
    saveCustomNumbers(next);
  };

  const handleSaveMedical = (next: MedicalProfile) => {
    setMedicalProfile(next);
    saveMedicalProfile(next);
  };

  const handleToggleChecklist = (taskId: string) => {
    setChecklist((prev) => {
      const next = { ...prev, [taskId]: !prev[taskId] };
      saveBuildChecklist(next);
      return next;
    });
  };

  const handleCrashDetected = useCallback(
    (
      signals: CrashDetectionSignals,
      triggerType: 'Crash Sensor' | 'Bike Fall' | 'Test Simulation',
      matrixDecision: CrashMatrixDecision,
      isTestMode: boolean
    ) => {
      setCountdownState({
        open: true,
        initialDispatched: false,
        isTestMode,
        triggerLabel: isTestMode ? 'TEST MODE Simulation' : triggerType,
        triggerType,
        signals,
        matrixDecision,
      });
    },
    []
  );

  const handleFalseAlarmFiltered = useCallback(
    (signals: CrashDetectionSignals, isTestMode: boolean) => {
      appendLog({
        triggerType: isTestMode ? 'Test Simulation' : 'False Alarm Filtered',
        outcome: 'Filtered',
        summary: signals.reason,
        coordinates: { lat: location.lat, lng: location.lng },
      });
    },
    [appendLog, location.lat, location.lng]
  );

  const handleManualSos = () => {
    setCountdownState({
      open: true,
      initialDispatched: false,
      isTestMode: false,
      triggerLabel: 'Manual SOS Button',
      triggerType: 'Manual SOS',
      signals: null,
      matrixDecision: null,
    });
  };

  const handleImmediateSos = () => {
    setCountdownState({
      open: true,
      initialDispatched: true,
      isTestMode: false,
      triggerLabel: 'Immediate SOS (Hold)',
      triggerType: 'Manual SOS',
      signals: null,
      matrixDecision: null,
    });
  };

  const handleCancelOk = () => {
    if (!countdownState.initialDispatched) {
      appendLog({
        triggerType: countdownState.triggerType,
        outcome: 'Cancelled by User',
        decisionLabel: countdownState.matrixDecision?.decisionLabel,
        lastHeartRate: countdownState.matrixDecision?.lastHeartRate ?? null,
        summary: `User tapped "I'm OK" during ${
          countdownState.matrixDecision?.countdownSeconds ?? COUNTDOWN_SECONDS
        }-second countdown.`,
        coordinates: { lat: location.lat, lng: location.lng },
      });
    }
    setCountdownState((prev) => ({ ...prev, open: false }));
  };

  const handleAlertDispatched = useCallback(
    (summaryNote: string) => {
      appendLog({
        triggerType: countdownState.triggerType,
        outcome: countdownState.isTestMode ? 'Simulated' : 'Dispatched',
        decisionLabel: countdownState.matrixDecision?.decisionLabel,
        lastHeartRate: countdownState.matrixDecision?.lastHeartRate ?? null,
        summary: summaryNote,
        coordinates: { lat: location.lat, lng: location.lng },
      });
    },
    [
      appendLog,
      countdownState.isTestMode,
      countdownState.matrixDecision,
      countdownState.triggerType,
      location.lat,
      location.lng,
    ]
  );

  const handleImOkFollowUpSent = useCallback(
    (summaryNote: string) => {
      appendLog({
        triggerType: countdownState.triggerType,
        outcome: 'Safe Follow-Up Sent',
        decisionLabel: countdownState.matrixDecision?.decisionLabel,
        lastHeartRate: countdownState.matrixDecision?.lastHeartRate ?? null,
        summary: summaryNote,
        coordinates: { lat: location.lat, lng: location.lng },
      });
    },
    [
      appendLog,
      countdownState.matrixDecision,
      countdownState.triggerType,
      location.lat,
      location.lng,
    ]
  );

  const navItems: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: 'monitor', label: 'Drive Monitor', icon: <Shield className="w-4 h-4" /> },
    { id: 'hospitals', label: 'Hospital Map', icon: <Hospital className="w-4 h-4" /> },
    { id: 'contacts', label: 'Contacts & ID', icon: <Users className="w-4 h-4" /> },
    { id: 'guide', label: 'Build Guide', icon: <BookOpen className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      {/* Tier 2 Google Maps Demo Quota Notice */}
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 dark:bg-amber-950/80 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 dark:text-amber-200 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('monitor')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            RoadGuard SOS
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                    active
                      ? 'text-slate-900 dark:text-white border-red-600 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowOnboarding(true)}
              aria-label="Run safety setup wizard"
              title="Safety setup wizard"
              className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Setup</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleManualSos}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              Trigger SOS
            </button>
          </div>
        </div>
      </header>

      {/* Offline Status Banner */}
      {!isOnline && (
        <div
          role="status"
          className="bg-amber-50 dark:bg-amber-950/70 border-b border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-100 px-4 py-2 text-xs font-medium flex items-center justify-center gap-2"
        >
          <WifiOff className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
          <span>
            Offline Mode — Cached SOS tools, SMS composer fallback, and India 112/108 dialing remain ready.
          </span>
        </div>
      )}

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-10 space-y-6">
        {activeTab === 'monitor' && (
          <>
            <PWAInstallButton onOpenApkGuide={() => setActiveTab('guide')} />
            <DriveMonitorView
              drivingMode={drivingMode}
              canArmDrivingMode={canArmDrivingMode}
              onRequireContactForDriveMode={() => setActiveTab('contacts')}
              onToggleDrivingMode={setDrivingModeRequested}
              vehicleMode={vehicleMode}
              onChangeVehicleMode={setVehicleMode}
              location={location}
              liveGpsActive={liveGpsActive}
              onToggleLiveGps={toggleLiveGpsWatch}
              gpsLoading={gpsLoading}
              gpsError={gpsError}
              wakeLockActive={wakeLockActive}
              wakeLockSupported={wakeLockSupported}
              alertLogs={alertLogs}
              isDark={theme === 'dark'}
              webBluetoothSupported={webBluetoothSupported}
              wearableEvidence={wearableEvidence}
              wearableDeviceName={wearableDeviceName}
              wearableStatusMsg={wearableStatusMsg}
              hrBaselineAvg={hrBaselineAvg}
              hrSampleCount={hrSampleCount}
              activeProviderKind={activeProviderKind}
              onConnectBluetooth={handleConnectBluetooth}
              onDisconnectWearable={handleDisconnectWearable}
              onConnectMockWatch={handleConnectMockWatch}
              onMockNormalHr={() => {
                void ensureMockConnected().then(() => mockProviderRef.current?.simulateNormalHr());
              }}
              onMockSuddenDrop={() => {
                void ensureMockConnected().then(() =>
                  mockProviderRef.current?.simulateSuddenHrDrop()
                );
              }}
              onMockFlatline={() => {
                void ensureMockConnected().then(() => mockProviderRef.current?.simulateFlatline());
              }}
              onMockWatchImpact={() => {
                void ensureMockConnected().then(() =>
                  mockProviderRef.current?.simulateWatchImpact()
                );
              }}
              onMockWristMoving={(moving) => {
                void ensureMockConnected().then(() =>
                  mockProviderRef.current?.simulateWristMoving(moving)
                );
              }}
              onMockDisconnect={() => {
                void mockProviderRef.current?.disconnect();
              }}
              onMockNoData={() => {
                void ensureMockConnected().then(() => mockProviderRef.current?.simulateNoData());
              }}
              onCrashDetected={handleCrashDetected}
              onFalseAlarmFiltered={handleFalseAlarmFiltered}
              onManualSos={handleManualSos}
              onImmediateSos={handleImmediateSos}
            />
          </>
        )}

        {activeTab === 'hospitals' && (
          <HospitalMapView
            location={location}
            onSelectPresetLocation={handleSelectPresetLocation}
            onRequestLiveGps={startLiveGpsWatch}
            gpsLoading={gpsLoading}
          />
        )}

        {activeTab === 'contacts' && (
          <ContactsMedicalView
            contacts={contacts}
            onSaveContacts={handleSaveContacts}
            customNumbers={customNumbers}
            onSaveCustomNumbers={handleSaveCustomNumbers}
            medicalProfile={medicalProfile}
            onSaveMedicalProfile={handleSaveMedical}
            location={location}
          />
        )}

        {activeTab === 'guide' && (
          <BuildGuideView checklist={checklist} onToggleTask={handleToggleChecklist} />
        )}
      </main>

      {/* Desktop Footer Disclaimer */}
      <footer className="hidden md:block border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-4 px-6">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>
            {MEDICAL_SAFETY_DISCLAIMER} Does not replace official 112 emergency services.
          </span>
          <span>Never test with real crashes or auto-dial 112 during testing.</span>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 h-14"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                active
                  ? 'text-red-600 dark:text-red-400 font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-[76px]">{item.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </nav>

      {/* First-Launch Step-by-Step Setup Wizard */}
      {showOnboarding && (
        <OnboardingWizard
          contacts={contacts}
          onSaveContacts={handleSaveContacts}
          medicalProfile={medicalProfile}
          onSaveMedicalProfile={handleSaveMedical}
          onRequestLocation={requestSingleLocationForOnboarding}
          onComplete={() => {
            saveOnboardingDone(true);
            setShowOnboarding(false);
            if (contacts.length > 0) {
              setDrivingModeRequested(true);
            }
          }}
        />
      )}

      {/* Fullscreen Crash Countdown Overlay */}
      {countdownState.open && (
        <CountdownOverlay
          triggerLabel={countdownState.triggerLabel}
          initialDispatched={countdownState.initialDispatched}
          isTestMode={countdownState.isTestMode}
          signals={countdownState.signals}
          matrixDecision={countdownState.matrixDecision}
          contacts={contacts}
          customNumbers={customNumbers}
          medicalProfile={medicalProfile}
          location={location}
          isOnline={isOnline}
          onCancelOk={handleCancelOk}
          onAlertDispatched={handleAlertDispatched}
          onImOkFollowUpSent={handleImOkFollowUpSent}
          onOpenHospitals={() => {
            setCountdownState((prev) => ({ ...prev, open: false }));
            setActiveTab('hospitals');
          }}
        />
      )}
    </div>
  );
}
