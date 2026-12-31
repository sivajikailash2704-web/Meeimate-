export type CompartmentId = 1 | 2 | 3 | 4;

export type DoseStatus = 'upcoming' | 'due' | 'taken' | 'missed';

export type LogSource =
  | 'esp32_wifi'
  | 'esp32_button'
  | 'esp32_serial'
  | 'caregiver_manual'
  | 'system_timeout';

export interface CompartmentConfig {
  id: CompartmentId;
  slotLabel: string;
  scheduledTime: string; // "HH:mm" 24-hour format
  ledGpio: number;
  medicineName: string;
  dosage: string;
  notes: string;
}

export interface DoseLogEntry {
  id: string;
  date: string; // "YYYY-MM-DD"
  compartmentId: CompartmentId;
  slotLabel: string;
  medicineName: string;
  dosage: string;
  scheduledTime: string; // "HH:mm"
  status: DoseStatus;
  dueSince?: string; // ISO string
  acknowledgedAt?: string; // ISO string
  source?: LogSource;
  notes?: string;
}

export interface CaretakerContact {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  email: string;
  notifyByDefault: boolean;
}

export interface CaretakerAlert {
  id: string;
  doseLogId: string;
  date: string;
  compartmentId: CompartmentId;
  slotLabel: string;
  medicineName: string;
  scheduledTime: string;
  triggeredAt: string; // ISO string
  status: 'active' | 'acknowledged' | 'resolved';
  resolvedAt?: string;
  dispatchedTo: string[]; // Contact IDs or labels
  message: string;
}

export interface DeviceSettings {
  patientName: string;
  deviceName: string;
  baudRate: 9600 | 115200;
  gracePeriodSeconds: number;
  soundAlertEnabled: boolean;
  desktopNotifyEnabled: boolean;
  timezoneOffsetMinutes?: number;
  telegramChatId?: string;
  telegramAlertsEnabled?: boolean;
}

export interface Esp32OnlineStatus {
  deviceKey: string;
  lastSeenAt: string | null;
  lastRtcTime: string | null;
  activeCompartment: CompartmentId | null;
  wifiSsid: string | null;
}

export type ActiveView = 'overview' | 'schedule' | 'caretakers';

export interface WebSerialPort {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
}

export interface WebSerialNavigator extends Navigator {
  serial?: {
    requestPort(): Promise<WebSerialPort>;
    getPorts(): Promise<WebSerialPort[]>;
  };
}
