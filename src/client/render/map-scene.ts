/**
 * Kici-Shooter 67 - map renderer: turns a MapDef into a picture-book diorama.
 *
 *  - solids: box / ramp / cyl geometry in world space, world-space UVs, painterly vertex colours,
 *    merged into ONE mesh per surface style (plus a second one for the non shadow casting shell)
 *  - labels: toy block letters, book titles, cardboard stamps as decal quads from one atlas
 *  - ink outlines: one merged inverted hull (medium / high quality)
 *  - lights + shadow map from MapTheme, sky dome with hand-drawn backdrop art
 *  - jump pads (instanced, springy), teleporter portals, hazard sheets
 *  - decor from ./decor: static props are baked per material, animated ones are updated
 */
import * as THREE from 'three';
import type { MapDef, MapTheme, RampDir, Solid } from '../../shared/types';
import type { IMapScene, Quality } from '../contracts';
import { INK, PALETTE, releaseOutlines, toonMaterial } from './toon';
import { LabelAtlas, createSkyArt, getSurface, paintChevrons, paintGlow, paintHeat, paintSpiral, updateSurfaces } from './surfaces';
import type { LabelKind, SkyArt, SurfaceInfo, SurfaceKey } from './surfaces';
import { createDecor } from './decor';
import type { DecorInstance } from './decor';
import { bakeStatic, disposeBaked } from './bake';
import { xmasActive } from '../../shared/xmas';
import { buildXmasScene, xmasDecor } from './xmas-scene';

type N3 = [number, number, number];
type Arr = ArrayLike<number>;

/** three.js lights are physically scaled (albedo / PI); this brings a sunlit pastel back to its swatch colour. */
const LIGHT_GAIN = 1.2;
const HULL = 0.035;
const LABEL_LIFT = 0.012;
const CREAM = 0xfffaf0;
const PAGE_COLOR = 0xfff3df;
const PAD_BASE_H = 0.1;
const TWO_PI = Math.PI * 2;

const SURFACE_KEYS = new Set<string>(['plain', 'wood', 'toyblock', 'book', 'cardboard', 'fabric', 'tile', 'metal', 'grass', 'sand', 'plastic', 'glass', 'cheese', 'rainbow', 'moon', 'paper', 'brick', 'water']);

const ORDER = [0, 1, 2, 0, 2, 3];
const ORDER_FLIP = [0, 2, 1, 0, 3, 2];

// ---------------------------------------------------------------------------
// geometry batches
// ---------------------------------------------------------------------------

class Batch {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];

  constructor(readonly colorSize: 3 | 4 = 3, readonly posOnly = false) {}

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, c: Arr, co: number): void {
    this.pos.push(x, y, z);
    if (this.posOnly) return;
    this.nor.push(nx, ny, nz);
    this.uv.push(u, v);
    for (let k = 0; k < this.colorSize; k++) this.col.push(c[co + k]);
  }

  private emit(order: number[], p: Arr, n: Arr, uv: Arr, c: Arr): void {
    const perVert = n.length > 3;
    const cs = this.colorSize;
    for (const i of order) {
      const no = perVert ? i * 3 : 0;
      this.vert(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], n[no], n[no + 1], n[no + 2], uv[i * 2], uv[i * 2 + 1], c, i * cs);
    }
  }

  /** Quad from 4 corners in loop order. The winding is fixed so that the face looks along `n` (3 or 4 x 3 numbers). */
  quad(p: Arr, n: Arr, uv: Arr, c: Arr): void {
    const ax = p[3] - p[0], ay = p[4] - p[1], az = p[5] - p[2];
    const bx = p[9] - p[0], by = p[10] - p[1], bz = p[11] - p[2];
    const d = (ay * bz - az * by) * n[0] + (az * bx - ax * bz) * n[1] + (ax * by - ay * bx) * n[2];
    this.emit(d < 0 ? ORDER_FLIP : ORDER, p, n, uv, c);
  }

  tri(p: Arr, n: Arr, uv: Arr, c: Arr): void {
    const ax = p[3] - p[0], ay = p[4] - p[1], az = p[5] - p[2];
    const bx = p[6] - p[0], by = p[7] - p[1], bz = p[8] - p[2];
    const d = (ay * bz - az * by) * n[0] + (az * bx - ax * bz) * n[1] + (ax * by - ay * bx) * n[2];
    this.emit(d < 0 ? TRI_FLIP : TRI, p, n, uv, c);
  }

  build(): THREE.BufferGeometry | null {
    if (this.pos.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    if (!this.posOnly) {
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, this.colorSize));
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}
const TRI = [0, 1, 2];
const TRI_FLIP = [0, 2, 1];

const _color = new THREE.Color();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m3 = new THREE.Matrix3();

function hash01(x: number, y: number, z: number, k: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + k * 4.581) * 43758.5453;
  return s - Math.floor(s);
}
/** sRGB hex -> linear rgb triple (vertex colours live in the linear working space). */
function lin(hex: number, k = 1): N3 {
  _color.setHex(hex);
  return [_color.r * k, _color.g * k, _color.b * k];
}
function luma(hex: number): number {
  return (((hex >> 16) & 255) * 0.299 + ((hex >> 8) & 255) * 0.587 + (hex & 255) * 0.114) / 255;
}
function mixHex(a: number, b: number, t: number): number {
  const r = Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t);
  const g = Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t);
  const bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
  return (r << 16) | (g << 8) | bl;
}
const mul = (c: N3, k: number): N3 => [c[0] * k, c[1] * k, c[2] * k];
/** Vertex colours of a quad whose first two corners are the low edge. */
const c4 = (lo: Arr, hi: Arr): number[] => [lo[0], lo[1], lo[2], lo[0], lo[1], lo[2], hi[0], hi[1], hi[2], hi[0], hi[1], hi[2]];
const cross = (a: Arr, b: Arr): N3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Rectangle centred at c spanning +-hu along U and +-hv along V (U x V = N). World-space UVs. */
function rectFace(b: Batch, cx: number, cy: number, cz: number, U: Arr, V: Arr, N: Arr, hu: number, hv: number, su: number, sv: number, swap: boolean, lo: Arr, hi: Arr): void {
  const p: number[] = [];
  const uv: number[] = [];
  for (let i = 0; i < 4; i++) {
    const a = i === 1 || i === 2 ? hu : -hu;
    const c = i >= 2 ? hv : -hv;
    const x = cx + U[0] * a + V[0] * c;
    const y = cy + U[1] * a + V[1] * c;
    const z = cz + U[2] * a + V[2] * c;
    p.push(x, y, z);
    const tu = x * U[0] + y * U[1] + z * U[2];
    const tv = x * V[0] + y * V[1] + z * V[2];
    if (swap) uv.push(tv * su, tu * sv);
    else uv.push(tu * su, tv * sv);
  }
  b.quad(p, N, uv, c4(lo, hi));
}

