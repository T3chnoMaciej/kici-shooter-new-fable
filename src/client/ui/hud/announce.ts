/**
 * Kici-Shooter 67 HUD - centre announcements and the meme layer:
 * the SIX SEVEN slam (every kill!), point popups, multi-kill / streak titles, announcer ribbons,
 * doge-word popups, deal-with-it shades, the TRUE SIX SEVEN meltdown and pickup toasts.
 */
import type { WorldView } from '../../contracts';
import { KF, type GameEvent, type L10n, type PickupKind } from '../../../shared/types';
import { POINTS_HEADSHOT_BONUS, POINTS_KILL, POINTS_STREAK_BONUS, POINTS_TRUE67 } from '../../../shared/constants';
import { PICKUP_INFO } from '../../../shared/defs';
import { ANNOUNCE, MEME_POPUPS, multiKillTitle, streakTitle } from '../../../shared/texts';
import { t, tr } from '../../i18n';
import { add, anim, clamp, h, hex, ico, nameOf, type HudCtx } from './dom';
import { HUD_STRINGS } from './strings';
import { ICON_AIRHORN, ICON_FIRST_STAR, ICON_SHADES, PICKUP_ICONS } from './icons';

type KillEv = Extract<GameEvent, { t: 'kill' }>;

const MEME_COLORS = ['#ff3b3b', '#ffe14a', '#3df2ff', '#7dff5a', '#ff5ae6', '#ffffff', '#ffa43d', '#9d8bff'];

/** Announcer text by key: the shared word bank first, our own fallbacks second. */
export function announceText(key: string): L10n | null {
  return ANNOUNCE[key] ?? HUD_STRINGS['hud.ann.' + key] ?? null;
}

export interface Announce {
  el: HTMLElement;
  /** Element shaken during the TRUE SIX SEVEN meltdown (the HUD root). */
  onKill(ev: KillEv, view: WorldView): void;
  onTrue67(by: number, view: WorldView): void;
  ribbon(text: L10n | string, tone?: 'plain' | 'hot'): void;
  /** Big centre slam with arbitrary text (used for the FIGHT call). */
  slamText(text: string, sub?: string): void;
  /** Christmas event: the first star comes out. */
  star(): void;
  pickup(kind: PickupKind): void;
  update(dt: number): void;
  reset(): void;
}

