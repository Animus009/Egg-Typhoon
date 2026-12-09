export type Rarity =
  | 'Common'
  | 'Uncommon'
  | 'Rare'
  | 'Epic'
  | 'Mystical'
  | 'Legendary'
  | 'Divine';

export const RARITY_ORDER: Rarity[] = [
  'Common',
  'Uncommon',
  'Rare',
  'Epic',
  'Mystical',
  'Legendary',
  'Divine',
];

export const RARITY_STYLE: Record<
  Rarity,
  {
    hex: string;
    glow: string;
    bg: string;
    text: string;
    border: string;
    tierIndex: number;
    hatchMinSec: number;
    hatchMaxSec: number;
  }
> = {
  Common: {
    hex: '#94a3b8',
    glow: '#cbd5e1',
    bg: 'rgba(148, 163, 184, 0.14)',
    text: '#e2e8f0',
    border: 'rgba(148, 163, 184, 0.35)',
    tierIndex: 0,
    hatchMinSec: 5,
    hatchMaxSec: 8,
  },
  Uncommon: {
    hex: '#22c55e',
    glow: '#4ade80',
    bg: 'rgba(34, 197, 94, 0.15)',
    text: '#86efac',
    border: 'rgba(34, 197, 94, 0.42)',
    tierIndex: 1,
    hatchMinSec: 8,
    hatchMaxSec: 12,
  },
  Rare: {
    hex: '#3b82f6',
    glow: '#60a5fa',
    bg: 'rgba(59, 130, 246, 0.16)',
    text: '#93c5fd',
    border: 'rgba(59, 130, 246, 0.48)',
    tierIndex: 2,
    hatchMinSec: 14,
    hatchMaxSec: 22,
  },
  Epic: {
    hex: '#a855f7',
    glow: '#c084fc',
    bg: 'rgba(168, 85, 247, 0.18)',
    text: '#d8b4fe',
    border: 'rgba(168, 85, 247, 0.5)',
    tierIndex: 3,
    hatchMinSec: 25,
    hatchMaxSec: 40,
  },
  Mystical: {
    hex: '#ec4899',
    glow: '#f472b6',
    bg: 'rgba(236, 72, 153, 0.2)',
    text: '#f9a8d4',
    border: 'rgba(244, 114, 182, 0.55)',
    tierIndex: 4,
    hatchMinSec: 45,
    hatchMaxSec: 70,
  },
  Legendary: {
    hex: '#f59e0b',
    glow: '#fbbf24',
    bg: 'rgba(245, 158, 11, 0.2)',
    text: '#fcd34d',
    border: 'rgba(251, 191, 36, 0.6)',
    tierIndex: 5,
    hatchMinSec: 75,
    hatchMaxSec: 120,
  },
  Divine: {
    hex: '#14b8a6',
    glow: '#fef08a',
    bg: 'rgba(20, 184, 166, 0.22)',
    text: '#fef08a',
    border: 'rgba(250, 204, 21, 0.72)',
    tierIndex: 6,
    hatchMinSec: 120,
    hatchMaxSec: 180,
  },
};

export type EggSize = 'Tiny' | 'Small' | 'Normal' | 'Large' | 'Giant' | 'Mega';

export const EGG_SIZE_ORDER: EggSize[] = ['Tiny', 'Small', 'Normal', 'Large', 'Giant', 'Mega'];

export const EGG_SIZE_CONFIG: Record<
  EggSize,
  {
    worldScale: number;
    carryScale: number;
    petScale: number;
    incomeMult: number;
    glowMult: number;
    weight: number;
    color: string;
  }
> = {
  Tiny: {
    worldScale: 0.65,
    carryScale: 0.52,
    petScale: 0.75,
    incomeMult: 0.85,
    glowMult: 0.7,
    weight: 16,
    color: '#94a3b8',
  },
  Small: {
    worldScale: 0.82,
    carryScale: 0.64,
    petScale: 0.88,
    incomeMult: 0.95,
    glowMult: 0.85,
    weight: 24,
    color: '#cbd5e1',
  },
  Normal: {
    worldScale: 1.0,
    carryScale: 0.74,
    petScale: 1.0,
    incomeMult: 1.0,
    glowMult: 1.0,
    weight: 32,
    color: '#e2e8f0',
  },
  Large: {
    worldScale: 1.26,
    carryScale: 0.88,
    petScale: 1.18,
    incomeMult: 1.35,
    glowMult: 1.25,
    weight: 15,
    color: '#60a5fa',
  },
  Giant: {
    worldScale: 1.56,
    carryScale: 1.02,
    petScale: 1.38,
    incomeMult: 1.85,
    glowMult: 1.55,
    weight: 9,
    color: '#c084fc',
  },
  Mega: {
    worldScale: 1.88,
    carryScale: 1.14,
    petScale: 1.62,
    incomeMult: 2.75,
    glowMult: 2.0,
    weight: 4,
    color: '#facc15',
  },
};

export function rollRandomEggSize(): EggSize {
  const total = EGG_SIZE_ORDER.reduce((acc, s) => acc + EGG_SIZE_CONFIG[s].weight, 0);
  let r = Math.random() * total;
  for (const s of EGG_SIZE_ORDER) {
    r -= EGG_SIZE_CONFIG[s].weight;
    if (r <= 0) return s;
  }
  return 'Normal';
}

const SUFFIXES = [
  '',
  'K',
  'M',
  'B',
  'T',
  'Qa',
  'Qi',
  'Sx',
  'Sp',
  'Oc',
  'No',
  'Dc',
  'Ud',
  'Dd',
  'Td',
  'Qad',
  'Qid',
  'Sxd',
  'Spd',
  'Ocd',
  'Nod',
  'Vg',
];

export function formatMoney(amount: number): string {
  if (!Number.isFinite(amount)) return '$∞';
  const neg = amount < 0;
  const abs = Math.abs(amount);
  if (abs < 1000) {
    const val = abs < 10 && abs !== Math.floor(abs) ? abs.toFixed(1) : Math.floor(abs).toString();
    return `${neg ? '-' : ''}$${val}`;
  }
  const tier = Math.min(SUFFIXES.length - 1, Math.floor(Math.log10(abs) / 3));
  const scaled = abs / Math.pow(10, tier * 3);
  const formatted = scaled >= 100 ? scaled.toFixed(0) : scaled >= 10 ? scaled.toFixed(1) : scaled.toFixed(2);
  return `${neg ? '-' : ''}$${formatted.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}${SUFFIXES[tier]}`;
}

export function formatNumber(amount: number): string {
  return formatMoney(amount).replace(/^\$/, '');
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return remM > 0 ? `${h}h ${remM}m` : `${h}h`;
}
