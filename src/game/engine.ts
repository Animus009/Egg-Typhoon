import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BOSS_MAP,
  EGG_MAP,
  PET_MAP,
  RUN_EFFECTS,
  TREADMILLS,
  getBossDef,
  getLevelDef,
  getPlayerRunSpeed,
  getTrailDef,
  getWeaponDef,
} from '../shared/catalog.ts';
import {
  EGG_SIZE_CONFIG,
  RARITY_ORDER,
  RARITY_STYLE,
  type EggSize,
  formatMoney,
} from '../shared/format.ts';
import type {
  ActiveSpecialEvent,
  AdminGodState,
  AnimationState,
  BossAiState,
  ClientMessage,
  EggResetWaveState,
  GlobalLeaderboardData,
  GraphicsQuality,
  LobbyPlayerState,
  LobbySnapshot,
  MainLobbySnapshot,
  PlayerProfile,
} from '../shared/types.ts';
import {
  ARENA_HALF_WIDTH,
  ARENA_NORTH_WALL_Z,
  ARENA_WALL_HEIGHT,
  BASE_ANCHORS,
  COLLECTION_HALL_POS,
  CRAFTING_STATION_POS,
  EGG_RESET_PANEL_POS,
  FINAL_BOSS_GATE_Z,
  FINAL_BOSS_HOME_POS,
  FINISH_START_Z,
  FINISH_TROPHY_POS,
  LUCKY_WHEEL_POS,
  MAIN_LOBBY_LEADERBOARD_POS,
  MAIN_LOBBY_PORTAL_POS,
  MAIN_LOBBY_PRIVATE_GAZEBO_POS,
  MAIN_LOBBY_PUBLIC_BOARD_POS,
  MAIN_LOBBY_RADIUS,
  MAIN_LOBBY_SPAWN,
  SAFE_ZONE_Z,
  START_BACK_Z,
  TOTAL_LEVELS,
  TRADING_POST_POS,
  TRAIL_SHOP_POS,
  TREADMILL_PADS,
  WEAPON_SHOP_POS,
  clampToBase,
  getArenaHalfWidthAtZ,
  getLevelAtZ,
  getLevelObstacles,
  getLevelTreasureChest,
  getSecurityGateWorldPos,
  getSlotWorldPos,
  getUpgradeKioskWorldPos,
  getVaultWorldPos,
  groundHeightAt,
  isInsideBase,
} from '../shared/worldMath.ts';
import {
  type ContinuousArenaHandle,
  buildContinuousArena,
  rebuildBaseVisual,
} from './arenaBuilder.ts';
import { soundEngine } from './audio.ts';
import { type MainLobbyHandle, buildMainLobbyWorld } from './mainLobbyBuilder.ts';
import {
  type AnimusWitchHunterRig,
  type BossRig,
  type PlayerRig,
  buildAnimusMinionMesh,
  buildAnimusWitchHunterRig,
  buildBossRig,
  buildEggMesh,
  buildPetRig,
  buildPlayerRig,
  buildWeaponMesh,
  computeBossDisplayScale,
  updateAnimusMinionAnim,
  updateAnimusWitchHunterAnim,
  updatePlayerRigAnim,
} from './models.ts';
import { setTextureMaxAnisotropy } from './textures.ts';

export type ModalId =
  | 'upgrades'
  | 'track'
  | 'pets'
  | 'treadmills'
  | 'trails'
  | 'craft'
  | 'trade'
  | 'rewards'
  | 'missions'
  | 'achievements'
  | 'events'
  | 'egg_reset'
  | 'lucky_wheel'
  | 'weapons';

export type MainLobbyLandmarkAction = 'play' | 'public_servers' | 'private_lobby' | 'leaderboard';

export interface InteractionHint {
  label: string;
  sublabel?: string;
  accent: string;
  action: () => void;
}

export interface NearbyBossHudInfo {
  levelId: number;
  name: string;
  hp: number;
  maxHp: number;
  defeated: boolean;
  respawnSec: number;
  dist: number;
}

export interface HudTelemetry {
  stamina: number;
  inSafeZone: boolean;
  currentLevel: number;
  progressPct: number;
  distanceToFinish: number;
  speedStat: number;
  slowMode: boolean;
  hint: InteractionHint | null;
  nearbyGuardAlert: boolean;
  activeBossName: string | null;
  activeBossState: BossAiState | null;
  activeBossSpeed: number | null;
  activeBossScale: number | null;
  activeBiomeName: string;
  onTreadmillTier: number | null;
  isKnockedDown: boolean;
  activeEvent: ActiveSpecialEvent | null;
  pendingTradeCount: number;
  eggResetWave: EggResetWaveState | null;
  nearbyBoss: NearbyBossHudInfo | null;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface TrailNode {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

const _camGoal = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _targetBg = new THREE.Color();
const _targetFog = new THREE.Color();
const _targetSun = new THREE.Color();
const _targetHemiSky = new THREE.Color();
const _targetHemiGround = new THREE.Color();
const _targetParticle = new THREE.Color();
const _tmpColor = new THREE.Color();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _basePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.34);
const _planeHit = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class GameEngine {
  private container: HTMLDivElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private isSoftwareGl: boolean;
  private graphicsQuality: GraphicsQuality = 'high';
  private drawRadius = 5;
  private disposed = false;
  private frameId = 0;
  private lastFrameTs = performance.now();
  private elapsed = 0;

  private arenaHandle: ContinuousArenaHandle;
  private mainLobbyHandle: MainLobbyHandle;
  private sceneMode: 'main_lobby' | 'arena' = 'main_lobby';
  private mainLobbyActive = false;
  private latestMainLobbySnap: MainLobbySnapshot | null = null;
  private mainLobbyRigs = new Map<string, PlayerRig>();
  private mainLobbyTargets = new Map<string, { x: number; y: number; z: number; yaw: number; anim: AnimationState }>();
  private lastMainLobbyMoveSendAt = 0;

  // Final Boss: ANIMUS WITCH HUNTER visual rig + telegraphs + minions
  private finalBossRig: AnimusWitchHunterRig | null = null;
  private finalBossHazardMeshes = new Map<string, { group: THREE.Group; fill: THREE.Mesh; ring: THREE.Mesh }>();
  private finalBossMinionMeshes = new Map<string, THREE.Group>();
  private lastFinalBossAttackAt = 0;

  private plantPreviewRing: THREE.Mesh;
  private guideArrowGroup: THREE.Group;
  private guideArrowMat: THREE.MeshStandardMaterial;
  private baseBeaconMesh: THREE.Mesh;
  private baseBeaconMat: THREE.MeshBasicMaterial;
  private lastStreamCenterLevel = 1;
  private openedChestSet = new Set<string>();

  // Dynamic entities
  private playerRigs = new Map<string, PlayerRig>();
  private playerTargets = new Map<
    string,
    { x: number; y: number; z: number; yaw: number; anim: AnimationState }
  >();
  private playerLastPos = new Map<string, { x: number; z: number }>();
  private followerMeshes = new Map<string, { group: THREE.Group; key: string }>();
  private nestVisuals = new Map<
    string,
    {
      root: THREE.Group;
      eggSlot: THREE.Group;
      returnRing: THREE.Mesh;
      eggKey: string | null;
      returnedFlashUntil: number;
    }
  >();
  private bossRigs = new Map<string, BossRig>();
  private bossPrevStates = new Map<string, BossAiState>();
  private bossLastStepPhase = new Map<string, number>();
  private slotCrackCache = new Map<number, { eggKey: string; stage: number }>();
  private burstPool: BurstParticle[] = [];
  private trailPool: TrailNode[] = [];
  private trailSpawnAccum = 0;
  private meteorSpawnAccum = 0;

  // Local player physics & gameplay state
  private isPlaying = false;
  private inputPaused = false;
  private localPlayerId: string | null = null;
  private localProfile: PlayerProfile | null = null;
  private latestSnapshot: LobbySnapshot | null = null;
  private adminGod: AdminGodState | null = null;
  private hasInitialSpawn = false;

  private px = 0;
  private py = 0;
  private pz = 42;
  private vx = 0;
  private vz = 0;
  private vy = 0;
  private pyaw = Math.PI;
  private camLookX = 0;
  private camLookY = 1.9;
  private camLookZ = 42;
  private onGround = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private stamina = 100;
  private slowMode = false;
  private activeTreadmillTier: number | null = null;
  private lastTreadmillTrainAt = 0;
  private stealAnimTimer = 0;
  private victoryAnimTimer = 0;
  private hurtFlinchTimer = 0;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private lastMoveSendAt = 0;
  private lastHudPushAt = 0;

  // Camera orbit, dynamic boss framing & click-to-plant state
  private camYaw = 0;
  private camPitch = 0.34;
  private camDist = 11.5;
  private dynamicBossCamDist = 0;
  private dynamicBossLookLift = 0;
  private dynamicBossFovBonus = 0;
  private dynamicBossPitchShift = 0;
  private lastLocalMoveAt = 0;
  private isDraggingCamera = false;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Input state
  private heldKeys = new Set<string>();
  private mobileJoyX = 0;
  private mobileJoyY = 0;
  private mobileSprinting = false;

  // Callbacks to React shell
  private onSend: (msg: ClientMessage) => void;
  private onOpenModal: (modal: ModalId) => void;
  private onHudUpdate: (hud: HudTelemetry) => void;
  private onMainLobbyAction?: (action: MainLobbyLandmarkAction) => void;
  private currentHint: InteractionHint | null = null;

  constructor(
    container: HTMLDivElement,
    callbacks: {
      onSend: (msg: ClientMessage) => void;
      onOpenModal: (modal: ModalId) => void;
      onHudUpdate: (hud: HudTelemetry) => void;
      onMainLobbyAction?: (action: MainLobbyLandmarkAction) => void;
    }
  ) {
    this.container = container;
    this.onSend = callbacks.onSend;
    this.onOpenModal = callbacks.onOpenModal;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onMainLobbyAction = callbacks.onMainLobbyAction;

    this.isSoftwareGl = detectSoftwareWebGL();
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      this.isSoftwareGl = true;
      this.renderer = new THREE.WebGLRenderer({
        antialias: false,
        powerPreference: 'default',
      });
    }
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );

