import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Coins,
  Crown,
  Database,
  Egg,
  Eye,
  EyeOff,
  Flame,
  Lock,
  MapPin,
  RefreshCw,
  ScrollText,
  Server,
  Shield,
  Skull,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  BOSSES,
  MUTATION_ORDER,
  PETS,
  SPECIAL_EVENTS,
} from '../shared/catalog.ts';
import {
  signInWithGooglePopup,
  verifyFirebaseSuperAdmin,
  writeAdminAuditLogToFirestore,
} from '../firebase.ts';
import type { ConnectionMode } from '../game/netClient.ts';
import {
  EGG_SIZE_ORDER,
  RARITY_ORDER,
  formatMoney,
  formatNumber,
} from '../shared/format.ts';
import type {
  ActiveSpecialEvent,
  AdminBackupEntry,
  AdminGodState,
  AdminSecurityLog,
  OwnedPet,
} from '../shared/types.ts';

// ─────────────────────────────────────────────────────────────────────────────
// 1. DISCREET SUPER ADMIN AUTHENTICATION MODAL (TRIGGERED ONLY VIA CTRL+SHIFT+A)
// ─────────────────────────────────────────────────────────────────────────────

export interface AdminLocalBridge {
  getOverview: () => Promise<AdminOverviewResponse>;
  runAction: (payload: Record<string, unknown>) => Promise<{ ok: boolean; message: string }>;
}

interface AuthModalProps {
  open: boolean;
  connectionMode?: ConnectionMode;
  serverBase?: string;
  onClose: () => void;
  onAuthenticated: (token: string, email: string) => void;
}

