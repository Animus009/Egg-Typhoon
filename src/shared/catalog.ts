import {
  EGG_SIZE_CONFIG,
  RARITY_ORDER,
  RARITY_STYLE,
  type EggSize,
  type Rarity,
} from './format.ts';
import type {
  BiomeId,
  BossBodyPlan,
  BossDef,
  EggDef,
  EggPattern,
  EggSilhouette,
  LevelDef,
  LuckyWheelSlice,
  OwnedPet,
  PetDef,
  PetMutation,
  PetSpecies,
  PlayerProfile,
  SpecialEventId,
  TrailDef,
  TreadmillTierDef,
  UpgradeKey,
  WeaponDef,
} from './types.ts';

// ─────────────────────────────────────────────────────────────────────────────
// 1. 50 COMPLETELY UNIQUE SLEEPING BOSSES (1 PER LEVEL, 50 DISTINCT CHASE SPEEDS)
// ─────────────────────────────────────────────────────────────────────────────

interface BossSeed {
  level: number;
  name: string;
  bodyPlan: BossBodyPlan;
  primary: string;
  secondary: string;
  accent: string;
  eye: string;
  pattern: BossDef['pattern'];
  scale: number;
  w: number;
  h: number;
  l: number;
  speed: number;
  detect: number;
  roarHz: number;
  wings?: boolean;
  horns?: boolean;
  crown?: boolean;
  aura?: string;
  move: BossDef['moveStyle'];
  attack: BossDef['attackStyle'];
  note: string;
}

