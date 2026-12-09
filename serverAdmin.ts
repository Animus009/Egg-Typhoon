import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getApp, getApps, initializeApp as initFirebaseAdminApp } from 'firebase-admin/app';
import { getAuth as getFirebaseAdminAuth } from 'firebase-admin/auth';
import type { Request, Response, NextFunction } from 'express';
import type {
  AdminBackupEntry,
  AdminSecurityLog,
  PlayerProfile,
} from './src/shared/types.ts';

function getFirebaseAdminProjectId(): string | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    if (!raw?.projectId || raw.projectId === 'remixed-project-id') return null;
    return raw.projectId;
  } catch {
    return null;
  }
}

function getAdminAuthInstance() {
  const projectId = getFirebaseAdminProjectId();
  if (!projectId) return null;
  const app = getApps().length ? getApp() : initFirebaseAdminApp({ projectId });
  return getFirebaseAdminAuth(app);
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const ADMIN_AUTH_FILE = path.join(DATA_DIR, 'admin_auth.json');
const SECURITY_LOGS_FILE = path.join(DATA_DIR, 'security_logs.json');
const BACKUPS_FILE = path.join(DATA_DIR, 'backups.json');
const BANS_FILE = path.join(DATA_DIR, 'bans.json');

// Strictly authorized SUPER_ADMIN emails (server-side only; never trusts client role flags)
const ALLOWED_ADMIN_EMAILS = new Set<string>(
  [
    'aniketmukherejee988@gmail.com',
    'aniketmukherjee988@gmail.com',
    ...(process.env.SUPER_ADMIN_EMAIL
      ? process.env.SUPER_ADMIN_EMAIL.split(',').map((s) => s.trim())
      : []),
  ]
    .map((e) => e.toLowerCase())
    .filter(Boolean)
);

const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16
    ? process.env.ADMIN_SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

interface StoredAdminAuth {
  email: string;
  salt: string;
  hashHex: string;
  claimedAt: number;
}

interface StoredBackup extends AdminBackupEntry {
  profile: PlayerProfile;
}

export interface BanRecord {
  playerId: string;
  until: number;
  reason: string;
  byEmail: string;
}

export interface VerifiedAdminClaims {
  email: string;
  role: 'SUPER_ADMIN';
  iat: number;
  exp: number;
}

let storedAuth: StoredAdminAuth | null = null;
let securityLogs: AdminSecurityLog[] = [];
let backups: StoredBackup[] = [];
const bans = new Map<string, BanRecord>();

function ensureDataDir(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function loadAdminStores(): void {
  try {
    if (fs.existsSync(ADMIN_AUTH_FILE)) {
      const raw = JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf8')) as StoredAdminAuth;
      if (raw && raw.email && raw.salt && raw.hashHex) {
        storedAuth = raw;
      }
    }
  } catch {
    storedAuth = null;
  }

  try {
    if (fs.existsSync(SECURITY_LOGS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(SECURITY_LOGS_FILE, 'utf8'));
      if (Array.isArray(raw)) securityLogs = raw.slice(-400);
    }
  } catch {
    securityLogs = [];
  }

  try {
    if (fs.existsSync(BACKUPS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(BACKUPS_FILE, 'utf8'));
      if (Array.isArray(raw)) backups = raw.slice(-100);
    }
  } catch {
    backups = [];
  }

  try {
    if (fs.existsSync(BANS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(BANS_FILE, 'utf8')) as Record<string, BanRecord>;
      for (const [pid, rec] of Object.entries(raw || {})) {
        if (rec && rec.until > Date.now()) {
          bans.set(pid, rec);
        }
      }
    }
  } catch {
    bans.clear();
  }
}

function saveLogs(): void {
  try {
    ensureDataDir();
    fs.writeFileSync(SECURITY_LOGS_FILE, JSON.stringify(securityLogs.slice(-400), null, 2), 'utf8');
  } catch {
    // Non-fatal
  }
}

function saveBackups(): void {
  try {
    ensureDataDir();
    fs.writeFileSync(BACKUPS_FILE, JSON.stringify(backups.slice(-100), null, 2), 'utf8');
  } catch {
    // Non-fatal
  }
}

function saveBans(): void {
  try {
    ensureDataDir();
    const obj: Record<string, BanRecord> = {};
    const now = Date.now();
    for (const [pid, rec] of bans.entries()) {
      if (rec.until > now) obj[pid] = rec;
    }
    fs.writeFileSync(BANS_FILE, JSON.stringify(obj, null, 2), 'utf8');
  } catch {
    // Non-fatal
  }
}

export function appendSecurityLog(
  actorEmail: string,
  action: string,
  target: string,
  details: string,
  ok = true
): AdminSecurityLog {
  const entry: AdminSecurityLog = {
    id: `log_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: Date.now(),
    actorEmail: actorEmail || 'anonymous',
    action,
    target,
    details: String(details || '').slice(0, 220),
    ok,
  };
  securityLogs.push(entry);
  if (securityLogs.length > 400) securityLogs = securityLogs.slice(-400);
  saveLogs();
  return entry;
}

export function getSecurityLogs(): AdminSecurityLog[] {
  return [...securityLogs].reverse();
}

export function createPlayerBackup(profile: PlayerProfile, reason: string): AdminBackupEntry {
  const entry: StoredBackup = {
    id: `bak_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    createdAt: Date.now(),
    playerId: profile.playerId,
    playerName: profile.name,
    reason: reason.slice(0, 120),
    profile: JSON.parse(JSON.stringify(profile)) as PlayerProfile,
  };
  backups.push(entry);
  if (backups.length > 100) backups = backups.slice(-100);
  saveBackups();
  return {
    id: entry.id,
    createdAt: entry.createdAt,
    playerId: entry.playerId,
    playerName: entry.playerName,
    reason: entry.reason,
  };
}

export function listBackups(): AdminBackupEntry[] {
  return backups
    .map((b) => ({
      id: b.id,
      createdAt: b.createdAt,
      playerId: b.playerId,
      playerName: b.playerName,
      reason: b.reason,
    }))
    .reverse();
}

export function getBackupProfile(backupId: string): StoredBackup | null {
  return backups.find((b) => b.id === backupId) ?? null;
}

export function setTempBan(playerId: string, durationMinutes: number, reason: string, byEmail: string): BanRecord {
  const minutes = Math.max(1, Math.min(60 * 24 * 30, Math.round(durationMinutes)));
  const rec: BanRecord = {
    playerId,
    until: Date.now() + minutes * 60_000,
    reason: reason.slice(0, 120) || 'Admin temporary ban',
    byEmail,
  };
  bans.set(playerId, rec);
  saveBans();
  return rec;
}

export function removeBan(playerId: string): boolean {
  const existed = bans.delete(playerId);
  if (existed) saveBans();
  return existed;
}

export function getActiveBan(playerId: string): BanRecord | null {
  const rec = bans.get(playerId);
  if (!rec) return null;
  if (Date.now() >= rec.until) {
    bans.delete(playerId);
    saveBans();
    return null;
  }
  return rec;
}

export function listActiveBans(): BanRecord[] {
  const now = Date.now();
  const list: BanRecord[] = [];
  for (const [pid, rec] of bans.entries()) {
    if (rec.until > now) list.push(rec);
    else bans.delete(pid);
  }
  return list;
}

// ─────────────────────────────────────────────────────────────────────────────
// PASSWORD HASHING (SCRYPT + TIMING-SAFE COMPARE) & HMAC-SHA256 BEARER TOKENS
// ─────────────────────────────────────────────────────────────────────────────

function hashPasswordScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function timingSafeUtf8Equal(aStr: string, bStr: string): boolean {
  const a = crypto.createHash('sha256').update(aStr).digest();
  const b = crypto.createHash('sha256').update(bStr).digest();
  return crypto.timingSafeEqual(a, b);
}

export function isAuthorizedAdminEmail(email: string): boolean {
  return ALLOWED_ADMIN_EMAILS.has(String(email || '').trim().toLowerCase());
}

export function getAdminAuthStatus(): { initialized: boolean; needsClaim: boolean } {
  const hasEnvPass = Boolean(process.env.SUPER_ADMIN_PASSCODE && process.env.SUPER_ADMIN_PASSCODE.length >= 6);
  const initialized = hasEnvPass || Boolean(storedAuth);
  return { initialized, needsClaim: !initialized };
}

export function claimInitialAdminPassword(
  email: string,
  password: string
): { ok: boolean; error?: string; token?: string; normalizedEmail?: string } {
  const normEmail = String(email || '').trim().toLowerCase();
  const status = getAdminAuthStatus();
  if (!status.needsClaim) {
    appendSecurityLog(normEmail, 'admin_claim_blocked', 'system', 'Admin credentials already initialized', false);
    return { ok: false, error: 'Super Admin account is already initialized. Please sign in.' };
  }
  if (!isAuthorizedAdminEmail(normEmail)) {
    appendSecurityLog(normEmail, 'admin_claim_denied', 'system', 'Unauthorized email attempted claim', false);
    return { ok: false, error: 'Unauthorized administrator account.' };
  }
  if (typeof password !== 'string' || password.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hashHex = hashPasswordScrypt(password, salt);
  storedAuth = {
    email: normEmail,
    salt,
    hashHex,
    claimedAt: Date.now(),
  };

  try {
    ensureDataDir();
    fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(storedAuth, null, 2), 'utf8');
  } catch {
    return { ok: false, error: 'Failed to save administrator credentials.' };
  }

  appendSecurityLog(normEmail, 'admin_claim_success', 'system', 'Initial SUPER_ADMIN password claimed securely', true);
  return { ok: true, token: signAdminToken(normEmail), normalizedEmail: normEmail };
}

export function verifyAdminLogin(
  email: string,
  password: string
): { ok: boolean; error?: string; token?: string; normalizedEmail?: string } {
  const normEmail = String(email || '').trim().toLowerCase();
  if (!isAuthorizedAdminEmail(normEmail)) {
    appendSecurityLog(normEmail, 'admin_login_denied', 'system', 'Unauthorized email attempted login', false);
    return { ok: false, error: 'Invalid administrator credentials.' };
  }

  const envPass = process.env.SUPER_ADMIN_PASSCODE;
  let valid = false;

  if (envPass && envPass.length >= 6) {
    valid = timingSafeUtf8Equal(String(password || ''), envPass);
  } else if (storedAuth) {
    const candHex = hashPasswordScrypt(String(password || ''), storedAuth.salt);
    valid = timingSafeHexEqual(candHex, storedAuth.hashHex);
  } else {
    return { ok: false, error: 'Super Admin password not yet set. Initialize it first.' };
  }

  if (!valid) {
    appendSecurityLog(normEmail, 'admin_login_failed', 'system', 'Incorrect password provided', false);
    return { ok: false, error: 'Invalid administrator credentials.' };
  }

  appendSecurityLog(normEmail, 'admin_login_success', 'system', 'Authenticated SUPER_ADMIN session issued', true);
  return { ok: true, token: signAdminToken(normEmail), normalizedEmail: normEmail };
}

export async function verifyFirebaseAdminIdToken(
  idToken: string
): Promise<{ ok: boolean; error?: string; token?: string; normalizedEmail?: string }> {
  if (!idToken || typeof idToken !== 'string') {
    return { ok: false, error: 'Missing Firebase ID token.' };
  }
  const adminAuth = getAdminAuthInstance();
  if (!adminAuth) {
    return { ok: false, error: 'Firebase Authentication is not configured on this server.' };
  }
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const normEmail = String(decoded.email || '').trim().toLowerCase();
    if (!decoded.email_verified || !isAuthorizedAdminEmail(normEmail)) {
      appendSecurityLog(
        normEmail || decoded.uid,
        'admin_firebase_login_denied',
        'system',
        'Unauthorized or unverified Google account attempted Super Admin sign-in',
        false
      );
      return { ok: false, error: 'Unauthorized administrator Google account.' };
    }
    appendSecurityLog(
      normEmail,
      'admin_firebase_login_success',
      decoded.uid,
      'Authenticated SUPER_ADMIN via verified Firebase Google ID token',
      true
    );
    return { ok: true, token: signAdminToken(normEmail), normalizedEmail: normEmail };
  } catch {
    appendSecurityLog('anonymous', 'admin_firebase_login_failed', 'system', 'Invalid Firebase ID token', false);
    return { ok: false, error: 'Invalid or expired Firebase ID token.' };
  }
}

export function signAdminToken(email: string): string {
  const payload: VerifiedAdminClaims = {
    email: email.toLowerCase(),
    role: 'SUPER_ADMIN',
    iat: Date.now(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyAdminToken(token: string | undefined | null): VerifiedAdminClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as VerifiedAdminClaims;
    if (
      !parsed ||
      parsed.role !== 'SUPER_ADMIN' ||
      !isAuthorizedAdminEmail(parsed.email) ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function requireSuperAdminMiddleware(
  req: Request & { adminClaims?: VerifiedAdminClaims },
  res: Response,
  next: NextFunction
): void {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const claims = verifyAdminToken(token);
  if (!claims) {
    appendSecurityLog('unauthorized', 'api_admin_denied', req.path, 'Missing or invalid Bearer token', false);
    res.status(401).json({ ok: false, error: 'Unauthorized: valid SUPER_ADMIN token required.' });
    return;
  }
  req.adminClaims = claims;
  next();
}
