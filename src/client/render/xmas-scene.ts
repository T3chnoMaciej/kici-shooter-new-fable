/**
 * Kici-Shooter 67 - "Kocia Wigilia" stage dressing (only built while xmasActive(), see shared/xmas.ts).
 *
 *  - static props (trees, presents, garland wires, the carp in his bathtub) use the shared decor
 *    material, so the map scene bakes them into its existing decor bucket: no extra draw calls
 *  - fairy lights: ONE instanced billboard mesh, twinkling in the shader
 *  - snow: ONE point cloud wrapped around the camera in the vertex shader
 *
 * Decor has no collision, so everything sits on walls, hangs overhead or stands out of reach.
 */
import * as THREE from 'three';
import type { Decor, MapDef } from '../../shared/types';
import type { Quality } from '../contracts';
import { INK, PALETTE, releaseOutlines } from './toon';
import { makeRng } from './decor-draw';
import { Kit, decalMat, instantiate, type P2, type V3 } from './decor-kit';

const P = PALETTE;
const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const SNOW = 0xe4eeff; // bluish: the maps' suns are warm
const PINE = 0x3f9a63;
const PINE_LIGHT = 0x57b577;
const WIRE = 0x3f5a4c;
const BAUBLES: number[] = [P.red, P.yellow, P.blue, P.pink, P.orange, P.purple];
const LIGHTS: number[] = [0xff5148, 0xffc928, 0x3fd06a, 0x4f9dff, 0xff74c4];

// ---------------------------------------------------------------------------
// what changes in the map's own decor list
// ---------------------------------------------------------------------------

/** Per map: "kind:param" -> new param; null = the prop makes room for something festive. */
const SWAP: Record<string, Record<string, string | null>> = {
  pokoj: { 'poster:keep_calm': 'karp', 'poster:deal_with_it': 'puste_miejsce', 'poster:gg_ez': 'wujek', 'sign:NIE SPRZĄTAĆ!': 'LAMPKI WIESZAŁ TATA. DZIAŁA POŁOWA', 'plant@-28,-3.5': null },
  kuchnia: { 'poster:wow_such_miau': 'karp', 'poster:oiia': 'puste_miejsce', 'poster:nie': 'wujek', 'sign:MYSZY: WSTĘP WOLNY': 'CHOINKA WISI, BO KOT' },
  plac: { 'poster:sigma': 'karp', 'poster:gg_ez': 'puste_miejsce', 'poster:this_is_fine': 'wujek', 'sign:KOTOM WSTĘP WZBRONIONY': 'LAMPKI WIESZAŁ TATA. DZIAŁA POŁOWA' },
  karton: { 'poster:gg_ez': 'karp', 'poster:keep_calm': 'puste_miejsce', 'poster:kotki_stonks': 'wujek', 'sign:ZAUŁEK 67': 'BOMBKI SĄ NA DNIE PUDŁA', 'duck@18,-18': null },
  kosmos: { 'poster:wow_such_miau': 'karp', 'poster:if_i_fits': 'puste_miejsce', 'poster:67': 'wujek', 'sign:TU BYŁ KOT': 'PIERWSZA GWIAZDKA: 67 M W GÓRĘ' },
};

export function xmasDecor(map: MapDef): Decor[] {
  const swap = SWAP[map.id];
  if (!swap) return map.decor;
  const out: Decor[] = [];
  for (const d of map.decor) {
    const byParam = swap[`${d.kind}:${d.param ?? ''}`];
    const byPlace = swap[`${d.kind}@${d.pos[0]},${d.pos[2]}`];
    if (byParam === null || byPlace === null) continue;
    out.push(byParam ? { ...d, param: byParam } : d);
  }
  return out;
}

// ---------------------------------------------------------------------------
// props
// ---------------------------------------------------------------------------

const STAR: P2[] = [];
for (let i = 0; i < 10; i++) {
  const r = i % 2 ? 0.45 : 1;
  STAR.push([Math.sin((i / 10) * TAU) * r, Math.cos((i / 10) * TAU) * r]);
}

