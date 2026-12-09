import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  ArrowUpCircle,
  Award,
  ChevronDown,
  ChevronUp,
  Coins,
  Compass,
  Copy,
  Crown,
  Dices,
  Egg,
  EyeOff,
  Flag,
  Flame,
  Footprints,
  Gauge,
  Gift,
  Grid2x2,
  Hammer,
  LogOut,
  Music,
  RefreshCw,
  RotateCcw,
  Shield,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Target,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  EGG_MAP,
  getCarryCapacity,
  getLevelDef,
  getPlayerIncomePerSecond,
} from '../shared/catalog.ts';
import {
  EGG_SIZE_CONFIG,
  RARITY_STYLE,
  type EggSize,
  type Rarity,
  formatDuration,
  formatMoney,
  formatNumber,
} from '../shared/format.ts';
import type {
  GraphicsQuality,
  LobbyPlayerState,
  LobbySnapshot,
  PlayerProfile,
} from '../shared/types.ts';
import type { AudioSettings } from '../game/audio.ts';
import type { HudTelemetry } from '../game/engine.ts';

export type ActiveModal =
  | 'upgrades'
  | 'pets'
  | 'track'
  | 'treadmills'
  | 'trails'
  | 'quests'
  | 'rebirth'
  | 'wardrobe'
  | 'lobby'
  | 'leaderboard'
  | 'credits'
  | 'craft'
  | 'trade'
  | 'rewards'
  | 'missions'
  | 'achievements'
  | 'events'
  | 'egg_reset'
  | 'lucky_wheel'
  | 'weapons'
  | null;

export interface HatchRevealData {
  petName: string;
  rarity: Rarity;
  size: EggSize;
  mutation: string;
  levelId: number;
  incomePerSec: number;
}

interface Props {
  profile: PlayerProfile;
  snapshot: LobbySnapshot | null;
  telemetry: HudTelemetry;
  toast: { kind: string; message: string } | null;
  hatchReveal: HatchRevealData | null;
  onDismissHatchReveal: () => void;
  audioSettings: AudioSettings;
  onToggleMute: () => void;
  onToggleBgm: () => void;
  onMusicVolumeChange: (v: number) => void;
  onSfxVolumeChange: (v: number) => void;
  graphicsQuality: GraphicsQuality;
  onChangeGraphicsQuality: (q: GraphicsQuality) => void;
  slowMode: boolean;
  onToggleSlowMode: () => void;
  isSuperAdmin: boolean;
  adminInvisible: boolean;
  onOpenAdminPanel: () => void;
  onOpenModal: (m: ActiveModal) => void;
  onCollectVault: () => void;
  onActivateGate: () => void;
  onStrikeBoss: () => void;
  onLeaveLobby: () => void;
  onMobileMove: (dx: number, dy: number) => void;
  onMobileSprint: (active: boolean) => void;
  onMobileJump: () => void;
  onMobileInteract: () => void;
  onMobileCameraDrag: (dx: number, dy: number) => void;
}

