import * as THREE from 'three';
import {
  EGG_MAP,
  LUCKY_WHEEL_SLICES,
  PET_MAP,
  TREADMILLS,
  getBossDef,
  getLevelDef,
  getPetIncome,
} from '../shared/catalog.ts';
import { EGG_SIZE_CONFIG, RARITY_ORDER, RARITY_STYLE, formatMoney } from '../shared/format.ts';
import type { BiomeId, LobbyPlayerState } from '../shared/types.ts';
import {
  ARENA_HALF_WIDTH,
  ARENA_NORTH_WALL_Z,
  ARENA_WALL_HEIGHT,
  ARENA_WALL_X,
  BASE_ANCHORS,
  COLLECTION_HALL_POS,
  CRAFTING_STATION_POS,
  EGG_RESET_PANEL_POS,
  FINAL_BOSS_ARENA_CENTER,
  FINAL_BOSS_ARENA_HALF_WIDTH,
  FINAL_BOSS_GATE_Z,
  FINISH_START_Z,
  FINISH_TROPHY_POS,
  LEVEL_LENGTH,
  LUCKY_WHEEL_POS,
  SAFE_ZONE_Z,
  START_BACK_Z,
  TOTAL_LEVELS,
  TRADING_POST_POS,
  TRAIL_SHOP_POS,
  TREADMILL_PADS,
  WEAPON_SHOP_POS,
  getBaseDimensions,
  getLevelBossHome,
  getLevelEggNests,
  getLevelGateZ,
  getLevelObstacles,
  getLevelTreasureChest,
  getSecurityGateWorldPos,
  getSlotWorldPos,
  getUpgradeKioskWorldPos,
  getVaultWorldPos,
} from '../shared/worldMath.ts';
import { buildEggMesh, buildPetRig } from './models.ts';
import {
  createBannerTexture,
  getBrownWallTexture,
  getBuildingBumpTexture,
  getBuildingTexture,
  getFoliageBumpTexture,
  getFoliageTexture,
  getMasonryBumpTexture,
  getPlazaBumpTexture,
  getPlazaTileTexture,
  getSanctumFloorTexture,
  getSanctumWallTexture,
  getStuddedFloorTexture,
  getTerrainBumpTexture,
  getTreadmillBeltTexture,
} from './textures.ts';

export interface BaseVisualHandle {
  baseIndex: number;
  root: THREE.Group;
  dynamicGroup: THREE.Group;
  shieldMesh: THREE.Mesh;
  signatureKey: string;
}

export interface LevelChunkHandle {
  levelId: number;
  group: THREE.Group;
  chestId: string;
  chestBeacon: THREE.Mesh | null;
  chestLid: THREE.Mesh | null;
  dispose: () => void;
}

export interface TreadmillBeltHandle {
  tier: number;
  tex: THREE.CanvasTexture;
  accentRing: THREE.Mesh;
}

export interface ContinuousArenaHandle {
  root: THREE.Group;
  baseSlots: BaseVisualHandle[];
  finishTrophy: THREE.Group;
  finishBeaconRing: THREE.Mesh;
  treadmillBelts: TreadmillBeltHandle[];
  trailShopArch: THREE.Group;
  forgeFlameOrb: THREE.Mesh;
  hallEggOrb: THREE.Mesh;
  resetPanelOrb: THREE.Mesh;
  luckyWheelDisc: THREE.Group;
  armoryGodslayerGroup: THREE.Group;
  opaqueBarrierGroup: THREE.Group;
  opaqueBarrierMat: THREE.MeshStandardMaterial;
  particles: THREE.Points;
  particleMat: THREE.PointsMaterial;
  activeChunks: Map<number, LevelChunkHandle>;
  syncVisibleLevels: (
    centerLevel: number,
    unlockedLevel: number,
    drawRadius?: number,
    openedChests?: Set<string>
  ) => void;
  updateChestStates: (openedChests: Set<string>) => void;
  dispose: () => void;
}

function buildSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(520, 24, 16);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const topCol = new THREE.Color('#2563eb');
  const horCol = new THREE.Color('#bae6fd');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp((y + 30) / 280, 0, 1);
    tmp.copy(horCol).lerp(topCol, Math.pow(t, 0.7));
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      fog: true,
      depthWrite: false,
    })
  );
}

function buildBasePlotShell(baseIndex: number): BaseVisualHandle {
  const anchor = BASE_ANCHORS[baseIndex];
  const root = new THREE.Group();
  root.position.set(anchor.x, 0, anchor.z);

  const dynamicGroup = new THREE.Group();
  root.add(dynamicGroup);

  const shieldMesh = new THREE.Mesh(
    new THREE.BoxGeometry(13.5, 4.4, 0.35),
    new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0ea5e9',
      emissiveIntensity: 0.85,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })
  );
  shieldMesh.position.set(0, 2.2, -7.2);
  shieldMesh.visible = false;
  root.add(shieldMesh);

  return {
    baseIndex,
    root,
    dynamicGroup,
    shieldMesh,
    signatureKey: '',
  };
}

function getSlotCrackStage(slot: {
  eggId: string | null;
  startedAt: number | null;
  hatchAt: number | null;
  ready: boolean;
}): 0 | 1 | 2 {
  if (!slot.eggId) return 0;
  if (slot.ready) return 2;
  if (!slot.startedAt || !slot.hatchAt || slot.hatchAt <= slot.startedAt) return 0;
  const pct = (Date.now() - slot.startedAt) / (slot.hatchAt - slot.startedAt);
  if (pct >= 0.72) return 2;
  if (pct >= 0.35) return 1;
  return 0;
}

const petMeterTextureCache = new Map<string, THREE.CanvasTexture>();

function createPetIncomeMeterTexture(
  petLabel: string,
  incomePerSec: number,
  accentHex: string
): THREE.CanvasTexture {
  const rateText = `+${formatMoney(incomePerSec)}/s`;
  const cleanName = petLabel.length > 16 ? `${petLabel.slice(0, 15)}…` : petLabel;
  const cacheKey = `${cleanName}|${rateText}|${accentHex}`;
  const cached = petMeterTextureCache.get(cacheKey);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 120;
  const ctx = canvas.getContext('2d')!;

  // Rounded dark meter backdrop
  ctx.fillStyle = 'rgba(10, 16, 28, 0.92)';
  ctx.beginPath();
  ctx.roundRect(6, 6, 308, 108, 22);
  ctx.fill();

  // Crisp glowing emerald + rarity border
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#34d399';
  ctx.stroke();

  // Top pet title
  ctx.fillStyle = accentHex || '#e2e8f0';
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cleanName, 160, 29);

  // Main live +$X/s money readout
  ctx.fillStyle = '#4ade80';
  ctx.font = '900 34px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(rateText, 160, 68);

  // Bottom glowing Money Meter progress bar
  ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
  ctx.beginPath();
  ctx.roundRect(26, 94, 268, 11, 6);
  ctx.fill();

  const barGrad = ctx.createLinearGradient(26, 0, 294, 0);
  barGrad.addColorStop(0, '#10b981');
  barGrad.addColorStop(0.65, '#34d399');
  barGrad.addColorStop(1, '#facc15');
  ctx.fillStyle = barGrad;
  ctx.beginPath();
  ctx.roundRect(28, 96, 264, 7, 4);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  if (petMeterTextureCache.size > 240) {
    const firstKey = petMeterTextureCache.keys().next().value;
    if (firstKey) {
      petMeterTextureCache.get(firstKey)?.dispose();
      petMeterTextureCache.delete(firstKey);
    }
  }
  petMeterTextureCache.set(cacheKey, tex);
  return tex;
}

