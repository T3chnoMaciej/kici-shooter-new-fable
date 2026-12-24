/**
 * Kici-Shooter 67 - tiny storybook props for pickups + networked entities.
 *
 * Every prop is ONE merged geometry with vertex colours, and the ink outline is baked in as an
 * inverted hull (inflated copy with flipped winding), so a prop - outline included - costs a single
 * draw call and can be instanced. Geometries are cached per (name, hull) and shared between maps.
 */
import * as THREE from 'three';
import { INK, PALETTE } from './toon';
import { RAINBOW, linB, linG, linR } from './fx-atlas';

interface Part {
  geo: THREE.BufferGeometry;
  color: number;
  m: THREE.Matrix4;
  hull: boolean;
  own: boolean;
}

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _c = new THREE.Vector3();
const _h = new THREE.Vector3();
const _nm = new THREE.Matrix3();

export class ModelBuilder {
  private readonly parts: Part[] = [];

  /** Adds a primitive (position, Euler XYZ rotation, scale). `hull` = gets an ink outline. */
  add(geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, hull = true): this {
    const m = new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'XYZ')), _s.set(sx, sy, sz));
    this.parts.push({ geo, color, m, hull, own: true });
    return this;
  }

  /** Flat detail without its own outline (eyes, labels, highlights). */
  detail(geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): this {
    return this.add(geo, color, x, y, z, rx, ry, rz, sx, sy, sz, false);
  }

  /** Adds a foreign geometry (not disposed by build) with an explicit matrix. */
  addRaw(geo: THREE.BufferGeometry, color: number, m: THREE.Matrix4): this {
    this.parts.push({ geo, color, m: m.clone(), hull: true, own: false });
    return this;
  }

  get size(): number {
    return this.parts.length;
  }

  /** Merges all parts. `hull` = outline thickness in metres (0 = no outline). */
  build(hull: number): THREE.BufferGeometry {
    let nv = 0;
    let ni = 0;
    for (const p of this.parts) {
      const pc = p.geo.attributes.position.count;
      const ic = p.geo.index ? p.geo.index.count : pc;
      const k = hull > 0 && p.hull ? 2 : 1;
      nv += pc * k;
      ni += ic * k;
    }
    const pos = new Float32Array(nv * 3);
    const nor = new Float32Array(nv * 3);
    const col = new Float32Array(nv * 3);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let v = 0;
    let i = 0;
    for (const p of this.parts) {
      const P = p.geo.attributes.position;
      const N = p.geo.attributes.normal;
      const I = p.geo.index;
      const passes = hull > 0 && p.hull ? 2 : 1;
      _nm.getNormalMatrix(p.m);
      for (let pass = 0; pass < passes; pass++) {
        const asHull = pass === 1;
        let fx = 1;
        let fy = 1;
        let fz = 1;
        if (asHull) {
          if (!p.geo.boundingBox) p.geo.computeBoundingBox();
          const bb = p.geo.boundingBox!;
          bb.getCenter(_c);
          bb.getSize(_h).multiplyScalar(0.5);
          const e = p.m.elements;
          const sx = Math.hypot(e[0], e[1], e[2]) || 1;
          const sy = Math.hypot(e[4], e[5], e[6]) || 1;
          const sz = Math.hypot(e[8], e[9], e[10]) || 1;
          fx = 1 + hull / (sx * Math.max(_h.x, 1e-4));
          fy = 1 + hull / (sy * Math.max(_h.y, 1e-4));
          fz = 1 + hull / (sz * Math.max(_h.z, 1e-4));
        }
        const hex = asHull ? INK : p.color;
        const r = linR(hex);
        const g = linG(hex);
        const b = linB(hex);
        const base = v;
        for (let j = 0; j < P.count; j++) {
          _v.fromBufferAttribute(P, j);
          if (asHull) _v.set(_c.x + (_v.x - _c.x) * fx, _c.y + (_v.y - _c.y) * fy, _c.z + (_v.z - _c.z) * fz);
          _v.applyMatrix4(p.m);
          if (N) _n.fromBufferAttribute(N, j).applyMatrix3(_nm).normalize();
          else _n.set(0, 1, 0);
          if (asHull) _n.negate();
          pos[v * 3] = _v.x;
          pos[v * 3 + 1] = _v.y;
          pos[v * 3 + 2] = _v.z;
          nor[v * 3] = _n.x;
          nor[v * 3 + 1] = _n.y;
          nor[v * 3 + 2] = _n.z;
          col[v * 3] = r;
          col[v * 3 + 1] = g;
          col[v * 3 + 2] = b;
          v++;
        }
        const ic = I ? I.count : P.count;
        for (let j = 0; j < ic; j += 3) {
          const a = base + (I ? I.getX(j) : j);
          const bb2 = base + (I ? I.getX(j + 1) : j + 1);
          const c = base + (I ? I.getX(j + 2) : j + 2);
          idx[i++] = a;
          idx[i++] = asHull ? c : bb2;
          idx[i++] = asHull ? bb2 : c;
        }
      }
    }
    for (const p of this.parts) if (p.own) p.geo.dispose();
    this.parts.length = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    return geo;
  }
}

