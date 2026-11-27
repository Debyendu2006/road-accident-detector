import {
  COUNTDOWN_SECONDS,
  CRASH_THRESHOLDS,
  CRITICAL_COUNTDOWN_SECONDS,
  PHONE_ONLY_COUNTDOWN_SECONDS,
} from '../constants/safety';
import {
  CrashDetectionSignals,
  CrashMatrixDecision,
  EmergencyContact,
  HeartRateTrend,
  MedicalProfile,
  SensorSample,
  VehicleMode,
  WearableEvidence,
} from '../types/safety';
import { buildSafeGoogleMapsPointUrl, sanitizePhoneNumber, sanitizePlainText } from './security';

export { CRASH_THRESHOLDS };

/**
 * First-order high-pass filter to separate slow-changing gravity from sudden linear impact.
 */
export class HighPassGravityFilter {
  private gravity: [number, number, number] | null = null;
  private readonly alpha: number;

  constructor(alpha: number = CRASH_THRESHOLDS.highPassAlpha) {
    this.alpha = alpha;
  }

  public reset(): void {
    this.gravity = null;
  }

  public update(x: number, y: number, z: number): { linearAccelG: number; totalAccelG: number } {
    const safeX = Number.isFinite(x) ? x : 0;
    const safeY = Number.isFinite(y) ? y : 0;
    const safeZ = Number.isFinite(z) ? z : 9.81;

    if (!this.gravity) {
      this.gravity = [safeX, safeY, safeZ];
    } else {
      this.gravity[0] = this.alpha * this.gravity[0] + (1 - this.alpha) * safeX;
      this.gravity[1] = this.alpha * this.gravity[1] + (1 - this.alpha) * safeY;
      this.gravity[2] = this.alpha * this.gravity[2] + (1 - this.alpha) * safeZ;
    }

    const lx = safeX - this.gravity[0];
    const ly = safeY - this.gravity[1];
    const lz = safeZ - this.gravity[2];

    const linearAccelG = Math.sqrt(lx * lx + ly * ly + lz * lz) / 9.81;
    const totalAccelG = Math.sqrt(safeX * safeX + safeY * safeY + safeZ * safeZ) / 9.81;

    return {
      linearAccelG: Number(linearAccelG.toFixed(3)),
      totalAccelG: Number(totalAccelG.toFixed(3)),
    };
  }
}

/**
 * Detects a free-fall phase (< ~0.3g for >= 150 ms) preceding the impact spike.
 * Indicates the phone likely fell/dropped, lowering confidence without ever cancelling on its own.
 */
export function detectFreeFallBeforeImpact(
  samples: SensorSample[],
  peakIndex: number
): { phoneLikelyDropped: boolean; freeFallDurationMs: number } {
  if (peakIndex <= 0 || samples.length < 2) {
    return { phoneLikelyDropped: false, freeFallDurationMs: 0 };
  }

  const peakTimestamp = samples[peakIndex].timestamp;
  const searchStartMs = peakTimestamp - 1500;
  let spanStartTs: number | null = null;
  let maxSpanMs = 0;

  for (let i = 0; i <= peakIndex; i++) {
    const s = samples[i];
    if (s.timestamp < searchStartMs) continue;
    const mag = typeof s.totalAccelG === 'number' ? s.totalAccelG : s.accelG;
    if (mag < CRASH_THRESHOLDS.freeFallMaxG) {
      if (spanStartTs === null) {
        spanStartTs = s.timestamp;
      } else {
        const span = s.timestamp - spanStartTs;
        if (span > maxSpanMs) maxSpanMs = span;
      }
    } else {
      spanStartTs = null;
    }
  }

  return {
    phoneLikelyDropped: maxSpanMs >= CRASH_THRESHOLDS.freeFallMinDurationMs,
    freeFallDurationMs: Math.round(maxSpanMs),
  };
}

