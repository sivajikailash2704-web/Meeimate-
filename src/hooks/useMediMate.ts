import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CaretakerAlert,
  CaretakerContact,
  CompartmentConfig,
  CompartmentId,
  DeviceSettings,
  DoseLogEntry,
  Esp32OnlineStatus,
  LogSource,
  WebSerialNavigator,
  WebSerialPort,
} from '../types/medimate';
import { parseSerialLine } from '../utils/serialParser';
import { playCaretakerAlertChime, playConfirmationTone } from '../utils/sound';
import {
  DEFAULT_CARETAKERS,
  DEFAULT_COMPARTMENTS,
  DEFAULT_SETTINGS,
  formatTime12h,
  getTodayDateString,
} from '../utils/storage';

interface ServerStatePayload {
  settings: DeviceSettings;
  compartments: CompartmentConfig[];
  doseLogs: DoseLogEntry[];
  caretakers: CaretakerContact[];
  alerts: CaretakerAlert[];
  esp32: Esp32OnlineStatus;
  telegramBotConfigured?: boolean;
}

export function useMediMate() {
  const [settings, setSettings] = useState<DeviceSettings>(DEFAULT_SETTINGS);
  const [compartments, setCompartments] = useState<CompartmentConfig[]>(DEFAULT_COMPARTMENTS);
  const [doseLogs, setDoseLogs] = useState<DoseLogEntry[]>([]);
  const [caretakers, setCaretakers] = useState<CaretakerContact[]>(DEFAULT_CARETAKERS);
  const [alerts, setAlerts] = useState<CaretakerAlert[]>([]);
  const [telegramBotConfigured, setTelegramBotConfigured] = useState<boolean>(false);
  const [esp32, setEsp32] = useState<Esp32OnlineStatus>({
    deviceKey: 'medimate-01',
    lastSeenAt: null,
    lastRtcTime: null,
    activeCompartment: null,
    wifiSsid: null,
  });

  const [usbStatus, setUsbStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>(
    'disconnected'
  );
  const [usbError, setUsbError] = useState<string | null>(null);
  const [usbPortLabel, setUsbPortLabel] = useState<string | null>(null);
  const [usbRtcTime, setUsbRtcTime] = useState<string | null>(null);
  const [usbActiveCompartment, setUsbActiveCompartment] = useState<CompartmentId | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  const portRef = useRef<WebSerialPort | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const keepReadingRef = useRef<boolean>(false);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const compartmentsRef = useRef(compartments);
  compartmentsRef.current = compartments;
  const activeCompRef = useRef<CompartmentId | null>(
    usbActiveCompartment ?? esp32.activeCompartment
  );
  activeCompRef.current = usbActiveCompartment ?? esp32.activeCompartment;

  const knownActiveAlertIdsRef = useRef<Set<string> | null>(null);
  const tzSyncedRef = useRef(false);

  const writeUsbCommand = useCallback(async (cmd: string) => {
    const port = portRef.current;
    if (!port?.writable) return false;
    try {
      const writer = port.writable.getWriter();
      await writer.write(new TextEncoder().encode(cmd.endsWith('\n') ? cmd : `${cmd}\n`));
      writer.releaseLock();
      return true;
    } catch {
      return false;
    }
  }, []);

  const applyServerState = useCallback((data: ServerStatePayload) => {
    setSettings(data.settings);
    setCompartments(data.compartments);
    setDoseLogs(data.doseLogs);
    setCaretakers(data.caretakers);
    setAlerts(data.alerts);
    setEsp32(data.esp32);
    setTelegramBotConfigured(Boolean(data.telegramBotConfigured));

    // Detect newly arrived active missed alerts and chime/notify + silence ESP32 buzzer
    const activeAlerts = data.alerts.filter((a) => a.status === 'active');
    if (knownActiveAlertIdsRef.current === null) {
      knownActiveAlertIdsRef.current = new Set(activeAlerts.map((a) => a.id));
    } else {
      const newlyTriggered = activeAlerts.filter(
        (a) => !knownActiveAlertIdsRef.current?.has(a.id)
      );
      activeAlerts.forEach((a) => knownActiveAlertIdsRef.current?.add(a.id));

      if (newlyTriggered.length > 0) {
        setUsbActiveCompartment(null);
        void writeUsbCommand('SILENCE');
        if (data.settings.soundAlertEnabled) {
          playCaretakerAlertChime();
        }
        if (
          data.settings.desktopNotifyEnabled &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          const latest = newlyTriggered[0];
          try {
            new Notification(`MediMate Caretaker Alert: ${latest.slotLabel} Dose Missed`, {
              body: `${data.settings.patientName} did not take ${latest.medicineName} (${formatTime12h(
                latest.scheduledTime
              )}).`,
            });
          } catch {
            // ignore notification errors
          }
        }
      }
    }

    // Auto-sync browser timezone offset to server once so ESP32 RTC receives exact local time
    if (!tzSyncedRef.current) {
      tzSyncedRef.current = true;
      const browserTz = new Date().getTimezoneOffset();
      if (data.settings.timezoneOffsetMinutes !== browserTz) {
        void fetch('/api/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ timezoneOffsetMinutes: browserTz }),
        });
      }
    }
  }, [writeUsbCommand]);

  // Connect to live server state + SSE stream
  useEffect(() => {
    let active = true;

    void fetch('/api/state')
      .then((res) => res.json())
      .then((data: ServerStatePayload) => {
        if (active) applyServerState(data);
      })
      .catch(() => undefined);

    const es = new EventSource('/api/stream');
    es.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data) as ServerStatePayload;
        if (active) applyServerState(data);
      } catch {
        // ignore malformed frames
      }
    };

    const clockTimer = window.setInterval(() => {
      setNowTick(new Date());
    }, 1000);

    return () => {
      active = false;
      es.close();
      window.clearInterval(clockTimer);
    };
  }, [applyServerState]);

  const markDoseTaken = useCallback(
    async (compartmentId: CompartmentId, source: LogSource = 'caregiver_manual', date?: string) => {
      const targetDate = date ?? getTodayDateString();
      if (source === 'caregiver_manual') {
        setUsbActiveCompartment((prev) => (prev === compartmentId ? null : prev));
        void writeUsbCommand('SILENCE');
      }
      const res = await fetch('/api/doses/mark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ compartmentId, status: 'taken', source, date: targetDate }),
      });
      if (res.ok) {
        const data = (await res.json()) as ServerStatePayload;
        applyServerState(data);
        if (settingsRef.current.soundAlertEnabled) {
          playConfirmationTone();
        }
      }
    },
    [applyServerState, writeUsbCommand]
  );

  const markDoseMissed = useCallback(
    async (compartmentId: CompartmentId, source: LogSource = 'caregiver_manual', date?: string) => {
      const targetDate = date ?? getTodayDateString();
      if (source === 'caregiver_manual') {
        setUsbActiveCompartment((prev) => (prev === compartmentId ? null : prev));
        void writeUsbCommand('SILENCE');
      }
      const res = await fetch('/api/doses/mark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ compartmentId, status: 'missed', source, date: targetDate }),
      });
      if (res.ok) {
        const data = (await res.json()) as ServerStatePayload;
        applyServerState(data);
      }
    },
    [applyServerState, writeUsbCommand]
  );

  const triggerReminder = useCallback(
    async (compartmentId: CompartmentId) => {
      const res = await fetch('/api/doses/mark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ compartmentId, status: 'due', source: 'esp32_button' }),
      });
      if (res.ok) {
        const data = (await res.json()) as ServerStatePayload;
        applyServerState(data);
      }
    },
    [applyServerState]
  );

  const resetDose = useCallback(
    async (compartmentId: CompartmentId, date?: string) => {
      const targetDate = date ?? getTodayDateString();
      setUsbActiveCompartment((prev) => (prev === compartmentId ? null : prev));
      void writeUsbCommand('SILENCE');
      const res = await fetch('/api/doses/mark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          compartmentId,
          status: 'upcoming',
          source: 'caregiver_manual',
          date: targetDate,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as ServerStatePayload;
        applyServerState(data);
      }
    },
    [applyServerState, writeUsbCommand]
  );

  // USB Serial Sync (RTC clock + 4 schedules + missed-dose timeout)
  const syncRtcAndScheduleToPort = useCallback(async (port: WebSerialPort | null) => {
    if (!port?.writable) return;
    try {
      const now = new Date();
      const yyyy = now.getFullYear();
      const mo = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      const hh = String(now.getHours()).padStart(2, '0');
      const mi = String(now.getMinutes()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');

      const rtcLine = `SYNC_RTC:${yyyy}:${mo}:${dd}:${hh}:${mi}:${ss}`;
      const scheduleLines = compartmentsRef.current.map((c) => {
        const [ch, cm] = c.scheduledTime.split(':');
        return `SET_TIME:${c.id}:${ch}:${cm}`;
      });
      const timeoutSeconds = Math.max(
        5,
        Math.min(7200, Math.round(settingsRef.current.gracePeriodSeconds || 45))
      );
      const timeoutLine = `TIMEOUT:${timeoutSeconds}`;

      const writer = port.writable.getWriter();
      const encoder = new TextEncoder();
      await writer.write(
        encoder.encode(`${[rtcLine, ...scheduleLines, timeoutLine].join('\n')}\n`)
      );
      writer.releaseLock();
      setSyncNotice('USB synced: DS3231 clock, 4 schedules, and missed-dose timer updated.');
    } catch {
      // ignore
    }
  }, []);

  const handleIncomingSerialLine = useCallback(
    (rawLine: string) => {
      const parsed = parseSerialLine(rawLine);

      switch (parsed.type) {
        case 'READY':
          void syncRtcAndScheduleToPort(portRef.current);
          break;
        case 'RTC_TIME':
          setUsbRtcTime(parsed.rtcTime);
          break;
        case 'REMINDER':
          setUsbActiveCompartment(parsed.compartmentId);
          void triggerReminder(parsed.compartmentId);
          break;
        case 'TAKEN': {
          const compId = parsed.compartmentId ?? activeCompRef.current ?? 1;
          setUsbActiveCompartment(null);
          void markDoseTaken(compId, 'esp32_button');
          break;
        }
        case 'MISSED':
          setUsbActiveCompartment(null);
          void markDoseMissed(parsed.compartmentId, 'esp32_serial');
          break;
        default:
          break;
      }
    },
    [markDoseMissed, markDoseTaken, syncRtcAndScheduleToPort, triggerReminder]
  );

  const disconnectUsb = useCallback(async () => {
    keepReadingRef.current = false;
    try {
      if (readerRef.current) {
        await readerRef.current.cancel();
        readerRef.current.releaseLock();
        readerRef.current = null;
      }
      if (portRef.current) {
        await portRef.current.close();
        portRef.current = null;
      }
    } catch {
      // ignore
    }
    setUsbStatus('disconnected');
    setUsbPortLabel(null);
    setUsbRtcTime(null);
    setUsbActiveCompartment(null);
    setUsbError(null);
  }, []);

  const connectUsb = useCallback(async () => {
    const nav = navigator as WebSerialNavigator;
    if (!nav.serial) {
      setUsbStatus('error');
      setUsbError(
        'USB Serial requires desktop Chrome or Edge opened directly in its own browser tab.'
      );
      return;
    }

    try {
      setUsbStatus('connecting');
      setUsbError(null);
      const port = await nav.serial.requestPort();
      await port.open({ baudRate: settingsRef.current.baudRate });

      portRef.current = port;
      keepReadingRef.current = true;
      const info = port.getInfo?.();
      const label =
        info?.usbVendorId !== undefined
          ? `ESP32 USB (0x${info.usbVendorId.toString(16).toUpperCase()})`
          : `ESP32 USB Connected`;
      setUsbPortLabel(label);
      setUsbStatus('connected');

      window.setTimeout(() => {
        if (keepReadingRef.current && portRef.current === port) {
          void syncRtcAndScheduleToPort(port);
        }
      }, 900);

      if (port.readable) {
        const reader = port.readable.getReader();
        readerRef.current = reader;
        const decoder = new TextDecoder();
        let buffer = '';

        void (async () => {
          try {
            while (keepReadingRef.current) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value) {
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split(/\r?\n/);
                buffer = lines.pop() ?? '';
                for (const line of lines) {
                  if (line.trim()) handleIncomingSerialLine(line);
                }
              }
            }
          } catch (readErr) {
            if (keepReadingRef.current) {
              const msg = readErr instanceof Error ? readErr.message : 'USB cable disconnected.';
              setUsbStatus('error');
              setUsbError(msg);
            }
          } finally {
            try {
              reader.releaseLock();
            } catch {
              // ignore
            }
          }
        })();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to open USB port.';
      if (err instanceof DOMException && err.name === 'NotFoundError') {
        setUsbStatus('disconnected');
        return;
      }
      setUsbStatus('error');
      setUsbError(msg);
    }
  }, [handleIncomingSerialLine, syncRtcAndScheduleToPort]);

  useEffect(() => {
    return () => {
      keepReadingRef.current = false;
      void readerRef.current?.cancel().catch(() => undefined);
      void portRef.current?.close().catch(() => undefined);
    };
  }, []);

  const updateCompartment = useCallback(
    async (updated: CompartmentConfig) => {
      setUsbActiveCompartment((prev) => (prev === updated.id ? null : prev));
      const [hh, mm] = updated.scheduledTime.split(':');
      const timeoutSeconds = Math.max(
        5,
        Math.min(7200, Math.round(settingsRef.current.gracePeriodSeconds || 45))
      );
      const syncedOverUsb = await writeUsbCommand(
        `SET_TIME:${updated.id}:${hh}:${mm}\nTIMEOUT:${timeoutSeconds}\n`
      );

      const res = await fetch(`/api/compartments/${updated.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated),
      });
      if (res.ok) {
        const data = (await res.json()) as ServerStatePayload;
        applyServerState(data);
        setSyncNotice(
          syncedOverUsb
            ? `${updated.slotLabel} (${updated.medicineName}) set to ${formatTime12h(
                updated.scheduledTime
              )} and synced to ESP32 via USB.`
            : `${updated.slotLabel} (${updated.medicineName}) saved for ${formatTime12h(
                updated.scheduledTime
              )}. Connect ESP32 via USB to push the updated time.`
        );
      }
    },
    [applyServerState]
  );

  const acknowledgeAlert = useCallback(
    async (alertId: string) => {
      const res = await fetch(`/api/alerts/${encodeURIComponent(alertId)}/acknowledge`, {
        method: 'POST',
      });
      if (res.ok) applyServerState((await res.json()) as ServerStatePayload);
    },
    [applyServerState]
  );

  const resolveAlert = useCallback(
    async (alertId: string) => {
      const res = await fetch(`/api/alerts/${encodeURIComponent(alertId)}/resolve`, {
        method: 'POST',
      });
      if (res.ok) applyServerState((await res.json()) as ServerStatePayload);
    },
    [applyServerState]
  );

  const recordAlertDispatch = useCallback(
    async (alertId: string, contactLabel: string) => {
      const res = await fetch(`/api/alerts/${encodeURIComponent(alertId)}/dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contactLabel }),
      });
      if (res.ok) applyServerState((await res.json()) as ServerStatePayload);
    },
    [applyServerState]
  );

  const addCaretaker = useCallback(
    async (contact: Omit<CaretakerContact, 'id'>) => {
      const res = await fetch('/api/caretakers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contact),
      });
      if (res.ok) applyServerState((await res.json()) as ServerStatePayload);
    },
    [applyServerState]
  );

  const updateCaretaker = useCallback(
    async (contact: CaretakerContact) => {
      const res = await fetch(`/api/caretakers/${encodeURIComponent(contact.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contact),
      });
      if (res.ok) applyServerState((await res.json()) as ServerStatePayload);
    },
    [applyServerState]
  );

  const removeCaretaker = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/caretakers/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) applyServerState((await res.json()) as ServerStatePayload);
    },
    [applyServerState]
  );

  const updateSettings = useCallback(
    async (patch: Partial<DeviceSettings> & { deviceKey?: string }) => {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) applyServerState((await res.json()) as ServerStatePayload);

      if (typeof patch.gracePeriodSeconds === 'number' && portRef.current?.writable) {
        const clamped = Math.max(5, Math.min(7200, Math.round(patch.gracePeriodSeconds)));
        try {
          const writer = portRef.current.writable.getWriter();
          await writer.write(new TextEncoder().encode(`TIMEOUT:${clamped}\n`));
          writer.releaseLock();
          setSyncNotice(`Missed-dose timer (${clamped}s) synced to ESP32 via USB.`);
        } catch {
          // ignore
        }
      }
    },
    [applyServerState]
  );

  const requestDesktopNotificationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    const result = await Notification.requestPermission();
    if (result === 'granted') {
      void updateSettings({ desktopNotifyEnabled: true });
    }
    return result;
  }, [updateSettings]);

  const detectTelegramChat = useCallback(async (): Promise<{
    ok: boolean;
    chatId?: string;
    name?: string;
    error?: string;
  }> => {
    try {
      const res = await fetch('/api/telegram/detect-chat', { method: 'POST' });
      const data = (await res.json()) as {
        ok: boolean;
        chatId?: string;
        name?: string;
        error?: string;
        state?: ServerStatePayload;
      };
      if (data.ok && data.state) {
        applyServerState(data.state);
      }
      return data;
    } catch {
      return { ok: false, error: 'Unable to contact server.' };
    }
  }, [applyServerState]);

  const sendTestTelegramAlert = useCallback(
    async (chatId?: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/telegram/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chatId }),
        });
        return (await res.json()) as { ok: boolean; error?: string };
      } catch {
        return { ok: false, error: 'Unable to contact server.' };
      }
    },
    []
  );

  const dismissUsbError = useCallback(() => {
    setUsbError(null);
    if (usbStatus === 'error') setUsbStatus('disconnected');
  }, [usbStatus]);

  const dismissSyncNotice = useCallback(() => {
    setSyncNotice(null);
  }, []);

  const isWifiOnline =
    esp32.lastSeenAt !== null &&
    nowTick.getTime() - new Date(esp32.lastSeenAt).getTime() < 35000;

  return {
    settings,
    compartments,
    doseLogs,
    caretakers,
    alerts,
    esp32,
    telegramBotConfigured,
    isWifiOnline,
    usbStatus,
    usbError,
    usbPortLabel,
    lastRtcTime: usbRtcTime ?? esp32.lastRtcTime,
    activeLedCompartment: usbActiveCompartment ?? esp32.activeCompartment,
    syncNotice,
    nowTick,
    connectUsb,
    disconnectUsb,
    dismissUsbError,
    dismissSyncNotice,
    markDoseTaken,
    markDoseMissed,
    resetDose,
    acknowledgeAlert,
    resolveAlert,
    recordAlertDispatch,
    updateCompartment,
    addCaretaker,
    updateCaretaker,
    removeCaretaker,
    updateSettings,
    requestDesktopNotificationPermission,
    detectTelegramChat,
    sendTestTelegramAlert,
  };
}
