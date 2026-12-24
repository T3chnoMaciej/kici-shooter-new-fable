/**
 * Kici-Shooter 67 - hand-drawn meme POSTERS (canvas, 512 x 666 px, cached per id).
 *
 * Every poster is an ORIGINAL doodle in the house picture-book style (cream paper, thick ink lines,
 * flat pastel fills, our own round-headed cats). Meme formats are referenced by composition and
 * text only - no existing image is copied.
 *
 *   POSTER_IDS            all implemented ids
 *   getPosterTexture(id)  cached THREE texture; unknown ids render a generic text poster (never throws)
 *   getPosterCanvas(id)   the underlying canvas (dev harness, menus)
 */
import * as THREE from 'three';
import { canvasTexture } from './toon';
import {
  Doodle,
  FONT_COMIC,
  FONT_HAND,
  FONT_MEME,
  FONT_ROUND,
  INK_CSS,
  afterFonts,
  drawCatHead,
  drawGrain,
  drawPaper,
  drawPaw,
  drawText,
  hashString,
  newCanvas,
  wrapText,
  type CatOpts,
  type Pt,
} from './decor-draw';

export const POSTER_W = 512;
export const POSTER_H = 666;

const W = POSTER_W;
const H = POSTER_H;
/** Inner picture panel. */
const PX = 16, PY = 16, PW = W - 32, PH = H - 32;
const CX = W / 2;

const C = {
  red: '#e8413c',
  orange: '#ff8a3c',
  yellow: '#ffd23f',
  green: '#59c46b',
  teal: '#3fc1c0',
  blue: '#4c8fe6',
  purple: '#8b62d9',
  pink: '#ff7eb6',
  brown: '#b07a4a',
  card: '#c9a26b',
  cream: '#fffaf0',
  sky: '#cfeaff',
  mint: '#c9efdc',
  peach: '#ffd9c2',
  lilac: '#ddd0f7',
  lemon: '#fff1b8',
  rose: '#ffd0de',
  grey: '#b9bcc8',
  white: '#ffffff',
};
const FUR = {
  ginger: '#f4a259',
  grey: '#aeb4c4',
  dark: '#6b647c',
  white: '#fff7ea',
  tan: '#eab973',
  brown: '#c98f5a',
  cream: '#fff3e0',
};

type PosterFn = (d: Doodle, c: CanvasRenderingContext2D) => void;

interface PosterDef {
  /** Panel background colour. */
  bg: string;
  draw: PosterFn;
  /** Paper colour around the panel. */
  paper?: string;
}

// ---------------------------------------------------------------------------
// shared bits
// ---------------------------------------------------------------------------

/** Sitting cat body (egg) with an optional belly patch. `top` = neck. */
function catBody(d: Doodle, cx: number, top: number, w: number, h: number, fur: string, belly?: string): void {
  d.blob(
    [
      [cx - w * 0.3, top],
      [cx + w * 0.3, top],
      [cx + w * 0.52, top + h * 0.55],
      [cx + w * 0.47, top + h],
      [cx - w * 0.47, top + h],
      [cx - w * 0.52, top + h * 0.55],
    ],
    fur,
  );
  if (belly) {
    const c = d.ctx;
    c.beginPath();
    c.ellipse(cx, top + h * 0.62, w * 0.25, h * 0.3, 0, 0, Math.PI * 2);
    c.fillStyle = belly;
    c.fill();
  }
}

/** Suit jacket bust with shirt + tie. `top` = neck. */
function suit(d: Doodle, cx: number, top: number, w: number, h: number, jacket: string, tie: string): void {
  d.blob(
    [
      [cx - w * 0.2, top],
      [cx + w * 0.2, top],
      [cx + w * 0.5, top + h * 0.22],
      [cx + w * 0.56, top + h],
      [cx - w * 0.56, top + h],
      [cx - w * 0.5, top + h * 0.22],
    ],
    jacket,
  );
  // shirt
  d.poly([[cx - w * 0.16, top + 2], [cx + w * 0.16, top + 2], [cx, top + h * 0.62]], '#ffffff');
  // tie
  d.poly([[cx - w * 0.05, top + h * 0.06], [cx + w * 0.05, top + h * 0.06], [cx + w * 0.035, top + h * 0.16], [cx - w * 0.035, top + h * 0.16]], tie);
  d.poly([[cx - w * 0.035, top + h * 0.16], [cx + w * 0.035, top + h * 0.16], [cx + w * 0.065, top + h * 0.48], [cx, top + h * 0.58], [cx - w * 0.065, top + h * 0.48]], tie);
  // lapels
  d.line([[cx - w * 0.16, top + 2], [cx - w * 0.2, top + h * 0.36], [cx, top + h * 0.62]], d.lw * 0.8);
  d.line([[cx + w * 0.16, top + 2], [cx + w * 0.2, top + h * 0.36], [cx, top + h * 0.62]], d.lw * 0.8);
}

function speech(d: Doodle, x: number, y: number, w: number, h: number, tail: Pt, lines: string[], size: number, font: string = FONT_ROUND): void {
  const c = d.ctx;
  // tail first, bubble over it
  d.poly([[x + w * 0.42, y + h * 0.8], [tail[0], tail[1]], [x + w * 0.62, y + h * 0.8]], '#ffffff');
  d.rect(x, y, w, h, '#ffffff', Math.min(w, h) * 0.38);
  c.save();
  c.beginPath();
  c.moveTo(x + w * 0.435, y + h - d.lw * 0.5);
  c.lineTo(x + w * 0.605, y + h - d.lw * 0.5);
  c.strokeStyle = '#ffffff';
  c.lineWidth = d.lw * 1.4;
  c.stroke();
  c.restore();
  const lh = size * 1.08;
  const y0 = y + h / 2 - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => drawText(c, l, x + w / 2, y0 + i * lh + 1, size, { font, fill: INK_CSS, stroke: null, maxW: w - 22, weight: font === FONT_HAND ? 400 : 800 }));
}

function sparkle(d: Doodle, x: number, y: number, r: number, color = '#ffffff'): void {
  const c = d.ctx;
  c.beginPath();
  c.moveTo(x, y - r);
  c.quadraticCurveTo(x, y, x + r, y);
  c.quadraticCurveTo(x, y, x, y + r);
  c.quadraticCurveTo(x, y, x - r, y);
  c.quadraticCurveTo(x, y, x, y - r);
  c.fillStyle = color;
  c.fill();
}

function confetti(d: Doodle, n: number, colors: string[], y0 = PY, y1 = PY + PH): void {
  const c = d.ctx;
  for (let i = 0; i < n; i++) {
    const x = PX + d.rnd() * PW, y = y0 + d.rnd() * (y1 - y0);
    c.save();
    c.translate(x, y);
    c.rotate(d.rnd() * Math.PI);
    c.fillStyle = colors[i % colors.length];
    c.fillRect(-7, -3.5, 14, 7);
    c.restore();
  }
}

function flame(d: Doodle, x: number, base: number, w: number, h: number, face = false): void {
  const lean = (d.rnd() - 0.5) * w * 0.5;
  d.blob(
    [
      [x - w * 0.5, base],
      [x - w * 0.55, base - h * 0.45],
      [x - w * 0.12 + lean * 0.5, base - h * 0.62],
      [x + lean, base - h * 1.08],
      [x + w * 0.3 + lean * 0.4, base - h * 0.55],
      [x + w * 0.55, base - h * 0.4],
      [x + w * 0.5, base],
    ],
    C.orange,
  );
  const sj = d.jit;
  d.jit = 0.8;
  d.blob(
    [
      [x - w * 0.26, base],
      [x - w * 0.3, base - h * 0.3],
      [x + lean * 0.5, base - h * 0.66],
      [x + w * 0.3, base - h * 0.28],
      [x + w * 0.26, base],
    ],
    C.yellow,
    false,
  );
  d.jit = sj;
  if (face) {
    d.dot(x - w * 0.11, base - h * 0.24, 3.6);
    d.dot(x + w * 0.11, base - h * 0.24, 3.6);
    d.arc(x, base - h * 0.2, w * 0.09, Math.PI * 0.1, Math.PI * 0.9, 3);
  }
}

/** Blocky "pixel art" sunglasses, centred on (x, y), px = pixel size. */
function pixelShades(c: CanvasRenderingContext2D, x: number, y: number, px: number, alpha = 1): void {
  const rows = ['XXXXXXXXXXXXXXXXXXXX', '.XXXXXXXX..XXXXXXXX.', '.XXXXXXXX..XXXXXXXX.', '..XXXXXX....XXXXXX..', '...XXXX......XXXX...'];
  const hi: Pt[] = [[2, 1], [3, 2], [4, 1], [5, 2], [12, 1], [13, 2], [14, 1], [15, 2]];
  const w = rows[0].length;
  c.save();
  c.globalAlpha = alpha;
  c.translate(Math.round(x - (w * px) / 2), Math.round(y - (rows.length * px) / 2));
  c.fillStyle = '#16131d';
  rows.forEach((row, ry) => {
    for (let rx = 0; rx < w; rx++) if (row[rx] === 'X') c.fillRect(rx * px, ry * px, px + 0.6, px + 0.6);
  });
  c.fillStyle = '#ffffff';
  for (const [hx, hy] of hi) c.fillRect(hx * px, hy * px, px + 0.6, px + 0.6);
  c.restore();
}

