/** Kici-Shooter 67 HUD - THE NARRATOR KILL FEED: every frag told like a toddler picture book. Top right. */
import type { WorldView } from '../../contracts';
import { isTouch } from '../../platform';
import { KF, type ClassId, type GameEvent, type L10n } from '../../../shared/types';
import { narrateKill } from '../../../shared/texts';
import { t, tr } from '../../i18n';
import { anim, classInk, classOf, h, ico, nameOf, type HudCtx } from './dom';
import { causeIcon } from './icons';

type KillEv = Extract<GameEvent, { t: 'kill' }>;

interface Entry {
  el: HTMLElement;
  text: HTMLElement;
  badges: HTMLElement;
  line: L10n;
  killer: string;
  victim: string;
  killerClass: ClassId;
  victimClass: ClassId;
  flags: number;
  ttl: number;
  dying: boolean;
}

const MAX_ENTRIES = isTouch ? 3 : 5; // phones: the jump button lives below
const LIFE_S = 6;

/** Appends `text` to `parent`, wrapping whole-word occurrences of the two names in coloured spans. textContent only. */
function fillNarration(parent: HTMLElement, text: string, e: Entry): void {
  parent.textContent = '';
  const names: { n: string; cls: ClassId; who: string }[] = [];
  if (e.killer.length >= 2) names.push({ n: e.killer, cls: e.killerClass, who: 'k' });
  if (e.victim.length >= 2 && e.victim !== e.killer) names.push({ n: e.victim, cls: e.victimClass, who: 'v' });
  let i = 0;
  let plain = '';
  const flush = (): void => {
    if (plain) {
      parent.appendChild(document.createTextNode(plain));
      plain = '';
    }
  };
  while (i < text.length) {
    let hit = false;
    for (const nm of names) {
      if (text.startsWith(nm.n, i)) {
        flush();
        const sp = h('b', `kh-kf-name kh-kf-${nm.who}`, nm.n);
        sp.style.color = classInk(nm.cls);
        parent.appendChild(sp);
        i += nm.n.length;
        hit = true;
        break;
      }
    }
    if (!hit) plain += text[i++];
  }
  flush();
}

export interface KillFeed {
  el: HTMLElement;
  push(ev: KillEv, view: WorldView): void;
  update(dt: number): void;
  relabel(): void;
  reset(): void;
}

export function createKillFeed(_ctx: HudCtx): KillFeed {
  const el = h('div', 'kh-kf');
  const entries: Entry[] = [];

  function renderBadges(e: Entry): void {
    e.badges.textContent = '';
    const addBadge = (cls: string, key: string): void => {
      e.badges.appendChild(h('span', `kh-badge kh-badge-${cls}`, t(key)));
    };
    if (e.flags & KF.TRUE67) addBadge('true67', 'hud.badge.true67');
    if (e.flags & KF.HEADSHOT) addBadge('head', 'hud.badge.head');
    if (e.flags & KF.POOP) addBadge('poop', 'hud.badge.poop');
    if (e.flags & KF.BACKSTAB) addBadge('back', 'hud.badge.back');
    if (e.flags & KF.REVENGE) addBadge('rev', 'hud.badge.revenge');
  }

  function render(e: Entry): void {
    fillNarration(e.text, tr(e.line), e);
    renderBadges(e);
  }

  function remove(e: Entry): void {
    const i = entries.indexOf(e);
    if (i >= 0) entries.splice(i, 1);
    e.el.remove();
  }

  function fade(e: Entry): void {
    if (e.dying) return;
    e.dying = true;
    const a = anim(e.el, [{ opacity: 1, transform: 'translateX(0) rotate(var(--rot))' }, { opacity: 0, transform: 'translateX(30%) rotate(var(--rot))' }], 320, { easing: 'ease-in' });
    if (a) a.onfinish = () => remove(e);
    else remove(e);
  }

  function push(ev: KillEv, view: WorldView): void {
    const victim = nameOf(view, ev.on);
    const selfKill = ev.by === ev.on || ev.by < 0 || (ev.flags & KF.SUICIDE) !== 0 || !view.players.has(ev.by);
    const killer = selfKill ? victim : nameOf(view, ev.by);
    const line = narrateKill(ev.cause, ev.flags, ev.streak, killer, victim, Math.random());
    const mine = ev.by === view.localId && !selfKill;
    const myDeath = ev.on === view.localId;
    const strip = h('div', `kh-kf-item${mine ? ' is-mine' : ''}${myDeath ? ' is-death' : ''}${ev.flags & KF.TRUE67 ? ' is-true67' : ''}`);
    strip.style.setProperty('--rot', ((entries.length % 2 ? 1 : -1) * (0.4 + Math.random() * 0.9)).toFixed(2) + 'deg');
    const body = h('div', 'kh-kf-body');
    const text = h('span', 'kh-kf-text');
    const badges = h('span', 'kh-kf-badges');
    body.appendChild(text);
    body.appendChild(badges);
    strip.appendChild(ico(causeIcon(ev.cause), 'kh-kf-ico'));
    strip.appendChild(body);
    const e: Entry = {
      el: strip,
      text,
      badges,
      line,
      killer,
      victim,
      killerClass: classOf(view, selfKill ? ev.on : ev.by),
      victimClass: classOf(view, ev.on),
      flags: ev.flags,
      ttl: mine || myDeath ? LIFE_S + 1.5 : LIFE_S,
      dying: false,
    };
    render(e);
    el.appendChild(strip);
    entries.push(e);
    anim(strip, [{ opacity: 0, transform: 'translateX(40%) rotate(6deg) scale(0.9)' }, { opacity: 1, transform: 'translateX(-3%) rotate(var(--rot)) scale(1.03)', offset: 0.7 }, { opacity: 1, transform: 'translateX(0) rotate(var(--rot)) scale(1)' }], 260, {
      fill: 'none',
    });
    let live = 0;
    for (const x of entries) if (!x.dying) live++;
    for (let i = 0; live > MAX_ENTRIES && i < entries.length; i++) {
      if (!entries[i].dying) {
        fade(entries[i]);
        live--;
      }
    }
  }

  function update(dt: number): void {
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (e.dying) continue;
      e.ttl -= dt;
      if (e.ttl <= 0) fade(e);
    }
  }

  function relabel(): void {
    for (const e of entries) render(e);
  }

  function reset(): void {
    for (const e of entries) e.el.remove();
    entries.length = 0;
  }

  return { el, push, update, relabel, reset };
}
