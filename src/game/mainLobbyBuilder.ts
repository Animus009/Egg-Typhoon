import * as THREE from 'three';
import { formatMoney } from '../shared/format.ts';
import type { GlobalLeaderboardData } from '../shared/types.ts';
import {
  MAIN_LOBBY_CREDIT_MONUMENT_POS,
  MAIN_LOBBY_FOUNTAIN_POS,
  MAIN_LOBBY_LEADERBOARD_POS,
  MAIN_LOBBY_PORTAL_POS,
  MAIN_LOBBY_PRIVATE_GAZEBO_POS,
  MAIN_LOBBY_PUBLIC_BOARD_POS,
  MAIN_LOBBY_RADIUS,
} from '../shared/worldMath.ts';
import {
  getBuildingBumpTexture,
  getBuildingTexture,
  getFoliageBumpTexture,
  getFoliageTexture,
  getMasonryBumpTexture,
  getPlazaBumpTexture,
  getTerrainBumpTexture,
  getTextureMaxAnisotropy,
  getWaterCausticsTexture,
} from './textures.ts';

export interface MainLobbyHandle {
  root: THREE.Group;
  portalRingOuter: THREE.Mesh;
  portalRingInner: THREE.Mesh;
  portalCore: THREE.Mesh;
  fountainWater: THREE.Mesh;
  fountainParticles: THREE.Points;
  leaderboardCanvas: HTMLCanvasElement;
  leaderboardTexture: THREE.CanvasTexture;
  updateLeaderboardBoard: (data: GlobalLeaderboardData | null, onlineCount: number, publicServers: number) => void;
  update: (time: number, dt: number) => void;
  dispose: () => void;
}

function createLushParkGrassTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#3ca142';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle dappled lawn patches
  for (let i = 0; i < 420; i++) {
    const x = (i * 197) % 512;
    const y = (i * 313) % 512;
    const r = 10 + (i % 24);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(84, 196, 84, 0.22)' : 'rgba(34, 128, 48, 0.20)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp grass blade strokes & clover highlights
  for (let i = 0; i < 2400; i++) {
    const x = (i * 73 + (i % 19) * 11) % 512;
    const y = (i * 151 + (i % 13) * 17) % 512;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(134, 239, 122, 0.42)' : 'rgba(22, 101, 52, 0.34)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + ((i % 5) - 2) * 1.4, y - 5 - (i % 5));
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = getTextureMaxAnisotropy();
  return tex;
}

function createCobblePathTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#a89f8e';
  ctx.fillRect(0, 0, 512, 512);

  const colors = ['#ebe5d9', '#dcd4c5', '#f2ede3', '#d2c9b8'];
  for (let row = 0; row < 8; row++) {
    const offset = (row % 2) * 48;
    for (let col = -1; col < 7; col++) {
      const x = col * 96 + offset + 5;
      const y = row * 64 + 5;
      const baseHex = colors[(row * 5 + col + 10) % colors.length];
      const grad = ctx.createLinearGradient(x, y, x, y + 54);
      grad.addColorStop(0, baseHex);
      grad.addColorStop(1, '#c3b9a7');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x, y, 86, 54, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(84, 76, 65, 0.45)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 1, y + 1, 84, 52);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 12);
  tex.anisotropy = getTextureMaxAnisotropy();
  return tex;
}

