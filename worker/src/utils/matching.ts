import type { GeoCoordinates, JobOpportunity, WorkingHours, WorkerProfile } from '../types';

export function calculateDistanceKm(a: GeoCoordinates, b: GeoCoordinates): number {
  const earthRadiusKm = 6371;
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2Rad = toRadians(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2Rad) * sinDLng * sinDLng;

  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(earthRadiusKm * c * 10) / 10;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Client-side hyperlocal matching preview (without server-only internal pay weights).
 * Production ranked feeds compute full weighted scores inside Cloud Functions v2.
 */
export function computeMatchMetrics(
  worker: WorkerProfile,
  job: JobOpportunity,
): { distanceKm: number; matchScore: number; skillOverlapCount: number } {
  const distanceKm = calculateDistanceKm(worker.primaryLocation, job.location);

  const radiusCap = Math.max(worker.radiusKm || 10, 1);
  const distanceScore =
    distanceKm <= radiusCap
      ? 1 - (distanceKm / radiusCap) * 0.5
      : Math.max(0, 0.5 - (distanceKm - radiusCap) / 20);

  const workerSkillSet = new Set(worker.skills.map((s) => s.trim().toLowerCase()));
  const required = job.requiredSkills.map((s) => s.trim().toLowerCase());
  const overlapCount = required.filter((s) => workerSkillSet.has(s)).length;
  const skillScore = required.length > 0 ? overlapCount / required.length : 0.5;

  const expScore =
    worker.experienceYears >= job.minExperienceYears
      ? 1
      : Math.max(0.25, worker.experienceYears / Math.max(job.minExperienceYears, 1));

  const urgencyBonus =
    job.urgency === 'emergency' && worker.openToUrgent ? 5 : 0;

  const weighted =
    (distanceScore * 0.45 +
      skillScore * 0.4 +
      expScore * 0.15) *
      100 +
    urgencyBonus;

  return {
    distanceKm,
    matchScore: Math.min(100, Math.round(weighted)),
    skillOverlapCount: overlapCount,
  };
}

export function formatDistance(distanceKm: number): string {
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m away`;
  }
  return `${distanceKm.toFixed(1)} km away`;
}

export function formatWorkingHours(hours: WorkingHours): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours.openHour)}:${pad(hours.openMinute)} ${hours.openPeriod} – ${pad(hours.closeHour)}:${pad(hours.closeMinute)} ${hours.closePeriod}`;
}

export function formatRelativeTime(isoDate: string): string {
  const timestamp = new Date(isoDate).getTime();
  if (Number.isNaN(timestamp)) return 'Recently';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(isoDate).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

export function formatDateShort(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function isJobExpired(expiresAt: string): boolean {
  const time = new Date(expiresAt).getTime();
  return !Number.isNaN(time) && time <= Date.now();
}

export function sanitizeIndianPhoneDigits(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 10);
}

export function formatE164Indian(digits10: string): string {
  return `+91${sanitizeIndianPhoneDigits(digits10)}`;
}

export function formatDisplayPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  const local = digits.startsWith('91') && digits.length === 12 ? digits.slice(2) : digits;
  if (local.length === 10) {
    return `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
  }
  return phone;
}

export function buildSafeTelHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

export function buildSafeSmsHref(phone: string, body: string): string {
  return `sms:${phone.replace(/[^\d+]/g, '')}?body=${encodeURIComponent(body)}`;
}

export function isSafeImageUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/') || url.startsWith('blob:')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getRemainingLabel(expiresAt: string): string {
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return 'Expired';
  const totalMinutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours > 0) return `Expires in ${hours}h ${mins}m`;
  return `Expires in ${mins}m`;
}

export interface TimeParts12 {
  hour: number;
  minute: number;
  period: 'AM' | 'PM';
}

export function formatTime12Hour(value: string): string {
  if (!value) return '—';
  // Already in 12-hour format
  if (/\b(am|pm)\b/i.test(value)) return value.toUpperCase();
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return value;
  let h = Number(match[1]);
  const m = Number(match[2]);
  if (Number.isNaN(h) || Number.isNaN(m)) return value;
  const period = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export function time24ToParts(value: string): TimeParts12 {
  const match = /^(\d{1,2}):(\d{2})$/.exec((value || '').trim());
  if (!match) return { hour: 9, minute: 0, period: 'AM' };
  const h24 = Number(match[1]);
  const minute = Number(match[2]);
  const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  let hour = h24 % 12;
  if (hour === 0) hour = 12;
  return { hour, minute, period };
}

export function partsToTime24(parts: TimeParts12): string {
  let h = parts.hour % 12;
  if (parts.period === 'PM') h += 12;
  return `${String(h).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
}

export async function lookupPlaceCoordinates(
  query: string,
  presets: { label: string; lat: number; lng: number }[],
): Promise<{ coords: GeoCoordinates; resolvedAddress: string } | null> {
  const clean = query.trim();
  if (!clean) return null;

  const lower = clean.toLowerCase();
  const preset = presets.find(
    (p) => lower.includes(p.label.toLowerCase()) || p.label.toLowerCase().includes(lower),
  );
  if (preset) {
    return {
      coords: { lat: preset.lat, lng: preset.lng },
      resolvedAddress: clean.includes(',') ? clean : `${preset.label}, Hyderabad`,
    };
  }

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(clean)}`,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { lat?: string; lon?: string; display_name?: string }[];
    if (data?.[0]?.lat && data?.[0]?.lon) {
      return {
        coords: {
          lat: Number(Number(data[0].lat).toFixed(6)),
          lng: Number(Number(data[0].lon).toFixed(6)),
        },
        resolvedAddress: data[0].display_name
          ? data[0].display_name.split(',').slice(0, 3).join(',').trim()
          : clean,
      };
    }
  } catch {
    // Geocoding unavailable — let caller keep typed text gracefully
  }
  return null;
}

/**
 * Determines whether a salon is currently open from a 12-hour working hours string
 * such as "09:00 AM – 09:00 PM" or "09:30 AM - 08:30 PM".
 * Returns null if the format cannot be reliably parsed.
 */
export function isSalonOpenNow(workingHoursLabel: string, now: Date = new Date()): boolean | null {
  if (!workingHoursLabel) return null;
  const match = workingHoursLabel.match(
    /(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\s*(?:–|—|-|to)\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i,
  );
  if (!match) return null;

  const toMinutes = (hRaw: string, mRaw: string | undefined, period: string) => {
    let h = Number(hRaw) % 12;
    if (period.toUpperCase() === 'PM') h += 12;
    const m = mRaw ? Number(mRaw) : 0;
    return h * 60 + m;
  };

  const openMin = toMinutes(match[1], match[2], match[3]);
  const closeMin = toMinutes(match[4], match[5], match[6]);
  const currentMin = now.getHours() * 60 + now.getMinutes();

  if (openMin === closeMin) return true;
  if (closeMin > openMin) {
    return currentMin >= openMin && currentMin < closeMin;
  }
  // Overnight schedule (e.g. 08:00 PM – 02:00 AM)
  return currentMin >= openMin || currentMin < closeMin;
}


