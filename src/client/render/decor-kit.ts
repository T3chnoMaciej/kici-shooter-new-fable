/**
 * Kici-Shooter 67 - prop modelling kit for decor.
 *
 * Chunky primitives are collected with one flat colour each and merged into ONE vertex-coloured
 * geometry (+ one smooth-normal ink hull). A prop therefore costs 1-2 draw calls, and because every
 * prop uses the same cached toon material, all static props of a map bake into a single bucket.
 */
import * as THREE from 'three';
import { INK, addOutline, toonMaterial } from './toon';

export type V3 = [number, number, number];
export type P2 = [number, number];

/** What a prop builder gets to know about its placement. */
export interface Ctx {
  /** Main colour (Decor.color, or a per-position pick for some kinds). */
  color: number | undefined;
  param: string;
  low: boolean;
  hash: number;
}

export interface MeshOpts {
  /** Ink hull thickness in metres (0 = no outline). */
  thick?: number;
  double?: boolean;
  /** Cast shadows (default true). */
  shadow?: boolean;
  material?: THREE.Material;
  name?: string;
}

interface Part {
  pos: Float32Array;
  nor: Float32Array;
  uv: Float32Array;
  r: number;
  g: number;
  b: number;
  outline: boolean;
}

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();
const _nm = new THREE.Matrix3();

function xf(p?: V3 | null, r?: V3 | null, s?: V3 | number | null): THREE.Matrix4 {
  _p.set(p ? p[0] : 0, p ? p[1] : 0, p ? p[2] : 0);
  _e.set(r ? r[0] : 0, r ? r[1] : 0, r ? r[2] : 0, 'XYZ');
  _q.setFromEuler(_e);
  if (typeof s === 'number') _s.setScalar(s);
  else if (s) _s.set(s[0], s[1], s[2]);
  else _s.set(1, 1, 1);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

function swapTris(a: Float32Array, size: number): void {
  const count = a.length / size;
  for (let t = 0; t + 2 < count; t += 3) {
    const i1 = (t + 1) * size, i2 = (t + 2) * size;
    for (let k = 0; k < size; k++) {
      const tmp = a[i1 + k];
      a[i1 + k] = a[i2 + k];
      a[i2 + k] = tmp;
    }
  }
}

function flatNormals(pos: Float32Array): Float32Array<ArrayBuffer> {
  const nor = new Float32Array(pos.length);
  for (let o = 0; o + 8 < pos.length; o += 9) {
    const ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2];
    const bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    for (let k = 0; k < 9; k += 3) {
      nor[o + k] = nx;
      nor[o + k + 1] = ny;
      nor[o + k + 2] = nz;
    }
  }
  return nor;
}

/** Normals averaged over coincident vertices (unique directions only): gap-free inverted hulls on hard edges. */
function smoothNormals(pos: Float32Array, nor: Float32Array): Float32Array {
  const n = pos.length / 3;
  const acc = new Map<string, { x: number; y: number; z: number; seen: Set<string> }>();
  const keys: string[] = new Array<string>(n);
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    const pk = `${Math.round(pos[o] * 500)},${Math.round(pos[o + 1] * 500)},${Math.round(pos[o + 2] * 500)}`;
    const nk = `${Math.round(nor[o] * 16)},${Math.round(nor[o + 1] * 16)},${Math.round(nor[o + 2] * 16)}`;
    keys[i] = pk;
    let e = acc.get(pk);
    if (!e) {
      e = { x: 0, y: 0, z: 0, seen: new Set<string>() };
      acc.set(pk, e);
    }
    if (!e.seen.has(nk)) {
      e.seen.add(nk);
      e.x += nor[o];
      e.y += nor[o + 1];
      e.z += nor[o + 2];
    }
  }
  const out = new Float32Array(pos.length);
  for (let i = 0; i < n; i++) {
    const e = acc.get(keys[i])!;
    const l = Math.hypot(e.x, e.y, e.z);
    const o = i * 3;
    if (l > 1e-4) {
      out[o] = e.x / l;
      out[o + 1] = e.y / l;
      out[o + 2] = e.z / l;
    } else {
      out[o] = nor[o];
      out[o + 1] = nor[o + 1];
      out[o + 2] = nor[o + 2];
    }
  }
  return out;
}

const HULLS = new WeakMap<THREE.BufferGeometry, { geo: THREE.BufferGeometry; thick: number }>();

/** The one shared vertex-coloured toon material of all decor props. */
export function solidMat(): THREE.Material {
  return toonMaterial(0xffffff, { vertexColors: true });
}
/** Double-sided variant (flags, wings, rings). */
export function doubleMat(): THREE.Material {
  return toonMaterial(0xffffff, { vertexColors: true, side: THREE.DoubleSide });
}
let decal: THREE.MeshToonMaterial | null = null;
/** Vertex-coloured floor decal material (polygon offset against z-fighting). */
export function decalMat(): THREE.Material {
  if (!decal) {
    decal = toonMaterial(0xffffff, { vertexColors: true, unique: true });
    decal.polygonOffset = true;
    decal.polygonOffsetFactor = -2;
    decal.polygonOffsetUnits = -2;
  }
  return decal;
}