/** Pine tier: a cone (radius 1, height 1, base at y 0) with a droopy zigzag hem. */
function tierGeometry(): THREE.BufferGeometry {
  const seg = 14;
  const g = new THREE.ConeGeometry(1, 1, seg, 1);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    if (pos.getY(i) < 0 && Math.hypot(x, z) > 0.5) {
      const tip = Math.round(((Math.atan2(z, x) + TAU) / TAU) * seg) % 2 === 0;
      const k = tip ? 1.05 : 0.88;
      pos.setXYZ(i, x * k, tip ? -0.58 : -0.46, z * k);
    }
  }
  g.translate(0, 0.5, 0);
  return g;
}

/** 32-triangle ball for baubles and pats of snow. */
const pea = (k: Kit, c: number, x: number, y: number, z: number, r: number, ry = r): Kit => k.geo(new THREE.OctahedronGeometry(1, 1), c, [x, y, z], null, [r, ry, r], false);

class Stage {
  readonly solid: Kit;
  readonly flats = new Kit(true);
  flatCount = 0;
  /** x, y, z, colour, faulty (0 | 1) */
  readonly bulbs: number[] = [];
  readonly rnd = makeRng(2412);
  private n = 0;

  constructor(readonly low: boolean) {
    this.solid = new Kit(low);
  }

  bulb(x: number, y: number, z: number, faulty = false): void {
    this.bulbs.push(x, y, z, LIGHTS[this.n++ % LIGHTS.length], faulty ? 1 : 0);
  }

