/**
 * Kici-Shooter 67 - geometry builder for the cats.
 *
 * A whole cat (body, clothes, hat) is ONE merged BufferGeometry with vertex colours and
 * rigid / two-bone skin weights, so a cat costs two draw calls (body + ink outline) plus the face.
 * The builder also computes welded "outline normals" (aOutN) so the inverted-hull ink outline
 * never cracks on hard edges (cone tips, boxes), and a per-vertex outline thickness (aOutT).
 */
import * as THREE from 'three';

export interface SkinW {
  /** Primary bone. */
  a: number;
  /** Secondary bone. */
  b: number;
  /** Weight of the secondary bone (0..1). */
  wb: number;
}

export type ColorFn = (x: number, y: number, z: number, out: THREE.Color) => void;
export type BoneFn = (x: number, y: number, z: number, out: SkinW) => void;

export interface AddOpts {
  color: number | ColorFn;
  bone: number | BoneFn;
  /** Outline thickness multiplier (0 = no outline for this part). Default 1. */
  outline?: number;
  /** Mirror across the YZ plane (x -> -x) after the transform. */
  mirrorX?: boolean;
  /** Use the welded normals for shading too (hides seams of hand-built tubes). */
  smooth?: boolean;
}

export interface Ring {
  x: number;
  y: number;
  z: number;
  /** Radius along the first ring axis. */
  rx: number;
  /** Radius along the second ring axis (default rx). */
  rz?: number;
  /** Colour of the band that STARTS at this ring (a colour change makes a crisp edge). */
  color: number;
  bone: number;
  bone2?: number;
  w2?: number;
}

const _c = new THREE.Color();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();
const _w: SkinW = { a: 0, b: 0, wb: 0 };
const IDENT = new THREE.Matrix4();

export class CatGeoBuilder {
  private pos: number[] = [];
  private nrm: number[] = [];
  private col: number[] = [];
  private si: number[] = [];
  private sw: number[] = [];
  private outN: number[] = [];
  private outT: number[] = [];
  private idx: number[] = [];

  get vertexCount(): number {
    return this.pos.length / 3;
  }
  get triangleCount(): number {
    return this.idx.length / 3;
  }

  /** Appends a geometry (it is disposed afterwards: pass a fresh one). */
  add(geo: THREE.BufferGeometry, m: THREE.Matrix4 | null, o: AddOpts): void {
    const mat = m ?? IDENT;
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const p = geo.getAttribute('position');
    const n = geo.getAttribute('normal');
    const index = geo.getIndex();
    const base = this.vertexCount;
    const count = p.count;
    _nm.getNormalMatrix(mat);
    const flip = (mat.determinant() < 0) !== (o.mirrorX === true);
    const outline = o.outline ?? 1;

    // welded normals (by position) for the outline hull
    const weld = new Map<string, number[]>();
    const keys: string[] = new Array<string>(count);
    const start = this.pos.length;
    for (let i = 0; i < count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(mat);
      _n.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize();
      if (o.mirrorX) {
        _v.x = -_v.x;
        _n.x = -_n.x;
      }
      this.pos.push(_v.x, _v.y, _v.z);
      this.nrm.push(_n.x, _n.y, _n.z);
      const key = `${Math.round(_v.x * 5000)},${Math.round(_v.y * 5000)},${Math.round(_v.z * 5000)}`;
      keys[i] = key;
      const acc = weld.get(key);
      if (acc) {
        acc[0] += _n.x;
        acc[1] += _n.y;
        acc[2] += _n.z;
      } else {
        weld.set(key, [_n.x, _n.y, _n.z]);
      }
      if (typeof o.color === 'number') _c.set(o.color);
      else o.color(_v.x, _v.y, _v.z, _c);
      this.col.push(_c.r, _c.g, _c.b);
      if (typeof o.bone === 'number') {
        this.si.push(o.bone, o.bone, 0, 0);
        this.sw.push(1, 0, 0, 0);
      } else {
        _w.a = 0;
        _w.b = 0;
        _w.wb = 0;
        o.bone(_v.x, _v.y, _v.z, _w);
        this.si.push(_w.a, _w.b, 0, 0);
        this.sw.push(1 - _w.wb, _w.wb, 0, 0);
      }
      this.outT.push(outline);
    }
    for (let i = 0; i < count; i++) {
      const acc = weld.get(keys[i])!;
      _n.set(acc[0], acc[1], acc[2]);
      if (_n.lengthSq() < 1e-8) _n.set(this.nrm[start + i * 3], this.nrm[start + i * 3 + 1], this.nrm[start + i * 3 + 2]);
      _n.normalize();
      this.outN.push(_n.x, _n.y, _n.z);
      if (o.smooth) {
        this.nrm[start + i * 3] = _n.x;
        this.nrm[start + i * 3 + 1] = _n.y;
        this.nrm[start + i * 3 + 2] = _n.z;
      }
    }
    const triCount = index ? index.count / 3 : count / 3;
    for (let t = 0; t < triCount; t++) {
      const a = index ? index.getX(t * 3) : t * 3;
      const b = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const c = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      if (flip) this.idx.push(base + a, base + c, base + b);
      else this.idx.push(base + a, base + b, base + c);
    }
    geo.dispose();
  }

