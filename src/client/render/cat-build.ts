/**
 * Kici-Shooter 67 - cat rig + merged body geometry (body, clothes, class headgear, cosmetic hat).
 * Everything is procedural; one geometry per (class, hat, quality), cached at module level.
 *
 * Model space: origin = feet, +Y up, the cat faces -Z, the cat's right paw is at +X.
 */
import * as THREE from 'three';
import type { CatColors, ClassId, HatId } from '../../shared/types';
import { CLASSES } from '../../shared/defs';
import type { Quality } from '../contracts';
import { INK, PALETTE } from './toon';
import { CatGeoBuilder, alongY, alongZ, luma, shade, trs, type BoneFn, type ColorFn, type Ring } from './cat-geo';

// ---------------------------------------------------------------------------
// Rig
// ---------------------------------------------------------------------------

export const B = {
  hips: 0,
  torsoLo: 1,
  chest: 2,
  torsoHi: 3,
  head: 4,
  earL: 5,
  earR: 6,
  hat: 7,
  rib1: 8,
  rib2: 9,
  armL: 10,
  foreL: 11,
  armR: 12,
  foreR: 13,
  thighL: 14,
  shinL: 15,
  footL: 16,
  thighR: 17,
  shinR: 18,
  footR: 19,
  tail0: 20,
  tail1: 21,
  tail2: 22,
  tail3: 23,
} as const;
export const BONE_COUNT = 24;

export const BONE_PARENT: readonly number[] = [
  -1, // hips
  B.hips, // torsoLo
  B.hips, // chest
  B.chest, // torsoHi
  B.chest, // head
  B.head, // earL
  B.head, // earR
  B.head, // hat
  B.head, // rib1
  B.rib1, // rib2
  B.chest, // armL
  B.armL, // foreL
  B.chest, // armR
  B.armR, // foreR
  B.hips, // thighL
  B.thighL, // shinL
  B.shinL, // footL
  B.hips, // thighR
  B.thighR, // shinR
  B.shinR, // footR
  B.hips, // tail0
  B.tail0,
  B.tail1,
  B.tail2,
];

/** Head ellipsoid (model space). Matches the head hitbox of the sim (centre 1.22, radius 0.34). */
export const HEAD = { cy: 1.2, rx: 0.39, ry: 0.34, rz: 0.34 } as const;
export const HEAD_TOP = HEAD.cy + HEAD.ry;
export const NECK_Y = 0.86;
export const HIP_Y = 0.36;
export const SHOULDER_Y = 0.77;
/** Limb segment lengths. */
export const ARM_L1 = 0.17;
export const ARM_L2 = 0.18;
export const LEG_L1 = 0.16;
export const LEG_L2 = 0.13;
export const ANKLE_H = 0.07;
export const TAIL_SEG = 0.15;

interface Shape {
  shX: number;
  hipX: number;
  tailY: number;
  tailZ: number;
}

const SHAPES: Record<ClassId, Shape> = {
  psotka: { shX: 0.185, hipX: 0.1, tailY: 0.4, tailZ: 0.12 },
  babel: { shX: 0.245, hipX: 0.135, tailY: 0.42, tailZ: 0.22 },
  zmyk: { shX: 0.2, hipX: 0.1, tailY: 0.4, tailZ: 0.13 },
  wasik: { shX: 0.2, hipX: 0.1, tailY: 0.4, tailZ: 0.13 },
  rybka: { shX: 0.2, hipX: 0.1, tailY: 0.38, tailZ: 0.13 },
  cien: { shX: 0.195, hipX: 0.1, tailY: 0.4, tailZ: 0.13 },
  babcia: { shX: 0.195, hipX: 0.1, tailY: 0.36, tailZ: 0.13 },
};

export interface Rig {
  /** Rest position of every bone relative to its parent. */
  local: THREE.Vector3[];
  /** Absolute rest positions. */
  rest: THREE.Vector3[];
  inverses: THREE.Matrix4[];
  shX: number;
  hipX: number;
}

const rigCache = new Map<ClassId, Rig>();

