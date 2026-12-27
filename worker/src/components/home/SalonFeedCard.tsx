import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Heart,
  MapPin,
  Store,
} from 'lucide-react';
import type { SalonPublicProfile } from '../../types';
import { formatDistance, isSafeImageUrl, isSalonOpenNow } from '../../utils/matching';
import { SalonAvatar } from '../ui/SalonAvatar';
import { SafeImage } from '../ui/SafeImage';

export interface SalonFeedCardProps {
  salon: SalonPublicProfile & { isSaved: boolean };
  saving?: boolean;
  onToggleSave: (salon: SalonPublicProfile) => void;
  onOpenProfile: (salon: SalonPublicProfile) => void;
  /** Highlights matching services when the worker searches or selects a service filter. */
  activeServiceFilter?: string;
}

/**
 * Flagship Home Feed card showcasing strictly public salon owner profile inputs:
 * - Salon Display Name & Verified Owner Account badge
 * - Owner Name (mobile number remains strictly private)
 * - Photos carousel (1–5 uploaded salon photos)
 * - Working Hours with live deterministic Open / Closed indicator
 * - Active Services list
 * - Registered Address & calculated distance
 */
export function SalonFeedCard({
  salon,
  saving = false,
  onToggleSave,
  onOpenProfile,
  activeServiceFilter,
}: SalonFeedCardProps) {
  const photos = useMemo(() => {
    const raw = [salon.imageUrl, ...(salon.galleryUrls || [])].filter(
      (url) => typeof url === 'string' && url.trim().length > 0 && isSafeImageUrl(url),
    );
    return Array.from(new Set(raw));
  }, [salon.imageUrl, salon.galleryUrls]);

  const [photoIndex, setPhotoIndex] = useState(0);
  const safeIndex = photos.length > 0 ? photoIndex % photos.length : 0;
  const openStatus = useMemo(
    () => isSalonOpenNow(salon.workingHoursLabel),
    [salon.workingHoursLabel],
  );

  const visibleServices = salon.services.slice(0, 5);
  const hiddenServicesCount = Math.max(0, salon.services.length - visibleServices.length);

  const handlePrevPhoto = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPhotoIndex((prev) => (prev - 1 + photos.length) % photos.length);
  };

  const handleNextPhoto = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPhotoIndex((prev) => (prev + 1) % photos.length);
  };

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0b100e] transition-all duration-200 hover:border-[#00e09e]/45 hover:shadow-[0_18px_46px_-22px_rgba(0,224,158,0.28)]">
      {/* Top Identity Bar: Salon Avatar, Name, Verified Owner, Save */}
      <div className="flex items-center justify-between gap-3 px-4 py-3.5">
        <button
          type="button"
          onClick={() => onOpenProfile(salon)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none"
        >
          <SalonAvatar name={salon.salonName} imageUrl={photos[0] || ''} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3 className="truncate text-[15px] font-bold tracking-tight text-white group-hover:text-[#00e09e] transition-colors">
                {salon.salonName}
              </h3>
              {salon.verifiedBusiness && (
                <BadgeCheck
                  className="h-4 w-4 shrink-0 text-[#00e09e]"
                  aria-label="Verified salon owner"
                />
              )}
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#8f9d97] truncate">
              <span className="truncate font-medium text-[#b9c6c0]">{salon.area}</span>
              {salon.distanceKm !== undefined && (
                <>
                  <span aria-hidden="true" className="text-[#4c5853]">
                    ·
                  </span>
                  <span className="tabular-nums text-[#00e09e] font-semibold">
                    {formatDistance(salon.distanceKm)}
                  </span>
                </>
              )}
            </p>
          </div>
        </button>

        <button
          type="button"
          disabled={saving}
          aria-label={salon.isSaved ? `Remove ${salon.salonName} from saved` : `Save ${salon.salonName}`}
          aria-pressed={salon.isSaved}
          onClick={(e) => {
            e.stopPropagation();
            onToggleSave(salon);
          }}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-all active:scale-95 disabled:opacity-50 ${
            salon.isSaved
              ? 'border-[#00e09e]/55 bg-[#00e09e]/15 text-[#00e09e]'
              : 'border-white/12 bg-[#121916] text-[#9fb0a8] hover:border-[#00e09e]/45 hover:text-[#00e09e]'
          }`}
        >
          <Heart className={`h-4 w-4 ${salon.isSaved ? 'fill-[#00e09e]' : ''}`} />
        </button>
      </div>

      {/* Interactive Photo Showcase (1–5 uploaded salon photos) */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpenProfile(salon)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenProfile(salon);
          }
        }}
        className="relative aspect-[16/10] w-full cursor-pointer overflow-hidden bg-[#101714] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00e09e]"
      >
        {photos.length > 0 ? (
          <SafeImage
            src={photos[safeIndex]}
            alt={`${salon.salonName} interior photo ${safeIndex + 1}`}
            fallbackType="salon"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#0e1915] via-[#0a120f] to-[#070b09] px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#00e09e]/25 bg-[#00e09e]/10 text-[#00e09e]">
              <Store className="h-6 w-6" />
            </div>
            <p className="text-xs font-medium text-[#8fa19a]">Salon gallery coming soon</p>
          </div>
        )}

        {/* Scrim gradient for readable bottom status/hours */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#050807]/95 via-[#050807]/55 to-transparent"
        />

        {/* Photo counter when multiple photos uploaded */}
        {photos.length > 1 && (
          <>
            <span className="pointer-events-none absolute left-3 top-3 rounded-lg bg-black/65 px-2 py-1 font-mono text-[10px] font-semibold text-white/90 backdrop-blur-md tabular-nums">
              {safeIndex + 1}/{photos.length}
            </span>
            <button
              type="button"
              aria-label="Previous photo"
              onClick={handlePrevPhoto}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 backdrop-blur-md transition-all hover:bg-black/80 hover:border-[#00e09e]/60"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              onClick={handleNextPhoto}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 backdrop-blur-md transition-all hover:bg-black/80 hover:border-[#00e09e]/60"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}

        {/* Bottom overlay: Open status + Working Hours + carousel dots */}
        <div className="absolute inset-x-3.5 bottom-3 flex items-end justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-[#e4ede9]">
            {openStatus !== null && (
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <span
                  className={`h-2 w-2 rounded-full ${
                    openStatus
                      ? 'bg-[#00e09e] shadow-[0_0_8px_rgba(0,224,158,0.85)]'
                      : 'bg-[#8d9994]'
                  }`}
                />
                <span className={openStatus ? 'text-[#6cf2c8]' : 'text-[#b5c1bc]'}>
                  {openStatus ? 'Open now' : 'Closed'}
                </span>
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-[#d4dfda] tabular-nums">
              <Clock className="h-3 w-3 text-[#00e09e]" aria-hidden="true" />
              {salon.workingHoursLabel}
            </span>
          </div>

          {photos.length > 1 && (
            <div className="flex items-center gap-1 shrink-0 pb-0.5" aria-hidden="true">
              {photos.map((_, idx) => (
                <span
                  key={idx}
                  className={`h-1.5 rounded-full transition-all duration-200 ${
                    idx === safeIndex ? 'w-4 bg-[#00e09e]' : 'w-1.5 bg-white/40'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Body: Registered Address & Active Services */}
      <div className="flex flex-1 flex-col justify-between gap-4 p-4">
        <div className="space-y-3">
          {/* Active Services */}
          {visibleServices.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#7ec9b0]">
                Services
              </p>
              <div className="flex flex-wrap gap-1.5">
                {visibleServices.map((service) => {
                  const isHighlighted =
                    Boolean(activeServiceFilter) &&
                    service.toLowerCase() === activeServiceFilter?.toLowerCase();
                  return (
                    <span
                      key={service}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium leading-none transition-colors ${
                        isHighlighted
                          ? 'border-[#00e09e]/70 bg-[#00e09e]/15 text-[#6cf2c8]'
                          : 'border-white/9 bg-[#121916] text-[#cdd8d3]'
                      }`}
                    >
                      {service}
                    </span>
                  );
                })}
                {hiddenServicesCount > 0 && (
                  <span className="rounded-lg border border-white/8 bg-white/[0.03] px-2 py-1 text-[11px] font-semibold text-[#8fa19a] tabular-nums">
                    +{hiddenServicesCount}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Registered Address */}
          <p className="flex items-start gap-2 text-xs text-[#99a7a1] leading-relaxed">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#00e09e]" aria-hidden="true" />
            <span className="line-clamp-2">{salon.address || salon.area}</span>
          </p>
        </div>

        {/* Footer: Owner Identity & Primary CTA */}
        <div className="flex items-center justify-between gap-3 border-t border-white/8 pt-3">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.12em] text-[#6d7a74] font-semibold">
              Owner
            </p>
            <p className="truncate text-xs font-semibold text-[#d9e3df]">{salon.ownerName}</p>
          </div>

          <button
            type="button"
            onClick={() => onOpenProfile(salon)}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#00e09e] px-4 text-xs font-bold text-[#041510] shadow-[0_0_18px_rgba(0,224,158,0.22)] transition-all hover:bg-[#00c98e] active:scale-[0.97]"
          >
            View Profile
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </button>
        </div>
      </div>
    </article>
  );
}