const hullMats = new Map<number, THREE.ShaderMaterial>();
/**
 * Ink hull material (inverted hull along smooth normals). Same look as toon.ts outlineMaterial, but
 * with the fog uniforms a fogged scene needs, and only two thicknesses so baked hulls merge well.
 */
function hullMaterial(thick: number): THREE.ShaderMaterial {
  let m = hullMats.get(thick);
  if (!m) {
    m = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uColor: { value: new THREE.Color(INK) }, uThickness: { value: thick } }]),
      vertexShader: /* glsl */ `
        uniform float uThickness;
        #include <common>
        #include <fog_pars_vertex>
        void main() {
          vec3 p = position + normalize(normal) * uThickness;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          gl_FragColor = vec4(uColor, 1.0);
          #include <fog_fragment>
        }`,
      side: THREE.BackSide,
      fog: true,
    });
    hullMats.set(thick, m);
  }
  return m;
}

export class Kit {
  private parts: Part[] = [];
  private cur = new THREE.Matrix4();
  private readonly low: boolean;

  constructor(low = false) {
    this.low = low;
  }

  /** Everything added inside fn is additionally transformed by (p, r, s). */
  at(p: V3 | null, r: V3 | null, s: V3 | number | null, fn: () => void): this {
    const prev = this.cur;
    this.cur = prev.clone().multiply(xf(p, r, s));
    fn();
    this.cur = prev;
    return this;
  }

  /** Adds any geometry (consumed + disposed) with a flat colour. */
  geo(g: THREE.BufferGeometry, color: number, p?: V3 | null, r?: V3 | null, s?: V3 | number | null, outline = true): this {
    const m = this.cur.clone().multiply(xf(p, r, s));
    const src = g.index ? g.toNonIndexed() : g;
    const posA = src.getAttribute('position');
    const norA = src.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const uvA = src.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const n = posA.count - (posA.count % 3);
    const pos = new Float32Array(n * 3);
    let nor = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    _nm.getNormalMatrix(m);
    for (let i = 0; i < n; i++) {
      _p.fromBufferAttribute(posA, i).applyMatrix4(m);
      pos[i * 3] = _p.x;
      pos[i * 3 + 1] = _p.y;
      pos[i * 3 + 2] = _p.z;
      if (norA) {
        _n.fromBufferAttribute(norA, i).applyMatrix3(_nm).normalize();
        nor[i * 3] = _n.x;
        nor[i * 3 + 1] = _n.y;
        nor[i * 3 + 2] = _n.z;
      }
      if (uvA) {
        uv[i * 2] = uvA.getX(i);
        uv[i * 2 + 1] = uvA.getY(i);
      }
    }
    if (m.determinant() < 0) {
      swapTris(pos, 3);
      swapTris(nor, 3);
      swapTris(uv, 2);
    }
    if (!norA) nor = flatNormals(pos);
    _c.setHex(color);
    this.parts.push({ pos, nor, uv, r: _c.r, g: _c.g, b: _c.b, outline });
    if (src !== g) src.dispose();
    g.dispose();
    return this;
  }

