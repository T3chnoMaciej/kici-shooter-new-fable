/** Kici-Shooter 67 HUD - crosshair styles, MLG hit marker and the laser scope overlay. */
import type { HudFrame } from '../../contracts';
import { activeWeapon } from '../../../shared/weapon-step';
import { add, anim, h, ico, type HudCtx } from './dom';
import { ICON_BURST, ICON_PAW } from './icons';

/** Sights narrower than this get the round scope overlay. */
const SCOPE_FOV = 40;

export interface Crosshair {
  el: HTMLElement;
  scope: HTMLElement;
  update(frame: HudFrame, hidden: boolean): void;
  hitMarker(head: boolean, kill: boolean): void;
}

export function createCrosshair(ctx: HudCtx): Crosshair {
  const el = h('div', 'kh-xh');
  const dyn = h('div', 'kh-xh-dyn');
  const ticks = [h('i', 'kh-tick kh-tick-t'), h('i', 'kh-tick kh-tick-b'), h('i', 'kh-tick kh-tick-l'), h('i', 'kh-tick kh-tick-r')];
  add(dyn, ...ticks, h('i', 'kh-xh-pip'));
  const dot = h('div', 'kh-xh-dot');
  const cross = h('div', 'kh-xh-cross');
  add(cross, h('i', 'kh-cross-h'), h('i', 'kh-cross-v'));
  const paw = ico(ICON_PAW, 'kh-xh-paw');
  const variants: Record<string, HTMLElement> = { dynamic: dyn, dot, cross, paw };

  const hm = h('div', 'kh-hm');
  add(hm, h('i'), h('i'), h('i'), h('i'));
  const burst = ico(ICON_BURST, 'kh-hm-burst');
  add(el, dyn, dot, cross, paw, hm, burst);

  const scope = h('div', 'kh-scope kh-off');
  add(scope, h('i', 'kh-scope-mask'), h('i', 'kh-scope-rim'), h('i', 'kh-scope-h'), h('i', 'kh-scope-v'), h('i', 'kh-scope-dot'));

  let vh = window.innerHeight;
  window.addEventListener('resize', () => {
    vh = window.innerHeight;
  });

  let lastType = '';
  let lastColor = '';
  let lastGap = -1;
  let lastHidden: boolean | null = null;
  let lastScope = false;
  let hmAnim: Animation | null = null;
  let burstAnim: Animation | null = null;

  function update(frame: HudFrame, hidden: boolean): void {
    const s = ctx.settings;
    const local = frame.view.local;
    const core = local ? local.core : null;
    const zoomFov = core && core.zoom ? (activeWeapon(core)?.zoomFov ?? 0) : 0;
    // a bottle cap sight is no telescope: the normal crosshair stays
    const scoped = !!local && local.alive && zoomFov > 0 && zoomFov < SCOPE_FOV && !hidden;
    if (scoped !== lastScope) {
      lastScope = scoped;
      scope.classList.toggle('kh-off', !scoped);
    }
    const hide = hidden || scoped || !local || !local.alive;
    if (hide !== lastHidden) {
      lastHidden = hide;
      el.classList.toggle('is-hidden', hide);
    }
    if (s.crosshair !== lastType) {
      lastType = s.crosshair;
      for (const k in variants) variants[k].classList.toggle('kh-off', k !== lastType);
      lastGap = -1;
    }
    if (s.crosshairColor !== lastColor) {
      lastColor = s.crosshairColor;
      el.style.setProperty('--xh', /^#[0-9a-fA-F]{3,8}$/.test(lastColor) ? lastColor : '#ffffff');
    }
    if (hide || lastType !== 'dynamic' || !local) return;
    // spread half-angle -> pixels on screen (vertical FOV from settings)
    const pxPerRad = vh / 2 / Math.tan(((zoomFov || s.fov) * Math.PI) / 360);
    let gap = Math.tan(Math.min(0.6, local.spread)) * pxPerRad + 3;
    gap = Math.round(Math.min(vh * 0.2, Math.max(4, gap)) * 2) / 2;
    if (gap !== lastGap) {
      lastGap = gap;
      ticks[0].style.transform = `translate(-50%,${-gap}px) translateY(-100%)`;
      ticks[1].style.transform = `translate(-50%,${gap}px)`;
      ticks[2].style.transform = `translate(${-gap}px,-50%) translateX(-100%)`;
      ticks[3].style.transform = `translate(${gap}px,-50%)`;
    }
  }

  function hitMarker(head: boolean, kill: boolean): void {
    hm.classList.toggle('is-head', head);
    hmAnim?.cancel();
    const big = head ? 1.45 : 1;
    hmAnim = anim(
      hm,
      [
        { opacity: 1, transform: `rotate(45deg) scale(${0.55 * big})` },
        { opacity: 1, transform: `rotate(45deg) scale(${1.15 * big})`, offset: 0.25 },
        { opacity: 1, transform: `rotate(45deg) scale(${big})`, offset: 0.6 },
        { opacity: 0, transform: `rotate(45deg) scale(${1.25 * big})` },
      ],
      head ? 340 : 240,
    );
    if (kill) {
      burstAnim?.cancel();
      burstAnim = anim(
        burst,
        [
          { opacity: 1, transform: 'translate(-50%,-50%) scale(0.3) rotate(-30deg)' },
          { opacity: 1, transform: 'translate(-50%,-50%) scale(1.25) rotate(8deg)', offset: 0.35 },
          { opacity: 0.9, transform: 'translate(-50%,-50%) scale(1) rotate(0deg)', offset: 0.6 },
          { opacity: 0, transform: 'translate(-50%,-50%) scale(1.7) rotate(25deg)' },
        ],
        520,
      );
    }
  }

  return { el, scope, update, hitMarker };
}
