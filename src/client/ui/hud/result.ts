/**
 * Kici-Shooter 67 HUD - end of the match: the last spread of the book (podium, the MORAL, sticker / XP page,
 * level-up with unlocks) and then the map vote with book covers.
 */
import type { WorldView, XmasResult } from '../../contracts';
import type { L10n, MapDef, MatchResult } from '../../../shared/types';
import { CLASSES, WEAPONS } from '../../../shared/defs';
import type { GunGain } from '../../../shared/gunsmith';
import { MAPS, MAP_IDS } from '../../../shared/maps/index';
import { MAX_LEVEL, levelFromXp, rankForLevel, unlocksAtLevel } from '../../../shared/progression';
import { DISHES, type Dish } from '../../../shared/xmas';
import { WIN_LINES, pick } from '../../../shared/texts';
import { registerStrings, t, tr } from '../../i18n';
import { padActive } from '../../pad-labels';
import { isTouch } from '../../platform';
import { add, anim, button, classInk, fmtTime, h, hex, ico, type HudCtx } from './dom';
import { GARLAND, ICON_BOMBKA, ICON_CLOCK, ICON_PAW, catFace, medal, skyDoodle } from './icons';

registerStrings({
  'hud.res.xpunit': { pl: 'naklejek (XP)', en: 'stickers (XP)' },
  'hud.res.sum': { pl: '+{0} XP  \u00b7  poziom {1}', en: '+{0} XP  \u00b7  level {1}' },
  'hud.xmas.title': { pl: 'Kocia Wigilia', en: 'Kitty Christmas Eve' },
  'hud.xmas.found': { pl: 'Kotek strącił z choinki bombki. Niechcący.', en: 'Kitty knocked baubles off the tree. By accident.' },
  'hud.xmas.season': { pl: 'razem {0}', en: '{0} in total' },
  'hud.xmas.next': { pl: 'Następna potrawa: {0}. Brakuje bombek: {1}.', en: 'Next dish: {0}. Baubles to go: {1}.' },
  'hud.xmas.full': { pl: 'Dwanaście potraw zjedzone. Kotek leży pod stołem.', en: 'Twelve dishes eaten. Kitty is lying under the table.' },
  'hud.xmas.dish': { pl: 'Potrawa {0} z 12', en: 'Dish {0} of 12' },
  'hud.xmas.sum': { pl: '+{0} bombek', en: '+{0} baubles' },
  'hud.vote.vol': { pl: 'tom {0}', en: 'vol. {0}' },
});

export interface XpInfo {
  total: number;
  lines: { label: L10n; xp: number }[];
  levelBefore: number;
  levelAfter: number;
  xmas?: XmasResult;
  /** Guns that earned XP, best first. */
  guns?: GunGain[];
}

export interface ResultScreen {
  el: HTMLElement;
  voteEl: HTMLElement;
  show(r: MatchResult, xp: XpInfo, map: MapDef, view: WorldView | null): void;
  update(dt: number, view: WorldView): void;
  relabel(): void;
  reset(): void;
}

const POD_ORDER = [1, 0, 2]; // visual order: silver, gold, bronze
const MAX_XP_LINES = 9;
const MAX_UNLOCKS = 4;
/** Dishes with their joke fit twice on the page; more of them go without it. */
const FULL_DISHES = 2;
const MAX_DISHES = 4;
/** Seconds into the result: the podium page turns, baubles are counted, dishes are served. */
const XMAS_PAGE_S = 3.7;
const XMAS_DISH_S = 5.3;

function stripMoral(s: string): string {
  return s.replace(/^\s*(mora\u0142|moral)\s*:\s*/i, '');
}

function isDark(n: number): boolean {
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 < 0.5;
}