function tileGrid(c: CanvasRenderingContext2D, step: number, color: string, width = 3): void {
  c.save();
  c.strokeStyle = color;
  c.lineWidth = width;
  for (let x = PX + step; x < PX + PW; x += step) {
    c.beginPath();
    c.moveTo(x, PY);
    c.lineTo(x, PY + PH);
    c.stroke();
  }
  for (let y = PY + step; y < PY + PH; y += step) {
    c.beginPath();
    c.moveTo(PX, y);
    c.lineTo(PX + PW, y);
    c.stroke();
  }
  c.restore();
}

const hand = (c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, rot = 0, fill: string = INK_CSS, maxW?: number): number =>
  drawText(c, text, x, y, size, { font: FONT_HAND, weight: 400, fill, stroke: null, rot, maxW });

// ---------------------------------------------------------------------------
// the posters
// ---------------------------------------------------------------------------

const POSTERS: Record<string, PosterDef> = {
  // --- 6 7 ---------------------------------------------------------------
  '67': {
    bg: C.lemon,
    draw(d, c) {
      d.sunburst(CX, 300, 620, '#ffe680', '#fff3b8', 12, 0.13);
      hand(c, '(sześć... czy siedem...?)', CX, 46, 28, -0.02, '#8a6a2a');
      drawText(c, '6', 150, 222, 300, { rot: -0.1, shadow: 9, lw: 0.075 });
      drawText(c, '7', 366, 262, 300, { rot: 0.09, shadow: 9, lw: 0.075, fill: C.pink });
      // weighing paws: left goes up, right goes down
      d.limb([[36, 560], [80, 470], [142, 412]], 58, FUR.ginger);
      d.limb([[476, 590], [440, 520], [372, 472]], 58, FUR.ginger);
      drawPaw(d, 146, 400, 48, FUR.ginger, -0.25);
      drawPaw(d, 366, 462, 48, FUR.ginger, 0.25);
      // motion marks
      d.arc(146, 400, 74, Math.PI * 1.1, Math.PI * 1.45, 5);
      d.arc(146, 400, 90, Math.PI * 1.15, Math.PI * 1.4, 5);
      d.arc(366, 462, 74, Math.PI * 0.05, Math.PI * 0.4, 5);
      d.arc(366, 462, 90, Math.PI * 0.1, Math.PI * 0.35, 5);
      d.line([[56, 396], [56, 352]], 6);
      d.line([[44, 366], [56, 350], [68, 366]], 6);
      d.line([[458, 440], [458, 484]], 6);
      d.line([[446, 470], [458, 486], [470, 470]], 6);
      drawText(c, 'SIX SEVEN', CX, 590, 104, { maxW: 440, shadow: 6 });
    },
  },

  // --- sigma -------------------------------------------------------------
  sigma: {
    bg: '#62749a',
    draw(d, c) {
      c.fillStyle = '#7e92bb';
      c.beginPath();
      c.arc(CX, 300, 215, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#94a8cf';
      c.beginPath();
      c.arc(CX, 300, 160, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#4a5878';
      c.fillRect(PX, 548, PW, 120);
      suit(d, CX, 380, 330, 250, '#2f3550', C.red);
      drawCatHead(d, CX, 290, 108, { fur: FUR.grey, fur2: '#e9ecf5', expr: 'stoic', stripes: '#8a90a6', blush: false });
      drawText(c, 'SIGMA KOT', CX, 84, 112, { maxW: 440, shadow: 6 });
      drawText(c, 'NIE MRUCZY ZA DARMO', CX, 578, 58, { maxW: 448, shadow: 4 });
      hand(c, 'cennik: 67 chrupków za 1 mruk', CX, 628, 25, 0, '#e8ecf8');
    },
  },

  // --- skibidi kuweta ------------------------------------------------------
  skibidi_kuweta: {
    bg: C.mint,
    draw(d, c) {
      tileGrid(c, 68, '#e4f8ee', 5);
      c.fillStyle = '#a9dcc6';
      c.fillRect(PX, 588, PW, 80);
      // back rim + sand
      d.ellipse(CX, 452, 196, 46, '#7f90a8');
      d.ellipse(CX, 458, 172, 32, '#ecd9a6', 0, false);
      for (let i = 0; i < 26; i++) d.dot(CX - 150 + d.rnd() * 300, 446 + d.rnd() * 26, 2.4, '#c9ae72');
      // neck + head popping out
      d.limb([[CX, 478], [CX + 6, 400], [CX - 4, 330]], 62, FUR.ginger);
      drawCatHead(d, CX - 6, 268, 96, { fur: FUR.ginger, expr: 'derp', rot: -0.14, stripes: '#d9843f' });
      // front wall of the tray
      d.blob([[60, 452], [140, 492], [CX, 504], [372, 492], [452, 452], [440, 610], [CX, 628], [72, 610]], '#9aaac0');
      d.line([[78, 478], [150, 512], [CX, 522], [362, 512], [434, 478]], 5, '#c4cfdf');
      // flying sand
      for (const [sx, sy] of [[88, 392], [116, 350], [70, 330], [420, 380], [392, 340], [446, 326], [160, 420], [352, 418]] as Pt[]) d.circle(sx, sy, 6, '#ecd9a6');
      d.arc(CX - 6, 268, 138, Math.PI * 1.08, Math.PI * 1.22, 5);
      d.arc(CX - 6, 268, 138, Math.PI * 1.78, Math.PI * 1.92, 5);
      drawText(c, 'SKIBIDI', CX, 92, 128, { maxW: 440, shadow: 6, rot: -0.03 });
      drawText(c, 'KUWETA', CX, 566, 112, { maxW: 400, shadow: 6, rot: 0.02, fill: C.yellow });
    },
  },

  // --- chonk chart -----------------------------------------------------------
  chonk_chart: {
    bg: '#fffdf4',
    draw(d, c) {
      tileGrid(c, 30, '#d9ecf7', 1.5);
      drawText(c, 'TABELA CHONKA', CX, 62, 70, { fill: INK_CSS, stroke: null, maxW: 440 });
      hand(c, 'oficjalna. zatwierdzona przez babcię.', CX, 108, 25, -0.01, '#7a6f8a');
      d.line([[60, 128], [452, 128]], 4);
      const chonk = (cx: number, base: number, k: number, label: string, pct: string, o: CatOpts, hot = false): void => {
        const rx = [27, 38, 51, 74, 112][k];
        const ry = [47, 50, 55, 66, 84][k];
        const hr = [25, 26, 27, 30, 36][k];
        const fur = o.fur ?? FUR.ginger;
        // tail
        d.limb([[cx + rx * 0.8, base - 14], [cx + rx + 22, base - 22], [cx + rx + 26, base - 56]], 11, fur);
        // body
        d.ellipse(cx, base - ry, rx, ry, fur);
        c.beginPath();
        c.ellipse(cx, base - ry * 0.82, rx * 0.6, ry * 0.62, 0, 0, Math.PI * 2);
        c.fillStyle = FUR.cream;
        c.fill();
        // feet
        d.ellipse(cx - rx * 0.42, base - 4, 13, 8, fur);
        d.ellipse(cx + rx * 0.42, base - 4, 13, 8, fur);
        drawCatHead(d, cx, base - ry * 2 - hr * 0.42, hr, { ...o, fur, wide: 1 + k * 0.05 });
        drawText(c, label, cx, base + 30, hot ? 34 : 25, { fill: hot ? C.red : INK_CSS, stroke: null, maxW: k === 4 ? 250 : 150 });
        hand(c, pct, cx, base + (hot ? 58 : 54), 23, 0, '#7a6f8a');
      };
      const lw = d.lw;
      d.lw = 4.5;
      chonk(92, 298, 0, 'A FINE BOI', 'kot: 6,7%', { fur: FUR.grey, expr: 'happy', whiskers: false });
      chonk(236, 298, 1, 'PULPECIK', 'kot: 16,7%', { fur: FUR.tan, expr: 'happy', whiskers: false });
      chonk(398, 298, 2, 'HEFTY KLUSKA', 'kot: 36,7%', { fur: FUR.brown, expr: 'calm', whiskers: false });
      chonk(140, 560, 3, 'MEGA CHONK', 'kot: 67%', { fur: FUR.ginger, expr: 'calm', whiskers: false }, true);
      chonk(366, 560, 4, 'O MATKO, NADCHODZI', 'kot: 670%', { fur: FUR.dark, fur2: '#d9d2e6', expr: 'shock', whiskers: false, blush: false });
      d.lw = lw;
      // impact lines around the last one
      for (const a of [-2.5, -2.2, -0.95, -0.65]) d.line([[366 + Math.cos(a) * 128, 470 + Math.sin(a) * 112], [366 + Math.cos(a) * 152, 470 + Math.sin(a) * 134]], 5);
    },
  },

  // --- if i fits i sits --------------------------------------------------------
  if_i_fits: {
    bg: C.peach,
    draw(d, c) {
      c.fillStyle = '#f7c3a4';
      c.fillRect(PX, 520, PW, 140);
      d.ellipse(CX, 540, 190, 22, '#e0a888', 0, false);
      // tail + overflowing body behind the box front
      d.limb([[392, 410], [450, 430], [456, 492], [420, 520]], 26, FUR.ginger);
      d.ellipse(CX, 372, 164, 98, FUR.ginger);
      d.arc(CX - 150, 392, 40, Math.PI * 0.2, Math.PI * 0.75, 5);
      d.arc(CX + 150, 392, 40, Math.PI * 0.25, Math.PI * 0.8, 5);
      for (const sx of [-70, -24, 24, 70]) d.line([[CX + sx, 280], [CX + sx * 1.05, 304]], 9, '#d9843f');
      drawCatHead(d, CX, 242, 84, { fur: FUR.ginger, expr: 'calm', stripes: '#d9843f' });
      // the far too small box
      d.poly([[150, 412], [112, 372], [80, 398], [150, 446]], '#b98f58');
      d.poly([[362, 412], [400, 372], [432, 398], [362, 446]], '#b98f58');
      d.rect(150, 406, 212, 136, C.card, 6);
      c.fillStyle = '#e9d6ae';
      c.fillRect(240, 409, 32, 130);
      d.line([[240, 410], [240, 538]], 3, '#b08a52');
      d.line([[272, 410], [272, 538]], 3, '#b08a52');
      drawText(c, 'KRUCHE', 316, 500, 24, { fill: '#a0432f', stroke: null, rot: -0.12 });
      c.save();
      c.translate(316, 500);
      c.rotate(-0.12);
      c.strokeStyle = '#a0432f';
      c.lineWidth = 3;
      c.strokeRect(-46, -18, 92, 34);
      c.restore();
      drawText(c, 'S', 196, 478, 44, { fill: '#8a6a3c', stroke: null });
      hand(c, 'rozmiar', 196, 512, 20, 0, '#8a6a3c');
      // paws over the edge
      d.ellipse(206, 410, 24, 16, FUR.cream);
      d.ellipse(306, 410, 24, 16, FUR.cream);
      drawText(c, 'IF I FITS I SITS', CX, 72, 86, { maxW: 448, shadow: 5 });
      drawText(c, 'MIESZCZĘ SIĘ = SIEDZĘ', CX, 604, 60, { maxW: 448, shadow: 5, fill: C.yellow });
    },
  },

  // --- this is fine ------------------------------------------------------------
  this_is_fine: {
    bg: '#ffd893',
    draw(d, c) {
      // smoke
      for (const [sx, sy, sr] of [[70, 50, 60], [170, 36, 70], [290, 46, 66], [400, 34, 72], [470, 70, 56], [230, 86, 44], [120, 100, 36]] as [number, number, number][]) d.circle(sx, sy, sr, '#9c94a8');
      for (const [sx, sy, sr] of [[70, 40, 44], [170, 24, 52], [290, 30, 50], [400, 20, 54]] as [number, number, number][]) d.circle(sx, sy, sr, '#b7b0c2', false);
      // picture on the wall, slightly crooked
      c.save();
      c.translate(404, 212);
      c.rotate(0.1);
      d.rect(-42, -34, 84, 68, '#fffaf0', 4);
      d.dot(-12, -4, 4);
      d.dot(12, -4, 4);
      d.arc(0, 4, 12, Math.PI * 0.1, Math.PI * 0.9, 3.5);
      c.restore();
      // back flames
      flame(d, 70, 480, 90, 210);
      flame(d, 448, 480, 96, 250);
      flame(d, 150, 470, 70, 120);
      // cat behind the table
      catBody(d, 240, 356, 190, 150, FUR.ginger, FUR.cream);
      drawCatHead(d, 240, 286, 88, { fur: FUR.ginger, expr: 'calm', stripes: '#d9843f' });
      // tiny hat
      d.rect(206, 176, 68, 30, '#3d6f8f', 8);
      d.line([[192, 206], [288, 206]], 9, INK_CSS);
      d.line([[194, 206], [286, 206]], 5, '#3d6f8f');
      // table
      d.rect(96, 468, 330, 26, '#b9814f', 6);
      d.rect(120, 494, 22, 120, '#a06c3e', 3);
      d.rect(380, 494, 22, 120, '#a06c3e', 3);
      // mug with steam
      d.arc(372, 440, 16, -Math.PI * 0.5, Math.PI * 0.5, 7);
      d.rect(322, 416, 46, 52, '#ffffff', 7);
      d.heart(345, 442, 9, C.red, false);
      d.line([[334, 404], [328, 390], [338, 378]], 4, '#8a8296');
      d.line([[354, 404], [348, 388], [358, 374]], 4, '#8a8296');
      // paw on the table
      d.ellipse(214, 466, 26, 15, FUR.cream);
      // front flames
      flame(d, 40, 668, 80, 130, true);
      flame(d, 130, 668, 100, 96);
      flame(d, 250, 668, 110, 84, true);
      flame(d, 372, 668, 100, 104);
      flame(d, 470, 668, 84, 150, true);
      flame(d, 310, 470, 30, 44);
      drawText(c, 'JEST DOBRZE.', CX, 574, 96, { maxW: 444, shadow: 6 });
    },
  },

  // --- stonks ------------------------------------------------------------------
  kotki_stonks: {
    bg: '#3157a8',
    draw(d, c) {
      tileGrid(c, 48, '#4a70c2', 2);
      const nums: [string, number, number, number][] = [['+67%', 96, 70, 30], ['6,7', 400, 60, 26], ['670,00', 250, 110, 26], ['▲ 67', 440, 300, 26], ['0,67', 80, 180, 24], ['6767', 330, 470, 24]];
      for (const [t, x, y, s] of nums) hand(c, t, x, y, s, 0, '#a9c2f2');
      // the line that only goes up
      const path: Pt[] = [[40, 500], [150, 420], [214, 452], [318, 300], [372, 340], [440, 178]];
      c.save();
      c.lineJoin = 'miter';
      c.beginPath();
      path.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.strokeStyle = INK_CSS;
      c.lineWidth = 40;
      c.lineCap = 'butt';
      c.stroke();
      c.strokeStyle = C.orange;
      c.lineWidth = 27;
      c.stroke();
      c.restore();
      d.poly([[472, 100], [488, 232], [386, 170]], C.orange);
      // businessman cat
      suit(d, 168, 420, 300, 250, '#22283f', C.pink);
      drawCatHead(d, 168, 330, 98, { fur: FUR.white, fur2: FUR.white, expr: 'side', lookX: 1, blush: false, ear: '#ffc2d2' });
      drawText(c, 'KOTKS', 352, 584, 124, { maxW: 290, shadow: 6, rot: -0.05 });
    },
  },

  // --- no thoughts ---------------------------------------------------------------
  no_thoughts: {
    bg: C.rose,
    draw(d, c) {
      for (let i = 0; i < 26; i++) {
        drawText(c, i % 2 ? '6' : '7', PX + d.rnd() * PW, PY + d.rnd() * PH, 30 + d.rnd() * 40, { fill: '#ffe3ec', stroke: null, rot: (d.rnd() - 0.5) * 1.2 });
      }
      catBody(d, CX, 446, 260, 230, FUR.ginger, FUR.cream);
      drawCatHead(d, CX, 342, 138, { fur: FUR.ginger, expr: 'empty', stripes: '#d9843f' });
      // thought bubble with exactly one thought
      d.circle(366, 204, 9, '#ffffff');
      d.circle(388, 178, 13, '#ffffff');
      d.ellipse(424, 132, 58, 40, '#ffffff');
      drawText(c, '67', 424, 134, 44, { fill: C.red, stroke: null });
      drawText(c, 'ZERO MYŚLI', 216, 74, 92, { maxW: 330, shadow: 6, rot: -0.03 });
      drawText(c, 'TYLKO 67', CX, 590, 124, { maxW: 440, shadow: 7, fill: C.yellow });
    },
  },

  // --- deal with it ----------------------------------------------------------------
  deal_with_it: {
    bg: '#9bded6',
    draw(d, c) {
      c.save();
      c.strokeStyle = '#b6ebe4';
      c.lineWidth = 26;
      for (let x = -700; x < 600; x += 76) {
        c.beginPath();
        c.moveTo(x, 700);
        c.lineTo(x + 700, 0);
        c.stroke();
      }
      c.restore();
      catBody(d, CX, 452, 250, 220, FUR.dark, '#d9d2e6');
      drawCatHead(d, CX, 356, 132, { fur: FUR.dark, fur2: '#d9d2e6', expr: 'none', nose: '#e8648a', blush: false, ear: '#ffb3c7' });
      // smirk
      d.line([[CX - 26, 410], [CX, 418], [CX + 36, 400]], 5);
      // glasses dropping in
      for (const [dy, a] of [[-250, 0.16], [-170, 0.3], [-90, 0.5]] as Pt[]) pixelShades(c, CX, 340 + dy, 12, a);
      for (const sx of [-150, -100, 100, 150]) {
        d.line([[CX + sx, 96], [CX + sx, 142]], 5);
        d.line([[CX + sx, 172], [CX + sx, 206]], 5);
      }
      pixelShades(c, CX, 344, 12.5);
      drawText(c, 'DEAL WITH IT', CX, 578, 104, { maxW: 444, shadow: 6 });
      hand(c, '(po polsku: radź sobie)', CX, 634, 26, 0, '#1f5f5a');
    },
  },

  // --- wow such miau ---------------------------------------------------------------
  wow_such_miau: {
    bg: '#cfeaff',
    draw(d, c) {
      c.fillStyle = '#fff3b8';
      c.beginPath();
      c.arc(CX, 350, 210, 0, Math.PI * 2);
      c.fill();
      catBody(d, CX + 10, 440, 250, 240, FUR.tan, FUR.cream);
      drawCatHead(d, CX, 340, 124, { fur: FUR.tan, fur2: FUR.cream, expr: 'side', lookX: -1, rot: 0.1 });
      const say = (t: string, x: number, y: number, s: number, col: string, rot: number): void => {
        drawText(c, t, x, y, s, { font: FONT_COMIC, weight: 700, fill: col, stroke: '#ffffff', lw: 0.16, rot });
      };
      say('wow', 108, 86, 76, '#e8413c', -0.12);
      say('such miau', 356, 150, 50, '#3b6fd9', 0.08);
      say('very kuweta', 150, 548, 50, '#2fa35a', -0.07);
      say('much 67', 374, 606, 62, '#d9409a', 0.07);
      say('so chrupki', 410, 70, 34, '#ff7a1a', 0.05);
      say('wow', 452, 446, 40, '#8b62d9', 0.2);
      say('many psot', 86, 420, 30, '#12a3a0', -0.3);
    },
  },

  // --- keep calm ---------------------------------------------------------------------
  keep_calm: {
    bg: '#dc4a45',
    draw(d, c) {
      // crown with cat ears
      d.poly([[186, 150], [176, 84], [214, 116], [256, 62], [298, 116], [336, 84], [326, 150]], '#ffffff');
      d.rect(182, 144, 148, 26, '#ffffff', 5);
      d.circle(176, 80, 9, C.yellow);
      d.circle(256, 56, 10, C.yellow);
      d.circle(336, 80, 9, C.yellow);
      d.dot(232, 130, 5);
      d.dot(280, 130, 5);
      d.arc(249, 136, 7, Math.PI * 0.1, Math.PI * 0.9, 3.5);
      d.arc(263, 136, 7, Math.PI * 0.1, Math.PI * 0.9, 3.5);
      const o = { stroke: null, fill: '#ffffff', font: FONT_ROUND, weight: 800, spacing: 3 } as const;
      drawText(c, 'KEEP', CX, 232, 88, o);
      drawText(c, 'CALM', CX, 312, 88, o);
      drawText(c, 'AND', CX, 376, 40, o);
      drawText(c, 'SIX', CX, 454, 116, { ...o, fill: C.yellow });
      drawText(c, 'SEVEN', CX, 560, 116, { ...o, fill: C.yellow });
      drawPaw(d, CX, 626, 17, '#ffffff', 0, '#dc4a45');
    },
  },

  // --- wanted ------------------------------------------------------------------------
  wanted: {
    bg: '#e8d2a2',
    paper: '#e8d2a2',
    draw(d, c) {
      const brown = '#4a2f1d';
      // aged blotches
      c.save();
      c.globalAlpha = 0.25;
      for (let i = 0; i < 9; i++) d.dot(PX + d.rnd() * PW, PY + d.rnd() * PH, 20 + d.rnd() * 40, '#d1b47c');
      c.restore();
      c.strokeStyle = brown;
      c.lineWidth = 3;
      c.strokeRect(PX + 12, PY + 12, PW - 24, PH - 24);
      drawText(c, 'POSZUKIWANY', CX, 84, 96, { fill: brown, stroke: null, maxW: 430 });
      drawText(c, '~ ŻYWY LUB NAJEDZONY ~', CX, 140, 27, { fill: brown, stroke: null, spacing: 2 });
      // mugshot
      d.rect(120, 166, 272, 240, '#fbf1d8', 4);
      c.save();
      c.beginPath();
      c.rect(124, 170, 264, 232);
      c.clip();
      for (let y = 196; y < 400; y += 34) d.line([[124, y], [388, y]], 2.5, '#d9c9a2');
      // table edge + the fallen glass
      c.fillStyle = '#b9814f';
      c.fillRect(124, 356, 150, 50);
      d.line([[124, 356], [274, 356], [274, 404]], 5);
      c.save();
      c.translate(332, 384);
      c.rotate(1.2);
      d.rect(-17, -26, 34, 52, '#cfeaff', 5);
      c.restore();
      d.ellipse(346, 398, 40, 8, '#9fd8ff');
      drawCatHead(d, 214, 282, 76, { fur: FUR.grey, fur2: '#eef0f6', expr: 'smug', stripes: '#8a90a6' });
      // the guilty paw, still extended
      d.limb([[262, 348], [300, 344]], 20, FUR.grey);
      c.restore();
      d.rect(120, 166, 272, 240, null, 4);
      drawText(c, 'ZA ZRZUCENIE SZKLANKI', CX, 448, 42, { fill: brown, stroke: null, maxW: 420 });
      drawText(c, 'ZE STOŁU', CX, 494, 42, { fill: brown, stroke: null });
      hand(c, '(patrzył przy tym prosto w oczy)', CX, 530, 24, 0, '#7a5a3a');
      drawText(c, 'NAGRODA:', CX, 572, 34, { fill: brown, stroke: null, spacing: 3 });
      drawText(c, '67 CHRUPKÓW', CX, 618, 58, { fill: '#b03a2a', stroke: null, maxW: 420 });
      for (const [nx, ny] of [[36, 36], [476, 36], [36, 630], [476, 630]] as Pt[]) {
        d.dot(nx, ny, 7, '#6b5a4a');
        d.dot(nx - 2, ny - 2, 2.5, '#c9b9a2');
      }
    },
  },

  // --- oiia --------------------------------------------------------------------------
  oiia: {
    bg: '#fff1b8',
    draw(d, c) {
      const pastel = ['#ffd0de', '#ffe2b8', '#fff1b8', '#c9efdc', '#cfeaff', '#ddd0f7'];
      for (let i = 0; i < 18; i++) {
        const a0 = (i / 18) * Math.PI * 2, a1 = ((i + 1) / 18) * Math.PI * 2 + 0.01;
        c.beginPath();
        c.moveTo(CX, 350);
        c.arc(CX, 350, 640, a0, a1);
        c.closePath();
        c.fillStyle = pastel[i % pastel.length];
        c.fill();
      }
      // ghost spins
      for (const [rot, a] of [[-1.5, 0.18], [-0.95, 0.3], [-0.45, 0.5]] as Pt[]) {
        c.save();
        c.globalAlpha = a;
        drawCatHead(d, CX, 350, 104, { fur: FUR.grey, fur2: '#eef0f6', expr: 'none', rot, whiskers: false, blush: false });
        c.restore();
      }
      catBody(d, CX, 428, 150, 120, FUR.grey, '#eef0f6');
      drawCatHead(d, CX, 350, 104, { fur: FUR.grey, fur2: '#eef0f6', expr: 'empty', rot: 0.12, stripes: '#8a90a6' });
      // spin arrows
      d.arc(CX, 350, 168, Math.PI * 1.08, Math.PI * 1.62, 8);
      d.poly([[CX + 60, 166], [CX + 104, 196], [CX + 50, 216]], INK_CSS);
      d.arc(CX, 350, 168, Math.PI * 0.08, Math.PI * 0.62, 8);
      d.poly([[CX - 60, 534], [CX - 104, 504], [CX - 50, 484]], INK_CSS);
      for (const [a0, a1, r] of [[1.75, 1.95, 196], [0.75, 0.95, 196], [1.25, 1.4, 204], [0.25, 0.4, 204]] as [number, number, number][]) d.arc(CX, 350, r, Math.PI * a0, Math.PI * a1, 5);
      const cols = [C.yellow, C.pink, '#ffffff', C.teal, C.orange];
      ['O', 'I', 'I', 'A', 'I'].forEach((ch, i) => drawText(c, ch, 84 + i * 86, 92 + (i % 2) * 14, 124, { fill: cols[i], rot: (i - 2) * 0.09, shadow: 6 }));
      drawText(c, 'O I I A I O I I I A I', CX, 600, 52, { maxW: 440, shadow: 4 });
      hand(c, '(kręci się. nie wiadomo czemu.)', CX, 642, 23, 0, '#6a5a3a');
    },
  },

  // --- happy -------------------------------------------------------------------------
  happy: {
    bg: '#ffe680',
    draw(d, c) {
      d.sunburst(CX, 330, 640, '#ffe680', '#fff1b8', 10, 0.2);
      confetti(d, 60, [C.red, C.blue, C.green, C.pink, C.purple, '#ffffff']);
      // shadow far below
      d.ellipse(CX, 548, 74, 13, '#e0bf4a', 0, false);
      for (const sx of [-58, -20, 20, 58]) d.line([[CX + sx, 486], [CX + sx, 520]], 6);
      // tail, legs, arms
      d.limb([[300, 420], [360, 430], [378, 380]], 20, FUR.white);
      d.limb([[226, 420], [198, 458], [208, 480]], 30, FUR.white);
      d.limb([[286, 420], [314, 458], [304, 480]], 30, FUR.white);
      d.limb([[206, 330], [150, 280], [128, 212]], 30, FUR.white);
      d.limb([[306, 330], [362, 280], [384, 212]], 30, FUR.white);
      drawPaw(d, 126, 198, 26, FUR.white, -0.3);
      drawPaw(d, 386, 198, 26, FUR.white, 0.3);
      d.ellipse(CX, 372, 78, 88, FUR.white);
      // little dress with dots
      c.save();
      d.ellipsePath(CX, 372, 75, 85);
      c.clip();
      c.fillStyle = C.pink;
      c.fillRect(150, 356, 220, 130);
      for (let i = 0; i < 14; i++) d.dot(186 + (i % 5) * 34 + (i > 4 && i < 10 ? 17 : 0), 378 + Math.floor(i / 5) * 30, 6, '#ffffff');
      c.restore();
      d.ellipse(CX, 372, 78, 88, null);
      drawCatHead(d, CX, 250, 86, { fur: FUR.white, fur2: FUR.white, expr: 'joy', rot: -0.06 });
      drawText(c, 'HEPI', 112, 88, 74, { rot: -0.14, shadow: 5, fill: C.pink });
      drawText(c, 'HEPI', 404, 104, 74, { rot: 0.12, shadow: 5, fill: '#ffffff' });
      drawText(c, 'HEPI HEPI HEPI', CX, 600, 88, { maxW: 444, shadow: 6 });
    },
  },

  // --- polska gurom ------------------------------------------------------------------
  polska_gurom: {
    bg: '#cfeaff',
    draw(d, c) {
      // mountains ("gurom")
      d.poly([[-20, 420], [110, 196], [240, 420]], '#9aa6c4');
      d.poly([[150, 420], [300, 150], [450, 420]], '#8792b4');
      d.poly([[330, 420], [452, 232], [560, 420]], '#9aa6c4');
      d.poly([[262, 218], [300, 150], [338, 218], [316, 206], [300, 226], [284, 204]], '#ffffff');
      d.poly([[84, 240], [110, 196], [136, 240], [112, 228]], '#ffffff');
      c.fillStyle = '#8ed69a';
      c.fillRect(PX, 410, PW, 260);
      d.line([[PX, 410], [PX + PW, 410]], 6);
      for (let i = 0; i < 16; i++) {
        const gx = 30 + d.rnd() * 450, gy = 440 + d.rnd() * 190;
        d.line([[gx, gy], [gx + 4, gy - 12]], 3.5, '#59c46b');
        d.line([[gx + 9, gy], [gx + 12, gy - 9]], 3.5, '#59c46b');
      }
      // flag
      d.limb([[282, 500], [300, 330], [316, 176]], 9, '#b9814f');
      d.blob([[320, 178], [376, 166], [436, 186], [470, 176], [470, 262], [432, 274], [378, 252], [322, 266]], '#ffffff');
      c.save();
      d.blobPath([[320, 178], [376, 166], [436, 186], [470, 176], [470, 262], [432, 274], [378, 252], [322, 266]], false);
      c.clip();
      c.beginPath();
      c.moveTo(310, 222);
      c.quadraticCurveTo(376, 208, 432, 230);
      c.quadraticCurveTo(456, 232, 480, 220);
      c.lineTo(480, 290);
      c.lineTo(310, 290);
      c.closePath();
      c.fillStyle = C.red;
      c.fill();
      c.restore();
      d.blob([[320, 178], [376, 166], [436, 186], [470, 176], [470, 262], [432, 274], [378, 252], [322, 266]], null);
      // proud cat
      catBody(d, 190, 428, 180, 170, FUR.ginger, FUR.cream);
      d.limb([[248, 470], [286, 486]], 26, FUR.ginger);
      drawCatHead(d, 190, 356, 84, { fur: FUR.ginger, expr: 'joy', stripes: '#d9843f' });
      // pierogi
      d.ellipse(390, 566, 92, 30, '#ffffff');
      d.ellipse(390, 562, 66, 18, '#eef3f8', 0, false);
      const pierog = (x: number, y: number, rot: number): void => {
        c.save();
        c.translate(x, y);
        c.rotate(rot);
        c.beginPath();
        c.moveTo(-30, 6);
        c.quadraticCurveTo(0, -36, 30, 6);
        c.quadraticCurveTo(0, 16, -30, 6);
        c.closePath();
        c.fillStyle = '#ffeebf';
        c.fill();
        c.strokeStyle = INK_CSS;
        c.lineWidth = 5;
        c.stroke();
        for (let i = 0; i < 5; i++) d.dot(-18 + i * 9, -6 - Math.sin((i / 4) * Math.PI) * 9, 2.3, '#c9a35c');
        c.restore();
      };
      pierog(352, 556, -0.15);
      pierog(424, 558, 0.2);
      pierog(388, 540, 0.02);
      d.line([[368, 510], [362, 496], [372, 484]], 4, '#ffffff');
      d.line([[404, 508], [398, 494], [408, 482]], 4, '#ffffff');
      drawText(c, 'POLSKA', 196, 84, 118, { maxW: 330, shadow: 6, rot: -0.03 });
      drawText(c, 'GUROM', 250, 624, 80, { maxW: 440, shadow: 5, fill: C.red, stroke: '#ffffff', lw: 0.16, shadowColor: INK_CSS });
    },
  },

  // --- parent, reading no. 1000 -------------------------------------------------------
  rodzic_1000: {
    bg: '#d6cbf0',
    draw(d, c) {
      // tally marks: every previous reading
      c.save();
      c.strokeStyle = '#a99bd0';
      c.lineWidth = 3.2;
      c.lineCap = 'round';
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 8; col++) {
          const x = 34 + col * 58 + (row % 2) * 10, y = 124 + row * 46;
          for (let k = 0; k < 4; k++) {
            c.beginPath();
            c.moveTo(x + k * 8 + d.j(), y);
            c.lineTo(x + k * 8 + d.j(), y + 28);
            c.stroke();
          }
          c.beginPath();
          c.moveTo(x - 6, y + 22);
          c.lineTo(x + 30, y + 6);
          c.stroke();
        }
      }
      c.restore();
      // moon: it is late
      d.circle(440, 150, 34, '#fff1b8');
      c.fillStyle = '#d6cbf0';
      c.beginPath();
      c.arc(454, 140, 28, 0, Math.PI * 2);
      c.fill();
      hand(c, 'z z z', 380, 196, 28, -0.2, '#8a7ab8');
      // floor
      c.fillStyle = '#b9a9e0';
      c.fillRect(PX, 560, PW, 110);
      // parent in a dressing gown
      catBody(d, 196, 392, 270, 240, '#3fa7a3');
      d.line([[196, 396], [176, 500], [196, 628]], 5);
      for (const [dx, dy] of [[-70, 470], [-40, 540], [60, 470], [84, 560], [-90, 590]] as Pt[]) d.dot(196 + dx, dy, 6, '#8fe0d8');
      drawCatHead(d, 196, 300, 104, { fur: FUR.brown, fur2: FUR.cream, expr: 'tired', stripes: '#a87242', blush: false });
      // bed hair
      d.line([[170, 204], [160, 176], [182, 196]], 5);
      d.line([[196, 198], [200, 166], [212, 196]], 5);
      d.line([[224, 204], [240, 180], [236, 206]], 5);
      // the book (we see the cover)
      c.save();
      c.translate(206, 500);
      c.rotate(-0.06);
      d.rect(-92, -62, 184, 124, C.orange, 6);
      d.line([[0, -60], [0, 60]], 5);
      c.fillStyle = '#fffaf0';
      c.fillRect(8, -52, 76, 104);
      const lw = d.lw;
      d.lw = 3;
      drawCatHead(d, 46, -14, 22, { fur: FUR.white, fur2: FUR.white, expr: 'happy', whiskers: false, blush: false });
      d.lw = lw;
      drawText(c, 'KOTEK', 46, 22, 17, { font: FONT_ROUND, fill: INK_CSS, stroke: null });
      drawText(c, 'IDZIE SPAĆ', 46, 40, 13, { font: FONT_ROUND, fill: INK_CSS, stroke: null });
      hand(c, 'tom 67', -46, 44, 17, 0, '#7a3d10');
      c.restore();
      // paws holding the book
      d.ellipse(116, 508, 22, 28, FUR.brown);
      d.ellipse(300, 496, 22, 28, FUR.brown);
      // the kitten
      catBody(d, 412, 560, 100, 110, C.yellow);
      const lw2 = d.lw;
      d.lw = 5;
      drawCatHead(d, 412, 522, 56, { fur: FUR.ginger, expr: 'joy', rot: -0.12 });
      d.lw = lw2;
      speech(d, 300, 326, 190, 96, [404, 462], ['Przeczytaj', 'jeszcze raz!'], 30);
      drawText(c, 'CZYTANIE NR 1000', CX, 70, 80, { maxW: 448, shadow: 6 });
      hand(c, '(dzisiaj)', 432, 112, 26, -0.08, '#5a4a8a');
    },
  },

  // --- side eye -----------------------------------------------------------------------
  side_eye: {
    bg: '#c3aef5',
    draw(d, c) {
      c.fillStyle = '#ffdf7a';
      c.beginPath();
      c.moveTo(PX + PW, PY);
      c.lineTo(PX + PW, PY + PH);
      c.lineTo(PX, PY + PH);
      c.closePath();
      c.fill();
      catBody(d, CX - 10, 470, 300, 220, FUR.white, FUR.white);
      drawCatHead(d, CX, 352, 152, { fur: FUR.white, fur2: FUR.white, expr: 'side', lookX: 1, rot: -0.07, ear: '#ffb3c7' });
      // a spot, for character
      c.save();
      c.globalAlpha = 0.9;
      d.ellipse(CX - 96, 258, 40, 30, FUR.dark, -0.5, false);
      c.restore();
      drawText(c, 'BOMBASTIC', CX, 80, 108, { maxW: 444, shadow: 6 });
      hand(c, '(kryminalnie obraźliwe)', CX, 146, 27, -0.02, '#4a3a7a');
      drawText(c, 'SIDE EYE', CX, 592, 128, { maxW: 444, shadow: 7, fill: C.yellow });
    },
  },

  // --- gg ez ----------------------------------------------------------------------------
  gg_ez: {
    bg: '#a8e0a0',
    draw(d, c) {
      d.sunburst(CX, 410, 640, '#a8e0a0', '#c3ecbc', 10, 0.1);
      drawText(c, 'GG EZ', CX, 138, 220, { maxW: 440, shadow: 9, fill: C.yellow, rot: -0.04 });
      catBody(d, CX, 492, 220, 180, FUR.grey, '#eef0f6');
      // thumbs-up paw
      d.limb([[340, 540], [392, 500], [404, 440]], 30, FUR.grey);
      d.circle(406, 426, 24, FUR.grey);
      d.limb([[406, 410], [410, 384]], 12, FUR.grey);
      drawCatHead(d, CX, 400, 112, { fur: FUR.grey, fur2: '#eef0f6', expr: 'smug', stripes: '#8a90a6' });
      // ... but it clearly was not easy
      const plaster = (x: number, y: number, rot: number): void => {
        c.save();
        c.translate(x, y);
        c.rotate(rot);
        d.rect(-30, -10, 60, 20, '#f6d2a8', 9);
        c.fillStyle = '#e5b98a';
        c.fillRect(-10, -8, 20, 16);
        for (const [hx, hy] of [[-20, -3], [-20, 4], [20, -3], [20, 4]] as Pt[]) d.dot(hx, hy, 1.6, '#b98f62');
        c.restore();
      };
      plaster(CX - 54, 318, -0.5);
      plaster(CX - 44, 322, 0.6);
      plaster(CX + 96, 448, 0.3);
      // black eye + bent ear bandage + stars
      c.save();
      c.globalAlpha = 0.45;
      d.ellipse(CX + 48, 396, 30, 22, '#7a5aa8', 0, false);
      c.restore();
      d.star(134, 318, 20, 9, C.yellow);
      d.star(104, 372, 13, 6, C.yellow);
      d.star(396, 300, 15, 7, C.yellow);
      // sweat
      for (const [sx, sy] of [[150, 430], [372, 356]] as Pt[]) {
        c.beginPath();
        c.moveTo(sx, sy - 16);
        c.quadraticCurveTo(sx + 12, sy + 6, sx, sy + 10);
        c.quadraticCurveTo(sx - 12, sy + 6, sx, sy - 16);
        c.fillStyle = '#9fd8ff';
        c.fill();
        c.strokeStyle = INK_CSS;
        c.lineWidth = 4;
        c.stroke();
      }
      hand(c, '(nie było ez)', CX, 630, 30, -0.02, '#2f5a2a');
    },
  },

  // --- loading cat ------------------------------------------------------------------------
  loading_cat: {
    bg: '#dfe9f5',
    draw(d, c) {
      drawText(c, 'ŁADOWANIE KOTA...', CX, 100, 78, { maxW: 444, shadow: 5 });
      const bx = 44, by = 236, bw = 424, bh = 116;
      const fill = 0.67;
      const fx = bx + 12 + (bw - 24) * fill;
      d.rect(bx, by, bw, bh, '#ffffff', 26);
      // ghost of the cat still to be loaded
      c.save();
      c.setLineDash([12, 12]);
      c.strokeStyle = '#b4c0d2';
      c.lineWidth = 5;
      c.strokeRect(fx + 44, by + 18, bx + bw - 16 - (fx + 44), bh - 36);
      c.restore();
      // tail
      d.limb([[bx + 30, by + 58], [bx - 4, by + 50], [bx - 14, by - 4], [bx + 20, by - 30]], 22, FUR.ginger);
      // long body
      d.rect(bx + 12, by + 14, fx - bx - 12, bh - 28, FUR.ginger, 30);
      c.save();
      d.rectPath(bx + 15, by + 17, fx - bx - 18, bh - 34, 28);
      c.clip();
      for (let x = bx + 50; x < fx - 50; x += 34) {
        d.line([[x, by + 10], [x + 6, by + 44]], 11, '#d9843f');
      }
      c.fillStyle = FUR.cream;
      c.fillRect(bx, by + bh - 44, bw, 40);
      c.restore();
      d.rect(bx + 12, by + 14, fx - bx - 12, bh - 28, null, 30);
      // paws dangling over the bar
      for (const px of [bx + 56, bx + 96, fx - 96, fx - 56]) d.ellipse(px, by + bh - 6, 17, 22, FUR.cream);
      drawCatHead(d, fx + 4, by + 54, 70, { fur: FUR.ginger, expr: 'happy', stripes: '#d9843f' });
      // tick marks
      for (let i = 0; i <= 10; i++) {
        const tx = bx + 12 + ((bw - 24) * i) / 10;
        d.line([[tx, by + bh + 14], [tx, by + bh + (i % 5 === 0 ? 34 : 24)]], 4);
      }
      hand(c, '0', bx + 12, by + bh + 52, 24);
      hand(c, '100', bx + bw - 14, by + bh + 52, 24);
      drawText(c, '67%', CX, 500, 176, { shadow: 8, fill: C.yellow });
      hand(c, 'proszę czekać. kot się wydłuża.', CX, 612, 30, -0.01, '#4a5a7a');
    },
  },

  // --- touch grass ---------------------------------------------------------------------------
  touch_grass: {
    bg: '#cfeaff',
    draw(d, c) {
      // sun
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        d.line([[430 + Math.cos(a) * 50, 180 + Math.sin(a) * 50], [430 + Math.cos(a) * 70, 180 + Math.sin(a) * 70]], 6, '#f2b632');
      }
      d.circle(430, 180, 38, C.yellow);
      d.ellipse(110, 190, 54, 22, '#ffffff', 0, false);
      d.ellipse(150, 176, 40, 22, '#ffffff', 0, false);
      // ground: suspiciously bare
      c.fillStyle = '#e9d9a8';
      c.fillRect(PX, 470, PW, 200);
      d.line([[PX, 470], [PX + PW, 470]], 6);
      // gamepad left behind
      c.save();
      c.translate(86, 556);
      c.rotate(-0.2);
      d.rect(-44, -22, 88, 44, '#6b647c', 18);
      d.line([[-26, -6], [-26, 8]], 5, '#ffffff');
      d.line([[-33, 1], [-19, 1]], 5, '#ffffff');
      d.dot(20, -4, 5, C.red);
      d.dot(31, 6, 5, C.yellow);
      c.restore();
      d.line([[128, 540], [180, 520], [176, 500]], 3.5);
      // the cat, at full stretch, as far from the grass as possible
      catBody(d, 168, 372, 190, 180, FUR.dark, '#d9d2e6');
      d.limb([[214, 424], [280, 440], [338, 448]], 24, FUR.dark);
      d.circle(344, 448, 15, '#d9d2e6');
      drawCatHead(d, 168, 300, 88, { fur: FUR.dark, fur2: '#d9d2e6', expr: 'squint', lookX: 1, blush: false, rot: 0.06 });
      // the grass (1 pc.)
      d.blob([[364, 474], [366, 420], [384, 384], [380, 430], [378, 474]], C.green);
      d.line([[410, 372], [396, 388]], 4);
      d.line([[396, 388], [398, 376]], 4);
      d.line([[396, 388], [408, 388]], 4);
      hand(c, 'trawa (1 szt.)', 444, 356, 26, -0.06);
      // sparkles of contact
      d.line([[352, 420], [346, 408]], 4);
      d.line([[340, 428], [326, 424]], 4);
      drawText(c, 'DOTKNIJ TRAWY', CX, 84, 96, { maxW: 444, shadow: 6 });
      // achievement toast
      d.rect(210, 560, 274, 70, INK_CSS, 16);
      d.star(246, 594, 18, 8, C.yellow, 5, -Math.PI / 2, false);
      drawText(c, 'OSIĄGNIĘCIE ODBLOKOWANE', 370, 582, 15, { font: FONT_ROUND, fill: '#b9bcc8', stroke: null, maxW: 190 });
      drawText(c, 'Wyszedł z domu', 370, 606, 24, { font: FONT_ROUND, fill: '#ffffff', stroke: null, maxW: 190 });
    },
  },

  // --- NIE! ---------------------------------------------------------------------------------
  nie: {
    bg: '#ffe08a',
    draw(d, c) {
      d.hatch(PX, PY, PW, PH, '#ffeeb8', 26, 9, 0.9);
      drawText(c, 'NIE!', CX, 140, 250, { maxW: 430, shadow: 10, fill: C.red, lw: 0.1, rot: -0.04 });
      // the questions nobody should have asked
      hand(c, 'Obiadek?', 86, 300, 31, -0.14);
      hand(c, 'Spać?', 70, 392, 31, 0.1);
      hand(c, 'Buty?', 436, 296, 31, 0.12);
      hand(c, 'Kąpiel?', 440, 388, 31, -0.1);
      hand(c, 'Lody?', 70, 486, 31, -0.08);
      hand(c, '...NIE! (tak)', 436, 484, 25, 0.08, '#7a5a1a');
      // floor + thrown things
      c.fillStyle = '#f2c85a';
      c.fillRect(PX, 590, PW, 80);
      d.ellipse(92, 620, 30, 12, '#59c46b');
      d.circle(74, 606, 13, '#59c46b');
      d.circle(96, 600, 14, '#59c46b');
      d.circle(114, 610, 12, '#59c46b');
      c.save();
      c.translate(428, 618);
      c.rotate(0.5);
      d.rect(-34, -12, 68, 24, C.blue, 10);
      d.rect(-34, -12, 30, 24, '#ffffff', 10);
      c.restore();
      // toddler cat with crossed arms
      catBody(d, CX, 466, 190, 160, '#ffffff');
      c.save();
      d.blobPath([[CX - 57, 466], [CX + 57, 466], [CX + 99, 554], [CX + 89, 626], [CX - 89, 626], [CX - 99, 554]], false);
      c.clip();
      for (let y = 478; y < 640; y += 28) {
        c.fillStyle = C.blue;
        c.fillRect(120, y, 280, 13);
      }
      c.restore();
      catBody(d, CX, 466, 190, 160, 'rgba(0,0,0,0)');
      d.limb([[CX - 84, 520], [CX - 10, 548], [CX + 62, 530]], 30, FUR.ginger);
      d.limb([[CX + 84, 520], [CX + 10, 552], [CX - 62, 536]], 30, FUR.ginger);
      drawCatHead(d, CX, 388, 106, { fur: FUR.ginger, expr: 'angry', stripes: '#d9843f' });
      // steam of fury
      d.line([[CX - 120, 300], [CX - 138, 282], [CX - 124, 268]], 5);
      d.line([[CX + 120, 300], [CX + 138, 282], [CX + 124, 268]], 5);
      hand(c, 'lat 2. negocjator.', CX, 640, 25, 0, '#7a5a1a');
    },
  },

  // --- rainbow herring ----------------------------------------------------------------------
  teczowy_sledz: {
    bg: '#262d5c',
    draw(d, c) {
      // stars
      for (let i = 0; i < 70; i++) d.dot(PX + d.rnd() * PW, PY + d.rnd() * PH, 1 + d.rnd() * 2.2, i % 5 === 0 ? '#ffd23f' : '#e6e9ff');
      for (const [sx, sy, sr] of [[70, 180, 13], [440, 210, 16], [120, 500, 11], [420, 470, 12], [250, 190, 9], [470, 120, 8]] as [number, number, number][]) sparkle(d, sx, sy, sr, '#fff6c9');
      // little ringed planet
      d.circle(96, 560, 26, '#ff9ecb');
      d.ellipse(96, 560, 44, 9, null, -0.3);
      // rainbow trail, in proud wobbly steps
      const bands = [C.red, C.orange, C.yellow, C.green, C.blue, C.purple];
      const bh = 15;
      for (let seg = 0; seg < 7; seg++) {
        const x0 = PX + seg * 40, yo = (seg % 2 ? 9 : -9) + 332 - (bands.length * bh) / 2;
        bands.forEach((col, i) => {
          c.fillStyle = col;
          c.fillRect(x0, yo + i * bh, 41, bh + 0.5);
        });
      }
      // herring: tail, fins, body
      d.poly([[250, 332], [196, 284], [214, 332], [196, 382]], '#7fa9d9');
      d.poly([[330, 286], [366, 250], [392, 288]], '#7fa9d9');
      d.poly([[340, 372], [360, 400], [380, 374]], '#7fa9d9');
      const body: Pt[] = [[244, 332], [290, 290], [370, 280], [440, 302], [470, 332], [440, 362], [370, 384], [290, 374]];
      d.blob(body, '#dfeaf5');
      c.save();
      d.blobPath(body, false);
      c.clip();
      c.fillStyle = '#6f9fd6';
      c.fillRect(230, 270, 260, 52);
      for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) d.arc(300 + i * 28 + k * 14, 336 + k * 18, 12, Math.PI * 1.55, Math.PI * 0.45, 3, '#9fb9d6');
      c.restore();
      d.blob(body, null);
      d.arc(400, 332, 30, Math.PI * 0.62, Math.PI * 1.38, 4);
      d.circle(432, 322, 11, '#ffffff');
      d.dot(435, 322, 4.5);
      d.arc(446, 342, 12, Math.PI * 0.35, Math.PI * 0.85, 4);
      // space helmet
      c.save();
      c.globalAlpha = 0.22;
      d.dot(428, 330, 58, '#cfeaff');
      c.restore();
      c.beginPath();
      c.arc(428, 330, 58, 0, Math.PI * 2);
      c.strokeStyle = '#e6f2ff';
      c.lineWidth = 5;
      c.stroke();
      d.arc(428, 330, 46, Math.PI * 1.15, Math.PI * 1.42, 5, '#ffffff');
      // speed sparkles
      d.star(214, 250, 14, 6, C.yellow);
      d.star(170, 420, 11, 5, C.yellow);
      d.star(300, 446, 9, 4, C.yellow);
      drawText(c, 'TĘCZOWY', CX, 92, 116, { maxW: 444, shadow: 7, stroke: '#12142e', shadowColor: C.pink });
      drawText(c, 'ŚLEDŹ', CX, 560, 150, { maxW: 444, shadow: 8, stroke: '#12142e', shadowColor: C.teal, fill: C.yellow });
    },
  },
  // --- Christmas event: the carp from the bathtub --------------------------------------------
  karp: {
    bg: '#bfe6e2',
    draw(d, c) {
      tileGrid(c, 62, '#d8f2ee', 5);
      drawText(c, 'KARP TO TEŻ', CX, 86, 92, { maxW: 440, shadow: 6, rot: -0.02 });
      // cat with a towel, waiting for its turn since Tuesday
      catBody(d, 116, 372, 120, 170, FUR.ginger, FUR.cream);
      drawCatHead(d, 116, 304, 72, { fur: FUR.ginger, expr: 'side', lookX: 1, stripes: '#d9843f' });
      d.rect(68, 372, 96, 34, C.pink, 12);
      d.rect(136, 378, 34, 96, C.pink, 8);
      // the carp
      d.blob([[262, 470], [250, 350], [268, 250], [322, 196], [376, 216], [404, 300], [408, 470]], '#d9a04a');
      d.blob([[336, 470], [344, 360], [352, 280], [384, 290], [398, 360], [400, 470]], '#f5d999', false);
      for (const [x, y] of [[282, 350], [306, 330], [284, 392], [310, 374], [288, 434], [314, 418]] as Pt[]) d.arc(x, y, 13, 0.1, Math.PI - 0.1, 4, '#a8742c');
      d.circle(318, 262, 25, '#ffffff');
      d.dot(323, 265, 11);
      d.circle(380, 258, 20, '#ffffff');
      d.dot(382, 261, 9);
      d.ellipse(362, 312, 32, 17, '#f3a98a');
      d.line([[342, 312], [362, 317], [382, 312]], 5);
      d.line([[330, 318], [308, 334], [302, 352]], 5);
      d.line([[392, 316], [410, 328], [416, 344]], 5);
      d.ellipse(246, 420, 40, 20, '#e8743c', -0.7);
      // hat
      d.poly([[272, 224], [404, 226], [312, 140]], C.red);
      d.limb([[270, 228], [336, 212], [404, 232]], 24, '#ffffff');
      d.circle(308, 142, 16, '#ffffff');
      // bathtub + foam
      d.blob([[150, 456], [CX + 60, 446], [488, 456], [478, 560], [CX + 60, 588], [176, 566]], '#ffffff');
      d.limb([[150, 458], [CX + 60, 452], [486, 458]], 22, '#fffaf0');
      for (const [x, y, r] of [[196, 440, 20], [226, 430, 24], [430, 436, 23], [460, 442, 17], [254, 446, 16]] as [number, number, number][]) d.circle(x, y, r, '#f4fbff');
      d.circle(212, 586, 14, C.yellow);
      d.circle(430, 584, 14, C.yellow);
      hand(c, 'łazienka zajęta do 24.12', 322, 520, 27, -0.02, '#5a6a80');
      drawText(c, 'KOLEGA', CX, 606, 96, { maxW: 400, shadow: 6, fill: C.yellow });
    },
  },

  // --- Christmas event: the empty plate -------------------------------------------------------
  puste_miejsce: {
    bg: '#31406e',
    draw(d, c) {
      // window with the first star
      d.rect(150, 156, 212, 178, '#1f2a52', 6);
      for (const [x, y] of [[182, 190], [330, 196], [196, 268], [318, 292], [252, 300]] as Pt[]) d.dot(x, y, 4, '#ffffff');
      d.star(262, 226, 40, 17, C.yellow);
      d.line([[256, 158], [256, 178]], 7, '#fff3dc');
      d.rect(150, 156, 212, 178, null, 6);
      drawText(c, 'CZEKAMY', CX, 78, 100, { maxW: 430, shadow: 6 });
      // someone is already under the table, head just above the edge
      drawCatHead(d, 404, 396, 58, { fur: FUR.grey, fur2: '#e9ecf5', expr: 'side', lookX: -1, stripes: '#8a90a6', blush: false });
      // table with a white cloth and a bit of hay peeking out
      d.poly([[PX - 10, 432], [W, 432], [W, 566], [PX - 10, 566]], '#fffaf0');
      for (let x = 34; x < W; x += 52) d.arc(x, 566, 26, 0, Math.PI, 5, INK_CSS);
      for (const x of [70, 442]) {
        d.star(x, 526, 20, 9, C.red, 6);
      }
      for (let i = 0; i < 22; i++) d.line([[CX - 70 + i * 6 + d.rnd() * 8, 508], [CX - 96 + i * 9, 532 + d.rnd() * 12]], 4, i % 2 ? '#e2c25a' : '#c9a63c');
      // the plate
      d.ellipse(CX, 478, 122, 40, '#ffffff');
      d.ellipse(CX, 474, 78, 23, '#eef3fb');
      d.line([[104, 458], [96, 506]], 7, '#8a94ab');
      d.line([[402, 456], [410, 506]], 7, '#8a94ab');
      hand(c, '(pusty)', CX, 476, 27, 0, '#8a94ab');
      drawText(c, 'NA GOŚCIA', CX, 590, 74, { maxW: 430, shadow: 6, fill: C.yellow });
      hand(c, 'gość już jest pod stołem', CX, 633, 23, 0, '#dfe6ff');
    },
  },

  // --- Christmas event: uncle has a question --------------------------------------------------
  wujek: {
    bg: '#f6d9c4',
    draw(d, c) {
      d.hatch(PX, PY, PW, PH, '#fbe8da', 30, 10, 0.9);
      drawText(c, 'WUJEK PYTA', CX, 82, 100, { maxW: 440, shadow: 6 });
      speech(d, 40, 134, 268, 138, [226, 322], ['A kiedy', 'jakieś kocięta?'], 36);
      hand(c, 'a w szkole jak?', 392, 158, 27, 0.1, '#8a5a3a');
      hand(c, 'a prawko?', 408, 212, 27, -0.06, '#8a5a3a');
      suit(d, 268, 440, 300, 200, '#7a5a48', C.red);
      drawCatHead(d, 268, 364, 96, { fur: '#c98f5a', expr: 'smug', stripes: '#9a6638' });
      // moustache of authority
      d.blob([[268, 396], [228, 384], [190, 402], [176, 430], [216, 426], [268, 414]], '#6b4326');
      d.blob([[268, 396], [308, 384], [346, 402], [360, 430], [320, 426], [268, 414]], '#6b4326');
      // herring on a fork
      d.line([[418, 560], [432, 430]], 9, '#8a94ab');
      d.ellipse(434, 410, 44, 17, '#8fb6d2', -0.5);
      d.poly([[398, 430], [372, 432], [388, 456]], '#5b8fb5');
      d.dot(456, 396, 4);
      c.fillStyle = '#fffaf0';
      c.fillRect(PX, 560, PW, 100);
      d.line([[PX, 560], [W - PX, 560]], 6);
      drawText(c, 'KOTEK JE SAŁATKĘ', CX, 602, 52, { maxW: 440, shadow: 4, fill: C.yellow });
    },
  },
};

