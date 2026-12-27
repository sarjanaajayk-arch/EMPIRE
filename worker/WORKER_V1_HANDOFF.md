# Style Expert Worker V1 — Backend Contract & Salon Partner Handoff

This document defines the canonical Firebase backend contract shared between **Style Expert** (worker-side app, V1) and the upcoming **Salon Partner** (owner/branch-side app).

## 1. Canonical Firebase Environment

Never connect to, migrate to, or deploy to `style-expert` or `salon-workforce-platform`.

| Setting | Canonical Value |
| --- | --- |
| Project ID | `august-concord-5m2sj` |
| Firestore Database ID | `ai-studio-styleexpert-144e2380-0f1d-48f9-984c-dc185403d22b` |
| Firestore & Functions Region | `asia-south1` (Mumbai) |
| Storage Bucket | `august-concord-5m2sj.firebasestorage.app` |
| Auth Domain | `august-concord-5m2sj.firebaseapp.com` |
| Web App ID | `1:451103191958:web:86b2c6c5d4997afa4663b7` |

## 2. Shared Identity & Multi-Role Model

- Primary identity: **Firebase Auth UID** (Phone Auth, verified E.164).
- `users/{uid}` stores `roles: string[]` (`'worker'`, `'owner'`, `'manager'`, `'admin'`), `activeApp: 'style_expert' | 'salon_partner'`, `status: 'active' | 'suspended' | 'deletion_pending' | 'deleted'`, `phoneVerified`, `phoneE164Hash`, `unreadNotificationCount`.
- Roles, `status`, `phoneVerified`, and `unreadNotificationCount` are **server-only writes**. Clients may only update `activeApp` and `updatedAt`.
- `phoneRegistry/{phoneHash}` is **server-only** (HMAC-SHA256 using `PHONE_HASH_PEPPER` secret) and enforces one account per verified phone number.

## 3. Firestore Collections & Privacy Boundaries

| Collection | Read Access | Write Access | Key Fields / Notes |
| --- | --- | --- | --- |
| `users/{uid}` | Owner or admin | Server (client: `activeApp`, `updatedAt`) | Shared identity + unread badge counter |
| `users/{uid}/deviceTokens/{tokenId}` | Owner | Owner (create/update/delete) | `token`, `platform`, `appId` (`style_expert` / `salon_partner`), `enabled`, `lastSeenAt` |
| `users/{uid}/notifications/{notificationId}` | Owner | Server (client: mark `read: false -> true`) | `title`, `message`, `type`, `read`, `relatedJobId?`, `relatedRoute?`, `expiresAt` |
| `users/{uid}/history/{historyId}` | Owner | Server only | Immutable timeline events |
| `phoneRegistry/{phoneHash}` | Denied | Server only | Deduplicates verified E.164 numbers |
| `workerProfiles/{workerId}` | Owner or admin | Owner (restricted fields) / Server (`certifications`, `onboardingCompleted`, `availabilityActive`) | Full worker profile & exact `primaryLocation` (never readable by salons) |
| `workerPrivateContacts/{workerId}` | Owner or admin | Server / owner (`whatsappNumber`, `smsNumber`) | Private phone numbers; salons access only via `revealAuthorizedContact` |
| `workerSettings/{workerId}` | Owner | Owner | `showOnlineStatus`, `shareAnalytics` (default `false`), `pushNotifications`, `jobAlerts`, etc. |
| `workerDiscovery/{workerId}` | Owner, active salon role (`discoverable == true`), admin | Server triggers only | Privacy-fuzzed coarse geohash (precision 6), masked `displayName`, `skills`, `skillsNormalized`, `availabilityActive`, `radiusKm`. **No phone, age, exact coords, or street address.** |
| `availabilityBroadcasts/{workerId}` | Owner, active salon role (`status == 'active'`), admin | Server callables only | One active broadcast per worker, >= 3 `preferredAreas`, coarse geohash, 24h TTL |
| `salons/{salonId}` | Active users (`status == 'active'`), owner, admin | Owner (non-privileged fields) / Server | Public branch profile, `ownerId`, `verifiedBusiness`, `activeJobsCount` |
| `salonMembers/{memberId}` | Member, branch owner, admin | Server only | Deterministic ID `mem_<hash(salonId, uid)>`; supports multi-branch teams (`owner`, `manager`, `recruiter`) |
| `salonPrivateContacts/{salonId}` | Branch owner or admin | Owner (`ownerName`, phones) / Server | Private branch contact details |
| `jobs/{jobId}` | Active users (`status == 'active'`), owner, admin | Server only (`createJob`) | Public job posting, `geohash`, `requiredSkillsNormalized`, `urgencyRank` (1/2) |
| `jobInternal/{jobId}` | Denied | Server only | Internal pay/matching weights (never exposed to workers) |
| `jobPrivateContacts/{jobId}` | Job owner or admin | Owner (`ownerName`, phones) / Server | Workers receive this **only** via `applyToJob` or `revealAuthorizedContact` |
| `jobCounters/{jobId}/shards/{shardId}` | Active users | Server only | Distributed counter shards to avoid write contention |
| `applications/{applicationId}` | Worker, job owner, admin | Server only | Deterministic ID `app_<hash(workerId, jobId)>`; unified status machine |
| `contactAuthorizations/{grantId}` | Worker, owner, admin | Server only | Deterministic ID `grant_<hash(workerId, jobId)>`; single source of truth for mutual contact access |
| `savedJobs/{savedJobId}` | Owning worker | Owning worker (create/delete) | Deterministic ID `save_<hash(workerId, jobId)>` |
| `contactLogs/{logId}` | Owning worker or admin | Server only | Immutable call/SMS/WhatsApp audit trail |
| `skillsCatalog/{skillSlug}` | Active users | Server only | Reference catalog (not yet seeded) |

