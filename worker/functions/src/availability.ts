import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { adminDb, FUNCTIONS_REGION } from './config';
import { requireActiveUser, requireAuthUid } from './auth';
import { commitOperationsInChunks, type BatchOperation } from './batch';
import {
  distanceKmBetween,
  extractAreaLabel,
  extractLatLng,
  fuzzLocationToCoarseCell,
  getGeohashBounds,
  isValidLatLng,
  normalizeTokens,
  parseHHMMToMinutes24,
} from './domain';
import { appendUserHistory, createUserNotificationAndPush } from './notifications';

/**
 * Publishes or updates the worker's single active availability broadcast.
 * Enforces >= 3 preferred areas, coarse geohash privacy fuzzing, server-side
 * matchedSalonCount calculation, and atomic sync to `workerProfiles` & `workerDiscovery`.
 */
export const saveAvailabilityBroadcast = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  await requireActiveUser(uid);
  const input = (request.data ?? {}) as {
    workType?: 'urgent' | 'standard' | 'any';
    selectedSkills?: string[];
    shiftWindow?: {
      startDate?: string;
      startTime?: string;
      endTime?: string;
      durationLabel?: string;
    };
    location?: { lat: number; lng: number };
    address?: string;
    preferredAreas?: string[];
    radiusKm?: number;
    notes?: string;
  };

  const workType = input.workType === 'urgent' || input.workType === 'standard' ? input.workType : 'any';
  const selectedSkills = Array.isArray(input.selectedSkills)
    ? input.selectedSkills.map((s) => String(s).trim()).filter(Boolean).slice(0, 50)
    : [];
  const preferredAreas = Array.isArray(input.preferredAreas)
    ? input.preferredAreas.map((a) => String(a).trim()).filter(Boolean).slice(0, 15)
    : [];

  if (selectedSkills.length < 1) {
    throw new HttpsError('invalid-argument', 'Select at least one skill.');
  }
  if (preferredAreas.length < 3) {
    throw new HttpsError('invalid-argument', 'Enter at least 3 preferred work areas.');
  }

  const radiusKm = Math.min(20, Math.max(1, Number(input.radiusKm || 10)));
  const coords = extractLatLng(input.location);
  if (!isValidLatLng(coords)) {
    throw new HttpsError('invalid-argument', 'Valid latitude/longitude coordinates are required.');
  }
  const fuzzed = fuzzLocationToCoarseCell(coords, 6);
  const skillsNormalized = normalizeTokens(selectedSkills, 50);
  const skillSet = new Set(skillsNormalized);

  // Server-side geohash count of matching active jobs
  const bounds = getGeohashBounds(coords, radiusKm);
  const snaps = await Promise.all(
    bounds.map(([start, end]) =>
      adminDb
        .collection('jobs')
        .where('status', '==', 'active')
        .orderBy('geohash')
        .startAt(start)
        .endAt(end)
        .limit(40)
        .get(),
    ),
  );

  const seen = new Set<string>();
  const nowMs = Date.now();
  let matchedSalonCount = 0;
  for (const snap of snaps) {
    for (const docSnap of snap.docs) {
      if (seen.has(docSnap.id)) continue;
      seen.add(docSnap.id);
      const job = docSnap.data();
      if ((job.expiresAt?.toMillis?.() ?? 0) <= nowMs) continue;
      if (workType === 'urgent' && job.urgency !== 'emergency') continue;
      if (workType === 'standard' && job.urgency !== 'normal') continue;
      const dist = distanceKmBetween(coords, extractLatLng(job.location));
      if (dist > radiusKm) continue;
      const jobSkills = normalizeTokens(job.requiredSkillsNormalized ?? job.requiredSkills, 30);
      if (jobSkills.some((s) => skillSet.has(s))) matchedSalonCount += 1;
    }
  }

  const startTime = String(input.shiftWindow?.startTime || '10:00');
  const endTime = String(input.shiftWindow?.endTime || '20:00');
  const expiresAtTs = Timestamp.fromMillis(nowMs + 24 * 3600_000);
  const now = FieldValue.serverTimestamp();

  const payload = {
    broadcastId: uid,
    workerId: uid,
    status: 'active',
    workType,
    selectedSkills,
    skillsNormalized,
    shiftWindow: {
      startDate: String(input.shiftWindow?.startDate || new Date().toISOString().slice(0, 10)),
      startTime,
      endTime,
      startMinutes24: parseHHMMToMinutes24(startTime),
      endMinutes24: parseHHMMToMinutes24(endTime),
      durationLabel: String(input.shiftWindow?.durationLabel || 'Full Day'),
    },
    approxLocation: fuzzed.approxLocation,
    geohash: fuzzed.geohash,
    // Store area-level label only — avoid persisting exact street addresses in discovery broadcasts
    address: extractAreaLabel(String(input.address || preferredAreas[0])),
    preferredAreas,
    preferredAreasNormalized: normalizeTokens(preferredAreas, 15),
    radiusKm,
    notes: String(input.notes || '').slice(0, 400),
    matchedSalonCount,
    startedAt: now,
    expiresAt: expiresAtTs,
    updatedAt: now,
  };

  const batch = adminDb.batch();
  batch.set(adminDb.collection('availabilityBroadcasts').doc(uid), payload);
  batch.update(adminDb.collection('workerProfiles').doc(uid), {
    availabilityActive: true,
    preferredAreas,
    updatedAt: now,
  });
  batch.set(
    adminDb.collection('workerDiscovery').doc(uid),
    {
      availabilityActive: true,
      availabilityWorkType: workType,
      availabilityExpiresAt: expiresAtTs,
      preferredAreasNormalized: normalizeTokens(preferredAreas, 15),
      updatedAt: now,
    },
    { merge: true },
  );
  await batch.commit();

  await Promise.all([
    createUserNotificationAndPush({
      uid,
      title: 'Availability broadcast live',
      message: `${matchedSalonCount} nearby ${matchedSalonCount === 1 ? 'salon matches' : 'salons match'} your shift preferences.`,
      type: 'availability',
      relatedRoute: '/worker/activity',
    }),
    appendUserHistory(uid, {
      type: 'availability',
      title: 'Availability broadcast updated',
      subtitle: `${selectedSkills.slice(0, 3).join(', ')} · ${radiusKm} km`,
      area: preferredAreas.join(', '),
      statusLabel: 'Active',
    }),
  ]);

  return {
    ...payload,
    startedAt: new Date(nowMs).toISOString(),
    expiresAt: expiresAtTs.toDate().toISOString(),
    updatedAt: new Date(nowMs).toISOString(),
  };
});

