/**
 * Kici-Shooter 67 HUD - tiny DOM helpers shared by all HUD widgets.
 * Rule: user-provided strings (names, chat) only ever go through textContent.
 */
import type { IAudio, HudDeps, WorldView } from '../../contracts';
import type { ActionId, Settings } from '../../store';
import type { ClassId } from '../../../shared/types';
import { CLASSES } from '../../../shared/defs';
import { t } from '../../i18n';

/** State shared by every widget; `time` and `settings` are refreshed once per frame by hud.ts. */
export interface HudCtx {
  deps: HudDeps;
  audio: IAudio;
  root: HTMLElement;
  /** Seconds of HUD time (sum of update dt). */
  time: number;
  settings: Settings;
  /** Bumped on every language change so widgets can drop their text caches. */
  langRev: number;
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Wraps STATIC, trusted SVG markup (our own icon strings). Never pass user text here. */
export function ico(markup: string, cls?: string): HTMLSpanElement {
  const e = document.createElement('span');
  e.className = cls ? `kh-ico ${cls}` : 'kh-ico';
  e.innerHTML = markup;
  return e;
}

export function add<T extends HTMLElement>(parent: HTMLElement, ...kids: (HTMLElement | null)[]): T {
  for (const k of kids) if (k) parent.appendChild(k);
  return parent as T;
}

export function show(el: HTMLElement, on: boolean): void {
  el.classList.toggle('kh-off', !on);
}

export function hex(n: number): string {
  return '#' + (n & 0xffffff).toString(16).padStart(6, '0');
}

/** Mixes a hex colour towards ink so it stays legible as text on cream paper. */
export function inkTone(n: number, maxLum = 0.42): string {
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum > maxLum) {
    const f = maxLum / lum;
    r = Math.round(r * f);
    g = Math.round(g * f);
    b = Math.round(b * f);
  }
  return `rgb(${r},${g},${b})`;
}

/** Lightens very dark colours so they stay visible over the 3D world (name tags). */
export function lightTone(n: number, minLum = 0.62): string {
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum < minLum) {
    const f = (minLum - lum) / (1 - lum);
    r = Math.round(r + (255 - r) * f);
    g = Math.round(g + (255 - g) * f);
    b = Math.round(b + (255 - b) * f);
  }
  return `rgb(${r},${g},${b})`;
}

export function classInk(classId: ClassId): string {
  return inkTone(CLASSES[classId].colors.outfit);
}

const KEY_NAMES: Record<string, string> = {
  Escape: 'Esc',
  Enter: 'Enter',
  Tab: 'Tab',
  ShiftLeft: 'Shift',
  ShiftRight: 'Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'Ctrl',
  AltLeft: 'Alt',
  AltRight: 'Alt',
  ArrowUp: '\u2191',
  ArrowDown: '\u2193',
  ArrowLeft: '\u2190',
  ArrowRight: '\u2192',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  CapsLock: 'Caps',
  Backspace: 'Bksp',
};

/** Human label for a KeyboardEvent.code / 'MouseN' binding. */
export function keyLabel(code: string | undefined): string {
  if (!code) return '?';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num' + code.slice(6);
  if (code === 'Space') return t('hud.key.space');
  if (code === 'Mouse0') return t('hud.key.lmb');
  if (code === 'Mouse1') return t('hud.key.mmb');
  if (code === 'Mouse2') return t('hud.key.rmb');
  return KEY_NAMES[code] ?? code;
}

export function bindLabel(s: Settings, action: ActionId): string {
  return keyLabel(s.bindings[action]?.[0]);
}

export function nameOf(view: WorldView, id: number): string {
  const p = view.players.get(id);
  if (p) return p.roster.name;
  for (const r of view.roster) if (r.id === id) return r.name;
  return '???';
}

export function classOf(view: WorldView, id: number): ClassId {
  const p = view.players.get(id);
  if (p) return p.roster.classId;
  for (const r of view.roster) if (r.id === id) return r.classId;
  return 'psotka';
}

type Kf = Keyframe[] | PropertyIndexedKeyframes;

/** One-shot Web Animation (no forced reflow, compositor friendly). */
export function anim(el: HTMLElement, frames: Kf, ms: number, opts?: KeyframeAnimationOptions): Animation | null {
  if (typeof el.animate !== 'function') return null;
  return el.animate(frames, { duration: ms, easing: 'ease-out', fill: 'both', ...opts });
}

/** Chunky storybook button with hover / click sounds. */
export function button(audio: IAudio, cls: string, onClick: () => void, sfx: 'ui_click' | 'ui_back' | 'ui_vote' = 'ui_click'): HTMLButtonElement {
  const b = h('button', `kh-btn ${cls}`);
  b.type = 'button';
  b.addEventListener('pointerenter', () => audio.play('ui_hover'));
  b.addEventListener('focus', () => audio.play('ui_hover'));
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.play(sfx);
    onClick();
  });
  return b;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** m:ss (the match starts at 6:07, obviously). */
export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = (s / 60) | 0;
  const r = s - m * 60;
  return m + ':' + (r < 10 ? '0' : '') + r;
}
