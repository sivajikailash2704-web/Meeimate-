import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type CompartmentId = 1 | 2 | 3 | 4;
type DoseStatus = 'upcoming' | 'due' | 'taken' | 'missed';
type LogSource =
  | 'esp32_wifi'
  | 'esp32_button'
  | 'esp32_serial'
  | 'caregiver_manual'
  | 'system_timeout';

interface CompartmentConfig {
  id: CompartmentId;
  slotLabel: string;
  scheduledTime: string;
  ledGpio: number;
  medicineName: string;
  dosage: string;
  notes: string;
}

interface DoseLogEntry {
  id: string;
  date: string;
  compartmentId: CompartmentId;
  slotLabel: string;
  medicineName: string;
  dosage: string;
  scheduledTime: string;
  status: DoseStatus;
  dueSince?: string;
  acknowledgedAt?: string;
  source?: LogSource;
  notes?: string;
}

interface CaretakerContact {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  email: string;
  notifyByDefault: boolean;
}

interface CaretakerAlert {
  id: string;
  doseLogId: string;
  date: string;
  compartmentId: CompartmentId;
  slotLabel: string;
  medicineName: string;
  scheduledTime: string;
  triggeredAt: string;
  status: 'active' | 'acknowledged' | 'resolved';
  resolvedAt?: string;
  dispatchedTo: string[];
  message: string;
}

interface DeviceSettings {
  patientName: string;
  deviceName: string;
  baudRate: 9600 | 115200;
  gracePeriodSeconds: number;
  soundAlertEnabled: boolean;
  desktopNotifyEnabled: boolean;
  timezoneOffsetMinutes: number;
  telegramChatId?: string;
  telegramAlertsEnabled?: boolean;
}

interface Esp32Status {
  deviceKey: string;
  lastSeenAt: string | null;
  lastRtcTime: string | null;
  activeCompartment: CompartmentId | null;
  wifiSsid: string | null;
}

interface PersistedState {
  settings: DeviceSettings;
  compartments: CompartmentConfig[];
  doseLogs: DoseLogEntry[];
  caretakers: CaretakerContact[];
  alerts: CaretakerAlert[];
  esp32: Esp32Status;
}

const DATA_FILE = path.resolve(__dirname, 'medimate-state.json');

function getLocalNow(tzOffsetMinutes: number): Date {
  // tzOffsetMinutes matches JS Date.getTimezoneOffset() (UTC - local, e.g. +480 for PST, -330 for IST)
  const utcMs = Date.now();
  const localMs = utcMs - tzOffsetMinutes * 60 * 1000;
  return new Date(localMs);
}