// ---------------------------------------------------------------------------
// primitives
// ---------------------------------------------------------------------------
const sph = (r: number, w = 10, h = 8): THREE.BufferGeometry => new THREE.SphereGeometry(r, w, h);
const cyl = (rt: number, rb: number, h: number, seg = 12): THREE.BufferGeometry => new THREE.CylinderGeometry(rt, rb, h, seg);
const box = (x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(x, y, z);
const cone = (r: number, h: number, seg = 8): THREE.BufferGeometry => new THREE.ConeGeometry(r, h, seg);
const torus = (R: number, r: number, seg = 16): THREE.BufferGeometry => new THREE.TorusGeometry(R, r, 6, seg);
const HP = Math.PI / 2;

function bowl(b: ModelBuilder): void {
  b.add(cyl(0.3, 0.19, 0.2, 16), 0x4c8fe6);
  b.add(torus(0.3, 0.035), 0x8fbcf5, 0, 0.1, 0, HP, 0, 0);
  b.detail(cyl(0.275, 0.275, 0.03, 16), 0xfffdf6, 0, 0.098, 0);
  b.detail(sph(0.06, 8, 6), 0xffffff, -0.09, 0.112, -0.06, 0, 0, 0, 1.2, 0.2, 0.8);
  // paw print painted on the front
  b.detail(sph(0.045, 8, 6), 0xfffaf0, 0, -0.02, 0.25, -0.5, 0, 0, 1, 0.9, 0.3);
  b.detail(sph(0.022, 6, 5), 0xfffaf0, -0.05, 0.035, 0.268, -0.5, 0, 0, 1, 1, 0.3);
  b.detail(sph(0.022, 6, 5), 0xfffaf0, 0, 0.05, 0.273, -0.5, 0, 0, 1, 1, 0.3);
  b.detail(sph(0.022, 6, 5), 0xfffaf0, 0.05, 0.035, 0.268, -0.5, 0, 0, 1, 1, 0.3);
}

function tuna(b: ModelBuilder): void {
  b.add(cyl(0.24, 0.24, 0.22, 18), 0xc9d3dc);
  b.detail(cyl(0.247, 0.247, 0.13, 18), 0x6fb7e8);
  b.detail(cyl(0.2, 0.2, 0.02, 18), 0xeef3f7, 0, 0.105, 0);
  b.add(torus(0.05, 0.013, 10), 0x8e9aa6, 0.06, 0.122, 0.02, HP, 0, 0);
  // fish on the label
  b.detail(sph(0.07, 8, 6), 0xff8a3c, 0.02, 0, 0.243, 0, 0, 0, 1.3, 0.62, 0.22);
  b.detail(cone(0.05, 0.08, 4), 0xff8a3c, -0.1, 0, 0.243, 0, 0, -HP, 1, 1, 0.22);
  b.detail(sph(0.012, 6, 5), INK, 0.07, 0.012, 0.262);
}

function cream(b: ModelBuilder): void {
  b.add(cyl(0.2, 0.14, 0.22, 14), 0xff7eb6, 0, -0.14, 0);
  b.detail(cyl(0.187, 0.168, 0.07, 14), 0xfff1c9, 0, -0.13, 0);
  b.add(sph(0.2, 12, 8), 0xfffdf6, 0, 0.0, 0, 0, 0, 0, 1, 0.55, 1);
  b.add(sph(0.15, 12, 8), 0xfffdf6, 0.01, 0.1, 0, 0, 0, 0, 1, 0.6, 1);
  b.add(sph(0.1, 10, 8), 0xfffdf6, -0.01, 0.185, 0, 0, 0, 0, 1, 0.65, 1);
  b.add(sph(0.06, 10, 8), PALETTE.red, 0.01, 0.275, 0);
  b.detail(sph(0.016, 6, 5), 0xffffff, -0.012, 0.3, 0.035);
  b.detail(cyl(0.008, 0.008, 0.08, 5), 0x59c46b, 0.03, 0.35, 0, 0, 0, -0.45);
}

function kibble(b: ModelBuilder): void {
  b.add(box(0.34, 0.42, 0.2), 0xc58a4a);
  b.add(box(0.37, 0.08, 0.23), 0xa9733b, 0, 0.23, 0);
  b.detail(box(0.25, 0.24, 0.012), 0xfff1c9, 0, -0.03, 0.1);
  b.detail(box(0.25, 0.24, 0.012), 0xfff1c9, 0, -0.03, -0.1);
  b.detail(cyl(0.07, 0.07, 0.012, 12), 0xe8413c, 0, -0.03, -0.108, HP, 0, 0);
  b.detail(cyl(0.052, 0.052, 0.012, 10), 0x8a5a2b, 0, -0.07, 0.108, HP, 0, 0);
  b.detail(cyl(0.025, 0.025, 0.012, 8), 0x8a5a2b, -0.055, 0, 0.108, HP, 0, 0);
  b.detail(cyl(0.025, 0.025, 0.012, 8), 0x8a5a2b, 0, 0.028, 0.108, HP, 0, 0);
  b.detail(cyl(0.025, 0.025, 0.012, 8), 0x8a5a2b, 0.055, 0, 0.108, HP, 0, 0);
}

function armor(b: ModelBuilder): void {
  b.add(box(0.44, 0.44, 0.11), PALETTE.cardboard);
  b.add(box(0.1, 0.15, 0.11), PALETTE.cardboard, -0.15, 0.28, 0);
  b.add(box(0.1, 0.15, 0.11), PALETTE.cardboard, 0.15, 0.28, 0);
  b.detail(box(0.445, 0.06, 0.115), 0xefe0bd, 0, -0.09, 0);
  b.detail(box(0.445, 0.03, 0.113), 0xa9824f, 0, -0.2, 0);
  // crayon heart emblem
  b.detail(sph(0.05, 8, 6), PALETTE.red, -0.035, 0.1, 0.056, 0, 0, 0, 1, 1, 0.25);
  b.detail(sph(0.05, 8, 6), PALETTE.red, 0.035, 0.1, 0.056, 0, 0, 0, 1, 1, 0.25);
  b.detail(cone(0.07, 0.09, 4), PALETTE.red, 0, 0.04, 0.056, Math.PI, Math.PI / 4, 0, 1, 1, 0.25);
}

function sprig(b: ModelBuilder, pot: number, leafA: number, leafB: number): void {
  b.add(cyl(0.15, 0.1, 0.16, 12), pot, 0, -0.19, 0);
  b.add(cyl(0.17, 0.17, 0.05, 12), pot, 0, -0.1, 0);
  b.detail(cyl(0.145, 0.145, 0.012, 12), 0x6b4420, 0, -0.072, 0);
  b.detail(cyl(0.016, 0.016, 0.32, 6), leafA, 0, 0.08, 0);
  const leaf = (x: number, y: number, z: number, ry: number, rz: number, c: number, s: number): void => {
    b.add(sph(0.1, 8, 6), c, x, y, z, 0, ry, rz, s, 0.26 * s, 0.6 * s);
  };
  leaf(-0.1, 0.02, 0, 0, -0.5, leafA, 1);
  leaf(0.1, 0.07, 0, 0, 0.5, leafB, 1);
  leaf(0, 0.13, 0.1, HP, 0.5, leafA, 0.9);
  leaf(0, 0.17, -0.1, -HP, 0.5, leafB, 0.9);
  leaf(-0.08, 0.23, 0, 0, -0.8, leafB, 0.8);
  leaf(0.07, 0.27, 0, 0, 0.9, leafA, 0.75);
  b.add(sph(0.06, 8, 6), leafB, 0, 0.3, 0, 0, 0, 0, 0.6, 1.2, 0.6);
}

function chonk(b: ModelBuilder): void {
  const t = -0.7;
  b.add(sph(0.2, 12, 9), 0xffb43c, 0.064, 0.077, 0, 0, 0, t, 1, 1.2, 1);
  b.detail(sph(0.06, 8, 6), 0xffe59a, 0.0, 0.17, 0.15, 0, 0, 0, 1, 1.3, 0.4);
  b.add(cyl(0.045, 0.045, 0.24, 8), 0xfffaf0, -0.11, -0.13, 0, 0, 0, t);
  b.add(sph(0.06, 8, 6), 0xfffaf0, -0.155, -0.245, 0);
  b.add(sph(0.06, 8, 6), 0xfffaf0, -0.215, -0.19, 0);
}

function cannon(b: ModelBuilder): void {
  b.add(box(0.17, 0.19, 0.3), 0xfffaf0, 0, 0, 0.14);
  b.add(cyl(0.07, 0.07, 0.5, 12), 0xfffaf0, 0, 0.02, -0.2, HP, 0, 0);
  for (let i = 0; i < 6; i++) b.add(cyl(0.09, 0.09, 0.055, 12), RAINBOW[i], 0, 0.02, -0.03 - i * 0.066, HP, 0, 0);
  b.add(cyl(0.085, 0.13, 0.09, 12), PALETTE.yellow, 0, 0.02, -0.47, HP, 0, 0);
  b.add(box(0.08, 0.17, 0.09), PALETTE.purple, 0, -0.16, 0.18, 0.25, 0, 0);
  b.add(sph(0.055, 8, 6), PALETTE.yellow, 0, 0.13, 0.12);
  b.detail(sph(0.03, 6, 5), PALETTE.pink, 0.088, 0.02, 0.14);
  b.detail(sph(0.03, 6, 5), PALETTE.pink, -0.088, 0.02, 0.14);
}

/** Fish with its nose towards -Z. */
function fish(b: ModelBuilder, body: number, fin: number, fat: boolean): void {
  const hw = fat ? 0.098 : 0.064;
  const hh = fat ? 0.108 : 0.088;
  b.add(sph(0.1, 12, 8), body, 0, 0, 0, 0, 0, 0, hw * 10, hh * 10, 2.3);
  b.detail(sph(0.1, 10, 6), 0xf3f8fb, 0, -hh * 0.38, -0.01, 0, 0, 0, hw * 8.6, hh * 6.6, 2.0);
  b.add(cone(0.09, 0.14, 4), fin, 0, 0, 0.27, -HP, 0, 0, 0.3, 1, 1.35);
  b.add(cone(0.05, 0.09, 4), fin, 0, hh + 0.02, 0.02, 0, 0, 0, 0.3, 1, 1.7);
  if (fat) {
    b.add(cone(0.04, 0.1, 4), fin, hw + 0.02, -0.03, -0.02, 0, 0, -2.1, 0.3, 1, 1.4);
    b.add(cone(0.04, 0.1, 4), fin, -hw - 0.02, -0.03, -0.02, 0, 0, 2.1, 0.3, 1, 1.4);
  }
  const ex = hw * 0.7;
  for (const s of [-1, 1]) {
    b.detail(sph(0.032, 8, 6), 0xffffff, s * ex, 0.03, -0.15);
    b.detail(sph(0.016, 6, 5), INK, s * (ex + 0.022), 0.03, -0.158);
  }
}

function clawStar(b: ModelBuilder): void {
  b.add(cyl(0.055, 0.055, 0.035, 10), PALETTE.pink);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    b.add(cone(0.05, 0.19, 5), 0xe3e8ee, Math.cos(a) * 0.11, 0, Math.sin(a) * 0.11, 0, -a + 0.55, -HP, 0.5, 1, 1);
  }
}