function createHubSignTexture(
  title: string,
  subtitle: string,
  accentHex: string,
  bgHex = '#0f172a'
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 320;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.beginPath();
  ctx.roundRect(12, 12, 1000, 296, 28);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(18, 18, 988, 284, 24);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 58px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 512, 122);

  ctx.fillStyle = accentHex;
  ctx.font = '800 32px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(subtitle, 512, 212);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawGlobalLeaderboardCanvas(
  canvas: HTMLCanvasElement,
  data: GlobalLeaderboardData | null,
  onlineCount: number,
  publicServers: number
): void {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0b1120');
  grad.addColorStop(1, '#131d35');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 12;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  ctx.fillStyle = '#fbbf24';
  ctx.font = '900 54px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GLOBAL HALL OF CHAMPIONS', w / 2, 82);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 26px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    `MAIN LOBBY: ${onlineCount} ONLINE   ·   ${publicServers} PUBLIC SERVERS LIVE`,
    w / 2,
    134
  );

  // Divider
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(48, 166);
  ctx.lineTo(w - 48, 166);
  ctx.stroke();

  const rows = data?.richest?.slice(0, 7) ?? [];
  if (rows.length === 0) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 34px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Steal eggs & defeat ANIMUS WITCH HUNTER to claim #1!', w / 2, 430);
  } else {
    ctx.textAlign = 'left';
    ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('RANK', 64, 212);
    ctx.fillText('PLAYER', 170, 212);
    ctx.fillText('LV', 555, 212);
    ctx.fillText('BOSSES', 660, 212);
    ctx.textAlign = 'right';
    ctx.fillText('TOTAL EARNED', w - 64, 212);

    rows.forEach((row, idx) => {
      const y = 278 + idx * 82;
      ctx.fillStyle = idx === 0 ? 'rgba(245, 158, 11, 0.18)' : idx % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.015)';
      ctx.beginPath();
      ctx.roundRect(44, y - 34, w - 88, 66, 14);
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.fillStyle = idx === 0 ? '#fbbf24' : idx === 1 ? '#e2e8f0' : idx === 2 ? '#f59e0b' : '#94a3b8';
      ctx.font = '900 32px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(`#${row.rank}`, 68, y + 10);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 30px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(row.name.slice(0, 16), 170, y + 10);

      ctx.fillStyle = '#38bdf8';
      ctx.font = '800 28px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(`${row.highestLevel}`, 555, y + 10);

      ctx.fillStyle = '#c084fc';
      ctx.fillText(`${row.bossesDefeated}`, 682, y + 10);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#4ade80';
      ctx.font = '900 30px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(formatMoney(row.totalEarned), w - 64, y + 10);
    });
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.font = '700 22px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('PRESS [L] OR CLICK LEADERBOARD TO VIEW TOP 50 CATEGORIES', w / 2, h - 42);
}

function addParkTree(
  group: THREE.Group,
  x: number,
  z: number,
  scale: number,
  leafHex: string,
  barkMat: THREE.Material
): void {
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);

  // Flared trunk & roots
  const trunkH = 5.4 * scale;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.38 * scale, 0.74 * scale, trunkH, 9), barkMat);
  trunk.position.y = trunkH / 2;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  // 3 outward branches
  for (let b = 0; b < 3; b++) {
    const ang = (b / 3) * Math.PI * 2 + x * 0.13;
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.26 * scale, 2.5 * scale, 6), barkMat);
    br.position.set(Math.cos(ang) * 0.9 * scale, trunkH * 0.76, Math.sin(ang) * 0.9 * scale);
    br.rotation.z = -Math.cos(ang) * 0.65;
    br.rotation.x = Math.sin(ang) * 0.65;
    tree.add(br);
  }

  // Sculpted 4-lobe botanical canopy with lush leaf textures + bump relief
  const baseCol = new THREE.Color(leafHex);
  const foliageBump = getFoliageBumpTexture();
  const matA = new THREE.MeshStandardMaterial({
    map: getFoliageTexture(leafHex),
    bumpMap: foliageBump,
    bumpScale: 0.24,
    roughness: 0.78,
  });
  const matB = new THREE.MeshStandardMaterial({
    map: getFoliageTexture(baseCol.clone().offsetHSL(0.025, 0.05, 0.08).getStyle()),
    bumpMap: foliageBump,
    bumpScale: 0.22,
    roughness: 0.74,
  });

  const lobes = [
    { x: 0, y: trunkH + 1.1 * scale, z: 0, r: 2.55 * scale, mat: matA },
    { x: 1.55 * scale, y: trunkH + 0.35 * scale, z: 0.7 * scale, r: 1.75 * scale, mat: matB },
    { x: -1.45 * scale, y: trunkH + 0.45 * scale, z: -0.65 * scale, r: 1.8 * scale, mat: matB },
    { x: 0.25 * scale, y: trunkH + 2.5 * scale, z: -0.35 * scale, r: 1.65 * scale, mat: matB },
  ];
  for (const l of lobes) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(l.r, 1), l.mat);
    m.position.set(l.x, l.y, l.z);
    m.castShadow = true;
    m.receiveShadow = true;
    tree.add(m);
  }

  group.add(tree);
}

