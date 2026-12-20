/**
 * Kici-Shooter 67 - effects sprite atlas + tiny shared fx helpers.
 *
 * One 1024x1024 canvas holding 8x8 hand-drawn "comic sticker" frames (white fill + thick ink outline
 * so a per-particle tint colours them like felt-tip markers). Shared by the particle sprites,
 * the decal quads and the entity renderer: one texture for every effect in the game.
 */
import * as THREE from 'three';
import { INK } from './toon';

export const ATLAS_COLS = 8;
const CELL = 128;
const SIZE = ATLAS_COLS * CELL;

/** Frame indices into the atlas. */
export const FR = {
  PUFF: 0,
  PUFF2: 1,
  STAR: 2,
  BURST: 3,
  BOOM: 4,
  RING: 5,
  GLOW: 6,
  DOT: 7,
  DROP: 8,
  TUFT: 9,
  CHIP: 10,
  FISHBONE: 11,
  SCALE: 12,
  SQUIGGLE: 13,
  FLY: 14,
  SPLAT: 15,
  CONFETTI: 16,
  HEART: 17,
  LEAF: 18,
  GHOST: 19,
  SPARKLE: 20,
  THREAD: 21,
  STREAK: 22,
  RING_THICK: 23,
  SPLASH: 24,
  SCUFF: 25,
  STAIN: 26,
  SPLAT_DECAL: 27,
  SCORCH: 28,
  SHOCK: 29,
  RAINBOW_RING: 30,
  PLUS: 31,
  NUM67: 32,
  TARGET: 33,
  GHOST_RING: 34,
  DISC: 35,
  PAW: 36,
  SOFT_PUFF: 37,
  RAINBOW_STAR: 38,
  SPEED: 39,
} as const;

// ---------------------------------------------------------------------------
// Deterministic cosmetic random (so dev screenshots are reproducible)
// ---------------------------------------------------------------------------
let seed = 0x67676767;
export function fxSeed(s: number): void {
  seed = s >>> 0;
}
/** 0..1 */
export function rnd(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function rr(a: number, b: number): number {
  return a + (b - a) * rnd();
}
/** -1..1 */
export function rs(): number {
  return rnd() * 2 - 1;
}

// ---------------------------------------------------------------------------
// sRGB hex -> linear float (allocation free)
// ---------------------------------------------------------------------------
const LUT = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  LUT[i] = c < 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
export function linR(hex: number): number {
  return LUT[(hex >> 16) & 255];
}
export function linG(hex: number): number {
  return LUT[(hex >> 8) & 255];
}
export function linB(hex: number): number {
  return LUT[hex & 255];
}

export const RAINBOW: readonly number[] = [0xe8413c, 0xff8a3c, 0xffd23f, 0x59c46b, 0x4c8fe6, 0x8b62d9];
export const CONFETTI_COLORS: readonly number[] = [0xe8413c, 0xff8a3c, 0xffd23f, 0x59c46b, 0x3fc1c0, 0x4c8fe6, 0x8b62d9, 0xff7eb6, 0xfffaf0];

// ---------------------------------------------------------------------------
// Canvas drawing
// ---------------------------------------------------------------------------
const INK_CSS = `#${INK.toString(16).padStart(6, '0')}`;
type Ctx = CanvasRenderingContext2D;

function circle(c: Ctx, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.closePath();
}

function starPath(c: Ctx, n: number, ro: number, ri: number, rot: number, jitter = 0, cx = 0, cy = 0): void {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i * Math.PI) / n;
    let r = i % 2 === 0 ? ro : ri;
    if (jitter > 0) r *= 1 + jitter * Math.sin(i * 12.9898 + n * 3.1);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.closePath();
}

function blobPath(c: Ctx, base: number, amps: [number, number, number][], steps = 64): void {
  c.beginPath();
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    let r = base;
    for (const [amp, freq, ph] of amps) r += amp * Math.sin(a * freq + ph);
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.closePath();
}

