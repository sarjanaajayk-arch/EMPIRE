import {
  Activity,
  Bookmark,
  Clock,
  Phone,
  Shield,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { Timestamp } from 'firebase/firestore';
import { useMemo, useState } from 'react';
import {
  QuickHireDetailsModal,
  type DetailsSection,
} from '../components/QuickHireDetailsModal';
import { PREVIEW_MOCK_POST, PREVIEW_MOCK_WORKERS } from '../data/previewMockData';
import {
  addSavedWorker,
  deleteQuickHirePost,
  fetchPostApplicants,
  recordCallLog,
  removeSavedWorker,
  updateApplicantStatus,
} from '../services/ownerService';
import { extractUserErrorMessage } from '../lib/firebase';
import type {
  ActivityTab,
  ApplicantRecord,
  ApplicantStatus,
  AuditArchiveEntry,
  AvailableWorker,
  CallLogEntry,
  QuickHirePost,
  SavedWorker,
} from '../types/domain';
import {
  formatCompactDateRange,
  formatCompactShift,
  formatTimestamp,
} from '../utils/time';

type AuditFilter = 'all' | 'hired' | 'started' | 'ended' | 'deleted';

function classifyAuditAction(
  action: AuditArchiveEntry['action'],
): Exclude<AuditFilter, 'all'> | null {
  if (action === 'hired') return 'hired';
  if (action === 'created') return 'started';
  if (action === 'filled' || action === 'deactivated' || action === 'replaced') return 'ended';
  if (action === 'deleted') return 'deleted';
  return null;
}

const AUDIT_CATEGORY_META: Record<
  Exclude<AuditFilter, 'all'>,
  { label: string; badgeClass: string }
> = {
  hired: { label: 'Hired', badgeClass: 'text-[#00f2ad]' },
  started: { label: 'Started', badgeClass: 'text-sky-400' },
  ended: { label: 'Ended', badgeClass: 'text-amber-400' },
  deleted: { label: 'Deleted', badgeClass: 'text-red-400' },
};

interface CommandCenterViewProps {
  uid: string;
  activeTab: ActivityTab;
  onTabChange: (tab: ActivityTab) => void;
  posts: QuickHirePost[];
  availableWorkers?: AvailableWorker[];
  savedWorkers: SavedWorker[];
  callLogs: CallLogEntry[];
  auditEntries: AuditArchiveEntry[];
  onCreateQuickHire: () => void;
  onToast: (kind: 'success' | 'error', text: string) => void;
}

export function CommandCenterView({
  uid,
  activeTab,
  onTabChange,
  posts,
  availableWorkers = [],
  savedWorkers,
  callLogs,
  auditEntries,
  onCreateQuickHire,
  onToast,
}: CommandCenterViewProps) {
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [auditFilter, setAuditFilter] = useState<AuditFilter>('all');
  const [selectedPostForDetails, setSelectedPostForDetails] = useState<QuickHirePost | null>(null);
  const [detailsInitialSection, setDetailsInitialSection] = useState<DetailsSection>('details');
  const [applicants, setApplicants] = useState<ApplicantRecord[]>([]);
  const [loadingApplicants, setLoadingApplicants] = useState(false);

  // Explicit owner-requested preview mode (in-memory only, zero Firestore writes)
  const [previewMode, setPreviewMode] = useState(false);
  const [previewSavedWorkers, setPreviewSavedWorkers] = useState<SavedWorker[]>([]);
  const [previewCallLogs, setPreviewCallLogs] = useState<CallLogEntry[]>([]);

  const realLivePosts = useMemo(
    () => posts.filter((p) => p.status === 'active' || p.status === 'paused'),
    [posts],
  );
  const livePosts = useMemo(
    () => (previewMode ? [PREVIEW_MOCK_POST] : realLivePosts),
    [previewMode, realLivePosts],
  );
  const effectiveAvailableWorkers = useMemo(
    () => (previewMode ? PREVIEW_MOCK_WORKERS : availableWorkers),
    [previewMode, availableWorkers],
  );
  const effectiveSavedWorkers = useMemo<SavedWorker[]>(
    () => (previewMode ? previewSavedWorkers : savedWorkers),
    [previewMode, previewSavedWorkers, savedWorkers],
  );
  const effectiveCallLogs = useMemo<CallLogEntry[]>(
    () => (previewMode ? previewCallLogs : callLogs),
    [previewMode, previewCallLogs, callLogs],
  );
  const totalApplicants = useMemo(
    () => posts.reduce((sum, p) => sum + (p.applicantsCount || 0), 0),
    [posts],
  );
  const classifiedAuditEntries = useMemo(() => {
    return auditEntries
      .map((entry) => {
        const category = classifyAuditAction(entry.action);
        return category ? { entry, category } : null;
      })
      .filter(
        (item): item is { entry: AuditArchiveEntry; category: Exclude<AuditFilter, 'all'> } =>
          item !== null,
      );
  }, [auditEntries]);
  const auditCounts = useMemo(() => {
    const counts: Record<AuditFilter, number> = {
      all: classifiedAuditEntries.length,
      hired: 0,
      started: 0,
      ended: 0,
      deleted: 0,
    };
    for (const item of classifiedAuditEntries) {
      counts[item.category] += 1;
    }
    return counts;
  }, [classifiedAuditEntries]);
  const filteredAuditEntries = useMemo(
    () =>
      auditFilter === 'all'
        ? classifiedAuditEntries
        : classifiedAuditEntries.filter((item) => item.category === auditFilter),
    [classifiedAuditEntries, auditFilter],
  );

  async function openPostDetails(post: QuickHirePost, initialSection: DetailsSection = 'details') {
    setDetailsInitialSection(initialSection);
    setSelectedPostForDetails(post);
    if (previewMode || post.postId === PREVIEW_MOCK_POST.postId) {
      setApplicants([]);
      setLoadingApplicants(true);
      window.setTimeout(() => {
        setLoadingApplicants(false);
      }, 320);
      return;
    }
    setLoadingApplicants(true);
    try {
      const list = await fetchPostApplicants(uid, post.postId);
      setApplicants(list);
    } catch (err) {
      onToast('error', extractUserErrorMessage(err, 'Unable to load applicants.'));
    } finally {
      setLoadingApplicants(false);
    }
  }

  async function handleApplicantStatusChange(applicant: ApplicantRecord, status: ApplicantStatus) {
    if (!selectedPostForDetails) return;
    try {
      await updateApplicantStatus(
        uid,
        selectedPostForDetails.postId,
        applicant.applicantId,
        status,
        applicant.availabilityNote,
        { applicant, post: selectedPostForDetails },
      );
      setApplicants((prev) =>
        prev.map((a) => (a.applicantId === applicant.applicantId ? { ...a, status } : a)),
      );
      onToast('success', `Applicant marked as ${status}.`);
    } catch (err) {
      onToast('error', extractUserErrorMessage(err, 'Could not update status.'));
    }
  }

  async function autoRecordCall(params: {
    workerName: string;
    phone: string;
    postId?: string;
    note: string;
  }) {
    const cleanPhone = params.phone.trim() || 'Not provided';
    if (previewMode) {
      const entry: CallLogEntry = {
        callId: `preview_call_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: 'preview_owner',
        postId: params.postId || '',
        workerName: params.workerName,
        phone: cleanPhone,
        outcome: 'connected',
        notes: params.note,
        createdAt: Timestamp.now(),
      };
      setPreviewCallLogs((prev) => [entry, ...prev]);
      onToast('success', `Call saved to Calls for ${params.workerName} (preview).`);
      return;
    }

    try {
      const targetPost = params.postId
        ? posts.find((p) => p.postId === params.postId)
        : posts.find((p) => p.status === 'active');
      await recordCallLog({
        ownerId: uid,
        postId: targetPost?.postId || '',
        activePostStatus: targetPost?.status,
        workerName: params.workerName,
        phone: cleanPhone,
        outcome: 'connected',
        notes: params.note,
      });
      onToast('success', `Call saved to Calls for ${params.workerName}.`);
    } catch (err) {
      onToast('error', extractUserErrorMessage(err, 'Could not save call.'));
    }
  }

  return (
    <div className="space-y-6 pb-28">
      {/* Page Title */}
      <div className="flex items-center gap-3">
        <Activity className="h-6 w-6 text-[#00f2ad]" />
        <h1 className="text-2xl font-extrabold tracking-tight text-[#eef5f2] uppercase">
          Command Center
        </h1>
      </div>

      {/* 3-Tab Segmented Switcher */}
      <div className="grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-[#0d1210] p-1">
        <button
          type="button"
          onClick={() => onTabChange('activity')}
          className={`h-10 rounded-xl text-xs font-bold tracking-wider uppercase transition-colors ${
            activeTab === 'activity'
              ? 'bg-[#00f2ad] text-[#04140f]'
              : 'text-[#8fa49c] hover:text-[#eef5f2]'
          }`}
        >
          Activity
        </button>
        <button
          type="button"
          onClick={() => onTabChange('saved')}
          className={`h-10 rounded-xl font-mono text-xs font-bold tracking-wider uppercase tabular-nums transition-colors ${
            activeTab === 'saved'
              ? 'bg-[#00f2ad] text-[#04140f]'
              : 'text-[#8fa49c] hover:text-[#eef5f2]'
          }`}
        >
          Saved ({effectiveSavedWorkers.length})
        </button>
        <button
          type="button"
          onClick={() => onTabChange('calls')}
          className={`h-10 rounded-xl font-mono text-xs font-bold tracking-wider uppercase tabular-nums transition-colors ${
            activeTab === 'calls'
              ? 'bg-[#00f2ad] text-[#04140f]'
              : 'text-[#8fa49c] hover:text-[#eef5f2]'
          }`}
        >
          Calls ({effectiveCallLogs.length})
        </button>
      </div>

      {/* ACTIVITY TAB */}
      {activeTab === 'activity' && (
        <div className="space-y-6">
          {/* Quick Hire Hub Card */}
          <section className="rounded-2xl border border-white/10 bg-[#0d1210] p-5 sm:p-6">
            <div className="mb-5">
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-[#00f2ad]" />
                <h2 className="text-base font-extrabold tracking-wide text-[#eef5f2] uppercase">
                  Quick Hire
                </h2>
              </div>
              <p className="mt-1 text-xs text-[#8fa49c]">
                Create Quick Hire posts and manage applicants, saved profiles, and call outreach.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={onCreateQuickHire}
                className="flex h-16 items-center gap-3.5 rounded-xl border border-[#00f2ad]/35 bg-[#0a2119] px-4 text-left transition-colors hover:border-[#00f2ad] hover:bg-[#0e2d22]"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00f2ad] text-[#04140f]">
                  <Zap className="h-5 w-5" fill="currentColor" />
                </div>
                <span className="text-xs font-bold tracking-wider text-[#eef5f2] uppercase">
                  Create Quick Hire Post
                </span>
              </button>

              <button
                type="button"
                onClick={() => onTabChange('saved')}
                className="flex h-16 items-center gap-3.5 rounded-xl border border-white/10 bg-[#121815] px-4 text-left transition-colors hover:border-white/25 hover:bg-[#171f1c]"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 text-[#d1e0d9]">
                  <Bookmark className="h-4 w-4" />
                </div>
                <span className="text-xs font-bold tracking-wider text-[#eef5f2] uppercase">
                  Save Profile List
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const first = livePosts[0];
                  if (first) {
                    void openPostDetails(first, 'applicants');
                  } else {
                    onToast('error', 'Create a Quick Hire post first to track applicants.');
                  }
                }}
                className="flex h-16 items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121815] px-4 text-left transition-colors hover:border-white/25 hover:bg-[#171f1c]"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 text-[#d1e0d9]">
                    <Users className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold tracking-wider text-[#eef5f2] uppercase">
                      View Applicants
                    </div>
                    <div className="text-[11px] text-[#7f968d]">Quick Post</div>
                  </div>
                </div>
                <span className="font-mono text-[11px] font-semibold text-[#00f2ad] tabular-nums shrink-0">
                  {totalApplicants}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onTabChange('calls')}
                className="flex h-16 items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121815] px-4 text-left transition-colors hover:border-white/25 hover:bg-[#171f1c]"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 text-[#d1e0d9]">
                    <Phone className="h-4 w-4" />
                  </div>
                  <div className="truncate text-xs font-bold tracking-wider text-[#eef5f2] uppercase">
                    Recent Calls Made
                  </div>
                </div>
                <span className="font-mono text-[11px] font-semibold text-[#00f2ad] tabular-nums shrink-0">
                  {effectiveCallLogs.length}
                </span>
              </button>
            </div>

            {/* Secure Audit Archive Row */}
            <button
              type="button"
              onClick={() => setAuditModalOpen(true)}
              className="mt-3 flex w-full items-center justify-between gap-4 rounded-xl border border-[#00f2ad]/20 bg-[#091511] px-4 py-3.5 text-left transition-colors hover:border-[#00f2ad]/45"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00f2ad]/10 text-[#00f2ad]">
                  <Shield className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold tracking-wider text-[#eef5f2] uppercase">
                    Secure Audit Archive
                  </div>
                  <div className="truncate text-[11px] text-[#00d99b]">
                    Hired staff, start/end dates &amp; deleted posts ({classifiedAuditEntries.length})
                  </div>
                </div>
              </div>
              <span className="rounded-lg border border-[#00f2ad]/30 bg-[#0b231b] px-3 py-1.5 text-[11px] font-bold tracking-wider text-[#00f2ad] uppercase whitespace-nowrap shrink-0">
                Secure Trace
              </span>
            </button>
          </section>

          {/* Active Live Searches */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-semibold tracking-wider text-[#8fa49c] uppercase">
                  Active Live Searches
                </h2>
                {previewMode && (
                  <span className="rounded-md border border-amber-400/35 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-300 uppercase">
                    Mock Preview
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !previewMode;
                  setPreviewMode(next);
                  setSelectedPostForDetails(null);
                  setApplicants([]);
                  setPreviewSavedWorkers([]);
                  setPreviewCallLogs([]);
                  onToast(
                    'success',
                    next
                      ? 'Mock Preview ON — tap View Details to test all animations.'
                      : 'Returned to live Firestore data.',
                  );
                }}
                className={`h-8 rounded-lg border px-3 text-[11px] font-semibold transition-colors ${
                  previewMode
                    ? 'border-amber-400/45 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                    : 'border-[#00f2ad]/35 bg-[#0b231b] text-[#00f2ad] hover:bg-[#00f2ad] hover:text-[#04140f]'
                }`}
              >
                {previewMode ? 'Exit Preview' : 'Preview Mock Data'}
              </button>
            </div>
            {livePosts.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#0b100e] py-12 text-center">
                <Clock className="mb-2.5 h-6 w-6 text-[#51665e]" />
                <span className="text-xs font-semibold tracking-wider text-[#7f968d] uppercase">
                  No Active Searches
                </span>
              </div>
            ) : (
              <div className="space-y-3">
                {livePosts.map((post) => (
                  <div
                    key={post.postId}
                    className={`relative overflow-hidden rounded-2xl border p-5 transition-transform duration-200 ${
                      post.status === 'active'
                        ? 'live-card-glow-active'
                        : 'live-card-glow-paused'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            post.status === 'active'
                              ? 'border-[#00f2ad]/50 bg-[#0b2a20]/90 text-[#00f2ad] shadow-[0_0_12px_rgba(0,242,173,0.28)]'
                              : 'border-amber-400/45 bg-amber-400/15 text-amber-300'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              post.status === 'active'
                                ? 'bg-[#00f2ad] shadow-[0_0_8px_#00f2ad] animate-pulse'
                                : 'bg-amber-400'
                            }`}
                          />
                          {post.status === 'active' ? 'Active' : 'Paused'}
                        </span>
                        <span className="text-xs font-medium text-[#b5cec4]">Quick Hire</span>
                      </div>

                      <div className="font-mono text-xs text-[#8fa49c] tabular-nums">
                        {post.applicantsCount} applicants · {post.callsCount} calls
                      </div>
                    </div>

                    <h3 className="mt-3 text-base font-extrabold tracking-tight text-[#eef5f2] sm:text-lg">
                      {post.skills.join(', ')}
                    </h3>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg border border-white/10 bg-[#141a18] px-3 py-1 font-mono text-xs text-[#dce8e3] tabular-nums">
                          {formatCompactDateRange(post.startDate, post.endDate)}
                        </span>
                        <span className="rounded-lg border border-white/10 bg-[#141a18] px-3 py-1 font-mono text-xs text-[#dce8e3] tabular-nums">
                          {formatCompactShift(post.shiftStart, post.shiftEnd)}
                        </span>
                        {post.minExperienceYears > 0 && (
                          <span className="rounded-lg border border-white/10 bg-[#141a18] px-3 py-1 font-mono text-xs text-[#dce8e3] tabular-nums">
                            {post.minExperienceYears}+ yrs
                          </span>
                        )}
                        <span className="rounded-lg border border-white/10 bg-[#141a18] px-3 py-1 font-mono text-xs text-[#dce8e3] tabular-nums">
                          {post.radiusKm} km
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => void openPostDetails(post, 'details')}
                        className="h-10 rounded-xl bg-[#00f2ad] px-5 text-xs font-bold text-[#04140f] transition-colors hover:bg-[#00d99b] whitespace-nowrap shrink-0"
                      >
                        View Details
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SAVED TAB */}
      {activeTab === 'saved' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#eef5f2]">Saved Professionals</h2>
            {previewMode && (
              <span className="rounded-md border border-amber-400/35 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-300 uppercase">
                Mock Preview
              </span>
            )}
          </div>

          {effectiveSavedWorkers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-[#0b100e] py-12 text-center text-xs text-[#7f968d]">
              Profiles you save from Home or Quick Hire posts will appear here automatically.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {effectiveSavedWorkers.map((worker) => {
                const dialPhone = worker.phone.replace(/[^0-9+]/g, '');
                return (
                  <div key={worker.savedId} className="rounded-2xl border border-white/10 bg-[#0e1311] p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-bold tracking-tight text-[#f3dfc1]">
                          {worker.workerName}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#8fa49c]">
                          {worker.primarySkills.join(', ') || 'Salon Professional'}
                          {worker.experienceYears > 0 ? ` · ${worker.experienceYears}y exp` : ''}
                          {worker.distanceKm > 0 ? ` · ${worker.distanceKm} km` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          if (previewMode) {
                            setPreviewSavedWorkers((prev) =>
                              prev.filter((s) => s.savedId !== worker.savedId),
                            );
                            onToast('success', 'Removed from saved list.');
                            return;
                          }
                          try {
                            await removeSavedWorker(uid, worker.savedId);
                            onToast('success', 'Removed from saved list.');
                          } catch (err) {
                            onToast('error', extractUserErrorMessage(err));
                          }
                        }}
                        aria-label={`Delete ${worker.workerName}`}
                        className="rounded-lg p-1.5 text-[#7f968d] hover:bg-red-500/10 hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {worker.notes && <p className="mt-2 text-xs text-[#9ab0a7]">{worker.notes}</p>}
                    <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3">
                      <span className="font-mono text-xs text-[#b8cbc3] tabular-nums">
                        {worker.phone || 'No phone saved'}
                      </span>
                      {dialPhone ? (
                        <a
                          href={`tel:${dialPhone}`}
                          onClick={() =>
                            void autoRecordCall({
                              workerName: worker.workerName,
                              phone: worker.phone,
                              note: 'Called from Saved Professionals',
                            })
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0d201a] px-3 text-xs font-semibold text-[#00f2ad] transition-colors hover:bg-[#00f2ad] hover:text-[#04140f]"
                        >
                          <Phone className="h-3 w-3" />
                          Call
                        </a>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CALLS TAB */}
      {activeTab === 'calls' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#eef5f2]">Recent Outreach Calls</h2>
            {previewMode && (
              <span className="rounded-md border border-amber-400/35 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-300 uppercase">
                Mock Preview
              </span>
            )}
          </div>

          {effectiveCallLogs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-[#0b100e] py-12 text-center text-xs text-[#7f968d]">
              Calls you place to professionals will appear here automatically.
            </div>
          ) : (
            <ul className="divide-y divide-white/5 rounded-2xl border border-white/10 bg-[#0e1311]">
              {effectiveCallLogs.map((log) => (
                <li key={log.callId} className="flex flex-wrap items-start justify-between gap-3 p-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-bold tracking-tight text-[#f3dfc1]">
                        {log.workerName}
                      </span>
                      <span className="text-xs text-[#6f857c]">·</span>
                      <span className="font-mono text-xs text-[#9ab0a7] tabular-nums">{log.phone}</span>
                    </div>
                    <p className="mt-1 text-xs text-[#8fa49c]">
                      Outcome: <span className="font-semibold text-[#00f2ad] uppercase">{log.outcome.replace('_', ' ')}</span>
                      {log.notes ? ` · ${log.notes}` : ''}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-[#7f968d] tabular-nums">
                    {formatTimestamp(log.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* VIEW DETAILS MODAL */}
      {selectedPostForDetails && (
        <QuickHireDetailsModal
          post={
            livePosts.find((p) => p.postId === selectedPostForDetails.postId) ??
            selectedPostForDetails
          }
          previewMode={previewMode}
          initialSection={detailsInitialSection}
          applicants={applicants}
          availableWorkers={effectiveAvailableWorkers}
          savedWorkers={effectiveSavedWorkers}
          loadingApplicants={loadingApplicants}
          onClose={() => setSelectedPostForDetails(null)}
          onApplicantStatusChange={handleApplicantStatusChange}
          onSaveWorkerProfile={async (payload) => {
            if (previewMode) {
              const normName = payload.workerName.trim().toLowerCase();
              const normPhone = payload.phone.replace(/[^0-9]/g, '');
              setPreviewSavedWorkers((prev) => {
                const exists = prev.some((s) => {
                  const sPhone = s.phone.replace(/[^0-9]/g, '');
                  if (normPhone && sPhone && sPhone === normPhone) return true;
                  return s.workerName.trim().toLowerCase() === normName;
                });
                if (exists) return prev;
                return [
                  {
                    savedId: `preview_saved_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    ownerId: 'preview_owner',
                    workerName: payload.workerName,
                    primarySkills: payload.primarySkills,
                    experienceYears: payload.experienceYears,
                    distanceKm: payload.distanceKm,
                    phone: payload.phone,
                    notes: payload.notes,
                    createdAt: Timestamp.now(),
                  },
                  ...prev,
                ];
              });
              onToast('success', `${payload.workerName} saved to Saved (preview).`);
              return;
            }
            try {
              await addSavedWorker({
                ownerId: uid,
                ...payload,
              });
              onToast('success', `${payload.workerName} saved to your roster.`);
            } catch (err) {
              onToast('error', extractUserErrorMessage(err, 'Could not save worker.'));
            }
          }}
          onRemoveSavedWorker={async (savedId) => {
            if (previewMode) {
              setPreviewSavedWorkers((prev) => prev.filter((s) => s.savedId !== savedId));
              onToast('success', 'Removed from saved list.');
              return;
            }
            try {
              await removeSavedWorker(uid, savedId);
              onToast('success', 'Removed from saved list.');
            } catch (err) {
              onToast('error', extractUserErrorMessage(err));
            }
          }}
          onLogCall={(prefill) => {
            if (!prefill?.workerName) return;
            void autoRecordCall({
              workerName: prefill.workerName,
              phone: prefill.phone || 'Not provided',
              postId: selectedPostForDetails.postId,
              note: 'Called from Quick Hire post details',
            });
          }}
          onDeletePost={async (post) => {
            if (previewMode) {
              onToast('success', 'Delete disabled in mock preview mode.');
              return;
            }
            try {
              await deleteQuickHirePost(uid, post);
              onToast('success', 'Post deleted — search stopped and logged in Audit Archive.');
            } catch (err) {
              onToast('error', extractUserErrorMessage(err));
            }
          }}
        />
      )}

      {/* SECURE AUDIT ARCHIVE MODAL */}
      {auditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#00f2ad]/25 bg-[#0d1210] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-2.5">
                <Shield className="h-5 w-5 text-[#00f2ad]" />
                <div>
                  <h3 className="text-base font-bold text-[#eef5f2] uppercase">Secure Audit Archive</h3>
                  <p className="text-xs text-[#8fa49c]">
                    Permanent record of hired professionals, application start/end dates, and deleted posts.
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setAuditModalOpen(false)} className="rounded-lg p-1.5 text-[#8fa49c] hover:bg-white/10">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Compact Filter Bar */}
            <div className="mt-4 flex flex-wrap gap-1.5 rounded-xl border border-white/10 bg-[#090d0b] p-1">
              {(
                [
                  ['all', 'All'],
                  ['hired', 'Hired'],
                  ['started', 'Started'],
                  ['ended', 'Ended'],
                  ['deleted', 'Deleted'],
                ] as const
              ).map(([key, label]) => {
                const active = auditFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAuditFilter(key)}
                    className={`flex-1 min-w-[64px] rounded-lg px-2.5 py-1.5 text-[11px] font-bold tracking-wide uppercase transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#00f2ad] text-[#04140f]'
                        : 'text-[#8fa49c] hover:bg-white/5 hover:text-[#eef5f2]'
                    }`}
                  >
                    {label} <span className="font-mono tabular-nums">({auditCounts[key]})</span>
                  </button>
                );
              })}
            </div>

            {filteredAuditEntries.length === 0 ? (
              <p className="py-10 text-center text-xs text-[#7f968d]">
                {auditFilter === 'all'
                  ? 'No hired, started, ended, or deleted records yet.'
                  : `No ${auditFilter} records found.`}
              </p>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {filteredAuditEntries.map(({ entry: item, category }) => {
                  const meta = AUDIT_CATEGORY_META[category];
                  return (
                    <li key={item.archiveId} className="rounded-xl border border-white/10 bg-[#090d0b] p-3.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-bold uppercase ${meta.badgeClass}`}>{meta.label}</span>
                        <span className="font-mono text-[11px] text-[#7f968d] tabular-nums">
                          {formatTimestamp(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 text-[#dce8e3]">{item.summary}</p>
                      <p className="mt-1 font-mono text-[10px] text-[#6f857c]">
                        Skills: {item.snapshotSkills.join(', ') || 'None'} · {item.snapshotRadiusKm} km · {item.snapshotDates}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
