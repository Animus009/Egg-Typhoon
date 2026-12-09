import type { EggSize, Rarity } from './format.ts';

export type AnimationState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'jump'
  | 'fall'
  | 'carry'
  | 'carry_heavy'
  | 'steal'
  | 'hurt'
  | 'knockdown'
  | 'recover'
  | 'treadmill'
  | 'victory'
  | 'fly';

export type PetMutation =
  | 'Normal'
  | 'Golden'
  | 'Diamond'
  | 'Rainbow'
  | 'Void'
  | 'Shadow'
  | 'Electric'
  | 'Fire'
  | 'Cosmic'
  | 'Giant';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type PetFormation = 'line' | 'arc' | 'orbit' | 'v_wing';

export type SpecialEventId =
  | 'golden_egg'
  | 'double_income'
  | 'giant_boss'
  | 'rainbow_pet'
  | 'meteor_shower'
  | 'rare_egg_hunt'
  | 'boss_rush';

export interface ActiveSpecialEvent {
  id: SpecialEventId;
  name: string;
  description: string;
  accentColor: string;
  startedAt: number;
  endsAt: number;
  forcedByAdmin?: boolean;
}

export type EggPattern =
  | 'spotted'
  | 'striped'
  | 'cracked'
  | 'swirl'
  | 'crystal'
  | 'runic'
  | 'celestial'
  | 'prismatic'
  | 'molten'
  | 'frost'
  | 'void'
  | 'gilded';

export type EggSilhouette =
  | 'smooth'
  | 'ridged'
  | 'crowned'
  | 'faceted'
  | 'spiked'
  | 'winged'
  | 'orbited';

export type BiomeId =
  | 'farm'
  | 'jungle'
  | 'desert'
  | 'tundra'
  | 'volcano'
  | 'ocean'
  | 'crystal'
  | 'sky'
  | 'cosmos'
  | 'eternal';

export type BossBodyPlan =
  | 'avian_chicken'
  | 'avian_rooster'
  | 'canine'
  | 'boar'
  | 'bear'
  | 'feline'
  | 'gorilla'
  | 'crocodile'
  | 'rhino'
  | 'scorpion'
  | 'cobra'
  | 'mammoth'
  | 'golem'
  | 'dragon'
  | 'shark'
  | 'kraken'
  | 'titan'
  | 'cosmic_void';

export type BossAiState =
  | 'sleep'
  | 'wakeup'
  | 'alert'
  | 'detect'
  | 'chase'
  | 'attack'
  | 'knockdown'
  | 'egg_reset'
  | 'return';

export type PetSpecies =
  | 'chick'
  | 'hen'
  | 'rooster'
  | 'fox'
  | 'sheep'
  | 'cow'
  | 'boar'
  | 'bear'
  | 'tiger'
  | 'gorilla'
  | 'croc'
  | 'rhino'
  | 'scorpion'
  | 'cobra'
  | 'lion'
  | 'mammoth'
  | 'golem'
  | 'dragon'
  | 'shark'
  | 'serpent'
  | 'kraken'
  | 'eagle'
  | 'wolf'
  | 'alien'
  | 'phoenix'
  | 'demon'
  | 'titan'
  | 'guardian'
  | 'witch_hunter';

export interface BossDef {
  id: string; // 'boss_1' .. 'boss_50'
  levelId: number; // 1..50
  name: string;
  bodyPlan: BossBodyPlan;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  eyeColor: string;
  pattern: 'feathers' | 'fur' | 'scales' | 'stone' | 'crystal' | 'magma' | 'cosmic' | 'royal';
  scale: number; // Progressive massive visual height scale (2.1x -> 39.5x player height)
  widthMod: number;
  heightMod: number;
  lengthMod: number;
  chaseSpeed: number; // unique m/s for every single boss 1..50
  detectRange: number;
  roarPitchHz: number;
  snorePitchHz: number;
  hasWings: boolean;
  hasHorns: boolean;
  hasCrown: boolean;
  hasAuraRing: boolean;
  auraColor: string;
  moveStyle: 'waddle' | 'prowl' | 'stomp' | 'slither' | 'glide' | 'hover';
  attackStyle: 'peck' | 'pounce' | 'slam' | 'charge' | 'sting' | 'blast';
  specialNote: string;
}

