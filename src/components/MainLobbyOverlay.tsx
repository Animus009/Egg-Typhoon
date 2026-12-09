import React, { useMemo, useState } from 'react';
import {
  Check,
  Cloud,
  Crown,
  Globe,
  Info,
  KeyRound,
  Lock,
  Music,
  Play,
  RefreshCw,
  Search,
  Server,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AudioSettings } from '../game/audio.ts';
import { crazyGames } from '../game/crazyGames.ts';
import type { HudTelemetry } from '../game/engine.ts';
import { type ConnectionMode, getSavedServerUrl } from '../game/netClient.ts';
import { formatMoney } from '../shared/format.ts';
import type {
  GraphicsQuality,
  LobbySummary,
  MainLobbySnapshot,
  PlayerProfile,
} from '../shared/types.ts';

interface Props {
  connected: boolean;
  connectionMode: ConnectionMode;
  profile: PlayerProfile | null;
  mainLobby: MainLobbySnapshot | null;
  lobbies: LobbySummary[];
  telemetry: HudTelemetry;
  errorBanner: string | null;
  onDismissError: () => void;
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  onPlayMatchmake: () => void;
  onJoinLobby: (lobbyId?: string, code?: string, inviteToken?: string) => void;
  onRefreshLobbies: () => void;
  onOpenLeaderboard: () => void;
  onOpenPrivateLobby: () => void;
  onOpenCredits: () => void;
  onReconnectServer: (customUrl: string) => void;
  publicDrawerOpen: boolean;
  onSetPublicDrawerOpen: (open: boolean) => void;
  audioSettings: AudioSettings;
  onToggleMute: () => void;
  onToggleBgm: () => void;
  onMusicVolumeChange: (v: number) => void;
  onSfxVolumeChange: (v: number) => void;
  graphicsQuality: GraphicsQuality;
  onChangeGraphicsQuality: (q: GraphicsQuality) => void;
  isSuperAdmin: boolean;
  onOpenAdminPanel: () => void;
  cloudUserEmail: string | null;
  onSignInCloudMultiplayer: () => void;
  onSignOutCloudMultiplayer: () => void;
  toast: { kind: string; message: string } | null;
}