export function evaluateCrashSignals(params: {
  vehicleMode: VehicleMode;
  impactPeakG: number;
  preImpactSpeedKmh: number | null;
  postImpactSpeedKmh: number | null;
  rollAngleDeg: number;
  sustainedStillnessSec: number;
  phoneLikelyDropped?: boolean;
  freeFallDurationMs?: number;
}): CrashDetectionSignals {
  const {
    vehicleMode,
    impactPeakG,
    preImpactSpeedKmh,
    postImpactSpeedKmh,
    rollAngleDeg,
    sustainedStillnessSec,
    phoneLikelyDropped = false,
    freeFallDurationMs = 0,
  } = params;

  const gLimit = vehicleMode === 'bike' ? CRASH_THRESHOLDS.bikeImpactG : CRASH_THRESHOLDS.carImpactG;
  const impactDetected = Number.isFinite(impactPeakG) && impactPeakG >= gLimit;

  const hasValidSpeed =
    typeof preImpactSpeedKmh === 'number' &&
    Number.isFinite(preImpactSpeedKmh) &&
    typeof postImpactSpeedKmh === 'number' &&
    Number.isFinite(postImpactSpeedKmh);

  const speedDrop = hasValidSpeed ? preImpactSpeedKmh - postImpactSpeedKmh : 0;
  const sharpSpeedDrop =
    hasValidSpeed &&
    preImpactSpeedKmh >= CRASH_THRESHOLDS.minPreImpactSpeedKmh &&
    speedDrop >= CRASH_THRESHOLDS.minSpeedDropKmh &&
    postImpactSpeedKmh <= CRASH_THRESHOLDS.maxPostImpactSpeedKmh;

  const rotationOrStillness =
    vehicleMode === 'bike'
      ? Math.abs(rollAngleDeg) >= CRASH_THRESHOLDS.bikeFallRollDeg ||
        sustainedStillnessSec >= CRASH_THRESHOLDS.stillnessMinSec
      : sustainedStillnessSec >= CRASH_THRESHOLDS.stillnessMinSec;

  // Stage B1: Free-fall before spike flags possible phone drop & lowers confidence,
  // but NEVER silently cancels an alert when an impact meets threshold.
  if (phoneLikelyDropped && impactDetected) {
    return {
      impactDetected,
      impactPeakG,
      sharpSpeedDrop,
      preImpactSpeedKmh: hasValidSpeed ? preImpactSpeedKmh : null,
      postImpactSpeedKmh: hasValidSpeed ? postImpactSpeedKmh : null,
      rotationOrStillness,
      rollAngleDeg,
      phoneLikelyDropped: true,
      freeFallDurationMs,
      confidenceLabel: 'Low Confidence (Possible Phone Drop)',
      reason: `Pre-impact free-fall (${Math.round(freeFallDurationMs)} ms < 0.3g) followed by ${impactPeakG.toFixed(1)}g spike. Asking user to confirm instead of cancelling.`,
    };
  }

  if (impactDetected && rotationOrStillness && (sharpSpeedDrop || !hasValidSpeed)) {
    const speedNote = hasValidSpeed
      ? `with sharp drop from ${Math.round(preImpactSpeedKmh)} km/h to ${Math.round(postImpactSpeedKmh)} km/h`
      : 'with GPS speed unavailable (confirmed via impact + stillness/tilt)';
    return {
      impactDetected,
      impactPeakG,
      sharpSpeedDrop,
      preImpactSpeedKmh: hasValidSpeed ? preImpactSpeedKmh : null,
      postImpactSpeedKmh: hasValidSpeed ? postImpactSpeedKmh : null,
      rotationOrStillness,
      rollAngleDeg,
      phoneLikelyDropped: false,
      freeFallDurationMs,
      confidenceLabel: 'Crash Confirmed',
      reason:
        vehicleMode === 'bike'
          ? `Peak impact ${impactPeakG.toFixed(1)}g ${speedNote} and ${Math.round(Math.abs(rollAngleDeg))}° tilt.`
          : `Peak impact ${impactPeakG.toFixed(1)}g ${speedNote}.`,
    };
  }

  if (impactPeakG >= 2.0 && (!sharpSpeedDrop || !rotationOrStillness)) {
    return {
      impactDetected,
      impactPeakG,
      sharpSpeedDrop,
      preImpactSpeedKmh: hasValidSpeed ? preImpactSpeedKmh : null,
      postImpactSpeedKmh: hasValidSpeed ? postImpactSpeedKmh : null,
      rotationOrStillness,
      rollAngleDeg,
      phoneLikelyDropped,
      freeFallDurationMs,
      confidenceLabel: 'Transient Jolt Filtered',
      reason: hasValidSpeed
        ? 'Impact spike lacked accompanying sustained speed drop or post-impact stillness (typical of a speed bump).'
        : 'Transient jolt without sustained post-impact stillness (GPS speed unavailable).',
    };
  }

  return {
    impactDetected: false,
    impactPeakG,
    sharpSpeedDrop: false,
    preImpactSpeedKmh: hasValidSpeed ? preImpactSpeedKmh : null,
    postImpactSpeedKmh: hasValidSpeed ? postImpactSpeedKmh : null,
    rotationOrStillness: false,
    rollAngleDeg,
    phoneLikelyDropped: false,
    freeFallDurationMs,
    confidenceLabel: 'Normal',
    reason: 'Sensor readings within normal driving envelope.',
  };
}