  /** Sagging string of lights. `faulty` = dad did not check this one before hanging it. */
  garland(a: V3, b: V3, sag: number, faulty = false): void {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const at = (u: number): V3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * u];
    const pts: V3[] = [];
    for (let i = 0; i <= 6; i++) pts.push(at(i / 6));
    this.solid.tube(WIRE, pts, 0.03, Math.max(5, Math.round(len * 0.6)), 3, false);
    const n = Math.max(2, Math.round(len / 0.95));
    for (let i = 0; i < n; i++) {
      const p = at((i + 0.5) / n);
      this.bulb(p[0], p[1] - 0.14, p[2], faulty);
    }
  }

  /** Swags along the four walls of a rectangle. */
  walls(x0: number, z0: number, x1: number, z1: number, y: number, step: number, sag: number): void {
    const c: V3[] = [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [x0, y, z0]];
    let k = 0;
    for (let e = 0; e < 4; e++) {
      const a = c[e], b = c[e + 1];
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / step));
      for (let i = 0; i < n; i++) {
        const p = (u: number): V3 => [a[0] + (b[0] - a[0]) * u, y, a[2] + (b[2] - a[2]) * u];
        const from = p(i / n);
        this.garland(from, p((i + 1) / n), sag, k % 5 === 3);
        this.solid.ball(BAUBLES[k++ % BAUBLES.length], from[0], y - 0.32, from[2], 0.26, 0.26, 0.26, null, 7, false);
        this.solid.box(P.yellow, from[0], y - 0.04, from[2], 0.14, 0.12, 0.14, null, false);
      }
    }
  }

  star(p: V3, r: number, yaw = 0): void {
    this.solid.extrude(P.yellow, STAR, 0.28, p, [0, yaw, 0], r, 0.08);
  }

  /** Christmas tree. `hang` = from the ceiling, tip down: the old Polish way, and the cat cannot reach it. */
  tree(x: number, y: number, z: number, h: number, hang = false): void {
    const k = this.solid;
    const s = hang ? -1 : 1;
    const TIERS = [[0.1, 0.34, 0.36], [0.3, 0.275, 0.32], [0.49, 0.205, 0.28], [0.67, 0.135, 0.26]];
    k.at([x, y, z], hang ? [Math.PI, 0, 0] : null, h, () => {
      k.cyl(P.brown, 0, 0.07, 0, 0.035, 0.045, 0.14, null, 8);
      if (!hang) k.lathe(P.red, [[0.06, 0], [0.095, 0.075], [0.1, 0.085]], null, 10);
      TIERS.forEach(([b, r, hh], t) => {
        k.geo(tierGeometry(), t % 2 ? PINE_LIGHT : PINE, [0, b, 0], [0, t * 0.7, 0], [r, hh, r]);
        const n = 7 - t;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + t * 0.9;
          const cx = Math.sin(a), cz = Math.cos(a);
          pea(k, BAUBLES[(i * 2 + t) % BAUBLES.length], cx * r * 0.97, b - 0.022 * s, cz * r * 0.97, 0.027);
          if (hang) continue;
          // a pat of snow on the branches
          const a2 = a + Math.PI / n;
          pea(k, SNOW, Math.sin(a2) * r * 0.69, b + hh * 0.3, Math.cos(a2) * r * 0.69, 0.052 - t * 0.006, 0.02);
        }
      });
      k.extrude(P.yellow, STAR, 0.3, [0, 0.98, 0], null, 0.075, 0.1);
      if (hang) k.cyl(WIRE, 0, -0.5, 0, 0.006, 0.006, 1, null, 4, false);
    });
    // lights spiral up the branches
    const n = Math.round(h * (this.low ? 5 : 7));
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const yy = 0.12 + u * 0.76;
      let r = 0;
      for (const [b, tr, hh] of TIERS) if (yy >= b && yy < b + hh) r = Math.max(r, tr * (1 - (yy - b) / hh));
      const a = u * TAU * 5.3;
      const rr = (r + 0.012) * h;
      this.bulb(x + Math.sin(a) * rr, y + yy * h * s, z + Math.cos(a) * rr);
    }
  }

  present(x: number, y: number, z: number, w: number, h: number, i: number, yaw = 0): void {
    const k = this.solid;
    const paper = [P.red, P.teal, P.purple, P.yellow, P.blue, 0x59c46b][i % 6];
    const ribbon = [P.yellow, P.red, 0xfff3dc, P.red, 0xfff3dc, P.pink][i % 6];
    k.at([x, y, z], [0, yaw, 0], null, () => {
      k.box(paper, 0, h / 2, 0, w, h, w);
      k.box(ribbon, 0, h / 2, 0, w * 0.18, h + 0.03, w + 0.03, null, false);
      k.box(ribbon, 0, h / 2, 0, w + 0.03, h + 0.03, w * 0.18, null, false);
      for (const s of [-1, 1]) k.geo(new THREE.OctahedronGeometry(1, 1), ribbon, [s * w * 0.18, h + w * 0.11, 0], [0, 0, s * 0.5], [w * 0.19, w * 0.1, w * 0.09], false);
      pea(k, ribbon, 0, h + w * 0.06, 0, w * 0.09);
    });
  }

  pile(x: number, y: number, z: number, s = 1): void {
    this.present(x, y, z, 1.5 * s, 1.2 * s, 0, 0.3);
    this.present(x + 1.5 * s, y, z + 0.3 * s, 1.1 * s, 0.9 * s, 1, -0.4);
    this.present(x + 0.2 * s, y + 1.35 * s, z, 0.9 * s, 0.7 * s, 2, 0.9);
    this.present(x - 1.4 * s, y, z + 0.2 * s, 1.0 * s, 1.3 * s, 3, 0.1);
  }

  /** The carp lives in the bathtub until Christmas Eve. This one got a hat and a pardon. */
  bathtub(x: number, y: number, z: number, yaw: number, s: number): void {
    const k = this.solid;
    const W = 0xfff7ea;
    k.at([x, y, z], [0, yaw, 0], s, () => {
      k.at([0, 0.22, 0], null, [1.5, 1, 0.85], () => {
        k.lathe(W, [[0.5, 0], [0.88, 0.2], [1, 0.95]], null, 16);
        k.torus(W, 0, 0.97, 0, 1, 0.06, [HALF, 0, 0]);
        k.flat(0x8fd3f5, 0, 0.86, 0, 0.98, 0.98, 0, 18);
      });
      for (const a of [-1, 1]) for (const b of [-1, 1]) k.ball(P.yellow, a * 0.75, 0.16, b * 0.4, 0.15, 0.18, 0.15, null, 6, false);
      // head and tail above the water
      const fish = 0xc98f3f, fin = 0xe06a3a;
      k.at([-0.2, 1.3, 0], [0, 0, -0.5], null, () => {
        k.ball(fish, 0, 0.3, 0, 0.42, 0.72, 0.36, null, 12);
        k.ball(0xf0cf8a, 0.16, 0.24, 0, 0.3, 0.6, 0.3, null, 10, false);
        k.torus(0xf3a98a, 0.12, 0.98, 0, 0.13, 0.055, [HALF, 0.2, 0]);
        for (const e of [-1, 1]) {
          k.dot(0xffffff, 0.06, 0.62, e * 0.3, 0.13);
          k.dot(INK, 0.09, 0.64, e * 0.39, 0.07, 0.05);
          k.ball(fin, 0.05, 0.1, e * 0.42, 0.2, 0.09, 0.22, [0, 0, 0.5], 8);
        }
        k.cyl(P.red, -0.3, 0.86, 0, 0.03, 0.26, 0.5, [0, 0, 0.75], 10);
        k.torus(0xffffff, -0.13, 0.69, 0, 0.24, 0.08, [HALF, 0.75, 0], TAU, false);
        k.ball(0xffffff, -0.5, 1.05, 0, 0.1, 0.1, 0.1, null, 8);
      });
      k.extrude(fin, [[0, 0], [0.42, 0.5], [0.14, 0.42], [0, 0.66], [-0.14, 0.42], [-0.42, 0.5]], 0.12, [1.0, 1.05, 0], [0, 0.5, -0.2], 1.15, 0.03);
      for (const [bx, bz, r] of [[0.45, 0.4, 0.2], [0.7, 0.2, 0.15], [-0.9, 0.35, 0.18], [0.3, -0.45, 0.17], [-0.8, -0.35, 0.14]] as V3[]) k.ball(0xffffff, bx, 1.1, bz, r, r, r, null, 6, false);
    });
  }

  /** Snow cat: like a snowman, only it ignores you. */
  snowcat(x: number, y: number, z: number, yaw: number, s: number): void {
    const k = this.solid;
    k.at([x, y, z], [0, yaw, 0], s, () => {
      k.ball(SNOW, 0, 0.7, 0, 0.85, 0.78, 0.8, null, 10);
      k.ball(SNOW, 0, 1.95, 0, 0.72, 0.66, 0.66, null, 10);
      k.torus(P.red, 0, 1.42, 0, 0.5, 0.13, [HALF, 0, 0]);
      k.box(P.red, 0.3, 1.1, 0.68, 0.22, 0.6, 0.1, [-0.15, 0, 0.12]);
      k.cyl(P.orange, 0, 1.9, 0.78, 0.0, 0.08, 0.4, [HALF, 0, 0], 8);
      for (const e of [-1, 1]) {
        k.cyl(SNOW, e * 0.42, 2.58, 0, 0.02, 0.24, 0.5, [0, 0, -e * 0.25], 6);
        k.dot(INK, e * 0.26, 2.08, 0.6, 0.08, 0.05);
        pea(k, INK, 0, e * 0.22 + 0.75, 0.8, 0.07);
        k.tube(P.brown, [[e * 0.7, 1.0, 0], [e * 1.1, 1.3, 0.1], [e * 1.35, 1.65, 0.1]], 0.05, 4, 5, false);
      }
    });
  }
}

