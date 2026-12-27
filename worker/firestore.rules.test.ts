/**
 * Style Expert — Firestore Security Rules Emulator Test Suite ("Dirty Dozen")
 *
 * NOTE: Requires Java (JRE 11+) and `@firebase/rules-unit-testing` to execute
 * against the local Firestore Emulator Suite:
 *
 *   npm i -D @firebase/rules-unit-testing
 *   firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"
 *
 * This suite was authored from `/security_spec.md` and matches the live deployed
 * `/firestore.rules`. It is excluded from the root SPA `tsconfig.json` build.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'august-concord-5m2sj',
    firestore: {
      rules: readFileSync('./firestore.rules', 'utf8'),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/workerA'), {
      roles: ['worker'],
      active: true,
      phoneVerified: true,
    });
    await setDoc(doc(db, 'users/workerB'), {
      roles: ['worker'],
      active: true,
      phoneVerified: true,
    });
    await setDoc(doc(db, 'users/ownerA'), {
      roles: ['owner'],
      active: true,
      phoneVerified: true,
    });
    await setDoc(doc(db, 'users/ownerB'), {
      roles: ['owner'],
      active: true,
      phoneVerified: true,
    });
    await setDoc(doc(db, 'workerProfiles/workerA'), {
      fullName: 'Worker A',
      skills: ['Hair Cutting'],
      certifications: [],
      onboardingCompleted: false,
      onboardingStep: 1,
      completedSteps: [],
    });
    await setDoc(doc(db, 'workerProfiles/workerB'), {
      fullName: 'Worker B',
      skills: ['Facial'],
      certifications: [],
      onboardingCompleted: true,
      onboardingStep: 4,
      completedSteps: [1, 2, 3, 4],
    });
    await setDoc(doc(db, 'workerPrivateContacts/workerB'), {
      phoneNumber: '+919999999992',
    });
    await setDoc(doc(db, 'salons/salonB'), {
      ownerId: 'ownerB',
      status: 'active',
      name: 'Salon B',
    });
    await setDoc(doc(db, 'jobs/job1'), {
      salonId: 'salonB',
      ownerId: 'ownerB',
      status: 'active',
      roleTitle: 'Stylist',
    });
    await setDoc(doc(db, 'jobPrivateContacts/job1'), {
      phoneNumber: '+919888888881',
    });
    await setDoc(doc(db, 'jobInternal/job1'), {
      internalHourlyPayFactor: 320,
    });
    await setDoc(doc(db, 'phoneRegistry/hash123'), {
      uid: 'workerA',
    });
    await setDoc(doc(db, 'savedJobs/save_b'), {
      workerId: 'workerB',
      jobId: 'job1',
    });
    await setDoc(doc(db, 'contactLogs/log_b'), {
      workerId: 'workerB',
      applicationId: 'app_b',
      channel: 'call',
    });
    await setDoc(doc(db, 'users/workerB/notifications/n1'), {
      title: 'Private Alert',
    });
    await setDoc(doc(db, 'users/workerB/history/h1'), {
      title: 'Private History',
    });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('Dirty Dozen Firestore Security Invariants', () => {
  it('1. Blocks unauthenticated reads on /jobs and /workerProfiles', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, 'jobs/job1')));
    await assertFails(getDoc(doc(anonDb, 'workerProfiles/workerA')));
  });

  it('2. Blocks Worker A from reading Worker B profile or private contact', async () => {
    const workerADb = testEnv.authenticatedContext('workerA').firestore();
    await assertFails(getDoc(doc(workerADb, 'workerProfiles/workerB')));
    await assertFails(getDoc(doc(workerADb, 'workerPrivateContacts/workerB')));
  });

  it('3. Blocks Worker A from reading /jobPrivateContacts directly', async () => {
    const workerADb = testEnv.authenticatedContext('workerA').firestore();
    await assertFails(getDoc(doc(workerADb, 'jobPrivateContacts/job1')));
  });

  it('4. Blocks clients from reading or writing /jobInternal or /phoneRegistry', async () => {
    const workerADb = testEnv.authenticatedContext('workerA').firestore();
    await assertFails(getDoc(doc(workerADb, 'jobInternal/job1')));
    await assertFails(setDoc(doc(workerADb, 'jobInternal/job1'), { internalHourlyPayFactor: 999 }));
    await assertFails(getDoc(doc(workerADb, 'phoneRegistry/hash123')));
  });

  it('5. Blocks role escalation and phoneVerified spoofing on /users/{uid}', async () => {
    const workerADb = testEnv.authenticatedContext('workerA').firestore();
    await assertFails(updateDoc(doc(workerADb, 'users/workerA'), { roles: ['admin', 'owner'] }));
    await assertFails(updateDoc(doc(workerADb, 'users/workerA'), { phoneVerified: true }));
  });

  it('6. Blocks shadow field injection (isVerified) on /workerProfiles/{uid}', async () => {
    const workerADb = testEnv.authenticatedContext('workerA').firestore();
    await assertFails(updateDoc(doc(workerADb, 'workerProfiles/workerA'), { isVerified: true }));
  });

  it('7. Blocks client writes to certifications or Base64 photoUrl on /workerProfiles/{uid}', async () => {
    const workerADb = testEnv.authenticatedContext('workerA').firestore();
    await assertFails(
      updateDoc(doc(workerADb, 'workerProfiles/workerA'), {
        certifications: [{ id: 'c1', verified: true }],
      }),
    );
    await assertFails(
      updateDoc(doc(workerADb, 'workerProfiles/workerA'), {
        photoUrl: 'data:image/jpeg;base64,AAAA',
      }),
    );
  });

  it('8. Blocks client creation/mutation of /contactAuthorizations', async () => {
    const workerADb = testEnv.authenticatedContext('workerA').firestore();
    await assertFails(
      setDoc(doc(workerADb, 'contactAuthorizations/grant1'), {
        workerId: 'workerA',
        jobId: 'job1',
        active: true,
      }),
    );
  });

  it('9. Blocks direct client writes to /applications', async () => {
    const workerADb = testEnv.authenticatedContext('workerA').firestore();
    await assertFails(
      setDoc(doc(workerADb, 'applications/app1'), {
        workerId: 'workerA',
        jobId: 'job1',
        status: 'accepted',
      }),
    );
  });

  it('10. Blocks Owner A from mutating Salon B or posting jobs without membership', async () => {
    const ownerADb = testEnv.authenticatedContext('ownerA').firestore();
    await assertFails(updateDoc(doc(ownerADb, 'salons/salonB'), { name: 'Hijacked' }));
    await assertFails(
      setDoc(doc(ownerADb, 'jobs/job_illegal'), {
        salonId: 'salonB',
        ownerId: 'ownerA',
        status: 'active',
      }),
    );
  });

  it('11. Blocks direct client writes to /workerDiscovery', async () => {
    const workerADb = testEnv.authenticatedContext('workerA').firestore();
    await assertFails(
      setDoc(doc(workerADb, 'workerDiscovery/workerA'), {
        availabilityActive: true,
      }),
    );
  });

  it('12. Blocks cross-user reads on savedJobs, contactLogs, notifications, and history', async () => {
    const workerADb = testEnv.authenticatedContext('workerA').firestore();
    await assertFails(getDoc(doc(workerADb, 'savedJobs/save_b')));
    await assertFails(getDoc(doc(workerADb, 'contactLogs/log_b')));
    await assertFails(getDoc(doc(workerADb, 'users/workerB/notifications/n1')));
    await assertFails(getDoc(doc(workerADb, 'users/workerB/history/h1')));

    // Sanity check: authenticated Worker A CAN read active public job
    await assertSucceeds(getDoc(doc(workerADb, 'jobs/job1')));
  });
});
