import type { Timestamp } from 'firebase/firestore';

export type TimePeriod = 'AM' | 'PM';
export type LocationMode = 'auto' | 'manual';
export type QuickHireStatus = 'active' | 'paused' | 'filled' | 'deactivated' | 'cancelled';
export type QuickHireCancellationReason = 'replaced_by_new_post' | 'owner_cancelled' | 'expired';
export type ApplicantStatus = 'new' | 'shortlisted' | 'called' | 'hired' | 'declined';
export type CallOutcome = 'connected' | 'no_answer' | 'scheduled' | 'hired';
export type AuditAction = 'created' | 'replaced' | 'deactivated' | 'deleted' | 'filled' | 'paused' | 'hired';

export type OwnerRoute = 'home' | 'activity' | 'profile' | 'post';
export type ActivityTab = 'activity' | 'saved' | 'calls';

export interface OwnerProfile {
  ownerId: string;
  fullName: string;
  avatarData: string;
  role: 'owner';
  onboardingComplete: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OwnerPrivateContact {
  ownerId: string;
  email: string;
  phoneNumber: string;
  phoneCountryCode: string;
  updatedAt?: Timestamp;
}

export interface SalonProfile {
  ownerId: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  locationMode: LocationMode;
  openHour: string;
  openMinute: string;
  openPeriod: TimePeriod;
  closeHour: string;
  closeMinute: string;
  closePeriod: TimePeriod;
  services: string[];
  photoCount: number;
  activeQuickHirePostId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SalonPhoto {
  photoId: string;
  ownerId: string;
  label: string;
  dataUrl: string;
  orderIndex: number;
  createdAt?: Timestamp;
}

export interface QuickHirePost {
  postId: string;
  ownerId: string;
  salonId: string;
  salonName: string;
  hireType: 'temporary';
  workerCount: number;
  skills: string[];
  radiusKm: number;
  minExperienceYears: number;
  maxExperienceYears?: number;
  shiftStart: string;
  shiftEnd: string;
  minAge?: number;
  maxAge?: number;
  startDate: string;
  endDate: string;
  status: QuickHireStatus;
  cancelledAt?: Timestamp;
  cancellationReason?: QuickHireCancellationReason;
  replacedByPostId?: string;
  applicantsCount: number;
  callsCount: number;
  aiSummary?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface QuickHireDraft {
  workerCount: number;
  skills: string[];
  radiusKm: number;
  minExperienceYears: number;
  maxExperienceYears?: number;
  shiftStart: string;
  shiftEnd: string;
  minAge?: number;
  maxAge?: number;
  startDate: string;
  endDate: string;
  aiSummary?: string;
}

export interface ApplicantRecord {
  applicantId: string;
  postId: string;
  ownerId: string;
  workerName: string;
  skills: string[];
  experienceYears: number;
  distanceKm: number;
  phone: string;
  availabilityNote: string;
  status: ApplicantStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SavedWorker {
  savedId: string;
  ownerId: string;
  workerName: string;
  primarySkills: string[];
  experienceYears: number;
  distanceKm: number;
  phone: string;
  notes: string;
  createdAt?: Timestamp;
}

export interface CallLogEntry {
  callId: string;
  ownerId: string;
  postId: string;
  workerName: string;
  phone: string;
  outcome: CallOutcome;
  notes: string;
  createdAt?: Timestamp;
}

export interface AuditArchiveEntry {
  archiveId: string;
  ownerId: string;
  action: AuditAction;
  entityType: string;
  entityId: string;
  summary: string;
  snapshotSkills: string[];
  snapshotRadiusKm: number;
  snapshotDates: string;
  createdAt?: Timestamp;
}

export interface OwnerNotification {
  notifId: string;
  ownerId: string;
  title: string;
  message: string;
  read: boolean;
  createdAt?: Timestamp;
}

export interface OwnerSettings {
  ownerId: string;
  defaultRadiusKm: number;
  defaultShiftStart: string;
  defaultShiftEnd: string;
  defaultSkills: string[];
  autoArchiveReplaced: boolean;
  updatedAt?: Timestamp;
}

export type AvailabilityPostStatus = 'active' | 'cancelled' | 'closed';
export type AvailabilityCancellationReason = 'replaced_by_new_post' | 'worker_cancelled';
export type AvailabilityResponseType = 'call_request' | 'shift_offer' | 'message';

export interface WorkerCertificate {
  id?: string;
  label?: string;
  url?: string;
}

export interface AvailableWorker {
  workerId: string;
  fullName: string;
  photoUrl: string;
  skills: string[];
  preferredAreas: string[];
  experienceYears: number;
  distanceKm: number;
  phone: string;
  availabilityStatus: 'available' | 'busy';
  age?: number;
  verified?: boolean;
  currentWorkingArea?: string;
  preferredHoursStart?: string;
  preferredHoursEnd?: string;
  workingRadiusKm?: number;
  certificateCount?: number;
  certificates?: WorkerCertificate[];
  activeAvailabilityPostId?: string;
  activeAvailabilitySummary?: string;
  activeAvailabilityUpdatedAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WorkerAvailabilityPost {
  postId: string;
  workerId: string;
  fullName: string;
  skills: string[];
  preferredAreas: string[];
  shiftStart: string;
  shiftEnd: string;
  availableDate: string;
  endDate: string;
  note: string;
  status: AvailabilityPostStatus;
  cancelledAt?: Timestamp;
  cancellationReason?: AvailabilityCancellationReason;
  replacedByPostId?: string;
  responsesCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AvailabilityResponse {
  responseId: string;
  postId: string;
  workerId: string;
  ownerId: string;
  salonName: string;
  message: string;
  responseType: AvailabilityResponseType;
  status: 'sent' | 'accepted' | 'declined';
  createdAt?: Timestamp;
}
