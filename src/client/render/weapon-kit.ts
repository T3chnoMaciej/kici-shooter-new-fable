/**
 * Kici-Shooter 67 - weapon construction kit.
 *
 * Weapons are described as lists of simple procedural parts (boxes, cylinders, lathes, extruded
 * side profiles). The kit BAKES every part into a handful of merged meshes per weapon:
 *   - 'atlas'  : everything opaque (vertex colours x a small decal atlas) - one draw call
 *   - 'skin'   : the recolourable body when a non-default skin is active - one draw call
 *   - 'glass'  : translucent shells (bottles, kibble magazine) - one draw call
 *   - 'lights' : the string of fairy lights of the 'lampki' skin - one draw call
 *   - 'glow'   : emissive bits (laser lens, rainbow barrel)
 *   - one welded, pre-displaced ink hull (outline) per node - one draw call
 * so a third-person weapon costs 2-8 draw calls instead of 60.
 *
 * All materials come from toon.ts (toonMaterial + addOutline) so weapons match the rest of the book.
 */
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SkinId } from '../../shared/types';
import { addOutline, canvasTexture, INK, toonMaterial } from './toon';

// ---------------------------------------------------------------------------
// Cached primitive geometries (never mutate what these return)
// ---------------------------------------------------------------------------

const geos = new Map<string, THREE.BufferGeometry>();

export function G(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geos.get(key);
  if (!g) {
    g = make();
    geos.set(key, g);
  }
  return g;
}

