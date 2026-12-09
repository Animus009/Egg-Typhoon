import * as THREE from 'three';
import { AURAS, GLOVES, MUTATION_STYLE, OUTFITS, SHOES } from '../shared/catalog.ts';
import { EGG_SIZE_CONFIG, RARITY_STYLE, type EggSize } from '../shared/format.ts';
import type {
  AnimationState,
  BossDef,
  EggDef,
  FinalBossState,
  PetDef,
  PetMutation,
  PlayerCustomization,
  WeaponDef,
} from '../shared/types.ts';
import {
  getAnimusBossArmorTexture,
  getBossSurfaceTexture,
  getContactShadowTexture,
  getEggTexture,
  getMinionArmorTexture,
  getMinionBumpTexture,
  getMinionMaskTexture,
  getMinionSigilTexture,
  getOrganicBumpTexture,
  getZzzTexture,
} from './textures.ts';

// Shared high-resolution sculpted ovoid lathe egg geometry (bottom-center pivot at y = 0)
let cachedEggLathe: THREE.LatheGeometry | null = null;
function getEggLatheGeometry(): THREE.LatheGeometry {
  if (cachedEggLathe) return cachedEggLathe;
  const pts: THREE.Vector2[] = [];
  const steps = 32;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * Math.PI;
    // Sculpted iconic ovoid profile: fuller rounded bottom belly tapering smoothly to a refined apex
    const asym = 0.485 + 0.085 * Math.cos(angle) - 0.03 * Math.cos(angle * 2);
    const r = Math.sin(angle) * asym;
    const y = (1 - Math.cos(angle)) * 0.61;
    pts.push(new THREE.Vector2(Math.max(0.002, r), y));
  }
  cachedEggLathe = new THREE.LatheGeometry(pts, 36);
  cachedEggLathe.computeVertexNormals();
  return cachedEggLathe;
}

function makeContactShadow(radius: number): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.03;
  return mesh;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. PROCEDURAL EGG MODEL (350 EGGS × 6 RANDOMIZED SIZES × PROGRESSIVE CRACKS)
// ─────────────────────────────────────────────────────────────────────────────

export function buildEggMesh(
  egg: EggDef,
  size: EggSize = 'Normal',
  crackStage: 0 | 1 | 2 = 0,
  scaleOverride?: number
): THREE.Group {
  const group = new THREE.Group();
  const tier = RARITY_STYLE[egg.rarity].tierIndex;
  const sizeCfg = EGG_SIZE_CONFIG[size] ?? EGG_SIZE_CONFIG.Normal;
  const tex = getEggTexture(egg, crackStage);

  const shellMat = new THREE.MeshPhysicalMaterial({
    map: tex,
    roughness: Math.max(0.14, 0.36 - tier * 0.032),
    metalness: tier >= 5 ? 0.34 : tier >= 3 ? 0.18 : 0.05,
    clearcoat: 0.94,
    clearcoatRoughness: 0.11,
    reflectivity: 0.9,
    sheen: tier >= 2 ? 0.35 : 0.15,
    sheenColor: new THREE.Color(egg.glowColor),
    emissive: new THREE.Color(crackStage === 2 ? '#fde047' : egg.glowColor),
    emissiveIntensity:
      (tier >= 5 ? 0.34 : tier >= 3 ? 0.18 : 0.06) * sizeCfg.glowMult + (crackStage === 2 ? 0.28 : 0),
  });

  const shell = new THREE.Mesh(getEggLatheGeometry(), shellMat);
  shell.castShadow = true;
  shell.receiveShadow = true;
  group.add(shell);

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(egg.glowColor),
    metalness: 0.88,
    roughness: 0.14,
    clearcoat: 0.9,
    emissive: new THREE.Color(egg.glowColor),
    emissiveIntensity: (tier >= 5 ? 0.52 : 0.24) * sizeCfg.glowMult,
  });

  const gemMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ffffff').lerp(new THREE.Color(egg.glowColor), 0.55),
    metalness: 0.25,
    roughness: 0.06,
    clearcoat: 1.0,
    emissive: new THREE.Color(egg.glowColor),
    emissiveIntensity: 0.65,
  });

  // Exclusive ANIMUS WITCH HUNTER EGG bespoke dark-arcane crown, twin obsidian horns & runic aura
  if (egg.id === 'egg_animus_witch_hunter') {
    const darkMetal = new THREE.MeshStandardMaterial({
      color: '#1e1b2e',
      metalness: 0.9,
      roughness: 0.16,
      emissive: '#581c87',
      emissiveIntensity: 0.45,
    });
    const crimsonRune = new THREE.MeshStandardMaterial({
      color: '#f43f5e',
      emissive: '#e11d48',
      emissiveIntensity: 1.35,
      roughness: 0.1,
    });
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.56, 7), darkMetal);
      horn.position.set(sx * 0.34, 1.12, 0);
      horn.rotation.z = sx * -0.45;
      group.add(horn);
    }
    const runeHalo1 = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.032, 10, 32), crimsonRune);
    runeHalo1.rotation.x = Math.PI / 2;
    runeHalo1.position.y = 0.62;
    const runeHalo2 = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.025, 10, 32), accentMat);
    runeHalo2.rotation.set(0.7, 0.4, 0);
    runeHalo2.position.y = 0.66;
    group.add(runeHalo1, runeHalo2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), crimsonRune);
      shard.position.set(Math.cos(a) * 0.62, 0.45 + (i % 2) * 0.4, Math.sin(a) * 0.62);
      group.add(shard);
    }
  }

  // Sculpted decorative base cradle ring so every egg feels like a prized collectible
  if (tier >= 1) {
    const cradle = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.028, 10, 28), accentMat);
    cradle.rotation.x = Math.PI / 2;
    cradle.position.y = 0.08;
    group.add(cradle);
  }

  if (egg.silhouette === 'ridged') {
    for (let i = 0; i < 3; i++) {
      const y = 0.36 + i * 0.24;
      const rad = 0.49 - Math.abs(i - 0.6) * 0.065;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.032, 10, 28), accentMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      group.add(ring);
    }
    for (let g = 0; g < 6; g++) {
      const a = (g / 6) * Math.PI * 2;
      const stud = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), gemMat);
      stud.position.set(Math.cos(a) * 0.51, 0.6, Math.sin(a) * 0.51);
      group.add(stud);
    }
  } else if (egg.silhouette === 'crowned') {
    const crownBase = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.042, 10, 24), accentMat);
    crownBase.rotation.x = Math.PI / 2;
    crownBase.position.y = 1.22;
    group.add(crownBase);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.19, 6), accentMat);
      tip.position.set(Math.cos(a) * 0.175, 1.33, Math.sin(a) * 0.175);
      tip.rotation.z = -Math.cos(a) * 0.2;
      tip.rotation.x = Math.sin(a) * 0.2;
      group.add(tip);
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), gemMat);
      pearl.position.set(Math.cos(a) * 0.19, 1.43, Math.sin(a) * 0.19);
      group.add(pearl);
    }
    const centerGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), gemMat);
    centerGem.position.y = 1.38;
    group.add(centerGem);
  } else if (egg.silhouette === 'faceted') {
    const prism = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.62, 0),
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(egg.glowColor),
        transparent: true,
        opacity: 0.24,
        roughness: 0.06,
        metalness: 0.35,
        clearcoat: 1.0,
        depthWrite: false,
      })
    );
    prism.position.y = 0.62;
    prism.scale.set(0.92, 1.24, 0.92);
    group.add(prism);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), gemMat);
      shard.scale.set(0.65, 1.65, 0.65);
      shard.position.set(Math.cos(a) * 0.56, 0.64, Math.sin(a) * 0.56);
      group.add(shard);
    }
  } else if (egg.silhouette === 'spiked') {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.026, 8, 24), accentMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.56;
    group.add(collar);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.3, 6), accentMat);
      spike.position.set(Math.cos(a) * 0.49, 0.58, Math.sin(a) * 0.49);
      spike.rotation.z = -Math.cos(a) * 1.12;
      spike.rotation.x = Math.sin(a) * 1.12;
      group.add(spike);
      const tipGem = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), gemMat);
      tipGem.position.set(Math.cos(a) * 0.64, 0.64, Math.sin(a) * 0.64);
      group.add(tipGem);
    }
  } else if (egg.silhouette === 'winged') {
    // Sculpted layered 3-feather wings on both sides
    for (const side of [-1, 1]) {
      const wingGrp = new THREE.Group();
      wingGrp.position.set(side * 0.46, 0.72, -0.06);
      wingGrp.rotation.y = side * -0.28;
      wingGrp.rotation.z = side * 0.25;
      for (let f = 0; f < 3; f++) {
        const feather = new THREE.Mesh(
          new THREE.ConeGeometry(0.095 - f * 0.014, 0.44 - f * 0.06, 6),
          f === 0 ? gemMat : accentMat
        );
        feather.scale.set(0.95, 1.0, 0.26);
        feather.position.set(side * (0.14 + f * 0.05), 0.09 - f * 0.12, -f * 0.03);
        feather.rotation.z = side * (-1.15 - f * 0.28);
        wingGrp.add(feather);
      }
      group.add(wingGrp);
    }
  } else if (egg.silhouette === 'orbited') {
    const halo = new THREE.Group();
    halo.position.y = 0.64;
    halo.rotation.x = Math.PI * 0.34;
    halo.name = 'orbitRing';
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.032, 12, 36), accentMat);
    halo.add(ring1);
    for (let s = 0; s < 3; s++) {
      const a = (s / 3) * Math.PI * 2;
      const sat = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), gemMat);
      sat.position.set(Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0);
      halo.add(sat);
    }
    group.add(halo);

    const halo2 = new THREE.Group();
    halo2.position.y = 0.64;
    halo2.rotation.x = -Math.PI * 0.34;
    halo2.rotation.y = Math.PI * 0.25;
    halo2.name = 'orbitRing2';
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.61, 0.024, 10, 32), gemMat);
    halo2.add(ring2);
    group.add(halo2);
  }

  if (tier >= 4 || size === 'Giant' || size === 'Mega') {
    const auraColor = size === 'Mega' ? '#facc15' : size === 'Giant' ? '#c084fc' : egg.glowColor;
    const aura = new THREE.Mesh(
      new THREE.TorusGeometry(0.58, 0.028, 10, 28),
      new THREE.MeshBasicMaterial({
        color: auraColor,
        transparent: true,
        opacity: size === 'Mega' || size === 'Giant' ? 0.85 : 0.55,
      })
    );
    aura.rotation.x = Math.PI / 2;
    aura.position.y = 0.1;
    group.add(aura);
  }

  group.scale.setScalar(scaleOverride ?? sizeCfg.worldScale);
  return group;
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. STYLIZED PLAYER CHARACTER RIG (SHOES, GLOVES, AURAS, FLY, KNOCKDOWN)
// ─────────────────────────────────────────────────────────────────────────────

