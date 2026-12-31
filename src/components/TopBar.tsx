import { Menu, Unplug, Usb } from 'lucide-react';
import { ActiveView } from '../types/medimate';

interface TopBarProps {
  activeView: ActiveView;
  nowTick: Date;
  lastRtcTime: string | null;
  usbStatus: 'disconnected' | 'connecting' | 'connected' | 'error';
  onConnectUsb: () => void;
  onDisconnectUsb: () => void;
  onOpenMobileMenu: () => void;
}

const VIEW_TITLES: Record<ActiveView, string> = {
  overview: "Today's Medications",
  schedule: 'Schedule & History',
  caretakers: 'Caretakers & Alerts',
};

export function TopBar({
  activeView,
  nowTick,
  lastRtcTime,
  usbStatus,
  onConnectUsb,
  onDisconnectUsb,
  onOpenMobileMenu,
}: TopBarProps) {
  const formattedClock = nowTick.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  const formattedDate = nowTick.toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const isConnected = usbStatus === 'connected';
  const isConnecting = usbStatus === 'connecting';

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-700"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <h1 className="text-lg sm:text-xl font-semibold text-slate-900 truncate">
          {VIEW_TITLES[activeView]}
        </h1>
      </div>

      <div className="flex items-center gap-5 shrink-0">
        <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap shrink-0">
          <span>{formattedDate}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono font-medium text-slate-700 tabular-nums">
            {lastRtcTime ? `RTC ${lastRtcTime}` : formattedClock}
          </span>
        </div>

        {isConnected ? (
          <button
            type="button"
            onClick={onDisconnectUsb}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-teal-700"
          >
            <Unplug className="h-3.5 w-3.5 text-emerald-700" />
            Disconnect ESP32
          </button>
        ) : (
          <button
            type="button"
            disabled={isConnecting}
            onClick={onConnectUsb}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-60 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-teal-700"
          >
            <Usb className="h-3.5 w-3.5 text-white" />
            {isConnecting ? 'Connecting...' : 'Connect ESP32'}
          </button>
        )}
      </div>
    </header>
  );
}
