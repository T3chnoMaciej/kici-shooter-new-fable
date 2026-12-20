/**
 * Kici-Shooter 67 - decor props: giant picture-book toys, plants, posters and playground stuff.
 *
 * createDecor(d, quality) returns an object that is already placed (d.pos, d.yaw, d.scale applied).
 *  - Static props are built from ONE shared vertex-coloured toon material (see decor-kit.ts), so the
 *    map renderer bakes all of them into a single draw call (+ one for the ink hulls, + one per
 *    distinct poster / sign / rug / window texture).
 *  - Animated props (decor-anim.ts) keep their own object and cost 1-5 draw calls each.
 * Prototypes are cached per (kind, colour, param); instances only clone the scene nodes.
 *
 * Conventions: ground props have their origin on the floor; wall props (poster, window, clock) are
 * centred, face +Z at yaw 0 and have the wall at z = 0; floaters (cloud, star, planet, ufo, balloon,
 * butterfly) are centred on pos. Params: tree 'crown' (no trunk), lamp 'street', crayon 'stand',
 * window 'day' | 'night', rug 'round' | 'stripes' | 'road' | 'hearts' | 'paws' | 'bubble' | 'check'.
 */
import * as THREE from 'three';
import type { Decor, DecorKind } from '../../shared/types';
import type { Quality } from '../contracts';
import { INK, PALETTE, releaseOutlines } from './toon';
import { darken, hashPos, lighten } from './decor-draw';
import { Kit, decalMat, instantiate, type Ctx, type P2, type V3 } from './decor-kit';
import { RUG_PATTERNS, glowMaterial, posterMaterial, rugIsRound, rugMaterial, signMaterial, skyMaterial } from './decor-tex';
import { ANIM } from './decor-anim';

export interface DecorInstance {
  object: THREE.Object3D;
  /** Animated decor is kept as-is and gets update(); static decor may be merged (baked) by the map scene. */
  animated: boolean;
  update?(dtS: number, timeS: number): void;
  dispose?(): void;
}

const P = PALETTE;
const HALF = Math.PI / 2;
const TAU = Math.PI * 2;
const WOOD = 0xb98a55;
const METAL = 0x6f6688;
const POT = 0xcf7650;
const SOIL = 0x6b4a3a;
const COLORS: number[] = [P.red, P.orange, P.yellow, P.green, P.teal, P.blue, P.purple, P.pink];
/** Kinds whose main colour varies with the placement when Decor.color is not set. */
const HASHED = new Set<DecorKind>(['balloon', 'flower', 'butterfly', 'crayon', 'yarnball']);

const CURTAIN: P2[] = [[-1.95, 1.72], [-0.75, 1.72], [-0.98, 0.9], [-1.38, 0.1], [-1.6, -0.35], [-1.3, -0.9], [-1.1, -1.5], [-1.95, -1.5]];
const LEAF: P2[] = [
  [0, 0], [0.22, 0.02], [0.4, 0.18], [0.2, 0.24], [0.44, 0.36], [0.22, 0.44], [0.4, 0.58], [0.18, 0.62], [0.24, 0.8], [0, 0.92],
  [-0.24, 0.8], [-0.18, 0.62], [-0.4, 0.58], [-0.22, 0.44], [-0.44, 0.36], [-0.2, 0.24], [-0.4, 0.18], [-0.22, 0.02],
];
const FIN: P2[] = [[0.85, 3.0], [1.15, 2.0], [2.1, 0], [1.55, 0], [1.25, 0.75], [0.85, 1.0]];

function smile(k: Kit, x: number, y: number, z: number, r: number, w = 0.02, frown = false): void {
  k.torus(INK, x, y, z, r, w, [0, 0, frown ? 0 : Math.PI], Math.PI, false);
}

function flatMesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  m.userData.noShadow = true;
  return m;
}

function pot(k: Kit, r: number, h: number, col: number): void {
  k.lathe(col, [[0, 0], [r * 0.7, 0], [r * 0.95, h * 0.82], [r * 1.06, h * 0.84], [r * 1.06, h], [r * 0.9, h]]);
  k.cyl(SOIL, 0, h * 0.94, 0, r * 0.9, r * 0.9, 0.05, null, 14, false);
}

type Build = (c: Ctx) => THREE.Object3D;

