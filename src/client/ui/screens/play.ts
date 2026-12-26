/** Kici-Shooter 67 - offline match setup, the storybook loading page and a few bits shared by the other screens. */
import { FRAG_LIMIT, MATCH_SECONDS, MAX_PLAYERS } from '../../../shared/constants';
import { MAPS, MAP_IDS } from '../../../shared/maps/index';
import { LOADING_TIPS } from '../../../shared/texts';
import type { BotLevel, MapDef } from '../../../shared/types';
import type { OfflineSetup } from '../../contracts';
import { registerStrings, t, tr } from '../../i18n';
import { isTouch } from '../../platform';
import type { Profile } from '../../store';
import { CHECK, DICE, PAW, btn, clamp, h, pageFrame, segmented, slider, svg, type Child, type Screen, type ScreenCtx } from './common';
import { mapCover, mapCoverStyle, mapDoodle } from './mapart';

registerStrings({
  'p.title': { pl: 'Graj', en: 'Play' },
  'p.narr': { pl: 'Kotek wybiera plac zabaw. Boty już czekają. Boty nie są miłe.', en: 'The kitty picks a playground. The bots are waiting. The bots are not nice.' },
  'p.map': { pl: 'Którą książeczkę czytamy?', en: 'Which book shall we read?' },
  'p.series': { pl: 'Kici-Shooter - tom {0}', en: 'Kici-Shooter - vol. {0}' },
  'p.cats': { pl: '{0}-{1} kotów', en: '{0}-{1} cats' },
  'p.random': { pl: 'Losowa', en: 'Random' },
  'p.random.sub': { pl: 'niech los zdecyduje', en: 'let fate decide' },
  'p.random.title': { pl: 'Kici-Shooter i wielka niewiadoma', en: 'Kici-Shooter and the Big Unknown' },
  'p.players': { pl: 'Ile kotów na arenie', en: 'Cats in the arena' },
  'p.you': { pl: 'Ty', en: 'You' },
  'p.bots.1': { pl: '{0} bot', en: '{0} bot' },
  'p.bots.few': { pl: '{0} boty', en: '{0} bots' },
  'p.bots.many': { pl: '{0} botów', en: '{0} bots' },
  'p.level': { pl: 'Jak groźne są boty', en: 'How scary are the bots' },
  'p.lvl.kociak': { pl: 'Kociak', en: 'Kitten' },
  'p.lvl.kociak.h': { pl: 'na luzie, celuje w sufit', en: 'easy, aims at the ceiling' },
  'p.lvl.dachowiec': { pl: 'Dachowiec', en: 'Alley cat' },
  'p.lvl.dachowiec.h': { pl: 'uczciwa walka', en: 'a fair fight' },
  'p.lvl.sigma': { pl: 'Sigma', en: 'Sigma' },
  'p.lvl.sigma.h': { pl: 'boli, ale da się', en: 'hurts, but can be done' },
  'p.time': { pl: 'Długość meczu', en: 'Match length' },
  'p.time.0': { pl: 'drzemka', en: 'a nap' },
  'p.time.1': { pl: 'bajka', en: 'a story' },
  'p.time.2': { pl: 'jak należy', en: 'the proper way' },
  'p.frags': { pl: 'Limit fragów', en: 'Frag limit' },
  'p.frags.0': { pl: 'rozgrzewka', en: 'warm-up' },
  'p.frags.1': { pl: 'klasyk', en: 'classic' },
  'p.frags.2': { pl: 'SIX SEVEN', en: 'SIX SEVEN' },
  'p.start': { pl: 'Start!', en: 'Start!' },
  'l.series': { pl: 'Kici-Shooter 67 - tom {0}', en: 'Kici-Shooter 67 - volume {0}' },
  'l.tip': { pl: 'Dobra rada', en: 'Good advice' },
  'l.turning': { pl: 'Przewracam stronę...', en: 'Turning the page...' },
});

export const BOT_LEVELS: BotLevel[] = ['kociak', 'dachowiec', 'sigma'];