function addParkBench(
  group: THREE.Group,
  x: number,
  z: number,
  yaw: number,
  woodMat: THREE.Material,
  ironMat: THREE.Material
): void {
  const bench = new THREE.Group();
  bench.position.set(x, 0, z);
  bench.rotation.y = yaw;

  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.14, 0.75), woodMat);
  seat.position.set(0, 0.62, 0);
  seat.castShadow = true;

  const back = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.56, 0.12), woodMat);
  back.position.set(0, 1.02, -0.34);
  back.rotation.x = -0.18;
  back.castShadow = true;

  for (const sx of [-1.18, 1.18]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.72), ironMat);
    leg.position.set(sx, 0.31, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.65), ironMat);
    arm.position.set(sx, 0.78, -0.02);
    bench.add(leg, arm);
  }
  bench.add(seat, back);
  group.add(bench);
}

function addLampPost(
  group: THREE.Group,
  x: number,
  z: number,
  ironMat: THREE.Material,
  glowMat: THREE.Material
): void {
  const post = new THREE.Group();
  post.position.set(x, 0, z);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 0.55, 8), ironMat);
  base.position.y = 0.275;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 4.4, 8), ironMat);
  pole.position.y = 2.6;
  pole.castShadow = true;
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), glowMat);
  lantern.position.y = 4.95;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.35, 8), ironMat);
  cap.position.y = 5.36;

  post.add(base, pole, lantern, cap);
  group.add(post);
}

