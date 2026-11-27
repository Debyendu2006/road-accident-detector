export const COUNTDOWN_SECONDS = 10;
export const CRITICAL_COUNTDOWN_SECONDS = 6;
export const PHONE_ONLY_COUNTDOWN_SECONDS = 20;

export const CRASH_THRESHOLDS = {
  carImpactG: 4.0,
  bikeImpactG: 3.5,
  minPreImpactSpeedKmh: 25,
  minSpeedDropKmh: 20,
  bikeFallRollDeg: 55,
  freeFallMaxG: 0.3,
  freeFallMinDurationMs: 150,
  highPassAlpha: 0.8,
  stillnessMinSec: 2,
  maxPostImpactSpeedKmh: 8,
  hrBaselineWindowMs: 10 * 60 * 1000,
  watchImpactWindowMs: 2000,
  watchDisconnectWindowMs: 3000,
  watchStaleReadingMs: 20000,
} as const;

export const MEDICAL_SAFETY_DISCLAIMER =
  'RoadGuard SOS is a safety aid, not a medical device. It never diagnoses medical or cardiac conditions.';