function formatDateFromLocal(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatOffsetDate(tzOffsetMinutes: number, daysAgo: number): string {
  const local = getLocalNow(tzOffsetMinutes);
  local.setUTCDate(local.getUTCDate() - daysAgo);
  return formatDateFromLocal(local);
}

function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

function buildTodayLogs(
  compartments: CompartmentConfig[],
  graceSeconds: number,
  tzOffsetMinutes: number
): DoseLogEntry[] {
  const localNow = getLocalNow(tzOffsetMinutes);
  const today = formatDateFromLocal(localNow);
  const nowMinutesSinceMidnight =
    localNow.getUTCHours() * 60 * 60 +
    localNow.getUTCMinutes() * 60 +
    localNow.getUTCSeconds();

  return compartments.map((comp) => {
    const [h, m] = comp.scheduledTime.split(':').map(Number);
    const schedSec = h * 3600 + m * 60;
    const id = `${today}-c${comp.id}`;

    if (nowMinutesSinceMidnight < schedSec) {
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

    if (nowMinutesSinceMidnight <= schedSec + graceSeconds) {
      return {
        id,
        date: today,
        compartmentId: comp.id,
        slotLabel: comp.slotLabel,
        medicineName: comp.medicineName,
        dosage: comp.dosage,
        scheduledTime: comp.scheduledTime,
        status: 'due',
        dueSince: new Date().toISOString(),
      };
    }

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
        acknowledgedAt: new Date().toISOString(),
        source: 'esp32_wifi',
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
      notes: 'No box button press recorded within time limit.',
    };
  });
}

function createInitialState(): PersistedState {
  const settings: DeviceSettings = {
    patientName: 'Ramesh Rao',
    deviceName: 'MediMate Box · ESP32 + DS3231',
    baudRate: 115200,
    gracePeriodSeconds: 45,
    soundAlertEnabled: true,
    desktopNotifyEnabled: true,
    timezoneOffsetMinutes: -330,
    telegramChatId: process.env.TELEGRAM_CHAT_ID?.trim() || '',
    telegramAlertsEnabled: true,
  };

  const compartments: CompartmentConfig[] = [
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

  const caretakers: CaretakerContact[] = [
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

  const todayLogs = buildTodayLogs(
    compartments,
    settings.gracePeriodSeconds,
    settings.timezoneOffsetMinutes
  );

  const yesterday = formatOffsetDate(settings.timezoneOffsetMinutes, 1);
  const pastLogs: DoseLogEntry[] = compartments.map((comp) => ({
    id: `${yesterday}-c${comp.id}`,
    date: yesterday,
    compartmentId: comp.id,
    slotLabel: comp.slotLabel,
    medicineName: comp.medicineName,
    dosage: comp.dosage,
    scheduledTime: comp.scheduledTime,
    status: comp.id === 3 ? 'missed' : 'taken',
    acknowledgedAt: comp.id === 3 ? undefined : new Date(Date.now() - 86400000).toISOString(),
    source: comp.id === 3 ? 'system_timeout' : 'esp32_wifi',
  }));

  const doseLogs = [...todayLogs, ...pastLogs];
  const today = formatDateFromLocal(getLocalNow(settings.timezoneOffsetMinutes));
  const defaultRecipients = caretakers.filter((c) => c.notifyByDefault).map((c) => c.id);

  const alerts: CaretakerAlert[] = doseLogs
    .filter((l) => l.status === 'missed')
    .map((l) => ({
      id: `alert-${l.id}`,
      doseLogId: l.id,
      date: l.date,
      compartmentId: l.compartmentId,
      slotLabel: l.slotLabel,
      medicineName: l.medicineName,
      scheduledTime: l.scheduledTime,
      triggeredAt: new Date().toISOString(),
      status: l.date === today ? 'active' : 'resolved',
      resolvedAt: l.date === today ? undefined : new Date().toISOString(),
      dispatchedTo: defaultRecipients,
      message: `${l.slotLabel} medication (${l.medicineName}) scheduled at ${formatTime12h(
        l.scheduledTime
      )} was not taken.`,
    }));

  return {
    settings,
    compartments,
    doseLogs,
    caretakers,
    alerts,
    esp32: {
      deviceKey: 'medimate-01',
      lastSeenAt: null,
      lastRtcTime: null,
      activeCompartment: null,
      wifiSsid: null,
    },
  };
}

function loadState(): PersistedState {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed && Array.isArray(parsed.compartments) && parsed.compartments.length === 4) {
        return parsed;
      }
    }
  } catch {
    // Fallback to initial state if corrupt
  }
  const initial = createInitialState();
  saveState(initial);
  return initial;
}

function saveState(state: PersistedState): void {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch {
    // Ignore read-only fs errors
  }
}

let state: PersistedState = loadState();
const sseClients = new Set<express.Response>();

function getClientState() {
  return {
    ...state,
    telegramBotConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
  };
}

function broadcastState(): void {
  saveState(state);
  const payload = `data: ${JSON.stringify(getClientState())}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

async function sendTelegramMessage(
  text: string,
  overrideChatId?: string
): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = (
    overrideChatId ??
    state.settings.telegramChatId ??
    process.env.TELEGRAM_CHAT_ID ??
    ''
  ).trim();

  if (!token) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN is not configured in Secrets.' };
  }
  if (!chatId) {
    return { ok: false, error: 'Telegram Chat ID is not set.' };
  }

  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
      }),
    });
    const data = (await resp.json()) as { ok?: boolean; description?: string };
    if (!resp.ok || !data.ok) {
      return { ok: false, error: data.description || `Telegram HTTP ${resp.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach Telegram API.',
    };
  }
}