interface FaceDef {
  n: N3;
  u: N3;
  v: N3;
  ax: number;
  ua: number;
  va: number;
  shade: number;
}
/** Box faces: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z. */
const FACES: FaceDef[] = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0], ax: 0, ua: 2, va: 1, shade: 0.96 },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], ax: 0, ua: 2, va: 1, shade: 0.94 },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], ax: 1, ua: 0, va: 2, shade: 1.03 },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], ax: 1, ua: 0, va: 2, shade: 0.8 },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], ax: 2, ua: 0, va: 1, shade: 0.9 },
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0], ax: 2, ua: 0, va: 1, shade: 0.88 },
];

function boxFace(b: Batch, mn: Arr, mx: Arr, f: number, su: number, sv: number, swap: boolean, lo: Arr, hi: Arr): void {
  const F = FACES[f];
  const c = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
  c[F.ax] = F.n[F.ax] > 0 ? mx[F.ax] : mn[F.ax];
  rectFace(b, c[0], c[1], c[2], F.u, F.v, F.n, (mx[F.ua] - mn[F.ua]) / 2, (mx[F.va] - mn[F.va]) / 2, su, sv, swap, lo, hi);
}

/** Wedge: the top rises towards `dir`. */
function rampFaces(b: Batch, mn: Arr, mx: Arr, dir: RampDir, su: number, sv: number, col: N3, grad: number, skipBottom: boolean, skipBack: boolean): void {
  const alongX = dir[0] === 'x';
  const sg = dir[1] === '+' ? 1 : -1;
  const y0 = mn[1];
  const y1 = mx[1];
  const a0 = alongX ? mn[0] : mn[2];
  const a1 = alongX ? mx[0] : mx[2];
  const aLo = sg > 0 ? a0 : a1;
  const aHi = sg > 0 ? a1 : a0;
  const w0 = alongX ? mn[2] : mn[0];
  const w1 = alongX ? mx[2] : mx[0];
  const P = (a: number, y: number, w: number): N3 => (alongX ? [a, y, w] : [w, y, a]);
  const run = Math.abs(aHi - aLo);
  const rise = y1 - y0;
  const len = Math.hypot(run, rise) || 1;
  const nA = (-rise / len) * sg;
  const nS: N3 = alongX ? [nA, run / len, 0] : [0, run / len, nA];
  const top = mul(col, 1.0);
  const v0 = aLo * sg * sv;
  b.quad([...P(aLo, y0, w0), ...P(aLo, y0, w1), ...P(aHi, y1, w1), ...P(aHi, y1, w0)], nS, [w0 * su, v0, w1 * su, v0, w1 * su, v0 + len * sv, w0 * su, v0 + len * sv], c4(top, top));
  if (!skipBack) {
    const hi = mul(col, alongX ? 0.95 : 0.89);
    b.quad([...P(aHi, y0, w0), ...P(aHi, y0, w1), ...P(aHi, y1, w1), ...P(aHi, y1, w0)], alongX ? [sg, 0, 0] : [0, 0, sg], [w0 * su, y0 * sv, w1 * su, y0 * sv, w1 * su, y1 * sv, w0 * su, y1 * sv], c4(mul(hi, grad), hi));
  }
  for (let k = 0; k < 2; k++) {
    const w = k === 0 ? w0 : w1;
    const s = k === 0 ? -1 : 1;
    const hi = mul(col, alongX ? 0.89 : 0.95);
    const lo = mul(hi, grad);
    b.tri([...P(aLo, y0, w), ...P(aHi, y0, w), ...P(aHi, y1, w)], alongX ? [0, 0, s] : [s, 0, 0], [aLo * su, y0 * sv, aHi * su, y0 * sv, aHi * su, y1 * sv], [...lo, ...lo, ...hi]);
  }
  if (!skipBottom) {
    const bt = mul(col, 0.8);
    const q = [P(aLo, y0, w0), P(aHi, y0, w0), P(aHi, y0, w1), P(aLo, y0, w1)];
    const uv: number[] = [];
    for (const c of q) uv.push(c[0] * su, c[2] * sv);
    b.quad([...q[0], ...q[1], ...q[2], ...q[3]], [0, -1, 0], uv, c4(bt, bt));
  }
}

/** Vertical cylinder inscribed in the footprint. */
function cylFaces(b: Batch, mn: Arr, mx: Arr, su: number, sv: number, col: N3, grad: number, skipTop: boolean, skipBottom: boolean, seg: number): void {
  const cx = (mn[0] + mx[0]) / 2;
  const cz = (mn[2] + mx[2]) / 2;
  const r = (mx[0] - mn[0]) / 2;
  const y0 = mn[1];
  const y1 = mx[1];
  const hi = mul(col, 0.94);
  const lo = mul(hi, grad);
  const top = mul(col, 1.03);
  const bot = mul(col, 0.8);
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * TWO_PI;
    const a1 = ((i + 1) / seg) * TWO_PI;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const x0 = cx + c0 * r, z0 = cz + s0 * r;
    const x1 = cx + c1 * r, z1 = cz + s1 * r;
    const u0 = a0 * r * su;
    const u1 = a1 * r * su;
    b.quad([x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y1, z0], [c0, 0, s0, c1, 0, s1, c1, 0, s1, c0, 0, s0], [u0, y0 * sv, u1, y0 * sv, u1, y1 * sv, u0, y1 * sv], c4(lo, hi));
    if (!skipTop) b.tri([cx, y1, cz, x0, y1, z0, x1, y1, z1], [0, 1, 0], [cx * su, cz * sv, x0 * su, z0 * sv, x1 * su, z1 * sv], [...top, ...top, ...top]);
    if (!skipBottom) b.tri([cx, y0, cz, x0, y0, z0, x1, y0, z1], [0, -1, 0], [cx * su, cz * sv, x0 * su, z0 * sv, x1 * su, z1 * sv], [...bot, ...bot, ...bot]);
  }
}

/** Appends any BufferGeometry (transformed by m) with a flat vertex colour. `push` moves vertices along their normals first. */
function appendGeometry(b: Batch, g: THREE.BufferGeometry, m: THREE.Matrix4, col: Arr, uvScale: number, push = 0): void {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  const idx = g.getIndex();
  _m3.getNormalMatrix(m);
  const n = idx ? idx.count : pos.count;
  for (let i = 0; i < n; i++) {
    const vi = idx ? idx.getX(i) : i;
    _n.fromBufferAttribute(nor, vi);
    _v.fromBufferAttribute(pos, vi);
    if (push) _v.addScaledVector(_n, push);
    _v.applyMatrix4(m);
    _n.applyMatrix3(_m3).normalize();
    b.vert(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, uv ? uv.getX(vi) * uvScale : 0, uv ? uv.getY(vi) * uvScale : 0, col, 0);
  }
}