const BOSS_SEEDS: BossSeed[] = [
  // Levels 1-5: Farm Fields (Slow: 7.8 -> 10.6 m/s)
  { level: 1, name: 'Giant Farm Chicken', bodyPlan: 'avian_chicken', primary: '#f8fafc', secondary: '#ef4444', accent: '#f59e0b', eye: '#fbbf24', pattern: 'feathers', scale: 1.55, w: 1.15, h: 1.0, l: 1.15, speed: 7.8, detect: 22, roarHz: 420, wings: true, move: 'waddle', attack: 'peck', note: 'Slow barnyard sentinel' },
  { level: 2, name: 'Angry Rooster', bodyPlan: 'avian_rooster', primary: '#b91c1c', secondary: '#f97316', accent: '#facc15', eye: '#ef4444', pattern: 'feathers', scale: 1.65, w: 1.0, h: 1.22, l: 1.1, speed: 8.4, detect: 24, roarHz: 480, wings: true, crown: true, move: 'waddle', attack: 'peck', note: 'Fierce crested crowing dash' },
  { level: 3, name: 'Giant Fox', bodyPlan: 'canine', primary: '#ea580c', secondary: '#ffedd5', accent: '#7c2d12', eye: '#facc15', pattern: 'fur', scale: 1.6, w: 0.95, h: 1.0, l: 1.32, speed: 9.1, detect: 25, roarHz: 310, move: 'prowl', attack: 'pounce', note: 'Nimble meadow pouncer' },
  { level: 4, name: 'Wild Boar', bodyPlan: 'boar', primary: '#5c4033', secondary: '#d6c7b2', accent: '#27272a', eye: '#ef4444', pattern: 'fur', scale: 1.72, w: 1.25, h: 1.05, l: 1.22, speed: 9.8, detect: 26, roarHz: 185, horns: true, move: 'stomp', attack: 'charge', note: 'Tusked mud charger' },
  { level: 5, name: 'Forest Bear', bodyPlan: 'bear', primary: '#451a03', secondary: '#92400e', accent: '#d97706', eye: '#fbbf24', pattern: 'fur', scale: 1.95, w: 1.28, h: 1.25, l: 1.18, speed: 10.6, detect: 28, roarHz: 140, move: 'stomp', attack: 'slam', note: 'Heavy timber mauler' },

  // Levels 6-10: Emerald Jungle (Medium: 11.5 -> 15.2 m/s)
  { level: 6, name: 'Jungle Tiger', bodyPlan: 'feline', primary: '#f97316', secondary: '#18181b', accent: '#fef3c7', eye: '#fde047', pattern: 'fur', scale: 1.78, w: 1.0, h: 1.05, l: 1.38, speed: 11.5, detect: 29, roarHz: 210, move: 'prowl', attack: 'pounce', note: 'Striped canopy stalker' },
  { level: 7, name: 'Giant Gorilla', bodyPlan: 'gorilla', primary: '#27272a', secondary: '#71717a', accent: '#16a34a', eye: '#ef4444', pattern: 'fur', scale: 2.05, w: 1.42, h: 1.22, l: 1.05, speed: 12.4, detect: 30, roarHz: 130, move: 'stomp', attack: 'slam', note: 'Silverback ground pounder' },
  { level: 8, name: 'Crocodile King', bodyPlan: 'crocodile', primary: '#15803d', secondary: '#bef264', accent: '#facc15', eye: '#facc15', pattern: 'scales', scale: 1.88, w: 1.18, h: 0.78, l: 1.65, speed: 13.3, detect: 31, roarHz: 155, crown: true, move: 'slither', attack: 'charge', note: 'Armored swamp snapper' },
  { level: 9, name: 'Jungle Rhino', bodyPlan: 'rhino', primary: '#52525b', secondary: '#d4d4d8', accent: '#15803d', eye: '#f97316', pattern: 'stone', scale: 2.1, w: 1.28, h: 1.15, l: 1.45, speed: 14.2, detect: 32, roarHz: 125, horns: true, move: 'stomp', attack: 'charge', note: 'Unstoppable horned battering ram' },
  { level: 10, name: 'Ancient Jungle Guardian', bodyPlan: 'golem', primary: '#14532d', secondary: '#4ade80', accent: '#facc15', eye: '#4ade80', pattern: 'stone', scale: 2.28, w: 1.3, h: 1.38, l: 1.05, speed: 15.2, detect: 34, roarHz: 115, crown: true, aura: '#22c55e', move: 'stomp', attack: 'slam', note: 'Moss-bound temple colossus' },

  // Levels 11-15: Scorched Desert (Medium-Fast: 16.2 -> 20.4 m/s)
  { level: 11, name: 'Desert Scorpion', bodyPlan: 'scorpion', primary: '#78350f', secondary: '#f59e0b', accent: '#dc2626', eye: '#ef4444', pattern: 'scales', scale: 1.85, w: 1.32, h: 0.92, l: 1.48, speed: 16.2, detect: 35, roarHz: 280, move: 'prowl', attack: 'sting', note: 'Venomous tail striker' },
  { level: 12, name: 'Sand Wolf', bodyPlan: 'canine', primary: '#d97706', secondary: '#fef3c7', accent: '#92400e', eye: '#38bdf8', pattern: 'fur', scale: 1.78, w: 0.98, h: 1.08, l: 1.36, speed: 17.2, detect: 36, roarHz: 295, move: 'prowl', attack: 'pounce', note: 'Dune wind sprinter' },
  { level: 13, name: 'Giant Cobra', bodyPlan: 'cobra', primary: '#166534', secondary: '#facc15', accent: '#dc2626', eye: '#ef4444', pattern: 'scales', scale: 1.98, w: 1.12, h: 1.45, l: 1.55, speed: 18.2, detect: 37, roarHz: 350, move: 'slither', attack: 'sting', note: 'Hooded hooded fang lunger' },
  { level: 14, name: 'Desert Lion', bodyPlan: 'feline', primary: '#ca8a04', secondary: '#78350f', accent: '#fef08a', eye: '#f97316', pattern: 'fur', scale: 1.96, w: 1.18, h: 1.16, l: 1.38, speed: 19.3, detect: 38, roarHz: 165, crown: true, move: 'prowl', attack: 'pounce', note: 'Sun-maned apex ruler' },
  { level: 15, name: 'Pharaoh Guardian', bodyPlan: 'titan', primary: '#eab308', secondary: '#1d4ed8', accent: '#fef08a', eye: '#38bdf8', pattern: 'royal', scale: 2.32, w: 1.2, h: 1.46, l: 1.0, speed: 20.4, detect: 40, roarHz: 135, crown: true, aura: '#facc15', move: 'hover', attack: 'blast', note: 'Gilded sarcophagus warden' },

  // Levels 16-20: Frozen Tundra (Fast: 21.6 -> 26.6 m/s)
  { level: 16, name: 'Ice Bear', bodyPlan: 'bear', primary: '#e0f2fe', secondary: '#38bdf8', accent: '#0284c7', eye: '#0ea5e9', pattern: 'fur', scale: 2.08, w: 1.32, h: 1.24, l: 1.22, speed: 21.6, detect: 41, roarHz: 145, move: 'stomp', attack: 'slam', note: 'Glacial polar bruiser' },
  { level: 17, name: 'Snow Wolf', bodyPlan: 'canine', primary: '#f1f5f9', secondary: '#7dd3fc', accent: '#0369a1', eye: '#38bdf8', pattern: 'fur', scale: 1.86, w: 1.0, h: 1.12, l: 1.42, speed: 22.8, detect: 42, roarHz: 320, aura: '#7dd3fc', move: 'prowl', attack: 'pounce', note: 'Blizzard alpha hunter' },
  { level: 18, name: 'Frozen Mammoth', bodyPlan: 'mammoth', primary: '#475569', secondary: '#bae6fd', accent: '#f8fafc', eye: '#38bdf8', pattern: 'fur', scale: 2.38, w: 1.4, h: 1.36, l: 1.52, speed: 24.0, detect: 43, roarHz: 105, horns: true, move: 'stomp', attack: 'charge', note: 'Colossal ivory icebreaker' },
  { level: 19, name: 'Ice Golem', bodyPlan: 'golem', primary: '#0ea5e9', secondary: '#e0f2fe', accent: '#38bdf8', eye: '#ffffff', pattern: 'crystal', scale: 2.35, w: 1.36, h: 1.42, l: 1.1, speed: 25.3, detect: 44, roarHz: 120, horns: true, aura: '#38bdf8', move: 'stomp', attack: 'slam', note: 'Permafrost monolith' },
  { level: 20, name: 'Frost Dragon', bodyPlan: 'dragon', primary: '#0284c7', secondary: '#bae6fd', accent: '#e0f2fe', eye: '#fef08a', pattern: 'scales', scale: 2.42, w: 1.25, h: 1.26, l: 1.62, speed: 26.6, detect: 46, roarHz: 160, wings: true, horns: true, aura: '#7dd3fc', move: 'glide', attack: 'blast', note: 'Sub-zero winged sovereign' },

  // Levels 21-25: Volcanic Caldera (Very Fast: 28.0 -> 33.8 m/s)
  { level: 21, name: 'Lava Beast', bodyPlan: 'gorilla', primary: '#292524', secondary: '#ea580c', accent: '#fde047', eye: '#facc15', pattern: 'magma', scale: 2.15, w: 1.38, h: 1.25, l: 1.15, speed: 28.0, detect: 47, roarHz: 130, horns: true, aura: '#f97316', move: 'stomp', attack: 'slam', note: 'Molten crust brute' },
  { level: 22, name: 'Fire Wolf', bodyPlan: 'canine', primary: '#991b1b', secondary: '#f97316', accent: '#fde047', eye: '#fef08a', pattern: 'magma', scale: 1.92, w: 1.0, h: 1.12, l: 1.44, speed: 29.4, detect: 48, roarHz: 290, aura: '#ef4444', move: 'prowl', attack: 'pounce', note: 'Blazing cinder runner' },
  { level: 23, name: 'Magma Golem', bodyPlan: 'golem', primary: '#450a0a', secondary: '#f97316', accent: '#facc15', eye: '#fde047', pattern: 'magma', scale: 2.45, w: 1.42, h: 1.46, l: 1.12, speed: 30.8, detect: 49, roarHz: 108, horns: true, aura: '#ea580c', move: 'stomp', attack: 'slam', note: 'Caldera core juggernaut' },
  { level: 24, name: 'Inferno Rhino', bodyPlan: 'rhino', primary: '#3f1d1d', secondary: '#ef4444', accent: '#facc15', eye: '#fde047', pattern: 'magma', scale: 2.25, w: 1.32, h: 1.18, l: 1.52, speed: 32.3, detect: 50, roarHz: 118, horns: true, aura: '#f97316', move: 'stomp', attack: 'charge', note: 'Flaming obsidian charger' },
  { level: 25, name: 'Volcano Dragon', bodyPlan: 'dragon', primary: '#7f1d1d', secondary: '#f97316', accent: '#facc15', eye: '#fef08a', pattern: 'magma', scale: 2.55, w: 1.3, h: 1.32, l: 1.7, speed: 33.8, detect: 52, roarHz: 142, wings: true, horns: true, crown: true, aura: '#ef4444', move: 'glide', attack: 'blast', note: 'Eruption-forged wyrm' },

  // Levels 26-30: Abyssal Ocean (Fast & Aggressive: 35.4 -> 42.0 m/s)
  { level: 26, name: 'Giant Shark', bodyPlan: 'shark', primary: '#334155', secondary: '#e2e8f0', accent: '#06b6d4', eye: '#ef4444', pattern: 'scales', scale: 2.2, w: 1.05, h: 1.05, l: 1.85, speed: 35.4, detect: 53, roarHz: 165, move: 'glide', attack: 'charge', note: 'Razor-fin abyssal striker' },
  { level: 27, name: 'Sea Serpent', bodyPlan: 'cobra', primary: '#0f766e', secondary: '#2dd4bf', accent: '#facc15', eye: '#fef08a', pattern: 'scales', scale: 2.22, w: 1.05, h: 1.5, l: 1.8, speed: 37.0, detect: 54, roarHz: 245, horns: true, aura: '#14b8a6', move: 'slither', attack: 'sting', note: 'Tidal coiling hydra' },
  { level: 28, name: 'Kraken Guardian', bodyPlan: 'kraken', primary: '#581c87', secondary: '#22d3ee', accent: '#f472b6', eye: '#facc15', pattern: 'scales', scale: 2.38, w: 1.48, h: 1.38, l: 1.48, speed: 38.6, detect: 56, roarHz: 122, crown: true, aura: '#a855f7', move: 'hover', attack: 'slam', note: 'Tentacled trench overlord' },
  { level: 29, name: 'Deep Sea Monster', bodyPlan: 'crocodile', primary: '#083344', secondary: '#06b6d4', accent: '#a3e635', eye: '#a3e635', pattern: 'scales', scale: 2.32, w: 1.32, h: 1.02, l: 1.72, speed: 40.3, detect: 57, roarHz: 132, horns: true, aura: '#06b6d4', move: 'slither', attack: 'charge', note: 'Bioluminescent trench terror' },
  { level: 30, name: 'Ocean Leviathan', bodyPlan: 'dragon', primary: '#0e7490', secondary: '#67e8f9', accent: '#facc15', eye: '#fef08a', pattern: 'scales', scale: 2.62, w: 1.32, h: 1.35, l: 1.82, speed: 42.0, detect: 59, roarHz: 112, wings: true, crown: true, aura: '#22d3ee', move: 'glide', attack: 'blast', note: 'Sovereign of the deep reef' },

  // Levels 31-35: Crystal Caverns (Extremely Fast: 43.8 -> 51.2 m/s)
  { level: 31, name: 'Crystal Golem', bodyPlan: 'golem', primary: '#7e22ce', secondary: '#e879f9', accent: '#f0abfc', eye: '#ffffff', pattern: 'crystal', scale: 2.42, w: 1.38, h: 1.44, l: 1.12, speed: 43.8, detect: 60, roarHz: 260, horns: true, aura: '#d946ef', move: 'stomp', attack: 'slam', note: 'Faceted amethyst sentinel' },
  { level: 32, name: 'Crystal Panther', bodyPlan: 'feline', primary: '#4c1d95', secondary: '#38bdf8', accent: '#e879f9', eye: '#67e8f9', pattern: 'crystal', scale: 2.02, w: 1.02, h: 1.1, l: 1.48, speed: 45.6, detect: 61, roarHz: 330, aura: '#38bdf8', move: 'prowl', attack: 'pounce', note: 'Prism-speed shadow feline' },
  { level: 33, name: 'Diamond Beast', bodyPlan: 'bear', primary: '#67e8f9', secondary: '#f8fafc', accent: '#38bdf8', eye: '#f43f5e', pattern: 'crystal', scale: 2.35, w: 1.38, h: 1.32, l: 1.28, speed: 47.4, detect: 62, roarHz: 215, horns: true, aura: '#67e8f9', move: 'stomp', attack: 'slam', note: 'Refractive diamond mauler' },
  { level: 34, name: 'Neon Guardian', bodyPlan: 'titan', primary: '#0f172a', secondary: '#22d3ee', accent: '#ec4899', eye: '#ec4899', pattern: 'crystal', scale: 2.48, w: 1.25, h: 1.52, l: 1.05, speed: 49.3, detect: 64, roarHz: 295, crown: true, aura: '#ec4899', move: 'hover', attack: 'blast', note: 'Cyber-crystal pulse warden' },
  { level: 35, name: 'Crystal Dragon', bodyPlan: 'dragon', primary: '#a21caf', secondary: '#67e8f9', accent: '#f5d0fe', eye: '#ffffff', pattern: 'crystal', scale: 2.66, w: 1.32, h: 1.36, l: 1.76, speed: 51.2, detect: 66, roarHz: 225, wings: true, horns: true, crown: true, aura: '#e879f9', move: 'glide', attack: 'blast', note: 'Prismatic cavern emperor' },

  // Levels 36-40: Stormy Sky (Very Fast + Storm Surges: 53.2 -> 61.4 m/s)
  { level: 36, name: 'Sky Eagle', bodyPlan: 'avian_rooster', primary: '#f8fafc', secondary: '#38bdf8', accent: '#facc15', eye: '#facc15', pattern: 'feathers', scale: 2.18, w: 1.35, h: 1.35, l: 1.28, speed: 53.2, detect: 67, roarHz: 510, wings: true, crown: true, aura: '#bae6fd', move: 'glide', attack: 'peck', note: 'Stratosphere dive raptor' },
  { level: 37, name: 'Cloud Giant', bodyPlan: 'golem', primary: '#e2e8f0', secondary: '#93c5fd', accent: '#facc15', eye: '#38bdf8', pattern: 'stone', scale: 2.65, w: 1.52, h: 1.58, l: 1.22, speed: 55.2, detect: 68, roarHz: 118, crown: true, aura: '#93c5fd', move: 'hover', attack: 'slam', note: 'Cumulus tempest titan' },
  { level: 38, name: 'Storm Wolf', bodyPlan: 'canine', primary: '#1e3a8a', secondary: '#facc15', accent: '#60a5fa', eye: '#fef08a', pattern: 'fur', scale: 2.08, w: 1.05, h: 1.18, l: 1.5, speed: 57.2, detect: 70, roarHz: 340, aura: '#facc15', move: 'prowl', attack: 'pounce', note: 'Lightning-stride wolf' },
  { level: 39, name: 'Thunder Titan', bodyPlan: 'titan', primary: '#1e1b4b', secondary: '#fde047', accent: '#38bdf8', eye: '#fde047', pattern: 'royal', scale: 2.68, w: 1.38, h: 1.62, l: 1.12, speed: 59.3, detect: 71, roarHz: 105, horns: true, crown: true, aura: '#fde047', move: 'hover', attack: 'blast', note: 'Arc-lightning colossus' },
  { level: 40, name: 'Celestial Guardian', bodyPlan: 'titan', primary: '#fef9c3', secondary: '#38bdf8', accent: '#f59e0b', eye: '#ffffff', pattern: 'royal', scale: 2.75, w: 1.34, h: 1.66, l: 1.15, speed: 61.4, detect: 73, roarHz: 195, wings: true, crown: true, aura: '#fef08a', move: 'hover', attack: 'blast', note: 'Haloed sky sanctuary seraph' },

  // Levels 41-45: Alien Cosmos (Extremely Fast: 63.6 -> 72.8 m/s)
  { level: 41, name: 'Alien Hunter', bodyPlan: 'scorpion', primary: '#064e3b', secondary: '#4ade80', accent: '#a855f7', eye: '#4ade80', pattern: 'cosmic', scale: 2.2, w: 1.25, h: 1.18, l: 1.55, speed: 63.6, detect: 74, roarHz: 410, aura: '#4ade80', move: 'prowl', attack: 'sting', note: 'Xenomorph plasma stalker' },
  { level: 42, name: 'Space Predator', bodyPlan: 'feline', primary: '#1e1b4b', secondary: '#ec4899', accent: '#22d3ee', eye: '#22d3ee', pattern: 'cosmic', scale: 2.24, w: 1.12, h: 1.2, l: 1.56, speed: 65.8, detect: 76, roarHz: 365, horns: true, aura: '#ec4899', move: 'prowl', attack: 'pounce', note: 'Warp-claw nebula hunter' },
  { level: 43, name: 'Meteor Beast', bodyPlan: 'rhino', primary: '#27272a', secondary: '#f97316', accent: '#c084fc', eye: '#f97316', pattern: 'magma', scale: 2.52, w: 1.42, h: 1.32, l: 1.62, speed: 68.1, detect: 77, roarHz: 112, horns: true, aura: '#c084fc', move: 'stomp', attack: 'charge', note: 'Orbital asteroid ram' },
  { level: 44, name: 'Galactic Guardian', bodyPlan: 'titan', primary: '#312e81', secondary: '#38bdf8', accent: '#f472b6', eye: '#67e8f9', pattern: 'cosmic', scale: 2.78, w: 1.38, h: 1.68, l: 1.18, speed: 70.4, detect: 79, roarHz: 155, wings: true, crown: true, aura: '#6366f1', move: 'hover', attack: 'blast', note: 'Starlight bastion keeper' },
  { level: 45, name: 'Black Hole Monster', bodyPlan: 'cosmic_void', primary: '#020617', secondary: '#9333ea', accent: '#f43f5e', eye: '#f43f5e', pattern: 'cosmic', scale: 2.85, w: 1.55, h: 1.55, l: 1.55, speed: 72.8, detect: 81, roarHz: 88, aura: '#9333ea', move: 'hover', attack: 'blast', note: 'Gravity-well singularity entity' },

  // Levels 46-50: Eternal Sanctuary (Legendary Difficulty: 75.5 -> 91.0 m/s)
  { level: 46, name: 'Ancient Dragon', bodyPlan: 'dragon', primary: '#78350f', secondary: '#facc15', accent: '#ef4444', eye: '#fde047', pattern: 'royal', scale: 2.85, w: 1.38, h: 1.44, l: 1.88, speed: 75.5, detect: 83, roarHz: 120, wings: true, horns: true, crown: true, aura: '#f59e0b', move: 'glide', attack: 'blast', note: 'Millennia-old gilded wyrm' },
  { level: 47, name: 'Shadow Demon', bodyPlan: 'titan', primary: '#09090b', secondary: '#dc2626', accent: '#9333ea', eye: '#ef4444', pattern: 'magma', scale: 2.82, w: 1.42, h: 1.66, l: 1.24, speed: 78.5, detect: 85, roarHz: 96, wings: true, horns: true, aura: '#dc2626', move: 'hover', attack: 'slam', note: 'Abyssal eclipse warlord' },
  { level: 48, name: 'Rainbow Titan', bodyPlan: 'golem', primary: '#ec4899', secondary: '#38bdf8', accent: '#facc15', eye: '#ffffff', pattern: 'crystal', scale: 2.92, w: 1.5, h: 1.72, l: 1.26, speed: 82.0, detect: 87, roarHz: 185, crown: true, aura: '#f472b6', move: 'stomp', attack: 'blast', note: 'Chromatic prism sovereign' },
  { level: 49, name: 'Time Guardian', bodyPlan: 'cosmic_void', primary: '#0f172a', secondary: '#14b8a6', accent: '#facc15', eye: '#fef08a', pattern: 'royal', scale: 2.96, w: 1.48, h: 1.74, l: 1.38, speed: 86.0, detect: 90, roarHz: 140, wings: true, crown: true, aura: '#14b8a6', move: 'hover', attack: 'blast', note: 'Chronos ring keeper' },
  { level: 50, name: 'Eternal Egg Guardian', bodyPlan: 'dragon', primary: '#eab308', secondary: '#fef08a', accent: '#14b8a6', eye: '#ffffff', pattern: 'royal', scale: 3.15, w: 1.46, h: 1.62, l: 1.98, speed: 91.0, detect: 95, roarHz: 92, wings: true, horns: true, crown: true, aura: '#facc15', move: 'glide', attack: 'blast', note: 'Final supreme sovereign of the 50-level arena' },
];

// Progressive Massive Boss Scale Curve (Player height = ~2.0m):
//   Lv 1-5:   2.1x -> 3.0x player height
//   Lv 6-10:  3.6x -> 5.2x
//   Lv 11-15: 6.0x -> 8.2x
//   Lv 16-20: 9.0x -> 11.8x
//   Lv 21-25: 12.6x -> 15.6x
//   Lv 26-30: 16.5x -> 19.8x
//   Lv 31-35: 21.0x -> 24.5x
//   Lv 36-40: 25.5x -> 29.0x
//   Lv 41-45: 30.2x -> 34.5x
//   Lv 46-50: 35.8x -> 39.5x (towering colossal titans!)
export function getProgressiveBossScale(level: number): number {
  const lv = Math.max(1, Math.min(50, level));
  if (lv <= 5) return Number((2.1 + (lv - 1) * 0.225).toFixed(2));
  if (lv <= 10) return Number((3.6 + (lv - 6) * 0.4).toFixed(2));
  if (lv <= 15) return Number((6.0 + (lv - 11) * 0.55).toFixed(2));
  if (lv <= 20) return Number((9.0 + (lv - 16) * 0.7).toFixed(2));
  if (lv <= 25) return Number((12.6 + (lv - 21) * 0.75).toFixed(2));
  if (lv <= 30) return Number((16.5 + (lv - 26) * 0.82).toFixed(2));
  if (lv <= 35) return Number((21.0 + (lv - 31) * 0.88).toFixed(2));
  if (lv <= 40) return Number((25.5 + (lv - 36) * 0.88).toFixed(2));
  if (lv <= 45) return Number((30.2 + (lv - 41) * 1.08).toFixed(2));
  return Number((35.8 + (lv - 46) * 0.925).toFixed(2));
}