const DRESS: Record<string, (s: Stage) => void> = {
  pokoj(s) {
    s.walls(-29.75, -29.75, 29.75, 29.75, 13.3, 8.5, 0.75);
    // across the room, high above everybody
    for (const [x, z] of [[-29.6, -29.6], [29.6, 29.6], [29.6, -29.6], [-29.6, 29.6]]) s.garland([x, 13.4, z], [x * 0.03, 13.6, z * 0.03], 2.2, x > 0 && z < 0);
    s.tree(-28, 6.5, -3.4, 6.4);
    s.present(-27.1, 6.5, -1.2, 0.9, 0.8, 1, 0.4);
    s.present(-28.9, 6.5, -1.4, 0.8, 1.0, 4, -0.2);
    s.pile(28.2, 9.4, -23);
    s.bathtub(28, 9.4, -17, -HALF, 1.25);
  },
  kuchnia(s) {
    s.walls(-29.75, -27.8, 29.75, 29.75, 13.3, 8.5, 0.75);
    for (const [x, z] of [[-29.6, -27.6], [29.6, 29.6], [29.6, -27.6], [-29.6, 29.6]]) s.garland([x, 13.4, z], [x * 0.03, 13.6, z * 0.03], 2.2, x < 0 && z < 0);
    s.tree(15, 14.6, 6, 8.6, true);
    s.pile(-12, 11.5, -29, 0.95);
    s.pile(22, 11.5, -29, 0.95);
    s.bathtub(28.2, 9.1, -9, -HALF, 1.5);
  },
  plac(s) {
    s.walls(-29.9, -27.9, 29.9, 27.9, 3.75, 7.5, 0.55);
    s.tree(-31.4, 4, -29.4, 14);
    s.tree(31.4, 4, 29.4, 14);
    s.tree(31, 4, -29, 9);
    s.snowcat(-8, 4.35, -29, 0, 1.25);
    s.snowcat(10, 4.35, 29, Math.PI, 1.25);
    s.snowcat(31, 4.35, 4, -HALF, 1.25);
    s.pile(-31, 4, 6, 0.9);
    s.bathtub(14, 4.35, -29, 0, 1.3);
    // snow on the wall tops, on the tree crowns and in patches on the lawn
    const k = s.solid;
    for (let i = 0; i < 26; i++) {
      const t = -29 + (i % 13) * 4.8, side = i < 13 ? -29.1 : 29.1;
      k.geo(new THREE.OctahedronGeometry(1, 1), SNOW, [t, 4, side], null, [3.1, 0.45 + 0.17 * (i % 3), 1.05], false);
      if (i % 13 < 12) k.geo(new THREE.OctahedronGeometry(1, 1), SNOW, [side < 0 ? -31.1 : 31.1, 4, t], null, [1.05, 0.45 + 0.17 * ((i + 1) % 3), 3.1], false);
    }
    for (const [x, z, c] of [[8.5, -17, 1.3], [-12, 9.5, 1.2], [26, 9, 1.25], [-6, -19.5, 1.1]]) {
      k.ball(SNOW, x + 0.3 * c, 6.02 * c, z + 0.3 * c, 0.98 * c, 0.48 * c, 0.98 * c, null, 10);
      k.ball(SNOW, x - 1.35 * c, 4.42 * c, z + 0.65 * c, 0.85 * c, 0.3 * c, 0.85 * c, null, 8);
      k.ball(SNOW, x + 1.45 * c, 4.55 * c, z - 0.45 * c, 0.9 * c, 0.3 * c, 0.9 * c, null, 8);
    }
    for (let i = 0; i < 46; i++) {
      const x = (s.rnd() - 0.5) * 57, z = (s.rnd() - 0.5) * 53, r = 1.1 + s.rnd() * 1.9, a = s.rnd() * TAU;
      s.flats.flat(SNOW, x, 0.015, z, r, r * 0.62, a, 14);
      s.flats.flat(SNOW, x + Math.cos(a) * r * 0.8, 0.015, z - Math.sin(a) * r * 0.8, r * 0.55, r * 0.45, a, 12);
      s.flatCount += 2;
    }
  },
  karton(s) {
    s.walls(-31.7, -26.7, 31.7, 26.7, 5.85, 7.5, 0.6);
    for (const [x, z] of [[-31, -26], [31, 26], [31, -26], [-31, 26]]) s.garland([x, 6.9, z], [x * 0.05, 12.5, z * 0.05], 1.6, x < 0 && z > 0);
    // somebody finally opened OZDOBY ŚWIĄTECZNE
    s.tree(5, 6.2, 28.4, 8);
    s.present(1.6, 6.2, 28.2, 1.5, 1.2, 0, 0.2);
    s.present(8.6, 6.2, 28.1, 1.3, 1.4, 1, -0.3);
    s.present(10.4, 6.2, 28.2, 1.0, 0.8, 4, 0.5);
    s.present(-0.2, 6.2, 28.3, 1.0, 0.9, 3, 0.7);
    s.bathtub(-24, 6.5, -28, 0, 1.35);
    s.pile(22, 6, -28);
    // on top of the box called ŚWIĘTA, of course
    s.tree(18, 5.2, -18, 4.6);
  },
  kosmos(s) {
    const k = s.solid;
    // a private planetoid for one tree
    k.ball(0xd9d3ea, -26, 7, -24, 3.4, 2.7, 3.4, null, 18);
    k.ball(SNOW, -26, 8.6, -24, 2.7, 1.25, 2.7, null, 16, false);
    s.tree(-26, 9.6, -24, 9);
    s.present(-24.4, 9.4, -22.7, 0.9, 0.8, 0, 0.4);
    s.present(-27.6, 9.4, -22.6, 0.8, 0.9, 3, -0.4);
    k.ball(0xf0dcae, 27, 13, 17, 2.4, 1.9, 2.4, null, 16);
    k.ball(SNOW, 27, 14.1, 17, 1.9, 0.9, 1.9, null, 14, false);
    s.snowcat(27, 14.7, 17, -2.2, 1.3);
    // the first carp in orbit
    s.bathtub(14, 9.5, -20, 0.5, 1.6);
    s.walls(-10.9, -38.6, 10.9, -30.2, 4.3, 5.5, 0.4);
    s.garland([-32, 3.5, -9], [-32, 3.5, 9], 0.5);
    // rings of lights around the planetoids: cable length by dad
    for (const [cx, cy, cz, r] of [[-26, 7.2, -24, 4.4], [27, 13.1, 17, 3.2]]) {
      const n = Math.round(r * 6);
      const pts: V3[] = [];
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * TAU;
        const p: V3 = [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.25, cz + Math.sin(a) * r];
        pts.push(p);
        if (i < n) s.bulb(p[0], p[1], p[2]);
      }
      k.tube(WIRE, pts, 0.03, n * 2, 3, false);
    }
    for (const [a, b] of [[[-24, 17, -22], [0, 22, 0]], [[0, 22, 0], [27, 19, 17]], [[0, 22, 0], [-6, 19, 34]], [[0, 22, 0], [14, 15, -34]]] as [V3, V3][]) s.garland(a, b, 2.5, b[0] === 14);
    s.star([0, 22.4, 0], 1.6);
  },
};

