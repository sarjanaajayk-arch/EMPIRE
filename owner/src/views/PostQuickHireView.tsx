import {
  ArrowLeft,
  Award,
  Calendar,
  Clock,
  Loader2,
  Plus,
  Search,
  Zap,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { TimePickerGroup } from '../components/TimePickerGroup';
import {
  PREDEFINED_QUICK_HIRE_SKILLS,
  VALIDATION_LIMITS,
} from '../shared/validation';
import type { OwnerSettings, QuickHireDraft, TimePeriod } from '../types/domain';
import {
  format12HourTo24,
  formatIsoToday,
  parse24To12Parts,
} from '../utils/time';

interface PostQuickHireViewProps {
  settings: OwnerSettings | null;
  submitting: boolean;
  hasActivePost?: boolean;
  onBackHome: () => void;
  onOpenInstantConfirm: () => void;
  onSubmitDraft: (draft: QuickHireDraft) => Promise<void>;
}

export function PostQuickHireView({
  settings,
  submitting,
  hasActivePost = false,
  onBackHome,
  onOpenInstantConfirm,
  onSubmitDraft,
}: PostQuickHireViewProps) {
  const initialStart = parse24To12Parts(settings?.defaultShiftStart || '09:00');
  const initialEnd = parse24To12Parts(settings?.defaultShiftEnd || '21:00');

  const [skills, setSkills] = useState<string[]>(
    settings?.defaultSkills?.length
      ? [...settings.defaultSkills]
      : ['Hair Cutting', 'Beard Styling', 'Hair Color'],
  );
  const [customSkillInput, setCustomSkillInput] = useState('');
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [radiusKm, setRadiusKm] = useState(settings?.defaultRadiusKm ?? 5);

  // Experience is optional
  const [minExp, setMinExp] = useState('');
  const [maxExp, setMaxExp] = useState('');

  // Indian 12-hour IST shift pickers
  const [startHour, setStartHour] = useState(initialStart.hour);
  const [startMinute, setStartMinute] = useState(initialStart.minute);
  const [startPeriod, setStartPeriod] = useState<TimePeriod>(initialStart.period);
  const [endHour, setEndHour] = useState(initialEnd.hour);
  const [endMinute, setEndMinute] = useState(initialEnd.minute);
  const [endPeriod, setEndPeriod] = useState<TimePeriod>(initialEnd.period);

  const [minAge, setMinAge] = useState('');
  const [maxAge, setMaxAge] = useState('');
  const [startDate, setStartDate] = useState(formatIsoToday(0));
  const [endDate, setEndDate] = useState(formatIsoToday(1));
  const [formError, setFormError] = useState<string | null>(null);

  function toggleSkill(skill: string) {
    setSkills((prev) => {
      if (prev.includes(skill)) {
        return prev.length > 1 ? prev.filter((s) => s !== skill) : prev;
      }
      if (prev.length >= VALIDATION_LIMITS.MAX_POST_SKILLS) return prev;
      return [...prev, skill];
    });
  }

  function handleAddCustomSkill() {
    const cleaned = customSkillInput.trim().slice(0, 40);
    if (!cleaned) return;
    if (!skills.includes(cleaned) && skills.length < VALIDATION_LIMITS.MAX_POST_SKILLS) {
      setSkills((prev) => [...prev, cleaned]);
    }
    setCustomSkillInput('');
    setShowCustomInput(false);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    if (skills.length === 0) {
      setFormError('Select at least one required skill.');
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setFormError('End date cannot be earlier than start date.');
      return;
    }

    const parsedMinExp = minExp.trim() === '' ? 0 : Math.max(0, Math.min(40, Number(minExp) || 0));
    const parsedMaxExp = maxExp.trim() === '' ? undefined : Math.max(parsedMinExp, Math.min(40, Number(maxExp) || parsedMinExp));
    const parsedMinAge = minAge.trim() === '' ? undefined : Math.max(18, Math.min(70, Number(minAge) || 18));
    const parsedMaxAge = maxAge.trim() === '' ? undefined : Math.max(parsedMinAge ?? 18, Math.min(70, Number(maxAge) || 70));

    try {
      await onSubmitDraft({
        workerCount: 1,
        skills,
        radiusKm,
        minExperienceYears: parsedMinExp,
        maxExperienceYears: parsedMaxExp,
        shiftStart: format12HourTo24(startHour, startMinute, startPeriod),
        shiftEnd: format12HourTo24(endHour, endMinute, endPeriod),
        minAge: parsedMinAge,
        maxAge: parsedMaxAge,
        startDate,
        endDate,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not publish Quick Hire post.');
    }
  }

  const allSkillChips = Array.from(new Set([...PREDEFINED_QUICK_HIRE_SKILLS, ...skills]));

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-28">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            aria-label="Back to home"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#0e1311] text-[#c5d6cf] transition-colors hover:border-[#00f2ad]/40 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#eef5f2]">Post Quick Hire</h1>
            <p className="text-xs text-[#8fa49c]">Single requirement · Quick Hire only (IST)</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onBackHome}
          className="h-9 rounded-lg border border-white/10 bg-[#0e1311] px-4 text-xs font-semibold tracking-wider text-[#c5d6cf] uppercase transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0"
        >
          Home
        </button>
      </div>

      {hasActivePost && (
        <div
          role="note"
          className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-xs leading-relaxed text-amber-200"
        >
          Only one active Quick Hire post is allowed at a time. Publishing a new post will automatically cancel your current active post.
        </div>
      )}

      {/* Instant Quick Hire Trigger */}
      <button
        type="button"
        onClick={onOpenInstantConfirm}
        className="flex w-full flex-col items-center justify-center rounded-2xl bg-[#00f2ad] px-6 py-5 text-[#04140f] transition-transform duration-150 hover:bg-[#00d99b] active:scale-[0.995] mint-glow"
      >
        <span className="flex items-center gap-2 text-base font-extrabold tracking-wide uppercase">
          <Zap className="h-5 w-5" fill="currentColor" />
          Quick Hire
        </span>
        <span className="mt-1 text-xs font-medium text-[#063225]">
          Instantly request a professional with your recommended defaults
        </span>
      </button>

      <div className="flex items-center gap-4 text-[11px] font-semibold tracking-wider text-[#6f857c] uppercase">
        <div className="h-px flex-1 bg-white/10" />
        <span>Or Customize Quick Hire</span>
        <div className="h-px flex-1 bg-white/10" />
      </div>

      {formError && (
        <div role="alert" className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {formError}
        </div>
      )}

      {/* Customizable Quick Hire Form */}
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        {/* Required Skills */}
        <div className="rounded-2xl border border-white/10 bg-[#0e1311] p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider text-[#8fa49c] uppercase">
              Required Skills
            </span>
            <span className="font-mono text-[11px] text-[#00f2ad] tabular-nums">
              {skills.length}/{VALIDATION_LIMITS.MAX_POST_SKILLS} selected
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {allSkillChips.map((skill) => {
              const selected = skills.includes(skill);
              return (
                <button
                  key={skill}
                  type="button"
                  onClick={() => toggleSkill(skill)}
                  className={`h-9 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    selected
                      ? 'border-[#00f2ad] bg-[#0b261d] text-[#00f2ad]'
                      : 'border-white/10 bg-[#141a18] text-[#9ab0a7] hover:border-white/25 hover:text-[#eef5f2]'
                  }`}
                >
                  {skill}
                </button>
              );
            })}
          </div>

          {!showCustomInput ? (
            <button
              type="button"
              onClick={() => setShowCustomInput(true)}
              className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-[#121916] px-3.5 text-xs font-semibold tracking-wider text-[#eef5f2] uppercase hover:border-[#00f2ad]/50 hover:text-[#00f2ad]"
            >
              <Plus className="h-3.5 w-3.5" />
              Custom Skill
            </button>
          ) : (
            <div className="mt-3 flex gap-2">
              <input
                type="text"
                maxLength={40}
                value={customSkillInput}
                onChange={(e) => setCustomSkillInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomSkill();
                  }
                }}
                placeholder="Type custom skill (e.g., Fade Specialist)"
                className="h-10 flex-1 rounded-lg border border-white/15 bg-[#090d0b] px-3 text-sm text-[#eef5f2] focus:border-[#00f2ad] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddCustomSkill}
                className="h-10 rounded-lg bg-[#00f2ad] px-4 text-xs font-bold text-[#04140f]"
              >
                Add
              </button>
            </div>
          )}
        </div>

        {/* Distance Preference */}
        <div className="rounded-2xl border border-white/10 bg-[#0e1311] p-5">
          <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold tracking-wider text-[#8fa49c] uppercase">
            <Search className="h-3.5 w-3.5 text-[#00f2ad]" />
            Distance Preference
          </div>
          <div className="text-center font-mono text-2xl font-bold text-[#00f2ad] tabular-nums">
            {radiusKm} <span className="text-sm font-medium text-[#9ab0a7]">km</span>
          </div>
          <input
            type="range"
            min={1}
            max={10}
            step={1}
            value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            aria-label="Search radius in kilometers"
            className="mint-slider mt-3 w-full"
          />
          <div className="mt-2 flex justify-between font-mono text-[11px] text-[#7f968d] tabular-nums">
            <span>1 km</span>
            <span>10 km</span>
          </div>
        </div>

        {/* Experience Requirement (Optional) */}
        <div className="rounded-2xl border border-white/10 bg-[#0e1311] p-5">
          <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold tracking-wider text-[#8fa49c] uppercase">
            <Award className="h-3.5 w-3.5 text-[#00f2ad]" />
            Experience Requirement (Optional)
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="min-exp" className="mb-1.5 block text-[11px] text-[#7f968d] uppercase">
                Min Experience (Optional)
              </label>
              <input
                id="min-exp"
                type="number"
                min={0}
                max={40}
                value={minExp}
                onChange={(e) => setMinExp(e.target.value)}
                placeholder="Any experience"
                className="h-11 w-full rounded-xl border border-white/10 bg-[#090d0b] px-3.5 font-mono text-sm text-[#eef5f2] placeholder-[#5e736b] tabular-nums focus:border-[#00f2ad] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="max-exp" className="mb-1.5 block text-[11px] text-[#7f968d] uppercase">
                Max Preferred (Optional)
              </label>
              <input
                id="max-exp"
                type="number"
                min={0}
                max={40}
                value={maxExp}
                onChange={(e) => setMaxExp(e.target.value)}
                placeholder="No limit"
                className="h-11 w-full rounded-xl border border-white/10 bg-[#090d0b] px-3.5 font-mono text-sm text-[#eef5f2] placeholder-[#5e736b] tabular-nums focus:border-[#00f2ad] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Shift (Indian 12-Hour IST) & Age Preferences */}
        <div className="rounded-2xl border border-white/10 bg-[#0e1311] p-5">
          <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold tracking-wider text-[#8fa49c] uppercase">
            <Clock className="h-3.5 w-3.5 text-[#00f2ad]" />
            Shift (12-Hour IST) &amp; Age Preferences (Optional)
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TimePickerGroup
              label="SHIFT START (IST)"
              hour={startHour}
              minute={startMinute}
              period={startPeriod}
              onHourChange={setStartHour}
              onMinuteChange={setStartMinute}
              onPeriodChange={setStartPeriod}
            />
            <TimePickerGroup
              label="SHIFT END (IST)"
              hour={endHour}
              minute={endMinute}
              period={endPeriod}
              onHourChange={setEndHour}
              onMinuteChange={setEndMinute}
              onPeriodChange={setEndPeriod}
            />
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="min-age" className="mb-1.5 block text-[11px] text-[#7f968d] uppercase">
                Min Age (Optional)
              </label>
              <input
                id="min-age"
                type="number"
                min={18}
                max={70}
                value={minAge}
                onChange={(e) => setMinAge(e.target.value)}
                placeholder="18"
                className="h-11 w-full rounded-xl border border-white/10 bg-[#090d0b] px-3.5 font-mono text-sm text-[#eef5f2] placeholder-[#5e736b] tabular-nums focus:border-[#00f2ad] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="max-age" className="mb-1.5 block text-[11px] text-[#7f968d] uppercase">
                Max Age (Optional)
              </label>
              <input
                id="max-age"
                type="number"
                min={18}
                max={70}
                value={maxAge}
                onChange={(e) => setMaxAge(e.target.value)}
                placeholder="Any age"
                className="h-11 w-full rounded-xl border border-white/10 bg-[#090d0b] px-3.5 font-mono text-sm text-[#eef5f2] placeholder-[#5e736b] tabular-nums focus:border-[#00f2ad] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Coverage Dates */}
        <div className="rounded-2xl border border-white/10 bg-[#0e1311] p-5">
          <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold tracking-wider text-[#8fa49c] uppercase">
            <Calendar className="h-3.5 w-3.5 text-[#00f2ad]" />
            Coverage Dates (IST)
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="start-date" className="mb-1.5 block text-[11px] text-[#7f968d] uppercase">
                Start Date
              </label>
              <input
                id="start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-11 w-full rounded-xl border border-white/10 bg-[#090d0b] px-3.5 font-mono text-sm text-[#eef5f2] focus:border-[#00f2ad] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="end-date" className="mb-1.5 block text-[11px] text-[#7f968d] uppercase">
                End Date
              </label>
              <input
                id="end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-11 w-full rounded-xl border border-white/10 bg-[#090d0b] px-3.5 font-mono text-sm text-[#eef5f2] focus:border-[#00f2ad] focus:outline-none"
              />
            </div>
          </div>
          <p className="mt-2.5 text-xs text-[#7f968d]">
            Expired posts are automatically deleted after the coverage end date &amp; shift end time (IST), with an alert sent beforehand.
          </p>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[#00f2ad] text-sm font-extrabold tracking-wider text-[#04140f] uppercase transition-colors hover:bg-[#00d99b] disabled:opacity-60 mint-glow"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Publishing Quick Hire...
            </>
          ) : (
            <>
              <Zap className="h-4 w-4" fill="currentColor" />
              Post Quick Hire
            </>
          )}
        </button>
      </form>
    </div>
  );
}
