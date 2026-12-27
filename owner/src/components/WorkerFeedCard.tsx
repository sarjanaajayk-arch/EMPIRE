import {
  Award,
  Bookmark,
  BookmarkCheck,
  Eye,
  Loader2,
  MapPin,
  Navigation,
  ShieldCheck,
} from 'lucide-react';
import type { AvailableWorker } from '../types/domain';
import { formatCompactShift } from '../utils/time';

interface WorkerFeedCardProps {
  worker: AvailableWorker;
  isSaved: boolean;
  isSaving: boolean;
  onView: (worker: AvailableWorker) => void;
  onToggleSave: (worker: AvailableWorker) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function WorkerFeedCard({
  worker,
  isSaved,
  isSaving,
  onView,
  onToggleSave,
}: WorkerFeedCardProps) {
  const visibleSkills = worker.skills.slice(0, 4);
  const extraSkillsCount = Math.max(0, worker.skills.length - visibleSkills.length);
  const certCount =
    typeof worker.certificateCount === 'number'
      ? worker.certificateCount
      : worker.certificates?.length ?? 0;

  const shiftLabel =
    worker.preferredHoursStart && worker.preferredHoursEnd
      ? formatCompactShift(worker.preferredHoursStart, worker.preferredHoursEnd)
      : 'Flexible';

  const locationSummary =
    worker.currentWorkingArea ||
    (worker.preferredAreas.length > 0
      ? worker.preferredAreas.join(', ')
      : `Within ${worker.distanceKm} km`);

  const zonesLabel =
    worker.preferredAreas.length > 0
      ? worker.preferredAreas.join(', ')
      : `Open within ${worker.workingRadiusKm ?? worker.distanceKm} km`;

  return (
    <article className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-[radial-gradient(ellipse_75%_65%_at_8%_0%,rgba(0,242,173,0.09),transparent_60%),linear-gradient(180deg,#0f1714_0%,#0b100e_100%)] p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#00f2ad]/45 hover:shadow-[0_14px_38px_-14px_rgba(0,242,173,0.28)]">
      {/* Top subtle specular rim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#00f2ad]/35 to-transparent opacity-60 transition-opacity duration-200 group-hover:opacity-100"
      />

      <div>
        {/* Identity Header */}
        <div className="flex items-start gap-3.5">
          <div className="relative shrink-0">
            <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl border border-[#00f2ad]/35 bg-gradient-to-br from-[#123026] to-[#08120f] font-display text-lg font-bold text-[#f3dfc1] shadow-[0_0_20px_-8px_rgba(0,242,173,0.5)]">
              {worker.photoUrl ? (
                <img
                  src={worker.photoUrl}
                  alt={worker.fullName}
                  className="h-full w-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                getInitials(worker.fullName)
              )}
            </div>
            <span
              title="Available for work"
              className="absolute -right-0.5 -bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-[#0c1310] bg-[#00f2ad] shadow-[0_0_10px_rgba(0,242,173,0.85)]"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#042117]" />
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <h3 className="font-display truncate text-[17px] font-bold tracking-tight text-[#f3dfc1]">
                  {worker.fullName}
                </h3>
                {worker.verified && (
                  <ShieldCheck
                    className="h-4 w-4 shrink-0 text-[#00f2ad]"
                    aria-label="Verified Style Expert"
                  />
                )}
              </div>

              <button
                type="button"
                disabled={isSaving}
                onClick={() => onToggleSave(worker)}
                aria-label={isSaved ? `Remove ${worker.fullName} from saved` : `Save ${worker.fullName}`}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors disabled:opacity-60 ${
                  isSaved
                    ? 'border-[#00f2ad]/50 bg-[#0d291f] text-[#00f2ad]'
                    : 'border-white/10 bg-white/[0.03] text-[#9ab0a7] hover:border-[#00f2ad]/40 hover:text-[#00f2ad]'
                }`}
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isSaved ? (
                  <BookmarkCheck className="h-4 w-4" />
                ) : (
                  <Bookmark className="h-4 w-4" />
                )}
              </button>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
              <span className="font-semibold tracking-wider text-[#00f2ad] uppercase">
                Available Now
              </span>
              <span className="text-[#496157]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono font-semibold text-[#dce8e3] tabular-nums">
                {worker.distanceKm} km away
              </span>
            </div>

            <p className="mt-1 truncate text-xs text-[#8fa49c]">{locationSummary}</p>
          </div>
        </div>

        {/* Key Worker Metrics Strip (mirrors Worker Profile inputs) */}
        <div className="mt-4 grid grid-cols-3 divide-x divide-white/10 rounded-xl border border-white/10 bg-[#080d0b]/85 py-2.5">
          <div className="px-3">
            <div className="text-[10px] font-semibold tracking-wider text-[#6f857c] uppercase">
              Experience
            </div>
            <div className="mt-0.5 font-mono text-xs font-bold text-[#eef5f2] tabular-nums">
              {worker.experienceYears > 0 ? `${worker.experienceYears} yrs` : 'Fresher'}
            </div>
          </div>
          <div className="px-3">
            <div className="text-[10px] font-semibold tracking-wider text-[#6f857c] uppercase">
              Age
            </div>
            <div className="mt-0.5 font-mono text-xs font-bold text-[#eef5f2] tabular-nums">
              {typeof worker.age === 'number' && worker.age > 0 ? `${worker.age} yrs` : '—'}
            </div>
          </div>
          <div className="px-3">
            <div className="text-[10px] font-semibold tracking-wider text-[#6f857c] uppercase">
              Hours
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] font-bold text-[#00f2ad] tabular-nums">
              {shiftLabel}
            </div>
          </div>
        </div>

        {/* Active Skills */}
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between text-[10px] font-semibold tracking-wider text-[#7f968d] uppercase">
            <span>Skills ({worker.skills.length})</span>
            {certCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[#f3dfc1]">
                <Award className="h-3 w-3 text-[#f3dfc1]" />
                {certCount} {certCount === 1 ? 'Cert' : 'Certs'}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {visibleSkills.length > 0 ? (
              visibleSkills.map((skill) => (
                <span
                  key={skill}
                  className="rounded-lg border border-[#00f2ad]/22 bg-[#0a2018] px-2.5 py-1 text-[11px] font-semibold text-[#c9f7e7]"
                >
                  {skill}
                </span>
              ))
            ) : (
              <span className="text-xs text-[#7f968d]">Salon Professional</span>
            )}
            {extraSkillsCount > 0 && (
              <span className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#9ab0a7] tabular-nums">
                +{extraSkillsCount} more
              </span>
            )}
          </div>
        </div>

        {/* Work Zones & Radius */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8fa49c]">
          <div className="flex min-w-0 items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#00f2ad]" />
            <span className="truncate">{zonesLabel}</span>
          </div>
          {typeof worker.workingRadiusKm === 'number' && worker.workingRadiusKm > 0 && (
            <span className="shrink-0 inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#b8cbc3] tabular-nums">
              <Navigation className="h-2.5 w-2.5 text-[#00f2ad]" />
              {worker.workingRadiusKm} km radius
            </span>
          )}
        </div>

        {/* Availability Note */}
        {worker.activeAvailabilitySummary && (
          <p className="mt-3 line-clamp-2 rounded-lg border-l-2 border-[#00f2ad]/65 bg-[#081511] px-3 py-2 text-xs leading-relaxed text-[#a8c7bc]">
            {worker.activeAvailabilitySummary}
          </p>
        )}
      </div>

      {/* Action Footer */}
      <div className="mt-4 flex items-center gap-2.5 border-t border-white/10 pt-3.5">
        <button
          type="button"
          onClick={() => onView(worker)}
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-[#00f2ad]/45 bg-[#0d261d] text-xs font-bold tracking-wide text-[#00f2ad] uppercase transition-colors hover:bg-[#00f2ad] hover:text-[#04140f]"
        >
          <Eye className="h-4 w-4" />
          View Full Profile
        </button>
        <button
          type="button"
          disabled={isSaving}
          onClick={() => onToggleSave(worker)}
          className={`flex h-11 items-center justify-center gap-1.5 rounded-xl border px-4 text-xs font-bold tracking-wide uppercase transition-colors disabled:opacity-60 ${
            isSaved
              ? 'border-[#00f2ad]/45 bg-[#0b231b] text-[#00f2ad]'
              : 'border-white/12 bg-[#141b18] text-[#d3e2dc] hover:border-[#00f2ad]/40 hover:text-[#00f2ad]'
          }`}
        >
          {isSaving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isSaved ? (
            <BookmarkCheck className="h-4 w-4" />
          ) : (
            <Bookmark className="h-4 w-4" />
          )}
          {isSaved ? 'Saved' : 'Save'}
        </button>
      </div>
    </article>
  );
}
