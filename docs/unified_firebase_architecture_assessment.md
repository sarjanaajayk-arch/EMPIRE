# EMPIRE — Unified Firebase Architecture Assessment

> [!IMPORTANT]
> **Read-only assessment.** Zero workspace files were modified, deleted, installed, migrated, or deployed. All API keys and secret values are redacted.
> **Two independent apps, one backend ecosystem:** **Style Expert** (`worker/`) and **Salon Partner** (`owner/`) remain separate applications with separate UIs and release lifecycles, sharing one Firebase project, one Auth UID identity graph, one canonical Firestore database, one Storage bucket, and one centralized `backend/`.

---

## Live vs. Source-Code Verification Notice

| Category | Verified from Source Code | Live Firebase State (NOT Verified Here) |
| --- | --- | --- |
| Project ID | `august-concord-5m2sj` in both `firebase-applet-config.json` files and `worker/public/firebase-messaging-sw.js` | Billing plan (Spark vs. Blaze) — **unverified** |
| Firestore DBs | Worker: `ai-studio-styleexpert-144e2380-0f1d-48f9-984c-dc185403d22b`; Owner: `ai-studio-449529cb-db66-4286-896b-514aac20d9fc` | Actual document counts, active traffic, real user data, and deployed rules/indexes in **both** DBs — **unverified** |
| Auth Providers | Worker defaults to Google Sign-In (`VITE_USE_CLOUD_FUNCTIONS !== 'true'`); Phone OTP exists behind Blaze flag. Owner uses Google Sign-In only. | Enabled providers, authorized domains, SMS quota, test phone numbers — **unverified** |
| Cloud Functions | 20 functions authored in `worker/functions/src/` (`asia-south1`, Node 20) | Confirmed per prompt: **not deployed**; Secret Manager `PHONE_HASH_PEPPER` — **unverified** |
| Storage & FCM | `storage.rules` + `worker/src/services/storage.ts` + `public/firebase-messaging-sw.js` authored | Bucket provisioning, CORS, VAPID key, App Check — **unverified** |
| Handoff Reports | In-repo docs audited: [WORKER_V1_HANDOFF.md](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/WORKER_V1_HANDOFF.md), [worker/security_spec.md](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/security_spec.md), [owner/security_spec.md](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/security_spec.md) | The two external handoff report texts mentioned in the prompt were not attached or present in the workspace; all claims below are grounded strictly in source code and the in-repo specs. |

---

## Target Architecture Overview

```mermaid
flowchart TB
  subgraph Apps["Two Independent Applications"]
    W["Style Expert (worker/)<br/>Worker SPA — React 19 + Vite"]
    O["Salon Partner (owner/)<br/>Owner SPA — React 19 + Vite"]
  end

  subgraph Firebase["Firebase Project: august-concord-5m2sj (asia-south1)"]
    Auth["Shared Firebase Auth<br/>Google Sign-In (now) + Phone OTP (future)<br/>Single UID, Multi-Role Claims + users/{uid}"]
    DB["Canonical Firestore Database<br/>(Selected after live audit;<br/>recommended: Style Expert DB)"]
    Store["Cloud Storage<br/>workers/{uid}/avatar/*<br/>workers/{uid}/certifications/*<br/>salons/{salonId}/media/*"]
    FCM["Cloud Messaging (FCM)<br/>appId: style_expert | salon_partner"]
    Sched["Cloud Scheduler<br/>expireStaleEntities (every 15 min)"]
  end

  subgraph Backend["Centralized backend/ (Single Source of Truth)"]
    CF["Cloud Functions v2 (functions/)<br/>Shared domain, authz, matching,<br/>transactions, AI & geocode proxies"]
    Rules["Single Canonical Security Rules<br/>firestore.rules + storage.rules<br/>firestore.indexes.json"]
  end

  W --> Auth
  O --> Auth
  W -->|"Callable RPCs + scoped reads"| CF
  O -->|"Callable RPCs + scoped reads"| CF
  W -->|"Read-only / owner-scoped"| DB
  O -->|"Read-only / owner-scoped"| DB
  W --> Store
  O --> Store
  CF --> DB
  CF --> Store
  CF --> FCM
  Sched --> CF
  Rules -.-> DB
  Rules -.-> Store
```

---

## Phase 1 — Verify & Audit

### 1.1 Firebase Client Initializations

| App | File | SDK Services Initialized | Named DB Configured | Notable Side Effects / Gaps |
| --- | --- | --- | --- | --- |
| Worker | [worker/src/lib/firebase.ts](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/src/lib/firebase.ts) | `app`, `auth`, `db`, `storage`, `functions` (`asia-south1`), lazy `messaging` | `ai-studio-styleexpert-144e2380-0f1d-48f9-984c-dc185403d22b` | Calls `getDocFromServer(doc(db, 'test', 'connection'))` on import. Reads `firebase-applet-config.json` (`apiKey` `[REDACTED]`). |
| Worker SW | [worker/public/firebase-messaging-sw.js](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/public/firebase-messaging-sw.js) | Compat `firebase-app` + `firebase-messaging` **v11.1.0** | N/A | SDK version drift vs client `firebase ^13.5.1`; hardcoded client config (`apiKey` `[REDACTED]`). |
| Worker Auth/Data | [worker/src/context/AuthContext.tsx](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/src/context/AuthContext.tsx), [worker/src/services/api.ts](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/src/services/api.ts), [worker/src/services/storage.ts](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/src/services/storage.ts) | `GoogleAuthProvider`, `RecaptchaVerifier`, `signInWithPhoneNumber`, `httpsCallable`, `uploadBytes`, `getDownloadURL`, `onSnapshot`, `getToken` | Same | `isFreeTierDirectMode()` defaults to `true` (`VITE_USE_CLOUD_FUNCTIONS !== 'true'`). |
| Owner | [owner/src/lib/firebase.ts](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/src/lib/firebase.ts) | `app`, `auth`, `db`, `googleProvider` | `ai-studio-449529cb-db66-4286-896b-514aac20d9fc` | **No** `storage`, `functions`, `messaging`, or App Check. Stores images as base64 JPEG data URLs in Firestore. Calls `getDocFromServer(doc(db, 'test', 'connection'))` (denied by default-deny rules). |
| Owner Auth/Data | [owner/src/contexts/AuthContext.tsx](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/src/contexts/AuthContext.tsx), [owner/src/services/ownerService.ts](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/src/services/ownerService.ts), [owner/src/services/availabilityPostService.ts](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/src/services/availabilityPostService.ts), [owner/src/hooks/useOwnerWorkspace.ts](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/src/hooks/useOwnerWorkspace.ts) | `signInWithPopup` (Google only), full direct Firestore CRUD/transactions/`onSnapshot` | Same | No callable RPCs; all business logic runs client-side. |

### 1.2 Auth Providers & Role Assumptions

| Dimension | Worker (`worker/`) | Owner (`owner/`) | Conflict / Impact |
| --- | --- | --- | --- |
| Default Auth Mode | **Google Sign-In** (free-tier default). Phone OTP UI exists behind `VITE_USE_CLOUD_FUNCTIONS=true`. | **Google Sign-In only** (`signInWithPopup`). | **CRITICAL**: `worker/functions/src/auth.ts:bootstrapUser` hard-requires verified E.164 `phoneNumber` — breaks Google Sign-In in Blaze mode! |
| Verification Gate | Active `firestore.rules`: `isSignedIn()`. Blaze rules: `users/{uid}.status == 'active'`. | `firestore.rules`: `isVerifiedUser()` requires `request.auth.token.email_verified == true` for **all writes** and discovery reads. | **CRITICAL**: Phone OTP accounts do not have `email_verified: true`; they would be locked out of Owner rules. |
| Role Representation | `users/{uid}.roles: ('worker' \| 'owner' \| 'manager' \| 'admin')[]`, `activeApp: 'style_expert' \| 'salon_partner'` | `owners/{uid}.role == 'owner'` (immutable) — no shared `users/{uid}` doc. | Nothing stops one UID from holding both `owners/{uid}` and `availableWorkers/{uid}` in Owner DB, with no centralized role governance. |
| Salon Membership | `salonMembers/{mem_<hash>}` (`owner`, `manager`, `recruiter`) + `salons/{salonId}.ownerId` fallback | `salons/{ownerId}` hardcoded 1:1 with `uid` — no `salonMembers`, no multi-branch support. | Owner cannot represent multi-branch or manager/recruiter roles under current schema. |

### 1.3 Security Rules Inventory (4 Diverging Files!)

