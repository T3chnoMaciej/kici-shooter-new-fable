/**
 * Kici-Shooter 67 - the twelve toy weapons, built procedurally with the weapon kit.
 * Convention: grip at the origin, barrel along -Z, +Y up, sized for a 1.5 m toddler cat.
 *
 * userData of the returned object:
 *   muzzle: THREE.Vector3        local barrel tip
 *   spinNode?: THREE.Object3D    klebkomiot barrel cluster (rotate around its Z)
 *   breakNode?: THREE.Object3D   kapciomiot barrels (rotate around X to break open)
 *   ammoNodes?: THREE.Object3D[] kapciomiot slippers / drapaki stars (hide when spent)
 *   animate?: (t: number) => void   animated skins / glows
 *   tris: number                 triangle count (without ink hull)
 */
import * as THREE from 'three';
import type { SkinId, WeaponId } from '../../shared/types';
import { animateLights, animateRainbow, arcY, arcZ, box, caps, capsY, CELL, cyl, cylY, disc, G, ico, instantiate, Kit, KNOWN_SKINS, lathe, patch, plane, poly, prof, rrect, sph, starPath, torus, tube } from './weapon-kit';
import type { Template, V3 } from './weapon-kit';

const PI = Math.PI;
const H = PI / 2;

/** Pistol-style grip side profile (slanted back), centred on the origin. */
function gripShape(s: THREE.Shape, top = 0.04, bottom = -0.085): void {
  s.moveTo(0.042, top);
  s.lineTo(-0.012, top);
  s.lineTo(-0.052, bottom + 0.012);
  s.quadraticCurveTo(-0.054, bottom, -0.04, bottom);
  s.lineTo(-0.008, bottom - 0.004);
  s.quadraticCurveTo(0.004, bottom - 0.004, 0.008, bottom + 0.012);
  s.closePath();
}

/** Trigger guard + trigger in front of a grip. */
function triggerGuard(k: Kit, guard: number, trigger: number, y = 0.014, z = -0.07, node = 'main'): void {
  k.add(torus(0.027, 0.005, 5, 12), guard, { p: [0, y, z], r: [0, H, 0], node });
  k.add(box(0.008, 0.03, 0.009), trigger, { p: [0, y + 0.002, z + 0.006], r: [0.35, 0, 0], o: 0.004, node, skin: false });
}

// ---------------------------------------------------------------------------
// 1. Miau-K 47
// ---------------------------------------------------------------------------
function miauk47(k: Kit): void {
  const WOOD = 0xcf8a45;
  const WOOD_D = 0xb06a2e;
  const METAL = 0x66728c;
  const METAL_L = 0x93a0b8;
  const METAL_D = 0x434a60;
  const ORANGE = 0xff8a3c;
  k.scale = 0.8;

  // receiver + dust cover
  k.add(
    prof('ak-recv', (s) => rrect(s, -0.11, 0.03, 0.235, 0.098, 0.012), 0.052, 0.01),
    METAL,
  );
  k.add(
    prof('ak-cover', (s) => rrect(s, -0.1, 0.086, 0.2, 0.122, 0.016), 0.044, 0.014),
    METAL_L,
  );
  k.add(box(0.022, 0.016, 0.03), METAL_D, { p: [0, 0.128, -0.185] });
  // charging handle (right side)
  k.add(cyl(0.007, 0.007, 0.03, 6), METAL_D, { p: [0.034, 0.082, -0.12], r: [0, H, 0], o: 0.004 });
  // wooden stock
  k.add(
    prof(
      'ak-stock',
      (s) => {
        s.moveTo(-0.1, 0.094);
        s.lineTo(-0.36, 0.078);
        s.quadraticCurveTo(-0.39, 0.076, -0.39, 0.05);
        s.lineTo(-0.39, -0.03);
        s.quadraticCurveTo(-0.39, -0.05, -0.36, -0.044);
        s.lineTo(-0.1, 0.034);
        s.closePath();
      },
      0.046,
      0.013,
    ),
    WOOD,
  );
  k.add(box(0.05, 0.1, 0.014), METAL_D, { p: [0, 0.014, 0.392] });
  // pistol grip
  k.add(prof('grip', (s) => gripShape(s), 0.04, 0.012), WOOD_D);
  triggerGuard(k, METAL_D, ORANGE);

  // kibble dispenser magazine: translucent shell, kibble core, loose kibble bits
  const magShape = (s: THREE.Shape, inset: number): void => {
    s.moveTo(0.085 + inset, 0.04);
    s.quadraticCurveTo(0.088 + inset, -0.085, 0.152 + inset * 0.6, -0.176 + inset);
    s.lineTo(0.218 - inset, -0.15 + inset);
    s.quadraticCurveTo(0.168 - inset, -0.065, 0.16 - inset, 0.04);
    s.closePath();
  };
  k.add(prof('ak-mag', (s) => magShape(s, 0), 0.042, 0.011), 0xdff3ff, { grp: 'glass', skin: false });
  k.add(prof('ak-magcore', (s) => magShape(s, 0.009), 0.026, 0.006), 0xa8703a, {
    skin: false,
    o: 0,
    cf: (_x, y) => (y > -0.012 ? 0xfff6e0 : 0xa8703a),
  });
  const bits: [number, number][] = [
    [0.122, -0.022],
    [0.142, -0.034],
    [0.118, -0.058],
    [0.143, -0.07],
    [0.128, -0.094],
    [0.156, -0.104],
    [0.146, -0.13],
    [0.176, -0.136],
    [0.168, -0.156],
    [0.196, -0.152],
  ];
  const kib = [0x8a5a2c, 0xd9a05a, 0xc58a4a];
  bits.forEach(([f, y], i) => {
    for (const side of [-1, 1]) {
      k.add(ico(0.0105), kib[(i + (side > 0 ? 1 : 0)) % 3], { p: [side * 0.0125, y, -f], skin: false, o: 0, r: [i, i * 2, 0] });
    }
  });
  // red dispenser cap at the bottom of the magazine
  k.add(
    prof('ak-magcap', (s) => poly(s, [0.142, -0.166, 0.224, -0.138, 0.232, -0.158, 0.148, -0.19]), 0.05, 0.008),
    0xe8413c,
    { skin: false },
  );

  // handguard, gas tube, barrel
  k.add(
    prof('ak-hand', (s) => rrect(s, 0.235, 0.034, 0.425, 0.1, 0.016), 0.056, 0.015),
    WOOD,
  );
  k.add(cyl(0.012, 0.012, 0.25, 8), METAL_L, { p: [0, 0.11, -0.375] });
  k.add(cyl(0.015, 0.015, 0.2, 8), METAL, { p: [0, 0.068, -0.52] });
  k.add(box(0.03, 0.062, 0.03), METAL_D, { p: [0, 0.088, -0.5] });
  // fish-shaped front sight
  k.add(
    prof(
      'ak-fish',
      (s) => {
        s.moveTo(0.622, 0.118);
        s.quadraticCurveTo(0.595, 0.148, 0.566, 0.121);
        s.lineTo(0.546, 0.14);
        s.lineTo(0.553, 0.118);
        s.lineTo(0.546, 0.096);
        s.lineTo(0.566, 0.115);
        s.quadraticCurveTo(0.595, 0.088, 0.622, 0.118);
      },
      0.016,
      0.005,
    ),
    0xffb52e,
    { skin: false },
  );
  k.add(box(0.012, 0.03, 0.014), METAL_D, { p: [0, 0.088, -0.59], o: 0.004 });
  // orange toy muzzle
  k.add(cyl(0.023, 0.02, 0.055, 10), ORANGE, { p: [0, 0.068, -0.645], skin: false });
  k.add(disc(0.012, 8), 0x2a2233, { p: [0, 0.068, -0.6732], r: [0, PI, 0], o: 0, skin: false });

  // stickers: paw print on the receiver, "67" on the stock (both sides)
  for (const side of [-1, 1]) {
    k.add(plane(0.05, 0.05), 0xffffff, { p: [side * 0.0268, 0.064, 0.05], r: [0, side * H, 0], cell: CELL.paw, o: 0 });
    k.add(plane(0.06, 0.06), 0xffffff, { p: [side * 0.0238, 0.03, 0.29], r: [0, side * H, side * 0.2], cell: CELL.sticker67, o: 0 });
  }
  k.muzzle = [0, 0.068, -0.675];
}

