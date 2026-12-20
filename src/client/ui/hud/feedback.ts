/**
 * Kici-Shooter 67 HUD - full-screen feedback layers: damage vignette + direction arcs, low-HP heartbeat,
 * poop splats (with flies) and the TRYB 67 rainbow border with "67" confetti.
 */
import type { LocalView } from '../../contracts';
import { POOPED_SCREEN_S } from '../../../shared/constants';
import { add, anim, clamp, h, ico, type HudCtx } from './dom';
import { ICON_FLY, splat } from './icons';

export interface Feedback {
  el: HTMLElement;
  update(local: LocalView | null): void;
  flashDamage(amount: number, dirAngle: number | null): void;
  reset(): void;
}

// [left %, top %, size vmin, rotation deg, variant, layer]
const SPLAT_LAYOUT: [number, number, number, number, number, number][] = [
  [6, 4, 46, -12, 0, 0],
  [58, -6, 52, 14, 1, 1],
  [30, 30, 40, 5, 2, 0],
  [72, 40, 44, -20, 0, 1],
  [-6, 48, 42, 22, 1, 1],
  [40, 62, 36, -8, 2, 0],
];

export function createFeedback(ctx: HudCtx): Feedback {
  const el = h('div', 'kh-fb');

  const vig = h('div', 'kh-vig');
  const low = h('div', 'kh-lowhp kh-off');

  // direction arcs
  const dirs: { el: HTMLElement; a: Animation | null }[] = [];
  const dirWrap = h('div', 'kh-dirs');
  for (let i = 0; i < 4; i++) {
    const d = h('div', 'kh-dir');
    d.innerHTML =
      '<svg viewBox="-50 -50 100 100" aria-hidden="true"><path d="M-21 -40 A45 45 0 0 1 21 -40 L15 -32 A36 36 0 0 0 -15 -32 Z" fill="#ff5a7a" stroke="#2a2233" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M0 -49 L6 -42 L-6 -42 Z" fill="#fffaf0" stroke="#2a2233" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    dirWrap.appendChild(d);
    dirs.push({ el: d, a: null });
  }
  let dirNext = 0;

  // poop
  const poop = h('div', 'kh-poop kh-off');
  const layers = [h('div', 'kh-poop-layer'), h('div', 'kh-poop-layer')];
  const splats: HTMLElement[] = [];
  for (const [l, tp, size, rot, v, layer] of SPLAT_LAYOUT) {
    const sp = ico(splat(v), 'kh-splat');
    sp.style.cssText = `left:${l}%;top:${tp}%;width:${size}vmin;--r:${rot}deg`;
    layers[layer].appendChild(sp);
    splats.push(sp);
  }
  const flies = h('div', 'kh-flies');
  for (let i = 0; i < 4; i++) flies.appendChild(ico(ICON_FLY, `kh-fly kh-fly-${i}`));
  add(poop, layers[0], layers[1], flies);

  // mode 67
  const m67 = h('div', 'kh-m67 kh-off');
  for (const side of ['t', 'b', 'l', 'r']) {
    const edge = h('div', `kh-m67-edge kh-m67-${side}`);
    edge.appendChild(h('i'));
    m67.appendChild(edge);
  }
  const conf = h('div', 'kh-m67-conf');
  for (let i = 0; i < 16; i++) {
    const c = h('span', 'kh-m67-c', '67');
    const x = (i * 61 + 7) % 100;
    c.style.cssText = `left:${x}%;--d:${(3.2 + ((i * 37) % 20) / 10).toFixed(1)}s;--dl:${(-((i * 53) % 40) / 10).toFixed(1)}s;--s:${(0.8 + ((i * 29) % 9) / 10).toFixed(1)};--h:${(i * 47) % 360}deg`;
    conf.appendChild(c);
  }
  m67.appendChild(conf);

  add(el, m67, poop, low, vig, dirWrap);

  let vigAnim: Animation | null = null;
  let lowOn = false;
  let poopOn = false;
  let poopT0 = 0;
  let lastSlideA = -1;
  let lastSlideB = -1;
  let lastPoopOp = -1;
  let m67On = false;
  let lastChaos = -1;
  let vmin = Math.min(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', () => {
    vmin = Math.min(window.innerWidth, window.innerHeight);
  });

  function update(local: LocalView | null): void {
    const alive = !!local && local.alive;
    const isLow = alive && local!.hp < 30 && local!.hp > 0;
    if (isLow !== lowOn) {
      lowOn = isLow;
      low.classList.toggle('kh-off', !isLow);
    }
    const chaosLvl = ctx.settings.chaos <= 0 ? 0 : ctx.settings.chaos < 0.4 ? 1 : ctx.settings.chaos < 0.8 ? 2 : 3;
    if (chaosLvl !== lastChaos) {
      lastChaos = chaosLvl;
      el.dataset.chaos = String(chaosLvl);
    }

    // poop
    const pooped = local ? local.pooped : 0;
    const pOn = pooped > 0;
    if (pOn !== poopOn) {
      poopOn = pOn;
      poop.classList.toggle('kh-off', !pOn);
      if (pOn) {
        poopT0 = ctx.time - Math.max(0, POOPED_SCREEN_S - pooped);
        lastSlideA = lastSlideB = lastPoopOp = -1;
        for (let i = 0; i < splats.length; i++) {
          anim(splats[i], [{ transform: 'rotate(var(--r)) scale(0.15)', opacity: 0 }, { transform: 'rotate(var(--r)) scale(1.12)', opacity: 1, offset: 0.7 }, { transform: 'rotate(var(--r)) scale(1)', opacity: 1 }], 260, {
            delay: i * 45,
            fill: 'backwards',
          });
        }
      }
    }
    if (pOn) {
      const elapsed = ctx.time - poopT0;
      const a = Math.round(elapsed * vmin * 0.035);
      const b = Math.round(elapsed * vmin * 0.06);
      if (a !== lastSlideA) {
        lastSlideA = a;
        layers[0].style.transform = `translate3d(0,${a}px,0)`;
      }
      if (b !== lastSlideB) {
        lastSlideB = b;
        layers[1].style.transform = `translate3d(0,${b}px,0)`;
      }
      const op = Math.round(clamp(pooped / 1.3, 0, 1) * 20);
      if (op !== lastPoopOp) {
        lastPoopOp = op;
        poop.style.opacity = String(op / 20);
      }
    }

    // mode 67
    const mOn = alive && local!.powerups.mode67 > 0;
    if (mOn !== m67On) {
      m67On = mOn;
      m67.classList.toggle('kh-off', !mOn);
    }
  }

  function flashDamage(amount: number, dirAngle: number | null): void {
    const peak = clamp(0.3 + amount / 70, 0.3, 0.95);
    vigAnim?.cancel();
    vigAnim = anim(vig, [{ opacity: peak }, { opacity: peak * 0.7, offset: 0.25 }, { opacity: 0 }], 420 + Math.min(500, amount * 6));
    if (dirAngle !== null && Number.isFinite(dirAngle)) {
      const d = dirs[dirNext];
      dirNext = (dirNext + 1) % dirs.length;
      d.a?.cancel();
      const rot = `rotate(${dirAngle.toFixed(3)}rad)`;
      d.a = anim(
        d.el,
        [
          { opacity: 0, transform: `${rot} scale(1.25)` },
          { opacity: 1, transform: `${rot} scale(1)`, offset: 0.12 },
          { opacity: 1, transform: `${rot} scale(1)`, offset: 0.6 },
          { opacity: 0, transform: `${rot} scale(0.96)` },
        ],
        1100,
      );
    }
  }

  function reset(): void {
    vigAnim?.cancel();
    for (const d of dirs) d.a?.cancel();
  }

  return { el, update, flashDamage, reset };
}