/**
 * Evaluates a rolling window of sensor samples using real sample timestamps
 * (rather than fixed 55ms spacing) and handles null/missing GPS speeds safely.
 */
export function evaluateRollingSensorWindow(
  samples: SensorSample[],
  vehicleMode: VehicleMode
): CrashDetectionSignals | null {
  if (samples.length < 6) return null;

  const recent = samples.slice(-120);

  let peakG = 0;
  let peakIdx = 0;
  for (let i = 0; i < recent.length; i++) {
    if (recent[i].accelG > peakG) {
      peakG = recent[i].accelG;
      peakIdx = i;
    }
  }

  const gLimit = vehicleMode === 'bike' ? CRASH_THRESHOLDS.bikeImpactG : CRASH_THRESHOLDS.carImpactG;
  if (peakG < 2.0) return null;

  // Partition around peakIdx (falling back to 60/40 only if peak is at very end of window)
  const splitIdx =
    peakIdx > 0 && peakIdx < recent.length - 1
      ? peakIdx
      : Math.max(1, Math.floor(recent.length * 0.6));
  const preWindow = recent.slice(0, splitIdx);
  const postWindow = recent.slice(splitIdx + (peakIdx === splitIdx ? 1 : 0));

  const preSpeeds = preWindow
    .map((s) => s.speedKmh)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const postSpeeds = postWindow
    .map((s) => s.speedKmh)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  const preImpactSpeedKmh = preSpeeds.length > 0 ? Math.max(...preSpeeds) : null;
  const postImpactSpeedKmh =
    postSpeeds.length > 0
      ? postSpeeds.reduce((sum, v) => sum + v, 0) / postSpeeds.length
      : null;

  const maxRollDeg =
    postWindow.length > 0
      ? Math.max(...postWindow.map((s) => Math.abs(s.rollDeg)))
      : Math.abs(recent[peakIdx].rollDeg);

  // Compute post-impact stillness duration from real sample timestamps
  let sustainedStillnessSec = 0;
  if (postWindow.length >= 2) {
    let stillStartTs: number | null = null;
    for (const s of postWindow) {
      const speedCalm = s.speedKmh === null || s.speedKmh <= 5;
      const accelCalm = Math.abs(s.accelG) < 1.35;
      if (speedCalm && accelCalm) {
        if (stillStartTs === null) {
          stillStartTs = s.timestamp;
        } else {
          const spanSec = Math.max(0, (s.timestamp - stillStartTs) / 1000);
          if (spanSec > sustainedStillnessSec) {
            sustainedStillnessSec = spanSec;
          }
        }
      } else {
        stillStartTs = null;
      }
    }
  }

  const freeFall = detectFreeFallBeforeImpact(recent, peakIdx);

  if (peakG >= gLimit || peakG >= 2.2) {
    return evaluateCrashSignals({
      vehicleMode,
      impactPeakG: peakG,
      preImpactSpeedKmh,
      postImpactSpeedKmh,
      rollAngleDeg: maxRollDeg,
      sustainedStillnessSec,
      phoneLikelyDropped: freeFall.phoneLikelyDropped,
      freeFallDurationMs: freeFall.freeFallDurationMs,
    });
  }

  return null;
}

/**
 * Evaluates Stage D Crash-Confirmation Matrix combining phone impact signals with optional wearable evidence.
 * Hard rules:
 * 1) Watch signal alone never triggers SOS (only called after phone confirms an event).
 * 2) Normal or elevated heart rate never cancels or shortens an alert.
 * 3) Only user tapping "I'm OK" can cancel.
 */
