import {
  CrashDetectionSignals,
  EmergencyContact,
  MedicalProfile,
  SensorSample,
  VehicleMode,
} from '../types/safety';
import { buildSafeGoogleMapsPointUrl, sanitizePhoneNumber, sanitizePlainText } from './security';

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
  const name = sanitizePlainText(profile.fullName, 80) || 'Driver';
  const mapsUrl = buildSafeGoogleMapsPointUrl(lat, lng);
  const blood = profile.bloodGroup !== 'Unknown' ? `Blood Group: ${profile.bloodGroup}` : 'Blood Group: Not specified';
  const allergyClean = sanitizePlainText(profile.allergies, 120);
  const notesClean = sanitizePlainText(profile.emergencyNotes, 200);
  const allergyText = allergyClean ? ` | Allergies: ${allergyClean}` : '';
  const notesText = notesClean ? ` | Notes: ${notesClean}` : '';

  return `EMERGENCY SOS (${sanitizePlainText(triggerLabel, 40)}): ${name} needs urgent help. Live location: ${mapsUrl} | ${blood}${allergyText}${notesText}`;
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
