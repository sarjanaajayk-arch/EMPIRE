import { FieldValue } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { adminDb, adminStorage, FUNCTIONS_REGION, STORAGE_BUCKET } from './config';
import { requireActiveSalonMember, requireActiveUser, requireAuthUid } from './auth';
import { commitOperationsInChunks, type BatchOperation } from './batch';
import {
  computeGeohash,
  extractAreaLabel,
  extractLatLng,
  fuzzLocationToCoarseCell,
  isValidDocId,
  isValidLatLng,
  makeCompositeId,
  maskWorkerDisplayName,
  normalizeTokens,
} from './domain';
import { appendUserHistory, createUserNotificationAndPush } from './notifications';

function isAllowedStorageUrl(url: string): boolean {
  return (
    url.startsWith(`https://firebasestorage.googleapis.com/v0/b/${STORAGE_BUCKET}/`) ||
    url.startsWith(`https://storage.googleapis.com/${STORAGE_BUCKET}/`)
  );
}

function isBroadcastCurrentlyActive(broadcastData: FirebaseFirestore.DocumentData | null | undefined): boolean {
  if (!broadcastData || broadcastData.status !== 'active') return false;
  const expiresMs = broadcastData.expiresAt?.toMillis?.() ?? 0;
  return expiresMs === 0 || expiresMs > Date.now();
}

/**
 * Shared projection helper from owner-private `workerProfiles/{workerId}` into
 * salon-discoverable `workerDiscovery/{workerId}` using coarse geohash-cell privacy fuzzing.
 * Never copies phone numbers, age, exact home coordinates, or street addresses.
 */
