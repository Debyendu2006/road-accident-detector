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