export interface PlayerRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  carryMount: THREE.Group;
  weaponMount: THREE.Group;
  dizzyRing: THREE.Group;
  auraMesh: THREE.Mesh | null;
  carriedEggKey: string | null;
  equippedWeaponKey: string | null;
  customizationKey: string;
  stridePhase: number;
}

export function buildWeaponMesh(weapon: WeaponDef): THREE.Group {
  const grp = new THREE.Group();
  const bladeMat = new THREE.MeshStandardMaterial({
    color: weapon.primaryColor,
    emissive: new THREE.Color(weapon.glowColor),
    emissiveIntensity: weapon.style === 'godslayer' ? 1.25 : 0.65,
    metalness: 0.85,
    roughness: 0.16,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: weapon.glowColor,
    emissive: new THREE.Color(weapon.glowColor),
    emissiveIntensity: 0.9,
    metalness: 0.78,
    roughness: 0.2,
  });
  const handleMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.65,
    metalness: 0.35,
  });

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.42, 8), handleMat);
  handle.position.y = 0.06;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.12), accentMat);
  guard.position.y = 0.28;
  grp.add(handle, guard);

  if (weapon.style === 'hammer') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.05, 8), handleMat);
    shaft.position.y = 0.62;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.36), bladeMat);
    head.position.y = 1.18;
    const rune = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 8, 16), accentMat);
    rune.position.y = 1.18;
    grp.add(shaft, head, rune);
  } else if (weapon.style === 'scythe') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.55, 8), handleMat);
    pole.position.y = 0.82;
    const crescent = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.08, 8, 20, Math.PI * 0.82), bladeMat);
    crescent.position.set(0.32, 1.48, 0);
    crescent.rotation.z = -0.35;
    grp.add(pole, crescent);
  } else if (weapon.style === 'halberd') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.6, 8), handleMat);
    pole.position.y = 0.85;
    const axe = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.46, 0.08), bladeMat);
    axe.position.set(0.2, 1.38, 0);
    const spear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.56, 4), accentMat);
    spear.position.y = 1.88;
    grp.add(pole, axe, spear);
  } else if (weapon.style === 'godslayer') {
    // Supreme Most Costly Boss-Killer Weapon: ETERNAL GODSLAYER OBLITERATOR
    const wideGuard = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.16, 0.18), accentMat);
    wideGuard.position.y = 0.32;
    const coreBlade = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.72, 0.1), bladeMat);
    coreBlade.position.y = 1.2;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.52, 4), accentMat);
    tip.position.y = 2.3;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.045, 10, 24), accentMat);
    halo.position.y = 1.05;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), accentMat);
    gem.position.set(0, 0.34, 0.12);
    grp.add(wideGuard, coreBlade, tip, halo, gem);
  } else {
    // blade, katana, greatsword, cleaver
    const width = weapon.style === 'cleaver' ? 0.3 : weapon.style === 'greatsword' ? 0.22 : weapon.style === 'katana' ? 0.1 : 0.15;
    const len = weapon.style === 'katana' ? 1.45 : weapon.style === 'greatsword' ? 1.55 : weapon.style === 'cleaver' ? 1.48 : 1.15;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(width, len, 0.07), bladeMat);
    blade.position.y = 0.3 + len / 2;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(width * 0.72, 0.32, 4), accentMat);
    tip.position.y = 0.3 + len + 0.15;
    grp.add(blade, tip);
  }

  grp.rotation.x = Math.PI * 0.42;
  return grp;
}

export function buildPlayerRig(custom: PlayerCustomization): PlayerRig {
  const outfit = OUTFITS.find((o) => o.id === custom.outfitId) ?? OUTFITS[0];
  const shoeDef = SHOES.find((s) => s.id === custom.shoesId) ?? SHOES[0];
  const gloveDef = GLOVES.find((g) => g.id === custom.glovesId) ?? GLOVES[0];
  const auraDef = AURAS.find((a) => a.id === custom.auraId) ?? AURAS[0];

  const root = new THREE.Group();
  root.add(makeContactShadow(0.75));

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinMat = new THREE.MeshStandardMaterial({ color: custom.skinTone, roughness: 0.62, metalness: 0.02 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: outfit.shirt, roughness: 0.54, metalness: 0.1 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: outfit.pants, roughness: 0.72, metalness: 0.05 });
  const bootMat = new THREE.MeshStandardMaterial({
    color: shoeDef.color,
    roughness: 0.36,
    metalness: custom.shoesId === 'gold' ? 0.78 : 0.24,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: shoeDef.sole,
    emissive: custom.shoesId === 'void' || custom.shoesId === 'blaze' ? shoeDef.sole : '#000000',
    emissiveIntensity: custom.shoesId === 'void' || custom.shoesId === 'blaze' ? 0.35 : 0,
    roughness: 0.35,
  });
  const handMat = gloveDef.color
    ? new THREE.MeshStandardMaterial({
        color: gloveDef.color,
        roughness: 0.35,
        metalness: custom.glovesId === 'royal' ? 0.72 : 0.2,
        emissive: custom.glovesId === 'neon' || custom.glovesId === 'flame' ? gloveDef.color : '#000000',
        emissiveIntensity: custom.glovesId === 'neon' || custom.glovesId === 'flame' ? 0.42 : 0,
      })
    : skinMat;
  const accentMat = new THREE.MeshStandardMaterial({ color: outfit.accent, roughness: 0.25, metalness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#271e1a', roughness: 0.78 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.15 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.76, 0.38), shirtMat);
  torso.position.y = 1.18;
  torso.castShadow = true;
  bodyGroup.add(torso);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.13, 0.42), bootMat);
  belt.position.y = 0.86;
  bodyGroup.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.06), accentMat);
  buckle.position.set(0, 0.86, 0.21);
  bodyGroup.add(buckle);

  const makeLeg = (xOff: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(xOff, 0.82, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.56, 0.26), pantsMat);
    thigh.position.y = -0.28;
    thigh.castShadow = true;
    leg.add(thigh);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.36), bootMat);
    boot.position.set(0, -0.66, 0.04);
    boot.castShadow = true;
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.38), soleMat);
    sole.position.set(0, -0.78, 0.04);
    leg.add(boot, sole);
    return leg;
  };
  const leftLeg = makeLeg(-0.18);
  const rightLeg = makeLeg(0.18);
  bodyGroup.add(leftLeg, rightLeg);

  const makeArm = (xOff: number): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(xOff, 1.48, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.44, 0.22), shirtMat);
    sleeve.position.y = -0.2;
    sleeve.castShadow = true;
    arm.add(sleeve);
    if (gloveDef.color) {
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.1, 0.25), handMat);
      cuff.position.y = -0.41;
      arm.add(cuff);
    }
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), handMat);
    hand.position.y = -0.49;
    arm.add(hand);
    return arm;
  };
  const leftArm = makeArm(-0.46);
  const rightArm = makeArm(0.46);
  bodyGroup.add(leftArm, rightArm);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.62, 0);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 0.5), skinMat);
  head.position.y = 0.26;
  head.castShadow = true;
  headGroup.add(head);

  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.2, 0.54), hairMat);
  hair.position.set(0, 0.47, -0.02);
  headGroup.add(hair);

  for (const sx of [-0.12, 0.12]) {
    const eyeW = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 0.04), whiteMat);
    eyeW.position.set(sx, 0.28, 0.245);
    headGroup.add(eyeW);
    const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.075, 0.05), eyeMat);
    pupil.position.set(sx, 0.28, 0.255);
    headGroup.add(pupil);
  }

  // Hat customization
  if (custom.hatId === 'explorer') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.06, 16), bootMat);
    brim.position.y = 0.55;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.26, 14), bootMat);
    crown.position.y = 0.69;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.295, 0.07, 14), accentMat);
    band.position.y = 0.6;
    headGroup.add(brim, crown, band);
  } else if (custom.hatId === 'crown') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.24, 0.16, 10), accentMat);
    base.position.y = 0.6;
    headGroup.add(base);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const p = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 4), accentMat);
      p.position.set(Math.cos(a) * 0.22, 0.74, Math.sin(a) * 0.22);
      headGroup.add(p);
    }
  } else if (custom.hatId === 'cap') {
    const capTop = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.2, 0.56), accentMat);
    capTop.position.set(0, 0.56, 0);
    const bill = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.34), shirtMat);
    bill.position.set(0, 0.49, 0.36);
    headGroup.add(capTop, bill);
  } else if (custom.hatId === 'horned') {
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(0.31, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.78, roughness: 0.25 })
    );
    helm.position.y = 0.48;
    headGroup.add(helm);
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.36, 8), accentMat);
      horn.position.set(sx * 0.34, 0.7, 0);
      horn.rotation.z = sx * -0.65;
      headGroup.add(horn);
    }
  } else if (custom.hatId === 'halo') {
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.04, 10, 24),
      new THREE.MeshStandardMaterial({
        color: '#fef08a',
        emissive: '#facc15',
        emissiveIntensity: 0.85,
        metalness: 0.9,
        roughness: 0.1,
      })
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.78;
    headGroup.add(halo);
  }

  // Back Accessories
  if (custom.accessoryId === 'backpack') {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.56, 0.24), bootMat);
    pack.position.set(0, 1.22, -0.3);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.26), accentMat);
    flap.position.set(0, 1.44, -0.3);
    bodyGroup.add(pack, flap);
  } else if (custom.accessoryId === 'cape') {
    const cape = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.96, 0.06), accentMat);
    cape.position.set(0, 1.08, -0.25);
    cape.rotation.x = 0.12;
    bodyGroup.add(cape);
  } else if (custom.accessoryId === 'wings') {
    const wingMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      emissive: outfit.accent,
      emissiveIntensity: 0.24,
      roughness: 0.3,
    });
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 0.07), wingMat);
      wing.position.set(sx * 0.52, 1.36, -0.26);
      wing.rotation.y = sx * -0.4;
      wing.rotation.z = sx * 0.25;
      bodyGroup.add(wing);
    }
  } else if (custom.accessoryId === 'jetpack') {
    const metal = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.85, roughness: 0.2 });
    for (const sx of [-0.17, 0.17]) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.54, 10), metal);
      tank.position.set(sx, 1.24, -0.28);
      const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 8), accentMat);
      nozzle.position.set(sx, 0.92, -0.28);
      bodyGroup.add(tank, nozzle);
    }
  }

  // Player Aura Ring
  let auraMesh: THREE.Mesh | null = null;
  if (auraDef.color) {
    auraMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.86, 0.055, 8, 28),
      new THREE.MeshBasicMaterial({
        color: auraDef.color,
        transparent: true,
        opacity: 0.72,
      })
    );
    auraMesh.rotation.x = Math.PI / 2;
    auraMesh.position.y = 0.16;
    root.add(auraMesh);
  }

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.49, 0.12);
  rightArm.add(weaponMount);

  const carryMount = new THREE.Group();
  carryMount.position.set(0, 0.92, 0.62);
  bodyGroup.add(carryMount);

  const dizzyRing = new THREE.Group();
  dizzyRing.position.set(0, 0.85, 0);
  const starMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), starMat);
    star.position.set(Math.cos(a) * 0.46, 0, Math.sin(a) * 0.46);
    dizzyRing.add(star);
  }
  dizzyRing.visible = false;
  headGroup.add(dizzyRing);

  return {
    root,
    bodyGroup,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    carryMount,
    weaponMount,
    dizzyRing,
    auraMesh,
    carriedEggKey: null,
    equippedWeaponKey: null,
    customizationKey: JSON.stringify(custom),
    stridePhase: 0,
  };
}

