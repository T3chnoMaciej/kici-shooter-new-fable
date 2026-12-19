/**
 * Kici-Shooter 67 - 2D doodle toolkit for hand-drawn canvas art (meme posters, signs, rugs, windows).
 *
 * House style: cream paper, thick wobbly ink outlines, flat pastel fills, crayon grain.
 * Everything here is original procedural drawing - no external images.
 */
import '../ui/fonts';
import { INK } from './toon';

export const INK_CSS = '#2a2233';
export const PAPER_CSS = '#fffaf0';

export const FONT_MEME = 'Anton, Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif';
export const FONT_COMIC = '"Comic Neue", "Comic Sans MS", "Chalkboard SE", cursive';
export const FONT_ROUND = '"Baloo 2", "Arial Rounded MT Bold", "Trebuchet MS", sans-serif';
export const FONT_HAND = '"Patrick Hand", "Comic Neue", "Comic Sans MS", cursive';

export type Pt = [number, number];

// ---------------------------------------------------------------------------
// colour + random helpers
// ---------------------------------------------------------------------------

export function hex(c: number): string {
  return '#' + (c & 0xffffff).toString(16).padStart(6, '0');
}
export function mixColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t), g = Math.round(ag + (bg - ag) * t), bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}
export const lighten = (c: number, t: number): number => mixColor(c, 0xffffff, t);
export const darken = (c: number, t: number): number => mixColor(c, INK, t);

/** Small deterministic PRNG (mulberry32). */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
/** Position hash -> integer (stable per decor placement). */
export function hashPos(x: number, y: number, z: number): number {
  const h = Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(y * 10) | 0, 19349663) ^ Math.imul(Math.round(z * 10) | 0, 83492791);
  return (h ^ (h >>> 13)) >>> 0;
}

export function newCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// ---------------------------------------------------------------------------
// fonts: canvases are drawn immediately (fallback fonts) and redrawn once the bundled fonts are in.
// ---------------------------------------------------------------------------

let fontsReady = false;
let fontsRequested = false;
const fontWaiters: (() => void)[] = [];

function requestFonts(): void {
  if (fontsRequested) return;
  fontsRequested = true;
  const done = (): void => {
    fontsReady = true;
    for (const cb of fontWaiters.splice(0)) {
      try {
        cb();
      } catch (e) {
        console.error(e);
      }
    }
  };
  if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) {
    done();
    return;
  }
  const sample = 'AĄĆĘŁŃÓŚŹŻ aąćęłńóśźż 67!';
  const wants = ['400 48px Anton', '800 48px "Baloo 2"', '600 48px "Baloo 2"', '400 48px "Patrick Hand"', '700 48px "Comic Neue"', '400 48px "Comic Neue"'];
  Promise.all(wants.map((f) => document.fonts.load(f, sample).catch(() => [])))
    .then(done, done);
}

/** True once the bundled fonts have finished loading (or failed and we settled on fallbacks). */
export function areFontsReady(): boolean {
  requestFonts();
  return fontsReady;
}
/** Runs `redraw` once when the bundled fonts become available. Does nothing if they already are. */
export function afterFonts(redraw: () => void): void {
  requestFonts();
  if (!fontsReady) fontWaiters.push(redraw);
}
/** Resolves when the bundled fonts are usable for canvas text (dev harness / loading screens). */
export function fontsLoaded(): Promise<void> {
  requestFonts();
  return new Promise((res) => {
    if (fontsReady) res();
    else fontWaiters.push(res);
  });
}

// ---------------------------------------------------------------------------
// Doodle: wobbly hand-drawn primitives
// ---------------------------------------------------------------------------

export class Doodle {
  readonly ctx: CanvasRenderingContext2D;
  readonly rnd: () => number;
  /** Ink line width. */
  lw = 6;
  ink: string = INK_CSS;
  /** Wobble amplitude in px. */
  jit = 1.5;

