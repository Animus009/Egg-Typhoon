/**
 * CrazyGames HTML5 SDK v3 Safe Integration Wrapper.
 * Works seamlessly on CrazyGames (environment: 'crazygames'), locally ('local'),
 * and degrades cleanly to a zero-error no-op on standalone hosts (Vercel / AI Studio / self-hosted).
 */

export interface CrazyGamesSettings {
  muteAudio?: boolean;
  disableChat?: boolean;
}

interface CrazyGamesAdCallbacks {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (error: unknown) => void;
}

interface CrazyGamesSDKv3 {
  environment?: 'crazygames' | 'local' | 'disabled';
  init: () => Promise<void>;
  game: {
    sdkGameLoadingStart?: () => void;
    sdkGameLoadingStop?: () => void;
    loadingStart?: () => void;
    loadingStop?: () => void;
    gameplayStart: () => void;
    gameplayStop: () => void;
    happytime: () => void;
    settings?: CrazyGamesSettings;
    addSettingsChangeListener?: (cb: (settings: CrazyGamesSettings) => void) => void;
    removeSettingsChangeListener?: (cb: (settings: CrazyGamesSettings) => void) => void;
    inviteLink?: (params: Record<string, string>) => string;
    getInviteParam?: (key: string) => string | null;
    inviteParams?: Record<string, string>;
    showInviteButton?: (params: Record<string, string>) => string | void;
    hideInviteButton?: () => void;
    isInstantMultiplayer?: boolean;
    updateRoom?: (data: {
      roomId?: string;
      isJoinable?: boolean;
      inviteParams?: Record<string, string>;
    }) => void;
    leftRoom?: () => void;
    addJoinRoomListener?: (cb: (data: Record<string, unknown>) => void) => void;
    removeJoinRoomListener?: (cb: (data: Record<string, unknown>) => void) => void;
  };
  ad?: {
    requestAd: (type: 'midgame' | 'rewarded', callbacks: CrazyGamesAdCallbacks) => void;
  };
  data?: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
    removeItem: (key: string) => void;
    clear: () => void;
  };
  user?: {
    getUser: () => Promise<{ username?: string; profilePictureUrl?: string } | null>;
    addAuthListener?: (cb: (user: { username?: string; profilePictureUrl?: string } | null) => void) => void;
    removeAuthListener?: (cb: (user: { username?: string; profilePictureUrl?: string } | null) => void) => void;
  };
}

declare global {
  interface Window {
    CrazyGames?: {
      SDK?: CrazyGamesSDKv3;
    };
  }
}

class CrazyGamesBridge {
  private initialized = false;
  private initPromise: Promise<boolean> | null = null;
  private activeEnv: string = 'disabled';
  private gameplayActive = false;
  private loadingStopped = false;
  private pendingInviteLinkParams: Record<string, string> | null = null;
  private pendingInviteButtonParams: Record<string, string> | null = null;
  private activeInviteKey: string | null = null;
  private pendingRoomData: {
    roomId?: string;
    isJoinable?: boolean;
    inviteParams?: Record<string, string>;
  } | null = null;
  private activeRoomKey: string | null = null;
  private inRoom = false;
  private joinRoomListeners = new Set<(params: Record<string, string>) => void>();
  private initReadyListeners = new Set<() => void>();
  private dataReadyListeners = new Set<() => void>();
  private userListeners = new Set<(user: { username?: string; profilePictureUrl?: string } | null) => void>();
  private currentUser: { username?: string; profilePictureUrl?: string } | null = null;
  private pendingDataWrites = new Map<string, string | null>();
  private muteListeners = new Set<(muted: boolean) => void>();
  private platformMuted = false;

  private getSdk(): CrazyGamesSDKv3 | null {
    if (typeof window === 'undefined') return null;
    return window.CrazyGames?.SDK ?? null;
  }

  public isActiveOnCrazyGames(): boolean {
    return this.initialized && this.activeEnv !== 'disabled';
  }

  public isProductionCrazyGames(): boolean {
    return this.initialized && this.activeEnv === 'crazygames';
  }