// ---------------------------------------------------------------------------
// 2. Klebkomiot (yarn minigun)
// ---------------------------------------------------------------------------
function klebkomiot(k: Kit): void {
  const BLUE = 0x4f86d9;
  const YEL = 0xf6d743;
  const GREY = 0xc3cad6;
  const DARK = 0x4b5470;
  const RED = 0xe8413c;
  const AY = 0.085;
  k.scale = 0.95;

  // motor housing
  k.add(cyl(0.064, 0.072, 0.2, 14), BLUE, { p: [0, AY, -0.13] });
  k.add(sph(0.072, 14, 8), BLUE, { p: [0, AY, -0.03], s: [1, 1, 0.6] });
  k.add(cyl(0.076, 0.076, 0.03, 14), YEL, { p: [0, AY, -0.19] });
  k.add(cyl(0.058, 0.068, 0.035, 14), DARK, { p: [0, AY, -0.245] });
  // rear grip
  k.add(prof('grip', (s) => gripShape(s), 0.04, 0.012), RED);
  triggerGuard(k, DARK, YEL);
  // top carry handle
  k.add(caps(0.014, 0.13, 8), YEL, { p: [0, AY + 0.115, -0.13] });
  k.add(cylY(0.012, 0.012, 0.06, 8), DARK, { p: [0, AY + 0.085, -0.065] });
  k.add(cylY(0.012, 0.012, 0.06, 8), DARK, { p: [0, AY + 0.085, -0.195] });

  // spinning barrel cluster
  k.node('barrels', [0, AY, -0.262]);
  k.refs.spinNode = 'barrels';
  k.add(cyl(0.016, 0.016, 0.33, 8), DARK, { p: [0, 0, -0.165], node: 'barrels' });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    const x = Math.cos(a) * 0.04;
    const y = Math.sin(a) * 0.04;
    k.add(cyl(0.0135, 0.0135, 0.34, 8), GREY, { p: [x, y, -0.17], node: 'barrels' });
    k.add(cyl(0.017, 0.017, 0.035, 8), 0xff8a3c, { p: [x, y, -0.335], node: 'barrels', skin: false });
  }
  k.add(cyl(0.061, 0.061, 0.02, 14), YEL, { p: [0, 0, -0.1], node: 'barrels' });
  k.add(cyl(0.061, 0.061, 0.02, 14), YEL, { p: [0, 0, -0.285], node: 'barrels' });

  // ammo drum: a wicker basket full of yarn balls hanging on the left side
  const BX = -0.112;
  const BY = -0.005;
  const BZ = -0.13;
  k.add(lathe('basket', [0, 0, 0.046, 0, 0.068, 0.086, 0.076, 0.092, 0.07, 0.1, 0.06, 0.09, 0.04, 0.014, 0, 0.014], 14), 0xe9b86c, {
    p: [BX, BY, BZ],
    cell: CELL.wicker,
    skin: false,
  });
  k.add(box(0.05, 0.024, 0.05), DARK, { p: [-0.06, 0.05, BZ] });
  const balls: [number, number, number, number, number][] = [
    [0, 0.082, 0, 0.042, 0xff7eb6],
    [0.03, 0.105, 0.03, 0.036, 0xffd23f],
    [-0.032, 0.102, 0.018, 0.037, 0x3fc1c0],
    [0.012, 0.11, -0.036, 0.036, 0x8b62d9],
    [-0.004, 0.142, 0.002, 0.034, 0xe8413c],
  ];
  balls.forEach(([x, y, z, r, c], i) => {
    k.add(sph(r, 10, 8), c, { p: [BX + x, BY + y, BZ + z], r: [i * 1.3, i * 2.1, i * 0.7], cell: CELL.yarn, skin: false, o: 0.005 });
  });
  // loose strand feeding the gun
  k.add(tube('yarnfeed', [BX, BY + 0.172, BZ, BX + 0.03, BY + 0.21, BZ - 0.02, -0.04, AY + 0.075, BZ - 0.03, -0.02, AY + 0.05, BZ - 0.03], 0.006, 10, 5), 0xe8413c, {
    skin: false,
    o: 0.004,
  });
  k.muzzle = [0, AY, -0.262 - 0.355];
}