export function resolveCrashConfirmationMatrix(params: {
  phoneImpactAt: number;
  phoneLikelyDropped: boolean;
  wearable: WearableEvidence;
  now?: number;
}): CrashMatrixDecision {
  const { phoneImpactAt, phoneLikelyDropped, wearable } = params;
  const now = params.now ?? Date.now();
  const lastHeartRate = wearable.lastHeartRate;

  const watchDisconnectedShortlyAfter =
    wearable.disconnectedAt !== null &&
    wearable.disconnectedAt >= phoneImpactAt - 500 &&
    wearable.disconnectedAt - phoneImpactAt <= CRASH_THRESHOLDS.watchDisconnectWindowMs;

  const watchImpactMatched =
    wearable.watchImpactAt !== null &&
    Math.abs(wearable.watchImpactAt - phoneImpactAt) <= CRASH_THRESHOLDS.watchImpactWindowMs;

  const watchDataStale =
    wearable.connected &&
    (wearable.lastHeartRate === null ||
      (typeof wearable.lastReadingAt === 'number' &&
        now - wearable.lastReadingAt > CRASH_THRESHOLDS.watchStaleReadingMs)) &&
    !watchImpactMatched &&
    wearable.watchStillMoving === null;

  // Row 1: Watch confirms impact within 2s of phone impact
  if (watchImpactMatched && !watchDisconnectedShortlyAfter) {
    const isCriticalVitalsOrImmobilized =
      wearable.heartRateTrend === 'sudden_drop' ||
      wearable.heartRateTrend === 'flatline' ||
      wearable.watchStillMoving === false;

    if (isCriticalVitalsOrImmobilized) {
      return {
        decision: 'CRITICAL',
        decisionLabel: 'CRITICAL',
        countdownSeconds: CRITICAL_COUNTDOWN_SECONDS,
        promptHeadline: 'Critical crash impact detected!',
        reason: `Watch confirmed impact within 2s alongside ${
          wearable.heartRateTrend === 'flatline'
            ? 'heart-rate flatline'
            : wearable.heartRateTrend === 'sudden_drop'
            ? 'sudden heart-rate drop'
            : 'no wrist movement'
        }. Escalated to ${CRITICAL_COUNTDOWN_SECONDS}s emergency countdown.`,
        lastHeartRate,
      };
    }

    return {
      decision: 'CONFIRMED_CRASH',
      decisionLabel: 'CONFIRMED',
      countdownSeconds: COUNTDOWN_SECONDS,
      promptHeadline: 'Are you okay? Crash impact confirmed.',
      reason: `Both phone and watch detected impact within 2s.${
        wearable.heartRateTrend === 'normal' || wearable.heartRateTrend === 'elevated'
          ? ' Heart rate remains monitored without reducing countdown.'
          : ''
      }`,
      lastHeartRate,
    };
  }

  // Row 2: Watch shows no impact + wrist still moving, OR watch disconnected <=3s after impact, OR phoneLikelyDropped
  const watchNoImpactWristMoving =
    wearable.connected && wearable.watchImpactAt === null && wearable.watchStillMoving === true;

  if (watchNoImpactWristMoving || watchDisconnectedShortlyAfter || phoneLikelyDropped) {
    const whyParts: string[] = [];
    if (watchNoImpactWristMoving) whyParts.push('watch reported no impact and wrist is still moving');
    if (watchDisconnectedShortlyAfter) whyParts.push('watch disconnected within 3s of impact');
    if (phoneLikelyDropped) whyParts.push('free-fall phase detected before phone impact');

    return {
      decision: 'PHONE_ONLY_EVENT',
      decisionLabel: 'PHONE_ONLY',
      countdownSeconds: PHONE_ONLY_COUNTDOWN_SECONDS,
      promptHeadline: 'Are you OK? Did your phone fall?',
      reason: `Phone-only event (${whyParts.join('; ')}). Running ${PHONE_ONLY_COUNTDOWN_SECONDS}s alert before dispatching unconfirmed SOS.`,
      lastHeartRate,
      unconfirmedLabel: 'Phone-only event, unconfirmed',
    };
  }

  // Row 3: Watch not connected, no data / stale, or conflicting evidence -> preserve existing countdown flow
  return {
    decision: 'UNKNOWN',
    decisionLabel: 'UNKNOWN',
    countdownSeconds: COUNTDOWN_SECONDS,
    promptHeadline: 'Are you okay? Crash impact detected.',
    reason: watchDataStale
      ? `Watch connected with no recent heart-rate/motion data. Using standard ${COUNTDOWN_SECONDS}s crash flow.`
      : `Watch not connected or evidence inconclusive. Using standard ${COUNTDOWN_SECONDS}s crash flow.`,
    lastHeartRate,
  };
}

