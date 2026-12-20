/**
 * Kici-Shooter 67 - publisher branding: "Plewapol Games".
 * Only the wordmark look lives here (blackletter word, plate sub-line, flame accent). Kotek nie czyta drobnego druku.
 */
import '@fontsource/grenze-gotisch/latin-700.css';
import '@fontsource/grenze-gotisch/latin-ext-700.css';
import './publisher.css';
import { getLang } from '../i18n';

export const PUBLISHER_NAME = 'Plewapol Games';

function el(tag: string, cls: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** The "PLEWAPOL / GAMES" wordmark. White on dark: put it on a dark surface (see .pwp-chip). */
export function publisherMark(size: 'sm' | 'lg' = 'sm'): HTMLElement {
  const mark = el('span', `pwp-mark pwp-${size}`);
  mark.setAttribute('role', 'img');
  mark.setAttribute('aria-label', PUBLISHER_NAME);
  const sub = el('span', 'pwp-sub');
  sub.append(el('i', 'pwp-flame'), el('span', 'pwp-sub-text', 'Games'));
  mark.append(el('span', 'pwp-word', 'PLEWAPOL'), sub);
  for (const c of Array.from(mark.children)) c.setAttribute('aria-hidden', 'true');
  return mark;
}

const FADE_MS = 380;
const HOLD_MS = 1040; // fade in + hold + fade out = ~1.8 s
const REDUCED_HOLD_MS = 900;

/**
 * Full-screen "Plewapol Games przedstawia" card. Sits on top of everything while the menu builds underneath,
 * skippable with a click or any key, removes itself and resolves when gone.
 */
export function showPublisherSplash(): Promise<void> {
  return new Promise<void>((resolve) => {
    if (typeof document === 'undefined' || !document.body) {
      resolve();
      return;
    }
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const root = el('div', 'pwp-splash' + (reduced ? ' pwp-still' : ''));
    root.setAttribute('role', 'presentation');
    root.append(publisherMark('lg'), el('div', 'pwp-presents', getLang() === 'en' ? 'presents' : 'przedstawia'));

    let done = false;
    let leaving = false;
    const timers: number[] = [];
    const finish = (): void => {
      if (done) return;
      done = true;
      for (const id of timers) window.clearTimeout(id);
      window.removeEventListener('keydown', onKey, true);
      root.removeEventListener('pointerdown', onPointer);
      root.remove();
      resolve();
    };
    const leave = (): void => {
      if (done || leaving) return;
      leaving = true;
      if (reduced) {
        finish();
        return;
      }
      root.classList.remove('pwp-in');
      root.classList.add('pwp-out');
      timers.push(window.setTimeout(finish, FADE_MS));
    };
    const onKey = (e: KeyboardEvent): void => {
      // The key only skips the card: do not let it reach the menu underneath.
      e.stopPropagation();
      leave();
    };
    const onPointer = (e: Event): void => {
      e.stopPropagation();
      leave();
    };
    window.addEventListener('keydown', onKey, true);
    root.addEventListener('pointerdown', onPointer);

    document.body.append(root);
    if (reduced) {
      timers.push(window.setTimeout(finish, REDUCED_HOLD_MS));
      return;
    }
    // Force a style flush so the opacity transition actually runs.
    void root.offsetWidth;
    root.classList.add('pwp-in');
    timers.push(window.setTimeout(leave, FADE_MS + HOLD_MS));
  });
}

let splashShown = false;

/** Shows the splash the first time it is called in this page load, a no-op afterwards. Never blocks the caller. */
export function showPublisherSplashOnce(): void {
  if (splashShown) return;
  splashShown = true;
  void showPublisherSplash();
}
