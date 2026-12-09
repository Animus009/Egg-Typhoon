import { Component, Suspense, lazy, type ErrorInfo, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { type FinalBossBanner, FinalBossHud } from './components/FinalBossHud.tsx';
import type { ActiveModal, HatchRevealData } from './components/GameHud.tsx';
import { LeaderboardModal } from './components/LeaderboardModal.tsx';
import { MainLobbyOverlay } from './components/MainLobbyOverlay.tsx';
import { PrivateLobbyModal } from './components/PrivateLobbyModal.tsx';
import { type AudioSettings, soundEngine } from './game/audio.ts';
import { crazyGames } from './game/crazyGames.ts';
import type { GameEngine, HudTelemetry, MainLobbyLandmarkAction } from './game/engine.ts';
import {
  type ConnectionMode,
  MultiplayerClient,
  getOrCreateLocalPlayerId,
  getSavedPlayerName,
  savePlayerName,
} from './game/netClient.ts';
import type { EggSize, Rarity } from './shared/format.ts';
import type {
  AdminGodState,
  ClientMessage,
  GlobalLeaderboardData,
  GraphicsQuality,
  LobbySnapshot,
  LobbySummary,
  MainLobbySnapshot,
  PlayerProfile,
  ServerMessage,
} from './shared/types.ts';

const GameHud = lazy(() => import('./components/GameHud.tsx').then((m) => ({ default: m.GameHud })));
const GameModals = lazy(() => import('./components/GameModals.tsx').then((m) => ({ default: m.GameModals })));
const FeatureModals = lazy(() => import('./components/FeatureModals.tsx').then((m) => ({ default: m.FeatureModals })));
const SanctuaryModals = lazy(() => import('./components/SanctuaryModals.tsx').then((m) => ({ default: m.SanctuaryModals })));
const AdminAuthModal = lazy(() => import('./components/AdminPanelModal.tsx').then((m) => ({ default: m.AdminAuthModal })));
const AdminPanelModal = lazy(() => import('./components/AdminPanelModal.tsx').then((m) => ({ default: m.AdminPanelModal })));

import type { WheelSpinResultData } from './components/SanctuaryModals.tsx';

const INITIAL_TELEMETRY: HudTelemetry = {
  stamina: 100,
  inSafeZone: true,
  currentLevel: 0,
  progressPct: 0,
  distanceToFinish: 2232,
  speedStat: 10,
  slowMode: false,
  hint: null,
  nearbyGuardAlert: false,
  activeBossName: null,
  activeBossState: null,
  activeBossSpeed: null,
  activeBossScale: null,
  activeBiomeName: 'Main Lobby Central Park',
  onTreadmillTier: null,
  isKnockedDown: false,
  activeEvent: null,
  pendingTradeCount: 0,
  eggResetWave: null,
  nearbyBoss: null,
};

const DEFAULT_GOD: AdminGodState = {
  invisible: true,
  fly: false,
  noclip: false,
  invincible: true,
  infiniteSprint: true,
  speedMultiplier: 1,
};

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected error occurred.' };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="w-screen h-screen bg-[#0e131a] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full p-6 rounded-2xl bg-[#141c28] border border-rose-500/60 space-y-3 text-center">
            <h2 className="font-display font-bold text-lg text-rose-300">Something went wrong</h2>
            <p className="text-xs text-slate-300 break-words">{this.state.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
            >
              Reload Game
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <GameAppInner />
    </AppErrorBoundary>
  );
}