export const POSTER_IDS: string[] = Object.keys(POSTERS);

// ---------------------------------------------------------------------------
// rendering + cache
// ---------------------------------------------------------------------------

/** Generic poster for unknown ids: the id itself as a headline. */
function drawGeneric(d: Doodle, c: CanvasRenderingContext2D, text: string): void {
  d.sunburst(CX, 250, 640, '#ffe9c2', '#fff4dc', 10, 0.2);
  const clean = (text || '67').replace(/_/g, ' ').toUpperCase().slice(0, 60);
  let size = 110;
  let lines = wrapText(c, clean, size, 420, FONT_MEME, 400);
  while (size > 36 && lines.length * size * 1.1 > 300) {
    size -= 8;
    lines = wrapText(c, clean, size, 420, FONT_MEME, 400);
  }
  const y0 = 210 - ((lines.length - 1) * size * 1.12) / 2;
  lines.forEach((l, i) => drawText(c, l, CX, y0 + i * size * 1.12, size, { maxW: 440, shadow: Math.max(3, size * 0.06) }));
  catBody(d, CX, 520, 200, 160, FUR.ginger, FUR.cream);
  drawCatHead(d, CX, 468, 92, { fur: FUR.ginger, expr: 'happy', stripes: '#d9843f' });
}

function renderPoster(canvas: HTMLCanvasElement, id: string): void {
  const c = canvas.getContext('2d')!;
  const def: PosterDef | undefined = Object.prototype.hasOwnProperty.call(POSTERS, id) ? POSTERS[id] : undefined;
  const seed = hashString(id) || 67;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.clearRect(0, 0, W, H);
  drawPaper(c, W, H, def?.paper ?? '#fffaf0', seed);
  const d = new Doodle(c, seed);
  c.save();
  c.beginPath();
  c.rect(PX, PY, PW, PH);
  c.clip();
  c.fillStyle = def?.bg ?? '#fff4dc';
  c.fillRect(PX, PY, PW, PH);
  try {
    if (def) def.draw(d, c);
    else drawGeneric(d, c, id);
  } catch (e) {
    console.error('poster', id, e);
  }
  c.restore();
  c.globalAlpha = 1;
  c.setLineDash([]);
  d.lw = 7;
  d.jit = 1.2;
  d.rect(PX, PY, PW, PH, null, 5);
  drawGrain(c, W, H, seed + 1);
}

const canvases = new Map<string, HTMLCanvasElement>();
const textures = new Map<string, THREE.CanvasTexture>();

/** The 512 x 666 canvas of a poster (drawn on first use, redrawn once when the bundled fonts arrive). */
export function getPosterCanvas(id: string): HTMLCanvasElement {
  const key = String(id ?? '');
  let cv = canvases.get(key);
  if (cv) return cv;
  cv = newCanvas(W, H);
  canvases.set(key, cv);
  renderPoster(cv, key);
  const canvas = cv;
  afterFonts(() => {
    renderPoster(canvas, key);
    const t = textures.get(key);
    if (t) t.needsUpdate = true;
  });
  return cv;
}

/** Cached poster texture. Unknown ids get a generic text poster with the id as the headline. */
export function getPosterTexture(id: string): THREE.Texture {
  const key = String(id ?? '');
  let t = textures.get(key);
  if (t) return t;
  t = canvasTexture(getPosterCanvas(key));
  t.name = `poster:${key}`;
  textures.set(key, t);
  return t;
}
