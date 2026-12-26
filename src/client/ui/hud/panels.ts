/** Kici-Shooter 67 HUD - paper panels: the scoreboard ("Dziennik przedszkolny"), the pause card and the death page. */
import type { WorldView } from '../../contracts';
import { KF, PF, type ClassId, type GameEvent, type KillCause, type L10n, type RosterEntry } from '../../../shared/types';
import { ABILITIES, CLASSES, WEAPONS } from '../../../shared/defs';
import { RESPAWN_SECONDS } from '../../../shared/constants';
import { LOADING_TIPS, deathLine, pick } from '../../../shared/texts';
import { registerStrings, t, tr } from '../../i18n';
import { padHint } from '../../pad-labels';
import { isTouch } from '../../platform';
import { add, bindLabel, button, classInk, classOf, fmtTime, h, ico, nameOf, type HudCtx } from './dom';
import { catFace, causeIcon, ICON_CLOCK } from './icons';

registerStrings({
  'hud.death.world': { pl: 'świat (jest duży)', en: 'the world (it is big)' },
  'hud.death.hazard': { pl: 'coś niemiłego na podłodze', en: 'something nasty on the floor' },
  'hud.death.title': { pl: 'Drzemka', en: 'Nap time' },
  'hud.sb.map': { pl: 'Czytamy: {0}', en: 'Reading: {0}' },
});

// ---------------------------------------------------------------------------
// Scoreboard
// ---------------------------------------------------------------------------

export interface Scoreboard {
  el: HTMLElement;
  set(open: boolean): void;
  update(dt: number, view: WorldView): void;
  relabel(): void;
  readonly open: boolean;
}

interface SbRow {
  el: HTMLElement;
  rank: HTMLElement;
  icon: HTMLElement;
  name: HTMLElement;
  bot: HTMLElement;
  you: HTMLElement;
  lvl: HTMLElement;
  k: HTMLElement;
  d: HTMLElement;
  s: HTMLElement;
  ping: HTMLElement;
  on: boolean;
  cls: ClassId | '';
  nm: string;
  isBot: boolean | null;
  isYou: boolean | null;
  vLvl: number;
  vK: number;
  vD: number;
  vS: number;
  vPing: string;
}

const SB_ROWS = 12;
const SB_COLS = ['', '', 'hud.sb.name', 'hud.sb.level', 'hud.sb.kills', 'hud.sb.deaths', 'hud.sb.score', 'hud.sb.ping'];

function sbCmp(a: RosterEntry, b: RosterEntry): number {
  return b.kills - a.kills || b.score - a.score || a.deaths - b.deaths || a.id - b.id;
}

