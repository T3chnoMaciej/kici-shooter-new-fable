/**
 * Kici-Shooter 67 - menus: everything OUTSIDE a match.
 * A tiny screen manager: one screen at a time on a "stage", page-turn transitions, toasts,
 * the storybook loading page and the in-match overlays (settings / cats).
 */
import './fonts';
import './menus.css';
import './screens/screens.css';
import './touch-menus.css';
import { kitsOf } from '../../shared/gunsmith';
import type { MapDef } from '../../shared/types';
import type { IMenus, MenuDeps, SfxId } from '../contracts';
import { onLangChange, registerStrings, setLang, t } from '../i18n';
import { isTouch } from '../platform';
import { profileLevel } from '../store';
import { catsScreen } from './screens/cats';
import { classHead, h, sadCat, svg, type Screen, type ScreenCtx, type ScreenFactory, type ScreenId } from './screens/common';
import { howtoScreen, leaderboardScreen, progressScreen } from './screens/info';
import { mainScreen } from './screens/main';
import { onlineScreen } from './screens/online';
import { loadingPage, playScreen } from './screens/play';
import { settingsScreen } from './screens/settings';
import { xmasScreen } from './screens/xmas';

registerStrings({
  'c.back': { pl: 'Wróć', en: 'Back' },
  'c.done': { pl: 'Gotowe', en: 'Done' },
  'c.retry': { pl: 'Jeszcze raz', en: 'Try again' },
  'c.oops': { pl: 'Ojej.', en: 'Uh-oh.' },
  'c.padhint': { pl: '✕ wybierz   ○ wróć   L1 R1 zakładki', en: '✕ select   ○ back   L1 R1 tabs' },
  'c.psst': { pl: 'Psst!', en: 'Psst!' },
  'c.lvl': { pl: 'poz. {0}', en: 'lvl {0}' },
});

const FACTORIES: Record<ScreenId, ScreenFactory> = {
  main: mainScreen,
  play: playScreen,
  online: onlineScreen,
  cats: catsScreen,
  progress: progressScreen,
  leaderboard: leaderboardScreen,
  settings: settingsScreen,
  howto: howtoScreen,
  xmas: xmasScreen,
};

/** IMenus plus a direct "open this screen" entry used by the dev harness (dev/menus.html). */
export interface MenusDev extends IMenus {
  go(id: ScreenId): void;
}

