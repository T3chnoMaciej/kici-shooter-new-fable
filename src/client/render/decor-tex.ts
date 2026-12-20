/**
 * Kici-Shooter 67 - hand-drawn canvas textures + cached materials for decor
 * (poster faces, sign boards, rugs, window skies, lamp glow). Everything is drawn once and cached.
 */
import * as THREE from 'three';
import { PALETTE, canvasTexture, toonMaterial } from './toon';
import {
  Doodle,
  FONT_ROUND,
  INK_CSS,
  afterFonts,
  darken,
  drawGrain,
  drawPaw,
  drawText,
  hashString,
  hex,
  lighten,
  mixColor,
  newCanvas,
  wrapText,
  type Pt,
} from './decor-draw';
import { getPosterTexture } from './memes';

const P = PALETTE;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// posters
// ---------------------------------------------------------------------------

const posterMats = new Map<string, THREE.Material>();
export function posterMaterial(id: string): THREE.Material {
  let m = posterMats.get(id);
  if (!m) {
    m = toonMaterial(0xffffff, { map: getPosterTexture(id) });
    posterMats.set(id, m);
  }
  return m;
}

// ---------------------------------------------------------------------------
// sign boards
// ---------------------------------------------------------------------------

function drawSign(cv: HTMLCanvasElement, text: string): void {
  const c = cv.getContext('2d')!;
  const W = cv.width, H = cv.height;
  const d = new Doodle(c, hashString(text) || 5);
  c.fillStyle = '#ecc993';
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 46; i++) {
    const x = d.rnd() * W, y = d.rnd() * H, l = 30 + d.rnd() * 90;
    d.line([[x, y], [x + l, y + d.j()]], 2, 'rgba(150,100,50,0.28)');
  }
  d.line([[0, H / 3], [W, H / 3 + 2]], 3, '#b98a55');
  d.line([[0, (H * 2) / 3], [W, (H * 2) / 3 - 2]], 3, '#b98a55');
  d.lw = 10;
  d.rect(7, 7, W - 14, H - 14, null, 16);
  for (const [x, y] of [[27, 27], [W - 27, 27], [27, H - 27], [W - 27, H - 27]] as Pt[]) d.dot(x, y, 6, '#7a5a3a');
  const label = text.trim() || '67';
  let size = 100;
  let lines = wrapText(c, label, size, W - 76, FONT_ROUND, 800);
  while (size > 28 && (lines.length > 3 || lines.length * size * 1.02 > H - 44)) {
    size -= 6;
    lines = wrapText(c, label, size, W - 76, FONT_ROUND, 800);
  }
  const y0 = H / 2 - ((lines.length - 1) * size * 1.0) / 2 + 3;
  lines.forEach((l, i) => drawText(c, l, W / 2, y0 + i * size, size, { font: FONT_ROUND, weight: 800, fill: INK_CSS, stroke: null, maxW: W - 64 }));
  drawGrain(c, W, H, 3, 0.6);
}

const signMats = new Map<string, THREE.Material>();
export function signMaterial(text: string): THREE.Material {
  let m = signMats.get(text);
  if (!m) {
    const cv = newCanvas(512, 256);
    drawSign(cv, text);
    const tex = canvasTexture(cv);
    afterFonts(() => {
      drawSign(cv, text);
      tex.needsUpdate = true;
    });
    m = toonMaterial(0xffffff, { map: tex });
    signMats.set(text, m);
  }
  return m;
}

// ---------------------------------------------------------------------------
// rugs
// ---------------------------------------------------------------------------

export const RUG_PATTERNS = ['round', 'stripes', 'road', 'hearts', 'paws', 'bubble', 'check'];
export function rugIsRound(pattern: string): boolean {
  return pattern === 'round' || pattern === 'bubble';
}