const STATIC: Partial<Record<DecorKind, Build>> = {
  poster(c) {
    const root = new THREE.Group();
    const tilt = new THREE.Group();
    root.add(tilt);
    const v = c.hash % 4;
    const plane = flatMesh(new THREE.PlaneGeometry(2, 2.6), posterMaterial(c.param || '67'));
    plane.position.z = 0.03;
    tilt.add(plane);
    const k = new Kit(c.low);
    if (v % 2 === 0) {
      const w = c.color ?? (v === 0 ? WOOD : 0xfff3dc);
      for (const s of [-1, 1]) {
        k.box(w, 0, s * 1.34, 0.045, 2.2, 0.1, 0.09);
        k.box(w, s * 1.05, 0, 0.045, 0.1, 2.6, 0.09);
      }
      tilt.add(k.mesh({ thick: 0.02, shadow: false }));
    } else {
      const tape: number[] = [P.pink, P.teal, P.yellow, P.green];
      let i = 0;
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) k.box(c.color ?? tape[(i++ + v) % 4], sx * 0.93, sy * 1.23, 0.04, 0.52, 0.16, 0.012, [0, 0, -sx * sy * 0.78], false);
      tilt.rotation.z = v === 1 ? 0.03 : -0.025;
      tilt.add(k.mesh({ thick: 0, shadow: false }));
    }
    return root;
  },

  sign(c) {
    const root = new THREE.Group();
    const w = c.color ?? WOOD;
    const k = new Kit(c.low);
    k.box(darken(w, 0.15), 0, 1.0, -0.03, 0.16, 2.0, 0.12);
    k.box(w, 0, 1.55, 0.08, 1.9, 0.95, 0.1, [0, 0, 0.04]);
    k.ball(P.green, -0.14, 0.08, 0.05, 0.2, 0.14, 0.16, null, 8);
    k.ball(P.green, 0.16, 0.06, -0.02, 0.16, 0.11, 0.14, null, 8);
    root.add(k.mesh({ thick: 0.03 }));
    const face = flatMesh(new THREE.PlaneGeometry(1.8, 0.86), signMaterial(c.param));
    face.position.set(0, 1.55, 0.134);
    face.rotation.z = 0.04;
    root.add(face);
    return root;
  },

  tree(c) {
    const k = new Kit(c.low);
    const g = c.color ?? P.green;
    const crown = c.param === 'crown';
    const y = crown ? -2.3 : 0;
    if (!crown) {
      k.cyl(P.brown, 0, 1.5, 0, 0.32, 0.52, 3.0);
      k.ball(darken(P.brown, 0.2), 0.05, 1.3, 0.4, 0.13, 0.17, 0.06, null, 8, false);
    }
    k.ball(g, 0, y + 4.1, 0, 2.0, 1.8, 2.0, null, 16);
    k.ball(lighten(g, 0.14), -1.25, y + 3.4, 0.6, 1.25);
    k.ball(darken(g, 0.1), 1.3, y + 3.5, -0.4, 1.3);
    k.ball(lighten(g, 0.22), 0.3, y + 5.3, 0.3, 1.15);
    k.ball(g, 0.2, y + 3.3, -1.2, 1.2);
    for (const [az, el] of [[0.4, 0.3], [1.9, 0.1], [3.4, 0.45], [4.6, -0.05], [5.6, 0.6], [2.7, -0.2]] as P2[]) {
      k.dot(P.red, Math.cos(el) * Math.sin(az) * 2.0, y + 4.1 + Math.sin(el) * 1.8, Math.cos(el) * Math.cos(az) * 2.0, 0.2);
    }
    return k.mesh({ thick: 0.06 });
  },

  bush(c) {
    const k = new Kit(c.low);
    const g = c.color ?? P.green;
    k.ball(g, 0, 0.55, 0, 0.8, 0.62, 0.7);
    k.ball(lighten(g, 0.14), -0.65, 0.42, 0.15, 0.55, 0.45, 0.5);
    k.ball(darken(g, 0.1), 0.7, 0.45, -0.1, 0.6, 0.5, 0.55);
    k.ball(lighten(g, 0.22), 0.15, 0.9, 0.1, 0.5, 0.42, 0.45);
    for (const [x, yy, z] of [[-0.3, 0.9, 0.5], [0.45, 0.75, 0.5], [-0.75, 0.6, 0.5], [0.85, 0.7, 0.3], [0.1, 1.25, 0.25], [0.2, 0.45, 0.7]] as V3[]) k.dot(P.pink, x, yy, z, 0.09);
    return k.mesh({ thick: 0.035 });
  },

  lamp(c) {
    const root = new THREE.Group();
    const k = new Kit(c.low);
    const glow = new THREE.Sprite(glowMaterial());
    if (c.param === 'street') {
      const m = c.color ?? 0x5d6480;
      k.cyl(m, 0, 0.15, 0, 0.3, 0.42, 0.3);
      k.cyl(m, 0, 2.1, 0, 0.09, 0.12, 3.7, null, 8);
      k.cyl(darken(m, 0.2), 0, 3.97, 0, 0.38, 0.3, 0.1, null, 6);
      k.cyl(lighten(P.yellow, 0.55), 0, 4.37, 0, 0.44, 0.32, 0.7, null, 6);
      k.cyl(darken(m, 0.2), 0, 4.92, 0, 0.02, 0.58, 0.42, null, 6);
      k.dot(P.yellow, 0, 5.18, 0, 0.09);
      glow.position.set(0, 4.37, 0);
      glow.scale.set(3.4, 3.4, 1);
    } else {
      const col = c.color ?? P.yellow;
      k.cyl(METAL, 0, 0.08, 0, 0.5, 0.58, 0.16, null, 16);
      k.cyl(METAL, 0, 1.45, 0, 0.06, 0.06, 2.6, null, 8);
      k.cyl(lighten(col, 0.3), 0, 3.0, 0, 0.48, 0.85, 0.85, null, 16);
      k.torus(darken(col, 0.12), 0, 2.6, 0, 0.85, 0.045, [HALF, 0, 0]);
      k.torus(darken(col, 0.12), 0, 3.42, 0, 0.48, 0.04, [HALF, 0, 0]);
      k.cyl(INK, 0.3, 2.3, 0.2, 0.012, 0.012, 0.5, null, 4, false);
      k.dot(P.red, 0.3, 2.03, 0.2, 0.06);
      glow.position.set(0, 2.85, 0);
      glow.scale.set(3.6, 3.6, 1);
    }
    root.add(k.mesh({ thick: 0.035 }), glow);
    return root;
  },

  rocket(c) {
    const k = new Kit(c.low);
    const col = c.color ?? P.red;
    k.lathe(0xfff7ea, [[0.55, 0.7], [0.9, 1.0], [1.08, 2.0], [1.12, 3.4], [1.0, 4.6], [0.8, 5.4]], null, 18);
    k.lathe(col, [[0.8, 5.4], [0.62, 6.0], [0.36, 6.6], [0, 7.0]], null, 18);
    k.dot(P.yellow, 0, 7.02, 0, 0.14);
    k.cyl(METAL, 0, 0.5, 0, 0.56, 0.72, 0.5);
    k.torus(P.blue, 0, 1.5, 0, 1.02, 0.09, [HALF, 0, 0]);
    k.torus(col, 0, 5.4, 0, 0.8, 0.08, [HALF, 0, 0]);
    for (let i = 0; i < 3; i++) k.extrude(col, FIN, 0.16, null, [0, (i * TAU) / 3 + 0.5, 0], null, 0.04);
    for (const s of [1, -1]) {
      k.torus(P.blue, 0, 3.6, s * 1.1, 0.42, 0.1);
      k.ball(0xbfe6ff, 0, 3.6, s * 1.02, 0.4, 0.4, 0.14, null, 10, false);
      k.dot(0xffffff, -0.14, 3.76, s * 1.15, 0.08, 0.02);
    }
    return k.mesh({ thick: 0.06 });
  },

  yarnball(c) {
    const k = new Kit(c.low);
    const col = c.color ?? P.pink;
    k.ball(col, 0, 0.6, 0, 0.6, 0.6, 0.6, null, 18);
    for (let i = 0; i < 6; i++) k.torus(i % 2 ? lighten(col, 0.3) : darken(col, 0.18), 0, 0.6, 0, 0.585, 0.04, [i * 0.9 + 0.3, i * 1.7, 0], TAU, false);
    k.tube(col, [[0.4, 0.2, 0.35], [0.75, 0.05, 0.45], [1.0, 0.04, 0.2], [1.2, 0.04, 0.5], [1.45, 0.04, 0.35]], 0.04, 16, 6);
    return k.mesh({ thick: 0.035 });
  },

  fishbone(c) {
    const k = new Kit(c.low);
    const col = c.color ?? 0xfff3dc;
    k.at([0, 0.13, 0], [-HALF, 0, 0], null, () => {
      k.extrude(col, [[0.45, -0.5], [1.3, -0.16], [1.38, 0.16], [0.45, 0.5], [0.3, 0]], 0.2, null, null, null, 0.03);
      k.extrude(col, [[-0.85, 0], [-1.45, 0.55], [-1.2, 0], [-1.45, -0.55]], 0.18, null, null, null, 0.03);
    });
    k.caps(col, -0.25, 0.13, 0, 0.09, 1.4, [0, 0, HALF]);
    for (let i = 0; i < 4; i++) k.caps(col, 0.2 - i * 0.34, 0.13, 0, 0.08, 0.9 - i * 0.14, [HALF, 0, 0.25]);
    k.dot(INK, 0.92, 0.26, -0.14, 0.1, 0.03, [HALF, 0, 0]);
    return k.mesh({ thick: 0.03 });
  },

  teddy(c) {
    const k = new Kit(c.low);
    const fur = c.color ?? 0xc98f5a;
    const light = lighten(fur, 0.4);
    k.ball(fur, 0, 1.25, 0, 1.15, 1.25, 1.05, null, 16);
    k.ball(light, 0, 1.2, 0.62, 0.78, 0.85, 0.55, null, 12, false);
    k.box(P.teal, 0.36, 0.95, 1.1, 0.42, 0.42, 0.06, [0.2, 0.3, 0.25], false);
    for (const [x, y] of [[0.26, 1.05], [0.46, 1.05], [0.26, 0.85], [0.46, 0.85]] as P2[]) k.dot(INK, x + 0.01, y, 1.12 - (x - 0.36) * 0.3, 0.025);
    k.ball(fur, 0, 2.85, 0.1, 0.9, 0.82, 0.85, null, 16);
    k.ball(light, 0, 2.68, 0.82, 0.38, 0.3, 0.28, null, 10, false);
    k.dot(INK, 0, 2.79, 1.07, 0.11, 0.08);
    smile(k, 0, 2.66, 1.08, 0.1, 0.025);
    k.ball(P.red, 0, 2.08, 0.9, 0.1, 0.1, 0.1, null, 8);
    for (const s of [-1, 1]) {
      k.ball(fur, s * 0.68, 3.5, 0.05, 0.33, 0.33, 0.2);
      k.dot(light, s * 0.68, 3.5, 0.17, 0.2, 0.1);
      k.cyl(INK, s * 0.33, 3.02, 0.87, 0.09, 0.09, 0.05, [HALF, 0, 0], 10, false);
      k.dot(0xffffff, s * 0.33 - 0.03, 3.05, 0.9, 0.028, 0.012);
      k.caps(fur, s * 0.62, 0.42, 1.0, 0.42, 0.55, [HALF, 0, -s * 0.25]);
      k.dot(light, s * 0.79, 0.42, 1.67, 0.3, 0.08, [0, s * 0.25, 0]);
      k.caps(fur, s * 1.12, 1.55, 0.35, 0.3, 0.7, [-0.5, 0, s * 0.55]);
      k.ball(P.red, s * 0.24, 2.08, 0.88, 0.22, 0.15, 0.1, [0, 0, s * 0.3], 8);
    }
    return k.mesh({ thick: 0.05 });
  },

  duck(c) {
    const k = new Kit(c.low);
    const y = c.color ?? P.yellow;
    k.ball(y, 0, 0.5, 0, 0.55, 0.45, 0.72, null, 14);
    k.ball(y, 0, 0.74, -0.62, 0.2, 0.2, 0.3, [-0.6, 0, 0]);
    k.ball(y, 0, 1.08, 0.36, 0.38, 0.36, 0.38, null, 14);
    k.ball(P.orange, 0, 1.01, 0.76, 0.2, 0.07, 0.18);
    k.ball(darken(P.orange, 0.12), 0, 0.95, 0.72, 0.16, 0.05, 0.13, null, 8, false);
    for (const s of [-1, 1]) {
      k.dot(INK, s * 0.2, 1.19, 0.66, 0.055);
      k.ball(lighten(y, 0.3), s * 0.52, 0.56, -0.05, 0.12, 0.26, 0.42, [0.2, 0, 0], 10);
    }
    return k.mesh({ thick: 0.03 });
  },

  crayon(c) {
    const k = new Kit(c.low);
    const col = c.color ?? P.red;
    const r = 0.22;
    const stand = c.param === 'stand';
    k.at(stand ? null : [-1.37, r + 0.02, 0], stand ? null : [0, 0, -HALF], null, () => {
      k.cyl(col, 0, 1.1, 0, r, r, 2.2);
      k.cyl(col, 0, 2.26, 0, 0.13, r, 0.12);
      k.cyl(col, 0, 2.56, 0, 0.03, 0.13, 0.5);
      k.cyl(lighten(col, 0.62), 0, 1.1, 0, r + 0.015, r + 0.015, 1.5, null, 12, false);
      for (const y of [0.5, 1.7]) k.cyl(darken(col, 0.25), 0, y, 0, r + 0.022, r + 0.022, 0.07, null, 12, false);
      k.cyl(darken(col, 0.1), 0, 1.1, 0, r + 0.022, r + 0.022, 0.42, null, 12, false);
    });
    return k.mesh({ thick: 0.035 });
  },

  ball(c) {
    const k = new Kit(c.low);
    const cols: number[] = [c.color ?? P.red, 0xffffff, P.blue, 0xffffff, P.yellow, 0xffffff];
    k.at([0, 0.8, 0], [0.5, 0.3, 0.35], null, () => {
      for (let i = 0; i < 6; i++) k.geo(new THREE.SphereGeometry(0.8, 4, 12, (i * Math.PI) / 3, Math.PI / 3), cols[i]);
      for (const s of [-1, 1]) k.ball(0xffffff, 0, s * 0.775, 0, 0.17, 0.04, 0.17, null, 10, false);
    });
    return k.mesh({ thick: 0.04 });
  },

  pawprints(c) {
    const k = new Kit(true);
    const col = c.color ?? 0x9a8576;
    for (let i = 0; i < 6; i++) {
      const s = i % 2 ? 1 : -1;
      k.at([s * 0.2, 0.02, i * 0.55 - 1.4], [0, -s * 0.18, 0], null, () => {
        k.flat(col, 0, 0, 0, 0.15, 0.12);
        for (const [tx, tz] of [[-0.15, 0.14], [-0.055, 0.21], [0.055, 0.21], [0.15, 0.14]] as P2[]) k.flat(col, tx, 0, tz, 0.05, 0.06, 0, 8);
      });
    }
    return k.mesh({ thick: 0, shadow: false, material: decalMat() });
  },

  rug(c) {
    const root = new THREE.Group();
    const pat = RUG_PATTERNS.includes(c.param) ? c.param : 'round';
    const m = flatMesh(rugIsRound(pat) ? new THREE.CircleGeometry(2.5, 32) : new THREE.PlaneGeometry(6, 4), rugMaterial(pat, c.color));
    m.rotation.x = -HALF;
    m.position.y = 0.02;
    root.add(m);
    return root;
  },

  window(c) {
    const night = c.param === 'night';
    const root = new THREE.Group();
    const sky = flatMesh(new THREE.PlaneGeometry(2.7, 2.7), skyMaterial(night));
    sky.position.z = 0.03;
    root.add(sky);
    const k = new Kit(c.low);
    const fr = 0xfff3dc;
    const cur = c.color ?? (night ? P.purple : P.red);
    for (const s of [-1, 1]) {
      k.box(fr, 0, s * 1.4, 0.11, 3.0, 0.2, 0.22);
      k.box(fr, s * 1.4, 0, 0.11, 0.2, 3.0, 0.22);
      k.ball(P.yellow, s * 2.03, 1.78, 0.36, 0.1, 0.1, 0.1, null, 8);
      k.extrude(cur, CURTAIN, 0.1, [0, 0, 0.34], null, [s, 1, 1], 0.03);
      k.box(P.yellow, s * 1.6, -0.35, 0.36, 0.42, 0.1, 0.2);
    }
    k.box(fr, 0, 0, 0.08, 0.1, 2.6, 0.12, null, false);
    k.box(fr, 0, 0, 0.08, 2.6, 0.1, 0.12, null, false);
    k.box(lighten(WOOD, 0.2), 0, -1.58, 0.22, 3.5, 0.14, 0.5);
    k.cyl(WOOD, 0, 1.78, 0.36, 0.05, 0.05, 4.0, [0, 0, HALF], 8);
    root.add(k.mesh({ thick: 0.03 }));
    return root;
  },

  plant(c) {
    const k = new Kit(c.low);
    const g = c.color ?? 0x4fae68;
    pot(k, 0.62, 0.9, POT);
    for (let i = 0; i < 7; i++) {
      const az = i * 2.4 + 0.3, th = 0.3 + (i % 4) * 0.22, len = 1.0 + ((i * 7) % 5) * 0.16;
      const ex = Math.sin(az) * Math.sin(th) * len, ey = 0.85 + Math.cos(th) * len, ez = Math.cos(az) * Math.sin(th) * len;
      k.tube(darken(g, 0.2), [[0, 0.8, 0], [ex * 0.3, 0.85 + (ey - 0.85) * 0.6, ez * 0.3], [ex, ey, ez]], 0.035, 8, 5, false);
      k.at([ex, ey, ez], [0, az, 0], null, () => k.extrude(i % 2 ? g : lighten(g, 0.16), LEAF, 0.05, null, [HALF + 0.25 + th * 0.5, 0, 0], 1.2 + (i % 3) * 0.25));
    }
    return k.mesh({ thick: 0.035 });
  },

  litterbox(c) {
    const k = new Kit(c.low);
    const g = c.color ?? 0xaab0c2;
    const rim = lighten(g, 0.35);
    const sand = 0xf0dcae;
    const lump = 0x7a5236;
    k.box(g, 0, 0.06, 0, 3.0, 0.12, 2.2);
    for (const s of [-1, 1]) {
      k.box(g, 0, 0.38, s * 1.04, 3.0, 0.64, 0.12);
      k.box(g, s * 1.44, 0.38, 0, 0.12, 0.64, 2.2);
      k.box(rim, 0, 0.72, s * 1.04, 3.14, 0.1, 0.22);
      k.box(rim, s * 1.44, 0.72, 0, 0.22, 0.1, 2.3);
    }
    k.box(sand, 0, 0.4, 0, 2.76, 0.3, 1.96, null, false);
    k.ball(sand, -0.55, 0.55, 0.2, 0.9, 0.3, 0.7, null, 12, false);
    k.ball(sand, 0.7, 0.55, -0.3, 0.6, 0.2, 0.5, null, 12, false);
    k.ball(lump, 0.75, 0.74, -0.3, 0.26, 0.15, 0.26);
    k.ball(lump, 0.75, 0.92, -0.3, 0.19, 0.12, 0.19);
    k.ball(lump, 0.76, 1.06, -0.3, 0.11, 0.1, 0.11);
    k.dot(lighten(lump, 0.5), 0.66, 0.96, -0.16, 0.04, 0.02);
    k.caps(P.teal, -0.3, 1.0, 0.45, 0.06, 0.8, [0.4, 0, -0.5]);
    k.box(P.teal, -0.56, 0.62, 0.27, 0.42, 0.07, 0.5, [0.4, 0, -0.5]);
    return k.mesh({ thick: 0.04 });
  },

  cactus(c) {
    const k = new Kit(c.low);
    const g = c.color ?? 0x5fb878;
    pot(k, 0.56, 0.74, POT);
    k.caps(g, 0, 1.45, 0, 0.42, 1.0);
    k.caps(g, -0.62, 1.45, 0, 0.17, 0.35, [0, 0, HALF]);
    k.caps(g, -0.85, 1.8, 0, 0.17, 0.45);
    k.caps(g, 0.6, 1.15, 0, 0.16, 0.3, [0, 0, HALF]);
    k.caps(g, 0.8, 1.45, 0, 0.16, 0.4);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      k.ball(P.pink, Math.cos(a) * 0.17, 2.42, Math.sin(a) * 0.17, 0.14, 0.08, 0.14, null, 8);
    }
    k.dot(P.yellow, 0, 2.47, 0, 0.1);
    for (const s of [-1, 1]) {
      k.dot(0xffffff, s * 0.16, 1.75, 0.38, 0.1, 0.05);
      k.dot(INK, s * 0.16, 1.74, 0.425, 0.045, 0.03);
      k.box(INK, s * 0.17, 1.92, 0.4, 0.17, 0.035, 0.03, [0, 0, -s * 0.4], false);
    }
    smile(k, 0, 1.5, 0.42, 0.07, 0.02, true);
    k.ball(0x9fd8ff, 0.33, 1.98, 0.28, 0.06, 0.09, 0.06, null, 8, false);
    for (let i = 0; i < 10; i++) {
      const a = i * 2.4 + 0.5, y = 0.95 + ((i * 37) % 100) / 100 * 1.25;
      if (Math.cos(a) > 0.55 && y > 1.35 && y < 2.05) continue;
      k.dot(lighten(g, 0.5), Math.sin(a) * 0.42, y, Math.cos(a) * 0.42, 0.035);
    }
    return k.mesh({ thick: 0.035 });
  },
};

