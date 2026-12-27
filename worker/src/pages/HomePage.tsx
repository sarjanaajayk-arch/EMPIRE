import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BadgeCheck,
  ChevronRight,
  Clock,
  Radio,
  Search,
  SlidersHorizontal,
  Sparkles,
  Store,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { availabilityService, jobService } from '../services/api';
import type { AvailabilityBroadcast, BroadcastResponse, SalonPublicProfile } from '../types';
import { isSalonOpenNow } from '../utils/matching';
import {
  DEMO_SALON_PROFILES,
  getDemoPreviewEnabled,
  isDemoSalonOrOwner,
  isDemoSalonSaved,
  setDemoPreviewEnabled,
  toggleDemoSavedSalon,
} from '../utils/demoPreview';
import { AppShell } from '../components/layout/AppShell';
import { Card } from '../components/ui/Card';
import { SalonDayNightBanner } from '../components/home/SalonDayNightBanner';
import { SalonFeedCard } from '../components/home/SalonFeedCard';

type SalonFeedItem = SalonPublicProfile & { isSaved: boolean };

export function HomePage() {
  const { worker, showToast } = useAuth();
  const navigate = useNavigate();

  const [salons, setSalons] = useState<SalonFeedItem[]>([]);
  const [availability, setAvailability] = useState<AvailabilityBroadcast | null>(null);
  const [broadcastResponses, setBroadcastResponses] = useState<BroadcastResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingSalonId, setSavingSalonId] = useState<string | null>(null);

  const [demoEnabled, setDemoEnabled] = useState<boolean>(() => getDemoPreviewEnabled());
  const [demoSaveVersion, setDemoSaveVersion] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [openNowOnly, setOpenNowOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [selectedService, setSelectedService] = useState<string>('');
  const [maxDistance, setMaxDistance] = useState<number>(20);
  const [showDistanceSlider, setShowDistanceSlider] = useState(false);

  const loadData = useCallback(async () => {
    if (!worker) return;
    setLoading(true);
    setError(null);
    try {
      const [salonFeed, activeAvail, responses] = await Promise.all([
        jobService.listSalonFeed(worker),
        availabilityService.getAvailability(worker.id),
        availabilityService.listResponses(worker.id).catch(() => []),
      ]);
      setSalons(salonFeed);
      setAvailability(activeAvail);
      setBroadcastResponses(responses);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load salon profiles right now.');
    } finally {
      setLoading(false);
    }
  }, [worker]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Combine real Firestore salons with temporary demo salon cards only when Demo Data is enabled
  const combinedSalons = useMemo<SalonFeedItem[]>(() => {
    void demoSaveVersion;
    if (!demoEnabled) return salons;
    const realIds = new Set(salons.map((s) => s.salonId));
    const demoItems: SalonFeedItem[] = DEMO_SALON_PROFILES.filter(
      (d) => !realIds.has(d.salonId),
    ).map((d) => ({
      ...d,
      isSaved: isDemoSalonSaved(d.salonId),
    }));
    return [...salons, ...demoItems];
  }, [salons, demoEnabled, demoSaveVersion]);

  // Surface top unique services dynamically from the loaded salon owner profiles
  const availableServices = useMemo(() => {
    const counts = new Map<string, number>();
    for (const salon of combinedSalons) {
      for (const svc of salon.services) {
        const clean = svc.trim();
        if (!clean) continue;
        counts.set(clean, (counts.get(clean) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 6)
      .map(([name]) => name);
  }, [combinedSalons]);

  const filteredSalons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const svcFilter = selectedService.trim().toLowerCase();

    return combinedSalons.filter((salon) => {
      if (openNowOnly && isSalonOpenNow(salon.workingHoursLabel) !== true) return false;
      if (verifiedOnly && !salon.verifiedBusiness) return false;
      if (maxDistance < 20 && salon.distanceKm !== undefined && salon.distanceKm > maxDistance) {
        return false;
      }
      if (
        svcFilter &&
        !salon.services.some((s) => s.trim().toLowerCase() === svcFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        salon.salonName.toLowerCase().includes(q) ||
        salon.ownerName.toLowerCase().includes(q) ||
        salon.area.toLowerCase().includes(q) ||
        salon.address.toLowerCase().includes(q) ||
        salon.services.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [combinedSalons, maxDistance, openNowOnly, searchQuery, selectedService, verifiedOnly]);

  const hasActiveFilters = Boolean(
    searchQuery || openNowOnly || verifiedOnly || selectedService || maxDistance < 20,
  );

  const handleResetFilters = () => {
    setSearchQuery('');
    setOpenNowOnly(false);
    setVerifiedOnly(false);
    setSelectedService('');
    setMaxDistance(20);
  };

  const handleToggleDemo = () => {
    const next = !demoEnabled;
    setDemoEnabled(next);
    setDemoPreviewEnabled(next);
    setDemoSaveVersion((v) => v + 1);
    showToast(
      next
        ? 'Showing sample salon profiles for preview.'
        : 'Demo preview turned off. Showing live salon profiles only.',
      'info',
    );
  };

  const handleToggleSaveSalon = async (salon: SalonPublicProfile) => {
    if (!worker || savingSalonId) return;
    if (isDemoSalonOrOwner(salon.salonId) || isDemoSalonOrOwner(salon.ownerId)) {
      const saved = toggleDemoSavedSalon(salon.salonId);
      setDemoSaveVersion((v) => v + 1);
      showToast(saved ? 'Saved to Activity → Saved.' : 'Removed from saved salons.', 'info');
      return;
    }

    setSavingSalonId(salon.salonId);
    try {
      const saved = await jobService.toggleSaveSalon(worker.id, salon.salonId, salon.ownerId);
      setSalons((prev) =>
        prev.map((s) => (s.salonId === salon.salonId ? { ...s, isSaved: saved } : s)),
      );
      showToast(saved ? 'Saved to Activity → Saved.' : 'Removed from saved salons.', 'info');
    } catch {
      showToast('Could not update saved salon.', 'error');
    } finally {
      setSavingSalonId(null);
    }
  };

  const handleOpenSalonProfile = (salon: SalonPublicProfile) => {
    navigate(`/owner-profile/${salon.ownerId}?salonId=${encodeURIComponent(salon.salonId)}`);
  };

  const isAvailActive = availability
    ? availability.status === 'active'
    : Boolean(worker?.availabilityActive);

  return (
    <AppShell showHomeHeader>
      <div className="space-y-5">
        {/* Search Bar tailored strictly to Salon Profiles */}
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7c8782]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search salon name, owner, area, or service..."
            aria-label="Search salon profiles"
            className="h-12 w-full rounded-xl border border-white/10 bg-[#0d110f] pl-11 pr-4 text-sm text-[#f2f5f3] placeholder-[#6c7772] transition-colors focus:border-[#00e09e] focus:outline-none"
          />
        </div>

        {/* Smooth Day-to-Night Animated Salon Banner */}
        <SalonDayNightBanner
          isAvailActive={isAvailActive}
          matchedSalonCount={availability?.matchedSalonCount ?? 0}
          onAction={() =>
            navigate(
              isAvailActive
                ? '/worker/activity?tab=availability#responses'
                : '/worker/activity?tab=availability',
            )
          }
        />

        {/* Active Availability Broadcast Quick Card */}
        {availability && availability.status === 'active' && (() => {
          const typeLabel =
            availability.workType === 'urgent'
              ? 'Urgent Shift'
              : availability.workType === 'standard'
                ? 'Standard Shift'
                : 'Open to All';
          const matchingResponsesCount = broadcastResponses.filter(
            (r) =>
              availability.workType === 'any' ||
              r.postType === availability.workType ||
              r.postType === 'any',
          ).length;

          return (
            <div className="classic-shine-card rounded-2xl p-4">
              <button
                type="button"
                onClick={() => navigate('/worker/activity?tab=availability#responses')}
                className="relative z-10 flex w-full items-center justify-between gap-3 text-left"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#00e09e] text-[#041510]">
                    <Clock className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider">
                      <span className="text-[#00e09e]">{typeLabel} Post</span>
                      <span className="text-[#5e6964]">·</span>
                      <span className="text-[#cde6dc] tabular-nums">
                        {matchingResponsesCount}{' '}
                        {matchingResponsesCount === 1 ? 'response' : 'responses'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm font-bold text-white truncate">
                      {availability.selectedSkills.slice(0, 3).join(', ') || 'All Skills'} ·{' '}
                      {availability.radiusKm} km radius
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 text-[#00e09e] shrink-0" />
              </button>
            </div>
          );
        })()}

        {/* Salon Profile Filters (driven strictly by Salon Owner input data) */}
        <section aria-label="Filter salons" className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOpenNowOnly((prev) => !prev)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                openNowOnly
                  ? 'border-[#00e09e] bg-[#00e09e] text-[#041510]'
                  : 'border-white/10 bg-[#101613] text-[#c8d0cc] hover:border-white/25'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  openNowOnly ? 'bg-[#041510]' : 'bg-[#00e09e]'
                }`}
              />
              Open Now
            </button>

            <button
              type="button"
              onClick={() => setVerifiedOnly((prev) => !prev)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                verifiedOnly
                  ? 'border-[#00e09e] bg-[#00e09e] text-[#041510]'
                  : 'border-white/10 bg-[#101613] text-[#c8d0cc] hover:border-white/25'
              }`}
            >
              <BadgeCheck className="h-3.5 w-3.5" />
              Verified
            </button>

            <button
              type="button"
              onClick={() => setShowDistanceSlider((prev) => !prev)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                showDistanceSlider || maxDistance < 20
                  ? 'border-[#00e09e]/50 bg-[#00e09e]/15 text-[#00e09e]'
                  : 'border-white/10 bg-[#101613] text-[#c8d0cc] hover:border-white/25'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Within {maxDistance} km
            </button>

            {availableServices.map((service) => {
              const active = selectedService.toLowerCase() === service.toLowerCase();
              return (
                <button
                  key={service}
                  type="button"
                  onClick={() => setSelectedService(active ? '' : service)}
                  className={`h-9 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'border-[#00e09e]/70 bg-[#00e09e]/15 text-[#6cf2c8]'
                      : 'border-white/10 bg-[#0d1210] text-[#a7b5af] hover:border-white/25 hover:text-white'
                  }`}
                >
                  {service}
                </button>
              );
            })}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="h-9 px-2.5 text-xs font-semibold text-[#8f9a94] hover:text-white"
              >
                Reset
              </button>
            )}
          </div>

          {showDistanceSlider && (
            <div className="rounded-xl border border-white/10 bg-[#0d110f] px-4 py-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#b4beb9]">Maximum distance</span>
                <span className="font-mono font-bold text-[#00e09e] tabular-nums">
                  {maxDistance} km
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={20}
                value={maxDistance}
                onChange={(e) => setMaxDistance(Number(e.target.value))}
                className="emerald-slider w-full"
              />
            </div>
          )}
        </section>

        {/* Salon Profiles Feed Section */}
        <section aria-label="Salon profiles feed" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="text-lg font-extrabold tracking-tight text-white">
                Explore Salons
              </h2>
              <p className="text-xs text-[#8f9d97]">
                Verified salon profiles with real photos, hours, services, and location.
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleToggleDemo}
                className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-[11px] font-semibold transition-colors ${
                  demoEnabled
                    ? 'border-[#00e09e]/65 bg-[#00e09e]/15 text-[#00e09e]'
                    : 'border-white/15 bg-[#0d1210] text-[#a7b5af] hover:border-[#00e09e]/45 hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {demoEnabled ? 'Demo: ON' : 'Demo Data'}
              </button>
              <span className="font-mono text-[11px] font-semibold text-[#00e09e] tabular-nums">
                {filteredSalons.length} {filteredSalons.length === 1 ? 'Salon' : 'Salons'}
              </span>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="overflow-hidden rounded-2xl border border-white/6 bg-[#0b100e]"
                >
                  <div className="flex items-center gap-3 p-4">
                    <div className="h-10 w-10 animate-pulse rounded-full bg-white/8" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-36 animate-pulse rounded bg-white/10" />
                      <div className="h-3 w-24 animate-pulse rounded bg-white/6" />
                    </div>
                  </div>
                  <div className="aspect-[16/10] w-full animate-pulse bg-white/6" />
                  <div className="space-y-3 p-4">
                    <div className="flex gap-2">
                      <div className="h-6 w-16 animate-pulse rounded-lg bg-white/8" />
                      <div className="h-6 w-20 animate-pulse rounded-lg bg-white/8" />
                      <div className="h-6 w-14 animate-pulse rounded-lg bg-white/8" />
                    </div>
                    <div className="h-3.5 w-3/4 animate-pulse rounded bg-white/6" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <Card className="p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-red-400">{error}</p>
              <button
                type="button"
                onClick={loadData}
                className="rounded-xl bg-[#00e09e] px-4 py-2 text-xs font-bold text-[#041510]"
              >
                Try Again
              </button>
            </Card>
          ) : filteredSalons.length === 0 ? (
            <Card className="p-10 text-center space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#00e09e]/25 bg-[#00e09e]/10 text-[#00e09e]">
                <Store className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <p className="text-base font-bold text-white">
                  {hasActiveFilters
                    ? 'No salons match your filters'
                    : 'Salon profiles are onboarding nearby'}
                </p>
                <p className="mx-auto max-w-md text-xs text-[#8f9d97] leading-relaxed">
                  {hasActiveFilters
                    ? 'Try widening your distance or clearing Open Now, Verified, or service filters to browse more salons.'
                    : 'As salon owners publish their photos, working hours, services, and address, their profiles appear right here in your feed.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#00e09e] px-4 text-xs font-bold text-[#041510] hover:bg-[#00c98e]"
                  >
                    Reset Filters
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => navigate('/worker/activity?tab=availability')}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#00e09e] px-4 text-xs font-bold text-[#041510] shadow-[0_0_20px_rgba(0,224,158,0.28)] hover:bg-[#00c98e]"
                    >
                      <Radio className="h-3.5 w-3.5" />
                      Go Live Now
                    </button>
                    {!demoEnabled && (
                      <button
                        type="button"
                        onClick={handleToggleDemo}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/20 bg-[#121815] px-4 text-xs font-semibold text-white hover:border-[#00e09e]/50 hover:text-[#00e09e]"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Preview Demo Salons
                      </button>
                    )}
                  </>
                )}
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredSalons.map((salon, index) => (
                <div
                  key={salon.salonId}
                  className="post-profiles-reveal"
                  style={{ animationDelay: `${Math.min(index, 5) * 60}ms` }}
                >
                  <SalonFeedCard
                    salon={salon}
                    saving={savingSalonId === salon.salonId}
                    onToggleSave={handleToggleSaveSalon}
                    onOpenProfile={handleOpenSalonProfile}
                    activeServiceFilter={selectedService}
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
