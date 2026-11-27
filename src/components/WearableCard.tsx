import React, { useState } from 'react';
import {
  Activity,
  Bluetooth,
  BluetoothOff,
  FlaskConical,
  HeartPulse,
  Lock,
  ShieldAlert,
  Watch,
} from 'lucide-react';
import { CRASH_THRESHOLDS, MEDICAL_SAFETY_DISCLAIMER } from '../constants/safety';
import { WearableEvidence } from '../types/safety';

interface WearableCardProps {
  webBluetoothSupported: boolean;
  wearableEvidence: WearableEvidence;
  wearableDeviceName: string | null;
  wearableStatusMsg: string | null;
  hrBaselineAvg: number | null;
  hrSampleCount: number;
  activeProviderKind: 'none' | 'ble' | 'mock';
  onConnectBluetooth: () => Promise<void>;
  onDisconnect: () => Promise<void>;
  onConnectMock: () => Promise<void>;
  onMockNormalHr: () => void;
  onMockSuddenDrop: () => void;
  onMockFlatline: () => void;
  onMockWatchImpact: () => void;
  onMockWristMoving: (moving: boolean) => void;
  onMockDisconnect: () => void;
  onMockNoData: () => void;
}

export const WearableCard: React.FC<WearableCardProps> = ({
  webBluetoothSupported,
  wearableEvidence,
  wearableDeviceName,
  wearableStatusMsg,
  hrBaselineAvg,
  hrSampleCount,
  activeProviderKind,
  onConnectBluetooth,
  onDisconnect,
  onConnectMock,
  onMockNormalHr,
  onMockSuddenDrop,
  onMockFlatline,
  onMockWatchImpact,
  onMockWristMoving,
  onMockDisconnect,
  onMockNoData,
}) => {
  const [showConsentModal, setShowConsentModal] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [showMockControls, setShowMockControls] = useState(false);

  const now = Date.now();
  const lastReadingAt = wearableEvidence.lastReadingAt ?? null;
  const isStaleOrNoData =
    wearableEvidence.connected &&
    (wearableEvidence.lastHeartRate === null ||
      (lastReadingAt !== null && now - lastReadingAt > CRASH_THRESHOLDS.watchStaleReadingMs));

  const lastReadingLabel =
    lastReadingAt !== null
      ? `${Math.max(0, Math.round((now - lastReadingAt) / 1000))}s ago`
      : 'None yet';

  const handleConfirmConsentAndConnect = async () => {
    setShowConsentModal(false);
    setConnecting(true);
    try {
      await onConnectBluetooth();
    } catch {
      // Status message updated by provider listener
    } finally {
      setConnecting(false);
    }
  };

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Optional Smartwatch Companion</span>
            <span aria-hidden="true">·</span>
            <span>In-Memory Only</span>
            {activeProviderKind === 'mock' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 dark:text-amber-400 font-semibold">
                  TEST MODE MOCK WATCH
                </span>
              </>
            )}
          </div>
          <h2 className="mt-1 text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Watch className="w-4 h-4 text-red-600" />
            Smartwatch Heart Rate &amp; Impact Corroboration
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            Optional crash corroboration: phone sensors still trigger alerts normally if no watch is worn. Watch signals alone never start an SOS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {webBluetoothSupported && (
            <>
              {wearableEvidence.connected && activeProviderKind === 'ble' ? (
                <button
                  type="button"
                  onClick={() => void onDisconnect()}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <BluetoothOff className="w-3.5 h-3.5" />
                  Disconnect Watch
                </button>
              ) : (
                <button
                  type="button"
                  disabled={connecting}
                  onClick={() => setShowConsentModal(true)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Bluetooth className="w-3.5 h-3.5" />
                  {connecting ? 'Connecting…' : 'Connect Watch (BLE)'}
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => setShowMockControls((v) => !v)}
            className="min-h-[40px] px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            {showMockControls ? 'Hide Test Simulator' : 'Test Mode: Mock Watch'}
          </button>
        </div>
      </div>

      {/* Feature-detected Web Bluetooth unsupported explanation */}
      {!webBluetoothSupported && (
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2.5">
          <BluetoothOff className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Bluetooth Watch Pairing Unavailable Here:
            </span>{' '}
            This browser (such as iOS Safari or Firefox) does not support the Web Bluetooth GATT Heart Rate API. Live smartwatch pairing is hidden automatically so nothing fails; phone crash detection still works normally. Use Android Chrome or Desktop Chrome for real Bluetooth watches.
          </div>
        </div>
      )}

      {/* Telemetry Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">Connection State</div>
          <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white truncate">
            {wearableEvidence.connected
              ? `Connected${wearableDeviceName ? ` (${wearableDeviceName})` : ''}`
              : wearableEvidence.disconnectedAt
              ? 'Disconnected'
              : 'Not Paired'}
          </div>
        </div>

        <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <HeartPulse className="w-3.5 h-3.5 text-red-600" />
            Live BPM
          </div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {wearableEvidence.lastHeartRate !== null ? (
              <>
                {wearableEvidence.lastHeartRate}{' '}
                <span className="text-xs font-normal text-slate-500">bpm</span>
              </>
            ) : (
              <span className="text-sm font-medium text-slate-500">No data</span>
            )}
          </div>
        </div>

        <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Activity className="w-3.5 h-3.5 text-emerald-600" />
            10m Baseline / Trend
          </div>
          <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white truncate">
            {hrBaselineAvg !== null ? `${hrBaselineAvg} bpm` : '--'} ·{' '}
            <span className="text-xs font-normal text-slate-500">
              {wearableEvidence.heartRateTrend.replace('_', ' ')} ({hrSampleCount})
            </span>
          </div>
        </div>

        <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">Last Reading</div>
          <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white truncate">
            {isStaleOrNoData ? (
              <span className="text-amber-700 dark:text-amber-400">
                No data / watch not worn
              </span>
            ) : (
              lastReadingLabel
            )}
          </div>
        </div>
      </div>

      {wearableStatusMsg && (
        <div className="text-xs text-slate-600 dark:text-slate-300">{wearableStatusMsg}</div>
      )}

      {/* Mock Wearable Test Simulator Panel */}
      {showMockControls && (
        <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-amber-950 dark:text-amber-200">
              TEST MODE · Mock Smartwatch Simulator (Does not trigger SOS by itself)
            </div>
            {wearableEvidence.connected && activeProviderKind === 'mock' ? (
              <button
                type="button"
                onClick={onMockDisconnect}
                className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
              >
                Simulate Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void onConnectMock()}
                className="px-2.5 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
              >
                Connect Mock Watch
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onMockNormalHr}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              Normal HR (78 bpm)
            </button>
            <button
              type="button"
              onClick={onMockSuddenDrop}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 text-xs font-medium text-red-700 dark:text-red-300 cursor-pointer"
            >
              Sudden HR Drop (36 bpm)
            </button>
            <button
              type="button"
              onClick={onMockFlatline}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 text-xs font-medium text-red-700 dark:text-red-300 cursor-pointer"
            >
              Flatline (0 bpm)
            </button>
            <button
              type="button"
              onClick={onMockWatchImpact}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 text-xs font-medium text-red-700 dark:text-red-300 cursor-pointer"
            >
              Watch Impact Now
            </button>
            <button
              type="button"
              onClick={() => onMockWristMoving(true)}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              Wrist Still Moving
            </button>
            <button
              type="button"
              onClick={() => onMockWristMoving(false)}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              No Wrist Movement
            </button>
            <button
              type="button"
              onClick={onMockNoData}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-pointer"
            >
              No Data / Not Worn
            </button>
          </div>
        </div>
      )}

      {/* Privacy & Consent Modal before connecting real smartwatch */}
      {showConsentModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Smartwatch Privacy Consent"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-base">
              <Lock className="w-4 h-4 text-emerald-600" />
              Smartwatch Heart-Rate Privacy Consent
            </div>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <li>
                <strong>In-memory only:</strong> Your 10-minute rolling heart-rate baseline stays strictly in volatile memory on this device and is never written to storage or synced to any server.
              </li>
              <li>
                <strong>Emergency use only:</strong> Only the last heart-rate number and crash decision label are attached if an active SOS alert fires.
              </li>
              <li className="flex items-start gap-1.5 text-amber-800 dark:text-amber-300">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{MEDICAL_SAFETY_DISCLAIMER}</span>
              </li>
            </ul>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowConsentModal(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmConsentAndConnect()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
              >
                I Understand &amp; Connect
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
