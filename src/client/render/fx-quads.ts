/**
 * Kici-Shooter 67 - oriented quads (decals, ground rings, glow discs, shockwaves).
 *
 * Flat atlas quads aligned to a surface normal, animated entirely in the vertex shader.
 * The instance buffer is split into ring buffers (transient things: decals, shockwaves)
 * and a pool of persistent slots (pickup glow discs, heal auras). One draw call.
 */
import * as THREE from 'three';
import { ATLAS_COLS, acquireAtlas, linB, linG, linR, releaseAtlas } from './fx-atlas';

const STRIDE = 24;
const FOREVER = 1e9;

const VERT = /* glsl */ `
attribute vec4 aP0;
attribute vec4 aN;
attribute vec4 aS;
attribute vec4 aM;
attribute vec4 aX;
attribute vec4 aCol;
uniform float uTime;
varying vec2 vUv;
varying vec4 vCol;
varying float vAdd;
#include <common>
#include <fog_pars_vertex>
void main() {
  float t = uTime - aP0.w;
  float life = aN.w;
  vUv = vec2(0.0);
  vCol = vec4(0.0);
  vAdd = 0.0;
  if (t < 0.0 || t >= life) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float g = aS.z > 0.0 ? clamp(t / aS.z, 0.0, 1.0) : 1.0;
  float eo = 1.0 - (1.0 - g) * (1.0 - g);
  float s = mix(aS.x, aS.y, eo);
  s *= 1.0 + aX.x * sin(t * aX.y);
  float alpha = aCol.a;
  if (aM.y > 0.0) alpha *= clamp(t / aM.y, 0.0, 1.0);
  if (aM.z > 0.0) alpha *= clamp((life - t) / aM.z, 0.0, 1.0);
  vec3 n = normalize(aN.xyz);
  vec3 ref = abs(n.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 tx = normalize(cross(ref, n));
  vec3 ty = cross(n, tx);
  float rot = aS.w + aM.w * t;
  float cs = cos(rot);
  float sn = sin(rot);
  vec2 c = vec2(position.x * cs - position.y * sn, position.x * sn + position.y * cs) * s;
  vec3 p = aP0.xyz + n * aX.w + tx * c.x + ty * c.y;
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float fr = aM.x;
  float col = mod(fr, ${ATLAS_COLS}.0);
  float row = floor(fr / ${ATLAS_COLS}.0 + 0.001);
  vec2 cuv = mix(vec2(0.015), vec2(0.985), position.xy + 0.5);
  vUv = (vec2(col, row) + vec2(cuv.x, 1.0 - cuv.y)) / ${ATLAS_COLS}.0;
  vCol = vec4(aCol.rgb, alpha);
  vAdd = aX.z;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec4 vCol;
varying float vAdd;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec4 tx = texture2D(uMap, vUv);
  float a = tx.a * vCol.a;
  if (a < 0.012) discard;
  gl_FragColor = vec4(tx.rgb * vCol.rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vAdd));
}`;

export class QuadSystem {
  readonly mesh: THREE.Mesh;
  time = 0;

  // --- per-write modifiers (auto reset) ---
  rot = 0;
  rotVel = 0;
  /** Seconds to grow from size0 to size1 (0 = start at size1). */
  grow = 0;
  fadeIn = 0;
  fadeOut = 0;
  pulse = 0;
  pulseFreq = 0;
  add = 0;
  /** Offset along the normal (anti z-fight). */
  lift = 0.012;
  r = 1;
  g = 1;
  b = 1;
  a = 1;
  delay = 0;

  private readonly data: Float32Array;
  private readonly buf: THREE.InstancedInterleavedBuffer;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly range = { start: 0, count: 0 };
  private readonly ringStart: number[] = [];
  private readonly ringSize: number[] = [];
  private readonly ringHead: number[] = [];
  private readonly persistStart: number;
  private readonly free: Int32Array;
  private freeTop = 0;
  private dirtyLo = 1 << 30;
  private dirtyHi = -1;