export interface LevelDef {
  id: number; // 1..50
  tierIndex: number; // 1..10
  biome: BiomeId;
  tierName: string;
  name: string;
  bossId: string;
  unlockCost: number;
  requiredSpeedLevel: number;
  floorPrimary: string;
  floorSecondary: string;
  wallTint: string;
  wallCapColor: string;
  accentColor: string;
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  particleColor: string;
  particleMode: 'pollen' | 'leaves' | 'sand' | 'snow' | 'embers' | 'bubbles' | 'sparkles' | 'rain' | 'stars' | 'gold';
  ambientHz: number;
  challengeNote: string;
}

export interface EggDef {
  id: string; // 'egg_l1_common' .. 'egg_l50_divine' (350 total!)
  index: number; // 0..349
  levelId: number; // 1..50
  rarityIndex: number; // 0..6
  name: string;
  rarity: Rarity;
  pattern: EggPattern;
  silhouette: EggSilhouette;
  primaryColor: string;
  secondaryColor: string;
  glowColor: string;
  baseValue: number;
  petId: string;
}

export interface PetDef {
  id: string; // 'pet_l1_common' .. 'pet_l50_divine' (350 total!)
  index: number; // 0..349
  levelId: number; // 1..50
  rarityIndex: number; // 0..6
  eggId: string;
  name: string;
  rarity: Rarity;
  species: PetSpecies;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  featureTag: 'none' | 'crown' | 'wings' | 'horns' | 'halo' | 'flames' | 'crystals' | 'tail_ring';
  baseIncome: number;
  baseSize: number;
  sellValue: number;
}

export interface TreadmillTierDef {
  tier: number; // 1..5
  id: string;
  name: string;
  unlockCost: number;
  pointsPerSec: number;
  beltColor: string;
  accentColor: string;
  description: string;
}

export interface TrailDef {
  id: string;
  name: string;
  category: 'cosmetic' | 'speed_boost';
  cost: number;
  speedMultiplier: number;
  durationLabel: string;
  primaryColor: string;
  secondaryColor: string;
  particleColor: string;
  isRainbow?: boolean;
  description: string;
}

export interface WeaponDef {
  id: string;
  name: string;
  tier: number; // 1..8
  cost: number;
  damage: number;
  range: number;
  primaryColor: string;
  accentColor: string;
  glowColor: string;
  style: 'blade' | 'katana' | 'hammer' | 'greatsword' | 'scythe' | 'halberd' | 'cleaver' | 'godslayer';
  tagline: string;
  description: string;
}

export interface LuckyWheelSlice {
  index: number;
  label: string;
  shortLabel: string;
  color: string;
  weight: number;
  kind: 'nothing' | 'money' | 'tp' | 'pet' | 'mythic_pet';
  amount: number;
}

export interface EggResetWaveState {
  active: boolean; // true while the 10-second Opaque Layer blocks the Base Line!
  phaseEndsAt: number; // timestamp when 10s barrier ends (if active) or next 2-min wave starts (if inactive)
  nextWaveAt: number; // timestamp of next automatic 2-minute Opaque Layer wave
  durationMs: number; // 10_000 ms (10 sec)
  intervalMs: number; // 120_000 ms (2 min)
  lastTriggeredBy?: string | null;
  luckyWave?: boolean;
}

export interface OwnedPet {
  uid: string;
  petId: string;
  nickname: string;
  level: number;
  size: EggSize;
  mutation: PetMutation;
  placedInBase: boolean;
  equippedFollower: boolean;
  customIncome?: number; // Optional Super Admin custom income override
}

