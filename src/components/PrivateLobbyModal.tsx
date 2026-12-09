import React, { useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  KeyRound,
  Link2,
  Lock,
  Power,
  Share2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { crazyGames } from '../game/crazyGames.ts';
import { formatMoney } from '../shared/format.ts';
import type {
  ClientMessage,
  InvitePermission,
  LobbyCapacity,
  LobbySnapshot,
} from '../shared/types.ts';

interface Props {
  open: boolean;
  inLobby: boolean;
  snapshot: LobbySnapshot | null;
  currentPlayerId: string;
  isSuperAdmin: boolean;
  errorBanner: string | null;
  onClose: () => void;
  onSend: (msg: ClientMessage) => void;
}

export const PrivateLobbyModal: React.FC<Props> = ({
  open,
  inLobby,
  snapshot,
  currentPlayerId,
  isSuperAdmin,
  errorBanner,
  onClose,
  onSend,
}) => {
  // Create form state
  const [lobbyName, setLobbyName] = useState('Friends Egg Hunt');
  const [isPrivate, setIsPrivate] = useState(true);
  const [maxPlayers, setMaxPlayers] = useState<LobbyCapacity>(5);
  const [invitePermission, setInvitePermission] = useState<InvitePermission>('anyone');

  // Join by link / ID / code state
  const [joinInput, setJoinInput] = useState('');
  const [copiedField, setCopiedField] = useState<'link' | 'code' | 'id' | null>(null);

  if (!open) return null;

  const lobby = snapshot?.lobby ?? null;
  const isHost = Boolean(lobby && (lobby.hostPlayerId === currentPlayerId || isSuperAdmin));
  const canShareInvite = Boolean(
    lobby &&
      (!lobby.isPrivate ||
        lobby.invitePermission === 'anyone' ||
        lobby.hostPlayerId === currentPlayerId ||
        isSuperAdmin)
  );

  const inviteUrl = lobby
    ? crazyGames.createInviteLink(
        lobby.inviteToken ? { joinLobby: lobby.id, invite: lobby.inviteToken } : { joinLobby: lobby.id }
      )
    : '';

  const copyText = (text: string, kind: 'link' | 'code' | 'id') => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedField(kind);
    window.setTimeout(() => setCopiedField(null), 2000);
  };

  const handleShareLink = () => {
    if (!inviteUrl || !lobby) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      navigator
        .share({
          title: `Join ${lobby.name} — Egg Dash: Pet Tycoon`,
          text: `Join my Egg Dash: Pet Tycoon lobby (${lobby.code})!`,
          url: inviteUrl,
        })
        .catch(() => copyText(inviteUrl, 'link'));
    } else {
      copyText(inviteUrl, 'link');
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSend({
      type: 'create_lobby',
      name: lobbyName.trim() || 'Private Egg Arena',
      isPrivate,
      maxPlayers,
      invitePermission,
    });
    onClose();
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = joinInput.trim();
    if (!raw) return;

    // Support full invite URLs (?joinLobby=<id>&invite=<token>)
    if (raw.includes('joinLobby=')) {
      try {
        const parsed = new URL(raw.startsWith('http') ? raw : `${window.location.origin}/${raw.replace(/^\/+/, '')}`);
        const lid = parsed.searchParams.get('joinLobby') || undefined;
        const tok = parsed.searchParams.get('invite') || undefined;
        if (lid) {
          onSend({ type: 'join_lobby', lobbyId: lid, inviteToken: tok });
          return;
        }
      } catch {
        // Fallback to code/ID below
      }
    }

    if (raw.startsWith('pub_') || raw.startsWith('priv_') || raw.startsWith('lobby_')) {
      onSend({ type: 'join_lobby', lobbyId: raw });
    } else {
      onSend({ type: 'join_lobby', code: raw.toUpperCase() });
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/70"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0d1422] border border-violet-500/50 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 bg-[#10192b]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-violet-500/20 border border-violet-400/60 flex items-center justify-center">
              {inLobby && lobby && !lobby.isPrivate ? (
                <Users className="w-5 h-5 text-sky-300" />
              ) : (
                <Lock className="w-5 h-5 text-violet-300" />
              )}
            </div>
            <div>
              <h2 className="font-display font-extrabold text-lg text-white">
                {inLobby && lobby ? lobby.name : 'Private Lobby & Invite Manager'}
              </h2>
              <p className="text-xs text-slate-400 font-mono-num">
                {inLobby && lobby
                  ? `${lobby.isPrivate ? 'Private Lobby' : 'Public Server'} · ${lobby.playerCount}/${lobby.maxPlayers} Players · Server-Validated Invites`
                  : 'Create a custom 3–5 player private arena or join a friend via invite link/code'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Close private lobby modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto game-scroll p-6 space-y-5">
          {errorBanner && (
            <div className="p-3.5 rounded-xl bg-rose-950/90 border-2 border-rose-400 text-xs font-bold text-rose-100">
              {errorBanner}
            </div>
          )}

          {/* MODE A: CREATE OR JOIN PRIVATE LOBBY (FROM MAIN LOBBY) */}
          {!inLobby || !lobby ? (
            <>
              <form
                onSubmit={handleCreateSubmit}
                className="p-5 rounded-xl bg-[#131d30] border border-slate-700/80 space-y-4"
              >
                <div className="font-display font-bold text-base text-violet-200 flex items-center gap-2">
                  <Lock className="w-4 h-4 text-violet-400" />
                  <span>CREATE PRIVATE LOBBY</span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Lobby Name
                  </label>
                  <input
                    value={lobbyName}
                    onChange={(e) => setLobbyName(e.target.value)}
                    maxLength={28}
                    placeholder="My Egg Hunt Arena"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-violet-400"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1.5">Visibility</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIsPrivate(true)}
                        className={`py-2 rounded-lg font-bold cursor-pointer border ${
                          isPrivate
                            ? 'bg-violet-500 text-slate-950 border-violet-300'
                            : 'bg-slate-900 text-slate-300 border-slate-700'
                        }`}
                      >
                        Private
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsPrivate(false)}
                        className={`py-2 rounded-lg font-bold cursor-pointer border ${
                          !isPrivate
                            ? 'bg-sky-500 text-slate-950 border-sky-300'
                            : 'bg-slate-900 text-slate-300 border-slate-700'
                        }`}
                      >
                        Public
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1.5">Max Players</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([3, 4, 5] as LobbyCapacity[]).map((cap) => (
                        <button
                          key={cap}
                          type="button"
                          onClick={() => setMaxPlayers(cap)}
                          className={`py-2 rounded-lg font-mono-num font-bold cursor-pointer border ${
                            maxPlayers === cap
                              ? 'bg-amber-500 text-slate-950 border-amber-300'
                              : 'bg-slate-900 text-slate-300 border-slate-700'
                          }`}
                        >
                          {cap}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1.5">
                      Invite Permission
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInvitePermission('host_only')}
                        className={`py-2 rounded-lg font-bold cursor-pointer border ${
                          invitePermission === 'host_only'
                            ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                            : 'bg-slate-900 text-slate-300 border-slate-700'
                        }`}
                      >
                        Host Only
                      </button>
                      <button
                        type="button"
                        onClick={() => setInvitePermission('anyone')}
                        className={`py-2 rounded-lg font-bold cursor-pointer border ${
                          invitePermission === 'anyone'
                            ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                            : 'bg-slate-900 text-slate-300 border-slate-700'
                        }`}
                      >
                        Anyone
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-violet-500 hover:bg-violet-400 text-slate-950 font-display font-extrabold text-sm tracking-wide cursor-pointer"
                >
                  CREATE {isPrivate ? 'PRIVATE' : 'PUBLIC'} LOBBY ({maxPlayers} PLAYERS MAX)
                </button>
              </form>

              <form
                onSubmit={handleJoinSubmit}
                className="p-5 rounded-xl bg-[#131d30] border border-slate-700/80 space-y-3"
              >
                <div className="font-display font-bold text-base text-sky-200 flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-sky-400" />
                  <span>Join via Invite Link, Lobby ID, or Code</span>
                </div>
                <p className="text-xs text-slate-400">
                  Paste a friend&apos;s invite link or 6-character code. If the lobby has reached its capacity, the server will respond with <strong className="text-rose-300">THIS LOBBY IS FULL</strong>.
                </p>
                <div className="flex gap-2">
                  <input
                    value={joinInput}
                    onChange={(e) => setJoinInput(e.target.value)}
                    placeholder="Paste invite link or code (e.g. A1B2C3)..."
                    className="flex-1 px-3.5 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white font-mono-num focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer"
                  >
                    Join Lobby
                  </button>
                </div>
              </form>
            </>
          ) : (
            /* MODE B: MANAGE ACTIVE LOBBY, INVITE LINK & HOST CONTROLS */
            <>
              <div className="p-4 rounded-xl bg-[#131d30] border border-slate-700/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono-num text-slate-400">
                      Lobby ID: <span className="text-slate-200">{lobby.id}</span> · Invite Code:{' '}
                      <span className="text-amber-300 font-bold">{lobby.code}</span>
                    </div>
                    <div className="text-xs text-slate-300 mt-0.5">
                      Capacity: <strong className="text-emerald-300">{lobby.playerCount}/{lobby.maxPlayers}</strong> · Invite Policy:{' '}
                      <strong className="text-violet-300">
                        {lobby.invitePermission === 'host_only' ? 'Host Only' : 'Anyone in Lobby'}
                      </strong>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => copyText(lobby.code, 'code')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      {copiedField === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedField === 'code' ? 'Copied Code' : 'Copy Code'}
                    </button>
                  </div>
                </div>

                {canShareInvite && inviteUrl && (
                  <div className="pt-2.5 border-t border-slate-800 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-violet-400" />
                      <span>Direct Invitation Link (Auto-Validates Capacity on Server)</span>
                    </div>
                    <div className="flex gap-2">
                      <input
                        readOnly
                        value={inviteUrl}
                        className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-sky-200 font-mono-num"
                      />
                      <button
                        onClick={() => copyText(inviteUrl, 'link')}
                        className="px-3 py-2 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedField === 'link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedField === 'link' ? 'Copied!' : 'Copy Link'}
                      </button>
                      <button
                        onClick={handleShareLink}
                        className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                        title="Share Invite Link"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Participant List & Host Controls */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Lobby Participants ({lobby.playerCount}/{lobby.maxPlayers})
                  </div>
                  {isHost && lobby.isPrivate && (
                    <button
                      onClick={() => {
                        onSend({ type: 'close_lobby' });
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-500/70 text-rose-200 text-xs font-bold cursor-pointer"
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>Close Private Lobby</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  {Array.from({ length: lobby.maxPlayers }, (_, slotIdx) => {
                    const p = snapshot?.players.find((pl) => pl.baseIndex === slotIdx);
                    const pIsHost = Boolean(p && lobby.hostPlayerId === p.playerId);
                    const isSelf = Boolean(p && p.playerId === currentPlayerId);
                    return (
                      <div
                        key={slotIdx}
                        className="p-3.5 rounded-xl bg-[#131d30] border border-slate-700/75 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-[10px] font-mono-num text-slate-400">
                            Base Plot #{slotIdx + 1}
                          </div>
                          {p ? (
                            <>
                              <div className="font-display font-bold text-sm text-white flex items-center gap-2">
                                <span>
                                  {p.name} {isSelf && <span className="text-amber-300 text-xs">(You)</span>}
                                </span>
                                {pIsHost && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-mono-num font-bold text-amber-300 bg-amber-950/70 border border-amber-500/50 px-1.5 py-0.5 rounded">
                                    <Crown className="w-3 h-3" />
                                    HOST
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono-num text-slate-400 mt-0.5">
                                <span className="text-emerald-400">+{formatMoney(p.incomePerSec)}/s</span>
                                {' · '}
                                {p.currentLevel === 52
                                  ? 'Final Boss Sanctum'
                                  : p.currentLevel === 51
                                  ? 'Finish Sanctuary'
                                  : p.currentLevel === 0
                                  ? 'Start Safe Area'
                                  : `Level ${p.currentLevel}/50`}
                              </div>
                            </>
                          ) : (
                            <div className="text-xs text-slate-500 mt-1">
                              Open player slot — share invite link or code {lobby.code}
                            </div>
                          )}
                        </div>

                        {p && isHost && !isSelf && (
                          <div className="flex items-center gap-1.5">
                            {lobby.isPrivate && (
                              <button
                                onClick={() =>
                                  onSend({ type: 'transfer_host', targetPlayerId: p.playerId })
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/60 text-amber-200 text-xs font-bold cursor-pointer"
                              >
                                Make Host
                              </button>
                            )}
                            <button
                              onClick={() =>
                                onSend({ type: 'kick_player', targetPlayerId: p.playerId })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-500/60 text-rose-200 text-xs font-bold cursor-pointer"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                              Kick
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