  constructor(ctx: CanvasRenderingContext2D, seed: number) {
    this.ctx = ctx;
    this.rnd = makeRng(seed);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
  }

  j(): number {
    return (this.rnd() - 0.5) * 2 * this.jit;
  }

  private finish(fill: string | null | undefined, stroke: boolean): void {
    const c = this.ctx;
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = this.ink;
      c.lineWidth = this.lw;
      c.stroke();
    }
  }

  /** Closed smooth blob through (around) the points. */
  blobPath(pts: Pt[], wobble = true): void {
    const c = this.ctx;
    const n = pts.length;
    const p = wobble ? pts.map(([x, y]) => [x + this.j(), y + this.j()] as Pt) : pts;
    c.beginPath();
    c.moveTo((p[n - 1][0] + p[0][0]) / 2, (p[n - 1][1] + p[0][1]) / 2);
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % n];
      c.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    }
    c.closePath();
  }
  blob(pts: Pt[], fill?: string | null, stroke = true): void {
    this.blobPath(pts);
    this.finish(fill, stroke);
  }

  /** Polygon with straight (slightly wobbly) edges and rounded joins. */
  polyPath(pts: Pt[], closed = true): void {
    const c = this.ctx;
    c.beginPath();
    pts.forEach(([x, y], i) => {
      const px = x + this.j(), py = y + this.j();
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    });
    if (closed) c.closePath();
  }
  poly(pts: Pt[], fill?: string | null, stroke = true): void {
    this.polyPath(pts, true);
    this.finish(fill, stroke);
  }

  ellipsePath(cx: number, cy: number, rx: number, ry: number, rot = 0): void {
    const n = 14;
    const k = 1.026; // compensates the corner cutting of the midpoint spline
    const pts: Pt[] = [];
    const cr = Math.cos(rot), sr = Math.sin(rot);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = Math.cos(a) * rx * k, y = Math.sin(a) * ry * k;
      pts.push([cx + x * cr - y * sr, cy + x * sr + y * cr]);
    }
    this.blobPath(pts);
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, fill?: string | null, rot = 0, stroke = true): void {
    this.ellipsePath(cx, cy, rx, ry, rot);
    this.finish(fill, stroke);
  }
  circle(cx: number, cy: number, r: number, fill?: string | null, stroke = true): void {
    this.ellipse(cx, cy, r, r, fill, 0, stroke);
  }

  rectPath(x: number, y: number, w: number, h: number, r = 0): void {
    const c = this.ctx;
    const rr = Math.min(r, w / 2, h / 2);
    const j = (): number => this.j() * 0.7;
    c.beginPath();
    c.moveTo(x + rr + j(), y + j());
    c.lineTo(x + w - rr + j(), y + j());
    c.quadraticCurveTo(x + w, y, x + w + j(), y + rr + j());
    c.lineTo(x + w + j(), y + h - rr + j());
    c.quadraticCurveTo(x + w, y + h, x + w - rr + j(), y + h + j());
    c.lineTo(x + rr + j(), y + h + j());
    c.quadraticCurveTo(x, y + h, x + j(), y + h - rr + j());
    c.lineTo(x + j(), y + rr + j());
    c.quadraticCurveTo(x, y, x + rr, y);
    c.closePath();
  }
  rect(x: number, y: number, w: number, h: number, fill?: string | null, r = 0, stroke = true): void {
    this.rectPath(x, y, w, h, r);
    this.finish(fill, stroke);
  }

  /** Open smooth ink stroke through the points. */
  line(pts: Pt[], width = this.lw, color: string = this.ink): void {
    const c = this.ctx;
    const n = pts.length;
    c.beginPath();
    const p = pts.map(([x, y]) => [x + this.j() * 0.6, y + this.j() * 0.6] as Pt);
    c.moveTo(p[0][0], p[0][1]);
    if (n === 2) c.lineTo(p[1][0], p[1][1]);
    else {
      for (let i = 1; i < n - 1; i++) {
        const a = p[i], b = p[i + 1];
        const last = i === n - 2;
        c.quadraticCurveTo(a[0], a[1], last ? b[0] : (a[0] + b[0]) / 2, last ? b[1] : (a[1] + b[1]) / 2);
      }
    }
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }

  /** Outlined sausage along a path: arms, legs, tails, ropes. */
  limb(pts: Pt[], width: number, fill: string): void {
    const c = this.ctx;
    const n = pts.length;
    const trace = (): void => {
      c.beginPath();
      c.moveTo(pts[0][0], pts[0][1]);
      if (n === 2) c.lineTo(pts[1][0], pts[1][1]);
      else {
        for (let i = 1; i < n - 1; i++) {
          const a = pts[i], b = pts[i + 1];
          const last = i === n - 2;
          c.quadraticCurveTo(a[0], a[1], last ? b[0] : (a[0] + b[0]) / 2, last ? b[1] : (a[1] + b[1]) / 2);
        }
      }
    };
    trace();
    c.strokeStyle = this.ink;
    c.lineWidth = width + this.lw * 2;
    c.stroke();
    trace();
    c.strokeStyle = fill;
    c.lineWidth = width;
    c.stroke();
  }

  dot(x: number, y: number, r: number, color: string = this.ink): void {
    const c = this.ctx;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  }

  /** Arc stroke (mouths, brows, motion lines). Angles in radians, canvas convention. */
  arc(cx: number, cy: number, r: number, a0: number, a1: number, width = this.lw, color: string = this.ink): void {
    const c = this.ctx;
    c.beginPath();
    c.arc(cx, cy, r, a0, a1, a1 < a0);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }

  /** 5-point (or n-point) star polygon. */
  star(cx: number, cy: number, rOuter: number, rInner: number, fill?: string | null, points = 5, rot = -Math.PI / 2, stroke = true): void {
    const pts: Pt[] = [];
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? rOuter : rInner;
      const a = rot + (i / (points * 2)) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    this.poly(pts, fill, stroke);
  }

  heart(cx: number, cy: number, s: number, fill?: string | null, stroke = true): void {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(cx, cy + s * 0.9);
    c.bezierCurveTo(cx - s * 1.5, cy - s * 0.1, cx - s * 0.75, cy - s * 1.15, cx, cy - s * 0.4);
    c.bezierCurveTo(cx + s * 0.75, cy - s * 1.15, cx + s * 1.5, cy - s * 0.1, cx, cy + s * 0.9);
    c.closePath();
    this.finish(fill, stroke);
  }

  /** Crayon scribble shading inside a rectangle region (clip yourself for other shapes). */
  hatch(x: number, y: number, w: number, h: number, color: string, gap = 14, width = 5, alpha = 0.35): void {
    const c = this.ctx;
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    c.globalAlpha = alpha;
    c.strokeStyle = color;
    c.lineWidth = width;
    for (let d = -h; d < w; d += gap) {
      c.beginPath();
      c.moveTo(x + d + this.j() * 2, y + h + 4);
      c.lineTo(x + d + h * 0.9 + this.j() * 2, y - 4);
      c.stroke();
    }
    c.restore();
  }

  /** Radiating sunburst wedges around a point (meme-poster background). */
  sunburst(cx: number, cy: number, r: number, colorA: string, colorB: string, wedges = 12, rot = 0): void {
    const c = this.ctx;
    for (let i = 0; i < wedges * 2; i++) {
      const a0 = rot + (i / (wedges * 2)) * Math.PI * 2;
      const a1 = rot + ((i + 1) / (wedges * 2)) * Math.PI * 2 + 0.01;
      c.beginPath();
      c.moveTo(cx, cy);
      c.arc(cx, cy, r, a0, a1);
      c.closePath();
      c.fillStyle = i % 2 === 0 ? colorA : colorB;
      c.fill();
    }
  }
}

