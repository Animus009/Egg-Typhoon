import * as THREE from 'three';
import type { BiomeId, BossDef, EggDef } from '../shared/types.ts';

const eggTexCache = new Map<string, THREE.CanvasTexture>();
const studdedFloorCache = new Map<string, THREE.CanvasTexture>();
const floorBumpCache = new Map<string, THREE.CanvasTexture>();
const wallTexCache = new Map<string, THREE.CanvasTexture>();
const bossTexCache = new Map<string, THREE.CanvasTexture>();
const organicBumpCache = new Map<string, THREE.CanvasTexture>();
const treadmillTexCache = new Map<string, THREE.CanvasTexture>();
const buildingTexCache = new Map<string, THREE.CanvasTexture>();
const buildingBumpCache = new Map<string, THREE.CanvasTexture>();
const foliageTexCache = new Map<string, THREE.CanvasTexture>();
const minionArmorCache = new Map<string, THREE.CanvasTexture>();
const minionMaskCache = new Map<string, THREE.CanvasTexture>();
const minionSigilCache = new Map<string, THREE.CanvasTexture>();
const animusArmorCache = new Map<string, THREE.CanvasTexture>();

let shadowTex: THREE.CanvasTexture | null = null;
let plazaTileTex: THREE.CanvasTexture | null = null;
let plazaBumpTex: THREE.CanvasTexture | null = null;
let masonryBumpTex: THREE.CanvasTexture | null = null;
let foliageBumpTex: THREE.CanvasTexture | null = null;
let waterCausticsTex: THREE.CanvasTexture | null = null;
let sanctumFloorTex: THREE.CanvasTexture | null = null;
let sanctumWallTex: THREE.CanvasTexture | null = null;
let minionBumpTex: THREE.CanvasTexture | null = null;
let zzzTex: THREE.CanvasTexture | null = null;
let maxAniso = 4;

export function setTextureMaxAnisotropy(aniso: number): void {
  maxAniso = Math.max(1, Math.min(16, aniso));
}

export function getTextureMaxAnisotropy(): number {
  return maxAniso;
}

function finalizeColorTex(
  canvas: HTMLCanvasElement,
  repeat = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = maxAniso;
  return tex;
}

function finalizeDataTex(
  canvas: HTMLCanvasElement,
  repeat = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  // Linear data map (bump/roughness): deliberately leave NoColorSpace
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = maxAniso;
  return tex;
}