export const deleteAvailabilityBroadcast = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  await requireActiveUser(uid);
  const broadcastRef = adminDb.collection('availabilityBroadcasts').doc(uid);
  const snap = await broadcastRef.get();
  const prevAreas = snap.exists ? (snap.data()?.preferredAreas ?? []).join(', ') : '';

  const batch = adminDb.batch();
  const now = FieldValue.serverTimestamp();
  batch.delete(broadcastRef);
  batch.update(adminDb.collection('workerProfiles').doc(uid), {
    availabilityActive: false,
    updatedAt: now,
  });
  batch.set(
    adminDb.collection('workerDiscovery').doc(uid),
    {
      availabilityActive: false,
      availabilityWorkType: FieldValue.delete(),
      availabilityExpiresAt: FieldValue.delete(),
      updatedAt: now,
    },
    { merge: true },
  );
  await batch.commit();

  if (snap.exists) {
    await appendUserHistory(uid, {
      type: 'availability',
      title: 'Availability broadcast deleted',
      subtitle: prevAreas || 'Broadcast removed',
      statusLabel: 'Deleted',
    });
  }
  return { deleted: true };
});

/**
 * Atomically flips an existing availability broadcast between active and paused
 * and keeps `workerProfiles` and `workerDiscovery` synchronized.
 */
export const setAvailabilityBroadcastStatus = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  await requireActiveUser(uid);
  const nextStatus = request.data?.status === 'active' ? 'active' : request.data?.status === 'paused' ? 'paused' : null;
  if (!nextStatus) {
    throw new HttpsError('invalid-argument', 'status must be active or paused.');
  }

  const broadcastRef = adminDb.collection('availabilityBroadcasts').doc(uid);
  const result = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(broadcastRef);
    if (!snap.exists) return null;
    const data = snap.data()!;
    const expiresMs = data.expiresAt?.toMillis?.() ?? 0;
    if (nextStatus === 'active' && expiresMs > 0 && expiresMs <= Date.now()) {
      throw new HttpsError('failed-precondition', 'This broadcast has expired. Publish a new availability card.');
    }

    const now = FieldValue.serverTimestamp();
    const isActive = nextStatus === 'active';
    tx.update(broadcastRef, { status: nextStatus, updatedAt: now });
    tx.update(adminDb.collection('workerProfiles').doc(uid), {
      availabilityActive: isActive,
      updatedAt: now,
    });
    tx.set(
      adminDb.collection('workerDiscovery').doc(uid),
      { availabilityActive: isActive, updatedAt: now },
      { merge: true },
    );
    return {
      ...data,
      broadcastId: uid,
      status: nextStatus,
      startedAt: data.startedAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
      expiresAt: data.expiresAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  });

  return result;
});

