import {
  WearableHeartRateReading,
  WearableProvider,
  WearableStatusEvent,
} from './types';

const HEART_RATE_SERVICE_UUID = 0x180d;
const HEART_RATE_MEASUREMENT_CHAR_UUID = 0x2a37;

interface BluetoothRemoteGATTCharacteristicLike {
  startNotifications(): Promise<BluetoothRemoteGATTCharacteristicLike>;
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
  value?: DataView;
}

interface BluetoothDeviceLike {
  name?: string;
  gatt?: {
    connected: boolean;
    connect(): Promise<{
      getPrimaryService(service: number): Promise<{
        getCharacteristic(char: number): Promise<BluetoothRemoteGATTCharacteristicLike>;
      }>;
    }>;
    disconnect(): void;
  };
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

export function isWebBluetoothSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'bluetooth' in navigator &&
    typeof (navigator as Navigator & { bluetooth?: { requestDevice?: unknown } }).bluetooth
      ?.requestDevice === 'function'
  );
}

/**
 * Parses standard Bluetooth SIG Heart Rate Measurement (0x2A37) notification payload.
 */
export function parseHeartRateMeasurement(data: DataView): number | null {
  if (data.byteLength < 2) return null;
  const flags = data.getUint8(0);
  const isUint16 = (flags & 0x01) !== 0;
  if (isUint16) {
    if (data.byteLength < 3) return null;
    return data.getUint16(1, true);
  }
  return data.getUint8(1);
}

/**
 * Standard Web Bluetooth GATT Heart Rate Provider (Service 0x180D, Characteristic 0x2A37).
 * Note: Standard GATT HR only supplies heart rate & connection status; watchImpactAt and
 * watchStillMoving stay null until paired with a native Wear OS / Health Connect plugin.
 */
export class WebBluetoothHeartRateProvider implements WearableProvider {
  public readonly id = 'web-bluetooth-hr';
  public readonly label = 'Web Bluetooth Heart Rate (GATT 0x180D)';

  private hrListeners = new Set<(reading: WearableHeartRateReading) => void>();
  private statusListeners = new Set<(status: WearableStatusEvent) => void>();
  private device: BluetoothDeviceLike | null = null;
  private characteristic: BluetoothRemoteGATTCharacteristicLike | null = null;

  private readonly handleCharacteristicValueChanged = (event: Event) => {
    const target = event.target as unknown as BluetoothRemoteGATTCharacteristicLike | null;
    const value = target?.value;
    if (!value) return;
    const bpm = parseHeartRateMeasurement(value);
    if (bpm === null) return;
    const reading: WearableHeartRateReading = { bpm, timestamp: Date.now() };
    this.hrListeners.forEach((cb) => cb(reading));
  };

  private readonly handleGattDisconnected = () => {
    this.emitStatus({
      state: 'disconnected',
      connected: false,
      disconnectedAt: Date.now(),
      deviceName: this.device?.name ?? null,
      message: 'Watch disconnected',
    });
  };

  private emitStatus(status: WearableStatusEvent): void {
    this.statusListeners.forEach((cb) => cb(status));
  }

  public async connect(): Promise<void> {
    if (!isWebBluetoothSupported()) {
      const msg = 'Web Bluetooth API is not available in this browser.';
      this.emitStatus({
        state: 'unsupported',
        connected: false,
        disconnectedAt: null,
        deviceName: null,
        message: msg,
      });
      throw new Error(msg);
    }

    this.emitStatus({
      state: 'connecting',
      connected: false,
      disconnectedAt: null,
      deviceName: null,
      message: 'Select a Bluetooth Heart Rate watch or strap…',
    });

    try {
      const ble = (
        navigator as Navigator & {
          bluetooth: {
            requestDevice(options: {
              filters: Array<{ services: number[] }>;
            }): Promise<BluetoothDeviceLike>;
          };
        }
      ).bluetooth;

      const device = await ble.requestDevice({
        filters: [{ services: [HEART_RATE_SERVICE_UUID] }],
      });

      this.device = device;
      device.addEventListener('gattserverdisconnected', this.handleGattDisconnected);

      const server = await device.gatt?.connect();
      if (!server) {
        throw new Error('Failed to open GATT server on selected watch');
      }

      const service = await server.getPrimaryService(HEART_RATE_SERVICE_UUID);
      const characteristic = await service.getCharacteristic(HEART_RATE_MEASUREMENT_CHAR_UUID);
      this.characteristic = characteristic;
      characteristic.addEventListener(
        'characteristicvaluechanged',
        this.handleCharacteristicValueChanged
      );
      await characteristic.startNotifications();

      this.emitStatus({
        state: 'connected',
        connected: true,
        disconnectedAt: null,
        deviceName: device.name || 'Bluetooth HR Watch',
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to connect to Bluetooth wearable';
      this.emitStatus({
        state: 'error',
        connected: false,
        disconnectedAt: Date.now(),
        deviceName: null,
        message,
      });
      throw err;
    }
  }

  public async disconnect(): Promise<void> {
    if (this.characteristic) {
      this.characteristic.removeEventListener(
        'characteristicvaluechanged',
        this.handleCharacteristicValueChanged
      );
      this.characteristic = null;
    }
    if (this.device) {
      this.device.removeEventListener('gattserverdisconnected', this.handleGattDisconnected);
      if (this.device.gatt?.connected) {
        this.device.gatt.disconnect();
      }
      this.device = null;
    }
    this.emitStatus({
      state: 'disconnected',
      connected: false,
      disconnectedAt: Date.now(),
      deviceName: null,
      message: 'Disconnected by user',
    });
  }

  public onHeartRate(cb: (reading: WearableHeartRateReading) => void): () => void {
    this.hrListeners.add(cb);
    return () => this.hrListeners.delete(cb);
  }

  public onStatusChange(cb: (status: WearableStatusEvent) => void): () => void {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }
}

/*
 * EXTENSION POINT — Native Android Wear OS / Health Connect Provider
 * -------------------------------------------------------------------
 * For production Android APKs using Capacitor:
 *   export class NativeWearOsHealthConnectProvider implements WearableProvider { ... }
 * Bridge Wear OS DataLayer MessageClient/ChannelClient + Health Connect HeartRateRecord
 * and watch accelerometer impact / wrist motion events through a Capacitor plugin so
 * watchImpactAt and watchStillMoving are populated with native hardware precision.
 */