export const AdminAuthModal: React.FC<AuthModalProps> = ({
  open,
  connectionMode = 'ws',
  serverBase = '',
  onClose,
  onAuthenticated,
}) => {
  const isCloudStaticMode = connectionMode === 'local' || connectionMode === 'cloud';
  const apiBase = serverBase ? serverBase.replace(/\/+$/, '') : '';
  const [statusLoading, setStatusLoading] = useState(false);
  const [needsClaim, setNeedsClaim] = useState(false);
  const [serverReachable, setServerReachable] = useState(!isCloudStaticMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPassword('');
    setConfirmPassword('');
    if (isCloudStaticMode) {
      setServerReachable(false);
      setNeedsClaim(false);
      setStatusLoading(false);
      return;
    }
    setStatusLoading(true);
    fetch(`${apiBase}/api/admin/status`)
      .then((r) => {
        if (!r.ok) throw new Error('status_failed');
        return r.json();
      })
      .then((data) => {
        setServerReachable(true);
        setNeedsClaim(Boolean(data?.needsClaim));
      })
      .catch(() => {
        setServerReachable(false);
      })
      .finally(() => setStatusLoading(false));
  }, [open, isCloudStaticMode, apiBase]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serverReachable) return;
    setError(null);
    if (needsClaim && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const endpoint = needsClaim ? `${apiBase}/api/admin/claim` : `${apiBase}/api/admin/login`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.token) {
        setError(data?.error || 'Authentication denied.');
        return;
      }
      setPassword('');
      setConfirmPassword('');
      onAuthenticated(String(data.token), String(data.email || email.trim()));
    } catch {
      setError('Network error during authentication.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSubmitting(true);
    try {
      if (isCloudStaticMode || !serverReachable) {
        // Static / Vercel deploy: verify SUPER_ADMIN directly via Firebase Auth + Firestore Security Rules
        const verified = await verifyFirebaseSuperAdmin(true);
        if (!verified.ok || !verified.email) {
          setError(verified.error || 'Unauthorized Google account.');
          return;
        }
        onAuthenticated('firebase_cloud_admin', verified.email);
        return;
      }

      const user = await signInWithGooglePopup();
      const idToken = await user.getIdToken();
      const res = await fetch(`${apiBase}/api/admin/firebase-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.token) {
        setError(data?.error || 'Unauthorized Google account.');
        return;
      }
      onAuthenticated(String(data.token), String(data.email || user.email || ''));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In cancelled or failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-[#0c111b] border border-slate-700/85 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-slate-100 font-display font-bold text-base">
            <Lock className="w-4 h-4 text-amber-400" />
            <span>{needsClaim ? 'Initialize Super Admin Account' : 'Restricted Access Sign-In'}</span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {statusLoading ? (
            <div className="text-xs text-slate-400 py-4 text-center">Checking server security status...</div>
          ) : (
            <>
              {(isCloudStaticMode || !serverReachable) && (
                <div className="p-3 rounded-lg bg-sky-950/40 border border-sky-500/45 text-xs text-sky-200 leading-relaxed">
                  Cloud Mode Active: Sign in with your verified SUPER_ADMIN Google account. Permissions are enforced server-side by Firebase Firestore Security Rules.
                </div>
              )}

              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleSignIn}
                className="w-full py-2.5 px-4 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-950 font-bold text-sm cursor-pointer flex items-center justify-center gap-2"
              >
                <Shield className="w-4 h-4 text-sky-600" />
                <span>{submitting ? 'Verifying SUPER_ADMIN...' : 'Sign In with Google (Firebase Auth)'}</span>
              </button>

              {error && !serverReachable && (
                <div className="p-2.5 rounded-lg bg-rose-950/70 border border-rose-500/60 text-xs text-rose-200 break-words">
                  {error}
                </div>
              )}

              {serverReachable && (
                <>
                  <div className="flex items-center gap-3 text-[11px] text-slate-500">
                    <div className="flex-1 h-px bg-slate-800" />
                    <span>OR SERVER CREDENTIALS</span>
                    <div className="flex-1 h-px bg-slate-800" />
                  </div>

              {needsClaim && (
                <div className="p-3 rounded-lg bg-amber-950/40 border border-amber-500/50 text-xs text-amber-200 leading-relaxed">
                  First-time Super Admin setup. Enter the authorized administrator email and set a strong password (min 8 chars). Stored hashed with scrypt on the server only.
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                  Administrator Email
                </label>
                <input
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                  {needsClaim ? 'Set Master Password (8+ chars)' : 'Password'}
                </label>
                <input
                  type="password"
                  required
                  minLength={needsClaim ? 8 : 1}
                  autoComplete={needsClaim ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              {needsClaim && (
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                    Confirm Master Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
              )}

              {error && (
                <div className="p-2.5 rounded-lg bg-rose-950/70 border border-rose-500/60 text-xs text-rose-200">
                  {error}
                </div>
              )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-sm cursor-pointer"
                  >
                    {submitting
                      ? 'Verifying...'
                      : needsClaim
                      ? 'Initialize & Sign In (Invisible Mode)'
                      : 'Authenticate SUPER_ADMIN'}
                  </button>
                </>
              )}
            </>
          )}
        </form>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// 2. FULL 11-SECTION PRIVATE SUPER ADMIN PANEL
// ─────────────────────────────────────────────────────────────────────────────

type AdminSection =
  | 'dashboard'
  | 'players'
  | 'lobbies'
  | 'economy'
  | 'eggs'
  | 'pets'
  | 'bosses'
  | 'levels'
  | 'events'
  | 'server'
  | 'logs';

interface AdminOverviewPlayer {
  playerId: string;
  name: string;
  online: boolean;
  lobbyId: string | null;
  lobbyName: string | null;
  currentLevel: number;
  money: number;
  vaultMoney: number;
  incomePerSec: number;
  trainingPoints: number;
  rebirths: number;
  petCount: number;
  discoveredCount: number;
  eggCount: number;
  pets: OwnedPet[];
}

interface AdminOverviewLobby {
  id: string;
  name: string;
  code: string;
  isPrivate: boolean;
  isSystemPublic?: boolean;
  serverNumber?: number | null;
  playerCount: number;
  maxPlayers: number;
  bossFightActive?: boolean;
  players: { playerId: string; name: string; currentLevel: number; unlockedLevel: number; rebirths: number }[];
  activeBosses: { levelId: number; bossId: string; name: string; state: string; speed: number; scale: number }[];
}

interface AdminOverviewResponse {
  ok: boolean;
  serverTime: number;
  serverUptimeSec?: number;
  mainLobbyCount?: number;
  mainLobbyCapacity?: number;
  publicServerCount?: number;
  privateLobbyCount?: number;
  totalMatchmakingAssignments?: number;
  activeFinalBossFights?: number;
  activeEvent: ActiveSpecialEvent | null;
  lobbies: AdminOverviewLobby[];
  players: AdminOverviewPlayer[];
  bans: { playerId: string; until: number; reason: string; byEmail: string }[];
  logs: AdminSecurityLog[];
  backups: AdminBackupEntry[];
}

interface PanelProps {
  open: boolean;
  token: string | null;
  adminEmail: string | null;
  actorPlayerId: string;
  god: AdminGodState;
  connectionMode?: ConnectionMode;
  serverBase?: string;
  localBridge?: AdminLocalBridge | null;
  onUpdateGod: (patch: Partial<AdminGodState>) => void;
  onSignOut: () => void;
  onClose: () => void;
}

const SECTIONS: Array<{ id: AdminSection; label: string; icon: React.ReactNode }> = [
  { id: 'dashboard', label: '1. Dashboard', icon: <Crown className="w-3.5 h-3.5" /> },
  { id: 'players', label: '2. Players', icon: <Users className="w-3.5 h-3.5" /> },
  { id: 'lobbies', label: '3. Lobbies', icon: <Server className="w-3.5 h-3.5" /> },
  { id: 'economy', label: '4. Economy', icon: <Coins className="w-3.5 h-3.5" /> },
  { id: 'eggs', label: '5. Eggs', icon: <Egg className="w-3.5 h-3.5" /> },
  { id: 'pets', label: '6. Pets', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'bosses', label: '7. Bosses', icon: <Skull className="w-3.5 h-3.5" /> },
  { id: 'levels', label: '8. Levels & TP', icon: <MapPin className="w-3.5 h-3.5" /> },
  { id: 'events', label: '9. Events', icon: <Flame className="w-3.5 h-3.5" /> },
  { id: 'server', label: '10. God & Backups', icon: <Shield className="w-3.5 h-3.5" /> },
  { id: 'logs', label: '11. Security Logs', icon: <ScrollText className="w-3.5 h-3.5" /> },
];

export const AdminPanelModal: React.FC<PanelProps> = ({
  open,
  token,
  adminEmail,
  actorPlayerId,
  god,
  connectionMode = 'ws',
  serverBase = '',
  localBridge = null,
  onUpdateGod,
  onSignOut,
  onClose,
}) => {
  const isCloudLocalMode =
    connectionMode === 'local' || connectionMode === 'cloud' || token === 'firebase_cloud_admin';
  const apiBase = serverBase ? serverBase.replace(/\/+$/, '') : '';
  const [section, setSection] = useState<AdminSection>('dashboard');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Target selection & form states
  const [targetPlayerId, setTargetPlayerId] = useState(actorPlayerId);
  const [selectedLobbyId, setSelectedLobbyId] = useState('');
  const [econAmount, setEconAmount] = useState('1000000');

  // Egg form
  const [eggLevel, setEggLevel] = useState(1);
  const [eggRarityIdx, setEggRarityIdx] = useState(6);
  const [eggSize, setEggSize] = useState('Mega');
  const [eggInstant, setEggInstant] = useState(true);

  // Pet form
  const [petLevelFilter, setPetLevelFilter] = useState(1);
  const [petId, setPetId] = useState('pet_l1_divine');
  const [petMutation, setPetMutation] = useState('Void');
  const [petSize, setPetSize] = useState('Mega');
  const [petLevel, setPetLevel] = useState('1');
  const [petCustomIncome, setPetCustomIncome] = useState('');

  // Boss form
  const [bossLevelId, setBossLevelId] = useState(1);
  const [bossSpeedInput, setBossSpeedInput] = useState('15');
  const [bossScaleInput, setBossScaleInput] = useState('12');

  // Teleport / Server form
  const [tpLevel, setTpLevel] = useState(1);
  const [broadcastText, setBroadcastText] = useState('');
  const [banMinutes, setBanMinutes] = useState('15');
  const [banReason, setBanReason] = useState('Rule violation');
  const [newServerName, setNewServerName] = useState('Custom Admin Server');
  const [newServerPrivate, setNewServerPrivate] = useState(false);
  const [newServerCap, setNewServerCap] = useState<3 | 4 | 5>(5);

  // Confirmation prompt for destructive actions
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    detail: string;
    payload: Record<string, unknown>;
  } | null>(null);

  const fetchOverview = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      if (isCloudLocalMode && localBridge) {
        const data = await localBridge.getOverview();
        if (data.ok) {
          setOverview(data);
          if (!selectedLobbyId && data.lobbies.length > 0) {
            setSelectedLobbyId(data.lobbies[0].id);
          }
        }
        return;
      }

      const res = await fetch(`${apiBase}/api/admin/overview`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        setFeedback({ ok: false, text: 'Session expired. Please sign in again.' });
        return;
      }
      const data = (await res.json()) as AdminOverviewResponse;
      if (data.ok) {
        setOverview(data);
        if (!selectedLobbyId && data.lobbies.length > 0) {
          setSelectedLobbyId(data.lobbies[0].id);
        }
      }
    } catch {
      setFeedback({ ok: false, text: 'Failed to refresh admin overview.' });
    } finally {
      setLoading(false);
    }
  }, [token, selectedLobbyId, isCloudLocalMode, localBridge, apiBase]);

  useEffect(() => {
    if (!open || !token) return;
    fetchOverview();
  }, [open, token, fetchOverview]);

  const runAction = async (payload: Record<string, unknown>) => {
    if (!token) return;
    setFeedback(null);
    const fullPayload = {
      actorPlayerId,
      targetPlayerId: payload.targetPlayerId ?? targetPlayerId,
      lobbyId: payload.lobbyId ?? (selectedLobbyId || undefined),
      ...payload,
    };
    try {
      if (isCloudLocalMode && localBridge) {
        const data = await localBridge.runAction(fullPayload);
        setFeedback({ ok: Boolean(data.ok), text: String(data.message || 'Done') });
        fetchOverview();
        return;
      }

      const res = await fetch(`${apiBase}/api/admin/action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(fullPayload),
      });
      const data = await res.json();
      setFeedback({ ok: Boolean(data.ok), text: String(data.message || data.error || 'Done') });
      writeAdminAuditLogToFirestore(
        String(payload.action || 'admin_action'),
        String(payload.targetPlayerId ?? targetPlayerId ?? 'system'),
        String(data.message || data.error || 'Executed'),
        Boolean(data.ok)
      ).catch(() => {});
      fetchOverview();
    } catch {
      setFeedback({ ok: false, text: 'Network error executing admin action.' });
    }
  };

  const requestDestructive = (
    title: string,
    detail: string,
    payload: Record<string, unknown>
  ) => {
    setPendingConfirm({ title, detail, payload });
  };

  if (!open || !token) return null;

  const selectedPlayer =
    overview?.players.find((p) => p.playerId === targetPlayerId) ??
    overview?.players.find((p) => p.playerId === actorPlayerId) ??
    null;

  const filteredPets = PETS.filter((p) => p.levelId === petLevelFilter);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-5 bg-black/75"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-6xl h-[90vh] flex flex-col rounded-2xl bg-[#0b1019] border border-amber-500/40 shadow-2xl overflow-hidden">
        {/* Top Bar */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-[#0e1522]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/60 flex items-center justify-center">
              <Crown className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="font-display font-extrabold text-base text-white flex items-center gap-2">
                <span>SUPER ADMIN COMMAND CENTER</span>
                <span
                  className={`text-[10px] font-mono-num px-2 py-0.5 rounded font-bold ${
                    god.invisible
                      ? 'bg-emerald-950 border border-emerald-500/60 text-emerald-300'
                      : 'bg-amber-950 border border-amber-500/60 text-amber-300'
                  }`}
                >
                  {god.invisible ? 'INVISIBLE (SERVER-ENFORCED)' : 'VISIBLE TO PLAYERS'}
                </span>
              </div>
              <div className="text-[11px] font-mono-num text-slate-400">
                Verified: {adminEmail} · Role: SUPER_ADMIN
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => onUpdateGod({ invisible: !god.invisible })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer border ${
                god.invisible
                  ? 'bg-emerald-600/25 border-emerald-400/60 text-emerald-200'
                  : 'bg-amber-500/25 border-amber-400/60 text-amber-200'
              }`}
            >
              {god.invisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {god.invisible ? 'Hidden' : 'Visible'}
            </button>
            <button
              onClick={fetchOverview}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              title="Refresh Data"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onSignOut}
              className="px-3 py-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-500/50 text-rose-200 text-xs font-semibold cursor-pointer"
            >
              Sign Out
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`px-5 py-2 text-xs font-semibold flex items-center justify-between border-b ${
              feedback.ok
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/70 border-rose-500/50 text-rose-200'
            }`}
          >
            <span>{feedback.text}</span>
            <button onClick={() => setFeedback(null)} className="text-slate-300 hover:text-white cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Main Split Layout */}
        <div className="flex-1 flex min-h-0">
          {/* Left Navigation (11 Sections) */}
          <div className="w-48 shrink-0 border-r border-slate-800 bg-[#0d131f] p-2.5 overflow-y-auto game-scroll space-y-1">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                onClick={() => setSection(s.id)}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-left cursor-pointer transition-colors ${
                  section === s.id
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                {s.icon}
                <span className="truncate">{s.label}</span>
              </button>
            ))}
          </div>

          {/* Right Workspace */}
          <div className="flex-1 overflow-y-auto game-scroll p-5 space-y-5">
            {/* Global Target Player & Lobby Selector Bar */}
            <div className="p-3 rounded-xl bg-[#131b29] border border-slate-800 flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-slate-400 font-semibold">Target Player:</span>
                <select
                  value={targetPlayerId}
                  onChange={(e) => setTargetPlayerId(e.target.value)}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                >
                  {(overview?.players ?? []).map((p) => (
                    <option key={p.playerId} value={p.playerId}>
                      {p.name} {p.playerId === actorPlayerId ? '(You)' : ''} {p.online ? '● Online' : '○ Offline'} — {formatMoney(p.money)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-slate-400 font-semibold">Target Lobby:</span>
                <select
                  value={selectedLobbyId}
                  onChange={(e) => setSelectedLobbyId(e.target.value)}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                >
                  {(overview?.lobbies ?? []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.code}) · {l.playerCount}/{l.maxPlayers}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 1. DASHBOARD */}
            {section === 'dashboard' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <StatBox
                    label="Main Lobby Hub"
                    value={`${overview?.mainLobbyCount ?? 0}/${overview?.mainLobbyCapacity ?? 120}`}
                    accent="text-emerald-300"
                  />
                  <StatBox
                    label="Public / Private Servers"
                    value={`${overview?.publicServerCount ?? 25} / ${overview?.privateLobbyCount ?? 0}`}
                    accent="text-sky-300"
                  />
                  <StatBox
                    label="Matchmaking / Final Bosses"
                    value={`${overview?.totalMatchmakingAssignments ?? 0} / ${overview?.activeFinalBossFights ?? 0}`}
                    accent="text-purple-300"
                  />
                  <StatBox
                    label="Online / Saved Profiles"
                    value={`${overview?.players.filter((p) => p.online).length ?? 0} / ${overview?.players.length ?? 0}`}
                    accent="text-amber-300"
                  />
                </div>

                <div className="p-4 rounded-xl bg-[#131b29] border border-slate-800 space-y-3">
                  <div className="font-display font-bold text-sm text-white">Quick Super Admin Powers</div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => onUpdateGod({ fly: !god.fly })}
                      className={`px-3 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                        god.fly ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-200'
                      }`}
                    >
                      Fly Mode: {god.fly ? 'ON' : 'OFF'}
                    </button>
                    <button
                      onClick={() => onUpdateGod({ noclip: !god.noclip })}
                      className={`px-3 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                        god.noclip ? 'bg-violet-500 text-slate-950' : 'bg-slate-800 text-slate-200'
                      }`}
                    >
                      No-Clip: {god.noclip ? 'ON' : 'OFF'}
                    </button>
                    <button
                      onClick={() => onUpdateGod({ invincible: !god.invincible })}
                      className={`px-3 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                        god.invincible ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-200'
                      }`}
                    >
                      Invincible: {god.invincible ? 'ON' : 'OFF'}
                    </button>
                    <button
                      onClick={() => onUpdateGod({ infiniteSprint: !god.infiniteSprint })}
                      className={`px-3 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                        god.infiniteSprint ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-200'
                      }`}
                    >
                      Infinite Sprint: {god.infiniteSprint ? 'ON' : 'OFF'}
                    </button>
                    <button
                      onClick={() => runAction({ action: 'economy_unlimited' })}
                      className="px-3 py-2 rounded-lg bg-amber-600/30 border border-amber-400/60 text-amber-200 text-xs font-bold cursor-pointer"
                    >
                      Grant Unlimited Cash ($1Sp)
                    </button>
                    <button
                      onClick={() => runAction({ action: 'player_max_upgrades' })}
                      className="px-3 py-2 rounded-lg bg-cyan-600/30 border border-cyan-400/60 text-cyan-200 text-xs font-bold cursor-pointer"
                    >
                      Max All Upgrades
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 2. PLAYERS */}
            {section === 'players' && (
              <div className="space-y-3">
                {(overview?.players ?? []).map((p) => (
                  <div
                    key={p.playerId}
                    className="p-4 rounded-xl bg-[#131b29] border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="font-display font-bold text-sm text-white flex items-center gap-2">
                        <span>{p.name}</span>
                        <span className={`text-[10px] font-mono-num ${p.online ? 'text-emerald-400' : 'text-slate-500'}`}>
                          {p.online ? 'ONLINE' : 'OFFLINE'}
                        </span>
                        {p.lobbyName && <span className="text-[11px] text-sky-300">Lobby: {p.lobbyName}</span>}
                      </div>
                      <div className="text-xs font-mono-num text-slate-300">
                        Cash: <span className="text-amber-300">{formatMoney(p.money)}</span> · Income:{' '}
                        <span className="text-emerald-400">+{formatMoney(p.incomePerSec)}/s</span> · Pets: {p.petCount} · Dex:{' '}
                        {p.discoveredCount}/350 · Eggs: {p.eggCount} · Lv.{p.currentLevel}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        onClick={() => runAction({ action: 'teleport_to_player', targetPlayerId: p.playerId })}
                        className="px-2.5 py-1.5 rounded bg-sky-600/30 border border-sky-500/50 text-sky-200 text-[11px] font-semibold cursor-pointer"
                      >
                        TP To
                      </button>
                      <button
                        onClick={() => runAction({ action: 'teleport_player_to_me', targetPlayerId: p.playerId })}
                        className="px-2.5 py-1.5 rounded bg-indigo-600/30 border border-indigo-500/50 text-indigo-200 text-[11px] font-semibold cursor-pointer"
                      >
                        Summon
                      </button>
                      <button
                        onClick={() => runAction({ action: 'player_backup', targetPlayerId: p.playerId })}
                        className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer"
                      >
                        Backup
                      </button>
                      <button
                        onClick={() => runAction({ action: 'player_kick', targetPlayerId: p.playerId })}
                        className="px-2.5 py-1.5 rounded bg-amber-950 border border-amber-500/50 text-amber-200 text-[11px] font-semibold cursor-pointer"
                      >
                        Kick
                      </button>
                      <button
                        onClick={() =>
                          requestDestructive(
                            `Temp Ban ${p.name}?`,
                            `Ban ${p.name} for ${banMinutes} minutes (${banReason}).`,
                            {
                              action: 'player_temp_ban',
                              targetPlayerId: p.playerId,
                              minutes: Number(banMinutes) || 15,
                              reason: banReason,
                            }
                          )
                        }
                        className="px-2.5 py-1.5 rounded bg-rose-950 border border-rose-500/60 text-rose-200 text-[11px] font-semibold cursor-pointer"
                      >
                        Temp Ban
                      </button>
                      <button
                        onClick={() =>
                          requestDestructive(
                            `Reset ${p.name}'s Full Progress?`,
                            'An automatic backup will be saved first, then all money, upgrades, pets, and eggs will reset to starter state.',
                            { action: 'player_reset', targetPlayerId: p.playerId }
                          )
                        }
                        className="px-2.5 py-1.5 rounded bg-rose-600/30 border border-rose-500 text-rose-200 text-[11px] font-bold cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                ))}

                {/* Ban Controls */}
                <div className="p-4 rounded-xl bg-[#131b29] border border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="text-slate-400 font-semibold">Temp Ban Settings:</span>
                    <input
                      value={banMinutes}
                      onChange={(e) => setBanMinutes(e.target.value)}
                      className="w-20 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-mono-num"
                      placeholder="Mins"
                    />
                    <span className="text-slate-400">minutes · Reason:</span>
                    <input
                      value={banReason}
                      onChange={(e) => setBanReason(e.target.value)}
                      className="flex-1 min-w-44 px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-white"
                    />
                  </div>
                  {(overview?.bans.length ?? 0) > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-800">
                      <div className="text-xs font-bold text-rose-300">Active Bans</div>
                      {overview?.bans.map((b) => (
                        <div key={b.playerId} className="flex items-center justify-between text-xs bg-slate-900/70 px-3 py-2 rounded-lg">
                          <span className="text-slate-200">
                            {b.playerId} — {b.reason} (until {new Date(b.until).toLocaleTimeString()})
                          </span>
                          <button
                            onClick={() => runAction({ action: 'player_unban', targetPlayerId: b.playerId })}
                            className="px-2.5 py-1 rounded bg-emerald-600 text-slate-950 font-bold cursor-pointer"
                          >
                            Unban
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 3. LOBBIES & AUTO-SCALING SERVER POOL */}
            {section === 'lobbies' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[#131b29] border border-slate-800 space-y-3">
                  <div className="font-display font-bold text-sm text-white">
                    Create Server Instance · Public Pool ({overview?.publicServerCount ?? 25}) + Private ({overview?.privateLobbyCount ?? 0})
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <input
                      value={newServerName}
                      onChange={(e) => setNewServerName(e.target.value)}
                      placeholder="Server name"
                      className="flex-1 min-w-44 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    />
                    <select
                      value={newServerPrivate ? 'private' : 'public'}
                      onChange={(e) => setNewServerPrivate(e.target.value === 'private')}
                      className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    >
                      <option value="public">Public Server</option>
                      <option value="private">Private Lobby</option>
                    </select>
                    <select
                      value={newServerCap}
                      onChange={(e) => setNewServerCap(Number(e.target.value) as 3 | 4 | 5)}
                      className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono-num"
                    >
                      <option value={3}>Max 3</option>
                      <option value={4}>Max 4</option>
                      <option value={5}>Max 5</option>
                    </select>
                    <button
                      onClick={() =>
                        runAction({
                          action: 'admin_create_server',
                          name: newServerName,
                          isPrivate: newServerPrivate,
                          maxPlayers: newServerCap,
                        })
                      }
                      className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                    >
                      Create Server
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {(overview?.lobbies ?? []).map((l) => (
                    <div key={l.id} className="p-4 rounded-xl bg-[#131b29] border border-slate-800 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-display font-bold text-sm text-white truncate">
                          {l.name} <span className="font-mono-num text-amber-300">({l.code})</span>
                        </div>
                        <span className="text-xs font-mono-num text-slate-300 shrink-0">
                          {l.playerCount}/{l.maxPlayers} · {l.isPrivate ? 'Private' : 'Public'}
                        </span>
                      </div>
                      <div className="space-y-1">
                        {l.players.length === 0 ? (
                          <div className="text-xs text-slate-500">Empty server</div>
                        ) : (
                          l.players.map((pl) => (
                            <div key={pl.playerId} className="text-xs text-slate-300 flex justify-between">
                              <span>{pl.name}</span>
                              <span className="font-mono-num text-slate-400">
                                Lv.{pl.currentLevel} · Rebirths {pl.rebirths}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                      <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-mono-num text-purple-300">
                          {l.bossFightActive ? 'FINAL BOSS ACTIVE' : 'Sanctum Idle'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => runAction({ action: 'admin_spawn_final_boss', lobbyId: l.id })}
                            className="px-2.5 py-1 rounded bg-purple-600/35 border border-purple-400/60 text-purple-200 text-[11px] font-bold cursor-pointer"
                          >
                            Spawn Final Boss
                          </button>
                          {(!l.isSystemPublic || (l.serverNumber ?? 0) > 25) && (
                            <button
                              onClick={() =>
                                requestDestructive(
                                  `Close Server ${l.name}?`,
                                  'All connected players in this server will be returned to the Main Lobby.',
                                  { action: 'admin_close_server', lobbyId: l.id }
                                )
                              }
                              className="px-2.5 py-1 rounded bg-rose-950 border border-rose-500/60 text-rose-200 text-[11px] font-bold cursor-pointer"
                            >
                              Close
                            </button>
                          )}
                        </div>
                      </div>
                      {l.activeBosses.length > 0 && (
                        <div className="pt-1 text-[11px] text-rose-300">
                          Chasing: {l.activeBosses.map((b) => `Lv.${b.levelId} ${b.name}`).join(', ')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 4. ECONOMY */}
            {section === 'economy' && (
              <div className="p-4 rounded-xl bg-[#131b29] border border-slate-800 space-y-4">
                <div className="text-sm font-display font-bold text-white">
                  Economy Manager · Target: {selectedPlayer?.name ?? targetPlayerId} ({formatMoney(selectedPlayer?.money ?? 0)})
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={econAmount}
                    onChange={(e) => setEconAmount(e.target.value)}
                    className="w-56 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white font-mono-num"
                    placeholder="Amount"
                  />
                  {[
                    { label: '+1M', val: 1e6 },
                    { label: '+100M', val: 1e8 },
                    { label: '+1B', val: 1e9 },
                    { label: '+1T', val: 1e12 },
                    { label: '+1Qa', val: 1e15 },
                  ].map((q) => (
                    <button
                      key={q.label}
                      onClick={() => runAction({ action: 'economy_add', amount: q.val })}
                      className="px-3 py-2 rounded-lg bg-emerald-600/30 hover:bg-emerald-600/50 border border-emerald-500/50 text-emerald-200 text-xs font-mono-num font-bold cursor-pointer"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => runAction({ action: 'economy_add', amount: Number(econAmount) || 0 })}
                    className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    Add Cash
                  </button>
                  <button
                    onClick={() => runAction({ action: 'economy_remove', amount: Number(econAmount) || 0 })}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    Remove Cash
                  </button>
                  <button
                    onClick={() => runAction({ action: 'economy_set', amount: Number(econAmount) || 0 })}
                    className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    Set Exact Cash
                  </button>
                  <button
                    onClick={() => runAction({ action: 'economy_unlimited' })}
                    className="px-4 py-2 rounded-lg bg-fuchsia-500 hover:bg-fuchsia-400 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    Unlimited Cash + TP
                  </button>
                  <button
                    onClick={() =>
                      requestDestructive(
                        `Reset Economy for ${selectedPlayer?.name ?? targetPlayerId}?`,
                        'Sets balance & vault money to $0 (automatic backup saved first).',
                        { action: 'economy_reset' }
                      )
                    }
                    className="px-4 py-2 rounded-lg bg-rose-950 border border-rose-500/70 text-rose-200 text-xs font-bold cursor-pointer"
                  >
                    Reset Money to $0
                  </button>
                </div>
              </div>
            )}

            {/* 5. EGGS */}
            {section === 'eggs' && (
              <div className="p-4 rounded-xl bg-[#131b29] border border-slate-800 space-y-4">
                <div className="text-sm font-display font-bold text-white">Egg Spawner &amp; Nest Controls</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1">Level (1–50)</label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={eggLevel}
                      onChange={(e) => setEggLevel(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Rarity</label>
                    <select
                      value={eggRarityIdx}
                      onChange={(e) => setEggRarityIdx(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    >
                      {RARITY_ORDER.map((r, i) => (
                        <option key={r} value={i}>{r}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Egg Size</label>
                    <select
                      value={eggSize}
                      onChange={(e) => setEggSize(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    >
                      {EGG_SIZE_ORDER.map((sz) => (
                        <option key={sz} value={sz}>{sz}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end">
                    <label className="flex items-center gap-2 text-slate-200 cursor-pointer pb-2">
                      <input
                        type="checkbox"
                        checked={eggInstant}
                        onChange={(e) => setEggInstant(e.target.checked)}
                      />
                      Instant Ready
                    </label>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() =>
                      runAction({
                        action: 'egg_spawn',
                        levelId: eggLevel,
                        rarityIndex: eggRarityIdx,
                        eggSize,
                        instantReady: eggInstant,
                      })
                    }
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    Spawn Egg in Base
                  </button>
                  <button
                    onClick={() => runAction({ action: 'egg_instant_hatch_all' })}
                    className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    Instant Ready All Base Eggs
                  </button>
                  <button
                    onClick={() => runAction({ action: 'egg_reset_nests', levelId: eggLevel, eggSize })}
                    className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    Reset Level {eggLevel} Nests
                  </button>
                  <button
                    onClick={() => runAction({ action: 'egg_reset_nests', levelId: 0 })}
                    className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Reset ALL 350 Nests
                  </button>
                  <button
                    onClick={() =>
                      requestDestructive(
                        `Clear All Base Eggs for ${selectedPlayer?.name ?? targetPlayerId}?`,
                        'Removes every incubating egg in the target player base (backup saved first).',
                        { action: 'egg_remove_all' }
                      )
                    }
                    className="px-4 py-2 rounded-lg bg-rose-950 border border-rose-500/70 text-rose-200 text-xs font-bold cursor-pointer"
                  >
                    Remove All Base Eggs
                  </button>
                </div>
              </div>
            )}

            {/* 6. PETS */}
            {section === 'pets' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[#131b29] border border-slate-800 space-y-4">
                  <div className="text-sm font-display font-bold text-white">Spawn Any of 350 Pets</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                    <div>
                      <label className="block text-slate-400 mb-1">Level (1–50)</label>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={petLevelFilter}
                        onChange={(e) => {
                          const lv = Math.max(1, Math.min(50, Number(e.target.value) || 1));
                          setPetLevelFilter(lv);
                          setPetId(`pet_l${lv}_divine`);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono-num"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-slate-400 mb-1">Pet Species</label>
                      <select
                        value={petId}
                        onChange={(e) => setPetId(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                      >
                        {filteredPets.map((p) => (
                          <option key={p.id} value={p.id}>
                            [{p.rarity}] {p.name} ({formatMoney(p.baseIncome)}/s)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Mutation</label>
                      <select
                        value={petMutation}
                        onChange={(e) => setPetMutation(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                      >
                        {MUTATION_ORDER.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Size</label>
                      <select
                        value={petSize}
                        onChange={(e) => setPetSize(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                      >
                        {EGG_SIZE_ORDER.map((sz) => (
                          <option key={sz} value={sz}>{sz}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Pet Level</label>
                      <input
                        value={petLevel}
                        onChange={(e) => setPetLevel(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono-num"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <input
                      value={petCustomIncome}
                      onChange={(e) => setPetCustomIncome(e.target.value)}
                      placeholder="Optional Custom $/s Override"
                      className="w-56 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono-num"
                    />
                    <button
                      onClick={() =>
                        runAction({
                          action: 'pet_spawn',
                          petId,
                          mutation: petMutation,
                          size: petSize,
                          level: Number(petLevel) || 1,
                          customIncome: petCustomIncome === '' ? undefined : Number(petCustomIncome),
                        })
                      }
                      className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                    >
                      Give Pet to Player
                    </button>
                    <button
                      onClick={() =>
                        requestDestructive(
                          `Clear All Pets for ${selectedPlayer?.name ?? targetPlayerId}?`,
                          'Removes every pet from this player (automatic backup saved first).',
                          { action: 'pet_clear_all' }
                        )
                      }
                      className="px-4 py-2 rounded-lg bg-rose-950 border border-rose-500/70 text-rose-200 font-bold cursor-pointer"
                    >
                      Clear All Pets
                    </button>
                  </div>
                </div>

                {/* Target Player Pet List */}
                {selectedPlayer && selectedPlayer.pets.length > 0 && (
                  <div className="p-4 rounded-xl bg-[#131b29] border border-slate-800 space-y-2">
                    <div className="text-xs font-bold text-slate-300">
                      {selectedPlayer.name}&apos;s Pets ({selectedPlayer.petCount})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto game-scroll">
                      {selectedPlayer.pets.map((p) => (
                        <div key={p.uid} className="px-3 py-2 rounded-lg bg-slate-900/80 border border-slate-800 flex items-center justify-between text-xs">
                          <span className="truncate text-slate-200">
                            {p.nickname} ({p.mutation} · {p.size} · Lv.{p.level})
                          </span>
                          <button
                            onClick={() => runAction({ action: 'pet_remove', petUid: p.uid })}
                            className="px-2 py-1 rounded bg-rose-950 text-rose-300 text-[11px] cursor-pointer ml-2 shrink-0"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 7. BOSSES & FINAL BOSS (ANIMUS WITCH HUNTER) */}
            {section === 'bosses' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[#1b1029] border border-purple-500/60 space-y-3">
                  <div className="text-sm font-display font-extrabold text-purple-200">
                    LEVEL 50 FINAL BOSS — ANIMUS WITCH HUNTER CONTROLS
                  </div>
                  <p className="text-xs text-slate-300">
                    Test or manage the Level 50 Final Boss encounter and exclusive Animus Witch Hunter Egg/Pet rewards on the selected server and target player.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => runAction({ action: 'admin_spawn_final_boss' })}
                      className="px-4 py-2 rounded-lg bg-purple-500 hover:bg-purple-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      Spawn / Reset Animus Witch Hunter
                    </button>
                    <button
                      onClick={() => runAction({ action: 'teleport_self', levelId: 52 })}
                      className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      Teleport Self to Final Boss Sanctum
                    </button>
                    <button
                      onClick={() => runAction({ action: 'admin_award_animus_egg' })}
                      className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      Award Test Animus Witch Hunter Egg
                    </button>
                    <button
                      onClick={() => runAction({ action: 'admin_remove_animus_egg' })}
                      className="px-4 py-2 rounded-lg bg-rose-950 border border-rose-500/70 text-rose-200 text-xs font-bold cursor-pointer"
                    >
                      Remove Test Animus Egg / Pet
                    </button>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#131b29] border border-slate-800 space-y-4">
                  <div className="text-sm font-display font-bold text-white">50 Massive Bosses Controller</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block text-slate-400 mb-1">Select Boss (Lv.1–50)</label>
                      <select
                        value={bossLevelId}
                        onChange={(e) => {
                          const lv = Number(e.target.value);
                          setBossLevelId(lv);
                          const b = BOSSES[lv - 1];
                          if (b) {
                            setBossSpeedInput(String(b.chaseSpeed));
                            setBossScaleInput(String(b.scale));
                          }
                        }}
                        className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                      >
                        {BOSSES.map((b) => (
                          <option key={b.id} value={b.levelId}>
                            Lv.{b.levelId} · {b.name} ({b.scale}x · {b.chaseSpeed} m/s)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Custom Speed (m/s)</label>
                      <div className="flex gap-1.5">
                        <input
                          value={bossSpeedInput}
                          onChange={(e) => setBossSpeedInput(e.target.value)}
                          className="flex-1 px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono-num"
                        />
                        <button
                          onClick={() => runAction({ action: 'boss_set_speed', levelId: bossLevelId, speed: Number(bossSpeedInput) })}
                          className="px-3 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold cursor-pointer"
                        >
                          Set
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Custom Scale (1–60x)</label>
                      <div className="flex gap-1.5">
                        <input
                          value={bossScaleInput}
                          onChange={(e) => setBossScaleInput(e.target.value)}
                          className="flex-1 px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono-num"
                        />
                        <button
                          onClick={() => runAction({ action: 'boss_set_scale', levelId: bossLevelId, scale: Number(bossScaleInput) })}
                          className="px-3 py-2 rounded-lg bg-fuchsia-500 text-slate-950 font-bold cursor-pointer"
                        >
                          Set
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => runAction({ action: 'boss_wake', levelId: bossLevelId })}
                      className="px-4 py-2 rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      Wake &amp; Chase Target
                    </button>
                    <button
                      onClick={() => runAction({ action: 'boss_sleep', levelId: bossLevelId })}
                      className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      Put Boss to Sleep
                    </button>
                    <button
                      onClick={() => runAction({ action: 'boss_teleport', levelId: bossLevelId })}
                      className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      Teleport Boss Near Target
                    </button>
                    <button
                      onClick={() => runAction({ action: 'boss_reset_all' })}
                      className="px-4 py-2 rounded-lg bg-emerald-600/30 border border-emerald-500/60 text-emerald-200 text-xs font-bold cursor-pointer"
                    >
                      Reset ALL 50 Bosses to Sleep
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 8. LEVELS & TELEPORT */}
            {section === 'levels' && (
              <div className="p-4 rounded-xl bg-[#131b29] border border-slate-800 space-y-4">
                <div className="text-sm font-display font-bold text-white">
                  Instant Arena Teleport (Start / Levels 1–50 / Finish / Level 52 Final Boss Sanctum)
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="number"
                    min={0}
                    max={52}
                    value={tpLevel}
                    onChange={(e) => setTpLevel(Math.max(0, Math.min(52, Number(e.target.value) || 0)))}
                    className="w-28 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono-num"
                  />
                  <button
                    onClick={() => runAction({ action: 'teleport_self', levelId: tpLevel })}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer"
                  >
                    Teleport Self to Lv.{tpLevel}
                  </button>
                  {[
                    { label: 'Start Safe Base', lv: 0 },
                    { label: 'Lv.1 Farm', lv: 1 },
                    { label: 'Lv.10 Jungle', lv: 10 },
                    { label: 'Lv.25 Volcano', lv: 25 },
                    { label: 'Lv.40 Sky', lv: 40 },
                    { label: 'Lv.50 Eternal', lv: 50 },
                    { label: 'Finish Sanctuary', lv: 51 },
                    { label: 'Final Boss Sanctum', lv: 52 },
                  ].map((q) => (
                    <button
                      key={q.lv}
                      onClick={() => runAction({ action: 'teleport_self', levelId: q.lv })}
                      className={`px-3 py-2 rounded-lg font-semibold cursor-pointer ${
                        q.lv === 52
                          ? 'bg-purple-600/35 border border-purple-400/70 text-purple-200 hover:bg-purple-600/50'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 9. WORLD EVENTS */}
            {section === 'events' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[#131b29] border border-slate-800 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-400">Currently Active Event</div>
                    <div className="font-display font-bold text-base text-white">
                      {overview?.activeEvent ? overview.activeEvent.name : 'None'}
                    </div>
                  </div>
                  {overview?.activeEvent && (
                    <button
                      onClick={() => runAction({ action: 'event_stop' })}
                      className="px-4 py-2 rounded-lg bg-rose-950 border border-rose-500/70 text-rose-200 text-xs font-bold cursor-pointer"
                    >
                      Stop Active Event
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {SPECIAL_EVENTS.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-3.5 rounded-xl bg-[#131b29] border border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-display font-bold text-sm text-white">{ev.name}</div>
                        <div className="text-[11px] text-slate-400">{ev.description}</div>
                      </div>
                      <button
                        onClick={() => runAction({ action: 'event_start', eventId: ev.id })}
                        className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shrink-0 cursor-pointer"
                      >
                        Start
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 10. SERVER, GOD MODE & BACKUPS */}
            {section === 'server' && (
              <div className="space-y-4">
                {/* God Mode Toggles */}
                <div className="p-4 rounded-xl bg-[#131b29] border border-slate-800 space-y-3">
                  <div className="font-display font-bold text-sm text-white">Super Admin God Mode &amp; Movement</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                    {(
                      [
                        ['invisible', 'Server-Enforced Invisible'],
                        ['fly', 'Fly Mode (Space / Shift)'],
                        ['noclip', 'No-Clip Through Obstacles'],
                        ['invincible', 'Boss Invincibility'],
                        ['infiniteSprint', 'Infinite Sprint Stamina'],
                      ] as Array<[keyof AdminGodState, string]>
                    ).map(([k, label]) => (
                      <button
                        key={k}
                        onClick={() => onUpdateGod({ [k]: !god[k] })}
                        className={`px-3 py-2.5 rounded-lg border font-bold text-left cursor-pointer ${
                          god[k]
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                            : 'bg-slate-900 border-slate-700 text-slate-400'
                        }`}
                      >
                        {label}: {god[k] ? 'ON' : 'OFF'}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 text-xs pt-1">
                    <span className="text-slate-300 font-semibold">Speed Multiplier:</span>
                    <input
                      type="range"
                      min={1}
                      max={15}
                      step={0.5}
                      value={god.speedMultiplier}
                      onChange={(e) => onUpdateGod({ speedMultiplier: Number(e.target.value) })}
                      className="w-48 accent-amber-400"
                    />
                    <span className="font-mono-num font-bold text-amber-300">{god.speedMultiplier.toFixed(1)}x</span>
                  </div>
                </div>

                {/* Global Broadcast */}
                <div className="p-4 rounded-xl bg-[#131b29] border border-slate-800 space-y-2.5">
                  <div className="font-display font-bold text-sm text-white">Global Server Announcement</div>
                  <div className="flex gap-2">
                    <input
                      value={broadcastText}
                      onChange={(e) => setBroadcastText(e.target.value)}
                      maxLength={180}
                      placeholder="Message to broadcast to all online players..."
                      className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                    <button
                      onClick={() => {
                        if (!broadcastText.trim()) return;
                        runAction({ action: 'server_broadcast', message: broadcastText.trim() });
                        setBroadcastText('');
                      }}
                      className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      Broadcast
                    </button>
                  </div>
                </div>

                {/* Backups & Restore */}
                <div className="p-4 rounded-xl bg-[#131b29] border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="font-display font-bold text-sm text-white flex items-center gap-2">
                      <Database className="w-4 h-4 text-violet-400" />
                      Player Profile Backups ({overview?.backups.length ?? 0})
                    </div>
                    <button
                      onClick={() => runAction({ action: 'player_backup', reason: 'Manual Snapshot' })}
                      className="px-3 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      Create Backup Now
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-52 overflow-y-auto game-scroll">
                    {(overview?.backups ?? []).map((b) => (
                      <div key={b.id} className="px-3 py-2 rounded-lg bg-slate-900/80 border border-slate-800 flex items-center justify-between text-xs">
                        <div className="min-w-0">
                          <span className="font-bold text-slate-100">{b.playerName}</span>{' '}
                          <span className="text-slate-400">— {b.reason}</span>
                          <div className="text-[10px] font-mono-num text-slate-500">
                            {b.id} · {new Date(b.createdAt).toLocaleString()}
                          </div>
                        </div>
                        <button
                          onClick={() => runAction({ action: 'player_restore_backup', backupId: b.id })}
                          className="px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold shrink-0 ml-2 cursor-pointer"
                        >
                          Restore
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 11. SECURITY LOGS */}
            {section === 'logs' && (
              <div className="p-4 rounded-xl bg-[#131b29] border border-slate-800 space-y-2">
                <div className="font-display font-bold text-sm text-white">
                  Immutable Audit &amp; Security Log ({overview?.logs.length ?? 0})
                </div>
                <div className="space-y-1.5 max-h-[55vh] overflow-y-auto game-scroll font-mono-num text-[11px]">
                  {(overview?.logs ?? []).map((log) => (
                    <div
                      key={log.id}
                      className={`px-3 py-2 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                        log.ok
                          ? 'bg-slate-900/75 border-slate-800 text-slate-200'
                          : 'bg-rose-950/50 border-rose-500/50 text-rose-200'
                      }`}
                    >
                      <span>
                        <strong className="text-amber-300">{log.action}</strong> [{log.target}] — {log.details}
                      </span>
                      <span className="text-slate-400">
                        {log.actorEmail} · {new Date(log.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Explicit Confirmation Dialog for Destructive Actions */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/75">
          <div className="w-full max-w-md rounded-2xl bg-[#121926] border border-rose-500/70 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2.5 text-rose-300 font-display font-bold text-base">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>{pendingConfirm.title}</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{pendingConfirm.detail}</p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setPendingConfirm(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const p = pendingConfirm.payload;
                  setPendingConfirm(null);
                  runAction(p);
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                Confirm Destructive Action
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const StatBox: React.FC<{ label: string; value: string; accent: string }> = ({ label, value, accent }) => (
  <div className="p-4 rounded-xl bg-[#131b29] border border-slate-800">
    <div className="text-xs text-slate-400">{label}</div>
    <div className={`mt-1 font-display font-extrabold text-2xl font-mono-num ${accent}`}>{value}</div>
  </div>
);
