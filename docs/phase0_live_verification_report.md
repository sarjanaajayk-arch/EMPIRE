# Phase 0 — Read-Only Live Firebase Verification Report

> [!IMPORTANT]
> **Status: COMPLETED (Read-Only Live Verification).**
> Authenticated via Firebase CLI (`sarjanaajayk@gmail.com`) against project **`august-concord-5m2sj`** (project number `451103191958`, `ACTIVE`, created `2026-12-16`).
> **Zero mutations executed:** No database created, no document written/deleted, no backup/export run, no config/rule/index changed, no deployment, no billing change, and workspace `EMPIRE/` verified untouched.
> *(Note: On Node `v24.14.0`, `firebase-tools` required `--use-system-ca` to validate TLS against the Windows root CA store; TLS verification was kept enabled.)*

---

## 1. Recorded Architectural Decisions (Approved Direction)

1. **Proposed database ID:** `empire-core` (new shared named Firestore database).
2. **Single-active-job scope:** One active hiring post per owner across **all** branches (`ownerProfiles/{ownerId}.activeJobId`).
3. **Accepted workers on replacement:** Preserve accepted workers' engagement and contact access until the agreed shift end, subject to explicit cancellation or safety revocation.
4. **Contact unlock policy:** Automatically authorize contact access after a successful application, while keeping private contact records **inaccessible via direct Firestore reads** (server-mediated only).
5. **Discovery privacy:** Hide worker age and all sensitive information from discovery cards.
6. **Legacy unlinked Owner records:** Quarantine legacy `applicants` and `savedWorkers` without valid Auth UID relationships; never fabricate identities.
7. **WhatsApp support:** Support WhatsApp with appropriate verification and consent.
8. **Audit retention:** Retain `auditLogs` for **at least 1 year**, subject to final retention policy.
9. **Deferred scope:** Defer Gemini AI and advanced geocoding until core hiring workflows are stable.

---

## 2. Actual Live Firestore Databases & Regions