export function updatePlayerRigAnim(
  rig: PlayerRig,
  anim: AnimationState,
  time: number,
  carrying: boolean,
  dt = 0.016,
  speedRatio = 1,
  turnRate = 0
): void {
  const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
  const damp = (cur: number, target: number, lambda: number) =>
    THREE.MathUtils.damp(cur, target, lambda, safeDt);

  if (rig.auraMesh) {
    rig.auraMesh.rotation.z = time * 2.2;
    const pulse = 0.94 + Math.sin(time * 4.5) * 0.08;
    rig.auraMesh.scale.setScalar(pulse);
  }

  const isHeavyCarry = anim === 'carry_heavy';
  const isMoving =
    anim === 'walk' ||
    anim === 'run' ||
    anim === 'sprint' ||
    anim === 'carry' ||
    anim === 'carry_heavy' ||
    anim === 'treadmill';

  // Dizzy ring stays hidden (instant get-up, never fainting on the floor)
  rig.dizzyRing.visible = false;

  let tBodyY = 0;
  let tBodyRotX = 0;
  let tBodyRotZ = 0;
  let tBodyRotY = 0;
  let tHeadRotX = 0;
  let tLeftLegX = 0;
  let tRightLegX = 0;
  let tLeftArmX = 0;
  let tRightArmX = 0;
  let tLeftArmZ = 0;
  let tRightArmZ = 0;
  let blendLambda = 16;

  if (anim === 'fly') {
    tBodyY = 0.16 + Math.sin(time * 4.5) * 0.12;
    tBodyRotX = 0.24;
    tLeftArmX = carrying ? -1.15 : 0.45;
    tRightArmX = carrying ? -1.15 : 0.45;
    tLeftArmZ = carrying ? -0.25 : -0.45;
    tRightArmZ = carrying ? 0.25 : 0.45;
    tLeftLegX = 0.3;
    tRightLegX = 0.18;
    blendLambda = 12;
  } else if (anim === 'jump' || anim === 'fall') {
    tLeftLegX = anim === 'jump' ? -0.48 : -0.22;
    tRightLegX = anim === 'jump' ? 0.42 : 0.26;
    tLeftArmX = carrying ? -1.2 : anim === 'jump' ? -2.05 : -1.55;
    tRightArmX = carrying ? -1.2 : anim === 'jump' ? -2.05 : -1.55;
    tLeftArmZ = carrying ? -0.22 : -0.24;
    tRightArmZ = carrying ? 0.22 : 0.24;
    tBodyY = 0;
    tBodyRotX = anim === 'fall' ? 0.1 : -0.06;
    blendLambda = 14;
  } else if (anim === 'steal') {
    tBodyY = -0.18;
    tBodyRotX = 0.38;
    tLeftArmX = -1.28 + Math.sin(time * 20) * 0.2;
    tRightArmX = -1.28 - Math.sin(time * 20) * 0.2;
    tLeftLegX = -0.24;
    tRightLegX = 0.24;
    blendLambda = 20;
  } else if (anim === 'hurt' || anim === 'knockdown' || anim === 'recover') {
    // Crisp upright recoil hop — character gets up immediately!
    tBodyY = Math.abs(Math.sin(time * 18)) * 0.12;
    tBodyRotX = -0.18;
    tLeftArmX = -1.35;
    tRightArmX = -1.35;
    tLeftArmZ = -0.25;
    tRightArmZ = 0.25;
    tLeftLegX = -0.16;
    tRightLegX = 0.16;
    blendLambda = 22;
  } else if (anim === 'victory') {
    tBodyY = Math.abs(Math.sin(time * 8)) * 0.32;
    tLeftArmX = -2.55 + Math.sin(time * 12) * 0.22;
    tRightArmX = -2.55 - Math.sin(time * 12) * 0.22;
    blendLambda = 14;
  } else if (isMoving) {
    // Continuous stride phase integration — zero limb snaps across walk -> run -> sprint!
    const clampedRatio = THREE.MathUtils.clamp(speedRatio, 0.25, 1.55);
    const baseFreq =
      anim === 'treadmill'
        ? 15.5
        : anim === 'sprint'
        ? 13.6
        : anim === 'run' || anim === 'carry'
        ? 10.6
        : anim === 'carry_heavy'
        ? 8.8
        : 7.4;
    const freq = anim === 'treadmill' ? baseFreq : baseFreq * (0.7 + clampedRatio * 0.32);
    rig.stridePhase = (rig.stridePhase + freq * safeDt) % (Math.PI * 200);

    const baseAmp =
      anim === 'treadmill'
        ? 0.92
        : anim === 'sprint'
        ? 0.9
        : anim === 'run' || anim === 'carry'
        ? 0.72
        : anim === 'carry_heavy'
        ? 0.56
        : 0.44;
    const amp = anim === 'treadmill' ? baseAmp : baseAmp * THREE.MathUtils.clamp(0.45 + clampedRatio * 0.55, 0.35, 1.08);

    const s = Math.sin(rig.stridePhase);
    const bounce = Math.abs(Math.cos(rig.stridePhase));

    tLeftLegX = s * amp;
    tRightLegX = -s * amp;
    tBodyY = bounce * (anim === 'sprint' || anim === 'treadmill' ? 0.11 : 0.085) * Math.min(1, clampedRatio);
    tBodyRotX =
      anim === 'sprint' || anim === 'treadmill'
        ? 0.2
        : isHeavyCarry
        ? -0.06
        : 0.09 * Math.min(1.15, clampedRatio);
    tBodyRotZ = THREE.MathUtils.clamp(-turnRate * 0.14, -0.18, 0.18);
    tBodyRotY = s * (anim === 'sprint' ? 0.08 : 0.05);
    tHeadRotX = -tBodyRotX * 0.45;

    if (carrying) {
      tLeftArmX = (isHeavyCarry ? -1.32 : -1.16) + Math.cos(rig.stridePhase * 2) * 0.04;
      tRightArmX = (isHeavyCarry ? -1.32 : -1.16) + Math.cos(rig.stridePhase * 2) * 0.04;
      tLeftArmZ = isHeavyCarry ? -0.34 : -0.22;
      tRightArmZ = isHeavyCarry ? 0.34 : 0.22;
    } else {
      tLeftArmX = -s * amp * 0.88;
      tRightArmX = s * amp * 0.88;
      tLeftArmZ = -0.06;
      tRightArmZ = 0.06;
    }
    blendLambda = 20;
  } else {
    tBodyY = Math.sin(time * 2.5) * 0.03;
    tBodyRotX = isHeavyCarry ? -0.04 : 0;
    if (carrying) {
      tLeftArmX = isHeavyCarry ? -1.3 : -1.15;
      tRightArmX = isHeavyCarry ? -1.3 : -1.15;
      tLeftArmZ = isHeavyCarry ? -0.34 : -0.22;
      tRightArmZ = isHeavyCarry ? 0.34 : 0.22;
    } else {
      tLeftArmX = Math.sin(time * 2.1) * 0.055;
      tRightArmX = -Math.sin(time * 2.1) * 0.055;
      tLeftArmZ = -0.04;
      tRightArmZ = 0.04;
    }
    blendLambda = 13;
  }

  rig.bodyGroup.position.y = damp(rig.bodyGroup.position.y, tBodyY, blendLambda);
  rig.bodyGroup.rotation.x = damp(rig.bodyGroup.rotation.x, tBodyRotX, blendLambda);
  rig.bodyGroup.rotation.z = damp(rig.bodyGroup.rotation.z, tBodyRotZ, blendLambda);
  rig.bodyGroup.rotation.y = damp(rig.bodyGroup.rotation.y, tBodyRotY, blendLambda);
  rig.headGroup.rotation.x = damp(rig.headGroup.rotation.x, tHeadRotX, blendLambda);
  rig.leftLeg.rotation.x = damp(rig.leftLeg.rotation.x, tLeftLegX, blendLambda);
  rig.rightLeg.rotation.x = damp(rig.rightLeg.rotation.x, tRightLegX, blendLambda);
  rig.leftArm.rotation.x = damp(rig.leftArm.rotation.x, tLeftArmX, blendLambda);
  rig.rightArm.rotation.x = damp(rig.rightArm.rotation.x, tRightArmX, blendLambda);
  rig.leftArm.rotation.z = damp(rig.leftArm.rotation.z, tLeftArmZ, blendLambda);
  rig.rightArm.rotation.z = damp(rig.rightArm.rotation.z, tRightArmZ, blendLambda);
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. 50 UNIQUE MASSIVE SLEEPING BOSS RIGS (PROGRESSIVE SCALE 2.1x -> 39.5x)
// ─────────────────────────────────────────────────────────────────────────────

export interface BossRig {
  root: THREE.Group;
  body: THREE.Group;
  headGroup: THREE.Group;
  closedEyes: THREE.Group;
  openEyes: THREE.Group;
  limbs: THREE.Object3D[];
  wings: THREE.Object3D[];
  tail: THREE.Object3D | null;
  auraRing: THREE.Mesh | null;
  alertMark: THREE.Group;
  sleepMark: THREE.Sprite;
  aggroRing: THREE.Mesh;
  bossDef: BossDef;
  baseScaleX: number;
  baseScaleY: number;
  baseScaleZ: number;
  visualHeight: number;
}

// Compute corridor-safe massive boss scaling so Lv 1 starts ~3.8m tall and Lv 50 towers ~36m sky-high
// while keeping horizontal width <= 15m so bosses NEVER clip through the 48m arena enclosing walls!
export function computeBossDisplayScale(
  bossDef: BossDef,
  runtimeScale?: number
): { sx: number; sy: number; sz: number; visualHeight: number } {
  const s = Math.max(1.2, runtimeScale ?? bossDef.scale);
  // Height scales dramatically from ~1.55x mesh units (Lv1 ~3.8m) up to ~16.5x mesh units (Lv50 ~37m colossal titan!)
  const sy = (0.72 + Math.pow(s, 0.86) * 0.64) * bossDef.heightMod;
  // Width/length grow imposingly yet stay softly clamped inside the 48m wide arena corridor
  const xzBase = Math.min(7.2, 0.85 + Math.pow(s, 0.66) * 0.56);
  const sx = Math.min(8.2, xzBase * bossDef.widthMod);
  const sz = Math.min(7.4, xzBase * bossDef.lengthMod);
  const visualHeight = Math.round(sy * 2.35 * 10) / 10;
  return { sx, sy, sz, visualHeight };
}

export function buildBossRig(bossDef: BossDef): BossRig {
  const root = new THREE.Group();
  const dims = computeBossDisplayScale(bossDef);
  root.add(makeContactShadow(Math.min(11.5, 1.35 * dims.sx)));

  const body = new THREE.Group();
  root.add(body);

  const surfaceTex = getBossSurfaceTexture(
    bossDef.pattern,
    bossDef.primaryColor,
    bossDef.secondaryColor,
    bossDef.accentColor
  );

  const primaryMat = new THREE.MeshStandardMaterial({
    map: surfaceTex,
    bumpMap: getOrganicBumpTexture(bossDef.pattern),
    bumpScale: bossDef.pattern === 'crystal' ? 0.34 : 0.24,
    roughness: bossDef.pattern === 'crystal' ? 0.16 : bossDef.pattern === 'royal' ? 0.26 : 0.54,
    metalness: bossDef.pattern === 'royal' ? 0.76 : bossDef.pattern === 'crystal' ? 0.45 : 0.14,
    emissive:
      bossDef.pattern === 'magma' || bossDef.pattern === 'cosmic'
        ? new THREE.Color(bossDef.secondaryColor)
        : new THREE.Color(0x000000),
    emissiveIntensity: bossDef.pattern === 'magma' ? 0.38 : bossDef.pattern === 'cosmic' ? 0.3 : 0,
  });

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: bossDef.secondaryColor,
    roughness: bossDef.pattern === 'crystal' ? 0.18 : 0.42,
    metalness: bossDef.pattern === 'royal' ? 0.78 : 0.24,
    emissive:
      bossDef.pattern === 'magma' || bossDef.pattern === 'crystal' || bossDef.pattern === 'cosmic'
        ? new THREE.Color(bossDef.secondaryColor)
        : new THREE.Color(0x000000),
    emissiveIntensity: bossDef.pattern === 'magma' ? 0.55 : 0.25,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: bossDef.accentColor,
    roughness: 0.22,
    metalness: 0.76,
    emissive: new THREE.Color(bossDef.accentColor),
    emissiveIntensity: bossDef.hasAuraRing ? 0.48 : 0.18,
  });

  const openEyeMat = new THREE.MeshStandardMaterial({
    color: bossDef.eyeColor,
    emissive: new THREE.Color(bossDef.eyeColor),
    emissiveIntensity: 1.35,
    roughness: 0.1,
  });
  const closedEyeMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.7,
  });

  const headGroup = new THREE.Group();
  const closedEyes = new THREE.Group();
  const openEyes = new THREE.Group();
  headGroup.add(closedEyes, openEyes);

  const limbs: THREE.Object3D[] = [];
  const wings: THREE.Object3D[] = [];
  let tail: THREE.Object3D | null = null;
  let headTopY = 0.65;

  const addEyesPair = (dx: number, y: number, z: number, eyeSize = 0.11) => {
    for (const sx of [-dx, dx]) {
      const openEye = new THREE.Mesh(new THREE.SphereGeometry(eyeSize, 10, 8), openEyeMat);
      openEye.position.set(sx, y, z);
      openEyes.add(openEye);

      const lid = new THREE.Mesh(
        new THREE.BoxGeometry(eyeSize * 2.2, eyeSize * 0.45, eyeSize * 0.8),
        closedEyeMat
      );
      lid.position.set(sx, y - eyeSize * 0.1, z + eyeSize * 0.2);
      closedEyes.add(lid);
    }
  };

  const plan = bossDef.bodyPlan;

  if (plan === 'avian_chicken' || plan === 'avian_rooster') {
    const isRooster = plan === 'avian_rooster';
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.76, 16, 14), primaryMat);
    torso.scale.set(0.95, 0.88, 1.32);
    torso.position.y = 1.05;
    torso.castShadow = true;
    body.add(torso);

    headGroup.position.set(0, 1.56, 0.64);
    body.add(headGroup);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), primaryMat);
    head.castShadow = true;
    headGroup.add(head);

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.48, 6), accentMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, -0.04, 0.46);
    headGroup.add(beak);

    const comb = new THREE.Mesh(new THREE.BoxGeometry(0.14, isRooster ? 0.42 : 0.28, 0.48), secondaryMat);
    comb.position.set(0, 0.46, 0.02);
    const wattle = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), secondaryMat);
    wattle.position.set(0, -0.24, 0.3);
    headGroup.add(comb, wattle);
    headTopY = 0.7;

    addEyesPair(0.22, 0.08, 0.34, 0.09);

    const tailGrp = new THREE.Group();
    tailGrp.position.set(0, 1.25, -0.95);
    for (let f = -1; f <= 1; f++) {
      const feather = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.65, 0.45),
        isRooster ? secondaryMat : accentMat
      );
      feather.position.set(f * 0.22, 0.25, -0.15);
      feather.rotation.x = -0.55;
      feather.rotation.z = f * -0.22;
      tailGrp.add(feather);
    }
    body.add(tailGrp);
    tail = tailGrp;

    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.64, 8), accentMat);
      leg.position.set(sx * 0.28, 0.32, 0.05);
      body.add(leg);
      limbs.push(leg);
    }
  } else if (plan === 'gorilla' || plan === 'golem' || plan === 'titan') {
    const isTitan = plan === 'titan';
    const isGorilla = plan === 'gorilla';
    const chestH = isTitan ? 1.45 : isGorilla ? 1.15 : 1.25;
    const chest = new THREE.Mesh(new THREE.BoxGeometry(1.48, chestH, 0.96), primaryMat);
    chest.position.y = isGorilla ? 1.4 : 1.72;
    chest.castShadow = true;
    body.add(chest);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), accentMat);
    core.position.set(0, chest.position.y + 0.08, 0.54);
    body.add(core);

    for (const sx of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.56, 0.76), secondaryMat);
      shoulder.position.set(sx * 0.92, chest.position.y + chestH * 0.36, 0);
      const pauldronSpike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.48, 5), accentMat);
      pauldronSpike.position.set(sx * 1.04, chest.position.y + chestH * 0.36 + 0.44, 0);
      pauldronSpike.rotation.z = sx * -0.3;
      body.add(shoulder, pauldronSpike);
    }

    headGroup.position.set(0, chest.position.y + chestH * 0.5 + 0.44, isGorilla ? 0.22 : 0.06);
    body.add(headGroup);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.72, 0.74), primaryMat);
    head.castShadow = true;
    headGroup.add(head);
    if (isGorilla) {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.2, 0.3), secondaryMat);
      brow.position.set(0, 0.16, 0.3);
      const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.26, 0.38), secondaryMat);
      jaw.position.set(0, -0.24, 0.32);
      headGroup.add(brow, jaw);
    }
    headTopY = 0.5;
    addEyesPair(0.2, 0.06, 0.38, 0.11);

    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, isGorilla ? 1.45 : 1.28, 0.48),
        primaryMat
      );
      arm.position.set(sx * 1.02, isGorilla ? 1.0 : 1.45, 0.14);
      arm.castShadow = true;
      body.add(arm);
      limbs.push(arm);

      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.52, isGorilla ? 0.88 : 1.12, 0.54), primaryMat);
      leg.position.set(sx * 0.44, isGorilla ? 0.44 : 0.56, 0);
      leg.castShadow = true;
      body.add(leg);
      limbs.push(leg);
    }
  } else if (plan === 'cobra') {
    const coil1 = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.32, 10, 22), primaryMat);
    coil1.rotation.x = Math.PI / 2;
    coil1.position.y = 0.32;
    const coil2 = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.28, 10, 20), secondaryMat);
    coil2.rotation.x = Math.PI / 2;
    coil2.position.y = 0.72;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 1.45, 12), primaryMat);
    neck.position.set(0, 1.38, 0.25);
    neck.rotation.x = 0.22;
    body.add(coil1, coil2, neck);

    headGroup.position.set(0, 2.08, 0.58);
    body.add(headGroup);

    const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.46, 0.92, 10), secondaryMat);
    hood.scale.set(1.15, 1.0, 0.28);
    hood.position.set(0, -0.22, -0.18);
    headGroup.add(hood);

    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.44, 0.94), primaryMat);
    skull.position.set(0, 0.05, 0.22);
    headGroup.add(skull);

    for (const sx of [-0.16, 0.16]) {
      const fang = new THREE.Mesh(
        new THREE.ConeGeometry(0.05, 0.24, 5),
        new THREE.MeshStandardMaterial({ color: '#ffffff' })
      );
      fang.rotation.x = Math.PI;
      fang.position.set(sx, -0.22, 0.62);
      headGroup.add(fang);
    }
    headTopY = 0.44;
    addEyesPair(0.24, 0.14, 0.52, 0.095);

    const tailMesh = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.4, 8), secondaryMat);
    tailMesh.rotation.x = -Math.PI * 0.46;
    tailMesh.position.set(0, 0.34, -1.25);
    body.add(tailMesh);
    tail = tailMesh;
  } else if (plan === 'scorpion') {
    const carapace = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.56, 1.56), primaryMat);
    carapace.position.y = 0.66;
    carapace.castShadow = true;
    body.add(carapace);

    headGroup.position.set(0, 0.72, 0.88);
    body.add(headGroup);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.42, 0.54), secondaryMat);
    headGroup.add(head);
    headTopY = 0.36;
    addEyesPair(0.22, 0.08, 0.26, 0.085);

    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 1.05), secondaryMat);
      arm.position.set(sx * 0.74, 0.66, 1.05);
      arm.rotation.y = sx * -0.25;
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.62, 6), accentMat);
      claw.rotation.x = Math.PI / 2;
      claw.position.set(sx * 0.64, 0.66, 1.66);
      body.add(arm, claw);
      limbs.push(arm);
    }

    for (const sx of [-1, 1]) {
      for (const sz of [-0.48, 0, 0.48]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.16, 0.16), primaryMat);
        leg.position.set(sx * 0.82, 0.36, sz);
        leg.rotation.z = sx * -0.45;
        body.add(leg);
        limbs.push(leg);
      }
    }

    const stingerGrp = new THREE.Group();
    stingerGrp.position.set(0, 0.85, -0.72);
    const seg1 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.95, 0.34), secondaryMat);
    seg1.position.set(0, 0.48, -0.15);
    seg1.rotation.x = -0.35;
    const seg2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.88, 0.28), primaryMat);
    seg2.position.set(0, 1.12, 0.14);
    seg2.rotation.x = 0.75;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.56, 6), accentMat);
    tip.position.set(0, 1.38, 0.58);
    tip.rotation.x = Math.PI * 0.68;
    stingerGrp.add(seg1, seg2, tip);
    body.add(stingerGrp);
    tail = stingerGrp;
  } else if (plan === 'shark') {
    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.76, 16, 14), primaryMat);
    hull.scale.set(0.85, 0.82, 1.95);
    hull.position.y = 1.05;
    hull.castShadow = true;
    body.add(hull);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.66, 12, 10), secondaryMat);
    belly.scale.set(0.76, 0.52, 1.65);
    belly.position.set(0, 0.82, 0.12);
    body.add(belly);

    const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.98, 4), primaryMat);
    dorsal.scale.set(0.3, 1, 1.2);
    dorsal.position.set(0, 1.95, -0.1);
    dorsal.rotation.x = -0.32;
    body.add(dorsal);

    headGroup.position.set(0, 1.08, 1.18);
    body.add(headGroup);
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.95, 10), primaryMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 0.04, 0.35);
    headGroup.add(snout);
    headTopY = 0.58;
    addEyesPair(0.42, 0.14, 0.06, 0.095);

    for (const sx of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.48), primaryMat);
      fin.position.set(sx * 0.86, 0.84, 0.22);
      fin.rotation.z = sx * -0.28;
      body.add(fin);
      wings.push(fin);
    }

    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.18, 0.65), primaryMat);
    tailFin.position.set(0, 1.12, -1.65);
    body.add(tailFin);
    tail = tailFin;
  } else if (plan === 'kraken') {
    const mantle = new THREE.Mesh(new THREE.SphereGeometry(0.92, 16, 14), primaryMat);
    mantle.scale.set(1.0, 1.32, 1.0);
    mantle.position.y = 1.65;
    mantle.castShadow = true;
    body.add(mantle);

    headGroup.position.set(0, 1.18, 0.62);
    body.add(headGroup);
    headTopY = 1.55;
    addEyesPair(0.38, 0.05, 0.25, 0.14);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const tent = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.08, 1.48, 8),
        i % 2 === 0 ? primaryMat : secondaryMat
      );
      tent.position.set(Math.cos(a) * 0.88, 0.56, Math.sin(a) * 0.88);
      tent.rotation.z = Math.cos(a) * 0.58;
      tent.rotation.x = -Math.sin(a) * 0.58;
      body.add(tent);
      limbs.push(tent);
    }
  } else if (plan === 'cosmic_void') {
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 18, 16),
      new THREE.MeshStandardMaterial({ color: '#020617', roughness: 0.05, metalness: 0.95 })
    );
    core.position.y = 1.68;
    body.add(core);

    for (let r = 0; r < 3; r++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.32 + r * 0.26, 0.09, 10, 28),
        r % 2 === 0 ? secondaryMat : accentMat
      );
      ring.position.y = 1.68;
      ring.rotation.x = Math.PI * (0.38 + r * 0.24);
      ring.rotation.y = r * 0.9;
      body.add(ring);
      wings.push(ring);
    }

    headGroup.position.set(0, 1.72, 0.84);
    body.add(headGroup);
    headTopY = 1.0;
    addEyesPair(0.32, 0.08, 0.14, 0.15);
  } else {
    const isCroc = plan === 'crocodile';
    const isDragon = plan === 'dragon';
    const isRhino = plan === 'rhino';
    const isMammoth = plan === 'mammoth';
    const isBoar = plan === 'boar';
    const isBear = plan === 'bear';
    const isFeline = plan === 'feline';

    const torsoW = isBear || isMammoth ? 1.18 : isCroc ? 0.95 : 0.92;
    const torsoH = isCroc ? 0.52 : isMammoth || isBear ? 0.98 : 0.78;
    const torsoL = isCroc ? 2.15 : isDragon ? 1.72 : isMammoth ? 1.68 : 1.48;
    const legH = isCroc ? 0.44 : isMammoth ? 1.02 : 0.86;
    const torsoY = legH + torsoH * 0.36;

    const torso = new THREE.Mesh(new THREE.BoxGeometry(torsoW, torsoH, torsoL), primaryMat);
    torso.position.y = torsoY;
    torso.castShadow = true;
    body.add(torso);

    // Armored dorsal ridge / chest plating for high-level massive bosses
    if (bossDef.levelId >= 15) {
      const armor = new THREE.Mesh(
        new THREE.BoxGeometry(torsoW * 1.06, torsoH * 0.34, torsoL * 0.64),
        accentMat
      );
      armor.position.set(0, torsoY + torsoH * 0.36, 0);
      body.add(armor);
    }

    if (isFeline && bossDef.hasCrown) {
      const mane = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 10), secondaryMat);
      mane.position.set(0, torsoY + 0.32, torsoL * 0.48);
      body.add(mane);
    }
    if (isCroc || isDragon) {
      for (let sp = -2; sp <= 2; sp++) {
        const spine = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 5), accentMat);
        spine.position.set(0, torsoY + torsoH * 0.5 + 0.16, sp * 0.34);
        body.add(spine);
      }
    }

    headGroup.position.set(0, torsoY + (isCroc ? 0.08 : isDragon ? 0.62 : 0.38), torsoL * 0.56);
    body.add(headGroup);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.56, 0.74), primaryMat);
    head.castShadow = true;
    headGroup.add(head);

    const snout = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.3, isCroc ? 0.82 : 0.44),
      secondaryMat
    );
    snout.position.set(0, -0.08, isCroc ? 0.68 : 0.46);
    headGroup.add(snout);

    if (isRhino) {
      const hornBig = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.68, 7), secondaryMat);
      hornBig.position.set(0, 0.2, 0.64);
      hornBig.rotation.x = 0.35;
      headGroup.add(hornBig);
    } else if (isMammoth) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 1.15, 8), primaryMat);
      trunk.position.set(0, -0.45, 0.64);
      trunk.rotation.x = 0.25;
      headGroup.add(trunk);
      for (const sx of [-1, 1]) {
        const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.12, 1.05, 8), accentMat);
        tusk.position.set(sx * 0.36, -0.22, 0.74);
        tusk.rotation.x = Math.PI * 0.42;
        tusk.rotation.z = sx * -0.22;
        headGroup.add(tusk);
      }
    } else if (isBoar) {
      for (const sx of [-1, 1]) {
        const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.42, 6), secondaryMat);
        tusk.position.set(sx * 0.26, -0.05, 0.64);
        tusk.rotation.x = 0.35;
        tusk.rotation.z = sx * -0.4;
        headGroup.add(tusk);
      }
    } else if (!isCroc) {
      for (const sx of [-0.24, 0.24]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.32, 5), secondaryMat);
        ear.position.set(sx, 0.42, -0.08);
        headGroup.add(ear);
      }
    }

    headTopY = 0.44;
    addEyesPair(0.22, 0.1, 0.38, 0.09);

    const tailMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, isCroc || isDragon ? 1.55 : 0.95, 7),
      secondaryMat
    );
    tailMesh.rotation.x = -Math.PI * 0.45;
    tailMesh.position.set(0, torsoY + 0.05, -torsoL * 0.68);
    body.add(tailMesh);
    tail = tailMesh;

    for (const sx of [-torsoW * 0.36, torsoW * 0.36]) {
      for (const sz of [-torsoL * 0.34, torsoL * 0.34]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, legH, 0.28), primaryMat);
        leg.position.set(sx, legH * 0.5, sz);
        leg.castShadow = true;
        body.add(leg);
        limbs.push(leg);
      }
    }
  }

  if (bossDef.hasWings && plan !== 'shark' && plan !== 'cosmic_void') {
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.12, 0.92), secondaryMat);
      wing.position.set(sx * 1.18, 1.55, -0.1);
      wing.rotation.z = sx * 0.3;
      wing.castShadow = true;
      body.add(wing);
      wings.push(wing);
    }
  }

  if (bossDef.hasHorns && plan !== 'rhino' && plan !== 'mammoth' && plan !== 'boar') {
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.58, 6), accentMat);
      horn.position.set(sx * 0.32, headTopY + 0.18, -0.05);
      horn.rotation.z = sx * -0.4;
      headGroup.add(horn);
    }
  }

  if (bossDef.hasCrown) {
    const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.18, 10), accentMat);
    crownBase.position.set(0, headTopY + 0.12, 0);
    headGroup.add(crownBase);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 4), accentMat);
      tip.position.set(Math.cos(a) * 0.26, headTopY + 0.28, Math.sin(a) * 0.26);
      headGroup.add(tip);
    }
  }

  let auraRing: THREE.Mesh | null = null;
  if (bossDef.hasAuraRing) {
    auraRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.55, 0.07, 10, 28),
      new THREE.MeshBasicMaterial({
        color: bossDef.auraColor,
        transparent: true,
        opacity: 0.72,
      })
    );
    auraRing.rotation.x = Math.PI / 2;
    auraRing.position.y = 0.22;
    body.add(auraRing);
  }

  // Apply corridor-safe progressive massive scaling!
  body.scale.set(dims.sx, dims.sy, dims.sz);

  closedEyes.visible = true;
  openEyes.visible = false;

  const alertMark = new THREE.Group();
  alertMark.position.y = Math.min(42, dims.visualHeight + 1.4);
  const exMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#ef4444',
    emissiveIntensity: 1.0,
  });
  const markScale = Math.min(2.6, 0.95 + dims.sx * 0.22);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24 * markScale, 0.8 * markScale, 0.24 * markScale), exMat);
  bar.position.y = 0.45 * markScale;
  const dot = new THREE.Mesh(new THREE.BoxGeometry(0.24 * markScale, 0.24 * markScale, 0.24 * markScale), exMat);
  alertMark.add(bar, dot);
  alertMark.visible = false;
  root.add(alertMark);

  const sleepMark = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getZzzTexture(),
      transparent: true,
      depthWrite: false,
    })
  );
  sleepMark.position.set(0.45 * dims.sx, Math.min(39, dims.visualHeight + 0.6), 0);
  const zScale = Math.min(4.2, 1.5 + dims.sx * 0.35);
  sleepMark.scale.set(zScale, zScale * 0.82, 1);
  sleepMark.visible = true;
  root.add(sleepMark);

  const ringRadius = Math.min(10.2, 1.38 * dims.sx);
  const aggroRing = new THREE.Mesh(
    new THREE.RingGeometry(ringRadius, ringRadius + 0.42, 32),
    new THREE.MeshBasicMaterial({
      color: '#ef4444',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    })
  );
  aggroRing.rotation.x = -Math.PI / 2;
  aggroRing.position.y = 0.06;
  aggroRing.visible = false;
  root.add(aggroRing);

  return {
    root,
    body,
    headGroup,
    closedEyes,
    openEyes,
    limbs,
    wings,
    tail,
    auraRing,
    alertMark,
    sleepMark,
    aggroRing,
    bossDef,
    baseScaleX: dims.sx,
    baseScaleY: dims.sy,
    baseScaleZ: dims.sz,
    visualHeight: dims.visualHeight,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. COMPOSITE 3D PET MODELS (350 UNIQUE PETS × 28 SPECIES × 6 SIZES × 10 MUTATIONS)
// ─────────────────────────────────────────────────────────────────────────────

export function buildPetRig(
  petDef: PetDef,
  mutation: PetMutation,
  size: EggSize = 'Normal'
): THREE.Group {
  const root = new THREE.Group();
  const sizeScale = EGG_SIZE_CONFIG[size]?.petScale ?? 1.0;
  const mutScaleBoost = mutation === 'Giant' ? 1.38 : mutation === 'Void' || mutation === 'Cosmic' ? 1.16 : 1.0;
  const totalScale = petDef.baseSize * sizeScale * mutScaleBoost;
  root.add(makeContactShadow(0.46 * totalScale));

  const body = new THREE.Group();
  root.add(body);

  const mutStyle = MUTATION_STYLE[mutation] ?? MUTATION_STYLE.Normal;
  const isGold = mutation === 'Golden';
  const isDiamond = mutation === 'Diamond';
  const isRainbow = mutation === 'Rainbow';
  const isVoid = mutation === 'Void';
  const isShadow = mutation === 'Shadow';
  const isFire = mutation === 'Fire';
  const isElectric = mutation === 'Electric';
  const isCosmic = mutation === 'Cosmic';

  const baseColor = isGold
    ? '#facc15'
    : isDiamond
    ? '#67e8f9'
    : isVoid
    ? '#1e1b4b'
    : isShadow
    ? '#18181b'
    : isFire
    ? '#ea580c'
    : isElectric
    ? '#facc15'
    : isCosmic
    ? '#312e81'
    : petDef.primaryColor;

  const secColor = isGold
    ? '#fef08a'
    : isDiamond
    ? '#e0f2fe'
    : isVoid
    ? '#a855f7'
    : isShadow
    ? '#7e22ce'
    : isFire
    ? '#fde047'
    : isElectric
    ? '#38bdf8'
    : isCosmic
    ? '#22d3ee'
    : petDef.secondaryColor;

  const emissiveCol =
    mutation !== 'Normal' && mutation !== 'Giant' ? mutStyle.glow : petDef.accentColor;

  const primaryMat = new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness: isGold || isDiamond ? 0.14 : isCosmic || isVoid ? 0.24 : 0.46,
    metalness: isGold ? 0.92 : isDiamond ? 0.68 : isVoid || isCosmic ? 0.56 : 0.16,
    emissive: new THREE.Color(emissiveCol),
    emissiveIntensity:
      isVoid || isRainbow || isCosmic
        ? 0.52
        : isFire || isElectric || isShadow
        ? 0.36
        : RARITY_STYLE[petDef.rarity].tierIndex >= 5
        ? 0.25
        : 0.06,
  });

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: secColor,
    roughness: 0.32,
    metalness: isGold ? 0.85 : isDiamond ? 0.55 : 0.28,
    emissive: new THREE.Color(emissiveCol),
    emissiveIntensity: isVoid || isFire || isElectric || isCosmic ? 0.52 : 0.14,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: mutation !== 'Normal' ? mutStyle.color : petDef.accentColor,
    roughness: 0.2,
    metalness: 0.76,
    emissive: new THREE.Color(emissiveCol),
    emissiveIntensity: mutation !== 'Normal' ? 0.5 : 0.32,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    color: isShadow || isVoid || isFire ? mutStyle.color : '#0f172a',
    emissive: isShadow || isVoid || isFire || isElectric ? new THREE.Color(mutStyle.glow) : new THREE.Color(0x000000),
    emissiveIntensity: isShadow || isVoid || isFire || isElectric ? 1.1 : 0,
    roughness: 0.1,
  });

  const sp = petDef.species;
  const isBird = sp === 'chick' || sp === 'hen' || sp === 'rooster' || sp === 'eagle' || sp === 'phoenix';
  const isBiped = sp === 'golem' || sp === 'gorilla' || sp === 'titan' || sp === 'guardian' || sp === 'demon';
  const isSerpent = sp === 'cobra' || sp === 'serpent';
  const isAquatic = sp === 'shark' || sp === 'kraken';

  if (isBird) {
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), primaryMat);
    torso.scale.set(0.95, 0.9, 1.15);
    torso.position.y = 0.44;
    torso.castShadow = true;
    body.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), primaryMat);
    head.position.set(0, 0.78, 0.28);
    body.add(head);

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 5), accentMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.76, 0.56);
    body.add(beak);

    if (sp === 'rooster' || sp === 'hen') {
      const comb = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, sp === 'rooster' ? 0.22 : 0.14, 0.26),
        secondaryMat
      );
      comb.position.set(0, 1.06, 0.26);
      body.add(comb);
    }

    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.34), secondaryMat);
      wing.position.set(sx * 0.44, 0.5, 0);
      wing.rotation.z = sx * 0.32;
      body.add(wing);

      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.26, 6), accentMat);
      leg.position.set(sx * 0.14, 0.13, 0);
      body.add(leg);
    }
  } else if (sp === 'witch_hunter') {
    // Exclusive ANIMUS WITCH HUNTER miniature companion pet rig
    const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.54, 1.05, 8), primaryMat);
    cloak.position.y = 0.54;
    cloak.castShadow = true;
    const armor = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.56, 0.46), secondaryMat);
    armor.position.y = 0.72;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), accentMat);
    core.position.set(0, 0.74, 0.25);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), primaryMat);
    head.position.set(0, 1.18, 0.04);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.56, 0.07, 10), primaryMat);
    brim.position.set(0, 1.38, 0.04);
    const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.46, 8), secondaryMat);
    hatCone.position.set(0, 1.62, 0.02);
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.44, 6), accentMat);
      horn.position.set(sx * 0.28, 1.46, 0.04);
      horn.rotation.z = sx * -0.45;
      const claw = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.54, 0.22), secondaryMat);
      claw.position.set(sx * 0.46, 0.64, 0.14);
      body.add(horn, claw);
    }
    body.add(cloak, armor, core, head, brim, hatCone);
  } else if (isBiped) {
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.62, 0.48), primaryMat);
    chest.position.y = 0.66;
    chest.castShadow = true;
    body.add(chest);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.46), primaryMat);
    head.position.set(0, 1.14, 0.08);
    body.add(head);
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.56, 0.22), secondaryMat);
      arm.position.set(sx * 0.48, 0.6, 0.06);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.38, 0.26), secondaryMat);
      leg.position.set(sx * 0.2, 0.19, 0);
      body.add(arm, leg);
    }
  } else if (isSerpent) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.15, 8, 18), primaryMat);
    coil.rotation.x = Math.PI / 2;
    coil.position.y = 0.18;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.65, 10), primaryMat);
    neck.position.set(0, 0.54, 0.16);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.46), secondaryMat);
    head.position.set(0, 0.88, 0.32);
    body.add(coil, neck, head);
  } else if (isAquatic) {
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), primaryMat);
    torso.scale.set(0.85, 0.85, sp === 'shark' ? 1.55 : 1.1);
    torso.position.y = 0.52;
    body.add(torso);
    if (sp === 'shark') {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 4), secondaryMat);
      fin.position.set(0, 0.92, -0.05);
      body.add(fin);
    } else {
      for (let t = 0; t < 6; t++) {
        const a = (t / 6) * Math.PI * 2;
        const tent = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.04, 0.45, 6), secondaryMat);
        tent.position.set(Math.cos(a) * 0.34, 0.22, Math.sin(a) * 0.34);
        body.add(tent);
      }
    }
  } else {
    const isWoolly = sp === 'sheep';
    const torso = new THREE.Mesh(
      isWoolly ? new THREE.SphereGeometry(0.46, 12, 10) : new THREE.BoxGeometry(0.62, 0.5, 0.76),
      primaryMat
    );
    torso.position.y = 0.48;
    torso.castShadow = true;
    body.add(torso);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.46, 0.5), isWoolly ? secondaryMat : primaryMat);
    head.position.set(0, 0.78, 0.36);
    head.castShadow = true;
    body.add(head);

    if (sp === 'cow' || sp === 'sheep') {
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.24), secondaryMat);
      snout.position.set(0, 0.7, 0.62);
      body.add(snout);
    }
    if (sp === 'rhino') {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 6), accentMat);
      horn.position.set(0, 0.96, 0.64);
      horn.rotation.x = 0.4;
      body.add(horn);
    }
    if (sp === 'mammoth') {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.48, 8), primaryMat);
      trunk.position.set(0, 0.58, 0.64);
      body.add(trunk);
    }
    if (sp === 'lion') {
      const mane = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.12, 8, 14), secondaryMat);
      mane.position.set(0, 0.8, 0.34);
      body.add(mane);
    }

    for (const sx of [-0.18, 0.18]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 5), secondaryMat);
      ear.position.set(sx, 1.1, 0.34);
      body.add(ear);
    }
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.42), secondaryMat);
    tail.position.set(0, 0.54, -0.52);
    tail.rotation.x = sp === 'scorpion' ? 1.2 : 0.45;
    body.add(tail);

    for (const sx of [-0.2, 0.2]) {
      for (const sz of [-0.24, 0.24]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.28, 0.15), secondaryMat);
        leg.position.set(sx, 0.14, sz);
        body.add(leg);
      }
    }
  }

  const eyeY = isBiped ? 1.18 : isBird ? 0.82 : isSerpent ? 0.92 : isAquatic ? 0.6 : 0.84;
  const eyeZ = isBiped ? 0.32 : isBird ? 0.5 : isSerpent ? 0.55 : isAquatic ? 0.56 : 0.61;
  for (const sx of [-0.14, 0.14]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.06), eyeMat);
    eye.position.set(sx, eyeY, eyeZ);
    body.add(eye);
  }

  if (petDef.featureTag === 'crown') {
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.14, 6), accentMat);
    crown.position.set(0, eyeY + 0.32, eyeZ - 0.22);
    body.add(crown);
  } else if (petDef.featureTag === 'wings' && !isBird) {
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.4), accentMat);
      wing.position.set(sx * 0.54, 0.72, -0.05);
      wing.rotation.z = sx * 0.42;
      body.add(wing);
    }
  } else if (petDef.featureTag === 'horns') {
    for (const sx of [-0.18, 0.18]) {
      const h = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.28, 5), accentMat);
      h.position.set(sx, eyeY + 0.32, eyeZ - 0.16);
      body.add(h);
    }
  } else if (petDef.featureTag === 'halo') {
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 8, 18), accentMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, eyeY + 0.42, eyeZ - 0.2);
    body.add(halo);
  } else if (petDef.featureTag === 'crystals' || petDef.featureTag === 'flames') {
    for (let i = 0; i < 3; i++) {
      const spike = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), accentMat);
      spike.position.set((i - 1) * 0.2, 0.85, -0.18);
      body.add(spike);
    }
  }

  // Elemental / Cosmic / Void Mutation Ornaments
  if (isFire || isElectric || isCosmic || isVoid) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const orb = new THREE.Mesh(
        isElectric ? new THREE.ConeGeometry(0.08, 0.28, 4) : new THREE.OctahedronGeometry(0.1, 0),
        accentMat
      );
      orb.position.set(Math.cos(a) * 0.54, 0.65, Math.sin(a) * 0.54);
      body.add(orb);
    }
  }

  if (
    RARITY_STYLE[petDef.rarity].tierIndex >= 4 ||
    mutation !== 'Normal' ||
    size === 'Giant' ||
    size === 'Mega'
  ) {
    const aura = new THREE.Mesh(
      new THREE.TorusGeometry(0.58, 0.036, 8, 22),
      new THREE.MeshBasicMaterial({
        color: mutation !== 'Normal' ? mutStyle.color : petDef.accentColor,
      })
    );
    aura.rotation.x = Math.PI / 2;
    aura.position.y = 0.12;
    aura.name = 'petAura';
    body.add(aura);
  }

  body.scale.setScalar(totalScale);
  return root;
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. BESPOKE LEVEL 50 FINAL BOSS: ANIMUS WITCH HUNTER (48x COLOSSAL TITAN)
// ─────────────────────────────────────────────────────────────────────────────