function drawRug(cv: HTMLCanvasElement, pattern: string, base: number | undefined): void {
  const c = cv.getContext('2d')!;
  const W = cv.width, H = cv.height;
  const round = W === H;
  const d = new Doodle(c, hashString(pattern) + 11);
  d.lw = 5;
  c.save();
  if (round) {
    c.beginPath();
    c.arc(W / 2, H / 2, W / 2 - 3, 0, TAU);
    c.clip();
  }
  switch (pattern) {
    case 'stripes': {
      const cols: number[] = [base ?? P.red, P.paper, P.teal, P.paper, P.yellow, P.paper, P.blue, P.paper, P.pink, P.paper];
      const bw = W / cols.length;
      cols.forEach((col, i) => {
        c.fillStyle = hex(col);
        c.fillRect(i * bw, 0, bw + 1, H);
      });
      for (let i = 1; i < cols.length; i++) d.line([[i * bw, 0], [i * bw + d.j(), H / 2], [i * bw, H]], 4);
      break;
    }
    case 'road': {
      c.fillStyle = hex(base ?? 0xa8dc94);
      c.fillRect(0, 0, W, H);
      d.ellipse(418, 276, 46, 26, '#8fd0f2');
      const loop = (): void => {
        c.beginPath();
        c.ellipse(W / 2, H / 2, 176, 100, 0, 0, TAU);
        c.moveTo(W / 2, 0);
        c.lineTo(W / 2, H / 2 - 100);
        c.moveTo(W / 2, H / 2 + 100);
        c.lineTo(W / 2, H);
      };
      c.lineCap = 'butt';
      loop();
      c.strokeStyle = INK_CSS;
      c.lineWidth = 56;
      c.stroke();
      loop();
      c.strokeStyle = '#9a9cb2';
      c.lineWidth = 46;
      c.stroke();
      loop();
      c.strokeStyle = '#ffffff';
      c.lineWidth = 4;
      c.setLineDash([14, 12]);
      c.stroke();
      c.setLineDash([]);
      c.lineCap = 'round';
      c.fillStyle = '#ffffff';
      for (let k = 0; k < 4; k++) c.fillRect(W / 2 - 196, H / 2 - 20 + k * 11, 40, 6);
      const house = (x: number, y: number, wall: string, roof: string): void => {
        d.rect(x - 22, y - 8, 44, 32, wall, 3);
        d.poly([[x - 28, y - 8], [x, y - 34], [x + 28, y - 8]], roof);
        d.rect(x - 6, y + 6, 12, 18, '#7a5a3a', 2);
      };
      house(196, 152, '#ffd9c2', '#e8413c');
      house(260, 192, '#fff1b8', '#4c8fe6');
      house(324, 152, '#ddd0f7', '#ff8a3c');
      for (const [x, y] of [[50, 50], [466, 56], [56, 288], [136, 24], [340, 316]] as Pt[]) {
        d.rect(x - 4, y + 10, 8, 16, '#b07a4a', 2);
        d.circle(x, y, 19, '#59c46b');
      }
      break;
    }
    case 'hearts': {
      c.fillStyle = hex(base ?? 0xffd0de);
      c.fillRect(0, 0, W, H);
      let k = 0;
      for (let y = 56; y < H - 30; y += 76) {
        let i = 0;
        for (let x = 58 + (k % 2) * 40; x < W - 30; x += 80) d.heart(x, y, 22, (i++ + k) % 2 ? '#ffffff' : '#e8413c');
        k++;
      }
      break;
    }
    case 'paws': {
      const b = base ?? 0xddd0f7;
      c.fillStyle = hex(b);
      c.fillRect(0, 0, W, H);
      let k = 0;
      for (let y = 58; y < H - 30; y += 76) {
        for (let x = 60 + (k % 2) * 44; x < W - 34; x += 88) drawPaw(d, x, y, 24, hex(lighten(b, 0.7)), (d.rnd() - 0.5) * 1.3, hex(darken(b, 0.3)));
        k++;
      }
      break;
    }
    case 'bubble': {
      const b = base ?? 0xbfe6ff;
      c.fillStyle = hex(b);
      c.fillRect(0, 0, W, H);
      for (let i = 0; i < 22; i++) {
        const a = i * 2.4, rr = 36 + ((i * 53) % 190);
        const x = W / 2 + Math.cos(a) * rr, y = H / 2 + Math.sin(a) * rr, r = 16 + ((i * 37) % 30);
        d.circle(x, y, r, hex(i % 3 === 0 ? lighten(P.pink, 0.55) : lighten(b, 0.55)));
        d.arc(x, y, r * 0.58, Math.PI * 1.1, Math.PI * 1.5, 5, '#ffffff');
      }
      break;
    }
    case 'check': {
      const a = base ?? P.paper;
      const b = mixColor(a, P.red, 0.5);
      const nx = 6, ny = 4;
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          c.fillStyle = hex((i + j) % 2 ? b : a);
          c.fillRect((i * W) / nx, (j * H) / ny, W / nx + 1, H / ny + 1);
        }
      break;
    }
    default: {
      const cols: number[] = [base ?? P.pink, P.paper, P.teal, P.paper, P.yellow, P.paper, P.purple];
      cols.forEach((col, i) => d.circle(W / 2, H / 2, (W / 2) * (1 - i / cols.length), hex(col)));
      d.star(W / 2, H / 2, 34, 15, hex(P.yellow));
      break;
    }
  }
  c.restore();
  d.lw = 10;
  d.jit = 1;
  if (round) d.circle(W / 2, H / 2, W / 2 - 9, null);
  else d.rect(6, 6, W - 12, H - 12, null, 10);
  drawGrain(c, W, H, 9, 0.7);
}

