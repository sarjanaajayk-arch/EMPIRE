# EMPIRE CORE DATABASE — Design Document

> [!IMPORTANT]
> **Read-only design proposal.** No Firebase database was created, no source files/configs/rules/indexes were modified, no data was migrated/deleted/overwritten, and nothing was deployed. Both existing live Firestore databases are assumed to potentially contain valuable data until a read-only live audit and backup prove otherwise.

---

## 1. Design Principles & Database Identity

| Setting | Proposed Canonical Value | Notes |
| --- | --- | --- |
| Logical Name | **EMPIRE CORE DATABASE** | Freshly provisioned named Firestore database inside project `august-concord-5m2sj` |
| Suggested Firestore Database ID | `empire-core` *(pending approval)* | Clean, environment-neutral named DB (avoids AI Studio app-UUID coupling). Legacy DBs (`ai-studio-styleexpert-144e2380-0f1d-48f9-984c-dc185403d22b` and `ai-studio-449529cb-db66-4286-896b-514aac20d9fc`) remain untouched as read-only migration sources until rollback closes. |
| Edition / Mode | Firestore Native Mode | Matches existing SDKs, transactions, geohash queries, TTL, and security rules. |
| Region | `asia-south1` (Mumbai) | Matches existing Cloud Functions region and Indian salon market (`Asia/Kolkata` shift windows). |
| Separate Apps | **Style Expert** (`worker/`) & **Salon Partner** (`owner/`) | Independent SPAs sharing one identity pool, one canonical DB, one Storage bucket, and one `backend/functions` codebase. **No role-switching UI.** |
| Time Representation | Firestore `Timestamp` (`serverTimestamp()`) | Never ISO strings inside Firestore documents; ISO strings only in JSON responses from callables. Calendar shift dates use `YYYY-MM-DD` strings; shift clock times store `HH:MM` + `*Minutes24` (`0..1439`). |
| Composite Document IDs | SHA-256 hex (`makeCompositeId(prefix, ...parts)`) | Collision-safe deterministic IDs preventing duplicate applications, grants, memberships, bookmarks, and tokens. |
| Write Authority | **Server-first (Cloud Functions v2)** | All state transitions, role writes, locks, counters, PII exchanges, audit records, and cross-collection projections run exclusively inside trusted backend code. |

---

## 2. Proposed Collection Architecture

### 2.1 High-Level Entity Relationship Diagram

```mermaid
erDiagram
  USERS ||--o| WORKER_PROFILES : "1:1 (if role=worker)"
  USERS ||--o| WORKER_PRIVATE_CONTACTS : "1:1 PII"
  USERS ||--o| WORKER_SETTINGS : "1:1 prefs"
  USERS ||--o| WORKER_DISCOVERY : "1:1 server projection"
  USERS ||--o| OWNER_PROFILES : "1:1 (if role=owner)"
  USERS ||--o| OWNER_PRIVATE_CONTACTS : "1:1 PII"
  USERS ||--o| OWNER_SETTINGS : "1:1 prefs"
  USERS ||--o{ DEVICE_TOKENS : "subcollection"
  USERS ||--o{ NOTIFICATIONS : "subcollection"
  USERS ||--o{ USER_HISTORY : "subcollection"

  OWNER_PROFILES ||--o{ SALONS : "owns (1..N)"
  SALONS ||--o| SALON_PRIVATE_CONTACTS : "1:1 PII"
  SALONS ||--o{ SALON_MEDIA : "subcollection (0..5)"
  SALONS ||--o{ SALON_MEMBERS : "RBAC (owner/manager/recruiter)"
  USERS ||--o{ SALON_MEMBERS : "member of"

  OWNER_PROFILES ||--o| JOBS : "activeJobId (max 1 active/paused)"
  SALONS ||--o{ JOBS : "posts"
  JOBS ||--o| JOB_INTERNAL : "1:1 server-only weights"
  JOBS ||--o| JOB_PRIVATE_CONTACTS : "1:1 PII"
  JOBS ||--o{ JOB_COUNTERS : "10 shards"
  JOBS ||--o{ APPLICATIONS : "receives"

  WORKER_PROFILES ||--o{ APPLICATIONS : "submits"
  APPLICATIONS ||--o| CONTACT_AUTHORIZATIONS : "sourceType=application"
  WORKER_PROFILES ||--o| AVAILABILITY_BROADCASTS : "max 1 live"
  AVAILABILITY_BROADCASTS ||--o{ AVAILABILITY_BROADCAST_HISTORY : "archived instances"
  AVAILABILITY_BROADCASTS ||--o{ AVAILABILITY_RESPONSES : "receives (by instanceId)"
  SALONS ||--o{ AVAILABILITY_RESPONSES : "sends"
  AVAILABILITY_RESPONSES ||--o| CONTACT_AUTHORIZATIONS : "sourceType=availability_response"

  CONTACT_AUTHORIZATIONS ||--o{ CONTACT_LOGS : "authorizes"
  WORKER_PROFILES ||--o{ SAVED_JOBS : "bookmarks"
  WORKER_PROFILES ||--o{ SAVED_SALONS : "bookmarks"
  OWNER_PROFILES ||--o{ SAVED_WORKERS : "bookmarks (no PII)"
```

### 2.2 Complete Collection Catalog (28 Logical Collections / Subcollections)

