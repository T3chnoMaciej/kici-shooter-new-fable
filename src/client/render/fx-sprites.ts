/**
 * Kici-Shooter 67 - stateless GPU billboard particles.
 *
 * Every particle is written ONCE into a ring buffer (start position, velocity, birth time, ...);
 * the vertex shader integrates the motion analytically from a single `uTime` uniform.
 * => zero per-frame CPU work, zero per-frame allocations, exactly one draw call per system,
 *    and only the freshly spawned slice of the buffer is uploaded.
 *
 * Output is premultiplied so normal ("comic sticker") and additive (glow) particles share the draw call.
 */
import * as THREE from 'three';
import { ATLAS_COLS, acquireAtlas, linB, linG, linR, releaseAtlas } from './fx-atlas';

const STRIDE = 24;

const VERT = /* glsl */ `
attribute vec4 aP0;
attribute vec4 aV0;
attribute vec4 aS;
attribute vec4 aR;
attribute vec4 aW;
attribute vec4 aCol;
uniform float uTime;
varying vec2 vUv;
varying vec4 vCol;
varying float vAdd;
#include <common>
#include <fog_pars_vertex>
void main() {
  float t = uTime - aP0.w;
  float life = aV0.w;
  vUv = vec2(0.0);
  vCol = vec4(0.0);
  vAdd = 0.0;
  if (t < 0.0 || t >= life) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float u = t / life;
  float k = aS.w;
  float ek = exp(-k * t);
  float te = k > 0.001 ? (1.0 - ek) / k : t;
  vec3 p = aP0.xyz + aV0.xyz * te;
  float fall = k > 0.001 ? (t - te) / k : 0.5 * t * t;
  p.y -= aS.z * fall;
  float ph = aR.x * 5.0 + aP0.w * 3.7;
  float wa = aW.x;
  if (wa != 0.0) {
    float wf = aW.y;
    p.x += wa * sin(t * wf + ph);
    p.z += wa * cos(t * wf * 0.87 + ph * 1.3);
    p.y += wa * 0.35 * sin(t * wf * 1.31 + ph * 2.1);
  }
  float shrinkMode = step(1.5, aW.w);
  vAdd = aW.w - 2.0 * shrinkMode;
  float eo = 1.0 - (1.0 - u) * (1.0 - u);
  float s = mix(aS.x, aS.y, eo);
  s *= min(1.0, t / 0.04) * (1.0 + 0.3 * exp(-t * 18.0));
  float endFade = 1.0 - smoothstep(0.62, 1.0, u);
  float alpha = aCol.a;
  if (shrinkMode > 0.5) s *= endFade; else alpha *= endFade;
  vec2 sz = vec2(s);
  float rot = aR.x + aR.y * t;
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  float stretch = aR.w;
  if (stretch > 0.0) {
    vec3 vel = aV0.xyz * ek;
    vel.y -= aS.z * te;
    vec3 vv = (viewMatrix * vec4(vel, 0.0)).xyz;
    rot = atan(vv.y, vv.x + 0.00001);
    sz.x *= stretch;
  }
  float fl = aW.z;
  if (fl != 0.0) sz.x *= cos(t * fl + ph);
  vec2 c = position.xy * sz;
  float cs = cos(rot);
  float sn = sin(rot);
  mvPosition.xy += vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
  gl_Position = projectionMatrix * mvPosition;
  float fr = aR.z;
  float col = mod(fr, ${ATLAS_COLS}.0);
  float row = floor(fr / ${ATLAS_COLS}.0 + 0.001);
  vec2 cuv = mix(vec2(0.015), vec2(0.985), position.xy + 0.5);
  vUv = (vec2(col, row) + vec2(cuv.x, 1.0 - cuv.y)) / ${ATLAS_COLS}.0;
  vCol = vec4(aCol.rgb, alpha);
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

export class SpriteSystem {
  readonly mesh: THREE.Mesh;
  readonly cap: number;
  /** Shader clock (seconds). */
  time = 0;

  // --- per-emit modifiers (auto reset to defaults after every emit) ---
  /** Downward acceleration m/s2. */
  gravity = 0;
  /** Linear drag 1/s. */
  drag = 0;
  rot = 0;
  rotVel = 0;
  /** > 0: quad is aligned to its screen-space velocity and stretched by this factor along it. */
  stretch = 0;
  wobble = 0;
  wobbleFreq = 0;
  /** Paper-flip rate (rad/s) for confetti style tumbling. */
  flip = 0;
  /** 0 = normal blend, 1 = additive. */
  add = 0;
  /** true: shrink to nothing at the end of life (comic), false: fade alpha. */
  shrink = true;
  r = 1;
  g = 1;
  b = 1;
  a = 1;
  /** Spawn delay in seconds. */
  delay = 0;

  private readonly data: Float32Array;
  private readonly buf: THREE.InstancedInterleavedBuffer;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly range = { start: 0, count: 0 };
  private head = 0;
  private dirtyLo = 1 << 30;
  private dirtyHi = -1;

  constructor(cap: number, renderOrder = 12) {
    this.cap = cap;
    this.data = new Float32Array(cap * STRIDE);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const buf = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
    buf.setUsage(THREE.DynamicDrawUsage);
    buf.onUpload(() => {
      this.dirtyLo = 1 << 30;
      this.dirtyHi = -1;
    });
    const names = ['aP0', 'aV0', 'aS', 'aR', 'aW', 'aCol'];
    for (let i = 0; i < names.length; i++) geo.setAttribute(names[i], new THREE.InterleavedBufferAttribute(buf, 4, i * 4));
    geo.instanceCount = cap;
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
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    mesh.matrixAutoUpdate = false;
    mesh.name = 'fx-sprites';
    mesh.raycast = () => {};
    this.mesh = mesh;
    this.geo = geo;
    this.mat = mat;
    this.buf = buf;
  }

  /** Sets the tint from an sRGB hex colour. */
  color(hex: number, alpha = 1): void {
    this.r = linR(hex);
    this.g = linG(hex);
    this.b = linB(hex);
    this.a = alpha;
  }

  /** Spawns one particle using the current modifiers, then resets the modifiers. */
  emit(frame: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size0: number, size1: number): void {
    const i = this.head;
    this.head = i + 1 === this.cap ? 0 : i + 1;
    const d = this.data;
    let o = i * STRIDE;
    d[o++] = x;
    d[o++] = y;
    d[o++] = z;
    d[o++] = this.time + this.delay;
    d[o++] = vx;
    d[o++] = vy;
    d[o++] = vz;
    d[o++] = life;
    d[o++] = size0;
    d[o++] = size1;
    d[o++] = this.gravity;
    d[o++] = this.drag;
    d[o++] = this.rot;
    d[o++] = this.rotVel;
    d[o++] = frame;
    d[o++] = this.stretch;
    d[o++] = this.wobble;
    d[o++] = this.wobbleFreq;
    d[o++] = this.flip;
    d[o++] = this.add + (this.shrink ? 2 : 0);
    d[o++] = this.r;
    d[o++] = this.g;
    d[o++] = this.b;
    d[o] = this.a;
    if (i < this.dirtyLo) this.dirtyLo = i;
    if (i > this.dirtyHi) this.dirtyHi = i;
    // reset modifiers
    this.gravity = 0;
    this.drag = 0;
    this.rot = 0;
    this.rotVel = 0;
    this.stretch = 0;
    this.wobble = 0;
    this.wobbleFreq = 0;
    this.flip = 0;
    this.add = 0;
    this.shrink = true;
    this.r = 1;
    this.g = 1;
    this.b = 1;
    this.a = 1;
    this.delay = 0;
  }

  /** Advances the shader clock and schedules the upload of freshly spawned particles. */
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

  /** Kills every particle. */
  clear(): void {
    this.data.fill(0);
    this.dirtyLo = 0;
    this.dirtyHi = this.cap - 1;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
    releaseAtlas();
  }
}
