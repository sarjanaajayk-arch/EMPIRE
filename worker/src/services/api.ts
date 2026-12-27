import {
  GoogleAuthProvider,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut as firebaseSignOut,
  type ConfirmationResult,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  endAt,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAt,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getToken } from 'firebase/messaging';
import { auth, db, functions, getFirebaseMessaging } from '../lib/firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import type {
  AppSettings,
  AuthSession,
  AvailabilityBroadcast,
  BroadcastResponse,
  BroadcastResponseStatus,
  CertificationItem,
  ContactActivityLog,
  HistoryEntry,
  JobApplication,
  JobOpportunity,
  MatchedJobOpportunity,
  NotificationItem,
  OnboardingStep,
  PaginatedResult,
  SalonContactSecret,
  SalonPublicProfile,
  WorkerProfile,
} from '../types';
import {
  formatE164Indian,
  isJobExpired,
  sanitizeIndianPhoneDigits,
} from '../utils/matching';
import {
  canTransitionApplication,
  computeGeohash,
  distanceKmBetween,
  extractAreaLabel,
  fuzzLocationToCoarseCell,
  getGeohashBounds,
  getUrgencyRank,
  makeCompositeId,
  maskWorkerDisplayName,
  matchesBroadcastWorkType,
  normalizeTokens,
  validateFinalOnboarding,
  validateOnboardingStep,
  workingHoursToMinutes24,
} from '../utils/domain';
import type {
  ApplicationService,
  AuthService,
  AvailabilityService,
  JobService,
  NotificationService,
  SettingsService,
  WorkerService,
} from './contracts';

/**
 * Production Firebase mode — NO mock OTPs, NO localStorage database,
 * NO client-side self-authorization of roles or unrelated users' data.
 */
export const IS_DEV_MOCK_MODE = false;

/**
 * Starter Tier ($0/month) direct Firestore + Google Sign-In mode.
 * Defaults to `true` when `VITE_USE_CLOUD_FUNCTIONS` is not explicitly `'true'`.
 * Switching to Blaze Cloud Functions v2 later requires only setting
 * `VITE_USE_CLOUD_FUNCTIONS=true`, deploying `functions/`, and deploying `firestore.rules.blaze`.
 */
export const FREE_TIER_DIRECT_MODE = import.meta.env.VITE_USE_CLOUD_FUNCTIONS !== 'true';

export function isFreeTierDirectMode(): boolean {
  return import.meta.env.VITE_USE_CLOUD_FUNCTIONS !== 'true';
}

/**
 * Default worker settings with explicit user-controlled analytics consent (`false`).
 */
export const DEFAULT_APP_SETTINGS: AppSettings = {
  jobAlerts: true,
  notificationSounds: true,
  selectedChime: 'match_alert',
  showOnlineStatus: true,
  shareAnalytics: false,
  locationAccess: true,
  pushNotifications: false,
  smartMatchEngine: true,
};

let recaptchaVerifier: RecaptchaVerifier | null = null;
let pendingConfirmation: ConfirmationResult | null = null;

function ensureRecaptchaContainer(): HTMLElement {
  const existing = document.getElementById('style-expert-recaptcha-container');
  if (existing) return existing;
  const el = document.createElement('div');
  el.id = 'style-expert-recaptcha-container';
  el.style.position = 'fixed';
  el.style.bottom = '0';
  el.style.right = '0';
  el.style.zIndex = '0';
  document.body.appendChild(el);
  return el;
}

function getOrCreateRecaptcha(): RecaptchaVerifier {
  if (recaptchaVerifier) return recaptchaVerifier;
  const container = ensureRecaptchaContainer();
  recaptchaVerifier = new RecaptchaVerifier(auth, container, {
    size: 'invisible',
  });
  return recaptchaVerifier;
}

function resetRecaptcha(): void {
  if (recaptchaVerifier) {
    try {
      recaptchaVerifier.clear();
    } catch {
      // Ignore cleanup errors
    }
    recaptchaVerifier = null;
  }
}

