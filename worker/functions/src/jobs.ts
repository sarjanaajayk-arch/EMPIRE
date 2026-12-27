import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { adminDb, FUNCTIONS_REGION, JOB_COUNTER_SHARD_COUNT } from './config';
import { requireActiveSalonMember, requireActiveUser, requireAuthUid } from './auth';
import {
  computeGeohash,
  distanceKmBetween,
  extractLatLng,
  getGeohashBounds,
  getUrgencyRank,
  isValidDocId,
  isValidE164Phone,
  isValidLatLng,
  normalizeTokens,
  parseHHMMToMinutes24,
} from './domain';

/**
 * Valid geohash-bounded job discovery & server-side ranking.
 * - Never combines `array-contains` and `array-contains-any` in one query.
 * - Uses numeric `urgencyRank` (2 = emergency, 1 = normal) instead of string sorting.
 * - Uses `jobInternal/{jobId}.internalHourlyPayFactor` strictly inside server RAM —
 *   NEVER returns internal pay weights or private contacts to clients.
 */
export const listMatchedJobs = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  await requireActiveUser(uid);

  const input = (request.data ?? {}) as {
    radiusKm?: number;
    urgency?: 'normal' | 'emergency';
    employmentType?: 'temporary' | 'permanent';
    cursor?: string | null;
    limit?: number;
  };

  const pageSize = Math.min(40, Math.max(1, Number(input.limit || 20)));
  const workerSnap = await adminDb.collection('workerProfiles').doc(uid).get();
  if (!workerSnap.exists) {
    throw new HttpsError('failed-precondition', 'Worker profile not found.');
  }
  const worker = workerSnap.data()!;
  const center = extractLatLng(worker.primaryLocation);
  const radiusKm = Math.min(20, Math.max(1, Number(input.radiusKm || worker.radiusKm || 10)));
  const workerSkills = new Set(normalizeTokens(worker.skills, 50));
  const workerExp = Number(worker.experienceYears || 0);
  const openToUrgent = Boolean(worker.openToUrgent);
  const bounds = getGeohashBounds(center, radiusKm);

  const boundSnapshots = await Promise.all(
    bounds.map(([start, end]) =>
      adminDb
        .collection('jobs')
        .where('status', '==', 'active')
        .orderBy('geohash')
        .startAt(start)
        .endAt(end)
        .limit(60)
        .get(),
    ),
  );

  const seenIds = new Set<string>();
  const nowMs = Date.now();
  const candidates: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  for (const snap of boundSnapshots) {
    for (const docSnap of snap.docs) {
      if (seenIds.has(docSnap.id)) continue;
      seenIds.add(docSnap.id);
      const data = docSnap.data();
      const expMs = data.expiresAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
      if (expMs <= nowMs) continue;
      if (input.urgency && data.urgency !== input.urgency) continue;
      if (input.employmentType && data.employmentType !== input.employmentType) continue;
      const dist = distanceKmBetween(center, extractLatLng(data.location));
      if (dist <= radiusKm) {
        candidates.push(docSnap);
      }
    }
  }

  // Fetch server-only internal matching factors, bookmarks, and applications in parallel
  const [internalSnaps, savedSnap, appSnap] = await Promise.all([
    Promise.all(candidates.map((c) => adminDb.collection('jobInternal').doc(c.id).get())),
    adminDb.collection('savedJobs').where('workerId', '==', uid).limit(200).get(),
    adminDb.collection('applications').where('workerId', '==', uid).limit(200).get(),
  ]);

  const savedSet = new Set(savedSnap.docs.map((d) => String(d.data().jobId)));
  const appsByJob = new Map<string, Record<string, unknown>>(
    appSnap.docs.map((d) => [String(d.data().jobId), d.data() as Record<string, unknown>]),
  );

  const ranked = candidates.map((docSnap, idx) => {
    const job = docSnap.data();
    const internalFactor = Number(internalSnaps[idx].data()?.internalHourlyPayFactor ?? 250);
    const distanceKm = distanceKmBetween(center, extractLatLng(job.location));
    const distanceScore = 1 - Math.min(1, distanceKm / radiusKm) * 0.5;
    const reqNorm = normalizeTokens(job.requiredSkillsNormalized ?? job.requiredSkills, 30);
    const overlapCount = reqNorm.filter((s) => workerSkills.has(s)).length;
    const skillScore = reqNorm.length > 0 ? overlapCount / reqNorm.length : 0.5;
    const payScore = Math.min(1, Math.max(0.2, internalFactor / 350));
    const minExp = Number(job.minExperienceYears ?? 0);
    const expScore = workerExp >= minExp ? 1 : Math.max(0.25, workerExp / Math.max(minExp, 1));
    const urgencyRank = Number(job.urgencyRank ?? getUrgencyRank(job.urgency === 'emergency' ? 'emergency' : 'normal'));
    const urgencyBonus = urgencyRank === 2 && openToUrgent ? 5 : 0;
    const matchScore = Math.min(
      100,
      Math.round((distanceScore * 0.35 + skillScore * 0.35 + payScore * 0.15 + expScore * 0.15) * 100 + urgencyBonus),
    );
    const app = appsByJob.get(docSnap.id);

    return {
      id: docSnap.id,
      jobId: docSnap.id,
      salonId: job.salonId,
      ownerId: job.ownerId,
      salonName: job.salonName,
      salonImageUrl: job.salonImageUrl || '',
      verifiedBusiness: Boolean(job.verifiedBusiness),
      roleTitle: job.roleTitle,
      description: job.description || '',
      urgency: job.urgency,
      urgencyRank,
      employmentType: job.employmentType,
      requiredSkills: job.requiredSkills || [],
      minExperienceYears: minExp,
      maxExperienceYears: job.maxExperienceYears ?? null,
      shiftStartTime: job.shiftStartTime,
      shiftEndTime: job.shiftEndTime,
      location: extractLatLng(job.location),
      area: job.area,
      address: job.address,
      status: job.status,
      positionsNeeded: Number(job.positionsNeeded || 1),
      postedAt: job.postedAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
      expiresAt: job.expiresAt?.toDate?.()?.toISOString?.() ?? new Date(nowMs + 86400_000).toISOString(),
      distanceKm,
      matchScore,
      skillOverlapCount: overlapCount,
      isSaved: savedSet.has(docSnap.id),
      hasApplied: Boolean(app && !['withdrawn', 'expired', 'closed'].includes(String(app.status))),
      applicationStatus: app?.status ? String(app.status) : undefined,
    };
  });

  // Emergency-first using numeric urgencyRank, then highest match score, then closest distance
  ranked.sort((a, b) => {
    if (a.urgencyRank !== b.urgencyRank) return b.urgencyRank - a.urgencyRank;
    if (a.matchScore !== b.matchScore) return b.matchScore - a.matchScore;
    if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
    return a.id.localeCompare(b.id);
  });

  const startIdx = input.cursor ? Math.max(0, ranked.findIndex((r) => r.id === input.cursor) + 1) : 0;
  const page = ranked.slice(startIdx, startIdx + pageSize);
  const hasMore = startIdx + pageSize < ranked.length;

  return {
    items: page,
    nextCursor: hasMore && page.length > 0 ? page[page.length - 1].id : null,
    hasMore,
  };
});