export const box = (w: number, h: number, d: number): THREE.BufferGeometry => G(`box|${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));

/** Cylinder along Z. rFront is the radius at the -Z (muzzle) end. */
export const cyl = (rFront: number, rBack: number, len: number, seg = 12, open = false): THREE.BufferGeometry =>
  G(`cyl|${rFront}|${rBack}|${len}|${seg}|${open ? 1 : 0}`, () => new THREE.CylinderGeometry(rFront, rBack, len, seg, 1, open).rotateX(-Math.PI / 2));

/** Cylinder along Y. */
export const cylY = (rTop: number, rBot: number, h: number, seg = 12, open = false): THREE.BufferGeometry =>
  G(`cylY|${rTop}|${rBot}|${h}|${seg}|${open ? 1 : 0}`, () => new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open));

/** Open cylinder arc along Z used for curved stickers. Angle 0 = +Y (top), 90 deg = +X. */
export const arcZ = (r: number, len: number, centerDeg: number, widthDeg: number, seg = 6): THREE.BufferGeometry =>
  G(`arcZ|${r}|${len}|${centerDeg}|${widthDeg}|${seg}`, () =>
    new THREE.CylinderGeometry(r, r, len, seg, 1, true, ((centerDeg - widthDeg / 2) * Math.PI) / 180, (widthDeg * Math.PI) / 180).rotateX(-Math.PI / 2),
  );

/** Open cylinder arc along Y. Angle 0 = +Z, 90 deg = +X. */
export const arcY = (r: number, h: number, centerDeg: number, widthDeg: number, seg = 6): THREE.BufferGeometry =>
  G(`arcY|${r}|${h}|${centerDeg}|${widthDeg}|${seg}`, () =>
    new THREE.CylinderGeometry(r, r, h, seg, 1, true, ((centerDeg - widthDeg / 2) * Math.PI) / 180, (widthDeg * Math.PI) / 180),
  );

export const sph = (r: number, w = 12, h = 8): THREE.BufferGeometry => G(`sph|${r}|${w}|${h}`, () => new THREE.SphereGeometry(r, w, h));

/** Spherical sticker patch facing +Z (u to the right, v up when seen from +Z). */
export const patch = (r: number, halfDeg: number, seg = 5): THREE.BufferGeometry =>
  G(`patch|${r}|${halfDeg}|${seg}`, () => {
    const a = (halfDeg * Math.PI) / 180;
    return new THREE.SphereGeometry(r, seg, seg, Math.PI / 2 - a, 2 * a, Math.PI / 2 - a, 2 * a);
  });

export const ico = (r: number, detail = 0): THREE.BufferGeometry => G(`ico|${r}|${detail}`, () => new THREE.IcosahedronGeometry(r, detail));

/** Capsule along Z (total length = len + 2r). */
export const caps = (r: number, len: number, seg = 10): THREE.BufferGeometry =>
  G(`caps|${r}|${len}|${seg}`, () => new THREE.CapsuleGeometry(r, len, 3, seg).rotateX(-Math.PI / 2));

/** Capsule along Y. */
export const capsY = (r: number, len: number, seg = 10): THREE.BufferGeometry => G(`capsY|${r}|${len}|${seg}`, () => new THREE.CapsuleGeometry(r, len, 3, seg));

/** Torus in the XY plane (axis Z). */
export const torus = (R: number, r: number, tube = 6, seg = 14, arc = Math.PI * 2): THREE.BufferGeometry =>
  G(`tor|${R}|${r}|${tube}|${seg}|${arc}`, () => new THREE.TorusGeometry(R, r, tube, seg, arc));

/** Lathe around Y. pts = flat [r0, y0, r1, y1, ...] with increasing y. */
export const lathe = (key: string, pts: number[], seg = 14): THREE.BufferGeometry =>
  G(`lathe|${key}|${seg}`, () => {
    const v: THREE.Vector2[] = [];
    for (let i = 0; i < pts.length; i += 2) v.push(new THREE.Vector2(Math.max(pts[i], 0.00001), pts[i + 1]));
    return new THREE.LatheGeometry(v, seg);
  });

export const plane = (w: number, h: number): THREE.BufferGeometry => G(`pl|${w}|${h}`, () => new THREE.PlaneGeometry(w, h));
export const disc = (r: number, seg = 14): THREE.BufferGeometry => G(`disc|${r}|${seg}`, () => new THREE.CircleGeometry(r, seg));

/** Tube along a smooth curve through pts (flat xyz list). */
export const tube = (key: string, pts: number[], r: number, seg = 12, radial = 5): THREE.BufferGeometry =>
  G(`tube|${key}`, () => {
    const v: THREE.Vector3[] = [];
    for (let i = 0; i < pts.length; i += 3) v.push(new THREE.Vector3(pts[i], pts[i + 1], pts[i + 2]));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v), seg, r, radial, false);
  });

export interface ProfOpts {
  /** Curve tessellation (default 6). */
  curve?: number;
  /** false = keep the shape in the XY plane (extruded along Z). Default true = side profile. */
  side?: boolean;
  bevelSeg?: number;
}

/**
 * Extruded 2D shape with a soft pillow bevel - the main tool for picture-book gun silhouettes.
 * By default the shape is a SIDE VIEW drawn in (forward, up) coordinates: shape x = distance towards
 * the muzzle (-Z), shape y = up, extruded symmetrically along X by `thick`.
 */
export function prof(key: string, draw: (s: THREE.Shape) => void, thick: number, bevel = 0.008, opts: ProfOpts = {}): THREE.BufferGeometry {
  return G(`prof|${key}|${thick}|${bevel}|${opts.side === false ? 0 : 1}`, () => {
    const s = new THREE.Shape();
    draw(s);
    const depth = Math.max(thick - 2 * bevel, 0.0005);
    const g = new THREE.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelOffset: -bevel,
      bevelSegments: opts.bevelSeg ?? 2,
      curveSegments: opts.curve ?? 6,
    });
    g.translate(0, 0, -depth / 2);
    if (opts.side !== false) g.rotateY(Math.PI / 2);
    const out = toCreasedNormals(g, (55 * Math.PI) / 180);
    g.dispose();
    return out;
  });
}

/** Rounded rectangle path. */
export function rrect(s: THREE.Shape | THREE.Path, x0: number, y0: number, x1: number, y1: number, r: number): void {
  s.moveTo(x0 + r, y0);
  s.lineTo(x1 - r, y0);
  s.quadraticCurveTo(x1, y0, x1, y0 + r);
  s.lineTo(x1, y1 - r);
  s.quadraticCurveTo(x1, y1, x1 - r, y1);
  s.lineTo(x0 + r, y1);
  s.quadraticCurveTo(x0, y1, x0, y1 - r);
  s.lineTo(x0, y0 + r);
  s.quadraticCurveTo(x0, y0, x0 + r, y0);
}

/** Closed polygon from a flat [x0, y0, x1, y1, ...] list. */
export function poly(s: THREE.Shape | THREE.Path, pts: number[]): void {
  s.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) s.lineTo(pts[i], pts[i + 1]);
  s.closePath();
}

/** n-point star centred on (cx, cy). */
export function starPath(s: THREE.Shape | THREE.Path, cx: number, cy: number, rOut: number, rIn: number, n = 5, rot = Math.PI / 2): void {
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? rOut : rIn;
    const a = rot + (i * Math.PI) / n;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
}

// ---------------------------------------------------------------------------
// Canvas textures: decal atlas + skin textures
// ---------------------------------------------------------------------------

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

const INK_CSS = '#2a2233';

/** Atlas cells (4 x 4 grid of 128 px). */
export const CELL = {
  white: 0,
  paw: 1,
  yarn: 2,
  wicker: 3,
  floral: 4,
  plaid: 5,
  scales: 6,
  xeye: 7,
  seeds: 8,
  label: 9,
  sticker67: 10,
  warning: 11,
  lens: 12,
  slots: 13,
  cloudFace: 14,
  wood: 15,
} as const;

const ATLAS_N = 4;
const ATLAS_CELL = 128;

function drawPaw(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.28, r * 0.52, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  const toes: [number, number, number][] = [
    [-0.55, -0.2, 0.2],
    [-0.2, -0.55, 0.22],
    [0.2, -0.55, 0.22],
    [0.55, -0.2, 0.2],
  ];
  for (const [x, y, s] of toes) {
    ctx.beginPath();
    ctx.ellipse(cx + x * r, cy + y * r, r * s, r * s * 1.15, x * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFlower(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, petal: string, centre: string): void {
  ctx.fillStyle = petal;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.48, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = centre;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
}

let atlasTex: THREE.CanvasTexture | null = null;

function getAtlas(): THREE.CanvasTexture {
  if (atlasTex) return atlasTex;
  const S = ATLAS_CELL;
  const [canvas, ctx] = makeCanvas(S * ATLAS_N, S * ATLAS_N);
  const rnd = rng(67);
  const cell = (i: number, fn: () => void): void => {
    ctx.save();
    ctx.translate((i % ATLAS_N) * S, Math.floor(i / ATLAS_N) * S);
    ctx.beginPath();
    ctx.rect(0, 0, S, S);
    ctx.clip();
    fn();
    ctx.restore();
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  cell(CELL.white, () => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);
  });

  cell(CELL.paw, () => {
    ctx.fillStyle = '#fffdf6';
    ctx.strokeStyle = INK_CSS;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(64, 64, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawPaw(ctx, 64, 62, 40, '#ff6fa8');
  });

  cell(CELL.yarn, () => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(60,30,70,0.34)';
    ctx.lineWidth = 3.5;
    for (let i = -2; i < 9; i++) {
      ctx.beginPath();
      ctx.moveTo(-10, i * 18 + 6);
      ctx.bezierCurveTo(40, i * 18 - 22, 90, i * 18 + 40, 140, i * 18 + 4);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.0)';
    ctx.strokeStyle = 'rgba(60,30,70,0.2)';
    ctx.lineWidth = 3;
    for (let i = -1; i < 7; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 24, -10);
      ctx.bezierCurveTo(i * 24 + 40, 40, i * 24 - 30, 90, i * 24 + 16, 140);
      ctx.stroke();
    }
  });

  cell(CELL.wicker, () => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);
    const cw = 16;
    const ch = 16;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const over = (x + y) % 2 === 0;
        ctx.fillStyle = over ? '#fff4dd' : '#d8b98a';
        ctx.fillRect(x * cw + 1, y * ch + 1, cw - 2, ch - 2);
        ctx.strokeStyle = 'rgba(90,50,20,0.55)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        if (over) {
          ctx.moveTo(x * cw + 2, y * ch + ch / 2);
          ctx.lineTo(x * cw + cw - 2, y * ch + ch / 2);
        } else {
          ctx.moveTo(x * cw + cw / 2, y * ch + 2);
          ctx.lineTo(x * cw + cw / 2, y * ch + ch - 2);
        }
        ctx.stroke();
      }
    }
    ctx.strokeStyle = 'rgba(90,50,20,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * ch);
      ctx.lineTo(S, i * ch);
      ctx.stroke();
    }
  });

  cell(CELL.floral, () => {
    ctx.fillStyle = '#fff3d6';
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = '#59a857';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(8, 100);
    ctx.bezierCurveTo(40, 70, 80, 110, 122, 60);
    ctx.stroke();
    ctx.fillStyle = '#6cbf62';
    const leaves: [number, number, number][] = [
      [28, 96, 0.6],
      [58, 78, -0.5],
      [96, 98, 0.4],
      [112, 52, -0.9],
    ];
    for (const [x, y, a] of leaves) {
      ctx.beginPath();
      ctx.ellipse(x, y, 11, 5.5, a, 0, Math.PI * 2);
      ctx.fill();
    }
    drawFlower(ctx, 34, 44, 22, '#e86aa6', '#ffd23f');
    drawFlower(ctx, 84, 62, 26, '#ff8fb8', '#ffd23f');
    drawFlower(ctx, 108, 22, 14, '#c45a9a', '#fff3d6');
    drawFlower(ctx, 18, 112, 12, '#c45a9a', '#fff3d6');
    drawFlower(ctx, 62, 112, 11, '#7fd1e8', '#ffffff');
    ctx.fillStyle = '#e86aa6';
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.arc(rnd() * S, rnd() * S, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  cell(CELL.plaid, () => {
    ctx.fillStyle = '#d94a3f';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(40,70,120,0.55)';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(i * 32 + 4, 0, 12, S);
      ctx.fillRect(0, i * 32 + 4, S, 12);
    }
    ctx.fillStyle = 'rgba(255,222,90,0.9)';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(i * 32 + 23, 0, 3, S);
      ctx.fillRect(0, i * 32 + 23, S, 3);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(i * 32 + 9, 0, 2, S);
      ctx.fillRect(0, i * 32 + 9, S, 2);
    }
  });

  cell(CELL.scales, () => {
    ctx.clearRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(20,60,90,0.78)';
    ctx.lineWidth = 5;
    const rw = 32;
    const rh = 21.34;
    for (let row = -1; row < 7; row++) {
      for (let col = -1; col < 5; col++) {
        const x = col * rw + (row % 2 === 0 ? 0 : rw / 2) + rw / 2;
        const y = row * rh;
        ctx.beginPath();
        ctx.arc(x, y, rw / 2, 0.08 * Math.PI, 0.92 * Math.PI);
        ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    const dots: [number, number][] = [
      [20, 30],
      [84, 52],
      [50, 96],
      [108, 108],
    ];
    for (const [x, y] of dots) {
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  cell(CELL.xeye, () => {
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = INK_CSS;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(64, 64, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(40, 40);
    ctx.lineTo(88, 88);
    ctx.moveTo(88, 40);
    ctx.lineTo(40, 88);
    ctx.stroke();
  });

  cell(CELL.seeds, () => {
    // cucumber cross-section: pale flesh, darker rind ring, seeds
    ctx.fillStyle = '#4f9e4a';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#e9f7c0';
    ctx.beginPath();
    ctx.arc(64, 64, 55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cfeaa0';
    ctx.beginPath();
    ctx.arc(64, 64, 33, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbfde6';
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(64 + Math.cos(a) * 22, 64 + Math.sin(a) * 22, 7, 3.6, a, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  cell(CELL.label, () => {
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = '#fffdf6';
    ctx.strokeStyle = INK_CSS;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(8, 10, 112, 108, 20);
    ctx.fill();
    ctx.stroke();
    // little potted plant
    ctx.fillStyle = '#ff8a3c';
    ctx.beginPath();
    ctx.moveTo(42, 84);
    ctx.lineTo(86, 84);
    ctx.lineTo(79, 108);
    ctx.lineTo(49, 108);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3f9a4d';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(64, 84);
    ctx.lineTo(64, 46);
    ctx.stroke();
    ctx.fillStyle = '#59c46b';
    ctx.beginPath();
    ctx.ellipse(46, 56, 18, 9, 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(82, 52, 18, 9, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(64, 34, 9, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    // water drops
    ctx.fillStyle = '#4c8fe6';
    const drops: [number, number][] = [
      [24, 34],
      [104, 30],
      [100, 70],
    ];
    for (const [x, y] of drops) {
      ctx.beginPath();
      ctx.moveTo(x, y - 9);
      ctx.quadraticCurveTo(x + 8, y + 2, x, y + 7);
      ctx.quadraticCurveTo(x - 8, y + 2, x, y - 9);
      ctx.fill();
    }
  });

  cell(CELL.sticker67, () => {
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = '#ffd23f';
    ctx.strokeStyle = INK_CSS;
    ctx.lineWidth = 7;
    ctx.beginPath();
    const n = 12;
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 === 0 ? 58 : 47;
      const a = (i / (n * 2)) * Math.PI * 2;
      const x = 64 + Math.cos(a) * r;
      const y = 64 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e8413c';
    ctx.font = '900 60px "Baloo 2", "Arial Black", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText('67', 64, 68);
    ctx.fillText('67', 64, 68);
  });

  cell(CELL.warning, () => {
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = '#ffd23f';
    ctx.strokeStyle = INK_CSS;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(64, 10);
    ctx.lineTo(120, 112);
    ctx.lineTo(8, 112);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // cat head silhouette + red dot
    ctx.fillStyle = INK_CSS;
    ctx.beginPath();
    ctx.arc(64, 82, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(46, 76);
    ctx.lineTo(48, 52);
    ctx.lineTo(62, 66);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(82, 76);
    ctx.lineTo(80, 52);
    ctx.lineTo(66, 66);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e8413c';
    ctx.beginPath();
    ctx.arc(64, 40, 8, 0, Math.PI * 2);
    ctx.fill();
  });

  cell(CELL.lens, () => {
    ctx.fillStyle = INK_CSS;
    ctx.fillRect(0, 0, S, S);
    const g = ctx.createRadialGradient(52, 50, 6, 64, 64, 58);
    g.addColorStop(0, '#d9f4ff');
    g.addColorStop(0.55, '#6fb7f0');
    g.addColorStop(1, '#3d6fd0');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.ellipse(46, 44, 17, 9, -0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(80, 84, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(232,65,60,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(64, 22);
    ctx.lineTo(64, 106);
    ctx.moveTo(22, 64);
    ctx.lineTo(106, 64);
    ctx.stroke();
  });

  cell(CELL.slots, () => {
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(120,30,80,0.9)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.roundRect(14 + i * 22, 14, 11, 100, 5.5);
      ctx.fill();
    }
  });

  cell(CELL.cloudFace, () => {
    ctx.clearRect(0, 0, S, S);
    ctx.strokeStyle = INK_CSS;
    ctx.lineWidth = 8;
    // happy closed eyes
    ctx.beginPath();
    ctx.arc(38, 58, 13, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(90, 58, 13, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    // smile
    ctx.beginPath();
    ctx.arc(64, 68, 15, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    // cheeks
    ctx.fillStyle = 'rgba(255,126,182,0.95)';
    ctx.beginPath();
    ctx.ellipse(20, 80, 12, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(108, 80, 12, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  cell(CELL.wood, () => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(90,40,10,0.26)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 9; i++) {
      const y = 8 + i * 14 + rnd() * 5;
      ctx.beginPath();
      ctx.moveTo(-4, y);
      ctx.bezierCurveTo(40, y + rnd() * 10 - 5, 90, y + rnd() * 10 - 5, 132, y + rnd() * 6 - 3);
      ctx.stroke();
    }
  });

  atlasTex = canvasTexture(canvas);
  atlasTex.generateMipmaps = false;
  atlasTex.minFilter = THREE.LinearFilter;
  atlasTex.magFilter = THREE.LinearFilter;
  return atlasTex;
}

const skinTex = new Map<string, THREE.CanvasTexture>();

function wrapStroke(ctx: CanvasRenderingContext2D, S: number, fn: (ox: number, oy: number) => void): void {
  for (let ox = -S; ox <= S; ox += S) for (let oy = -S; oy <= S; oy += S) fn(ox, oy);
}

function getSkinTexture(kind: 'scribble' | 'cardboard' | 'gold' | 'sparkle' | 'rainbow' | 'icing' | 'needles'): THREE.CanvasTexture {
  const hit = skinTex.get(kind);
  if (hit) return hit;
  const S = 256;
  const [canvas, ctx] = makeCanvas(S, kind === 'rainbow' ? 16 : S);
  const rnd = rng(kind.length * 977 + 13);
  ctx.lineCap = 'round';
  if (kind === 'scribble') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);
    // crayon hatching: many slightly wobbly diagonal strokes, darker and lighter
    for (let i = 0; i < 150; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const len = 30 + rnd() * 60;
      const a = -0.9 + rnd() * 0.5;
      const dark = rnd() < 0.72;
      ctx.strokeStyle = dark ? `rgba(110,70,130,${0.07 + rnd() * 0.1})` : `rgba(255,255,255,${0.5 + rnd() * 0.3})`;
      ctx.lineWidth = 2 + rnd() * 5;
      wrapStroke(ctx, S, (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.quadraticCurveTo(x + ox + Math.cos(a) * len * 0.5 + 4, y + oy + Math.sin(a) * len * 0.5 - 4, x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len);
        ctx.stroke();
      });
    }
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = `rgba(110,70,130,${rnd() * 0.12})`;
      ctx.fillRect(rnd() * S, rnd() * S, 2, 2);
    }
  } else if (kind === 'cardboard') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);
    // corrugation
    for (let x = 0; x < S; x += 16) {
      const g = ctx.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, 'rgba(90,55,20,0.30)');
      g.addColorStop(0.3, 'rgba(90,55,20,0.02)');
      g.addColorStop(0.7, 'rgba(255,255,255,0.25)');
      g.addColorStop(1, 'rgba(90,55,20,0.30)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 16, S);
    }
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = `rgba(80,45,15,${rnd() * 0.16})`;
      ctx.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 3, 1 + rnd() * 2);
    }
    // packing tape
    ctx.save();
    ctx.translate(128, 128);
    ctx.rotate(-0.5);
    ctx.fillStyle = 'rgba(255,244,214,0.82)';
    ctx.fillRect(-260, -22, 520, 44);
    ctx.strokeStyle = 'rgba(150,110,60,0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-260, -22, 520, 44);
    ctx.restore();
    ctx.save();
    ctx.translate(128 - 256 * 0.24, 128 + 256 * 0.44);
    ctx.rotate(-0.5);
    ctx.fillStyle = 'rgba(255,244,214,0.82)';
    ctx.fillRect(-300, -22, 600, 44);
    ctx.restore();
    // marker doodles
    ctx.strokeStyle = 'rgba(42,34,51,0.9)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(24, 36);
    ctx.lineTo(54, 66);
    ctx.moveTo(54, 36);
    ctx.lineTo(24, 66);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(150, 200);
    ctx.quadraticCurveTo(180, 170, 212, 204);
    ctx.lineTo(196, 200);
    ctx.moveTo(212, 204);
    ctx.lineTo(210, 186);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(200, 60, 15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = '900 34px "Patrick Hand", "Comic Neue", "Comic Sans MS", sans-serif';
    ctx.fillStyle = 'rgba(42,34,51,0.9)';
    ctx.fillText('PIF', 70, 150);
  } else if (kind === 'gold') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 9; i++) {
      const x = rnd() * S;
      const w = 14 + rnd() * 30;
      const light = i % 2 === 0;
      ctx.strokeStyle = light ? 'rgba(255,255,255,0.0)' : `rgba(150,80,0,${0.12 + rnd() * 0.12})`;
      ctx.lineWidth = w;
      wrapStroke(ctx, S, (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(x + ox - 80, oy - 20);
        ctx.lineTo(x + ox + 80, oy + S + 20);
        ctx.stroke();
      });
    }
  } else if (kind === 'sparkle') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, S, S);
    // soft glossy streaks
    ctx.strokeStyle = 'rgba(255,240,170,0.2)';
    ctx.lineWidth = 22;
    for (let i = 0; i < 3; i++) {
      const x = 30 + i * 90;
      wrapStroke(ctx, S, (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(x + ox - 80, oy - 20);
        ctx.lineTo(x + ox + 80, oy + S + 20);
        ctx.stroke();
      });
    }
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 16; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const r = 6 + rnd() * 13;
      wrapStroke(ctx, S, (ox, oy) => {
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const rr = k % 2 === 0 ? r : r * 0.22;
          const a = (k / 8) * Math.PI * 2;
          const px = x + ox + Math.cos(a) * rr;
          const py = y + oy + Math.sin(a) * rr;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      });
    }
  } else if (kind === 'icing') {
    // gingerbread: baked brown with crumbs, white icing squiggles, candy dots
    ctx.fillStyle = '#b3713a';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = rnd() < 0.6 ? `rgba(92,46,14,${0.12 + rnd() * 0.2})` : `rgba(236,178,112,${0.15 + rnd() * 0.25})`;
      ctx.fillRect(rnd() * S, rnd() * S, 2 + rnd() * 3, 2 + rnd() * 2);
    }
    // squiggles run along the barrel (u) and tile
    for (const y0 of [40, 168]) {
      for (const [dy, w, css] of [[4, 17, 'rgba(92,46,14,0.45)'], [0, 14, '#fffaf0']] as const) {
        ctx.strokeStyle = css;
        ctx.lineWidth = w;
        ctx.beginPath();
        for (let x = -8; x <= S + 8; x += 4) ctx.lineTo(x, y0 + dy + Math.sin((x / S) * Math.PI * 8) * 20);
        ctx.stroke();
      }
    }
    const candy = ['#e8413c', '#59c46b', '#ffd23f', '#ff7eb6', '#4c8fe6', '#e8413c', '#ffd23f', '#59c46b'];
    for (let i = 0; i < 8; i++) {
      const x = 32 + (i % 4) * 64;
      const y = i < 4 ? 104 : 232;
      ctx.fillStyle = 'rgba(92,46,14,0.45)';
      ctx.beginPath();
      ctx.arc(x, y + 3, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = candy[i];
      ctx.beginPath();
      ctx.arc(x, y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(x - 4, y - 4, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'needles') {
    // fir twigs: short strokes, darker and lighter
    ctx.fillStyle = '#d8d8d8';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 520; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const a = (rnd() < 0.5 ? 0.55 : -0.55) + rnd() * 0.3;
      const len = 14 + rnd() * 14;
      ctx.strokeStyle = rnd() < 0.55 ? `rgba(20,50,40,${0.2 + rnd() * 0.25})` : `rgba(255,255,255,${0.35 + rnd() * 0.4})`;
      ctx.lineWidth = 3;
      wrapStroke(ctx, S, (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.lineTo(x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len);
        ctx.stroke();
      });
    }
  } else {
    const bands = ['#ff5a5f', '#ff9a3c', '#ffd93d', '#6bd66b', '#3fd0c8', '#4c9cf0', '#9b6bf0', '#ff7ec8'];
    const bw = S / bands.length;
    for (let i = 0; i < bands.length; i++) {
      ctx.fillStyle = bands[i];
      ctx.fillRect(i * bw, 0, bw + 1, 16);
    }
  }
  const t = canvasTexture(canvas, true);
  skinTex.set(kind, t);
  return t;
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

const mats = new Map<string, THREE.Material>();

function matAtlas(): THREE.Material {
  let m = mats.get('atlas') as THREE.MeshToonMaterial | undefined;
  if (!m) {
    m = toonMaterial(0xffffff, { map: getAtlas(), vertexColors: true, unique: true });
    m.alphaTest = 0.5;
    mats.set('atlas', m);
  }
  return m;
}

function matSkin(skin: SkinId): THREE.Material {
  let m = mats.get('skin|' + skin) as THREE.MeshToonMaterial | undefined;
  if (m) return m;
  if (skin === 'pastel') {
    m = toonMaterial(0xffffff, { map: getSkinTexture('scribble'), vertexColors: true, unique: true });
  } else if (skin === 'cardboard') {
    m = toonMaterial(0xffffff, { map: getSkinTexture('cardboard'), vertexColors: true, unique: true });
  } else if (skin === 'gold') {
    m = toonMaterial(0xffffff, { map: getSkinTexture('gold'), vertexColors: true, unique: true, emissive: 0xfff0b0, emissiveIntensity: 1 });
    m.emissiveMap = getSkinTexture('sparkle');
  } else if (skin === 'piernik') {
    m = toonMaterial(0xffffff, { map: getSkinTexture('icing'), vertexColors: true, unique: true });
  } else if (skin === 'lampki') {
    m = toonMaterial(0xffffff, { map: getSkinTexture('needles'), vertexColors: true, unique: true });
  } else {
    m = toonMaterial(0xffffff, { map: getSkinTexture('rainbow'), vertexColors: true, unique: true, emissive: 0x2a2a2a, emissiveIntensity: 1 });
  }
  mats.set('skin|' + skin, m);
  return m;
}

function matGlass(): THREE.Material {
  let m = mats.get('glass') as THREE.MeshToonMaterial | undefined;
  if (!m) {
    m = toonMaterial(0xffffff, { vertexColors: true, transparent: true, opacity: 0.5, unique: true });
    m.depthWrite = false;
    mats.set('glass', m);
  }
  return m;
}

function matGlowVC(): THREE.Material {
  let m = mats.get('glowvc');
  if (!m) {
    m = toonMaterial(0xffffff, { vertexColors: true, emissive: 0x3c3c3c, emissiveIntensity: 1, unique: true });
    mats.set('glowvc', m);
  }
  return m;
}

let blinkTex: THREE.DataTexture | null = null;

/** Fairy lights: unlit vertex colours x a tiny brightness strip (row 0 = bulbs, scrolls; row 1 = the wire, constant). */
function matLights(): THREE.Material {
  let m = mats.get('lights');
  if (!m) {
    const lum = [255, 255, 255, 135, 255, 255, 180, 255, 255, 255, 255, 255, 255, 255, 255, 255];
    blinkTex = new THREE.DataTexture(new Uint8Array(lum.flatMap((l) => [l, l, l, 255])), 8, 2, THREE.RGBAFormat);
    blinkTex.wrapS = THREE.RepeatWrapping;
    blinkTex.minFilter = THREE.LinearFilter;
    blinkTex.magFilter = THREE.LinearFilter;
    blinkTex.needsUpdate = true;
    m = new THREE.MeshBasicMaterial({ map: blinkTex, vertexColors: true });
    mats.set('lights', m);
  }
  return m;
}

const haloMats = new Map<number, THREE.SpriteMaterial>();
let haloTex: THREE.CanvasTexture | null = null;

function haloMaterial(color: number): THREE.SpriteMaterial {
  let m = haloMats.get(color);
  if (m) return m;
  if (!haloTex) {
    const [c, ctx] = makeCanvas(64, 64);
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    haloTex = canvasTexture(c);
  }
  m = new THREE.SpriteMaterial({ map: haloTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85 });
  haloMats.set(color, m);
  return m;
}

/** Scrolls the shared rainbow skin texture. Idempotent - every rainbow weapon may call it each frame. */
export function animateRainbow(t: number): void {
  const tex = skinTex.get('rainbow');
  if (tex) tex.offset.x = -(t * 0.45) % 1;
}

/** Lets the shared fairy lights fade in and out one after another. Idempotent, like animateRainbow. */
export function animateLights(t: number): void {
  if (blinkTex) blinkTex.offset.x = (t * 0.22) % 1;
}

// ---------------------------------------------------------------------------
// Skin colour transforms
// ---------------------------------------------------------------------------

/** Skins this build can draw (a newer server may name others: those fall back to the default look). */
export const KNOWN_SKINS: ReadonlySet<string> = new Set<SkinId>(['default', 'pastel', 'cardboard', 'gold', 'rainbow', 'piernik', 'lampki']);

const _hsl = { h: 0, s: 0, l: 0 };
const _ca = new THREE.Color();
const _cb = new THREE.Color();

function skinColor(skin: SkinId, hex: number, out: THREE.Color): void {
  out.setHex(hex);
  if (skin === 'default') return;
  out.getHSL(_hsl, THREE.SRGBColorSpace);
  const l = _hsl.l;
  if (skin === 'pastel') {
    const h = _hsl.s < 0.14 ? (l < 0.45 ? 0.74 : 0.52) : _hsl.h;
    out.setHSL(h, 0.7, 0.7 + 0.16 * l, THREE.SRGBColorSpace);
  } else if (skin === 'cardboard') {
    _ca.setHex(0x8f6a3c);
    _cb.setHex(0xe2bf88);
    out.copy(_ca).lerp(_cb, Math.min(1, 0.15 + l * 0.95));
  } else if (skin === 'gold') {
    _ca.setHex(0xc47f0a);
    _cb.setHex(0xffe14d);
    out.copy(_ca).lerp(_cb, Math.min(1, 0.2 + l * 0.9));
  } else if (skin === 'piernik') {
    // the texture carries the brown, so only a hint of the part shading (keeps the icing white)
    const v = Math.min(1, 0.8 + 0.26 * l);
    out.setRGB(v, v, v, THREE.SRGBColorSpace);
  } else if (skin === 'lampki') {
    _ca.setHex(0x1c5a41);
    _cb.setHex(0x3f9a68);
    out.copy(_ca).lerp(_cb, Math.min(1, l));
  } else {
    const v = 0.8 + 0.2 * l;
    out.setRGB(v, v, v, THREE.SRGBColorSpace);
  }
}

// ---------------------------------------------------------------------------
// Fairy lights (skin 'lampki'): a string wound around the baked body
// ---------------------------------------------------------------------------

const BULBS = [0xff3b30, 0xffc21a, 0x3fe06a, 0x3f9dff, 0xff5fb8];

/** Winds a wire with bulbs around the triangle soup `p` (rays shot at the axis find the surface). null = part too small. */
function windLights(p: number[], bulbR: number): Acc | null {
  const mn = [Infinity, Infinity, Infinity];
  const mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    mn[i % 3] = Math.min(mn[i % 3], p[i]);
    mx[i % 3] = Math.max(mx[i % 3], p[i]);
  }
  const size = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
  const ax = size[2] >= size[0] && size[2] >= size[1] ? 2 : size[1] >= size[0] ? 1 : 0;
  const len = size[ax];
  if (!(len > 0.09)) return null;
  const u = (ax + 1) % 3;
  const v = (ax + 2) % 3;
  const out: Acc = { pos: [], nor: [], uv: [], col: [] };
  const push = (geo: THREE.BufferGeometry, color: (ny: number) => void, uvx: number, uvy: number): void => {
    const g = soupOf(geo);
    const gp = g.getAttribute('position');
    const gn = g.getAttribute('normal');
    for (let i = 0; i < gp.count; i++) {
      _v.fromBufferAttribute(gp, i).applyMatrix4(_wm);
      _n.fromBufferAttribute(gn, i);
      color(_n.y);
      out.pos.push(_v.x, _v.y, _v.z);
      out.nor.push(_n.x, _n.y, _n.z);
      out.uv.push(uvx, uvy);
      out.col.push(_c.r, _c.g, _c.b);
    }
  };
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  const prev = new THREE.Vector3();
  let hasPrev = false;
  const pitch = 0.105;
  const per = 14; // wire points per turn
  const n = Math.max(per, Math.round((len / pitch) * per));
  let bulbs = 0;
  let since = 2;
  for (let i = 0; i <= n; i++) {
    const w = mn[ax] + len * (0.03 + 0.94 * (i / n));
    // centre of this slice
    let u0 = Infinity;
    let u1 = -Infinity;
    let v0 = Infinity;
    let v1 = -Infinity;
    for (let t = 0; t < p.length; t += 9) {
      const a = p[t + ax];
      const b = p[t + 3 + ax];
      const c = p[t + 6 + ax];
      if (Math.min(a, b, c) > w || Math.max(a, b, c) < w) continue;
      u0 = Math.min(u0, p[t + u], p[t + 3 + u], p[t + 6 + u]);
      u1 = Math.max(u1, p[t + u], p[t + 3 + u], p[t + 6 + u]);
      v0 = Math.min(v0, p[t + v], p[t + 3 + v], p[t + 6 + v]);
      v1 = Math.max(v1, p[t + v], p[t + 3 + v], p[t + 6 + v]);
    }
    if (u0 > u1) {
      hasPrev = false;
      continue;
    }
    const ang = (i / per) * Math.PI * 2;
    ray.direction.set(0, 0, 0).setComponent(u, -Math.cos(ang)).setComponent(v, -Math.sin(ang));
    ray.origin.set(0, 0, 0).setComponent(ax, w).setComponent(u, (u0 + u1) / 2).setComponent(v, (v0 + v1) / 2).addScaledVector(ray.direction, -2);
    let best = 2;
    for (let t = 0; t < p.length; t += 9) {
      if (Math.min(p[t + ax], p[t + 3 + ax], p[t + 6 + ax]) > w || Math.max(p[t + ax], p[t + 3 + ax], p[t + 6 + ax]) < w) continue;
      _p.set(p[t], p[t + 1], p[t + 2]);
      _s.set(p[t + 3], p[t + 4], p[t + 5]);
      _v.set(p[t + 6], p[t + 7], p[t + 8]);
      if (ray.intersectTriangle(_p, _s, _v, false, hit)) best = Math.min(best, hit.distanceTo(ray.origin));
    }
    if (best >= 2) {
      hasPrev = false;
      continue;
    }
    hit.copy(ray.origin).addScaledVector(ray.direction, best - bulbR * 0.35);
    const step = hasPrev ? hit.distanceTo(prev) : 0;
    if (hasPrev && step < 0.09 && step > 1e-4) {
      _wm.compose(_p.addVectors(hit, prev).multiplyScalar(0.5), _q.setFromUnitVectors(_n.set(0, 0, 1), _s.subVectors(hit, prev).normalize()), _s.set(1, 1, step + 0.003));
      push(cyl(bulbR * 0.26, bulbR * 0.26, 1, 3, true), () => _c.setHex(0x173a2e), 0, 0.75);
    }
    prev.copy(hit);
    hasPrev = true;
    if (++since >= 3) {
      since = 0;
      const hex = BULBS[bulbs % BULBS.length];
      hit.addScaledVector(ray.direction, -bulbR * 0.75);
      _wm.compose(hit, _q.setFromUnitVectors(_n.set(0, 1, 0), _s.copy(ray.direction).negate()), _s.set(1, 1.35, 1));
      // hot white tip, saturated base
      push(sph(bulbR, 6, 4), (ny) => _c.setHex(hex).lerp(_white, ny > 0.9 ? 0.75 : 0), ((bulbs * 3) % 8) / 8 + 0.0625, 0.25);
      bulbs++;
    }
  }
  return bulbs > 0 ? out : null;
}

const _wm = new THREE.Matrix4();
const _white = new THREE.Color(0xffffff);

// ---------------------------------------------------------------------------
// Ink hull (welded, pre-displaced inverted hull)
// ---------------------------------------------------------------------------

interface HullAcc {
  pos: number[];
  nor: number[];
  idx: number[];
}

/**
 * Appends a watertight offset hull of the triangle soup `p` (baked positions) to `acc`.
 * Vertices are welded by position and displaced along the average of the unique adjacent face
 * normals, scaled so every adjacent face moves out by at least `t` (hard edges stay closed).
 */
function appendHull(p: number[], t: number, acc: HullAcc): void {
  const ids = new Map<string, number>();
  const vp: number[] = [];
  const vn: number[][] = [];
  const base = acc.pos.length / 3;
  const tri = p.length / 9;
  const corner = [0, 0, 0];
  for (let f = 0; f < tri; f++) {
    const o = f * 9;
    const ax = p[o + 3] - p[o];
    const ay = p[o + 4] - p[o + 1];
    const az = p[o + 5] - p[o + 2];
    const bx = p[o + 6] - p[o];
    const by = p[o + 7] - p[o + 1];
    const bz = p[o + 8] - p[o + 2];
    let nx = ay * bz - az * by;
    let ny = az * bx - ax * bz;
    let nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-12) continue;
    nx /= len;
    ny /= len;
    nz /= len;
    for (let c = 0; c < 3; c++) {
      const x = p[o + c * 3];
      const y = p[o + c * 3 + 1];
      const z = p[o + c * 3 + 2];
      const key = `${Math.round(x * 20000)}|${Math.round(y * 20000)}|${Math.round(z * 20000)}`;
      let id = ids.get(key);
      if (id === undefined) {
        id = vp.length / 3;
        ids.set(key, id);
        vp.push(x, y, z);
        vn.push([]);
      }
      const list = vn[id];
      let dup = false;
      for (let k = 0; k < list.length; k += 3) {
        if (list[k] * nx + list[k + 1] * ny + list[k + 2] * nz > 0.985) {
          dup = true;
          break;
        }
      }
      if (!dup) list.push(nx, ny, nz);
      corner[c] = id;
    }
    if (corner[0] !== corner[1] && corner[1] !== corner[2] && corner[0] !== corner[2]) acc.idx.push(base + corner[0], base + corner[1], base + corner[2]);
  }
  const n = vp.length / 3;
  for (let i = 0; i < n; i++) {
    const list = vn[i];
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (let k = 0; k < list.length; k += 3) {
      sx += list[k];
      sy += list[k + 1];
      sz += list[k + 2];
    }
    let len = Math.hypot(sx, sy, sz);
    if (len < 1e-6) {
      sx = 0;
      sy = 1;
      sz = 0;
      len = 1;
    }
    sx /= len;
    sy /= len;
    sz /= len;
    let minDot = 1;
    for (let k = 0; k < list.length; k += 3) {
      const d = list[k] * sx + list[k + 1] * sy + list[k + 2] * sz;
      if (d < minDot) minDot = d;
    }
    const d = t / Math.max(minDot, 0.42);
    acc.pos.push(vp[i * 3] + sx * d, vp[i * 3 + 1] + sy * d, vp[i * 3 + 2] + sz * d);
    acc.nor.push(sx, sy, sz);
  }
}

// ---------------------------------------------------------------------------
// The kit
// ---------------------------------------------------------------------------

export type Grp = 'solid' | 'glass' | 'glow' | 'glowvc';
export type V3 = [number, number, number];
export type ColorFn = (x: number, y: number, z: number) => number;

export interface PartOpts {
  p?: V3;
  /** Euler XYZ, radians. */
  r?: V3;
  s?: number | V3;
  /** Recoloured by weapon skins (default true). */
  skin?: boolean;
  /** Ink outline thickness in metres; 0 = none. Default = kit.outline. */
  o?: number;
  grp?: Grp;
  /** Atlas cell: the part keeps its own UVs mapped into that cell (decals / textured parts). */
  cell?: number;
  /** Quarter turns to rotate the decal UVs. */
  uvRot?: number;
  node?: string;
  /** Per-vertex colour (local, pre-transform coordinates). */
  cf?: ColorFn;
}

interface Part {
  geo: THREE.BufferGeometry;
  color: number;
  m: THREE.Matrix4;
  skin: boolean;
  o: number;
  grp: Grp;
  cell: number;
  uvRot: number;
  node: string;
  cf: ColorFn | null;
}

interface NodeDef {
  name: string;
  parent: string;
  p: V3;
  r: V3;
}

interface Halo {
  p: V3;
  color: number;
  size: number;
  node: string;
}

export interface TemplateNode {
  name: string;
  parent: string;
  p: V3;
  r: V3;
  meshes: { geometry: THREE.BufferGeometry; material: THREE.Material; transparent: boolean }[];
  hull: THREE.BufferGeometry | null;
}

export interface Template {
  nodes: TemplateNode[];
  muzzle: THREE.Vector3;
  halos: Halo[];
  /** userData key -> node name (or names). */
  refs: Record<string, string | string[]>;
  tris: number;
}

const nonIndexed = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function soupOf(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!g.index) return g;
  let s = nonIndexed.get(g);
  if (!s) {
    s = g.toNonIndexed();
    nonIndexed.set(g, s);
  }
  return s;
}

interface Acc {
  pos: number[];
  nor: number[];
  uv: number[];
  col: number[];
}

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _c = new THREE.Color();
const _nm = new THREE.Matrix3();
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _fa = new THREE.Vector3();
const _fb = new THREE.Vector3();
const _fn = new THREE.Vector3();

export class Kit {
  /** Global scale applied to everything (design at comfortable numbers, then size the toy). */
  scale = 1;
  /** Translation applied before scaling to parts in 'main' and nodes parented to 'main'. */
  shift: V3 = [0, 0, 0];
  /** Rotation of the whole weapon (only for node-less weapons). */
  rot: V3 = [0, 0, 0];
  /** Default outline thickness (metres, third-person size). */
  outline = 0.0075;
  muzzle: V3 = [0, 0, -0.4];
  refs: Record<string, string | string[]> = {};
  private parts: Part[] = [];
  private nodes: NodeDef[] = [{ name: 'main', parent: '', p: [0, 0, 0], r: [0, 0, 0] }];
  private halos: Halo[] = [];

  node(name: string, p: V3, r: V3 = [0, 0, 0], parent = 'main'): void {
    this.nodes.push({ name, parent, p, r });
  }

  halo(p: V3, color: number, size: number, node = 'main'): void {
    this.halos.push({ p, color, size, node });
  }

  add(geo: THREE.BufferGeometry, color: number, o: PartOpts = {}): void {
    const m = new THREE.Matrix4();
    const p = o.p ?? [0, 0, 0];
    const r = o.r ?? [0, 0, 0];
    const s = o.s ?? 1;
    _p.set(p[0], p[1], p[2]);
    _q.setFromEuler(_e.set(r[0], r[1], r[2], 'XYZ'));
    if (typeof s === 'number') _s.set(s, s, s);
    else _s.set(s[0], s[1], s[2]);
    m.compose(_p, _q, _s);
    this.parts.push({
      geo,
      color,
      m,
      skin: o.skin ?? true,
      o: o.o ?? -1,
      grp: o.grp ?? 'solid',
      cell: o.cell ?? -1,
      uvRot: o.uvRot ?? 0,
      node: o.node ?? 'main',
      cf: o.cf ?? null,
    });
  }

  /** Bakes all parts. `hullCache` lets skins of the same weapon share the ink hull geometry. */
  build(skin: SkinId, outlineScale: number, hullCache: Map<string, THREE.BufferGeometry | null>): Template {
    const accs = new Map<string, Acc>();
    const hulls = new Map<string, HullAcc>();
    const needHull = hullCache.size === 0;
    const base = new THREE.Matrix4();
    const baseNode = new THREE.Matrix4();
    const rotM = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(this.rot[0], this.rot[1], this.rot[2], 'XYZ'));
    base.makeScale(this.scale, this.scale, this.scale).multiply(rotM).multiply(new THREE.Matrix4().makeTranslation(this.shift[0], this.shift[1], this.shift[2]));
    baseNode.makeScale(this.scale, this.scale, this.scale);
    const m = new THREE.Matrix4();
    const cellInset = 2.5 / (ATLAS_CELL * ATLAS_N);
    const cs = 1 / ATLAS_N;
    let tris = 0;

    for (const part of this.parts) {
      const src = soupOf(part.geo);
      const pos = src.getAttribute('position') as THREE.BufferAttribute;
      const nor = src.getAttribute('normal') as THREE.BufferAttribute | undefined;
      const uv = src.getAttribute('uv') as THREE.BufferAttribute | undefined;
      m.multiplyMatrices(part.node === 'main' ? base : baseNode, part.m);
      _nm.getNormalMatrix(m);
      const flip = m.determinant() < 0;
      const skinned = skin !== 'default' && part.skin && part.cell < 0;
      let key: string;
      if (part.grp === 'glass') key = skinned ? 'skin' : 'glass';
      else if (part.grp === 'glow') key = 'glow:' + part.color;
      else if (part.grp === 'glowvc') key = 'glowvc';
      else key = skinned ? 'skin' : 'atlas';
      const accKey = part.node + '#' + key;
      let acc = accs.get(accKey);
      if (!acc) {
        acc = { pos: [], nor: [], uv: [], col: [] };
        accs.set(accKey, acc);
      }
      const cellU0 = part.cell >= 0 ? (part.cell % ATLAS_N) * cs + cellInset : 0;
      const cellV0 = part.cell >= 0 ? 1 - (Math.floor(part.cell / ATLAS_N) + 1) * cs + cellInset : 0;
      const cellSpan = cs - 2 * cellInset;
      const count = pos.count;
      const local: number[] = [];
      const wantHull = needHull && (part.o < 0 ? this.outline : part.o) > 0;
      tris += count / 3;
      const perFace = skin === 'piernik' || skin === 'lampki'; // one projection per triangle: round icing dots stay round
      for (let t = 0; t < count; t += 3) {
        if (perFace && key === 'skin') {
          _fa.fromBufferAttribute(pos, t).applyMatrix4(m);
          _fb.fromBufferAttribute(pos, t + 1).applyMatrix4(m).sub(_fa);
          _fn.fromBufferAttribute(pos, t + 2).applyMatrix4(m).sub(_fa).cross(_fb);
        }
        for (let c = 0; c < 3; c++) {
          const i = t + (flip ? (c === 1 ? 2 : c === 2 ? 1 : 0) : c);
          const lx = pos.getX(i);
          const ly = pos.getY(i);
          const lz = pos.getZ(i);
          _v.set(lx, ly, lz).applyMatrix4(m);
          if (nor) _n.set(nor.getX(i), nor.getY(i), nor.getZ(i)).applyMatrix3(_nm).normalize();
          else _n.set(0, 1, 0);
          acc.pos.push(_v.x, _v.y, _v.z);
          acc.nor.push(_n.x, _n.y, _n.z);
          if (wantHull) local.push(_v.x, _v.y, _v.z);
          const hex = part.cf ? part.cf(lx, ly, lz) : part.color;
          if (key === 'skin') skinColor(skin, hex, _c);
          else _c.setHex(hex);
          acc.col.push(_c.r, _c.g, _c.b);
          if (key === 'skin') {
            if (skin === 'rainbow') {
              acc.uv.push(-_v.z * 1.5 + _v.y * 1.1 + _v.x * 0.5, 0.5);
            } else {
              const pn = perFace ? _fn : _n;
              const ax = Math.abs(pn.x) * (skin === 'piernik' ? 1.6 : 1); // bevels continue the squiggle of the side
              const ay = Math.abs(pn.y);
              const az = Math.abs(pn.z);
              const k = skin === 'gold' ? 4.2 : skin === 'piernik' ? 4.8 : 3.4;
              if (ax >= ay && ax >= az) acc.uv.push(-_v.z * k, _v.y * k);
              else if (ay >= az && skin === 'piernik') acc.uv.push(-_v.z * k, _v.x * k + 0.844); // one squiggle down the middle of the top
              else if (ay >= az) acc.uv.push(_v.x * k, -_v.z * k);
              else acc.uv.push(_v.x * k, _v.y * k);
            }
          } else if (part.cell >= 0 && uv) {
            let u = uv.getX(i);
            let w = uv.getY(i);
            for (let q = 0; q < part.uvRot; q++) {
              const tu = u;
              u = 1 - w;
              w = tu;
            }
            acc.uv.push(cellU0 + Math.min(Math.max(u, 0), 1) * cellSpan, cellV0 + Math.min(Math.max(w, 0), 1) * cellSpan);
          } else {
            acc.uv.push(cs * 0.5, 1 - cs * 0.5);
          }
        }
      }
      if (wantHull) {
        let h = hulls.get(part.node);
        if (!h) {
          h = { pos: [], nor: [], idx: [] };
          hulls.set(part.node, h);
        }
        appendHull(local, (part.o < 0 ? this.outline : part.o) * outlineScale, h);
      }
    }

    if (needHull) {
      for (const nd of this.nodes) {
        const h = hulls.get(nd.name);
        if (!h || h.idx.length === 0) {
          hullCache.set(nd.name, null);
          continue;
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(h.pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(h.nor, 3));
        g.setIndex(h.idx);
        hullCache.set(nd.name, g);
      }
    }

    if (skin === 'lampki') {
      for (const nd of this.nodes) {
        const body = accs.get(nd.name + '#skin');
        const lights = body && windLights(body.pos, outlineScale < 1 ? 0.0085 : 0.0125);
        if (lights) accs.set(nd.name + '#lights', lights);
      }
    }

    const order = ['atlas', 'skin', 'glowvc'];
    const nodes: TemplateNode[] = this.nodes.map((nd) => {
      const meshes: TemplateNode['meshes'] = [];
      const keys = [...accs.keys()].filter((k) => k.startsWith(nd.name + '#')).map((k) => k.slice(nd.name.length + 1));
      keys.sort((a, b) => (order.indexOf(a) + 9) % 9 - (order.indexOf(b) + 9) % 9);
      for (const k of keys) {
        const acc = accs.get(nd.name + '#' + k)!;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(acc.nor, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(acc.col, 3));
        let material: THREE.Material;
        if (k === 'atlas') material = matAtlas();
        else if (k === 'skin') material = matSkin(skin);
        else if (k === 'glass') material = matGlass();
        else if (k === 'lights') material = matLights();
        else if (k === 'glowvc') material = matGlowVC();
        else {
          const col = Number(k.slice(5));
          material = toonMaterial(col, { emissive: col, emissiveIntensity: 0.85 });
        }
        meshes.push({ geometry: g, material, transparent: k === 'glass' });
      }
      const isMain = nd.parent === 'main';
      const sx = isMain ? this.shift[0] : 0;
      const sy = isMain ? this.shift[1] : 0;
      const sz = isMain ? this.shift[2] : 0;
      return {
        name: nd.name,
        parent: nd.parent,
        p: [(nd.p[0] + sx) * this.scale, (nd.p[1] + sy) * this.scale, (nd.p[2] + sz) * this.scale] as V3,
        r: nd.r,
        meshes,
        hull: hullCache.get(nd.name) ?? null,
      };
    });

    const mz = new THREE.Vector3(this.muzzle[0], this.muzzle[1], this.muzzle[2]).applyMatrix4(base);
    return { nodes, muzzle: mz, halos: this.halos.map((h) => ({ ...h, p: [h.p[0] * this.scale, h.p[1] * this.scale, h.p[2] * this.scale] as V3, size: h.size * this.scale })), refs: this.refs, tris };
  }
}

const holder = new THREE.Mesh();

/** Creates a fresh Object3D tree from a baked template (geometries + materials are shared). */
export function instantiate(tpl: Template, halos: boolean): THREE.Group {
  const root = new THREE.Group();
  const byName = new Map<string, THREE.Object3D>();
  for (const nd of tpl.nodes) {
    const g: THREE.Object3D = nd.name === 'main' ? root : new THREE.Group();
    g.name = nd.name === 'main' ? 'weapon' : nd.name;
    if (nd.name !== 'main') {
      g.position.set(nd.p[0], nd.p[1], nd.p[2]);
      g.rotation.set(nd.r[0], nd.r[1], nd.r[2]);
      (byName.get(nd.parent) ?? root).add(g);
    }
    byName.set(nd.name, g);
    for (const me of nd.meshes) {
      const mesh = new THREE.Mesh(me.geometry, me.material);
      if (me.transparent) mesh.renderOrder = 2;
      g.add(mesh);
    }
    if (nd.hull) {
      holder.geometry = nd.hull;
      const o = addOutline(holder, 0, INK);
      g.add(o);
    }
  }
  if (halos) {
    for (const h of tpl.halos) {
      const sp = new THREE.Sprite(haloMaterial(h.color));
      sp.name = 'halo';
      sp.position.set(h.p[0], h.p[1], h.p[2]);
      sp.scale.setScalar(h.size);
      sp.renderOrder = 3;
      (byName.get(h.node) ?? root).add(sp);
    }
  }
  root.userData.muzzle = tpl.muzzle.clone();
  for (const k of Object.keys(tpl.refs)) {
    const v = tpl.refs[k];
    root.userData[k] = typeof v === 'string' ? byName.get(v) : v.map((n) => byName.get(n));
  }
  root.userData.tris = tpl.tris;
  return root;
}
