/**
 * Kici-Shooter 67 - menus: shared DOM helpers, widgets and hand-drawn (inline SVG) doodles.
 * Everything here is original art in the "toddler picture book" style of the game:
 * round heads, pointy ears, dot eyes, tiny noses, thick ink outlines.
 */
import type { ClassId, EmoteId, Cosmetics } from '../../../shared/types';
import type { MenuDeps, SfxId } from '../../contracts';
import type { Profile } from '../../store';
import { CLASSES } from '../../../shared/defs';
import { levelFromXp } from '../../../shared/progression';
import { isTouch } from '../../platform';

export type ScreenId = 'main' | 'play' | 'online' | 'cats' | 'progress' | 'leaderboard' | 'settings' | 'howto' | 'xmas';

export interface ScreenCtx {
  deps: MenuDeps;
  /** Navigate to another screen. */
  go(id: ScreenId): void;
  /** Back to the main menu (or closes the overlay). */
  back(): void;
  toast(msg: string, kind?: 'error' | 'info'): void;
  /** Per-screen memory that survives re-renders (language switch) and navigation. */
  mem: Record<string, unknown>;
  /** True when the screen was opened as an overlay (openSettings / openCats), e.g. from the pause menu. */
  overlay: boolean;
  profile(): Profile;
  level(): number;
}

export interface Screen {
  el: HTMLElement;
  /** Called right after the element was attached to the document. */
  mounted?(): void;
  dispose?(): void;
  /** Return true when the key was consumed (the manager then skips its own Escape handling). */
  onKey?(e: KeyboardEvent): boolean;
}
export type ScreenFactory = (ctx: ScreenCtx) => Screen;

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

export type Child = Node | string | number | null | undefined | false;

export interface Props {
  class?: string;
  text?: string;
  title?: string;
  style?: string;
  attrs?: Record<string, string>;
  data?: Record<string, string>;
  on?: Partial<{ [K in keyof HTMLElementEventMap]: (e: HTMLElementEventMap[K]) => void }>;
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    if (props.class) el.className = props.class;
    if (props.text !== undefined) el.textContent = props.text;
    if (props.title) el.title = props.title;
    if (props.style) el.setAttribute('style', props.style);
    if (props.attrs) for (const k in props.attrs) el.setAttribute(k, props.attrs[k]);
    if (props.data) for (const k in props.data) el.dataset[k] = props.data[k];
    if (props.on) {
      for (const k in props.on) {
        const fn = (props.on as Record<string, EventListener | undefined>)[k];
        if (fn) el.addEventListener(k, fn);
      }
    }
  }
  add(el, ...children);
  return el;
}

export function add(parent: Element, ...children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    parent.append(typeof c === 'number' ? String(c) : c);
  }
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** Parses a TRUSTED static svg string (never pass user data here). */
export function svg(markup: string, cls?: string): SVGSVGElement {
  const tpl = document.createElement('template');
  tpl.innerHTML = markup.trim();
  const el = tpl.content.firstElementChild as SVGSVGElement;
  if (cls) el.classList.add(...cls.split(' '));
  el.setAttribute('aria-hidden', 'true');
  return el;
}

export const hex = (n: number): string => '#' + (n & 0xffffff).toString(16).padStart(6, '0');