/** Ink outline + fill of the current path. `w` = visible outline width outside the shape. */
function inkFill(c: Ctx, fill: string, w = 7): void {
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.strokeStyle = INK_CSS;
  c.lineWidth = w * 2;
  c.stroke();
  c.fillStyle = fill;
  c.fill();
}

/** Ink-outlined stroke of the current path (thick ink line with a lighter line inside). */
function inkStroke(c: Ctx, color: string, inner: number, w = 6): void {
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.strokeStyle = INK_CSS;
  c.lineWidth = inner + w * 2;
  c.stroke();
  c.strokeStyle = color;
  c.lineWidth = inner;
  c.stroke();
}

function cloud(c: Ctx, circles: [number, number, number][], outline: number, fill: string, shade: string): void {
  c.fillStyle = INK_CSS;
  for (const [x, y, r] of circles) {
    circle(c, x, y, r + outline);
    c.fill();
  }
  c.fillStyle = shade;
  for (const [x, y, r] of circles) {
    circle(c, x, y, r);
    c.fill();
  }
  // light part: the same union shifted up-left, clipped to the union -> crescent of shade bottom-right
  c.save();
  c.beginPath();
  for (const [x, y, r] of circles) {
    c.moveTo(x + r, y);
    c.arc(x, y, r, 0, Math.PI * 2);
  }
  c.clip();
  c.fillStyle = fill;
  for (const [x, y, r] of circles) {
    circle(c, x - 5, y - 7, r);
    c.fill();
  }
  c.restore();
}

/** Marks a cell as "soft" (no ink outline): fills it with almost-invisible white so bilinear filtering never bleeds dark fringes. */
function softBg(c: Ctx): void {
  c.fillStyle = 'rgba(255,255,255,0.004)';
  c.fillRect(-64, -64, 128, 128);
}

