# Security Specification — STEAL THE EGGS Firestore Rules

## 1. Data Invariants
1. **Default-Deny Catch-All**: Every unmatched document path denies all read and write access (`allow read, write: if false`).
2. **Verified Identity**: Every read/write on user or multiplayer collections mandates `request.auth != null && request.auth.token.email_verified == true`.
3. **Trusted Super Admin Verification**: `isAdmin()` checks `isVerifiedUser()` with either the bootstrapped admin email (`aniketmukherjee988@gmail.com`) or an immutable server-managed `/admins/{uid}` document. Client writes to `/admins/{uid}` are always forbidden.
4. **Master Gate on Subcollections**: `/mpLobbies/{lobbyId}/players/{uid}` requires the parent `/mpLobbies/{lobbyId}` to exist and have `status == 'open'` for player creates/updates.
5. **Owner Isolation & Invisible Guard**: Players may only create/update their own `/mpMainLobby/{uid}` and `/mpLobbies/{lobbyId}/players/{uid}` docs (`uid == request.auth.uid`), and non-admins can NEVER set `invisible: true`.
6. **Private Lobby Confidentiality**: `allow list` on `/mpLobbies` only permits documents where `resource.data.status == 'open' && (resource.data.isPrivate == false || resource.data.hostUid == request.auth.uid || isAdmin())`. Private lobbies are keyed by deterministic code ID (`priv_<CODE>`) so authorized guests with the invite code perform a direct `get` instead of listing private rooms.
7. **Terminal State Locking**: Once an `/mpLobbies/{lobbyId}` document transitions to `status == 'closed'`, non-admin updates are strictly rejected.
8. **Temporal Integrity & Immutability**: `createdAt == request.time` on create and `incoming().createdAt == existing().createdAt` on update; `updatedAt == request.time` on every write.
9. **Zero PII**: No email, phone, or address fields exist in any player profile or multiplayer presence/lobby document.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading `/mpLobbies/pub_1` without `request.auth`.
2. **Unverified Email Admin Spoof**: Calling `create` on `/adminLogs/log_1` with `email: 'aniketmukherjee988@gmail.com'` but `email_verified: false`.
3. **Self-Assigned Admin Escalation**: Writing `/admins/{attackerUid}` with `{ uid: attackerUid, role: 'SUPER_ADMIN', createdAt: request.time }`.
4. **Shadow Field Injection ("Ghost Field")**: Updating `/mpMainLobby/{uid}` with an extra field `isAdmin: true`.
5. **Non-Admin Invisibility Spoof**: Creating `/mpLobbies/pub_1/players/{uid}` with `invisible: true` as a regular player.
6. **Cross-Player Hijack**: Updating `/mpLobbies/pub_1/players/{victimUid}` while authenticated as `attackerUid`.
7. **Orphan Subcollection Write**: Creating `/mpLobbies/nonexistent_room/players/{uid}` when parent lobby does not exist.
8. **Closed Lobby Mutation**: Updating `/mpLobbies/priv_ABC123` after `status` is `'closed'` as a non-admin.
9. **Private Lobby Scraping (`list`)**: Listing `/mpLobbies` without filtering `isPrivate == false` as a non-host, non-admin user.
10. **ID Poisoning / Resource Exhaustion**: Writing `/mpLobbies/a$invalid!id` or setting `name` to a 500-character string.
11. **Client Timestamp Forgery**: Setting `updatedAt` to a client-chosen past timestamp instead of `request.time`.
12. **Immutable Audit Log Tampering**: Attempting `update` or `delete` on `/adminLogs/{logId}` even as an admin.
