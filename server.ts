import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import zlib from 'zlib';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ACHIEVEMENTS,
  ANIMUS_WITCH_HUNTER_EGG_ID,
  ANIMUS_WITCH_HUNTER_PET_ID,
  BOSSES,
  BOSS_MAP,
  DAILY_REWARDS,
  EGG_MAP,
  EGG_RESET_WAVE_DURATION_MS,
  EGG_RESET_WAVE_INTERVAL_MS,
  LEVELS,
  LUCKY_WHEEL_COOLDOWN_MS,
  LUCKY_WHEEL_MONEY_COST,
  LUCKY_WHEEL_TP_COST,
  MISSIONS,
  MUTATION_ORDER,
  PET_MAP,
  QUESTS,
  SPECIAL_EVENTS,
  SPECIAL_EVENT_MAP,
  TRAIL_MAP,
  UPGRADE_MAP,
  WEAPON_MAP,
  getAllBossesEggResetCost,
  getBossDef,
  getBossEggResetCost,
  getCarryCapacity,
  getCraftCost,
  getEggForLevelRarity,
  getLevelBossBounty,
  getLevelBossMaxHp,
  getMaxBasePetSlots,
  getMaxFollowerPets,
  getMaxHatchSlots,
  getNextCraftMutation,
  getPetIncome,
  getPetLevelUpCost,
  getPlayerIncomePerSecond,
  getPlayerRunSpeed,
  getRebirthRequirement,
  getTreadmillDef,
  getTreadmillTrainingPointsCost,
  getWeaponDef,
  rollHatchDurationSeconds,
  rollLuckyWheelSlice,
  rollPetMutation,
} from './src/shared/catalog.ts';
import {
  EGG_SIZE_ORDER,
  RARITY_ORDER,
  RARITY_STYLE,
  formatMoney,
  rollRandomEggSize,
  type EggSize,
  type Rarity,
} from './src/shared/format.ts';
import type {
  ActiveSpecialEvent,
  AdminGodState,
  ClientMessage,
  EggResetWaveState,
  FinalBossHazard,
  FinalBossMinion,
  FinalBossPhase,
  FinalBossState,
  GlobalLeaderboardData,
  GlobalLeaderboardEntry,
  InvitePermission,
  LobbyCapacity,
  LobbyLeaderboardEntry,
  LobbyPlayerState,
  LobbySnapshot,
  LobbySummary,
  MainLobbyPlayerState,
  MainLobbySnapshot,
  OwnedPet,
  PetFormation,
  PetMutation,
  PlayerProfile,
  ServerMessage,
  SpecialEventId,
  TradeSession,
  WorldBossState,
  WorldNestState,
} from './src/shared/types.ts';
import {
  ARENA_HALF_WIDTH,
  ARENA_NORTH_WALL_Z,
  BASE_ANCHORS,
  FINAL_BOSS_ARENA_CENTER,
  FINAL_BOSS_ARENA_HALF_WIDTH,
  FINAL_BOSS_GATE_Z,
  FINAL_BOSS_HOME_POS,
  FINISH_START_Z,
  FINISH_TROPHY_POS,
  MAIN_LOBBY_RADIUS,
  MAIN_LOBBY_SPAWN,
  SAFE_ZONE_Z,
  START_BACK_Z,
  TOTAL_LEVELS,
  TREADMILL_PADS,
  clampToBase,
  getArenaHalfWidthAtZ,
  getLevelAtZ,
  getLevelBossHome,
  getLevelEggNests,
  getLevelGateZ,
  getLevelObstacles,
  getLevelTreasureChest,
  getSlotWorldPos,
} from './src/shared/worldMath.ts';
import {
  appendSecurityLog,
  claimInitialAdminPassword,
  createPlayerBackup,
  getActiveBan,
  getAdminAuthStatus,
  getBackupProfile,
  getSecurityLogs,
  listActiveBans,
  listBackups,
  loadAdminStores,
  removeBan,
  requireSuperAdminMiddleware,
  setTempBan,
  verifyAdminLogin,
  verifyAdminToken,
  verifyFirebaseAdminIdToken,
  type VerifiedAdminClaims,
} from './serverAdmin.ts';

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const PROFILES_FILE = path.join(DATA_DIR, 'profiles.json');
const INITIAL_PUBLIC_SERVER_COUNT = 25;
const DEFAULT_LOBBY_CAPACITY: LobbyCapacity = 5;
const MAIN_LOBBY_CAPACITY = 120;
const SERVER_BOOT_TIME = Date.now();
let totalMatchmakingAssignments = 0;

const DEFAULT_ADMIN_GOD: AdminGodState = {
  invisible: true,
  fly: false,
  noclip: false,
  invincible: true,
  infiniteSprint: true,
  speedMultiplier: 1,
};

interface ClientTransport {
  readonly readyState: number;
  send(data: string): void;
  close?: () => void;
}

class HttpRealtimeTransport implements ClientTransport {
  public readonly sessionId: string;
  public readyState: number = WebSocket.OPEN;
  public lastSeenAt: number = Date.now();
  private queue: string[] = [];

  constructor(sessionId: string) {
    this.sessionId = sessionId;
  }

  public send(data: string): void {
    if (this.readyState !== WebSocket.OPEN) return;
    // Deduplicate queued state_tick / main_lobby_tick packets so polling clients always get the latest snapshot
    if (data.startsWith('{"type":"state_tick"') || data.startsWith('{"type":"main_lobby_tick"')) {
      const prefix = data.startsWith('{"type":"state_tick"') ? '{"type":"state_tick"' : '{"type":"main_lobby_tick"';
      for (let i = this.queue.length - 1; i >= 0; i--) {
        if (this.queue[i].startsWith(prefix)) {
          this.queue.splice(i, 1);
          break;
        }
      }
    }
    if (this.queue.length >= 64) {
      this.queue.shift();
    }
    this.queue.push(data);
  }

  public drain(): ServerMessage[] {
    this.lastSeenAt = Date.now();
    if (this.queue.length === 0) return [];
    const out: ServerMessage[] = [];
    for (const raw of this.queue) {
      try {
        out.push(JSON.parse(raw) as ServerMessage);
      } catch {
        // ignore malformed
      }
    }
    this.queue = [];
    return out;
  }

  public close(): void {
    this.readyState = WebSocket.CLOSED;
    this.queue = [];
  }
}

interface ClientSession {
  ws: ClientTransport;
  playerId: string;
  inMainLobby: boolean;
  lobbyId: string | null;
  lastTrainAt: number;
  lastBossAttackAt: number;
  lastWheelSpinAt: number;
  lastMoveAt: number;
  lastResetPanelAt: number;
  isSuperAdmin: boolean;
  adminEmail: string | null;
  god: AdminGodState;
}

interface LevelSimState {
  levelId: number;
  boss: WorldBossState;
  nests: WorldNestState[];
}

interface LobbyRoom {
  id: string;
  name: string;
  code: string;
  isPrivate: boolean;
  isSystemPublic: boolean;
  serverNumber: number | null;
  maxPlayers: LobbyCapacity;
  hostPlayerId: string | null;
  invitePermission: InvitePermission;
  inviteToken: string;
  createdAt: number;
  lastEmptyAt: number | null;
  levelsInitialized: boolean;
  players: Map<string, LobbyPlayerState>;
  levels: Map<number, LevelSimState>;
  trades: Map<string, TradeSession>;
  finalBoss: FinalBossState;
  eggResetWave: EggResetWaveState;
  lastFinalBossMeleeAt?: number;
  lastEnragedMinionWaveAt?: number;
}

const profiles = new Map<string, PlayerProfile>();
const sessions = new Map<ClientTransport, ClientSession>();
const playerSockets = new Map<string, ClientTransport>();
const httpTransports = new Map<string, HttpRealtimeTransport>();
const mainLobbyPlayers = new Map<string, MainLobbyPlayerState>();
const lobbies = new Map<string, LobbyRoom>();
let cachedGlobalLeaderboard: GlobalLeaderboardData | null = null;
let cachedGlobalLeaderboardAt = 0;
const serverBootedAt = SERVER_BOOT_TIME;
let lastMainLobbyTickAt = 0;

// Global rotating Special Event state
let activeSpecialEvent: ActiveSpecialEvent | null = null;
let nextAutoEventAt = Date.now() + 35_000;
let autoEventCursor = 0;

