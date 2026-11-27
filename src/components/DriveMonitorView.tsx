import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  Car,
  Compass,
  FlaskConical,
  Gauge,
  Navigation,
  PhoneCall,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  SunMedium,
  Users,
  Zap,
} from 'lucide-react';
import { COUNTDOWN_SECONDS, MEDICAL_SAFETY_DISCLAIMER } from '../constants/safety';
import {
  AlertLogEntry,
  CrashDetectionSignals,
  CrashMatrixDecision,
  GeoLocationState,
  SensorSample,
  VehicleMode,
  WearableEvidence,
} from '../types/safety';
import {
  CRASH_THRESHOLDS,
  HighPassGravityFilter,
  evaluateCrashSignals,
  evaluateRollingSensorWindow,
  resolveCrashConfirmationMatrix,
} from '../utils/crashEngine';
import { WearableCard } from './WearableCard';

interface DriveMonitorViewProps {
  drivingMode: boolean;
  canArmDrivingMode: boolean;
  onRequireContactForDriveMode: () => void;
  onToggleDrivingMode: (enabled: boolean) => void;
  vehicleMode: VehicleMode;
  onChangeVehicleMode: (mode: VehicleMode) => void;
  location: GeoLocationState;
  liveGpsActive: boolean;
  onToggleLiveGps: () => void;
  gpsLoading: boolean;
  gpsError: string | null;
  wakeLockActive: boolean;
  wakeLockSupported: boolean;
  alertLogs: AlertLogEntry[];
  isDark: boolean;
  webBluetoothSupported: boolean;
  wearableEvidence: WearableEvidence;
  wearableDeviceName: string | null;
  wearableStatusMsg: string | null;
  hrBaselineAvg: number | null;
  hrSampleCount: number;
  activeProviderKind: 'none' | 'ble' | 'mock';
  onConnectBluetooth: () => Promise<void>;
  onDisconnectWearable: () => Promise<void>;
  onConnectMockWatch: () => Promise<void>;
  onMockNormalHr: () => void;
  onMockSuddenDrop: () => void;
  onMockFlatline: () => void;
  onMockWatchImpact: () => void;
  onMockWristMoving: (moving: boolean) => void;
  onMockDisconnect: () => void;
  onMockNoData: () => void;
  onCrashDetected: (
    signals: CrashDetectionSignals,
    triggerType: 'Crash Sensor' | 'Bike Fall' | 'Test Simulation',
    matrixDecision: CrashMatrixDecision,
    isTestMode: boolean
  ) => void;
  onFalseAlarmFiltered: (signals: CrashDetectionSignals, isTestMode: boolean) => void;
  onManualSos: () => void;
  onImmediateSos: () => void;
}

type SensorAutoState = 'auto-active' | 'desktop-baseline';

