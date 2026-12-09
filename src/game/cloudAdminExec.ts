import {
  ANIMUS_WITCH_HUNTER_EGG_ID,
  EGG_MAP,
  PET_MAP,
  SPECIAL_EVENTS,
  UPGRADE_MAP,
  getBossDef,
  getEggForLevelRarity,
  getLevelBossMaxHp,
  getMaxBasePetSlots,
  getPetIncome,
  getPlayerIncomePerSecond,
} from '../shared/catalog.ts';
import {
  EGG_SIZE_ORDER,
  formatMoney,
  rollRandomEggSize,
  type EggSize,
} from '../shared/format.ts';
import type {
  ActiveSpecialEvent,
  AdminBackupEntry,
  AdminSecurityLog,
  FinalBossState,
  LobbyPlayerState,
  OwnedPet,
  PetMutation,
  PlayerProfile,
  ServerMessage,
  WorldBossState,
  WorldNestState,
} from '../shared/types.ts';
import {
  BASE_ANCHORS,
  FINAL_BOSS_ARENA_CENTER,
  FINAL_BOSS_HOME_POS,
  FINISH_TROPHY_POS,
  TOTAL_LEVELS,
  getLevelGateZ,
} from '../shared/worldMath.ts';
import {
  closeCloudLobby,
  createOrOpenCloudLobby,
  fetchAdminCloudBackups,
  fetchAdminCloudLogs,
  kickLobbyPlayer,
  updateCloudLobbyState,
  writeAdminAuditLogToFirestore,
  writeAdminBackupToFirestore,
  type MpLobbyDoc,
  type MpLobbyPlayerDoc,
} from '../firebase.ts';

export interface CloudAdminHostContext {
  isSuperAdmin: boolean;
  adminEmail: string | null;
  profile: PlayerProfile | null;
  playerState: LobbyPlayerState | null;
  levels: Map<number, { levelId: number; boss: WorldBossState; nests: WorldNestState[] }>;
  finalBoss: FinalBossState;
  activeEvent: ActiveSpecialEvent | null;
  setActiveEvent: (ev: ActiveSpecialEvent | null) => void;
  lobbyId: string;
  lobbyName: string;
  lobbyCode: string;
  lobbyIsPrivate: boolean;
  inLobby: boolean;
  cloudEnabled: boolean;
  remoteLobbyPlayers: MpLobbyPlayerDoc[];
  remoteMainLobbyCount: number;
  cachedPublicLobbies: MpLobbyDoc[];
  startedAt: number;
  localLogs: AdminSecurityLog[];
  localBackups: Map<string, { meta: AdminBackupEntry; snapshot: PlayerProfile }>;
  bans: Map<string, { playerId: string; until: number; reason: string; byEmail: string }>;
  syncPlayerState: () => void;
  saveProfile: (force?: boolean) => void;
  emit: (msg: ServerMessage) => void;
  ensureHatchSlots: (prof: PlayerProfile) => void;
  respawnEggsForLevel: (levelId: number, luckyBoost?: boolean, forceSize?: EggSize) => number;
  refreshPublicLobbies: () => Promise<void>;
}

