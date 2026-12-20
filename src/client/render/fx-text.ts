/**
 * Kici-Shooter 67 - comic lettering + floating damage numbers. One draw call for all text.
 *
 * A 1024x1024 canvas atlas: 14 cached comic-text slots (LRU, drawn on demand) and one row of digit glyphs.
 * Everything is drawn white with a thick ink outline, so the per-instance tint colours it like a marker.
 * Instances are written once into a ring buffer and animated in the vertex shader (pop-in with overshoot,
 * float up, fade), like the other fx systems.
 */
import * as THREE from 'three';
import { INK } from './toon';
import { linB, linG, linR, rs } from './fx-atlas';

const STRIDE = 20;
const SIZE = 1024;
const SLOT_W = 512;
const SLOT_H = 128;
const SLOT_COLS = 2;
const SLOT_ROWS = 7;
const SLOTS = SLOT_COLS * SLOT_ROWS;
const GLYPH_Y = SLOT_ROWS * SLOT_H;
const GLYPH_W = 80;
const GLYPH_H = 128;
const GLYPHS = '0123456789!';
const BANG = 10;
const FONT = "'Baloo 2', 'Fredoka', 'Nunito', 'Comic Sans MS', 'Trebuchet MS', 'Arial Rounded MT Bold', sans-serif";
const INK_CSS = `#${INK.toString(16).padStart(6, '0')}`;

const VERT = /* glsl */ `
attribute vec4 aP;
attribute vec4 aM;
attribute vec4 aS;
attribute vec4 aUV;
attribute vec4 aCol;
uniform float uTime;
varying vec2 vUv;
varying vec4 vCol;
#include <common>
#include <fog_pars_vertex>
void main() {
  float t = uTime - aP.w;
  float life = aM.y;
  vUv = vec2(0.0);
  vCol = vec4(0.0);
  if (t < 0.0 || t >= life) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float u = t / life;
  float pu = clamp(t / 0.2, 0.0, 1.0) - 1.0;
  float s = 1.0 + 3.9 * pu * pu * pu + 2.9 * pu * pu;
  vec3 wp = aP.xyz;
  wp.y += aM.x * t;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  float dist = -mvPosition.z;
  if (aM.w > 0.0) s *= clamp(dist / aM.w, 1.0, 3.5);
  float rot = aM.z * (1.0 + 0.35 * sin(t * 7.0));
  vec2 c = (position.xy * aS.xy + aS.zw) * s;
  float cs = cos(rot);
  float sn = sin(rot);
  mvPosition.xy += vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
  // pull towards the camera so lettering is not swallowed by the cat it is attached to
  mvPosition.z = min(mvPosition.z + 0.45, -0.15);
  gl_Position = projectionMatrix * mvPosition;
  vUv = mix(aUV.xy, aUV.zw, vec2(position.x + 0.5, 0.5 - position.y));
  vCol = vec4(aCol.rgb, aCol.a * (1.0 - smoothstep(0.72, 1.0, u)));
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec4 vCol;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec4 tx = texture2D(uMap, vUv);
  float a = tx.a * vCol.a;
  if (a < 0.012) discard;
  gl_FragColor = vec4(tx.rgb * vCol.rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a);
}`;

interface Slot {
  text: string;
  /** Half width of the drawn lettering in canvas px. */
  half: number;
  used: number;
}

export class TextSystem {
  readonly mesh: THREE.Mesh;
  time = 0;
  private readonly cap: number;
  private readonly data: Float32Array;
  private readonly buf: THREE.InstancedInterleavedBuffer;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly tex: THREE.CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly range = { start: 0, count: 0 };
  private readonly slots: Slot[] = [];
  private readonly byText = new Map<string, number>();
  private clock = 0;
  private head = 0;
  private dirtyLo = 1 << 30;
  private dirtyHi = -1;

