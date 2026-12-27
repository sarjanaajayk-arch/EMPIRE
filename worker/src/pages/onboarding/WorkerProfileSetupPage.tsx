import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, ChevronRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { HYDERABAD_POPULAR_AREAS, MAX_WORKER_AGE } from '../../constants/skills';
import { lookupPlaceCoordinates } from '../../utils/matching';
import { storageService } from '../../services/storage';
import { Button } from '../../components/ui/Button';
import { Stepper } from '../../components/ui/Stepper';
import { SafeImage } from '../../components/ui/SafeImage';

const STEPS = [
  { step: 1, label: 'Profile' },
  { step: 2, label: 'Skills' },
  { step: 3, label: 'Certificates' },
  { step: 4, label: 'Radius' },
];

export function WorkerProfileSetupPage() {
  const { worker, completeOnboardingStep, showToast } = useAuth();
  const navigate = useNavigate();

  const [photoUrl, setPhotoUrl] = useState(worker?.photoUrl || '');
  const [photoStoragePath, setPhotoStoragePath] = useState(worker?.photoStoragePath || '');
  const [fullName, setFullName] = useState(worker?.fullName || '');
  const [age, setAge] = useState(worker?.age ? String(worker.age) : '');
  const [experienceYears, setExperienceYears] = useState(
    worker?.experienceYears !== undefined ? String(worker.experienceYears) : '2',
  );
  const [currentArea, setCurrentArea] = useState(worker?.currentArea || '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !worker) return;
    try {
      const uploaded = await storageService.uploadWorkerAvatar(worker.id, file);
      setPhotoUrl(uploaded.downloadUrl);
      setPhotoStoragePath(uploaded.storagePath);
      showToast('Profile photo uploaded.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload photo.', 'error');
    }
    e.target.value = '';
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = fullName.trim();
    const parsedAge = Number(age);
    const parsedExp = Number(experienceYears);

    if (trimmedName.length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!age || !Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > MAX_WORKER_AGE) {
      setError(`Age must be a whole number between 1 and ${MAX_WORKER_AGE}.`);
      return;
    }
    if (experienceYears === '' || Number.isNaN(parsedExp) || parsedExp < 0) {
      setError('Enter valid years of experience (0 or more).');
      return;
    }
    if (parsedExp >= parsedAge) {
      setError(
        `Experience must be less than your age (max ${Math.max(0, parsedAge - 1)} years).`,
      );
      return;
    }
    if (currentArea.trim().length < 2) {
      setError('Enter your current working area.');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const enteredArea = currentArea.trim();
      const matched = await lookupPlaceCoordinates(enteredArea, HYDERABAD_POPULAR_AREAS);

      await completeOnboardingStep(1, {
        photoUrl,
        photoStoragePath,
        fullName: trimmedName,
        age: parsedAge,
        experienceYears: parsedExp,
        currentArea: enteredArea,
        primaryAddress: enteredArea,
        ...(matched ? { primaryLocation: matched.coords } : {}),
      });
      if (matched) {
        showToast('Location matched on map.', 'success');
      }
      navigate('/worker-skill-matrix');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen app-ambient-bg px-5 py-8 text-[#f2f5f3]">
      <div className="mx-auto w-full max-w-lg space-y-8">
        <Stepper
          steps={STEPS}
          currentStep={1}
          completedSteps={worker?.completedSteps ?? []}
        />

        <div className="text-center space-y-2">
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            Worker Profile
          </h1>
          <p className="text-sm text-[#8f9a94]">Set up your professional identity</p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          {/* Photo upload matching screenshot 3 */}
          <div className="flex flex-col items-center gap-3">
            <label className="group relative flex h-28 w-28 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-[#00e09e]/55 bg-[#0c1210] transition-colors hover:border-[#00e09e]">
              {photoUrl ? (
                <SafeImage
                  src={photoUrl}
                  alt="Profile preview"
                  fallbackType="avatar"
                  className="h-full w-full"
                />
              ) : (
                <div className="flex flex-col items-center gap-1.5 text-[#00e09e]">
                  <Camera className="h-6 w-6" />
                  <span className="text-[10px] font-semibold uppercase tracking-wider">
                    Photo
                  </span>
                </div>
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoUpload}
                className="sr-only"
              />
            </label>
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7c8782]">
              Upload Photo
            </span>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="worker-full-name"
                className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#98a39e]"
              >
                Full Name
              </label>
              <input
                id="worker-full-name"
                type="text"
                placeholder="e.g. Rahul Sharma"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="h-12 w-full rounded-xl border border-white/12 bg-[#121714] px-4 text-sm text-white placeholder-[#6b7670] focus:border-[#00e09e] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="worker-age"
                  className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#98a39e]"
                >
                  Age (1–{MAX_WORKER_AGE})
                </label>
                <input
                  id="worker-age"
                  type="number"
                  step={1}
                  min={1}
                  max={MAX_WORKER_AGE}
                  placeholder="26"
                  value={age}
                  onChange={(e) => {
                    const nextAge = e.target.value;
                    setAge(nextAge);
                    setError(null);
                  }}
                  className="h-12 w-full rounded-xl border border-white/12 bg-[#121714] px-4 text-sm text-white placeholder-[#6b7670] focus:border-[#00e09e] focus:outline-none tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="worker-exp"
                  className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#98a39e]"
                >
                  Experience (Years)
                </label>
                <input
                  id="worker-exp"
                  type="number"
                  step={1}
                  min={0}
                  max={
                    age && Number(age) >= 1
                      ? Math.max(0, Math.min(MAX_WORKER_AGE - 1, Math.floor(Number(age)) - 1))
                      : MAX_WORKER_AGE - 1
                  }
                  placeholder="3"
                  value={experienceYears}
                  onChange={(e) => {
                    setExperienceYears(e.target.value);
                    setError(null);
                  }}
                  className="h-12 w-full rounded-xl border border-white/12 bg-[#121714] px-4 text-sm text-white placeholder-[#6b7670] focus:border-[#00e09e] focus:outline-none tabular-nums"
                />
                {age && Number(age) >= 1 && (
                  <p className="text-[11px] text-[#7c8782] tabular-nums">
                    Must be less than {Math.floor(Number(age))} (max{' '}
                    {Math.max(0, Math.floor(Number(age)) - 1)} yrs)
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="worker-area"
                className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#98a39e]"
              >
                Current Working Area
              </label>
              <input
                id="worker-area"
                type="text"
                placeholder="e.g. Banjara Hills, Hyderabad"
                value={currentArea}
                onChange={(e) => setCurrentArea(e.target.value)}
                className="h-12 w-full rounded-xl border border-white/12 bg-[#121714] px-4 text-sm text-white placeholder-[#6b7670] focus:border-[#00e09e] focus:outline-none"
              />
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