/** Cute poop mine, origin on the ground, face towards -Z. */
function poop(b: ModelBuilder): void {
  b.add(sph(0.19, 12, 8), 0x8a5a2b, 0, 0.09, 0, 0, 0, 0, 1, 0.55, 1);
  b.add(sph(0.14, 12, 8), 0x8a5a2b, 0.01, 0.21, 0, 0, 0, 0, 1, 0.6, 1);
  b.add(sph(0.09, 10, 8), 0x8a5a2b, -0.005, 0.31, 0, 0, 0, 0, 1, 0.65, 1);
  b.add(cone(0.045, 0.1, 8), 0x8a5a2b, 0.01, 0.39, 0, 0, 0, 0.3);
  b.add(sph(0.028, 8, 6), 0xc0282a, 0.0, 0.445, 0);
  b.detail(sph(0.05, 8, 6), 0xa9733b, -0.07, 0.13, -0.12, 0, 0, 0, 1, 0.5, 0.5);
  for (const s of [-1, 1]) {
    b.detail(sph(0.045, 8, 6), 0xffffff, s * 0.06, 0.215, -0.108);
    b.detail(sph(0.022, 6, 5), INK, s * 0.058, 0.212, -0.146);
  }
  b.detail(sph(0.03, 8, 6), INK, 0, 0.12, -0.176, 0, 0, 0, 1.2, 0.45, 0.4);
}

