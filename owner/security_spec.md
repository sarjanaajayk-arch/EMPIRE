# Security Specification — THE BEAST (Owner-Only Quick Hire)

## 1. Data Invariants
1. Every document under `/owners/{ownerId}` and its subcollections (`private`, `savedWorkers`, `callLogs`, `auditArchive`, `notifications`, `settings`) is accessible strictly by the verified authenticated user whose `request.auth.uid == ownerId`.
2. `/owners/{ownerId}` role field is strictly `'owner'` and immutable after creation (no role escalation).
3. `/salons/{ownerId}` and `/salons/{ownerId}/photos/{photoId}` are readable/writable strictly by `ownerId`.
4. `/quickHirePosts/{postId}` requires `ownerId == request.auth.uid`, valid `salonId == request.auth.uid` pointing to an existing salon doc on create, `hireType == 'temporary'`, bounded `skills` (1–15), and `radiusKm` between 1 and 10.
5. `deactivated` and `filled` Quick Hire posts are terminal states and cannot be mutated back to `active`.
6. `/owners/{ownerId}/auditArchive/{archiveId}` is append-only (create + owner read only; updates and deletes are strictly forbidden).
7. Every timestamp (`createdAt`, `updatedAt`) is verified against `request.time`.
8. Every `allow list` query enforces `resource.data.ownerId == request.auth.uid` (no blanket signed-in list access).

## 2. Dirty Dozen Payloads (Must All Return PERMISSION_DENIED)
1. **Cross-Owner Read**: Authenticated user `uid_B` reads `/owners/uid_A/private/contact`.
2. **Role Escalation**: Authenticated user creates `/owners/uid_A` with `{ role: "admin" }`.
3. **Shadow Field Injection**: Authenticated user updates `/owners/uid_A` with `{ isVerified: true }`.
4. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/salons/uid_A`.
5. **Orphan Quick Hire Post**: Authenticated user creates `/quickHirePosts/p1` when `/salons/uid_A` does not exist.
6. **Mode Violation**: Authenticated user creates `/quickHirePosts/p1` with `{ hireType: "permanent" }`.
7. **Radius Out-of-Bounds**: Authenticated user creates `/quickHirePosts/p1` with `{ radiusKm: 999 }`.
8. **Forged Timestamp**: Authenticated user creates `/quickHirePosts/p1` with client-chosen `createdAt` not equal to `request.time`.
9. **Terminal Resurrection**: Authenticated user updates a `deactivated` Quick Hire post back to `status: "active"`.
10. **Audit Tampering**: Authenticated user attempts to `update` or `delete` `/owners/uid_A/auditArchive/a1`.
11. **ID Poisoning**: Authenticated user writes `/quickHirePosts/<200-char-invalid-id!@#>`.
12. **Unscoped List Query**: Authenticated user issues `collection("quickHirePosts")` query without filtering `ownerId == request.auth.uid`.