export function rebuildBaseVisual(
  handle: BaseVisualHandle,
  owner: LobbyPlayerState | null,
  isLocalOwner: boolean
): void {
  const sig = owner
    ? `${owner.playerId}|${owner.name}|L${owner.baseLevel}|R${owner.rebirths}|I${Math.round(owner.incomePerSec)}|H:${owner.hatchSlots
        .map(
          (s) =>
            `${s.eggId || '-'}:${s.eggSize || 'N'}:${s.ready ? 1 : 0}:c${getSlotCrackStage(s)}@${
              s.plantedX ?? 'd'
            },${s.plantedZ ?? 'd'}`
        )
        .join(',')}|P:${owner.basePets
        .map((p) => `${p.uid}:${p.level}:${p.mutation}:${p.size || 'N'}`)
        .join(',')}|V:${owner.vaultMoney > 0 ? 1 : 0}`
    : 'EMPTY';

  handle.shieldMesh.visible = Boolean(owner && Date.now() < owner.gateShieldUntil);

  if (handle.signatureKey === sig) return;
  handle.signatureKey = sig;

  while (handle.dynamicGroup.children.length > 0) {
    handle.dynamicGroup.remove(handle.dynamicGroup.children.pop()!);
  }

  const level = owner?.baseLevel ?? 1;
  const dims = getBaseDimensions(level);
  const platW = dims.width;
  const platD = dims.depth;
  const accentHex = !owner ? '#64748b' : isLocalOwner ? '#22c55e' : '#f59e0b';
  const deckColor = level >= 7 ? '#fef08a' : level >= 4 ? '#cbd5e1' : '#e5dfd2';

  const platMat = new THREE.MeshStandardMaterial({
    map: getBuildingTexture('stone', deckColor),
    roughness: level >= 7 ? 0.25 : 0.6,
    metalness: level >= 7 ? 0.62 : level >= 4 ? 0.22 : 0.06,
  });
  const platform = new THREE.Mesh(new THREE.BoxGeometry(platW, 0.34, platD), platMat);
  platform.position.y = 0.17;
  platform.receiveShadow = true;
  handle.dynamicGroup.add(platform);

  const trimMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.32,
    metalness: 0.55,
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: owner ? 0.3 : 0.05,
  });

  const pillarH = 2.4 + Math.min(2.8, (level - 1) * 0.32);
  for (const sx of [-platW / 2 + 0.4, platW / 2 - 0.4]) {
    for (const sz of [-platD / 2 + 0.4, platD / 2 - 0.4]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, pillarH, 0.55), platMat);
      col.position.set(sx, pillarH / 2 + 0.3, sz);
      col.castShadow = true;
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), trimMat);
      orb.position.set(sx, pillarH + 0.62, sz);
      handle.dynamicGroup.add(col, orb);
    }
  }

  for (const sx of [-platW / 2 + 0.4, platW / 2 - 0.4]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, platD - 0.8), trimMat);
    rail.position.set(sx, 1.1, 0);
    handle.dynamicGroup.add(rail);
  }

  const gateLocalZ = getSecurityGateWorldPos(handle.baseIndex).z - BASE_ANCHORS[handle.baseIndex].z;
  for (const sx of [-4.2, 4.2]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 3.8, 0.6), platMat);
    post.position.set(sx, 1.9, gateLocalZ);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), trimMat);
    beacon.position.set(sx, 4.05, gateLocalZ);
    handle.dynamicGroup.add(post, beacon);
  }

  const signTex = createBannerTexture(
    owner ? `${owner.name}${isLocalOwner ? ' (YOU)' : ''}` : `Open Base ${handle.baseIndex + 1}`,
    owner ? `Base Lv.${owner.baseLevel} · ${formatMoney(owner.incomePerSec)}/s` : 'Waiting for Player',
    accentHex
  );
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, 1.25),
    new THREE.MeshBasicMaterial({ map: signTex, transparent: true, side: THREE.DoubleSide })
  );
  // Placed high on the rear edge of the base so it clearly marks home when returning, without blocking the forward view
  signMesh.position.set(0, 5.8, platD / 2 - 0.35);
  handle.dynamicGroup.add(signMesh);

  if (!owner) return;

  // Money Collector Vault Pad
  const vaultWorld = getVaultWorldPos(handle.baseIndex);
  const vx = vaultWorld.x - BASE_ANCHORS[handle.baseIndex].x;
  const vz = vaultWorld.z - BASE_ANCHORS[handle.baseIndex].z;
  const vaultPad = new THREE.Mesh(
    new THREE.CylinderGeometry(1.35, 1.5, 0.28, 16),
    new THREE.MeshStandardMaterial({
      color: '#eab308',
      metalness: 0.82,
      roughness: 0.22,
      emissive: '#ca8a04',
      emissiveIntensity: owner.vaultMoney > 0 ? 0.55 : 0.15,
    })
  );
  vaultPad.position.set(vx, 0.42, vz);
  const chest = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 0.88, 0.92),
    new THREE.MeshStandardMaterial({ map: getBuildingTexture('timber', '#78350f'), roughness: 0.6 })
  );
  chest.position.set(vx, 0.98, vz);
  const chestTrim = new THREE.Mesh(
    new THREE.BoxGeometry(1.36, 0.18, 0.98),
    new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.9, roughness: 0.18 })
  );
  chestTrim.position.set(vx, 1.1, vz);
  handle.dynamicGroup.add(vaultPad, chest, chestTrim);

  // Upgrade Kiosk Terminal
  const kioskWorld = getUpgradeKioskWorldPos(handle.baseIndex);
  const kx = kioskWorld.x - BASE_ANCHORS[handle.baseIndex].x;
  const kz = kioskWorld.z - BASE_ANCHORS[handle.baseIndex].z;
  const kioskBase = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 1.8, 1.0),
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.65 })
  );
  kioskBase.position.set(kx, 1.2, kz);
  const kioskScreen = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 0.85, 0.12),
    new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.72 })
  );
  kioskScreen.position.set(kx, 1.58, kz - 0.5);
  handle.dynamicGroup.add(kioskBase, kioskScreen);

  // Freeform Planting Yard Floor Highlight
  const yardMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.18,
  });
  const yardOutline = new THREE.Mesh(new THREE.PlaneGeometry(platW - 1.8, platD - 1.8), yardMat);
  yardOutline.rotation.x = -Math.PI / 2;
  yardOutline.position.y = 0.355;
  handle.dynamicGroup.add(yardOutline);

  // Planted Eggs at exact custom (plantedX, plantedZ) anywhere inside the base
  const baseAnchor = BASE_ANCHORS[handle.baseIndex];
  for (const slot of owner.hatchSlots) {
    if (!slot.eggId || !EGG_MAP[slot.eggId]) continue;
    const worldPos = getSlotWorldPos(handle.baseIndex, slot);
    const px = worldPos.x - baseAnchor.x;
    const pz = worldPos.z - baseAnchor.z;

    const padColor = slot.ready ? '#22c55e' : '#f59e0b';
    const nestSoil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.82, 0.96, 0.2, 16),
      new THREE.MeshStandardMaterial({ color: '#6b4423', roughness: 0.88 })
    );
    nestSoil.position.set(px, 0.44, pz);
    const glowRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.84, 0.075, 8, 22),
      new THREE.MeshStandardMaterial({
        color: padColor,
        emissive: new THREE.Color(padColor),
        emissiveIntensity: 0.85,
      })
    );
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.set(px, 0.56, pz);
    handle.dynamicGroup.add(nestSoil, glowRing);

    const crackStage = getSlotCrackStage(slot);
    const eggMesh = buildEggMesh(EGG_MAP[slot.eggId], slot.eggSize || 'Normal', crackStage);
    eggMesh.position.set(px, 0.58, pz);
    eggMesh.name = slot.ready ? 'readyEgg' : crackStage === 2 ? 'crackingEgg' : 'incubatingEgg';
    handle.dynamicGroup.add(eggMesh);
  }

  // Placed Base Pets (stay strictly inside your Base box with a floating +$/s Money Meter above each pet!)
  const displayPets = owner.basePets.slice(0, 30);
  const rawBaseSum = displayPets.reduce((acc, p) => acc + getPetIncome(p), 0);
  const incomeBoostRatio =
    rawBaseSum > 0 && owner.incomePerSec > 0 ? owner.incomePerSec / rawBaseSum : 1;

  displayPets.forEach((pet, idx) => {
    const def = PET_MAP[pet.petId];
    if (!def) return;
    const size = pet.size || 'Normal';
    const rig = buildPetRig(def, pet.mutation, size);
    const col = idx % 6;
    const row = Math.floor(idx / 6);
    rig.position.set(-4.25 + col * 1.7, 0.34, 1.6 + row * 1.18);
    rig.rotation.y = Math.PI;
    rig.name = 'basePet';
    rig.userData.phase = idx * 0.9;

    // Floating Money Meter right on top of the pet showing live automatic +$X/s
    const effectivePetIncome = Math.max(1, Math.round(getPetIncome(pet) * incomeBoostRatio));
    const rarityColor = RARITY_STYLE[def.rarity]?.hex ?? '#e2e8f0';
    const labelPrefix = pet.mutation && pet.mutation !== 'Normal' ? `${pet.mutation} ` : '';
    const meterTex = createPetIncomeMeterTexture(
      `${labelPrefix}${pet.nickname || def.name}`,
      effectivePetIncome,
      rarityColor
    );
    const meterSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: meterTex,
        transparent: true,
        depthWrite: false,
      })
    );
    const sizeMult = EGG_SIZE_CONFIG[size]?.petScale ?? 1;
    meterSprite.position.set(0, 1.35 + sizeMult * 0.58, 0);
    meterSprite.scale.set(1.62, 0.62, 1);
    meterSprite.name = 'petMoneyMeter';
    rig.add(meterSprite);

    handle.dynamicGroup.add(rig);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// ULTRA-DETAILED BIOME PROPS (TREES WITH BARK & BRANCHES, FLOWERS, ROCKS, POOLS)
// ─────────────────────────────────────────────────────────────────────────────

function addDetailedTree(
  group: THREE.Group,
  x: number,
  z: number,
  sx: number,
  leafColor: string,
  barkColor: string,
  heightScale = 1
): void {
  const barkMat = new THREE.MeshStandardMaterial({
    map: getBuildingTexture('bark', barkColor),
    bumpMap: getBuildingBumpTexture('bark'),
    bumpScale: 0.28,
    roughness: 0.9,
  });
  const trunkH = 5.2 * heightScale;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.62, trunkH, 8), barkMat);
  trunk.position.set(x, trunkH / 2, z);
  trunk.castShadow = true;
  group.add(trunk);

  // Spreading branches
  for (let b = 0; b < 2; b++) {
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 2.2, 6), barkMat);
    branch.position.set(x - sx * (0.65 + b * 0.35), trunkH * 0.72 + b * 0.4, z + (b === 0 ? 0.45 : -0.45));
    branch.rotation.z = sx * 0.68;
    group.add(branch);
  }

  // Multi-layered lush botanical foliage crown
  const leafBump = getFoliageBumpTexture();
  const leafMat1 = new THREE.MeshStandardMaterial({
    map: getFoliageTexture(leafColor),
    bumpMap: leafBump,
    bumpScale: 0.22,
    roughness: 0.78,
  });
  const leafMat2 = new THREE.MeshStandardMaterial({
    map: getFoliageTexture(new THREE.Color(leafColor).offsetHSL(0.02, 0.06, 0.08).getStyle()),
    bumpMap: leafBump,
    bumpScale: 0.2,
    roughness: 0.74,
  });
  const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(2.15 * heightScale, 1), leafMat1);
  c1.position.set(x - sx * 0.4, trunkH + 0.6, z);
  c1.castShadow = true;
  const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.55 * heightScale, 1), leafMat2);
  c2.position.set(x - sx * 1.2, trunkH + 1.1, z + 0.75);
  const c3 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4 * heightScale, 1), leafMat2);
  c3.position.set(x - sx * 0.1, trunkH + 1.8, z - 0.6);
  group.add(c1, c2, c3);
}