function GameAppInner() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const netRef = useRef<MultiplayerClient | null>(null);
  const playerIdRef = useRef<string>(getOrCreateLocalPlayerId());

  const [connected, setConnected] = useState(false);
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>('connecting');
  const [inLobby, setInLobby] = useState(false);
  const [engineReady, setEngineReady] = useState(false);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [lobbies, setLobbies] = useState<LobbySummary[]>([]);
  const [mainLobbySnap, setMainLobbySnap] = useState<MainLobbySnapshot | null>(null);
  const [globalLeaderboard, setGlobalLeaderboard] = useState<GlobalLeaderboardData | null>(null);
  const [snapshot, setSnapshot] = useState<LobbySnapshot | null>(null);
  const [telemetry, setTelemetry] = useState<HudTelemetry>(INITIAL_TELEMETRY);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);

  // Main Lobby drawers & modals
  const [publicDrawerOpen, setPublicDrawerOpen] = useState(false);
  const [privateLobbyOpen, setPrivateLobbyOpen] = useState(false);
  const [globalLeaderboardOpen, setGlobalLeaderboardOpen] = useState(false);

  const [toast, setToast] = useState<{ kind: string; message: string } | null>(null);
  const [hatchReveal, setHatchReveal] = useState<HatchRevealData | null>(null);
  const [bossBanner, setBossBanner] = useState<FinalBossBanner | null>(null);
  const [wheelResult, setWheelResult] = useState<WheelSpinResultData | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() =>
    soundEngine.getSettings()
  );
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>('high');
  const [slowMode, setSlowMode] = useState(false);
  const [playerName, setPlayerName] = useState(
    () => getSavedPlayerName() || `Hunter_${playerIdRef.current.slice(-4).toUpperCase()}`
  );

  // Secret Super Admin state — held strictly in React memory (NEVER persisted to localStorage!)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [adminGod, setAdminGod] = useState<AdminGodState>(DEFAULT_GOD);
  const [adminAuthOpen, setAdminAuthOpen] = useState(false);
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);

  const adminTokenRef = useRef<string | null>(null);
  const latestInLobbyRef = useRef(false);
  const latestProfileRef = useRef<PlayerProfile | null>(null);
  const latestSnapshotRef = useRef<LobbySnapshot | null>(null);
  const latestMainLobbyRef = useRef<MainLobbySnapshot | null>(null);
  const latestGlobalLbRef = useRef<GlobalLeaderboardData | null>(null);
  const latestGodRef = useRef<AdminGodState | null>(null);
  const pendingInviteHandledRef = useRef(false);
  const hasAutoEnteredArenaRef = useRef(false);

  const toastTimerRef = useRef<number | null>(null);
  const hatchTimerRef = useRef<number | null>(null);
  const bossBannerTimerRef = useRef<number | null>(null);
  const lastLobbyIdRef = useRef<string | null>(null);

  useEffect(() => {
    adminTokenRef.current = adminToken;
  }, [adminToken]);

  useEffect(() => {
    latestInLobbyRef.current = inLobby;
    latestProfileRef.current = profile;
    latestSnapshotRef.current = snapshot;
    latestMainLobbyRef.current = mainLobbySnap;
    latestGlobalLbRef.current = globalLeaderboard;
    latestGodRef.current = isSuperAdmin ? adminGod : null;
  }, [inLobby, profile, snapshot, mainLobbySnap, globalLeaderboard, isSuperAdmin, adminGod]);

  const showToast = useCallback((kind: string, message: string) => {
    setToast({ kind, message });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(
      () => setToast(null),
      kind === 'finish' || kind === 'broadcast' || kind === 'final_boss' ? 7500 : 3800
    );
  }, []);

  const showBossBanner = useCallback((banner: FinalBossBanner) => {
    setBossBanner(banner);
    if (bossBannerTimerRef.current) clearTimeout(bossBannerTimerRef.current);
    bossBannerTimerRef.current = window.setTimeout(
      () => setBossBanner(null),
      banner.kind === 'victory' ? 7500 : 5500
    );
  }, []);

  const sendMsg = useCallback((msg: ClientMessage) => {
    if (
      msg.type === 'buy_upgrade' ||
      msg.type === 'buy_treadmill' ||
      msg.type === 'buy_trail' ||
      msg.type === 'buy_weapon'
    ) {
      soundEngine.playBuy();
    }
    netRef.current?.send(msg);
  }, []);

  // Initialize CrazyGames SDK v3, enforce platform muteAudio override, and prevent iframe scroll/context-menu hijacking
  useEffect(() => {
    void crazyGames.init();
    const unsubInitReady = crazyGames.onInitReady(() => {
      if (!latestInLobbyRef.current && !hasAutoEnteredArenaRef.current && !pendingInviteHandledRef.current) {
        hasAutoEnteredArenaRef.current = true;
        netRef.current?.send({ type: 'play_matchmake' });
      }
    });
    const unsubMute = crazyGames.onPlatformMuteChange((muted) => {
      soundEngine.setPlatformMute(muted);
      setAudioSettings(soundEngine.getSettings());
    });
    const unsubJoinRoom = crazyGames.onJoinRoom((params) => {
      const targetLobbyId = params.joinLobby || params.roomId;
      if (!targetLobbyId) return;
      pendingInviteHandledRef.current = true;
      netRef.current?.send({
        type: 'join_lobby',
        lobbyId: targetLobbyId,
        inviteToken: params.invite || undefined,
      });
    });

    const unsubUser = crazyGames.onUserChange((cgUser) => {
      const cgName = cgUser?.username?.trim().slice(0, 18);
      if (!cgName) return;
      if (!getSavedPlayerName()) {
        setPlayerName(cgName);
        savePlayerName(cgName);
        netRef.current?.setPlayerName(cgName);
        netRef.current?.send({ type: 'update_customization', customization: {}, name: cgName });
      }
    });

    const preventContextMenu = (e: MouseEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      e.preventDefault();
    };

    const preventIframeScroll = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'Space'
      ) {
        e.preventDefault();
      }
    };

    window.addEventListener('contextmenu', preventContextMenu);
    window.addEventListener('keydown', preventIframeScroll, { passive: false });

    return () => {
      unsubInitReady();
      unsubMute();
      unsubJoinRoom();
      unsubUser();
      window.removeEventListener('contextmenu', preventContextMenu);
      window.removeEventListener('keydown', preventIframeScroll);
      crazyGames.hideInviteButton();
      crazyGames.leftRoom();
      crazyGames.gameplayStop();
    };
  }, []);

  // Keep CrazyGames multiplayer room status (updateRoom / leftRoom), inviteLink, and Invite Button synced with active lobby
  useEffect(() => {
    const lobby = snapshot?.lobby;
    if (inLobby && lobby) {
      const inviteParams: Record<string, string> = lobby.inviteToken
        ? { joinLobby: lobby.id, invite: lobby.inviteToken }
        : { joinLobby: lobby.id };
      const isJoinable = lobby.playerCount < lobby.maxPlayers;
      crazyGames.updateRoom({
        roomId: lobby.id,
        isJoinable,
        inviteParams,
      });
      if (isJoinable) {
        // Pre-generate invite link & show CrazyGames native Invite Button while lobby has open slots
        crazyGames.createInviteLink(inviteParams);
        crazyGames.showInviteButton(inviteParams);
      } else {
        crazyGames.hideInviteButton();
      }
    } else {
      crazyGames.hideInviteButton();
      crazyGames.leftRoom();
    }
  }, [inLobby, snapshot?.lobby?.id, snapshot?.lobby?.inviteToken, snapshot?.lobby?.playerCount, snapshot?.lobby?.maxPlayers]);

  // Signal CrazyGames loadingStop once the 3D engine finishes initializing
  useEffect(() => {
    if (engineReady) {
      crazyGames.loadingStop();
    }
  }, [engineReady]);

  // Pause 3D walking/inputs immediately whenever ANY modal or drawer is open, and sync CrazyGames gameplay lifecycle
  useEffect(() => {
    const uiPaused =
      activeModal !== null ||
      publicDrawerOpen ||
      privateLobbyOpen ||
      globalLeaderboardOpen ||
      adminPanelOpen ||
      adminAuthOpen;
    engineRef.current?.setInputPaused(uiPaused);
    if (engineReady && !uiPaused) {
      crazyGames.gameplayStart();
    } else {
      crazyGames.gameplayStop();
    }
  }, [
    engineReady,
    activeModal,
    publicDrawerOpen,
    privateLobbyOpen,
    globalLeaderboardOpen,
    adminPanelOpen,
    adminAuthOpen,
  ]);

  // Load Firebase Auth & Firestore cloud sync + Cloud Multiplayer bridge immediately
  const [firebaseUid, setFirebaseUid] = useState<string | null>(null);
  const [firebaseEmail, setFirebaseEmail] = useState<string | null>(null);
  const firebaseModRef = useRef<typeof import('./firebase.ts') | null>(null);
  const lastCloudSyncRef = useRef<number>(0);

  useEffect(() => {
    let cancelled = false;
    let unsub: (() => void) | null = null;
    import('./firebase.ts')
      .then((mod) => {
        if (cancelled) return;
        firebaseModRef.current = mod;
        unsub = mod.subscribeFirebaseAuth((user) => {
          const verifiedUid = user && user.emailVerified ? user.uid : null;
          const verifiedEmail = user && user.emailVerified ? user.email || null : null;
          setFirebaseUid(verifiedUid);
          setFirebaseEmail(verifiedEmail);
          netRef.current?.setCloudUser(verifiedUid, verifiedEmail);
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, []);

  useEffect(() => {
    netRef.current?.setCloudUser(firebaseUid, firebaseEmail);
  }, [firebaseUid, firebaseEmail, connectionMode]);

  const lastCgDataSyncRef = useRef<number>(0);

  useEffect(() => {
    if (!profile) return;
    const now = Date.now();
    if (now - lastCgDataSyncRef.current < 4_000) return;
    lastCgDataSyncRef.current = now;
    try {
      crazyGames.dataSetItem('steal_the_eggs_local_profile_v1', JSON.stringify(profile));
    } catch {
      // ignore
    }
  }, [profile]);

  useEffect(() => {
    if (!firebaseUid || !profile || !firebaseModRef.current) return;
    const now = Date.now();
    if (now - lastCloudSyncRef.current < 15_000) return;
    lastCloudSyncRef.current = now;
    firebaseModRef.current.syncPlayerCloudProfile(profile).catch(() => {});
  }, [firebaseUid, profile]);

  const handleSignInCloudMultiplayer = useCallback(async () => {
    try {
      const mod = firebaseModRef.current ?? (await import('./firebase.ts'));
      firebaseModRef.current = mod;
      const user = await mod.signInWithGooglePopup();
      if (user.emailVerified) {
        setFirebaseUid(user.uid);
        setFirebaseEmail(user.email || null);
        netRef.current?.setCloudUser(user.uid, user.email || null);
        showToast('info', `Signed in as ${user.email} — Cloud Multiplayer enabled!`);
      } else {
        setErrorBanner('Please use a Google account with a verified email for Cloud Multiplayer.');
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  }, [showToast]);

  const handleSignOutCloudMultiplayer = useCallback(async () => {
    try {
      const mod = firebaseModRef.current ?? (await import('./firebase.ts'));
      await mod.signOutFirebaseUser();
      setFirebaseUid(null);
      setFirebaseEmail(null);
      netRef.current?.setCloudUser(null, null);
      showToast('info', 'Signed out of Cloud Multiplayer.');
    } catch {
      // ignore
    }
  }, [showToast]);

  const handleMainLobbyLandmark = useCallback((action: MainLobbyLandmarkAction) => {
    if (action === 'play') {
      netRef.current?.send({ type: 'play_matchmake' });
    } else if (action === 'public_servers') {
      netRef.current?.send({ type: 'list_lobbies' });
      setPublicDrawerOpen(true);
    } else if (action === 'private_lobby') {
      setPrivateLobbyOpen(true);
    } else if (action === 'leaderboard') {
      netRef.current?.send({ type: 'request_global_leaderboard' });
      setGlobalLeaderboardOpen(true);
    }
  }, []);

  // Mount Three.js GameEngine immediately so the walkable 3D Main Lobby Park renders right away
  useEffect(() => {
    const el = canvasMountRef.current;
    if (!el) return;

    let disposed = false;
    let engine: GameEngine | null = null;

    import('./game/engine.ts')
      .then(({ GameEngine: EngineCtor }) => {
        if (disposed || !canvasMountRef.current) return;
        try {
          engine = new EngineCtor(canvasMountRef.current, {
            onSend: (msg) => netRef.current?.send(msg),
            onOpenModal: (m) => setActiveModal(m),
            onHudUpdate: (hud) => setTelemetry(hud),
            onMainLobbyAction: handleMainLobbyLandmark,
          });
          engineRef.current = engine;
          setEngineReady(true);

          if (latestInLobbyRef.current && latestProfileRef.current) {
            engine.setPlayingState(true, latestProfileRef.current.playerId, latestProfileRef.current);
            engine.updateProfile(latestProfileRef.current);
            if (latestSnapshotRef.current) {
              engine.applySnapshot(latestSnapshotRef.current);
            }
          } else if (latestProfileRef.current) {
            engine.enterMainLobbyMode(
              latestProfileRef.current.playerId,
              latestProfileRef.current,
              latestGlobalLbRef.current
            );
            if (latestMainLobbyRef.current) {
              engine.applyMainLobbySnapshot(latestMainLobbyRef.current, latestGlobalLbRef.current);
            }
          }
          if (latestGodRef.current) {
            engine.setAdminGod(latestGodRef.current);
          }
        } catch (err) {
          console.error('3D Engine initialization error:', err);
          setErrorBanner('3D graphics could not initialize on this device. Please ensure WebGL is enabled and refresh.');
        }
      })
      .catch((err) => {
        if (disposed) return;
        console.error('Failed to load 3D Engine chunk:', err);
        setErrorBanner('Failed to load 3D game engine. Please refresh.');
      });

    return () => {
      disposed = true;
      soundEngine.stopAllLoops();
      engine?.dispose();
      engineRef.current = null;
    };
  }, [handleMainLobbyLandmark]);

  // Connect real authoritative WebSocket multiplayer client
  useEffect(() => {
    const client = new MultiplayerClient({
      playerId: playerIdRef.current,
      playerName,
      onConnectionChange: (c) => {
        setConnected(c);
        if (c && adminTokenRef.current) {
          netRef.current?.send({ type: 'admin_auth', token: adminTokenRef.current });
        }
      },
      onModeChange: (m) => {
        setConnectionMode(m);
      },
      onMessage: (msg: ServerMessage) => {
        if (msg.type === 'welcome') {
          setProfile(msg.profile);
          setLobbies(msg.lobbies);
          setGlobalLeaderboard(msg.globalLeaderboard);
          setPlayerName(msg.profile.name);
          engineRef.current?.updateMainLobbyLeaderboardBoard(msg.globalLeaderboard);

          if (adminTokenRef.current) {
            netRef.current?.send({ type: 'admin_auth', token: adminTokenRef.current });
          }

          // Check CrazyGames SDK or URL for direct invitation link (?joinLobby=<id>&invite=<token>)
          if (!pendingInviteHandledRef.current && typeof window !== 'undefined') {
            const inviteLobbyId = crazyGames.getInviteParam('joinLobby');
            const inviteToken = crazyGames.getInviteParam('invite') || undefined;
            if (inviteLobbyId) {
              pendingInviteHandledRef.current = true;
              try {
                window.history.replaceState({}, '', window.location.pathname);
              } catch {
                // ignore history errors inside sandboxed iframes
              }
              // Enter Main Lobby behind the scenes in case invite fails (e.g. THIS LOBBY IS FULL)
              netRef.current?.send({ type: 'enter_main_lobby' });
              netRef.current?.send({
                type: 'join_lobby',
                lobbyId: inviteLobbyId,
                inviteToken,
              });
              return;
            }
            // CrazyGames "Play with Friends" Instant Multiplayer: party leader launches straight into a private lobby
            if (crazyGames.isInstantMultiplayer()) {
              pendingInviteHandledRef.current = true;
              netRef.current?.send({
                type: 'create_lobby',
                name: `${msg.profile.name}'s Private Arena`,
                isPrivate: true,
                maxPlayers: 5,
                invitePermission: 'anyone',
              });
              return;
            }
          }

          // Seamless auto-rejoin if WebSocket reconnected while already inside a game server
          if (latestInLobbyRef.current) {
            const targetLobbyId = lastLobbyIdRef.current;
            const lobbyStillExists = targetLobbyId && msg.lobbies.some((l) => l.id === targetLobbyId);
            if (lobbyStillExists && targetLobbyId) {
              netRef.current?.send({ type: 'join_lobby', lobbyId: targetLobbyId });
            } else {
              netRef.current?.send({ type: 'play_matchmake' });
            }
          } else if (crazyGames.isCrazyGamesHost() && !hasAutoEnteredArenaRef.current) {
            // CrazyGames Onboarding Guideline: drop players directly into live gameplay with zero menu friction
            hasAutoEnteredArenaRef.current = true;
            netRef.current?.send({ type: 'play_matchmake' });
          } else {
            // Land directly in the walkable 3D Main Lobby central social hub
            netRef.current?.send({ type: 'enter_main_lobby' });
          }
        } else if (msg.type === 'main_lobby_joined') {
          setInLobby(false);
          setSnapshot(null);
          setMainLobbySnap(msg.snapshot);
          setLobbies(msg.lobbies);
          setGlobalLeaderboard(msg.globalLeaderboard);
          engineRef.current?.enterMainLobbyMode(
            playerIdRef.current,
            latestProfileRef.current,
            msg.globalLeaderboard
          );
          engineRef.current?.applyMainLobbySnapshot(msg.snapshot, msg.globalLeaderboard);
        } else if (msg.type === 'main_lobby_tick') {
          setMainLobbySnap(msg.snapshot);
          engineRef.current?.applyMainLobbySnapshot(msg.snapshot);
        } else if (msg.type === 'global_leaderboard') {
          setGlobalLeaderboard(msg.leaderboard);
          engineRef.current?.updateMainLobbyLeaderboardBoard(msg.leaderboard);
        } else if (msg.type === 'lobbies_list') {
          setLobbies(msg.lobbies);
        } else if (msg.type === 'lobby_joined') {
          setErrorBanner(null);
          setPublicDrawerOpen(false);
          setPrivateLobbyOpen(false);
          setGlobalLeaderboardOpen(false);
          setActiveModal(null);
          lastLobbyIdRef.current = msg.snapshot.lobby.id;
          setProfile(msg.profile);
          setSnapshot(msg.snapshot);
          setInLobby(true);
          engineRef.current?.setPlayingState(true, msg.profile.playerId, msg.profile);
          engineRef.current?.updateProfile(msg.profile);
          engineRef.current?.applySnapshot(msg.snapshot);
        } else if (msg.type === 'lobby_left') {
          lastLobbyIdRef.current = null;
          setInLobby(false);
          setSnapshot(null);
          setActiveModal(null);
          setHatchReveal(null);
          setBossBanner(null);
          soundEngine.stopAllLoops();
          if (msg.reason) {
            showToast('info', msg.reason);
          }
          // Return smoothly to the 3D Main Lobby hub
          netRef.current?.send({ type: 'enter_main_lobby' });
        } else if (msg.type === 'state_tick') {
          setSnapshot(msg.snapshot);
          engineRef.current?.applySnapshot(msg.snapshot);
        } else if (msg.type === 'profile_sync') {
          setProfile(msg.profile);
          engineRef.current?.updateProfile(msg.profile);
        } else if (msg.type === 'admin_auth_result') {
          if (msg.ok) {
            setIsSuperAdmin(true);
            if (msg.email) setAdminEmail(msg.email);
            if (msg.god) {
              setAdminGod(msg.god);
              engineRef.current?.setAdminGod(msg.god);
            }
          } else {
            setIsSuperAdmin(false);
            setAdminToken(null);
            setAdminEmail(null);
            engineRef.current?.setAdminGod(null);
          }
        } else if (msg.type === 'admin_teleport') {
          engineRef.current?.teleportTo(msg.x, msg.y, msg.z);
        } else if (msg.type === 'final_boss_announcement') {
          showBossBanner({
            title: msg.title,
            subtitle: msg.subtitle,
            kind: msg.kind,
          });
          if (msg.kind === 'victory') {
            engineRef.current?.triggerFeedback('finish');
            crazyGames.happytime();
          } else {
            soundEngine.playBossRoar(95);
          }
        } else if (msg.type === 'boss_knockback') {
          engineRef.current?.applyBossKnockback(msg.vx, msg.vz, msg.damage);
        } else if (msg.type === 'player_respawn') {
          engineRef.current?.respawnAtBase(msg.x, msg.y, msg.z);
          const isOpaqueReset = msg.killer === 'Opaque Reset Layer';
          showBossBanner({
            title: isOpaqueReset ? 'OPAQUE RESET LAYER ACTIVE (10s)!' : 'YOU WERE SLAIN!',
            subtitle: msg.reason,
            kind: isOpaqueReset ? 'challenge' : 'phase',
          });
          showToast(isOpaqueReset ? 'info' : 'error', msg.reason);
        } else if (msg.type === 'wheel_result') {
          setWheelResult((prev) => ({
            seq: (prev?.seq ?? 0) + 1,
            sliceIndex: msg.sliceIndex,
            label: msg.label,
            rewardSummary: msg.rewardSummary,
            color: msg.color,
          }));
          soundEngine.playBuy();
        } else if (msg.type === 'event') {
          if (msg.kind !== 'trained') {
            showToast(msg.kind, msg.message);
          }
          if (msg.kind === 'stolen' && msg.payload?.playerId === playerIdRef.current) {
            engineRef.current?.triggerFeedback('stolen', {
              size: (msg.payload?.size as EggSize) || 'Normal',
            });
          } else if (msg.kind === 'hatched' && msg.payload?.playerId === playerIdRef.current) {
            const rarity = (msg.payload?.rarity as Rarity) || 'Common';
            engineRef.current?.triggerFeedback('hatched');
            soundEngine.playEggCrack();
            if (rarity === 'Legendary' || rarity === 'Mystical' || rarity === 'Divine') {
              crazyGames.happytime();
            }
            setHatchReveal({
              petName: String(msg.payload?.petName || 'Mystery Pet'),
              rarity,
              size: (msg.payload?.size as EggSize) || 'Normal',
              mutation: String(msg.payload?.mutation || 'Normal'),
              levelId: Number(msg.payload?.levelId || 1),
              incomePerSec: Number(msg.payload?.incomePerSec || 0),
            });
            if (hatchTimerRef.current) clearTimeout(hatchTimerRef.current);
            hatchTimerRef.current = window.setTimeout(() => setHatchReveal(null), 6500);
          } else if (msg.kind === 'caught' && msg.payload?.playerId === playerIdRef.current) {
            engineRef.current?.triggerFeedback('caught', {
              roarPitchHz: Number(msg.payload?.roarPitchHz || 180),
            });
          } else if (msg.kind === 'egg_returned') {
            engineRef.current?.triggerFeedback('egg_returned');
          } else if (
            msg.kind === 'unlocked' ||
            msg.kind === 'rebirth' ||
            msg.kind === 'crafted' ||
            msg.kind === 'chest'
          ) {
            engineRef.current?.triggerFeedback('unlocked');
            if (msg.kind === 'rebirth' && (!msg.payload?.playerId || msg.payload?.playerId === playerIdRef.current)) {
              crazyGames.happytime();
            }
          } else if (msg.kind === 'finish' || msg.kind === 'final_boss') {
            engineRef.current?.triggerFeedback('finish');
            if (msg.kind === 'finish') {
              crazyGames.happytime();
            }
          }
        } else if (msg.type === 'error') {
          // Exact server errors (e.g. "THIS LOBBY IS FULL") displayed prominently — never silently redirected
          setErrorBanner(msg.message);
          showToast('error', msg.message);
        }
      },
    });
    netRef.current = client;

    return () => {
      client.dispose();
      netRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showToast, showBossBanner]);

  // Keyboard shortcuts (including hidden Ctrl+Shift+A Super Admin trigger)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Secret Super Admin shortcut works anywhere (Ctrl+Shift+A or Alt+Shift+A)
      if ((e.ctrlKey || e.altKey) && e.shiftKey && (e.code === 'KeyA' || e.key.toLowerCase() === 'a')) {
        e.preventDefault();
        if (isSuperAdmin && adminToken) {
          setAdminPanelOpen((open) => !open);
        } else {
          setAdminAuthOpen((open) => !open);
        }
        return;
      }

      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape') {
        if (adminPanelOpen) {
          setAdminPanelOpen(false);
        } else if (adminAuthOpen) {
          setAdminAuthOpen(false);
        } else if (publicDrawerOpen) {
          setPublicDrawerOpen(false);
        } else if (privateLobbyOpen) {
          setPrivateLobbyOpen(false);
        } else if (globalLeaderboardOpen) {
          setGlobalLeaderboardOpen(false);
        } else if (activeModal) {
          setActiveModal(null);
        } else if (inLobby) {
          setActiveModal('lobby');
        }
        return;
      }

      if (!inLobby) return;

      // Press F anywhere in Levels 1-50 or Final Sanctum to attack nearby Boss with equipped weapon!
      if (e.code === 'KeyF' && telemetry.currentLevel >= 1 && !activeModal) {
        engineRef.current?.triggerBossAttack();
        return;
      }

      if (e.code === 'KeyK') {
        setActiveModal((cur) => (cur === 'leaderboard' ? null : 'leaderboard'));
      } else if (e.code === 'KeyU') {
        setActiveModal((cur) => (cur === 'upgrades' ? null : 'upgrades'));
      } else if (e.code === 'KeyT') {
        setActiveModal((cur) => (cur === 'treadmills' ? null : 'treadmills'));
      } else if (e.code === 'KeyL') {
        setActiveModal((cur) => (cur === 'trails' ? null : 'trails'));
      } else if (e.code === 'KeyP') {
        setActiveModal((cur) => (cur === 'pets' ? null : 'pets'));
      } else if (e.code === 'KeyM') {
        setActiveModal((cur) => (cur === 'track' ? null : 'track'));
      } else if (e.code === 'KeyQ') {
        setActiveModal((cur) => (cur === 'quests' ? null : 'quests'));
      } else if (e.code === 'KeyR') {
        setActiveModal((cur) => (cur === 'rebirth' ? null : 'rebirth'));
      } else if (e.code === 'KeyC') {
        setActiveModal((cur) => (cur === 'wardrobe' ? null : 'wardrobe'));
      } else if (e.code === 'KeyJ') {
        setActiveModal((cur) => (cur === 'craft' ? null : 'craft'));
      } else if (e.code === 'KeyO') {
        setActiveModal((cur) => (cur === 'egg_reset' ? null : 'egg_reset'));
      } else if (e.code === 'KeyH') {
        setActiveModal((cur) => (cur === 'lucky_wheel' ? null : 'lucky_wheel'));
      } else if (e.code === 'KeyY') {
        setActiveModal((cur) => (cur === 'weapons' ? null : 'weapons'));
      } else if (e.code === 'KeyX') {
        setActiveModal((cur) => (cur === 'trade' ? null : 'trade'));
      } else if (e.code === 'KeyG') {
        setActiveModal((cur) => (cur === 'rewards' ? null : 'rewards'));
      } else if (e.code === 'KeyN') {
        setActiveModal((cur) => (cur === 'missions' ? null : 'missions'));
      } else if (e.code === 'KeyB') {
        setActiveModal((cur) => (cur === 'achievements' ? null : 'achievements'));
      } else if (e.code === 'KeyV') {
        setActiveModal((cur) => (cur === 'events' ? null : 'events'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    inLobby,
    telemetry.currentLevel,
    activeModal,
    publicDrawerOpen,
    privateLobbyOpen,
    globalLeaderboardOpen,
    isSuperAdmin,
    adminToken,
    adminPanelOpen,
    adminAuthOpen,
  ]);

  const handleNameChange = (val: string) => {
    setPlayerName(val);
    savePlayerName(val);
    netRef.current?.setPlayerName(val);
    sendMsg({ type: 'update_customization', customization: {}, name: val });
  };

  const handleToggleSlowMode = () => {
    setSlowMode((prev) => {
      const next = !prev;
      engineRef.current?.setSlowMode(next);
      return next;
    });
  };

  const handleToggleMute = () => {
    soundEngine.toggleMute();
    setAudioSettings(soundEngine.getSettings());
  };

  const handleToggleBgm = () => {
    soundEngine.toggleBgm();
    setAudioSettings(soundEngine.getSettings());
  };

  const handleMusicVolume = (v: number) => {
    soundEngine.setMusicVolume(v);
    setAudioSettings(soundEngine.getSettings());
  };

  const handleSfxVolume = (v: number) => {
    soundEngine.setSfxVolume(v);
    setAudioSettings(soundEngine.getSettings());
  };

  const handleChangeGraphicsQuality = (q: GraphicsQuality) => {
    setGraphicsQuality(q);
    engineRef.current?.setGraphicsQuality(q);
  };

  const handleAdminAuthenticated = (token: string, email: string) => {
    setAdminToken(token);
    setAdminEmail(email);
    setIsSuperAdmin(true);
    setAdminAuthOpen(false);
    setAdminPanelOpen(true);
    if (token === 'firebase_cloud_admin') {
      netRef.current?.getLocalHost()?.setCloudSuperAdmin(true, email);
      netRef.current?.getLocalHost()?.setGodState(adminGod);
    } else {
      netRef.current?.send({ type: 'admin_auth', token });
    }
    engineRef.current?.setAdminGod(adminGod);
  };

  const handleUpdateAdminGod = (patch: Partial<AdminGodState>) => {
    setAdminGod((prev) => {
      const next = { ...prev, ...patch };
      engineRef.current?.setAdminGod(next);
      netRef.current?.getLocalHost()?.setGodState(next);
      netRef.current?.send({ type: 'admin_god_update', god: patch });
      return next;
    });
  };

  const handleAdminSignOut = () => {
    setAdminPanelOpen(false);
    setIsSuperAdmin(false);
    setAdminToken(null);
    setAdminEmail(null);
    setAdminGod(DEFAULT_GOD);
    engineRef.current?.setAdminGod(null);
    netRef.current?.getLocalHost()?.setCloudSuperAdmin(false, null);
    netRef.current?.send({ type: 'admin_auth', token: '' });
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0e131a]">
      {/* Isolated Full-Viewport WebGL Canvas Container (renders 3D Main Lobby Park OR 50-Level Egg Arena) */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {/* Brief overlay while background 3D engine initializes */}
      {!engineReady && (
        <div className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[#0e131a]/95">
          <div className="w-10 h-10 rounded-full border-4 border-amber-400/25 border-t-amber-400 animate-spin" />
          <div className="font-display font-extrabold text-amber-200 text-lg tracking-wide">
            EGG DASH: PET TYCOON
          </div>
          <div className="font-mono-num text-[11px] font-bold tracking-[0.16em] text-amber-400">
            DEVELOPED BY ANIKET MUKHERJEE
          </div>
          <div className="text-xs text-slate-400">Loading 3D Main Lobby &amp; 50-Level World...</div>
        </div>
      )}

      {/* 1. WALKABLE 3D MAIN LOBBY CENTRAL SOCIAL HUB OVERLAY */}
      {!inLobby && (
        <MainLobbyOverlay
          connected={connected}
          connectionMode={connectionMode}
          profile={profile}
          mainLobby={mainLobbySnap}
          lobbies={lobbies}
          telemetry={telemetry}
          errorBanner={errorBanner}
          onDismissError={() => setErrorBanner(null)}
          playerName={playerName}
          onPlayerNameChange={handleNameChange}
          onPlayMatchmake={() => {
            setErrorBanner(null);
            sendMsg({ type: 'play_matchmake' });
          }}
          onJoinLobby={(lobbyId, code, inviteToken) => {
            setErrorBanner(null);
            sendMsg({ type: 'join_lobby', lobbyId, code, inviteToken });
          }}
          onRefreshLobbies={() => sendMsg({ type: 'list_lobbies' })}
          onOpenLeaderboard={() => {
            sendMsg({ type: 'request_global_leaderboard' });
            setGlobalLeaderboardOpen(true);
          }}
          onOpenPrivateLobby={() => {
            setErrorBanner(null);
            setPrivateLobbyOpen(true);
          }}
          onOpenCredits={() => setActiveModal('credits')}
          onReconnectServer={(customUrl) => netRef.current?.reconnectWithServerUrl(customUrl)}
          publicDrawerOpen={publicDrawerOpen}
          onSetPublicDrawerOpen={setPublicDrawerOpen}
          audioSettings={audioSettings}
          onToggleMute={handleToggleMute}
          onToggleBgm={handleToggleBgm}
          onMusicVolumeChange={handleMusicVolume}
          onSfxVolumeChange={handleSfxVolume}
          graphicsQuality={graphicsQuality}
          onChangeGraphicsQuality={handleChangeGraphicsQuality}
          isSuperAdmin={isSuperAdmin}
          onOpenAdminPanel={() => setAdminPanelOpen(true)}
          cloudUserEmail={firebaseEmail}
          onSignInCloudMultiplayer={handleSignInCloudMultiplayer}
          onSignOutCloudMultiplayer={handleSignOutCloudMultiplayer}
          toast={toast}
        />
      )}

      {/* 2. ACTIVE 50-LEVEL ARENA + FINAL BOSS HUD & MODALS */}
      {inLobby && profile && (
        <Suspense fallback={null}>
          <FinalBossHud
            finalBoss={snapshot?.finalBoss ?? null}
            inSanctum={telemetry.currentLevel === 52}
            banner={bossBanner}
            playerHp={snapshot?.players.find((p) => p.playerId === profile.playerId)?.hp ?? 100}
            playerMaxHp={snapshot?.players.find((p) => p.playerId === profile.playerId)?.maxHp ?? 100}
            onAwakenBoss={() => sendMsg({ type: 'start_final_boss' })}
            onStrikeBoss={() => engineRef.current?.triggerBossAttack()}
          />

          <GameHud
            profile={profile}
            snapshot={snapshot}
            telemetry={telemetry}
            toast={toast}
            hatchReveal={hatchReveal}
            onDismissHatchReveal={() => setHatchReveal(null)}
            audioSettings={audioSettings}
            onToggleMute={handleToggleMute}
            onToggleBgm={handleToggleBgm}
            onMusicVolumeChange={handleMusicVolume}
            onSfxVolumeChange={handleSfxVolume}
            graphicsQuality={graphicsQuality}
            onChangeGraphicsQuality={handleChangeGraphicsQuality}
            slowMode={slowMode}
            onToggleSlowMode={handleToggleSlowMode}
            isSuperAdmin={isSuperAdmin}
            adminInvisible={adminGod.invisible}
            onOpenAdminPanel={() => setAdminPanelOpen(true)}
            onOpenModal={(m) => setActiveModal(m)}
            onCollectVault={() => {
              engineRef.current?.triggerFeedback('coin');
              sendMsg({ type: 'collect_vault' });
            }}
            onActivateGate={() => sendMsg({ type: 'activate_gate' })}
            onStrikeBoss={() => engineRef.current?.triggerBossAttack()}
            onLeaveLobby={() => sendMsg({ type: 'leave_lobby' })}
            onMobileMove={(dx, dy) => engineRef.current?.setMobileMove(dx, dy)}
            onMobileSprint={(a) => engineRef.current?.setMobileSprint(a)}
            onMobileJump={() => engineRef.current?.triggerJump()}
            onMobileInteract={() => engineRef.current?.triggerInteract()}
            onMobileCameraDrag={(dx, dy) => engineRef.current?.nudgeCamera(dx, dy)}
          />

          {activeModal && (
            <>
              <GameModals
                modal={activeModal}
                profile={profile}
                snapshot={snapshot}
                currentLevel={telemetry.currentLevel}
                onClose={() => setActiveModal(null)}
                onSend={sendMsg}
                onStartTreadmill={(tier) => {
                  setActiveModal(null);
                  engineRef.current?.startTreadmill(tier);
                }}
              />

              <FeatureModals
                modal={activeModal}
                profile={profile}
                snapshot={snapshot}
                activeEvent={telemetry.activeEvent}
                onClose={() => setActiveModal(null)}
                onSend={sendMsg}
              />

              <SanctuaryModals
                modal={activeModal}
                profile={profile}
                snapshot={snapshot}
                wheelResult={wheelResult}
                onClose={() => setActiveModal(null)}
                onSend={sendMsg}
              />
            </>
          )}
        </Suspense>
      )}

      {/* Credits modal when opened from Main Lobby */}
      {!inLobby && profile && activeModal === 'credits' && (
        <Suspense fallback={null}>
          <GameModals
            modal="credits"
            profile={profile}
            snapshot={null}
            currentLevel={0}
            onClose={() => setActiveModal(null)}
            onSend={sendMsg}
            onStartTreadmill={() => {}}
          />
        </Suspense>
      )}

      {/* Unified Leaderboard Modal (Global Top 50 in Main Lobby OR Per-Lobby Real-Time Rankings in Arena) */}
      <LeaderboardModal
        open={globalLeaderboardOpen || (inLobby && activeModal === 'leaderboard')}
        mode={inLobby && activeModal === 'leaderboard' ? 'lobby' : 'global'}
        lobbyName={snapshot?.lobby.name}
        currentPlayerId={playerIdRef.current}
        globalLeaderboard={globalLeaderboard}
        lobbyLeaderboard={snapshot?.leaderboard ?? []}
        onRefreshGlobal={() => sendMsg({ type: 'request_global_leaderboard' })}
        onClose={() => {
          setGlobalLeaderboardOpen(false);
          if (activeModal === 'leaderboard') setActiveModal(null);
        }}
      />

      {/* Private Lobby Creation / Invite Link / Host Controls Modal */}
      <PrivateLobbyModal
        open={privateLobbyOpen || (inLobby && activeModal === 'lobby')}
        inLobby={inLobby}
        snapshot={snapshot}
        currentPlayerId={playerIdRef.current}
        isSuperAdmin={isSuperAdmin}
        errorBanner={errorBanner}
        onClose={() => {
          setPrivateLobbyOpen(false);
          if (activeModal === 'lobby') setActiveModal(null);
        }}
        onSend={sendMsg}
      />

      {/* Discreet Secret Super Admin Modals (Hidden from Ordinary Players & lazy-loaded only when opened) */}
      {(adminAuthOpen || adminPanelOpen) && (
        <Suspense fallback={null}>
          <AdminAuthModal
            open={adminAuthOpen}
            connectionMode={connectionMode}
            serverBase={netRef.current?.getActiveServerBase() ?? ''}
            onClose={() => setAdminAuthOpen(false)}
            onAuthenticated={handleAdminAuthenticated}
          />

          <AdminPanelModal
            open={adminPanelOpen}
            token={adminToken}
            adminEmail={adminEmail}
            actorPlayerId={playerIdRef.current}
            god={adminGod}
            connectionMode={connectionMode}
            serverBase={netRef.current?.getActiveServerBase() ?? ''}
            localBridge={
              netRef.current?.getLocalHost()
                ? {
                    getOverview: () => netRef.current!.getLocalHost()!.getAdminOverview(),
                    runAction: (payload) => netRef.current!.getLocalHost()!.executeAdminAction(payload),
                  }
                : null
            }
            onUpdateGod={handleUpdateAdminGod}
            onSignOut={handleAdminSignOut}
            onClose={() => setAdminPanelOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