// ---------------------------------------------------------------------------
// paper, grain
// ---------------------------------------------------------------------------

/** Cream paper fill with fibres and speckles. */
export function drawPaper(ctx: CanvasRenderingContext2D, w: number, h: number, color: string = PAPER_CSS, seed = 7): void {
  const rnd = makeRng(seed);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  const n = Math.round((w * h) / 900);
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h;
    ctx.globalAlpha = 0.05 + rnd() * 0.07;
    ctx.strokeStyle = rnd() < 0.5 ? '#b89a6a' : '#ffffff';
    ctx.lineWidth = 1 + rnd();
    ctx.beginPath();
    const a = rnd() * Math.PI;
    const l = 3 + rnd() * 9;
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Crayon / gouache grain over the whole drawing: call last. */
export function drawGrain(ctx: CanvasRenderingContext2D, w: number, h: number, seed = 11, amount = 1): void {
  const rnd = makeRng(seed);
  const n = Math.round(((w * h) / 260) * amount);
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h;
    ctx.globalAlpha = 0.035 + rnd() * 0.05;
    ctx.strokeStyle = rnd() < 0.55 ? '#ffffff' : '#3a2c22';
    ctx.lineWidth = 1 + rnd() * 1.6;
    ctx.beginPath();
    const a = -0.9 + rnd() * 0.5;
    const l = 4 + rnd() * 12;
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  // soft darker edge, like a print that has been handled a lot
  ctx.globalAlpha = 1;
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(120,90,50,0)');
  g.addColorStop(1, 'rgba(120,90,50,0.16)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// text
// ---------------------------------------------------------------------------

export interface TextOpts {
  font?: string;
  weight?: number | string;
  fill?: string;
  /** Outline colour ('' / null = none). */
  stroke?: string | null;
  /** Outline width as a fraction of the font size. */
  lw?: number;
  maxW?: number;
  rot?: number;
  align?: CanvasTextAlign;
  /** Hard drop shadow offset in px (0 = none). */
  shadow?: number;
  shadowColor?: string;
  /** Letter spacing in px. */
  spacing?: number;
}

/**
 * Draws one line of text centred vertically on y. Shrinks to fit maxW. Returns the font size used.
 * Default look = meme caption: Anton, white fill, thick ink outline.
 */
export function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, o: TextOpts = {}): number {
  const font = o.font ?? FONT_MEME;
  const weight = o.weight ?? (font === FONT_MEME ? 400 : 800);
  const fill = o.fill ?? '#ffffff';
  const stroke = o.stroke === undefined ? INK_CSS : o.stroke;
  let s = size;
  ctx.save();
  const spacing = o.spacing ?? 0;
  const anyCtx = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ('letterSpacing' in anyCtx) anyCtx.letterSpacing = `${spacing}px`;
  ctx.font = `${weight} ${s}px ${font}`;
  if (o.maxW) {
    const w = ctx.measureText(text).width;
    if (w > o.maxW) {
      s = Math.max(8, Math.floor((s * o.maxW) / w));
      ctx.font = `${weight} ${s}px ${font}`;
    }
  }
  ctx.textAlign = o.align ?? 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.translate(x, y);
  if (o.rot) ctx.rotate(o.rot);
  const lw = s * (o.lw ?? 0.17);
  if (o.shadow) {
    ctx.fillStyle = o.shadowColor ?? INK_CSS;
    ctx.strokeStyle = o.shadowColor ?? INK_CSS;
    ctx.lineWidth = lw;
    if (stroke) ctx.strokeText(text, o.shadow, o.shadow);
    ctx.fillText(text, o.shadow, o.shadow);
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.strokeText(text, 0, 0);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, 0);
  ctx.restore();
  return s;
}

/** Greedy word wrap for the current options; returns the lines. */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, size: number, maxW: number, font: string = FONT_ROUND, weight: number | string = 800): string[] {
  ctx.save();
  ctx.font = `${weight} ${size}px ${font}`;
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const probe = line ? line + ' ' + word : word;
      if (line && ctx.measureText(probe).width > maxW) {
        out.push(line);
        line = word;
      } else line = probe;
    }
    out.push(line);
  }
  ctx.restore();
  return out;
}