1. [worker/firestore.rules](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/firestore.rules) (`783` lines) — **Free-tier permissive rules** currently named as default in `worker/firebase.json`. Allows client creates/updates on `users`, `notifications`, `history`, `workerDiscovery`, `applications`, `contactAuthorizations`, `contactLogs`, `availabilityBroadcasts`, `availabilityBroadcasts/*/responses`, and grant-gated reads on `jobPrivateContacts`.
2. [worker/firestore.rules.blaze](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/firestore.rules.blaze) (`595` lines) — **Strict callable-only rules**. Denies direct client writes on `users` (except `activeApp`, `updatedAt`), `workerDiscovery`, `applications`, `contactAuthorizations`, `contactLogs`, `availabilityBroadcasts`, `responses`, and restricts `jobPrivateContacts` strictly to owner/admin.
3. [owner/firestore.rules](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/firestore.rules) (`814` lines) — **Active owner rules** with single-active-post `getAfter()` atomic lock checks on `/salons/{ownerId}` and `/quickHirePosts/{postId}`, plus `/availableWorkers`, `/workerAvailabilityPosts`, and `/responses`. **Blocks workers from reading `quickHirePosts` or creating `applicants`.**
4. [owner/DRAFT_firestore.rules](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/DRAFT_firestore.rules) (`504` lines) — **Outdated snapshot** missing single-active-post locks, `cancelled` status, `hired` audit action, and all availability collections — yet `owner/package.json` `"lint:rules"` still lints this stale draft!
5. [worker/storage.rules](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/storage.rules) (`58` lines) — Hardcodes DB path `/databases/ai-studio-styleexpert-144e2380-0f1d-48f9-984c-dc185403d22b/documents/users/$(request.auth.uid)` inside `isActiveUser()`. Certificates are owner-only direct read; salon media write checks `ownerId` only (managers excluded).

### 1.4 Major Discrepancies: Docs vs. Actual Source Code

1. **Auth mismatch (`worker/`)**: `WORKER_V1_HANDOFF.md` and `worker/security_spec.md` assume Phone Auth E.164 as primary; active code defaults to Google Sign-In, while `bootstrapUser` still hard-rejects Google-only accounts.
2. **Client writes vs. callable-only (`worker/`)**: `worker/security_spec.md` says clients cannot write `applications`, `contactAuthorizations`, `workerDiscovery`, `availabilityBroadcasts`, `contactLogs`; active `worker/firestore.rules` permits all of them.
3. **Deterministic ID mismatch (`worker/`)**: Blaze functions & specs use SHA-256 `makeCompositeId('app'|'grant', uid, jobId)`. Free-tier `api.ts` & active `worker/firestore.rules` use plain `app_${uid}_${jobId}` / `grant_${uid}_${jobId}`. **Flipping `VITE_USE_CLOUD_FUNCTIONS=true` strands existing free-tier records.**
4. **Contact reveal consent (`worker/`)**: `worker/security_spec.md` says `applyToJob` creates grants with `workerRevealed: false` and requires an explicit reveal call. Both `functions/src/applications.ts` and free-tier `api.ts` **auto-unlock and return `unlockedContact` immediately** with `workerRevealed: true`.
5. **Single active job post rule**: **Enforced in `owner/` (`salons/{ownerId}.activeQuickHirePostId` + `getAfter()` rules)**; **completely absent in `worker/` (`functions/src/jobs.ts`, rules, and docs)**.
6. **`availabilityBroadcasts/{workerId}/responses` (`worker/`)**: Implemented in `worker/firestore.rules`, `AuthContext.tsx`, and `api.ts`, but **absent** from `worker/firebase-blueprint.json`, `WORKER_V1_HANDOFF.md`, `worker/security_spec.md`, and all 20 Cloud Functions.
7. **WhatsApp channel (`worker/`)**: Supported by backend functions, blueprint, and rules; dropped from frontend `src/types/index.ts`.
8. **`availableWorkers` schema mismatch (`owner/`)**: Owner UI reads `age`, `verified`, `currentWorkingArea`, `preferredHoursStart/End`, `workingRadiusKm`, `certificateCount`, `certificates` — **none** exist in `owner/firebase-blueprint.json` or `owner/firestore.rules` (`hasOnly` rejects writes containing them).
9. **Contact privacy theater (`owner/`)**: `RevealContactButton.tsx` only plays a 1.35s scissors animation; phone numbers are already returned in plain text inside `availableWorkers` and `applicants` snapshots.
10. **Owner `DRAFT_firestore.rules` vs `firestore.rules`**: `npm run lint:rules` checks the outdated draft.
11. **Owner array validation bug**: `owner/firestore.rules` `isStringListBounded` / `isNonEmptyStringList` only validate `arr[0] is string`.
12. **Worker minor bugs**: Free-tier `api.ts:2299` writes notification route `/worker/jobs/${jobId}` (plural) instead of `/worker/job/:jobId` (singular); `api.ts:2409` writes raw street `address` into `availabilityBroadcasts` instead of `extractAreaLabel`; `firestore.rules.test.ts` seeds `active: true` instead of `status: 'active'`; `JobDetailsPage.tsx:350` links `/owner-profile/:ownerId` without `?salonId=`.
13. **Owner Express dead code & security gaps**: `owner/server.ts` has **no auth, no rate limiting, and no CORS** on `POST /api/ai/quick-hire-brief` (which uses AI Studio alias `'gemini-helium'` and is **never called by the UI**) and `GET /api/location/reverse` (unthrottled Nominatim proxy).
14. **Unused AI dependency (`worker/`)**: `@google/genai` is in `worker/package.json` and `GEMINI_API_KEY` is in `.env.example`, with zero imports in `src/` or `functions/src/`.

### 1.5 Features That Will Break on Naive Migration

- **Worker**:
  - `getSalonPublicProfile` (`api.ts:1835`) reads `jobPrivateContacts` directly without callable fallback → `PERMISSION_DENIED` under strict rules.
  - `respondToBroadcastOffer` (`api.ts:2557`) updates `availabilityBroadcasts/{uid}/responses/{id}` directly without callable → `PERMISSION_DENIED` under strict rules.
  - Google Sign-In fails on `bootstrapUser` without verified phone number.
  - `notificationService.markRead` / `clearAll` cannot decrement/reset `users/{uid}.unreadNotificationCount` under strict rules.
  - Existing free-tier `app_${uid}_${jobId}` / `grant_${uid}_${jobId}` docs become invisible to SHA-256 ID lookups.
  - `demoPreview.ts` stores demo state in `localStorage` (`se_demo_*`) and must be isolated from production writes.
  - Certificate previews use long-lived `getDownloadURL` tokens rather than `getAuthorizedCertificateUrl` v4 signed URLs.
- **Owner**:
  - Hardcoded `salons/{ownerId}` breaks if migrated blindly to random `salonId` without deterministic mapping or compatibility query.
  - Base64 images in `owners.avatarData` and `salons/{ownerId}/photos/{photoId}` break if replaced by Storage URLs without migrating rendering + upload flow.
  - `hireType: 'temporary'` and `radiusKm: 1–10` constraints reject permanent or 11–20 km jobs unless surfaced/aligned intentionally.
  - `email_verified == true` rule breaks Phone OTP users.
  - Client-side `processExpiredAndExpiringPosts` (runs only while browser is open) and non-atomic `photoCount` / `deleteQuickHirePost` (orphans `/applicants`, writes `auditArchive` outside transaction).
  - `/api/ai/quick-hire-brief` fails outside AI Studio unless switched from `'gemini-helium'` to a standard Gemini API model.
  - `workerCount` is hardcoded to `1` in `ownerService.ts` despite rules/blueprint allowing `1–10`.

---

## Phase 2 — Database Architecture

### 2.1 Evaluation of Existing Named Firestore Databases

| Criterion | Worker DB (`ai-studio-styleexpert-144e2380-...`) | Owner DB (`ai-studio-449529cb-...`) |
| --- | --- | --- |
| Identity & multi-role model | **Ready** (`users/{uid}`, `roles[]`, `activeApp`, `phoneRegistry`) | Single-role (`owners/{uid}`, no `users/{uid}`) |
| Privacy & PII isolation | **Strong** (`workerDiscovery`, `workerPrivateContacts`, `salonPrivateContacts`, `jobPrivateContacts`, `jobInternal`) | **Weak** (phone numbers exposed in `availableWorkers` & `applicants`) |
| Salon & branch modeling | Multi-branch ready (`salons/{salonId}` + `salonMembers`) | Hardcoded 1:1 (`salons/{ownerId}`) |
| Backend Cloud Functions | 20 functions authored targeting this DB | 0 Cloud Functions |
| Composite indexes & TTL | **25 composite indexes + 4 TTL overrides** (`firestore.indexes.json`) | **None** (`firestore.indexes.json` missing) |
| Storage rules binding | `storage.rules` already references this exact DB path | No Storage rules / no Storage usage |
| Live data & deployment state | **Unknown (must verify live before finalizing)** | **Unknown (must verify live before finalizing)** |

> [!TIP]
> **Recommendation (conditional on live data audit):** Select **`ai-studio-styleexpert-144e2380-0f1d-48f9-984c-dc185403d22b`** as the **single canonical database**. It already implements ~85% of the required multi-role, privacy-isolated, indexed, TTL-enabled, Cloud-Functions-backed architecture.
> **Gate before finalizing:** Export/count live documents in **both** databases (read-only) first. If the Owner DB contains production salons/owners/posts, export and transform-import them into the canonical DB using the matrix below and keep the Owner DB archived read-only until rollback window closes. Do **not** switch either app's DB config until data is verified and migrated.

### 2.2 Collection-by-Collection Migration Matrix