// ---------------------------------------------------------------------------
// fairy lights
// ---------------------------------------------------------------------------

const BULB_VERT = /* glsl */ `
  attribute vec3 aPos;
  attribute vec4 aCol;
  uniform float uTime;
  varying vec2 vP;
  varying vec3 vCol;
  varying float vOn;
  void main() {
    float ph = fract(aPos.x * 0.37 + aPos.y * 0.71 + aPos.z * 0.53);
    float calm = 0.78 + 0.22 * sin(uTime * (1.4 + ph) + ph * 40.0);
    // a loose contact: dark most of the time, then a hopeful burst
    float t = uTime * 0.23 + aPos.x * 0.01;
    float burst = step(0.8, fract(t)) * step(0.45, fract(sin(floor(uTime * 11.0) * 12.9898) * 43758.5453));
    vOn = mix(calm, burst, aCol.a);
    vCol = aCol.rgb;
    vP = position.xy;
    vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
    mv.xy += position.xy * 0.62;
    gl_Position = projectionMatrix * mv;
  }`;
const BULB_FRAG = /* glsl */ `
  varying vec2 vP;
  varying vec3 vCol;
  varying float vOn;
  void main() {
    float d = length(vP);
    if (d > 1.0) discard;
    float aa = fwidth(d) + 0.01;
    float core = 1.0 - smoothstep(0.24 - aa, 0.24, d);
    float ring = 1.0 - smoothstep(0.31 - aa, 0.31, d);
    float halo = pow(1.0 - d, 2.2) * 0.75 * vOn;
    vec3 glass = mix(vCol * 0.45, mix(vCol, vec3(1.0), 0.35 * (1.0 - d * 3.0)), vOn);
    vec3 ink = vec3(0.165, 0.133, 0.2);
    vec3 c = vCol * halo;
    float a = halo * 0.7;
    c = mix(c, ink, ring * 0.8);
    a = mix(a, 1.0, ring * 0.8);
    c = mix(c, glass, core);
    a = mix(a, 1.0, core);
    gl_FragColor = vec4(c, a);
  }`;