function tsToIso(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (typeof value === 'string') return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof (value as { toDate?: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function formatReadableAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('auth/operation-not-allowed')) {
    return 'Phone Authentication is not enabled in the Firebase Console yet. Enable Sign-in method → Phone on project august-concord-5m2sj.';
  }
  if (raw.includes('auth/billing-not-enabled')) {
    return 'Real SMS OTP requires the Firebase Blaze plan. Upgrade billing or configure test phone numbers in Firebase Console.';
  }
  if (raw.includes('auth/invalid-app-credential') || raw.includes('auth/captcha-check-failed')) {
    return 'App verification (reCAPTCHA) failed. Verify this app domain is added to Firebase Console → Authentication → Authorized domains.';
  }
  if (raw.includes('auth/too-many-requests')) {
    return 'Too many verification attempts. Please wait a few minutes and try again.';
  }
  if (raw.includes('auth/invalid-verification-code')) {
    return 'Invalid 6-digit verification code. Please check the SMS and try again.';
  }
  if (raw.includes('auth/code-expired')) {
    return 'This verification code has expired. Tap Resend code.';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in popup was closed before finishing. Please try again.';
  }
  if (raw.includes('auth/popup-blocked')) {
    return 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
  }
  if (raw.includes('auth/cancelled-popup-request')) {
    return 'Another sign-in window is already open. Please finish or close it and try again.';
  }
  if (raw.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not authorized for Google Sign-In yet. Add it in Firebase Console → Authentication → Settings → Authorized domains on project august-concord-5m2sj.`;
  }
  return raw;
}

async function getApplicationDocId(workerId: string, jobId: string): Promise<string> {
  return isFreeTierDirectMode()
    ? `app_${workerId}_${jobId}`
    : makeCompositeId('app', workerId, jobId);
}

async function getGrantDocId(workerId: string, jobId: string): Promise<string> {
  return isFreeTierDirectMode()
    ? `grant_${workerId}_${jobId}`
    : makeCompositeId('grant', workerId, jobId);
}

function makeClientEventId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function createDirectNotification(
  uid: string,
  payload: {
    title: string;
    message: string;
    type: NotificationItem['type'];
    relatedJobId?: string;
    relatedRoute?: string;
  },
): Promise<void> {
  try {
    const notifId = makeClientEventId('notif');
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'notifications', notifId), {
      notificationId: notifId,
      title: payload.title.trim().slice(0, 160),
      message: payload.message.trim().slice(0, 500),
      type: payload.type,
      read: false,
      ...(payload.relatedJobId ? { relatedJobId: payload.relatedJobId } : {}),
      ...(payload.relatedRoute ? { relatedRoute: payload.relatedRoute } : {}),
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', uid), {
      unreadNotificationCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch {
    // Non-blocking secondary write
  }
}

async function appendDirectHistory(
  uid: string,
  payload: {
    type: HistoryEntry['type'];
    title: string;
    subtitle: string;
    statusLabel: string;
    area?: string;
    jobId?: string;
  },
): Promise<void> {
  try {
    const historyId = makeClientEventId('hist');
    await setDoc(doc(db, 'users', uid, 'history', historyId), {
      historyId,
      type: payload.type,
      title: payload.title.trim().slice(0, 160),
      subtitle: payload.subtitle.trim().slice(0, 300),
      statusLabel: payload.statusLabel.trim().slice(0, 40),
      ...(payload.area ? { area: payload.area.trim().slice(0, 120) } : {}),
      ...(payload.jobId ? { jobId: payload.jobId } : {}),
      timestamp: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit history write
  }
}

async function projectDirectWorkerDiscovery(
  workerId: string,
  profile: WorkerProfile,
  settingsOverride?: AppSettings,
  broadcastOverride?: AvailabilityBroadcast | null,
): Promise<void> {
  try {
    const [settingsSnap, broadcastSnap] = await Promise.all([
      settingsOverride ? Promise.resolve(null) : getDoc(doc(db, 'workerSettings', workerId)),
      broadcastOverride !== undefined ? Promise.resolve(null) : getDoc(doc(db, 'availabilityBroadcasts', workerId)),
    ]);

    const showOnline = settingsOverride
      ? settingsOverride.showOnlineStatus !== false
      : settingsSnap?.exists()
        ? settingsSnap.data().showOnlineStatus !== false
        : true;

    const broadcastData =
      broadcastOverride !== undefined
        ? broadcastOverride
        : broadcastSnap?.exists()
          ? mapBroadcastDoc(broadcastSnap.id, broadcastSnap.data() as Record<string, unknown>)
          : null;

    const isBroadcastLive = Boolean(
      broadcastData &&
        broadcastData.status === 'active' &&
        !isJobExpired(broadcastData.expiresAt),
    );
    const availabilityActive = Boolean(profile.availabilityActive && isBroadcastLive);
    const discoverable = Boolean(profile.onboardingCompleted && showOnline);

    const coarse = fuzzLocationToCoarseCell(profile.primaryLocation, 6);
    const hoursMinutes = workingHoursToMinutes24(profile.preferredHours);
    const safePhotoUrl =
      profile.photoUrl && profile.photoUrl.startsWith('https://')
        ? profile.photoUrl.slice(0, 1000)
        : '';

    const payload: Record<string, unknown> = {
      workerId,
      displayName: maskWorkerDisplayName(profile.fullName).slice(0, 80) || 'Salon Professional',
      photoUrl: safePhotoUrl,
      experienceYears: Math.max(0, Number(profile.experienceYears ?? 0)),
      skills: (profile.skills ?? []).slice(0, 50),
      skillsNormalized: normalizeTokens(profile.skills ?? [], 50),
      certificationCount: Array.isArray(profile.certifications) ? profile.certifications.length : 0,
      preferredJobTypes:
        Array.isArray(profile.preferredJobTypes) && profile.preferredJobTypes.length > 0
          ? profile.preferredJobTypes.slice(0, 2)
          : ['permanent'],
      openToUrgent: profile.openToUrgent !== false,
      preferredStartMinutes24: hoursMinutes.startMinutes24,
      preferredEndMinutes24: hoursMinutes.endMinutes24,
      area: extractAreaLabel(profile.currentArea || profile.primaryAddress),
      preferredAreasNormalized: normalizeTokens(
        broadcastData?.preferredAreas?.length
          ? broadcastData.preferredAreas
          : profile.preferredAreas ?? [],
        15,
      ),
      approxLocation: coarse.approxLocation,
      geohash: coarse.geohash,
      cellPrecision: coarse.cellPrecision,
      radiusKm: Math.min(20, Math.max(1, Number(profile.radiusKm ?? 10))),
      availabilityActive,
      discoverable,
      updatedAt: serverTimestamp(),
    };

    if (availabilityActive && broadcastData) {
      payload.availabilityWorkType = broadcastData.workType;
      payload.availabilityExpiresAt = Timestamp.fromDate(new Date(broadcastData.expiresAt));
    }

    await setDoc(doc(db, 'workerDiscovery', workerId), payload);
  } catch {
    // Discovery projection must not block owner profile saves
  }
}

export async function bootstrapDirectWorker(user: FirebaseUser): Promise<{
  roles: AuthSession['roles'];
  phoneNumber: string;
}> {
  const uid = user.uid;
  const userRef = doc(db, 'users', uid);
  const existingUserSnap = await getDoc(userRef);

  const safeEmail = (user.email || '').trim().slice(0, 254);
  const safeDisplayName = (user.displayName || '').trim().slice(0, 120);
  const safePhotoUrl =
    user.photoURL && user.photoURL.startsWith('https://') ? user.photoURL.slice(0, 1000) : '';
  let roles: AuthSession['roles'] = ['worker'];

  if (existingUserSnap.exists()) {
    const existingData = existingUserSnap.data();
    if (existingData.status === 'suspended' || existingData.status === 'deleted') {
      await firebaseSignOut(auth);
      throw new Error('This account is suspended or deleted. Contact support for help.');
    }
    roles = Array.isArray(existingData.roles)
      ? (existingData.roles as AuthSession['roles'])
      : ['worker'];
    await updateDoc(userRef, {
      email: safeEmail,
      displayName: safeDisplayName,
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    // Create users/{uid} FIRST so isUserActive() passes for subsequent owner docs.
    await setDoc(userRef, {
      uid,
      roles: ['worker'],
      activeApp: 'style_expert',
      email: safeEmail,
      displayName: safeDisplayName,
      phoneVerified: Boolean(user.phoneNumber),
      status: 'active',
      unreadNotificationCount: 0,
      lastLoginAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const [profileSnap, contactSnap, settingsSnap] = await Promise.all([
    getDoc(doc(db, 'workerProfiles', uid)),
    getDoc(doc(db, 'workerPrivateContacts', uid)),
    getDoc(doc(db, 'workerSettings', uid)),
  ]);

  const batch = writeBatch(db);
  let hasBatchWrites = false;

  if (!profileSnap.exists()) {
    const defaultLoc = { lat: 17.4126, lng: 78.4482 };
    batch.set(doc(db, 'workerProfiles', uid), {
      workerId: uid,
      fullName: safeDisplayName,
      age: null,
      experienceYears: 0,
      currentArea: '',
      photoUrl: safePhotoUrl,
      skills: [],
      skillsNormalized: [],
      preferredJobTypes: ['temporary', 'permanent'],
      openToUrgent: true,
      preferredHours: {
        openHour: 9,
        openMinute: 0,
        openPeriod: 'AM',
        closeHour: 8,
        closeMinute: 0,
        closePeriod: 'PM',
        startMinutes24: 540,
        endMinutes24: 1200,
      },
      certifications: [],
      primaryLocation: defaultLoc,
      primaryGeohash: computeGeohash(defaultLoc, 9),
      primaryAddress: '',
      radiusKm: 10,
      workZones: [],
      preferredAreas: [],
      availabilityActive: false,
      onboardingCompleted: false,
      onboardingStep: 1,
      completedSteps: [],
      profileSchemaVersion: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    hasBatchWrites = true;
  }

  if (!contactSnap.exists()) {
    batch.set(doc(db, 'workerPrivateContacts', uid), {
      workerId: uid,
      phoneNumber: user.phoneNumber || '',
      updatedAt: serverTimestamp(),
    });
    hasBatchWrites = true;
  }

  if (!settingsSnap.exists()) {
    batch.set(doc(db, 'workerSettings', uid), {
      ...DEFAULT_APP_SETTINGS,
      updatedAt: serverTimestamp(),
    });
    hasBatchWrites = true;
  }

  if (hasBatchWrites) {
    await batch.commit();
  }

  return {
    roles,
    phoneNumber: user.phoneNumber || String(contactSnap.data()?.phoneNumber || ''),
  };
}

async function estimateMatchedSalonCount(
  center: { lat: number; lng: number },
  radiusKm: number,
  skills: string[],
  workType: AvailabilityBroadcast['workType'] = 'any',
): Promise<number> {
  try {
    const bounds = getGeohashBounds(center, radiusKm);
    const snaps = await Promise.all(
      bounds.map(([start, end]) =>
        getDocs(
          query(
            collection(db, 'jobs'),
            where('status', '==', 'active'),
            orderBy('geohash'),
            startAt(start),
            endAt(end),
            limit(30),
          ),
        ),
      ),
    );
    const skillSet = new Set(normalizeTokens(skills, 50));
    const salonIds = new Set<string>();
    for (const snap of snaps) {
      for (const docSnap of snap.docs) {
        const d = docSnap.data();
        const expiresAt = tsToIso(d.expiresAt);
        if (isJobExpired(expiresAt)) continue;
        const jobUrgency = d.urgency === 'emergency' ? 'emergency' : 'normal';
        if (!matchesBroadcastWorkType(workType, jobUrgency)) continue;
        const loc = (d.location as { lat?: number; lng?: number }) ?? {};
        if (typeof loc.lat !== 'number' || typeof loc.lng !== 'number') continue;
        if (distanceKmBetween(center, { lat: loc.lat, lng: loc.lng }) > radiusKm) continue;
        const reqSkills = normalizeTokens(
          Array.isArray(d.requiredSkillsNormalized)
            ? (d.requiredSkillsNormalized as string[])
            : Array.isArray(d.requiredSkills)
              ? (d.requiredSkills as string[])
              : [],
          30,
        );
        if (reqSkills.length === 0 || reqSkills.some((s) => skillSet.has(s))) {
          salonIds.add(String(d.salonId || docSnap.id));
        }
      }
    }
    return salonIds.size;
  } catch {
    return 0;
  }
}

export type CodedError = Error & { code?: string };

function createCodedError(message: string, code?: string): CodedError {
  const error = new Error(message) as CodedError;
  if (code) error.code = code;
  return error;
}

function formatCallableError(err: unknown, featureName: string): CodedError {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : undefined;
  const raw = err instanceof Error ? err.message : String(err);

  if (code === 'functions/unauthenticated') {
    return createCodedError('Please sign in again to continue.', code);
  }
  if (code === 'functions/already-exists') {
    return createCodedError(raw || 'You have already applied to this opportunity.', code);
  }
  if (code === 'functions/failed-precondition') {
    return createCodedError(raw || 'This opportunity is no longer accepting applications.', code);
  }
  if (code === 'functions/permission-denied') {
    return createCodedError(raw || 'You do not have permission to access this contact.', code);
  }
  if (code === 'functions/unavailable' || code === 'functions/deadline-exceeded') {
    return createCodedError(
      'Network error while connecting to the server. Please check your connection and try again.',
      code,
    );
  }
  if (
    code === 'functions/internal' ||
    raw.includes('Failed to fetch') ||
    raw.includes('NetworkError') ||
    (code === 'functions/not-found' && /^not[-_\s]?found$/i.test(raw.trim())) ||
    raw.includes('NOT_FOUND')
  ) {
    return createCodedError(
      `${featureName} requires the trusted Cloud Functions v2 backend to be deployed to your Blaze Firebase project.`,
      code,
    );
  }
  return createCodedError(raw, code);
}

function mapWorkerDoc(
  workerId: string,
  profileData: Record<string, unknown>,
  userData?: Record<string, unknown>,
  contactData?: Record<string, unknown>,
): WorkerProfile {
  const primaryLoc = (profileData.primaryLocation as { lat?: number; latitude?: number; lng?: number; longitude?: number }) ?? {};
  const lat = typeof primaryLoc.lat === 'number' ? primaryLoc.lat : typeof primaryLoc.latitude === 'number' ? primaryLoc.latitude : 17.4126;
  const lng = typeof primaryLoc.lng === 'number' ? primaryLoc.lng : typeof primaryLoc.longitude === 'number' ? primaryLoc.longitude : 78.4482;
  const roles: WorkerProfile['role'][] = Array.isArray(userData?.roles)
    ? (userData!.roles as WorkerProfile['role'][])
    : ['worker'];

  return {
    id: workerId,
    workerId,
    role: roles[0] ?? 'worker',
    phoneNumber: String(contactData?.phoneNumber || auth.currentUser?.phoneNumber || ''),
    phoneVerified: Boolean(userData?.phoneVerified ?? Boolean(auth.currentUser?.phoneNumber)),
    fullName: String(profileData.fullName || ''),
    age: typeof profileData.age === 'number' ? profileData.age : null,
    experienceYears: Number(profileData.experienceYears ?? 0),
    currentArea: String(profileData.currentArea || ''),
    photoUrl: String(profileData.photoUrl || ''),
    photoStoragePath: profileData.photoStoragePath ? String(profileData.photoStoragePath) : undefined,
    skills: Array.isArray(profileData.skills) ? (profileData.skills as string[]) : [],
    skillsNormalized: Array.isArray(profileData.skillsNormalized)
      ? (profileData.skillsNormalized as string[])
      : undefined,
    preferredJobTypes:
      Array.isArray(profileData.preferredJobTypes) && profileData.preferredJobTypes.length > 0
        ? (profileData.preferredJobTypes as WorkerProfile['preferredJobTypes'])
        : ['permanent'],
    openToUrgent: profileData.openToUrgent !== false,
    preferredHours: (profileData.preferredHours as WorkerProfile['preferredHours']) ?? {
      openHour: 9,
      openMinute: 0,
      openPeriod: 'AM',
      closeHour: 8,
      closeMinute: 0,
      closePeriod: 'PM',
      startMinutes24: 540,
      endMinutes24: 1200,
    },
    certifications: Array.isArray(profileData.certifications)
      ? (profileData.certifications as CertificationItem[])
      : [],
    primaryLocation: { lat, lng },
    primaryGeohash: profileData.primaryGeohash ? String(profileData.primaryGeohash) : undefined,
    primaryAddress: String(profileData.primaryAddress || profileData.currentArea || ''),
    radiusKm: Math.min(20, Math.max(1, Number(profileData.radiusKm ?? 10))),
    workZones: Array.isArray(profileData.workZones)
      ? (profileData.workZones as WorkerProfile['workZones'])
      : [],
    preferredAreas: Array.isArray(profileData.preferredAreas)
      ? (profileData.preferredAreas as string[])
      : [],
    availabilityActive: Boolean(profileData.availabilityActive),
    onboardingCompleted: Boolean(profileData.onboardingCompleted),
    onboardingStep: (Number(profileData.onboardingStep) as OnboardingStep) || 1,
    completedSteps: Array.isArray(profileData.completedSteps)
      ? (profileData.completedSteps as OnboardingStep[])
      : [],
    profileSchemaVersion: Number(profileData.profileSchemaVersion ?? 1),
    createdAt: tsToIso(profileData.createdAt),
    updatedAt: tsToIso(profileData.updatedAt),
  };
}

function mapJobDoc(jobId: string, data: Record<string, unknown>): JobOpportunity {
  const loc = (data.location as { lat?: number; latitude?: number; lng?: number; longitude?: number }) ?? {};
  const urgency = data.urgency === 'emergency' ? 'emergency' : 'normal';
  return {
    id: jobId,
    jobId,
    salonId: String(data.salonId || ''),
    ownerId: String(data.ownerId || ''),
    salonName: String(data.salonName || ''),
    salonImageUrl: String(data.salonImageUrl || ''),
    verifiedBusiness: Boolean(data.verifiedBusiness),
    roleTitle: String(data.roleTitle || ''),
    description: String(data.description || ''),
    urgency,
    urgencyRank: (Number(data.urgencyRank) === 2 ? 2 : getUrgencyRank(urgency)) as 1 | 2,
    employmentType: data.employmentType === 'temporary' ? 'temporary' : 'permanent',
    requiredSkills: Array.isArray(data.requiredSkills) ? (data.requiredSkills as string[]) : [],
    requiredSkillsNormalized: Array.isArray(data.requiredSkillsNormalized)
      ? (data.requiredSkillsNormalized as string[])
      : undefined,
    minExperienceYears: Number(data.minExperienceYears ?? 0),
    maxExperienceYears: typeof data.maxExperienceYears === 'number' ? data.maxExperienceYears : null,
    shiftStartTime: String(data.shiftStartTime || '10:00'),
    shiftEndTime: String(data.shiftEndTime || '20:00'),
    shiftStartMinutes24: typeof data.shiftStartMinutes24 === 'number' ? data.shiftStartMinutes24 : undefined,
    shiftEndMinutes24: typeof data.shiftEndMinutes24 === 'number' ? data.shiftEndMinutes24 : undefined,
    location: {
      lat: typeof loc.lat === 'number' ? loc.lat : typeof loc.latitude === 'number' ? loc.latitude : 17.4126,
      lng: typeof loc.lng === 'number' ? loc.lng : typeof loc.longitude === 'number' ? loc.longitude : 78.4482,
    },
    geohash: data.geohash ? String(data.geohash) : undefined,
    area: String(data.area || ''),
    areaNormalized: data.areaNormalized ? String(data.areaNormalized) : undefined,
    address: String(data.address || ''),
    status: (data.status as JobOpportunity['status']) || 'active',
    positionsNeeded: Number(data.positionsNeeded ?? 1),
    applicationsCount: typeof data.applicationsCount === 'number' ? data.applicationsCount : undefined,
    postedAt: tsToIso(data.postedAt),
    expiresAt: tsToIso(data.expiresAt),
  };
}

function mapApplicationDoc(id: string, data: Record<string, unknown>): JobApplication {
  return {
    id,
    applicationId: id,
    jobId: String(data.jobId || ''),
    workerId: String(data.workerId || ''),
    salonId: String(data.salonId || ''),
    ownerId: String(data.ownerId || ''),
    salonName: String(data.salonName || ''),
    roleTitle: String(data.roleTitle || ''),
    area: String(data.area || ''),
    urgency: data.urgency === 'emergency' ? 'emergency' : 'normal',
    employmentType: data.employmentType === 'temporary' ? 'temporary' : 'permanent',
    status: (data.status as JobApplication['status']) || 'applied',
    attemptCount: Number(data.attemptCount ?? 1),
    statusChangedBy: (data.statusChangedBy as JobApplication['statusChangedBy']) ?? 'worker',
    appliedAt: tsToIso(data.appliedAt),
    updatedAt: tsToIso(data.updatedAt),
    contactUnlocked: Boolean(data.contactUnlocked),
    contactGrantId: data.contactGrantId ? String(data.contactGrantId) : undefined,
    // Private phone details are NEVER embedded in application queries.
    unlockedContact: undefined,
  };
}

function mapBroadcastDoc(id: string, data: Record<string, unknown>): AvailabilityBroadcast {
  const approx = (data.approxLocation as { lat?: number; lng?: number }) ?? { lat: 17.4126, lng: 78.4482 };
  const shift = (data.shiftWindow as AvailabilityBroadcast['shiftWindow']) ?? {
    startDate: new Date().toISOString().slice(0, 10),
    startTime: '10:00',
    endTime: '20:00',
    durationLabel: 'Full Day',
  };
  return {
    id,
    broadcastId: id,
    workerId: String(data.workerId || id),
    status: (data.status as AvailabilityBroadcast['status']) || 'active',
    workType:
      data.workType === 'urgent' || data.workType === 'standard' ? data.workType : 'any',
    selectedSkills: Array.isArray(data.selectedSkills) ? (data.selectedSkills as string[]) : [],
    skillsNormalized: Array.isArray(data.skillsNormalized)
      ? (data.skillsNormalized as string[])
      : undefined,
    shiftWindow: shift,
    location: {
      lat: Number(approx.lat ?? 17.4126),
      lng: Number(approx.lng ?? 78.4482),
    },
    approxLocation: {
      lat: Number(approx.lat ?? 17.4126),
      lng: Number(approx.lng ?? 78.4482),
    },
    geohash: data.geohash ? String(data.geohash) : undefined,
    address: String(data.address || ''),
    preferredAreas: Array.isArray(data.preferredAreas) ? (data.preferredAreas as string[]) : [],
    preferredAreasNormalized: Array.isArray(data.preferredAreasNormalized)
      ? (data.preferredAreasNormalized as string[])
      : undefined,
    radiusKm: Number(data.radiusKm ?? 10),
    notes: String(data.notes || ''),
    matchedSalonCount: Number(data.matchedSalonCount ?? 0),
    startedAt: tsToIso(data.startedAt),
    expiresAt: tsToIso(data.expiresAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapBroadcastResponseDoc(id: string, data: Record<string, unknown>): BroadcastResponse {
  const rawPostType = data.postType;
  const postType: BroadcastResponse['postType'] =
    rawPostType === 'urgent' || rawPostType === 'standard' ? rawPostType : 'any';
  const rawStatus = data.status;
  const status: BroadcastResponseStatus =
    rawStatus === 'viewed' || rawStatus === 'accepted' || rawStatus === 'declined'
      ? rawStatus
      : 'pending';
  return {
    id,
    responseId: id,
    broadcastId: String(data.broadcastId || data.workerId || ''),
    workerId: String(data.workerId || ''),
    salonId: String(data.salonId || ''),
    ownerId: String(data.ownerId || ''),
    salonName: String(data.salonName || 'Salon Partner'),
    salonImageUrl: data.salonImageUrl ? String(data.salonImageUrl) : undefined,
    area: String(data.area || ''),
    jobId: data.jobId ? String(data.jobId) : undefined,
    roleTitle: data.roleTitle ? String(data.roleTitle) : undefined,
    postType,
    matchedSkills: Array.isArray(data.matchedSkills) ? (data.matchedSkills as string[]) : [],
    message: String(data.message || ''),
    shiftDate: data.shiftDate ? String(data.shiftDate) : undefined,
    shiftStartTime: data.shiftStartTime ? String(data.shiftStartTime) : undefined,
    shiftEndTime: data.shiftEndTime ? String(data.shiftEndTime) : undefined,
    status,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export const authService: AuthService = {
  async getSession() {
    const user = auth.currentUser;
    if (!user) return null;
    const authMode: AuthSession['authMode'] = user.phoneNumber
      ? 'firebase_phone'
      : 'firebase_google';
    try {
      const userSnap = await getDoc(doc(db, 'users', user.uid));
      const data = userSnap.exists() ? userSnap.data() : undefined;
      if (data?.status === 'suspended' || data?.status === 'deleted') {
        await firebaseSignOut(auth);
        return null;
      }
      return {
        userId: user.uid,
        phoneNumber: user.phoneNumber || '',
        email: user.email || (data?.email ? String(data.email) : undefined),
        displayName: user.displayName || (data?.displayName ? String(data.displayName) : undefined),
        roles: Array.isArray(data?.roles) ? (data.roles as AuthSession['roles']) : ['worker'],
        authenticatedAt: new Date().toISOString(),
        authMode,
      };
    } catch {
      return {
        userId: user.uid,
        phoneNumber: user.phoneNumber || '',
        email: user.email || undefined,
        displayName: user.displayName || undefined,
        roles: ['worker'],
        authenticatedAt: new Date().toISOString(),
        authMode,
      };
    }
  },

  async signInWithGoogle() {
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const credential = await signInWithPopup(auth, provider);
      const user = credential.user;

      let roles: AuthSession['roles'] = ['worker'];
      let phoneNumber = user.phoneNumber || '';

      if (isFreeTierDirectMode()) {
        const bootstrapped = await bootstrapDirectWorker(user);
        roles = bootstrapped.roles;
        phoneNumber = bootstrapped.phoneNumber;
      } else {
        const bootstrap = httpsCallable<
          undefined,
          { uid: string; phoneNumber: string; roles: AuthSession['roles'] }
        >(functions, 'bootstrapUser');
        const res = await bootstrap();
        roles = res.data.roles;
        phoneNumber = res.data.phoneNumber || phoneNumber;
      }

      const worker = await workerService.getProfile(user.uid);
      if (!worker) {
        throw new Error('Account signed in, but worker profile could not be loaded.');
      }

      const session: AuthSession = {
        userId: user.uid,
        phoneNumber,
        email: user.email || undefined,
        displayName: user.displayName || undefined,
        roles,
        authenticatedAt: new Date().toISOString(),
        authMode: 'firebase_google',
      };
      return { session, worker };
    } catch (err) {
      throw new Error(formatReadableAuthError(err));
    }
  },

  async requestOtp(phoneDigits10) {
    if (isFreeTierDirectMode()) {
      throw new Error(
        'Mobile OTP requires the Firebase Blaze plan. Please use Continue with Google in $0 Starter Tier mode.',
      );
    }
    const digits = sanitizeIndianPhoneDigits(phoneDigits10);
    if (digits.length !== 10 || !/^[6-9]/.test(digits)) {
      throw new Error('Enter a valid 10-digit Indian mobile number starting with 6–9.');
    }
    const e164 = formatE164Indian(digits);
    try {
      const verifier = getOrCreateRecaptcha();
      pendingConfirmation = await signInWithPhoneNumber(auth, e164, verifier);
      return {
        maskedPhone: `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`,
      };
    } catch (err) {
      resetRecaptcha();
      throw new Error(formatReadableAuthError(err));
    }
  },

  async verifyOtp(phoneDigits10, code) {
    if (isFreeTierDirectMode()) {
      throw new Error(
        'Mobile OTP requires the Firebase Blaze plan. Please use Continue with Google in $0 Starter Tier mode.',
      );
    }
    if (!pendingConfirmation) {
      throw new Error('Please request a verification code first.');
    }
    if (!/^\d{6}$/.test(code.trim())) {
      throw new Error('Enter the full 6-digit verification code.');
    }
    try {
      const credential = await pendingConfirmation.confirm(code.trim());
      pendingConfirmation = null;
      resetRecaptcha();

      const uid = credential.user.uid;
      const bootstrap = httpsCallable<undefined, { uid: string; phoneNumber: string; roles: AuthSession['roles'] }>(
        functions,
        'bootstrapUser',
      );
      const bootstrapped = await bootstrap();
      const worker = await workerService.getProfile(uid);
      if (!worker) {
        throw new Error('Account bootstrap succeeded, but worker profile could not be loaded.');
      }

      const session: AuthSession = {
        userId: uid,
        phoneNumber: bootstrapped.data.phoneNumber || formatE164Indian(phoneDigits10),
        roles: bootstrapped.data.roles,
        authenticatedAt: new Date().toISOString(),
        authMode: 'firebase_phone',
      };
      return { session, worker };
    } catch (err) {
      throw new Error(formatReadableAuthError(err));
    }
  },

  async signOut() {
    pendingConfirmation = null;
    resetRecaptcha();
    await firebaseSignOut(auth);
  },

  async requestAccountDeletion() {
    if (isFreeTierDirectMode()) {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('Please sign in first.');

      try {
        const [profileSnap, discoverySnap, broadcastSnap, activeGrantsSnap, activeAppsSnap, tokensSnap] =
          await Promise.all([
            getDoc(doc(db, 'workerProfiles', uid)),
            getDoc(doc(db, 'workerDiscovery', uid)),
            getDoc(doc(db, 'availabilityBroadcasts', uid)),
            getDocs(
              query(
                collection(db, 'contactAuthorizations'),
                where('workerId', '==', uid),
                where('status', '==', 'active'),
                limit(50),
              ),
            ),
            getDocs(
              query(
                collection(db, 'applications'),
                where('workerId', '==', uid),
                where('status', 'in', ['applied', 'viewed', 'shortlisted', 'accepted']),
                limit(50),
              ),
            ),
            getDocs(
              query(
                collection(db, `users/${uid}/deviceTokens`),
                where('enabled', '==', true),
                limit(20),
              ),
            ),
          ]);

        // Commit all owner updates atomically BEFORE status becomes deletion_pending
        // (rules evaluate pre-commit state where isUserActive() is still true).
        const batch = writeBatch(db);
        if (profileSnap.exists()) {
          batch.update(profileSnap.ref, {
            availabilityActive: false,
            updatedAt: serverTimestamp(),
          });
        }
        if (discoverySnap.exists()) {
          batch.update(discoverySnap.ref, {
            availabilityActive: false,
            discoverable: false,
            updatedAt: serverTimestamp(),
          });
        }
        if (broadcastSnap.exists()) {
          batch.delete(broadcastSnap.ref);
        }
        activeGrantsSnap.docs.forEach((g) => {
          batch.update(g.ref, {
            status: 'revoked',
            revokeReason: 'account_deletion',
            revokedAt: serverTimestamp(),
          });
        });
        activeAppsSnap.docs.forEach((a) => {
          batch.update(a.ref, {
            status: 'withdrawn',
            contactUnlocked: false,
            statusChangedBy: 'worker',
            updatedAt: serverTimestamp(),
          });
        });
        tokensSnap.docs.forEach((t) => {
          batch.update(t.ref, {
            enabled: false,
            lastSeenAt: serverTimestamp(),
          });
        });
        batch.update(doc(db, 'users', uid), {
          status: 'deletion_pending',
          updatedAt: serverTimestamp(),
        });

        await batch.commit();
        pendingConfirmation = null;
        resetRecaptcha();
        await firebaseSignOut(auth);
        return {
          status: 'deletion_pending',
          revokedGrants: activeGrantsSnap.size,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
      }
    }

    try {
      const fn = httpsCallable<undefined, { status: string; revokedGrants: number }>(
        functions,
        'requestAccountDeletion',
      );
      const res = await fn();
      pendingConfirmation = null;
      resetRecaptcha();
      await firebaseSignOut(auth);
      return res.data;
    } catch (err) {
      throw formatCallableError(err, 'Requesting account deletion');
    }
  },
};

export const workerService: WorkerService = {
  async getProfile(workerId) {
    const profilePath = `workerProfiles/${workerId}`;
    try {
      const [profileSnap, userSnap, contactSnap] = await Promise.all([
        getDoc(doc(db, 'workerProfiles', workerId)),
        getDoc(doc(db, 'users', workerId)),
        getDoc(doc(db, 'workerPrivateContacts', workerId)),
      ]);
      if (!profileSnap.exists()) return null;
      return mapWorkerDoc(
        workerId,
        profileSnap.data() as Record<string, unknown>,
        userSnap.exists() ? (userSnap.data() as Record<string, unknown>) : undefined,
        contactSnap.exists() ? (contactSnap.data() as Record<string, unknown>) : undefined,
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, profilePath);
    }
  },

  async updateProfile(workerId, patch) {
    const profilePath = `workerProfiles/${workerId}`;
    try {
      const updatePayload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (patch.fullName !== undefined) updatePayload.fullName = patch.fullName.trim().slice(0, 120);
      if (patch.age !== undefined) updatePayload.age = patch.age;
      if (patch.experienceYears !== undefined) updatePayload.experienceYears = patch.experienceYears;
      if (patch.currentArea !== undefined) updatePayload.currentArea = patch.currentArea.trim().slice(0, 200);
      if (patch.photoUrl !== undefined && !patch.photoUrl.startsWith('data:')) {
        const trimmedUrl = patch.photoUrl.trim();
        updatePayload.photoUrl =
          trimmedUrl === '' || trimmedUrl.startsWith('https://')
            ? trimmedUrl.slice(0, 1000)
            : '';
      }
      if (patch.photoStoragePath !== undefined) {
        const trimmedPath = patch.photoStoragePath.trim();
        updatePayload.photoStoragePath =
          trimmedPath === '' || trimmedPath.startsWith(`workers/${workerId}/`)
            ? trimmedPath.slice(0, 300)
            : '';
      }
      if (patch.skills !== undefined) {
        const cleanSkills = patch.skills.slice(0, 50);
        updatePayload.skills = cleanSkills;
        updatePayload.skillsNormalized = normalizeTokens(cleanSkills, 50);
      }
      if (patch.preferredJobTypes !== undefined) {
        updatePayload.preferredJobTypes = patch.preferredJobTypes.slice(0, 2);
      }
      if (patch.openToUrgent !== undefined) updatePayload.openToUrgent = patch.openToUrgent;
      if (patch.preferredHours !== undefined) {
        const openHour = Math.min(12, Math.max(1, Math.round(Number(patch.preferredHours.openHour) || 9)));
        const openMinute = Math.min(59, Math.max(0, Math.round(Number(patch.preferredHours.openMinute) || 0)));
        const openPeriod = patch.preferredHours.openPeriod === 'PM' ? 'PM' : 'AM';
        const closeHour = Math.min(12, Math.max(1, Math.round(Number(patch.preferredHours.closeHour) || 8)));
        const closeMinute = Math.min(59, Math.max(0, Math.round(Number(patch.preferredHours.closeMinute) || 0)));
        const closePeriod = patch.preferredHours.closePeriod === 'AM' ? 'AM' : 'PM';
        const normalizedHours = { openHour, openMinute, openPeriod, closeHour, closeMinute, closePeriod } as const;
        updatePayload.preferredHours = {
          ...normalizedHours,
          ...workingHoursToMinutes24(normalizedHours),
        };
      }
      if (patch.primaryLocation !== undefined) {
        const lat = Number(patch.primaryLocation.lat);
        const lng = Number(patch.primaryLocation.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
          throw new Error('Primary location coordinates must be valid latitude/longitude values.');
        }
        updatePayload.primaryLocation = { lat, lng };
        updatePayload.primaryGeohash = computeGeohash({ lat, lng }, 9);
      }
      if (patch.primaryAddress !== undefined) {
        updatePayload.primaryAddress = patch.primaryAddress.trim().slice(0, 300);
      }
      if (patch.radiusKm !== undefined) {
        updatePayload.radiusKm = Math.min(20, Math.max(1, Math.round(Number(patch.radiusKm) || 10)));
      }
      if (patch.workZones !== undefined) updatePayload.workZones = patch.workZones.slice(0, 3);
      if (patch.preferredAreas !== undefined) {
        updatePayload.preferredAreas = patch.preferredAreas.slice(0, 15);
      }
      if (patch.onboardingStep !== undefined) {
        const stepNum = Math.min(4, Math.max(1, Math.floor(Number(patch.onboardingStep))));
        updatePayload.onboardingStep = stepNum;
      }
      if (patch.completedSteps !== undefined) {
        const allowed = new Set([1, 2, 3, 4]);
        updatePayload.completedSteps = Array.from(
          new Set(patch.completedSteps.map((s) => Math.floor(Number(s))).filter((s) => allowed.has(s))),
        ).sort();
      }

      await updateDoc(doc(db, 'workerProfiles', workerId), updatePayload);
      const updated = await this.getProfile(workerId);
      if (!updated) throw new Error('Profile could not be reloaded.');
      if (isFreeTierDirectMode()) {
        await projectDirectWorkerDiscovery(workerId, updated);
      }
      return updated;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, profilePath);
    }
  },

  async markOnboardingStepComplete(workerId, step, patch) {
    const check = validateOnboardingStep(step, patch);
    if (!check.valid) throw new Error(check.error);

    const existing = await this.getProfile(workerId);
    if (!existing) throw new Error('Worker profile draft not found.');

    const completedSet = new Set<OnboardingStep>([...existing.completedSteps, step]);
    const completedSteps = Array.from(completedSet).sort() as OnboardingStep[];
    const nextStep: OnboardingStep = step < 4 ? ((step + 1) as OnboardingStep) : 4;

    if (step === 4 && isFreeTierDirectMode()) {
      const merged: WorkerProfile = {
        ...existing,
        ...patch,
        onboardingStep: 4,
        completedSteps,
      };
      const finalCheck = validateFinalOnboarding(merged);
      if (!finalCheck.valid) throw new Error(finalCheck.error);

      const lat = Number(merged.primaryLocation.lat);
      const lng = Number(merged.primaryLocation.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        throw new Error('Primary location coordinates must be valid latitude/longitude values.');
      }

      const safeAddress = (merged.primaryAddress || merged.currentArea || '').trim().slice(0, 300);
      const safeArea = (merged.currentArea || merged.primaryAddress || '').trim().slice(0, 200);
      const safeRadius = Math.min(20, Math.max(1, Math.round(Number(merged.radiusKm) || 10)));
      const safeSkills = (merged.skills ?? []).slice(0, 50);

      try {
        // Single atomic update avoids partial Step 4 writes and stale rule reads.
        await updateDoc(doc(db, 'workerProfiles', workerId), {
          primaryLocation: { lat, lng },
          primaryGeohash: computeGeohash({ lat, lng }, 9),
          primaryAddress: safeAddress,
          currentArea: safeArea,
          radiusKm: safeRadius,
          skillsNormalized: normalizeTokens(safeSkills, 50),
          onboardingCompleted: true,
          onboardingStep: 4,
          completedSteps: Array.from(new Set([...completedSteps, 4])).sort(),
          updatedAt: serverTimestamp(),
        });
        const reloaded = await this.getProfile(workerId);
        if (!reloaded) throw new Error('Profile could not be reloaded.');
        await Promise.all([
          projectDirectWorkerDiscovery(workerId, reloaded),
          createDirectNotification(workerId, {
            title: 'Profile Ready for Salon Matching',
            message: 'Your Style Expert profile is live. Browse nearby jobs or broadcast your availability.',
            type: 'system',
            relatedRoute: '/worker/home',
          }),
          appendDirectHistory(workerId, {
            type: 'availability',
            title: 'Completed Worker Onboarding',
            subtitle: `${reloaded.skills.length} skills · ${reloaded.radiusKm} km radius`,
            statusLabel: 'Ready',
            area: extractAreaLabel(reloaded.primaryAddress || reloaded.currentArea),
          }),
        ]);
        return reloaded;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `workerProfiles/${workerId}`);
      }
    }

    const updated = await this.updateProfile(workerId, {
      ...patch,
      onboardingStep: nextStep,
      completedSteps,
    });

    if (step === 4) {
      const finalCheck = validateFinalOnboarding(updated);
      if (!finalCheck.valid) throw new Error(finalCheck.error);
      try {
        const completeFn = httpsCallable(functions, 'completeWorkerOnboarding');
        await completeFn();
        const reloaded = await this.getProfile(workerId);
        if (reloaded) return reloaded;
      } catch (err) {
        throw formatCallableError(err, 'Completing onboarding');
      }
    }

    return updated;
  },

  async upsertCertification(_workerId, cert) {
    if (isFreeTierDirectMode()) {
      throw new Error(
        'Certificate verification and uploads require Firebase Storage & Cloud Functions (Blaze plan). You can skip this step for now and add certificates later.',
      );
    }
    try {
      const fn = httpsCallable<typeof cert, { certifications: CertificationItem[] }>(
        functions,
        'upsertWorkerCertification',
      );
      const res = await fn(cert);
      return res.data.certifications;
    } catch (err) {
      throw formatCallableError(err, 'Saving certificate');
    }
  },

  async deleteCertification(_workerId, certId) {
    if (isFreeTierDirectMode()) {
      throw new Error(
        'Certificate management requires Firebase Storage & Cloud Functions (Blaze plan).',
      );
    }
    try {
      const fn = httpsCallable<{ certId: string }, { certifications: CertificationItem[] }>(
        functions,
        'deleteWorkerCertification',
      );
      const res = await fn({ certId });
      return res.data.certifications;
    } catch (err) {
      throw formatCallableError(err, 'Removing certificate');
    }
  },

  async getAuthorizedCertificateUrl(workerId, certId, jobId) {
    if (isFreeTierDirectMode()) {
      throw new Error(
        'Signed certificate links require Cloud Functions (Blaze plan).',
      );
    }
    try {
      const fn = httpsCallable<
        { workerId: string; certId: string; jobId?: string },
        { signedUrl: string; expiresInSeconds: number }
      >(functions, 'getAuthorizedCertificateUrl');
      const res = await fn({ workerId, certId, ...(jobId ? { jobId } : {}) });
      return res.data;
    } catch (err) {
      throw formatCallableError(err, 'Loading certificate');
    }
  },
};

export const jobService: JobService = {
  async listMatchedJobs(worker) {
    if (!isFreeTierDirectMode()) {
      // Prefer trusted server-side matching (uses jobInternal weights securely)
      try {
        const fn = httpsCallable<
          { radiusKm: number; limit: number },
          PaginatedResult<MatchedJobOpportunity>
        >(functions, 'listMatchedJobs');
        const res = await fn({ radiusKm: worker.radiusKm, limit: 30 });
        return res.data.items;
      } catch {
        // Fall through to rule-enforced geohash query below
      }
    }

    // Rule-enforced geohash query over public active `jobs` (NO internal pay factor used)
    const path = 'jobs';
    try {
      const bounds = getGeohashBounds(worker.primaryLocation, worker.radiusKm);
      const [jobSnaps, savedSnap, appSnap] = await Promise.all([
        Promise.all(
          bounds.map(([start, end]) =>
            getDocs(
              query(
                collection(db, path),
                where('status', '==', 'active'),
                orderBy('geohash'),
                startAt(start),
                endAt(end),
                limit(40),
              ),
            ),
          ),
        ),
        getDocs(query(collection(db, 'savedJobs'), where('workerId', '==', worker.id), limit(200))),
        getDocs(query(collection(db, 'applications'), where('workerId', '==', worker.id), limit(200))),
      ]);

      const savedSet = new Set(savedSnap.docs.map((d) => String(d.data().jobId)));
      const appsByJob = new Map(appSnap.docs.map((d) => [String(d.data().jobId), d.data()]));
      const workerSkillSet = new Set(normalizeTokens(worker.skills, 50));
      const seen = new Set<string>();
      const results: MatchedJobOpportunity[] = [];

      for (const snap of jobSnaps) {
        for (const docSnap of snap.docs) {
          if (seen.has(docSnap.id)) continue;
          seen.add(docSnap.id);
          const raw = mapJobDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
          if (isJobExpired(raw.expiresAt)) continue;
          const distanceKm = distanceKmBetween(worker.primaryLocation, raw.location);
          const reqNorm = normalizeTokens(raw.requiredSkillsNormalized ?? raw.requiredSkills, 30);
          const overlap = reqNorm.filter((s) => workerSkillSet.has(s)).length;
          const skillScore = reqNorm.length > 0 ? overlap / reqNorm.length : 0.5;
          const distScore = 1 - Math.min(1, distanceKm / Math.max(worker.radiusKm, 1)) * 0.5;
          const expScore =
            worker.experienceYears >= raw.minExperienceYears
              ? 1
              : Math.max(0.25, worker.experienceYears / Math.max(raw.minExperienceYears, 1));
          const app = appsByJob.get(raw.id);

          results.push({
            ...raw,
            distanceKm,
            matchScore: Math.min(100, Math.round((distScore * 0.45 + skillScore * 0.4 + expScore * 0.15) * 100)),
            skillOverlapCount: overlap,
            isSaved: savedSet.has(raw.id),
            hasApplied: Boolean(app && !['withdrawn', 'expired', 'closed'].includes(String(app.status))),
            applicationStatus: app?.status as MatchedJobOpportunity['applicationStatus'],
          });
        }
      }

      return results.sort((a, b) => {
        if (a.urgencyRank !== b.urgencyRank) return b.urgencyRank - a.urgencyRank;
        return b.matchScore - a.matchScore;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async getJobDetails(worker, jobId) {
    const path = `jobs/${jobId}`;
    try {
      const appId = await getApplicationDocId(worker.id, jobId);
      const saveId = await makeCompositeId('save', worker.id, jobId);
      const [jobSnap, appSnap, saveSnap] = await Promise.all([
        getDoc(doc(db, 'jobs', jobId)),
        getDoc(doc(db, 'applications', appId)),
        getDoc(doc(db, 'savedJobs', saveId)),
      ]);
      if (!jobSnap.exists()) return null;

      const raw = mapJobDoc(jobSnap.id, jobSnap.data() as Record<string, unknown>);
      const distanceKm = distanceKmBetween(worker.primaryLocation, raw.location);
      const workerSkillSet = new Set(normalizeTokens(worker.skills, 50));
      const reqNorm = normalizeTokens(raw.requiredSkillsNormalized ?? raw.requiredSkills, 30);
      const overlap = reqNorm.filter((s) => workerSkillSet.has(s)).length;
      const app = appSnap.exists()
        ? mapApplicationDoc(appSnap.id, appSnap.data() as Record<string, unknown>)
        : null;

      const job: MatchedJobOpportunity = {
        ...raw,
        status: isJobExpired(raw.expiresAt) && raw.status === 'active' ? 'expired' : raw.status,
        distanceKm,
        matchScore: Math.min(100, Math.round((reqNorm.length > 0 ? overlap / reqNorm.length : 0.5) * 60 + 40)),
        skillOverlapCount: overlap,
        isSaved: saveSnap.exists(),
        hasApplied: Boolean(app && !['withdrawn', 'expired', 'closed'].includes(app.status)),
        applicationStatus: app?.status,
      };

      // Private salon contact is NEVER returned by public Firestore job/application reads.
      // For already-applied jobs, JobDetailsPage automatically retrieves authorized contact
      // via applicationService.revealAuthorizedContact() (trusted server callable).
      return {
        job,
        application: app,
        unlockedContact: null,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  },

  async toggleBookmark(workerId, jobId) {
    const saveId = await makeCompositeId('save', workerId, jobId);
    const saveRef = doc(db, 'savedJobs', saveId);
    try {
      const snap = await getDoc(saveRef);
      if (snap.exists()) {
        await deleteDoc(saveRef);
        return false;
      }
      await setDoc(saveRef, {
        workerId,
        jobId,
        savedAt: serverTimestamp(),
      });
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `savedJobs/${saveId}`);
    }
  },

  async getSavedJobs(worker) {
    const path = 'savedJobs';
    try {
      const savedSnap = await getDocs(
        query(
          collection(db, path),
          where('workerId', '==', worker.id),
          orderBy('savedAt', 'desc'),
          limit(50),
        ),
      );
      if (savedSnap.empty) return [];
      const jobSnaps = await Promise.all(
        savedSnap.docs.map((d) => getDoc(doc(db, 'jobs', String(d.data().jobId)))),
      );
      return jobSnaps
        .filter((s) => s.exists())
        .map((s) => {
          const raw = mapJobDoc(s.id, s.data() as Record<string, unknown>);
          return {
            ...raw,
            distanceKm: distanceKmBetween(worker.primaryLocation, raw.location),
            matchScore: 80,
            skillOverlapCount: 0,
            isSaved: true,
            hasApplied: false,
          };
        });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async listSalonFeed(worker) {
    const path = 'salons';
    try {
      const [salonsSnap, savedSnap] = await Promise.all([
        getDocs(query(collection(db, path), where('status', '==', 'active'), limit(50))),
        getDocs(
          query(collection(db, 'savedSalons'), where('workerId', '==', worker.id), limit(100)),
        ).catch(() => null),
      ]);

      if (salonsSnap.empty) return [];

      const savedIds = new Set<string>();
      savedSnap?.docs.forEach((d) => {
        const sid = String(d.data().salonId || '');
        if (sid) savedIds.add(sid);
      });

      const items: Array<SalonPublicProfile & { isSaved: boolean }> = salonsSnap.docs.map(
        (docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          const locRaw = d.location as
            | { lat?: number; lng?: number; latitude?: number; longitude?: number }
            | undefined;
          const hasCoords =
            locRaw &&
            typeof (locRaw.lat ?? locRaw.latitude) === 'number' &&
            typeof (locRaw.lng ?? locRaw.longitude) === 'number';
          const coords = hasCoords
            ? {
                lat: Number(locRaw.lat ?? locRaw.latitude),
                lng: Number(locRaw.lng ?? locRaw.longitude),
              }
            : null;

          const distanceKm = coords
            ? distanceKmBetween(worker.primaryLocation, coords)
            : undefined;

          return {
            ownerId: String(d.ownerId || ''),
            salonId: docSnap.id,
            ownerName: String(d.ownerDisplayName || 'Salon Owner'),
            salonName: String(d.salonName || 'Salon'),
            branchLabel: d.branchLabel ? String(d.branchLabel) : undefined,
            area: String(d.area || '').trim() || 'Nearby Area',
            address: String(d.address || '').trim(),
            imageUrl: String(d.imageUrl || ''),
            galleryUrls: Array.isArray(d.galleryUrls) ? (d.galleryUrls as string[]) : [],
            workingHoursLabel: String(d.workingHoursLabel || '09:00 AM – 09:00 PM'),
            services: Array.isArray(d.services) ? (d.services as string[]) : [],
            about: String(d.about || ''),
            verifiedBusiness: Boolean(d.verifiedBusiness),
            activeJobsCount: Number(d.activeJobsCount ?? 0),
            distanceKm,
            isSaved: savedIds.has(docSnap.id),
          };
        },
      );

      return items.sort((a, b) => {
        const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
        const dbDist = b.distanceKm ?? Number.POSITIVE_INFINITY;
        if (da !== dbDist) return da - dbDist;
        return a.salonName.localeCompare(b.salonName);
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async listMatchingSalons(worker, areas, radiusKm) {
    const path = 'salons';
    try {
      const snap = await getDocs(
        query(collection(db, path), where('status', '==', 'active'), limit(50)),
      );
      if (snap.empty) return [];

      const areaTokens = areas.map((a) => a.trim().toLowerCase()).filter(Boolean);
      const safeRadius = Math.max(1, Number(radiusKm || worker.radiusKm || 10));
      const matched: Array<SalonPublicProfile & { areaMatched: boolean }> = [];

      for (const docSnap of snap.docs) {
        const d = docSnap.data() as Record<string, unknown>;
        const area = String(d.area || '').trim();
        const address = String(d.address || '').trim();
        const locRaw = d.location as { lat?: number; lng?: number; latitude?: number; longitude?: number } | undefined;
        const hasCoords =
          locRaw &&
          typeof (locRaw.lat ?? locRaw.latitude) === 'number' &&
          typeof (locRaw.lng ?? locRaw.longitude) === 'number';
        const coords = hasCoords
          ? {
              lat: Number(locRaw.lat ?? locRaw.latitude),
              lng: Number(locRaw.lng ?? locRaw.longitude),
            }
          : null;

        const distanceKm = coords
          ? distanceKmBetween(worker.primaryLocation, coords)
          : undefined;
        const areaLower = `${area} ${address}`.toLowerCase();
        const areaMatched =
          areaTokens.length > 0 &&
          areaTokens.some((tok) => areaLower.includes(tok));
        const withinRadius = distanceKm !== undefined && distanceKm <= safeRadius;

        if (!areaMatched && !withinRadius && areaTokens.length > 0) {
          continue;
        }

        matched.push({
          ownerId: String(d.ownerId || ''),
          salonId: docSnap.id,
          ownerName: String(d.ownerDisplayName || 'Salon Owner'),
          salonName: String(d.salonName || 'Salon'),
          branchLabel: d.branchLabel ? String(d.branchLabel) : undefined,
          area: area || 'Nearby Area',
          address,
          imageUrl: String(d.imageUrl || ''),
          galleryUrls: Array.isArray(d.galleryUrls) ? (d.galleryUrls as string[]) : [],
          workingHoursLabel: String(d.workingHoursLabel || '10:00 AM – 09:00 PM'),
          services: Array.isArray(d.services) ? (d.services as string[]) : [],
          about: String(d.about || ''),
          verifiedBusiness: Boolean(d.verifiedBusiness),
          activeJobsCount: Number(d.activeJobsCount ?? 0),
          distanceKm,
          areaMatched,
        });
      }

      return matched
        .sort((a, b) => {
          if (a.areaMatched !== b.areaMatched) return a.areaMatched ? -1 : 1;
          const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
          const dbDist = b.distanceKm ?? Number.POSITIVE_INFINITY;
          return da - dbDist;
        })
        .map(({ areaMatched: _ignored, ...rest }) => rest);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async toggleSaveSalon(workerId, salonId, ownerId) {
    const saveId = await makeCompositeId('ss', workerId, salonId);
    const saveRef = doc(db, 'savedSalons', saveId);
    try {
      const snap = await getDoc(saveRef);
      if (snap.exists()) {
        await deleteDoc(saveRef);
        return false;
      }
      await setDoc(saveRef, {
        workerId,
        salonId,
        ownerId,
        savedAt: serverTimestamp(),
      });
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `savedSalons/${saveId}`);
    }
  },

  async getSavedSalons(worker) {
    const path = 'savedSalons';
    try {
      const savedSnap = await getDocs(
        query(collection(db, path), where('workerId', '==', worker.id), limit(50)),
      );
      if (savedSnap.empty) return [];

      const sortedMeta = savedSnap.docs
        .map((d) => {
          const data = d.data();
          const savedAt = data.savedAt as { toMillis?: () => number } | undefined;
          return {
            salonId: String(data.salonId || ''),
            ownerId: String(data.ownerId || ''),
            savedAtMs: typeof savedAt?.toMillis === 'function' ? savedAt.toMillis() : 0,
          };
        })
        .filter((item) => item.salonId.length > 0)
        .sort((a, b) => b.savedAtMs - a.savedAtMs);

      const salonSnaps = await Promise.all(
        sortedMeta.map((item) => getDoc(doc(db, 'salons', item.salonId))),
      );

      const profiles: SalonPublicProfile[] = [];
      for (const s of salonSnaps) {
        if (!s.exists()) continue;
        const d = s.data() as Record<string, unknown>;
        const locRaw = d.location as { lat?: number; lng?: number; latitude?: number; longitude?: number } | undefined;
        const coords =
          locRaw &&
          typeof (locRaw.lat ?? locRaw.latitude) === 'number' &&
          typeof (locRaw.lng ?? locRaw.longitude) === 'number'
            ? {
                lat: Number(locRaw.lat ?? locRaw.latitude),
                lng: Number(locRaw.lng ?? locRaw.longitude),
              }
            : null;
        profiles.push({
          ownerId: String(d.ownerId || ''),
          salonId: s.id,
          ownerName: String(d.ownerDisplayName || 'Salon Owner'),
          salonName: String(d.salonName || 'Salon'),
          branchLabel: d.branchLabel ? String(d.branchLabel) : undefined,
          area: String(d.area || ''),
          address: String(d.address || ''),
          imageUrl: String(d.imageUrl || ''),
          galleryUrls: Array.isArray(d.galleryUrls) ? (d.galleryUrls as string[]) : [],
          workingHoursLabel: String(d.workingHoursLabel || '10:00 AM – 09:00 PM'),
          services: Array.isArray(d.services) ? (d.services as string[]) : [],
          about: String(d.about || ''),
          verifiedBusiness: Boolean(d.verifiedBusiness),
          activeJobsCount: Number(d.activeJobsCount ?? 0),
          distanceKm: coords ? distanceKmBetween(worker.primaryLocation, coords) : undefined,
        });
      }
      return profiles;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async getSalonPublicProfile(ownerId, workerId, preferredSalonId, workerLocation) {
    const path = 'salons';
    try {
      const salonSnap = await getDocs(
        query(
          collection(db, path),
          where('ownerId', '==', ownerId),
          where('status', '==', 'active'),
          limit(10),
        ),
      );
      if (salonSnap.empty) return null;

      const selectedDoc =
        (preferredSalonId
          ? salonSnap.docs.find((docSnap) => docSnap.id === preferredSalonId)
          : undefined) || salonSnap.docs[0];
      const d = selectedDoc.data() as Record<string, unknown>;
      const locRaw = d.location as { lat?: number; lng?: number; latitude?: number; longitude?: number } | undefined;
      const coords =
        locRaw &&
        typeof (locRaw.lat ?? locRaw.latitude) === 'number' &&
        typeof (locRaw.lng ?? locRaw.longitude) === 'number'
          ? {
              lat: Number(locRaw.lat ?? locRaw.latitude),
              lng: Number(locRaw.lng ?? locRaw.longitude),
            }
          : null;

      const profile: SalonPublicProfile = {
        ownerId: String(d.ownerId),
        salonId: selectedDoc.id,
        ownerName: String(d.ownerDisplayName || 'Salon Owner'),
        salonName: String(d.salonName || 'Salon'),
        branchLabel: d.branchLabel ? String(d.branchLabel) : undefined,
        area: String(d.area || ''),
        address: String(d.address || ''),
        imageUrl: String(d.imageUrl || ''),
        galleryUrls: Array.isArray(d.galleryUrls) ? (d.galleryUrls as string[]) : [],
        workingHoursLabel: String(d.workingHoursLabel || '10:00 AM – 09:00 PM'),
        services: Array.isArray(d.services) ? (d.services as string[]) : [],
        about: String(d.about || ''),
        verifiedBusiness: Boolean(d.verifiedBusiness),
        activeJobsCount: Number(d.activeJobsCount ?? 0),
        distanceKm:
          coords && workerLocation ? distanceKmBetween(workerLocation, coords) : undefined,
      };

      const saveId = await makeCompositeId('ss', workerId, profile.salonId);

      const [jobsSnap, appsSnap, saveSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'jobs'),
            where('ownerId', '==', ownerId),
            where('status', '==', 'active'),
            limit(20),
          ),
        ),
        getDocs(
          query(
            collection(db, 'contactAuthorizations'),
            where('workerId', '==', workerId),
            where('status', '==', 'active'),
            limit(20),
          ),
        ),
        getDoc(doc(db, 'savedSalons', saveId)),
      ]);

      const matchingGrants = appsSnap.docs
        .map((g) => g.data())
        .filter((g) => String(g.ownerId) === ownerId);
      const preferredGrant =
        matchingGrants.find((g) => String(g.salonId) === profile.salonId) || matchingGrants[0];
      const hasActiveGrant = Boolean(preferredGrant);

      let unlockedContact: SalonContactSecret | undefined;
      let unlockedPhone: string | undefined;
      let unlockedApplicationId: string | undefined;

      if (preferredGrant && typeof preferredGrant.jobId === 'string') {
        try {
          const contactSnap = await getDoc(
            doc(db, 'jobPrivateContacts', String(preferredGrant.jobId)),
          );
          if (contactSnap.exists()) {
            const c = contactSnap.data();
            const phone = String(c.phoneNumber || '');
            if (phone) {
              unlockedPhone = phone;
              unlockedApplicationId =
                typeof preferredGrant.applicationId === 'string'
                  ? preferredGrant.applicationId
                  : undefined;
              unlockedContact = {
                salonId: String(c.salonId || profile.salonId),
                jobId: String(preferredGrant.jobId),
                ownerName: String(c.ownerName || profile.ownerName),
                phoneNumber: phone,
                smsNumber: String(c.smsNumber || phone),
              };
            }
          }
        } catch {
          // If grant was revoked mid-flight or private contact absent, stay safely locked.
        }
      }

      const openJobs: MatchedJobOpportunity[] = jobsSnap.docs.map((j) => {
        const mapped = mapJobDoc(j.id, j.data() as Record<string, unknown>);
        return {
          ...mapped,
          distanceKm: workerLocation
            ? distanceKmBetween(workerLocation, mapped.location)
            : 0,
          matchScore: 80,
          skillOverlapCount: 0,
          isSaved: false,
          hasApplied: false,
        };
      });

      return {
        profile,
        hasUnlockedContact: hasActiveGrant && Boolean(unlockedContact),
        unlockedPhone,
        unlockedContact,
        unlockedApplicationId,
        isSaved: saveSnap.exists(),
        openJobs,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },
};

export const applicationService: ApplicationService = {
  async applyToJob(worker, jobId) {
    if (isFreeTierDirectMode()) {
      const uid = auth.currentUser?.uid || worker.id;
      const applicationId = await getApplicationDocId(uid, jobId);
      const grantId = await getGrantDocId(uid, jobId);
      const jobRef = doc(db, 'jobs', jobId);
      const appRef = doc(db, 'applications', applicationId);
      const grantRef = doc(db, 'contactAuthorizations', grantId);

      let txResult: {
        salonId: string;
        ownerId: string;
        salonName: string;
        roleTitle: string;
        area: string;
        urgency: JobApplication['urgency'];
        employmentType: JobApplication['employmentType'];
        attemptCount: number;
      };

      try {
        txResult = await runTransaction(db, async (tx) => {
          const [jobSnap, appSnap, grantSnap] = await Promise.all([
            tx.get(jobRef),
            tx.get(appRef),
            tx.get(grantRef),
          ]);
          if (!jobSnap.exists()) {
            throw createCodedError('This job opportunity could not be found.', 'not-found');
          }
          const job = jobSnap.data();
          const jobExpiresIso = tsToIso(job.expiresAt);
          if (job.status !== 'active' || isJobExpired(jobExpiresIso)) {
            throw createCodedError(
              'This job has expired or is no longer accepting applications.',
              'failed-precondition',
            );
          }

          const salonId = String(job.salonId || '');
          const ownerId = String(job.ownerId || '');
          const salonName = String(job.salonName || '');
          const roleTitle = String(job.roleTitle || '');
          const area = String(job.area || '');
          const urgency: JobApplication['urgency'] =
            job.urgency === 'emergency' ? 'emergency' : 'normal';
          const employmentType: JobApplication['employmentType'] =
            job.employmentType === 'temporary' ? 'temporary' : 'permanent';

          let attemptCount = 1;
          if (appSnap.exists()) {
            const existingApp = appSnap.data();
            const currentStatus = String(existingApp.status || 'applied') as JobApplication['status'];
            if (!canTransitionApplication(currentStatus, 'applied', 'worker')) {
              throw createCodedError(
                'You have already applied to this opportunity.',
                'already-exists',
              );
            }
            attemptCount = Number(existingApp.attemptCount ?? 1) + 1;
            tx.update(appRef, {
              status: 'applied',
              attemptCount,
              statusChangedBy: 'worker',
              contactUnlocked: true,
              contactGrantId: grantId,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.set(appRef, {
              applicationId,
              jobId,
              workerId: uid,
              salonId,
              ownerId,
              salonName,
              roleTitle,
              area,
              urgency,
              employmentType,
              status: 'applied',
              attemptCount: 1,
              statusChangedBy: 'worker',
              contactUnlocked: true,
              contactGrantId: grantId,
              appliedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          if (grantSnap.exists()) {
            tx.update(grantRef, {
              status: 'active',
              workerRevealed: false,
              expiresAt: job.expiresAt ?? Timestamp.fromMillis(Date.now() + 30 * 86_400_000),
            });
          } else {
            tx.set(grantRef, {
              grantId,
              applicationId,
              jobId,
              workerId: uid,
              salonId,
              ownerId,
              status: 'active',
              workerRevealed: false,
              grantedAt: serverTimestamp(),
              expiresAt: job.expiresAt ?? Timestamp.fromMillis(Date.now() + 30 * 86_400_000),
            });
          }

          return {
            salonId,
            ownerId,
            salonName,
            roleTitle,
            area,
            urgency,
            employmentType,
            attemptCount,
          };
        });
      } catch (err) {
        if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code && ['already-exists', 'failed-precondition', 'not-found'].includes(String((err as { code?: string }).code))) {
          throw err;
        }
        handleFirestoreError(err, OperationType.WRITE, `applications/${applicationId}`);
      }

      // Now that grant_{uid}_{jobId} is committed as active, read jobPrivateContacts/{jobId}
      // under rule hasActiveGrantForJob(jobId).
      let unlockedContact: SalonContactSecret | undefined;
      try {
        const contactSnap = await getDoc(doc(db, 'jobPrivateContacts', jobId));
        if (contactSnap.exists()) {
          const c = contactSnap.data();
          const phoneNumber = String(c.phoneNumber || '');
          unlockedContact = {
            salonId: String(c.salonId || txResult.salonId),
            jobId,
            ownerName: String(c.ownerName || 'Salon Owner'),
            phoneNumber,
            smsNumber: c.smsNumber ? String(c.smsNumber) : phoneNumber,
          };
          await updateDoc(grantRef, { workerRevealed: true }).catch(() => undefined);
        }
      } catch {
        // Non-fatal if salon has not populated private contact yet
      }

      await Promise.all([
        appendDirectHistory(uid, {
          type: 'applied',
          title: `Applied · ${txResult.roleTitle}`,
          subtitle: txResult.salonName,
          area: txResult.area,
          statusLabel: 'Applied',
          jobId,
        }),
        createDirectNotification(uid, {
          title: `Application Sent to ${txResult.salonName}`,
          message: unlockedContact
            ? `You applied for ${txResult.roleTitle}. Salon contact is now unlocked.`
            : `You applied for ${txResult.roleTitle}.`,
          type: 'application',
          relatedJobId: jobId,
          relatedRoute: `/worker/jobs/${jobId}`,
        }),
      ]);

      const nowIso = new Date().toISOString();
      return {
        id: applicationId,
        applicationId,
        jobId,
        workerId: uid,
        salonId: txResult.salonId,
        ownerId: txResult.ownerId,
        salonName: txResult.salonName,
        roleTitle: txResult.roleTitle,
        area: txResult.area,
        urgency: txResult.urgency,
        employmentType: txResult.employmentType,
        status: 'applied',
        attemptCount: txResult.attemptCount,
        statusChangedBy: 'worker',
        appliedAt: nowIso,
        updatedAt: nowIso,
        contactUnlocked: true,
        contactGrantId: grantId,
        unlockedContact,
      };
    }

    try {
      const fn = httpsCallable<
        { jobId: string },
        {
          applicationId: string;
          grantId: string;
          status: JobApplication['status'];
          contactUnlocked: boolean;
          attemptCount?: number;
          appliedAt?: string;
          updatedAt?: string;
          salonId?: string;
          ownerId?: string;
          salonName?: string;
          roleTitle?: string;
          area?: string;
          urgency?: JobApplication['urgency'];
          employmentType?: JobApplication['employmentType'];
          unlockedContact?: SalonContactSecret | null;
        }
      >(functions, 'applyToJob');
      const res = await fn({ jobId });
      const data = res.data;
      const authorizedContact = data.unlockedContact ?? undefined;
      const applicationId = data.applicationId || (await makeCompositeId('app', worker.id, jobId));

      try {
        const appSnap = await getDoc(doc(db, 'applications', applicationId));
        if (appSnap.exists()) {
          return {
            ...mapApplicationDoc(appSnap.id, appSnap.data() as Record<string, unknown>),
            unlockedContact: authorizedContact,
          };
        }
      } catch {
        // Follow-up read failure must not hide a confirmed server application or its contact.
      }

      if (data.status && data.grantId) {
        const nowIso = new Date().toISOString();
        return {
          id: applicationId,
          applicationId,
          jobId,
          workerId: worker.id,
          salonId: data.salonId || authorizedContact?.salonId || '',
          ownerId: data.ownerId || '',
          salonName: data.salonName || '',
          roleTitle: data.roleTitle || '',
          area: data.area || '',
          urgency: data.urgency === 'emergency' ? 'emergency' : 'normal',
          employmentType: data.employmentType === 'temporary' ? 'temporary' : 'permanent',
          status: data.status,
          attemptCount: Number(data.attemptCount ?? 1),
          statusChangedBy: 'worker',
          appliedAt: data.appliedAt || nowIso,
          updatedAt: data.updatedAt || nowIso,
          contactUnlocked: Boolean(data.contactUnlocked),
          contactGrantId: data.grantId,
          unlockedContact: authorizedContact,
        };
      }

      throw new Error('Application submitted, but record could not be loaded.');
    } catch (err) {
      throw formatCallableError(err, 'Submitting applications');
    }
  },

  async revealAuthorizedContact(jobId) {
    if (isFreeTierDirectMode()) {
      const uid = auth.currentUser?.uid;
      if (!uid) throw createCodedError('Please sign in again to continue.', 'unauthenticated');
      const grantId = await getGrantDocId(uid, jobId);
      try {
        const grantSnap = await getDoc(doc(db, 'contactAuthorizations', grantId));
        if (!grantSnap.exists() || grantSnap.data().status !== 'active') {
          throw createCodedError(
            'Contact authorization has been revoked or expired.',
            'permission-denied',
          );
        }
        const contactSnap = await getDoc(doc(db, 'jobPrivateContacts', jobId));
        if (!contactSnap.exists()) {
          throw createCodedError('Salon contact details are unavailable for this job.', 'not-found');
        }
        const c = contactSnap.data();
        const phoneNumber = String(c.phoneNumber || '');
        return {
          salonId: String(c.salonId || grantSnap.data().salonId || ''),
          jobId,
          ownerName: String(c.ownerName || 'Salon Owner'),
          phoneNumber,
          smsNumber: c.smsNumber ? String(c.smsNumber) : phoneNumber,
        };
      } catch (err) {
        if (err && typeof err === 'object' && 'code' in err && ['permission-denied', 'not-found'].includes(String((err as { code?: string }).code))) {
          throw err;
        }
        handleFirestoreError(err, OperationType.GET, `jobPrivateContacts/${jobId}`);
      }
    }

    try {
      const fn = httpsCallable<{ jobId: string }, SalonContactSecret>(
        functions,
        'revealAuthorizedContact',
      );
      const res = await fn({ jobId });
      return res.data;
    } catch (err) {
      throw formatCallableError(err, 'Loading salon contact');
    }
  },

  async listApplications(workerId) {
    const path = 'applications';
    try {
      const snap = await getDocs(
        query(
          collection(db, path),
          where('workerId', '==', workerId),
          orderBy('appliedAt', 'desc'),
          limit(50),
        ),
      );
      return snap.docs.map((d) => mapApplicationDoc(d.id, d.data() as Record<string, unknown>));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async withdrawApplication(workerId, applicationId) {
    if (isFreeTierDirectMode()) {
      const appRef = doc(db, 'applications', applicationId);
      try {
        const result = await runTransaction(db, async (tx) => {
          const appSnap = await tx.get(appRef);
          if (!appSnap.exists()) {
            throw new Error('Application not found.');
          }
          const data = appSnap.data();
          if (String(data.workerId) !== workerId) {
            throw new Error('You can only withdraw your own application.');
          }
          const currentStatus = String(data.status || 'applied') as JobApplication['status'];
          if (!canTransitionApplication(currentStatus, 'withdrawn', 'worker')) {
            throw new Error('This application can no longer be withdrawn.');
          }
          tx.update(appRef, {
            status: 'withdrawn',
            contactUnlocked: false,
            statusChangedBy: 'worker',
            updatedAt: serverTimestamp(),
          });
          const grantId = data.contactGrantId
            ? String(data.contactGrantId)
            : `grant_${workerId}_${String(data.jobId)}`;
          const grantRef = doc(db, 'contactAuthorizations', grantId);
          const grantSnap = await tx.get(grantRef);
          if (grantSnap.exists()) {
            tx.update(grantRef, {
              status: 'revoked',
              revokeReason: 'withdrawn',
              revokedAt: serverTimestamp(),
            });
          }
          return data;
        });

        await appendDirectHistory(workerId, {
          type: 'withdrawn',
          title: `Withdrew · ${String(result.roleTitle || 'Application')}`,
          subtitle: String(result.salonName || ''),
          area: result.area ? String(result.area) : undefined,
          statusLabel: 'Withdrawn',
          jobId: String(result.jobId || ''),
        });

        const updatedSnap = await getDoc(appRef);
        if (!updatedSnap.exists()) {
          throw new Error('Application not found after withdrawal.');
        }
        return mapApplicationDoc(updatedSnap.id, updatedSnap.data() as Record<string, unknown>);
      } catch (error) {
        if (error instanceof Error && (error.message.includes('withdrawn') || error.message.includes('own application') || error.message.includes('not found'))) {
          throw error;
        }
        handleFirestoreError(error, OperationType.UPDATE, `applications/${applicationId}`);
      }
    }

    try {
      const fn = httpsCallable<{ applicationId: string }, { applicationId: string }>(
        functions,
        'withdrawApplication',
      );
      await fn({ applicationId });
      const snap = await getDoc(doc(db, 'applications', applicationId));
      if (!snap.exists()) {
        throw new Error('Application not found after withdrawal.');
      }
      return mapApplicationDoc(snap.id, snap.data() as Record<string, unknown>);
    } catch (err) {
      throw formatCallableError(err, 'Withdrawing application');
    }
  },

  async logContactAction({ workerId, applicationId, channel }) {
    if (isFreeTierDirectMode()) {
      const uid = auth.currentUser?.uid || workerId;
      try {
        const appSnap = await getDoc(doc(db, 'applications', applicationId));
        if (!appSnap.exists()) throw new Error('Application not found.');
        const app = appSnap.data();
        const jobId = String(app.jobId || '');
        const grantId = app.contactGrantId
          ? String(app.contactGrantId)
          : await getGrantDocId(uid, jobId);
        const logId = makeClientEventId('log');
        await setDoc(doc(db, 'contactLogs', logId), {
          logId,
          workerId: uid,
          jobId,
          applicationId,
          grantId,
          salonId: String(app.salonId || ''),
          salonName: String(app.salonName || ''),
          roleTitle: String(app.roleTitle || ''),
          channel,
          createdAt: serverTimestamp(),
        });
        await appendDirectHistory(uid, {
          type: 'contact',
          title: `${channel.toUpperCase()} · ${String(app.salonName || 'Salon')}`,
          subtitle: String(app.roleTitle || ''),
          statusLabel: 'Contacted',
          jobId,
        });
        return {
          id: logId,
          logId,
          workerId: uid,
          jobId,
          applicationId,
          grantId,
          salonId: String(app.salonId || ''),
          salonName: String(app.salonName || ''),
          roleTitle: String(app.roleTitle || ''),
          channel,
          createdAt: new Date().toISOString(),
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'contactLogs');
      }
    }

    try {
      const fn = httpsCallable<
        { applicationId: string; channel: string },
        { logId: string }
      >(functions, 'logContactAction');
      const res = await fn({ applicationId, channel });
      return {
        id: res.data.logId,
        logId: res.data.logId,
        workerId: auth.currentUser?.uid || '',
        jobId: '',
        applicationId,
        salonId: '',
        salonName: '',
        roleTitle: '',
        channel,
        createdAt: new Date().toISOString(),
      };
    } catch (err) {
      throw formatCallableError(err, 'Logging contact action');
    }
  },

  async listContactLogs(workerId) {
    const path = 'contactLogs';
    try {
      const snap = await getDocs(
        query(
          collection(db, path),
          where('workerId', '==', workerId),
          orderBy('createdAt', 'desc'),
          limit(50),
        ),
      );
      return snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          logId: d.id,
          workerId: String(data.workerId || workerId),
          jobId: String(data.jobId || ''),
          applicationId: String(data.applicationId || ''),
          grantId: data.grantId ? String(data.grantId) : undefined,
          salonId: String(data.salonId || ''),
          salonName: String(data.salonName || ''),
          roleTitle: String(data.roleTitle || ''),
          channel: (data.channel as ContactActivityLog['channel']) || 'call',
          createdAt: tsToIso(data.createdAt),
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },
};

export const availabilityService: AvailabilityService = {
  async getAvailability(workerId) {
    const path = `availabilityBroadcasts/${workerId}`;
    try {
      const snap = await getDoc(doc(db, 'availabilityBroadcasts', workerId));
      if (!snap.exists()) return null;
      return mapBroadcastDoc(snap.id, snap.data() as Record<string, unknown>);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  },

  async saveBroadcast(worker, input) {
    if (isFreeTierDirectMode()) {
      const selectedSkills = (input.selectedSkills ?? []).slice(0, 50);
      const preferredAreas = (input.preferredAreas ?? []).slice(0, 15);
      const radiusKm = Math.min(20, Math.max(1, Number(input.radiusKm ?? 10)));
      if (selectedSkills.length < 1) {
        throw new Error('Select at least one skill for your availability broadcast.');
      }
      if (preferredAreas.length < 3) {
        throw new Error('Select at least 3 preferred areas so nearby salons can find you.');
      }

      const coarse = fuzzLocationToCoarseCell(input.location, 6);
      const matchedSalonCount = await estimateMatchedSalonCount(
        input.location,
        radiusKm,
        selectedSkills,
        input.workType,
      );
      const expiresAtDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const expiresAtTs = Timestamp.fromDate(expiresAtDate);

      try {
        const broadcastPayload = {
          broadcastId: worker.id,
          workerId: worker.id,
          status: 'active' as const,
          workType: input.workType,
          selectedSkills,
          skillsNormalized: normalizeTokens(selectedSkills, 50),
          shiftWindow: input.shiftWindow,
          approxLocation: coarse.approxLocation,
          geohash: coarse.geohash,
          address: (input.address || '').trim().slice(0, 200),
          preferredAreas,
          preferredAreasNormalized: normalizeTokens(preferredAreas, 15),
          radiusKm,
          notes: (input.notes || '').trim().slice(0, 400),
          matchedSalonCount,
          startedAt: serverTimestamp(),
          expiresAt: expiresAtTs,
          updatedAt: serverTimestamp(),
        };

        const batch = writeBatch(db);
        batch.set(doc(db, 'availabilityBroadcasts', worker.id), broadcastPayload);
        batch.update(doc(db, 'workerProfiles', worker.id), {
          availabilityActive: true,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();

        const mapped: AvailabilityBroadcast = {
          id: worker.id,
          broadcastId: worker.id,
          workerId: worker.id,
          status: 'active',
          workType: input.workType,
          selectedSkills,
          skillsNormalized: broadcastPayload.skillsNormalized,
          shiftWindow: input.shiftWindow,
          location: coarse.approxLocation,
          approxLocation: coarse.approxLocation,
          geohash: coarse.geohash,
          address: broadcastPayload.address,
          preferredAreas,
          preferredAreasNormalized: broadcastPayload.preferredAreasNormalized,
          radiusKm,
          notes: broadcastPayload.notes,
          matchedSalonCount,
          startedAt: new Date().toISOString(),
          expiresAt: expiresAtDate.toISOString(),
          updatedAt: new Date().toISOString(),
        };

        await Promise.all([
          projectDirectWorkerDiscovery(
            worker.id,
            { ...worker, availabilityActive: true },
            undefined,
            mapped,
          ),
          appendDirectHistory(worker.id, {
            type: 'availability',
            title: 'Availability Broadcast Live',
            subtitle: `${preferredAreas.slice(0, 3).join(', ')} · ${radiusKm} km`,
            statusLabel: 'Live',
          }),
          createDirectNotification(worker.id, {
            title: 'You Are Live for Nearby Salons',
            message: `Availability broadcast active for 24 hours across ${preferredAreas.length} preferred areas.`,
            type: 'availability',
            relatedRoute: '/worker/activity?tab=availability',
          }),
        ]);

        return mapped;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `availabilityBroadcasts/${worker.id}`);
      }
    }

    try {
      const fn = httpsCallable<typeof input, Record<string, unknown>>(
        functions,
        'saveAvailabilityBroadcast',
      );
      const res = await fn(input);
      return mapBroadcastDoc(String(res.data.broadcastId || auth.currentUser?.uid || ''), res.data);
    } catch (err) {
      throw formatCallableError(err, 'Publishing availability broadcast');
    }
  },

  async setAvailabilityStatus(workerId, status) {
    if (isFreeTierDirectMode()) {
      const ref = doc(db, 'availabilityBroadcasts', workerId);
      try {
        const snap = await getDoc(ref);
        if (!snap.exists()) return null;
        const current = mapBroadcastDoc(snap.id, snap.data() as Record<string, unknown>);
        if (status === 'active' && isJobExpired(current.expiresAt)) {
          throw new Error('Your previous broadcast has expired. Publish a fresh broadcast to go live.');
        }

        const batch = writeBatch(db);
        batch.update(ref, {
          status,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'workerProfiles', workerId), {
          availabilityActive: status === 'active',
          updatedAt: serverTimestamp(),
        });
        await batch.commit();

        const updatedBroadcast: AvailabilityBroadcast = {
          ...current,
          status,
          updatedAt: new Date().toISOString(),
        };
        const profile = await workerService.getProfile(workerId);
        if (profile) {
          await projectDirectWorkerDiscovery(workerId, profile, undefined, updatedBroadcast);
        }
        return updatedBroadcast;
      } catch (error) {
        if (error instanceof Error && error.message.includes('expired')) throw error;
        handleFirestoreError(error, OperationType.UPDATE, `availabilityBroadcasts/${workerId}`);
      }
    }

    try {
      const fn = httpsCallable<{ status: 'active' | 'paused' }, Record<string, unknown> | null>(
        functions,
        'setAvailabilityBroadcastStatus',
      );
      const res = await fn({ status });
      if (!res.data) return null;
      return mapBroadcastDoc(String(res.data.broadcastId || workerId), res.data);
    } catch (err) {
      throw formatCallableError(err, 'Updating availability status');
    }
  },

  async deleteBroadcast(workerId) {
    if (isFreeTierDirectMode()) {
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'availabilityBroadcasts', workerId));
        batch.update(doc(db, 'workerProfiles', workerId), {
          availabilityActive: false,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        const profile = await workerService.getProfile(workerId);
        if (profile) {
          await projectDirectWorkerDiscovery(workerId, profile, undefined, null);
        }
        return;
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `availabilityBroadcasts/${workerId}`);
      }
    }

    try {
      const fn = httpsCallable(functions, 'deleteAvailabilityBroadcast');
      await fn();
    } catch (err) {
      throw formatCallableError(err, 'Deleting availability broadcast');
    }
  },

  async listResponses(workerId) {
    const path = `availabilityBroadcasts/${workerId}/responses`;
    try {
      const snap = await getDocs(
        query(
          collection(db, 'availabilityBroadcasts', workerId, 'responses'),
          orderBy('createdAt', 'desc'),
          limit(50),
        ),
      );
      return snap.docs.map((d) => mapBroadcastResponseDoc(d.id, d.data() as Record<string, unknown>));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async respondToBroadcastOffer(workerId, responseId, status) {
    const path = `availabilityBroadcasts/${workerId}/responses/${responseId}`;
    try {
      const ref = doc(db, 'availabilityBroadcasts', workerId, 'responses', responseId);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        throw new Error('This salon response is no longer available.');
      }
      await updateDoc(ref, {
        status,
        updatedAt: serverTimestamp(),
      });
      const updated = mapBroadcastResponseDoc(snap.id, {
        ...(snap.data() as Record<string, unknown>),
        status,
        updatedAt: new Date().toISOString(),
      });
      if (status === 'accepted' || status === 'declined') {
        await appendDirectHistory(workerId, {
          type: 'availability',
          title: `${status === 'accepted' ? 'Accepted' : 'Declined'} Salon Response`,
          subtitle: `${updated.salonName} · ${updated.postType === 'urgent' ? 'Urgent Shift' : updated.postType === 'standard' ? 'Standard Shift' : 'Open to All'}`,
          statusLabel: status === 'accepted' ? 'Accepted' : 'Declined',
          area: updated.area,
          ...(updated.jobId ? { jobId: updated.jobId } : {}),
        });
      }
      return updated;
    } catch (error) {
      if (error instanceof Error && error.message.includes('no longer available')) throw error;
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },
};

export const notificationService: NotificationService = {
  async listNotifications(workerId) {
    const path = `users/${workerId}/notifications`;
    try {
      const snap = await getDocs(
        query(collection(db, path), orderBy('createdAt', 'desc'), limit(40)),
      );
      return snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          notificationId: d.id,
          workerId,
          title: String(data.title || ''),
          message: String(data.message || ''),
          type: (data.type as NotificationItem['type']) || 'system',
          read: Boolean(data.read),
          relatedJobId: data.relatedJobId ? String(data.relatedJobId) : undefined,
          relatedRoute: data.relatedRoute ? String(data.relatedRoute) : undefined,
          createdAt: tsToIso(data.createdAt),
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async markRead(workerId, notificationId) {
    const path = `users/${workerId}/notifications/${notificationId}`;
    try {
      await updateDoc(doc(db, path), { read: true });
      if (isFreeTierDirectMode()) {
        const userRef = doc(db, 'users', workerId);
        const userSnap = await getDoc(userRef);
        if (userSnap.exists()) {
          const next = Math.max(0, Number(userSnap.data().unreadNotificationCount ?? 0) - 1);
          await updateDoc(userRef, {
            unreadNotificationCount: next,
            updatedAt: serverTimestamp(),
          }).catch(() => undefined);
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async markAllRead(workerId) {
    if (!isFreeTierDirectMode()) {
      try {
        const fn = httpsCallable(functions, 'markAllNotificationsRead');
        await fn();
        return;
      } catch {
        // Fall through to owner-rule batch
      }
    }

    const path = `users/${workerId}/notifications`;
    try {
      const unread = await getDocs(
        query(collection(db, path), where('read', '==', false), limit(50)),
      );
      const batch = writeBatch(db);
      unread.docs.forEach((d) => batch.update(d.ref, { read: true }));
      if (isFreeTierDirectMode()) {
        batch.update(doc(db, 'users', workerId), {
          unreadNotificationCount: 0,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async clearAll(workerId) {
    const path = `users/${workerId}/notifications`;
    try {
      while (true) {
        const snap = await getDocs(query(collection(db, path), limit(200)));
        if (snap.empty) break;
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
        if (snap.size < 200) break;
      }
      if (isFreeTierDirectMode()) {
        await updateDoc(doc(db, 'users', workerId), {
          unreadNotificationCount: 0,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  async registerDeviceToken(workerId) {
    const messaging = await getFirebaseMessaging();
    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    if (!messaging || !vapidKey) return null;

    try {
      const swRegistration =
        typeof navigator !== 'undefined' && 'serviceWorker' in navigator
          ? await navigator.serviceWorker.register('/firebase-messaging-sw.js').catch(() => undefined)
          : undefined;
      const token = await getToken(messaging, {
        vapidKey,
        ...(swRegistration ? { serviceWorkerRegistration: swRegistration } : {}),
      });
      if (!token) return null;

      const tokenId = await makeCompositeId('tok', token);
      const tokenRef = doc(db, `users/${workerId}/deviceTokens`, tokenId);
      const existingSnap = await getDoc(tokenRef);

      if (existingSnap.exists()) {
        await updateDoc(tokenRef, {
          token,
          platform: 'web',
          appId: 'style_expert',
          enabled: true,
          lastSeenAt: serverTimestamp(),
        });
      } else {
        await setDoc(tokenRef, {
          token,
          platform: 'web',
          appId: 'style_expert',
          enabled: true,
          lastSeenAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        });
      }
      return token;
    } catch {
      return null;
    }
  },

  async disableDeviceTokens(workerId) {
    const path = `users/${workerId}/deviceTokens`;
    try {
      const snap = await getDocs(
        query(
          collection(db, path),
          where('platform', '==', 'web'),
          where('appId', '==', 'style_expert'),
          where('enabled', '==', true),
          limit(20),
        ),
      );
      if (snap.empty) return;
      const batch = writeBatch(db);
      snap.docs.forEach((docSnap) =>
        batch.update(docSnap.ref, {
          enabled: false,
          lastSeenAt: serverTimestamp(),
        }),
      );
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },
};

export const settingsService: SettingsService = {
  async getSettings(workerId) {
    const path = `workerSettings/${workerId}`;
    try {
      const snap = await getDoc(doc(db, 'workerSettings', workerId));
      if (!snap.exists()) return { ...DEFAULT_APP_SETTINGS };
      const d = snap.data();
      return {
        jobAlerts: Boolean(d.jobAlerts),
        notificationSounds: Boolean(d.notificationSounds),
        selectedChime: (d.selectedChime as AppSettings['selectedChime']) || 'match_alert',
        showOnlineStatus: Boolean(d.showOnlineStatus),
        shareAnalytics: Boolean(d.shareAnalytics),
        locationAccess: Boolean(d.locationAccess),
        pushNotifications: Boolean(d.pushNotifications),
        smartMatchEngine: Boolean(d.smartMatchEngine),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  },

  async updateSettings(workerId, patch) {
    const path = `workerSettings/${workerId}`;
    try {
      const current = await this.getSettings(workerId);
      const updated: AppSettings = { ...current, ...patch };
      await setDoc(doc(db, 'workerSettings', workerId), {
        ...updated,
        updatedAt: serverTimestamp(),
      });
      if (isFreeTierDirectMode()) {
        const profile = await workerService.getProfile(workerId);
        if (profile) {
          await projectDirectWorkerDiscovery(workerId, profile, updated);
        }
      }
      return updated;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async getHistory(workerId) {
    const path = `users/${workerId}/history`;
    try {
      const snap = await getDocs(
        query(collection(db, path), orderBy('timestamp', 'desc'), limit(50)),
      );
      return snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          historyId: d.id,
          type: (data.type as HistoryEntry['type']) || 'availability',
          title: String(data.title || ''),
          subtitle: String(data.subtitle || ''),
          area: data.area ? String(data.area) : undefined,
          statusLabel: String(data.statusLabel || ''),
          jobId: data.jobId ? String(data.jobId) : undefined,
          timestamp: tsToIso(data.timestamp),
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },
};
