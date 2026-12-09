import type { EggSize, Rarity } from '../shared/format.ts';

// Exact 8 uploaded audio filenames loaded from public/audio/ (never renamed or replaced)
export const REQUIRED_AUDIO_FILES = {
  buy: 'buy sound.mp3',
  eggCrack: 'egg crack.mp3',
  treadmill: 'tredmill.mp3',
  bossHit: 'hit sound boss.mp3',
  runningRoar: 'running roar.mp3',
  roar: 'roar.mp3',
  bossRunning: 'boss runing.mp3',
  stealEgg: 'steal egg.mp3',
} as const;

// Uploaded background music track (toggleable on/off by the player)
export const BGM_AUDIO_FILE = 'background_music.mp3';

export type AudioTrackKey = keyof typeof REQUIRED_AUDIO_FILES;

const ALL_TRACK_KEYS = Object.keys(REQUIRED_AUDIO_FILES) as AudioTrackKey[];

export interface AudioSettings {
  muted: boolean;
  bgmEnabled: boolean; // Toggle background music song on/off independently of SFX
  musicVolume: number; // 0..1 (BGM song & loops)
  sfxVolume: number; // 0..1 (one-shots: steal egg, roar, hit sound boss, egg crack, buy sound)
}

const STORAGE_KEY = 'steal_eggs_audio_settings_v1';

function getAudioUrl(filename: string): string {
  return `./audio/${encodeURIComponent(filename)}`;
}

function loadSavedSettings(): AudioSettings {
  const defaults: AudioSettings = {
    muted: false,
    bgmEnabled: true,
    musicVolume: 0.65,
    sfxVolume: 0.85,
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      muted: Boolean(parsed.muted),
      bgmEnabled: typeof parsed.bgmEnabled === 'boolean' ? parsed.bgmEnabled : defaults.bgmEnabled,
      musicVolume:
        typeof parsed.musicVolume === 'number' && Number.isFinite(parsed.musicVolume)
          ? Math.max(0, Math.min(1, parsed.musicVolume))
          : defaults.musicVolume,
      sfxVolume:
        typeof parsed.sfxVolume === 'number' && Number.isFinite(parsed.sfxVolume)
          ? Math.max(0, Math.min(1, parsed.sfxVolume))
          : defaults.sfxVolume,
    };
  } catch {
    return defaults;
  }
}