async function projectWorkerDiscovery(
  workerId: string,
  profileRef?: FirebaseFirestore.DocumentReference,
  profileOverride?: FirebaseFirestore.DocumentData,
): Promise<void> {
  const [profileSnap, userSnap, settingsSnap, broadcastSnap] = await Promise.all([
    profileOverride
      ? Promise.resolve(null)
      : adminDb.collection('workerProfiles').doc(workerId).get(),
    adminDb.collection('users').doc(workerId).get(),
    adminDb.collection('workerSettings').doc(workerId).get(),
    adminDb.collection('availabilityBroadcasts').doc(workerId).get(),
  ]);

  const profile = profileOverride ?? (profileSnap?.exists ? profileSnap.data() : null);
  if (!profile) {
    await adminDb.collection('workerDiscovery').doc(workerId).delete().catch(() => undefined);
    return;
  }

  const userActive = userSnap.exists && userSnap.data()?.status === 'active';
  const showOnline = settingsSnap.exists ? Boolean(settingsSnap.data()?.showOnlineStatus) : true;
  const discoverable = Boolean(profile.onboardingCompleted) && userActive && showOnline;

  const exactCoords = extractLatLng(profile.primaryLocation);
  const primaryGeohash = isValidLatLng(exactCoords) ? computeGeohash(exactCoords, 9) : '';
  const fuzzed = fuzzLocationToCoarseCell(exactCoords, 6);
  const skills = Array.isArray(profile.skills) ? profile.skills : [];
  const skillsNormalized = normalizeTokens(skills, 50);
  const broadcastData = broadcastSnap.exists ? broadcastSnap.data() : null;
  const preferredAreas = Array.isArray(broadcastData?.preferredAreas)
    ? broadcastData.preferredAreas
    : Array.isArray(profile.preferredAreas)
    ? profile.preferredAreas
    : [];
  const availabilityActive = isBroadcastCurrentlyActive(broadcastData);

  await adminDb.collection('workerDiscovery').doc(workerId).set(
    {
      workerId,
      displayName: maskWorkerDisplayName(String(profile.fullName || '')),
      photoUrl: String(profile.photoUrl || ''),
      experienceYears: Number(profile.experienceYears || 0),
      skills,
      skillsNormalized,
      certificationCount: Array.isArray(profile.certifications)
        ? profile.certifications.length
        : 0,
      preferredJobTypes: Array.isArray(profile.preferredJobTypes)
        ? profile.preferredJobTypes
        : ['permanent'],
      openToUrgent: Boolean(profile.openToUrgent),
      preferredStartMinutes24: Number(profile.preferredHours?.startMinutes24 ?? 540),
      preferredEndMinutes24: Number(profile.preferredHours?.endMinutes24 ?? 1200),
      area: extractAreaLabel(String(profile.currentArea || profile.primaryAddress || '')),
      preferredAreasNormalized: normalizeTokens(preferredAreas, 15),
      approxLocation: fuzzed.approxLocation,
      geohash: fuzzed.geohash,
      cellPrecision: fuzzed.cellPrecision,
      radiusKm: Math.min(20, Math.max(1, Number(profile.radiusKm || 10))),
      availabilityActive,
      ...(availabilityActive && broadcastData?.workType
        ? { availabilityWorkType: broadcastData.workType }
        : { availabilityWorkType: FieldValue.delete() }),
      ...(availabilityActive && broadcastData?.expiresAt
        ? { availabilityExpiresAt: broadcastData.expiresAt }
        : { availabilityExpiresAt: FieldValue.delete() }),
      discoverable,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  // Sync normalized skills and primaryGeohash only when actually changed (prevents recursion)
  if (profileRef) {
    const existingNorm = Array.isArray(profile.skillsNormalized) ? profile.skillsNormalized : [];
    const profileSyncPatch: Record<string, unknown> = {};
    if (JSON.stringify(existingNorm) !== JSON.stringify(skillsNormalized)) {
      profileSyncPatch.skillsNormalized = skillsNormalized;
    }
    if (primaryGeohash && profile.primaryGeohash !== primaryGeohash) {
      profileSyncPatch.primaryGeohash = primaryGeohash;
    }
    if (Object.keys(profileSyncPatch).length > 0) {
      await profileRef.update(profileSyncPatch);
    }
  }
}

/**
 * Projects owner-private `workerProfiles/{workerId}` into salon-discoverable
 * `workerDiscovery/{workerId}` using coarse geohash-cell privacy fuzzing (precision 6).
 */
export const syncWorkerDiscovery = onDocumentWritten(
  {
    region: FUNCTIONS_REGION,
    document: 'workerProfiles/{workerId}',
  },
  async (event) => {
    const workerId = event.params.workerId;
    const after = event.data?.after;
    if (!after?.exists) {
      await adminDb.collection('workerDiscovery').doc(workerId).delete().catch(() => undefined);
      return;
    }
    await projectWorkerDiscovery(workerId, after.ref, after.data()!);
  },
);

/**
 * Re-projects `workerDiscovery/{workerId}` whenever privacy settings (e.g. showOnlineStatus)
 * change in `workerSettings/{workerId}`.
 */
export const syncWorkerDiscoveryOnSettings = onDocumentWritten(
  {
    region: FUNCTIONS_REGION,
    document: 'workerSettings/{workerId}',
  },
  async (event) => {
    const workerId = event.params.workerId;
    const beforeOnline = event.data?.before?.exists
      ? Boolean(event.data.before.data()?.showOnlineStatus)
      : null;
    const afterOnline = event.data?.after?.exists
      ? Boolean(event.data.after.data()?.showOnlineStatus)
      : null;
    if (beforeOnline === afterOnline) return;
    await projectWorkerDiscovery(workerId);
  },
);

/**
 * Validates all mandatory onboarding steps before flipping `onboardingCompleted: true`.
 */
export const completeWorkerOnboarding = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  await requireActiveUser(uid);

  const profileRef = adminDb.collection('workerProfiles').doc(uid);
  const snap = await profileRef.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Worker profile draft not found.');
  }

  const data = snap.data()!;
  const fullName = String(data.fullName || '').trim();
  const skills = Array.isArray(data.skills) ? data.skills : [];
  const primaryAddress = String(data.primaryAddress || '').trim();
  const radiusKm = Number(data.radiusKm ?? 0);

  if (fullName.length < 2) {
    throw new HttpsError('failed-precondition', 'Complete step 1: full name is required.');
  }
  if (skills.length < 1) {
    throw new HttpsError('failed-precondition', 'Complete step 2: select at least one skill.');
  }
  if (primaryAddress.length < 2 || radiusKm < 1 || radiusKm > 20) {
    throw new HttpsError('failed-precondition', 'Complete step 4: address and 1–20 km radius required.');
  }

  const coords = extractLatLng(data.primaryLocation);
  await profileRef.update({
    onboardingCompleted: true,
    onboardingStep: 4,
    completedSteps: [1, 2, 3, 4],
    skillsNormalized: normalizeTokens(skills, 50),
    ...(isValidLatLng(coords) ? { primaryGeohash: computeGeohash(coords, 9) } : {}),
    updatedAt: FieldValue.serverTimestamp(),
  });

  if (!data.onboardingCompleted) {
    await Promise.all([
      createUserNotificationAndPush({
        uid,
        title: 'Profile ready',
        message: 'Your Style Expert profile is live. Browse matching salon jobs near you.',
        type: 'system',
        relatedRoute: '/worker/home',
      }),
      appendUserHistory(uid, {
        type: 'availability',
        title: 'Onboarding completed',
        subtitle: `Working radius set to ${radiusKm} km`,
        area: primaryAddress,
        statusLabel: 'Ready',
      }),
    ]);
  }

  return { onboardingCompleted: true };
});

