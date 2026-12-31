import {
  CaretakerAlert,
  CaretakerContact,
  CompartmentConfig,
  DeviceSettings,
  DoseLogEntry,
} from '../types/medimate';

const STORAGE_KEYS = {
  compartments: 'medimate_compartments_v1',
  logs: 'medimate_logs_v1',
  caretakers: 'medimate_caretakers_v1',
  alerts: 'medimate_alerts_v1',
  settings: 'medimate_settings_v1',
};

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getOffsetDateString(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export const DEFAULT_COMPARTMENTS: CompartmentConfig[] = [
  {
    id: 1,
    slotLabel: 'Morning',
    scheduledTime: '08:00',
    ledGpio: 18,
    medicineName: 'Amlodipine + Vitamin D3',
    dosage: '1 tablet (5 mg) · After breakfast',
    notes: 'Blood pressure & bone support',
  },
  {
    id: 2,
    slotLabel: 'Afternoon',
    scheduledTime: '13:00',
    ledGpio: 19,
    medicineName: 'Metformin',
    dosage: '1 tablet (500 mg) · With lunch',
    notes: 'Blood glucose control',
  },
  {
    id: 3,
    slotLabel: 'Evening',
    scheduledTime: '18:00',
    ledGpio: 23,
    medicineName: 'Donepezil',
    dosage: '1 tablet (5 mg) · Before dinner',
    notes: 'Memory & cognitive care',
  },
  {
    id: 4,
    slotLabel: 'Night',
    scheduledTime: '21:00',
    ledGpio: 25,
    medicineName: 'Atorvastatin',
    dosage: '1 tablet (10 mg) · Before sleep',
    notes: 'Cholesterol management',
  },
];

export const DEFAULT_SETTINGS: DeviceSettings = {
  patientName: 'Ramesh Rao',
  deviceName: 'MediMate Box · ESP32 + DS3231',
  baudRate: 115200,
  gracePeriodSeconds: 45,
  soundAlertEnabled: true,
  desktopNotifyEnabled: true,
  telegramChatId: '',
  telegramAlertsEnabled: true,
};

export const DEFAULT_CARETAKERS: CaretakerContact[] = [
  {
    id: 'ct-1',
    name: 'Priya Nair',
    relationship: 'Primary Caretaker (Daughter)',
    phone: '+91 98450 11223',
    email: 'priya.family@example.com',
    notifyByDefault: true,
  },
  {
    id: 'ct-2',
    name: 'Dr. Arvind Menon',
    relationship: 'Attending Physician',
    phone: '+91 98450 44556',
    email: 'clinic.menon@example.com',
    notifyByDefault: false,
  },
];

function timeStringToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function buildTodayBaselineLogs(
  compartments: CompartmentConfig[],
  graceSeconds: number
): DoseLogEntry[] {
  const today = getTodayDateString();
  const now = new Date();
  const nowMs = now.getTime();

  return compartments.map((comp) => {
    const [h, m] = comp.scheduledTime.split(':').map(Number);
    const schedDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0, 0);
    const schedMs = schedDate.getTime();
    const id = `${today}-c${comp.id}`;

    if (nowMs < schedMs) {
      return {
        id,
        date: today,
        compartmentId: comp.id,
        slotLabel: comp.slotLabel,
        medicineName: comp.medicineName,
        dosage: comp.dosage,
        scheduledTime: comp.scheduledTime,
        status: 'upcoming',
      };
    }

    if (nowMs <= schedMs + graceSeconds * 1000) {
      return {
        id,
        date: today,
        compartmentId: comp.id,
        slotLabel: comp.slotLabel,
        medicineName: comp.medicineName,
        dosage: comp.dosage,
        scheduledTime: comp.scheduledTime,
        status: 'due',
        dueSince: schedDate.toISOString(),
      };
    }

    // Earlier compartments today: Morning taken on time, Afternoon missed if past, etc.
    if (comp.id === 1) {
      return {
        id,
        date: today,
        compartmentId: comp.id,
        slotLabel: comp.slotLabel,
        medicineName: comp.medicineName,
        dosage: comp.dosage,
        scheduledTime: comp.scheduledTime,
        status: 'taken',
        acknowledgedAt: new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate(),
          8,
          4
        ).toISOString(),
        source: 'esp32_button',
      };
    }

    return {
      id,
      date: today,
      compartmentId: comp.id,
      slotLabel: comp.slotLabel,
      medicineName: comp.medicineName,
      dosage: comp.dosage,
      scheduledTime: comp.scheduledTime,
      status: 'missed',
      source: 'system_timeout',
      notes: 'No GPIO 27 push-button acknowledgment recorded within grace window.',
    };
  });
}