function buildLights(bulbs: number[], time: { value: number }): THREE.Mesh {
  const n = bulbs.length / 5;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const o = i * 5;
    pos.set([bulbs[o], bulbs[o + 1], bulbs[o + 2]], i * 3);
    const c = bulbs[o + 3];
    col.set([((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, bulbs[o + 4]], i * 4);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(pos, 3));
  g.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 4));
  g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ uniforms: { uTime: time }, vertexShader: BULB_VERT, fragmentShader: BULB_FRAG, transparent: true, premultipliedAlpha: true, depthWrite: false, fog: false });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'xmas:lights';
  mesh.renderOrder = 6;
  return mesh;
}

// ---------------------------------------------------------------------------
// snow
// ---------------------------------------------------------------------------

const SNOW_VERT = /* glsl */ `
  attribute vec4 aSeed;
  uniform float uTime;
  uniform float uHeight;
  uniform vec3 uBox;
  varying float vA;
  varying float vRot;
  varying float vPx;
  void main() {
    vec3 p = position * uBox;
    p.y -= uTime * (0.9 + aSeed.x * 0.8);
    p.x += sin(uTime * (0.5 + aSeed.y * 0.5) + aSeed.z * 6.283) * 0.6 + uTime * 0.25;
    p.z += cos(uTime * (0.4 + aSeed.z * 0.5) + aSeed.y * 6.283) * 0.6;
    // keep the box centred on the camera, whatever it does
    vec3 q = mod(p - cameraPosition + uBox * 0.5, uBox) - uBox * 0.5;
    float d = length(q);
    vec3 e = abs(q) / (uBox * 0.5);
    vA = smoothstep(2.2, 6.0, d) * (1.0 - smoothstep(0.75, 1.0, max(e.x, max(e.y, e.z)))) * 0.85;
    vRot = aSeed.w * 6.283 + uTime * (aSeed.x - 0.5);
    gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + q, 1.0);
    // size ignores the zoom on purpose: no snowballs in the sniper scope
    vPx = clamp((0.06 + 0.08 * aSeed.w * aSeed.w) * uHeight * 0.95 / max(d, 0.5), 1.5, uHeight * 0.022);
    gl_PointSize = vPx * 1.25;
  }`;
