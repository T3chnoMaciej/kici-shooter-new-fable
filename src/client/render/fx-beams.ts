/**
 * Kici-Shooter 67 - tracer beams. Camera-facing ribbons between two world points, one draw call.
 * Every tracer kind is drawn procedurally in the fragment shader (flat colours + ink outlines):
 *   0 kibble   brown pellets flying fast          4 star     white-grey tapered streak
 *   1 yarn     colourful wavy thread              5 slipper  plaid streak
 *   2 water    light-blue droplets                6 rainbow  FAT animated rainbow, lingers
 *   3 laser    thin red beam with glow
 */
import * as THREE from 'three';
import { INK } from './toon';
import { RAINBOW, linB, linG, linR } from './fx-atlas';

const STRIDE = 16;

export const BEAM = { KIBBLE: 0, YARN: 1, WATER: 2, LASER: 3, STAR: 4, SLIPPER: 5, RAINBOW: 6 } as const;

const VERT = /* glsl */ `
attribute vec4 aA;
attribute vec4 aB;
attribute vec4 aC;
attribute vec4 aCol;
uniform float uTime;
uniform float uPx;
varying vec2 vP;
varying vec4 vI;
varying vec4 vCol;
varying float vSeed;
#include <common>
#include <fog_pars_vertex>
void main() {
  float t = uTime - aA.w;
  float life = aB.w;
  vP = vec2(0.0);
  vI = vec4(0.0);
  vCol = vec4(0.0);
  vSeed = 0.0;
  if (t < 0.0 || t >= life) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 d = aB.xyz - aA.xyz;
  float len = max(length(d), 0.001);
  vec3 P = aA.xyz + d * position.x;
  vec3 side = cross(d, cameraPosition - P);
  float sl = length(side);
  side = sl > 0.00001 ? side / sl : vec3(1.0, 0.0, 0.0);
  float w = aC.x;
  float kind = aC.y;
  float u = t / life;
  if (kind > 5.5) {
    float pu = clamp(t / 0.1, 0.0, 1.0) - 1.0;
    float pop = 1.0 + 3.6 * pu * pu * pu + 2.6 * pu * pu;
    float sh = smoothstep(0.5, 1.0, u);
    w *= pop * (1.0 - sh * sh * 0.96);
  }
  vec4 mv0 = viewMatrix * vec4(P, 1.0);
  w = max(w, max(-mv0.z, 0.0) * uPx * aC.w);
  P += side * position.y * w;
  vec4 mvPosition = viewMatrix * vec4(P, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vP = vec2(position.x * len, position.y * 2.0);
  vI = vec4(kind, t, life, len);
  vCol = aCol;
  vSeed = aC.z;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform vec3 uInk;
uniform vec3 uRainbow[6];
uniform vec3 uYellow;
uniform vec3 uWaterEdge;
varying vec2 vP;
varying vec4 vI;
varying vec4 vCol;
varying float vSeed;
#include <common>
#include <fog_pars_fragment>
void main() {
  float kind = vI.x;
  float t = vI.y;
  float life = vI.z;
  float len = vI.w;
  float u = t / life;
  float x = vP.x;
  float y = vP.y;
  float ay = abs(y);
  vec3 col = vCol.rgb;
  float a = 0.0;
  float add = 0.0;
  if (kind < 0.5 || (kind > 1.5 && kind < 2.5) || (kind > 3.5 && kind < 5.5)) {
    // a head racing from the muzzle to the hit point, dragging a short window behind it
    float travel = life * 0.68;
    float h = len * min(t / travel, 1.0);
    float fadeT = 1.0 - clamp((t - travel) / (life - travel), 0.0, 1.0);
    float win = kind < 0.5 ? 3.4 : (kind < 2.5 ? 2.8 : (kind < 4.5 ? 4.0 : 1.7));
    win = min(win, len) * fadeT;
    float dd = h - x;
    if (dd < 0.0 || dd > win) discard;
    float f = dd / max(win, 0.001);
    if (kind < 0.5) {
      float cx = fract(x * 1.45 + vSeed);
      float px = (cx / 0.6) * 2.0 - 1.0;
      float r2 = px * px + y * y;
      a = (1.0 - smoothstep(0.86, 1.0, r2)) * step(cx, 0.6);
      col = mix(vCol.rgb, uInk, smoothstep(0.42, 0.62, r2));
      col = mix(col, min(vCol.rgb * 1.7, vec3(1.0)), (1.0 - smoothstep(0.0, 0.1, (px - 0.25) * (px - 0.25) + (y - 0.25) * (y - 0.25))) * 0.8);
    } else if (kind < 2.5) {
      float cx = fract(x * 2.1 + vSeed);
      float px = cx * 2.0 - 1.0;
      float size = 1.0 - f * 0.55;
      float r2 = (px * px + y * y) / (size * size);
      a = 1.0 - smoothstep(0.84, 1.0, r2);
      col = mix(vec3(1.0), vCol.rgb, smoothstep(0.04, 0.22, r2));
      col = mix(col, uWaterEdge, smoothstep(0.5, 0.72, r2));
    } else if (kind < 4.5) {
      float hw = 1.0 - f;
      a = 1.0 - smoothstep(hw * 0.75, hw, ay);
      col = mix(vec3(1.0), vCol.rgb, smoothstep(0.15, 0.7, ay / max(hw, 0.01)));
      col = mix(col, uInk, smoothstep(0.72, 0.95, ay / max(hw, 0.01)) * 0.55);
    } else {
      float cap = min(dd, win - dd) * 9.0;
      float edge = max(smoothstep(0.6, 0.76, ay), 1.0 - smoothstep(0.25, 0.5, cap));
      vec3 plaid = vCol.rgb * mix(0.62, 1.0, step(0.5, fract(x * 5.0 + vSeed)));
      plaid = mix(plaid, plaid * 0.62, step(0.5, fract(y * 1.5 + 0.25)) * 0.8);
      plaid = mix(plaid, uYellow, step(0.86, fract(x * 5.0 + vSeed + 0.18)));
      col = mix(plaid, uInk, edge);
      a = (1.0 - smoothstep(0.92, 1.0, ay)) * smoothstep(0.0, 0.15, cap);
    }
  } else if (kind < 1.5) {
    float env = smoothstep(0.0, 0.9, x);
    float wave = sin(x * 6.0 + vSeed * 6.283 - t * 34.0) * 0.52 * env;
    float dl = abs(y - wave);
    if (x < len * smoothstep(0.2, 1.0, u)) discard;
    a = 1.0 - smoothstep(0.38, 0.46, dl);
    col = mix(vCol.rgb, uInk, smoothstep(0.17, 0.27, dl));
    col = mix(col, min(vCol.rgb * 1.5 + 0.12, vec3(1.0)), step(0.55, fract(x * 8.0 + y * 2.0)) * (1.0 - smoothstep(0.08, 0.17, dl)) * 0.7);
  } else if (kind < 3.5) {
    float core = exp(-y * y * 70.0);
    float glow = exp(-y * y * 6.0);
    float f = pow(1.0 - u, 1.4) * (0.86 + 0.14 * sin(t * 80.0 + x * 3.0));
    col = mix(vCol.rgb, vec3(1.0, 0.9, 0.9), core);
    a = clamp(glow * 0.75 + core, 0.0, 1.0) * f * smoothstep(0.0, 0.25, x);
    add = 0.35;
  } else {
    float wob = 1.0 + 0.1 * sin(x * 2.6 - t * 16.0) + 0.05 * sin(x * 7.1 + t * 23.0);
    float taper = 0.3 + 0.7 * smoothstep(0.0, 1.4, x);
    float capEnd = sqrt(clamp((len - x) / 0.45, 0.0, 1.0));
    float ya = y / max(0.82 * wob * taper * capEnd, 0.001);
    float aya = abs(ya);
    if (aya > 1.2) discard;
    float bandF = (ya * 0.5 + 0.5 + 0.035 * sin(x * 4.0 - t * 20.0)) * 6.0;
    int band = int(clamp(floor(bandF), 0.0, 5.0));
    col = uRainbow[band];
    // shimmer chevrons racing along the beam
    float sh = step(0.8, fract(x * 0.6 - t * 6.0 - aya * 0.35));
    col = mix(col, vec3(1.0), sh * 0.5);
    // white twinkles
    vec2 q = vec2(fract(x * 0.8 - t * 9.0 + floor(bandF) * 0.37) - 0.5, fract(bandF) - 0.5);
    float tw = 1.0 - smoothstep(0.03, 0.09, abs(q.x) * 0.6 + abs(q.y) * 0.5);
    col = mix(col, vec3(1.0), tw);
    col = mix(col, uInk, smoothstep(0.985, 1.03, aya));
    col = mix(col, vec3(1.0), 1.0 - smoothstep(0.0, 0.11, t));
    a = 1.0 - smoothstep(1.15, 1.2, aya);
  }
  if (a < 0.012) discard;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - add));
}`;