// ---------------------------------------------------------------------------
// bunting: built per placement (depends on pos -> pos2)
// ---------------------------------------------------------------------------

function bunting(d: Decor): DecorInstance {
  const a = d.pos;
  const b = d.pos2 ?? [a[0] + 6, a[1], a[2]];
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.max(0.5, Math.hypot(dx, dy, dz));
  const sag = Math.min(1.4, len * 0.09);
  const sc = d.scale ?? 1;
  const at = (u: number): V3 => [dx * u, dy * u - sag * 4 * u * (1 - u), dz * u];
  const n = Math.max(3, Math.round(len / (0.8 * sc)));
  const k = new Kit(true);
  const pts: V3[] = [];
  for (let i = 0; i <= n; i++) pts.push(at(i / n));
  k.tube(0x6b647c, pts, 0.02, n * 2, 4, false);
  for (let i = 0; i < n; i++) {
    const p0 = at((i + 0.1) / n), p1 = at((i + 0.9) / n), mid = at((i + 0.5) / n);
    const col = d.color !== undefined ? (i % 2 ? P.paper : d.color) : COLORS[(i * 3) % COLORS.length];
    k.tris(col, [p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], mid[0], Math.min(p0[1], p1[1]) - 0.7 * sc, mid[2]]);
  }
  const mesh = k.mesh({ thick: 0, double: true });
  mesh.position.set(a[0], a[1], a[2]);
  return { object: mesh, animated: false, dispose: () => mesh.geometry.dispose() };
}