// ---------------------------------------------------------------------------
// 3. Psikacz (one plant-spray bottle; the cat holds two)
// ---------------------------------------------------------------------------
function psikacze(k: Kit): void {
  const TEAL = 0x35cfc4;
  const WHITE = 0xfbfbf7;
  const ORANGE = 0xff8a3c;
  const bottle = [0, -0.19, 0.036, -0.19, 0.044, -0.18, 0.046, -0.1, 0.041, -0.062, 0.024, -0.03, 0.019, -0.018, 0.019, 0.002, 0, 0.002];
  k.add(lathe('psikacz', bottle, 14), TEAL, { grp: 'glass', skin: false });
  const core = bottle.map((v, i) => (i % 2 === 0 ? Math.max(v - 0.007, 0) : v * 0.97 - 0.004));
  k.add(lathe('psikacz-core', core, 14), 0x1fa9b8, {
    skin: false,
    o: 0,
    cf: (_x, y) => (y > -0.078 ? 0xdcfbf6 : 0x22b4c4),
  });
  // collar + trigger head
  k.add(cylY(0.024, 0.024, 0.022, 12), ORANGE, { p: [0, 0.008, 0], skin: false });
  k.add(
    prof(
      'psikacz-head',
      (s) => {
        s.moveTo(-0.03, 0.018);
        s.lineTo(-0.036, 0.05);
        s.quadraticCurveTo(-0.034, 0.074, -0.008, 0.074);
        s.lineTo(0.058, 0.07);
        s.quadraticCurveTo(0.078, 0.066, 0.078, 0.05);
        s.lineTo(0.078, 0.038);
        s.lineTo(0.034, 0.032);
        s.lineTo(0.022, 0.018);
        s.closePath();
      },
      0.042,
      0.012,
    ),
    WHITE,
  );
  k.add(cyl(0.011, 0.014, 0.022, 8), ORANGE, { p: [0, 0.047, -0.086], skin: false });
  k.add(
    prof('psikacz-trig', (s) => poly(s, [0.03, 0.034, 0.052, 0.03, 0.046, -0.04, 0.034, -0.044]), 0.018, 0.006),
    ORANGE,
    { skin: false, o: 0.005 },
  );
  // plant label on both sides
  k.add(arcY(0.0472, 0.075, 90, 86, 5), 0xffffff, { p: [0, -0.138, 0], cell: CELL.label, o: 0 });
  k.add(arcY(0.0472, 0.075, 270, 86, 5), 0xffffff, { p: [0, -0.138, 0], cell: CELL.label, o: 0 });
  k.muzzle = [0, 0.047, -0.098];
}

// ---------------------------------------------------------------------------
// 4. Wskaznik Laserowy (laser pointer sniper)
// ---------------------------------------------------------------------------
function laser(k: Kit): void {
  const SILVER = 0xd3d9e2;
  const DARK = 0x454a60;
  const PURPLE = 0x6a45a3;
  const GOLD = 0xe0b74f;
  const RED = 0xff3344;
  const AY = 0.062;
  k.scale = 0.86;

  // the giant laser pointer (spine of the rifle)
  k.add(cyl(0.03, 0.03, 0.94, 12), SILVER, { p: [0, AY, -0.13] });
  k.add(cyl(0.0335, 0.0335, 0.15, 12), DARK, { p: [0, AY, -0.3] });
  for (let i = 0; i < 3; i++) k.add(cyl(0.0315, 0.0315, 0.012, 12), DARK, { p: [0, AY, 0.13 + i * 0.03], o: 0 });
  k.add(cyl(0.038, 0.033, 0.05, 12), GOLD, { p: [0, AY, -0.615] });
  k.add(sph(0.031, 12, 8), RED, { p: [0, AY, -0.64], s: [1, 1, 0.7], grp: 'glow', skin: false });
  k.halo([0, AY, -0.665], 0xff2233, 0.2);
  // big red button
  k.add(sph(0.016, 8, 6), 0xe8413c, { p: [0, AY + 0.03, -0.47], s: [1, 0.6, 1.3], skin: false, o: 0.005 });
  // butt pad + strut + grip
  k.add(
    prof('laser-butt', (s) => rrect(s, -0.4, -0.04, -0.335, 0.108, 0.02), 0.05, 0.014),
    PURPLE,
  );
  k.add(
    prof('laser-strut', (s) => poly(s, [0.0, 0.04, -0.345, 0.004, -0.345, -0.03, -0.045, 0.0]), 0.03, 0.009),
    PURPLE,
  );
  k.add(prof('grip', (s) => gripShape(s), 0.04, 0.012), PURPLE);
  triggerGuard(k, DARK, GOLD);
  // keychain ring with a little fish charm
  k.add(torus(0.011, 0.004, 5, 10), SILVER, { p: [0, -0.046, 0.368], r: [0, H, 0], o: 0.004 });
  k.add(torus(0.032, 0.0045, 5, 14), SILVER, { p: [0, -0.088, 0.372], r: [0, 0.5, 0], o: 0.004 });
  k.add(
    prof(
      'laser-charm',
      (s) => {
        s.moveTo(0.03, 0);
        s.quadraticCurveTo(0.0, 0.03, -0.022, 0.002);
        s.lineTo(-0.04, 0.02);
        s.lineTo(-0.034, 0);
        s.lineTo(-0.04, -0.02);
        s.lineTo(-0.022, -0.002);
        s.quadraticCurveTo(0.0, -0.03, 0.03, 0);
      },
      0.012,
      0.004,
    ),
    GOLD,
    { p: [0, -0.142, 0.372], r: [0, 0.5, H], skin: false, o: 0.005 },
  );
  // scope
  k.add(cyl(0.027, 0.027, 0.2, 12), DARK, { p: [0, AY + 0.078, -0.2] });
  k.add(cyl(0.038, 0.027, 0.055, 12), DARK, { p: [0, AY + 0.078, -0.327] });
  k.add(cyl(0.027, 0.034, 0.045, 12), DARK, { p: [0, AY + 0.078, -0.078] });
  k.add(disc(0.034, 12), 0xffffff, { p: [0, AY + 0.078, -0.3552], r: [0, PI, 0], cell: CELL.lens, o: 0 });
  k.add(disc(0.03, 12), 0xffffff, { p: [0, AY + 0.078, -0.0548], cell: CELL.lens, o: 0 });
  k.add(box(0.022, 0.034, 0.024), GOLD, { p: [0, AY + 0.04, -0.14] });
  k.add(box(0.022, 0.034, 0.024), GOLD, { p: [0, AY + 0.04, -0.26] });
  k.add(cylY(0.013, 0.013, 0.024, 8), GOLD, { p: [0, AY + 0.112, -0.2], o: 0.005 });
  // folded bipod
  k.add(box(0.034, 0.02, 0.03), DARK, { p: [0, AY - 0.036, -0.44] });
  for (const side of [-1, 1]) {
    k.add(cyl(0.007, 0.007, 0.15, 6), DARK, { p: [side * 0.022, AY - 0.05, -0.515], r: [0.12, side * -0.1, 0], o: 0.005 });
    k.add(sph(0.012, 8, 6), 0xe8413c, { p: [side * 0.03, AY - 0.059, -0.59], skin: false, o: 0.005 });
  }
  // warning stickers
  k.add(arcZ(0.0312, 0.055, 90, 100, 5), 0xffffff, { p: [0, AY, -0.03], cell: CELL.warning, uvRot: 3, o: 0 });
  k.add(arcZ(0.0312, 0.055, 270, 100, 5), 0xffffff, { p: [0, AY, -0.03], cell: CELL.warning, uvRot: 1, o: 0 });
  k.muzzle = [0, AY, -0.665];
}

