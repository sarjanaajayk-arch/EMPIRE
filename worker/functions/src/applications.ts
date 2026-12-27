import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { adminDb, FUNCTIONS_REGION, JOB_COUNTER_SHARD_COUNT } from './config';
import { requireActiveSalonMember, requireActiveUser, requireAuthUid } from './auth';
import {
  canTransitionApplication,
  CONTACT_ELIGIBLE_STATUSES,
  isValidDocId,
  makeCompositeId,
  pickCounterShardId,
  type ApplicationStatus,
} from './domain';
import { appendUserHistory, createUserNotificationAndPush } from './notifications';

const NINETY_DAYS_MS = 90 * 24 * 3600_000;

function mapSalonContactResponse(
  salonId: string,
  jobId: string,
  data: Record<string, unknown>,
) {
  const phoneNumber = String(data.phoneNumber || '');
  return {
    salonId,
    jobId,
    ownerName: String(data.ownerName || ''),
    phoneNumber,
    whatsappNumber: String(data.whatsappNumber || phoneNumber),
    smsNumber: String(data.smsNumber || phoneNumber),
  };
}

/**
 * Atomic application submission.
 * - Uses collision-safe deterministic IDs for both `applications` and `contactAuthorizations`.
 * - Increments a random distributed shard in `jobCounters/{jobId}/shards/*` to avoid contention.
 * - On transaction commit, immediately returns the authorized salon contact for the applying
 *   worker so the client does not need a separate "Reveal Salon Contact" click or extra call.
 * - Failed, expired, closed, unauthorized, or duplicate applications never return contact data.
 */
