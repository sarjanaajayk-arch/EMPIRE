import {
  Bell,
  Search,
  SlidersHorizontal,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { AppLogo } from '../components/AppLogo';
import { SalonHeroBanner } from '../components/SalonHeroBanner';
import { WorkerFeedCard } from '../components/WorkerFeedCard';
import { WorkerProfileModal } from '../components/WorkerProfileModal';
import { PREVIEW_MOCK_WORKERS } from '../data/previewMockData';
import {
  getBrowserNotificationPermission,
  playNotificationSound,
  requestBrowserNotificationPermission,
} from '../services/notificationService';
import type {
  AvailableWorker,
  OwnerNotification,
  OwnerProfile,
  SalonProfile,
  SavedWorker,
} from '../types/domain';
import { formatTimestamp } from '../utils/time';

type FeedSort = 'nearest' | 'experience';

const CORE_SKILL_FILTERS = [
  'Hair Cutting',
  'Beard Styling',
  'Hair Color',
  'Hair Styling',
  'Shaving',
  'Keratin Treatment',
  'Facial',
  'Bridal Makeup',
  'Saree Draping',
  'Threading',
  'Pedicure',
];

interface HomeViewProps {
  ownerId: string;
  profile: OwnerProfile | null;
  salon: SalonProfile | null;
  availableWorkers: AvailableWorker[];
  savedWorkers: SavedWorker[];
  notifications: OwnerNotification[];
  onOpenPost: () => void;
  onOpenProfile: () => void;
  onOpenActivity: (tab?: 'activity' | 'saved' | 'calls') => void;
  onMarkAllRead: () => Promise<void>;
  onClearAllNotifications: () => Promise<void>;
  onSaveWorker: (worker: AvailableWorker) => Promise<void>;
  onRemoveSavedWorker: (savedId: string) => Promise<void>;
  onLogCallFromWorker: (worker: AvailableWorker) => void;
  onToast: (kind: 'success' | 'error', text: string) => void;
}

function findMatchingSavedWorker(
  worker: AvailableWorker,
  savedWorkers: SavedWorker[],
): SavedWorker | undefined {
  const cleanPhone = worker.phone.replace(/[^0-9]/g, '');
  return savedWorkers.find((saved) => {
    const savedPhone = saved.phone.replace(/[^0-9]/g, '');
    if (cleanPhone && savedPhone) return savedPhone === cleanPhone;
    return saved.workerName.trim().toLowerCase() === worker.fullName.trim().toLowerCase();
  });
}

export function HomeView({
  ownerId,
  profile,
  salon,
  availableWorkers,
  savedWorkers,
  notifications,
  onOpenPost,
  onOpenProfile,
  onOpenActivity,
  onMarkAllRead,
  onClearAllNotifications,
  onSaveWorker,
  onRemoveSavedWorker,
  onLogCallFromWorker,
  onToast,
}: HomeViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSkill, setActiveSkill] = useState<string>('All');
  const [sortBy, setSortBy] = useState<FeedSort>('nearest');
  const [previewFeed, setPreviewFeed] = useState(false);
  const [previewSavedIds, setPreviewSavedIds] = useState<string[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [clearingNotifs, setClearingNotifs] = useState(false);
  const [notifPermission, setNotifPermission] = useState(() => getBrowserNotificationPermission());
  const [selectedWorker, setSelectedWorker] = useState<AvailableWorker | null>(null);
  const [savingWorkerId, setSavingWorkerId] = useState<string | null>(null);

  const firstName = (profile?.fullName || 'Owner').trim().split(/\s+/)[0];
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const realFreeWorkers = useMemo(
    () => availableWorkers.filter((w) => w.availabilityStatus === 'available'),
    [availableWorkers],
  );

  const feedSource = useMemo(
    () => (previewFeed ? PREVIEW_MOCK_WORKERS : realFreeWorkers),
    [previewFeed, realFreeWorkers],
  );

  const skillFilters = useMemo(() => {
    const seen = new Set<string>(CORE_SKILL_FILTERS);
    for (const worker of feedSource) {
      for (const skill of worker.skills) {
        if (skill.trim()) seen.add(skill.trim());
      }
    }
    return ['All', ...Array.from(seen)];
  }, [feedSource]);

  const filteredWorkers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = feedSource.filter((w) => {
      const matchesSkill =
        activeSkill === 'All' ||
        w.skills.some((s) => s.toLowerCase() === activeSkill.toLowerCase());
      if (!matchesSkill) return false;
      if (!q) return true;
      return (
        w.fullName.toLowerCase().includes(q) ||
        w.skills.some((s) => s.toLowerCase().includes(q)) ||
        w.preferredAreas.some((a) => a.toLowerCase().includes(q)) ||
        (w.currentWorkingArea || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'experience') {
        return b.experienceYears - a.experienceYears || a.distanceKm - b.distanceKm;
      }
      return a.distanceKm - b.distanceKm || b.experienceYears - a.experienceYears;
    });
  }, [feedSource, activeSkill, searchQuery, sortBy]);

  function isWorkerSaved(worker: AvailableWorker): boolean {
    if (previewFeed) {
      return previewSavedIds.includes(worker.workerId);
    }
    return Boolean(findMatchingSavedWorker(worker, savedWorkers));
  }

  async function handleToggleSave(worker: AvailableWorker) {
    if (previewFeed) {
      const already = previewSavedIds.includes(worker.workerId);
      setPreviewSavedIds((prev) =>
        already
          ? prev.filter((id) => id !== worker.workerId)
          : prev.includes(worker.workerId)
            ? prev
            : [...prev, worker.workerId],
      );
      onToast(
        'success',
        already
          ? `Removed ${worker.fullName} (sample preview).`
          : `${worker.fullName} saved (sample preview).`,
      );
      return;
    }

    setSavingWorkerId(worker.workerId);
    try {
      const existing = findMatchingSavedWorker(worker, savedWorkers);
      if (existing) {
        await onRemoveSavedWorker(existing.savedId);
      } else {
        await onSaveWorker(worker);
      }
    } finally {
      setSavingWorkerId(null);
    }
  }

  return (
    <div className="space-y-5 pb-28 sm:space-y-6">
      {/* Top Welcome Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <AppLogo size={40} />
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold tracking-tight text-[#eef5f2] sm:text-2xl">
              Hey, {firstName}!
            </h1>
            <p className="truncate text-[11px] font-semibold tracking-wider text-[#00f2ad] uppercase">
              {salon?.name ? `${salon.name} · Quick Hire Hub` : 'Owner Quick Hire Hub'}
            </p>
          </div>
        </div>

        <div className="relative flex shrink-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            aria-label="Open notifications"
            className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#0f1512] text-[#d5e3dd] transition-colors hover:border-[#00f2ad]/40 hover:text-white"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#00f2ad] px-1 font-mono text-[10px] font-bold text-[#04140f] tabular-nums">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="Open owner profile"
            className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-[#0f1512] text-[#00f2ad] transition-colors hover:border-[#00f2ad]/50"
          >
            {profile?.avatarData ? (
              <img
                src={profile.avatarData}
                alt={profile.fullName || 'Owner avatar'}
                className="h-full w-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <UserRound className="h-5 w-5" />
            )}
          </button>

          {notifOpen && (
            <div className="absolute top-14 right-0 z-30 w-80 rounded-2xl border border-white/10 bg-[#0e1412] p-4 shadow-2xl">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="shrink-0 text-xs font-bold tracking-wider text-[#eef5f2] uppercase">
                  Notifications
                </span>
                <div className="flex shrink-0 items-center gap-3">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void onMarkAllRead()}
                      className="text-[11px] font-semibold text-[#00f2ad] hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      disabled={clearingNotifs}
                      onClick={async () => {
                        setClearingNotifs(true);
                        try {
                          await onClearAllNotifications();
                        } finally {
                          setClearingNotifs(false);
                        }
                      }}
                      className="text-[11px] font-semibold text-[#9ab0a7] transition-colors hover:text-red-300 disabled:opacity-50"
                    >
                      {clearingNotifs ? 'Clearing...' : 'Clear all'}
                    </button>
                  )}
                </div>
              </div>
              {notifPermission === 'default' && (
                <button
                  type="button"
                  onClick={async () => {
                    const result = await requestBrowserNotificationPermission();
                    setNotifPermission(result);
                    if (result === 'granted') {
                      playNotificationSound(true);
                    }
                  }}
                  className="mb-3 w-full rounded-lg border border-[#00f2ad]/30 bg-[#0d201a] px-3 py-2 text-[11px] font-semibold text-[#00f2ad] transition-colors hover:bg-[#00f2ad] hover:text-[#04140f]"
                >
                  Enable Mobile Alerts for Post Expiry
                </button>
              )}
              {notifications.length === 0 ? (
                <p className="py-5 text-center text-xs text-[#7f968d]">No notifications yet.</p>
              ) : (
                <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {notifications.slice(0, 12).map((item) => (
                    <li
                      key={item.notifId}
                      className={`rounded-xl border p-3 ${
                        item.read
                          ? 'border-white/5 bg-[#0a0f0d]'
                          : 'border-[#00f2ad]/25 bg-[#0e1c17]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#eef5f2]">{item.title}</span>
                        <span className="font-mono text-[10px] text-[#7f968d] tabular-nums">
                          {formatTimestamp(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#9ab0a7]">{item.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Smoothly Animated Day-to-Night Hair Salon Hero Banner */}
      <SalonHeroBanner onOpenPost={onOpenPost} />

      {/* Discovery Search + Skill Filter Bar */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#6f857c]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search professionals by name, skill, or area..."
            aria-label="Search professionals by name, skill, or area"
            className="h-12 w-full rounded-2xl border border-white/10 bg-[#0c1210] pr-11 pl-11 text-sm text-[#eef5f2] placeholder-[#667c73] transition-colors focus:border-[#00f2ad]/60 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute top-1/2 right-3 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[#8fa49c] hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Scrollable Skill Chips */}
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
          {skillFilters.map((skill) => {
            const active = activeSkill === skill;
            return (
              <button
                key={skill}
                type="button"
                onClick={() => setActiveSkill(skill)}
                className={`h-9 shrink-0 rounded-xl border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'border-[#00f2ad]/60 bg-[#00f2ad] text-[#04140f]'
                    : 'border-white/10 bg-[#0e1412] text-[#a9bdb5] hover:border-[#00f2ad]/35 hover:text-[#eef5f2]'
                }`}
              >
                {skill === 'All' ? 'All Talent' : skill}
              </button>
            );
          })}
        </div>
      </div>

      {/* Worker Profile Feed ONLY */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xs font-bold tracking-wider text-[#dce8e3] uppercase">
              Available Professionals
            </h2>
            <span className="rounded-lg border border-[#00f2ad]/30 bg-[#0a231a] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#00f2ad] tabular-nums">
              {filteredWorkers.length} Live
            </span>
            {previewFeed && (
              <span className="rounded-lg border border-amber-400/35 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-300 uppercase">
                Sample Preview
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {feedSource.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setSortBy((prev) => (prev === 'nearest' ? 'experience' : 'nearest'))
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#0f1613] px-2.5 text-[11px] font-semibold text-[#c5d6cf] transition-colors hover:border-[#00f2ad]/40 hover:text-[#00f2ad]"
              >
                <SlidersHorizontal className="h-3 w-3 text-[#00f2ad]" />
                {sortBy === 'nearest' ? 'Nearest' : 'Experience'}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const next = !previewFeed;
                setPreviewFeed(next);
                setSelectedWorker(null);
                setPreviewSavedIds([]);
                onToast(
                  'success',
                  next
                    ? 'Showing sample worker profiles (in-memory preview only).'
                    : 'Returned to live worker feed.',
                );
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[11px] font-semibold transition-colors ${
                previewFeed
                  ? 'border-amber-400/45 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                  : 'border-[#00f2ad]/35 bg-[#0b231b] text-[#00f2ad] hover:bg-[#00f2ad] hover:text-[#04140f]'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              {previewFeed ? 'Exit Preview' : 'Preview Feed'}
            </button>
          </div>
        </div>

        {filteredWorkers.length === 0 ? (
          <div className="relative overflow-hidden rounded-2xl border border-dashed border-[#00f2ad]/20 bg-[radial-gradient(ellipse_60%_60%_at_50%_0%,rgba(0,242,173,0.08),transparent_70%),#0b100e] px-6 py-12 text-center">
            <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#00f2ad]/25 bg-[#0d241c] text-[#00f2ad]">
              <UserRound className="h-6 w-6" />
            </div>
            <h3 className="text-base font-bold text-[#eef5f2]">
              {searchQuery || activeSkill !== 'All'
                ? 'No matching professionals found'
                : 'Ready to connect with verified talent'}
            </h3>
            <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-[#8fa49c]">
              {searchQuery || activeSkill !== 'All'
                ? 'Try clearing your search or selecting All Talent to see everyone available nearby.'
                : 'Professionals who switch on Available for Work appear here with skills, hours, certificates, and work zones.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {searchQuery || activeSkill !== 'All' ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setActiveSkill('All');
                  }}
                  className="h-10 rounded-xl bg-[#00f2ad] px-4 text-xs font-bold text-[#04140f] transition-colors hover:bg-[#00d99b]"
                >
                  Clear Filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPreviewFeed(true);
                    setPreviewSavedIds([]);
                    onToast('success', 'Showing sample worker profiles (in-memory preview only).');
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#00f2ad] px-4 text-xs font-bold text-[#04140f] transition-colors hover:bg-[#00d99b]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Preview Sample Profiles
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenActivity('saved')}
                className="h-10 rounded-xl border border-white/15 bg-[#121916] px-4 text-xs font-semibold text-[#eef5f2] transition-colors hover:border-[#00f2ad]/50 hover:text-[#00f2ad]"
              >
                View Saved Roster ({savedWorkers.length})
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredWorkers.map((worker) => (
              <WorkerFeedCard
                key={worker.workerId}
                worker={worker}
                isSaved={isWorkerSaved(worker)}
                isSaving={savingWorkerId === worker.workerId}
                onView={(selected) => setSelectedWorker(selected)}
                onToggleSave={(target) => void handleToggleSave(target)}
              />
            ))}
          </div>
        )}
      </section>

      {selectedWorker && (
        <WorkerProfileModal
          ownerId={ownerId}
          salonName={salon?.name || 'My Salon'}
          worker={selectedWorker}
          isSaved={isWorkerSaved(selectedWorker)}
          saving={savingWorkerId === selectedWorker.workerId}
          onClose={() => setSelectedWorker(null)}
          onToggleSave={handleToggleSave}
          onLogCall={(worker) => {
            if (previewFeed) {
              onToast('success', `Call logged for ${worker.fullName} (sample preview).`);
              return;
            }
            onLogCallFromWorker(worker);
          }}
          onToast={onToast}
        />
      )}
    </div>
  );
}