const DRAW: Record<number, (c: Ctx) => void> = {
  [FR.PUFF]: (c) =>
    cloud(
      c,
      [
        [-24, 8, 22],
        [0, -14, 27],
        [26, 4, 21],
        [6, 18, 22],
        [-8, 0, 24],
      ],
      7,
      '#ffffff',
      '#d9d3e6',
    ),
  [FR.PUFF2]: (c) =>
    cloud(
      c,
      [
        [-18, -10, 23],
        [14, -14, 21],
        [22, 12, 22],
        [-14, 14, 24],
        [0, 0, 26],
      ],
      7,
      '#ffffff',
      '#d9d3e6',
    ),
  [FR.STAR]: (c) => {
    starPath(c, 5, 44, 21, -Math.PI / 2);
    inkFill(c, '#ffffff', 8);
    // highlight
    c.fillStyle = 'rgba(255,255,255,1)';
    starPath(c, 5, 44, 21, -Math.PI / 2);
    c.save();
    c.clip();
    c.fillStyle = '#e3e3e3';
    c.fillRect(-64, 6, 128, 64);
    c.restore();
  },
  [FR.BURST]: (c) => {
    starPath(c, 11, 49, 25, 0.2, 0.14);
    inkFill(c, '#ffffff', 7);
  },
  [FR.BOOM]: (c) => {
    starPath(c, 12, 50, 31, 0.1, 0.12);
    inkFill(c, '#e8413c', 6);
    starPath(c, 10, 37, 22, 0.5, 0.1);
    inkFill(c, '#ff8a3c', 3.5);
    starPath(c, 9, 25, 13, 0.25, 0.08);
    inkFill(c, '#ffd23f', 3);
    starPath(c, 6, 11, 5, 0.6);
    c.fillStyle = '#fffaf0';
    c.fill();
  },
  [FR.RING]: (c) => {
    circle(c, 0, 0, 46);
    inkStroke(c, '#ffffff', 7, 4.5);
  },
  [FR.GLOW]: (c) => {
    softBg(c);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 56);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.7)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(-64, -64, 128, 128);
  },
  [FR.DOT]: (c) => {
    circle(c, 0, 0, 30);
    inkFill(c, '#e9e9e9', 8);
    circle(c, -9, -10, 9);
    c.fillStyle = '#ffffff';
    c.fill();
  },
  [FR.DROP]: (c) => {
    // round head towards +x (direction of travel), pointed tail behind
    c.beginPath();
    c.moveTo(-52, 0);
    c.bezierCurveTo(-22, -6, -8, -24, 16, -24);
    c.arc(16, 0, 24, -Math.PI / 2, Math.PI / 2, false);
    c.bezierCurveTo(-8, 24, -22, 6, -52, 0);
    c.closePath();
    inkFill(c, '#e4e4e4', 7);
    c.beginPath();
    c.ellipse(20, -9, 9, 6, -0.4, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
  },
  [FR.TUFT]: (c) => {
    c.beginPath();
    c.moveTo(-24, 36);
    c.quadraticCurveTo(-46, 6, -40, -32);
    c.quadraticCurveTo(-22, -14, -12, 2);
    c.quadraticCurveTo(-12, -28, 2, -48);
    c.quadraticCurveTo(10, -24, 14, 2);
    c.quadraticCurveTo(24, -16, 42, -28);
    c.quadraticCurveTo(44, 8, 24, 36);
    c.quadraticCurveTo(0, 48, -24, 36);
    c.closePath();
    inkFill(c, '#ffffff', 7);
    c.strokeStyle = 'rgba(42,34,51,0.35)';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(-10, 28);
    c.quadraticCurveTo(-14, 14, -10, 6);
    c.moveTo(10, 28);
    c.quadraticCurveTo(14, 16, 12, 8);
    c.stroke();
  },
  [FR.CHIP]: (c) => {
    c.beginPath();
    c.moveTo(-30, -10);
    c.lineTo(-4, -34);
    c.lineTo(32, -14);
    c.lineTo(22, 26);
    c.lineTo(-18, 30);
    c.closePath();
    inkFill(c, '#ffffff', 8);
    c.beginPath();
    c.moveTo(-4, -34);
    c.lineTo(2, 0);
    c.lineTo(22, 26);
    c.lineTo(32, -14);
    c.closePath();
    c.fillStyle = '#dcdcdc';
    c.fill();
  },
  [FR.FISHBONE]: (c) => {
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const bones = (): void => {
      c.beginPath();
      c.moveTo(-34, 0);
      c.lineTo(24, 0);
      const ribs: [number, number][] = [
        [-22, 15],
        [-8, 20],
        [6, 20],
        [19, 14],
      ];
      for (const [x, h] of ribs) {
        c.moveTo(x - 4, -h);
        c.lineTo(x, 0);
        c.lineTo(x - 4, h);
      }
      c.moveTo(-50, -20);
      c.lineTo(-34, 0);
      c.lineTo(-50, 20);
      c.stroke();
    };
    c.strokeStyle = INK_CSS;
    c.lineWidth = 17;
    bones();
    // head
    c.beginPath();
    c.moveTo(24, -20);
    c.quadraticCurveTo(54, -8, 54, 0);
    c.quadraticCurveTo(54, 8, 24, 20);
    c.closePath();
    inkFill(c, '#ffffff', 6);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 7;
    bones();
    c.strokeStyle = INK_CSS;
    c.lineWidth = 3.5;
    c.beginPath();
    c.moveTo(33, -7);
    c.lineTo(41, 1);
    c.moveTo(41, -7);
    c.lineTo(33, 1);
    c.stroke();
  },
  [FR.SCALE]: (c) => {
    c.beginPath();
    c.arc(0, -2, 36, Math.PI, 0, false);
    c.quadraticCurveTo(30, 34, 0, 40);
    c.quadraticCurveTo(-30, 34, -36, -2);
    c.closePath();
    inkFill(c, '#e2e2e2', 7);
    c.beginPath();
    c.arc(0, -2, 24, Math.PI * 1.05, Math.PI * 1.75, false);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 7;
    c.lineCap = 'round';
    c.stroke();
  },
  [FR.SQUIGGLE]: (c) => {
    c.beginPath();
    for (let i = 0; i <= 40; i++) {
      const y = 46 - (i / 40) * 92;
      const x = 15 * Math.sin((i / 40) * Math.PI * 3.2);
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    inkStroke(c, '#ffffff', 9, 5.5);
  },
  [FR.FLY]: (c) => {
    softBg(c);
    c.save();
    c.rotate(-0.5);
    c.beginPath();
    c.ellipse(-17, -12, 20, 11, 0, 0, Math.PI * 2);
    inkFill(c, '#ffffff', 5);
    c.restore();
    c.save();
    c.rotate(0.5);
    c.beginPath();
    c.ellipse(17, -12, 20, 11, 0, 0, Math.PI * 2);
    inkFill(c, '#ffffff', 5);
    c.restore();
    c.beginPath();
    c.ellipse(0, 10, 15, 20, 0, 0, Math.PI * 2);
    c.fillStyle = INK_CSS;
    c.fill();
    c.fillStyle = '#e8413c';
    circle(c, -7, -6, 6);
    c.fill();
    circle(c, 7, -6, 6);
    c.fill();
  },
  [FR.SPLAT]: (c) => {
    blobPath(c, 31, [
      [12, 5, 0.6],
      [5, 9, 1.9],
      [3, 2, 0.3],
    ]);
    inkFill(c, '#dedede', 7);
    const sat: [number, number, number][] = [
      [44, -30, 6],
      [-46, 22, 5],
      [10, 50, 5],
    ];
    for (const [x, y, r] of sat) {
      circle(c, x, y, r);
      inkFill(c, '#dedede', 5);
    }
    c.beginPath();
    c.ellipse(-12, -13, 11, 6, -0.6, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
  },
  [FR.CONFETTI]: (c) => {
    c.beginPath();
    c.rect(-36, -21, 72, 42);
    inkFill(c, '#ffffff', 4.5);
    c.fillStyle = '#e6e6e6';
    c.beginPath();
    c.moveTo(36, -21);
    c.lineTo(36, 21);
    c.lineTo(-36, 21);
    c.closePath();
    c.fill();
  },
  [FR.HEART]: (c) => {
    c.beginPath();
    c.moveTo(0, 40);
    c.bezierCurveTo(-58, 2, -44, -44, -18, -40);
    c.bezierCurveTo(-6, -38, 0, -28, 0, -22);
    c.bezierCurveTo(0, -28, 6, -38, 18, -40);
    c.bezierCurveTo(44, -44, 58, 2, 0, 40);
    c.closePath();
    inkFill(c, '#eeeeee', 7);
    c.beginPath();
    c.ellipse(-20, -20, 9, 6, -0.7, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
  },
  [FR.LEAF]: (c) => {
    c.beginPath();
    c.moveTo(-42, 32);
    c.quadraticCurveTo(-30, -36, 42, -34);
    c.quadraticCurveTo(38, 34, -42, 32);
    c.closePath();
    inkFill(c, '#ffffff', 7);
    c.strokeStyle = 'rgba(42,34,51,0.55)';
    c.lineWidth = 4;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-34, 26);
    c.lineTo(26, -22);
    c.moveTo(-10, 6);
    c.lineTo(-12, -12);
    c.moveTo(4, -4);
    c.lineTo(20, 0);
    c.stroke();
  },
  [FR.GHOST]: (c) => {
    c.beginPath();
    c.ellipse(0, -42, 22, 7, 0, 0, Math.PI * 2);
    inkStroke(c, '#ffd23f', 5, 3.5);
    starPath(c, 5, 40, 20, -Math.PI / 2, 0, 0, 10);
    inkFill(c, '#ffffff', 7);
    c.strokeStyle = INK_CSS;
    c.lineWidth = 3.5;
    c.lineCap = 'round';
    c.beginPath();
    // x x eyes: the storybook way of being "sad"
    c.moveTo(-13, 4);
    c.lineTo(-5, 12);
    c.moveTo(-5, 4);
    c.lineTo(-13, 12);
    c.moveTo(5, 4);
    c.lineTo(13, 12);
    c.moveTo(13, 4);
    c.lineTo(5, 12);
    c.stroke();
    c.beginPath();
    c.arc(0, 24, 5, Math.PI * 1.1, Math.PI * 1.9, false);
    c.stroke();
  },
  [FR.SPARKLE]: (c) => {
    c.beginPath();
    const R = 50;
    const k = 0.16;
    c.moveTo(0, -R);
    c.quadraticCurveTo(R * k, -R * k, R, 0);
    c.quadraticCurveTo(R * k, R * k, 0, R);
    c.quadraticCurveTo(-R * k, R * k, -R, 0);
    c.quadraticCurveTo(-R * k, -R * k, 0, -R);
    c.closePath();
    inkFill(c, '#ffffff', 5);
  },
  [FR.THREAD]: (c) => {
    c.beginPath();
    for (let i = 0; i <= 60; i++) {
      const s = i / 60;
      const x = -40 + 80 * s - 15 * Math.sin(s * Math.PI * 4);
      const y = 22 * Math.cos(s * Math.PI * 4) * (1 - 0.25 * s);
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    inkStroke(c, '#ffffff', 8, 5);
  },
  [FR.STREAK]: (c) => {
    softBg(c);
    const g = c.createLinearGradient(-58, 0, 58, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-58, 0);
    c.quadraticCurveTo(10, -12, 58, 0);
    c.quadraticCurveTo(10, 12, -58, 0);
    c.closePath();
    c.fill();
  },
  [FR.RING_THICK]: (c) => {
    circle(c, 0, 0, 42);
    inkStroke(c, '#ffffff', 15, 4.5);
  },
  [FR.SPLASH]: (c) => {
    for (let i = 0; i < 8; i++) {
      c.save();
      c.rotate((i / 8) * Math.PI * 2 + 0.2);
      c.beginPath();
      c.ellipse(0, -38, 7 + (i % 2) * 2, 13, 0, 0, Math.PI * 2);
      inkFill(c, '#ffffff', 5);
      c.restore();
    }
    circle(c, 0, 0, 18);
    inkStroke(c, '#ffffff', 6, 4.5);
  },
  [FR.SCUFF]: (c) => {
    // drawn in white: the decal tint decides the ink colour
    softBg(c);
    c.fillStyle = '#ffffff';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3 * Math.sin(i * 7.3);
      const r0 = 9 + 4 * Math.sin(i * 3.1);
      const r1 = 34 + 16 * Math.abs(Math.sin(i * 5.7 + 1));
      const w = 0.2 + 0.07 * Math.sin(i * 2.3);
      c.beginPath();
      c.moveTo(Math.cos(a - w) * r0, Math.sin(a - w) * r0);
      c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      c.lineTo(Math.cos(a + w) * r0, Math.sin(a + w) * r0);
      c.closePath();
      c.fill();
    }
    blobPath(c, 13, [
      [3, 5, 0.4],
      [2, 3, 1.2],
    ]);
    c.fill();
  },
  [FR.STAIN]: (c) => {
    softBg(c);
    blobPath(c, 42, [
      [5, 3, 0.2],
      [3.5, 7, 1.1],
      [2, 11, 2.2],
    ]);
    const g = c.createRadialGradient(0, 0, 4, 0, 0, 52);
    g.addColorStop(0, 'rgba(255,255,255,0.5)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.62)');
    g.addColorStop(1, 'rgba(255,255,255,0.85)');
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,1)';
    c.lineWidth = 3;
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.75)';
    circle(c, 50, -22, 5);
    c.fill();
    circle(c, -44, 34, 4);
    c.fill();
  },
  [FR.SPLAT_DECAL]: (c) => {
    blobPath(c, 33, [
      [10, 6, 1.3],
      [5, 11, 0.2],
      [3, 3, 2.0],
    ]);
    inkFill(c, '#dcdcdc', 5.5);
    const sat: [number, number, number][] = [
      [46, 22, 6],
      [-40, -36, 7],
      [-48, 20, 4.5],
      [26, -46, 5],
    ];
    for (const [x, y, r] of sat) {
      circle(c, x, y, r);
      inkFill(c, '#dcdcdc', 4.5);
    }
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.ellipse(-10, -12, 12, 6, -0.5, 0, Math.PI * 2);
    c.fill();
    circle(c, 12, 10, 4);
    c.fill();
  },
  [FR.SCORCH]: (c) => {
    softBg(c);
    c.save();
    starPath(c, 14, 57, 34, 0.3, 0.16);
    c.clip();
    const g = c.createRadialGradient(0, 0, 6, 0, 0, 58);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.8)');
    g.addColorStop(0.8, 'rgba(255,255,255,0.4)');
    g.addColorStop(1, 'rgba(255,255,255,0.1)');
    c.fillStyle = g;
    c.fillRect(-64, -64, 128, 128);
    c.restore();
    blobPath(c, 22, [
      [4, 5, 0.9],
      [2.5, 9, 0.1],
    ]);
    c.fillStyle = 'rgba(255,255,255,1)';
    c.fill();
  },
  [FR.SHOCK]: (c) => {
    circle(c, 0, 0, 46);
    inkStroke(c, '#ffffff', 9, 3.5);
    c.strokeStyle = 'rgba(255,255,255,0.7)';
    c.lineWidth = 3;
    c.setLineDash([10, 9]);
    circle(c, 0, 0, 32);
    c.stroke();
    c.setLineDash([]);
  },
  [FR.RAINBOW_RING]: (c) => {
    circle(c, 0, 0, 41);
    c.strokeStyle = INK_CSS;
    c.lineWidth = 30;
    c.stroke();
    for (let i = 0; i < 6; i++) {
      circle(c, 0, 0, 51 - i * 4);
      c.strokeStyle = `#${RAINBOW[i].toString(16).padStart(6, '0')}`;
      c.lineWidth = 4.6;
      c.stroke();
    }
  },
  [FR.PLUS]: (c) => {
    c.beginPath();
    const a = 14;
    const b = 42;
    c.moveTo(-a, -b);
    c.lineTo(a, -b);
    c.lineTo(a, -a);
    c.lineTo(b, -a);
    c.lineTo(b, a);
    c.lineTo(a, a);
    c.lineTo(a, b);
    c.lineTo(-a, b);
    c.lineTo(-a, a);
    c.lineTo(-b, a);
    c.lineTo(-b, -a);
    c.lineTo(-a, -a);
    c.closePath();
    inkFill(c, '#ffffff', 7);
  },
  [FR.NUM67]: (c) => {
    const digits = (): void => {
      c.beginPath();
      // 6
      c.moveTo(-12, -36);
      c.quadraticCurveTo(-46, -22, -44, 14);
      c.arc(-26, 14, 18, Math.PI, Math.PI * 3, false);
      // 7
      c.moveTo(8, -34);
      c.lineTo(46, -34);
      c.lineTo(22, 32);
      c.stroke();
    };
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = INK_CSS;
    c.lineWidth = 24;
    digits();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 11;
    digits();
  },
  [FR.TARGET]: (c) => {
    softBg(c);
    c.lineCap = 'butt';
    const ringDash = (w: number, col: string): void => {
      c.strokeStyle = col;
      c.lineWidth = w;
      c.setLineDash([20, 12]);
      circle(c, 0, 0, 46);
      c.stroke();
      c.setLineDash([]);
      c.beginPath();
      c.moveTo(-16, -16);
      c.lineTo(16, 16);
      c.moveTo(16, -16);
      c.lineTo(-16, 16);
      c.stroke();
    };
    ringDash(15, INK_CSS);
    ringDash(7, '#ffffff');
  },
  [FR.GHOST_RING]: (c) => {
    softBg(c);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 6;
    c.lineCap = 'round';
    c.setLineDash([14, 16]);
    circle(c, 0, 0, 46);
    c.stroke();
    c.setLineDash([]);
  },
  [FR.DISC]: (c) => {
    softBg(c);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 56);
    g.addColorStop(0, 'rgba(255,255,255,0.3)');
    g.addColorStop(0.62, 'rgba(255,255,255,0.42)');
    g.addColorStop(0.8, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.88, 'rgba(255,255,255,0.95)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(-64, -64, 128, 128);
  },
  [FR.PAW]: (c) => {
    c.beginPath();
    c.ellipse(0, 16, 22, 18, 0, 0, Math.PI * 2);
    inkFill(c, '#ffffff', 6);
    const toes: [number, number, number][] = [
      [-28, -6, 9],
      [-10, -24, 10],
      [10, -24, 10],
      [28, -6, 9],
    ];
    for (const [x, y, r] of toes) {
      circle(c, x, y, r);
      inkFill(c, '#ffffff', 6);
    }
  },
  [FR.SOFT_PUFF]: (c) => {
    softBg(c);
    const blobs: [number, number, number][] = [
      [-20, 6, 26],
      [2, -14, 30],
      [24, 4, 24],
      [4, 16, 26],
    ];
    for (const [x, y, r] of blobs) {
      const g = c.createRadialGradient(x, y, r * 0.3, x, y, r + 8);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.7, 'rgba(255,255,255,0.7)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      circle(c, x, y, r + 8);
      c.fill();
    }
  },
  [FR.RAINBOW_STAR]: (c) => {
    starPath(c, 5, 46, 22, -Math.PI / 2);
    c.lineJoin = 'round';
    c.strokeStyle = INK_CSS;
    c.lineWidth = 14;
    c.stroke();
    c.save();
    c.clip();
    for (let i = 0; i < 6; i++) {
      c.fillStyle = `#${RAINBOW[i].toString(16).padStart(6, '0')}`;
      c.fillRect(-64, -50 + i * 17, 128, 18);
    }
    c.restore();
  },
  [FR.SPEED]: (c) => {
    // three comic speed lines
    c.lineCap = 'round';
    const lines = (): void => {
      c.beginPath();
      c.moveTo(-48, -22);
      c.lineTo(30, -22);
      c.moveTo(-34, 0);
      c.lineTo(50, 0);
      c.moveTo(-48, 22);
      c.lineTo(18, 22);
      c.stroke();
    };
    c.strokeStyle = INK_CSS;
    c.lineWidth = 15;
    lines();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 7;
    lines();
  },
};