export const applyToJob = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  await requireActiveUser(uid);
  const jobId = String(request.data?.jobId || '').trim();
  if (!isValidDocId(jobId)) throw new HttpsError('invalid-argument', 'Valid jobId is required.');

  const applicationId = makeCompositeId('app', uid, jobId);
  const grantId = makeCompositeId('grant', uid, jobId);
  const jobRef = adminDb.collection('jobs').doc(jobId);
  const appRef = adminDb.collection('applications').doc(applicationId);
  const grantRef = adminDb.collection('contactAuthorizations').doc(grantId);
  const contactRef = adminDb.collection('jobPrivateContacts').doc(jobId);
  const shardRef = adminDb
    .collection('jobCounters')
    .doc(jobId)
    .collection('shards')
    .doc(pickCounterShardId(undefined, JOB_COUNTER_SHARD_COUNT));

  const appliedAtIso = new Date().toISOString();

  const result = await adminDb.runTransaction(async (tx) => {
    const [jobSnap, appSnap, contactSnap] = await Promise.all([
      tx.get(jobRef),
      tx.get(appRef),
      tx.get(contactRef),
    ]);
    if (!jobSnap.exists) {
      throw new HttpsError('not-found', 'This opportunity is no longer available.');
    }

    const job = jobSnap.data()!;
    const expiresMs = job.expiresAt?.toMillis?.() ?? 0;
    if (job.status !== 'active' || (expiresMs > 0 && expiresMs <= Date.now())) {
      throw new HttpsError('failed-precondition', 'This job has expired or is no longer accepting applications.');
    }

    const now = FieldValue.serverTimestamp();
    let attemptCount = 1;

    if (appSnap.exists) {
      const existingStatus = appSnap.data()!.status as ApplicationStatus;
      if (!canTransitionApplication(existingStatus, 'applied', 'worker')) {
        throw new HttpsError('already-exists', 'You have already applied to this opportunity.');
      }
      attemptCount = Number(appSnap.data()!.attemptCount || 1) + 1;
    }

    const unlockedContact = contactSnap.exists
      ? mapSalonContactResponse(String(job.salonId), jobId, contactSnap.data()!)
      : null;

    tx.set(
      appRef,
      {
        applicationId,
        jobId,
        workerId: uid,
        salonId: job.salonId,
        ownerId: job.ownerId,
        salonName: job.salonName,
        roleTitle: job.roleTitle,
        area: job.area,
        urgency: job.urgency,
        employmentType: job.employmentType,
        status: 'applied',
        contactUnlocked: true,
        contactGrantId: grantId,
        attemptCount,
        statusChangedBy: 'worker',
        appliedAt: now,
        updatedAt: now,
      },
      { merge: true },
    );

    // Non-merge write on deterministic grantId guarantees no duplicate grants
    // and cleanly clears revokeReason/revokedAt if re-applying after withdrawal.
    tx.set(grantRef, {
      grantId,
      workerId: uid,
      ownerId: job.ownerId,
      salonId: job.salonId,
      jobId,
      applicationId,
      direction: 'mutual',
      status: 'active',
      workerRevealed: Boolean(unlockedContact),
      ownerRevealed: false,
      grantedAt: now,
      expiresAt: Timestamp.fromMillis(
        Math.max(Date.now() + 7 * 24 * 3600_000, expiresMs || Date.now() + 7 * 24 * 3600_000),
      ),
    });

    if (!appSnap.exists) {
      tx.set(
        shardRef,
        { count: FieldValue.increment(1), updatedAt: now },
        { merge: true },
      );
    }

    return {
      job,
      applicationId,
      grantId,
      attemptCount,
      unlockedContact,
    };
  });

  await Promise.all([
    createUserNotificationAndPush({
      uid,
      title: 'Application sent',
      message: result.unlockedContact
        ? `Your application to ${result.job.salonName} is confirmed. Authorized salon contact details are ready.`
        : `Your application to ${result.job.salonName} is confirmed. Open the job page to view salon contact details.`,
      type: 'application',
      relatedJobId: jobId,
      relatedRoute: `/worker/job/${jobId}`,
    }),
    appendUserHistory(uid, {
      type: 'applied',
      title: result.job.roleTitle,
      subtitle: result.unlockedContact
        ? `${result.job.salonName} · Contact authorized & available`
        : `${result.job.salonName} · Contact authorization issued`,
      area: result.job.area,
      statusLabel: 'Applied',
      jobId,
    }),
  ]);

  return {
    applicationId: result.applicationId,
    grantId: result.grantId,
    status: 'applied',
    contactUnlocked: true,
    attemptCount: result.attemptCount,
    appliedAt: appliedAtIso,
    updatedAt: appliedAtIso,
    salonId: String(result.job.salonId || ''),
    ownerId: String(result.job.ownerId || ''),
    salonName: String(result.job.salonName || ''),
    roleTitle: String(result.job.roleTitle || ''),
    area: String(result.job.area || ''),
    urgency: result.job.urgency === 'emergency' ? 'emergency' : 'normal',
    employmentType: result.job.employmentType === 'temporary' ? 'temporary' : 'permanent',
    unlockedContact: result.unlockedContact,
  };
});

export const withdrawApplication = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  await requireActiveUser(uid);
  const applicationId = String(request.data?.applicationId || '').trim();
  if (!isValidDocId(applicationId)) throw new HttpsError('invalid-argument', 'Valid applicationId is required.');

  const appRef = adminDb.collection('applications').doc(applicationId);
  const updated = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(appRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Application not found.');
    const app = snap.data()!;
    if (app.workerId !== uid) throw new HttpsError('permission-denied', 'Not your application.');
    if (!canTransitionApplication(app.status, 'withdrawn', 'worker')) {
      throw new HttpsError('failed-precondition', `Cannot withdraw application in status ${app.status}.`);
    }

    const grantRef = app.contactGrantId
      ? adminDb.collection('contactAuthorizations').doc(String(app.contactGrantId))
      : null;
    const grantSnap = grantRef ? await tx.get(grantRef) : null;

    const now = FieldValue.serverTimestamp();
    tx.update(appRef, {
      status: 'withdrawn',
      contactUnlocked: false,
      statusChangedBy: 'worker',
      updatedAt: now,
    });

    if (grantRef && grantSnap?.exists) {
      tx.update(grantRef, {
        status: 'revoked',
        revokeReason: 'withdrawn',
        revokedAt: now,
      });
    }
    return app;
  });

  await appendUserHistory(uid, {
    type: 'withdrawn',
    title: updated.roleTitle,
    subtitle: `${updated.salonName} · Contact access revoked`,
    area: updated.area,
    statusLabel: 'Withdrawn',
    jobId: updated.jobId,
  });

  return { applicationId, status: 'withdrawn' };
});