/**
 * Classifies current heart rate trend against an in-memory rolling 10-minute baseline.
 */
export function computeHeartRateTrend(
  currentBpm: number | null,
  history: ReadonlyArray<{ bpm: number; timestamp: number }>
): HeartRateTrend {
  if (currentBpm === null || !Number.isFinite(currentBpm)) return 'unknown';
  if (currentBpm <= 15) return 'flatline';

  if (history.length < 3) {
    return currentBpm <= 38 ? 'sudden_drop' : currentBpm >= 135 ? 'elevated' : 'normal';
  }

  const baselineAvg =
    history.reduce((sum, item) => sum + item.bpm, 0) / Math.max(1, history.length);

  if (currentBpm <= 40 || (baselineAvg >= 60 && currentBpm <= baselineAvg * 0.65)) {
    return 'sudden_drop';
  }
  if (currentBpm >= Math.max(130, baselineAvg * 1.45)) {
    return 'elevated';
  }
  return 'normal';
}

export function buildEmergencySmsText(params: {
  profile: MedicalProfile;
  lat: number;
  lng: number;
  triggerLabel: string;
  decisionLabel?: CrashMatrixDecision['decisionLabel'];
  lastHeartRate?: number | null;
  unconfirmedLabel?: string;
}): string {
  const { profile, lat, lng, triggerLabel, decisionLabel, lastHeartRate, unconfirmedLabel } =
    params;
  const name = sanitizePlainText(profile.fullName, 80) || 'Driver';
  const mapsUrl = buildSafeGoogleMapsPointUrl(lat, lng);
  const blood =
    profile.bloodGroup !== 'Unknown'
      ? `Blood Group: ${profile.bloodGroup}`
      : 'Blood Group: Not specified';
  const allergyClean = sanitizePlainText(profile.allergies, 120);
  const notesClean = sanitizePlainText(profile.emergencyNotes, 200);
  const allergyText = allergyClean ? ` | Allergies: ${allergyClean}` : '';
  const notesText = notesClean ? ` | Notes: ${notesClean}` : '';
  const decisionTag = decisionLabel ? ` [${decisionLabel}]` : '';
  const hrText =
    typeof lastHeartRate === 'number' && Number.isFinite(lastHeartRate)
      ? ` | Last HR: ${Math.round(lastHeartRate)} bpm`
      : decisionLabel
      ? ' | Last HR: N/A'
      : '';
  const unconfirmedText = unconfirmedLabel ? ` | ${sanitizePlainText(unconfirmedLabel, 60)}` : '';

  return `EMERGENCY SOS (${sanitizePlainText(triggerLabel, 40)}${decisionTag}): ${name} needs urgent help. Live location: ${mapsUrl} | ${blood}${allergyText}${hrText}${unconfirmedText}${notesText}`;
}

export function buildImOkFollowUpText(params: {
  profile: MedicalProfile;
  lat: number;
  lng: number;
}): string {
  const name = sanitizePlainText(params.profile.fullName, 80) || 'Driver';
  const mapsUrl = buildSafeGoogleMapsPointUrl(params.lat, params.lng);
  return `SAFE UPDATE (I'm OK): ${name} cancelled the previous RoadGuard SOS alert and confirmed they are safe. Location: ${mapsUrl}. No emergency response needed.`;
}

export function buildSmsHref(contacts: EmergencyContact[], bodyText: string): string {
  const recipients = contacts
    .filter((c) => c.smsEnabled)
    .map((c) => sanitizePhoneNumber(c.phone))
    .filter((p) => p.length > 0)
    .join(',');
  const encodedBody = encodeURIComponent(bodyText);
  return recipients ? `sms:${recipients}?body=${encodedBody}` : `sms:?body=${encodedBody}`;
}

export function buildWhatsAppFallbackHref(
  contacts: EmergencyContact[],
  bodyText: string
): string | null {
  const primary =
    contacts.find((c) => c.isPrimary && sanitizePhoneNumber(c.phone).length > 0) ??
    contacts.find((c) => c.smsEnabled && sanitizePhoneNumber(c.phone).length > 0);
  if (!primary) return null;
  const digits = sanitizePhoneNumber(primary.phone).replace(/\D/g, '');
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(bodyText)}`;
}