export interface AnimusWitchHunterRig {
  root: THREE.Group;
  body: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  cape: THREE.Mesh;
  outerAura: THREE.Mesh;
  innerAura: THREE.Mesh;
  runeOrbGroup: THREE.Group;
  coreMesh: THREE.Mesh;
  eyeMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshStandardMaterial;
  hitFlashUntil: number;
}

export function buildAnimusWitchHunterRig(): AnimusWitchHunterRig {
  const root = new THREE.Group();
  root.add(makeContactShadow(16));

  const body = new THREE.Group();
  // Colossal 48x-tier scale: towers ~39m sky-high inside the ±56m Final Sanctum
  body.scale.setScalar(6.4);
  root.add(body);

  const obsidianArmorMat = new THREE.MeshPhysicalMaterial({
    map: getAnimusBossArmorTexture('obsidian'),
    bumpMap: getOrganicBumpTexture('royal'),
    bumpScale: 0.26,
    roughness: 0.26,
    metalness: 0.86,
    clearcoat: 0.55,
    emissive: '#2e1065',
    emissiveIntensity: 0.28,
  });

  const etchedSteelMat = new THREE.MeshStandardMaterial({
    map: getAnimusBossArmorTexture('etched'),
    bumpMap: getOrganicBumpTexture('royal'),
    bumpScale: 0.22,
    roughness: 0.30,
    metalness: 0.84,
    emissive: '#4c1d95',
    emissiveIntensity: 0.42,
  });

  const cloakMat = new THREE.MeshStandardMaterial({
    map: getAnimusBossArmorTexture('cloak'),
    bumpMap: getMinionBumpTexture(),
    bumpScale: 0.18,
    roughness: 0.82,
    metalness: 0.15,
    side: THREE.DoubleSide,
  });

  const coreMat = new THREE.MeshStandardMaterial({
    color: '#f43f5e',
    emissive: '#e11d48',
    emissiveIntensity: 1.45,
    roughness: 0.12,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    color: '#fb7185',
    emissive: '#f43f5e',
    emissiveIntensity: 2.1,
    roughness: 0.08,
  });

  const clawMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    metalness: 0.94,
    roughness: 0.12,
    emissive: '#a855f7',
    emissiveIntensity: 0.5,
  });

  // Armored Legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.62, 1.55, 0);
  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.62, 1.55, 0);
  for (const leg of [leftLeg, rightLeg]) {
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.15, 0.62), obsidianArmorMat);
    thigh.position.y = -0.45;
    thigh.castShadow = true;
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.1, 0.58), etchedSteelMat);
    shin.position.y = -1.25;
    const kneeSpike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.44, 5), clawMat);
    kneeSpike.rotation.x = Math.PI / 2;
    kneeSpike.position.set(0, -0.82, 0.36);
    leg.add(thigh, shin, kneeSpike);
  }
  body.add(leftLeg, rightLeg);

  // Armored Torso & Ancient Witch-Hunter Cuirass
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, 0.9, 8), obsidianArmorMat);
  waist.position.y = 2.05;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(2.25, 1.85, 1.32), obsidianArmorMat);
  chest.position.y = 3.35;
  chest.castShadow = true;

  // Ribbed chest plates & glowing crimson-violet arcane core
  for (let r = 0; r < 3; r++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(2.36 - r * 0.14, 0.22, 1.42), etchedSteelMat);
    rib.position.y = 2.75 + r * 0.5;
    body.add(rib);
  }
  const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), coreMat);
  coreMesh.position.set(0, 3.45, 0.72);

  // Towering Gothic Spiked Pauldrons
  for (const sx of [-1, 1]) {
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 1.18), etchedSteelMat);
    pauldron.position.set(sx * 1.45, 4.05, 0);
    pauldron.rotation.z = sx * -0.22;
    pauldron.castShadow = true;
    const spike1 = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.92, 6), clawMat);
    spike1.position.set(sx * 1.72, 4.72, 0);
    spike1.rotation.z = sx * -0.35;
    const spike2 = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.68, 6), coreMat);
    spike2.position.set(sx * 1.45, 4.65, 0.35);
    spike2.rotation.x = 0.25;
    body.add(pauldron, spike1, spike2);
  }

  // Sweeping Tattered Shadow Mantle / Cape
  const cape = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 3.9, 2, 3), cloakMat);
  cape.position.set(0, 2.3, -0.78);
  cape.rotation.x = 0.16;
  body.add(waist, chest, coreMesh, cape);

  // Bespoke Horned Witch-Hunter Head & Gothic Wide-Brim Warhelm
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 4.75, 0.12);
  const helm = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.05, 0.98), obsidianArmorMat);
  helm.castShadow = true;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.32, 0.18), new THREE.MeshBasicMaterial({ color: '#090612' }));
  visor.position.set(0, 0.06, 0.45);
  for (const sx of [-0.24, 0.24]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), eyeMat);
    eye.scale.set(1.3, 0.65, 0.8);
    eye.position.set(sx, 0.08, 0.52);
    headGroup.add(eye);
  }
  // Wide Witch-Hunter Brim & Tall Crown Crest
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.28, 0.12, 12), obsidianArmorMat);
  brim.position.y = 0.48;
  const crown = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.15, 8), etchedSteelMat);
  crown.position.y = 1.08;
  crown.rotation.x = -0.14;
  // Twin Huge Curved Obsidian Horns
  for (const sx of [-1, 1]) {
    const hornBase = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.45, 7), obsidianArmorMat);
    hornBase.position.set(sx * 0.62, 0.72, 0.08);
    hornBase.rotation.z = sx * -0.68;
    const hornTip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.15, 7), coreMat);
    hornTip.position.set(sx * 1.12, 1.38, 0.18);
    hornTip.rotation.z = sx * -0.18;
    headGroup.add(hornBase, hornTip);
  }
  headGroup.add(helm, visor, brim, crown);
  body.add(headGroup);

  // Massive Articulated Clawed Arms with Hunter Scythe Blades
  const leftArm = new THREE.Group();
  leftArm.position.set(-1.62, 3.85, 0);
  const rightArm = new THREE.Group();
  rightArm.position.set(1.62, 3.85, 0);
  for (const [arm, sx] of [
    [leftArm, -1],
    [rightArm, 1],
  ] as const) {
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.35, 0.6), obsidianArmorMat);
    upper.position.y = -0.58;
    upper.castShadow = true;
    const gauntlet = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.18, 0.72), etchedSteelMat);
    gauntlet.position.set(0, -1.55, 0.16);
    arm.add(upper, gauntlet);
    for (let c = -1; c <= 1; c++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.88, 5), clawMat);
      claw.rotation.x = Math.PI * 0.82;
      claw.position.set(c * 0.2 + sx * 0.04, -2.32, 0.42);
      arm.add(claw);
    }
  }
  body.add(leftArm, rightArm);

  // Dual Rotating Magical Energy Aura Rings & Floating Rune Crystals
  const outerAura = new THREE.Mesh(
    new THREE.TorusGeometry(2.6, 0.09, 10, 42),
    new THREE.MeshBasicMaterial({ color: '#a855f7', transparent: true, opacity: 0.78 })
  );
  outerAura.rotation.x = Math.PI / 2;
  outerAura.position.y = 0.25;

  const innerAura = new THREE.Mesh(
    new THREE.TorusGeometry(1.9, 0.07, 10, 36),
    new THREE.MeshBasicMaterial({ color: '#f43f5e', transparent: true, opacity: 0.85 })
  );
  innerAura.rotation.x = Math.PI / 2;
  innerAura.position.y = 0.42;

  const runeOrbGroup = new THREE.Group();
  runeOrbGroup.position.y = 3.2;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), i % 2 === 0 ? coreMat : clawMat);
    shard.position.set(Math.cos(a) * 2.55, Math.sin(a * 2) * 0.5, Math.sin(a) * 2.55);
    runeOrbGroup.add(shard);
  }
  body.add(outerAura, innerAura, runeOrbGroup);

  return {
    root,
    body,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    cape,
    outerAura,
    innerAura,
    runeOrbGroup,
    coreMesh,
    eyeMat,
    coreMat,
    hitFlashUntil: 0,
  };
}

