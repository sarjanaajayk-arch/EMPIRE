import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Heart,
  Image as ImageIcon,
  MapPin,
  Scissors,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { applicationService, jobService } from '../services/api';
import type {
  ContactChannel,
  MatchedJobOpportunity,
  SalonContactSecret,
  SalonPublicProfile,
} from '../types';
import { formatDistance } from '../utils/matching';
import { AppShell } from '../components/layout/AppShell';
import { Card } from '../components/ui/Card';
import { SafeImage } from '../components/ui/SafeImage';
import { SalonAvatar } from '../components/ui/SalonAvatar';
import { TypewriterText } from '../components/ui/TypewriterText';
import { ScissorsContactReveal } from '../components/ui/ScissorsContactReveal';
import {
  getDemoSalonDetails,
  isDemoSalonOrOwner,
  toggleDemoSavedSalon,
} from '../utils/demoPreview';

export function OwnerProfilePage() {
  const { ownerId } = useParams<{ ownerId: string }>();
  const [searchParams] = useSearchParams();
  const preferredSalonId = searchParams.get('salonId') || undefined;
  const navigate = useNavigate();
  const { worker, showToast } = useAuth();

  const [profile, setProfile] = useState<SalonPublicProfile | null>(null);
  const [openJobs, setOpenJobs] = useState<MatchedJobOpportunity[]>([]);
  const [unlockedContact, setUnlockedContact] = useState<SalonContactSecret | undefined>();
  const [unlockedApplicationId, setUnlockedApplicationId] = useState<string | undefined>();
  const [isSaved, setIsSaved] = useState(false);
  const [savingBookmark, setSavingBookmark] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!ownerId || !worker) return;
    if (isDemoSalonOrOwner(ownerId) || isDemoSalonOrOwner(preferredSalonId)) {
      const demo = getDemoSalonDetails(ownerId, preferredSalonId);
      if (demo) {
        setProfile(demo.profile);
        setOpenJobs([]);
        setUnlockedContact(demo.unlockedContact);
        setUnlockedApplicationId(undefined);
        setIsSaved(demo.isSaved);
      } else {
        setProfile(null);
      }
      setLoading(false);
      return;
    }

    let active = true;
    (async () => {
      setLoading(true);
      try {
        const result = await jobService.getSalonPublicProfile(
          ownerId,
          worker.id,
          preferredSalonId,
          worker.primaryLocation,
        );
        if (!active) return;
        if (result) {
          setProfile(result.profile);
          setOpenJobs(result.openJobs.filter((j) => j.status === 'active'));
          setUnlockedContact(result.unlockedContact);
          setUnlockedApplicationId(result.unlockedApplicationId);
          setIsSaved(result.isSaved);
        } else {
          setProfile(null);
        }
      } catch (err) {
        if (active) {
          showToast(
            err instanceof Error ? err.message : 'Unable to load salon profile right now.',
            'error',
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [ownerId, preferredSalonId, worker, showToast]);

  const photos = useMemo(() => {
    if (!profile) return [];
    const urls = [profile.imageUrl, ...(profile.galleryUrls || [])]
      .map((u) => (u || '').trim())
      .filter(Boolean);
    return Array.from(new Set(urls));
  }, [profile]);

  const handleToggleSave = async () => {
    if (!worker || !profile || savingBookmark) return;
    if (isDemoSalonOrOwner(profile.salonId)) {
      const next = toggleDemoSavedSalon(profile.salonId);
      setIsSaved(next);
      showToast(
        next ? 'Demo salon saved to Your Activity → Saved.' : 'Removed from saved salons.',
        next ? 'success' : 'info',
      );
      return;
    }
    setSavingBookmark(true);
    try {
      const next = await jobService.toggleSaveSalon(worker.id, profile.salonId, profile.ownerId);
      setIsSaved(next);
      showToast(
        next ? 'Salon profile saved to Your Activity → Saved.' : 'Removed from saved salons.',
        next ? 'success' : 'info',
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not update saved salons.',
        'error',
      );
    } finally {
      setSavingBookmark(false);
    }
  };

  const handleContactAction = useCallback(
    (channel: ContactChannel) => {
      if (!worker || !unlockedApplicationId) return;
      applicationService
        .logContactAction({
          workerId: worker.id,
          applicationId: unlockedApplicationId,
          channel,
        })
        .catch(() => {
          // Non-blocking audit log
        });
    },
    [worker, unlockedApplicationId],
  );

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/worker/activity?tab=availability');
    }
  };

  return (
    <AppShell>
      {/* Fullscreen photo preview lightbox */}
      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Salon photo preview"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            aria-label="Close photo preview"
            onClick={() => setLightboxUrl(null)}
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white hover:border-[#00e09e]"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt={profile?.salonName || 'Salon photo'}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-full rounded-2xl object-contain border border-white/10"
          />
        </div>
      )}

      <div className="mx-auto max-w-3xl space-y-5">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9aa5a0] transition-colors hover:text-[#00e09e]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        {loading ? (
          <div className="h-80 animate-pulse rounded-2xl bg-[#0d110f]" />
        ) : !profile ? (
          <Card className="p-8 text-center space-y-3">
            <p className="text-base font-bold text-white">Salon profile not found</p>
            <Link
              to="/worker/activity?tab=availability"
              className="inline-flex h-10 items-center rounded-xl bg-[#00e09e] px-5 text-xs font-bold text-[#041510]"
            >
              Back to Activity
            </Link>
          </Card>
        ) : (
          <>
            {/* Centered editorial salon hero card matching video frame 00:11 */}
            <Card className="px-5 py-8 sm:px-8 sm:py-10 text-center space-y-6 border-white/10 bg-[#090d0b]">
              <div className="flex flex-col items-center gap-4">
                <SalonAvatar name={profile.salonName} imageUrl={profile.imageUrl} size="lg" />

                <div className="space-y-2 max-w-xl">
                  {profile.verifiedBusiness && (
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00e09e]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Verified Salon</span>
                    </div>
                  )}

                  <h1 className="text-3xl sm:text-4xl leading-tight text-white">
                    <TypewriterText text={profile.salonName} speedMs={46} />
                  </h1>

                  <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#a6b1ac]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[#00e09e]" />
                      {profile.area || 'Area listed on inquiry'}
                      {profile.distanceKm !== undefined && ` · ${formatDistance(profile.distanceKm)}`}
                    </span>
                    <span className="hidden sm:inline text-[#4c5752]">·</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-[#00e09e]" />
                      Open {profile.workingHoursLabel}
                    </span>
                  </p>
                </div>

                {/* Action Row: Save Profile + View Contacts (with scissors snip reveal!) */}
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={savingBookmark}
                    onClick={handleToggleSave}
                    className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-4 text-xs font-semibold transition-all active:scale-[0.98] disabled:opacity-60 ${
                      isSaved
                        ? 'border-[#00e09e]/60 bg-[#00e09e]/12 text-[#00e09e]'
                        : 'border-white/25 bg-transparent text-white hover:border-[#00e09e]/60 hover:text-[#00e09e]'
                    }`}
                  >
                    <Heart className={`h-3.5 w-3.5 ${isSaved ? 'fill-[#00e09e]' : ''}`} />
                    {isSaved ? 'Saved' : 'Save'}
                  </button>

                  <ScissorsContactReveal
                    salonName={profile.salonName}
                    label="View Contacts"
                    contactPhone={unlockedContact?.phoneNumber}
                    smsNumber={unlockedContact?.smsNumber}
                    firstOpenJobId={openJobs[0]?.id}
                    onContactAction={handleContactAction}
                    align="center"
                  />
                </div>
              </div>

              {/* Required Skills strip */}
              {profile.services.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2 text-xs">
                  <span className="font-semibold text-[#00e09e]">Required Skills :</span>
                  {profile.services.map((service) => (
                    <span
                      key={service}
                      className="rounded-lg border border-white/10 bg-[#121815] px-3 py-1.5 text-[11px] font-medium text-[#d4ded9]"
                    >
                      {service}
                    </span>
                  ))}
                </div>
              )}
            </Card>

            {/* Salon Photos Gallery */}
            <Card className="p-5 sm:p-6 space-y-3.5">
              <div className="flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-[#00e09e]" />
                <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#9aa5a0]">
                  Salon Photos ({photos.length})
                </h2>
              </div>

              {photos.length === 0 ? (
                <div className="rounded-xl border border-white/8 bg-[#101613] px-4 py-8 text-center space-y-1.5">
                  <Scissors className="mx-auto h-5 w-5 text-[#00e09e]/70" />
                  <p className="text-xs text-[#8f9a94]">
                    No salon photos uploaded yet. Check back after the owner adds shop photos.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {photos.map((url, idx) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() => setLightboxUrl(url)}
                      className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-white/10 bg-[#101613] focus:outline-none focus:ring-2 focus:ring-[#00e09e]"
                    >
                      <SafeImage
                        src={url}
                        alt={`${profile.salonName} photo ${idx + 1}`}
                        fallbackType="salon"
                        className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                      />
                    </button>
                  ))}
                </div>
              )}
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
