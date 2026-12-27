import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { adminAuth, adminDb, DEFAULT_WORKER_SETTINGS, FUNCTIONS_REGION } from './config';
import { commitOperationsInChunks, type BatchOperation } from './batch';
import { hmacPhoneE164, isValidE164Phone, makeCompositeId } from './domain';

const PHONE_HASH_PEPPER = defineSecret('PHONE_HASH_PEPPER');

export function requireAuthUid(auth: { uid?: string } | undefined): string {
  if (!auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  return auth.uid;
}

export async function requireActiveUser(uid: string): Promise<FirebaseFirestore.DocumentData> {
  const snap = await adminDb.collection('users').doc(uid).get();
  if (!snap.exists) {
    throw new HttpsError('failed-precondition', 'Account has not been bootstrapped yet.');
  }
  const data = snap.data()!;
  if (data.status !== 'active') {
    throw new HttpsError('permission-denied', `Account status is ${data.status}.`);
  }
  return data;
}

export async function requireActiveSalonMember(
  salonId: string,
  uid: string,
): Promise<FirebaseFirestore.DocumentData> {
  const memberId = makeCompositeId('mem', salonId, uid);
  const memberSnap = await adminDb.collection('salonMembers').doc(memberId).get();
  if (memberSnap.exists && memberSnap.data()?.status === 'active') {
    return memberSnap.data()!;
  }
  const salonSnap = await adminDb.collection('salons').doc(salonId).get();
  if (salonSnap.exists && salonSnap.data()?.ownerId === uid) {
    return { salonId, uid, memberRole: 'owner', status: 'active' };
  }
  throw new HttpsError('permission-denied', 'Active membership for this salon branch is required.');
}

/**
 * Bootstraps an authenticated Firebase Phone Auth user into `users`, `phoneRegistry`,
 * `workerProfiles` (draft), `workerPrivateContacts`, and `workerSettings` (explicit consent = false).
 * Roles and phoneVerified are derived exclusively from the verified Auth token.
 */
export const bootstrapUser = onCall(
  { region: FUNCTIONS_REGION, secrets: [PHONE_HASH_PEPPER] },
  async (request) => {
    const uid = requireAuthUid(request.auth);
    const authUser = await adminAuth.getUser(uid);
    const verifiedPhone = authUser.phoneNumber || '';

    if (!isValidE164Phone(verifiedPhone)) {
      throw new HttpsError(
        'failed-precondition',
        'A verified E.164 phone number from Firebase Phone Auth is required.',
      );
    }

    const phoneHash = hmacPhoneE164(verifiedPhone, PHONE_HASH_PEPPER.value());
    const userRef = adminDb.collection('users').doc(uid);
    const registryRef = adminDb.collection('phoneRegistry').doc(phoneHash);
    const profileRef = adminDb.collection('workerProfiles').doc(uid);
    const privateContactRef = adminDb.collection('workerPrivateContacts').doc(uid);
    const settingsRef = adminDb.collection('workerSettings').doc(uid);
    const now = FieldValue.serverTimestamp();

    await adminDb.runTransaction(async (tx) => {
      const [existingUser, existingRegistry] = await Promise.all([
        tx.get(userRef),
        tx.get(registryRef),
      ]);

      if (existingRegistry.exists && existingRegistry.data()?.uid !== uid) {
        throw new HttpsError('already-exists', 'This phone number is already linked to another account.');
      }

      if (!existingUser.exists) {
        tx.set(userRef, {
          uid,
          roles: ['worker'], // Never trust client-supplied roles
          activeApp: 'style_expert',
          phoneE164Hash: phoneHash,
          phoneVerified: true,
          status: 'active',
          unreadNotificationCount: 0,
          lastLoginAt: now,
          createdAt: now,
          updatedAt: now,
        });
        tx.set(registryRef, { uid, createdAt: now });
        tx.set(profileRef, {
          workerId: uid,
          fullName: '',
          age: null,
          experienceYears: 0,
          currentArea: '',
          photoUrl: '',
          photoStoragePath: '',
          skills: [],
          skillsNormalized: [],
          preferredJobTypes: ['permanent'],
          openToUrgent: true,
          preferredHours: {
            openHour: 9,
            openMinute: 0,
            openPeriod: 'AM',
            closeHour: 8,
            closeMinute: 0,
            closePeriod: 'PM',
            startMinutes24: 540,
            endMinutes24: 1200,
          },
          certifications: [],
          primaryLocation: { lat: 17.4126, lng: 78.4482 },
          primaryAddress: '',
          radiusKm: 10,
          workZones: [],
          preferredAreas: [],
          availabilityActive: false,
          onboardingCompleted: false,
          onboardingStep: 1,
          completedSteps: [],
          profileSchemaVersion: 1,
          createdAt: now,
          updatedAt: now,
        });
        tx.set(privateContactRef, {
          workerId: uid,
          phoneNumber: verifiedPhone,
          whatsappNumber: verifiedPhone,
          smsNumber: verifiedPhone,
          updatedAt: now,
        });
        tx.set(settingsRef, {
          ...DEFAULT_WORKER_SETTINGS,
          updatedAt: now,
        });
      } else {
        const status = existingUser.data()?.status;
        if (status === 'suspended' || status === 'deleted') {
          throw new HttpsError('permission-denied', `This account is ${status}.`);
        }
        tx.update(userRef, {
          phoneVerified: true,
          lastLoginAt: now,
          updatedAt: now,
        });
      }
    });

    const userSnap = await userRef.get();
    return {
      uid,
      phoneNumber: verifiedPhone,
      roles: userSnap.data()?.roles ?? ['worker'],
      status: userSnap.data()?.status ?? 'active',
    };
  },
);

export const requestAccountDeletion = onCall({ region: FUNCTIONS_REGION }, async (request) => {
  const uid = requireAuthUid(request.auth);
  const now = FieldValue.serverTimestamp();
  const ops: BatchOperation[] = [];

  ops.push((batch) =>
    batch.update(adminDb.collection('users').doc(uid), {
      status: 'deletion_pending',
      updatedAt: now,
    }),
  );
  ops.push((batch) =>
    batch.set(
      adminDb.collection('workerProfiles').doc(uid),
      { availabilityActive: false, updatedAt: now },
      { merge: true },
    ),
  );
  ops.push((batch) =>
    batch.set(
      adminDb.collection('workerDiscovery').doc(uid),
      { discoverable: false, availabilityActive: false, updatedAt: now },
      { merge: true },
    ),
  );
  ops.push((batch) => batch.delete(adminDb.collection('availabilityBroadcasts').doc(uid)));

  // Gather related active grants, applications, device tokens, owned salons, and jobs
  const [workerGrants, ownerGrants, workerApps, deviceTokens, ownedSalons, ownedJobs] =
    await Promise.all([
      adminDb
        .collection('contactAuthorizations')
        .where('workerId', '==', uid)
        .where('status', '==', 'active')
        .limit(400)
        .get(),
      adminDb
        .collection('contactAuthorizations')
        .where('ownerId', '==', uid)
        .where('status', '==', 'active')
        .limit(400)
        .get(),
      adminDb
        .collection('applications')
        .where('workerId', '==', uid)
        .limit(400)
        .get(),
      adminDb.collection('users').doc(uid).collection('deviceTokens').limit(100).get(),
      adminDb.collection('salons').where('ownerId', '==', uid).where('status', '==', 'active').limit(100).get(),
      adminDb.collection('jobs').where('ownerId', '==', uid).where('status', '==', 'active').limit(200).get(),
    ]);

  const seenGrants = new Set<string>();
  for (const docSnap of [...workerGrants.docs, ...ownerGrants.docs]) {
    if (seenGrants.has(docSnap.id)) continue;
    seenGrants.add(docSnap.id);
    ops.push((batch) =>
      batch.update(docSnap.ref, {
        status: 'revoked',
        revokeReason: 'account_deletion_pending',
        revokedAt: now,
      }),
    );
  }

  for (const appSnap of workerApps.docs) {
    const status = String(appSnap.data()?.status || '');
    if (['applied', 'viewed', 'shortlisted', 'accepted'].includes(status)) {
      ops.push((batch) =>
        batch.update(appSnap.ref, {
          status: 'withdrawn',
          contactUnlocked: false,
          statusChangedBy: 'system',
          updatedAt: now,
        }),
      );
    }
  }

  for (const tokenSnap of deviceTokens.docs) {
    ops.push((batch) => batch.update(tokenSnap.ref, { enabled: false, lastSeenAt: now }));
  }

  for (const salonSnap of ownedSalons.docs) {
    ops.push((batch) => batch.update(salonSnap.ref, { status: 'paused', updatedAt: now }));
  }

  for (const jobSnap of ownedJobs.docs) {
    ops.push((batch) => batch.update(jobSnap.ref, { status: 'closed', updatedAt: now }));
  }

  await commitOperationsInChunks(ops, 400);
  return {
    status: 'deletion_pending',
    revokedGrants: seenGrants.size,
  };
});