| Database ID | Live Region | Edition | Mode / Concurrency | Free Tier Flag | PITR | Delete Protection | Created (UTC) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ai-studio-styleexpert-144e2380-0f1d-48f9-984c-dc185403d22b` *(Worker)* | **`asia-south1`** | **`ENTERPRISE`** | `FIRESTORE_NATIVE` / `OPTIMISTIC` | `freeTier: true` (`freeTierLimited: true`) | `DISABLED` | `DISABLED` | `2026-12-21T18:26:34Z` |
| `ai-studio-449529cb-db66-4286-896b-514aac20d9fc` *(Owner)* | **`asia-south1`** | **`ENTERPRISE`** | `FIRESTORE_NATIVE` / `OPTIMISTIC` | `freeTier: false` (`freeTierLimited: true`) | `DISABLED` | `DISABLED` | `2026-12-23T19:43:43Z` |
| `(default)` | — | — | **DOES NOT EXIST** | — | — | — | — |
| `empire-core` *(Proposed)* | — | — | **NOT CREATED** | — | — | — | — |

> [!WARNING]
> **Critical discovery — `ENTERPRISE` edition:** Both live AI Studio databases use `databaseEdition: "ENTERPRISE"` with `OPTIMISTIC` concurrency and `versionRetentionPeriod: 3600s` (1 hour). When creating `empire-core`, explicitly decide whether to provision **Standard** or **Enterprise** edition (billing SKUs, free-tier rules, and index behavior differ!).

---

## 3. Live Document & Collection Counts (`60` Total Documents)

### 3.1 Worker DB (`ai-studio-styleexpert-144e2380-0f1d-48f9-984c-dc185403d22b`) — **12 Documents**

| Collection / Subcollection | Live Count | Notes |
| --- | --- | --- |
| `users` | `1` | `status: active`, `roles: ['worker']`, has `email`, `phoneVerified: false` |
| `users/*/notifications` | `1` | Subcollection |
| `users/*/history` | `5` | Subcollection |
| `workerProfiles` | `1` | |
| `workerPrivateContacts` | `1` | `emptyPhoneCount: 1`, `missingWhatsappCount: 1` |
| `workerSettings` | `1` | |
| `workerDiscovery` | `1` | |
| `availabilityBroadcasts` | `1` | Active/unexpired; `address` contains comma (raw address hint!) |
| All other root/subcollections (`jobs`, `salons`, `salonMembers`, `applications`, `contactAuthorizations`, `savedJobs`, `savedSalons`, `contactLogs`, `phoneRegistry`, `skillsCatalog`, `jobInternal`, `jobPrivateContacts`, `jobCounters/*/shards`, `availabilityBroadcasts/*/responses`, `deviceTokens`) | **`0`** | Not present yet |

### 3.2 Owner DB (`ai-studio-449529cb-db66-4286-896b-514aac20d9fc`) — **48 Documents**

| Collection / Subcollection | Live Count | Notes |
| --- | --- | --- |
| `owners` | `1` | `avatarData`: `1` base64 image (`14,719` bytes ≈ `14.4 KB`) |
| `owners/*/private` | `1` | Subcollection (`contact`) |
| `owners/*/settings` | `1` | Subcollection (`preferences`) |
| `owners/*/notifications` | `4` | Subcollection |
| `owners/*/auditArchive` | `32` | Subcollection (valuable historical trail to migrate!) |
| `salons` | `1` | Valid `activeQuickHirePostId` state |
| `salons/*/photos` | `1` | `dataUrl`: `1` base64 image (`38,387` bytes ≈ `37.5 KB`) |
| `quickHirePosts` | `7` | `cancelled: 5`, `filled: 2`, **`active/paused: 0`** |
| All other collections (`applicants`, `savedWorkers`, `callLogs`, `availableWorkers`, `workerAvailabilityPosts`, `responses`) | **`0`** | Not present yet |

*(All counts retrieved via Firestore `listCollectionIds` and `runAggregationQuery` `COUNT` — no document contents or PII printed.)*

---

## 4. Authentication Configuration (Live)

| Setting | Verified Live Value |
| --- | --- |
| Enabled Identity Providers | **`google.com` ONLY** |
| Email/Password Sign-In | `DISABLED` |
| Phone OTP Sign-In | `DISABLED` |
| Anonymous Sign-In | `DISABLED` |
| MFA / Blocking Functions / Multi-Tenant | `DISABLED` / none / `false` |
| Total Auth Users | **`1`** (`google.com: 1`, `emailVerified: 1`, `phoneLinked: 0`, `bothGoogleAndPhone: 0`, `disabled: 0`) |
| Authorized Domains (`8`) | `august-concord-5m2sj.firebaseapp.com`, `august-concord-5m2sj.web.app`, + 6 AI Studio Cloud Run domains (`ais-dev-*`, `ais-pre-*`, `ais-mob-*` in `asia-southeast1.run.app`) |
| Web Apps Registered (`2`) | `1:451103191958:web:86b2c6c5d4997afa4663b7` (`ai-studio-applet-webapp` / Worker), `1:451103191958:web:fea320668d59ad774663b7` (`ais-applet-449529cb-...` / Owner) — shared API key metadata ID `09801a0d-f20b-40c0-bb95-0ce86444d583` |

---

## 5. Existing Deployed Resources & API Status

| Resource / API | Verified Live Status | Details |
| --- | --- | --- |
| **Worker DB Firestore Rules** | **DEPLOYED** (`updateTime: 2026-12-26T17:43:48Z`) | `784` lines, `41,324` B, SHA-256 `d56b73f797e7aa4f` — **EXACT MATCH** to local [worker/firestore.rules](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/firestore.rules) (free-tier permissive, **NOT** `firestore.rules.blaze`) |
| **Owner DB Firestore Rules** | **DEPLOYED** (`updateTime: 2026-12-24T15:31:35Z`) | `815` lines, `39,372` B, SHA-256 `98f3c04a18347f2e` — **EXACT MATCH** to local [owner/firestore.rules](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/firestore.rules) (**NOT** stale `DRAFT_firestore.rules`) |
| **Storage Rules** | **NOT DEPLOYED** | No Storage release exists in `firebaserules.googleapis.com` |
| **Worker DB Composite Indexes & TTL** | **`0` indexes, `0` TTL fieldOverrides** | None of the `25` indexes or `4` TTL overrides in `worker/firestore.indexes.json` are deployed! |
| **Owner DB Composite Indexes & TTL** | **`0` indexes, `0` TTL fieldOverrides** | Matches repo (no `firestore.indexes.json` in `owner/`) |
| **Cloud Storage Buckets** | **`0` buckets (`[]`)** | `august-concord-5m2sj.firebasestorage.app` **does NOT exist yet!** |
| **Cloud Functions (`cloudfunctions.googleapis.com`)** | **`DISABLED`** (`403 SERVICE_DISABLED`) | **0 deployed functions** (API has never been enabled on this project) |
| **Cloud Scheduler (`cloudscheduler.googleapis.com`)** | **`DISABLED`** | **0 scheduled jobs** |
| **Secret Manager (`secretmanager.googleapis.com`)** | **`DISABLED`** (`403 SERVICE_DISABLED`) | **0 secrets** (`PHONE_HASH_PEPPER` not created) |
| **Cloud Billing API (`cloudbilling.googleapis.com`)** | **`DISABLED`** (`403 SERVICE_DISABLED`) | **Permission/API gap:** Exact billing plan (Spark vs. Blaze) could **not** be read via API. Check manually in Firebase Console > Usage and billing. |
| **Other Enabled APIs** | `ENABLED` | `firestore`, `run`, `storage`, `identitytoolkit`, `firebaseappcheck`, `fcm`, `firebaserules` |
| **Firebase Hosting** | Default site exists | `https://august-concord-5m2sj.web.app` |

---

## 6. Live Data Quality & Relationship Audit

| Check | Live Result | Assessment |
| --- | --- | --- |
| Cross-DB UID overlap (`worker.users` vs `owner.owners`) | **`1` exact UID overlap** (out of `1` total Auth user) | **PASS / Validated:** The single real user already holds BOTH Worker and Owner records under the same Auth UID — confirming our dual-role `users/{uid}.roles: ['worker', 'owner']` model! |
| Unlinked DB users missing from Auth | `0` in Worker DB, `0` in Owner DB | **PASS** |
| Worker `availabilityBroadcasts.address` raw address check | **`1` of `1` contains comma** (likely raw street/locality string) | **WARNING:** Confirms free-tier `api.ts:2409` bug writing raw address instead of `extractAreaLabel()`. Sanitize during migration! |
| Worker `workerPrivateContacts` phone/WhatsApp | `1` empty phone, `1` missing WhatsApp | **WARNING:** Expected for Google-only sign-in before Phone OTP linking (Decision #7). |
| Worker legacy `app_`/`grant_` plain IDs | `0` (no applications/grants exist) | **PASS** (Clean slate!) |
| Worker demo phone (`+919000000000`) | `0` | **PASS** |
| Owner multiple active posts / pointer mismatch | `0` multi-active, `0` pointer mismatches (`5` cancelled, `2` filled) | **PASS** |
| Owner unlinked `applicants` / `savedWorkers` | `0` applicants, `0` savedWorkers | **PASS** (No quarantine records yet!) |
| Owner base64 media payload | `1` avatar (`14.4 KB`) + `1` salon photo (`37.5 KB`) = **`51.9 KB`** | **PASS:** Tiny footprint — trivial to migrate once Cloud Storage bucket is provisioned. |
| Expired-but-still-active jobs / broadcasts / grants | `0` / `0` / `0` | **PASS** |

---

## 7. Backup Plan & Recalculated Cost Estimate (FOR APPROVAL — NOT EXECUTED)

> [!CAUTION]
> **No backup or export has been performed.** Because **0 Cloud Storage buckets exist** and `cloudbilling.googleapis.com` is disabled, backups cannot run until (a) **Blaze billing** is confirmed enabled in Console and (b) you approve creating the backup bucket below.

- **Exact proposed destination:** `gs://august-concord-5m2sj-empire-backups` (`asia-south1`, matching **both** live DBs — `$0` cross-region egress!)
  - Uniform bucket-level access, Public Access Prevention = `enforced`, Standard storage class.
  - Prefixes: `.../phase0/worker-db/YYYYMMDD-HHMMSS/` and `.../phase0/owner-db/YYYYMMDD-HHMMSS/`.
- **Required IAM permissions:**
  - `roles/storage.admin` (temporary, to create bucket)
  - `roles/datastore.importExportAdmin` + `roles/storage.objectAdmin` (for the project's Firestore service agent `service-451103191958@gcp-sa-firestore.iam.gserviceaccount.com` on the backup bucket)
- **Recalculated expected storage & cost (based on actual live `60` documents, `< 200 KB` total):**
  - Export read ops: `60` reads → **`< $0.0001`** one-time (managed exports require Blaze; no free tier for export ops)
  - GCS storage (`< 1 MB` in `asia-south1` Standard): **`< $0.001 / month`** (plus negligible Class A write ops)
  - *(Practical alternative for a 60-doc pilot dataset if you want zero GCS bucket setup: an approved encrypted local JSON export via Admin SDK in a secure offline folder — **do not run until approved**.)*

---

## 8. Differences Between Live Environment & Earlier Architecture Assessment

1. **Both DBs are `ENTERPRISE` edition** (not assumed Standard) — with `OPTIMISTIC` concurrency, `PITR disabled`, and `deleteProtection disabled`.
2. **NO `(default)` Firestore database exists** — only the two AI Studio named DBs exist.
3. **Cloud Storage is NOT provisioned yet** (`0` buckets, `firebasestorage.googleapis.com` `DISABLED`). Any code assuming `august-concord-5m2sj.firebasestorage.app` exists right now will fail until Storage is initialized!
4. **Cloud Functions, Cloud Scheduler, and Secret Manager APIs are all `DISABLED`** — confirms zero deployed functions/schedules/secrets (also prevents enabling Blaze-only Worker mode until enabled).
5. **Worker DB has `0` live indexes and `0` TTL overrides** — none of `worker/firestore.indexes.json` (`25` indexes + `4` TTL) is deployed yet.
6. **Deployed rules match local repos byte-for-byte** — Worker DB is running the **free-tier permissive** `worker/firestore.rules`, NOT `firestore.rules.blaze`.
7. **Live dataset is tiny & clean (`60` docs total: `12` Worker + `48` Owner, `1` Auth user)** — making migration to `empire-core` dramatically lower-risk than feared, while still preserving the `1` user, `1` salon, `7` Quick Hire posts, `32` audit archive records, `1` broadcast, and `2` base64 images.
8. **Cross-DB single-user overlap (`1/1`)** directly proves our shared multi-role `users/{uid}` architecture matches real usage.
9. **Confirmed live raw-address bug** in `availabilityBroadcasts` (`1/1` doc contains a comma).
10. **Cloud Billing API is disabled** — confirm Spark vs. Blaze status manually in Firebase Console before Phase 1.

---

## Stopped at End of Phase 0

Waiting for your review and explicit approval before:
1. Confirming **Blaze billing status** in Firebase Console (and whether to enable `cloudfunctions`, `cloudscheduler`, `secretmanager`, and `firebasestorage` APIs).
2. Confirming **edition** for `empire-core` (**Standard** vs. **Enterprise**).
3. Approving the **backup method & destination** (`gs://august-concord-5m2sj-empire-backups` in `asia-south1` vs. offline JSON backup).
4. Authorizing Phase 1 (creating `empire-core`, scaffolding `backend/`, etc.).