// ---------------------------------------------------------------------------
// solids -> batches, labels, hull
// ---------------------------------------------------------------------------

interface StyleBatch {
  batch: Batch;
  key: SurfaceKey;
  cast: boolean;
  info: SurfaceInfo;
}

interface PendingLabel {
  handle: number;
  c: N3;
  U: N3;
  V: N3;
  N: N3;
  w: number;
  h: number;
  col: N3;
}

/** Floors, walls, hedges: too big to outline and they must not shade the whole arena. */
function isShell(dx: number, dy: number, dz: number): boolean {
  const big = (dx >= 30 ? 1 : 0) + (dy >= 30 ? 1 : 0) + (dz >= 30 ? 1 : 0);
  return big >= 2 || Math.max(dx, dz) >= 40;
}

class SolidBuilder {
  readonly batches = new Map<string, StyleBatch>();
  readonly hull = new Batch(3, true);
  readonly labels = new Batch(3);
  readonly atlas: LabelAtlas;
  private readonly pending: PendingLabel[] = [];
  private readonly occ: (Solid | null)[];
  private readonly seg: number;

  constructor(solids: Solid[], private readonly outlines: boolean, quality: Quality) {
    this.atlas = new LabelAtlas(1024);
    this.seg = quality === 'low' ? 14 : 20;
    this.occ = solids.map((s) => (s.invisible || s.shape !== 'box' || s.style === 'glass' || s.style === 'water' ? null : s));
  }

  styleBatch(key: SurfaceKey, cast: boolean): StyleBatch {
    const id = `${key}|${cast ? 1 : 0}`;
    let sb = this.batches.get(id);
    if (!sb) {
      sb = { batch: new Batch(3), key, cast, info: getSurface(key) };
      this.batches.set(id, sb);
    }
    return sb;
  }

  /** True when face f of the AABB is completely covered by another opaque box. */
  private hidden(self: number, mn: Arr, mx: Arr, f: number): boolean {
    const ax = f >> 1;
    const sg = (f & 1) === 0 ? 1 : -1;
    const probe = (sg > 0 ? mx[ax] : mn[ax]) + sg * 0.002;
    const b1 = (ax + 1) % 3;
    const b2 = (ax + 2) % 3;
    const e = 1e-4;
    const occ = this.occ;
    for (let i = 0; i < occ.length; i++) {
      const o = occ[i];
      if (!o || i === self) continue;
      if (o.min[ax] > probe || o.max[ax] < probe) continue;
      if (o.min[b1] > mn[b1] + e || o.max[b1] < mx[b1] - e) continue;
      if (o.min[b2] > mn[b2] + e || o.max[b2] < mx[b2] - e) continue;
      return true;
    }
    return false;
  }

  private label(kind: LabelKind, text: string, aspect: number, c: N3, U: N3, V: N3, N: N3, fit: (a: number) => [number, number], col: N3, rot = 0): void {
    const handle = this.atlas.request(kind, text, aspect);
    const [w, h] = fit(this.atlas.aspect(handle));
    if (!(w > 0.05 && h > 0.05)) return;
    let u = U;
    let v = V;
    if (rot) {
      const cs = Math.cos(rot);
      const sn = Math.sin(rot);
      u = [U[0] * cs + V[0] * sn, U[1] * cs + V[1] * sn, U[2] * cs + V[2] * sn];
      v = [V[0] * cs - U[0] * sn, V[1] * cs - U[1] * sn, V[2] * cs - U[2] * sn];
    }
    this.pending.push({ handle, c, U: u, V: v, N, w, h, col });
  }