/**
 * Owner-side application status transition enforcing active branch membership
 * and the unified state machine. Revokes contact authorization on terminal/ineligible states.
 */
export const reviewApplicationStatus = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  await requireActiveUser(uid);
  const applicationId = String(request.data?.applicationId || '').trim();
  const nextStatus = String(request.data?.nextStatus || '').trim() as ApplicationStatus;
  if (!isValidDocId(applicationId)) {
    throw new HttpsError('invalid-argument', 'Valid applicationId is required.');
  }

  const appRef = adminDb.collection('applications').doc(applicationId);
  const initialSnap = await appRef.get();
  if (!initialSnap.exists) throw new HttpsError('not-found', 'Application not found.');
  await requireActiveSalonMember(String(initialSnap.data()!.salonId), uid);

  const updated = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(appRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Application not found.');
    const app = snap.data()!;

    if (!canTransitionApplication(app.status, nextStatus, 'owner')) {
      throw new HttpsError('failed-precondition', `Transition ${app.status} -> ${nextStatus} is not allowed.`);
    }

    const revoke = !CONTACT_ELIGIBLE_STATUSES.has(nextStatus);
    const grantRef =
      revoke && app.contactGrantId
        ? adminDb.collection('contactAuthorizations').doc(String(app.contactGrantId))
        : null;
    const grantSnap = grantRef ? await tx.get(grantRef) : null;

    const now = FieldValue.serverTimestamp();
    tx.update(appRef, {
      status: nextStatus,
      contactUnlocked: !revoke,
      statusChangedBy: 'owner',
      updatedAt: now,
    });

    if (grantRef && grantSnap?.exists) {
      tx.update(grantRef, {
        status: 'revoked',
        revokeReason: nextStatus,
        revokedAt: now,
      });
    }

    return app;
  });

  await createUserNotificationAndPush({
    uid: updated.workerId,
    title: `Application ${nextStatus}`,
    message: `${updated.salonName} updated your application for ${updated.roleTitle}.`,
    type: 'application',
    relatedJobId: updated.jobId,
    relatedRoute: `/worker/job/${updated.jobId}`,
  });

  return { applicationId, status: nextStatus };
});

/**
 * Explicit contact reveal endpoint.
 * Verifies active `contactAuthorizations` grant and caller identity before returning
 * the counterparty's private contact details. Never leaks phone numbers on job/application lists.
 */
