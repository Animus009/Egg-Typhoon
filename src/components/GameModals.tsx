import React, { useMemo, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Flag,
  Lock,
  Pencil,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import {
  ACCESSORIES,
  AURAS,
  EGGS,
  EGG_MAP,
  GLOVES,
  HATS,
  LEVELS,
  MUTATION_STYLE,
  OUTFITS,
  PETS,
  PET_FORMATIONS,
  PET_MAP,
  QUESTS,
  RUN_EFFECTS,
  SHOES,
  SKIN_TONES,
  TRAILS,
  TREADMILLS,
  UPGRADE_CATALOG,
  UPGRADE_MAP,
  getBossDef,
  getMaxBasePetSlots,
  getMaxFollowerPets,
  getPetIncome,
  getPetLevelUpCost,
  getPlayerIncomePerSecond,
  getPlayerRunSpeed,
  getRebirthRequirement,
  getTrailDef,
  getTreadmillTrainingPointsCost,
} from '../shared/catalog.ts';
import {
  EGG_SIZE_CONFIG,
  RARITY_ORDER,
  RARITY_STYLE,
  formatDuration,
  formatMoney,
  formatNumber,
} from '../shared/format.ts';
import type {
  ClientMessage,
  LobbySnapshot,
  OwnedPet,
  PlayerProfile,
} from '../shared/types.ts';
import type { ActiveModal } from './GameHud.tsx';

interface Props {
  modal: ActiveModal;
  profile: PlayerProfile;
  snapshot: LobbySnapshot | null;
  currentLevel: number;
  onClose: () => void;
  onSend: (msg: ClientMessage) => void;
  onStartTreadmill: (tier: number) => void;
}

const PetBadgeSvg: React.FC<{ primary: string; secondary: string; accent: string }> = ({
  primary,
  secondary,
  accent,
}) => (
  <svg viewBox="0 0 36 36" className="w-8 h-8 shrink-0" aria-hidden="true">
    <rect x="4" y="6" width="28" height="24" rx="8" fill={primary} stroke={accent} strokeWidth="2" />
    <circle cx="13" cy="17" r="2.5" fill="#0f172a" />
    <circle cx="23" cy="17" r="2.5" fill="#0f172a" />
    <ellipse cx="18" cy="24" rx="5.5" ry="3" fill={secondary} />
  </svg>
);

export const GameModals: React.FC<Props> = ({
  modal,
  profile,
  snapshot,
  currentLevel,
  onClose,
  onSend,
  onStartTreadmill,
}) => {
  const [petTab, setPetTab] = useState<'inventory' | 'hatch' | 'dex'>('inventory');
  const [petSort, setPetSort] = useState<'income' | 'rarity' | 'level'>('income');
  const [dexTier, setDexTier] = useState<number>(1);
  const [trailTab, setTrailTab] = useState<'cosmetic' | 'speed_boost'>('cosmetic');
  const [renamingUid, setRenamingUid] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [tierFilter, setTierFilter] = useState<number>(
    Math.max(1, Math.min(10, Math.ceil(Math.max(1, currentLevel) / 5)))
  );
  const [wardrobeName, setWardrobeName] = useState(profile.name);
  const [copiedCode, setCopiedCode] = useState(false);

  const sortedPets = useMemo(() => {
    const list = [...profile.pets];
    if (petSort === 'income') {
      list.sort((a, b) => getPetIncome(b) - getPetIncome(a));
    } else if (petSort === 'level') {
      list.sort((a, b) => b.level - a.level || getPetIncome(b) - getPetIncome(a));
    } else {
      list.sort((a, b) => {
        const ra = RARITY_STYLE[PET_MAP[a.petId]?.rarity ?? 'Common'].tierIndex;
        const rb = RARITY_STYLE[PET_MAP[b.petId]?.rarity ?? 'Common'].tierIndex;
        return rb - ra || getPetIncome(b) - getPetIncome(a);
      });
    }
    return list;
  }, [profile.pets, petSort]);

  const CORE_MODAL_IDS = new Set([
    'upgrades',
    'pets',
    'track',
    'treadmills',
    'trails',
    'quests',
    'rebirth',
    'wardrobe',
    'credits',
  ]);
  if (!modal || !CORE_MODAL_IDS.has(modal)) return null;

  const baseCount = profile.pets.filter((p) => p.placedInBase).length;
  const maxBase = getMaxBasePetSlots(profile);
  const followCount = profile.pets.filter((p) => p.equippedFollower).length;
  const maxFollow = getMaxFollowerPets(profile);
  const bestPetIncome = sortedPets.length > 0 ? getPetIncome(sortedPets[0]) : 0;
  const totalSpeed = getPlayerRunSpeed(profile);
  const equippedTrail = getTrailDef(profile.equippedTrailId);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/65"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0f1621] border border-slate-700/80 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-800">
          <div>
            <h2 className="font-display font-bold text-xl text-slate-100">
              {modal === 'upgrades' && 'Base & Character Upgrade Station'}
              {modal === 'treadmills' && '5-Tier Treadmill Training Bay'}
              {modal === 'trails' && 'Trail Shop — Cosmetic & Speed-Boost Trails'}
              {modal === 'pets' && 'Pets, Hatch Incubators & 350-Pet Dex'}
              {modal === 'track' && '50-Level Continuous Arena & 50 Sleeping Bosses'}
              {modal === 'quests' && 'Progression Quests'}
              {modal === 'rebirth' && 'Rebirth Shrine'}
              {modal === 'wardrobe' && 'Character Customization'}
              {modal === 'credits' && 'About Egg Dash: Pet Tycoon & Developer Credits'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 font-mono-num">
              Balance: <span className="text-amber-300 font-semibold">{formatMoney(profile.money)}</span>
              {' · '}
              Income: <span className="text-emerald-400 font-semibold">+{formatMoney(getPlayerIncomePerSecond(profile))}/s</span>
              {' · '}
              Speed: <span className="text-sky-300 font-semibold">{totalSpeed.toFixed(1)} m/s</span>
              {' · '}
              TP: <span className="text-cyan-300 font-semibold">{formatNumber(profile.trainingPoints)}</span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto game-scroll p-6">
          {/* 1. ALL 10 EXPONENTIAL PROGRESSION UPGRADES */}
          {modal === 'upgrades' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {UPGRADE_CATALOG.map((u) => {
                const lvl = profile.upgrades[u.key];
                const isMax = lvl >= u.maxLevel;
                const cost = u.getCost(lvl);
                const tpCost = u.key === 'treadmill' ? getTreadmillTrainingPointsCost(lvl) : 0;
                const hasTp = profile.trainingPoints >= tpCost;
                const canAfford = !isMax && profile.money >= cost && hasTp;
                return (
                  <div
                    key={u.key}
                    className="flex flex-col justify-between p-4 rounded-xl bg-[#161f2e] border border-slate-700/70"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display font-bold text-base text-slate-100">{u.title}</h3>
                        <span className="text-xs font-mono-num font-semibold text-sky-300">
                          Lv. {lvl}/{u.maxLevel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">{u.description}</p>
                      <div className="mt-3 text-xs text-slate-200 font-mono-num">
                        Current: <span className="text-emerald-300 font-semibold">{u.getEffectLabel(lvl)}</span>
                        {!isMax && (
                          <span className="text-slate-400"> → Next: {u.getEffectLabel(lvl + 1)}</span>
                        )}
                      </div>
                    </div>

                    <button
                      disabled={!canAfford}
                      onClick={() => onSend({ type: 'buy_upgrade', upgrade: u.key })}
                      className={`mt-4 w-full py-2.5 px-4 rounded-lg text-xs font-bold font-mono-num transition-colors cursor-pointer ${
                        isMax
                          ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          : canAfford
                          ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                          : 'bg-slate-800/90 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {isMax
                        ? 'MAX LEVEL'
                        : tpCost > 0
                        ? `Train · ${formatMoney(cost)} + ${formatNumber(tpCost)} TP`
                        : `Upgrade · ${formatMoney(cost)}`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* 2. 5-TIER TREADMILL TRAINING BAY */}
          {modal === 'treadmills' && (() => {
            const tmUpgrade = UPGRADE_MAP.treadmill;
            const tmLvl = profile.upgrades.treadmill;
            const tmMax = tmLvl >= tmUpgrade.maxLevel;
            const tmCash = tmUpgrade.getCost(tmLvl);
            const tmTp = getTreadmillTrainingPointsCost(tmLvl);
            const canTrain = !tmMax && profile.money >= tmCash && profile.trainingPoints >= tmTp;

            return (
              <div className="space-y-5">
                {/* Speed Formula Breakdown + Instant Training Upgrade */}
                <div className="p-4 rounded-xl bg-[#161f2e] border border-cyan-500/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-cyan-300 uppercase tracking-wider">
                      Total Running Speed Breakdown
                    </div>
                    <div className="mt-1 font-mono-num text-sm text-slate-200">
                      Base 10.0 + Speed Lv.{profile.upgrades.speed} (+{(profile.upgrades.speed * 1.15).toFixed(1)})
                      + Treadmill Lv.{tmLvl} (+{(tmLvl * 0.72).toFixed(1)})
                      {equippedTrail && equippedTrail.speedMultiplier > 1
                        ? ` × ${equippedTrail.speedMultiplier.toFixed(2)} (${equippedTrail.name})`
                        : ''}
                      {' = '}
                      <span className="text-amber-300 font-extrabold">{totalSpeed.toFixed(1)} m/s</span>
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      Run on any unlocked treadmill in the Start Safe Area to earn Training Points, then level up Treadmill Training to outrun faster bosses!
                    </div>
                  </div>
                  <button
                    disabled={!canTrain}
                    onClick={() => onSend({ type: 'buy_upgrade', upgrade: 'treadmill' })}
                    className={`shrink-0 px-4 py-2.5 rounded-xl text-xs font-bold font-mono-num cursor-pointer ${
                      canTrain
                        ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
                        : 'bg-slate-800 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    {tmMax
                      ? 'Treadmill Training MAX'
                      : `Train Speed Lv.${tmLvl + 1} · ${formatMoney(tmCash)} + ${formatNumber(tmTp)} TP`}
                  </button>
                </div>

                {/* 5 Treadmill Tiers */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {TREADMILLS.map((tm) => {
                    const owned = tm.tier <= profile.treadmillTier;
                    const isNext = tm.tier === profile.treadmillTier + 1;
                    const canBuy = isNext && profile.money >= tm.unlockCost;
                    return (
                      <div
                        key={tm.id}
                        className="p-4 rounded-xl bg-[#161f2e] border flex flex-col justify-between gap-3"
                        style={{ borderColor: owned ? `${tm.accentColor}88` : 'rgba(51,65,85,0.7)' }}
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span
                              className="text-xs font-mono-num font-bold"
                              style={{ color: tm.accentColor }}
                            >
                              TIER {tm.tier}
                            </span>
                            <span className="text-xs font-mono-num font-bold text-emerald-400">
                              +{formatNumber(tm.pointsPerSec)} TP/sec
                            </span>
                          </div>
                          <h3 className="mt-1 font-display font-bold text-base text-slate-100">
                            {tm.name}
                          </h3>
                          <p className="mt-1 text-xs text-slate-400 leading-relaxed">{tm.description}</p>
                        </div>

                        {owned ? (
                          <button
                            onClick={() => onStartTreadmill(tm.tier)}
                            className="w-full py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Activity className="w-3.5 h-3.5" />
                            Run on {tm.name}
                          </button>
                        ) : (
                          <button
                            disabled={!canBuy}
                            onClick={() => onSend({ type: 'buy_treadmill', tier: tm.tier })}
                            className={`w-full py-2.5 rounded-lg text-xs font-bold font-mono-num cursor-pointer ${
                              canBuy
                                ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                : 'bg-slate-800 text-slate-400 cursor-not-allowed'
                            }`}
                          >
                            {isNext
                              ? `Unlock · ${formatMoney(tm.unlockCost)}`
                              : `Requires Tier ${tm.tier - 1} (${formatMoney(tm.unlockCost)})`}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* 3. TRAIL SHOP — CLEARLY SEPARATED COSMETIC VS. SPEED-BOOST TRAILS */}
          {modal === 'trails' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-[#161f2e] rounded-lg border border-slate-800">
                  <button
                    onClick={() => setTrailTab('cosmetic')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold cursor-pointer ${
                      trailTab === 'cosmetic'
                        ? 'bg-fuchsia-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Cosmetic Trails (Visual Only)
                  </button>
                  <button
                    onClick={() => setTrailTab('speed_boost')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold cursor-pointer ${
                      trailTab === 'speed_boost'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    Speed-Boost Trails (+5% to +35% Speed)
                  </button>
                </div>

                {profile.equippedTrailId && (
                  <button
                    onClick={() => onSend({ type: 'equip_trail', trailId: null })}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 cursor-pointer"
                  >
                    Unequip Current Trail
                  </button>
                )}
              </div>

              <div className="p-3 rounded-xl bg-[#161f2e] border border-slate-700/75 text-xs text-slate-300">
                {trailTab === 'cosmetic' ? (
                  <span>
                    <strong className="text-fuchsia-300">Cosmetic Trails:</strong> Glowing 3D ribbon & particle trails that stream behind your character while running and fade out when still. Purely visual (1.00x speed).
                  </span>
                ) : (
                  <span>
                    <strong className="text-amber-300">Speed-Boost Trails:</strong> Elite performance trails that stack multiplicatively with Running Speed & Treadmill Training to escape high-level bosses!
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {TRAILS.filter((t) => t.category === trailTab).map((trail) => {
                  const owned = profile.ownedTrails.includes(trail.id);
                  const equipped = profile.equippedTrailId === trail.id;
                  const canAfford = profile.money >= trail.cost;
                  return (
                    <div
                      key={trail.id}
                      className="p-4 rounded-xl bg-[#161f2e] border flex flex-col justify-between gap-3"
                      style={{
                        borderColor: equipped ? trail.primaryColor : 'rgba(51,65,85,0.75)',
                      }}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-8 h-8 rounded-lg border border-white/30 flex items-center justify-center shrink-0"
                              style={{
                                background: trail.isRainbow
                                  ? 'linear-gradient(135deg, #f43f5e, #facc15, #22c55e, #38bdf8, #a855f7)'
                                  : `linear-gradient(135deg, ${trail.primaryColor}, ${trail.secondaryColor})`,
                              }}
                            >
                              <Wind className="w-4 h-4 text-slate-950" />
                            </span>
                            <div>
                              <h3 className="font-display font-bold text-base text-slate-100">
                                {trail.name}
                              </h3>
                              <div
                                className={`text-[11px] font-mono-num font-bold ${
                                  trail.category === 'speed_boost' ? 'text-amber-300' : 'text-fuchsia-300'
                                }`}
                              >
                                {trail.durationLabel}
                              </div>
                            </div>
                          </div>
                          {equipped && (
                            <span className="text-xs font-bold text-emerald-400">Equipped ✓</span>
                          )}
                        </div>
                        <p className="mt-2 text-xs text-slate-400 leading-relaxed">{trail.description}</p>
                      </div>

                      {owned ? (
                        <button
                          disabled={equipped}
                          onClick={() => onSend({ type: 'equip_trail', trailId: trail.id })}
                          className={`w-full py-2.5 rounded-lg text-xs font-bold cursor-pointer ${
                            equipped
                              ? 'bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 cursor-default'
                              : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                          }`}
                        >
                          {equipped ? 'Currently Active' : `Equip ${trail.name}`}
                        </button>
                      ) : (
                        <button
                          disabled={!canAfford}
                          onClick={() => onSend({ type: 'buy_trail', trailId: trail.id })}
                          className={`w-full py-2.5 rounded-lg text-xs font-bold font-mono-num cursor-pointer ${
                            canAfford
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                              : 'bg-slate-800 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          Buy Trail · {formatMoney(trail.cost)}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. PETS, HATCH INCUBATORS (RANDOMIZED UP TO 1 HOUR) & 350-PET DEX */}
          {modal === 'pets' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-[#161f2e] rounded-lg border border-slate-800">
                  <button
                    onClick={() => setPetTab('inventory')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      petTab === 'inventory' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    My Pets ({profile.pets.length})
                  </button>
                  <button
                    onClick={() => setPetTab('hatch')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      petTab === 'hatch' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Hatch Slots ({profile.hatchSlots.filter((s) => s.eggId).length}/{profile.hatchSlots.length})
                  </button>
                  <button
                    onClick={() => setPetTab('dex')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      petTab === 'dex' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    350 Eggs & 350 Pets Dex
                  </button>
                </div>

                {petTab === 'inventory' && (() => {
                  const slotUpgrade = UPGRADE_MAP.petSlots;
                  const slotLvl = profile.upgrades.petSlots;
                  const slotMaxed = slotLvl >= slotUpgrade.maxLevel;
                  const slotCost = slotUpgrade.getCost(slotLvl);
                  const canBuySlot = !slotMaxed && profile.money >= slotCost;
                  return (
                    <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-300 font-mono-num">
                      <span className={baseCount >= maxBase ? 'text-amber-300 font-bold' : ''}>
                        Base: {baseCount}/{maxBase}
                      </span>
                      {!slotMaxed && (
                        <button
                          disabled={!canBuySlot}
                          onClick={() => onSend({ type: 'buy_upgrade', upgrade: 'petSlots' })}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                            canBuySlot
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                          title="Start with 5 base pet slots. Buy extra slots to place more pets!"
                        >
                          +1 Pet Slot ({formatMoney(slotCost)})
                        </button>
                      )}
                      <span>·</span>
                      <span>Followers: {followCount}/{maxFollow}</span>
                      <span>·</span>
                      <select
                        value={petSort}
                        onChange={(e) => setPetSort(e.target.value as 'income' | 'rarity' | 'level')}
                        className="bg-[#161f2e] border border-slate-700 rounded-md px-2 py-1 text-xs text-slate-200"
                      >
                        <option value="income">Sort: Highest $/s</option>
                        <option value="rarity">Sort: Rarity</option>
                        <option value="level">Sort: Level</option>
                      </select>
                    </div>
                  );
                })()}
              </div>

              {/* HATCH SLOTS (FREEFORM PLANTING ANYWHERE IN BASE — NO SPOILER BEFORE HATCH!) */}
              {petTab === 'hatch' && (
                <div className="space-y-4">
                  <div className="p-3 rounded-xl bg-[#161f2e] border border-emerald-500/35 text-xs text-slate-300">
                    <strong className="text-emerald-300">Freeform Base Planting:</strong> Walk anywhere inside your personal Start Base while carrying an egg and press <strong className="text-white">E</strong> (or click any spot on your base floor) to plant your egg right there!
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {profile.hatchSlots.map((slot) => {
                      const egg = slot.eggId ? EGG_MAP[slot.eggId] : null;
                      const nowMs = Date.now();
                      const secLeft = slot.hatchAt ? Math.max(0, Math.ceil((slot.hatchAt - nowMs) / 1000)) : 0;
                      const totalSec = slot.totalDurationSec || (slot.hatchAt && slot.startedAt ? Math.max(1, (slot.hatchAt - slot.startedAt) / 1000) : 1);
                      const pct = egg
                        ? slot.ready || secLeft <= 0
                          ? 100
                          : Math.max(2, Math.min(99, Math.round(((totalSec - secLeft) / totalSec) * 100)))
                        : 0;
                      const isReady = Boolean(egg && (slot.ready || secLeft <= 0));
                      const rStyle = egg ? RARITY_STYLE[egg.rarity] : null;
                      const sizeCfg = slot.eggSize ? EGG_SIZE_CONFIG[slot.eggSize] : null;

                      return (
                        <div
                          key={slot.slotIndex}
                          className="p-4 rounded-xl bg-[#161f2e] border border-slate-700/75 flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex items-center justify-between text-xs text-slate-400">
                              <span>Planted Slot #{slot.slotIndex + 1}</span>
                              {egg && (
                                <span style={{ color: rStyle?.text }} className="font-bold">
                                  {egg.rarity}
                                </span>
                              )}
                            </div>
                            {egg ? (
                              <>
                                <div className="mt-2 font-display font-bold text-base text-slate-100">
                                  {egg.name}
                                </div>
                                <div className="mt-1 text-xs flex items-center gap-2 font-mono-num">
                                  <span style={{ color: sizeCfg?.color ?? '#e2e8f0' }} className="font-bold">
                                    {slot.eggSize || 'Normal'} Size ({sizeCfg?.incomeMult ?? 1}x)
                                  </span>
                                </div>
                                <div className="mt-1 text-[11px] text-slate-400">
                                  Expected Category:{' '}
                                  <span className="text-slate-200 font-semibold">
                                    Lv.{egg.levelId} {egg.rarity} Mystery Pet
                                  </span>
                                </div>

                                {/* Progress Bar */}
                                <div className="mt-3">
                                  <div className="flex justify-between text-[11px] font-mono-num mb-1">
                                    <span className={isReady ? 'text-emerald-400 font-bold' : 'text-amber-300'}>
                                      {isReady ? 'READY TO REVEAL!' : `Hatching: ${formatDuration(secLeft)}`}
                                    </span>
                                    <span className="text-slate-400">{pct}%</span>
                                  </div>
                                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                                    <div
                                      className="h-full rounded-full transition-all duration-300"
                                      style={{
                                        width: `${pct}%`,
                                        backgroundColor: isReady ? '#22c55e' : rStyle?.hex ?? '#f59e0b',
                                      }}
                                    />
                                  </div>
                                </div>
                              </>
                            ) : (
                              <div className="mt-4 text-xs text-slate-500 leading-relaxed">
                                Empty slot. Steal an egg from any sleeping boss and press E anywhere on your base floor to plant it!
                              </div>
                            )}
                          </div>
                          {egg && (
                            <button
                              disabled={!isReady}
                              onClick={() => onSend({ type: 'hatch_slot', slotIndex: slot.slotIndex })}
                              className={`mt-4 w-full py-2 rounded-lg text-xs font-bold cursor-pointer ${
                                isReady
                                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                                  : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                              }`}
                            >
                              {isReady ? 'Hatch & Reveal Pet!' : `Wait ${formatDuration(secLeft)}`}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* MY PET INVENTORY */}
              {petTab === 'inventory' && (
                <>
                  {sortedPets.length === 0 ? (
                    <div className="py-12 text-center text-sm text-slate-400 border border-dashed border-slate-700 rounded-xl">
                      No pets yet. Sneak up to the Giant Farm Chicken in Level 1, press E to steal one of its 7 eggs, outrun it back to your base, and hatch your first pet!
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {sortedPets.map((pet: OwnedPet) => {
                        const def = PET_MAP[pet.petId];
                        if (!def) return null;
                        const rStyle = RARITY_STYLE[def.rarity];
                        const sizeCfg = EGG_SIZE_CONFIG[pet.size || 'Normal'];
                        const inc = getPetIncome(pet);
                        const lvlCost = getPetLevelUpCost(pet);
                        const canLevel = profile.money >= lvlCost;
                        const pctOfBest = bestPetIncome > 0 ? Math.round((inc / bestPetIncome) * 100) : 100;

                        return (
                          <div
                            key={pet.uid}
                            className="p-4 rounded-xl bg-[#161f2e] border border-slate-700/75 flex flex-col justify-between gap-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <PetBadgeSvg
                                  primary={def.primaryColor}
                                  secondary={def.secondaryColor}
                                  accent={def.accentColor}
                                />
                                <div className="min-w-0">
                                  {renamingUid === pet.uid ? (
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        value={renameText}
                                        onChange={(e) => setRenameText(e.target.value)}
                                        maxLength={18}
                                        className="bg-slate-900 border border-amber-400 rounded px-2 py-0.5 text-xs text-white w-36"
                                        autoFocus
                                      />
                                      <button
                                        onClick={() => {
                                          onSend({
                                            type: 'pet_action',
                                            action: 'rename',
                                            petUid: pet.uid,
                                            nickname: renameText,
                                          });
                                          setRenamingUid(null);
                                        }}
                                        className="p-1 rounded bg-emerald-600 text-white cursor-pointer"
                                      >
                                        <Check className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-display font-bold text-sm text-slate-100 truncate">
                                        {pet.nickname}
                                      </span>
                                      <button
                                        onClick={() => {
                                          setRenamingUid(pet.uid);
                                          setRenameText(pet.nickname);
                                        }}
                                        className="text-slate-500 hover:text-slate-200 cursor-pointer"
                                        title="Rename pet"
                                      >
                                        <Pencil className="w-3 h-3" />
                                      </button>
                                    </div>
                                  )}
                                  <div className="text-xs mt-0.5 flex flex-wrap items-center gap-1.5">
                                    <span style={{ color: rStyle.text }} className="font-semibold">
                                      {def.rarity}
                                    </span>
                                    <span className="text-slate-500">·</span>
                                    <span style={{ color: sizeCfg.color }} className="font-semibold">
                                      {pet.size || 'Normal'}
                                    </span>
                                    <span className="text-slate-500">·</span>
                                    <span className="text-slate-300 font-mono-num">
                                      Lv.{pet.level} (Area {def.levelId})
                                    </span>
                                    {pet.mutation !== 'Normal' && (
                                      <>
                                        <span className="text-slate-500">·</span>
                                        <span
                                          style={{ color: MUTATION_STYLE[pet.mutation]?.color ?? '#fbbf24' }}
                                          className="font-semibold"
                                        >
                                          {pet.mutation}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                <div className="text-sm font-mono-num font-bold text-emerald-400">
                                  +{formatMoney(inc)}/s
                                </div>
                                <div className="text-[11px] font-mono-num text-slate-400">
                                  {pctOfBest}% of top
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                onClick={() => onSend({ type: 'pet_action', action: 'toggle_base', petUid: pet.uid })}
                                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                                  pet.placedInBase
                                    ? 'bg-emerald-600/30 border border-emerald-500/60 text-emerald-200'
                                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                                }`}
                              >
                                {pet.placedInBase ? 'In Base ✓' : 'Place in Base'}
                              </button>

                              {pet.placedInBase && (
                                <span className="px-2 py-1 rounded-md text-[11px] font-mono-num font-semibold bg-emerald-950/70 border border-emerald-500/40 text-emerald-300">
                                  Auto-Earning in Base
                                </span>
                              )}

                              <button
                                disabled={!canLevel}
                                onClick={() => onSend({ type: 'pet_action', action: 'level_up', petUid: pet.uid })}
                                className={`px-2.5 py-1.5 rounded-md text-xs font-mono-num font-semibold cursor-pointer ${
                                  canLevel
                                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                }`}
                              >
                                Lv+ ({formatMoney(lvlCost)})
                              </button>

                              <button
                                onClick={() => onSend({ type: 'pet_action', action: 'sell', petUid: pet.uid })}
                                className="ml-auto p-1.5 rounded-md bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-300 cursor-pointer"
                                title={`Sell for ${formatMoney(Math.round(def.sellValue * (1 + (pet.level - 1) * 0.4)))}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {/* 350-PET SILHOUETTE COLLECTION INDEX (UNDISCOVERED SHOWN ONLY AS SILHOUETTES!) */}
              {petTab === 'dex' && (() => {
                const discoveredIds = new Set<string>([
                  ...(profile.discoveredPetIds ?? []),
                  ...profile.pets.map((p) => p.petId),
                ]);
                const completionPct = Math.round((discoveredIds.size / PETS.length) * 1000) / 10;
                const levelsInTier = LEVELS.filter((l) => l.tierIndex === dexTier);
                return (
                  <div className="space-y-4">
                    <div className="p-3.5 rounded-xl bg-[#161f2e] border border-slate-700/75 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                        <span>
                          350-Pet Collection Index:{' '}
                          <span className="font-mono-num text-sky-300 font-bold">
                            {discoveredIds.size}/{PETS.length} Discovered ({completionPct}%)
                          </span>
                        </span>
                        <span className="text-slate-400">
                          Hatch eggs to reveal hidden silhouettes!
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400"
                          style={{ width: `${Math.max(1, completionPct)}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {Array.from({ length: 10 }, (_, idx) => {
                        const t = idx + 1;
                        return (
                          <button
                            key={t}
                            onClick={() => setDexTier(t)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-mono-num font-semibold cursor-pointer ${
                              dexTier === t
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-[#161f2e] hover:bg-[#1f2b3f] text-slate-300 border border-slate-800'
                            }`}
                          >
                            Lv.{idx * 5 + 1}–{idx * 5 + 5}
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-3">
                      {levelsInTier.map((lv) => {
                        const boss = getBossDef(lv.id);
                        const lvPets = PETS.filter((p) => p.levelId === lv.id);
                        const lvDiscovered = lvPets.filter((p) => discoveredIds.has(p.id)).length;
                        return (
                          <div key={lv.id} className="p-3.5 rounded-xl bg-[#161f2e] border border-slate-800">
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                              <span className="font-display font-bold text-sm text-slate-100">
                                Level {lv.id} · {lv.name}{' '}
                                <span className="text-xs font-normal text-amber-300">
                                  (Boss: {boss.name} · {boss.scale.toFixed(1)}x)
                                </span>
                              </span>
                              <span className="text-xs font-mono-num text-emerald-300 font-bold">
                                {lvDiscovered}/7 Discovered
                              </span>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                              {lvPets.map((p) => {
                                const discovered = discoveredIds.has(p.id);
                                const st = RARITY_STYLE[p.rarity];
                                return (
                                  <div
                                    key={p.id}
                                    className={`p-2 rounded-lg border text-[11px] flex flex-col gap-1 ${
                                      discovered
                                        ? 'bg-emerald-950/35 border-emerald-500/50 text-slate-100'
                                        : 'bg-slate-950/85 border-slate-800 text-slate-500'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      <span
                                        style={{ color: discovered ? st.text : '#64748b' }}
                                        className="font-bold text-[10px]"
                                      >
                                        {p.rarity}
                                      </span>
                                      {discovered ? (
                                        <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                                      ) : (
                                        <Lock className="w-2.5 h-2.5 text-slate-600 shrink-0" />
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      {discovered ? (
                                        <PetBadgeSvg
                                          primary={p.primaryColor}
                                          secondary={p.secondaryColor}
                                          accent={p.accentColor}
                                        />
                                      ) : (
                                        <svg viewBox="0 0 36 36" className="w-8 h-8 shrink-0 opacity-75" aria-hidden="true">
                                          <rect x="4" y="6" width="28" height="24" rx="8" fill="#090d16" stroke="#1e293b" strokeWidth="2" />
                                          <text x="18" y="22" textAnchor="middle" fill="#475569" fontSize="13" fontWeight="bold">?</text>
                                        </svg>
                                      )}
                                      <div className="min-w-0">
                                        <div
                                          className="font-semibold leading-tight truncate"
                                          title={discovered ? p.name : 'Undiscovered Pet'}
                                        >
                                          {discovered ? p.name : '???'}
                                        </div>
                                        <div
                                          className={`font-mono-num text-[10px] ${
                                            discovered ? 'text-emerald-300' : 'text-slate-600'
                                          }`}
                                        >
                                          {discovered ? `${formatMoney(p.baseIncome)}/s` : '???/s'}
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* 5. 50-LEVEL CONTINUOUS ARENA TRACK & 50 MASSIVE SLEEPING BOSSES */}
          {modal === 'track' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-[#161f2e] border border-emerald-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="text-slate-200 leading-relaxed">
                  <span className="font-bold text-emerald-300">All 50 Continuous Levels Open · 50 Increasingly Massive Bosses (2.1x → 39.5x):</span> Every level holds 1 sleeping boss, 7 eggs (Common → Divine), and 1 hidden Treasure Chest. Outrun the boss back to your base!
                </div>
                <div className="shrink-0 font-mono-num text-emerald-400 font-bold flex items-center gap-1.5">
                  {profile.completedLevel50 ? (
                    <>
                      <Trophy className="w-4 h-4 text-yellow-300" />
                      <span className="text-yellow-300">Level 50 Champion!</span>
                    </>
                  ) : (
                    <>
                      <Flag className="w-4 h-4" />
                      <span>All 50 Open</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {Array.from({ length: 10 }, (_, idx) => {
                  const tNum = idx + 1;
                  const startLv = idx * 5 + 1;
                  const endLv = startLv + 4;
                  const active = tierFilter === tNum;
                  return (
                    <button
                      key={tNum}
                      onClick={() => setTierFilter(tNum)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors font-mono-num ${
                        active
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-[#161f2e] hover:bg-[#1f2b3f] text-slate-300 border border-slate-800'
                      }`}
                    >
                      Lv.{startLv}–{endLv}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-3">
                {LEVELS.filter((lv) => lv.tierIndex === tierFilter).map((lv) => {
                  const boss = getBossDef(lv.id);
                  const isHere = lv.id === currentLevel;
                  const chestFound = profile.openedChests.includes(`chest_l${lv.id}`);

                  return (
                    <div
                      key={lv.id}
                      className={`p-4 rounded-xl bg-[#161f2e] border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                        isHere ? 'border-emerald-400/75' : 'border-slate-700/75'
                      }`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div
                          className="w-12 h-12 rounded-xl shrink-0 flex items-center justify-center font-display font-extrabold text-sm text-white border border-white/25"
                          style={{
                            background: `linear-gradient(135deg, ${lv.floorPrimary}, ${lv.wallTint})`,
                          }}
                        >
                          L{lv.id}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display font-bold text-base text-slate-100">
                              Level {lv.id} · {lv.name}
                            </h3>
                            <span className="text-[11px] font-semibold text-slate-400">
                              ({lv.tierName})
                            </span>
                            {isHere && (
                              <span className="text-[11px] font-bold text-emerald-400">
                                · You Are Here
                              </span>
                            )}
                          </div>
                          <div className="text-xs mt-0.5 text-slate-300">
                            Sleeping Boss:{' '}
                            <span className="font-bold text-rose-300">{boss.name}</span>
                            {' · '}
                            <span className="font-mono-num text-fuchsia-300 font-bold">
                              Size {boss.scale.toFixed(1)}x
                            </span>
                            {' · '}
                            <span className="font-mono-num text-amber-300">
                              Chase {boss.chaseSpeed} m/s
                            </span>
                            {' · '}
                            <span className="text-slate-400">{boss.specialNote}</span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap gap-1.5">
                            {RARITY_ORDER.map((r) => (
                              <span key={r} style={{ color: RARITY_STYLE[r].text }} className="font-semibold">
                                {r}
                              </span>
                            ))}
                            <span className="text-slate-500">·</span>
                            <span className={chestFound ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
                              {chestFound ? 'Secret Chest Found ✓' : 'Hidden Chest Inside'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-950/70 border border-emerald-500/50 text-xs font-bold text-emerald-300">
                          <Check className="w-3.5 h-3.5" />
                          OPEN
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 6. QUESTS */}
          {modal === 'quests' && (
            <div className="space-y-3">
              {QUESTS.map((q) => {
                const current = profile.quests[q.metric];
                const claimed = profile.quests.claimedIds.includes(q.id);
                const done = current >= q.target;
                const pct = Math.min(100, Math.round((current / q.target) * 100));
                return (
                  <div
                    key={q.id}
                    className="p-4 rounded-xl bg-[#161f2e] border border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display font-bold text-sm text-slate-100">{q.title}</h3>
                        <span className="text-xs font-mono-num text-slate-400">
                          {Math.min(current, q.target)} / {q.target}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">{q.description}</p>
                      <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div className="h-full rounded-full bg-amber-400" style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    <button
                      disabled={!done || claimed}
                      onClick={() => onSend({ type: 'claim_quest', questId: q.id })}
                      className={`px-4 py-2 rounded-lg text-xs font-bold font-mono-num shrink-0 cursor-pointer ${
                        claimed
                          ? 'bg-slate-800 text-emerald-400 cursor-default'
                          : done
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {claimed ? 'Claimed ✓' : `Claim +${formatMoney(q.reward)}`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* 7. REBIRTH SHRINE */}
          {modal === 'rebirth' && (() => {
            const req = getRebirthRequirement(profile.rebirths);
            const canRebirth = profile.money >= req.money && profile.unlockedLevel >= req.level;
            return (
              <div className="max-w-xl mx-auto space-y-5 text-center py-4">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-teal-950 border border-teal-500/60 flex items-center justify-center">
                  <RotateCcw className="w-8 h-8 text-teal-300" />
                </div>
                <div>
                  <h3 className="font-display font-extrabold text-2xl text-slate-100">
                    Rebirth Level {profile.rebirths} → {profile.rebirths + 1}
                  </h3>
                  <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                    Ascend to gain a permanent{' '}
                    <span className="text-teal-300 font-bold">+50% Income Multiplier</span> and higher Golden/Diamond/Rainbow/Void pet mutation luck. You keep your strongest pet as an Heirloom, all owned Trails, Treadmill tiers, and character cosmetics!
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 text-left">
                  <div className="p-4 rounded-xl bg-[#161f2e] border border-slate-700/70">
                    <div className="text-xs text-slate-400">Required Cash</div>
                    <div
                      className={`mt-1 text-lg font-mono-num font-bold ${
                        profile.money >= req.money ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {formatMoney(req.money)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#161f2e] border border-slate-700/70">
                    <div className="text-xs text-slate-400">Required Level Gate</div>
                    <div
                      className={`mt-1 text-lg font-mono-num font-bold ${
                        profile.unlockedLevel >= req.level ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      Level {req.level} ({profile.unlockedLevel}/{req.level})
                    </div>
                  </div>
                </div>

                <button
                  disabled={!canRebirth}
                  onClick={() => {
                    onSend({ type: 'rebirth' });
                    onClose();
                  }}
                  className={`w-full py-3 rounded-xl font-display font-bold text-base cursor-pointer ${
                    canRebirth
                      ? 'bg-teal-400 hover:bg-teal-300 text-slate-950'
                      : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {canRebirth
                    ? `Perform Rebirth #${profile.rebirths + 1} (+${(profile.rebirths + 1) * 50}% Permanent Bonus)`
                    : 'Reach Cash & Level Milestones to Rebirth'}
                </button>
              </div>
            );
          })()}

          {/* 8. CHARACTER WARDROBE */}
          {modal === 'wardrobe' && (
            <div className="space-y-6">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-2">Display Name</label>
                <div className="flex gap-2 max-w-md">
                  <input
                    value={wardrobeName}
                    onChange={(e) => setWardrobeName(e.target.value)}
                    maxLength={18}
                    className="flex-1 bg-[#161f2e] border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                  <button
                    onClick={() => onSend({ type: 'update_customization', customization: {}, name: wardrobeName })}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    Save Name
                  </button>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-400 mb-2">Outfits</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {OUTFITS.map((o) => {
                    const active = profile.customization.outfitId === o.id;
                    return (
                      <button
                        key={o.id}
                        onClick={() => onSend({ type: 'update_customization', customization: { outfitId: o.id } })}
                        className={`p-3 rounded-xl border text-left cursor-pointer ${
                          active
                            ? 'bg-amber-500/20 border-amber-400 text-white'
                            : 'bg-[#161f2e] border-slate-700/70 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 mb-2">
                          <span className="w-4 h-4 rounded-full" style={{ backgroundColor: o.shirt }} />
                          <span className="w-4 h-4 rounded-full" style={{ backgroundColor: o.pants }} />
                          <span className="w-4 h-4 rounded-full" style={{ backgroundColor: o.accent }} />
                        </div>
                        <div className="text-xs font-bold">{o.name}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">Hats & Headgear</div>
                  <div className="grid grid-cols-2 gap-2">
                    {HATS.map((h) => {
                      const active = profile.customization.hatId === h.id;
                      return (
                        <button
                          key={h.id}
                          onClick={() => onSend({ type: 'update_customization', customization: { hatId: h.id } })}
                          className={`px-3 py-2 rounded-lg border text-xs font-semibold text-left cursor-pointer ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-[#161f2e] border-slate-700/70 text-slate-300'
                          }`}
                        >
                          {h.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">Back Accessories</div>
                  <div className="grid grid-cols-2 gap-2">
                    {ACCESSORIES.map((a) => {
                      const active = profile.customization.accessoryId === a.id;
                      return (
                        <button
                          key={a.id}
                          onClick={() => onSend({ type: 'update_customization', customization: { accessoryId: a.id } })}
                          className={`px-3 py-2 rounded-lg border text-xs font-semibold text-left cursor-pointer ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-[#161f2e] border-slate-700/70 text-slate-300'
                          }`}
                        >
                          {a.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">Shoes &amp; Footwear</div>
                  <div className="grid grid-cols-2 gap-2">
                    {SHOES.map((s) => {
                      const active = profile.customization.shoesId === s.id;
                      return (
                        <button
                          key={s.id}
                          onClick={() => onSend({ type: 'update_customization', customization: { shoesId: s.id } })}
                          className={`px-3 py-2 rounded-lg border text-xs font-semibold text-left flex items-center gap-2 cursor-pointer ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-[#161f2e] border-slate-700/70 text-slate-300'
                          }`}
                        >
                          <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/25" style={{ backgroundColor: s.color }} />
                          <span className="truncate">{s.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">Gloves &amp; Gauntlets</div>
                  <div className="grid grid-cols-2 gap-2">
                    {GLOVES.map((g) => {
                      const active = profile.customization.glovesId === g.id;
                      return (
                        <button
                          key={g.id}
                          onClick={() => onSend({ type: 'update_customization', customization: { glovesId: g.id } })}
                          className={`px-3 py-2 rounded-lg border text-xs font-semibold text-left flex items-center gap-2 cursor-pointer ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-[#161f2e] border-slate-700/70 text-slate-300'
                          }`}
                        >
                          {g.color && (
                            <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/25" style={{ backgroundColor: g.color }} />
                          )}
                          <span className="truncate">{g.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">Character Aura Ring</div>
                  <div className="grid grid-cols-2 gap-2">
                    {AURAS.map((a) => {
                      const active = profile.customization.auraId === a.id;
                      return (
                        <button
                          key={a.id}
                          onClick={() => onSend({ type: 'update_customization', customization: { auraId: a.id } })}
                          className={`px-3 py-2 rounded-lg border text-xs font-semibold text-left flex items-center gap-2 cursor-pointer ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-[#161f2e] border-slate-700/70 text-slate-300'
                          }`}
                        >
                          {a.color && (
                            <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/25" style={{ backgroundColor: a.color }} />
                          )}
                          <span className="truncate">{a.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">Running Footstep Effect</div>
                  <div className="grid grid-cols-2 gap-2">
                    {RUN_EFFECTS.map((ef) => {
                      const active = profile.customization.runEffectId === ef.id;
                      return (
                        <button
                          key={ef.id}
                          onClick={() => onSend({ type: 'update_customization', customization: { runEffectId: ef.id } })}
                          className={`px-3 py-2 rounded-lg border text-xs font-semibold text-left flex items-center gap-2 cursor-pointer ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-[#161f2e] border-slate-700/70 text-slate-300'
                          }`}
                        >
                          <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/25" style={{ backgroundColor: ef.color }} />
                          <span className="truncate">{ef.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-400 mb-2">Follower Pet Formation</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {PET_FORMATIONS.map((f) => {
                    const active = profile.customization.petFormation === f.id;
                    return (
                      <button
                        key={f.id}
                        onClick={() => onSend({ type: 'update_customization', customization: { petFormation: f.id } })}
                        className={`p-3 rounded-xl border text-left cursor-pointer ${
                          active
                            ? 'bg-sky-500/20 border-sky-400 text-white'
                            : 'bg-[#161f2e] border-slate-700/70 text-slate-300'
                        }`}
                      >
                        <div className="text-xs font-bold">{f.name}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{f.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-400 mb-2">Skin Tone</div>
                <div className="flex items-center gap-2.5">
                  {SKIN_TONES.map((tone) => (
                    <button
                      key={tone}
                      onClick={() => onSend({ type: 'update_customization', customization: { skinTone: tone } })}
                      className={`w-9 h-9 rounded-full border-2 cursor-pointer ${
                        profile.customization.skinTone === tone ? 'border-amber-400 scale-110' : 'border-slate-600'
                      }`}
                      style={{ backgroundColor: tone }}
                      aria-label={`Select skin tone ${tone}`}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 9. ABOUT & DEVELOPER CREDITS */}
          {modal === 'credits' && (
            <div className="space-y-5">
              <div className="p-6 rounded-2xl bg-gradient-to-br from-[#161f32] via-[#12192b] to-[#1d1530] border border-amber-400/50 text-center space-y-2">
                <div className="font-display font-extrabold text-2xl md:text-3xl tracking-wide text-amber-200">
                  EGG DASH: PET TYCOON
                </div>
                <div className="font-mono-num text-sm md:text-base font-extrabold tracking-[0.18em] text-amber-400 uppercase">
                  DEVELOPED BY ANIKET MUKHERJEE
                </div>
                <p className="text-xs text-slate-300 max-w-xl mx-auto pt-1 leading-relaxed">
                  A full-scale 3D multiplayer adventure featuring a walkable sunlit Main Lobby hub,
                  25+ auto-scaling public game servers, server-validated private lobbies, 50 continuous
                  biome levels, 50 sleeping bosses, 350+ unique pets, and the Level 50 Final Boss
                  <strong className="text-purple-300"> ANIMUS WITCH HUNTER</strong>.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-[#161f2e] border border-slate-700/75 space-y-2">
                  <div className="font-display font-bold text-sm text-amber-300">Core Credits</div>
                  <div className="flex justify-between text-slate-300">
                    <span>Creator &amp; Lead Developer</span>
                    <strong className="text-white">Aniket Mukherjee</strong>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>Multiplayer &amp; Server Architecture</span>
                    <strong className="text-white">Aniket Mukherjee</strong>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>3D World, Boss AI &amp; Economy</span>
                    <strong className="text-white">Aniket Mukherjee</strong>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#161f2e] border border-slate-700/75 space-y-1.5 text-slate-300">
                  <div className="font-display font-bold text-sm text-sky-300">Quick Controls</div>
                  <div><strong className="text-white">WASD / Arrows:</strong> Move · <strong className="text-white">Shift:</strong> Sprint · <strong className="text-white">Space:</strong> Jump</div>
                  <div><strong className="text-white">E:</strong> Steal Egg / Plant Egg / Interact with Landmarks</div>
                  <div><strong className="text-white">Left-Click / F (in Final Sanctum):</strong> Strike Animus Witch Hunter</div>
                  <div><strong className="text-white">K:</strong> Lobby Leaderboard · <strong className="text-white">U / P / T / M:</strong> Upgrades, Pets, Treadmills, 50 Bosses</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