export interface HatchSlot {
  slotIndex: number;
  eggId: string | null;
  eggSize: EggSize | null;
  startedAt: number | null;
  hatchAt: number | null;
  totalDurationSec: number | null;
  ready: boolean;
  plantedX?: number | null;
  plantedZ?: number | null;
}

export interface PlayerCustomization {
  outfitId: string;
  hatId: string;
  accessoryId: string;
  skinTone: string;
  shoesId: string;
  glovesId: string;
  auraId: string;
  runEffectId: string;
  petFormation: PetFormation;
}

export interface UpgradeLevels {
  speed: number;
  treadmill: number;
  sprintDuration: number;
  carrySpeed: number;
  carryCapacity: number;
  hatchSpeed: number;
  baseExpansion: number;
  petSlots: number;
  incomeMultiplier: number;
  securityGate: number;
}

export interface QuestProgress {
  eggsStolen: number;
  eggsHatched: number;
  levelsUnlocked: number;
  upgradesBought: number;
  claimedIds: string[];
}

export interface DailyRewardState {
  streak: number; // 0..7+
  lastClaimDate: string | null; // YYYY-MM-DD UTC
  totalClaims: number;
}

export interface PlayerStats {
  bossesEscaped: number;
  bossesDefeated: number;
  animusDefeats: number;
  treadmillSeconds: number;
  maxLevelReached: number;
  craftsDone: number;
  tradesDone: number;
  chestsOpened: number;
  legendaryPlusHatched: number;
}

export interface MissionProgress {
  dailyKey: string; // YYYY-MM-DD
  weeklyKey: string; // YYYY-Wxx
  dailyEggsStolen: number;
  dailyEggsHatched: number;
  dailyMoneyEarned: number;
  dailyTreadmillTicks: number;
  dailyBossEscapes: number;
  weeklyEggsStolen: number;
  weeklyEggsHatched: number;
  weeklyRarePlusHatched: number;
  weeklyCraftsDone: number;
  claimedMissionIds: string[];
}

export interface PlayerProfile {
  playerId: string;
  name: string;
  money: number;
  vaultMoney: number;
  totalEarned: number;
  rebirths: number;
  unlockedLevel: number; // 1..50 (all 50 unlocked!)
  completedLevel50: boolean;
  treadmillTier: number; // 1..5
  trainingPoints: number;
  ownedTrails: string[];
  equippedTrailId: string | null;
  ownedWeapons: string[];
  equippedWeaponId: string | null;
  upgrades: UpgradeLevels;
  customization: PlayerCustomization;
  hatchSlots: HatchSlot[];
  pets: OwnedPet[];
  discoveredPetIds: string[];
  quests: QuestProgress;
  dailyRewards: DailyRewardState;
  lastLuckyWheelDate?: string | null; // YYYY-MM-DD UTC (strictly 1 spin per day!)
  missions: MissionProgress;
  claimedAchievements: string[];
  openedChests: string[];
  stats: PlayerStats;
}

export interface CarriedEggState {
  eggId: string;
  eggSize: EggSize;
  levelId: number;
  stolenFromNestId: string;
  bossId: string;
  stolenFromPlayerId?: string;
}

export interface AdminGodState {
  invisible: boolean;
  fly: boolean;
  noclip: boolean;
  invincible: boolean;
  infiniteSprint: boolean;
  speedMultiplier: number; // 1..15
}

export interface LobbyPlayerState {
  playerId: string;
  name: string;
  baseIndex: number; // 0, 1, or 2
  currentLevel: number; // 0 = Start Safe Area, 1..50 = Level, 51 = Finish Sanctuary
  unlockedLevel: number;
  completedLevel50: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  anim: AnimationState;
  carriedEggs: CarriedEggState[];
  customization: PlayerCustomization;
  equippedTrailId: string | null;
  equippedWeaponId?: string | null;
  onTreadmillTier: number | null;
  baseLevel: number;
  rebirths: number;
  incomePerSec: number;
  gateShieldUntil: number;
  knockdownUntil: number;
  hatchSlots: HatchSlot[];
  basePets: OwnedPet[];
  followerPets: OwnedPet[];
  vaultMoney: number;
  hp?: number;
  maxHp?: number;
  isInvisibleAdmin?: boolean; // Only ever visible to verified SUPER_ADMIN self
}