    try {
      setTextureMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());
    } catch {
      // Ignore capability lookup failure on restricted contexts
    }

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#93c5fd');
    this.scene.fog = new THREE.Fog('#bae6fd', 185, 620);

    if (!this.isSoftwareGl) {
      try {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        pmrem.dispose();
      } catch {
        // Fallback cleanly to Hemisphere + Directional lighting if PMREM float textures are unsupported
      }
    }

    this.camera = new THREE.PerspectiveCamera(
      58,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.2,
      860
    );
    this.camera.position.set(0, 14, 52);

    this.hemiLight = new THREE.HemisphereLight('#93c5fd', '#3f6212', 0.96);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff7ed', 1.78);
    this.sunLight.position.set(28, 60, 26);
    this.sunLight.castShadow = !this.isSoftwareGl;
    const shadowSize = this.isSoftwareGl ? 1024 : 2048;
    this.sunLight.shadow.mapSize.width = shadowSize;
    this.sunLight.shadow.mapSize.height = shadowSize;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 175;
    const d = 52;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle warm sunlit rim light opposite the key sun for crisp character & egg silhouette separation
    this.rimLight = new THREE.DirectionalLight('#fde68a', 0.42);
    this.rimLight.position.set(-24, 34, -28);
    this.scene.add(this.rimLight);

    this.arenaHandle = buildContinuousArena();
    this.arenaHandle.root.visible = false;
    this.scene.add(this.arenaHandle.root);

    this.mainLobbyHandle = buildMainLobbyWorld();
    this.mainLobbyHandle.root.visible = true;
    this.scene.add(this.mainLobbyHandle.root);

    this.finalBossRig = buildAnimusWitchHunterRig();
    this.finalBossRig.root.position.set(FINAL_BOSS_HOME_POS.x, 0, FINAL_BOSS_HOME_POS.z);
    this.finalBossRig.root.visible = true;
    this.arenaHandle.root.add(this.finalBossRig.root);

    this.plantPreviewRing = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.96, 24),
      new THREE.MeshBasicMaterial({
        color: '#22c55e',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    this.plantPreviewRing.rotation.x = -Math.PI / 2;
    this.plantPreviewRing.position.set(0, 0.38, 40);
    this.plantPreviewRing.visible = false;
    this.scene.add(this.plantPreviewRing);

    // Floating 3D Directional Objective Arrow (guides new players to Lv.1 eggs, then home to Base!)
    this.guideArrowGroup = new THREE.Group();
    this.guideArrowMat = new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      emissive: '#f59e0b',
      emissiveIntensity: 0.72,
      roughness: 0.22,
      metalness: 0.35,
    });
    const arrowTip = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.92, 6), this.guideArrowMat);
    arrowTip.rotation.x = Math.PI / 2;
    arrowTip.position.set(0, 0, 0.56);
    const arrowShaft = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.68), this.guideArrowMat);
    arrowShaft.position.set(0, 0, -0.18);
    this.guideArrowGroup.add(arrowTip, arrowShaft);
    this.guideArrowGroup.visible = false;
    this.scene.add(this.guideArrowGroup);

    // Vertical glowing Base Return Beacon (visible when carrying an egg or when an egg is ready to hatch)
    this.baseBeaconMat = new THREE.MeshBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.baseBeaconMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 2.0, 26, 16, 1, true),
      this.baseBeaconMat
    );
    this.baseBeaconMesh.visible = false;
    this.scene.add(this.baseBeaconMesh);

    this.initParticlePools();

    this.bindEvents();
    this.scheduleNextTick();
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    if (quality === 'low') {
      this.drawRadius = 3;
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      this.arenaHandle.particles.visible = false;
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.near = 135;
        this.scene.fog.far = 390;
      }
    } else if (quality === 'medium') {
      this.drawRadius = 4;
      this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.35));
      this.renderer.shadowMap.enabled = !this.isSoftwareGl;
      this.sunLight.castShadow = !this.isSoftwareGl;
      this.arenaHandle.particles.visible = true;
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.near = 165;
        this.scene.fog.far = 510;
      }
    } else {
      this.drawRadius = 6;
      this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.shadowMap.enabled = !this.isSoftwareGl;
      this.sunLight.castShadow = !this.isSoftwareGl;
      this.arenaHandle.particles.visible = true;
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.near = 195;
        this.scene.fog.far = 640;
      }
    }
    this.arenaHandle.syncVisibleLevels(this.lastStreamCenterLevel, TOTAL_LEVELS, this.drawRadius, this.openedChestSet);
  }

  public setAdminGod(god: AdminGodState | null): void {
    this.adminGod = god ? { ...god } : null;
  }

  public teleportTo(x: number, y: number, z: number): void {
    this.px = x;
    this.py = Math.max(0, y);
    this.pz = z;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.camLookX = x;
    this.camLookY = this.py + 1.9;
    this.camLookZ = z;
    this.dynamicBossCamDist = 0;
    this.dynamicBossLookLift = 0;
    this.dynamicBossFovBonus = 0;
    this.dynamicBossPitchShift = 0;
    this.activeTreadmillTier = null;
    const lv = Math.max(1, Math.min(TOTAL_LEVELS, getLevelAtZ(z) || 1));
    this.lastStreamCenterLevel = lv;
    this.arenaHandle.syncVisibleLevels(lv, TOTAL_LEVELS, this.drawRadius, this.openedChestSet);
    this.onSend({
      type: 'move',
      x: Math.round(this.px * 100) / 100,
      y: Math.round(this.py * 100) / 100,
      z: Math.round(this.pz * 100) / 100,
      yaw: Math.round(this.pyaw * 1000) / 1000,
      anim: 'idle',
      onTreadmillTier: null,
    });
  }

  private initParticlePools(): void {
    const burstGeo = new THREE.OctahedronGeometry(0.22, 0);
    for (let i = 0; i < 84; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#fde047' });
      const mesh = new THREE.Mesh(burstGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.burstPool.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.6 });
    }

    const trailGeo = new THREE.BoxGeometry(0.46, 0.24, 0.72);
    for (let i = 0; i < 110; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(trailGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.trailPool.push({ mesh, life: 0, maxLife: 0.45 });
    }
  }

  public spawnBurst(x: number, y: number, z: number, colorHex: string, count = 14, scaleMult = 1): void {
    if (this.graphicsQuality === 'low' && count > 8) count = 8;
    let spawned = 0;
    for (const p of this.burstPool) {
      if (p.life > 0) continue;
      p.life = 0.45 + Math.random() * 0.35;
      p.maxLife = p.life;
      p.mesh.position.set(x, y, z);
      const ang = Math.random() * Math.PI * 2;
      const spd = (2.6 + Math.random() * 5.2) * Math.min(2.2, scaleMult);
      p.vx = Math.cos(ang) * spd;
      p.vy = (3.2 + Math.random() * 4.8) * Math.min(1.8, scaleMult);
      p.vz = Math.sin(ang) * spd;
      (p.mesh.material as THREE.MeshBasicMaterial).color.set(colorHex);
      p.mesh.scale.setScalar(scaleMult);
      p.mesh.visible = true;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private spawnTrailNode(
    x: number,
    y: number,
    z: number,
    yaw: number,
    colorHex: string,
    isRainbow: boolean,
    scale = 1
  ): void {
    for (const t of this.trailPool) {
      if (t.life > 0) continue;
      t.life = 0.48;
      t.maxLife = 0.48;
      t.mesh.position.set(x, y + 0.52 + (Math.random() - 0.5) * 0.25, z);
      t.mesh.rotation.set(0, yaw, 0);
      const mat = t.mesh.material as THREE.MeshBasicMaterial;
      if (isRainbow) {
        _tmpColor.setHSL((this.elapsed * 0.85) % 1, 0.95, 0.58);
        mat.color.copy(_tmpColor);
      } else {
        mat.color.set(colorHex);
      }
      mat.opacity = 0.82;
      t.mesh.scale.setScalar(scale);
      t.mesh.visible = true;
      return;
    }
  }

  public triggerFeedback(
    kind: 'stolen' | 'hatched' | 'caught' | 'egg_returned' | 'unlocked' | 'coin' | 'finish' | 'chest' | 'crafted',
    opts?: { size?: EggSize; roarPitchHz?: number }
  ): void {
    if (kind === 'stolen') {
      this.stealAnimTimer = 0.45;
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
      this.spawnBurst(this.px, this.py + 1.2, this.pz, '#fbbf24', 18);
      this.spawnBurst(this.px, this.py + 1.4, this.pz, '#fef3c7', 10);
      soundEngine.playSteal(opts?.size ?? 'Normal');
    } else if (kind === 'hatched') {
      this.victoryAnimTimer = 1.6;
      this.spawnBurst(this.px, this.py + 1.6, this.pz, '#34d399', 26);
      this.spawnBurst(this.px, this.py + 1.8, this.pz, '#fde047', 16);
      this.shakeIntensity = 0.28;
    } else if (kind === 'caught') {
      // Instant get-up: brief 0.22s visual recoil only — zero hitstop freeze or fainting!
      this.hurtFlinchTimer = 0.22;
      this.shakeIntensity = 0.45;
      this.activeTreadmillTier = null;
      this.spawnBurst(this.px, this.py + 1.2, this.pz, '#ef4444', 20);
      soundEngine.playBossAttack(opts?.roarPitchHz ?? 180);
    } else if (kind === 'egg_returned') {
      soundEngine.playEggReturn();
    } else if (kind === 'unlocked' || kind === 'crafted') {
      this.victoryAnimTimer = 1.1;
      this.spawnBurst(this.px, this.py + 1.8, this.pz, kind === 'crafted' ? '#fb923c' : '#22c55e', 24);
      soundEngine.playBuy();
    } else if (kind === 'chest') {
      this.victoryAnimTimer = 1.0;
      this.spawnBurst(this.px, this.py + 1.6, this.pz, '#facc15', 26);
      soundEngine.playBuy();
    } else if (kind === 'finish') {
      this.victoryAnimTimer = 2.6;
      this.shakeIntensity = 0.35;
      this.spawnBurst(this.px, this.py + 2.0, this.pz, '#facc15', 38);
      soundEngine.playEggCrack();
    } else if (kind === 'coin') {
      this.spawnBurst(this.px, this.py + 1.4, this.pz, '#facc15', 14);
      soundEngine.playCoin();
    }
  }

  public setSlowMode(enabled: boolean): void {
    this.slowMode = enabled;
  }

  public startTreadmill(tier: number): void {
    const pad = TREADMILL_PADS.find((p) => p.tier === tier);
    if (!pad || !this.localProfile) return;
    if (tier > this.localProfile.treadmillTier) return;
    this.activeTreadmillTier = tier;
    this.px = pad.x;
    this.pz = pad.z;
    this.py = 0.36;
    this.vy = 0;
    this.pyaw = pad.facingYaw;
    this.onGround = true;
  }

  public clearInputs(): void {
    this.heldKeys.clear();
    this.isDraggingCamera = false;
    this.mobileJoyX = 0;
    this.mobileJoyY = 0;
    this.mobileSprinting = false;
  }

  public setInputPaused(paused: boolean): void {
    this.inputPaused = paused;
    if (paused) {
      this.clearInputs();
    }
  }

  public enterMainLobbyMode(
    playerId: string | null,
    profile: PlayerProfile | null,
    globalLeaderboard?: GlobalLeaderboardData | null
  ): void {
    this.sceneMode = 'main_lobby';
    this.isPlaying = false;
    this.mainLobbyActive = Boolean(playerId);
    this.localPlayerId = playerId;
    this.localProfile = profile;
    this.latestSnapshot = null;
    this.arenaHandle.root.visible = false;
    this.mainLobbyHandle.root.visible = true;
    this.plantPreviewRing.visible = false;
    this.guideArrowGroup.visible = false;
    this.baseBeaconMesh.visible = false;
    this.clearAllEntities();
    soundEngine.stopAllLoops();

    // Crisp sunlit Main Lobby park atmosphere
    if (this.scene.background instanceof THREE.Color) this.scene.background.set('#7dd3fc');
    if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.set('#bae6fd');
    this.sunLight.color.set('#fffbeb');
    this.sunLight.intensity = 1.75;
    this.hemiLight.color.set('#bae6fd');
    this.hemiLight.groundColor.set('#3f8f3d');

    this.px = MAIN_LOBBY_SPAWN.x;
    this.py = 0;
    this.pz = MAIN_LOBBY_SPAWN.z;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.pyaw = Math.PI;
    this.camYaw = 0;
    this.camPitch = 0.32;
    this.camDist = 12.5;
    this.camLookX = this.px;
    this.camLookY = 2.0;
    this.camLookZ = this.pz;

    if (globalLeaderboard) {
      this.mainLobbyHandle.updateLeaderboardBoard(
        globalLeaderboard,
        this.latestMainLobbySnap?.onlineCount ?? 1,
        this.latestMainLobbySnap?.publicServerCount ?? 25
      );
    }
  }

  public applyMainLobbySnapshot(snapshot: MainLobbySnapshot, globalLeaderboard?: GlobalLeaderboardData | null): void {
    this.latestMainLobbySnap = snapshot;
    if (globalLeaderboard) {
      this.mainLobbyHandle.updateLeaderboardBoard(globalLeaderboard, snapshot.onlineCount, snapshot.publicServerCount);
    }
    if (this.sceneMode !== 'main_lobby') return;

    const activeIds = new Set<string>();
    for (const p of snapshot.players) {
      activeIds.add(p.playerId);
      const customKey = JSON.stringify(p.customization);
      let rig = this.mainLobbyRigs.get(p.playerId);
      if (!rig || rig.customizationKey !== customKey) {
        if (rig) this.mainLobbyHandle.root.remove(rig.root);
        rig = buildPlayerRig(p.customization);
        rig.root.position.set(p.x, p.y, p.z);
        this.mainLobbyHandle.root.add(rig.root);
        this.mainLobbyRigs.set(p.playerId, rig);
      }
      if (p.playerId !== this.localPlayerId) {
        this.mainLobbyTargets.set(p.playerId, {
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: p.yaw,
          anim: p.anim,
        });
      }
    }
    for (const [pid, rig] of this.mainLobbyRigs.entries()) {
      if (!activeIds.has(pid)) {
        this.mainLobbyHandle.root.remove(rig.root);
        this.mainLobbyRigs.delete(pid);
        this.mainLobbyTargets.delete(pid);
      }
    }
  }

  public updateMainLobbyLeaderboardBoard(data: GlobalLeaderboardData): void {
    this.mainLobbyHandle.updateLeaderboardBoard(
      data,
      this.latestMainLobbySnap?.onlineCount ?? 1,
      this.latestMainLobbySnap?.publicServerCount ?? 25
    );
  }

  public applyBossKnockback(vx: number, vz: number, damage?: number): void {
    this.vx += vx;
    this.vz += vz;
    this.vy = Math.max(this.vy, damage && damage >= 45 ? 6.4 : 5.2);
    this.onGround = false;
    this.hurtFlinchTimer = 0.34;
    this.shakeIntensity = Math.max(this.shakeIntensity, damage && damage >= 45 ? 0.92 : 0.72);
    this.spawnBurst(this.px, this.py + 1.4, this.pz, '#f43f5e', damage && damage >= 45 ? 32 : 24, 1.35);
    soundEngine.playBossAttack(140, true);
  }

  public respawnAtBase(x: number, y: number, z: number): void {
    this.spawnBurst(this.px, this.py + 1.4, this.pz, '#e11d48', 40, 1.8);
    soundEngine.playBossAttack(110, false);
    this.teleportTo(x, y, z);
    this.hurtFlinchTimer = 0.45;
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.95);
    this.spawnBurst(x, y + 1.5, z, '#38bdf8', 22, 1.2);
  }

  public triggerBossAttack(): void {
    if (this.sceneMode !== 'arena' || !this.isPlaying) return;
    const now = performance.now();
    if (now - this.lastFinalBossAttackAt < 260) return;
    this.lastFinalBossAttackAt = now;
    this.stealAnimTimer = 0.25;
    const weapon = getWeaponDef(this.localProfile?.equippedWeaponId ?? null);
    const fxX = this.px + Math.sin(this.pyaw) * 3.2;
    const fxZ = this.pz + Math.cos(this.pyaw) * 3.2;
    this.spawnBurst(fxX, this.py + 1.6, fxZ, weapon?.glowColor ?? '#c084fc', 18, weapon?.style === 'godslayer' ? 1.55 : 1.15);
    this.shakeIntensity = Math.max(this.shakeIntensity, weapon?.style === 'godslayer' ? 0.28 : 0.14);
    soundEngine.playSteal('Mega');

    if (this.pz <= FINAL_BOSS_GATE_Z + 28) {
      this.onSend({ type: 'attack_final_boss' });
      return;
    }

    // Strike nearest living Level 1..50 Boss with equipped weapon!
    if (this.latestSnapshot) {
      let bestBossId: string | undefined;
      let bestDist = Infinity;
      const wallNow = Date.now();
      for (const b of this.latestSnapshot.bosses) {
        if ((b.defeatedUntil ?? 0) > wallNow) continue;
        const d = Math.hypot(this.px - b.x, this.pz - b.z);
        if (d < bestDist) {
          bestDist = d;
          bestBossId = b.id;
        }
      }
      this.onSend({ type: 'attack_level_boss', bossId: bestBossId });
    }
  }

  public setPlayingState(playing: boolean, playerId: string | null, profile: PlayerProfile | null): void {
    this.isPlaying = playing;
    this.localPlayerId = playerId;
    this.localProfile = profile;
    this.openedChestSet = new Set(profile?.openedChests ?? []);
    this.hasInitialSpawn = false;
    this.activeTreadmillTier = null;
    this.clearInputs();
    if (!playing) {
      this.enterMainLobbyMode(playerId, profile);
    } else if (profile) {
      this.sceneMode = 'arena';
      this.mainLobbyActive = false;
      this.mainLobbyHandle.root.visible = false;
      this.arenaHandle.root.visible = true;
      for (const rig of this.mainLobbyRigs.values()) this.mainLobbyHandle.root.remove(rig.root);
      this.mainLobbyRigs.clear();
      this.mainLobbyTargets.clear();
      this.arenaHandle.syncVisibleLevels(1, TOTAL_LEVELS, this.drawRadius, this.openedChestSet);
      this.arenaHandle.updateChestStates(this.openedChestSet);
      this.lastStreamCenterLevel = 1;
    }
  }

  public updateProfile(profile: PlayerProfile): void {
    this.localProfile = profile;
    this.openedChestSet = new Set(profile.openedChests ?? []);
    this.arenaHandle.updateChestStates(this.openedChestSet);
  }

  public applySnapshot(snapshot: LobbySnapshot): void {
    this.latestSnapshot = snapshot;
    if (!this.isPlaying || !this.localPlayerId) return;

    const me = snapshot.players.find((p) => p.playerId === this.localPlayerId);
    if (me) {
      if (!this.hasInitialSpawn) {
        this.hasInitialSpawn = true;
        this.px = me.x;
        this.py = me.y;
        this.pz = me.z;
        this.vx = 0;
        this.vz = 0;
        this.camLookX = me.x;
        this.camLookY = me.y + 1.9;
        this.camLookZ = me.z;
        this.pyaw = Math.PI;
        this.camYaw = 0;
        this.vy = 0;
      } else if (
        !this.adminGod?.noclip &&
        performance.now() - this.lastLocalMoveAt > 1500 &&
        Math.hypot(this.px - me.x, this.pz - me.z) > 480
      ) {
        // Only reconcile on genuine idle teleport desync — NEVER snap-back fast runners past Level 30!
        this.px = me.x;
        this.py = me.y;
        this.pz = me.z;
        this.vx = 0;
        this.vz = 0;
        this.vy = 0;
        this.activeTreadmillTier = null;
      }
    }

    // 1. Update 3 Personal Bases
    for (const bHandle of this.arenaHandle.baseSlots) {
      const owner = snapshot.players.find((p) => p.baseIndex === bHandle.baseIndex) ?? null;
      rebuildBaseVisual(bHandle, owner, owner?.playerId === this.localPlayerId);
    }

    // 2. Sync Players
    const activePlayerIds = new Set<string>();
    for (const p of snapshot.players) {
      activePlayerIds.add(p.playerId);

      const customKey = JSON.stringify(p.customization);
      let rig = this.playerRigs.get(p.playerId);
      if (!rig || rig.customizationKey !== customKey) {
        if (rig) this.scene.remove(rig.root);
        rig = buildPlayerRig(p.customization);
        rig.root.position.set(p.x, p.y, p.z);
        this.scene.add(rig.root);
        this.playerRigs.set(p.playerId, rig);
      }

      // Visual self-ghost tint ONLY for verified Super Admin viewing themselves while Invisible
      const ghostSelf = p.playerId === this.localPlayerId && Boolean(this.adminGod?.invisible);
      rig.bodyGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
          obj.material.transparent = ghostSelf;
          obj.material.opacity = ghostSelf ? 0.42 : 1.0;
        }
      });

      const topCarry = p.carriedEggs[0] ?? null;
      const carryKey = topCarry ? `${topCarry.eggId}|${topCarry.eggSize}` : null;
      if (rig.carriedEggKey !== carryKey) {
        rig.carriedEggKey = carryKey;
        while (rig.carryMount.children.length > 0) {
          rig.carryMount.remove(rig.carryMount.children[0]);
        }
        if (topCarry && EGG_MAP[topCarry.eggId]) {
          const carryScale = EGG_SIZE_CONFIG[topCarry.eggSize]?.carryScale ?? 0.74;
          const eMesh = buildEggMesh(EGG_MAP[topCarry.eggId], topCarry.eggSize, 0, carryScale);
          rig.carryMount.add(eMesh);
        }
      }

      // Sync equipped 3D Boss Weapon in right hand
      const weaponId = p.equippedWeaponId ?? null;
      if (rig.equippedWeaponKey !== weaponId) {
        rig.equippedWeaponKey = weaponId;
        while (rig.weaponMount.children.length > 0) {
          rig.weaponMount.remove(rig.weaponMount.children[0]);
        }
        const wDef = getWeaponDef(weaponId);
        if (wDef) {
          rig.weaponMount.add(buildWeaponMesh(wDef));
        }
      }

      if (p.playerId !== this.localPlayerId) {
        this.playerTargets.set(p.playerId, {
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: p.yaw,
          anim: p.anim,
        });
      }

      const fKey =
        p.customization.petFormation +
        '|' +
        p.followerPets.map((fp) => `${fp.uid}:${fp.mutation}:${fp.size || 'N'}`).join('|');
      let fEntry = this.followerMeshes.get(p.playerId);
      if (!fEntry || fEntry.key !== fKey) {
        if (fEntry) this.scene.remove(fEntry.group);
        const fGroup = new THREE.Group();
        const formation = p.customization.petFormation || 'line';
        const count = p.followerPets.length;
        p.followerPets.forEach((fp, idx) => {
          const def = PET_MAP[fp.petId];
          if (!def) return;
          const petMesh = buildPetRig(def, fp.mutation, fp.size || 'Normal');
          if (formation === 'line') {
            petMesh.position.set(0, 0, -1.8 - idx * 1.45);
          } else if (formation === 'v_wing') {
            const side = idx % 2 === 0 ? -1 : 1;
            const rank = Math.floor(idx / 2) + 1;
            petMesh.position.set(side * rank * 1.25, 0, -1.4 - rank * 1.15);
          } else if (formation === 'orbit') {
            petMesh.userData.orbitIdx = idx;
            petMesh.userData.orbitTotal = Math.max(1, count);
          } else {
            // arc
            const frac = count <= 1 ? 0 : idx / (count - 1) - 0.5;
            const ang = frac * Math.PI * 0.75;
            petMesh.position.set(Math.sin(ang) * 2.4, 0, -Math.cos(ang) * 2.2);
          }
          petMesh.userData.formation = formation;
          petMesh.userData.phase = idx * 1.3;
          fGroup.add(petMesh);
        });
        fGroup.position.set(p.x, p.y, p.z);
        this.scene.add(fGroup);
        fEntry = { group: fGroup, key: fKey };
        this.followerMeshes.set(p.playerId, fEntry);
      }
    }

    for (const [pid, rig] of this.playerRigs.entries()) {
      if (!activePlayerIds.has(pid)) {
        this.scene.remove(rig.root);
        this.playerRigs.delete(pid);
        this.playerTargets.delete(pid);
        this.playerLastPos.delete(pid);
      }
    }
    for (const [pid, fe] of this.followerMeshes.entries()) {
      if (!activePlayerIds.has(pid)) {
        this.scene.remove(fe.group);
        this.followerMeshes.delete(pid);
      }
    }

    // 3. Sync Visible Egg Nests (generous cull range so Lv 1..50 eggs are always ready well ahead)
    const activeNestIds = new Set<string>();
    const nestCullDist = Math.max(380, this.drawRadius * 68);
    for (const nest of snapshot.nests) {
      if (Math.abs(nest.z - this.pz) > nestCullDist) continue;
      activeNestIds.add(nest.id);

      try {
        let vis = this.nestVisuals.get(nest.id);
        if (!vis) {
          const root = new THREE.Group();
          root.position.set(nest.x, 0, nest.z);

          const rarity = RARITY_ORDER[nest.rarityIndex] ?? 'Common';
          const rStyle = RARITY_STYLE[rarity];

          const dirtPatch = new THREE.Mesh(
            new THREE.CylinderGeometry(1.75, 1.95, 0.1, 14),
            new THREE.MeshStandardMaterial({
              color: nest.rarityIndex >= 5 ? '#3b0764' : '#78502b',
              roughness: 0.92,
            })
          );
          dirtPatch.position.y = 0.05;
          dirtPatch.receiveShadow = true;

          const nestRing = new THREE.Mesh(
            new THREE.TorusGeometry(1.18, 0.28, 10, 20),
            new THREE.MeshStandardMaterial({
              color: nest.rarityIndex >= 4 ? rStyle.hex : '#92400e',
              roughness: nest.rarityIndex >= 4 ? 0.28 : 0.88,
              metalness: nest.rarityIndex >= 5 ? 0.72 : 0.08,
              emissive: nest.rarityIndex >= 4 ? new THREE.Color(rStyle.hex) : new THREE.Color(0x000000),
              emissiveIntensity: nest.rarityIndex >= 5 ? 0.55 : nest.rarityIndex >= 4 ? 0.25 : 0,
            })
          );
          nestRing.rotation.x = Math.PI / 2;
          nestRing.position.y = 0.24;
          nestRing.castShadow = true;

          const returnRing = new THREE.Mesh(
            new THREE.TorusGeometry(1.85, 0.14, 8, 24),
            new THREE.MeshBasicMaterial({
              color: '#fef08a',
              transparent: true,
              opacity: 0.9,
            })
          );
          returnRing.rotation.x = Math.PI / 2;
          returnRing.position.y = 0.55;
          returnRing.visible = false;

          const eggSlot = new THREE.Group();
          eggSlot.position.y = 0.34;
          root.add(dirtPatch, nestRing, returnRing, eggSlot);
          this.scene.add(root);
          vis = { root, eggSlot, returnRing, eggKey: null, returnedFlashUntil: 0 };
          this.nestVisuals.set(nest.id, vis);
        }

        if (nest.returnedFlashUntil > vis.returnedFlashUntil && nest.returnedFlashUntil > Date.now()) {
          this.spawnBurst(nest.x, 1.2, nest.z, '#fef08a', 18);
        }
        vis.returnedFlashUntil = nest.returnedFlashUntil;

        const nextEggKey = nest.eggId ? `${nest.eggId}|${nest.eggSize}` : null;
        if (vis.eggKey !== nextEggKey) {
          vis.eggKey = nextEggKey;
          while (vis.eggSlot.children.length > 0) {
            vis.eggSlot.remove(vis.eggSlot.children[0]);
          }
          if (nest.eggId && EGG_MAP[nest.eggId]) {
            const eMesh = buildEggMesh(EGG_MAP[nest.eggId], nest.eggSize, 0);
            vis.eggSlot.add(eMesh);
          }
        }
      } catch (err) {
        console.error('Failed syncing egg nest', nest.id, err);
      }
    }
    for (const [nid, vis] of this.nestVisuals.entries()) {
      if (!activeNestIds.has(nid)) {
        this.scene.remove(vis.root);
        this.nestVisuals.delete(nid);
      }
    }

    // 4. Sync Visible Massive Bosses (Lv 1..50, progressive scale 2.1x -> 39.5x + event/admin scale!)
    const activeBossIds = new Set<string>();
    const giantEventBoost = snapshot.activeEvent?.id === 'giant_boss' ? 1.22 : 1.0;

    for (const b of snapshot.bosses) {
      if (Math.abs(b.z - this.pz) > nestCullDist + 80) continue;
      activeBossIds.add(b.id);
      try {
        const bossDef = BOSS_MAP[b.id] ?? getBossDef(b.levelId);
        let rig = this.bossRigs.get(b.id);
        if (!rig) {
          rig = buildBossRig(bossDef);
          rig.root.position.set(b.x, 0, b.z);
          rig.root.rotation.y = b.yaw;
          this.scene.add(rig.root);
          this.bossRigs.set(b.id, rig);
        }

        // Live scale updates (supports Giant Boss Surge event & Admin boss scale override!)
        const effectiveScale = (b.scale || bossDef.scale) * giantEventBoost;
        const dims = computeBossDisplayScale(bossDef, effectiveScale);
        rig.baseScaleX = dims.sx;
        rig.baseScaleY = dims.sy;
        rig.baseScaleZ = dims.sz;
        rig.visualHeight = dims.visualHeight;

        const prevState = this.bossPrevStates.get(b.id);
        if ((prevState === 'sleep' || prevState === 'return') && (b.state === 'wakeup' || b.state === 'alert' || b.state === 'chase')) {
          if (Math.abs(b.z - this.pz) < 85) {
            soundEngine.playBossRoar(bossDef.roarPitchHz);
            this.spawnBurst(b.x, Math.min(8, dims.visualHeight * 0.4), b.z, bossDef.auraColor, 24, 1.4);
            if (b.targetPlayerId === this.localPlayerId) {
              this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(0.85, 0.32 + effectiveScale * 0.015));
            }
          }
        }
        this.bossPrevStates.set(b.id, b.state);

        rig.root.userData.targetX = b.x;
        rig.root.userData.targetZ = b.z;
        rig.root.userData.targetYaw = b.yaw;
        rig.root.userData.state = b.state;
        rig.root.userData.targetPlayerId = b.targetPlayerId;
        rig.root.userData.chaseSpeed = b.chaseSpeed;
        rig.root.userData.runtimeScale = effectiveScale;
        rig.root.userData.levelId = b.levelId;
        rig.root.userData.hp = b.hp;
        rig.root.userData.maxHp = b.maxHp;
        rig.root.userData.defeatedUntil = b.defeatedUntil ?? 0;
      } catch (err) {
        console.error('Failed syncing boss', b.id, err);
      }
    }

    for (const [bid, rig] of this.bossRigs.entries()) {
      if (!activeBossIds.has(bid)) {
        this.scene.remove(rig.root);
        this.bossRigs.delete(bid);
        this.bossPrevStates.delete(bid);
        this.bossLastStepPhase.delete(bid);
      }
    }

    // 5. Sync Final Boss (ANIMUS WITCH HUNTER), Telegraphed Hazards & Shadow Minions
    const fb = snapshot.finalBoss;
    if (fb && this.finalBossRig) {
      this.finalBossRig.root.visible = true;
      const prevFbPhase = this.finalBossRig.root.userData.lastPhase as string | undefined;
      if (
        prevFbPhase !== fb.phase &&
        (fb.phase === 'awakening' || fb.phase === 'roar' || fb.phase === 'enraged') &&
        this.pz <= FINAL_BOSS_GATE_Z + 30
      ) {
        soundEngine.playBossRoar(95);
        this.shakeIntensity = Math.max(this.shakeIntensity, fb.phase === 'enraged' ? 0.9 : 0.6);
      }
      this.finalBossRig.root.userData.lastPhase = fb.phase;
      this.finalBossRig.root.userData.targetX = fb.x;
      this.finalBossRig.root.userData.targetZ = fb.z;
      this.finalBossRig.root.userData.targetYaw = fb.yaw;

      const activeHzIds = new Set<string>();
      for (const h of fb.hazards) {
        activeHzIds.add(h.id);
        let entry = this.finalBossHazardMeshes.get(h.id);
        if (!entry) {
          const group = new THREE.Group();
          group.position.set(h.x, 0.14, h.z);
          const colorHex = h.kind === 'area_nova' ? '#a855f7' : h.kind === 'dark_energy' ? '#c084fc' : '#f43f5e';
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(Math.max(0.5, h.radius - 0.8), h.radius, 36),
            new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
          );
          ring.rotation.x = -Math.PI / 2;
          const fill = new THREE.Mesh(
            new THREE.CircleGeometry(h.radius, 36),
            new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.28 })
          );
          fill.rotation.x = -Math.PI / 2;
          fill.position.y = -0.02;
          group.add(ring, fill);
          this.arenaHandle.root.add(group);
          entry = { group, fill, ring };
          this.finalBossHazardMeshes.set(h.id, entry);
        }
        const totalWindup = Math.max(1, h.impactAt - h.createdAt);
        const pct = THREE.MathUtils.clamp((Date.now() - h.createdAt) / totalWindup, 0.08, 1.0);
        entry.fill.scale.setScalar(h.triggered ? 1.06 : pct);
        (entry.fill.material as THREE.MeshBasicMaterial).opacity = h.triggered ? 0.62 : 0.25 + pct * 0.25;
      }
      for (const [hid, entry] of this.finalBossHazardMeshes.entries()) {
        if (!activeHzIds.has(hid)) {
          this.arenaHandle.root.remove(entry.group);
          this.finalBossHazardMeshes.delete(hid);
        }
      }

      const activeMinionIds = new Set<string>();
      for (const m of fb.minions) {
        activeMinionIds.add(m.id);
        let mesh = this.finalBossMinionMeshes.get(m.id);
        if (!mesh) {
          mesh = buildAnimusMinionMesh(Boolean(m.elite));
          mesh.position.set(m.x, 0, m.z);
          this.arenaHandle.root.add(mesh);
          this.finalBossMinionMeshes.set(m.id, mesh);
        }
        mesh.userData.targetX = m.x;
        mesh.userData.targetZ = m.z;
        mesh.userData.targetYaw = m.yaw;
        mesh.userData.elite = Boolean(m.elite);
      }
      for (const [mid, mesh] of this.finalBossMinionMeshes.entries()) {
        if (!activeMinionIds.has(mid)) {
          this.arenaHandle.root.remove(mesh);
          this.finalBossMinionMeshes.delete(mid);
        }
      }
    }
  }

  private clearAllEntities(): void {
    for (const r of this.playerRigs.values()) this.scene.remove(r.root);
    this.playerRigs.clear();
    this.playerTargets.clear();
    this.playerLastPos.clear();
    for (const f of this.followerMeshes.values()) this.scene.remove(f.group);
    this.followerMeshes.clear();
    for (const n of this.nestVisuals.values()) this.scene.remove(n.root);
    this.nestVisuals.clear();
    for (const b of this.bossRigs.values()) this.scene.remove(b.root);
    this.bossRigs.clear();
    this.bossPrevStates.clear();
    this.bossLastStepPhase.clear();
    for (const hz of this.finalBossHazardMeshes.values()) this.arenaHandle.root.remove(hz.group);
    this.finalBossHazardMeshes.clear();
    for (const mm of this.finalBossMinionMeshes.values()) this.arenaHandle.root.remove(mm);
    this.finalBossMinionMeshes.clear();
  }

  public setMobileMove(dx: number, dy: number): void {
    this.mobileJoyX = dx;
    this.mobileJoyY = dy;
  }

  public setMobileSprint(active: boolean): void {
    this.mobileSprinting = active;
  }

  public triggerJump(): void {
    this.activeTreadmillTier = null;
    this.jumpBufferTimer = 0.16;
  }

  public triggerInteract(): void {
    if (this.currentHint) {
      this.currentHint.action();
    }
  }

  public nudgeCamera(dx: number, dy: number): void {
    this.camYaw -= dx * 0.0065;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0055, 0.12, 1.05);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    soundEngine.unlockAudio();
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const activeWorld = this.isPlaying || this.mainLobbyActive;
    if (!activeWorld || this.inputPaused) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const code = e.code;
    if (code === 'Space') {
      e.preventDefault();
      if (this.isPlaying && this.adminGod?.fly) {
        this.heldKeys.add(code);
      } else {
        this.activeTreadmillTier = null;
        this.jumpBufferTimer = 0.16;
      }
      return;
    }
    if (code === 'KeyE' && !e.repeat) {
      this.triggerInteract();
      return;
    }
    if (code === 'KeyF' && !e.repeat && this.isPlaying) {
      this.triggerBossAttack();
      return;
    }
    this.heldKeys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
  };

  private onBlur = () => {
    this.clearInputs();
  };

  private onVisibilityChange = () => {
    if (document.hidden) {
      this.clearInputs();
    }
  };

  private tryClickPlantEgg(clientX: number, clientY: number): void {
    if (!this.isPlaying || this.inputPaused || !this.localPlayerId || !this.latestSnapshot) return;
    // Left-click inside the Final Boss Sanctum strikes ANIMUS WITCH HUNTER!
    if (this.pz <= FINAL_BOSS_GATE_Z + 28) {
      this.triggerBossAttack();
      return;
    }
    const me = this.latestSnapshot.players.find((p) => p.playerId === this.localPlayerId);
    if (!me || me.carriedEggs.length === 0) return;
    if (!me.hatchSlots.some((s) => !s.eggId)) return;
    const myBase = BASE_ANCHORS[me.baseIndex];
    if (!myBase || Math.hypot(this.px - myBase.x, this.pz - myBase.z) > 17.5) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    _ndc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);
    if (_raycaster.ray.intersectPlane(_basePlane, _planeHit)) {
      if (isInsideBase(_planeHit.x, _planeHit.z, me.baseIndex, me.baseLevel, 0.3)) {
        const clamped = clampToBase(_planeHit.x, _planeHit.z, me.baseIndex, me.baseLevel);
        this.onSend({ type: 'deposit_egg', x: clamped.x, z: clamped.z });
        this.spawnBurst(clamped.x, 0.85, clamped.z, '#22c55e', 14);
        soundEngine.playDeposit();
      }
    }
  }

  private onPointerDown = (e: PointerEvent) => {
    soundEngine.unlockAudio();
    if ((!this.isPlaying && !this.mainLobbyActive) || this.inputPaused) return;
    if (e.target !== this.renderer.domElement) return;
    this.isDraggingCamera = true;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if ((!this.isPlaying && !this.mainLobbyActive) || this.inputPaused) return;
    if (document.pointerLockElement === this.renderer.domElement) {
      this.camYaw -= e.movementX * 0.0032;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.0028, 0.12, 1.08);
      return;
    }
    if (!this.isDraggingCamera) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.camYaw -= dx * 0.0055;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0045, 0.12, 1.08);
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.isDraggingCamera && e.button === 0) {
      const moved = Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY);
      if (moved < 6) {
        this.tryClickPlantEgg(e.clientX, e.clientY);
      }
    }
    this.isDraggingCamera = false;
  };

  private onWheel = (e: WheelEvent) => {
    if ((!this.isPlaying && !this.mainLobbyActive) || this.inputPaused) return;
    if (e.target !== this.renderer.domElement) return;
    this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.012, 6.5, 72);
  };

  private onResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('resize', this.onResize);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastFrameTs) / 1000;
    this.lastFrameTs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
    } else {
      this.stepSimulation(dt);
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  };

  private resolveObstacleCollisions(curLevel: number): number {
    let supportY = groundHeightAt(this.px, this.pz);
    const radius = 0.55;
    const checkStart = Math.max(1, curLevel - 1);
    const checkEnd = Math.min(TOTAL_LEVELS, Math.max(1, curLevel + 1));

    for (let lv = checkStart; lv <= checkEnd; lv++) {
      const obsList = getLevelObstacles(lv);
      for (const ob of obsList) {
        const halfW = ob.w / 2 + radius;
        const halfD = ob.d / 2 + radius;
        const dx = this.px - ob.x;
        const dz = this.pz - ob.z;

        if (Math.abs(dx) < halfW && Math.abs(dz) < halfD) {
          if (this.py >= ob.h - 0.32) {
            supportY = Math.max(supportY, ob.h + 0.14);
          } else {
            const overlapX = halfW - Math.abs(dx);
            const overlapZ = halfD - Math.abs(dz);
            if (overlapX < overlapZ) {
              this.px += dx >= 0 ? overlapX : -overlapX;
            } else {
              this.pz += dz >= 0 ? overlapZ : -overlapZ;
            }
          }
        }
      }
    }
    return supportY;
  }

  private updateBiomeAtmosphere(dt: number, currentLevel: number): void {
    const lv = getLevelDef(Math.max(1, Math.min(TOTAL_LEVELS, currentLevel || 1)));
    const dampT = Math.min(1, dt * 2.2);

    if (currentLevel === 52) {
      // Dramatic crimson-violet eclipse sky inside the ANIMUS WITCH HUNTER Final Sanctum
      _targetBg.set('#140822');
      _targetFog.set('#1f0d36');
      _targetSun.set('#fda4af');
      _targetHemiSky.set('#c084fc');
      _targetHemiGround.set('#1e1b4b');
      _targetParticle.set('#f43f5e');
    } else {
      _targetBg.set(lv.skyHorizon);
      _targetFog.set(lv.fogColor);
      _targetSun.set(lv.sunColor);
      _targetHemiSky.set(lv.hemiSky);
      _targetHemiGround.set(lv.hemiGround);
      _targetParticle.set(lv.particleColor);
    }

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.lerp(_targetBg, dampT);
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.lerp(_targetFog, dampT);
    }
    this.sunLight.color.lerp(_targetSun, dampT);
    this.sunLight.intensity = THREE.MathUtils.damp(this.sunLight.intensity, currentLevel === 52 ? 1.4 : lv.sunIntensity, 2.5, dt);
    this.hemiLight.color.lerp(_targetHemiSky, dampT);
    this.hemiLight.groundColor.lerp(_targetHemiGround, dampT);
    this.arenaHandle.particleMat.color.lerp(_targetParticle, dampT);

    if (!this.arenaHandle.particles.visible) return;
    this.arenaHandle.particles.position.z = this.pz;
    const posAttr = this.arenaHandle.particles.geometry.attributes.position as THREE.BufferAttribute;
    const isRising =
      lv.particleMode === 'embers' ||
      lv.particleMode === 'bubbles' ||
      lv.particleMode === 'sparkles' ||
      lv.particleMode === 'gold';
    const fallSpeed =
      lv.particleMode === 'rain'
        ? -14
        : lv.particleMode === 'snow'
        ? -2.8
        : lv.particleMode === 'sand'
        ? -1.4
        : isRising
        ? 2.2
        : -0.9;
    const driftX = lv.particleMode === 'sand' ? 5.5 : lv.particleMode === 'leaves' ? 1.8 : 0.4;

    for (let i = 0; i < posAttr.count; i++) {
      let x = posAttr.getX(i) + driftX * dt;
      let y = posAttr.getY(i) + fallSpeed * dt;
      if (y < 0.4) y = 16.0;
      if (y > 16.5) y = 0.6;
      if (x > ARENA_HALF_WIDTH - 1) x = -(ARENA_HALF_WIDTH - 1);
      posAttr.setXY(i, x, y);
    }
    posAttr.needsUpdate = true;
  }

  private stepSimulation(dt: number): void {
    const nowWallMs = Date.now();
    soundEngine.tickLoops(dt);

    // Animate Sanctuary Orbs, Trophy, Chests & Treadmills
    this.arenaHandle.finishBeaconRing.rotation.z = this.elapsed * 0.6;
    const trophyCore = this.arenaHandle.finishTrophy.getObjectByName('trophyCore');
    if (trophyCore) {
      trophyCore.rotation.y = this.elapsed * 1.3;
      trophyCore.position.y = 4.6 + Math.sin(this.elapsed * 2.5) * 0.35;
    }

    this.arenaHandle.forgeFlameOrb.rotation.y = this.elapsed * 2.4;
    this.arenaHandle.forgeFlameOrb.position.y = 1.72 + Math.sin(this.elapsed * 4.5) * 0.14;
    this.arenaHandle.hallEggOrb.rotation.y = this.elapsed * 1.6;
    this.arenaHandle.hallEggOrb.position.y = 2.35 + Math.sin(this.elapsed * 2.8) * 0.16;
    this.arenaHandle.resetPanelOrb.rotation.y = this.elapsed * 2.6;
    this.arenaHandle.resetPanelOrb.position.y = 3.35 + Math.sin(this.elapsed * 3.8) * 0.16;
    this.arenaHandle.luckyWheelDisc.rotation.z = -this.elapsed * 0.55;
    this.arenaHandle.armoryGodslayerGroup.rotation.y = this.elapsed * 1.15;
    this.arenaHandle.armoryGodslayerGroup.position.y = 2.55 + Math.sin(this.elapsed * 2.5) * 0.2;

    // Timed Opaque Base Line Layer Animation (rises smoothly for 10s every 2 min!)
    const waveActive = Boolean(this.latestSnapshot?.eggResetWave?.active);
    const barrierGrp = this.arenaHandle.opaqueBarrierGroup;
    const targetBarrierY = waveActive ? 0 : -16;
    if (waveActive) {
      barrierGrp.visible = true;
      if (this.arenaHandle.opaqueBarrierMat.map) {
        this.arenaHandle.opaqueBarrierMat.map.offset.x = (this.elapsed * 0.14) % 1;
      }
      this.arenaHandle.opaqueBarrierMat.emissiveIntensity = 0.4 + Math.sin(this.elapsed * 6) * 0.18;
    }
    barrierGrp.position.y = THREE.MathUtils.damp(barrierGrp.position.y, targetBarrierY, 6.5, dt);
    if (!waveActive && barrierGrp.position.y < -15.4) {
      barrierGrp.visible = false;
    }

    const shopOrb = this.arenaHandle.trailShopArch.getObjectByName('trailShopOrb');
    if (shopOrb) {
      shopOrb.rotation.y = this.elapsed * 1.8;
      shopOrb.position.y = 1.65 + Math.sin(this.elapsed * 3) * 0.18;
    }

    for (const chunk of this.arenaHandle.activeChunks.values()) {
      if (chunk.chestBeacon && chunk.chestBeacon.visible) {
        chunk.chestBeacon.rotation.y = this.elapsed * 2.2;
        chunk.chestBeacon.position.y = 2.05 + Math.sin(this.elapsed * 3.6 + chunk.levelId) * 0.2;
      }
    }

    for (const belt of this.arenaHandle.treadmillBelts) {
      const isRunningOnBelt =
        this.activeTreadmillTier === belt.tier ||
        Boolean(this.latestSnapshot?.players.some((p) => p.onTreadmillTier === belt.tier));
      const speed = isRunningOnBelt ? 2.4 + belt.tier * 0.45 : 0.35 + belt.tier * 0.08;
      belt.tex.offset.y = (belt.tex.offset.y - speed * dt) % 1;
      belt.accentRing.rotation.z = this.elapsed * (isRunningOnBelt ? 2.5 : 0.5);
    }

    // Meteor Shower Special Event Sky Streaks!
    if (this.latestSnapshot?.activeEvent?.id === 'meteor_shower') {
      this.meteorSpawnAccum += dt;
      if (this.meteorSpawnAccum >= 0.45) {
        this.meteorSpawnAccum = 0;
        const mx = (Math.random() - 0.5) * 38;
        const mz = this.pz - 10 - Math.random() * 55;
        this.spawnBurst(mx, 22, mz, '#38bdf8', 5, 1.3);
      }
    }

    // Base Pets & Hatching Eggs
    for (const b of this.arenaHandle.baseSlots) {
      for (const child of b.dynamicGroup.children) {
        if (child.name === 'basePet') {
          const ph = (child.userData.phase as number) || 0;
          child.position.y = 0.36 + Math.abs(Math.sin(this.elapsed * 3.4 + ph)) * 0.24;
          child.rotation.y = Math.PI + Math.sin(this.elapsed * 1.1 + ph) * 0.35;
        } else if (child.name === 'readyEgg') {
          child.position.y = 0.85 + Math.abs(Math.sin(this.elapsed * 7.2)) * 0.32;
          child.rotation.z = Math.sin(this.elapsed * 18) * 0.18;
        } else if (child.name === 'crackingEgg') {
          child.rotation.z = Math.sin(this.elapsed * 11) * 0.09;
          child.rotation.y = this.elapsed * 1.1;
        } else if (child.name === 'incubatingEgg') {
          child.rotation.y = this.elapsed * 0.7;
          child.rotation.z = Math.sin(this.elapsed * 4.2) * 0.03;
        }
      }
    }

    for (const vis of this.nestVisuals.values()) {
      vis.eggSlot.position.y = 0.4 + Math.sin(this.elapsed * 2.6 + vis.root.position.x * 0.4) * 0.09;
      vis.eggSlot.rotation.y = this.elapsed * 0.78;
      const eggMesh = vis.eggSlot.children[0];
      if (eggMesh) {
        const ring1 = eggMesh.getObjectByName('orbitRing');
        if (ring1) ring1.rotation.z = this.elapsed * 2.2;
        const ring2 = eggMesh.getObjectByName('orbitRing2');
        if (ring2) ring2.rotation.z = -this.elapsed * 1.75;
      }
      const flashing = nowWallMs < vis.returnedFlashUntil;
      vis.returnRing.visible = flashing;
      if (flashing) {
        const pulse = 1 + Math.sin(this.elapsed * 12) * 0.25;
        vis.returnRing.scale.setScalar(pulse);
        vis.returnRing.position.y = 0.55 + Math.sin(this.elapsed * 8) * 0.35;
      }
    }

    for (const p of this.burstPool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
      } else {
        p.vy -= 12 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += 5 * dt;
        p.mesh.scale.setScalar(p.life / p.maxLife);
      }
    }

    for (const t of this.trailPool) {
      if (t.life <= 0) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.mesh.visible = false;
      } else {
        const frac = t.life / t.maxLife;
        t.mesh.scale.set(frac, frac, frac * 1.2);
        (t.mesh.material as THREE.MeshBasicMaterial).opacity = frac * 0.78;
      }
    }

    if (this.sceneMode === 'main_lobby') {
      this.mainLobbyHandle.update(this.elapsed, dt);

      // Animate remote Main Lobby players (supports 60+ simultaneous players smoothly!)
      for (const [pid, target] of this.mainLobbyTargets.entries()) {
        const rig = this.mainLobbyRigs.get(pid);
        if (!rig) continue;
        rig.root.position.x = THREE.MathUtils.damp(rig.root.position.x, target.x, 11, dt);
        rig.root.position.y = THREE.MathUtils.damp(rig.root.position.y, target.y, 11, dt);
        rig.root.position.z = THREE.MathUtils.damp(rig.root.position.z, target.z, 11, dt);
        let dYaw = target.yaw - rig.root.rotation.y;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        rig.root.rotation.y += dYaw * Math.min(1, 11 * dt);
        updatePlayerRigAnim(rig, target.anim, this.elapsed, false, dt, 1, 0);
      }

      if (!this.mainLobbyActive || !this.localPlayerId) {
        const ang = this.elapsed * 0.14;
        this.camera.position.set(Math.sin(ang) * 28, 15.5 + Math.sin(this.elapsed * 0.4) * 1.4, Math.cos(ang) * 28);
        this.camera.lookAt(0, 4.2, -10);
        return;
      }

      // Walkable Main Lobby Social Hub local player controller
      let ix = this.inputPaused ? 0 : this.mobileJoyX;
      let iz = this.inputPaused ? 0 : this.mobileJoyY;
      if (!this.inputPaused) {
        if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) iz -= 1;
        if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) iz += 1;
        if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) ix -= 1;
        if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) ix += 1;
      }
      const inLen = Math.hypot(ix, iz);
      if (inLen > 1) {
        ix /= inLen;
        iz /= inLen;
      }
      const sprint = (this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight') || this.mobileSprinting) && inLen > 0.1;
      const spd = sprint ? 16.5 : 11.2;
      let targetVx = 0;
      let targetVz = 0;
      if (inLen > 0.08) {
        const sinY = Math.sin(this.camYaw);
        const cosY = Math.cos(this.camYaw);
        _moveDir.set(ix * cosY + iz * sinY, 0, -ix * sinY + iz * cosY).normalize();
        targetVx = _moveDir.x * spd;
        targetVz = _moveDir.z * spd;
      }
      this.vx = THREE.MathUtils.damp(this.vx, targetVx, 16, dt);
      this.vz = THREE.MathUtils.damp(this.vz, targetVz, 16, dt);
      this.px += this.vx * dt;
      this.pz += this.vz * dt;

      // Keep outside central fountain basin (radius 6.1m) and inside Main Lobby park balustrade
      const fDist = Math.hypot(this.px, this.pz);
      if (fDist < 6.2 && fDist > 0.01) {
        this.px = (this.px / fDist) * 6.2;
        this.pz = (this.pz / fDist) * 6.2;
      }
      const parkR = Math.hypot(this.px, this.pz);
      if (parkR > MAIN_LOBBY_RADIUS - 2.0) {
        this.px = (this.px / parkR) * (MAIN_LOBBY_RADIUS - 2.0);
        this.pz = (this.pz / parkR) * (MAIN_LOBBY_RADIUS - 2.0);
      }

      if (this.onGround) this.coyoteTimer = 0.12;
      else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
      if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
        this.vy = 11.2;
        this.onGround = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
      }
      this.vy -= 28 * dt;
      this.py += this.vy * dt;
      if (this.py <= 0) {
        this.py = 0;
        this.vy = 0;
        this.onGround = true;
      }

      const curSpeed = Math.hypot(this.vx, this.vz);
      let hubAnim: AnimationState = !this.onGround ? (this.vy > 0 ? 'jump' : 'fall') : curSpeed > 0.4 ? (sprint ? 'sprint' : 'run') : 'idle';
      if (curSpeed > 0.3) {
        const targetYaw = Math.atan2(this.vx, this.vz);
        let diff = targetYaw - this.pyaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.pyaw += diff * (1 - Math.exp(-15 * dt));
      }

      const myHubRig = this.mainLobbyRigs.get(this.localPlayerId);
      if (myHubRig) {
        myHubRig.root.position.set(this.px, this.py, this.pz);
        myHubRig.root.rotation.y = this.pyaw;
        updatePlayerRigAnim(myHubRig, hubAnim, this.elapsed, false, dt, curSpeed / 12, 0);
      }

      // Third-person Main Lobby camera
      const horizDist = Math.cos(this.camPitch) * this.camDist;
      const vertDist = Math.sin(this.camPitch) * this.camDist;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.px + Math.sin(this.camYaw) * horizDist, 12, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, Math.max(2.0, this.py + 2.8 + vertDist), 12, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.pz + Math.cos(this.camYaw) * horizDist, 12, dt);
      this.camLookX = THREE.MathUtils.damp(this.camLookX, this.px, 14, dt);
      this.camLookY = THREE.MathUtils.damp(this.camLookY, this.py + 2.0, 14, dt);
      this.camLookZ = THREE.MathUtils.damp(this.camLookZ, this.pz, 14, dt);
      this.camera.lookAt(this.camLookX, this.camLookY, this.camLookZ);

      this.sunLight.position.set(this.px + 28, this.py + 58, this.pz + 24);
      this.sunLight.target.position.set(this.px, 0, this.pz);

      const nowMs = performance.now();
      if (nowMs - this.lastMainLobbyMoveSendAt >= 65) {
        this.lastMainLobbyMoveSendAt = nowMs;
        this.onSend({
          type: 'main_lobby_move',
          x: Math.round(this.px * 100) / 100,
          y: Math.round(this.py * 100) / 100,
          z: Math.round(this.pz * 100) / 100,
          yaw: Math.round(this.pyaw * 1000) / 1000,
          anim: hubAnim,
        });
      }

      // Context landmark prompt when walking near Main Lobby portals/pavilions
      if (nowMs - this.lastHudPushAt >= 110) {
        this.lastHudPushAt = nowMs;
        let hubHint: InteractionHint | null = null;
        if (Math.hypot(this.px - MAIN_LOBBY_PORTAL_POS.x, this.pz - MAIN_LOBBY_PORTAL_POS.z) < 7.8) {
          hubHint = {
            label: 'PLAY — ENTER EGG WORLD',
            sublabel: 'Auto-matchmake into an available 50-Level Public Arena',
            accent: '#10b981',
            action: () => this.onMainLobbyAction?.('play'),
          };
        } else if (Math.hypot(this.px - MAIN_LOBBY_LEADERBOARD_POS.x, this.pz - MAIN_LOBBY_LEADERBOARD_POS.z) < 8.2) {
          hubHint = {
            label: 'Inspect Global Leaderboard',
            sublabel: 'Top 50 Richest · Highest Level · Pet Collectors · Boss Hunters',
            accent: '#fbbf24',
            action: () => this.onMainLobbyAction?.('leaderboard'),
          };
        } else if (Math.hypot(this.px - MAIN_LOBBY_PUBLIC_BOARD_POS.x, this.pz - MAIN_LOBBY_PUBLIC_BOARD_POS.z) < 8.5) {
          hubHint = {
            label: 'Browse Public Servers',
            sublabel: '25+ Auto-Scaling Public Lobbies (3–5 Players)',
            accent: '#38bdf8',
            action: () => this.onMainLobbyAction?.('public_servers'),
          };
        } else if (Math.hypot(this.px - MAIN_LOBBY_PRIVATE_GAZEBO_POS.x, this.pz - MAIN_LOBBY_PRIVATE_GAZEBO_POS.z) < 8.5) {
          hubHint = {
            label: 'Create or Join Private Lobby',
            sublabel: 'Invite link · 3–5 players · Host kick & transfer controls',
            accent: '#c084fc',
            action: () => this.onMainLobbyAction?.('private_lobby'),
          };
        }
        this.currentHint = hubHint;
        this.onHudUpdate({
          stamina: 100,
          inSafeZone: true,
          currentLevel: 0,
          progressPct: 0,
          distanceToFinish: 0,
          speedStat: spd,
          slowMode: false,
          hint: hubHint,
          nearbyGuardAlert: false,
          activeBossName: null,
          activeBossState: null,
          activeBossSpeed: null,
          activeBossScale: null,
          activeBiomeName: 'Main Lobby — Central Player Hub',
          onTreadmillTier: null,
          isKnockedDown: false,
          activeEvent: null,
          pendingTradeCount: 0,
          eggResetWave: null,
          nearbyBoss: null,
        });
      }
      return;
    }

    if (!this.isPlaying || !this.localPlayerId) {
      const swayX = Math.sin(this.elapsed * 0.28) * 10.5;
      const glideZ = 46 - ((this.elapsed * 3.2) % 34);
      this.camera.position.set(swayX, 11.5 + Math.sin(this.elapsed * 0.5) * 1.6, glideZ);
      this.camera.lookAt(swayX * 0.25, 4.5, glideZ - 58);
      return;
    }

    const meState = this.latestSnapshot?.players.find((p) => p.playerId === this.localPlayerId);
    // Instant get-up: never freeze or faint the player on the ground!
    const isKnockedDown = false;
    const topCarried = meState?.carriedEggs[0] ?? null;
    const carrying = Boolean(topCarried);
    const isHeavyCarry = topCarried?.eggSize === 'Giant' || topCarried?.eggSize === 'Mega';

    const godFly = Boolean(this.adminGod?.fly);
    const godNoclip = Boolean(this.adminGod?.noclip);
    const godInfSprint = Boolean(this.adminGod?.infiniteSprint);
    const godSpeedMult = this.adminGod ? Math.max(1, Math.min(15, this.adminGod.speedMultiplier || 1)) : 1;

    // 1. Local Player Smooth Movement & Admin God Physics
    let ix = this.inputPaused ? 0 : this.mobileJoyX;
    let iz = this.inputPaused ? 0 : this.mobileJoyY;
    if (!this.inputPaused) {
      if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) iz -= 1;
      if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) iz += 1;
      if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) ix -= 1;
      if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) ix += 1;
    }

    const inputLen = Math.hypot(ix, iz);
    if (inputLen > 1) {
      ix /= inputLen;
      iz /= inputLen;
    }

    if (this.activeTreadmillTier && (inputLen > 0.15 || godFly)) {
      this.activeTreadmillTier = null;
    }

    const sprintLv = this.localProfile?.upgrades.sprintDuration ?? 0;
    const carrySpdLv = this.localProfile?.upgrades.carrySpeed ?? 0;

    const wantSprint =
      !this.slowMode &&
      !this.activeTreadmillTier &&
      (this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight') || this.mobileSprinting) &&
      inputLen > 0.1;

    const staminaDrain = 26 / (1 + sprintLv * 0.22);
    const staminaRegen = 22 * (1 + sprintLv * 0.14);

    const isSprinting = wantSprint && (godInfSprint || this.stamina > 2);
    if (godInfSprint) {
      this.stamina = 100;
    } else if (isSprinting) {
      this.stamina = Math.max(0, this.stamina - staminaDrain * dt);
    } else {
      this.stamina = Math.min(100, this.stamina + staminaRegen * dt);
    }

    const fullRunSpeed = this.localProfile ? getPlayerRunSpeed(this.localProfile) : 10.0;
    const carryMult = carrying
      ? Math.min(1.0, (isHeavyCarry ? 0.68 : 0.74) + carrySpdLv * 0.015)
      : 1.0;
    const slowMult = this.slowMode ? 0.48 : 1.0;
    const moveSpeed = fullRunSpeed * (isSprinting ? 1.44 : 1.0) * carryMult * slowMult * godSpeedMult;

    let anim: AnimationState = 'idle';
    let turnRate = 0;
    let speedRatio = 0;

    if (this.activeTreadmillTier) {
      const pad = TREADMILL_PADS.find((p) => p.tier === this.activeTreadmillTier);
      if (pad) {
        this.px = pad.x;
        this.pz = pad.z;
        this.vx = 0;
        this.vz = 0;
        this.py = 0.36;
        this.pyaw = pad.facingYaw;
        this.onGround = true;
        anim = 'treadmill';
        speedRatio = 1.15;
        if (performance.now() - this.lastTreadmillTrainAt >= 500) {
          this.lastTreadmillTrainAt = performance.now();
          this.onSend({ type: 'train_treadmill', tier: this.activeTreadmillTier });
        }
      } else {
        this.activeTreadmillTier = null;
      }
    } else {
      let targetVx = 0;
      let targetVz = 0;
      if (inputLen > 0.08) {
        const sinY = Math.sin(this.camYaw);
        const cosY = Math.cos(this.camYaw);
        const wx = ix * cosY + iz * sinY;
        const wz = -ix * sinY + iz * cosY;
        _moveDir.set(wx, 0, wz).normalize();
        const scaledMag = Math.min(1, inputLen);
        targetVx = _moveDir.x * moveSpeed * scaledMag;
        targetVz = _moveDir.z * moveSpeed * scaledMag;
      }

      // Smooth frame-rate independent velocity damping (crisp starts, silk stops, zero slide!)
      const velLambda = inputLen > 0.08 ? 16 : 19;
      this.vx = THREE.MathUtils.damp(this.vx, targetVx, velLambda, dt);
      this.vz = THREE.MathUtils.damp(this.vz, targetVz, velLambda, dt);
      const horizSpeed = Math.hypot(this.vx, this.vz);
      if (inputLen <= 0.08 && horizSpeed < 0.08) {
        this.vx = 0;
        this.vz = 0;
      }

      if (inputLen > 0.08) {
        this.lastLocalMoveAt = performance.now();
      }

      // Sub-step high-speed horizontal movement + obstacle collision so fast Lv.30-50 runners never snag or tunnel!
      const minAllowedZ = godNoclip ? ARENA_NORTH_WALL_Z - 60 : ARENA_NORTH_WALL_Z + 2.5;
      const maxAllowedZ = godNoclip ? START_BACK_Z + 40 : START_BACK_Z - 1.8;
      const stepDx = this.vx * dt;
      const stepDz = this.vz * dt;
      const stepLen = Math.hypot(stepDx, stepDz);
      const subSteps = godNoclip ? 1 : Math.min(6, Math.max(1, Math.ceil(stepLen / 1.6)));
      let steppedGroundY = groundHeightAt(this.px, this.pz);

      for (let s = 0; s < subSteps; s++) {
        this.px += stepDx / subSteps;
        this.pz = THREE.MathUtils.clamp(this.pz + stepDz / subSteps, minAllowedZ, maxAllowedZ);
        const hwStep = getArenaHalfWidthAtZ(this.pz);
        const maxPlayXStep = godNoclip ? hwStep + 40 : hwStep - 1.0;
        this.px = THREE.MathUtils.clamp(this.px, -maxPlayXStep, maxPlayXStep);
        if (!godNoclip) {
          steppedGroundY = Math.max(steppedGroundY, this.resolveObstacleCollisions(getLevelAtZ(this.pz)));
          this.px = THREE.MathUtils.clamp(this.px, -maxPlayXStep, maxPlayXStep);
          this.pz = THREE.MathUtils.clamp(this.pz, minAllowedZ, maxAllowedZ);
        }
      }

      const curSpeed = Math.hypot(this.vx, this.vz);
      speedRatio = curSpeed / Math.max(1, fullRunSpeed * godSpeedMult);

      if (curSpeed > 0.25) {
        const targetYaw = Math.atan2(this.vx, this.vz);
        let diff = targetYaw - this.pyaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const stepYaw = diff * (1 - Math.exp(-15 * dt));
        this.pyaw += stepYaw;
        turnRate = stepYaw / Math.max(0.008, dt);

        anim = godFly
          ? 'fly'
          : carrying
          ? isHeavyCarry
            ? 'carry_heavy'
            : 'carry'
          : isSprinting
          ? 'sprint'
          : this.slowMode
          ? 'walk'
          : speedRatio > 0.52
          ? 'run'
          : 'walk';
      }
      // Keep steppedGroundY in scope via local ground lookup right below
      void steppedGroundY;
    }

    // Outer Arena Boundary Enforcement + Active Opaque Reset Layer Base Line Seal!
    const minAllowedZ = godNoclip
      ? ARENA_NORTH_WALL_Z - 60
      : waveActive
      ? SAFE_ZONE_Z + 1.2
      : ARENA_NORTH_WALL_Z + 2.5;
    const maxAllowedZ = godNoclip ? START_BACK_Z + 40 : START_BACK_Z - 1.8;
    this.pz = THREE.MathUtils.clamp(this.pz, minAllowedZ, maxAllowedZ);
    const hwAtZ = getArenaHalfWidthAtZ(this.pz);
    const maxPlayX = godNoclip ? hwAtZ + 40 : hwAtZ - 1.0;
    this.px = THREE.MathUtils.clamp(this.px, -maxPlayX, maxPlayX);

    const currentLevel = getLevelAtZ(this.pz);
    this.updateBiomeAtmosphere(dt, currentLevel);

    const groundY = this.activeTreadmillTier
      ? 0.36
      : godNoclip
      ? 0
      : this.resolveObstacleCollisions(currentLevel);

    this.px = THREE.MathUtils.clamp(this.px, -maxPlayX, maxPlayX);
    this.pz = THREE.MathUtils.clamp(this.pz, minAllowedZ, maxAllowedZ);

    // Stream visible level chunks
    const streamCenter = Math.max(1, Math.min(TOTAL_LEVELS, currentLevel || 1));
    if (streamCenter !== this.lastStreamCenterLevel) {
      this.lastStreamCenterLevel = streamCenter;
      this.arenaHandle.syncVisibleLevels(streamCenter, TOTAL_LEVELS, this.drawRadius, this.openedChestSet);
    }

    // Vertical physics: Fly Mode vs Standard Gravity + Jump
    if (godFly) {
      const flySpeed = 16 * Math.min(4, godSpeedMult);
      if (!this.inputPaused && this.heldKeys.has('Space')) {
        this.py += flySpeed * dt;
      } else if (!this.inputPaused && (this.heldKeys.has('KeyC') || this.heldKeys.has('ControlLeft'))) {
        this.py -= flySpeed * dt;
      }
      this.py = THREE.MathUtils.clamp(this.py, godNoclip ? 0 : groundY, 95);
      this.vy = 0;
      this.onGround = this.py <= groundY + 0.05;
      if (!this.onGround) anim = 'fly';
    } else if (!this.activeTreadmillTier) {
      if (this.onGround) {
        this.coyoteTimer = 0.12;
      } else {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      }
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

      if (!isKnockedDown && this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
        this.vy = 11.8;
        this.onGround = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
      }

      this.vy -= 28 * dt;
      this.py += this.vy * dt;
      if (this.py <= groundY) {
        this.py = groundY;
        this.vy = 0;
        this.onGround = true;
      } else {
        this.onGround = false;
      }
    }

    if (this.hurtFlinchTimer > 0) {
      this.hurtFlinchTimer = Math.max(0, this.hurtFlinchTimer - dt);
      if (anim === 'idle') anim = 'hurt';
    }
    if (this.stealAnimTimer > 0) {
      this.stealAnimTimer -= dt;
      anim = 'steal';
    } else if (this.victoryAnimTimer > 0) {
      this.victoryAnimTimer -= dt;
      anim = 'victory';
    } else if (!this.onGround && !this.activeTreadmillTier && !godFly) {
      anim = this.vy > 0 ? 'jump' : 'fall';
    }

    const localRig = this.playerRigs.get(this.localPlayerId);
    if (localRig) {
      localRig.root.position.set(this.px, this.py, this.pz);
      localRig.root.rotation.y = this.pyaw;
      updatePlayerRigAnim(localRig, anim, this.elapsed, carrying, dt, speedRatio, turnRate);
    }

    // Live 3D Base Egg Planting Ring
    if (
      meState &&
      carrying &&
      !isKnockedDown &&
      meState.hatchSlots.some((s) => !s.eggId) &&
      isInsideBase(this.px, this.pz, meState.baseIndex, meState.baseLevel, 1.3)
    ) {
      const target = clampToBase(
        this.px + Math.sin(this.pyaw) * 1.45,
        this.pz + Math.cos(this.pyaw) * 1.45,
        meState.baseIndex,
        meState.baseLevel
      );
      this.plantPreviewRing.visible = true;
      this.plantPreviewRing.position.set(target.x, 0.39, target.z);
      const pulse = 0.94 + Math.sin(this.elapsed * 6.5) * 0.08;
      this.plantPreviewRing.scale.setScalar(pulse);
    } else {
      this.plantPreviewRing.visible = false;
    }

    // Floating 3D Objective Guide Arrow & Base Return Beacon
    let guideTargetX: number | null = null;
    let guideTargetZ: number | null = null;
    let guideEmerald = false;
    let showBaseBeacon = false;

    if (meState && !isKnockedDown) {
      const myBase = BASE_ANCHORS[meState.baseIndex];
      const readySlot = meState.hatchSlots.find((s) => s.eggId && s.ready);
      if (carrying && myBase) {
        guideTargetX = myBase.x;
        guideTargetZ = myBase.z;
        guideEmerald = true;
        showBaseBeacon = true;
      } else if (readySlot && myBase) {
        const sp = getSlotWorldPos(meState.baseIndex, readySlot);
        guideTargetX = sp.x;
        guideTargetZ = sp.z;
        guideEmerald = true;
        showBaseBeacon = true;
      } else if ((this.localProfile?.pets.length ?? 0) === 0 && this.latestSnapshot) {
        // First-minute visual onboarding: point clearly to the nearest available Lv.1 starter egg
        let bestDistSq = Infinity;
        for (const nest of this.latestSnapshot.nests) {
          if (nest.levelId !== 1 || !nest.eggId || nest.stolenByPlayerId) continue;
          const dx = nest.x - this.px;
          const dz = nest.z - this.pz;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            guideTargetX = nest.x;
            guideTargetZ = nest.z;
          }
        }
      }

      if (showBaseBeacon && myBase) {
        this.baseBeaconMesh.visible = true;
        this.baseBeaconMesh.position.set(myBase.x, 13.2, myBase.z);
        this.baseBeaconMesh.rotation.y = this.elapsed * 0.9;
        this.baseBeaconMat.opacity = 0.19 + Math.sin(this.elapsed * 4.2) * 0.07;
      } else {
        this.baseBeaconMesh.visible = false;
      }
    } else {
      this.baseBeaconMesh.visible = false;
    }

    if (guideTargetX !== null && guideTargetZ !== null) {
      const dx = guideTargetX - this.px;
      const dz = guideTargetZ - this.pz;
      const dist = Math.hypot(dx, dz);
      if (dist > 3.6) {
        this.guideArrowGroup.visible = true;
        const bob = Math.sin(this.elapsed * 5.2) * 0.16;
        const yawToTarget = Math.atan2(dx, dz);
        this.guideArrowGroup.position.set(
          this.px + Math.sin(yawToTarget) * 1.15,
          this.py + 2.65 + bob,
          this.pz + Math.cos(yawToTarget) * 1.15
        );
        this.guideArrowGroup.rotation.y = yawToTarget;
        this.guideArrowMat.color.set(guideEmerald ? '#34d399' : '#fbbf24');
        this.guideArrowMat.emissive.set(guideEmerald ? '#10b981' : '#f59e0b');
      } else {
        this.guideArrowGroup.visible = false;
      }
    } else {
      this.guideArrowGroup.visible = false;
    }

    // Detect progressive egg crack stages -> play egg crack.mp3 ONCE per crack!
    if (meState) {
      for (const slot of meState.hatchSlots) {
        if (!slot.eggId || !slot.startedAt || !slot.hatchAt) {
          this.slotCrackCache.delete(slot.slotIndex);
          continue;
        }
        const eggKey = `${slot.eggId}:${slot.startedAt}`;
        const pct = slot.ready
          ? 1
          : (nowWallMs - slot.startedAt) / Math.max(1, slot.hatchAt - slot.startedAt);
        const stage = slot.ready || pct >= 0.72 ? 2 : pct >= 0.35 ? 1 : 0;
        const prev = this.slotCrackCache.get(slot.slotIndex);
        if (!prev || prev.eggKey !== eggKey) {
          this.slotCrackCache.set(slot.slotIndex, { eggKey, stage });
        } else if (stage > prev.stage) {
          prev.stage = stage;
          soundEngine.playEggCrack();
        }
      }
    }

    // Treadmill audio loop — plays only while actively training on a treadmill
    soundEngine.setTreadmillActive(this.activeTreadmillTier !== null);

    // 2. Remote Players, Pet Formations, Running Trails & Custom Run Effects
    this.trailSpawnAccum += dt;
    const emitTrails = this.trailSpawnAccum >= 0.045;
    if (emitTrails) this.trailSpawnAccum = 0;

    for (const [pid, target] of this.playerTargets.entries()) {
      const rig = this.playerRigs.get(pid);
      if (!rig) continue;
      rig.root.position.x = THREE.MathUtils.damp(rig.root.position.x, target.x, 12, dt);
      rig.root.position.y = THREE.MathUtils.damp(rig.root.position.y, target.y, 12, dt);
      rig.root.position.z = THREE.MathUtils.damp(rig.root.position.z, target.z, 12, dt);
      let dYaw = target.yaw - rig.root.rotation.y;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      rig.root.rotation.y += dYaw * Math.min(1, 12 * dt);
      const pState = this.latestSnapshot?.players.find((p) => p.playerId === pid);
      updatePlayerRigAnim(rig, target.anim, this.elapsed, Boolean(pState && pState.carriedEggs.length > 0), dt, 1, 0);
    }

    if (emitTrails && this.latestSnapshot) {
      for (const p of this.latestSnapshot.players) {
        const rig = this.playerRigs.get(p.playerId);
        if (!rig) continue;
        const trailDef = getTrailDef(p.equippedTrailId);
        const runFx = RUN_EFFECTS.find((r) => r.id === p.customization.runEffectId) ?? RUN_EFFECTS[0];
        const curX = rig.root.position.x;
        const curZ = rig.root.position.z;
        const prev = this.playerLastPos.get(p.playerId);
        const movedDist = prev ? Math.hypot(curX - prev.x, curZ - prev.z) : 0;
        this.playerLastPos.set(p.playerId, { x: curX, z: curZ });

        const isActivelyRunning = movedDist > 0.08 || p.onTreadmillTier !== null;
        if (isActivelyRunning) {
          const backX = curX - Math.sin(rig.root.rotation.y) * 0.55;
          const backZ = curZ - Math.cos(rig.root.rotation.y) * 0.55;
          if (trailDef) {
            this.spawnTrailNode(
              backX,
              rig.root.position.y,
              backZ,
              rig.root.rotation.y,
              trailDef.primaryColor,
              Boolean(trailDef.isRainbow),
              1.0
            );
          } else if (runFx && this.graphicsQuality !== 'low') {
            this.spawnTrailNode(
              backX,
              rig.root.position.y - 0.35,
              backZ,
              rig.root.rotation.y,
              runFx.color,
              false,
              0.42
            );
          }
        }
      }
    }

    // Follower Pets with Formations (line | arc | orbit | v_wing)
    for (const [pid, fEntry] of this.followerMeshes.entries()) {
      const rig = this.playerRigs.get(pid);
      if (!rig) continue;
      fEntry.group.position.x = THREE.MathUtils.damp(fEntry.group.position.x, rig.root.position.x, 7, dt);
      fEntry.group.position.z = THREE.MathUtils.damp(fEntry.group.position.z, rig.root.position.z, 7, dt);
      fEntry.group.position.y = THREE.MathUtils.damp(fEntry.group.position.y, rig.root.position.y, 7, dt);
      const formation = (fEntry.group.children[0]?.userData.formation as string) || 'line';
      if (formation === 'orbit') {
        fEntry.group.rotation.y = 0;
        for (const child of fEntry.group.children) {
          const idx = (child.userData.orbitIdx as number) || 0;
          const total = (child.userData.orbitTotal as number) || 1;
          const ang = this.elapsed * 2.2 + (idx / total) * Math.PI * 2;
          child.position.x = Math.cos(ang) * 2.15;
          child.position.z = Math.sin(ang) * 2.15;
          child.position.y = 0.2 + Math.abs(Math.sin(this.elapsed * 5 + idx)) * 0.25;
          child.rotation.y = -ang;
        }
      } else {
        fEntry.group.rotation.y = rig.root.rotation.y;
        for (const child of fEntry.group.children) {
          const ph = (child.userData.phase as number) || 0;
          child.position.y = Math.abs(Math.sin(this.elapsed * 5.2 + ph)) * 0.25;
        }
      }
    }

    // 3. Animate Massive Bosses + Heavy Footstep Ground Impacts & Proximity Rumble!
    let nearbyGuardAlert = false;
    let activelyChasedByBoss = false;
    let activeBossName: string | null = null;
    let activeBossState: BossAiState | null = null;
    let activeBossSpeed: number | null = null;
    let activeBossScale: number | null = null;

    for (const rig of this.bossRigs.values()) {
      const tx = (rig.root.userData.targetX as number) ?? rig.root.position.x;
      const tz = (rig.root.userData.targetZ as number) ?? rig.root.position.z;
      const tyaw = (rig.root.userData.targetYaw as number) ?? rig.root.rotation.y;
      const bState = (rig.root.userData.state as BossAiState) || 'sleep';
      const chasingMe = rig.root.userData.targetPlayerId === this.localPlayerId;
      const bDef = rig.bossDef;
      const runtimeScale = (rig.root.userData.runtimeScale as number) || bDef.scale;
      const sx = rig.baseScaleX;
      const sy = rig.baseScaleY;
      const sz = rig.baseScaleZ;

      rig.root.position.x = THREE.MathUtils.damp(rig.root.position.x, tx, 13, dt);
      rig.root.position.z = THREE.MathUtils.damp(rig.root.position.z, tz, 13, dt);
      rig.root.position.y = 0;

      let dy = tyaw - rig.root.rotation.y;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      rig.root.rotation.y += dy * Math.min(1, 10 * dt);

      const defeatedUntil = (rig.root.userData.defeatedUntil as number) || 0;
      const isDefeated = defeatedUntil > nowWallMs;

      if (isDefeated) {
        rig.closedEyes.visible = true;
        rig.openEyes.visible = false;
        rig.sleepMark.visible = false;
        rig.alertMark.visible = false;
        rig.aggroRing.visible = false;
        rig.body.scale.set(sx, sy * 0.48, sz);
        rig.body.rotation.z = THREE.MathUtils.damp(rig.body.rotation.z, Math.PI * 0.48, 8, dt);
        rig.body.position.y = -0.35;
        continue;
      }

      rig.body.rotation.z = THREE.MathUtils.damp(rig.body.rotation.z, 0, 10, dt);

      const isSleeping = bState === 'sleep';
      const isWaking = bState === 'wakeup' || bState === 'alert' || bState === 'detect';
      const isChasing = bState === 'chase' || bState === 'attack' || bState === 'knockdown';

      rig.closedEyes.visible = isSleeping;
      rig.openEyes.visible = !isSleeping;
      rig.sleepMark.visible = isSleeping;
      rig.alertMark.visible = isWaking || isChasing;
      rig.aggroRing.visible = isWaking || isChasing;

      if (rig.auraRing) {
        rig.auraRing.rotation.z = this.elapsed * (isChasing ? 3.5 : 0.8);
      }

      if (chasingMe && (isWaking || isChasing)) {
        nearbyGuardAlert = true;
        if (bState === 'chase') activelyChasedByBoss = true;
        activeBossName = bDef.name;
        activeBossState = bState;
        activeBossSpeed = (rig.root.userData.chaseSpeed as number) || bDef.chaseSpeed;
        activeBossScale = runtimeScale;
      } else if (!nearbyGuardAlert && bDef.levelId === currentLevel) {
        activeBossName = bDef.name;
        activeBossState = bState;
        activeBossSpeed = (rig.root.userData.chaseSpeed as number) || bDef.chaseSpeed;
        activeBossScale = runtimeScale;
      }

      if (isSleeping) {
        const breath = Math.sin(this.elapsed * 2.0 + bDef.levelId);
        rig.body.scale.set(sx * (1.03 + breath * 0.02), sy * (0.86 + breath * 0.04), sz * (1.03 + breath * 0.02));
        rig.body.position.y = -0.05;
        rig.body.rotation.x = 0;
        rig.headGroup.rotation.x = 0.22 + breath * 0.06;
        rig.headGroup.rotation.y = Math.sin(this.elapsed * 0.8 + bDef.levelId) * 0.1;
        rig.sleepMark.position.y = Math.min(39, rig.visualHeight * 0.92 + 0.8) + Math.sin(this.elapsed * 2.6) * 0.35;
        rig.limbs.forEach((l) => {
          l.rotation.x = 0;
        });
        rig.wings.forEach((w, idx) => {
          w.rotation.z = (idx % 2 === 0 ? -1 : 1) * 0.14;
        });
      } else if (isWaking) {
        rig.body.scale.set(sx, sy * 1.1, sz);
        rig.body.position.y = 0.28 + Math.abs(Math.sin(this.elapsed * 16)) * 0.22;
        rig.body.rotation.x = -0.2;
        rig.headGroup.rotation.x = -0.28;
        rig.headGroup.rotation.y = Math.sin(this.elapsed * 24) * 0.18;
        rig.alertMark.rotation.y = this.elapsed * 6;
      } else {
        rig.body.scale.set(sx, sy, sz);
        rig.headGroup.rotation.x = bState === 'attack' ? 0.35 : 0;
        rig.headGroup.rotation.y = 0;
        rig.body.rotation.x = bState === 'attack' ? 0.28 : isChasing ? 0.1 : 0;

        // Larger bosses take deeper, heavier earth-shaking strides!
        const sizeStrideDamp = Math.max(0.42, 1.0 - runtimeScale * 0.012);
        const strideFreq = (isChasing ? 13 + Math.min(7, bDef.chaseSpeed * 0.07) : 6.2) * sizeStrideDamp;
        const stepSine = Math.sin(this.elapsed * strideFreq);

        rig.limbs.forEach((limb, idx) => {
          limb.rotation.x =
            Math.sin(this.elapsed * strideFreq + idx * Math.PI) * (isChasing ? 0.68 : 0.28);
        });
        rig.wings.forEach((wing, idx) => {
          if (bDef.bodyPlan === 'cosmic_void') {
            wing.rotation.z = this.elapsed * (idx + 1) * 2.2;
          } else {
            wing.rotation.z =
              (idx % 2 === 0 ? -1 : 1) * (0.28 + Math.sin(this.elapsed * (isChasing ? 15 : 7.5)) * 0.46);
          }
        });
        if (rig.tail) {
          rig.tail.rotation.y = Math.sin(this.elapsed * (isChasing ? 11 : 4.8)) * 0.36;
        }

        if (bDef.moveStyle === 'hover' || bDef.moveStyle === 'glide') {
          rig.body.position.y = 0.55 + Math.sin(this.elapsed * 5.2) * 0.28;
        } else if (bDef.moveStyle === 'slither') {
          rig.body.position.y = 0.04;
          rig.body.rotation.z = Math.sin(this.elapsed * strideFreq * 0.6) * 0.12;
        } else {
          rig.body.rotation.z = bDef.moveStyle === 'waddle' ? stepSine * 0.12 : 0;
          rig.body.position.y = Math.abs(stepSine) * (isChasing ? 0.28 : 0.08);
        }

        // Massive Boss Footstep Ground Impacts & Proximity Camera Shake
        if (isChasing && runtimeScale >= 4.0) {
          const prevSign = this.bossLastStepPhase.get(bDef.id) ?? 0;
          const curSign = stepSine >= 0 ? 1 : -1;
          if (prevSign !== 0 && prevSign !== curSign) {
            const dist = Math.hypot(rig.root.position.x - this.px, rig.root.position.z - this.pz);
            if (dist < 46) {
              const lv = getLevelDef(bDef.levelId);
              const impactColor =
                lv.biome === 'volcano'
                  ? '#f97316'
                  : lv.biome === 'tundra'
                  ? '#e0f2fe'
                  : lv.biome === 'ocean'
                  ? '#38bdf8'
                  : lv.biome === 'desert'
                  ? '#fde68a'
                  : '#a8a29e';
              this.spawnBurst(
                rig.root.position.x,
                0.3,
                rig.root.position.z,
                impactColor,
                this.graphicsQuality === 'low' ? 4 : 8,
                Math.min(2.2, 0.8 + runtimeScale * 0.04)
              );
              const proxFactor = Math.max(0, 1 - dist / 46);
              const rumble = proxFactor * Math.min(0.45, 0.08 + runtimeScale * 0.01);
              this.shakeIntensity = Math.max(this.shakeIntensity, rumble);
            }
          }
          this.bossLastStepPhase.set(bDef.id, curSign);
        }

        if (isChasing) {
          rig.alertMark.rotation.y = this.elapsed * 4.5;
        }
      }
    }

    // 3B. Animate Final Boss (ANIMUS WITCH HUNTER) & Shadow Minions
    const fbState = this.latestSnapshot?.finalBoss;
    if (fbState && this.finalBossRig) {
      const ftx = (this.finalBossRig.root.userData.targetX as number) ?? fbState.x;
      const ftz = (this.finalBossRig.root.userData.targetZ as number) ?? fbState.z;
      const ftyaw = (this.finalBossRig.root.userData.targetYaw as number) ?? fbState.yaw;
      this.finalBossRig.root.position.x = THREE.MathUtils.damp(this.finalBossRig.root.position.x, ftx, 8, dt);
      this.finalBossRig.root.position.z = THREE.MathUtils.damp(this.finalBossRig.root.position.z, ftz, 8, dt);
      let dFy = ftyaw - this.finalBossRig.root.rotation.y;
      while (dFy > Math.PI) dFy -= Math.PI * 2;
      while (dFy < -Math.PI) dFy += Math.PI * 2;
      this.finalBossRig.root.rotation.y += dFy * Math.min(1, 8 * dt);
      updateAnimusWitchHunterAnim(this.finalBossRig, fbState, this.elapsed, dt);
    }
    for (const mm of this.finalBossMinionMeshes.values()) {
      const mx = (mm.userData.targetX as number) ?? mm.position.x;
      const mz = (mm.userData.targetZ as number) ?? mm.position.z;
      const myaw = (mm.userData.targetYaw as number) ?? mm.rotation.y;
      mm.position.x = THREE.MathUtils.damp(mm.position.x, mx, 10, dt);
      mm.position.z = THREE.MathUtils.damp(mm.position.z, mz, 10, dt);
      let dMy = myaw - mm.rotation.y;
      while (dMy > Math.PI) dMy -= Math.PI * 2;
      while (dMy < -Math.PI) dMy += Math.PI * 2;
      mm.rotation.y += dMy * Math.min(1, 10 * dt);
      updateAnimusMinionAnim(mm, this.elapsed, dt, Boolean(mm.userData.elite));
    }

    soundEngine.setChaseActive(
      (activelyChasedByBoss || Boolean(fbState?.active && fbState.phase !== 'defeated' && this.pz <= FINAL_BOSS_GATE_Z + 18)) &&
        !isKnockedDown &&
        this.pz < SAFE_ZONE_Z
    );

    // 4. Dynamic Boss-Aware Third-Person Camera (smoothly scales out & lifts framing as bosses grow from 4m -> 60m!)
    const inFinalSanctum = this.pz <= FINAL_BOSS_GATE_Z + 22;
    let effectiveFocusHeight = inFinalSanctum ? 44 : 0;

    if (!inFinalSanctum && this.pz < SAFE_ZONE_Z + 12) {
      for (const rig of this.bossRigs.values()) {
        const bx = rig.root.position.x;
        const bz = rig.root.position.z;
        const dist = Math.hypot(bx - this.px, bz - this.pz);
        const chasingMe = rig.root.userData.targetPlayerId === this.localPlayerId;
        const maxRange = Math.max(66, rig.visualHeight * 1.45);
        if (!chasingMe && dist > maxRange) continue;

        const fullRange = Math.max(32, rig.visualHeight * 0.72);
        const proximityBlend = chasingMe
          ? 1.0
          : THREE.MathUtils.clamp(1 - Math.max(0, dist - fullRange) / Math.max(18, maxRange - fullRange), 0, 1);
        const weightedHeight = rig.visualHeight * proximityBlend;
        if (weightedHeight > effectiveFocusHeight) {
          effectiveFocusHeight = weightedHeight;
        }
      }
    }

    const excessHeight = Math.max(0, effectiveFocusHeight - 5.5);
    const targetBossDistAdd = Math.min(58, excessHeight * 0.96);
    const targetBossLookLift = Math.min(22, excessHeight * 0.36);
    const targetBossFovBonus = Math.min(15, excessHeight * 0.28);
    const targetBossPitchShift = -Math.min(0.18, excessHeight * 0.0032);

    this.dynamicBossCamDist = THREE.MathUtils.damp(this.dynamicBossCamDist, targetBossDistAdd, 3.8, dt);
    this.dynamicBossLookLift = THREE.MathUtils.damp(this.dynamicBossLookLift, targetBossLookLift, 3.8, dt);
    this.dynamicBossFovBonus = THREE.MathUtils.damp(this.dynamicBossFovBonus, targetBossFovBonus, 3.8, dt);
    this.dynamicBossPitchShift = THREE.MathUtils.damp(this.dynamicBossPitchShift, targetBossPitchShift, 3.8, dt);

    const effectiveCamDist = this.camDist + this.dynamicBossCamDist;
    const chaseAdrenalineFov = carrying && activelyChasedByBoss ? 3.5 : 0;
    const baseFov = (isSprinting ? 66 : this.slowMode ? 54 : 58) + chaseAdrenalineFov;
    const targetFov = Math.min(80, baseFov + this.dynamicBossFovBonus);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }

    const effectivePitch = THREE.MathUtils.clamp(this.camPitch + this.dynamicBossPitchShift, 0.08, 1.05);
    const horizDist = Math.cos(effectivePitch) * effectiveCamDist;
    const vertDist = Math.sin(effectivePitch) * effectiveCamDist;
    const rawCamY = Math.max(1.8, this.py + 2.55 + this.dynamicBossLookLift * 0.32 + vertDist);
    const rawCamX = this.px + Math.sin(this.camYaw) * horizDist;
    const rawCamZ = this.pz + Math.cos(this.camYaw) * horizDist;
    const camHw = getArenaHalfWidthAtZ(this.pz);
    // Above wall height (18m), allow wider side orbit clearance so giant-boss cameras never feel pinched!
    const allowOverWallX = rawCamY > ARENA_WALL_HEIGHT + 1.5;

    _camGoal.set(
      godNoclip || allowOverWallX
        ? rawCamX
        : THREE.MathUtils.clamp(rawCamX, -camHw + 1.4, camHw - 1.4),
      rawCamY,
      godNoclip
        ? rawCamZ
        : THREE.MathUtils.clamp(rawCamZ, ARENA_NORTH_WALL_Z + 1.6, START_BACK_Z - 1.2)
    );

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camGoal.x, 12, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camGoal.y, 12, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camGoal.z, 12, dt);

    if (this.shakeIntensity > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.8);
    }

    this.camLookX = THREE.MathUtils.damp(this.camLookX, this.px, 14, dt);
    this.camLookY = THREE.MathUtils.damp(this.camLookY, this.py + 1.9 + this.dynamicBossLookLift, 10, dt);
    this.camLookZ = THREE.MathUtils.damp(this.camLookZ, this.pz, 14, dt);
    _lookTarget.set(this.camLookX, this.camLookY, this.camLookZ);
    this.camera.lookAt(_lookTarget);

    this.sunLight.position.set(this.px + 26, this.py + 58, this.pz + 22);
    this.sunLight.target.position.set(this.px, this.py, this.pz);

    // 5. Send throttled local player state (~20Hz)
    const nowMs = performance.now();
    if (nowMs - this.lastMoveSendAt >= 50) {
      this.lastMoveSendAt = nowMs;
      this.onSend({
        type: 'move',
        x: Math.round(this.px * 100) / 100,
        y: Math.round(this.py * 100) / 100,
        z: Math.round(this.pz * 100) / 100,
        yaw: Math.round(this.pyaw * 1000) / 1000,
        anim,
        onTreadmillTier: this.activeTreadmillTier,
      });
    }

    // 6. Context-Sensitive [E] Interaction & HUD Telemetry (~12Hz)
    if (nowMs - this.lastHudPushAt >= 85) {
      this.lastHudPushAt = nowMs;
      this.currentHint = this.computeNearestInteraction(meState, isKnockedDown);
      const totalSpan = SAFE_ZONE_Z - FINISH_TROPHY_POS.z;
      const traveled = THREE.MathUtils.clamp(SAFE_ZONE_Z - this.pz, 0, totalSpan);
      const progressPct = Math.round((traveled / totalSpan) * 1000) / 10;
      const distanceToFinish = Math.max(0, Math.round(this.pz - FINISH_TROPHY_POS.z));
      const lvDef = getLevelDef(Math.max(1, Math.min(TOTAL_LEVELS, currentLevel || 1)));
      const pendingTradeCount =
        this.latestSnapshot?.trades.filter(
          (t) =>
            (t.status === 'pending' && t.toPlayerId === this.localPlayerId) ||
            ((t.status === 'active' || t.status === 'countdown') &&
              (t.fromPlayerId === this.localPlayerId || t.toPlayerId === this.localPlayerId))
        ).length ?? 0;

      let nearbyBoss: NearbyBossHudInfo | null = null;
      if (this.latestSnapshot && this.pz < SAFE_ZONE_Z + 8 && this.pz > FINAL_BOSS_GATE_Z + 22) {
        let bestD = 54;
        for (const b of this.latestSnapshot.bosses) {
          const d = Math.hypot(this.px - b.x, this.pz - b.z);
          if (d < bestD) {
            bestD = d;
            const bDef = getBossDef(b.levelId);
            const defeated = (b.defeatedUntil ?? 0) > nowWallMs;
            const maxHp = b.maxHp ?? 10000;
            const curHp = b.hp ?? maxHp;
            nearbyBoss = {
              levelId: b.levelId,
              name: bDef.name,
              hp: curHp,
              maxHp,
              defeated,
              respawnSec: defeated ? Math.max(1, Math.ceil(((b.defeatedUntil ?? 0) - nowWallMs) / 1000)) : 0,
              dist: Math.round(d),
            };
          }
        }
      }

      this.onHudUpdate({
        stamina: Math.round(this.stamina),
        inSafeZone: this.pz >= SAFE_ZONE_Z,
        currentLevel,
        progressPct,
        distanceToFinish,
        speedStat: fullRunSpeed,
        slowMode: this.slowMode,
        hint: this.currentHint,
        nearbyGuardAlert,
        activeBossName,
        activeBossState,
        activeBossSpeed,
        activeBossScale,
        activeBiomeName:
          currentLevel === 0
            ? 'Start Safe Sanctuary'
            : currentLevel === 51
            ? 'Level 50 Golden Finish'
            : currentLevel === 52
            ? 'FINAL CHALLENGE — ANIMUS SANCTUM'
            : lvDef.tierName,
        onTreadmillTier: this.activeTreadmillTier,
        isKnockedDown,
        activeEvent: this.latestSnapshot?.activeEvent ?? null,
        pendingTradeCount,
        eggResetWave: this.latestSnapshot?.eggResetWave ?? null,
        nearbyBoss,
      });
    }
  }

  private computeNearestInteraction(
    me: LobbyPlayerState | undefined,
    isKnockedDown: boolean
  ): InteractionHint | null {
    if (!me || !this.latestSnapshot || !this.localProfile || isKnockedDown) return null;

    if (this.activeTreadmillTier !== null) {
      const tm = TREADMILLS[this.activeTreadmillTier - 1];
      return {
        label: `Stop Training (${tm.name})`,
        sublabel: `Earning +${tm.pointsPerSec} TP/s · Press WASD or E to step off`,
        accent: tm.accentColor,
        action: () => {
          this.activeTreadmillTier = null;
        },
      };
    }

    let bestDist = Infinity;
    let best: InteractionHint | null = null;

    const consider = (dist: number, hint: InteractionHint) => {
      if (dist < bestDist) {
        bestDist = dist;
        best = hint;
      }
    };

    // A. Start Safe Sanctuary Stations
    if (this.pz >= SAFE_ZONE_Z - 6) {
      const myBase = BASE_ANCHORS[me.baseIndex];
      if (myBase) {
        const vp = getVaultWorldPos(me.baseIndex);
        const vd = Math.hypot(this.px - vp.x, this.pz - vp.z);
        if (vd < 3.8 && me.vaultMoney > 0) {
          consider(vd, {
            label: `Collect ${formatMoney(me.vaultMoney)}`,
            sublabel: 'Base Money Vault',
            accent: '#facc15',
            action: () => {
              this.onSend({ type: 'collect_vault' });
              this.triggerFeedback('coin');
            },
          });
        }

        const kp = getUpgradeKioskWorldPos(me.baseIndex);
        const kd = Math.hypot(this.px - kp.x, this.pz - kp.z);
        if (kd < 3.6) {
          consider(kd, {
            label: 'Open Upgrade Shop',
            sublabel: 'Speed, Carry, Hatch & +1 Base Pet Slots',
            accent: '#38bdf8',
            action: () => this.onOpenModal('upgrades'),
          });
        }

        const gp = getSecurityGateWorldPos(me.baseIndex);
        const gd = Math.hypot(this.px - gp.x, this.pz - gp.z);
        if (gd < 3.5 && Date.now() >= me.gateShieldUntil) {
          consider(gd, {
            label: 'Activate Security Shield',
            sublabel: 'Blocks Sunday egg raids · Bases auto-protected Mon–Sat & pets are never stealable',
            accent: '#38bdf8',
            action: () => {
              this.onSend({ type: 'activate_gate' });
              soundEngine.playBuy();
            },
          });
        }

        for (const slot of me.hatchSlots) {
          if (!slot.eggId || !slot.ready) continue;
          const hp = getSlotWorldPos(me.baseIndex, slot);
          const hd = Math.hypot(this.px - hp.x, this.pz - hp.z);
          if (hd < 2.9) {
            consider(hd * 0.7, {
              label: `Hatch ${slot.eggSize || ''} Egg!`,
              sublabel: `${EGG_MAP[slot.eggId]?.name ?? 'Egg'} ready to reveal pet`,
              accent: '#22c55e',
              action: () => this.onSend({ type: 'hatch_slot', slotIndex: slot.slotIndex }),
            });
          }
        }

        if (
          me.carriedEggs.length > 0 &&
          isInsideBase(this.px, this.pz, me.baseIndex, me.baseLevel, 1.3)
        ) {
          const hasFreeSpot = me.hatchSlots.some((s) => !s.eggId);
          const cEgg = me.carriedEggs[0];
          const plantPos = clampToBase(
            this.px + Math.sin(this.pyaw) * 1.45,
            this.pz + Math.cos(this.pyaw) * 1.45,
            me.baseIndex,
            me.baseLevel
          );
          consider(hasFreeSpot ? 2.5 : 3.2, {
            label: hasFreeSpot
              ? `Plant ${cEgg.eggSize} Egg Here`
              : 'Base Egg Spots Full (Upgrade Base Expansion)',
            sublabel: hasFreeSpot
              ? `${EGG_MAP[cEgg.eggId]?.name ?? 'Egg'} · Press E or click anywhere in your base`
              : 'Hatch ready eggs or expand your base to plant more',
            accent: hasFreeSpot ? '#22c55e' : '#f59e0b',
            action: () => {
              if (hasFreeSpot) {
                this.onSend({ type: 'deposit_egg', x: plantPos.x, z: plantPos.z });
                this.spawnBurst(plantPos.x, 0.85, plantPos.z, '#22c55e', 14);
                soundEngine.playDeposit();
              } else {
                this.onOpenModal('upgrades');
              }
            },
          });
        }
      }

      // 5 Treadmills
      for (const pad of TREADMILL_PADS) {
        const td = Math.hypot(this.px - pad.x, this.pz - pad.z);
        if (td < 3.4) {
          const tm = TREADMILLS[pad.tier - 1];
          const isUnlocked = pad.tier <= this.localProfile.treadmillTier;
          if (isUnlocked) {
            consider(td, {
              label: `Train on ${tm.name}`,
              sublabel: `Earn +${tm.pointsPerSec} Training Points/sec`,
              accent: tm.accentColor,
              action: () => this.startTreadmill(tm.tier),
            });
          } else {
            consider(td, {
              label: `Unlock ${tm.name}`,
              sublabel: `${formatMoney(tm.unlockCost)} · +${tm.pointsPerSec} TP/s`,
              accent: '#f59e0b',
              action: () => this.onOpenModal('treadmills'),
            });
          }
        }
      }

      // Trail Shop Booth
      const trailDist = Math.hypot(this.px - TRAIL_SHOP_POS.x, this.pz - TRAIL_SHOP_POS.z);
      if (trailDist < 4.2) {
        consider(trailDist, {
          label: 'Open Trail Shop',
          sublabel: 'Cosmetic Trails & Permanent Speed-Boost Trails',
          accent: '#f472b6',
          action: () => this.onOpenModal('trails'),
        });
      }

      // Pet Crafting Forge Building
      const forgeDist = Math.hypot(this.px - CRAFTING_STATION_POS.x, this.pz - CRAFTING_STATION_POS.z);
      if (forgeDist < 5.0) {
        consider(forgeDist, {
          label: 'Open Pet Crafting Forge',
          sublabel: 'Merge 3 identical pets into the next Mutation tier',
          accent: '#fb923c',
          action: () => this.onOpenModal('craft'),
        });
      }

      // Trading Post Building
      const tradeDist = Math.hypot(this.px - TRADING_POST_POS.x, this.pz - TRADING_POST_POS.z);
      if (tradeDist < 5.0) {
        consider(tradeDist, {
          label: 'Open Player Trading Post',
          sublabel: 'Safe 2-sided atomic Pet & Egg trades with lobby players',
          accent: '#34d399',
          action: () => this.onOpenModal('trade'),
        });
      }

      // 350-Pet Collection Hall Building
      const hallDist = Math.hypot(this.px - COLLECTION_HALL_POS.x, this.pz - COLLECTION_HALL_POS.z);
      if (hallDist < 6.0) {
        consider(hallDist, {
          label: 'Enter 350-Pet Collection Hall',
          sublabel: `Discovered ${this.localProfile.discoveredPetIds.length}/350 unique pets`,
          accent: '#facc15',
          action: () => this.onOpenModal('pets'),
        });
      }

      // Boss Egg Reset Panel Console (Near Base Line)
      const resetDist = Math.hypot(this.px - EGG_RESET_PANEL_POS.x, this.pz - EGG_RESET_PANEL_POS.z);
      if (resetDist < 5.0) {
        consider(resetDist, {
          label: 'Open Boss Egg Reset Panel',
          sublabel: 'Spawn fresh eggs per Boss (different money levels) or trigger 10s Opaque Layer Wave',
          accent: '#f59e0b',
          action: () => this.onOpenModal('egg_reset'),
        });
      }

      // Lucky Wheel Pavilion ($100 or 15 TP)
      const wheelDist = Math.hypot(this.px - LUCKY_WHEEL_POS.x, this.pz - LUCKY_WHEEL_POS.z);
      if (wheelDist < 5.4) {
        consider(wheelDist, {
          label: 'Spin the Lucky Wheel',
          sublabel: 'Only $100 Cash OR 15 Training Points · Win Cash, TP & Mythic Pets!',
          accent: '#ec4899',
          action: () => this.onOpenModal('lucky_wheel'),
        });
      }

      // Boss Weapon Armory (Buy Weapons up to $5Qa Eternal Godslayer!)
      const armoryDist = Math.hypot(this.px - WEAPON_SHOP_POS.x, this.pz - WEAPON_SHOP_POS.z);
      if (armoryDist < 6.0) {
        consider(armoryDist, {
          label: 'Enter Boss Weapon Armory',
          sublabel: 'Buy weapons up to $5Qa ETERNAL GODSLAYER OBLITERATOR to kill Bosses!',
          accent: '#f43f5e',
          action: () => this.onOpenModal('weapons'),
        });
      }
    }

    // B. Hidden Treasure Chest / Secret Shrine in current level!
    const curLv = getLevelAtZ(this.pz);
    if (curLv >= 1 && curLv <= TOTAL_LEVELS) {
      const chest = getLevelTreasureChest(curLv);
      if (!this.openedChestSet.has(chest.id)) {
        const cd = Math.hypot(this.px - chest.x, this.pz - chest.z);
        if (cd < 4.4) {
          const chestLabel =
            chest.secretType === 'ancient_shrine'
              ? `Activate Lv.${curLv} Ancient Shrine`
              : chest.secretType === 'crystal_cache'
              ? `Open Lv.${curLv} Crystal Cache`
              : `Open Lv.${curLv} Hidden Treasure Chest`;
          consider(cd, {
            label: chestLabel,
            sublabel:
              chest.requiredDiscoveredPets > 0
                ? `Requires ${chest.requiredDiscoveredPets} discovered pets · Bonus Cash & TP`
                : 'Secret Arena Discovery · Bonus Cash, Training Points & Rare Loot!',
            accent: '#facc15',
            action: () => this.onSend({ type: 'open_chest', chestId: chest.id }),
          });
        }
      }
    }

    // C. Level 50 Final Golden Finish Trophy & ANIMUS WITCH HUNTER Final Boss Combat Prompt
    if (this.pz < FINISH_START_Z + 12) {
      const td = Math.hypot(this.px - FINISH_TROPHY_POS.x, this.pz - FINISH_TROPHY_POS.z);
      if (td < 7.5 && !this.localProfile.completedLevel50) {
        consider(td, {
          label: 'Claim Level 50 Eternal Finish Trophy!',
          sublabel: 'Reward: $1Oc + Mega Rainbow Omega Monarch + 1.25x Income',
          accent: '#facc15',
          action: () => this.onSend({ type: 'claim_finish' }),
        });
      }

      const fb = this.latestSnapshot.finalBoss;
      if (fb && this.pz <= FINAL_BOSS_GATE_Z + 22) {
        if (!fb.active && fb.phase === 'dormant') {
          consider(3.0, {
            label: 'Awaken ANIMUS WITCH HUNTER',
            sublabel: 'Final Challenge · Defeat for the Exclusive ANIMUS WITCH HUNTER EGG',
            accent: '#f43f5e',
            action: () => this.onSend({ type: 'start_final_boss' }),
          });
        } else if (fb.active && fb.phase !== 'defeated') {
          const distToBoss = Math.hypot(this.px - fb.x, this.pz - fb.z);
          if (distToBoss <= 42) {
            consider(2.2, {
              label: 'Strike ANIMUS WITCH HUNTER [F / Click]',
              sublabel: `${fb.phaseLabel} · ${fb.hp.toLocaleString()} / ${fb.maxHp.toLocaleString()} HP`,
              accent: '#f43f5e',
              action: () => this.triggerBossAttack(),
            });
          }
        }
      }
    }

    // D. 7 Egg Display Nests in front of Sleeping Bosses
    for (const nest of this.latestSnapshot.nests) {
      if (!nest.eggId || nest.stolenByPlayerId) continue;
      const d = Math.hypot(this.px - nest.x, this.pz - nest.z);
      if (d < 4.4) {
        const egg = EGG_MAP[nest.eggId];
        const boss = getBossDef(nest.levelId);
        if (egg) {
          consider(d, {
            label: `Steal ${nest.eggSize} ${egg.rarity} Egg`,
            sublabel: `${egg.name} · Wakes ${boss.name} (${boss.scale.toFixed(1)}x · ${boss.chaseSpeed} m/s)!`,
            accent: RARITY_STYLE[egg.rarity].hex,
            action: () => this.onSend({ type: 'steal_nest', nestId: nest.id }),
          });
        }
      }
    }

    // E. Rival Unshielded Base Hatch Slots (Sunday-Only Raids; Mon–Sat Protected; Pets NEVER Stealable!)
    if (this.pz >= SAFE_ZONE_Z - 6) {
      const isSundayRaid = new Date().getDay() === 0;
      for (const other of this.latestSnapshot.players) {
        if (other.playerId === me.playerId) continue;
        if (Date.now() < other.gateShieldUntil) continue;
        for (const slot of other.hatchSlots) {
          if (!slot.eggId || slot.ready) continue;
          const hp = getSlotWorldPos(other.baseIndex, slot);
          const d = Math.hypot(this.px - hp.x, this.pz - hp.z);
          if (d < 3.4) {
            if (isSundayRaid) {
              consider(d, {
                label: `Sunday Raid: Steal ${other.name}'s ${slot.eggSize || ''} Egg!`,
                sublabel: `${EGG_MAP[slot.eggId]?.name ?? 'Unshielded Egg'} · Eggs only — pets can never be stolen`,
                accent: '#ef4444',
                action: () =>
                  this.onSend({
                    type: 'steal_rival_egg',
                    targetPlayerId: other.playerId,
                    slotIndex: slot.slotIndex,
                  }),
              });
            } else {
              consider(d, {
                label: `${other.name}'s Base Protected (Mon–Sat)`,
                sublabel: 'Rival egg stealing is ONLY open on Sunday · Pets can never be stolen',
                accent: '#38bdf8',
                action: () =>
                  this.onSend({
                    type: 'steal_rival_egg',
                    targetPlayerId: other.playerId,
                    slotIndex: slot.slotIndex,
                  }),
              });
            }
          }
        }
      }
    }

    return best;
  }

  public dispose(): void {
    this.disposed = true;
    if (this.isSoftwareGl) {
      window.clearTimeout(this.frameId);
    } else {
      cancelAnimationFrame(this.frameId);
    }
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('resize', this.onResize);
    soundEngine.stopAllLoops();
    this.guideArrowGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    this.guideArrowMat.dispose();
    this.baseBeaconMesh.geometry.dispose();
    this.baseBeaconMat.dispose();
    this.mainLobbyHandle.dispose();
    this.arenaHandle.dispose();
    this.renderer.dispose();
  }
}
