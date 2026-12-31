import { Bell, CalendarCheck, LayoutDashboard, Pill, X } from 'lucide-react';
import { ActiveView } from '../types/medimate';

interface SidebarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  activeAlertCount: number;
  isWifiOnline: boolean;
  usbStatus: 'disconnected' | 'connecting' | 'connected' | 'error';
  lastSeenAt: string | null;
  patientName: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: ActiveView;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Today', icon: LayoutDashboard },
  { id: 'schedule', label: 'Schedule & Logs', icon: CalendarCheck },
  { id: 'caretakers', label: 'Caretakers', icon: Bell },
];

export function Sidebar({
  activeView,
  onSelectView,
  activeAlertCount,
  isWifiOnline,
  usbStatus,
  lastSeenAt,
  patientName,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const connectionLabel =
    usbStatus === 'connected'
      ? 'USB Connected'
      : usbStatus === 'connecting'
      ? 'Connecting...'
      : isWifiOnline
      ? 'Online'
      : 'Not Connected';

  const connectionColor =
    usbStatus === 'connected' || isWifiOnline ? 'text-emerald-700' : 'text-slate-600';

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-white border-r border-slate-200">
      <div>
        <div className="flex items-center justify-between px-6 h-16 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white">
              <Pill className="h-4 w-4" />
            </span>
            <span className="font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              MediMate
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-700"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 py-5 border-b border-slate-100">
          <p className="text-xs text-slate-500">Resident</p>
          <p className="mt-0.5 text-sm font-semibold text-slate-900 truncate">{patientName}</p>
        </div>

        <nav className="px-3 py-4 space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectView(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-teal-700 ${
                  isActive
                    ? 'bg-teal-50/90 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3 whitespace-nowrap shrink-0">
                  <Icon className={`h-4 w-4 ${isActive ? 'text-teal-700' : 'text-slate-400'}`} />
                  {item.label}
                </span>
                {item.id === 'caretakers' && activeAlertCount > 0 && (
                  <span className="font-mono text-xs font-semibold text-red-700 tabular-nums">
                    {activeAlertCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="px-6 py-4 border-t border-slate-100 space-y-1">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500">MediMate Box</span>
          <span className={`font-medium ${connectionColor}`}>{connectionLabel}</span>
        </div>
        {lastSeenAt && (
          <p className="text-xs text-slate-400 truncate font-mono tabular-nums">
            Last sync{' '}
            {new Date(lastSeenAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })}
          </p>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-60 shrink-0 h-screen sticky top-0">{navContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/25"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-60 max-w-[80vw] h-full z-10">{navContent}</aside>
        </div>
      )}
    </>
  );
}