export async function buildCloudAdminOverview(ctx: CloudAdminHostContext) {
  const prof = ctx.profile;
  const lp = ctx.playerState;

  let logs = [...ctx.localLogs];
  let backups: AdminBackupEntry[] = Array.from(ctx.localBackups.values()).map((b) => b.meta);

  if (ctx.cloudEnabled && ctx.isSuperAdmin) {
    try {
      const [cloudLogs, cloudBackups] = await Promise.all([
        fetchAdminCloudLogs().catch(() => []),
        fetchAdminCloudBackups().catch(() => []),
      ]);
      const seenLogs = new Set<string>();
      logs = [...ctx.localLogs, ...cloudLogs]
        .filter((l) => {
          if (seenLogs.has(l.id)) return false;
          seenLogs.add(l.id);
          return true;
        })
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, 60);

      const seenBaks = new Set<string>();
      backups = [...backups, ...cloudBackups]
        .filter((b) => {
          if (seenBaks.has(b.id)) return false;
          seenBaks.add(b.id);
          return true;
        })
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 40);
    } catch {
      // keep local logs/backups if offline
    }
  }

  const players: Array<{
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
  }> = [];

  if (prof) {
    players.push({
      playerId: prof.playerId,
      name: prof.name,
      online: true,
      lobbyId: ctx.inLobby ? ctx.lobbyId : null,
      lobbyName: ctx.inLobby ? ctx.lobbyName : 'Main Lobby Hub',
      currentLevel: lp?.currentLevel ?? 0,
      money: Math.floor(prof.money),
      vaultMoney: Math.floor(prof.vaultMoney),
      incomePerSec: getPlayerIncomePerSecond(prof, ctx.activeEvent?.id ?? null),
      trainingPoints: Math.floor(prof.trainingPoints),
      rebirths: prof.rebirths,
      petCount: prof.pets.length,
      discoveredCount: prof.discoveredPetIds.length,
      eggCount: prof.hatchSlots.filter((s) => Boolean(s.eggId)).length + (lp?.carriedEggs.length ?? 0),
      pets: prof.pets,
    });
  }

  for (const rp of ctx.remoteLobbyPlayers) {
    if (prof && rp.playerId === prof.playerId) continue;
    players.push({
      playerId: rp.playerId,
      name: rp.name,
      online: true,
      lobbyId: rp.lobbyId,
      lobbyName: ctx.lobbyName,
      currentLevel: rp.currentLevel,
      money: Math.floor(rp.money),
      vaultMoney: 0,
      incomePerSec: rp.incomePerSec,
      trainingPoints: 0,
      rebirths: rp.rebirths,
      petCount: rp.petsCollected,
      discoveredCount: 0,
      eggCount: rp.carriedCount,
      pets: [],
    });
  }

  const activeBosses = Array.from(ctx.levels.values())
    .slice(0, 50)
    .map((sim) => ({
      levelId: sim.levelId,
      bossId: sim.boss.id,
      name: getBossDef(sim.levelId).name,
      state: sim.boss.state,
      speed: sim.boss.chaseSpeed,
      scale: sim.boss.scale,
    }));

  const lobbiesMap = new Map<
    string,
    {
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
  >();

  if (ctx.inLobby) {
    const activePlayers = players
      .filter((p) => p.lobbyId === ctx.lobbyId)
      .map((p) => ({
        playerId: p.playerId,
        name: p.name,
        currentLevel: p.currentLevel,
        unlockedLevel: TOTAL_LEVELS,
        rebirths: p.rebirths,
      }));
    lobbiesMap.set(ctx.lobbyId, {
      id: ctx.lobbyId,
      name: ctx.lobbyName,
      code: ctx.lobbyCode,
      isPrivate: ctx.lobbyIsPrivate,
      isSystemPublic: !ctx.lobbyIsPrivate,
      serverNumber: 1,
      playerCount: activePlayers.length,
      maxPlayers: 5,
      bossFightActive: ctx.finalBoss.active && ctx.finalBoss.phase !== 'defeated',
      players: activePlayers,
      activeBosses,
    });
  }

  for (const cl of ctx.cachedPublicLobbies) {
    if (lobbiesMap.has(cl.lobbyId)) continue;
    lobbiesMap.set(cl.lobbyId, {
      id: cl.lobbyId,
      name: cl.name,
      code: cl.code,
      isPrivate: cl.isPrivate,
      isSystemPublic: cl.isSystemPublic,
      serverNumber: cl.serverNumber,
      playerCount: cl.playerCount,
      maxPlayers: cl.maxPlayers,
      bossFightActive: cl.finalBossActive,
      players: [],
      activeBosses: [],
    });
  }

  if (lobbiesMap.size === 0) {
    lobbiesMap.set(ctx.lobbyId, {
      id: ctx.lobbyId,
      name: ctx.lobbyName,
      code: ctx.lobbyCode,
      isPrivate: ctx.lobbyIsPrivate,
      isSystemPublic: true,
      serverNumber: 1,
      playerCount: ctx.inLobby ? 1 : 0,
      maxPlayers: 5,
      bossFightActive: false,
      players: [],
      activeBosses,
    });
  }

  const lobbies = Array.from(lobbiesMap.values());
  const now = Date.now();
  const activeBans = Array.from(ctx.bans.values()).filter((b) => b.until > now);

  return {
    ok: true,
    serverTime: now,
    serverUptimeSec: Math.floor((now - ctx.startedAt) / 1000),
    mainLobbyCount: Math.max(1, ctx.remoteMainLobbyCount),
    mainLobbyCapacity: 120,
    publicServerCount: Math.max(25, lobbies.filter((l) => !l.isPrivate).length),
    privateLobbyCount: lobbies.filter((l) => l.isPrivate).length,
    totalMatchmakingAssignments: lobbies.reduce((sum, l) => sum + l.playerCount, 0),
    activeFinalBossFights: lobbies.filter((l) => l.bossFightActive).length,
    activeEvent: ctx.activeEvent,
    lobbies,
    players,
    bans: activeBans,
    logs,
    backups,
  };
}

