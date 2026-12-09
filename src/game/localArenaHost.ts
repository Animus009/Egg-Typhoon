import { crazyGames } from './crazyGames.ts';
import {
  ACHIEVEMENTS,
  ANIMUS_WITCH_HUNTER_EGG_ID,
  DAILY_REWARDS,
  EGG_MAP,
  EGG_RESET_WAVE_DURATION_MS,
  EGG_RESET_WAVE_INTERVAL_MS,
  LUCKY_WHEEL_COOLDOWN_MS,
  LUCKY_WHEEL_MONEY_COST,
  LUCKY_WHEEL_TP_COST,
  MISSIONS,
  MUTATION_ORDER,
  PET_MAP,
  QUESTS,
  SPECIAL_EVENTS,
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
  getRebirthRequirement,
  getTreadmillDef,
  getTreadmillTrainingPointsCost,
  getWeaponDef,
  rollHatchDurationSeconds,
  rollLuckyWheelSlice,
  rollPetMutation,
} from '../shared/catalog.ts';
import {
  EGG_SIZE_ORDER,
  RARITY_ORDER,
  formatMoney,
  rollRandomEggSize,
  type EggSize,
  type Rarity,
} from '../shared/format.ts';
import type {
  ActiveSpecialEvent,
  ClientMessage,
  EggResetWaveState,
  FinalBossHazard,
  FinalBossMinion,
  FinalBossPhase,
  FinalBossState,
  GlobalLeaderboardData,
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
  WorldBossState,
  WorldNestState,
} from '../shared/types.ts';
import {
  ARENA_NORTH_WALL_Z,
  BASE_ANCHORS,
  FINAL_BOSS_ARENA_HALF_WIDTH,
  FINAL_BOSS_GATE_Z,
  FINAL_BOSS_HOME_POS,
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
  getLevelTreasureChest,
} from '../shared/worldMath.ts';
import type {
  AdminBackupEntry,
  AdminGodState,
  AdminSecurityLog,
  LobbyCapacity,
} from '../shared/types.ts';
import {
  closeCloudLobby,
  createOrOpenCloudLobby,
  getCloudLobbyById,
  kickLobbyPlayer,
  leaveLobbyPlayer,
  leaveMainLobbyPresence,
  listOpenPublicCloudLobbies,
  subscribeLobbyDoc,
  subscribeLobbyPlayers,
  subscribeMainLobbyPresence,
  updateCloudLobbyState,
  upsertLobbyPlayer,
  upsertMainLobbyPresence,
  type MpLobbyDoc,
  type MpLobbyPlayerDoc,
  type MpMainLobbyDoc,
} from '../firebase.ts';
import {
  buildCloudAdminOverview,
  executeCloudAdminAction,
  type CloudAdminHostContext,
} from './cloudAdminExec.ts';

const STORAGE_KEY = 'steal_eggs_solo_profile_v1';
const CLOUD_PUBLIC_SERVER_COUNT = 25;

function makeRandomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function toLobbyCap(n: number): LobbyCapacity {
  if (n <= 3) return 3;
  if (n === 4) return 4;
  return 5;
}

interface LocalLevelSim {
  levelId: number;
  boss: WorldBossState;
  nests: WorldNestState[];
}