const SNOW_FRAG = /* glsl */ `
  varying float vA;
  varying float vRot;
  varying float vPx;
  void main() {
    vec2 v = gl_PointCoord * 2.0 - 1.0;
    float d = length(v);
    // big flakes get six chubby arms, small ones are just dots
    float arms = 0.72 + 0.24 * cos(6.0 * (atan(v.y, v.x) + vRot));
    float r = mix(0.8, arms, smoothstep(7.0, 12.0, vPx));
    float aa = 2.2 / max(vPx, 3.0);
    float body = 1.0 - smoothstep(r - aa, r, d);
    float a = body * vA;
    if (a < 0.01) discard;
    float rim = smoothstep(r * 0.55, r, d);
    gl_FragColor = vec4(mix(vec3(1.0), vec3(0.56, 0.69, 0.92), rim), a);
  }`;

const _size = new THREE.Vector2();

function buildSnow(quality: Quality, time: { value: number }): THREE.Points {
  const n = quality === 'low' ? 320 : quality === 'medium' ? 650 : 1000;
  const rnd = makeRng(67);
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n * 4);
  for (let i = 0; i < pos.length; i++) pos[i] = rnd();
  for (let i = 0; i < seed.length; i++) seed[i] = rnd();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const height = { value: 720 };
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uHeight: height, uBox: { value: new THREE.Vector3(38, 20, 38) } },
    vertexShader: SNOW_VERT,
    fragmentShader: SNOW_FRAG,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const pts = new THREE.Points(g, m);
  pts.name = 'xmas:snow';
  pts.renderOrder = 7;
  pts.raycast = () => {};
  pts.onBeforeRender = (r) => {
    height.value = r.getDrawingBufferSize(_size).y;
  };
  return pts;
}

// ---------------------------------------------------------------------------
// buildXmasScene
// ---------------------------------------------------------------------------

export interface XmasScene {
  /** Fairy lights + snow. */
  group: THREE.Group;
  /** Static props for the map scene's bake. */
  statics: THREE.Object3D[];
  update(timeS: number): void;
  dispose(): void;
}

export function buildXmasScene(map: MapDef, quality: Quality): XmasScene {
  const stage = new Stage(quality === 'low');
  DRESS[map.id]?.(stage);
  const statics = [instantiate(stage.solid.mesh({ thick: 0.05, shadow: false }))];
  if (stage.flatCount > 0) statics.push(stage.flats.mesh({ thick: 0, shadow: false, material: decalMat() }));
  const time = { value: 0 };
  const group = new THREE.Group();
  group.name = 'xmas';
  const live = [buildLights(stage.bulbs, time), buildSnow(quality, time)];
  for (const o of live) {
    o.frustumCulled = false;
    o.matrixAutoUpdate = false;
    group.add(o);
  }
  return {
    group,
    statics,
    update(timeS: number): void {
      time.value = timeS;
    },
    dispose(): void {
      for (const o of statics) {
        releaseOutlines(o);
        o.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
      }
      for (const o of live) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
      group.clear();
    },
  };
}