## 4. Application State Machine & Automatic Contact Unlock

- **Allowed statuses:** `applied`, `viewed`, `shortlisted`, `accepted`, `rejected`, `withdrawn`, `closed`, `expired`.
- **Contact-eligible statuses (`CONTACT_ELIGIBLE_STATUSES`):** `applied`, `viewed`, `shortlisted`, `accepted`.
- **Automatic worker unlock:** `applyToJob` validates job status/expiry, writes `applications/{applicationId}` and `contactAuthorizations/{grantId}` (non-merge write on deterministic ID), reads `jobPrivateContacts/{jobId}` inside the transaction, marks `workerRevealed: true`, and returns `unlockedContact` atomically.
- **Reopening applied jobs:** `JobDetailsPage` automatically calls `revealAuthorizedContact({ jobId })` once; workers never click a separate "Reveal Salon Contact" button.
- **Revocation:** `withdrawApplication`, `reviewApplicationStatus` (moving to ineligible state), `expireStaleEntities`, and `requestAccountDeletion` revoke the grant and block further `revealAuthorizedContact` / `logContactAction` calls.
- **Owner reveal:** Salon Partner calls `revealAuthorizedContact({ jobId, workerId })` — backend checks active `contactAuthorizations` grant **and** active `salonMembers` membership (or `salon.ownerId`).

## 5. Exported Cloud Functions v2 (`asia-south1`, 20 total)

### Callables (17)
1. `bootstrapUser` *(secret: `PHONE_HASH_PEPPER`)* — creates/updates `users`, `phoneRegistry`, draft `workerProfiles`, `workerPrivateContacts`, `workerSettings`.
2. `requestAccountDeletion` — marks `deletion_pending`, hides discovery, deletes broadcast, revokes active grants, withdraws active applications, disables device tokens, pauses owned salons & closes owned jobs (chunked `<= 400` ops/batch).
3. `completeWorkerOnboarding` — validates steps 1, 2, and 4 before setting `onboardingCompleted: true`.
4. `upsertWorkerCertification` — validates bucket URL & ownership path, max 6 certs, forces `verified: false`, cleans replaced file.
5. `deleteWorkerCertification` — removes cert record and deletes Storage object.
6. `getAuthorizedCertificateUrl` — returns 15-minute v4 signed URL for owning worker or authorized active salon member.
7. `markAllNotificationsRead` — marks up to 400 unread notifications read using chunked batches and recalculates remaining `unreadNotificationCount`.
8. `listMatchedJobs` — server-side geohash job discovery & ranking (uses `jobInternal` weights privately).
9. `createJob` — owner/branch-member job creation writing `jobs`, `jobInternal`, `jobPrivateContacts`, and incrementing `salons.activeJobsCount`.
10. `applyToJob` — atomic application + deterministic grant + immediate `unlockedContact` return + sharded counter increment.
11. `withdrawApplication` — atomic withdrawal + grant revocation.
12. `reviewApplicationStatus` — transactional owner/branch-member status transition enforcing state machine & revoking grant on terminal states.
13. `revealAuthorizedContact` — dual-side authorized private contact lookup verifying active grant, expiry, and eligibility.
14. `logContactAction` — validates docId, active grant, eligible status, and grant expiry; writes immutable `contactLogs` entry + history.
15. `saveAvailabilityBroadcast` — enforces >= 3 areas, coarse geohash fuzzing, server-calculated `matchedSalonCount`, syncs `workerProfiles` & `workerDiscovery`.
16. `setAvailabilityBroadcastStatus` — atomically toggles `active` / `paused` (rejects expired broadcasts) and syncs profile + discovery.
17. `deleteAvailabilityBroadcast` — deletes broadcast and clears discovery availability fields.

### Firestore Triggers (2)
18. `syncWorkerDiscovery` — `onDocumentWritten('workerProfiles/{workerId}')` projects coarse privacy-safe fields into `workerDiscovery` and checks broadcast expiry.
19. `syncWorkerDiscoveryOnSettings` — `onDocumentWritten('workerSettings/{workerId}')` re-projects `workerDiscovery.discoverable` when `showOnlineStatus` changes.

### Scheduled Job (1)
20. `expireStaleEntities` — `every 15 minutes` expires stale jobs, linked grants/applications, and availability broadcasts in chunks `<= 400` ops/batch.

## 6. Storage Rules & Certificate Privacy Note