function addBiomeDecorations(
  group: THREE.Group,
  biome: BiomeId,
  zStart: number,
  accentHex: string,
  levelId: number
): void {
  const zPoints = [zStart - 7, zStart - 17, zStart - 28, zStart - 38];

  // Overhead corridor sky intentionally kept 100% clear so massive bosses & dynamic camera are never blocked!

  for (let i = 0; i < zPoints.length; i++) {
    const z = zPoints[i];
    for (const sx of [-1, 1]) {
      const x = sx * (ARENA_HALF_WIDTH - 4.2);
      if (biome === 'farm') {
        const fence = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 1.5, 4.2),
          new THREE.MeshStandardMaterial({ map: getBuildingTexture('timber', '#92400e'), roughness: 0.85 })
        );
        fence.position.set(x, 0.75, z);
        group.add(fence);

        if (i % 2 === 0) {
          addDetailedTree(group, sx * (ARENA_HALF_WIDTH - 5.2), z + 1.5, sx, '#16a34a', '#5c4033', 0.96);
        } else {
          // Bush & blooming wildflowers
          const bush = new THREE.Mesh(
            new THREE.DodecahedronGeometry(1.1, 0),
            new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.82 })
          );
          bush.position.set(sx * (ARENA_HALF_WIDTH - 5.8), 0.85, z);
          const flower = new THREE.Mesh(
            new THREE.SphereGeometry(0.28, 7, 7),
            new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#ca8a04', emissiveIntensity: 0.25 })
          );
          flower.position.set(sx * (ARENA_HALF_WIDTH - 6.3), 1.55, z + 0.3);
          group.add(bush, flower);
        }
      } else if (biome === 'jungle') {
        addDetailedTree(group, x, z, sx, i % 2 === 0 ? '#15803d' : '#059669', '#4a3525', 1.15);
        const fern = new THREE.Mesh(
          new THREE.ConeGeometry(1.25, 1.1, 6),
          new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.75 })
        );
        fern.position.set(sx * (ARENA_HALF_WIDTH - 6.4), 0.55, z - 1.4);
        group.add(fern);
      } else if (biome === 'desert') {
        if (i % 2 === 0) {
          const cactusMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.76 });
          const main = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 4.6, 8), cactusMat);
          main.position.set(x, 2.3, z);
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 1.7, 8), cactusMat);
          arm.position.set(x - sx * 0.75, 2.9, z);
          arm.rotation.z = sx * 0.55;
          group.add(main, arm);
        } else {
          const rock = new THREE.Mesh(
            new THREE.DodecahedronGeometry(2.1, 0),
            new THREE.MeshStandardMaterial({ map: getBuildingTexture('stone', '#d97706'), roughness: 0.84 })
          );
          rock.scale.set(1.2, 1.45, 1.0);
          rock.position.set(x, 2.1, z);
          group.add(rock);
        }
      } else if (biome === 'tundra') {
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.32, 0.45, 2.1, 6),
          new THREE.MeshStandardMaterial({ map: getBuildingTexture('bark', '#451a03'), roughness: 0.9 })
        );
        trunk.position.set(x, 1.05, z);
        const pineMat = new THREE.MeshStandardMaterial({ color: '#e0f2fe', roughness: 0.35, metalness: 0.1 });
        const p1 = new THREE.Mesh(new THREE.ConeGeometry(2.0, 3.6, 7), pineMat);
        p1.position.set(x, 3.2, z);
        const p2 = new THREE.Mesh(new THREE.ConeGeometry(1.5, 3.2, 7), pineMat);
        p2.position.set(x, 5.1, z);
        group.add(trunk, p1, p2);
      } else if (biome === 'volcano') {
        const spire = new THREE.Mesh(
          new THREE.ConeGeometry(1.8, 6.8, 6),
          new THREE.MeshStandardMaterial({ map: getBuildingTexture('stone', '#292524'), roughness: 0.85 })
        );
        spire.position.set(x, 3.4, z);
        const lavaPool = new THREE.Mesh(
          new THREE.CylinderGeometry(1.9, 2.1, 0.14, 14),
          new THREE.MeshStandardMaterial({
            color: '#f97316',
            emissive: '#ef4444',
            emissiveIntensity: 1.05,
            roughness: 0.25,
          })
        );
        lavaPool.position.set(sx * (ARENA_HALF_WIDTH - 6.2), 0.08, z + 1.8);
        group.add(spire, lavaPool);
      } else if (biome === 'ocean') {
        const coral = new THREE.Mesh(
          new THREE.CylinderGeometry(0.85, 0.45, 4.8, 7),
          new THREE.MeshStandardMaterial({
            color: i % 2 === 0 ? '#ec4899' : '#06b6d4',
            emissive: i % 2 === 0 ? '#be185d' : '#0891b2',
            emissiveIntensity: 0.35,
            roughness: 0.4,
          })
        );
        coral.position.set(x, 2.4, z);
        const waterPool = new THREE.Mesh(
          new THREE.CylinderGeometry(1.85, 2.0, 0.12, 14),
          new THREE.MeshStandardMaterial({
            color: '#38bdf8',
            emissive: '#0284c7',
            emissiveIntensity: 0.35,
            roughness: 0.1,
            metalness: 0.6,
          })
        );
        waterPool.position.set(sx * (ARENA_HALF_WIDTH - 6.3), 0.07, z - 1.4);
        group.add(coral, waterPool);
      } else if (biome === 'crystal') {
        const crystalMat = new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? '#d946ef' : '#38bdf8',
          emissive: i % 2 === 0 ? '#a21caf' : '#0284c7',
          emissiveIntensity: 0.62,
          roughness: 0.12,
          metalness: 0.7,
        });
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(1.85, 0), crystalMat);
        shard.scale.set(0.65, 2.5, 0.65);
        shard.position.set(x, 3.3, z);
        shard.rotation.z = sx * 0.22;
        const smallShard = new THREE.Mesh(new THREE.OctahedronGeometry(1.0, 0), crystalMat);
        smallShard.scale.set(0.55, 1.8, 0.55);
        smallShard.position.set(x - sx * 1.1, 1.5, z + 0.8);
        group.add(shard, smallShard);
      } else if (biome === 'sky') {
        const cloud = new THREE.Mesh(
          new THREE.SphereGeometry(2.1, 10, 8),
          new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.82 })
        );
        cloud.scale.set(1.25, 0.65, 1.3);
        cloud.position.set(x, 7.2 + (i % 2) * 1.4, z);
        const pylon = new THREE.Mesh(
          new THREE.CylinderGeometry(0.32, 0.5, 5.2, 8),
          new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.78, roughness: 0.25 })
        );
        pylon.position.set(x, 2.6, z);
        group.add(cloud, pylon);
      } else if (biome === 'cosmos') {
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.36, 0.52, 4.2, 8),
          new THREE.MeshStandardMaterial({ color: '#312e81', roughness: 0.5 })
        );
        stem.position.set(x, 2.1, z);
        const cap = new THREE.Mesh(
          new THREE.SphereGeometry(1.85, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
          new THREE.MeshStandardMaterial({
            color: i % 2 === 0 ? '#a855f7' : '#22d3ee',
            emissive: i % 2 === 0 ? '#7e22ce' : '#0891b2',
            emissiveIntensity: 0.75,
            roughness: 0.2,
          })
        );
        cap.position.set(x, 4.2, z);
        group.add(stem, cap);
      } else {
        const col = new THREE.Mesh(
          new THREE.CylinderGeometry(0.75, 0.92, 8.6, 10),
          new THREE.MeshStandardMaterial({ color: '#fef9c3', roughness: 0.22, metalness: 0.58 })
        );
        col.position.set(x, 4.3, z);
        const orb = new THREE.Mesh(
          new THREE.OctahedronGeometry(1.05, 0),
          new THREE.MeshStandardMaterial({
            color: accentHex,
            emissive: '#f59e0b',
            emissiveIntensity: 0.85,
            metalness: 0.85,
            roughness: 0.15,
          })
        );
        orb.position.set(x, 9.6, z);
        group.add(col, orb);
      }
    }
  }
}