| # | Collection Path | Doc ID Strategy | Privacy Tier | Direct Client Read | Direct Client Write | Primary Purpose |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `users/{uid}` | Firebase Auth UID | Private (self/admin) | Self, Admin | **Deny** *(only safe prefs via callable or narrow rule)* | Shared identity, `roles[]`, account status, unread counters |
| 2 | `users/{uid}/deviceTokens/{tokenId}` | `makeCompositeId('tok', fcmToken)` | Private (self) | Self | Self (create/update/delete, active user) | FCM push registration segmented by `appId` |
| 3 | `users/{uid}/notifications/{notificationId}` | Auto ID (or deterministic `expwarn_*`, `match_*`) | Private (self) | Self (filter `appId`) | **Deny** *(server creates/marks read to keep counters exact)* | Cross-app notification inbox (90d TTL) |
| 4 | `users/{uid}/history/{historyId}` | Auto ID | Private (self) | Self | **Deny** (server only) | Immutable user activity timeline (365d TTL) |
| 5 | `phoneRegistry/{phoneHash}` | HMAC-SHA256(E.164, pepper) | Secret (server only) | **Deny** | **Deny** (server only) | Prevents duplicate verified phone bindings across UIDs |
| 6 | `workerProfiles/{workerId}` | Auth UID | Private (self/admin) | Self, Admin | Self (restricted draft fields; server locks verified/onboarding/availability/certs) | Full worker profile, exact coords, work zones, certifications |
| 7 | `workerPrivateContacts/{workerId}` | Auth UID | **PII (Restricted)** | Self, Admin | **Deny** *(callable updates whatsapp/sms)* | Private worker phone, WhatsApp, SMS numbers |
| 8 | `workerSettings/{workerId}` | Auth UID | Private (self) | Self | Self (validated boolean/enum keys) | Privacy, alerts, chimes, explicit `shareAnalytics: false` default |
| 9 | `workerDiscovery/{workerId}` | Auth UID | **Fuzzed Discovery** | Active Salon Role (`discoverable==true`), Self, Admin | **Deny** (trigger/server only) | Masked card, precision-6 geohash, normalized skills, availability mirror |
| 10 | `ownerProfiles/{ownerId}` | Auth UID | Private (self/admin) | Self, Admin | Self (name only; server locks `activeJobId`, `onboardingComplete`, `avatarUrl`, `primarySalonId`) | Owner persona + **`activeJobId` single-active-job lock** |
| 11 | `ownerPrivateContacts/{ownerId}` | Auth UID | **PII (Restricted)** | Self, Admin | **Deny** *(callable updates)* | Private owner email, E.164 phone, WhatsApp, SMS |
| 12 | `ownerSettings/{ownerId}` | Auth UID | Private (self) | Self | Self (validated defaults) | Default Quick Hire radius, shift hours, skills, archive prefs |
| 13 | `salons/{salonId}` | `makeCompositeId('salon', ownerId, slugOrIdx)` (or auto ID for extra branches) | Semi-Public (active users) | Active users (`status=='active'`), Owner, Member, Admin | **Deny** (server callables only) | Branch profile, coords, hours, services, `activeJobsCount`, `photoCount` |
| 14 | `salons/{salonId}/media/{mediaId}` | Auto ID | Semi-Public (active users) | Active users | **Deny** (server callable registers Storage uploads) | Up to 5 ordered salon photos referencing Cloud Storage paths |
| 15 | `salonPrivateContacts/{salonId}` | `salonId` | **PII (Restricted)** | Branch Owner, Admin | **Deny** *(callable updates)* | Branch-level private phone/WhatsApp/SMS |
| 16 | `salonMembers/{memberId}` | `makeCompositeId('mem', salonId, uid)` | Internal RBAC | Member, Branch Owner, Admin | **Deny** (server only) | Multi-branch team roles (`owner`, `manager`, `recruiter`) |
| 17 | `jobs/{jobId}` | Auto ID | Semi-Public (active users) | Active users (`status=='active'`), Owner, Member, Admin | **Deny** (server only) | Unified Quick Hire & permanent/temporary job postings |
| 18 | `jobInternal/{jobId}` | `jobId` | Secret (server only) | **Deny** | **Deny** (server only) | Internal matching weights (`internalHourlyPayFactor`) |
| 19 | `jobPrivateContacts/{jobId}` | `jobId` | **PII (Restricted)** | Branch Owner, Admin (**no worker direct read**) | **Deny** (server only) | Job contact phone/WhatsApp/SMS; revealed only via server grant check |
| 20 | `jobCounters/{jobId}/shards/{shardId}` | `shard_0` .. `shard_9` | Semi-Public (active users) | Active users | **Deny** (server only) | Distributed counters (`applicationsCount`, `callsCount`) |
| 21 | `applications/{applicationId}` | `makeCompositeId('app', workerId, jobId)` | Bilateral Private | Owning Worker, Job Owner/Active Member, Admin | **Deny** (server only) | Unified application lifecycle state machine |
| 22 | `availabilityBroadcasts/{workerId}` | Auth UID | **Fuzzed Discovery** | Self, Active Salon Role (`status=='active'`), Admin | **Deny** (server only) | Single live availability card per worker (24h TTL, `instanceId`) |
| 23 | `availabilityBroadcastHistory/{instanceId}` | UUID / auto `instanceId` | Private / Audit | Owning Worker, Admin | **Deny** (server only) | Archived/expired/cancelled broadcast instances |
| 24 | `availabilityResponses/{responseId}` | `makeCompositeId('avresp', workerId, instanceId, salonId)` | Bilateral Private | Owning Worker, Responding Salon Owner/Member, Admin | **Deny** (server only) | Salon call requests, shift offers, and messages (promoted from subcollection) |
| 25 | `contactAuthorizations/{grantId}` | `makeCompositeId('grant', sourceType, sourceId)` | Bilateral Security | Owning Worker, Salon Owner/Active Member, Admin | **Deny** (server only) | Single source of truth for mutual contact & certificate access |
| 26 | `savedJobs/{id}`, `savedSalons/{id}`, `savedWorkers/{id}` | SHA-256 `makeCompositeId(...)` | Private (owner of bookmark) | Bookmark owner only | Bookmark owner (validated refs; **no PII fields**) | Worker job/salon bookmarks; Owner worker bookmarks |
| 27 | `contactLogs/{logId}` | Auto ID | Private / Audit | `actorUid`, Admin | **Deny** (server only) | Immutable call/SMS/WhatsApp log linked to `grantId` (180d TTL) |
| 28 | `auditLogs/{auditId}` | Auto ID | Compliance Audit | Admin (or Owner reading own `entityOwnerId` via callable) | **Deny** (server only) | Immutable record of job create/replace/cancel/expire, hires, roles, deletion |
| 29 | `skillsCatalog/{skillSlug}` | Normalized slug | Reference Public | Active users (`active==true`) | **Deny** (admin seed script) | Canonical skill taxonomy shared across both apps & AI brief generator |
| 30 | `migrationManifest/{batchId}` | Batch ID | Ops Only | Admin | **Deny** (admin script) | Temporary idempotency ledger mapping legacy IDs → canonical IDs during cutover |