  /**
   * Builds a tube from a list of rings (limbs, tails). Rings lie in the plane perpendicular to `axis`.
   * A colour change between consecutive rings produces a crisp edge (the ring is duplicated).
   */
  tube(rings: Ring[], radial: number, axis: 'y' | 'z', capStart: boolean, capEnd: boolean, opts: { outline?: number; mirrorX?: boolean } = {}): void {
    const pos: number[] = [];
    const cols: number[] = [];
    const bones: SkinW[] = [];
    const idx: number[] = [];
    // expand rings (duplicate on colour change)
    const ex: { r: Ring; color: number }[] = [];
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      if (i > 0 && rings[i - 1].color !== r.color) ex.push({ r, color: rings[i - 1].color });
      ex.push({ r, color: r.color });
    }
    const pushV = (x: number, y: number, z: number, color: number, r: Ring): void => {
      pos.push(x, y, z);
      cols.push(color);
      bones.push({ a: r.bone, b: r.bone2 ?? r.bone, wb: r.w2 ?? 0 });
    };
    for (const e of ex) {
      const r = e.r;
      const rz = r.rz ?? r.rx;
      for (let s = 0; s < radial; s++) {
        const a = (s / radial) * Math.PI * 2;
        if (axis === 'y') pushV(r.x + Math.cos(a) * r.rx, r.y, r.z + Math.sin(a) * rz, e.color, r);
        else pushV(r.x + Math.cos(a) * r.rx, r.y + Math.sin(a) * rz, r.z, e.color, r);
      }
    }
    for (let i = 0; i < ex.length - 1; i++) {
      if (ex[i].r === ex[i + 1].r) continue; // duplicated ring: no band between the copies
      for (let s = 0; s < radial; s++) {
        const a = i * radial + s;
        const b = i * radial + ((s + 1) % radial);
        const c = (i + 1) * radial + s;
        const d = (i + 1) * radial + ((s + 1) % radial);
        idx.push(a, c, b, b, c, d);
      }
    }
    if (capStart) {
      const e = ex[0];
      const ci = pos.length / 3;
      pushV(e.r.x, e.r.y, e.r.z, e.color, e.r);
      for (let s = 0; s < radial; s++) idx.push(ci, s, (s + 1) % radial);
    }
    if (capEnd) {
      const e = ex[ex.length - 1];
      const off = (ex.length - 1) * radial;
      const ci = pos.length / 3;
      pushV(e.r.x, e.r.y, e.r.z, e.color, e.r);
      for (let s = 0; s < radial; s++) idx.push(ci, off + ((s + 1) % radial), off + s);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    // orientation check: normals must point away from the ring centres
    const nAttr = g.getAttribute('normal');
    let dot = 0;
    let vi = 0;
    for (const e of ex) {
      for (let s = 0; s < radial; s++, vi++) {
        dot += (pos[vi * 3] - e.r.x) * nAttr.getX(vi) + (pos[vi * 3 + 1] - e.r.y) * nAttr.getY(vi) + (pos[vi * 3 + 2] - e.r.z) * nAttr.getZ(vi);
      }
    }
    if (dot < 0) {
      for (let i = 0; i < idx.length; i += 3) {
        const t = idx[i + 1];
        idx[i + 1] = idx[i + 2];
        idx[i + 2] = t;
      }
      g.setIndex(idx);
      g.computeVertexNormals();
    }
    let k = 0;
    this.add(g, null, {
      color: (_x, _y, _z, out) => {
        out.set(cols[k]);
      },
      bone: (_x, _y, _z, out) => {
        const bw = bones[k++];
        out.a = bw.a;
        out.b = bw.b;
        out.wb = bw.wb;
      },
      outline: opts.outline,
      mirrorX: opts.mirrorX,
      smooth: true,
    });
  }

  /** Skinned geometry (skinIndex / skinWeight / aOutN / aOutT) or a plain one whose normals are the welded ones. */
  build(skinned: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (skinned) {
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
      g.setAttribute('aOutN', new THREE.Float32BufferAttribute(this.outN, 3));
      g.setAttribute('aOutT', new THREE.Float32BufferAttribute(this.outT, 1));
    } else {
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.outN, 3));
    }
    g.setIndex(this.idx);
    return g;
  }
}

// ---------------------------------------------------------------------------
// small matrix helpers (allocation is fine here: build time only)
// ---------------------------------------------------------------------------

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/** Compose translate * rotate(XYZ euler) * scale. */
export function trs(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): THREE.Matrix4 {
  _e.set(rx, ry, rz, 'XYZ');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(sx, sy, sz));
}

/** Matrix that places an object at `p` with its local +Y axis along `dir` (plus scale). */
export function alongY(p: THREE.Vector3, dir: THREE.Vector3, sx = 1, sy = sx, sz = sx): THREE.Matrix4 {
  _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  return new THREE.Matrix4().compose(p, _q, new THREE.Vector3(sx, sy, sz));
}

/** Matrix that places an object at `p` with its local +Z axis along `dir` (plus scale). */
export function alongZ(p: THREE.Vector3, dir: THREE.Vector3, sx = 1, sy = sx, sz = sx): THREE.Matrix4 {
  _q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().normalize());
  return new THREE.Matrix4().compose(p, _q, new THREE.Vector3(sx, sy, sz));
}

/** Darken / lighten a hex colour (f < 1 darker, f > 1 lighter). */
export function shade(hex: number, f: number): number {
  const r = Math.min(255, Math.round(((hex >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((hex >> 8) & 255) * f));
  const b = Math.min(255, Math.round((hex & 255) * f));
  return (r << 16) | (g << 8) | b;
}

/** Perceived brightness 0..1 of a hex colour. */
export function luma(hex: number): number {
  return (0.299 * ((hex >> 16) & 255) + 0.587 * ((hex >> 8) & 255) + 0.114 * (hex & 255)) / 255;
}