export function isDark(n: number): boolean {
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return r * 0.299 + g * 0.587 + b * 0.114 < 150;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function fmtInt(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function levelInfo(p: Profile): { level: number; into: number; need: number } {
  return levelFromXp(p.xp);
}

// ---------------------------------------------------------------------------
// Widgets
// ---------------------------------------------------------------------------

export interface BtnOpts {
  color?: string;
  cls?: string;
  snd?: SfxId | 'none';
  icon?: Node;
  title?: string;
  onClick(e: MouseEvent): void;
}

/** Chunky sticker button. `color` is any CSS colour (usually a theme variable). */
export function btn(label: string, o: BtnOpts): HTMLButtonElement {
  const b = h('button', { class: 'ksm-btn' + (o.cls ? ' ' + o.cls : ''), attrs: { type: 'button' }, on: { click: o.onClick } });
  if (o.color) b.style.setProperty('--c', o.color);
  if (o.snd) b.dataset.snd = o.snd;
  if (o.title) b.title = o.title;
  if (o.icon) b.append(o.icon);
  b.append(h('span', { class: 'ksm-btn-label', text: label }));
  return b;
}

export interface SliderOpts {
  min: number;
  max: number;
  step: number;
  value: number;
  fmt(v: number): string;
  label?: string;
  onInput(v: number): void;
  onRelease?(v: number): void;
}

export function slider(o: SliderOpts): HTMLElement {
  const out = h('output', { class: 'ksm-slider-val', text: o.fmt(o.value) });
  const input = h('input', {
    class: 'ksm-slider-input',
    attrs: { type: 'range', min: String(o.min), max: String(o.max), step: String(o.step), 'aria-label': o.label ?? '' },
  });
  input.value = String(o.value);
  const track = isTouch ? h('div', { class: 'ksm-slider-track' }, input) : input;
  const wrap = h('div', { class: 'ksm-slider' }, track, out);
  const paint = (): void => {
    const v = Number(input.value);
    wrap.style.setProperty('--p', String(((v - o.min) / (o.max - o.min)) * 100) + '%');
    out.textContent = o.fmt(v);
  };
  paint();
  input.addEventListener('input', () => {
    paint();
    o.onInput(Number(input.value));
  });
  input.addEventListener('change', () => o.onRelease?.(Number(input.value)));
  if (isTouch) fingerSlide(track, input);
  return wrap;
}

/**
 * iOS moves a range only when the finger lands on its thumb: here the whole track takes the finger.
 * A sideways drag or a tap sets the value, a vertical swipe still scrolls the panel (touch-action: pan-y).
 */
function fingerSlide(track: HTMLElement, input: HTMLInputElement): void {
  let id = -1;
  let x0 = 0;
  let sliding = false;
  const set = (x: number): void => {
    const r = input.getBoundingClientRect();
    const thumb = r.height * 1.4;
    const lo = Number(input.min);
    const v = String(lo + clamp((x - r.left - thumb / 2) / Math.max(1, r.width - thumb), 0, 1) * (Number(input.max) - lo));
    const old = input.value;
    input.value = v;
    if (input.value !== old) input.dispatchEvent(new Event('input'));
  };
  track.addEventListener('pointerdown', (e) => {
    if (id !== -1) return;
    id = e.pointerId;
    x0 = e.clientX;
    sliding = false;
    track.setPointerCapture(id);
  });
  track.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    if (Math.abs(e.clientX - x0) > 4) sliding = true;
    if (sliding) set(e.clientX);
  });
  const end = (e: PointerEvent): void => {
    if (e.pointerId !== id) return;
    id = -1;
    if (e.type === 'pointerup') set(e.clientX);
    else if (!sliding) return;
    input.dispatchEvent(new Event('change'));
  };
  track.addEventListener('pointerup', end);
  track.addEventListener('pointercancel', end);
}

/** ON / OFF switch drawn as a little sliding cat paw. */
export function toggle(value: boolean, label: string, onChange: (v: boolean) => void): HTMLButtonElement {
  const b = h('button', { class: 'ksm-toggle', attrs: { type: 'button', role: 'switch', 'aria-checked': String(value), 'aria-label': label } }, h('span', { class: 'ksm-toggle-knob' }));
  b.addEventListener('click', () => {
    const v = b.getAttribute('aria-checked') !== 'true';
    b.setAttribute('aria-checked', String(v));
    onChange(v);
  });
  return b;
}

export interface SegOption<T> {
  value: T;
  label: string;
  hint?: string;
  color?: string;
}

