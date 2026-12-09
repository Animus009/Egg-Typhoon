import React, { useMemo, useState } from 'react';
import {
  Coins,
  Crown,
  Egg,
  RefreshCw,
  Skull,
  Sparkles,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import { OUTFITS } from '../shared/catalog.ts';
import { RARITY_STYLE, formatMoney, formatNumber } from '../shared/format.ts';
import type {
  GlobalLeaderboardData,
  GlobalLeaderboardEntry,
  LobbyLeaderboardCategory,
  LobbyLeaderboardEntry,
} from '../shared/types.ts';

interface Props {
  open: boolean;
  mode: 'global' | 'lobby';
  lobbyName?: string;
  currentPlayerId: string;
  globalLeaderboard: GlobalLeaderboardData | null;
  lobbyLeaderboard: LobbyLeaderboardEntry[];
  onRefreshGlobal: () => void;
  onClose: () => void;
}

type GlobalTab = 'richest' | 'highestLevel' | 'petCollectors' | 'bossHunters';

const GLOBAL_TABS: Array<{ id: GlobalTab; label: string; icon: React.ReactNode }> = [
  { id: 'richest', label: 'Richest Players', icon: <Coins className="w-3.5 h-3.5" /> },
  { id: 'highestLevel', label: 'Highest Level', icon: <TrendingUp className="w-3.5 h-3.5" /> },
  { id: 'petCollectors', label: 'Pet Collectors', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'bossHunters', label: 'Boss Hunters', icon: <Skull className="w-3.5 h-3.5" /> },
];

const LOBBY_CATEGORIES: Array<{ id: LobbyLeaderboardCategory; label: string }> = [
  { id: 'richest', label: 'Richest' },
  { id: 'highest_level', label: 'Highest Level' },
  { id: 'eggs_stolen', label: 'Most Eggs Stolen' },
  { id: 'pets_collected', label: 'Most Pets Collected' },
  { id: 'pet_income', label: 'Highest Pet Income' },
  { id: 'bosses_defeated', label: 'Most Bosses Defeated' },
];

function outfitSwatch(outfitId: string): string {
  return OUTFITS.find((o) => o.id === outfitId)?.shirt ?? '#38bdf8';
}

export const LeaderboardModal: React.FC<Props> = ({
  open,
  mode,
  lobbyName,
  currentPlayerId,
  globalLeaderboard,
  lobbyLeaderboard,
  onRefreshGlobal,
  onClose,
}) => {
  const [globalTab, setGlobalTab] = useState<GlobalTab>('richest');
  const [lobbyCategory, setLobbyCategory] = useState<LobbyLeaderboardCategory>('richest');

  const sortedLobbyEntries = useMemo(() => {
    const list = [...lobbyLeaderboard];
    list.sort((a, b) => {
      switch (lobbyCategory) {
        case 'highest_level':
          return b.currentLevel - a.currentLevel || b.totalEarned - a.totalEarned;
        case 'eggs_stolen':
          return b.eggsStolen - a.eggsStolen || b.totalEarned - a.totalEarned;
        case 'pets_collected':
          return b.petsCollected - a.petsCollected || b.incomePerSec - a.incomePerSec;
        case 'pet_income':
          return b.incomePerSec - a.incomePerSec || b.totalEarned - a.totalEarned;
        case 'bosses_defeated':
          return (
            b.bossesDefeated - a.bossesDefeated ||
            b.bossesEscaped - a.bossesEscaped ||
            b.totalEarned - a.totalEarned
          );
        case 'richest':
        default:
          return b.totalEarned - a.totalEarned || b.money - a.money;
      }
    });
    return list.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  }, [lobbyLeaderboard, lobbyCategory]);

  if (!open) return null;

  const globalList: GlobalLeaderboardEntry[] = globalLeaderboard
    ? globalLeaderboard[globalTab] ?? []
    : [];

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/70"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0d1422] border border-amber-500/45 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 bg-[#10192a]">
          <div>
            <h2 className="font-display font-extrabold text-xl text-amber-200 flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-400" />
              <span>
                {mode === 'global'
                  ? 'Global Main Lobby Leaderboard · Top 50'
                  : `Lobby Leaderboard · ${lobbyName || 'Active Server'}`}
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 font-mono-num">
              {mode === 'global'
                ? 'Server-verified all-time rankings across every public & private server'
                : 'Isolated real-time rankings for players inside this game lobby only'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {mode === 'global' && (
              <button
                onClick={onRefreshGlobal}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                title="Refresh Global Rankings"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
              aria-label="Close leaderboard"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="px-6 py-3 border-b border-slate-800 bg-[#0f1726] flex flex-wrap gap-1.5">
          {mode === 'global'
            ? GLOBAL_TABS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setGlobalTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    globalTab === t.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              ))
            : LOBBY_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setLobbyCategory(c.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    lobbyCategory === c.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
                  }`}
                >
                  {c.label}
                </button>
              ))}
        </div>

        {/* Table Body */}
        <div className="flex-1 overflow-y-auto game-scroll p-5">
          {mode === 'global' ? (
            globalList.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400 border border-dashed border-slate-700 rounded-xl">
                No global rankings recorded yet. Enter Egg World to claim #1!
              </div>
            ) : (
              <div className="space-y-2">
                {globalList.map((entry) => {
                  const isMe = entry.playerId === currentPlayerId;
                  return (
                    <div
                      key={`${globalTab}-${entry.playerId}`}
                      className={`px-4 py-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                        isMe
                          ? 'bg-amber-500/15 border-amber-400/70'
                          : entry.rank <= 3
                          ? 'bg-[#152034] border-amber-500/35'
                          : 'bg-[#121a2a] border-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono-num font-extrabold text-xs shrink-0 ${
                            entry.rank === 1
                              ? 'bg-yellow-400 text-slate-950'
                              : entry.rank === 2
                              ? 'bg-slate-300 text-slate-950'
                              : entry.rank === 3
                              ? 'bg-amber-600 text-white'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          #{entry.rank}
                        </div>
                        <div
                          className="w-8 h-8 rounded-full border-2 shrink-0 flex items-center justify-center"
                          style={{
                            backgroundColor: outfitSwatch(entry.outfitId),
                            borderColor: entry.skinTone || '#f5cba7',
                          }}
                        >
                          {entry.rank === 1 && <Crown className="w-4 h-4 text-slate-950" />}
                        </div>
                        <div className="min-w-0">
                          <div className="font-display font-bold text-sm text-white truncate">
                            {entry.name} {isMe && <span className="text-amber-300 text-xs">(You)</span>}
                          </div>
                          <div className="text-[11px] font-mono-num text-slate-400">
                            Max Lv.{entry.highestLevel} · Rebirths {entry.rebirths} · Dex {entry.discoveredPets}/350
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 text-xs font-mono-num">
                        <div className="text-right">
                          <div className="text-[10px] text-slate-400">Total Earned</div>
                          <div className="font-bold text-amber-300">{formatMoney(entry.totalEarned)}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-slate-400">Pets</div>
                          <div className="font-bold text-emerald-300">{formatNumber(entry.petsCollected)}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-slate-400">Bosses</div>
                          <div className="font-bold text-rose-300">
                            {entry.bossesDefeated} defeated · {entry.bossesEscaped} escaped
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : sortedLobbyEntries.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Waiting for lobby player metrics...
            </div>
          ) : (
            <div className="space-y-2.5">
              {sortedLobbyEntries.map((entry) => {
                const isMe = entry.playerId === currentPlayerId;
                const rStyle = RARITY_STYLE[entry.highestPetRarity] ?? RARITY_STYLE.Common;
                return (
                  <div
                    key={entry.playerId}
                    className={`p-4 rounded-xl border space-y-2.5 ${
                      isMe
                        ? 'bg-amber-500/15 border-amber-400/75'
                        : 'bg-[#131d2f] border-slate-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono-num font-extrabold text-xs shrink-0 ${
                            entry.rank === 1
                              ? 'bg-yellow-400 text-slate-950'
                              : entry.rank === 2
                              ? 'bg-slate-300 text-slate-950'
                              : entry.rank === 3
                              ? 'bg-amber-600 text-white'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          #{entry.rank}
                        </div>
                        <div
                          className="w-8 h-8 rounded-full border-2 shrink-0"
                          style={{
                            backgroundColor: outfitSwatch(entry.outfitId),
                            borderColor: entry.skinTone || '#f5cba7',
                          }}
                        />
                        <div className="min-w-0">
                          <div className="font-display font-bold text-sm text-white truncate">
                            {entry.name} {isMe && <span className="text-amber-300 text-xs">(You)</span>}
                          </div>
                          <div className="text-[11px] font-mono-num text-slate-400">
                            {entry.currentLevel === 52
                              ? 'Final Boss Sanctum'
                              : entry.currentLevel === 51
                              ? 'Golden Finish Sanctuary'
                              : entry.currentLevel === 0
                              ? 'Start Safe Base'
                              : `Level ${entry.currentLevel}/50`}{' '}
                            · Highest Pet:{' '}
                            <span style={{ color: rStyle.text }} className="font-bold">
                              {entry.highestPetRarity}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right font-mono-num">
                        <div className="text-sm font-extrabold text-amber-300">
                          {formatMoney(entry.totalEarned)}
                        </div>
                        <div className="text-[11px] text-emerald-400 font-semibold">
                          +{formatMoney(entry.incomePerSec)}/s
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800/80 text-[11px] font-mono-num">
                      <div className="flex items-center gap-1.5 text-slate-300">
                        <Egg className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Eggs Stolen: {formatNumber(entry.eggsStolen)}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-slate-300">
                        <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>Pets: {formatNumber(entry.petsCollected)}</span>
                      </div>
                      <div className="text-slate-300">
                        Bosses Escaped: <strong className="text-sky-300">{entry.bossesEscaped}</strong>
                      </div>
                      <div className="text-slate-300">
                        Bosses Defeated: <strong className="text-rose-300">{entry.bossesDefeated}</strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