// ---------------------------------------------------------------------------
// createDecor
// ---------------------------------------------------------------------------

const protos = new Map<string, THREE.Object3D>();
function fromProto(key: string, build: () => THREE.Object3D): THREE.Object3D {
  let p = protos.get(key);
  if (!p) {
    p = build();
    protos.set(key, p);
  }
  return instantiate(p);
}

function place(o: THREE.Object3D, d: Decor): void {
  o.position.set(d.pos[0], d.pos[1], d.pos[2]);
  o.rotation.y = d.yaw ?? 0;
  o.scale.setScalar(d.scale ?? 1);
}

/** Builds one placed decor prop. Returns null for unknown kinds. */
export function createDecor(d: Decor, quality: Quality): DecorInstance | null {
  if (d.kind === 'bunting') return bunting(d);
  const low = quality === 'low';
  const hash = hashPos(d.pos[0], d.pos[1], d.pos[2]);
  const color = d.color ?? (HASHED.has(d.kind) ? COLORS[hash % COLORS.length] : undefined);
  const ctx: Ctx = { color, param: d.param ?? '', low, hash };
  const key = `${d.kind}|${color ?? ''}|${ctx.param}|${low ? 1 : 0}|${d.kind === 'poster' ? hash % 4 : 0}`;
  const anim = ANIM[d.kind];
  if (anim && !(low && d.kind === 'flower')) {
    const inner = fromProto(key, () => anim.build(ctx));
    const root = new THREE.Group();
    root.add(inner);
    place(root, d);
    const update = anim.anim(inner, (hash % 628) / 100);
    update(0, 0);
    return { object: root, animated: true, update, dispose: () => releaseOutlines(root) };
  }
  const build = STATIC[d.kind] ?? anim?.build;
  if (!build) return null;
  const object = fromProto(key, () => build(ctx));
  place(object, d);
  return { object, animated: false, dispose: () => releaseOutlines(object) };
}