  constructor(ringSizes: number[], persistent: number, renderOrder = 10) {
    let total = 0;
    for (const n of ringSizes) {
      this.ringStart.push(total);
      this.ringSize.push(n);
      this.ringHead.push(0);
      total += n;
    }
    this.persistStart = total;
    this.free = new Int32Array(Math.max(1, persistent));
    for (let i = 0; i < persistent; i++) this.free[i] = total + persistent - 1 - i;
    this.freeTop = persistent;
    total += persistent;
    total = Math.max(1, total);
    this.data = new Float32Array(total * STRIDE);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const buf = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
    buf.setUsage(THREE.DynamicDrawUsage);
    buf.onUpload(() => {
      this.dirtyLo = 1 << 30;
      this.dirtyHi = -1;
    });
    const names = ['aP0', 'aN', 'aS', 'aM', 'aX', 'aCol'];
    for (let i = 0; i < names.length; i++) geo.setAttribute(names[i], new THREE.InterleavedBufferAttribute(buf, 4, i * 4));
    geo.instanceCount = total;
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uMap: { value: null } }]);
    uniforms.uMap.value = acquireAtlas();
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      premultipliedAlpha: true,
      blending: THREE.NormalBlending,
      fog: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    mesh.matrixAutoUpdate = false;
    mesh.name = 'fx-quads';
    mesh.raycast = () => {};
    this.mesh = mesh;
    this.geo = geo;
    this.mat = mat;
    this.buf = buf;
  }

  color(hex: number, alpha = 1): void {
    this.r = linR(hex);
    this.g = linG(hex);
    this.b = linB(hex);
    this.a = alpha;
  }

  private write(i: number, frame: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, size0: number, size1: number, life: number): void {
    const d = this.data;
    let o = i * STRIDE;
    d[o++] = x;
    d[o++] = y;
    d[o++] = z;
    d[o++] = this.time + this.delay;
    d[o++] = nx;
    d[o++] = ny;
    d[o++] = nz;
    d[o++] = life;
    d[o++] = size0;
    d[o++] = size1;
    d[o++] = this.grow;
    d[o++] = this.rot;
    d[o++] = frame;
    d[o++] = this.fadeIn;
    d[o++] = this.fadeOut;
    d[o++] = this.rotVel;
    d[o++] = this.pulse;
    d[o++] = this.pulseFreq;
    d[o++] = this.add;
    d[o++] = this.lift;
    d[o++] = this.r;
    d[o++] = this.g;
    d[o++] = this.b;
    d[o] = this.a;
    if (i < this.dirtyLo) this.dirtyLo = i;
    if (i > this.dirtyHi) this.dirtyHi = i;
    this.rot = 0;
    this.rotVel = 0;
    this.grow = 0;
    this.fadeIn = 0;
    this.fadeOut = 0;
    this.pulse = 0;
    this.pulseFreq = 0;
    this.add = 0;
    this.lift = 0.012;
    this.r = 1;
    this.g = 1;
    this.b = 1;
    this.a = 1;
    this.delay = 0;
  }

  /** Transient quad in ring buffer `ring` (size animates size0 -> size1 over `grow` seconds). */
  emit(ring: number, frame: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, size0: number, size1: number, life: number): void {
    const h = this.ringHead[ring];
    this.ringHead[ring] = h + 1 === this.ringSize[ring] ? 0 : h + 1;
    this.write(this.ringStart[ring] + h, frame, x, y, z, nx, ny, nz, size0, size1, life);
  }

  /** Reserves a persistent slot (-1 when the pool is exhausted). */
  alloc(): number {
    if (this.freeTop === 0) return -1;
    return this.free[--this.freeTop];
  }

  /** (Re)writes a persistent slot using the current modifiers. It lives until `release` or the next `set`. */
  set(slot: number, frame: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, size0: number, size1: number): void {
    if (slot < 0) return;
    this.write(slot, frame, x, y, z, nx, ny, nz, size0, size1, FOREVER);
  }

  /** Hides a persistent slot but keeps it reserved. */
  hide(slot: number): void {
    if (slot < 0) return;
    this.data[slot * STRIDE + 7] = 0;
    if (slot < this.dirtyLo) this.dirtyLo = slot;
    if (slot > this.dirtyHi) this.dirtyHi = slot;
  }

  release(slot: number): void {
    if (slot < this.persistStart) return;
    this.hide(slot);
    this.free[this.freeTop++] = slot;
  }

  update(dtS: number): void {
    this.time += dtS;
    this.mat.uniforms.uTime.value = this.time;
    if (this.dirtyHi >= 0) {
      const ranges = this.buf.updateRanges;
      ranges.length = 0;
      this.range.start = this.dirtyLo * STRIDE;
      this.range.count = (this.dirtyHi - this.dirtyLo + 1) * STRIDE;
      ranges.push(this.range);
      this.buf.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
    releaseAtlas();
  }
}
