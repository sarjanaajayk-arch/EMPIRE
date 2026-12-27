import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SalonContactSecret, WorkerProfile } from '../../types';
import {
  canTransitionApplication,
  makeCompositeId,
  shouldRevokeContactOnTransition,
} from '../domain';

const mockHttpsCallable = vi.fn();
const mockGetDoc = vi.fn();
const mockDoc = vi.fn((_db: unknown, collectionName: string, id: string) => ({
  path: `${collectionName}/${id}`,
}));

vi.mock('firebase/functions', () => ({
  getFunctions: vi.fn(() => ({})),
  httpsCallable: (_functions: unknown, name: string) => mockHttpsCallable(name),
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  deleteDoc: vi.fn(),
  doc: (db: unknown, col: string, id: string) => mockDoc(db, col, id),
  endAt: vi.fn(),
  getDoc: (ref: { path: string }) => mockGetDoc(ref),
  getDocFromServer: vi.fn().mockResolvedValue({ exists: () => false }),
  getDocs: vi.fn(),
  getFirestore: vi.fn(() => ({})),
  increment: vi.fn((n: number) => n),
  limit: vi.fn(),
  orderBy: vi.fn(),
  query: vi.fn(),
  runTransaction: vi.fn(),
  serverTimestamp: vi.fn(() => 'SERVER_TS'),
  setDoc: vi.fn(),
  startAt: vi.fn(),
  Timestamp: class MockTimestamp {
    toDate() {
      return new Date('2026-12-22T08:00:00.000Z');
    }
  },
  updateDoc: vi.fn(),
  where: vi.fn(),
  writeBatch: vi.fn(),
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => ({ currentUser: { uid: 'worker_1', phoneNumber: '+919876543210' } })),
  GoogleAuthProvider: vi.fn(),
  RecaptchaVerifier: vi.fn(),
  signInWithPhoneNumber: vi.fn(),
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('firebase/storage', () => ({
  getStorage: vi.fn(() => ({})),
}));

vi.mock('firebase/messaging', () => ({
  getMessaging: vi.fn(() => ({})),
  getToken: vi.fn(),
  isSupported: vi.fn().mockResolvedValue(false),
}));

import { applicationService, jobService } from '../../services/api';

const sampleWorker: WorkerProfile = {
  id: 'worker_1',
  workerId: 'worker_1',
  role: 'worker',
  phoneNumber: '+919876543210',
  phoneVerified: true,
  fullName: 'Ananya Rao',
  age: 26,
  experienceYears: 5,
  currentArea: 'Banjara Hills',
  photoUrl: '',
  skills: ['Hair Cutting', 'Hair Color'],
  preferredJobTypes: ['permanent'],
  openToUrgent: true,
  preferredHours: {
    openHour: 9,
    openMinute: 0,
    openPeriod: 'AM',
    closeHour: 8,
    closeMinute: 0,
    closePeriod: 'PM',
  },
  certifications: [],
  primaryLocation: { lat: 17.4126, lng: 78.4482 },
  primaryAddress: 'Banjara Hills, Hyderabad',
  radiusKm: 10,
  workZones: [],
  preferredAreas: ['Banjara Hills', 'Jubilee Hills', 'Madhapur'],
  availabilityActive: false,
  onboardingCompleted: true,
  onboardingStep: 4,
  completedSteps: [1, 2, 3, 4],
  createdAt: '2026-12-20T00:00:00.000Z',
  updatedAt: '2026-12-20T00:00:00.000Z',
};

const sampleContact: SalonContactSecret = {
  salonId: 'salon_1',
  jobId: 'job_1',
  ownerName: 'Meera Kapoor',
  phoneNumber: '+919800012345',
  smsNumber: '+919800012345',
};

describe('worker job application & automatic contact authorization workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('VITE_USE_CLOUD_FUNCTIONS', 'true');
  });

  it('returns authorized salon contact automatically on successful applyToJob without calling revealAuthorizedContact', async () => {
    const appId = await makeCompositeId('app', 'worker_1', 'job_1');
    const grantId = await makeCompositeId('grant', 'worker_1', 'job_1');
    const callNames: string[] = [];

    mockHttpsCallable.mockImplementation((name: string) => {
      callNames.push(name);
      return async () => ({
        data: {
          applicationId: appId,
          grantId,
          status: 'applied',
          contactUnlocked: true,
          attemptCount: 1,
          appliedAt: '2026-12-22T08:00:00.000Z',
          updatedAt: '2026-12-22T08:00:00.000Z',
          salonId: 'salon_1',
          ownerId: 'owner_1',
          salonName: 'Velvet Blade Studio',
          roleTitle: 'Senior Stylist',
          area: 'Banjara Hills',
          urgency: 'emergency',
          employmentType: 'permanent',
          unlockedContact: sampleContact,
        },
      });
    });

    mockGetDoc.mockResolvedValue({
      exists: () => true,
      id: appId,
      data: () => ({
        jobId: 'job_1',
        workerId: 'worker_1',
        salonId: 'salon_1',
        ownerId: 'owner_1',
        salonName: 'Velvet Blade Studio',
        roleTitle: 'Senior Stylist',
        area: 'Banjara Hills',
        urgency: 'emergency',
        employmentType: 'permanent',
        status: 'applied',
        attemptCount: 1,
        contactUnlocked: true,
        contactGrantId: grantId,
        appliedAt: '2026-12-22T08:00:00.000Z',
        updatedAt: '2026-12-22T08:00:00.000Z',
      }),
    });

    const created = await applicationService.applyToJob(sampleWorker, 'job_1');

    expect(callNames).toEqual(['applyToJob']);
    expect(created.id).toBe(appId);
    expect(created.contactGrantId).toBe(grantId);
    expect(created.contactUnlocked).toBe(true);
    expect(created.unlockedContact).toEqual(sampleContact);
  });

  it('preserves confirmed application and authorized contact if follow-up Firestore read blips', async () => {
    const appId = await makeCompositeId('app', 'worker_1', 'job_1');
    const grantId = await makeCompositeId('grant', 'worker_1', 'job_1');

    mockHttpsCallable.mockImplementation(() => async () => ({
      data: {
        applicationId: appId,
        grantId,
        status: 'applied',
        contactUnlocked: true,
        attemptCount: 1,
        appliedAt: '2026-12-22T08:00:00.000Z',
        updatedAt: '2026-12-22T08:00:00.000Z',
        salonId: 'salon_1',
        ownerId: 'owner_1',
        salonName: 'Velvet Blade Studio',
        roleTitle: 'Senior Stylist',
        area: 'Banjara Hills',
        urgency: 'normal',
        employmentType: 'permanent',
        unlockedContact: sampleContact,
      },
    }));

    mockGetDoc.mockRejectedValue(new Error('offline'));

    const created = await applicationService.applyToJob(sampleWorker, 'job_1');
    expect(created.id).toBe(appId);
    expect(created.salonName).toBe('Velvet Blade Studio');
    expect(created.unlockedContact).toEqual(sampleContact);
  });

  it('rejects duplicate, expired/closed, unauthorized, and network errors with coded errors and never leaks contacts', async () => {
    const cases: Array<{ code: string; rawMsg: string; expectedPart: string }> = [
      {
        code: 'functions/already-exists',
        rawMsg: 'You have already applied to this opportunity.',
        expectedPart: 'already applied',
      },
      {
        code: 'functions/failed-precondition',
        rawMsg: 'This job has expired or is no longer accepting applications.',
        expectedPart: 'expired',
      },
      {
        code: 'functions/unauthenticated',
        rawMsg: 'unauthenticated',
        expectedPart: 'sign in',
      },
      {
        code: 'functions/permission-denied',
        rawMsg: 'Contact authorization has been revoked or expired.',
        expectedPart: 'revoked',
      },
      {
        code: 'functions/unavailable',
        rawMsg: 'unavailable',
        expectedPart: 'Network error',
      },
    ];

    for (const c of cases) {
      mockHttpsCallable.mockImplementation(() => async () => {
        const err = new Error(c.rawMsg) as Error & { code?: string };
        err.code = c.code;
        throw err;
      });

      await expect(applicationService.applyToJob(sampleWorker, 'job_1')).rejects.toMatchObject({
        code: c.code,
        message: expect.stringContaining(c.expectedPart),
      });
    }
  });

  it('never reads private salon contact collections directly in jobService.getJobDetails', async () => {
    const queriedPaths: string[] = [];
    mockGetDoc.mockImplementation(async (ref: { path: string }) => {
      queriedPaths.push(ref.path);
      if (ref.path === 'jobs/job_1') {
        return {
          exists: () => true,
          id: 'job_1',
          data: () => ({
            salonId: 'salon_1',
            ownerId: 'owner_1',
            salonName: 'Velvet Blade Studio',
            roleTitle: 'Senior Stylist',
            urgency: 'normal',
            employmentType: 'permanent',
            requiredSkills: ['Hair Cutting'],
            minExperienceYears: 2,
            shiftStartTime: '10:00',
            shiftEndTime: '20:00',
            location: { lat: 17.4126, lng: 78.4482 },
            area: 'Banjara Hills',
            address: 'Banjara Hills',
            status: 'active',
            positionsNeeded: 1,
            expiresAt: '2099-01-01T00:00:00.000Z',
          }),
        };
      }
      return { exists: () => false };
    });

    const result = await jobService.getJobDetails(sampleWorker, 'job_1');

    expect(result).not.toBeNull();
    expect(result?.unlockedContact).toBeNull();
    expect(queriedPaths.some((p) => p.includes('PrivateContacts'))).toBe(false);
    expect(queriedPaths.some((p) => p.startsWith('jobPrivateContacts/'))).toBe(false);
    expect(queriedPaths.some((p) => p.startsWith('salonPrivateContacts/'))).toBe(false);
  });

  it('uses deterministic collision-safe IDs so duplicate applications cannot create duplicate grants', async () => {
    const app1 = await makeCompositeId('app', 'worker_1', 'job_1');
    const app2 = await makeCompositeId('app', 'worker_1', 'job_1');
    const grant1 = await makeCompositeId('grant', 'worker_1', 'job_1');
    const grant2 = await makeCompositeId('grant', 'worker_1', 'job_1');
    const appOther = await makeCompositeId('app', 'worker_2', 'job_1');

    expect(app1).toBe(app2);
    expect(grant1).toBe(grant2);
    expect(app1).not.toBe(appOther);
    expect(app1).not.toBe(grant1);
  });

  it('enforces transition rules for duplicate apply, withdrawal revocation, and terminal job states', () => {
    expect(canTransitionApplication('applied', 'applied', 'worker')).toBe(false);
    expect(canTransitionApplication('viewed', 'applied', 'worker')).toBe(false);
    expect(canTransitionApplication('shortlisted', 'applied', 'worker')).toBe(false);
    expect(canTransitionApplication('accepted', 'applied', 'worker')).toBe(false);
    expect(canTransitionApplication('rejected', 'applied', 'worker')).toBe(false);
    expect(canTransitionApplication('expired', 'applied', 'worker')).toBe(false);
    expect(canTransitionApplication('closed', 'applied', 'worker')).toBe(false);

    expect(canTransitionApplication('applied', 'withdrawn', 'worker')).toBe(true);
    expect(canTransitionApplication('withdrawn', 'applied', 'worker')).toBe(true);
    expect(shouldRevokeContactOnTransition('withdrawn')).toBe(true);
    expect(shouldRevokeContactOnTransition('rejected')).toBe(true);
    expect(shouldRevokeContactOnTransition('expired')).toBe(true);
    expect(shouldRevokeContactOnTransition('closed')).toBe(true);
    expect(shouldRevokeContactOnTransition('applied')).toBe(false);
  });

  it('keeps server-side auth, atomic contact return, revocation checks, and deduplicated UI wired consistently', () => {
    const applicationsFn = readFileSync('./functions/src/applications.ts', 'utf8');
    expect(applicationsFn).toContain('tx.get(contactRef)');
    expect(applicationsFn).toContain('workerRevealed: Boolean(unlockedContact)');
    expect(applicationsFn).toContain('unlockedContact: result.unlockedContact');
    expect(applicationsFn).toContain("revokeReason: 'withdrawn'");
    expect(applicationsFn).toContain('CONTACT_ELIGIBLE_STATUSES.has(appSnap.data()?.status');
    expect(applicationsFn).toContain('requireActiveSalonMember(String(grant.salonId), uid)');
    expect(applicationsFn).not.toContain('Tap "Reveal Salon Contact"');

    const jobDetails = readFileSync('./src/pages/JobDetailsPage.tsx', 'utf8');
    expect(jobDetails).toContain('applyingRef.current');
    expect(jobDetails).toContain('revealingRef.current');
    expect(jobDetails).toContain('autoRevealKeyRef.current');
    expect(jobDetails).toContain('created.unlockedContact');
    expect(jobDetails).not.toContain('Reveal Salon Contact');

    const activityPage = readFileSync('./src/pages/ActivityPage.tsx', 'utf8');
    expect(activityPage).not.toContain('Reveal Salon Contact');

    const blazeRules = readFileSync('./firestore.rules.blaze', 'utf8');
    expect(blazeRules).toContain('match /jobPrivateContacts/{jobId}');
    expect(blazeRules).toContain('existing().ownerId == request.auth.uid || isAdmin()');
    expect(blazeRules).toContain('allow list, create, delete: if false;');

    const rules = readFileSync('./firestore.rules', 'utf8');
    expect(rules).toContain('match /jobPrivateContacts/{jobId}');
    expect(rules).toContain('hasActiveGrantForJob(jobId)');
    expect(rules).toContain('allow list, create, delete: if false;');
  });
});