export const MainLobbyOverlay: React.FC<Props> = ({
  connected,
  connectionMode,
  profile,
  mainLobby,
  lobbies,
  telemetry,
  errorBanner,
  onDismissError,
  playerName,
  onPlayerNameChange,
  onPlayMatchmake,
  onJoinLobby,
  onRefreshLobbies,
  onOpenLeaderboard,
  onOpenPrivateLobby,
  onOpenCredits,
  onReconnectServer,
  publicDrawerOpen,
  onSetPublicDrawerOpen,
  audioSettings,
  onToggleMute,
  onToggleBgm,
  onMusicVolumeChange,
  onSfxVolumeChange,
  graphicsQuality,
  onChangeGraphicsQuality,
  isSuperAdmin,
  onOpenAdminPanel,
  cloudUserEmail,
  onSignInCloudMultiplayer,
  onSignOutCloudMultiplayer,
  toast,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(playerName);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [serverConfigOpen, setServerConfigOpen] = useState(false);
  const [customUrl, setCustomUrl] = useState(() => getSavedServerUrl());
  const [serverSearch, setServerSearch] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const onCrazyGames = crazyGames.isCrazyGamesHost();

  const publicServers = useMemo(() => {
    const pubs = lobbies
      .filter((l) => !l.isPrivate)
      .sort((a, b) => (a.serverNumber ?? 9999) - (b.serverNumber ?? 9999));
    return pubs.filter((s) => {
      if (openOnly && s.playerCount >= s.maxPlayers) return false;
      if (serverSearch.trim()) {
        const q = serverSearch.trim().toLowerCase();
        return (
          s.name.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q) ||
          String(s.serverNumber ?? '').includes(q)
        );
      }
      return true;
    });
  }, [lobbies, openOnly, serverSearch]);

  const totalPublicCount = useMemo(
    () => lobbies.filter((l) => !l.isPrivate).length,
    [lobbies]
  );

  const openPublicSlots = useMemo(
    () =>
      lobbies
        .filter((l) => !l.isPrivate)
        .reduce((acc, l) => acc + Math.max(0, l.maxPlayers - l.playerCount), 0),
    [lobbies]
  );

  const commitName = () => {
    const clean = draftName.trim().slice(0, 18);
    if (clean) onPlayerNameChange(clean);
    setEditingName(false);
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 md:p-4">
      {/* TOP BAR — EDGE-DOCKED SO 3D MAIN LOBBY PARK STAYS WIDE OPEN */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left Brand + Developer Credit + Live Network Stats */}
        <div className="pointer-events-auto bg-[#0c1320]/92 border border-slate-700/80 rounded-xl px-4 py-3 shadow-2xl max-w-md">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-slate-950 font-display font-extrabold text-lg shrink-0 shadow">
              ED
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display font-extrabold text-base md:text-lg tracking-wide text-amber-200 leading-none">
                  EGG DASH: PET TYCOON
                </h1>
                <span className="text-[10px] font-mono-num font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-950 border border-emerald-500/50 text-emerald-300">
                  MAIN LOBBY
                </span>
              </div>
              <div className="mt-1 text-[10px] font-mono-num font-bold tracking-[0.12em] text-amber-300/90 uppercase">
                DEVELOPED BY ANIKET MUKHERJEE
              </div>
            </div>
          </div>

          <div className="mt-2.5 pt-2 border-t border-slate-800/90 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono-num text-slate-300">
            <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
              <Users className="w-3.5 h-3.5" />
              Hub {mainLobby?.onlineCount ?? 1}/{mainLobby?.capacity ?? 120}
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-sky-300 font-semibold">
              {Math.max(25, mainLobby?.publicServerCount ?? totalPublicCount)} Public Servers
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-300">
              {mainLobby?.totalArenaPlayers ?? 0} In Arenas
            </span>
            {profile && (
              <>
                <span className="text-slate-600">·</span>
                <span className="text-amber-300 font-bold">{formatMoney(profile.money)}</span>
              </>
            )}
          </div>

          {!onCrazyGames && connectionMode === 'local' && !cloudUserEmail && (
            <div className="mt-2 pt-2 border-t border-slate-800/90 flex items-center justify-between gap-2">
              <span className="text-[11px] text-amber-200 font-semibold">
                Offline Solo — sign in to play Cloud Multiplayer!
              </span>
              <button
                onClick={onSignInCloudMultiplayer}
                className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[11px] shrink-0 cursor-pointer"
              >
                Sign In (Google)
              </button>
            </div>
          )}

          {connectionMode === 'cloud' && (
            <div className="mt-2 pt-2 border-t border-slate-800/90 flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                <Globe className="w-3.5 h-3.5" />
                Cloud Multiplayer Online
              </span>
              {cloudUserEmail && (
                <span className="text-slate-400 font-mono-num truncate max-w-44">{cloudUserEmail}</span>
              )}
            </div>
          )}
        </div>

        {/* Top-Center Alerts (Errors / Toasts) */}
        <div className="hidden md:flex flex-col items-center gap-2 max-w-md">
          {errorBanner && (
            <div className="pointer-events-auto px-4 py-2.5 rounded-xl bg-rose-950/95 border-2 border-rose-400 text-xs font-bold text-rose-100 shadow-2xl flex items-center gap-3">
              <span>{errorBanner}</span>
              <button
                onClick={onDismissError}
                className="text-rose-200 hover:text-white cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {toast && (
            <div
              className={`px-4 py-2 rounded-xl border text-xs font-semibold shadow-xl ${
                toast.kind === 'error'
                  ? 'bg-rose-950/95 border-rose-500/70 text-rose-100'
                  : toast.kind === 'broadcast' || toast.kind === 'finish'
                  ? 'bg-amber-950/95 border-yellow-400 text-yellow-200'
                  : 'bg-[#0e1624]/95 border-slate-600/80 text-slate-100'
              }`}
            >
              {toast.message}
            </div>
          )}
          {!connected && (
            <div className="px-4 py-2 rounded-xl bg-amber-950/95 border border-amber-500/70 text-xs font-semibold text-amber-200">
              Connecting to game server ({connectionMode})...
            </div>
          )}
        </div>

        {/* Top-Right Player Profile, Leaderboard, Credits & Settings */}
        <div className="pointer-events-auto flex flex-col items-end gap-2 relative">
          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Hunter Name Editor */}
            {editingName ? (
              <div className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#0c1320]/95 border border-amber-400">
                <input
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitName();
                    if (e.key === 'Escape') setEditingName(false);
                  }}
                  maxLength={18}
                  autoFocus
                  className="bg-transparent text-xs text-white font-semibold w-28 focus:outline-none"
                />
                <button
                  onClick={commitName}
                  className="p-1 rounded bg-emerald-500 text-slate-950 cursor-pointer"
                  title="Save Name"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  setDraftName(playerName);
                  setEditingName(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0c1320]/92 hover:bg-[#172235] border border-slate-700/80 text-xs font-semibold text-slate-100 cursor-pointer"
                title="Click to rename your character"
              >
                <User className="w-3.5 h-3.5 text-amber-400" />
                <span className="max-w-28 truncate">{playerName}</span>
              </button>
            )}

            <button
              onClick={onOpenLeaderboard}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0c1320]/92 hover:bg-[#172235] border border-amber-500/50 text-xs font-bold text-amber-200 cursor-pointer"
              title="Global Top 50 Leaderboard"
            >
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Leaderboard</span>
            </button>

            <button
              onClick={onOpenCredits}
              className="p-2 rounded-xl bg-[#0c1320]/92 hover:bg-[#172235] border border-slate-700/80 text-slate-200 cursor-pointer"
              title="About & Credits"
            >
              <Info className="w-4 h-4 text-sky-300" />
            </button>

            <button
              onClick={onToggleBgm}
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                audioSettings.bgmEnabled && !audioSettings.muted
                  ? 'bg-emerald-950/90 hover:bg-emerald-900/90 border-emerald-500/70 text-emerald-200'
                  : 'bg-[#0c1320]/92 hover:bg-[#172235] border-slate-700/80 text-slate-400'
              }`}
              title={audioSettings.bgmEnabled && !audioSettings.muted ? 'Turn Background Music Off' : 'Turn Background Music On'}
            >
              <Music className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {audioSettings.bgmEnabled && !audioSettings.muted ? 'Music On' : 'Music Off'}
              </span>
            </button>

            <button
              onClick={onToggleMute}
              className="p-2 rounded-xl bg-[#0c1320]/92 hover:bg-[#172235] border border-slate-700/80 text-slate-200 cursor-pointer"
              title={audioSettings.muted ? 'Unmute Sound' : 'Mute Sound'}
            >
              {audioSettings.muted ? (
                <VolumeX className="w-4 h-4 text-slate-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-slate-200" />
              )}
            </button>

            <button
              onClick={() => setSettingsOpen((v) => !v)}
              className={`p-2 rounded-xl border text-slate-200 cursor-pointer ${
                settingsOpen
                  ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                  : 'bg-[#0c1320]/92 hover:bg-[#172235] border-slate-700/80'
              }`}
              title="Audio, Graphics & Server Connection"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            {isSuperAdmin && (
              <button
                onClick={onOpenAdminPanel}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/25 hover:bg-amber-500/40 border border-amber-400 text-xs font-bold text-amber-200 cursor-pointer"
                title="Super Admin Command Center"
              >
                <Crown className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Admin</span>
              </button>
            )}
          </div>

          {/* Settings Popover */}
          {settingsOpen && (
            <div className="w-72 p-4 rounded-xl bg-[#0c1320]/96 border border-slate-700 shadow-2xl space-y-3.5 text-xs">
              <div className="flex items-center justify-between font-display font-bold text-slate-100">
                <span>Settings &amp; About</span>
                <button
                  onClick={() => setSettingsOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-2.5">
                <button
                  onClick={onToggleBgm}
                  className={`w-full py-1.5 px-2.5 rounded-lg font-semibold cursor-pointer border flex items-center justify-between ${
                    audioSettings.bgmEnabled && !audioSettings.muted
                      ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-200'
                      : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5" />
                    Background Music
                  </span>
                  <span className="font-mono-num text-[11px] font-bold">
                    {audioSettings.bgmEnabled && !audioSettings.muted ? 'ON' : 'OFF'}
                  </span>
                </button>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-300 mb-1">
                    <span>Music Volume</span>
                    <span className="font-mono-num text-amber-300">
                      {Math.round(audioSettings.musicVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={audioSettings.musicVolume}
                    onChange={(e) => onMusicVolumeChange(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-300 mb-1">
                    <span>SFX Volume</span>
                    <span className="font-mono-num text-amber-300">
                      {Math.round(audioSettings.sfxVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={audioSettings.sfxVolume}
                    onChange={(e) => onSfxVolumeChange(Number(e.target.value))}
                    className="w-full accent-sky-400"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800 space-y-1.5">
                <div className="text-[11px] text-slate-300 font-semibold">Graphics Quality</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                    <button
                      key={q}
                      onClick={() => onChangeGraphicsQuality(q)}
                      className={`py-1.5 rounded-lg font-bold capitalize cursor-pointer ${
                        graphicsQuality === q
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800 space-y-2">
                <button
                  onClick={() => setServerConfigOpen((v) => !v)}
                  className="w-full py-1.5 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Cloud className="w-3.5 h-3.5 text-sky-400" />
                    Custom Server URL
                  </span>
                  <span className="text-[10px] font-mono-num text-slate-400">{connectionMode}</span>
                </button>
                {serverConfigOpen && (
                  <div className="space-y-1.5">
                    <input
                      value={customUrl}
                      onChange={(e) => setCustomUrl(e.target.value)}
                      placeholder="https://your-server.example.com"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-white font-mono-num"
                    />
                    <button
                      onClick={() => {
                        onReconnectServer(customUrl.trim());
                        setServerConfigOpen(false);
                      }}
                      className="w-full py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold cursor-pointer"
                    >
                      Reconnect Server
                    </button>
                  </div>
                )}
                {!onCrazyGames &&
                  (cloudUserEmail ? (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-[11px]">
                      <span className="text-emerald-200 truncate">{cloudUserEmail}</span>
                      <button
                        onClick={onSignOutCloudMultiplayer}
                        className="text-rose-300 hover:text-rose-200 font-bold shrink-0 cursor-pointer"
                      >
                        Sign Out
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={onSignInCloudMultiplayer}
                      className="w-full py-1.5 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer"
                    >
                      Sign In with Google (Cloud Multiplayer)
                    </button>
                  ))}
              </div>

              <div className="pt-2 border-t border-slate-800 text-center space-y-1">
                <div className="text-[10px] font-mono-num font-bold tracking-widest text-amber-300">
                  DEVELOPED BY ANIKET MUKHERJEE
                </div>
                <button
                  onClick={() => {
                    setSettingsOpen(false);
                    onOpenCredits();
                  }}
                  className="text-[11px] text-sky-300 hover:text-sky-200 underline cursor-pointer"
                >
                  View Full Credits &amp; Controls
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MOBILE ERROR BANNER */}
      {errorBanner && (
        <div className="md:hidden pointer-events-auto self-center px-4 py-2.5 rounded-xl bg-rose-950/95 border-2 border-rose-400 text-xs font-bold text-rose-100 shadow-2xl flex items-center gap-3">
          <span>{errorBanner}</span>
          <button onClick={onDismissError} className="text-rose-200 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* BOTTOM ACTION BAR — PRIMARY MATCHMAKING CTA & LANDMARK PROMPT */}
      <div className="flex flex-col items-center gap-2.5">
        {/* Interactive 3D Landmark Prompt when walking near Portal, Leaderboard, Public/Private Pavilions */}
        {telemetry.hint && (
          <button
            onClick={() => telemetry.hint?.action()}
            className="pointer-events-auto flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[#0c1320]/95 border-2 shadow-2xl transition-transform active:scale-95 cursor-pointer"
            style={{ borderColor: telemetry.hint.accent }}
          >
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center font-mono-num font-extrabold text-sm text-slate-950 shrink-0"
              style={{ backgroundColor: telemetry.hint.accent }}
            >
              E
            </span>
            <div className="text-left">
              <div className="text-sm font-bold text-white leading-tight">
                {telemetry.hint.label}
              </div>
              {telemetry.hint.sublabel && (
                <div className="text-[11px] text-slate-300">{telemetry.hint.sublabel}</div>
              )}
            </div>
          </button>
        )}

        {/* Primary Matchmaking & Lobby Controls Dock */}
        <div className="pointer-events-auto bg-[#0c1320]/94 border border-slate-700/85 rounded-2xl p-2 shadow-2xl flex flex-wrap items-center justify-center gap-2 max-w-[96vw]">
          <button
            onClick={onPlayMatchmake}
            className="inline-flex items-center gap-2.5 px-6 py-3 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:from-amber-300 hover:to-yellow-300 text-slate-950 font-display font-extrabold text-sm md:text-base tracking-wide shadow-lg shadow-amber-500/20 transition-transform active:scale-95 cursor-pointer"
          >
            <Play className="w-5 h-5 fill-slate-950" />
            <span>PLAY — ENTER EGG WORLD</span>
          </button>

          <button
            onClick={() => {
              onRefreshLobbies();
              onSetPublicDrawerOpen(!publicDrawerOpen);
            }}
            className={`inline-flex items-center gap-2 px-4 py-3 rounded-xl border text-xs md:text-sm font-bold transition-colors cursor-pointer ${
              publicDrawerOpen
                ? 'bg-sky-500 text-slate-950 border-sky-300'
                : 'bg-[#152033] hover:bg-[#1e2d47] border-slate-700 text-slate-100'
            }`}
          >
            <Server className="w-4 h-4 text-sky-400" />
            <span>Public Servers ({Math.max(25, totalPublicCount)})</span>
          </button>

          <button
            onClick={onOpenPrivateLobby}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-[#152033] hover:bg-[#1e2d47] border border-violet-500/60 text-xs md:text-sm font-bold text-violet-200 transition-colors cursor-pointer"
          >
            <Lock className="w-4 h-4 text-violet-400" />
            <span>Create / Join Private Lobby</span>
          </button>

          <button
            onClick={onOpenLeaderboard}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-[#152033] hover:bg-[#1e2d47] border border-amber-500/50 text-xs md:text-sm font-bold text-amber-200 transition-colors cursor-pointer"
          >
            <Trophy className="w-4 h-4 text-amber-400" />
            <span>Global Top 50</span>
          </button>
        </div>

        <div className="text-[11px] font-mono-num text-slate-200/90 bg-[#0c1320]/80 border border-slate-700/60 rounded-lg px-3 py-1">
          WASD to walk Main Lobby Park · Drag mouse to look · Space to jump · Walk to landmarks or press PLAY
        </div>
      </div>

      {/* SLIDE-OVER PUBLIC SERVER BROWSER DRAWER (25+ AUTO-SCALING SERVERS) */}
      {publicDrawerOpen && (
        <div
          className="fixed inset-0 z-30 pointer-events-auto flex justify-end bg-black/55"
          onClick={(e) => {
            if (e.target === e.currentTarget) onSetPublicDrawerOpen(false);
          }}
        >
          <div className="w-full max-w-lg h-full bg-[#0d1422] border-l border-slate-700/85 shadow-2xl flex flex-col">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-extrabold text-lg text-white flex items-center gap-2">
                  <Globe className="w-5 h-5 text-sky-400" />
                  <span>Public Game Servers ({Math.max(25, totalPublicCount)})</span>
                </h2>
                <p className="text-xs text-slate-400 font-mono-num mt-0.5">
                  {openPublicSlots} open slots · Auto-scales beyond 25 servers when full
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={onRefreshLobbies}
                  className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  title="Refresh Server Pool"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
                <button
                  onClick={() => onSetPublicDrawerOpen(false)}
                  className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  aria-label="Close public servers"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 border-b border-slate-800 space-y-2.5 bg-[#0f1828]">
              <button
                onClick={() => {
                  onSetPublicDrawerOpen(false);
                  onPlayMatchmake();
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-extrabold text-xs tracking-wide flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>AUTO-MATCHMAKE INTO OPEN PUBLIC SERVER</span>
              </button>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={serverSearch}
                    onChange={(e) => setServerSearch(e.target.value)}
                    placeholder="Search Public Server 1..25+ or code..."
                    className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-400"
                  />
                </div>
                <button
                  onClick={() => setOpenOnly((v) => !v)}
                  className={`px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer whitespace-nowrap ${
                    openOnly
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                  }`}
                >
                  Open Only
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto game-scroll p-4 space-y-2">
              {publicServers.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400 border border-dashed border-slate-700 rounded-xl">
                  No matching public servers. Press Auto-Matchmake to spin up a fresh server instantly!
                </div>
              ) : (
                publicServers.map((srv) => {
                  const isFull = srv.playerCount >= srv.maxPlayers;
                  return (
                    <div
                      key={srv.id}
                      className="p-3.5 rounded-xl bg-[#141e30] border border-slate-700/80 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display font-bold text-sm text-white truncate">
                            {srv.name}
                          </span>
                          <span className="text-[10px] font-mono-num text-slate-400">
                            {srv.code}
                          </span>
                          {srv.bossFightActive && (
                            <span className="text-[10px] font-mono-num font-bold text-rose-300 bg-rose-950/80 border border-rose-500/50 px-1.5 py-0.5 rounded">
                              FINAL BOSS
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-[11px] font-mono-num text-slate-400 flex items-center gap-2">
                          <span className={isFull ? 'text-rose-300 font-bold' : 'text-emerald-300 font-bold'}>
                            {srv.playerCount}/{srv.maxPlayers} Players
                          </span>
                          {srv.players.length > 0 && (
                            <>
                              <span>·</span>
                              <span className="truncate">
                                {srv.players.map((p) => p.name).join(', ')}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <button
                        disabled={isFull}
                        onClick={() => {
                          onSetPublicDrawerOpen(false);
                          onJoinLobby(srv.id);
                        }}
                        className={`shrink-0 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                          isFull
                            ? 'bg-slate-800 text-rose-300 border border-rose-500/40 cursor-not-allowed'
                            : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                        }`}
                      >
                        {isFull ? 'FULL' : 'Join'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="px-4 py-3 border-t border-slate-800 bg-[#0b111d] flex items-center justify-between text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-violet-400" />
                Want friends only?
              </span>
              <button
                onClick={() => {
                  onSetPublicDrawerOpen(false);
                  onOpenPrivateLobby();
                }}
                className="text-violet-300 hover:text-violet-200 font-bold cursor-pointer"
              >
                Create Private Lobby →
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