// ---------------------------------------------------------------------------
// 5. Rybomiot (fish launcher)
// ---------------------------------------------------------------------------
function rybomiot(k: Kit): void {
  const TEAL = 0x44b3bd;
  const YEL = 0xf6d743;
  const BLUE = 0x2f6fb5;
  const DARK = 0x3d4863;
  const FISH = 0xa9c9e8;
  const FIN = 0x5b93d6;
  const AY = 0.075;
  k.scale = 0.94;

  // launch tube with fish-scale paint
  k.add(cyl(0.054, 0.054, 0.3, 14), TEAL, { p: [0, AY, -0.275] });
  k.add(cyl(0.0555, 0.0555, 0.24, 14, true), 0xffffff, { p: [0, AY, -0.27], cell: CELL.scales, o: 0 });
  k.add(cyl(0.068, 0.06, 0.045, 14), YEL, { p: [0, AY, -0.418] });
  k.add(cyl(0.06, 0.06, 0.03, 14), YEL, { p: [0, AY, -0.14] });
  // revolver drum with six chambers
  k.add(cyl(0.07, 0.07, 0.105, 12), DARK, { p: [0, AY, -0.07] });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2 + PI / 6;
    k.add(cyl(0.028, 0.028, 0.112, 8), YEL, { p: [Math.cos(a) * 0.056, AY + Math.sin(a) * 0.056, -0.07] });
  }
  // receiver, stubby stock, grip, foregrip
  k.add(
    prof('ryb-recv', (s) => rrect(s, -0.1, 0.022, 0.02, 0.128, 0.02), 0.07, 0.016),
    TEAL,
  );
  k.add(
    prof(
      'ryb-stock',
      (s) => {
        s.moveTo(-0.09, 0.112);
        s.lineTo(-0.25, 0.102);
        s.quadraticCurveTo(-0.275, 0.1, -0.275, 0.078);
        s.lineTo(-0.275, -0.004);
        s.quadraticCurveTo(-0.275, -0.024, -0.25, -0.018);
        s.lineTo(-0.09, 0.04);
        s.closePath();
      },
      0.05,
      0.014,
    ),
    BLUE,
  );
  k.add(prof('grip', (s) => gripShape(s), 0.042, 0.012), BLUE);
  triggerGuard(k, DARK, YEL);
  k.add(capsY(0.02, 0.05, 8), BLUE, { p: [0, -0.012, -0.3] });
  // ring sight
  k.add(torus(0.02, 0.0055, 5, 12), YEL, { p: [0, AY + 0.088, -0.4] });
  k.add(box(0.012, 0.022, 0.012), YEL, { p: [0, AY + 0.062, -0.4], o: 0.004 });
  k.add(box(0.03, 0.02, 0.02), DARK, { p: [0, 0.136, -0.05] });
  // the herring stuck in the muzzle: fat body plug + forked tail
  k.add(sph(0.047, 12, 8), FISH, { p: [0, AY, -0.44], s: [0.62, 0.9, 1.25], skin: false });
  k.add(
    prof(
      'ryb-tail',
      (s) => {
        s.moveTo(0.45, AY + 0.02);
        s.quadraticCurveTo(0.5, AY + 0.012, 0.515, AY + 0.012);
        s.quadraticCurveTo(0.55, AY + 0.03, 0.6, AY + 0.082);
        s.quadraticCurveTo(0.575, AY + 0.02, 0.558, AY);
        s.quadraticCurveTo(0.575, AY - 0.02, 0.6, AY - 0.082);
        s.quadraticCurveTo(0.55, AY - 0.03, 0.515, AY - 0.012);
        s.quadraticCurveTo(0.5, AY - 0.012, 0.45, AY - 0.02);
        s.closePath();
      },
      0.016,
      0.006,
    ),
    FIN,
    { skin: false },
  );
  k.muzzle = [0, AY, -0.46];
}

// ---------------------------------------------------------------------------
// 6. Drapaki (claw stars)
// ---------------------------------------------------------------------------
function drapaki(k: Kit): void {
  const IVORY = 0xf7f0e0;
  const HUB = 0x3d4260;
  const blade = prof(
    'claw',
    (s) => {
      s.moveTo(-0.019, 0.012);
      s.quadraticCurveTo(-0.03, 0.07, 0.04, 0.092);
      s.quadraticCurveTo(0.004, 0.06, 0.019, 0.012);
      s.closePath();
    },
    0.013,
    0.0045,
    { side: false, curve: 7 },
  );
  const fan: [number, number, number][] = [
    [-0.5, 0.018, 0.35],
    [0, -0.002, 0.0],
    [0.5, -0.022, -0.3],
  ];
  const names: string[] = [];
  fan.forEach(([a, z, spin], i) => {
    const name = 'star' + i;
    names.push(name);
    k.node(name, [Math.sin(a) * 0.118, Math.cos(a) * 0.118 - 0.012, z], [0, 0, -a + spin]);
    for (let b = 0; b < 4; b++) k.add(blade, IVORY, { r: [0, 0, (b * PI) / 2], node: name });
    k.add(cyl(0.027, 0.027, 0.02, 12), HUB, { node: name });
    k.add(sph(0.012, 8, 6), 0xe8413c, { p: [0, 0, 0.009], s: [1, 1, 0.6], node: name, skin: false, o: 0 });
    k.add(sph(0.012, 8, 6), 0xe8413c, { p: [0, 0, -0.009], s: [1, 1, 0.6], node: name, skin: false, o: 0 });
  });
  k.refs.ammoNodes = names;
  k.outline = 0.006;
  k.muzzle = [0, 0.11, -0.06];
}