export function getRig(classId: ClassId): Rig {
  const hit = rigCache.get(classId);
  if (hit) return hit;
  const s = SHAPES[classId];
  const rest: THREE.Vector3[] = [];
  const set = (i: number, x: number, y: number, z: number): void => {
    rest[i] = new THREE.Vector3(x, y, z);
  };
  set(B.hips, 0, HIP_Y, 0);
  set(B.torsoLo, 0, HIP_Y, 0);
  set(B.chest, 0, 0.52, 0);
  set(B.torsoHi, 0, 0.52, 0);
  set(B.head, 0, NECK_Y, 0);
  set(B.earL, -0.24, HEAD.cy + 0.25, 0);
  set(B.earR, 0.24, HEAD.cy + 0.25, 0);
  set(B.hat, 0, HEAD_TOP + 0.2, 0);
  set(B.rib1, 0, HEAD.cy + 0.13, 0.33);
  set(B.rib2, 0, HEAD.cy + 0.11, 0.5);
  set(B.armL, -s.shX, SHOULDER_Y, 0);
  set(B.foreL, -s.shX, SHOULDER_Y - ARM_L1, 0);
  set(B.armR, s.shX, SHOULDER_Y, 0);
  set(B.foreR, s.shX, SHOULDER_Y - ARM_L1, 0);
  set(B.thighL, -s.hipX, HIP_Y, 0);
  set(B.shinL, -s.hipX, HIP_Y - LEG_L1, 0);
  set(B.footL, -s.hipX, ANKLE_H, 0);
  set(B.thighR, s.hipX, HIP_Y, 0);
  set(B.shinR, s.hipX, HIP_Y - LEG_L1, 0);
  set(B.footR, s.hipX, ANKLE_H, 0);
  for (let i = 0; i < 4; i++) set(B.tail0 + i, 0, s.tailY, s.tailZ + i * TAIL_SEG);
  const local: THREE.Vector3[] = [];
  const inverses: THREE.Matrix4[] = [];
  for (let i = 0; i < BONE_COUNT; i++) {
    const p = BONE_PARENT[i];
    local[i] = p < 0 ? rest[i].clone() : rest[i].clone().sub(rest[p]);
    inverses[i] = new THREE.Matrix4().makeTranslation(-rest[i].x, -rest[i].y, -rest[i].z);
  }
  const rig: Rig = { local, rest, inverses, shX: s.shX, hipX: s.hipX };
  rigCache.set(classId, rig);
  return rig;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const D2R = Math.PI / 180;

/** Point on the head ellipsoid. az: 0 = front (-Z), positive towards the cat's right (+X). el: elevation. */
export function headPoint(azDeg: number, elDeg: number, scale = 1, out = new THREE.Vector3()): THREE.Vector3 {
  const az = azDeg * D2R;
  const el = elDeg * D2R;
  return out.set(Math.sin(az) * Math.cos(el) * HEAD.rx * scale, HEAD.cy + Math.sin(el) * HEAD.ry * scale, -Math.cos(az) * Math.cos(el) * HEAD.rz * scale);
}
export function headNormal(azDeg: number, elDeg: number, out = new THREE.Vector3()): THREE.Vector3 {
  const az = azDeg * D2R;
  const el = elDeg * D2R;
  return out.set((Math.sin(az) * Math.cos(el)) / HEAD.rx, Math.sin(el) / HEAD.ry, (-Math.cos(az) * Math.cos(el)) / HEAD.rz).normalize();
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface TRing {
  y: number;
  r: number;
  color: number;
  /** z shift of the ring centre. */
  cz?: number;
}

function torsoRings(spec: TRing[], zScale: number): Ring[] {
  return spec.map((s) => ({
    x: 0,
    y: s.y,
    z: s.cz ?? 0,
    rx: s.r,
    rz: s.r * zScale,
    color: s.color,
    bone: B.torsoLo,
    bone2: B.torsoHi,
    w2: smooth(0.4, 0.62, s.y),
  }));
}

const torsoBone: BoneFn = (_x, y, _z, out) => {
  out.a = B.torsoLo;
  out.b = B.torsoHi;
  out.wb = smooth(0.4, 0.62, y);
};

function profileAt(rings: Ring[], y: number): { rx: number; rz: number; cz: number; slope: number } {
  let i = 0;
  while (i < rings.length - 2 && rings[i + 1].y < y) i++;
  const a = rings[i];
  const b = rings[i + 1];
  const t = Math.min(1, Math.max(0, (y - a.y) / Math.max(1e-5, b.y - a.y)));
  return {
    rx: a.rx + (b.rx - a.rx) * t,
    rz: (a.rz ?? a.rx) + ((b.rz ?? b.rx) - (a.rz ?? a.rx)) * t,
    cz: a.z + (b.z - a.z) * t,
    slope: (b.rx - a.rx) / Math.max(1e-5, b.y - a.y),
  };
}

/** A patch lying on the torso surface (bib, apron, pocket ...). Angles: -PI/2 = front, 0 = cat's right. */
function patch(b: CatGeoBuilder, rings: Ring[], y0: number, y1: number, a0: number, a1: number, off: number, color: number, ny = 3, na = 5, taper = 0): void {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= ny; j++) {
    const ty = j / ny;
    const y = y0 + (y1 - y0) * ty;
    const p = profileAt(rings, y);
    const shrink = 1 - taper * ty;
    const mid = (a0 + a1) / 2;
    for (let i = 0; i <= na; i++) {
      const a = mid + (a0 + ((a1 - a0) * i) / na - mid) * shrink;
      pos.push(Math.cos(a) * (p.rx + off), y, p.cz + Math.sin(a) * (p.rz + off));
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < na; i++) {
      const a = j * (na + 1) + i;
      const c = a + na + 1;
      idx.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.getAttribute('normal');
  const mi = Math.floor((ny + 1) * (na + 1) * 0.5);
  if (n.getX(mi) * pos[mi * 3] + n.getZ(mi) * pos[mi * 3 + 2] < 0) {
    for (let i = 0; i < idx.length; i += 3) {
      const t = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = t;
    }
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  b.add(g, null, { color, bone: torsoBone, outline: 0 });
}

/** A small disc lying on the torso surface (dress dots, buttons). */
function dot(b: CatGeoBuilder, rings: Ring[], y: number, a: number, radius: number, color: number, bulge = 0): void {
  const p = profileAt(rings, y);
  const pos = new THREE.Vector3(Math.cos(a) * (p.rx + 0.006), y, p.cz + Math.sin(a) * (p.rz + 0.006));
  const nrm = new THREE.Vector3(Math.cos(a) / p.rx, -p.slope / p.rx, Math.sin(a) / p.rz).normalize();
  if (bulge > 0) {
    b.add(new THREE.SphereGeometry(radius, 6, 4), alongZ(pos, nrm, 1, 1, bulge), { color, bone: torsoBone, outline: 0.5 });
  } else {
    b.add(new THREE.CircleGeometry(radius, 7), alongZ(pos, nrm), { color, bone: torsoBone, outline: 0 });
  }
}

interface ArmSpec {
  /** Sleeve colour and how far it reaches (distance below the shoulder; 0 = no sleeve). */
  sleeve: number;
  sleeveLen: number;
  cuff: number | null;
  fur: number;
  paw: number;
  pad: number;
  /** Radius multiplier. */
  thick: number;
}

function arm(b: CatGeoBuilder, rig: Rig, right: boolean, s: ArmSpec, radial: number): void {
  const x = rig.shX;
  const y0 = SHOULDER_Y;
  const upper = right ? B.armR : B.armL;
  const fore = right ? B.foreR : B.foreL;
  const colorAt = (d: number): number => {
    if (d >= 0.3) return s.paw;
    if (s.cuff !== null && d >= 0.245 && s.sleeveLen >= 0.24) return s.cuff;
    if (d < s.sleeveLen) return s.sleeve;
    return s.fur;
  };
  const defs: [number, number][] = [
    [-0.045, 0.03],
    [-0.02, 0.064],
    [0.02, 0.078],
    [0.1, 0.074],
    [ARM_L1, 0.07],
    [0.245, 0.068],
    [0.3, 0.07],
    [0.315, 0.088],
    [0.355, 0.096],
    [0.4, 0.078],
    [0.425, 0.036],
  ];
  const rings: Ring[] = defs.map(([d, r]) => ({
    x,
    y: y0 - d,
    z: 0,
    rx: r * (d < 0.3 ? s.thick : 1),
    color: colorAt(d),
    bone: upper,
    bone2: fore,
    w2: smooth(ARM_L1 - 0.045, ARM_L1 + 0.045, d),
  }));
  b.tube(rings, radial, 'y', true, true, { mirrorX: !right });
  // pink paw pad on the palm side (-Z in the rest pose: palms face up when the forearms are raised)
  b.add(new THREE.SphereGeometry(0.045, 6, 4), trs(x, y0 - 0.36, -0.078, 0, 0, 0, 1, 1.05, 0.4), { color: s.pad, bone: fore, outline: 0, mirrorX: !right });
}

interface LegSpec {
  /** Colours: thigh, shin (lower leg), foot. */
  thigh: number;
  shin: number;
  foot: number;
  /** Sole colour (null = none). */
  sole: number | null;
  /** Toe cap / pompom colour (null = none). */
  toe: number | null;
  bootTop: number | null;
}

function leg(b: CatGeoBuilder, rig: Rig, right: boolean, s: LegSpec, radial: number): void {
  const x = rig.hipX;
  const th = right ? B.thighR : B.thighL;
  const sh = right ? B.shinR : B.shinL;
  const ft = right ? B.footR : B.footL;
  const defs: [number, number, number][] = [
    [0.42, 0.04, s.thigh],
    [0.37, 0.084, s.thigh],
    [0.28, 0.082, s.thigh],
    [0.2, 0.076, s.thigh],
    [0.165, 0.074, s.shin],
    [0.12, 0.072, s.shin],
    [0.07, 0.07, s.shin],
    [0.03, 0.05, s.shin],
  ];
  const rings: Ring[] = defs.map(([y, r, color]) => ({
    x,
    y,
    z: 0,
    rx: r,
    color,
    bone: th,
    bone2: sh,
    w2: smooth(HIP_Y - LEG_L1 + 0.045, HIP_Y - LEG_L1 - 0.045, y),
  }));
  b.tube(rings, radial, 'y', true, true, { mirrorX: !right });
  if (s.bootTop !== null) {
    // boot shaft rim
    b.add(new THREE.TorusGeometry(0.078, 0.018, 4, radial + 2), trs(x, 0.17, 0, Math.PI / 2, 0, 0), { color: s.bootTop, bone: sh, mirrorX: !right });
  }
  b.add(new THREE.SphereGeometry(1, radial + 2, 5), trs(x, 0.056, -0.05, 0, 0, 0, 0.09, 0.056, 0.135), { color: s.foot, bone: ft, mirrorX: !right });
  if (s.sole !== null) {
    b.add(new THREE.CylinderGeometry(1, 1, 1, radial + 2), trs(x, 0.014, -0.05, 0, 0, 0, 0.088, 0.028, 0.133), { color: s.sole, bone: ft, mirrorX: !right });
  }
  if (s.toe !== null) {
    b.add(new THREE.SphereGeometry(0.04, 6, 4), trs(x, 0.085, -0.14), { color: s.toe, bone: ft, mirrorX: !right, outline: 0.6 });
  }
}

function tail(b: CatGeoBuilder, rig: Rig, base: number, tip: number, stripes: number | null, radial: number): void {
  const p = rig.rest[B.tail0];
  const len = TAIL_SEG * 4;
  const rings: Ring[] = [];
  const steps = 9;
  const ringAt = (d: number, r: number, color: number): void => {
    const f = d / TAIL_SEG;
    const i = Math.min(3, Math.max(0, Math.floor(f)));
    const frac = f - i;
    let bone = B.tail0 + i;
    let bone2 = bone;
    let w2 = 0;
    if (frac > 0.6 && i < 3) {
      bone2 = bone + 1;
      w2 = (frac - 0.6) / 0.8;
    } else if (frac < 0.4 && i > 0) {
      bone2 = bone - 1;
      w2 = (0.4 - frac) / 0.8;
    }
    rings.push({ x: 0, y: p.y, z: p.z + d, rx: r, color, bone, bone2, w2 });
  };
  ringAt(-0.05, 0.03, base);
  for (let k = 0; k < steps; k++) {
    const d = (k / (steps - 1)) * (len - 0.02);
    let color = base;
    if (stripes !== null && k % 2 === 1 && k < steps - 2) color = stripes;
    if (d > len - 0.17) color = tip;
    ringAt(d, 0.052 - 0.006 * (k / (steps - 1)), color);
  }
  ringAt(len + 0.025, 0.036, tip);
  b.tube(rings, radial, 'z', true, true);
}

// ---------------------------------------------------------------------------
// Head (shared by all classes)
// ---------------------------------------------------------------------------

function ear(b: CatGeoBuilder, right: boolean, fur: number, inner: number, radial: number, scale = 1): void {
  const bone = right ? B.earR : B.earL;
  const basePt = new THREE.Vector3(0.235, HEAD.cy + 0.262, 0.01);
  const dir = new THREE.Vector3(0.36, 1, 0).normalize();
  const h = 0.25 * scale;
  const centre = basePt.clone().addScaledVector(dir, h / 2 - 0.05);
  b.add(new THREE.ConeGeometry(0.13 * scale, h, radial, 1, true), alongY(centre, dir, 1, 1, 0.6), { color: fur, bone, mirrorX: !right });
  const c2 = basePt.clone().addScaledVector(dir, h * 0.4 - 0.04);
  c2.z -= 0.034;
  b.add(new THREE.ConeGeometry(0.082 * scale, h * 0.66, 4, 1, true), alongY(c2, dir, 1, 1, 0.5), { color: inner, bone, outline: 0, mirrorX: !right });
}

function headBase(b: CatGeoBuilder, c: CatColors, headColor: number, q: Quality, opts: { whiskers: 'normal' | 'none'; tufts: boolean; nose: boolean }): void {
  const seg = q === 'high' ? 24 : q === 'medium' ? 18 : 14;
  const rows = q === 'high' ? 16 : q === 'medium' ? 12 : 9;
  b.add(new THREE.SphereGeometry(1, seg, rows), trs(0, HEAD.cy, 0, 0, 0, 0, HEAD.rx, HEAD.ry, HEAD.rz), { color: headColor, bone: B.head });
  const earSeg = q === 'low' ? 5 : 6;
  ear(b, true, c.fur, c.ear, earSeg);
  ear(b, false, c.fur, c.ear, earSeg);
  if (opts.tufts) {
    for (const right of [true, false]) {
      const p1 = headPoint(86, -24, 0.9);
      b.add(new THREE.ConeGeometry(0.06, 0.15, 5, 1, true), alongY(p1.clone().add(new THREE.Vector3(0.05, -0.012, 0)), new THREE.Vector3(1, -0.42, 0), 1, 1, 0.55), {
        color: headColor,
        bone: B.head,
        mirrorX: !right,
      });
      const p2 = headPoint(88, -9, 0.9);
      b.add(new THREE.ConeGeometry(0.05, 0.12, 5, 1, true), alongY(p2.clone().add(new THREE.Vector3(0.04, 0, 0)), new THREE.Vector3(1, -0.08, 0), 1, 1, 0.55), {
        color: headColor,
        bone: B.head,
        mirrorX: !right,
      });
    }
  }
  if (opts.nose) {
    // tiny pink triangle nose (a 3-sided prism, one corner down)
    const np = headPoint(0, -7.5, 1.0);
    b.add(new THREE.CylinderGeometry(0.036, 0.03, 0.03, 3), trs(np.x, np.y, np.z - 0.004, Math.PI / 2, 0, 0, 1.25, 1, 0.85), { color: 0xf48aa6, bone: B.head, outline: 0.55 });
  }
  if (opts.whiskers === 'normal') {
    const wc = luma(headColor) < 0.38 ? 0xf2ede2 : INK;
    for (const right of [true, false]) {
      for (let i = 0; i < 3; i++) {
        const root = headPoint(40, -13 - i * 3.5, 1.0);
        const dir = new THREE.Vector3(1, 0.26 - i * 0.26, -0.22).normalize();
        const len = 0.2 - Math.abs(i - 1) * 0.02;
        b.add(new THREE.ConeGeometry(0.0065, len, 3, 1, true), alongY(root.clone().addScaledVector(dir, len / 2 - 0.01), dir), { color: wc, bone: B.head, outline: 0, mirrorX: !right });
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Cosmetic hats
// ---------------------------------------------------------------------------

const TOP_HATS: ReadonlySet<HatId> = new Set<HatId>(['party', 'propeller', 'bucket', 'box', 'wizard', 'crown', 'santa', 'antlers']);

function bow(b: CatGeoBuilder, m: THREE.Matrix4, color: number, bone: number, size: number): void {
  for (const sgn of [1, -1]) {
    const mm = m.clone().multiply(trs(sgn * 0.085 * size, 0, 0, 0, 0, sgn * (Math.PI / 2), size, size, size * 0.55));
    b.add(new THREE.ConeGeometry(0.1, 0.17, 6, 1, false), mm, { color, bone });
  }
  b.add(new THREE.SphereGeometry(0.05 * size, 7, 5), m.clone(), { color: shade(color, 0.86), bone });
}

/** Seven-segment style digit made of little boxes (for the 67 halo). */
function digit(b: CatGeoBuilder, m: THREE.Matrix4, segs: string, color: number, bone: number): void {
  const w = 0.05;
  const h = 0.05;
  const t = 0.016;
  const defs: Record<string, [number, number, number, number]> = {
    a: [0, h, w, t],
    g: [0, 0, w, t],
    d: [0, -h, w, t],
    f: [-w / 2, h / 2, t, h],
    b: [w / 2, h / 2, t, h],
    e: [-w / 2, -h / 2, t, h],
    c: [w / 2, -h / 2, t, h],
  };
  for (const s of segs) {
    const d = defs[s];
    b.add(new THREE.BoxGeometry(d[2] + t * 0.5, d[3] + t * 0.5, t), m.clone().multiply(trs(-d[0], d[1], 0)), { color, bone, outline: 0.5 });
  }
}

/** Tapering bent tube through [x, y, z, radius] points (floppy caps, antlers), capped by a small ball at the end. */
function taper(b: CatGeoBuilder, m: THREE.Matrix4 | null, pts: [number, number, number, number][], seg: number, radial: number, color: number | ColorFn, bone: number, o: { mirrorX?: boolean } = {}): void {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const g = new THREE.TubeGeometry(curve, seg, 1, radial, false);
  const pos = g.getAttribute('position');
  const c = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const u = curve.getUtoTmapping(i / seg, 0) * (pts.length - 1);
    const k = Math.min(pts.length - 2, Math.floor(u));
    const r = pts[k][3] + (pts[k + 1][3] - pts[k][3]) * (u - k);
    curve.getPointAt(i / seg, c);
    for (let j = 0; j <= radial; j++) {
      const v = i * (radial + 1) + j;
      pos.setXYZ(v, c.x + (pos.getX(v) - c.x) * r, c.y + (pos.getY(v) - c.y) * r, c.z + (pos.getZ(v) - c.z) * r);
    }
  }
  g.computeVertexNormals();
  b.add(g, m, { color, bone, smooth: true, mirrorX: o.mirrorX });
  const e = pts[pts.length - 1];
  const em = trs(e[0], e[1], e[2]);
  b.add(new THREE.SphereGeometry(e[3], radial, 5), m ? m.clone().multiply(em) : em, { color, bone, mirrorX: o.mirrorX });
}

function addHat(b: CatGeoBuilder, hat: HatId, classId: ClassId, q: Quality): void {
  const lift = classId === 'rybka' ? 0.03 : 0;
  const top = HEAD_TOP + lift;
  const H = B.head;
  switch (hat) {
    case 'none':
      return;
    case 'bow':
      bow(b, trs(0, top + 0.05, -0.02, 0.1, 0, 0.08), PALETTE.pink, H, 1.35);
      return;
    case 'party': {
      const cols = [PALETTE.yellow, PALETTE.pink, PALETTE.teal, PALETTE.yellow, PALETTE.pink];
      const rings: Ring[] = [];
      const m = trs(0.03, top - 0.035, -0.02, 0.1, 0, -0.16);
      const p = new THREE.Vector3();
      for (let i = 0; i <= 5; i++) {
        const t = i / 5;
        p.set(0, t * 0.36, 0).applyMatrix4(m);
        rings.push({ x: p.x, y: p.y, z: p.z, rx: 0.125 * (1 - t) + 0.012, color: cols[Math.min(4, i)], bone: H });
      }
      b.tube(rings, 8, 'y', true, true);
      p.set(0, 0.385, 0).applyMatrix4(m);
      b.add(new THREE.SphereGeometry(0.042, 7, 5), trs(p.x, p.y, p.z), { color: 0xffffff, bone: H });
      b.add(new THREE.TorusGeometry(0.128, 0.022, 4, 10), m.clone().multiply(trs(0, 0.01, 0, Math.PI / 2, 0, 0)), { color: 0xffffff, bone: H });
      return;
    }
    case 'propeller': {
      const cols = [PALETTE.red, PALETTE.yellow, PALETTE.blue, PALETTE.green];
      for (let i = 0; i < 4; i++) {
        b.add(new THREE.SphereGeometry(1, 3, 3, (i * Math.PI) / 2, Math.PI / 2, 0, 0.62), trs(0, HEAD.cy + lift, 0, 0, 0, 0, HEAD.rx * 1.05, HEAD.ry * 1.06, HEAD.rz * 1.05), {
          color: cols[i],
          bone: H,
        });
      }
      b.add(new THREE.CylinderGeometry(0.016, 0.016, 0.09, 5), trs(0, top + 0.055, 0), { color: 0xffffff, bone: H });
      b.add(new THREE.SphereGeometry(0.03, 6, 4), trs(0, top + 0.105, 0), { color: PALETTE.red, bone: B.hat });
      for (const sgn of [1, -1]) {
        b.add(new THREE.SphereGeometry(1, 6, 4), trs(sgn * 0.12, top + 0.105, 0, sgn * 0.5, 0, 0, 0.115, 0.012, 0.05), { color: PALETTE.yellow, bone: B.hat });
      }
      return;
    }
    case 'bucket': {
      const m = trs(-0.02, top - 0.105, 0, -0.08, 0, 0.2);
      b.add(new THREE.CylinderGeometry(0.165, 0.235, 0.29, q === 'low' ? 8 : 10), m.clone().multiply(trs(0, 0.145, 0)), { color: PALETTE.red, bone: H });
      b.add(new THREE.TorusGeometry(0.238, 0.024, 4, q === 'low' ? 8 : 10), m.clone().multiply(trs(0, 0.012, 0, Math.PI / 2, 0, 0)), { color: PALETTE.yellow, bone: H });
      // handle
      b.add(new THREE.TorusGeometry(0.2, 0.013, 4, 8, Math.PI), m.clone().multiply(trs(0, 0.2, 0, -1.15, 0, 0)), { color: PALETTE.yellow, bone: H, outline: 0.6 });
      return;
    }
    case 'box': {
      const m = trs(0, top - 0.02, 0.01, 0, 0.14, 0.05);
      b.add(new THREE.BoxGeometry(0.5, 0.24, 0.46), m, { color: PALETTE.cardboard, bone: H });
      b.add(new THREE.BoxGeometry(0.502, 0.05, 0.1), m.clone().multiply(trs(0, 0.1, 0)), { color: shade(PALETTE.cardboard, 1.16), bone: H, outline: 0 });
      // open flaps
      b.add(new THREE.BoxGeometry(0.5, 0.012, 0.2), m.clone().multiply(trs(0, 0.16, -0.3, -0.75, 0, 0)), { color: shade(PALETTE.cardboard, 0.92), bone: H, outline: 0.7 });
      b.add(new THREE.BoxGeometry(0.5, 0.012, 0.2), m.clone().multiply(trs(0, 0.17, 0.3, 0.6, 0, 0)), { color: shade(PALETTE.cardboard, 0.92), bone: H, outline: 0.7 });
      return;
    }
    case 'fish': {
      const m = trs(0, top + 0.045, 0, 0, 0.35, -0.06);
      b.add(new THREE.SphereGeometry(1, 8, 6), m.clone().multiply(trs(0, 0, 0, 0, 0, 0, 0.2, 0.06, 0.075)), {
        color: (_x, y, _z, out) => {
          out.set(y > top + 0.05 ? 0x6f8fb8 : 0xcfdcea);
        },
        bone: H,
      });
      // tail fin + eye
      b.add(new THREE.ConeGeometry(0.075, 0.11, 4, 1, false), m.clone().multiply(trs(0.235, 0, 0, 0, 0, Math.PI / 2, 1, 1, 0.3)), { color: 0x6f8fb8, bone: H });
      b.add(new THREE.SphereGeometry(0.017, 5, 4), m.clone().multiply(trs(-0.14, 0.018, -0.055)), { color: INK, bone: H, outline: 0 });
      b.add(new THREE.SphereGeometry(0.017, 5, 4), m.clone().multiply(trs(-0.14, 0.018, 0.055)), { color: INK, bone: H, outline: 0 });
      return;
    }
    case 'shades': {
      const px = 0.034;
      const z = -HEAD.rz - 0.03;
      const y = HEAD.cy + 0.055;
      const box = (cx: number, cy: number, w: number, h: number, color: number, dz = 0, outline = 1): void => {
        b.add(new THREE.BoxGeometry(w * px, h * px, 0.03), trs(cx * px, y + cy * px, z + dz), { color, bone: H, outline });
      };
      box(0, 1, 17, 1, INK);
      for (const sgn of [1, -1]) {
        box(sgn * 4.5, 0, 6, 1, INK);
        box(sgn * 4.5, -1, 5, 1, INK);
        box(sgn * 4.5, -2, 3, 1, INK);
        // white pixel glints
        box(sgn * 4.5 + 1.5, 0, 1, 1, 0xffffff, -0.006, 0);
        box(sgn * 4.5 + 0.5, -1, 1, 1, 0xffffff, -0.006, 0);
        // temple arms going back to the head
        b.add(new THREE.BoxGeometry(0.02, px, 0.26), trs(sgn * 8.3 * px, y + px, z + 0.13), { color: INK, bone: H, outline: 0.6 });
      }
      return;
    }
    case 'wizard': {
      const col = 0x4d49b8;
      const m = trs(0, top - 0.075, 0.01, -0.06, 0, 0.07);
      const p = new THREE.Vector3();
      const defs: [number, number, number, number][] = [
        [0, 0.33, 0, 0xffd23f],
        [0.012, 0.335, 0, 0xffd23f],
        [0.03, 0.2, 0, 0xffd23f],
        [0.075, 0.185, 0, col],
        [0.2, 0.135, 0.01, col],
        [0.33, 0.085, 0.04, col],
        [0.43, 0.04, 0.1, col],
        [0.47, 0.014, 0.16, col],
      ];
      const rings: Ring[] = defs.map(([yy, r, dx, color]) => {
        p.set(dx, yy, 0).applyMatrix4(m);
        return { x: p.x, y: p.y, z: p.z, rx: r, color, bone: H };
      });
      b.tube(rings, q === 'low' ? 8 : 10, 'y', true, true);
      // little stars (discs) on the cone
      const stars: [number, number][] = [
        [0.14, -1.2],
        [0.25, -2.2],
        [0.2, 0.2],
        [0.3, -0.9],
      ];
      for (const [yy, a] of stars) {
        const r = 0.185 - (yy - 0.075) * 0.4;
        p.set(Math.cos(a) * (r + 0.006), yy, Math.sin(a) * (r + 0.006)).applyMatrix4(m);
        const n = new THREE.Vector3(Math.cos(a), 0.4, Math.sin(a)).transformDirection(m);
        b.add(new THREE.CircleGeometry(0.026, 5), alongZ(p.clone(), n), { color: 0xffd23f, bone: H, outline: 0 });
      }
      return;
    }
    case 'crown': {
      const gold = 0xf6c93a;
      const m = trs(0, top - 0.03, 0, -0.05, 0, 0.12);
      b.add(new THREE.CylinderGeometry(0.155, 0.14, 0.09, 10), m.clone().multiply(trs(0, 0.045, 0)), { color: gold, bone: H });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        b.add(new THREE.ConeGeometry(0.045, 0.1, 4), m.clone().multiply(trs(Math.cos(a) * 0.125, 0.13, Math.sin(a) * 0.125)), { color: gold, bone: H });
        b.add(new THREE.SphereGeometry(0.022, 5, 4), m.clone().multiply(trs(Math.cos(a) * 0.125, 0.19, Math.sin(a) * 0.125)), { color: i % 2 ? PALETTE.blue : PALETTE.red, bone: H, outline: 0.5 });
      }
      b.add(new THREE.SphereGeometry(0.03, 6, 4), m.clone().multiply(trs(0, 0.045, -0.15, 0, 0, 0, 1, 1, 0.6)), { color: PALETTE.red, bone: H, outline: 0.5 });
      return;
    }
    case 'halo67': {
      const gold = 0xffd84a;
      const y = HEAD_TOP + 0.21;
      b.add(new THREE.TorusGeometry(0.2, 0.026, 5, q === 'low' ? 12 : 16), trs(0, y, 0, Math.PI / 2, 0, 0), { color: gold, bone: B.hat });
      // "67" standing in the ring (drawn for a viewer in front of the cat: the 6 is at the cat's right)
      digit(b, trs(0.048, y + 0.085, 0), 'afgedc', gold, B.hat);
      digit(b, trs(-0.048, y + 0.085, 0), 'abc', gold, B.hat);
      return;
    }
    case 'santa': {
      const cream = 0xfff6e3;
      const m = trs(0, top - 0.055, 0.005, -0.08, 0, 0.1);
      // the cap: tall, then it gives up and flops over the cat's left ear
      taper(
        b,
        m,
        [
          [0, -0.03, 0, 0.222],
          [0.005, 0.09, 0.005, 0.205],
          [-0.02, 0.2, 0.012, 0.165],
          [-0.095, 0.292, 0.01, 0.122],
          [-0.205, 0.302, -0.01, 0.088],
          [-0.305, 0.225, -0.03, 0.06],
          [-0.352, 0.115, -0.045, 0.036],
        ],
        q === 'low' ? 9 : 14,
        q === 'low' ? 8 : 12,
        PALETTE.red,
        H,
      );
      // fluffy rim: a lumpy torus
      const rimSeg = q === 'low' ? 12 : 20;
      const rim = new THREE.TorusGeometry(0.228, 0.056, q === 'low' ? 5 : 7, rimSeg);
      const rp = rim.getAttribute('position');
      for (let i = 0; i < rp.count; i++) {
        const lump = 1 + ((i % (rimSeg + 1)) % 2 ? -0.035 : 0.035);
        rp.setXYZ(i, rp.getX(i) * lump, rp.getY(i) * lump, rp.getZ(i) * (1 + (lump - 1) * 4));
      }
      b.add(rim, m.clone().multiply(trs(0, 0.005, 0, Math.PI / 2, 0, 0)), { color: cream, bone: H, smooth: true });
      b.add(new THREE.IcosahedronGeometry(0.072, 1), m.clone().multiply(trs(-0.36, 0.065, -0.05)), { color: cream, bone: H, smooth: true });
      return;
    }
    case 'antlers': {
      const horn = 0xb98150;
      const tip = 0xe9c595;
      // headband from ear to ear
      b.add(new THREE.TorusGeometry(1, 0.05, 4, q === 'low' ? 8 : 12, 1.24), trs(0, HEAD.cy, -0.01, 0, 0, Math.PI / 2 - 0.62, HEAD.rx * 1.01, HEAD.ry * 1.01, 0.7), { color: PALETTE.red, bone: H, outline: 0.7 });
      const seg = q === 'low' ? 5 : 8;
      const rad = q === 'low' ? 6 : 8;
      const col: ColorFn = (_x, y, _z, out) => {
        out.set(y > top + 0.285 ? tip : horn);
      };
      for (const left of [false, true]) {
        const o = { mirrorX: left };
        taper(b, null, [[0.105, top - 0.045, -0.01, 0.046], [0.128, top + 0.09, 0, 0.044], [0.185, top + 0.2, 0.005, 0.042], [0.232, top + 0.3, 0, 0.038], [0.226, top + 0.385, -0.01, 0.03]], seg, rad, col, H, o);
        taper(b, null, [[0.14, top + 0.11, 0, 0.036], [0.095, top + 0.19, -0.02, 0.035], [0.082, top + 0.285, -0.03, 0.027]], seg - 2, rad, horn, H, o);
        taper(b, null, [[0.2, top + 0.215, 0, 0.034], [0.285, top + 0.245, -0.01, 0.033], [0.335, top + 0.32, -0.02, 0.026]], seg - 2, rad, col, H, o);
      }
      // the red nose
      const np = headPoint(0, -7.5, 1.03);
      b.add(new THREE.SphereGeometry(0.05, 9, 7), trs(np.x, np.y, np.z), { color: PALETTE.red, bone: H, outline: 0.7 });
      b.add(new THREE.SphereGeometry(0.013, 5, 4), trs(np.x + 0.017, np.y + 0.022, np.z - 0.04), { color: 0xffffff, bone: H, outline: 0 });
      return;
    }
    case 'star': {
      // a sphere whose silhouette is a star = a plump tree topper; floats like the halo
      const y = HEAD_TOP + 0.275;
      const g = new THREE.SphereGeometry(1, q === 'low' ? 20 : 40, q === 'low' ? 6 : 10).rotateX(Math.PI / 2);
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const k = 0.093 + 0.107 * Math.pow(0.5 + 0.5 * Math.cos(5 * (Math.atan2(p.getY(i), p.getX(i)) - Math.PI / 2)), 1.25);
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * 0.075);
      }
      b.add(g, trs(0, y, 0), { color: 0xffd23f, bone: B.hat, smooth: true });
      // it is a happy star
      for (const sgn of [1, -1]) {
        b.add(new THREE.SphereGeometry(1, 6, 5), trs(sgn * 0.034, y + 0.012, -0.071, 0, 0, 0, 0.0115, 0.016, 0.008), { color: INK, bone: B.hat, outline: 0 });
        b.add(new THREE.SphereGeometry(1, 6, 4), trs(sgn * 0.06, y - 0.018, -0.06, 0, 0, 0, 0.015, 0.01, 0.008), { color: 0xff9a5c, bone: B.hat, outline: 0 });
      }
      b.add(new THREE.TorusGeometry(0.016, 0.0045, 4, 6, Math.PI), trs(0, y - 0.01, -0.075, 0, 0, Math.PI), { color: INK, bone: B.hat, outline: 0 });
      return;
    }
  }
}

// ---------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------

function buildCat(classId: ClassId, hat: HatId, q: Quality): THREE.BufferGeometry {
  const def = CLASSES[classId];
  const c = def.colors;
  const rig = getRig(classId);
  const b = new CatGeoBuilder();
  const limbSeg = q === 'high' ? 8 : q === 'medium' ? 6 : 5;
  const torsoSeg = q === 'high' ? 16 : q === 'medium' ? 12 : 10;
  const pad = 0xf7a8bb;
  const topHat = TOP_HATS.has(hat);

  switch (def.outfit) {
    // -----------------------------------------------------------------------
    case 'dress': {
      const inner = shade(c.outfit, 0.62);
      const rings = torsoRings(
        [
          { y: 0.37, r: 0.07, color: inner },
          { y: 0.345, r: 0.225, color: inner },
          { y: 0.318, r: 0.285, color: c.outfit },
          { y: 0.345, r: 0.277, color: c.outfit },
          { y: 0.44, r: 0.232, color: c.outfit },
          { y: 0.56, r: 0.178, color: c.outfit },
          { y: 0.68, r: 0.15, color: c.outfit },
          { y: 0.78, r: 0.115, color: c.outfit },
          { y: 0.86, r: 0.06, color: c.fur },
        ],
        0.88,
      );
      b.tube(rings, torsoSeg, 'y', true, true);
      const body = rings.slice(3);
      // white dots
      const dots: [number, number][] = [];
      for (let row = 0; row < 3; row++) {
        const n = 7 - row;
        for (let i = 0; i < n; i++) dots.push([0.385 + row * 0.115, ((i + (row % 2) * 0.5) / n) * Math.PI * 2]);
      }
      for (const [y, a] of dots) dot(b, body, y, a, 0.03 - (y - 0.38) * 0.02, c.outfit2);
      // round white collar
      b.add(new THREE.TorusGeometry(0.105, 0.034, 4, 10), trs(0, 0.795, 0, Math.PI / 2, 0, 0, 1, 0.92, 0.7), { color: c.outfit2, bone: B.torsoHi });
      const a: ArmSpec = { sleeve: c.outfit, sleeveLen: 0.11, cuff: null, fur: c.fur, paw: c.fur2, pad, thick: 1 };
      arm(b, rig, true, a, limbSeg);
      arm(b, rig, false, a, limbSeg);
      const l: LegSpec = { thigh: c.fur, shin: c.fur, foot: c.fur2, sole: null, toe: null, bootTop: null };
      leg(b, rig, true, l, limbSeg);
      leg(b, rig, false, l, limbSeg);
      tail(b, rig, c.fur, c.fur2, null, limbSeg);
      headBase(b, c, c.fur, q, { whiskers: 'normal', tufts: true, nose: true });
      // yellow hair bow by the cat's right ear (replaced by the big cosmetic bow)
      if (hat !== 'bow' && hat !== 'santa') bow(b, trs(0.2, HEAD.cy + 0.3, -0.13, 0.5, 0, -0.5), c.accent, B.head, 0.95);
      break;
    }
    // -----------------------------------------------------------------------
    case 'overalls': {
      const rings = torsoRings(
        [
          { y: 0.255, r: 0.07, color: c.outfit },
          { y: 0.285, r: 0.205, color: c.outfit },
          { y: 0.36, r: 0.282, color: c.outfit, cz: -0.012 },
          { y: 0.47, r: 0.305, color: c.outfit, cz: -0.02 },
          { y: 0.585, r: 0.275, color: c.fur, cz: -0.015 },
          { y: 0.7, r: 0.21, color: c.fur },
          { y: 0.79, r: 0.135, color: c.fur },
          { y: 0.86, r: 0.06, color: c.fur },
        ],
        0.9,
      );
      b.tube(rings, torsoSeg, 'y', true, true);
      const F = -Math.PI / 2;
      // bib + straps + back straps
      patch(b, rings, 0.58, 0.715, F - 0.62, F + 0.62, 0.007, c.outfit, 2, 5, 0.18);
      for (const sgn of [1, -1]) {
        patch(b, rings, 0.7, 0.81, F + sgn * 0.42 - 0.13, F + sgn * 0.42 + 0.13, 0.008, c.outfit, 2, 1);
        patch(b, rings, 0.58, 0.81, -F + sgn * 0.42 - 0.13, -F + sgn * 0.42 + 0.13, 0.008, c.outfit, 3, 1);
        dot(b, rings, 0.69, F + sgn * 0.42, 0.034, c.outfit2, 0.45);
      }
      // front pocket
      patch(b, rings, 0.44, 0.535, F - 0.3, F + 0.3, 0.008, shade(c.outfit, 0.84), 1, 3);
      const a: ArmSpec = { sleeve: c.fur, sleeveLen: 0, cuff: null, fur: c.fur, paw: c.fur2, pad, thick: 1.12 };
      arm(b, rig, true, a, limbSeg);
      arm(b, rig, false, a, limbSeg);
      const l: LegSpec = { thigh: c.outfit, shin: c.outfit, foot: c.fur2, sole: null, toe: null, bootTop: null };
      leg(b, rig, true, l, limbSeg);
      leg(b, rig, false, l, limbSeg);
      tail(b, rig, c.fur, c.fur2, shade(c.fur, 0.8), limbSeg);
      headBase(b, c, c.fur, q, { whiskers: 'normal', tufts: true, nose: true });
      if (!topHat && hat !== 'bow' && hat !== 'fish') {
        // tuft of hair
        const defs: [number, number, number][] = [
          [0, 0.02, 0.2],
          [-0.055, -0.01, -0.35],
          [0.06, -0.012, 0.6],
        ];
        for (const [x, dy, lean] of defs) {
          const dir = new THREE.Vector3(Math.sin(lean) * 0.8, 1, -0.3).normalize();
          b.add(new THREE.ConeGeometry(0.04, 0.15, 5, 1, true), alongY(new THREE.Vector3(x, HEAD_TOP + dy + 0.045, -0.03), dir, 1, 1, 0.75), { color: shade(c.fur, 0.86), bone: B.head });
        }
      }
      break;
    }
    // -----------------------------------------------------------------------
    case 'hoodie': {
      const hem = shade(c.outfit, 0.82);
      const rings = torsoRings(
        [
          { y: 0.262, r: 0.06, color: c.fur },
          { y: 0.29, r: 0.15, color: c.fur },
          { y: 0.335, r: 0.185, color: hem },
          { y: 0.365, r: 0.2, color: c.outfit },
          { y: 0.46, r: 0.198, color: c.outfit },
          { y: 0.58, r: 0.172, color: c.outfit },
          { y: 0.7, r: 0.148, color: c.outfit },
          { y: 0.79, r: 0.115, color: c.outfit },
          { y: 0.86, r: 0.06, color: c.outfit },
        ],
        0.88,
      );
      b.tube(rings, torsoSeg, 'y', true, true);
      const F = -Math.PI / 2;
      // kangaroo pocket
      patch(b, rings, 0.39, 0.515, F - 0.62, F + 0.62, 0.007, hem, 1, 4, 0.3);
      // hood lying on the back + collar roll
      b.add(new THREE.SphereGeometry(1, 8, 6), trs(0, 0.775, 0.125, -0.45, 0, 0, 0.2, 0.105, 0.16), { color: c.outfit, bone: B.torsoHi });
      b.add(new THREE.TorusGeometry(0.115, 0.04, 5, 10), trs(0, 0.8, 0.0, Math.PI / 2 - 0.1, 0, 0, 1.1, 1, 0.9), { color: c.outfit, bone: B.torsoHi });
      // drawstrings
      for (const sgn of [1, -1]) {
        b.add(new THREE.CylinderGeometry(0.009, 0.009, 0.11, 4), trs(sgn * 0.05, 0.715, -0.135, -0.1, 0, sgn * 0.1), { color: c.outfit2, bone: B.torsoHi, outline: 0.4 });
        b.add(new THREE.SphereGeometry(0.017, 5, 4), trs(sgn * 0.056, 0.655, -0.142), { color: c.outfit2, bone: B.torsoHi, outline: 0.4 });
      }
      const a: ArmSpec = { sleeve: c.outfit, sleeveLen: 0.3, cuff: hem, fur: c.fur, paw: c.fur2, pad, thick: 1.1 };
      arm(b, rig, true, a, limbSeg);
      arm(b, rig, false, a, limbSeg);
      const l: LegSpec = { thigh: c.fur, shin: c.fur, foot: c.accent, sole: 0xffffff, toe: null, bootTop: null };
      leg(b, rig, true, l, limbSeg);
      leg(b, rig, false, l, limbSeg);
      // white toe caps on the sneakers
      for (const right of [true, false]) {
        b.add(new THREE.SphereGeometry(1, 6, 4), trs(rig.hipX, 0.05, -0.135, 0, 0, 0, 0.066, 0.04, 0.05), { color: 0xffffff, bone: right ? B.footR : B.footL, mirrorX: !right, outline: 0.5 });
      }
      tail(b, rig, c.fur, c.fur2, null, limbSeg);
      headBase(b, c, c.fur, q, { whiskers: 'normal', tufts: true, nose: true });
      break;
    }
    // -----------------------------------------------------------------------
    case 'suit': {
      const dark = shade(c.outfit, 0.8);
      const rings = torsoRings(
        [
          { y: 0.262, r: 0.06, color: dark },
          { y: 0.29, r: 0.15, color: dark },
          { y: 0.33, r: 0.18, color: dark },
          { y: 0.345, r: 0.205, color: c.outfit },
          { y: 0.45, r: 0.196, color: c.outfit },
          { y: 0.58, r: 0.172, color: c.outfit },
          { y: 0.7, r: 0.148, color: c.outfit },
          { y: 0.79, r: 0.115, color: c.outfit },
          { y: 0.86, r: 0.06, color: c.fur },
        ],
        0.88,
      );
      b.tube(rings, torsoSeg, 'y', true, true);
      const F = -Math.PI / 2;
      // white shirt front (V) + gold buttons + red bow tie
      patch(b, rings, 0.83, 0.56, F - 0.42, F + 0.42, 0.007, c.fur2, 3, 3, 0.85);
      for (let i = 0; i < 3; i++) dot(b, rings, 0.5 - i * 0.065, F, 0.024, c.outfit2, 0.5);
      bow(b, trs(0, 0.795, -0.125, -0.15, 0, 0), c.accent, B.torsoHi, 0.6);
      // coat tails
      for (const sgn of [1, -1]) {
        b.add(new THREE.ConeGeometry(0.075, 0.2, 4, 1, false), trs(sgn * 0.07, 0.28, 0.165, 0.28 + Math.PI, 0, 0, 1, 1, 0.35), { color: c.outfit, bone: B.torsoLo });
      }
      const a: ArmSpec = { sleeve: c.outfit, sleeveLen: 0.3, cuff: 0xffffff, fur: c.fur, paw: c.fur2, pad, thick: 1.05 };
      arm(b, rig, true, a, limbSeg);
      arm(b, rig, false, a, limbSeg);
      const l: LegSpec = { thigh: dark, shin: dark, foot: 0x3a3340, sole: null, toe: null, bootTop: null };
      leg(b, rig, true, l, limbSeg);
      leg(b, rig, false, l, limbSeg);
      tail(b, rig, c.fur, c.fur, null, limbSeg);
      headBase(b, c, c.fur, q, { whiskers: 'none', tufts: true, nose: true });
      // curly moustache whiskers
      for (const right of [true, false]) {
        const pts: THREE.Vector3[] = [];
        const start = headPoint(9, -12.5, 1.02);
        for (let i = 0; i <= 9; i++) {
          const t = i / 9;
          const ang = t * 3.9;
          const rr = 0.058 * (1 - t * 0.72);
          pts.push(new THREE.Vector3(start.x + 0.04 + t * 0.2 - Math.sin(ang) * rr * 0.4, start.y - 0.01 - 0.03 * Math.sin(t * Math.PI) + (1 - Math.cos(ang)) * rr, start.z + 0.035 * t * t * 4 - 0.01));
        }
        pts.unshift(start);
        b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), q === 'low' ? 9 : 12, 0.0105, 4, false), null, { color: INK, bone: B.head, outline: 0, mirrorX: !right });
      }
      // gold monocle on the cat's right eye + chain
      if (hat !== 'shades') {
        const mp = headPoint(23, 3.5, 1.045);
        const mn = headNormal(23, 3.5);
        b.add(new THREE.TorusGeometry(0.073, 0.0115, 4, 14), alongZ(mp, mn), { color: c.outfit2, bone: B.head, outline: 0.45 });
        const chain = [mp.clone().add(new THREE.Vector3(0.05, -0.055, 0)), headPoint(42, -18, 1.04), headPoint(52, -42, 1.02), headPoint(48, -66, 0.98)];
        b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(chain), 6, 0.006, 3, false), null, { color: c.outfit2, bone: B.head, outline: 0 });
      }
      break;
    }
    // -----------------------------------------------------------------------
    case 'raincoat': {
      const inner = shade(c.outfit, 0.66);
      const rings = torsoRings(
        [
          { y: 0.33, r: 0.07, color: inner },
          { y: 0.295, r: 0.21, color: inner },
          { y: 0.262, r: 0.268, color: c.outfit },
          { y: 0.29, r: 0.262, color: c.outfit },
          { y: 0.44, r: 0.222, color: c.outfit },
          { y: 0.58, r: 0.186, color: c.outfit },
          { y: 0.7, r: 0.158, color: c.outfit },
          { y: 0.79, r: 0.12, color: c.outfit },
          { y: 0.86, r: 0.06, color: c.outfit },
        ],
        0.88,
      );
      b.tube(rings, torsoSeg, 'y', true, true);
      const body = rings.slice(3);
      const F = -Math.PI / 2;
      // placket + buttons + collar
      patch(b, body, 0.275, 0.79, F - 0.11, F + 0.11, 0.006, shade(c.outfit, 0.86), 4, 1);
      for (let i = 0; i < 3; i++) dot(b, body, 0.66 - i * 0.13, F, 0.027, c.outfit2, 0.5);
      b.add(new THREE.TorusGeometry(0.118, 0.04, 5, 10), trs(0, 0.8, 0, Math.PI / 2, 0, 0, 1.08, 0.95, 0.8), { color: c.outfit, bone: B.torsoHi });
      const a: ArmSpec = { sleeve: c.outfit, sleeveLen: 0.3, cuff: null, fur: c.fur, paw: c.fur2, pad, thick: 1.16 };
      arm(b, rig, true, a, limbSeg);
      arm(b, rig, false, a, limbSeg);
      const l: LegSpec = { thigh: c.fur, shin: c.outfit2, foot: c.outfit2, sole: shade(c.outfit2, 0.7), toe: null, bootTop: c.outfit2 };
      leg(b, rig, true, l, limbSeg);
      leg(b, rig, false, l, limbSeg);
      tail(b, rig, c.fur, c.fur2, null, limbSeg);
      headBase(b, c, c.fur, q, { whiskers: 'normal', tufts: true, nose: true });
      if (!topHat) {
        // sou'wester: dome + drooping brim, longer at the back
        const k = 1.04;
        b.add(new THREE.SphereGeometry(1, q === 'low' ? 10 : 14, 4, 0, Math.PI * 2, 0, 1.02), trs(0, HEAD.cy, 0, 0, 0, 0, HEAD.rx * k, HEAD.ry * k, HEAD.rz * k), { color: c.outfit, bone: B.head });
        const yRim = HEAD.cy + HEAD.ry * k * Math.cos(1.02);
        const rRim = HEAD.rx * k * Math.sin(1.02);
        const zs = HEAD.rz / HEAD.rx;
        const brim: Ring[] = [
          { x: 0, y: yRim + 0.015, z: 0, rx: rRim - 0.01, rz: (rRim - 0.01) * zs, color: c.outfit, bone: B.head },
          { x: 0, y: yRim - 0.012, z: 0.035, rx: rRim + 0.1, rz: (rRim + 0.1) * zs + 0.035, color: c.outfit, bone: B.head },
          { x: 0, y: yRim - 0.052, z: 0.07, rx: rRim + 0.165, rz: (rRim + 0.165) * zs + 0.07, color: c.outfit, bone: B.head },
          { x: 0, y: yRim - 0.07, z: 0.07, rx: rRim + 0.16, rz: (rRim + 0.16) * zs + 0.07, color: inner, bone: B.head },
          { x: 0, y: yRim - 0.035, z: 0.02, rx: rRim - 0.03, rz: (rRim - 0.03) * zs, color: inner, bone: B.head },
        ];
        b.tube(brim, q === 'low' ? 10 : 14, 'y', false, false);
      }
      break;
    }
    // -----------------------------------------------------------------------
    case 'ninja': {
      const rings = torsoRings(
        [
          { y: 0.262, r: 0.06, color: c.outfit },
          { y: 0.29, r: 0.15, color: c.outfit },
          { y: 0.35, r: 0.185, color: c.outfit },
          { y: 0.43, r: 0.19, color: c.outfit2 },
          { y: 0.495, r: 0.184, color: c.outfit },
          { y: 0.58, r: 0.166, color: c.outfit },
          { y: 0.7, r: 0.144, color: c.outfit },
          { y: 0.79, r: 0.112, color: c.outfit },
          { y: 0.86, r: 0.06, color: c.outfit },
        ],
        0.88,
      );
      b.tube(rings, torsoSeg, 'y', true, true);
      // belt knot + tails on the cat's left hip
      b.add(new THREE.SphereGeometry(0.04, 6, 4), trs(-0.16, 0.465, -0.1), { color: c.outfit2, bone: B.torsoLo });
      b.add(new THREE.BoxGeometry(0.05, 0.15, 0.014), trs(-0.185, 0.385, -0.105, 0.1, 0, -0.2), { color: c.outfit2, bone: B.torsoLo, outline: 0.6 });
      b.add(new THREE.BoxGeometry(0.05, 0.12, 0.014), trs(-0.14, 0.39, -0.125, 0.15, 0, 0.12), { color: c.outfit2, bone: B.torsoLo, outline: 0.6 });
      const a: ArmSpec = { sleeve: c.outfit, sleeveLen: 0.3, cuff: c.outfit2, fur: c.fur, paw: c.fur2, pad: 0x8a4a5e, thick: 1 };
      arm(b, rig, true, a, limbSeg);
      arm(b, rig, false, a, limbSeg);
      const l: LegSpec = { thigh: c.outfit, shin: c.outfit, foot: c.fur2, sole: null, toe: null, bootTop: c.outfit2 };
      leg(b, rig, true, l, limbSeg);
      leg(b, rig, false, l, limbSeg);
      tail(b, rig, c.fur, c.fur, null, limbSeg);
      headBase(b, c, c.outfit, q, { whiskers: 'none', tufts: false, nose: false });
      // red headband (a band of the head ellipsoid, slightly proud) + knot + two trailing ribbons
      const k = 1.03;
      b.add(new THREE.SphereGeometry(1, q === 'low' ? 12 : 16, 2, 0, Math.PI * 2, 0.95, 0.23), trs(0, HEAD.cy, 0, 0, 0, 0, HEAD.rx * k, HEAD.ry * k, HEAD.rz * k), { color: c.outfit2, bone: B.head, outline: 0.6 });
      const kp = rig.rest[B.rib1];
      b.add(new THREE.SphereGeometry(0.045, 6, 4), trs(kp.x, kp.y, kp.z + 0.01), { color: c.outfit2, bone: B.head });
      for (const sgn of [1, -1]) {
        const ribbon: Ring[] = [];
        for (let i = 0; i <= 4; i++) {
          const t = i / 4;
          ribbon.push({
            x: sgn * (0.03 + t * 0.05),
            y: kp.y - t * 0.06 + sgn * 0.02,
            z: kp.z + 0.02 + t * 0.34,
            rx: 0.008,
            rz: 0.036 - t * 0.008,
            color: c.outfit2,
            bone: B.rib1,
            bone2: B.rib2,
            w2: smooth(0.25, 0.75, t),
          });
        }
        b.tube(ribbon, 4, 'z', true, true, { outline: 0.6 });
      }
      break;
    }
    // -----------------------------------------------------------------------
    case 'apron': {
      const inner = shade(c.outfit, 0.66);
      const rings = torsoRings(
        [
          { y: 0.3, r: 0.07, color: inner },
          { y: 0.262, r: 0.22, color: inner },
          { y: 0.225, r: 0.29, color: c.outfit },
          { y: 0.255, r: 0.284, color: c.outfit },
          { y: 0.42, r: 0.24, color: c.outfit },
          { y: 0.57, r: 0.192, color: c.outfit },
          { y: 0.7, r: 0.16, color: c.outfit },
          { y: 0.79, r: 0.12, color: c.outfit },
          { y: 0.86, r: 0.06, color: c.fur },
        ],
        0.88,
      );
      b.tube(rings, torsoSeg, 'y', true, true);
      const body = rings.slice(3);
      const F = -Math.PI / 2;
      // cream apron: skirt part, bib, waist tie with a bow at the back, a little heart-ish pocket
      patch(b, body, 0.27, 0.57, F - 0.95, F + 0.95, 0.007, c.outfit2, 3, 6, 0);
      patch(b, body, 0.57, 0.74, F - 0.5, F + 0.5, 0.007, c.outfit2, 2, 3, 0.1);
      patch(b, body, 0.55, 0.59, F + 0.9, F + Math.PI * 2 - 0.9, 0.006, c.outfit2, 1, 10);
      patch(b, body, 0.38, 0.47, F - 0.22, F + 0.22, 0.012, shade(c.outfit2, 0.88), 1, 2);
      bow(b, trs(0, 0.57, 0.185, 0, 0, 0), c.outfit2, B.torsoLo, 0.6);
      // light blue shawl over the shoulders with a point at the back
      const shawl: Ring[] = [
        { x: 0, y: 0.845, z: 0, rx: 0.1, rz: 0.09, color: c.accent, bone: B.torsoHi },
        { x: 0, y: 0.8, z: 0.005, rx: 0.19, rz: 0.165, color: c.accent, bone: B.torsoHi },
        { x: 0, y: 0.72, z: 0.012, rx: 0.262, rz: 0.2, color: c.accent, bone: B.torsoHi },
        { x: 0, y: 0.672, z: 0.016, rx: 0.276, rz: 0.208, color: c.accent, bone: B.torsoHi },
        { x: 0, y: 0.69, z: 0.012, rx: 0.2, rz: 0.165, color: shade(c.accent, 0.7), bone: B.torsoHi },
      ];
      b.tube(shawl, torsoSeg, 'y', false, true);
      b.add(new THREE.ConeGeometry(0.15, 0.2, 4, 1, false), trs(0, 0.61, 0.165, Math.PI + 0.16, 0, 0, 1, 1, 0.3), { color: c.accent, bone: B.torsoHi });
      const a: ArmSpec = { sleeve: c.outfit, sleeveLen: 0.3, cuff: c.outfit2, fur: c.fur, paw: c.fur2, pad, thick: 1.05 };
      arm(b, rig, true, a, limbSeg);
      arm(b, rig, false, a, limbSeg);
      const l: LegSpec = { thigh: c.fur, shin: c.fur, foot: c.outfit, sole: null, toe: 0xffffff, bootTop: null };
      leg(b, rig, true, l, limbSeg);
      leg(b, rig, false, l, limbSeg);
      tail(b, rig, c.fur, c.fur2, null, limbSeg);
      headBase(b, c, c.fur, q, { whiskers: 'normal', tufts: true, nose: true });
      // hair bun (hidden under big hats)
      if (hat !== 'bucket' && hat !== 'box' && hat !== 'wizard' && hat !== 'propeller' && hat !== 'santa') {
        b.add(new THREE.SphereGeometry(0.105, 8, 6), trs(0, HEAD_TOP + 0.015, 0.14), { color: 0xf4f1ec, bone: B.head });
        b.add(new THREE.TorusGeometry(0.075, 0.02, 4, 8), trs(0, HEAD_TOP - 0.035, 0.115, Math.PI / 2 - 0.75, 0, 0), { color: c.outfit, bone: B.head, outline: 0.5 });
      }
      // round glasses
      if (hat !== 'shades') {
        const rim = 0x6a5a48;
        const pts: THREE.Vector3[] = [];
        for (const sgn of [1, -1]) {
          const gp = headPoint(sgn * 23, 3.5, 1.05);
          const gn = headNormal(sgn * 23, 3.5);
          b.add(new THREE.TorusGeometry(0.082, 0.0115, 4, 14), alongZ(gp, gn), { color: rim, bone: B.head, outline: 0.45 });
          pts.push(headPoint(sgn * 9.5, 4.5, 1.07));
        }
        b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([pts[0], headPoint(0, 6.5, 1.085), pts[1]]), 3, 0.0105, 4, false), null, { color: rim, bone: B.head, outline: 0 });
      }
      break;
    }
  }
  addHat(b, hat, classId, q);
  const g = b.build(true);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 1.9);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-1.2, -0.4, -1.2), new THREE.Vector3(1.2, 2.2, 1.2));
  g.userData.tris = b.triangleCount;
  return g;
}

const geoCache = new Map<string, THREE.BufferGeometry>();

/** Cached merged skinned geometry of a cat. Do not dispose (shared between cats). */
export function getCatGeometry(classId: ClassId, hat: HatId, quality: Quality): THREE.BufferGeometry {
  const key = `${classId}|${hat}|${quality}`;
  let g = geoCache.get(key);
  if (!g) {
    g = buildCat(classId, hat, quality);
    geoCache.set(key, g);
  }
  return g;
}