function lin(hex: number): THREE.Vector3 {
  return new THREE.Vector3(linR(hex), linG(hex), linB(hex));
}

export class BeamSystem {
  readonly mesh: THREE.Mesh;
  time = 0;
  private readonly cap: number;
  private readonly data: Float32Array;
  private readonly buf: THREE.InstancedInterleavedBuffer;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly range = { start: 0, count: 0 };
  private head = 0;
  private dirtyLo = 1 << 30;
  private dirtyHi = -1;

  constructor(cap: number, renderOrder = 11) {
    this.cap = cap;
    this.data = new Float32Array(cap * STRIDE);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0, 0, 0.5, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const buf = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
    buf.setUsage(THREE.DynamicDrawUsage);
    buf.onUpload(() => {
      this.dirtyLo = 1 << 30;
      this.dirtyHi = -1;
    });
    const names = ['aA', 'aB', 'aC', 'aCol'];
    for (let i = 0; i < names.length; i++) geo.setAttribute(names[i], new THREE.InterleavedBufferAttribute(buf, 4, i * 4));
    geo.instanceCount = cap;
    const uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uPx: { value: 0.002 },
        uInk: { value: lin(INK) },
        uRainbow: { value: RAINBOW.map(lin) },
        uYellow: { value: lin(0xffd23f) },
        uWaterEdge: { value: lin(0x4c8fe6) },
      },
    ]);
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
    mesh.name = 'fx-beams';
    mesh.raycast = () => {};
    this.mesh = mesh;
    this.geo = geo;
    this.mat = mat;
    this.buf = buf;
  }

  emit(kind: number, fx: number, fy: number, fz: number, tx: number, ty: number, tz: number, width: number, life: number, hex: number, seed: number, minPx: number): void {
    const i = this.head;
    this.head = i + 1 === this.cap ? 0 : i + 1;
    const d = this.data;
    let o = i * STRIDE;
    d[o++] = fx;
    d[o++] = fy;
    d[o++] = fz;
    d[o++] = this.time;
    d[o++] = tx;
    d[o++] = ty;
    d[o++] = tz;
    d[o++] = life;
    d[o++] = width;
    d[o++] = kind;
    d[o++] = seed;
    d[o++] = minPx;
    d[o++] = linR(hex);
    d[o++] = linG(hex);
    d[o++] = linB(hex);
    d[o] = 1;
    if (i < this.dirtyLo) this.dirtyLo = i;
    if (i > this.dirtyHi) this.dirtyHi = i;
  }

  /** `pxScale` = world size of one pixel at 1 m distance (2 * tan(fov / 2) / viewportHeight). */
  update(dtS: number, pxScale: number): void {
    this.time += dtS;
    this.mat.uniforms.uTime.value = this.time;
    this.mat.uniforms.uPx.value = pxScale;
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
  }
}