*(30 total entries counting the three bookmark collections separately and the temporary migration ledger.)*

---

## 3. Detailed Field Definitions & Ownership

### 3.1 Unified Identity & Multi-Role (`users/{uid}`)
- `uid: string` — Firebase Auth UID (immutable)
- `roles: ('worker' | 'owner' | 'manager' | 'admin')[]` — server-only; appended via `arrayUnion` during legitimate app onboarding (`worker` or `owner`), never removed/elevated by clients
- `enrolledApps: ('style_expert' | 'salon_partner')[]` — which apps the user has activated
- `email: string | null`, `emailVerified: boolean` — mirrored from Auth token on server login
- `phoneE164Hash: string | null`, `phoneVerified: boolean` — populated when Phone OTP is linked
- `authProviders: ('google.com' | 'phone')[]` — server-derived
- `status: 'active' | 'suspended' | 'deletion_pending' | 'deleted'` — server-only
- `unreadCountByApp: { style_expert: number; salon_partner: number }` — server-maintained per-app badge count
- `createdAt`, `updatedAt`, `lastLoginAt: Timestamp`

**`users/{uid}/deviceTokens/{tokenId}`**: `token`, `platform` (`web|android|ios`), `appId` (`style_expert|salon_partner`), `enabled`, `lastSeenAt`.
**`users/{uid}/notifications/{notificationId}`**: `notificationId`, `appId`, `type` (`application|match|availability|job_expiry|system`), `title` (<=160), `message` (<=500), `read`, `relatedEntityType?`, `relatedEntityId?`, `relatedRoute?`, `createdAt`, `expiresAt` (+90d TTL).
**`users/{uid}/history/{historyId}`**: `historyId`, `appId`, `type`, `title`, `subtitle`, `area?`, `statusLabel`, `relatedEntityId?`, `timestamp`, `expiresAt` (+365d TTL).

### 3.2 Worker Domain (`workerProfiles`, `workerPrivateContacts`, `workerSettings`, `workerDiscovery`)
- **`workerProfiles/{workerId}`** (retains every existing Style Expert field):
  - `workerId`, `fullName` (2–80), `age: number | null` (18–70), `experienceYears` (0–50), `currentArea`, `photoUrl` (Storage HTTPS only — no base64), `photoStoragePath`
  - `skills: string[]` (<=50), `skillsNormalized: string[]` (server-synced)
  - `preferredJobTypes: ('temporary' | 'permanent')[]`, `openToUrgent: boolean`
  - `preferredHours: { openHour, openMinute, openPeriod, closeHour, closeMinute, closePeriod, startMinutes24, endMinutes24 }`
  - `certifications: { id, title, issuer, year?, imageUrl, storagePath, verified: false, uploadedAt }[]` (max 6; server-only writes)
  - `primaryLocation: { lat, lng }`, `primaryGeohash` (precision 9, server-synced), `primaryAddress`, `radiusKm` (1–20), `workZones: WorkZone[]`, `preferredAreas: string[]`
  - `availabilityActive: boolean` (server-only), `onboardingCompleted: boolean` (server-only), `onboardingStep: 1|2|3|4`, `completedSteps: number[]`, `profileSchemaVersion: 2`, `createdAt`, `updatedAt`
- **`workerPrivateContacts/{workerId}`**: `workerId`, `phoneNumber` (E.164 or `''` prior to Phone OTP), `whatsappNumber`, `smsNumber`, `updatedAt`.
- **`workerSettings/{workerId}`**: `jobAlerts`, `notificationSounds`, `selectedChime` (`match_alert|deal_chord|soft_ping`), `showOnlineStatus`, `shareAnalytics` (default `false`), `locationAccess`, `pushNotifications`, `smartMatchEngine`, `updatedAt`.
- **`workerDiscovery/{workerId}`** (projected by Cloud Functions triggers; **no PII**):
  - `workerId`, `displayName` (masked `First L.`), `photoUrl`, `experienceYears`, `skills[]`, `skillsNormalized[]`, `certificationCount`, `verified: boolean` (server-only, derived from trusted verification), `preferredJobTypes[]`, `openToUrgent`, `preferredStartMinutes24`, `preferredEndMinutes24`, `area` (locality label only), `preferredAreasNormalized[]`, `approxLocation: { lat, lng }` (precision-6 cell center), `geohash` (precision 6), `cellPrecision: 6`, `radiusKm`, `availabilityActive`, `availabilityWorkType?`, `availabilityExpiresAt?`, `discoverable: boolean`, `updatedAt`.
  - *(Note: `owner/` UI fields `verified`, `currentWorkingArea`, `preferredHoursStart/End`, `workingRadiusKm`, `certificateCount` all map cleanly onto these canonical fields! `age` and raw `certificates[]` are intentionally omitted from discovery — see Section 5.)*

### 3.3 Owner & Salon Domain (`ownerProfiles`, `ownerPrivateContacts`, `ownerSettings`, `salons`, `salonPrivateContacts`, `salonMembers`, `salons/{salonId}/media`)
- **`ownerProfiles/{ownerId}`**: `ownerId`, `fullName` (1–80), `avatarUrl` (Storage HTTPS), `avatarStoragePath`, `onboardingComplete: boolean` (server-only), `primarySalonId: string | null`, **`activeJobId: string | null`** (server-only single-active-job lock!), `createdAt`, `updatedAt`.
- **`ownerPrivateContacts/{ownerId}`**: `ownerId`, `email`, `phoneNumber` (E.164 or `''`), `whatsappNumber`, `smsNumber`, `updatedAt`.
- **`ownerSettings/{ownerId}`**: `ownerId`, `defaultRadiusKm` (1–20, UI may default 5), `defaultShiftStart` (`HH:MM`), `defaultShiftEnd` (`HH:MM`), `defaultSkills[]` (<=15), `autoArchiveReplaced: boolean`, `updatedAt`.
- **`salons/{salonId}`**: `salonId`, `ownerId`, `salonName` (1–100), `branchLabel?`, `about?`, `imageUrl`, `area`, `areaNormalized`, `address`, `location: { lat, lng }`, `geohash` (p9), `locationMode` (`auto|manual`), `openHour/Minute/Period`, `closeHour/Minute/Period`, `openMinutes24`, `closeMinutes24`, `services: string[]` (<=30), `photoCount` (0–5, transactional), `verifiedBusiness: boolean` (server-only), `status` (`active|paused|closed`), `activeJobsCount` (server-only), `createdAt`, `updatedAt`.
- **`salons/{salonId}/media/{mediaId}`**: `mediaId`, `salonId`, `ownerId`, `label` (<=60), `imageUrl` (Storage HTTPS), `storagePath`, `orderIndex` (0–4), `createdAt`.
- **`salonPrivateContacts/{salonId}`**: `salonId`, `ownerId`, `ownerName`, `phoneNumber`, `whatsappNumber`, `smsNumber`, `updatedAt`.
- **`salonMembers/{mem_<hash>}`**: `memberId`, `salonId`, `uid`, `memberRole` (`owner|manager|recruiter`), `status` (`active|revoked`), `invitedBy`, `createdAt`, `updatedAt`.