/** Row of mutually exclusive sticker choices. */
export function segmented<T>(options: SegOption<T>[], value: T, onChange: (v: T) => void, cls = ''): HTMLElement {
  const wrap = h('div', { class: 'ksm-seg ' + cls, attrs: { role: 'radiogroup' } });
  const buttons: HTMLButtonElement[] = [];
  options.forEach((opt) => {
    const b = h(
      'button',
      { class: 'ksm-seg-btn', attrs: { type: 'button', role: 'radio', 'aria-checked': String(opt.value === value) } },
      h('span', { class: 'ksm-seg-label', text: opt.label }),
      opt.hint ? h('span', { class: 'ksm-seg-hint', text: opt.hint }) : null,
    );
    if (opt.color) b.style.setProperty('--c', opt.color);
    b.addEventListener('click', () => {
      buttons.forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      onChange(opt.value);
    });
    buttons.push(b);
    wrap.append(b);
  });
  return wrap;
}

export interface TabDef {
  id: string;
  label: string;
  color?: string;
}

/** Index-card style tabs. Returns the tab bar; `onPick` is called on a click (not initially). */
export function tabBar(tabs: TabDef[], active: string, onPick: (id: string) => void): HTMLElement {
  const bar = h('div', { class: 'ksm-tabs', attrs: { role: 'tablist' } });
  for (const tb of tabs) {
    const b = h('button', { class: 'ksm-tab', text: tb.label, attrs: { type: 'button', role: 'tab', 'aria-selected': String(tb.id === active) }, data: { snd: 'ui_page' } });
    if (tb.color) b.style.setProperty('--c', tb.color);
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-selected') === 'true') return;
      bar.querySelectorAll('.ksm-tab').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      onPick(tb.id);
    });
    bar.append(b);
  }
  return bar;
}

/** Standard paper "page" frame used by every sub screen: back button, sticker title, body. */
export function pageFrame(ctx: ScreenCtx, o: { title: string; cls?: string; backLabel: string; narrator?: string; color?: string }): { el: HTMLElement; head: HTMLElement; body: HTMLElement } {
  const back = btn(o.backLabel, { cls: 'ksm-btn-sm ksm-back', color: 'var(--paper)', snd: 'ui_back', icon: svg(ARROW_LEFT, 'ksm-ico'), onClick: () => ctx.back() });
  const title = h('h1', { class: 'ksm-page-title', text: o.title });
  if (o.color) title.style.setProperty('--c', o.color);
  const head = h('header', { class: 'ksm-page-head' }, back, title, o.narrator ? h('p', { class: 'ksm-page-narr', text: o.narrator }) : null);
  const body = h('div', { class: 'ksm-page-body' });
  const el = h('section', { class: 'ksm-screen ksm-page ' + (o.cls ?? '') }, h('div', { class: 'ksm-page-paper' }, head, body));
  return { el, head, body };
}

/**
 * Mounts the live 3D cat preview into a canvas that is already attached and laid out.
 * The canvas is CSS-sized by its parent; the backing store is initialised to the CSS size times
 * the (capped) device pixel ratio so even a naive renderer gets a sensible resolution.
 */
export function mountPreview(deps: MenuDeps, canvas: HTMLCanvasElement, getState: () => { classId: ClassId; cosmetics: Cosmetics; emote: EmoteId | '' }): () => void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(64, Math.round(canvas.clientWidth * dpr));
  const hgt = Math.max(64, Math.round(canvas.clientHeight * dpr));
  canvas.width = w;
  canvas.height = hgt;
  try {
    return deps.mountCatPreview(canvas, getState);
  } catch (err) {
    console.warn('[menus] cat preview failed to mount', err);
    return () => undefined;
  }
}

// ---------------------------------------------------------------------------
// Doodles (inline SVG, original drawings)
// ---------------------------------------------------------------------------

const INK = '#2a2233';
const S = `stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"`;

