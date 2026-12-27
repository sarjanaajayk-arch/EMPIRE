import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Bookmark,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Users,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { applicationService, jobService } from '../services/api';
import type {
  ContactChannel,
  JobApplication,
  MatchedJobOpportunity,
  SalonContactSecret,
} from '../types';
import {
  buildSafeSmsHref,
  buildSafeTelHref,
  formatDateShort,
  formatDisplayPhone,
  formatDistance,
  formatTime12Hour,
} from '../utils/matching';
import { AppShell } from '../components/layout/AppShell';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { SafeImage } from '../components/ui/SafeImage';

const INACTIVE_APPLICATION_STATUSES = new Set(['withdrawn', 'expired', 'closed', 'rejected']);

function makeContactKey(workerId: string, jobId: string, app: JobApplication): string {
  return `${workerId}:${jobId}:${app.id}:${app.attemptCount ?? 1}`;
}

export function JobDetailsPage() {
  const { jobId } = useParams<{ jobId: string }>();
  const { worker, refreshNotifications, showToast } = useAuth();

  const [job, setJob] = useState<MatchedJobOpportunity | null>(null);
  const [application, setApplication] = useState<JobApplication | null>(null);
  const [contact, setContact] = useState<SalonContactSecret | null>(null);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactRevoked, setContactRevoked] = useState(false);

  const applyingRef = useRef(false);
  const revealingRef = useRef(false);
  const autoRevealKeyRef = useRef<string | null>(null);

  const loadAuthorizedContact = useCallback(
    async (targetJobId: string, key: string, force = false): Promise<SalonContactSecret | null> => {
      if (revealingRef.current) return null;
      if (!force && autoRevealKeyRef.current === key) return null;

      autoRevealKeyRef.current = key;
      revealingRef.current = true;
      setRevealing(true);
      setContactError(null);
      setContactRevoked(false);
      try {
        const revealed = await applicationService.revealAuthorizedContact(targetJobId);
        setContact(revealed);
        return revealed;
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        const msg = err instanceof Error ? err.message : 'Unable to load salon contact right now.';
        setContact(null);
        setContactError(msg);
        if (code === 'functions/permission-denied') {
          setContactRevoked(true);
        }
        return null;
      } finally {
        revealingRef.current = false;
        setRevealing(false);
      }
    },
    [],
  );

  const loadJob = useCallback(async () => {
    if (!worker || !jobId) return;
    setLoading(true);
    setError(null);
    setContactError(null);
    setContactRevoked(false);
    try {
      const result = await jobService.getJobDetails(worker, jobId);
      if (!result) {
        setError('This job opportunity could not be found.');
        setJob(null);
        setApplication(null);
        setContact(null);
        autoRevealKeyRef.current = null;
      } else {
        setJob(result.job);
        setApplication(result.application);
        setContact(result.unlockedContact);

        const app = result.application;
        const canFetchAuthorizedContact =
          result.job.status === 'active' &&
          Boolean(app && app.contactUnlocked && !INACTIVE_APPLICATION_STATUSES.has(app.status));

        if (canFetchAuthorizedContact && app) {
          const key = makeContactKey(worker.id, result.job.id, app);
          if (!result.unlockedContact) {
            await loadAuthorizedContact(result.job.id, key);
          } else {
            autoRevealKeyRef.current = key;
          }
        } else {
          autoRevealKeyRef.current = null;
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load job details.');
    } finally {
      setLoading(false);
    }
  }, [jobId, worker, loadAuthorizedContact]);

  useEffect(() => {
    autoRevealKeyRef.current = null;
    loadJob();
  }, [loadJob]);

  const handleApply = async () => {
    if (!worker || !job || applyingRef.current) return;
    applyingRef.current = true;
    setApplying(true);
    setError(null);
    setContactError(null);
    setContactRevoked(false);
    try {
      const created = await applicationService.applyToJob(worker, job.id);
      const key = makeContactKey(worker.id, job.id, created);
      setApplication(created);
      setJob((prev) =>
        prev ? { ...prev, hasApplied: true, applicationStatus: created.status } : prev,
      );

      if (created.unlockedContact) {
        // Authorized contact returned atomically by applyToJob — avoid extra request.
        autoRevealKeyRef.current = key;
        setContact(created.unlockedContact);
        showToast('Application sent! Salon contact is now available.', 'success');
      } else {
        // Single automatic fallback fetch if server did not embed contact.
        const revealed = await loadAuthorizedContact(job.id, key, true);
        if (revealed) {
          showToast('Application sent! Salon contact is now available.', 'success');
        } else {
          showToast('Application sent, but salon contact could not be loaded yet.', 'info');
        }
      }

      void refreshNotifications().catch(() => {
        // Non-blocking notification refresh failure must not hide confirmed application.
      });
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const msg = err instanceof Error ? err.message : 'Could not submit application.';
      setContact(null);
      if (code === 'functions/already-exists') {
        showToast(msg, 'info');
        await loadJob();
      } else if (code === 'functions/failed-precondition') {
        setError(msg);
        showToast(msg, 'error');
        await loadJob();
      } else {
        setError(msg);
        showToast(msg, 'error');
      }
    } finally {
      applyingRef.current = false;
      setApplying(false);
    }
  };

  const handleRetryContact = async () => {
    if (!worker || !job || !application) return;
    const key = makeContactKey(worker.id, job.id, application);
    const revealed = await loadAuthorizedContact(job.id, key, true);
    if (revealed) {
      showToast('Salon contact loaded.', 'success');
    }
  };

  const handleToggleSave = async () => {
    if (!worker || !job) return;
    const saved = await jobService.toggleBookmark(worker.id, job.id);
    setJob((prev) => (prev ? { ...prev, isSaved: saved } : prev));
    showToast(saved ? 'Job saved.' : 'Removed from saved jobs.', 'info');
  };

  const handleContact = async (channel: ContactChannel) => {
    if (!worker || !application || !contact) return;
    try {
      await applicationService.logContactAction({
        workerId: worker.id,
        applicationId: application.id,
        channel,
      });
    } catch {
      // Non-blocking audit log error
    }
  };

  const introMessage = job
    ? `Hi ${contact?.ownerName || job.salonName}, I applied on Style Expert for the ${job.roleTitle} opening at ${job.salonName}. My name is ${worker?.fullName || 'a salon professional'}.`
    : '';

  return (
    <AppShell title="Job Details" subtitle={job?.salonName} showBack backTo="/worker/home">
      {loading ? (
        <div className="space-y-4">
          <div className="h-56 animate-pulse rounded-2xl bg-[#0d110f]" />
          <div className="h-44 animate-pulse rounded-2xl bg-[#0d110f]" />
        </div>
      ) : !job ? (
        <Card className="p-8 text-center space-y-4">
          <p className="text-base font-bold text-white">{error || 'Opportunity unavailable'}</p>
          <Link
            to="/worker/home"
            className="inline-flex h-10 items-center rounded-xl bg-[#00e09e] px-5 text-xs font-bold text-[#041510]"
          >
            Back to Jobs
          </Link>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Primary Job Information */}
          <div className="lg:col-span-2 space-y-5">
            <Card className="overflow-hidden">
              <div className="relative h-56 sm:h-64 w-full">
                <SafeImage
                  src={job.salonImageUrl}
                  alt={job.salonName}
                  fallbackType="salon"
                  className="h-full w-full"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#050706] via-[#050706]/35 to-transparent" />
                <div className="absolute top-4 right-4">
                  <button
                    type="button"
                    aria-label={job.isSaved ? 'Remove bookmark' : 'Save job'}
                    onClick={handleToggleSave}
                    className={`flex h-10 w-10 items-center justify-center rounded-xl border backdrop-blur-md ${
                      job.isSaved
                        ? 'bg-[#00e09e] border-[#00e09e] text-[#041510]'
                        : 'bg-[#050706]/80 border-white/15 text-white'
                    }`}
                  >
                    <Bookmark className="h-4 w-4" fill={job.isSaved ? 'currentColor' : 'none'} />
                  </button>
                </div>
                <div className="absolute bottom-4 left-5 right-5 space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#00e09e]">
                    {job.urgency === 'emergency' ? 'Urgent Requirement' : 'Standard Opening'} ·{' '}
                    {job.employmentType === 'permanent' ? 'Permanent Role' : 'Temporary Shift'}
                  </p>
                  <h2 className="text-2xl font-extrabold text-white">{job.roleTitle}</h2>
                  <p className="text-sm text-[#c8d0cc]">{job.salonName}</p>
                </div>
              </div>

              <div className="p-5 space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-4 border-b border-white/8 text-xs">
                  <div className="space-y-1">
                    <p className="text-[#7c8782] flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[#00e09e]" /> Distance
                    </p>
                    <p className="font-semibold text-white tabular-nums">
                      {formatDistance(job.distanceKm)}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[#7c8782] flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#00e09e]" /> Shift
                    </p>
                    <p className="font-semibold text-white tabular-nums">
                      {formatTime12Hour(job.shiftStartTime)} – {formatTime12Hour(job.shiftEndTime)}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[#7c8782] flex items-center gap-1">
                      <Briefcase className="h-3.5 w-3.5 text-[#00e09e]" /> Experience
                    </p>
                    <p className="font-semibold text-white tabular-nums">
                      {job.minExperienceYears}+ yrs
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[#7c8782] flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-[#00e09e]" /> Positions
                    </p>
                    <p className="font-semibold text-white tabular-nums">
                      {job.positionsNeeded}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#98a39e]">
                    About This Opportunity
                  </h3>
                  <p className="text-sm text-[#d4dcda] leading-relaxed">{job.description}</p>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#98a39e]">
                    Required Skills
                  </h3>
                  <p className="text-sm text-white leading-relaxed">
                    {job.requiredSkills.join('  ·  ')}
                  </p>
                </div>

                <div className="space-y-2 pt-3 border-t border-white/8">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#98a39e]">
                    Location
                  </h3>
                  <p className="text-sm text-[#d4dcda]">{job.address}</p>
                  <p className="text-xs text-[#7c8782] tabular-nums">
                    Posted {formatDateShort(job.postedAt)}
                  </p>
                </div>

                <Link
                  to={`/owner-profile/${job.ownerId}`}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-[#121714] p-3.5 hover:border-[#00e09e]/45 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#00e09e]/12 text-[#00e09e]">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-white">{job.salonName}</p>
                      <p className="text-xs text-[#8f9a94]">View public salon profile</p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#00e09e]">View →</span>
                </Link>
              </div>
            </Card>
          </div>

          {/* Right Panel: Apply & Contact Access Gate */}
          <div className="space-y-4">
            <Card glow={Boolean(contact)} className="p-5 space-y-5">
              {job.status !== 'active' ? (
                <div className="space-y-3 text-center py-4">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/12 text-red-400">
                    <Clock className="h-6 w-6" />
                  </div>
                  <h3 className="text-base font-bold text-white">Opportunity Closed</h3>
                  <p className="text-xs text-[#8f9a94] leading-relaxed">
                    This job has expired or is no longer accepting new applications.
                  </p>
                </div>
              ) : contact && application && application.status !== 'withdrawn' ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00e09e]/15 text-[#00e09e]">
                      <CheckCircle2 className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white">Contact Unlocked</h3>
                      <p className="text-xs text-[#98a39e] leading-relaxed">
                        You applied on {formatDateShort(application.appliedAt)}. Reach{' '}
                        <span className="text-white font-semibold">{contact.ownerName}</span>{' '}
                        directly.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#00e09e]/25 bg-[#091510] p-3.5 text-center">
                    <p className="text-[11px] uppercase tracking-wider text-[#00e09e]">
                      Salon Phone
                    </p>
                    <p className="mt-1 font-mono text-base font-bold text-white tabular-nums">
                      {formatDisplayPhone(contact.phoneNumber)}
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <a
                      href={buildSafeTelHref(contact.phoneNumber)}
                      onClick={() => handleContact('call')}
                      className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#00e09e] text-sm font-bold text-[#041510] hover:bg-[#00c98e] transition-colors"
                    >
                      <Phone className="h-4 w-4" />
                      Call Salon
                    </a>
                    <a
                      href={buildSafeSmsHref(contact.smsNumber, introMessage)}
                      onClick={() => handleContact('sms')}
                      className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#131815] text-sm font-semibold text-white hover:border-white/25 transition-colors"
                    >
                      <MessageSquare className="h-4 w-4" />
                      Send SMS
                    </a>
                  </div>

                  <p className="text-[11px] text-[#7c8782] text-center">
                    Your contact actions are saved under Activity → Calls.
                  </p>
                </div>
              ) : application && application.contactUnlocked && !INACTIVE_APPLICATION_STATUSES.has(application.status) ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00e09e]/15 text-[#00e09e]">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white">Application Sent</h3>
                      <p className="text-xs text-[#98a39e] leading-relaxed">
                        {revealing
                          ? 'Loading authorized salon contact details…'
                          : contactRevoked
                            ? 'Contact authorization is no longer active for this application.'
                            : 'Your application is confirmed, but salon contact details could not be loaded yet.'}
                      </p>
                    </div>
                  </div>
                  {revealing ? (
                    <div className="h-12 w-full animate-pulse rounded-xl bg-[#0d110f]" />
                  ) : (
                    <>
                      {contactError && (
                        <p role="alert" className="text-xs text-red-400">
                          {contactError}
                        </p>
                      )}
                      {!contactRevoked && (
                        <Button
                          fullWidth
                          size="lg"
                          loading={revealing}
                          onClick={handleRetryContact}
                          className="uppercase tracking-wider"
                        >
                          Retry Loading Contact
                        </Button>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#121714] text-[#00e09e]">
                      <Lock className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white">Apply to Unlock Contact</h3>
                      <p className="text-xs text-[#8f9a94] leading-relaxed">
                        Private salon phone and SMS details remain protected until your application
                        is confirmed.
                      </p>
                    </div>
                  </div>

                  {error && (
                    <p role="alert" className="text-xs text-red-400">
                      {error}
                    </p>
                  )}

                  <Button
                    fullWidth
                    size="lg"
                    loading={applying}
                    onClick={handleApply}
                    className="uppercase tracking-wider"
                  >
                    {job.urgency === 'emergency' && <Zap className="h-4 w-4" />}
                    Apply &amp; Unlock Contact
                  </Button>

                  <div className="flex items-center gap-2 pt-2 border-t border-white/8 text-[11px] text-[#7c8782]">
                    <ShieldCheck className="h-4 w-4 text-[#00e09e] shrink-0" />
                    <span>Free to apply · Protected by Style Expert privacy rules</span>
                  </div>
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}