export const BOSSES: BossDef[] = BOSS_SEEDS.map((s) => ({
  id: `boss_${s.level}`,
  levelId: s.level,
  name: s.name,
  bodyPlan: s.bodyPlan,
  primaryColor: s.primary,
  secondaryColor: s.secondary,
  accentColor: s.accent,
  eyeColor: s.eye,
  pattern: s.pattern,
  scale: getProgressiveBossScale(s.level),
  widthMod: s.w,
  heightMod: s.h,
  lengthMod: s.l,
  // Balanced, exciting pursuit speed curve: Lv.1 (8.2 m/s) is thrilling & escapable for new players,
  // scaling smoothly across Lv.2..50 up to ~126 m/s for upgraded speed runners.
  chaseSpeed:
    s.level <= 5
      ? Number((8.2 + (s.level - 1) * 1.5).toFixed(1))
      : Math.round((s.speed * 1.38 + 0.4) * 10) / 10,
  detectRange: s.detect,
  roarPitchHz: s.roarHz,
  snorePitchHz: Math.max(60, Math.round(s.roarHz * 0.34)),
  hasWings: Boolean(s.wings),
  hasHorns: Boolean(s.horns),
  hasCrown: Boolean(s.crown),
  hasAuraRing: Boolean(s.aura),
  auraColor: s.aura ?? s.accent,
  moveStyle: s.move,
  attackStyle: s.attack,
  specialNote: s.note,
}));

export const BOSS_MAP: Record<string, BossDef> = Object.fromEntries(BOSSES.map((b) => [b.id, b]));
export function getBossDef(levelId: number): BossDef {
  return BOSSES[Math.max(0, Math.min(BOSSES.length - 1, levelId - 1))];
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. 50 SEQUENTIAL LEVEL ATMOSPHERES ACROSS 10 GRADUALLY TRANSITIONING BIOMES
// ─────────────────────────────────────────────────────────────────────────────

interface BiomeSpec {
  tierIndex: number;
  biome: BiomeId;
  tierName: string;
  floorPrimary: string;
  floorSecondary: string;
  wallTint: string;
  wallCap: string;
  accent: string;
  skyTop: string;
  skyHorizon: string;
  fog: string;
  sunColor: string;
  sunInt: number;
  hemiSky: string;
  hemiGround: string;
  particleColor: string;
  particleMode: LevelDef['particleMode'];
  ambientHz: number;
  names: [string, string, string, string, string];
}

const BIOME_SPECS: BiomeSpec[] = [
  {
    tierIndex: 1, biome: 'farm', tierName: 'Farm Fields',
    floorPrimary: '#22c55e', floorSecondary: '#16a34a', wallTint: '#9c663b', wallCap: '#22c55e', accent: '#facc15',
    skyTop: '#2563eb', skyHorizon: '#bae6fd', fog: '#bae6fd', sunColor: '#fffbeb', sunInt: 1.65, hemiSky: '#bae6fd', hemiGround: '#4d7c0f',
    particleColor: '#fef08a', particleMode: 'pollen', ambientHz: 220,
    names: ['Sunny Barnyard', 'Rooster Courtyard', 'Foxglove Pastures', 'Boar Mudlands', 'Timber Bear Clearing'],
  },
  {
    tierIndex: 2, biome: 'jungle', tierName: 'Emerald Jungle',
    floorPrimary: '#15803d', floorSecondary: '#166534', wallTint: '#6d4c2f', wallCap: '#16a34a', accent: '#4ade80',
    skyTop: '#0369a1', skyHorizon: '#86efac', fog: '#86efac', sunColor: '#fef3c7', sunInt: 1.5, hemiSky: '#7dd3fc', hemiGround: '#14532d',
    particleColor: '#4ade80', particleMode: 'leaves', ambientHz: 235,
    names: ['Tiger Bamboo Trail', 'Gorilla Canopy', 'Crocodile Marsh', 'Rhino Vine Pass', 'Ancient Jungle Temple'],
  },
  {
    tierIndex: 3, biome: 'desert', tierName: 'Scorched Desert',
    floorPrimary: '#eab308', floorSecondary: '#ca8a04', wallTint: '#b45309', wallCap: '#fde047', accent: '#f97316',
    skyTop: '#0284c7', skyHorizon: '#fde68a', fog: '#fde68a', sunColor: '#fff7ed', sunInt: 1.85, hemiSky: '#fed7aa', hemiGround: '#92400e',
    particleColor: '#fde68a', particleMode: 'sand', ambientHz: 196,
    names: ['Scorpion Dunes', 'Sand Wolf Gulch', 'Cobra Oasis', 'Lion Canyon', 'Pharaoh Pyramid Court'],
  },
  {
    tierIndex: 4, biome: 'tundra', tierName: 'Frozen Tundra',
    floorPrimary: '#bae6fd', floorSecondary: '#7dd3fc', wallTint: '#475569', wallCap: '#e0f2fe', accent: '#38bdf8',
    skyTop: '#1d4ed8', skyHorizon: '#e0f2fe', fog: '#dbeafe', sunColor: '#f0f9ff', sunInt: 1.55, hemiSky: '#bae6fd', hemiGround: '#334155',
    particleColor: '#ffffff', particleMode: 'snow', ambientHz: 262,
    names: ['Ice Bear Drift', 'Snow Wolf Ridge', 'Mammoth Glacier', 'Ice Golem Crevasse', 'Frost Dragon Peak'],
  },
  {
    tierIndex: 5, biome: 'volcano', tierName: 'Volcanic Caldera',
    floorPrimary: '#44403c', floorSecondary: '#292524', wallTint: '#450a0a', wallCap: '#f97316', accent: '#ef4444',
    skyTop: '#450a0a', skyHorizon: '#ea580c', fog: '#9a3412', sunColor: '#fed7aa', sunInt: 1.6, hemiSky: '#fdba74', hemiGround: '#7c2d12',
    particleColor: '#fb923c', particleMode: 'embers', ambientHz: 146,
    names: ['Lava Beast Rim', 'Fire Wolf Vent', 'Magma Golem Bridge', 'Inferno Rhino Pit', 'Volcano Dragon Caldera'],
  },
  {
    tierIndex: 6, biome: 'ocean', tierName: 'Abyssal Ocean',
    floorPrimary: '#0d9488', floorSecondary: '#0f766e', wallTint: '#164e63', wallCap: '#2dd4bf', accent: '#22d3ee',
    skyTop: '#0c4a6e', skyHorizon: '#22d3ee', fog: '#155e75', sunColor: '#cffafe', sunInt: 1.45, hemiSky: '#67e8f9', hemiGround: '#083344',
    particleColor: '#a5f3fc', particleMode: 'bubbles', ambientHz: 185,
    names: ['Shark Reef Trench', 'Serpent Kelp Hall', 'Kraken Coral Spire', 'Deep Sea Abyss', 'Leviathan Throne'],
  },
  {
    tierIndex: 7, biome: 'crystal', tierName: 'Crystal Caverns',
    floorPrimary: '#6d28d9', floorSecondary: '#4c1d95', wallTint: '#3b0764', wallCap: '#e879f9', accent: '#f0abfc',
    skyTop: '#2e1065', skyHorizon: '#a855f7', fog: '#581c87', sunColor: '#f5d0fe', sunInt: 1.55, hemiSky: '#e879f9', hemiGround: '#3b0764',
    particleColor: '#f0abfc', particleMode: 'sparkles', ambientHz: 311,
    names: ['Amethyst Golem Hall', 'Panther Prism Walk', 'Diamond Beast Vault', 'Neon Pulse Corridor', 'Crystal Dragon Spire'],
  },
  {
    tierIndex: 8, biome: 'sky', tierName: 'Stormy Sky',
    floorPrimary: '#cbd5e1', floorSecondary: '#94a3b8', wallTint: '#334155', wallCap: '#38bdf8', accent: '#fde047',
    skyTop: '#1e3a8a', skyHorizon: '#93c5fd', fog: '#93c5fd', sunColor: '#fef9c3', sunInt: 1.7, hemiSky: '#dbeafe', hemiGround: '#475569',
    particleColor: '#e0f2fe', particleMode: 'rain', ambientHz: 277,
    names: ['Sky Eagle Roost', 'Cloud Giant Causeway', 'Storm Wolf Deck', 'Thunder Titan Arch', 'Celestial Sky Citadel'],
  },
  {
    tierIndex: 9, biome: 'cosmos', tierName: 'Alien Cosmos',
    floorPrimary: '#1e1b4b', floorSecondary: '#312e81', wallTint: '#17153b', wallCap: '#4ade80', accent: '#22d3ee',
    skyTop: '#020617', skyHorizon: '#312e81', fog: '#1e1b4b', sunColor: '#a5f3fc', sunInt: 1.5, hemiSky: '#818cf8', hemiGround: '#0f172a',
    particleColor: '#67e8f9', particleMode: 'stars', ambientHz: 207,
    names: ['Alien Hunter Crater', 'Predator Nebula', 'Meteor Beast Belt', 'Galactic Citadel', 'Black Hole Horizon'],
  },
  {
    tierIndex: 10, biome: 'eternal', tierName: 'Eternal Sanctuary',
    floorPrimary: '#b45309', floorSecondary: '#78350f', wallTint: '#1c1917', wallCap: '#facc15', accent: '#fef08a',
    skyTop: '#09090b', skyHorizon: '#d97706', fog: '#451a03', sunColor: '#fef08a', sunInt: 1.85, hemiSky: '#fde047', hemiGround: '#292524',
    particleColor: '#fef08a', particleMode: 'gold', ambientHz: 174,
    names: ['Ancient Dragon Gate', 'Shadow Demon Bastion', 'Rainbow Titan Court', 'Time Guardian Nexus', 'Eternal Egg Sanctum'],
  },
];

export const LEVELS: LevelDef[] = Array.from({ length: 50 }, (_, idx) => {
  const id = idx + 1;
  const spec = BIOME_SPECS[Math.floor(idx / 5)];
  const sub = idx % 5;
  const boss = BOSSES[idx];

  // Exponential gate unlock costs aligned with Million -> Billion -> Trillion -> Quintillion pet economy
  const unlockCost =
    id === 1
      ? 0
      : Math.round(250 * Math.pow(2.42, id - 2));

  // Progressive Running Speed requirement (players must upgrade Speed & Treadmill to open later gates)
  const requiredSpeedLevel =
    id === 1 ? 0 : Math.min(48, Math.max(1, Math.floor((id - 1) * 0.92)));

  return {
    id,
    tierIndex: spec.tierIndex,
    biome: spec.biome,
    tierName: spec.tierName,
    name: spec.names[sub],
    bossId: boss.id,
    unlockCost,
    requiredSpeedLevel,
    floorPrimary: spec.floorPrimary,
    floorSecondary: spec.floorSecondary,
    wallTint: spec.wallTint,
    wallCapColor: spec.wallCap,
    accentColor: spec.accent,
    skyTop: spec.skyTop,
    skyHorizon: spec.skyHorizon,
    fogColor: spec.fog,
    sunColor: spec.sunColor,
    sunIntensity: spec.sunInt,
    hemiSky: spec.hemiSky,
    hemiGround: spec.hemiGround,
    particleColor: spec.particleColor,
    particleMode: spec.particleMode,
    ambientHz: spec.ambientHz,
    challengeNote: `Sleeping Boss: ${boss.name} (${boss.chaseSpeed} m/s) · ${boss.specialNote}`,
  };
});

export function getLevelDef(levelId: number): LevelDef {
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, levelId - 1))];
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. EXACTLY 350 UNIQUE PETS & 350 UNIQUE EGGS (7 PER LEVEL × 50 LEVELS)
// ─────────────────────────────────────────────────────────────────────────────

interface PetEntrySeed {
  name: string;
  species: PetSpecies;
  primary: string;
  secondary: string;
  accent: string;
  feature: PetDef['featureTag'];
}

// Level 1 matches the exact prompt showcase!
const LEVEL_1_PETS: PetEntrySeed[] = [
  { name: 'Farm Chick', species: 'chick', primary: '#fde047', secondary: '#f59e0b', accent: '#ffffff', feature: 'none' },
  { name: 'Brown Hen', species: 'hen', primary: '#92400e', secondary: '#d97706', accent: '#ef4444', feature: 'none' },
  { name: 'Golden Rooster', species: 'rooster', primary: '#facc15', secondary: '#ef4444', accent: '#fef08a', feature: 'crown' },
  { name: 'Farm Fox', species: 'fox', primary: '#ea580c', secondary: '#ffedd5', accent: '#7c2d12', feature: 'tail_ring' },
  { name: 'Giant Sheep', species: 'sheep', primary: '#f8fafc', secondary: '#cbd5e1', accent: '#64748b', feature: 'halo' },
  { name: 'Golden Cow', species: 'cow', primary: '#eab308', secondary: '#fef08a', accent: '#78350f', feature: 'horns' },
  { name: 'Royal Farm Dragon', species: 'dragon', primary: '#16a34a', secondary: '#facc15', accent: '#fef08a', feature: 'wings' },
];

