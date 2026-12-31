import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Pencil,
  Search,
  X,
} from 'lucide-react';
import {
  CompartmentConfig,
  CompartmentId,
  DoseLogEntry,
  DoseStatus,
} from '../types/medimate';
import { formatTime12h } from '../utils/storage';

interface AdherenceLogTableProps {
  logs: DoseLogEntry[];
  compartments: CompartmentConfig[];
  showScheduleEditor?: boolean;
  onMarkTaken: (compartmentId: CompartmentId, date: string) => void;
  onMarkMissed: (compartmentId: CompartmentId, date: string) => void;
  onUpdateCompartment: (updated: CompartmentConfig) => void;
}

type StatusFilter = 'all' | DoseStatus;

export function AdherenceLogTable({
  logs,
  compartments,
  showScheduleEditor = false,
  onMarkTaken,
  onMarkMissed,
  onUpdateCompartment,
}: AdherenceLogTableProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<CompartmentId | null>(null);
  const [editDraft, setEditDraft] = useState<CompartmentConfig | null>(null);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...logs]
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return a.scheduledTime.localeCompare(b.scheduledTime);
      })
      .filter((log) => {
        if (statusFilter !== 'all' && log.status !== statusFilter) return false;
        if (!q) return true;
        return (
          log.medicineName.toLowerCase().includes(q) ||
          log.slotLabel.toLowerCase().includes(q) ||
          log.date.includes(q)
        );
      });
  }, [logs, searchQuery, statusFilter]);

  const handleExportCsv = () => {
    const headers = [
      'Date',
      'Compartment',
      'Schedule Slot',
      'Scheduled Time',
      'Medicine',
      'Status',
      'Acknowledged At',
      'Recording Source',
    ];
    const rows = filteredLogs.map((l) => [
      l.date,
      `Slot ${l.compartmentId}`,
      l.slotLabel,
      formatTime12h(l.scheduledTime),
      `"${l.medicineName.replace(/"/g, '""')}"`,
      l.status.toUpperCase(),
      l.acknowledgedAt ? new Date(l.acknowledgedAt).toLocaleString() : '',
      l.source ?? '',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `medimate-adherence-log.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const startEdit = (comp: CompartmentConfig) => {
    setEditingId(comp.id);
    setEditDraft({ ...comp });
  };

  const saveEdit = () => {
    if (editDraft) {
      onUpdateCompartment(editDraft);
    }
    setEditingId(null);
    setEditDraft(null);
  };

  return (
    <div className="space-y-6">
      {showScheduleEditor && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Compartment Schedule &amp; Medicine Assignments
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Edit the medicine names, dosages, and reminder times for each compartment.
              </p>
            </div>
          </div>
          <div className="divide-y divide-slate-100">
            {compartments.map((comp) => {
              const isEditing = editingId === comp.id && editDraft;
              return (
                <div
                  key={comp.id}
                  className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  {isEditing ? (
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 flex-1">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Slot Name
                        </label>
                        <input
                          type="text"
                          value={editDraft.slotLabel}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, slotLabel: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Time (24h)
                        </label>
                        <input
                          type="time"
                          value={editDraft.scheduledTime}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, scheduledTime: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono text-slate-900 focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Medicine Name
                        </label>
                        <input
                          type="text"
                          value={editDraft.medicineName}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, medicineName: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Dosage Instructions
                        </label>
                        <input
                          type="text"
                          value={editDraft.dosage}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, dosage: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono">Compartment {comp.id}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-medium text-slate-700 tabular-nums">
                          {formatTime12h(comp.scheduledTime)}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900">
                        {comp.slotLabel} — {comp.medicineName}
                      </p>
                      <p className="text-xs text-slate-500">{comp.dosage}</p>
                    </div>
                  )}

                  <div className="flex items-center gap-2 shrink-0">
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          onClick={saveEdit}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditDraft(null);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                        >
                          <X className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startEdit(comp)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <Pencil className="h-3.5 w-3.5 text-slate-400" />
                        Edit Slot
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Medication Intake Ledger</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Permanent local record of taken and missed doses synchronized over USB or logged by
              caretakers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search medicine or date..."
                className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none w-52"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'taken', 'missed', 'due', 'upcoming'] as StatusFilter[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === tab
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'all'
                    ? 'All'
                    : tab === 'taken'
                    ? 'Taken'
                    : tab === 'missed'
                    ? 'Missed'
                    : tab === 'due'
                    ? 'Due'
                    : 'Scheduled'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              Export CSV
            </button>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">No matching medication records</p>
            <p className="text-xs text-slate-500">
              Try clearing your search filter or connect the ESP32 box to record live doses.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4 whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Compartment</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Medicine</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Scheduled</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Recorded Time</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Source</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredLogs.map((log) => {
                  const ackTime = log.acknowledgedAt
                    ? new Date(log.acknowledgedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '—';

                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {log.date}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                        Slot {log.compartmentId} · {log.slotLabel}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-900 font-medium">
                        {log.medicineName}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatTime12h(log.scheduledTime)}
                      </td>
                      <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                        {log.status === 'taken' && (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Taken
                          </span>
                        )}
                        {log.status === 'missed' && (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-red-700">
                            <AlertCircle className="h-3.5 w-3.5" />
                            Missed
                          </span>
                        )}
                        {log.status === 'due' && (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                            <Clock className="h-3.5 w-3.5" />
                            Due Now
                          </span>
                        )}
                        {log.status === 'upcoming' && (
                          <span className="inline-flex items-center gap-1.5 text-slate-500">
                            <Clock className="h-3.5 w-3.5" />
                            Scheduled
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {ackTime}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {log.source === 'esp32_wifi'
                          ? 'MediMate Box (Wi-Fi)'
                          : log.source === 'esp32_button'
                          ? 'MediMate Box (USB)'
                          : log.source === 'caregiver_manual'
                          ? 'Caregiver Console'
                          : log.source === 'esp32_serial'
                          ? 'Box Timeout'
                          : log.source === 'system_timeout'
                          ? 'Time Limit Elapsed'
                          : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {log.status !== 'taken' ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onMarkTaken(log.compartmentId, log.date)}
                              className="text-xs font-medium text-teal-700 hover:text-teal-900 hover:underline"
                            >
                              Mark Taken
                            </button>
                            {log.status !== 'missed' && (
                              <button
                                type="button"
                                onClick={() => onMarkMissed(log.compartmentId, log.date)}
                                className="text-xs font-medium text-red-700 hover:text-red-900 hover:underline"
                              >
                                Flag Missed
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Logged</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
