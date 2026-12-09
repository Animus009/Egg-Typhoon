/**
 * Phase 0 Security TDD Specification for STEAL THE EGGS Firestore Rules.
 * Verifies all 12 "Dirty Dozen" adversarial payloads defined in security_spec.md
 * against the Firestore security rules invariants.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  actor: { uid: string | null; email?: string; email_verified?: boolean };
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on Create (ownerId mismatch)',
    actor: { uid: 'uid_attacker', email: 'attacker@example.com', email_verified: true },
    operation: 'create',
    path: '/playerProfiles/uid_attacker',
    payload: { ownerId: 'uid_victim', playerId: 'p1', displayName: 'Fake' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-Tenant Path Hijack',
    actor: { uid: 'uid_attacker', email: 'attacker@example.com', email_verified: true },
    operation: 'create',
    path: '/playerProfiles/uid_victim',
    payload: { ownerId: 'uid_attacker', playerId: 'p1', displayName: 'Hijack' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow Field Injection (isAdmin / role ghost fields)',
    actor: { uid: 'uid_attacker', email: 'attacker@example.com', email_verified: true },
    operation: 'create',
    path: '/playerProfiles/uid_attacker',
    payload: { ownerId: 'uid_attacker', isAdmin: true, role: 'SUPER_ADMIN' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Self-Assigned Admin Escalation (/admins/{uid})',
    actor: { uid: 'uid_attacker', email: 'attacker@example.com', email_verified: true },
    operation: 'create',
    path: '/admins/uid_attacker',
    payload: { uid: 'uid_attacker', role: 'SUPER_ADMIN' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Email Spoofing (Unverified Admin Email)',
    actor: { uid: 'uid_spoof', email: 'aniketmukherjee988@gmail.com', email_verified: false },
    operation: 'get',
    path: '/adminLogs/log_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Immutable Field Tampering (createdAt / ownerId)',
    actor: { uid: 'uid_player1', email: 'player1@example.com', email_verified: true },
    operation: 'update',
    path: '/playerProfiles/uid_player1',
    payload: { ownerId: 'uid_other', createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Timestamp Forgery (updatedAt != request.time)',
    actor: { uid: 'uid_player1', email: 'player1@example.com', email_verified: true },
    operation: 'update',
    path: '/playerProfiles/uid_player1',
    payload: { displayName: 'Runner', updatedAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Value Poisoning (oversized displayName & out-of-bounds treadmillTier)',
    actor: { uid: 'uid_player1', email: 'player1@example.com', email_verified: true },
    operation: 'update',
    path: '/playerProfiles/uid_player1',
    payload: { displayName: 'A'.repeat(500), treadmillTier: 99 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Resource Poisoning (invalid document ID characters)',
    actor: { uid: 'uid_player1', email: 'player1@example.com', email_verified: true },
    operation: 'create',
    path: '/playerProfiles/bad$id..with spaces',
    payload: { ownerId: 'uid_player1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Blanket Collection Scraping (list on /adminLogs as non-admin)',
    actor: { uid: 'uid_player1', email: 'player1@example.com', email_verified: true },
    operation: 'list',
    path: '/adminLogs',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Immutable Audit Log Tampering (update/delete /adminLogs/{id})',
    actor: { uid: 'uid_superadmin', email: 'aniketmukherjee988@gmail.com', email_verified: true },
    operation: 'delete',
    path: '/adminLogs/log_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unverified Email User Write Rejection',
    actor: { uid: 'uid_unverified', email: 'newuser@example.com', email_verified: false },
    operation: 'create',
    path: '/playerProfiles/uid_unverified',
    payload: { ownerId: 'uid_unverified', displayName: 'Unverified' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Multiplayer Non-Admin Invisibility Escalation',
    actor: { uid: 'uid_player1', email: 'player1@example.com', email_verified: true },
    operation: 'create',
    path: '/mpMainLobby/uid_player1',
    payload: { uid: 'uid_player1', invisible: true, active: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Multiplayer Private Lobby Enumeration Scrape',
    actor: { uid: 'uid_player1', email: 'player1@example.com', email_verified: true },
    operation: 'list',
    path: '/mpLobbies',
    payload: { where: { isPrivate: true } },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Multiplayer Non-Admin Broadcast Hijack',
    actor: { uid: 'uid_player1', email: 'player1@example.com', email_verified: true },
    operation: 'update',
    path: '/mpLobbies/pub_server_1',
    payload: { broadcastMsg: 'Fake admin message', broadcastAt: 999999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 16,
    name: 'Multiplayer Orphan Subcollection Write (Non-Existent Lobby)',
    actor: { uid: 'uid_player1', email: 'player1@example.com', email_verified: true },
    operation: 'create',
    path: '/mpLobbies/nonexistent_lobby/players/uid_player1',
    payload: { uid: 'uid_player1', lobbyId: 'nonexistent_lobby', active: true },
    expected: 'PERMISSION_DENIED',
  },
];

