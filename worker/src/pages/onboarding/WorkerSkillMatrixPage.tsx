import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Clock, Plus, Zap } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BEAUTY_SKILL_CATEGORIES, DEFAULT_SELECTED_SKILLS } from '../../constants/skills';
import type { JobEmploymentType, WorkingHours } from '../../types';
import { Button } from '../../components/ui/Button';
import { Stepper } from '../../components/ui/Stepper';

const STEPS = [
  { step: 1, label: 'Profile' },
  { step: 2, label: 'Skills' },
  { step: 3, label: 'Certificates' },
  { step: 4, label: 'Radius' },
];

export function WorkerSkillMatrixPage() {
  const { worker, completeOnboardingStep } = useAuth();
  const navigate = useNavigate();

  const [skills, setSkills] = useState<string[]>(
    worker?.skills && worker.skills.length > 0 ? worker.skills : [...DEFAULT_SELECTED_SKILLS],
  );
  const [customSkill, setCustomSkill] = useState('');
  const [preferredJobTypes, setPreferredJobTypes] = useState<JobEmploymentType[]>(
    worker?.preferredJobTypes?.length ? worker.preferredJobTypes : ['temporary', 'permanent'],
  );
  const [openToUrgent, setOpenToUrgent] = useState<boolean>(worker?.openToUrgent ?? true);
  const [hours, setHours] = useState<WorkingHours>(
    worker?.preferredHours ?? {
      openHour: 9,
      openMinute: 0,
      openPeriod: 'AM',
      closeHour: 8,
      closeMinute: 0,
      closePeriod: 'PM',
    },
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const toggleSkill = (skill: string) => {
    setSkills((prev) =>
      prev.includes(skill) ? prev.filter((item) => item !== skill) : [...prev, skill],
    );
    setError(null);
  };

  const handleAddCustom = () => {
    const clean = customSkill.trim();
    if (!clean) return;
    if (!skills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setSkills((prev) => [...prev, clean]);
    }
    setCustomSkill('');
  };

  const toggleJobType = (type: JobEmploymentType) => {
    setPreferredJobTypes((prev) =>
      prev.includes(type)
        ? prev.length > 1
          ? prev.filter((item) => item !== type)
          : prev
        : [...prev, type],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (skills.length === 0) {
      setError('Select at least one professional skill to continue.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await completeOnboardingStep(2, {
        skills,
        preferredJobTypes,
        openToUrgent,
        preferredHours: hours,
      });
      navigate('/worker-certifications');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save skills.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen app-ambient-bg px-5 py-8 text-[#f2f5f3]">
      <div className="mx-auto w-full max-w-2xl space-y-7">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/worker-profile-setup')}
            className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#98a39e] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
        </div>

        <Stepper
          steps={STEPS}
          currentStep={2}
          completedSteps={worker?.completedSteps ?? [1]}
        />

        <div className="text-center space-y-2">
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            Skill Matrix
          </h1>
          <p className="text-sm text-[#8f9a94]">
            Choose your beauty skills, job type, and preferred shift hours.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Job Type Segmented Control matching screenshots 5 & 6 */}
          <div className="rounded-2xl border border-white/10 bg-[#0d110f] p-4 space-y-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#00e09e]">
              Preferred Job Type
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {(['temporary', 'permanent'] as JobEmploymentType[]).map((type) => {
                const active = preferredJobTypes.includes(type);
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => toggleJobType(type)}
                    className={`h-11 rounded-xl border text-xs font-bold uppercase tracking-wider transition-colors ${
                      active
                        ? 'bg-[#00e09e] border-[#00e09e] text-[#041510]'
                        : 'bg-[#131815] border-white/10 text-[#b4beb9] hover:border-white/25'
                    }`}
                  >
                    {type}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setOpenToUrgent((prev) => !prev)}
              className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                openToUrgent
                  ? 'border-[#00e09e]/45 bg-[#0b1914] text-white'
                  : 'border-white/10 bg-[#131815] text-[#98a39e]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Zap className={`h-4 w-4 ${openToUrgent ? 'text-[#00e09e]' : 'text-[#7c8782]'}`} />
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide">
                    Open to Urgent Shifts
                  </p>
                  <p className="text-[11px] text-[#8f9a94]">
                    Get priority alerts when nearby salons need someone today.
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-bold uppercase ${
                  openToUrgent ? 'text-[#00e09e]' : 'text-[#6c7772]'
                }`}
              >
                {openToUrgent ? 'On' : 'Off'}
              </span>
            </button>
          </div>

          {/* Skills Selection by Category */}
          <div className="rounded-2xl border border-white/10 bg-[#0d110f] p-4 space-y-5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#00e09e]">
                Your Skills
              </p>
              <span className="font-mono text-xs text-[#8f9a94] tabular-nums">
                {skills.length} selected
              </span>
            </div>

            {BEAUTY_SKILL_CATEGORIES.map((group) => (
              <div key={group.category} className="space-y-2.5">
                <p className="text-xs font-semibold text-[#c4ceca]">{group.category}</p>
                <div className="flex flex-wrap gap-2">
                  {group.skills.map((skill) => {
                    const active = skills.includes(skill);
                    return (
                      <button
                        key={skill}
                        type="button"
                        onClick={() => toggleSkill(skill)}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#00e09e] border-[#00e09e] text-[#041510]'
                            : 'bg-[#141a17] border-white/10 text-[#c8d0cc] hover:border-white/25 hover:text-white'
                        }`}
                      >
                        {skill}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Custom skill input */}
            <div className="flex gap-2 pt-2 border-t border-white/8">
              <input
                type="text"
                placeholder="Add custom skill..."
                value={customSkill}
                onChange={(e) => setCustomSkill(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustom();
                  }
                }}
                className="h-11 flex-1 rounded-xl border border-white/10 bg-[#131815] px-3.5 text-sm text-white placeholder-[#6b7670] focus:border-[#00e09e] focus:outline-none"
              />
              <Button variant="outlineBrand" onClick={handleAddCustom}>
                <Plus className="h-4 w-4" />
                Add
              </Button>
            </div>
          </div>

          {/* Working Hours Picker matching screenshot 4 */}
          <div className="rounded-2xl border border-white/10 bg-[#0d110f] p-4 space-y-4">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#00e09e]">
              <Clock className="h-3.5 w-3.5" />
              Preferred Working Hours
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(['open', 'close'] as const).map((bound) => {
                const isOpen = bound === 'open';
                const hourVal = isOpen ? hours.openHour : hours.closeHour;
                const minVal = isOpen ? hours.openMinute : hours.closeMinute;
                const periodVal = isOpen ? hours.openPeriod : hours.closePeriod;

                return (
                  <div
                    key={bound}
                    className="rounded-xl border border-white/8 bg-[#121714] p-3.5 space-y-3"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8f9a94]">
                      {isOpen ? 'Start Shift' : 'End Shift'}
                    </p>
                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`${isOpen ? 'Start' : 'End'} hour`}
                        value={hourVal}
                        onChange={(e) =>
                          setHours((prev) => ({
                            ...prev,
                            [isOpen ? 'openHour' : 'closeHour']: Number(e.target.value),
                          }))
                        }
                        className="h-10 flex-1 rounded-lg border border-white/10 bg-[#0a0e0c] px-2 text-center font-mono text-sm font-bold text-white tabular-nums focus:border-[#00e09e] focus:outline-none"
                      >
                        {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                          <option key={h} value={h}>
                            {String(h).padStart(2, '0')} HR
                          </option>
                        ))}
                      </select>
                      <span className="font-mono text-[#7c8782]">:</span>
                      <select
                        aria-label={`${isOpen ? 'Start' : 'End'} minute`}
                        value={minVal}
                        onChange={(e) =>
                          setHours((prev) => ({
                            ...prev,
                            [isOpen ? 'openMinute' : 'closeMinute']: Number(e.target.value),
                          }))
                        }
                        className="h-10 flex-1 rounded-lg border border-white/10 bg-[#0a0e0c] px-2 text-center font-mono text-sm font-bold text-white tabular-nums focus:border-[#00e09e] focus:outline-none"
                      >
                        {[0, 15, 30, 45].map((m) => (
                          <option key={m} value={m}>
                            {String(m).padStart(2, '0')} MIN
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['AM', 'PM'] as const).map((period) => (
                        <button
                          key={period}
                          type="button"
                          onClick={() =>
                            setHours((prev) => ({
                              ...prev,
                              [isOpen ? 'openPeriod' : 'closePeriod']: period,
                            }))
                          }
                          className={`h-9 rounded-lg text-xs font-bold transition-colors ${
                            periodVal === period
                              ? 'bg-[#00e09e] text-[#041510]'
                              : 'bg-[#0a0e0c] text-[#8f9a94] hover:text-white'
                          }`}
                        >
                          {period}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-400">
              {error}
            </p>
          )}

          <Button
            type="submit"
            fullWidth
            size="lg"
            loading={saving}
            className="uppercase tracking-[0.08em]"
          >
            Continue
            <ChevronRight className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </div>
  );
}