  public isCrazyGamesHost(): boolean {
    if (this.isActiveOnCrazyGames()) return true;
    if (typeof window === 'undefined') return false;
    const host = window.location.hostname.toLowerCase();
    const ref = (typeof document !== 'undefined' ? document.referrer : '').toLowerCase();
    return (
      host.endsWith('crazygames.com') ||
      host.endsWith('crazygames.dev') ||
      host.endsWith('1001juegos.com') ||
      host.includes('crazygames') ||
      ref.includes('crazygames.com') ||
      ref.includes('crazygames.dev') ||
      ref.includes('1001juegos.com')
    );
  }

  public onInitReady(cb: () => void): () => void {
    this.initReadyListeners.add(cb);
    if (this.isActiveOnCrazyGames()) {
      try {
        cb();
      } catch {
        // ignore
      }
    }
    return () => {
      this.initReadyListeners.delete(cb);
    };
  }

  public isPlatformMuted(): boolean {
    return this.platformMuted;
  }

  public onPlatformMuteChange(cb: (muted: boolean) => void): () => void {
    this.muteListeners.add(cb);
    cb(this.platformMuted);
    return () => {
      this.muteListeners.delete(cb);
    };
  }

  private setPlatformMuted(muted: boolean): void {
    const next = Boolean(muted);
    if (this.platformMuted === next) return;
    this.platformMuted = next;
    for (const cb of this.muteListeners) {
      try {
        cb(next);
      } catch {
        // ignore listener errors
      }
    }
  }

