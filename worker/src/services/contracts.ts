import type {
  AppSettings,
  AuthSession,
  AvailabilityBroadcast,
  BroadcastResponse,
  BroadcastResponseStatus,
  CertificationItem,
  ContactActivityLog,
  ContactChannel,
  HistoryEntry,
  JobApplication,
  MatchedJobOpportunity,
  NotificationItem,
  OnboardingStep,
  SalonContactSecret,
  SalonPublicProfile,
  WorkerProfile,
} from '../types';

/**
 * Production service layer contracts implemented against Firebase Auth,
 * Cloud Firestore, Firebase Storage, Cloud Functions v2, and FCM.
 */

export interface AuthService {
  getSession(): Promise<AuthSession | null>;
  requestOtp(phoneDigits10: string): Promise<{ maskedPhone: string }>;
  verifyOtp(phoneDigits10: string, code: string): Promise<{ session: AuthSession; worker: WorkerProfile }>;
  signInWithGoogle(): Promise<{ session: AuthSession; worker: WorkerProfile }>;
  signOut(): Promise<void>;
  requestAccountDeletion(): Promise<{ status: string; revokedGrants: number }>;
}

export interface WorkerService {
  getProfile(workerId: string): Promise<WorkerProfile | null>;
  updateProfile(workerId: string, patch: Partial<WorkerProfile>): Promise<WorkerProfile>;
  markOnboardingStepComplete(
    workerId: string,
    step: OnboardingStep,
    patch: Partial<WorkerProfile>,
  ): Promise<WorkerProfile>;
  upsertCertification(
    workerId: string,
    cert: Omit<CertificationItem, 'verified' | 'uploadedAt'>,
  ): Promise<CertificationItem[]>;
  deleteCertification(workerId: string, certId: string): Promise<CertificationItem[]>;
  getAuthorizedCertificateUrl(
    workerId: string,
    certId: string,
    jobId?: string,
  ): Promise<{ signedUrl: string; expiresInSeconds: number }>;
}

export interface JobService {
  listMatchedJobs(worker: WorkerProfile): Promise<MatchedJobOpportunity[]>;
  getJobDetails(worker: WorkerProfile, jobId: string): Promise<{
    job: MatchedJobOpportunity;
    application: JobApplication | null;
    unlockedContact: SalonContactSecret | null;
  } | null>;
  toggleBookmark(workerId: string, jobId: string): Promise<boolean>;
  getSavedJobs(worker: WorkerProfile): Promise<MatchedJobOpportunity[]>;
  listSalonFeed(
    worker: WorkerProfile,
  ): Promise<Array<SalonPublicProfile & { isSaved: boolean }>>;
  listMatchingSalons(
    worker: WorkerProfile,
    areas: string[],
    radiusKm: number,
  ): Promise<SalonPublicProfile[]>;
  toggleSaveSalon(workerId: string, salonId: string, ownerId: string): Promise<boolean>;
  getSavedSalons(worker: WorkerProfile): Promise<SalonPublicProfile[]>;
  getSalonPublicProfile(
    ownerId: string,
    workerId: string,
    preferredSalonId?: string,
    workerLocation?: { lat: number; lng: number },
  ): Promise<{
    profile: SalonPublicProfile;
    hasUnlockedContact: boolean;
    unlockedPhone?: string;
    unlockedContact?: SalonContactSecret;
    unlockedApplicationId?: string;
    isSaved: boolean;
    openJobs: MatchedJobOpportunity[];
  } | null>;
}

export interface ApplicationService {
  applyToJob(worker: WorkerProfile, jobId: string): Promise<JobApplication>;
  revealAuthorizedContact(jobId: string): Promise<SalonContactSecret>;
  listApplications(workerId: string): Promise<JobApplication[]>;
  withdrawApplication(workerId: string, applicationId: string): Promise<JobApplication>;
  logContactAction(params: {
    workerId: string;
    applicationId: string;
    channel: ContactChannel;
  }): Promise<ContactActivityLog>;
  listContactLogs(workerId: string): Promise<ContactActivityLog[]>;
}

export interface AvailabilityService {
  getAvailability(workerId: string): Promise<AvailabilityBroadcast | null>;
  saveBroadcast(
    worker: WorkerProfile,
    input: Omit<
      AvailabilityBroadcast,
      'id' | 'workerId' | 'status' | 'matchedSalonCount' | 'startedAt' | 'expiresAt' | 'updatedAt'
    >,
  ): Promise<AvailabilityBroadcast>;
  setAvailabilityStatus(workerId: string, status: 'active' | 'paused'): Promise<AvailabilityBroadcast | null>;
  deleteBroadcast(workerId: string): Promise<void>;
  listResponses(workerId: string): Promise<BroadcastResponse[]>;
  respondToBroadcastOffer(
    workerId: string,
    responseId: string,
    status: Exclude<BroadcastResponseStatus, 'pending'>,
  ): Promise<BroadcastResponse>;
}

export interface NotificationService {
  listNotifications(workerId: string): Promise<NotificationItem[]>;
  markRead(workerId: string, notificationId: string): Promise<void>;
  markAllRead(workerId: string): Promise<void>;
  clearAll(workerId: string): Promise<void>;
  registerDeviceToken(workerId: string): Promise<string | null>;
  disableDeviceTokens(workerId: string): Promise<void>;
}

export interface SettingsService {
  getSettings(workerId: string): Promise<AppSettings>;
  updateSettings(workerId: string, patch: Partial<AppSettings>): Promise<AppSettings>;
  getHistory(workerId: string): Promise<HistoryEntry[]>;
}