export const revealAuthorizedContact = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  await requireActiveUser(uid);
  const jobId = String(request.data?.jobId || '').trim();
  const targetWorkerId = String(request.data?.workerId || '').trim();
  const workerId = targetWorkerId || uid;
  if (!isValidDocId(jobId) || !isValidDocId(workerId)) {
    throw new HttpsError('invalid-argument', 'Valid jobId and workerId are required.');
  }

  const grantId = makeCompositeId('grant', workerId, jobId);
  const grantRef = adminDb.collection('contactAuthorizations').doc(grantId);
  const grantSnap = await grantRef.get();
  if (!grantSnap.exists) {
    throw new HttpsError('permission-denied', 'No contact authorization exists for this opportunity.');
  }

  const grant = grantSnap.data()!;
  if (grant.status !== 'active') {
    throw new HttpsError('permission-denied', 'Contact authorization has been revoked or expired.');
  }
  const expiresMs = grant.expiresAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
  if (expiresMs <= Date.now()) {
    await grantRef.update({ status: 'expired', revokedAt: FieldValue.serverTimestamp() });
    throw new HttpsError('permission-denied', 'Contact authorization has expired.');
  }

  if (uid === grant.workerId) {
    const applicationId = grant.applicationId
      ? String(grant.applicationId)
      : makeCompositeId('app', grant.workerId, jobId);
    const [contactSnap, appSnap] = await Promise.all([
      adminDb.collection('jobPrivateContacts').doc(jobId).get(),
      adminDb.collection('applications').doc(applicationId).get(),
    ]);
    if (
      !appSnap.exists ||
      appSnap.data()?.workerId !== uid ||
      !CONTACT_ELIGIBLE_STATUSES.has(appSnap.data()?.status as ApplicationStatus)
    ) {
      throw new HttpsError(
        'permission-denied',
        'Contact authorization is no longer active for this application.',
      );
    }
    if (!contactSnap.exists) {
      throw new HttpsError('not-found', 'Salon contact record unavailable.');
    }
    if (!grant.workerRevealed) {
      await grantRef.update({ workerRevealed: true });
    }
    return mapSalonContactResponse(String(grant.salonId), jobId, contactSnap.data()!);
  }

  // Allow primary salon owner OR any active salonMembers (manager/recruiter) on the branch
  await requireActiveSalonMember(String(grant.salonId), uid);
  const workerContactSnap = await adminDb.collection('workerPrivateContacts').doc(grant.workerId).get();
  if (!workerContactSnap.exists) {
    throw new HttpsError('not-found', 'Worker contact record unavailable.');
  }
  if (!grant.ownerRevealed) {
    await grantRef.update({ ownerRevealed: true });
  }
  const c = workerContactSnap.data()!;
  return {
    workerId: grant.workerId,
    jobId,
    phoneNumber: c.phoneNumber,
    whatsappNumber: c.whatsappNumber || c.phoneNumber,
    smsNumber: c.smsNumber || c.phoneNumber,
  };
});

/**
 * Immutable server-verified contact activity logger.
 */
export const logContactAction = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  await requireActiveUser(uid);
  const applicationId = String(request.data?.applicationId || '').trim();
  const channel = String(request.data?.channel || '').trim();
  if (!isValidDocId(applicationId)) {
    throw new HttpsError('invalid-argument', 'Valid applicationId is required.');
  }
  if (!['call', 'sms', 'whatsapp'].includes(channel)) {
    throw new HttpsError('invalid-argument', 'Invalid contact channel.');
  }

  const appSnap = await adminDb.collection('applications').doc(applicationId).get();
  if (!appSnap.exists || appSnap.data()?.workerId !== uid) {
    throw new HttpsError('permission-denied', 'Application not found for this worker.');
  }
  const app = appSnap.data()!;
  if (!CONTACT_ELIGIBLE_STATUSES.has(app.status as ApplicationStatus)) {
    throw new HttpsError('failed-precondition', 'Contact logging is unavailable for this application status.');
  }
  if (!app.contactGrantId) {
    throw new HttpsError('failed-precondition', 'No active contact authorization.');
  }
  const grantSnap = await adminDb.collection('contactAuthorizations').doc(String(app.contactGrantId)).get();
  if (!grantSnap.exists || grantSnap.data()?.status !== 'active') {
    throw new HttpsError('permission-denied', 'Contact authorization is no longer active.');
  }
  const grantExpiresMs = grantSnap.data()?.expiresAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
  if (grantExpiresMs <= Date.now()) {
    throw new HttpsError('permission-denied', 'Contact authorization has expired.');
  }

  const logRef = adminDb.collection('contactLogs').doc();
  await logRef.set({
    logId: logRef.id,
    workerId: uid,
    applicationId,
    grantId: app.contactGrantId,
    jobId: app.jobId,
    salonId: app.salonId,
    salonName: app.salonName,
    roleTitle: app.roleTitle,
    channel,
    createdAt: FieldValue.serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + NINETY_DAYS_MS * 2),
  });

  await appendUserHistory(uid, {
    type: 'contact',
    title: `Contacted ${app.salonName}`,
    subtitle: `${app.roleTitle} · via ${channel.toUpperCase()}`,
    area: app.area,
    statusLabel: channel === 'whatsapp' ? 'WhatsApp' : channel === 'sms' ? 'SMS' : 'Call',
    jobId: app.jobId,
  });

  return { logId: logRef.id };
});