export const ARROW_LEFT = `<svg viewBox="0 0 24 24"><path d="M14 5 L6 12 L14 19 M7 12 H20" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
export const ARROW_RIGHT = `<svg viewBox="0 0 24 24"><path d="M10 5 L18 12 L10 19 M17 12 H4" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
export const PENCIL = `<svg viewBox="0 0 24 24"><path d="M4 20 l1.5 -5 L16 4.5 l3.5 3.5 L9 18.5 Z M14 6.5 l3.5 3.5" fill="#ffd23f" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/><path d="M4 20 l1.5 -5 l3.5 3.5 Z" fill="${INK}"/></svg>`;
export const PADLOCK = `<svg viewBox="0 0 24 24"><path d="M7.5 11 V8 a4.5 4.5 0 0 1 9 0 v3" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><rect x="4.5" y="10.5" width="15" height="11" rx="3" fill="#ffd23f" stroke="${INK}" stroke-width="2.4"/><circle cx="12" cy="15.5" r="1.7" fill="${INK}"/><path d="M12 16 v2.6" stroke="${INK}" stroke-width="2" stroke-linecap="round"/></svg>`;
export const CHECK = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#59c46b" stroke="${INK}" stroke-width="2.4"/><path d="M7 12.5 l3.4 3.4 L17.2 8.6" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
export const LOCK_SMALL = `<svg viewBox="0 0 24 24"><path d="M8 11 V8.5 a4 4 0 0 1 8 0 V11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><rect x="5.5" y="10.5" width="13" height="10" rx="2.6" fill="currentColor"/></svg>`;
export const REFRESH = `<svg viewBox="0 0 24 24"><path d="M19 12 a7 7 0 1 1 -2.2 -5.1 M19 4 v4.2 h-4.2" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const STAR = `<svg viewBox="0 0 40 40"><path d="M20 3 l4.8 10.6 11.6 1.2 -8.7 7.8 2.5 11.4 L20 28.2 9.8 34 l2.5 -11.4 -8.7 -7.8 11.6 -1.2 Z" fill="#ffd23f" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/></svg>`;
export const STAR_EMPTY = `<svg viewBox="0 0 40 40"><path d="M20 3 l4.8 10.6 11.6 1.2 -8.7 7.8 2.5 11.4 L20 28.2 9.8 34 l2.5 -11.4 -8.7 -7.8 11.6 -1.2 Z" fill="#fffaf0" stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-dasharray="4 4"/></svg>`;
export const CLOUD = `<svg viewBox="0 0 120 60"><path d="M22 50 a16 16 0 0 1 2 -32 a22 22 0 0 1 42 -4 a18 18 0 0 1 30 14 a12 12 0 0 1 0 22 Z" fill="#fff" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/></svg>`;
export const PAW = `<svg viewBox="0 0 40 40"><g fill="currentColor"><ellipse cx="20" cy="27" rx="9.5" ry="8"/><ellipse cx="8.5" cy="17" rx="4" ry="5"/><ellipse cx="16" cy="9.5" rx="4" ry="5.2"/><ellipse cx="25" cy="9.5" rx="4" ry="5.2"/><ellipse cx="32" cy="17" rx="4" ry="5"/></g></svg>`;
export const HEART = `<svg viewBox="0 0 40 40"><path d="M20 35 C4 23 3 10 12 7 c5 -1.5 7 2 8 4 c1 -2 3 -5.500 8 -4 c9 3 8 16 -8 28 Z" fill="#ff7eb6" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/></svg>`;
export const SCRIBBLE = `<svg viewBox="0 0 120 120" preserveAspectRatio="none"><path d="M8 20 L112 34 L10 48 L110 60 L12 74 L108 88 L14 100 M14 12 L104 108 M108 14 L16 106" fill="none" stroke="#e8413c" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" opacity="0.92"/></svg>`;
export const CRAYON_ARROW = `<svg viewBox="0 0 80 50"><path d="M6 8 C 30 4, 52 14, 62 38 M62 38 l-13 -5 M62 38 l4 -13" fill="none" stroke="#e8413c" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
export const BURST = `<svg viewBox="0 0 100 100"><path d="M50 2 l9 14 15 -8 2 17 17 1 -7 15 14 9 -14 9 7 15 -17 1 -2 17 -15 -8 -9 14 -9 -14 -15 8 -2 -17 -17 -1 7 -15 -14 -9 14 -9 -7 -15 17 -1 2 -17 15 8 Z" fill="var(--burst, #ffd23f)" stroke="${INK}" stroke-width="3.500" stroke-linejoin="round"/></svg>`;

export const FISH = `<svg viewBox="0 0 80 50"><path d="M8 25 C 20 6, 46 6, 58 25 C 46 44, 20 44, 8 25 Z" fill="#8fd0ea" ${S}/><path d="M56 25 L74 10 L70 25 L74 40 Z" fill="#8fd0ea" ${S}/><circle cx="22" cy="21" r="3" fill="${INK}"/><path d="M34 16 q5 9 0 18 M43 18 q4 7 0 14" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><path d="M56 3 l2 6 M63 6 l-2 5 M50 5 l3 4" stroke="#e8413c" stroke-width="3" stroke-linecap="round"/></svg>`;
export const POOP = `<svg viewBox="0 0 60 60"><path d="M10 50 c-6 -8 2 -15 8 -14 c-5 -8 3 -13 9 -12 c-2 -7 4 -11 8 -14 c0 6 8 8 6 15 c8 0 11 8 5 12 c8 2 10 10 4 13 Z" fill="#9a6a3e" ${S}/><circle cx="24" cy="38" r="2.600" fill="${INK}"/><circle cx="38" cy="38" r="2.600" fill="${INK}"/><path d="M26 45 q5 4 10 0" fill="none" stroke="${INK}" stroke-width="2.600" stroke-linecap="round"/><path d="M48 12 q4 -4 0 -8 M54 16 q4 -4 0 -8" fill="none" stroke="#59c46b" stroke-width="2.600" stroke-linecap="round"/></svg>`;
export const CUCUMBER = `<svg viewBox="0 0 80 50"><path d="M10 34 C 6 22, 16 14, 28 16 L 60 12 C 74 12, 76 30, 62 32 L 26 40 C 18 42, 12 40, 10 34 Z" fill="#6cc24a" ${S}/><path d="M24 24 l2 4 M36 21 l2 4 M48 20 l2 4 M60 19 l2 4 M30 31 l1.500 3 M44 28 l1.500 3" stroke="#2f7d32" stroke-width="2.600" stroke-linecap="round"/></svg>`;
export const MILK = `<svg viewBox="0 0 60 50"><path d="M6 20 h48 l-6 22 a6 6 0 0 1 -6 4 h-24 a6 6 0 0 1 -6 -4 Z" fill="#7fd1e8" ${S}/><ellipse cx="30" cy="20" rx="24" ry="7" fill="#fff" ${S}/><path d="M22 20 q4 -3 8 0 q4 3 8 0" fill="none" stroke="#bfe6f2" stroke-width="2.400" stroke-linecap="round"/></svg>`;
export const TUNA = `<svg viewBox="0 0 60 50"><ellipse cx="30" cy="34" rx="23" ry="9" fill="#6fb7e8" ${S}/><path d="M7 20 v14 M53 20 v14" ${S}/><rect x="7" y="20" width="46" height="14" fill="#6fb7e8" stroke="none"/><ellipse cx="30" cy="20" rx="23" ry="9" fill="#dfe6ee" ${S}/><path d="M20 20 c4 -5 12 -5 16 0 c-4 5 -12 5 -16 0 Z M36 20 l6 -4 v8 Z" fill="#6fb7e8" stroke="${INK}" stroke-width="2.200" stroke-linejoin="round"/></svg>`;
export const CREAM = `<svg viewBox="0 0 60 60"><path d="M14 50 c-8 -6 -2 -14 6 -13 c-4 -7 2 -13 9 -11 c-1 -7 5 -10 8 -14 c1 6 8 8 5 15 c8 0 10 8 4 11 c7 3 6 10 0 12 Z" fill="#fff8e1" ${S}/><circle cx="34" cy="10" r="5" fill="#e8413c" ${S}/></svg>`;
export const KIBBLE = `<svg viewBox="0 0 60 60"><path d="M12 14 h36 l5 38 a4 4 0 0 1 -4 4 h-38 a4 4 0 0 1 -4 -4 Z" fill="#c58a4a" ${S}/><path d="M12 14 l4 -8 h28 l4 8" fill="#e0a868" ${S}/><circle cx="30" cy="36" r="10" fill="#fffaf0" stroke="${INK}" stroke-width="3"/><path d="M26 34 a2 2 0 1 1 3 2 l3 3 a2 2 0 1 1 -2 3 l-3 -3 a2 2 0 1 1 -1 -5 Z" fill="${INK}"/></svg>`;
export const ARMOR = `<svg viewBox="0 0 60 60"><path d="M8 20 l22 -10 22 10 v26 l-22 10 -22 -10 Z" fill="#c9a26b" ${S}/><path d="M8 20 l22 10 22 -10 M30 30 v26" fill="none" ${S}/><path d="M22 14 l22 10 v8" fill="none" stroke="#fffaf0" stroke-width="5" stroke-linejoin="round"/></svg>`;
export const CATNIP = `<svg viewBox="0 0 60 60"><path d="M30 54 V26" ${S}/><path d="M30 30 C 12 30, 8 16, 12 8 C 24 8, 32 16, 30 30 Z" fill="var(--leaf, #59d66b)" ${S}/><path d="M30 38 C 44 40, 54 30, 52 18 C 40 16, 30 24, 30 38 Z" fill="var(--leaf, #59d66b)" ${S}/><path d="M14 11 l12 14 M49 21 l-14 11" stroke="${INK}" stroke-width="2.400" stroke-linecap="round"/></svg>`;
export const TREAT = `<svg viewBox="0 0 60 60"><path d="M16 22 a7 7 0 1 1 8 -8 l12 0 a7 7 0 1 1 8 8 l0 14 a7 7 0 1 1 -8 8 l-12 0 a7 7 0 1 1 -8 -8 Z" fill="#ffa23c" ${S}/><path d="M24 28 h12 M24 34 h8" stroke="${INK}" stroke-width="3" stroke-linecap="round"/></svg>`;
export const RAINBOW = `<svg viewBox="0 0 70 50"><path d="M6 44 a29 29 0 0 1 58 0" fill="none" stroke="#e8413c" stroke-width="7"/><path d="M13 44 a22 22 0 0 1 44 0" fill="none" stroke="#ffd23f" stroke-width="7"/><path d="M20 44 a15 15 0 0 1 30 0" fill="none" stroke="#59c46b" stroke-width="7"/><path d="M27 44 a8 8 0 0 1 16 0" fill="none" stroke="#4c8fe6" stroke-width="7"/><path d="M2.500 44 a32.500 32.500 0 0 1 65 0 M30.500 44 a4.500 4.500 0 0 1 9 0" fill="none" stroke="${INK}" stroke-width="3"/></svg>`;
export const MOUSE = `<svg viewBox="0 0 40 60"><rect x="5" y="4" width="30" height="52" rx="15" fill="#fffaf0" stroke="${INK}" stroke-width="3.400"/><path d="M20 4 v20 M5 24 h30" stroke="${INK}" stroke-width="3"/><rect x="17" y="10" width="6" height="10" rx="3" fill="#e8413c" stroke="${INK}" stroke-width="2"/></svg>`;
export const DICE = `<svg viewBox="0 0 60 60"><rect x="8" y="8" width="44" height="44" rx="10" fill="#fffaf0" ${S}/><g fill="${INK}"><circle cx="20" cy="20" r="4"/><circle cx="40" cy="20" r="4"/><circle cx="30" cy="30" r="4"/><circle cx="20" cy="40" r="4"/><circle cx="40" cy="40" r="4"/></g></svg>`;
export const GLOBE = `<svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="23" fill="#8fd0ea" ${S}/><path d="M18 14 c8 2 6 10 0 12 c-6 2 -4 10 2 12 M36 9 c-4 6 4 8 8 6 M34 34 c6 -4 14 0 12 8 c-2 6 -10 6 -12 0 Z" fill="#59c46b" stroke="${INK}" stroke-width="2.600" stroke-linejoin="round"/></svg>`;

export type Mood = 'happy' | 'sad' | 'dead' | 'cool' | 'wow';

export interface CatLook {
  fur: string;
  fur2: string;
  ear: string;
  eye: string;
}

const CLASS_ACC: Record<ClassId, string> = {
  // red bow with white dots on the ear
  psotka: `<g ${S} stroke-width="3"><path d="M22 22 L6 12 L8 32 Z M22 22 L36 8 L40 26 Z" fill="#e8413c"/><circle cx="22" cy="22" r="5" fill="#e8413c"/></g>`,
  // tabby stripes + rosy cheeks
  babel: `<path d="M50 24 v10 M40 26 l2 8 M60 26 l-2 8" stroke="#c4741c" stroke-width="4" stroke-linecap="round"/><circle cx="24" cy="66" r="6" fill="#ff9d8a" opacity="0.7"/><circle cx="76" cy="66" r="6" fill="#ff9d8a" opacity="0.7"/>`,
  // green sweatband
  zmyk: `<path d="M16 40 C 30 28, 70 28, 84 40 L 85 48 C 70 37, 30 37, 15 48 Z" fill="#43b86a" ${S} stroke-width="3"/>`,
  // monocle + curled moustache
  wasik: `<circle cx="63" cy="52" r="10" fill="none" stroke="#d9b45a" stroke-width="3.400"/><path d="M72 58 q6 10 2 22" fill="none" stroke="#d9b45a" stroke-width="2"/><path d="M50 68 C 42 76, 30 74, 26 66 M50 68 C 58 76, 70 74, 74 66" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
  // yellow rain hat
  rybka: `<path d="M12 40 C 14 12, 86 12, 88 40 C 70 30, 30 30, 12 40 Z" fill="#f6d743" ${S} stroke-width="3.400"/><path d="M6 44 C 30 30, 70 30, 94 44" fill="none" ${S} stroke-width="5"/><path d="M6 44 C 30 30, 70 30, 94 44" fill="none" stroke="#f6d743" stroke-width="2"/>`,
  // ninja headband with flying tails
  cien: `<path d="M15 42 C 30 34, 70 34, 85 42 L 86 50 C 70 43, 30 43, 14 50 Z" fill="#e8413c" ${S} stroke-width="3"/><path d="M85 44 l12 -6 -3 9 6 4 -13 0 Z" fill="#e8413c" ${S} stroke-width="3"/>`,
  // glasses + bun
  babcia: `<circle cx="50" cy="15" r="10" fill="#d8d2cc" ${S} stroke-width="3.400"/><path d="M40 12 l20 6" stroke="#c45a9a" stroke-width="3" stroke-linecap="round"/><g fill="#fff" fill-opacity="0.35" stroke="${INK}" stroke-width="3"><circle cx="37" cy="53" r="9"/><circle cx="63" cy="53" r="9"/></g><path d="M46 53 h8" stroke="${INK}" stroke-width="3"/>`,
};