### 3.4 Jobs Domain (`jobs`, `jobInternal`, `jobPrivateContacts`, `jobCounters`)
- **`jobs/{jobId}`** (unifies Worker `jobs` + Owner `quickHirePosts`):
  - Identity: `jobId`, `salonId`, `ownerId`, `salonName`, `salonImageUrl`, `verifiedBusiness`
  - Role & type: `roleTitle` (2–160), `description` (<=2000), `aiSummary?` (<=600), `urgency` (`normal|emergency`), `urgencyRank` (`1|2`), `employmentType` (`temporary|permanent`), `positionsNeeded` (1–10)
  - Requirements: `requiredSkills[]` (1–30), `requiredSkillsNormalized[]`, `minExperienceYears` (0–40), `maxExperienceYears: number | null`, `minAge: number | null`, `maxAge: number | null`
  - Schedule & location: `startDate?` (`YYYY-MM-DD`), `endDate?` (`YYYY-MM-DD`), `shiftStartTime`, `shiftEndTime`, `shiftStartMinutes24`, `shiftEndMinutes24`, `radiusKm` (1–20), `location: { lat, lng }`, `geohash` (p9), `area`, `areaNormalized`, `address`
  - Lifecycle: `status` (`active|paused|filled|deactivated|cancelled|expired|closed`), `cancelledAt?`, `cancellationReason?` (`replaced_by_new_post|owner_cancelled|expired|account_deletion`), `replacedByJobId?`, `postedAt`, `expiresAt`, `updatedAt`.
- **`jobInternal/{jobId}`**: `jobId`, `internalHourlyPayFactor`, `matchingVersion`, `updatedAt` (strictly server-only).
- **`jobPrivateContacts/{jobId}`**: `jobId`, `salonId`, `ownerId`, `ownerName`, `phoneNumber`, `whatsappNumber`, `smsNumber`, `updatedAt` (strictly server-mediated).
- **`jobCounters/{jobId}/shards/shard_0..9`**: `applicationsCount`, `callsCount`, `updatedAt`.

### 3.5 Applications & Availability Domain
- **`applications/{app_<hash>}`**: `applicationId` (`makeCompositeId('app', workerId, jobId)`), `jobId`, `workerId`, `salonId`, `ownerId`, `salonName`, `roleTitle`, `area`, `urgency`, `employmentType`, `status` (`applied|viewed|shortlisted|accepted|rejected|withdrawn|expired|closed`), `attemptCount`, `contactUnlocked`, `contactGrantId`, `statusChangedBy` (`worker|owner|system`), `appliedAt`, `updatedAt`.
- **`availabilityBroadcasts/{workerId}`** (1 live doc per worker): `broadcastId` (`== workerId`), `instanceId` (unique per publish), `workerId`, `status` (`active|paused|cancelled|expired`), `workType` (`urgent|standard|any`), `selectedSkills[]`, `skillsNormalized[]`, `shiftWindow` (`startDate`, `endDate?`, `startTime`, `endTime`, `*Minutes24`, `durationLabel`), `approxLocation` (p6 cell center), `geohash` (p6), `address` (area-only), `preferredAreas[]` (>=3), `preferredAreasNormalized[]`, `radiusKm` (1–20), `notes` (<=400), `matchedSalonCount`, `responsesCount`, `startedAt`, `expiresAt` (+24h or shift end), `updatedAt`.
- **`availabilityBroadcastHistory/{instanceId}`**: Snapshot copy of superseded/expired/deleted broadcast + `archivedReason` (`replaced|expired|deleted|account_deletion`), `archivedAt`.
- **`availabilityResponses/{avresp_<hash>}`**: `responseId` (`makeCompositeId('avresp', workerId, instanceId, salonId)`), `workerId`, `broadcastInstanceId`, `salonId`, `ownerId`, `salonName`, `salonImageUrl?`, `area`, `jobId?`, `roleTitle?`, `postType`, `responseType` (`call_request|shift_offer|message`), `matchedSkills[]`, `message` (1–400), `shiftDate?`, `shiftStartTime?`, `shiftEndTime?`, `status` (`pending|viewed|accepted|declined|expired|cancelled`), `contactGrantId?`, `createdAt`, `updatedAt`, `expiresAt`.