| Existing Collection | App | Proposed Canonical Collection | Action | Migration Concerns |
| --- | --- | --- | --- | --- |
| `users/{uid}` (+ `deviceTokens`, `notifications`, `history`) | Worker | `users/{uid}` (+ `deviceTokens`, `notifications`, `history`) | **Retain** (extend) | Add optional `email`, `displayName`, `authProviders[]`, `emailVerified`, `phoneVerified` so Google-only and dual-role users share one identity doc. Keep `roles[]`, `status`, `unreadNotificationCount` server-only. |
| `phoneRegistry/{phoneHash}` | Worker | `phoneRegistry/{phoneHash}` | **Retain** | Populated only when a verified E.164 phone number is linked (Phone OTP); optional for Google-only accounts. |
| `owners/{ownerId}` | Owner | `users/{uid}` + `ownerProfiles/{ownerId}` | **Transform / Split** | Move auth/role fields (`role: 'owner'`) into `users/{uid}.roles` (append `'owner'`, never overwrite `'worker'`). Move `fullName`, `avatarUrl` (Storage; migrate `avatarData` base64), `onboardingComplete` to `ownerProfiles/{uid}` so a dual-role person's owner profile doesn't collide with `workerProfiles/{uid}`. |
| `owners/{ownerId}/private/contact` | Owner | `ownerPrivateContacts/{ownerId}` | **Transform** | Flatten out of subcollection into canonical top-level PII collection (consistent with `workerPrivateContacts` and `salonPrivateContacts`). Map `phoneCountryCode` + `phoneNumber` → E.164. |
| `owners/{ownerId}/settings/preferences` | Owner | `ownerSettings/{ownerId}` | **Transform** | Align naming with `workerSettings/{workerId}`; preserve `defaultRadiusKm`, `defaultShiftStart/End`, `defaultSkills`, `autoArchiveReplaced`. |
| `owners/{ownerId}/notifications/{notifId}` | Owner | `users/{uid}/notifications/{notifId}` | **Merge** | Add `appId: 'salon_partner' \| 'style_expert'` so each app filters its own inbox while sharing one unread pipeline (`unreadCountByApp`). |
| `owners/{ownerId}/savedWorkers/{savedId}` | Owner | `savedWorkers/{savedId}` | **Transform** | Deterministic ID `makeCompositeId('savew', ownerId, workerId)`. Store reference `workerId` (not plain-text `phone`!) + private `notes`; fetch phone only if active grant exists. Flag legacy saved entries without `workerId` for review. |
| `owners/{ownerId}/callLogs/{callId}` | Owner | `contactLogs/{logId}` | **Merge** | Add `actorRole: 'worker' \| 'owner'`, `actorUid`, `channel: 'call' \| 'sms' \| 'whatsapp'`, optional `outcome`, `notes` (owner-only), `grantId`, `expiresAt`. Never store unmasked counterparty phone on logs readable across users. |
| `owners/{ownerId}/auditArchive/{archiveId}` | Owner | `auditLogs/{logId}` | **Transform** | Immutable server-only append-only log covering **both** apps (`actorUid`, `actorRole`, `appId`, `action`, `entityType`, `entityId`, `summary`, `snapshot`, `createdAt`, `expiresAt`). |
| `workerProfiles/{workerId}` | Worker | `workerProfiles/{workerId}` | **Retain** (extend) | Keep exact `primaryLocation`, `certifications[]`, `onboarding*`, `skillsNormalized`. Add `age` optionality note (never copied to discovery unless consented). |
| `workerPrivateContacts/{workerId}` | Worker | `workerPrivateContacts/{workerId}` | **Retain** | Strictly owner/admin read + server reveal only. Preserve `phoneNumber`, `whatsappNumber`, `smsNumber`. |
| `workerSettings/{workerId}` | Worker | `workerSettings/{workerId}` | **Retain** | Keep `shareAnalytics: false` default, `showOnlineStatus`, `pushNotifications`, `jobAlerts`, chimes. |
| `workerDiscovery/{workerId}` | Worker | `workerDiscovery/{workerId}` | **Retain** (extend) | Canonical public-to-salons worker card. Add `verified` (server-only boolean) and keep masked `displayName`, coarse geohash (precision 6), `preferredStart/EndMinutes24`, `radiusKm`, `certificationCount`, `area`, `availabilityActive`. **Zero phone, age, exact coords, or street address.** |
| `availableWorkers/{workerId}` | Owner | `workerDiscovery/{workerId}` | **Replace / Merge** | Drop plain-text `phone` and unvalidated `age`/`certificates`. Owner feed queries `workerDiscovery` (`discoverable == true`, optional `availabilityActive == true`) via callable `listDiscoverableWorkers`. |
| `salons/{salonId}` | Worker | `salons/{salonId}` | **Retain** (extend) | Add `activeJobId` (nullable pointer for atomic single-active-post enforcement if scoped per salon/owner), `photoUrls[]` (or keep `media/` refs), `photoCount`, `openHour/Minute/Period`, `closeHour/Minute/Period`, `services[]`. |
| `salons/{ownerId}` (+ `photos/{photoId}`) | Owner | `salons/{salonId}` (+ Storage `salons/{salonId}/media/*`) | **Transform** | Assign deterministic `salonId = makeCompositeId('salon', ownerId, 'primary')` (or keep existing `salonId` if already in Worker DB). Upload base64 `dataUrl` photos to Cloud Storage and store references in `salons/{salonId}/media/{mediaId}` (or `media[]` array, max 5) with transactional `photoCount`. |
| `salonMembers/{memberId}` | Worker | `salonMembers/{memberId}` | **Retain** | Deterministic ID `makeCompositeId('mem', salonId, uid)`. Auto-create primary `owner` membership doc inside `createSalon` / onboarding callable. |
| `salonPrivateContacts/{salonId}` | Worker | `salonPrivateContacts/{salonId}` | **Retain** | Branch-level private phone/WhatsApp/SMS. Strictly owner/admin/server read. |
| `jobs/{jobId}` | Worker | `jobs/{jobId}` | **Retain** (extend) | Add `hireType` (`employmentType`: `'temporary' \| 'permanent'`), `startDate`, `endDate`, `minAge`/`maxAge` (optional preference), `status` including `'cancelled'`, `cancelledAt`, `cancellationReason`, `replacedByJobId`, `aiSummary` (optional), `applicantsCount` (denormalized mirror or `jobCounters` sum). |
| `quickHirePosts/{postId}` | Owner | `jobs/{jobId}` | **Transform / Merge** | Map `hireType: 'temporary'` → `employmentType: 'temporary'`, `workerCount` → `positionsNeeded`, `skills` → `requiredSkills` + `requiredSkillsNormalized`, `shiftStart/End` → `shiftStartTime/EndTime` + `*Minutes24`, `radiusKm` preserved, `urgency: 'emergency'` (or selectable), `ownerId`/`salonId` remapped to canonical `salonId`, compute `geohash` from salon coords. Keep `replacedByJobId` remap table during import. |
| `jobInternal/{jobId}` | Worker | `jobInternal/{jobId}` | **Retain** | Server-only matching weights (`internalHourlyPayFactor`). |
| `jobPrivateContacts/{jobId}` | Worker | `jobPrivateContacts/{jobId}` | **Retain** | Server-mediated access only via active `contactAuthorizations` grant. |
| `jobCounters/{jobId}/shards/{shardId}` | Worker | `jobCounters/{jobId}/shards/{shardId}` | **Retain** | Distributed 10-shard applicant/call counters. |
| `applications/{applicationId}` | Worker | `applications/{applicationId}` | **Retain** | Migrate any legacy free-tier `app_${uid}_${jobId}` IDs → SHA-256 `makeCompositeId('app', workerId, jobId)`. Unified status machine. |
| `quickHirePosts/{postId}/applicants/{applicantId}` | Owner | `applications/{applicationId}` | **Transform / Merge** | Owner's statuses map: `new→applied`, `shortlisted→shortlisted`, `called→viewed` (plus contact log), `hired→accepted`, `declined→rejected`. Only import records linked to real `workerId` UIDs; archive synthetic/unlinked phone-only entries into `legacyApplicantsArchive` (`archive` action). |
| `contactAuthorizations/{grantId}` | Worker | `contactAuthorizations/{grantId}` | **Retain** (extend) | Migrate any plain `grant_${uid}_${jobId}` → SHA-256 `makeCompositeId('grant', workerId, jobId)`. Support **two grant origins**: `sourceType: 'application' \| 'availability_response'`. Add `workerRevealed`, `ownerRevealed`, `direction: 'mutual'`, `expiresAt`. |
| `availabilityBroadcasts/{workerId}` | Worker | `availabilityBroadcasts/{workerId}` | **Retain** (extend) | One active broadcast per worker (keyed by `workerId`). Keep coarse geohash (precision 6), `preferredAreas` (>= 3), `address` area-label only, 24h TTL, `responsesCount`. Archive history into `availabilityBroadcastHistory/{historyId}` if needed. |
| `workerAvailabilityPosts/{postId}` | Owner | `availabilityBroadcasts/{workerId}` (+ `availabilityBroadcastHistory/{postId}`) | **Transform / Archive** | Active post per worker maps to `availabilityBroadcasts/{workerId}`; superseded/cancelled/closed posts go to `availabilityBroadcastHistory/{postId}`. |
| `availabilityBroadcasts/{workerId}/responses/{responseId}` | Worker | `availabilityResponses/{responseId}` | **Transform / Promote** | Promote to top-level collection (cleaner indexing, owner queries, expiry sweeping, grant linking, and zero orphan risk when broadcast doc is deleted!). Deterministic ID `makeCompositeId('avresp', broadcastId, salonId)` or `makeCompositeId('avresp', workerId, postInstanceId, salonId)`. |
| `workerAvailabilityPosts/{postId}/responses/{responseId}` | Owner | `availabilityResponses/{responseId}` | **Transform / Merge** | Map `responseType: call_request\|shift_offer\|message`, `status: sent→pending`, `accepted→accepted`, `declined→declined`. Preserve `postInstanceId` so historical responses stay traceable. |
| `savedJobs/{savedJobId}` | Worker | `savedJobs/{savedJobId}` | **Retain** | Deterministic `makeCompositeId('save', workerId, jobId)`. |
| `savedSalons/{savedSalonId}` | Worker | `savedSalons/{savedSalonId}` | **Retain** | Deterministic `makeCompositeId('saves', workerId, salonId)`. |
| `contactLogs/{logId}` | Worker | `contactLogs/{logId}` | **Retain** (extend) | Immutable server-written log shared by both apps (`actorUid`, `actorRole`, `counterpartyUid`, `channel`, `grantId`, optional `outcome`/`notes`). |
| `skillsCatalog/{skillSlug}` | Worker | `skillsCatalog/{skillSlug}` | **Retain** | Seed canonical salon skill taxonomy used by both apps & AI brief generator. |
| `test/connection` | Both | *(Remove probe)* | **Archive / Remove** | Replace module-import ping with proper Firebase error/health handling (avoids spurious `PERMISSION_DENIED` console noise). |

