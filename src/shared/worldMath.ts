// ONE HUGE BROAD ENCLOSED RECTANGULAR ARENA — 50 CONTINUOUS SEQUENTIAL LEVELS
//
// Coordinate System:
//   X: [-54, +54] broad playable width (108m wide!). Tall enclosing boundary walls at x = ±55!
//      Every single one of the 5 side-by-side player bases, Sanctuary buildings, and all 50 levels fit 100% inside!
//   Z:
//     +76         = South solid enclosing back wall behind the 5 side-by-side Start Bases & South Promenade
//     +10 .. +76  = EXPANDED START SAFE SANCTUARY (5 Side-by-Side Bases, Egg Reset Panel, Lucky Wheel, Weapon Armory, Treadmills, Forge, Trading, Hall)
//     +10         = BASE LINE + Timed Opaque Reset Barrier (2-min cycle / 10-sec barrier)
//     +10 .. -34  = LEVEL 1  (Bosses alternate LEFT & RIGHT across all 50 levels!)
//     ...
//     -2146 .. -2190 = LEVEL 50
//     -2190 .. -2244 = LEVEL 50 FINAL GOLDEN FINISH SANCTUARY
//     -2244 .. -2420 = FINAL BOSS CHALLENGE SANCTUM (ANIMUS WITCH HUNTER)

export const ARENA_HALF_WIDTH = 54;
export const ARENA_WALL_X = 55;
export const ARENA_WALL_HEIGHT = 18;

// GRAND EXPANDED START SAFE SANCTUARY (matches full broad 108m arena width seamlessly!)
export const START_AREA_HALF_WIDTH = 54;
export const START_AREA_WALL_X = 55;
export const START_BACK_Z = 76;
export const SAFE_ZONE_Z = 10; // z >= 10 is Safe Start Area (Bosses CANNOT cross z >= 10!)
export const LEVEL_LENGTH = 44;
export const TOTAL_LEVELS = 50;

export const FINISH_START_Z = SAFE_ZONE_Z - TOTAL_LEVELS * LEVEL_LENGTH; // -2190
export const FINISH_TROPHY_POS = { x: 0, z: FINISH_START_Z - 26 }; // -2216

// FINAL BOSS CHALLENGE SANCTUM — Opens seamlessly north of Level 50 inside the SAME continuous world!
export const FINAL_BOSS_GATE_Z = FINISH_START_Z - 54; // -2244
export const FINAL_BOSS_ARENA_HALF_WIDTH = 56;
export const FINAL_BOSS_ARENA_CENTER = { x: 0, z: FINISH_START_Z - 142 }; // -2332
export const FINAL_BOSS_HOME_POS = { x: 0, z: FINISH_START_Z - 166 }; // -2356
export const ARENA_NORTH_WALL_Z = FINISH_START_Z - 230; // -2420

// CENTRAL MAIN LOBBY — Landscaped Social Player Hub (60+ players, no eggs or bosses)
export const MAIN_LOBBY_RADIUS = 54;
export const MAIN_LOBBY_SPAWN = { x: 0, z: 22 };
export const MAIN_LOBBY_FOUNTAIN_POS = { x: 0, z: 0 };
export const MAIN_LOBBY_PORTAL_POS = { x: 0, z: -40 };
export const MAIN_LOBBY_LEADERBOARD_POS = { x: 0, z: -20 };
export const MAIN_LOBBY_PUBLIC_BOARD_POS = { x: -24, z: -18 };
export const MAIN_LOBBY_PRIVATE_GAZEBO_POS = { x: 24, z: -18 };
export const MAIN_LOBBY_CREDIT_MONUMENT_POS = { x: 0, z: 36 };

export interface BaseAnchor {
  baseIndex: number;
  x: number;
  z: number;
  label: string;
}