/** Polish-aware plural: registers as key.1 / key.few / key.many with {0} = n. */
export function plural(n: number, key: string): string {
  const form = n === 1 ? '1' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'few' : 'many';
  return t(`${key}.${form}`, n);
}

/** Five paw prints walking in place: the universal "please wait" of this book. */
export function pawLoader(): HTMLElement {
  const paws = h('div', { class: 'ksm-paws' });
  for (let i = 0; i < 5; i++) paws.append(svg(PAW));
  return paws;
}

/** Centered doodle + title + narrator text (+ actions): loading / empty / error states. */
export function statePanel(catSvg: string, title: string, text: string, ...actions: Child[]): HTMLElement {
  return h('div', { class: 'ksm-state' }, svg(catSvg), h('div', { class: 'ksm-state-title', text: title }), h('p', { class: 'ksm-state-text', text }), ...actions);
}

export function select<T extends string>(options: { value: T; label: string }[], value: T, label: string, onChange: (v: T) => void): HTMLSelectElement {
  const s = h('select', { class: 'ksm-input ksm-select', attrs: { 'aria-label': label } });
  for (const o of options) s.append(h('option', { text: o.label, attrs: { value: o.value } }));
  s.value = value;
  s.addEventListener('change', () => onChange(s.value as T));
  return s;
}

type LastOffline = Profile['lastOffline'] & { matchS?: number; fragLimit?: number };
const MATCH_OPTS = [127, 247, MATCH_SECONDS];
const FRAG_OPTS = [15, FRAG_LIMIT, 67];
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function playScreen(ctx: ScreenCtx): Screen {
  const { deps } = ctx;
  const last = ctx.profile().lastOffline as LastOffline;
  const setup: OfflineSetup = {
    mapId: last.mapId && MAPS[last.mapId] ? last.mapId : '',
    bots: clamp(Math.round(last.bots) || 8, 2, MAX_PLAYERS),
    botLevel: BOT_LEVELS.includes(last.botLevel) ? last.botLevel : 'dachowiec',
    matchS: last.matchS !== undefined && MATCH_OPTS.includes(last.matchS) ? last.matchS : MATCH_SECONDS,
    fragLimit: last.fragLimit !== undefined && FRAG_OPTS.includes(last.fragLimit) ? last.fragLimit : FRAG_LIMIT,
  };
  const remember = (): void => {
    const p = ctx.profile();
    const lo: LastOffline = { mapId: setup.mapId, bots: setup.bots, botLevel: setup.botLevel, matchS: setup.matchS, fragLimit: setup.fragLimit };
    p.lastOffline = lo;
    deps.saveProfile(p);
  };

  const frame = pageFrame(ctx, { title: t('p.title'), backLabel: t('c.back'), narrator: t('p.narr'), color: 'var(--red)', cls: 'ksm-play' });

  // --- map picker ------------------------------------------------------------
  const cards: HTMLButtonElement[] = [];
  const card = (id: string, cover: HTMLElement, name: string, sub: string): HTMLButtonElement => {
    const b = h(
      'button',
      { class: 'ksm-mapcard', attrs: { type: 'button', role: 'radio', 'aria-checked': String(setup.mapId === id) } },
      cover,
      h('span', { class: 'ksm-mapcard-name', text: name }),
      h('span', { class: 'ksm-mapcard-sub', text: sub }),
      svg(CHECK, 'ksm-mapcard-check'),
    );
    b.addEventListener('click', () => {
      setup.mapId = id;
      cards.forEach((c) => c.setAttribute('aria-checked', String(c === b)));
      remember();
    });
    cards.push(b);
    return b;
  };
  const grid = h('div', { class: 'ksm-maps', attrs: { role: 'radiogroup', 'aria-label': t('p.map') } });
  MAP_IDS.forEach((id, i) => {
    const m = MAPS[id];
    grid.append(card(id, mapCover(m, tr(m.bookTitle), t('p.series', i + 1)), tr(m.name), t('p.cats', m.players[0], m.players[1])));
  });
  const randomCover = h(
    'div',
    { class: 'ksm-mcover ksm-mcover-random' },
    h('span', { class: 'ksm-mcover-series', text: t('p.series', '??') }),
    h('span', { class: 'ksm-mcover-title', text: t('p.random.title') }),
    svg(DICE, 'ksm-mapart'),
  );
  grid.append(card('', randomCover, t('p.random'), t('p.random.sub')));

  // --- options -----------------------------------------------------------------
  const botsHint = h('span', { class: 'ksm-opt-hint' });
  const paintBots = (): void => {
    botsHint.textContent = `${t('p.you')} + ${plural(setup.bots - 1, 'p.bots')}`;
  };
  paintBots();
  const opt = (label: string, control: HTMLElement, extra?: HTMLElement): HTMLElement =>
    h('div', { class: 'ksm-opt' }, h('div', { class: 'ksm-opt-head' }, h('span', { class: 'ksm-label', text: label }), extra ?? null), control);

  const opts = h(
    'div',
    { class: 'ksm-play-opts' },
    opt(
      t('p.players'),
      slider({
        min: 2,
        max: MAX_PLAYERS,
        step: 1,
        value: setup.bots,
        label: t('p.players'),
        fmt: (v) => String(v),
        onInput: (v) => {
          setup.bots = v;
          paintBots();
        },
        onRelease: remember,
      }),
      botsHint,
    ),
    opt(
      t('p.level'),
      segmented<BotLevel>(
        BOT_LEVELS.map((l, i) => ({ value: l, label: t('p.lvl.' + l), hint: t(`p.lvl.${l}.h`), color: ['var(--green)', 'var(--yellow)', 'var(--red)'][i] })),
        setup.botLevel,
        (v) => {
          setup.botLevel = v;
          remember();
        },
      ),
    ),
    opt(
      t('p.time'),
      segmented<number>(
        MATCH_OPTS.map((s, i) => ({ value: s, label: clock(s), hint: t('p.time.' + i), color: 'var(--teal)' })),
        setup.matchS,
        (v) => {
          setup.matchS = v;
          remember();
        },
      ),
    ),
    opt(
      t('p.frags'),
      segmented<number>(
        FRAG_OPTS.map((f, i) => ({ value: f, label: String(f), hint: t('p.frags.' + i), color: 'var(--pink)' })),
        setup.fragLimit,
        (v) => {
          setup.fragLimit = v;
          remember();
        },
      ),
    ),
    btn(t('p.start'), {
      color: 'var(--green)',
      cls: 'ksm-btn-big ksm-play-start',
      onClick: () => {
        remember();
        deps.startOffline({ ...setup });
      },
    }),
  );

  frame.body.append(grid, opts);
  return { el: frame.el };
}