// Deterministic fast hash for rich organic noise without per-load flicker
function hash2(x: number, y: number, seed = 1): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function getContactShadowTexture(): THREE.CanvasTexture {
  if (shadowTex) return shadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(6, 10, 18, 0.65)');
  grad.addColorStop(0.55, 'rgba(6, 10, 18, 0.30)');
  grad.addColorStop(1, 'rgba(6, 10, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  shadowTex = new THREE.CanvasTexture(canvas);
  return shadowTex;
}

// ─────────────────────────────────────────────────────────────────────────────
// PROCEDURAL PBR BUMP MAPS (LINEAR SPACE) FOR REALISTIC SURFACE DEPTH
// ─────────────────────────────────────────────────────────────────────────────

export function getTerrainBumpTexture(biome: BiomeId = 'farm'): THREE.CanvasTexture {
  const cached = floorBumpCache.get(biome);
  if (cached) return cached;

  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);

  // Subtle organic ground undulation
  for (let i = 0; i < 160; i++) {
    const x = hash2(i, 1, 3) * S;
    const y = hash2(i, 2, 7) * S;
    const r = 18 + hash2(i, 3, 11) * 42;
    const v = i % 2 === 0 ? 158 : 96;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, `rgba(${v},${v},${v},0.28)`);
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  if (biome === 'farm' || biome === 'jungle') {
    // Crisp layered grass tuft strokes + pebbles
    for (let i = 0; i < 650; i++) {
      const x = hash2(i, 5, 1) * S;
      const y = hash2(i, 9, 2) * S;
      const len = 7 + hash2(i, 11, 3) * 10;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(215,215,215,0.45)' : 'rgba(55,55,55,0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (hash2(i, 13, 4) - 0.5) * 6, y - len);
      ctx.stroke();
    }
  } else if (biome === 'desert') {
    for (let y = 16; y < S; y += 28) {
      ctx.strokeStyle = 'rgba(225,225,225,0.42)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(S * 0.33, y - 14, S * 0.66, y + 14, S, y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(55,55,55,0.34)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, y + 6);
      ctx.bezierCurveTo(S * 0.33, y - 8, S * 0.66, y + 20, S, y + 6);
      ctx.stroke();
    }
  } else if (biome === 'volcano') {
    // Deep volcanic basalt fractures
    for (let c = 0; c < 14; c++) {
      let cx = hash2(c, 1, 9) * S;
      let cy = hash2(c, 2, 9) * S;
      ctx.strokeStyle = 'rgba(18,18,18,0.85)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 5; s++) {
        cx += (hash2(c, s, 19) - 0.5) * 110;
        cy += (hash2(c, s, 23) - 0.5) * 110;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
  } else if (biome === 'tundra' || biome === 'crystal') {
    for (let i = 0; i < 36; i++) {
      const x = hash2(i, 1, 5) * S;
      const y = hash2(i, 2, 5) * S;
      const r = 24 + hash2(i, 3, 5) * 44;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(220,220,220,0.32)' : 'rgba(70,70,70,0.28)';
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 0.8, y + r * 0.3);
      ctx.lineTo(x - r * 0.6, y + r * 0.7);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Subtle recessed architectural tile seams (2x2) + fine tactile studs
  const tile = S / 2;
  ctx.strokeStyle = 'rgba(30,30,30,0.52)';
  ctx.lineWidth = 4;
  for (let g = 0; g < 2; g++) {
    ctx.strokeRect(g * tile + 2, 2, tile - 4, tile - 4);
    ctx.strokeRect(g * tile + 2, tile + 2, tile - 4, tile - 4);
  }
  const step = tile / 4;
  for (let sy = 0; sy < 8; sy++) {
    for (let sx = 0; sx < 8; sx++) {
      const cx = sx * step + step / 2;
      const cy = sy * step + step / 2;
      const rg = ctx.createRadialGradient(cx, cy, 2, cx, cy, 11);
      rg.addColorStop(0, 'rgba(218,218,218,0.42)');
      rg.addColorStop(0.7, 'rgba(182,182,182,0.25)');
      rg.addColorStop(1, 'rgba(110,110,110,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(cx, cy, 11, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = finalizeDataTex(canvas, true);
  floorBumpCache.set(biome, tex);
  return tex;
}

export function getMasonryBumpTexture(): THREE.CanvasTexture {
  if (masonryBumpTex) return masonryBumpTex;
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#242424'; // Deep mortar baseline
  ctx.fillRect(0, 0, S, S);

  const rows = 4;
  const rowH = S / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 64;
    const cols = 4;
    const colW = S / cols;
    for (let c = -1; c <= cols; c++) {
      const ox = c * colW + offset;
      const oy = r * rowH;
      const hVal = 155 + Math.floor(hash2(c + 10, r + 5, 4) * 65);
      const grad = ctx.createLinearGradient(ox, oy, ox, oy + rowH);
      grad.addColorStop(0, `rgb(${Math.min(255, hVal + 25)},${Math.min(255, hVal + 25)},${Math.min(255, hVal + 25)})`);
      grad.addColorStop(0.5, `rgb(${hVal},${hVal},${hVal})`);
      grad.addColorStop(1, `rgb(${Math.max(40, hVal - 30)},${Math.max(40, hVal - 30)},${Math.max(40, hVal - 30)})`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(ox + 5, oy + 5, colW - 10, rowH - 10, 6);
      ctx.fill();

      // Pitted stone micro-relief
      for (let p = 0; p < 22; p++) {
        const px = ox + 10 + hash2(p, c * 11 + r, 7) * (colW - 20);
        const py = oy + 10 + hash2(p, r * 17 + c, 13) * (rowH - 20);
        ctx.fillStyle = p % 2 === 0 ? 'rgba(255,255,255,0.2)' : 'rgba(20,20,20,0.28)';
        ctx.fillRect(px, py, 3 + (p % 5), 2 + (p % 4));
      }
    }
  }

  masonryBumpTex = finalizeDataTex(canvas, true);
  return masonryBumpTex;
}

export function getBuildingBumpTexture(
  kind: 'brick' | 'timber' | 'roof' | 'stone' | 'bark'
): THREE.CanvasTexture {
  const cached = buildingBumpCache.get(kind);
  if (cached) return cached;

  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  if (kind === 'stone') {
    const tex = getMasonryBumpTexture();
    buildingBumpCache.set(kind, tex);
    return tex;
  }

  ctx.fillStyle = '#383838';
  ctx.fillRect(0, 0, S, S);

  if (kind === 'brick') {
    const rows = 8;
    const cols = 4;
    const rh = S / rows;
    const cw = S / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const v = 165 + Math.floor(hash2(c + 4, r + 2, 11) * 55);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.beginPath();
        ctx.roundRect(c * cw + off + 4, r * rh + 4, cw - 8, rh - 8, 4);
        ctx.fill();
      }
    }
  } else if (kind === 'timber') {
    const planks = 6;
    const pw = S / planks;
    for (let i = 0; i < planks; i++) {
      const v = 158 + (i % 3) * 18;
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(i * pw + 3, 0, pw - 6, S);
      for (let g = 0; g < 16; g++) {
        const gx = i * pw + 6 + (g / 16) * (pw - 12);
        ctx.strokeStyle = g % 2 === 0 ? 'rgba(65,65,65,0.42)' : 'rgba(235,235,235,0.22)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.bezierCurveTo(gx + 5, S * 0.33, gx - 5, S * 0.66, gx + 2, S);
        ctx.stroke();
      }
    }
  } else if (kind === 'roof') {
    for (let r = 0; r < 8; r++) {
      const y = r * 64;
      for (let c = -1; c <= 8; c++) {
        const x = c * 64 + (r % 2) * 32;
        const grad = ctx.createLinearGradient(x, y, x, y + 64);
        grad.addColorStop(0, '#707070');
        grad.addColorStop(0.82, '#e2e2e2');
        grad.addColorStop(1, '#2a2a2a');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(x + 2, y + 2, 60, 60, [0, 0, 18, 18]);
        ctx.fill();
      }
    }
  } else {
    // Deep organic gnarled tree bark furrows
    ctx.fillStyle = '#909090';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 84; i++) {
      const x = hash2(i, 1, 29) * S;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(24,24,24,0.72)' : 'rgba(235,235,235,0.36)';
      ctx.lineWidth = 4 + (i % 7);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + 14, S * 0.3, x - 14, S * 0.7, x + 4, S);
      ctx.stroke();
    }
  }

  const tex = finalizeDataTex(canvas, true);
  buildingBumpCache.set(kind, tex);
  return tex;
}

export function getOrganicBumpTexture(pattern: BossDef['pattern']): THREE.CanvasTexture {
  const cached = organicBumpCache.get(pattern);
  if (cached) return cached;

  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);

  if (pattern === 'scales' || pattern === 'feathers') {
    const stepY = pattern === 'scales' ? 28 : 34;
    const stepX = pattern === 'scales' ? 40 : 52;
    for (let y = 16; y < S + stepY; y += stepY) {
      const row = Math.floor(y / stepY);
      for (let x = (row % 2) * (stepX / 2); x < S + stepX; x += stepX) {
        const g = ctx.createRadialGradient(x, y - 4, 2, x, y, stepX * 0.52);
        g.addColorStop(0, '#ededed');
        g.addColorStop(0.75, '#9a9a9a');
        g.addColorStop(1, '#282828');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, stepX * 0.48, 0, Math.PI);
        ctx.fill();
      }
    }
  } else if (pattern === 'fur') {
    for (let i = 0; i < 650; i++) {
      const x = hash2(i, 1, 31) * S;
      const y = hash2(i, 2, 31) * S;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(232,232,232,0.52)' : 'rgba(35,35,35,0.48)';
      ctx.lineWidth = 3 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 7, y + 18, x + 2, y + 34);
      ctx.stroke();
    }
  } else if (pattern === 'stone' || pattern === 'magma') {
    for (let i = 0; i < 42; i++) {
      const x = hash2(i, 1, 41) * S;
      const y = hash2(i, 2, 41) * S;
      const w = 54 + hash2(i, 3, 41) * 86;
      const h = 48 + hash2(i, 4, 41) * 72;
      ctx.fillStyle = `rgb(${135 + (i % 5) * 18},${135 + (i % 5) * 18},${135 + (i % 5) * 18})`;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = pattern === 'magma' ? 8 : 5;
      ctx.strokeRect(x, y, w, h);
    }
  } else if (pattern === 'crystal') {
    for (let i = 0; i < 54; i++) {
      const x = hash2(i, 1, 53) * S;
      const y = hash2(i, 2, 53) * S;
      const s = 26 + hash2(i, 3, 53) * 48;
      ctx.fillStyle = i % 2 === 0 ? '#dcdcdc' : '#4a4a4a';
      ctx.beginPath();
      ctx.moveTo(x, y - s);
      ctx.lineTo(x + s * 0.72, y);
      ctx.lineTo(x, y + s);
      ctx.lineTo(x - s * 0.72, y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  } else {
    // Royal hammered plate / cosmic ridges
    ctx.strokeStyle = '#252525';
    ctx.lineWidth = 10;
    ctx.strokeRect(20, 20, S - 40, S - 40);
    ctx.strokeStyle = '#ececec';
    ctx.lineWidth = 6;
    ctx.strokeRect(36, 36, S - 72, S - 72);
    for (let r = 0; r < 16; r++) {
      const x = 44 + (r % 8) * 60;
      const y = r < 8 ? 50 : S - 50;
      ctx.fillStyle = '#f5f5f5';
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = finalizeDataTex(canvas, true);
  organicBumpCache.set(pattern, tex);
  return tex;
}

export function getPlazaBumpTexture(): THREE.CanvasTexture {
  if (plazaBumpTex) return plazaBumpTex;
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#242424';
  ctx.fillRect(0, 0, S, S);

  for (let y = 0; y < S; y += 64) {
    for (let x = 0; x < S; x += 64) {
      const v = 175 + Math.floor(hash2(x, y, 17) * 42);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.beginPath();
      ctx.roundRect(x + 4, y + 4, 56, 56, 5);
      ctx.fill();
    }
  }
  plazaBumpTex = finalizeDataTex(canvas, true);
  plazaBumpTex.repeat.set(12, 12);
  return plazaBumpTex;
}

export function getFoliageBumpTexture(): THREE.CanvasTexture {
  if (foliageBumpTex) return foliageBumpTex;
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#606060';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) {
    const x = hash2(i, 1, 61) * S;
    const y = hash2(i, 2, 61) * S;
    const r = 6 + hash2(i, 3, 61) * 14;
    const v = 135 + (i % 5) * 24;
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.65, hash2(i, 4, 61) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  foliageBumpTex = finalizeDataTex(canvas, true);
  return foliageBumpTex;
}

export function getFoliageTexture(leafHex: string): THREE.CanvasTexture {
  const cached = foliageTexCache.get(leafHex);
  if (cached) return cached;

  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const base = new THREE.Color(leafHex);
  const dark = base.clone().offsetHSL(-0.02, 0.08, -0.14).getStyle();
  const light = base.clone().offsetHSL(0.03, 0.06, 0.14).getStyle();
  const sun = base.clone().offsetHSL(0.05, 0.1, 0.24).getStyle();

  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, S, S);

  // Layered botanical leaf clusters with shadow depth & sunlit tips
  for (let i = 0; i < 320; i++) {
    const x = hash2(i, 1, 71) * S;
    const y = hash2(i, 2, 71) * S;
    const rx = 8 + hash2(i, 3, 71) * 13;
    const ry = rx * 0.58;
    const rot = hash2(i, 4, 71) * Math.PI;
    ctx.fillStyle = i % 5 === 0 ? sun : i % 2 === 0 ? light : leafHex;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();
    // Tiny leaf vein highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(rot) * rx * 0.6, y - Math.sin(rot) * rx * 0.6);
    ctx.lineTo(x + Math.cos(rot) * rx * 0.6, y + Math.sin(rot) * rx * 0.6);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = finalizeColorTex(canvas, true);
  foliageTexCache.set(leafHex, tex);
  return tex;
}

export function getWaterCausticsTexture(): THREE.CanvasTexture {
  if (waterCausticsTex) return waterCausticsTex;
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createRadialGradient(256, 256, 20, 256, 256, 260);
  bg.addColorStop(0, '#38bdf8');
  bg.addColorStop(0.55, '#0ea5e9');
  bg.addColorStop(1, '#0284c7');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // Shimmering overlapping caustic rings
  for (let i = 0; i < 42; i++) {
    const x = hash2(i, 1, 83) * S;
    const y = hash2(i, 2, 83) * S;
    const r = 24 + hash2(i, 3, 83) * 56;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(224,242,254,0.44)' : 'rgba(186,230,253,0.32)';
    ctx.lineWidth = 2.5 + (i % 3);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  waterCausticsTex = finalizeColorTex(canvas, true);
  return waterCausticsTex;
}

// ─────────────────────────────────────────────────────────────────────────────
// FINAL BOSS SANCTUM, ANIMUS WITCH HUNTER & MINION HIGH-DETAIL PBR TEXTURES
// ─────────────────────────────────────────────────────────────────────────────

export function getSanctumFloorTexture(): THREE.CanvasTexture {
  if (sanctumFloorTex) return sanctumFloorTex;
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c0816';
  ctx.fillRect(0, 0, S, S);

  // Carved dark obsidian flagstones with glowing amethyst/crimson arcane conduits
  const cell = 128;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const ox = c * cell;
      const oy = r * cell;
      const shade = 14 + Math.floor(hash2(c, r, 91) * 14);
      const grad = ctx.createLinearGradient(ox, oy, ox + cell, oy + cell);
      grad.addColorStop(0, `rgb(${shade + 12},${shade + 6},${shade + 26})`);
      grad.addColorStop(1, `rgb(${shade},${shade - 2},${shade + 14})`);
      ctx.fillStyle = grad;
      ctx.fillRect(ox + 4, oy + 4, cell - 8, cell - 8);

      // Subtle mineral flecks & battle scorch marks
      for (let n = 0; n < 24; n++) {
        ctx.fillStyle = n % 3 === 0 ? 'rgba(192,132,252,0.12)' : 'rgba(255,255,255,0.05)';
        ctx.fillRect(
          ox + 8 + hash2(n, c * 7 + r, 2) * (cell - 16),
          oy + 8 + hash2(n, r * 11 + c, 3) * (cell - 16),
          4,
          3
        );
      }

      // Chiseled specular rim
      ctx.strokeStyle = 'rgba(168,85,247,0.22)';
      ctx.lineWidth = 2;
      ctx.strokeRect(ox + 6, oy + 6, cell - 12, cell - 12);

      // Engraved gothic diamond inlay in alternating stones
      if ((r + c) % 2 === 0) {
        ctx.strokeStyle = 'rgba(244,63,94,0.34)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(ox + cell / 2, oy + 22);
        ctx.lineTo(ox + cell - 22, oy + cell / 2);
        ctx.lineTo(ox + cell / 2, oy + cell - 22);
        ctx.lineTo(ox + 22, oy + cell / 2);
        ctx.closePath();
        ctx.stroke();
      }
    }
  }

  // Luminous arcane energy veins running through the mortar channels
  ctx.strokeStyle = 'rgba(168,85,247,0.38)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * cell, 0);
    ctx.lineTo(i * cell, S);
    ctx.moveTo(0, i * cell);
    ctx.lineTo(S, i * cell);
    ctx.stroke();
  }

  sanctumFloorTex = finalizeColorTex(canvas, true);
  sanctumFloorTex.repeat.set(9, 14);
  return sanctumFloorTex;
}

export function getSanctumWallTexture(): THREE.CanvasTexture {
  if (sanctumWallTex) return sanctumWallTex;
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090612';
  ctx.fillRect(0, 0, S, S);

  const rows = 4;
  const cols = 4;
  const rh = S / rows;
  const cw = S / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const ox = c * cw + off;
      const oy = r * rh;
      const g = ctx.createLinearGradient(ox, oy, ox, oy + rh);
      g.addColorStop(0, '#2a1e44');
      g.addColorStop(0.5, '#1b1230');
      g.addColorStop(1, '#110a20');
      ctx.fillStyle = g;
      ctx.fillRect(ox + 4, oy + 4, cw - 8, rh - 8);

      ctx.strokeStyle = 'rgba(192,132,252,0.22)';
      ctx.lineWidth = 2;
      ctx.strokeRect(ox + 6, oy + 6, cw - 12, rh - 12);

      // Etched glowing gothic rune glyph on alternate blocks
      if ((r + c) % 3 === 0) {
        const cx = ox + cw / 2;
        const cy = oy + rh / 2;
        ctx.strokeStyle = 'rgba(244,63,94,0.58)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 26);
        ctx.lineTo(cx + 18, cy);
        ctx.lineTo(cx, cy + 26);
        ctx.lineTo(cx - 18, cy);
        ctx.closePath();
        ctx.moveTo(cx, cy - 34);
        ctx.lineTo(cx, cy + 34);
        ctx.stroke();
      }
    }
  }

  sanctumWallTex = finalizeColorTex(canvas, true);
  sanctumWallTex.repeat.set(8, 3);
  return sanctumWallTex;
}