function getUtcDateKey(ms = Date.now()): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function getUtcWeekKey(ms = Date.now()): string {
  const d = new Date(ms);
  const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const dayNum = Math.floor((d.getTime() - jan1.getTime()) / 86_400_000) + 1;
  const week = Math.ceil((dayNum + jan1.getUTCDay()) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function getSessionByPlayerId(playerId: string): ClientSession | null {
  const ws = playerSockets.get(playerId);
  return ws ? sessions.get(ws) ?? null : null;
}

function isPlayerInvisibleAdmin(playerId: string): boolean {
  const s = getSessionByPlayerId(playerId);
  return Boolean(s && s.isSuperAdmin && s.god.invisible);
}

function isPlayerInvincibleAdmin(playerId: string): boolean {
  const s = getSessionByPlayerId(playerId);
  return Boolean(s && s.isSuperAdmin && (s.god.invincible || s.god.invisible));
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. PERSISTENT PROFILE STORAGE & AUTOMATIC MIGRATION
// ─────────────────────────────────────────────────────────────────────────────

function createEmptyHatchSlot(slotIndex: number) {
  return {
    slotIndex,
    eggId: null,
    eggSize: null,
    startedAt: null,
    hatchAt: null,
    totalDurationSec: null,
    ready: false,
    plantedX: null,
    plantedZ: null,
  };
}

function ensureHatchSlots(profile: PlayerProfile): void {
  const needed = getMaxHatchSlots(profile);
  while (profile.hatchSlots.length < needed) {
    profile.hatchSlots.push(createEmptyHatchSlot(profile.hatchSlots.length));
  }
  if (profile.hatchSlots.length > needed) {
    profile.hatchSlots = profile.hatchSlots.slice(0, needed);
  }
  for (const s of profile.hatchSlots) {
    if (s.eggId && !EGG_MAP[s.eggId]) {
      s.eggId = null;
      s.eggSize = null;
      s.startedAt = null;
      s.hatchAt = null;
      s.totalDurationSec = null;
      s.ready = false;
      s.plantedX = null;
      s.plantedZ = null;
    }
  }
}

function ensureMissionRollover(profile: PlayerProfile): void {
  const today = getUtcDateKey();
  const week = getUtcWeekKey();
  if (profile.missions.dailyKey !== today) {
    profile.missions.dailyKey = today;
    profile.missions.dailyEggsStolen = 0;
    profile.missions.dailyEggsHatched = 0;
    profile.missions.dailyMoneyEarned = 0;
    profile.missions.dailyTreadmillTicks = 0;
    profile.missions.dailyBossEscapes = 0;
    profile.missions.claimedMissionIds = profile.missions.claimedMissionIds.filter((id) => !id.startsWith('d_'));
  }
  if (profile.missions.weeklyKey !== week) {
    profile.missions.weeklyKey = week;
    profile.missions.weeklyEggsStolen = 0;
    profile.missions.weeklyEggsHatched = 0;
    profile.missions.weeklyRarePlusHatched = 0;
    profile.missions.weeklyCraftsDone = 0;
    profile.missions.claimedMissionIds = profile.missions.claimedMissionIds.filter((id) => !id.startsWith('w_'));
  }
}

function recordDiscoveredPet(profile: PlayerProfile, petId: string): void {
  if (PET_MAP[petId] && !profile.discoveredPetIds.includes(petId)) {
    profile.discoveredPetIds.push(petId);
  }
}

function createDefaultProfile(playerId: string, name: string): PlayerProfile {
  const prof: PlayerProfile = {
    playerId,
    name: sanitizeName(name) || `Runner_${playerId.slice(-4).toUpperCase()}`,
    money: 0,
    vaultMoney: 0,
    totalEarned: 0,
    rebirths: 0,
    unlockedLevel: TOTAL_LEVELS,
    completedLevel50: false,
    treadmillTier: 1,
    trainingPoints: 0,
    ownedTrails: [],
    equippedTrailId: null,
    ownedWeapons: [],
    equippedWeaponId: null,
    upgrades: {
      speed: 0,
      treadmill: 0,
      sprintDuration: 0,
      carrySpeed: 0,
      carryCapacity: 0,
      hatchSpeed: 0,
      baseExpansion: 0,
      petSlots: 0,
      incomeMultiplier: 0,
      securityGate: 0,
    },
    customization: {
      outfitId: 'ranger',
      hatId: 'explorer',
      accessoryId: 'backpack',
      skinTone: '#f5cba7',
      shoesId: 'classic',
      glovesId: 'none',
      auraId: 'none',
      runEffectId: 'dust',
      petFormation: 'arc',
    },
    hatchSlots: [],
    pets: [],
    discoveredPetIds: [],
    quests: {
      eggsStolen: 0,
      eggsHatched: 0,
      levelsUnlocked: TOTAL_LEVELS,
      upgradesBought: 0,
      claimedIds: [],
    },
    dailyRewards: {
      streak: 0,
      lastClaimDate: null,
      totalClaims: 0,
    },
    missions: {
      dailyKey: getUtcDateKey(),
      weeklyKey: getUtcWeekKey(),
      dailyEggsStolen: 0,
      dailyEggsHatched: 0,
      dailyMoneyEarned: 0,
      dailyTreadmillTicks: 0,
      dailyBossEscapes: 0,
      weeklyEggsStolen: 0,
      weeklyEggsHatched: 0,
      weeklyRarePlusHatched: 0,
      weeklyCraftsDone: 0,
      claimedMissionIds: [],
    },
    claimedAchievements: [],
    openedChests: [],
    stats: {
      bossesEscaped: 0,
      bossesDefeated: 0,
      animusDefeats: 0,
      treadmillSeconds: 0,
      maxLevelReached: 1,
      craftsDone: 0,
      tradesDone: 0,
      chestsOpened: 0,
      legendaryPlusHatched: 0,
    },
  };
  ensureHatchSlots(prof);
  return prof;
}

function normalizeProfile(raw: Record<string, unknown>, playerId: string, fallbackName: string): PlayerProfile {
  const base = createDefaultProfile(playerId, String(raw.name || fallbackName));
  const rawUpg = (raw.upgrades && typeof raw.upgrades === 'object' ? raw.upgrades : {}) as Record<string, unknown>;
  const rawQuests = (raw.quests && typeof raw.quests === 'object' ? raw.quests : {}) as Record<string, unknown>;
  const rawCustom = (raw.customization && typeof raw.customization === 'object' ? raw.customization : {}) as Record<string, unknown>;
  const rawDaily = (raw.dailyRewards && typeof raw.dailyRewards === 'object' ? raw.dailyRewards : {}) as Record<string, unknown>;
  const rawMissions = (raw.missions && typeof raw.missions === 'object' ? raw.missions : {}) as Record<string, unknown>;
  const rawStats = (raw.stats && typeof raw.stats === 'object' ? raw.stats : {}) as Record<string, unknown>;

  const unlockedLevel = TOTAL_LEVELS;

  const pets: OwnedPet[] = Array.isArray(raw.pets)
    ? raw.pets
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object' && PET_MAP[String((p as Record<string, unknown>).petId)]))
        .map((p) => ({
          uid: String(p.uid || `pet_${Math.random().toString(36).slice(2, 10)}`),
          petId: String(p.petId),
          nickname: sanitizeName(String(p.nickname || PET_MAP[String(p.petId)].name)) || PET_MAP[String(p.petId)].name,
          level: Math.max(1, Number(p.level) || 1),
          size: (EGG_SIZE_ORDER.includes(String(p.size) as EggSize) ? String(p.size) : 'Normal') as EggSize,
          mutation: (MUTATION_ORDER.includes(String(p.mutation) as PetMutation)
            ? String(p.mutation)
            : 'Normal') as PetMutation,
          placedInBase: Boolean(p.placedInBase),
          equippedFollower: Boolean(p.equippedFollower),
          customIncome: typeof p.customIncome === 'number' && Number.isFinite(p.customIncome) ? p.customIncome : undefined,
        }))
    : [];

  const discoveredSet = new Set<string>(
    Array.isArray(raw.discoveredPetIds) ? raw.discoveredPetIds.map(String).filter((id) => Boolean(PET_MAP[id])) : []
  );
  for (const p of pets) discoveredSet.add(p.petId);

  const ownedTrails = Array.isArray(raw.ownedTrails)
    ? raw.ownedTrails.map(String).filter((id) => Boolean(TRAIL_MAP[id]))
    : [];
  const eqTrail =
    typeof raw.equippedTrailId === 'string' && ownedTrails.includes(raw.equippedTrailId)
      ? raw.equippedTrailId
      : null;

  const ownedWeapons = Array.isArray(raw.ownedWeapons)
    ? [...new Set(raw.ownedWeapons.map(String).filter((id) => Boolean(WEAPON_MAP[id])))]
    : [];
  const eqWeapon =
    typeof raw.equippedWeaponId === 'string' && ownedWeapons.includes(raw.equippedWeaponId)
      ? raw.equippedWeaponId
      : null;

  const formation = (['line', 'arc', 'orbit', 'v_wing'].includes(String(rawCustom.petFormation))
    ? String(rawCustom.petFormation)
    : 'arc') as PetFormation;

  const prof: PlayerProfile = {
    ...base,
    name: sanitizeName(String(raw.name || fallbackName)) || base.name,
    money: Math.max(0, Number(raw.money) || 0),
    vaultMoney: Math.max(0, Number(raw.vaultMoney) || 0),
    totalEarned: Math.max(0, Number(raw.totalEarned) || 0),
    rebirths: Math.max(0, Number(raw.rebirths) || 0),
    unlockedLevel,
    completedLevel50: Boolean(raw.completedLevel50),
    treadmillTier: Math.max(1, Math.min(5, Number(raw.treadmillTier) || 1)),
    trainingPoints: Math.max(0, Number(raw.trainingPoints) || 0),
    ownedTrails,
    equippedTrailId: eqTrail,
    ownedWeapons,
    equippedWeaponId: eqWeapon,
    upgrades: {
      speed: Math.max(0, Math.min(50, Number(rawUpg.speed) || 0)),
      treadmill: Math.max(0, Math.min(40, Number(rawUpg.treadmill) || 0)),
      sprintDuration: Math.max(0, Math.min(25, Number(rawUpg.sprintDuration) || 0)),
      carrySpeed: Math.max(0, Math.min(20, Number(rawUpg.carrySpeed) || 0)),
      carryCapacity: Math.max(0, Math.min(4, Number(rawUpg.carryCapacity) || 0)),
      hatchSpeed: Math.max(0, Math.min(25, Number(rawUpg.hatchSpeed) || 0)),
      baseExpansion: Math.max(0, Math.min(10, Number(rawUpg.baseExpansion) || 0)),
      petSlots: Math.max(0, Math.min(25, Number(rawUpg.petSlots) || 0)),
      incomeMultiplier: Math.max(0, Math.min(25, Number(rawUpg.incomeMultiplier) || 0)),
      securityGate: Math.max(0, Math.min(12, Number(rawUpg.securityGate) || 0)),
    },
    customization: {
      outfitId: String(rawCustom.outfitId || 'ranger'),
      hatId: String(rawCustom.hatId || 'explorer'),
      accessoryId: String(rawCustom.accessoryId || 'backpack'),
      skinTone: String(rawCustom.skinTone || '#f5cba7'),
      shoesId: String(rawCustom.shoesId || 'classic'),
      glovesId: String(rawCustom.glovesId || 'none'),
      auraId: String(rawCustom.auraId || 'none'),
      runEffectId: String(rawCustom.runEffectId || 'dust'),
      petFormation: formation,
    },
    hatchSlots: Array.isArray(raw.hatchSlots)
      ? raw.hatchSlots.map((s: Record<string, unknown>, idx: number) => ({
          slotIndex: idx,
          eggId: typeof s?.eggId === 'string' && EGG_MAP[s.eggId] ? s.eggId : null,
          eggSize: (EGG_SIZE_ORDER.includes(String(s?.eggSize) as EggSize)
            ? String(s.eggSize)
            : s?.eggId
            ? 'Normal'
            : null) as EggSize | null,
          startedAt: typeof s?.startedAt === 'number' ? s.startedAt : null,
          hatchAt: typeof s?.hatchAt === 'number' ? s.hatchAt : null,
          totalDurationSec: typeof s?.totalDurationSec === 'number' ? s.totalDurationSec : null,
          ready: Boolean(s?.ready),
          plantedX: typeof s?.plantedX === 'number' && Number.isFinite(s.plantedX) ? s.plantedX : null,
          plantedZ: typeof s?.plantedZ === 'number' && Number.isFinite(s.plantedZ) ? s.plantedZ : null,
        }))
      : [],
    pets,
    discoveredPetIds: [...discoveredSet],
    quests: {
      eggsStolen: Math.max(0, Number(rawQuests.eggsStolen) || 0),
      eggsHatched: Math.max(0, Number(rawQuests.eggsHatched) || 0),
      levelsUnlocked: Math.max(unlockedLevel, Number(rawQuests.levelsUnlocked) || TOTAL_LEVELS),
      upgradesBought: Math.max(0, Number(rawQuests.upgradesBought) || 0),
      claimedIds: Array.isArray(rawQuests.claimedIds) ? rawQuests.claimedIds.map(String) : [],
    },
    dailyRewards: {
      streak: Math.max(0, Number(rawDaily.streak) || 0),
      lastClaimDate: typeof rawDaily.lastClaimDate === 'string' ? rawDaily.lastClaimDate : null,
      totalClaims: Math.max(0, Number(rawDaily.totalClaims) || 0),
    },
    missions: {
      dailyKey: typeof rawMissions.dailyKey === 'string' ? rawMissions.dailyKey : getUtcDateKey(),
      weeklyKey: typeof rawMissions.weeklyKey === 'string' ? rawMissions.weeklyKey : getUtcWeekKey(),
      dailyEggsStolen: Math.max(0, Number(rawMissions.dailyEggsStolen) || 0),
      dailyEggsHatched: Math.max(0, Number(rawMissions.dailyEggsHatched) || 0),
      dailyMoneyEarned: Math.max(0, Number(rawMissions.dailyMoneyEarned) || 0),
      dailyTreadmillTicks: Math.max(0, Number(rawMissions.dailyTreadmillTicks) || 0),
      dailyBossEscapes: Math.max(0, Number(rawMissions.dailyBossEscapes) || 0),
      weeklyEggsStolen: Math.max(0, Number(rawMissions.weeklyEggsStolen) || 0),
      weeklyEggsHatched: Math.max(0, Number(rawMissions.weeklyEggsHatched) || 0),
      weeklyRarePlusHatched: Math.max(0, Number(rawMissions.weeklyRarePlusHatched) || 0),
      weeklyCraftsDone: Math.max(0, Number(rawMissions.weeklyCraftsDone) || 0),
      claimedMissionIds: Array.isArray(rawMissions.claimedMissionIds)
        ? rawMissions.claimedMissionIds.map(String)
        : [],
    },
    claimedAchievements: Array.isArray(raw.claimedAchievements) ? raw.claimedAchievements.map(String) : [],
    openedChests: Array.isArray(raw.openedChests) ? raw.openedChests.map(String) : [],
    stats: {
      bossesEscaped: Math.max(0, Number(rawStats.bossesEscaped) || 0),
      bossesDefeated: Math.max(0, Number(rawStats.bossesDefeated) || 0),
      animusDefeats: Math.max(0, Number(rawStats.animusDefeats) || 0),
      treadmillSeconds: Math.max(0, Number(rawStats.treadmillSeconds) || 0),
      maxLevelReached: Math.max(1, Math.min(52, Number(rawStats.maxLevelReached) || 1)),
      craftsDone: Math.max(0, Number(rawStats.craftsDone) || 0),
      tradesDone: Math.max(0, Number(rawStats.tradesDone) || 0),
      chestsOpened: Math.max(0, Number(rawStats.chestsOpened) || 0),
      legendaryPlusHatched: Math.max(0, Number(rawStats.legendaryPlusHatched) || 0),
    },
  };

  // Enforce max base pet slots (5 starting + bought Pet Capacity upgrades)
  const maxBasePets = getMaxBasePetSlots(prof);
  let placedSeen = 0;
  for (const p of prof.pets) {
    if (p.placedInBase) {
      placedSeen++;
      if (placedSeen > maxBasePets) p.placedInBase = false;
    }
  }
  ensureMissionRollover(prof);
  ensureHatchSlots(prof);
  return prof;
}

function sanitizeName(input: string): string {
  return String(input || '')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .slice(0, 18);
}

function loadProfilesFromDisk(): void {
  try {
    if (!fs.existsSync(PROFILES_FILE)) return;
    const raw = fs.readFileSync(PROFILES_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, Record<string, unknown>>;
    for (const [id, prof] of Object.entries(parsed)) {
      if (prof && typeof id === 'string') {
        profiles.set(id, normalizeProfile(prof, id, String(prof.name || 'Runner')));
      }
    }
  } catch (err) {
    console.warn('Could not load profiles.json, starting fresh:', err);
  }
}

let saveTimer: NodeJS.Timeout | null = null;
function scheduleSaveProfiles(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const obj: Record<string, PlayerProfile> = {};
      for (const [id, prof] of profiles.entries()) {
        obj[id] = prof;
      }
      fs.writeFileSync(PROFILES_FILE, JSON.stringify(obj, null, 2), 'utf8');
    } catch (err) {
      console.warn('Failed to persist profiles.json:', err);
    }
  }, 1200);
}

function getOrCreateProfile(playerId: string, name: string): PlayerProfile {
  let prof = profiles.get(playerId);
  if (!prof) {
    prof = createDefaultProfile(playerId, name);
    profiles.set(playerId, prof);
    scheduleSaveProfiles();
  }
  ensureMissionRollover(prof);
  ensureHatchSlots(prof);
  return prof;
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. CONTINUOUS 50-LEVEL ARENA: 50 MASSIVE SLEEPING BOSSES & 7 EGGS PER LEVEL
// ─────────────────────────────────────────────────────────────────────────────

function rollEventAwareEggSize(): EggSize {
  if (activeSpecialEvent?.id === 'golden_egg') {
    const r = Math.random();
    if (r < 0.22) return 'Mega';
    if (r < 0.52) return 'Giant';
    if (r < 0.85) return 'Large';
    return 'Normal';
  }
  return rollRandomEggSize();
}

function ensureLevelSim(lobby: LobbyRoom, levelId: number): LevelSimState {
  const clamped = Math.max(1, Math.min(TOTAL_LEVELS, levelId));
  let sim = lobby.levels.get(clamped);
  if (sim) return sim;

  const bossDef = getBossDef(clamped);
  const home = getLevelBossHome(clamped);
  const nestPts = getLevelEggNests(clamped);

  const nests: WorldNestState[] = nestPts.map((pt) => {
    const eggDef = getEggForLevelRarity(clamped, pt.rarityIndex);
    return {
      id: `nest_l${clamped}_r${pt.rarityIndex}`,
      levelId: clamped,
      rarityIndex: pt.rarityIndex,
      x: pt.x,
      z: pt.z,
      eggId: eggDef.id,
      eggSize: rollEventAwareEggSize(),
      stolenByPlayerId: null,
      respawnAt: 0,
      returnedFlashUntil: 0,
    };
  });

  const boss: WorldBossState = {
    id: bossDef.id,
    levelId: clamped,
    homeX: home.x,
    homeZ: home.z,
    x: home.x,
    z: home.z,
    yaw: 0,
    state: 'sleep',
    stateTimer: 0,
    targetPlayerId: null,
    stolenNestId: null,
    chaseSpeed: bossDef.chaseSpeed,
    detectRange: bossDef.detectRange,
    scale: bossDef.scale,
    hp: getLevelBossMaxHp(clamped),
    maxHp: getLevelBossMaxHp(clamped),
    defeatedUntil: 0,
    customSpeedOverride: null,
    customScaleOverride: null,
  };

  sim = { levelId: clamped, boss, nests };
  lobby.levels.set(clamped, sim);
  return sim;
}

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function clampCapacity(val: unknown): LobbyCapacity {
  const n = Number(val);
  if (n === 3 || n === 4 || n === 5) return n;
  return DEFAULT_LOBBY_CAPACITY;
}

function createInitialFinalBossState(): FinalBossState {
  return {
    encounterId: `animus_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    active: false,
    name: 'ANIMUS WITCH HUNTER',
    hp: 240_000,
    maxHp: 240_000,
    phase: 'dormant',
    phaseLabel: 'Dormant Titan',
    phaseTimer: 0,
    x: FINAL_BOSS_HOME_POS.x,
    z: FINAL_BOSS_HOME_POS.z,
    yaw: 0,
    scale: 48,
    enraged: false,
    defeatedAt: null,
    respawnAt: null,
    participants: {},
    rewardedPlayerIds: [],
    hazards: [],
    minions: [],
    lastDamageAt: 0,
    lastDamageAmount: 0,
    lastAttackerName: null,
  };
}

function createLobbyRoom(
  name: string,
  isPrivate: boolean,
  opts?: {
    maxPlayers?: LobbyCapacity;
    isSystemPublic?: boolean;
    serverNumber?: number | null;
    hostPlayerId?: string | null;
    invitePermission?: InvitePermission;
    idOverride?: string;
  }
): LobbyRoom {
  const id = opts?.idOverride || `lob_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  let code = generateInviteCode();
  while ([...lobbies.values()].some((l) => l.code === code)) {
    code = generateInviteCode();
  }
  const lobby: LobbyRoom = {
    id,
    name: sanitizeName(name) || `Arena ${code}`,
    code,
    isPrivate,
    isSystemPublic: Boolean(opts?.isSystemPublic),
    serverNumber: opts?.serverNumber ?? null,
    maxPlayers: clampCapacity(opts?.maxPlayers),
    hostPlayerId: opts?.hostPlayerId ?? null,
    invitePermission: opts?.invitePermission === 'anyone' ? 'anyone' : 'host_only',
    inviteToken: crypto.randomBytes(12).toString('hex'),
    createdAt: Date.now(),
    lastEmptyAt: Date.now(),
    levelsInitialized: false,
    players: new Map(),
    levels: new Map(),
    trades: new Map(),
    finalBoss: createInitialFinalBossState(),
    eggResetWave: {
      active: false,
      phaseEndsAt: Date.now() + EGG_RESET_WAVE_INTERVAL_MS,
      nextWaveAt: Date.now() + EGG_RESET_WAVE_INTERVAL_MS,
      durationMs: EGG_RESET_WAVE_DURATION_MS,
      intervalMs: EGG_RESET_WAVE_INTERVAL_MS,
      lastTriggeredBy: null,
      luckyWave: false,
    },
  };
  lobbies.set(id, lobby);
  return lobby;
}

function ensureLobbyLevelsInitialized(lobby: LobbyRoom): void {
  if (lobby.levelsInitialized) return;
  for (let lv = 1; lv <= TOTAL_LEVELS; lv++) ensureLevelSim(lobby, lv);
  lobby.levelsInitialized = true;
}

function getNextPublicServerNumber(): number {
  const used = new Set<number>();
  for (const l of lobbies.values()) {
    if (l.isSystemPublic && typeof l.serverNumber === 'number') {
      used.add(l.serverNumber);
    }
  }
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

function ensureInitialPublicServers(): void {
  for (let i = 1; i <= INITIAL_PUBLIC_SERVER_COUNT; i++) {
    const id = `pub_server_${i}`;
    if (!lobbies.has(id)) {
      createLobbyRoom(`Public Server ${i}`, false, {
        idOverride: id,
        isSystemPublic: true,
        serverNumber: i,
        maxPlayers: DEFAULT_LOBBY_CAPACITY,
      });
    }
  }
}

function findOrProvisionPublicServer(): LobbyRoom {
  ensureInitialPublicServers();
  const publicServers = [...lobbies.values()]
    .filter((l) => !l.isPrivate)
    .sort((a, b) => {
      // Prefer partially-filled public servers first so players meet others, then lowest serverNumber
      const ca = countOrdinaryPlayers(a);
      const cb = countOrdinaryPlayers(b);
      const aPartial = ca > 0 && ca < a.maxPlayers ? 1 : 0;
      const bPartial = cb > 0 && cb < b.maxPlayers ? 1 : 0;
      if (aPartial !== bPartial) return bPartial - aPartial;
      if (aPartial === 1 && cb !== ca) return cb - ca;
      return (a.serverNumber ?? 99999) - (b.serverNumber ?? 99999);
    });

  const open = publicServers.find((l) => countOrdinaryPlayers(l) < l.maxPlayers);
  if (open) return open;

  // ALL existing public servers are full — automatically provision Public Server 26, 27, ... with NO cap!
  const nextNum = getNextPublicServerNumber();
  const created = createLobbyRoom(`Public Server ${nextNum}`, false, {
    idOverride: `pub_server_${nextNum}`,
    isSystemPublic: true,
    serverNumber: nextNum,
    maxPlayers: DEFAULT_LOBBY_CAPACITY,
  });
  console.log(`[Matchmaking] All public servers full — auto-provisioned Public Server ${nextNum} (${created.id})`);
  broadcastPublicLobbyList();
  return created;
}

// ── CENTRAL MAIN LOBBY (50–60+ SIMULTANEOUS PLAYERS, NO EGGS OR BOSSES) ──
function leaveMainLobby(sess: ClientSession): void {
  if (!sess.inMainLobby) return;
  sess.inMainLobby = false;
  if (sess.playerId) {
    mainLobbyPlayers.delete(sess.playerId);
  }
}

function buildMainLobbySnapshot(viewerIsAdmin: boolean, viewerPlayerId?: string): MainLobbySnapshot {
  const players: MainLobbyPlayerState[] = [];
  for (const p of mainLobbyPlayers.values()) {
    const hidden = isPlayerInvisibleAdmin(p.playerId);
    if (hidden && !viewerIsAdmin && p.playerId !== viewerPlayerId) continue;
    players.push(hidden ? { ...p, isInvisibleAdmin: true } : { ...p, isInvisibleAdmin: false });
  }
  let publicServerCount = 0;
  let totalArenaPlayers = 0;
  for (const l of lobbies.values()) {
    if (!l.isPrivate) publicServerCount++;
    totalArenaPlayers += countOrdinaryPlayers(l);
  }
  return {
    serverTime: Date.now(),
    onlineCount: players.filter((p) => !p.isInvisibleAdmin).length,
    capacity: MAIN_LOBBY_CAPACITY,
    players,
    publicServerCount,
    totalArenaPlayers,
  };
}

function enterMainLobby(sess: ClientSession): void {
  if (!sess.playerId) return;
  leaveCurrentLobby(sess);
  const prof = getOrCreateProfile(sess.playerId, 'Runner');
  const angle = Math.random() * Math.PI * 2;
  const ring = 2 + Math.random() * 5;
  const state: MainLobbyPlayerState = {
    playerId: prof.playerId,
    name: prof.name,
    x: Math.round((MAIN_LOBBY_SPAWN.x + Math.cos(angle) * ring) * 100) / 100,
    y: 0,
    z: Math.round((MAIN_LOBBY_SPAWN.z + Math.sin(angle) * ring) * 100) / 100,
    yaw: Math.PI,
    anim: 'idle',
    customization: { ...prof.customization },
    equippedTrailId: prof.equippedTrailId,
    rebirths: prof.rebirths,
    money: prof.money,
    bossesDefeated: prof.stats.bossesDefeated ?? 0,
    isInvisibleAdmin: sess.isSuperAdmin && sess.god.invisible,
  };
  sess.inMainLobby = true;
  mainLobbyPlayers.set(prof.playerId, state);
  sendMsg(sess.ws, {
    type: 'main_lobby_joined',
    snapshot: buildMainLobbySnapshot(sess.isSuperAdmin, sess.playerId),
    lobbies: listPublicLobbies(sess.isSuperAdmin),
    globalLeaderboard: getGlobalLeaderboard(),
  });
}

function broadcastMainLobbyTick(): void {
  if (mainLobbyPlayers.size === 0) return;
  const ordinarySnap = buildMainLobbySnapshot(false);
  const ordinaryPayload = JSON.stringify({ type: 'main_lobby_tick', snapshot: ordinarySnap } satisfies ServerMessage);
  for (const [ws, sess] of sessions.entries()) {
    if (!sess.inMainLobby || ws.readyState !== WebSocket.OPEN) continue;
    if (sess.isSuperAdmin) {
      sendMsg(ws, { type: 'main_lobby_tick', snapshot: buildMainLobbySnapshot(true, sess.playerId) });
    } else {
      ws.send(ordinaryPayload);
    }
  }
}

// ── SERVER-VERIFIED PER-LOBBY & GLOBAL LEADERBOARDS ──
function getHighestRarityForProfile(prof: PlayerProfile): Rarity {
  let maxIdx = 0;
  for (const p of prof.pets) {
    const def = PET_MAP[p.petId];
    if (def && def.rarityIndex > maxIdx) maxIdx = def.rarityIndex;
  }
  return RARITY_ORDER[maxIdx] ?? 'Common';
}

function buildLobbyLeaderboard(lobby: LobbyRoom, viewerIsAdmin: boolean): LobbyLeaderboardEntry[] {
  const entries: LobbyLeaderboardEntry[] = [];
  for (const lp of lobby.players.values()) {
    if (!viewerIsAdmin && isPlayerInvisibleAdmin(lp.playerId)) continue;
    const prof = profiles.get(lp.playerId);
    if (!prof) continue;
    entries.push({
      playerId: prof.playerId,
      name: prof.name,
      outfitId: prof.customization.outfitId,
      skinTone: prof.customization.skinTone,
      hatId: prof.customization.hatId,
      currentLevel: Math.max(lp.currentLevel, prof.stats.maxLevelReached),
      totalEarned: Math.floor(prof.totalEarned),
      money: Math.floor(prof.money),
      eggsStolen: prof.quests.eggsStolen,
      petsCollected: prof.pets.length,
      highestPetRarity: getHighestRarityForProfile(prof),
      incomePerSec: getPlayerIncomePerSecond(prof, activeSpecialEvent?.id ?? null),
      bossesEscaped: prof.stats.bossesEscaped,
      bossesDefeated: prof.stats.bossesDefeated ?? 0,
      rebirths: prof.rebirths,
      rank: 1,
    });
  }
  entries.sort((a, b) => b.totalEarned - a.totalEarned || b.money - a.money);
  entries.forEach((e, i) => {
    e.rank = i + 1;
  });
  return entries;
}

function getGlobalLeaderboard(forceRefresh = false): GlobalLeaderboardData {
  const now = Date.now();
  if (!forceRefresh && cachedGlobalLeaderboard && now - cachedGlobalLeaderboardAt < 3000) {
    return cachedGlobalLeaderboard;
  }
  const baseRows: Omit<GlobalLeaderboardEntry, 'rank'>[] = [];
  for (const prof of profiles.values()) {
    baseRows.push({
      playerId: prof.playerId,
      name: prof.name,
      outfitId: prof.customization.outfitId,
      skinTone: prof.customization.skinTone,
      totalEarned: Math.floor(prof.totalEarned),
      money: Math.floor(prof.money),
      highestLevel: Math.max(1, prof.stats.maxLevelReached || (prof.completedLevel50 ? 50 : 1)),
      petsCollected: prof.pets.length,
      discoveredPets: prof.discoveredPetIds.length,
      bossesDefeated: prof.stats.bossesDefeated ?? 0,
      bossesEscaped: prof.stats.bossesEscaped,
      rebirths: prof.rebirths,
    });
  }
  const top50 = (cmp: (a: Omit<GlobalLeaderboardEntry, 'rank'>, b: Omit<GlobalLeaderboardEntry, 'rank'>) => number) =>
    [...baseRows]
      .sort(cmp)
      .slice(0, 50)
      .map((row, idx) => ({ ...row, rank: idx + 1 }));

  cachedGlobalLeaderboard = {
    updatedAt: now,
    richest: top50((a, b) => b.totalEarned - a.totalEarned || b.money - a.money),
    highestLevel: top50((a, b) => b.highestLevel - a.highestLevel || b.rebirths - a.rebirths || b.totalEarned - a.totalEarned),
    petCollectors: top50((a, b) => b.discoveredPets - a.discoveredPets || b.petsCollected - a.petsCollected),
    bossHunters: top50((a, b) => b.bossesDefeated - a.bossesDefeated || b.bossesEscaped - a.bossesEscaped),
  };
  cachedGlobalLeaderboardAt = now;
  return cachedGlobalLeaderboard;
}

// SERVER-ENFORCED INVISIBILITY:
// Ordinary players NEVER see invisible admins in playerCount, players list, or snapshots!
function getVisiblePlayers(lobby: LobbyRoom, viewerIsAdmin: boolean, viewerPlayerId?: string): LobbyPlayerState[] {
  const out: LobbyPlayerState[] = [];
  for (const p of lobby.players.values()) {
    const hidden = isPlayerInvisibleAdmin(p.playerId);
    if (hidden && !viewerIsAdmin && p.playerId !== viewerPlayerId) continue;
    out.push(hidden ? { ...p, isInvisibleAdmin: true } : { ...p, isInvisibleAdmin: false });
  }
  return out;
}

function countOrdinaryPlayers(lobby: LobbyRoom): number {
  let c = 0;
  for (const pid of lobby.players.keys()) {
    if (!isPlayerInvisibleAdmin(pid)) c++;
  }
  return c;
}

function getLobbySummary(lobby: LobbyRoom, viewerIsAdmin = false, viewerPlayerId?: string): LobbySummary {
  const visible = getVisiblePlayers(lobby, viewerIsAdmin, viewerPlayerId);
  const canSeeInviteToken =
    viewerIsAdmin ||
    (viewerPlayerId &&
      (lobby.hostPlayerId === viewerPlayerId ||
        (lobby.invitePermission === 'anyone' && lobby.players.has(viewerPlayerId))));
  return {
    id: lobby.id,
    name: lobby.name,
    code: lobby.code,
    isPrivate: lobby.isPrivate,
    isSystemPublic: lobby.isSystemPublic,
    serverNumber: lobby.serverNumber,
    hostPlayerId: lobby.hostPlayerId,
    invitePermission: lobby.invitePermission,
    inviteToken: canSeeInviteToken ? lobby.inviteToken : undefined,
    playerCount: Math.min(lobby.maxPlayers, visible.filter((p) => !p.isInvisibleAdmin).length),
    maxPlayers: lobby.maxPlayers,
    bossFightActive: lobby.finalBoss.active && lobby.finalBoss.phase !== 'defeated',
    players: visible.map((p) => ({
      playerId: p.playerId,
      name: p.name,
      currentLevel: p.currentLevel,
      unlockedLevel: p.unlockedLevel,
      rebirths: p.rebirths,
      isHost: lobby.hostPlayerId === p.playerId,
    })),
  };
}

function listPublicLobbies(viewerIsAdmin = false): LobbySummary[] {
  ensureInitialPublicServers();
  return [...lobbies.values()]
    .filter((l) => !l.isPrivate || viewerIsAdmin)
    .sort((a, b) => {
      if (a.isPrivate !== b.isPrivate) return a.isPrivate ? 1 : -1;
      if (a.serverNumber !== null && b.serverNumber !== null) return a.serverNumber - b.serverNumber;
      return countOrdinaryPlayers(b) - countOrdinaryPlayers(a) || a.createdAt - b.createdAt;
    })
    .map((l) => getLobbySummary(l, viewerIsAdmin));
}

function sendMsg(ws: ClientTransport | undefined, msg: ServerMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(msg));
}

function broadcastToLobby(lobby: LobbyRoom, msg: ServerMessage, opts?: { skipIfInvisibleActorId?: string }): void {
  if (opts?.skipIfInvisibleActorId && isPlayerInvisibleAdmin(opts.skipIfInvisibleActorId)) {
    const actorWs = playerSockets.get(opts.skipIfInvisibleActorId);
    sendMsg(actorWs, msg);
    return;
  }
  const payload = JSON.stringify(msg);
  for (const pid of lobby.players.keys()) {
    const ws = playerSockets.get(pid);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function broadcastToAllPlayers(msg: ServerMessage): void {
  const payload = JSON.stringify(msg);
  for (const ws of sessions.keys()) {
    if (ws.readyState === WebSocket.OPEN) ws.send(payload);
  }
}

function broadcastPublicLobbyList(): void {
  for (const [ws, sess] of sessions.entries()) {
    if (!sess.lobbyId && ws.readyState === WebSocket.OPEN) {
      sendMsg(ws, { type: 'lobbies_list', lobbies: listPublicLobbies(sess.isSuperAdmin) });
    }
  }
}

function syncPlayerStateFromProfile(lp: LobbyPlayerState, prof: PlayerProfile): void {
  lp.name = prof.name;
  lp.unlockedLevel = prof.unlockedLevel;
  lp.completedLevel50 = prof.completedLevel50;
  lp.customization = { ...prof.customization };
  lp.equippedTrailId = prof.equippedTrailId;
  lp.equippedWeaponId = prof.equippedWeaponId;
  lp.baseLevel = 1 + prof.upgrades.baseExpansion;
  lp.rebirths = prof.rebirths;
  lp.incomePerSec = getPlayerIncomePerSecond(prof, activeSpecialEvent?.id ?? null);
  lp.hatchSlots = prof.hatchSlots.map((s) => ({ ...s }));
  lp.basePets = prof.pets.filter((p) => p.placedInBase).slice(0, getMaxBasePetSlots(prof));
  lp.followerPets = [];
  lp.vaultMoney = prof.vaultMoney;
}

function buildLobbySnapshot(lobby: LobbyRoom, viewerIsAdmin: boolean, viewerPlayerId?: string): LobbySnapshot {
  const activeNestLevelIds = new Set<number>();
  for (const p of lobby.players.values()) {
    const center = Math.max(1, Math.min(TOTAL_LEVELS, p.currentLevel || 1));
    for (let lv = Math.max(1, center - 5); lv <= Math.min(TOTAL_LEVELS, center + 12); lv++) {
      activeNestLevelIds.add(lv);
      ensureLevelSim(lobby, lv);
    }
    for (const c of p.carriedEggs) {
      activeNestLevelIds.add(c.levelId);
      ensureLevelSim(lobby, c.levelId);
    }
  }
  for (const [lvId, sim] of lobby.levels.entries()) {
    if (sim.boss.state !== 'sleep') activeNestLevelIds.add(lvId);
  }
  if (activeNestLevelIds.size === 0) {
    for (let lv = 1; lv <= 14; lv++) {
      activeNestLevelIds.add(lv);
      ensureLevelSim(lobby, lv);
    }
  }

  const nests: WorldNestState[] = [];
  const bosses: WorldBossState[] = [];
  const giantMult = activeSpecialEvent?.id === 'giant_boss' ? 1.25 : 1.0;

  // Always include all 50 levels' bosses so levels 1..50 NEVER show an empty throne
  for (let lvId = 1; lvId <= TOTAL_LEVELS; lvId++) {
    const sim = ensureLevelSim(lobby, lvId);
    if (activeNestLevelIds.has(lvId)) {
      nests.push(...sim.nests);
    }
    const b = sim.boss;
    const baseScale = b.customScaleOverride ?? b.scale;
    bosses.push({
      ...b,
      scale: Number((baseScale * giantMult).toFixed(2)),
    });
  }

  const visibleTrades = [...lobby.trades.values()].filter(
    (t) =>
      t.status !== 'completed' &&
      t.status !== 'cancelled' &&
      (viewerIsAdmin || t.fromPlayerId === viewerPlayerId || t.toPlayerId === viewerPlayerId)
  );

  return {
    lobby: getLobbySummary(lobby, viewerIsAdmin, viewerPlayerId),
    serverTime: Date.now(),
    players: getVisiblePlayers(lobby, viewerIsAdmin, viewerPlayerId),
    nests,
    bosses,
    activeEvent: activeSpecialEvent,
    trades: visibleTrades,
    leaderboard: buildLobbyLeaderboard(lobby, viewerIsAdmin),
    finalBoss: {
      ...lobby.finalBoss,
      hazards: lobby.finalBoss.hazards.map((h) => ({ ...h })),
      minions: lobby.finalBoss.minions.map((m) => ({ ...m })),
    },
    eggResetWave: { ...lobby.eggResetWave },
  };
}

function pushLobbyTick(lobby: LobbyRoom): void {
  // Build one ordinary snapshot shared by non-admins, and tailored snapshots for host/admins/traders
  const ordinarySnap = buildLobbySnapshot(lobby, false);
  const ordinaryPayload = JSON.stringify({ type: 'state_tick', snapshot: ordinarySnap } satisfies ServerMessage);

  for (const pid of lobby.players.keys()) {
    const ws = playerSockets.get(pid);
    if (!ws || ws.readyState !== WebSocket.OPEN) continue;
    const sess = sessions.get(ws);
    const hasPersonalTrade = [...lobby.trades.values()].some(
      (t) =>
        t.status !== 'completed' &&
        t.status !== 'cancelled' &&
        (t.fromPlayerId === pid || t.toPlayerId === pid)
    );
    const needsCustomSummary =
      Boolean(sess?.isSuperAdmin) ||
      hasPersonalTrade ||
      lobby.hostPlayerId === pid ||
      (lobby.isPrivate && lobby.invitePermission === 'anyone');
    if (needsCustomSummary) {
      sendMsg(ws, {
        type: 'state_tick',
        snapshot: buildLobbySnapshot(lobby, Boolean(sess?.isSuperAdmin), pid),
      });
    } else {
      ws.send(ordinaryPayload);
    }
  }
}

function returnPlayerEggsToNests(lobby: LobbyRoom, player: LobbyPlayerState, filterLevelId?: number): number {
  const now = Date.now();
  const kept = [];
  let returnedCount = 0;

  for (const carried of player.carriedEggs) {
    if (filterLevelId !== undefined && carried.levelId !== filterLevelId) {
      kept.push(carried);
      continue;
    }
    const sim = lobby.levels.get(carried.levelId);
    const nest = sim?.nests.find((n) => n.id === carried.stolenFromNestId);
    if (nest) {
      nest.eggId = carried.eggId;
      nest.eggSize = carried.eggSize;
      nest.stolenByPlayerId = null;
      nest.respawnAt = 0;
      nest.returnedFlashUntil = now + 2600;
      returnedCount++;
    }
  }
  player.carriedEggs = kept;
  return returnedCount;
}

function cancelTradesForPlayer(lobby: LobbyRoom, playerId: string): void {
  for (const [tid, tr] of lobby.trades.entries()) {
    if (tr.fromPlayerId === playerId || tr.toPlayerId === playerId) {
      tr.status = 'cancelled';
      lobby.trades.delete(tid);
    }
  }
}

function leaveCurrentLobby(sess: ClientSession): void {
  if (!sess.lobbyId) return;
  const lobby = lobbies.get(sess.lobbyId);
  sess.lobbyId = null;
  if (!lobby) return;

  const lp = lobby.players.get(sess.playerId);
  const wasInvisible = sess.isSuperAdmin && sess.god.invisible;

  if (lp) {
    cancelTradesForPlayer(lobby, sess.playerId);
    returnPlayerEggsToNests(lobby, lp);
    for (const sim of lobby.levels.values()) {
      if (sim.boss.targetPlayerId === sess.playerId) {
        sim.boss.targetPlayerId = null;
        sim.boss.stolenNestId = null;
        sim.boss.state = 'return';
        sim.boss.stateTimer = 0;
      }
    }
    lobby.players.delete(sess.playerId);
    if (!wasInvisible) {
      broadcastToLobby(lobby, {
        type: 'event',
        kind: 'info',
        message: `${lp.name} left the arena.`,
      });
    }
  }

  // Auto-transfer private lobby host if host left and players remain
  if (lobby.hostPlayerId === sess.playerId && lobby.players.size > 0) {
    const nextHost = [...lobby.players.values()].find((p) => !isPlayerInvisibleAdmin(p.playerId));
    lobby.hostPlayerId = nextHost?.playerId ?? null;
    if (nextHost) {
      broadcastToLobby(lobby, {
        type: 'event',
        kind: 'info',
        message: `${nextHost.name} is now the lobby host.`,
      });
    }
  }

  if (lobby.players.size === 0) {
    lobby.lastEmptyAt = Date.now();
    // Preserve base 25 public servers cleanly; dynamically provisioned/private lobbies are reaped after idle grace
    if (!lobby.isSystemPublic && lobby.isPrivate) {
      lobbies.delete(lobby.id);
    }
  }
  broadcastPublicLobbyList();
}

function joinLobbyRoom(
  sess: ClientSession,
  lobby: LobbyRoom,
  opts?: { inviteToken?: string; code?: string; bypassPrivateCheck?: boolean }
): void {
  if (sess.lobbyId === lobby.id) return;

  const activeBan = getActiveBan(sess.playerId);
  if (activeBan && !sess.isSuperAdmin) {
    const minsLeft = Math.max(1, Math.ceil((activeBan.until - Date.now()) / 60_000));
    sendMsg(sess.ws, {
      type: 'error',
      code: 'BANNED',
      message: `Temporarily banned (${minsLeft}m left): ${activeBan.reason}`,
    });
    return;
  }

  // Server-enforced invitation verification for private lobbies (NEVER client-side!)
  if (lobby.isPrivate && !sess.isSuperAdmin && !opts?.bypassPrivateCheck && lobby.hostPlayerId !== sess.playerId) {
    const tokenOk = Boolean(opts?.inviteToken && opts.inviteToken === lobby.inviteToken);
    const codeOk = Boolean(opts?.code && opts.code.trim().toUpperCase() === lobby.code);
    if (!tokenOk && !codeOk) {
      sendMsg(sess.ws, {
        type: 'error',
        code: 'INVITE_REQUIRED',
        message: 'A valid server invitation link or lobby code is required to enter this private lobby.',
      });
      return;
    }
  }

  const isHiddenAdmin = sess.isSuperAdmin && sess.god.invisible;
  // STRICT SERVER-ENFORCED CAPACITY (3, 4, or 5) — never silently redirect full private lobbies!
  if (!isHiddenAdmin && countOrdinaryPlayers(lobby) >= lobby.maxPlayers) {
    sendMsg(sess.ws, {
      type: 'error',
      code: 'LOBBY_FULL',
      message: lobby.isPrivate
        ? 'THIS LOBBY IS FULL'
        : `Lobby "${lobby.name}" is full (${lobby.maxPlayers}/${lobby.maxPlayers} players).`,
    });
    return;
  }

  leaveMainLobby(sess);
  leaveCurrentLobby(sess);
  ensureLobbyLevelsInitialized(lobby);
  lobby.lastEmptyAt = null;

  const usedBases = new Set(
    [...lobby.players.values()].filter((p) => !isPlayerInvisibleAdmin(p.playerId)).map((p) => p.baseIndex)
  );
  let baseIndex = 0;
  for (let i = 0; i < BASE_ANCHORS.length; i++) {
    if (!usedBases.has(i)) {
      baseIndex = i;
      break;
    }
  }

  const prof = getOrCreateProfile(sess.playerId, 'Runner');
  const anchor = BASE_ANCHORS[baseIndex] ?? BASE_ANCHORS[0];

  const lp: LobbyPlayerState = {
    playerId: prof.playerId,
    name: prof.name,
    baseIndex,
    currentLevel: 0,
    unlockedLevel: prof.unlockedLevel,
    completedLevel50: prof.completedLevel50,
    x: anchor.x,
    y: 0,
    z: anchor.z - 2.0,
    yaw: Math.PI,
    anim: 'idle',
    carriedEggs: [],
    customization: { ...prof.customization },
    equippedTrailId: prof.equippedTrailId,
    onTreadmillTier: null,
    baseLevel: 1 + prof.upgrades.baseExpansion,
    rebirths: prof.rebirths,
    incomePerSec: getPlayerIncomePerSecond(prof, activeSpecialEvent?.id ?? null),
    gateShieldUntil: 0,
    knockdownUntil: 0,
    hatchSlots: prof.hatchSlots.map((s) => ({ ...s })),
    basePets: prof.pets.filter((p) => p.placedInBase).slice(0, getMaxBasePetSlots(prof)),
    followerPets: [],
    vaultMoney: prof.vaultMoney,
    hp: 100,
    maxHp: 100,
    isInvisibleAdmin: isHiddenAdmin,
  };

  lobby.players.set(prof.playerId, lp);
  sess.lobbyId = lobby.id;

  sendMsg(sess.ws, {
    type: 'lobby_joined',
    snapshot: buildLobbySnapshot(lobby, sess.isSuperAdmin, sess.playerId),
    profile: prof,
  });

  if (!isHiddenAdmin) {
    broadcastToLobby(lobby, {
      type: 'event',
      kind: 'info',
      message: `${prof.name} entered the 50-Level Arena (Base #${baseIndex + 1}).`,
    });
  }
  broadcastPublicLobbyList();
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. SPECIAL ROTATING WORLD EVENTS + ATOMIC TRADING EXECUTION
// ─────────────────────────────────────────────────────────────────────────────

function triggerSpecialEvent(eventId: SpecialEventId, forcedByAdmin = false, customDurationSec?: number): ActiveSpecialEvent {
  const def = SPECIAL_EVENT_MAP[eventId] ?? SPECIAL_EVENTS[0];
  const now = Date.now();
  const durMs = Math.max(20, Math.min(3600, customDurationSec ?? def.durationSec)) * 1000;
  activeSpecialEvent = {
    id: def.id,
    name: def.name,
    description: def.description,
    accentColor: def.accentColor,
    startedAt: now,
    endsAt: now + durMs,
    forcedByAdmin,
  };
  nextAutoEventAt = now + durMs + 65_000;

  broadcastToAllPlayers({
    type: 'event',
    kind: 'special_event',
    message: `WORLD EVENT: ${def.name} — ${def.description}`,
    payload: { eventId: def.id },
  });
  return activeSpecialEvent;
}

function executeAtomicTrade(lobby: LobbyRoom, trade: TradeSession): void {
  const pA = lobby.players.get(trade.fromPlayerId);
  const pB = lobby.players.get(trade.toPlayerId);
  const profA = pA ? profiles.get(pA.playerId) : null;
  const profB = pB ? profiles.get(pB.playerId) : null;

  if (!pA || !pB || !profA || !profB) {
    trade.status = 'cancelled';
    lobby.trades.delete(trade.id);
    return;
  }

  const offerA = trade.offers[profA.playerId];
  const offerB = trade.offers[profB.playerId];
  if (!offerA || !offerB || !offerA.accepted || !offerB.accepted) {
    trade.status = 'cancelled';
    lobby.trades.delete(trade.id);
    return;
  }

  // Deduplicate offered UIDs & slot indices strictly (anti-duplication guard)
  const petUidsA = [...new Set(offerA.petUids)];
  const petUidsB = [...new Set(offerB.petUids)];
  const slotsA = [...new Set(offerA.hatchSlotIndices)];
  const slotsB = [...new Set(offerB.hatchSlotIndices)];

  const petsFromA = petUidsA.map((uid) => profA.pets.find((p) => p.uid === uid)).filter(Boolean) as OwnedPet[];
  const petsFromB = petUidsB.map((uid) => profB.pets.find((p) => p.uid === uid)).filter(Boolean) as OwnedPet[];

  if (petsFromA.length !== petUidsA.length || petsFromB.length !== petUidsB.length) {
    trade.status = 'cancelled';
    lobby.trades.delete(trade.id);
    broadcastToLobby(lobby, { type: 'event', kind: 'error', message: 'Trade cancelled: pet ownership changed.' });
    return;
  }

  const eggsFromA = slotsA
    .map((idx) => profA.hatchSlots[idx])
    .filter((s) => s && s.eggId);
  const eggsFromB = slotsB
    .map((idx) => profB.hatchSlots[idx])
    .filter((s) => s && s.eggId);

  if (eggsFromA.length !== slotsA.length || eggsFromB.length !== slotsB.length) {
    trade.status = 'cancelled';
    lobby.trades.delete(trade.id);
    broadcastToLobby(lobby, { type: 'event', kind: 'error', message: 'Trade cancelled: egg slot changed.' });
    return;
  }

  // Check free hatch slots for receiving eggs
  const freeSlotsA = profA.hatchSlots.filter((s) => !s.eggId || slotsA.includes(s.slotIndex)).length;
  const freeSlotsB = profB.hatchSlots.filter((s) => !s.eggId || slotsB.includes(s.slotIndex)).length;
  if (eggsFromB.length > freeSlotsA || eggsFromA.length > freeSlotsB) {
    trade.status = 'cancelled';
    lobby.trades.delete(trade.id);
    broadcastToLobby(lobby, {
      type: 'event',
      kind: 'error',
      message: 'Trade cancelled: not enough free egg slots for incoming eggs.',
    });
    return;
  }

  // ATOMIC PET SWAP (fresh UIDs + reset placed/follow flags so base limit is never bypassed!)
  const setA = new Set(petUidsA);
  const setB = new Set(petUidsB);
  profA.pets = profA.pets.filter((p) => !setA.has(p.uid));
  profB.pets = profB.pets.filter((p) => !setB.has(p.uid));

  for (const p of petsFromB) {
    const moved: OwnedPet = {
      ...p,
      uid: `pet_tr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      placedInBase: false,
      equippedFollower: false,
    };
    profA.pets.push(moved);
    recordDiscoveredPet(profA, moved.petId);
  }
  for (const p of petsFromA) {
    const moved: OwnedPet = {
      ...p,
      uid: `pet_tr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      placedInBase: false,
      equippedFollower: false,
    };
    profB.pets.push(moved);
    recordDiscoveredPet(profB, moved.petId);
  }

  // ATOMIC EGG SWAP
  const savedEggsA = eggsFromA.map((s) => ({
    eggId: s.eggId!,
    eggSize: s.eggSize || 'Normal',
    startedAt: s.startedAt,
    hatchAt: s.hatchAt,
    totalDurationSec: s.totalDurationSec,
    ready: s.ready,
  }));
  const savedEggsB = eggsFromB.map((s) => ({
    eggId: s.eggId!,
    eggSize: s.eggSize || 'Normal',
    startedAt: s.startedAt,
    hatchAt: s.hatchAt,
    totalDurationSec: s.totalDurationSec,
    ready: s.ready,
  }));

  for (const s of eggsFromA) {
    Object.assign(s, createEmptyHatchSlot(s.slotIndex));
  }
  for (const s of eggsFromB) {
    Object.assign(s, createEmptyHatchSlot(s.slotIndex));
  }

  for (const e of savedEggsB) {
    const dst = profA.hatchSlots.find((s) => !s.eggId);
    if (dst) Object.assign(dst, e, { plantedX: null, plantedZ: null });
  }
  for (const e of savedEggsA) {
    const dst = profB.hatchSlots.find((s) => !s.eggId);
    if (dst) Object.assign(dst, e, { plantedX: null, plantedZ: null });
  }

  profA.stats.tradesDone += 1;
  profB.stats.tradesDone += 1;
  syncPlayerStateFromProfile(pA, profA);
  syncPlayerStateFromProfile(pB, profB);
  scheduleSaveProfiles();

  trade.status = 'completed';
  lobby.trades.delete(trade.id);

  sendMsg(playerSockets.get(profA.playerId), { type: 'profile_sync', profile: profA });
  sendMsg(playerSockets.get(profB.playerId), { type: 'profile_sync', profile: profB });

  const msgText = `Trade completed between ${profA.name} and ${profB.name}!`;
  sendMsg(playerSockets.get(profA.playerId), { type: 'event', kind: 'trade', message: msgText });
  sendMsg(playerSockets.get(profB.playerId), { type: 'event', kind: 'trade', message: msgText });
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. AUTHORITATIVE 20HZ SIMULATION: MASSIVE BOSS CHASE AI + EVENTS + TRADES
// ─────────────────────────────────────────────────────────────────────────────

function steerAroundObstacles(
  x: number,
  z: number,
  dx: number,
  dz: number,
  levelId: number,
  bossRadius: number
): { vx: number; vz: number } {
  // Smooth lateral-only nudge around tall blocks — NEVER pushes backwards along Z so bosses NEVER get stuck!
  let vx = dx;
  const vz = dz;
  const checkStart = Math.max(1, levelId - 1);
  const checkEnd = Math.min(TOTAL_LEVELS, levelId + 1);
  const effectiveRadius = Math.min(1.6, bossRadius * 0.5);

  for (let lv = checkStart; lv <= checkEnd; lv++) {
    const obsList = getLevelObstacles(lv);
    for (const ob of obsList) {
      if (ob.h < 3.0) continue; // Massive bosses effortlessly stride over low hedges/blocks
      const padX = ob.w / 2 + effectiveRadius + 0.4;
      const padZ = ob.d / 2 + effectiveRadius + 0.4;
      const relX = x - ob.x;
      const relZ = z - ob.z;
      if (Math.abs(relX) < padX && Math.abs(relZ) < padZ) {
        // Choose whichever lateral side leads closer to corridor center / unobstructed lane
        const pushX = relX === 0 ? (ob.x >= 0 ? -1 : 1) : relX > 0 ? 1 : -1;
        vx += pushX * 0.85;
      }
    }
  }
  const len = Math.hypot(vx, vz) || 1;
  return { vx: vx / len, vz: vz / len };
}

function resolveBossHardCollision(boss: WorldBossState): void {
  // Keep bosses cleanly inside the enclosing corridor walls without ever wedging them on corridor blocks!
  const wallMargin = Math.min(3.0, 1.2 + Math.sqrt(boss.scale) * 0.28);
  boss.x = Math.max(-ARENA_HALF_WIDTH + wallMargin, Math.min(ARENA_HALF_WIDTH - wallMargin, boss.x));
  boss.z = Math.max(ARENA_NORTH_WALL_Z + 2.5, Math.min(SAFE_ZONE_Z - 1.5, boss.z));
}

// ── FINAL BOSS: ANIMUS WITCH HUNTER (SERVER-AUTHORITATIVE 9-PHASE ENCOUNTER) ──

function isPetLockedInTrade(lobby: LobbyRoom, playerId: string, petUid: string): boolean {
  for (const tr of lobby.trades.values()) {
    if (tr.status === 'completed' || tr.status === 'cancelled') continue;
    const offer = tr.offers[playerId];
    if (offer && offer.petUids.includes(petUid)) return true;
  }
  return false;
}

function isSlotLockedInTrade(lobby: LobbyRoom, playerId: string, slotIndex: number): boolean {
  for (const tr of lobby.trades.values()) {
    if (tr.status === 'completed' || tr.status === 'cancelled') continue;
    const offer = tr.offers[playerId];
    if (offer && offer.hatchSlotIndices.includes(slotIndex)) return true;
  }
  return false;
}

function rollLuckyEggSize(): EggSize {
  const r = Math.random();
  if (r < 0.22) return 'Mega';
  if (r < 0.56) return 'Giant';
  if (r < 0.88) return 'Large';
  return 'Normal';
}

function respawnLevelNests(sim: LevelSimState, now: number, luckyBoost: boolean): number {
  let count = 0;
  for (const nest of sim.nests) {
    const eggDef = getEggForLevelRarity(nest.levelId, nest.rarityIndex);
    nest.eggId = eggDef.id;
    nest.eggSize = luckyBoost ? rollLuckyEggSize() : rollEventAwareEggSize();
    nest.stolenByPlayerId = null;
    nest.respawnAt = 0;
    nest.returnedFlashUntil = now + 2400;
    count++;
  }
  return count;
}

function teleportPlayerToBaseWithoutEggs(lobby: LobbyRoom, lp: LobbyPlayerState, reason: string): void {
  // Strip ALL carried eggs cleanly without returning or crediting them (prevents barrier egg smuggling!)
  for (const c of lp.carriedEggs) {
    const sim = lobby.levels.get(c.levelId);
    const nest = sim?.nests.find((n) => n.id === c.stolenFromNestId);
    if (nest && nest.stolenByPlayerId === lp.playerId) {
      nest.stolenByPlayerId = null;
    }
  }
  lp.carriedEggs = [];
  lp.knockdownUntil = 0;
  lp.anim = 'idle';
  lp.maxHp = lp.maxHp ?? 100;
  lp.hp = lp.maxHp;

  const anchor = BASE_ANCHORS[lp.baseIndex] ?? BASE_ANCHORS[0];
  lp.x = anchor.x;
  lp.y = 0;
  lp.z = anchor.z - 2.0;
  lp.yaw = Math.PI;
  lp.currentLevel = 0;

  sendMsg(playerSockets.get(lp.playerId), {
    type: 'player_respawn',
    x: lp.x,
    y: 0,
    z: lp.z,
    reason,
    killer: 'Opaque Reset Layer',
  });
}

function triggerOpaqueResetWave(
  lobby: LobbyRoom,
  now: number,
  triggeredByName: string | null,
  luckyBoost: boolean
): void {
  lobby.eggResetWave = {
    active: true,
    phaseEndsAt: now + EGG_RESET_WAVE_DURATION_MS,
    nextWaveAt: now + EGG_RESET_WAVE_DURATION_MS + EGG_RESET_WAVE_INTERVAL_MS,
    durationMs: EGG_RESET_WAVE_DURATION_MS,
    intervalMs: EGG_RESET_WAVE_INTERVAL_MS,
    lastTriggeredBy: triggeredByName,
    luckyWave: luckyBoost,
  };

  // Immediately teleport every player outside Safe Base back to Base WITHOUT any eggs!
  for (const lp of lobby.players.values()) {
    if (lp.z < SAFE_ZONE_Z || lp.carriedEggs.length > 0) {
      teleportPlayerToBaseWithoutEggs(
        lobby,
        lp,
        'Opaque Reset Layer appeared (10s)! Teleported to Base without eggs — brand-new eggs spawning!'
      );
    }
  }

  // Calm all chasing bosses back to sleep on their thrones during reset
  for (const sim of lobby.levels.values()) {
    sim.boss.targetPlayerId = null;
    sim.boss.stolenNestId = null;
    sim.boss.x = sim.boss.homeX;
    sim.boss.z = sim.boss.homeZ;
    sim.boss.yaw = 0;
    sim.boss.state = 'sleep';
    sim.boss.stateTimer = 0;
  }

  broadcastToLobby(lobby, {
    type: 'event',
    kind: 'special_event',
    message: triggeredByName
      ? `${triggeredByName} triggered the 10s Opaque Reset Layer! Returned to Base without eggs — ${luckyBoost ? 'LUCKY ' : ''}New Eggs spawning!`
      : 'OPAQUE RESET LAYER ACTIVE (10s)! Teleported to Base without eggs — Brand-new Eggs spawning across all 50 Bosses!',
  });
  pushLobbyTick(lobby);
}

function finishOpaqueResetWave(lobby: LobbyRoom, now: number): void {
  const lucky = Boolean(lobby.eggResetWave.luckyWave);
  for (const sim of lobby.levels.values()) {
    respawnLevelNests(sim, now, lucky);
  }
  lobby.eggResetWave = {
    active: false,
    phaseEndsAt: now + EGG_RESET_WAVE_INTERVAL_MS,
    nextWaveAt: now + EGG_RESET_WAVE_INTERVAL_MS,
    durationMs: EGG_RESET_WAVE_DURATION_MS,
    intervalMs: EGG_RESET_WAVE_INTERVAL_MS,
    lastTriggeredBy: null,
    luckyWave: false,
  };
  broadcastToLobby(lobby, {
    type: 'event',
    kind: 'info',
    message: lucky
      ? 'LUCKY NEW EGGS SPAWNED! Opaque Base Line Layer opened — giant & mega eggs await!'
      : 'NEW EGGS SPAWNED! Opaque Base Line Layer lifted — Next reset wave in 2:00!',
  });
  pushLobbyTick(lobby);
}

function computePlayerBossAttackDamage(prof: PlayerProfile): number {
  const petPower = Math.log10(Math.max(10, getPlayerIncomePerSecond(prof, activeSpecialEvent?.id ?? null) + 10));
  const upgradeBonus =
    (prof.upgrades.speed + prof.upgrades.carrySpeed + prof.upgrades.incomeMultiplier + prof.upgrades.treadmill) * 32;
  const rebirthMult = 1 + Math.min(2.2, prof.rebirths * 0.18);
  const championMult = prof.completedLevel50 ? 1.25 : 1.0;
  const weapon = prof.equippedWeaponId && prof.ownedWeapons.includes(prof.equippedWeaponId)
    ? getWeaponDef(prof.equippedWeaponId)
    : null;
  const baseRaw = (1200 + petPower * 190 + upgradeBonus) * rebirthMult * championMult;
  const weaponBonus = weapon ? weapon.damage : 0;
  return Math.max(1200, Math.round(baseRaw + weaponBonus));
}

function startFinalBossEncounter(lobby: LobbyRoom, triggeredByName: string, forceReset = false): void {
  const fb = lobby.finalBoss;
  if (fb.active && fb.phase !== 'dormant' && fb.phase !== 'defeated' && !forceReset) return;
  const ordinaryCount = Math.max(1, countOrdinaryPlayers(lobby));
  const scaledHp = 240_000 + (ordinaryCount - 1) * 75_000;
  lobby.lastFinalBossMeleeAt = 0;
  lobby.lastEnragedMinionWaveAt = 0;
  lobby.finalBoss = {
    ...createInitialFinalBossState(),
    active: true,
    hp: scaledHp,
    maxHp: scaledHp,
    phase: 'awakening',
    phaseLabel: 'Awakening Ancient Hunter',
    phaseTimer: 2.2,
  };

  for (const p of lobby.players.values()) {
    p.maxHp = p.maxHp ?? 100;
    p.hp = p.maxHp;
  }

  broadcastToLobby(lobby, {
    type: 'final_boss_announcement',
    title: 'YOU HAVE REACHED THE FINAL CHALLENGE',
    subtitle: `${triggeredByName} awakened the ANIMUS WITCH HUNTER! Watch your HP — lethal Abyssal Minions await!`,
    kind: 'challenge',
  });
  broadcastToLobby(lobby, {
    type: 'event',
    kind: 'final_boss',
    message: 'YOU HAVE REACHED THE FINAL CHALLENGE — ANIMUS WITCH HUNTER HAS AWAKENED!',
    payload: { bossName: 'ANIMUS WITCH HUNTER', maxHp: scaledHp },
  });
}

function damageAndMaybeKillPlayer(
  lobby: LobbyRoom,
  lp: LobbyPlayerState,
  amount: number,
  killerName: string,
  pushVx: number,
  pushVz: number,
  now: number
): boolean {
  if (isPlayerInvincibleAdmin(lp.playerId)) return false;
  const maxHp = lp.maxHp ?? 100;
  const currentHp = typeof lp.hp === 'number' ? lp.hp : maxHp;
  const nextHp = Math.max(0, Math.round(currentHp - amount));
  lp.maxHp = maxHp;
  lp.hp = nextHp;

  if (nextHp <= 0) {
    // Return any carried eggs cleanly back to their nests
    for (const c of lp.carriedEggs) {
      const sim = lobby.levels.get(c.levelId);
      const nest = sim?.nests.find((n) => n.id === c.stolenFromNestId);
      if (nest) {
        nest.eggId = c.eggId;
        nest.eggSize = c.eggSize;
        nest.stolenByPlayerId = null;
        nest.respawnAt = 0;
        nest.returnedFlashUntil = now + 2600;
      }
    }
    lp.carriedEggs = [];
    lp.hp = maxHp;
    lp.knockdownUntil = 0;
    lp.anim = 'idle';

    // Respawn back at the player's personal Start Base
    const anchor = BASE_ANCHORS[lp.baseIndex] ?? BASE_ANCHORS[0];
    lp.x = anchor.x;
    lp.y = 0;
    lp.z = anchor.z - 2.0;
    lp.yaw = Math.PI;
    lp.currentLevel = 0;

    sendMsg(playerSockets.get(lp.playerId), {
      type: 'player_respawn',
      x: lp.x,
      y: 0,
      z: lp.z,
      reason: `Slain by ${killerName}! You respawned back at your Start Base.`,
      killer: killerName,
    });
    broadcastToLobby(lobby, {
      type: 'event',
      kind: 'final_boss',
      message: `${lp.name} was slain by ${killerName} and respawned back at Base!`,
      payload: { playerId: lp.playerId, killer: killerName },
    });
    return true;
  }

  // Survived strike: apply knockback & damage feedback
  const hw = getArenaHalfWidthAtZ(lp.z) - 2;
  lp.x = Math.max(-hw, Math.min(hw, lp.x + pushVx * 0.55));
  lp.z = Math.max(ARENA_NORTH_WALL_Z + 4, Math.min(FINAL_BOSS_GATE_Z + 10, lp.z + pushVz * 0.55));
  lp.anim = 'hurt';
  sendMsg(playerSockets.get(lp.playerId), {
    type: 'boss_knockback',
    vx: pushVx,
    vz: pushVz,
    damage: amount,
  });
  return false;
}

function awardAnimusVictoryRewards(lobby: LobbyRoom): void {
  const fb = lobby.finalBoss;
  const now = Date.now();
  const rewardedNames: string[] = [];

  // Every player who dealt server-verified meaningful combat damage earns the exclusive egg once per encounter
  for (const lp of lobby.players.values()) {
    const pid = lp.playerId;
    if (fb.rewardedPlayerIds.includes(pid)) continue;
    const dealt = fb.participants[pid] || 0;
    const isAdmin = sessions.get(playerSockets.get(pid)!)?.isSuperAdmin === true;
    if (dealt < 15_000 && !isAdmin) continue;

    const prof = profiles.get(pid);
    if (!prof) continue;

    fb.rewardedPlayerIds.push(pid);
    ensureHatchSlots(prof);

    // Guarantee a slot for the exclusive ANIMUS WITCH HUNTER EGG (expand by 1 bonus slot if all full so reward is never lost)
    let slot = prof.hatchSlots.find((s) => !s.eggId);
    if (!slot) {
      slot = createEmptyHatchSlot(prof.hatchSlots.length);
      prof.hatchSlots.push(slot);
    }

    const durationSec = Math.max(8, rollHatchDurationSeconds('Divine', prof.upgrades.hatchSpeed));
    slot.eggId = ANIMUS_WITCH_HUNTER_EGG_ID;
    slot.eggSize = 'Mega';
    slot.startedAt = now;
    slot.hatchAt = now + durationSec * 1000;
    slot.totalDurationSec = durationSec;
    slot.ready = false;
    slot.plantedX = 0;
    slot.plantedZ = -2.2;

    prof.stats.bossesDefeated = (prof.stats.bossesDefeated || 0) + 1;
    prof.stats.animusDefeats = (prof.stats.animusDefeats || 0) + 1;
    const bossCashReward = 250_000_000;
    prof.money += bossCashReward;
    prof.totalEarned += bossCashReward;

    syncPlayerStateFromProfile(lp, prof);
    rewardedNames.push(prof.name);
    sendMsg(playerSockets.get(pid), { type: 'profile_sync', profile: prof });
    sendMsg(playerSockets.get(pid), {
      type: 'event',
      kind: 'finish',
      message: `VICTORY! Exclusive ANIMUS WITCH HUNTER EGG planted in your Base Hatch Slot #${slot.slotIndex + 1} (${durationSec}s)!`,
      payload: { eggId: ANIMUS_WITCH_HUNTER_EGG_ID, petId: ANIMUS_WITCH_HUNTER_PET_ID },
    });
  }

  scheduleSaveProfiles();
  cachedGlobalLeaderboard = null;

  broadcastToLobby(lobby, {
    type: 'final_boss_announcement',
    title: 'ANIMUS WITCH HUNTER DEFEATED!',
    subtitle:
      rewardedNames.length > 0
        ? `${rewardedNames.join(', ')} claimed the exclusive ANIMUS WITCH HUNTER EGG!`
        : 'The Ancient Sanctum falls silent.',
    kind: 'victory',
  });
}

function stepFinalBossCombat(lobby: LobbyRoom, dt: number, now: number): void {
  const fb = lobby.finalBoss;

  // Auto-reset encounter cleanly after victory cooldown
  if (fb.phase === 'defeated') {
    if (fb.respawnAt && now >= fb.respawnAt) {
      lobby.finalBoss = createInitialFinalBossState();
    }
    return;
  }

  if (!fb.active || fb.phase === 'dormant') return;

  const sanctumPlayers = [...lobby.players.values()].filter(
    (p) => !isPlayerInvisibleAdmin(p.playerId) && p.z <= FINAL_BOSS_GATE_Z + 18
  );

  // If everyone retreats out of the Sanctum for a while, return boss cleanly to home
  if (sanctumPlayers.length === 0) {
    const dx = FINAL_BOSS_HOME_POS.x - fb.x;
    const dz = FINAL_BOSS_HOME_POS.z - fb.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 1) {
      fb.x += (dx / dist) * Math.min(dist, 12 * dt);
      fb.z += (dz / dist) * Math.min(dist, 12 * dt);
      fb.yaw = Math.atan2(dx, dz);
    }
    fb.hazards = fb.hazards.filter((h) => now < h.expiresAt);
    return;
  }

  // Pick closest challenger in Sanctum
  let target = sanctumPlayers[0];
  let bestDist = Infinity;
  for (const p of sanctumPlayers) {
    const d = Math.hypot(p.x - fb.x, p.z - fb.z);
    if (d < bestDist) {
      bestDist = d;
      target = p;
    }
  }

  const enraged = fb.hp <= fb.maxHp * 0.45;
  if (enraged && !fb.enraged) {
    fb.enraged = true;
    fb.phase = 'enraged';
    fb.phaseLabel = 'FINAL SHADOW ONSLAUGHT — ENRAGED!';
    fb.phaseTimer = 1.9;
    lobby.lastEnragedMinionWaveAt = now;

    // Immediately summon a deadly ambush pack of Elite Abyssal Minions around challengers!
    for (let i = 0; i < 4 && fb.minions.length < 8; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.random() * 0.4;
      const anchorTarget = sanctumPlayers[i % sanctumPlayers.length];
      const spawnX = Math.max(
        -FINAL_BOSS_ARENA_HALF_WIDTH + 5,
        Math.min(FINAL_BOSS_ARENA_HALF_WIDTH - 5, anchorTarget.x + Math.cos(ang) * 16)
      );
      const spawnZ = Math.max(
        ARENA_NORTH_WALL_Z + 8,
        Math.min(FINAL_BOSS_GATE_Z - 6, anchorTarget.z + Math.sin(ang) * 16)
      );
      fb.minions.push({
        id: `emin_${now}_${i}_${Math.random().toString(36).slice(2, 5)}`,
        x: spawnX,
        z: spawnZ,
        yaw: 0,
        hp: 12_000,
        maxHp: 12_000,
        elite: true,
        lastAttackAt: 0,
      });
    }

    broadcastToLobby(lobby, {
      type: 'final_boss_announcement',
      title: 'FINAL PHASE — ABYSSAL MINION SWARM!',
      subtitle: 'ELITE ABYSSAL MINIONS UNLEASHED! Two hits are fatal — survive or respawn at Base!',
      kind: 'phase',
    });
    broadcastToLobby(lobby, {
      type: 'event',
      kind: 'final_boss',
      message: 'ANIMUS WITCH HUNTER IS ENRAGED! Deadly Elite Abyssal Minions are hunting you!',
    });
  }

  // Relentless final-phase reinforcement waves so the endgame stays intense & lethal
  if (fb.enraged && now - (lobby.lastEnragedMinionWaveAt ?? 0) >= 5200 && fb.minions.length < 8) {
    lobby.lastEnragedMinionWaveAt = now;
    const waveCount = Math.min(3, 8 - fb.minions.length);
    for (let i = 0; i < waveCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sx = Math.max(
        -FINAL_BOSS_ARENA_HALF_WIDTH + 5,
        Math.min(FINAL_BOSS_ARENA_HALF_WIDTH - 5, fb.x + Math.cos(ang) * 15)
      );
      const sz = Math.max(
        ARENA_NORTH_WALL_Z + 8,
        Math.min(FINAL_BOSS_GATE_Z - 6, fb.z + Math.sin(ang) * 15)
      );
      fb.minions.push({
        id: `emin_${now}_w${i}_${Math.random().toString(36).slice(2, 5)}`,
        x: sx,
        z: sz,
        yaw: 0,
        hp: 12_000,
        maxHp: 12_000,
        elite: true,
        lastAttackAt: 0,
      });
    }
  }

  // Process active telegraphed hazards -> heavy server-authoritative HP damage + knockback (can kill!)
  const remainingHazards: FinalBossHazard[] = [];
  for (const h of fb.hazards) {
    if (!h.triggered && now >= h.impactAt) {
      h.triggered = true;
      const baseDmg =
        h.kind === 'area_nova'
          ? enraged
            ? 55
            : 46
          : h.kind === 'charge_lane'
          ? enraged
            ? 50
            : 42
          : h.kind === 'ground_slam'
          ? enraged
            ? 48
            : 40
          : enraged
          ? 42
          : 34;

      for (const p of sanctumPlayers) {
        if (p.z > FINAL_BOSS_GATE_Z + 18) continue;
        const dx = p.x - h.x;
        const dz = p.z - h.z;
        const d = Math.hypot(dx, dz);
        if (d <= h.radius + 1.4) {
          const nx = d > 0.1 ? dx / d : 0;
          const nz = d > 0.1 ? dz / d : 1;
          const impulse = h.kind === 'area_nova' ? 24 : 18;
          damageAndMaybeKillPlayer(
            lobby,
            p,
            baseDmg,
            'ANIMUS WITCH HUNTER',
            nx * impulse,
            nz * impulse,
            now
          );
        }
      }
    }
    if (now < h.expiresAt) {
      remainingHazards.push(h);
    }
  }
  fb.hazards = remainingHazards;

  // Update summoned Shadow & Elite Abyssal Minions (fast, persistent, lethal — do NOT self-destruct on hit!)
  const aliveMinions: FinalBossMinion[] = [];
  for (const m of fb.minions) {
    if (m.hp <= 0) continue;

    // Pick closest living challenger still inside Sanctum
    let mTarget: LobbyPlayerState | null = null;
    let mBestDist = Infinity;
    for (const p of sanctumPlayers) {
      if (p.z > FINAL_BOSS_GATE_Z + 18) continue;
      const d = Math.hypot(p.x - m.x, p.z - m.z);
      if (d < mBestDist) {
        mBestDist = d;
        mTarget = p;
      }
    }
    if (!mTarget) {
      aliveMinions.push(m);
      continue;
    }

    const dx = mTarget.x - m.x;
    const dz = mTarget.z - m.z;
    const dist = Math.hypot(dx, dz) || 1;
    const isElite = Boolean(m.elite || enraged);
    const lungeBoost = isElite && dist < 18 ? 4.5 : 0;
    const spd = (isElite ? 28.5 : 19.5) + lungeBoost;

    m.x += (dx / dist) * Math.min(dist, spd * dt);
    m.z += (dz / dist) * Math.min(dist, spd * dt);
    m.x = Math.max(-FINAL_BOSS_ARENA_HALF_WIDTH + 3, Math.min(FINAL_BOSS_ARENA_HALF_WIDTH - 3, m.x));
    m.z = Math.max(ARENA_NORTH_WALL_Z + 4, Math.min(FINAL_BOSS_GATE_Z - 2, m.z));
    m.yaw = Math.atan2(dx, dz);
    m.targetPlayerId = mTarget.playerId;

    const strikeRange = isElite ? 3.6 : 3.1;
    const strikeCooldown = isElite ? 550 : 680;
    if (dist <= strikeRange && now - (m.lastAttackAt ?? 0) >= strikeCooldown) {
      m.lastAttackAt = now;
      const dmg = isElite ? 52 : 35;
      const nx = dx / dist;
      const nz = dz / dist;
      damageAndMaybeKillPlayer(
        lobby,
        mTarget,
        dmg,
        isElite ? 'Elite Abyssal Minion' : 'Shadow Shade Minion',
        nx * (isElite ? 16 : 11),
        nz * (isElite ? 16 : 11),
        now
      );
    }
    aliveMinions.push(m);
  }
  fb.minions = aliveMinions;

  // Re-evaluate alive target in Sanctum in case target just got killed and respawned at Base
  const remainingChallengers = sanctumPlayers.filter((p) => p.z <= FINAL_BOSS_GATE_Z + 18);
  if (remainingChallengers.length === 0) return;
  target = remainingChallengers[0];
  bestDist = Infinity;
  for (const p of remainingChallengers) {
    const d = Math.hypot(p.x - fb.x, p.z - fb.z);
    if (d < bestDist) {
      bestDist = d;
      target = p;
    }
  }

  // Boss movement & aggressive melee slam
  const toTargetX = target.x - fb.x;
  const toTargetZ = target.z - fb.z;
  const toTargetDist = Math.hypot(toTargetX, toTargetZ) || 1;
  fb.yaw = Math.atan2(toTargetX, toTargetZ);

  fb.phaseTimer -= dt;
  const speedMult = enraged ? 1.42 : 1.0;

  if (fb.phase === 'charge') {
    const chargeSpeed = 34 * speedMult;
    fb.x += (toTargetX / toTargetDist) * Math.min(toTargetDist, chargeSpeed * dt);
    fb.z += (toTargetZ / toTargetDist) * Math.min(toTargetDist, chargeSpeed * dt);
  } else if (fb.phase !== 'awakening' && fb.phase !== 'roar' && toTargetDist > 11) {
    const stalkSpeed = 13.5 * speedMult;
    fb.x += (toTargetX / toTargetDist) * stalkSpeed * dt;
    fb.z += (toTargetZ / toTargetDist) * stalkSpeed * dt;
  }

  // Keep colossal boss strictly inside Sanctum arena walls
  fb.x = Math.max(-FINAL_BOSS_ARENA_HALF_WIDTH + 12, Math.min(FINAL_BOSS_ARENA_HALF_WIDTH - 12, fb.x));
  fb.z = Math.max(ARENA_NORTH_WALL_Z + 18, Math.min(FINAL_BOSS_GATE_Z - 18, fb.z));

  // Direct boss melee body-slam when challenger gets caught under the colossal boss
  if (toTargetDist <= 8.5 && fb.phase !== 'awakening' && now - (lobby.lastFinalBossMeleeAt ?? 0) >= 850) {
    lobby.lastFinalBossMeleeAt = now;
    const meleeDmg = enraged ? 48 : 38;
    damageAndMaybeKillPlayer(
      lobby,
      target,
      meleeDmg,
      'ANIMUS WITCH HUNTER',
      (toTargetX / toTargetDist) * 22,
      (toTargetZ / toTargetDist) * 22,
      now
    );
  }

  if (fb.phaseTimer <= 0) {
    const cycle: FinalBossPhase[] = enraged
      ? ['summon_minions', 'charge', 'dark_energy', 'ground_slam', 'summon_minions', 'area_nova', 'roar']
      : ['roar', 'ground_slam', 'dark_energy', 'charge', 'summon_minions', 'area_nova'];
    const nextPhase =
      fb.phase === 'awakening'
        ? 'roar'
        : cycle[Math.floor(Math.random() * cycle.length)];
    fb.phase = nextPhase;

    if (nextPhase === 'roar') {
      fb.phaseLabel = 'Thunderous Roar';
      fb.phaseTimer = enraged ? 1.5 : 2.0;
      fb.hazards.push({
        id: `hz_${now}_roar`,
        kind: 'ground_slam',
        x: fb.x,
        z: fb.z,
        radius: enraged ? 20 : 17.5,
        createdAt: now,
        impactAt: now + (enraged ? 850 : 1050),
        expiresAt: now + 1650,
        triggered: false,
      });
    } else if (nextPhase === 'ground_slam') {
      fb.phaseLabel = 'Cataclysm Ground Slam';
      fb.phaseTimer = enraged ? 1.9 : 2.5;
      fb.hazards.push({
        id: `hz_${now}_slam`,
        kind: 'ground_slam',
        x: target.x,
        z: target.z,
        radius: enraged ? 14.5 : 13,
        createdAt: now,
        impactAt: now + (enraged ? 780 : 1080),
        expiresAt: now + 1800,
        triggered: false,
      });
    } else if (nextPhase === 'dark_energy') {
      fb.phaseLabel = 'Dark Arcane Barrage';
      fb.phaseTimer = enraged ? 2.1 : 2.7;
      const count = enraged ? 5 : 4;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + now * 0.001;
        const spread = i === 0 ? 0 : 9.5;
        fb.hazards.push({
          id: `hz_${now}_dark_${i}`,
          kind: 'dark_energy',
          x: Math.max(-FINAL_BOSS_ARENA_HALF_WIDTH + 6, Math.min(FINAL_BOSS_ARENA_HALF_WIDTH - 6, target.x + Math.cos(ang) * spread)),
          z: Math.max(ARENA_NORTH_WALL_Z + 8, Math.min(FINAL_BOSS_GATE_Z - 6, target.z + Math.sin(ang) * spread)),
          radius: enraged ? 9 : 8,
          createdAt: now,
          impactAt: now + (enraged ? 820 : 1020) + i * 200,
          expiresAt: now + 1900 + i * 200,
          triggered: false,
        });
      }
    } else if (nextPhase === 'charge') {
      fb.phaseLabel = 'Phantom Hunter Charge';
      fb.phaseTimer = enraged ? 1.8 : 2.3;
      fb.hazards.push({
        id: `hz_${now}_chg`,
        kind: 'charge_lane',
        x: (fb.x + target.x) * 0.5,
        z: (fb.z + target.z) * 0.5,
        radius: enraged ? 13 : 11,
        createdAt: now,
        impactAt: now + (enraged ? 760 : 920),
        expiresAt: now + 1700,
        triggered: false,
      });
    } else if (nextPhase === 'summon_minions') {
      const cap = enraged ? 8 : 4;
      fb.phaseLabel = enraged ? 'Summon Elite Abyssal Minions!' : 'Summon Shadow Shades';
      fb.phaseTimer = enraged ? 2.0 : 2.5;
      if (fb.minions.length < cap) {
        const toSpawn = enraged ? 4 : 3;
        for (let i = 0; i < toSpawn && fb.minions.length < cap; i++) {
          const ang = (i / toSpawn) * Math.PI * 2 + Math.random() * 0.5;
          const mHp = enraged ? 12_000 : 6500;
          fb.minions.push({
            id: `min_${now}_${i}_${Math.random().toString(36).slice(2, 5)}`,
            x: Math.max(-FINAL_BOSS_ARENA_HALF_WIDTH + 5, Math.min(FINAL_BOSS_ARENA_HALF_WIDTH - 5, fb.x + Math.cos(ang) * 14)),
            z: Math.max(ARENA_NORTH_WALL_Z + 8, Math.min(FINAL_BOSS_GATE_Z - 6, fb.z + Math.sin(ang) * 14)),
            yaw: 0,
            hp: mHp,
            maxHp: mHp,
            elite: enraged,
            lastAttackAt: 0,
          });
        }
      }
    } else if (nextPhase === 'area_nova') {
      fb.phaseLabel = 'Abyssal Area Nova';
      fb.phaseTimer = enraged ? 2.2 : 2.8;
      fb.hazards.push({
        id: `hz_${now}_nova`,
        kind: 'area_nova',
        x: fb.x,
        z: fb.z,
        radius: enraged ? 26 : 23,
        createdAt: now,
        impactAt: now + (enraged ? 980 : 1320),
        expiresAt: now + 2100,
        triggered: false,
      });
    }
  }
}

let lastTickAt = Date.now();
let lastIncomeTickAt = Date.now();

setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.1, (now - lastTickAt) / 1000);
  lastTickAt = now;

  // Main Lobby social hub broadcast (~15 Hz)
  if (now - lastMainLobbyTickAt >= 66) {
    lastMainLobbyTickAt = now;
    broadcastMainLobbyTick();
  }

  // Reap idle dynamically auto-scaled public servers beyond the initial 25 pool
  for (const [lid, l] of lobbies.entries()) {
    if (
      l.isSystemPublic &&
      (l.serverNumber ?? 0) > INITIAL_PUBLIC_SERVER_COUNT &&
      l.players.size === 0 &&
      l.lastEmptyAt &&
      now - l.lastEmptyAt > 45_000
    ) {
      lobbies.delete(lid);
      broadcastPublicLobbyList();
    }
  }

  // Special Event auto-scheduler
  if (activeSpecialEvent && now >= activeSpecialEvent.endsAt) {
    const endedName = activeSpecialEvent.name;
    activeSpecialEvent = null;
    broadcastToAllPlayers({
      type: 'event',
      kind: 'info',
      message: `World Event "${endedName}" ended. Next event starts soon!`,
    });
  } else if (!activeSpecialEvent && lobbies.size > 0 && now >= nextAutoEventAt) {
    const nextDef = SPECIAL_EVENTS[autoEventCursor % SPECIAL_EVENTS.length];
    autoEventCursor++;
    triggerSpecialEvent(nextDef.id, false);
  }

  const doEconomyTick = now - lastIncomeTickAt >= 1000;
  if (doEconomyTick) lastIncomeTickAt = now;

  for (const lobby of lobbies.values()) {
    if (lobby.players.size === 0) continue;

    // Complete any ready 3s trade countdowns atomically
    for (const tr of lobby.trades.values()) {
      if (tr.status === 'countdown' && tr.countdownEndsAt && now >= tr.countdownEndsAt) {
        executeAtomicTrade(lobby, tr);
      }
    }

    // A. Economy & Hatch timers
    for (const lp of lobby.players.values()) {
      const prof = profiles.get(lp.playerId);
      if (!prof) continue;

      if (doEconomyTick) {
        ensureMissionRollover(prof);
        const inc = getPlayerIncomePerSecond(prof, activeSpecialEvent?.id ?? null);
        // Placed pets inside your personal Base box automatically generate money directly into your balance
        if (prof.vaultMoney > 0) {
          prof.money += prof.vaultMoney;
          prof.vaultMoney = 0;
        }
        if (inc > 0) {
          prof.money += inc;
          prof.totalEarned += inc;
          prof.missions.dailyMoneyEarned += inc;
        }
        let hatchChanged = false;
        for (const slot of prof.hatchSlots) {
          if (slot.eggId && !slot.ready && slot.hatchAt && now >= slot.hatchAt) {
            slot.ready = true;
            hatchChanged = true;
          }
        }
        syncPlayerStateFromProfile(lp, prof);
        if (hatchChanged || inc > 0) {
          sendMsg(playerSockets.get(lp.playerId), { type: 'profile_sync', profile: prof });
        }
      }
    }

    // A2. Automatic 2-Minute Opaque Reset Layer (10s Barrier + Teleport to Base without Eggs + Fresh Eggs)
    const wave = lobby.eggResetWave;
    if (!wave.active && now >= wave.nextWaveAt) {
      triggerOpaqueResetWave(lobby, now, null, false);
    } else if (wave.active && now >= wave.phaseEndsAt) {
      finishOpaqueResetWave(lobby, now);
    } else if (wave.active) {
      // Strictly enforce nobody can linger past Base Line during the 10-second Opaque Layer
      for (const lp of lobby.players.values()) {
        if (lp.z < SAFE_ZONE_Z) {
          teleportPlayerToBaseWithoutEggs(
            lobby,
            lp,
            'Opaque Reset Barrier is active! Wait for the 10s countdown to finish.'
          );
        }
      }
    }

    // B. Simulate active levels (7 nests + Massive Sleeping/Chasing Boss)
    for (const sim of lobby.levels.values()) {
      for (const nest of sim.nests) {
        if (!nest.eggId && !nest.stolenByPlayerId && nest.respawnAt > 0 && now >= nest.respawnAt) {
          const eggDef = getEggForLevelRarity(nest.levelId, nest.rarityIndex);
          nest.eggId = eggDef.id;
          nest.eggSize = rollEventAwareEggSize();
          nest.respawnAt = 0;
        }
      }

      const boss = sim.boss;
      const bossDef = BOSS_MAP[boss.id];
      const bossMaxHp = boss.maxHp ?? getLevelBossMaxHp(boss.levelId);
      if (typeof boss.hp !== 'number') boss.hp = bossMaxHp;
      if (typeof boss.maxHp !== 'number') boss.maxHp = bossMaxHp;

      // Defeated Level Boss respawn timer (30 seconds safe steal window!)
      if (boss.defeatedUntil && boss.defeatedUntil > 0) {
        if (now >= boss.defeatedUntil) {
          boss.defeatedUntil = 0;
          boss.hp = bossMaxHp;
          boss.x = boss.homeX;
          boss.z = boss.homeZ;
          boss.yaw = 0;
          boss.state = 'sleep';
          boss.targetPlayerId = null;
          boss.stolenNestId = null;
        } else {
          boss.state = 'knockdown';
          boss.targetPlayerId = null;
          continue;
        }
      }

      const effectiveSpeed =
        (boss.customSpeedOverride ?? boss.chaseSpeed) *
        (activeSpecialEvent?.id === 'boss_rush' ? 1.1 : 1.0);

      if (boss.state === 'sleep') {
        boss.x = boss.homeX;
        boss.z = boss.homeZ;
        boss.yaw = 0;
        boss.targetPlayerId = null;
        continue;
      }

      if (boss.state === 'wakeup') {
        boss.stateTimer -= dt;
        const target = boss.targetPlayerId ? lobby.players.get(boss.targetPlayerId) : null;
        if (target) boss.yaw = Math.atan2(target.x - boss.x, target.z - boss.z);
        if (boss.stateTimer <= 0) {
          boss.state = 'alert';
          boss.stateTimer = 0.08;
        }
        continue;
      }

      if (boss.state === 'alert') {
        boss.stateTimer -= dt;
        const target = boss.targetPlayerId ? lobby.players.get(boss.targetPlayerId) : null;
        if (target) boss.yaw = Math.atan2(target.x - boss.x, target.z - boss.z);
        if (boss.stateTimer <= 0) {
          boss.state = 'detect';
          boss.stateTimer = 0.04;
        }
        continue;
      }

      if (boss.state === 'detect') {
        boss.stateTimer -= dt;
        if (boss.stateTimer <= 0) {
          boss.state = 'chase';
          boss.stateTimer = 0;
        }
        continue;
      }

      if (boss.state === 'chase') {
        const thief = boss.targetPlayerId ? lobby.players.get(boss.targetPlayerId) : null;
        const stillHasMyEgg = Boolean(thief?.carriedEggs.some((e) => e.levelId === boss.levelId));

        if (!thief || (!stillHasMyEgg && boss.stolenNestId) || thief.z >= SAFE_ZONE_Z) {
          if (thief && stillHasMyEgg && thief.z >= SAFE_ZONE_Z) {
            const prof = profiles.get(thief.playerId);
            if (prof) {
              prof.stats.bossesEscaped += 1;
              prof.missions.dailyBossEscapes += 1;
              if (activeSpecialEvent?.id === 'boss_rush') {
                const bonus = Math.max(500, Math.round(bossDef.levelId * 2500));
                prof.money += bonus;
                prof.totalEarned += bonus;
                sendMsg(playerSockets.get(prof.playerId), {
                  type: 'event',
                  kind: 'info',
                  message: `Boss Rush Escape Bonus: +${formatMoney(bonus)}!`,
                });
              }
              scheduleSaveProfiles();
              sendMsg(playerSockets.get(prof.playerId), { type: 'profile_sync', profile: prof });
            }
            if (boss.stolenNestId) {
              const stNest = sim.nests.find((n) => n.id === boss.stolenNestId);
              if (stNest && stNest.stolenByPlayerId === thief.playerId) {
                stNest.stolenByPlayerId = null;
                stNest.respawnAt = now + (activeSpecialEvent?.id === 'rare_egg_hunt' ? 3500 : 7000);
              }
            }
          }
          boss.targetPlayerId = null;
          boss.stolenNestId = null;
          boss.state = 'return';
          boss.stateTimer = 0;
          continue;
        }

        const dx = thief.x - boss.x;
        const dz = thief.z - boss.z;
        const dist = Math.hypot(dx, dz);

        // Playable catch radius scaled smoothly (never unfairly huge even for 39x towering bosses)
        const catchRadius = Math.min(4.2, 2.0 + Math.sqrt(boss.scale) * 0.36);
        if (dist <= catchRadius && !isPlayerInvincibleAdmin(thief.playerId)) {
          boss.state = 'attack';
          boss.stateTimer = 0.2;
          boss.yaw = Math.atan2(dx, dz);

          // Instant get-up: return stolen egg(s) with brief visual recoil only (no fainting lock!)
          thief.knockdownUntil = 0;
          thief.anim = 'hurt';

          const returned = returnPlayerEggsToNests(lobby, thief, boss.levelId);

          broadcastToLobby(lobby, {
            type: 'event',
            kind: 'caught',
            message: `${bossDef.name} caught ${thief.name}! Egg snapped back to its nest — back up instantly!`,
            payload: {
              playerId: thief.playerId,
              bossId: boss.id,
              bossName: bossDef.name,
              roarPitchHz: bossDef.roarPitchHz,
              x: thief.x,
              z: thief.z,
              returnedCount: returned,
              levelId: boss.levelId,
            },
          });

          if (returned > 0) {
            broadcastToLobby(lobby, {
              type: 'event',
              kind: 'egg_returned',
              message: `Level ${boss.levelId} egg snapped back to ${bossDef.name}'s nest!`,
              payload: { levelId: boss.levelId, nestId: boss.stolenNestId },
            });
          }
          continue;
        }

        const dir = steerAroundObstacles(
          boss.x,
          boss.z,
          dx / (dist || 1),
          dz / (dist || 1),
          Math.max(1, getLevelAtZ(boss.z) || boss.levelId),
          Math.min(3.2, 1.0 + Math.sqrt(boss.scale) * 0.35)
        );

        // Aggressive chase surge: ramps up quickly as pursuit continues + catch-up burst when thief opens distance!
        boss.stateTimer += dt;
        const chaseRamp = 1 + Math.min(0.16, boss.stateTimer * 0.065);
        const catchupBoost = dist > 10 ? 1 + Math.min(0.2, (dist - 10) * 0.008) : 1.0;
        const stormBurst =
          boss.levelId >= 36 && boss.levelId <= 40 ? 1 + Math.max(0, Math.sin(now * 0.004)) * 0.12 : 1.0;

        const step = effectiveSpeed * chaseRamp * catchupBoost * stormBurst * dt;
        boss.x += dir.vx * Math.min(step, dist + 0.5);
        boss.z += dir.vz * Math.min(step, dist + 0.5);
        boss.yaw = Math.atan2(dir.vx, dir.vz);
        resolveBossHardCollision(boss);
        continue;
      }

      if (boss.state === 'attack') {
        boss.stateTimer -= dt;
        if (boss.stateTimer <= 0) {
          boss.state = 'knockdown';
          boss.stateTimer = 0.16;
        }
        continue;
      }

      if (boss.state === 'knockdown') {
        boss.stateTimer -= dt;
        if (boss.stateTimer <= 0) {
          boss.state = 'egg_reset';
          boss.stateTimer = 0.15;
        }
        continue;
      }

      if (boss.state === 'egg_reset') {
        boss.stateTimer -= dt;
        if (boss.stateTimer <= 0) {
          boss.targetPlayerId = null;
          boss.stolenNestId = null;
          boss.state = 'return';
          boss.stateTimer = 0;
        }
        continue;
      }

      if (boss.state === 'return') {
        const dx = boss.homeX - boss.x;
        const dz = boss.homeZ - boss.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 1.3) {
          boss.x = boss.homeX;
          boss.z = boss.homeZ;
          boss.yaw = 0;
          boss.state = 'sleep';
          boss.stateTimer = 0;
        } else {
          const returnSpeed = Math.max(20, effectiveSpeed * 1.12);
          const step = Math.min(returnSpeed * dt, dist);
          boss.x += (dx / dist) * step;
          boss.z += (dz / dist) * step;
          boss.yaw = Math.atan2(dx, dz);
          resolveBossHardCollision(boss);
        }
      }
    }

    // C. Simulate Final Boss (ANIMUS WITCH HUNTER) inside continuous world beyond Level 50
    stepFinalBossCombat(lobby, dt, now);

    pushLobbyTick(lobby);
  }
}, 50);

// ─────────────────────────────────────────────────────────────────────────────
// 5. AUTHORITATIVE CLIENT ACTION HANDLERS
// ─────────────────────────────────────────────────────────────────────────────

function handleClientMessage(ws: ClientTransport, msg: ClientMessage): void {
  const sess = sessions.get(ws);
  if (!sess) return;

  if (msg.type === 'hello') {
    const pid = String(msg.playerId || '').slice(0, 40) || `p_${Math.random().toString(36).slice(2, 10)}`;
    // Prevent duplicate sessions for the same playerId
    const prevWs = playerSockets.get(pid);
    if (prevWs && prevWs !== ws) {
      const prevSess = sessions.get(prevWs);
      if (prevSess) {
        leaveCurrentLobby(prevSess);
        leaveMainLobby(prevSess);
      }
    }
    sess.playerId = pid;
    playerSockets.set(pid, ws);
    const prof = getOrCreateProfile(pid, msg.name);
    if (msg.name && sanitizeName(msg.name)) {
      prof.name = sanitizeName(msg.name);
      scheduleSaveProfiles();
    }
    sendMsg(ws, {
      type: 'welcome',
      profile: prof,
      lobbies: listPublicLobbies(sess.isSuperAdmin),
      globalLeaderboard: getGlobalLeaderboard(),
    });
    return;
  }

  // Server-verified WebSocket Super Admin session attachment (NEVER trusts client flags)
  if (msg.type === 'admin_auth') {
    const claims = verifyAdminToken(msg.token);
    if (!claims) {
      sess.isSuperAdmin = false;
      sess.adminEmail = null;
      sendMsg(ws, { type: 'admin_auth_result', ok: false, message: 'Invalid or expired Super Admin token.' });
      return;
    }
    sess.isSuperAdmin = true;
    sess.adminEmail = claims.email;
    sess.god = { ...DEFAULT_ADMIN_GOD };
    if (sess.lobbyId) {
      const lobby = lobbies.get(sess.lobbyId);
      const lp = lobby?.players.get(sess.playerId);
      if (lp) lp.isInvisibleAdmin = sess.god.invisible;
      if (lobby) pushLobbyTick(lobby);
    }
    if (sess.inMainLobby) {
      const mp = mainLobbyPlayers.get(sess.playerId);
      if (mp) mp.isInvisibleAdmin = sess.god.invisible;
    }
    broadcastPublicLobbyList();
    sendMsg(ws, { type: 'admin_auth_result', ok: true, email: claims.email, god: sess.god });
    return;
  }

  if (msg.type === 'admin_god_update') {
    if (!sess.isSuperAdmin || !sess.adminEmail) return;
    sess.god = {
      invisible: typeof msg.god.invisible === 'boolean' ? msg.god.invisible : sess.god.invisible,
      fly: typeof msg.god.fly === 'boolean' ? msg.god.fly : sess.god.fly,
      noclip: typeof msg.god.noclip === 'boolean' ? msg.god.noclip : sess.god.noclip,
      invincible: typeof msg.god.invincible === 'boolean' ? msg.god.invincible : sess.god.invincible,
      infiniteSprint: typeof msg.god.infiniteSprint === 'boolean' ? msg.god.infiniteSprint : sess.god.infiniteSprint,
      speedMultiplier:
        typeof msg.god.speedMultiplier === 'number'
          ? Math.max(1, Math.min(15, msg.god.speedMultiplier))
          : sess.god.speedMultiplier,
    };
    if (sess.lobbyId) {
      const lobby = lobbies.get(sess.lobbyId);
      const lp = lobby?.players.get(sess.playerId);
      if (lp) lp.isInvisibleAdmin = sess.god.invisible;
      if (lobby) pushLobbyTick(lobby);
    }
    if (sess.inMainLobby) {
      const mp = mainLobbyPlayers.get(sess.playerId);
      if (mp) mp.isInvisibleAdmin = sess.god.invisible;
    }
    broadcastPublicLobbyList();
    appendSecurityLog(sess.adminEmail, 'god_mode_toggle', sess.playerId, JSON.stringify(sess.god), true);
    sendMsg(ws, { type: 'admin_auth_result', ok: true, email: sess.adminEmail, god: sess.god });
    return;
  }

  if (!sess.playerId) return;
  const prof = getOrCreateProfile(sess.playerId, 'Runner');

  // ── MAIN LOBBY SOCIAL HUB & GLOBAL LEADERBOARD ──
  if (msg.type === 'enter_main_lobby') {
    enterMainLobby(sess);
    return;
  }

  if (msg.type === 'main_lobby_move') {
    const mp = mainLobbyPlayers.get(sess.playerId);
    if (!sess.inMainLobby || !mp) return;
    const rawX = Number(msg.x) || 0;
    const rawZ = Number(msg.z) || 0;
    const dist = Math.hypot(rawX, rawZ);
    const maxR = MAIN_LOBBY_RADIUS - 1.5;
    if (dist > maxR) {
      mp.x = (rawX / dist) * maxR;
      mp.z = (rawZ / dist) * maxR;
    } else {
      mp.x = rawX;
      mp.z = rawZ;
    }
    mp.y = Math.max(0, Math.min(20, Number(msg.y) || 0));
    mp.yaw = Number(msg.yaw) || 0;
    mp.anim = msg.anim || 'idle';
    mp.name = prof.name;
    mp.customization = { ...prof.customization };
    mp.equippedTrailId = prof.equippedTrailId;
    mp.rebirths = prof.rebirths;
    mp.money = prof.money;
    mp.bossesDefeated = prof.stats.bossesDefeated ?? 0;
    return;
  }

  if (msg.type === 'request_global_leaderboard') {
    sendMsg(ws, { type: 'global_leaderboard', leaderboard: getGlobalLeaderboard(true) });
    return;
  }

  if (msg.type === 'list_lobbies') {
    sendMsg(ws, { type: 'lobbies_list', lobbies: listPublicLobbies(sess.isSuperAdmin) });
    return;
  }

  if (msg.type === 'create_lobby') {
    const lobby = createLobbyRoom(msg.name, Boolean(msg.isPrivate), {
      maxPlayers: clampCapacity(msg.maxPlayers),
      hostPlayerId: sess.playerId,
      invitePermission: msg.invitePermission === 'anyone' ? 'anyone' : 'host_only',
    });
    joinLobbyRoom(sess, lobby, { bypassPrivateCheck: true });
    return;
  }

  if (msg.type === 'play_matchmake' || msg.type === 'quick_join') {
    const target = findOrProvisionPublicServer();
    totalMatchmakingAssignments += 1;
    joinLobbyRoom(sess, target);
    return;
  }

  if (msg.type === 'join_lobby') {
    let target: LobbyRoom | undefined;
    if (msg.lobbyId) target = lobbies.get(msg.lobbyId);
    if (!target && msg.code) {
      const norm = msg.code.trim().toUpperCase();
      target = [...lobbies.values()].find((l) => l.code === norm || l.id === msg.code?.trim());
    }
    if (!target) {
      sendMsg(ws, { type: 'error', code: 'NOT_FOUND', message: 'Lobby not found. Check the lobby ID or invitation link.' });
      return;
    }
    joinLobbyRoom(sess, target, { inviteToken: msg.inviteToken, code: msg.code });
    return;
  }

  if (msg.type === 'leave_lobby') {
    leaveCurrentLobby(sess);
    sendMsg(ws, { type: 'lobby_left' });
    sendMsg(ws, { type: 'lobbies_list', lobbies: listPublicLobbies(sess.isSuperAdmin) });
    enterMainLobby(sess);
    return;
  }

  // Allow customization updates while walking in the Main Lobby too!
  if (msg.type === 'update_customization' && !sess.lobbyId) {
    if (msg.name) {
      const clean = sanitizeName(msg.name);
      if (clean) prof.name = clean;
    }
    prof.customization = { ...prof.customization, ...msg.customization };
    const mp = mainLobbyPlayers.get(sess.playerId);
    if (mp) {
      mp.name = prof.name;
      mp.customization = { ...prof.customization };
    }
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    return;
  }

  const lobby = sess.lobbyId ? lobbies.get(sess.lobbyId) : null;
  const lp = lobby?.players.get(sess.playerId);
  if (!lobby || !lp) return;

  // ── PRIVATE LOBBY HOST CONTROLS (SERVER-VALIDATED) ──
  if (msg.type === 'kick_player') {
    if (lobby.hostPlayerId !== sess.playerId && !sess.isSuperAdmin) {
      sendMsg(ws, { type: 'error', code: 'FORBIDDEN', message: 'Only the lobby host can kick players.' });
      return;
    }
    if (msg.targetPlayerId === sess.playerId) return;
    const targetWs = playerSockets.get(msg.targetPlayerId);
    const targetSess = targetWs ? sessions.get(targetWs) : null;
    if (targetSess && targetSess.lobbyId === lobby.id) {
      leaveCurrentLobby(targetSess);
      sendMsg(targetWs, { type: 'lobby_left' });
      sendMsg(targetWs, { type: 'error', code: 'KICKED', message: `You were removed from "${lobby.name}" by the host.` });
      enterMainLobby(targetSess);
    }
    return;
  }

  if (msg.type === 'transfer_host') {
    if (lobby.hostPlayerId !== sess.playerId && !sess.isSuperAdmin) return;
    if (!lobby.players.has(msg.targetPlayerId)) return;
    lobby.hostPlayerId = msg.targetPlayerId;
    const newHost = lobby.players.get(msg.targetPlayerId);
    broadcastToLobby(lobby, {
      type: 'event',
      kind: 'info',
      message: `${newHost?.name ?? 'Player'} is now the lobby host.`,
    });
    pushLobbyTick(lobby);
    return;
  }

  if (msg.type === 'close_lobby') {
    if (lobby.hostPlayerId !== sess.playerId && !sess.isSuperAdmin) {
      sendMsg(ws, { type: 'error', code: 'FORBIDDEN', message: 'Only the lobby host can close this lobby.' });
      return;
    }
    if (lobby.isSystemPublic && !sess.isSuperAdmin) {
      sendMsg(ws, { type: 'error', code: 'FORBIDDEN', message: 'Public system servers cannot be closed by players.' });
      return;
    }
    const memberIds = [...lobby.players.keys()];
    for (const pid of memberIds) {
      const mWs = playerSockets.get(pid);
      const mSess = mWs ? sessions.get(mWs) : null;
      if (mSess) {
        leaveCurrentLobby(mSess);
        sendMsg(mWs, { type: 'lobby_left' });
        sendMsg(mWs, { type: 'event', kind: 'info', message: `Lobby "${lobby.name}" was closed by the host.` });
        enterMainLobby(mSess);
      }
    }
    lobbies.delete(lobby.id);
    broadcastPublicLobbyList();
    return;
  }

  // ── FINAL BOSS ENCOUNTER TRIGGERS & SERVER-VERIFIED COMBAT ──
  if (msg.type === 'start_final_boss') {
    if (lp.z > FINAL_BOSS_GATE_Z + 45 && !sess.isSuperAdmin) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Reach Level 50 and enter the Final Challenge Sanctum!' });
      return;
    }
    startFinalBossEncounter(lobby, lp.name, false);
    pushLobbyTick(lobby);
    return;
  }

  if (msg.type === 'attack_final_boss') {
    const now = Date.now();
    if (now - sess.lastBossAttackAt < 260) return;
    sess.lastBossAttackAt = now;

    const fb = lobby.finalBoss;
    if (!fb.active || fb.phase === 'dormant') {
      if (lp.z <= FINAL_BOSS_GATE_Z + 28) {
        startFinalBossEncounter(lobby, lp.name, false);
      } else {
        return;
      }
    }
    const activeFb = lobby.finalBoss;
    if (!activeFb.active || activeFb.phase === 'defeated') return;

    const baseDamage = computePlayerBossAttackDamage(prof);
    let hitSomething = false;

    // Damage nearby Shadow & Elite Abyssal Minions first with crisp cleave reach
    const minionDamage = Math.round(baseDamage * 1.45);
    for (const m of activeFb.minions) {
      if (m.hp > 0 && Math.hypot(lp.x - m.x, lp.z - m.z) <= 15) {
        m.hp = Math.max(0, m.hp - minionDamage);
        hitSomething = true;
      }
    }

    // Server-validated distance check to colossal 48x boss (extended slightly by equipped weapon range)
    const equippedWpn = prof.equippedWeaponId && prof.ownedWeapons.includes(prof.equippedWeaponId)
      ? getWeaponDef(prof.equippedWeaponId)
      : null;
    const bossReach = Math.max(42, equippedWpn?.range ?? 42);
    const distToBoss = Math.hypot(lp.x - activeFb.x, lp.z - activeFb.z);
    if (distToBoss <= bossReach || sess.isSuperAdmin) {
      const dmg = sess.isSuperAdmin && sess.god.speedMultiplier >= 10 ? baseDamage * 8 : baseDamage;
      activeFb.hp = Math.max(0, activeFb.hp - dmg);
      activeFb.participants[lp.playerId] = (activeFb.participants[lp.playerId] || 0) + dmg;
      activeFb.lastDamageAt = now;
      activeFb.lastDamageAmount = dmg;
      activeFb.lastAttackerName = lp.name;
      hitSomething = true;

      if (activeFb.hp <= 0) {
        activeFb.hp = 0;
        activeFb.phase = 'defeated';
        activeFb.phaseLabel = 'Defeated';
        activeFb.hazards = [];
        activeFb.minions = [];
        activeFb.defeatedAt = now;
        activeFb.respawnAt = now + 45_000;
        awardAnimusVictoryRewards(lobby);
      }
    }

    if (hitSomething) {
      pushLobbyTick(lobby);
    } else {
      sendMsg(ws, { type: 'event', kind: 'info', message: 'Move closer to ANIMUS WITCH HUNTER to land your strike!' });
    }
    return;
  }

  // ── ATTACK & KILL ANY LEVEL 1..50 BOSS WITH EQUIPPED WEAPON ──
  if (msg.type === 'attack_level_boss') {
    const now = Date.now();
    if (now - sess.lastBossAttackAt < 280) return;
    sess.lastBossAttackAt = now;

    if (lobby.eggResetWave.active) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Wait for the 10s Opaque Reset Layer to finish!' });
      return;
    }

    const weapon =
      prof.equippedWeaponId && prof.ownedWeapons.includes(prof.equippedWeaponId)
        ? getWeaponDef(prof.equippedWeaponId)
        : null;
    if (!weapon && !sess.isSuperAdmin) {
      sendMsg(ws, {
        type: 'event',
        kind: 'error',
        message: 'Buy & equip a weapon at the East Boss Weapon Armory to slay Level Bosses!',
      });
      return;
    }

    const reach = Math.max(18, weapon?.range ?? 24) + 4;
    let targetSim: LevelSimState | null = null;
    let bestDist = Infinity;

    for (const sim of lobby.levels.values()) {
      const b = sim.boss;
      if (b.defeatedUntil && now < b.defeatedUntil) continue;
      if (msg.bossId && b.id !== msg.bossId) continue;
      const d = Math.hypot(lp.x - b.x, lp.z - b.z);
      if (d <= reach + Math.sqrt(b.scale) * 2.2 && d < bestDist) {
        bestDist = d;
        targetSim = sim;
      }
    }

    if (!targetSim) {
      sendMsg(ws, { type: 'event', kind: 'info', message: 'Move closer to a Boss to strike with your weapon!' });
      return;
    }

    const boss = targetSim.boss;
    const bossDef = BOSS_MAP[boss.id];
    const maxHp = boss.maxHp ?? getLevelBossMaxHp(boss.levelId);
    boss.maxHp = maxHp;
    boss.hp = typeof boss.hp === 'number' ? boss.hp : maxHp;

    const dmg = computePlayerBossAttackDamage(prof);
    boss.hp = Math.max(0, boss.hp - dmg);

    if (boss.hp <= 0) {
      boss.hp = 0;
      boss.defeatedUntil = now + 30_000; // 30 seconds slain window!
      boss.state = 'knockdown';
      boss.targetPlayerId = null;
      boss.stolenNestId = null;

      const bounty = getLevelBossBounty(boss.levelId);
      prof.money += bounty;
      prof.totalEarned += bounty;
      prof.stats.bossesDefeated = (prof.stats.bossesDefeated || 0) + 1;
      syncPlayerStateFromProfile(lp, prof);
      scheduleSaveProfiles();
      sendMsg(ws, { type: 'profile_sync', profile: prof });
      broadcastToLobby(lobby, {
        type: 'event',
        kind: 'final_boss',
        message: `${lp.name} SLEW Lv.${boss.levelId} ${bossDef.name} with ${weapon?.name ?? 'Admin Power'} (+${formatMoney(bounty)} bounty · 30s safe steal)!`,
        payload: { bossId: boss.id, levelId: boss.levelId, bounty },
      });
    } else {
      // Boss turns to retaliate if hit while sleeping
      if (boss.state === 'sleep' && !isPlayerInvisibleAdmin(lp.playerId)) {
        boss.targetPlayerId = lp.playerId;
        boss.state = 'wakeup';
        boss.stateTimer = 0.15;
      }
      sendMsg(ws, {
        type: 'event',
        kind: 'info',
        message: `Hit ${bossDef.name} for ${formatMoney(dmg).replace('$', '')} DMG (${formatMoney(boss.hp).replace('$', '')}/${formatMoney(maxHp).replace('$', '')} HP)`,
      });
    }
    pushLobbyTick(lobby);
    return;
  }

  // ── EGG RESET PANEL (DIFFERENT MONEY LEVELS PER BOSS 1..50 OR RESET ALL WITH 10s OPAQUE WAVE) ──
  if (msg.type === 'reset_boss_eggs') {
    const now = Date.now();
    if (now - sess.lastResetPanelAt < 1200) return;
    sess.lastResetPanelAt = now;

    const rawLevel = Math.floor(Number(msg.levelId));
    if (!Number.isFinite(rawLevel) || rawLevel < 0 || rawLevel > TOTAL_LEVELS) return;
    const luckyBoost = Boolean(msg.luckyBoost);

    if (rawLevel === 0) {
      if (lobby.eggResetWave.active) {
        sendMsg(ws, { type: 'event', kind: 'error', message: 'Opaque Reset Layer is already active!' });
        return;
      }
      const cost = getAllBossesEggResetCost(luckyBoost);
      if (prof.money < cost && !sess.isSuperAdmin) {
        sendMsg(ws, {
          type: 'event',
          kind: 'error',
          message: `Need ${formatMoney(cost)} to trigger the ${luckyBoost ? 'Lucky ' : ''}All-50-Bosses Reset Wave!`,
        });
        return;
      }
      if (!sess.isSuperAdmin) prof.money -= cost;
      syncPlayerStateFromProfile(lp, prof);
      scheduleSaveProfiles();
      sendMsg(ws, { type: 'profile_sync', profile: prof });
      triggerOpaqueResetWave(lobby, now, lp.name, luckyBoost);
      return;
    }

    const cost = getBossEggResetCost(rawLevel, luckyBoost);
    if (prof.money < cost && !sess.isSuperAdmin) {
      sendMsg(ws, {
        type: 'event',
        kind: 'error',
        message: `Need ${formatMoney(cost)} to reset Lv.${rawLevel} Boss Eggs!`,
      });
      return;
    }
    if (!sess.isSuperAdmin) prof.money -= cost;

    const sim = ensureLevelSim(lobby, rawLevel);
    respawnLevelNests(sim, now, luckyBoost);
    // Calm that boss back to sleep if it wasn't defeated
    if (!sim.boss.defeatedUntil || now >= sim.boss.defeatedUntil) {
      sim.boss.state = 'sleep';
      sim.boss.x = sim.boss.homeX;
      sim.boss.z = sim.boss.homeZ;
      sim.boss.targetPlayerId = null;
      sim.boss.stolenNestId = null;
    }

    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    const bDef = getBossDef(rawLevel);
    broadcastToLobby(lobby, {
      type: 'event',
      kind: 'unlocked',
      message: `${lp.name} reset Lv.${rawLevel} ${bDef.name}'s nests — 7 brand-new ${luckyBoost ? 'LUCKY ' : ''}eggs spawned!`,
    });
    pushLobbyTick(lobby);
    return;
  }

  // ── LOW-COST LUCKY WHEEL (1 SPIN PER DAY · BRUTAL BAD-LUCK ODDS · $100 OR 15 TP) ──
  if (msg.type === 'spin_lucky_wheel') {
    const now = Date.now();
    if (now - sess.lastWheelSpinAt < LUCKY_WHEEL_COOLDOWN_MS) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Wheel is still spinning — wait a moment!' });
      return;
    }
    const todayKey = getUtcDateKey(now);
    if (prof.lastLuckyWheelDate === todayKey && !sess.isSuperAdmin) {
      sendMsg(ws, {
        type: 'event',
        kind: 'error',
        message: 'You already used your 1 Daily Lucky Wheel spin today! Come back tomorrow (00:00 UTC).',
      });
      return;
    }
    const currency = msg.currency === 'tp' ? 'tp' : 'money';
    if (currency === 'money') {
      if (prof.money < LUCKY_WHEEL_MONEY_COST) {
        sendMsg(ws, {
          type: 'event',
          kind: 'error',
          message: `Need $${LUCKY_WHEEL_MONEY_COST} to spin the Lucky Wheel (or try 15 Training Points)!`,
        });
        return;
      }
      prof.money -= LUCKY_WHEEL_MONEY_COST;
    } else {
      if (prof.trainingPoints < LUCKY_WHEEL_TP_COST) {
        sendMsg(ws, {
          type: 'event',
          kind: 'error',
          message: `Need ${LUCKY_WHEEL_TP_COST} Training Points to spin the Lucky Wheel!`,
        });
        return;
      }
      prof.trainingPoints -= LUCKY_WHEEL_TP_COST;
    }

    sess.lastWheelSpinAt = now;
    prof.lastLuckyWheelDate = todayKey;
    const slice = rollLuckyWheelSlice();
    let rewardSummary = slice.label;

    if (slice.kind === 'nothing') {
      rewardSummary = 'BUST! $0 — Brutal bad luck! Try again tomorrow.';
    } else if (slice.kind === 'money') {
      prof.money += slice.amount;
      prof.totalEarned += slice.amount;
      rewardSummary = `${slice.label} — Better luck tomorrow!`;
    } else if (slice.kind === 'tp') {
      prof.trainingPoints += slice.amount;
      rewardSummary = `+${slice.amount} Training Points!`;
    } else if (slice.kind === 'pet' || slice.kind === 'mythic_pet') {
      const targetLv = slice.kind === 'mythic_pet' ? 3 + Math.floor(Math.random() * 3) : 1 + Math.floor(Math.random() * 2);
      const rarityIdx = slice.kind === 'mythic_pet' ? 5 : Math.floor(Math.random() * 3);
      const eggDef = getEggForLevelRarity(targetLv, rarityIdx);
      const petDef = PET_MAP[eggDef.petId];
      if (petDef) {
        const mut: PetMutation = slice.kind === 'mythic_pet' ? 'Rainbow' : Math.random() < 0.3 ? 'Golden' : 'Normal';
        const size: EggSize = slice.kind === 'mythic_pet' ? 'Giant' : 'Normal';
        prof.pets.push({
          uid: `pet_wh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          petId: petDef.id,
          nickname: petDef.name,
          level: 1,
          size,
          mutation: mut,
          placedInBase: prof.pets.filter((p) => p.placedInBase).length < getMaxBasePetSlots(prof),
          equippedFollower: false,
        });
        recordDiscoveredPet(prof, petDef.id);
        rewardSummary = `JACKPOT! ${size} ${mut !== 'Normal' ? `${mut} ` : ''}${petDef.name}!`;
      }
    }

    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    sendMsg(ws, {
      type: 'wheel_result',
      sliceIndex: slice.index,
      label: slice.label,
      rewardSummary,
      color: slice.color,
    });
    sendMsg(ws, { type: 'event', kind: slice.kind === 'nothing' ? 'error' : 'daily', message: `Daily Wheel: ${rewardSummary}` });
    return;
  }

  // ── BOSS WEAPON ARMORY (BUY & EQUIP BOSS-KILLING WEAPONS) ──
  if (msg.type === 'buy_weapon') {
    const wpn = WEAPON_MAP[String(msg.weaponId || '')];
    if (!wpn) return;
    if (prof.ownedWeapons.includes(wpn.id)) {
      prof.equippedWeaponId = wpn.id;
      syncPlayerStateFromProfile(lp, prof);
      scheduleSaveProfiles();
      sendMsg(ws, { type: 'profile_sync', profile: prof });
      sendMsg(ws, { type: 'event', kind: 'info', message: `Equipped ${wpn.name}!` });
      return;
    }
    if (prof.money < wpn.cost) {
      sendMsg(ws, { type: 'event', kind: 'error', message: `Need ${formatMoney(wpn.cost)} to buy ${wpn.name}!` });
      return;
    }
    prof.money -= wpn.cost;
    prof.ownedWeapons.push(wpn.id);
    prof.equippedWeaponId = wpn.id;
    prof.quests.upgradesBought += 1;
    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    broadcastToLobby(lobby, {
      type: 'event',
      kind: 'unlocked',
      message: `${prof.name} forged & equipped ${wpn.name} (${formatMoney(wpn.damage).replace('$', '')} Boss DMG)!`,
    });
    return;
  }

  if (msg.type === 'equip_weapon') {
    if (msg.weaponId === null) {
      prof.equippedWeaponId = null;
    } else if (prof.ownedWeapons.includes(msg.weaponId)) {
      prof.equippedWeaponId = msg.weaponId;
    } else {
      return;
    }
    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    return;
  }

  // MOVEMENT (All 50 levels + Expanded Start Sanctuary + Anti-Teleport Speed Check + Opaque Barrier Enforcement)
  if (msg.type === 'move') {
    const now = Date.now();
    if (now < lp.knockdownUntil && !isPlayerInvincibleAdmin(sess.playerId)) return;

    const allowNoclip = sess.isSuperAdmin && sess.god.noclip;
    const allowFly = sess.isSuperAdmin && sess.god.fly;
    const minAllowedZ = allowNoclip
      ? ARENA_NORTH_WALL_Z - 20
      : lobby.eggResetWave.active
      ? SAFE_ZONE_Z + 1.2
      : ARENA_NORTH_WALL_Z + 2.5;
    let nextZ = Math.max(minAllowedZ, Math.min(START_BACK_Z - 1.5, Number(msg.z) || 48));
    const hwAtZ = getArenaHalfWidthAtZ(nextZ);
    const maxPlayX = allowNoclip ? hwAtZ + 20 : hwAtZ - 1.0;
    let nextX = Math.max(-maxPlayX, Math.min(maxPlayX, Number(msg.x) || 0));

    // Anti-Teleport / Speed-Hack Validation (prevents hacked clients jumping straight to Lv.50 & back in 1 packet)
    if (!sess.isSuperAdmin && sess.lastMoveAt > 0) {
      const moveDt = Math.max(0.05, Math.min(2.0, (now - sess.lastMoveAt) / 1000));
      const maxRunSpeed = getPlayerRunSpeed(prof) * 1.65; // generous sprint + lag margin
      const maxAllowedStep = Math.max(16, maxRunSpeed * moveDt * 2.2 + 8);
      const stepDist = Math.hypot(nextX - lp.x, nextZ - lp.z);
      if (stepDist > maxAllowedStep) {
        const scale = maxAllowedStep / stepDist;
        nextX = lp.x + (nextX - lp.x) * scale;
        nextZ = lp.z + (nextZ - lp.z) * scale;
      }
    }
    sess.lastMoveAt = now;

    // Enforce Opaque Reset Layer boundary strictly
    if (lobby.eggResetWave.active && nextZ < SAFE_ZONE_Z + 1.0 && !allowNoclip) {
      nextZ = SAFE_ZONE_Z + 1.2;
    }

    lp.x = nextX;
    lp.y = Math.max(0, Math.min(allowFly ? 95 : 25, Number(msg.y) || 0));
    lp.z = nextZ;
    lp.yaw = Number(msg.yaw) || 0;
    lp.anim = msg.anim || 'idle';
    lp.onTreadmillTier = typeof msg.onTreadmillTier === 'number' ? msg.onTreadmillTier : null;
    lp.currentLevel = getLevelAtZ(lp.z);
    if (lp.z >= SAFE_ZONE_Z) {
      lp.maxHp = lp.maxHp ?? 100;
      lp.hp = lp.maxHp;
    }

    if (lp.currentLevel >= 1 && lp.currentLevel <= TOTAL_LEVELS) {
      if (lp.currentLevel > prof.stats.maxLevelReached) {
        prof.stats.maxLevelReached = lp.currentLevel;
        scheduleSaveProfiles();
      }
      ensureLevelSim(lobby, lp.currentLevel);
      if (lp.currentLevel < TOTAL_LEVELS) ensureLevelSim(lobby, lp.currentLevel + 1);
    }

    // Automatically awaken ANIMUS WITCH HUNTER when any player crosses into the Final Challenge Sanctum beyond Level 50
    if (lp.z <= FINAL_BOSS_GATE_Z + 4 && !lobby.finalBoss.active && lobby.finalBoss.phase === 'dormant') {
      startFinalBossEncounter(lobby, lp.name, false);
    }
    return;
  }

  // STEAL EGG FROM SLEEPING BOSS'S 7-EGG DISPLAY
  if (msg.type === 'steal_nest') {
    if (lobby.eggResetWave.active && !sess.isSuperAdmin) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Opaque Reset Layer is active — wait for new eggs to spawn!' });
      return;
    }
    if (Date.now() < lp.knockdownUntil && !isPlayerInvincibleAdmin(sess.playerId)) return;
    const cap = getCarryCapacity(prof);
    if (lp.carriedEggs.length >= cap) {
      sendMsg(ws, { type: 'event', kind: 'error', message: `Hands full (${cap}/${cap})! Deliver to your Start Base first.` });
      return;
    }

    let foundSim: LevelSimState | null = null;
    let foundNest: WorldNestState | null = null;
    for (const sim of lobby.levels.values()) {
      const n = sim.nests.find((x) => x.id === msg.nestId);
      if (n) {
        foundSim = sim;
        foundNest = n;
        break;
      }
    }
    if (!foundSim || !foundNest) return;

    if (!foundNest.eggId || foundNest.stolenByPlayerId) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'That egg was already stolen!' });
      return;
    }

    const dist = Math.hypot(lp.x - foundNest.x, lp.z - foundNest.z);
    if (dist > 6.8 && !sess.isSuperAdmin) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Move closer to the egg nest to steal it!' });
      return;
    }

    const eggDef = EGG_MAP[foundNest.eggId];
    if (!eggDef) return;

    const stolenEggId = foundNest.eggId;
    const stolenSize = foundNest.eggSize;

    foundNest.eggId = null;
    foundNest.stolenByPlayerId = lp.playerId;
    foundNest.respawnAt = 0;

    lp.carriedEggs.push({
      eggId: stolenEggId,
      eggSize: stolenSize,
      levelId: foundNest.levelId,
      stolenFromNestId: foundNest.id,
      bossId: foundSim.boss.id,
    });

    prof.quests.eggsStolen += 1;
    prof.missions.dailyEggsStolen += 1;
    prof.missions.weeklyEggsStolen += 1;
    scheduleSaveProfiles();

    const boss = foundSim.boss;
    const bossDef = BOSS_MAP[boss.id];
    const bossIsDefeated = Boolean(boss.defeatedUntil && Date.now() < boss.defeatedUntil);
    if (!bossIsDefeated && !isPlayerInvisibleAdmin(lp.playerId)) {
      boss.targetPlayerId = lp.playerId;
      boss.stolenNestId = foundNest.id;
      if (boss.state === 'sleep' || boss.state === 'return') {
        boss.state = 'wakeup';
        boss.stateTimer = 0.15;
      }
    }

    broadcastToLobby(
      lobby,
      {
        type: 'event',
        kind: 'stolen',
        message: `${lp.name} stole a ${stolenSize} ${eggDef.name}! ${bossDef.name} WOKE UP!`,
        payload: {
          playerId: lp.playerId,
          eggId: stolenEggId,
          eggSize: stolenSize,
          rarity: eggDef.rarity,
          bossId: boss.id,
          bossName: bossDef.name,
          roarPitchHz: bossDef.roarPitchHz,
          bossX: boss.x,
          bossZ: boss.z,
        },
      },
      { skipIfInvisibleActorId: lp.playerId }
    );
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    return;
  }

  // RAID RIVAL UNSHIELDED BASE (SUNDAY ONLY — BLOCKED MON–SAT; PETS CAN NEVER BE STOLEN!)
  if (msg.type === 'steal_rival_egg') {
    const isSunday = new Date().getDay() === 0;
    if (!isSunday) {
      sendMsg(ws, {
        type: 'event',
        kind: 'error',
        message: 'Rival base stealing is disabled Monday–Saturday! You can only raid rival eggs on Sunday. Pets can never be stolen.',
      });
      return;
    }
    const cap = getCarryCapacity(prof);
    if (lp.carriedEggs.length >= cap) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Hands full! Deposit at your base first.' });
      return;
    }
    const target = lobby.players.get(msg.targetPlayerId);
    const targetProf = target ? profiles.get(target.playerId) : null;
    if (!target || !targetProf || target.playerId === lp.playerId || isPlayerInvisibleAdmin(target.playerId)) return;
    // Server-enforced proximity guard (prevents remote raiding from across the map!)
    const targetBase = BASE_ANCHORS[target.baseIndex];
    if (targetBase && Math.hypot(lp.x - targetBase.x, lp.z - targetBase.z) > 16 && !sess.isSuperAdmin) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Walk up to the rival base to raid an incubating egg!' });
      return;
    }
    if (Date.now() < target.gateShieldUntil) {
      sendMsg(ws, { type: 'event', kind: 'error', message: `${target.name}'s Security Gate Shield is active!` });
      return;
    }
    const slot = targetProf.hatchSlots[msg.slotIndex];
    if (!slot || !slot.eggId || slot.ready) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Only incubating eggs can be raided on Sunday — pets can never be stolen!' });
      return;
    }

    const eggDef = EGG_MAP[slot.eggId];
    const stolenSize = slot.eggSize || 'Normal';
    lp.carriedEggs.push({
      eggId: slot.eggId,
      eggSize: stolenSize,
      levelId: eggDef?.levelId ?? 1,
      stolenFromNestId: '',
      bossId: '',
      stolenFromPlayerId: target.playerId,
    });
    Object.assign(slot, createEmptyHatchSlot(slot.slotIndex));

    syncPlayerStateFromProfile(target, targetProf);
    scheduleSaveProfiles();
    sendMsg(playerSockets.get(target.playerId), { type: 'profile_sync', profile: targetProf });
    broadcastToLobby(
      lobby,
      {
        type: 'event',
        kind: 'raid',
        message: `${lp.name} raided a ${stolenSize} ${eggDef?.name ?? 'Egg'} from ${target.name}'s base (Sunday Raid Day)!`,
        payload: { playerId: lp.playerId },
      },
      { skipIfInvisibleActorId: lp.playerId }
    );
    return;
  }

  // PLANT CARRIED EGG ANYWHERE INSIDE PERSONAL BASE
  if (msg.type === 'deposit_egg') {
    if (lp.carriedEggs.length === 0) return;
    const myBase = BASE_ANCHORS[lp.baseIndex];
    if (Math.hypot(lp.x - myBase.x, lp.z - myBase.z) > 18 && !sess.isSuperAdmin) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Return to your personal Start Base to plant eggs!' });
      return;
    }

    ensureHatchSlots(prof);
    let slot =
      typeof msg.slotIndex === 'number'
        ? prof.hatchSlots[msg.slotIndex]
        : prof.hatchSlots.find((s) => !s.eggId);
    if (!slot || slot.eggId) slot = prof.hatchSlots.find((s) => !s.eggId);
    if (!slot) {
      sendMsg(ws, {
        type: 'event',
        kind: 'error',
        message: 'All base egg planting spots are full! Upgrade Base Expansion or hatch ready eggs.',
      });
      return;
    }

    const carried = lp.carriedEggs.shift()!;
    const eggDef = EGG_MAP[carried.eggId];
    if (!eggDef) return;

    const baseLevel = 1 + prof.upgrades.baseExpansion;
    const desiredX =
      typeof msg.x === 'number' && Number.isFinite(msg.x) ? msg.x : lp.x + Math.sin(lp.yaw) * 1.4;
    const desiredZ =
      typeof msg.z === 'number' && Number.isFinite(msg.z) ? msg.z : lp.z + Math.cos(lp.yaw) * 1.4;

    let planted = clampToBase(desiredX, desiredZ, lp.baseIndex, baseLevel);
    const occupied = prof.hatchSlots
      .filter((s) => s.eggId && s.slotIndex !== slot.slotIndex)
      .map((s) => getSlotWorldPos(lp.baseIndex, s));
    const isTooClose = (wx: number, wz: number) =>
      occupied.some((o) => Math.hypot(o.x - wx, o.z - wz) < 1.15);

    if (isTooClose(planted.x, planted.z)) {
      for (let attempt = 1; attempt <= 16; attempt++) {
        const ang = attempt * 1.15;
        const rad = 1.25 + Math.floor(attempt / 6) * 0.9;
        const cand = clampToBase(
          planted.x + Math.cos(ang) * rad,
          planted.z + Math.sin(ang) * rad,
          lp.baseIndex,
          baseLevel
        );
        if (!isTooClose(cand.x, cand.z)) {
          planted = cand;
          break;
        }
      }
    }

    if (carried.stolenFromNestId) {
      const sim = lobby.levels.get(carried.levelId);
      const nest = sim?.nests.find((n) => n.id === carried.stolenFromNestId);
      if (nest && nest.stolenByPlayerId === lp.playerId) {
        nest.stolenByPlayerId = null;
        nest.respawnAt = Date.now() + (activeSpecialEvent?.id === 'rare_egg_hunt' ? 3500 : 6500);
      }
      if (sim && sim.boss.targetPlayerId === lp.playerId) {
        sim.boss.targetPlayerId = null;
        sim.boss.stolenNestId = null;
        sim.boss.state = 'return';
      }
    }

    const baseDur = rollHatchDurationSeconds(eggDef.rarity, prof.upgrades.hatchSpeed);
    const durationSec =
      activeSpecialEvent?.id === 'rare_egg_hunt' ? Math.max(5, Math.round(baseDur * 0.75)) : baseDur;
    const now = Date.now();
    slot.eggId = carried.eggId;
    slot.eggSize = carried.eggSize;
    slot.startedAt = now;
    slot.hatchAt = now + durationSec * 1000;
    slot.totalDurationSec = durationSec;
    slot.ready = false;
    slot.plantedX = planted.localX;
    slot.plantedZ = planted.localZ;

    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    sendMsg(ws, {
      type: 'event',
      kind: 'info',
      message: `Planted ${carried.eggSize} ${eggDef.name} in your base (${durationSec}s hatch timer).`,
    });
    return;
  }

  // HATCH READY EGG
  if (msg.type === 'hatch_slot') {
    const slotIdx = Math.floor(Number(msg.slotIndex));
    if (!Number.isFinite(slotIdx) || slotIdx < 0) return;
    if (isSlotLockedInTrade(lobby, lp.playerId, slotIdx)) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Cannot hatch an egg currently offered in an active trade!' });
      return;
    }
    const slot = prof.hatchSlots[slotIdx];
    if (!slot || !slot.eggId) return;
    const now = Date.now();
    if (!slot.ready && slot.hatchAt && now < slot.hatchAt) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Egg is still incubating!' });
      return;
    }

    const eggDef = EGG_MAP[slot.eggId];
    const petDef = eggDef ? PET_MAP[eggDef.petId] : null;
    if (!eggDef || !petDef) return;

    const eggSize = slot.eggSize || 'Normal';
    const mutation = rollPetMutation(prof.rebirths, activeSpecialEvent?.id ?? null);
    const basePlacedCount = prof.pets.filter((p) => p.placedInBase).length;
    const autoPlace = basePlacedCount < getMaxBasePetSlots(prof);

    const newPet: OwnedPet = {
      uid: `pet_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      petId: petDef.id,
      nickname: petDef.name,
      level: 1,
      size: eggSize,
      mutation,
      placedInBase: autoPlace,
      equippedFollower: false,
    };

    prof.pets.push(newPet);
    recordDiscoveredPet(prof, petDef.id);
    prof.quests.eggsHatched += 1;
    prof.missions.dailyEggsHatched += 1;
    prof.missions.weeklyEggsHatched += 1;
    const tierIdx = RARITY_STYLE[petDef.rarity].tierIndex;
    if (tierIdx >= 2) prof.missions.weeklyRarePlusHatched += 1;
    if (tierIdx >= 5) prof.stats.legendaryPlusHatched += 1;

    Object.assign(slot, createEmptyHatchSlot(slot.slotIndex));

    const petIncome = getPetIncome(newPet);
    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();

    sendMsg(ws, { type: 'profile_sync', profile: prof });
    broadcastToLobby(
      lobby,
      {
        type: 'event',
        kind: 'hatched',
        message: `${prof.name} hatched a ${eggSize} ${mutation !== 'Normal' ? `${mutation} ` : ''}${petDef.name} (${petDef.rarity}, +${formatMoney(petIncome)}/s)!`,
        payload: {
          playerId: prof.playerId,
          petId: petDef.id,
          petName: petDef.name,
          rarity: petDef.rarity,
          size: eggSize,
          mutation,
          levelId: petDef.levelId,
          incomePerSec: petIncome,
        },
      },
      { skipIfInvisibleActorId: prof.playerId }
    );
    return;
  }

  // COLLECT VAULT MONEY
  if (msg.type === 'collect_vault') {
    if (prof.vaultMoney <= 0) return;
    const gained = prof.vaultMoney;
    prof.money += gained;
    prof.vaultMoney = 0;
    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    sendMsg(ws, { type: 'event', kind: 'info', message: `Collected ${formatMoney(gained)} from your vault!` });
    return;
  }

  // ACTIVATE BASE SECURITY GATE SHIELD
  if (msg.type === 'activate_gate') {
    const durSec = 45 + prof.upgrades.securityGate * 18;
    lp.gateShieldUntil = Date.now() + durSec * 1000;
    sendMsg(ws, { type: 'event', kind: 'info', message: `Security Gate Shield active for ${durSec}s!` });
    return;
  }

  // TREADMILL TRAINING (SERVER-VALIDATED PROXIMITY TO TREADMILL PAD!)
  if (msg.type === 'train_treadmill') {
    const now = Date.now();
    if (now - sess.lastTrainAt < 420) return;
    sess.lastTrainAt = now;

    const tier = Math.max(1, Math.min(5, Math.floor(msg.tier)));
    if (tier > prof.treadmillTier) {
      sendMsg(ws, { type: 'event', kind: 'error', message: `Unlock Treadmill Tier ${tier} first!` });
      return;
    }
    const pad = TREADMILL_PADS.find((p) => p.tier === tier);
    if (pad && Math.hypot(lp.x - pad.x, lp.z - pad.z) > 6.5 && !sess.isSuperAdmin) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Stand on the Treadmill pad in the West Training Bay to train!' });
      return;
    }
    const tm = getTreadmillDef(tier);
    const pts = Math.max(1, Math.round(tm.pointsPerSec * 0.5));
    prof.trainingPoints += pts;
    prof.missions.dailyTreadmillTicks += 1;
    prof.stats.treadmillSeconds += 1;
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    return;
  }

  // BUY TREADMILL
  if (msg.type === 'buy_treadmill') {
    const tier = Math.max(2, Math.min(5, Math.floor(msg.tier)));
    if (tier <= prof.treadmillTier) return;
    if (tier !== prof.treadmillTier + 1) {
      sendMsg(ws, { type: 'event', kind: 'error', message: `Unlock Treadmill Tier ${prof.treadmillTier + 1} first!` });
      return;
    }
    const tm = getTreadmillDef(tier);
    if (prof.money < tm.unlockCost) {
      sendMsg(ws, { type: 'event', kind: 'error', message: `Need ${formatMoney(tm.unlockCost)} for ${tm.name}.` });
      return;
    }
    prof.money -= tm.unlockCost;
    prof.treadmillTier = tier;
    prof.quests.upgradesBought += 1;
    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    sendMsg(ws, { type: 'event', kind: 'unlocked', message: `Unlocked ${tm.name} (+${tm.pointsPerSec} Training Pts/s)!` });
    return;
  }

  // BUY & EQUIP TRAIL
  if (msg.type === 'buy_trail') {
    const trail = TRAIL_MAP[msg.trailId];
    if (!trail) return;
    if (prof.ownedTrails.includes(trail.id)) {
      prof.equippedTrailId = trail.id;
      syncPlayerStateFromProfile(lp, prof);
      scheduleSaveProfiles();
      sendMsg(ws, { type: 'profile_sync', profile: prof });
      return;
    }
    if (prof.money < trail.cost) {
      sendMsg(ws, { type: 'event', kind: 'error', message: `Need ${formatMoney(trail.cost)} for ${trail.name}.` });
      return;
    }
    prof.money -= trail.cost;
    prof.ownedTrails.push(trail.id);
    prof.equippedTrailId = trail.id;
    prof.quests.upgradesBought += 1;
    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    sendMsg(ws, { type: 'event', kind: 'unlocked', message: `Purchased & equipped ${trail.name} (${trail.durationLabel})!` });
    return;
  }

  if (msg.type === 'equip_trail') {
    if (msg.trailId === null) prof.equippedTrailId = null;
    else if (prof.ownedTrails.includes(msg.trailId)) prof.equippedTrailId = msg.trailId;
    else return;
    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    return;
  }

  // BUY UPGRADE
  if (msg.type === 'buy_upgrade') {
    const u = UPGRADE_MAP[msg.upgrade];
    if (!u) return;
    const cur = prof.upgrades[u.key];
    if (cur >= u.maxLevel) return;
    const cost = u.getCost(cur);
    if (prof.money < cost) {
      sendMsg(ws, { type: 'event', kind: 'error', message: `Need ${formatMoney(cost)} for ${u.title}.` });
      return;
    }
    if (u.key === 'treadmill') {
      const tpCost = getTreadmillTrainingPointsCost(cur);
      if (prof.trainingPoints < tpCost) {
        sendMsg(ws, {
          type: 'event',
          kind: 'error',
          message: `Need ${tpCost} Training Points (run on a Treadmill near your base!).`,
        });
        return;
      }
      prof.trainingPoints -= tpCost;
    }
    prof.money -= cost;
    prof.upgrades[u.key] = cur + 1;
    prof.quests.upgradesBought += 1;
    ensureHatchSlots(prof);
    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    sendMsg(ws, { type: 'event', kind: 'unlocked', message: `${u.title} upgraded to Lv.${cur + 1}!` });
    return;
  }

  if (msg.type === 'unlock_level') {
    prof.unlockedLevel = TOTAL_LEVELS;
    sendMsg(ws, { type: 'event', kind: 'info', message: 'All 50 areas are already unlocked and open!' });
    return;
  }

  // CLAIM LEVEL 50 GOLDEN FINISH TROPHY (REQUIRES REAL PROGRESSION — CANNOT BE CHEESED AT $0)
  if (msg.type === 'claim_finish') {
    if (prof.completedLevel50) return;
    if ((Math.hypot(lp.x - FINISH_TROPHY_POS.x, lp.z - FINISH_TROPHY_POS.z) > 15 || lp.z > FINISH_START_Z + 6) && !sess.isSuperAdmin) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Run to the Golden Trophy at the end of Level 50!' });
      return;
    }
    if (
      !sess.isSuperAdmin &&
      (prof.quests.eggsStolen < 10 || prof.quests.eggsHatched < 5 || prof.upgrades.speed < 10)
    ) {
      sendMsg(ws, {
        type: 'event',
        kind: 'error',
        message: `Prove your grind first! Need 10+ stolen eggs (${prof.quests.eggsStolen}/10), 5+ hatched pets (${prof.quests.eggsHatched}/5), and Running Speed Lv.10+ (Lv.${prof.upgrades.speed}/10).`,
      });
      return;
    }
    prof.completedLevel50 = true;
    const trophyReward = 50_000_000;
    prof.money += trophyReward;
    prof.totalEarned += trophyReward;
    const omegaPet = PET_MAP['pet_l50_divine'];
    if (omegaPet) {
      prof.pets.push({
        uid: `pet_champ_${Date.now().toString(36)}`,
        petId: omegaPet.id,
        nickname: `Champion ${omegaPet.name}`,
        level: 5,
        size: 'Mega',
        mutation: 'Cosmic',
        placedInBase: prof.pets.filter((p) => p.placedInBase).length < getMaxBasePetSlots(prof),
        equippedFollower: false,
      });
      recordDiscoveredPet(prof, omegaPet.id);
    }
    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    broadcastToLobby(
      lobby,
      {
        type: 'event',
        kind: 'finish',
        message: `${prof.name} CONQUERED ALL 50 LEVELS! Walk north into the Sanctum to face ANIMUS WITCH HUNTER!`,
      },
      { skipIfInvisibleActorId: prof.playerId }
    );
    sendMsg(ws, {
      type: 'final_boss_announcement',
      title: 'YOU HAVE REACHED THE FINAL CHALLENGE',
      subtitle: 'Step through the Obsidian Gate just north of the Trophy to confront ANIMUS WITCH HUNTER!',
      kind: 'challenge',
    });
    return;
  }

  // PET INVENTORY MANAGEMENT
  if (msg.type === 'pet_action') {
    const idx = prof.pets.findIndex((p) => p.uid === msg.petUid);
    if (idx === -1) return;
    const pet = prof.pets[idx];
    const def = PET_MAP[pet.petId];
    if (!def) return;

    if (msg.action === 'toggle_base') {
      if (pet.placedInBase) {
        pet.placedInBase = false;
      } else {
        const maxPets = getMaxBasePetSlots(prof);
        if (prof.pets.filter((p) => p.placedInBase).length >= maxPets) {
          const nextSlotCost = UPGRADE_MAP.petSlots.getCost(prof.upgrades.petSlots);
          sendMsg(ws, {
            type: 'event',
            kind: 'error',
            message: `Max ${maxPets} pets placed in base! Buy +1 Pet Slot (${formatMoney(nextSlotCost)}) to place more.`,
          });
          return;
        }
        pet.placedInBase = true;
      }
    } else if (msg.action === 'toggle_follow') {
      pet.equippedFollower = false;
      sendMsg(ws, {
        type: 'event',
        kind: 'info',
        message: 'Pets stay safely inside your personal Base box and generate money automatically!',
      });
      return;
    } else if (msg.action === 'level_up') {
      const cost = getPetLevelUpCost(pet);
      if (prof.money < cost) {
        sendMsg(ws, { type: 'event', kind: 'error', message: `Need ${formatMoney(cost)} to level up ${pet.nickname}.` });
        return;
      }
      prof.money -= cost;
      pet.level += 1;
    } else if (msg.action === 'sell') {
      if (isPetLockedInTrade(lobby, lp.playerId, pet.uid)) {
        sendMsg(ws, { type: 'event', kind: 'error', message: 'Cannot sell a pet currently locked in an active trade!' });
        return;
      }
      const sellVal = Math.round(def.sellValue * (1 + (pet.level - 1) * 0.4));
      prof.money += sellVal;
      prof.pets.splice(idx, 1);
    } else if (msg.action === 'rename' && msg.nickname) {
      const clean = sanitizeName(msg.nickname);
      if (clean) pet.nickname = clean;
    }

    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    return;
  }

  // PET MERGING & CRAFTING STATION (COMBINE 3 IDENTICAL SPECIES + MUTATION -> NEXT MUTATION TIER!)
  if (msg.type === 'craft_pets') {
    const uniqueUids = [...new Set(Array.isArray(msg.petUids) ? msg.petUids.map(String) : [])];
    if (uniqueUids.length !== 3) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Select exactly 3 matching duplicate pets to merge!' });
      return;
    }
    if (uniqueUids.some((uid) => isPetLockedInTrade(lobby, lp.playerId, uid))) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Cannot craft pets currently offered in an active trade!' });
      return;
    }
    const chosen = uniqueUids.map((uid) => prof.pets.find((p) => p.uid === uid)).filter(Boolean) as OwnedPet[];
    if (chosen.length !== 3) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'One or more selected pets are no longer in your inventory.' });
      return;
    }
    const basePet = chosen[0];
    const sameSpec = chosen.every((p) => p.petId === basePet.petId && p.mutation === basePet.mutation);
    if (!sameSpec) {
      sendMsg(ws, {
        type: 'event',
        kind: 'error',
        message: 'All 3 pets must be the exact same species and mutation to craft!',
      });
      return;
    }
    const nextMut = getNextCraftMutation(basePet.mutation);
    if (!nextMut) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Void mutation is already the highest crafting tier!' });
      return;
    }
    const def = PET_MAP[basePet.petId];
    if (!def) return;
    const cost = getCraftCost(def, nextMut);
    if (prof.money < cost) {
      sendMsg(ws, { type: 'event', kind: 'error', message: `Need ${formatMoney(cost)} to forge ${nextMut} ${def.name}.` });
      return;
    }

    // Preserve highest size & highest level + 1
    const bestSize = chosen.reduce<EggSize>(
      (best, p) => (EGG_SIZE_ORDER.indexOf(p.size) > EGG_SIZE_ORDER.indexOf(best) ? p.size : best),
      'Tiny'
    );
    const bestLevel = Math.max(...chosen.map((p) => p.level)) + 1;
    const wasPlaced = chosen.some((p) => p.placedInBase);

    prof.money -= cost;
    const uidSet = new Set(uniqueUids);
    prof.pets = prof.pets.filter((p) => !uidSet.has(p.uid));

    const forged: OwnedPet = {
      uid: `pet_fg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      petId: def.id,
      nickname: `${nextMut} ${def.name}`,
      level: bestLevel,
      size: bestSize,
      mutation: nextMut,
      placedInBase: wasPlaced && prof.pets.filter((p) => p.placedInBase).length < getMaxBasePetSlots(prof),
      equippedFollower: false,
    };
    prof.pets.push(forged);
    prof.stats.craftsDone += 1;
    prof.missions.weeklyCraftsDone += 1;

    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    sendMsg(ws, {
      type: 'event',
      kind: 'crafted',
      message: `FORGED ${forged.size} ${nextMut} ${def.name} Lv.${forged.level} (+${formatMoney(getPetIncome(forged))}/s)!`,
      payload: { petUid: forged.uid, mutation: nextMut },
    });
    return;
  }

  // DAILY REWARDS (LOGIN STREAK + WEEKLY MILESTONE)
  if (msg.type === 'claim_daily_reward') {
    const today = getUtcDateKey();
    if (prof.dailyRewards.lastClaimDate === today) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Daily reward already claimed today! Come back tomorrow.' });
      return;
    }
    const yesterday = getUtcDateKey(Date.now() - 86_400_000);
    const nextStreak =
      prof.dailyRewards.lastClaimDate === yesterday ? (prof.dailyRewards.streak % 7) + 1 : 1;
    const tier = DAILY_REWARDS[nextStreak - 1] ?? DAILY_REWARDS[0];

    prof.dailyRewards.streak = nextStreak;
    prof.dailyRewards.lastClaimDate = today;
    prof.dailyRewards.totalClaims += 1;
    prof.money += tier.coins;
    prof.totalEarned += tier.coins;
    prof.trainingPoints += tier.trainingPoints;

    if (tier.bonusPetId && PET_MAP[tier.bonusPetId]) {
      const pDef = PET_MAP[tier.bonusPetId];
      prof.pets.push({
        uid: `pet_dy_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        petId: pDef.id,
        nickname: pDef.name,
        level: 1,
        size: 'Large',
        mutation: tier.bonusMutation ?? 'Golden',
        placedInBase: prof.pets.filter((p) => p.placedInBase).length < getMaxBasePetSlots(prof),
        equippedFollower: false,
      });
      recordDiscoveredPet(prof, pDef.id);
    }

    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    sendMsg(ws, {
      type: 'event',
      kind: 'daily',
      message: `Claimed ${tier.title}: ${tier.description}!`,
    });
    return;
  }

  // DAILY & WEEKLY MISSIONS
  if (msg.type === 'claim_mission') {
    ensureMissionRollover(prof);
    const m = MISSIONS.find((x) => x.id === msg.missionId);
    if (!m || prof.missions.claimedMissionIds.includes(m.id)) return;
    if (prof.missions[m.metric] < m.target) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Mission not yet complete!' });
      return;
    }
    prof.missions.claimedMissionIds.push(m.id);
    prof.money += m.rewardCoins;
    prof.totalEarned += m.rewardCoins;
    prof.trainingPoints += m.rewardTp;
    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    sendMsg(ws, {
      type: 'event',
      kind: 'mission',
      message: `Mission "${m.title}" claimed (+${formatMoney(m.rewardCoins)} & +${m.rewardTp} TP)!`,
    });
    return;
  }

  // ACHIEVEMENTS
  if (msg.type === 'claim_achievement') {
    const ach = ACHIEVEMENTS.find((x) => x.id === msg.achievementId);
    if (!ach || prof.claimedAchievements.includes(ach.id)) return;
    const status = ach.check(prof);
    if (!status.done) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Achievement requirement not yet met!' });
      return;
    }
    prof.claimedAchievements.push(ach.id);
    prof.money += ach.rewardCoins;
    prof.totalEarned += ach.rewardCoins;
    prof.trainingPoints += ach.rewardTp;
    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    sendMsg(ws, {
      type: 'event',
      kind: 'achievement',
      message: `Achievement Unlocked: ${ach.title} (+${formatMoney(ach.rewardCoins)} & +${ach.rewardTp} TP)!`,
    });
    return;
  }

  // HIDDEN TREASURE CHESTS & SECRET DISCOVERIES
  if (msg.type === 'open_chest') {
    const match = /^chest_l(\d+)$/.exec(String(msg.chestId || ''));
    if (!match) return;
    const levelId = Math.max(1, Math.min(TOTAL_LEVELS, Number(match[1])));
    const chest = getLevelTreasureChest(levelId);
    if (prof.openedChests.includes(chest.id)) {
      sendMsg(ws, { type: 'event', kind: 'info', message: `You already claimed the Level ${levelId} Secret Treasure!` });
      return;
    }
    if (Math.hypot(lp.x - chest.x, lp.z - chest.z) > 7.5 && !sess.isSuperAdmin) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Move closer to open the Secret Treasure Chest!' });
      return;
    }
    if (prof.discoveredPetIds.length < chest.requiredDiscoveredPets && !sess.isSuperAdmin) {
      sendMsg(ws, {
        type: 'event',
        kind: 'error',
        message: `Requires ${chest.requiredDiscoveredPets} discovered pets in Collection Index to unlock!`,
      });
      return;
    }
    // Loophole patch: require legitimate progression for Lv.4+ chests so $0 runners cannot sprint for free billions!
    const reqEggs = levelId >= 4 ? Math.min(35, levelId) : 0;
    const reqSpeed = levelId >= 4 ? Math.min(25, Math.floor((levelId - 1) * 0.5)) : 0;
    if (!sess.isSuperAdmin && (prof.quests.eggsStolen < reqEggs || prof.upgrades.speed < reqSpeed)) {
      sendMsg(ws, {
        type: 'event',
        kind: 'error',
        message: `Lv.${levelId} Secret Chest requires ${reqEggs} stolen eggs (${prof.quests.eggsStolen}/${reqEggs}) & Speed Lv.${reqSpeed} (Lv.${prof.upgrades.speed})!`,
      });
      return;
    }

    prof.openedChests.push(chest.id);
    prof.stats.chestsOpened += 1;
    const coins = Math.round(900 * Math.pow(1.75, Math.min(20, levelId - 1)));
    const tp = Math.round((35 + levelId * 18) * (activeSpecialEvent?.id === 'meteor_shower' ? 2.0 : 1.0));
    prof.money += coins;
    prof.totalEarned += coins;
    prof.trainingPoints += tp;

    let bonusNote = '';
    if (chest.secretType === 'ancient_shrine') {
      const rarityIdx = Math.min(6, 3 + (levelId % 3));
      const bonusEgg = getEggForLevelRarity(levelId, rarityIdx);
      const bonusPet = PET_MAP[bonusEgg.petId];
      if (bonusPet) {
        const mut = rollPetMutation(prof.rebirths + 2, activeSpecialEvent?.id ?? null);
        prof.pets.push({
          uid: `pet_ch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          petId: bonusPet.id,
          nickname: bonusPet.name,
          level: 1,
          size: 'Large',
          mutation: mut,
          placedInBase: prof.pets.filter((p) => p.placedInBase).length < getMaxBasePetSlots(prof),
          equippedFollower: false,
        });
        recordDiscoveredPet(prof, bonusPet.id);
        bonusNote = ` + Secret ${mut} ${bonusPet.name}!`;
      }
    }

    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    sendMsg(ws, {
      type: 'event',
      kind: 'chest',
      message: `Secret Discovery Lv.${levelId}: +${formatMoney(coins)} & +${tp} TP${bonusNote}`,
    });
    return;
  }

  // TWO-SIDED ATOMIC TRADING SYSTEM
  if (msg.type === 'trade_request') {
    const target = lobby.players.get(msg.targetPlayerId);
    if (!target || target.playerId === lp.playerId || isPlayerInvisibleAdmin(target.playerId)) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'Target player is not available for trading.' });
      return;
    }
    const existing = [...lobby.trades.values()].find(
      (t) =>
        (t.fromPlayerId === lp.playerId ||
          t.toPlayerId === lp.playerId ||
          t.fromPlayerId === target.playerId ||
          t.toPlayerId === target.playerId) &&
        t.status !== 'completed' &&
        t.status !== 'cancelled'
    );
    if (existing) {
      sendMsg(ws, { type: 'event', kind: 'error', message: 'One of you is already in an active trade.' });
      return;
    }

    const trade: TradeSession = {
      id: `tr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      fromPlayerId: lp.playerId,
      fromName: lp.name,
      toPlayerId: target.playerId,
      toName: target.name,
      status: 'pending',
      offers: {
        [lp.playerId]: { playerId: lp.playerId, petUids: [], hatchSlotIndices: [], accepted: false },
        [target.playerId]: { playerId: target.playerId, petUids: [], hatchSlotIndices: [], accepted: false },
      },
      countdownEndsAt: null,
    };
    lobby.trades.set(trade.id, trade);
    sendMsg(playerSockets.get(target.playerId), {
      type: 'event',
      kind: 'trade',
      message: `${lp.name} sent you a Trade Request! Open the Trading Post to respond.`,
    });
    sendMsg(ws, { type: 'event', kind: 'info', message: `Trade request sent to ${target.name}.` });
    pushLobbyTick(lobby);
    return;
  }

  if (msg.type === 'trade_respond') {
    const trade = lobby.trades.get(msg.tradeId);
    if (!trade || trade.toPlayerId !== lp.playerId || trade.status !== 'pending') return;
    if (msg.accept) {
      trade.status = 'active';
      sendMsg(playerSockets.get(trade.fromPlayerId), {
        type: 'event',
        kind: 'trade',
        message: `${lp.name} accepted your trade request!`,
      });
    } else {
      trade.status = 'cancelled';
      lobby.trades.delete(trade.id);
      sendMsg(playerSockets.get(trade.fromPlayerId), {
        type: 'event',
        kind: 'info',
        message: `${lp.name} declined the trade request.`,
      });
    }
    pushLobbyTick(lobby);
    return;
  }

  if (msg.type === 'trade_update_offer') {
    const trade = lobby.trades.get(msg.tradeId);
    if (!trade || (trade.status !== 'active' && trade.status !== 'countdown')) return;
    const myOffer = trade.offers[lp.playerId];
    if (!myOffer) return;

    const validPets = [...new Set((msg.petUids || []).map(String))]
      .filter((uid) => prof.pets.some((p) => p.uid === uid))
      .slice(0, 6);
    const validSlots = [...new Set((msg.hatchSlotIndices || []).map(Number))]
      .filter((idx) => Boolean(prof.hatchSlots[idx]?.eggId))
      .slice(0, 4);

    myOffer.petUids = validPets;
    myOffer.hatchSlotIndices = validSlots;
    // Reset both approvals whenever either offer changes (scam protection!)
    for (const o of Object.values(trade.offers)) o.accepted = false;
    trade.status = 'active';
    trade.countdownEndsAt = null;
    pushLobbyTick(lobby);
    return;
  }

  if (msg.type === 'trade_toggle_accept') {
    const trade = lobby.trades.get(msg.tradeId);
    if (!trade || (trade.status !== 'active' && trade.status !== 'countdown')) return;
    const myOffer = trade.offers[lp.playerId];
    if (!myOffer) return;
    myOffer.accepted = Boolean(msg.accepted);

    const allAccepted = Object.values(trade.offers).every((o) => o.accepted);
    if (allAccepted) {
      trade.status = 'countdown';
      trade.countdownEndsAt = Date.now() + 3000;
    } else {
      trade.status = 'active';
      trade.countdownEndsAt = null;
    }
    pushLobbyTick(lobby);
    return;
  }

  if (msg.type === 'trade_cancel') {
    const trade = lobby.trades.get(msg.tradeId);
    if (!trade) return;
    if (trade.fromPlayerId !== lp.playerId && trade.toPlayerId !== lp.playerId) return;
    trade.status = 'cancelled';
    lobby.trades.delete(trade.id);
    const otherId = trade.fromPlayerId === lp.playerId ? trade.toPlayerId : trade.fromPlayerId;
    sendMsg(playerSockets.get(otherId), { type: 'event', kind: 'info', message: `${lp.name} cancelled the trade.` });
    pushLobbyTick(lobby);
    return;
  }

  // CHARACTER CUSTOMIZATION (COSMETIC ONLY)
  if (msg.type === 'update_customization') {
    if (msg.name) {
      const clean = sanitizeName(msg.name);
      if (clean) prof.name = clean;
    }
    prof.customization = {
      ...prof.customization,
      ...msg.customization,
    };
    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    return;
  }

  // CLAIM QUEST REWARD
  if (msg.type === 'claim_quest') {
    const q = QUESTS.find((x) => x.id === msg.questId);
    if (!q || prof.quests.claimedIds.includes(q.id)) return;
    if (prof.quests[q.metric] < q.target) return;
    prof.quests.claimedIds.push(q.id);
    prof.money += q.reward;
    prof.totalEarned += q.reward;
    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    sendMsg(ws, { type: 'event', kind: 'unlocked', message: `Quest "${q.title}" claimed (+${formatMoney(q.reward)})!` });
    return;
  }

  // REBIRTH
  if (msg.type === 'rebirth') {
    const req = getRebirthRequirement(prof.rebirths);
    if (prof.money < req.money || prof.stats.maxLevelReached < req.level) {
      sendMsg(ws, {
        type: 'event',
        kind: 'error',
        message: `Need ${formatMoney(req.money)} and Reach Level ${req.level} (current max Lv.${prof.stats.maxLevelReached}) to Rebirth.`,
      });
      return;
    }
    const heirloom = [...prof.pets].sort((a, b) => getPetIncome(b) - getPetIncome(a))[0];
    prof.rebirths += 1;
    prof.money = 0;
    prof.vaultMoney = 0;
    prof.unlockedLevel = TOTAL_LEVELS;
    prof.trainingPoints = 0;
    prof.upgrades = {
      speed: 0,
      treadmill: 0,
      sprintDuration: 0,
      carrySpeed: 0,
      carryCapacity: 0,
      hatchSpeed: 0,
      baseExpansion: 0,
      petSlots: 0,
      incomeMultiplier: 0,
      securityGate: 0,
    };
    prof.hatchSlots = [];
    ensureHatchSlots(prof);
    prof.pets = heirloom ? [{ ...heirloom, placedInBase: true, equippedFollower: false }] : [];

    const anchor = BASE_ANCHORS[lp.baseIndex];
    lp.x = anchor.x;
    lp.y = 0;
    lp.z = anchor.z - 2;
    lp.currentLevel = 0;
    returnPlayerEggsToNests(lobby, lp);

    syncPlayerStateFromProfile(lp, prof);
    scheduleSaveProfiles();
    sendMsg(ws, { type: 'profile_sync', profile: prof });
    broadcastToLobby(
      lobby,
      {
        type: 'event',
        kind: 'rebirth',
        message: `${prof.name} ascended to Rebirth #${prof.rebirths} (+${prof.rebirths * 50}% Permanent Income)!`,
      },
      { skipIfInvisibleActorId: prof.playerId }
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. SUPER ADMIN BACKEND ACTION EXECUTOR (VERIFIED SERVER-SIDE)
// ─────────────────────────────────────────────────────────────────────────────

