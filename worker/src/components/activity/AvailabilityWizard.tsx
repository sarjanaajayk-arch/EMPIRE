import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  LocateFixed,
  MapPin,
  Pencil,
  Plus,
  Radio,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { availabilityService, jobService } from '../../services/api';
import {
  BEAUTY_SKILL_CATEGORIES,
  HYDERABAD_POPULAR_AREAS,
  RADIUS_MAX_KM,
  RADIUS_MIN_KM,
} from '../../constants/skills';
import type {
  AvailabilityBroadcast,
  BroadcastResponse,
  BroadcastResponseStatus,
  GeoCoordinates,
  MatchedJobOpportunity,
  SalonPublicProfile,
} from '../../types';
import {
  filterBroadcastResponsesByPostType,
  matchesBroadcastWorkType,
} from '../../utils/domain';
import {
  formatDistance,
  formatRelativeTime,
  formatTime12Hour,
  getRemainingLabel,
  partsToTime24,
  time24ToParts,
  type TimeParts12,
} from '../../utils/matching';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Stepper } from '../ui/Stepper';
import { WorkingRadiusDial } from '../ui/WorkingRadiusDial';
import { GoLiveLaunchOverlay } from './GoLiveLaunchOverlay';
import { SalonAvatar } from '../ui/SalonAvatar';
import { TypewriterText } from '../ui/TypewriterText';
import {
  DEMO_SALON_PROFILES,
  getDemoPreviewEnabled,
  getDemoResponses,
  resetDemoResponseStatus,
  setDemoPreviewEnabled,
  setDemoResponseStatus,
} from '../../utils/demoPreview';

const WIZARD_STEPS = [
  { step: 1, label: 'Type' },
  { step: 2, label: 'Skills' },
  { step: 3, label: 'Timing' },
  { step: 4, label: 'Areas' },
  { step: 5, label: 'Review' },
  { step: 6, label: 'Live' },
];

const WORK_TYPE_LABELS: Record<AvailabilityBroadcast['workType'], string> = {
  urgent: 'Urgent Shift',
  standard: 'Standard Shift',
  any: 'Open to All',
};

function Time12Picker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (next24: string) => void;
}) {
  const parts = time24ToParts(value);
  const update = (patch: Partial<TimeParts12>) => {
    onChange(partsToTime24({ ...parts, ...patch }));
  };

  return (
    <div className="rounded-xl border border-white/10 bg-[#121714] p-3.5 space-y-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#98a39e]">{label}</p>
      <div className="flex items-center gap-2">
        <select
          aria-label={`${label} hour`}
          value={parts.hour}
          onChange={(e) => update({ hour: Number(e.target.value) })}
          className="h-10 flex-1 rounded-lg border border-white/10 bg-[#080c0a] px-2 text-center font-mono text-xs font-bold text-white tabular-nums focus:border-[#00e09e] focus:outline-none"
        >
          {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
            <option key={h} value={h}>
              {String(h).padStart(2, '0')} HR
            </option>
          ))}
        </select>
        <span className="font-mono text-[#7c8782]">:</span>
        <select
          aria-label={`${label} minute`}
          value={parts.minute}
          onChange={(e) => update({ minute: Number(e.target.value) })}
          className="h-10 flex-1 rounded-lg border border-white/10 bg-[#080c0a] px-2 text-center font-mono text-xs font-bold text-white tabular-nums focus:border-[#00e09e] focus:outline-none"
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
            onClick={() => update({ period })}
            className={`h-9 rounded-lg text-xs font-bold transition-colors ${
              parts.period === period
                ? 'bg-[#00e09e] text-[#041510]'
                : 'bg-[#080c0a] text-[#8f9a94] hover:text-white'
            }`}
          >
            {period}
          </button>
        ))}
      </div>
    </div>
  );
}

