import type {
  AppSettings,
  AuthSession,
  AvailabilityBroadcast,
  ContactActivityLog,
  HistoryEntry,
  JobApplication,
  JobOpportunity,
  NotificationItem,
  SalonContactSecret,
  SalonPublicProfile,
  WorkerProfile,
} from '../types';

/**
 * CLEARLY ISOLATED TEMPORARY DEVELOPMENT REPOSITORY
 * -------------------------------------------------
 * Used ONLY while the shared Firebase project (Salon Partner + Style Expert)
 * is pending confirmation. Swap the service bindings in src/services/api.ts
 * with real Firebase Auth / Firestore / Storage implementations without
 * changing any UI components.
 *
 * Security rule mirrored in dev mode:
 * Private salon contact numbers live in `privateContacts` and are NEVER
 * returned with public `jobs` listings until an application record exists.
 */

export const DEV_OTP_PREVIEW_CODE = '123456';
export const DEV_STORAGE_KEY = 'style_expert_dev_store_v2';

const WORKER_AVATAR = '/src/assets/images/worker_avatar_stylist_1797868695518.jpg';
const SALON_STUDIO_IMG = '/src/assets/images/salon_interior_studio_1797868938536.jpg';
const SALON_BEAUTY_IMG = '/src/assets/images/salon_interior_beauty_1797868698770.jpg';

const now = Date.now();
const hoursAgo = (h: number) => new Date(now - h * 3600_000).toISOString();
const hoursFromNow = (h: number) => new Date(now + h * 3600_000).toISOString();

export interface DevStoreSnapshot {
  session: AuthSession | null;
  workersByPhone: Record<string, WorkerProfile>;
  jobs: JobOpportunity[];
  privateContacts: Record<string, SalonContactSecret>;
  salons: Record<string, SalonPublicProfile>;
  savedJobIdsByWorker: Record<string, string[]>;
  applications: JobApplication[];
  availabilities: Record<string, AvailabilityBroadcast>;
  contactLogs: ContactActivityLog[];
  notifications: NotificationItem[];
  settingsByWorker: Record<string, AppSettings>;
  historyByWorker: Record<string, HistoryEntry[]>;
}

export const DEFAULT_SETTINGS: AppSettings = {
  jobAlerts: true,
  notificationSounds: true,
  selectedChime: 'match_alert',
  showOnlineStatus: true,
  shareAnalytics: true,
  locationAccess: true,
  pushNotifications: false,
  smartMatchEngine: true,
};