// All 5 Personal Player Bases neatly aligned SIDE-BY-SIDE in one spacious horizontal row (18.5m spacing, zero overlap even at max Base Lv.10!)
export const BASE_ANCHORS: BaseAnchor[] = [
  { baseIndex: 0, x: -37.0, z: 50, label: 'Base 1 (Far West)' },
  { baseIndex: 1, x: -18.5, z: 50, label: 'Base 2 (West)' },
  { baseIndex: 2, x: 0.0, z: 50, label: 'Base 3 (Center)' },
  { baseIndex: 3, x: 18.5, z: 50, label: 'Base 4 (East)' },
  { baseIndex: 4, x: 37.0, z: 50, label: 'Base 5 (Far East)' },
];

export function getArenaHalfWidthAtZ(z: number): number {
  if (z >= SAFE_ZONE_Z) return START_AREA_HALF_WIDTH;
  if (z < FINAL_BOSS_GATE_Z) return FINAL_BOSS_ARENA_HALF_WIDTH;
  return ARENA_HALF_WIDTH;
}

// 5-Tier Treadmill Training Bay along the spacious West Promenade (cleanly clear of all 5 side-by-side bases!)
export interface TreadmillPadPos {
  tier: number; // 1..5
  x: number;
  z: number;
  facingYaw: number;
}

export const TREADMILL_PADS: TreadmillPadPos[] = [
  { tier: 1, x: -46.5, z: 36.0, facingYaw: Math.PI / 2 },
  { tier: 2, x: -46.5, z: 31.0, facingYaw: Math.PI / 2 },
  { tier: 3, x: -46.5, z: 26.0, facingYaw: Math.PI / 2 },
  { tier: 4, x: -46.5, z: 21.0, facingYaw: Math.PI / 2 },
  { tier: 5, x: -46.5, z: 16.0, facingYaw: Math.PI / 2 },
];

// Dedicated Sanctuary Landmarks across the Expanded Safe Plaza (100% inside ±54m walls, zero crowding!)
export const EGG_RESET_PANEL_POS = { x: -15.5, z: 14.5 }; // Right beside the Base Line & Opaque Barrier!
export const LUCKY_WHEEL_POS = { x: -29.5, z: 25.0 };     // West Fortune Pavilion (low-cost Lucky Wheel!)
export const WEAPON_SHOP_POS = { x: 29.5, z: 25.0 };      // East Boss Weapon Armory (ultimate boss-killing weapons!)
export const TRAIL_SHOP_POS = { x: 46.5, z: 19.5 };       // Northeast Trail Shop Booth
export const TRADING_POST_POS = { x: 46.5, z: 31.5 };     // East Trading Post
export const CRAFTING_STATION_POS = { x: -24.0, z: 69.0 }; // Relocated Pet Crafting Forge on the South Promenade!
export const COLLECTION_HALL_POS = { x: 0.0, z: 69.5 };    // Grand 350-Pet Collection Hall on the South Promenade!

export interface TreasureChestPoint {
  id: string;
  levelId: number;
  x: number;
  z: number;
  secretType: 'hidden_chest' | 'ancient_shrine' | 'crystal_cache';
  requiredDiscoveredPets: number;
}

export function getLevelTreasureChest(levelId: number): TreasureChestPoint {
  const zStart = getLevelGateZ(levelId);
  // Placed cleanly on the opposite side from that level's Left/Right Boss!
  const side = levelId % 2 === 1 ? 1 : -1;
  const x = side * (35.0 + ((levelId * 7) % 5) * 1.4);
  const z = zStart - 22.0 - ((levelId * 13) % 8);
  const secretType: TreasureChestPoint['secretType'] =
    levelId % 5 === 0 ? 'ancient_shrine' : levelId % 3 === 0 ? 'crystal_cache' : 'hidden_chest';
  return {
    id: `chest_l${levelId}`,
    levelId,
    x: Math.round(x * 10) / 10,
    z: Math.round(z * 10) / 10,
    secretType,
    requiredDiscoveredPets: levelId >= 25 ? Math.min(20, Math.floor(levelId / 5)) : 0,
  };
}

export interface NestLayoutPoint {
  rarityIndex: number; // 0..6 (Common -> Divine)
  x: number;
  z: number;
}

export interface ArenaObstacle {
  id: string;
  levelId: number;
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  kind: 'hedge' | 'wall_block' | 'pillar' | 'hazard';
}