function saveSettings(settings: AudioSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

interface ActiveOneShotHandle {
  stop: () => void;
}

interface LoopChannel {
  key: AudioTrackKey;
  active: boolean;
  baseWeight: number;
  currentFade: number;
  // Web Audio nodes (primary, iframe-safe, zero-gap looping)
  source: AudioBufferSourceNode | null;
  gain: GainNode | null;
  // HTMLAudioElement fallback (used only while Web Audio buffer is still decoding or if unavailable)
  fallbackAudio: HTMLAudioElement | null;
}

class SoundEngine {
  private settings: AudioSettings = loadSavedSettings();
  private platformMuted = false;
  private unlocked = false;

  // Web Audio pipeline
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rawBytes = new Map<AudioTrackKey, ArrayBuffer>();
  private fetchPromises = new Map<AudioTrackKey, Promise<ArrayBuffer | null>>();
  private decodedBuffers = new Map<AudioTrackKey, AudioBuffer>();
  private decodingKeys = new Set<AudioTrackKey>();

  // One-shot tracking & cooldowns
  private lastPlayedAt = new Map<AudioTrackKey, number>();
  private activeOneShots = new Map<AudioTrackKey, ActiveOneShotHandle[]>();

  private bossRunLoop: LoopChannel = {
    key: 'bossRunning',
    active: false,
    baseWeight: 0.9,
    currentFade: 0,
    source: null,
    gain: null,
    fallbackAudio: null,
  };
  private runningRoarLoop: LoopChannel = {
    key: 'runningRoar',
    active: false,
    baseWeight: 0.65,
    currentFade: 0,
    source: null,
    gain: null,
    fallbackAudio: null,
  };
  private treadmillLoop: LoopChannel = {
    key: 'treadmill',
    active: false,
    baseWeight: 0.78,
    currentFade: 0,
    source: null,
    gain: null,
    fallbackAudio: null,
  };

  private chaseActive = false;
  private treadmillActive = false;

  // Dedicated streaming Background Music channel (user-toggleable on/off)
  private bgmAudio: HTMLAudioElement | null = null;
  private bgmDuck = 1; // 1.0 normal -> 0.42 during boss chase so roars stay crisp
  private bgmFade = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      // Eagerly prefetch all 8 MP3 binary buffers in parallel so decoding is instant on first gesture
      this.prefetchAllBytes();

      const unlockHandler = () => {
        this.unlockAudio();
      };
      window.addEventListener('pointerdown', unlockHandler, { passive: true });
      window.addEventListener('keydown', unlockHandler, { passive: true });
      window.addEventListener('touchstart', unlockHandler, { passive: true });
      window.addEventListener('click', unlockHandler, { passive: true });
    }
  }

  private getAudioContextClass(): (typeof AudioContext) | null {
    if (typeof window === 'undefined') return null;
    const w = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    return w.AudioContext ?? w.webkitAudioContext ?? null;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor = this.getAudioContextClass();
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.isEffectivelyMuted() ? 0 : 1;
        this.masterGain.connect(this.ctx.destination);
      } catch {
        this.ctx = null;
        this.masterGain = null;
        return null;
      }
    }
    return this.ctx;
  }

  private prefetchAllBytes(): void {
    for (const key of ALL_TRACK_KEYS) {
      void this.ensureBytesFetched(key);
    }
  }

  private ensureBytesFetched(key: AudioTrackKey): Promise<ArrayBuffer | null> {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') {
      return Promise.resolve(null);
    }
    const existing = this.rawBytes.get(key);
    if (existing) return Promise.resolve(existing);

    const inflight = this.fetchPromises.get(key);
    if (inflight) return inflight;

    const url = getAudioUrl(REQUIRED_AUDIO_FILES[key]);
    const p = fetch(url, { cache: 'force-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (buf.byteLength > 0) {
          this.rawBytes.set(key, buf);
          if (this.ctx) {
            void this.decodeTrack(key);
          }
          return buf;
        }
        return null;
      })
      .catch(() => {
        // Never permanently blacklist — allow future retry if transient network blip occurred
        return null;
      })
      .finally(() => {
        this.fetchPromises.delete(key);
      });

    this.fetchPromises.set(key, p);
    return p;
  }

  private async decodeTrack(key: AudioTrackKey): Promise<AudioBuffer | null> {
    const existing = this.decodedBuffers.get(key);
    if (existing) return existing;
    const ctx = this.ctx;
    if (!ctx) return null;
    if (this.decodingKeys.has(key)) return null;

    this.decodingKeys.add(key);
    try {
      const bytes = await this.ensureBytesFetched(key);
      if (!bytes || !this.ctx) return null;
      // Copy slice because decodeAudioData detaches the passed ArrayBuffer
      const copy = bytes.slice(0);
      const decoded = await this.ctx.decodeAudioData(copy);
      this.decodedBuffers.set(key, decoded);
      // If a loop channel using this track is already active, upgrade it immediately to Web Audio
      this.syncLoopPlayback();
      return decoded;
    } catch {
      return null;
    } finally {
      this.decodingKeys.delete(key);
    }
  }

  private decodeAllTracks(): void {
    for (const key of ALL_TRACK_KEYS) {
      if (!this.decodedBuffers.has(key)) {
        void this.decodeTrack(key);
      }
    }
  }

  public unlockAudio(): void {
    if (typeof window === 'undefined') return;
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      if (this.masterGain) {
        this.masterGain.gain.value = this.isEffectivelyMuted() ? 0 : 1;
      }
      this.decodeAllTracks();
    }
    this.syncLoopPlayback();
    this.syncBgmPlayback();
  }

  public getSettings(): AudioSettings {
    return { ...this.settings, muted: this.isEffectivelyMuted() };
  }

  private isEffectivelyMuted(): boolean {
    return this.settings.muted || this.platformMuted;
  }

  public isMuted(): boolean {
    return this.isEffectivelyMuted();
  }

  public setPlatformMute(muted: boolean): void {
    this.platformMuted = Boolean(muted);
    const effective = this.isEffectivelyMuted();
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(effective ? 0 : 1, this.ctx.currentTime, 0.015);
    }
    this.applyLoopVolumes();
    if (effective) {
      this.stopAllOneShots();
      this.pauseBgm();
    } else {
      this.syncLoopPlayback();
      this.syncBgmPlayback();
    }
  }

  public setMuted(m: boolean): void {
    this.settings.muted = m;
    saveSettings(this.settings);
    const effective = this.isEffectivelyMuted();
    if (!effective) {
      this.unlockAudio();
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(effective ? 0 : 1, this.ctx.currentTime, 0.015);
    }
    this.applyLoopVolumes();
    if (effective) {
      this.stopAllOneShots();
      this.pauseBgm();
    } else {
      this.syncLoopPlayback();
      this.syncBgmPlayback();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.settings.muted);
    return this.settings.muted;
  }

  public isBgmEnabled(): boolean {
    return this.settings.bgmEnabled;
  }

  public setBgmEnabled(enabled: boolean): void {
    this.settings.bgmEnabled = enabled;
    saveSettings(this.settings);
    if (enabled) {
      this.unlockAudio();
      this.syncBgmPlayback();
    } else {
      this.pauseBgm();
    }
  }

  public toggleBgm(): boolean {
    const next = !this.settings.bgmEnabled;
    if (next && this.settings.muted) {
      this.settings.muted = false;
    }
    this.setBgmEnabled(next);
    return this.settings.bgmEnabled;
  }

  public setMusicVolume(vol: number): void {
    this.settings.musicVolume = Math.max(0, Math.min(1, vol));
    saveSettings(this.settings);
    this.unlockAudio();
    this.applyLoopVolumes();
    this.syncLoopPlayback();
    this.syncBgmPlayback();
  }

  public setSfxVolume(vol: number): void {
    this.settings.sfxVolume = Math.max(0, Math.min(1, vol));
    saveSettings(this.settings);
    this.unlockAudio();
  }

  private ensureBgmElement(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.bgmAudio) {
      const el = new Audio(getAudioUrl(BGM_AUDIO_FILE));
      el.loop = true;
      el.preload = 'auto';
      el.setAttribute('playsinline', 'true');
      el.volume = 0;
      this.bgmAudio = el;
    }
    return this.bgmAudio;
  }

  private getTargetBgmVolume(): number {
    if (this.isEffectivelyMuted() || !this.settings.bgmEnabled || this.settings.musicVolume <= 0.001) {
      return 0;
    }
    return Math.max(0, Math.min(1, this.settings.musicVolume * 0.48 * this.bgmDuck * this.bgmFade));
  }

  private pauseBgm(): void {
    this.bgmFade = 0;
    if (this.bgmAudio) {
      try {
        this.bgmAudio.volume = 0;
        if (!this.bgmAudio.paused) {
          this.bgmAudio.pause();
        }
      } catch {
        // Ignore
      }
    }
  }

  private syncBgmPlayback(): void {
    if (!this.unlocked) return;
    const shouldPlay =
      this.settings.bgmEnabled && !this.isEffectivelyMuted() && this.settings.musicVolume > 0.001;
    if (!shouldPlay) {
      this.pauseBgm();
      return;
    }
    const el = this.ensureBgmElement();
    if (!el) return;
    if (this.bgmFade < 0.08) this.bgmFade = 0.08;
    el.volume = this.getTargetBgmVolume();
    if (el.paused) {
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    }
  }

  private stopAllOneShots(): void {
    for (const list of this.activeOneShots.values()) {
      for (const h of list) {
        try {
          h.stop();
        } catch {
          // Ignore
        }
      }
    }
    this.activeOneShots.clear();
  }

  private registerOneShot(key: AudioTrackKey, handle: ActiveOneShotHandle, maxConcurrent: number): void {
    const list = this.activeOneShots.get(key) ?? [];
    while (list.length >= maxConcurrent) {
      const oldest = list.shift();
      if (oldest) {
        try {
          oldest.stop();
        } catch {
          // Ignore
        }
      }
    }
    list.push(handle);
    this.activeOneShots.set(key, list);
  }

  private unregisterOneShot(key: AudioTrackKey, handle: ActiveOneShotHandle): void {
    const list = this.activeOneShots.get(key);
    if (!list) return;
    const filtered = list.filter((x) => x !== handle);
    if (filtered.length === 0) {
      this.activeOneShots.delete(key);
    } else {
      this.activeOneShots.set(key, filtered);
    }
  }

  private playOneShot(
    key: AudioTrackKey,
    opts?: { cooldownMs?: number; volumeWeight?: number; maxConcurrent?: number }
  ): void {
    if (this.isEffectivelyMuted() || this.settings.sfxVolume <= 0.001) return;
    if (typeof window === 'undefined') return;

    const now = performance.now();
    const cooldownMs = opts?.cooldownMs ?? 140;
    const prev = this.lastPlayedAt.get(key) ?? 0;
    if (now - prev < cooldownMs) return;
    this.lastPlayedAt.set(key, now);

    const maxConcurrent = opts?.maxConcurrent ?? 2;
    const weight = opts?.volumeWeight ?? 1.0;
    const targetVol = Math.max(0, Math.min(1, this.settings.sfxVolume * weight));

    // Attempt Web Audio API playback first (zero latency, reliable inside iframes)
    const ctx = this.ensureContext();
    if (ctx && this.masterGain) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const buffer = this.decodedBuffers.get(key);
      if (buffer) {
        try {
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          const gain = ctx.createGain();
          gain.gain.value = targetVol;
          src.connect(gain);
          gain.connect(this.masterGain);

          const handle: ActiveOneShotHandle = {
            stop: () => {
              try {
                src.stop();
              } catch {
                // Already stopped
              }
              try {
                src.disconnect();
                gain.disconnect();
              } catch {
                // Ignore
              }
            },
          };

          this.registerOneShot(key, handle, maxConcurrent);
          src.onended = () => {
            this.unregisterOneShot(key, handle);
            try {
              src.disconnect();
              gain.disconnect();
            } catch {
              // Ignore
            }
          };
          src.start(0);
          return;
        } catch {
          // Fall through to HTMLAudioElement fallback
        }
      } else {
        // Trigger decode in background for next call
        void this.decodeTrack(key);
      }
    }

    // Clean HTMLAudioElement fallback (fresh Audio instance — never broken cloneNode)
    if (typeof Audio === 'undefined') return;
    try {
      const el = new Audio(getAudioUrl(REQUIRED_AUDIO_FILES[key]));
      el.preload = 'auto';
      el.setAttribute('playsinline', 'true');
      el.volume = targetVol;

      const handle: ActiveOneShotHandle = {
        stop: () => {
          try {
            el.pause();
            el.currentTime = 0;
          } catch {
            // Ignore
          }
        },
      };

      this.registerOneShot(key, handle, maxConcurrent);
      el.addEventListener(
        'ended',
        () => {
          this.unregisterOneShot(key, handle);
        },
        { once: true }
      );
      el.addEventListener(
        'error',
        () => {
          this.unregisterOneShot(key, handle);
        },
        { once: true }
      );

      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          this.unregisterOneShot(key, handle);
        });
      }
    } catch {
      // Ignore audio element errors
    }
  }

  private getLoopChannels(): LoopChannel[] {
    return [this.bossRunLoop, this.runningRoarLoop, this.treadmillLoop];
  }

  private stopWebAudioLoop(ch: LoopChannel): void {
    if (ch.source) {
      try {
        ch.source.stop();
      } catch {
        // Ignore
      }
      try {
        ch.source.disconnect();
      } catch {
        // Ignore
      }
      ch.source = null;
    }
  }

  private stopFallbackLoop(ch: LoopChannel): void {
    if (ch.fallbackAudio && !ch.fallbackAudio.paused) {
      try {
        ch.fallbackAudio.pause();
        ch.fallbackAudio.currentTime = 0;
      } catch {
        // Ignore
      }
    }
  }

  private ensureWebAudioLoopRunning(ch: LoopChannel, initialGain: number): boolean {
    const ctx = this.ctx;
    const master = this.masterGain;
    const buffer = this.decodedBuffers.get(ch.key);
    if (!ctx || !master || !buffer) return false;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    // Stop fallback HTMLAudio if Web Audio buffer is now decoded & ready
    this.stopFallbackLoop(ch);

    if (!ch.gain) {
      ch.gain = ctx.createGain();
      ch.gain.gain.value = initialGain;
      ch.gain.connect(master);
    }
    if (!ch.source) {
      try {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.connect(ch.gain);
        src.start(0);
        ch.source = src;
      } catch {
        return false;
      }
    }
    ch.gain.gain.setTargetAtTime(initialGain, ctx.currentTime, 0.03);
    return true;
  }

  private ensureFallbackLoopRunning(ch: LoopChannel, initialVol: number): void {
    if (typeof Audio === 'undefined') return;
    if (!ch.fallbackAudio) {
      const el = new Audio(getAudioUrl(REQUIRED_AUDIO_FILES[ch.key]));
      el.loop = true;
      el.preload = 'auto';
      el.setAttribute('playsinline', 'true');
      ch.fallbackAudio = el;
    }
    ch.fallbackAudio.volume = Math.max(0, Math.min(1, initialVol));
    if (ch.fallbackAudio.paused) {
      const p = ch.fallbackAudio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    }
  }

  private applyLoopVolumes(): void {
    for (const ch of this.getLoopChannels()) {
      const mutedOrZero = this.isEffectivelyMuted() || this.settings.musicVolume <= 0.001;
      const vol = mutedOrZero
        ? 0
        : Math.max(0, Math.min(1, this.settings.musicVolume * ch.baseWeight * ch.currentFade));

      if (ch.gain && this.ctx) {
        ch.gain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.02);
      }
      if (mutedOrZero) {
        this.stopWebAudioLoop(ch);
        this.stopFallbackLoop(ch);
      } else if (ch.fallbackAudio) {
        ch.fallbackAudio.volume = vol;
      }
    }
  }

  private syncLoopPlayback(): void {
    if (!this.unlocked) return;
    const mutedOrZero = this.isEffectivelyMuted() || this.settings.musicVolume <= 0.001;
    if (mutedOrZero) return;

    for (const ch of this.getLoopChannels()) {
      if (!ch.active) continue;
      const vol = Math.max(
        0,
        Math.min(1, this.settings.musicVolume * ch.baseWeight * Math.max(0.08, ch.currentFade))
      );
      if (!this.ensureWebAudioLoopRunning(ch, vol)) {
        void this.decodeTrack(ch.key);
        this.ensureFallbackLoopRunning(ch, vol);
      }
    }
  }

  // Smooth per-frame fade for chase loops & treadmill loop (called from engine tick)
  public tickLoops(dt: number): void {
    const mutedOrZero = this.isEffectivelyMuted() || this.settings.musicVolume <= 0.001;

    for (const ch of this.getLoopChannels()) {
      const target = ch.active && !mutedOrZero ? 1 : 0;
      const fadeRate = target > ch.currentFade ? 5.0 : 3.6;
      if (ch.currentFade < target) {
        ch.currentFade = Math.min(target, ch.currentFade + fadeRate * dt);
      } else if (ch.currentFade > target) {
        ch.currentFade = Math.max(target, ch.currentFade - fadeRate * dt);
      }

      const vol = mutedOrZero
        ? 0
        : Math.max(0, Math.min(1, this.settings.musicVolume * ch.baseWeight * ch.currentFade));

      if (target > 0 && this.unlocked) {
        if (!this.ensureWebAudioLoopRunning(ch, vol)) {
          this.ensureFallbackLoopRunning(ch, vol);
        }
      } else if (ch.currentFade > 0.01 && !mutedOrZero) {
        if (ch.gain && this.ctx) {
          ch.gain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.025);
        }
        if (ch.fallbackAudio && !ch.fallbackAudio.paused) {
          ch.fallbackAudio.volume = vol;
        }
      } else {
        if (ch.gain && this.ctx) {
          ch.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
        }
        this.stopWebAudioLoop(ch);
        this.stopFallbackLoop(ch);
      }
    }

    // Smoothly manage toggleable Background Music song (ducks softly during boss chases)
    const shouldPlayBgm =
      this.unlocked && this.settings.bgmEnabled && !this.isEffectivelyMuted() && this.settings.musicVolume > 0.001;
    const duckTarget = this.chaseActive ? 0.42 : 1.0;
    this.bgmDuck += (duckTarget - this.bgmDuck) * Math.min(1, dt * 4.5);

    if (shouldPlayBgm) {
      this.bgmFade = Math.min(1, this.bgmFade + dt * 2.2);
      const el = this.ensureBgmElement();
      if (el) {
        el.volume = this.getTargetBgmVolume();
        if (el.paused) {
          const p = el.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => {});
          }
        }
      }
    } else {
      if (this.bgmAudio && !this.bgmAudio.paused) {
        this.bgmFade = Math.max(0, this.bgmFade - dt * 5.0);
        this.bgmAudio.volume = Math.max(0, Math.min(1, this.settings.musicVolume * 0.48 * this.bgmFade));
        if (this.bgmFade <= 0.01 || this.isEffectivelyMuted() || !this.settings.bgmEnabled) {
          this.pauseBgm();
        }
      }
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // MAPPED GAMEPLAY TRIGGERS (USING THE EXACT 8 UPLOADED MP3 FILES)
  // ───────────────────────────────────────────────────────────────────────────

  // 1. steal egg.mp3 — Play immediately once for each confirmed egg pickup / strike
  public playSteal(_size: EggSize = 'Normal'): void {
    this.playOneShot('stealEgg', { cooldownMs: 220, volumeWeight: 1.0, maxConcurrent: 2 });
  }

  // 2. roar.mp3 — Play when a sleeping boss wakes up or Final Boss roars/enrages
  public playBossRoar(_pitchHz?: number): void {
    this.playOneShot('roar', { cooldownMs: 420, volumeWeight: 1.0, maxConcurrent: 1 });
  }

  // 3. boss runing.mp3 + running roar.mp3 — Active during boss chase; fade/stop when sleeping/escaped
  public setChaseActive(active: boolean): void {
    if (this.chaseActive === active) return;
    this.chaseActive = active;
    this.bossRunLoop.active = active;
    this.runningRoarLoop.active = active;
    if (active) {
      this.syncLoopPlayback();
    }
  }

  // 4. hit sound boss.mp3 — Play on boss/minion hit or catch; optionally preserve chase loop during Sanctum combat
  public playBossAttack(_pitchHz?: number, keepChaseLoop = false): void {
    if (!keepChaseLoop) {
      this.stopChaseImmediately();
    }
    this.playOneShot('bossHit', { cooldownMs: 260, volumeWeight: 1.0, maxConcurrent: 2 });
  }

  public stopChaseImmediately(): void {
    this.chaseActive = false;
    this.bossRunLoop.active = false;
    this.runningRoarLoop.active = false;
    this.bossRunLoop.currentFade = 0;
    this.runningRoarLoop.currentFade = 0;
    for (const ch of [this.bossRunLoop, this.runningRoarLoop]) {
      if (ch.gain && this.ctx) {
        ch.gain.gain.setValueAtTime(0, this.ctx.currentTime);
      }
      this.stopWebAudioLoop(ch);
      this.stopFallbackLoop(ch);
    }
  }

  // 5. tredmill.mp3 — Loop ONLY while actively standing/training on a treadmill; stops immediately when walking away
  public setTreadmillActive(active: boolean): void {
    if (this.treadmillActive === active) return;
    this.treadmillActive = active;
    this.treadmillLoop.active = active;
    if (active) {
      this.syncLoopPlayback();
    } else {
      this.treadmillLoop.currentFade = 0;
      if (this.treadmillLoop.gain && this.ctx) {
        this.treadmillLoop.gain.gain.setValueAtTime(0, this.ctx.currentTime);
      }
      this.stopWebAudioLoop(this.treadmillLoop);
      this.stopFallbackLoop(this.treadmillLoop);
    }
  }

  // 6. egg crack.mp3 — Play once when cracks appear during hatching sequence
  public playEggCrack(): void {
    this.playOneShot('eggCrack', { cooldownMs: 550, volumeWeight: 0.95, maxConcurrent: 1 });
  }

  // 7. buy sound.mp3 — Play when purchasing an upgrade, trail, treadmill tier, pet slot, or item
  public playBuy(): void {
    this.playOneShot('buy', { cooldownMs: 160, volumeWeight: 0.95, maxConcurrent: 2 });
  }

  // Cleanly stop all background/chase loops when leaving a lobby
  public stopAllLoops(): void {
    this.stopChaseImmediately();
    this.treadmillActive = false;
    this.treadmillLoop.active = false;
    this.treadmillLoop.currentFade = 0;
    if (this.treadmillLoop.gain && this.ctx) {
      this.treadmillLoop.gain.gain.setValueAtTime(0, this.ctx.currentTime);
    }
    this.stopWebAudioLoop(this.treadmillLoop);
    this.stopFallbackLoop(this.treadmillLoop);
  }

  // Compatibility hooks (no synthetic oscillator replacements for the 8 mapped MP3 events)
  public tickFootstep(_dt: number, _sprinting: boolean): void {}
  public tickBossSnore(_dt: number, _pitchHz: number): void {}
  public playJump(): void {}
  public playEggReturn(): void {}
  public playTreadmillTick(_tier: number): void {}
  public playDeposit(): void {}
  public playCoin(): void {}
  public playUpgrade(): void {
    this.playBuy();
  }
  public playHatch(_rarity: Rarity = 'Common'): void {
    this.playEggCrack();
  }
  public playZoneTravel(_hz: number): void {}
}

export const soundEngine = new SoundEngine();