/** Two loops and a knot. */
function bow(b: ModelBuilder, x: number, y: number, z: number, s: number, color: number = PALETTE.red): void {
  for (const k of [-1, 1]) b.add(torus(0.06, 0.024, 10), color, x + k * 0.075 * s, y + 0.02 * s, z, 0, 0, k * 0.35, 1.25 * s, 0.8 * s, s);
  b.add(sph(0.034, 8, 6), color, x, y, z, 0, 0, 0, s, s, s);
}

/** Christmas wrapping on top of the usual pickup: same shape and main colour, so nobody has to relearn it. */
function wrap(b: ModelBuilder, id: ModelId): void {
  if (id === 'armor') {
    b.detail(box(0.055, 0.446, 0.12), PALETTE.red, -0.15, 0, 0);
    b.detail(box(0.055, 0.446, 0.12), PALETTE.red, 0.15, 0, 0);
    b.detail(box(0.446, 0.055, 0.122), PALETTE.red, 0, -0.09, 0);
    bow(b, 0, 0.255, 0, 1.25);
  } else if (id === 'kibble') {
    // white icing piped along the edges
    for (const z of [-0.104, 0.104]) {
      for (let i = 0; i < 5; i++) b.detail(sph(0.026, 6, 5), 0xfffdf6, -0.14 + i * 0.07, 0.165, z, 0, 0, 0, 1.3, 1, 0.5);
      for (let i = 0; i < 5; i++) b.detail(sph(0.02, 6, 5), 0xfffdf6, -0.14 + i * 0.07, -0.185, z, 0, 0, 0, 1.3, 1, 0.5);
    }
    bow(b, 0, 0.3, 0, 1);
  } else if (id === 'tuna') {
    bow(b, -0.04, 0.14, 0, 0.95);
  } else if (id === 'chonk') {
    bow(b, -0.09, -0.11, 0.05, 0.9, PALETTE.green);
  } else if (id === 'catnip' || id === 'catnip67') {
    // the sprig dressed up as a tiny tree
    const at = [-0.17, -0.05, 0.02, 0.18, 0.02, 0.03, 0, 0.09, 0.17, -0.13, 0.17, 0.02, 0.12, 0.21, 0.02];
    const c = [PALETTE.red, PALETTE.yellow, PALETTE.blue, PALETTE.yellow, PALETTE.red];
    for (let i = 0; i < 5; i++) b.detail(sph(0.032, 8, 6), c[i], at[i * 3], at[i * 3 + 1], at[i * 3 + 2]);
    b.add(cone(0.05, 0.09, 5), PALETTE.yellow, 0, 0.4, 0);
    b.add(cone(0.05, 0.09, 5), PALETTE.yellow, 0, 0.37, 0, Math.PI);
  }
}

