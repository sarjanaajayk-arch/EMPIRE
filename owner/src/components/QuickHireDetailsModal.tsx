import {
  ArrowLeft,
  Heart,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  ApplicantRecord,
  ApplicantStatus,
  AvailableWorker,
  QuickHirePost,
  SavedWorker,
} from '../types/domain';
import { formatCompactDateRange, formatCompactShift } from '../utils/time';
import { RevealContactButton } from './RevealContactButton';
import { TypewriterName } from './TypewriterName';

export type DetailsSection = 'details' | 'applicants' | 'actions';

interface UnifiedWorkerItem {
  key: string;
  source: 'applicant' | 'available';
  name: string;
  photoUrl: string;
  skills: string[];
  preferredArea: string;
  experienceYears: number;
  distanceKm: number;
  phone: string;
  applicant?: ApplicantRecord;
  availableWorker?: AvailableWorker;
}

interface QuickHireDetailsModalProps {
  post: QuickHirePost;
  previewMode?: boolean;
  initialSection?: DetailsSection;
  applicants: ApplicantRecord[];
  availableWorkers: AvailableWorker[];
  savedWorkers: SavedWorker[];
  loadingApplicants: boolean;
  onClose: () => void;
  onApplicantStatusChange: (applicant: ApplicantRecord, status: ApplicantStatus) => Promise<void>;
  onSaveWorkerProfile: (worker: {
    workerName: string;
    primarySkills: string[];
    experienceYears: number;
    distanceKm: number;
    phone: string;
    notes: string;
  }) => Promise<void>;
  onRemoveSavedWorker: (savedId: string) => Promise<void>;
  onLogCall: (prefill?: { workerName?: string; phone?: string }) => void;
  onDeletePost: (post: QuickHirePost) => Promise<void>;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'W';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function findMatchingSavedWorker(
  savedWorkers: SavedWorker[],
  item: UnifiedWorkerItem,
): SavedWorker | undefined {
  const normName = item.name.trim().toLowerCase();
  const normPhone = item.phone.replace(/[^0-9]/g, '');
  return savedWorkers.find((s) => {
    const sPhone = s.phone.replace(/[^0-9]/g, '');
    if (normPhone && sPhone && sPhone === normPhone) return true;
    return s.workerName.trim().toLowerCase() === normName;
  });
}

export function QuickHireDetailsModal({
  post,
  previewMode = false,
  applicants,
  availableWorkers,
  savedWorkers,
  loadingApplicants,
  onClose,
  onApplicantStatusChange,
  onSaveWorkerProfile,
  onRemoveSavedWorker,
  onLogCall,
  onDeletePost,
}: QuickHireDetailsModalProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  // Persist revealed contact state across list <-> profile navigation
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const unifiedWorkers = useMemo<UnifiedWorkerItem[]>(() => {
    const list: UnifiedWorkerItem[] = [];
    const seen = new Set<string>();

    for (const app of applicants) {
      const dedupeKey = app.phone.replace(/[^0-9]/g, '') || app.workerName.trim().toLowerCase();
      seen.add(dedupeKey);
      list.push({
        key: `app_${app.applicantId}`,
        source: 'applicant',
        name: app.workerName,
        photoUrl: '',
        skills: app.skills,
        preferredArea: app.availabilityNote || `${app.distanceKm} km from salon`,
        experienceYears: app.experienceYears,
        distanceKm: app.distanceKm,
        phone: app.phone,
        applicant: app,
      });
    }

    for (const worker of availableWorkers) {
      const dedupeKey = worker.phone.replace(/[^0-9]/g, '') || worker.fullName.trim().toLowerCase();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      list.push({
        key: `avail_${worker.workerId}`,
        source: 'available',
        name: worker.fullName,
        photoUrl: worker.photoUrl || '',
        skills: worker.skills,
        preferredArea:
          worker.preferredAreas.length > 0
            ? worker.preferredAreas.join(', ')
            : `${worker.distanceKm} km away`,
        experienceYears: worker.experienceYears,
        distanceKm: worker.distanceKm,
        phone: worker.phone,
        availableWorker: worker,
      });
    }

    return list;
  }, [applicants, availableWorkers]);

  const selectedItem = selectedKey
    ? unifiedWorkers.find((w) => w.key === selectedKey) ?? null
    : null;

  function openWorkerProfile(item: UnifiedWorkerItem) {
    setSelectedKey(item.key);
  }

  function markRevealed(key: string) {
    setRevealedKeys((prev) => ({ ...prev, [key]: true }));
  }

  async function handleToggleSave(item: UnifiedWorkerItem) {
    const existing = findMatchingSavedWorker(savedWorkers, item);
    setSavingKey(item.key);
    try {
      if (existing) {
        await onRemoveSavedWorker(existing.savedId);
      } else {
        await onSaveWorkerProfile({
          workerName: item.name,
          primarySkills: item.skills,
          experienceYears: item.experienceYears,
          distanceKm: item.distanceKm,
          phone: item.phone,
          notes: item.preferredArea ? `Prefers work in ${item.preferredArea}` : '',
        });
      }
    } finally {
      setSavingKey(null);
    }
  }

  const compactDates = formatCompactDateRange(post.startDate, post.endDate);
  const compactShift = formatCompactShift(post.shiftStart, post.shiftEnd);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Hire post details"
    >
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/10 bg-[#0b0f0d] p-5 shadow-2xl sm:p-7">
        {/* Top Navigation Row */}
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {selectedItem ? (
              <button
                type="button"
                onClick={() => setSelectedKey(null)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9ab0a7] transition-colors hover:text-[#eef5f2]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                All workers
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9ab0a7] transition-colors hover:text-[#eef5f2]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            )}
            {previewMode && (
              <span className="rounded-md border border-amber-400/35 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-300 uppercase">
                Mock Preview
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="rounded-lg p-1.5 text-[#7f968d] transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* CENTERED WORKER PROFILE VIEW */}
        {selectedItem && (() => {
          const savedMatch = findMatchingSavedWorker(savedWorkers, selectedItem);
          const isSaved = Boolean(savedMatch);
          const isRevealed = Boolean(revealedKeys[selectedItem.key]);

          return (
            <div className="animate-reveal-pop rounded-2xl border border-white/10 bg-[#0e1311] px-6 py-10 text-center sm:px-10 sm:py-12">
              {/* Large Circular Avatar */}
              <div className="mx-auto flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-[#00f2ad]/45 bg-[#0b261d] text-2xl font-bold text-[#00f2ad]">
                {selectedItem.photoUrl ? (
                  <img
                    src={selectedItem.photoUrl}
                    alt={selectedItem.name}
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  getInitials(selectedItem.name)
                )}
              </div>

              <h3 className="mt-5 text-2xl font-bold tracking-tight sm:text-[26px]">
                <TypewriterName text={selectedItem.name} speedMs={48} />
              </h3>

              <p className="mt-1.5 text-sm text-[#8fa49c]">
                {selectedItem.experienceYears > 0 ? (
                  <>
                    {selectedItem.experienceYears} yrs experience · Prefers work in{' '}
                    {selectedItem.preferredArea}
                  </>
                ) : (
                  <>Prefers work in {selectedItem.preferredArea}</>
                )}
              </p>

              {/* Skill Chips */}
              {selectedItem.skills.length > 0 && (
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {selectedItem.skills.map((skill) => (
                    <span
                      key={skill}
                      className="rounded-lg border border-white/10 bg-[#141a18] px-3 py-1 text-xs font-medium text-[#dce8e3]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              )}

              {/* Action Row: Save + Reveal Contact (Scissors Snip -> Call / SMS) */}
              <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  disabled={savingKey === selectedItem.key}
                  onClick={() => void handleToggleSave(selectedItem)}
                  className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-4 text-xs font-semibold transition-colors disabled:opacity-60 ${
                    isSaved
                      ? 'border-[#00f2ad]/45 bg-[#0b261d] text-[#00f2ad]'
                      : 'border-white/15 bg-[#141a18] text-[#eef5f2] hover:border-white/30'
                  }`}
                >
                  {savingKey === selectedItem.key ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Heart
                      className="h-3.5 w-3.5"
                      fill={isSaved ? 'currentColor' : 'none'}
                    />
                  )}
                  {isSaved ? 'Saved' : 'Save'}
                </button>

                <RevealContactButton
                  phone={selectedItem.phone}
                  revealed={isRevealed}
                  variant="solid"
                  onReveal={() => markRevealed(selectedItem.key)}
                  onCallClick={() =>
                    onLogCall({
                      workerName: selectedItem.name,
                      phone: selectedItem.phone,
                    })
                  }
                />
              </div>

              {/* Subtle Applicant Status control when viewing a post applicant */}
              {selectedItem.applicant && (
                <div className="mx-auto mt-7 flex max-w-xs items-center justify-center gap-2.5 border-t border-white/10 pt-5 text-xs">
                  <span className="text-[#7f968d]">Status:</span>
                  <select
                    value={selectedItem.applicant.status}
                    aria-label="Update applicant status"
                    onChange={(e) =>
                      void onApplicantStatusChange(
                        selectedItem.applicant!,
                        e.target.value as ApplicantStatus,
                      )
                    }
                    className="h-8 rounded-lg border border-white/15 bg-[#141a18] px-2.5 text-xs font-semibold text-[#00f2ad] uppercase focus:border-[#00f2ad] focus:outline-none"
                  >
                    <option value="new">New</option>
                    <option value="shortlisted">Shortlisted</option>
                    <option value="called">Called</option>
                    <option value="hired">Hired</option>
                    <option value="declined">Declined</option>
                  </select>
                </div>
              )}
            </div>
          );
        })()}

        {/* LIST VIEW: Post Summary Card + Workers Nearby */}
        {!selectedItem && (
          <div className="space-y-6">
            {/* Post Summary Card */}
            <section className="rounded-2xl border border-white/10 bg-[#0e1311] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      post.status === 'active'
                        ? 'border-[#00f2ad]/35 bg-[#0b261d] text-[#00f2ad]'
                        : 'border-amber-400/35 bg-amber-400/10 text-amber-300'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        post.status === 'active' ? 'bg-[#00f2ad]' : 'bg-amber-400'
                      }`}
                    />
                    {post.status === 'active' ? 'Active' : post.status === 'paused' ? 'Paused' : post.status}
                  </span>
                  <span className="text-xs font-medium text-[#8fa49c]">Quick Hire</span>
                </div>
                <span className="font-mono text-xs text-[#8fa49c] tabular-nums">
                  {post.applicantsCount} applicants · {post.callsCount} calls
                </span>
              </div>

              <h3 className="mt-3 text-lg font-extrabold tracking-tight text-[#eef5f2] sm:text-xl">
                {post.skills.join(', ')}
              </h3>

              {/* Compact Metadata Chips */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg border border-white/10 bg-[#141a18] px-3 py-1 font-mono text-xs text-[#dce8e3] tabular-nums">
                    {compactDates}
                  </span>
                  <span className="rounded-lg border border-white/10 bg-[#141a18] px-3 py-1 font-mono text-xs text-[#dce8e3] tabular-nums">
                    {compactShift}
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

                {/* Keep only Delete Post button (automatically stops searching) */}
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={async () => {
                    setActionBusy(true);
                    try {
                      await onDeletePost(post);
                      onClose();
                    } finally {
                      setActionBusy(false);
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-500/30 bg-[#180d0d] px-3.5 text-xs font-semibold text-red-400 transition-colors hover:border-red-500/60 hover:bg-red-500/15 disabled:opacity-50 whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Post
                </button>
              </div>
            </section>

            {/* Workers Nearby Section */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-[#eef5f2]">Workers nearby</h4>
              </div>

              {loadingApplicants ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-5 w-5 animate-spin text-[#00f2ad]" />
                </div>
              ) : unifiedWorkers.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 bg-[#0e1311] py-12 text-center text-xs text-[#7f968d]">
                  No nearby workers or applicants yet.
                </div>
              ) : (
                <ul className="space-y-3">
                  {unifiedWorkers.map((item, idx) => (
                    <li key={item.key}>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => openWorkerProfile(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openWorkerProfile(item);
                          }
                        }}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#0e1311] px-4 py-4 transition-colors hover:border-[#00f2ad]/35 hover:bg-[#111815] cursor-pointer sm:px-5"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3.5">
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#00f2ad]/25 bg-[#0b261d] text-sm font-bold text-[#00f2ad]">
                            {item.photoUrl ? (
                              <img
                                src={item.photoUrl}
                                alt={item.name}
                                className="h-full w-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              getInitials(item.name)
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-base font-bold sm:text-[17px]">
                              <TypewriterName
                                text={item.name}
                                delayMs={idx * 140}
                                speedMs={58}
                              />
                            </div>
                            <div className="mt-0.5 truncate text-xs text-[#8fa49c]">
                              Prefers work in {item.preferredArea}
                            </div>
                            {item.skills.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {item.skills.slice(0, 4).map((skill) => (
                                  <span
                                    key={skill}
                                    className="rounded-md border border-white/10 bg-[#141a18] px-2 py-0.5 text-[11px] font-medium text-[#dce8e3]"
                                  >
                                    {skill}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        <RevealContactButton
                          phone={item.phone}
                          revealed={Boolean(revealedKeys[item.key])}
                          variant="outline"
                          onReveal={() => markRevealed(item.key)}
                          onCallClick={() =>
                            onLogCall({
                              workerName: item.name,
                              phone: item.phone,
                            })
                          }
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
