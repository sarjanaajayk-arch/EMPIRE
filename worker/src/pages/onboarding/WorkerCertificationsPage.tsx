import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Award, ChevronRight, RefreshCw, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { workerService } from '../../services/api';
import { storageService } from '../../services/storage';
import { MAX_CERTIFICATIONS } from '../../constants/skills';
import type { CertificationItem } from '../../types';
import { Button } from '../../components/ui/Button';
import { Stepper } from '../../components/ui/Stepper';
import { SafeImage } from '../../components/ui/SafeImage';

const STEPS = [
  { step: 1, label: 'Profile' },
  { step: 2, label: 'Skills' },
  { step: 3, label: 'Certificates' },
  { step: 4, label: 'Radius' },
];

export function WorkerCertificationsPage() {
  const { worker, completeOnboardingStep, refreshWorker, showToast } = useAuth();
  const navigate = useNavigate();

  const [certs, setCerts] = useState<CertificationItem[]>(worker?.certifications ?? []);
  const [title, setTitle] = useState('');
  const [issuer, setIssuer] = useState('');
  const [year, setYear] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAddCert = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !worker) return;
    if (certs.length >= MAX_CERTIFICATIONS) {
      showToast(`You can upload up to ${MAX_CERTIFICATIONS} certificates.`, 'info');
      return;
    }
    const certId = `cert_${Date.now()}`;
    setSaving(true);
    try {
      const uploaded = await storageService.uploadWorkerCertificate(worker.id, certId, file);
      const updatedCerts = await workerService.upsertCertification(worker.id, {
        id: certId,
        title: title.trim() || file.name.replace(/\.[^.]+$/, '') || 'Beauty Certification',
        issuer: issuer.trim() || 'Recognized Academy',
        year: year.trim() || undefined,
        imageUrl: uploaded.downloadUrl,
        storagePath: uploaded.storagePath,
      });
      setCerts(updatedCerts);
      await refreshWorker();
      setTitle('');
      setIssuer('');
      setYear('');
      showToast('Certificate uploaded securely.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload certificate.', 'error');
    } finally {
      setSaving(false);
    }
    e.target.value = '';
  };

  const handleReplace = async (certId: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !worker) return;
    const current = certs.find((c) => c.id === certId);
    setSaving(true);
    try {
      const uploaded = await storageService.uploadWorkerCertificate(worker.id, certId, file);
      const updatedCerts = await workerService.upsertCertification(worker.id, {
        id: certId,
        title: current?.title || 'Beauty Certification',
        issuer: current?.issuer || 'Recognized Academy',
        year: current?.year,
        imageUrl: uploaded.downloadUrl,
        storagePath: uploaded.storagePath,
      });
      setCerts(updatedCerts);
      await refreshWorker();
      showToast('Certificate image replaced.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to replace certificate.', 'error');
    } finally {
      setSaving(false);
    }
    e.target.value = '';
  };

  const handleRemove = async (certId: string) => {
    if (!worker) return;
    setSaving(true);
    try {
      const updatedCerts = await workerService.deleteCertification(worker.id, certId);
      setCerts(updatedCerts);
      await refreshWorker();
      showToast('Certificate removed.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to remove certificate.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await completeOnboardingStep(3, {});
      navigate('/worker-radius-setup');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save this step.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen app-ambient-bg px-5 py-8 text-[#f2f5f3]">
      <div className="mx-auto w-full max-w-2xl space-y-7">
        <button
          type="button"
          onClick={() => navigate('/worker-skill-matrix')}
          className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#98a39e] hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        <Stepper
          steps={STEPS}
          currentStep={3}
          completedSteps={worker?.completedSteps ?? [1, 2]}
        />

        <div className="text-center space-y-2">
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            Certifications
          </h1>
          <p className="text-sm text-[#8f9a94]">
            Add training diplomas or course certificates to build trust with salons. Optional.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="rounded-2xl border border-white/10 bg-[#0d110f] p-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#00e09e]">
                <Award className="h-4 w-4" />
                Add Certificate Details
              </span>
              <span className="font-mono text-xs text-[#7c8782] tabular-nums">
                {certs.length}/{MAX_CERTIFICATIONS}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Course name"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-11 sm:col-span-2 rounded-xl border border-white/10 bg-[#121714] px-3.5 text-sm text-white placeholder-[#6b7670] focus:border-[#00e09e] focus:outline-none"
              />
              <input
                type="text"
                placeholder="Year (e.g. 2024)"
                value={year}
                onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="h-11 rounded-xl border border-white/10 bg-[#121714] px-3.5 text-sm text-white placeholder-[#6b7670] focus:border-[#00e09e] focus:outline-none tabular-nums"
              />
            </div>

            <input
              type="text"
              placeholder="Academy / Issuer name"
              value={issuer}
              onChange={(e) => setIssuer(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/10 bg-[#121714] px-3.5 text-sm text-white placeholder-[#6b7670] focus:border-[#00e09e] focus:outline-none"
            />

            <label className="flex h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#00e09e]/45 bg-[#0a1410] text-[#00e09e] transition-colors hover:border-[#00e09e]">
              <Upload className="h-5 w-5" />
              <span className="text-xs font-semibold">Upload Certificate Photo</span>
              <span className="text-[11px] text-[#7c8782]">JPG, PNG, or WebP up to 6 MB</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAddCert}
                className="sr-only"
              />
            </label>
          </div>

          {certs.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {certs.map((cert) => (
                <div
                  key={cert.id}
                  className="overflow-hidden rounded-2xl border border-white/10 bg-[#0d110f]"
                >
                  <div className="h-36 w-full overflow-hidden bg-[#121714]">
                    <SafeImage
                      src={cert.imageUrl}
                      alt={cert.title}
                      fallbackType="certificate"
                      className="h-full w-full"
                    />
                  </div>
                  <div className="p-3.5 space-y-2.5">
                    <div>
                      <p className="text-sm font-semibold text-white truncate">{cert.title}</p>
                      <p className="text-xs text-[#8f9a94] truncate">
                        {cert.issuer}
                        {cert.year ? ` · ${cert.year}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex flex-1 h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#141a17] text-xs font-semibold text-[#c8d0cc] hover:border-[#00e09e]/40 hover:text-white">
                        <RefreshCw className="h-3.5 w-3.5" />
                        Replace
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => handleReplace(cert.id, e)}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => handleRemove(cert.id)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-red-500/25 bg-red-500/10 text-red-400 hover:bg-red-500/20"
                        aria-label={`Remove ${cert.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-3">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await completeOnboardingStep(3, {});
                  navigate('/worker-radius-setup');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Could not skip this step.', 'error');
                } finally {
                  setSaving(false);
                }
              }}
              className="sm:w-36 uppercase tracking-[0.08em]"
            >
              Skip
            </Button>
            <Button
              type="submit"
              fullWidth
              size="lg"
              loading={saving}
              className="uppercase tracking-[0.08em]"
            >
              Save &amp; Continue
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
