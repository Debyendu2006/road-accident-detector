# RoadGuard SOS — Full Source Code Export for AI Technical Review

Generated directly from the working Vite + React + TypeScript + Tailwind CSS + Google Maps Platform codebase.

## `package.json`

```json
{
  "name": "react-example",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite --port=3000 --host=0.0.0.0",
    "build": "vite build",
    "preview": "vite preview",
    "clean": "rm -rf dist server.js",
    "lint": "tsc --noEmit"
  },
  "dependencies": {
    "@google/genai": "^2.4.0",
    "@tailwindcss/vite": "^4.3.3",
    "@types/google.maps": "^3.66.10",
    "@vis.gl/react-google-maps": "^1.10.2",
    "@vitejs/plugin-react": "^6.1.1",
    "dotenv": "^17.2.3",
    "express": "^4.21.2",
    "lucide-react": "^0.546.0",
    "motion": "^12.23.24",
    "react": "^19.0.1",
    "react-dom": "^19.0.1",
    "vite": "^8.3.0"
  },
  "devDependencies": {
    "@types/node": "^22.14.0",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "autoprefixer": "^10.4.21",
    "esbuild": "^0.25.0",
    "tailwindcss": "^4.3.3",
    "tsx": "^4.21.0",
    "typescript": "^7.0.2",
    "@types/express": "^4.17.21"
  }
}

```

## `index.html`

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>RoadGuard SOS — Crash Detection & Emergency Response</title>
    <meta
      name="description"
      content="Automated crash detection, 30-second emergency countdown, medical ID, SMS location alerts, and nearby hospital finder for drivers and riders."
    />
    <meta property="og:title" content="RoadGuard SOS — Crash Detection & Emergency Response" />
    <meta
      property="og:description"
      content="Automated crash detection, 30-second emergency countdown, medical ID, SMS location alerts, and nearby hospital finder for drivers and riders."
    />
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..700;1,9..40,400..700&family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap"
      rel="stylesheet"
    />
  </head>
  <body class="bg-slate-50 text-slate-900 antialiased selection:bg-red-100 selection:text-red-900">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>

```

## `src/main.tsx`

```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Tier 1 Google Maps Platform quota & auth failure handler
(window as Window & { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

```

## `src/App.tsx`

```tsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Hospital, PhoneCall, Shield, Users } from 'lucide-react';
import {
  AlertLogEntry,
  AppTab,
  BuildChecklistState,
  CrashDetectionSignals,
  CustomEmergencyNumber,
  EmergencyContact,
  GeoLocationState,
  MedicalProfile,
  VehicleMode,
} from './types/safety';
import {
  loadAlertLogs,
  loadBuildChecklist,
  loadContacts,
  loadCustomNumbers,
  loadMedicalProfile,
  saveAlertLogs,
  saveBuildChecklist,
  saveContacts,
  saveCustomNumbers,
  saveMedicalProfile,
} from './utils/storage';
import { DriveMonitorView } from './components/DriveMonitorView';
import { HospitalMapView } from './components/HospitalMapView';
import { ContactsMedicalView } from './components/ContactsMedicalView';
import { BuildGuideView } from './components/BuildGuideView';
import { CountdownOverlay } from './components/CountdownOverlay';

const INITIAL_ACQUIRING_LOCATION: GeoLocationState = {
  lat: 20.5937,
  lng: 78.9629,
  accuracyMeters: null,
  speedKmh: 0,
  source: 'acquiring',
  label: 'Acquiring live GPS…',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('monitor');
  const [drivingMode, setDrivingMode] = useState(true);
  const [vehicleMode, setVehicleMode] = useState<VehicleMode>('car');

  const [location, setLocation] = useState<GeoLocationState>(INITIAL_ACQUIRING_LOCATION);
  const [liveGpsActive, setLiveGpsActive] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(true);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const gpsWatchIdRef = useRef<number | null>(null);

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [contacts, setContacts] = useState<EmergencyContact[]>(() => loadContacts());
  const [customNumbers, setCustomNumbers] = useState<CustomEmergencyNumber[]>(() =>
    loadCustomNumbers()
  );
  const [medicalProfile, setMedicalProfile] = useState<MedicalProfile>(() => loadMedicalProfile());
  const [alertLogs, setAlertLogs] = useState<AlertLogEntry[]>(() => loadAlertLogs());
  const [checklist, setChecklist] = useState<BuildChecklistState>(() => loadBuildChecklist());

  const [countdownState, setCountdownState] = useState<{
    open: boolean;
    initialDispatched: boolean;
    triggerLabel: string;
    triggerType: 'Crash Sensor' | 'Bike Fall' | 'Manual SOS';
    signals: CrashDetectionSignals | null;
  }>({
    open: false,
    initialDispatched: false,
    triggerLabel: 'Manual SOS',
    triggerType: 'Manual SOS',
    signals: null,
  });

  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  const startLiveGpsWatch = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation unavailable in this browser');
      setGpsLoading(false);
      setLocation((prev) => ({
        ...prev,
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
            : 0;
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
            : { ...prev, source: 'fallback', label: 'Location permission needed' }
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );

    gpsWatchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const speedKmh =
          typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
            ? Math.round(pos.coords.speed * 3.6)
            : 0;
        setLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy),
          speedKmh,
          source: 'gps',
          label: 'Live Device GPS',
        });
        setGpsLoading(false);
        setGpsError(null);
      },
      () => {
        // Keep last valid GPS position if watch drops transiently
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 12000 }
    );
  }, []);

  // Always acquire the user's real GPS location immediately on app open
  useEffect(() => {
    startLiveGpsWatch();
    return () => {
      if (gpsWatchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      }
    };
  }, [startLiveGpsWatch]);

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

  const appendLog = useCallback(
    (entry: Omit<AlertLogEntry, 'id' | 'timestamp'>) => {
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
    },
    []
  );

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

  const handleSaveContacts = (next: EmergencyContact[]) => {
    setContacts(next);
    saveContacts(next);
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
    (signals: CrashDetectionSignals, triggerType: 'Crash Sensor' | 'Bike Fall') => {
      setCountdownState({
        open: true,
        initialDispatched: false,
        triggerLabel: triggerType,
        triggerType,
        signals,
      });
    },
    []
  );

  const handleFalseAlarmFiltered = useCallback(
    (signals: CrashDetectionSignals) => {
      appendLog({
        triggerType: 'False Alarm Filtered',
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
      triggerLabel: 'Manual SOS Button',
      triggerType: 'Manual SOS',
      signals: null,
    });
  };

  const handleImmediateSos = () => {
    setCountdownState({
      open: true,
      initialDispatched: true,
      triggerLabel: 'Immediate SOS (Hold)',
      triggerType: 'Manual SOS',
      signals: null,
    });
  };

  const handleCancelOk = () => {
    if (!countdownState.initialDispatched) {
      appendLog({
        triggerType: countdownState.triggerType,
        outcome: 'Cancelled by User',
        summary: 'User tapped "I\'m OK" during 30-second countdown.',
        coordinates: { lat: location.lat, lng: location.lng },
      });
    }
    setCountdownState((prev) => ({ ...prev, open: false }));
  };

  const handleAlertDispatched = useCallback(() => {
    appendLog({
      triggerType: countdownState.triggerType,
      outcome: 'Dispatched',
      summary: `Prepared SMS & WhatsApp location packet for ${contacts.filter((c) => c.smsEnabled).length} contacts.`,
      coordinates: { lat: location.lat, lng: location.lng },
    });
  }, [appendLog, countdownState.triggerType, contacts, location.lat, location.lng]);

  const navItems: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: 'monitor', label: 'Drive Monitor', icon: <Shield className="w-4 h-4" /> },
    { id: 'hospitals', label: 'Hospital Map', icon: <Hospital className="w-4 h-4" /> },
    { id: 'contacts', label: 'Contacts & ID', icon: <Users className="w-4 h-4" /> },
    { id: 'guide', label: 'Build Guide', icon: <BookOpen className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Tier 2 Google Maps Demo Quota Notice */}
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('monitor')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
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
                      ? 'text-slate-900 border-red-600 font-semibold'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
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

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-10">
        {activeTab === 'monitor' && (
          <DriveMonitorView
            drivingMode={drivingMode}
            onToggleDrivingMode={setDrivingMode}
            vehicleMode={vehicleMode}
            onChangeVehicleMode={setVehicleMode}
            location={location}
            liveGpsActive={liveGpsActive}
            onToggleLiveGps={toggleLiveGpsWatch}
            gpsLoading={gpsLoading}
            gpsError={gpsError}
            alertLogs={alertLogs}
            onCrashDetected={handleCrashDetected}
            onFalseAlarmFiltered={handleFalseAlarmFiltered}
            onManualSos={handleManualSos}
            onImmediateSos={handleImmediateSos}
          />
        )}

        {activeTab === 'hospitals' && (
          <HospitalMapView
            location={location}
            onSelectPresetLocation={setLocation}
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
      <footer className="hidden md:block border-t border-slate-200 bg-white py-4 px-6">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>
            RoadGuard SOS · Interactive safety companion &amp; prototype. Does not replace built-in Pixel/iPhone crash detection or official 112 emergency services.
          </span>
          <span>
            Never test with real crashes or auto-dial 112 during testing.
          </span>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 h-14"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                active ? 'text-red-600 font-semibold' : 'text-slate-600'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-[76px]">{item.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </nav>

      {/* Fullscreen 30-Second Crash Countdown Overlay */}
      {countdownState.open && (
        <CountdownOverlay
          triggerLabel={countdownState.triggerLabel}
          initialDispatched={countdownState.initialDispatched}
          signals={countdownState.signals}
          contacts={contacts}
          customNumbers={customNumbers}
          medicalProfile={medicalProfile}
          location={location}
          isOnline={isOnline}
          onCancelOk={handleCancelOk}
          onAlertDispatched={handleAlertDispatched}
          onOpenHospitals={() => {
            setCountdownState((prev) => ({ ...prev, open: false }));
            setActiveTab('hospitals');
          }}
        />
      )}
    </div>
  );
}

```

## `src/types/safety.ts`

```tsx
export type AppTab = 'monitor' | 'hospitals' | 'contacts' | 'guide';

export type VehicleMode = 'car' | 'bike';

export interface EmergencyContact {
  id: string;
  name: string;
  relation: string;
  phone: string;
  smsEnabled: boolean;
  isPrimary: boolean;
}

export interface CustomEmergencyNumber {
  id: string;
  label: string;
  number: string;
  worksWithoutRecharge: boolean;
}

export interface MedicalProfile {
  fullName: string;
  bloodGroup: 'O+' | 'O-' | 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'Unknown';
  allergies: string;
  medications: string;
  conditions: string;
  organDonor: boolean;
  emergencyNotes: string;
}

export interface GeoLocationState {
  lat: number;
  lng: number;
  accuracyMeters: number | null;
  speedKmh: number;
  source: 'gps' | 'acquiring' | 'fallback';
  label: string;
}

export interface SensorSample {
  timestamp: number;
  accelG: number;
  speedKmh: number;
  rollDeg: number;
}

export interface CrashDetectionSignals {
  impactDetected: boolean;
  impactPeakG: number;
  sharpSpeedDrop: boolean;
  preImpactSpeedKmh: number;
  postImpactSpeedKmh: number;
  rotationOrStillness: boolean;
  rollAngleDeg: number;
  confidenceLabel: 'Normal' | 'Transient Jolt Filtered' | 'Crash Confirmed';
  reason: string;
}

export interface AlertLogEntry {
  id: string;
  timestamp: string;
  triggerType: 'Crash Sensor' | 'Bike Fall' | 'Manual SOS' | 'False Alarm Filtered';
  outcome: 'Dispatched' | 'Cancelled by User' | 'Filtered';
  summary: string;
  coordinates: { lat: number; lng: number };
}

export interface BuildChecklistState {
  [taskId: string]: boolean;
}

```

## `src/utils/crashEngine.ts`

```tsx
import {
  CrashDetectionSignals,
  EmergencyContact,
  MedicalProfile,
  SensorSample,
  VehicleMode,
} from '../types/safety';

export const CRASH_THRESHOLDS = {
  carImpactG: 4.0,
  bikeImpactG: 3.5,
  minPreImpactSpeedKmh: 25,
  minSpeedDropKmh: 20,
  bikeFallRollDeg: 55,
};

export function evaluateCrashSignals(params: {
  vehicleMode: VehicleMode;
  impactPeakG: number;
  preImpactSpeedKmh: number;
  postImpactSpeedKmh: number;
  rollAngleDeg: number;
  sustainedStillnessSec: number;
}): CrashDetectionSignals {
  const {
    vehicleMode,
    impactPeakG,
    preImpactSpeedKmh,
    postImpactSpeedKmh,
    rollAngleDeg,
    sustainedStillnessSec,
  } = params;

  const gLimit = vehicleMode === 'bike' ? CRASH_THRESHOLDS.bikeImpactG : CRASH_THRESHOLDS.carImpactG;
  const impactDetected = impactPeakG >= gLimit;
  const speedDrop = preImpactSpeedKmh - postImpactSpeedKmh;
  const sharpSpeedDrop =
    preImpactSpeedKmh >= CRASH_THRESHOLDS.minPreImpactSpeedKmh &&
    speedDrop >= CRASH_THRESHOLDS.minSpeedDropKmh &&
    postImpactSpeedKmh <= 8;

  const rotationOrStillness =
    vehicleMode === 'bike'
      ? Math.abs(rollAngleDeg) >= CRASH_THRESHOLDS.bikeFallRollDeg || sustainedStillnessSec >= 2
      : sustainedStillnessSec >= 2;

  if (impactDetected && sharpSpeedDrop && rotationOrStillness) {
    return {
      impactDetected,
      impactPeakG,
      sharpSpeedDrop,
      preImpactSpeedKmh,
      postImpactSpeedKmh,
      rotationOrStillness,
      rollAngleDeg,
      confidenceLabel: 'Crash Confirmed',
      reason:
        vehicleMode === 'bike'
          ? `Peak impact ${impactPeakG.toFixed(1)}g with rapid deceleration from ${Math.round(preImpactSpeedKmh)} km/h and ${Math.round(Math.abs(rollAngleDeg))}° tilt.`
          : `Peak impact ${impactPeakG.toFixed(1)}g with sharp drop from ${Math.round(preImpactSpeedKmh)} km/h to ${Math.round(postImpactSpeedKmh)} km/h.`,
    };
  }

  if (impactPeakG >= 2.0 && (!sharpSpeedDrop || !rotationOrStillness)) {
    return {
      impactDetected,
      impactPeakG,
      sharpSpeedDrop,
      preImpactSpeedKmh,
      postImpactSpeedKmh,
      rotationOrStillness,
      rollAngleDeg,
      confidenceLabel: 'Transient Jolt Filtered',
      reason:
        'Impact spike lacked accompanying sustained speed drop or post-impact stillness (typical of a speed bump or dropped phone).',
    };
  }

  return {
    impactDetected: false,
    impactPeakG,
    sharpSpeedDrop: false,
    preImpactSpeedKmh,
    postImpactSpeedKmh,
    rotationOrStillness: false,
    rollAngleDeg,
    confidenceLabel: 'Normal',
    reason: 'Sensor readings within normal driving envelope.',
  };
}

/**
 * Evaluates a rolling window of real hardware sensor samples (typically 2-4 seconds)
 * to reduce false positives from transient phone drops or potholes.
 */
export function evaluateRollingSensorWindow(
  samples: SensorSample[],
  vehicleMode: VehicleMode
): CrashDetectionSignals | null {
  if (samples.length < 15) return null;

  const recent = samples.slice(-60);
  const splitIdx = Math.max(5, Math.floor(recent.length * 0.6));
  const preWindow = recent.slice(0, splitIdx);
  const postWindow = recent.slice(splitIdx);

  let peakG = 0;
  for (const s of recent) {
    if (s.accelG > peakG) peakG = s.accelG;
  }

  const gLimit = vehicleMode === 'bike' ? CRASH_THRESHOLDS.bikeImpactG : CRASH_THRESHOLDS.carImpactG;
  if (peakG < 2.0) return null;

  const preImpactSpeedKmh = Math.max(...preWindow.map((s) => s.speedKmh));
  const postImpactSpeedKmh =
    postWindow.reduce((sum, s) => sum + s.speedKmh, 0) / Math.max(1, postWindow.length);
  const maxRollDeg = Math.max(...postWindow.map((s) => Math.abs(s.rollDeg)));
  const postPeakAccelDelta = Math.max(...postWindow.map((s) => Math.abs(s.accelG - 1.0)));

  // Sustained stillness if post-impact speed <= 5 km/h and no violent ongoing motion
  const sustainedStillnessSec =
    postImpactSpeedKmh <= 5 && postPeakAccelDelta < 1.2 ? (postWindow.length * 55) / 1000 : 0;

  if (peakG >= gLimit || peakG >= 2.2) {
    return evaluateCrashSignals({
      vehicleMode,
      impactPeakG: peakG,
      preImpactSpeedKmh,
      postImpactSpeedKmh,
      rollAngleDeg: maxRollDeg,
      sustainedStillnessSec,
    });
  }

  return null;
}

export function buildEmergencySmsText(params: {
  profile: MedicalProfile;
  lat: number;
  lng: number;
  triggerLabel: string;
}): string {
  const { profile, lat, lng, triggerLabel } = params;
  const name = profile.fullName.trim() || 'Driver';
  const mapsUrl = `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
  const blood = profile.bloodGroup !== 'Unknown' ? `Blood Group: ${profile.bloodGroup}` : 'Blood Group: Not specified';
  const allergyText = profile.allergies.trim() ? ` | Allergies: ${profile.allergies.trim()}` : '';
  const notesText = profile.emergencyNotes.trim() ? ` | Notes: ${profile.emergencyNotes.trim()}` : '';

  return `EMERGENCY SOS (${triggerLabel}): ${name} needs urgent help. Live location: ${mapsUrl} | ${blood}${allergyText}${notesText}`;
}

export function buildSmsHref(contacts: EmergencyContact[], bodyText: string): string {
  const recipients = contacts
    .filter((c) => c.smsEnabled && c.phone.trim().length > 0)
    .map((c) => c.phone.trim())
    .join(',');
  const encodedBody = encodeURIComponent(bodyText);
  return recipients ? `sms:${recipients}?body=${encodedBody}` : `sms:?body=${encodedBody}`;
}

export function buildWhatsAppFallbackHref(
  contacts: EmergencyContact[],
  bodyText: string
): string | null {
  const primary =
    contacts.find((c) => c.isPrimary && c.phone.trim().length > 0) ??
    contacts.find((c) => c.smsEnabled && c.phone.trim().length > 0);
  if (!primary) return null;
  const digits = primary.phone.replace(/\D/g, '');
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(bodyText)}`;
}

```

## `src/utils/alarmAudio.ts`

```tsx
class EmergencyAlarmController {
  private ctx: AudioContext | null = null;
  private intervalId: number | null = null;
  private active = false;

  public start(muted: boolean): void {
    if (this.active) return;
    this.active = true;

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([450, 200, 450, 200, 450]);
      } catch {
        // Vibration blocked or unsupported
      }
    }

    if (!muted) {
      this.playBeepCycle();
    }

    this.intervalId = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate([350, 150, 350]);
        } catch {
          // Ignore vibration restriction
        }
      }
      if (!muted) {
        this.playBeepCycle();
      }
    }, 1100);
  }

  public setMuted(muted: boolean): void {
    if (!this.active) return;
    this.stop();
    this.start(muted);
  }

  private playBeepCycle(): void {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1180, now + 0.18);
      osc.frequency.setValueAtTime(880, now + 0.36);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.22, now + 0.04);
      gain.gain.setValueAtTime(0.22, now + 0.45);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 0.58);
    } catch {
      // Audio playback blocked by browser policy prior to user gesture
    }
  }

  public stop(): void {
    this.active = false;
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(0);
      } catch {
        // Ignore
      }
    }
  }
}