function buildPastHistoryLogs(compartments: CompartmentConfig[]): DoseLogEntry[] {
  const history: DoseLogEntry[] = [];
  const yesterday = getOffsetDateString(1);
  const twoDaysAgo = getOffsetDateString(2);

  const pastDays: Array<{ date: string; missedIds: number[] }> = [
    { date: yesterday, missedIds: [3] },
    { date: twoDaysAgo, missedIds: [] },
  ];

  for (const day of pastDays) {
    for (const comp of compartments) {
      const [h, m] = comp.scheduledTime.split(':').map(Number);
      const isMissed = day.missedIds.includes(comp.id);
      const ackDate = new Date(`${day.date}T00:00:00`);
      ackDate.setHours(h, m + 3, 18);

      history.push({
        id: `${day.date}-c${comp.id}`,
        date: day.date,
        compartmentId: comp.id,
        slotLabel: comp.slotLabel,
        medicineName: comp.medicineName,
        dosage: comp.dosage,
        scheduledTime: comp.scheduledTime,
        status: isMissed ? 'missed' : 'taken',
        acknowledgedAt: isMissed ? undefined : ackDate.toISOString(),
        source: isMissed ? 'system_timeout' : 'esp32_button',
        notes: isMissed ? 'Grace period elapsed without push-button press.' : undefined,
      });
    }
  }

  return history;
}

export function loadCompartments(): CompartmentConfig[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.compartments);
    if (raw) {
      const parsed = JSON.parse(raw) as CompartmentConfig[];
      if (Array.isArray(parsed) && parsed.length === 4) return parsed;
    }
  } catch {
    // ignore storage corruption
  }
  return DEFAULT_COMPARTMENTS;
}

export function saveCompartments(compartments: CompartmentConfig[]): void {
  localStorage.setItem(STORAGE_KEYS.compartments, JSON.stringify(compartments));
}

export function loadSettings(): DeviceSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.settings);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DeviceSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        gracePeriodSeconds:
          typeof parsed.gracePeriodSeconds === 'number'
            ? parsed.gracePeriodSeconds
            : DEFAULT_SETTINGS.gracePeriodSeconds,
      };
    }
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

export function saveSettings(settings: DeviceSettings): void {
  localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
}

export function loadCaretakers(): CaretakerContact[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.caretakers);
    if (raw) {
      const parsed = JSON.parse(raw) as CaretakerContact[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return DEFAULT_CARETAKERS;
}

export function saveCaretakers(caretakers: CaretakerContact[]): void {
  localStorage.setItem(STORAGE_KEYS.caretakers, JSON.stringify(caretakers));
}

export function loadDoseLogs(compartments: CompartmentConfig[], graceSeconds: number): DoseLogEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.logs);
    if (raw) {
      const parsed = JSON.parse(raw) as DoseLogEntry[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const today = getTodayDateString();
        const hasToday = parsed.some((item) => item.date === today);
        if (hasToday) return parsed;
        const todayLogs = buildTodayBaselineLogs(compartments, graceSeconds);
        return [...todayLogs, ...parsed];
      }
    }
  } catch {
    // ignore
  }
  return [...buildTodayBaselineLogs(compartments, graceSeconds), ...buildPastHistoryLogs(compartments)];
}

export function saveDoseLogs(logs: DoseLogEntry[]): void {
  localStorage.setItem(STORAGE_KEYS.logs, JSON.stringify(logs));
}

export function loadAlerts(logs: DoseLogEntry[], caretakers: CaretakerContact[]): CaretakerAlert[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.alerts);
    if (raw) {
      const parsed = JSON.parse(raw) as CaretakerAlert[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }

  // Generate initial alerts for any missed doses on record
  const defaultRecipients = caretakers.filter((c) => c.notifyByDefault).map((c) => c.id);
  const today = getTodayDateString();

  return logs
    .filter((log) => log.status === 'missed')
    .map((log) => ({
      id: `alert-${log.id}`,
      doseLogId: log.id,
      date: log.date,
      compartmentId: log.compartmentId,
      slotLabel: log.slotLabel,
      medicineName: log.medicineName,
      scheduledTime: log.scheduledTime,
      triggeredAt: new Date().toISOString(),
      status: log.date === today ? 'active' : 'resolved',
      resolvedAt: log.date === today ? undefined : new Date().toISOString(),
      dispatchedTo: defaultRecipients,
      message: `${log.slotLabel} dose (${log.medicineName}) scheduled for ${formatTime12h(log.scheduledTime)} was not acknowledged.`,
    }));
}

export function saveAlerts(alerts: CaretakerAlert[]): void {
  localStorage.setItem(STORAGE_KEYS.alerts, JSON.stringify(alerts));
}

export function resetAllLocalData(graceSeconds: number): {
  compartments: CompartmentConfig[];
  logs: DoseLogEntry[];
  caretakers: CaretakerContact[];
  alerts: CaretakerAlert[];
  settings: DeviceSettings;
} {
  Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
  const compartments = DEFAULT_COMPARTMENTS;
  const settings = DEFAULT_SETTINGS;
  const caretakers = DEFAULT_CARETAKERS;
  const logs = [...buildTodayBaselineLogs(compartments, graceSeconds), ...buildPastHistoryLogs(compartments)];
  const alerts = loadAlerts(logs, caretakers);
  return { compartments, logs, caretakers, alerts, settings };
}