export interface WorldNestState {
  id: string;
  levelId: number;
  rarityIndex: number; // 0..6
  x: number;
  z: number;
  eggId: string | null;
  eggSize: EggSize;
  stolenByPlayerId: string | null;
  respawnAt: number;
  returnedFlashUntil: number;
}

export interface WorldBossState {
  id: string; // 'boss_1' .. 'boss_50'
  levelId: number;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  yaw: number;
  state: BossAiState;
  stateTimer: number;
  targetPlayerId: string | null;
  stolenNestId: string | null;
  chaseSpeed: number;
  detectRange: number;
  scale: number;
  hp?: number;
  maxHp?: number;
  defeatedUntil?: number;
  customSpeedOverride?: number | null;
  customScaleOverride?: number | null;
}

export interface TradeOffer {
  playerId: string;
  petUids: string[];
  hatchSlotIndices: number[];
  accepted: boolean;
}

export interface TradeSession {
  id: string;
  fromPlayerId: string;
  fromName: string;
  toPlayerId: string;
  toName: string;
  status: 'pending' | 'active' | 'countdown' | 'completed' | 'cancelled';
  offers: Record<string, TradeOffer>;
  countdownEndsAt: number | null;
}

export type LobbyCapacity = 3 | 4 | 5;
export type InvitePermission = 'host_only' | 'anyone';

export interface LobbySummary {
  id: string;
  name: string;
  code: string;
  isPrivate: boolean;
  isSystemPublic: boolean;
  serverNumber: number | null;
  hostPlayerId: string | null;
  invitePermission: InvitePermission;
  inviteToken?: string;
  playerCount: number;
  maxPlayers: LobbyCapacity;
  bossFightActive: boolean;
  players: {
    playerId: string;
    name: string;
    currentLevel: number;
    unlockedLevel: number;
    rebirths: number;
    isHost?: boolean;
  }[];
}

export interface MainLobbyPlayerState {
  playerId: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  anim: AnimationState;
  customization: PlayerCustomization;
  equippedTrailId: string | null;
  rebirths: number;
  money: number;
  bossesDefeated: number;
  isInvisibleAdmin?: boolean;
}

export interface MainLobbySnapshot {
  serverTime: number;
  onlineCount: number;
  capacity: number;
  players: MainLobbyPlayerState[];
  publicServerCount: number;
  totalArenaPlayers: number;
}

export type LobbyLeaderboardCategory =
  | 'richest'
  | 'highest_level'
  | 'eggs_stolen'
  | 'pets_collected'
  | 'pet_income'
  | 'bosses_defeated';

export interface LobbyLeaderboardEntry {
  playerId: string;
  name: string;
  outfitId: string;
  skinTone: string;
  hatId: string;
  currentLevel: number;
  totalEarned: number;
  money: number;
  eggsStolen: number;
  petsCollected: number;
  highestPetRarity: Rarity;
  incomePerSec: number;
  bossesEscaped: number;
  bossesDefeated: number;
  rebirths: number;
  rank: number;
}

export interface GlobalLeaderboardEntry {
  rank: number;
  playerId: string;
  name: string;
  outfitId: string;
  skinTone: string;
  totalEarned: number;
  money: number;
  highestLevel: number;
  petsCollected: number;
  discoveredPets: number;
  bossesDefeated: number;
  bossesEscaped: number;
  rebirths: number;
}