function buildLevelChunk(levelId: number, openedChests?: Set<string>): LevelChunkHandle {
  const lv = getLevelDef(levelId);
  const boss = getBossDef(levelId);
  const zStart = getLevelGateZ(levelId);
  const zCenter = zStart - LEVEL_LENGTH / 2;
  const group = new THREE.Group();

  // 1. High-Detail Biome Terrain Floor with Tactile Bump Relief (broad 108m width)
  const floorTex = getStuddedFloorTexture(lv.floorPrimary, lv.floorSecondary, lv.biome).clone();
  floorTex.needsUpdate = true;
  floorTex.repeat.set(24, 11);
  const floorBump = getTerrainBumpTexture(lv.biome).clone();
  floorBump.needsUpdate = true;
  floorBump.repeat.set(24, 11);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA_HALF_WIDTH * 2, LEVEL_LENGTH),
    new THREE.MeshStandardMaterial({
      map: floorTex,
      bumpMap: floorBump,
      bumpScale: 0.18,
      roughness: lv.biome === 'tundra' || lv.biome === 'crystal' ? 0.34 : 0.74,
      metalness: lv.biome === 'eternal' ? 0.32 : lv.biome === 'crystal' ? 0.2 : 0.04,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, zCenter);
  floor.receiveShadow = true;
  group.add(floor);

  // 2. Tall Carved Stone Masonry Enclosing Walls with Bump Relief & Top Caps
  const wallTex = getBrownWallTexture(lv.wallTint, lv.biome).clone();
  wallTex.needsUpdate = true;
  wallTex.repeat.set(8, 3.2);
  const wallBump = getMasonryBumpTexture().clone();
  wallBump.needsUpdate = true;
  wallBump.repeat.set(8, 3.2);
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    bumpMap: wallBump,
    bumpScale: 0.32,
    roughness: 0.78,
    metalness: lv.biome === 'eternal' ? 0.38 : 0.06,
  });
  const wallCapMat = new THREE.MeshStandardMaterial({
    color: lv.wallCapColor,
    roughness: 0.58,
    metalness: lv.biome === 'eternal' ? 0.65 : 0.12,
  });

  for (const sx of [-1, 1]) {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, ARENA_WALL_HEIGHT, LEVEL_LENGTH + 0.1),
      wallMat
    );
    wall.position.set(sx * ARENA_WALL_X, ARENA_WALL_HEIGHT / 2, zCenter);
    wall.receiveShadow = true;
    group.add(wall);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, LEVEL_LENGTH + 0.1), wallCapMat);
    cap.position.set(sx * ARENA_WALL_X, ARENA_WALL_HEIGHT + 0.45, zCenter);
    group.add(cap);
  }

  // 3. Detailed Biome Flora, Rocks, Bridges & Pools
  addBiomeDecorations(group, lv.biome, zStart, lv.accentColor, levelId);

  // 4. Boss Sleeping Throne Dais & 7 Rarity Display Rings
  const bossHome = getLevelBossHome(levelId);
  const throneDais = new THREE.Mesh(
    new THREE.CylinderGeometry(4.8, 5.6, 0.22, 24),
    new THREE.MeshStandardMaterial({
      map: getBuildingTexture('stone', lv.wallTint),
      roughness: 0.6,
      metalness: 0.28,
    })
  );
  throneDais.position.set(bossHome.x, 0.11, bossHome.z);
  throneDais.receiveShadow = true;
  const throneRing = new THREE.Mesh(
    new THREE.TorusGeometry(4.95, 0.18, 8, 28),
    new THREE.MeshStandardMaterial({
      color: boss.auraColor,
      emissive: new THREE.Color(boss.auraColor),
      emissiveIntensity: 0.46,
      roughness: 0.3,
    })
  );
  throneRing.rotation.x = Math.PI / 2;
  throneRing.position.set(bossHome.x, 0.24, bossHome.z);
  group.add(throneDais, throneRing);

  const nestsLayout = getLevelEggNests(levelId);
  for (const np of nestsLayout) {
    const rStyle = RARITY_STYLE[RARITY_ORDER[np.rarityIndex]];
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.65, 1.92, 22),
      new THREE.MeshBasicMaterial({
        color: rStyle.hex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: np.rarityIndex >= 5 ? 0.84 : 0.5,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(np.x, 0.04, np.z);
    group.add(ring);
  }

  // 5. Hidden Treasure Chest / Ancient Shrine / Crystal Cache for this level!
  const chestDef = getLevelTreasureChest(levelId);
  const chestOpened = Boolean(openedChests?.has(chestDef.id));
  const chestGroup = new THREE.Group();
  chestGroup.position.set(chestDef.x, 0, chestDef.z);

  const chestColor =
    chestDef.secretType === 'ancient_shrine'
      ? '#facc15'
      : chestDef.secretType === 'crystal_cache'
      ? '#38bdf8'
      : '#f59e0b';

  const chestPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.35, 0.26, 12),
    new THREE.MeshStandardMaterial({ map: getBuildingTexture('stone', '#334155'), roughness: 0.7 })
  );
  chestPedestal.position.y = 0.13;
  const chestBox = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.72, 0.85),
    new THREE.MeshStandardMaterial({
      map: getBuildingTexture('timber', chestDef.secretType === 'crystal_cache' ? '#1e3a8a' : '#78350f'),
      roughness: 0.55,
    })
  );
  chestBox.position.y = 0.62;
  chestBox.castShadow = true;

  const chestLid = new THREE.Mesh(
    new THREE.BoxGeometry(1.26, 0.26, 0.9),
    new THREE.MeshStandardMaterial({
      color: chestColor,
      metalness: 0.85,
      roughness: 0.2,
      emissive: new THREE.Color(chestColor),
      emissiveIntensity: chestOpened ? 0.06 : 0.45,
    })
  );
  chestLid.position.set(0, chestOpened ? 1.16 : 1.06, chestOpened ? -0.25 : 0);
  chestLid.rotation.x = chestOpened ? -0.9 : 0;

  const chestBeacon = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.42, 0),
    new THREE.MeshStandardMaterial({
      color: chestColor,
      emissive: new THREE.Color(chestColor),
      emissiveIntensity: 0.95,
      transparent: true,
      opacity: 0.9,
    })
  );
  chestBeacon.position.y = 2.05;
  chestBeacon.visible = !chestOpened;

  chestGroup.add(chestPedestal, chestBox, chestLid, chestBeacon);
  group.add(chestGroup);

  // 6. Wide-Open Level Threshold Strip (ZERO overhead bars or floating signs so bosses & camera stay unobstructed!)
  const archAccent = lv.accentColor;
  const accentMat = new THREE.MeshStandardMaterial({
    color: archAccent,
    emissive: new THREE.Color(archAccent),
    emissiveIntensity: 0.55,
    roughness: 0.25,
    metalness: 0.65,
  });

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(ARENA_HALF_WIDTH * 2, 0.12, 1.2), accentMat);
  stripe.position.set(0, 0.06, zStart);
  group.add(stripe);

  // Subtle low glowing floor bollards tucked flush against the outer boundary walls
  for (const sx of [-ARENA_HALF_WIDTH + 0.45, ARENA_HALF_WIDTH - 0.45]) {
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.4, 0.9), accentMat);
    marker.position.set(sx, 1.2, zStart);
    group.add(marker);
  }

  // 7. Tactical Blocky Obstacles
  const obstacles = getLevelObstacles(levelId);
  for (const ob of obstacles) {
    const obTex =
      ob.kind === 'hedge'
        ? undefined
        : getBuildingTexture(ob.kind === 'pillar' ? 'stone' : 'brick', ob.kind === 'hazard' ? '#b91c1c' : lv.wallTint);
    const obMat = new THREE.MeshStandardMaterial({
      color: ob.kind === 'hedge' ? '#15803d' : ob.kind === 'hazard' ? '#dc2626' : '#ffffff',
      ...(obTex ? { map: obTex } : {}),
      roughness: ob.kind === 'hazard' ? 0.3 : 0.76,
      metalness: ob.kind === 'pillar' ? 0.35 : 0.06,
      emissive: ob.kind === 'hazard' ? '#ef4444' : '#000000',
      emissiveIntensity: ob.kind === 'hazard' ? 0.38 : 0,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(ob.w, ob.h, ob.d), obMat);
    mesh.position.set(ob.x, ob.h / 2, ob.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    const topCap = new THREE.Mesh(
      new THREE.BoxGeometry(ob.w + 0.14, 0.22, ob.d + 0.14),
      new THREE.MeshStandardMaterial({
        color: ob.kind === 'hedge' ? '#4ade80' : lv.accentColor,
        roughness: 0.45,
      })
    );
    topCap.position.set(ob.x, ob.h + 0.11, ob.z);
    group.add(topCap);
  }

  const dispose = () => {
    floorTex.dispose();
    wallTex.dispose();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        const m = obj.material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else if (m) m.dispose();
      }
    });
  };

  return {
    levelId,
    group,
    chestId: chestDef.id,
    chestBeacon,
    chestLid,
    dispose,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// INTERACTIVE START SANCTUARY BUILDINGS (FORGE, TRADING POST, COLLECTION HALL)
// ─────────────────────────────────────────────────────────────────────────────

function createLuckyWheelTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const cx = 256;
  const cy = 256;
  const r = 242;
  const n = LUCKY_WHEEL_SLICES.length;
  const arc = (Math.PI * 2) / n;

  for (let i = 0; i < n; i++) {
    const s = LUCKY_WHEEL_SLICES[i];
    const a0 = i * arc - Math.PI / 2;
    const a1 = a0 + arc;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, a0, a1);
    ctx.closePath();
    ctx.fillStyle = s.color;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#fde047';
    ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a0 + arc / 2);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 22px Inter, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 4;
    ctx.fillText(s.shortLabel, r - 24, 0);
    ctx.restore();
  }

  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#facc15';
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createOpaqueBarrierTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.22, '#7c2d12');
  grad.addColorStop(0.5, '#b45309');
  grad.addColorStop(0.78, '#7c2d12');
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 256);

  // Diagonal caution hazard stripes
  ctx.save();
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.34)';
  ctx.lineWidth = 22;
  for (let x = -256; x < 1280; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 190, 256);
    ctx.stroke();
  }
  ctx.restore();

  // Top & bottom glowing border bands
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 1024, 14);
  ctx.fillRect(0, 242, 1024, 14);

  // Bold readable warning text
  ctx.fillStyle = '#fef08a';
  ctx.font = '900 44px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 10;
  ctx.fillText('OPAQUE RESET LAYER · NEW EGGS SPAWNING', 512, 112);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 26px Inter, system-ui, sans-serif';
  ctx.fillText('BASE LINE SEALED FOR 10 SECONDS · ALL RUNNERS RETURNED TO BASE', 512, 166);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function buildStartSanctuaryBuildings(root: THREE.Group): {
  forgeFlameOrb: THREE.Mesh;
  hallEggOrb: THREE.Mesh;
  resetPanelOrb: THREE.Mesh;
  luckyWheelDisc: THREE.Group;
  armoryGodslayerGroup: THREE.Group;
} {
  const windowMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#f59e0b',
    emissiveIntensity: 0.75,
    roughness: 0.2,
  });

  // 1. PET CRAFTING FORGE (Relocated to South-West Promenade, facing North!)
  const forge = new THREE.Group();
  forge.position.set(CRAFTING_STATION_POS.x, 0, CRAFTING_STATION_POS.z);
  forge.rotation.y = Math.PI;

  const brickMat = new THREE.MeshStandardMaterial({
    map: getBuildingTexture('brick', '#7c2d12'),
    roughness: 0.78,
  });
  const roofForgeMat = new THREE.MeshStandardMaterial({
    map: getBuildingTexture('roof', '#334155'),
    roughness: 0.65,
  });
  const forgeFloor = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 0.28, 4.4),
    new THREE.MeshStandardMaterial({ map: getBuildingTexture('stone', '#475569'), roughness: 0.72 })
  );
  forgeFloor.position.y = 0.14;
  const forgeBack = new THREE.Mesh(new THREE.BoxGeometry(4.8, 3.3, 0.4), brickMat);
  forgeBack.position.set(0, 1.8, -1.8);
  forgeBack.castShadow = true;
  for (const sx of [-2.2, 2.2]) {
    const sideW = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.3, 3.6), brickMat);
    sideW.position.set(sx, 1.8, 0);
    sideW.castShadow = true;
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.1, 1.2), windowMat);
    win.position.set(sx, 2.0, 0.2);
    forge.add(sideW, win);
  }
  const forgeRoof = new THREE.Mesh(new THREE.ConeGeometry(3.9, 2.2, 4), roofForgeMat);
  forgeRoof.rotation.y = Math.PI / 4;
  forgeRoof.position.set(0, 4.55, 0);
  forgeRoof.castShadow = true;
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.4, 0.9), brickMat);
  chimney.position.set(1.3, 4.8, -1.0);
  // Glowing Anvil Interior
  const anvil = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.9, 0.9),
    new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.85, roughness: 0.25 })
  );
  anvil.position.set(0, 0.72, -0.3);
  const forgeFlameOrb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.48, 0),
    new THREE.MeshStandardMaterial({
      color: '#fb923c',
      emissive: '#ef4444',
      emissiveIntensity: 1.15,
    })
  );
  forgeFlameOrb.position.set(0, 1.72, -0.3);
  const forgeSign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.4),
    new THREE.MeshBasicMaterial({
      map: createBannerTexture('PET CRAFTING FORGE', 'MERGE 3 PETS -> NEXT MUTATION · [E]', '#fb923c'),
      transparent: true,
      side: THREE.DoubleSide,
    })
  );
  forgeSign.position.set(0, 4.0, 2.25);
  forge.add(forgeFloor, forgeBack, forgeRoof, chimney, anvil, forgeFlameOrb, forgeSign);
  root.add(forge);

  // 2. PLAYER TRADING POST (East Sanctuary)
  const trading = new THREE.Group();
  trading.position.set(TRADING_POST_POS.x, 0, TRADING_POST_POS.z);
  trading.rotation.y = -Math.PI / 2;

  const timberMat = new THREE.MeshStandardMaterial({
    map: getBuildingTexture('timber', '#92400e'),
    roughness: 0.72,
  });
  const roofTradeMat = new THREE.MeshStandardMaterial({
    map: getBuildingTexture('roof', '#065f46'),
    roughness: 0.6,
  });
  const tradeFloor = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 0.28, 4.4),
    new THREE.MeshStandardMaterial({ map: getBuildingTexture('stone', '#64748b'), roughness: 0.7 })
  );
  tradeFloor.position.y = 0.14;
  const tradeBack = new THREE.Mesh(new THREE.BoxGeometry(4.8, 3.2, 0.36), timberMat);
  tradeBack.position.set(0, 1.75, -1.8);
  const counter = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.05, 0.75), timberMat);
  counter.position.set(0, 0.8, 0.9);
  for (const sx of [-2.15, 2.15]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.38, 3.2, 0.38), timberMat);
    col.position.set(sx, 1.75, 1.8);
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.36, 3.2, 3.6), timberMat);
    sideWall.position.set(sx, 1.75, 0);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.15, 1.3), windowMat);
    win.position.set(sx, 2.0, 0.2);
    trading.add(col, sideWall, win);
  }
  const tradeRoof = new THREE.Mesh(new THREE.ConeGeometry(3.9, 2.1, 4), roofTradeMat);
  tradeRoof.rotation.y = Math.PI / 4;
  tradeRoof.position.set(0, 4.4, 0);
  const tradeSign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.4),
    new THREE.MeshBasicMaterial({
      map: createBannerTexture('TRADING POST', 'SAFE 2-SIDED PET & EGG TRADES · [E]', '#34d399'),
      transparent: true,
      side: THREE.DoubleSide,
    })
  );
  tradeSign.position.set(0, 3.9, 2.25);
  trading.add(tradeFloor, tradeBack, counter, tradeRoof, tradeSign);
  root.add(trading);

  // 3. GRAND 350-PET COLLECTION HALL (South Sanctuary Pavilion)
  const hall = new THREE.Group();
  hall.position.set(COLLECTION_HALL_POS.x, 0, COLLECTION_HALL_POS.z);
  hall.rotation.y = Math.PI;

  const marbleMat = new THREE.MeshStandardMaterial({
    map: getBuildingTexture('stone', '#f1f5f9'),
    roughness: 0.32,
    metalness: 0.22,
  });
  const goldRoofMat = new THREE.MeshStandardMaterial({
    map: getBuildingTexture('roof', '#ca8a04'),
    roughness: 0.26,
    metalness: 0.68,
  });
  const hallBase = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.42, 5.2), marbleMat);
  hallBase.position.y = 0.21;
  const hallBack = new THREE.Mesh(new THREE.BoxGeometry(10.2, 4.4, 0.45), marbleMat);
  hallBack.position.set(0, 2.4, -2.2);
  for (const sx of [-4.6, -2.1, 2.1, 4.6]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 4.4, 10), marbleMat);
    pillar.position.set(sx, 2.4, 2.0);
    hall.add(pillar);
  }
  const hallRoof = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.75, 5.8), goldRoofMat);
  hallRoof.position.set(0, 4.95, 0);
  const hallPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.2, 1.15, 14), marbleMat);
  hallPedestal.position.set(0, 0.95, -0.2);
  const hallEggOrb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.75, 0),
    new THREE.MeshStandardMaterial({
      color: '#fde047',
      emissive: '#f59e0b',
      emissiveIntensity: 0.95,
      metalness: 0.85,
      roughness: 0.14,
    })
  );
  hallEggOrb.position.set(0, 2.35, -0.2);
  const hallSign = new THREE.Mesh(
    new THREE.PlaneGeometry(8.6, 1.9),
    new THREE.MeshBasicMaterial({
      map: createBannerTexture('350-PET COLLECTION HALL', 'SILHOUETTE INDEX · ACHIEVEMENTS · [E]', '#facc15'),
      transparent: true,
      side: THREE.DoubleSide,
    })
  );
  hallSign.position.set(0, 6.2, 2.6);
  hall.add(hallBase, hallBack, hallRoof, hallPedestal, hallEggOrb, hallSign);
  root.add(hall);

  // 4. EGG RESET PANEL CONSOLE (Near Base Line z = 14.5)
  const resetStation = new THREE.Group();
  resetStation.position.set(EGG_RESET_PANEL_POS.x, 0, EGG_RESET_PANEL_POS.z);

  const consoleMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.78,
    roughness: 0.28,
  });
  const amberGlowMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#ea580c',
    emissiveIntensity: 0.95,
    roughness: 0.2,
    metalness: 0.6,
  });
  const resetPad = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.2, 0.3, 20), consoleMat);
  resetPad.position.y = 0.15;
  const resetRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.85, 0.12, 8, 28),
    amberGlowMat
  );
  resetRing.rotation.x = Math.PI / 2;
  resetRing.position.y = 0.32;
  const desk = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.35, 1.2), consoleMat);
  desk.position.set(0, 0.95, -0.35);
  desk.castShadow = true;
  const screenPanel = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 1.05, 0.16),
    new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.85,
      roughness: 0.15,
    })
  );
  screenPanel.position.set(0, 1.95, -0.52);
  screenPanel.rotation.x = -0.22;
  for (const sx of [-1.85, 1.85]) {
    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 3.2, 8), consoleMat);
    pylon.position.set(sx, 1.75, -0.5);
    const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), amberGlowMat);
    cap.position.set(sx, 3.55, -0.5);
    resetStation.add(pylon, cap);
  }
  const resetPanelOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.54, 0), amberGlowMat);
  resetPanelOrb.position.set(0, 3.35, -0.45);
  const resetSign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.8, 1.5),
    new THREE.MeshBasicMaterial({
      map: createBannerTexture(
        'BOSS EGG RESET PANEL',
        'PAY PER BOSS OR ALL 50 · OPAQUE LAYER 2:00 / 10s · [E]',
        '#f59e0b'
      ),
      transparent: true,
      side: THREE.DoubleSide,
    })
  );
  resetSign.position.set(0, 4.7, -0.4);
  resetStation.add(resetPad, resetRing, desk, screenPanel, resetPanelOrb, resetSign);
  root.add(resetStation);

  // 5. LUCKY WHEEL PAVILION (West-Center Sanctuary, $100 OR 15 TP)
  const wheelPavilion = new THREE.Group();
  wheelPavilion.position.set(LUCKY_WHEEL_POS.x, 0, LUCKY_WHEEL_POS.z);

  const stageMat = new THREE.MeshStandardMaterial({
    color: '#4c1d95',
    roughness: 0.38,
    metalness: 0.45,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: '#facc15',
    emissive: '#ca8a04',
    emissiveIntensity: 0.38,
    metalness: 0.88,
    roughness: 0.18,
  });
  const wheelStage = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 0.4, 24), stageMat);
  wheelStage.position.y = 0.2;
  const wheelStageRing = new THREE.Mesh(new THREE.TorusGeometry(3.45, 0.14, 10, 32), goldTrimMat);
  wheelStageRing.rotation.x = Math.PI / 2;
  wheelStageRing.position.y = 0.42;

  for (const sx of [-1.8, 1.8]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 3.6, 10), goldTrimMat);
    leg.position.set(sx, 2.0, -0.5);
    wheelPavilion.add(leg);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.9, 12), goldTrimMat);
  axle.rotation.x = Math.PI / 2;
  axle.position.set(0, 3.25, -0.35);

  const luckyWheelDisc = new THREE.Group();
  luckyWheelDisc.position.set(0, 3.25, 0.05);
  const wheelTex = createLuckyWheelTexture();
  const discMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(2.15, 2.15, 0.24, 32),
    [
      goldTrimMat,
      new THREE.MeshStandardMaterial({ map: wheelTex, roughness: 0.35, metalness: 0.12 }),
      new THREE.MeshStandardMaterial({ map: wheelTex, roughness: 0.35, metalness: 0.12 }),
    ]
  );
  discMesh.rotation.x = Math.PI / 2;
  luckyWheelDisc.add(discMesh);

  const outerRim = new THREE.Mesh(new THREE.TorusGeometry(2.18, 0.12, 10, 32), goldTrimMat);
  luckyWheelDisc.add(outerRim);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const peg = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), goldTrimMat);
    peg.position.set(Math.cos(a) * 2.05, Math.sin(a) * 2.05, 0.15);
    luckyWheelDisc.add(peg);
  }

  const pointer = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.72, 4),
    new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 0.8 })
  );
  pointer.rotation.z = Math.PI;
  pointer.position.set(0, 5.55, 0.22);

  const wheelSign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 1.45),
    new THREE.MeshBasicMaterial({
      map: createBannerTexture('LUCKY WHEEL', 'ONLY $100 OR 15 TP · WIN CASH, TP & MYTHIC PETS · [E]', '#ec4899'),
      transparent: true,
      side: THREE.DoubleSide,
    })
  );
  wheelSign.position.set(0, 6.65, 0.1);
  wheelPavilion.add(wheelStage, wheelStageRing, axle, luckyWheelDisc, pointer, wheelSign);
  root.add(wheelPavilion);

  // 6. BOSS WEAPON ARMORY (East-Center Sanctuary — Most Costly Boss-Killer Weapons!)
  const armory = new THREE.Group();
  armory.position.set(WEAPON_SHOP_POS.x, 0, WEAPON_SHOP_POS.z);

  const obsMat = new THREE.MeshStandardMaterial({
    map: getBuildingTexture('stone', '#1e1b4b'),
    roughness: 0.42,
    metalness: 0.55,
  });
  const crimsonMat = new THREE.MeshStandardMaterial({
    color: '#f43f5e',
    emissive: '#e11d48',
    emissiveIntensity: 1.0,
    roughness: 0.2,
    metalness: 0.7,
  });
  const armBase = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.42, 5.2), obsMat);
  armBase.position.y = 0.21;
  const armBack = new THREE.Mesh(new THREE.BoxGeometry(6.8, 4.2, 0.48), obsMat);
  armBack.position.set(0, 2.3, -2.2);
  for (const sx of [-3.1, 3.1]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 4.4, 10), goldTrimMat);
    col.position.set(sx, 2.35, 2.0);
    const brazier = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), crimsonMat);
    brazier.position.set(sx, 4.85, 2.0);
    armory.add(col, brazier);
  }
  const armRoof = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.55, 5.6), obsMat);
  armRoof.position.set(0, 4.65, 0);
  const armRoofTrim = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.18, 5.8), goldTrimMat);
  armRoofTrim.position.set(0, 4.98, 0);

  // Showcase Pedestal with Floating ETERNAL GODSLAYER OBLITERATOR Replica
  const showcasePed = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 1.0, 14), obsMat);
  showcasePed.position.set(0, 0.9, 0.2);
  const armoryGodslayerGroup = new THREE.Group();
  armoryGodslayerGroup.position.set(0, 2.5, 0.2);
  const gsBlade = new THREE.Mesh(new THREE.BoxGeometry(0.34, 2.35, 0.12), crimsonMat);
  gsBlade.position.y = 0.45;
  const gsEdge = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.65, 4), goldTrimMat);
  gsEdge.position.y = 1.92;
  const gsGuard = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.22, 0.24), goldTrimMat);
  gsGuard.position.y = -0.68;
  const gsHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.72, 8), obsMat);
  gsHandle.position.y = -1.1;
  const gsHalo = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.05, 8, 24), goldTrimMat);
  gsHalo.position.y = 0.25;
  armoryGodslayerGroup.add(gsBlade, gsEdge, gsGuard, gsHandle, gsHalo);

  const armorySign = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 1.6),
    new THREE.MeshBasicMaterial({
      map: createBannerTexture(
        'BOSS WEAPON ARMORY',
        'BUY WEAPONS UP TO $5Qa GODSLAYER TO KILL BOSSES · [E]',
        '#f43f5e'
      ),
      transparent: true,
      side: THREE.DoubleSide,
    })
  );
  armorySign.position.set(0, 6.05, 2.45);
  armory.add(armBase, armBack, armRoof, armRoofTrim, showcasePed, armoryGodslayerGroup, armorySign);
  root.add(armory);

  return { forgeFlameOrb, hallEggOrb, resetPanelOrb, luckyWheelDisc, armoryGodslayerGroup };
}