  /** Adds one solid. `idx` = index into the map's solid list (-1 for extra props such as pad bases). */
  add(s: Solid, idx: number): void {
    if (s.invisible) return;
    const mn = s.min;
    const mx = s.max;
    const d: N3 = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
    if (!(d[0] > 1e-4 && d[1] > 1e-4 && d[2] > 1e-4)) return;
    const style: SurfaceKey = SURFACE_KEYS.has(s.style) ? s.style : 'plain';
    const shell = isShell(d[0], d[1], d[2]);
    const info = getSurface(style);
    const cast = !shell && !info.translucent;
    const sb = this.styleBatch(style, cast);
    const b = sb.batch;
    const { su, sv } = info;

    // painterly colour: tiny per-solid hue / lightness jitter so big groups of blocks are not flat
    _color.setHex(s.color);
    if (!info.translucent) _color.offsetHSL((hash01(mn[0], mn[1], mn[2], 1) - 0.5) * 0.012, 0, (hash01(mn[0], mn[1], mn[2], 2) - 0.5) * 0.045);
    const base: N3 = [_color.r * info.gain, _color.g * info.gain, _color.b * info.gain];
    // cheap grounding: the foot of tall solids is a little darker
    const grad = d[1] >= 0.8 && !info.translucent ? 0.86 : 1;
    const cx = (mn[0] + mx[0]) / 2;
    const cy = (mn[1] + mx[1]) / 2;
    const cz = (mn[2] + mx[2]) / 2;

    if (s.shape === 'box') {
      const hid: boolean[] = [];
      for (let f = 0; f < 6; f++) hid.push(this.hidden(idx, mn, mx, f));
      const faceCentre = (f: number): N3 => {
        const c: N3 = [cx, cy, cz];
        const F = FACES[f];
        c[F.ax] = F.n[F.ax] > 0 ? mx[F.ax] : mn[F.ax];
        return c;
      };
      if (style === 'book') {
        // thickness axis t (covers), long axis L (the spine runs along it), spine on a face across S
        let t = 0;
        if (d[1] <= d[t]) t = 1;
        if (d[2] < d[t]) t = 2;
        const rest = [0, 1, 2].filter((a) => a !== t);
        const L = d[rest[0]] >= d[rest[1]] ? rest[0] : rest[1];
        const S = L === rest[0] ? rest[1] : rest[0];
        let spine = S * 2 + (S === 1 || hash01(mn[0], mn[1], mn[2], 3) > 0.5 ? 0 : 1);
        if (hid[spine] && !hid[spine ^ 1]) spine ^= 1;
        const pages = this.styleBatch('pages', cast);
        const pageCol = lin(PAGE_COLOR, pages.info.gain);
        for (let f = 0; f < 6; f++) {
          if (hid[f]) continue;
          const F = FACES[f];
          const side = F.ax !== 1;
          if (F.ax === t || f === spine) {
            const hi = mul(base, F.shade);
            boxFace(b, mn, mx, f, su, sv, false, side ? mul(hi, grad) : hi, hi);
          } else {
            const hi = mul(pageCol, F.shade);
            boxFace(pages.batch, mn, mx, f, pages.info.su, pages.info.sv, F.ua === t, side ? mul(hi, grad) : hi, hi);
          }
        }
        if (s.label) {
          const ink = lin(luma(s.color) > 0.7 ? mixHex(s.color, INK, 0.72) : CREAM);
          if (!hid[spine]) {
            const N = FACES[spine].n;
            let U: N3 = [0, 0, 0];
            U[L] = L === 1 ? -1 : 1;
            let V = cross(N, U);
            if (L !== 1 && S !== 1 && V[1] < 0) {
              U = mul(U, -1);
              V = mul(V, -1);
            }
            this.label('spine', s.label, 4, faceCentre(spine), U, V, N, (a) => {
              let h = 0.7 * d[t];
              let w = h * a;
              const maxW = 0.86 * d[L];
              if (w > maxW) {
                w = maxW;
                h = w / a;
              }
              return [w, h];
            }, ink);
          }
          const covers = t === 1 ? [2] : [t * 2, t * 2 + 1];
          for (const f of covers) {
            if (hid[f]) continue;
            const F = FACES[f];
            const du = d[F.ua];
            const dv = d[F.va];
            if (Math.min(du, dv) < 0.6) continue;
            this.label('cover', s.label, du / dv, faceCentre(f), F.u, F.v, F.n, (a) => {
              const w = Math.min(0.8 * du, 0.8 * dv * a);
              return [w, w / a];
            }, ink);
          }
        }
      } else {
        for (let f = 0; f < 6; f++) {
          if (hid[f]) continue;
          const F = FACES[f];
          // the walls of the arena are the backdrop of the page: keep them light even though the sun never reaches them
          const hi = mul(base, F.ax !== 1 && shell ? F.shade * 1.16 : F.shade);
          boxFace(b, mn, mx, f, su, sv, false, F.ax !== 1 ? mul(hi, grad) : hi, hi);
        }
        if (s.label) this.boxLabels(s, style, d, hid, faceCentre);
      }
      if (this.outlines && !shell && !info.translucent) {
        const g = HULL;
        const hn = [mn[0] - g, mn[1] - g, mn[2] - g];
        const hx = [mx[0] + g, mx[1] + g, mx[2] + g];
        for (let f = 0; f < 6; f++) boxFace(this.hull, hn, hx, f, 0, 0, false, base, base);
      }
    } else if (s.shape === 'ramp') {
      const backFace = (s.dir[0] === 'x' ? 0 : 4) + (s.dir[1] === '+' ? 0 : 1);
      rampFaces(b, mn, mx, s.dir, su, sv, base, grad, this.hidden(idx, mn, mx, 3), this.hidden(idx, mn, mx, backFace));
      if (this.outlines && !shell && !info.translucent) {
        const g = HULL;
        rampFaces(this.hull, [mn[0] - g, mn[1] - g, mn[2] - g], [mx[0] + g, mx[1] + g, mx[2] + g], s.dir, 0, 0, base, 1, false, false);
      }
    } else {
      const hidTop = this.hidden(idx, mn, mx, 2);
      cylFaces(b, mn, mx, su, sv, base, grad, hidTop, this.hidden(idx, mn, mx, 3), this.seg);
      if (s.label && !hidTop) {
        const r = d[0] / 2;
        const kind: LabelKind = style === 'toyblock' ? 'block' : 'plain';
        this.label(kind, s.label, 1, [cx, mx[1], cz], FACES[2].u, FACES[2].v, FACES[2].n, (a) => {
          const w = Math.min(1.25 * r, 1.25 * r * a);
          return [w, w / a];
        }, this.labelInk(s.color, style));
      }
      if (this.outlines && !shell && !info.translucent) {
        const g = HULL;
        cylFaces(this.hull, [mn[0] - g, mn[1] - g, mn[2] - g], [mx[0] + g, mx[1] + g, mx[2] + g], 0, 0, base, 1, false, false, this.seg);
      }
    }
  }

  private labelInk(color: number, style: SurfaceKey): N3 {
    const l = luma(color);
    if (style === 'toyblock') return lin(l > 0.74 ? mixHex(color, INK, 0.6) : CREAM);
    if (style === 'cardboard') return lin(l < 0.35 ? CREAM : 0xa63a32);
    return lin(l < 0.4 ? CREAM : INK);
  }

  private boxLabels(s: Solid, style: SurfaceKey, d: N3, hid: boolean[], faceCentre: (f: number) => N3): void {
    const text = s.label ?? '';
    const ink = this.labelInk(s.color, style);
    const mn = s.min;
    if (style === 'toyblock') {
      for (const f of [0, 1, 4, 5, 2]) {
        if (hid[f]) continue;
        const F = FACES[f];
        const du = d[F.ua];
        const dv = d[F.va];
        this.label('block', text, 1, faceCentre(f), F.u, F.v, F.n, (a) => {
          let h = 0.64 * Math.min(du, dv);
          let w = h * a;
          if (w > 0.84 * du) {
            w = 0.84 * du;
            h = w / a;
          }
          return [w, h];
        }, ink);
      }
      return;
    }
    const stamp = style === 'cardboard';
    const faces = d[0] >= d[2] ? [4, 5] : [0, 1];
    for (const f of faces) {
      if (hid[f]) continue;
      const F = FACES[f];
      const du = d[F.ua];
      const dv = d[F.va];
      if (dv < 0.25 || du < 0.4) continue;
      const c = faceCentre(f);
      let rot = 0;
      if (stamp) {
        rot = (hash01(mn[0], mn[1], mn[2], 10 + f) - 0.5) * 0.2;
        const ou = (hash01(mn[0], mn[1], mn[2], 20 + f) - 0.5) * 0.1 * du;
        const ov = (hash01(mn[0], mn[1], mn[2], 30 + f) - 0.5) * 0.1 * dv;
        for (let k = 0; k < 3; k++) c[k] += F.u[k] * ou + F.v[k] * ov;
      }
      this.label(stamp ? 'stamp' : 'plain', text, du / dv, c, F.u, F.v, F.n, (a) => {
        let w = (stamp ? 0.62 : 0.74) * du;
        let h = w / a;
        const maxH = (stamp ? 0.46 : 0.7) * dv;
        if (h > maxH) {
          h = maxH;
          w = h * a;
        }
        return [w, h];
      }, ink, rot);
    }
  }