  constructor(cap: number, renderOrder = 14) {
    this.cap = cap;
    this.data = new Float32Array(cap * STRIDE);
    const cv = document.createElement('canvas');
    cv.width = SIZE;
    cv.height = SIZE;
    this.ctx = cv.getContext('2d')!;
    for (let i = 0; i < SLOTS; i++) this.slots.push({ text: '', half: 0, used: -1 });
    this.drawGlyphs();
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    tex.premultiplyAlpha = false;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 2;
    tex.needsUpdate = true;
    this.tex = tex;

    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const buf = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
    buf.setUsage(THREE.DynamicDrawUsage);
    buf.onUpload(() => {
      this.dirtyLo = 1 << 30;
      this.dirtyHi = -1;
    });
    const names = ['aP', 'aM', 'aS', 'aUV', 'aCol'];
    for (let i = 0; i < names.length; i++) geo.setAttribute(names[i], new THREE.InterleavedBufferAttribute(buf, 4, i * 4));
    geo.instanceCount = cap;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uMap: { value: tex } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      premultipliedAlpha: true,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    mesh.matrixAutoUpdate = false;
    mesh.name = 'fx-text';
    mesh.raycast = () => {};
    this.mesh = mesh;
    this.geo = geo;
    this.mat = mat;
    this.buf = buf;
  }

