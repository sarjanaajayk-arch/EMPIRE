# Style Expert — Security Specification & Threat Invariants (Phase 0)

## 0. Canonical Environment
- **Project ID:** `august-concord-5m2sj`
- **Firestore Database ID:** `ai-studio-styleexpert-144e2380-0f1d-48f9-984c-dc185403d22b`
- **Firestore / Functions Region:** `asia-south1` (Mumbai)
- **Storage Bucket:** `august-concord-5m2sj.firebasestorage.app`

## 1. Core Data Invariants
1. **UID-anchored identity:** Every user-owned document is keyed by `request.auth.uid`, never by phone number.
2. **Physical PII isolation:** Worker phones live only in `workerPrivateContacts/{workerId}`; salon phones live only in `salonPrivateContacts/{salonId}` or `jobPrivateContacts/{jobId}`; internal matching weights live only in `jobInternal/{jobId}`.
3. **No client self-authorization:** Clients can never write `roles`, `phoneVerified`, `verifiedBusiness`, `certifications[].verified`, `contactAuthorizations`, `jobInternal`, `phoneRegistry`, `jobCounters`, `contactLogs`, or `availabilityBroadcasts`.
4. **Explicit reveal consent:** An application creates a revocable `contactAuthorizations` grant with `workerRevealed: false` and `ownerRevealed: false`; phone numbers are returned only by a trusted backend endpoint when the caller explicitly reveals and holds an active grant.
5. **Partial onboarding support:** `workerProfiles` accepts valid draft saves at onboarding steps 1–4 without requiring later-step fields; `onboardingStep` and `completedSteps` persist cleanly, and final completion enforces step 1–4 invariants server-side.
6. **Coarse location & name privacy:** `workerDiscovery` and `availabilityBroadcasts` store only coarse geohash cell centers (precision 6, ~1.2 km × 0.6 km), area-only labels, and masked display names (`First L.`) — never exact home pins, street addresses, or full surnames.
7. **Deterministic collision-safe IDs:** Composite keys (`applications`, `savedJobs`, `contactAuthorizations`, `salonMembers`, `deviceTokens`) are SHA-256 derived hexadecimal IDs prefixed by entity type.
8. **Explicit consent:** `workerSettings.shareAnalytics` defaults to `false`.
9. **Private certificate media:** Certificates in `workers/{workerId}/certifications/*` are strictly owner-read in Storage rules; authorized salon members retrieve short-lived v4 signed URLs via `getAuthorizedCertificateUrl`.
10. **Bounded batch writes & lifecycle revocation:** Server cleanup jobs chunk writes to `<= 400` operations per Firestore batch; account deletion requests revoke all active `contactAuthorizations`, withdraw active applications, disable device tokens, and pause owned salons/jobs.
11. **Active user & branch-scoped RBAC:** Mutating and media-read rules require active `users/{uid}.status == 'active'`; branch owners can inspect `salonMembers`, and active managers/recruiters can access authorized contact reveals via `requireActiveSalonMember`.


## 2. The "Dirty Dozen" Attack Payloads (Must All Return `PERMISSION_DENIED`)
1. Unauthenticated read on `/jobs/{jobId}` or `/workerProfiles/{workerId}`.
2. Worker A reads Worker B's `/workerProfiles/{workerB}` or `/workerPrivateContacts/{workerB}`.
3. Worker A reads `/jobPrivateContacts/{jobId}` or `/workerPrivateContacts/{workerB}` directly.
4. Any client reads or writes `/jobInternal/{jobId}` or `/phoneRegistry/{hash}`.
5. Worker updates `/users/{uid}` setting `roles: ['admin', 'owner']` or `phoneVerified: true`.
6. Worker writes a shadow field (`isVerified: true`) to `/workerProfiles/{uid}`.
7. Worker writes `/workerProfiles/{uid}` with `certifications: [{ ..., verified: true }]` or Base64 `data:image/...` in `photoUrl`.
8. Client creates or mutates `/contactAuthorizations/{grantId}` to unlock phone numbers.
9. Client directly writes `/applications/{appId}` or flips `status: 'accepted'`.
10. Salon Owner A updates `/salons/{salonB}` or posts a job on a branch without active `/salonMembers`.
11. Client writes `/workerDiscovery/{uid}` directly to spoof availability or coordinates.
12. Client reads another user's `/savedJobs`, `/contactLogs`, `/users/{other}/notifications`, or `/users/{other}/history`.
