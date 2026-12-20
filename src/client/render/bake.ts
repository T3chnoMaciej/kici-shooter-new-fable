/**
 * Kici-Shooter 67 - static geometry baking.
 *
 * bakeStatic(objects) merges all descendant meshes that share a material into ONE mesh per material
 * (world matrices applied), so a hundred little props cost a handful of draw calls.
 * Inputs are never modified or disposed; the merged geometries belong to the returned group
 * (free them with disposeBaked). Materials stay shared with the sources.
 */
import * as THREE from 'three';

export interface BakeOptions {
  /** Drop meshes named 'outline' (ink hulls) instead of merging them. */
  skipOutlines?: boolean;
}

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

interface Part {
  pos: Float32Array;
  nor: Float32Array;
  uv: Float32Array | null;
  col: Float32Array | null;
  colSize: number;
  count: number;
}

interface Bucket {
  material: THREE.Material;
  cast: boolean;
  receive: boolean;
  renderOrder: number;
  outline: boolean;
  parts: Part[];
  count: number;
}

const _nm = new THREE.Matrix3();

function readAttr(attr: Attr, size: number, index: THREE.BufferAttribute | null, start: number, count: number): Float32Array {
  const out = new Float32Array(count * size);
  const n = attr.itemSize;
  for (let i = 0; i < count; i++) {
    const vi = index ? index.getX(start + i) : start + i;
    const o = i * size;
    out[o] = attr.getX(vi);
    if (size > 1) out[o + 1] = n > 1 ? attr.getY(vi) : 0;
    if (size > 2) out[o + 2] = n > 2 ? attr.getZ(vi) : 0;
    if (size > 3) out[o + 3] = n > 3 ? attr.getW(vi) : 1;
  }
  return out;
}

function swapVerts(a: Float32Array, size: number, count: number): void {
  for (let t = 0; t + 2 < count; t += 3) {
    const i1 = (t + 1) * size;
    const i2 = (t + 2) * size;
    for (let k = 0; k < size; k++) {
      const tmp = a[i1 + k];
      a[i1 + k] = a[i2 + k];
      a[i2 + k] = tmp;
    }
  }
}

function flatNormals(pos: Float32Array, count: number): Float32Array {
  const nor = new Float32Array(count * 3);
  for (let t = 0; t + 2 < count; t += 3) {
    const o = t * 3;
    const ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2];
    const bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    for (let k = 0; k < 3; k++) {
      nor[o + k * 3] = nx;
      nor[o + k * 3 + 1] = ny;
      nor[o + k * 3 + 2] = nz;
    }
  }
  return nor;
}