export const DriveMonitorView: React.FC<DriveMonitorViewProps> = ({
  drivingMode,
  canArmDrivingMode,
  onRequireContactForDriveMode,
  onToggleDrivingMode,
  vehicleMode,
  onChangeVehicleMode,
  location,
  liveGpsActive,
  onToggleLiveGps,
  gpsLoading,
  gpsError,
  wakeLockActive,
  wakeLockSupported,
  alertLogs,
  isDark,
  webBluetoothSupported,
  wearableEvidence,
  wearableDeviceName,
  wearableStatusMsg,
  hrBaselineAvg,
  hrSampleCount,
  activeProviderKind,
  onConnectBluetooth,
  onDisconnectWearable,
  onConnectMockWatch,
  onMockNormalHr,
  onMockSuddenDrop,
  onMockFlatline,
  onMockWatchImpact,
  onMockWristMoving,
  onMockDisconnect,
  onMockNoData,
  onCrashDetected,
  onFalseAlarmFiltered,
  onManualSos,
  onImmediateSos,
}) => {
  const [carBluetoothConnected, setCarBluetoothConnected] = useState(true);
  const [motionConfirmed, setMotionConfirmed] = useState(true);
  const [sensorAutoState, setSensorAutoState] = useState<SensorAutoState>('auto-active');
  const [hardwareStreaming, setHardwareStreaming] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);

  const [currentAccelG, setCurrentAccelG] = useState(0.05);
  const [currentSpeedKmh, setCurrentSpeedKmh] = useState<number | null>(location.speedKmh);
  const [currentRollDeg, setCurrentRollDeg] = useState(2);
  const [lastEvaluation, setLastEvaluation] = useState<CrashDetectionSignals>(() =>
    evaluateCrashSignals({
      vehicleMode,
      impactPeakG: 0.1,
      preImpactSpeedKmh: 54,
      postImpactSpeedKmh: 54,
      rollAngleDeg: 2,
      sustainedStillnessSec: 0,
    })
  );

  const samplesRef = useRef<SensorSample[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simSpikeRef = useRef<{
    accelG: number;
    speedKmh: number;
    rollDeg: number;
    framesLeft: number;
  } | null>(null);
  const hardwareSensorRef = useRef<{
    linearAccelG: number;
    totalAccelG: number;
    rollDeg: number;
    lastEventAt: number;
  }>({
    linearAccelG: 0.05,
    totalAccelG: 1.0,
    rollDeg: 0,
    lastEventAt: 0,
  });
  const gravityFilterRef = useRef(new HighPassGravityFilter(CRASH_THRESHOLDS.highPassAlpha));
  const lastHardwareEvalAtRef = useRef<number>(0);
  const holdIntervalRef = useRef<number | null>(null);
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;
  const wearableRef = useRef(wearableEvidence);
  wearableRef.current = wearableEvidence;

  useEffect(() => {
    if (location.source === 'gps') {
      setCurrentSpeedKmh(location.speedKmh);
    }
  }, [location.source, location.speedKmh]);

  const handleDriveModeToggle = (nextEnabled: boolean) => {
    if (nextEnabled && !canArmDrivingMode) {
      onRequireContactForDriveMode();
      return;
    }
    onToggleDrivingMode(nextEnabled);
  };

  const handleAutoConditionToggle = (type: 'bt' | 'motion', nextVal: boolean) => {
    const nextBt = type === 'bt' ? nextVal : carBluetoothConnected;
    const nextMotion = type === 'motion' ? nextVal : motionConfirmed;
    if (type === 'bt') setCarBluetoothConnected(nextVal);
    if (type === 'motion') setMotionConfirmed(nextVal);

    if (nextBt && nextMotion && !drivingMode) {
      handleDriveModeToggle(true);
    } else if ((!nextBt || !nextMotion) && drivingMode) {
      handleDriveModeToggle(false);
    }
  };

  // Automatically attach Android/device accelerometer & gyroscope listeners with high-pass gravity removal
  useEffect(() => {
    if (!('DeviceMotionEvent' in window)) {
      setSensorAutoState('desktop-baseline');
      return;
    }

    const handleMotion = (event: DeviceMotionEvent) => {
      const accG = event.accelerationIncludingGravity;
      const accLinear = event.acceleration;
      if (!accG && !accLinear) return;

      const xG = accG?.x ?? 0;
      const yG = accG?.y ?? 0;
      const zG = accG?.z ?? 9.81;

      const filtered = gravityFilterRef.current.update(xG, yG, zG);
      let linearAccelG = filtered.linearAccelG;

      // Prefer OS-provided linear acceleration when present, keeping high-pass fallback
      if (
        accLinear &&
        typeof accLinear.x === 'number' &&
        typeof accLinear.y === 'number' &&
        typeof accLinear.z === 'number'
      ) {
        const osMag =
          Math.sqrt(
            accLinear.x * accLinear.x + accLinear.y * accLinear.y + accLinear.z * accLinear.z
          ) / 9.81;
        linearAccelG = Number(Math.max(linearAccelG, osMag).toFixed(3));
      }

      hardwareSensorRef.current = {
        linearAccelG,
        totalAccelG: filtered.totalAccelG,
        rollDeg: hardwareSensorRef.current.rollDeg,
        lastEventAt: Date.now(),
      };
    };

    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (typeof event.gamma === 'number') {
        hardwareSensorRef.current.rollDeg = Math.round(event.gamma);
      }
    };

    window.addEventListener('devicemotion', handleMotion);
    window.addEventListener('deviceorientation', handleOrientation);
    setSensorAutoState('auto-active');

    return () => {
      window.removeEventListener('devicemotion', handleMotion);
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, []);

  // 20Hz Sensor Telemetry, Real-Timestamp Rolling Window Fusion & Waveform Renderer
  useEffect(() => {
    const tick = window.setInterval(() => {
      const now = Date.now();
      const hasLiveHardware = now - hardwareSensorRef.current.lastEventAt < 2500;
      setHardwareStreaming(hasLiveHardware);

      let accel = 0.06 + Math.random() * 0.08;
      let totalAccel = 1.0 + (Math.random() - 0.5) * 0.08;
      let speed: number | null =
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
        totalAccel = simSpikeRef.current.accelG;
        speed = simSpikeRef.current.speedKmh;
        roll = simSpikeRef.current.rollDeg;
        simSpikeRef.current.framesLeft -= 1;
        if (simSpikeRef.current.framesLeft === 0) {
          simSpikeRef.current = null;
        }
      } else if (hasLiveHardware) {
        accel = hardwareSensorRef.current.linearAccelG;
        totalAccel = hardwareSensorRef.current.totalAccelG;
        roll = hardwareSensorRef.current.rollDeg;
      }

      if (!simSpikeRef.current) {
        setCurrentAccelG(Number(accel.toFixed(2)));
        setCurrentSpeedKmh(speed !== null ? Math.max(0, Math.round(speed)) : null);
        setCurrentRollDeg(Math.round(roll));
      }

      const nextSamples: SensorSample[] = [
        ...samplesRef.current.slice(-119),
        {
          timestamp: now,
          accelG: accel,
          totalAccelG: totalAccel,
          speedKmh: speed !== null ? Math.max(0, speed) : null,
          rollDeg: roll,
        },
      ];
      samplesRef.current = nextSamples;

      // Evaluate real rolling hardware window automatically when phone accelerometer streams
      if (hasLiveHardware && drivingMode && now - lastHardwareEvalAtRef.current > 6000) {
        const rollingEval = evaluateRollingSensorWindow(nextSamples, vehicleMode);
        if (rollingEval) {
          lastHardwareEvalAtRef.current = now;
          setLastEvaluation(rollingEval);
          if (
            rollingEval.confidenceLabel === 'Crash Confirmed' ||
            rollingEval.confidenceLabel === 'Low Confidence (Possible Phone Drop)'
          ) {
            const matrix = resolveCrashConfirmationMatrix({
              phoneImpactAt: now,
              phoneLikelyDropped: rollingEval.phoneLikelyDropped,
              wearable: wearableRef.current,
              now,
            });
            onCrashDetected(
              rollingEval,
              vehicleMode === 'bike' ? 'Bike Fall' : 'Crash Sensor',
              matrix,
              false
            );
          } else if (rollingEval.confidenceLabel === 'Transient Jolt Filtered') {
            onFalseAlarmFiltered(rollingEval, false);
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
      const dark = isDarkRef.current;

      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = dark ? '#1e293b' : '#e2e8f0';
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
      ctx.strokeStyle = dark ? '#ef4444' : '#fca5a5';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(0, thresholdY);
      ctx.lineTo(w, thresholdY);
      ctx.stroke();
      ctx.restore();

      const drawSamples = nextSamples.slice(-80);
      if (drawSamples.length > 1) {
        ctx.strokeStyle = dark ? '#94a3b8' : '#64748b';
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        let startedSpeed = false;
        drawSamples.forEach((s, idx) => {
          if (s.speedKmh === null) return;
          const x = (idx / 79) * w;
          const y = h - (Math.min(s.speedKmh, 120) / 120) * (h - 18) - 9;
          if (!startedSpeed) {
            ctx.moveTo(x, y);
            startedSpeed = true;
          } else {
            ctx.lineTo(x, y);
          }
        });
        ctx.stroke();

        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 2.25;
        ctx.beginPath();
        drawSamples.forEach((s, idx) => {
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

  // TEST MODE Simulator Actions (never trigger real SMS/calls)
  const simulateCarCrash = () => {
    const now = Date.now();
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
      phoneLikelyDropped: false,
    });
    const matrix = resolveCrashConfirmationMatrix({
      phoneImpactAt: now,
      phoneLikelyDropped: false,
      wearable: wearableEvidence,
      now,
    });
    setLastEvaluation(signals);
    onCrashDetected(signals, 'Test Simulation', matrix, true);
  };

  const simulateBikeFall = () => {
    const now = Date.now();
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
      phoneLikelyDropped: false,
    });
    const matrix = resolveCrashConfirmationMatrix({
      phoneImpactAt: now,
      phoneLikelyDropped: false,
      wearable: wearableEvidence,
      now,
    });
    setLastEvaluation(signals);
    onCrashDetected(signals, 'Test Simulation', matrix, true);
  };

  const simulatePhoneDropTest = () => {
    const now = Date.now();
    simSpikeRef.current = { accelG: 4.4, speedKmh: 45, rollDeg: 32, framesLeft: 12 };
    setCurrentAccelG(4.4);
    setCurrentSpeedKmh(45);
    setCurrentRollDeg(32);

    const signals = evaluateCrashSignals({
      vehicleMode,
      impactPeakG: 4.4,
      preImpactSpeedKmh: 45,
      postImpactSpeedKmh: 44,
      rollAngleDeg: 32,
      sustainedStillnessSec: 0,
      phoneLikelyDropped: true,
      freeFallDurationMs: 220,
    });
    const matrix = resolveCrashConfirmationMatrix({
      phoneImpactAt: now,
      phoneLikelyDropped: true,
      wearable: wearableEvidence,
      now,
    });
    setLastEvaluation(signals);
    onCrashDetected(signals, 'Test Simulation', matrix, true);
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
    onFalseAlarmFiltered(signals, true);
  };

  const gLimit = vehicleMode === 'bike' ? CRASH_THRESHOLDS.bikeImpactG : CRASH_THRESHOLDS.carImpactG;

  return (
    <div className="space-y-6">
      {/* Visible Wake Lock & Keep-Open Notice (A4) */}
      {drivingMode && (
        <div
          role="status"
          className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-4 py-3 text-xs text-emerald-950 dark:text-emerald-100 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <SunMedium className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>
              <strong>Keep RoadGuard open on screen</strong> during your drive to monitor motion sensors continuously.{' '}
              {wakeLockSupported
                ? wakeLockActive
                  ? 'Screen Wake Lock is active so the display stays awake.'
                  : 'Screen Wake Lock will re-acquire automatically when focused.'
                : 'Disable auto-lock on older browsers so monitoring stays active.'}
            </span>
          </div>
          <span className="font-mono text-[11px] font-semibold">
            {wakeLockActive ? 'WAKE LOCK ON' : 'FOREGROUND ONLY'}
          </span>
        </div>
      )}

      {/* Missing Contact Guard Notice (A2) */}
      {!canArmDrivingMode && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-4 py-3 text-xs text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Users className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <span>
              <strong>Drive Mode is locked:</strong> Add at least 1 emergency contact before arming automated crash monitoring.
            </span>
          </div>
          <button
            type="button"
            onClick={onRequireContactForDriveMode}
            className="px-3 py-1.5 rounded-lg bg-amber-800 hover:bg-amber-900 text-white font-semibold cursor-pointer"
          >
            Add Emergency Contact
          </button>
        </div>
      )}

      {/* Top Hero Strip: Driving Mode Status & Primary Emergency Control */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Crash Protection Engine</span>
                <span aria-hidden="true">·</span>
                <span>{vehicleMode === 'car' ? 'Four-Wheeler Profile' : 'Two-Wheeler Lean Profile'}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    drivingMode
                      ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                      : 'text-slate-600 dark:text-slate-400'
                  }
                >
                  {drivingMode ? 'Armed & Monitoring' : canArmDrivingMode ? 'Standby' : 'Locked (Add Contact)'}
                </span>
              </div>
              <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                Automated Driving &amp; Crash Detection
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
                Monitors gravity-filtered phone linear acceleration, gyroscope tilt, and GPS speed. Confirmed crashes start a {COUNTDOWN_SECONDS}-second audible countdown and run emergency dispatch.
              </p>
            </div>

            <button
              type="button"
              onClick={() => handleDriveModeToggle(!drivingMode)}
              className={`min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer ${
                drivingMode
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white'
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
                  {canArmDrivingMode ? 'Start Driving Mode' : 'Add Contact First'}
                </>
              )}
            </button>
          </div>

          {/* Vehicle Mode Segmented Switch + Auto-Start Triggers */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div>
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Vehicle Profile
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => onChangeVehicleMode('car')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    vehicleMode === 'car'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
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
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" />
                  Bike
                </button>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Car Bluetooth Trigger
              </span>
              <button
                type="button"
                onClick={() => handleAutoConditionToggle('bt', !carBluetoothConnected)}
                className={`w-full min-h-[44px] px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                  carBluetoothConnected
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                    : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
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
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Motion Confirmation
              </span>
              <button
                type="button"
                onClick={() => handleAutoConditionToggle('motion', !motionConfirmed)}
                className={`w-full min-h-[44px] px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                  motionConfirmed
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                    : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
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
        <section className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{location.source === 'gps' ? 'Live GPS Fix' : 'GPS Status'}</span>
              <span className="font-mono tabular-nums">
                {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
                {location.accuracyMeters !== null ? ` (±${location.accuracyMeters}m)` : ''}
              </span>
            </div>
            <h2 className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white">
              Emergency SOS Activation
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Tap for a {COUNTDOWN_SECONDS}-second countdown, or press and hold 1.5s to run emergency dispatch immediately.
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onManualSos}
              className="w-full min-h-[56px] rounded-xl bg-red-600 hover:bg-red-700 active:scale-[0.99] text-white font-display font-bold text-base tracking-tight transition-all flex items-center justify-center gap-2.5 shadow-sm cursor-pointer"
            >
              <PhoneCall className="w-5 h-5" />
              Trigger SOS ({COUNTDOWN_SECONDS}s)
            </button>

            <button
              type="button"
              onMouseDown={startHoldSos}
              onMouseUp={cancelHoldSos}
              onMouseLeave={cancelHoldSos}
              onTouchStart={startHoldSos}
              onTouchEnd={cancelHoldSos}
              className="relative w-full min-h-[46px] rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950 text-red-900 dark:text-red-200 font-semibold text-xs overflow-hidden flex items-center justify-center gap-2 cursor-pointer select-none"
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

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onToggleLiveGps}
              disabled={gpsLoading}
              className="text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white underline underline-offset-4 cursor-pointer disabled:opacity-50"
            >
              {gpsLoading ? 'Acquiring GPS…' : liveGpsActive ? 'Pause Live GPS' : 'Resume Live GPS'}
            </button>
            <span className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[175px]">
              {gpsError ? gpsError : location.label}
            </span>
          </div>
        </section>
      </div>

      {/* Stage C Smartwatch Card */}
      <WearableCard
        webBluetoothSupported={webBluetoothSupported}
        wearableEvidence={wearableEvidence}
        wearableDeviceName={wearableDeviceName}
        wearableStatusMsg={wearableStatusMsg}
        hrBaselineAvg={hrBaselineAvg}
        hrSampleCount={hrSampleCount}
        activeProviderKind={activeProviderKind}
        onConnectBluetooth={onConnectBluetooth}
        onDisconnect={onDisconnectWearable}
        onConnectMock={onConnectMockWatch}
        onMockNormalHr={onMockNormalHr}
        onMockSuddenDrop={onMockSuddenDrop}
        onMockFlatline={onMockFlatline}
        onMockWatchImpact={onMockWatchImpact}
        onMockWristMoving={onMockWristMoving}
        onMockDisconnect={onMockDisconnect}
        onMockNoData={onMockNoData}
      />

      {/* Live Sensor Telemetry & Safe TEST MODE Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Live Sensor Stream (20 Hz · High-Pass Filtered)
              </h2>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Linear Impact (Crimson)</span>
                <span aria-hidden="true">·</span>
                <span>Speed (Slate)</span>
                <span aria-hidden="true">·</span>
                <span>Threshold {gLimit.toFixed(1)}g</span>
              </div>
            </div>

            <div className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap">
              <Smartphone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              {hardwareStreaming
                ? 'Android Accelerometer Live'
                : sensorAutoState === 'desktop-baseline'
                ? 'Desktop Sensor Baseline'
                : 'Android Accelerometer Auto-Armed'}
            </div>
          </div>

          {/* 4-column Numeric Telemetry Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-red-600" />
                Linear Impact
              </div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                {currentAccelG.toFixed(2)}{' '}
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">g</span>
              </div>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
                GPS Speed
              </div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                {currentSpeedKmh !== null ? currentSpeedKmh : '--'}{' '}
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                  km/h
                </span>
              </div>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
                Tilt / Roll
              </div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                {currentRollDeg}°
              </div>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Detector State
              </div>
              <div
                className={`mt-1 text-sm font-semibold truncate ${
                  lastEvaluation.confidenceLabel === 'Crash Confirmed'
                    ? 'text-red-700 dark:text-red-400'
                    : lastEvaluation.confidenceLabel === 'Low Confidence (Possible Phone Drop)' ||
                      lastEvaluation.confidenceLabel === 'Transient Jolt Filtered'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {lastEvaluation.confidenceLabel}
              </div>
            </div>
          </div>

          {/* Canvas Waveform */}
          <div className="relative h-44 w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <canvas ref={canvasRef} className="w-full h-full block" />
            <div className="absolute top-2.5 left-3 text-[11px] font-mono text-slate-500 dark:text-slate-400 pointer-events-none">
              Crash Threshold: {gLimit.toFixed(1)}g (Gravity Removed)
            </div>
          </div>

          {/* 3-Signal Crash Fusion Evaluation */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                1. Impact &amp; Free-Fall
              </div>
              <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Peak {lastEvaluation.impactPeakG.toFixed(1)}g (limit ≥ {gLimit.toFixed(1)}g)
              </div>
              <div className="mt-1.5 text-xs font-medium text-slate-900 dark:text-white">
                {lastEvaluation.phoneLikelyDropped
                  ? 'Free-Fall Drop Suspected'
                  : lastEvaluation.impactDetected
                  ? 'Triggered'
                  : 'Below Threshold'}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                2. Sharp Speed Drop
              </div>
              <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                {lastEvaluation.preImpactSpeedKmh !== null &&
                lastEvaluation.postImpactSpeedKmh !== null
                  ? `${Math.round(lastEvaluation.preImpactSpeedKmh)} → ${Math.round(lastEvaluation.postImpactSpeedKmh)} km/h`
                  : 'GPS speed N/A'}
              </div>
              <div className="mt-1.5 text-xs font-medium text-slate-900 dark:text-white">
                {lastEvaluation.sharpSpeedDrop ? 'Deceleration Confirmed' : 'Speed Sustained / N/A'}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                3. Tilt &amp; Stillness
              </div>
              <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                Roll {Math.round(Math.abs(lastEvaluation.rollAngleDeg))}°
              </div>
              <div className="mt-1.5 text-xs font-medium text-slate-900 dark:text-white">
                {lastEvaluation.rotationOrStillness ? 'Post-Impact Stationary' : 'Moving Normally'}
              </div>
            </div>
          </div>
        </section>

        {/* Safe TEST MODE Simulator + Foreground Service Notice */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-400">
              <FlaskConical className="w-3.5 h-3.5" />
              <span>TEST MODE · Safe Simulation (Never sends real SMS or calls)</span>
            </div>
            <h2 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
              Simulate Crashes &amp; Phone Drops
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Test Stage A–D crash logic and watch corroboration safely. Simulated triggers never call <code className="font-mono">/api/sos</code> or open real emergency calls.
            </p>

            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                onClick={simulateCarCrash}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950 border border-red-200 dark:border-red-900/60 text-red-900 dark:text-red-100 text-left transition-colors flex items-center justify-between gap-3 cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold">
                    TEST MODE: Simulate Car Impact (6.2g + Stop)
                  </div>
                  <div className="text-xs text-red-700 dark:text-red-300">
                    78 → 0 km/h deceleration · Evaluates phone + watch matrix
                  </div>
                </div>
                <Zap className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={simulateBikeFall}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950 border border-red-200 dark:border-red-900/60 text-red-900 dark:text-red-100 text-left transition-colors flex items-center justify-between gap-3 cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold">
                    TEST MODE: Simulate Bike Fall (4.8g + 74° Roll)
                  </div>
                  <div className="text-xs text-red-700 dark:text-red-300">
                    Impact + lateral lean detection · No real SMS/calls
                  </div>
                </div>
                <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={simulatePhoneDropTest}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950 border border-amber-200 dark:border-amber-900/60 text-amber-950 dark:text-amber-100 text-left transition-colors flex items-center justify-between gap-3 cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold">
                    TEST MODE: Simulate Phone Drop (Free-Fall + 4.4g)
                  </div>
                  <div className="text-xs text-amber-800 dark:text-amber-300">
                    220ms &lt;0.3g free-fall · Opens 20s &ldquo;Did your phone fall?&rdquo; check
                  </div>
                </div>
                <Smartphone className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={simulateFalseAlarmBump}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 text-left transition-colors flex items-center justify-between gap-3 cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold">
                    TEST MODE: Speed Bump Jolt (2.6g Sustained Speed)
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    Tests transient-jolt filter without opening SOS
                  </div>
                </div>
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Android Foreground Service Preview
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {MEDICAL_SAFETY_DISCLAIMER}
            </p>
            <div className="mt-2.5 p-3 rounded-xl bg-slate-900 dark:bg-slate-950 border border-slate-800 text-slate-100 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">RoadGuard Driving Protection</span>
                <span className="text-slate-400 font-mono">
                  {drivingMode ? 'Active' : 'Paused'}
                </span>
              </div>
              <div className="mt-1 text-slate-300">
                {drivingMode
                  ? `Auto-watching accelerometer, gyro & GPS (${vehicleMode === 'bike' ? 'Bike' : 'Car'} mode).`
                  : 'Waiting for emergency contact & manual/Bluetooth start.'}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Incident & Filter Log */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Recent Sensor &amp; Alert Events
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tracks crash decisions (CONFIRMED / CRITICAL / PHONE_ONLY / UNKNOWN), follow-ups, and filtered jolts.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {alertLogs.length} {alertLogs.length === 1 ? 'event' : 'events'}
          </span>
        </div>

        {alertLogs.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-500 dark:text-slate-400">
            No simulated or real events logged yet. Run a test scenario above to inspect detector behavior.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Time</th>
                  <th className="py-2.5 pr-4 font-medium">Trigger</th>
                  <th className="py-2.5 pr-4 font-medium">Outcome</th>
                  <th className="py-2.5 pr-4 font-medium">Matrix / HR</th>
                  <th className="py-2.5 pr-4 font-medium">Details</th>
                  <th className="py-2.5 font-medium text-right">Coordinates</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {alertLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 pr-4 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {log.timestamp}
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                      {log.triggerType}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          log.outcome === 'Dispatched'
                            ? 'text-red-700 dark:text-red-400'
                            : log.outcome === 'Cancelled by User' ||
                              log.outcome === 'Safe Follow-Up Sent'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : log.outcome === 'Simulated'
                            ? 'text-sky-700 dark:text-sky-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {log.outcome}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {log.decisionLabel || '—'}
                      {typeof log.lastHeartRate === 'number' ? ` · ${log.lastHeartRate} bpm` : ''}
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-slate-600 dark:text-slate-300 max-w-md">
                      {log.summary}
                    </td>
                    <td className="py-2.5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 text-right whitespace-nowrap">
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