// Curated unique level prefixes (Levels 2..50) + 7 biome-tailored creature lineages per biome
// guaranteeing all 350 pet names & 350 egg names are 100% unique and visually distinct!
const LEVEL_PREFIXES: string[] = [
  'Farm', // L1 (uses LEVEL_1_PETS directly)
  'Rooster', 'Meadow', 'Mudland', 'Timber',
  'Bamboo', 'Canopy', 'Swamp', 'Vine', 'Temple',
  'Dune', 'Mirage', 'Oasis', 'Canyon', 'Pharaoh',
  'Frost', 'Blizzard', 'Glacier', 'Permafrost', 'Aurora',
  'Cinder', 'Ember', 'Magma', 'Obsidian', 'Caldera',
  'Reef', 'Tidal', 'Coral', 'Abyssal', 'Leviathan',
  'Amethyst', 'Prism', 'Diamond', 'Neon', 'Crystal',
  'Breeze', 'Cumulus', 'Tempest', 'Thunder', 'Celestial',
  'Xeno', 'Nebula', 'Meteor', 'Galactic', 'Singularity',
  'Ancient', 'Eclipse', 'Chromatic', 'Chronos', 'Eternal',
];

const BIOME_PET_LINEAGES: Record<
  BiomeId,
  Array<{
    noun: string;
    species: PetSpecies;
    primary: string;
    secondary: string;
    accent: string;
    feature: PetDef['featureTag'];
  }>
> = {
  farm: [
    { noun: 'Duckling', species: 'chick', primary: '#fef08a', secondary: '#fb923c', accent: '#ffffff', feature: 'none' },
    { noun: 'Bantam', species: 'hen', primary: '#b45309', secondary: '#fde68a', accent: '#dc2626', feature: 'none' },
    { noun: 'Spurwing', species: 'rooster', primary: '#dc2626', secondary: '#facc15', accent: '#fef08a', feature: 'crown' },
    { noun: 'Bristleboar', species: 'boar', primary: '#78350f', secondary: '#d6d3d1', accent: '#f59e0b', feature: 'horns' },
    { noun: 'Woolram', species: 'sheep', primary: '#f1f5f9', secondary: '#94a3b8', accent: '#a855f7', feature: 'horns' },
    { noun: 'Grizzly', species: 'bear', primary: '#451a03', secondary: '#d97706', accent: '#facc15', feature: 'crown' },
    { noun: 'Harvest Wyrm', species: 'dragon', primary: '#15803d', secondary: '#facc15', accent: '#fef08a', feature: 'wings' },
  ],
  jungle: [
    { noun: 'Parrotlet', species: 'chick', primary: '#22c55e', secondary: '#facc15', accent: '#ef4444', feature: 'wings' },
    { noun: 'Vinefox', species: 'fox', primary: '#16a34a', secondary: '#fef08a', accent: '#15803d', feature: 'tail_ring' },
    { noun: 'Snapjaw', species: 'croc', primary: '#15803d', secondary: '#bef264', accent: '#facc15', feature: 'none' },
    { noun: 'Stripetiger', species: 'tiger', primary: '#f97316', secondary: '#18181b', accent: '#fef3c7', feature: 'tail_ring' },
    { noun: 'Silverback', species: 'gorilla', primary: '#27272a', secondary: '#94a3b8', accent: '#4ade80', feature: 'halo' },
    { noun: 'Hornrhino', species: 'rhino', primary: '#52525b', secondary: '#e4e4e7', accent: '#22c55e', feature: 'horns' },
    { noun: 'Emerald Idol', species: 'guardian', primary: '#14532d', secondary: '#4ade80', accent: '#facc15', feature: 'crown' },
  ],
  desert: [
    { noun: 'Fennec', species: 'fox', primary: '#fde68a', secondary: '#d97706', accent: '#ffffff', feature: 'none' },
    { noun: 'Sandsting', species: 'scorpion', primary: '#92400e', secondary: '#f59e0b', accent: '#dc2626', feature: 'tail_ring' },
    { noun: 'Jackal', species: 'wolf', primary: '#b45309', secondary: '#fef3c7', accent: '#38bdf8', feature: 'none' },
    { noun: 'Hoodcobra', species: 'cobra', primary: '#166534', secondary: '#facc15', accent: '#ef4444', feature: 'crown' },
    { noun: 'Sunmane', species: 'lion', primary: '#ca8a04', secondary: '#78350f', accent: '#fef08a', feature: 'halo' },
    { noun: 'Sandgolem', species: 'golem', primary: '#d97706', secondary: '#fef08a', accent: '#38bdf8', feature: 'crystals' },
    { noun: 'Sphinx Sovereign', species: 'guardian', primary: '#eab308', secondary: '#1d4ed8', accent: '#fef08a', feature: 'wings' },
  ],
  tundra: [
    { noun: 'Snowchick', species: 'chick', primary: '#e0f2fe', secondary: '#38bdf8', accent: '#ffffff', feature: 'none' },
    { noun: 'Arcticfox', species: 'fox', primary: '#f8fafc', secondary: '#bae6fd', accent: '#0284c7', feature: 'tail_ring' },
    { noun: 'Icewolf', species: 'wolf', primary: '#cbd5e1', secondary: '#38bdf8', accent: '#0ea5e9', feature: 'none' },
    { noun: 'Polarbear', species: 'bear', primary: '#f1f5f9', secondary: '#7dd3fc', accent: '#0369a1', feature: 'crystals' },
    { noun: 'Tuskdon', species: 'mammoth', primary: '#475569', secondary: '#bae6fd', accent: '#ffffff', feature: 'horns' },
    { noun: 'Glaciercore', species: 'golem', primary: '#0ea5e9', secondary: '#e0f2fe', accent: '#38bdf8', feature: 'crystals' },
    { noun: 'Borealis Wyrm', species: 'dragon', primary: '#0284c7', secondary: '#e0f2fe', accent: '#fef08a', feature: 'wings' },
  ],
  volcano: [
    { noun: 'Sparkchick', species: 'phoenix', primary: '#f97316', secondary: '#fde047', accent: '#ef4444', feature: 'flames' },
    { noun: 'Ashboar', species: 'boar', primary: '#44403c', secondary: '#ea580c', accent: '#facc15', feature: 'horns' },
    { noun: 'Pyrowolf', species: 'wolf', primary: '#991b1b', secondary: '#f97316', accent: '#fde047', feature: 'flames' },
    { noun: 'Lavacong', species: 'gorilla', primary: '#292524', secondary: '#ef4444', accent: '#facc15', feature: 'flames' },
    { noun: 'Magmarhino', species: 'rhino', primary: '#3f1d1d', secondary: '#f97316', accent: '#fde047', feature: 'horns' },
    { noun: 'Obsidiancore', species: 'golem', primary: '#1c1917', secondary: '#ea580c', accent: '#facc15', feature: 'flames' },
    { noun: 'Inferno Wyrm', species: 'dragon', primary: '#7f1d1d', secondary: '#f97316', accent: '#fef08a', feature: 'wings' },
  ],
  ocean: [
    { noun: 'Pufffin', species: 'shark', primary: '#38bdf8', secondary: '#e0f2fe', accent: '#0284c7', feature: 'none' },
    { noun: 'Reefcroc', species: 'croc', primary: '#0d9488', secondary: '#5eead4', accent: '#facc15', feature: 'none' },
    { noun: 'Riptide', species: 'shark', primary: '#334155', secondary: '#cbd5e1', accent: '#06b6d4', feature: 'tail_ring' },
    { noun: 'Coralcoil', species: 'serpent', primary: '#0f766e', secondary: '#2dd4bf', accent: '#f472b6', feature: 'halo' },
    { noun: 'Inktacle', species: 'kraken', primary: '#6b21a8', secondary: '#22d3ee', accent: '#f472b6', feature: 'crown' },
    { noun: 'Trenchmaw', species: 'croc', primary: '#083344', secondary: '#06b6d4', accent: '#a3e635', feature: 'horns' },
    { noun: 'Tide Monarch', species: 'dragon', primary: '#0e7490', secondary: '#67e8f9', accent: '#fef08a', feature: 'wings' },
  ],
  crystal: [
    { noun: 'Shardling', species: 'chick', primary: '#d8b4fe', secondary: '#a855f7', accent: '#ffffff', feature: 'crystals' },
    { noun: 'Gemfox', species: 'fox', primary: '#7e22ce', secondary: '#f0abfc', accent: '#38bdf8', feature: 'crystals' },
    { noun: 'Opalpanther', species: 'tiger', primary: '#4c1d95', secondary: '#38bdf8', accent: '#e879f9', feature: 'crystals' },
    { noun: 'Quartzbear', species: 'bear', primary: '#67e8f9', secondary: '#f8fafc', accent: '#a855f7', feature: 'crystals' },
    { noun: 'Prismgolem', species: 'golem', primary: '#86198f', secondary: '#67e8f9', accent: '#f0abfc', feature: 'crystals' },
    { noun: 'Neontitan', species: 'titan', primary: '#0f172a', secondary: '#22d3ee', accent: '#ec4899', feature: 'halo' },
    { noun: 'Diamond Wyrm', species: 'dragon', primary: '#a21caf', secondary: '#67e8f9', accent: '#ffffff', feature: 'wings' },
  ],
  sky: [
    { noun: 'Windchick', species: 'eagle', primary: '#f8fafc', secondary: '#93c5fd', accent: '#facc15', feature: 'wings' },
    { noun: 'Cloudsheep', species: 'sheep', primary: '#ffffff', secondary: '#bae6fd', accent: '#38bdf8', feature: 'halo' },
    { noun: 'Galefalcon', species: 'eagle', primary: '#0284c7', secondary: '#f8fafc', accent: '#facc15', feature: 'wings' },
    { noun: 'Voltwolf', species: 'wolf', primary: '#1e3a8a', secondary: '#fde047', accent: '#60a5fa', feature: 'flames' },
    { noun: 'Skygriffin', species: 'lion', primary: '#fef9c3', secondary: '#38bdf8', accent: '#f59e0b', feature: 'wings' },
    { noun: 'Stormcolossus', species: 'titan', primary: '#1e1b4b', secondary: '#fde047', accent: '#38bdf8', feature: 'crown' },
    { noun: 'Seraph Sovereign', species: 'guardian', primary: '#fef9c3', secondary: '#38bdf8', accent: '#facc15', feature: 'halo' },
  ],
  cosmos: [
    { noun: 'Starling', species: 'alien', primary: '#4ade80', secondary: '#064e3b', accent: '#a855f7', feature: 'halo' },
    { noun: 'Xenosting', species: 'scorpion', primary: '#065f46', secondary: '#4ade80', accent: '#ec4899', feature: 'tail_ring' },
    { noun: 'Voidcat', species: 'tiger', primary: '#1e1b4b', secondary: '#ec4899', accent: '#22d3ee', feature: 'halo' },
    { noun: 'Cometram', species: 'rhino', primary: '#27272a', secondary: '#f97316', accent: '#c084fc', feature: 'horns' },
    { noun: 'Astralhydra', species: 'serpent', primary: '#312e81', secondary: '#38bdf8', accent: '#f472b6', feature: 'wings' },
    { noun: 'Novatitan', species: 'titan', primary: '#1e1b4b', secondary: '#67e8f9', accent: '#f472b6', feature: 'crown' },
    { noun: 'Quasar Entity', species: 'guardian', primary: '#020617', secondary: '#9333ea', accent: '#f43f5e', feature: 'halo' },
  ],
  eternal: [
    { noun: 'Sunhatchling', species: 'phoenix', primary: '#facc15', secondary: '#fef08a', accent: '#f97316', feature: 'wings' },
    { noun: 'Gildlion', species: 'lion', primary: '#d97706', secondary: '#fef08a', accent: '#ef4444', feature: 'crown' },
    { noun: 'Shadowfiend', species: 'demon', primary: '#18181b', secondary: '#dc2626', accent: '#9333ea', feature: 'horns' },
    { noun: 'Prismcolossus', species: 'golem', primary: '#ec4899', secondary: '#38bdf8', accent: '#facc15', feature: 'crystals' },
    { noun: 'Chronoswyrm', species: 'dragon', primary: '#0f172a', secondary: '#14b8a6', accent: '#facc15', feature: 'wings' },
    { noun: 'Aetherlord', species: 'titan', primary: '#eab308', secondary: '#fef08a', accent: '#14b8a6', feature: 'crown' },
    { noun: 'Omega Monarch', species: 'guardian', primary: '#facc15', secondary: '#14b8a6', accent: '#ffffff', feature: 'halo' },
  ],
};

const RARITY_PATTERNS: EggPattern[] = [
  'spotted',
  'striped',
  'cracked',
  'swirl',
  'crystal',
  'runic',
  'celestial',
];

