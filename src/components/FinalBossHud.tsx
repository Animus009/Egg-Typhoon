import React from 'react';
import { Flame, Heart, Skull, Sparkles, Swords } from 'lucide-react';
import { formatNumber } from '../shared/format.ts';
import type { FinalBossState } from '../shared/types.ts';

export interface FinalBossBanner {
  title: string;
  subtitle: string;
  kind: 'challenge' | 'phase' | 'victory';
}

interface Props {
  finalBoss: FinalBossState | null;
  inSanctum: boolean;
  banner: FinalBossBanner | null;
  playerHp?: number;
  playerMaxHp?: number;
  onAwakenBoss: () => void;
  onStrikeBoss: () => void;
}

export const FinalBossHud: React.FC<Props> = ({
  finalBoss,
  inSanctum,
  banner,
  playerHp = 100,
  playerMaxHp = 100,
  onAwakenBoss,
  onStrikeBoss,
}) => {
  const showBar = Boolean(finalBoss && inSanctum);
  const hpPct =
    finalBoss && finalBoss.maxHp > 0
      ? Math.max(0, Math.min(100, (finalBoss.hp / finalBoss.maxHp) * 100))
      : 0;

  const safeMaxHp = Math.max(1, playerMaxHp);
  const safeHp = Math.max(0, Math.min(safeMaxHp, Math.round(playerHp)));
  const playerHpPct = (safeHp / safeMaxHp) * 100;
  const lowHp = playerHpPct <= 40;
  const eliteCount = finalBoss?.minions.filter((m) => m.elite).length ?? 0;

  const recentHit =
    finalBoss && finalBoss.lastDamageAmount > 0 && Date.now() - finalBoss.lastDamageAt < 1800;

  return (
    <div className="fixed inset-x-0 top-3 z-20 pointer-events-none flex flex-col items-center gap-2.5 px-4">
      {/* TOP-SCREEN FINAL BOSS HEALTH BAR */}
      {showBar && finalBoss && (
        <div
          className={`pointer-events-auto w-full max-w-2xl rounded-2xl px-5 py-3.5 border-2 shadow-2xl transition-colors ${
            finalBoss.enraged
              ? 'bg-[#1a0714]/95 border-rose-500 shadow-rose-600/30'
              : 'bg-[#100a1c]/94 border-purple-500/80 shadow-purple-900/30'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {finalBoss.enraged ? (
                <Flame className="w-5 h-5 text-rose-400 shrink-0" />
              ) : (
                <Skull className="w-5 h-5 text-purple-300 shrink-0" />
              )}
              <span className="font-display font-extrabold text-sm md:text-base tracking-wider text-white">
                {finalBoss.name}
              </span>
              {finalBoss.enraged && (
                <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-mono-num font-extrabold tracking-widest">
                  FINAL PHASE
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs font-mono-num">
              <span className="text-purple-200 font-bold">{finalBoss.phaseLabel}</span>
              <span className="text-slate-500">·</span>
              <span className="text-amber-300 font-extrabold">
                {formatNumber(Math.max(0, Math.ceil(finalBoss.hp)))} /{' '}
                {formatNumber(finalBoss.maxHp)} HP ({hpPct.toFixed(1)}%)
              </span>
            </div>
          </div>

          {/* Boss Health Bar Track */}
          <div className="mt-2 h-4 rounded-full bg-slate-900/95 border border-slate-700/80 overflow-hidden relative">
            <div
              className={`h-full rounded-full transition-all duration-150 ${
                finalBoss.enraged
                  ? 'bg-gradient-to-r from-rose-600 via-red-500 to-amber-400'
                  : 'bg-gradient-to-r from-purple-600 via-fuchsia-500 to-rose-500'
              }`}
              style={{ width: `${hpPct}%` }}
            />
            {recentHit && (
              <div className="absolute inset-0 flex items-center justify-end pr-2.5 text-[10px] font-mono-num font-extrabold text-white drop-shadow">
                -{formatNumber(finalBoss.lastDamageAmount)}
                {finalBoss.lastAttackerName ? ` (${finalBoss.lastAttackerName})` : ''}
              </div>
            )}
          </div>

          {/* Player Combat Health Bar inside Sanctum */}
          <div className="mt-2.5 flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-[11px] font-mono-num font-extrabold shrink-0">
              <Heart
                className={`w-4 h-4 ${
                  lowHp ? 'text-rose-400 animate-pulse' : 'text-emerald-400'
                }`}
              />
              <span className={lowHp ? 'text-rose-300' : 'text-emerald-200'}>
                YOUR HP: {safeHp} / {safeMaxHp}
              </span>
            </div>
            <div className="flex-1 h-2.5 rounded-full bg-slate-900/95 border border-slate-700/80 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-150 ${
                  lowHp
                    ? 'bg-gradient-to-r from-rose-600 to-red-400'
                    : playerHpPct <= 65
                    ? 'bg-gradient-to-r from-amber-500 to-yellow-400'
                    : 'bg-gradient-to-r from-emerald-500 to-teal-400'
                }`}
                style={{ width: `${playerHpPct}%` }}
              />
            </div>
            {lowHp && (
              <span className="text-[10px] font-mono-num font-extrabold text-rose-300 shrink-0">
                DANGER!
              </span>
            )}
          </div>

          {/* Action Row inside Sanctum */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="text-slate-300 font-mono-num">
              {finalBoss.phase === 'dormant'
                ? 'Level 50 Final Challenge Sanctum · Defeat for the exclusive Animus Witch Hunter Egg!'
                : finalBoss.phase === 'defeated'
                ? 'ANIMUS WITCH HUNTER VANQUISHED! Respawning shortly...'
                : eliteCount > 0
                ? `LETHAL ELITE MINIONS: ${eliteCount} (Total ${finalBoss.minions.length}) · 2 hits = Respawn at Base!`
                : `Dodge telegraphs & kill minions · Minions: ${finalBoss.minions.length} · Fighters: ${
                    Object.keys(finalBoss.participants).length
                  }`}
            </div>

            {inSanctum && finalBoss.phase === 'dormant' && (
              <button
                onClick={onAwakenBoss}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-purple-500 to-rose-500 hover:from-purple-400 hover:to-rose-400 text-white font-display font-extrabold text-xs cursor-pointer shadow-lg"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>AWAKEN FINAL BOSS</span>
              </button>
            )}

            {inSanctum && finalBoss.active && finalBoss.phase !== 'defeated' && (
              <button
                onClick={onStrikeBoss}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-gradient-to-r from-rose-500 via-fuchsia-500 to-purple-500 hover:from-rose-400 hover:to-purple-400 text-white font-display font-extrabold text-xs cursor-pointer shadow-lg active:scale-95 transition-transform"
              >
                <Swords className="w-3.5 h-3.5" />
                <span>STRIKE BOSS / MINIONS [Click / F]</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* HUGE DRAMATIC FINAL CHALLENGE / VICTORY / DEATH ANNOUNCEMENT BANNER */}
      {banner && (
        <div
          className={`w-full max-w-2xl rounded-2xl px-6 py-4 border-2 text-center shadow-2xl ${
            banner.kind === 'victory'
              ? 'bg-[#091e17]/95 border-emerald-400 text-emerald-100'
              : banner.kind === 'challenge'
              ? 'bg-[#1a0924]/96 border-amber-400 text-amber-100'
              : 'bg-[#1f0a16]/94 border-rose-500 text-rose-100'
          }`}
        >
          <div className="font-display font-extrabold text-lg md:text-2xl tracking-wider uppercase drop-shadow">
            {banner.title}
          </div>
          {banner.subtitle && (
            <div className="mt-1 text-xs md:text-sm font-medium text-slate-200">
              {banner.subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