// ---------------------------------------------------------------------------
// 7. Kapciomiot (slipper shotgun)
// ---------------------------------------------------------------------------
function kapciomiot(k: Kit): void {
  const STEEL = 0x97a3bc;
  const WOOD = 0xbd7a3f;
  const CREAM = 0xfff3d6;
  const PINK = 0xd266a6;
  const BRASS = 0xe0b74f;
  const DARK = 0x3d3a52;
  k.shift = [0, 0, -0.055];
  // floral receiver
  k.add(
    prof('kap-recv', (s) => rrect(s, -0.035, 0.012, 0.095, 0.108, 0.018), 0.108, 0.016),
    CREAM,
  );
  for (const side of [-1, 1]) {
    k.add(plane(0.1, 0.068), 0xffffff, { p: [side * 0.0548, 0.06, -0.03], r: [0, side * H, 0], cell: CELL.floral, o: 0 });
    k.add(sph(0.014, 8, 6), PINK, { p: [side * 0.026, 0.114, 0.02], skin: false, o: 0.005 });
  }
  // sawn-off curved wooden grip
  k.add(
    prof(
      'kap-grip',
      (s) => {
        s.moveTo(-0.02, 0.098);
        s.quadraticCurveTo(-0.105, 0.085, -0.14, -0.025);
        s.quadraticCurveTo(-0.15, -0.07, -0.118, -0.078);
        s.quadraticCurveTo(-0.09, -0.08, -0.082, -0.04);
        s.quadraticCurveTo(-0.07, 0.01, -0.02, 0.022);
        s.closePath();
      },
      0.054,
      0.016,
    ),
    WOOD,
  );
  triggerGuard(k, BRASS, PINK, 0.004, -0.01);

  // break-open barrel assembly (hinge under the breech)
  k.node('break', [0, 0.022, -0.09]);
  k.refs.breakNode = 'break';
  for (const side of [-1, 1]) {
    k.add(cyl(0.042, 0.042, 0.28, 12), STEEL, { p: [side * 0.041, 0.04, -0.14], node: 'break' });
    k.add(cyl(0.046, 0.046, 0.026, 12), PINK, { p: [side * 0.041, 0.04, -0.268], node: 'break' });
    k.add(disc(0.034, 12), DARK, { p: [side * 0.041, 0.04, -0.2815], r: [0, PI, 0], node: 'break', o: 0, skin: false });
  }
  k.add(box(0.022, 0.014, 0.25), BRASS, { p: [0, 0.078, -0.135], node: 'break' });
  k.add(sph(0.009, 8, 6), BRASS, { p: [0, 0.092, -0.25], node: 'break', o: 0.004 });
  k.add(
    prof('kap-fore', (s) => rrect(s, 0.02, -0.03, 0.17, 0.012, 0.014), 0.104, 0.014),
    WOOD,
    { node: 'break' },
  );
  // two plaid slippers poking out of the barrels
  const slips: string[] = [];
  [1, -1].forEach((side, i) => {
    const name = 'slipper' + i;
    slips.push(name);
    k.node(name, [side * 0.041, 0.04, -0.262], [0, 0, 0], 'break');
    k.add(sph(0.036, 12, 8), 0xffffff, { p: [0, -0.002, -0.05], s: [0.95, 0.8, 1.7], r: [0, -H, 0], node: name, cell: CELL.plaid, skin: false });
    k.add(sph(0.034, 10, 6), 0x7a4a2a, { p: [0, -0.02, -0.05], s: [1.02, 0.42, 1.78], node: name, skin: false });
    k.add(torus(0.024, 0.011, 6, 12), CREAM, { p: [0, 0.006, -0.024], r: [0.5, 0, 0], node: name, skin: false, o: 0.005 });
    k.add(sph(0.015, 8, 6), CREAM, { p: [0, 0.03, -0.062], node: name, skin: false, o: 0.005 });
  });
  k.refs.ammoNodes = slips;
  k.muzzle = [0, 0.062, -0.4];
}

// ---------------------------------------------------------------------------
// 8. Psik (water pistol)
// ---------------------------------------------------------------------------
function psik(k: Kit): void {
  const NEON = 0x58e84a;
  const ORANGE = 0xff8a3c;
  const WATER = 0x2fb4e8;
  const PALE = 0xf0fff0;
  const slide = (s: THREE.Shape, i: number): void => {
    s.moveTo(-0.045 + i, 0.034 + i);
    s.lineTo(0.165 - i, 0.034 + i);
    s.quadraticCurveTo(0.192 - i, 0.036 + i, 0.192 - i, 0.06);
    s.quadraticCurveTo(0.192 - i, 0.094 - i, 0.16 - i, 0.096 - i);
    s.lineTo(-0.04 + i, 0.1 - i);
    s.quadraticCurveTo(-0.066 + i, 0.1 - i, -0.066 + i, 0.076 - i);
    s.lineTo(-0.066 + i, 0.054 + i);
    s.quadraticCurveTo(-0.066 + i, 0.034 + i, -0.045 + i, 0.034 + i);
  };
  const grip = (s: THREE.Shape, i: number): void => {
    s.moveTo(0.036 - i, 0.05);
    s.lineTo(-0.03 + i, 0.05);
    s.lineTo(-0.066 + i, -0.078 + i);
    s.quadraticCurveTo(-0.07 + i, -0.098 + i, -0.05 + i, -0.098 + i);
    s.lineTo(-0.016 - i, -0.102 + i);
    s.quadraticCurveTo(-0.002 - i, -0.102 + i, 0.002 - i, -0.086 + i);
    s.closePath();
  };
  k.add(prof('psik-slide', (s) => slide(s, 0), 0.046, 0.014), NEON, { grp: 'glass' });
  k.add(prof('psik-grip', (s) => grip(s, 0), 0.042, 0.013), NEON, { grp: 'glass' });
  k.add(prof('psik-slide-core', (s) => slide(s, 0.009), 0.028, 0.008), WATER, { o: 0, skin: false, cf: (_x, y) => (y > 0.072 ? PALE : WATER) });
  k.add(prof('psik-grip-core', (s) => grip(s, 0.009), 0.024, 0.007), WATER, { o: 0, skin: false });
  // nozzle, trigger, guard
  k.add(cyl(0.011, 0.017, 0.034, 8), ORANGE, { p: [0, 0.064, -0.203], skin: false });
  k.add(torus(0.026, 0.0055, 5, 12), ORANGE, { p: [0, 0.018, -0.062], r: [0, H, 0], skin: false, o: 0.005 });
  k.add(box(0.01, 0.03, 0.01), ORANGE, { p: [0, 0.022, -0.054], r: [0.35, 0, 0], skin: false, o: 0.004 });
  // water tank on top
  k.add(cylY(0.016, 0.018, 0.022, 10), ORANGE, { p: [0, 0.104, -0.03], skin: false, o: 0.005 });
  k.add(sph(0.043, 12, 8), 0x9fe3ff, { p: [0, 0.148, -0.03], s: [0.82, 0.86, 1.25], grp: 'glass', skin: false });
  k.add(sph(0.036, 10, 8), WATER, { p: [0, 0.148, -0.03], s: [0.82, 0.86, 1.25], o: 0, skin: false, cf: (_x, y) => (y > 0.008 ? PALE : WATER) });
  k.add(cylY(0.015, 0.015, 0.016, 10), ORANGE, { p: [0, 0.191, -0.03], skin: false, o: 0.005 });
  k.muzzle = [0, 0.064, -0.222];
}

