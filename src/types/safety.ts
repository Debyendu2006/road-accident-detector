export type AppTab = 'monitor' | 'hospitals' | 'contacts' | 'guide';

export type ThemePreference = 'light' | 'dark';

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
  speedKmh: number | null;
  source: 'gps' | 'acquiring' | 'fallback';
  label: string;
}

export interface SensorSample {
  timestamp: number;
  /** Gravity-removed linear acceleration magnitude (in g) or filtered impact force */
  accelG: number;
  /** Raw total acceleration magnitude including gravity (in g), used for free-fall < 0.3g detection */
  totalAccelG?: number;
  speedKmh: number | null;
  rollDeg: number;
}

export interface CrashDetectionSignals {
  impactDetected: boolean;
  impactPeakG: number;
  sharpSpeedDrop: boolean;
  preImpactSpeedKmh: number | null;
  postImpactSpeedKmh: number | null;
  rotationOrStillness: boolean;
  rollAngleDeg: number;
  phoneLikelyDropped: boolean;
  freeFallDurationMs: number;
  confidenceLabel:
    | 'Normal'
    | 'Transient Jolt Filtered'
    | 'Low Confidence (Possible Phone Drop)'
    | 'Crash Confirmed';
  reason: string;
}

export type HeartRateTrend = 'normal' | 'sudden_drop' | 'flatline' | 'elevated' | 'unknown';

export interface WearableEvidence {
  connected: boolean;
  lastHeartRate: number | null;
  heartRateTrend: HeartRateTrend;
  watchImpactAt: number | null;
  watchStillMoving: boolean | null;
  disconnectedAt: number | null;
  lastReadingAt?: number | null;
}

export type CrashDecision = 'CONFIRMED_CRASH' | 'CRITICAL' | 'PHONE_ONLY_EVENT' | 'UNKNOWN';
export type CrashDecisionLabel = 'CONFIRMED' | 'CRITICAL' | 'PHONE_ONLY' | 'UNKNOWN';

export interface CrashMatrixDecision {
  decision: CrashDecision;
  decisionLabel: CrashDecisionLabel;
  countdownSeconds: number;
  promptHeadline: string;
  reason: string;
  lastHeartRate: number | null;
  unconfirmedLabel?: string;
}

export interface AlertLogEntry {
  id: string;
  timestamp: string;
  triggerType:
    | 'Crash Sensor'
    | 'Bike Fall'
    | 'Manual SOS'
    | 'False Alarm Filtered'
    | 'Test Simulation';
  outcome: 'Dispatched' | 'Cancelled by User' | 'Filtered' | 'Safe Follow-Up Sent' | 'Simulated';
  decisionLabel?: CrashDecisionLabel;
  lastHeartRate?: number | null;
  summary: string;
  coordinates: { lat: number; lng: number };
}

export interface BuildChecklistState {
  [taskId: string]: boolean;
}