/**
 * Adds or updates a worker certification while guaranteeing workers cannot set `verified: true`.
 */
export const upsertWorkerCertification = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  await requireActiveUser(uid);

  const input = (request.data ?? {}) as {
    id?: string;
    title?: string;
    issuer?: string;
    year?: string;
    imageUrl?: string;
    storagePath?: string;
  };

  const imageUrl = String(input.imageUrl || '').trim();
  const storagePath = String(input.storagePath || '').trim();
  if (!isAllowedStorageUrl(imageUrl)) {
    throw new HttpsError('invalid-argument', 'Certificate URL must point to the canonical Firebase Storage bucket.');
  }
  if (!storagePath.startsWith(`workers/${uid}/certifications/`) || storagePath.includes('..')) {
    throw new HttpsError('permission-denied', 'Certificate storage path does not belong to this worker.');
  }

  const profileRef = adminDb.collection('workerProfiles').doc(uid);
  const { certs, replacedStoragePath } = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(profileRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Worker profile not found.');

    const existing = Array.isArray(snap.data()?.certifications)
      ? (snap.data()!.certifications as Record<string, unknown>[])
      : [];

    const id = input.id && /^[a-zA-Z0-9_-]{1,80}$/.test(input.id) ? input.id : `cert_${Date.now()}`;
    const prev = existing.find((c) => c.id === id);
    if (!prev && existing.length >= 6) {
      throw new HttpsError('failed-precondition', 'Maximum 6 certificates allowed.');
    }
    const oldPath =
      prev?.storagePath && prev.storagePath !== storagePath ? String(prev.storagePath) : null;

    const sanitized = {
      id,
      title: String(input.title || 'Beauty Certification').trim().slice(0, 120),
      issuer: String(input.issuer || 'Recognized Academy').trim().slice(0, 120),
      ...(input.year ? { year: String(input.year).trim().slice(0, 10) } : {}),
      imageUrl: imageUrl.slice(0, 1000),
      storagePath: storagePath.slice(0, 300),
      // Never allow client to self-verify; reset verified when replaced
      verified: false,
      uploadedAt: new Date().toISOString(),
    };

    const next = prev ? existing.map((c) => (c.id === id ? sanitized : c)) : [...existing, sanitized];
    tx.update(profileRef, {
      certifications: next,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { certs: next, replacedStoragePath: oldPath };
  });

  if (replacedStoragePath && replacedStoragePath.startsWith(`workers/${uid}/certifications/`)) {
    await adminStorage
      .bucket()
      .file(replacedStoragePath)
      .delete({ ignoreNotFound: true })
      .catch(() => undefined);
  }

  return { certifications: certs };
});