export function getAnimusBossArmorTexture(
  kind: 'obsidian' | 'etched' | 'cloak'
): THREE.CanvasTexture {
  const cached = animusArmorCache.get(kind);
  if (cached) return cached;

  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  if (kind === 'obsidian') {
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#1e1633');
    g.addColorStop(0.5, '#120c20');
    g.addColorStop(1, '#080510');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);

    // Hammered dark forged plates & rivets
    for (let y = 0; y < S; y += 64) {
      ctx.fillStyle = y % 128 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.22)';
      ctx.fillRect(0, y, S, 4);
      ctx.strokeStyle = 'rgba(139,92,246,0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, y + 6);
      ctx.lineTo(S, y + 6);
      ctx.stroke();
      for (let x = 32; x < S; x += 64) {
        ctx.fillStyle = 'rgba(226,232,240,0.34)';
        ctx.beginPath();
        ctx.arc(x, y + 18, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Battle scratches & subtle crimson fractures
    for (let i = 0; i < 28; i++) {
      const x = hash2(i, 1, 97) * S;
      const y = hash2(i, 2, 97) * S;
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(244,63,94,0.45)' : 'rgba(255,255,255,0.14)';
      ctx.lineWidth = i % 4 === 0 ? 2.8 : 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 28 + (i % 34), y + (i % 2 === 0 ? 18 : -16));
      ctx.stroke();
    }
  } else if (kind === 'etched') {
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, '#443066');
    g.addColorStop(0.5, '#2d1e47');
    g.addColorStop(1, '#1a102b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);

    // Ornate runic gothic border filigree
    ctx.strokeStyle = 'rgba(244,63,94,0.72)';
    ctx.lineWidth = 8;
    ctx.strokeRect(22, 22, S - 44, S - 44);
    ctx.strokeStyle = 'rgba(216,180,254,0.65)';
    ctx.lineWidth = 3;
    ctx.strokeRect(38, 38, S - 76, S - 76);

    for (let i = 0; i < 6; i++) {
      const x = 64 + i * 76;
      ctx.strokeStyle = 'rgba(251,113,133,0.78)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, 120);
      ctx.lineTo(x + 22, 256);
      ctx.lineTo(x, 392);
      ctx.lineTo(x - 22, 256);
      ctx.closePath();
      ctx.stroke();
    }
  } else {
    // Tattered runic shadow cloak fabric weave
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, '#1f0d32');
    g.addColorStop(0.65, '#12071f');
    g.addColorStop(1, '#2b0818');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);

    for (let x = 0; x < S; x += 6) {
      ctx.strokeStyle = x % 12 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, S);
      ctx.stroke();
    }
    // Glowing arcane hem runes along bottom edge
    ctx.strokeStyle = 'rgba(244,63,94,0.72)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, S - 58);
    ctx.lineTo(S, S - 58);
    ctx.stroke();
    for (let x = 32; x < S; x += 64) {
      ctx.strokeStyle = 'rgba(192,132,252,0.8)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, S - 32, 14, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  const tex = finalizeColorTex(canvas, true);
  animusArmorCache.set(kind, tex);
  return tex;
}