export function createScoreboard(ctx: HudCtx): Scoreboard {
  const el = h('div', 'kh-sb kh-off');
  const sheet = h('div', 'kh-sb-sheet');
  const title = h('div', 'kh-sb-title');
  const group = h('div', 'kh-sb-group');
  const mapName = h('div', 'kh-sb-map');
  const time = h('div', 'kh-sb-time');
  const timeTxt = h('b');
  const timeLab = h('span');
  add(time, ico(ICON_CLOCK), timeTxt, timeLab);
  const head = add(h('div', 'kh-sb-head'), add(h('div', 'kh-sb-head-l'), title, group), add(h('div', 'kh-sb-head-r'), mapName, time));
  const cols = h('div', 'kh-sb-row kh-sb-cols');
  const colEls = SB_COLS.map((k, i) => {
    const c = h('span', i >= 3 ? 'kh-sb-num' : '', i === 0 ? '#' : '');
    cols.appendChild(c);
    return { c, k };
  });
  const body = h('div', 'kh-sb-body');
  const rows: SbRow[] = [];
  for (let i = 0; i < SB_ROWS; i++) {
    const row = h('div', 'kh-sb-row kh-off');
    const rank = h('span', 'kh-sb-rank', String(i + 1));
    const icon = ico('', 'kh-sb-ico');
    const nameCell = h('span', 'kh-sb-name');
    const name = h('b', 'kh-sb-nm');
    const bot = h('i', 'kh-sb-tag kh-off');
    const you = h('i', 'kh-sb-tag kh-sb-tag-you kh-off');
    add(nameCell, name, you, bot);
    const lvl = h('span', 'kh-sb-num');
    const k = h('span', 'kh-sb-num kh-sb-k');
    const d = h('span', 'kh-sb-num');
    const s = h('span', 'kh-sb-num');
    const ping = h('span', 'kh-sb-num kh-sb-ping');
    add(row, rank, icon, nameCell, lvl, k, d, s, ping);
    body.appendChild(row);
    rows.push({ el: row, rank, icon, name, bot, you, lvl, k, d, s, ping, on: false, cls: '', nm: '', isBot: null, isYou: null, vLvl: -1, vK: -1, vD: -1, vS: -1, vPing: '' });
  }
  const room = h('span', 'kh-sb-room');
  const limit = h('span', 'kh-sb-limit');
  const foot = add(h('div', 'kh-sb-foot'), room, limit);
  const note = h('div', 'kh-sb-note');
  add(sheet, head, cols, body, foot, note);
  el.appendChild(sheet);

  const sorted: RosterEntry[] = [];
  let isOpen = false;
  let acc = 1;
  let lastTime = '';
  let lastRoom = '';
  let lastMap = '';
  let lastLimit = '';

  function relabel(): void {
    title.textContent = t('hud.sb.title');
    group.textContent = t('hud.sb.group');
    timeLab.textContent = t('hud.sb.timeleft');
    note.textContent = t('hud.sb.note');
    for (const c of colEls) if (c.k) c.c.textContent = t(c.k);
    for (const r of rows) {
      r.bot.textContent = t('hud.sb.bot');
      r.you.textContent = t('hud.sb.you');
    }
    lastRoom = lastMap = lastLimit = '';
    acc = 1;
  }
  relabel();

  function refresh(view: WorldView): void {
    sorted.length = 0;
    for (const r of view.roster) sorted.push(r);
    sorted.sort(sbCmp);
    for (let i = 0; i < SB_ROWS; i++) {
      const row = rows[i];
      const r = sorted[i];
      if (!r) {
        if (row.on) {
          row.on = false;
          row.el.classList.add('kh-off');
        }
        continue;
      }
      if (!row.on) {
        row.on = true;
        row.el.classList.remove('kh-off');
      }
      if (r.classId !== row.cls) {
        row.cls = r.classId;
        row.icon.innerHTML = catFace(CLASSES[r.classId].colors);
        row.name.style.color = classInk(r.classId);
      }
      if (r.name !== row.nm) {
        row.nm = r.name;
        row.name.textContent = r.name;
      }
      if (r.bot !== row.isBot) {
        row.isBot = r.bot;
        row.bot.classList.toggle('kh-off', !r.bot);
      }
      const you = r.id === view.localId;
      if (you !== row.isYou) {
        row.isYou = you;
        row.you.classList.toggle('kh-off', !you);
        row.el.classList.toggle('is-you', you);
      }
      if (r.level !== row.vLvl) {
        row.vLvl = r.level;
        row.lvl.textContent = String(r.level);
      }
      if (r.kills !== row.vK) {
        row.vK = r.kills;
        row.k.textContent = String(r.kills);
      }
      if (r.deaths !== row.vD) {
        row.vD = r.deaths;
        row.d.textContent = String(r.deaths);
      }
      const sc = Math.round(r.score);
      if (sc !== row.vS) {
        row.vS = sc;
        row.s.textContent = String(sc);
      }
      const pg = r.bot || !view.online ? '-' : String(Math.round(r.ping));
      if (pg !== row.vPing) {
        row.vPing = pg;
        row.ping.textContent = pg;
      }
    }
    const tm = view.match.phase === 'live' ? fmtTime(view.match.timeLeft) : '-:--';
    if (tm !== lastTime) {
      lastTime = tm;
      timeTxt.textContent = tm;
    }
    const mp = t('hud.sb.map', tr(view.map.name));
    if (mp !== lastMap) {
      lastMap = mp;
      mapName.textContent = mp;
    }
    const rm = (view.online && view.room ? t('hud.sb.room', view.room.name) : t('hud.sb.offline')) + '  \u00b7  ' + t('hud.sb.cats', view.roster.length);
    if (rm !== lastRoom) {
      lastRoom = rm;
      room.textContent = rm;
    }
    const lm = view.match.fragLimit > 0 ? t('hud.sb.limit', view.match.fragLimit) : '';
    if (lm !== lastLimit) {
      lastLimit = lm;
      limit.textContent = lm;
    }
  }

  return {
    el,
    set(open: boolean): void {
      if (open === isOpen) return;
      isOpen = open;
      el.classList.toggle('kh-off', !open);
      acc = 1;
    },
    update(dt: number, view: WorldView): void {
      if (!isOpen) return;
      acc += dt;
      if (acc < 0.25) return;
      acc = 0;
      refresh(view);
    },
    relabel,
    get open(): boolean {
      return isOpen;
    },
  };
}

// ---------------------------------------------------------------------------
// Pause card
// ---------------------------------------------------------------------------

export interface PausePanel {
  el: HTMLElement;
  /** `ceremony` = opened over the result page or the map vote. */
  set(open: boolean, online: boolean, ceremony?: boolean): void;
  relabel(): void;
}