### 2.3 Canonical Shared Schema Summary (16 Required Domains)

Key cross-cutting conventions:
- **Timestamps**: Firestore `Timestamp` via `serverTimestamp()` everywhere (never ISO strings inside Firestore; serialize to ISO only in callable JSON responses).
- **IDs**: Collision-safe SHA-256 `makeCompositeId(prefix, ...parts)` for all deterministic composite docs.
- **Geospatial**: Exact coords (`location: { lat, lng }`, precision-9 `geohash`) only in owner-private profiles and public salon/job branches. Worker discovery & availability broadcasts store **precision-6 cell centers only** (`approxLocation`, `geohash`, `cellPrecision: 6`).
- **One active job lock**: Store `activeJobId: string | null` on `ownerProfiles/{ownerId}` (enforces strict **1 active job per salon owner** across all branches) **and** mirror/index `ownerId + status == 'active'` on `jobs`. *(See Phase 5 for branch-vs-owner scope note.)*

| Domain | Canonical Path | Key Fields & Ownership |
| --- | --- | --- |
| 1. Users & Roles | `users/{uid}` (+ `deviceTokens/{tokId}`) | `uid`, `roles[]` (`worker`,`owner`,`manager`,`admin`), `activeApps[]`, `email?`, `emailVerified`, `phoneE164Hash?`, `phoneVerified`, `status` (`active`,`suspended`,`deletion_pending`,`deleted`), `unreadCountByApp: { style_expert, salon_partner }`, `createdAt`, `updatedAt`, `lastLoginAt`. Server-written except `deviceTokens` & safe prefs. |
| 2. Owner Profile & Private Contact | `ownerProfiles/{ownerId}`, `ownerPrivateContacts/{ownerId}`, `ownerSettings/{ownerId}` | Public-to-owner profile (`fullName`, `avatarUrl`, `onboardingComplete`, **`activeJobId`**, `primarySalonId`), private contact (`email`, `phoneNumber` E.164, `whatsappNumber`, `smsNumber`), preferences (`defaultRadiusKm`, `defaultShiftStart/End`, `defaultSkills`, `autoArchiveReplaced`). |
| 3. Worker Profile | `workerProfiles/{workerId}` | Full private profile (`fullName`, `age`, `experienceYears`, `currentArea`, `photoUrl`, `photoStoragePath`, `skills[]`, `skillsNormalized[]`, `preferredJobTypes[]`, `openToUrgent`, `preferredHours`, `certifications[]` with server-locked `verified: false`, `primaryLocation`, `primaryGeohash`, `primaryAddress`, `radiusKm`, `preferredAreas[]`, `availabilityActive`, `onboardingCompleted/Step/completedSteps`). |
| 4. Worker Discovery | `workerDiscovery/{workerId}` | Server-projected only: masked `displayName` (`First L.`), `photoUrl`, `experienceYears`, `skills[]`, `skillsNormalized[]`, `certificationCount`, `verified` (server-only), `preferredJobTypes[]`, `openToUrgent`, `preferredStart/EndMinutes24`, `area`, `preferredAreasNormalized[]`, `approxLocation`, `geohash` (p6), `radiusKm`, `availabilityActive`, `availabilityWorkType?`, `availabilityExpiresAt?`, `discoverable`. **No PII.** |
| 5. Worker Private Contacts | `workerPrivateContacts/{workerId}` | `workerId`, `phoneNumber` (E.164 or `''` until Phone OTP linked), `whatsappNumber`, `smsNumber`, `updatedAt`. |
| 6. Salons & Branches | `salons/{salonId}` (+ `salonPrivateContacts/{salonId}`, `salons/{salonId}/media/{mediaId}`) | `salonId`, `ownerId`, `salonName`, `imageUrl`, `location`, `geohash` (p9), `area`, `address`, `openHour/Minute/Period`, `closeHour/Minute/Period`, `services[]`, `verifiedBusiness`, `status` (`active`,`paused`,`closed`), `activeJobsCount`, `photoCount` (0–5). Private branch phones live in `salonPrivateContacts/{salonId}`. |
| 7. Salon Memberships | `salonMembers/{mem_<hash>}` | `memberId`, `salonId`, `uid`, `memberRole` (`owner`,`manager`,`recruiter`), `status` (`active`,`revoked`), `invitedBy`, `createdAt`, `updatedAt`. Server-only writes. |
| 8. Jobs | `jobs/{jobId}` (+ `jobInternal/{jobId}`, `jobCounters/{jobId}/shards/shard_0..9`) | `jobId`, `salonId`, `ownerId`, `salonName`, `salonImageUrl`, `verifiedBusiness`, `roleTitle`, `description`, `urgency` (`normal`,`emergency`), `urgencyRank` (1\|2), `employmentType` (`temporary`,`permanent`), `requiredSkills[]`, `requiredSkillsNormalized[]`, `minExperienceYears`, `maxExperienceYears?`, `minAge?`, `maxAge?`, `shiftStartTime`, `shiftEndTime`, `*Minutes24`, `startDate?`, `endDate?`, `radiusKm`, `location`, `geohash` (p9), `area`, `address`, `positionsNeeded`, `status` (`active`,`paused`,`filled`,`deactivated`,`cancelled`,`expired`,`closed`), `cancelledAt?`, `cancellationReason?`, `replacedByJobId?`, `aiSummary?`, `postedAt`, `expiresAt`, `updatedAt`. |
| 9. Job Private Contacts | `jobPrivateContacts/{jobId}` | `jobId`, `salonId`, `ownerId`, `ownerName`, `phoneNumber`, `whatsappNumber`, `smsNumber`, `updatedAt`. Never readable by clients without active grant mediated by server. |
| 10. Applications | `applications/{app_<hash>}` | `applicationId`, `jobId`, `workerId`, `salonId`, `ownerId`, `salonName`, `roleTitle`, `area`, `urgency`, `employmentType`, `status` (`applied`,`viewed`,`shortlisted`,`accepted`,`rejected`,`withdrawn`,`expired`,`closed`), `contactGrantId`, `contactUnlocked`, `attemptCount`, `statusChangedBy`, `appliedAt`, `updatedAt`. |
| 11. Contact Authorizations | `contactAuthorizations/{grant_<hash>}` | `grantId`, `sourceType` (`application`,`availability_response`), `sourceId` (`applicationId` or `responseId`), `jobId?`, `broadcastInstanceId?`, `workerId`, `ownerId`, `salonId`, `direction: 'mutual'`, `status` (`active`,`revoked`,`expired`), `workerRevealed`, `ownerRevealed`, `grantedAt`, `revokedAt?`, `revokeReason?`, `expiresAt` (TTL). |
| 12. Availability Broadcasts | `availabilityBroadcasts/{workerId}` (+ `availabilityBroadcastHistory/{instanceId}`) | `broadcastId` (`== workerId`), `instanceId` (unique per publish!), `workerId`, `status` (`active`,`paused`,`cancelled`,`expired`), `workType`, `selectedSkills[]`, `skillsNormalized[]`, `shiftWindow`, `approxLocation`, `geohash` (p6), `address` (area-only), `preferredAreas[]`, `preferredAreasNormalized[]`, `radiusKm`, `notes`, `matchedSalonCount`, `responsesCount`, `startedAt`, `expiresAt`, `updatedAt`. |
| 13. Availability Responses | `availabilityResponses/{avresp_<hash>}` | `responseId`, `workerId`, `broadcastInstanceId`, `salonId`, `ownerId`, `salonName`, `salonImageUrl?`, `area`, `jobId?`, `roleTitle?`, `responseType` (`call_request`,`shift_offer`,`message`), `matchedSkills[]`, `message`, `shiftDate?`, `shiftStartTime?`, `shiftEndTime?`, `status` (`pending`,`viewed`,`accepted`,`declined`,`expired`,`cancelled`), `contactGrantId?`, `createdAt`, `updatedAt`, `expiresAt`. |
| 14. Notifications | `users/{uid}/notifications/{notifId}` | `notificationId`, `appId` (`style_expert`,`salon_partner`), `type`, `title`, `message`, `read`, `relatedEntityType?`, `relatedEntityId?`, `relatedRoute?`, `createdAt`, `expiresAt` (90-day TTL). |
| 15. Saved Jobs / Salons / Workers | `savedJobs/{save_<hash>}`, `savedSalons/{saves_<hash>}`, `savedWorkers/{savew_<hash>}` | Scoped to owner/worker UID; **no plain-text counterparty phone stored**. `savedWorkers` stores `{ savedId, ownerId, workerId, notes, createdAt }`. |
| 16. History & Audit Logs | `users/{uid}/history/{histId}`, `contactLogs/{logId}`, `auditLogs/{auditId}` | All **server-written, append-only**. `history`: user-visible timeline (1y TTL). `contactLogs`: call/SMS/WhatsApp audit trail linking `grantId` (180d TTL). `auditLogs`: compliance archive for post create/replace/cancel/expire/hire/role-change/account-deletion. |

