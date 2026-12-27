import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, MapPin } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { RADIUS_MAX_KM, RADIUS_MIN_KM } from '../../constants/skills';
import type { GeoCoordinates } from '../../types';
import { Button } from '../../components/ui/Button';
import { Stepper } from '../../components/ui/Stepper';
import { LocationMapPicker } from '../../components/ui/LocationMapPicker';

const STEPS = [
  { step: 1, label: 'Profile' },
  { step: 2, label: 'Skills' },
  { step: 3, label: 'Certificates' },
  { step: 4, label: 'Radius' },
];

export function WorkerRadiusSetupPage() {
  const { worker, completeOnboardingStep, showToast } = useAuth();
  const navigate = useNavigate();

  const [location, setLocation] = useState<GeoCoordinates>(
    worker?.primaryLocation ?? { lat: 17.4126, lng: 78.4482 },
  );
  const [address, setAddress] = useState<string>(
    worker?.primaryAddress || worker?.currentArea || 'Banjara Hills, Hyderabad',
  );
  const [radiusKm, setRadiusKm] = useState<number>(worker?.radiusKm ?? 10);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFinish = async (e: FormEvent) => {
    e.preventDefault();
    if (!address.trim()) {
      setError('Please select or enter your working area address.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await completeOnboardingStep(4, {
        primaryLocation: location,
        primaryAddress: address.trim(),
        currentArea: address.trim(),
        radiusKm,
      });
      showToast('Profile complete! Welcome to Style Expert.', 'success');
      navigate('/worker/home', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save location settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen app-ambient-bg px-5 py-8 text-[#f2f5f3]">
      <div className="mx-auto w-full max-w-2xl space-y-7">
        <button
          type="button"
          onClick={() => navigate('/worker-certifications')}
          className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#98a39e] hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        <Stepper
          steps={STEPS}
          currentStep={4}
          completedSteps={worker?.completedSteps ?? [1, 2, 3]}
        />

        <div className="text-center space-y-2">
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            Working Radius
          </h1>
          <p className="text-sm text-[#8f9a94]">
            Pin your preferred starting location and choose how far you want to travel (1–20 km).
          </p>
        </div>

        <form onSubmit={handleFinish} className="space-y-6">
          <LocationMapPicker
            coordinates={location}
            address={address}
            radiusKm={radiusKm}
            showRadiusCircle
            onChange={(nextCoords, nextAddr) => {
              setLocation(nextCoords);
              setAddress(nextAddr);
            }}
          />

          {/* Distance slider matching screenshot 5–6 */}
          <div className="rounded-2xl border border-white/10 bg-[#0d110f] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#00e09e]">
                <MapPin className="h-3.5 w-3.5" />
                Preferred Travel Distance
              </span>
              <span className="font-mono text-2xl font-extrabold text-[#00e09e] tabular-nums">
                {radiusKm} <span className="text-xs font-semibold text-[#98a39e]">km</span>
              </span>
            </div>

            <input
              type="range"
              aria-label="Working radius in kilometers"
              min={RADIUS_MIN_KM}
              max={RADIUS_MAX_KM}
              step={1}
              value={radiusKm}
              onChange={(e) => setRadiusKm(Number(e.target.value))}
              className="emerald-slider w-full"
            />
            <div className="flex justify-between text-[11px] font-mono text-[#7c8782] tabular-nums">
              <span>{RADIUS_MIN_KM} km</span>
              <span>10 km</span>
              <span>{RADIUS_MAX_KM} km</span>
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
            <CheckCircle2 className="h-4 w-4" />
            Finish Setup &amp; Explore Jobs
          </Button>
        </form>
      </div>
    </div>
  );
}