export interface GlobalLeaderboardData {
  updatedAt: number;
  richest: GlobalLeaderboardEntry[];
  highestLevel: GlobalLeaderboardEntry[];
  petCollectors: GlobalLeaderboardEntry[];
  bossHunters: GlobalLeaderboardEntry[];
}

export type FinalBossPhase =
  | 'dormant'
  | 'awakening'
  | 'roar'
  | 'ground_slam'
  | 'dark_energy'
  | 'charge'
  | 'summon_minions'
  | 'area_nova'
  | 'enraged'
  | 'defeated';

export interface FinalBossHazard {
  id: string;
  kind: 'ground_slam' | 'dark_energy' | 'charge_lane' | 'area_nova';
  x: number;
  z: number;
  tx?: number;
  tz?: number;
  radius: number;
  createdAt: number;
  impactAt: number;
  expiresAt: number;
  triggered?: boolean;
}

export interface FinalBossMinion {
  id: string;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  targetPlayerId?: string | null;
  elite?: boolean;
  lastAttackAt?: number;
}

export interface FinalBossState {
  encounterId: string;
  active: boolean;
  name: string;
  hp: number;
  maxHp: number;
  phase: FinalBossPhase;
  phaseLabel: string;
  phaseTimer: number;
  x: number;
  z: number;
  yaw: number;
  scale: number;
  enraged: boolean;
  defeatedAt: number | null;
  respawnAt: number | null;
  participants: Record<string, number>;
  rewardedPlayerIds: string[];
  hazards: FinalBossHazard[];
  minions: FinalBossMinion[];
  lastDamageAt: number;
  lastDamageAmount: number;
  lastAttackerName: string | null;
}

export interface LobbySnapshot {
  lobby: LobbySummary;
  serverTime: number;
  players: LobbyPlayerState[];
  nests: WorldNestState[];
  bosses: WorldBossState[];
  activeEvent: ActiveSpecialEvent | null;
  trades: TradeSession[];
  leaderboard: LobbyLeaderboardEntry[];
  finalBoss: FinalBossState;
  eggResetWave: EggResetWaveState;
}

export interface AdminSecurityLog {
  id: string;
  timestamp: number;
  actorEmail: string;
  action: string;
  target: string;
  details: string;
  ok: boolean;
}

export interface AdminBackupEntry {
  id: string;
  createdAt: number;
  playerId: string;
  playerName: string;
  reason: string;
}

export type UpgradeKey = keyof UpgradeLevels;