export type ModelId = 'milk' | 'tuna' | 'cream' | 'kibble' | 'armor' | 'catnip' | 'catnip67' | 'chonk' | 'tecza' | 'sledz' | 'fishshot' | 'drapak' | 'mine';

const cache = new Map<string, THREE.BufferGeometry>();

/** Shared (never disposed) merged geometry of a prop. `hull` = ink outline thickness, 0 = none. */
export function getModel(id: ModelId, hull: number, festive = false): THREE.BufferGeometry {
  const key = `${id}|${hull}${festive ? '|xmas' : ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const b = new ModelBuilder();
  switch (id) {
    case 'milk':
      bowl(b);
      break;
    case 'tuna':
      tuna(b);
      break;
    case 'cream':
      cream(b);
      break;
    case 'kibble':
      kibble(b);
      break;
    case 'armor':
      armor(b);
      break;
    case 'catnip':
      sprig(b, 0xd9825b, 0x59c46b, 0x8be08f);
      break;
    case 'catnip67':
      sprig(b, 0x8b62d9, 0xff4fd8, 0xff9be8);
      break;
    case 'chonk':
      chonk(b);
      break;
    case 'tecza':
      cannon(b);
      break;
    case 'sledz':
      fish(b, 0x8fb6d2, 0x5b8fb5, false);
      break;
    case 'fishshot':
      fish(b, 0x8fc1e0, 0xff8a3c, true);
      break;
    case 'drapak':
      clawStar(b);
      break;
    default:
      poop(b);
      break;
  }
  if (festive) wrap(b, id);
  const geo = b.build(hull);
  cache.set(key, geo);
  return geo;
}

/**
 * Bakes an arbitrary Object3D (e.g. a weapon mesh) into one vertex-coloured geometry, centred and
 * scaled so its longest side is `fit` metres. Returns null when the object has fewer than `minMeshes`
 * meshes (a scaffold stub) or nothing usable.
 */
export function bakeObject(obj: THREE.Object3D, fit: number, hull: number, minMeshes: number): THREE.BufferGeometry | null {
  obj.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.name === 'outline' || !m.visible) return;
    if (!m.geometry || !m.geometry.attributes.position || !m.geometry.attributes.normal) return;
    meshes.push(m);
  });
  if (meshes.length < minMeshes) return null;
  const bounds = new THREE.Box3();
  const tmp = new THREE.Box3();
  for (const m of meshes) {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    bounds.union(tmp.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld));
  }
  const size = bounds.getSize(new THREE.Vector3());
  const longest = Math.max(size.x, size.y, size.z);
  if (!(longest > 1e-4)) return null;
  const centre = bounds.getCenter(new THREE.Vector3());
  const k = fit / longest;
  const norm = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-centre.x, -centre.y, -centre.z));
  const b = new ModelBuilder();
  const mm = new THREE.Matrix4();
  for (const m of meshes) {
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material & { color?: THREE.Color };
    const hex = mat && mat.color ? mat.color.getHex() : 0xffffff;
    b.addRaw(m.geometry, hex, mm.multiplyMatrices(norm, m.matrixWorld));
  }
  return b.build(hull);
}