/** On a phone nobody wants advice about keys and mouse buttons. */
const TIPS = isTouch ? LOADING_TIPS.filter((l) => !/klawisz|mysz|shift|ctrl/i.test(l.pl)) : LOADING_TIPS;

/** Full-screen open-book spread shown while a map loads. */
export function loadingPage(map: MapDef): HTMLElement {
  const tip = TIPS[Math.floor(Math.random() * TIPS.length)];
  const vol = MAP_IDS.indexOf(map.id) + 1 || 67;
  const left = h(
    'div',
    { class: 'ksm-lpage ksm-lpage-left', style: mapCoverStyle(map) },
    h('span', { class: 'ksm-lseries', text: t('l.series', vol) }),
    h('h1', { class: 'ksm-ltitle', text: tr(map.bookTitle) }),
    mapDoodle(map),
    h('span', { class: 'ksm-lname', text: tr(map.name) }),
  );
  const right = h(
    'div',
    { class: 'ksm-lpage ksm-lpage-right' },
    h('p', { class: 'ksm-lstory', text: tr(map.story) }),
    tip ? h('div', { class: 'ksm-ltip' }, h('b', { text: t('l.tip') }), h('span', { text: tr(tip) })) : null,
    h('div', { class: 'ksm-lfoot' }, pawLoader(), h('span', { class: 'ksm-lturn', text: t('l.turning') })),
    h('span', { class: 'ksm-lpageno', text: '67' }),
  );
  return h('section', { class: 'ksm-screen ksm-loading', attrs: { role: 'status' } }, h('div', { class: 'ksm-spread' }, left, right));
}