// ---------------------------------------------------------------------------
// 9. Ogorek (cucumber club)
// ---------------------------------------------------------------------------
function ogorek(k: Kit): void {
  const GREEN = 0x4d9a48;
  const LIGHT = 0x86cc62;
  const FLESH = 0xe9f7c0;
  const L = 0.44;
  const bites: [number, number, number, number][] = [
    [0.0, 0.372, -0.058, 0.036],
    [0.03, 0.34, -0.054, 0.027],
    [-0.028, 0.345, -0.056, 0.026],
  ];
  const body = G('ogorek-body', () => {
    const curve = new THREE.SplineCurve([
      new THREE.Vector2(0.0001, 0),
      new THREE.Vector2(0.024, 0.006),
      new THREE.Vector2(0.036, 0.04),
      new THREE.Vector2(0.041, 0.12),
      new THREE.Vector2(0.045, 0.22),
      new THREE.Vector2(0.047, 0.32),
      new THREE.Vector2(0.042, 0.39),
      new THREE.Vector2(0.028, 0.428),
      new THREE.Vector2(0.0001, L),
    ]);
    const g = new THREE.LatheGeometry(curve.getPoints(22), 20);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      // gentle banana bend
      v.z -= Math.sin((v.y / L) * PI) * 0.016;
      for (const [bx, by, bz, br] of bites) {
        c.set(bx, by, bz - 0.016);
        const d = v.distanceTo(c);
        if (d < br) v.sub(c).multiplyScalar(br / Math.max(d, 1e-5)).add(c);
      }
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  });
  const inBite = (x: number, y: number, z: number): boolean => {
    for (const [bx, by, bz, br] of bites) {
      if (Math.hypot(x - bx, y - by, z - (bz - 0.016)) < br + 0.0012) return true;
    }
    return false;
  };
  k.shift = [0, -0.07, 0];
  k.rot = [-0.62, 0, 0];
  k.add(body, GREEN, {
    cf: (x, y, z) => {
      if (inBite(x, y, z)) return FLESH;
      if (y < 0.02 || y > L - 0.014) return LIGHT;
      const a = Math.atan2(z + Math.sin((y / L) * PI) * 0.016, x);
      return Math.cos(a * 6) > 0.72 ? LIGHT : GREEN;
    },
  });
  // warts
  const rnd = [0.13, 0.71, 0.42, 0.93, 0.27, 0.58, 0.05, 0.84, 0.36, 0.66, 0.19, 0.77, 0.49, 0.98, 0.31, 0.62];
  for (let i = 0; i < 16; i++) {
    const y = 0.05 + (i / 16) * 0.33 + rnd[i] * 0.012;
    const a = i * 2.4 + rnd[(i + 5) % 16];
    const r = 0.037 + 0.01 * Math.sin((y / L) * PI);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r - Math.sin((y / L) * PI) * 0.016;
    if (inBite(x * 1.05, y, z * 1.05) || (y > 0.29 && z < 0)) continue;
    k.add(ico(0.0075), LIGHT, { p: [x, y, z], o: 0, r: [i, i, 0] });
  }
  // dried flower nub at the tip
  k.add(cylY(0.006, 0.01, 0.012, 6), 0x8a6a2c, { p: [0, L + 0.002, 0], skin: false, o: 0.004 });
  k.muzzle = [0, L, -0.01];
}

// ---------------------------------------------------------------------------
// 10. Sledz wybuchowy (herring grenade)
// ---------------------------------------------------------------------------
function sledz(k: Kit): void {
  const BACK = 0x4f86c6;
  const BELLY = 0xe8f0f6;
  const FIN = 0x3f74b5;
  const GOLD = 0xe0b74f;
  const body = G('sledz-body', () => {
    const curve = new THREE.SplineCurve([
      new THREE.Vector2(0.006, 0),
      new THREE.Vector2(0.014, 0.025),
      new THREE.Vector2(0.03, 0.08),
      new THREE.Vector2(0.04, 0.14),
      new THREE.Vector2(0.04, 0.19),
      new THREE.Vector2(0.03, 0.235),
      new THREE.Vector2(0.014, 0.256),
      new THREE.Vector2(0.0001, 0.262),
    ]);
    const g = new THREE.LatheGeometry(curve.getPoints(16), 14);
    g.rotateX(-H);
    g.translate(0, 0, 0.13);
    return g;
  });
  k.add(body, BACK, {
    s: [0.52, 1, 1],
    cf: (x, y, z) => (y > 0.004 + 0.006 * Math.sin(z * 70 + x * 40) ? BACK : BELLY),
  });
  // tail, dorsal fin, pectoral fins
  k.add(
    prof(
      'sledz-tail',
      (s) => {
        s.moveTo(-0.112, 0.01);
        s.quadraticCurveTo(-0.15, 0.02, -0.205, 0.066);
        s.quadraticCurveTo(-0.18, 0.02, -0.168, 0);
        s.quadraticCurveTo(-0.18, -0.02, -0.205, -0.066);
        s.quadraticCurveTo(-0.15, -0.02, -0.112, -0.01);
        s.closePath();
      },
      0.012,
      0.0045,
    ),
    FIN,
  );
  k.add(
    prof(
      'sledz-dorsal',
      (s) => {
        s.moveTo(0.04, 0.03);
        s.quadraticCurveTo(0.0, 0.07, -0.05, 0.068);
        s.quadraticCurveTo(-0.04, 0.04, -0.06, 0.026);
        s.closePath();
      },
      0.01,
      0.004,
    ),
    FIN,
  );
  for (const side of [-1, 1]) {
    k.add(sph(0.02, 8, 6), FIN, { p: [side * 0.021, -0.014, -0.035], s: [0.3, 0.7, 1.3], r: [0, side * 0.5, side * 0.4], o: 0.004 });
    // dead X eye
    k.add(sph(0.016, 10, 6), 0xffffff, { p: [side * 0.0125, 0.008, -0.088], s: [0.5, 1, 1], skin: false, o: 0.004 });
    k.add(patch(0.0165, 62, 4), 0xffffff, { p: [side * 0.0125, 0.008, -0.088], s: [1, 1, 0.5], r: [0, side * H, 0], cell: CELL.xeye, o: 0 });
  }
  // grenade pin + ring through the mouth
  k.add(cyl(0.004, 0.004, 0.03, 6), GOLD, { p: [0, -0.004, -0.136], skin: false, o: 0.004 });
  k.add(torus(0.024, 0.0048, 6, 14), GOLD, { p: [0, -0.026, -0.158], r: [0, 0.75, 0], skin: false, o: 0.005 });
  k.muzzle = [0, 0, -0.16];
  k.outline = 0.0065;
}