export function updateAnimusWitchHunterAnim(
  rig: AnimusWitchHunterRig,
  state: FinalBossState,
  time: number,
  dt: number
): void {
  const enraged = state.enraged;
  rig.outerAura.rotation.z += dt * (enraged ? 2.4 : 1.1);
  rig.innerAura.rotation.z -= dt * (enraged ? 3.1 : 1.5);
  rig.runeOrbGroup.rotation.y += dt * (enraged ? 2.6 : 1.2);
  rig.coreMesh.rotation.y += dt * 2.2;
  rig.cape.rotation.x = 0.16 + Math.sin(time * 3.8) * 0.12;

  const flash = Date.now() - state.lastDamageAt < 180;
  rig.coreMat.emissiveIntensity = flash ? 3.2 : enraged ? 2.3 : 1.45;
  rig.eyeMat.emissiveIntensity = flash ? 3.6 : enraged ? 2.8 : 2.1;

  if (state.phase === 'defeated') {
    rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, -16, Math.min(1, dt * 1.8));
    rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, 0.9, Math.min(1, dt * 1.8));
    return;
  }

  rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, 0, Math.min(1, dt * 5));
  const hover = state.phase === 'awakening' ? Math.sin(time * 5) * 1.1 + 1.2 : Math.sin(time * 2.1) * 0.45;
  rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, hover, Math.min(1, dt * 6));

  if (state.phase === 'roar' || state.phase === 'area_nova' || state.phase === 'enraged') {
    rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -2.55, Math.min(1, dt * 7));
    rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -2.55, Math.min(1, dt * 7));
    rig.headGroup.rotation.x = -0.35;
  } else if (state.phase === 'ground_slam') {
    const slamSwing = Math.sin(time * 7) > 0 ? -2.4 : 0.75;
    rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, slamSwing, Math.min(1, dt * 10));
    rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, slamSwing, Math.min(1, dt * 10));
    rig.headGroup.rotation.x = 0.2;
  } else if (state.phase === 'charge') {
    const stride = Math.sin(time * 12);
    rig.leftLeg.rotation.x = stride * 0.65;
    rig.rightLeg.rotation.x = -stride * 0.65;
    rig.leftArm.rotation.x = -1.1 + stride * 0.4;
    rig.rightArm.rotation.x = -1.1 - stride * 0.4;
    rig.headGroup.rotation.x = 0.28;
  } else if (state.phase === 'dark_energy' || state.phase === 'summon_minions') {
    rig.leftArm.rotation.x = -1.4 + Math.sin(time * 8) * 0.35;
    rig.rightArm.rotation.x = -1.4 - Math.sin(time * 8) * 0.35;
    rig.headGroup.rotation.x = 0;
  } else {
    const walk = Math.sin(time * 4.5);
    rig.leftLeg.rotation.x = walk * 0.3;
    rig.rightLeg.rotation.x = -walk * 0.3;
    rig.leftArm.rotation.x = -0.3 + Math.sin(time * 2.5) * 0.18;
    rig.rightArm.rotation.x = -0.3 - Math.sin(time * 2.5) * 0.18;
    rig.headGroup.rotation.x = Math.sin(time * 1.4) * 0.08;
  }
}