- `workers/{workerId}/avatar/*` — owner upload (JPEG/PNG/WebP, <= 5 MB); authenticated read.
- `workers/{workerId}/certifications/*` — owner upload (JPEG/PNG/WebP, <= 6 MB); **owner-only direct read**.
- Current worker UI displays tokenized `getDownloadURL` previews returned at upload time. `workerService.getAuthorizedCertificateUrl` is wired to the `getAuthorizedCertificateUrl` callable for short-lived 15-minute v4 signed URLs. Once Cloud Functions are deployed, **Salon Partner must exclusively use `getAuthorizedCertificateUrl`** to view applicant certificates (never direct Storage URLs).

## 7. Gaps to Build When Starting Salon Partner

These are intentionally out of scope for Worker V1 and should be built in the Salon Partner phase:
1. `createSalon` / `updateSalon` / `manageSalonMember` callables (currently `salons` and `salonMembers` allow no client creates).
2. `bootstrapUser` role elevation / `activeApp: 'salon_partner'` flow (verified server-side; never trust client roles).
3. Seed script for `skillsCatalog/{skillSlug}` so both apps share one canonical skill taxonomy.
4. Worker discovery callable (`listDiscoverableWorkers`) for owners with server-side distance/skill/availability filtering (and optional `salon_partner` FCM pushes).
5. Owner-side `jobPrivateContacts` edit & branch selection UI.
6. Migrate worker UI certificate previews to short-lived `getAuthorizedCertificateUrl` signed URLs once Functions are live.

## 8. Manual Firebase Deployment & Verification Checklist

From a machine with **Java JRE**, **Node.js**, and authenticated **Firebase CLI** (`firebase login`):

```bash
firebase use august-concord-5m2sj
```

1. **Billing / Plan:** Ensure `august-concord-5m2sj` is on the **Blaze plan** (required for Phone Auth SMS, Cloud Functions v2, Cloud Scheduler, and Secret Manager).
2. **Secret Manager:** Set `PHONE_HASH_PEPPER`:
   ```bash
   firebase functions:secrets:set PHONE_HASH_PEPPER --project august-concord-5m2sj
   ```
3. **Authentication:** Enable **Phone** sign-in provider, add test phone numbers for QA, and add your production/dev domains under **Authentication → Settings → Authorized domains**.
4. **Web Push (FCM):** Generate a Web Push certificate (VAPID key) in **Project Settings → Cloud Messaging** and set `VITE_FIREBASE_VAPID_KEY` in the client environment (never commit real `.env` files).
5. **App Check:** Enable **reCAPTCHA Enterprise / v3** App Check for Firestore, Storage, and Cloud Functions before public launch.
6. **Deploy Rules, Indexes, and Functions:**
   ```bash
   npm --prefix functions run build
   firebase deploy --only firestore:rules,firestore:indexes,storage,functions --project august-concord-5m2sj
   ```
7. **Run Firestore Rules Emulator Tests (requires Java JRE + `@firebase/rules-unit-testing`):**
   ```bash
   npm install -D @firebase/rules-unit-testing
   firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"
   ```
8. **Verify live smoke flows:** Phone OTP login → `bootstrapUser` → onboarding 1–4 → upload avatar/cert → publish/pause/resume/delete availability → job discovery → apply & immediate auto contact display → reopen applied job → withdraw → request account deletion.

## 9. $0 Starter Tier Free Mode (Active Today)

Project `august-concord-5m2sj` currently runs on the **AI Studio Starter Tier ($0/month, no billing card)**, where Phone Auth, Cloud Functions v2, Secret Manager, and Cloud Storage uploads are disabled by Firebase.

- **Client toggle:** `isFreeTierDirectMode()` in `src/services/api.ts` defaults to `true` whenever `VITE_USE_CLOUD_FUNCTIONS !== 'true'`.
- **Auth:** Real **Google Sign-In** (`signInWithPopup`) works out of the box once both app hostnames are listed in **Firebase Console → Authentication → Settings → Authorized domains**:
  - `ais-dev-q4lxquj634zhkyejgt2maq-281670944391.asia-southeast1.run.app`
  - `ais-pre-q4lxquj634zhkyejgt2maq-281670944391.asia-southeast1.run.app`
- **Firestore Rules:** The active `firestore.rules` enforces strict owner isolation, `roles == ['worker']` immutability, deterministic IDs (`app_${uid}_${jobId}` / `grant_${uid}_${jobId}`), coarse discovery projections, and active-grant gating on `jobPrivateContacts` and `contactLogs`.
- **Saved Blaze Rules Backup:** `firestore.rules.blaze` preserves the exact strict Cloud-Functions-only rules verbatim.
- **What waits for Blaze:** SMS Phone Auth OTP, Cloud Storage avatar/certificate uploads + signed URLs, `jobInternal` server-side ranking weights, and scheduled expiry (`expireStaleEntities`).
- **How to upgrade later (zero rewrite):** Upgrade `august-concord-5m2sj` to Blaze, set `PHONE_HASH_PEPPER`, deploy `functions/` and `firestore.rules.blaze` (replacing `firestore.rules`), and set `VITE_USE_CLOUD_FUNCTIONS=true`.

