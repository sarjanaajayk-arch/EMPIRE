import crypto from 'node:crypto';
import { distanceBetween, geohashForLocation, geohashQueryBounds } from 'geofire-common';

export type UserRole = 'worker' | 'owner' | 'manager' | 'admin';
export type JobUrgency = 'normal' | 'emergency';
export type JobStatus = 'active' | 'paused' | 'filled' | 'expired' | 'closed';
export type ApplicationStatus =
  | 'applied'
  | 'viewed'
  | 'shortlisted'
  | 'accepted'
  | 'rejected'
  | 'withdrawn'
  | 'expired'
  | 'closed';
export type ApplicationActorRole = 'worker' | 'owner' | 'system';

export interface GeoCoords {
  lat: number;
  lng: number;
}

const GEOHASH_BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

export function makeCompositeId(prefix: string, ...parts: string[]): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'id';
  const digest = crypto
    .createHash('sha256')
    .update(JSON.stringify(parts))
    .digest('hex')
    .slice(0, 40);
  return `${safePrefix}_${digest}`;
}

export function hmacPhoneE164(phoneE164: string, pepper: string): string {
  return crypto.createHmac('sha256', pepper).update(phoneE164).digest('hex');
}

export function isValidE164Phone(phone: string): boolean {
  return /^\+[1-9][0-9]{7,14}$/.test(phone);
}

export function getUrgencyRank(urgency: JobUrgency): 1 | 2 {
  return urgency === 'emergency' ? 2 : 1;
}

export function normalizeTokens(values: unknown, maxItems = 50): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of values) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!clean || clean.length > 80 || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function decodeGeohashCellCenter(hash: string): GeoCoords {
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

export function fuzzLocationToCoarseCell(coords: GeoCoords, cellPrecision = 6) {
  const precision = Math.max(4, Math.min(7, cellPrecision));
  const geohash = geohashForLocation([coords.lat, coords.lng], precision);
  return {
    approxLocation: decodeGeohashCellCenter(geohash),
    geohash,
    cellPrecision: precision,
  };
}

export function computeGeohash(coords: GeoCoords, precision = 9): string {
  return geohashForLocation([coords.lat, coords.lng], precision);
}

export function getGeohashBounds(center: GeoCoords, radiusKm: number): [string, string][] {
  return geohashQueryBounds([center.lat, center.lng], Math.max(1, radiusKm) * 1000);
}

export function distanceKmBetween(a: GeoCoords, b: GeoCoords): number {
  return Math.round(distanceBetween([a.lat, a.lng], [b.lat, b.lng]) * 10) / 10;
}

export const CONTACT_ELIGIBLE_STATUSES = new Set<ApplicationStatus>([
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
    applied: ['worker'],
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
  const actors = ALLOWED_TRANSITIONS[from]?.[to];
  return Boolean(actors && actors.includes(actor));
}

export const JOB_COUNTER_SHARD_COUNT = 10;

export function pickCounterShardId(seed?: number, shardCount = JOB_COUNTER_SHARD_COUNT): string {
  const safeCount = Math.max(1, Math.floor(shardCount));
  const index =
    typeof seed === 'number'
      ? Math.abs(Math.floor(seed)) % safeCount
      : Math.floor(Math.random() * safeCount);
  return `shard_${index}`;
}

export function isValidDocId(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

export function isValidLatLng(coords: GeoCoords): boolean {
  return (
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    coords.lat >= -90 &&
    coords.lat <= 90 &&
    coords.lng >= -180 &&
    coords.lng <= 180
  );
}

/**
 * Masks full worker names in discovery cards ("Ananya Rao" -> "Ananya R.")
 * so full surnames are not exposed before mutual contact authorization.
 */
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

export function extractLatLng(raw: unknown): GeoCoords {
  if (!raw || typeof raw !== 'object') {
    return { lat: 17.4126, lng: 78.4482 };
  }
  const obj = raw as { lat?: number; latitude?: number; lng?: number; longitude?: number };
  const lat = typeof obj.lat === 'number' ? obj.lat : typeof obj.latitude === 'number' ? obj.latitude : 17.4126;
  const lng = typeof obj.lng === 'number' ? obj.lng : typeof obj.longitude === 'number' ? obj.longitude : 78.4482;
  return { lat, lng };
}

export function parseHHMMToMinutes24(value: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!match) return 0;
  return Math.min(23, Math.max(0, Number(match[1]))) * 60 + Math.min(59, Math.max(0, Number(match[2])));
}