  /** Packs the atlas and emits the decal quads. Call once after all solids. */
  finishLabels(): void {
    if (this.pending.length === 0) return;
    this.atlas.pack();
    const r = [0, 0, 0, 0];
    for (const l of this.pending) {
      this.atlas.uv(l.handle, r);
      const p: number[] = [];
      for (let i = 0; i < 4; i++) {
        const a = (i === 1 || i === 2 ? 0.5 : -0.5) * l.w;
        const c = (i >= 2 ? 0.5 : -0.5) * l.h;
        for (let k = 0; k < 3; k++) p.push(l.c[k] + l.U[k] * a + l.V[k] * c + l.N[k] * LABEL_LIFT);
      }
      this.labels.quad(p, l.N, [r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]], c4(l.col, l.col));
    }
  }
}

// ---------------------------------------------------------------------------
// sky
// ---------------------------------------------------------------------------

const SKY_VERT = /* glsl */ `
  varying vec2 vSky;
  void main() {
    vSky = vec2(1.0 - uv.x, (uv.y - 0.5) * 3.14159265);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }`;
const SKY_FRAG = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uBottom;
  uniform vec3 uLow;
  uniform sampler2D uPattern;
  uniform float uPatRepeat;
  uniform float uPatStrength;
  uniform vec2 uPatFade;
  uniform sampler2D uBand;
  uniform float uBandRepeat;
  uniform float uBandOn;
  uniform vec2 uBandEl;
  varying vec2 vSky;
  void main() {
    float el = vSky.y;
    float t = clamp(el / 1.5708, 0.0, 1.0);
    vec3 col = mix(uBottom, uTop, pow(t, 0.75));
    float tile = 6.2831853 / uPatRepeat;
    vec4 pat = texture2D(uPattern, vec2(vSky.x * uPatRepeat, el / tile));
    float fade = (1.0 - smoothstep(uPatFade.x, uPatFade.y, el)) * uPatStrength * step(0.0, el);
    col = mix(col, pat.rgb, pat.a * fade);
    col = mix(uLow, col, smoothstep(-0.05, 0.0, el));
    float bv = (el - uBandEl.x) / (uBandEl.y - uBandEl.x);
    vec4 bd = texture2D(uBand, vec2(vSky.x * uBandRepeat, clamp(bv, 0.004, 0.996)));
    col = mix(col, bd.rgb, bd.a * uBandOn * step(0.0, bv) * step(bv, 1.0));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const SPRITE_VERT = /* glsl */ `
  attribute vec4 aDir;
  attribute vec2 aAlpha;
  uniform float uTime;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    float az = aDir.x + aDir.z * uTime;
    float el = aDir.y;
    vec3 d = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az));
    vec3 right = vec3(-sin(az), 0.0, cos(az));
    vec3 up = vec3(-sin(el) * cos(az), cos(el), -sin(el) * sin(az));
    vec3 p = (d + right * position.x + up * position.y) * 10.0;
    vUv = uv;
    float tw = aDir.w > 0.0 ? 0.68 + 0.32 * sin(uTime * aDir.w + aAlpha.y) : 1.0;
    vAlpha = aAlpha.x * tw;
    vec4 q = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    gl_Position = q.xyww;
  }`;
const SPRITE_FRAG = /* glsl */ `
  uniform sampler2D uAtlas;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    vec4 c = texture2D(uAtlas, vUv);
    gl_FragColor = vec4(c.rgb, c.a * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

function buildSky(theme: MapTheme, art: SkyArt, low: boolean, geos: THREE.BufferGeometry[], mats: THREE.Material[]): { root: THREE.Group; time: { value: number } } {
  const root = new THREE.Group();
  root.name = 'sky';
  const time = { value: 0 };
  const domeGeo = new THREE.SphereGeometry(10, low ? 24 : 40, low ? 12 : 20);
  const domeMat = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color(theme.skyTop) },
      uBottom: { value: new THREE.Color(theme.skyBottom) },
      uLow: { value: new THREE.Color(art.low) },
      uPattern: { value: art.pattern },
      uPatRepeat: { value: art.patRepeat },
      uPatStrength: { value: art.patStrength },
      uPatFade: { value: new THREE.Vector2(art.patFade[0], art.patFade[1]) },
      uBand: { value: art.band ?? art.pattern },
      uBandRepeat: { value: art.bandRepeat },
      uBandOn: { value: art.band ? 1 : 0 },
      uBandEl: { value: new THREE.Vector2(art.bandEl[0], art.bandEl[1]) },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.frustumCulled = false;
  dome.renderOrder = 1000; // after the opaque world: only the visible sky pixels are shaded
  dome.matrixAutoUpdate = false;
  root.add(dome);
  geos.push(domeGeo);
  mats.push(domeMat);

  if (art.atlas && art.sprites.length > 0) {
    const n = art.sprites.length;
    const pos = new Float32Array(n * 12);
    const uv = new Float32Array(n * 8);
    const dir = new Float32Array(n * 16);
    const alpha = new Float32Array(n * 8);
    const index: number[] = [];
    for (let i = 0; i < n; i++) {
      const s = art.sprites[i];
      const [rx, ry, rw, rh] = s.rect;
      const hh = s.size / 2;
      const hw = (s.size * rw) / rh / 2;
      const u0 = rx / 512, u1 = (rx + rw) / 512;
      const v1 = 1 - ry / 512, v0 = 1 - (ry + rh) / 512;
      const corners = [-hw, -hh, u0, v0, hw, -hh, u1, v0, hw, hh, u1, v1, -hw, hh, u0, v1];
      for (let k = 0; k < 4; k++) {
        pos[i * 12 + k * 3] = corners[k * 4];
        pos[i * 12 + k * 3 + 1] = corners[k * 4 + 1];
        uv[i * 8 + k * 2] = corners[k * 4 + 2];
        uv[i * 8 + k * 2 + 1] = corners[k * 4 + 3];
        dir.set([s.az, s.el, s.drift, s.twinkle], i * 16 + k * 4);
        alpha[i * 8 + k * 2] = s.alpha;
        alpha[i * 8 + k * 2 + 1] = i * 2.399;
      }
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aDir', new THREE.BufferAttribute(dir, 4));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 2));
    g.setIndex(index);
    const m = new THREE.ShaderMaterial({
      uniforms: { uAtlas: { value: art.atlas }, uTime: time },
      vertexShader: SPRITE_VERT,
      fragmentShader: SPRITE_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = -10; // first of the transparent pass, right on top of the dome
    mesh.matrixAutoUpdate = false;
    root.add(mesh);
    geos.push(g);
    mats.push(m);
  }
  return { root, time };
}

// ---------------------------------------------------------------------------
// jump pad cap
// ---------------------------------------------------------------------------

/** Striped trampoline cap, unit radius, sitting on y = 0. */
function padCapGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.72, 0.0),
    new THREE.Vector2(0.97, 0.03),
    new THREE.Vector2(1.03, 0.1),
    new THREE.Vector2(0.99, 0.18),
    new THREE.Vector2(0.84, 0.235),
    new THREE.Vector2(0.5, 0.262),
    new THREE.Vector2(0.001, 0.27),
  ];
  const lathe = new THREE.LatheGeometry(pts, 24);
  const g = lathe.toNonIndexed();
  lathe.dispose();
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const red = lin(PALETTE.red);
  const cream = lin(CREAM);
  const yellow = lin(PALETTE.yellow);
  const rim = lin(0xb9302c);
  for (let t = 0; t < pos.count; t += 3) {
    const mx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3;
    const my = (pos.getY(t) + pos.getY(t + 1) + pos.getY(t + 2)) / 3;
    const mz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
    const r = Math.hypot(mx, mz);
    const sector = Math.floor(((Math.atan2(mz, mx) + Math.PI) / TWO_PI) * 8 + 1e-4) % 2;
    const c = my < 0.07 ? rim : r < 0.34 ? yellow : sector === 0 ? red : cream;
    for (let k = 0; k < 3; k++) col.set(c, (t + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function pushedCopy(src: THREE.BufferGeometry, push: number): THREE.BufferGeometry {
  const pos = src.getAttribute('position');
  const nor = src.getAttribute('normal');
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    out[i * 3] = pos.getX(i) + nor.getX(i) * push;
    out[i * 3 + 1] = pos.getY(i) + nor.getY(i) * push;
    out[i * 3 + 2] = pos.getZ(i) + nor.getZ(i) * push;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  return g;
}

// ---------------------------------------------------------------------------
// buildMapScene
// ---------------------------------------------------------------------------

const TELE_COLORS = [PALETTE.purple, PALETTE.teal, PALETTE.pink, PALETTE.orange, PALETTE.blue, PALETTE.green];
const _mat = new THREE.Matrix4();
let decorWarned = false;

export function buildMapScene(map: MapDef, quality: Quality): IMapScene {
  const theme = map.theme;
  const low = quality === 'low';
  const shadows = !low;
  const group = new THREE.Group();
  group.name = `map:${map.id}`;
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const builder = new SolidBuilder(map.solids, !low, quality);
  map.solids.forEach((s, i) => builder.add(s, i));

  const bMin = map.bounds.min;
  const bMax = map.bounds.max;
  const midX = (bMin[0] + bMax[0]) / 2;
  const midZ = (bMin[2] + bMax[2]) / 2;

  // --- jump pads: static base + instanced springy cap + scrolling chevrons -----------------------
  const pads = map.jumpPads;
  const nPads = pads.length;
  const padT = new Float32Array(nPads).fill(99);
  let caps: THREE.InstancedMesh | null = null;
  let chevTex: THREE.Texture | null = null;
  if (nPads > 0) {
    const chev = new Batch(4);
    for (const p of pads) {
      const r = Math.max(0.3, p.radius);
      builder.add({ shape: 'cyl', min: [p.pos[0] - r * 1.08, p.pos[1], p.pos[2] - r * 1.08], max: [p.pos[0] + r * 1.08, p.pos[1] + PAD_BASE_H, p.pos[2] + r * 1.08], style: 'plain', color: 0x6f6688 }, -1);
      // arrows fly off along the launch direction
      const vl = Math.hypot(p.vel[0], p.vel[1], p.vel[2]) || 1;
      const dir: N3 = [p.vel[0] / vl, Math.max(0.35, p.vel[1] / vl), p.vel[2] / vl];
      const dl = Math.hypot(dir[0], dir[1], dir[2]);
      for (let k = 0; k < 3; k++) dir[k] /= dl;
      let s1 = cross(dir, [0, 1, 0]);
      let sl = Math.hypot(s1[0], s1[1], s1[2]);
      if (sl < 0.05) {
        s1 = [1, 0, 0];
        sl = 1;
      }
      s1 = mul(s1, 1 / sl);
      const s2 = cross(dir, s1);
      const hw = 0.62 * r;
      const len = 1.9;
      const bx = p.pos[0], by = p.pos[1] + 0.5, bz = p.pos[2];
      const tint = [1, 0.97, 0.78];
      const cols = [...tint, 1, ...tint, 1, ...tint, 0.12, ...tint, 0.12];
      for (const s of [s1, s2]) {
        const q: number[] = [];
        for (let i = 0; i < 4; i++) {
          const a = i === 1 || i === 2 ? hw : -hw;
          const c = i >= 2 ? len : 0;
          q.push(bx + s[0] * a + dir[0] * c, by + s[1] * a + dir[1] * c, bz + s[2] * a + dir[2] * c);
        }
        chev.quad(q, cross(s, dir), [0, 0, 1, 0, 1, len / 0.85, 0, len / 0.85], cols);
      }
    }
    const capGeo = padCapGeometry();
    geos.push(capGeo);
    caps = new THREE.InstancedMesh(capGeo, toonMaterial(0xffffff, { vertexColors: true }), nPads);
    caps.frustumCulled = false;
    caps.receiveShadow = shadows;
    caps.castShadow = false;
    group.add(caps);
    if (!low) {
      const hullGeo = pushedCopy(capGeo, 0.035);
      geos.push(hullGeo);
      const hm = new THREE.MeshBasicMaterial({ color: theme.outline, side: THREE.BackSide });
      mats.push(hm);
      const capHull = new THREE.InstancedMesh(hullGeo, hm, nPads);
      capHull.instanceMatrix = caps.instanceMatrix;
      capHull.frustumCulled = false;
      capHull.name = 'outline';
      group.add(capHull);
    }
    chevTex = paintChevrons();
    texs.push(chevTex);
    const cg = chev.build();
    if (cg) {
      const cm = new THREE.MeshBasicMaterial({ map: chevTex, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(cg, cm);
      mesh.renderOrder = 5;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      geos.push(cg);
      mats.push(cm);
    }
  }
  const updatePads = (timeS: number, dtS: number): void => {
    if (!caps) return;
    for (let i = 0; i < nPads; i++) {
      const p = pads[i];
      const t = (padT[i] += dtS);
      let sy = 1 + 0.07 * Math.sin(timeS * 3.2 + i * 1.7);
      let sxz = 1;
      if (t < 1.4) {
        const k = Math.exp(-4.5 * t) * Math.cos(t * 17);
        sy -= 0.62 * k;
        sxz += 0.16 * k;
      }
      const r = Math.max(0.3, p.radius);
      _mat.makeScale(r * sxz, sy, r * sxz).setPosition(p.pos[0], p.pos[1] + PAD_BASE_H, p.pos[2]);
      caps.setMatrixAt(i, _mat);
    }
    caps.instanceMatrix.needsUpdate = true;
  };
  updatePads(0, 0);

  // --- teleporters: ring (static, in the plastic batch) + spinning spiral + additive glow --------
  const teles = map.teleporters;
  let spiralTex: THREE.Texture | null = null;
  let glowMat: THREE.MeshBasicMaterial | null = null;
  if (teles.length > 0) {
    const pair = new Array<number>(teles.length).fill(-1);
    let next = 0;
    for (let i = 0; i < teles.length; i++) {
      if (pair[i] >= 0) continue;
      pair[i] = next;
      let best = -1;
      let bd = 12 * 12;
      for (let j = 0; j < teles.length; j++) {
        if (j === i) continue;
        const dd = (teles[j].pos[0] - teles[i].dest[0]) ** 2 + (teles[j].pos[1] - teles[i].dest[1]) ** 2 + (teles[j].pos[2] - teles[i].dest[2]) ** 2;
        if (dd < bd) {
          bd = dd;
          best = j;
        }
      }
      if (best >= 0 && pair[best] < 0) pair[best] = next;
      next++;
    }
    const plastic = builder.styleBatch('plastic', true);
    const discs = new Batch(3);
    const glows = new Batch(3);
    const UV01 = [0, 0, 1, 0, 1, 1, 0, 1];
    teles.forEach((tp, i) => {
      const hex = TELE_COLORS[pair[i] % TELE_COLORS.length];
      const R = Math.max(0.75, tp.radius) * 1.12;
      const tube = 0.13;
      let fx = midX - tp.pos[0];
      let fz = midZ - tp.pos[2];
      const fl = Math.hypot(fx, fz);
      if (fl < 0.5) {
        fx = 0;
        fz = 1;
      } else {
        fx /= fl;
        fz /= fl;
      }
      const yaw = Math.atan2(fx, fz);
      const cy = tp.pos[1] + R + tube + 0.08;
      const ring = new THREE.TorusGeometry(R, tube, 10, 30);
      _mat.makeRotationY(yaw).setPosition(tp.pos[0], cy, tp.pos[2]);
      appendGeometry(plastic.batch, ring, _mat, lin(hex, plastic.info.gain), 0.5);
      if (!low) appendGeometry(builder.hull, ring, _mat, [0, 0, 0], 0, HULL);
      ring.dispose();
      const foot = new THREE.BoxGeometry(R * 1.3, 0.16, 0.5);
      _mat.makeRotationY(yaw).setPosition(tp.pos[0], tp.pos[1] + 0.08, tp.pos[2]);
      appendGeometry(plastic.batch, foot, _mat, lin(mixHex(hex, INK, 0.35), plastic.info.gain), 0.5);
      foot.dispose();
      const U: N3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
      const N: N3 = [fx, 0, fz];
      const quadAt = (b: Batch, r: number, col: N3, lift: number): void => {
        const q: number[] = [];
        for (let k = 0; k < 4; k++) {
          const a = k === 1 || k === 2 ? r : -r;
          const c = k >= 2 ? r : -r;
          q.push(tp.pos[0] + U[0] * a + N[0] * lift, cy + c, tp.pos[2] + U[2] * a + N[2] * lift);
        }
        b.quad(q, N, UV01, c4(col, col));
      };
      quadAt(discs, R * 0.98, lin(mixHex(hex, 0xffffff, 0.25)), 0);
      quadAt(glows, R * 2.1, lin(hex), 0);
    });
    spiralTex = paintSpiral();
    const glowTex = paintGlow();
    texs.push(spiralTex, glowTex);
    const gg = glows.build();
    if (gg) {
      glowMat = new THREE.MeshBasicMaterial({ map: glowTex, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, opacity: 0.5, fog: false });
      const mesh = new THREE.Mesh(gg, glowMat);
      mesh.renderOrder = 3;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      geos.push(gg);
      mats.push(glowMat);
    }
    const dg = discs.build();
    if (dg) {
      const dm = new THREE.MeshBasicMaterial({ map: spiralTex, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(dg, dm);
      mesh.renderOrder = 4;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      geos.push(dg);
      mats.push(dm);
    }
  }

  // --- hazards -------------------------------------------------------------------------------
  let heatTex: THREE.Texture | null = null;
  let heatMat: THREE.MeshBasicMaterial | null = null;
  const heat = new Batch(3);
  for (const hz of map.hazards) {
    const hx = (hz.max[0] - hz.min[0]) / 2;
    const hzz = (hz.max[2] - hz.min[2]) / 2;
    const cx = (hz.min[0] + hz.max[0]) / 2;
    const cz = (hz.min[2] + hz.max[2]) / 2;
    if (!(hx > 0 && hzz > 0)) continue;
    if (hz.kind === 'water') {
      const hasWater = map.solids.some((s) => s.style === 'water' && !s.invisible && s.min[0] < hz.max[0] && s.max[0] > hz.min[0] && s.min[2] < hz.max[2] && s.max[2] > hz.min[2] && s.min[1] < hz.max[1] + 0.5 && s.max[1] > hz.min[1] - 0.5);
      if (hasWater) continue;
      const w = builder.styleBatch('water', false);
      const col = lin(0x6ec6f2, w.info.gain);
      rectFace(w.batch, cx, hz.max[1] - 0.04, cz, FACES[2].u, FACES[2].v, FACES[2].n, hx, hzz, w.info.su, w.info.sv, false, col, col);
    } else if (hz.kind === 'hot') {
      // the plate lies on the highest surface under the zone
      let y = hz.min[1];
      for (const s of map.solids) {
        if (s.invisible || s.noCollide) continue;
        if (s.min[0] > cx || s.max[0] < cx || s.min[2] > cz || s.max[2] < cz) continue;
        if (s.max[1] > y && s.max[1] <= hz.max[1]) y = s.max[1];
      }
      const white: N3 = [1, 1, 1];
      rectFace(heat, cx, y + 0.025, cz, FACES[2].u, FACES[2].v, FACES[2].n, hx, hzz, 0.5, 0.5, false, white, white);
    }
  }
  const hg = heat.build();
  if (hg) {
    heatTex = paintHeat();
    texs.push(heatTex);
    heatMat = new THREE.MeshBasicMaterial({ map: heatTex, vertexColors: true, transparent: true, depthWrite: false, opacity: 0.9 });
    const mesh = new THREE.Mesh(hg, heatMat);
    mesh.renderOrder = 2;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    geos.push(hg);
    mats.push(heatMat);
  }

  // --- static world meshes ---------------------------------------------------------------------
  for (const sb of builder.batches.values()) {
    const g = sb.batch.build();
    if (!g) continue;
    const mesh = new THREE.Mesh(g, sb.info.material);
    mesh.name = `solids:${sb.key}`;
    mesh.castShadow = shadows && sb.cast;
    mesh.receiveShadow = shadows;
    mesh.matrixAutoUpdate = false;
    if (sb.info.translucent) mesh.renderOrder = 2;
    group.add(mesh);
    geos.push(g);
  }
  builder.finishLabels();
  const lg = builder.labels.build();
  const labelMat = lg ? builder.atlas.material() : null;
  if (lg && labelMat) {
    const mesh = new THREE.Mesh(lg, labelMat);
    mesh.name = 'labels';
    mesh.receiveShadow = shadows;
    mesh.renderOrder = 1;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    geos.push(lg);
  } else if (lg) lg.dispose();
  const hullGeo = builder.hull.build();
  if (hullGeo) {
    const hm = new THREE.MeshBasicMaterial({ color: theme.outline, side: THREE.BackSide });
    const mesh = new THREE.Mesh(hullGeo, hm);
    mesh.name = 'outline';
    mesh.raycast = () => {};
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    geos.push(hullGeo);
    mats.push(hm);
  }

  // --- lights --------------------------------------------------------------------------------
  const hemi = new THREE.HemisphereLight(theme.ambient, theme.ambientGround, theme.ambientIntensity * LIGHT_GAIN);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(theme.sunColor, theme.sunIntensity * LIGHT_GAIN);
  const box = new THREE.Box3();
  for (const s of map.solids) {
    if (s.invisible) continue;
    box.expandByPoint(_v.set(Math.max(s.min[0], bMin[0] - 2), Math.max(s.min[1], bMin[1] - 2), Math.max(s.min[2], bMin[2] - 2)));
    box.expandByPoint(_v.set(Math.min(s.max[0], bMax[0] + 2), Math.min(s.max[1], bMax[1] + 2), Math.min(s.max[2], bMax[2] + 2)));
  }
  if (box.isEmpty()) box.set(new THREE.Vector3(bMin[0], bMin[1], bMin[2]), new THREE.Vector3(bMax[0], bMax[1], bMax[2]));
  const centre = box.getCenter(new THREE.Vector3());
  const D = new THREE.Vector3(theme.sunDir[0], theme.sunDir[1], theme.sunDir[2]);
  if (D.lengthSq() < 1e-6) D.set(0.4, 1, 0.3);
  D.normalize();
  if (D.y < 0.2) D.setY(0.2).normalize();
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  const dist = radius + 12;
  sun.position.copy(centre).addScaledVector(D, dist);
  sun.target.position.copy(centre);
  group.add(sun, sun.target);
  if (shadows) {
    sun.castShadow = true;
    const size = quality === 'high' ? 2048 : 1024;
    sun.shadow.mapSize.set(size, size);
    // fit the orthographic shadow frustum to the world box in light space
    const zAxis = D.clone();
    const xAxis = new THREE.Vector3(0, 1, 0).cross(zAxis);
    if (xAxis.lengthSq() < 1e-6) xAxis.set(1, 0, 0);
    xAxis.normalize();
    const yAxis = zAxis.clone().cross(xAxis);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      _v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(centre);
      const px = _v.dot(xAxis), py = _v.dot(yAxis), pz = _v.dot(zAxis);
      x0 = Math.min(x0, px);
      x1 = Math.max(x1, px);
      y0 = Math.min(y0, py);
      y1 = Math.max(y1, py);
      z0 = Math.min(z0, pz);
      z1 = Math.max(z1, pz);
    }
    const cam = sun.shadow.camera;
    cam.left = x0 - 1;
    cam.right = x1 + 1;
    cam.bottom = y0 - 1;
    cam.top = y1 + 1;
    cam.near = Math.max(0.5, dist - z1 - 2);
    cam.far = dist - z0 + 2;
    cam.updateProjectionMatrix();
    const texel = Math.max(x1 - x0, y1 - y0) / size;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = Math.min(0.16, Math.max(0.03, texel * 1.4));
    sun.shadow.radius = 2;
  }

  // --- sky -----------------------------------------------------------------------------------
  const art = createSkyArt(theme);
  texs.push(art.pattern);
  if (art.band) texs.push(art.band);
  if (art.atlas) texs.push(art.atlas);
  const sky = buildSky(theme, art, low, geos, mats);
  group.add(sky.root);

  // --- decor ---------------------------------------------------------------------------------
  const instances: DecorInstance[] = [];
  const animated: DecorInstance[] = [];
  const statics: THREE.Object3D[] = [];
  const xmas = xmasActive() ? buildXmasScene(map, quality) : null;
  for (const d of xmas ? xmasDecor(map) : map.decor) {
    let inst: DecorInstance | null = null;
    try {
      inst = createDecor(d, quality);
    } catch (err) {
      if (!decorWarned) {
        decorWarned = true;
        console.warn(`map-scene: decor "${d.kind}" failed`, err);
      }
    }
    if (!inst) continue;
    instances.push(inst);
    if (inst.animated) {
      group.add(inst.object);
      animated.push(inst);
    } else statics.push(inst.object);
  }
  if (xmas) {
    group.add(xmas.group);
    statics.push(...xmas.statics);
  }
  let baked: THREE.Group | null = null;
  if (statics.length > 0) {
    baked = bakeStatic(statics, { skipOutlines: low });
    group.add(baked);
  }

  const background = new THREE.Color(theme.fogColor);
  const fog = new THREE.Fog(theme.fogColor, theme.fogNear, theme.fogFar);
  let disposed = false;

  return {
    group,
    update(dtS: number, timeS: number, cameraPos: THREE.Vector3): void {
      sky.root.position.copy(cameraPos);
      sky.time.value = timeS;
      updateSurfaces(dtS, timeS);
      if (xmas) xmas.update(timeS);
      updatePads(timeS, dtS);
      if (chevTex) chevTex.offset.y = -((timeS * 0.9) % 1);
      if (spiralTex) spiralTex.rotation = timeS * 1.3;
      if (glowMat) glowMat.opacity = 0.46 + 0.12 * Math.sin(timeS * 2.3);
      if (heatTex && heatMat) {
        heatTex.offset.y = -((timeS * 0.16) % 1);
        heatMat.opacity = 0.82 + 0.1 * Math.sin(timeS * 3.1);
      }
      for (let i = 0; i < animated.length; i++) {
        const a = animated[i];
        if (a.update) a.update(dtS, timeS);
      }
    },
    applyTo(scene: THREE.Scene): void {
      scene.background = background;
      scene.fog = fog;
    },
    pulseJumpPad(idx: number): void {
      if (idx >= 0 && idx < nPads) padT[idx] = 0;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      releaseOutlines(group);
      for (const inst of instances) inst.dispose?.();
      xmas?.dispose();
      if (baked) disposeBaked(baked);
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of texs) t.dispose();
      builder.atlas.dispose();
      if (caps) caps.dispose();
      sun.shadow.map?.dispose();
      sun.dispose();
      hemi.dispose();
      group.clear();
    },
  };
}
