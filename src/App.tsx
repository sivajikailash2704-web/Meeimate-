import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { AdherenceLogTable } from './components/AdherenceLogTable';
import { CaretakerAlertBanner } from './components/CaretakerAlertBanner';
import { CaretakerPanel } from './components/CaretakerPanel';
import { CompartmentBoard } from './components/CompartmentBoard';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { useMediMate } from './hooks/useMediMate';
import { ActiveView } from './types/medimate';
import { formatTime12h, getTodayDateString } from './utils/storage';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const {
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
    lastRtcTime,
    activeLedCompartment,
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
  } = useMediMate();

  const today = getTodayDateString();

  const todayLogs = useMemo(
    () => doseLogs.filter((log) => log.date === today),
    [doseLogs, today]
  );

  const activeAlerts = useMemo(
    () => alerts.filter((a) => a.status === 'active'),
    [alerts]
  );

  const stats = useMemo(() => {
    const takenToday = todayLogs.filter((l) => l.status === 'taken').length;
    const missedToday = todayLogs.filter((l) => l.status === 'missed').length;
    const completedPastOrToday = doseLogs.filter(
      (l) => l.status === 'taken' || l.status === 'missed'
    );
    const totalTaken = completedPastOrToday.filter((l) => l.status === 'taken').length;
    const adherencePct =
      completedPastOrToday.length > 0
        ? Math.round((totalTaken / completedPastOrToday.length) * 100)
        : 100;

    const nextSlot = todayLogs
      .filter((l) => l.status === 'due' || l.status === 'upcoming')
      .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime))[0];

    return {
      takenToday,
      missedToday,
      adherencePct,
      nextSlot,
    };
  }, [doseLogs, todayLogs]);

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        activeAlertCount={activeAlerts.length}
        isWifiOnline={isWifiOnline}
        usbStatus={usbStatus}
        lastSeenAt={esp32.lastSeenAt}
        patientName={settings.patientName}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeView={activeView}
          nowTick={nowTick}
          lastRtcTime={lastRtcTime}
          usbStatus={usbStatus}
          onConnectUsb={() => void connectUsb()}
          onDisconnectUsb={() => void disconnectUsb()}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-7 max-w-[1260px] w-full mx-auto space-y-7">
          {usbError && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-900">
              <span>{usbError}</span>
              <button
                type="button"
                onClick={dismissUsbError}
                className="p-1 rounded-md text-amber-800 hover:bg-amber-100 shrink-0"
                aria-label="Dismiss message"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {syncNotice && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 flex items-center justify-between gap-3 text-xs text-teal-900">
              <span>{syncNotice}</span>
              <button
                type="button"
                onClick={dismissSyncNotice}
                className="p-1 rounded-md text-teal-800 hover:bg-teal-100 shrink-0"
                aria-label="Dismiss sync notice"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {activeView === 'overview' && (
            <>
              <CaretakerAlertBanner
                activeAlerts={activeAlerts}
                caretakers={caretakers}
                patientName={settings.patientName}
                onMarkTaken={(compId, date) =>
                  void markDoseTaken(compId, 'caregiver_manual', date)
                }
                onAcknowledgeAlert={(id) => void acknowledgeAlert(id)}
                onRecordDispatch={(id, label) => void recordAlertDispatch(id, label)}
                onOpenCaretakersTab={() => setActiveView('caretakers')}
              />

              <section
                aria-label="Daily summary"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
              >
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Taken Today</p>
                  <p className="mt-2 text-2xl font-semibold font-mono text-slate-900 tabular-nums">
                    {stats.takenToday} / 4
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Missed Today</p>
                  <p
                    className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
                      stats.missedToday > 0 ? 'text-red-700' : 'text-slate-900'
                    }`}
                  >
                    {stats.missedToday}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Next Dose</p>
                  <p className="mt-2 text-2xl font-semibold font-mono text-slate-900 tabular-nums">
                    {stats.nextSlot ? formatTime12h(stats.nextSlot.scheduledTime) : 'Complete'}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Overall Adherence</p>
                  <p className="mt-2 text-2xl font-semibold font-mono text-teal-800 tabular-nums">
                    {stats.adherencePct}%
                  </p>
                </div>
              </section>

              <CompartmentBoard
                compartments={compartments}
                todayLogs={todayLogs}
                activeLedCompartment={activeLedCompartment}
                onMarkTaken={(compId) => void markDoseTaken(compId, 'caregiver_manual')}
                onMarkMissed={(compId) => void markDoseMissed(compId, 'caregiver_manual')}
                onResetDose={(compId) => void resetDose(compId)}
                onUpdateCompartment={(c) => void updateCompartment(c)}
              />

              <AdherenceLogTable
                logs={doseLogs}
                compartments={compartments}
                onMarkTaken={(compId, date) =>
                  void markDoseTaken(compId, 'caregiver_manual', date)
                }
                onMarkMissed={(compId, date) =>
                  void markDoseMissed(compId, 'caregiver_manual', date)
                }
                onUpdateCompartment={(c) => void updateCompartment(c)}
              />
            </>
          )}

          {activeView === 'schedule' && (
            <AdherenceLogTable
              logs={doseLogs}
              compartments={compartments}
              showScheduleEditor
              onMarkTaken={(compId, date) =>
                void markDoseTaken(compId, 'caregiver_manual', date)
              }
              onMarkMissed={(compId, date) =>
                void markDoseMissed(compId, 'caregiver_manual', date)
              }
              onUpdateCompartment={(c) => void updateCompartment(c)}
            />
          )}

          {activeView === 'caretakers' && (
            <CaretakerPanel
              caretakers={caretakers}
              alerts={alerts}
              settings={settings}
              telegramBotConfigured={telegramBotConfigured}
              onAddCaretaker={(c) => void addCaretaker(c)}
              onUpdateCaretaker={(c) => void updateCaretaker(c)}
              onRemoveCaretaker={(id) => void removeCaretaker(id)}
              onUpdateSettings={(p) => void updateSettings(p)}
              onRequestNotifications={requestDesktopNotificationPermission}
              onDetectTelegramChat={detectTelegramChat}
              onSendTestTelegram={sendTestTelegramAlert}
              onAcknowledgeAlert={(id) => void acknowledgeAlert(id)}
              onResolveAlert={(id) => void resolveAlert(id)}
              onMarkDoseTaken={(compId, date) =>
                void markDoseTaken(compId, 'caregiver_manual', date)
              }
              onRecordDispatch={(id, label) => void recordAlertDispatch(id, label)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
