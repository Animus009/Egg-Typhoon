import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Coins,
  Dices,
  Flame,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Swords,
  X,
  Zap,
} from 'lucide-react';
import {
  LEVELS,
  LUCKY_WHEEL_MONEY_COST,
  LUCKY_WHEEL_SLICES,
  LUCKY_WHEEL_TP_COST,
  WEAPONS,
  getAllBossesEggResetCost,
  getBossDef,
  getBossEggResetCost,
  getWeaponDef,
} from '../shared/catalog.ts';
import { formatDuration, formatMoney, formatNumber } from '../shared/format.ts';
import type {
  ClientMessage,
  EggResetWaveState,
  LobbySnapshot,
  PlayerProfile,
} from '../shared/types.ts';
import type { ActiveModal } from './GameHud.tsx';

export interface WheelSpinResultData {
  seq: number;
  sliceIndex: number;
  label: string;
  rewardSummary: string;
  color: string;
}

interface Props {
  modal: ActiveModal;
  profile: PlayerProfile;
  snapshot: LobbySnapshot | null;
  wheelResult: WheelSpinResultData | null;
  onClose: () => void;
  onSend: (msg: ClientMessage) => void;
}

export const SanctuaryModals: React.FC<Props> = ({
  modal,
  profile,
  snapshot,
  wheelResult,
  onClose,
  onSend,
}) => {
  const [luckyBoost, setLuckyBoost] = useState(false);
  const [bossSearch, setBossSearch] = useState('');
  const [tierTab, setTierTab] = useState<number>(0); // 0 = All 50
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Lucky wheel spin animation state
  const [wheelAngle, setWheelAngle] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [displayedPrize, setDisplayedPrize] = useState<string | null>(null);
  const lastSeqRef = useRef<number>(wheelResult?.seq ?? 0);

  useEffect(() => {
    if (modal !== 'egg_reset') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [modal]);

  useEffect(() => {
    if (!wheelResult || wheelResult.seq === lastSeqRef.current) return;
    lastSeqRef.current = wheelResult.seq;
    const sliceCount = LUCKY_WHEEL_SLICES.length;
    const sliceDeg = 360 / sliceCount;
    // Slice i center starts at (i + 0.5) * sliceDeg clockwise from 12 o'clock;
    // rotating wheel clockwise by (360 - center) aligns slice i under the top pointer.
    const targetMod = (360 - (wheelResult.sliceIndex + 0.5) * sliceDeg + 360) % 360;
    setIsSpinning(true);
    setWheelAngle((prev) => {
      const base = Math.ceil(prev / 360) * 360 + 360 * 4;
      return base + targetMod;
    });
    const timer = window.setTimeout(() => {
      setIsSpinning(false);
      setDisplayedPrize(wheelResult.rewardSummary);
    }, 2650);
    return () => window.clearTimeout(timer);
  }, [wheelResult]);

  const filteredLevels = useMemo(() => {
    const q = bossSearch.trim().toLowerCase();
    return LEVELS.filter((lv) => {
      if (tierTab > 0) {
        const minLv = (tierTab - 1) * 5 + 1;
        const maxLv = tierTab * 5;
        if (lv.id < minLv || lv.id > maxLv) return false;
      }
      if (!q) return true;
      const boss = getBossDef(lv.id);
      return (
        String(lv.id).includes(q) ||
        boss.name.toLowerCase().includes(q) ||
        lv.name.toLowerCase().includes(q)
      );
    });
  }, [bossSearch, tierTab]);

  if (modal !== 'egg_reset' && modal !== 'lucky_wheel' && modal !== 'weapons') {
    return null;
  }

  const wave: EggResetWaveState | null = snapshot?.eggResetWave ?? null;
  const waveSecLeft = wave?.active
    ? Math.max(0, Math.ceil((wave.phaseEndsAt - nowMs) / 1000))
    : wave
    ? Math.max(0, Math.ceil((wave.nextWaveAt - nowMs) / 1000))
    : 120;
  const allResetCost = getAllBossesEggResetCost(luckyBoost);
  const equippedWeapon = getWeaponDef(profile.equippedWeaponId);
  const ultimateWeapon = WEAPONS[WEAPONS.length - 1];
  const todayUtcKey = new Date(nowMs).toISOString().slice(0, 10);
  const wheelUsedToday = profile.lastLuckyWheelDate === todayUtcKey;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/68"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0f1621] border border-slate-700/80 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            {modal === 'egg_reset' && <RefreshCw className="w-5 h-5 text-amber-400 shrink-0" />}
            {modal === 'lucky_wheel' && <Dices className="w-5 h-5 text-pink-400 shrink-0" />}
            {modal === 'weapons' && <Swords className="w-5 h-5 text-rose-400 shrink-0" />}
            <div className="min-w-0">
              <h2 className="font-display font-bold text-xl text-slate-100 truncate">
                {modal === 'egg_reset' && 'Boss Egg Reset Panel & Opaque Base Line Layer'}
                {modal === 'lucky_wheel' && 'Lucky Wheel — Low-Cost Fortune Spins'}
                {modal === 'weapons' && 'Boss Weapon Armory — Slay Any Boss'}
              </h2>
              <p className="text-xs text-slate-400 truncate">
                {modal === 'egg_reset' &&
                  'Opaque Layer seals Base Line for 10s every 2:00, teleports runners to Base with no eggs, then spawns fresh eggs!'}
                {modal === 'lucky_wheel' &&
                  `1 Spin Per Day · Only ${formatMoney(LUCKY_WHEEL_MONEY_COST)} Cash OR ${LUCKY_WHEEL_TP_COST} TP · Warning: Brutal Bad-Luck Odds!`}
                {modal === 'weapons' &&
                  'Equip a Boss Weapon and press [F] near any of the 50 Bosses (or Final Boss) to attack & kill them!'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700/70 text-xs font-mono-num">
              <span className="text-amber-300 font-bold">{formatMoney(profile.money)}</span>
              <span className="text-slate-600">·</span>
              <span className="text-sky-300 font-bold">{formatNumber(profile.trainingPoints)} TP</span>
            </div>
            <button
              onClick={onClose}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* 1. BOSS EGG RESET PANEL */}
          {modal === 'egg_reset' && (
            <>
              <div
                className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  wave?.active
                    ? 'bg-amber-950/70 border-amber-400 text-amber-100'
                    : 'bg-[#151f2f] border-slate-700/80 text-slate-200'
                }`}
              >
                <div className="flex items-start gap-3">
                  <ShieldAlert
                    className={`w-6 h-6 shrink-0 mt-0.5 ${
                      wave?.active ? 'text-amber-300' : 'text-sky-400'
                    }`}
                  />
                  <div>
                    <div className="font-display font-bold text-sm">
                      {wave?.active
                        ? `OPAQUE RESET LAYER ACTIVE — ${waveSecLeft}s REMAINING!`
                        : `Next Automatic Opaque Layer Wave in ${formatDuration(waveSecLeft)}`}
                    </div>
                    <div className="text-xs text-slate-300 mt-0.5">
                      Every <strong>2:00</strong>, an opaque barrier seals the Base Line for{' '}
                      <strong>10 seconds</strong>. All players in the arena are teleported back to
                      Base <strong>without any eggs</strong>, and brand-new eggs spawn when it lifts!
                    </div>
                  </div>
                </div>
                <div className="shrink-0 font-mono-num text-right">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">
                    {wave?.active ? '10s Opaque Seal' : '2:00 Cycle'}
                  </div>
                  <div className="text-lg font-extrabold text-amber-300">
                    {wave?.active ? `${waveSecLeft}s` : formatDuration(waveSecLeft)}
                  </div>
                </div>
              </div>

              {/* Egg Quality Toggle + Reset All 50 Bosses */}
              <div className="p-4 rounded-xl bg-[#151f2f] border border-slate-700/80 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setLuckyBoost(false)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                      !luckyBoost
                        ? 'bg-sky-500/25 border-sky-400 text-sky-100'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    Standard Fresh Eggs (1× Cost)
                  </button>
                  <button
                    onClick={() => setLuckyBoost(true)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold border cursor-pointer inline-flex items-center gap-1.5 ${
                      luckyBoost
                        ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    Lucky Giant/Mega Eggs (2.5× Cost)
                  </button>
                </div>

                <button
                  disabled={Boolean(wave?.active) || profile.money < allResetCost}
                  onClick={() =>
                    onSend({ type: 'reset_boss_eggs', levelId: 0, luckyBoost })
                  }
                  className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-colors ${
                    wave?.active || profile.money < allResetCost
                      ? 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                      : 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer shadow-lg'
                  }`}
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>
                    Trigger All 50 Bosses Reset Wave (10s Layer) · {formatMoney(allResetCost)}
                  </span>
                </button>
              </div>

              {/* Filter Bar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={bossSearch}
                    onChange={(e) => setBossSearch(e.target.value)}
                    placeholder="Search Boss name or level (1-50)..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                  <button
                    onClick={() => setTierTab(0)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer shrink-0 ${
                      tierTab === 0
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    All 50
                  </button>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((t) => (
                    <button
                      key={t}
                      onClick={() => setTierTab(t)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer shrink-0 ${
                        tierTab === t
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      Lv.{(t - 1) * 5 + 1}-{t * 5}
                    </button>
                  ))}
                </div>
              </div>

              {/* Per-Boss Money Level Reset Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredLevels.map((lv) => {
                  const boss = getBossDef(lv.id);
                  const cost = getBossEggResetCost(lv.id, luckyBoost);
                  const canAfford = profile.money >= cost;
                  const side = lv.id % 2 === 1 ? 'LEFT' : 'RIGHT';
                  return (
                    <div
                      key={lv.id}
                      className="p-3.5 rounded-xl bg-[#162030] border border-slate-700/75 flex flex-col justify-between gap-2.5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono-num font-bold text-amber-300">
                            LEVEL {lv.id}
                          </span>
                          <span
                            className={`text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded ${
                              side === 'LEFT'
                                ? 'bg-sky-950 text-sky-300 border border-sky-500/40'
                                : 'bg-violet-950 text-violet-300 border border-violet-500/40'
                            }`}
                          >
                            {side} SIDE
                          </span>
                        </div>
                        <div className="font-display font-bold text-sm text-white mt-0.5 truncate">
                          {boss.name}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {lv.name} · 7 Eggs
                        </div>
                      </div>

                      <button
                        disabled={!canAfford}
                        onClick={() =>
                          onSend({
                            type: 'reset_boss_eggs',
                            levelId: lv.id,
                            luckyBoost,
                          })
                        }
                        className={`w-full py-2 px-3 rounded-lg text-xs font-extrabold flex items-center justify-between transition-colors ${
                          canAfford
                            ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                            : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                        }`}
                      >
                        <span>Spawn New Eggs</span>
                        <span className="font-mono-num">{formatMoney(cost)}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* 2. LUCKY WHEEL */}
          {modal === 'lucky_wheel' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
              {/* Left: Animated SVG Wheel */}
              <div className="flex flex-col items-center justify-center gap-4">
                <div className="relative w-72 h-72 sm:w-80 sm:h-80 flex items-center justify-center">
                  {/* Fixed Top Pointer */}
                  <div className="absolute -top-2 left-1/2 -translate-x-1/2 z-20">
                    <div
                      className="w-0 h-0 border-l-[14px] border-r-[14px] border-t-[26px] border-l-transparent border-r-transparent border-t-rose-500 drop-shadow-lg"
                    />
                  </div>

                  {/* Rotating SVG Wheel */}
                  <div
                    className="w-full h-full rounded-full border-4 border-amber-400 shadow-2xl overflow-hidden transition-transform duration-[2600ms] ease-out"
                    style={{ transform: `rotate(${wheelAngle}deg)` }}
                  >
                    <svg viewBox="0 0 200 200" className="w-full h-full">
                      {LUCKY_WHEEL_SLICES.map((slice, idx) => {
                        const n = LUCKY_WHEEL_SLICES.length;
                        const a0 = ((idx * 360) / n - 90) * (Math.PI / 180);
                        const a1 = (((idx + 1) * 360) / n - 90) * (Math.PI / 180);
                        const x1 = 100 + 98 * Math.cos(a0);
                        const y1 = 100 + 98 * Math.sin(a0);
                        const x2 = 100 + 98 * Math.cos(a1);
                        const y2 = 100 + 98 * Math.sin(a1);
                        const midDeg = ((idx + 0.5) * 360) / n;
                        return (
                          <g key={slice.index}>
                            <path
                              d={`M100,100 L${x1},${y1} A98,98 0 0,1 ${x2},${y2} Z`}
                              fill={slice.color}
                              stroke="#fde047"
                              strokeWidth="1.5"
                            />
                            <g transform={`rotate(${midDeg} 100 100)`}>
                              <text
                                x="100"
                                y="30"
                                textAnchor="middle"
                                fill="#ffffff"
                                fontSize="8.5"
                                fontWeight="900"
                                fontFamily="Inter, system-ui, sans-serif"
                              >
                                {slice.shortLabel}
                              </text>
                            </g>
                          </g>
                        );
                      })}
                      <circle cx="100" cy="100" r="20" fill="#0f172a" stroke="#facc15" strokeWidth="3" />
                      <text
                        x="100"
                        y="103"
                        textAnchor="middle"
                        fill="#fde047"
                        fontSize="8"
                        fontWeight="900"
                      >
                        SPIN
                      </text>
                    </svg>
                  </div>
                </div>

                {displayedPrize && (
                  <div className="px-4 py-2 rounded-xl bg-emerald-950/90 border border-emerald-400/70 text-emerald-200 text-sm font-bold text-center">
                    Won: {displayedPrize}
                  </div>
                )}
              </div>

              {/* Right: Spin Buttons & Prize Odds */}
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[#162030] border border-slate-700/80 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-display font-bold text-base text-white">
                      Daily Spin (1 Per Day)
                    </div>
                    <span
                      className={`text-[10px] font-mono-num font-bold px-2 py-0.5 rounded border ${
                        wheelUsedToday
                          ? 'bg-rose-950/70 border-rose-500/60 text-rose-200'
                          : 'bg-emerald-950/70 border-emerald-500/60 text-emerald-200'
                      }`}
                    >
                      {wheelUsedToday ? 'USED TODAY' : '1 SPIN READY'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    Each player gets <strong>1 spin per day</strong> (resets 00:00 UTC) for just{' '}
                    <strong>$100 Cash</strong> or <strong>15 TP</strong>. Warning: the wheel has{' '}
                    <strong className="text-rose-300">brutal bad-luck odds</strong> (94% BUST / tiny drops, only 0.5% Mythic Pet)!
                  </p>
                  {wheelUsedToday && (
                    <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/50 text-xs text-rose-200 font-semibold">
                      Daily spin already used today! Come back tomorrow (00:00 UTC) to test your luck again.
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <button
                      disabled={isSpinning || wheelUsedToday || profile.money < LUCKY_WHEEL_MONEY_COST}
                      onClick={() => onSend({ type: 'spin_lucky_wheel', currency: 'money' })}
                      className={`py-3 px-4 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-colors ${
                        isSpinning || wheelUsedToday || profile.money < LUCKY_WHEEL_MONEY_COST
                          ? 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                          : 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer shadow-lg'
                      }`}
                    >
                      <Coins className="w-4 h-4" />
                      <span>
                        {isSpinning
                          ? 'Spinning...'
                          : wheelUsedToday
                          ? 'Come Back Tomorrow'
                          : `Daily Spin · ${formatMoney(LUCKY_WHEEL_MONEY_COST)}`}
                      </span>
                    </button>

                    <button
                      disabled={isSpinning || wheelUsedToday || profile.trainingPoints < LUCKY_WHEEL_TP_COST}
                      onClick={() => onSend({ type: 'spin_lucky_wheel', currency: 'tp' })}
                      className={`py-3 px-4 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-colors ${
                        isSpinning || wheelUsedToday || profile.trainingPoints < LUCKY_WHEEL_TP_COST
                          ? 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                          : 'bg-pink-500 hover:bg-pink-400 text-white cursor-pointer shadow-lg'
                      }`}
                    >
                      <Zap className="w-4 h-4" />
                      <span>
                        {isSpinning
                          ? 'Spinning...'
                          : wheelUsedToday
                          ? 'Come Back Tomorrow'
                          : `Daily Spin · ${LUCKY_WHEEL_TP_COST} TP`}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#162030] border border-slate-700/80 space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Wheel Rewards &amp; Odds
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {LUCKY_WHEEL_SLICES.map((s) => (
                      <div
                        key={s.index}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800"
                      >
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: s.color }}
                          />
                          <span className="text-slate-200 font-semibold truncate">{s.label}</span>
                        </span>
                        <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                          {s.weight}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. BOSS WEAPON ARMORY */}
          {modal === 'weapons' && (
            <>
              {/* Active Equipped Bar */}
              <div className="p-4 rounded-xl bg-[#151f2f] border border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                    Currently Equipped Boss Weapon
                  </div>
                  <div className="font-display font-extrabold text-lg text-white mt-0.5">
                    {equippedWeapon ? equippedWeapon.name : 'No Weapon Equipped (Bare Hands)'}
                  </div>
                  {equippedWeapon ? (
                    <div className="text-xs text-slate-300 font-mono-num mt-0.5">
                      Damage: <strong className="text-rose-300">{formatNumber(equippedWeapon.damage)}</strong> ·
                      Range: <strong className="text-sky-300">{equippedWeapon.range}m</strong> ·
                      Press <strong className="text-amber-300">[F]</strong> near ANY Boss to attack!
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 mt-0.5">
                      Purchase any weapon below to slay Level 1–50 Bosses (30s stun + bounty) &amp;
                      supercharge damage against Animus Witch Hunter!
                    </div>
                  )}
                </div>
                {equippedWeapon && (
                  <button
                    onClick={() => onSend({ type: 'equip_weapon', weaponId: null })}
                    className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-200 cursor-pointer shrink-0"
                  >
                    Unequip
                  </button>
                )}
              </div>

              {/* Supreme Most Costly Boss-Killer Spotlight */}
              {ultimateWeapon && (
                <div className="p-5 rounded-2xl bg-gradient-to-r from-[#2c1026] via-[#1c132d] to-[#2b180c] border-2 border-amber-400/80 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-mono-num font-extrabold uppercase tracking-widest text-amber-300">
                      <Flame className="w-3.5 h-3.5 text-rose-400" />
                      MOST COSTLY ULTIMATE BOSS-KILLER WEAPON
                    </div>
                    <div className="font-display font-extrabold text-xl md:text-2xl text-white">
                      {ultimateWeapon.name}
                    </div>
                    <p className="text-xs text-amber-100/85 max-w-xl">
                      {ultimateWeapon.description}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-mono-num">
                      <span className="text-rose-300 font-bold">
                        DMG: {formatNumber(ultimateWeapon.damage)}
                      </span>
                      <span className="text-sky-300 font-bold">
                        RANGE: {ultimateWeapon.range}m
                      </span>
                      <span className="text-amber-300 font-extrabold">
                        COST: {formatMoney(ultimateWeapon.cost)}
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0">
                    {profile.ownedWeapons.includes(ultimateWeapon.id) ? (
                      <button
                        onClick={() =>
                          onSend({ type: 'equip_weapon', weaponId: ultimateWeapon.id })
                        }
                        className={`px-5 py-3 rounded-xl text-xs font-extrabold cursor-pointer ${
                          profile.equippedWeaponId === ultimateWeapon.id
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                        }`}
                      >
                        {profile.equippedWeaponId === ultimateWeapon.id ? 'EQUIPPED' : 'EQUIP GODSLAYER'}
                      </button>
                    ) : (
                      <button
                        disabled={profile.money < ultimateWeapon.cost}
                        onClick={() => onSend({ type: 'buy_weapon', weaponId: ultimateWeapon.id })}
                        className={`px-5 py-3 rounded-xl text-xs font-extrabold ${
                          profile.money >= ultimateWeapon.cost
                            ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer shadow-lg'
                            : 'bg-slate-900/90 text-slate-500 border border-slate-700 cursor-not-allowed'
                        }`}
                      >
                        Buy · {formatMoney(ultimateWeapon.cost)}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Full 8-Weapon Armory Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {WEAPONS.map((w) => {
                  const owned = profile.ownedWeapons.includes(w.id);
                  const equipped = profile.equippedWeaponId === w.id;
                  const canAfford = profile.money >= w.cost;
                  return (
                    <div
                      key={w.id}
                      className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                        equipped
                          ? 'bg-rose-950/35 border-rose-400'
                          : 'bg-[#162030] border-slate-700/75'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/40"
                              style={{ backgroundColor: w.glowColor }}
                            />
                            <span className="font-display font-bold text-base text-white truncate">
                              {w.name}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono-num uppercase px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-700 shrink-0">
                            {w.style}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1.5">{w.description}</p>
                        <div className="mt-2.5 flex items-center gap-4 text-xs font-mono-num">
                          <span className="text-rose-300 font-bold">
                            DMG: {formatNumber(w.damage)}
                          </span>
                          <span className="text-sky-300 font-bold">Range: {w.range}m</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
                        <span className="font-mono-num font-extrabold text-sm text-amber-300">
                          {owned ? 'OWNED' : formatMoney(w.cost)}
                        </span>
                        {owned ? (
                          <button
                            onClick={() =>
                              onSend({
                                type: 'equip_weapon',
                                weaponId: equipped ? null : w.id,
                              })
                            }
                            className={`px-4 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 ${
                              equipped
                                ? 'bg-emerald-500 text-slate-950'
                                : 'bg-slate-700 hover:bg-slate-600 text-white'
                            }`}
                          >
                            {equipped && <Check className="w-3.5 h-3.5" />}
                            <span>{equipped ? 'Equipped' : 'Equip'}</span>
                          </button>
                        ) : (
                          <button
                            disabled={!canAfford}
                            onClick={() => onSend({ type: 'buy_weapon', weaponId: w.id })}
                            className={`px-4 py-1.5 rounded-lg text-xs font-extrabold ${
                              canAfford
                                ? 'bg-rose-500 hover:bg-rose-400 text-white cursor-pointer'
                                : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                            }`}
                          >
                            Buy Weapon
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
