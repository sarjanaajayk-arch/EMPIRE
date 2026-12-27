/**
 * Style Expert — Shared domain types aligned with Salon Partner Firestore schema.
 * Note: Internal matching weights (internalHourlyPayFactor) live strictly inside
 * server-only `jobInternal/{jobId}` and are NEVER part of client JobOpportunity types.
 */

export type UserRole = 'worker' | 'owner' | 'manager' | 'admin';

export type JobUrgency = 'normal' | 'emergency';
export type JobEmploymentType = 'temporary' | 'permanent';
export type JobStatus = 'active' | 'paused' | 'filled' | 'expired' | 'closed';

/**
 * Unified application lifecycle enum shared across Style Expert, Salon Partner,
 * Cloud Functions v2, and Firestore Security Rules.
 */
export type ApplicationStatus =
  | 'applied'
  | 'viewed'
  | 'shortlisted'
  | 'accepted'
  | 'rejected'
  | 'withdrawn'
  | 'expired'
  | 'closed';

export type OnboardingStep = 1 | 2 | 3 | 4;

export type ContactChannel = 'call' | 'sms';

export type LegalDocType = 'terms' | 'privacy' | 'refunds';

export type ActivityTabKey = 'availability' | 'saved' | 'calls' | 'history';

export interface GeoCoordinates {
  lat: number;
  lng: number;
}

export interface WorkingHours {
  openHour: number;
  openMinute: number;
  openPeriod: 'AM' | 'PM';
  closeHour: number;
  closeMinute: number;
  closePeriod: 'AM' | 'PM';
  startMinutes24?: number;
  endMinutes24?: number;
}

export interface WorkZone {
  id: string;
  label: string;
  address: string;
  coordinates: GeoCoordinates;
  geohash?: string;
  radiusKm: number;
}

export interface CertificationItem {
  id: string;
  title: string;
  issuer: string;
  year?: string;
  imageUrl: string;
  storagePath?: string;
  /** Server-only verification flag — workers cannot set or alter this field. */
  verified?: boolean;
  uploadedAt: string;
}

export interface WorkerProfile {
  id: string;
  workerId?: string;
  role: UserRole;
  phoneNumber: string;
  phoneVerified: boolean;
  fullName: string;
  age: number | null;
  experienceYears: number;
  currentArea: string;
  photoUrl: string;
  photoStoragePath?: string;
  skills: string[];
  skillsNormalized?: string[];
  preferredJobTypes: JobEmploymentType[];
  openToUrgent: boolean;
  preferredHours: WorkingHours;
  certifications: CertificationItem[];
  primaryLocation: GeoCoordinates;
  primaryGeohash?: string;
  primaryAddress: string;
  radiusKm: number;
  workZones: WorkZone[];
  preferredAreas?: string[];
  availabilityActive: boolean;
  onboardingCompleted: boolean;
  onboardingStep: OnboardingStep;
  completedSteps: OnboardingStep[];
  profileSchemaVersion?: number;
  createdAt: string;
  updatedAt: string;
}

export interface AvailabilityBroadcast {
  id: string;
  broadcastId?: string;
  workerId: string;
  status: 'active' | 'paused' | 'expired';
  workType: 'urgent' | 'standard' | 'any';
  selectedSkills: string[];
  skillsNormalized?: string[];
  shiftWindow: {
    startDate: string;
    startTime: string;
    endTime: string;
    startMinutes24?: number;
    endMinutes24?: number;
    durationLabel: string;
  };
  /** Coarse geohash cell center — never exact home coordinates. */
  location: GeoCoordinates;
  approxLocation?: GeoCoordinates;
  geohash?: string;
  address: string;
  preferredAreas: string[];
  preferredAreasNormalized?: string[];
  radiusKm: number;
  notes: string;
  matchedSalonCount: number;
  startedAt: string;
  expiresAt: string;
  updatedAt: string;
}

export type BroadcastResponseStatus = 'pending' | 'viewed' | 'accepted' | 'declined';

export interface BroadcastResponse {
  id: string;
  responseId?: string;
  broadcastId: string;
  workerId: string;
  salonId: string;
  ownerId: string;
  salonName: string;
  salonImageUrl?: string;
  area: string;
  jobId?: string;
  roleTitle?: string;
  /** Kind of availability post this salon responded to: urgent | standard | any */
  postType: AvailabilityBroadcast['workType'];
  matchedSkills: string[];
  message: string;
  shiftDate?: string;
  shiftStartTime?: string;
  shiftEndTime?: string;
  status: BroadcastResponseStatus;
  createdAt: string;
  updatedAt: string;
}