function findLobbyForPlayer(playerId: string): { lobby: LobbyRoom; lp: LobbyPlayerState } | null {
  for (const lobby of lobbies.values()) {
    const lp = lobby.players.get(playerId);
    if (lp) return { lobby, lp };
  }
  return null;
}

function executeSuperAdminAction(
  claims: VerifiedAdminClaims,
  body: Record<string, unknown>
): { ok: boolean; message: string; data?: Record<string, unknown> } {
  const action = String(body.action || '');
  const actorPlayerId = String(body.actorPlayerId || '');
  const targetPlayerId = String(body.targetPlayerId || actorPlayerId || '');
  const lobbyId = String(body.lobbyId || '');

  const resolveLobby = (): LobbyRoom | null => {
    if (lobbyId && lobbies.has(lobbyId)) return lobbies.get(lobbyId)!;
    if (actorPlayerId) {
      const found = findLobbyForPlayer(actorPlayerId);
      if (found) return found.lobby;
    }
    return [...lobbies.values()][0] ?? null;
  };

  const syncIfOnline = (prof: PlayerProfile) => {
    const found = findLobbyForPlayer(prof.playerId);
    if (found) syncPlayerStateFromProfile(found.lp, prof);
    sendMsg(playerSockets.get(prof.playerId), { type: 'profile_sync', profile: prof });
    scheduleSaveProfiles();
  };

  // 1. MOVEMENT & TELEPORT
  if (action === 'teleport_self') {
    const found = findLobbyForPlayer(actorPlayerId);
    if (!found) return { ok: false, message: 'Join a lobby first to teleport.' };
    let x = Number(body.x ?? 0);
    let y = Number(body.y ?? 0);
    let z = Number(body.z ?? 40);
    if (typeof body.levelId === 'number') {
      const lv = Math.max(0, Math.min(52, Math.floor(body.levelId)));
      if (lv === 0) {
        x = 0;
        z = 40;
      } else if (lv === 51) {
        x = FINISH_TROPHY_POS.x;
        z = FINISH_TROPHY_POS.z + 6;
      } else if (lv === 52) {
        x = FINAL_BOSS_ARENA_CENTER.x;
        z = FINAL_BOSS_GATE_Z - 16;
      } else {
        x = 0;
        z = getLevelGateZ(lv) - 6;
      }
      y = 0;
    }
    found.lp.x = x;
    found.lp.y = y;
    found.lp.z = z;
    found.lp.currentLevel = getLevelAtZ(z);
    if (found.lp.currentLevel >= 1 && found.lp.currentLevel <= TOTAL_LEVELS) {
      ensureLevelSim(found.lobby, found.lp.currentLevel);
    }
    sendMsg(playerSockets.get(actorPlayerId), { type: 'admin_teleport', x, y, z });
    pushLobbyTick(found.lobby);
    appendSecurityLog(claims.email, action, actorPlayerId, `Teleported to (${x}, ${y}, ${z})`);
    return { ok: true, message: `Teleported to (${Math.round(x)}, ${Math.round(y)}, ${Math.round(z)}).` };
  }

  if (action === 'teleport_to_player' || action === 'teleport_player_to_me') {
    const adminLoc = findLobbyForPlayer(actorPlayerId);
    const targetLoc = findLobbyForPlayer(targetPlayerId);
    if (!adminLoc || !targetLoc) return { ok: false, message: 'Both admin and target player must be in a lobby.' };
    if (action === 'teleport_to_player') {
      adminLoc.lp.x = targetLoc.lp.x;
      adminLoc.lp.y = targetLoc.lp.y;
      adminLoc.lp.z = targetLoc.lp.z + 2;
      adminLoc.lp.currentLevel = getLevelAtZ(adminLoc.lp.z);
      sendMsg(playerSockets.get(actorPlayerId), {
        type: 'admin_teleport',
        x: adminLoc.lp.x,
        y: adminLoc.lp.y,
        z: adminLoc.lp.z,
      });
      pushLobbyTick(adminLoc.lobby);
      appendSecurityLog(claims.email, action, targetPlayerId, `Admin warped to ${targetLoc.lp.name}`);
      return { ok: true, message: `Teleported to ${targetLoc.lp.name}.` };
    } else {
      targetLoc.lp.x = adminLoc.lp.x;
      targetLoc.lp.y = adminLoc.lp.y;
      targetLoc.lp.z = adminLoc.lp.z + 2;
      targetLoc.lp.currentLevel = getLevelAtZ(targetLoc.lp.z);
      sendMsg(playerSockets.get(targetPlayerId), {
        type: 'admin_teleport',
        x: targetLoc.lp.x,
        y: targetLoc.lp.y,
        z: targetLoc.lp.z,
      });
      pushLobbyTick(targetLoc.lobby);
      appendSecurityLog(claims.email, action, targetPlayerId, `Summoned ${targetLoc.lp.name}`);
      return { ok: true, message: `Teleported ${targetLoc.lp.name} to your location.` };
    }
  }

  // 2. ECONOMY MANAGEMENT
  if (
    action === 'economy_add' ||
    action === 'economy_remove' ||
    action === 'economy_set' ||
    action === 'economy_unlimited' ||
    action === 'economy_reset'
  ) {
    const prof = profiles.get(targetPlayerId);
    if (!prof) return { ok: false, message: 'Target player profile not found.' };
    const amount = Math.max(0, Number(body.amount) || 0);
    if (action === 'economy_add') {
      prof.money += amount;
      prof.totalEarned += amount;
    } else if (action === 'economy_remove') {
      prof.money = Math.max(0, prof.money - amount);
    } else if (action === 'economy_set') {
      prof.money = amount;
    } else if (action === 'economy_unlimited') {
      prof.money = 1e24;
      prof.trainingPoints = 1e12;
    } else if (action === 'economy_reset') {
      createPlayerBackup(prof, 'Auto-backup before economy_reset');
      prof.money = 0;
      prof.vaultMoney = 0;
    }
    syncIfOnline(prof);
    appendSecurityLog(claims.email, action, prof.playerId, `${prof.name} balance -> ${formatMoney(prof.money)}`);
    return { ok: true, message: `${prof.name} balance updated to ${formatMoney(prof.money)}.` };
  }

  // 3. EGG MANAGEMENT
  if (action === 'egg_spawn' || action === 'egg_instant_hatch_all' || action === 'egg_remove_all') {
    const prof = profiles.get(targetPlayerId);
    if (!prof) return { ok: false, message: 'Target player profile not found.' };
    ensureHatchSlots(prof);

    if (action === 'egg_spawn') {
      const levelId = Math.max(1, Math.min(50, Math.floor(Number(body.levelId) || 1)));
      const rarityIndex = Math.max(0, Math.min(6, Math.floor(Number(body.rarityIndex) || 6)));
      const eggSize = (EGG_SIZE_ORDER.includes(String(body.eggSize) as EggSize)
        ? String(body.eggSize)
        : 'Mega') as EggSize;
      const eggDef = getEggForLevelRarity(levelId, rarityIndex);
      const slot = prof.hatchSlots.find((s) => !s.eggId);
      if (!slot) return { ok: false, message: `${prof.name} has no free base hatch slots.` };
      const now = Date.now();
      slot.eggId = eggDef.id;
      slot.eggSize = eggSize;
      slot.startedAt = now;
      slot.hatchAt = body.instantReady ? now : now + 10_000;
      slot.totalDurationSec = body.instantReady ? 1 : 10;
      slot.ready = Boolean(body.instantReady);
      syncIfOnline(prof);
      appendSecurityLog(claims.email, action, prof.playerId, `Spawned ${eggSize} ${eggDef.name}`);
      return { ok: true, message: `Spawned ${eggSize} ${eggDef.name} into ${prof.name}'s base.` };
    }

    if (action === 'egg_instant_hatch_all') {
      let count = 0;
      for (const s of prof.hatchSlots) {
        if (s.eggId) {
          s.ready = true;
          s.hatchAt = Date.now();
          count++;
        }
      }
      syncIfOnline(prof);
      appendSecurityLog(claims.email, action, prof.playerId, `Instant-readied ${count} eggs`);
      return { ok: true, message: `${count} eggs in ${prof.name}'s base are instantly ready to hatch!` };
    }

    if (action === 'egg_remove_all') {
      createPlayerBackup(prof, 'Auto-backup before egg_remove_all');
      for (const s of prof.hatchSlots) Object.assign(s, createEmptyHatchSlot(s.slotIndex));
      syncIfOnline(prof);
      appendSecurityLog(claims.email, action, prof.playerId, 'Cleared all base eggs');
      return { ok: true, message: `Removed all planted eggs from ${prof.name}'s base.` };
    }
  }

  if (action === 'egg_reset_nests') {
    const lobby = resolveLobby();
    if (!lobby) return { ok: false, message: 'No active lobby found.' };
    const lvFilter = Number(body.levelId) || 0;
    let resetCount = 0;
    for (const sim of lobby.levels.values()) {
      if (lvFilter > 0 && sim.levelId !== lvFilter) continue;
      for (const nest of sim.nests) {
        const eggDef = getEggForLevelRarity(nest.levelId, nest.rarityIndex);
        nest.eggId = eggDef.id;
        nest.eggSize = (EGG_SIZE_ORDER.includes(String(body.eggSize) as EggSize)
          ? String(body.eggSize)
          : rollEventAwareEggSize()) as EggSize;
        nest.stolenByPlayerId = null;
        nest.respawnAt = 0;
        nest.returnedFlashUntil = Date.now() + 2000;
        resetCount++;
      }
    }
    appendSecurityLog(claims.email, action, lobby.id, `Reset ${resetCount} nests`);
    return { ok: true, message: `Reset ${resetCount} egg nests in lobby "${lobby.name}".` };
  }

  // 4. PET MANAGEMENT (SPAWN ANY OF 350 PETS WITH MUTATION/SIZE/LEVEL/CUSTOM INCOME)
  if (action === 'pet_spawn' || action === 'pet_remove' || action === 'pet_clear_all') {
    const prof = profiles.get(targetPlayerId);
    if (!prof) return { ok: false, message: 'Target player profile not found.' };

    if (action === 'pet_spawn') {
      const petId = String(body.petId || 'pet_l50_divine');
      const def = PET_MAP[petId];
      if (!def) return { ok: false, message: 'Unknown petId.' };
      const mutation = (MUTATION_ORDER.includes(String(body.mutation) as PetMutation)
        ? String(body.mutation)
        : 'Void') as PetMutation;
      const size = (EGG_SIZE_ORDER.includes(String(body.size) as EggSize)
        ? String(body.size)
        : 'Mega') as EggSize;
      const level = Math.max(1, Math.min(999, Math.floor(Number(body.level) || 1)));
      const customIncome =
        body.customIncome !== undefined && body.customIncome !== '' && Number.isFinite(Number(body.customIncome))
          ? Math.max(0, Number(body.customIncome))
          : undefined;

      const pet: OwnedPet = {
        uid: `pet_adm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        petId: def.id,
        nickname: def.name,
        level,
        size,
        mutation,
        placedInBase: prof.pets.filter((p) => p.placedInBase).length < getMaxBasePetSlots(prof),
        equippedFollower: false,
        customIncome,
      };
      prof.pets.push(pet);
      recordDiscoveredPet(prof, def.id);
      syncIfOnline(prof);
      appendSecurityLog(claims.email, action, prof.playerId, `Spawned ${size} ${mutation} ${def.name} Lv.${level}`);
      return { ok: true, message: `Gave ${size} ${mutation} ${def.name} Lv.${level} to ${prof.name}.` };
    }

    if (action === 'pet_remove') {
      const uid = String(body.petUid || '');
      const idx = prof.pets.findIndex((p) => p.uid === uid);
      if (idx === -1) return { ok: false, message: 'Pet UID not found.' };
      const removed = prof.pets.splice(idx, 1)[0];
      syncIfOnline(prof);
      appendSecurityLog(claims.email, action, prof.playerId, `Removed pet ${removed.nickname}`);
      return { ok: true, message: `Removed ${removed.nickname} from ${prof.name}.` };
    }

    if (action === 'pet_clear_all') {
      createPlayerBackup(prof, 'Auto-backup before pet_clear_all');
      prof.pets = [];
      syncIfOnline(prof);
      appendSecurityLog(claims.email, action, prof.playerId, 'Cleared all pets');
      return { ok: true, message: `Cleared all pets from ${prof.name} (automatic backup saved).` };
    }
  }

  // 5. BOSS MANAGEMENT (ALL 50 BOSSES)
  if (action.startsWith('boss_')) {
    const lobby = resolveLobby();
    if (!lobby) return { ok: false, message: 'No active lobby found.' };
    const lvId = Math.max(1, Math.min(50, Math.floor(Number(body.levelId) || 1)));

    if (action === 'boss_reset_all') {
      for (const sim of lobby.levels.values()) {
        const def = getBossDef(sim.levelId);
        sim.boss.state = 'sleep';
        sim.boss.x = sim.boss.homeX;
        sim.boss.z = sim.boss.homeZ;
        sim.boss.yaw = 0;
        sim.boss.targetPlayerId = null;
        sim.boss.stolenNestId = null;
        sim.boss.customSpeedOverride = null;
        sim.boss.customScaleOverride = null;
        sim.boss.chaseSpeed = def.chaseSpeed;
        sim.boss.scale = def.scale;
      }
      appendSecurityLog(claims.email, action, lobby.id, 'Reset all bosses to sleep');
      return { ok: true, message: `Reset all bosses in "${lobby.name}" back to sleep.` };
    }

    const sim = ensureLevelSim(lobby, lvId);
    const boss = sim.boss;
    const bossDef = getBossDef(lvId);

    if (action === 'boss_wake' || action === 'boss_force_chase') {
      const target = lobby.players.get(targetPlayerId) ?? [...lobby.players.values()].find((p) => !isPlayerInvisibleAdmin(p.playerId));
      boss.state = 'chase';
      boss.targetPlayerId = target?.playerId ?? null;
      boss.stolenNestId = null;
      appendSecurityLog(claims.email, action, boss.id, `Forced chase on ${target?.name ?? 'none'}`);
      return { ok: true, message: `Woke up ${bossDef.name} (Lv.${lvId})!` };
    }
    if (action === 'boss_sleep' || action === 'boss_stop_chase') {
      boss.state = 'sleep';
      boss.x = boss.homeX;
      boss.z = boss.homeZ;
      boss.yaw = 0;
      boss.targetPlayerId = null;
      boss.stolenNestId = null;
      appendSecurityLog(claims.email, action, boss.id, 'Put boss back to sleep');
      return { ok: true, message: `Put ${bossDef.name} (Lv.${lvId}) back to sleep.` };
    }
    if (action === 'boss_set_speed') {
      const spd = Math.max(1, Math.min(200, Number(body.speed) || bossDef.chaseSpeed));
      boss.customSpeedOverride = spd;
      boss.chaseSpeed = spd;
      appendSecurityLog(claims.email, action, boss.id, `Speed set to ${spd} m/s`);
      return { ok: true, message: `${bossDef.name} chase speed set to ${spd} m/s.` };
    }
    if (action === 'boss_set_scale') {
      const scl = Math.max(1, Math.min(60, Number(body.scale) || bossDef.scale));
      boss.customScaleOverride = scl;
      appendSecurityLog(claims.email, action, boss.id, `Scale set to ${scl}x`);
      return { ok: true, message: `${bossDef.name} size scale set to ${scl}x.` };
    }
    if (action === 'boss_teleport') {
      const target = lobby.players.get(targetPlayerId);
      boss.x = target ? target.x : Number(body.x ?? boss.homeX);
      boss.z = target ? Math.min(SAFE_ZONE_Z - 3, target.z - 6) : Number(body.z ?? boss.homeZ);
      appendSecurityLog(claims.email, action, boss.id, `Teleported boss to (${Math.round(boss.x)}, ${Math.round(boss.z)})`);
      return { ok: true, message: `Teleported ${bossDef.name} to (${Math.round(boss.x)}, ${Math.round(boss.z)}).` };
    }
  }

  // 6. EVENT MANAGEMENT
  if (action === 'event_start') {
    const eid = String(body.eventId || 'double_income') as SpecialEventId;
    if (!SPECIAL_EVENT_MAP[eid]) return { ok: false, message: 'Unknown eventId.' };
    const dur = Number(body.durationSec) || undefined;
    const ev = triggerSpecialEvent(eid, true, dur);
    appendSecurityLog(claims.email, action, eid, `Started world event ${ev.name}`);
    return { ok: true, message: `Started world event: ${ev.name}!` };
  }

  if (action === 'event_stop') {
    activeSpecialEvent = null;
    nextAutoEventAt = Date.now() + 90_000;
    appendSecurityLog(claims.email, action, 'global', 'Stopped active world event');
    return { ok: true, message: 'Stopped the active world event.' };
  }

  // 7. SERVER & PLAYER MODERATION + BACKUP / RESTORE
  if (action === 'server_broadcast') {
    const text = String(body.message || '').trim().slice(0, 180);
    if (!text) return { ok: false, message: 'Broadcast message cannot be empty.' };
    broadcastToAllPlayers({ type: 'event', kind: 'broadcast', message: `ANNOUNCEMENT: ${text}` });
    appendSecurityLog(claims.email, action, 'global', text);
    return { ok: true, message: 'Broadcast sent to all connected players.' };
  }

  if (action === 'player_kick') {
    const ws = playerSockets.get(targetPlayerId);
    const sess = ws ? sessions.get(ws) : null;
    if (sess) {
      leaveCurrentLobby(sess);
      sendMsg(ws, { type: 'lobby_left' });
      sendMsg(ws, { type: 'error', code: 'KICKED', message: String(body.reason || 'Removed from lobby by server.') });
    }
    appendSecurityLog(claims.email, action, targetPlayerId, String(body.reason || 'Kicked'));
    return { ok: true, message: `Kicked player ${targetPlayerId}.` };
  }

  if (action === 'player_temp_ban') {
    const mins = Math.max(1, Number(body.minutes) || 15);
    const reason = String(body.reason || 'Rule violation');
    setTempBan(targetPlayerId, mins, reason, claims.email);
    const ws = playerSockets.get(targetPlayerId);
    const sess = ws ? sessions.get(ws) : null;
    if (sess) {
      leaveCurrentLobby(sess);
      sendMsg(ws, { type: 'lobby_left' });
      sendMsg(ws, { type: 'error', code: 'BANNED', message: `Temporarily banned (${mins}m): ${reason}` });
    }
    appendSecurityLog(claims.email, action, targetPlayerId, `${mins}m ban: ${reason}`);
    return { ok: true, message: `Temporarily banned ${targetPlayerId} for ${mins} minutes.` };
  }

  if (action === 'player_unban') {
    removeBan(targetPlayerId);
    appendSecurityLog(claims.email, action, targetPlayerId, 'Unbanned player');
    return { ok: true, message: `Unbanned player ${targetPlayerId}.` };
  }

  if (action === 'player_backup') {
    const prof = profiles.get(targetPlayerId);
    if (!prof) return { ok: false, message: 'Player profile not found.' };
    const bak = createPlayerBackup(prof, String(body.reason || 'Manual Admin Backup'));
    appendSecurityLog(claims.email, action, prof.playerId, `Created backup ${bak.id}`);
    return { ok: true, message: `Backup ${bak.id} created for ${prof.name}.`, data: { backupId: bak.id } };
  }

  if (action === 'player_reset') {
    const prof = profiles.get(targetPlayerId);
    if (!prof) return { ok: false, message: 'Player profile not found.' };
    const bak = createPlayerBackup(prof, 'Automatic backup before Full Player Reset');
    const fresh = createDefaultProfile(prof.playerId, prof.name);
    profiles.set(prof.playerId, fresh);
    syncIfOnline(fresh);
    appendSecurityLog(claims.email, action, prof.playerId, `Reset profile (auto-backup ${bak.id})`);
    return { ok: true, message: `Reset ${prof.name} cleanly (auto-backup ${bak.id} saved).`, data: { backupId: bak.id } };
  }

  if (action === 'player_restore_backup') {
    const backupId = String(body.backupId || '');
    const stored = getBackupProfile(backupId);
    if (!stored) return { ok: false, message: 'Backup ID not found.' };
    const restored = normalizeProfile(
      stored.profile as unknown as Record<string, unknown>,
      stored.playerId,
      stored.playerName
    );
    profiles.set(stored.playerId, restored);
    syncIfOnline(restored);
    appendSecurityLog(claims.email, action, stored.playerId, `Restored backup ${backupId}`);
    return { ok: true, message: `Restored ${restored.name} from backup ${backupId}!` };
  }

  if (action === 'player_max_upgrades') {
    const prof = profiles.get(targetPlayerId);
    if (!prof) return { ok: false, message: 'Player profile not found.' };
    for (const u of Object.values(UPGRADE_MAP)) {
      prof.upgrades[u.key] = u.maxLevel;
    }
    prof.treadmillTier = 5;
    ensureHatchSlots(prof);
    syncIfOnline(prof);
    appendSecurityLog(claims.email, action, prof.playerId, 'Maxed all upgrades');
    return { ok: true, message: `Maxed all upgrades & treadmills for ${prof.name}.` };
  }

  // 8. SERVER POOL & FINAL BOSS SUPER ADMIN CONTROLS
  if (action === 'admin_create_server') {
    const isPrivate = Boolean(body.isPrivate);
    const maxPlayers = clampCapacity(body.maxPlayers);
    const nextNum = isPrivate ? null : getNextPublicServerNumber();
    const name = String(body.name || (isPrivate ? 'Admin Private Lobby' : `Public Server ${nextNum}`));
    const created = createLobbyRoom(name, isPrivate, {
      idOverride: nextNum ? `pub_server_${nextNum}` : undefined,
      isSystemPublic: !isPrivate,
      serverNumber: nextNum,
      maxPlayers,
    });
    broadcastPublicLobbyList();
    appendSecurityLog(claims.email, action, created.id, `Created ${isPrivate ? 'private' : 'public'} server "${created.name}" (${maxPlayers} cap)`);
    return { ok: true, message: `Created ${created.name} (capacity ${maxPlayers}).`, data: { lobbyId: created.id } };
  }

  if (action === 'admin_close_server') {
    const targetLobby = lobbies.get(lobbyId);
    if (!targetLobby) return { ok: false, message: 'Server lobby not found.' };
    for (const pid of [...targetLobby.players.keys()]) {
      const mWs = playerSockets.get(pid);
      const mSess = mWs ? sessions.get(mWs) : null;
      if (mSess) {
        leaveCurrentLobby(mSess);
        sendMsg(mWs, { type: 'lobby_left' });
        sendMsg(mWs, { type: 'event', kind: 'info', message: `Server "${targetLobby.name}" was closed by server administration.` });
        enterMainLobby(mSess);
      }
    }
    lobbies.delete(targetLobby.id);
    broadcastPublicLobbyList();
    appendSecurityLog(claims.email, action, targetLobby.id, `Closed server "${targetLobby.name}"`);
    return { ok: true, message: `Closed server "${targetLobby.name}".` };
  }

  if (action === 'admin_spawn_final_boss') {
    const lobby = resolveLobby();
    if (!lobby) return { ok: false, message: 'No active lobby found.' };
    startFinalBossEncounter(lobby, 'Super Admin', true);
    pushLobbyTick(lobby);
    appendSecurityLog(claims.email, action, lobby.id, 'Spawned/reset ANIMUS WITCH HUNTER');
    return { ok: true, message: `ANIMUS WITCH HUNTER awakened in "${lobby.name}"!` };
  }

  if (action === 'admin_award_animus_egg') {
    const prof = profiles.get(targetPlayerId);
    if (!prof) return { ok: false, message: 'Target player profile not found.' };
    ensureHatchSlots(prof);
    let slot = prof.hatchSlots.find((s) => !s.eggId);
    if (!slot) {
      slot = createEmptyHatchSlot(prof.hatchSlots.length);
      prof.hatchSlots.push(slot);
    }
    const now = Date.now();
    slot.eggId = ANIMUS_WITCH_HUNTER_EGG_ID;
    slot.eggSize = 'Mega';
    slot.startedAt = now;
    slot.hatchAt = body.instantReady ? now : now + 10_000;
    slot.totalDurationSec = body.instantReady ? 1 : 10;
    slot.ready = Boolean(body.instantReady);
    slot.plantedX = 0;
    slot.plantedZ = -2.2;
    syncIfOnline(prof);
    appendSecurityLog(claims.email, action, prof.playerId, 'Awarded test ANIMUS WITCH HUNTER EGG');
    return { ok: true, message: `Awarded ANIMUS WITCH HUNTER EGG to ${prof.name}.` };
  }

  if (action === 'admin_remove_animus_egg') {
    const prof = profiles.get(targetPlayerId);
    if (!prof) return { ok: false, message: 'Target player profile not found.' };
    let removed = 0;
    for (const s of prof.hatchSlots) {
      if (s.eggId === ANIMUS_WITCH_HUNTER_EGG_ID) {
        Object.assign(s, createEmptyHatchSlot(s.slotIndex));
        removed++;
      }
    }
    const beforePets = prof.pets.length;
    prof.pets = prof.pets.filter((p) => p.petId !== ANIMUS_WITCH_HUNTER_PET_ID);
    const removedPets = beforePets - prof.pets.length;
    syncIfOnline(prof);
    appendSecurityLog(claims.email, action, prof.playerId, `Removed ${removed} Animus eggs & ${removedPets} Animus pets`);
    return { ok: true, message: `Removed ${removed} Animus egg(s) & ${removedPets} Animus pet(s) from ${prof.name}.` };
  }

  return { ok: false, message: `Unsupported admin action "${action}".` };
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. EXPRESS + STATIC AUDIO + ADMIN API + VITE + WEBSOCKET SERVER ON PORT 3000
// ─────────────────────────────────────────────────────────────────────────────

async function startServer() {
  loadProfilesFromDisk();
  loadAdminStores();
  ensureInitialPublicServers();

  const app = express();
  app.use(express.json({ limit: '128kb' }));

  // Allow cross-origin game clients (e.g. static frontend pointing VITE_SERVER_URL to this server)
  // Strictly scoped to non-cookie public game & realtime endpoints (never wildcard on /api/admin/*)
  const applyPublicGameCors = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-RT-Session');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  };

  // Serve public/audio cleanly in both dev & production
  app.use('/audio', express.static(path.resolve(process.cwd(), 'public/audio')));

  app.use('/api/health', applyPublicGameCors);
  app.use('/api/lobbies', applyPublicGameCors);
  app.use('/api/leaderboard', applyPublicGameCors);
  app.use('/api/rt', applyPublicGameCors);

  app.get('/api/health', (_req, res) => {
    const publicCount = [...lobbies.values()].filter((l) => !l.isPrivate).length;
    const privateCount = [...lobbies.values()].filter((l) => l.isPrivate).length;
    res.json({
      ok: true,
      developer: 'Aniket Mukherjee',
      transports: ['ws', 'http-rt'],
      arenaMode: 'main_lobby_25plus_servers_50_levels_final_boss',
      totalLevels: LEVELS.length,
      totalBosses: BOSSES.length,
      totalPets: Object.keys(PET_MAP).length,
      totalEggs: Object.keys(EGG_MAP).length,
      mainLobbyPlayers: mainLobbyPlayers.size,
      mainLobbyCapacity: MAIN_LOBBY_CAPACITY,
      publicServers: publicCount,
      privateLobbies: privateCount,
      activeLobbies: lobbies.size,
      activeEvent: activeSpecialEvent?.id ?? null,
    });
  });

  app.get('/api/lobbies', (_req, res) => {
    res.json({
      lobbies: listPublicLobbies(false),
      mainLobbyOnline: mainLobbyPlayers.size,
      mainLobbyCapacity: MAIN_LOBBY_CAPACITY,
    });
  });

  app.get('/api/leaderboard', (_req, res) => {
    res.json({ ok: true, data: getGlobalLeaderboard() });
  });

  const cleanupTransportSession = (transport: ClientTransport) => {
    const sess = sessions.get(transport);
    if (sess) {
      leaveCurrentLobby(sess);
      leaveMainLobby(sess);
      if (sess.playerId && playerSockets.get(sess.playerId) === transport) {
        playerSockets.delete(sess.playerId);
      }
    }
    sessions.delete(transport);
    if (transport instanceof HttpRealtimeTransport) {
      httpTransports.delete(transport.sessionId);
      transport.close();
    }
  };

  // ── REAL SERVER-AUTHORITATIVE HTTP REALTIME FALLBACK (for hosts/proxies that block WS Upgrade) ──
  app.post('/api/rt/connect', (_req, res) => {
    if (httpTransports.size >= 400) {
      res.status(503).json({ ok: false, error: 'Server realtime session limit reached.' });
      return;
    }
    const sessionId = crypto.randomBytes(24).toString('hex');
    const transport = new HttpRealtimeTransport(sessionId);
    httpTransports.set(sessionId, transport);
    sessions.set(transport, {
      ws: transport,
      playerId: '',
      inMainLobby: false,
      lobbyId: null,
      lastTrainAt: 0,
      lastBossAttackAt: 0,
      lastWheelSpinAt: 0,
      lastMoveAt: 0,
      lastResetPanelAt: 0,
      isSuperAdmin: false,
      adminEmail: null,
      god: { ...DEFAULT_ADMIN_GOD },
    });
    res.json({ ok: true, sessionId });
  });

  app.post('/api/rt/send', (req, res) => {
    const sessionId = String(req.headers['x-rt-session'] || '');
    const transport = sessionId ? httpTransports.get(sessionId) : undefined;
    if (!transport || transport.readyState !== WebSocket.OPEN) {
      res.status(401).json({ ok: false, error: 'Session expired.' });
      return;
    }
    transport.lastSeenAt = Date.now();
    const body = req.body;
    const batch = Array.isArray(body?.messages) ? body.messages.slice(0, 20) : body && typeof body === 'object' ? [body] : [];
    for (const item of batch) {
      if (item && typeof item === 'object' && typeof (item as { type?: unknown }).type === 'string') {
        try {
          handleClientMessage(transport, item as ClientMessage);
        } catch {
          // ignore malformed action
        }
      }
    }
    res.json({ ok: true, messages: transport.drain() });
  });

  app.get('/api/rt/poll', (req, res) => {
    const sessionId = String(req.headers['x-rt-session'] || '');
    const transport = sessionId ? httpTransports.get(sessionId) : undefined;
    if (!transport || transport.readyState !== WebSocket.OPEN) {
      res.status(401).json({ ok: false, error: 'Session expired.' });
      return;
    }
    res.json({ ok: true, messages: transport.drain() });
  });

  app.post('/api/rt/disconnect', (req, res) => {
    const sessionId = String(req.headers['x-rt-session'] || '');
    const transport = sessionId ? httpTransports.get(sessionId) : undefined;
    if (transport) {
      cleanupTransportSession(transport);
    }
    res.json({ ok: true });
  });

  // ── SECRET SUPER ADMIN AUTH & MANAGEMENT ROUTES ──
  app.get('/api/admin/status', (_req, res) => {
    res.json(getAdminAuthStatus());
  });

  app.post('/api/admin/claim', (req, res) => {
    const result = claimInitialAdminPassword(String(req.body?.email || ''), String(req.body?.password || ''));
    if (!result.ok) {
      res.status(403).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token, email: result.normalizedEmail, role: 'SUPER_ADMIN' });
  });

  app.post('/api/admin/login', (req, res) => {
    const result = verifyAdminLogin(String(req.body?.email || ''), String(req.body?.password || ''));
    if (!result.ok) {
      res.status(401).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token, email: result.normalizedEmail, role: 'SUPER_ADMIN' });
  });

  app.post('/api/admin/firebase-login', async (req, res) => {
    const result = await verifyFirebaseAdminIdToken(String(req.body?.idToken || ''));
    if (!result.ok) {
      res.status(401).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token, email: result.normalizedEmail, role: 'SUPER_ADMIN' });
  });

  app.get('/api/admin/overview', requireSuperAdminMiddleware, (_req, res) => {
    const onlineIds = new Set<string>([...playerSockets.keys()]);
    const allPlayers = [...profiles.values()].map((p) => {
      const loc = findLobbyForPlayer(p.playerId);
      return {
        playerId: p.playerId,
        name: p.name,
        online: onlineIds.has(p.playerId),
        lobbyId: loc?.lobby.id ?? null,
        lobbyName: loc?.lobby.name ?? null,
        currentLevel: loc?.lp.currentLevel ?? 0,
        money: p.money,
        vaultMoney: p.vaultMoney,
        incomePerSec: getPlayerIncomePerSecond(p, activeSpecialEvent?.id ?? null),
        trainingPoints: p.trainingPoints,
        rebirths: p.rebirths,
        petCount: p.pets.length,
        discoveredCount: p.discoveredPetIds.length,
        eggCount: p.hatchSlots.filter((s) => s.eggId).length,
        pets: p.pets.slice(0, 60),
      };
    });

    const allLobbies = [...lobbies.values()].map((l) => ({
      ...getLobbySummary(l, true),
      finalBossActive: l.finalBoss.active && l.finalBoss.phase !== 'defeated',
      finalBossHp: l.finalBoss.hp,
      finalBossMaxHp: l.finalBoss.maxHp,
      finalBossPhase: l.finalBoss.phase,
      activeBosses: [...l.levels.values()]
        .filter((s) => s.boss.state !== 'sleep')
        .map((s) => ({
          levelId: s.levelId,
          bossId: s.boss.id,
          name: getBossDef(s.levelId).name,
          state: s.boss.state,
          speed: s.boss.customSpeedOverride ?? s.boss.chaseSpeed,
          scale: s.boss.customScaleOverride ?? s.boss.scale,
        })),
    }));

    const publicServerCount = [...lobbies.values()].filter((l) => !l.isPrivate).length;
    const privateLobbyCount = [...lobbies.values()].filter((l) => l.isPrivate).length;
    const activeFinalBossFights = [...lobbies.values()]
      .filter((l) => l.finalBoss.active && l.finalBoss.phase !== 'defeated')
      .map((l) => ({
        lobbyId: l.id,
        lobbyName: l.name,
        hp: l.finalBoss.hp,
        maxHp: l.finalBoss.maxHp,
        phase: l.finalBoss.phase,
        participants: Object.keys(l.finalBoss.participants).length,
      }));

    res.json({
      ok: true,
      serverTime: Date.now(),
      serverUptimeSec: Math.floor((Date.now() - serverBootedAt) / 1000),
      mainLobbyCount: mainLobbyPlayers.size,
      mainLobbyCapacity: MAIN_LOBBY_CAPACITY,
      publicServerCount,
      privateLobbyCount,
      totalMatchmakingAssignments,
      activeFinalBossFights,
      globalLeaderboard: getGlobalLeaderboard(),
      activeEvent: activeSpecialEvent,
      lobbies: allLobbies,
      players: allPlayers,
      bans: listActiveBans(),
      logs: getSecurityLogs().slice(0, 120),
      backups: listBackups(),
    });
  });

  app.get('/api/admin/logs', requireSuperAdminMiddleware, (_req, res) => {
    res.json({ ok: true, logs: getSecurityLogs() });
  });

  app.get('/api/admin/backups', requireSuperAdminMiddleware, (_req, res) => {
    res.json({ ok: true, backups: listBackups() });
  });

  app.post('/api/admin/action', requireSuperAdminMiddleware, (req: express.Request & { adminClaims?: VerifiedAdminClaims }, res) => {
    if (!req.adminClaims) {
      res.status(401).json({ ok: false, error: 'Unauthorized.' });
      return;
    }
    const result = executeSuperAdminAction(req.adminClaims, (req.body || {}) as Record<string, unknown>);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const wsAliveMap = new WeakMap<WebSocket, boolean>();

  wss.on('connection', (ws) => {
    wsAliveMap.set(ws, true);
    ws.on('pong', () => {
      wsAliveMap.set(ws, true);
    });

    sessions.set(ws, {
      ws,
      playerId: '',
      inMainLobby: false,
      lobbyId: null,
      lastTrainAt: 0,
      lastBossAttackAt: 0,
      lastWheelSpinAt: 0,
      lastMoveAt: 0,
      lastResetPanelAt: 0,
      isSuperAdmin: false,
      adminEmail: null,
      god: { ...DEFAULT_ADMIN_GOD },
    });

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as ClientMessage;
        handleClientMessage(ws, parsed);
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      cleanupTransportSession(ws);
    });

    ws.on('error', () => {
      cleanupTransportSession(ws);
    });
  });

  // WebSocket keepalive ping (prevents Cloud Run / Cloudflare / Nginx idle disconnects)
  // + stale HTTP realtime session cleanup
  const heartbeatInterval = setInterval(() => {
    for (const client of wss.clients) {
      if (wsAliveMap.get(client) === false) {
        client.terminate();
        continue;
      }
      wsAliveMap.set(client, false);
      try {
        client.ping();
      } catch {
        client.terminate();
      }
    }

    const cutoff = Date.now() - 30_000;
    for (const transport of httpTransports.values()) {
      if (transport.lastSeenAt < cutoff) {
        cleanupTransportSession(transport);
      }
    }
  }, 20_000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  // Direct download helper for CrazyGames submission assets (allowlisted files only)
  app.get('/download/crazygames/:file', (req, res) => {
    const allowed: Record<string, string> = {
      'cover-landscape-1920x1080.jpg': path.resolve(process.cwd(), 'crazygames-media', 'cover-landscape-1920x1080.jpg'),
      'cover-portrait-800x1200.jpg': path.resolve(process.cwd(), 'crazygames-media', 'cover-portrait-800x1200.jpg'),
      'cover-square-800x800.jpg': path.resolve(process.cwd(), 'crazygames-media', 'cover-square-800x800.jpg'),
      'preview-portrait-1080x1620.mp4': path.resolve(process.cwd(), 'crazygames-media', 'preview-portrait-1080x1620.mp4'),
      'crazygames-build.zip': path.resolve(process.cwd(), 'crazygames-build.zip'),
    };
    const fileName = String(req.params.file || '');
    const targetPath = allowed[fileName];
    if (!targetPath || !fs.existsSync(targetPath)) {
      res.status(404).send('File not found.');
      return;
    }
    res.download(targetPath, fileName);
  });

  // Never let unknown /api/* requests fall through to HTML index
  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'API route not found.' });
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndexPath = path.join(distDir, 'index.html');
  const useBuiltDist = fs.existsSync(distIndexPath);

  if (useBuiltDist) {
    const gzipCache = new Map<string, { gz: Buffer; raw: Buffer; mime: string; mtimeMs: number }>();
    const mimeForExt = (filePath: string): string | null => {
      if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) return 'application/javascript; charset=utf-8';
      if (filePath.endsWith('.css')) return 'text/css; charset=utf-8';
      if (filePath.endsWith('.html')) return 'text/html; charset=utf-8';
      if (filePath.endsWith('.json')) return 'application/json; charset=utf-8';
      if (filePath.endsWith('.svg')) return 'image/svg+xml; charset=utf-8';
      return null;
    };

    const sendCompressedFile = (req: express.Request, res: express.Response, absPath: string, immutable: boolean) => {
      const mime = mimeForExt(absPath);
      if (!mime) {
        res.sendFile(absPath);
        return;
      }
      const stat = fs.statSync(absPath);
      let entry = gzipCache.get(absPath);
      if (!entry || (!immutable && entry.mtimeMs !== stat.mtimeMs)) {
        const raw = fs.readFileSync(absPath);
        const gz = zlib.gzipSync(raw, { level: 6 });
        entry = { gz, raw, mime, mtimeMs: stat.mtimeMs };
        gzipCache.set(absPath, entry);
      }
      res.setHeader('Content-Type', entry.mime);
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader(
        'Cache-Control',
        immutable ? 'public, max-age=31536000, immutable' : 'no-store, no-cache, must-revalidate'
      );
      if (String(req.headers['accept-encoding'] || '').includes('gzip')) {
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Length', String(entry.gz.length));
        res.end(entry.gz);
      } else {
        res.setHeader('Content-Length', String(entry.raw.length));
        res.end(entry.raw);
      }
    };

    app.use('/assets', (req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      const rel = req.path.replace(/^\/+/, '');
      const absPath = path.resolve(distDir, 'assets', rel);
      if (!absPath.startsWith(path.join(distDir, 'assets') + path.sep) || !fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
        next();
        return;
      }
      sendCompressedFile(req, res, absPath, true);
    });

    app.use(express.static(distDir, { index: false }));

    app.get('*', (req, res) => {
      sendCompressedFile(req, res, distIndexPath, false);
    });
  } else {
    app.use((req, res, next) => {
      if (req.path === '/' || req.path === '/index.html') {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      }
      next();
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `STEAL THE EGGS authoritative server (Main Lobby + ${INITIAL_PUBLIC_SERVER_COUNT}+ Public Servers + 50 Levels + ANIMUS WITCH HUNTER) by Aniket Mukherjee running on http://localhost:${PORT} (${useBuiltDist ? 'fast-dist' : 'vite-dev'})`
    );
  });

  const flushOnShutdown = () => {
    try {
      const arr = [...profiles.values()];
      fs.writeFileSync(PROFILES_FILE, JSON.stringify(arr, null, 2), 'utf8');
    } catch {
      // ignore
    }
    process.exit(0);
  };
  process.on('SIGTERM', flushOnShutdown);
  process.on('SIGINT', flushOnShutdown);
}

startServer().catch((err) => {
  console.error('Fatal server error:', err);
  process.exit(1);
});
