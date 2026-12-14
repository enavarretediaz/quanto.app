# Quanto Security Specification (Phase 0)

## 1. Data Invariants
1. Every document in `/users/{userId}` can only be read, created, or updated by the verified authenticated user whose `request.auth.uid == userId`. No `list` access is permitted on `/users`.
2. Every document in `/users/{userId}/profiles/{profileId}` can only be accessed by `request.auth.uid == userId`, and creation requires the parent `/users/{userId}` account document to exist (`exists(...)`).
3. Identity fields (`uid`, `ownerId`, `id`) and `createdAt` are strictly immutable after creation.
4. Timestamps (`createdAt`, `updatedAt`) must equal `request.time`.
5. All strings, IDs, and arrays are strictly size-bounded (`buildHabits.size() <= 60`, `quitHabits.size() <= 40`, `vibrationalLog.size() <= 150`, `homeChat.size() <= 24`, `labChat.size() <= 20`), with first-element type checks and strict `keys().hasAll` + `keys().hasOnly` validation.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read on `/users/u1`** -> Denied (not signed in).
2. **Cross-user read on `/users/victim/profiles/p1` by attacker `u2`** -> Denied (`isOwner` fails).
3. **Collection-wide list on `/users`** -> Denied (`allow list: if false`).
4. **Unverified email write (`email_verified: false`)** -> Denied (`isVerifiedUser` fails).
5. **Shadow/Ghost field (`isAdmin: true`) injected on `/users/u1` create** -> Denied (`hasOnly` rejects).
6. **Spoofed `ownerId` (`ownerId: "victim"`) inside `/users/u1/profiles/p1`** -> Denied (`ownerId == request.auth.uid`).
7. **Orphan profile create when `/users/u1` does not exist** -> Denied (`exists(/users/u1)` Master Gate).
8. **ID Poisoning (`profileId` of 200 chars or containing `$` / `.`)** -> Denied (`isValidId`).
9. **Client-forged `createdAt` or `updatedAt` timestamp != `request.time`** -> Denied (temporal integrity check).
10. **Mutating `createdAt` or `ownerId` during profile update** -> Denied (`incoming().createdAt == existing().createdAt` & `ownerId` check).
11. **Oversized `name` (> 80 chars) or `bio` (> 280 chars)** -> Denied (`.size()` bounds).
12. **Unbounded array payload (`vibrationalLog` > 150 items or invalid element type)** -> Denied (array size & element guard).