function seededNoise(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

// Physical gate Z position marking entrance to `levelId` (Gate 1 open at z=+10; Gate 2 at z=-34 ... Gate 50 at z=-2146)
export function getLevelGateZ(levelId: number): number {
  return SAFE_ZONE_Z - (levelId - 1) * LEVEL_LENGTH;
}

// Returns 0 for Start Safe Area, 1..50 for active Level, 51 for Finish Sanctuary, 52 for Final Boss Sanctum
export function getLevelAtZ(z: number): number {
  if (z >= SAFE_ZONE_Z) return 0;
  if (z < FINAL_BOSS_GATE_Z) return 52;
  if (z < FINISH_START_Z) return 51;
  const idx = Math.floor((SAFE_ZONE_Z - z) / LEVEL_LENGTH) + 1;
  return Math.max(1, Math.min(TOTAL_LEVELS, idx));
}

export function groundHeightAt(_x: number, _z: number): number {
  return 0;
}

// Exact Sleeping Boss Nest Throne Position for every Level 1..50 — Arranged alternating LEFT (-28) and RIGHT (+28)!
export function getLevelBossHome(levelId: number): { x: number; z: number } {
  const zStart = getLevelGateZ(levelId);
  const side = levelId % 2 === 1 ? -1 : 1; // Odd levels on LEFT (-28), Even levels on RIGHT (+28)!
  return { x: side * 28.0, z: zStart - 30.0 };
}

// Exactly 7 Egg Display Nests positioned in a dramatic crescent arc right in front of each Left/Right Sleeping Boss!
// Order across the crescent:
//   Outer flanks = Common & Uncommon, mid = Rare & Epic, inner = Mystical & Legendary, Center-front (closest to Boss) = Divine!
export function getLevelEggNests(levelId: number): NestLayoutPoint[] {
  const boss = getLevelBossHome(levelId);
  const arcSpec: { rarityIndex: number; dx: number; dz: number }[] = [
    { rarityIndex: 0, dx: -14.5, dz: 10.6 }, // Common
    { rarityIndex: 1, dx: 14.5, dz: 10.6 },  // Uncommon
    { rarityIndex: 2, dx: -9.8, dz: 9.0 },   // Rare
    { rarityIndex: 3, dx: 9.8, dz: 9.0 },    // Epic
    { rarityIndex: 4, dx: -5.0, dz: 7.6 },   // Mystical
    { rarityIndex: 5, dx: 5.0, dz: 7.6 },    // Legendary
    { rarityIndex: 6, dx: 0.0, dz: 6.4 },    // Divine (closest to the sleeping boss!)
  ];

  return arcSpec.map((item) => ({
    rarityIndex: item.rarityIndex,
    x: Math.round(Math.max(-46.5, Math.min(46.5, boss.x + item.dx)) * 10) / 10,
    z: Math.round((boss.z + item.dz) * 10) / 10,
  }));
}

// Tactical blocky obstacles spread cleanly across the broad 108m arena (never overlapping Left/Right Bosses or 7-Egg Arcs!)
export function getLevelObstacles(levelId: number): ArenaObstacle[] {
  const zStart = getLevelGateZ(levelId);
  const boss = getLevelBossHome(levelId);
  const obs: ArenaObstacle[] = [];
  const count = levelId <= 3 ? 3 : Math.min(5, 3 + Math.floor(levelId / 14));

  for (let i = 0; i < count; i++) {
    const spread = -38 + (i / Math.max(1, count - 1)) * 76;
    const jitterX = (seededNoise(levelId * 53 + i * 19) - 0.5) * 4.0;
    const z = zStart - 8.0 - (i % 2) * 5.0 - seededNoise(levelId * 41 + i * 7) * 1.4;
    const x = Math.round(Math.max(-44.0, Math.min(44.0, spread + jitterX)) * 10) / 10;
    // Keep approach directly in front of the Boss throne clean
    if (Math.abs(x - boss.x) < 6.0 && Math.abs(z - boss.z) < 12.0) continue;
    const isTall = levelId >= 7 && i % 2 === 1;
    const w = isTall ? 4.2 : 5.6;
    const h = isTall ? 4.2 : 1.75; // 1.75m hedges are jumpable; 4.2m pillars force weaving!
    const d = isTall ? 2.8 : 2.6;
    obs.push({
      id: `obs_l${levelId}_${i}`,
      levelId,
      x,
      z: Math.round(z * 10) / 10,
      w,
      h,
      d,
      kind: isTall ? (levelId >= 21 ? 'hazard' : 'pillar') : levelId <= 10 ? 'hedge' : 'wall_block',
    });
  }

  return obs;
}

// Base platform dimensions & freeform egg planting bounds inside each personal start base
export function getBaseDimensions(baseLevel = 1): { width: number; depth: number } {
  return {
    width: 13.4 + Math.min(2.0, (Math.max(1, baseLevel) - 1) * 0.22),
    depth: 13.8 + Math.min(2.0, (Math.max(1, baseLevel) - 1) * 0.22),
  };
}

export function getBaseBounds(baseIndex: number, baseLevel = 1): {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  const base = BASE_ANCHORS[baseIndex] ?? BASE_ANCHORS[0];
  const { width, depth } = getBaseDimensions(baseLevel);
  const inset = 1.05;
  const halfW = width / 2 - inset;
  const halfD = depth / 2 - inset;
  return {
    cx: base.x,
    cz: base.z,
    halfW,
    halfD,
    minX: base.x - halfW,
    maxX: base.x + halfW,
    minZ: base.z - halfD,
    maxZ: base.z + halfD,
  };
}

export function isInsideBase(x: number, z: number, baseIndex: number, baseLevel = 1, pad = 0.6): boolean {
  const b = getBaseBounds(baseIndex, baseLevel);
  return x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad;
}

export function clampToBase(
  x: number,
  z: number,
  baseIndex: number,
  baseLevel = 1
): { x: number; z: number; localX: number; localZ: number } {
  const b = getBaseBounds(baseIndex, baseLevel);
  const cx = Math.max(b.minX, Math.min(b.maxX, x));
  const cz = Math.max(b.minZ, Math.min(b.maxZ, z));
  return {
    x: Math.round(cx * 100) / 100,
    z: Math.round(cz * 100) / 100,
    localX: Math.round((cx - b.cx) * 100) / 100,
    localZ: Math.round((cz - b.cz) * 100) / 100,
  };
}

// Compact base station world positions inside each of the 3 personal start bases
export function getHatchPadWorldPos(baseIndex: number, slotIndex: number): { x: number; z: number } {
  const base = BASE_ANCHORS[baseIndex] ?? BASE_ANCHORS[0];
  const col = slotIndex % 4;
  const row = Math.floor(slotIndex / 4);
  return {
    x: base.x - 3.75 + col * 2.5,
    z: base.z - 2.4 - row * 2.6,
  };
}

export function getSlotWorldPos(
  baseIndex: number,
  slot: { slotIndex: number; plantedX?: number | null; plantedZ?: number | null }
): { x: number; z: number } {
  const base = BASE_ANCHORS[baseIndex] ?? BASE_ANCHORS[0];
  if (typeof slot.plantedX === 'number' && typeof slot.plantedZ === 'number') {
    return {
      x: base.x + slot.plantedX,
      z: base.z + slot.plantedZ,
    };
  }
  return getHatchPadWorldPos(baseIndex, slot.slotIndex);
}

export function getVaultWorldPos(baseIndex: number): { x: number; z: number } {
  const base = BASE_ANCHORS[baseIndex] ?? BASE_ANCHORS[0];
  return { x: base.x - 4.8, z: base.z + 3.4 };
}

export function getUpgradeKioskWorldPos(baseIndex: number): { x: number; z: number } {
  const base = BASE_ANCHORS[baseIndex] ?? BASE_ANCHORS[0];
  return { x: base.x + 4.8, z: base.z + 3.4 };
}

export function getSecurityGateWorldPos(baseIndex: number): { x: number; z: number } {
  const base = BASE_ANCHORS[baseIndex] ?? BASE_ANCHORS[0];
  return { x: base.x, z: base.z - 7.2 };
}
