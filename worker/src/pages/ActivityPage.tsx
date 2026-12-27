import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  Bookmark,
  Clock,
  History,
  MapPin,
  MessageSquare,
  Phone,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { applicationService, jobService, settingsService } from '../services/api';
import type {
  ActivityTabKey,
  ContactActivityLog,
  HistoryEntry,
  MatchedJobOpportunity,
  SalonPublicProfile,
} from '../types';
import { formatDistance, formatRelativeTime } from '../utils/matching';
import { AppShell } from '../components/layout/AppShell';
import { Card } from '../components/ui/Card';
import { AvailabilityWizard } from '../components/activity/AvailabilityWizard';
import { SalonAvatar } from '../components/ui/SalonAvatar';
import { TypewriterText } from '../components/ui/TypewriterText';
import {
  getDemoSavedSalons,
  isDemoSalonOrOwner,
  toggleDemoSavedSalon,
} from '../utils/demoPreview';

const TABS: { key: ActivityTabKey; label: string }[] = [
  { key: 'availability', label: 'Availability' },
  { key: 'saved', label: 'Saved' },
  { key: 'calls', label: 'Calls' },
  { key: 'history', label: 'History' },
];

export function ActivityPage() {
  const { worker, showToast } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') as ActivityTabKey | null;
  const [activeTab, setActiveTab] = useState<ActivityTabKey>(
    initialTab && TABS.some((t) => t.key === initialTab) ? initialTab : 'availability',
  );

  const [savedSalons, setSavedSalons] = useState<SalonPublicProfile[]>([]);
  const [savedJobs, setSavedJobs] = useState<MatchedJobOpportunity[]>([]);
  const [calls, setCalls] = useState<ContactActivityLog[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    if (!worker) return;
    setLoading(true);
    try {
      const [salonsRes, savedJobsRes, callLogsRes, histRes] = await Promise.allSettled([
        jobService.getSavedSalons(worker),
        jobService.getSavedJobs(worker),
        applicationService.listContactLogs(worker.id),
        settingsService.getHistory(worker.id),
      ]);
      const realSalons = salonsRes.status === 'fulfilled' ? salonsRes.value : [];
      const demoSalons = getDemoSavedSalons().filter(
        (ds) => !realSalons.some((rs) => rs.salonId === ds.salonId),
      );
      setSavedSalons([...demoSalons, ...realSalons]);
      setSavedJobs(savedJobsRes.status === 'fulfilled' ? savedJobsRes.value : []);
      setCalls(callLogsRes.status === 'fulfilled' ? callLogsRes.value : []);
      setHistory(histRes.status === 'fulfilled' ? histRes.value : []);
    } finally {
      setLoading(false);
    }
  }, [worker]);

  useEffect(() => {
    loadAll();
  }, [loadAll, activeTab]);

  // If user arrives via legacy ?tab=applied URL, normalize to availability
  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab && !TABS.some((t) => t.key === paramTab)) {
      setActiveTab('availability');
      setSearchParams({ tab: 'availability' }, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleSelectTab = (tab: ActivityTabKey) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  const handleRemoveBookmark = async (jobId: string) => {
    if (!worker) return;
    try {
      await jobService.toggleBookmark(worker.id, jobId);
      setSavedJobs((prev) => prev.filter((j) => j.id !== jobId));
      showToast('Removed from saved jobs.', 'info');
    } catch {
      showToast('Could not remove saved job.', 'error');
    }
  };

  const handleRemoveSavedSalon = async (salon: SalonPublicProfile) => {
    if (!worker) return;
    if (isDemoSalonOrOwner(salon.salonId)) {
      toggleDemoSavedSalon(salon.salonId);
      setSavedSalons((prev) => prev.filter((s) => s.salonId !== salon.salonId));
      showToast('Removed demo salon from saved.', 'info');
      return;
    }
    try {
      await jobService.toggleSaveSalon(worker.id, salon.salonId, salon.ownerId);
      setSavedSalons((prev) => prev.filter((s) => s.salonId !== salon.salonId));
      showToast('Removed from saved salons.', 'info');
    } catch {
      showToast('Could not remove saved salon.', 'error');
    }
  };

  const savedTotalCount = savedSalons.length + savedJobs.length;

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex items-center gap-2.5">
          <Activity className="h-5 w-5 text-[#00e09e]" />
          <h1 className="text-xl font-extrabold uppercase tracking-wide text-white">
            Your Activity
          </h1>
        </div>

        {/* 4-Tab Segmented Switcher (Applied section removed) */}
        <div
          role="tablist"
          aria-label="Activity sections"
          className="flex overflow-x-auto gap-1 rounded-2xl border border-white/10 bg-[#0d110f] p-1.5"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.key;
            const count =
              tab.key === 'saved'
                ? savedTotalCount
                : tab.key === 'calls'
                  ? calls.length
                  : null;

            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectTab(tab.key)}
                className={`flex-1 min-w-fit rounded-xl px-4 py-2.5 text-xs font-bold uppercase tracking-wider whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#00e09e] text-[#041510]'
                    : 'text-[#8f9a94] hover:text-white'
                }`}
              >
                {tab.label}
                {count !== null && (
                  <span className="ml-1.5 font-mono tabular-nums opacity-85">({count})</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab 1: 6-step Availability Broadcast Wizard */}
        {activeTab === 'availability' && <AvailabilityWizard />}

        {/* Tab 2: Saved (Saved Salon Profiles + Saved Jobs) */}
        {activeTab === 'saved' && (
          <div className="space-y-5">
            {loading ? (
              <div className="h-36 animate-pulse rounded-2xl bg-[#0d110f]" />
            ) : savedTotalCount === 0 ? (
              <Card className="p-10 text-center space-y-2">
                <Bookmark className="mx-auto h-6 w-6 text-[#7c8782]" />
                <p className="text-base font-bold text-white">No saved profiles yet</p>
                <p className="text-xs text-[#8f9a94]">
                  Save a salon profile from its details page or bookmark any job to keep it here.
                </p>
              </Card>
            ) : (
              <>
                {savedSalons.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00e09e]">
                      Saved Salon Profiles ({savedSalons.length})
                    </h2>
                    {savedSalons.map((salon, index) => (
                      <Card
                        key={salon.salonId}
                        className="p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 border-white/10 hover:border-[#00e09e]/40 transition-colors"
                      >
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          <SalonAvatar name={salon.salonName} imageUrl={salon.imageUrl} />
                          <div className="min-w-0 space-y-1">
                            <p className="text-lg leading-tight text-white truncate">
                              <TypewriterText
                                text={salon.salonName}
                                delayMs={index * 110}
                                showCursor={false}
                              />
                            </p>
                            <p className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#8f9a94]">
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5 text-[#00e09e]" />
                                {salon.area || 'Nearby'}
                              </span>
                              {salon.workingHoursLabel && (
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <Clock className="h-3.5 w-3.5 text-[#7c8782]" />
                                  {salon.workingHoursLabel}
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              navigate(
                                `/owner-profile/${salon.ownerId}?salonId=${encodeURIComponent(salon.salonId)}`,
                              )
                            }
                            className="inline-flex h-10 items-center justify-center rounded-xl bg-[#00e09e] px-4 text-xs font-bold text-[#041510] shadow-[0_0_16px_rgba(0,224,158,0.22)] transition-colors hover:bg-[#00c98e]"
                          >
                            View Details
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${salon.salonName} from saved`}
                            onClick={() => handleRemoveSavedSalon(salon)}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-500/25 bg-red-500/10 text-red-400 hover:bg-red-500/20"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </Card>
                    ))}
                  </div>
                )}

                {savedJobs.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8f9a94]">
                      Saved Jobs ({savedJobs.length})
                    </h2>
                    {savedJobs.map((job) => (
                      <Card key={job.id} className="p-4 flex items-center justify-between gap-4">
                        <Link to={`/worker/job/${job.id}`} className="min-w-0 flex-1 space-y-1">
                          <p className="text-xs font-semibold text-[#00e09e]">{job.salonName}</p>
                          <p className="text-sm font-bold text-white truncate">{job.roleTitle}</p>
                          <p className="text-xs text-[#8f9a94] tabular-nums">
                            {job.area} · {formatDistance(job.distanceKm)} ·{' '}
                            <span className="capitalize">{job.status}</span>
                          </p>
                        </Link>
                        <button
                          type="button"
                          aria-label="Remove saved job"
                          onClick={() => handleRemoveBookmark(job.id)}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-500/25 bg-red-500/10 text-red-400 hover:bg-red-500/20"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </Card>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Tab 3: Calls (In-app contact activity log) */}
        {activeTab === 'calls' && (
          <div className="space-y-3">
            <p className="text-xs text-[#8f9a94]">
              Shows Call and SMS actions initiated from Style Expert after applying.
            </p>
            {calls.length === 0 ? (
              <Card className="p-10 text-center space-y-2">
                <Phone className="mx-auto h-6 w-6 text-[#7c8782]" />
                <p className="text-base font-bold text-white">No contact activity yet</p>
                <p className="text-xs text-[#8f9a94]">
                  When you tap Call or SMS on a salon contact, it will appear here.
                </p>
              </Card>
            ) : (
              calls.map((log) => (
                <Card key={log.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00e09e]/12 text-[#00e09e]">
                      {log.channel === 'sms' ? (
                        <MessageSquare className="h-4 w-4" />
                      ) : (
                        <Phone className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">{log.salonName}</p>
                      <p className="text-xs text-[#8f9a94] truncate">
                        {log.roleTitle} · via {log.channel.toUpperCase()}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] text-[#7c8782] shrink-0 tabular-nums">
                    {formatRelativeTime(log.createdAt)}
                  </span>
                </Card>
              ))
            )}
          </div>
        )}

        {/* Tab 4: History */}
        {activeTab === 'history' && (
          <div className="space-y-3">
            {history.length === 0 ? (
              <Card className="p-10 text-center space-y-2">
                <History className="mx-auto h-6 w-6 text-[#7c8782]" />
                <p className="text-base font-bold text-white">No history recorded yet</p>
                <p className="text-xs text-[#8f9a94]">
                  Applications, withdrawals, and availability changes appear here automatically.
                </p>
              </Card>
            ) : (
              history.map((item) => (
                <Card key={item.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-bold text-white truncate">{item.title}</p>
                    <p className="text-xs text-[#8f9a94] truncate">
                      {item.subtitle}
                      {item.area ? ` · ${item.area}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0 space-y-0.5">
                    <p className="text-[11px] font-semibold uppercase text-[#00e09e]">
                      {item.statusLabel}
                    </p>
                    <p className="text-[11px] text-[#7c8782] tabular-nums">
                      {formatRelativeTime(item.timestamp)}
                    </p>
                  </div>
                </Card>
              ))
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