export type ClientMessage =
  | { type: 'hello'; playerId: string; name: string }
  | { type: 'admin_auth'; token: string }
  | { type: 'admin_god_update'; god: Partial<AdminGodState> }
  | { type: 'enter_main_lobby' }
  | { type: 'main_lobby_move'; x: number; y: number; z: number; yaw: number; anim: AnimationState }
  | { type: 'play_matchmake' }
  | { type: 'request_global_leaderboard' }
  | { type: 'list_lobbies' }
  | {
      type: 'create_lobby';
      name: string;
      isPrivate: boolean;
      maxPlayers?: LobbyCapacity;
      invitePermission?: InvitePermission;
    }
  | { type: 'join_lobby'; lobbyId?: string; code?: string; inviteToken?: string }
  | { type: 'quick_join' }
  | { type: 'leave_lobby' }
  | { type: 'kick_player'; targetPlayerId: string }
  | { type: 'close_lobby' }
  | { type: 'transfer_host'; targetPlayerId: string }
  | { type: 'move'; x: number; y: number; z: number; yaw: number; anim: AnimationState; onTreadmillTier?: number | null }
  | { type: 'steal_nest'; nestId: string }
  | { type: 'steal_rival_egg'; targetPlayerId: string; slotIndex: number }
  | { type: 'deposit_egg'; slotIndex?: number; x?: number; z?: number }
  | { type: 'hatch_slot'; slotIndex: number }
  | { type: 'collect_vault' }
  | { type: 'activate_gate' }
  | { type: 'buy_upgrade'; upgrade: UpgradeKey }
  | { type: 'unlock_level'; levelId: number }
  | { type: 'claim_finish' }
  | { type: 'start_final_boss' }
  | { type: 'attack_final_boss'; minionId?: string }
  | { type: 'attack_level_boss'; bossId?: string }
  | { type: 'reset_boss_eggs'; levelId: number; luckyBoost?: boolean }
  | { type: 'spin_lucky_wheel'; currency: 'money' | 'tp' }
  | { type: 'buy_weapon'; weaponId: string }
  | { type: 'equip_weapon'; weaponId: string | null }
  | { type: 'train_treadmill'; tier: number }
  | { type: 'buy_treadmill'; tier: number }
  | { type: 'buy_trail'; trailId: string }
  | { type: 'equip_trail'; trailId: string | null }
  | { type: 'pet_action'; action: 'toggle_base' | 'toggle_follow' | 'level_up' | 'sell' | 'rename'; petUid: string; nickname?: string }
  | { type: 'update_customization'; customization: Partial<PlayerCustomization>; name?: string }
  | { type: 'claim_quest'; questId: string }
  | { type: 'claim_daily_reward' }
  | { type: 'claim_mission'; missionId: string }
  | { type: 'claim_achievement'; achievementId: string }
  | { type: 'craft_pets'; petUids: string[] }
  | { type: 'open_chest'; chestId: string }
  | { type: 'trade_request'; targetPlayerId: string }
  | { type: 'trade_respond'; tradeId: string; accept: boolean }
  | { type: 'trade_update_offer'; tradeId: string; petUids: string[]; hatchSlotIndices: number[] }
  | { type: 'trade_toggle_accept'; tradeId: string; accepted: boolean }
  | { type: 'trade_cancel'; tradeId: string }
  | { type: 'rebirth' };

export type ServerMessage =
  | {
      type: 'welcome';
      profile: PlayerProfile;
      lobbies: LobbySummary[];
      globalLeaderboard: GlobalLeaderboardData;
    }
  | { type: 'main_lobby_joined'; snapshot: MainLobbySnapshot; lobbies: LobbySummary[]; globalLeaderboard: GlobalLeaderboardData }
  | { type: 'main_lobby_tick'; snapshot: MainLobbySnapshot }
  | { type: 'global_leaderboard'; leaderboard: GlobalLeaderboardData }
  | { type: 'lobbies_list'; lobbies: LobbySummary[] }
  | { type: 'lobby_joined'; snapshot: LobbySnapshot; profile: PlayerProfile }
  | { type: 'lobby_left'; reason?: string }
  | { type: 'state_tick'; snapshot: LobbySnapshot }
  | { type: 'profile_sync'; profile: PlayerProfile }
  | { type: 'admin_auth_result'; ok: boolean; email?: string; god?: AdminGodState; message?: string }
  | { type: 'admin_teleport'; x: number; y: number; z: number }
  | { type: 'final_boss_announcement'; title: string; subtitle: string; kind: 'challenge' | 'phase' | 'victory' }
  | { type: 'boss_knockback'; vx: number; vz: number; damage?: number }
  | { type: 'player_respawn'; x: number; y: number; z: number; reason: string; killer?: string }
  | { type: 'wheel_result'; sliceIndex: number; label: string; rewardSummary: string; color: string }
  | {
      type: 'event';
      kind:
        | 'stolen'
        | 'boss_wake'
        | 'hatched'
        | 'caught'
        | 'egg_returned'
        | 'raid'
        | 'unlocked'
        | 'rebirth'
        | 'finish'
        | 'final_boss'
        | 'trained'
        | 'crafted'
        | 'trade'
        | 'chest'
        | 'daily'
        | 'mission'
        | 'achievement'
        | 'special_event'
        | 'broadcast'
        | 'info'
        | 'error';
      message: string;
      payload?: Record<string, unknown>;
    }
  | { type: 'error'; code: string; message: string };
