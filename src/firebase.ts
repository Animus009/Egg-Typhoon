import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { AdminBackupEntry, AdminSecurityLog, PlayerProfile } from './shared/types.ts';

let app: FirebaseApp | null = null;
let _db: Firestore | null = null;
let _auth: Auth | null = null;

try {
  app = initializeApp(firebaseConfig);
  _db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  _auth = getAuth(app);
} catch (err) {
  console.error('Firebase initialization warning:', err);
}

export const db = _db;
export const auth = _auth;
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup Firestore connectivity validation
async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function formatFirebaseAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Authentication failed');
  const code = (err as { code?: string } | null)?.code || '';
  if (code === 'auth/unauthorized-domain' || raw.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'your-domain';
    return `Domain "${host}" is not yet authorized in Firebase Auth. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains (Project: ${FIREBASE_PROJECT_ID}).`;
  }
  if (code === 'auth/popup-blocked' || raw.includes('auth/popup-blocked')) {
    return 'Browser blocked the Google Sign-In popup. Allow popups for this site and try again.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google Sign-In popup was closed before finishing.';
  }
  return raw;
}

export async function signInWithGooglePopup(): Promise<User> {
  if (!auth) throw new Error('Firebase Auth unavailable in this browser context.');
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function signOutFirebaseUser(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

export function subscribeFirebaseAuth(cb: (user: User | null) => void): () => void {
  if (!auth) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(auth, cb);
}

// Defensive sanitization adhering verbatim to firebase-blueprint.json boundaries
function sanitizeId(raw: string, maxLen: number): string {
  const cleaned = String(raw || 'player').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : 'player';
}

function sanitizeDisplayName(raw: string): string {
  const cleaned = String(raw || 'Hunter').trim().slice(0, 24);
  return cleaned.length > 0 ? cleaned : 'Hunter';
}

function sanitizeCode(raw: string): string {
  const cleaned = String(raw || 'GAME01').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
  return cleaned.length >= 4 ? cleaned : `${cleaned}XXXX`.slice(0, 6);
}

function clampNum(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function tsToMs(ts: unknown): number {
  if (ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  return Date.now();
}

export async function syncPlayerCloudProfile(profile: PlayerProfile): Promise<void> {
  if (!auth || !db) return;
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const uid = sanitizeId(user.uid, 128);
  const path = `playerProfiles/${uid}`;
  const ref = doc(db, 'playerProfiles', uid);

  const mutableFields = {
    playerId: sanitizeId(profile.playerId, 64),
    displayName: sanitizeDisplayName(profile.name),
    money: Math.max(0, Number.isFinite(profile.money) ? profile.money : 0),
    totalEarned: Math.max(0, Number.isFinite(profile.totalEarned) ? profile.totalEarned : 0),
    rebirths: clampNum(Math.floor(profile.rebirths), 0, 10000),
    trainingPoints: Math.max(0, Number.isFinite(profile.trainingPoints) ? profile.trainingPoints : 0),
    treadmillTier: clampNum(Math.floor(profile.treadmillTier), 1, 5),
    petCount: clampNum(profile.pets.length, 0, 5000),
    discoveredCount: clampNum(profile.discoveredPetIds.length, 0, 350),
    openedChestsCount: clampNum(profile.openedChests.length, 0, 50),
    completedLevel50: Boolean(profile.completedLevel50),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutableFields);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SERVER-VERIFIED FIREBASE SUPER ADMIN (WORKS ON STATIC VERCEL DEPLOYS)
// ─────────────────────────────────────────────────────────────────────────────

export async function verifyFirebaseSuperAdmin(
  interactive = true
): Promise<{ ok: boolean; email?: string; uid?: string; error?: string }> {
  if (!auth || !db) {
    return { ok: false, error: 'Firebase Auth/Firestore is not initialized.' };
  }
  try {
    let user = auth.currentUser;
    if (!user || interactive) {
      user = await signInWithGooglePopup();
    }
    if (!user || !user.email || !user.emailVerified) {
      return { ok: false, error: 'Verified Google account required for Super Admin access.' };
    }

    // Cryptographic server-side authorization check:
    // Firestore Security Rules on /adminLogs/{logId} strictly enforce isAdmin() (verified Super Admin email or /admins/{uid}).
    // Any unauthorized user is rejected server-side with PERMISSION_DENIED.
    const logId = sanitizeId(`auth_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, 128);
    await setDoc(doc(db, 'adminLogs', logId), {
      actorUid: sanitizeId(user.uid, 128),
      action: 'admin_cloud_login',
      target: 'super_admin_session',
      details: `Verified SUPER_ADMIN cloud session (${typeof window !== 'undefined' ? window.location.hostname : 'web'})`.slice(0, 240),
      ok: true,
      createdAt: serverTimestamp(),
    });

    return { ok: true, email: user.email, uid: user.uid };
  } catch (err) {
    const msg = formatFirebaseAuthError(err);
    if (msg.toLowerCase().includes('permission') || msg.includes('PERMISSION_DENIED')) {
      return {
        ok: false,
        error: 'Access Denied: This Google account is not authorized as SUPER_ADMIN in Firestore rules.',
      };
    }
    return { ok: false, error: msg };
  }
}

export async function writeAdminAuditLogToFirestore(
  action: string,
  target: string,
  details: string,
  ok: boolean
): Promise<void> {
  if (!auth || !db) return;
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const logId = sanitizeId(`log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, 128);
  const path = `adminLogs/${logId}`;
  try {
    await setDoc(doc(db, 'adminLogs', logId), {
      actorUid: sanitizeId(user.uid, 128),
      action: String(action || 'action').slice(0, 64),
      target: String(target || 'system').slice(0, 128),
      details: String(details || 'Executed').slice(0, 240),
      ok: Boolean(ok),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAdminCloudLogs(): Promise<AdminSecurityLog[]> {
  if (!auth || !db || !auth.currentUser?.emailVerified) return [];
  const path = 'adminLogs';
  try {
    const snap = await getDocs(query(collection(db, 'adminLogs'), limit(60)));
    const rows: AdminSecurityLog[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        timestamp: tsToMs(data.createdAt),
        actorEmail: String(data.actorUid || 'admin'),
        action: String(data.action || 'action'),
        target: String(data.target || 'system'),
        details: String(data.details || ''),
        ok: Boolean(data.ok),
      };
    });
    rows.sort((a, b) => b.timestamp - a.timestamp);
    return rows.slice(0, 60);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function writeAdminBackupToFirestore(
  targetPlayerId: string,
  targetPlayerName: string,
  reason: string
): Promise<string | null> {
  if (!auth || !db || !auth.currentUser?.emailVerified) return null;
  const backupId = sanitizeId(`bak_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, 128);
  const path = `adminBackups/${backupId}`;
  try {
    await setDoc(doc(db, 'adminBackups', backupId), {
      actorUid: sanitizeId(auth.currentUser.uid, 128),
      targetPlayerId: sanitizeId(targetPlayerId, 64),
      targetPlayerName: sanitizeDisplayName(targetPlayerName),
      reason: String(reason || 'Manual Backup').slice(0, 160),
      createdAt: serverTimestamp(),
    });
    return backupId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAdminCloudBackups(): Promise<AdminBackupEntry[]> {
  if (!auth || !db || !auth.currentUser?.emailVerified) return [];
  const path = 'adminBackups';
  try {
    const snap = await getDocs(query(collection(db, 'adminBackups'), limit(40)));
    const rows: AdminBackupEntry[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        createdAt: tsToMs(data.createdAt),
        playerId: String(data.targetPlayerId || ''),
        playerName: String(data.targetPlayerName || 'Player'),
        reason: String(data.reason || 'Backup'),
      };
    });
    rows.sort((a, b) => b.createdAt - a.createdAt);
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// FIRESTORE CLOUD MULTIPLAYER (WORKS SEAMLESSLY ON STATIC VERCEL DEPLOYS)
// ─────────────────────────────────────────────────────────────────────────────

export interface MpMainLobbyDoc {
  uid: string;
  playerId: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  anim: string;
  outfitId: string;
  hatId: string;
  skinTone: string;
  equippedTrailId: string;
  rebirths: number;
  money: number;
  bossesDefeated: number;
  invisible: boolean;
  active: boolean;
  updatedAtMs: number;
}

export interface MpLobbyDoc {
  lobbyId: string;
  name: string;
  code: string;
  isPrivate: boolean;
  isSystemPublic: boolean;
  serverNumber: number;
  hostUid: string;
  hostPlayerId: string;
  invitePermission: 'host_only' | 'anyone';
  inviteToken: string;
  maxPlayers: number;
  playerCount: number;
  status: 'open' | 'closed';
  activeEventId: string;
  activeEventEndsAt: number;
  eggWaveActive: boolean;
  eggWavePhaseEndsAt: number;
  eggWaveNextAt: number;
  eggWaveLucky: boolean;
  broadcastMsg: string;
  broadcastAt: number;
  finalBossActive: boolean;
  finalBossHp: number;
  finalBossMaxHp: number;
  updatedAtMs: number;
}

export interface MpLobbyPlayerDoc {
  uid: string;
  lobbyId: string;
  playerId: string;
  name: string;
  baseIndex: number;
  currentLevel: number;
  unlockedLevel: number;
  completedLevel50: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  anim: string;
  outfitId: string;
  hatId: string;
  accessoryId: string;
  skinTone: string;
  shoesId: string;
  glovesId: string;
  auraId: string;
  runEffectId: string;
  equippedTrailId: string;
  equippedWeaponId: string;
  carriedCount: number;
  carriedEggId: string;
  carriedEggSize: string;
  baseLevel: number;
  rebirths: number;
  money: number;
  totalEarned: number;
  incomePerSec: number;
  eggsStolen: number;
  petsCollected: number;
  bossesDefeated: number;
  hp: number;
  maxHp: number;
  invisible: boolean;
  active: boolean;
  updatedAtMs: number;
}

export async function upsertMainLobbyPresence(
  data: Omit<MpMainLobbyDoc, 'uid' | 'updatedAtMs'>,
  canBeInvisible = false
): Promise<void> {
  if (!auth || !db || !auth.currentUser?.emailVerified) return;
  const uid = sanitizeId(auth.currentUser.uid, 128);
  const path = `mpMainLobby/${uid}`;
  const payload = {
    uid,
    playerId: sanitizeId(data.playerId, 64),
    name: sanitizeDisplayName(data.name),
    x: clampNum(data.x, -200, 200),
    y: clampNum(data.y, -5, 120),
    z: clampNum(data.z, -200, 200),
    yaw: clampNum(data.yaw, -20, 20),
    anim: String(data.anim || 'idle').slice(0, 24),
    outfitId: String(data.outfitId || 'ranger').slice(0, 32),
    hatId: String(data.hatId || 'explorer').slice(0, 32),
    skinTone: String(data.skinTone || '#f5cba7').slice(0, 16),
    equippedTrailId: String(data.equippedTrailId || '').slice(0, 48),
    rebirths: clampNum(Math.floor(data.rebirths), 0, 10000),
    money: Math.max(0, Number.isFinite(data.money) ? data.money : 0),
    bossesDefeated: clampNum(Math.floor(data.bossesDefeated), 0, 1000000),
    invisible: canBeInvisible ? Boolean(data.invisible) : false,
    active: Boolean(data.active),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'mpMainLobby', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function leaveMainLobbyPresence(): Promise<void> {
  if (!auth || !db || !auth.currentUser?.emailVerified) return;
  const uid = sanitizeId(auth.currentUser.uid, 128);
  const path = `mpMainLobby/${uid}`;
  try {
    await deleteDoc(doc(db, 'mpMainLobby', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeMainLobbyPresence(
  onUpdate: (players: MpMainLobbyDoc[]) => void
): Unsubscribe {
  if (!auth || !db || !auth.currentUser?.emailVerified) {
    onUpdate([]);
    return () => {};
  }
  const path = 'mpMainLobby';
  const q = query(collection(db, 'mpMainLobby'), where('active', '==', true), limit(25));
  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      const rows: MpMainLobbyDoc[] = [];
      for (const d of snap.docs) {
        const v = d.data();
        const updatedAtMs = tsToMs(v.updatedAt);
        // Filter out stale ghost tabs older than 90s
        if (now - updatedAtMs > 90_000) continue;
        rows.push({
          uid: String(v.uid || d.id),
          playerId: String(v.playerId || d.id),
          name: String(v.name || 'Hunter'),
          x: Number(v.x) || 0,
          y: Number(v.y) || 0,
          z: Number(v.z) || 0,
          yaw: Number(v.yaw) || 0,
          anim: String(v.anim || 'idle'),
          outfitId: String(v.outfitId || 'ranger'),
          hatId: String(v.hatId || 'explorer'),
          skinTone: String(v.skinTone || '#f5cba7'),
          equippedTrailId: String(v.equippedTrailId || ''),
          rebirths: Number(v.rebirths) || 0,
          money: Number(v.money) || 0,
          bossesDefeated: Number(v.bossesDefeated) || 0,
          invisible: Boolean(v.invisible),
          active: Boolean(v.active),
          updatedAtMs,
        });
      }
      onUpdate(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Logged via handleFirestoreError; keep UI resilient
      }
    }
  );
}

function parseLobbyDoc(id: string, v: Record<string, unknown>): MpLobbyDoc {
  return {
    lobbyId: String(v.lobbyId || id),
    name: String(v.name || 'Cloud Arena'),
    code: String(v.code || 'GAME01'),
    isPrivate: Boolean(v.isPrivate),
    isSystemPublic: Boolean(v.isSystemPublic),
    serverNumber: Number(v.serverNumber) || 0,
    hostUid: String(v.hostUid || ''),
    hostPlayerId: String(v.hostPlayerId || ''),
    invitePermission: v.invitePermission === 'anyone' ? 'anyone' : 'host_only',
    inviteToken: String(v.inviteToken || ''),
    maxPlayers: clampNum(Number(v.maxPlayers) || 5, 3, 5),
    playerCount: clampNum(Number(v.playerCount) || 0, 0, 5),
    status: v.status === 'closed' ? 'closed' : 'open',
    activeEventId: String(v.activeEventId || ''),
    activeEventEndsAt: Number(v.activeEventEndsAt) || 0,
    eggWaveActive: Boolean(v.eggWaveActive),
    eggWavePhaseEndsAt: Number(v.eggWavePhaseEndsAt) || 0,
    eggWaveNextAt: Number(v.eggWaveNextAt) || 0,
    eggWaveLucky: Boolean(v.eggWaveLucky),
    broadcastMsg: String(v.broadcastMsg || ''),
    broadcastAt: Number(v.broadcastAt) || 0,
    finalBossActive: Boolean(v.finalBossActive),
    finalBossHp: Number(v.finalBossHp) || 180_000,
    finalBossMaxHp: Math.max(1, Number(v.finalBossMaxHp) || 180_000),
    updatedAtMs: tsToMs(v.updatedAt),
  };
}

export async function listOpenPublicCloudLobbies(): Promise<MpLobbyDoc[]> {
  if (!auth || !db || !auth.currentUser?.emailVerified) return [];
  const path = 'mpLobbies';
  try {
    const q = query(
      collection(db, 'mpLobbies'),
      where('status', '==', 'open'),
      where('isPrivate', '==', false),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => parseLobbyDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getCloudLobbyById(lobbyId: string): Promise<MpLobbyDoc | null> {
  if (!auth || !db || !auth.currentUser?.emailVerified) return null;
  const cleanId = sanitizeId(lobbyId, 64);
  const path = `mpLobbies/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'mpLobbies', cleanId));
    if (!snap.exists()) return null;
    return parseLobbyDoc(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createOrOpenCloudLobby(input: {
  lobbyId: string;
  name: string;
  code: string;
  isPrivate: boolean;
  isSystemPublic: boolean;
  serverNumber: number;
  hostPlayerId: string;
  invitePermission: 'host_only' | 'anyone';
  inviteToken: string;
  maxPlayers: number;
  playerCount: number;
  eggWaveNextAt: number;
}): Promise<MpLobbyDoc | null> {
  if (!auth || !db || !auth.currentUser?.emailVerified) return null;
  const uid = sanitizeId(auth.currentUser.uid, 128);
  const cleanId = sanitizeId(input.lobbyId, 64);
  const path = `mpLobbies/${cleanId}`;
  const ref = doc(db, 'mpLobbies', cleanId);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const parsed = parseLobbyDoc(existing.id, existing.data());
      if (parsed.status === 'open') {
        return parsed;
      }
    }

    const payload = {
      lobbyId: cleanId,
      name: String(input.name || 'Cloud Arena').trim().slice(0, 32) || 'Cloud Arena',
      code: sanitizeCode(input.code),
      isPrivate: Boolean(input.isPrivate),
      isSystemPublic: Boolean(input.isSystemPublic),
      serverNumber: clampNum(Math.floor(input.serverNumber), 0, 999),
      hostUid: uid,
      hostPlayerId: sanitizeId(input.hostPlayerId, 64),
      invitePermission: (input.invitePermission === 'anyone' ? 'anyone' : 'host_only') as 'anyone' | 'host_only',
      inviteToken: String(input.inviteToken || '').slice(0, 32),
      maxPlayers: clampNum(Math.floor(input.maxPlayers), 3, 5),
      playerCount: clampNum(Math.floor(input.playerCount), 0, 5),
      status: 'open' as const,
      activeEventId: '',
      activeEventEndsAt: 0,
      eggWaveActive: false,
      eggWavePhaseEndsAt: Math.max(0, Math.floor(input.eggWaveNextAt)),
      eggWaveNextAt: Math.max(0, Math.floor(input.eggWaveNextAt)),
      eggWaveLucky: false,
      broadcastMsg: '',
      broadcastAt: 0,
      finalBossActive: false,
      finalBossHp: 180_000,
      finalBossMaxHp: 180_000,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      ...payload,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCloudLobbyState(
  lobbyId: string,
  patch: Partial<{
    name: string;
    hostUid: string;
    hostPlayerId: string;
    invitePermission: 'host_only' | 'anyone';
    playerCount: number;
    status: 'open' | 'closed';
    activeEventId: string;
    activeEventEndsAt: number;
    eggWaveActive: boolean;
    eggWavePhaseEndsAt: number;
    eggWaveNextAt: number;
    eggWaveLucky: boolean;
    broadcastMsg: string;
    broadcastAt: number;
    finalBossActive: boolean;
    finalBossHp: number;
    finalBossMaxHp: number;
  }>
): Promise<void> {
  if (!auth || !db || !auth.currentUser?.emailVerified) return;
  const cleanId = sanitizeId(lobbyId, 64);
  const path = `mpLobbies/${cleanId}`;
  const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) cleanPatch.name = String(patch.name).trim().slice(0, 32) || 'Cloud Arena';
  if (patch.hostUid !== undefined) cleanPatch.hostUid = sanitizeId(patch.hostUid, 128);
  if (patch.hostPlayerId !== undefined) cleanPatch.hostPlayerId = sanitizeId(patch.hostPlayerId, 64);
  if (patch.invitePermission !== undefined) cleanPatch.invitePermission = patch.invitePermission === 'anyone' ? 'anyone' : 'host_only';
  if (patch.playerCount !== undefined) cleanPatch.playerCount = clampNum(Math.floor(patch.playerCount), 0, 5);
  if (patch.status !== undefined) cleanPatch.status = patch.status === 'closed' ? 'closed' : 'open';
  if (patch.activeEventId !== undefined) cleanPatch.activeEventId = String(patch.activeEventId).slice(0, 32);
  if (patch.activeEventEndsAt !== undefined) cleanPatch.activeEventEndsAt = Math.max(0, Math.floor(patch.activeEventEndsAt));
  if (patch.eggWaveActive !== undefined) cleanPatch.eggWaveActive = Boolean(patch.eggWaveActive);
  if (patch.eggWavePhaseEndsAt !== undefined) cleanPatch.eggWavePhaseEndsAt = Math.max(0, Math.floor(patch.eggWavePhaseEndsAt));
  if (patch.eggWaveNextAt !== undefined) cleanPatch.eggWaveNextAt = Math.max(0, Math.floor(patch.eggWaveNextAt));
  if (patch.eggWaveLucky !== undefined) cleanPatch.eggWaveLucky = Boolean(patch.eggWaveLucky);
  if (patch.broadcastMsg !== undefined) cleanPatch.broadcastMsg = String(patch.broadcastMsg).slice(0, 180);
  if (patch.broadcastAt !== undefined) cleanPatch.broadcastAt = Math.max(0, Math.floor(patch.broadcastAt));
  if (patch.finalBossActive !== undefined) cleanPatch.finalBossActive = Boolean(patch.finalBossActive);
  if (patch.finalBossHp !== undefined) cleanPatch.finalBossHp = Math.max(0, Math.floor(patch.finalBossHp));
  if (patch.finalBossMaxHp !== undefined) cleanPatch.finalBossMaxHp = Math.max(1, Math.floor(patch.finalBossMaxHp));

  try {
    await updateDoc(doc(db, 'mpLobbies', cleanId), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function closeCloudLobby(lobbyId: string): Promise<void> {
  await updateCloudLobbyState(lobbyId, { status: 'closed', playerCount: 0 });
}

export function subscribeLobbyDoc(
  lobbyId: string,
  onUpdate: (lobby: MpLobbyDoc | null) => void
): Unsubscribe {
  if (!auth || !db || !auth.currentUser?.emailVerified) {
    onUpdate(null);
    return () => {};
  }
  const cleanId = sanitizeId(lobbyId, 64);
  const path = `mpLobbies/${cleanId}`;
  return onSnapshot(
    doc(db, 'mpLobbies', cleanId),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(parseLobbyDoc(snap.id, snap.data()));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {
        // Logged via handleFirestoreError
      }
    }
  );
}

export async function upsertLobbyPlayer(
  lobbyId: string,
  data: Omit<MpLobbyPlayerDoc, 'uid' | 'lobbyId' | 'updatedAtMs'>,
  canBeInvisible = false
): Promise<void> {
  if (!auth || !db || !auth.currentUser?.emailVerified) return;
  const uid = sanitizeId(auth.currentUser.uid, 128);
  const cleanLobbyId = sanitizeId(lobbyId, 64);
  const path = `mpLobbies/${cleanLobbyId}/players/${uid}`;

  const payload = {
    uid,
    lobbyId: cleanLobbyId,
    playerId: sanitizeId(data.playerId, 64),
    name: sanitizeDisplayName(data.name),
    baseIndex: clampNum(Math.floor(data.baseIndex), 0, 4),
    currentLevel: clampNum(Math.floor(data.currentLevel), 0, 52),
    unlockedLevel: clampNum(Math.floor(data.unlockedLevel), 1, 50),
    completedLevel50: Boolean(data.completedLevel50),
    x: clampNum(data.x, -150, 150),
    y: clampNum(data.y, -5, 150),
    z: clampNum(data.z, -4200, 200),
    yaw: clampNum(data.yaw, -20, 20),
    anim: String(data.anim || 'idle').slice(0, 24),
    outfitId: String(data.outfitId || 'ranger').slice(0, 32),
    hatId: String(data.hatId || 'explorer').slice(0, 32),
    accessoryId: String(data.accessoryId || 'backpack').slice(0, 32),
    skinTone: String(data.skinTone || '#f5cba7').slice(0, 16),
    shoesId: String(data.shoesId || 'classic').slice(0, 32),
    glovesId: String(data.glovesId || 'none').slice(0, 32),
    auraId: String(data.auraId || 'none').slice(0, 32),
    runEffectId: String(data.runEffectId || 'dust').slice(0, 32),
    equippedTrailId: String(data.equippedTrailId || '').slice(0, 48),
    equippedWeaponId: String(data.equippedWeaponId || '').slice(0, 48),
    carriedCount: clampNum(Math.floor(data.carriedCount), 0, 20),
    carriedEggId: String(data.carriedEggId || '').slice(0, 64),
    carriedEggSize: String(data.carriedEggSize || '').slice(0, 16),
    baseLevel: clampNum(Math.floor(data.baseLevel), 1, 25),
    rebirths: clampNum(Math.floor(data.rebirths), 0, 10000),
    money: Math.max(0, Number.isFinite(data.money) ? data.money : 0),
    totalEarned: Math.max(0, Number.isFinite(data.totalEarned) ? data.totalEarned : 0),
    incomePerSec: Math.max(0, Number.isFinite(data.incomePerSec) ? data.incomePerSec : 0),
    eggsStolen: clampNum(Math.floor(data.eggsStolen), 0, 10000000),
    petsCollected: clampNum(Math.floor(data.petsCollected), 0, 10000),
    bossesDefeated: clampNum(Math.floor(data.bossesDefeated), 0, 1000000),
    hp: clampNum(Math.round(data.hp), 0, 1000),
    maxHp: clampNum(Math.round(data.maxHp), 1, 1000),
    invisible: canBeInvisible ? Boolean(data.invisible) : false,
    active: Boolean(data.active),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'mpLobbies', cleanLobbyId, 'players', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function leaveLobbyPlayer(lobbyId: string): Promise<void> {
  if (!auth || !db || !auth.currentUser?.emailVerified) return;
  const uid = sanitizeId(auth.currentUser.uid, 128);
  const cleanLobbyId = sanitizeId(lobbyId, 64);
  const path = `mpLobbies/${cleanLobbyId}/players/${uid}`;
  try {
    await deleteDoc(doc(db, 'mpLobbies', cleanLobbyId, 'players', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function kickLobbyPlayer(lobbyId: string, targetUid: string): Promise<void> {
  if (!auth || !db || !auth.currentUser?.emailVerified) return;
  const cleanLobbyId = sanitizeId(lobbyId, 64);
  const cleanTarget = sanitizeId(targetUid, 128);
  const path = `mpLobbies/${cleanLobbyId}/players/${cleanTarget}`;
  try {
    await deleteDoc(doc(db, 'mpLobbies', cleanLobbyId, 'players', cleanTarget));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeLobbyPlayers(
  lobbyId: string,
  onUpdate: (players: MpLobbyPlayerDoc[]) => void
): Unsubscribe {
  if (!auth || !db || !auth.currentUser?.emailVerified) {
    onUpdate([]);
    return () => {};
  }
  const cleanLobbyId = sanitizeId(lobbyId, 64);
  const path = `mpLobbies/${cleanLobbyId}/players`;
  const q = query(
    collection(db, 'mpLobbies', cleanLobbyId, 'players'),
    where('lobbyId', '==', cleanLobbyId),
    where('active', '==', true),
    limit(5)
  );
  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      const rows: MpLobbyPlayerDoc[] = [];
      for (const d of snap.docs) {
        const v = d.data();
        const updatedAtMs = tsToMs(v.updatedAt);
        if (now - updatedAtMs > 90_000) continue;
        rows.push({
          uid: String(v.uid || d.id),
          lobbyId: String(v.lobbyId || cleanLobbyId),
          playerId: String(v.playerId || d.id),
          name: String(v.name || 'Hunter'),
          baseIndex: clampNum(Number(v.baseIndex) || 0, 0, 4),
          currentLevel: clampNum(Number(v.currentLevel) || 0, 0, 52),
          unlockedLevel: clampNum(Number(v.unlockedLevel) || 1, 1, 50),
          completedLevel50: Boolean(v.completedLevel50),
          x: Number(v.x) || 0,
          y: Number(v.y) || 0,
          z: Number(v.z) || 0,
          yaw: Number(v.yaw) || 0,
          anim: String(v.anim || 'idle'),
          outfitId: String(v.outfitId || 'ranger'),
          hatId: String(v.hatId || 'explorer'),
          accessoryId: String(v.accessoryId || 'backpack'),
          skinTone: String(v.skinTone || '#f5cba7'),
          shoesId: String(v.shoesId || 'classic'),
          glovesId: String(v.glovesId || 'none'),
          auraId: String(v.auraId || 'none'),
          runEffectId: String(v.runEffectId || 'dust'),
          equippedTrailId: String(v.equippedTrailId || ''),
          equippedWeaponId: String(v.equippedWeaponId || ''),
          carriedCount: Number(v.carriedCount) || 0,
          carriedEggId: String(v.carriedEggId || ''),
          carriedEggSize: String(v.carriedEggSize || ''),
          baseLevel: clampNum(Number(v.baseLevel) || 1, 1, 25),
          rebirths: Number(v.rebirths) || 0,
          money: Number(v.money) || 0,
          totalEarned: Number(v.totalEarned) || 0,
          incomePerSec: Number(v.incomePerSec) || 0,
          eggsStolen: Number(v.eggsStolen) || 0,
          petsCollected: Number(v.petsCollected) || 0,
          bossesDefeated: Number(v.bossesDefeated) || 0,
          hp: Number(v.hp) || 100,
          maxHp: Math.max(1, Number(v.maxHp) || 100),
          invisible: Boolean(v.invisible),
          active: Boolean(v.active),
          updatedAtMs,
        });
      }
      onUpdate(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Logged via handleFirestoreError
      }
    }
  );
}