/**
 * Owner-only job creation (verifies active membership for the exact salon branch).
 * Splits internalHourlyPayFactor into `jobInternal` and contact into `jobPrivateContacts`.
 */
export const createJob = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  await requireActiveUser(uid);
  const input = (request.data ?? {}) as Record<string, unknown>;
  const salonId = String(input.salonId || '').trim();
  if (!isValidDocId(salonId)) throw new HttpsError('invalid-argument', 'Valid salonId is required.');

  await requireActiveSalonMember(salonId, uid);
  const salonSnap = await adminDb.collection('salons').doc(salonId).get();
  if (!salonSnap.exists) throw new HttpsError('not-found', 'Salon branch not found.');
  const salon = salonSnap.data()!;
  if (salon.status !== 'active') {
    throw new HttpsError('failed-precondition', 'Jobs can only be posted for active salon branches.');
  }
  const salonContactSnap = await adminDb.collection('salonPrivateContacts').doc(salonId).get();
  const salonContact = salonContactSnap.data() ?? {};

  const phoneNumber = String(input.phoneNumber || salonContact.phoneNumber || '').trim();
  const whatsappNumber = String(input.whatsappNumber || salonContact.whatsappNumber || phoneNumber).trim();
  const smsNumber = String(input.smsNumber || salonContact.smsNumber || phoneNumber).trim();
  if (!isValidE164Phone(phoneNumber) || !isValidE164Phone(whatsappNumber) || !isValidE164Phone(smsNumber)) {
    throw new HttpsError('invalid-argument', 'Valid E.164 phone numbers are required for salon contact.');
  }

  const roleTitle = String(input.roleTitle || '').trim();
  if (roleTitle.length < 2 || roleTitle.length > 160) {
    throw new HttpsError('invalid-argument', 'roleTitle must be between 2 and 160 characters.');
  }

  const urgency = input.urgency === 'emergency' ? 'emergency' : 'normal';
  const employmentType = input.employmentType === 'temporary' ? 'temporary' : 'permanent';
  const requiredSkills = Array.isArray(input.requiredSkills)
    ? input.requiredSkills.map(String).map((s) => s.trim()).filter(Boolean).slice(0, 30)
    : [];
  if (requiredSkills.length === 0) {
    throw new HttpsError('invalid-argument', 'At least one required skill is needed.');
  }

  const location = extractLatLng(salon.location);
  if (!isValidLatLng(location)) {
    throw new HttpsError('failed-precondition', 'Salon branch location coordinates are invalid.');
  }
  const expiresHours = Math.min(720, Math.max(1, Number(input.expiresInHours || (urgency === 'emergency' ? 24 : 168))));
  const jobRef = adminDb.collection('jobs').doc();
  const now = FieldValue.serverTimestamp();
  const shiftStartTime = String(input.shiftStartTime || '10:00');
  const shiftEndTime = String(input.shiftEndTime || '20:00');

  const batch = adminDb.batch();
  batch.set(jobRef, {
    jobId: jobRef.id,
    salonId,
    ownerId: salon.ownerId,
    salonName: salon.salonName,
    salonImageUrl: salon.imageUrl || '',
    verifiedBusiness: Boolean(salon.verifiedBusiness),
    roleTitle,
    description: String(input.description || '').slice(0, 2000),
    urgency,
    urgencyRank: getUrgencyRank(urgency),
    employmentType,
    requiredSkills,
    requiredSkillsNormalized: normalizeTokens(requiredSkills, 30),
    minExperienceYears: Math.max(0, Number(input.minExperienceYears || 0)),
    maxExperienceYears: input.maxExperienceYears ? Number(input.maxExperienceYears) : null,
    shiftStartTime,
    shiftEndTime,
    shiftStartMinutes24: parseHHMMToMinutes24(shiftStartTime),
    shiftEndMinutes24: parseHHMMToMinutes24(shiftEndTime),
    location,
    geohash: computeGeohash(location, 9),
    area: salon.area,
    areaNormalized: String(salon.area || '').trim().toLowerCase(),
    address: salon.address,
    status: 'active',
    positionsNeeded: Math.max(1, Math.floor(Number(input.positionsNeeded || 1))),
    postedAt: now,
    expiresAt: Timestamp.fromMillis(Date.now() + expiresHours * 3600_000),
    updatedAt: now,
  });

  batch.set(adminDb.collection('jobInternal').doc(jobRef.id), {
    jobId: jobRef.id,
    internalHourlyPayFactor: Math.max(100, Number(input.internalHourlyPayFactor || 250)),
    updatedAt: now,
  });

  batch.set(adminDb.collection('jobPrivateContacts').doc(jobRef.id), {
    jobId: jobRef.id,
    salonId,
    ownerId: salon.ownerId,
    ownerName: String(input.contactName || salonContact.ownerName || salon.ownerDisplayName || 'Salon Owner').slice(0, 120),
    phoneNumber,
    whatsappNumber,
    smsNumber,
    updatedAt: now,
  });

  // Pre-seed distributed counter shards so popular jobs avoid hot-doc contention
  for (let i = 0; i < JOB_COUNTER_SHARD_COUNT; i += 1) {
    batch.set(adminDb.collection('jobCounters').doc(jobRef.id).collection('shards').doc(`shard_${i}`), {
      count: 0,
      updatedAt: now,
    });
  }

  batch.update(salonSnap.ref, {
    activeJobsCount: FieldValue.increment(1),
    updatedAt: now,
  });

  await batch.commit();
  return { jobId: jobRef.id };
});