// Shared sculpted flared wraith-robe LatheGeometry for Abyssal Minions
let cachedMinionRobeGeo: THREE.LatheGeometry | null = null;
function getMinionRobeGeometry(): THREE.LatheGeometry {
  if (cachedMinionRobeGeo) return cachedMinionRobeGeo;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(1.06, 0.0),
    new THREE.Vector2(0.92, 0.55),
    new THREE.Vector2(0.72, 1.15),
    new THREE.Vector2(0.56, 1.72),
    new THREE.Vector2(0.68, 2.22),
    new THREE.Vector2(0.46, 2.55),
  ];
  cachedMinionRobeGeo = new THREE.LatheGeometry(pts, 14);
  cachedMinionRobeGeo.computeVertexNormals();
  return cachedMinionRobeGeo;
}

export function buildAnimusMinionMesh(elite = false): THREE.Group {
  const g = new THREE.Group();
  g.userData.elite = elite;

  // Grounded soft contact shadow
  g.add(makeContactShadow(elite ? 1.55 : 1.25));

  const armorTex = getMinionArmorTexture(elite);
  const bumpTex = getMinionBumpTexture();
  const maskTex = getMinionMaskTexture(elite);
  const sigilTex = getMinionSigilTexture(elite);

  const cloakMat = new THREE.MeshStandardMaterial({
    map: armorTex,
    bumpMap: bumpTex,
    bumpScale: 0.28,
    roughness: 0.72,
    metalness: 0.28,
    emissive: new THREE.Color(elite ? '#881337' : '#4c1d95'),
    emissiveIntensity: elite ? 0.58 : 0.42,
    side: THREE.DoubleSide,
  });

  const plateMat = new THREE.MeshPhysicalMaterial({
    map: armorTex,
    bumpMap: bumpTex,
    bumpScale: 0.32,
    roughness: 0.24,
    metalness: 0.86,
    clearcoat: 0.5,
    emissive: new THREE.Color(elite ? '#9f1239' : '#5b21b6'),
    emissiveIntensity: elite ? 0.48 : 0.34,
  });

  const maskMat = new THREE.MeshStandardMaterial({
    map: maskTex,
    bumpMap: bumpTex,
    bumpScale: 0.16,
    roughness: 0.34,
    metalness: 0.62,
    emissive: new THREE.Color(elite ? '#be123c' : '#7e22ce'),
    emissiveIntensity: elite ? 0.55 : 0.38,
  });

  const bladeMat = new THREE.MeshPhysicalMaterial({
    color: elite ? '#fda4af' : '#e9d5ff',
    metalness: 0.92,
    roughness: 0.12,
    clearcoat: 0.8,
    emissive: new THREE.Color(elite ? '#ff1e42' : '#c084fc'),
    emissiveIntensity: elite ? 1.45 : 0.95,
  });

  const coreMat = new THREE.MeshStandardMaterial({
    color: elite ? '#fde047' : '#f0abfc',
    emissive: new THREE.Color(elite ? '#ff1e42' : '#d946ef'),
    emissiveIntensity: elite ? 1.9 : 1.35,
    roughness: 0.12,
  });

  // 1. Rotating Glowing Arcane Summoning Sigil Ring on the Floor
  const sigil = new THREE.Mesh(
    new THREE.PlaneGeometry(elite ? 3.2 : 2.5, elite ? 3.2 : 2.5),
    new THREE.MeshBasicMaterial({
      map: sigilTex,
      transparent: true,
      opacity: elite ? 0.92 : 0.78,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  sigil.rotation.x = -Math.PI / 2;
  sigil.position.y = 0.08;
  sigil.name = 'minionSigil';
  g.add(sigil);

  // Inner Hovering Body Group (bobs & tilts menacingly while chasing)
  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'minionBody';
  bodyGroup.position.y = 0.25;
  g.add(bodyGroup);

  // 2. Sculpted Armored Tattered Wraith Mantle
  const robe = new THREE.Mesh(getMinionRobeGeometry(), cloakMat);
  robe.castShadow = true;
  robe.receiveShadow = true;
  bodyGroup.add(robe);

  // 3. Ribbed Obsidian Cuirass Torso + Glowing Soul Core
  const cuirass = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.05, 0.78), plateMat);
  cuirass.position.set(0, 2.02, 0.04);
  cuirass.castShadow = true;
  bodyGroup.add(cuirass);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.74, 0.24, 10), plateMat);
  belt.position.set(0, 1.46, 0);
  bodyGroup.add(belt);

  const soulCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), coreMat);
  soulCore.position.set(0, 2.08, 0.46);
  soulCore.name = 'minionCore';
  bodyGroup.add(soulCore);

  // 4. Twin Spiked Gothic Pauldrons + Floating Mantle Tasset Fins
  for (const sx of [-1, 1]) {
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.48, 0.68), plateMat);
    pauldron.position.set(sx * 0.78, 2.48, 0);
    pauldron.rotation.z = sx * -0.28;
    pauldron.castShadow = true;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.64, 6), bladeMat);
    spike.position.set(sx * 0.94, 2.86, 0);
    spike.rotation.z = sx * -0.42;
    bodyGroup.add(pauldron, spike);

    const tasset = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.92, 0.14), cloakMat);
    tasset.position.set(sx * 0.66, 1.02, -0.22);
    tasset.rotation.z = sx * 0.16;
    bodyGroup.add(tasset);
  }

  // 5. Sculpted Horned Spectral War-Mask Head + Cowl Hood
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 2.98, 0.08);
  bodyGroup.add(headGroup);

  const cowl = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.98, 8), cloakMat);
  cowl.position.set(0, 0.22, -0.06);
  cowl.rotation.x = -0.18;
  headGroup.add(cowl);

  const mask = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.66, 0.58), maskMat);
  mask.castShadow = true;
  headGroup.add(mask);

  const hornCount = elite ? 2 : 1;
  for (const sx of [-1, 1]) {
    for (let h = 0; h < hornCount; h++) {
      const horn = new THREE.Mesh(
        new THREE.ConeGeometry(0.09 - h * 0.02, 0.68 - h * 0.12, 6),
        h === 0 ? plateMat : bladeMat
      );
      horn.position.set(sx * (0.34 + h * 0.12), 0.46 + h * 0.08, -0.04 - h * 0.12);
      horn.rotation.z = sx * (-0.48 - h * 0.24);
      horn.rotation.x = -0.18;
      headGroup.add(horn);
    }
  }

  // 6. Articulated Armored Arms Wielding Jagged Runic Void Scythes / Blades
  for (const [name, sx] of [
    ['minionLeftArm', -1],
    ['minionRightArm', 1],
  ] as const) {
    const arm = new THREE.Group();
    arm.name = name;
    arm.position.set(sx * 0.88, 2.32, 0.06);

    const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.72, 0.28), plateMat);
    upperArm.position.y = -0.34;
    upperArm.castShadow = true;
    const gauntlet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.54, 0.34), plateMat);
    gauntlet.position.set(0, -0.82, 0.14);

    // Curved wicked void scythe / reaper blade attached to gauntlet
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.45, 6), plateMat);
    shaft.rotation.x = Math.PI * 0.38;
    shaft.position.set(0, -1.04, 0.58);
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.15, 4), bladeMat);
    blade.scale.set(0.32, 1.0, 1.0);
    blade.rotation.x = Math.PI * 0.55;
    blade.position.set(0, -1.16, 1.24);

    arm.add(upperArm, gauntlet, shaft, blade);
    bodyGroup.add(arm);
  }

  // 7. Orbiting Arcane Rune Shards
  const orbitGroup = new THREE.Group();
  orbitGroup.name = 'minionOrbit';
  orbitGroup.position.y = 1.95;
  const shardCount = elite ? 4 : 3;
  for (let i = 0; i < shardCount; i++) {
    const a = (i / shardCount) * Math.PI * 2;
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(elite ? 0.18 : 0.13, 0), coreMat);
    shard.position.set(Math.cos(a) * 1.25, Math.sin(a * 2) * 0.28, Math.sin(a) * 1.25);
    orbitGroup.add(shard);
  }
  bodyGroup.add(orbitGroup);

  if (elite) {
    g.scale.setScalar(1.36);
  }
  return g;
}

export function updateAnimusMinionAnim(
  mesh: THREE.Group,
  time: number,
  dt: number,
  elite: boolean
): void {
  const speed = elite ? 8.5 : 6.2;
  const body = mesh.getObjectByName('minionBody');
  if (body) {
    body.position.y = 0.28 + Math.sin(time * speed) * 0.24;
    body.rotation.x = 0.18 + Math.sin(time * speed * 0.5) * 0.06;
  }
  const sigil = mesh.getObjectByName('minionSigil');
  if (sigil) {
    sigil.rotation.z += dt * (elite ? 2.4 : 1.4);
  }
  const core = mesh.getObjectByName('minionCore');
  if (core) {
    core.rotation.y += dt * 3.4;
  }
  const orbit = mesh.getObjectByName('minionOrbit');
  if (orbit) {
    orbit.rotation.y += dt * (elite ? 3.2 : 1.9);
  }
  const leftArm = mesh.getObjectByName('minionLeftArm');
  const rightArm = mesh.getObjectByName('minionRightArm');
  if (leftArm && rightArm) {
    const swing = Math.sin(time * speed) * 0.52;
    leftArm.rotation.x = -0.55 + swing;
    rightArm.rotation.x = -0.55 - swing;
  }
}


