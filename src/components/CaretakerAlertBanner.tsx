import { AlertTriangle, Check, Mail, MessageSquare } from 'lucide-react';
import { CaretakerAlert, CaretakerContact, CompartmentId } from '../types/medimate';
import { formatTime12h } from '../utils/storage';

interface CaretakerAlertBannerProps {
  activeAlerts: CaretakerAlert[];
  caretakers: CaretakerContact[];
  patientName: string;
  onMarkTaken: (compartmentId: CompartmentId, date: string) => void;
  onAcknowledgeAlert: (alertId: string) => void;
  onRecordDispatch: (alertId: string, contactLabel: string) => void;
  onOpenCaretakersTab: () => void;
}

export function CaretakerAlertBanner({
  activeAlerts,
  caretakers,
  patientName,
  onMarkTaken,
  onAcknowledgeAlert,
  onRecordDispatch,
  onOpenCaretakersTab,
}: CaretakerAlertBannerProps) {
  if (activeAlerts.length === 0) {
    return null;
  }

  const primaryContact = caretakers.find((c) => c.notifyByDefault) ?? caretakers[0];

  return (
    <section
      aria-label="Missed medication caretaker alerts"
      className="rounded-xl border border-red-200 bg-red-50/60 p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-700">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {activeAlerts.length}{' '}
              {activeAlerts.length === 1 ? 'Medication Not Taken' : 'Medications Not Taken'}
            </h2>
            <p className="mt-0.5 text-sm text-slate-700">
              No button press was recorded on the box. Notify {primaryContact?.name ?? 'a caretaker'}{' '}
              or confirm if {patientName} took the dose.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenCaretakersTab}
          className="text-xs font-medium text-red-800 hover:underline whitespace-nowrap shrink-0 self-start sm:self-center"
        >
          Caretaker Settings
        </button>
      </div>

      <div className="divide-y divide-red-100 rounded-lg border border-red-200 bg-white">
        {activeAlerts.map((alert) => {
          const summaryText = `MediMate Alert: ${patientName} missed ${alert.slotLabel} medication (${alert.medicineName}) scheduled at ${formatTime12h(
            alert.scheduledTime
          )} on ${alert.date}.`;
          const mailHref = primaryContact?.email
            ? `mailto:${encodeURIComponent(primaryContact.email)}?subject=${encodeURIComponent(
                `MediMate Missed Dose: ${alert.slotLabel} (${patientName})`
              )}&body=${encodeURIComponent(summaryText)}`
            : undefined;
          const smsHref = primaryContact?.phone
            ? `sms:${primaryContact.phone.replace(/\s+/g, '')}?body=${encodeURIComponent(
                summaryText
              )}`
            : undefined;

          return (
            <div
              key={alert.id}
              className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-red-700">Missed</span>
                  <span aria-hidden="true">·</span>
                  <span>{alert.slotLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {formatTime12h(alert.scheduledTime)}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900">{alert.medicineName}</p>
                {primaryContact && (
                  <p className="text-xs text-slate-500">
                    Caretaker: {primaryContact.name} ·{' '}
                    <span className="font-mono">{primaryContact.phone}</span>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {smsHref && (
                  <a
                    href={smsHref}
                    onClick={() =>
                      onRecordDispatch(alert.id, `SMS -> ${primaryContact?.name ?? 'Caretaker'}`)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <MessageSquare className="h-3.5 w-3.5 text-slate-400" />
                    SMS Caretaker
                  </a>
                )}
                {mailHref && (
                  <a
                    href={mailHref}
                    onClick={() =>
                      onRecordDispatch(alert.id, `Email -> ${primaryContact?.name ?? 'Caretaker'}`)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Mail className="h-3.5 w-3.5 text-slate-400" />
                    Email Caretaker
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onMarkTaken(alert.compartmentId, alert.date)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Check className="h-3.5 w-3.5" />
                  Mark Taken
                </button>
                <button
                  type="button"
                  onClick={() => onAcknowledgeAlert(alert.id)}
                  className="inline-flex items-center px-3 py-2 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                >
                  Dismiss
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
