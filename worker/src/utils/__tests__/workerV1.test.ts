import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  canTransitionApplication,
  validateFinalOnboarding,
  validateOnboardingStep,
} from '../domain';
import { isJobExpired, sanitizeIndianPhoneDigits } from '../matching';
import type { WorkerProfile } from '../../types';

const ROOT = process.cwd();
const readRepoFile = (relPath: string): string =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8');

const validWorkerFixture: WorkerProfile = {
  id: 'w_1',
  role: 'worker',
  phoneNumber: '+919876543210',
  phoneVerified: true,
  fullName: 'Priya Nair',
  age: 26,
  experienceYears: 4,
  currentArea: 'Banjara Hills',
  photoUrl: '',
  skills: ['Hair Styling'],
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
  availabilityActive: false,
  onboardingCompleted: false,
  onboardingStep: 4,
  completedSteps: [1, 2, 3],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

describe('Worker V1 domain & validation checks', () => {
  it('sanitizes Indian phone input and rejects invalid onboarding drafts', () => {
    expect(sanitizeIndianPhoneDigits('98765-43210')).toBe('9876543210');
    expect(validateOnboardingStep(1, { fullName: 'A', currentArea: 'Banjara Hills' }).valid).toBe(
      false,
    );
    expect(validateOnboardingStep(2, { skills: [] }).valid).toBe(false);
    expect(
      validateOnboardingStep(4, { primaryAddress: 'Banjara Hills', radiusKm: 25 }).valid,
    ).toBe(false);
    expect(validateFinalOnboarding(validWorkerFixture).valid).toBe(true);
  });

  it('correctly identifies expired job timestamps', () => {
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    const futureIso = new Date(Date.now() + 60_000).toISOString();
    expect(isJobExpired(pastIso)).toBe(true);
    expect(isJobExpired(futureIso)).toBe(false);
  });

  it('enforces strict worker/owner application transition boundaries', () => {
    expect(canTransitionApplication('applied', 'withdrawn', 'worker')).toBe(true);
    expect(canTransitionApplication('applied', 'shortlisted', 'worker')).toBe(false);
    expect(canTransitionApplication('applied', 'shortlisted', 'owner')).toBe(true);
    expect(canTransitionApplication('withdrawn', 'accepted', 'owner')).toBe(false);
    expect(canTransitionApplication('withdrawn', 'applied', 'worker')).toBe(true);
  });
});

describe('Worker V1 frontend hardening contracts', () => {
  it('does not attempt forbidden client writes to availabilityActive on ProfilePage', () => {
    const profileSrc = readRepoFile('src/pages/ProfilePage.tsx');
    expect(profileSrc).not.toMatch(/updateWorkerProfile\(\{\s*availabilityActive/);
    expect(profileSrc).toContain('await refreshWorker();');
    expect(profileSrc).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(profileSrc).not.toContain('accept="image/*"');
  });

  it('enforces strict MIME accept attributes across onboarding upload inputs', () => {
    const setupSrc = readRepoFile('src/pages/onboarding/WorkerProfileSetupPage.tsx');
    const certSrc = readRepoFile('src/pages/onboarding/WorkerCertificationsPage.tsx');
    expect(setupSrc).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(setupSrc).not.toContain('accept="image/*"');
    expect(certSrc).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(certSrc).not.toContain('accept="image/*"');
  });

  it('handles availability loading errors and Pause/Resume states accurately', () => {
    const wizardSrc = readRepoFile('src/components/activity/AvailabilityWizard.tsx');
    expect(wizardSrc).toContain('Promise.allSettled');
    expect(wizardSrc).toContain('setAvailabilityStatus(worker.id, nextStatus)');
    expect(wizardSrc).toContain('Availability Paused');
    expect(wizardSrc).toContain('Availability Expired');
    expect(wizardSrc).toContain('Availability Live');
    expect(wizardSrc).toContain('Try Again');
  });

  it('filters expired jobs and respects explicit paused availability on HomePage', () => {
    const homeSrc = readRepoFile('src/pages/HomePage.tsx');
    expect(homeSrc).toContain('isJobExpired(job.expiresAt)');
    expect(homeSrc).toMatch(
      /availability\s*\?\s*availability\.status === 'active'\s*:\s*Boolean\(worker\?\.availabilityActive\)/,
    );
  });

  it('disables device tokens on push off and wires confirmed account deletion in SettingsPage', () => {
    const settingsSrc = readRepoFile('src/pages/SettingsPage.tsx');
    const apiSrc = readRepoFile('src/services/api.ts');
    const authCtxSrc = readRepoFile('src/context/AuthContext.tsx');
    expect(settingsSrc).toContain('disableDeviceTokens(worker.id)');
    expect(settingsSrc).toContain('if (!token)');
    expect(settingsSrc).toContain('requestAccountDeletion()');
    expect(settingsSrc).not.toMatch(/window\.confirm|window\.alert/);
    expect(apiSrc).toContain('getAuthorizedCertificateUrl');
    expect(apiSrc).toContain('disableDeviceTokens');
    expect(authCtxSrc).toContain('onMessage(messaging');
    expect(authCtxSrc).toContain('Math.max(0, prev - 1)');
  });
});

describe('Worker V1 backend Cloud Functions contracts', () => {
  it('syncs workerDiscovery on both workerProfiles and workerSettings changes with expiry check', () => {
    const workersSrc = readRepoFile('functions/src/workers.ts');
    const indexSrc = readRepoFile('functions/src/index.ts');
    expect(workersSrc).toContain('export const syncWorkerDiscoveryOnSettings');
    expect(workersSrc).toContain("document: 'workerSettings/{workerId}'");
    expect(workersSrc).toContain('isBroadcastCurrentlyActive');
    expect(workersSrc).toContain('expiresMs > Date.now()');
    expect(indexSrc).toContain('syncWorkerDiscoveryOnSettings');
  });

  it('hardens markAllNotificationsRead with requireActiveUser and chunked batches', () => {
    const workersSrc = readRepoFile('functions/src/workers.ts');
    const start = workersSrc.indexOf('export const markAllNotificationsRead');
    const fnBody = workersSrc.slice(start);
    expect(fnBody).toContain('await requireActiveUser(uid)');
    expect(fnBody).toContain('commitOperationsInChunks(ops, 400)');
    expect(fnBody).toContain('.count().get()');
  });

  it('protects reviewApplicationStatus with validation and transaction and guards logContactAction expiry', () => {
    const appsSrc = readRepoFile('functions/src/applications.ts');
    const reviewStart = appsSrc.indexOf('export const reviewApplicationStatus');
    const revealStart = appsSrc.indexOf('export const revealAuthorizedContact');
    const reviewBody = appsSrc.slice(reviewStart, revealStart);
    expect(reviewBody).toContain('isValidDocId(applicationId)');
    expect(reviewBody).toContain('adminDb.runTransaction');
    expect(reviewBody).toContain('grantSnap?.exists');

    const logStart = appsSrc.indexOf('export const logContactAction');
    const logBody = appsSrc.slice(logStart);
    expect(logBody).toContain('isValidDocId(applicationId)');
    expect(logBody).toContain('CONTACT_ELIGIBLE_STATUSES.has');
    expect(logBody).toContain('grantExpiresMs <= Date.now()');
  });
});