// ---------------------------------------------------------------------------
// 11. Kupa-mina (poop on a litter scoop)
// ---------------------------------------------------------------------------
function kupa(k: Kit): void {
  const PINK = 0xff8ebf;
  const PINK_D = 0xe86aa6;
  const BROWN = 0x8f5c38;
  // scoop handle
  k.add(caps(0.019, 0.11, 8), PINK, { p: [0, 0, 0.01] });
  k.add(torus(0.017, 0.007, 5, 12), PINK_D, { p: [0, 0, 0.098], r: [H, 0, 0] });
  k.add(box(0.036, 0.02, 0.06), PINK, { p: [0, 0.002, -0.085], r: [-0.12, 0, 0] });
  // scoop pan
  const PZ = -0.195;
  k.add(
    prof('kupa-pan', (s) => rrect(s, -0.08, -0.085, 0.08, 0.09, 0.03), 0.016, 0.006, { side: false }),
    PINK,
    { p: [0, -0.004, PZ], r: [-H, 0, 0] },
  );
  k.add(plane(0.12, 0.13), 0xffffff, { p: [0, 0.0055, PZ - 0.005], r: [-H, 0, 0], cell: CELL.slots, o: 0 });
  k.add(box(0.15, 0.05, 0.014), PINK, { p: [0, 0.018, PZ + 0.083] });
  for (const side of [-1, 1]) {
    k.add(
      prof('kupa-wall', (s) => poly(s, [-0.09, -0.008, -0.09, 0.05, 0.085, 0.01, 0.085, -0.008]), 0.014, 0.005),
      PINK,
      { p: [side * 0.076, -0.002, PZ] },
    );
  }
  // the poop: soft-serve swirl with a curled tip and a happy little face (front and back)
  const PY = 0.004;
  k.add(
    lathe('kupa-swirl', [0, 0, 0.05, 0, 0.064, 0.012, 0.066, 0.026, 0.056, 0.04, 0.044, 0.044, 0.05, 0.054, 0.05, 0.066, 0.04, 0.078, 0.03, 0.081, 0.035, 0.09, 0.033, 0.1, 0.022, 0.11, 0.012, 0.118, 0.006, 0.13, 0, 0.134], 14),
    BROWN,
    { p: [0, PY, PZ] },
  );
  k.add(sph(0.01, 8, 6), BROWN, { p: [0.008, PY + 0.134, PZ], o: 0.005 });
  for (const face of [-1, 1]) {
    for (const side of [-1, 1]) {
      const a = side * 0.42;
      const ex = Math.sin(a) * 0.046 * face;
      const ez = Math.cos(a) * 0.046 * face;
      k.add(sph(0.0125, 8, 6), 0xffffff, { p: [ex, PY + 0.063, PZ + ez], skin: false, o: 0.0035 });
      k.add(sph(0.0062, 6, 5), 0x2a2233, { p: [ex * 1.2, PY + 0.063, PZ + ez * 1.2], skin: false, o: 0 });
    }
    k.add(torus(0.014, 0.0035, 4, 8, PI), 0x2a2233, { p: [0, PY + 0.03, PZ + face * 0.064], r: [0, 0, PI], skin: false, o: 0 });
  }
  k.muzzle = [0, 0.05, PZ];
  k.outline = 0.0065;
}

// ---------------------------------------------------------------------------
// 12. Teczowe Dzialo (rainbow cannon)
// ---------------------------------------------------------------------------
function tecza(k: Kit): void {
  const WHITE = 0xffffff;
  const YEL = 0xffd23f;
  const AY = 0.07;
  const bands = [0xff5a5f, 0xff9a3c, 0xffd93d, 0x6bd66b, 0x4c9cf0, 0x9b6bf0];
  k.scale = 1.08;
  // rainbow barrel: one ring per colour
  const z0 = -0.07;
  const bl = 0.058;
  bands.forEach((c, i) => {
    const r0 = 0.066 + i * 0.0035;
    k.add(cyl(r0 + 0.0035, r0, bl, 14, true), c, { p: [0, AY, z0 - bl / 2 - i * bl], grp: 'glowvc', skin: false, o: i === 0 ? 0 : -1 });
  });
  const zEnd = z0 - bl * bands.length;
  k.add(torus(0.088, 0.016, 6, 16), WHITE, { p: [0, AY, zEnd] });
  k.add(disc(0.086, 14), 0xfff3a8, { p: [0, AY, zEnd + 0.02], r: [0, PI, 0], grp: 'glow', skin: false, o: 0 });
  k.halo([0, AY, zEnd - 0.01], 0xfff0a0, 0.34);
  // cloud body
  const puffs: [number, number, number, number][] = [
    [0, 0.075, 0.0, 0.096],
    [0.062, 0.1, -0.05, 0.062],
    [-0.062, 0.1, -0.05, 0.062],
    [0, 0.142, -0.02, 0.066],
    [0.058, 0.07, 0.06, 0.064],
    [-0.058, 0.07, 0.06, 0.064],
    [0, 0.12, 0.062, 0.062],
    [0, 0.068, 0.1, 0.07],
  ];
  for (const [x, y, z, r] of puffs) k.add(sph(r, 12, 8), WHITE, { p: [x, y, z] });
  k.add(patch(0.0715, 34, 5), 0xffffff, { p: [0, 0.068, 0.1], cell: CELL.cloudFace, o: 0 });
  // grip + star decorations
  k.add(capsY(0.022, 0.07, 8), YEL, { p: [0, -0.045, 0.0] });
  const star = prof('star', (s) => starPath(s, 0, 0, 0.04, 0.019, 5), 0.016, 0.005, { side: false });
  k.add(star, YEL, { p: [0, 0.224, -0.02], skin: false });
  for (const side of [-1, 1]) {
    k.add(star, YEL, { p: [side * 0.1, 0.09, 0.0], r: [0, side * H, 0.3], skin: false, s: 0.8 });
    k.add(star, 0xff7eb6, { p: [side * 0.084, AY + 0.02, -0.23], r: [0, side * H, -0.2], skin: false, s: 0.62 });
  }
  k.muzzle = [0, AY, zEnd - 0.02];
}