const rugMats = new Map<string, THREE.Material>();
export function rugMaterial(pattern: string, color: number | undefined): THREE.Material {
  const key = `${pattern}|${color ?? ''}`;
  let m = rugMats.get(key);
  if (!m) {
    const cv = rugIsRound(pattern) ? newCanvas(512, 512) : newCanvas(512, 340);
    drawRug(cv, pattern, color);
    const mat = toonMaterial(0xffffff, { map: canvasTexture(cv) });
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -2;
    mat.polygonOffsetUnits = -2;
    m = mat;
    rugMats.set(key, m);
  }
  return m;
}

// ---------------------------------------------------------------------------
// window skies
// ---------------------------------------------------------------------------

function drawSky(cv: HTMLCanvasElement, night: boolean): void {
  const c = cv.getContext('2d')!;
  const W = cv.width, H = cv.height;
  const d = new Doodle(c, night ? 21 : 12);
  d.lw = 5;
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, night ? '#1d2148' : '#7cc8fb');
  g.addColorStop(1, night ? '#5a4a9c' : '#e9f8ff');
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  if (night) {
    for (let i = 0; i < 26; i++) d.dot(d.rnd() * W, d.rnd() * H * 0.8, 1.5 + d.rnd() * 2, '#ffffff');
    for (const [x, y, r] of [[40, 40, 12], [96, 108, 9], [28, 150, 8], [150, 30, 8], [216, 150, 10], [120, 176, 7]] as [number, number, number][]) d.star(x, y, r, r * 0.45, '#ffd23f');
    d.circle(180, 76, 38, '#ffe9a8');
    c.beginPath();
    c.arc(197, 64, 31, 0, TAU);
    c.fillStyle = '#2b2a63';
    c.fill();
    d.arc(160, 74, 7, Math.PI * 0.1, Math.PI * 0.9, 3.5);
    d.arc(158, 92, 8, Math.PI * 0.15, Math.PI * 0.75, 3.5);
    d.ellipse(60, 268, 130, 62, '#2f3470');
    d.ellipse(214, 276, 110, 58, '#252a5e');
  } else {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      d.line([[186 + Math.cos(a) * 42, 68 + Math.sin(a) * 42], [186 + Math.cos(a) * 56, 68 + Math.sin(a) * 56]], 5, '#ff8a3c');
    }
    d.circle(186, 68, 34, '#ffd23f');
    d.dot(175, 62, 3.5);
    d.dot(197, 62, 3.5);
    d.arc(186, 70, 12, Math.PI * 0.15, Math.PI * 0.85, 3.5);
    const cloud = (x: number, y: number, s: number): void => {
      d.blob([[x - 40 * s, y + 10 * s], [x - 34 * s, y - 14 * s], [x - 8 * s, y - 26 * s], [x + 18 * s, y - 20 * s], [x + 42 * s, y - 6 * s], [x + 38 * s, y + 12 * s]], '#ffffff');
    };
    cloud(66, 70, 1);
    cloud(150, 150, 0.8);
    d.line([[40, 150], [50, 142], [60, 150], [70, 142], [80, 150]], 3);
    d.ellipse(60, 268, 130, 62, '#8fd68a');
    d.ellipse(214, 278, 110, 58, '#6cc47a');
  }
  drawGrain(c, W, H, 4, 0.5);
}

const skyMats: (THREE.Material | null)[] = [null, null];
export function skyMaterial(night: boolean): THREE.Material {
  const i = night ? 1 : 0;
  let m = skyMats[i];
  if (!m) {
    const cv = newCanvas(256, 256);
    drawSky(cv, night);
    m = new THREE.MeshBasicMaterial({ map: canvasTexture(cv) });
    skyMats[i] = m;
  }
  return m;
}

// ---------------------------------------------------------------------------
// warm additive glow (lamps)
// ---------------------------------------------------------------------------

let glow: THREE.SpriteMaterial | null = null;
export function glowMaterial(): THREE.SpriteMaterial {
  if (!glow) {
    const cv = newCanvas(64, 64);
    const c = cv.getContext('2d')!;
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    glow = new THREE.SpriteMaterial({ map: canvasTexture(cv), color: 0xffcf7a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.8 });
  }
  return glow;
}