// ─────────────────────────────────────────────────────────────────────────────
// 5-TIER TREADMILL TRAINING BAY + TRAIL SHOP BOOTH IN START SAFE AREA
// ─────────────────────────────────────────────────────────────────────────────

function buildStartTrainingAndShop(root: THREE.Group): {
  treadmillBelts: TreadmillBeltHandle[];
  trailShopArch: THREE.Group;
} {
  const treadmillBelts: TreadmillBeltHandle[] = [];

  for (const pad of TREADMILL_PADS) {
    const tmDef = TREADMILLS[pad.tier - 1];
    const grp = new THREE.Group();
    grp.position.set(pad.x, 0, pad.z);
    grp.rotation.y = pad.facingYaw;

    const frameMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.35,
      metalness: 0.65,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: tmDef.accentColor,
      emissive: new THREE.Color(tmDef.accentColor),
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.72,
    });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.34, 3.4), frameMat);
    chassis.position.y = 0.17;
    chassis.castShadow = true;
    grp.add(chassis);

    const beltTex = getTreadmillBeltTexture(tmDef.beltColor, tmDef.accentColor).clone();
    beltTex.needsUpdate = true;
    const belt = new THREE.Mesh(
      new THREE.PlaneGeometry(1.45, 2.95),
      new THREE.MeshStandardMaterial({
        map: beltTex,
        roughness: 0.7,
        metalness: 0.1,
      })
    );
    belt.rotation.x = -Math.PI / 2;
    belt.position.set(0, 0.36, -0.05);
    grp.add(belt);

    for (const sx of [-0.88, 0.88]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.55, 0.14), frameMat);
      post.position.set(sx, 0.95, 1.32);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.4), accentMat);
      rail.position.set(sx, 1.25, 0.68);
      grp.add(post, rail);
    }
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.55, 0.32), frameMat);
    consoleBox.position.set(0, 1.72, 1.32);
    const screen = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.34, 0.08), accentMat);
    screen.position.set(0, 1.74, 1.14);
    grp.add(consoleBox, screen);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 0.92),
      new THREE.MeshBasicMaterial({
        map: createBannerTexture(
          `T${tmDef.tier} ${tmDef.name.toUpperCase()}`,
          `+${tmDef.pointsPerSec} TP/s · ${tmDef.unlockCost === 0 ? 'FREE' : formatMoney(tmDef.unlockCost)}`,
          tmDef.accentColor
        ),
        transparent: true,
        side: THREE.DoubleSide,
      })
    );
    sign.position.set(0, 2.65, 1.32);
    sign.rotation.y = Math.PI;
    grp.add(sign);

    const accentRing = new THREE.Mesh(
      new THREE.RingGeometry(1.85, 2.08, 22),
      new THREE.MeshBasicMaterial({
        color: tmDef.accentColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
      })
    );
    accentRing.rotation.x = -Math.PI / 2;
    accentRing.position.y = 0.05;
    grp.add(accentRing);

    root.add(grp);
    treadmillBelts.push({ tier: tmDef.tier, tex: beltTex, accentRing });
  }

  // Dedicated Trail Shop Booth
  const trailShopArch = new THREE.Group();
  trailShopArch.position.set(TRAIL_SHOP_POS.x, 0, TRAIL_SHOP_POS.z);
  trailShopArch.rotation.y = -Math.PI / 2;

  const boothBase = new THREE.Mesh(
    new THREE.CylinderGeometry(2.3, 2.6, 0.32, 20),
    new THREE.MeshStandardMaterial({ color: '#1e1b4b', roughness: 0.3, metalness: 0.65 })
  );
  boothBase.position.y = 0.16;
  const rainbowRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.15, 0.22, 10, 28, Math.PI),
    new THREE.MeshStandardMaterial({
      color: '#ec4899',
      emissive: '#a855f7',
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.75,
    })
  );
  rainbowRing.position.y = 0.32;
  rainbowRing.name = 'trailArchRing';

  const orb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.62, 0),
    new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#38bdf8',
      emissiveIntensity: 0.9,
      metalness: 0.85,
      roughness: 0.15,
    })
  );
  orb.position.y = 1.65;
  orb.name = 'trailShopOrb';

  const shopSign = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 1.25),
    new THREE.MeshBasicMaterial({
      map: createBannerTexture('TRAIL SHOP', 'COSMETIC & SPEED-BOOST TRAILS · [E]', '#f472b6'),
      transparent: true,
      side: THREE.DoubleSide,
    })
  );
  shopSign.position.set(0, 3.25, 0);
  shopSign.rotation.y = Math.PI;

  trailShopArch.add(boothBase, rainbowRing, orb, shopSign);
  root.add(trailShopArch);

  return { treadmillBelts, trailShopArch };
}

