import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Mail,
  MessageSquare,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import {
  CaretakerAlert,
  CaretakerContact,
  CompartmentId,
  DeviceSettings,
} from '../types/medimate';
import { formatTime12h } from '../utils/storage';

interface CaretakerPanelProps {
  caretakers: CaretakerContact[];
  alerts: CaretakerAlert[];
  settings: DeviceSettings;
  telegramBotConfigured: boolean;
  onAddCaretaker: (contact: Omit<CaretakerContact, 'id'>) => void;
  onUpdateCaretaker: (contact: CaretakerContact) => void;
  onRemoveCaretaker: (id: string) => void;
  onUpdateSettings: (patch: Partial<DeviceSettings>) => void;
  onRequestNotifications: () => Promise<string>;
  onDetectTelegramChat: () => Promise<{ ok: boolean; chatId?: string; name?: string; error?: string }>;
  onSendTestTelegram: (chatId?: string) => Promise<{ ok: boolean; error?: string }>;
  onAcknowledgeAlert: (alertId: string) => void;
  onResolveAlert: (alertId: string) => void;
  onMarkDoseTaken: (compartmentId: CompartmentId, date: string) => void;
  onRecordDispatch: (alertId: string, contactLabel: string) => void;
}

export function CaretakerPanel({
  caretakers,
  alerts,
  settings,
  telegramBotConfigured,
  onAddCaretaker,
  onUpdateCaretaker,
  onRemoveCaretaker,
  onUpdateSettings,
  onRequestNotifications,
  onDetectTelegramChat,
  onSendTestTelegram,
  onAcknowledgeAlert,
  onResolveAlert,
  onMarkDoseTaken,
  onRecordDispatch,
}: CaretakerPanelProps) {
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);
  const [telegramChatDraft, setTelegramChatDraft] = useState(settings.telegramChatId ?? '');
  const [telegramStatusMsg, setTelegramStatusMsg] = useState<string | null>(null);
  const [telegramBusy, setTelegramBusy] = useState(false);
  const [limitUnit, setLimitUnit] = useState<'seconds' | 'minutes'>(
    settings.gracePeriodSeconds % 60 === 0 && settings.gracePeriodSeconds >= 60
      ? 'minutes'
      : 'seconds'
  );
  const [limitValue, setLimitValue] = useState<string>(
    settings.gracePeriodSeconds % 60 === 0 && settings.gracePeriodSeconds >= 60
      ? String(settings.gracePeriodSeconds / 60)
      : String(settings.gracePeriodSeconds)
  );
  const [limitSavedNotice, setLimitSavedNotice] = useState(false);

  useEffect(() => {
    setTelegramChatDraft(settings.telegramChatId ?? '');
  }, [settings.telegramChatId]);

  useEffect(() => {
    if (settings.gracePeriodSeconds % 60 === 0 && settings.gracePeriodSeconds >= 60) {
      setLimitUnit('minutes');
      setLimitValue(String(settings.gracePeriodSeconds / 60));
    } else {
      setLimitUnit('seconds');
      setLimitValue(String(settings.gracePeriodSeconds));
    }
  }, [settings.gracePeriodSeconds]);

  const handleSaveCustomLimit = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(limitValue);
    if (Number.isNaN(numeric) || numeric <= 0) return;
    const rawSeconds = limitUnit === 'minutes' ? Math.round(numeric * 60) : Math.round(numeric);
    const clampedSeconds = Math.max(5, Math.min(7200, rawSeconds));
    onUpdateSettings({ gracePeriodSeconds: clampedSeconds });
    setLimitSavedNotice(true);
    window.setTimeout(() => setLimitSavedNotice(false), 2000);
  };

  const formatCurrentLimit = (sec: number) => {
    if (sec < 60) return `${sec} seconds`;
    if (sec % 60 === 0) {
      const m = sec / 60;
      return `${m} ${m === 1 ? 'minute' : 'minutes'}`;
    }
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${s}s`;
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAddCaretaker({
      name: name.trim(),
      relationship: relationship.trim() || 'Family Caretaker',
      phone: phone.trim(),
      email: email.trim(),
      notifyByDefault: true,
    });
    setName('');
    setRelationship('');
    setPhone('');
    setEmail('');
  };

  const handleCopyAlertSummary = async (alert: CaretakerAlert) => {
    const text = `MediMate Alert\nResident: ${settings.patientName}\nMissed Dose: ${alert.slotLabel} (${alert.medicineName})\nScheduled: ${formatTime12h(
      alert.scheduledTime
    )} on ${alert.date}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(alert.id);
      onRecordDispatch(alert.id, 'Copied Summary');
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleEnableBrowserAlerts = async () => {
    const res = await onRequestNotifications();
    if (res === 'granted') {
      setNotifFeedback('Desktop notifications enabled for missed doses.');
    } else if (res === 'denied') {
      setNotifFeedback('Notifications are blocked in browser settings.');
    } else {
      setNotifFeedback('Desktop notifications are not supported in this browser.');
    }
  };

  const primaryContact = caretakers.find((c) => c.notifyByDefault) ?? caretakers[0];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-1 rounded-xl border border-slate-200 bg-white p-5 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Alert Preferences</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose how long to wait before flagging an unacknowledged medicine as missed.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="patient-name-input"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Resident Name
              </label>
              <input
                id="patient-name-input"
                type="text"
                value={settings.patientName}
                onChange={(e) => onUpdateSettings({ patientName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>

            <form onSubmit={handleSaveCustomLimit} className="space-y-1.5">
              <label
                htmlFor="custom-grace-input"
                className="block text-xs font-medium text-slate-700"
              >
                Missed-Dose Time Limit
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="custom-grace-input"
                  type="number"
                  min={limitUnit === 'seconds' ? 5 : 1}
                  max={limitUnit === 'seconds' ? 7200 : 120}
                  required
                  value={limitValue}
                  onChange={(e) => setLimitValue(e.target.value)}
                  className="w-24 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
                />
                <select
                  aria-label="Time limit unit"
                  value={limitUnit}
                  onChange={(e) => {
                    const nextUnit = e.target.value as 'seconds' | 'minutes';
                    setLimitUnit(nextUnit);
                    const n = Number(limitValue);
                    if (!Number.isNaN(n) && n > 0) {
                      if (nextUnit === 'minutes' && limitUnit === 'seconds') {
                        setLimitValue(String(Math.max(1, Math.round(n / 60))));
                      } else if (nextUnit === 'seconds' && limitUnit === 'minutes') {
                        setLimitValue(String(Math.round(n * 60)));
                      }
                    }
                  }}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 bg-white focus:border-teal-700 focus:outline-none"
                >
                  <option value="seconds">Seconds</option>
                  <option value="minutes">Minutes</option>
                </select>
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
                >
                  {limitSavedNotice ? 'Saved' : 'Apply'}
                </button>
              </div>
              <p className="text-xs text-slate-500">
                Current limit: <span className="font-mono font-medium text-slate-700">{formatCurrentLimit(settings.gracePeriodSeconds)}</span> (min 5 sec)
              </p>
            </form>

            <div className="pt-2 border-t border-slate-100 space-y-3">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-xs font-medium text-slate-700">
                  Play Alert Chime on Computer
                </span>
                <input
                  type="checkbox"
                  checked={settings.soundAlertEnabled}
                  onChange={(e) => onUpdateSettings({ soundAlertEnabled: e.target.checked })}
                  className="h-4 w-4 accent-teal-700 rounded"
                />
              </label>

              <button
                type="button"
                onClick={handleEnableBrowserAlerts}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Bell className="h-3.5 w-3.5 text-slate-500" />
                Enable Desktop Notifications
              </button>
              {notifFeedback && <p className="text-xs text-slate-600">{notifFeedback}</p>}
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  Telegram Not-Taken Alerts
                </span>
                <span
                  className={`text-xs font-medium ${
                    telegramBotConfigured ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {telegramBotConfigured ? 'Bot Connected' : 'Add Token in Secrets'}
                </span>
              </div>

              <p className="text-xs text-slate-500">
                Sends a Telegram message only when a dose is missed. No Wi-Fi needed on the ESP32.
              </p>

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-xs font-medium text-slate-700">
                  Notify Telegram on Not Taken
                </span>
                <input
                  type="checkbox"
                  checked={settings.telegramAlertsEnabled !== false}
                  onChange={(e) => onUpdateSettings({ telegramAlertsEnabled: e.target.checked })}
                  className="h-4 w-4 accent-teal-700 rounded"
                />
              </label>

              <div className="space-y-1.5">
                <label
                  htmlFor="telegram-chat-id-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Recipient Chat ID
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="telegram-chat-id-input"
                    type="text"
                    value={telegramChatDraft}
                    onChange={(e) => setTelegramChatDraft(e.target.value)}
                    placeholder="e.g. 123456789"
                    className="flex-1 min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateSettings({ telegramChatId: telegramChatDraft.trim() });
                      setTelegramStatusMsg('Chat ID saved.');
                    }}
                    className="px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    Save
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={telegramBusy || !telegramBotConfigured}
                  onClick={async () => {
                    setTelegramBusy(true);
                    setTelegramStatusMsg(null);
                    const res = await onDetectTelegramChat();
                    setTelegramBusy(false);
                    if (res.ok && res.chatId) {
                      setTelegramChatDraft(res.chatId);
                      setTelegramStatusMsg(`Detected chat for ${res.name} (${res.chatId}).`);
                    } else {
                      setTelegramStatusMsg(res.error || 'Could not detect Chat ID.');
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  Detect Chat ID
                </button>
                <button
                  type="button"
                  disabled={telegramBusy || !telegramBotConfigured}
                  onClick={async () => {
                    setTelegramBusy(true);
                    setTelegramStatusMsg(null);
                    const res = await onSendTestTelegram(telegramChatDraft.trim() || undefined);
                    setTelegramBusy(false);
                    setTelegramStatusMsg(
                      res.ok
                        ? 'Test Not-Taken alert sent to Telegram.'
                        : res.error || 'Failed to send test alert.'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Send className="h-3 w-3" />
                  Send Test
                </button>
              </div>

              {telegramStatusMsg && (
                <p className="text-xs text-slate-600">{telegramStatusMsg}</p>
              )}
            </div>
          </div>
        </section>

        <section className="xl:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Caretaker Contacts</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Family members or caregivers to notify when a scheduled dose is missed.
            </p>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {caretakers.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">
                No caretakers added yet. Add a contact below.
              </p>
            ) : (
              caretakers.map((ct) => (
                <div
                  key={ct.id}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">{ct.name}</span>
                      <span className="text-xs text-slate-500">· {ct.relationship}</span>
                    </div>
                    <p className="text-xs text-slate-600 font-mono">
                      {ct.phone || 'No phone'} · {ct.email || 'No email'}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ct.notifyByDefault}
                        onChange={(e) =>
                          onUpdateCaretaker({ ...ct, notifyByDefault: e.target.checked })
                        }
                        className="h-3.5 w-3.5 accent-teal-700 rounded"
                      />
                      Primary Contact
                    </label>
                    <button
                      type="button"
                      onClick={() => onRemoveCaretaker(ct.id)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                      aria-label={`Remove ${ct.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Caretaker name"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
            />
            <input
              type="text"
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              placeholder="Role (e.g., Daughter)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
            />
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone number"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Contact
            </button>
          </form>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Missed-Dose Alert Log</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            History of missed medication alerts and caretaker notifications.
          </p>
        </div>

        {alerts.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500">
            No missed-medication alerts recorded.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {alerts.map((alert) => {
              const summaryText = `MediMate Alert: ${settings.patientName} missed ${alert.slotLabel} medication (${alert.medicineName}) scheduled at ${formatTime12h(
                alert.scheduledTime
              )} on ${alert.date}.`;
              const smsHref = primaryContact?.phone
                ? `sms:${primaryContact.phone.replace(/\s+/g, '')}?body=${encodeURIComponent(
                    summaryText
                  )}`
                : undefined;
              const mailHref = primaryContact?.email
                ? `mailto:${encodeURIComponent(primaryContact.email)}?subject=${encodeURIComponent(
                    `MediMate Missed Dose Alert (${settings.patientName})`
                  )}&body=${encodeURIComponent(summaryText)}`
                : undefined;

              return (
                <div
                  key={alert.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {alert.status === 'active' && (
                        <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Active Alert
                        </span>
                      )}
                      {alert.status === 'acknowledged' && (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                          <Bell className="h-3.5 w-3.5" />
                          Caretaker Informed
                        </span>
                      )}
                      {alert.status === 'resolved' && (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Resolved
                        </span>
                      )}
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono text-slate-600 tabular-nums">{alert.date}</span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {alert.slotLabel} ({formatTime12h(alert.scheduledTime)})
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900">{alert.message}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyAlertSummary(alert)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      {copiedId === alert.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-700" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-slate-400" />
                          Copy
                        </>
                      )}
                    </button>
                    {smsHref && (
                      <a
                        href={smsHref}
                        onClick={() =>
                          onRecordDispatch(alert.id, `SMS -> ${primaryContact?.name ?? 'Caretaker'}`)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <MessageSquare className="h-3.5 w-3.5 text-slate-400" />
                        SMS
                      </a>
                    )}
                    {mailHref && (
                      <a
                        href={mailHref}
                        onClick={() =>
                          onRecordDispatch(
                            alert.id,
                            `Email -> ${primaryContact?.name ?? 'Caretaker'}`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <Mail className="h-3.5 w-3.5 text-slate-400" />
                        Email
                      </a>
                    )}
                    {alert.status !== 'resolved' && (
                      <>
                        <button
                          type="button"
                          onClick={() => onMarkDoseTaken(alert.compartmentId, alert.date)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
                        >
                          Mark Taken
                        </button>
                        {alert.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => onAcknowledgeAlert(alert.id)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0"
                          >
                            Acknowledge
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onResolveAlert(alert.id)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0"
                        >
                          Resolve
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