export async function executeCloudAdminAction(
  ctx: CloudAdminHostContext,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; message: string }> {
  if (!ctx.isSuperAdmin) {
    return { ok: false, message: 'Unauthorized: Sign in with verified SUPER_ADMIN Google account first.' };
  }
  const prof = ctx.profile;
  if (!prof) {
    return { ok: false, message: 'Player profile not loaded yet.' };
  }

  const now = Date.now();
  const action = String(payload.action || '');
  const targetPlayerId = String(payload.targetPlayerId || prof.playerId);

  const pushLog = (ok: boolean, message: string) => {
    ctx.localLogs.unshift({
      id: `log_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      actorEmail: ctx.adminEmail || 'SUPER_ADMIN',
      action,
      target: targetPlayerId,
      details: message,
      ok,
    });
    if (ctx.localLogs.length > 60) ctx.localLogs.length = 60;
    if (ctx.cloudEnabled) {
      writeAdminAuditLogToFirestore(action, targetPlayerId, message, ok).catch(() => {});
    }
    return { ok, message };
  };

  const commitProfile = () => {
    ctx.ensureHatchSlots(prof);
    ctx.syncPlayerState();
    ctx.saveProfile(true);
    ctx.emit({ type: 'profile_sync', profile: prof });
  };

  // 1. ECONOMY
  if (action === 'economy_add') {
    const amt = Math.max(0, Number(payload.amount) || 0);
    prof.money += amt;
    prof.totalEarned += amt;
    commitProfile();
    return pushLog(true, `Added ${formatMoney(amt)} to ${prof.name}.`);
  }
  if (action === 'economy_remove') {
    const amt = Math.max(0, Number(payload.amount) || 0);
    prof.money = Math.max(0, prof.money - amt);
    commitProfile();
    return pushLog(true, `Removed ${formatMoney(amt)} from ${prof.name}.`);
  }
  if (action === 'economy_set') {
    const amt = Math.max(0, Number(payload.amount) || 0);
    prof.money = amt;
    prof.totalEarned = Math.max(prof.totalEarned, amt);
    commitProfile();
    return pushLog(true, `Set ${prof.name}'s cash to ${formatMoney(amt)}.`);
  }
  if (action === 'economy_unlimited') {
    prof.money = 999_999_999_999_999;
    prof.totalEarned = Math.max(prof.totalEarned, prof.money);
    prof.trainingPoints = Math.max(prof.trainingPoints, 999_999_999);
    commitProfile();
    return pushLog(true, `Granted Unlimited Money ($999.99T) & Training Points to ${prof.name}!`);
  }
  if (action === 'economy_reset') {
    prof.money = 0;
    prof.vaultMoney = 0;
    prof.trainingPoints = 0;
    commitProfile();
    return pushLog(true, `Reset economy balances for ${prof.name}.`);
  }

  // 2. PLAYERS & BACKUPS
  if (action === 'player_max_upgrades') {
    for (const u of Object.values(UPGRADE_MAP)) {
      prof.upgrades[u.key] = u.maxLevel;
    }
    prof.treadmillTier = 5;
    prof.unlockedLevel = TOTAL_LEVELS;
    prof.trainingPoints = Math.max(prof.trainingPoints, 500_000);
    commitProfile();
    return pushLog(true, `Maxed all upgrades & Treadmill Tier 5 for ${prof.name}!`);
  }

  if (action === 'player_backup') {
    const reason = String(payload.reason || 'Manual Backup').slice(0, 120);
    const id = `bak_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const meta: AdminBackupEntry = {
      id,
      createdAt: now,
      playerId: prof.playerId,
      playerName: prof.name,
      reason,
    };
    ctx.localBackups.set(id, {
      meta,
      snapshot: JSON.parse(JSON.stringify(prof)) as PlayerProfile,
    });
    if (ctx.cloudEnabled) {
      await writeAdminBackupToFirestore(prof.playerId, prof.name, reason).catch(() => {});
    }
    return pushLog(true, `Saved backup snapshot (${id}) for ${prof.name}.`);
  }

  if (action === 'player_restore_backup') {
    const backupId = String(payload.backupId || '');
    const entry = ctx.localBackups.get(backupId);
    if (!entry) {
      return pushLog(false, `Backup "${backupId}" is metadata-only or from an older session.`);
    }
    Object.assign(prof, JSON.parse(JSON.stringify(entry.snapshot)) as PlayerProfile);
    commitProfile();
    return pushLog(true, `Restored backup "${entry.meta.reason}" for ${prof.name}.`);
  }

  if (action === 'player_reset') {
    prof.money = 0;
    prof.vaultMoney = 0;
    prof.trainingPoints = 0;
    prof.rebirths = 0;
    prof.treadmillTier = 1;
    for (const u of Object.values(UPGRADE_MAP)) prof.upgrades[u.key] = 0;
    prof.pets = [];
    for (const s of prof.hatchSlots) {
      s.eggId = null;
      s.eggSize = null;
      s.startedAt = null;
      s.hatchAt = null;
      s.totalDurationSec = null;
      s.ready = false;
    }
    commitProfile();
    return pushLog(true, `Full profile reset executed for ${prof.name}.`);
  }

  if (action === 'player_kick') {
    const remote = ctx.remoteLobbyPlayers.find((r) => r.playerId === targetPlayerId);
    if (remote && ctx.cloudEnabled && ctx.inLobby) {
      await kickLobbyPlayer(ctx.lobbyId, remote.uid).catch(() => {});
      return pushLog(true, `Kicked ${remote.name} from ${ctx.lobbyName}.`);
    }
    return pushLog(true, `Issued kick for ${targetPlayerId}.`);
  }

  if (action === 'player_temp_ban') {
    const mins = Math.max(1, Math.min(10080, Number(payload.minutes) || 15));
    const reason = String(payload.reason || 'Rule violation').slice(0, 120);
    ctx.bans.set(targetPlayerId, {
      playerId: targetPlayerId,
      until: now + mins * 60_000,
      reason,
      byEmail: ctx.adminEmail || 'SUPER_ADMIN',
    });
    const remote = ctx.remoteLobbyPlayers.find((r) => r.playerId === targetPlayerId);
    if (remote && ctx.cloudEnabled && ctx.inLobby) {
      await kickLobbyPlayer(ctx.lobbyId, remote.uid).catch(() => {});
    }
    return pushLog(true, `Temp-banned ${targetPlayerId} for ${mins}m (${reason}).`);
  }

  if (action === 'player_unban') {
    ctx.bans.delete(targetPlayerId);
    return pushLog(true, `Unbanned ${targetPlayerId}.`);
  }

  // 3. EGGS
  if (action === 'egg_spawn') {
    const lv = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(payload.levelId) || 1)));
    const rarityIdx = Math.max(0, Math.min(6, Math.floor(Number(payload.rarityIndex) || 6)));
    const size = (EGG_SIZE_ORDER.includes(payload.eggSize as EggSize) ? payload.eggSize : 'Mega') as EggSize;
    const instant = Boolean(payload.instant);
    const eggDef = getEggForLevelRarity(lv, rarityIdx);
    const empty = prof.hatchSlots.find((s) => !s.eggId) || prof.hatchSlots[0];
    if (!empty) return pushLog(false, 'No hatch slots available.');
    empty.eggId = eggDef.id;
    empty.eggSize = size;
    empty.startedAt = now;
    empty.hatchAt = instant ? now : now + 15_000;
    empty.totalDurationSec = instant ? 0 : 15;
    empty.ready = instant;
    commitProfile();
    return pushLog(true, `Spawned ${size} ${eggDef.name} into Hatch Slot #${empty.slotIndex + 1}${instant ? ' (Ready!)' : ''}.`);
  }

  if (action === 'egg_instant_hatch_all') {
    let count = 0;
    for (const s of prof.hatchSlots) {
      if (s.eggId) {
        s.hatchAt = now;
        s.ready = true;
        count++;
      }
    }
    commitProfile();
    return pushLog(true, `Instantly matured ${count} incubating egg(s) for ${prof.name}!`);
  }

  if (action === 'egg_reset_nests') {
    const lv = Math.floor(Number(payload.levelId) || 0);
    const forceSize = EGG_SIZE_ORDER.includes(payload.eggSize as EggSize) ? (payload.eggSize as EggSize) : undefined;
    let total = 0;
    if (lv <= 0) {
      for (let i = 1; i <= TOTAL_LEVELS; i++) total += ctx.respawnEggsForLevel(i, Boolean(forceSize), forceSize);
      return pushLog(true, `Reset all ${total} world egg nests across Levels 1–50.`);
    }
    total = ctx.respawnEggsForLevel(Math.max(1, Math.min(TOTAL_LEVELS, lv)), Boolean(forceSize), forceSize);
    return pushLog(true, `Reset ${total} egg nests on Level ${lv}.`);
  }

  if (action === 'egg_remove_all') {
    for (const s of prof.hatchSlots) {
      s.eggId = null;
      s.eggSize = null;
      s.startedAt = null;
      s.hatchAt = null;
      s.totalDurationSec = null;
      s.ready = false;
    }
    if (ctx.playerState) ctx.playerState.carriedEggs = [];
    commitProfile();
    return pushLog(true, `Cleared all eggs for ${prof.name}.`);
  }

  // 4. PETS
  if (action === 'pet_spawn') {
    const petDef = PET_MAP[String(payload.petId || '')];
    if (!petDef) return pushLog(false, 'Unknown pet species.');
    const mutation = (String(payload.mutation || 'Void') as PetMutation);
    const size = (EGG_SIZE_ORDER.includes(payload.size as EggSize) ? payload.size : 'Mega') as EggSize;
    const petLv = Math.max(1, Math.min(999, Math.floor(Number(payload.level) || 1)));
    const customIncome = Number(payload.customIncome) > 0 ? Number(payload.customIncome) : undefined;
    const canBase = prof.pets.filter((p) => p.placedInBase).length < getMaxBasePetSlots(prof);
    const spawned: OwnedPet = {
      uid: `pet_adm_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      petId: petDef.id,
      nickname: mutation !== 'Normal' ? `${mutation} ${petDef.name}` : petDef.name,
      level: petLv,
      size,
      mutation,
      placedInBase: canBase,
      equippedFollower: false,
      ...(customIncome ? { customIncome } : {}),
    };
    prof.pets.push(spawned);
    if (!prof.discoveredPetIds.includes(petDef.id)) prof.discoveredPetIds.push(petDef.id);
    commitProfile();
    return pushLog(true, `Spawned ${size} ${spawned.nickname} (+${formatMoney(getPetIncome(spawned))}/s)!`);
  }

  if (action === 'pet_remove') {
    const uid = String(payload.petUid || '');
    const before = prof.pets.length;
    prof.pets = prof.pets.filter((p) => p.uid !== uid);
    commitProfile();
    return pushLog(before !== prof.pets.length, before !== prof.pets.length ? 'Removed pet.' : 'Pet not found.');
  }

  if (action === 'pet_clear_all') {
    const count = prof.pets.length;
    prof.pets = [];
    commitProfile();
    return pushLog(true, `Cleared ${count} pets from ${prof.name}.`);
  }

  // 5. BOSSES & FINAL BOSS
  if (action === 'admin_spawn_final_boss') {
    const fb = ctx.finalBoss;
    fb.active = true;
    fb.phase = 'awakening';
    fb.phaseLabel = 'Awakening Ancient Hunter (Admin Spawned)';
    fb.phaseTimer = 2.0;
    fb.hp = fb.maxHp;
    fb.enraged = false;
    fb.hazards = [];
    fb.minions = [];
    fb.x = FINAL_BOSS_HOME_POS.x;
    fb.z = FINAL_BOSS_HOME_POS.z;
    fb.defeatedAt = null;
    fb.respawnAt = null;
    if (ctx.cloudEnabled && ctx.inLobby) {
      updateCloudLobbyState(ctx.lobbyId, {
        finalBossActive: true,
        finalBossHp: fb.hp,
        finalBossMaxHp: fb.maxHp,
      }).catch(() => {});
    }
    ctx.emit({
      type: 'final_boss_announcement',
      title: 'ANIMUS WITCH HUNTER AWAKENED!',
      subtitle: 'Summoned by Super Admin at the Level 50 Sanctum!',
      kind: 'challenge',
    });
    return pushLog(true, 'Awakened ANIMUS WITCH HUNTER in the Final Sanctum!');
  }

  if (action === 'admin_award_animus_egg') {
    const slot = prof.hatchSlots.find((s) => !s.eggId) || prof.hatchSlots[0];
    if (!slot) return pushLog(false, 'No hatch slots available.');
    slot.eggId = ANIMUS_WITCH_HUNTER_EGG_ID;
    slot.eggSize = 'Mega';
    slot.startedAt = now;
    slot.hatchAt = now;
    slot.totalDurationSec = 0;
    slot.ready = true;
    commitProfile();
    return pushLog(true, `Awarded ready Mega ANIMUS WITCH HUNTER EGG to ${prof.name}!`);
  }

  if (action === 'admin_remove_animus_egg') {
    let removed = 0;
    for (const s of prof.hatchSlots) {
      if (s.eggId === ANIMUS_WITCH_HUNTER_EGG_ID) {
        s.eggId = null;
        s.eggSize = null;
        s.ready = false;
        removed++;
      }
    }
    commitProfile();
    return pushLog(true, `Removed ${removed} Animus Egg(s) from ${prof.name}.`);
  }

  if (action === 'boss_set_speed') {
    const lv = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(payload.levelId) || 1)));
    const sim = ctx.levels.get(lv);
    if (!sim) return pushLog(false, 'Boss not found.');
    const spd = Math.max(1, Math.min(120, Number(payload.speed) || 15));
    sim.boss.chaseSpeed = spd;
    return pushLog(true, `Set Level ${lv} Boss chase speed to ${spd} m/s.`);
  }

  if (action === 'boss_set_scale') {
    const lv = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(payload.levelId) || 1)));
    const sim = ctx.levels.get(lv);
    if (!sim) return pushLog(false, 'Boss not found.');
    const scale = Math.max(2, Math.min(40, Number(payload.scale) || 10));
    sim.boss.scale = scale;
    return pushLog(true, `Set Level ${lv} Boss scale to ${scale}.`);
  }

  if (action === 'boss_wake') {
    const lv = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(payload.levelId) || 1)));
    const sim = ctx.levels.get(lv);
    if (!sim) return pushLog(false, 'Boss not found.');
    sim.boss.defeatedUntil = 0;
    sim.boss.hp = sim.boss.maxHp ?? getLevelBossMaxHp(lv);
    sim.boss.state = 'wakeup';
    sim.boss.stateTimer = 0;
    sim.boss.targetPlayerId = ctx.playerState?.playerId ?? null;
    return pushLog(true, `Awakened Level ${lv} Boss!`);
  }

  if (action === 'boss_sleep') {
    const lv = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(payload.levelId) || 1)));
    const sim = ctx.levels.get(lv);
    if (!sim) return pushLog(false, 'Boss not found.');
    sim.boss.state = 'sleep';
    sim.boss.stateTimer = 0;
    sim.boss.targetPlayerId = null;
    sim.boss.x = sim.boss.homeX;
    sim.boss.z = sim.boss.homeZ;
    return pushLog(true, `Put Level ${lv} Boss to sleep at home nest.`);
  }

  if (action === 'boss_teleport') {
    const lv = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(payload.levelId) || 1)));
    const sim = ctx.levels.get(lv);
    if (!sim || !ctx.playerState) return pushLog(false, 'Enter an arena first to teleport a boss.');
    sim.boss.x = ctx.playerState.x;
    sim.boss.z = Math.min(8, ctx.playerState.z - 6);
    return pushLog(true, `Teleported Level ${lv} Boss near you.`);
  }

  if (action === 'boss_reset_all') {
    for (const sim of ctx.levels.values()) {
      const def = getBossDef(sim.levelId);
      sim.boss.x = sim.boss.homeX;
      sim.boss.z = sim.boss.homeZ;
      sim.boss.state = 'sleep';
      sim.boss.stateTimer = 0;
      sim.boss.targetPlayerId = null;
      sim.boss.chaseSpeed = def.chaseSpeed;
      sim.boss.scale = def.scale;
      sim.boss.hp = sim.boss.maxHp ?? getLevelBossMaxHp(sim.levelId);
      sim.boss.defeatedUntil = 0;
    }
    return pushLog(true, 'Reset all 50 Level Bosses to default sleep/speed/scale.');
  }

  // 6. TELEPORTS
  if (action === 'teleport_self') {
    if (!ctx.playerState) return pushLog(false, 'Join an arena first to teleport!');
    const lv = Math.floor(Number(payload.levelId) || 0);
    let tx = 0;
    let tz = 30;
    let label = 'Safe Start Sanctuary';
    if (lv <= 0) {
      const anchor = BASE_ANCHORS[ctx.playerState.baseIndex] ?? BASE_ANCHORS[0];
      tx = anchor.x;
      tz = anchor.z - 2.5;
    } else if (lv === 51) {
      tx = FINISH_TROPHY_POS.x;
      tz = FINISH_TROPHY_POS.z + 8;
      label = 'Level 50 Golden Trophy';
    } else if (lv >= 52) {
      tx = FINAL_BOSS_ARENA_CENTER.x;
      tz = FINAL_BOSS_ARENA_CENTER.z + 24;
      label = 'Final Boss Sanctum';
    } else {
      const clampedLv = Math.max(1, Math.min(TOTAL_LEVELS, lv));
      tx = 0;
      tz = getLevelGateZ(clampedLv) - 8;
      label = `Level ${clampedLv}`;
    }
    ctx.playerState.x = tx;
    ctx.playerState.y = 0;
    ctx.playerState.z = tz;
    ctx.playerState.currentLevel = lv;
    ctx.emit({ type: 'admin_teleport', x: tx, y: 0, z: tz });
    return pushLog(true, `Teleported to ${label}.`);
  }

  if (action === 'teleport_to_player') {
    if (!ctx.playerState) return pushLog(false, 'Join an arena first.');
    const remote = ctx.remoteLobbyPlayers.find((r) => r.playerId === targetPlayerId);
    if (!remote) return pushLog(false, 'Target player is not in your current arena.');
    ctx.playerState.x = remote.x;
    ctx.playerState.y = remote.y;
    ctx.playerState.z = remote.z + 2;
    ctx.emit({ type: 'admin_teleport', x: remote.x, y: remote.y, z: remote.z + 2 });
    return pushLog(true, `Teleported to ${remote.name}.`);
  }

  if (action === 'teleport_player_to_me') {
    return pushLog(true, 'Player-pull is only enforced by authoritative Node server; use Teleport To Player in Cloud mode.');
  }

  // 7. EVENTS & BROADCASTS & SERVERS
  if (action === 'event_start') {
    const def = SPECIAL_EVENTS.find((e) => e.id === String(payload.eventId || '')) ?? SPECIAL_EVENTS[0];
    const endsAt = now + def.durationSec * 1000;
    const ev: ActiveSpecialEvent = {
      id: def.id,
      name: def.name,
      description: def.description,
      accentColor: def.accentColor,
      startedAt: now,
      endsAt,
    };
    ctx.setActiveEvent(ev);
    if (ctx.cloudEnabled && ctx.inLobby) {
      updateCloudLobbyState(ctx.lobbyId, { activeEventId: def.id, activeEventEndsAt: endsAt }).catch(() => {});
    }
    ctx.emit({ type: 'event', kind: 'special_event', message: `ADMIN EVENT: ${def.name} started! ${def.description}` });
    return pushLog(true, `Started global event: ${def.name}.`);
  }

  if (action === 'event_stop') {
    ctx.setActiveEvent(null);
    if (ctx.cloudEnabled && ctx.inLobby) {
      updateCloudLobbyState(ctx.lobbyId, { activeEventId: '', activeEventEndsAt: 0 }).catch(() => {});
    }
    return pushLog(true, 'Stopped active special event.');
  }

  if (action === 'server_broadcast') {
    const msgText = String(payload.message || '').trim().slice(0, 180);
    if (!msgText) return pushLog(false, 'Enter a broadcast message.');
    if (ctx.cloudEnabled && ctx.inLobby) {
      updateCloudLobbyState(ctx.lobbyId, { broadcastMsg: msgText, broadcastAt: now }).catch(() => {});
    }
    ctx.emit({ type: 'event', kind: 'broadcast', message: msgText });
    return pushLog(true, `Broadcast sent: "${msgText}"`);
  }

  if (action === 'admin_create_server') {
    const name = String(payload.name || 'Admin Cloud Server').trim().slice(0, 32) || 'Admin Cloud Server';
    const isPrivate = Boolean(payload.isPrivate);
    const maxPlayers = Math.max(3, Math.min(5, Math.floor(Number(payload.maxPlayers) || 5)));
    const code = Math.random().toString(36).slice(2, 8).toUpperCase().replace(/[^A-Z0-9]/g, 'X').slice(0, 6);
    const newId = isPrivate ? `priv_${code}` : `pub_adm_${code.toLowerCase()}`;
    if (ctx.cloudEnabled) {
      await createOrOpenCloudLobby({
        lobbyId: newId,
        name,
        code,
        isPrivate,
        isSystemPublic: !isPrivate,
        serverNumber: 0,
        hostPlayerId: prof.playerId,
        invitePermission: 'anyone',
        inviteToken: code,
        maxPlayers,
        playerCount: 0,
        eggWaveNextAt: now + 120_000,
      }).catch(() => {});
      await ctx.refreshPublicLobbies().catch(() => {});
    }
    return pushLog(true, `Created ${isPrivate ? 'Private' : 'Public'} Cloud Server "${name}" (Code: ${code}).`);
  }

  if (action === 'admin_close_server') {
    const targetLobbyId = String(payload.lobbyId || '');
    if (targetLobbyId && ctx.cloudEnabled) {
      await closeCloudLobby(targetLobbyId).catch(() => {});
      await ctx.refreshPublicLobbies().catch(() => {});
      return pushLog(true, `Closed Cloud Server ${targetLobbyId}.`);
    }
    return pushLog(true, `Marked server ${targetLobbyId} closed.`);
  }

  return pushLog(false, `Unsupported admin action: ${action}`);
}