// ---------------------------------------------------------------------------
// the house cat doodle
// ---------------------------------------------------------------------------

export type CatExpr =
  | 'happy' // dot eyes, little w mouth
  | 'joy' // closed ^ ^ eyes, open mouth
  | 'stoic' // half lids, flat mouth
  | 'smug' // closed curved eyes, smirk
  | 'worried' // raised brows, wobbly mouth, sweat drop
  | 'empty' // huge empty eyes, tiny mouth
  | 'side' // pupils pushed to the side, one raised brow
  | 'tired' // bags under half-closed eyes
  | 'angry' // slanted brows, pout
  | 'shock' // wide eyes, O mouth
  | 'calm' // closed line eyes, gentle smile
  | 'squint' // suspicious narrowed eyes
  | 'derp' // uneven eyes, tongue out
  | 'none'; // no eyes / mouth (caller draws e.g. sunglasses)

export interface CatOpts {
  fur?: string;
  /** Muzzle / cheek patch colour. */
  fur2?: string;
  ear?: string;
  expr?: CatExpr;
  /** Head tilt in radians. */
  rot?: number;
  /** Tabby stripes on the forehead. */
  stripes?: string | null;
  whiskers?: boolean;
  blush?: boolean;
  /** Pupil offset -1..1 for 'side' / 'empty' / 'shock'. */
  lookX?: number;
  lookY?: number;
  /** Horizontal stretch (chonk factor). */
  wide?: number;
  nose?: string;
}

