import type {
  BroadcastResponse,
  BroadcastResponseStatus,
  SalonContactSecret,
  SalonPublicProfile,
} from '../types';

import demoSalonLuxeImg from '../assets/images/demo_salon_luxe_1798305073401.jpg';
import demoBarberStudioImg from '../assets/images/demo_barber_studio_1798305079046.jpg';

const DEMO_ENABLED_KEY = 'se_demo_preview_enabled';
const DEMO_SAVED_KEY = 'se_demo_saved_salons';
const DEMO_RESPONSE_STATUS_KEY = 'se_demo_response_status';

export const DEMO_SALON_PHOTOS = {
  luxe: demoSalonLuxeImg,
  barber: demoBarberStudioImg,
};

export const DEMO_SALON_PROFILES: SalonPublicProfile[] = [
  {
    ownerId: 'demo_owner_velvet',
    salonId: 'demo_salon_velvet',
    ownerName: 'Ravi Kumar (Demo)',
    salonName: 'Velvet Crown Studio',
    branchLabel: 'Flagship',
    area: 'Gachibowli',
    address: 'Plot 42, Financial District Road, Gachibowli, Hyderabad',
    imageUrl: DEMO_SALON_PHOTOS.luxe,
    galleryUrls: [DEMO_SALON_PHOTOS.luxe, DEMO_SALON_PHOTOS.barber],
    workingHoursLabel: '10:00 AM – 09:00 PM',
    services: ['Hair Cutting', 'Hair Color', 'Hair Styling', 'Facial', 'Keratin'],
    about:
      'Temporary demo salon profile for previewing typewriter reveal, gallery lightbox, saving, and the scissors contact reveal animation.',
    verifiedBusiness: true,
    activeJobsCount: 2,
    distanceKm: 2.4,
  },
  {
    ownerId: 'demo_owner_aura',
    salonId: 'demo_salon_aura',
    ownerName: 'Sameer Ali (Demo)',
    salonName: 'Aura Luxe Salon',
    area: 'Kondapur',
    address: 'Suite 301, Botanical Garden Main Rd, Kondapur, Hyderabad',
    imageUrl: '',
    galleryUrls: [DEMO_SALON_PHOTOS.luxe],
    workingHoursLabel: '09:30 AM – 08:30 PM',
    services: ['Beard Styling', 'Hair Cutting', 'Shaving', 'Threading'],
    about:
      'Temporary demo salon profile showing the circular monogram fallback badge alongside full opening hours and contact reveal animations.',
    verifiedBusiness: true,
    activeJobsCount: 1,
    distanceKm: 4.1,
  },
  {
    ownerId: 'demo_owner_saffron',
    salonId: 'demo_salon_saffron',
    ownerName: 'Praveen Naik (Demo)',
    salonName: 'Saffron Blades & Spa',
    area: 'Hitech City',
    address: 'Cyber Towers Lane, Madhapur, Hitech City, Hyderabad',
    imageUrl: DEMO_SALON_PHOTOS.barber,
    galleryUrls: [DEMO_SALON_PHOTOS.barber, DEMO_SALON_PHOTOS.luxe],
    workingHoursLabel: '10:30 AM – 09:30 PM',
    services: ['Beard Trim', 'Hair Color', 'Pedicure', 'Facial'],
    about:
      'Temporary demo salon profile for testing animations and saved profile flows before switching back to live Firestore data.',
    verifiedBusiness: false,
    activeJobsCount: 1,
    distanceKm: 5.8,
  },
];

export function isDemoSalonOrOwner(id?: string): boolean {
  return Boolean(id && (id.startsWith('demo_owner_') || id.startsWith('demo_salon_')));
}

export function getDemoPreviewEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(DEMO_ENABLED_KEY) === 'true';
}

export function setDemoPreviewEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(DEMO_ENABLED_KEY, enabled ? 'true' : 'false');
}

export function getDemoResponses(
  workerId: string,
  broadcastId: string,
  workType: BroadcastResponse['postType'],
): BroadcastResponse[] {
  const storedStatus =
    typeof window !== 'undefined'
      ? (window.localStorage.getItem(DEMO_RESPONSE_STATUS_KEY) as BroadcastResponseStatus | null)
      : null;

  return [
    {
      id: 'demo_response_1',
      responseId: 'demo_response_1',
      broadcastId,
      workerId,
      salonId: 'demo_salon_velvet',
      ownerId: 'demo_owner_velvet',
      salonName: 'Velvet Crown Studio',
      salonImageUrl: DEMO_SALON_PHOTOS.luxe,
      area: 'Gachibowli',
      roleTitle: 'Senior Hair Stylist (Demo Shift)',
      postType: workType,
      matchedSkills: ['Hair Cutting', 'Hair Styling', 'Hair Color'],
      message:
        'Demo reply: We saw your live post and have an open chair today 10 AM – 8 PM. Tap Accept to watch the Post Track complete!',
      shiftDate: new Date().toISOString().slice(0, 10),
      shiftStartTime: '10:00',
      shiftEndTime: '20:00',
      status: storedStatus || 'pending',
      createdAt: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];
}

export function setDemoResponseStatus(status: BroadcastResponseStatus): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(DEMO_RESPONSE_STATUS_KEY, status);
}

export function resetDemoResponseStatus(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(DEMO_RESPONSE_STATUS_KEY);
}

export function getDemoSavedSalons(): SalonPublicProfile[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DEMO_SAVED_KEY);
    const ids = raw ? (JSON.parse(raw) as string[]) : [];
    return DEMO_SALON_PROFILES.filter((s) => ids.includes(s.salonId));
  } catch {
    return [];
  }
}

export function isDemoSalonSaved(salonId: string): boolean {
  return getDemoSavedSalons().some((s) => s.salonId === salonId);
}

export function toggleDemoSavedSalon(salonId: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(DEMO_SAVED_KEY);
    const ids = raw ? (JSON.parse(raw) as string[]) : [];
    const exists = ids.includes(salonId);
    const next = exists ? ids.filter((id) => id !== salonId) : [salonId, ...ids];
    window.localStorage.setItem(DEMO_SAVED_KEY, JSON.stringify(next));
    return !exists;
  } catch {
    return false;
  }
}

export function getDemoSalonDetails(
  ownerId: string,
  preferredSalonId?: string,
): {
  profile: SalonPublicProfile;
  unlockedContact: SalonContactSecret;
  isSaved: boolean;
} | null {
  const profile =
    (preferredSalonId
      ? DEMO_SALON_PROFILES.find((s) => s.salonId === preferredSalonId)
      : undefined) || DEMO_SALON_PROFILES.find((s) => s.ownerId === ownerId);
  if (!profile) return null;

  return {
    profile,
    unlockedContact: {
      salonId: profile.salonId,
      jobId: 'demo_job',
      ownerName: profile.ownerName,
      // Clearly labeled dummy test number solely for previewing the Call/SMS reveal animation
      phoneNumber: '+919000000000',
      smsNumber: '+919000000000',
    },
    isSaved: isDemoSalonSaved(profile.salonId),
  };
}