  public async init(): Promise<boolean> {
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      // Wait briefly if the external CrazyGames SDK v3 script is still finishing download
      let sdk = this.getSdk();
      if ((!sdk || typeof sdk.init !== 'function') && typeof window !== 'undefined') {
        for (let i = 0; i < 20; i++) {
          await new Promise((r) => window.setTimeout(r, 150));
          sdk = this.getSdk();
          if (sdk && typeof sdk.init === 'function') break;
        }
      }

      if (!sdk || typeof sdk.init !== 'function') {
        this.activeEnv = 'disabled';
        return false;
      }

      try {
        await sdk.init();
      } catch {
        // Outside CrazyGames (e.g. Vercel / preview domain), SDK v3 init throws in disabled env — silently ignore
        this.initialized = false;
        this.activeEnv = 'disabled';
        return false;
      }

      const env = sdk.environment ?? 'disabled';
      this.activeEnv = env;
      if (env === 'disabled') {
        this.initialized = false;
        return false;
      }
      this.initialized = true;

      // 1. Immediately honor CrazyGames platform muteAudio setting
      try {
        if (sdk.game?.settings?.muteAudio) {
          this.setPlatformMuted(true);
        }
        sdk.game?.addSettingsChangeListener?.((newSettings) => {
          if (typeof newSettings?.muteAudio === 'boolean') {
            this.setPlatformMuted(newSettings.muteAudio);
          }
        });
      } catch {
        // ignore settings listener error
      }

      // 2. Register official CrazyGames room-join listener directly on window.CrazyGames.SDK.game
      try {
        if (
          typeof window !== 'undefined' &&
          window.CrazyGames &&
          window.CrazyGames.SDK &&
          window.CrazyGames.SDK.game &&
          typeof window.CrazyGames.SDK.game.addJoinRoomListener === 'function'
        ) {
          window.CrazyGames.SDK.game.addJoinRoomListener((rawData) => {
            const params = this.normalizeJoinRoomData(rawData);
            if (Object.keys(params).length === 0) return;
            for (const cb of this.joinRoomListeners) {
              try {
                cb(params);
              } catch {
                // ignore listener errors
              }
            }
          });
        }
      } catch {
        // ignore join room listener error
      }

      // 3. Flush loading & gameplay lifecycle hooks
      try {
        if (!this.loadingStopped) {
          this.loadingStart();
        } else if (typeof window !== 'undefined' && window.CrazyGames && window.CrazyGames.SDK && window.CrazyGames.SDK.game) {
          if (typeof window.CrazyGames.SDK.game.loadingStop === 'function') {
            window.CrazyGames.SDK.game.loadingStop();
          } else if (typeof window.CrazyGames.SDK.game.sdkGameLoadingStop === 'function') {
            window.CrazyGames.SDK.game.sdkGameLoadingStop();
          }
        }
      } catch {
        // ignore loading hook error
      }

      if (this.gameplayActive) {
        try {
          if (window.CrazyGames && window.CrazyGames.SDK && window.CrazyGames.SDK.game) {
            window.CrazyGames.SDK.game.gameplayStart();
          }
        } catch {
          // ignore
        }
      }

      // 4. Flush queued multiplayer room, inviteLink, and showInviteButton calls directly on window.CrazyGames.SDK.game
      if (
        this.pendingRoomData &&
        window.CrazyGames &&
        window.CrazyGames.SDK &&
        window.CrazyGames.SDK.game &&
        typeof window.CrazyGames.SDK.game.updateRoom === 'function'
      ) {
        try {
          window.CrazyGames.SDK.game.updateRoom(this.pendingRoomData);
        } catch {
          // ignore
        }
      }
      if (
        this.pendingInviteLinkParams &&
        window.CrazyGames &&
        window.CrazyGames.SDK &&
        window.CrazyGames.SDK.game &&
        typeof window.CrazyGames.SDK.game.inviteLink === 'function'
      ) {
        try {
          window.CrazyGames.SDK.game.inviteLink(this.pendingInviteLinkParams);
        } catch {
          // ignore
        }
      }
      if (
        this.pendingInviteButtonParams &&
        window.CrazyGames &&
        window.CrazyGames.SDK &&
        window.CrazyGames.SDK.game &&
        typeof window.CrazyGames.SDK.game.showInviteButton === 'function'
      ) {
        try {
          Promise.resolve(
            window.CrazyGames.SDK.game.showInviteButton(this.pendingInviteButtonParams)
          ).catch(() => {});
        } catch {
          // ignore
        }
      }

      for (const cb of this.initReadyListeners) {
        try {
          cb();
        } catch {
          // ignore
        }
      }

      // 5. Sync CrazyGames Data Module cloud storage <-> local fallback & flush queued writes
      if (sdk.data) {
        const syncKeys = [
          'steal_the_eggs_local_profile_v1',
          'steal_eggs_player_id',
          'steal_eggs_player_name',
          'steal_the_eggs_audio_v2',
        ];
        for (const key of syncKeys) {
          try {
            const cloudVal = sdk.data.getItem(key);
            if (cloudVal !== null && cloudVal !== undefined) {
              try {
                window.localStorage.setItem(key, cloudVal);
              } catch {
                // ignore
              }
            }
          } catch {
            // ignore
          }
        }
        for (const [key, val] of this.pendingDataWrites.entries()) {
          try {
            if (val === null) sdk.data.removeItem(key);
            else sdk.data.setItem(key, val);
          } catch {
            // ignore
          }
        }
        this.pendingDataWrites.clear();
      }
      for (const cb of this.dataReadyListeners) {
        try {
          cb();
        } catch {
          // ignore
        }
      }

      // 6. Sync logged-in CrazyGames user profile & listen for in-session sign-in
      if (sdk.user) {
        const emitUser = (u: { username?: string; profilePictureUrl?: string } | null) => {
          this.currentUser = u;
          for (const cb of this.userListeners) {
            try {
              cb(u);
            } catch {
              // ignore
            }
          }
        };
        try {
          sdk.user.addAuthListener?.((u) => emitUser(u ?? null));
        } catch {
          // ignore
        }
        try {
          const initialUser = await sdk.user.getUser();
          if (initialUser) emitUser(initialUser);
        } catch {
          // ignore guest / disabled user module errors
        }
      }
      return true;
    })();

    return this.initPromise;
  }

  public loadingStart(): void {
    if (!this.isActiveOnCrazyGames()) return;
    try {
      const g = this.getSdk()?.game;
      if (typeof g?.loadingStart === 'function') g.loadingStart();
      else if (typeof g?.sdkGameLoadingStart === 'function') g.sdkGameLoadingStart();
    } catch {
      // ignore
    }
  }

  public loadingStop(): void {
    this.loadingStopped = true;
    if (!this.isActiveOnCrazyGames()) return;
    try {
      const g = this.getSdk()?.game;
      if (typeof g?.loadingStop === 'function') g.loadingStop();
      else if (typeof g?.sdkGameLoadingStop === 'function') g.sdkGameLoadingStop();
    } catch {
      // ignore
    }
  }

  public gameplayStart(): void {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    if (!this.isActiveOnCrazyGames()) return;
    try {
      this.getSdk()?.game?.gameplayStart?.();
    } catch {
      // ignore
    }
  }

  public gameplayStop(): void {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    if (!this.isActiveOnCrazyGames()) return;
    try {
      this.getSdk()?.game?.gameplayStop?.();
    } catch {
      // ignore
    }
  }

  public happytime(): void {
    if (!this.isActiveOnCrazyGames()) return;
    try {
      this.getSdk()?.game?.happytime?.();
    } catch {
      // ignore
    }
  }

  private normalizeJoinRoomData(raw: Record<string, unknown> | null | undefined): Record<string, string> {
    const out: Record<string, string> = {};
    if (!raw || typeof raw !== 'object') return out;
    const nested =
      raw.inviteParams && typeof raw.inviteParams === 'object'
        ? (raw.inviteParams as Record<string, unknown>)
        : null;
    if (nested) {
      for (const [k, v] of Object.entries(nested)) {
        if (typeof v === 'string' && v) out[k] = v;
      }
    }
    for (const [k, v] of Object.entries(raw)) {
      if (k === 'inviteParams') continue;
      if (typeof v === 'string' && v && !out[k]) out[k] = v;
    }
    if (!out.joinLobby && out.roomId) {
      out.joinLobby = out.roomId;
    }
    return out;
  }

  public onJoinRoom(cb: (params: Record<string, string>) => void): () => void {
    this.joinRoomListeners.add(cb);
    return () => {
      this.joinRoomListeners.delete(cb);
    };
  }

  public onDataReady(cb: () => void): () => void {
    this.dataReadyListeners.add(cb);
    if (this.isActiveOnCrazyGames()) {
      try {
        cb();
      } catch {
        // ignore
      }
    }
    return () => {
      this.dataReadyListeners.delete(cb);
    };
  }

  public onUserChange(
    cb: (user: { username?: string; profilePictureUrl?: string } | null) => void
  ): () => void {
    this.userListeners.add(cb);
    if (this.currentUser) {
      try {
        cb(this.currentUser);
      } catch {
        // ignore
      }
    }
    return () => {
      this.userListeners.delete(cb);
    };
  }

  public dataGetItem(key: string): string | null {
    if (this.isActiveOnCrazyGames()) {
      try {
        const sdkVal = this.getSdk()?.data?.getItem?.(key);
        if (typeof sdkVal === 'string') return sdkVal;
      } catch {
        // fallback to localStorage
      }
    }
    try {
      return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }

  public dataSetItem(key: string, value: string): void {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(key, value);
      }
    } catch {
      // ignore localStorage quota errors
    }
    if (this.isActiveOnCrazyGames()) {
      try {
        this.getSdk()?.data?.setItem?.(key, value);
        return;
      } catch {
        // ignore
      }
    } else if (!this.initialized) {
      this.pendingDataWrites.set(key, value);
    }
  }

  public dataRemoveItem(key: string): void {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(key);
      }
    } catch {
      // ignore
    }
    if (this.isActiveOnCrazyGames()) {
      try {
        this.getSdk()?.data?.removeItem?.(key);
      } catch {
        // ignore
      }
    } else if (!this.initialized) {
      this.pendingDataWrites.set(key, null);
    }
  }

  public getInviteParam(key: string): string | null {
    if (this.isActiveOnCrazyGames()) {
      try {
        const g = this.getSdk()?.game;
        const val = g?.getInviteParam?.(key);
        if (val) return val;
        const direct = g?.inviteParams?.[key];
        if (typeof direct === 'string' && direct) return direct;
      } catch {
        // fallback to URLSearchParams
      }
    }
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get(key);
    }
    return null;
  }

  public createInviteLink(params: Record<string, string>): string {
    this.pendingInviteLinkParams = params;
    if (
      this.isActiveOnCrazyGames() &&
      window.CrazyGames &&
      window.CrazyGames.SDK &&
      window.CrazyGames.SDK.game &&
      typeof window.CrazyGames.SDK.game.inviteLink === 'function'
    ) {
      try {
        const link = window.CrazyGames.SDK.game.inviteLink(params);
        if (link) return link;
      } catch {
        // fallback below
      }
    }
    if (typeof window === 'undefined') return '';
    const qs = new URLSearchParams(params).toString();
    return `${window.location.origin}${window.location.pathname}${qs ? `?${qs}` : ''}`;
  }

  public isInstantMultiplayer(): boolean {
    if (
      this.isActiveOnCrazyGames() &&
      window.CrazyGames &&
      window.CrazyGames.SDK &&
      window.CrazyGames.SDK.game
    ) {
      try {
        if (window.CrazyGames.SDK.game.isInstantMultiplayer === true) {
          return true;
        }
      } catch {
        // ignore
      }
    }
    if (typeof window !== 'undefined') {
      const val = new URLSearchParams(window.location.search).get('instantJoin');
      return val === 'true' || val === '1';
    }
    return false;
  }

  public updateRoom(data: {
    roomId?: string;
    isJoinable?: boolean;
    inviteParams?: Record<string, string>;
  }): void {
    const key = JSON.stringify(data);
    if (this.activeRoomKey === key) return;
    this.activeRoomKey = key;
    this.pendingRoomData = data;
    this.inRoom = true;
    if (
      !this.isActiveOnCrazyGames() ||
      !window.CrazyGames ||
      !window.CrazyGames.SDK ||
      !window.CrazyGames.SDK.game ||
      typeof window.CrazyGames.SDK.game.updateRoom !== 'function'
    ) {
      return;
    }
    try {
      window.CrazyGames.SDK.game.updateRoom(data);
    } catch {
      // ignore
    }
  }

  public leftRoom(): void {
    if (!this.inRoom && this.activeRoomKey === null) return;
    this.inRoom = false;
    this.activeRoomKey = null;
    this.pendingRoomData = null;
    if (
      !this.isActiveOnCrazyGames() ||
      !window.CrazyGames ||
      !window.CrazyGames.SDK ||
      !window.CrazyGames.SDK.game ||
      typeof window.CrazyGames.SDK.game.leftRoom !== 'function'
    ) {
      return;
    }
    try {
      window.CrazyGames.SDK.game.leftRoom();
    } catch {
      // ignore
    }
  }

  public showInviteButton(params: Record<string, string>): void {
    const key = JSON.stringify(params);
    if (this.activeInviteKey === key) return;
    this.activeInviteKey = key;
    this.pendingInviteButtonParams = params;
    if (
      !this.isActiveOnCrazyGames() ||
      !window.CrazyGames ||
      !window.CrazyGames.SDK ||
      !window.CrazyGames.SDK.game ||
      typeof window.CrazyGames.SDK.game.showInviteButton !== 'function'
    ) {
      return;
    }
    try {
      Promise.resolve(window.CrazyGames.SDK.game.showInviteButton(params)).catch(() => {});
    } catch {
      // ignore
    }
  }

  public hideInviteButton(): void {
    if (this.activeInviteKey === null && this.pendingInviteButtonParams === null) return;
    this.activeInviteKey = null;
    this.pendingInviteButtonParams = null;
    this.pendingInviteLinkParams = null;
    if (
      !this.isActiveOnCrazyGames() ||
      !window.CrazyGames ||
      !window.CrazyGames.SDK ||
      !window.CrazyGames.SDK.game ||
      typeof window.CrazyGames.SDK.game.hideInviteButton !== 'function'
    ) {
      return;
    }
    try {
      window.CrazyGames.SDK.game.hideInviteButton();
    } catch {
      // ignore
    }
  }

  public requestAd(
    type: 'midgame' | 'rewarded',
    hooks: {
      onPauseForAd: () => void;
      onResumeAfterAd: () => void;
      onReward?: () => void;
    }
  ): void {
    if (!this.isActiveOnCrazyGames() || !this.getSdk()?.ad?.requestAd) {
      hooks.onResumeAfterAd();
      return;
    }
    try {
      this.getSdk()!.ad!.requestAd(type, {
        adStarted: () => {
          this.gameplayStop();
          hooks.onPauseForAd();
        },
        adFinished: () => {
          hooks.onResumeAfterAd();
          if (type === 'rewarded') hooks.onReward?.();
        },
        adError: () => {
          hooks.onResumeAfterAd();
        },
      });
    } catch {
      hooks.onResumeAfterAd();
    }
  }
}

export const crazyGames = new CrazyGamesBridge();