// ---------------------------------------------------------------------------

const BUILDERS: Record<WeaponId, (k: Kit) => void> = {
  miauk47,
  klebkomiot,
  psikacze,
  laser,
  rybomiot,
  drapaki,
  kapciomiot,
  psik,
  ogorek,
  sledz,
  kupa,
  tecza,
};

// ---------------------------------------------------------------------------
// Attachments you can see (shared/gunsmith.ts)
// ---------------------------------------------------------------------------

/** Cardboard tube pushed over the barrel: radius per gun. */
const TUBE_R: Partial<Record<WeaponId, number>> = { miauk47: 0.036, klebkomiot: 0.078, psikacze: 0.026, laser: 0.042, kapciomiot: 0.07, psik: 0.028 };
/** Where the bottle cap sight stands (centre of the ring). */
const CAP_AT: Partial<Record<WeaponId, V3>> = { miauk47: [0, 0.166, -0.03], psik: [0, 0.238, -0.03] };
const CAP_R = 0.027;

/** Height of the bottle cap sight above the grip in weapon-local metres (after Kit.scale), null = none on this kit. */
export function sightLine(id: WeaponId, kit: string): number | null {
  const p = kit.includes('.kapsel') ? CAP_AT[id] : undefined;
  return p ? p[1] * (id === 'miauk47' ? 0.8 : 1) : null;
}

function attach(k: Kit, id: WeaponId, mods: readonly string[]): void {
  const long = mods.includes('recznik');
  const r = TUBE_R[id];
  if (r && (long || mods.includes('rolka'))) {
    const len = long ? 0.3 : 0.15;
    const [x, y, z] = k.muzzle;
    const front = z - len + 0.045; // the barrel sticks a little into the tube
    k.add(cyl(r, r, len, 14), 0xd8b88a, { p: [x, y, front + len / 2], skin: false });
    // the glued seam of a real toilet roll, and what is left of the paper
    for (let i = 0; i < (long ? 4 : 2); i++) k.add(torus(r + 0.0005, 0.0022, 4, 14), 0xb48f5e, { p: [x, y, front + 0.035 + i * 0.07], r: [0.35, 0, 0], o: 0, skin: false });
    k.add(cyl(r + 0.004, r + 0.004, 0.03, 14), 0xfffaf0, { p: [x, y, front + len - 0.02], skin: false });
    k.add(disc(r * 0.82, 12), 0x2a2233, { p: [x, y, front - 0.0012], r: [0, PI, 0], o: 0, skin: false });
    k.muzzle = [x, y, front];
  }
  const cap = CAP_AT[id];
  if (cap && mods.includes('kapsel')) {
    k.add(torus(CAP_R, 0.0055, 6, 18), 0xe8413c, { p: cap, o: 0.004, skin: false });
    k.add(box(0.014, 0.02, 0.018), 0x434a60, { p: [cap[0], cap[1] - CAP_R - 0.009, cap[2]], o: 0.004, skin: false });
    // crimped edge
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * PI * 2;
      k.add(box(0.006, 0.006, 0.012), 0xffd23f, { p: [cap[0] + Math.cos(a) * (CAP_R + 0.005), cap[1] + Math.sin(a) * (CAP_R + 0.005), cap[2]], r: [0, 0, a], o: 0, skin: false });
    }
  }
}

const templates = new Map<string, Template>();
const hullCaches = new Map<string, Map<string, THREE.BufferGeometry | null>>();

export interface WeaponMeshOpts {
  /** Multiplier of the ink outline thickness (default 1 = third-person size; the view model uses ~0.5). */
  outline?: number;
  /** Additive glow sprites (laser lens, rainbow cannon). Default true. */
  halos?: boolean;
  /** Attachment ids (gunsmith.ts); the ones without a shape are ignored. */
  mods?: readonly string[];
}

/**
 * Creates a weapon mesh. Returns a fresh Group each call; geometry and materials are shared.
 * Call releaseOutlines(obj) (toon.ts) when you throw the object away.
 */
export function createWeaponMesh(id: WeaponId, skin: SkinId, opts: WeaponMeshOpts = {}): THREE.Object3D {
  if (!KNOWN_SKINS.has(skin)) skin = 'default';
  const os = opts.outline ?? 1;
  const mods = (opts.mods ?? []).filter((m) => m === 'rolka' || m === 'recznik' || m === 'kapsel').join('.');
  const key = `${id}|${skin}|${os}|${mods}`;
  let tpl = templates.get(key);
  if (!tpl) {
    const kit = new Kit();
    (BUILDERS[id] ?? BUILDERS.psik)(kit);
    if (mods) attach(kit, id, mods.split('.'));
    const hk = `${id}|${os}|${mods}`;
    let hc = hullCaches.get(hk);
    if (!hc) {
      hc = new Map();
      hullCaches.set(hk, hc);
    }
    tpl = kit.build(skin, os, hc);
    templates.set(key, tpl);
  }
  const obj = instantiate(tpl, opts.halos ?? true);
  obj.userData.weaponId = id;
  const halo = obj.getObjectByName('halo');
  if (skin === 'rainbow' || skin === 'lampki' || halo) {
    const base = halo ? halo.scale.x : 0;
    const rainbow = skin === 'rainbow';
    const lights = skin === 'lampki';
    obj.userData.animate = (t: number): void => {
      if (rainbow) animateRainbow(t);
      if (lights) animateLights(t);
      if (halo) halo.scale.setScalar(base * (1 + 0.12 * Math.sin(t * 9)));
    };
  }
  return obj;
}

export const WEAPON_MESH_IDS = Object.keys(BUILDERS) as WeaponId[];
export type { V3 };