function ensureTodayLogsExist(): boolean {
  const today = formatDateFromLocal(getLocalNow(state.settings.timezoneOffsetMinutes));
  const hasToday = state.doseLogs.some((l) => l.date === today);
  if (!hasToday) {
    const newToday = buildTodayLogs(
      state.compartments,
      state.settings.gracePeriodSeconds,
      state.settings.timezoneOffsetMinutes
    );
    state.doseLogs = [...newToday, ...state.doseLogs];
    return true;
  }
  return false;
}

function createAlertForDose(log: DoseLogEntry): void {
  const exists = state.alerts.some((a) => a.doseLogId === log.id && a.status !== 'resolved');
  if (exists) return;

  const recipients = state.caretakers.filter((c) => c.notifyByDefault).map((c) => c.id);
  const alertId = `alert-${log.id}-${Date.now()}`;
  const newAlert: CaretakerAlert = {
    id: alertId,
    doseLogId: log.id,
    date: log.date,
    compartmentId: log.compartmentId,
    slotLabel: log.slotLabel,
    medicineName: log.medicineName,
    scheduledTime: log.scheduledTime,
    triggeredAt: new Date().toISOString(),
    status: 'active',
    dispatchedTo: recipients,
    message: `${log.slotLabel} medication (${log.medicineName}) scheduled at ${formatTime12h(
      log.scheduledTime
    )} was not taken.`,
  };
  state.alerts.unshift(newAlert);

  if (state.settings.telegramAlertsEnabled !== false) {
    const telegramText = [
      'MediMate Alert: Medication Not Taken',
      `Resident: ${state.settings.patientName}`,
      `Compartment: ${log.slotLabel} (${log.medicineName})`,
      `Scheduled Time: ${formatTime12h(log.scheduledTime)} on ${log.date}`,
    ].join('\n');

    void sendTelegramMessage(telegramText).then((result) => {
      if (result.ok) {
        state.alerts = state.alerts.map((a) =>
          a.id === alertId
            ? { ...a, dispatchedTo: Array.from(new Set([...a.dispatchedTo, 'Telegram'])) }
            : a
        );
        broadcastState();
      }
    });
  }
}

function markDose(
  compartmentId: CompartmentId,
  status: 'upcoming' | 'taken' | 'missed' | 'due',
  source: LogSource,
  targetDate?: string
): void {
  ensureTodayLogsExist();
  const today = targetDate ?? formatDateFromLocal(getLocalNow(state.settings.timezoneOffsetMinutes));
  const targetId = `${today}-c${compartmentId}`;
  const nowIso = new Date().toISOString();
  const comp = state.compartments.find((c) => c.id === compartmentId);
  if (!comp) return;

  let entry = state.doseLogs.find((l) => l.id === targetId);
  if (!entry) {
    entry = {
      id: targetId,
      date: today,
      compartmentId,
      slotLabel: comp.slotLabel,
      medicineName: comp.medicineName,
      dosage: comp.dosage,
      scheduledTime: comp.scheduledTime,
      status,
    };
    state.doseLogs.unshift(entry);
  }

  entry.status = status;

  if (status === 'upcoming') {
    entry.dueSince = undefined;
    entry.acknowledgedAt = undefined;
    entry.source = undefined;
    entry.notes = undefined;
    if (state.esp32.activeCompartment === compartmentId) {
      state.esp32.activeCompartment = null;
    }
    state.alerts = state.alerts.map((a) =>
      a.doseLogId === targetId && a.status !== 'resolved'
        ? { ...a, status: 'resolved', resolvedAt: nowIso }
        : a
    );
  } else {
    entry.source = source;

    if (status === 'due') {
      entry.dueSince = entry.dueSince ?? nowIso;
      entry.acknowledgedAt = undefined;
      entry.notes = undefined;
      state.esp32.activeCompartment = compartmentId;
    } else if (status === 'taken') {
      entry.acknowledgedAt = nowIso;
      entry.notes =
        source === 'esp32_wifi' || source === 'esp32_button'
          ? 'Confirmed via MediMate box push button.'
          : 'Recorded in caregiver console.';
      if (state.esp32.activeCompartment === compartmentId) {
        state.esp32.activeCompartment = null;
      }
      state.alerts = state.alerts.map((a) =>
        a.doseLogId === targetId && a.status !== 'resolved'
          ? { ...a, status: 'resolved', resolvedAt: nowIso }
          : a
      );
    } else if (status === 'missed') {
      entry.acknowledgedAt = undefined;
      entry.notes =
        source === 'esp32_wifi' || source === 'esp32_serial'
          ? 'Box reported missed dose timeout.'
          : 'Grace window elapsed without button press.';
      if (state.esp32.activeCompartment === compartmentId) {
        state.esp32.activeCompartment = null;
      }
      createAlertForDose(entry);
    }
  }

  broadcastState();
}