---

## Phase 3 — Identity & Security Model

### 3.1 Shared Identity With Two Separate Applications

- **One Firebase Auth UID = one person.** Both apps sign into Firebase project `august-concord-5m2sj` using the **same** Auth user pool.
- **No role-switching UI:** Style Expert always operates under app context `'style_expert'` and calls worker workflows; Salon Partner always operates under app context `'salon_partner'` and calls owner workflows.
- **Multi-role support on `users/{uid}`:**
  - `roles: string[]` can hold `['worker']`, `['owner']`, or `['worker', 'owner']` (plus `'manager'`, `'admin'` for branch staff / ops).
  - **Self-service app onboarding, NOT arbitrary privilege escalation:**
    - `bootstrapWorker()` (callable): ensures `users/{uid}` exists and adds `'worker'` to `roles` via `FieldValue.arrayUnion('worker')` (never removes existing roles). Creates draft `workerProfiles/{uid}`, `workerPrivateContacts/{uid}`, `workerSettings/{uid}`.
    - `bootstrapOwner()` (callable): ensures `users/{uid}` exists and adds `'owner'` to `roles` via `FieldValue.arrayUnion('owner')` **only after** verifying owner identity prerequisites (verified Google email now; verified phone optional now / mandatory when Phone OTP launches). Creates draft `ownerProfiles/{uid}`, `ownerPrivateContacts/{uid}`, `ownerSettings/{uid}`.
    - `'manager'`, `'recruiter'`, `'admin'`, `verifiedBusiness`, and `certifications[].verified` are **strictly backend/admin-only** — never self-granted by any callable or client rule.
  - **Custom Claims mirroring (optional fast path):** Mirror `roles` and `status` into Firebase Auth Custom Claims on server role changes (bounded size) so rules can check `request.auth.token.roles` without burning extra `get()` reads on every request — while keeping `users/{uid}.status` authoritative in callables.

### 3.2 Google Sign-In Now + Future Phone OTP Linking

| Phase | Auth Method | Backend Identity Rule | Linking Rule |
| --- | --- | --- | --- |
| **Phase A (Current / Blaze cutover)** | Google Sign-In (`email_verified == true` for Google accounts) | Accept **either** verified Google email (`provider == 'google.com' && email_verified == true`) **or** verified E.164 phone (`phone_number` present). Remove the hard `email_verified` gate for Phone Auth users and remove the hard `phoneNumber` gate for Google users. | Store `email`, `emailVerified`, `phoneVerified`, `authProviders[]` on `users/{uid}`. `phoneRegistry/{hmac}` is written **only** when a verified E.164 phone exists. |
| **Phase B (Future Phone OTP)** | Phone Auth (`+91` E.164 OTP) | Use `linkWithPhoneNumber()` inside signed-in Google sessions to attach a verified phone to the **existing** UID (prevents duplicate UIDs!). Standalone Phone OTP logins create a new UID and record `phoneRegistry/{hmac}`. | If a Phone OTP number already belongs to another UID in `phoneRegistry/{hmac}`, reject binding with `already-exists` and prompt user to sign in with Google first (no silent account hijacking). |

> [!WARNING]
> **Critical Security Fix:** Never allow clients to write `users/{uid}.roles`, `users/{uid}.status`, `phoneVerified`, `emailVerified`, `verifiedBusiness`, `ownerProfiles.activeJobId`, or `certifications[].verified`. Replace `owner/firestore.rules`'s `email_verified == true` check with an `isActiveVerifiedUser()` helper that accepts `(email_verified == true || phone_number != null)` AND checks `users/{uid}.status == 'active'`.

### 3.3 Strict PII & Discovery Isolation

- **Public to active Salon Partners (never workers scanning other workers):** `workerDiscovery/{workerId}` + active `availabilityBroadcasts/{workerId}`. Masked surname (`First L.`), coarse precision-6 geohash center, area name only. **Zero** phone, email, exact coordinates, street address, or raw certificate URLs.
- **Public to active Workers:** `salons/{salonId}` (`status == 'active'`) + `jobs/{jobId}` (`status == 'active'`). **Zero** owner phone, email, or `jobInternal` pay weights.
- **Private contact exchange (mutual, server-mediated only):**
  - `jobPrivateContacts/{jobId}`, `salonPrivateContacts/{salonId}`, `workerPrivateContacts/{workerId}`, `ownerPrivateContacts/{ownerId}` → **denied for direct client reads by counterparty** in canonical `firestore.rules`.
  - Accessible **only** through `revealAuthorizedContact` (or `applyToJob` atomic unlock — see Phase 5 decision note below!) verifying an active, unexpired `contactAuthorizations` grant **and** active underlying application/response status.
  - Certificates in `workers/{workerId}/certifications/*` → owner-only direct read in Storage; owners retrieve 15-min v4 signed URLs via `getAuthorizedCertificateUrl`.
  - `savedWorkers` no longer caches plain-text worker phone numbers.

---

## Phase 4 — Centralized Backend Architecture (`backend/`)

### 4.1 Proposed Directory Structure

```text
EMPIRE/
├── backend/
│   ├── firebase.json              # Single project config (Firestore DB, Storage, Functions, Emulators, Hosting rewrites)
│   ├── .firebaserc                # Default project alias: august-concord-5m2sj
│   ├── firestore.rules            # Single canonical callable-first ruleset
│   ├── firestore.indexes.json     # Unified composite indexes + TTL overrides
│   ├── storage.rules              # Shared Storage rules (worker avatars/certs + salon media)
│   ├── firestore.rules.test.ts    # Updated emulator test suite covering BOTH worker & owner Dirty Dozen
│   └── functions/
│       ├── package.json           # Node 20, firebase-admin, firebase-functions v2, geofire-common, zod, @google/genai
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts           # Unified exports (single codebase: empire-backend)
│           ├── config.ts          # Env-driven region/DB/bucket + Secret Manager definitions
│           ├── auth.ts            # bootstrapWorker, bootstrapOwner, linkVerifiedPhone, requestAccountDeletion, RBAC guards
│           ├── domain.ts          # Shared validation (Zod), state machines, ID hashing, geohash fuzzing, matching
│           ├── batch.ts           # Chunked <=400 op batch helper
│           ├── workers.ts         # Discovery sync triggers, onboarding, certifications, signed URLs
│           ├── salons.ts          # createSalon, updateSalon, manageSalonMember, salon media helpers
│           ├── jobs.ts            # createJob (atomic 1-active-job replacement!), updateJobStatus, deleteJob, listMatchedJobs
│           ├── applications.ts    # applyToJob, withdrawApplication, reviewApplicationStatus, revealAuthorizedContact, logContactAction
│           ├── availability.ts    # Worker broadcasts + owner responses + expireStaleEntities scheduler
│           ├── discovery.ts       # listDiscoverableWorkers (replaces owner direct reads)
│           ├── notifications.ts   # Shared FCM + unreadCountByApp + history + auditLogs helpers
│           ├── ai.ts              # generateQuickHireBrief callable (replaces unauth Express route; standard Gemini model)
│           └── geo.ts             # reverseGeocode callable (cached + rate-limited proxy; replaces unauth Express route)
├── worker/                        # Style Expert SPA (UI + thin callable client only)
└── owner/                         # Salon Partner SPA (UI + thin callable client only; remove server.ts once callables live)
```

### 4.2 Evaluation of Existing 20 Worker Functions & 3 Owner Express Endpoints