export function getMinionBumpTexture(): THREE.CanvasTexture {
  if (minionBumpTex) return minionBumpTex;
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#5c5c5c';
  ctx.fillRect(0, 0, S, S);

  // Overlapping abyssal chitin armor scales + vertical shadow cloak folds
  for (let y = 0; y < S; y += 32) {
    const row = Math.floor(y / 32);
    for (let x = (row % 2) * 24 - 24; x < S + 48; x += 48) {
      const grad = ctx.createRadialGradient(x + 24, y + 12, 3, x + 24, y + 16, 26);
      grad.addColorStop(0, '#efefef');
      grad.addColorStop(0.65, '#999999');
      grad.addColorStop(1, '#202020');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x + 24, y + 2);
      ctx.lineTo(x + 46, y + 18);
      ctx.lineTo(x + 24, y + 36);
      ctx.lineTo(x + 2, y + 18);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Vertical fabric/armor crease ridges
  for (let x = 16; x < S; x += 32) {
    ctx.strokeStyle = x % 64 === 16 ? 'rgba(240,240,240,0.28)' : 'rgba(20,20,20,0.45)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, S);
    ctx.stroke();
  }

  minionBumpTex = finalizeDataTex(canvas, true);
  return minionBumpTex;
}

export function getMinionArmorTexture(elite: boolean): THREE.CanvasTexture {
  const key = elite ? 'elite' : 'shade';
  const cached = minionArmorCache.get(key);
  if (cached) return cached;

  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  // Rich metallic-obsidian & tattered abyssal cloth gradient
  const bg = ctx.createLinearGradient(0, 0, 0, S);
  if (elite) {
    bg.addColorStop(0, '#2a0a18');
    bg.addColorStop(0.45, '#190716');
    bg.addColorStop(0.8, '#38091b');
    bg.addColorStop(1, '#580a1d');
  } else {
    bg.addColorStop(0, '#1e163d');
    bg.addColorStop(0.45, '#120d29');
    bg.addColorStop(0.8, '#281347');
    bg.addColorStop(1, '#3b1464');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  const runeGlow = elite ? '#fb7185' : '#c084fc';
  const runeHot = elite ? '#fde047' : '#f0abfc';
  const plateTrim = elite ? '#9f1239' : '#6d28d9';

  // Layered armored diamond chitin scales with specular edges
  for (let y = 0; y < S; y += 36) {
    const row = Math.floor(y / 36);
    for (let x = (row % 2) * 24 - 24; x < S + 48; x += 48) {
      const grad = ctx.createLinearGradient(x, y, x + 48, y + 36);
      grad.addColorStop(0, elite ? 'rgba(90,22,42,0.75)' : 'rgba(62,40,108,0.72)');
      grad.addColorStop(0.55, elite ? 'rgba(28,8,20,0.85)' : 'rgba(20,14,44,0.85)');
      grad.addColorStop(1, 'rgba(5,3,12,0.92)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x + 24, y + 2);
      ctx.lineTo(x + 46, y + 18);
      ctx.lineTo(x + 24, y + 34);
      ctx.lineTo(x + 2, y + 18);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // Heavy forged rib bands & metallic rivets
  for (let band = 0; band < 3; band++) {
    const by = 92 + band * 124;
    ctx.fillStyle = 'rgba(8,6,18,0.82)';
    ctx.fillRect(0, by, S, 24);
    ctx.strokeStyle = plateTrim;
    ctx.lineWidth = 3;
    ctx.strokeRect(0, by, S, 24);
    for (let rx = 24; rx < S; rx += 48) {
      ctx.fillStyle = runeGlow;
      ctx.beginPath();
      ctx.arc(rx, by + 12, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Glowing arcane runic conduits & jagged spectral seams
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 8; i++) {
    const sx = 32 + i * 64;
    ctx.strokeStyle = runeGlow;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = elite ? 6 : 4.5;
    ctx.beginPath();
    ctx.moveTo(sx, 24);
    ctx.lineTo(sx + (i % 2 === 0 ? 14 : -14), 156);
    ctx.lineTo(sx - (i % 2 === 0 ? 10 : -10), 300);
    ctx.lineTo(sx + 8, 488);
    ctx.stroke();

    ctx.strokeStyle = runeHot;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Ornate glowing hem runes & frayed battle tears along lower skirt
  for (let x = 16; x < S; x += 64) {
    ctx.strokeStyle = runeGlow;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(x + 16, S - 76);
    ctx.lineTo(x + 32, S - 44);
    ctx.lineTo(x + 16, S - 14);
    ctx.lineTo(x, S - 44);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = runeHot;
    ctx.beginPath();
    ctx.arc(x + 16, S - 44, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = finalizeColorTex(canvas, true);
  minionArmorCache.set(key, tex);
  return tex;
}

export function getMinionMaskTexture(elite: boolean): THREE.CanvasTexture {
  const key = elite ? 'elite' : 'shade';
  const cached = minionMaskCache.get(key);
  if (cached) return cached;

  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  // Dark carved bone-iron war mask base
  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, elite ? '#3f1526' : '#2e224e');
  g.addColorStop(0.5, elite ? '#1f0914' : '#16112b');
  g.addColorStop(1, '#090612');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);

  // Sculpted bone/steel brow plate & cheek armor lines
  ctx.strokeStyle = elite ? '#fb7185' : '#c084fc';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(32, 44);
  ctx.lineTo(128, 78);
  ctx.lineTo(224, 44);
  ctx.stroke();

  // Forehead sigil
  ctx.strokeStyle = elite ? '#fde047' : '#e879f9';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(128, 22);
  ctx.lineTo(146, 54);
  ctx.lineTo(128, 86);
  ctx.lineTo(110, 54);
  ctx.closePath();
  ctx.stroke();

  // Searing menacing eye sockets
  for (const sx of [-1, 1]) {
    const cx = 128 + sx * 48;
    ctx.fillStyle = '#050208';
    ctx.beginPath();
    ctx.ellipse(cx, 122, 30, 16, sx * -0.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = elite ? '#ff1e42' : '#e879f9';
    ctx.beginPath();
    ctx.ellipse(cx, 122, 22, 9, sx * -0.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx, 122, 10, 4.5, sx * -0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // Jagged iron fang-grate mouth visor
  ctx.fillStyle = '#07040d';
  ctx.fillRect(58, 174, 140, 46);
  ctx.strokeStyle = elite ? '#f43f5e' : '#a855f7';
  ctx.lineWidth = 4;
  ctx.strokeRect(58, 174, 140, 46);
  for (let x = 74; x <= 182; x += 18) {
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(x - 6, 174);
    ctx.lineTo(x, 198);
    ctx.lineTo(x + 6, 174);
    ctx.closePath();
    ctx.fill();
  }

  const tex = finalizeColorTex(canvas, false);
  minionMaskCache.set(key, tex);
  return tex;
}

export function getMinionSigilTexture(elite: boolean): THREE.CanvasTexture {
  const key = elite ? 'elite' : 'shade';
  const cached = minionSigilCache.get(key);
  if (cached) return cached;

  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const primary = elite ? '#ff2a55' : '#c084fc';
  const inner = elite ? '#fde047' : '#f0abfc';

  const glow = ctx.createRadialGradient(128, 128, 22, 128, 128, 124);
  glow.addColorStop(0, elite ? 'rgba(244,63,94,0.34)' : 'rgba(168,85,247,0.3)');
  glow.addColorStop(0.7, elite ? 'rgba(244,63,94,0.14)' : 'rgba(168,85,247,0.12)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, S, S);

  ctx.strokeStyle = primary;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(128, 128, 114, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = inner;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.stroke();

  // 6-pointed arcane star
  for (let t = 0; t < 2; t++) {
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const a = (i / 3) * Math.PI * 2 + (t * Math.PI) / 3;
      const x = 128 + Math.cos(a) * 90;
      const y = 128 + Math.sin(a) * 90;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = primary;
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  // Runic nodes along outer perimeter
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.fillStyle = i % 2 === 0 ? inner : primary;
    ctx.beginPath();
    ctx.arc(128 + Math.cos(a) * 103, 128 + Math.sin(a) * 103, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = finalizeColorTex(canvas, false);
  minionSigilCache.set(key, tex);
  return tex;
}

// ─────────────────────────────────────────────────────────────────────────────
// HIGH-DETAIL BIOME FLOORS, CARVED MASONRY WALLS & ARCHITECTURAL TEXTURES
// ─────────────────────────────────────────────────────────────────────────────

export function getStuddedFloorTexture(
  primary: string,
  secondary: string,
  biome: BiomeId = 'farm'
): THREE.CanvasTexture {
  const key = `${primary}|${secondary}|${biome}`;
  const cached = studdedFloorCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const tile = 256;
  for (let gy = 0; gy < 2; gy++) {
    for (let gx = 0; gx < 2; gx++) {
      const col = (gx + gy) % 2 === 0 ? primary : secondary;
      const baseColor = new THREE.Color(col);
      const lighter = baseColor.clone().offsetHSL(0.01, 0.05, 0.09).getStyle();
      const darker = baseColor.clone().offsetHSL(-0.01, 0.02, -0.10).getStyle();
      const ox = gx * tile;
      const oy = gy * tile;

      const grad = ctx.createLinearGradient(ox, oy, ox + tile, oy + tile);
      grad.addColorStop(0, lighter);
      grad.addColorStop(0.52, col);
      grad.addColorStop(1, darker);
      ctx.fillStyle = grad;
      ctx.fillRect(ox, oy, tile, tile);

      // Soft organic terrain mottling patches (adds painterly natural depth)
      for (let m = 0; m < 18; m++) {
        const mx = ox + hash2(m, gx * 7 + gy, 1) * tile;
        const my = oy + hash2(m, gy * 11 + gx, 2) * tile;
        const mr = 18 + hash2(m, gx + gy, 3) * 34;
        const mg = ctx.createRadialGradient(mx, my, 2, mx, my, mr);
        mg.addColorStop(0, m % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.11)');
        mg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Fine mineral / soil micro-grain
      for (let n = 0; n < 130; n++) {
        const nx = ox + ((n * 73 + gx * 41) % (tile - 8)) + 4;
        const ny = oy + ((n * 97 + gy * 59) % (tile - 8)) + 4;
        ctx.fillStyle = n % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.11)';
        ctx.fillRect(nx, ny, 2 + (n % 3), 2 + (n % 3));
      }

      // Rich biome surface detailing
      if (biome === 'farm' || biome === 'jungle') {
        for (let b = 0; b < 170; b++) {
          const bx = ox + hash2(b, gx * 13 + gy, 4) * (tile - 12) + 6;
          const by = oy + hash2(b, gy * 17 + gx, 5) * (tile - 16) + 12;
          const h = 7 + (b % 10);
          const lean = ((b % 5) - 2) * 2.2;
          ctx.strokeStyle =
            b % 4 === 0
              ? 'rgba(187,247,208,0.38)'
              : b % 4 === 1
              ? 'rgba(20,83,45,0.32)'
              : b % 4 === 2
              ? 'rgba(134,239,172,0.28)'
              : 'rgba(21,128,61,0.28)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.quadraticCurveTo(bx + lean * 0.5, by - h * 0.6, bx + lean, by - h);
          ctx.stroke();
        }
        // Delicate wildflower & clover specks
        for (let f = 0; f < 9; f++) {
          const fx = ox + hash2(f, gx + 5, 9) * (tile - 24) + 12;
          const fy = oy + hash2(f, gy + 7, 11) * (tile - 24) + 12;
          ctx.fillStyle =
            biome === 'jungle'
              ? f % 2 === 0
                ? 'rgba(244,114,182,0.45)'
                : 'rgba(250,204,21,0.42)'
              : f % 2 === 0
              ? 'rgba(254,240,138,0.46)'
              : 'rgba(255,255,255,0.42)';
          ctx.beginPath();
          ctx.arc(fx, fy, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (biome === 'desert') {
        for (let r = 18; r < tile; r += 28) {
          ctx.strokeStyle = 'rgba(255,251,235,0.34)';
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.moveTo(ox + 6, oy + r);
          ctx.bezierCurveTo(ox + tile * 0.33, oy + r - 12, ox + tile * 0.66, oy + r + 10, ox + tile - 6, oy + r);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(146,64,14,0.18)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(ox + 6, oy + r + 4);
          ctx.bezierCurveTo(ox + tile * 0.33, oy + r - 8, ox + tile * 0.66, oy + r + 14, ox + tile - 6, oy + r + 4);
          ctx.stroke();
        }
        for (let p = 0; p < 22; p++) {
          ctx.fillStyle = p % 2 === 0 ? 'rgba(120,53,15,0.24)' : 'rgba(254,243,199,0.24)';
          ctx.beginPath();
          ctx.ellipse(
            ox + hash2(p, gx + 1, 13) * (tile - 16) + 8,
            oy + hash2(p, gy + 2, 17) * (tile - 16) + 8,
            4.5,
            2.6,
            p * 0.5,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      } else if (biome === 'volcano') {
        // Charred polygonal basalt plates + glowing incandescent lava veins
        ctx.strokeStyle = 'rgba(15,10,12,0.55)';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(ox + 16, oy + 24);
        ctx.lineTo(ox + 104, oy + 112);
        ctx.lineTo(ox + 178, oy + 150);
        ctx.lineTo(ox + 236, oy + 232);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(239,68,68,0.75)';
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(253,224,71,0.88)';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      } else if (biome === 'tundra' || biome === 'crystal') {
        for (let f = 0; f < 8; f++) {
          const fx = ox + hash2(f, gx + 2, 19) * 185 + 16;
          const fy = oy + hash2(f, gy + 3, 23) * 185 + 16;
          ctx.fillStyle = f % 2 === 0 ? 'rgba(255,255,255,0.34)' : 'rgba(186,230,253,0.28)';
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          ctx.lineTo(fx + 54, fy + 18);
          ctx.lineTo(fx + 22, fy + 56);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.42)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      } else if (biome === 'ocean') {
        for (let c = 0; c < 6; c++) {
          ctx.strokeStyle = c % 2 === 0 ? 'rgba(224,242,254,0.42)' : 'rgba(125,211,252,0.32)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(
            ox + 44 + (c % 3) * 84,
            oy + 56 + Math.floor(c / 3) * 136,
            38 + (c % 2) * 16,
            0,
            Math.PI * 2
          );
          ctx.stroke();
        }
      } else if (biome === 'sky') {
        ctx.strokeStyle = 'rgba(255,255,255,0.44)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(ox + 128, oy + 128, 86, 0.2, Math.PI * 1.45);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(253,224,71,0.34)';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(ox + 14, oy + 14, tile - 28, tile - 28);
      } else if (biome === 'cosmos') {
        for (let s = 0; s < 36; s++) {
          ctx.fillStyle = s % 3 === 0 ? 'rgba(103,232,249,0.75)' : s % 5 === 0 ? 'rgba(216,180,254,0.72)' : 'rgba(255,255,255,0.68)';
          const sz = s % 4 === 0 ? 4 : 2;
          ctx.fillRect(
            ox + hash2(s, gx + 1, 29) * (tile - 16) + 8,
            oy + hash2(s, gy + 2, 31) * (tile - 16) + 8,
            sz,
            sz
          );
        }
      } else if (biome === 'eternal') {
        ctx.strokeStyle = 'rgba(254,240,138,0.58)';
        ctx.lineWidth = 4.5;
        ctx.strokeRect(ox + 14, oy + 14, tile - 28, tile - 28);
        ctx.strokeStyle = 'rgba(255,255,255,0.38)';
        ctx.lineWidth = 2;
        ctx.strokeRect(ox + 26, oy + 26, tile - 52, tile - 52);
        // Corner golden diamond medallions
        for (const [cx, cy] of [
          [ox + 26, oy + 26],
          [ox + tile - 26, oy + 26],
          [ox + 26, oy + tile - 26],
          [ox + tile - 26, oy + tile - 26],
        ]) {
          ctx.fillStyle = 'rgba(254,240,138,0.65)';
          ctx.beginPath();
          ctx.moveTo(cx, cy - 8);
          ctx.lineTo(cx + 8, cy);
          ctx.lineTo(cx, cy + 8);
          ctx.lineTo(cx - 8, cy);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Crisp recessed bevel border
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 3;
      ctx.strokeRect(ox + 1.5, oy + 1.5, tile - 3, tile - 3);
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ox + 3, oy + tile - 3);
      ctx.lineTo(ox + 3, oy + 3);
      ctx.lineTo(ox + tile - 3, oy + 3);
      ctx.stroke();

      // Subtle, refined embossed glossy studs (gentle opacity so terrain texture shines!)
      const step = tile / 4;
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
          const cx = ox + sx * step + step / 2;
          const cy = oy + sy * step + step / 2;
          ctx.fillStyle = 'rgba(0,0,0,0.10)';
          ctx.beginPath();
          ctx.arc(cx + 1.8, cy + 2.4, 11, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = 'rgba(255,255,255,0.16)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(cx - 0.8, cy - 0.8, 9.6, Math.PI * 0.95, Math.PI * 1.95);
          ctx.stroke();
        }
      }
    }
  }

  const tex = finalizeColorTex(canvas, true);
  studdedFloorCache.set(key, tex);
  return tex;
}

// Staggered running-bond carved stone masonry boundary wall texture with natural weathering
export function getBrownWallTexture(tintHex = '#9c663b', biome: BiomeId = 'farm'): THREE.CanvasTexture {
  const key = `${tintHex}|${biome}`;
  const cached = wallTexCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(tintHex);
  // Deep mortar background
  ctx.fillStyle = base.clone().offsetHSL(0, -0.08, -0.26).getStyle();
  ctx.fillRect(0, 0, 512, 512);

  const cell = 128;
  for (let row = 0; row < 4; row++) {
    const offset = (row % 2) * 64;
    for (let col = -1; col <= 4; col++) {
      const ox = col * cell + offset;
      const oy = row * cell;
      const hash = ((row * 17 + (col + 5) * 31) % 7) - 3;
      const blockCol = base
        .clone()
        .offsetHSL(hash * 0.005, hash * 0.018, ((row + col) % 2 === 0 ? 0.05 : -0.05) + hash * 0.015);
      const topTone = blockCol.clone().offsetHSL(0, 0.02, 0.08).getStyle();
      const botTone = blockCol.clone().offsetHSL(0, -0.02, -0.10).getStyle();

      const grad = ctx.createLinearGradient(ox, oy, ox, oy + cell);
      grad.addColorStop(0, topTone);
      grad.addColorStop(0.55, blockCol.getStyle());
      grad.addColorStop(1, botTone);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(ox + 4, oy + 4, cell - 8, cell - 8, 6);
      ctx.fill();

      // Natural weathered stone flecks & fine horizontal strata
      for (let g = 0; g < 38; g++) {
        const gx = ox + 8 + hash2(g, col * 13 + row, 5) * (cell - 16);
        const gy = oy + 8 + hash2(g, row * 19 + col, 7) * (cell - 16);
        ctx.fillStyle = g % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.13)';
        ctx.fillRect(gx, gy, 4 + (g % 8), 2 + (g % 3));
      }

      // Chiseled edge lighting
      ctx.strokeStyle = 'rgba(255,255,255,0.20)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ox + 7, oy + cell - 9);
      ctx.lineTo(ox + 7, oy + 7);
      ctx.lineTo(ox + cell - 7, oy + 7);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(ox + 7, oy + cell - 7);
      ctx.lineTo(ox + cell - 7, oy + cell - 7);
      ctx.lineTo(ox + cell - 7, oy + 7);
      ctx.stroke();

      // Occasional natural hairline rock fracture
      if ((row * 3 + col + 8) % 4 === 0) {
        ctx.strokeStyle = 'rgba(15,10,5,0.34)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ox + 28, oy + 12);
        ctx.lineTo(ox + 52, oy + 48);
        ctx.lineTo(ox + 44, oy + 78);
        ctx.stroke();
      }

      // Biome-specific architectural accents
      if ((biome === 'farm' || biome === 'jungle') && (row + col + 8) % 3 === 0) {
        ctx.fillStyle = 'rgba(34,197,94,0.30)';
        ctx.beginPath();
        ctx.arc(ox + 26, oy + 20, 18, 0, Math.PI * 2);
        ctx.arc(ox + 48, oy + 24, 15, 0, Math.PI * 2);
        ctx.arc(ox + 36, oy + 38, 12, 0, Math.PI * 2);
        ctx.fill();
      } else if (biome === 'volcano' && (row + col + 8) % 2 === 0) {
        ctx.strokeStyle = 'rgba(249,115,22,0.72)';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(ox + 16, oy + 22);
        ctx.lineTo(ox + 64, oy + 72);
        ctx.lineTo(ox + 108, oy + 102);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(254,240,138,0.85)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (biome === 'tundra' && row === 0) {
        ctx.fillStyle = 'rgba(224,242,254,0.45)';
        ctx.fillRect(ox + 4, oy + 4, cell - 8, 28);
      } else if (biome === 'crystal' && (row + col + 8) % 2 === 0) {
        ctx.fillStyle = 'rgba(232,121,249,0.36)';
        ctx.beginPath();
        ctx.moveTo(ox + 64, oy + 18);
        ctx.lineTo(ox + 98, oy + 64);
        ctx.lineTo(ox + 64, oy + 110);
        ctx.lineTo(ox + 30, oy + 64);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (biome === 'eternal' && (row + col + 8) % 2 === 0) {
        ctx.strokeStyle = 'rgba(250,204,21,0.58)';
        ctx.lineWidth = 4;
        ctx.strokeRect(ox + 18, oy + 18, cell - 36, cell - 36);
      }
    }
  }

  const tex = finalizeColorTex(canvas, true);
  wallTexCache.set(key, tex);
  return tex;
}

// Upgraded 512x512 detailed architectural & natural textures for buildings, roofs, timber, stone & tree bark
export function getBuildingTexture(
  kind: 'brick' | 'timber' | 'roof' | 'stone' | 'bark',
  tintHex: string
): THREE.CanvasTexture {
  const key = `${kind}|${tintHex}`;
  const cached = buildingTexCache.get(key);
  if (cached) return cached;

  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const base = new THREE.Color(tintHex);

  ctx.fillStyle = base.clone().offsetHSL(0, -0.05, -0.22).getStyle();
  ctx.fillRect(0, 0, S, S);

  if (kind === 'brick' || kind === 'stone') {
    const rows = kind === 'brick' ? 8 : 4;
    const cols = 4;
    const rh = S / rows;
    const cw = S / cols;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + offset;
        const y = r * rh;
        const shade = ((r * 13 + (c + 5) * 29) % 5) * 0.025 - 0.05;
        const col = base.clone().offsetHSL(0, 0.02, shade);
        const grad = ctx.createLinearGradient(x, y, x, y + rh);
        grad.addColorStop(0, col.clone().offsetHSL(0, 0, 0.07).getStyle());
        grad.addColorStop(1, col.clone().offsetHSL(0, 0, -0.08).getStyle());
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(x + 3, y + 3, cw - 6, rh - 6, 4);
        ctx.fill();

        // Subtle stone speckle
        for (let s = 0; s < 14; s++) {
          ctx.fillStyle = s % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.10)';
          ctx.fillRect(
            x + 6 + hash2(s, c * 9 + r, 3) * (cw - 14),
            y + 6 + hash2(s, r * 13 + c, 5) * (rh - 14),
            4,
            3
          );
        }
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(x + 4, y + 4, cw - 8, 4);
      }
    }
  } else if (kind === 'timber') {
    const planks = 6;
    const pw = S / planks;
    for (let i = 0; i < planks; i++) {
      const shade = ((i * 7) % 5) * 0.022 - 0.045;
      const plankCol = base.clone().offsetHSL(0, 0.03, shade);
      const grad = ctx.createLinearGradient(i * pw, 0, (i + 1) * pw, 0);
      grad.addColorStop(0, plankCol.clone().offsetHSL(0, 0, 0.05).getStyle());
      grad.addColorStop(0.5, plankCol.getStyle());
      grad.addColorStop(1, plankCol.clone().offsetHSL(0, 0, -0.07).getStyle());
      ctx.fillStyle = grad;
      ctx.fillRect(i * pw + 2, 0, pw - 4, S);

      // Rich organic wood grain fibers
      for (let g = 0; g < 14; g++) {
        const gx = i * pw + 6 + (g / 14) * (pw - 12);
        ctx.strokeStyle = g % 3 === 0 ? 'rgba(255,248,220,0.10)' : 'rgba(0,0,0,0.20)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.bezierCurveTo(gx + 7, S * 0.33, gx - 6, S * 0.66, gx + 3, S);
        ctx.stroke();
      }
      // Subtle iron nail heads
      for (const ny of [26, S - 26]) {
        ctx.fillStyle = 'rgba(15,23,42,0.52)';
        ctx.beginPath();
        ctx.arc(i * pw + pw * 0.5, ny, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (kind === 'roof') {
    // Layered shadowed scalloped shingles
    for (let r = 0; r < 8; r++) {
      const y = r * 64;
      for (let c = -1; c <= 8; c++) {
        const x = c * 64 + (r % 2) * 32;
        const sh = base.clone().offsetHSL(0, 0.02, (((r + c + 8) % 3) - 1) * 0.045);
        const grad = ctx.createLinearGradient(x, y, x, y + 64);
        grad.addColorStop(0, sh.clone().offsetHSL(0, 0, 0.08).getStyle());
        grad.addColorStop(0.75, sh.getStyle());
        grad.addColorStop(1, sh.clone().offsetHSL(0, 0, -0.14).getStyle());
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(x + 2, y, 60, 62, [0, 0, 18, 18]);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.34)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x + 8, y + 6);
        ctx.lineTo(x + 56, y + 6);
        ctx.stroke();
      }
    }
  } else {
    // Deeply gnarled multi-tone vertical tree bark
    ctx.fillStyle = tintHex;
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 88; i++) {
      const x = hash2(i, 1, 77) * S;
      ctx.strokeStyle =
        i % 3 === 0
          ? 'rgba(0,0,0,0.34)'
          : i % 3 === 1
          ? 'rgba(255,245,230,0.12)'
          : 'rgba(28,15,6,0.28)';
      ctx.lineWidth = 4 + (i % 6);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + 14, S * 0.34, x - 14, S * 0.68, x + 5, S);
      ctx.stroke();
    }
  }

  const tex = finalizeColorTex(canvas, true);
  buildingTexCache.set(key, tex);
  return tex;
}

// High-resolution procedural boss skin textures (fur, feathers, scales, stone, crystal, magma, cosmic, royal armor)
export function getBossSurfaceTexture(
  pattern: BossDef['pattern'],
  primary: string,
  secondary: string,
  accent: string
): THREE.CanvasTexture {
  const key = `${pattern}|${primary}|${secondary}|${accent}`;
  const cached = bossTexCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, new THREE.Color(primary).offsetHSL(0, 0.06, 0.10).getStyle());
  grad.addColorStop(0.55, primary);
  grad.addColorStop(1, new THREE.Color(primary).offsetHSL(0, 0.05, -0.15).getStyle());
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  if (pattern === 'feathers') {
    for (let y = 24; y < 512; y += 34) {
      for (let x = y % 68 === 24 ? 20 : 48; x < 512; x += 56) {
        ctx.fillStyle = secondary;
        ctx.globalAlpha = 0.36;
        ctx.beginPath();
        ctx.arc(x, y, 25, 0, Math.PI);
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.56;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y - 6);
        ctx.lineTo(x, y + 22);
        ctx.stroke();
      }
    }
  } else if (pattern === 'fur') {
    for (let i = 0; i < 320; i++) {
      const x = hash2(i, 1, 15) * 496;
      const y = hash2(i, 2, 15) * 480;
      ctx.strokeStyle = i % 4 === 0 ? accent : i % 3 === 0 ? 'rgba(255,255,255,0.22)' : secondary;
      ctx.lineWidth = 3.5 + (i % 4);
      ctx.globalAlpha = 0.44;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 9, y + 18, x + 4, y + 38);
      ctx.stroke();
    }
  } else if (pattern === 'scales') {
    for (let y = 20; y < 512; y += 30) {
      for (let x = y % 60 === 20 ? 16 : 36; x < 512; x += 42) {
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.arc(x, y + 4, 19, 0, Math.PI);
        ctx.fill();
        ctx.fillStyle = secondary;
        ctx.globalAlpha = 0.48;
        ctx.beginPath();
        ctx.arc(x, y, 18.5, 0, Math.PI);
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }
  } else if (pattern === 'stone') {
    ctx.strokeStyle = 'rgba(0,0,0,0.44)';
    ctx.lineWidth = 6;
    for (let i = 0; i < 28; i++) {
      const x = (i * 89) % 440;
      const y = (i * 113) % 440;
      ctx.strokeRect(x, y, 68 + (i % 40), 52 + (i % 34));
    }
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(32, 68);
    ctx.lineTo(220, 240);
    ctx.lineTo(448, 396);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
  } else if (pattern === 'crystal') {
    for (let i = 0; i < 48; i++) {
      const x = ((i * 97) % 480) + 16;
      const y = ((i * 127) % 480) + 16;
      const s = 28 + (i % 38);
      ctx.fillStyle = i % 2 === 0 ? secondary : '#ffffff';
      ctx.globalAlpha = 0.44;
      ctx.beginPath();
      ctx.moveTo(x, y - s);
      ctx.lineTo(x + s * 0.72, y);
      ctx.lineTo(x, y + s);
      ctx.lineTo(x - s * 0.72, y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  } else if (pattern === 'magma') {
    for (let i = 0; i < 14; i++) {
      let cx = (i * 63) % 512;
      let cy = (i * 47) % 210;
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 12;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 6; s++) {
        cx += (s % 2 === 0 ? 1 : -1) * 38;
        cy += 52;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  } else if (pattern === 'cosmic') {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 150; i++) {
      ctx.globalAlpha = 0.35 + (i % 5) * 0.14;
      const sz = i % 5 === 0 ? 6 : 3;
      ctx.fillRect((i * 83) % 500, (i * 131) % 500, sz, sz);
    }
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 10;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.arc(256, 256, 148, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 11;
    ctx.globalAlpha = 0.82;
    ctx.strokeRect(26, 26, 460, 460);
    ctx.strokeRect(52, 52, 408, 408);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.56;
    for (let x = 72; x < 460; x += 84) {
      ctx.beginPath();
      ctx.moveTo(x, 180);
      ctx.lineTo(x + 32, 256);
      ctx.lineTo(x, 332);
      ctx.lineTo(x - 32, 256);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  const tex = finalizeColorTex(canvas, true);
  bossTexCache.set(key, tex);
  return tex;
}

// Animated scrolling treadmill belt texture with chevron speed stripes
export function getTreadmillBeltTexture(beltColor: string, accentColor: string): THREE.CanvasTexture {
  const key = `${beltColor}|${accentColor}`;
  const cached = treadmillTexCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = beltColor;
  ctx.fillRect(0, 0, 128, 256);

  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, 10, 256);
  ctx.fillRect(118, 0, 10, 256);

  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(10, y, 108, 4);

    ctx.strokeStyle = accentColor;
    ctx.globalAlpha = 0.82;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(28, y + 24);
    ctx.lineTo(64, y + 10);
    ctx.lineTo(100, y + 24);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  const tex = finalizeColorTex(canvas, true);
  tex.repeat.set(1, 2);
  treadmillTexCache.set(key, tex);
  return tex;
}

export function getPlazaTileTexture(): THREE.CanvasTexture {
  if (plazaTileTex) return plazaTileTex;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#bfb6a5';
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 64) {
    for (let x = 0; x < 512; x += 64) {
      const even = ((x + y) / 64) % 2 === 0;
      const g = ctx.createLinearGradient(x, y, x + 64, y + 64);
      g.addColorStop(0, even ? '#efe9dd' : '#dfd8c8');
      g.addColorStop(1, even ? '#dfd7c8' : '#cec5b3');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, 60, 60, 4);
      ctx.fill();

      // Subtle marble/travertine stone grain
      for (let s = 0; s < 10; s++) {
        ctx.fillStyle = s % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(92,82,68,0.10)';
        ctx.fillRect(x + 6 + hash2(s, x + y, 3) * 50, y + 6 + hash2(s, y * 3 + x, 5) * 50, 5, 2);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      ctx.fillRect(x + 3, y + 3, 58, 3);
      ctx.strokeStyle = 'rgba(71, 63, 52, 0.28)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x + 1.5, y + 1.5, 61, 61);
    }
  }
  // Warm golden diamond inlays at major intersections
  for (let y = 64; y < 512; y += 128) {
    for (let x = 64; x < 512; x += 128) {
      ctx.fillStyle = 'rgba(217,119,6,0.38)';
      ctx.beginPath();
      ctx.moveTo(x, y - 8);
      ctx.lineTo(x + 8, y);
      ctx.lineTo(x, y + 8);
      ctx.lineTo(x - 8, y);
      ctx.closePath();
      ctx.fill();
    }
  }

  plazaTileTex = finalizeColorTex(canvas, true);
  plazaTileTex.repeat.set(12, 12);
  return plazaTileTex;
}

export function getZzzTexture(): THREE.CanvasTexture {
  if (zzzTex) return zzzTex;
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 120;
  const ctx = canvas.getContext('2d')!;
  ctx.font = '800 54px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#0f172a';
  ctx.fillStyle = '#38bdf8';
  ctx.strokeText('Z', 48, 76);
  ctx.fillText('Z', 48, 76);
  ctx.font = '800 42px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.strokeText('z', 92, 46);
  ctx.fillText('z', 92, 46);
  ctx.font = '800 30px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.strokeText('z', 124, 24);
  ctx.fillText('z', 124, 24);

  zzzTex = finalizeColorTex(canvas, false);
  return zzzTex;
}

export function getEggTexture(egg: EggDef, crackStage: 0 | 1 | 2 = 0): THREE.CanvasTexture {
  const key = `${egg.id}|c${crackStage}`;
  const cached = eggTexCache.get(key);
  if (cached) return cached;

  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  const primaryCol = new THREE.Color(egg.primaryColor);
  const secondaryCol = new THREE.Color(egg.secondaryColor);
  const glowCol = new THREE.Color(egg.glowColor);
  const topHighlight = primaryCol.clone().lerp(new THREE.Color('#ffffff'), 0.42).getStyle();
  const deepBase = secondaryCol.clone().offsetHSL(0, 0.08, -0.14).getStyle();

  const bg = ctx.createLinearGradient(0, 0, 0, S);
  bg.addColorStop(0, topHighlight);
  bg.addColorStop(0.16, egg.glowColor);
  bg.addColorStop(0.36, egg.primaryColor);
  bg.addColorStop(0.78, egg.secondaryColor);
  bg.addColorStop(1, deepBase);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  const sheen = ctx.createLinearGradient(0, 0, S, 0);
  sheen.addColorStop(0, 'rgba(255,255,255,0.0)');
  sheen.addColorStop(0.25, 'rgba(255,255,255,0.16)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.02)');
  sheen.addColorStop(0.75, 'rgba(255,255,255,0.14)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, S, S);

  const seed = egg.index * 19 + 7;

  for (let m = 0; m < 110; m++) {
    const sx = (m * 73 + seed * 17) % S;
    const sy = (m * 109 + seed * 23) % S;
    const r = m % 4 === 0 ? 3.2 : 1.8;
    ctx.fillStyle = m % 3 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.1)';
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  if (egg.pattern === 'spotted') {
    for (let i = 0; i < 28; i++) {
      const x = ((i * 89 + seed * 19) % (S - 32)) + 16;
      const y = ((i * 113 + seed * 29) % (S - 96)) + 48;
      const rx = 14 + ((i * 7 + seed) % 22);
      const ry = 11 + ((i * 5) % 18);
      const rot = (i % 7) * 0.42;
      ctx.fillStyle = 'rgba(15,23,42,0.18)';
      ctx.beginPath();
      ctx.ellipse(x + 2, y + 3, rx + 2.5, ry + 2.5, rot, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = i % 3 === 0 ? egg.glowColor : egg.secondaryColor;
      ctx.globalAlpha = 0.86;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      ctx.beginPath();
      ctx.ellipse(x - rx * 0.25, y - ry * 0.25, rx * 0.42, ry * 0.34, rot, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (egg.pattern === 'striped') {
    for (let row = 0; row < 6; row++) {
      const y = 52 + row * 72;
      ctx.fillStyle = row % 2 === 0 ? egg.secondaryColor : egg.glowColor;
      ctx.globalAlpha = 0.82;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= S; x += 32) {
        const wave = Math.sin((x / S) * Math.PI * 6 + seed + row * 0.6) * 18;
        ctx.lineTo(x, y + wave);
      }
      for (let x = S; x >= 0; x -= 32) {
        const wave = Math.sin((x / S) * Math.PI * 6 + seed + row * 0.6) * 18;
        ctx.lineTo(x, y + wave + 24);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let x = 0; x <= S; x += 32) {
        const wave = Math.sin((x / S) * Math.PI * 6 + seed + row * 0.6) * 18;
        if (x === 0) ctx.moveTo(x, y + wave + 3);
        else ctx.lineTo(x, y + wave + 3);
      }
      ctx.stroke();
    }
  } else if (egg.pattern === 'cracked' || egg.pattern === 'molten') {
    const isMolten = egg.pattern === 'molten';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (let i = 0; i < 10; i++) {
      let cx = (i * 57 + seed * 11) % S;
      let cy = 48 + ((i * 47) % 280);
      const pts: Array<[number, number]> = [[cx, cy]];
      for (let s = 0; s < 6; s++) {
        cx += (s % 2 === 0 ? 1 : -1) * (24 + ((seed + i + s) % 18));
        cy += 32 + ((i + s) % 12);
        pts.push([cx, cy]);
      }
      ctx.strokeStyle = 'rgba(15,23,42,0.58)';
      ctx.lineWidth = isMolten ? 15 : 10;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.stroke();
      ctx.strokeStyle = isMolten ? '#fb923c' : egg.glowColor;
      ctx.lineWidth = isMolten ? 9 : 5.5;
      ctx.globalAlpha = 0.96;
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = isMolten ? 3.2 : 2.2;
      ctx.globalAlpha = 0.85;
      ctx.stroke();
    }
  } else if (egg.pattern === 'swirl') {
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = egg.glowColor;
      ctx.lineWidth = 18;
      ctx.globalAlpha = 0.34;
      ctx.beginPath();
      for (let x = 0; x <= S; x += 8) {
        const y = 60 + i * 74 + Math.sin((x / S) * Math.PI * 6 + i * 1.1) * 28;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.globalAlpha = 0.72;
      ctx.stroke();
    }
  } else if (egg.pattern === 'crystal' || egg.pattern === 'frost') {
    for (let i = 0; i < 34; i++) {
      const x = (i * 97 + seed * 13) % S;
      const y = (i * 131 + seed * 19) % S;
      const sz = 28 + (i % 34);
      const grad = ctx.createLinearGradient(x - sz, y - sz, x + sz, y + sz);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.45, egg.glowColor);
      grad.addColorStop(1, egg.secondaryColor);
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.44;
      ctx.beginPath();
      ctx.moveTo(x, y - sz);
      ctx.lineTo(x + sz * 0.68, y);
      ctx.lineTo(x, y + sz);
      ctx.lineTo(x - sz * 0.68, y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.68)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  } else if (egg.pattern === 'runic' || egg.pattern === 'gilded') {
    ctx.fillStyle = 'rgba(15,23,42,0.22)';
    ctx.fillRect(0, 184, S, 144);
    ctx.strokeStyle = egg.glowColor;
    ctx.lineWidth = 6;
    ctx.globalAlpha = 0.94;
    ctx.strokeRect(0, 190, S, 132);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 202, S, 108);
    for (let x = 32; x < S; x += 64) {
      ctx.fillStyle = egg.glowColor;
      ctx.globalAlpha = 0.32;
      ctx.beginPath();
      ctx.moveTo(x, 214);
      ctx.lineTo(x + 22, 256);
      ctx.lineTo(x, 298);
      ctx.lineTo(x - 22, 256);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 3.5;
      ctx.globalAlpha = 0.95;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, 256, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (egg.pattern === 'celestial' || egg.pattern === 'void') {
    const neb = ctx.createRadialGradient(256, 256, 24, 256, 256, 240);
    neb.addColorStop(0, glowCol.clone().lerp(new THREE.Color('#ffffff'), 0.35).getStyle());
    neb.addColorStop(0.45, egg.secondaryColor);
    neb.addColorStop(1, 'rgba(2,6,23,0.45)');
    ctx.fillStyle = neb;
    ctx.globalAlpha = 0.58;
    ctx.fillRect(0, 0, S, S);

    ctx.strokeStyle = egg.glowColor;
    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.84;
    ctx.beginPath();
    ctx.arc(256, 256, 118, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(256, 256, 92, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 84; i++) {
      const x = (i * 97 + seed * 17) % S;
      const y = (i * 139 + seed * 23) % S;
      const sz = i % 6 === 0 ? 9 : i % 3 === 0 ? 4 : 2.2;
      ctx.fillStyle = i % 5 === 0 ? egg.glowColor : '#ffffff';
      ctx.globalAlpha = 0.5 + (i % 4) * 0.14;
      if (i % 6 === 0) {
        ctx.beginPath();
        ctx.moveTo(x, y - sz);
        ctx.lineTo(x + sz * 0.3, y - sz * 0.3);
        ctx.lineTo(x + sz, y);
        ctx.lineTo(x + sz * 0.3, y + sz * 0.3);
        ctx.lineTo(x, y + sz);
        ctx.lineTo(x - sz * 0.3, y + sz * 0.3);
        ctx.lineTo(x - sz, y);
        ctx.lineTo(x - sz * 0.3, y - sz * 0.3);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, sz * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    const prism = ctx.createLinearGradient(0, 0, S, S);
    prism.addColorStop(0, '#f472b6');
    prism.addColorStop(0.25, '#fbbf24');
    prism.addColorStop(0.5, '#34d399');
    prism.addColorStop(0.75, '#38bdf8');
    prism.addColorStop(1, '#c084fc');
    ctx.fillStyle = prism;
    ctx.globalAlpha = 0.66;
    ctx.fillRect(0, 0, S, S);
  }
  ctx.globalAlpha = 1;

  if (egg.rarityIndex >= 2) {
    const bandY = 266;
    ctx.strokeStyle = 'rgba(15,23,42,0.28)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(0, bandY);
    ctx.lineTo(S, bandY);
    ctx.stroke();

    ctx.strokeStyle = egg.glowColor;
    ctx.lineWidth = 6;
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.moveTo(0, bandY - 5);
    ctx.lineTo(S, bandY - 5);
    ctx.moveTo(0, bandY + 5);
    ctx.lineTo(S, bandY + 5);
    ctx.stroke();

    if (egg.rarityIndex >= 3) {
      for (let x = 24; x < S; x += 48) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x, bandY, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  const capHighlight = ctx.createLinearGradient(0, 0, 0, 120);
  capHighlight.addColorStop(0, 'rgba(255,255,255,0.42)');
  capHighlight.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = capHighlight;
  ctx.fillRect(0, 0, S, 120);

  const bottomShade = ctx.createLinearGradient(0, S - 96, 0, S);
  bottomShade.addColorStop(0, 'rgba(15,23,42,0)');
  bottomShade.addColorStop(1, 'rgba(15,23,42,0.26)');
  ctx.fillStyle = bottomShade;
  ctx.fillRect(0, S - 96, S, 96);

  if (crackStage >= 1) {
    const crackCount = crackStage === 2 ? 8 : 4;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (let c = 0; c < crackCount; c++) {
      let cx = 36 + c * 60;
      let cy = 104 + (c % 2) * 52;
      const pts: Array<[number, number]> = [[cx, cy]];
      for (let step = 0; step < 5; step++) {
        cx += (step % 2 === 0 ? 1 : -1) * 26;
        cy += 40;
        pts.push([cx, cy]);
      }
      ctx.strokeStyle = crackStage === 2 ? '#f59e0b' : '#0f172a';
      ctx.lineWidth = crackStage === 2 ? 14 : 7;
      ctx.beginPath();
      pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.stroke();

      if (crackStage === 2) {
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 8;
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }
    }
  }

  const tex = finalizeColorTex(canvas, true);
  eggTexCache.set(key, tex);
  return tex;
}

export function createBannerTexture(
  title: string,
  subtitle: string,
  accentHex: string,
  thirdLine?: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = thirdLine ? 192 : 144;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(12, 18, 28, 0.94)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 624, canvas.height - 16, 18);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(8, 8, 624, canvas.height - 16, 18);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 40px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title.slice(0, 32), 320, thirdLine ? 52 : 54);

  ctx.fillStyle = accentHex;
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.fillText(subtitle.slice(0, 42), 320, thirdLine ? 102 : 102);

  if (thirdLine) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(thirdLine.slice(0, 50), 320, 148);
  }

  return finalizeColorTex(canvas, false);
}