export function createPause(ctx: HudCtx): PausePanel {
  const el = h('div', 'kh-pause kh-off');
  const card = h('div', 'kh-pause-card');
  card.setAttribute('data-ui', '');
  const sticker = h('span', 'kh-pause-sticker');
  const title = h('div', 'kh-pause-title');
  const joke = h('div', 'kh-pause-joke');
  const d = ctx.deps;
  const bResume = button(ctx.audio, 'kh-btn-go', () => d.resume(), 'ui_back');
  const bCats = button(ctx.audio, 'kh-btn-pink', () => d.openCats());
  const bSet = button(ctx.audio, 'kh-btn-blue', () => d.openSettings());
  const bQuit = button(ctx.audio, 'kh-btn-quit', () => d.quitToMenu(), 'ui_back');
  add(card, sticker, ico(catFace(CLASSES.babel.colors), 'kh-pause-cat'), title, joke, bResume, bCats, bSet, bQuit);
  el.appendChild(card);
  let isOnline = false;
  let isCeremony = false;

  function relabel(): void {
    sticker.textContent = t('hud.pause.sticker');
    title.textContent = t('hud.pause.title');
    joke.textContent = t(isCeremony ? 'hud.pause.ceremony' : isOnline ? 'hud.pause.online' : 'hud.pause.offline');
    bResume.textContent = t(isCeremony ? 'hud.pause.resume.ceremony' : 'hud.pause.resume');
    bCats.textContent = t('hud.pause.cats');
    bSet.textContent = t('hud.pause.settings');
    bQuit.textContent = t('hud.pause.quit');
  }
  relabel();

  return {
    el,
    set(open: boolean, online: boolean, ceremony = false): void {
      if (online !== isOnline || ceremony !== isCeremony) {
        isOnline = online;
        isCeremony = ceremony;
        relabel();
      }
      el.classList.toggle('kh-off', !open);
    },
    relabel,
  };
}

// ---------------------------------------------------------------------------
// Corner buttons of the result page and the map vote: there is always a way out
// ---------------------------------------------------------------------------

export function createEndBar(ctx: HudCtx): { el: HTMLElement; relabel(): void } {
  const el = h('div', 'kh-endbar');
  el.setAttribute('data-ui', '');
  const bQuit = button(ctx.audio, 'kh-btn-quit', () => ctx.deps.quitToMenu(), 'ui_back');
  const bMenu = button(ctx.audio, 'kh-btn-blue', () => ctx.deps.pause());
  add(el, bQuit, bMenu);
  const relabel = (): void => {
    bQuit.textContent = t('hud.endbar.quit');
    bMenu.textContent = t('hud.endbar.menu');
  };
  relabel();
  return { el, relabel };
}

// ---------------------------------------------------------------------------
// Death page
// ---------------------------------------------------------------------------

type KillEv = Extract<GameEvent, { t: 'kill' }>;

export interface DeathScreen {
  el: HTMLElement;
  onKilled(ev: KillEv, view: WorldView): void;
  update(view: WorldView, allow: boolean): void;
  relabel(): void;
  reset(): void;
}

const RING_C = 2 * Math.PI * 20;

function causeName(c: KillCause): string {
  if (c === 'belly_bounce' || c === 'herring_rain') return tr(ABILITIES[c].name);
  if (c === 'world') return t('hud.death.world');
  if (c === 'hazard') return t('hud.death.hazard');
  return tr(WEAPONS[c].name);
}