export const deleteWorkerCertification = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  await requireActiveUser(uid);
  const certId = String(request.data?.certId || '').trim();
  if (!isValidDocId(certId)) throw new HttpsError('invalid-argument', 'Valid certId is required.');

  const profileRef = adminDb.collection('workerProfiles').doc(uid);
  const { next, removedStoragePath } = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(profileRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Worker profile not found.');
    const existing = Array.isArray(snap.data()?.certifications)
      ? (snap.data()!.certifications as { id?: string; storagePath?: string }[])
      : [];
    const target = existing.find((c) => c.id === certId);
    const oldPath = target?.storagePath ? String(target.storagePath) : null;
    const filtered = existing.filter((c) => c.id !== certId);
    tx.update(profileRef, {
      certifications: filtered,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { next: filtered, removedStoragePath: oldPath };
  });

  if (removedStoragePath && removedStoragePath.startsWith(`workers/${uid}/certifications/`)) {
    await adminStorage
      .bucket()
      .file(removedStoragePath)
      .delete({ ignoreNotFound: true })
      .catch(() => undefined);
  }

  return { certifications: next };
});

/**
 * Generates a short-lived signed read URL (15 min) for a private worker certificate.
 * Allowed only for the owning worker or an active salon member with an active grant.
 */
export const getAuthorizedCertificateUrl = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  await requireActiveUser(uid);
  const workerId = String(request.data?.workerId || uid).trim();
  const certId = String(request.data?.certId || '').trim();
  const jobId = String(request.data?.jobId || '').trim();

  if (!isValidDocId(workerId) || !isValidDocId(certId)) {
    throw new HttpsError('invalid-argument', 'Valid workerId and certId are required.');
  }

  if (uid !== workerId) {
    if (!isValidDocId(jobId)) {
      throw new HttpsError('permission-denied', 'An active application grant is required to view this certificate.');
    }
    const grantId = makeCompositeId('grant', workerId, jobId);
    const grantSnap = await adminDb.collection('contactAuthorizations').doc(grantId).get();
    if (!grantSnap.exists) {
      throw new HttpsError('permission-denied', 'No active authorization exists for this certificate.');
    }
    const grant = grantSnap.data()!;
    const expiresMs = grant.expiresAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
    if (grant.status !== 'active' || expiresMs <= Date.now()) {
      throw new HttpsError('permission-denied', 'Authorization has expired or been revoked.');
    }
    await requireActiveSalonMember(String(grant.salonId), uid);
  }

  const profileSnap = await adminDb.collection('workerProfiles').doc(workerId).get();
  if (!profileSnap.exists) throw new HttpsError('not-found', 'Worker profile not found.');
  const certs = Array.isArray(profileSnap.data()?.certifications)
    ? (profileSnap.data()!.certifications as { id?: string; storagePath?: string }[])
    : [];
  const cert = certs.find((c) => c.id === certId);
  if (!cert?.storagePath || !cert.storagePath.startsWith(`workers/${workerId}/certifications/`)) {
    throw new HttpsError('not-found', 'Certificate file not found.');
  }

  const [signedUrl] = await adminStorage
    .bucket()
    .file(cert.storagePath)
    .getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: Date.now() + 15 * 60 * 1000,
    });

  return { signedUrl, expiresInSeconds: 900 };
});

export const markAllNotificationsRead = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  await requireActiveUser(uid);

  const col = adminDb.collection('users').doc(uid).collection('notifications');
  const unread = await col.where('read', '==', false).limit(400).get();

  const ops: BatchOperation[] = unread.docs.map(
    (docSnap) => (batch) => batch.update(docSnap.ref, { read: true }),
  );

  let remainingUnread = 0;
  if (unread.size === 400) {
    const countSnap = await col.where('read', '==', false).count().get();
    remainingUnread = Math.max(0, Number(countSnap.data().count) - unread.size);
  }

  ops.push((batch) =>
    batch.update(adminDb.collection('users').doc(uid), {
      unreadNotificationCount: remainingUnread,
      updatedAt: FieldValue.serverTimestamp(),
    }),
  );

  await commitOperationsInChunks(ops, 400);
  return { updated: unread.size, remainingUnread };
});