export function createResult(ctx: HudCtx, isTyping: () => boolean): ResultScreen {
  // --- the book ---------------------------------------------------------
  const el = h('div', 'kh-end kh-off');
  el.setAttribute('data-ui', '');
  const book = h('div', 'kh-end-book');
  const left = h('div', 'kh-end-page kh-end-left');
  const right = h('div', 'kh-end-page kh-end-right');
  const resH = h('div', 'kh-end-h');
  const podium = h('div', 'kh-podium');
  const pods = POD_ORDER.map((place) => {
    const pod = h('div', `kh-pod kh-pod-${place + 1}`);
    const face = ico('', 'kh-pod-face');
    const name = h('div', 'kh-pod-name');
    const frags = h('div', 'kh-pod-frags');
    const base = h('div', 'kh-pod-base');
    base.appendChild(ico(medal(place + 1), 'kh-pod-medal'));
    add(pod, face, name, frags, base);
    podium.appendChild(pod);
    return { place, pod, face, name, frags };
  });
  const dance = h('div', 'kh-end-dance');
  const you = h('div', 'kh-end-you');
  // Christmas event: this page turns up over the podium
  const xm = h('div', 'kh-xm kh-off');
  const xmH = h('div', 'kh-xm-h');
  const xmSub = h('div', 'kh-xm-sub');
  const xmLines = h('div', 'kh-xm-lines');
  const xmTotal = h('div', 'kh-xm-total');
  const xmGain = h('b');
  const xmSeason = h('span');
  add(xmTotal, ico(ICON_BOMBKA), xmGain, xmSeason);
  const xmNext = h('div', 'kh-xm-next');
  const xmBar = h('div', 'kh-xm-bar');
  const xmFill = h('i');
  xmBar.appendChild(xmFill);
  const xmNextTxt = h('span');
  add(xmNext, xmBar, xmNextTxt);
  const xmDishes = h('div', 'kh-xm-dishes');
  add(xm, ico(GARLAND, 'kh-xm-garland'), xmH, xmSub, xmLines, xmTotal, xmNext, xmDishes);
  add(left, resH, podium, dance, xm, you);

  const moral = h('div', 'kh-moral');
  const moralH = h('div', 'kh-moral-h');
  const moralTxt = h('div', 'kh-moral-txt');
  const moralEnd = h('div', 'kh-moral-end');
  add(moral, moralH, moralTxt, moralEnd);
  const xpBox = h('div', 'kh-xp');
  const xpH = h('div', 'kh-xp-h');
  const xpLines = h('div', 'kh-xp-lines');
  const xpTotal = h('div', 'kh-xp-total');
  const totalLab = h('span');
  const totalNum = h('b');
  add(xpTotal, totalLab, totalNum);
  const lvl = h('div', 'kh-xp-lvl');
  const lvlBadge = h('span', 'kh-xp-badge');
  const lvlTxt = h('div', 'kh-xp-lvltxt');
  const lvlName = h('b');
  const lvlRank = h('span');
  add(lvlTxt, lvlName, lvlRank);
  const lvlBar = h('div', 'kh-xp-bar');
  const lvlFill = h('i');
  lvlBar.appendChild(lvlFill);
  add(lvl, lvlBadge, lvlTxt, lvlBar);
  add(xpBox, xpH, xpLines, xpTotal, lvl);
  add(right, moral, xpBox);
  add(book, left, right);

  const lvlup = h('div', 'kh-lvlup kh-off');
  const lvlupH = h('div', 'kh-lvlup-h');
  const lvlupRank = h('div', 'kh-lvlup-rank');
  const unlocks = h('div', 'kh-lvlup-unlocks');
  add(lvlup, lvlupH, lvlupRank, unlocks);
  add(el, book, lvlup);

  // --- the vote -----------------------------------------------------------
  const voteEl = h('div', 'kh-vote kh-off');
  voteEl.setAttribute('data-ui', '');
  const voteTop = h('div', 'kh-vote-top');
  const voteH = h('div', 'kh-vote-h');
  const voteTimer = h('div', 'kh-vote-timer');
  const voteTime = h('b');
  add(voteTimer, ico(ICON_CLOCK), voteTime);
  add(voteTop, voteH, voteTimer);
  const cardsEl = h('div', 'kh-vote-cards');
  const cards = [0, 1, 2].map((i) => {
    const b = button(ctx.audio, 'kh-cover', () => castVote(i), 'ui_vote');
    const key = h('span', 'kh-cover-key', String(i + 1));
    const vol = h('span', 'kh-cover-vol');
    const title = h('span', 'kh-cover-title');
    const art = ico('', 'kh-cover-art');
    const map = h('span', 'kh-cover-map');
    const votes = h('span', 'kh-cover-votes');
    const count = h('b', '', '0');
    const votesLab = h('i');
    add(votes, ico(ICON_PAW), count, votesLab);
    const again = h('span', 'kh-cover-stick kh-cover-again');
    const mine = h('span', 'kh-cover-stick kh-cover-mine');
    const won = h('span', 'kh-cover-stick kh-cover-won');
    add(b, key, vol, title, art, map, votes, again, mine, won);
    cardsEl.appendChild(b);
    return { b, vol, title, art, map, count, votesLab, again, mine, won, id: '', n: -1, cls: '' };
  });
  const voteFoot = h('div', 'kh-vote-foot');
  const voteSum = h('div', 'kh-vote-sum');
  add(voteEl, voteTop, cardsEl, voteFoot, voteSum);

  // --- state -----------------------------------------------------------
  let data: { r: MatchResult; xp: XpInfo; map: MapDef; localId: number; win: L10n } | null = null;
  let shown = false;
  let sawEnd = false;
  let T = 0;
  let stage = 0;
  let shownTotal = -1;
  let xmOn = false;
  let xmShown = -1;
  let xmServed = 0;
  let voteOn = false;
  let myVote = -1;
  let lastNext = '?';
  let lastVoteSec = -1;
  let optRev = -1;
  let nOpts = 0;
  let curMapId = '';

  function castVote(i: number): void {
    if (!voteOn || i >= nOpts || (lastNext !== '' && lastNext !== '?')) return;
    myVote = i;
    ctx.deps.vote(i);
  }

  window.addEventListener('keydown', (e) => {
    if (!voteOn || isTyping() || e.repeat) return;
    const c = e.code;
    const i = c === 'Digit1' || c === 'Numpad1' ? 0 : c === 'Digit2' || c === 'Numpad2' ? 1 : c === 'Digit3' || c === 'Numpad3' ? 2 : -1;
    if (i >= 0 && i < nOpts) {
      ctx.audio.play('ui_vote');
      castVote(i);
    }
  });

  function dishCard(d: Dish, full: boolean): HTMLElement {
    const r = d.reward;
    const card = h('div', 'kh-xm-dish');
    const txt = h('div', 'kh-xm-dish-txt');
    add(txt, h('small', '', t('hud.xmas.dish', DISHES.indexOf(d) + 1)), h('b', '', tr(d.dish)));
    if (full) txt.appendChild(h('span', '', tr(d.joke)));
    const prize = h('div', 'kh-xm-prize');
    if (r.kind === 'xp') prize.appendChild(h('b', '', `+${r.xp} XP`));
    else add(prize, h('small', '', t('hud.res.kind.' + r.kind)), h('b', '', tr(r.name)));
    add(card, txt, prize);
    return card;
  }

  function renderXmas(x: XmasResult): void {
    xmH.textContent = t('hud.xmas.title');
    xmSub.textContent = t('hud.xmas.found');
    xmLines.textContent = '';
    for (const ln of x.lines) {
      const row = h('div', 'kh-xm-line');
      add(row, h('span', '', tr(ln.label)), h('i'), h('b', '', '+' + ln.n));
      xmLines.appendChild(row);
    }
    xmDishes.textContent = '';
    const n = x.dishes.length;
    x.dishes.slice(0, MAX_DISHES).forEach((d) => xmDishes.appendChild(dishCard(d, n <= FULL_DISHES)));
    if (n > MAX_DISHES) (xmDishes.lastElementChild as HTMLElement).append(h('em', '', `+${n - MAX_DISHES}`));
    xm.classList.toggle('is-many', n > FULL_DISHES);
    const next = DISHES.find((d) => d.need > x.total);
    xmNextTxt.textContent = next ? t('hud.xmas.next', tr(next.dish), next.need - x.total) : t('hud.xmas.full');
    const from = next ? (DISHES[DISHES.indexOf(next) - 1]?.need ?? 0) : 0;
    xmFill.style.setProperty('--fill', String(next ? (x.total - from) / (next.need - from) : 1));
    xmCount(Math.max(0, xmShown), x);
    for (let i = 0; i < xmServed; i++) xmDishes.children[i]?.classList.add('is-on');
  }

  function xmCount(n: number, x: XmasResult): void {
    xmGain.textContent = '+' + n;
    xmSeason.textContent = t('hud.xmas.season', x.total - x.bombki + n);
  }

  function updateXmas(x: XmasResult): void {
    if (T < XMAS_PAGE_S) return;
    if (!xmOn) {
      xmOn = true;
      left.classList.add('is-xmas');
      xm.classList.remove('kh-off');
      ctx.audio.play('ui_page');
      anim(xm, [{ transform: 'perspective(900px) rotateY(80deg)', opacity: 0 }, { transform: 'perspective(900px) rotateY(0deg)', opacity: 1 }], 380, { fill: 'none' });
    }
    if (xmShown !== x.bombki) {
      const n = Math.round(x.bombki * Math.max(0, Math.min(1, (T - XMAS_PAGE_S - 0.35) / 1.1)));
      if (n !== xmShown) {
        if (n > 0) ctx.audio.play('xmas_bombka', { volume: 0.7, pitch: 0.9 + (0.5 * n) / x.bombki });
        xmShown = n;
        xmCount(n, x);
      }
    }
    if (xmServed < xmDishes.childElementCount && T >= XMAS_DISH_S + xmServed * 0.45) {
      xmDishes.children[xmServed++].classList.add('is-on');
      ctx.audio.play('ui_unlock', { volume: 0.8 });
    }
  }

  function renderBook(): void {
    if (!data) return;
    const { r, xp, map, localId } = data;
    resH.textContent = t('hud.res.title');
    dance.textContent = t('hud.res.dance');
    for (const p of pods) {
      const s = r.standings[p.place];
      p.pod.classList.toggle('kh-off', !s);
      if (!s) continue;
      p.face.innerHTML = catFace(CLASSES[s.classId].colors);
      p.name.textContent = s.name;
      p.name.style.color = classInk(s.classId);
      p.frags.textContent = t('hud.res.frags', s.kills);
      p.pod.classList.toggle('is-you', s.id === localId);
    }
    const place = r.you ? r.you.place : 0;
    you.classList.toggle('kh-off', !r.you);
    you.textContent = place === 1 ? tr(data.win) : place >= r.standings.length && place > 2 ? t('hud.res.last') : t('hud.res.lost', place);
    you.classList.toggle('is-win', place === 1);

    moralH.textContent = t('hud.res.moral');
    const mt = stripMoral(tr(map.moral));
    moralTxt.textContent = mt.charAt(0).toUpperCase() + mt.slice(1);
    moralEnd.textContent = t('hud.res.theend');

    xpH.textContent = t('hud.res.xp');
    xpLines.textContent = '';
    if (!xp.lines.length) xpLines.appendChild(h('div', 'kh-xp-none', t('hud.res.nothing')));
    const lines = xp.lines.slice(0, MAX_XP_LINES);
    lines.forEach((ln, i) => {
      const row = h('div', 'kh-xp-line');
      row.style.setProperty('--i', String(i));
      add(row, h('span', '', tr(ln.label)), h('i'), h('b', '', '+' + ln.xp));
      xpLines.appendChild(row);
    });
    totalLab.textContent = t('hud.res.total');
    const lv = levelFromXp(ctx.deps.getProfile().xp);
    const level = Math.max(xp.levelAfter, 1);
    const rank = rankForLevel(level);
    lvlBadge.textContent = rank.badge;
    lvlBadge.style.background = hex(rank.color);
    lvlBadge.style.color = isDark(rank.color) ? '#fffaf0' : '#2a2233';
    lvlName.textContent = level >= MAX_LEVEL ? t('hud.res.maxlevel') : t('hud.res.level', level);
    lvlRank.textContent = tr(rank.name);
    lvlFill.style.setProperty('--fill', String(level >= MAX_LEVEL || lv.need <= 0 ? 1 : Math.min(1, lv.into / lv.need)));

    const up = xp.levelAfter > xp.levelBefore;
    const guns = (xp.guns ?? []).filter((g) => g.after > g.before);
    lvlupH.textContent = t(up ? 'hud.res.levelup' : 'hud.res.gunup');
    const g0 = guns[0];
    lvlupRank.textContent = up || !g0 ? t('hud.res.level', level) + '  \u00b7  ' + tr(rank.name) : t('hud.res.gun', tr(WEAPONS[g0.weapon].name), g0.after);
    unlocks.textContent = '';
    const card = (kind: string, name: string): void => {
      if (unlocks.childElementCount < MAX_UNLOCKS) unlocks.appendChild(add(h('div', 'kh-unlock'), h('span', '', kind), h('b', '', name)));
    };
    // attachments first: they change how the next match plays
    for (const g of guns) {
      const label = t('hud.res.gun', tr(WEAPONS[g.weapon].name), g.after);
      if (g.mods.length) for (const m of g.mods) card(label, tr(m.name));
      else if (up || g !== g0) card(label, t('hud.res.gun.steady'));
    }
    if (up) {
      let n = unlocks.childElementCount;
      for (let l = xp.levelBefore + 1; l <= xp.levelAfter && n < MAX_UNLOCKS; l++) {
        for (const u of unlocksAtLevel(l)) {
          if (n >= MAX_UNLOCKS) break;
          n++;
          card(t('hud.res.unlock') + ' ' + t('hud.res.kind.' + u.kind), tr(u.name));
        }
      }
    }
    if (xp.xmas) renderXmas(xp.xmas);
    const sum = t('hud.res.sum', xp.total, level) + (xp.guns?.[0] ? '  \u00b7  ' + t('hud.res.gun.xp', tr(WEAPONS[xp.guns[0].weapon].name), xp.guns[0].after) : '') + (xp.xmas ? '  \u00b7  ' + t('hud.xmas.sum', xp.xmas.bombki) : '');
    voteSum.textContent = '';
    add(voteSum, h('span', 'kh-vote-moral', tr(map.moral) + '   '), h('span', '', sum));
  }

  function relabel(): void {
    voteH.textContent = t('hud.vote.title');
    for (const c of cards) {
      c.votesLab.textContent = t('hud.vote.votes');
      c.again.textContent = t('hud.vote.again');
      c.mine.textContent = t('hud.vote.yours');
      c.won.textContent = t('hud.vote.won');
    }
    optRev = -1;
    lastNext = '?';
    if (!data) voteSum.textContent = '';
    renderBook();
    if (data && stage >= 3 && shownTotal >= 0) totalNum.textContent = '+' + shownTotal;
  }
  relabel();

  function setStage(st: number): void {
    for (let i = stage + 1; i <= st; i++) {
      el.classList.add('s' + i);
      if (i === 2) ctx.audio.play('ui_page');
      if (i === 4 && data && (data.xp.levelAfter > data.xp.levelBefore || data.xp.guns?.some((g) => g.after > g.before))) {
        lvlup.classList.remove('kh-off');
        ctx.audio.play('ui_levelup');
        if (unlocks.childElementCount) ctx.audio.play('ui_unlock', { volume: 0.8 });
        anim(lvlup, [{ transform: 'translateX(-50%) scale(0.3) rotate(-8deg)', opacity: 0 }, { transform: 'translateX(-50%) scale(1.1) rotate(1deg)', opacity: 1, offset: 0.6 }, { transform: 'translateX(-50%) scale(1) rotate(-1deg)', opacity: 1 }], 480, { fill: 'none' });
      }
    }
    stage = st;
  }

  function hideBook(): void {
    shown = false;
    el.classList.add('kh-off');
  }

  function show(r: MatchResult, xp: XpInfo, map: MapDef, view: WorldView | null): void {
    data = { r, xp, map, localId: view ? view.localId : -1, win: pick(WIN_LINES, Math.random()) };
    shown = true;
    sawEnd = false;
    T = 0;
    stage = 0;
    shownTotal = -1;
    totalNum.textContent = '+0';
    el.className = 'kh-end';
    xmOn = false;
    xmShown = -1;
    xmServed = 0;
    left.classList.remove('is-xmas');
    xm.classList.add('kh-off');
    lvlup.classList.add('kh-off');
    renderBook();
  }

  function updateVote(view: WorldView): void {
    const m = view.match;
    const opts = m.voteOptions;
    let changed = optRev !== ctx.langRev || opts.length !== nOpts || view.map.id !== curMapId;
    for (let i = 0; !changed && i < cards.length && i < opts.length; i++) if (cards[i].id !== opts[i]) changed = true;
    if (changed) {
      optRev = ctx.langRev;
      curMapId = view.map.id;
      nOpts = Math.min(cards.length, opts.length);
      for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        const id = opts[i];
        c.b.classList.toggle('kh-off', i >= nOpts);
        if (i >= nOpts) continue;
        c.id = id;
        const map = MAPS[id] as MapDef | undefined;
        c.title.textContent = map ? tr(map.bookTitle) : id;
        c.map.textContent = map ? tr(map.name) : '';
        c.vol.textContent = t('hud.vote.vol', 61 + Math.max(0, MAP_IDS.indexOf(id)));
        c.art.innerHTML = skyDoodle(map ? map.theme.sky : '');
        const top = map ? map.theme.skyTop : 0xfffaf0;
        const bot = map ? map.theme.skyBottom : 0xf3e9d6;
        c.b.style.background = `linear-gradient(180deg, ${hex(top)}, ${hex(bot)})`;
        c.b.style.color = isDark(top) ? '#fffaf0' : '#2a2233';
        c.again.classList.toggle('kh-off', id !== view.map.id);
        c.n = -1;
        c.cls = '?';
      }
      lastNext = '?';
    }
    for (let i = 0; i < nOpts; i++) {
      const c = cards[i];
      const n = m.voteCounts[i] ?? 0;
      if (n !== c.n) {
        const grew = n > c.n && c.n >= 0;
        c.n = n;
        c.count.textContent = String(n);
        if (grew) anim(c.count, [{ transform: 'scale(1.7)' }, { transform: 'scale(1)' }], 260, { fill: 'none' });
      }
      const done = m.nextMap !== '';
      const cls = (i === myVote ? ' is-mine' : '') + (done ? (c.id === m.nextMap ? ' is-winner' : ' is-loser') : '');
      if (cls !== c.cls) {
        c.cls = cls;
        c.b.className = 'kh-btn kh-cover' + cls;
      }
    }
    if (m.nextMap !== lastNext) {
      if (m.nextMap !== '' && lastNext === '') ctx.audio.play('ui_page');
      lastNext = m.nextMap;
      voteFoot.textContent = m.nextMap ? t('hud.vote.done') : t(padActive() ? 'hud.vote.hint.pad' : isTouch ? 'hud.vote.hint.touch' : 'hud.vote.hint');
    }
    const sec = Math.max(0, Math.ceil(m.timeLeft));
    if (sec !== lastVoteSec) {
      lastVoteSec = sec;
      voteTime.textContent = fmtTime(sec);
      voteTimer.classList.toggle('is-low', sec <= 3);
      if (sec > 0 && sec <= 3 && !m.nextMap) ctx.audio.play('ui_countdown', { volume: 0.5 });
    }
  }

  function update(dt: number, view: WorldView): void {
    const phase = view.match.phase;
    const after = phase === 'end' || phase === 'vote';
    if (shown) {
      if (after) sawEnd = true;
      else if (sawEnd) hideBook();
    }
    if (shown && data) {
      T += dt;
      const st = T < 0.05 ? 0 : T < 2 ? 1 : T < 3.6 ? 2 : T < 5.4 ? 3 : 4;
      if (st > stage) setStage(st);
      if (data.xp.xmas) updateXmas(data.xp.xmas);
      if (stage >= 3 && shownTotal !== data.xp.total) {
        let p = (T - 3.9) / 1.1;
        p = p < 0 ? 0 : p > 1 ? 1 : p;
        const v = Math.round(data.xp.total * (1 - (1 - p) * (1 - p)));
        if (v !== shownTotal) {
          shownTotal = v;
          totalNum.textContent = '+' + v;
        }
      }
    }
    const voting = phase === 'vote';
    if (voting !== voteOn) {
      voteOn = voting;
      voteEl.classList.toggle('kh-off', !voting);
      el.classList.toggle('is-vote', voting);
      if (voting) {
        myVote = -1;
        optRev = -1;
        lastVoteSec = -1;
        lastNext = '?';
      }
    }
    if (voting) updateVote(view);
  }

  function reset(): void {
    data = null;
    hideBook();
    voteOn = false;
    voteEl.classList.add('kh-off');
    el.classList.remove('is-vote');
    voteSum.textContent = '';
    myVote = -1;
  }

  return { el, voteEl, show, update, relabel, reset };
}