export interface JobOpportunity {
  id: string;
  jobId?: string;
  salonId: string;
  ownerId: string;
  salonName: string;
  salonImageUrl: string;
  verifiedBusiness?: boolean;
  roleTitle: string;
  description: string;
  urgency: JobUrgency;
  /** Numeric sort rank: 2 = emergency, 1 = normal. */
  urgencyRank: 1 | 2;
  employmentType: JobEmploymentType;
  requiredSkills: string[];
  requiredSkillsNormalized?: string[];
  minExperienceYears: number;
  maxExperienceYears?: number | null;
  shiftStartTime: string;
  shiftEndTime: string;
  shiftStartMinutes24?: number;
  shiftEndMinutes24?: number;
  location: GeoCoordinates;
  geohash?: string;
  area: string;
  areaNormalized?: string;
  address: string;
  status: JobStatus;
  positionsNeeded: number;
  applicationsCount?: number;
  postedAt: string;
  expiresAt: string;
}

export interface MatchedJobOpportunity extends JobOpportunity {
  distanceKm: number;
  matchScore: number;
  skillOverlapCount: number;
  isSaved: boolean;
  hasApplied: boolean;
  applicationStatus?: ApplicationStatus;
}

export interface PaginatedResult<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface SalonContactSecret {
  salonId: string;
  jobId: string;
  ownerName: string;
  phoneNumber: string;
  smsNumber: string;
}

export interface ContactAuthorization {
  grantId: string;
  workerId: string;
  ownerId: string;
  salonId: string;
  jobId: string;
  applicationId: string;
  direction: 'mutual' | 'worker_to_salon' | 'salon_to_worker';
  status: 'active' | 'revoked' | 'expired';
  workerRevealed: boolean;
  ownerRevealed: boolean;
  revokeReason?: string;
  grantedAt: string;
  revokedAt?: string;
  expiresAt?: string;
}

export interface JobApplication {
  id: string;
  applicationId?: string;
  jobId: string;
  workerId: string;
  salonId: string;
  ownerId: string;
  salonName: string;
  roleTitle: string;
  area: string;
  urgency: JobUrgency;
  employmentType: JobEmploymentType;
  status: ApplicationStatus;
  attemptCount?: number;
  statusChangedBy?: 'worker' | 'owner' | 'system';
  appliedAt: string;
  updatedAt: string;
  contactUnlocked: boolean;
  contactGrantId?: string;
  /** Populated ONLY via explicit reveal call against trusted backend endpoint. */
  unlockedContact?: SalonContactSecret;
}

export interface ContactActivityLog {
  id: string;
  logId?: string;
  workerId: string;
  jobId: string;
  applicationId: string;
  grantId?: string;
  salonId: string;
  salonName: string;
  roleTitle: string;
  channel: ContactChannel;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  notificationId?: string;
  workerId: string;
  title: string;
  message: string;
  type: 'application' | 'match' | 'availability' | 'system';
  read: boolean;
  relatedJobId?: string;
  relatedRoute?: string;
  createdAt: string;
}

export interface HistoryEntry {
  id: string;
  historyId?: string;
  type:
    | 'applied'
    | 'withdrawn'
    | 'expired'
    | 'shortlisted'
    | 'accepted'
    | 'availability'
    | 'contact'
    | 'closed';
  title: string;
  subtitle: string;
  area?: string;
  statusLabel: string;
  jobId?: string;
  timestamp: string;
}

export interface SalonPublicProfile {
  ownerId: string;
  salonId: string;
  ownerName: string;
  salonName: string;
  branchLabel?: string;
  area: string;
  address: string;
  imageUrl: string;
  galleryUrls: string[];
  workingHoursLabel: string;
  services: string[];
  about: string;
  verifiedBusiness: boolean;
  activeJobsCount: number;
  distanceKm?: number;
}

export type NotificationChimeKey = 'match_alert' | 'deal_chord' | 'soft_ping';

export interface AppSettings {
  jobAlerts: boolean;
  notificationSounds: boolean;
  selectedChime: NotificationChimeKey;
  showOnlineStatus: boolean;
  /** Explicit user-controlled preference — defaults to false. */
  shareAnalytics: boolean;
  locationAccess: boolean;
  pushNotifications: boolean;
  smartMatchEngine: boolean;
}

export interface AuthSession {
  userId: string;
  phoneNumber: string;
  email?: string;
  displayName?: string;
  roles: UserRole[];
  authenticatedAt: string;
  authMode: 'firebase_phone' | 'firebase_google';
}
