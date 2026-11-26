import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Hospital, PhoneCall, Shield, Users, WifiOff } from 'lucide-react';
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
import { PWAInstallButton } from './components/PWAInstallButton';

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

      {/* Offline Status Banner */}
      {!isOnline && (
        <div
          role="status"
          className="bg-amber-50 border-b border-amber-200 text-amber-950 px-4 py-2 text-xs font-medium flex items-center justify-center gap-2"
        >
          <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          <span>
            Offline Mode — Cached SOS tools, SMS composer, and India 112/108 dialing remain ready.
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
          </>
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