### 3.6 Contact Authorizations, Bookmarks & Audit
- **`contactAuthorizations/{grant_<hash>}`**: `grantId` (`makeCompositeId('grant', sourceType, sourceId)`), `sourceType` (`application|availability_response`), `sourceId`, `jobId?`, `broadcastInstanceId?`, `workerId`, `ownerId`, `salonId`, `direction: 'mutual'`, `status` (`active|revoked|expired`), `workerRevealed: boolean`, `ownerRevealed: boolean`, `revokeReason?`, `grantedAt`, `revokedAt?`, `expiresAt` (TTL).
- **`savedJobs/{save_<hash>}`**: `savedId`, `workerId`, `jobId`, `savedAt`.
- **`savedSalons/{saves_<hash>}`**: `savedId`, `workerId`, `salonId`, `ownerId`, `savedAt`.
- **`savedWorkers/{savew_<hash>}`**: `savedId`, `ownerId`, `workerId`, `notes` (<=300), `createdAt` (**no plain-text phone stored**).
- **`contactLogs/{logId}`**: `logId`, `actorUid`, `actorRole` (`worker|owner`), `counterpartyUid`, `jobId?`, `applicationId?`, `responseId?`, `grantId`, `salonId`, `channel` (`call|sms|whatsapp`), `outcome?` (`connected|no_answer|scheduled|hired`), `notes?` (visible to `actorUid`/admin only), `createdAt`, `expiresAt` (+180d TTL).
- **`auditLogs/{auditId}`**: `auditId`, `actorUid`, `actorRole` (`worker|owner|manager|admin|system`), `appId` (`style_expert|salon_partner|system`), `entityOwnerId?`, `action` (`created|replaced|paused|filled|deactivated|cancelled|deleted|expired|hired|role_updated|account_deletion`), `entityType`, `entityId`, `summary` (<=280), `snapshot?` (non-PII bounded map: `skills`, `radiusKm`, `dates`, `previousStatus`, `nextStatus`), `createdAt`, `expiresAt` (+2y TTL or retained per legal policy).
- **`skillsCatalog/{skillSlug}`**: `slug`, `label`, `category`, `aliases[]`, `active`, `sortOrder`.

---

## 4. Unified Identity & Multi-Role Authentication

- **One Firebase Auth UID per person** across both independent apps.
- **Role elevation prevention**:
  - `bootstrapWorker()` creates `users/{uid}` if missing and executes `arrayUnion('worker')` + creates draft `workerProfiles`, `workerPrivateContacts`, `workerSettings`.
  - `bootstrapOwner()` creates `users/{uid}` if missing and executes `arrayUnion('owner')` (after verifying identity prerequisite) + creates draft `ownerProfiles`, `ownerPrivateContacts`, `ownerSettings`.
  - Neither callable ever removes an existing role or accepts client-supplied `roles`, `status`, `verifiedBusiness`, or `manager`/`admin`.
  - Branch staff roles (`manager`, `recruiter`) live strictly inside `salonMembers/{mem_<hash>}` (granted only by verified branch `owner` via `manageSalonMember`).
- **Google Sign-In now + future Phone OTP**:
  - Active identity prerequisite (`isVerifiedIdentity`): `(token.email_verified == true)` **OR** `(token.phone_number != null)`.
  - `phoneRegistry/{hmac}` is populated **only** when a verified E.164 `phone_number` is present (never blocking Google-only accounts).
  - Future Phone OTP attaches via Firebase `linkWithPhoneNumber()` on signed-in Google sessions to preserve the single UID; duplicate phone numbers are rejected using `phoneRegistry/{hmac}`.

---

## 5. Privacy Separation Matrix

| Sensitive Asset | Where It Lives | Who Can Read Directly | Counterparty Access Mechanism | Never Stored In |
| --- | --- | --- | --- | --- |
| **Phone / WhatsApp / SMS** | `workerPrivateContacts`, `ownerPrivateContacts`, `salonPrivateContacts`, `jobPrivateContacts` | Owner of record + Admin | `revealAuthorizedContact` (checks active, unexpired `contactAuthorizations` grant + active app/response status) | `workerDiscovery`, `availabilityBroadcasts`, `jobs`, `applications`, `savedWorkers`, `contactLogs` |
| **Email & Auth Metadata** | `users/{uid}`, `ownerPrivateContacts/{uid}` | Self + Admin | Never exposed to counterparty | `salons`, `jobs`, `workerDiscovery` |
| **Exact Home Coordinates & Street Address** | `workerProfiles/{uid}.primaryLocation` & `primaryAddress` | Self + Admin | Never exposed (matching runs server-side) | `workerDiscovery`, `availabilityBroadcasts` (precision-6 cell center + area label only) |
| **Age** | `workerProfiles/{uid}.age` | Self + Admin | Optional server-side job filter check only (never printed in discovery card unless explicitly approved) | `workerDiscovery`, `availabilityBroadcasts` |
| **Certificate Files** | Cloud Storage `workers/{uid}/certifications/*` | Owning worker only (`storage.rules`) | `getAuthorizedCertificateUrl` → 15-min v4 signed URL for active grant holder | Direct public URLs in discovery/responses |
| **Internal Matching Weights** | `jobInternal/{jobId}` | **Denied to all clients** | Server RAM inside `listMatchedJobs` only | `jobs`, callable responses |
| **Salon Branch Coords** | `salons/{salonId}`, `jobs/{jobId}` | Active signed-in users (public business location) | Direct read on active salon/job | N/A (public business address) |

---

## 6. One-Active-Job-Per-Owner Rule & Asynchronous Cleanup

```mermaid
stateDiagram-v2
  [*] --> active: createJob (tx sets ownerProfiles.activeJobId)
  active --> paused: updateJobStatus(paused)
  paused --> active: updateJobStatus(active)
  active --> cancelled: New createJob atomically replaces\n(reason=replaced_by_new_post)
  paused --> cancelled: New createJob atomically replaces\n(reason=replaced_by_new_post)
  active --> cancelled: updateJobStatus(cancelled)
  active --> filled: updateJobStatus(filled)
  active --> deactivated: updateJobStatus(deactivated)
  active --> expired: expireStaleEntities scheduler
  paused --> expired: expireStaleEntities scheduler
  cancelled --> [*]
  filled --> [*]
  deactivated --> [*]
  expired --> [*]
```

### Atomic Replacement Transaction (`createJob`)
Executed inside a single Firestore `runTransaction`:
1. Verify `requireActiveUser(uid)` + `requireActiveSalonMember(salonId, uid)` + `salon.status === 'active'`.
2. Read `ownerProfiles/{ownerId}` (`activeJobId`) **and** query any `jobs` where `ownerId == salon.ownerId` and `status in ['active', 'paused']` (defense-in-depth against drift).
3. For every previous `active`/`paused` job found:
   - Update `status: 'cancelled'`, `cancelledAt: now`, `cancellationReason: 'replaced_by_new_post'`, `replacedByJobId: newJobId`, `updatedAt: now`.
   - Decrement its `salons/{oldSalonId}.activeJobsCount` (`max(0, count - 1)`).
   - Queue an `auditLogs` entry (`action: 'replaced'`, non-PII snapshot).