  /** Ellipsoid. */
  ball(c: number, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, rot?: V3 | null, seg = 12, outline = true): this {
    return this.geo(new THREE.SphereGeometry(1, seg, Math.max(6, Math.round(seg * 0.68))), c, [x, y, z], rot, [rx, ry, rz], outline);
  }
  /** Small low-poly blob without outline (eyes, noses, buttons). */
  dot(c: number, x: number, y: number, z: number, r: number, depth = r, rot?: V3 | null): this {
    return this.geo(new THREE.SphereGeometry(1, 8, 6), c, [x, y, z], rot, [r, r, depth], false);
  }
  box(c: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rot?: V3 | null, outline = true): this {
    return this.geo(new THREE.BoxGeometry(sx, sy, sz), c, [x, y, z], rot, null, outline);
  }
  /** Cylinder / cone along Y (rTop may be 0). */
  cyl(c: number, x: number, y: number, z: number, rTop: number, rBot: number, h: number, rot?: V3 | null, seg = 12, outline = true): this {
    return this.geo(new THREE.CylinderGeometry(rTop, rBot, h, seg), c, [x, y, z], rot, null, outline);
  }
  /** Capsule along Y; len = length of the straight middle part. */
  caps(c: number, x: number, y: number, z: number, rad: number, len: number, rot?: V3 | null, outline = true): this {
    return this.geo(new THREE.CapsuleGeometry(rad, len, 3, 10), c, [x, y, z], rot, null, outline);
  }
  /** Torus in the XY plane (axis = Z). */
  torus(c: number, x: number, y: number, z: number, R: number, tube: number, rot?: V3 | null, arc = Math.PI * 2, outline = true): this {
    return this.geo(new THREE.TorusGeometry(R, tube, 6, arc < 4 ? 10 : 20, arc), c, [x, y, z], rot, null, outline);
  }
  /** Flat ellipse lying on the ground (faces up), never outlined. */
  flat(c: number, x: number, y: number, z: number, rx: number, rz = rx, yaw = 0, seg = 12): this {
    return this.geo(new THREE.CircleGeometry(1, seg), c, [x, y, z], [-Math.PI / 2, 0, yaw], [rx, rz, 1], false);
  }
  /** Round tube through the points (open ends). */
  tube(c: number, pts: V3[], rad: number, seg?: number, radial = 6, outline = true): this {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    return this.geo(new THREE.TubeGeometry(curve, seg ?? pts.length * 4, rad, radial, false), c, null, null, null, outline);
  }
  /** Lathe around Y. Profile = [radius, y] pairs with ASCENDING y (outward faces). */
  lathe(c: number, prof: P2[], p?: V3 | null, seg = 16, outline = true): this {
    return this.geo(new THREE.LatheGeometry(prof.map((q) => new THREE.Vector2(q[0], q[1])), seg), c, p, null, null, outline);
  }
  /** Extruded 2D polygon (XY plane, centred in Z). */
  extrude(c: number, pts: P2[], depth: number, p?: V3 | null, r?: V3 | null, s?: V3 | number | null, bevel = 0, outline = true): this {
    const shape = new THREE.Shape(pts.map((q) => new THREE.Vector2(q[0], q[1])));
    const g = new THREE.ExtrudeGeometry(shape, { depth, steps: 1, curveSegments: 4, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
    g.translate(0, 0, -depth / 2);
    return this.geo(g, c, p, r, s, outline);
  }
  /** Raw triangles (9 numbers each), flat shaded, never outlined. */
  tris(c: number, verts: number[]): this {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
    return this.geo(g, c, null, null, null, false);
  }

  /** Merges everything added so far into one mesh. */
  mesh(o: MeshOpts = {}): THREE.Mesh {
    let n = 0;
    let hn = 0;
    for (const p of this.parts) {
      n += p.pos.length / 3;
      if (p.outline) hn += p.pos.length / 3;
    }
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const col = new Float32Array(n * 3);
    let at = 0;
    for (const p of this.parts) {
      const c = p.pos.length / 3;
      pos.set(p.pos, at * 3);
      nor.set(p.nor, at * 3);
      uv.set(p.uv, at * 2);
      for (let i = 0; i < c; i++) {
        const k = (at + i) * 3;
        col[k] = p.r;
        col[k + 1] = p.g;
        col[k + 2] = p.b;
      }
      at += c;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, o.material ?? (o.double ? doubleMat() : solidMat()));
    const shadow = o.shadow ?? true;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    if (!shadow) mesh.userData.noShadow = true;
    if (o.name) mesh.name = o.name;
    const want = this.low ? 0 : o.thick ?? 0.035;
    const thick = want <= 0 ? 0 : want <= 0.04 ? 0.03 : 0.055;
    if (thick > 0 && hn > 0) {
      const hp = new Float32Array(hn * 3);
      const hnor = new Float32Array(hn * 3);
      let h = 0;
      for (const p of this.parts) {
        if (!p.outline) continue;
        hp.set(p.pos, h);
        hnor.set(smoothNormals(p.pos, p.nor), h);
        h += p.pos.length;
      }
      const hull = new THREE.BufferGeometry();
      hull.setAttribute('position', new THREE.BufferAttribute(hp, 3));
      hull.setAttribute('normal', new THREE.BufferAttribute(hnor, 3));
      hull.boundingSphere = geo.boundingSphere!.clone();
      hull.boundingSphere.radius += thick;
      HULLS.set(geo, { geo: hull, thick });
    }
    this.parts = [];
    return mesh;
  }
}

/** Clones a prototype (geometries + materials stay shared) and attaches the registered ink hulls. */
export function instantiate(proto: THREE.Object3D): THREE.Object3D {
  const o = proto.clone(true);
  const list: THREE.Mesh[] = [];
  o.traverse((n) => {
    if ((n as THREE.Mesh).isMesh) list.push(n as THREE.Mesh);
  });
  for (const m of list) {
    const h = HULLS.get(m.geometry);
    if (h) {
      const o2 = addOutline(m, h.thick);
      o2.geometry = h.geo;
      o2.material = hullMaterial(h.thick);
    }
  }
  return o;
}