export function createAnnounce(ctx: HudCtx): Announce {
  const el = h('div', 'kh-ann');

  // --- slam ---------------------------------------------------------------
  const slam = h('div', 'kh-slam');
  const slamTxt = h('div', 'kh-slam-txt');
  const slamSub = h('div', 'kh-slam-sub');
  add(slam, slamTxt, slamSub);
  const title = h('div', 'kh-title');
  const titleTxt = h('span', 'kh-title-txt');
  title.appendChild(titleTxt);

  // --- points -------------------------------------------------------------
  const pts = h('div', 'kh-pts');
  const ptPool: { el: HTMLElement; num: HTMLElement; lab: HTMLElement; a: Animation | null }[] = [];
  for (let i = 0; i < 5; i++) {
    const p = h('div', 'kh-pt');
    const num = h('b', 'kh-pt-num');
    const lab = h('span', 'kh-pt-lab');
    add(p, num, lab);
    pts.appendChild(p);
    ptPool.push({ el: p, num, lab, a: null });
  }
  let ptNext = 0;

  // --- ribbon -------------------------------------------------------------
  const rib = h('div', 'kh-ribbon');
  const ribTxt = h('span', 'kh-ribbon-txt');
  add(rib, h('i', 'kh-ribbon-end kh-ribbon-l'), ribTxt, h('i', 'kh-ribbon-end kh-ribbon-r'));
  const ribQueue: { text: L10n | string; tone: string }[] = [];
  let ribBusy = 0;
  let ribAnim: Animation | null = null;

  // --- the first star (Christmas event) -----------------------------------
  const star = h('div', 'kh-star');
  const starIco = ico(ICON_FIRST_STAR, 'kh-star-ico');
  const starCard = h('div', 'kh-star-card');
  const starTtl = h('b');
  const starLine = h('span');
  add(starCard, starTtl, starLine);
  add(star, starCard, starIco);
  let starAnims: (Animation | null)[] = [];

  // --- memes ----------------------------------------------------------------
  const memes = h('div', 'kh-memes');
  const memePool: { el: HTMLElement; a: Animation | null }[] = [];
  for (let i = 0; i < 12; i++) {
    const m = h('span', 'kh-meme');
    memes.appendChild(m);
    memePool.push({ el: m, a: null });
  }
  let memeNext = 0;

  // --- shades ---------------------------------------------------------------
  const shades = h('div', 'kh-shades');
  const shadesCap = h('div', 'kh-shades-cap');
  add(shades, ico(ICON_SHADES, 'kh-shades-ico'), shadesCap);
  let shadesAnim: Animation | null = null;
  let shadesCapAnim: Animation | null = null;

  // --- true 67 ----------------------------------------------------------------
  const t67 = h('div', 'kh-t67 kh-off');
  const t67Rays = h('i', 'kh-t67-rays');
  const t67Txt = h('div', 'kh-t67-txt');
  const t67Who = h('div', 'kh-t67-who');
  const t67Pts = h('div', 'kh-t67-pts');
  add(t67, t67Rays);
  for (let i = 0; i < 10; i++) {
    const s = h('span', `kh-t67-n kh-t67-n${i}`, '67');
    t67.appendChild(s);
  }
  for (let i = 0; i < 4; i++) t67.appendChild(ico(ICON_AIRHORN, `kh-t67-horn kh-t67-horn${i}`));
  add(t67, t67Txt, t67Pts, t67Who);
  let t67Left = 0;

  // --- pickup toasts ------------------------------------------------------------
  const toasts = h('div', 'kh-toasts');
  const toastPool: { el: HTMLElement; icon: HTMLElement; txt: HTMLElement; a: Animation | null }[] = [];
  for (let i = 0; i < 3; i++) {
    const tEl = h('div', 'kh-toast');
    const icon = ico('', 'kh-toast-ico');
    const txt = h('span', 'kh-toast-txt');
    add(tEl, icon, txt);
    toasts.appendChild(tEl);
    toastPool.push({ el: tEl, icon, txt, a: null });
  }
  let toastNext = 0;

  add(el, memes, t67, rib, star, title, slam, pts, shades, toasts);

  let slamAnim: Animation | null = null;
  let titleAnim: Animation | null = null;

  function slamText(text: string, sub = ''): void {
    slamTxt.textContent = text;
    slamSub.textContent = sub;
    slamAnim?.cancel();
    const rot = (Math.random() * 6 - 3).toFixed(1);
    slamAnim = anim(
      slam,
      [
        { opacity: 0, transform: `translateX(-50%) scale(2.6) rotate(${-rot}deg)` },
        { opacity: 1, transform: `translateX(-50%) scale(0.92) rotate(${rot}deg)`, offset: 0.12 },
        { opacity: 1, transform: `translateX(-50%) scale(1.06) rotate(${rot}deg)`, offset: 0.2 },
        { opacity: 1, transform: `translateX(-50%) scale(1) rotate(${rot}deg)`, offset: 0.28 },
        { opacity: 1, transform: `translateX(-50%) scale(1) rotate(${rot}deg)`, offset: 0.8 },
        { opacity: 0, transform: `translateX(-50%) scale(1.15) rotate(${rot}deg) translateY(-18%)` },
      ],
      1500,
      { easing: 'linear' },
    );
  }

  function showTitle(text: string): void {
    titleTxt.textContent = text;
    titleAnim?.cancel();
    titleAnim = anim(
      title,
      [
        { opacity: 0, transform: 'translateX(-50%) rotate(-10deg) scale(0.3)' },
        { opacity: 1, transform: 'translateX(-50%) rotate(-4deg) scale(1.12)', offset: 0.14 },
        { opacity: 1, transform: 'translateX(-50%) rotate(-3deg) scale(1)', offset: 0.22 },
        { opacity: 1, transform: 'translateX(-50%) rotate(-3deg) scale(1)', offset: 0.84 },
        { opacity: 0, transform: 'translateX(-50%) rotate(2deg) scale(0.9) translateY(-40%)' },
      ],
      2000,
      { easing: 'linear', delay: 120, fill: 'both' },
    );
  }

  function point(value: number, label: string, cls: string, delay: number): void {
    const p = ptPool[ptNext];
    ptNext = (ptNext + 1) % ptPool.length;
    p.num.textContent = '+' + value;
    p.lab.textContent = label;
    p.el.className = 'kh-pt ' + cls;
    p.a?.cancel();
    p.a = anim(
      p.el,
      [
        { opacity: 0, transform: 'translateY(60%) scale(0.5)' },
        { opacity: 1, transform: 'translateY(0) scale(1.2)', offset: 0.15 },
        { opacity: 1, transform: 'translateY(-8%) scale(1)', offset: 0.25 },
        { opacity: 1, transform: 'translateY(-60%) scale(1)', offset: 0.8 },
        { opacity: 0, transform: 'translateY(-110%) scale(0.9)' },
      ],
      1500,
      { easing: 'linear', delay, fill: 'both' },
    );
  }

  function spawnMemes(count: number): void {
    if (!MEME_POPUPS.length) return;
    for (let i = 0; i < count; i++) {
      const m = memePool[memeNext];
      memeNext = (memeNext + 1) % memePool.length;
      m.el.textContent = MEME_POPUPS[(Math.random() * MEME_POPUPS.length) | 0];
      // ring around the crosshair, away from the HUD corners
      let x = 0;
      let y = 0;
      for (let tries = 0; tries < 8; tries++) {
        x = 10 + Math.random() * 80;
        y = 16 + Math.random() * 56;
        if (Math.abs(x - 50) > 17 || Math.abs(y - 48) > 20) break;
      }
      const rot = (Math.random() * 44 - 22).toFixed(1);
      m.el.style.cssText = `left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;color:${MEME_COLORS[(Math.random() * MEME_COLORS.length) | 0]};font-size:calc(var(--u)*${(20 + Math.random() * 22).toFixed(0)})`;
      m.a?.cancel();
      m.a = anim(
        m.el,
        [
          { opacity: 0, transform: `translate(-50%,-50%) rotate(${rot}deg) scale(0.2)` },
          { opacity: 1, transform: `translate(-50%,-50%) rotate(${rot}deg) scale(1.25)`, offset: 0.12 },
          { opacity: 1, transform: `translate(-50%,-50%) rotate(${rot}deg) scale(1)`, offset: 0.2 },
          { opacity: 1, transform: `translate(-50%,-65%) rotate(${rot}deg) scale(1.04)`, offset: 0.78 },
          { opacity: 0, transform: `translate(-50%,-90%) rotate(${rot}deg) scale(1.1)` },
        ],
        1700,
        { easing: 'linear', delay: i * 110, fill: 'both' },
      );
    }
  }

  function dropShades(): void {
    shadesCap.textContent = t('hud.dealwithit');
    shadesAnim?.cancel();
    shadesCapAnim?.cancel();
    shadesAnim = anim(
      shades,
      [
        { opacity: 1, transform: 'translate(-50%,-70vh) rotate(-8deg)' },
        { opacity: 1, transform: 'translate(-50%,-50%) rotate(0deg)', offset: 0.42, easing: 'ease-out' },
        { opacity: 1, transform: 'translate(-50%,-50%) rotate(0deg)', offset: 0.88 },
        { opacity: 0, transform: 'translate(-50%,-50%) rotate(0deg) scale(1.2)' },
      ],
      2900,
      { easing: 'linear' },
    );
    shadesCapAnim = anim(shadesCap, [{ opacity: 0 }, { opacity: 0, offset: 0.42 }, { opacity: 1, offset: 0.48 }, { opacity: 1 }], 2900, { easing: 'linear' });
  }

  function ribbon(text: L10n | string, tone: 'plain' | 'hot' = 'plain'): void {
    if (ribQueue.length < 4) ribQueue.push({ text, tone });
  }

  function showStar(): void {
    starTtl.textContent = tr(announceText('xmas_star')!);
    starLine.textContent = t('hud.xmas.star.line');
    // it takes the ribbon's place; queued ribbons wait
    ribAnim?.cancel();
    ribBusy = 3;
    for (const a of starAnims) a?.cancel();
    starAnims = [
      anim(star, [{ opacity: 1 }, { opacity: 1, offset: 0.92 }, { opacity: 0 }], 2900, { easing: 'linear' }),
      anim(
        starIco,
        [
          { transform: 'translate(-130%,-130%) rotate(-12deg) scale(0.6)' },
          { transform: 'translate(0,0) rotate(-6deg) scale(1.25)', offset: 0.17 },
          { transform: 'translate(0,0) rotate(4deg) scale(0.95)', offset: 0.23 },
          { transform: 'translate(0,0) rotate(-4deg) scale(1)', offset: 0.3 },
          { transform: 'translate(0,0) rotate(5deg) scale(1.04)', offset: 0.6 },
          { transform: 'translate(0,0) rotate(-4deg) scale(1)' },
        ],
        2900,
      ),
      anim(
        starCard,
        [
          { opacity: 0, transform: 'scale(0.2) rotate(-4deg)' },
          { opacity: 0, transform: 'scale(0.2) rotate(-4deg)', offset: 0.13 },
          { opacity: 1, transform: 'scale(1.06) rotate(0.5deg)', offset: 0.21 },
          { opacity: 1, transform: 'scale(1) rotate(-1deg)', offset: 0.26 },
          { opacity: 1, transform: 'scale(1) rotate(-1deg)' },
        ],
        2900,
        { easing: 'linear' },
      ),
    ];
  }

  function onKill(ev: KillEv, view: WorldView): void {
    const chaos = clamp(ctx.settings.chaos, 0, 1);
    const selfKill = ev.by === ev.on || (ev.flags & KF.SUICIDE) !== 0;
    if (ev.by === view.localId && !selfKill) {
      const victim = nameOf(view, ev.on);
      slamText(t('hud.sixseven'), t('hud.kill.victim', victim));
      point(POINTS_KILL, t('hud.pts.kill'), 'is-kill', 0);
      let delay = 160;
      if (ev.flags & KF.HEADSHOT) {
        point(POINTS_HEADSHOT_BONUS, t('hud.pts.head'), 'is-head', delay);
        delay += 160;
      }
      if (ev.streak >= 2) {
        point(Math.round(POINTS_STREAK_BONUS * ev.streak), t('hud.pts.streak', ev.streak), 'is-streak', delay);
        delay += 160;
      }
      if (ev.flags & KF.TRUE67) point(POINTS_TRUE67, t('hud.pts.true67'), 'is-true67', delay);

      const multi = multiKillTitle(ev.multi);
      const streak = streakTitle(ev.streak);
      let ttl: string | null = null;
      if (multi) ttl = tr(multi);
      else if (streak) ttl = tr(streak);
      else if (ev.flags & KF.FIRST_BLOOD) ttl = tr(announceText('first_blood')!);
      else if (ev.flags & KF.REVENGE) ttl = tr(announceText('revenge')!);
      else if (ev.flags & KF.ENDED_STREAK) ttl = t('hud.ann.ended', victim);
      else if (ev.flags & KF.BACKSTAB) ttl = tr(announceText('backstab')!);
      else if (ev.flags & KF.POOP) ttl = tr(announceText('poop')!);
      else if (ev.flags & KF.WHILE_DANCING) ttl = tr(announceText('dancing')!);
      else if (ev.flags & KF.AIRBORNE) ttl = tr(announceText('airborne')!);
      else if (ev.flags & KF.LONGSHOT) ttl = tr(announceText('longshot')!);
      else if (ev.flags & KF.HEADSHOT) ttl = tr(announceText('headshot')!);
      if (ttl) showTitle(ttl);

      if (chaos > 0) {
        const n = Math.round(chaos * (2 + (ev.flags & KF.HEADSHOT ? 1 : 0) + (ev.multi >= 2 ? 2 : 0) + (ev.streak >= 5 ? 1 : 0)));
        spawnMemes(n);
        if (ev.flags & KF.HEADSHOT && ev.streak >= 3) dropShades();
      }
    } else if (!selfKill && ev.by !== view.localId) {
      // other cats' big moments go on the ribbon
      const who = nameOf(view, ev.by);
      const st = streakTitle(ev.streak);
      if (ev.flags & KF.FIRST_BLOOD) {
        const fb = announceText('first_blood')!;
        ribbon({ pl: `${fb.pl}: ${who}`, en: `${fb.en}: ${who}` });
      } else if (st) {
        ribbon({ pl: `${who}: ${st.pl}`, en: `${who}: ${st.en}` }, 'hot');
      }
    }
  }

  function onTrue67(by: number, view: WorldView): void {
    const chaos = clamp(ctx.settings.chaos, 0, 1);
    const who = nameOf(view, by);
    const mine = by === view.localId;
    if (chaos <= 0) {
      ribbon({ pl: HUD_STRINGS['hud.true67.banner'].pl.replace('{0}', who), en: HUD_STRINGS['hud.true67.banner'].en.replace('{0}', who) }, 'hot');
      return;
    }
    t67Txt.textContent = tr(announceText('true67') ?? HUD_STRINGS['hud.true67.title']).replace(/!+$/, '');
    t67Who.textContent = mine ? t('hud.true67.you') : t('hud.true67.who', who);
    t67Pts.textContent = '+' + POINTS_TRUE67;
    t67.style.setProperty('--chaos', chaos.toFixed(2));
    ctx.root.style.setProperty('--shake', (chaos * 9).toFixed(1) + 'px');
    // restart CSS animations
    t67.classList.add('kh-off');
    ctx.root.classList.remove('is-shaking');
    void t67.offsetWidth;
    t67.classList.remove('kh-off');
    if (chaos >= 0.3) ctx.root.classList.add('is-shaking');
    t67Left = 3.2;
    spawnMemes(Math.round(chaos * 8));
  }

  function pickup(kind: PickupKind): void {
    const p = toastPool[toastNext];
    toastNext = (toastNext + 1) % toastPool.length;
    const key = 'hud.pick.' + kind;
    p.txt.textContent = HUD_STRINGS[key] ? t(key) : tr(PICKUP_INFO[kind].name);
    p.icon.innerHTML = PICKUP_ICONS[kind];
    p.el.style.setProperty('--pc', hex(PICKUP_INFO[kind].color));
    p.el.style.order = String(Math.round(ctx.time * 10));
    p.a?.cancel();
    p.a = anim(
      p.el,
      [
        { opacity: 0, transform: 'translateY(60%) scale(0.7) rotate(-3deg)' },
        { opacity: 1, transform: 'translateY(0) scale(1.08) rotate(-1deg)', offset: 0.1 },
        { opacity: 1, transform: 'translateY(0) scale(1) rotate(-1deg)', offset: 0.16 },
        { opacity: 1, transform: 'translateY(0) scale(1) rotate(-1deg)', offset: 0.85 },
        { opacity: 0, transform: 'translateY(-50%) scale(0.95) rotate(-1deg)' },
      ],
      2200,
      { easing: 'linear' },
    );
  }

  function update(dt: number): void {
    if (ribBusy > 0) ribBusy -= dt;
    if (ribBusy <= 0 && ribQueue.length) {
      const r = ribQueue.shift()!;
      ribTxt.textContent = typeof r.text === 'string' ? r.text : tr(r.text);
      rib.classList.toggle('is-hot', r.tone === 'hot');
      ribBusy = 2.5;
      ribAnim = anim(
        rib,
        [
          { opacity: 0, transform: 'translateX(-50%) scaleX(0.2)' },
          { opacity: 1, transform: 'translateX(-50%) scaleX(1.06)', offset: 0.1 },
          { opacity: 1, transform: 'translateX(-50%) scaleX(1)', offset: 0.16 },
          { opacity: 1, transform: 'translateX(-50%) scaleX(1)', offset: 0.86 },
          { opacity: 0, transform: 'translateX(-50%) scaleX(0.6)' },
        ],
        2400,
        { easing: 'linear' },
      );
    }
    if (t67Left > 0) {
      t67Left -= dt;
      if (t67Left <= 0) {
        t67.classList.add('kh-off');
        ctx.root.classList.remove('is-shaking');
      }
    }
  }

  function reset(): void {
    slamAnim?.cancel();
    titleAnim?.cancel();
    shadesAnim?.cancel();
    shadesCapAnim?.cancel();
    for (const a of starAnims) a?.cancel();
    for (const p of ptPool) p.a?.cancel();
    for (const m of memePool) m.a?.cancel();
    for (const p of toastPool) p.a?.cancel();
    ribQueue.length = 0;
    ribBusy = 0;
    t67Left = 0;
    t67.classList.add('kh-off');
    ctx.root.classList.remove('is-shaking');
  }

  return { el, onKill, onTrue67, ribbon, slamText, star: showStar, pickup, update, reset };
}