| Existing Asset | Current Location | Verdict | Required Changes |
| --- | --- | --- | --- |
| `bootstrapUser` | `worker/functions/src/auth.ts` | **Modify** → split into `bootstrapWorker` + `bootstrapOwner` | Support Google Sign-In (`email_verified`) **and** Phone OTP (`phone_number`); preserve existing roles (`arrayUnion`); remove hard phone gate for Google users; create `ownerProfiles`/`ownerPrivateContacts`/`ownerSettings` in `bootstrapOwner`. |
| `requestAccountDeletion` | `worker/functions/src/auth.ts` | **Modify** | Paginate queries (remove hard 400/200/100 truncation); decrement `salons.activeJobsCount`; expire/close other workers' applications & grants on owned closed jobs; expire `availabilityResponses`; write `auditLogs`. |
| `syncWorkerDiscovery` | `worker/functions/src/workers.ts` | **Reuse** (minor extend) | Keep precision-6 fuzzing + masked name + loop guard; also project `verified` flag from server-only field. |
| `syncWorkerDiscoveryOnSettings` | `worker/functions/src/workers.ts` | **Reuse** | Move as-is into `backend/functions/src/workers.ts`. |
| `completeWorkerOnboarding` | `worker/functions/src/workers.ts` | **Reuse** | Validate steps 1–4 server-side; keep notification + history. |
| `upsertWorkerCertification` | `worker/functions/src/workers.ts` | **Reuse** | Keep bucket validation, max 6 certs, `verified: false`, orphan file cleanup. |
| `deleteWorkerCertification` | `worker/functions/src/workers.ts` | **Reuse** | Move as-is. |
| `getAuthorizedCertificateUrl` | `worker/functions/src/workers.ts` | **Modify** | Also allow authorized active salon members via `availability_response` grant (not just `application` grant), checking grant expiry + active status. |
| `markAllNotificationsRead` | `worker/functions/src/workers.ts` | **Modify** | Scope by `appId` (`style_expert` vs `salon_partner`) and update `unreadCountByApp[appId]`. Add `markNotificationRead` and `clearNotifications` callables so badge counts stay accurate. |
| `listMatchedJobs` | `worker/functions/src/jobs.ts` | **Reuse** (minor harden) | Use deterministic cursor pagination over ranked slice or bounded candidate cap; support `employmentType` (`temporary`/`permanent`) & `radiusKm` filters consistently. |
| `createJob` | `worker/functions/src/jobs.ts` | **Modify (CRITICAL)** | **Wrap in transaction** enforcing **1 active job per salon owner** via `ownerProfiles/{ownerId}.activeJobId` pointer lock: atomically cancel previous active/paused job (`status: 'cancelled'`, `cancellationReason: 'replaced_by_new_post'`, `replacedByJobId`), revoke/close stale apps & grants (or notify), create new job + `jobInternal` + `jobPrivateContacts` + 10 shards, update `activeJobId`, adjust `activeJobsCount`, write `auditLogs` + notify owner. |
| `applyToJob` | `worker/functions/src/applications.ts` | **Modify** | Fix bug where `contactUnlocked: true` is set even if `contactSnap` is missing. Trigger **owner notification + FCM (`appId: 'salon_partner'`)** when a worker applies! Resolve explicit-reveal vs auto-unlock policy (see Phase 5). |
| `withdrawApplication` | `worker/functions/src/applications.ts` | **Reuse** (minor extend) | Also notify salon owner (`appId: 'salon_partner'`). |
| `reviewApplicationStatus` | `worker/functions/src/applications.ts` | **Modify** | Write `auditLogs` on `accepted`/`rejected`/`closed`; ensure `status` mapping matches Owner UI (`viewed`, `shortlisted`, `accepted`, `rejected`, `closed`). |
| `revealAuthorizedContact` | `worker/functions/src/applications.ts` | **Modify** | Support both `sourceType: 'application'` and `sourceType: 'availability_response'`; double-check underlying application/response & job status on the **owner** branch too; write immutable `contactLogs` entry on first reveal if desired. |
| `logContactAction` | `worker/functions/src/applications.ts` | **Modify** | Support **both** workers and owners (`actorRole`); allow owner `outcome` (`connected`,`no_answer`,`scheduled`,`hired`) & private `notes`; increment `jobCounters` or job `callsCount` safely when applicable. |
| `saveAvailabilityBroadcast` | `worker/functions/src/availability.ts` | **Modify** | Assign unique `instanceId` on each publish, archive previous active broadcast to `availabilityBroadcastHistory/{prevInstanceId}`, reset `responsesCount: 0`, enforce area-only `address`. |
| `setAvailabilityBroadcastStatus` | `worker/functions/src/availability.ts` | **Modify** | Clear `availabilityWorkType`/`availabilityExpiresAt` on `workerDiscovery` when paused so stale filters never match paused workers. |
| `deleteAvailabilityBroadcast` | `worker/functions/src/availability.ts` | **Modify** | Archive broadcast + transition linked pending `availabilityResponses` to `'cancelled'` (no orphaned docs!). |
| `expireStaleEntities` | `worker/functions/src/availability.ts` | **Modify (CRITICAL)** | Paginate expired jobs (`while` loop, not single `limit(100)`); also clear `ownerProfiles.activeJobId` when expired; expire standalone `contactAuthorizations` past `expiresAt`; expire pending `availabilityResponses` past TTL; send 24h expiring-soon warning notifications (replaces Owner's browser-only sweeper!); write `auditLogs`. |
| `GET /api/health` | `owner/server.ts` | **Replace** | Standard Cloud Functions health/smoke check (no Express server needed). |
| `POST /api/ai/quick-hire-brief` | `owner/server.ts` | **Move → New Callable** `generateQuickHireBrief` | Require `requireAuthUid` + active `'owner'` role + per-user rate limit; switch model from `'gemini-helium'` to a supported public Gemini model via Secret Manager `GEMINI_API_KEY`; remove AI Studio `User-Agent` header. |
| `GET /api/location/reverse` | `owner/server.ts` | **Move → New Callable** `reverseGeocode` | Require `requireAuthUid` + rate limiting + geohash-rounded Firestore/in-memory cache (avoids Nominatim IP bans); consider Google Maps Geocoding API key in Secret Manager for production SLA. |

### 4.3 New Cloud Functions Required in `backend/`

1. **`createSalon` / `updateSalon` / `manageSalonMember`** — Owner onboarding, branch management, photo upload registration (transactional `photoCount`, Storage path ownership check), and manager/recruiter invites.
2. **`updateJobStatus` / `deleteJob`** — Owner pause/fill/cancel/deactivate/delete inside a transaction, clearing `ownerProfiles.activeJobId`, updating `activeJobsCount`, revoking active grants, transitioning pending applications, and writing `auditLogs` **atomically** (fixing Owner's out-of-transaction audit writes and orphaned `/applicants`).
3. **`listDiscoverableWorkers`** — Server-side geohash-bounded query over `workerDiscovery` (`discoverable == true`, optional `availabilityActive == true`) for Salon Partner feed (replaces direct client queries and prevents scraping).
4. **`sendAvailabilityResponse`** — Owner sends `call_request` / `shift_offer` / `message` against an active `availabilityBroadcasts/{workerId}` (matching `instanceId`), increments `responsesCount` transactionally, notifies worker (`appId: 'style_expert'`), writes `auditLogs`.
5. **`respondToAvailabilityResponse`** — Worker marks `viewed` / `accepted` / `declined`; on `accepted`, atomically creates `contactAuthorizations` (`sourceType: 'availability_response'`, `direction: 'mutual'`) and notifies owner (`appId: 'salon_partner'`).
6. **`saveWorkerBookmark` / `removeWorkerBookmark`** — Manages `savedWorkers` without plain-text phone duplication.
7. **`markNotificationRead` / `clearNotifications`** — Keeps `users/{uid}.unreadCountByApp[appId]` accurate under strict rules.
8. **`linkVerifiedPhone`** — Future Phone OTP linking callable checking `phoneRegistry/{hmac}` uniqueness for already-signed-in Google accounts.
9. **`generateQuickHireBrief` & `reverseGeocode`** — Authenticated, rate-limited replacements for `owner/server.ts`.
10. **`seedSkillsCatalog`** — Admin/CLI script (not a public callable) seeding `skillsCatalog/{skillSlug}`.

### 4.4 Backend Environment & Secrets

- Single Firebase CLI config (`backend/firebase.json` + `backend/.firebaserc` → `august-concord-5m2sj`).
- Runtime env vars (no secrets committed): `FUNCTIONS_REGION=asia-south1`, `FIRESTORE_DATABASE_ID`, `STORAGE_BUCKET`.
- Secret Manager secrets: `PHONE_HASH_PEPPER` (for Phone OTP hashing), `GEMINI_API_KEY` (for `generateQuickHireBrief`), optional `GEOCODING_API_KEY` (if upgrading from Nominatim).
- Client apps get **only** public web Firebase config + `VITE_FIREBASE_FUNCTIONS_REGION=asia-south1` + `VITE_FIREBASE_VAPID_KEY`. Remove `VITE_USE_CLOUD_FUNCTIONS` free-tier bypass once cutover is complete.
- Enable **App Check** (reCAPTCHA Enterprise/v3) on Firestore, Storage, and Cloud Functions prior to public launch.

---

## Phase 5 — Critical Business Rules Enforcement

| # | Critical Business Rule | Authoritative Backend Enforcement | Firestore Security Rules Backup |
| --- | --- | --- | --- |
| 1 | **One active job post per salon owner** | `createJob` runs inside `runTransaction` reading `ownerProfiles/{ownerId}.activeJobId` + querying any `jobs` where `ownerId == uid && status in ['active','paused']` before writing. Only one doc may remain `active`/`paused`. *(Decision needed: confirm per-owner across all branches vs per-branch if multi-branch launches later.)* | `jobs` client writes **denied** (`allow create, update, delete: if false`). `ownerProfiles.activeJobId` is **server-only**. |
| 2 | **Replacement atomically cancels previous active post** | Inside the same `createJob` transaction: previous active/paused job → `status: 'cancelled'`, `cancelledAt: now`, `cancellationReason: 'replaced_by_new_post'`, `replacedByJobId: newJobId`; decrements old salon's `activeJobsCount` if applicable; marks linked active grants revoked (`job_replaced`) and non-terminal apps `closed`; writes `auditLogs` (`action: 'replaced'` + `'created'`) and owner notification. | Guaranteed because all `jobs`, `applications`, `contactAuthorizations`, and `auditLogs` mutations are server-only. |
| 3 | **Workers discover eligible active jobs** | `listMatchedJobs` filters `status == 'active'`, `expiresAt > now`, geohash radius, optional `urgency`/`employmentType`, ranks with server-only `jobInternal`, excludes `jobPrivateContacts`. | `jobs` readable only by active users when `status == 'active'` (or owner/admin); `jobInternal` denied to all clients. |
| 4 | **Workers apply to jobs** | `applyToJob` transaction validates job is `active` & unexpired, enforces `canTransitionApplication` state machine, writes deterministic `app_<hash>` + `grant_<hash>`, increments shard counter, notifies owner (`salon_partner`). | `applications` & `contactAuthorizations` client writes **denied**. |
| 5 | **Owners review & update applications** | `reviewApplicationStatus` verifies `requireActiveSalonMember(app.salonId, uid)` + `canTransitionApplication(from, to, 'owner')`, revokes grant when moving to ineligible status (`rejected`/`closed`), logs `auditLogs`, notifies worker (`style_expert`). | `applications` client updates **denied**. |
| 6 | **Contact details accessible only via valid authorization** | `revealAuthorizedContact` checks active unexpired `contactAuthorizations` grant, caller identity (worker or active salon member), AND active underlying `application`/`availabilityResponse` status. Counterparty phone numbers **never** appear in `jobs`, `applications`, `workerDiscovery`, or `savedWorkers`. *(Policy decision needed: keep auto-unlock on `applyToJob` for workers as currently coded in Style Expert, OR enforce explicit click-to-reveal?)* | `workerPrivateContacts`, `ownerPrivateContacts`, `salonPrivateContacts`, `jobPrivateContacts` deny all counterparty client reads. |
| 7 | **Availability broadcasts & owner responses synchronize** | `saveAvailabilityBroadcast` creates a unique `instanceId` & syncs `workerProfiles` + `workerDiscovery` atomically. `sendAvailabilityResponse` validates active broadcast + matching `instanceId` and increments `responsesCount` transactionally. `respondToAvailabilityResponse` updates status and creates mutual `contactAuthorizations` on `accepted`. `deleteAvailabilityBroadcast` cancels linked pending responses. | `availabilityBroadcasts` and `availabilityResponses` client writes **denied**; reads strictly scoped to owning worker or active salon role/member. |
| 8 | **Expired jobs, applications & grants processed reliably** | `expireStaleEntities` runs `every 15 minutes` with **paginated loops** (no 100-doc stall), chunked `<= 400`-op batches, idempotent transactions: expires overdue `jobs`, clears `ownerProfiles.activeJobId`, decrements `activeJobsCount`, expires linked `applications` & `contactAuthorizations`, expires standalone overdue `contactAuthorizations`, expires overdue `availabilityBroadcasts` + clears `workerDiscovery` flags, expires overdue `availabilityResponses`, sends 24h expiry-warning notifications, writes `auditLogs`. | Lazy expiry checks inside `applyToJob`, `revealAuthorizedContact`, `logContactAction`, `setAvailabilityBroadcastStatus`, and `sendAvailabilityResponse` guarantee zero stale access between scheduler ticks. |

---

## Phase 6 — Dependency-Ordered Implementation Roadmap

> [!NOTE]
> Every task below is **deferred until explicit approval**. Tasks are ordered strictly by dependency.

### Step 0 — Live Firebase Discovery & Backup (Prerequisite, Read-Only)
- **Files affected:** None (CLI/Console export + documented baseline).
- **Collections affected:** All collections in both `ai-studio-styleexpert-...` and `ai-studio-449529cb-...`.
- **Backend functions affected:** None.
- **Security-rule changes:** None.
- **Migration requirements:** Confirm billing plan (Blaze), enabled Auth providers, Storage bucket, and exact document counts in both DBs; take Firestore Managed Export backups of both DBs before any write.
- **Risks:** Discovering unexpected production data in the Owner DB could adjust migration scope.
- **Tests required:** Verify backup integrity (export metadata + collection counts).
- **Rollback strategy:** Read-only step; no rollback needed.

### Step 1 — Scaffold Centralized `backend/` Package
- **Files affected:** Create `backend/firebase.json`, `backend/.firebaserc`, `backend/firestore.rules`, `backend/firestore.indexes.json`, `backend/storage.rules`, `backend/functions/*` (migrated from `worker/functions/`). Keep `worker/functions/` intact until Step 7 cutover.
- **Collections affected:** None yet.
- **Backend functions affected:** Move all 20 existing functions unchanged first as compile baseline; consolidate `domain.ts` + Zod schemas.
- **Security-rule changes:** Start from `worker/firestore.rules.blaze` as canonical baseline (no rules deployed yet).
- **Migration requirements:** None.
- **Risks:** OneDrive sync lock contention during `npm install` in `backend/functions/` (mitigate by pausing sync or placing build cache cleanly).
- **Tests required:** `npm run build` (`tsc`) passes cleanly; `eslint` passes on canonical `firestore.rules`; existing unit tests pass against `backend/functions/src/domain.ts`.
- **Rollback strategy:** Delete newly created `backend/` files; `worker/` and `owner/` remain untouched.

### Step 2 — Unified Identity, Roles & Dual-App Auth Backend
- **Files affected:** `backend/functions/src/auth.ts`, `backend/functions/src/config.ts`, `backend/firestore.rules`.
- **Collections affected:** `users/{uid}`, `phoneRegistry/{phoneHash}`, `ownerProfiles/{ownerId}`, `ownerPrivateContacts/{ownerId}`, `ownerSettings/{ownerId}`, `workerProfiles/{workerId}`, `workerPrivateContacts/{workerId}`, `workerSettings/{workerId}`.
- **Backend functions affected:** Replace `bootstrapUser` with `bootstrapWorker` + `bootstrapOwner`; add `linkVerifiedPhone`; fix pagination & cascade cleanup in `requestAccountDeletion`.
- **Security-rule changes:** Replace `email_verified`-only check with active-user + dual-provider check; lock `roles`, `status`, `activeJobId`, `verifiedBusiness`, `certifications[].verified` server-only; add `ownerProfiles`/`ownerPrivateContacts`/`ownerSettings` rules.
- **Migration requirements:** Backfill `users/{uid}` docs for any live Owner-DB-only users (`roles: ['owner']`) without overwriting existing worker roles.
- **Risks:** Breaking existing free-tier Google users if `bootstrapWorker` rejects missing phone numbers (mitigated by accepting verified Google email).
- **Tests required:** Emulator tests: Google-only worker bootstrap, Google-only owner bootstrap, same UID holding both `['worker','owner']`, unauthorized role escalation rejected (`PERMISSION_DENIED`), duplicate phone linking rejected, deletion cascade > 400 docs.
- **Rollback strategy:** Keep old `worker/` rules/config untouched until client cutover; revert deployed functions to previous version.

### Step 3 — Salons, Jobs (Atomic Single-Active-Post) & Owner Backend APIs
- **Files affected:** `backend/functions/src/salons.ts`, `backend/functions/src/jobs.ts`, `backend/functions/src/ai.ts`, `backend/functions/src/geo.ts`, `backend/storage.rules`, `backend/firestore.indexes.json`.
- **Collections affected:** `salons`, `salonMembers`, `salonPrivateContacts`, `salons/{salonId}/media`, `jobs`, `jobInternal`, `jobCounters`, `ownerProfiles` (`activeJobId`), `auditLogs`, `skillsCatalog`.
- **Backend functions affected:** Modify `createJob` (atomic single-active-post replacement + `auditLogs`); add `createSalon`, `updateSalon`, `manageSalonMember`, `updateJobStatus`, `deleteJob`, `generateQuickHireBrief`, `reverseGeocode`, and `seedSkillsCatalog` script.
- **Security-rule changes:** Add `salons/{salonId}/media` rules (allowing active salon `owner` + `manager`); lock `jobs`, `jobInternal`, `salonMembers`, `auditLogs` server-only; add composite indexes for `jobs(ownerId, status)`, `auditLogs`, `availabilityResponses`.
- **Migration requirements:** Transform any live Owner DB `salons/{ownerId}` → `salons/{salonId}` (with base64 photos → Cloud Storage), `quickHirePosts` → `jobs` + `jobInternal` + `jobPrivateContacts`, and link `salonMembers`.
- **Risks:** Atomic replacement cancelling a job that has active accepted workers (decide whether to keep accepted grants alive for agreed shifts or explicitly notify & revoke).
- **Tests required:** Concurrent double-submit `createJob` test (must end with exactly 1 active job); replacement cancels previous post atomically and writes `auditLogs`; worker cannot read `jobInternal` or `jobPrivateContacts`; AI brief returns schema-valid output with non-alias Gemini model; unauthenticated AI/geocode calls rejected.
- **Rollback strategy:** Exported backup restore + feature flag keeping clients off new callables until verified.

### Step 4 — Applications, Availability Sync, Grants, Discovery & Scheduler
- **Files affected:** `backend/functions/src/applications.ts`, `backend/functions/src/availability.ts`, `backend/functions/src/discovery.ts`, `backend/functions/src/notifications.ts`, `backend/functions/src/workers.ts`, `backend/firestore.rules`, `backend/firestore.indexes.json`.
- **Collections affected:** `applications`, `contactAuthorizations`, `availabilityBroadcasts`, `availabilityBroadcastHistory`, `availabilityResponses`, `workerDiscovery`, `savedWorkers`, `contactLogs`, `users/{uid}/notifications`.
- **Backend functions affected:** Modify `applyToJob`, `withdrawApplication`, `reviewApplicationStatus`, `revealAuthorizedContact`, `logContactAction`, `saveAvailabilityBroadcast`, `setAvailabilityBroadcastStatus`, `deleteAvailabilityBroadcast`, `getAuthorizedCertificateUrl`, `expireStaleEntities`, `markAllNotificationsRead`; add `listDiscoverableWorkers`, `sendAvailabilityResponse`, `respondToAvailabilityResponse`, `saveWorkerBookmark`, `removeWorkerBookmark`, `markNotificationRead`, `clearNotifications`.
- **Security-rule changes:** Deny direct client writes on `applications`, `contactAuthorizations`, `availabilityBroadcasts`, `availabilityResponses`, `workerDiscovery`, `contactLogs`, `notifications`, `history`; add `savedWorkers` owner-scoped rules (no phone field).
- **Migration requirements:** Remap any legacy `app_${uid}_${jobId}` / `grant_${uid}_${jobId}` → SHA-256 `makeCompositeId`; transform live `workerAvailabilityPosts`/`responses` → canonical collections; strip plain-text phone from `savedWorkers`.
- **Risks:** Changing IDs invalidates in-flight bookmarks/deep links unless deterministic migration map runs while writes are paused.
- **Tests required:** Full cross-app E2E emulator suite: owner creates job → worker discovers & applies → owner reviews → mutual contact reveal → worker withdraws → grant revoked immediately (`PERMISSION_DENIED`); worker broadcasts → owner responds → worker accepts → mutual grant issued; worker deletes broadcast → pending responses cancelled; `expireStaleEntities` processes >100 expired jobs, standalone expired grants, and broadcasts idempotently.
- **Rollback strategy:** Re-run against emulator/staging DB first; preserve read-only snapshot of pre-migration DB.

### Step 5 — Deploy & Smoke-Test `backend/` (Staging/Canonical DB)
- **Files affected:** Secret Manager (`PHONE_HASH_PEPPER`, `GEMINI_API_KEY`), Firebase Console (Auth, App Check, VAPID), `backend/` deploy.
- **Collections affected:** Seed `skillsCatalog`.
- **Backend functions affected:** Deploy entire `empire-backend` codebase to `asia-south1`.
- **Security-rule changes:** Deploy `backend/firestore.rules`, `backend/firestore.indexes.json`, `backend/storage.rules` (only after data migration/compatibility is confirmed).
- **Migration requirements:** Execute dry-run then verified cutover script for any live records (with write freeze window).
- **Risks:** Cold starts, missing indexes during initial rollout, App Check misconfiguration blocking legitimate clients.
- **Tests required:** Smoke test every callable with Auth tokens; run updated `firestore.rules.test.ts` covering both worker and owner "Dirty Dozen" matrices; confirm TTL overrides active.
- **Rollback strategy:** Firebase Console instant rules/functions rollback + restore DB from Step 0 export.

### Step 6 — Integrate Style Expert (`worker/`) Client
- **Files affected:** [worker/src/services/api.ts](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/src/services/api.ts), [worker/src/context/AuthContext.tsx](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/src/context/AuthContext.tsx), [worker/src/types/index.ts](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/src/types/index.ts), [worker/src/pages/OwnerProfilePage.tsx](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/src/pages/OwnerProfilePage.tsx), [worker/src/pages/JobDetailsPage.tsx](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/src/pages/JobDetailsPage.tsx), [worker/public/firebase-messaging-sw.js](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/worker/public/firebase-messaging-sw.js), `worker/src/utils/demoPreview.ts` (guard behind env flag).
- **Collections affected:** Switches reads/listeners to canonical `availabilityResponses` (replacing subcollection listener) and `unreadCountByApp.style_expert`.
- **Backend functions affected:** Calls `bootstrapWorker`, `listMatchedJobs`, `applyToJob`, `revealAuthorizedContact`, `respondToAvailabilityResponse`, `getAuthorizedCertificateUrl`, `markNotificationRead`, `clearNotifications`.
- **Security-rule changes:** None (uses Step 5 canonical rules).
- **Migration requirements:** Flip client to strict backend mode; remove `isFreeTierDirectMode()` fallback writes.
- **Risks:** Broken route links (`/worker/jobs/` typo, missing `?salonId=` on `OwnerProfilePage`), WhatsApp type mismatch, FCM compat v11 vs v13 mismatch.
- **Tests required:** Existing Vitest suites (`npm test` script added) + full manual/E2E flow for Google login, onboarding, certs (signed URL preview), apply + contact reveal, availability broadcast + accepting offer, notifications badge.
- **Rollback strategy:** Deploy previous `worker/` SPA bundle / env flag.

### Step 7 — Integrate Salon Partner (`owner/`) Client & Retire Legacy Artifacts
- **Files affected:** [owner/firebase-applet-config.json](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/firebase-applet-config.json), [owner/src/lib/firebase.ts](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/src/lib/firebase.ts), [owner/src/contexts/AuthContext.tsx](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/src/contexts/AuthContext.tsx), [owner/src/services/ownerService.ts](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/src/services/ownerService.ts), [owner/src/services/availabilityPostService.ts](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/src/services/availabilityPostService.ts), [owner/src/services/aiService.ts](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/src/services/aiService.ts), [owner/src/services/locationService.ts](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/src/services/locationService.ts), [owner/src/hooks/useOwnerWorkspace.ts](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/src/hooks/useOwnerWorkspace.ts), [owner/src/components/RevealContactButton.tsx](file:///c:/Users/Sarjana%20Ajay%20Kumar/OneDrive/Desktop/EMPIRE/owner/src/components/RevealContactButton.tsx), `owner/src/App.tsx` (remove client-side expiry sweeper).
- **Collections affected:** Repoints Owner DB → canonical DB; consumes `ownerProfiles`, `salons/{salonId}`, `jobs`, `applications`, `workerDiscovery`, `availabilityBroadcasts`, `availabilityResponses`, `savedWorkers`, `contactLogs`, `auditLogs`, `users/{uid}/notifications`.
- **Backend functions affected:** Calls `bootstrapOwner`, `createSalon`, `updateSalon`, `createJob`, `updateJobStatus`, `deleteJob`, `reviewApplicationStatus`, `listDiscoverableWorkers`, `sendAvailabilityResponse`, `revealAuthorizedContact` (replaces fake reveal theater!), `logContactAction`, `saveWorkerBookmark`, `generateQuickHireBrief`, `reverseGeocode`.
- **Security-rule changes:** None.
- **Migration requirements:** Retire duplicate `worker/functions/`, `worker/firebase.json`, `worker/firestore.rules*`, `owner/DRAFT_firestore.rules`, `owner/firestore.rules`, `owner/server.ts` **only after** soak period passes; archive legacy Owner DB read-only.
- **Risks:** UI assuming synchronous phone availability before reveal click (update `RevealContactButton` to await `revealAuthorizedContact`); photo uploads moving from base64 → Firebase Storage.
- **Tests required:** Full owner E2E: Google login → onboarding → salon photo upload → post job → replace active job (old cancelled) → browse workers → send shift offer → reveal authorized applicant phone → hire/reject → log call → AI brief & reverse geocode.
- **Rollback strategy:** Keep previous `owner/` build + read-only archive of old Owner DB for 30 days.

---

## Key Decisions Required Before Implementation

1. **Single-active-job scope:** Confirm whether the limit is **1 active job per owner account** (across all branches via `ownerProfiles.activeJobId`) or **1 active job per salon branch** (`salons/{salonId}.activeJobId`).
2. **Contact reveal UX on `applyToJob`:** Confirm whether workers should keep **auto-unlock on apply** (as currently built in `worker/`), or require a separate explicit click calling `revealAuthorizedContact` (as written in `worker/security_spec.md`).
3. **Job replacement side effect on accepted workers:** When an owner publishes a replacement job that atomically cancels the previous active job, should **already-accepted** workers keep their contact grant until shift end, or be immediately revoked?
4. **Live database check:** Approve running read-only Firebase checks (outside sandbox / with CLI auth) to verify live document counts, billing plan, and deployed state of **both** Firestore databases before finalizing the migration script.
5. **Reverse geocoding provider:** Keep cached/rate-limited Nominatim behind a callable (free, lower SLA) or switch to Google Maps Geocoding API (Blaze key in Secret Manager).
6. **AI model for `generateQuickHireBrief`:** Confirm the target public Gemini model (since `'gemini-helium'` is an AI Studio alias) and whether to wire the AI brief button into Owner UI now or defer it.
