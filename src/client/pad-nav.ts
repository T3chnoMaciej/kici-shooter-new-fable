/**
 * Kici-Shooter 67 - walking over the menus with a gamepad: d-pad / left stick moves a thick frame to the nearest
 * button in that direction, cross presses it, L1 / R1 turn the tabs, the right stick scrolls.
 * It looks at what is on the screen every time, so new screens work without knowing about it.
 */
import type { PadState } from './gamepad';

/** An attribute, not a class: some widgets rewrite their className. */
const FOCUS = 'data-pad-focus';
const CANDIDATES = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]';
const FIRST_REPEAT_S = 0.36;
const REPEAT_S = 0.11;
const SCROLL_PX = 1100;
const QUIET_S = 0.7;

type Dir = 'up' | 'down' | 'left' | 'right';

/** Best next rectangle in a direction: near along the way first, sideways distance costs more. -1 = none. */
export function pickNext(from: DOMRect, rects: readonly DOMRect[], dir: Dir): number {
  let best = -1;
  let bestScore = Infinity;
  const horizontal = dir === 'left' || dir === 'right';
  const sign = dir === 'right' || dir === 'down' ? 1 : -1;
  const cx = from.left + from.width / 2;
  const cy = from.top + from.height / 2;
  rects.forEach((r, i) => {
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const ahead = (horizontal ? x - cx : y - cy) * sign;
    if (ahead < 4) return;
    // 0 while the two overlap sideways: rows and columns stay rows and columns
    const gap = horizontal ? Math.max(0, r.top - from.bottom, from.top - r.bottom) : Math.max(0, r.left - from.right, from.left - r.right);
    const off = Math.abs(horizontal ? y - cy : x - cx);
    const score = ahead + gap * 3 + off * 0.35;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

export class PadNav {
  private cur: HTMLElement | null = null;
  private last: DOMRect | null = null;
  private root: Element | null = null;
  /** Part of the scope that changes without a new element: the result page becomes the vote. */
  private page = '';
  private quiet = 0;
  private dir: Dir | '' = '';
  private wait = 0;

  constructor(private readonly hover: () => void) {}

  reset(): void {
    this.mark(null);
    this.last = null;
    this.root = null;
    this.dir = '';
  }

  /** Looks at what is on top now. True while a page that just replaced the fight ignores buttons. */
  settle(dt: number): boolean {
    const root = this.scope();
    const page = (root as HTMLElement | null)?.dataset.phase ?? '';
    if (root !== this.root || page !== this.page) {
      this.mark(null);
      this.last = null;
      this.root = root;
      this.page = page;
      this.quiet = page ? QUIET_S : 0;
    }
    if (this.quiet > 0) this.quiet -= dt;
    return this.quiet > 0;
  }

  /** Call after settle(). */
  update(st: PadState, hit: (i: number) => boolean, dt: number): void {
    const root = this.root;
    if (!root) return;
    const els = this.candidates(root);
    this.scroll(root, st.ry * SCROLL_PX * dt, Math.abs(st.ry) > 0.25);
    if (!els.length) {
      this.mark(null);
      return;
    }
    if (!this.cur || !els.includes(this.cur)) this.mark(this.home(els));
    const cur = this.cur as HTMLElement;

    if (hit(4) || hit(5)) this.turnTab(els, hit(5) ? 1 : -1);
    else if (hit(0)) this.press(cur);

    const dir = this.direction(st);
    if (dir !== this.dir) {
      this.dir = dir;
      this.wait = FIRST_REPEAT_S;
      if (dir) this.move(dir, els);
    } else if (dir && (this.wait -= dt) <= 0) {
      this.wait = REPEAT_S;
      this.move(dir, els);
    }
  }

  // -------------------------------------------------------------------------

  /** Whatever lies on top: a menu page, the pause card, the vote, the result page. */
  private scope(): Element | null {
    return (
      document.querySelector('.ksm.is-open .ksm-stage > :not(.is-leaving)') ??
      document.querySelector('.kh-pause:not(.kh-off)') ??
      document.querySelector(".kh:is([data-phase='end'], [data-phase='vote'])")
    );
  }

  private candidates(root: Element): HTMLElement[] {
    const out: HTMLElement[] = [];
    for (const e of root.querySelectorAll<HTMLElement>(CANDIDATES)) {
      const r = e.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || e.closest('.is-leaving')) continue;
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      if (x < 0 || x >= innerWidth || y < 0 || y >= innerHeight) {
        if (this.scroller(e)) out.push(e); // further down the page
        continue;
      }
      const top = document.elementFromPoint(x, y);
      if (top && (e.contains(top) || top.contains(e) || this.scroller(e))) out.push(e);
    }
    return out;
  }

  /** The box around the frame scrolls first; when it cannot go further (or there is none) every other one on the page does. */
  private scroll(root: Element, by: number, on: boolean): void {
    if (!on) return;
    const push = (e: HTMLElement): boolean => {
      const at = e.scrollTop;
      e.scrollTop += by;
      return Math.abs(e.scrollTop - at) > 0.01;
    };
    const own = this.cur ? this.scroller(this.cur) : null;
    if (own && push(own)) return;
    for (const e of root.querySelectorAll<HTMLElement>('*')) if (e !== own && this.scrolls(e)) push(e);
  }

  private scrolls(e: HTMLElement): boolean {
    return e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY);
  }

  /** Where to start: what lies closest to the last spot (the page was redrawn), or the page's main button. */
  private home(els: HTMLElement[]): HTMLElement {
    const l = this.last;
    if (l) {
      const d = (e: HTMLElement): number => {
        const r = e.getBoundingClientRect();
        return Math.hypot(r.left + r.width / 2 - l.left - l.width / 2, r.top + r.height / 2 - l.top - l.height / 2);
      };
      return els.reduce((a, b) => (d(b) < d(a) ? b : a));
    }
    return els.find((e) => e.matches('.ksm-nav-btn, .kh-btn-go, .kh-cover, .kh-endbar .kh-btn-blue')) ?? els.find((e) => !e.matches('.ksm-back, .ksm-tab')) ?? els[0];
  }

  private mark(e: HTMLElement | null): void {
    if (e === this.cur) return;
    this.cur?.removeAttribute(FOCUS);
    this.cur = e;
    if (!e) return;
    e.setAttribute(FOCUS, '');
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.last = e.getBoundingClientRect();
  }

  private direction(st: PadState): Dir | '' {
    if (st.down[12]) return 'up';
    if (st.down[13]) return 'down';
    if (st.down[14]) return 'left';
    if (st.down[15]) return 'right';
    if (Math.hypot(st.lx, st.ly) < 0.55) return '';
    if (Math.abs(st.lx) > Math.abs(st.ly)) return st.lx > 0 ? 'right' : 'left';
    return st.ly > 0 ? 'down' : 'up';
  }

  private move(dir: Dir, els: HTMLElement[]): void {
    const cur = this.cur as HTMLElement;
    if ((dir === 'left' || dir === 'right') && this.nudge(cur, dir === 'right' ? 1 : -1)) return;
    const others = els.filter((e) => e !== cur);
    const i = pickNext(cur.getBoundingClientRect(), others.map((e) => e.getBoundingClientRect()), dir);
    if (i < 0) return;
    this.mark(others[i]);
    this.hover();
  }

  /** Sliders and lists change their value sideways. */
  private nudge(e: HTMLElement, by: number): boolean {
    if (e instanceof HTMLInputElement && e.type === 'range') {
      const min = Number(e.min || 0);
      const max = Number(e.max || 100);
      const step = Math.max(Number(e.step) || 1, (max - min) / 40);
      e.value = String(Math.min(max, Math.max(min, Number(e.value) + by * step)));
      e.dispatchEvent(new Event('input', { bubbles: true }));
      e.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    if (e instanceof HTMLSelectElement && e.options.length) {
      e.selectedIndex = (e.selectedIndex + by + e.options.length) % e.options.length;
      e.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    return false;
  }

  private press(e: HTMLElement): void {
    if (this.nudge(e, 1)) return;
    if (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement) {
      e.focus(); // brings the keyboard up where the browser allows it
      return;
    }
    this.last = e.getBoundingClientRect();
    e.click();
  }

  private turnTab(els: HTMLElement[], by: number): void {
    const tabs = els.filter((e) => e.getAttribute('role') === 'tab');
    if (!tabs.length) return;
    const at = tabs.findIndex((e) => e.getAttribute('aria-selected') === 'true');
    const to = tabs[(at + by + tabs.length) % tabs.length];
    to.click();
    if (to.isConnected) this.mark(to);
  }

  private scroller(e: Element): HTMLElement | null {
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      if (this.scrolls(p)) return p;
    }
    return null;
  }
}
