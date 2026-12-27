import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Bell } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BottomNav } from './BottomNav';
import { NotificationTray } from './NotificationTray';
import { SafeImage } from '../ui/SafeImage';

interface AppShellProps {
  children: ReactNode;
  showBottomNav?: boolean;
  title?: string;
  subtitle?: string;
  showBack?: boolean;
  backTo?: string;
  showHomeHeader?: boolean;
}

export function AppShell({
  children,
  showBottomNav = true,
  title,
  subtitle,
  showBack = false,
  backTo,
  showHomeHeader = false,
}: AppShellProps) {
  const { worker, unreadCount } = useAuth();
  const navigate = useNavigate();
  const [trayOpen, setTrayOpen] = useState(false);

  const firstName = worker?.fullName?.split(' ')[0] || 'Stylist';

  return (
    <div className="min-h-screen app-ambient-bg text-[#f2f5f3]">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8 pt-4 pb-28">
        {showHomeHeader ? (
          <header className="mb-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#00e09e]/35 bg-[#0a1712] text-sm font-extrabold text-[#00e09e]">
                SE
              </div>
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#f2f5f3] truncate">
                  Hey, {firstName}!
                </h1>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#00e09e]">
                  Style Expert
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                aria-label="Open notifications"
                onClick={() => setTrayOpen(true)}
                className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#0e1411] text-[#dbe2df] transition-colors hover:border-[#00e09e]/45 hover:text-white"
              >
                <Bell className="h-[18px] w-[18px]" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#00e09e] px-1 text-[10px] font-extrabold text-[#041510] tabular-nums">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
              <Link
                to="/worker/profile"
                aria-label="Go to profile"
                className="block h-11 w-11 overflow-hidden rounded-xl border border-white/12 bg-[#121714] transition-colors hover:border-[#00e09e]/60"
              >
                <SafeImage
                  src={worker?.photoUrl}
                  alt={worker?.fullName || 'Worker profile'}
                  fallbackType="avatar"
                  className="h-full w-full"
                />
              </Link>
            </div>
          </header>
        ) : (
          (title || showBack) && (
            <header className="mb-6 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                {showBack && (
                  <button
                    type="button"
                    aria-label="Go back"
                    onClick={() => (backTo ? navigate(backTo) : navigate(-1))}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#101613] text-[#d8dfdc] transition-colors hover:border-[#00e09e]/40 hover:text-white"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                )}
                <div className="min-w-0">
                  {title && (
                    <h1 className="text-lg sm:text-xl font-extrabold uppercase tracking-wide text-[#f2f5f3] truncate">
                      {title}
                    </h1>
                  )}
                  {subtitle && (
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#00e09e] truncate">
                      {subtitle}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Open notifications"
                onClick={() => setTrayOpen(true)}
                className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#101613] text-[#dbe2df] hover:border-[#00e09e]/40"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#00e09e] px-1 text-[9px] font-extrabold text-[#041510] tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>
            </header>
          )
        )}

        <main>{children}</main>
      </div>

      {showBottomNav && <BottomNav />}
      <NotificationTray open={trayOpen} onClose={() => setTrayOpen(false)} />
    </div>
  );
}