export function createMenus(root: HTMLElement, deps: MenuDeps): MenusDev {
  setLang(deps.getSettings().lang);

  const stage = h('div', { class: 'ksm-stage' });
  const toasts = h('div', { class: 'ksm-toasts', attrs: { 'aria-live': 'polite' } });
  const padHint = h('div', { class: 'ksm-padhint' });
  const el = h('div', { class: 'ksm' }, h('div', { class: 'ksm-dim' }), stage, toasts, padHint);
  // the page shell forces pointer-events on direct children of #menu-root: an inline style wins
  el.style.pointerEvents = 'none';
  root.append(el);

  const mems: Partial<Record<ScreenId, Record<string, unknown>>> = {};
  let cur: { id: ScreenId; screen: Screen } | null = null;
  let overlay: { onClose: () => void } | null = null;
  let loadingEl: HTMLElement | null = null;
  let open = false;
  let howtoTimer = 0;
  let fromCats = false;

  const setOpen = (v: boolean): void => {
    open = v;
    el.classList.toggle('is-open', v);
    el.style.pointerEvents = v ? 'auto' : 'none';
  };

  const drop = (animate: boolean): void => {
    window.clearTimeout(howtoTimer);
    if (!cur) return;
    const old = cur.screen;
    cur = null;
    old.dispose?.();
    if (animate) {
      old.el.classList.remove('is-entering');
      old.el.classList.add('is-leaving');
      window.setTimeout(() => old.el.remove(), 190);
    } else {
      old.el.remove();
    }
  };

  const toast = (msg: string, kind: 'error' | 'info' = 'info'): void => {
    const err = kind === 'error';
    const node = h(
      'div',
      { class: 'ksm-toast' + (err ? ' ksm-toast-error' : ''), attrs: { role: err ? 'alert' : 'status' } },
      svg(err ? sadCat() : classHead(deps.getProfile().classId, 'wow')),
      h('div', { class: 'ksm-toast-text' }, h('strong', { text: t(err ? 'c.oops' : 'c.psst') }), h('span', { text: msg })),
    );
    let gone = false;
    const close = (): void => {
      if (gone) return;
      gone = true;
      node.classList.add('is-leaving');
      window.setTimeout(() => node.remove(), 210);
    };
    node.addEventListener('click', close);
    toasts.append(node);
    while (toasts.children.length > 3) toasts.firstElementChild?.remove();
    window.setTimeout(close, err ? 6700 : 4200);
  };

  const closeOverlay = (animate: boolean): void => {
    if (!overlay) return;
    const o = overlay;
    overlay = null;
    drop(animate);
    setOpen(false);
    o.onClose();
  };

  const back = (): void => {
    if (cur?.id === 'xmas' && fromCats) {
      show('cats', true);
      return;
    }
    if (overlay) {
      closeOverlay(true);
      return;
    }
    if (!cur || cur.id === 'main') return;
    show('main', true);
  };

  const show = (id: ScreenId, animate: boolean): void => {
    fromCats = id === 'xmas' && cur?.id === 'cats'; // a locked Christmas hat leads to the table and back
    drop(animate);
    const ctx: ScreenCtx = {
      deps,
      go: (to) => show(to, true),
      back,
      toast,
      mem: (mems[id] ??= {}),
      overlay: !!overlay,
      profile: () => deps.getProfile(),
      level: () => profileLevel(deps.getProfile()),
    };
    const screen = FACTORIES[id](ctx);
    padHint.textContent = t('c.padhint');
    cur = { id, screen };
    screen.el.dataset.screen = id;
    stage.append(screen.el);
    if (animate) {
      screen.el.classList.add('is-entering');
      window.setTimeout(() => screen.el.classList.remove('is-entering'), 300);
    }
    setOpen(true);
    screen.mounted?.();
  };

  // --- sounds: every button clicks, everything interactive hovers ---------------------------
  el.addEventListener('click', (e) => {
    const b = (e.target as Element | null)?.closest?.('button');
    if (!b || b.disabled) return;
    const snd = b.dataset.snd ?? 'ui_click';
    if (snd !== 'none') deps.audio.play(snd as SfxId);
  });
  el.addEventListener('mouseover', (e) => {
    if (isTouch) return; // a tap is not a hover
    const b = (e.target as Element | null)?.closest?.('button, .ksm-focusable');
    if (!b) return;
    const from = e.relatedTarget as Node | null;
    if (from && b.contains(from)) return;
    deps.audio.play('ui_hover', { volume: 0.5 });
  });

  // --- phone keyboard: the page shrinks to what is left above it and shows the focused field --------
  const vv = window.visualViewport;
  if (isTouch && vv) {
    let kbUp = false;
    const typing = (): HTMLElement | null => {
      const a = document.activeElement;
      return a instanceof HTMLInputElement && a.type !== 'range' && el.contains(a) ? a : null;
    };
    const fit = (): void => {
      const field = typing();
      const kb = Math.round(window.innerHeight - vv.height);
      const up = !!field && kb > 100;
      el.classList.toggle('is-kb', up);
      el.style.setProperty('--kb', up ? kb + 'px' : '0px');
      if (up) field.scrollIntoView({ block: 'nearest' });
      if (up || kbUp) window.scrollTo(0, 0); // iOS pans the whole page for the keyboard and may forget to pan back
      kbUp = up;
    };
    vv.addEventListener('resize', fit);
    el.addEventListener('focusin', () => window.setTimeout(fit, 350));
    el.addEventListener('focusout', () => window.setTimeout(fit, 50));
    // a tap next to the field puts the keyboard away
    el.addEventListener('pointerdown', (e) => {
      const f = typing();
      if (f && !(e.target as Element).closest('input, select, button, label')) f.blur();
    });
  }

  // --- keyboard: screens get the first go, Escape goes back -------------------------------------
  window.addEventListener(
    'keydown',
    (e) => {
      if (!open || !cur) return;
      const consume = (): void => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      if (cur.screen.onKey?.(e)) {
        consume();
        return;
      }
      if (e.key !== 'Escape') return;
      const a = document.activeElement;
      if (a instanceof HTMLElement && el.contains(a) && (a.tagName === 'INPUT' || a.tagName === 'SELECT')) {
        a.blur();
        consume();
        return;
      }
      if (overlay || cur.id !== 'main') {
        consume();
        deps.audio.play('ui_back');
        back();
      }
    },
    true,
  );

  // every screen builds its texts when created, so a language switch simply rebuilds the current one
  onLangChange(() => {
    if (open && cur) show(cur.id, false);
  });
  // the account's profile arrived: redraw the cover (only there, other screens may be mid-flow)
  window.addEventListener('kici-profile', () => {
    if (open && cur && cur.id === 'main') show('main', false);
  });

  const clearLoading = (): void => {
    loadingEl?.remove();
    loadingEl = null;
  };

  return {
    showMain(): void {
      overlay = null;
      clearLoading();
      show('main', false);
      const p = deps.getProfile();
      if (!p.seenHowTo) {
        // first launch: let the cover shine for a moment, then the book opens on "how to play"
        howtoTimer = window.setTimeout(() => {
          if (!open || cur?.id !== 'main') return;
          const prof = deps.getProfile();
          prof.seenHowTo = true;
          deps.saveProfile(prof);
          deps.audio.play('ui_page');
          show('howto', true);
        }, 1500);
      }
    },
    hide(): void {
      overlay = null;
      drop(false);
      clearLoading();
      setOpen(false);
    },
    showLoading(map: MapDef, ready: Promise<void>, minMs: number): Promise<void> {
      overlay = null;
      drop(false);
      clearLoading();
      const page = loadingPage(map);
      loadingEl = page;
      stage.append(page);
      setOpen(true);
      const wait = new Promise<void>((resolve) => window.setTimeout(resolve, Math.max(0, minMs)));
      return Promise.all([ready.catch(() => undefined), wait]).then(() => {
        if (loadingEl !== page) return;
        loadingEl = null;
        page.classList.add('is-turning');
        window.setTimeout(() => {
          page.remove();
          if (!cur && !loadingEl) setOpen(false);
        }, 300);
      });
    },
    openSettings(onClose: () => void): void {
      clearLoading();
      overlay = { onClose };
      show('settings', true);
    },
    openCats(onClose: (changed: boolean) => void): void {
      clearLoading();
      const sig = (): string => {
        const p = deps.getProfile();
        return p.classId + '|' + p.cosmetics.hat + '|' + p.cosmetics.skin + '|' + p.cosmetics.title + '|' + JSON.stringify(kitsOf(p));
      };
      const before = sig();
      overlay = { onClose: () => onClose(sig() !== before) };
      show('cats', true);
    },
    showError(msg: string): void {
      deps.audio.play('ui_error');
      toast(msg, 'error');
    },
    notify(msg: string): void {
      toast(msg);
    },
    closeOverlay(): void {
      closeOverlay(false);
    },
    back(): void {
      if (!open || !cur || (!overlay && cur.id === 'main')) return;
      deps.audio.play('ui_back');
      back();
    },
    get visible(): boolean {
      return open;
    },
    go(id: ScreenId): void {
      overlay = null;
      clearLoading();
      show(id, false);
    },
  };
}