export const GameHud: React.FC<Props> = ({
  profile,
  snapshot,
  telemetry,
  toast,
  hatchReveal,
  onDismissHatchReveal,
  audioSettings,
  onToggleMute,
  onToggleBgm,
  onMusicVolumeChange,
  onSfxVolumeChange,
  graphicsQuality,
  onChangeGraphicsQuality,
  slowMode,
  onToggleSlowMode,
  isSuperAdmin,
  adminInvisible,
  onOpenAdminPanel,
  onOpenModal,
  onCollectVault,
  onActivateGate,
  onStrikeBoss,
  onLeaveLobby,
  onMobileMove,
  onMobileSprint,
  onMobileJump,
  onMobileInteract,
  onMobileCameraDrag,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [controlsHintVisible, setControlsHintVisible] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showTouchPad, setShowTouchPad] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(pointer: coarse)').matches : false
  );

  const joyOrigin = useRef<{ x: number; y: number } | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const camDragRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const me: LobbyPlayerState | undefined = snapshot?.players.find((p) => p.playerId === profile.playerId);
  const incomePerSec = getPlayerIncomePerSecond(profile, telemetry.activeEvent?.id ?? null);
  const carryCap = getCarryCapacity(profile);
  const carried = me?.carriedEggs ?? [];
  const shieldSecLeft = me ? Math.max(0, Math.ceil((me.gateShieldUntil - nowMs) / 1000)) : 0;
  const readyEggsCount = profile.hatchSlots.filter((s) => s.eggId && s.ready).length;
  const incubatingSlot = profile.hatchSlots.find((s) => s.eggId && !s.ready);
  const incubatingSecLeft =
    incubatingSlot && incubatingSlot.hatchAt
      ? Math.max(1, Math.ceil((incubatingSlot.hatchAt - nowMs) / 1000))
      : 0;

  const curLevelDef =
    telemetry.currentLevel >= 1 && telemetry.currentLevel <= 50
      ? getLevelDef(telemetry.currentLevel)
      : null;

  const shortLocation =
    telemetry.currentLevel === 0
      ? 'Safe Base'
      : telemetry.currentLevel === 52
      ? 'Final Boss Sanctum'
      : telemetry.currentLevel === 51
      ? 'Lv.50 Trophy'
      : `Lv.${telemetry.currentLevel} ${curLevelDef?.name ?? ''}`;

  const activeEventSecLeft = telemetry.activeEvent
    ? Math.max(0, Math.ceil((telemetry.activeEvent.endsAt - nowMs) / 1000))
    : 0;

  const resetWave = telemetry.eggResetWave;
  const resetWaveSec = resetWave
    ? resetWave.active
      ? Math.max(0, Math.ceil((resetWave.phaseEndsAt - nowMs) / 1000))
      : Math.max(0, Math.ceil((resetWave.nextWaveAt - nowMs) / 1000))
    : null;

  const todayKey = new Date(nowMs).toISOString().slice(0, 10);
  const dailyReady = profile.dailyRewards.lastClaimDate !== todayKey;

  // Guided first-minute objective for new players until they hatch their first pet (explicitly skippable)
  const isNewPlayer = profile.pets.length === 0 && !onboardingDismissed;
  let guidedGoal: { step: string; text: string; accent: string } | null = null;
  if (isNewPlayer) {
    if (readyEggsCount > 0) {
      guidedGoal = {
        step: 'Goal 3/3',
        text: 'Egg ready! Press [E] at your base or [P] to hatch your first Pet!',
        accent: '#34d399',
      };
    } else if (incubatingSlot) {
      guidedGoal = {
        step: 'Goal 3/3',
        text: `Hatching your first Pet in ${incubatingSecLeft}s — steal another egg!`,
        accent: '#38bdf8',
      };
    } else if (carried.length > 0) {
      guidedGoal = {
        step: 'Goal 2/3',
        text: 'Run back to your Base (hold Shift to sprint) and press [E] to plant!',
        accent: '#34d399',
      };
    } else {
      guidedGoal = {
        step: 'Goal 1/3',
        text: 'Follow the gold arrow to a glowing egg & press [E] to steal it!',
        accent: '#fbbf24',
      };
    }
  }

  const copyInviteCode = () => {
    const code = snapshot?.lobby.code;
    if (!code) return;
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const resetJoystick = () => {
    joyOrigin.current = null;
    setJoyKnob({ x: 0, y: 0 });
    onMobileMove(0, 0);
  };

  const openModalClean = (m: ActiveModal) => {
    setMoreMenuOpen(false);
    setSettingsOpen(false);
    onOpenModal(m);
  };

  const showStaminaBar = telemetry.stamina < 99 || carried.length > 0 || telemetry.nearbyGuardAlert;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-2.5 md:p-3.5">
      {/* TOP PERIMETER BAR — ULTRA-CLEAN ARCADE LAYOUT */}
      <div className="flex items-start justify-between gap-2.5">
        {/* Top-Left Compact Cash + Speed Readout */}
        <div className="pointer-events-auto bg-[#0b111b]/90 border border-slate-700/70 rounded-xl px-3.5 py-2 shadow-lg w-[216px] sm:w-[248px]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-display font-extrabold text-xl sm:text-2xl text-amber-300 font-mono-num truncate leading-none">
              {formatMoney(profile.money)}
            </span>
            <span className="text-xs font-mono-num font-bold text-emerald-400 shrink-0">
              +{formatMoney(incomePerSec)}/s
            </span>
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-300">
            <span className="font-semibold text-slate-100 truncate">{shortLocation}</span>
            <span className="inline-flex items-center gap-1 font-mono-num font-bold text-sky-300 shrink-0">
              <Footprints className="w-3 h-3 text-sky-400" />
              {telemetry.speedStat.toFixed(1)}
            </span>
          </div>

          {/* Slim 3px World Progress Line */}
          <div className="mt-1.5 h-1 rounded-full bg-slate-800/90 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-yellow-300 transition-all duration-150"
              style={{ width: `${Math.max(3, telemetry.progressPct)}%` }}
            />
          </div>

          {profile.vaultMoney > 0 && (
            <button
              onClick={onCollectVault}
              className="mt-2 w-full flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-[11px] font-bold text-amber-200 cursor-pointer transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5 text-amber-300" />
                Collect Vault
              </span>
              <span className="font-mono-num text-amber-300">+{formatMoney(profile.vaultMoney)}</span>
            </button>
          )}
        </div>

        {/* Top-Center Single-Focus Objective / Alert Strip */}
        <div className="flex flex-col items-center gap-1.5 max-w-md min-w-0">
          {/* Highest Priority: Knocked Down / Active Boss Pursuit */}
          {telemetry.isKnockedDown ? (
            <div className="px-4 py-2 rounded-xl bg-rose-950/95 border border-rose-400 text-xs font-bold text-rose-100 shadow-lg text-center">
              Knocked down! Egg returned to its nest — try sprinting with Shift!
            </div>
          ) : telemetry.nearbyGuardAlert ? (
            <div className="px-4 py-2 rounded-xl bg-rose-950/95 border border-rose-500 text-xs font-extrabold text-rose-100 shadow-lg text-center">
              {telemetry.activeBossName
                ? `${telemetry.activeBossName} is chasing you! Hold [Shift] & run to Base!`
                : 'Boss chasing you! Hold [Shift] & run back to Base!'}
            </div>
          ) : guidedGoal ? (
            <div
              className="pointer-events-auto px-3.5 py-2 rounded-xl bg-[#0b111b]/92 border text-xs font-semibold text-slate-100 shadow-lg flex items-center gap-2"
              style={{ borderColor: guidedGoal.accent }}
            >
              <Compass className="w-4 h-4 shrink-0" style={{ color: guidedGoal.accent }} />
              <span className="font-mono-num font-bold shrink-0" style={{ color: guidedGoal.accent }}>
                {guidedGoal.step}
              </span>
              <span className="text-slate-500">·</span>
              <span>{guidedGoal.text}</span>
              <button
                onClick={() => setOnboardingDismissed(true)}
                className="ml-1 px-1.5 py-0.5 rounded bg-slate-800/90 hover:bg-slate-700 text-[10px] font-bold text-slate-300 hover:text-white cursor-pointer shrink-0"
                title="Skip guide"
              >
                Skip
              </button>
            </div>
          ) : (
            /* Experienced player compact single-line event + reset wave ticker */
            (resetWave || (telemetry.activeEvent && activeEventSecLeft > 0)) && (
              <div className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0b111b]/90 border border-slate-700/75 text-[11px] font-semibold text-slate-200 shadow-lg">
                {resetWave && resetWaveSec !== null && (
                  <button
                    onClick={() => openModalClean('egg_reset')}
                    className={`inline-flex items-center gap-1.5 cursor-pointer hover:text-amber-200 transition-colors whitespace-nowrap ${
                      resetWave.active ? 'text-amber-300 font-extrabold' : 'text-slate-200'
                    }`}
                  >
                    <RefreshCw className="w-3 h-3 text-amber-400 shrink-0" />
                    {resetWave.active ? (
                      <span>Reset Wave Active · {resetWaveSec}s</span>
                    ) : (
                      <span>
                        Egg Reset <span className="font-mono-num text-amber-300">{formatDuration(resetWaveSec)}</span>
                      </span>
                    )}
                  </button>
                )}
                {resetWave && resetWaveSec !== null && telemetry.activeEvent && activeEventSecLeft > 0 && (
                  <span className="text-slate-600">·</span>
                )}
                {telemetry.activeEvent && activeEventSecLeft > 0 && (
                  <button
                    onClick={() => openModalClean('events')}
                    className="inline-flex items-center gap-1.5 cursor-pointer hover:text-white transition-colors whitespace-nowrap"
                  >
                    <Flame className="w-3 h-3 shrink-0" style={{ color: telemetry.activeEvent.accentColor }} />
                    <span>{telemetry.activeEvent.name}</span>
                    <span className="font-mono-num text-amber-300">{formatDuration(activeEventSecLeft)}</span>
                  </button>
                )}
              </div>
            )
          )}

          {/* Contextual Boss Combat Bar (only shown right next to a boss) */}
          {telemetry.nearbyBoss && (
            <div className="pointer-events-auto w-68 sm:w-76 px-3 py-2 rounded-xl bg-[#0b111b]/95 border border-rose-500/65 shadow-xl">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-display font-bold text-white truncate">
                  Lv.{telemetry.nearbyBoss.levelId} {telemetry.nearbyBoss.name}
                </span>
                {telemetry.nearbyBoss.defeated ? (
                  <span className="font-mono-num font-bold text-emerald-400 shrink-0">
                    Slain ({telemetry.nearbyBoss.respawnSec}s)
                  </span>
                ) : (
                  <span className="font-mono-num text-rose-300 font-bold shrink-0">
                    {formatNumber(telemetry.nearbyBoss.hp)}/{formatNumber(telemetry.nearbyBoss.maxHp)}
                  </span>
                )}
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-rose-600 to-amber-400 transition-all duration-150"
                  style={{
                    width: telemetry.nearbyBoss.defeated
                      ? '0%'
                      : `${Math.max(2, (telemetry.nearbyBoss.hp / Math.max(1, telemetry.nearbyBoss.maxHp)) * 100)}%`,
                  }}
                />
              </div>
              {!telemetry.nearbyBoss.defeated && (
                <div className="mt-1.5">
                  {profile.equippedWeaponId ? (
                    <button
                      onClick={onStrikeBoss}
                      className="w-full py-1 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Swords className="w-3.5 h-3.5" />
                      <span>Attack Boss [F]</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => openModalClean('weapons')}
                      className="w-full py-1 px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-[11px] font-semibold cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Swords className="w-3.5 h-3.5" />
                      <span>Equip a Weapon to Fight Boss</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {isSuperAdmin && adminInvisible && (
            <div className="px-3 py-1 rounded-lg bg-emerald-950/90 border border-emerald-400/60 text-[11px] font-mono-num font-bold text-emerald-200 flex items-center gap-1.5">
              <EyeOff className="w-3.5 h-3.5" />
              <span>Admin Cloak Active</span>
            </div>
          )}

          {telemetry.onTreadmillTier !== null && (
            <div className="px-3.5 py-1 rounded-lg bg-sky-950/92 border border-sky-400/70 text-[11px] font-bold text-sky-200">
              Treadmill T{telemetry.onTreadmillTier} Training · Earning Speed Points
            </div>
          )}

          {toast && (
            <div
              className={`px-3.5 py-1.5 rounded-xl border text-xs font-semibold shadow-lg flex items-center gap-2 ${
                toast.kind === 'finish' || toast.kind === 'broadcast'
                  ? 'bg-amber-950/95 border-yellow-400 text-yellow-200'
                  : toast.kind === 'error' || toast.kind === 'caught'
                  ? 'bg-rose-950/92 border-rose-500/60 text-rose-100'
                  : toast.kind === 'hatched' ||
                    toast.kind === 'unlocked' ||
                    toast.kind === 'rebirth' ||
                    toast.kind === 'crafted' ||
                    toast.kind === 'chest'
                  ? 'bg-emerald-950/92 border-emerald-500/60 text-emerald-100'
                  : 'bg-[#0b111b]/92 border-slate-600/80 text-slate-100'
              }`}
            >
              {toast.kind === 'finish' && <Trophy className="w-4 h-4 text-yellow-300 shrink-0" />}
              <span>{toast.message}</span>
            </div>
          )}
        </div>

        {/* Top-Right Compact Utility Controls */}
        <div className="pointer-events-auto flex flex-col items-end gap-2 relative">
          <div className="flex items-center gap-1.5">
            {snapshot && (
              <button
                onClick={() => openModalClean('leaderboard')}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#0b111b]/90 hover:bg-[#162030] border border-slate-700/70 text-xs font-bold text-amber-200 cursor-pointer whitespace-nowrap"
                title="Lobby Leaderboard [K]"
              >
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden md:inline">Ranks</span>
              </button>
            )}

            {snapshot && (
              <button
                onClick={() => openModalClean('lobby')}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#0b111b]/90 hover:bg-[#162030] border border-slate-700/70 text-xs text-slate-200 cursor-pointer whitespace-nowrap"
                title="Lobby & Friends"
              >
                <Users className="w-3.5 h-3.5 text-sky-400" />
                <span className="font-mono-num font-bold">
                  {snapshot.lobby.playerCount}/{snapshot.lobby.maxPlayers}
                </span>
              </button>
            )}

            <button
              onClick={onToggleMute}
              className="p-2 rounded-xl bg-[#0b111b]/90 hover:bg-[#162030] border border-slate-700/70 text-slate-200 cursor-pointer"
              title={audioSettings.muted ? 'Unmute Sound' : 'Mute Sound'}
            >
              {audioSettings.muted ? (
                <VolumeX className="w-4 h-4 text-slate-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-slate-200" />
              )}
            </button>

            <button
              onClick={() => {
                setMoreMenuOpen(false);
                setSettingsOpen((v) => !v);
              }}
              className={`p-2 rounded-xl border text-slate-200 cursor-pointer ${
                settingsOpen
                  ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                  : 'bg-[#0b111b]/90 hover:bg-[#162030] border-slate-700/70'
              }`}
              title="Settings"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            <button
              onClick={onLeaveLobby}
              className="p-2 rounded-xl bg-[#0b111b]/90 hover:bg-rose-950/90 border border-slate-700/70 hover:border-rose-500/60 text-slate-300 hover:text-rose-200 cursor-pointer"
              title="Return to Main Lobby"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

          {/* Settings Popover */}
          {settingsOpen && (
            <div className="w-68 p-4 rounded-xl bg-[#0b111b]/96 border border-slate-700 shadow-2xl space-y-3 text-xs">
              <div className="flex items-center justify-between font-display font-bold text-slate-100">
                <span>Settings</span>
                <button
                  onClick={() => setSettingsOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-2">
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

              <div className="pt-2 border-t border-slate-800 grid grid-cols-2 gap-1.5">
                <button
                  onClick={onToggleSlowMode}
                  className={`py-1.5 px-2 rounded-lg font-semibold border flex items-center justify-center gap-1.5 cursor-pointer ${
                    slowMode
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300'
                  }`}
                >
                  <Gauge className="w-3.5 h-3.5" />
                  <span>{slowMode ? 'Slow ON' : 'Slow Mode'}</span>
                </button>
                <button
                  onClick={onActivateGate}
                  className={`py-1.5 px-2 rounded-lg font-semibold border flex items-center justify-center gap-1.5 cursor-pointer ${
                    shieldSecLeft > 0
                      ? 'bg-sky-950/90 border-sky-400/60 text-sky-200'
                      : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>{shieldSecLeft > 0 ? `Shield ${shieldSecLeft}s` : 'Base Shield'}</span>
                </button>
              </div>

              {snapshot && (
                <button
                  onClick={copyInviteCode}
                  className="w-full py-1.5 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Copy className="w-3.5 h-3.5 text-sky-400" />
                    {copiedCode ? 'Code Copied!' : 'Copy Lobby Code'}
                  </span>
                  <span className="font-mono-num text-amber-300">{snapshot.lobby.code}</span>
                </button>
              )}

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

              <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[11px]">
                <span className="font-mono-num text-slate-400">
                  {formatNumber(profile.trainingPoints)} TP · Dex {profile.discoveredPetIds.length}/350
                </span>
                <button
                  onClick={() => openModalClean('credits')}
                  className="text-sky-300 hover:text-sky-200 underline cursor-pointer"
                >
                  Credits
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* HATCH REVEAL CELEBRATION CARD */}
      {hatchReveal && (
        <div
          className="pointer-events-auto self-center my-auto bg-[#0b1220]/96 border-2 rounded-2xl px-6 py-5 shadow-2xl max-w-sm w-full text-center relative"
          style={{ borderColor: RARITY_STYLE[hatchReveal.rarity].hex }}
        >
          <button
            onClick={onDismissHatchReveal}
            className="absolute right-3 top-3 p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            aria-label="Close hatch reveal"
          >
            <X className="w-4 h-4" />
          </button>
          <div
            className="text-xs font-mono-num font-bold uppercase tracking-widest"
            style={{ color: RARITY_STYLE[hatchReveal.rarity].text }}
          >
            Level {hatchReveal.levelId} · {hatchReveal.rarity} Pet Hatched!
          </div>
          <div className="mt-1.5 font-display font-extrabold text-2xl text-white">
            {hatchReveal.petName}
          </div>
          <div className="mt-2 flex items-center justify-center gap-2 text-xs font-mono-num">
            <span
              style={{ color: EGG_SIZE_CONFIG[hatchReveal.size]?.color ?? '#e2e8f0' }}
              className="font-bold"
            >
              {hatchReveal.size} Size
            </span>
            {hatchReveal.mutation !== 'Normal' && (
              <>
                <span className="text-slate-500">·</span>
                <span className="text-amber-300 font-bold">{hatchReveal.mutation} Mutation</span>
              </>
            )}
          </div>
          <div className="mt-3 text-lg font-mono-num font-extrabold text-emerald-400">
            +{formatMoney(hatchReveal.incomePerSec)}/s
          </div>
        </div>
      )}

      {/* BOTTOM PERIMETER: INTERACTION PROMPT + STAMINA + COMPACT 6-BUTTON DOCK */}
      <div className="flex flex-col items-center gap-2 w-full relative">
        {/* Visual Desktop Keyboard Controls Overlay (skippable, auto-hides after hatching first pet) */}
        {!showTouchPad && controlsHintVisible && profile.pets.length === 0 && (
          <div className="hidden md:flex pointer-events-auto absolute left-0 bottom-0 items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#0b111b]/88 border border-slate-700/75 text-[11px] text-slate-200 shadow-lg">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 font-mono-num text-[10px] font-bold text-white">WASD</kbd>
              <span className="text-slate-400">Move</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 font-mono-num text-[10px] font-bold text-white">Shift</kbd>
              <span className="text-slate-400">Sprint</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 font-mono-num text-[10px] font-bold text-amber-200">E</kbd>
              <span className="text-slate-400">Steal/Plant</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 font-mono-num text-[10px] font-bold text-white">Drag</kbd>
              <span className="text-slate-400">Look</span>
            </span>
            <button
              onClick={() => setControlsHintVisible(false)}
              className="ml-0.5 p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
              aria-label="Hide controls overlay"
              title="Hide controls"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {telemetry.hint && (
          <button
            onClick={() => telemetry.hint?.action()}
            className="pointer-events-auto flex items-center gap-3 px-4 py-2 rounded-xl bg-[#0b111b]/95 border shadow-xl transition-transform active:scale-95 cursor-pointer"
            style={{ borderColor: telemetry.hint.accent }}
          >
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center font-mono-num font-extrabold text-sm text-slate-950 shrink-0"
              style={{ backgroundColor: telemetry.hint.accent }}
            >
              E
            </span>
            <div className="text-left">
              <div className="text-sm font-bold text-slate-100 leading-tight">
                {telemetry.hint.label}
              </div>
              {telemetry.hint.sublabel && (
                <div className="text-[11px] text-slate-300">{telemetry.hint.sublabel}</div>
              )}
            </div>
          </button>
        )}

        {/* Carried Egg Status + Contextual Sprint Stamina */}
        {(carried.length > 0 || showStaminaBar) && (
          <div className="flex items-center gap-2.5">
            {carried.length > 0 && (
              <div className="bg-[#0b111b]/92 border border-amber-400/65 rounded-lg px-3 py-1 flex items-center gap-2 text-xs shadow">
                <Egg
                  className="w-4 h-4 shrink-0"
                  style={{
                    color: RARITY_STYLE[EGG_MAP[carried[0].eggId]?.rarity ?? 'Common'].hex,
                  }}
                />
                <span className="font-bold text-amber-200">
                  {carried[0].eggSize} {EGG_MAP[carried[0].eggId]?.name ?? 'Egg'}
                </span>
                <span className="font-mono-num text-slate-400">
                  ({carried.length}/{carryCap})
                </span>
              </div>
            )}

            {showStaminaBar && (
              <div className="w-32 bg-[#0b111b]/90 border border-slate-700/75 rounded-lg px-2.5 py-1 flex items-center gap-2">
                <span className="text-[10px] font-bold text-slate-400 shrink-0">SPRINT</span>
                <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-100"
                    style={{
                      width: `${telemetry.stamina}%`,
                      backgroundColor: telemetry.stamina < 25 ? '#f43f5e' : '#38bdf8',
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Expandable "More" Menu Popover (Clean 3-Column Grid of Secondary Features) */}
        {moreMenuOpen && !dockCollapsed && (
          <div className="pointer-events-auto mb-1 p-3 rounded-xl bg-[#0b111b]/96 border border-slate-700/85 shadow-2xl w-[336px] sm:w-[410px]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-display font-bold text-slate-200">All Menus</span>
              <button
                onClick={() => setMoreMenuOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <MoreItem icon={<RefreshCw className="w-3.5 h-3.5 text-amber-400" />} label="Reset Eggs" onClick={() => openModalClean('egg_reset')} />
              <MoreItem icon={<Flag className="w-3.5 h-3.5 text-amber-300" />} label="50 Bosses" onClick={() => openModalClean('track')} />
              <MoreItem icon={<Activity className="w-3.5 h-3.5 text-cyan-300" />} label="Treadmills" onClick={() => openModalClean('treadmills')} />
              <MoreItem icon={<Wind className="w-3.5 h-3.5 text-fuchsia-400" />} label="Trails" onClick={() => openModalClean('trails')} />
              <MoreItem icon={<Gift className="w-3.5 h-3.5 text-yellow-400" />} label={dailyReady ? 'Daily!' : 'Daily'} highlight={dailyReady} onClick={() => openModalClean('rewards')} />
              <MoreItem icon={<Target className="w-3.5 h-3.5 text-sky-300" />} label="Missions" onClick={() => openModalClean('missions')} />
              <MoreItem icon={<Award className="w-3.5 h-3.5 text-violet-400" />} label="Quests" onClick={() => openModalClean('quests')} />
              <MoreItem icon={<Trophy className="w-3.5 h-3.5 text-amber-300" />} label="Badges" onClick={() => openModalClean('achievements')} />
              <MoreItem icon={<Flame className="w-3.5 h-3.5 text-rose-400" />} label="Events" onClick={() => openModalClean('events')} />
              <MoreItem icon={<ArrowLeftRight className="w-3.5 h-3.5 text-cyan-400" />} label={telemetry.pendingTradeCount > 0 ? `Trade (${telemetry.pendingTradeCount})` : 'Trade'} highlight={telemetry.pendingTradeCount > 0} onClick={() => openModalClean('trade')} />
              <MoreItem icon={<RotateCcw className="w-3.5 h-3.5 text-teal-400" />} label="Rebirth" onClick={() => openModalClean('rebirth')} />
              <MoreItem icon={<Shirt className="w-3.5 h-3.5 text-pink-400" />} label="Wardrobe" onClick={() => openModalClean('wardrobe')} />
            </div>
          </div>
        )}

        {/* Collapsible Sleek 6-Button Core Bottom Dock */}
        <div className="pointer-events-auto flex flex-col items-center">
          <button
            onClick={() => {
              setMoreMenuOpen(false);
              setDockCollapsed((c) => !c);
            }}
            className="mb-1 inline-flex items-center gap-1 px-3 py-0.5 rounded-t-lg bg-[#0b111b]/90 border border-b-0 border-slate-700/70 text-[11px] text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            {dockCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            {dockCollapsed ? 'Show Controls' : 'Hide Controls'}
          </button>

          {!dockCollapsed && (
            <div className="flex items-center gap-1.5 p-1.5 rounded-xl bg-[#0b111b]/92 border border-slate-700/75 shadow-xl max-w-[96vw]">
              <DockButton
                icon={<ArrowUpCircle className="w-4 h-4 text-sky-400" />}
                label="Upgrades"
                shortcut="U"
                onClick={() => openModalClean('upgrades')}
              />
              <DockButton
                icon={<Egg className="w-4 h-4 text-emerald-400" />}
                label={readyEggsCount > 0 ? `Hatch (${readyEggsCount}!)` : `Pets (${profile.pets.length})`}
                shortcut="P"
                highlight={readyEggsCount > 0}
                onClick={() => openModalClean('pets')}
              />
              <DockButton
                icon={<Swords className="w-4 h-4 text-rose-400" />}
                label="Weapons"
                shortcut="Y"
                highlight={Boolean(profile.equippedWeaponId)}
                onClick={() => openModalClean('weapons')}
              />
              <DockButton
                icon={<Dices className="w-4 h-4 text-pink-400" />}
                label="Wheel"
                shortcut="H"
                onClick={() => openModalClean('lucky_wheel')}
              />
              <DockButton
                icon={<Hammer className="w-4 h-4 text-orange-400" />}
                label="Forge"
                shortcut="J"
                onClick={() => openModalClean('craft')}
              />
              <DockButton
                icon={<Grid2x2 className="w-4 h-4 text-amber-300" />}
                label={dailyReady || telemetry.pendingTradeCount > 0 ? 'More!' : 'More'}
                highlight={moreMenuOpen || dailyReady || telemetry.pendingTradeCount > 0}
                onClick={() => {
                  setSettingsOpen(false);
                  setMoreMenuOpen((v) => !v);
                }}
              />
              {isSuperAdmin && (
                <DockButton
                  icon={<Crown className="w-4 h-4 text-amber-300" />}
                  label="Admin"
                  shortcut="A"
                  highlight
                  onClick={onOpenAdminPanel}
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* MOBILE / TOUCH CONTROLS OVERLAY */}
      {showTouchPad && (
        <>
          <div
            className="pointer-events-auto fixed left-5 bottom-24 w-28 h-28 rounded-full bg-slate-900/75 border-2 border-slate-600/70 flex items-center justify-center touch-none"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const rect = e.currentTarget.getBoundingClientRect();
              joyOrigin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
            }}
            onPointerMove={(e) => {
              if (!joyOrigin.current) return;
              const dx = e.clientX - joyOrigin.current.x;
              const dy = e.clientY - joyOrigin.current.y;
              const maxR = 40;
              const dist = Math.hypot(dx, dy);
              const clamped = Math.min(dist, maxR);
              const ang = Math.atan2(dy, dx);
              const kx = Math.cos(ang) * clamped;
              const ky = Math.sin(ang) * clamped;
              setJoyKnob({ x: kx, y: ky });
              onMobileMove(kx / maxR, ky / maxR);
            }}
            onPointerUp={resetJoystick}
            onPointerCancel={resetJoystick}
            onLostPointerCapture={resetJoystick}
          >
            <div
              className="w-11 h-11 rounded-full bg-amber-400/90 border-2 border-white shadow-md"
              style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
            />
          </div>

          <div
            className="pointer-events-auto fixed right-4 bottom-24 flex flex-col items-end gap-2.5"
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).dataset.camPad) {
                camDragRef.current = { x: e.clientX, y: e.clientY };
              }
            }}
            onPointerMove={(e) => {
              if (!camDragRef.current) return;
              const dx = e.clientX - camDragRef.current.x;
              const dy = e.clientY - camDragRef.current.y;
              camDragRef.current = { x: e.clientX, y: e.clientY };
              onMobileCameraDrag(dx, dy);
            }}
            onPointerUp={() => {
              camDragRef.current = null;
            }}
            onPointerCancel={() => {
              camDragRef.current = null;
            }}
          >
            <div
              data-cam-pad="true"
              className="w-24 h-12 rounded-xl bg-slate-900/60 border border-slate-600/60 flex items-center justify-center text-[10px] text-slate-300"
            >
              Drag Look
            </div>
            <div className="flex items-center gap-2">
              <button
                onPointerDown={() => onMobileSprint(true)}
                onPointerUp={() => onMobileSprint(false)}
                onPointerCancel={() => onMobileSprint(false)}
                onPointerLeave={() => onMobileSprint(false)}
                className="w-14 h-14 rounded-full bg-sky-600/90 active:bg-sky-500 text-white text-xs font-bold border border-sky-300/60"
              >
                Sprint
              </button>
              <button
                onClick={onMobileJump}
                className="w-14 h-14 rounded-full bg-emerald-600/90 active:bg-emerald-500 text-white text-xs font-bold border border-emerald-300/60"
              >
                Jump
              </button>
              <button
                onClick={onMobileInteract}
                className="w-16 h-16 rounded-full bg-amber-500 active:bg-amber-400 text-slate-950 text-sm font-extrabold border-2 border-amber-200"
              >
                <Sparkles className="w-5 h-5 mx-auto" />
                Use
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

const DockButton: React.FC<{
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  highlight?: boolean;
  onClick: () => void;
}> = ({ icon, label, shortcut, highlight, onClick }) => (
  <button
    onClick={onClick}
    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
      highlight
        ? 'bg-emerald-600/35 hover:bg-emerald-600/50 border border-emerald-400/60 text-emerald-100'
        : 'bg-[#141d2c] hover:bg-[#1e2c42] border border-slate-700/60 text-slate-200'
    }`}
  >
    {icon}
    <span>{label}</span>
    {shortcut && (
      <span className="hidden lg:inline text-[10px] font-mono-num text-slate-400">[{shortcut}]</span>
    )}
  </button>
);

const MoreItem: React.FC<{
  icon: React.ReactNode;
  label: string;
  highlight?: boolean;
  onClick: () => void;
}> = ({ icon, label, highlight, onClick }) => (
  <button
    onClick={onClick}
    className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
      highlight
        ? 'bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/60 text-amber-100'
        : 'bg-[#141d2c] hover:bg-[#1e2c42] border border-slate-700/60 text-slate-200'
    }`}
  >
    {icon}
    <span className="truncate">{label}</span>
  </button>
);