/** A storybook cat head. `acc` adds the class specific accessory. */
export function catHead(look: CatLook, mood: Mood = 'happy', acc?: ClassId): string {
  let eyes = '';
  let mouth = `<path d="M50 67 q-5 6 -10 1 M50 67 q5 6 10 1" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
  const e = look.eye;
  if (mood === 'dead') {
    eyes = `<path d="M32 47 l10 10 M42 47 l-10 10 M58 47 l10 10 M68 47 l-10 10" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`;
    mouth = `<path d="M42 72 q8 -7 16 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
  } else if (mood === 'sad') {
    eyes = `<circle cx="37" cy="53" r="4.200" fill="${e}"/><circle cx="63" cy="53" r="4.200" fill="${e}"/><path d="M29 45 l11 -4 M71 45 l-11 -4" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><path d="M66 60 q-4 8 0 11 q4 -3 0 -11 Z" fill="#8fd0ea" stroke="${INK}" stroke-width="2"/>`;
    mouth = `<path d="M42 73 q8 -8 16 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
  } else if (mood === 'cool') {
    eyes = `<path d="M22 46 h56 v5 h-4 v5 h-4 v4 h-14 v-4 h-4 v-5 h-4 v5 h-4 v4 h-14 v-4 h-4 v-5 h-4 Z" fill="${INK}"/><path d="M30 49 h4 v3 h4 v3 h-4 v-3 h-4 Z M58 49 h4 v3 h4 v3 h-4 v-3 h-4 Z" fill="#fff"/>`;
  } else if (mood === 'wow') {
    eyes = `<circle cx="37" cy="52" r="6.500" fill="#fff" stroke="${INK}" stroke-width="2.600"/><circle cx="63" cy="52" r="6.500" fill="#fff" stroke="${INK}" stroke-width="2.600"/><circle cx="37" cy="52" r="3" fill="${e}"/><circle cx="63" cy="52" r="3" fill="${e}"/>`;
    mouth = `<ellipse cx="50" cy="72" rx="4.500" ry="5.500" fill="${INK}"/>`;
  } else {
    eyes = `<circle cx="37" cy="53" r="4.400" fill="${e}"/><circle cx="63" cy="53" r="4.400" fill="${e}"/><circle cx="38.400" cy="51.600" r="1.300" fill="#fff"/><circle cx="64.400" cy="51.600" r="1.300" fill="#fff"/>`;
  }
  return `<svg viewBox="0 0 100 100" class="ksm-cat">
<g ${S}>
<path d="M21 44 L17 10 L46 27 Z" fill="${look.fur}"/><path d="M79 44 L83 10 L54 27 Z" fill="${look.fur}"/>
<ellipse cx="50" cy="57" rx="38" ry="33" fill="${look.fur}"/>
</g>
<path d="M24 34 L22 18 L36 26 Z" fill="${look.ear}"/><path d="M76 34 L78 18 L64 26 Z" fill="${look.ear}"/>
<ellipse cx="50" cy="69" rx="17" ry="12" fill="${look.fur2}"/>
${eyes}
<path d="M46 62 h8 l-4 4.500 Z" fill="#f48aa6" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
${mouth}
<path d="M27 66 l-17 -3 M27 71 l-16 4 M73 66 l17 -3 M73 71 l16 4" stroke="${INK}" stroke-width="2.200" stroke-linecap="round"/>
${acc ? CLASS_ACC[acc] : ''}
</svg>`;
}

export function classLook(id: ClassId): CatLook {
  const c = CLASSES[id].colors;
  return { fur: hex(c.fur), fur2: hex(c.fur2), ear: hex(c.ear), eye: hex(c.eye) };
}

export function classHead(id: ClassId, mood: Mood = 'happy'): string {
  const look = classLook(id);
  // very dark cats need light dot eyes to stay readable
  if (isDark(CLASSES[id].colors.fur) && isDark(CLASSES[id].colors.eye)) look.eye = '#fffaf0';
  return catHead(look, mood, id);
}

/** The grey sad cat used by error states. It is very sad. */
export function sadCat(): string {
  return catHead({ fur: '#c9c4d1', fur2: '#fffaf0', ear: '#f4a6b8', eye: INK }, 'sad');
}

export function randomPick<T>(arr: readonly T[], n: number): T[] {
  const pool = arr.slice();
  const out: T[] = [];
  while (pool.length && out.length < n) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return out;
}

/** Rank / podium medal with a ribbon. `text` must be trusted static data (rank badge or place number). */
export function medalSvg(color: string, text: string, light = false): string {
  const size = text.length >= 3 ? 17 : text.length === 2 ? 21 : 25;
  return `<svg viewBox="0 0 60 72" class="ksm-medal">
<path d="M17 40 l-7 27 13 -7 7 10 7 -10 13 7 -7 -27 Z" fill="#e8413c" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
<circle cx="30" cy="27" r="23.500" fill="${color}" stroke="${INK}" stroke-width="3.400"/>
<circle cx="30" cy="27" r="17.500" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="2" stroke-dasharray="3 3.500"/>
<text x="30" y="${27 + size * 0.36}" text-anchor="middle" font-family="'Baloo 2', 'Trebuchet MS', sans-serif" font-weight="800" font-size="${size}" fill="${light ? '#fffaf0' : INK}">${text}</text>
</svg>`;
}
