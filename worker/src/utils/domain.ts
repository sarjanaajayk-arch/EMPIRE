import { geohashForLocation, geohashQueryBounds, distanceBetween } from 'geofire-common';
import type {
  ApplicationStatus,
  AvailabilityBroadcast,
  BroadcastResponse,
  GeoCoordinates,
  JobStatus,
  JobUrgency,
  OnboardingStep,
  WorkerProfile,
} from '../types';

/**
 * Collision-safe deterministic document IDs using SHA-256 hex digest.
 * Unlike naive `${a}_${b}` joining, length-prefixed JSON serialization before
 * hashing prevents collisions even when inputs contain underscores or hyphens.
 */
export async function makeCompositeId(prefix: string, ...parts: string[]): Promise<string> {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'id';
  const payload = JSON.stringify(parts);
  const bytes = new TextEncoder().encode(payload);

  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 40);
    return `${safePrefix}_${hex}`;
  }

  // Deterministic non-crypto fallback only for environments without WebCrypto
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < payload.length; i += 1) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${safePrefix}_${part1}${part2}`;
}

/**
 * Base32 geohash alphabet for decoding a precision-6 cell center.
 * Precision 6 cells are approximately 1.22 km x 0.61 km at the equator,
 * providing honest coarse-cell privacy instead of claiming fixed decimal rounding.
 */
const GEOHASH_BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

export function computeGeohash(coords: GeoCoordinates, precision = 9): string {
  return geohashForLocation([coords.lat, coords.lng], precision);
}

export function decodeGeohashCellCenter(hash: string): GeoCoordinates {
  let evenBit = true;
  let latMin = -90;
  let latMax = 90;
  let lngMin = -180;
  let lngMax = 180;

  for (let i = 0; i < hash.length; i += 1) {
    const idx = GEOHASH_BASE32.indexOf(hash[i]);
    if (idx === -1) continue;
    for (let bit = 4; bit >= 0; bit -= 1) {
      const mask = 1 << bit;
      if (evenBit) {
        const mid = (lngMin + lngMax) / 2;
        if (idx & mask) lngMin = mid;
        else lngMax = mid;
      } else {
        const mid = (latMin + latMax) / 2;
        if (idx & mask) latMin = mid;
        else latMax = mid;
      }
      evenBit = !evenBit;
    }
  }

  return {
    lat: Number(((latMin + latMax) / 2).toFixed(6)),
    lng: Number(((lngMin + lngMax) / 2).toFixed(6)),
  };
}

/**
 * Maps an exact private coordinate to the center of its coarse geohash cell (precision 6).
 * Exact home coordinates never appear in discovery or availability broadcast documents.
 */
export function fuzzLocationToCoarseCell(
  coords: GeoCoordinates,
  cellPrecision = 6,
): { approxLocation: GeoCoordinates; geohash: string; cellPrecision: number } {
  const safePrecision = Math.max(4, Math.min(7, cellPrecision));
  const geohash = geohashForLocation([coords.lat, coords.lng], safePrecision);
  return {
    approxLocation: decodeGeohashCellCenter(geohash),
    geohash,
    cellPrecision: safePrecision,
  };
}

export function getGeohashBounds(center: GeoCoordinates, radiusKm: number): [string, string][] {
  return geohashQueryBounds([center.lat, center.lng], Math.max(1, radiusKm) * 1000);
}

export function distanceKmBetween(a: GeoCoordinates, b: GeoCoordinates): number {
  return Math.round(distanceBetween([a.lat, a.lng], [b.lat, b.lng]) * 10) / 10;
}

/**
 * Numeric urgency rank eliminates fragile alphabetical string sorting.
 * Higher number = higher priority.
 */
export function getUrgencyRank(urgency: JobUrgency): 1 | 2 {
  return urgency === 'emergency' ? 2 : 1;
}

/**
 * Matches a salon job's urgency strictly against the worker's broadcast post type.
 * - 'urgent' post   -> only 'emergency' jobs
 * - 'standard' post -> only 'normal' jobs
 * - 'any' post      -> both urgent and standard jobs
 */
export function matchesBroadcastWorkType(
  postType: AvailabilityBroadcast['workType'],
  jobUrgency: JobUrgency,
): boolean {
  if (postType === 'urgent') return jobUrgency === 'emergency';
  if (postType === 'standard') return jobUrgency === 'normal';
  return true;
}

/**
 * Filters salon responses to the worker's specific broadcast post type.
 * When `onlyMatching` is true and the current post is 'urgent' or 'standard',
 * responses targeting a different post type are excluded.
 */
export function filterBroadcastResponsesByPostType(
  responses: BroadcastResponse[],
  postType: AvailabilityBroadcast['workType'],
  onlyMatching: boolean,
): BroadcastResponse[] {
  if (!onlyMatching || postType === 'any') return responses;
  return responses.filter((res) => res.postType === postType || res.postType === 'any');
}

/**
 * Normalize skills/areas for case-insensitive Firestore array-contains queries.
 */
export function normalizeTokens(values: string[], maxItems = 50): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const clean = raw.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!clean || clean.length > 80 || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * Unified application lifecycle transition state machine shared by client checks
 * and Cloud Functions v2 backend enforcement.
 */
export type ApplicationActorRole = 'worker' | 'owner' | 'system';

export const TERMINAL_APPLICATION_STATUSES: ReadonlySet<ApplicationStatus> = new Set([
  'rejected',
  'expired',
  'closed',
]);

export const CONTACT_ELIGIBLE_APPLICATION_STATUSES: ReadonlySet<ApplicationStatus> = new Set([
  'applied',
  'viewed',
  'shortlisted',
  'accepted',
]);

const ALLOWED_TRANSITIONS: Record<
  ApplicationStatus,
  Partial<Record<ApplicationStatus, ApplicationActorRole[]>>
> = {
  applied: {
    viewed: ['owner'],
    shortlisted: ['owner'],
    accepted: ['owner'],
    rejected: ['owner'],
    withdrawn: ['worker'],
    expired: ['system'],
    closed: ['owner', 'system'],
  },
  viewed: {
    shortlisted: ['owner'],
    accepted: ['owner'],
    rejected: ['owner'],
    withdrawn: ['worker'],
    expired: ['system'],
    closed: ['owner', 'system'],
  },
  shortlisted: {
    accepted: ['owner'],
    rejected: ['owner'],
    withdrawn: ['worker'],
    expired: ['system'],
    closed: ['owner', 'system'],
  },
  accepted: {
    withdrawn: ['worker'],
    closed: ['owner', 'system'],
    expired: ['system'],
  },
  withdrawn: {
    applied: ['worker'], // allowed only if job is still active & unexpired
    expired: ['system'],
    closed: ['system'],
  },
  rejected: {},
  expired: {},
  closed: {},
};

export function canTransitionApplication(
  from: ApplicationStatus,
  to: ApplicationStatus,
  actor: ApplicationActorRole,
): boolean {
  const allowedActors = ALLOWED_TRANSITIONS[from]?.[to];
  return Boolean(allowedActors && allowedActors.includes(actor));
}

export function shouldRevokeContactOnTransition(to: ApplicationStatus): boolean {
  return !CONTACT_ELIGIBLE_APPLICATION_STATUSES.has(to);
}

/**
 * Defines what happens to linked applications when a job status changes.
 */
export function getApplicationStatusForJobLifecycle(
  jobStatus: JobStatus,
): ApplicationStatus | null {
  switch (jobStatus) {
    case 'expired':
      return 'expired';
    case 'closed':
    case 'filled':
      return 'closed';
    default:
      return null;
  }
}

/**
 * Canonical 24-hour time conversion helpers (minutes since midnight).
 */
export function timeHHMMToMinutes24(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return 0;
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return h * 60 + m;
}

export function workingHoursToMinutes24(hours: {
  openHour: number;
  openMinute: number;
  openPeriod: 'AM' | 'PM';
  closeHour: number;
  closeMinute: number;
  closePeriod: 'AM' | 'PM';
}): { startMinutes24: number; endMinutes24: number } {
  const to24 = (h: number, m: number, period: 'AM' | 'PM') => {
    let h24 = h % 12;
    if (period === 'PM') h24 += 12;
    return h24 * 60 + m;
  };
  return {
    startMinutes24: to24(hours.openHour, hours.openMinute, hours.openPeriod),
    endMinutes24: to24(hours.closeHour, hours.closeMinute, hours.closePeriod),
  };
}

/**
 * Step-scoped onboarding validation (supports incomplete onboarding drafts).
 */
export function validateOnboardingStep(
  step: OnboardingStep,
  patch: Partial<WorkerProfile>,
): { valid: boolean; error?: string } {
  if (step === 1) {
    const name = (patch.fullName ?? '').trim();
    if (name.length < 2 || name.length > 120) {
      return { valid: false, error: 'Full name must be between 2 and 120 characters.' };
    }
    if (patch.age !== undefined && patch.age !== null && (patch.age < 1 || patch.age > 100)) {
      return { valid: false, error: 'Age must be between 1 and 100.' };
    }
    if (
      patch.experienceYears !== undefined &&
      (patch.experienceYears < 0 || patch.experienceYears >= 100)
    ) {
      return { valid: false, error: 'Experience years must be between 0 and 99.' };
    }
    if (
      patch.age !== undefined &&
      patch.age !== null &&
      patch.experienceYears !== undefined &&
      patch.experienceYears >= patch.age
    ) {
      return {
        valid: false,
        error: `Experience must be less than your age (max ${Math.max(0, patch.age - 1)} years).`,
      };
    }
    if (!(patch.currentArea ?? '').trim()) {
      return { valid: false, error: 'Current working area is required.' };
    }
    return { valid: true };
  }

  if (step === 2) {
    if (!patch.skills || patch.skills.length < 1) {
      return { valid: false, error: 'Select at least one professional skill.' };
    }
    if (patch.skills.length > 50) {
      return { valid: false, error: 'Maximum 50 skills allowed.' };
    }
    return { valid: true };
  }

  if (step === 3) {
    if (patch.certifications && patch.certifications.length > 6) {
      return { valid: false, error: 'Maximum 6 certificates allowed.' };
    }
    return { valid: true };
  }

  if (step === 4) {
    if (patch.radiusKm !== undefined && (patch.radiusKm < 1 || patch.radiusKm > 20)) {
      return { valid: false, error: 'Working radius must be between 1 and 20 km.' };
    }
    if (!(patch.primaryAddress ?? '').trim()) {
      return { valid: false, error: 'Primary working area address is required.' };
    }
    return { valid: true };
  }

  return { valid: false, error: 'Invalid onboarding step.' };
}

export function validateFinalOnboarding(worker: WorkerProfile): { valid: boolean; error?: string } {
  if (!worker.fullName || worker.fullName.trim().length < 2) {
    return { valid: false, error: 'Complete step 1: full name is required.' };
  }
  if (worker.age !== null && worker.age !== undefined) {
    if (worker.age < 1 || worker.age > 100) {
      return { valid: false, error: 'Complete step 1: age must be between 1 and 100.' };
    }
    if (worker.experienceYears >= worker.age) {
      return {
        valid: false,
        error: `Complete step 1: experience must be less than your age (max ${Math.max(0, worker.age - 1)} years).`,
      };
    }
  }
  if (!worker.skills || worker.skills.length < 1) {
    return { valid: false, error: 'Complete step 2: select at least one skill.' };
  }
  if (!worker.primaryAddress || worker.primaryAddress.trim().length < 2) {
    return { valid: false, error: 'Complete step 4: working area address is required.' };
  }
  if (worker.radiusKm < 1 || worker.radiusKm > 20) {
    return { valid: false, error: 'Complete step 4: working radius must be 1–20 km.' };
  }
  return { valid: true };
}

/**
 * Distributed counter shard selection (10 shards per hot job document).
 */
export const JOB_COUNTER_SHARD_COUNT = 10;

export function pickCounterShardId(seed?: number): string {
  const index =
    typeof seed === 'number'
      ? Math.abs(Math.floor(seed)) % JOB_COUNTER_SHARD_COUNT
      : Math.floor(Math.random() * JOB_COUNTER_SHARD_COUNT);
  return `shard_${index}`;
}

export function isValidDocId(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

export function isValidE164Phone(phone: string): boolean {
  return typeof phone === 'string' && /^\+[1-9][0-9]{7,14}$/.test(phone);
}

export function isValidLatLng(coords: GeoCoordinates): boolean {
  return (
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    coords.lat >= -90 &&
    coords.lat <= 90 &&
    coords.lng >= -180 &&
    coords.lng <= 180
  );
}

export function maskWorkerDisplayName(fullName: string): string {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Salon Professional';
  if (parts.length === 1) return parts[0].slice(0, 60);
  return `${parts[0].slice(0, 40)} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

export function extractAreaLabel(raw: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return 'Nearby Area';
  return clean.split(',')[0].trim().slice(0, 80);
}