function utcDateKey(ms = Date.now()): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function utcWeekKey(ms = Date.now()): string {
  const d = new Date(ms);
  const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const dayNum = Math.floor((d.getTime() - jan1.getTime()) / 86_400_000) + 1;
  const week = Math.ceil((dayNum + jan1.getUTCDay()) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function sanitizeName(input: string): string {
  return String(input || '')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .slice(0, 18);
}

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

function ensureHatchSlots(prof: PlayerProfile): void {
  const needed = getMaxHatchSlots(prof);
  while (prof.hatchSlots.length < needed) {
    prof.hatchSlots.push(createEmptyHatchSlot(prof.hatchSlots.length));
  }
  if (prof.hatchSlots.length > needed) {
    prof.hatchSlots = prof.hatchSlots.slice(0, needed);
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
    dailyRewards: { streak: 0, lastClaimDate: null, totalClaims: 0 },
    missions: {
      dailyKey: utcDateKey(),
      weeklyKey: utcWeekKey(),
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

function loadLocalProfile(playerId: string, name: string): PlayerProfile {
  try {
    const rawStr = crazyGames.dataGetItem(STORAGE_KEY);
    if (!rawStr) return createDefaultProfile(playerId, name);
    const parsed = JSON.parse(rawStr) as Partial<PlayerProfile>;
    const base = createDefaultProfile(playerId, parsed.name || name);
    const merged: PlayerProfile = {
      ...base,
      ...parsed,
      playerId,
      name: sanitizeName(parsed.name || name) || base.name,
      unlockedLevel: TOTAL_LEVELS,
      upgrades: { ...base.upgrades, ...(parsed.upgrades || {}) },
      customization: {
        ...base.customization,
        ...(parsed.customization || {}),
        petFormation: (['line', 'arc', 'orbit', 'v_wing'].includes(String(parsed.customization?.petFormation))
          ? parsed.customization?.petFormation
          : 'arc') as PetFormation,
      },
      quests: { ...base.quests, ...(parsed.quests || {}) },
      dailyRewards: { ...base.dailyRewards, ...(parsed.dailyRewards || {}) },
      missions: { ...base.missions, ...(parsed.missions || {}) },
      stats: { ...base.stats, ...(parsed.stats || {}) },
      pets: Array.isArray(parsed.pets)
        ? parsed.pets
            .filter((p) => p && PET_MAP[p.petId])
            .map((p) => ({
              ...p,
              size: (EGG_SIZE_ORDER.includes(p.size) ? p.size : 'Normal') as EggSize,
              mutation: (MUTATION_ORDER.includes(p.mutation) ? p.mutation : 'Normal') as PetMutation,
            }))
        : [],
      hatchSlots: Array.isArray(parsed.hatchSlots) ? parsed.hatchSlots : base.hatchSlots,
      discoveredPetIds: Array.isArray(parsed.discoveredPetIds) ? parsed.discoveredPetIds : [],
      claimedAchievements: Array.isArray(parsed.claimedAchievements) ? parsed.claimedAchievements : [],
      openedChests: Array.isArray(parsed.openedChests) ? parsed.openedChests : [],
      ownedTrails: Array.isArray(parsed.ownedTrails) ? parsed.ownedTrails.filter((t) => Boolean(TRAIL_MAP[t])) : [],
      ownedWeapons: Array.isArray(parsed.ownedWeapons) ? parsed.ownedWeapons.filter((w) => Boolean(WEAPON_MAP[w])) : [],
      equippedWeaponId:
        parsed.equippedWeaponId && WEAPON_MAP[parsed.equippedWeaponId] ? parsed.equippedWeaponId : null,
    };
    ensureHatchSlots(merged);
    return merged;
  } catch {
    return createDefaultProfile(playerId, name);
  }
}

/**
 * Lightweight Solo Arena fallback host used ONLY when deployed on a static-only host
 * (such as Vercel static Vite hosting) with no backend /ws or /api/health server running.
 */
export class LocalSoloArenaHost {
  private onMessage: (msg: ServerMessage) => void;
  private profile: PlayerProfile | null = null;
  private inMainLobby = false;
  private mainLobbyPlayer: MainLobbyPlayerState | null = null;
  private inLobby = false;
  private playerState: LobbyPlayerState | null = null;
  private levels = new Map<number, LocalLevelSim>();
  private finalBoss: FinalBossState = {
    encounterId: 'solo_animus_1',
    active: false,
    name: 'ANIMUS WITCH HUNTER',
    hp: 180_000,
    maxHp: 180_000,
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
  private lastFinalBossMeleeAt = 0;
  private lastEnragedMinionWaveAt = 0;
  private tickTimer: number | null = null;
  private lastTickAt = Date.now();
  private lastIncomeSyncAt = Date.now();
  private lastTrainAt = 0;
  private lastSaveAt = 0;
  private activeEvent: ActiveSpecialEvent | null = null;
  private nextEventAt = Date.now() + 45_000;
  private eventCursor = 0;
  private eggResetWave: EggResetWaveState = {
    active: false,
    phaseEndsAt: Date.now() + EGG_RESET_WAVE_INTERVAL_MS,
    nextWaveAt: Date.now() + EGG_RESET_WAVE_INTERVAL_MS,
    durationMs: EGG_RESET_WAVE_DURATION_MS,
    intervalMs: EGG_RESET_WAVE_INTERVAL_MS,
    lastTriggeredBy: null,
    luckyWave: false,
  };
  private lastBossAttackAt = 0;
  private lastWheelSpinAt = 0;
  private lastResetPanelAt = 0;
  private lobbyId = 'pub_server_1';
  private lobbyName = 'Public Server 1 (Offline Solo)';
  private lobbyCode = 'PUB01';
  private lobbyIsPrivate = false;
  private lobbyIsSystemPublic = true;
  private lobbyServerNumber = 1;
  private lobbyMaxPlayers = 5;
  private lobbyHostPlayerId: string | null = null;
  private lobbyHostUid: string | null = null;
  private lobbyInvitePermission: 'host_only' | 'anyone' = 'host_only';
  private lobbyInviteToken = 'PUB01';

  // Firestore Cloud Multiplayer state (active when signed in with verified Firebase account)
  private cloudUid: string | null = null;
  private cloudEmail: string | null = null;
  private cloudEnabled = false;
  private unsubMainLobby: (() => void) | null = null;
  private unsubLobbyDoc: (() => void) | null = null;
  private unsubLobbyPlayers: (() => void) | null = null;
  private remoteMainLobbyPlayers: MpMainLobbyDoc[] = [];
  private remoteLobbyPlayers: MpLobbyPlayerDoc[] = [];
  private cachedPublicLobbies: MpLobbyDoc[] = [];
  private lastMainPresenceSyncAt = 0;
  private lastMainPresenceKey = '';
  private lastArenaPresenceSyncAt = 0;
  private lastArenaPresenceKey = '';
  private lastPublicListRefreshAt = 0;
  private lastSeenBroadcastAt = 0;

  // Verified Cloud Super Admin state
  private isSuperAdmin = false;
  private adminEmail: string | null = null;
  private god: AdminGodState = {
    invisible: true,
    noclip: false,
    fly: false,
    speedMultiplier: 1,
    invincible: true,
    infiniteSprint: true,
  };
  private startedAt = Date.now();
  private localLogs: AdminSecurityLog[] = [];
  private localBackups = new Map<string, { meta: AdminBackupEntry; snapshot: PlayerProfile }>();
  private bans = new Map<string, { playerId: string; until: number; reason: string; byEmail: string }>();

  constructor(onMessage: (msg: ServerMessage) => void) {
    this.onMessage = onMessage;
    this.initLevels();
    this.tickTimer = window.setInterval(() => this.tick(), 60);
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', this.handleBeforeUnload);
    }
  }

  private handleBeforeUnload = (): void => {
    if (!this.cloudEnabled) return;
    leaveMainLobbyPresence().catch(() => {});
    if (this.inLobby) {
      leaveLobbyPlayer(this.lobbyId).catch(() => {});
    }
  };

  private emit(msg: ServerMessage): void {
    this.onMessage(msg);
  }

  private saveProfile(force = false): void {
    if (!this.profile) return;
    const now = Date.now();
    if (!force && now - this.lastSaveAt < 1000) return;
    this.lastSaveAt = now;
    try {
      crazyGames.dataSetItem(STORAGE_KEY, JSON.stringify(this.profile));
    } catch {
      // ignore quota errors
    }
  }

  private initLevels(): void {
    this.levels.clear();
    for (let lv = 1; lv <= TOTAL_LEVELS; lv++) {
      const bossDef = getBossDef(lv);
      const home = getLevelBossHome(lv);
      const nestPts = getLevelEggNests(lv);
      const nests: WorldNestState[] = nestPts.map((pt) => {
        const eggDef = getEggForLevelRarity(lv, pt.rarityIndex);
        return {
          id: `nest_l${lv}_r${pt.rarityIndex}`,
          levelId: lv,
          rarityIndex: pt.rarityIndex,
          x: pt.x,
          z: pt.z,
          eggId: eggDef.id,
          eggSize: rollRandomEggSize(),
          stolenByPlayerId: null,
          respawnAt: 0,
          returnedFlashUntil: 0,
        };
      });
      const maxHp = getLevelBossMaxHp(lv);
      const boss: WorldBossState = {
        id: bossDef.id,
        levelId: lv,
        homeX: home.x,
        homeZ: home.z,
        x: home.x,
        z: home.z,
        yaw: home.x < 0 ? Math.PI * 0.25 : -Math.PI * 0.25,
        state: 'sleep',
        stateTimer: 0,
        targetPlayerId: null,
        stolenNestId: null,
        chaseSpeed: bossDef.chaseSpeed,
        detectRange: bossDef.detectRange,
        scale: bossDef.scale,
        hp: maxHp,
        maxHp,
        defeatedUntil: 0,
      };
      this.levels.set(lv, { levelId: lv, boss, nests });
    }
  }

  private respawnEggsForLevel(levelId: number, luckyBoost = false, forceSize?: EggSize): number {
    const sim = this.levels.get(levelId);
    if (!sim) return 0;
    let count = 0;
    const now = Date.now();
    for (const nest of sim.nests) {
      const eggDef = getEggForLevelRarity(levelId, nest.rarityIndex);
      nest.eggId = eggDef.id;
      if (forceSize) {
        nest.eggSize = forceSize;
      } else if (luckyBoost) {
        const r = Math.random();
        nest.eggSize = r < 0.24 ? 'Mega' : r < 0.58 ? 'Giant' : r < 0.9 ? 'Large' : 'Normal';
      } else {
        nest.eggSize = rollRandomEggSize();
      }
      nest.stolenByPlayerId = null;
      nest.respawnAt = 0;
      nest.returnedFlashUntil = now + 2600;
      count++;
    }
    return count;
  }

  private teleportPlayerToBaseWithoutEggs(reason: string): void {
    if (!this.playerState) return;
    const lp = this.playerState;
    lp.carriedEggs = [];
    lp.knockdownUntil = 0;
    lp.anim = 'idle';
    lp.hp = lp.maxHp ?? 100;
    const anchor = BASE_ANCHORS[lp.baseIndex] ?? BASE_ANCHORS[0];
    lp.x = anchor.x;
    lp.y = 0;
    lp.z = anchor.z - 2.0;
    lp.yaw = Math.PI;
    lp.currentLevel = 0;
    this.emit({
      type: 'player_respawn',
      x: lp.x,
      y: 0,
      z: lp.z,
      reason,
      killer: 'Opaque Reset Layer',
    });
  }

  private triggerOpaqueResetWave(now: number, triggeredBy: string, luckyBoost: boolean): void {
    const wave = this.eggResetWave;
    wave.active = true;
    wave.phaseEndsAt = now + EGG_RESET_WAVE_DURATION_MS;
    wave.nextWaveAt = wave.phaseEndsAt + EGG_RESET_WAVE_INTERVAL_MS;
    wave.luckyWave = luckyBoost;
    wave.lastTriggeredBy = triggeredBy;

    if (this.playerState && (this.playerState.z < SAFE_ZONE_Z + 0.5 || this.playerState.carriedEggs.length > 0)) {
      this.teleportPlayerToBaseWithoutEggs(
        'Opaque Reset Layer activated! Returned to Base without any eggs while new eggs spawn (10s).'
      );
    }

    for (const sim of this.levels.values()) {
      const b = sim.boss;
      b.x = b.homeX;
      b.z = b.homeZ;
      b.yaw = b.homeX < 0 ? Math.PI * 0.25 : -Math.PI * 0.25;
      b.state = 'sleep';
      b.stateTimer = 0;
      b.targetPlayerId = null;
      b.stolenNestId = null;
    }

    this.emit({
      type: 'event',
      kind: 'special_event',
      message: `OPAQUE RESET LAYER ACTIVE (10s)! All players teleported to Base with no eggs — fresh ${luckyBoost ? 'LUCKY GIANT ' : ''}eggs spawning!`,
    });
    if (this.cloudEnabled && this.inLobby) {
      updateCloudLobbyState(this.lobbyId, {
        eggWaveActive: true,
        eggWavePhaseEndsAt: wave.phaseEndsAt,
        eggWaveNextAt: wave.nextWaveAt,
        eggWaveLucky: luckyBoost,
      }).catch(() => {});
    }
  }

  private finishOpaqueResetWave(now: number): void {
    const wave = this.eggResetWave;
    const lucky = Boolean(wave.luckyWave);
    wave.active = false;
    wave.phaseEndsAt = now + EGG_RESET_WAVE_INTERVAL_MS;
    wave.nextWaveAt = now + EGG_RESET_WAVE_INTERVAL_MS;
    wave.lastTriggeredBy = null;
    for (let lv = 1; lv <= TOTAL_LEVELS; lv++) {
      this.respawnEggsForLevel(lv, lucky);
    }
    this.emit({
      type: 'event',
      kind: 'unlocked',
      message: `Opaque Layer lifted! Brand-new ${lucky ? 'LUCKY GIANT ' : ''}eggs spawned across all 50 Bosses! Next wave in 2:00.`,
    });
    wave.luckyWave = false;
  }

  private syncPlayerState(): void {
    if (!this.profile || !this.playerState) return;
    const prof = this.profile;
    const lp = this.playerState;
    lp.name = prof.name;
    lp.unlockedLevel = prof.unlockedLevel;
    lp.completedLevel50 = prof.completedLevel50;
    lp.customization = { ...prof.customization };
    lp.equippedTrailId = prof.equippedTrailId;
    lp.equippedWeaponId = prof.equippedWeaponId;
    lp.baseLevel = 1 + prof.upgrades.baseExpansion;
    lp.rebirths = prof.rebirths;
    lp.incomePerSec = getPlayerIncomePerSecond(prof, this.activeEvent?.id ?? null);
    lp.hatchSlots = prof.hatchSlots.map((s) => ({ ...s }));
    lp.basePets = prof.pets.filter((p) => p.placedInBase).slice(0, getMaxBasePetSlots(prof));
    lp.followerPets = [];
    lp.vaultMoney = prof.vaultMoney;
  }

  private buildVisibleLobbyPlayers(): LobbyPlayerState[] {
    const list: LobbyPlayerState[] = [];
    if (this.playerState) {
      list.push({ ...this.playerState });
    }
    if (!this.cloudEnabled) return list;

    for (const rp of this.remoteLobbyPlayers) {
      if (this.cloudUid && rp.uid === this.cloudUid) continue;
      if (this.profile && rp.playerId === this.profile.playerId) continue;
      if (rp.invisible && !this.isSuperAdmin) continue;
      const carriedEggs =
        rp.carriedCount > 0 && rp.carriedEggId && EGG_MAP[rp.carriedEggId]
          ? Array.from({ length: Math.min(4, rp.carriedCount) }, (_, idx) => ({
              eggId: rp.carriedEggId,
              eggSize: (EGG_SIZE_ORDER.includes(rp.carriedEggSize as EggSize)
                ? rp.carriedEggSize
                : 'Normal') as EggSize,
              levelId: Math.max(1, rp.currentLevel || 1),
              stolenFromNestId: `remote_${rp.uid}_${idx}`,
              bossId: `boss_l${Math.max(1, Math.min(TOTAL_LEVELS, rp.currentLevel || 1))}`,
            }))
          : [];
      list.push({
        playerId: rp.playerId,
        name: rp.name,
        baseIndex: rp.baseIndex,
        currentLevel: rp.currentLevel,
        unlockedLevel: rp.unlockedLevel,
        completedLevel50: rp.completedLevel50,
        x: rp.x,
        y: rp.y,
        z: rp.z,
        yaw: rp.yaw,
        anim: (rp.anim as LobbyPlayerState['anim']) || 'idle',
        carriedEggs,
        customization: {
          outfitId: rp.outfitId,
          hatId: rp.hatId,
          accessoryId: rp.accessoryId,
          skinTone: rp.skinTone,
          shoesId: rp.shoesId,
          glovesId: rp.glovesId,
          auraId: rp.auraId,
          runEffectId: rp.runEffectId,
          petFormation: 'arc',
        },
        equippedTrailId: rp.equippedTrailId || null,
        equippedWeaponId: rp.equippedWeaponId || null,
        onTreadmillTier: null,
        baseLevel: rp.baseLevel,
        rebirths: rp.rebirths,
        incomePerSec: rp.incomePerSec,
        gateShieldUntil: 0,
        knockdownUntil: 0,
        hatchSlots: [],
        basePets: [],
        followerPets: [],
        vaultMoney: 0,
        hp: rp.hp,
        maxHp: rp.maxHp,
      });
    }
    return list;
  }

  private buildLobbySummary(): LobbySummary {
    const visiblePlayers = this.buildVisibleLobbyPlayers();
    return {
      id: this.lobbyId,
      name: this.lobbyName,
      code: this.lobbyCode,
      isPrivate: this.lobbyIsPrivate,
      isSystemPublic: this.lobbyIsSystemPublic,
      serverNumber: this.lobbyServerNumber || null,
      hostPlayerId: this.lobbyHostPlayerId ?? this.profile?.playerId ?? null,
      invitePermission: this.lobbyInvitePermission,
      inviteToken: this.lobbyInviteToken,
      playerCount: this.inLobby ? visiblePlayers.length : 0,
      maxPlayers: toLobbyCap(this.lobbyMaxPlayers),
      bossFightActive: this.finalBoss.active && this.finalBoss.phase !== 'defeated',
      players: this.inLobby
        ? visiblePlayers.map((p) => ({
            playerId: p.playerId,
            name: p.name,
            currentLevel: p.currentLevel,
            unlockedLevel: p.unlockedLevel,
            rebirths: p.rebirths,
            isHost: p.playerId === (this.lobbyHostPlayerId ?? this.profile?.playerId),
          }))
        : [],
    };
  }

  private buildPublicLobbiesList(): LobbySummary[] {
    if (!this.cloudEnabled) {
      return [this.buildLobbySummary()];
    }

    const byId = new Map<string, MpLobbyDoc>();
    for (const doc of this.cachedPublicLobbies) {
      if (doc.status === 'open' && !doc.isPrivate) {
        byId.set(doc.lobbyId, doc);
      }
    }

    const list: LobbySummary[] = [];
    for (let i = 1; i <= CLOUD_PUBLIC_SERVER_COUNT; i++) {
      const id = `pub_server_${i}`;
      const code = `PUB${String(i).padStart(2, '0')}`;
      const existing = byId.get(id);
      const isCurrent = this.inLobby && this.lobbyId === id;
      if (isCurrent) {
        list.push(this.buildLobbySummary());
      } else if (existing) {
        list.push({
          id: existing.lobbyId,
          name: existing.name,
          code: existing.code,
          isPrivate: false,
          isSystemPublic: true,
          serverNumber: i,
          hostPlayerId: existing.hostPlayerId || null,
          invitePermission: existing.invitePermission,
          inviteToken: existing.inviteToken,
          playerCount: existing.playerCount,
          maxPlayers: toLobbyCap(existing.maxPlayers),
          bossFightActive: existing.finalBossActive,
          players: [],
        });
      } else {
        list.push({
          id,
          name: `Public Server ${i}`,
          code,
          isPrivate: false,
          isSystemPublic: true,
          serverNumber: i,
          hostPlayerId: null,
          invitePermission: 'anyone',
          inviteToken: code,
          playerCount: 0,
          maxPlayers: 5,
          bossFightActive: false,
          players: [],
        });
      }
      byId.delete(id);
    }

    // Include any extra admin-created public cloud servers
    for (const extra of byId.values()) {
      list.push({
        id: extra.lobbyId,
        name: extra.name,
        code: extra.code,
        isPrivate: false,
        isSystemPublic: extra.isSystemPublic,
        serverNumber: extra.serverNumber || null,
        hostPlayerId: extra.hostPlayerId || null,
        invitePermission: extra.invitePermission,
        inviteToken: extra.inviteToken,
        playerCount: extra.playerCount,
        maxPlayers: toLobbyCap(extra.maxPlayers),
        bossFightActive: extra.finalBossActive,
        players: [],
      });
    }

    return list;
  }

  private buildGlobalLeaderboard(): GlobalLeaderboardData {
    const rows: GlobalLeaderboardData['richest'] = [];
    const seen = new Set<string>();
    if (this.profile) {
      seen.add(this.profile.playerId);
      rows.push({
        rank: 1,
        playerId: this.profile.playerId,
        name: this.profile.name,
        outfitId: this.profile.customization.outfitId,
        skinTone: this.profile.customization.skinTone,
        totalEarned: Math.floor(this.profile.totalEarned),
        money: Math.floor(this.profile.money),
        highestLevel: Math.max(1, this.profile.stats.maxLevelReached),
        petsCollected: this.profile.pets.length,
        discoveredPets: this.profile.discoveredPetIds.length,
        bossesDefeated: this.profile.stats.bossesDefeated || 0,
        bossesEscaped: this.profile.stats.bossesEscaped,
        rebirths: this.profile.rebirths,
      });
    }

    for (const rp of this.remoteLobbyPlayers) {
      if (seen.has(rp.playerId) || (rp.invisible && !this.isSuperAdmin)) continue;
      seen.add(rp.playerId);
      rows.push({
        rank: 1,
        playerId: rp.playerId,
        name: rp.name,
        outfitId: rp.outfitId,
        skinTone: rp.skinTone,
        totalEarned: Math.floor(rp.totalEarned),
        money: Math.floor(rp.money),
        highestLevel: Math.max(1, rp.currentLevel),
        petsCollected: rp.petsCollected,
        discoveredPets: Math.min(350, rp.petsCollected),
        bossesDefeated: rp.bossesDefeated,
        bossesEscaped: 0,
        rebirths: rp.rebirths,
      });
    }

    for (const mp of this.remoteMainLobbyPlayers) {
      if (seen.has(mp.playerId) || (mp.invisible && !this.isSuperAdmin)) continue;
      seen.add(mp.playerId);
      rows.push({
        rank: 1,
        playerId: mp.playerId,
        name: mp.name,
        outfitId: mp.outfitId,
        skinTone: mp.skinTone,
        totalEarned: Math.floor(mp.money),
        money: Math.floor(mp.money),
        highestLevel: 1,
        petsCollected: 0,
        discoveredPets: 0,
        bossesDefeated: mp.bossesDefeated,
        bossesEscaped: 0,
        rebirths: mp.rebirths,
      });
    }

    const rankBy = (cmp: (a: (typeof rows)[number], b: (typeof rows)[number]) => number) =>
      [...rows].sort(cmp).map((r, idx) => ({ ...r, rank: idx + 1 }));

    return {
      updatedAt: Date.now(),
      richest: rankBy((a, b) => b.totalEarned - a.totalEarned),
      highestLevel: rankBy((a, b) => b.highestLevel - a.highestLevel),
      petCollectors: rankBy((a, b) => b.petsCollected - a.petsCollected),
      bossHunters: rankBy((a, b) => b.bossesDefeated - a.bossesDefeated),
    };
  }

  private buildLobbyLeaderboard(): LobbyLeaderboardEntry[] {
    const entries: LobbyLeaderboardEntry[] = [];
    if (this.profile && this.playerState) {
      let maxIdx = 0;
      for (const p of this.profile.pets) {
        const def = PET_MAP[p.petId];
        if (def && def.rarityIndex > maxIdx) maxIdx = def.rarityIndex;
      }
      entries.push({
        playerId: this.profile.playerId,
        name: this.profile.name,
        outfitId: this.profile.customization.outfitId,
        skinTone: this.profile.customization.skinTone,
        hatId: this.profile.customization.hatId,
        currentLevel: Math.max(this.playerState.currentLevel, this.profile.stats.maxLevelReached),
        totalEarned: Math.floor(this.profile.totalEarned),
        money: Math.floor(this.profile.money),
        eggsStolen: this.profile.quests.eggsStolen,
        petsCollected: this.profile.pets.length,
        highestPetRarity: (RARITY_ORDER[maxIdx] ?? 'Common') as Rarity,
        incomePerSec: getPlayerIncomePerSecond(this.profile, this.activeEvent?.id ?? null),
        bossesEscaped: this.profile.stats.bossesEscaped,
        bossesDefeated: this.profile.stats.bossesDefeated || 0,
        rebirths: this.profile.rebirths,
        rank: 1,
      });
    }

    if (this.cloudEnabled) {
      for (const rp of this.remoteLobbyPlayers) {
        if (this.cloudUid && rp.uid === this.cloudUid) continue;
        if (this.profile && rp.playerId === this.profile.playerId) continue;
        if (rp.invisible && !this.isSuperAdmin) continue;
        entries.push({
          playerId: rp.playerId,
          name: rp.name,
          outfitId: rp.outfitId,
          skinTone: rp.skinTone,
          hatId: rp.hatId,
          currentLevel: rp.currentLevel,
          totalEarned: Math.floor(rp.totalEarned),
          money: Math.floor(rp.money),
          eggsStolen: rp.eggsStolen,
          petsCollected: rp.petsCollected,
          highestPetRarity: 'Epic',
          incomePerSec: rp.incomePerSec,
          bossesEscaped: 0,
          bossesDefeated: rp.bossesDefeated,
          rebirths: rp.rebirths,
          rank: 1,
        });
      }
    }

    entries.sort((a, b) => b.totalEarned - a.totalEarned);
    return entries.map((e, idx) => ({ ...e, rank: idx + 1 }));
  }

  private buildMainLobbySnapshot(): MainLobbySnapshot {
    const players: MainLobbyPlayerState[] = [];
    if (this.mainLobbyPlayer) {
      players.push({ ...this.mainLobbyPlayer });
    }
    if (this.cloudEnabled) {
      for (const mp of this.remoteMainLobbyPlayers) {
        if (this.cloudUid && mp.uid === this.cloudUid) continue;
        if (this.profile && mp.playerId === this.profile.playerId) continue;
        if (mp.invisible && !this.isSuperAdmin) continue;
        players.push({
          playerId: mp.playerId,
          name: mp.name,
          x: mp.x,
          y: mp.y,
          z: mp.z,
          yaw: mp.yaw,
          anim: (mp.anim as MainLobbyPlayerState['anim']) || 'idle',
          customization: {
            outfitId: mp.outfitId,
            hatId: mp.hatId,
            accessoryId: 'backpack',
            skinTone: mp.skinTone,
            shoesId: 'classic',
            glovesId: 'none',
            auraId: 'none',
            runEffectId: 'dust',
            petFormation: 'arc',
          },
          equippedTrailId: mp.equippedTrailId || null,
          rebirths: mp.rebirths,
          money: mp.money,
          bossesDefeated: mp.bossesDefeated,
        });
      }
    }

    const totalArenaPlayers = this.cachedPublicLobbies.reduce((sum, l) => sum + l.playerCount, 0);
    return {
      serverTime: Date.now(),
      onlineCount: players.length,
      capacity: 120,
      players,
      publicServerCount: this.cloudEnabled ? CLOUD_PUBLIC_SERVER_COUNT : 1,
      totalArenaPlayers: Math.max(this.inLobby ? 1 : 0, totalArenaPlayers),
    };
  }

  private buildSnapshot(): LobbySnapshot {
    const center = Math.max(1, Math.min(TOTAL_LEVELS, this.playerState?.currentLevel || 1));
    const nests: WorldNestState[] = [];
    const bosses: WorldBossState[] = [];

    for (let lv = 1; lv <= TOTAL_LEVELS; lv++) {
      const sim = this.levels.get(lv);
      if (!sim) continue;
      bosses.push({ ...sim.boss });
      if (lv >= Math.max(1, center - 5) && lv <= Math.min(TOTAL_LEVELS, center + 12)) {
        for (const n of sim.nests) nests.push({ ...n });
      }
    }

    return {
      lobby: this.buildLobbySummary(),
      serverTime: Date.now(),
      players: this.buildVisibleLobbyPlayers(),
      nests,
      bosses,
      activeEvent: this.activeEvent,
      trades: [],
      leaderboard: this.buildLobbyLeaderboard(),
      finalBoss: {
        ...this.finalBoss,
        hazards: this.finalBoss.hazards.map((h) => ({ ...h })),
        minions: this.finalBoss.minions.map((m) => ({ ...m })),
      },
      eggResetWave: { ...this.eggResetWave },
    };
  }

  private teardownMainLobbyCloud(): void {
    if (this.unsubMainLobby) {
      this.unsubMainLobby();
      this.unsubMainLobby = null;
    }
    this.remoteMainLobbyPlayers = [];
    if (this.cloudEnabled) {
      leaveMainLobbyPresence().catch(() => {});
    }
  }

  private teardownArenaCloud(): void {
    const oldLobbyId = this.lobbyId;
    if (this.unsubLobbyDoc) {
      this.unsubLobbyDoc();
      this.unsubLobbyDoc = null;
    }
    if (this.unsubLobbyPlayers) {
      this.unsubLobbyPlayers();
      this.unsubLobbyPlayers = null;
    }
    const remainingCount = this.remoteLobbyPlayers.filter(
      (rp) => rp.uid !== this.cloudUid
    ).length;
    this.remoteLobbyPlayers = [];
    if (this.cloudEnabled && oldLobbyId) {
      leaveLobbyPlayer(oldLobbyId).catch(() => {});
      updateCloudLobbyState(oldLobbyId, { playerCount: Math.max(0, remainingCount) }).catch(() => {});
    }
  }

  private async refreshPublicLobbies(): Promise<void> {
    if (!this.cloudEnabled) return;
    try {
      this.cachedPublicLobbies = await listOpenPublicCloudLobbies();
      this.lastPublicListRefreshAt = Date.now();
    } catch {
      // keep existing cache
    }
  }

  private pushMainLobbyPresenceIfNeeded(force = false): void {
    if (!this.cloudEnabled || !this.inMainLobby || !this.mainLobbyPlayer || !this.profile) return;
    const now = Date.now();
    const mp = this.mainLobbyPlayer;
    const key = `${Math.round(mp.x * 5)},${Math.round(mp.y * 5)},${Math.round(mp.z * 5)},${Math.round(mp.yaw * 5)},${mp.anim},${mp.name},${this.isSuperAdmin && this.god.invisible}`;
    if (!force && now - this.lastMainPresenceSyncAt < 850) return;
    if (!force && key === this.lastMainPresenceKey && now - this.lastMainPresenceSyncAt < 25_000) return;
    this.lastMainPresenceSyncAt = now;
    this.lastMainPresenceKey = key;

    upsertMainLobbyPresence(
      {
        playerId: this.profile.playerId,
        name: this.profile.name,
        x: mp.x,
        y: mp.y,
        z: mp.z,
        yaw: mp.yaw,
        anim: mp.anim,
        outfitId: this.profile.customization.outfitId,
        hatId: this.profile.customization.hatId,
        skinTone: this.profile.customization.skinTone,
        equippedTrailId: this.profile.equippedTrailId || '',
        rebirths: this.profile.rebirths,
        money: this.profile.money,
        bossesDefeated: this.profile.stats.bossesDefeated || 0,
        invisible: this.isSuperAdmin ? this.god.invisible : false,
        active: true,
      },
      this.isSuperAdmin
    ).catch(() => {});
  }

  private pushArenaPlayerPresenceIfNeeded(force = false): void {
    if (!this.cloudEnabled || !this.inLobby || !this.playerState || !this.profile) return;
    const now = Date.now();
    const lp = this.playerState;
    const prof = this.profile;
    const firstEgg = lp.carriedEggs[0];
    const key = `${Math.round(lp.x * 4)},${Math.round(lp.y * 4)},${Math.round(lp.z * 4)},${Math.round(lp.yaw * 4)},${lp.anim},${lp.currentLevel},${lp.carriedEggs.length},${lp.baseIndex},${this.isSuperAdmin && this.god.invisible}`;
    if (!force && now - this.lastArenaPresenceSyncAt < 850) return;
    if (!force && key === this.lastArenaPresenceKey && now - this.lastArenaPresenceSyncAt < 25_000) return;
    this.lastArenaPresenceSyncAt = now;
    this.lastArenaPresenceKey = key;

    upsertLobbyPlayer(
      this.lobbyId,
      {
        playerId: prof.playerId,
        name: prof.name,
        baseIndex: lp.baseIndex,
        currentLevel: lp.currentLevel,
        unlockedLevel: prof.unlockedLevel,
        completedLevel50: prof.completedLevel50,
        x: lp.x,
        y: lp.y,
        z: lp.z,
        yaw: lp.yaw,
        anim: lp.anim,
        outfitId: prof.customization.outfitId,
        hatId: prof.customization.hatId,
        accessoryId: prof.customization.accessoryId,
        skinTone: prof.customization.skinTone,
        shoesId: prof.customization.shoesId,
        glovesId: prof.customization.glovesId,
        auraId: prof.customization.auraId,
        runEffectId: prof.customization.runEffectId,
        equippedTrailId: prof.equippedTrailId || '',
        equippedWeaponId: prof.equippedWeaponId || '',
        carriedCount: lp.carriedEggs.length,
        carriedEggId: firstEgg?.eggId || '',
        carriedEggSize: firstEgg?.eggSize || '',
        baseLevel: lp.baseLevel,
        rebirths: prof.rebirths,
        money: prof.money,
        totalEarned: prof.totalEarned,
        incomePerSec: lp.incomePerSec,
        eggsStolen: prof.quests.eggsStolen,
        petsCollected: prof.pets.length,
        bossesDefeated: prof.stats.bossesDefeated || 0,
        hp: lp.hp ?? 100,
        maxHp: lp.maxHp ?? 100,
        invisible: this.isSuperAdmin ? this.god.invisible : false,
        active: true,
      },
      this.isSuperAdmin
    ).catch(() => {});
  }

  private enterArenaLobby(opts?: {
    lobbyId?: string;
    name?: string;
    code?: string;
    isPrivate?: boolean;
    isSystemPublic?: boolean;
    serverNumber?: number;
    maxPlayers?: number;
    hostPlayerId?: string | null;
    hostUid?: string | null;
    invitePermission?: 'host_only' | 'anyone';
    inviteToken?: string;
    baseIndex?: number;
  }): void {
    if (!this.profile) return;
    this.teardownMainLobbyCloud();
    this.teardownArenaCloud();

    this.lobbyId = opts?.lobbyId || 'pub_server_1';
    this.lobbyName =
      sanitizeName(opts?.name || '') ||
      (this.cloudEnabled ? 'Public Server 1' : 'Public Server 1 (Offline Solo)');
    this.lobbyCode = opts?.code || 'PUB01';
    this.lobbyIsPrivate = Boolean(opts?.isPrivate);
    this.lobbyIsSystemPublic = opts?.isSystemPublic ?? !this.lobbyIsPrivate;
    this.lobbyServerNumber = opts?.serverNumber ?? 1;
    this.lobbyMaxPlayers = Math.max(3, Math.min(5, opts?.maxPlayers ?? 5));
    this.lobbyHostPlayerId = opts?.hostPlayerId ?? this.profile.playerId;
    this.lobbyHostUid = opts?.hostUid ?? this.cloudUid;
    this.lobbyInvitePermission = opts?.invitePermission ?? 'anyone';
    this.lobbyInviteToken = opts?.inviteToken || this.lobbyCode;

    const chosenBaseIndex = Math.max(0, Math.min(4, opts?.baseIndex ?? 0));
    const anchor = BASE_ANCHORS[chosenBaseIndex] ?? BASE_ANCHORS[0];
    this.playerState = {
      playerId: this.profile.playerId,
      name: this.profile.name,
      baseIndex: chosenBaseIndex,
      currentLevel: 0,
      unlockedLevel: this.profile.unlockedLevel,
      completedLevel50: this.profile.completedLevel50,
      x: anchor.x,
      y: 0,
      z: anchor.z - 2.0,
      yaw: Math.PI,
      anim: 'idle',
      carriedEggs: [],
      customization: { ...this.profile.customization },
      equippedTrailId: this.profile.equippedTrailId,
      equippedWeaponId: this.profile.equippedWeaponId,
      onTreadmillTier: null,
      baseLevel: 1 + this.profile.upgrades.baseExpansion,
      rebirths: this.profile.rebirths,
      incomePerSec: getPlayerIncomePerSecond(this.profile, this.activeEvent?.id ?? null),
      gateShieldUntil: 0,
      knockdownUntil: 0,
      hatchSlots: this.profile.hatchSlots.map((s) => ({ ...s })),
      basePets: this.profile.pets.filter((p) => p.placedInBase).slice(0, getMaxBasePetSlots(this.profile)),
      followerPets: [],
      vaultMoney: this.profile.vaultMoney,
      hp: 100,
      maxHp: 100,
    };
    this.inMainLobby = false;
    this.inLobby = true;

    if (this.cloudEnabled) {
      const targetLobbyId = this.lobbyId;
      this.unsubLobbyDoc = subscribeLobbyDoc(targetLobbyId, (doc) => {
        if (!this.inLobby || this.lobbyId !== targetLobbyId) return;
        if (!doc || doc.status === 'closed') {
          this.emit({ type: 'event', kind: 'info', message: 'This Cloud Lobby was closed by the host or admin.' });
          this.handleMessage({ type: 'leave_lobby' });
          return;
        }
        this.lobbyName = doc.name;
        this.lobbyHostPlayerId = doc.hostPlayerId;
        this.lobbyHostUid = doc.hostUid;
        this.lobbyInvitePermission = doc.invitePermission;
        if (doc.broadcastAt > this.lastSeenBroadcastAt && doc.broadcastMsg) {
          this.lastSeenBroadcastAt = doc.broadcastAt;
          this.emit({ type: 'event', kind: 'broadcast', message: doc.broadcastMsg });
        }
        if (doc.activeEventId && doc.activeEventEndsAt > Date.now()) {
          const def = SPECIAL_EVENTS.find((e) => e.id === doc.activeEventId);
          if (def && (!this.activeEvent || this.activeEvent.id !== def.id)) {
            this.activeEvent = {
              id: def.id,
              name: def.name,
              description: def.description,
              accentColor: def.accentColor,
              startedAt: Date.now(),
              endsAt: doc.activeEventEndsAt,
            };
          }
        }
        if (doc.eggWaveActive && !this.eggResetWave.active && doc.eggWavePhaseEndsAt > Date.now()) {
          this.eggResetWave.active = true;
          this.eggResetWave.phaseEndsAt = doc.eggWavePhaseEndsAt;
          this.eggResetWave.nextWaveAt = doc.eggWaveNextAt;
          this.eggResetWave.luckyWave = doc.eggWaveLucky;
          if (this.playerState && (this.playerState.z < SAFE_ZONE_Z + 0.5 || this.playerState.carriedEggs.length > 0)) {
            this.teleportPlayerToBaseWithoutEggs('Opaque Reset Layer activated by another player!');
          }
        }
      });

      this.unsubLobbyPlayers = subscribeLobbyPlayers(targetLobbyId, (players) => {
        if (!this.inLobby || this.lobbyId !== targetLobbyId) return;
        this.remoteLobbyPlayers = players;
        // Detect if local player was kicked by host/admin
        const hasSelf = players.some((p) => p.uid === this.cloudUid);
        if (
          this.lastArenaPresenceSyncAt > 0 &&
          Date.now() - this.lastArenaPresenceSyncAt > 4000 &&
          !hasSelf &&
          players.length > 0
        ) {
          this.emit({ type: 'event', kind: 'error', message: 'You were removed from the lobby by the host.' });
          this.handleMessage({ type: 'leave_lobby' });
          return;
        }
        // Resolve baseIndex collision cleanly if two players grabbed the same base simultaneously
        if (this.playerState && this.cloudUid) {
          const takenByEarlier = new Set(
            players
              .filter((p) => p.uid !== this.cloudUid && p.uid < this.cloudUid!)
              .map((p) => p.baseIndex)
          );
          if (takenByEarlier.has(this.playerState.baseIndex)) {
            const allTaken = new Set(players.filter((p) => p.uid !== this.cloudUid).map((p) => p.baseIndex));
            const free = [0, 1, 2, 3, 4].find((idx) => !allTaken.has(idx));
            if (free !== undefined) {
              this.playerState.baseIndex = free;
              const newAnchor = BASE_ANCHORS[free] ?? BASE_ANCHORS[0];
              if (this.playerState.z >= SAFE_ZONE_Z) {
                this.playerState.x = newAnchor.x;
                this.playerState.z = newAnchor.z - 2.0;
              }
              this.pushArenaPlayerPresenceIfNeeded(true);
            }
          }
        }
      });

      this.pushArenaPlayerPresenceIfNeeded(true);
    }

    this.emit({
      type: 'lobby_joined',
      snapshot: this.buildSnapshot(),
      profile: this.profile,
    });
  }

  private async joinOrOpenCloudArena(req: {
    mode: 'matchmake' | 'join' | 'create';
    lobbyId?: string;
    code?: string;
    inviteToken?: string;
    name?: string;
    isPrivate?: boolean;
    maxPlayers?: number;
    invitePermission?: 'host_only' | 'anyone';
  }): Promise<void> {
    if (!this.profile) return;
    if (!this.cloudEnabled) {
      this.enterArenaLobby({
        lobbyId: req.lobbyId || 'pub_server_1',
        name: req.name || 'Public Server 1 (Offline Solo)',
        code: req.code || 'SOLO50',
        isPrivate: Boolean(req.isPrivate),
      });
      return;
    }

    const now = Date.now();
    try {
      await this.refreshPublicLobbies();

      if (req.mode === 'create') {
        const isPrivate = Boolean(req.isPrivate);
        const code = makeRandomCode();
        const maxPlayers = Math.max(3, Math.min(5, req.maxPlayers ?? 5));
        const invitePermission = req.invitePermission === 'anyone' ? 'anyone' : 'host_only';
        const lobbyId = isPrivate ? `priv_${code}` : `pub_custom_${code.toLowerCase()}`;
        const name = sanitizeName(req.name || '') || (isPrivate ? `${this.profile.name}'s Private Room` : `Cloud Arena ${code}`);
        const created = await createOrOpenCloudLobby({
          lobbyId,
          name,
          code,
          isPrivate,
          isSystemPublic: !isPrivate,
          serverNumber: 0,
          hostPlayerId: this.profile.playerId,
          invitePermission,
          inviteToken: code,
          maxPlayers,
          playerCount: 1,
          eggWaveNextAt: now + EGG_RESET_WAVE_INTERVAL_MS,
        });
        if (!created) throw new Error('Could not create Cloud Lobby.');
        this.enterArenaLobby({
          lobbyId: created.lobbyId,
          name: created.name,
          code: created.code,
          isPrivate: created.isPrivate,
          isSystemPublic: created.isSystemPublic,
          serverNumber: created.serverNumber,
          maxPlayers: created.maxPlayers,
          hostPlayerId: created.hostPlayerId,
          hostUid: created.hostUid,
          invitePermission: created.invitePermission,
          inviteToken: created.inviteToken,
          baseIndex: 0,
        });
        return;
      }

      let targetDoc: MpLobbyDoc | null = null;
      let targetServerNum = 1;

      if (req.mode === 'matchmake') {
        // Prefer an open public server that already has players (< maxPlayers) so friends play together!
        const openWithPlayers = this.cachedPublicLobbies
          .filter((l) => l.status === 'open' && !l.isPrivate && l.playerCount > 0 && l.playerCount < l.maxPlayers)
          .sort((a, b) => b.playerCount - a.playerCount);
        if (openWithPlayers.length > 0) {
          targetDoc = openWithPlayers[0];
          targetServerNum = targetDoc.serverNumber || 1;
        } else {
          const openAny = this.cachedPublicLobbies.find(
            (l) => l.status === 'open' && !l.isPrivate && l.playerCount < l.maxPlayers
          );
          if (openAny) {
            targetDoc = openAny;
            targetServerNum = openAny.serverNumber || 1;
          } else {
            targetServerNum = 1;
            targetDoc = await createOrOpenCloudLobby({
              lobbyId: 'pub_server_1',
              name: 'Public Server 1',
              code: 'PUB01',
              isPrivate: false,
              isSystemPublic: true,
              serverNumber: 1,
              hostPlayerId: this.profile.playerId,
              invitePermission: 'anyone',
              inviteToken: 'PUB01',
              maxPlayers: 5,
              playerCount: 1,
              eggWaveNextAt: now + EGG_RESET_WAVE_INTERVAL_MS,
            });
          }
        }
      } else {
        // Explicit join by lobbyId, code, or inviteToken
        const rawCode = String(req.code || req.inviteToken || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (req.lobbyId) {
          targetDoc = await getCloudLobbyById(req.lobbyId);
          if (!targetDoc && /^pub_server_(\d+)$/.test(req.lobbyId)) {
            const num = Math.max(1, Math.min(CLOUD_PUBLIC_SERVER_COUNT, Number(req.lobbyId.replace('pub_server_', '')) || 1));
            targetServerNum = num;
            const pubCode = `PUB${String(num).padStart(2, '0')}`;
            targetDoc = await createOrOpenCloudLobby({
              lobbyId: req.lobbyId,
              name: `Public Server ${num}`,
              code: pubCode,
              isPrivate: false,
              isSystemPublic: true,
              serverNumber: num,
              hostPlayerId: this.profile.playerId,
              invitePermission: 'anyone',
              inviteToken: pubCode,
              maxPlayers: 5,
              playerCount: 1,
              eggWaveNextAt: now + EGG_RESET_WAVE_INTERVAL_MS,
            });
          }
        } else if (rawCode) {
          // 1) Try deterministic private lobby ID priv_<CODE> via direct getDoc (zero enumeration!)
          targetDoc = await getCloudLobbyById(`priv_${rawCode}`);
          // 2) Try matching open public lobbies by code
          if (!targetDoc) {
            targetDoc = this.cachedPublicLobbies.find((l) => l.code === rawCode || l.inviteToken === rawCode) || null;
          }
          // 3) Try PUB01..PUB25 shortcut
          if (!targetDoc && /^PUB(\d{1,2})$/.test(rawCode)) {
            const num = Math.max(1, Math.min(CLOUD_PUBLIC_SERVER_COUNT, Number(rawCode.replace('PUB', '')) || 1));
            targetServerNum = num;
            targetDoc = await createOrOpenCloudLobby({
              lobbyId: `pub_server_${num}`,
              name: `Public Server ${num}`,
              code: `PUB${String(num).padStart(2, '0')}`,
              isPrivate: false,
              isSystemPublic: true,
              serverNumber: num,
              hostPlayerId: this.profile.playerId,
              invitePermission: 'anyone',
              inviteToken: `PUB${String(num).padStart(2, '0')}`,
              maxPlayers: 5,
              playerCount: 1,
              eggWaveNextAt: now + EGG_RESET_WAVE_INTERVAL_MS,
            });
          }
        }
      }

      if (!targetDoc || targetDoc.status === 'closed') {
        this.emit({ type: 'event', kind: 'error', message: 'Lobby not found or already closed! Check the 6-character room code.' });
        return;
      }

      if (targetDoc.playerCount >= targetDoc.maxPlayers) {
        this.emit({ type: 'event', kind: 'error', message: `${targetDoc.name} is full (${targetDoc.playerCount}/${targetDoc.maxPlayers})!` });
        return;
      }

      const nextCount = Math.min(targetDoc.maxPlayers, targetDoc.playerCount + 1);
      updateCloudLobbyState(targetDoc.lobbyId, { playerCount: nextCount }).catch(() => {});

      this.enterArenaLobby({
        lobbyId: targetDoc.lobbyId,
        name: targetDoc.name,
        code: targetDoc.code,
        isPrivate: targetDoc.isPrivate,
        isSystemPublic: targetDoc.isSystemPublic,
        serverNumber: targetDoc.serverNumber || targetServerNum,
        maxPlayers: targetDoc.maxPlayers,
        hostPlayerId: targetDoc.hostPlayerId,
        hostUid: targetDoc.hostUid,
        invitePermission: targetDoc.invitePermission,
        inviteToken: targetDoc.inviteToken,
        baseIndex: Math.min(4, targetDoc.playerCount),
      });
    } catch {
      this.emit({
        type: 'event',
        kind: 'info',
        message: 'Cloud lobby sync unavailable — entering local arena mode.',
      });
      this.enterArenaLobby({
        lobbyId: req.lobbyId || 'pub_server_1',
        name: req.name || 'Public Server 1',
      });
    }
  }

  private tick(): void {
    const now = Date.now();
    const dt = Math.min(0.15, (now - this.lastTickAt) / 1000);
    this.lastTickAt = now;

    if (this.activeEvent && now >= this.activeEvent.endsAt) {
      this.activeEvent = null;
      this.nextEventAt = now + 50_000;
    } else if (!this.activeEvent && this.inLobby && now >= this.nextEventAt) {
      const def = SPECIAL_EVENTS[this.eventCursor % SPECIAL_EVENTS.length];
      this.eventCursor++;
      this.activeEvent = {
        id: def.id,
        name: def.name,
        description: def.description,
        accentColor: def.accentColor,
        startedAt: now,
        endsAt: now + def.durationSec * 1000,
      };
      this.emit({
        type: 'event',
        kind: 'special_event',
        message: `${def.name} started! ${def.description}`,
      });
    }

    if (this.inMainLobby && this.cloudEnabled) {
      this.pushMainLobbyPresenceIfNeeded(false);
      if (now - this.lastPublicListRefreshAt >= 12_000) {
        void this.refreshPublicLobbies().then(() => {
          if (this.inMainLobby) {
            this.emit({ type: 'lobbies_list', lobbies: this.buildPublicLobbiesList() });
          }
        });
      }
    }

    if (!this.inLobby || !this.profile || !this.playerState) return;
    const prof = this.profile;
    const lp = this.playerState;

    // Placed Base pets automatically generate money directly into player balance
    const ips = getPlayerIncomePerSecond(prof, this.activeEvent?.id ?? null);
    if (prof.vaultMoney > 0) {
      prof.money += prof.vaultMoney;
      prof.vaultMoney = 0;
    }
    if (ips > 0) {
      const gain = ips * dt;
      prof.money += gain;
      prof.totalEarned += gain;
      prof.missions.dailyMoneyEarned += gain;
      lp.vaultMoney = 0;
      lp.incomePerSec = ips;
      if (now - this.lastIncomeSyncAt >= 500) {
        this.lastIncomeSyncAt = now;
        this.emit({ type: 'profile_sync', profile: prof });
        this.saveProfile();
      }
    }

    // Hatch timers
    let slotChanged = false;
    for (const s of prof.hatchSlots) {
      if (s.eggId && !s.ready && s.hatchAt && now >= s.hatchAt) {
        s.ready = true;
        slotChanged = true;
      }
    }
    if (slotChanged) {
      this.syncPlayerState();
      this.emit({ type: 'profile_sync', profile: prof });
      this.saveProfile();
    }

    // Timed Opaque Reset Layer at the Base Line (2 min interval, 10 sec duration)
    if (this.eggResetWave.active) {
      if (lp.z < SAFE_ZONE_Z + 0.5 || lp.carriedEggs.length > 0) {
        this.teleportPlayerToBaseWithoutEggs('Opaque Reset Layer is active — stay in Base until new eggs spawn!');
      }
      if (now >= this.eggResetWave.phaseEndsAt) {
        this.finishOpaqueResetWave(now);
      }
    } else if (now >= this.eggResetWave.nextWaveAt) {
      this.triggerOpaqueResetWave(now, 'Automatic 2-Min Cycle', false);
    }

    // Nest respawns & 50 sleeping/waking/chasing bosses
    for (const sim of this.levels.values()) {
      for (const nest of sim.nests) {
        if (!nest.eggId && nest.respawnAt > 0 && now >= nest.respawnAt) {
          const eggDef = getEggForLevelRarity(sim.levelId, nest.rarityIndex);
          nest.eggId = eggDef.id;
          nest.eggSize = rollRandomEggSize();
          nest.stolenByPlayerId = null;
          nest.respawnAt = 0;
        }
      }

      const boss = sim.boss;
      if ((boss.defeatedUntil ?? 0) > 0) {
        if (now >= (boss.defeatedUntil ?? 0)) {
          boss.defeatedUntil = 0;
          boss.hp = boss.maxHp;
          boss.x = boss.homeX;
          boss.z = boss.homeZ;
          boss.yaw = boss.homeX < 0 ? Math.PI * 0.25 : -Math.PI * 0.25;
          boss.state = 'sleep';
          boss.stateTimer = 0;
        } else {
          continue;
        }
      }
      if (boss.state === 'sleep') continue;

      boss.stateTimer += dt;
      const bossDef = getBossDef(sim.levelId);
      const speedMult = this.activeEvent?.id === 'boss_rush' ? 1.18 : 1;

      if (boss.state === 'wakeup') {
        if (boss.stateTimer >= 0.24) {
          boss.state = 'chase';
          boss.stateTimer = 0;
        }
      } else if (boss.state === 'chase') {
        const stillHasEgg = lp.carriedEggs.some((c) => c.levelId === sim.levelId);
        if (!stillHasEgg || lp.z >= SAFE_ZONE_Z) {
          if (lp.z >= SAFE_ZONE_Z && stillHasEgg) {
            prof.stats.bossesEscaped += 1;
            prof.missions.dailyBossEscapes += 1;
          }
          boss.state = 'return';
          boss.stateTimer = 0;
          boss.targetPlayerId = null;
        } else {
          const dx = lp.x - boss.x;
          const dz = lp.z - boss.z;
          const dist = Math.hypot(dx, dz) || 0.001;
          boss.yaw = Math.atan2(dx, dz);
          const chaseRamp = 1 + Math.min(0.16, boss.stateTimer * 0.065);
          const catchupBoost = dist > 10 ? 1 + Math.min(0.2, (dist - 10) * 0.008) : 1.0;
          const step = boss.chaseSpeed * speedMult * chaseRamp * catchupBoost * dt;
          boss.x += (dx / dist) * Math.min(step, dist);
          boss.z = Math.min(SAFE_ZONE_Z - 1.2, boss.z + (dz / dist) * Math.min(step, dist));

          const catchDist = Math.max(2.1, Math.min(4.6, 1.35 + boss.scale * 0.14));
          if (dist <= catchDist && !(this.isSuperAdmin && this.god.invincible)) {
            // Instant get-up (no fainting freeze!) — only eggs from this boss return to their nests
            const kept = [];
            let returned = 0;
            for (const c of lp.carriedEggs) {
              if (c.levelId === sim.levelId) {
                const nest = sim.nests.find((n) => n.id === c.stolenFromNestId);
                if (nest) {
                  nest.eggId = c.eggId;
                  nest.eggSize = c.eggSize;
                  nest.stolenByPlayerId = null;
                  nest.respawnAt = 0;
                  nest.returnedFlashUntil = now + 2600;
                  returned++;
                }
              } else {
                kept.push(c);
              }
            }
            lp.carriedEggs = kept;
            lp.knockdownUntil = 0;
            boss.state = 'return';
            boss.stateTimer = 0;
            boss.targetPlayerId = null;
            this.emit({
              type: 'event',
              kind: 'caught',
              message: `${bossDef.name} caught you and took back ${returned} egg${returned === 1 ? '' : 's'}!`,
              payload: { playerId: lp.playerId, roarPitchHz: bossDef.roarPitchHz },
            });
          }
        }
      } else if (boss.state === 'return') {
        const dx = boss.homeX - boss.x;
        const dz = boss.homeZ - boss.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.7) {
          boss.x = boss.homeX;
          boss.z = boss.homeZ;
          boss.yaw = 0;
          boss.state = 'sleep';
          boss.stateTimer = 0;
        } else {
          boss.yaw = Math.atan2(dx, dz);
          const step = Math.max(20, boss.chaseSpeed * 1.12) * dt;
          boss.x += (dx / dist) * Math.min(step, dist);
          boss.z += (dz / dist) * Math.min(step, dist);
        }
      }
    }

    this.stepFinalBoss(dt, now);
    this.pushArenaPlayerPresenceIfNeeded(false);
    this.emit({ type: 'state_tick', snapshot: this.buildSnapshot() });
  }

  private damageSoloPlayer(amount: number, killerName: string, pushVx: number, pushVz: number, now: number): boolean {
    if (!this.playerState) return false;
    if (this.isSuperAdmin && this.god.invincible) return false;
    const lp = this.playerState;
    const maxHp = lp.maxHp ?? 100;
    const curHp = typeof lp.hp === 'number' ? lp.hp : maxHp;
    const nextHp = Math.max(0, Math.round(curHp - amount));
    lp.maxHp = maxHp;
    lp.hp = nextHp;

    if (nextHp <= 0) {
      for (const c of lp.carriedEggs) {
        const sim = this.levels.get(c.levelId);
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
      const anchor = BASE_ANCHORS[lp.baseIndex] ?? BASE_ANCHORS[0];
      lp.x = anchor.x;
      lp.y = 0;
      lp.z = anchor.z - 2.0;
      lp.yaw = Math.PI;
      lp.currentLevel = 0;
      this.emit({
        type: 'player_respawn',
        x: lp.x,
        y: 0,
        z: lp.z,
        reason: `Slain by ${killerName}! You respawned back at your Start Base.`,
        killer: killerName,
      });
      this.emit({
        type: 'event',
        kind: 'final_boss',
        message: `${lp.name} was slain by ${killerName} and respawned back at Base!`,
      });
      return true;
    }

    const hw = getArenaHalfWidthAtZ(lp.z) - 2;
    lp.x = Math.max(-hw, Math.min(hw, lp.x + pushVx * 0.55));
    lp.z = Math.max(ARENA_NORTH_WALL_Z + 4, Math.min(FINAL_BOSS_GATE_Z + 10, lp.z + pushVz * 0.55));
    lp.anim = 'hurt';
    this.emit({ type: 'boss_knockback', vx: pushVx, vz: pushVz, damage: amount });
    return false;
  }

  private stepFinalBoss(dt: number, now: number): void {
    const fb = this.finalBoss;
    const lp = this.playerState;
    if (!lp) return;

    if (fb.phase === 'defeated') {
      if (fb.respawnAt && now >= fb.respawnAt) {
        fb.active = false;
        fb.phase = 'dormant';
        fb.phaseLabel = 'Dormant Titan';
        fb.hp = fb.maxHp;
        fb.enraged = false;
        fb.hazards = [];
        fb.minions = [];
        fb.x = FINAL_BOSS_HOME_POS.x;
        fb.z = FINAL_BOSS_HOME_POS.z;
        fb.defeatedAt = null;
        fb.respawnAt = null;
      }
      return;
    }
    if (!fb.active || fb.phase === 'dormant') return;

    if (lp.z > FINAL_BOSS_GATE_Z + 18) {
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

    const enraged = fb.hp <= fb.maxHp * 0.45;
    if (enraged && !fb.enraged) {
      fb.enraged = true;
      fb.phase = 'enraged';
      fb.phaseLabel = 'FINAL SHADOW ONSLAUGHT — ENRAGED!';
      fb.phaseTimer = 1.9;
      this.lastEnragedMinionWaveAt = now;
      for (let i = 0; i < 4 && fb.minions.length < 8; i++) {
        const ang = (i / 4) * Math.PI * 2 + Math.random() * 0.4;
        fb.minions.push({
          id: `emin_${now}_${i}`,
          x: Math.max(-FINAL_BOSS_ARENA_HALF_WIDTH + 5, Math.min(FINAL_BOSS_ARENA_HALF_WIDTH - 5, lp.x + Math.cos(ang) * 16)),
          z: Math.max(ARENA_NORTH_WALL_Z + 8, Math.min(FINAL_BOSS_GATE_Z - 6, lp.z + Math.sin(ang) * 16)),
          yaw: 0,
          hp: 12_000,
          maxHp: 12_000,
          elite: true,
          lastAttackAt: 0,
        });
      }
      this.emit({
        type: 'final_boss_announcement',
        title: 'FINAL PHASE — ABYSSAL MINION SWARM!',
        subtitle: 'ELITE ABYSSAL MINIONS UNLEASHED! Two hits are fatal — survive or respawn at Base!',
        kind: 'phase',
      });
    }

    if (fb.enraged && now - this.lastEnragedMinionWaveAt >= 5200 && fb.minions.length < 8) {
      this.lastEnragedMinionWaveAt = now;
      const waveCount = Math.min(3, 8 - fb.minions.length);
      for (let i = 0; i < waveCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        fb.minions.push({
          id: `emin_${now}_w${i}`,
          x: Math.max(-FINAL_BOSS_ARENA_HALF_WIDTH + 5, Math.min(FINAL_BOSS_ARENA_HALF_WIDTH - 5, fb.x + Math.cos(ang) * 15)),
          z: Math.max(ARENA_NORTH_WALL_Z + 8, Math.min(FINAL_BOSS_GATE_Z - 6, fb.z + Math.sin(ang) * 15)),
          yaw: 0,
          hp: 12_000,
          maxHp: 12_000,
          elite: true,
          lastAttackAt: 0,
        });
      }
    }

    const remainingHazards: FinalBossHazard[] = [];
    for (const h of fb.hazards) {
      if (!h.triggered && now >= h.impactAt) {
        h.triggered = true;
        if (lp.z <= FINAL_BOSS_GATE_Z + 18) {
          const dx = lp.x - h.x;
          const dz = lp.z - h.z;
          const d = Math.hypot(dx, dz);
          if (d <= h.radius + 1.4) {
            const nx = d > 0.1 ? dx / d : 0;
            const nz = d > 0.1 ? dz / d : 1;
            const dmg =
              h.kind === 'area_nova'
                ? enraged ? 55 : 46
                : h.kind === 'charge_lane'
                ? enraged ? 50 : 42
                : h.kind === 'ground_slam'
                ? enraged ? 48 : 40
                : enraged ? 42 : 34;
            const imp = h.kind === 'area_nova' ? 24 : 18;
            this.damageSoloPlayer(dmg, 'ANIMUS WITCH HUNTER', nx * imp, nz * imp, now);
          }
        }
      }
      if (now < h.expiresAt) remainingHazards.push(h);
    }
    fb.hazards = remainingHazards;

    const aliveMinions: FinalBossMinion[] = [];
    for (const m of fb.minions) {
      if (m.hp <= 0) continue;
      if (lp.z <= FINAL_BOSS_GATE_Z + 18) {
        const dx = lp.x - m.x;
        const dz = lp.z - m.z;
        const dist = Math.hypot(dx, dz) || 1;
        const isElite = Boolean(m.elite || enraged);
        const spd = (isElite ? 28.5 : 19.5) + (isElite && dist < 18 ? 4.5 : 0);
        m.x += (dx / dist) * Math.min(dist, spd * dt);
        m.z += (dz / dist) * Math.min(dist, spd * dt);
        m.x = Math.max(-FINAL_BOSS_ARENA_HALF_WIDTH + 3, Math.min(FINAL_BOSS_ARENA_HALF_WIDTH - 3, m.x));
        m.z = Math.max(ARENA_NORTH_WALL_Z + 4, Math.min(FINAL_BOSS_GATE_Z - 2, m.z));
        m.yaw = Math.atan2(dx, dz);
        const strikeRange = isElite ? 3.6 : 3.1;
        const strikeCd = isElite ? 550 : 680;
        if (dist <= strikeRange && now - (m.lastAttackAt ?? 0) >= strikeCd) {
          m.lastAttackAt = now;
          this.damageSoloPlayer(
            isElite ? 52 : 35,
            isElite ? 'Elite Abyssal Minion' : 'Shadow Shade Minion',
            (dx / dist) * (isElite ? 16 : 11),
            (dz / dist) * (isElite ? 16 : 11),
            now
          );
        }
      }
      aliveMinions.push(m);
    }
    fb.minions = aliveMinions;

    if (lp.z > FINAL_BOSS_GATE_Z + 18) return;

    const toX = lp.x - fb.x;
    const toZ = lp.z - fb.z;
    const toDist = Math.hypot(toX, toZ) || 1;
    fb.yaw = Math.atan2(toX, toZ);
    fb.phaseTimer -= dt;
    const speedMult = enraged ? 1.42 : 1.0;

    if (fb.phase === 'charge') {
      const chargeSpeed = 34 * speedMult;
      fb.x += (toX / toDist) * Math.min(toDist, chargeSpeed * dt);
      fb.z += (toZ / toDist) * Math.min(toDist, chargeSpeed * dt);
    } else if (fb.phase !== 'awakening' && fb.phase !== 'roar' && toDist > 11) {
      const stalkSpeed = 13.5 * speedMult;
      fb.x += (toX / toDist) * stalkSpeed * dt;
      fb.z += (toZ / toDist) * stalkSpeed * dt;
    }
    fb.x = Math.max(-FINAL_BOSS_ARENA_HALF_WIDTH + 12, Math.min(FINAL_BOSS_ARENA_HALF_WIDTH - 12, fb.x));
    fb.z = Math.max(ARENA_NORTH_WALL_Z + 18, Math.min(FINAL_BOSS_GATE_Z - 18, fb.z));

    if (toDist <= 8.5 && fb.phase !== 'awakening' && now - this.lastFinalBossMeleeAt >= 850) {
      this.lastFinalBossMeleeAt = now;
      this.damageSoloPlayer(enraged ? 48 : 38, 'ANIMUS WITCH HUNTER', (toX / toDist) * 22, (toZ / toDist) * 22, now);
    }

    if (fb.phaseTimer <= 0) {
      const cycle: FinalBossPhase[] = enraged
        ? ['summon_minions', 'charge', 'dark_energy', 'ground_slam', 'summon_minions', 'area_nova', 'roar']
        : ['roar', 'ground_slam', 'dark_energy', 'charge', 'summon_minions', 'area_nova'];
      const nextPhase = fb.phase === 'awakening' ? 'roar' : cycle[Math.floor(Math.random() * cycle.length)];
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
          x: lp.x,
          z: lp.z,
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
            x: Math.max(-FINAL_BOSS_ARENA_HALF_WIDTH + 6, Math.min(FINAL_BOSS_ARENA_HALF_WIDTH - 6, lp.x + Math.cos(ang) * spread)),
            z: Math.max(ARENA_NORTH_WALL_Z + 8, Math.min(FINAL_BOSS_GATE_Z - 6, lp.z + Math.sin(ang) * spread)),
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
          x: (fb.x + lp.x) * 0.5,
          z: (fb.z + lp.z) * 0.5,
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
              id: `min_${now}_${i}`,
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

  public handleMessage(msg: ClientMessage): void {
    const now = Date.now();

    if (msg.type === 'hello') {
      this.profile = loadLocalProfile(msg.playerId, msg.name);
      if (msg.name && sanitizeName(msg.name)) {
        this.profile.name = sanitizeName(msg.name);
        this.saveProfile(true);
      }
      this.emit({
        type: 'welcome',
        profile: this.profile,
        lobbies: this.buildPublicLobbiesList(),
        globalLeaderboard: this.buildGlobalLeaderboard(),
      });
      return;
    }

    if (!this.profile) return;
    const prof = this.profile;

    if (msg.type === 'enter_main_lobby') {
      this.teardownArenaCloud();
      this.inLobby = false;
      this.playerState = null;
      this.inMainLobby = true;
      this.mainLobbyPlayer = {
        playerId: prof.playerId,
        name: prof.name,
        x: MAIN_LOBBY_SPAWN.x,
        y: 0,
        z: MAIN_LOBBY_SPAWN.z,
        yaw: Math.PI,
        anim: 'idle',
        customization: { ...prof.customization },
        equippedTrailId: prof.equippedTrailId,
        rebirths: prof.rebirths,
        money: prof.money,
        bossesDefeated: prof.stats.bossesDefeated || 0,
      };
      if (this.cloudEnabled) {
        this.teardownMainLobbyCloud();
        this.unsubMainLobby = subscribeMainLobbyPresence((players) => {
          this.remoteMainLobbyPlayers = players;
          if (this.inMainLobby) {
            this.emit({ type: 'main_lobby_tick', snapshot: this.buildMainLobbySnapshot() });
          }
        });
        this.pushMainLobbyPresenceIfNeeded(true);
        void this.refreshPublicLobbies().then(() => {
          if (this.inMainLobby) {
            this.emit({ type: 'lobbies_list', lobbies: this.buildPublicLobbiesList() });
          }
        });
      }
      this.emit({
        type: 'main_lobby_joined',
        snapshot: this.buildMainLobbySnapshot(),
        lobbies: this.buildPublicLobbiesList(),
        globalLeaderboard: this.buildGlobalLeaderboard(),
      });
      return;
    }

    if (msg.type === 'main_lobby_move' && this.inMainLobby && this.mainLobbyPlayer) {
      const dist = Math.hypot(msg.x, msg.z);
      const maxR = MAIN_LOBBY_RADIUS - 1.5;
      this.mainLobbyPlayer.x = dist > maxR ? (msg.x / dist) * maxR : msg.x;
      this.mainLobbyPlayer.z = dist > maxR ? (msg.z / dist) * maxR : msg.z;
      this.mainLobbyPlayer.y = msg.y;
      this.mainLobbyPlayer.yaw = msg.yaw;
      this.mainLobbyPlayer.anim = msg.anim;
      this.pushMainLobbyPresenceIfNeeded(false);
      this.emit({ type: 'main_lobby_tick', snapshot: this.buildMainLobbySnapshot() });
      return;
    }

    if (msg.type === 'request_global_leaderboard') {
      this.emit({ type: 'global_leaderboard', leaderboard: this.buildGlobalLeaderboard() });
      return;
    }

    if (msg.type === 'list_lobbies') {
      if (this.cloudEnabled) {
        void this.refreshPublicLobbies().then(() => {
          this.emit({ type: 'lobbies_list', lobbies: this.buildPublicLobbiesList() });
        });
      } else {
        this.emit({ type: 'lobbies_list', lobbies: this.buildPublicLobbiesList() });
      }
      return;
    }

    if (msg.type === 'play_matchmake' || msg.type === 'quick_join') {
      void this.joinOrOpenCloudArena({ mode: 'matchmake' });
      return;
    }

    if (msg.type === 'join_lobby') {
      void this.joinOrOpenCloudArena({
        mode: 'join',
        lobbyId: msg.lobbyId,
        code: msg.code,
        inviteToken: msg.inviteToken,
      });
      return;
    }

    if (msg.type === 'create_lobby') {
      void this.joinOrOpenCloudArena({
        mode: 'create',
        name: msg.name,
        isPrivate: msg.isPrivate,
        maxPlayers: msg.maxPlayers,
        invitePermission: msg.invitePermission,
      });
      return;
    }

    if (msg.type === 'kick_player' && this.inLobby && this.cloudEnabled) {
      const isHost = this.lobbyHostUid === this.cloudUid || this.isSuperAdmin;
      if (!isHost) {
        this.emit({ type: 'event', kind: 'error', message: 'Only the lobby host can kick players.' });
        return;
      }
      const target = this.remoteLobbyPlayers.find((p) => p.playerId === msg.targetPlayerId);
      if (target) {
        kickLobbyPlayer(this.lobbyId, target.uid).catch(() => {});
        this.emit({ type: 'event', kind: 'info', message: `Removed ${target.name} from the lobby.` });
      }
      return;
    }

    if (msg.type === 'close_lobby' && this.inLobby) {
      if (this.cloudEnabled && (this.lobbyHostUid === this.cloudUid || this.isSuperAdmin)) {
        closeCloudLobby(this.lobbyId).catch(() => {});
      }
      this.teardownArenaCloud();
      this.inLobby = false;
      this.playerState = null;
      this.emit({ type: 'lobby_left' });
      this.handleMessage({ type: 'enter_main_lobby' });
      return;
    }

    if (msg.type === 'transfer_host' && this.inLobby && this.cloudEnabled) {
      if (this.lobbyHostUid !== this.cloudUid && !this.isSuperAdmin) return;
      const target = this.remoteLobbyPlayers.find((p) => p.playerId === msg.targetPlayerId);
      if (target) {
        updateCloudLobbyState(this.lobbyId, { hostUid: target.uid, hostPlayerId: target.playerId }).catch(() => {});
        this.emit({ type: 'event', kind: 'info', message: `Transferred host privileges to ${target.name}.` });
      }
      return;
    }

    if (msg.type === 'leave_lobby') {
      this.teardownArenaCloud();
      this.inLobby = false;
      this.playerState = null;
      this.emit({ type: 'lobby_left' });
      this.handleMessage({ type: 'enter_main_lobby' });
      return;
    }

    if (msg.type === 'start_final_boss' && this.playerState) {
      this.finalBoss.active = true;
      this.finalBoss.phase = 'awakening';
      this.finalBoss.phaseLabel = 'Awakening Ancient Hunter';
      this.finalBoss.phaseTimer = 2.2;
      this.finalBoss.enraged = false;
      this.finalBoss.hazards = [];
      this.finalBoss.minions = [];
      this.finalBoss.hp = this.finalBoss.maxHp;
      this.playerState.maxHp = 100;
      this.playerState.hp = 100;
      this.emit({
        type: 'final_boss_announcement',
        title: 'YOU HAVE REACHED THE FINAL CHALLENGE',
        subtitle: 'ANIMUS WITCH HUNTER AWAKENS! Watch your HP — lethal Abyssal Minions await!',
        kind: 'challenge',
      });
      return;
    }

    if (msg.type === 'attack_final_boss' && this.playerState) {
      const lp = this.playerState;
      if (now - this.lastBossAttackAt < 280) return;
      this.lastBossAttackAt = now;
      if (!this.finalBoss.active) {
        this.finalBoss.active = true;
        this.finalBoss.phase = 'roar';
        this.finalBoss.phaseLabel = 'Thunderous Roar';
        this.finalBoss.phaseTimer = 2.0;
      }
      if (this.finalBoss.phase === 'defeated') return;
      const weapon = getWeaponDef(prof.equippedWeaponId);
      const dmg = weapon ? Math.max(3400, Math.round(weapon.damage * 0.35 + 3400)) : 3400;
      const range = weapon ? Math.max(42, weapon.range + 16) : 42;
      for (const m of this.finalBoss.minions) {
        if (m.hp > 0 && Math.hypot(lp.x - m.x, lp.z - m.z) <= Math.max(15, range * 0.45)) {
          m.hp = Math.max(0, m.hp - Math.round(dmg * 1.45));
        }
      }
      if (Math.hypot(lp.x - this.finalBoss.x, lp.z - this.finalBoss.z) <= range) {
        this.finalBoss.hp = Math.max(0, this.finalBoss.hp - dmg);
        this.finalBoss.participants[lp.playerId] = (this.finalBoss.participants[lp.playerId] || 0) + dmg;
        this.finalBoss.lastDamageAt = now;
        this.finalBoss.lastDamageAmount = dmg;
        this.finalBoss.lastAttackerName = prof.name;
      }
      if (this.finalBoss.hp <= 0) {
        this.finalBoss.phase = 'defeated';
        this.finalBoss.phaseLabel = 'Defeated';
        this.finalBoss.hazards = [];
        this.finalBoss.minions = [];
        this.finalBoss.defeatedAt = now;
        this.finalBoss.respawnAt = now + 45_000;
        const slot = prof.hatchSlots.find((s) => !s.eggId);
        if (slot) {
          slot.eggId = ANIMUS_WITCH_HUNTER_EGG_ID;
          slot.eggSize = 'Mega';
          slot.startedAt = now;
          slot.hatchAt = now + 10_000;
          slot.totalDurationSec = 10;
          slot.ready = false;
        }
        prof.stats.bossesDefeated = (prof.stats.bossesDefeated || 0) + 1;
        prof.stats.animusDefeats = (prof.stats.animusDefeats || 0) + 1;
        this.syncPlayerState();
        this.saveProfile(true);
        this.emit({ type: 'profile_sync', profile: prof });
        this.emit({
          type: 'final_boss_announcement',
          title: 'ANIMUS WITCH HUNTER DEFEATED!',
          subtitle: 'Exclusive ANIMUS WITCH HUNTER EGG planted in your base!',
          kind: 'victory',
        });
      }
      return;
    }

    if (msg.type === 'attack_level_boss' && this.playerState) {
      const lp = this.playerState;
      if (now - this.lastBossAttackAt < 280) return;
      this.lastBossAttackAt = now;
      const weapon = getWeaponDef(prof.equippedWeaponId);
      if (!weapon) {
        this.emit({
          type: 'event',
          kind: 'error',
          message: 'Buy & equip a Boss Weapon at the Boss Armory first to kill bosses!',
        });
        return;
      }
      let targetSim: LocalLevelSim | null = null;
      let bestDist = Infinity;
      for (const sim of this.levels.values()) {
        if ((sim.boss.defeatedUntil ?? 0) > now) continue;
        if (msg.bossId && sim.boss.id !== msg.bossId) continue;
        const d = Math.hypot(lp.x - sim.boss.x, lp.z - sim.boss.z);
        if (d < bestDist) {
          bestDist = d;
          targetSim = sim;
        }
      }
      if (!targetSim || (targetSim.boss.defeatedUntil ?? 0) > now) {
        this.emit({ type: 'event', kind: 'error', message: 'No living boss in range!' });
        return;
      }
      const boss = targetSim.boss;
      const dist = Math.hypot(lp.x - boss.x, lp.z - boss.z);
      if (dist > weapon.range + boss.scale * 0.5 + 4) {
        this.emit({ type: 'event', kind: 'error', message: `Move closer! ${weapon.name} range is ${weapon.range}m.` });
        return;
      }
      const maxHp = boss.maxHp ?? getLevelBossMaxHp(targetSim.levelId);
      boss.maxHp = maxHp;
      boss.hp = Math.max(0, (boss.hp ?? maxHp) - weapon.damage);
      const bossDef = getBossDef(targetSim.levelId);
      if (boss.hp <= 0) {
        boss.defeatedUntil = now + 30_000;
        boss.state = 'sleep';
        boss.stateTimer = 0;
        boss.targetPlayerId = null;
        const bounty = getLevelBossBounty(targetSim.levelId);
        prof.money += bounty;
        prof.totalEarned += bounty;
        prof.stats.bossesDefeated = (prof.stats.bossesDefeated || 0) + 1;
        this.syncPlayerState();
        this.saveProfile(true);
        this.emit({ type: 'profile_sync', profile: prof });
        this.emit({
          type: 'event',
          kind: 'unlocked',
          message: `SLAIN! ${bossDef.name} (Lv.${targetSim.levelId}) defeated with ${weapon.name}! +${formatMoney(bounty)} bounty (respawns 30s).`,
        });
      } else {
        if (boss.state === 'sleep') {
          boss.state = 'wakeup';
          boss.stateTimer = 0;
          boss.targetPlayerId = lp.playerId;
        }
        this.emit({
          type: 'event',
          kind: 'info',
          message: `Hit ${bossDef.name} for ${formatMoney(weapon.damage).replace('$', '')} DMG (${formatMoney(boss.hp).replace('$', '')}/${formatMoney(maxHp).replace('$', '')} HP)!`,
        });
      }
      return;
    }

    if (msg.type === 'reset_boss_eggs' && this.playerState) {
      if (now - this.lastResetPanelAt < 1200) return;
      this.lastResetPanelAt = now;
      const luckyBoost = Boolean(msg.luckyBoost);
      if (msg.levelId === 0) {
        if (this.eggResetWave.active) {
          this.emit({ type: 'event', kind: 'error', message: 'Opaque Reset Layer is already active!' });
          return;
        }
        const cost = getAllBossesEggResetCost(luckyBoost);
        if (prof.money < cost) {
          this.emit({ type: 'event', kind: 'error', message: `Need ${formatMoney(cost)} to reset all 50 bosses' eggs!` });
          return;
        }
        prof.money -= cost;
        this.syncPlayerState();
        this.saveProfile(true);
        this.emit({ type: 'profile_sync', profile: prof });
        this.triggerOpaqueResetWave(now, `${prof.name} (Reset Panel)`, luckyBoost);
        return;
      }
      const lv = Math.floor(Number(msg.levelId));
      if (lv < 1 || lv > TOTAL_LEVELS) return;
      const cost = getBossEggResetCost(lv, luckyBoost);
      if (prof.money < cost) {
        this.emit({ type: 'event', kind: 'error', message: `Need ${formatMoney(cost)} to reset Lv.${lv} Boss eggs!` });
        return;
      }
      prof.money -= cost;
      const spawned = this.respawnEggsForLevel(lv, luckyBoost);
      const bossDef = getBossDef(lv);
      this.syncPlayerState();
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({
        type: 'event',
        kind: 'unlocked',
        message: `Spawned ${spawned} brand-new ${luckyBoost ? 'LUCKY GIANT ' : ''}eggs for Lv.${lv} ${bossDef.name}!`,
      });
      return;
    }

    if (msg.type === 'spin_lucky_wheel' && this.playerState) {
      const todayKey = utcDateKey(now);
      if (!this.isSuperAdmin && prof.lastLuckyWheelDate === todayKey) {
        this.emit({
          type: 'event',
          kind: 'error',
          message: 'Daily limit reached! You can only spin the Lucky Wheel ONCE per day (resets 00:00 UTC).',
        });
        return;
      }
      if (now - this.lastWheelSpinAt < LUCKY_WHEEL_COOLDOWN_MS) {
        const wait = Math.ceil((LUCKY_WHEEL_COOLDOWN_MS - (now - this.lastWheelSpinAt)) / 1000);
        this.emit({ type: 'event', kind: 'error', message: `Lucky Wheel cooling down (${wait}s)...` });
        return;
      }
      if (msg.currency === 'money') {
        if (prof.money < LUCKY_WHEEL_MONEY_COST) {
          this.emit({ type: 'event', kind: 'error', message: `Need ${formatMoney(LUCKY_WHEEL_MONEY_COST)} to spin the Lucky Wheel!` });
          return;
        }
        prof.money -= LUCKY_WHEEL_MONEY_COST;
      } else {
        if (prof.trainingPoints < LUCKY_WHEEL_TP_COST) {
          this.emit({ type: 'event', kind: 'error', message: `Need ${LUCKY_WHEEL_TP_COST} Training Points to spin!` });
          return;
        }
        prof.trainingPoints -= LUCKY_WHEEL_TP_COST;
      }
      this.lastWheelSpinAt = now;
      prof.lastLuckyWheelDate = todayKey;
      const slice = rollLuckyWheelSlice();
      let rewardSummary = slice.label;
      if (slice.kind === 'nothing') {
        rewardSummary = 'BUST! Terrible luck — $0 won! Try again tomorrow.';
      } else if (slice.kind === 'money') {
        prof.money += slice.amount;
        prof.totalEarned += slice.amount;
        rewardSummary = `+${formatMoney(slice.amount)} Cash!`;
      } else if (slice.kind === 'tp') {
        prof.trainingPoints += slice.amount;
        rewardSummary = `+${slice.amount} Training Points!`;
      } else if (slice.kind === 'pet' || slice.kind === 'mythic_pet') {
        const targetLv = slice.kind === 'mythic_pet' ? 3 + Math.floor(Math.random() * 3) : 1 + Math.floor(Math.random() * 2);
        const rarityIdx = slice.kind === 'mythic_pet' ? 5 : Math.floor(Math.random() * 3);
        const eggDef = getEggForLevelRarity(targetLv, rarityIdx);
        const petDef = PET_MAP[eggDef.petId];
        if (petDef) {
          const canBase = prof.pets.filter((p) => p.placedInBase).length < getMaxBasePetSlots(prof);
          const mutation: PetMutation = slice.kind === 'mythic_pet' ? 'Rainbow' : Math.random() < 0.3 ? 'Golden' : 'Normal';
          const size: EggSize = slice.kind === 'mythic_pet' ? 'Giant' : 'Normal';
          const wonPet: OwnedPet = {
            uid: `pet_w_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            petId: petDef.id,
            nickname: mutation !== 'Normal' ? `${mutation} ${petDef.name}` : petDef.name,
            level: 1,
            size,
            mutation,
            placedInBase: canBase,
            equippedFollower: false,
          };
          prof.pets.push(wonPet);
          if (!prof.discoveredPetIds.includes(petDef.id)) prof.discoveredPetIds.push(petDef.id);
          rewardSummary = `${size} ${wonPet.nickname} (+${formatMoney(getPetIncome(wonPet))}/s)!`;
        }
      }
      this.syncPlayerState();
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({
        type: 'wheel_result',
        sliceIndex: slice.index,
        label: slice.label,
        rewardSummary,
        color: slice.color,
      });
      this.emit({
        type: 'event',
        kind: slice.kind === 'nothing' ? 'error' : 'daily',
        message:
          slice.kind === 'nothing'
            ? `Lucky Wheel: ${rewardSummary}`
            : `Lucky Wheel (1/day used): Won ${rewardSummary}`,
      });
      return;
    }

    if (msg.type === 'buy_weapon' && this.playerState) {
      const weapon = WEAPON_MAP[msg.weaponId];
      if (!weapon) return;
      if (prof.ownedWeapons.includes(weapon.id)) {
        prof.equippedWeaponId = weapon.id;
        this.syncPlayerState();
        this.saveProfile(true);
        this.emit({ type: 'profile_sync', profile: prof });
        this.emit({ type: 'event', kind: 'info', message: `Equipped ${weapon.name}!` });
        return;
      }
      if (prof.money < weapon.cost) {
        this.emit({ type: 'event', kind: 'error', message: `Need ${formatMoney(weapon.cost)} to buy ${weapon.name}!` });
        return;
      }
      prof.money -= weapon.cost;
      prof.ownedWeapons.push(weapon.id);
      prof.equippedWeaponId = weapon.id;
      this.syncPlayerState();
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({
        type: 'event',
        kind: 'unlocked',
        message: `Purchased & equipped ${weapon.name} (${formatMoney(weapon.damage).replace('$', '')} DMG)! Press [F] near any Boss to strike!`,
      });
      return;
    }

    if (msg.type === 'equip_weapon' && this.playerState) {
      prof.equippedWeaponId =
        msg.weaponId && prof.ownedWeapons.includes(msg.weaponId) ? msg.weaponId : null;
      this.syncPlayerState();
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      return;
    }

    if (msg.type === 'move' && this.playerState) {
      const lp = this.playerState;
      let nextZ = Math.max(ARENA_NORTH_WALL_Z + 2, Math.min(START_BACK_Z - 1, Number(msg.z) || 0));
      if (this.eggResetWave.active && nextZ < SAFE_ZONE_Z + 0.8) {
        nextZ = SAFE_ZONE_Z + 1.2;
      }
      const hw = getArenaHalfWidthAtZ(nextZ) - 0.8;
      lp.x = Math.max(-hw, Math.min(hw, Number(msg.x) || 0));
      lp.y = Math.max(0, Math.min(40, Number(msg.y) || 0));
      lp.z = nextZ;
      lp.yaw = Number(msg.yaw) || 0;
      lp.anim = msg.anim;
      lp.onTreadmillTier = msg.onTreadmillTier ?? null;
      lp.currentLevel = getLevelAtZ(lp.z);
      if (lp.z >= SAFE_ZONE_Z) {
        lp.maxHp = lp.maxHp ?? 100;
        lp.hp = lp.maxHp;
      }
      if (lp.currentLevel > prof.stats.maxLevelReached && lp.currentLevel <= TOTAL_LEVELS) {
        prof.stats.maxLevelReached = lp.currentLevel;
      }
      if (lp.z <= FINAL_BOSS_GATE_Z + 4 && !this.finalBoss.active && this.finalBoss.phase === 'dormant') {
        this.handleMessage({ type: 'start_final_boss' });
      }
      return;
    }

    if (msg.type === 'steal_nest' && this.playerState) {
      const lp = this.playerState;
      if (this.eggResetWave.active) {
        this.emit({ type: 'event', kind: 'error', message: 'Opaque Reset Layer active! Wait 10s for fresh eggs to spawn.' });
        return;
      }
      const cap = getCarryCapacity(prof);
      if (lp.carriedEggs.length >= cap) {
        this.emit({ type: 'event', kind: 'error', message: `Hands full (${cap}/${cap})! Deliver to your Start Base first.` });
        return;
      }
      let foundSim: LocalLevelSim | null = null;
      let foundNest: WorldNestState | null = null;
      for (const sim of this.levels.values()) {
        const n = sim.nests.find((x) => x.id === msg.nestId);
        if (n) {
          foundSim = sim;
          foundNest = n;
          break;
        }
      }
      if (!foundSim || !foundNest || !foundNest.eggId) {
        this.emit({ type: 'event', kind: 'error', message: 'That egg was already stolen!' });
        return;
      }
      if (Math.hypot(lp.x - foundNest.x, lp.z - foundNest.z) > 7.5) {
        this.emit({ type: 'event', kind: 'error', message: 'Move closer to the egg nest to steal it!' });
        return;
      }
      const eggDef = EGG_MAP[foundNest.eggId];
      const size = foundNest.eggSize;
      foundNest.eggId = null;
      foundNest.stolenByPlayerId = lp.playerId;
      foundNest.respawnAt = now + 22_000;
      lp.carriedEggs.push({
        eggId: eggDef.id,
        eggSize: size,
        levelId: foundSim.levelId,
        stolenFromNestId: foundNest.id,
        bossId: foundSim.boss.id,
      });
      prof.quests.eggsStolen += 1;
      prof.missions.dailyEggsStolen += 1;
      prof.missions.weeklyEggsStolen += 1;

      if ((foundSim.boss.defeatedUntil ?? 0) <= now) {
        foundSim.boss.state = 'wakeup';
        foundSim.boss.stateTimer = 0;
        foundSim.boss.targetPlayerId = lp.playerId;
        foundSim.boss.stolenNestId = foundNest.id;
      }

      this.saveProfile();
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({
        type: 'event',
        kind: 'stolen',
        message: `Stole ${size} ${eggDef.name}! RUN back to Safe Start Base!`,
        payload: { playerId: lp.playerId, size },
      });
      return;
    }

    if (msg.type === 'steal_rival_egg') {
      if (new Date().getDay() !== 0) {
        this.emit({
          type: 'event',
          kind: 'error',
          message: 'Rival base stealing is disabled Monday–Saturday! You can only raid rival eggs on Sunday. Pets can never be stolen.',
        });
      } else {
        this.emit({ type: 'event', kind: 'info', message: 'Connect to a multiplayer server to raid rival players on Sunday!' });
      }
      return;
    }

    if (msg.type === 'deposit_egg' && this.playerState) {
      const lp = this.playerState;
      if (lp.carriedEggs.length === 0) return;
      if (lp.z < SAFE_ZONE_Z - 2) {
        this.emit({ type: 'event', kind: 'error', message: 'Return to your personal Start Base to plant eggs!' });
        return;
      }
      const emptySlots = prof.hatchSlots.filter((s) => !s.eggId);
      if (emptySlots.length === 0) {
        this.emit({ type: 'event', kind: 'error', message: 'All Hatch Slots are full! Hatch ready eggs or expand your base.' });
        return;
      }
      let planted = 0;
      while (lp.carriedEggs.length > 0 && emptySlots.length > 0) {
        const egg = lp.carriedEggs.shift()!;
        const slot = emptySlots.shift()!;
        const eggDef = EGG_MAP[egg.eggId];
        const durSec = rollHatchDurationSeconds(eggDef.rarity, prof.upgrades.hatchSpeed);
        const base = BASE_ANCHORS[lp.baseIndex] ?? BASE_ANCHORS[0];
        let relX: number | null = null;
        let relZ: number | null = null;
        if (typeof msg.x === 'number' && typeof msg.z === 'number' && planted === 0) {
          const clamped = clampToBase(msg.x, msg.z, lp.baseIndex, 1 + prof.upgrades.baseExpansion);
          relX = clamped.x - base.x;
          relZ = clamped.z - base.z;
        }
        slot.eggId = egg.eggId;
        slot.eggSize = egg.eggSize;
        slot.startedAt = now;
        slot.hatchAt = now + durSec * 1000;
        slot.totalDurationSec = durSec;
        slot.ready = durSec <= 0;
        slot.plantedX = relX;
        slot.plantedZ = relZ;
        planted++;
      }
      this.syncPlayerState();
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({ type: 'event', kind: 'info', message: `Planted ${planted} egg${planted === 1 ? '' : 's'} in your base!` });
      return;
    }

    if (msg.type === 'hatch_slot' && this.playerState) {
      const slot = prof.hatchSlots[msg.slotIndex];
      if (!slot || !slot.eggId) return;
      if (!slot.ready && slot.hatchAt && now < slot.hatchAt) {
        this.emit({ type: 'event', kind: 'error', message: 'Egg is still incubating!' });
        return;
      }
      const eggDef = EGG_MAP[slot.eggId];
      const petDef = PET_MAP[eggDef.petId];
      const size = slot.eggSize || 'Normal';
      const mutation = rollPetMutation(prof.rebirths, this.activeEvent?.id ?? null);
      const canAutoBase = prof.pets.filter((p) => p.placedInBase).length < getMaxBasePetSlots(prof);
      const newPet: OwnedPet = {
        uid: `pet_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        petId: petDef.id,
        nickname: petDef.name,
        level: 1,
        size,
        mutation,
        placedInBase: canAutoBase,
        equippedFollower: false,
      };
      prof.pets.push(newPet);
      if (!prof.discoveredPetIds.includes(petDef.id)) prof.discoveredPetIds.push(petDef.id);
      prof.quests.eggsHatched += 1;
      prof.missions.dailyEggsHatched += 1;
      prof.missions.weeklyEggsHatched += 1;
      if (petDef.rarityIndex >= 2) prof.missions.weeklyRarePlusHatched += 1;
      if (petDef.rarityIndex >= 4) prof.stats.legendaryPlusHatched += 1;

      slot.eggId = null;
      slot.eggSize = null;
      slot.startedAt = null;
      slot.hatchAt = null;
      slot.totalDurationSec = null;
      slot.ready = false;
      slot.plantedX = null;
      slot.plantedZ = null;

      this.syncPlayerState();
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({
        type: 'event',
        kind: 'hatched',
        message: `Hatched ${mutation !== 'Normal' ? `${mutation} ` : ''}${size} ${petDef.name} (+${formatMoney(getPetIncome(newPet))}/s)!`,
        payload: {
          playerId: prof.playerId,
          petName: petDef.name,
          rarity: petDef.rarity,
          size,
          mutation,
          levelId: petDef.levelId,
          incomePerSec: getPetIncome(newPet),
        },
      });
      return;
    }

    if (msg.type === 'collect_vault') {
      const gained = Math.floor(prof.vaultMoney);
      if (gained <= 0) return;
      prof.vaultMoney -= gained;
      prof.money += gained;
      this.syncPlayerState();
      this.saveProfile();
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({ type: 'event', kind: 'info', message: `Collected ${formatMoney(gained)} from your vault!` });
      return;
    }

    if (msg.type === 'activate_gate' && this.playerState) {
      const durSec = 20 + prof.upgrades.securityGate * 8;
      this.playerState.gateShieldUntil = now + durSec * 1000;
      this.emit({ type: 'event', kind: 'info', message: `Security Gate Shield active for ${durSec}s!` });
      return;
    }

    if (msg.type === 'train_treadmill' && this.playerState) {
      if (now - this.lastTrainAt < 850) return;
      const pad = TREADMILL_PADS.find((p) => p.tier === msg.tier);
      if (!pad || Math.hypot(this.playerState.x - pad.x, this.playerState.z - pad.z) > 6.5) {
        return;
      }
      this.lastTrainAt = now;
      if (msg.tier > prof.treadmillTier) {
        this.emit({ type: 'event', kind: 'error', message: `Unlock Treadmill Tier ${msg.tier} first!` });
        return;
      }
      const tm = getTreadmillDef(msg.tier);
      const gain = Math.round(tm.pointsPerSec * (1 + prof.upgrades.treadmill * 0.25));
      prof.trainingPoints += gain;
      prof.stats.treadmillSeconds += 1;
      prof.missions.dailyTreadmillTicks += 1;
      this.saveProfile();
      this.emit({ type: 'profile_sync', profile: prof });
      return;
    }

    if (msg.type === 'buy_treadmill') {
      const tm = getTreadmillDef(msg.tier);
      if (msg.tier > prof.treadmillTier + 1) {
        this.emit({ type: 'event', kind: 'error', message: `Unlock Treadmill Tier ${prof.treadmillTier + 1} first!` });
        return;
      }
      if (prof.money < tm.unlockCost) {
        this.emit({ type: 'event', kind: 'error', message: `Need ${formatMoney(tm.unlockCost)} for ${tm.name}.` });
        return;
      }
      prof.money -= tm.unlockCost;
      prof.treadmillTier = Math.max(prof.treadmillTier, msg.tier);
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({ type: 'event', kind: 'unlocked', message: `Unlocked ${tm.name}!` });
      return;
    }

    if (msg.type === 'buy_trail') {
      const trail = TRAIL_MAP[msg.trailId];
      if (!trail) return;
      if (prof.ownedTrails.includes(trail.id)) {
        prof.equippedTrailId = trail.id;
        this.syncPlayerState();
        this.saveProfile(true);
        this.emit({ type: 'profile_sync', profile: prof });
        return;
      }
      if (prof.money < trail.cost) {
        this.emit({ type: 'event', kind: 'error', message: `Need ${formatMoney(trail.cost)} for ${trail.name}.` });
        return;
      }
      prof.money -= trail.cost;
      prof.ownedTrails.push(trail.id);
      prof.equippedTrailId = trail.id;
      this.syncPlayerState();
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({ type: 'event', kind: 'unlocked', message: `Purchased & equipped ${trail.name}!` });
      return;
    }

    if (msg.type === 'equip_trail') {
      prof.equippedTrailId = msg.trailId && prof.ownedTrails.includes(msg.trailId) ? msg.trailId : null;
      this.syncPlayerState();
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      return;
    }

    if (msg.type === 'buy_upgrade') {
      const u = UPGRADE_MAP[msg.upgrade];
      if (!u) return;
      const cur = prof.upgrades[msg.upgrade];
      if (cur >= u.maxLevel) return;
      const cost = u.getCost(cur);
      if (prof.money < cost) {
        this.emit({ type: 'event', kind: 'error', message: `Need ${formatMoney(cost)} for ${u.title}.` });
        return;
      }
      if (msg.upgrade === 'speed') {
        const tpCost = getTreadmillTrainingPointsCost(cur);
        if (prof.trainingPoints < tpCost) {
          this.emit({ type: 'event', kind: 'error', message: `Need ${tpCost} Training Points on Treadmills first!` });
          return;
        }
        prof.trainingPoints -= tpCost;
      }
      prof.money -= cost;
      prof.upgrades[msg.upgrade] = cur + 1;
      prof.quests.upgradesBought += 1;
      ensureHatchSlots(prof);
      this.syncPlayerState();
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({ type: 'event', kind: 'unlocked', message: `${u.title} upgraded to Lv.${cur + 1}!` });
      return;
    }

    if (msg.type === 'pet_action') {
      const idx = prof.pets.findIndex((p) => p.uid === msg.petUid);
      if (idx === -1) return;
      const pet = prof.pets[idx];
      if (msg.action === 'toggle_base') {
        if (!pet.placedInBase && prof.pets.filter((p) => p.placedInBase).length >= getMaxBasePetSlots(prof)) {
          this.emit({ type: 'event', kind: 'error', message: 'Base pet display slots full! Upgrade Pet Slots.' });
          return;
        }
        pet.placedInBase = !pet.placedInBase;
      } else if (msg.action === 'toggle_follow') {
        pet.equippedFollower = false;
        this.emit({
          type: 'event',
          kind: 'info',
          message: 'Pets stay safely inside your personal Base box and generate money automatically!',
        });
        return;
      } else if (msg.action === 'level_up') {
        const cost = getPetLevelUpCost(pet);
        if (prof.money < cost) {
          this.emit({ type: 'event', kind: 'error', message: `Need ${formatMoney(cost)} to level up ${pet.nickname}.` });
          return;
        }
        prof.money -= cost;
        pet.level += 1;
      } else if (msg.action === 'sell') {
        const def = PET_MAP[pet.petId];
        prof.money += Math.round((def?.sellValue || 10) * pet.level);
        prof.pets.splice(idx, 1);
      } else if (msg.action === 'rename' && msg.nickname) {
        pet.nickname = sanitizeName(msg.nickname) || pet.nickname;
      }
      this.syncPlayerState();
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      return;
    }

    if (msg.type === 'craft_pets') {
      if (!Array.isArray(msg.petUids) || msg.petUids.length !== 3) return;
      const selected = msg.petUids.map((uid) => prof.pets.find((p) => p.uid === uid)).filter((p): p is OwnedPet => Boolean(p));
      if (selected.length !== 3) return;
      const first = selected[0];
      if (!selected.every((p) => p.petId === first.petId && p.mutation === first.mutation)) {
        this.emit({ type: 'event', kind: 'error', message: 'All 3 pets must be the same species and mutation!' });
        return;
      }
      const nextMut = getNextCraftMutation(first.mutation);
      if (!nextMut) {
        this.emit({ type: 'event', kind: 'error', message: 'Already at highest crafting tier!' });
        return;
      }
      const def = PET_MAP[first.petId];
      const cost = getCraftCost(def, nextMut);
      if (prof.money < cost) {
        this.emit({ type: 'event', kind: 'error', message: `Need ${formatMoney(cost)} to craft ${nextMut} ${def.name}.` });
        return;
      }
      prof.money -= cost;
      const uidSet = new Set(msg.petUids);
      prof.pets = prof.pets.filter((p) => !uidSet.has(p.uid));
      const forged: OwnedPet = {
        uid: `pet_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        petId: def.id,
        nickname: `${nextMut} ${def.name}`,
        level: Math.max(...selected.map((p) => p.level)),
        size: selected[0].size,
        mutation: nextMut,
        placedInBase: selected.some((p) => p.placedInBase),
        equippedFollower: false,
      };
      prof.pets.push(forged);
      prof.stats.craftsDone += 1;
      prof.missions.weeklyCraftsDone += 1;
      this.syncPlayerState();
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({ type: 'event', kind: 'crafted', message: `Forged ${nextMut} ${def.name}!` });
      return;
    }

    if (msg.type === 'update_customization') {
      if (msg.name && sanitizeName(msg.name)) prof.name = sanitizeName(msg.name);
      prof.customization = { ...prof.customization, ...msg.customization };
      this.syncPlayerState();
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      return;
    }

    if (msg.type === 'claim_daily_reward') {
      const today = utcDateKey();
      if (prof.dailyRewards.lastClaimDate === today) {
        this.emit({ type: 'event', kind: 'error', message: 'Daily reward already claimed today!' });
        return;
      }
      const dayIdx = prof.dailyRewards.streak % DAILY_REWARDS.length;
      const reward = DAILY_REWARDS[dayIdx];
      prof.money += reward.coins;
      prof.trainingPoints += reward.trainingPoints;
      prof.dailyRewards.streak += 1;
      prof.dailyRewards.totalClaims += 1;
      prof.dailyRewards.lastClaimDate = today;
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({ type: 'event', kind: 'daily', message: `Claimed Day ${reward.day}: ${reward.title}!` });
      return;
    }

    if (msg.type === 'claim_quest') {
      const q = QUESTS.find((x) => x.id === msg.questId);
      if (!q || prof.quests.claimedIds.includes(q.id)) return;
      if (prof.quests[q.metric] < q.target) {
        this.emit({ type: 'event', kind: 'error', message: 'Quest requirement not yet complete!' });
        return;
      }
      prof.quests.claimedIds.push(q.id);
      prof.money += q.reward;
      prof.totalEarned += q.reward;
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({ type: 'event', kind: 'unlocked', message: `Quest complete: ${q.title}!` });
      return;
    }

    if (msg.type === 'claim_mission') {
      const m = MISSIONS.find((x) => x.id === msg.missionId);
      if (!m || prof.missions.claimedMissionIds.includes(m.id)) return;
      if (prof.missions[m.metric] < m.target) {
        this.emit({ type: 'event', kind: 'error', message: 'Mission requirement not yet complete!' });
        return;
      }
      prof.missions.claimedMissionIds.push(m.id);
      prof.money += m.rewardCoins;
      prof.totalEarned += m.rewardCoins;
      prof.trainingPoints += m.rewardTp;
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({ type: 'event', kind: 'mission', message: `Mission complete: ${m.title}!` });
      return;
    }

    if (msg.type === 'claim_achievement') {
      const a = ACHIEVEMENTS.find((x) => x.id === msg.achievementId);
      if (!a || prof.claimedAchievements.includes(a.id)) return;
      if (!a.check(prof).done) {
        this.emit({ type: 'event', kind: 'error', message: 'Achievement requirement not yet met!' });
        return;
      }
      prof.claimedAchievements.push(a.id);
      prof.money += a.rewardCoins;
      prof.totalEarned += a.rewardCoins;
      prof.trainingPoints += a.rewardTp;
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({ type: 'event', kind: 'achievement', message: `Achievement unlocked: ${a.title}!` });
      return;
    }

    if (msg.type === 'open_chest' && this.playerState) {
      if (prof.openedChests.includes(msg.chestId)) return;
      const lv = Math.max(1, Math.min(TOTAL_LEVELS, Number(msg.chestId.replace('chest_l', '')) || 1));
      const pt = getLevelTreasureChest(lv);
      if (Math.hypot(this.playerState.x - pt.x, this.playerState.z - pt.z) > 10) return;
      const reqStolen = lv >= 4 ? Math.min(25, Math.floor(lv * 0.5)) : 0;
      const reqSpeed = lv >= 6 ? Math.min(20, Math.floor(lv * 0.35)) : 0;
      if (prof.discoveredPetIds.length < pt.requiredDiscoveredPets) {
        this.emit({
          type: 'event',
          kind: 'error',
          message: `Requires ${pt.requiredDiscoveredPets} discovered pets in Collection Index to unlock!`,
        });
        return;
      }
      if (prof.quests.eggsStolen < reqStolen || prof.upgrades.speed < reqSpeed) {
        this.emit({
          type: 'event',
          kind: 'error',
          message: `Requires ${reqStolen} stolen eggs & Speed Lv.${reqSpeed} to unlock Lv.${lv} Chest!`,
        });
        return;
      }
      const bonusMoney = Math.round(140 * Math.pow(1.18, lv));
      const bonusTp = Math.round(10 * lv);
      prof.openedChests.push(msg.chestId);
      prof.money += bonusMoney;
      prof.totalEarned += bonusMoney;
      prof.trainingPoints += bonusTp;
      prof.stats.chestsOpened += 1;
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({ type: 'event', kind: 'chest', message: `Opened Level ${lv} Chest: +${formatMoney(bonusMoney)} & +${bonusTp} TP!` });
      return;
    }

    if (msg.type === 'claim_finish' && this.playerState) {
      if (prof.completedLevel50) return;
      if (Math.hypot(this.playerState.x - FINISH_TROPHY_POS.x, this.playerState.z - FINISH_TROPHY_POS.z) > 14) {
        this.emit({ type: 'event', kind: 'error', message: 'Run to the Golden Trophy at the end of Level 50!' });
        return;
      }
      if (prof.quests.eggsStolen < 10 || prof.quests.eggsHatched < 5 || prof.upgrades.speed < 10) {
        this.emit({
          type: 'event',
          kind: 'error',
          message: `Prove your grind first! Need 10+ stolen eggs (${prof.quests.eggsStolen}/10), 5+ hatched pets (${prof.quests.eggsHatched}/5), and Running Speed Lv.10+ (Lv.${prof.upgrades.speed}/10).`,
        });
        return;
      }
      prof.completedLevel50 = true;
      prof.money += 50_000_000;
      prof.totalEarned += 50_000_000;
      this.syncPlayerState();
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({ type: 'event', kind: 'finish', message: 'CHAMPION! You conquered Level 50 and claimed the Golden Trophy!' });
      return;
    }

    if (msg.type === 'rebirth') {
      const req = getRebirthRequirement(prof.rebirths);
      if (prof.money < req.money || prof.stats.maxLevelReached < req.level) {
        this.emit({
          type: 'event',
          kind: 'error',
          message: `Need ${formatMoney(req.money)} and Reach Level ${req.level} to Rebirth!`,
        });
        return;
      }
      prof.rebirths += 1;
      prof.money = 0;
      prof.vaultMoney = 0;
      prof.trainingPoints = 0;
      for (const k of Object.keys(prof.upgrades) as (keyof typeof prof.upgrades)[]) {
        prof.upgrades[k] = 0;
      }
      prof.pets = [];
      ensureHatchSlots(prof);
      this.syncPlayerState();
      this.saveProfile(true);
      this.emit({ type: 'profile_sync', profile: prof });
      this.emit({ type: 'event', kind: 'rebirth', message: `Rebirth #${prof.rebirths} complete! Permanent income & luck boosted!` });
    }
  }

  // ── CLOUD MULTIPLAYER & SUPER ADMIN PUBLIC CONTROLS ──

  public setCloudUser(uid: string | null, email: string | null): void {
    const nextEnabled = Boolean(uid);
    const changed = this.cloudUid !== uid || this.cloudEnabled !== nextEnabled;
    this.cloudUid = uid;
    this.cloudEmail = email;
    this.cloudEnabled = nextEnabled;
    if (!changed) return;

    if (nextEnabled) {
      void this.refreshPublicLobbies().then(() => {
        if (this.inMainLobby) {
          this.teardownMainLobbyCloud();
          this.unsubMainLobby = subscribeMainLobbyPresence((players) => {
            this.remoteMainLobbyPlayers = players;
            if (this.inMainLobby) {
              this.emit({ type: 'main_lobby_tick', snapshot: this.buildMainLobbySnapshot() });
            }
          });
          this.pushMainLobbyPresenceIfNeeded(true);
          this.emit({ type: 'lobbies_list', lobbies: this.buildPublicLobbiesList() });
          this.emit({ type: 'main_lobby_tick', snapshot: this.buildMainLobbySnapshot() });
        } else if (this.inLobby) {
          // Seamlessly upgrade current solo room into Cloud Public Server 1
          void this.joinOrOpenCloudArena({ mode: 'matchmake' });
        }
      });
    } else {
      this.teardownMainLobbyCloud();
      this.teardownArenaCloud();
      this.cachedPublicLobbies = [];
      this.isSuperAdmin = false;
      this.adminEmail = null;
    }
  }

  public setCloudSuperAdmin(verified: boolean, email: string | null): void {
    this.isSuperAdmin = Boolean(verified);
    this.adminEmail = verified ? email : null;
    if (this.inMainLobby) this.pushMainLobbyPresenceIfNeeded(true);
    if (this.inLobby) this.pushArenaPlayerPresenceIfNeeded(true);
  }

  public setGodState(patch: Partial<AdminGodState>): void {
    this.god = { ...this.god, ...patch };
    if (this.inMainLobby) this.pushMainLobbyPresenceIfNeeded(true);
    if (this.inLobby) this.pushArenaPlayerPresenceIfNeeded(true);
  }

  private getAdminContext(): CloudAdminHostContext {
    return {
      isSuperAdmin: this.isSuperAdmin,
      adminEmail: this.adminEmail,
      profile: this.profile,
      playerState: this.playerState,
      levels: this.levels,
      finalBoss: this.finalBoss,
      activeEvent: this.activeEvent,
      setActiveEvent: (ev) => {
        this.activeEvent = ev;
      },
      lobbyId: this.lobbyId,
      lobbyName: this.lobbyName,
      lobbyCode: this.lobbyCode,
      lobbyIsPrivate: this.lobbyIsPrivate,
      inLobby: this.inLobby,
      cloudEnabled: this.cloudEnabled,
      remoteLobbyPlayers: this.remoteLobbyPlayers,
      remoteMainLobbyCount: this.remoteMainLobbyPlayers.length + (this.inMainLobby ? 1 : 0),
      cachedPublicLobbies: this.cachedPublicLobbies,
      startedAt: this.startedAt,
      localLogs: this.localLogs,
      localBackups: this.localBackups,
      bans: this.bans,
      syncPlayerState: () => this.syncPlayerState(),
      saveProfile: (force) => this.saveProfile(force),
      emit: (m) => this.emit(m),
      ensureHatchSlots: (p) => ensureHatchSlots(p),
      respawnEggsForLevel: (lv, lucky, size) => this.respawnEggsForLevel(lv, lucky, size),
      refreshPublicLobbies: () => this.refreshPublicLobbies(),
    };
  }

  public async getAdminOverview() {
    return buildCloudAdminOverview(this.getAdminContext());
  }

  public async executeAdminAction(payload: Record<string, unknown>) {
    return executeCloudAdminAction(this.getAdminContext(), payload);
  }

  public dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', this.handleBeforeUnload);
    }
    this.teardownMainLobbyCloud();
    this.teardownArenaCloud();
    if (this.tickTimer !== null) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    this.saveProfile(true);
  }
}