export const emergencyAlarm = new EmergencyAlarmController();

```

## `src/utils/storage.ts`

```tsx
import {
  AlertLogEntry,
  BuildChecklistState,
  CustomEmergencyNumber,
  EmergencyContact,
  MedicalProfile,
} from '../types/safety';

const KEYS = {
  contacts: 'roadguard_contacts_v1',
  customNumbers: 'roadguard_custom_numbers_v1',
  medical: 'roadguard_medical_v1',
  logs: 'roadguard_alert_logs_v1',
  checklist: 'roadguard_build_checklist_v1',
};

export const DEFAULT_CONTACTS: EmergencyContact[] = [
  {
    id: 'contact-1',
    name: 'Aarav Sharma',
    relation: 'Brother',
    phone: '+91 98765 43210',
    smsEnabled: true,
    isPrimary: true,
  },
  {
    id: 'contact-2',
    name: 'Meera Nair',
    relation: 'Spouse',
    phone: '+91 98111 22334',
    smsEnabled: true,
    isPrimary: false,
  },
];

export const DEFAULT_CUSTOM_NUMBERS: CustomEmergencyNumber[] = [
  {
    id: 'india-112',
    label: 'National Emergency (India)',
    number: '112',
    worksWithoutRecharge: true,
  },
  {
    id: 'india-108',
    label: 'Ambulance / Medical Emergency',
    number: '108',
    worksWithoutRecharge: true,
  },
  {
    id: 'india-100',
    label: 'Police Control Room',
    number: '100',
    worksWithoutRecharge: true,
  },
  {
    id: 'india-1033',
    label: 'National Highway Helpline',
    number: '1033',
    worksWithoutRecharge: true,
  },
];

export const DEFAULT_MEDICAL_PROFILE: MedicalProfile = {
  fullName: 'Rohan Kulkarni',
  bloodGroup: 'O+',
  allergies: 'Penicillin',
  medications: 'None',
  conditions: 'None',
  organDonor: true,
  emergencyNotes: 'Call primary contact first if unresponsive.',
};

