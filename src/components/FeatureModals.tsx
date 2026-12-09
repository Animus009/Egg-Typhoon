import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Flame,
  Gift,
  Hammer,
  Sparkles,
  Target,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  DAILY_REWARDS,
  EGG_MAP,
  MISSIONS,
  MUTATION_MULTIPLIER,
  MUTATION_STYLE,
  PET_MAP,
  SPECIAL_EVENTS,
  getCraftCost,
  getNextCraftMutation,
  getPetIncome,
} from '../shared/catalog.ts';
import {
  EGG_SIZE_CONFIG,
  RARITY_STYLE,
  formatDuration,
  formatMoney,
  formatNumber,
} from '../shared/format.ts';
import type {
  ActiveSpecialEvent,
  ClientMessage,
  LobbySnapshot,
  OwnedPet,
  PetMutation,
  PlayerProfile,
  TradeSession,
} from '../shared/types.ts';
import type { ActiveModal } from './GameHud.tsx';

interface Props {
  modal: ActiveModal;
  profile: PlayerProfile;
  snapshot: LobbySnapshot | null;
  activeEvent: ActiveSpecialEvent | null;
  onClose: () => void;
  onSend: (msg: ClientMessage) => void;
}

const FEATURE_MODAL_IDS = new Set([
  'rewards',
  'missions',
  'achievements',
  'craft',
  'trade',
  'events',
]);