4. Create new `jobs/{newJobId}` (`status: 'active'`), `jobInternal/{newJobId}`, `jobPrivateContacts/{newJobId}`, and 10 `jobCounters/{newJobId}/shards/shard_0..9`.
5. Update `ownerProfiles/{ownerId}.activeJobId = newJobId` and increment `salons/{salonId}.activeJobsCount`.
6. Write `auditLogs` (`action: 'created'`) and flag `cleanupPending: true` (or enqueue event) for the replaced job IDs.

### Asynchronous Cleanup Pipeline (Firestore Trigger + Scheduled Sweeper)
Because a popular replaced job could have hundreds of applications/grants (exceeding a single 500-op transaction):
- **`onJobTerminalState` (`onDocumentUpdated('jobs/{jobId}')`)**: When a job transitions from `active`/`paused` into `cancelled|expired|closed|deactivated|filled`, asynchronously scans `contactAuthorizations` (`jobId == id && status == 'active'`) and non-terminal `applications` in chunked batches `<= 400` ops:
  - Revokes/expires grants (`revokeReason: job.cancellationReason || job.status`). *(Subject to Decision #3 below regarding already-`accepted` workers!)*
  - Transitions eligible `applications` → `closed` / `expired` and dispatches worker notifications (`appId: 'style_expert'`).
  - Clears `ownerProfiles/{ownerId}.activeJobId = null` if it still points to `jobId`.
- **`expireStaleEntities` (`onSchedule('every 15 minutes')`)**: Fully **paginated** (`while` loops, no 100-doc cutoff) sweeps:
  1. Overdue `jobs` (`status in ['active','paused'] && expiresAt <= now`) → `status: 'expired'`.
  2. Expiring-soon `jobs` (`<= 24h`) → deterministic notification `expwarn_${jobId}` (`appId: 'salon_partner'`).
  3. Standalone overdue `contactAuthorizations` (`status == 'active' && expiresAt <= now`) → `status: 'expired'`.
  4. Overdue `availabilityBroadcasts` → archive to `availabilityBroadcastHistory`, set `status: 'expired'`, clear `workerProfiles.availabilityActive` & `workerDiscovery` availability flags, cancel pending `availabilityResponses`.
  5. Overdue `availabilityResponses` (`status in ['pending','viewed'] && expiresAt <= now`) → `status: 'expired'`.

---

## 7. Existing-to-New Collection Mapping & Migration Strategy

### 7.1 Complete Mapping Table

| Source DB | Legacy Collection | Target Collection (`empire-core`) | Transform / Relationship Preservation |
| --- | --- | --- | --- |
| Worker | `users/{uid}` (+ subcollections) | `users/{uid}` (+ subcollections) | Add `enrolledApps: ['style_expert']`, `unreadCountByApp: { style_expert: N, salon_partner: 0 }`, `authProviders`. |
| Worker | `phoneRegistry/{hash}` | `phoneRegistry/{hash}` | Copy directly. |
| Worker | `workerProfiles/{uid}`, `workerPrivateContacts/{uid}`, `workerSettings/{uid}` | Same paths | Copy; bump `profileSchemaVersion: 2`. |
| Worker | `workerDiscovery/{uid}` | `workerDiscovery/{uid}` | Re-project via trigger/script (ensures `verified`, p6 geohash, zero PII). |
| Worker | `salons/{salonId}`, `salonPrivateContacts/{salonId}`, `salonMembers/{memId}` | Same paths | Copy; ensure every salon has `owner` row in `salonMembers`. |
| Worker | `jobs/{jobId}`, `jobInternal/{jobId}`, `jobPrivateContacts/{jobId}`, `jobCounters/{jobId}/shards/*` | Same paths | Copy; backfill `radiusKm`, `cancelledAt: null`. Record `ownerProfiles.activeJobId` from latest active job per owner (cancel older duplicates with `auditLogs` if any exist!). |
| Worker | `applications/{id}` | `applications/{app_<hash>}` | Re-key any plain `app_${uid}_${jobId}` → SHA-256 `makeCompositeId('app', workerId, jobId)`; record mapping in `migrationManifest`. |
| Worker | `contactAuthorizations/{id}` | `contactAuthorizations/{grant_<hash>}` | Re-key to `makeCompositeId('grant', 'application', applicationId)`; add `sourceType: 'application'`, `sourceId`. Update `applications.contactGrantId`. |
| Worker | `availabilityBroadcasts/{uid}` | `availabilityBroadcasts/{uid}` | Assign new `instanceId`; sanitize `address` to area-label only. |
| Worker | `availabilityBroadcasts/{uid}/responses/{id}` | `availabilityResponses/{avresp_<hash>}` | Promote to top-level; attach `broadcastInstanceId`; map `status`. |
| Worker | `savedJobs`, `savedSalons`, `contactLogs`, `skillsCatalog` | Same paths | Copy; extend `contactLogs` with `actorUid: workerId`, `actorRole: 'worker'`. |
| Owner | `owners/{ownerId}` | `users/{uid}` + `ownerProfiles/{ownerId}` | Merge `owner` into `users/{uid}.roles` (`arrayUnion`); upload base64 `avatarData` to Storage `owners/{uid}/avatar/*` (or keep HTTPS URL); set `ownerProfiles.activeJobId`. |
| Owner | `owners/{ownerId}/private/contact` | `ownerPrivateContacts/{ownerId}` | Flatten; normalize `phoneCountryCode + phoneNumber` → E.164. |
| Owner | `owners/{ownerId}/settings/preferences` | `ownerSettings/{ownerId}` | Flatten; preserve defaults. |
| Owner | `owners/{ownerId}/notifications/{id}` | `users/{uid}/notifications/{id}` | Merge with `appId: 'salon_partner'`; recompute `unreadCountByApp.salon_partner`. |
| Owner | `owners/{ownerId}/savedWorkers/{id}` | `savedWorkers/{savew_<hash>}` | Match to canonical `workerId` UID via `migrationManifest` or quarantine unmatched phone-only records in `legacySavedWorkersArchive`; strip plain-text phone. |
| Owner | `owners/{ownerId}/callLogs/{id}` | `contactLogs/{id}` | Merge with `actorUid: ownerId`, `actorRole: 'owner'`, `channel: 'call'`, `outcome`, `notes`; strip plain-text phone. |
| Owner | `owners/{ownerId}/auditArchive/{id}` | `auditLogs/{id}` | Transform with `appId: 'salon_partner'`, `entityOwnerId: ownerId`, remap `entityId` via manifest. |
| Owner | `salons/{ownerId}` (+ `photos/{photoId}`) | `salons/{salonId}` (+ `salons/{salonId}/media/{mediaId}`) | Assign canonical `salonId = makeCompositeId('salon', ownerId, 'primary')` (unless owner already owns a salon in Worker DB — reconcile in manifest!). Upload base64 `dataUrl` photos to Cloud Storage; preserve `orderIndex`. |
| Owner | `quickHirePosts/{postId}` | `jobs/{newJobId}` + `jobInternal` + `jobPrivateContacts` + `jobCounters` | Map `temporary`, `workerCount→positionsNeeded`, `skills→requiredSkills`, `shiftStart/End`, `startDate/endDate`, `radiusKm`, `aiSummary`, `status` (incl. `cancelled`), `replacedByPostId` (second-pass remap!). Record `oldPostId→newJobId` in `migrationManifest`. |
| Owner | `quickHirePosts/{postId}/applicants/{id}` | `applications/{app_<hash>}` (or archive) | Real UIDs map `new→applied`, `called→viewed`, `hired→accepted`, `declined→rejected`. Unlinked synthetic/phone-only records go to read-only `legacyApplicantsArchive`. |
| Owner | `availableWorkers/{workerId}` | `workerDiscovery/{workerId}` | Only import if UID does **not** already have a canonical `workerProfiles/{workerId}`; strip plain-text `phone` and unverified fields. |
| Owner | `workerAvailabilityPosts/{postId}` | `availabilityBroadcasts/{workerId}` or `availabilityBroadcastHistory/{postId}` | Latest active per worker → `availabilityBroadcasts`; older/cancelled/closed → `availabilityBroadcastHistory`. |
| Owner | `workerAvailabilityPosts/{postId}/responses/{id}` | `availabilityResponses/{avresp_<hash>}` | Map `sent→pending`, `accepted→accepted`, `declined→declined`; preserve `broadcastInstanceId` & `salonId`. |

### 7.2 Migration Strategy (Zero Data Loss, Fully Reversible)
1. **Read-only live inventory & managed exports** of **both** existing DBs into Cloud Storage backup buckets.
2. **Idempotent dry-run script** (`backend/scripts/migrateToEmpireCore.ts`) writing a report of collisions (e.g., same UID present in both DBs, duplicate active jobs per owner, unlinked phone-only applicants/saved workers) without touching live data.
3. **Two-pass relationship-preserving import** into `empire-core`:
   - Pass 1: Users/identities → profiles/settings/private contacts → salons/media/members → jobs (+ `jobInternal`/`jobPrivateContacts`/`jobCounters`) → broadcasts. Populate `migrationManifest`.
   - Pass 2: Remap cross-references (`replacedByJobId`, `ownerProfiles.activeJobId`, `applications`, `contactAuthorizations`, `availabilityResponses`, `saved*`, `contactLogs`, `auditLogs`).
4. **Verification**: Reconcile collection counts, spot-check foreign keys, verify zero PII leaked into `workerDiscovery` / `availabilityBroadcasts` / `jobs`, run full emulator + staging smoke tests.
5. **Dual-read/cutover window**: Point updated `worker/` and `owner/` builds to `empire-core`; keep both legacy DBs **frozen read-only for 30 days** before decommissioning.

---

## 8. Authentication, Indexes, Security Rules, Storage & Cloud Functions Requirements

- **Auth**: Enable Google Sign-In now (`email_verified == true` check); add Phone Auth (`+91`) in Phase B using `linkWithPhoneNumber()`. Enable App Check (reCAPTCHA Enterprise/v3) on Firestore, Storage, and Functions. Authorized domains configured for both apps.
- **Composite Indexes (key additions beyond Worker's existing 25)**:
  - `jobs`: `(ownerId, status, postedAt DESC)`, `(ownerId, status, expiresAt)`, `(status, employmentType, expiresAt)`.
  - `availabilityResponses`: `(workerId, broadcastInstanceId, createdAt DESC)`, `(ownerId, status, createdAt DESC)`, `(status, expiresAt)`.
  - `availabilityBroadcastHistory`: `(workerId, archivedAt DESC)`.
  - `savedWorkers`: `(ownerId, createdAt DESC)`.
  - `contactLogs`: `(actorUid, createdAt DESC)`, `(jobId, createdAt DESC)`.
  - `auditLogs`: `(entityOwnerId, createdAt DESC)`, `(entityId, createdAt DESC)`.
  - `notifications` (`COLLECTION_GROUP`): `(appId, read, createdAt DESC)`.
  - **TTL `fieldOverrides`**: `notifications.expiresAt`, `history.expiresAt`, `contactLogs.expiresAt`, `contactAuthorizations.expiresAt`, `availabilityResponses.expiresAt`, `auditLogs.expiresAt` *(confirm legal retention period before enabling TTL on `auditLogs`)*.
- **Security Rules (`backend/firestore.rules`)**: Global default-deny; `isActiveUser()` + `isActiveSalonMember()`; server-only writes on `users` (except `deviceTokens`), `jobs`, `jobInternal`, `jobPrivateContacts`, `salons`, `salonMembers`, `applications`, `contactAuthorizations`, `availabilityBroadcasts`, `availabilityResponses`, `workerDiscovery`, `contactLogs`, `auditLogs`, `notifications`, `history`.
- **Storage Rules (`backend/storage.rules`)**: Update `isActiveUser()` DB path to `empire-core`. Paths:
  - `workers/{workerId}/avatar/*` (<=5 MB JPEG/PNG/WebP, active-user read, owner write)
  - `workers/{workerId}/certifications/*` (<=6 MB, **owner-only read/write**; salons use signed URLs)
  - `owners/{ownerId}/avatar/*` (<=5 MB, active-user read, owner write)
  - `salons/{salonId}/media/*` (<=6 MB, active-user read, active salon `owner`/`manager` write)
- **Cloud Functions (`backend/functions/`, Node 20, `asia-south1`)**:
  - **Reused/Extended**: `syncWorkerDiscovery`, `syncWorkerDiscoveryOnSettings`, `completeWorkerOnboarding`, `upsertWorkerCertification`, `deleteWorkerCertification`, `getAuthorizedCertificateUrl`, `listMatchedJobs`, `applyToJob`, `withdrawApplication`, `reviewApplicationStatus`, `revealAuthorizedContact`, `logContactAction`, `saveAvailabilityBroadcast`, `setAvailabilityBroadcastStatus`, `deleteAvailabilityBroadcast`, `expireStaleEntities`, `requestAccountDeletion`, `markAllNotificationsRead`.
  - **Split/New**: `bootstrapWorker`, `bootstrapOwner`, `linkVerifiedPhone`, `createSalon`, `updateSalon`, `manageSalonMember`, `registerSalonMedia`, `deleteSalonMedia`, `createJob` (atomic 1-active-job lock!), `updateJobStatus`, `deleteJob`, `onJobTerminalState` (async cascade trigger), `listDiscoverableWorkers`, `sendAvailabilityResponse`, `respondToAvailabilityResponse`, `saveWorkerBookmark`, `removeWorkerBookmark`, `markNotificationRead`, `clearNotifications`, `generateQuickHireBrief` (Secret Manager `GEMINI_API_KEY`, public Gemini model), `reverseGeocode` (cached + rate-limited).

---

## 9. Implementation Sequence (Post-Approval Only)

1. **Live Audit & Backups** — Read-only counts/exports of both legacy DBs; confirm Blaze plan, Auth providers, Storage, Secret Manager.
2. **Provision `empire-core` & Scaffold `backend/`** — Create named DB, write `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json`, `storage.rules`, and unified `backend/functions/`.
3. **Implement Core Backend Modules** — Identity/RBAC → Salons/Media → Jobs (atomic replacement + async trigger) → Applications/Grants → Availability/Responses → Discovery/Notifications/Scheduler → AI & Geocode callables.
4. **Emulator Test Suite** — Worker + Owner "Dirty Dozen", concurrent `createJob` race test, >100-job expiry sweep, dual-role user test, cross-app grant revocation, signed cert URL test.
5. **Dry-Run & Verified Migration** — Run `migrateToEmpireCore.ts` dry-run → resolve flagged conflicts → execute two-pass import → verify counts & PII isolation.
6. **Deploy `backend/`** — Deploy rules, indexes, Storage rules, secrets, Cloud Functions, and seed `skillsCatalog`.
7. **Cut Over `worker/` (Style Expert)** — Point to `empire-core`, remove free-tier direct writes, wire `availabilityResponses` & `unreadCountByApp.style_expert`, guard `demoPreview`, align FCM SW SDK.
8. **Cut Over `owner/` (Salon Partner)** — Point to `empire-core`, wire callables (replacing direct CRUD, base64 photos, fake contact reveal, client expiry sweeper, and `server.ts`), soak-test both apps.
9. **Decommission Window** — Keep both legacy DBs read-only for 30 days, then archive/delete per approval.

---

## 10. Conflicts, Risks & Unresolved Decisions Requiring Approval

| # | Conflict / Decision | Impact | Options / Recommendation |
| --- | --- | --- | --- |
| 1 | **Database ID name** | Permanent resource identifier in rules & clients | Confirm `empire-core` (vs another naming convention). |
| 2 | **Single-active-job scope** | Governs `createJob` lock key | **Per-owner** (`ownerProfiles.activeJobId`, matching existing Owner app) vs **per-branch** (`salons/{salonId}.activeJobId`). |
| 3 | **Job replacement impact on accepted workers** | Determines what `onJobTerminalState` does on `replaced_by_new_post` | **Option A (Recommended):** Keep already-`accepted` grants active until shift end; close/revoke `applied`/`viewed`/`shortlisted` only. **Option B:** Immediately revoke all active grants. |
| 4 | **Worker contact unlock on apply** | Conflicts between `worker/` code & `worker/security_spec.md` | **Option A:** Auto-unlock inside `applyToJob` (current UX). **Option B:** Explicit click-to-reveal (`workerRevealed: false` at apply time). |
| 5 | **Owner `age` & `certificates` display on discovery cards** | Privacy vs existing Owner UI fields | Confirm hiding `age` from discovery (use server-side `minAge/maxAge` filter only) and exposing only `certificationCount` + `verified` until grant-gated signed URLs. |
| 6 | **Owner `hireType` & `radiusKm` bounds** | Owner enforces `'temporary'` & `1–10 km`; Worker supports `'temporary'\|'permanent'` & `1–20 km` | Allow unified schema (`temporary\|permanent`, `1–20 km`) while keeping Owner Quick Hire UI defaulted to `'temporary'` & `1–10 km`. |
| 7 | **Unlinked phone-only Owner records** | Synthetic or non-UID records in Owner `applicants` / `savedWorkers` cannot map cleanly to Auth UIDs | Quarantine into read-only `legacyApplicantsArchive` / `legacySavedWorkersArchive` for manual review (do not fabricate UIDs). |
| 8 | **WhatsApp contact channel** | Present in backend/rules/blueprint, removed from `worker/src/types/index.ts` | Confirm whether to keep WhatsApp in canonical schema and restore in UI, or drop across backend. |
| 9 | **`auditLogs` retention & TTL** | Legal/compliance vs storage cost | Confirm whether `auditLogs` should auto-expire (e.g. 2 years) or retain indefinitely (disable TTL). |
| 10 | **Gemini model & Geocoding provider** | `'gemini-helium'` alias & unthrottled Nominatim won't scale safely in production | Confirm supported public Gemini model + whether to keep cached Nominatim or adopt Google Maps Geocoding API. |
| 11 | **Existing Owner+Worker dual-DB collision** | Same person might have records in both DBs under the same UID (or different UIDs) | Confirm reconciliation rule after Step 1 live audit (same UID auto-merges roles; different UIDs require manual/verified merge). |
| 12 | **Live Firebase read-only audit** | Cannot confirm Blaze plan, Auth providers, or real data counts offline | Approve running read-only discovery & backups against project `august-concord-5m2sj` before creating `empire-core`. |