export function loadContacts(): EmergencyContact[] {
  try {
    const raw = localStorage.getItem(KEYS.contacts);
    if (!raw) return DEFAULT_CONTACTS;
    const parsed = JSON.parse(raw) as EmergencyContact[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_CONTACTS;
  } catch {
    return DEFAULT_CONTACTS;
  }
}

export function saveContacts(contacts: EmergencyContact[]): void {
  try {
    localStorage.setItem(KEYS.contacts, JSON.stringify(contacts));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCustomNumbers(): CustomEmergencyNumber[] {
  try {
    const raw = localStorage.getItem(KEYS.customNumbers);
    if (!raw) return DEFAULT_CUSTOM_NUMBERS;
    const parsed = JSON.parse(raw) as CustomEmergencyNumber[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_CUSTOM_NUMBERS;
  } catch {
    return DEFAULT_CUSTOM_NUMBERS;
  }
}

export function saveCustomNumbers(numbers: CustomEmergencyNumber[]): void {
  try {
    localStorage.setItem(KEYS.customNumbers, JSON.stringify(numbers));
  } catch {
    // Ignore
  }
}

export function loadMedicalProfile(): MedicalProfile {
  try {
    const raw = localStorage.getItem(KEYS.medical);
    if (!raw) return DEFAULT_MEDICAL_PROFILE;
    return { ...DEFAULT_MEDICAL_PROFILE, ...(JSON.parse(raw) as Partial<MedicalProfile>) };
  } catch {
    return DEFAULT_MEDICAL_PROFILE;
  }
}

export function saveMedicalProfile(profile: MedicalProfile): void {
  try {
    localStorage.setItem(KEYS.medical, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAlertLogs(): AlertLogEntry[] {
  try {
    const raw = localStorage.getItem(KEYS.logs);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AlertLogEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAlertLogs(logs: AlertLogEntry[]): void {
  try {
    localStorage.setItem(KEYS.logs, JSON.stringify(logs.slice(0, 25)));
  } catch {
    // Ignore
  }
}

export function loadBuildChecklist(): BuildChecklistState {
  try {
    const raw = localStorage.getItem(KEYS.checklist);
    if (!raw) return {};
    return JSON.parse(raw) as BuildChecklistState;
  } catch {
    return {};
  }
}

export function saveBuildChecklist(state: BuildChecklistState): void {
  try {
    localStorage.setItem(KEYS.checklist, JSON.stringify(state));
  } catch {
    // Ignore
  }
}

```

## `src/components/DriveMonitorView.tsx`

```tsx
import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  Car,
  Compass,
  Gauge,
  Navigation,
  PhoneCall,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react';
import {
  AlertLogEntry,
  CrashDetectionSignals,
  GeoLocationState,
  SensorSample,
  VehicleMode,
} from '../types/safety';
import {
  CRASH_THRESHOLDS,
  evaluateCrashSignals,
  evaluateRollingSensorWindow,
} from '../utils/crashEngine';

interface DriveMonitorViewProps {
  drivingMode: boolean;
  onToggleDrivingMode: (enabled: boolean) => void;
  vehicleMode: VehicleMode;
  onChangeVehicleMode: (mode: VehicleMode) => void;
  location: GeoLocationState;
  liveGpsActive: boolean;
  onToggleLiveGps: () => void;
  gpsLoading: boolean;
  gpsError: string | null;
  alertLogs: AlertLogEntry[];
  onCrashDetected: (signals: CrashDetectionSignals, triggerType: 'Crash Sensor' | 'Bike Fall') => void;
  onFalseAlarmFiltered: (signals: CrashDetectionSignals) => void;
  onManualSos: () => void;
  onImmediateSos: () => void;
}

export const DriveMonitorView: React.FC<DriveMonitorViewProps> = ({
  drivingMode,
  onToggleDrivingMode,
  vehicleMode,
  onChangeVehicleMode,
  location,
  liveGpsActive,
  onToggleLiveGps,
  gpsLoading,
  gpsError,
  alertLogs,
  onCrashDetected,
  onFalseAlarmFiltered,
  onManualSos,
  onImmediateSos,
}) => {
  const [carBluetoothConnected, setCarBluetoothConnected] = useState(true);
  const [motionConfirmed, setMotionConfirmed] = useState(true);
  const [livePhoneSensors, setLivePhoneSensors] = useState(false);
  const [sensorPermissionNote, setSensorPermissionNote] = useState<string | null>(null);
  const [holdProgress, setHoldProgress] = useState(0);

  const [currentAccelG, setCurrentAccelG] = useState(1.0);
  const [currentSpeedKmh, setCurrentSpeedKmh] = useState(location.speedKmh || 54);
  const [currentRollDeg, setCurrentRollDeg] = useState(2);
  const [lastEvaluation, setLastEvaluation] = useState<CrashDetectionSignals>(() =>
    evaluateCrashSignals({
      vehicleMode,
      impactPeakG: 1.0,
      preImpactSpeedKmh: 54,
      postImpactSpeedKmh: 54,
      rollAngleDeg: 2,
      sustainedStillnessSec: 0,
    })
  );

  const samplesRef = useRef<SensorSample[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simSpikeRef = useRef<{ accelG: number; speedKmh: number; rollDeg: number; framesLeft: number } | null>(null);
  const lastHardwareEvalAtRef = useRef<number>(0);
  const holdIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    if (location.source === 'gps') {
      setCurrentSpeedKmh(location.speedKmh);
    }
  }, [location.source, location.speedKmh]);

  const handleAutoConditionToggle = (type: 'bt' | 'motion', nextVal: boolean) => {
    const nextBt = type === 'bt' ? nextVal : carBluetoothConnected;
    const nextMotion = type === 'motion' ? nextVal : motionConfirmed;
    if (type === 'bt') setCarBluetoothConnected(nextVal);
    if (type === 'motion') setMotionConfirmed(nextVal);

    if (nextBt && nextMotion && !drivingMode) {
      onToggleDrivingMode(true);
    } else if ((!nextBt || !nextMotion) && drivingMode) {
      onToggleDrivingMode(false);
    }
  };

  // Optional real device accelerometer listener (for mobile browsers)
  const enableDeviceMotion = async () => {
    setSensorPermissionNote(null);
    try {
      const DeviceMotionAny = DeviceMotionEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof DeviceMotionAny?.requestPermission === 'function') {
        const result = await DeviceMotionAny.requestPermission();
        if (result !== 'granted') {
          setSensorPermissionNote('Motion sensor permission was denied by the browser.');
          return;
        }
      }
      if (!('DeviceMotionEvent' in window)) {
        setSensorPermissionNote(
          'DeviceMotion API is unavailable in this desktop browser. Use the Safe Bench Simulator below.'
        );
        return;
      }
      setLivePhoneSensors(true);
      setSensorPermissionNote(
        'Hardware accelerometer active (rolling 3s crash fusion enabled). Shake phone gently to test.'
      );
    } catch {
      setSensorPermissionNote(
        'Could not access hardware accelerometer; continuing with telemetry simulator.'
      );
    }
  };

  useEffect(() => {
    if (!livePhoneSensors) return;

    const handleMotion = (event: DeviceMotionEvent) => {
      const acc = event.accelerationIncludingGravity;
      if (!acc) return;
      const x = acc.x ?? 0;
      const y = acc.y ?? 0;
      const z = acc.z ?? 9.81;
      const totalMs2 = Math.sqrt(x * x + y * y + z * z);
      const gForce = totalMs2 / 9.81;
      setCurrentAccelG(Number(gForce.toFixed(2)));
    };

    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (typeof event.gamma === 'number') {
        setCurrentRollDeg(Math.round(event.gamma));
      }
    };

    window.addEventListener('devicemotion', handleMotion);
    window.addEventListener('deviceorientation', handleOrientation);
    return () => {
      window.removeEventListener('devicemotion', handleMotion);
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, [livePhoneSensors]);

  // 20Hz Sensor Telemetry, Rolling-Window Hardware Fusion & Waveform Renderer
  useEffect(() => {
    const tick = window.setInterval(() => {
      const now = Date.now();
      let accel = 1.0 + (Math.random() - 0.5) * 0.14;
      let speed =
        location.source === 'gps'
          ? location.speedKmh
          : drivingMode
          ? 52 + Math.sin(now / 2600) * 8 + (Math.random() - 0.5) * 1.5
          : 0;
      let roll =
        vehicleMode === 'bike' && drivingMode
          ? Math.sin(now / 1800) * 11
          : (Math.random() - 0.5) * 2;

      if (simSpikeRef.current && simSpikeRef.current.framesLeft > 0) {
        accel = simSpikeRef.current.accelG;
        speed = simSpikeRef.current.speedKmh;
        roll = simSpikeRef.current.rollDeg;
        simSpikeRef.current.framesLeft -= 1;
        if (simSpikeRef.current.framesLeft === 0) {
          simSpikeRef.current = null;
        }
      } else if (livePhoneSensors) {
        accel = currentAccelG;
        roll = currentRollDeg;
      }

      if (!simSpikeRef.current && !livePhoneSensors) {
        setCurrentAccelG(Number(accel.toFixed(2)));
        setCurrentSpeedKmh(Math.max(0, Math.round(speed)));
        setCurrentRollDeg(Math.round(roll));
      }

      const nextSamples = [
        ...samplesRef.current.slice(-79),
        { timestamp: now, accelG: accel, speedKmh: Math.max(0, speed), rollDeg: roll },
      ];
      samplesRef.current = nextSamples;

      // Evaluate real rolling hardware window when hardware sensors are active
      if (livePhoneSensors && drivingMode && now - lastHardwareEvalAtRef.current > 6000) {
        const rollingEval = evaluateRollingSensorWindow(nextSamples, vehicleMode);
        if (rollingEval) {
          lastHardwareEvalAtRef.current = now;
          setLastEvaluation(rollingEval);
          if (rollingEval.confidenceLabel === 'Crash Confirmed') {
            onCrashDetected(rollingEval, vehicleMode === 'bike' ? 'Bike Fall' : 'Crash Sensor');
          } else if (rollingEval.confidenceLabel === 'Transient Jolt Filtered') {
            onFalseAlarmFiltered(rollingEval);
          }
        }
      }

      // Render Canvas
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (
        canvas.width !== Math.floor(rect.width * dpr) ||
        canvas.height !== Math.floor(rect.height * dpr)
      ) {
        canvas.width = Math.floor(rect.width * dpr);
        canvas.height = Math.floor(rect.height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;

      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      for (let i = 1; i <= 3; i++) {
        const y = (h / 4) * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const gMax = 8.0;
      const thresholdG =
        vehicleMode === 'bike' ? CRASH_THRESHOLDS.bikeImpactG : CRASH_THRESHOLDS.carImpactG;
      const thresholdY = h - (thresholdG / gMax) * (h - 18) - 9;
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(0, thresholdY);
      ctx.lineTo(w, thresholdY);
      ctx.stroke();
      ctx.restore();

      if (nextSamples.length > 1) {
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        nextSamples.forEach((s, idx) => {
          const x = (idx / 79) * w;
          const y = h - (Math.min(s.speedKmh, 120) / 120) * (h - 18) - 9;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();

        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 2.25;
        ctx.beginPath();
        nextSamples.forEach((s, idx) => {
          const x = (idx / 79) * w;
          const y = h - (Math.min(s.accelG, gMax) / gMax) * (h - 18) - 9;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }

      ctx.restore();
    }, 55);

    return () => window.clearInterval(tick);
  }, [
    drivingMode,
    vehicleMode,
    livePhoneSensors,
    currentAccelG,
    currentRollDeg,
    location.source,
    location.speedKmh,
    onCrashDetected,
    onFalseAlarmFiltered,
  ]);

  // Hold-to-Immediate-SOS interaction (1.5s hold skips countdown)
  const startHoldSos = () => {
    if (holdIntervalRef.current !== null) return;
    const started = Date.now();
    holdIntervalRef.current = window.setInterval(() => {
      const elapsed = Date.now() - started;
      const pct = Math.min(100, Math.round((elapsed / 1500) * 100));
      setHoldProgress(pct);
      if (pct >= 100) {
        if (holdIntervalRef.current !== null) {
          window.clearInterval(holdIntervalRef.current);
          holdIntervalRef.current = null;
        }
        setHoldProgress(0);
        onImmediateSos();
      }
    }, 30);
  };

  const cancelHoldSos = () => {
    if (holdIntervalRef.current !== null) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    setHoldProgress(0);
  };

  // Safe Simulator Actions
  const simulateCarCrash = () => {
    if (!drivingMode) onToggleDrivingMode(true);
    simSpikeRef.current = { accelG: 6.2, speedKmh: 0, rollDeg: 14, framesLeft: 18 };
    setCurrentAccelG(6.2);
    setCurrentSpeedKmh(0);
    setCurrentRollDeg(14);

    const signals = evaluateCrashSignals({
      vehicleMode: 'car',
      impactPeakG: 6.2,
      preImpactSpeedKmh: 78,
      postImpactSpeedKmh: 0,
      rollAngleDeg: 14,
      sustainedStillnessSec: 3,
    });
    setLastEvaluation(signals);
    onCrashDetected(signals, 'Crash Sensor');
  };

  const simulateBikeFall = () => {
    if (!drivingMode) onToggleDrivingMode(true);
    onChangeVehicleMode('bike');
    simSpikeRef.current = { accelG: 4.8, speedKmh: 0, rollDeg: 74, framesLeft: 18 };
    setCurrentAccelG(4.8);
    setCurrentSpeedKmh(0);
    setCurrentRollDeg(74);

    const signals = evaluateCrashSignals({
      vehicleMode: 'bike',
      impactPeakG: 4.8,
      preImpactSpeedKmh: 56,
      postImpactSpeedKmh: 0,
      rollAngleDeg: 74,
      sustainedStillnessSec: 3,
    });
    setLastEvaluation(signals);
    onCrashDetected(signals, 'Bike Fall');
  };

  const simulateFalseAlarmBump = () => {
    simSpikeRef.current = { accelG: 2.6, speedKmh: 46, rollDeg: 4, framesLeft: 8 };
    setCurrentAccelG(2.6);
    setCurrentSpeedKmh(46);
    setCurrentRollDeg(4);

    const signals = evaluateCrashSignals({
      vehicleMode,
      impactPeakG: 2.6,
      preImpactSpeedKmh: 48,
      postImpactSpeedKmh: 46,
      rollAngleDeg: 4,
      sustainedStillnessSec: 0,
    });
    setLastEvaluation(signals);
    onFalseAlarmFiltered(signals);
  };

  const gLimit = vehicleMode === 'bike' ? CRASH_THRESHOLDS.bikeImpactG : CRASH_THRESHOLDS.carImpactG;

  return (
    <div className="space-y-6">
      {/* Top Hero Strip: Driving Mode Status & Primary Emergency Control */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                <span>Crash Protection Engine</span>
                <span aria-hidden="true">·</span>
                <span>{vehicleMode === 'car' ? 'Four-Wheeler Profile' : 'Two-Wheeler Lean Profile'}</span>
                <span aria-hidden="true">·</span>
                <span className={drivingMode ? 'text-emerald-700 font-semibold' : 'text-slate-600'}>
                  {drivingMode ? 'Armed & Monitoring' : 'Standby'}
                </span>
              </div>
              <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                Automated Driving &amp; Crash Detection
              </h1>
              <p className="mt-2 text-sm text-slate-600 max-w-2xl leading-relaxed">
                Watches accelerometer impact spikes, GPS speed drops, and lean rotation. Confirmed crashes start a 30-second audible countdown before preparing location alerts.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onToggleDrivingMode(!drivingMode)}
              className={`min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer ${
                drivingMode
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              {drivingMode ? (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  Driving Mode On
                </>
              ) : (
                <>
                  <ShieldAlert className="w-4 h-4" />
                  Start Driving Mode
                </>
              )}
            </button>
          </div>

          {/* Vehicle Mode Segmented Switch + Auto-Start Triggers */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
            <div>
              <span className="block text-xs font-medium text-slate-500 mb-2">Vehicle Profile</span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => onChangeVehicleMode('car')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    vehicleMode === 'car'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Car className="w-3.5 h-3.5" />
                  Car
                </button>
                <button
                  type="button"
                  onClick={() => onChangeVehicleMode('bike')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    vehicleMode === 'bike'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" />
                  Bike
                </button>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-500 mb-2">Car Bluetooth Trigger</span>
              <button
                type="button"
                onClick={() => handleAutoConditionToggle('bt', !carBluetoothConnected)}
                className={`w-full min-h-[44px] px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                  carBluetoothConnected
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Bluetooth className="w-3.5 h-3.5 shrink-0" />
                  {carBluetoothConnected ? 'Car Audio Paired' : 'Bluetooth Unpaired'}
                </span>
                <span className="font-mono text-[11px]">{carBluetoothConnected ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-500 mb-2">Motion Confirmation</span>
              <button
                type="button"
                onClick={() => handleAutoConditionToggle('motion', !motionConfirmed)}
                className={`w-full min-h-[44px] px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                  motionConfirmed
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Navigation className="w-3.5 h-3.5 shrink-0" />
                  {motionConfirmed ? 'In-Vehicle Motion' : 'Stationary'}
                </span>
                <span className="font-mono text-[11px]">{motionConfirmed ? 'YES' : 'NO'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Stress-Proof Manual SOS Card */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{location.source === 'gps' ? 'Live GPS Fix' : 'Demo Coordinates'}</span>
              <span className="font-mono tabular-nums">
                {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
                {location.accuracyMeters !== null ? ` (±${location.accuracyMeters}m)` : ''}
              </span>
            </div>
            <h2 className="mt-1.5 text-lg font-bold text-slate-900">Emergency SOS Activation</h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Tap for a 30-second countdown, or press and hold 1.5s to prepare SMS &amp; WhatsApp alerts immediately.
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onManualSos}
              className="w-full min-h-[56px] rounded-xl bg-red-600 hover:bg-red-700 active:scale-[0.99] text-white font-display font-bold text-base tracking-tight transition-all flex items-center justify-center gap-2.5 shadow-sm cursor-pointer"
            >
              <PhoneCall className="w-5 h-5" />
              Trigger SOS (30s)
            </button>

            <button
              type="button"
              onMouseDown={startHoldSos}
              onMouseUp={cancelHoldSos}
              onMouseLeave={cancelHoldSos}
              onTouchStart={startHoldSos}
              onTouchEnd={cancelHoldSos}
              className="relative w-full min-h-[46px] rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-900 font-semibold text-xs overflow-hidden flex items-center justify-center gap-2 cursor-pointer select-none"
            >
              <div
                className="absolute inset-y-0 left-0 bg-red-600/20 transition-none"
                style={{ width: `${holdProgress}%` }}
              />
              <span className="relative z-10">
                {holdProgress > 0
                  ? `Hold for Immediate SOS (${holdProgress}%)`
                  : 'Hold 1.5s for Immediate SOS (Skip Timer)'}
              </span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onToggleLiveGps}
              disabled={gpsLoading}
              className="text-xs font-medium text-slate-700 hover:text-slate-900 underline underline-offset-4 cursor-pointer disabled:opacity-50"
            >
              {gpsLoading
                ? 'Acquiring GPS…'
                : liveGpsActive
                ? 'Stop Live GPS Watch'
                : 'Enable Live GPS Watch'}
            </button>
            <span className="text-xs text-slate-500 truncate max-w-[175px]">
              {gpsError ? gpsError : location.label}
            </span>
          </div>
        </section>
      </div>

      {/* Live Sensor Telemetry & Safe Testing Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Live Sensor Stream (20 Hz)</h2>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                <span>Accelerometer (Crimson)</span>
                <span aria-hidden="true">·</span>
                <span>Speed (Slate)</span>
                <span aria-hidden="true">·</span>
                <span>Threshold {gLimit.toFixed(1)}g</span>
              </div>
            </div>

            <button
              type="button"
              onClick={enableDeviceMotion}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5" />
              {livePhoneSensors ? 'Hardware Sensors Active' : 'Use Phone Accelerometer'}
            </button>
          </div>

          {sensorPermissionNote && (
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              {sensorPermissionNote}
            </p>
          )}

          {/* 4-column Numeric Telemetry Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-red-600" />
                Impact Force
              </div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
                {currentAccelG.toFixed(2)} <span className="text-xs font-normal text-slate-500">g</span>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-slate-600" />
                GPS Speed
              </div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
                {currentSpeedKmh} <span className="text-xs font-normal text-slate-500">km/h</span>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-slate-600" />
                Tilt / Roll
              </div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
                {currentRollDeg}°
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-emerald-600" />
                Detector State
              </div>
              <div
                className={`mt-1 text-sm font-semibold truncate ${
                  lastEvaluation.confidenceLabel === 'Crash Confirmed'
                    ? 'text-red-700'
                    : lastEvaluation.confidenceLabel === 'Transient Jolt Filtered'
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                }`}
              >
                {lastEvaluation.confidenceLabel}
              </div>
            </div>
          </div>

          {/* Canvas Waveform */}
          <div className="relative h-44 w-full bg-slate-50 border border-slate-200 rounded-xl overflow-hidden">
            <canvas ref={canvasRef} className="w-full h-full block" />
            <div className="absolute top-2.5 left-3 text-[11px] font-mono text-slate-500 pointer-events-none">
              Crash Threshold: {gLimit.toFixed(1)}g
            </div>
          </div>

          {/* 3-Signal Crash Fusion Evaluation */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="p-3 rounded-xl border border-slate-200 bg-white">
              <div className="text-xs font-semibold text-slate-800">1. Impact Spike</div>
              <div className="mt-1 text-xs text-slate-600">
                Peak {lastEvaluation.impactPeakG.toFixed(1)}g (limit ≥ {gLimit.toFixed(1)}g)
              </div>
              <div className="mt-1.5 text-xs font-medium text-slate-900">
                {lastEvaluation.impactDetected ? 'Triggered' : 'Below Threshold'}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 bg-white">
              <div className="text-xs font-semibold text-slate-800">2. Sharp Speed Drop</div>
              <div className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
                {Math.round(lastEvaluation.preImpactSpeedKmh)} → {Math.round(lastEvaluation.postImpactSpeedKmh)} km/h
              </div>
              <div className="mt-1.5 text-xs font-medium text-slate-900">
                {lastEvaluation.sharpSpeedDrop ? 'Deceleration Confirmed' : 'Speed Sustained'}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 bg-white">
              <div className="text-xs font-semibold text-slate-800">3. Tilt &amp; Stillness</div>
              <div className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
                Roll {Math.round(Math.abs(lastEvaluation.rollAngleDeg))}°
              </div>
              <div className="mt-1.5 text-xs font-medium text-slate-900">
                {lastEvaluation.rotationOrStillness ? 'Post-Impact Stationary' : 'Moving Normally'}
              </div>
            </div>
          </div>
        </section>

        {/* Safe Testing Mode Simulator + Android Background Notice */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div>
            <div className="text-xs font-medium text-slate-500">Safe Bench Testing Mode</div>
            <h2 className="mt-1 text-base font-bold text-slate-900">Simulate Crashes &amp; False Alarms</h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Test sensor logic safely without driving or real crashes. 112 auto-dialing remains disabled in test mode.
            </p>

            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                onClick={simulateCarCrash}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-900 text-left transition-colors flex items-center justify-between gap-3 cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold">Simulate Car Impact (6.2g + Stop)</div>
                  <div className="text-xs text-red-700">78 → 0 km/h sudden deceleration · Launches 30s countdown</div>
                </div>
                <Zap className="w-4 h-4 text-red-600 shrink-0" />
              </button>

              <button
                type="button"
                onClick={simulateBikeFall}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-900 text-left transition-colors flex items-center justify-between gap-3 cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold">Simulate Bike Fall (4.8g + 74° Roll)</div>
                  <div className="text-xs text-red-700">Impact + lateral lean fall detection · Launches 30s countdown</div>
                </div>
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              </button>

              <button
                type="button"
                onClick={simulateFalseAlarmBump}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-950 text-left transition-colors flex items-center justify-between gap-3 cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold">Test Speed Bump / Phone Drop (2.6g)</div>
                  <div className="text-xs text-amber-800">Tests false-alarm filter without triggering SOS</div>
                </div>
                <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-800">Android Foreground Service Preview</div>
            <p className="mt-1 text-xs text-slate-500">
              Native Android builds require a persistent notification while monitoring in the background:
            </p>
            <div className="mt-2.5 p-3 rounded-xl bg-slate-900 text-slate-100 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">RoadGuard Driving Protection</span>
                <span className="text-slate-400 font-mono">
                  {drivingMode ? 'Active' : 'Paused'}
                </span>
              </div>
              <div className="mt-1 text-slate-300">
                {drivingMode
                  ? `Watching accelerometer, gyro & GPS (${vehicleMode === 'bike' ? 'Bike' : 'Car'} mode).`
                  : 'Waiting for car Bluetooth or manual start.'}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Incident & Filter Log */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Recent Sensor &amp; Alert Events</h2>
            <p className="text-xs text-slate-500">Tracks triggered countdowns, cancelled false alarms, and filtered jolts.</p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {alertLogs.length} {alertLogs.length === 1 ? 'event' : 'events'}
          </span>
        </div>

        {alertLogs.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
            No simulated or real events logged yet. Run a test impact or speed bump simulation above to inspect detector behavior.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Time</th>
                  <th className="py-2.5 pr-4 font-medium">Trigger</th>
                  <th className="py-2.5 pr-4 font-medium">Outcome</th>
                  <th className="py-2.5 pr-4 font-medium">Details</th>
                  <th className="py-2.5 font-medium text-right">Coordinates</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {alertLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {log.timestamp}
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-slate-900 whitespace-nowrap">
                      {log.triggerType}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          log.outcome === 'Dispatched'
                            ? 'text-red-700'
                            : log.outcome === 'Cancelled by User'
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {log.outcome}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-slate-600 max-w-md">{log.summary}</td>
                    <td className="py-2.5 font-mono text-xs tabular-nums text-slate-500 text-right whitespace-nowrap">
                      {log.coordinates.lat.toFixed(4)}, {log.coordinates.lng.toFixed(4)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

```

## `src/components/CountdownOverlay.tsx`

```tsx
import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Hospital,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import {
  CrashDetectionSignals,
  CustomEmergencyNumber,
  EmergencyContact,
  GeoLocationState,
  MedicalProfile,
} from '../types/safety';
import { emergencyAlarm } from '../utils/alarmAudio';
import {
  buildEmergencySmsText,
  buildSmsHref,
  buildWhatsAppFallbackHref,
} from '../utils/crashEngine';

interface CountdownOverlayProps {
  triggerLabel: string;
  initialDispatched?: boolean;
  signals: CrashDetectionSignals | null;
  contacts: EmergencyContact[];
  customNumbers: CustomEmergencyNumber[];
  medicalProfile: MedicalProfile;
  location: GeoLocationState;
  isOnline: boolean;
  onCancelOk: () => void;
  onAlertDispatched: () => void;
  onOpenHospitals: () => void;
}

export const CountdownOverlay: React.FC<CountdownOverlayProps> = ({
  triggerLabel,
  initialDispatched = false,
  signals,
  contacts,
  customNumbers,
  medicalProfile,
  location,
  isOnline,
  onCancelOk,
  onAlertDispatched,
  onOpenHospitals,
}) => {
  const [secondsLeft, setSecondsLeft] = useState(initialDispatched ? 0 : 30);
  const [dispatched, setDispatched] = useState(initialDispatched);
  const [muted, setMuted] = useState(false);
  const [copiedSms, setCopiedSms] = useState(false);
  const [allowReal112, setAllowReal112] = useState(false);
  const [autoDialOnExpiry, setAutoDialOnExpiry] = useState(false);
  const [autoDialAttempted, setAutoDialAttempted] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const smsText = buildEmergencySmsText({
    profile: medicalProfile,
    lat: location.lat,
    lng: location.lng,
    triggerLabel,
  });
  const smsHref = buildSmsHref(contacts, smsText);
  const whatsappHref = buildWhatsAppFallbackHref(contacts, smsText);
  const activeRecipients = contacts.filter((c) => c.smsEnabled);
  const primaryContact =
    contacts.find((c) => c.isPrimary) ?? activeRecipients[0] ?? null;

  const indiaFallbackNumbers = customNumbers.filter((n) => n.worksWithoutRecharge);

  useEffect(() => {
    if (initialDispatched) {
      onAlertDispatched();
      return;
    }
    emergencyAlarm.start(muted);
    return () => {
      emergencyAlarm.stop();
    };
  }, []);

  useEffect(() => {
    if (!dispatched) {
      emergencyAlarm.setMuted(muted);
    }
  }, [muted, dispatched]);

  const triggerDialEscalation = () => {
    const targetNumber = primaryContact?.phone || '112';
    setAutoDialAttempted(true);
    try {
      window.location.href = `tel:${targetNumber}`;
    } catch {
      // Browser blocked programmatic tel: launch
    }
  };

  useEffect(() => {
    if (dispatched) {
      emergencyAlarm.stop();
      return;
    }

    if (secondsLeft <= 0) {
      setDispatched(true);
      onAlertDispatched();
      if (autoDialOnExpiry && allowReal112) {
        triggerDialEscalation();
      }
      return;
    }

    const timer = window.setTimeout(() => {
      setSecondsLeft((prev) => prev - 1);
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [secondsLeft, dispatched, onAlertDispatched, autoDialOnExpiry, allowReal112]);

  const handleDispatchNow = () => {
    setDispatched(true);
    emergencyAlarm.stop();
    onAlertDispatched();
    if (autoDialOnExpiry && allowReal112) {
      triggerDialEscalation();
    }
  };

  const handleCopySms = async () => {
    try {
      await navigator.clipboard.writeText(smsText);
      setCopiedSms(true);
      window.setTimeout(() => setCopiedSms(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const progress = Math.max(0, (secondsLeft / 30) * 100);
  const radius = 78;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress / 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Emergency Crash Countdown"
      className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md text-white flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl my-auto">
        {!dispatched ? (
          <div className="flex flex-col items-center text-center">
            <div className="w-full flex items-center justify-between gap-4">
              <span className="text-xs font-medium text-red-400">
                {triggerLabel} · Alert Countdown Active
              </span>
              <button
                type="button"
                onClick={() => setMuted(!muted)}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                {muted ? 'Unmute Alarm' : 'Mute Alarm'}
              </button>
            </div>

            {/* Countdown Ring */}
            <div className="relative mt-6 mb-5 w-48 h-48 flex items-center justify-center">
              <svg className="w-48 h-48 -rotate-90" viewBox="0 0 180 180">
                <circle
                  cx="90"
                  cy="90"
                  r={radius}
                  stroke="#1e293b"
                  strokeWidth="10"
                  fill="none"
                />
                <circle
                  cx="90"
                  cy="90"
                  r={radius}
                  stroke="#dc2626"
                  strokeWidth="10"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="transition-all duration-700 ease-linear"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-6xl font-bold tabular-nums text-white">
                  {secondsLeft}
                </span>
                <span className="text-xs text-slate-400 mt-1">seconds</span>
              </div>
            </div>

            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
              Are you okay? Crash impact detected.
            </h2>
            <p className="mt-2 text-sm text-slate-300 max-w-lg">
              {signals?.reason ||
                'If you do not cancel before the timer finishes, your live Google Maps location and medical ID will be prepared for your emergency contacts.'}
            </p>

            {/* Primary Safe Cancel CTA (Thumb-friendly) */}
            <div className="mt-7 w-full space-y-3">
              <button
                type="button"
                onClick={() => {
                  emergencyAlarm.stop();
                  onCancelOk();
                }}
                className="w-full min-h-[60px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-display font-bold text-lg flex items-center justify-center gap-2.5 transition-all cursor-pointer"
              >
                <ShieldCheck className="w-5 h-5" />
                I&apos;m OK — Cancel Alert
              </button>

              <button
                type="button"
                onClick={handleDispatchNow}
                className="w-full min-h-[48px] rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                Send Emergency Alert Now
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-red-400">
                  {triggerLabel} · Emergency Actions Ready
                </div>
                <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
                  SOS Location &amp; Medical Payload Prepared
                </h2>
              </div>
              <button
                type="button"
                onClick={onCancelOk}
                aria-label="Close emergency panel"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!isOnline && (
              <div className="p-3.5 rounded-xl bg-amber-950/70 border border-amber-700/60 text-amber-200 text-xs flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <WifiOff className="w-4 h-4 shrink-0 text-amber-400" />
                  <span>
                    Device appears offline. Cellular SMS and 112 calling still work without mobile data.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setRetryCount((c) => c + 1)}
                  className="px-2.5 py-1 rounded-lg bg-amber-900 hover:bg-amber-800 text-white font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Retry ({retryCount})
                </button>
              </div>
            )}

            {/* Primary & Fallback Alert Channels */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-300">
                  Alert Payload ({activeRecipients.length} SMS{' '}
                  {activeRecipients.length === 1 ? 'contact' : 'contacts'})
                </span>
                <button
                  type="button"
                  onClick={handleCopySms}
                  className="text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  {copiedSms ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedSms ? 'Copied' : 'Copy Packet'}
                </button>
              </div>

              <p className="font-mono text-xs text-slate-200 leading-relaxed break-words">
                {smsText}
              </p>

              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={smsHref}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-2"
                >
                  <MessageSquare className="w-4 h-4" />
                  1. Send SMS ({activeRecipients.length})
                </a>

                {whatsappHref && (
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-2"
                  >
                    <ExternalLink className="w-4 h-4" />
                    2. WhatsApp Fallback
                  </a>
                )}

                {primaryContact && (
                  <a
                    href={`tel:${primaryContact.phone}`}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-2"
                  >
                    <PhoneCall className="w-4 h-4" />
                    Call {primaryContact.name.split(' ')[0]}
                  </a>
                )}

                <button
                  type="button"
                  onClick={onOpenHospitals}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Hospital className="w-4 h-4" />
                  Nearby Hospitals
                </button>
              </div>
            </div>

            {/* Medical ID Quick Responder Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="text-xs text-slate-400">Driver / Rider</div>
                <div className="mt-0.5 text-sm font-semibold text-white">{medicalProfile.fullName}</div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="text-xs text-slate-400">Blood Group</div>
                <div className="mt-0.5 text-sm font-bold text-red-400">{medicalProfile.bloodGroup}</div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="text-xs text-slate-400">Allergies</div>
                <div className="mt-0.5 text-sm font-medium text-white truncate">
                  {medicalProfile.allergies || 'None listed'}
                </div>
              </div>
            </div>

            {/* India No-Recharge Emergency Fallback & Safe Auto-Dial Escalation */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-amber-400">
                    Call Escalation &amp; India Zero-Balance Fallback
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    If your SIM has no recharge/balance, regular contacts fail—India emergency numbers (<span className="font-mono text-slate-200">112 / 108 / 100</span>) still connect toll-free.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !allowReal112;
                      setAllowReal112(next);
                      setAutoDialOnExpiry(next);
                    }}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    {allowReal112 ? 'Lock Test Mode' : 'Unlock Emergency Dial'}
                  </button>
                </div>
              </div>

              {autoDialAttempted && (
                <div className="text-xs text-emerald-300">
                  Dialer requested for {primaryContact?.phone || '112'}. If that failed due to no SIM recharge, tap 112 below.
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {allowReal112 ? (
                  <>
                    {indiaFallbackNumbers.map((item) => (
                      <a
                        key={item.id}
                        href={`tel:${item.number}`}
                        className="min-h-[42px] px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        {item.number} · {item.label.split(' ')[0]}
                      </a>
                    ))}
                  </>
                ) : (
                  <span className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 text-slate-400 text-xs font-semibold inline-flex items-center gap-1.5">
                    <PhoneCall className="w-4 h-4" />
                    112 / 108 / 100 Dialer Locked in Test Mode (Unlock above for real emergencies)
                  </span>
                )}
              </div>

              <p className="text-[11px] text-slate-500">
                Note: Web browsers require one tap to initiate phone calls; silent background <code className="font-mono">ACTION_CALL</code> with automatic zero-balance fallback to <code className="font-mono">112</code> runs in the native Android Kotlin build (see Build Guide).
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

```

## `src/components/HospitalMapView.tsx`

```tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  MapCameraChangedEvent,
  MapCameraProps,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  ExternalLink,
  Hospital,
  LocateFixed,
  Navigation,
  PhoneCall,
  Route as RouteIcon,
} from 'lucide-react';
import { GeoLocationState } from '../types/safety';

interface HospitalMapViewProps {
  location: GeoLocationState;
  onSelectPresetLocation: (loc: GeoLocationState) => void;
  onRequestLiveGps: () => void;
  gpsLoading: boolean;
}

interface HospitalPlaceItem {
  id: string;
  name: string;
  address: string;
  location: { lat: number; lng: number };
  phone: string | null;
  rating: number | null;
  openNow: boolean | null;
  googleMapsUri: string | null;
  distanceKm: number;
}

const CITY_PRESETS: Array<{ label: string; lat: number; lng: number }> = [
  { label: 'Bengaluru', lat: 12.9716, lng: 77.5946 },
  { label: 'New Delhi', lat: 28.6139, lng: 77.209 },
  { label: 'Mumbai', lat: 19.076, lng: 72.8777 },
  { label: 'Kolkata', lat: 22.5726, lng: 88.3639 },
];

function computeHaversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function isQuotaError(err: unknown): boolean {
  const msg = String(err ?? '');
  return (
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('429')
  );
}

const MAPS_API_KEY =
  import.meta.env.VITE_GOOGLE_MAPS_API_KEY ||
  (typeof __GMP_ENV_KEY__ !== 'undefined' ? __GMP_ENV_KEY__ : '');

export const HospitalMapView: React.FC<HospitalMapViewProps> = ({
  location,
  onSelectPresetLocation,
  onRequestLiveGps,
  gpsLoading,
}) => {
  const [radiusMeters, setRadiusMeters] = useState<5000 | 10000>(5000);
  const [hospitals, setHospitals] = useState<HospitalPlaceItem[]>([]);
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);
  const [routeSummary, setRouteSummary] = useState<{ distanceText: string; durationText: string } | null>(null);
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [placesError, setPlacesError] = useState<string | null>(null);

  // Controlled camera state with onCameraChanged so dragging, panning, and zooming work freely
  const [cameraProps, setCameraProps] = useState<MapCameraProps>({
    center: { lat: location.lat, lng: location.lng },
    zoom: 13,
  });

  // Sync camera center only when the active search coordinates actually change
  useEffect(() => {
    setCameraProps((prev) => ({
      ...prev,
      center: { lat: location.lat, lng: location.lng },
    }));
  }, [location.lat, location.lng]);

  const handleCameraChange = useCallback((ev: MapCameraChangedEvent) => {
    setCameraProps(ev.detail);
  }, []);

  const recenterOnUser = () => {
    setCameraProps({
      center: { lat: location.lat, lng: location.lng },
      zoom: 14,
    });
  };

  const selectedHospital = useMemo(
    () => hospitals.find((h) => h.id === selectedHospitalId) ?? null,
    [hospitals, selectedHospitalId]
  );

  if (!MAPS_API_KEY) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-amber-600 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Google Maps API Key Not Loaded</h2>
        <p className="text-sm text-slate-600 max-w-lg mx-auto">
          Configure <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">VITE_GOOGLE_MAPS_API_KEY</code> or restart the dev server after Google Maps provisioning to search nearby hospitals.
        </p>
      </div>
    );
  }

  return (
    <APIProvider apiKey={MAPS_API_KEY} language="en" region="IN">
      <div className="space-y-6">
        {/* Top Toolbar */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Google Maps &amp; Places API (New)</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-slate-700">
                {location.source === 'gps' ? 'Live GPS Location' : location.label}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
              </span>
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              Nearby Emergency Hospitals
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onRequestLiveGps}
              disabled={gpsLoading}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              {gpsLoading ? 'Locating GPS…' : 'Use My Real GPS'}
            </button>

            <button
              type="button"
              onClick={recenterOnUser}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap cursor-pointer"
            >
              Recenter Map
            </button>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setRadiusMeters(5000)}
                className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  radiusMeters === 5000
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                5 km
              </button>
              <button
                type="button"
                onClick={() => setRadiusMeters(10000)}
                className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  radiusMeters === 10000
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                10 km
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {CITY_PRESETS.map((city) => (
                <button
                  key={city.label}
                  type="button"
                  onClick={() =>
                    onSelectPresetLocation({
                      lat: city.lat,
                      lng: city.lng,
                      accuracyMeters: null,
                      speedKmh: 0,
                      source: 'fallback',
                      label: `${city.label} (Manual)`,
                    })
                  }
                  className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    location.label.startsWith(city.label)
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {city.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Map + Ranked List Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Interactive Google Map */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
            <div className="relative w-full h-[420px] lg:h-[560px]">
              <GoogleMap
                {...cameraProps}
                onCameraChanged={handleCameraChange}
                mapId="DEMO_MAP_ID"
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
                onClick={() => setSelectedHospitalId(null)}
              >
                <HospitalPlacesController
                  center={{ lat: location.lat, lng: location.lng }}
                  radiusMeters={radiusMeters}
                  selectedHospital={selectedHospital}
                  onResults={setHospitals}
                  onSelectHospitalId={setSelectedHospitalId}
                  onLoadingChange={setLoadingPlaces}
                  onError={setPlacesError}
                  onRouteSummary={setRouteSummary}
                />

                {/* Current Location Marker */}
                <AdvancedMarker
                  position={{ lat: location.lat, lng: location.lng }}
                  title="Current Vehicle Location"
                >
                  <Pin background="#0f172a" borderColor="#ffffff" glyphColor="#ffffff" />
                </AdvancedMarker>

                {/* Hospital Markers */}
                {hospitals.map((hospital) => (
                  <HospitalMarker
                    key={hospital.id}
                    hospital={hospital}
                    selected={hospital.id === selectedHospitalId}
                    onSelect={() => {
                      setSelectedHospitalId(hospital.id);
                      setCameraProps((prev) => ({
                        ...prev,
                        center: hospital.location,
                      }));
                    }}
                    onClose={() => setSelectedHospitalId(null)}
                  />
                ))}
              </GoogleMap>
            </div>

            {routeSummary && selectedHospital && (
              <div className="px-5 py-3 bg-slate-900 text-white text-xs flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <RouteIcon className="w-4 h-4 text-red-400" />
                  <span className="font-semibold">{selectedHospital.name}</span>
                  <span className="text-slate-300 font-mono tabular-nums">
                    · {routeSummary.distanceText} · {routeSummary.durationText} drive
                  </span>
                </div>
                <a
                  href={
                    selectedHospital.googleMapsUri ||
                    `https://www.google.com/maps/dir/?api=1&destination=${selectedHospital.location.lat},${selectedHospital.location.lng}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-red-300 hover:text-white font-semibold inline-flex items-center gap-1"
                >
                  Open Turn-by-Turn
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </div>

          {/* Ranked Hospital List */}
          <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  Nearest Medical Facilities
                </h2>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {hospitals.length} found
                </span>
              </div>

              {placesError && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  {placesError}
                </div>
              )}

              {loadingPlaces ? (
                <div className="space-y-3">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-20 rounded-xl bg-slate-100 animate-pulse border border-slate-200"
                    />
                  ))}
                </div>
              ) : hospitals.length === 0 ? (
                <div className="p-6 text-center border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
                  No hospitals returned within {(radiusMeters / 1000).toFixed(0)} km. Try expanding to 10 km or choosing another city preset.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto pr-1">
                  {hospitals.map((hospital) => {
                    const isSelected = hospital.id === selectedHospitalId;
                    return (
                      <div
                        key={hospital.id}
                        className={`py-3.5 px-3 rounded-xl transition-colors ${
                          isSelected ? 'bg-red-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedHospitalId(hospital.id);
                            setCameraProps((prev) => ({
                              ...prev,
                              center: hospital.location,
                            }));
                          }}
                          className="w-full text-left cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-900">
                              {hospital.name}
                            </span>
                            <span className="font-mono text-xs font-semibold tabular-nums text-red-700 shrink-0">
                              {hospital.distanceKm.toFixed(1)} km
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-slate-600 line-clamp-2">
                            {hospital.address}
                          </div>
                          <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
                            {hospital.openNow !== null && (
                              <span className={hospital.openNow ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                                {hospital.openNow ? 'Open now' : 'Closed'}
                              </span>
                            )}
                            {hospital.rating !== null && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  Rating {hospital.rating.toFixed(1)}
                                </span>
                              </>
                            )}
                          </div>
                        </button>

                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          {hospital.phone && (
                            <a
                              href={`tel:${hospital.phone}`}
                              className="min-h-[36px] px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-800 inline-flex items-center gap-1.5"
                            >
                              <PhoneCall className="w-3.5 h-3.5 text-red-600" />
                              {hospital.phone}
                            </a>
                          )}
                          <a
                            href={
                              hospital.googleMapsUri ||
                              `https://www.google.com/maps/dir/?api=1&destination=${hospital.location.lat},${hospital.location.lng}`
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[36px] px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            Directions
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
              Hospital listings come live from Google Places. Apps cannot directly alert hospital ERs without formal partnerships—call 112 or the hospital directly in emergencies.
            </div>
          </aside>
        </div>
      </div>
    </APIProvider>
  );
};

interface ControllerProps {
  center: { lat: number; lng: number };
  radiusMeters: number;
  selectedHospital: HospitalPlaceItem | null;
  onResults: (items: HospitalPlaceItem[]) => void;
  onSelectHospitalId: (id: string | null) => void;
  onLoadingChange: (loading: boolean) => void;
  onError: (err: string | null) => void;
  onRouteSummary: (summary: { distanceText: string; durationText: string } | null) => void;
}

const HospitalPlacesController: React.FC<ControllerProps> = ({
  center,
  radiusMeters,
  selectedHospital,
  onResults,
  onSelectHospitalId,
  onLoadingChange,
  onError,
  onRouteSummary,
}) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  const clearPolylines = useCallback(() => {
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
  }, []);

  // Nearby hospital search using Places API (New)
  useEffect(() => {
    if (!placesLib) return;

    let cancelled = false;
    onLoadingChange(true);
    onError(null);
    onSelectHospitalId(null);

    const searchHospitals = async () => {
      try {
        const response = await placesLib.Place.searchNearby({
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'nationalPhoneNumber',
            'regularOpeningHours',
            'rating',
            'googleMapsURI',
          ],
          locationRestriction: {
            center,
            radius: radiusMeters,
          },
          includedPrimaryTypes: ['hospital'],
          maxResultCount: 10,
          rankPreference: placesLib.SearchNearbyRankPreference.DISTANCE,
        });

        if (cancelled) return;

        const placesList = response?.places ?? [];
        const mapped: HospitalPlaceItem[] = placesList
          .filter((p) => Boolean(p.location))
          .map((p) => {
            const loc = p.location!;
            const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
            const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
            return {
              id: p.id || `${lat}-${lng}`,
              name: p.displayName || 'Hospital',
              address: p.formattedAddress || 'Address unavailable',
              location: { lat, lng },
              phone: p.nationalPhoneNumber ?? null,
              rating: typeof p.rating === 'number' ? p.rating : null,
              openNow: null,
              googleMapsUri: p.googleMapsURI ?? null,
              distanceKm: computeHaversineKm(center, { lat, lng }),
            };
          })
          .sort((a, b) => a.distanceKm - b.distanceKm);

        onResults(mapped);
      } catch (err) {
        if (cancelled) return;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onError('Unable to load nearby hospitals right now. Please check your network or API quota.');
        onResults([]);
      } finally {
        if (!cancelled) onLoadingChange(false);
      }
    };

    void searchHospitals();

    return () => {
      cancelled = true;
    };
  }, [placesLib, center.lat, center.lng, radiusMeters, onResults, onSelectHospitalId, onLoadingChange, onError]);

  // Compute driving route to selected hospital using Routes API
  useEffect(() => {
    clearPolylines();
    onRouteSummary(null);

    if (!routesLib || !map || !selectedHospital) return;

    let cancelled = false;

    const computeDriveRoute = async () => {
      try {
        const res = await routesLib.Route.computeRoutes({
          origin: center,
          destination: selectedHospital.location,
          travelMode: 'DRIVING',
          fields: ['path', 'distanceMeters', 'durationMillis', 'localizedValues'],
        });

        if (cancelled) return;
        const firstRoute = res?.routes?.[0];
        if (!firstRoute) return;

        const created = firstRoute.createPolylines({
          polylineOptions: {
            strokeColor: '#dc2626',
            strokeWeight: 5,
            strokeOpacity: 0.85,
          },
        });
        created.forEach((line) => line.setMap(map));
        polylinesRef.current = created;

        const distKm = firstRoute.distanceMeters ? (firstRoute.distanceMeters / 1000).toFixed(1) + ' km' : `${selectedHospital.distanceKm.toFixed(1)} km`;
        const durMin = firstRoute.durationMillis
          ? `${Math.max(1, Math.round(firstRoute.durationMillis / 60000))} min`
          : 'Est. route';

        onRouteSummary({
          distanceText: firstRoute.localizedValues?.distance || distKm,
          durationText: firstRoute.localizedValues?.duration || durMin,
        });
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      }
    };

    void computeDriveRoute();

    return () => {
      cancelled = true;
      clearPolylines();
    };
  }, [routesLib, map, center.lat, center.lng, selectedHospital, clearPolylines, onRouteSummary]);

  return null;
};

interface HospitalMarkerProps {
  hospital: HospitalPlaceItem;
  selected: boolean;
  onSelect: () => void;
  onClose: () => void;
}

const HospitalMarker: React.FC<HospitalMarkerProps> = ({
  hospital,
  selected,
  onSelect,
  onClose,
}) => {
  const [markerRef, setMarkerRef] = useState<google.maps.marker.AdvancedMarkerElement | null>(null);

  return (
    <>
      <AdvancedMarker
        ref={setMarkerRef}
        position={hospital.location}
        title={hospital.name}
        onClick={onSelect}
      >
        <Pin
          background={selected ? '#dc2626' : '#ffffff'}
          borderColor="#dc2626"
          glyphColor={selected ? '#ffffff' : '#dc2626'}
        >
          <Hospital className="w-3.5 h-3.5" />
        </Pin>
      </AdvancedMarker>

      {selected && markerRef && (
        <InfoWindow anchor={markerRef} onCloseClick={onClose} maxWidth={260}>
          <div className="p-1 text-slate-900 space-y-1.5">
            <div className="text-sm font-bold">{hospital.name}</div>
            <div className="text-xs text-slate-600">{hospital.address}</div>
            <div className="text-xs font-mono text-red-700 font-semibold">
              {hospital.distanceKm.toFixed(1)} km away
            </div>
            {hospital.phone && (
              <div className="text-xs font-medium text-slate-800">{hospital.phone}</div>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
};

```

## `src/components/ContactsMedicalView.tsx`

```tsx
import React, { useState } from 'react';
import {
  Check,
  Copy,
  HeartPulse,
  MessageSquare,
  PhoneCall,
  Plus,
  Star,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  CustomEmergencyNumber,
  EmergencyContact,
  GeoLocationState,
  MedicalProfile,
} from '../types/safety';
import { buildEmergencySmsText, buildSmsHref } from '../utils/crashEngine';

interface ContactsMedicalViewProps {
  contacts: EmergencyContact[];
  onSaveContacts: (contacts: EmergencyContact[]) => void;
  customNumbers: CustomEmergencyNumber[];
  onSaveCustomNumbers: (numbers: CustomEmergencyNumber[]) => void;
  medicalProfile: MedicalProfile;
  onSaveMedicalProfile: (profile: MedicalProfile) => void;
  location: GeoLocationState;
}

const BLOOD_GROUPS: MedicalProfile['bloodGroup'][] = [
  'O+',
  'O-',
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'Unknown',
];

export const ContactsMedicalView: React.FC<ContactsMedicalViewProps> = ({
  contacts,
  onSaveContacts,
  customNumbers,
  onSaveCustomNumbers,
  medicalProfile,
  onSaveMedicalProfile,
  location,
}) => {
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('');
  const [phone, setPhone] = useState('');

  const [customLabel, setCustomLabel] = useState('');
  const [customPhone, setCustomPhone] = useState('');
  const [worksNoRecharge, setWorksNoRecharge] = useState(false);

  const [copiedPreview, setCopiedPreview] = useState(false);

  const handleAddContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;

    const newContact: EmergencyContact = {
      id: `contact-${Date.now()}`,
      name: name.trim(),
      relation: relation.trim() || 'Emergency Contact',
      phone: phone.trim(),
      smsEnabled: true,
      isPrimary: contacts.length === 0,
    };

    onSaveContacts([...contacts, newContact]);
    setName('');
    setRelation('');
    setPhone('');
  };

  const handleAddCustomNumber = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customLabel.trim() || !customPhone.trim()) return;

    const nextEntry: CustomEmergencyNumber = {
      id: `num-${Date.now()}`,
      label: customLabel.trim(),
      number: customPhone.trim(),
      worksWithoutRecharge: worksNoRecharge,
    };

    onSaveCustomNumbers([...customNumbers, nextEntry]);
    setCustomLabel('');
    setCustomPhone('');
    setWorksNoRecharge(false);
  };

  const deleteCustomNumber = (id: string) => {
    onSaveCustomNumbers(customNumbers.filter((n) => n.id !== id));
  };

  const toggleSms = (id: string) => {
    onSaveContacts(
      contacts.map((c) => (c.id === id ? { ...c, smsEnabled: !c.smsEnabled } : c))
    );
  };

  const setPrimary = (id: string) => {
    onSaveContacts(
      contacts.map((c) => ({ ...c, isPrimary: c.id === id }))
    );
  };

  const deleteContact = (id: string) => {
    const remaining = contacts.filter((c) => c.id !== id);
    if (remaining.length > 0 && !remaining.some((c) => c.isPrimary)) {
      remaining[0] = { ...remaining[0], isPrimary: true };
    }
    onSaveContacts(remaining);
  };

  const previewSms = buildEmergencySmsText({
    profile: medicalProfile,
    lat: location.lat,
    lng: location.lng,
    triggerLabel: 'Crash Sensor',
  });
  const smsHref = buildSmsHref(contacts, previewSms);

  const copyPreview = async () => {
    try {
      await navigator.clipboard.writeText(previewSms);
      setCopiedPreview(true);
      window.setTimeout(() => setCopiedPreview(false), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Emergency Contacts + Manual Emergency Numbers */}
      <div className="lg:col-span-6 space-y-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
          <div>
            <div className="text-xs font-medium text-slate-500">Phase 1 · Saved Locally on Device</div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              Emergency Contacts
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Contacts enabled for SMS receive your live Google Maps coordinates and blood group when the 30-second countdown expires.
            </p>
          </div>

          {contacts.length === 0 ? (
            <div className="p-6 text-center border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
              No emergency contacts saved yet. Add at least one trusted contact below.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {contacts.map((contact) => (
                <div
                  key={contact.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white hover:bg-slate-50 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {contact.name}
                      </span>
                      <span className="text-xs text-slate-500">· {contact.relation}</span>
                      {contact.isPrimary && (
                        <span className="text-xs font-semibold text-red-700">· Primary</span>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-600">
                      {contact.phone}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPrimary(contact.id)}
                      title="Set as primary contact"
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 cursor-pointer ${
                        contact.isPrimary
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Star className="w-3.5 h-3.5" />
                      Primary
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleSms(contact.id)}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                        contact.smsEnabled
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      SMS {contact.smsEnabled ? 'On' : 'Off'}
                    </button>

                    <button
                      type="button"
                      onClick={() => deleteContact(contact.id)}
                      aria-label={`Remove ${contact.name}`}
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Add Contact Form */}
          <form onSubmit={handleAddContact} className="pt-4 border-t border-slate-100 space-y-3">
            <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-slate-600" />
              Add New Contact (Use your own or a friend&apos;s number for safe testing)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <input
                type="text"
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                placeholder="Relation (e.g. Parent, Friend)"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 00000"
                className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Save Contact
              </button>
            </div>
          </form>
        </section>

        {/* Manual Emergency & India Toll-Free Numbers Section */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div>
            <div className="text-xs font-medium text-slate-500">
              Auto-Dial Fallback &amp; Zero-Balance Helplines
            </div>
            <h2 className="mt-1 text-xl font-bold text-slate-900 flex items-center gap-2">
              <PhoneCall className="w-5 h-5 text-red-600" />
              Manual Emergency Numbers
            </h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Add local police, highway patrol, hospital ER, or backup numbers manually. India emergency numbers (<span className="font-mono font-semibold">112</span>, <span className="font-mono font-semibold">108</span>, <span className="font-mono font-semibold">100</span>) work even without active SIM recharge.
            </p>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {customNumbers.map((item) => (
              <div
                key={item.id}
                className="p-3.5 flex items-center justify-between gap-3 bg-white hover:bg-slate-50"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">{item.label}</span>
                    {item.worksWithoutRecharge && (
                      <span className="text-xs font-medium text-emerald-700">
                        · Works with ₹0 balance
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-600">
                    {item.number}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={`tel:${item.number}`}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    Call
                  </a>
                  <button
                    type="button"
                    onClick={() => deleteCustomNumber(item.id)}
                    aria-label={`Delete ${item.label}`}
                    className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddCustomNumber} className="pt-3 border-t border-slate-100 space-y-3">
            <div className="text-xs font-semibold text-slate-800">Add Custom Emergency Number</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="Label (e.g. Local Trauma Center)"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <input
                type="tel"
                required
                value={customPhone}
                onChange={(e) => setCustomPhone(e.target.value)}
                placeholder="Number (e.g. 112 or +91 ...)"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={worksNoRecharge}
                  onChange={(e) => setWorksNoRecharge(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
                Toll-free / works without SIM recharge
              </label>
              <button
                type="submit"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Emergency Number
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Right Column: Medical ID + Live SMS Preview */}
      <div className="lg:col-span-6 space-y-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-slate-500">First-Responder Summary</div>
              <h2 className="mt-1 text-xl font-bold text-slate-900 flex items-center gap-2">
                <HeartPulse className="w-5 h-5 text-red-600" />
                Medical ID Profile
              </h2>
            </div>
            <span className="font-display text-lg font-bold text-red-700">
              {medicalProfile.bloodGroup}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Driver / Rider Name
              </label>
              <input
                type="text"
                value={medicalProfile.fullName}
                onChange={(e) =>
                  onSaveMedicalProfile({ ...medicalProfile, fullName: e.target.value })
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Blood Group
              </label>
              <select
                value={medicalProfile.bloodGroup}
                onChange={(e) =>
                  onSaveMedicalProfile({
                    ...medicalProfile,
                    bloodGroup: e.target.value as MedicalProfile['bloodGroup'],
                  })
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Allergies
              </label>
              <input
                type="text"
                value={medicalProfile.allergies}
                onChange={(e) =>
                  onSaveMedicalProfile({ ...medicalProfile, allergies: e.target.value })
                }
                placeholder="e.g. Penicillin, Sulfa drugs"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Medications / Conditions
              </label>
              <input
                type="text"
                value={medicalProfile.medications}
                onChange={(e) =>
                  onSaveMedicalProfile({ ...medicalProfile, medications: e.target.value })
                }
                placeholder="e.g. Insulin, Asthma"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Emergency Responder Notes
            </label>
            <textarea
              rows={2}
              value={medicalProfile.emergencyNotes}
              onChange={(e) =>
                onSaveMedicalProfile({ ...medicalProfile, emergencyNotes: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={medicalProfile.organDonor}
              onChange={(e) =>
                onSaveMedicalProfile({ ...medicalProfile, organDonor: e.target.checked })
              }
              className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
            />
            Registered Organ Donor
          </label>
        </section>

        {/* Live SMS Payload Preview */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Generated SMS Alert Preview</h3>
            <button
              type="button"
              onClick={copyPreview}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedPreview ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedPreview ? 'Copied' : 'Copy Text'}
            </button>
          </div>
          <p className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs text-slate-700 leading-relaxed break-words">
            {previewSms}
          </p>
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-500">
              Recipients: {contacts.filter((c) => c.smsEnabled).map((c) => c.name).join(', ') || 'None selected'}
            </span>
            <a
              href={smsHref}
              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Test SMS Draft
            </a>
          </div>

          <p className="pt-3 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
            Privacy guarantee: Contacts, manual emergency numbers, blood group, and medical notes remain stored locally on your device (<code className="font-mono">localStorage</code>) and are only shared when you open SMS, WhatsApp, or 112.
          </p>
        </section>
      </div>
    </div>
  );
};

```

## `src/components/BuildGuideView.tsx`

```tsx
import React, { useState } from 'react';
import { Check, Copy, Cpu, Printer, ShieldAlert } from 'lucide-react';
import { BuildChecklistState } from '../types/safety';

interface BuildGuideViewProps {
  checklist: BuildChecklistState;
  onToggleTask: (taskId: string) => void;
}

interface BuildPhase {
  id: string;
  phaseTitle: string;
  subtitle: string;
  kotlinPrompt: string;
  tasks: Array<{ id: string; label: string }>;
}

const PHASES: BuildPhase[] = [
  {
    id: 'phase-1',
    phaseTitle: '01. Phase 1 — SOS Basics',
    subtitle: 'Contacts screen, manual SOS button, GPS coordinates, and SMS map link.',
    kotlinPrompt:
      'In Android Studio (Kotlin + Jetpack Compose), create Phase 1 of RoadGuard SOS: a Contacts screen storing emergency contacts and blood group in Room/DataStore, plus a Home screen with a big SOS button that reads FusedLocationProviderClient GPS coordinates and opens/sends an SMS containing a https://maps.google.com/?q=LAT,LNG link.',
    tasks: [
      { id: 'p1-contacts', label: 'Save emergency contacts and medical ID (blood group, allergies)' },
      { id: 'p1-gps', label: 'Fetch current GPS latitude and longitude on SOS press' },
      { id: 'p1-sms', label: 'Format Google Maps link SMS and test with own phone number' },
    ],
  },
  {
    id: 'phase-2',
    phaseTitle: '02. Phase 2 — Crash Detection',
    subtitle: 'Accelerometer, gyroscope, speed delta fusion, and 30-second alarm countdown.',
    kotlinPrompt:
      'Add Phase 2 to our Kotlin app: register SensorManager listeners for TYPE_ACCELEROMETER and TYPE_GYROSCOPE at SENSOR_DELAY_GAME. Trigger a 30-second full-screen CountdownActivity with ToneGenerator alarm, vibration, and an "I\'m OK" cancel button only when impact > 4G coincides with a sharp GPS speed drop and post-impact stillness.',
    tasks: [
      { id: 'p2-sensors', label: 'Read accelerometer, gyroscope tilt, and GPS speed smoothly' },
      { id: 'p2-fusion', label: 'Combine impact spike + sharp speed drop + bike lean/fall rules' },
      { id: 'p2-countdown', label: 'Build 30s audible countdown screen with large "I\'m OK" cancel button' },
    ],
  },
  {
    id: 'phase-3',
    phaseTitle: '03. Phase 3 — Smart Features & Auto-Dial 112 Fallback',
    subtitle: 'Bluetooth driving mode, hospital finder, ACTION_CALL auto-dialing, and India zero-balance 112 fallback.',
    kotlinPrompt:
      'Implement Phase 3: detect car Bluetooth + ActivityRecognitionClient IN_VEHICLE transitions to start DrivingModeForegroundService. Add Places SDK (New) hospital finder, and use TelecomManager/Intent.ACTION_CALL (CALL_PHONE) to auto-dial the primary emergency contact—if the call disconnects due to no balance/recharge or fails within 8s, automatically fall back to dialing 112 (India toll-free emergency number).',
    tasks: [
      { id: 'p3-bt', label: 'Auto-start driving mode on car Bluetooth + vehicle motion' },
      { id: 'p3-hospitals', label: 'Display nearby hospitals using Google Maps & Places API (New)' },
      { id: 'p3-112', label: 'Auto-dial primary contact with automatic fallback to 112 if SIM has no recharge' },
    ],
  },
  {
    id: 'phase-4',
    phaseTitle: '04. Phase 4 — Polish & Testing',
    subtitle: 'Battery optimization, foreground permissions, false-alarm tuning, and Play policy.',
    kotlinPrompt:
      'Audit RoadGuard SOS for Android 14+ foregroundServiceType="location", runtime permission prompts (Location, Activity Recognition, Notifications), adaptive sensor sampling to cut battery drain, and replace direct SEND_SMS with a backend Twilio/SMS relay endpoint for Google Play compliance.',
    tasks: [
      { id: 'p4-perms', label: 'Verify Android foreground notification and all runtime permissions' },
      { id: 'p4-tuning', label: 'Bench-test dropped phone and speed bump false-alarm rejection' },
      { id: 'p4-policy', label: 'Add Privacy Policy and switch Play Store builds to backend SMS relay' },
    ],
  },
  {
    id: 'phase-5',
    phaseTitle: '05. Hardware Add-On — ESP32 Standalone Node',
    subtitle: 'Vehicle-mounted crash beacon working independently of a smartphone.',
    kotlinPrompt:
      'Write ESP32 Arduino/PlatformIO firmware interfacing an MPU6050 accelerometer/gyro, NEO-6M GPS module, and SIM800L GSM modem to detect > 4G vehicle impacts, wait 30 seconds for a physical cancel push-button, and dispatch an SMS with Google Maps coordinates.',
    tasks: [
      { id: 'p5-wiring', label: 'Wire ESP32 + MPU6050 IMU + NEO-6M GPS + SIM800L GSM + buzzer' },
      { id: 'p5-button', label: 'Add physical dashboard "I\'m OK" cancel button and 30s piezo alarm' },
    ],
  },
];

export const BuildGuideView: React.FC<BuildGuideViewProps> = ({ checklist, onToggleTask }) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const totalTasks = PHASES.reduce((acc, p) => acc + p.tasks.length, 0);
  const completedTasks = PHASES.reduce(
    (acc, p) => acc + p.tasks.filter((t) => checklist[t.id]).length,
    0
  );

  const copyPrompt = async (id: string, prompt: string) => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Print Action */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>Android Studio · Kotlin</span>
            <span aria-hidden="true">·</span>
            <span>Google Maps &amp; Places API</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {completedTasks}/{totalTasks} tasks complete
            </span>
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Club Build Guide &amp; Architecture Brief
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            Step-by-step build plan from Phase 1 SOS basics in Android Studio to standalone ESP32 vehicle hardware, plus real-world constraints to plan for.
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="no-print min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          Print 1-Page Club Doc
        </button>
      </section>

      {/* Architecture Flow Summary */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6">
        <h2 className="text-base font-bold text-slate-900">End-to-End Crash Response Flow</h2>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-5 gap-3">
          {[
            { step: '1. Driving Mode', detail: 'Starts automatically via car Bluetooth + motion, or manual toggle.' },
            { step: '2. Sensor Watch', detail: 'Reads accelerometer, gyroscope, and GPS speed in background.' },
            { step: '3. Crash Fusion', detail: 'Combines impact spike, sharp speed drop, and bike tilt/fall.' },
            { step: '4. 30s Countdown', detail: 'Vibrates and sounds alarm; tap "I\'m OK" to cancel false alarm.' },
            { step: '5. Alert & Care', detail: 'Sends SMS with Google Maps link, shows hospitals, helps call 112.' },
          ].map((item) => (
            <div key={item.step} className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-xs font-bold text-slate-900">{item.step}</div>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Phases + Copyable AI Prompts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {PHASES.map((phase) => (
          <section
            key={phase.id}
            className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{phase.phaseTitle}</h3>
                  <p className="mt-0.5 text-xs text-slate-600">{phase.subtitle}</p>
                </div>
                {phase.id === 'phase-5' && <Cpu className="w-4 h-4 text-slate-500 shrink-0" />}
              </div>

              <div className="mt-4 space-y-2">
                {phase.tasks.map((task) => {
                  const checked = Boolean(checklist[task.id]);
                  return (
                    <label
                      key={task.id}
                      className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer py-1"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleTask(task.id)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                      />
                      <span className={checked ? 'line-through text-slate-400' : ''}>
                        {task.label}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-xs font-semibold text-slate-700">
                  AI Prompt for Android Studio / Hardware
                </span>
                <button
                  type="button"
                  onClick={() => copyPrompt(phase.id, phase.kotlinPrompt)}
                  className="no-print text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedId === phase.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedId === phase.id ? 'Copied' : 'Copy Prompt'}
                </button>
              </div>
              <p className="p-3 bg-slate-50 border border-slate-200 rounded-xl font-mono text-[11px] text-slate-700 leading-relaxed">
                {phase.kotlinPrompt}
              </p>
            </div>
          </section>
        ))}
      </div>

      {/* Hard Parts, Safe Testing & Pre-Release Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Hard Parts to Plan For</h3>
          <ul className="space-y-2 text-xs text-slate-600 leading-relaxed">
            <li>
              <strong className="text-slate-900">False alarms:</strong> Dropped phones or speed bumps mimic crashes; tuning requires real-world filtering.
            </li>
            <li>
              <strong className="text-slate-900">Background limits:</strong> Android requires a visible foreground notification plus Location, Activity, Notification, and SMS permissions.
            </li>
            <li>
              <strong className="text-slate-900">SMS rules:</strong> Google Play restricts direct <code className="font-mono">SEND_SMS</code> permission—production Play Store releases should route alerts via a backend SMS API.
            </li>
            <li>
              <strong className="text-slate-900">Hospitals:</strong> Apps show nearby hospitals and call 112; direct hospital messaging requires formal ER partnerships.
            </li>
          </ul>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Safe Testing Rules &amp; Costs</h3>
          <ul className="space-y-2 text-xs text-slate-600 leading-relaxed">
            <li>
              <strong className="text-slate-900">Simulate safely:</strong> Test crash logic by shaking the phone in Test Mode—never by real driving or crashing.
            </li>
            <li>
              <strong className="text-slate-900">Protect emergency lines:</strong> Test SMS with your own or a friend&apos;s number and never auto-call 112 during testing.
            </li>
            <li>
              <strong className="text-slate-900">Free to start:</strong> Android Studio, phone testing, and Google Maps Platform free usage credit cost $0; later costs are per-SMS provider fees and the one-time Play Store fee.
            </li>
          </ul>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-red-600" />
            Before Real People Use It
          </h3>
          <ul className="space-y-2 text-xs text-slate-600 leading-relaxed">
            <li>
              <strong className="text-slate-900">Privacy Policy:</strong> Publish a clear policy covering GPS location, sensor telemetry, and saved contacts.
            </li>
            <li>
              <strong className="text-slate-900">Safety Disclaimer:</strong> State clearly that this app does not replace built-in Pixel/iPhone crash detection or official 112 services.
            </li>
            <li>
              <strong className="text-slate-900">Code Review:</strong> Have an experienced developer review the crash threshold and alert dispatch code before public release.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
};

```

