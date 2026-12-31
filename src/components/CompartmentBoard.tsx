import { useState } from 'react';
import { AlertCircle, BellRing, Check, CheckCircle2, Clock, Pencil, X } from 'lucide-react';
import { CompartmentConfig, CompartmentId, DoseLogEntry } from '../types/medimate';
import { formatTime12h } from '../utils/storage';

interface CompartmentBoardProps {
  compartments: CompartmentConfig[];
  todayLogs: DoseLogEntry[];
  activeLedCompartment: CompartmentId | null;
  onMarkTaken: (compartmentId: CompartmentId) => void;
  onMarkMissed: (compartmentId: CompartmentId) => void;
  onResetDose: (compartmentId: CompartmentId) => void;
  onUpdateCompartment: (updated: CompartmentConfig) => void;
}

const STATUS_META = {
  taken: {
    label: 'Taken',
    textClass: 'text-emerald-700',
    borderClass: 'border-slate-200',
    icon: CheckCircle2,
  },
  due: {
    label: 'Due Now',
    textClass: 'text-amber-700',
    borderClass: 'border-amber-300',
    icon: BellRing,
  },
  missed: {
    label: 'Not Taken',
    textClass: 'text-red-700',
    borderClass: 'border-red-200',
    icon: AlertCircle,
  },
  upcoming: {
    label: 'Scheduled',
    textClass: 'text-slate-500',
    borderClass: 'border-slate-200',
    icon: Clock,
  },
};

export function CompartmentBoard({
  compartments,
  todayLogs,
  activeLedCompartment,
  onMarkTaken,
  onMarkMissed,
  onResetDose,
  onUpdateCompartment,
}: CompartmentBoardProps) {
  const [editingId, setEditingId] = useState<CompartmentId | null>(null);
  const [draft, setDraft] = useState<CompartmentConfig | null>(null);

  const startEditing = (comp: CompartmentConfig) => {
    setEditingId(comp.id);
    setDraft({ ...comp });
  };

  const cancelEditing = () => {
    setEditingId(null);
    setDraft(null);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    onUpdateCompartment({
      ...draft,
      medicineName: draft.medicineName.trim() || 'Unnamed Medicine',
      dosage: draft.dosage.trim() || '1 dose',
    });
    setEditingId(null);
    setDraft(null);
  };

  return (
    <section aria-label="Daily medication compartments" className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Daily Compartments</h2>
        <p className="text-sm text-slate-500">
          Updates automatically from your ESP32 box over USB. Click edit on any compartment to
          change its medicine name or reminder time.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {compartments.map((comp) => {
          const log = todayLogs.find((l) => l.compartmentId === comp.id);
          const status = log?.status ?? 'upcoming';
          const meta = STATUS_META[status];
          const StatusIcon = meta.icon;
          const isAlerting = activeLedCompartment === comp.id || status === 'due';
          const isEditing = editingId === comp.id && draft !== null;

          const ackTimeText = log?.acknowledgedAt
            ? new Date(log.acknowledgedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })
            : null;

          if (isEditing && draft) {
            return (
              <form
                key={comp.id}
                onSubmit={handleSave}
                className="rounded-xl border border-teal-300 bg-white p-5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-teal-800">
                      Edit Compartment {comp.id} ({comp.slotLabel})
                    </span>
                    <button
                      type="button"
                      onClick={cancelEditing}
                      className="p-1 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      aria-label="Cancel editing"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Medicine Name
                    </label>
                    <input
                      type="text"
                      required
                      value={draft.medicineName}
                      onChange={(e) => setDraft({ ...draft, medicineName: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Dosage / Instructions
                    </label>
                    <input
                      type="text"
                      value={draft.dosage}
                      onChange={(e) => setDraft({ ...draft, dosage: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Reminder Time
                    </label>
                    <input
                      type="time"
                      required
                      value={draft.scheduledTime}
                      onChange={(e) => setDraft({ ...draft, scheduledTime: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-mono text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Save &amp; Sync
                  </button>
                  <button
                    type="button"
                    onClick={cancelEditing}
                    className="px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            );
          }

          return (
            <article
              key={comp.id}
              className={`rounded-xl border bg-white p-5 flex flex-col justify-between gap-4 transition-colors duration-150 ${meta.borderClass}`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500">
                    Compartment {comp.id} · {comp.slotLabel}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono text-sm font-medium text-slate-900 tabular-nums">
                      {formatTime12h(comp.scheduledTime)}
                    </span>
                    <button
                      type="button"
                      onClick={() => startEditing(comp)}
                      className="p-1 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                      aria-label={`Edit ${comp.slotLabel} medicine and time`}
                      title="Edit medicine name or time"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <h3 className="text-base font-semibold text-slate-900">{comp.medicineName}</h3>
                  <p className="mt-1 text-xs text-slate-500">{comp.dosage}</p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                  <span className={`inline-flex items-center gap-1.5 font-medium ${meta.textClass}`}>
                    <StatusIcon className="h-4 w-4 shrink-0" />
                    {isAlerting && status === 'due' ? 'Reminder Active' : meta.label}
                  </span>
                  {ackTimeText && (
                    <span className="font-mono text-slate-500 tabular-nums">{ackTimeText}</span>
                  )}
                </div>
              </div>

              {status === 'taken' ? (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => onResetDose(comp.id)}
                    className="w-full px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                  >
                    Reset to Scheduled
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onMarkTaken(comp.id)}
                    className="flex-1 px-3 py-2 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-teal-700"
                  >
                    Mark Taken
                  </button>
                  {status !== 'missed' && (
                    <button
                      type="button"
                      onClick={() => onMarkMissed(comp.id)}
                      className="px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      Not Taken
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
