import {
  WearableHeartRateReading,
  WearableProvider,
  WearableStatusEvent,
  WearableTelemetryEvent,
} from './types';

export type MockWatchPreset =
  | 'normal_hr'
  | 'sudden_hr_drop'
  | 'flatline'
  | 'watch_impact'
  | 'wrist_still_moving'
  | 'no_wrist_movement'
  | 'no_data';

/**
 * Deterministic Mock Wearable Provider for safe bench testing and automated unit tests.
 * Simulates: normal HR, sudden HR drop, flatline, watch impact, wrist still moving, and disconnect.
 */
export class MockWearableProvider implements WearableProvider {
  public readonly id = 'mock-wearable';
  public readonly label = 'Mock Smartwatch Simulator (Test Mode)';

  private hrListeners = new Set<(reading: WearableHeartRateReading) => void>();
  private statusListeners = new Set<(status: WearableStatusEvent) => void>();
  private telemetryListeners = new Set<(telemetry: WearableTelemetryEvent) => void>();
  private connected = false;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private currentBpm: number | null = 76;

  private emitStatus(status: WearableStatusEvent): void {
    this.statusListeners.forEach((cb) => cb(status));
  }

  private emitHr(bpm: number, timestamp = Date.now()): void {
    const reading: WearableHeartRateReading = { bpm, timestamp };
    this.hrListeners.forEach((cb) => cb(reading));
  }

  private emitTelemetry(telemetry: WearableTelemetryEvent): void {
    this.telemetryListeners.forEach((cb) => cb(telemetry));
  }

  public async connect(): Promise<void> {
    this.connected = true;
    this.currentBpm = 76;
    this.emitStatus({
      state: 'connected',
      connected: true,
      disconnectedAt: null,
      deviceName: 'Mock RoadWatch Pro',
    });
    this.emitHr(76);

    if (typeof window !== 'undefined' && this.intervalId === null) {
      this.intervalId = setInterval(() => {
        if (!this.connected || this.currentBpm === null) return;
        const jitter = this.currentBpm === 0 ? 0 : Math.round((Math.random() - 0.5) * 3);
        const next = Math.max(0, this.currentBpm + jitter);
        this.emitHr(next);
      }, 2000);
    }
  }

  public async disconnect(atTimestamp = Date.now()): Promise<void> {
    this.connected = false;
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.emitStatus({
      state: 'disconnected',
      connected: false,
      disconnectedAt: atTimestamp,
      deviceName: 'Mock RoadWatch Pro',
      message: 'Simulated watch disconnect',
    });
  }

  public simulateNormalHr(bpm = 78, timestamp = Date.now()): void {
    this.currentBpm = bpm;
    this.emitHr(bpm, timestamp);
    this.emitTelemetry({ simulatedTrend: 'normal' });
  }

  public simulateSuddenHrDrop(bpm = 36, timestamp = Date.now()): void {
    this.currentBpm = bpm;
    this.emitHr(bpm, timestamp);
    this.emitTelemetry({ simulatedTrend: 'sudden_drop' });
  }

  public simulateFlatline(timestamp = Date.now()): void {
    this.currentBpm = 0;
    this.emitHr(0, timestamp);
    this.emitTelemetry({ simulatedTrend: 'flatline' });
  }

  public simulateWatchImpact(timestamp = Date.now()): void {
    this.emitTelemetry({ watchImpactAt: timestamp });
  }

  public simulateWristMoving(moving: boolean): void {
    this.emitTelemetry({ watchStillMoving: moving });
  }

  public simulateNoData(): void {
    this.currentBpm = null;
    this.emitTelemetry({ watchImpactAt: null, watchStillMoving: null, simulatedTrend: 'unknown' });
  }

  public onHeartRate(cb: (reading: WearableHeartRateReading) => void): () => void {
    this.hrListeners.add(cb);
    return () => this.hrListeners.delete(cb);
  }

  public onStatusChange(cb: (status: WearableStatusEvent) => void): () => void {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  public onWatchTelemetry(cb: (telemetry: WearableTelemetryEvent) => void): () => void {
    this.telemetryListeners.add(cb);
    return () => this.telemetryListeners.delete(cb);
  }
}