export function buildMainLobbyWorld(): MainLobbyHandle {
  const root = new THREE.Group();

  const grassTex = createLushParkGrassTexture();
  const cobbleTex = createCobblePathTexture();
  const stoneTex = getBuildingTexture('stone', '#cbd5e1');
  const marbleTex = getBuildingTexture('stone', '#f1f5f9');
  const barkTex = getBuildingTexture('bark', '#5c3c24');
  const timberTex = getBuildingTexture('timber', '#8b5a2b');

  const grassBump = getTerrainBumpTexture('farm').clone();
  grassBump.needsUpdate = true;
  grassBump.repeat.set(16, 16);
  const cobbleBump = getPlazaBumpTexture().clone();
  cobbleBump.needsUpdate = true;
  cobbleBump.repeat.set(3, 12);

  const grassMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    bumpMap: grassBump,
    bumpScale: 0.16,
    roughness: 0.88,
    metalness: 0.02,
  });
  const cobbleMat = new THREE.MeshStandardMaterial({
    map: cobbleTex,
    bumpMap: cobbleBump,
    bumpScale: 0.18,
    roughness: 0.74,
    metalness: 0.06,
  });
  const marbleMat = new THREE.MeshStandardMaterial({
    map: marbleTex,
    bumpMap: getMasonryBumpTexture(),
    bumpScale: 0.14,
    roughness: 0.30,
    metalness: 0.14,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    bumpMap: getMasonryBumpTexture(),
    bumpScale: 0.26,
    roughness: 0.70,
    metalness: 0.08,
  });
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkTex,
    bumpMap: getBuildingBumpTexture('bark'),
    bumpScale: 0.3,
    roughness: 0.9,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: timberTex,
    bumpMap: getBuildingBumpTexture('timber'),
    bumpScale: 0.2,
    roughness: 0.76,
  });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.38, metalness: 0.78 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#fbbf24',
    emissive: '#d97706',
    emissiveIntensity: 0.28,
    metalness: 0.85,
    roughness: 0.2,
  });
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: '#fef3c7',
    emissive: '#f59e0b',
    emissiveIntensity: 1.15,
    roughness: 0.15,
  });

  // 1. Expansive Landscaped Green Meadow & Scenic Outer Hills
  const ground = new THREE.Mesh(new THREE.CircleGeometry(MAIN_LOBBY_RADIUS + 2, 64), grassMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  const outerMeadow = new THREE.Mesh(
    new THREE.RingGeometry(MAIN_LOBBY_RADIUS + 1.5, MAIN_LOBBY_RADIUS + 85, 64),
    new THREE.MeshStandardMaterial({ color: '#2c8438', roughness: 0.95 })
  );
  outerMeadow.rotation.x = -Math.PI / 2;
  outerMeadow.position.y = -0.15;
  root.add(outerMeadow);

  // Rolling distant green hills framing the social park
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const dist = MAIN_LOBBY_RADIUS + 34 + (i % 3) * 10;
    const hill = new THREE.Mesh(
      new THREE.SphereGeometry(18 + (i % 4) * 5, 16, 12),
      new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? '#2f8f3d' : '#359c45', roughness: 0.92 })
    );
    hill.scale.set(1.6, 0.55, 1.3);
    hill.position.set(Math.cos(a) * dist, -3, Math.sin(a) * dist);
    root.add(hill);
  }

  // 2. Central Circular Stone Plaza + 4 Grand Pathways
  const centerPlaza = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 12.6, 0.12, 48), cobbleMat);
  centerPlaza.position.y = 0.02;
  centerPlaza.receiveShadow = true;
  root.add(centerPlaza);

  const pathNS = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.1, MAIN_LOBBY_RADIUS * 1.55), cobbleMat);
  pathNS.position.set(0, 0.02, -4);
  pathNS.receiveShadow = true;
  const pathEW = new THREE.Mesh(new THREE.BoxGeometry(MAIN_LOBBY_RADIUS * 1.45, 0.1, 5.4), cobbleMat);
  pathEW.position.set(0, 0.02, -6);
  pathEW.receiveShadow = true;
  root.add(pathNS, pathEW);

  // Circular promenade walk ring
  const ringWalk = new THREE.Mesh(new THREE.RingGeometry(28, 32.5, 56), cobbleMat);
  ringWalk.rotation.x = -Math.PI / 2;
  ringWalk.position.y = 0.04;
  ringWalk.receiveShadow = true;
  root.add(ringWalk);

  // 3. Central Sculpted Water Fountain & Pond
  const fountainGroup = new THREE.Group();
  fountainGroup.position.set(MAIN_LOBBY_FOUNTAIN_POS.x, 0, MAIN_LOBBY_FOUNTAIN_POS.z);

  const outerRim = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.55, 12, 36), marbleMat);
  outerRim.rotation.x = Math.PI / 2;
  outerRim.position.y = 0.45;
  outerRim.castShadow = true;
  outerRim.receiveShadow = true;

  const pondFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(5.5, 5.5, 0.25, 36),
    new THREE.MeshStandardMaterial({ color: '#0369a1', roughness: 0.4 })
  );
  pondFloor.position.y = 0.12;

  const waterTex = getWaterCausticsTexture().clone();
  waterTex.needsUpdate = true;
  waterTex.repeat.set(2, 2);
  const fountainWater = new THREE.Mesh(
    new THREE.CylinderGeometry(5.4, 5.4, 0.16, 36),
    new THREE.MeshPhysicalMaterial({
      map: waterTex,
      color: '#7dd3fc',
      roughness: 0.08,
      metalness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.86,
      emissive: '#0284c7',
      emissiveIntensity: 0.26,
    })
  );
  fountainWater.position.y = 0.52;

  const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.9, 1.8, 16), marbleMat);
  tier1.position.y = 1.1;
  tier1.castShadow = true;
  const bowl1 = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 1.3, 0.55, 24), marbleMat);
  bowl1.position.y = 2.15;
  const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.9, 1.9, 14), marbleMat);
  tier2.position.y = 3.2;
  const bowl2 = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 0.65, 0.42, 20), marbleMat);
  bowl2.position.y = 4.2;
  const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), goldMat);
  finial.position.y = 5.1;

  fountainGroup.add(outerRim, pondFloor, fountainWater, tier1, bowl1, tier2, bowl2, finial);

  // Sparkling animated water droplets spraying from the fountain apex
  const fpCount = 90;
  const fpPos = new Float32Array(fpCount * 3);
  for (let i = 0; i < fpCount; i++) {
    const a = (i / fpCount) * Math.PI * 2;
    const t = (i % 15) / 15;
    fpPos[i * 3] = Math.cos(a) * (0.4 + t * 3.8);
    fpPos[i * 3 + 1] = 0.8 + Math.sin(t * Math.PI) * 4.6;
    fpPos[i * 3 + 2] = Math.sin(a) * (0.4 + t * 3.8);
  }
  const fpGeo = new THREE.BufferGeometry();
  fpGeo.setAttribute('position', new THREE.BufferAttribute(fpPos, 3));
  const fountainParticles = new THREE.Points(
    fpGeo,
    new THREE.PointsMaterial({ color: '#e0f2fe', size: 0.26, transparent: true, opacity: 0.85, depthWrite: false })
  );
  fountainGroup.add(fountainParticles);
  root.add(fountainGroup);

  // 4. Grand Entrance Portal to the Egg-Stealing Game ("PLAY — ENTER EGG WORLD")
  const portalGroup = new THREE.Group();
  portalGroup.position.set(MAIN_LOBBY_PORTAL_POS.x, 0, MAIN_LOBBY_PORTAL_POS.z);

  const portalStairs = new THREE.Mesh(new THREE.BoxGeometry(16, 0.5, 6), marbleMat);
  portalStairs.position.set(0, 0.25, 1.5);
  portalStairs.receiveShadow = true;
  portalGroup.add(portalStairs);

  for (const sx of [-5.8, 5.8]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 12.2, 2.6), stoneMat);
    pillar.position.set(sx, 6.1, 0);
    pillar.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.9, 3.2), goldMat);
    cap.position.set(sx, 12.4, 0);
    portalGroup.add(pillar, cap);
  }

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(15.2, 2.2, 3.0), stoneMat);
  lintel.position.set(0, 13.4, 0);
  lintel.castShadow = true;
  portalGroup.add(lintel);

  const portalRingOuter = new THREE.Mesh(
    new THREE.TorusGeometry(4.8, 0.42, 14, 40),
    new THREE.MeshStandardMaterial({
      color: '#10b981',
      emissive: '#10b981',
      emissiveIntensity: 1.0,
      metalness: 0.65,
      roughness: 0.2,
    })
  );
  portalRingOuter.position.set(0, 6.2, 0);

  const portalRingInner = new THREE.Mesh(
    new THREE.TorusGeometry(3.7, 0.22, 10, 32),
    new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      emissive: '#f59e0b',
      emissiveIntensity: 1.15,
      metalness: 0.75,
      roughness: 0.15,
    })
  );
  portalRingInner.position.set(0, 6.2, 0.1);

  const portalCore = new THREE.Mesh(
    new THREE.CircleGeometry(3.6, 36),
    new THREE.MeshStandardMaterial({
      color: '#34d399',
      emissive: '#059669',
      emissiveIntensity: 0.85,
      transparent: true,
      opacity: 0.74,
      side: THREE.DoubleSide,
    })
  );
  portalCore.position.set(0, 6.2, 0);

  const portalSign = new THREE.Mesh(
    new THREE.PlaneGeometry(13.6, 3.6),
    new THREE.MeshBasicMaterial({
      map: createHubSignTexture('PLAY — ENTER EGG WORLD', 'AUTO-MATCHMAKE INTO 50-LEVEL ARENA', '#34d399'),
      transparent: true,
      side: THREE.DoubleSide,
    })
  );
  portalSign.position.set(0, 15.6, 1.55);

  portalGroup.add(portalRingOuter, portalRingInner, portalCore, portalSign);
  root.add(portalGroup);

  // 5. Giant Central Global Leaderboard Monument
  const lbGroup = new THREE.Group();
  lbGroup.position.set(MAIN_LOBBY_LEADERBOARD_POS.x, 0, MAIN_LOBBY_LEADERBOARD_POS.z);

  const lbPedestal = new THREE.Mesh(new THREE.BoxGeometry(11.4, 1.2, 3.2), marbleMat);
  lbPedestal.position.y = 0.6;
  lbPedestal.castShadow = true;

  const lbFrame = new THREE.Mesh(
    new THREE.BoxGeometry(10.6, 9.2, 1.1),
    new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.35, metalness: 0.65 })
  );
  lbFrame.position.y = 5.6;
  lbFrame.castShadow = true;

  const leaderboardCanvas = document.createElement('canvas');
  leaderboardCanvas.width = 1024;
  leaderboardCanvas.height = 900;
  drawGlobalLeaderboardCanvas(leaderboardCanvas, null, 1, 25);
  const leaderboardTexture = new THREE.CanvasTexture(leaderboardCanvas);
  leaderboardTexture.colorSpace = THREE.SRGBColorSpace;

  const lbScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(9.8, 8.4),
    new THREE.MeshBasicMaterial({ map: leaderboardTexture })
  );
  lbScreen.position.set(0, 5.6, 0.58);

  const lbCrown = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 0), goldMat);
  lbCrown.position.set(0, 10.9, 0);
  lbGroup.add(lbPedestal, lbFrame, lbScreen, lbCrown);
  root.add(lbGroup);

  // 6. Public Server Selection Pavilion (West)
  const pubGroup = new THREE.Group();
  pubGroup.position.set(MAIN_LOBBY_PUBLIC_BOARD_POS.x, 0, MAIN_LOBBY_PUBLIC_BOARD_POS.z);
  pubGroup.rotation.y = Math.PI * 0.25;

  const pubBase = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.2, 0.5, 8), marbleMat);
  pubBase.position.y = 0.25;
  pubBase.receiveShadow = true;
  pubGroup.add(pubBase);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 6.2, 10), woodMat);
    col.position.set(Math.cos(a) * 4.2, 3.35, Math.sin(a) * 4.2);
    col.castShadow = true;
    pubGroup.add(col);
  }
  const pubRoof = new THREE.Mesh(
    new THREE.ConeGeometry(6.4, 2.8, 8),
    new THREE.MeshStandardMaterial({
      map: getBuildingTexture('roof', '#0284c7'),
      bumpMap: getBuildingBumpTexture('roof'),
      bumpScale: 0.22,
      roughness: 0.42,
    })
  );
  pubRoof.position.y = 7.7;
  pubRoof.castShadow = true;
  const pubSign = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 2.2),
    new THREE.MeshBasicMaterial({
      map: createHubSignTexture('PUBLIC SERVERS', '25+ LIVE ARENAS · AUTO-SCALING', '#38bdf8'),
      transparent: true,
      side: THREE.DoubleSide,
    })
  );
  pubSign.position.set(0, 4.3, 4.1);
  pubGroup.add(pubRoof, pubSign);
  root.add(pubGroup);

  // 7. Private Lobby Creation Pavilion (East)
  const privGroup = new THREE.Group();
  privGroup.position.set(MAIN_LOBBY_PRIVATE_GAZEBO_POS.x, 0, MAIN_LOBBY_PRIVATE_GAZEBO_POS.z);
  privGroup.rotation.y = -Math.PI * 0.25;

  const privBase = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.2, 0.5, 8), marbleMat);
  privBase.position.y = 0.25;
  privBase.receiveShadow = true;
  privGroup.add(privBase);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 6.2, 10), marbleMat);
    col.position.set(Math.cos(a) * 4.2, 3.35, Math.sin(a) * 4.2);
    col.castShadow = true;
    privGroup.add(col);
  }
  const privRoof = new THREE.Mesh(
    new THREE.ConeGeometry(6.4, 2.8, 8),
    new THREE.MeshStandardMaterial({
      map: getBuildingTexture('roof', '#7c3aed'),
      bumpMap: getBuildingBumpTexture('roof'),
      bumpScale: 0.22,
      roughness: 0.38,
    })
  );
  privRoof.position.y = 7.7;
  privRoof.castShadow = true;
  const privSign = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 2.2),
    new THREE.MeshBasicMaterial({
      map: createHubSignTexture('PRIVATE LOBBIES', 'INVITE LINK · 3–5 PLAYERS · HOST CONTROLS', '#c084fc'),
      transparent: true,
      side: THREE.DoubleSide,
    })
  );
  privSign.position.set(0, 4.3, 4.1);
  privGroup.add(privRoof, privSign);
  root.add(privGroup);

  // 8. Developer Credit Monument ("DEVELOPED BY ANIKET MUKHERJEE")
  const devGroup = new THREE.Group();
  devGroup.position.set(MAIN_LOBBY_CREDIT_MONUMENT_POS.x, 0, MAIN_LOBBY_CREDIT_MONUMENT_POS.z);

  const devBase = new THREE.Mesh(new THREE.BoxGeometry(8.8, 1.1, 2.6), marbleMat);
  devBase.position.y = 0.55;
  devBase.castShadow = true;
  const devTablet = new THREE.Mesh(new THREE.BoxGeometry(7.8, 3.1, 0.9), stoneMat);
  devTablet.position.y = 2.6;
  devTablet.castShadow = true;
  const devSign = new THREE.Mesh(
    new THREE.PlaneGeometry(7.4, 2.4),
    new THREE.MeshBasicMaterial({
      map: createHubSignTexture('DEVELOPED BY ANIKET MUKHERJEE', 'EGG DASH: PET TYCOON · MAIN LOBBY', '#fbbf24'),
      transparent: true,
      side: THREE.DoubleSide,
    })
  );
  devSign.position.set(0, 2.6, -0.5);
  devSign.rotation.y = Math.PI;
  const devSignFront = devSign.clone();
  devSignFront.position.set(0, 2.6, 0.5);
  devSignFront.rotation.y = 0;
  devGroup.add(devBase, devTablet, devSign, devSignFront);
  root.add(devGroup);

  // 9. Park Perimeter Balustrade Wall, Trees, Benches, Lanterns, Rocks, Bushes & Instanced Flowers
  const fenceCount = 42;
  for (let i = 0; i < fenceCount; i++) {
    const a = (i / fenceCount) * Math.PI * 2;
    const fx = Math.cos(a) * (MAIN_LOBBY_RADIUS - 0.5);
    const fz = Math.sin(a) * (MAIN_LOBBY_RADIUS - 0.5);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.0, 0.95), marbleMat);
    post.position.set(fx, 1.0, fz);
    post.lookAt(0, 1.0, 0);
    root.add(post);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.55, 0.42), stoneMat);
    const midA = a + Math.PI / fenceCount;
    rail.position.set(Math.cos(midA) * (MAIN_LOBBY_RADIUS - 0.5), 1.15, Math.sin(midA) * (MAIN_LOBBY_RADIUS - 0.5));
    rail.lookAt(0, 1.15, 0);
    root.add(rail);
  }

  // 22 Large Decorative Park Trees
  const leafPalette = ['#15803d', '#16a34a', '#22c55e', '#059669', '#4d7c0f'];
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + 0.14;
    const rad = i % 3 === 0 ? 39 : 45.5;
    const tx = Math.cos(a) * rad;
    const tz = Math.sin(a) * rad;
    // Keep clear sightline to North Portal
    if (tz < -28 && Math.abs(tx) < 13) continue;
    addParkTree(root, tx, tz, 0.95 + (i % 4) * 0.18, leafPalette[i % leafPalette.length], barkMat);
  }

  // Park Benches around Central Fountain & Walkways
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const bx = Math.cos(a) * 10.4;
    const bz = Math.sin(a) * 10.4;
    addParkBench(root, bx, bz, Math.atan2(-bx, -bz), woodMat, ironMat);
  }

  // Warm Park Lantern Lamp Posts
  const lampCoords: [number, number][] = [
    [-4.8, -24],
    [4.8, -24],
    [-4.8, -11],
    [4.8, -11],
    [-4.8, 12],
    [4.8, 12],
    [-16, -9.8],
    [16, -9.8],
    [-16, -2.2],
    [16, -2.2],
  ];
  for (const [lx, lz] of lampCoords) {
    addLampPost(root, lx, lz, ironMat, lanternGlowMat);
  }

  // Decorative Textured Rocks & Botanical Bushes
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
  const bushGeo = new THREE.DodecahedronGeometry(1.15, 1);
  const bushMat = new THREE.MeshStandardMaterial({
    map: getFoliageTexture('#15803d'),
    bumpMap: getFoliageBumpTexture(),
    bumpScale: 0.22,
    roughness: 0.80,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    map: getBuildingTexture('stone', '#78716c'),
    bumpMap: getMasonryBumpTexture(),
    bumpScale: 0.30,
    roughness: 0.86,
  });
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + 0.25;
    const rad = 18 + (i % 3) * 11;
    const rx = Math.cos(a) * rad;
    const rz = Math.sin(a) * rad;
    if (Math.abs(rx) < 5.2 || Math.abs(rz + 6) < 4.5) continue;
    if (Math.hypot(rx - MAIN_LOBBY_PUBLIC_BOARD_POS.x, rz - MAIN_LOBBY_PUBLIC_BOARD_POS.z) < 8) continue;
    if (Math.hypot(rx - MAIN_LOBBY_PRIVATE_GAZEBO_POS.x, rz - MAIN_LOBBY_PRIVATE_GAZEBO_POS.z) < 8) continue;
    if (i % 2 === 0) {
      const bush = new THREE.Mesh(bushGeo, bushMat);
      bush.scale.set(1.1, 0.85, 1.1);
      bush.position.set(rx, 0.72, rz);
      bush.castShadow = true;
      root.add(bush);
    } else {
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.scale.set(1.3, 0.72, 1.0);
      rock.position.set(rx, 0.45, rz);
      rock.rotation.y = i;
      rock.castShadow = true;
      root.add(rock);
    }
  }

  // Instanced Colorful Flowers across the park lawns (single draw call!)
  const flowerCount = 260;
  const flowerGeo = new THREE.SphereGeometry(0.24, 7, 6);
  const flowerMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55 });
  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
  const flowerColors = ['#facc15', '#fb7185', '#c084fc', '#38bdf8', '#fb923c', '#f472b6'];
  const dummy = new THREE.Object3D();
  const cObj = new THREE.Color();
  let placed = 0;
  for (let i = 0; i < flowerCount * 2 && placed < flowerCount; i++) {
    const a = (i * 2.39996) % (Math.PI * 2);
    const rad = 13.5 + ((i * 19) % 34);
    const fx = Math.cos(a) * rad;
    const fz = Math.sin(a) * rad;
    if (Math.abs(fx) < 4.5 || Math.abs(fz + 6) < 4.2) continue;
    if (Math.abs(rad - 30.2) < 2.8) continue;
    dummy.position.set(fx, 0.24, fz);
    dummy.scale.setScalar(0.8 + (placed % 4) * 0.22);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(placed, dummy.matrix);
    cObj.set(flowerColors[placed % flowerColors.length]);
    flowerMesh.setColorAt(placed, cObj);
    placed++;
  }
  flowerMesh.count = placed;
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  root.add(flowerMesh);

  const updateLeaderboardBoard = (
    data: GlobalLeaderboardData | null,
    onlineCount: number,
    publicServers: number
  ) => {
    drawGlobalLeaderboardCanvas(leaderboardCanvas, data, onlineCount, publicServers);
    leaderboardTexture.needsUpdate = true;
  };

  const update = (time: number, dt: number) => {
    portalRingOuter.rotation.z += dt * 0.7;
    portalRingInner.rotation.z -= dt * 1.15;
    const pulse = 0.88 + Math.sin(time * 2.8) * 0.14;
    (portalCore.material as THREE.MeshStandardMaterial).emissiveIntensity = pulse;
    fountainWater.position.y = 0.52 + Math.sin(time * 2.4) * 0.035;
    waterTex.offset.x = (time * 0.06) % 1;
    waterTex.offset.y = (time * 0.04) % 1;

    // Animate fountain spray arcs
    const pos = fountainParticles.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < fpCount; i++) {
      const a = (i / fpCount) * Math.PI * 2 + time * 0.35;
      const t = ((i % 15) / 15 + time * 0.58) % 1;
      pos.setXYZ(i, Math.cos(a) * (0.35 + t * 4.1), 0.7 + Math.sin(t * Math.PI) * 4.7, Math.sin(a) * (0.35 + t * 4.1));
    }
    pos.needsUpdate = true;
  };

  const dispose = () => {
    grassTex.dispose();
    cobbleTex.dispose();
    leaderboardTexture.dispose();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        obj.geometry?.dispose();
        const m = obj.material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else if (m) m.dispose();
      }
    });
  };

  return {
    root,
    portalRingOuter,
    portalRingInner,
    portalCore,
    fountainWater,
    fountainParticles,
    leaderboardCanvas,
    leaderboardTexture,
    updateLeaderboardBoard,
    update,
    dispose,
  };
}