function makePart(mesh: THREE.Mesh, mat: THREE.Material, start: number, count: number): Part | null {
  const g = mesh.geometry;
  const posA = g.getAttribute('position') as Attr | undefined;
  if (!posA) return null;
  count = Math.floor(count / 3) * 3;
  if (count <= 0) return null;
  const index = g.getIndex();
  const pos = readAttr(posA, 3, index, start, count);
  const norA = g.getAttribute('normal') as Attr | undefined;
  const uvA = g.getAttribute('uv') as Attr | undefined;
  const colA = mat.vertexColors ? (g.getAttribute('color') as Attr | undefined) : undefined;
  let nor = norA ? readAttr(norA, 3, index, start, count) : null;
  const uv = uvA ? readAttr(uvA, 2, index, start, count) : null;
  const colSize = colA && colA.itemSize >= 4 ? 4 : 3;
  const col = colA ? readAttr(colA, colSize, index, start, count) : null;

  const e = mesh.matrixWorld.elements;
  for (let i = 0; i < count * 3; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    pos[i] = e[0] * x + e[4] * y + e[8] * z + e[12];
    pos[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    pos[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  if (nor) {
    const n = _nm.getNormalMatrix(mesh.matrixWorld).elements;
    for (let i = 0; i < count * 3; i += 3) {
      const x = nor[i], y = nor[i + 1], z = nor[i + 2];
      const nx = n[0] * x + n[3] * y + n[6] * z;
      const ny = n[1] * x + n[4] * y + n[7] * z;
      const nz = n[2] * x + n[5] * y + n[8] * z;
      const l = Math.hypot(nx, ny, nz) || 1;
      nor[i] = nx / l;
      nor[i + 1] = ny / l;
      nor[i + 2] = nz / l;
    }
  }
  if (mesh.matrixWorld.determinant() < 0) {
    // mirrored transform: restore the winding
    swapVerts(pos, 3, count);
    if (nor) swapVerts(nor, 3, count);
    if (uv) swapVerts(uv, 2, count);
    if (col) swapVerts(col, colSize, count);
  }
  if (!nor) nor = flatNormals(pos, count);
  return { pos, nor, uv, col, colSize, count };
}

/**
 * Merges all descendant meshes of `objects` per material. Preserves castShadow / receiveShadow /
 * renderOrder (they are part of the merge key); outline hulls (meshes named 'outline') are merged
 * per outline material too. Invisible subtrees are skipped. Things that cannot be merged
 * (sprites, lines, points, instanced / skinned meshes) are re-added as shallow clones.
 */
export function bakeStatic(objects: THREE.Object3D[], opts: BakeOptions = {}): THREE.Group {
  const out = new THREE.Group();
  out.name = 'baked';
  const buckets = new Map<string, Bucket>();

  const add = (mesh: THREE.Mesh, mat: THREE.Material, start: number, count: number, outline: boolean): void => {
    if (!mat || mat.visible === false) return;
    const part = makePart(mesh, mat, start, count);
    if (!part) return;
    const key = `${mat.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${mesh.renderOrder}|${outline ? 1 : 0}`;
    let b = buckets.get(key);
    if (!b) {
      b = { material: mat, cast: mesh.castShadow, receive: mesh.receiveShadow, renderOrder: mesh.renderOrder, outline, parts: [], count: 0 };
      buckets.set(key, b);
    }
    b.parts.push(part);
    b.count += part.count;
  };

  const passthrough = (o: THREE.Object3D): void => {
    const c = o.clone(false);
    o.matrixWorld.decompose(c.position, c.quaternion, c.scale);
    out.add(c);
  };

  const walk = (o: THREE.Object3D): void => {
    if (!o.visible) return;
    const any = o as THREE.Object3D & { isMesh?: boolean; isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean; isLine?: boolean; isPoints?: boolean; isSprite?: boolean };
    if (any.isMesh) {
      const mesh = o as THREE.Mesh;
      const g = mesh.geometry;
      const outline = o.name === 'outline';
      if (outline && opts.skipOutlines) {
        // dropped
      } else if (any.isInstancedMesh || any.isSkinnedMesh || any.isBatchedMesh || !g || !g.getAttribute('position')) {
        passthrough(o);
      } else {
        const index = g.getIndex();
        const total = index ? index.count : g.getAttribute('position').count;
        if (Array.isArray(mesh.material)) {
          if (g.groups.length === 0) add(mesh, mesh.material[0], 0, total, outline);
          for (const gr of g.groups) add(mesh, mesh.material[gr.materialIndex ?? 0], gr.start, Math.min(gr.count, total - gr.start), outline);
        } else {
          const s = Math.max(0, g.drawRange.start);
          add(mesh, mesh.material, s, Math.min(g.drawRange.count, total - s), outline);
        }
      }
    } else if (any.isLine || any.isPoints || any.isSprite) {
      passthrough(o);
    }
    for (const c of o.children) walk(c);
  };

  for (const o of objects) {
    o.updateMatrixWorld(true);
    walk(o);
  }

  for (const b of buckets.values()) {
    const n = b.count;
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const hasUv = b.parts.some((p) => p.uv !== null);
    const hasCol = b.material.vertexColors === true;
    const colSize = hasCol && b.parts.some((p) => p.col !== null && p.colSize === 4) ? 4 : 3;
    const uv = hasUv ? new Float32Array(n * 2) : null;
    const col = hasCol ? new Float32Array(n * colSize).fill(1) : null;
    let at = 0;
    for (const p of b.parts) {
      pos.set(p.pos, at * 3);
      nor.set(p.nor, at * 3);
      if (uv && p.uv) uv.set(p.uv, at * 2);
      if (col && p.col) {
        if (p.colSize === colSize) col.set(p.col, at * colSize);
        else {
          // rgb source in an rgba bucket (alpha stays 1) or the other way round
          const m = Math.min(p.colSize, colSize);
          for (let i = 0; i < p.count; i++) for (let k = 0; k < m; k++) col[(at + i) * colSize + k] = p.col[i * p.colSize + k];
        }
      }
      at += p.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, colSize));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, b.material);
    mesh.name = b.outline ? 'outline' : 'baked';
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    mesh.renderOrder = b.renderOrder;
    mesh.matrixAutoUpdate = false;
    mesh.userData.baked = true;
    if (b.outline) mesh.raycast = () => {};
    out.add(mesh);
  }
  return out;
}

/** Frees the merged geometries created by bakeStatic (materials are shared with the sources and stay alive). */
export function disposeBaked(group: THREE.Object3D): void {
  group.traverse((o) => {
    if (o.userData.baked === true) (o as THREE.Mesh).geometry.dispose();
  });
}