  /** Comic lettering: ink shadow + thick ink outline + white fill with a soft lower shade. */
  private letter(text: string, x: number, y: number, px: number, outline: number): void {
    const c = this.ctx;
    c.font = `900 ${px}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.strokeStyle = INK_CSS;
    c.fillStyle = INK_CSS;
    c.lineWidth = outline * 2;
    c.strokeText(text, x + outline * 0.45, y + outline * 0.6);
    c.strokeText(text, x, y);
    const g = c.createLinearGradient(0, y - px * 0.42, 0, y + px * 0.42);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.55, '#ffffff');
    g.addColorStop(0.56, '#ddd8e8');
    g.addColorStop(1, '#ddd8e8');
    c.fillStyle = g;
    c.fillText(text, x, y);
  }

  private drawGlyphs(): void {
    const c = this.ctx;
    for (let i = 0; i < GLYPHS.length; i++) {
      c.save();
      c.beginPath();
      c.rect(i * GLYPH_W, GLYPH_Y, GLYPH_W, GLYPH_H);
      c.clip();
      this.letter(GLYPHS[i], i * GLYPH_W + GLYPH_W / 2 - 2, GLYPH_Y + GLYPH_H / 2 + 2, 92, 8);
      c.restore();
    }
  }

  private slotFor(text: string): number {
    this.clock++;
    const hit = this.byText.get(text);
    if (hit !== undefined) {
      this.slots[hit].used = this.clock;
      return hit;
    }
    let idx = 0;
    for (let i = 1; i < SLOTS; i++) if (this.slots[i].used < this.slots[idx].used) idx = i;
    const slot = this.slots[idx];
    if (slot.text) this.byText.delete(slot.text);
    const c = this.ctx;
    const x0 = (idx % SLOT_COLS) * SLOT_W;
    const y0 = Math.floor(idx / SLOT_COLS) * SLOT_H;
    c.save();
    c.clearRect(x0, y0, SLOT_W, SLOT_H);
    c.beginPath();
    c.rect(x0, y0, SLOT_W, SLOT_H);
    c.clip();
    let px = 86;
    const outline = 10;
    c.font = `900 ${px}px ${FONT}`;
    let w = c.measureText(text).width;
    const maxW = SLOT_W - outline * 5;
    if (w > maxW) {
      px = Math.max(22, Math.floor((px * maxW) / w));
      c.font = `900 ${px}px ${FONT}`;
      w = c.measureText(text).width;
    }
    this.letter(text, x0 + SLOT_W / 2 - 2, y0 + SLOT_H / 2 + 2, px, outline);
    c.restore();
    slot.text = text;
    slot.half = Math.min(SLOT_W / 2, w / 2 + outline * 2.2);
    slot.used = this.clock;
    this.byText.set(text, idx);
    this.tex.needsUpdate = true;
    return idx;
  }

  private write(x: number, y: number, z: number, rise: number, life: number, rot: number, ref: number, w: number, h: number, ox: number, oy: number, u0: number, v0: number, u1: number, v1: number, hex: number): void {
    const i = this.head;
    this.head = i + 1 === this.cap ? 0 : i + 1;
    const d = this.data;
    let o = i * STRIDE;
    d[o++] = x;
    d[o++] = y;
    d[o++] = z;
    d[o++] = this.time;
    d[o++] = rise;
    d[o++] = life;
    d[o++] = rot;
    d[o++] = ref;
    d[o++] = w;
    d[o++] = h;
    d[o++] = ox;
    d[o++] = oy;
    d[o++] = u0;
    d[o++] = v0;
    d[o++] = u1;
    d[o++] = v1;
    d[o++] = linR(hex);
    d[o++] = linG(hex);
    d[o++] = linB(hex);
    d[o] = 1;
    if (i < this.dirtyLo) this.dirtyLo = i;
    if (i > this.dirtyHi) this.dirtyHi = i;
  }

  /** Big comic lettering that pops in with an overshoot, floats up and fades (~1.25 s). */
  comic(x: number, y: number, z: number, text: string, hex: number, scale: number): void {
    if (!text) return;
    const idx = this.slotFor(text);
    const slot = this.slots[idx];
    const cx = (idx % SLOT_COLS) * SLOT_W + SLOT_W / 2;
    const y0 = Math.floor(idx / SLOT_COLS) * SLOT_H;
    const h = 0.62 * scale;
    const w = (h * slot.half * 2) / SLOT_H;
    this.write(x, y, z, 0.42, 1.25, 0.1 * rs() + (rs() > 0 ? 0.07 : -0.07), 11, w, h, 0, 0, (cx - slot.half) / SIZE, (y0 + 1) / SIZE, (cx + slot.half) / SIZE, (y0 + SLOT_H - 1) / SIZE, hex);
  }

  private glyph(g: number, x: number, y: number, z: number, rise: number, life: number, rot: number, h: number, ox: number, hex: number): void {
    const w = (h * GLYPH_W) / GLYPH_H;
    this.write(x, y, z, rise, life, rot, 7, w, h, ox, 0, (g * GLYPH_W + 1) / SIZE, (GLYPH_Y + 1) / SIZE, ((g + 1) * GLYPH_W - 1) / SIZE, (GLYPH_Y + GLYPH_H - 1) / SIZE, hex);
  }

  /** Floating damage number. Headshots: bigger, yellow digits with a red "!". */
  number(x: number, y: number, z: number, dmg: number, head: boolean): void {
    const v = Math.max(1, Math.min(999, Math.round(dmg)));
    const n = v >= 100 ? 3 : v >= 10 ? 2 : 1;
    const h = head ? 0.5 : v >= 50 ? 0.4 : 0.33;
    const adv = h * 0.4;
    const life = head ? 1.05 : 0.85;
    const rise = head ? 1.25 : 1.0;
    const rot = 0.12 * rs();
    const px = x + 0.16 * rs();
    const py = y + 0.12 * rs();
    const total = n + (head ? 1 : 0);
    const hex = head ? 0xffd23f : v >= 50 ? 0xff8a3c : 0xffffff;
    let k = 0;
    if (n === 3) this.glyph(Math.floor(v / 100), px, py, z, rise, life, rot, h, (k++ - (total - 1) / 2) * adv, hex);
    if (n >= 2) this.glyph(Math.floor(v / 10) % 10, px, py, z, rise, life, rot, h, (k++ - (total - 1) / 2) * adv, hex);
    this.glyph(v % 10, px, py, z, rise, life, rot, h, (k++ - (total - 1) / 2) * adv, hex);
    if (head) this.glyph(BANG, px, py, z, rise, life, rot, h, (k - (total - 1) / 2) * adv - h * 0.06, 0xe8413c);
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
    this.tex.dispose();
    this.byText.clear();
  }
}
