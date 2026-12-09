import type { ClientMessage, ServerMessage } from '../shared/types.ts';
import { crazyGames } from './crazyGames.ts';
import type { LocalSoloArenaHost } from './localArenaHost.ts';

export type ConnectionMode = 'connecting' | 'ws' | 'http' | 'cloud' | 'local';

const SERVER_URL_STORAGE_KEY = 'steal_eggs_server_url';

function normalizeBaseUrl(raw: string | undefined | null): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) || /^wss?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    if (
      parsed.protocol !== 'http:' &&
      parsed.protocol !== 'https:' &&
      parsed.protocol !== 'ws:' &&
      parsed.protocol !== 'wss:'
    ) {
      return null;
    }
    const httpProto = parsed.protocol === 'wss:' || parsed.protocol === 'https:' ? 'https:' : 'http:';
    const cleanPath = parsed.pathname.replace(/\/+(ws|api\/.*)?$/i, '').replace(/\/+$/, '');
    return `${httpProto}//${parsed.host}${cleanPath}`;
  } catch {
    return null;
  }
}

export function getSavedServerUrl(): string {
  try {
    return localStorage.getItem(SERVER_URL_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveServerUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) {
    try {
      localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    } catch {
      // ignore
    }
    return null;
  }
  const normalized = normalizeBaseUrl(trimmed);
  if (!normalized) return null;
  try {
    localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
  } catch {
    // ignore
  }
  return normalized;
}

function resolveHttpBase(customOverride?: string): string {
  const fromOverride = normalizeBaseUrl(customOverride);
  if (fromOverride) return fromOverride;

  const fromStorage = normalizeBaseUrl(getSavedServerUrl());
  if (fromStorage) return fromStorage;

  const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_SERVER_URL;
  const fromEnv = normalizeBaseUrl(envUrl);
  if (fromEnv) return fromEnv;

  return window.location.origin;
}

function httpBaseToWsUrl(httpBase: string): string {
  const wsBase = httpBase.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
  return `${wsBase}/ws`;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private httpBase: string;
  private wsUrl: string;
  private playerId: string;
  private playerName: string;
  private mode: ConnectionMode = 'connecting';
  private closedManually = false;
  private generation = 0;

  private connectTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private wsFailures = 0;

  // HTTP Realtime fallback state
  private httpSessionId: string | null = null;
  private httpPollTimer: number | null = null;
  private httpFlushTimer: number | null = null;
  private httpOutbox: ClientMessage[] = [];
  private httpInFlight = false;
  private inLobbyActive = false;

  // Lazy-loaded static-host Cloud Multiplayer + Solo Arena host
  private localHost: LocalSoloArenaHost | null = null;
  private cloudUser: { uid: string; email: string | null } | null = null;

  private onMessage: (msg: ServerMessage) => void;
  private onConnectionChange: (connected: boolean) => void;
  private onModeChange?: (mode: ConnectionMode) => void;

  constructor(opts: {
    playerId: string;
    playerName: string;
    onMessage: (msg: ServerMessage) => void;
    onConnectionChange: (connected: boolean) => void;
    onModeChange?: (mode: ConnectionMode) => void;
  }) {
    this.playerId = opts.playerId;
    this.playerName = opts.playerName;
    this.onMessage = opts.onMessage;
    this.onConnectionChange = opts.onConnectionChange;
    this.onModeChange = opts.onModeChange;

    this.httpBase = resolveHttpBase();
    this.wsUrl = httpBaseToWsUrl(this.httpBase);
    this.startConnectionAttempt();
  }

  public setPlayerName(name: string): void {
    this.playerName = name;
  }

  public getMode(): ConnectionMode {
    return this.mode;
  }

  public getActiveServerBase(): string {
    return this.httpBase;
  }

  public getLocalHost(): LocalSoloArenaHost | null {
    return this.localHost;
  }

  public setCloudUser(uid: string | null, email: string | null): void {
    this.cloudUser = uid ? { uid, email } : null;
    if (this.localHost) {
      this.localHost.setCloudUser(uid, email);
      if (this.mode === 'local' && uid) {
        this.setMode('cloud');
      } else if (this.mode === 'cloud' && !uid) {
        this.setMode('local');
      }
    }
  }

  public reconnectWithServerUrl(customUrl?: string): void {
    if (typeof customUrl === 'string') {
      saveServerUrl(customUrl);
    }
    this.teardownTransports();
    this.httpBase = resolveHttpBase(customUrl);
    this.wsUrl = httpBaseToWsUrl(this.httpBase);
    this.wsFailures = 0;
    this.setMode('connecting');
    this.onConnectionChange(false);
    this.startConnectionAttempt();
  }

  private setMode(next: ConnectionMode): void {
    this.mode = next;
    this.onModeChange?.(next);
  }

  private emitIncoming(msg: ServerMessage): void {
    if (msg.type === 'lobby_joined') this.inLobbyActive = true;
    if (msg.type === 'lobby_left') this.inLobbyActive = false;
    this.onMessage(msg);
  }

  private clearTimers(): void {
    if (this.connectTimer !== null) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.httpPollTimer !== null) {
      clearTimeout(this.httpPollTimer);
      this.httpPollTimer = null;
    }
    if (this.httpFlushTimer !== null) {
      clearTimeout(this.httpFlushTimer);
      this.httpFlushTimer = null;
    }
  }

  private teardownTransports(): void {
    this.generation++;
    this.clearTimers();

    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    if (this.httpSessionId) {
      const sid = this.httpSessionId;
      const base = this.httpBase;
      this.httpSessionId = null;
      this.httpOutbox = [];
      this.httpInFlight = false;
      fetch(`${base}/api/rt/disconnect`, {
        method: 'POST',
        headers: { 'X-RT-Session': sid },
      }).catch(() => {});
    }

    if (this.localHost) {
      this.localHost.dispose();
      this.localHost = null;
    }
  }

  private startConnectionAttempt(): void {
    if (this.closedManually) return;
    const gen = ++this.generation;
    this.clearTimers();

    // On CrazyGames static CDN hosts (without an explicit custom backend URL), skip /ws and /api/health probes
    // so zero 404 "Missing resource" warnings occur in CrazyGames QA and gameplay starts instantaneously.
    if (
      typeof window !== 'undefined' &&
      this.httpBase === window.location.origin &&
      crazyGames.isCrazyGamesHost()
    ) {
      void this.activateLocalSoloFallback(gen);
      return;
    }

    try {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      let opened = false;
      let settled = false;

      const failBeforeOpen = () => {
        if (settled || this.closedManually || gen !== this.generation) return;
        settled = true;
        if (this.connectTimer !== null) {
          clearTimeout(this.connectTimer);
          this.connectTimer = null;
        }
        try {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onclose = null;
          ws.onerror = null;
          ws.close();
        } catch {
          // ignore
        }
        if (this.ws === ws) this.ws = null;
        void this.probeHttpOrFallback(gen);
      };

      // Crisp 2.2s WS handshake timeout so hosted proxies / static deploys never hang on "Connecting..."
      this.connectTimer = window.setTimeout(failBeforeOpen, 2200);

      ws.onopen = () => {
        if (this.closedManually || gen !== this.generation) {
          ws.close();
          return;
        }
        opened = true;
        settled = true;
        this.wsFailures = 0;
        if (this.connectTimer !== null) {
          clearTimeout(this.connectTimer);
          this.connectTimer = null;
        }
        this.setMode('ws');
        this.onConnectionChange(true);
        this.send({
          type: 'hello',
          playerId: this.playerId,
          name: this.playerName,
        });
      };

      ws.onmessage = (evt) => {
        if (gen !== this.generation) return;
        try {
          const parsed = JSON.parse(String(evt.data)) as ServerMessage;
          this.emitIncoming(parsed);
        } catch {
          // ignore malformed payload
        }
      };

      ws.onclose = () => {
        if (gen !== this.generation) return;
        if (!opened) {
          failBeforeOpen();
          return;
        }
        this.ws = null;
        this.onConnectionChange(false);
        this.setMode('connecting');
        if (!this.closedManually) {
          this.wsFailures++;
          if (this.wsFailures <= 2) {
            this.reconnectTimer = window.setTimeout(() => this.startConnectionAttempt(), 1200);
          } else {
            void this.probeHttpOrFallback(gen);
          }
        }
      };

      ws.onerror = () => {
        if (!opened) {
          failBeforeOpen();
        } else {
          ws.close();
        }
      };
    } catch {
      void this.probeHttpOrFallback(gen);
    }
  }

  private async probeHttpOrFallback(gen: number): Promise<void> {
    if (this.closedManually || gen !== this.generation) return;

    // Stage 2: Check if authoritative game server is reachable over HTTPS (/api/health + /api/rt/*)
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${this.httpBase}/api/health`, {
        method: 'GET',
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = (await res.json().catch(() => null)) as { ok?: boolean } | null;
        if (data?.ok && !this.closedManually && gen === this.generation) {
          const connectedHttp = await this.connectHttpRealtime(gen);
          if (connectedHttp) return;
        }
      }
    } catch {
      // Backend HTTP server unreachable (e.g. static Vercel/Netlify deploy)
    }

    // Stage 3: Static-only host detected — immediately activate lazy-loaded Solo Arena so the game is 100% playable!
    await this.activateLocalSoloFallback(gen);
  }

  private async connectHttpRealtime(gen: number): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`${this.httpBase}/api/rt/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!res.ok) return false;
      const data = (await res.json()) as { ok?: boolean; sessionId?: string };
      if (!data.ok || !data.sessionId || this.closedManually || gen !== this.generation) {
        return false;
      }

      this.httpSessionId = data.sessionId;
      this.httpOutbox = [];
      this.setMode('http');
      this.onConnectionChange(true);

      this.send({
        type: 'hello',
        playerId: this.playerId,
        name: this.playerName,
      });
      this.scheduleHttpPoll(gen, 120);
      return true;
    } catch {
      return false;
    }
  }

  private scheduleHttpPoll(gen: number, delayMs?: number): void {
    if (this.closedManually || gen !== this.generation || this.mode !== 'http' || !this.httpSessionId) {
      return;
    }
    if (this.httpPollTimer !== null) clearTimeout(this.httpPollTimer);
    const wait = delayMs ?? (this.inLobbyActive ? 110 : 1200);
    this.httpPollTimer = window.setTimeout(() => {
      void this.pollHttpRealtime(gen);
    }, wait);
  }

  private async pollHttpRealtime(gen: number): Promise<void> {
    if (this.closedManually || gen !== this.generation || this.mode !== 'http' || !this.httpSessionId) {
      return;
    }
    try {
      const res = await fetch(`${this.httpBase}/api/rt/poll`, {
        method: 'GET',
        headers: { 'X-RT-Session': this.httpSessionId },
        cache: 'no-store',
      });
      if (gen !== this.generation) return;
      if (res.status === 401) {
        // Session expired — transparently reconnect
        this.httpSessionId = null;
        this.onConnectionChange(false);
        this.setMode('connecting');
        this.startConnectionAttempt();
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; messages?: ServerMessage[] };
        if (Array.isArray(data.messages)) {
          for (const m of data.messages) this.emitIncoming(m);
        }
      }
      this.scheduleHttpPoll(gen);
    } catch {
      if (gen !== this.generation) return;
      this.scheduleHttpPoll(gen, 1200);
    }
  }

  private flushHttpOutbox(): void {
    if (this.httpInFlight || this.httpOutbox.length === 0 || !this.httpSessionId || this.mode !== 'http') {
      return;
    }
    const gen = this.generation;
    const sid = this.httpSessionId;
    const batch = this.httpOutbox.splice(0, 16);
    this.httpInFlight = true;

    fetch(`${this.httpBase}/api/rt/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-RT-Session': sid,
      },
      body: JSON.stringify({ messages: batch }),
    })
      .then(async (res) => {
        if (gen !== this.generation) return;
        if (res.status === 401) {
          this.httpSessionId = null;
          this.onConnectionChange(false);
          this.setMode('connecting');
          this.startConnectionAttempt();
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as { ok?: boolean; messages?: ServerMessage[] };
          if (Array.isArray(data.messages)) {
            for (const m of data.messages) this.emitIncoming(m);
          }
        }
      })
      .catch(() => {
        // Retry on next poll/send
      })
      .finally(() => {
        this.httpInFlight = false;
        if (gen === this.generation && this.httpOutbox.length > 0 && this.mode === 'http') {
          this.flushHttpOutbox();
        }
      });
  }

  private async activateLocalSoloFallback(gen: number): Promise<void> {
    if (this.closedManually || gen !== this.generation) return;
    try {
      const { LocalSoloArenaHost: HostCtor } = await import('./localArenaHost.ts');
      if (this.closedManually || gen !== this.generation) return;
      this.localHost = new HostCtor((msg) => {
        if (gen === this.generation) {
          this.emitIncoming(msg);
        }
      });
      if (this.cloudUser) {
        this.localHost.setCloudUser(this.cloudUser.uid, this.cloudUser.email);
        this.setMode('cloud');
      } else {
        this.setMode('local');
      }
      this.onConnectionChange(true);
      this.localHost.handleMessage({
        type: 'hello',
        playerId: this.playerId,
        name: this.playerName,
      });
    } catch {
      this.onConnectionChange(false);
    }
  }

  public send(msg: ClientMessage): void {
    if (this.mode === 'ws') {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(msg));
      }
      return;
    }

    if (this.mode === 'http' && this.httpSessionId) {
      // Collapse queued 'move' packets so only latest player position is sent
      if (msg.type === 'move') {
        const idx = this.httpOutbox.findIndex((m) => m.type === 'move');
        if (idx >= 0) {
          this.httpOutbox[idx] = msg;
        } else {
          this.httpOutbox.push(msg);
        }
      } else {
        this.httpOutbox.push(msg);
      }

      if (msg.type !== 'move') {
        this.flushHttpOutbox();
      } else if (this.httpFlushTimer === null) {
        this.httpFlushTimer = window.setTimeout(() => {
          this.httpFlushTimer = null;
          this.flushHttpOutbox();
        }, 70);
      }
      return;
    }

    if ((this.mode === 'local' || this.mode === 'cloud') && this.localHost) {
      this.localHost.handleMessage(msg);
    }
  }

  public dispose(): void {
    this.closedManually = true;
    this.teardownTransports();
  }
}

export function getOrCreateLocalPlayerId(): string {
  try {
    const existing = crazyGames.dataGetItem('steal_eggs_player_id');
    if (existing && existing.length >= 6) return existing;
    const fresh = `egg_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    crazyGames.dataSetItem('steal_eggs_player_id', fresh);
    return fresh;
  } catch {
    return `egg_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function getSavedPlayerName(): string {
  try {
    return crazyGames.dataGetItem('steal_eggs_player_name') || '';
  } catch {
    return '';
  }
}

export function savePlayerName(name: string): void {
  try {
    crazyGames.dataSetItem('steal_eggs_player_name', name);
  } catch {
    // ignore
  }
}
