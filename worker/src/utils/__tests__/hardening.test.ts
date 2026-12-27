import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  extractAreaLabel,
  isValidDocId,
  isValidE164Phone,
  isValidLatLng,
  maskWorkerDisplayName,
  pickCounterShardId,
} from '../domain';

describe('backend hardening regressions', () => {
  it('masks full worker names in discovery cards', () => {
    expect(maskWorkerDisplayName('Ananya Rao')).toBe('Ananya R.');
    expect(maskWorkerDisplayName('   Meera   Kumari   Sharma ')).toBe('Meera S.');
    expect(maskWorkerDisplayName('Kabir')).toBe('Kabir');
    expect(maskWorkerDisplayName('')).toBe('Salon Professional');
  });

  it('extracts area-only labels and strips street details', () => {
    expect(extractAreaLabel('Road No. 12, Banjara Hills, Hyderabad')).toBe('Road No. 12');
    expect(extractAreaLabel('Banjara Hills')).toBe('Banjara Hills');
    expect(extractAreaLabel('')).toBe('Nearby Area');
  });

  it('validates E.164 phones, document IDs, and lat/lng bounds', () => {
    expect(isValidE164Phone('+919876543210')).toBe(true);
    expect(isValidE164Phone('9876543210')).toBe(false);
    expect(isValidE164Phone('')).toBe(false);
    expect(isValidDocId('job_velvet_01')).toBe(true);
    expect(isValidDocId('../evil')).toBe(false);
    expect(isValidDocId('')).toBe(false);
    expect(isValidLatLng({ lat: 17.4126, lng: 78.4482 })).toBe(true);
    expect(isValidLatLng({ lat: 95, lng: 78 })).toBe(false);
    expect(isValidLatLng({ lat: 17, lng: -181 })).toBe(false);
  });

  it('randomizes counter shard selection when seed is omitted', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 60; i += 1) {
      seen.add(pickCounterShardId());
    }
    expect(seen.size).toBeGreaterThan(1);
    for (const s of seen) {
      expect(s).toMatch(/^shard_[0-9]$/);
    }
  });

  it('keeps canonical project august-concord-5m2sj and asia-south1 region consistent', () => {
    const fbConfig = JSON.parse(readFileSync('./firebase-applet-config.json', 'utf8'));
    expect(fbConfig.projectId).toBe('august-concord-5m2sj');
    expect(fbConfig.firestoreDatabaseId).toBe('ai-studio-styleexpert-144e2380-0f1d-48f9-984c-dc185403d22b');
    expect(fbConfig.storageBucket).toBe('august-concord-5m2sj.firebasestorage.app');

    const functionsConfig = readFileSync('./functions/src/config.ts', 'utf8');
    expect(functionsConfig).toContain("'asia-south1'");
    expect(functionsConfig).not.toContain('asia-southeast1');

    const clientFirebase = readFileSync('./src/lib/firebase.ts', 'utf8');
    expect(clientFirebase).toContain("'asia-south1'");
    expect(clientFirebase).not.toContain('asia-southeast1');

    const sw = readFileSync('./public/firebase-messaging-sw.js', 'utf8');
    expect(sw).toContain('august-concord-5m2sj');
  });

  it('enforces <= 400 batch ops cap and required composite indexes', () => {
    const batchSource = readFileSync('./functions/src/batch.ts', 'utf8');
    expect(batchSource).toContain('MAX_SAFE_BATCH_OPS = 400');

    const availSource = readFileSync('./functions/src/availability.ts', 'utf8');
    expect(availSource).toContain('commitOperationsInChunks(ops, 400)');
    expect(availSource).toContain('setAvailabilityBroadcastStatus');

    const authSource = readFileSync('./functions/src/auth.ts', 'utf8');
    expect(authSource).toContain('commitOperationsInChunks(ops, 400)');
    expect(authSource).toContain("revokeReason: 'account_deletion_pending'");

    const indexes = JSON.parse(readFileSync('./firestore.indexes.json', 'utf8'));
    const hasAvailabilityExpiryIdx = indexes.indexes.some(
      (idx: { collectionGroup: string; fields: { fieldPath: string }[] }) =>
        idx.collectionGroup === 'availabilityBroadcasts' &&
        idx.fields.length === 2 &&
        idx.fields[0].fieldPath === 'status' &&
        idx.fields[1].fieldPath === 'expiresAt',
    );
    expect(hasAvailabilityExpiryIdx).toBe(true);

    const hasSalonAppsIdx = indexes.indexes.some(
      (idx: { collectionGroup: string; fields: { fieldPath: string }[] }) =>
        idx.collectionGroup === 'applications' &&
        idx.fields[0].fieldPath === 'salonId',
    );
    expect(hasSalonAppsIdx).toBe(true);

    const hasOwnerGrantsIdx = indexes.indexes.some(
      (idx: { collectionGroup: string; fields: { fieldPath: string }[] }) =>
        idx.collectionGroup === 'contactAuthorizations' &&
        idx.fields[0].fieldPath === 'ownerId',
    );
    expect(hasOwnerGrantsIdx).toBe(true);
  });

  it('persists onboardingStep and completedSteps and guards createdAt on token refresh in api.ts', () => {
    const apiSource = readFileSync('./src/services/api.ts', 'utf8');
    expect(apiSource).toContain('updatePayload.onboardingStep = stepNum');
    expect(apiSource).toContain('updatePayload.completedSteps =');
    expect(apiSource).toContain('existingSnap.exists()');
    expect(apiSource).toContain("httpsCallable<{ status: 'active' | 'paused' }");
  });

  it('hardens Firestore rules, Storage rules, and private certificate retrieval', () => {
    const fsRules = readFileSync('./firestore.rules', 'utf8');
    expect(fsRules).toContain('isValidWorkingHours');
    expect(fsRules).toContain("completedSteps.hasOnly([1, 2, 3, 4])");
    expect(fsRules).toContain("(!('location' in data) || isValidGeoPoint(data.location))");
    expect(fsRules).toContain("existing().status == 'active' || existing().ownerId == request.auth.uid || isAdmin()");

    const storageRules = readFileSync('./storage.rules', 'utf8');
    expect(storageRules).toContain('isActiveUser()');
    expect(storageRules).toContain('getAuthorizedCertificateUrl');

    const workersFn = readFileSync('./functions/src/workers.ts', 'utf8');
    expect(workersFn).toContain('maskWorkerDisplayName');
    expect(workersFn).toContain('primaryGeohash');
    expect(workersFn).toContain('getAuthorizedCertificateUrl');
    expect(workersFn).toContain('isAllowedStorageUrl');

    const jobsFn = readFileSync('./functions/src/jobs.ts', 'utf8');
    expect(jobsFn).toContain("salon.status !== 'active'");
    expect(jobsFn).toContain('isValidE164Phone(phoneNumber)');
  });
});