/**
 * Draws the reusable cartoon cat head: round head, pointy ears, dot eyes, tiny nose, whiskers.
 * (x, y) = head centre, r = head radius. Uses the doodle's ink width.
 */
export function drawCatHead(d: Doodle, x: number, y: number, r: number, o: CatOpts = {}): void {
  const c = d.ctx;
  const fur = o.fur ?? '#f4a259';
  const fur2 = o.fur2 ?? '#fff3e0';
  const ear = o.ear ?? '#ffb3c7';
  const expr = o.expr ?? 'happy';
  const wide = o.wide ?? 1;
  const lookX = o.lookX ?? 0, lookY = o.lookY ?? 0;
  const lw = d.lw;
  c.save();
  c.translate(x, y);
  if (o.rot) c.rotate(o.rot);
  const rx = r * 1.1 * wide, ry = r * 0.94;

  // ears (behind the head)
  for (const s of [-1, 1]) {
    const bx = s * rx * 0.62;
    d.poly([[bx - s * r * 0.36, -ry * 0.55], [bx + s * r * 0.3, -ry * 1.42], [bx + s * r * 0.42, -ry * 0.3]], fur);
    const saveJ = d.jit;
    d.jit = 0.6;
    d.poly([[bx - s * r * 0.14, -ry * 0.62], [bx + s * r * 0.22, -ry * 1.12], [bx + s * r * 0.26, -ry * 0.52]], ear, false);
    d.jit = saveJ;
  }
  // head
  d.ellipse(0, 0, rx, ry, fur);
  // stripes
  if (o.stripes) {
    c.save();
    d.ellipsePath(0, 0, rx - lw * 0.5, ry - lw * 0.5);
    c.clip();
    for (const sx of [-0.22, 0, 0.22]) d.line([[sx * r, -ry * 1.02], [sx * r * 0.9, -ry * (sx === 0 ? 0.52 : 0.62)]], r * 0.085, o.stripes);
    for (const s of [-1, 1]) {
      d.line([[s * rx * 1.02, -r * 0.05], [s * rx * 0.74, -r * 0.02]], r * 0.075, o.stripes);
      d.line([[s * rx * 1.0, r * 0.2], [s * rx * 0.78, r * 0.18]], r * 0.075, o.stripes);
    }
    c.restore();
    d.ellipse(0, 0, rx, ry, null);
  }
  // muzzle patch
  if (fur2 !== fur) {
    c.save();
    c.beginPath();
    c.ellipse(0, r * 0.33, r * 0.47, r * 0.33, 0, 0, Math.PI * 2);
    c.fillStyle = fur2;
    c.fill();
    c.restore();
  }
  if (o.blush !== false) {
    c.save();
    c.globalAlpha = 0.5;
    for (const s of [-1, 1]) d.dot(s * rx * 0.62, r * 0.3, r * 0.13, '#ff9db0');
    c.restore();
  }

  // eyes
  const ex = r * 0.4 * (0.75 + 0.25 * wide), ey = -r * 0.06;
  const er = r * 0.085;
  const thin = Math.max(3, lw * 0.8);
  const white = (sx: number, rr: number, ry2 = rr): void => {
    c.beginPath();
    c.ellipse(sx * ex, ey, rr, ry2, 0, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
    c.strokeStyle = d.ink;
    c.lineWidth = thin;
    c.stroke();
  };
  switch (expr) {
    case 'happy':
      for (const s of [-1, 1]) d.dot(s * ex, ey, er);
      break;
    case 'joy':
      for (const s of [-1, 1]) d.arc(s * ex, ey + r * 0.07, r * 0.13, Math.PI * 1.12, Math.PI * 1.88, thin);
      break;
    case 'calm':
      for (const s of [-1, 1]) d.arc(s * ex, ey - r * 0.08, r * 0.13, Math.PI * 0.15, Math.PI * 0.85, thin);
      break;
    case 'smug':
      for (const s of [-1, 1]) d.arc(s * ex, ey - r * 0.07, r * 0.14, Math.PI * 0.12, Math.PI * 0.88, thin);
      d.line([[-ex - r * 0.16, ey - r * 0.3], [-ex + r * 0.14, ey - r * 0.36]], thin);
      d.line([[ex - r * 0.14, ey - r * 0.3], [ex + r * 0.16, ey - r * 0.24]], thin);
      break;
    case 'stoic':
      for (const s of [-1, 1]) {
        d.dot(s * ex, ey + r * 0.02, er * 1.05);
        d.line([[s * ex - r * 0.17, ey - r * 0.07], [s * ex + r * 0.17, ey - r * 0.07]], thin);
      }
      d.line([[-ex - r * 0.17, ey - r * 0.27], [-ex + r * 0.16, ey - r * 0.2]], thin);
      d.line([[ex - r * 0.16, ey - r * 0.2], [ex + r * 0.17, ey - r * 0.27]], thin);
      break;
    case 'tired':
      for (const s of [-1, 1]) {
        white(s, r * 0.17, r * 0.13);
        d.dot(s * ex, ey + r * 0.04, er * 0.9);
        // heavy lid
        c.beginPath();
        c.ellipse(s * ex, ey, r * 0.17, r * 0.13, 0, Math.PI, Math.PI * 2);
        c.fillStyle = fur;
        c.fill();
        d.line([[s * ex - r * 0.19, ey], [s * ex + r * 0.19, ey]], thin);
        // bags
        d.arc(s * ex, ey + r * 0.1, r * 0.2, Math.PI * 0.2, Math.PI * 0.8, thin * 0.8, '#8d6aa8');
        d.arc(s * ex, ey + r * 0.17, r * 0.2, Math.PI * 0.28, Math.PI * 0.72, thin * 0.7, '#8d6aa8');
      }
      break;
    case 'worried':
      for (const s of [-1, 1]) {
        white(s, r * 0.15);
        d.dot(s * ex + lookX * r * 0.05, ey + lookY * r * 0.05, er * 0.8);
        d.line([[s * ex - s * r * 0.16, ey - r * 0.34], [s * ex + s * r * 0.14, ey - r * 0.25]], thin);
      }
      break;
    case 'empty':
      for (const s of [-1, 1]) {
        white(s, r * 0.24);
        d.dot(s * ex + (lookX + s * 0.25) * r * 0.06, ey + lookY * r * 0.06, er * 0.55);
      }
      break;
    case 'shock':
      for (const s of [-1, 1]) {
        white(s, r * 0.2, r * 0.23);
        d.dot(s * ex + lookX * r * 0.07, ey + lookY * r * 0.07, er * 0.75);
      }
      break;
    case 'side':
      for (const s of [-1, 1]) {
        white(s, r * 0.21, r * 0.14);
        d.dot(s * ex + (lookX || 1) * r * 0.12, ey + lookY * r * 0.04, er * 0.95);
        // flat upper lid
        c.beginPath();
        c.ellipse(s * ex, ey, r * 0.22, r * 0.15, 0, Math.PI * 1.05, Math.PI * 1.95);
        c.closePath();
        c.fillStyle = fur;
        c.fill();
        d.line([[s * ex - r * 0.22, ey - r * 0.045], [s * ex + r * 0.22, ey - r * 0.045]], thin);
      }
      d.line([[-ex - r * 0.18, ey - r * 0.27], [-ex + r * 0.18, ey - r * 0.27]], thin);
      d.line([[ex - r * 0.18, ey - r * 0.4], [ex + r * 0.18, ey - r * 0.3]], thin);
      break;
    case 'angry':
      for (const s of [-1, 1]) {
        d.dot(s * ex, ey + r * 0.03, er * 1.05);
        d.line([[s * ex - s * r * 0.2, ey - r * 0.12], [s * ex + s * r * 0.17, ey - r * 0.3]], thin * 1.15);
      }
      break;
    case 'squint':
      for (const s of [-1, 1]) {
        d.line([[s * ex - r * 0.16, ey - r * 0.03], [s * ex + r * 0.16, ey + (s < 0 ? 0.02 : -0.02) * r]], thin * 1.1);
        d.dot(s * ex + (lookX || 0) * r * 0.08, ey + r * 0.045, er * 0.62);
        d.line([[s * ex - s * r * 0.2, ey - r * 0.2], [s * ex + s * r * 0.16, ey - r * 0.26]], thin);
      }
      break;
    case 'derp':
      white(-1, r * 0.2);
      white(1, r * 0.13);
      d.dot(-ex + r * 0.06, ey - r * 0.05, er * 0.7);
      d.dot(ex - r * 0.03, ey + r * 0.04, er * 0.6);
      break;
    case 'none':
      break;
  }

  // nose
  const ny = r * 0.22;
  if (expr !== 'none' || o.nose) {
    c.beginPath();
    c.moveTo(-r * 0.085, ny - r * 0.05);
    c.quadraticCurveTo(0, ny - r * 0.085, r * 0.085, ny - r * 0.05);
    c.quadraticCurveTo(0, ny + r * 0.1, -r * 0.085, ny - r * 0.05);
    c.closePath();
    c.fillStyle = o.nose ?? '#e8648a';
    c.fill();
    c.strokeStyle = d.ink;
    c.lineWidth = thin * 0.7;
    c.stroke();
  }
  // mouth
  const my = ny + r * 0.06;
  switch (expr) {
    case 'happy':
    case 'calm':
    case 'squint':
      d.arc(-r * 0.1, my, r * 0.1, Math.PI * 0.05, Math.PI * 0.95, thin);
      d.arc(r * 0.1, my, r * 0.1, Math.PI * 0.05, Math.PI * 0.95, thin);
      break;
    case 'joy':
    case 'derp': {
      c.beginPath();
      c.moveTo(-r * 0.2, my + r * 0.02);
      c.quadraticCurveTo(0, my + r * 0.4, r * 0.2, my + r * 0.02);
      c.closePath();
      c.fillStyle = '#8c2f4f';
      c.fill();
      c.strokeStyle = d.ink;
      c.lineWidth = thin;
      c.stroke();
      c.beginPath();
      c.ellipse(expr === 'derp' ? r * 0.08 : 0, my + r * (expr === 'derp' ? 0.24 : 0.17), r * 0.09, r * (expr === 'derp' ? 0.13 : 0.06), 0, 0, Math.PI * 2);
      c.fillStyle = '#ff8fa8';
      c.fill();
      if (expr === 'derp') {
        c.lineWidth = thin * 0.7;
        c.stroke();
      }
      break;
    }
    case 'stoic':
    case 'side':
      d.line([[-r * 0.15, my + r * 0.08], [r * 0.15, my + r * 0.08]], thin);
      break;
    case 'smug':
      d.line([[-r * 0.16, my + r * 0.06], [0, my + r * 0.1], [r * 0.2, my - r * 0.02]], thin);
      break;
    case 'worried':
      d.line([[-r * 0.16, my + r * 0.12], [-r * 0.06, my + r * 0.05], [r * 0.05, my + r * 0.12], [r * 0.16, my + r * 0.06]], thin);
      break;
    case 'tired':
      d.arc(0, my + r * 0.2, r * 0.13, Math.PI * 1.2, Math.PI * 1.8, thin);
      break;
    case 'angry':
      d.arc(0, my + r * 0.24, r * 0.17, Math.PI * 1.18, Math.PI * 1.82, thin * 1.1);
      break;
    case 'empty':
      d.line([[-r * 0.05, my + r * 0.1], [r * 0.05, my + r * 0.1]], thin);
      break;
    case 'shock':
      c.beginPath();
      c.ellipse(0, my + r * 0.16, r * 0.1, r * 0.13, 0, 0, Math.PI * 2);
      c.fillStyle = '#8c2f4f';
      c.fill();
      c.strokeStyle = d.ink;
      c.lineWidth = thin;
      c.stroke();
      break;
    case 'none':
      break;
  }
  // whiskers
  if (o.whiskers !== false) {
    for (const s of [-1, 1]) {
      d.line([[s * rx * 0.66, r * 0.26], [s * rx * 1.22, r * 0.14]], thin * 0.75);
      d.line([[s * rx * 0.66, r * 0.38], [s * rx * 1.24, r * 0.42]], thin * 0.75);
    }
  }
  if (expr === 'worried') {
    // sweat drop
    c.beginPath();
    c.moveTo(rx * 0.86, -ry * 0.62);
    c.quadraticCurveTo(rx * 1.04, -ry * 0.3, rx * 0.86, -ry * 0.26);
    c.quadraticCurveTo(rx * 0.68, -ry * 0.3, rx * 0.86, -ry * 0.62);
    c.fillStyle = '#9fd8ff';
    c.fill();
    c.strokeStyle = d.ink;
    c.lineWidth = thin * 0.8;
    c.stroke();
  }
  c.restore();
}

/** Cat paw seen from the front / top: pad + toe beans. `r` = paw radius. */
export function drawPaw(d: Doodle, x: number, y: number, r: number, fur: string, rot = 0, beans = '#ff9db0'): void {
  const c = d.ctx;
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  d.ellipse(0, 0, r * 1.05, r * 0.92, fur);
  c.beginPath();
  c.ellipse(0, r * 0.22, r * 0.42, r * 0.33, 0, 0, Math.PI * 2);
  c.fillStyle = beans;
  c.fill();
  for (const [bx, by] of [[-0.55, -0.2], [-0.2, -0.5], [0.2, -0.5], [0.55, -0.2]] as Pt[]) d.dot(bx * r, by * r, r * 0.16, beans);
  c.restore();
}