export function createInitialDevSnapshot(): DevStoreSnapshot {
  const demoPhone = '+919876543210';
  const demoWorkerId = 'wrk_ananya_demo';

  const jobs: JobOpportunity[] = [
    {
      id: 'job_velvet_hair_01',
      salonId: 'sln_velvet_banjara',
      ownerId: 'own_rohan_01',
      salonName: 'Velvet Blade Studio',
      salonImageUrl: SALON_STUDIO_IMG,
      roleTitle: 'Senior Hair Stylist & Color Specialist',
      description:
        'Looking for an experienced hair stylist comfortable with precision cuts, global hair color, balayage blending, and keratin consultations for walk-in and appointment clients.',
      urgency: 'emergency',
      employmentType: 'temporary',
      requiredSkills: ['Hair Cutting', 'Hair Color', 'Keratin Treatment', 'Hair Styling'],
      minExperienceYears: 2,
      shiftStartTime: '10:00 AM',
      shiftEndTime: '08:00 PM',
      location: { lat: 17.4152, lng: 78.4451 },
      area: 'Banjara Hills',
      address: 'Road No. 12, Banjara Hills, Hyderabad',
      status: 'active',
      positionsNeeded: 1,
      postedAt: hoursAgo(2),
      expiresAt: hoursFromNow(18),
      urgencyRank: 2,
    },
    {
      id: 'job_aurelia_skin_02',
      salonId: 'sln_aurelia_jubilee',
      ownerId: 'own_meera_02',
      salonName: 'Aurelia Skin & Nail Atelier',
      salonImageUrl: SALON_BEAUTY_IMG,
      roleTitle: 'Beautician & Bridal Makeup Artist',
      description:
        'Premium beauty studio hiring a full-time beautician skilled in facials, threading, waxing, and event makeup. Clean hygienic workspace with steady weekday bookings.',
      urgency: 'normal',
      employmentType: 'permanent',
      requiredSkills: ['Facial', 'Threading', 'Waxing', 'Bridal Makeup'],
      minExperienceYears: 3,
      shiftStartTime: '09:30 AM',
      shiftEndTime: '07:30 PM',
      location: { lat: 17.4318, lng: 78.4094 },
      area: 'Jubilee Hills',
      address: 'Plot 44, Road No. 36, Jubilee Hills, Hyderabad',
      status: 'active',
      positionsNeeded: 2,
      postedAt: hoursAgo(5),
      expiresAt: hoursFromNow(96),
      urgencyRank: 1,
    },
    {
      id: 'job_crown_barber_03',
      salonId: 'sln_crown_madhapur',
      ownerId: 'own_kabir_03',
      salonName: 'Crown & Comb Men’s Grooming',
      salonImageUrl: SALON_STUDIO_IMG,
      roleTitle: 'Master Barber & Beard Stylist',
      description:
        'Need a reliable barber for immediate weekend coverage. Strong fade work, classic razor shaving, beard sculpting, and relaxing head massage expected.',
      urgency: 'emergency',
      employmentType: 'temporary',
      requiredSkills: ['Hair Cutting', 'Beard Styling', 'Shaving', 'Head Massage'],
      minExperienceYears: 1,
      shiftStartTime: '11:00 AM',
      shiftEndTime: '09:00 PM',
      location: { lat: 17.4486, lng: 78.3924 },
      area: 'Madhapur',
      address: '100 Feet Road, Ayyappa Society, Madhapur, Hyderabad',
      status: 'active',
      positionsNeeded: 1,
      postedAt: hoursAgo(1),
      expiresAt: hoursFromNow(12),
      urgencyRank: 2,
    },
    {
      id: 'job_lumiere_hair_04',
      salonId: 'sln_lumiere_abids',
      ownerId: 'own_farhan_04',
      salonName: 'Maison Care Salon',
      salonImageUrl: SALON_BEAUTY_IMG,
      roleTitle: 'Hair Treatment & Spa Technician',
      description:
        'Full-time opening for a calm, client-focused specialist in hair spa, keratin smoothing, scalp care, and basic haircuts.',
      urgency: 'normal',
      employmentType: 'permanent',
      requiredSkills: ['Hair Treatment', 'Hair Spa', 'Keratin Treatment', 'Hair Cutting'],
      minExperienceYears: 2,
      shiftStartTime: '09:00 AM',
      shiftEndTime: '08:00 PM',
      location: { lat: 17.3911, lng: 78.4771 },
      area: 'Abids',
      address: 'Chirag Ali Lane, Abids, Hyderabad',
      status: 'active',
      positionsNeeded: 1,
      postedAt: hoursAgo(9),
      expiresAt: hoursFromNow(120),
      urgencyRank: 1,
    },
    {
      id: 'job_petal_nails_05',
      salonId: 'sln_petal_gachibowli',
      ownerId: 'own_divya_05',
      salonName: 'Petal & Gloss Nail Lounge',
      salonImageUrl: SALON_BEAUTY_IMG,
      roleTitle: 'Nail Technician (Gel & Nail Art)',
      description:
        'Growing boutique nail lounge near Financial District seeking a creative nail technician experienced in manicures, pedicures, gel extensions, and minimalist nail art.',
      urgency: 'normal',
      employmentType: 'permanent',
      requiredSkills: ['Manicure', 'Pedicure', 'Gel Nails', 'Nail Art'],
      minExperienceYears: 1,
      shiftStartTime: '10:30 AM',
      shiftEndTime: '08:30 PM',
      location: { lat: 17.4418, lng: 78.3502 },
      area: 'Gachibowli',
      address: 'Telecom Nagar Main Road, Gachibowli, Hyderabad',
      status: 'active',
      positionsNeeded: 1,
      postedAt: hoursAgo(14),
      expiresAt: hoursFromNow(72),
      urgencyRank: 1,
    },
    {
      id: 'job_deccan_expired_06',
      salonId: 'sln_deccan_secbad',
      ownerId: 'own_sanjay_06',
      salonName: 'Deccan Classic Salon',
      salonImageUrl: SALON_STUDIO_IMG,
      roleTitle: 'Weekend Kids Haircut Specialist',
      description: 'Short-term shift requirement from last week. This listing has closed.',
      urgency: 'normal',
      employmentType: 'temporary',
      requiredSkills: ['Kids Haircut', 'Hair Cutting', 'Beard Trim'],
      minExperienceYears: 1,
      shiftStartTime: '10:00 AM',
      shiftEndTime: '06:00 PM',
      location: { lat: 17.4399, lng: 78.4983 },
      area: 'Secunderabad',
      address: 'SD Road, Secunderabad, Hyderabad',
      status: 'expired',
      positionsNeeded: 1,
      postedAt: hoursAgo(96),
      expiresAt: hoursAgo(12),
      urgencyRank: 1,
    },
  ];

  // Isolated private contacts — only unlocked inside applyToJob()
  const privateContacts: Record<string, SalonContactSecret> = {
    job_velvet_hair_01: {
      salonId: 'sln_velvet_banjara',
      jobId: 'job_velvet_hair_01',
      ownerName: 'Rohan Kulkarni',
      phoneNumber: '+919848011223',
      smsNumber: '+919848011223',
    },
    job_aurelia_skin_02: {
      salonId: 'sln_aurelia_jubilee',
      jobId: 'job_aurelia_skin_02',
      ownerName: 'Meera Reddy',
      phoneNumber: '+919849022334',
      smsNumber: '+919849022334',
    },
    job_crown_barber_03: {
      salonId: 'sln_crown_madhapur',
      jobId: 'job_crown_barber_03',
      ownerName: 'Kabir Sharma',
      phoneNumber: '+919866033445',
      smsNumber: '+919866033445',
    },
    job_lumiere_hair_04: {
      salonId: 'sln_lumiere_abids',
      jobId: 'job_lumiere_hair_04',
      ownerName: 'Farhan Siddiqui',
      phoneNumber: '+919701044556',
      smsNumber: '+919701044556',
    },
    job_petal_nails_05: {
      salonId: 'sln_petal_gachibowli',
      jobId: 'job_petal_nails_05',
      ownerName: 'Divya Nair',
      phoneNumber: '+919949055667',
      smsNumber: '+919949055667',
    },
    job_deccan_expired_06: {
      salonId: 'sln_deccan_secbad',
      jobId: 'job_deccan_expired_06',
      ownerName: 'Sanjay Rao',
      phoneNumber: '+919848066778',
      smsNumber: '+919848066778',
    },
  };

  const salons: Record<string, SalonPublicProfile> = {
    own_rohan_01: {
      ownerId: 'own_rohan_01',
      salonId: 'sln_velvet_banjara',
      ownerName: 'Rohan Kulkarni',
      salonName: 'Velvet Blade Studio',
      area: 'Banjara Hills',
      address: 'Road No. 12, Banjara Hills, Hyderabad',
      imageUrl: SALON_STUDIO_IMG,
      galleryUrls: [SALON_STUDIO_IMG, SALON_BEAUTY_IMG],
      workingHoursLabel: '10:00 AM – 09:00 PM',
      services: ['Hair Cutting', 'Hair Color', 'Keratin Treatment', 'Hair Styling', 'Beard Styling'],
      about: 'Boutique 8-chair hair and color studio serving Banjara Hills since 2019. Friendly team, clean stations, and structured shift timings.',
      verifiedBusiness: true,
      activeJobsCount: 1,
    },
    own_meera_02: {
      ownerId: 'own_meera_02',
      salonId: 'sln_aurelia_jubilee',
      ownerName: 'Meera Reddy',
      salonName: 'Aurelia Skin & Nail Atelier',
      area: 'Jubilee Hills',
      address: 'Plot 44, Road No. 36, Jubilee Hills, Hyderabad',
      imageUrl: SALON_BEAUTY_IMG,
      galleryUrls: [SALON_BEAUTY_IMG, SALON_STUDIO_IMG],
      workingHoursLabel: '09:30 AM – 08:00 PM',
      services: ['Facial', 'Threading', 'Waxing', 'Bridal Makeup', 'Manicure', 'Pedicure'],
      about: 'Modern skin, beauty, and bridal atelier focusing on calm luxury and hygienic client care.',
      verifiedBusiness: true,
      activeJobsCount: 1,
    },
    own_kabir_03: {
      ownerId: 'own_kabir_03',
      salonId: 'sln_crown_madhapur',
      ownerName: 'Kabir Sharma',
      salonName: 'Crown & Comb Men’s Grooming',
      area: 'Madhapur',
      address: '100 Feet Road, Ayyappa Society, Madhapur, Hyderabad',
      imageUrl: SALON_STUDIO_IMG,
      galleryUrls: [SALON_STUDIO_IMG],
      workingHoursLabel: '10:00 AM – 09:30 PM',
      services: ['Hair Cutting', 'Beard Styling', 'Shaving', 'Head Massage'],
      about: 'Contemporary grooming bar with steady weekday and peak weekend footfall near Hitech City.',
      verifiedBusiness: true,
      activeJobsCount: 1,
    },
    own_farhan_04: {
      ownerId: 'own_farhan_04',
      salonId: 'sln_lumiere_abids',
      ownerName: 'Farhan Siddiqui',
      salonName: 'Maison Care Salon',
      area: 'Abids',
      address: 'Chirag Ali Lane, Abids, Hyderabad',
      imageUrl: SALON_BEAUTY_IMG,
      galleryUrls: [SALON_BEAUTY_IMG],
      workingHoursLabel: '09:00 AM – 08:30 PM',
      services: ['Hair Treatment', 'Hair Spa', 'Keratin Treatment', 'Hair Cutting'],
      about: 'Established neighborhood hair care salon known for long-term stylists and loyal families.',
      verifiedBusiness: true,
      activeJobsCount: 1,
    },
    own_divya_05: {
      ownerId: 'own_divya_05',
      salonId: 'sln_petal_gachibowli',
      ownerName: 'Divya Nair',
      salonName: 'Petal & Gloss Nail Lounge',
      area: 'Gachibowli',
      address: 'Telecom Nagar Main Road, Gachibowli, Hyderabad',
      imageUrl: SALON_BEAUTY_IMG,
      galleryUrls: [SALON_BEAUTY_IMG],
      workingHoursLabel: '10:30 AM – 08:30 PM',
      services: ['Manicure', 'Pedicure', 'Gel Nails', 'Nail Art'],
      about: 'Dedicated nail spa and beauty lounge designed for creative nail technicians and repeat clientele.',
      verifiedBusiness: true,
      activeJobsCount: 1,
    },
    own_sanjay_06: {
      ownerId: 'own_sanjay_06',
      salonId: 'sln_deccan_secbad',
      ownerName: 'Sanjay Rao',
      salonName: 'Deccan Classic Salon',
      area: 'Secunderabad',
      address: 'SD Road, Secunderabad, Hyderabad',
      imageUrl: SALON_STUDIO_IMG,
      galleryUrls: [SALON_STUDIO_IMG],
      workingHoursLabel: '09:30 AM – 08:00 PM',
      services: ['Kids Haircut', 'Hair Cutting', 'Beard Trim'],
      about: 'Family-run salon serving Secunderabad for over a decade.',
      verifiedBusiness: false,
      activeJobsCount: 0,
    },
  };

  const demoWorker: WorkerProfile = {
    id: demoWorkerId,
    role: 'worker',
    phoneNumber: demoPhone,
    phoneVerified: true,
    fullName: 'Ananya Verma',
    age: 26,
    experienceYears: 4,
    currentArea: 'Banjara Hills, Hyderabad',
    photoUrl: WORKER_AVATAR,
    skills: ['Hair Cutting', 'Hair Color', 'Keratin Treatment', 'Hair Styling', 'Hair Spa'],
    preferredJobTypes: ['permanent', 'temporary'],
    openToUrgent: true,
    preferredHours: {
      openHour: 9,
      openMinute: 30,
      openPeriod: 'AM',
      closeHour: 8,
      closeMinute: 0,
      closePeriod: 'PM',
    },
    certifications: [
      {
        id: 'cert_01',
        title: 'Advanced Hair Color & Styling Diploma',
        issuer: 'Lakmé Academy Hyderabad',
        year: '2023',
        imageUrl: SALON_BEAUTY_IMG,
        uploadedAt: hoursAgo(720),
      },
    ],
    primaryLocation: { lat: 17.4126, lng: 78.4482 },
    primaryAddress: 'Banjara Hills, Hyderabad',
    radiusKm: 10,
    workZones: [
      {
        id: 'zone_01',
        label: 'Banjara Hills',
        address: 'Road No. 12, Banjara Hills, Hyderabad',
        coordinates: { lat: 17.4126, lng: 78.4482 },
        radiusKm: 8,
      },
      {
        id: 'zone_02',
        label: 'Jubilee Hills',
        address: 'Road No. 36, Jubilee Hills, Hyderabad',
        coordinates: { lat: 17.4312, lng: 78.4071 },
        radiusKm: 6,
      },
    ],
    availabilityActive: true,
    onboardingCompleted: true,
    onboardingStep: 4,
    completedSteps: [1, 2, 3, 4],
    createdAt: hoursAgo(240),
    updatedAt: hoursAgo(1),
  };

  const notifications: NotificationItem[] = [
    {
      id: 'notif_01',
      workerId: demoWorkerId,
      title: 'Urgent match nearby',
      message: 'Velvet Blade Studio in Banjara Hills needs a Hair Stylist today.',
      type: 'match',
      read: false,
      relatedJobId: 'job_velvet_hair_01',
      relatedRoute: '/worker/job/job_velvet_hair_01',
      createdAt: hoursAgo(2),
    },
    {
      id: 'notif_02',
      workerId: demoWorkerId,
      title: 'Availability broadcast active',
      message: 'Nearby salons matching your skills can now discover your profile.',
      type: 'availability',
      read: false,
      relatedRoute: '/worker/activity',
      createdAt: hoursAgo(4),
    },
    {
      id: 'notif_03',
      workerId: demoWorkerId,
      title: 'Welcome to Style Expert',
      message: 'Apply to any open salon requirement to unlock Call and SMS.',
      type: 'system',
      read: true,
      relatedRoute: '/worker/help',
      createdAt: hoursAgo(24),
    },
  ];

  const defaultAvailability: AvailabilityBroadcast = {
    id: 'avail_demo_01',
    workerId: demoWorkerId,
    status: 'active',
    workType: 'any',
    selectedSkills: ['Hair Cutting', 'Hair Color', 'Keratin Treatment', 'Hair Styling'],
    shiftWindow: {
      startDate: new Date().toISOString().slice(0, 10),
      startTime: '10:00',
      endTime: '20:00',
      durationLabel: 'Full Day (10 hrs)',
    },
    location: { lat: 17.4126, lng: 78.4482 },
    address: 'Banjara Hills, Hyderabad',
    preferredAreas: ['Banjara Hills', 'Jubilee Hills', 'Madhapur'],
    radiusKm: 10,
    notes: 'Available for immediate color, cutting, or styling shifts.',
    matchedSalonCount: 4,
    startedAt: hoursAgo(4),
    expiresAt: hoursFromNow(20),
    updatedAt: hoursAgo(4),
  };

  return {
    session: null,
    workersByPhone: { [demoPhone]: demoWorker },
    jobs,
    privateContacts,
    salons,
    savedJobIdsByWorker: { [demoWorkerId]: ['job_aurelia_skin_02'] },
    applications: [],
    availabilities: { [demoWorkerId]: defaultAvailability },
    contactLogs: [],
    notifications,
    settingsByWorker: { [demoWorkerId]: { ...DEFAULT_SETTINGS } },
    historyByWorker: {
      [demoWorkerId]: [
        {
          id: 'hist_01',
          type: 'availability',
          title: 'Availability broadcast started',
          subtitle: 'Hair Cutting, Hair Color, Keratin Treatment · 10 km radius',
          area: 'Banjara Hills',
          statusLabel: 'Active',
          timestamp: hoursAgo(4),
        },
        {
          id: 'hist_02',
          type: 'expired',
          title: 'Weekend Kids Haircut Specialist',
          subtitle: 'Deccan Classic Salon · Listing expired',
          area: 'Secunderabad',
          statusLabel: 'Expired',
          jobId: 'job_deccan_expired_06',
          timestamp: hoursAgo(12),
        },
      ],
    },
  };
}

export function loadDevSnapshot(): DevStoreSnapshot {
  if (typeof window === 'undefined') return createInitialDevSnapshot();
  try {
    const raw = window.localStorage.getItem(DEV_STORAGE_KEY);
    if (!raw) {
      const initial = createInitialDevSnapshot();
      saveDevSnapshot(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as DevStoreSnapshot;
    if (!parsed || !Array.isArray(parsed.jobs) || !parsed.workersByPhone) {
      const fresh = createInitialDevSnapshot();
      saveDevSnapshot(fresh);
      return fresh;
    }
    return parsed;
  } catch {
    return createInitialDevSnapshot();
  }
}

export function saveDevSnapshot(snapshot: DevStoreSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEV_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors in dev preview
  }
}