// Server-side 1-second schedule watchdog so missed doses are recorded even if no browser is open
setInterval(() => {
  let changed = ensureTodayLogsExist();
  const localNow = getLocalNow(state.settings.timezoneOffsetMinutes);
  const today = formatDateFromLocal(localNow);
  const nowSec =
    localNow.getUTCHours() * 3600 +
    localNow.getUTCMinutes() * 60 +
    localNow.getUTCSeconds();
  const graceSec = state.settings.gracePeriodSeconds;
  const nowMs = Date.now();

  for (const log of state.doseLogs) {
    if (log.date !== today) continue;
    const [h, m] = log.scheduledTime.split(':').map(Number);
    const schedSec = h * 3600 + m * 60;

    if (log.status === 'upcoming' && nowSec >= schedSec && nowSec <= schedSec + graceSec) {
      log.status = 'due';
      log.dueSince = new Date().toISOString();
      state.esp32.activeCompartment = log.compartmentId;
      changed = true;
    } else if (log.status === 'due') {
      const dueOriginMs = log.dueSince ? new Date(log.dueSince).getTime() : nowMs;
      if (nowMs - dueOriginMs >= graceSec * 1000) {
        log.status = 'missed';
        log.source = 'system_timeout';
        const durationText =
          graceSec < 60
            ? `${graceSec} sec`
            : graceSec % 60 === 0
            ? `${graceSec / 60} min`
            : `${Math.floor(graceSec / 60)}m ${graceSec % 60}s`;
        log.notes = `Unacknowledged after ${durationText} time limit.`;
        if (state.esp32.activeCompartment === log.compartmentId) {
          state.esp32.activeCompartment = null;
        }
        createAlertForDose(log);
        changed = true;
      }
    }
  }

  if (changed) {
    broadcastState();
  }
}, 1000);

