import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Trash2, X, Briefcase, Radio, Sparkles, Info } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatRelativeTime } from '../../utils/matching';

interface NotificationTrayProps {
  open: boolean;
  onClose: () => void;
}

export function NotificationTray({ open, onClose }: NotificationTrayProps) {
  const {
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    clearAllNotifications,
    showToast,
  } = useAuth();
  const navigate = useNavigate();
  const [clearing, setClearing] = useState(false);

  if (!open) return null;

  const handleClearAll = async () => {
    if (clearing || notifications.length === 0) return;
    setClearing(true);
    try {
      await clearAllNotifications();
      showToast('All notifications cleared.', 'info');
    } catch {
      showToast('Could not clear notifications. Please try again.', 'error');
    } finally {
      setClearing(false);
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case 'match':
        return <Sparkles className="h-4 w-4 text-[#00e09e]" />;
      case 'application':
        return <Briefcase className="h-4 w-4 text-[#00e09e]" />;
      case 'availability':
        return <Radio className="h-4 w-4 text-[#00e09e]" />;
      default:
        return <Info className="h-4 w-4 text-[#8f9a94]" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close notifications"
        onClick={onClose}
        className="absolute inset-0 bg-black/65 backdrop-blur-[2px]"
      />
      <aside
        aria-label="Notifications"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#080c0a] shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/8 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Bell className="h-5 w-5 shrink-0 text-[#00e09e]" />
            <h2 className="text-base font-bold text-[#f2f5f3] truncate">Notifications</h2>
            {unreadCount > 0 && (
              <span className="shrink-0 font-mono text-xs font-semibold text-[#00e09e] tabular-nums">
                {unreadCount} new
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-[#00e09e] hover:bg-[#00e09e]/10"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Read all</span>
              </button>
            )}
            {notifications.length > 0 && (
              <button
                type="button"
                disabled={clearing}
                onClick={handleClearAll}
                className="flex items-center gap-1 rounded-lg border border-red-500/25 bg-red-500/10 px-2.5 py-1.5 text-xs font-semibold text-red-400 transition-colors hover:bg-red-500/20 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear all
              </button>
            )}
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#121714] text-[#cfd7d3] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-[#121714] text-[#7c8782]">
                <Bell className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-[#f2f5f3]">No notifications yet</p>
              <p className="mt-1 text-xs text-[#7c8782]">
                Updates about matching salons and applications appear here.
              </p>
            </div>
          ) : (
            notifications.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={async () => {
                  await markNotificationRead(item.id);
                  onClose();
                  if (item.relatedRoute) navigate(item.relatedRoute);
                }}
                className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                  item.read
                    ? 'border-white/6 bg-[#0d110f] hover:border-white/14'
                    : 'border-[#00e09e]/35 bg-[#0b1612] hover:border-[#00e09e]/60'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/8 bg-[#121815]">
                    {getIcon(item.type)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#f2f5f3] truncate">
                        {item.title}
                      </p>
                      <span className="shrink-0 text-[11px] text-[#7c8782] tabular-nums">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#a4b0aa] leading-relaxed">
                      {item.message}
                    </p>
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