const RARITY_SILHOUETTES: EggSilhouette[] = [
  'smooth',
  'ridged',
  'faceted',
  'spiked',
  'winged',
  'crowned',
  'orbited',
];

// Multipliers across the 7 rarities within a single level (Common -> Divine spans ~120x!)
const RARITY_INCOME_MULT = [1, 2.6, 6.8, 18, 45, 115, 310];

// Level-based economic curve:
//   Level 1:  Common = $4/s, Divine = $1,240/s
//   Level 5:  Common = $420/s, Divine = $130K/s
//   Level 10: Common = $2.4M/s, Legendary = $276M/s, Divine = $744M/s (with Large/Mega/Mutations > $1B-$3B/s!)
//   Level 20: Trillions -> Quadrillions/s
//   Level 35: Quintillions -> Sextillions/s
//   Level 50: Septillions -> Octillions/s!
function computeBasePetIncome(levelId: number, rarityIndex: number): number {
  const levelBase =
    levelId <= 10
      ? 4 * Math.pow(4.38, levelId - 1)
      : 4 * Math.pow(4.38, 9) * Math.pow(3.32, levelId - 10);
  const raw = levelBase * RARITY_INCOME_MULT[rarityIndex];
  if (raw < 100) return Math.max(2, Math.round(raw));
  const pow = Math.pow(10, Math.floor(Math.log10(raw)) - 2);
  return Math.round(raw / pow) * pow;
}

export const PETS: PetDef[] = [];
export const EGGS: EggDef[] = [];

for (let levelId = 1; levelId <= 50; levelId++) {
  const lv = LEVELS[levelId - 1];
  const prefix = LEVEL_PREFIXES[levelId - 1];
  const lineage = BIOME_PET_LINEAGES[lv.biome];

  for (let rIdx = 0; rIdx < 7; rIdx++) {
    const rarity = RARITY_ORDER[rIdx];
    const rStyle = RARITY_STYLE[rarity];
    const globalIdx = (levelId - 1) * 7 + rIdx;
    const petId = `pet_l${levelId}_${rarity.toLowerCase()}`;
    const eggId = `egg_l${levelId}_${rarity.toLowerCase()}`;

    const seed: PetEntrySeed =
      levelId === 1
        ? LEVEL_1_PETS[rIdx]
        : {
            name: `${prefix} ${lineage[rIdx].noun}`,
            species: lineage[rIdx].species,
            primary: lineage[rIdx].primary,
            secondary: lineage[rIdx].secondary,
            accent: lineage[rIdx].accent,
            feature: lineage[rIdx].feature,
          };

    const baseIncome = computeBasePetIncome(levelId, rIdx);
    const sellValue = Math.round(baseIncome * 22);
    const baseValue = Math.round(baseIncome * 18);

    PETS.push({
      id: petId,
      index: globalIdx,
      levelId,
      rarityIndex: rIdx,
      eggId,
      name: seed.name,
      rarity,
      species: seed.species,
      primaryColor: seed.primary,
      secondaryColor: seed.secondary,
      accentColor: seed.accent,
      featureTag: seed.feature,
      baseIncome,
      baseSize: 0.72 + rIdx * 0.08 + (levelId / 50) * 0.25,
      sellValue,
    });

    EGGS.push({
      id: eggId,
      index: globalIdx,
      levelId,
      rarityIndex: rIdx,
      name: `Lv.${levelId} ${prefix} ${rarity} Egg`,
      rarity,
      pattern: RARITY_PATTERNS[rIdx],
      silhouette: RARITY_SILHOUETTES[rIdx],
      primaryColor: rIdx === 6 ? '#facc15' : seed.primary,
      secondaryColor: rIdx >= 4 ? rStyle.hex : seed.secondary,
      glowColor: rStyle.glow,
      baseValue,
      petId,
    });
  }
}

export const ANIMUS_WITCH_HUNTER_EGG_ID = 'egg_animus_witch_hunter';
export const ANIMUS_WITCH_HUNTER_PET_ID = 'pet_animus_witch_hunter';

const highestNormalIncome = PETS.reduce((m, p) => Math.max(m, p.baseIncome), 1);

export const ANIMUS_WITCH_HUNTER_PET: PetDef = {
  id: ANIMUS_WITCH_HUNTER_PET_ID,
  index: PETS.length,
  levelId: 51,
  rarityIndex: 6,
  eggId: ANIMUS_WITCH_HUNTER_EGG_ID,
  name: 'Animus Witch Hunter',
  rarity: 'Divine',
  species: 'witch_hunter',
  primaryColor: '#1b102c',
  secondaryColor: '#dc2626',
  accentColor: '#f59e0b',
  featureTag: 'halo',
  baseIncome: Math.round(highestNormalIncome * 8),
  baseSize: 1.55,
  sellValue: Math.round(highestNormalIncome * 200),
};

export const ANIMUS_WITCH_HUNTER_EGG: EggDef = {
  id: ANIMUS_WITCH_HUNTER_EGG_ID,
  index: EGGS.length,
  levelId: 51,
  rarityIndex: 6,
  name: 'ANIMUS WITCH HUNTER EGG',
  rarity: 'Divine',
  pattern: 'void',
  silhouette: 'orbited',
  primaryColor: '#140b24',
  secondaryColor: '#ef4444',
  glowColor: '#a855f7',
  baseValue: Math.round(highestNormalIncome * 240),
  petId: ANIMUS_WITCH_HUNTER_PET_ID,
};

PETS.push(ANIMUS_WITCH_HUNTER_PET);
EGGS.push(ANIMUS_WITCH_HUNTER_EGG);

export const EGG_MAP: Record<string, EggDef> = Object.fromEntries(EGGS.map((e) => [e.id, e]));
export const PET_MAP: Record<string, PetDef> = Object.fromEntries(PETS.map((p) => [p.id, p]));