async function startServer() {
  const app = express();
  app.use(express.json());
  app.use(express.text({ type: 'text/plain' }));

  // Full state fetch for web app
  app.get('/api/state', (_req, res) => {
    ensureTodayLogsExist();
    res.json(getClientState());
  });

  // Live SSE stream for instant updates across phones/laptops
  app.get('/api/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`data: ${JSON.stringify(getClientState())}\n\n`);
    sseClients.add(res);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // Update a compartment medicine name, dosage, or reminder time
  app.put('/api/compartments/:id', (req, res) => {
    const id = Number(req.params.id) as CompartmentId;
    if (id < 1 || id > 4) {
      res.status(400).json({ error: 'Invalid compartment ID' });
      return;
    }

    const body = req.body as Partial<CompartmentConfig>;
    const idx = state.compartments.findIndex((c) => c.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Compartment not found' });
      return;
    }

    const prevScheduledTime = state.compartments[idx].scheduledTime;
    const updated: CompartmentConfig = {
      ...state.compartments[idx],
      slotLabel: typeof body.slotLabel === 'string' && body.slotLabel.trim() ? body.slotLabel.trim() : state.compartments[idx].slotLabel,
      medicineName: typeof body.medicineName === 'string' && body.medicineName.trim() ? body.medicineName.trim() : state.compartments[idx].medicineName,
      dosage: typeof body.dosage === 'string' && body.dosage.trim() ? body.dosage.trim() : state.compartments[idx].dosage,
      scheduledTime: typeof body.scheduledTime === 'string' && /^\d{2}:\d{2}$/.test(body.scheduledTime) ? body.scheduledTime : state.compartments[idx].scheduledTime,
    };

    const timeChanged = updated.scheduledTime !== prevScheduledTime;
    state.compartments[idx] = updated;

    const localNow = getLocalNow(state.settings.timezoneOffsetMinutes);
    const today = formatDateFromLocal(localNow);
    const nowSec = localNow.getUTCHours() * 3600 + localNow.getUTCMinutes() * 60 + localNow.getUTCSeconds();
    const [h, m] = updated.scheduledTime.split(':').map(Number);
    const schedSec = h * 3600 + m * 60;
    const targetId = `${today}-c${id}`;

    let updatedTodayStatus: DoseStatus | null = null;

    state.doseLogs = state.doseLogs.map((log) => {
      if (log.date !== today || log.compartmentId !== id) return log;
      let nextStatus = log.status;
      let nextDueSince = log.dueSince;
      let nextAcknowledgedAt = log.acknowledgedAt;
      let nextSource = log.source;
      let nextNotes = log.notes;

      if (timeChanged || log.status !== 'taken') {
        if (nowSec < schedSec) {
          nextStatus = 'upcoming';
          nextDueSince = undefined;
          nextAcknowledgedAt = undefined;
          nextSource = undefined;
          nextNotes = undefined;
        } else if (nowSec <= schedSec + state.settings.gracePeriodSeconds) {
          nextStatus = 'due';
          nextDueSince = new Date().toISOString();
          nextAcknowledgedAt = undefined;
          nextSource = undefined;
          nextNotes = undefined;
        } else if (timeChanged) {
          nextStatus = 'upcoming';
          nextDueSince = undefined;
          nextAcknowledgedAt = undefined;
          nextSource = undefined;
          nextNotes = undefined;
        }
      }

      updatedTodayStatus = nextStatus;

      return {
        ...log,
        slotLabel: updated.slotLabel,
        medicineName: updated.medicineName,
        dosage: updated.dosage,
        scheduledTime: updated.scheduledTime,
        status: nextStatus,
        dueSince: nextDueSince,
        acknowledgedAt: nextAcknowledgedAt,
        source: nextSource,
        notes: nextNotes,
      };
    });

    if (timeChanged) {
      if (updatedTodayStatus === 'due') {
        state.esp32.activeCompartment = id;
      } else if (state.esp32.activeCompartment === id) {
        state.esp32.activeCompartment = null;
      }
    }

    state.alerts = state.alerts.map((alert) => {
      if (alert.doseLogId !== targetId) return alert;
      if ((timeChanged || nowSec <= schedSec + state.settings.gracePeriodSeconds) && alert.status !== 'resolved') {
        return { ...alert, status: 'resolved', resolvedAt: new Date().toISOString() };
      }
      return {
        ...alert,
        slotLabel: updated.slotLabel,
        medicineName: updated.medicineName,
        scheduledTime: updated.scheduledTime,
        message: `${updated.slotLabel} medication (${updated.medicineName}) scheduled at ${formatTime12h(
          updated.scheduledTime
        )} was not taken.`,
      };
    });

    broadcastState();
    res.json(getClientState());
  });

  // Mark dose taken/missed/due/upcoming from web app or USB
  app.post('/api/doses/mark', (req, res) => {
    const { compartmentId, status, source, date } = req.body as {
      compartmentId?: CompartmentId;
      status?: 'upcoming' | 'taken' | 'missed' | 'due';
      source?: LogSource;
      date?: string;
    };

    if (!compartmentId || compartmentId < 1 || compartmentId > 4 || !status) {
      res.status(400).json({ error: 'Invalid payload' });
      return;
    }

    markDose(compartmentId, status, source ?? 'caregiver_manual', date);
    res.json(getClientState());
  });

  // Caretaker alert actions
  app.post('/api/alerts/:id/acknowledge', (req, res) => {
    state.alerts = state.alerts.map((a) =>
      a.id === req.params.id && a.status === 'active' ? { ...a, status: 'acknowledged' } : a
    );
    broadcastState();
    res.json(getClientState());
  });

  app.post('/api/alerts/:id/resolve', (req, res) => {
    const nowIso = new Date().toISOString();
    state.alerts = state.alerts.map((a) =>
      a.id === req.params.id ? { ...a, status: 'resolved', resolvedAt: nowIso } : a
    );
    broadcastState();
    res.json(getClientState());
  });

  app.post('/api/alerts/:id/dispatch', (req, res) => {
    const { contactLabel } = req.body as { contactLabel?: string };
    if (contactLabel) {
      state.alerts = state.alerts.map((a) =>
        a.id === req.params.id
          ? {
              ...a,
              status: a.status === 'active' ? 'acknowledged' : a.status,
              dispatchedTo: Array.from(new Set([...a.dispatchedTo, contactLabel])),
            }
          : a
      );
      broadcastState();
    }
    res.json(getClientState());
  });

  // Caretaker contacts CRUD
  app.post('/api/caretakers', (req, res) => {
    const body = req.body as Partial<CaretakerContact>;
    if (!body.name?.trim()) {
      res.status(400).json({ error: 'Name required' });
      return;
    }
    state.caretakers.push({
      id: `ct-${Date.now()}`,
      name: body.name.trim(),
      relationship: body.relationship?.trim() || 'Family Caretaker',
      phone: body.phone?.trim() || '',
      email: body.email?.trim() || '',
      notifyByDefault: Boolean(body.notifyByDefault ?? true),
    });
    broadcastState();
    res.json(getClientState());
  });

  app.put('/api/caretakers/:id', (req, res) => {
    const body = req.body as Partial<CaretakerContact>;
    state.caretakers = state.caretakers.map((c) =>
      c.id === req.params.id ? { ...c, ...body } : c
    );
    broadcastState();
    res.json(getClientState());
  });

  app.delete('/api/caretakers/:id', (req, res) => {
    state.caretakers = state.caretakers.filter((c) => c.id !== req.params.id);
    broadcastState();
    res.json(getClientState());
  });

  // Settings & Device Key update
  app.put('/api/settings', (req, res) => {
    const body = req.body as Partial<DeviceSettings> & { deviceKey?: string };
    if (typeof body.deviceKey === 'string' && body.deviceKey.trim()) {
      state.esp32.deviceKey = body.deviceKey.trim();
    }
    const { deviceKey: _dk, ...settingsPatch } = body;
    if (typeof settingsPatch.gracePeriodSeconds === 'number') {
      settingsPatch.gracePeriodSeconds = Math.max(
        5,
        Math.min(7200, Math.round(settingsPatch.gracePeriodSeconds))
      );
    }
    if (typeof settingsPatch.telegramChatId === 'string') {
      settingsPatch.telegramChatId = settingsPatch.telegramChatId.trim();
    }
    state.settings = { ...state.settings, ...settingsPatch };
    broadcastState();
    res.json(getClientState());
  });

  // Telegram Bot server-side proxy endpoints (no ESP32 Wi-Fi required)
  app.post('/api/telegram/detect-chat', async (_req, res) => {
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (!token) {
      res.status(400).json({ ok: false, error: 'Add TELEGRAM_BOT_TOKEN in Secrets first.' });
      return;
    }

    try {
      const resp = await fetch(`https://api.telegram.org/bot${token}/getUpdates`);
      const data = (await resp.json()) as {
        ok?: boolean;
        description?: string;
        result?: Array<{
          message?: { chat?: { id?: number; first_name?: string; username?: string } };
        }>;
      };
      if (!resp.ok || !data.ok) {
        res.status(400).json({ ok: false, error: data.description || 'Telegram API error' });
        return;
      }

      const updates = data.result ?? [];
      for (let i = updates.length - 1; i >= 0; i--) {
        const chat = updates[i]?.message?.chat;
        if (chat?.id !== undefined) {
          const chatId = String(chat.id);
          state.settings = { ...state.settings, telegramChatId: chatId };
          broadcastState();
          res.json({
            ok: true,
            chatId,
            name: chat.first_name || chat.username || chatId,
            state: getClientState(),
          });
          return;
        }
      }

      res.status(404).json({
        ok: false,
        error: 'No messages found yet. Open your bot in Telegram, press Start (or send "hi"), and try again.',
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to reach Telegram.',
      });
    }
  });

  app.post('/api/telegram/test', async (req, res) => {
    const { chatId } = (req.body ?? {}) as { chatId?: string };
    const result = await sendTelegramMessage(
      `MediMate Test Alert: Not Taken notifications for ${state.settings.patientName} are connected.`,
      typeof chatId === 'string' && chatId.trim() ? chatId.trim() : undefined
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json({ ok: true });
  });

  // ==========================================================
  // ESP32 WI-FI ONLINE SYNC ENDPOINTS (No USB Cable Required)
  // ==========================================================

  // ESP32 polls this every 10 seconds to get computer/local time + all 4 schedules + timeout
  app.get('/api/esp32/sync', (req, res) => {
    const key = String(req.query.key ?? '');
    if (key !== state.esp32.deviceKey) {
      res.status(401).send('INVALID_KEY');
      return;
    }

    const prevSeen = state.esp32.lastSeenAt;
    state.esp32.lastSeenAt = new Date().toISOString();
    if (typeof req.query.rtc === 'string' && req.query.rtc.trim()) {
      state.esp32.lastRtcTime = req.query.rtc.trim();
    }
    if (typeof req.query.ssid === 'string' && req.query.ssid.trim()) {
      state.esp32.wifiSsid = req.query.ssid.trim();
    }

    if (!prevSeen || Date.now() - new Date(prevSeen).getTime() > 15000) {
      broadcastState();
    } else {
      saveState(state);
    }

    const localNow = getLocalNow(state.settings.timezoneOffsetMinutes);
    const yyyy = localNow.getUTCFullYear();
    const mo = String(localNow.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(localNow.getUTCDate()).padStart(2, '0');
    const hh = String(localNow.getUTCHours()).padStart(2, '0');
    const mi = String(localNow.getUTCMinutes()).padStart(2, '0');
    const ss = String(localNow.getUTCSeconds()).padStart(2, '0');

    const lines = [
      `TIME:${yyyy}:${mo}:${dd}:${hh}:${mi}:${ss}`,
      ...state.compartments.map((c) => `SLOT${c.id}:${c.scheduledTime}`),
      `TIMEOUT:${state.settings.gracePeriodSeconds}`,
    ];

    res.type('text/plain').send(lines.join('\n') + '\n');
  });

  // ESP32 posts REMINDER, TAKEN, or MISSED events over Wi-Fi
  app.post('/api/esp32/event', (req, res) => {
    let key = String(req.query.key ?? '');
    let event = String(req.query.event ?? '').toUpperCase();
    let compartment = Number(req.query.compartment ?? 0) as CompartmentId;
    let rtcTime = typeof req.query.rtc === 'string' ? req.query.rtc : undefined;

    if (req.body && typeof req.body === 'object') {
      const b = req.body as Record<string, unknown>;
      if (b.key) key = String(b.key);
      if (b.event) event = String(b.event).toUpperCase();
      if (b.compartment) compartment = Number(b.compartment) as CompartmentId;
      if (b.rtc) rtcTime = String(b.rtc);
    }

    if (key !== state.esp32.deviceKey) {
      res.status(401).json({ error: 'Invalid device key' });
      return;
    }

    state.esp32.lastSeenAt = new Date().toISOString();
    if (rtcTime) state.esp32.lastRtcTime = rtcTime;

    if (compartment >= 1 && compartment <= 4) {
      if (event === 'REMINDER' || event === 'DUE') {
        markDose(compartment, 'due', 'esp32_wifi');
      } else if (event === 'TAKEN' || event === 'ACK') {
        markDose(compartment, 'taken', 'esp32_wifi');
      } else if (event === 'MISSED' || event === 'TIMEOUT') {
        markDose(compartment, 'missed', 'esp32_wifi');
      }
    } else {
      broadcastState();
    }

    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MediMate server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