/**
 * Scheduled cleanup running every 15 minutes:
 * - Chunks all Firestore writes into batches <= 400 operations (safe below the 500 hard cap).
 * - Handles partial failures safely and remains idempotent across retries.
 */
export const expireStaleEntities = onSchedule(
  { region: FUNCTIONS_REGION, schedule: 'every 15 minutes' },
  async () => {
    const nowTs = Timestamp.now();

    // 1. Expire active jobs past expiresAt
    const expiredJobs = await adminDb
      .collection('jobs')
      .where('status', '==', 'active')
      .where('expiresAt', '<=', nowTs)
      .limit(100)
      .get();

    for (const jobDoc of expiredJobs.docs) {
      const job = jobDoc.data();
      const jobTransitioned = await adminDb.runTransaction(async (tx) => {
        const fresh = await tx.get(jobDoc.ref);
        if (!fresh.exists || fresh.data()?.status !== 'active') return false;
        tx.update(jobDoc.ref, { status: 'expired', updatedAt: FieldValue.serverTimestamp() });
        if (job.salonId) {
          const salonRef = adminDb.collection('salons').doc(String(job.salonId));
          const salonSnap = await tx.get(salonRef);
          if (salonSnap.exists) {
            const currentCount = Number(salonSnap.data()?.activeJobsCount ?? 0);
            tx.update(salonRef, {
              activeJobsCount: Math.max(0, currentCount - 1),
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
        }
        return true;
      });

      if (!jobTransitioned) continue;

      // Chunk grant + linked application expirations safely (<= 400 ops/batch)
      let hasMoreGrants = true;
      while (hasMoreGrants) {
        const grants = await adminDb
          .collection('contactAuthorizations')
          .where('jobId', '==', jobDoc.id)
          .where('status', '==', 'active')
          .limit(200)
          .get();

        if (grants.empty) break;

        const ops: BatchOperation[] = [];
        for (const g of grants.docs) {
          const appId = String(g.data().applicationId || '');
          ops.push((batch) =>
            batch.update(g.ref, {
              status: 'expired',
              revokeReason: 'job_expired',
              revokedAt: FieldValue.serverTimestamp(),
            }),
          );
          if (appId) {
            ops.push((batch) =>
              batch.set(
                adminDb.collection('applications').doc(appId),
                {
                  status: 'expired',
                  contactUnlocked: false,
                  statusChangedBy: 'system',
                  updatedAt: FieldValue.serverTimestamp(),
                },
                { merge: true },
              ),
            );
          }
        }

        await commitOperationsInChunks(ops, 400);
        hasMoreGrants = grants.size === 200;
      }
    }

    // 2. Expire live availability broadcasts in safe <= 400-op batches
    let hasMoreBroadcasts = true;
    while (hasMoreBroadcasts) {
      const expiredBroadcasts = await adminDb
        .collection('availabilityBroadcasts')
        .where('status', '==', 'active')
        .where('expiresAt', '<=', nowTs)
        .limit(120)
        .get();

      if (expiredBroadcasts.empty) break;

      const ops: BatchOperation[] = [];
      for (const docSnap of expiredBroadcasts.docs) {
        ops.push((batch) =>
          batch.update(docSnap.ref, {
            status: 'expired',
            updatedAt: FieldValue.serverTimestamp(),
          }),
        );
        ops.push((batch) =>
          batch.set(
            adminDb.collection('workerProfiles').doc(docSnap.id),
            { availabilityActive: false, updatedAt: FieldValue.serverTimestamp() },
            { merge: true },
          ),
        );
        ops.push((batch) =>
          batch.set(
            adminDb.collection('workerDiscovery').doc(docSnap.id),
            { availabilityActive: false, updatedAt: FieldValue.serverTimestamp() },
            { merge: true },
          ),
        );
      }

      await commitOperationsInChunks(ops, 400);
      hasMoreBroadcasts = expiredBroadcasts.size === 120;
    }
  },
);
