import { HeartRateTrend } from '../../types/safety';

export interface WearableHeartRateReading {
  bpm: number;
  timestamp: number;
}

export type WearableConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'unsupported'
  | 'error';

export interface WearableStatusEvent {
  state: WearableConnectionState;
  connected: boolean;
  disconnectedAt: number | null;
  deviceName: string | null;
  message?: string;
}

export interface WearableTelemetryEvent {
  watchImpactAt?: number | null;
  watchStillMoving?: boolean | null;
  simulatedTrend?: HeartRateTrend | null;
}

export interface WearableProvider {
  readonly id: string;
  readonly label: string;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  onHeartRate(cb: (reading: WearableHeartRateReading) => void): () => void;
  onStatusChange(cb: (status: WearableStatusEvent) => void): () => void;
  /**
   * Optional extended watch telemetry (used by mock simulator and future native
   * Wear OS DataLayer / Android Health Connect bridges). Standard Web Bluetooth
   * GATT Heart Rate leaves impact and wrist-motion as null.
   */
  onWatchTelemetry?(cb: (telemetry: WearableTelemetryEvent) => void): () => void;
}