export function AvailabilityWizard() {
  const { worker, refreshWorker, showToast, triggerLocalAlert } = useAuth();
  const navigate = useNavigate();

  const [broadcast, setBroadcast] = useState<AvailabilityBroadcast | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<'empty' | 'live' | 'wizard'>('empty');
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [previewMatches, setPreviewMatches] = useState<MatchedJobOpportunity[]>([]);
  const [nearbySalons, setNearbySalons] = useState<SalonPublicProfile[]>([]);
  const [responses, setResponses] = useState<BroadcastResponse[]>([]);
  const [responsesFilterMode, setResponsesFilterMode] = useState<'current_type' | 'all'>('current_type');
  const [updatingResponseId, setUpdatingResponseId] = useState<string | null>(null);
  const [locatingAddress, setLocatingAddress] = useState(false);
  const [demoEnabled, setDemoEnabled] = useState<boolean>(() => getDemoPreviewEnabled());
  const [demoVersion, setDemoVersion] = useState(0);
  const [showPostDetails, setShowPostDetails] = useState(false);
  const [localDecision, setLocalDecision] = useState<'accepted' | 'declined' | null>(null);
  const [launchOverlay, setLaunchOverlay] = useState<{
    stage: 'broadcasting' | 'success';
    matchedSalonCount?: number;
  } | null>(null);

  // 6-step wizard state
  const [workType, setWorkType] = useState<AvailabilityBroadcast['workType']>('any');
  const [selectedSkills, setSelectedSkills] = useState<string[]>(worker?.skills ?? []);
  const [customSkill, setCustomSkill] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('20:00');
  const [durationLabel, setDurationLabel] = useState('Full Day (10 hrs)');
  const [location, setLocation] = useState<GeoCoordinates>(
    worker?.primaryLocation ?? { lat: 17.4126, lng: 78.4482 },
  );
  const [address, setAddress] = useState(worker?.primaryAddress || 'Banjara Hills, Hyderabad');
  const [preferredAreas, setPreferredAreas] = useState<string[]>([]);
  const [manualAreaInput, setManualAreaInput] = useState('');
  const [radiusKm, setRadiusKm] = useState(worker?.radiusKm ?? 10);
  const [notes, setNotes] = useState('');

  const loadAvailability = async (activeWorker: NonNullable<typeof worker>) => {
    setLoading(true);
    setLoadError(null);
    try {
      const [availResult, jobsResult, responsesResult] = await Promise.allSettled([
        availabilityService.getAvailability(activeWorker.id),
        jobService.listMatchedJobs(activeWorker),
        availabilityService.listResponses(activeWorker.id),
      ]);

      if (availResult.status === 'rejected') {
        const reason = availResult.reason;
        setLoadError(
          reason instanceof Error
            ? reason.message
            : 'Unable to load your availability right now.',
        );
        return;
      }

      const saved = availResult.value;
      const areasForQuery = saved?.preferredAreas?.length
        ? saved.preferredAreas
        : activeWorker.workZones.map((z) => z.label);
      const radiusForQuery = saved?.radiusKm ?? activeWorker.radiusKm ?? 10;

      if (saved) {
        setBroadcast(saved);
        setWorkType(
          saved.workType === 'urgent' || saved.workType === 'standard' ? saved.workType : 'any',
        );
        setSelectedSkills(saved.selectedSkills);
        setStartDate(saved.shiftWindow.startDate);
        setStartTime(saved.shiftWindow.startTime);
        setEndTime(saved.shiftWindow.endTime);
        setDurationLabel(saved.shiftWindow.durationLabel);
        setLocation(saved.location);
        setAddress(saved.address);
        setPreferredAreas(areasForQuery);
        setRadiusKm(radiusForQuery);
        setNotes(saved.notes);
        setMode('live');
      } else {
        setBroadcast(null);
        setSelectedSkills(activeWorker.skills);
        setPreferredAreas(activeWorker.workZones.map((z) => z.label));
        setMode('empty');
      }

      if (jobsResult.status === 'fulfilled') {
        setPreviewMatches(jobsResult.value.filter((j) => j.status === 'active'));
      } else {
        setPreviewMatches([]);
      }

      if (responsesResult.status === 'fulfilled') {
        setResponses(responsesResult.value);
      } else {
        setResponses([]);
      }

      try {
        const fetchedSalons = await jobService.listMatchingSalons(
          activeWorker,
          areasForQuery,
          radiusForQuery,
        );
        setNearbySalons(fetchedSalons);
      } catch {
        setNearbySalons([]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!worker) return;
    loadAvailability(worker);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worker?.id]);

  useEffect(() => {
    if (loading || mode !== 'live' || typeof window === 'undefined') return;
    if (window.location.hash === '#responses') {
      document.getElementById('responses')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [loading, mode]);

  const activeFilterType = mode === 'live' && broadcast ? broadcast.workType : workType;
  const activeFilterSkills = mode === 'live' && broadcast ? broadcast.selectedSkills : selectedSkills;
  const activeFilterRadius = mode === 'live' && broadcast ? broadcast.radiusKm : radiusKm;

  const matchingSalons = previewMatches.filter((job) => {
    const typeOk = matchesBroadcastWorkType(activeFilterType, job.urgency);
    const skillOk =
      activeFilterSkills.length === 0 ||
      job.requiredSkills.some((rs) =>
        activeFilterSkills.some((s) => s.toLowerCase() === rs.toLowerCase()),
      );
    return typeOk && skillOk && job.distanceKm <= activeFilterRadius;
  });

  // Deduplicated resultant salon shops from real Firestore `salons`, matching jobs, and responses
  const resultantSalons = useMemo<SalonPublicProfile[]>(() => {
    const byId = new Map<string, SalonPublicProfile>();
    for (const s of nearbySalons) {
      byId.set(s.salonId, s);
    }
    for (const job of matchingSalons) {
      if (!byId.has(job.salonId)) {
        byId.set(job.salonId, {
          ownerId: job.ownerId,
          salonId: job.salonId,
          ownerName: 'Salon Owner',
          salonName: job.salonName,
          area: job.area,
          address: job.address,
          imageUrl: job.salonImageUrl || '',
          galleryUrls: [],
          workingHoursLabel: `${formatTime12Hour(job.shiftStartTime)} – ${formatTime12Hour(job.shiftEndTime)}`,
          services: job.requiredSkills,
          about: '',
          verifiedBusiness: Boolean(job.verifiedBusiness),
          activeJobsCount: 1,
          distanceKm: job.distanceKm,
        });
      }
    }
    for (const res of responses) {
      if (!byId.has(res.salonId)) {
        byId.set(res.salonId, {
          ownerId: res.ownerId,
          salonId: res.salonId,
          ownerName: 'Salon Owner',
          salonName: res.salonName,
          area: res.area,
          address: res.area,
          imageUrl: res.salonImageUrl || '',
          galleryUrls: [],
          workingHoursLabel:
            res.shiftStartTime && res.shiftEndTime
              ? `${formatTime12Hour(res.shiftStartTime)} – ${formatTime12Hour(res.shiftEndTime)}`
              : '10:00 AM – 09:00 PM',
          services: res.matchedSkills,
          about: '',
          verifiedBusiness: false,
          activeJobsCount: res.jobId ? 1 : 0,
        });
      }
    }
    return Array.from(byId.values());
  }, [nearbySalons, matchingSalons, responses]);

  const handleToggleDemoPreview = () => {
    const next = !demoEnabled;
    setDemoEnabled(next);
    setDemoPreviewEnabled(next);
    setLocalDecision(null);
    if (!next) {
      resetDemoResponseStatus();
    }
    setDemoVersion((v) => v + 1);
    if (next) {
      triggerLocalAlert({
        title: 'Salon Match: Velvet Crown Studio',
        message:
          'Velvet Crown Studio matched your availability post (Gachibowli · 2.4 km away). Tap Accept to reveal salon profiles.',
        type: 'availability',
        relatedRoute: '/worker/activity?tab=availability',
        tone: 'success',
      });
    } else {
      showToast('Demo preview turned off. Showing live data only.', 'info');
    }
  };

  const handleRespondToOffer = async (
    responseId: string,
    nextStatus: Exclude<BroadcastResponseStatus, 'pending'>,
  ) => {
    if (!worker) return;
    if (responseId.startsWith('demo_response_')) {
      setDemoResponseStatus(nextStatus);
      setDemoVersion((v) => v + 1);
      showToast(
        nextStatus === 'accepted'
          ? 'Demo response accepted! Post Track updated to Accepted.'
          : 'Demo response declined.',
        nextStatus === 'accepted' ? 'success' : 'info',
      );
      return;
    }
    setUpdatingResponseId(responseId);
    try {
      const updated = await availabilityService.respondToBroadcastOffer(
        worker.id,
        responseId,
        nextStatus,
      );
      setResponses((prev) => prev.map((r) => (r.id === responseId ? updated : r)));
      showToast(
        nextStatus === 'accepted'
          ? 'Response accepted! Open the job to connect with the salon.'
          : nextStatus === 'declined'
            ? 'Response declined.'
            : 'Marked as viewed.',
        nextStatus === 'accepted' ? 'success' : 'info',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update response.', 'error');
    } finally {
      setUpdatingResponseId(null);
    }
  };

  const handleToggleSkill = (skill: string) => {
    setSelectedSkills((prev) =>
      prev.includes(skill) ? prev.filter((item) => item !== skill) : [...prev, skill],
    );
  };

  const handleAddCustomSkill = () => {
    const clean = customSkill.trim();
    if (!clean) return;
    if (!selectedSkills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setSelectedSkills((prev) => [...prev, clean]);
    }
    setCustomSkill('');
  };

  const handleToggleArea = (areaName: string) => {
    const clean = areaName.trim();
    if (!clean) return;
    setPreferredAreas((prev) =>
      prev.some((a) => a.toLowerCase() === clean.toLowerCase())
        ? prev.filter((a) => a.toLowerCase() !== clean.toLowerCase())
        : [...prev, clean],
    );
  };

  const handleAddManualArea = () => {
    const clean = manualAreaInput.trim();
    if (!clean) return;
    if (!preferredAreas.some((a) => a.toLowerCase() === clean.toLowerCase())) {
      setPreferredAreas((prev) => [...prev, clean]);
    }
    setManualAreaInput('');
  };

  const startFreshWizard = () => {
    setWorkType('any');
    setSelectedSkills(worker?.skills ?? []);
    setPreferredAreas(worker?.workZones.map((z) => z.label) ?? []);
    setStartDate(new Date().toISOString().slice(0, 10));
    setStartTime('10:00');
    setEndTime('20:00');
    setDurationLabel('Full Day (10 hrs)');
    setNotes('');
    setStep(1);
    setMode('wizard');
  };

  const handleRefreshGpsAddress = () => {
    if (!navigator.geolocation) {
      showToast('GPS is not supported in this browser. Type your address manually.', 'info');
      return;
    }
    setLocatingAddress(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextCoords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        let resolvedLabel = 'Current GPS Location';
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${nextCoords.lat}&lon=${nextCoords.lng}`,
          );
          if (res.ok) {
            const data = (await res.json()) as { display_name?: string };
            if (data.display_name) {
              resolvedLabel = data.display_name.split(',').slice(0, 3).join(',').trim();
            }
          }
        } catch {
          // Offline fallback keeping coordinates
        }
        setLocation(nextCoords);
        setAddress(resolvedLabel);
        setLocatingAddress(false);
        showToast('Current address updated.', 'success');
      },
      () => {
        setLocatingAddress(false);
        showToast('Location permission denied. You can edit your address manually.', 'error');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleActivateBroadcast = async () => {
    if (!worker) return;
    if (preferredAreas.length < 3) {
      showToast('Please select at least 3 preferred work areas.', 'error');
      setStep(4);
      return;
    }
    setSaving(true);
    setLaunchOverlay({ stage: 'broadcasting' });
    const startedAt = Date.now();
    try {
      const updated = await availabilityService.saveBroadcast(worker, {
        workType,
        selectedSkills: selectedSkills.length > 0 ? selectedSkills : worker.skills,
        shiftWindow: { startDate, startTime, endTime, durationLabel },
        location,
        address,
        preferredAreas,
        radiusKm,
        notes: notes.trim(),
      });

      const elapsed = Date.now() - startedAt;
      if (elapsed < 850) {
        await new Promise((resolve) => window.setTimeout(resolve, 850 - elapsed));
      }

      setLaunchOverlay({
        stage: 'success',
        matchedSalonCount: updated.matchedSalonCount,
      });

      await new Promise((resolve) => window.setTimeout(resolve, 1150));

      setBroadcast(updated);
      setMode('live');
      setLaunchOverlay(null);
      try {
        const refreshedSalons = await jobService.listMatchingSalons(
          worker,
          preferredAreas,
          radiusKm,
        );
        setNearbySalons(refreshedSalons);
      } catch {
        // Keep existing list if offline
      }
      await refreshWorker();
      showToast('Availability broadcast is now live!', 'success');
    } catch (err) {
      setLaunchOverlay(null);
      showToast(err instanceof Error ? err.message : 'Could not publish availability.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBroadcast = async () => {
    if (!worker) return;
    setSaving(true);
    try {
      await availabilityService.deleteBroadcast(worker.id);
      setBroadcast(null);
      setMode('empty');
      await refreshWorker();
      showToast('Search stopped and availability deleted. Create a new one whenever you are ready.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete availability.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const allPredefinedSet = new Set(
    BEAUTY_SKILL_CATEGORIES.flatMap((g) => g.skills.map((s) => s.toLowerCase())),
  );
  const customSelectedSkills = selectedSkills.filter(
    (s) => !allPredefinedSet.has(s.toLowerCase()),
  );

  if (loading) {
    return <div className="h-72 animate-pulse rounded-2xl bg-[#0d110f]" />;
  }

  if (loadError) {
    return (
      <Card className="p-8 text-center space-y-4">
        <p className="text-sm font-semibold text-red-400">{loadError}</p>
        {worker && (
          <Button size="sm" onClick={() => loadAvailability(worker)}>
            Try Again
          </Button>
        )}
      </Card>
    );
  }

  // Empty state after deleting or before first broadcast
  if (mode === 'empty' || (!broadcast && mode !== 'wizard')) {
    return (
      <Card className="p-10 text-center space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-[#121714] text-[#00e09e]">
          <Radio className="h-6 w-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-extrabold text-white">No Active Availability</h2>
          <p className="mx-auto max-w-sm text-xs text-[#8f9a94] leading-relaxed">
            Your availability list is empty. Create a new broadcast so nearby salons matching your
            skills and areas can discover you.
          </p>
        </div>
        <div className="pt-1">
          <Button size="lg" onClick={startFreshWizard}>
            <Plus className="h-4 w-4" />
            Create New Availability
          </Button>
        </div>
      </Card>
    );
  }

  // Saved availability broadcast card (reflects Active / Paused / Expired accurately)
  if (mode === 'live' && broadcast) {
    const isExpired =
      broadcast.status === 'expired' || new Date(broadcast.expiresAt).getTime() <= Date.now();
    const isPaused = !isExpired && broadcast.status === 'paused';
    const isActive = !isExpired && broadcast.status === 'active';

    // demoVersion triggers recompute when demo response status changes
    void demoVersion;
    const effectiveResponses =
      demoEnabled && worker
        ? [
            ...responses,
            ...getDemoResponses(worker.id, broadcast.id, broadcast.workType),
          ]
        : responses;
    const effectiveSalons = demoEnabled
      ? [
          ...resultantSalons,
          ...DEMO_SALON_PROFILES.filter(
            (ds) => !resultantSalons.some((rs) => rs.salonId === ds.salonId),
          ),
        ]
      : resultantSalons;

    const visibleResponses = filterBroadcastResponsesByPostType(
      effectiveResponses,
      broadcast.workType,
      responsesFilterMode === 'current_type',
    );
    const pendingResponse = visibleResponses.find(
      (r) => r.status === 'pending' || r.status === 'viewed',
    );
    const acceptedResponse = visibleResponses.find((r) => r.status === 'accepted');
    const declinedResponse =
      visibleResponses.length > 0 && visibleResponses.every((r) => r.status === 'declined');

    const hasResponsesOrMatches =
      visibleResponses.length > 0 || effectiveSalons.length > 0;
    const isAccepted = Boolean(acceptedResponse) || localDecision === 'accepted';
    const isDeclined =
      !isAccepted && (declinedResponse || localDecision === 'declined');
    const isAcceptancePending =
      !isAccepted && !isDeclined && (Boolean(pendingResponse) || effectiveSalons.length > 0);

    const handleAcceptStage = () => {
      if (pendingResponse) {
        handleRespondToOffer(pendingResponse.id, 'accepted');
      } else {
        setLocalDecision('accepted');
        showToast('Accepted! Matching salon profiles are now unlocked below.', 'success');
      }
    };

    const handleDeclineStage = () => {
      if (pendingResponse) {
        handleRespondToOffer(pendingResponse.id, 'declined');
      } else {
        setLocalDecision('declined');
        showToast('Match declined.', 'info');
      }
    };

    const handleReplayDemoStage = () => {
      resetDemoResponseStatus();
      setLocalDecision(null);
      setDemoVersion((v) => v + 1);
    };

    const trackSteps: {
      key: string;
      label: string;
      detail: string;
      state: 'done' | 'active' | 'pending' | 'declined';
    }[] = [
      {
        key: 'posted',
        label: 'Posted',
        detail: formatRelativeTime(broadcast.startedAt),
        state: 'done',
      },
      {
        key: 'matching',
        label: isExpired ? 'Ended' : 'Matching',
        detail:
          effectiveSalons.length > 0
            ? `${effectiveSalons.length} ${effectiveSalons.length === 1 ? 'salon' : 'salons'}`
            : isActive
              ? 'Scanning'
              : 'Stopped',
        state:
          hasResponsesOrMatches
            ? 'done'
            : isActive
              ? 'active'
              : 'pending',
      },
      {
        key: 'responses',
        label: 'Responses',
        detail:
          visibleResponses.length > 0
            ? `${visibleResponses.length} ${visibleResponses.length === 1 ? 'reply' : 'replies'}`
            : effectiveSalons.length > 0
              ? 'Ready'
              : 'Waiting',
        state: hasResponsesOrMatches ? 'done' : 'pending',
      },
      {
        key: 'accepted',
        label: 'Accepted',
        detail: isAccepted
          ? 'Confirmed'
          : isDeclined
            ? 'Declined'
            : isAcceptancePending
              ? 'Action needed'
              : 'Pending',
        state: isAccepted
          ? 'done'
          : isDeclined
            ? 'declined'
            : isAcceptancePending
              ? 'active'
              : 'pending',
      },
    ];

    const stageSubtitle = isAccepted
      ? 'Accepted · Viewing matched salon profiles'
      : isDeclined
        ? 'Declined'
        : isAcceptancePending
          ? 'Ready · Accept to view salon profiles'
          : isActive
            ? 'Live and scanning nearby salons'
            : isExpired
              ? 'This post has expired'
              : 'Paused';

    return (
      <div className="space-y-5">
        <div
          id="responses"
          className={`scroll-mt-20 rounded-2xl p-5 sm:p-6 space-y-5 ${
            isActive
              ? 'classic-shine-card'
              : 'border border-white/12 bg-[#0e1411]'
          }`}
        >
          {/* Clean minimal top row: Post made + Expiry + View Details + Demo Data + Delete */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                  isActive
                    ? 'bg-[#00e09e] text-[#041510] shadow-[0_0_20px_rgba(0,224,158,0.55)]'
                    : isPaused
                      ? 'bg-amber-400/20 text-amber-300 border border-amber-400/35'
                      : 'bg-white/8 text-[#8f9a94] border border-white/10'
                }`}
              >
                <Radio className="h-6 w-6" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <h2 className="text-xl font-extrabold text-white truncate">
                  {WORK_TYPE_LABELS[broadcast.workType] || 'Open to All'}
                </h2>
                <p
                  className={`text-xs font-semibold tabular-nums ${
                    isExpired
                      ? 'text-[#8f9a94]'
                      : isPaused
                        ? 'text-amber-300'
                        : 'text-[#8cefd0]'
                  }`}
                >
                  {isExpired ? 'Expired' : getRemainingLabel(broadcast.expiresAt)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleDemoPreview}
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-[11px] font-semibold transition-colors ${
                  demoEnabled
                    ? 'border-[#00e09e]/70 bg-[#00e09e]/15 text-[#00e09e]'
                    : 'border-white/18 bg-[#0b1310] text-[#b4c2bc] hover:border-[#00e09e]/50 hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {demoEnabled ? 'Demo: ON' : 'Demo Data'}
              </button>
              <button
                type="button"
                aria-expanded={showPostDetails}
                onClick={() => setShowPostDetails((prev) => !prev)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/20 bg-[#0b1310] px-3.5 text-xs font-semibold text-white transition-colors hover:border-[#00e09e]/60 hover:text-[#00e09e]"
              >
                View Details
                <ChevronRight
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${
                    showPostDetails ? 'rotate-90 text-[#00e09e]' : ''
                  }`}
                />
              </button>
              <Button
                variant="danger"
                size="sm"
                loading={saving}
                onClick={handleDeleteBroadcast}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </Button>
            </div>
          </div>

          {/* Collapsible Post Details drawer triggered by View Details */}
          {showPostDetails && (
            <div className="post-profiles-reveal relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl border border-[#00e09e]/20 bg-[#070d0a]/85 p-4 text-xs">
              <div className="space-y-1">
                <p className="text-[#7ec9b0] font-semibold uppercase tracking-wider text-[10px]">
                  Skills Broadcast
                </p>
                <p className="font-semibold text-white leading-relaxed">
                  {broadcast.selectedSkills.join(', ')}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-[#7ec9b0] font-semibold uppercase tracking-wider text-[10px]">
                  Shift Timing (12-hr)
                </p>
                <p className="font-semibold text-white tabular-nums">
                  {formatTime12Hour(broadcast.shiftWindow.startTime)} –{' '}
                  {formatTime12Hour(broadcast.shiftWindow.endTime)}
                </p>
                <p className="text-[#9dc2b4]">
                  {broadcast.shiftWindow.startDate} · {broadcast.shiftWindow.durationLabel}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-[#7ec9b0] font-semibold uppercase tracking-wider text-[10px]">
                  Preferred Areas · {broadcast.radiusKm} km
                </p>
                <p className="font-semibold text-white leading-relaxed">
                  {(broadcast.preferredAreas?.length
                    ? broadcast.preferredAreas
                    : [broadcast.address]
                  ).join(', ')}
                </p>
              </div>
              {broadcast.notes && (
                <div className="sm:col-span-3 pt-2 border-t border-white/8 text-[#d8e8e2]">
                  <span className="font-semibold text-[#7ec9b0]">Note: </span>
                  {broadcast.notes}
                </div>
              )}
            </div>
          )}

          {/* Animated completing progress line */}
          <div className="relative z-10 pt-4 border-t border-[#00e09e]/20 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#7ec9b0]">
                Post Track
              </p>
              <p className="text-[11px] font-medium text-[#b8d4c8] tabular-nums">
                {stageSubtitle}
              </p>
            </div>

            <div className="grid grid-cols-4 gap-1.5 sm:gap-3">
              {trackSteps.map((stage, idx) => {
                const isDone = stage.state === 'done';
                const isCurrent = stage.state === 'active';
                const isStageDeclined = stage.state === 'declined';
                const nextStage = trackSteps[idx + 1];
                const segmentDone = isDone && nextStage?.state === 'done';
                const segmentAnimating =
                  isDone && nextStage?.state === 'active';

                return (
                  <div
                    key={`${stage.key}-${stage.state}`}
                    className="relative flex flex-col items-center text-center"
                  >
                    {idx < trackSteps.length - 1 && (
                      <div
                        aria-hidden="true"
                        className="absolute left-[56%] right-[-44%] top-[12px] h-[2.5px] overflow-hidden rounded-full bg-white/12"
                      >
                        {segmentDone && (
                          <div
                            className="post-track-fill h-full w-full rounded-full bg-[#00e09e] shadow-[0_0_8px_rgba(0,224,158,0.65)]"
                            style={{ animationDelay: `${idx * 160}ms` }}
                          />
                        )}
                        {segmentAnimating && (
                          <div className="relative h-full w-full">
                            <div
                              className="post-track-fill h-full w-full rounded-full bg-[#00e09e]/45"
                              style={{ animationDelay: `${idx * 160}ms` }}
                            />
                            <div className="post-track-shimmer absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-transparent via-[#7effd6] to-transparent" />
                          </div>
                        )}
                      </div>
                    )}

                    <div
                      className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full border transition-all duration-300 ${
                        isDone
                          ? 'border-[#00e09e] bg-[#00e09e] text-[#041510] shadow-[0_0_14px_rgba(0,224,158,0.65)]'
                          : isCurrent
                            ? 'border-[#00e09e] bg-[#07261b] text-[#00e09e] shadow-[0_0_14px_rgba(0,224,158,0.5)]'
                            : isStageDeclined
                              ? 'border-red-400/70 bg-red-500/15 text-red-400'
                              : 'border-white/20 bg-[#0d1411] text-[#6d7a74]'
                      }`}
                    >
                      {isDone ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : isCurrent ? (
                        <span className="h-2 w-2 rounded-full bg-[#00e09e] animate-pulse" />
                      ) : isStageDeclined ? (
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-white/25" />
                      )}
                    </div>
                    <p
                      className={`mt-1.5 text-[10px] sm:text-[11px] font-bold ${
                        isDone || isCurrent
                          ? 'text-white'
                          : isStageDeclined
                            ? 'text-red-300'
                            : 'text-[#7c8782]'
                      }`}
                    >
                      {stage.label}
                    </p>
                    <p className="text-[10px] text-[#97afa5] truncate max-w-full tabular-nums">
                      {stage.detail}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Acceptance Pending Stage: Accept / Decline buttons gate the salon profiles */}
          {isAcceptancePending && (
            <div className="post-profiles-reveal relative z-10 rounded-xl border border-[#00e09e]/30 bg-[#070d0a]/90 p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 min-w-0 flex-1">
                <p className="text-xs font-bold text-white">
                  {pendingResponse
                    ? `${pendingResponse.salonName} responded to your post`
                    : `${effectiveSalons.length} matching salon ${
                        effectiveSalons.length === 1 ? 'profile is' : 'profiles are'
                      } ready`}
                </p>
                <p className="text-xs text-[#9cb0a8]">
                  {pendingResponse?.message
                    ? pendingResponse.message
                    : 'Choose Accept to unlock and view the matching salon profiles.'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                <Button
                  size="sm"
                  loading={
                    Boolean(pendingResponse && updatingResponseId === pendingResponse.id)
                  }
                  onClick={handleAcceptStage}
                  className="flex-1 sm:flex-none"
                >
                  Accept
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  loading={
                    Boolean(pendingResponse && updatingResponseId === pendingResponse.id)
                  }
                  onClick={handleDeclineStage}
                  className="flex-1 sm:flex-none"
                >
                  Decline
                </Button>
              </div>
            </div>
          )}

          {/* Declined State */}
          {isDeclined && (
            <div className="post-profiles-reveal relative z-10 rounded-xl border border-red-500/25 bg-red-500/8 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <p className="text-red-300 font-medium">
                You declined this match. Salon profiles remain hidden.
              </p>
              {(demoEnabled || !pendingResponse) && (
                <button
                  type="button"
                  onClick={handleReplayDemoStage}
                  className="font-semibold text-[#00e09e] hover:underline"
                >
                  Review Again
                </button>
              )}
            </div>
          )}

          {/* Matching Salon Profiles — revealed ONLY after clicking Accept */}
          {isAccepted && effectiveSalons.length > 0 && (
            <div className="post-profiles-reveal relative z-10 pt-4 border-t border-[#00e09e]/20 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#00e09e]">
                  Matching Salon Profiles ({effectiveSalons.length})
                </p>
                {demoEnabled && (
                  <button
                    type="button"
                    onClick={handleReplayDemoStage}
                    className="text-[10px] font-medium text-amber-300/90 hover:text-amber-200 underline underline-offset-2"
                  >
                    Replay Accept Animation
                  </button>
                )}
              </div>
              <div className="space-y-2.5">
                {effectiveSalons.map((salon, index) => (
                  <div
                    key={salon.salonId}
                    className="rounded-xl border border-white/10 bg-[#070d0a]/90 p-3.5 sm:p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:border-[#00e09e]/45 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <SalonAvatar name={salon.salonName} imageUrl={salon.imageUrl} />
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-base sm:text-lg leading-tight text-white truncate">
                          <TypewriterText
                            text={salon.salonName}
                            speedMs={40}
                            delayMs={index * 140}
                          />
                        </p>
                        <p className="flex flex-wrap items-center gap-x-2 text-xs text-[#98aba3]">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3 text-[#00e09e]" />
                            {salon.area}
                          </span>
                          {salon.distanceKm !== undefined && (
                            <span className="tabular-nums text-[#7c8782]">
                              · {formatDistance(salon.distanceKm)}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/owner-profile/${salon.ownerId}?salonId=${encodeURIComponent(salon.salonId)}`,
                        )
                      }
                      className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl bg-[#00e09e] px-4 text-xs font-bold text-[#041510] shadow-[0_0_16px_rgba(0,224,158,0.28)] transition-all hover:bg-[#00c98e] active:scale-[0.97] w-full sm:w-auto"
                    >
                      View Details
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {launchOverlay && (
        <GoLiveLaunchOverlay
          stage={launchOverlay.stage}
          radiusKm={radiusKm}
          workTypeLabel={WORK_TYPE_LABELS[workType]}
          matchedSalonCount={launchOverlay.matchedSalonCount}
        />
      )}
      <Card className="p-5 sm:p-6 space-y-6">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00e09e]">
              Availability Setup · Step {step} of 6
            </p>
            <h2 className="mt-1 text-lg font-extrabold text-white">
              {step === 1 && 'Choose availability type'}
              {step === 2 && 'Select skills for this shift'}
              {step === 3 && 'Set date and timing (12-hour)'}
              {step === 4 && 'Preferred work areas & radius'}
              {step === 5 && 'Review all details & matching salons'}
              {step === 6 && 'Preview & publish live card'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setMode(broadcast ? 'live' : 'empty')}
            className="text-xs font-semibold text-[#8f9a94] hover:text-white"
          >
            Cancel
          </button>
        </div>
        <Stepper steps={WIZARD_STEPS} currentStep={step} compact />
      </div>

      {/* Step 1: Removed Temporary & Permanent */}
      {step === 1 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(
            [
              {
                id: 'urgent',
                title: 'Urgent Shift',
                desc: 'Available right now for emergency salon needs',
                icon: Zap,
              },
              {
                id: 'standard',
                title: 'Standard Shift',
                desc: 'Available for regular scheduled salon shifts',
                icon: Clock,
              },
              {
                id: 'any',
                title: 'Open to All',
                desc: 'Discover both urgent and regular opportunities',
                icon: Sparkles,
              },
            ] as const
          ).map(({ id, title, desc, icon: Icon }) => {
            const active = workType === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setWorkType(id)}
                className={`rounded-2xl border p-4 text-left transition-colors ${
                  active
                    ? 'border-[#00e09e] bg-[#0b1a14]'
                    : 'border-white/10 bg-[#121714] hover:border-white/25'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'text-[#00e09e]' : 'text-[#8f9a94]'}`} />
                <p className="mt-2.5 text-sm font-bold text-white">{title}</p>
                <p className="mt-1 text-xs text-[#8f9a94] leading-relaxed">{desc}</p>
              </button>
            );
          })}
        </div>
      )}

      {/* Step 2: Skills + manual skill button */}
      {step === 2 && (
        <div className="space-y-5">
          {BEAUTY_SKILL_CATEGORIES.map((group) => (
            <div key={group.category} className="space-y-2">
              <p className="text-xs font-semibold text-[#b4beb9]">{group.category}</p>
              <div className="flex flex-wrap gap-2">
                {group.skills.map((skill) => {
                  const active = selectedSkills.includes(skill);
                  return (
                    <button
                      key={skill}
                      type="button"
                      onClick={() => handleToggleSkill(skill)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#00e09e] border-[#00e09e] text-[#041510]'
                          : 'bg-[#121714] border-white/10 text-[#c8d0cc] hover:border-white/25'
                      }`}
                    >
                      {skill}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {customSelectedSkills.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#00e09e]">Your Custom Skills</p>
              <div className="flex flex-wrap gap-2">
                {customSelectedSkills.map((skill) => (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => handleToggleSkill(skill)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#00e09e] px-3 py-1.5 text-xs font-semibold text-[#041510]"
                  >
                    {skill}
                    <X className="h-3 w-3" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-white/8">
            <input
              type="text"
              placeholder="Type a skill manually (e.g. Scalp Detox, Hair Extensions)"
              value={customSkill}
              onChange={(e) => setCustomSkill(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustomSkill();
                }
              }}
              className="h-11 flex-1 rounded-xl border border-white/12 bg-[#121714] px-3.5 text-sm text-white placeholder-[#6b7670] focus:border-[#00e09e] focus:outline-none"
            />
            <Button variant="outlineBrand" onClick={handleAddCustomSkill}>
              <Plus className="h-4 w-4" />
              Add Custom Skill
            </Button>
          </div>
        </div>
      )}

      {/* Step 3: Strict 12-hour timing */}
      {step === 3 && (
        <div className="space-y-4">
          <label className="block space-y-1.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#98a39e]">
              <Calendar className="h-3.5 w-3.5 text-[#00e09e]" />
              Available Date
            </span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-11 w-full sm:w-64 rounded-xl border border-white/12 bg-[#121714] px-3 text-sm text-white focus:border-[#00e09e] focus:outline-none tabular-nums"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Time12Picker label="Start Time" value={startTime} onChange={setStartTime} />
            <Time12Picker label="End Time" value={endTime} onChange={setEndTime} />
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#98a39e]">
              Shift Duration
            </p>
            <div className="flex flex-wrap gap-2">
              {['Half Day (4 hrs)', 'Standard (8 hrs)', 'Full Day (10 hrs)', 'Flexible'].map(
                (preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDurationLabel(preset)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      durationLabel === preset
                        ? 'bg-[#00e09e] border-[#00e09e] text-[#041510]'
                        : 'bg-[#121714] border-white/10 text-[#c8d0cc]'
                    }`}
                  >
                    {preset}
                  </button>
                ),
              )}
            </div>
          </div>
        </div>
      )}

      {/* Step 4: Require at least 3 preferred work areas */}
      {step === 4 && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#00e09e]/28 bg-[#091510] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 rounded-lg border border-[#00e09e]/35 bg-[#00e09e]/12 px-2.5 py-1">
                <MapPin className="h-3.5 w-3.5 text-[#00e09e]" aria-hidden="true" />
                <span className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#00e09e]">
                  Preferred Work Areas (Minimum 3)
                </span>
              </div>
              <span
                className={`font-mono text-xs font-bold tabular-nums ${
                  preferredAreas.length >= 3 ? 'text-[#00e09e]' : 'text-amber-300'
                }`}
              >
                {preferredAreas.length} / 3 minimum selected
              </span>
            </div>

            {preferredAreas.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {preferredAreas.map((area) => (
                  <button
                    key={area}
                    type="button"
                    onClick={() => handleToggleArea(area)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#00e09e] px-2.5 py-1.5 text-xs font-bold text-[#041510]"
                  >
                    {area}
                    <X className="h-3 w-3" />
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                placeholder="Type an area name (e.g. Dabeerpura, Jubilee Hills)"
                value={manualAreaInput}
                onChange={(e) => setManualAreaInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddManualArea();
                  }
                }}
                className="h-10 flex-1 rounded-xl border border-white/12 bg-[#121714] px-3 text-xs text-white placeholder-[#6b7670] focus:border-[#00e09e] focus:outline-none"
              />
              <Button size="sm" variant="outlineBrand" onClick={handleAddManualArea}>
                <Plus className="h-3.5 w-3.5" />
                Add Area
              </Button>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {HYDERABAD_POPULAR_AREAS.map((area) => {
                const selected = preferredAreas.some(
                  (a) => a.toLowerCase() === area.label.toLowerCase(),
                );
                return (
                  <button
                    key={area.label}
                    type="button"
                    onClick={() => handleToggleArea(area.label)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      selected
                        ? 'bg-[#00e09e]/20 border-[#00e09e]/60 text-[#00e09e]'
                        : 'bg-[#121714] border-white/10 text-[#b4beb9] hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {selected ? '✓ ' : '+ '}
                    {area.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Highlighted Your Current Address Card (No Map / No Quick Select) */}
          <div className="rounded-2xl border border-[#00e09e]/28 bg-[#09120e] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 rounded-lg border border-[#00e09e]/35 bg-[#00e09e]/12 px-2.5 py-1">
                <LocateFixed className="h-3.5 w-3.5 text-[#00e09e]" aria-hidden="true" />
                <span className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#00e09e]">
                  Your Current Address
                </span>
              </div>
              <Button
                size="sm"
                variant="outlineBrand"
                loading={locatingAddress}
                onClick={handleRefreshGpsAddress}
              >
                <LocateFixed className="h-3.5 w-3.5" />
                {locatingAddress ? 'Locating' : 'Use GPS'}
              </Button>
            </div>

            <div className="relative">
              <MapPin
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#00e09e]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                aria-label="Your current address"
                placeholder="Enter your current locality or address"
                className="h-11 w-full rounded-xl border border-white/12 bg-[#121714] pl-9 pr-3 text-sm text-[#f2f5f3] placeholder-[#6c7772] focus:border-[#00e09e] focus:outline-none"
              />
            </div>
          </div>

          {/* Interactive Circular Working Radius Dial */}
          <WorkingRadiusDial
            value={radiusKm}
            onChange={setRadiusKm}
            min={RADIUS_MIN_KM}
            max={RADIUS_MAX_KM}
          />
        </div>
      )}

      {/* Step 5: Detailed Full Summary with inline Modify buttons + Matching Salons */}
      {step === 5 && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-white/10 bg-[#0b100e] divide-y divide-white/8 overflow-hidden">
            <div className="flex items-start justify-between gap-4 p-4">
              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#00e09e]">
                  Availability Type
                </p>
                <p className="text-sm font-bold text-white">{WORK_TYPE_LABELS[workType]}</p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setStep(1)}>
                <Pencil className="h-3.5 w-3.5" />
                Modify
              </Button>
            </div>

            <div className="flex items-start justify-between gap-4 p-4">
              <div className="space-y-1 min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#00e09e]">
                  Skills ({selectedSkills.length})
                </p>
                <p className="text-sm text-white leading-relaxed">
                  {selectedSkills.join(', ') || 'None selected'}
                </p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setStep(2)}>
                <Pencil className="h-3.5 w-3.5" />
                Modify
              </Button>
            </div>

            <div className="flex items-start justify-between gap-4 p-4">
              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#00e09e]">
                  Date &amp; Timing (12-Hour)
                </p>
                <p className="text-sm font-semibold text-white tabular-nums">
                  {formatTime12Hour(startTime)} – {formatTime12Hour(endTime)}
                </p>
                <p className="text-xs text-[#98a39e] tabular-nums">
                  {startDate} · {durationLabel}
                </p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setStep(3)}>
                <Pencil className="h-3.5 w-3.5" />
                Modify
              </Button>
            </div>

            <div className="flex items-start justify-between gap-4 p-4">
              <div className="space-y-1 min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#00e09e]">
                  Preferred Work Areas &amp; Radius
                </p>
                <p className="text-sm font-semibold text-white leading-relaxed">
                  {preferredAreas.join(', ')}
                </p>
                <p className="text-xs text-[#98a39e] tabular-nums">
                  Primary: {address} · Radius: {radiusKm} km
                </p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setStep(4)}>
                <Pencil className="h-3.5 w-3.5" />
                Modify
              </Button>
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[#c8d0cc]">
              Matching open salons right now:{' '}
              <span className="font-bold text-[#00e09e]">{matchingSalons.length}</span>
            </p>
            {matchingSalons.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#121714] p-4 text-xs text-[#8f9a94]">
                You can still go live so newly posted salon requirements notify you automatically.
              </div>
            ) : (
              <div className="space-y-2">
                {matchingSalons.map((job) => (
                  <div
                    key={job.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121714] p-3.5"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#00e09e]">{job.salonName}</p>
                      <p className="text-sm font-bold text-white">{job.roleTitle}</p>
                      <p className="text-[11px] text-[#8f9a94] tabular-nums">
                        {job.area} · {formatDistance(job.distanceKm)} ·{' '}
                        {formatTime12Hour(job.shiftStartTime)} –{' '}
                        {formatTime12Hour(job.shiftEndTime)}
                      </p>
                    </div>
                    <CheckCircle2 className="h-4 w-4 text-[#00e09e] shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Step 6: Classically Shining Availability Card Preview */}
      {step === 6 && (
        <div className="space-y-5">
          <div className="classic-shine-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="relative z-10 flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#00e09e] text-[#041510] shadow-[0_0_22px_rgba(0,224,158,0.6)]">
                <Radio className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#00e09e]">
                  Ready to Shine Live
                </p>
                <h3 className="text-xl font-extrabold text-white">
                  {WORK_TYPE_LABELS[workType]}
                </h3>
                <p className="text-xs text-[#cde6dc] tabular-nums">
                  {startDate} · {formatTime12Hour(startTime)} – {formatTime12Hour(endTime)} (
                  {durationLabel})
                </p>
              </div>
            </div>

            <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#00e09e]/20 text-xs">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#7ec9b0]">
                  Skills ({selectedSkills.length})
                </p>
                <p className="mt-1 font-semibold text-white leading-relaxed">
                  {selectedSkills.join(', ')}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#7ec9b0]">
                  Work Areas ({preferredAreas.length}) · {radiusKm} km
                </p>
                <p className="mt-1 font-semibold text-white leading-relaxed">
                  {preferredAreas.join(', ')}
                </p>
              </div>
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#98a39e]">
              Short Note for Salons (Optional)
            </span>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Carrying personal scissors and styling tools, ready to join today."
              className="w-full rounded-xl border border-white/12 bg-[#121714] p-3 text-sm text-white placeholder-[#6b7670] focus:border-[#00e09e] focus:outline-none"
            />
          </label>
        </div>
      )}

      {/* Navigation Footer */}
      <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/8">
        <Button
          variant="secondary"
          disabled={step === 1}
          onClick={() => setStep((s) => Math.max(1, s - 1))}
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>

        {step < 6 ? (
          <Button
            onClick={() => {
              if (step === 2 && selectedSkills.length === 0) {
                showToast('Select or add at least one skill.', 'info');
                return;
              }
              if (step === 4 && preferredAreas.length < 3) {
                showToast('Please select or enter at least 3 preferred work areas.', 'error');
                return;
              }
              setStep((s) => Math.min(6, s + 1));
            }}
          >
            Continue
            <ChevronRight className="h-4 w-4" />
          </Button>
        ) : (
          <Button loading={saving} onClick={handleActivateBroadcast}>
            <Radio className="h-4 w-4" />
            Go Live Now
          </Button>
        )}
      </div>
      </Card>
    </>
  );
}