let atlasTex: THREE.CanvasTexture | null = null;
let atlasCanvas: HTMLCanvasElement | null = null;
let refs = 0;

export function buildAtlasCanvas(): HTMLCanvasElement {
  if (atlasCanvas) return atlasCanvas;
  const cv = document.createElement('canvas');
  cv.width = SIZE;
  cv.height = SIZE;
  const c = cv.getContext('2d')!;
  for (const key of Object.keys(DRAW)) {
    const i = Number(key);
    const col = i % ATLAS_COLS;
    const row = Math.floor(i / ATLAS_COLS);
    c.save();
    c.beginPath();
    c.rect(col * CELL, row * CELL, CELL, CELL);
    c.clip();
    c.translate(col * CELL + CELL / 2, row * CELL + CELL / 2);
    c.setLineDash([]);
    c.globalAlpha = 1;
    DRAW[i](c);
    c.restore();
  }
  atlasCanvas = cv;
  return cv;
}

/** Shared atlas texture (ref counted: call releaseAtlas when a system that acquired it is disposed). */
export function acquireAtlas(): THREE.CanvasTexture {
  refs++;
  if (atlasTex) return atlasTex;
  const t = new THREE.CanvasTexture(buildAtlasCanvas());
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.premultiplyAlpha = false;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 2;
  t.needsUpdate = true;
  atlasTex = t;
  return t;
}

export function releaseAtlas(): void {
  refs = Math.max(0, refs - 1);
  if (refs === 0 && atlasTex) {
    atlasTex.dispose();
    atlasTex = null;
  }
}