export function getEggForLevelRarity(levelId: number, rarityIndex: number): EggDef {
  const idx = (Math.max(1, Math.min(50, levelId)) - 1) * 7 + Math.max(0, Math.min(6, rarityIndex));
  return EGGS[idx];
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. RANDOMIZED HATCH TIMER (10s UP TO 1 FULL HOUR)
// ─────────────────────────────────────────────────────────────────────────────

export function rollHatchDurationSeconds(rarity: Rarity, hatchSpeedLevel: number): number {
  const st = RARITY_STYLE[rarity];
  const raw = st.hatchMinSec + Math.random() * (st.hatchMaxSec - st.hatchMinSec);
  const speedMult = 1 + hatchSpeedLevel * 0.14;
  return Math.max(6, Math.min(3600, Math.round(raw / speedMult)));
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. 5-TIER TREADMILL TRAINING SYSTEM
// ─────────────────────────────────────────────────────────────────────────────

export const TREADMILLS: TreadmillTierDef[] = [
  {
    tier: 1,
    id: 'tm_basic',
    name: 'Basic Treadmill',
    unlockCost: 0,
    pointsPerSec: 3,
    beltColor: '#334155',
    accentColor: '#38bdf8',
    description: 'Starter running belt near your base. Earns +3 Training Points/sec while jogging.',
  },
  {
    tier: 2,
    id: 'tm_advanced',
    name: 'Advanced Treadmill',
    unlockCost: 35_000,
    pointsPerSec: 15,
    beltColor: '#1e3a5f',
    accentColor: '#22c55e',
    description: 'Motorized incline deck. Earns +15 Training Points/sec for faster Speed Training.',
  },
  {
    tier: 3,
    id: 'tm_premium',
    name: 'Premium Treadmill',
    unlockCost: 4_500_000,
    pointsPerSec: 75,
    beltColor: '#3b0764',
    accentColor: '#a855f7',
    description: 'Carbon-core sprint belt. Earns +75 Training Points/sec for mid-arena bosses.',
  },
  {
    tier: 4,
    id: 'tm_highspeed',
    name: 'High-Speed Treadmill',
    unlockCost: 850_000_000,
    pointsPerSec: 380,
    beltColor: '#450a0a',
    accentColor: '#f97316',
    description: 'Turbo magnetic turbine belt. Earns +380 Training Points/sec.',
  },
  {
    tier: 5,
    id: 'tm_legendary',
    name: 'Legendary Treadmill',
    unlockCost: 450_000_000_000,
    pointsPerSec: 2_200,
    beltColor: '#422006',
    accentColor: '#facc15',
    description: 'Gilded hyper-velocity trainer built to outrun Level 40–50 Legendary Bosses.',
  },
];

export function getTreadmillDef(tier: number): TreadmillTierDef {
  return TREADMILLS[Math.max(0, Math.min(TREADMILLS.length - 1, tier - 1))];
}

// Training Point cost for each Treadmill Speed Training level (exponential 1.75x)
export function getTreadmillTrainingPointsCost(level: number): number {
  return Math.round(25 * Math.pow(1.62, level));
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. TRAIL SHOP — SEPARATED COSMETIC TRAILS VS. SPEED-BOOST TRAILS
// ─────────────────────────────────────────────────────────────────────────────

export const TRAILS: TrailDef[] = [
  // Cosmetic-Only Trails (pure visual flair, 1.00x speed)
  {
    id: 'trail_blue_energy',
    name: 'Blue Energy Trail',
    category: 'cosmetic',
    cost: 6_000,
    speedMultiplier: 1.0,
    durationLabel: 'Permanent · Cosmetic Only',
    primaryColor: '#38bdf8',
    secondaryColor: '#0284c7',
    particleColor: '#bae6fd',
    description: 'Crisp electric-blue ribbon stream behind your runner.',
  },
  {
    id: 'trail_red_fire',
    name: 'Red Fire Trail',
    category: 'cosmetic',
    cost: 45_000,
    speedMultiplier: 1.0,
    durationLabel: 'Permanent · Cosmetic Only',
    primaryColor: '#ef4444',
    secondaryColor: '#f97316',
    particleColor: '#fde047',
    description: 'Blazing crimson ember wake that sparks as you sprint.',
  },
  {
    id: 'trail_purple_lightning',
    name: 'Purple Lightning Trail',
    category: 'cosmetic',
    cost: 320_000,
    speedMultiplier: 1.0,
    durationLabel: 'Permanent · Cosmetic Only',
    primaryColor: '#a855f7',
    secondaryColor: '#6366f1',
    particleColor: '#e9d5ff',
    description: 'Crackling violet arc streak trailing every stride.',
  },
  {
    id: 'trail_golden',
    name: 'Golden Trail',
    category: 'cosmetic',
    cost: 3_500_000,
    speedMultiplier: 1.0,
    durationLabel: 'Permanent · Cosmetic Only',
    primaryColor: '#facc15',
    secondaryColor: '#eab308',
    particleColor: '#fef9c3',
    description: 'Radiant metallic gold dust ribbon for veteran egg hunters.',
  },
  {
    id: 'trail_shadow',
    name: 'Shadow Trail',
    category: 'cosmetic',
    cost: 28_000_000,
    speedMultiplier: 1.0,
    durationLabel: 'Permanent · Cosmetic Only',
    primaryColor: '#1e293b',
    secondaryColor: '#9333ea',
    particleColor: '#c084fc',
    description: 'Dark phantom smoke edged with violet abyssal sparks.',
  },

  // Speed-Boost Trails (expensive exponential 2.2x+ tiering, capped bonus so bosses stay challenging!)
  {
    id: 'trail_diamond',
    name: 'Diamond Trail',
    category: 'speed_boost',
    cost: 120_000_000,
    speedMultiplier: 1.08,
    durationLabel: 'Permanent · +8% Running Speed',
    primaryColor: '#67e8f9',
    secondaryColor: '#e0f2fe',
    particleColor: '#ffffff',
    description: 'Crystalline diamond shimmer granting a permanent +8% running speed boost.',
  },
  {
    id: 'trail_rainbow',
    name: 'Rainbow Trail',
    category: 'speed_boost',
    cost: 2_800_000_000,
    speedMultiplier: 1.15,
    durationLabel: 'Permanent · +15% Running Speed',
    primaryColor: '#ec4899',
    secondaryColor: '#38bdf8',
    particleColor: '#facc15',
    isRainbow: true,
    description: 'Full-spectrum prismatic ribbon granting +15% permanent running speed.',
  },
  {
    id: 'trail_cosmic',
    name: 'Cosmic Trail',
    category: 'speed_boost',
    cost: 75_000_000_000,
    speedMultiplier: 1.22,
    durationLabel: 'Permanent · +22% Running Speed',
    primaryColor: '#6366f1',
    secondaryColor: '#ec4899',
    particleColor: '#67e8f9',
    description: 'Starlight nebula wake granting +22% permanent running speed.',
  },
  {
    id: 'trail_dragon_flame',
    name: 'Dragon Flame Trail',
    category: 'speed_boost',
    cost: 2_500_000_000_000,
    speedMultiplier: 1.28,
    durationLabel: 'Permanent · +28% Running Speed',
    primaryColor: '#f97316',
    secondaryColor: '#dc2626',
    particleColor: '#fef08a',
    description: 'Roaring dragonfire plume granting +28% permanent running speed.',
  },
  {
    id: 'trail_eternal',
    name: 'Eternal Trail',
    category: 'speed_boost',
    cost: 120_000_000_000_000,
    speedMultiplier: 1.35,
    durationLabel: 'Permanent · +35% Running Speed',
    primaryColor: '#14b8a6',
    secondaryColor: '#facc15',
    particleColor: '#fef9c3',
    description: 'Supreme sovereign aura granting +35% permanent speed for Level 50 runs.',
  },
];

export const TRAIL_MAP: Record<string, TrailDef> = Object.fromEntries(TRAILS.map((t) => [t.id, t]));
export function getTrailDef(id: string | null | undefined): TrailDef | null {
  return id ? TRAIL_MAP[id] ?? null : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. EXPENSIVE EXPONENTIAL UPGRADE ECONOMY
// ─────────────────────────────────────────────────────────────────────────────

export interface UpgradeCatalogItem {
  key: UpgradeKey;
  title: string;
  description: string;
  maxLevel: number;
  baseCost: number;
  growthRate: number;
  getCost: (currentLevel: number) => number;
  getEffectLabel: (level: number) => string;
}

export const UPGRADE_CATALOG: UpgradeCatalogItem[] = [
  {
    key: 'speed',
    title: 'Running Speed',
    description: 'Core leg velocity to outrun chasing bosses across all 50 open arena levels.',
    maxLevel: 50,
    baseCost: 140,
    growthRate: 1.65,
    getCost: (lvl) => Math.round(140 * Math.pow(1.65, lvl)),
    getEffectLabel: (lvl) => `${(10.0 + lvl * 1.15).toFixed(1)} m/s base`,
  },
  {
    key: 'treadmill',
    title: 'Treadmill Training',
    description: 'Converts Training Points + Cash into permanent bonus stride speed.',
    maxLevel: 40,
    baseCost: 300,
    growthRate: 1.75,
    getCost: (lvl) => Math.round(300 * Math.pow(1.75, lvl)),
    getEffectLabel: (lvl) => `+${(lvl * 0.72).toFixed(1)} m/s trained`,
  },
  {
    key: 'sprintDuration',
    title: 'Sprint Duration',
    description: 'Extends Shift sprint stamina and accelerates stamina recharge during escapes.',
    maxLevel: 25,
    baseCost: 240,
    growthRate: 1.72,
    getCost: (lvl) => Math.round(240 * Math.pow(1.72, lvl)),
    getEffectLabel: (lvl) => `${Math.round((1 + lvl * 0.22) * 100)}% Stamina`,
  },
  {
    key: 'carrySpeed',
    title: 'Carrying Speed',
    description: 'Reduces heavy egg slowdown while escaping chasing bosses back to your base.',
    maxLevel: 20,
    baseCost: 380,
    growthRate: 1.74,
    getCost: (lvl) => Math.round(380 * Math.pow(1.74, lvl)),
    getEffectLabel: (lvl) => `${Math.min(100, Math.round((0.74 + lvl * 0.015) * 100))}% Speed w/ Egg`,
  },
  {
    key: 'carryCapacity',
    title: 'Egg Carry Capacity',
    description: 'Hold multiple stolen eggs at once during daring high-risk raids.',
    maxLevel: 4,
    baseCost: 85_000,
    growthRate: 2.6,
    getCost: (lvl) => Math.round(85_000 * Math.pow(2.6, lvl)),
    getEffectLabel: (lvl) => `${1 + lvl} Egg${lvl > 0 ? 's' : ''} at once`,
  },
  {
    key: 'hatchSpeed',
    title: 'Hatch Speed',
    description: 'Accelerates randomized egg hatch timers (up to 1 hour for Divine eggs).',
    maxLevel: 25,
    baseCost: 420,
    growthRate: 1.8,
    getCost: (lvl) => Math.round(420 * Math.pow(1.8, lvl)),
    getEffectLabel: (lvl) => `${(1 + lvl * 0.14).toFixed(2)}x Hatch Rate`,
  },
  {
    key: 'baseExpansion',
    title: 'Base Expansion',
    description: 'Expands your personal Start Base deck and lets you plant more eggs anywhere inside it.',
    maxLevel: 10,
    baseCost: 1_200,
    growthRate: 2.0,
    getCost: (lvl) => Math.round(1_200 * Math.pow(2.0, lvl)),
    getEffectLabel: (lvl) => `Base Lv.${1 + lvl} (${8 + lvl * 2} Planted Eggs)`,
  },
  {
    key: 'petSlots',
    title: 'Pet Capacity (+1 Slot)',
    description: 'Start with 5 placed pets max. Buy extra Base Pet Slots to place more pets and unlock follower companions.',
    maxLevel: 25,
    baseCost: 900,
    growthRate: 2.05,
    getCost: (lvl) => Math.round(900 * Math.pow(2.05, lvl)),
    getEffectLabel: (lvl) => `${5 + lvl} Base Pets · ${Math.min(4, 1 + Math.floor(lvl / 4))} Followers`,
  },
  {
    key: 'incomeMultiplier',
    title: 'Income Multiplier',
    description: 'Permanently boosts passive money per second generated by all placed pets.',
    maxLevel: 25,
    baseCost: 2_500,
    growthRate: 2.5,
    getCost: (lvl) => Math.round(2_500 * Math.pow(2.5, lvl)),
    getEffectLabel: (lvl) => `${(1 + lvl * 0.4).toFixed(1)}x Pet Income`,
  },
  {
    key: 'securityGate',
    title: 'Security Gate Shield',
    description: 'Extends your base energy barrier duration against rival players.',
    maxLevel: 12,
    baseCost: 1_500,
    growthRate: 1.9,
    getCost: (lvl) => Math.round(1_500 * Math.pow(1.9, lvl)),
    getEffectLabel: (lvl) => `${45 + lvl * 18}s Shield`,
  },
];

export const UPGRADE_MAP: Record<UpgradeKey, UpgradeCatalogItem> = Object.fromEntries(
  UPGRADE_CATALOG.map((u) => [u.key, u])
) as Record<UpgradeKey, UpgradeCatalogItem>;

// ─────────────────────────────────────────────────────────────────────────────
// 8. ECONOMY, SPEED & 10 PET MUTATIONS
// ─────────────────────────────────────────────────────────────────────────────

export const MUTATION_ORDER: PetMutation[] = [
  'Normal',
  'Giant',
  'Fire',
  'Electric',
  'Shadow',
  'Golden',
  'Diamond',
  'Rainbow',
  'Cosmic',
  'Void',
];

export const MUTATION_MULTIPLIER: Record<PetMutation, number> = {
  Normal: 1,
  Giant: 1.65,
  Fire: 2.0,
  Electric: 2.5,
  Shadow: 3.1,
  Golden: 3.8,
  Diamond: 5.5,
  Rainbow: 9.0,
  Cosmic: 13.5,
  Void: 20,
};

export const MUTATION_STYLE: Record<
  PetMutation,
  { color: string; glow: string; label: string }
> = {
  Normal: { color: '#cbd5e1', glow: '#94a3b8', label: 'Normal (1x)' },
  Giant: { color: '#86efac', glow: '#22c55e', label: 'Giant (1.65x)' },
  Fire: { color: '#fb923c', glow: '#ef4444', label: 'Fire (2x)' },
  Electric: { color: '#fde047', glow: '#38bdf8', label: 'Electric (2.5x)' },
  Shadow: { color: '#c084fc', glow: '#581c87', label: 'Shadow (3.1x)' },
  Golden: { color: '#facc15', glow: '#eab308', label: 'Golden (3.8x)' },
  Diamond: { color: '#67e8f9', glow: '#38bdf8', label: 'Diamond (5.5x)' },
  Rainbow: { color: '#f472b6', glow: '#ec4899', label: 'Rainbow (9x)' },
  Cosmic: { color: '#818cf8', glow: '#22d3ee', label: 'Cosmic (13.5x)' },
  Void: { color: '#e879f9', glow: '#7c3aed', label: 'Void (20x)' },
};

export function getNextCraftMutation(current: PetMutation): PetMutation | null {
  const idx = MUTATION_ORDER.indexOf(current);
  if (idx < 0 || idx >= MUTATION_ORDER.length - 1) return null;
  return MUTATION_ORDER[idx + 1];
}

export function getCraftCost(petDef: PetDef, targetMutation: PetMutation): number {
  const mult = MUTATION_MULTIPLIER[targetMutation] ?? 2;
  return Math.max(250, Math.round(petDef.baseIncome * 15 * mult));
}

export function getPlayerRunSpeed(profile: PlayerProfile): number {
  const base = 10.0 + profile.upgrades.speed * 1.15 + profile.upgrades.treadmill * 0.72;
  const trail = getTrailDef(profile.equippedTrailId);
  const trailMult = trail ? trail.speedMultiplier : 1.0;
  return Math.round(base * trailMult * 10) / 10;
}

export function getPetIncome(pet: OwnedPet): number {
  if (typeof pet.customIncome === 'number' && Number.isFinite(pet.customIncome) && pet.customIncome >= 0) {
    return Math.round(pet.customIncome);
  }
  const def = PET_MAP[pet.petId];
  if (!def) return 0;
  const levelBonus = 1 + (pet.level - 1) * 0.45;
  const sizeMult = EGG_SIZE_CONFIG[pet.size || 'Normal']?.incomeMult ?? 1;
  const mutMult = MUTATION_MULTIPLIER[pet.mutation] ?? 1;
  return Math.round(def.baseIncome * levelBonus * sizeMult * mutMult);
}

export function getPlayerIncomePerSecond(profile: PlayerProfile, activeEventId?: SpecialEventId | null): number {
  const rawPetSum = profile.pets
    .filter((p) => p.placedInBase)
    .reduce((acc, p) => acc + getPetIncome(p), 0);
  const incomeMult = 1 + profile.upgrades.incomeMultiplier * 0.4;
  const rebirthMult = 1 + profile.rebirths * 0.5;
  const finishMult = profile.completedLevel50 ? 1.25 : 1.0;
  const eventMult = activeEventId === 'double_income' ? 2.0 : 1.0;
  return Math.round(rawPetSum * incomeMult * rebirthMult * finishMult * eventMult);
}

export function getMaxHatchSlots(profile: PlayerProfile): number {
  return 8 + profile.upgrades.baseExpansion * 2;
}

export function getMaxBasePetSlots(profile: PlayerProfile): number {
  return 5 + profile.upgrades.petSlots;
}

export function getMaxFollowerPets(profile: PlayerProfile): number {
  return Math.min(4, 1 + Math.floor(profile.upgrades.petSlots / 4));
}

export function getCarryCapacity(profile: PlayerProfile): number {
  return 1 + profile.upgrades.carryCapacity;
}

export function getPetLevelUpCost(pet: OwnedPet): number {
  const def = PET_MAP[pet.petId];
  if (!def) return 1000;
  return Math.round(def.baseIncome * 18 * Math.pow(1.95, pet.level - 1));
}

export function getRebirthRequirement(currentRebirths: number): { money: number; level: number } {
  const level = Math.min(50, 8 + currentRebirths * 5);
  const money = Math.round(5_000_000 * Math.pow(42, currentRebirths));
  return { money, level };
}

export function rollPetMutation(rebirths: number, activeEventId?: SpecialEventId | null): PetMutation {
  const luck = (1 + rebirths * 0.25) * (activeEventId === 'rainbow_pet' ? 2.6 : 1.0);
  const r = Math.random();
  if (r < 0.0035 * luck) return 'Void';
  if (r < 0.009 * luck) return 'Cosmic';
  if (r < (activeEventId === 'rainbow_pet' ? 0.08 : 0.022) * luck) return 'Rainbow';
  if (r < 0.048 * luck) return 'Diamond';
  if (r < 0.095 * luck) return 'Golden';
  if (r < 0.14 * luck) return 'Shadow';
  if (r < 0.19 * luck) return 'Electric';
  if (r < 0.25 * luck) return 'Fire';
  if (r < 0.32 * luck) return 'Giant';
  return 'Normal';
}

// ─────────────────────────────────────────────────────────────────────────────
// 9. SPECIAL ROTATING WORLD EVENTS (INSIDE THE CONTINUOUS 50-LEVEL ARENA)
// ─────────────────────────────────────────────────────────────────────────────

export interface SpecialEventDef {
  id: SpecialEventId;
  name: string;
  description: string;
  accentColor: string;
  durationSec: number;
}

export const SPECIAL_EVENTS: SpecialEventDef[] = [
  {
    id: 'golden_egg',
    name: 'Golden Egg Rush',
    description: 'High-value Large/Giant/Mega eggs spawn much more frequently in all 50 levels!',
    accentColor: '#facc15',
    durationSec: 180,
  },
  {
    id: 'double_income',
    name: '2x Double Pet Income',
    description: 'All placed base pets generate DOUBLE passive money per second!',
    accentColor: '#22c55e',
    durationSec: 180,
  },
  {
    id: 'giant_boss',
    name: 'Giant Boss Surge',
    description: 'All 50 sleeping bosses grow +25% more massive with boosted treasure drops!',
    accentColor: '#ef4444',
    durationSec: 150,
  },
  {
    id: 'rainbow_pet',
    name: 'Rainbow Mutation Storm',
    description: '2.6x higher chance to hatch Rainbow, Cosmic, Void & elemental mutations!',
    accentColor: '#ec4899',
    durationSec: 180,
  },
  {
    id: 'meteor_shower',
    name: 'Cosmic Meteor Shower',
    description: 'Meteors streak over the arena & secret chests grant bonus Training Points!',
    accentColor: '#38bdf8',
    durationSec: 150,
  },
  {
    id: 'rare_egg_hunt',
    name: 'Rare Egg Hunt',
    description: 'Nests respawn 2x faster and hatch timers run 25% quicker!',
    accentColor: '#a855f7',
    durationSec: 180,
  },
  {
    id: 'boss_rush',
    name: 'Boss Rush Frenzy',
    description: 'Bosses chase +10% faster, and escaping any boss awards instant bonus cash!',
    accentColor: '#f97316',
    durationSec: 150,
  },
];

export const SPECIAL_EVENT_MAP: Record<SpecialEventId, SpecialEventDef> = Object.fromEntries(
  SPECIAL_EVENTS.map((e) => [e.id, e])
) as Record<SpecialEventId, SpecialEventDef>;

// ─────────────────────────────────────────────────────────────────────────────
// 10. DAILY REWARDS, DAILY/WEEKLY MISSIONS & ACHIEVEMENTS
// ─────────────────────────────────────────────────────────────────────────────

export interface DailyRewardTier {
  day: number; // 1..7
  title: string;
  coins: number;
  trainingPoints: number;
  bonusPetId?: string;
  bonusMutation?: PetMutation;
  description: string;
}

export const DAILY_REWARDS: DailyRewardTier[] = [
  { day: 1, title: 'Day 1 · Starter Stash', coins: 1_500, trainingPoints: 40, description: '$1.5K Cash + 40 Training Points' },
  { day: 2, title: 'Day 2 · Runner Boost', coins: 6_500, trainingPoints: 120, description: '$6.5K Cash + 120 Training Points' },
  { day: 3, title: 'Day 3 · Mystery Egg Bonus', coins: 25_000, trainingPoints: 300, bonusPetId: 'pet_l3_rare', bonusMutation: 'Fire', description: '$25K + Fire Rare Pet' },
  { day: 4, title: 'Day 4 · Vault Surge', coins: 120_000, trainingPoints: 650, description: '$120K Cash + 650 Training Points' },
  { day: 5, title: 'Day 5 · Golden Companion', coins: 650_000, trainingPoints: 1_400, bonusPetId: 'pet_l5_epic', bonusMutation: 'Golden', description: '$650K + Golden Epic Pet' },
  { day: 6, title: 'Day 6 · Elite Training', coins: 3_500_000, trainingPoints: 3_000, description: '$3.5M Cash + 3,000 Training Points' },
  { day: 7, title: 'Day 7 · Weekly Milestone Crown', coins: 25_000_000, trainingPoints: 7_500, bonusPetId: 'pet_l8_legendary', bonusMutation: 'Rainbow', description: '$25M + Rainbow Legendary Pet!' },
];

export interface MissionDef {
  id: string;
  scope: 'daily' | 'weekly';
  title: string;
  description: string;
  metric:
    | 'dailyEggsStolen'
    | 'dailyEggsHatched'
    | 'dailyMoneyEarned'
    | 'dailyTreadmillTicks'
    | 'dailyBossEscapes'
    | 'weeklyEggsStolen'
    | 'weeklyEggsHatched'
    | 'weeklyRarePlusHatched'
    | 'weeklyCraftsDone';
  target: number;
  rewardCoins: number;
  rewardTp: number;
}

export const MISSIONS: MissionDef[] = [
  // Daily Missions
  { id: 'd_steal_3', scope: 'daily', title: 'Daily Egg Snatcher', description: 'Steal 3 eggs from sleeping bosses today.', metric: 'dailyEggsStolen', target: 3, rewardCoins: 3_500, rewardTp: 60 },
  { id: 'd_hatch_2', scope: 'daily', title: 'Daily Hatchling', description: 'Hatch 2 eggs in your personal base today.', metric: 'dailyEggsHatched', target: 2, rewardCoins: 8_000, rewardTp: 100 },
  { id: 'd_escape_2', scope: 'daily', title: 'Slippery Escape', description: 'Escape a chasing boss back to Safe Base 2 times.', metric: 'dailyBossEscapes', target: 2, rewardCoins: 12_000, rewardTp: 140 },
  { id: 'd_treadmill_15', scope: 'daily', title: 'Cardio Session', description: 'Train on any Treadmill for 15 ticks today.', metric: 'dailyTreadmillTicks', target: 15, rewardCoins: 6_000, rewardTp: 200 },
  { id: 'd_earn_25k', scope: 'daily', title: 'Daily Vault Collector', description: 'Earn $25,000 total today.', metric: 'dailyMoneyEarned', target: 25_000, rewardCoins: 20_000, rewardTp: 180 },
  // Weekly Missions
  { id: 'w_steal_25', scope: 'weekly', title: 'Weekly Master Thief', description: 'Steal 25 eggs across the 50-level arena this week.', metric: 'weeklyEggsStolen', target: 25, rewardCoins: 250_000, rewardTp: 1_200 },
  { id: 'w_hatch_15', scope: 'weekly', title: 'Weekly Hatchery', description: 'Hatch 15 eggs into pets this week.', metric: 'weeklyEggsHatched', target: 15, rewardCoins: 450_000, rewardTp: 1_500 },
  { id: 'w_rare_5', scope: 'weekly', title: 'Rarity Hunter', description: 'Hatch 5 Rare or higher pets this week.', metric: 'weeklyRarePlusHatched', target: 5, rewardCoins: 1_200_000, rewardTp: 2_200 },
  { id: 'w_craft_2', scope: 'weekly', title: 'Mutation Alchemist', description: 'Merge & craft 2 upgraded pets at the Crafting Forge.', metric: 'weeklyCraftsDone', target: 2, rewardCoins: 2_500_000, rewardTp: 3_000 },
];

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
  rewardTp: number;
  check: (p: PlayerProfile) => { current: number; target: number; done: boolean };
}

function countBestFullLevelCollection(discoveredIds: string[]): number {
  const set = new Set(discoveredIds);
  let best = 0;
  for (let lv = 1; lv <= 50; lv++) {
    let c = 0;
    for (const r of RARITY_ORDER) {
      if (set.has(`pet_l${lv}_${r.toLowerCase()}`)) c++;
    }
    if (c > best) best = c;
  }
  return best;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'ach_first_steal',
    title: 'First Heist',
    description: 'Steal your very first egg from a sleeping boss.',
    rewardCoins: 500,
    rewardTp: 25,
    check: (p) => ({ current: p.quests.eggsStolen, target: 1, done: p.quests.eggsStolen >= 1 }),
  },
  {
    id: 'ach_first_hatch',
    title: 'First Companion',
    description: 'Hatch your very first pet in your base.',
    rewardCoins: 1_000,
    rewardTp: 40,
    check: (p) => ({ current: p.quests.eggsHatched, target: 1, done: p.quests.eggsHatched >= 1 }),
  },
  {
    id: 'ach_escape_10',
    title: 'Untouchable Sprinter',
    description: 'Escape chasing bosses back to Safe Base 10 times.',
    rewardCoins: 35_000,
    rewardTp: 250,
    check: (p) => ({ current: p.stats.bossesEscaped, target: 10, done: p.stats.bossesEscaped >= 10 }),
  },
  {
    id: 'ach_level_10',
    title: 'Jungle Conqueror',
    description: 'Reach Level 10 inside the continuous arena.',
    rewardCoins: 150_000,
    rewardTp: 500,
    check: (p) => ({ current: p.stats.maxLevelReached, target: 10, done: p.stats.maxLevelReached >= 10 }),
  },
  {
    id: 'ach_level_25',
    title: 'Caldera Explorer',
    description: 'Reach Level 25 (Volcano Dragon Caldera).',
    rewardCoins: 15_000_000,
    rewardTp: 2_500,
    check: (p) => ({ current: p.stats.maxLevelReached, target: 25, done: p.stats.maxLevelReached >= 25 }),
  },
  {
    id: 'ach_level_50',
    title: 'Eternal Sanctum Runner',
    description: 'Reach Level 50 at the far north of the arena.',
    rewardCoins: 1_000_000_000,
    rewardTp: 10_000,
    check: (p) => ({ current: p.stats.maxLevelReached, target: 50, done: p.stats.maxLevelReached >= 50 }),
  },
  {
    id: 'ach_full_level_7',
    title: 'Complete Level Set (7/7)',
    description: 'Discover all 7 unique pets from any single level.',
    rewardCoins: 500_000,
    rewardTp: 1_200,
    check: (p) => {
      const best = countBestFullLevelCollection(p.discoveredPetIds);
      return { current: best, target: 7, done: best >= 7 };
    },
  },
  {
    id: 'ach_dex_35',
    title: 'Curator (35/350)',
    description: 'Discover 35 unique pets across the 350-Pet Index.',
    rewardCoins: 2_500_000,
    rewardTp: 2_000,
    check: (p) => ({ current: p.discoveredPetIds.length, target: 35, done: p.discoveredPetIds.length >= 35 }),
  },
  {
    id: 'ach_legendary_pet',
    title: 'Mythic Legend',
    description: 'Hatch a Legendary or Divine pet.',
    rewardCoins: 750_000,
    rewardTp: 900,
    check: (p) => ({ current: p.stats.legendaryPlusHatched, target: 1, done: p.stats.legendaryPlusHatched >= 1 }),
  },
  {
    id: 'ach_craft_1',
    title: 'Forge Master',
    description: 'Merge duplicate pets into a higher mutation at the Crafting Forge.',
    rewardCoins: 100_000,
    rewardTp: 450,
    check: (p) => ({ current: p.stats.craftsDone, target: 1, done: p.stats.craftsDone >= 1 }),
  },
  {
    id: 'ach_chest_5',
    title: 'Secret Treasure Hunter',
    description: 'Find and open 5 hidden Treasure Chests across the arena.',
    rewardCoins: 200_000,
    rewardTp: 800,
    check: (p) => ({ current: p.openedChests.length, target: 5, done: p.openedChests.length >= 5 }),
  },
  {
    id: 'ach_rebirth_1',
    title: 'Ascended Runner',
    description: 'Complete your first Rebirth for permanent income multipliers.',
    rewardCoins: 5_000_000,
    rewardTp: 3_500,
    check: (p) => ({ current: p.rebirths, target: 1, done: p.rebirths >= 1 }),
  },
  {
    id: 'ach_animus_slayer',
    title: 'Slayer of the Animus Witch Hunter',
    description: 'Defeat the colossal ANIMUS WITCH HUNTER beyond Level 50 and earn its exclusive egg.',
    rewardCoins: 250_000_000,
    rewardTp: 25_000,
    check: (p) => ({
      current: p.stats.animusDefeats ?? 0,
      target: 1,
      done: (p.stats.animusDefeats ?? 0) >= 1,
    }),
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// 11. QUESTS & EXPANDED CHARACTER CUSTOMIZATION (COSMETIC ONLY)
// ─────────────────────────────────────────────────────────────────────────────

export interface QuestDef {
  id: string;
  title: string;
  description: string;
  metric: 'eggsStolen' | 'eggsHatched' | 'levelsUnlocked' | 'upgradesBought';
  target: number;
  reward: number;
}

export const QUESTS: QuestDef[] = [
  { id: 'q_steal_1', title: 'Wake the Giant Chicken', description: 'Steal your first egg from a sleeping boss and escape!', metric: 'eggsStolen', target: 1, reward: 220 },
  { id: 'q_hatch_1', title: 'First Hatchling', description: 'Hatch 1 egg at your personal base.', metric: 'eggsHatched', target: 1, reward: 400 },
  { id: 'q_upgrade_3', title: 'Leg Day', description: 'Buy 3 upgrades (Speed, Treadmill, or Base).', metric: 'upgradesBought', target: 3, reward: 1_200 },
  { id: 'q_steal_12', title: 'Daring Thief', description: 'Steal 12 eggs across the arena.', metric: 'eggsStolen', target: 12, reward: 18_000 },
  { id: 'q_hatch_10', title: 'Pet Collector', description: 'Hatch 10 unique pets into your collection.', metric: 'eggsHatched', target: 10, reward: 250_000 },
  { id: 'q_upgrade_15', title: 'Arena Veteran', description: 'Purchase 15 total upgrades.', metric: 'upgradesBought', target: 15, reward: 2_500_000 },
  { id: 'q_steal_50', title: 'Grand Egg Raider', description: 'Steal 50 eggs from bosses across the continuous arena.', metric: 'eggsStolen', target: 50, reward: 45_000_000 },
];

export const OUTFITS = [
  { id: 'ranger', name: 'Trail Ranger', shirt: '#2563eb', pants: '#1e293b', accent: '#f59e0b' },
  { id: 'crimson', name: 'Crimson Raider', shirt: '#dc2626', pants: '#18181b', accent: '#fde047' },
  { id: 'emerald', name: 'Emerald Scout', shirt: '#059669', pants: '#1f2937', accent: '#a7f3d0' },
  { id: 'royal', name: 'Golden Monarch', shirt: '#ca8a04', pants: '#312e81', accent: '#fef08a' },
  { id: 'frost', name: 'Glacier Runner', shirt: '#0284c7', pants: '#0f172a', accent: '#bae6fd' },
  { id: 'shadow', name: 'Void Stalker', shirt: '#4c1d95', pants: '#09090b', accent: '#c084fc' },
  { id: 'magma', name: 'Volcano Forger', shirt: '#c2410c', pants: '#1c1917', accent: '#fb923c' },
  { id: 'cosmic', name: 'Starlight Sprinter', shirt: '#0d9488', pants: '#0f172a', accent: '#5eead4' },
];

export const HATS = [
  { id: 'none', name: 'No Hat' },
  { id: 'explorer', name: 'Safari Brim' },
  { id: 'crown', name: 'Golden Crown' },
  { id: 'cap', name: 'Sprinter Cap' },
  { id: 'horned', name: 'Boss Horns' },
  { id: 'halo', name: 'Divine Halo' },
];

export const ACCESSORIES = [
  { id: 'none', name: 'None' },
  { id: 'backpack', name: 'Egg Pack' },
  { id: 'cape', name: 'Runner Cape' },
  { id: 'wings', name: 'Sky Wings' },
  { id: 'jetpack', name: 'Turbo Pack' },
];

export const SHOES = [
  { id: 'classic', name: 'Runner Boots', color: '#1f2937', sole: '#94a3b8' },
  { id: 'blaze', name: 'Blaze Sneakers', color: '#dc2626', sole: '#fde047' },
  { id: 'frost', name: 'Glacier Kicks', color: '#0284c7', sole: '#e0f2fe' },
  { id: 'gold', name: 'Gilded Greaves', color: '#eab308', sole: '#fef9c3' },
  { id: 'void', name: 'Void Striders', color: '#3b0764', sole: '#c084fc' },
];

export const GLOVES = [
  { id: 'none', name: 'Bare Hands', color: '' },
  { id: 'leather', name: 'Raider Mitts', color: '#78350f' },
  { id: 'neon', name: 'Cyber Grips', color: '#22d3ee' },
  { id: 'flame', name: 'Ember Gauntlets', color: '#f97316' },
  { id: 'royal', name: 'Monarch Gloves', color: '#facc15' },
];

export const AURAS = [
  { id: 'none', name: 'No Aura', color: '' },
  { id: 'emerald', name: 'Meadow Glow', color: '#22c55e' },
  { id: 'solar', name: 'Solar Ring', color: '#facc15' },
  { id: 'frost', name: 'Glacier Mist', color: '#38bdf8' },
  { id: 'cosmic', name: 'Nebula Halo', color: '#a855f7' },
  { id: 'inferno', name: 'Inferno Flame', color: '#ef4444' },
];

export const RUN_EFFECTS = [
  { id: 'dust', name: 'Classic Dust', color: '#d6d3d1' },
  { id: 'sparks', name: 'Gold Sparks', color: '#fde047' },
  { id: 'frost', name: 'Ice Crystals', color: '#7dd3fc' },
  { id: 'ember', name: 'Lava Embers', color: '#fb923c' },
  { id: 'star', name: 'Starlight Motes', color: '#c084fc' },
];

export const PET_FORMATIONS: Array<{ id: 'line' | 'arc' | 'orbit' | 'v_wing'; name: string; desc: string }> = [
  { id: 'line', name: 'Single File', desc: 'Pets trail cleanly behind you' },
  { id: 'arc', name: 'Guardian Arc', desc: 'Semi-circle shield behind your runner' },
  { id: 'orbit', name: 'Cosmic Orbit', desc: 'Pets revolve smoothly around you' },
  { id: 'v_wing', name: 'V-Formation', desc: 'Aerodynamic V-wing escort' },
];

export const SKIN_TONES = ['#fde0c4', '#f5cba7', '#e0ac69', '#c68642', '#8d5524', '#5c3818'];

// ─────────────────────────────────────────────────────────────────────────────
// 12. TIMED OPAQUE RESET LAYER (2-MIN CYCLE / 10-SEC BARRIER) & EGG RESET PANEL
// ─────────────────────────────────────────────────────────────────────────────

export const EGG_RESET_WAVE_INTERVAL_MS = 120_000; // 2 minutes between automatic Opaque Layer waves
export const EGG_RESET_WAVE_DURATION_MS = 10_000;  // 10 seconds opaque barrier duration

// Different money level required to manually reset each Boss Level (Lv.1 -> Lv.50)
export function getBossEggResetCost(levelId: number, luckyBoost = false): number {
  const lv = Math.max(1, Math.min(50, Math.floor(levelId)));
  const commonEgg = getEggForLevelRarity(lv, 0);
  const raw = Math.max(200, Math.round((commonEgg?.baseValue ?? 200) * 3.0));
  const scaled = luckyBoost ? Math.round(raw * 2.5) : raw;
  if (scaled < 1000) return Math.round(scaled / 25) * 25;
  const pow = Math.pow(10, Math.floor(Math.log10(scaled)) - 2);
  return Math.round(scaled / pow) * pow;
}

// Master "Reset All 50 Bosses + Trigger 10s Opaque Wave" cost
export function getAllBossesEggResetCost(luckyBoost = false): number {
  const base = 25_000;
  return luckyBoost ? base * 3 : base;
}

// ─────────────────────────────────────────────────────────────────────────────
// 13. LOW-COST LUCKY WHEEL (CHEAP $100 OR 15 TP SPIN · ANTI-EXPLOIT EV)
// ─────────────────────────────────────────────────────────────────────────────

export const LUCKY_WHEEL_MONEY_COST = 100;
export const LUCKY_WHEEL_TP_COST = 15;
export const LUCKY_WHEEL_COOLDOWN_MS = 3_000;

// Brutal "Very Bad Luck" Odds — 1 Spin Per Day (94% bad/tiny outcomes, 2% total pet chance!)
export const LUCKY_WHEEL_SLICES: LuckyWheelSlice[] = [
  { index: 0, label: 'BUST! Nothing ($0)', shortLabel: 'BUST $0', color: '#334155', weight: 38, kind: 'nothing', amount: 0 },
  { index: 1, label: 'Cursed Pebble (+$1)', shortLabel: '+$1', color: '#475569', weight: 24, kind: 'money', amount: 1 },
  { index: 2, label: 'Trip & Fall (+1 TP)', shortLabel: '+1 TP', color: '#64748b', weight: 15, kind: 'tp', amount: 1 },
  { index: 3, label: 'Pocket Lint (+$5)', shortLabel: '+$5', color: '#0f766e', weight: 10, kind: 'money', amount: 5 },
  { index: 4, label: 'Dusty Coin (+$15)', shortLabel: '+$15', color: '#0284c7', weight: 7, kind: 'money', amount: 15 },
  { index: 5, label: 'Small Relief (+10 TP)', shortLabel: '+10 TP', color: '#4f46e5', weight: 4, kind: 'tp', amount: 10 },
  { index: 6, label: 'Lucky Pet (Rare!)', shortLabel: 'Pet 1.5%', color: '#f97316', weight: 1.5, kind: 'pet', amount: 1 },
  { index: 7, label: 'MYTHIC RAINBOW PET', shortLabel: 'MYTHIC!', color: '#a855f7', weight: 0.5, kind: 'mythic_pet', amount: 1 },
];

export function rollLuckyWheelSlice(): LuckyWheelSlice {
  const total = LUCKY_WHEEL_SLICES.reduce((s, x) => s + x.weight, 0);
  let r = Math.random() * total;
  for (const slice of LUCKY_WHEEL_SLICES) {
    r -= slice.weight;
    if (r <= 0) return slice;
  }
  return LUCKY_WHEEL_SLICES[0];
}

// ─────────────────────────────────────────────────────────────────────────────
// 14. BOSS WEAPON ARMORY (8 TIERS ENDING WITH ULTRA-COSTLY BOSS-KILLER WEAPON!)
// ─────────────────────────────────────────────────────────────────────────────

export const WEAPONS: WeaponDef[] = [
  {
    id: 'wpn_iron_blade',
    name: 'Iron Hunter Blade',
    tier: 1,
    cost: 2_500,
    damage: 4_500,
    range: 18,
    primaryColor: '#cbd5e1',
    accentColor: '#64748b',
    glowColor: '#38bdf8',
    style: 'blade',
    tagline: 'Starter Boss-Hunting Sword',
    description: 'Forged steel blade capable of slaying early Farm & Jungle Bosses and clearing minions.',
  },
  {
    id: 'wpn_crimson_katana',
    name: 'Crimson Fang Katana',
    tier: 2,
    cost: 45_000,
    damage: 14_000,
    range: 22,
    primaryColor: '#dc2626',
    accentColor: '#facc15',
    glowColor: '#ef4444',
    style: 'katana',
    tagline: 'Razor-Fast Scarlet Edge',
    description: 'High-velocity twin-folded katana that slices cleanly through Desert & Tundra guardians.',
  },
  {
    id: 'wpn_frost_hammer',
    name: 'Frostbite Warhammer',
    tier: 3,
    cost: 850_000,
    damage: 38_000,
    range: 26,
    primaryColor: '#38bdf8',
    accentColor: '#e0f2fe',
    glowColor: '#7dd3fc',
    style: 'hammer',
    tagline: 'Glacial Armor Crusher',
    description: 'Heavy permafrost maul delivering shockwave blows against towering Volcano & Ocean Bosses.',
  },
  {
    id: 'wpn_dragon_greatsword',
    name: 'Volcanic Dragon Greatsword',
    tier: 4,
    cost: 25_000_000,
    damage: 95_000,
    range: 30,
    primaryColor: '#ea580c',
    accentColor: '#fde047',
    glowColor: '#f97316',
    style: 'greatsword',
    tagline: 'Molten Caldera Claymore',
    description: 'Blazing magma-core claymore forged to fell mid-arena titans and break Animus shields.',
  },
  {
    id: 'wpn_abyssal_scythe',
    name: 'Abyssal Plasma Scythe',
    tier: 5,
    cost: 1_500_000_000,
    damage: 220_000,
    range: 36,
    primaryColor: '#7e22ce',
    accentColor: '#22d3ee',
    glowColor: '#c084fc',
    style: 'scythe',
    tagline: 'Trench Reaper Cleave',
    description: 'Arcane plasma scythe that sweeps wide across Crystal & Sky Bosses and Elite Minions.',
  },
  {
    id: 'wpn_celestial_halberd',
    name: 'Celestial Rail-Halberd',
    tier: 6,
    cost: 120_000_000_000,
    damage: 520_000,
    range: 42,
    primaryColor: '#eab308',
    accentColor: '#38bdf8',
    glowColor: '#fef08a',
    style: 'halberd',
    tagline: 'Stratosphere Storm Spear',
    description: 'Long-reach celestial railgun halberd engineered for Level 35–48 cosmic titans.',
  },
  {
    id: 'wpn_void_cleaver',
    name: 'Void Singularity Cleaver',
    tier: 7,
    cost: 25_000_000_000_000,
    damage: 1_350_000,
    range: 48,
    primaryColor: '#0f172a',
    accentColor: '#ec4899',
    glowColor: '#a855f7',
    style: 'cleaver',
    tagline: 'Gravity-Rift Executioner',
    description: 'Warps gravity with every swing — shreds Level 50 guardians and decimates Animus.',
  },
  {
    id: 'wpn_eternal_godslayer',
    name: 'ETERNAL GODSLAYER OBLITERATOR',
    tier: 8,
    cost: 5_000_000_000_000_000,
    damage: 9_999_999,
    range: 58,
    primaryColor: '#facc15',
    accentColor: '#ef4444',
    glowColor: '#fef08a',
    style: 'godslayer',
    tagline: 'MOST COSTLY ULTIMATE BOSS-KILLER WEAPON',
    description: 'The supreme, most expensive relic in the Armory. Annihilates ANY of the 50 Bosses and obliterates the Final Boss ANIMUS WITCH HUNTER!',
  },
];

export const WEAPON_MAP: Record<string, WeaponDef> = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));

export function getWeaponDef(id: string | null | undefined): WeaponDef | null {
  return id ? WEAPON_MAP[id] ?? null : null;
}

// Level 1..50 Boss HP & Kill Bounty Scaling
export function getLevelBossMaxHp(levelId: number): number {
  const lv = Math.max(1, Math.min(50, Math.floor(levelId)));
  return Math.round(12_000 * Math.pow(1.152, lv - 1));
}

export function getLevelBossBounty(levelId: number): number {
  const lv = Math.max(1, Math.min(50, Math.floor(levelId)));
  const commonEgg = getEggForLevelRarity(lv, 0);
  return Math.max(250, Math.round((commonEgg?.baseValue ?? 250) * 1.8));
}


