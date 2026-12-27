import type { Timestamp } from 'firebase/firestore';

export const IST_TIMEZONE = 'Asia/Kolkata';

/**
 * Returns today's date (plus optional offset) in Indian Standard Time (IST) as YYYY-MM-DD.
 */
export function formatIsoToday(offsetDays = 0): string {
  const base = new Date();
  base.setTime(base.getTime() + offsetDays * 86_400_000);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(base);
}

/**
 * Formats an ISO YYYY-MM-DD date string into Indian DD-MM-YYYY format.
 */
export function formatDisplayDate(iso: string): string {
  if (!iso) return 'Flexible';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

/**
 * Formats a Firestore Timestamp strictly in Indian Standard Time (12-hour AM/PM).
 */
export function formatTimestamp(ts?: Timestamp): string {
  if (!ts) return 'Just now';
  try {
    const formatted = ts.toDate().toLocaleString('en-IN', {
      timeZone: IST_TIMEZONE,
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return `${formatted.toUpperCase()} IST`;
  } catch {
    return 'Recent';
  }
}

/**
 * Converts a 24-hour "HH:MM" string into Indian 12-hour format "09:00 AM".
 */
export function format24To12Hour(hhmm: string): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '09:00 AM';
  const [rawH, rawM] = hhmm.split(':');
  const hNum = Number(rawH);
  const mStr = (rawM || '00').padStart(2, '0').slice(0, 2);
  if (Number.isNaN(hNum)) return hhmm;
  const period = hNum >= 12 ? 'PM' : 'AM';
  const h12 = hNum % 12 === 0 ? 12 : hNum % 12;
  return `${String(h12).padStart(2, '0')}:${mStr} ${period}`;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Formats an ISO date range compactly like "24–25 Dec" or "29 Dec–2 Jan".
 */
export function formatCompactDateRange(startIso: string, endIso: string): string {
  const parse = (iso: string) => {
    const parts = (iso || '').split('-');
    if (parts.length !== 3) return null;
    const monthIdx = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    if (Number.isNaN(day) || monthIdx < 0 || monthIdx > 11) return null;
    return { day, month: SHORT_MONTHS[monthIdx], raw: iso };
  };
  const s = parse(startIso);
  const e = parse(endIso);
  if (!s && !e) return 'Flexible';
  if (s && !e) return `${s.day} ${s.month}`;
  if (!s && e) return `${e.day} ${e.month}`;
  if (s && e) {
    if (s.raw === e.raw) return `${s.day} ${s.month}`;
    if (s.month === e.month) return `${s.day}–${e.day} ${s.month}`;
    return `${s.day} ${s.month}–${e.day} ${e.month}`;
  }
  return 'Flexible';
}

/**
 * Formats a 24-hour shift compactly in Indian 12-hour format like "9 AM – 9 PM" or "9:30 AM – 9 PM".
 */
export function formatCompactShift(startHHMM: string, endHHMM: string): string {
  const fmt = (hhmm: string) => {
    if (!hhmm || !hhmm.includes(':')) return hhmm || '';
    const [rawH, rawM] = hhmm.split(':');
    const hNum = Number(rawH);
    const mStr = (rawM || '00').padStart(2, '0').slice(0, 2);
    if (Number.isNaN(hNum)) return hhmm;
    const period = hNum >= 12 ? 'PM' : 'AM';
    const h12 = hNum % 12 === 0 ? 12 : hNum % 12;
    return mStr === '00' ? `${h12} ${period}` : `${h12}:${mStr} ${period}`;
  };
  return `${fmt(startHHMM)} – ${fmt(endHHMM)}`;
}

/**
 * Converts 12-hour components ("09", "00", "PM") to 24-hour storage string ("21:00").
 */
export function format12HourTo24(hour12: string, minute: string, period: 'AM' | 'PM'): string {
  let h = Number(hour12);
  if (Number.isNaN(h)) return '09:00';
  if (period === 'AM' && h === 12) h = 0;
  if (period === 'PM' && h !== 12) h += 12;
  return `${String(h).padStart(2, '0')}:${minute.padStart(2, '0').slice(0, 2)}`;
}

/**
 * Splits a 24-hour "HH:MM" string into 12-hour picker components.
 */
export function parse24To12Parts(hhmm: string): { hour: string; minute: string; period: 'AM' | 'PM' } {
  const [rawH, rawM] = (hhmm || '09:00').split(':');
  const hNum = Number(rawH);
  const mNum = Number(rawM);
  const validH = Number.isNaN(hNum) ? 9 : Math.max(0, Math.min(23, hNum));
  const validM = Number.isNaN(mNum) ? 0 : Math.max(0, Math.min(59, mNum));
  const period: 'AM' | 'PM' = validH >= 12 ? 'PM' : 'AM';
  const h12 = validH % 12 === 0 ? 12 : validH % 12;
  const roundedMin = [0, 15, 30, 45].reduce((prev, curr) =>
    Math.abs(curr - validM) < Math.abs(prev - validM) ? curr : prev,
  );
  return {
    hour: String(h12).padStart(2, '0'),
    minute: String(roundedMin).padStart(2, '0'),
    period,
  };
}

/**
 * Parses a Quick Hire post's coverage end date & shift end time in IST (+05:30)
 * and returns epoch milliseconds. Returns null if no end date is set.
 */
export function getCoverageExpiryMs(endDate: string, shiftEnd?: string): number | null {
  if (!endDate || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return null;
  const safeTime = shiftEnd && /^\d{2}:\d{2}$/.test(shiftEnd) ? shiftEnd : '23:59';
  const parsed = Date.parse(`${endDate}T${safeTime}:00+05:30`);
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * Returns remaining hours until coverage expiry (negative if already expired).
 */
export function getHoursUntilExpiry(endDate: string, shiftEnd?: string): number | null {
  const expiryMs = getCoverageExpiryMs(endDate, shiftEnd);
  if (expiryMs === null) return null;
  return (expiryMs - Date.now()) / 3_600_000;
}

export function formatSalonHours(
  openHour: string,
  openMinute: string,
  openPeriod: 'AM' | 'PM',
  closeHour: string,
  closeMinute: string,
  closePeriod: 'AM' | 'PM',
): string {
  return `${openHour}:${openMinute} ${openPeriod} - ${closeHour}:${closeMinute} ${closePeriod}`;
}

export function generateEntityId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36);
  return `${prefix}_${time}_${random}`;
}