export function buildContinuousArena(): ContinuousArenaHandle {
  const root = new THREE.Group();

  root.add(buildSkyDome());

  // START SAFE AREA
  const startLen = START_BACK_Z - SAFE_ZONE_Z;
  const startCenterZ = SAFE_ZONE_Z + startLen / 2;

  const startFloorTex = getPlazaTileTexture().clone();
  startFloorTex.needsUpdate = true;
  startFloorTex.repeat.set(22, 14);
  const startFloorBump = getPlazaBumpTexture().clone();
  startFloorBump.needsUpdate = true;
  startFloorBump.repeat.set(22, 14);

  const startFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA_HALF_WIDTH * 2, startLen),
    new THREE.MeshStandardMaterial({
      map: startFloorTex,
      bumpMap: startFloorBump,
      bumpScale: 0.14,
      roughness: 0.68,
      metalness: 0.08,
    })
  );
  startFloor.rotation.x = -Math.PI / 2;
  startFloor.position.set(0, 0.01, startCenterZ);
  startFloor.receiveShadow = true;
  root.add(startFloor);

  // Permanent Base Line Threshold Strip + Twin Emitter Towers at z = SAFE_ZONE_Z (108m wide)
  const baseLineStrip = new THREE.Mesh(
    new THREE.BoxGeometry(ARENA_HALF_WIDTH * 2, 0.16, 1.4),
    new THREE.MeshStandardMaterial({
      color: '#22c55e',
      emissive: '#16a34a',
      emissiveIntensity: 0.55,
      roughness: 0.3,
      metalness: 0.6,
    })
  );
  baseLineStrip.position.set(0, 0.08, SAFE_ZONE_Z);
  root.add(baseLineStrip);

  for (const sx of [-1, 1]) {
    const emitter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 1.25, 15.5, 10),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.8, roughness: 0.25 })
    );
    emitter.position.set(sx * (ARENA_HALF_WIDTH - 1.2), 7.75, SAFE_ZONE_Z);
    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.1, 0),
      new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#ea580c',
        emissiveIntensity: 1.1,
      })
    );
    beacon.position.set(sx * (ARENA_HALF_WIDTH - 1.2), 16.4, SAFE_ZONE_Z);
    root.add(emitter, beacon);
  }

  // Rising Timed Opaque Reset Layer Wall (108m × 15m — rises for 10s every 2 minutes!)
  const opaqueBarrierGroup = new THREE.Group();
  opaqueBarrierGroup.position.set(0, -16, SAFE_ZONE_Z);
  opaqueBarrierGroup.visible = false;
  const opaqueTex = createOpaqueBarrierTexture();
  const opaqueBarrierMat = new THREE.MeshStandardMaterial({
    map: opaqueTex,
    color: '#ffffff',
    emissive: '#d97706',
    emissiveIntensity: 0.42,
    transparent: true,
    opacity: 0.94,
    roughness: 0.24,
    metalness: 0.4,
    side: THREE.DoubleSide,
  });
  const opaqueWall = new THREE.Mesh(
    new THREE.BoxGeometry(ARENA_HALF_WIDTH * 2, 15, 1.1),
    opaqueBarrierMat
  );
  opaqueWall.position.set(0, 7.5, 0);
  opaqueBarrierGroup.add(opaqueWall);
  root.add(opaqueBarrierGroup);

  const startWallTex = getBrownWallTexture('#9c663b', 'farm').clone();
  startWallTex.needsUpdate = true;
  startWallTex.repeat.set(9, 3.2);
  const startWallBump = getMasonryBumpTexture().clone();
  startWallBump.needsUpdate = true;
  startWallBump.repeat.set(9, 3.2);
  const startWallMat = new THREE.MeshStandardMaterial({
    map: startWallTex,
    bumpMap: startWallBump,
    bumpScale: 0.32,
    roughness: 0.82,
  });
  const greenCapMat = new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.72 });

  for (const sx of [-1, 1]) {
    const sideWall = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, ARENA_WALL_HEIGHT, startLen + 2),
      startWallMat
    );
    sideWall.position.set(sx * ARENA_WALL_X, ARENA_WALL_HEIGHT / 2, startCenterZ);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, startLen + 2), greenCapMat);
    cap.position.set(sx * ARENA_WALL_X, ARENA_WALL_HEIGHT + 0.45, startCenterZ);
    root.add(sideWall, cap);
  }

  const backWall = new THREE.Mesh(
    new THREE.BoxGeometry(ARENA_HALF_WIDTH * 2 + 4, ARENA_WALL_HEIGHT, 2.4),
    startWallMat
  );
  backWall.position.set(0, ARENA_WALL_HEIGHT / 2, START_BACK_Z + 1);
  const backCap = new THREE.Mesh(
    new THREE.BoxGeometry(ARENA_HALF_WIDTH * 2 + 4.4, 0.9, 2.8),
    greenCapMat
  );
  backCap.position.set(0, ARENA_WALL_HEIGHT + 0.45, START_BACK_Z + 1);
  root.add(backWall, backCap);

  const startBanner = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 5.4),
    new THREE.MeshBasicMaterial({
      map: createBannerTexture(
        'SAFE SANCTUARY · 5 BASES · LUCKY WHEEL · WEAPON ARMORY',
        'LEFT & RIGHT BOSSES ON ALL 50 LEVELS · RESET PANEL · FORGE · HALL',
        '#22c55e'
      ),
      transparent: true,
    })
  );
  startBanner.position.set(0, 12.6, START_BACK_Z - 0.35);
  startBanner.rotation.y = Math.PI;
  root.add(startBanner);

  const baseSlots: BaseVisualHandle[] = BASE_ANCHORS.map((_, i) => {
    const b = buildBasePlotShell(i);
    root.add(b.root);
    return b;
  });

  const { treadmillBelts, trailShopArch } = buildStartTrainingAndShop(root);
  const { forgeFlameOrb, hallEggOrb, resetPanelOrb, luckyWheelDisc, armoryGodslayerGroup } =
    buildStartSanctuaryBuildings(root);

  // Atmospheric Particle Field
  const pCount = 200;
  const pPos = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    pPos[i * 3] = (Math.random() - 0.5) * (ARENA_HALF_WIDTH * 1.9);
    pPos[i * 3 + 1] = 0.6 + Math.random() * 16;
    pPos[i * 3 + 2] = (Math.random() - 0.5) * 90;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const particleMat = new THREE.PointsMaterial({
    color: '#fef08a',
    size: 0.34,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const particles = new THREE.Points(pGeo, particleMat);
  root.add(particles);

  // Continuous Distant Horizon Shell
  const totalCorridorLen = TOTAL_LEVELS * LEVEL_LENGTH;
  const corridorMidZ = SAFE_ZONE_Z - totalCorridorLen / 2;
  const baseUnderFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA_HALF_WIDTH * 2, totalCorridorLen + 100),
    new THREE.MeshStandardMaterial({ color: '#1b8a30', roughness: 0.9 })
  );
  baseUnderFloor.rotation.x = -Math.PI / 2;
  baseUnderFloor.position.set(0, -0.08, corridorMidZ);
  root.add(baseUnderFloor);

  const farWallMat = new THREE.MeshStandardMaterial({ color: '#8f5d36', roughness: 0.88 });
  for (const sx of [-1, 1]) {
    const farWall = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, ARENA_WALL_HEIGHT - 0.1, totalCorridorLen + 100),
      farWallMat
    );
    farWall.position.set(sx * (ARENA_WALL_X + 0.35), ARENA_WALL_HEIGHT / 2 - 0.05, corridorMidZ);
    root.add(farWall);
  }

  // LEVEL 50 GOLDEN FINISH SANCTUARY -> SEAMLESSLY OPENING INTO THE FINAL BOSS SANCTUM
  const finLen = FINISH_START_Z - FINAL_BOSS_GATE_Z;
  const finCenterZ = FINISH_START_Z - finLen / 2;

  const goldFloorTex = getStuddedFloorTexture('#facc15', '#eab308', 'eternal').clone();
  goldFloorTex.needsUpdate = true;
  goldFloorTex.repeat.set(24, 14);
  const goldFloorBump = getTerrainBumpTexture('eternal').clone();
  goldFloorBump.needsUpdate = true;
  goldFloorBump.repeat.set(24, 14);
  const finFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA_HALF_WIDTH * 2, finLen),
    new THREE.MeshStandardMaterial({
      map: goldFloorTex,
      bumpMap: goldFloorBump,
      bumpScale: 0.16,
      roughness: 0.26,
      metalness: 0.58,
    })
  );
  finFloor.rotation.x = -Math.PI / 2;
  finFloor.position.set(0, 0.02, finCenterZ);
  root.add(finFloor);

  const goldWallTex = getBrownWallTexture('#b8860b', 'eternal').clone();
  goldWallTex.needsUpdate = true;
  goldWallTex.repeat.set(10, 3.5);
  const goldWallBump = getMasonryBumpTexture().clone();
  goldWallBump.needsUpdate = true;
  goldWallBump.repeat.set(10, 3.5);
  const goldWallMat = new THREE.MeshStandardMaterial({
    map: goldWallTex,
    bumpMap: goldWallBump,
    bumpScale: 0.28,
    roughness: 0.30,
    metalness: 0.58,
  });
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(2.2, ARENA_WALL_HEIGHT + 4, finLen + 2), goldWallMat);
    w.position.set(sx * ARENA_WALL_X, (ARENA_WALL_HEIGHT + 4) / 2, finCenterZ);
    root.add(w);
  }

  const beaconMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#f59e0b',
    emissiveIntensity: 0.9,
    metalness: 0.85,
    roughness: 0.15,
  });
  for (const sx of [-13, 13]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.0, 36, 12), beaconMat);
    col.position.set(sx, 18, FINAL_BOSS_GATE_Z + 4);
    root.add(col);
  }
  const finishBeaconRing = new THREE.Mesh(new THREE.TorusGeometry(11.5, 0.8, 12, 32), beaconMat);
  finishBeaconRing.position.set(0, 32, FINAL_BOSS_GATE_Z + 4);
  root.add(finishBeaconRing);

  const finishSign = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 6.4),
    new THREE.MeshBasicMaterial({
      map: createBannerTexture(
        'LEVEL 50 · FINAL CHALLENGE GATE',
        'STEP NORTH TO FACE ANIMUS WITCH HUNTER!',
        '#f43f5e',
        'Defeat the Final Boss to claim the Exclusive ANIMUS WITCH HUNTER EGG'
      ),
      transparent: true,
      side: THREE.DoubleSide,
    })
  );
  finishSign.position.set(0, 17, FINAL_BOSS_GATE_Z + 4);
  root.add(finishSign);

  const finishTrophy = new THREE.Group();
  finishTrophy.position.set(FINISH_TROPHY_POS.x, 0, FINISH_TROPHY_POS.z);
  const dais = new THREE.Mesh(
    new THREE.CylinderGeometry(4.5, 5.4, 1.4, 18),
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.65 })
  );
  dais.position.y = 0.7;
  const cupBase = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.6, 1.2, 12), beaconMat);
  cupBase.position.y = 2.0;
  const cupBody = new THREE.Mesh(new THREE.OctahedronGeometry(2.0, 0), beaconMat);
  cupBody.position.y = 4.6;
  cupBody.name = 'trophyCore';
  finishTrophy.add(dais, cupBase, cupBody);
  root.add(finishTrophy);

  // ── CONTINUOUS FINAL BOSS SANCTUM (ANIMUS WITCH HUNTER ARENA, ±56m × 176m) ──
  const sanctumLen = FINAL_BOSS_GATE_Z - ARENA_NORTH_WALL_Z;
  const sanctumCenterZ = FINAL_BOSS_GATE_Z - sanctumLen / 2;
  const sanctumW = FINAL_BOSS_ARENA_HALF_WIDTH * 2;

  const sanctumFloorBump = getMasonryBumpTexture().clone();
  sanctumFloorBump.needsUpdate = true;
  sanctumFloorBump.repeat.set(9, 14);
  const sanctumFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(sanctumW, sanctumLen),
    new THREE.MeshStandardMaterial({
      map: getSanctumFloorTexture(),
      bumpMap: sanctumFloorBump,
      bumpScale: 0.22,
      roughness: 0.36,
      metalness: 0.52,
    })
  );
  sanctumFloor.rotation.x = -Math.PI / 2;
  sanctumFloor.position.set(0, 0.04, sanctumCenterZ);
  sanctumFloor.receiveShadow = true;
  root.add(sanctumFloor);

  // Glowing arcane summoning circle at Sanctum center
  const outerSigil = new THREE.Mesh(
    new THREE.RingGeometry(36, 38.5, 56),
    new THREE.MeshBasicMaterial({ color: '#a855f7', transparent: true, opacity: 0.55, side: THREE.DoubleSide })
  );
  outerSigil.rotation.x = -Math.PI / 2;
  outerSigil.position.set(FINAL_BOSS_ARENA_CENTER.x, 0.09, FINAL_BOSS_ARENA_CENTER.z);
  const innerSigil = new THREE.Mesh(
    new THREE.RingGeometry(18, 19.6, 48),
    new THREE.MeshBasicMaterial({ color: '#f43f5e', transparent: true, opacity: 0.65, side: THREE.DoubleSide })
  );
  innerSigil.rotation.x = -Math.PI / 2;
  innerSigil.position.set(FINAL_BOSS_ARENA_CENTER.x, 0.1, FINAL_BOSS_ARENA_CENTER.z);
  root.add(outerSigil, innerSigil);

  const sanctumWallBump = getMasonryBumpTexture().clone();
  sanctumWallBump.needsUpdate = true;
  sanctumWallBump.repeat.set(8, 3);
  const obsidianWallMat = new THREE.MeshStandardMaterial({
    map: getSanctumWallTexture(),
    bumpMap: sanctumWallBump,
    bumpScale: 0.34,
    roughness: 0.42,
    metalness: 0.62,
  });
  const wallH = ARENA_WALL_HEIGHT + 16;

  // East & West enclosing walls of the widened Sanctum
  for (const sx of [-1, 1]) {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(2.8, wallH, sanctumLen + 4), obsidianWallMat);
    sw.position.set(sx * (FINAL_BOSS_ARENA_HALF_WIDTH + 1.2), wallH / 2, sanctumCenterZ);
    root.add(sw);

    // Shoulder wing walls connecting narrow ±24m corridor to wide ±56m Sanctum
    const wingW = FINAL_BOSS_ARENA_HALF_WIDTH - ARENA_HALF_WIDTH + 2;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(wingW, wallH, 2.8), obsidianWallMat);
    wing.position.set(sx * (ARENA_HALF_WIDTH + wingW / 2), wallH / 2, FINAL_BOSS_GATE_Z);
    root.add(wing);
  }

  // Far North Obsidian Sanctum Wall
  const northEndWall = new THREE.Mesh(
    new THREE.BoxGeometry(sanctumW + 6, wallH + 6, 3.6),
    obsidianWallMat
  );
  northEndWall.position.set(0, (wallH + 6) / 2, ARENA_NORTH_WALL_Z - 1.4);
  root.add(northEndWall);

  // 10 Towering Gothic Obsidian Pillars with Arcane Braziers circling the Sanctum
  const flameMat = new THREE.MeshStandardMaterial({
    color: '#fb7185',
    emissive: '#e11d48',
    emissiveIntensity: 1.5,
  });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.18;
    const px = Math.cos(a) * 44;
    const pz = FINAL_BOSS_ARENA_CENTER.z + Math.sin(a) * 58;
    if (pz > FINAL_BOSS_GATE_Z - 12 && Math.abs(px) < 18) continue;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.2, 28, 8), obsidianWallMat);
    pillar.position.set(px, 14, pz);
    const brazier = new THREE.Mesh(new THREE.OctahedronGeometry(1.5, 0), flameMat);
    brazier.position.set(px, 29.5, pz);
    root.add(pillar, brazier);
  }

  // Dynamic Streamed Sequential Level Chunks
  const activeChunks = new Map<number, LevelChunkHandle>();

  const updateChestStates = (openedChests: Set<string>) => {
    for (const chunk of activeChunks.values()) {
      const opened = openedChests.has(chunk.chestId);
      if (chunk.chestBeacon) {
        chunk.chestBeacon.visible = !opened;
      }
      if (chunk.chestLid) {
        chunk.chestLid.position.y = opened ? 1.16 : 1.06;
        chunk.chestLid.position.z = opened ? -0.25 : 0;
        chunk.chestLid.rotation.x = opened ? -0.9 : 0;
      }
    }
  };

  const syncVisibleLevels = (
    centerLevel: number,
    _unlockedLevel: number,
    drawRadius = 5,
    openedChests?: Set<string>
  ) => {
    const clampedCenter = Math.max(1, Math.min(TOTAL_LEVELS, centerLevel || 1));
    const minLv = Math.max(1, clampedCenter - Math.max(2, drawRadius - 1));
    const maxLv = Math.min(TOTAL_LEVELS, clampedCenter + drawRadius + 1);

    for (const [lvId, handle] of activeChunks.entries()) {
      if (lvId < minLv || lvId > maxLv) {
        root.remove(handle.group);
        handle.dispose();
        activeChunks.delete(lvId);
      }
    }

    for (let lvId = minLv; lvId <= maxLv; lvId++) {
      if (!activeChunks.has(lvId)) {
        const chunk = buildLevelChunk(lvId, openedChests);
        root.add(chunk.group);
        activeChunks.set(lvId, chunk);
      }
    }
  };

  syncVisibleLevels(1, TOTAL_LEVELS, 5);

  const dispose = () => {
    for (const ch of activeChunks.values()) {
      root.remove(ch.group);
      ch.dispose();
    }
    activeChunks.clear();
    startFloorTex.dispose();
    startFloorBump.dispose();
    opaqueTex.dispose();
    startWallTex.dispose();
    goldFloorTex.dispose();
    goldWallTex.dispose();
    for (const b of treadmillBelts) b.tex.dispose();
    pGeo.dispose();
    particleMat.dispose();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        const m = obj.material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else if (m) m.dispose();
      }
    });
  };

  return {
    root,
    baseSlots,
    finishTrophy,
    finishBeaconRing,
    treadmillBelts,
    trailShopArch,
    forgeFlameOrb,
    hallEggOrb,
    resetPanelOrb,
    luckyWheelDisc,
    armoryGodslayerGroup,
    opaqueBarrierGroup,
    opaqueBarrierMat,
    particles,
    particleMat,
    activeChunks,
    syncVisibleLevels,
    updateChestStates,
    dispose,
  };
}