export function createDeath(ctx: HudCtx): DeathScreen {
  const el = h('div', 'kh-death kh-off');
  const line = h('div', 'kh-death-line');
  const row = h('div', 'kh-death-row');

  const killer = h('div', 'kh-death-card kh-death-killer');
  const face = ico('', 'kh-death-face');
  const info = h('div', 'kh-death-info');
  const byLab = h('div', 'kh-death-lab');
  const kName = h('div', 'kh-death-name');
  const kClass = h('div', 'kh-death-class');
  const wRow = h('div', 'kh-death-weap');
  const wLab = h('span', 'kh-death-lab');
  const wIco = ico('', 'kh-death-wico');
  const wName = h('b');
  add(wRow, wLab, wIco, wName);
  const kHp = h('div', 'kh-death-hp');
  add(info, byLab, kName, kClass, wRow, kHp);
  add(killer, face, info);

  const resp = h('div', 'kh-death-card kh-death-resp');
  const respLab = h('div', 'kh-death-lab');
  const ring = h('div', 'kh-death-ring');
  ring.innerHTML =
    '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" fill="#fffaf0" stroke="#2a2233" stroke-width="7"/>' +
    `<circle class="kh-death-fill" cx="24" cy="24" r="20" fill="none" stroke="#59c46b" stroke-width="4.5" stroke-dasharray="${RING_C.toFixed(2)}" stroke-dashoffset="${RING_C.toFixed(2)}" transform="rotate(-90 24 24)"/></svg>`;
  const ringFill = ring.querySelector('.kh-death-fill') as SVGCircleElement;
  const respNum = h('b', 'kh-death-sec');
  ring.appendChild(respNum);
  const cats = h('div', 'kh-death-cats');
  add(resp, respLab, ring, cats);

  add(row, killer, resp);
  const tip = h('div', 'kh-death-tip');
  const tipLab = h('b');
  const tipTxt = h('span');
  add(tip, tipLab, tipTxt);
  add(el, line, row, tip);

  let on = false;
  let cur: { cause: KillCause; flags: number; by: number; line: L10n; tip: L10n } | null = null;
  let lastSec = -1;
  let lastRing = -1;
  let lastHp = -2;
  let lastCatsKey = '';
  let selfKill = false;

  function render(view: WorldView): void {
    if (!cur) return;
    const local = view.local;
    line.textContent = tr(cur.line);
    selfKill = cur.by < 0 || cur.by === view.localId || (cur.flags & KF.SUICIDE) !== 0 || !view.players.has(cur.by);
    const cls = selfKill ? (local ? local.core.classId : 'psotka') : classOf(view, cur.by);
    const c = CLASSES[cls];
    face.innerHTML = catFace(c.colors, selfKill);
    byLab.textContent = selfKill ? t('hud.death.self') : t('hud.death.by');
    kName.textContent = selfKill ? '' : nameOf(view, cur.by);
    kName.style.color = classInk(cls);
    kClass.textContent = selfKill ? '' : tr(c.name) + ' - ' + tr(c.role);
    wLab.textContent = t('hud.death.with');
    wIco.innerHTML = causeIcon(cur.cause);
    wName.textContent = causeName(cur.cause);
    respLab.textContent = t('hud.death.respawn');
    tipLab.textContent = t('hud.death.tip') + ' ';
    tipTxt.textContent = tr(cur.tip);
    lastHp = -2;
    lastSec = -1;
    lastCatsKey = '';
    if (selfKill) kHp.textContent = '';
  }

  function onKilled(ev: KillEv, view: WorldView): void {
    cur = { cause: ev.cause, flags: ev.flags, by: ev.by, line: deathLine(ev.cause, ev.flags, Math.random()), tip: pick(LOADING_TIPS, Math.random()) };
    if (on) render(view);
  }

  function update(view: WorldView, allow: boolean): void {
    const local = view.local;
    const dead = allow && !!local && !local.alive;
    if (dead !== on) {
      on = dead;
      el.classList.toggle('kh-off', !dead);
      if (dead) {
        if (!cur) {
          const by = local ? local.killerId : -1;
          const flags = by < 0 || by === view.localId ? KF.SUICIDE : 0;
          cur = { cause: 'world', flags, by, line: deathLine('world', flags, Math.random()), tip: pick(LOADING_TIPS, Math.random()) };
        }
        render(view);
      } else {
        cur = null;
      }
    }
    if (!dead || !local || !cur) return;
    const sec = Math.max(0, Math.ceil(local.respawnS));
    if (sec !== lastSec) {
      lastSec = sec;
      respNum.textContent = String(sec);
    }
    const p = Math.round((1 - Math.min(1, Math.max(0, local.respawnS / RESPAWN_SECONDS))) * 40);
    if (p !== lastRing) {
      lastRing = p;
      ringFill.setAttribute('stroke-dashoffset', (RING_C * (1 - p / 40)).toFixed(1));
    }
    const pad = padHint(ctx.settings, 'cats');
    const key = pad || (ctx.settings.bindings.cats?.[0] ?? '');
    if (key !== lastCatsKey) {
      lastCatsKey = key;
      cats.textContent = pad ? t('hud.death.cats', pad) : isTouch ? t('hud.death.cats.touch') : t('hud.death.cats', bindLabel(ctx.settings, 'cats'));
    }
    if (!selfKill) {
      const k = view.players.get(cur.by);
      const hp = k && k.flags & PF.ALIVE ? Math.max(1, Math.ceil(k.hp)) : -1;
      if (hp !== lastHp) {
        lastHp = hp;
        kHp.textContent = hp > 0 ? t('hud.death.hp', hp) : t('hud.death.hpdead');
      }
    }
  }

  return {
    el,
    onKilled,
    update,
    relabel(): void {
      lastCatsKey = '';
      lastHp = -2;
    },
    reset(): void {
      cur = null;
      on = false;
      el.classList.add('kh-off');
    },
  };
}