export const FeatureModals: React.FC<Props> = ({
  modal,
  profile,
  snapshot,
  activeEvent,
  onClose,
  onSend,
}) => {
  const [now, setNow] = useState(() => Date.now());
  const [missionTab, setMissionTab] = useState<'daily' | 'weekly'>('daily');

  useEffect(() => {
    if (!modal || !FEATURE_MODAL_IDS.has(modal)) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [modal]);

  // Group eligible 3-of-a-kind pets for the Crafting & Merging Forge
  const craftGroups = useMemo(() => {
    const map = new Map<string, { petId: string; mutation: PetMutation; pets: OwnedPet[] }>();
    for (const pet of profile.pets) {
      const nextMut = getNextCraftMutation(pet.mutation);
      if (!nextMut) continue;
      const key = `${pet.petId}::${pet.mutation}`;
      const existing = map.get(key);
      if (existing) {
        existing.pets.push(pet);
      } else {
        map.set(key, { petId: pet.petId, mutation: pet.mutation, pets: [pet] });
      }
    }
    return [...map.values()]
      .filter((g) => g.pets.length >= 3)
      .sort((a, b) => {
        const da = PET_MAP[a.petId];
        const db = PET_MAP[b.petId];
        return (db?.baseIncome ?? 0) - (da?.baseIncome ?? 0);
      });
  }, [profile.pets]);

  if (!modal || !FEATURE_MODAL_IDS.has(modal)) return null;

  const todayKey = new Date(now).toISOString().slice(0, 10);
  const dailyClaimedToday = profile.dailyRewards.lastClaimDate === todayKey;
  const nextDailyDay = ((profile.dailyRewards.streak || 0) % 7) + 1;

  // Active trades involving this player
  const myTrades: TradeSession[] = (snapshot?.trades ?? []).filter(
    (t) =>
      (t.fromPlayerId === profile.playerId || t.toPlayerId === profile.playerId) &&
      t.status !== 'completed' &&
      t.status !== 'cancelled'
  );
  const activeTrade = myTrades.find((t) => t.status === 'active' || t.status === 'countdown') ?? null;
  const pendingIncoming = myTrades.filter(
    (t) => t.status === 'pending' && t.toPlayerId === profile.playerId
  );
  const pendingOutgoing = myTrades.filter(
    (t) => t.status === 'pending' && t.fromPlayerId === profile.playerId
  );
  const otherPlayers = (snapshot?.players ?? []).filter(
    (p) => p.playerId !== profile.playerId && !p.isInvisibleAdmin
  );

  const toggleTradePet = (trade: TradeSession, uid: string) => {
    const myOffer = trade.offers[profile.playerId] ?? {
      playerId: profile.playerId,
      petUids: [],
      hatchSlotIndices: [],
      accepted: false,
    };
    const exists = myOffer.petUids.includes(uid);
    const nextUids = exists
      ? myOffer.petUids.filter((id) => id !== uid)
      : myOffer.petUids.length < 6
      ? [...myOffer.petUids, uid]
      : myOffer.petUids;
    onSend({
      type: 'trade_update_offer',
      tradeId: trade.id,
      petUids: nextUids,
      hatchSlotIndices: myOffer.hatchSlotIndices,
    });
  };

  const toggleTradeSlot = (trade: TradeSession, slotIndex: number) => {
    const myOffer = trade.offers[profile.playerId] ?? {
      playerId: profile.playerId,
      petUids: [],
      hatchSlotIndices: [],
      accepted: false,
    };
    const exists = myOffer.hatchSlotIndices.includes(slotIndex);
    const nextSlots = exists
      ? myOffer.hatchSlotIndices.filter((s) => s !== slotIndex)
      : myOffer.hatchSlotIndices.length < 4
      ? [...myOffer.hatchSlotIndices, slotIndex]
      : myOffer.hatchSlotIndices;
    onSend({
      type: 'trade_update_offer',
      tradeId: trade.id,
      petUids: myOffer.petUids,
      hatchSlotIndices: nextSlots,
    });
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/65"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0f1621] border border-slate-700/80 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-800">
          <div>
            <h2 className="font-display font-bold text-xl text-slate-100 flex items-center gap-2">
              {modal === 'rewards' && (
                <>
                  <Gift className="w-5 h-5 text-amber-400" />
                  7-Day Daily Rewards Streak
                </>
              )}
              {modal === 'missions' && (
                <>
                  <Target className="w-5 h-5 text-sky-400" />
                  Daily &amp; Weekly Missions
                </>
              )}
              {modal === 'achievements' && (
                <>
                  <Trophy className="w-5 h-5 text-yellow-400" />
                  Arena Achievements ({profile.claimedAchievements.length}/{ACHIEVEMENTS.length})
                </>
              )}
              {modal === 'craft' && (
                <>
                  <Hammer className="w-5 h-5 text-orange-400" />
                  Pet Merging &amp; Mutation Crafting Forge
                </>
              )}
              {modal === 'trade' && (
                <>
                  <ArrowLeftRight className="w-5 h-5 text-cyan-400" />
                  Secure Player Trading Post
                </>
              )}
              {modal === 'events' && (
                <>
                  <Flame className="w-5 h-5 text-fuchsia-400" />
                  Rotating World Events &amp; 50 Secret Chests
                </>
              )}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 font-mono-num">
              Balance: <span className="text-amber-300 font-semibold">{formatMoney(profile.money)}</span>
              {' · '}
              TP: <span className="text-cyan-300 font-semibold">{formatNumber(profile.trainingPoints)}</span>
              {' · '}
              Chests Found:{' '}
              <span className="text-emerald-300 font-semibold">{profile.openedChests.length}/50</span>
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto game-scroll p-6">
          {/* 1. DAILY REWARDS */}
          {modal === 'rewards' && (
            <div className="space-y-5">
              <div className="p-4 rounded-xl bg-[#161f2e] border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-mono-num uppercase tracking-wider text-amber-300 font-bold">
                    Current Streak: {profile.dailyRewards.streak} Day{profile.dailyRewards.streak === 1 ? '' : 's'} · Total Claims: {profile.dailyRewards.totalClaims}
                  </div>
                  <p className="text-xs text-slate-300 mt-1">
                    Return every day to claim escalating cash, Training Points, and exclusive Fire, Golden, and Rainbow bonus pets!
                  </p>
                </div>
                <button
                  disabled={dailyClaimedToday}
                  onClick={() => onSend({ type: 'claim_daily_reward' })}
                  className={`px-5 py-2.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${
                    dailyClaimedToday
                      ? 'bg-slate-800 text-emerald-400 cursor-default'
                      : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  }`}
                >
                  {dailyClaimedToday ? 'Claimed Today ✓' : `Claim Day ${nextDailyDay} Reward`}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {DAILY_REWARDS.map((tier) => {
                  const completedInCycle =
                    (profile.dailyRewards.streak % 7 === 0 && dailyClaimedToday
                      ? 7
                      : profile.dailyRewards.streak % 7) >= tier.day;
                  const isToday = !dailyClaimedToday && tier.day === nextDailyDay;
                  return (
                    <div
                      key={tier.day}
                      className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                        isToday
                          ? 'bg-amber-950/35 border-amber-400'
                          : completedInCycle
                          ? 'bg-emerald-950/25 border-emerald-500/45'
                          : 'bg-[#161f2e] border-slate-700/70'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-mono-num font-bold text-amber-300">
                            DAY {tier.day}
                          </span>
                          {completedInCycle && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                          {isToday && <Sparkles className="w-4 h-4 text-amber-300" />}
                        </div>
                        <div className="mt-1 font-display font-bold text-sm text-slate-100">
                          {tier.title.replace(/^Day \d+ · /, '')}
                        </div>
                        <div className="mt-2 space-y-1 text-xs font-mono-num">
                          <div className="text-emerald-300 font-semibold">+{formatMoney(tier.coins)}</div>
                          <div className="text-cyan-300">+{formatNumber(tier.trainingPoints)} TP</div>
                          {tier.bonusPetId && (
                            <div className="text-fuchsia-300 font-bold">
                              +{tier.bonusMutation} {PET_MAP[tier.bonusPetId]?.name ?? 'Bonus Pet'}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-400">{tier.description}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. DAILY & WEEKLY MISSIONS */}
          {modal === 'missions' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-1 p-1 bg-[#161f2e] rounded-lg border border-slate-800">
                  <button
                    onClick={() => setMissionTab('daily')}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      missionTab === 'daily'
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Daily Missions ({profile.missions.dailyKey})
                  </button>
                  <button
                    onClick={() => setMissionTab('weekly')}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      missionTab === 'weekly'
                        ? 'bg-violet-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Weekly Missions ({profile.missions.weeklyKey})
                  </button>
                </div>
                <span className="text-xs text-slate-400">
                  Resets automatically on new UTC day / ISO week
                </span>
              </div>

              <div className="space-y-3">
                {MISSIONS.filter((m) => m.scope === missionTab).map((m) => {
                  const current = Number(profile.missions[m.metric] ?? 0);
                  const claimed = profile.missions.claimedMissionIds.includes(m.id);
                  const done = current >= m.target;
                  const pct = Math.min(100, Math.round((current / m.target) * 100));
                  return (
                    <div
                      key={m.id}
                      className="p-4 rounded-xl bg-[#161f2e] border border-slate-700/75 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display font-bold text-sm text-slate-100">{m.title}</h3>
                          <span className="text-xs font-mono-num text-slate-300">
                            {formatNumber(Math.min(current, m.target))} / {formatNumber(m.target)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">{m.description}</p>
                        <div className="mt-2 h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: done ? '#22c55e' : missionTab === 'daily' ? '#38bdf8' : '#a855f7',
                            }}
                          />
                        </div>
                      </div>
                      <button
                        disabled={!done || claimed}
                        onClick={() => onSend({ type: 'claim_mission', missionId: m.id })}
                        className={`px-4 py-2 rounded-lg text-xs font-bold font-mono-num shrink-0 cursor-pointer ${
                          claimed
                            ? 'bg-slate-800 text-emerald-400 cursor-default'
                            : done
                            ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {claimed
                          ? 'Claimed ✓'
                          : `+${formatMoney(m.rewardCoins)} & ${formatNumber(m.rewardTp)} TP`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. ACHIEVEMENTS */}
          {modal === 'achievements' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {ACHIEVEMENTS.map((ach) => {
                const status = ach.check(profile);
                const claimed = profile.claimedAchievements.includes(ach.id);
                const pct = Math.min(100, Math.round((status.current / status.target) * 100));
                return (
                  <div
                    key={ach.id}
                    className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                      claimed
                        ? 'bg-emerald-950/20 border-emerald-500/45'
                        : status.done
                        ? 'bg-amber-950/25 border-amber-400/70'
                        : 'bg-[#161f2e] border-slate-700/70'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display font-bold text-sm text-slate-100 flex items-center gap-1.5">
                          <Award className="w-4 h-4 text-amber-400 shrink-0" />
                          {ach.title}
                        </h3>
                        <span className="text-xs font-mono-num text-slate-300">
                          {Math.min(status.current, status.target)}/{status.target}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">{ach.description}</p>
                      <div className="mt-2.5 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-amber-400"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <button
                      disabled={!status.done || claimed}
                      onClick={() => onSend({ type: 'claim_achievement', achievementId: ach.id })}
                      className={`w-full py-2 rounded-lg text-xs font-bold font-mono-num cursor-pointer ${
                        claimed
                          ? 'bg-slate-800 text-emerald-400 cursor-default'
                          : status.done
                          ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {claimed
                        ? 'Unlocked & Claimed ✓'
                        : `Claim +${formatMoney(ach.rewardCoins)} & ${formatNumber(ach.rewardTp)} TP`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* 4. PET CRAFTING & MERGING FORGE */}
          {modal === 'craft' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#161f2e] border border-orange-500/40 text-xs text-slate-300 leading-relaxed">
                <strong className="text-orange-300">Mutation Forge Recipe:</strong> Combine{' '}
                <strong className="text-white">3 duplicate pets</strong> of the exact same species &amp; mutation tier to forge{' '}
                <strong className="text-amber-300">1 stronger mutated pet</strong>! Progression chain:{' '}
                <span className="font-mono-num text-slate-200">
                  Normal → Giant (1.65x) → Fire (2x) → Electric (2.5x) → Shadow (3.1x) → Golden (3.8x) → Diamond (5.5x) → Rainbow (9x) → Cosmic (13.5x) → Void (20x)
                </span>
              </div>

              {craftGroups.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-400 border border-dashed border-slate-700 rounded-xl">
                  No eligible 3-of-a-kind pet sets yet. Hatch 3 matching pets of the same species and mutation to unlock merging!
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {craftGroups.map((group) => {
                    const def = PET_MAP[group.petId];
                    const nextMut = getNextCraftMutation(group.mutation);
                    if (!def || !nextMut) return null;
                    const cost = getCraftCost(def, nextMut);
                    const canAfford = profile.money >= cost;
                    // Sort ascending by level so we keep the strongest extra copies if player has >3, and preserve highest size/level among the 3 used
                    const picked = [...group.pets]
                      .sort((a, b) => b.level - a.level)
                      .slice(0, 3);
                    const curStyle = MUTATION_STYLE[group.mutation];
                    const nextStyle = MUTATION_STYLE[nextMut];
                    const previewPet: OwnedPet = {
                      ...picked[0],
                      mutation: nextMut,
                      level: Math.max(...picked.map((p) => p.level)) + 1,
                    };
                    const previewIncome = getPetIncome(previewPet);

                    return (
                      <div
                        key={`${group.petId}_${group.mutation}`}
                        className="p-4 rounded-xl bg-[#161f2e] border border-slate-700/80 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-display font-bold text-base text-slate-100">
                              {def.name}
                            </h3>
                            <span
                              className="text-xs font-bold"
                              style={{ color: RARITY_STYLE[def.rarity].text }}
                            >
                              {def.rarity} · Lv.{def.levelId}
                            </span>
                          </div>
                          <div className="mt-2 flex items-center gap-2 text-xs font-mono-num">
                            <span style={{ color: curStyle.color }} className="font-bold">
                              3× {group.mutation} ({MUTATION_MULTIPLIER[group.mutation]}x)
                            </span>
                            <span className="text-slate-500">→</span>
                            <span style={{ color: nextStyle.color }} className="font-bold">
                              1× {nextMut} ({MUTATION_MULTIPLIER[nextMut]}x)
                            </span>
                          </div>
                          <div className="mt-2 text-xs font-mono-num text-emerald-400">
                            Result Estimate: +{formatMoney(previewIncome)}/s (Lv.{previewPet.level} · You own {group.pets.length} copies)
                          </div>
                        </div>

                        <button
                          disabled={!canAfford}
                          onClick={() =>
                            onSend({
                              type: 'craft_pets',
                              petUids: picked.map((p) => p.uid),
                            })
                          }
                          className={`w-full py-2.5 rounded-lg text-xs font-bold font-mono-num cursor-pointer ${
                            canAfford
                              ? 'bg-orange-500 hover:bg-orange-400 text-slate-950'
                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          Forge {nextMut} {def.name} · {formatMoney(cost)}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 5. TWO-SIDED ATOMIC PLAYER TRADING */}
          {modal === 'trade' && (
            <div className="space-y-5">
              {/* Incoming Trade Requests */}
              {pendingIncoming.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Incoming Trade Requests
                  </div>
                  {pendingIncoming.map((t) => (
                    <div
                      key={t.id}
                      className="p-3.5 rounded-xl bg-amber-950/35 border border-amber-400/60 flex items-center justify-between gap-3"
                    >
                      <span className="text-sm text-slate-100">
                        <strong>{t.fromName}</strong> wants to trade pets &amp; eggs with you.
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => onSend({ type: 'trade_respond', tradeId: t.id, accept: true })}
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
                        >
                          Accept
                        </button>
                        <button
                          onClick={() => onSend({ type: 'trade_respond', tradeId: t.id, accept: false })}
                          className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-900 text-slate-200 text-xs font-semibold cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Active Trade Window */}
              {activeTrade ? (
                (() => {
                  const partnerId =
                    activeTrade.fromPlayerId === profile.playerId
                      ? activeTrade.toPlayerId
                      : activeTrade.fromPlayerId;
                  const partnerName =
                    activeTrade.fromPlayerId === profile.playerId
                      ? activeTrade.toName
                      : activeTrade.fromName;
                  const myOffer = activeTrade.offers[profile.playerId] ?? {
                    playerId: profile.playerId,
                    petUids: [],
                    hatchSlotIndices: [],
                    accepted: false,
                  };
                  const theirOffer = activeTrade.offers[partnerId] ?? {
                    playerId: partnerId,
                    petUids: [],
                    hatchSlotIndices: [],
                    accepted: false,
                  };
                  const partnerState = snapshot?.players.find((p) => p.playerId === partnerId);
                  const countdownSec =
                    activeTrade.status === 'countdown' && activeTrade.countdownEndsAt
                      ? Math.max(0, Math.ceil((activeTrade.countdownEndsAt - now) / 1000))
                      : null;

                  return (
                    <div className="space-y-4">
                      <div className="p-3.5 rounded-xl bg-cyan-950/35 border border-cyan-500/50 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-display font-bold text-white">
                            Trading with {partnerName}
                          </div>
                          <div className="text-xs text-slate-300">
                            {countdownSec !== null
                              ? `Both players accepted! Executing atomic swap in ${countdownSec}s...`
                              : 'Select pets or incubating eggs to offer. Changing offers resets Ready status for safety.'}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() =>
                              onSend({
                                type: 'trade_toggle_accept',
                                tradeId: activeTrade.id,
                                accepted: !myOffer.accepted,
                              })
                            }
                            className={`px-4 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                              myOffer.accepted
                                ? 'bg-emerald-500 text-slate-950'
                                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                            }`}
                          >
                            {myOffer.accepted ? 'Ready ✓ (Click to Unready)' : 'Lock In & Accept Trade'}
                          </button>
                          <button
                            onClick={() => onSend({ type: 'trade_cancel', tradeId: activeTrade.id })}
                            className="px-3 py-2 rounded-lg bg-rose-950/90 hover:bg-rose-900 border border-rose-500/50 text-rose-200 text-xs font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Your Offer */}
                        <div className="p-4 rounded-xl bg-[#161f2e] border border-slate-700/80 space-y-3">
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span className="text-amber-300">Your Offer ({myOffer.petUids.length} pets, {myOffer.hatchSlotIndices.length} eggs)</span>
                            <span className={myOffer.accepted ? 'text-emerald-400' : 'text-slate-400'}>
                              {myOffer.accepted ? 'READY ✓' : 'Editing'}
                            </span>
                          </div>

                          <div className="space-y-1.5 max-h-48 overflow-y-auto game-scroll pr-1">
                            {profile.pets.length === 0 && (
                              <div className="text-xs text-slate-500">No pets in inventory.</div>
                            )}
                            {profile.pets.map((p) => {
                              const selected = myOffer.petUids.includes(p.uid);
                              const def = PET_MAP[p.petId];
                              return (
                                <button
                                  key={p.uid}
                                  onClick={() => toggleTradePet(activeTrade, p.uid)}
                                  className={`w-full px-3 py-2 rounded-lg border text-left text-xs flex items-center justify-between cursor-pointer ${
                                    selected
                                      ? 'bg-cyan-500/20 border-cyan-400 text-white'
                                      : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                                  }`}
                                >
                                  <span className="truncate">
                                    {p.nickname} ({p.mutation} · {p.size})
                                  </span>
                                  <span className="font-mono-num text-emerald-400 shrink-0 ml-2">
                                    +{formatMoney(getPetIncome(p))}/s
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {/* Incubating Eggs */}
                          <div className="pt-2 border-t border-slate-800">
                            <div className="text-[11px] text-slate-400 mb-1.5">Your Planted Eggs:</div>
                            <div className="flex flex-wrap gap-1.5">
                              {profile.hatchSlots
                                .filter((s) => s.eggId)
                                .map((s) => {
                                  const selected = myOffer.hatchSlotIndices.includes(s.slotIndex);
                                  const egg = s.eggId ? EGG_MAP[s.eggId] : null;
                                  return (
                                    <button
                                      key={s.slotIndex}
                                      onClick={() => toggleTradeSlot(activeTrade, s.slotIndex)}
                                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer ${
                                        selected
                                          ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                                          : 'bg-slate-900 border-slate-800 text-slate-300'
                                      }`}
                                    >
                                      #{s.slotIndex + 1} {s.eggSize} {egg?.rarity ?? 'Egg'}
                                    </button>
                                  );
                                })}
                            </div>
                          </div>
                        </div>

                        {/* Partner Offer */}
                        <div className="p-4 rounded-xl bg-[#161f2e] border border-slate-700/80 space-y-3">
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span className="text-sky-300">
                              {partnerName}&apos;s Offer ({theirOffer.petUids.length} pets, {theirOffer.hatchSlotIndices.length} eggs)
                            </span>
                            <span className={theirOffer.accepted ? 'text-emerald-400' : 'text-slate-400'}>
                              {theirOffer.accepted ? 'READY ✓' : 'Selecting...'}
                            </span>
                          </div>

                          {theirOffer.petUids.length === 0 && theirOffer.hatchSlotIndices.length === 0 ? (
                            <div className="py-8 text-center text-xs text-slate-500">
                              Waiting for {partnerName} to add pets or eggs...
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              {theirOffer.petUids.map((uid) => {
                                const pet =
                                  partnerState?.basePets.find((p) => p.uid === uid) ??
                                  partnerState?.followerPets.find((p) => p.uid === uid);
                                return (
                                  <div
                                    key={uid}
                                    className="px-3 py-2 rounded-lg bg-slate-900/80 border border-slate-700 text-xs flex items-center justify-between"
                                  >
                                    <span className="text-slate-100">
                                      {pet ? `${pet.nickname} (${pet.mutation} · ${pet.size})` : `Pet ${uid.slice(-6)}`}
                                    </span>
                                    {pet && (
                                      <span className="font-mono-num text-emerald-400">
                                        +{formatMoney(getPetIncome(pet))}/s
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                              {theirOffer.hatchSlotIndices.map((idx) => {
                                const sl = partnerState?.hatchSlots.find((s) => s.slotIndex === idx);
                                const egg = sl?.eggId ? EGG_MAP[sl.eggId] : null;
                                return (
                                  <div
                                    key={idx}
                                    className="px-3 py-2 rounded-lg bg-amber-950/30 border border-amber-500/40 text-xs text-amber-200"
                                  >
                                    Egg Slot #{idx + 1}: {sl?.eggSize ?? ''} {egg?.name ?? 'Mystery Egg'}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : (
                /* Lobby Players List to Invite */
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl bg-[#161f2e] border border-slate-700/75 text-xs text-slate-300">
                    Send a secure two-sided trade request to any other player in your 3-player lobby. Both players must lock in and complete a 3-second safety countdown before items swap atomically.
                  </div>

                  {pendingOutgoing.length > 0 && (
                    <div className="p-3 rounded-xl bg-sky-950/35 border border-sky-500/40 flex items-center justify-between text-xs text-sky-200">
                      <span>Waiting for {pendingOutgoing[0].toName} to accept your trade request...</span>
                      <button
                        onClick={() => onSend({ type: 'trade_cancel', tradeId: pendingOutgoing[0].id })}
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  {otherPlayers.length === 0 ? (
                    <div className="py-10 text-center text-sm text-slate-400 border border-dashed border-slate-700 rounded-xl">
                      No other players are in this lobby right now. Share your lobby invite code ({snapshot?.lobby.code}) so a friend can join and trade!
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {otherPlayers.map((p) => (
                        <div
                          key={p.playerId}
                          className="p-4 rounded-xl bg-[#161f2e] border border-slate-700/75 flex items-center justify-between gap-3"
                        >
                          <div>
                            <div className="font-display font-bold text-sm text-white">{p.name}</div>
                            <div className="text-xs font-mono-num text-emerald-400">
                              +{formatMoney(p.incomePerSec)}/s · Rebirths: {p.rebirths}
                            </div>
                          </div>
                          <button
                            onClick={() => onSend({ type: 'trade_request', targetPlayerId: p.playerId })}
                            className="px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer"
                          >
                            Request Trade
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 6. ROTATING SPECIAL EVENTS & 50 HIDDEN CHESTS */}
          {modal === 'events' && (
            <div className="space-y-5">
              {/* Current Active Event */}
              <div
                className="p-4 rounded-xl border"
                style={{
                  backgroundColor: activeEvent ? `${activeEvent.accentColor}1a` : '#161f2e',
                  borderColor: activeEvent ? `${activeEvent.accentColor}99` : 'rgba(51,65,85,0.75)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-mono-num font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <Timer className="w-4 h-4" />
                    {activeEvent ? 'LIVE ARENA WORLD EVENT' : 'NEXT WORLD EVENT STARTING SOON'}
                  </div>
                  {activeEvent && (
                    <span className="text-xs font-mono-num font-bold text-white">
                      Ends in {formatDuration(Math.max(0, Math.ceil((activeEvent.endsAt - now) / 1000)))}
                    </span>
                  )}
                </div>
                {activeEvent ? (
                  <>
                    <div className="mt-1 font-display font-extrabold text-xl text-white">
                      {activeEvent.name}
                    </div>
                    <p className="mt-1 text-xs text-slate-200">{activeEvent.description}</p>
                  </>
                ) : (
                  <p className="mt-1 text-xs text-slate-400">
                    Rotating global events automatically trigger inside the 50-level arena every few minutes!
                  </p>
                )}
              </div>

              {/* Hidden Chests Summary */}
              <div className="p-4 rounded-xl bg-[#161f2e] border border-emerald-500/40 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-display font-bold text-sm text-emerald-300 flex items-center gap-2">
                    <Calendar className="w-4 h-4" />
                    50 Hidden Treasure Chests &amp; Secret Shrines
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Every level from 1 to 50 hides a glowing Treasure Chest near its outer wall. Approach and press E for massive cash &amp; Training Points!
                  </p>
                </div>
                <div className="text-right font-mono-num">
                  <div className="text-lg font-extrabold text-emerald-300">
                    {profile.openedChests.length} / 50
                  </div>
                  <div className="text-[11px] text-slate-400">Discovered</div>
                </div>
              </div>

              {/* All 7 Rotating Events Catalog */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SPECIAL_EVENTS.map((ev) => {
                  const isLive = activeEvent?.id === ev.id;
                  return (
                    <div
                      key={ev.id}
                      className="p-3.5 rounded-xl bg-[#161f2e] border flex flex-col gap-1.5"
                      style={{ borderColor: isLive ? ev.accentColor : 'rgba(51,65,85,0.7)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-bold text-sm text-slate-100">
                          {ev.name}
                        </span>
                        {isLive ? (
                          <span className="text-[11px] font-mono-num font-bold text-emerald-400 flex items-center gap-1">
                            <Check className="w-3 h-3" /> LIVE
                          </span>
                        ) : (
                          <span className="text-[11px] font-mono-num text-slate-400">
                            {Math.round(ev.durationSec / 60)}m
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">{ev.description}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
