/** Kici-Shooter 67 - the "reading" screens: progress / profile, leaderboards and how to play. */
import { CLASSES, CLASS_IDS, PICKUP_INFO } from '../../../shared/defs';
import { RANKS, UNLOCKS, rankForLevel } from '../../../shared/progression';
import { HOWTO_PAGES } from '../../../shared/texts';
import type { L10n, PickupKind } from '../../../shared/types';
import { registerStrings, t, tr } from '../../i18n';
import { defaultServerUrl, isTouch, rememberedServer } from '../../platform';
import type { ActionId } from '../../store';
import {
  ARMOR,
  ARROW_LEFT,
  ARROW_RIGHT,
  CATNIP,
  CREAM,
  CUCUMBER,
  FISH,
  KIBBLE,
  MILK,
  PAW,
  POOP,
  RAINBOW,
  REFRESH,
  STAR,
  TREAT,
  TUNA,
  add,
  btn,
  classHead,
  clamp,
  clear,
  fmtInt,
  h,
  hex,
  isDark,
  levelInfo,
  medalSvg,
  pageFrame,
  sadCat,
  segmented,
  svg,
  tabBar,
  type Screen,
  type ScreenCtx,
} from './common';
import { actionName, keyName } from './keys';
import { playerCard } from './main';
import { pawLoader, statePanel } from './play';

registerStrings({
  'g.title': { pl: 'Postępy', en: 'Progress' },
  'g.narr': { pl: 'Kotek rośnie. Kotek zbiera odznaki. Mama jest dumna.', en: 'The kitty grows. The kitty collects badges. Mum is proud.' },
  'g.ladder': { pl: 'Drabinka rang', en: 'Rank ladder' },
  'g.you': { pl: 'TO TY', en: "THAT'S YOU" },
  'g.next': { pl: 'Następne nagrody', en: 'Next rewards' },
  'g.next.none': { pl: 'Masz już wszystko. Idź na dwór.', en: 'You have everything. Go outside.' },
  'g.kind.hat': { pl: 'czapka', en: 'hat' },
  'g.kind.skin': { pl: 'skórka broni', en: 'weapon skin' },
  'g.kind.emote': { pl: 'taniec', en: 'emote' },
  'g.kind.title': { pl: 'tytuł', en: 'title' },
  'g.stats': { pl: 'Całe kocie życie', en: 'A whole cat life' },
  'g.kd': { pl: 'K/D', en: 'K/D' },
  'g.kills': { pl: 'Fragi', en: 'Frags' },
  'g.hs': { pl: 'W głowę', en: 'Headshots' },
  'g.streak': { pl: 'Najlepsza seria', en: 'Best streak' },
  'g.poop': { pl: 'Kupa-fragi', en: 'Poop frags' },
  'g.cuc': { pl: 'Ogórkowe fragi', en: 'Cucumber frags' },
  'g.fish': { pl: 'Śledziowe fragi', en: 'Herring frags' },
  'g.wins': { pl: 'Wygrane / mecze', en: 'Wins / matches' },
  'g.time': { pl: 'Czas gry', en: 'Play time' },
  'g.mastery': { pl: 'Fragi każdym kotkiem', en: 'Frags with each kitty' },

  'r.title': { pl: 'Ranking', en: 'Ranking' },
  'r.narr': { pl: 'Tu widać, kto jest najgroźniejszym kotkiem. To nie jest konkurs. To jest konkurs.', en: 'Here you can see the scariest kitty. It is not a contest. It is a contest.' },
  'r.local': { pl: 'Lokalny', en: 'Local' },
  'r.online': { pl: 'Online', en: 'Online' },
  'r.sort': { pl: 'Sortuj:', en: 'Sort by:' },
  'r.score': { pl: 'Punkty', en: 'Score' },
  'r.kills': { pl: 'Fragi', en: 'Frags' },
  'r.deaths': { pl: 'Zgony', en: 'Deaths' },
  'r.wins': { pl: 'Wygrane', en: 'Wins' },
  'r.matches': { pl: 'Mecze', en: 'Matches' },
  'r.kd': { pl: 'K/D', en: 'K/D' },
  'r.lvl': { pl: 'Poz.', en: 'Lvl' },
  'r.cat': { pl: 'Kot', en: 'Cat' },
  'r.bot': { pl: 'BOT', en: 'BOT' },
  'r.empty': { pl: 'Pusto jak w misce o 5 rano.', en: 'Empty like the bowl at 5 AM.' },
  'r.empty.local': { pl: 'Zagraj mecz, a tabela sama się zapełni.', en: 'Play a match and the table fills itself.' },
  'r.empty.online': { pl: 'Na tym serwerze nikt jeszcze nie zdobył ani punktu.', en: 'Nobody has scored a single point on this server yet.' },
  'r.loading': { pl: 'Liczę fragi...', en: 'Counting frags...' },
  'r.loading.sub': { pl: 'Kotek liczy na paluszkach. To chwilę potrwa.', en: 'The kitty counts on its toes. It takes a moment.' },
  'r.err': { pl: 'Ranking uciekł.', en: 'The ranking ran away.' },
  'r.err.sub': { pl: 'Serwer nie odpowiada. Tabela lokalna dalej działa.', en: 'The server does not answer. The local table still works.' },

  'h.title': { pl: 'Jak grać', en: 'How to play' },
  'h.prev': { pl: 'Wstecz', en: 'Previous' },
  'h.next': { pl: 'Dalej', en: 'Next' },
  'h.ok': { pl: 'Rozumiem!', en: 'Got it!' },
  'h.page': { pl: 'strona {0} z {1}', en: 'page {0} of {1}' },
  'h.move': { pl: 'Chodzenie', en: 'Walking' },
  'h.keys.h': { pl: 'Klawisze zmienisz w Ustawieniach.', en: 'You can change the keys in Settings.' },
  'h.pk.milk': { pl: '+25 zdrowia', en: '+25 health' },
  'h.pk.tuna': { pl: '+50 zdrowia', en: '+50 health' },
  'h.pk.cream': { pl: '+100, nawet ponad 100', en: '+100, even above 100' },
  'h.pk.kibble': { pl: 'amunicja, śledź i kupa', en: 'ammo, a herring and a poop' },
  'h.pk.armor': { pl: '+50 kartonu', en: '+50 armor' },
  'h.pk.catnip': { pl: 'szybciej biega i strzela', en: 'runs and shoots faster' },
  'h.pk.catnip67': { pl: 'obrażenia x2,5 i chaos', en: 'damage x2.5 and chaos' },
  'h.pk.chonk': { pl: 'duży kot, twardy kot', en: 'big cat, tough cat' },
  'h.pk.tecza': { pl: 'superbroń. Przebija koty.', en: 'super weapon. Goes through cats.' },
  'h.67.quote': { pl: 'Po każdym fragu kot krzyczy SIX SEVEN. Tak trzeba.', en: 'After every frag the cat screams SIX SEVEN. It must be done.' },
  'h.67.true': { pl: 'Frag nr 6 i zaraz nr 7 bez zgonu to TRUE SIX SEVEN: +670 punktów i koniec spokoju.', en: 'Frag no. 6 and then no. 7 without dying is a TRUE SIX SEVEN: +670 points and no more peace.' },
  'h.67.poop': { pl: 'Kupa-mina [{0}] czeka cicho. Kto wdepnie, ten śmierdzi i nic nie widzi.', en: 'The poop mine [{0}] waits quietly. Step in it and you stink and see nothing.' },
  'h.67.poop.touch': { pl: 'Kupa-mina czeka cicho. Kto wdepnie, ten śmierdzi i nic nie widzi.', en: 'The poop mine waits quietly. Step in it and you stink and see nothing.' },
  'h.67.dance.touch': { pl: 'Taniec SIX SEVEN na zawołanie: guzik 67 u góry.', en: 'SIX SEVEN dance on demand: the 67 button at the top.' },
  'h.67.dance': { pl: 'Taniec SIX SEVEN na zawołanie: [{0}].', en: 'SIX SEVEN dance on demand: [{0}].' },
});

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

function playTime(s: number): string {
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}

export function progressScreen(ctx: ScreenCtx): Screen {
  const p = ctx.profile();
  const li = levelInfo(p);
  const cur = rankForLevel(li.level);
  const frame = pageFrame(ctx, { title: t('g.title'), backLabel: t('c.back'), narrator: t('g.narr'), color: 'var(--yellow)', cls: 'ksm-progress' });
  const sec = (label: string, content: HTMLElement, cls = ''): HTMLElement => h('section', { class: 'ksm-sec ' + cls }, h('span', { class: 'ksm-label', text: label }), content);

  const ladder = h('div', { class: 'ksm-card ksm-ladder', attrs: { 'aria-label': t('g.ladder') } });
  for (const r of RANKS.slice().reverse()) {
    const state = r === cur ? 'is-current' : li.level >= r.minLevel ? 'is-done' : 'is-future';
    ladder.append(
      h(
        'div',
        { class: 'ksm-rank ' + state },
        svg(medalSvg(hex(r.color), r.badge, isDark(r.color))),
        h('span', { class: 'ksm-rank-name', text: tr(r.name) }),
        r === cur ? h('span', { class: 'ksm-rank-you', text: t('g.you') }) : h('span', { class: 'ksm-rank-lvl', text: t('c.lvl', r.minLevel) }),
      ),
    );
  }

  const track = h('div', { class: 'ksm-track' });
  const upcoming = UNLOCKS.filter((u) => u.level > li.level).slice(0, 6);
  for (const u of upcoming) {
    track.append(
      h('div', { class: 'ksm-card ksm-unlock' }, h('span', { class: 'ksm-unlock-lvl', text: t('c.lvl', u.level) }), h('span', { class: 'ksm-unlock-name', text: tr(u.name) }), h('span', { class: 'ksm-unlock-kind', text: t('g.kind.' + u.kind) })),
    );
  }
  if (!upcoming.length) track.append(h('p', { class: 'ksm-book ksm-track-none', text: t('g.next.none') }));

  const st = p.stats;
  const tiles: [string, string, string?][] = [
    [(st.kills / Math.max(1, st.deaths)).toFixed(2), t('g.kd')],
    [fmtInt(st.kills), t('g.kills')],
    [fmtInt(st.headshots), t('g.hs')],
    [String(st.bestStreak), t('g.streak')],
    [String(st.true67), 'TRUE SIX SEVEN', STAR],
    [fmtInt(st.poopKills), t('g.poop'), POOP],
    [fmtInt(st.meleeKills), t('g.cuc'), CUCUMBER],
    [fmtInt(st.fishKills), t('g.fish'), FISH],
    [`${st.wins} / ${st.matches}`, t('g.wins')],
    [playTime(st.playS), t('g.time')],
  ];
  const tileGrid = h('div', { class: 'ksm-tiles' });
  for (const [val, label, ico] of tiles) tileGrid.append(h('div', { class: 'ksm-card ksm-tile' }, ico ? svg(ico) : null, h('b', { text: val }), h('span', { text: label })));

  const maxKills = Math.max(1, ...CLASS_IDS.map((c) => p.classKills[c] ?? 0));
  const mastery = h('div', { class: 'ksm-mastery' });
  for (const id of CLASS_IDS) {
    const k = p.classKills[id] ?? 0;
    mastery.append(
      h(
        'div',
        { class: 'ksm-mrow' },
        svg(classHead(id)),
        h('span', { class: 'ksm-mrow-name', text: tr(CLASSES[id].name) }),
        h('span', { class: 'ksm-stat-bar' }, h('i', { style: `width:${((k / maxKills) * 100).toFixed(0)}%;background:${hex(CLASSES[id].colors.outfit)}` })),
        h('b', { text: fmtInt(k) }),
      ),
    );
  }

  add(
    frame.body,
    h('div', { class: 'ksm-prog-left' }, playerCard(ctx, false), ladder),
    h('div', { class: 'ksm-prog-right' }, sec(t('g.next'), track), sec(t('g.stats'), tileGrid), sec(t('g.mastery'), mastery, 'ksm-sec-grow')),
  );
  return { el: frame.el };
}

// ---------------------------------------------------------------------------
// Leaderboards
// ---------------------------------------------------------------------------

type SortKey = 'score' | 'kills' | 'wins' | 'kd';
interface Row {
  name: string;
  bot: boolean;
  me: boolean;
  level: number;
  kills: number;
  deaths: number;
  wins: number;
  matches: number;
  score: number;
}
const kd = (r: Row): number => r.kills / Math.max(1, r.deaths);
const PODIUM = ['#ffd23f', '#d5dbe3', '#dd9a63'];

export function leaderboardScreen(ctx: ScreenCtx): Screen {
  const { deps } = ctx;
  const mem = ctx.mem as { tab?: 'local' | 'online'; sort?: SortKey };
  let tab = mem.tab ?? 'local';
  let sort: SortKey = mem.sort ?? 'score';
  let disposed = false;
  let online: Row[] | null = null;
  let loading = false;
  let failed = false;

  const frame = pageFrame(ctx, { title: t('r.title'), backLabel: t('c.back'), narrator: t('r.narr'), color: 'var(--green)', cls: 'ksm-lb' });
  const panel = h('div', { class: 'ksm-tabpanel ksm-lb-panel' });

  const localRows = (): Row[] => {
    const p = ctx.profile();
    return Object.values(p.local).map((r) => ({ ...r, me: !r.bot && r.name === p.name, level: !r.bot && r.name === p.name ? ctx.level() : 0 }));
  };

  const load = (): void => {
    loading = true;
    failed = false;
    paint();
    const p = ctx.profile();
    deps.fetchLeaderboard(rememberedServer(p.lastServer) || defaultServerUrl()).then(
      (list) => {
        if (disposed) return;
        loading = false;
        online = list.map((e) => ({ name: e.name, bot: false, me: e.profileId === p.profileId, level: e.level, kills: e.kills, deaths: e.deaths, wins: e.wins, matches: e.matches, score: e.score }));
        paint();
      },
      () => {
        if (disposed) return;
        loading = false;
        failed = true;
        paint();
      },
    );
  };

  function paint(): void {
    clear(panel);
    if (tab === 'online' && loading) {
      panel.append(statePanel(classHead('wasik'), t('r.loading'), t('r.loading.sub'), pawLoader()));
      return;
    }
    if (tab === 'online' && failed) {
      panel.append(statePanel(sadCat(), t('r.err'), t('r.err.sub'), btn(t('c.retry'), { color: 'var(--yellow)', cls: 'ksm-btn-sm', icon: svg(REFRESH, 'ksm-ico'), onClick: load })));
      return;
    }
    const rows = tab === 'local' ? localRows() : (online ?? []);
    if (!rows.length) {
      panel.append(statePanel(classHead('babel', 'wow'), t('r.empty'), t(tab === 'local' ? 'r.empty.local' : 'r.empty.online')));
      return;
    }
    const val = (r: Row): number => (sort === 'kd' ? kd(r) : r[sort]);
    rows.sort((a, b) => val(b) - val(a) || b.score - a.score || a.name.localeCompare(b.name));
    const cell = (text: string, cls = ''): HTMLElement => h('span', { class: cls, text });
    const head = h('div', { class: 'ksm-lb-row ksm-lb-headrow' }, cell('#'), cell(t('r.cat'), 'ksm-lb-name'), cell(t('r.lvl')), cell(t('r.kills')), cell(t('r.deaths')), cell(t('r.kd')), cell(t('r.wins')), cell(t('r.matches')), cell(t('r.score')));
    const list = h('div', { class: 'ksm-lb-rows ksm-scroll' });
    rows.forEach((r, i) => {
      const place = i < 3 ? h('span', { class: 'ksm-lb-place' }, svg(medalSvg(PODIUM[i], String(i + 1)))) : cell(String(i + 1), 'ksm-lb-place');
      list.append(
        h(
          'div',
          { class: 'ksm-lb-row' + (r.me ? ' is-me' : '') + (i < 3 ? ' is-top' : '') },
          place,
          h('span', { class: 'ksm-lb-name' }, h('b', { text: r.name }), r.bot ? h('i', { class: 'ksm-bot-tag', text: t('r.bot') }) : null, r.me ? h('i', { class: 'ksm-bot-tag ksm-me-tag', text: t('g.you') }) : null),
          cell(r.level ? String(r.level) : '-'),
          cell(fmtInt(r.kills)),
          cell(fmtInt(r.deaths)),
          cell(kd(r).toFixed(2)),
          cell(fmtInt(r.wins)),
          cell(fmtInt(r.matches)),
          cell(fmtInt(r.score), 'ksm-lb-score'),
        ),
      );
    });
    add(panel, head, list);
  }

  const bar = tabBar(
    [
      { id: 'local', label: t('r.local'), color: 'var(--yellow)' },
      { id: 'online', label: t('r.online'), color: 'var(--teal)' },
    ],
    tab,
    (id) => {
      tab = id as 'local' | 'online';
      mem.tab = tab;
      if (tab === 'online' && !online && !loading) load();
      else paint();
    },
  );
  const sortSeg = segmented<SortKey>(
    (['score', 'kills', 'wins', 'kd'] as SortKey[]).map((k) => ({ value: k, label: t('r.' + k), color: 'var(--green)' })),
    sort,
    (v) => {
      sort = v;
      mem.sort = v;
      paint();
    },
    'ksm-lb-seg',
  );
  add(frame.body, h('div', { class: 'ksm-lb-top' }, bar, h('div', { class: 'ksm-lb-sort' }, h('span', { class: 'ksm-label', text: t('r.sort') }), sortSeg)), panel);
  if (tab === 'online') load();
  else paint();

  return {
    el: frame.el,
    dispose() {
      disposed = true;
    },
  };
}

// ---------------------------------------------------------------------------
// How to play
// ---------------------------------------------------------------------------

const KEY_ROWS: ActionId[][] = [['forward', 'left', 'back', 'right'], ['jump'], ['crouch'], ['sprint'], ['walk'], ['fire'], ['alt'], ['reload'], ['ability'], ['emote67'], ['emoteWheel'], ['scoreboard'], ['camera']];
/** Phone version of the key list: [what you touch, what it does]. */
const TOUCH_ROWS: [L10n, L10n][] = [
  [{ pl: 'Lewy kciuk', en: 'Left thumb' }, { pl: 'Chodzenie. Daleko do przodu = sprint', en: 'Walking. Far forwards = sprint' }],
  [{ pl: 'Prawy kciuk', en: 'Right thumb' }, { pl: 'Rozglądanie się i celowanie', en: 'Looking around and aiming' }],
  [{ pl: 'Duży guzik', en: 'Big button' }, { pl: 'Strzał. Przeciągnij, żeby celować', en: 'Fire. Drag it to aim' }],
  [{ pl: 'Małe guziki', en: 'Small buttons' }, { pl: 'Celowanie, skok, kucanie, przeładowanie', en: 'Aim, jump, crouch, reload' }],
  [{ pl: 'Okrągła ikonka', en: 'Round icon' }, { pl: 'Kocia zdolność', en: 'Cat ability' }],
  [{ pl: 'Pasek na dole', en: 'Bottom strip' }, { pl: 'Zmiana broni', en: 'Switching weapons' }],
  [{ pl: 'Góra po lewej', en: 'Top left' }, { pl: 'Pauza, tabela, czat, tańce, kamera, 67', en: 'Pause, scores, chat, dances, camera, 67' }],
];
const TOUCH_WALK: L10n[] = [
  { pl: 'To jest kotek. Lewy kciuk prowadzi kotka. Połóż go po lewej stronie, a drążek sam wyrośnie.', en: 'This is a kitty. The left thumb walks the kitty. Put it on the left side and a joystick grows there.' },
  { pl: 'Popchnij leciutko, a kotek idzie na paluszkach. Popchnij daleko do przodu, aż do strzałek, a kotek sprintuje.', en: 'Push gently and the kitty walks on tiptoe. Push far forwards, up to the arrows, and the kitty sprints.' },
  { pl: 'Prawy kciuk kręci główką. Przeciągaj po ekranie, gdzie chcesz.', en: 'The right thumb turns the head. Drag anywhere on the screen.' },
  { pl: 'Duży guzik robi pif-paf. Trzymaj go i przeciągaj, a kotek strzela i celuje naraz.', en: 'The big button goes pew-pew. Hold it and drag, and the kitty shoots and aims at once.' },
  { pl: 'Obok jest skok, kucanie (stuknij raz, stuknij drugi raz) i przeładowanie. Kto nie przeładowuje, robi klik.', en: 'Next to it are jump, crouch (tap on, tap off) and reload. A kitty who does not reload goes click.' },
  { pl: 'Guzik z lupą celuje. Stuknij raz, stuknij drugi raz. Chodzisz wolniej, trafiasz lepiej.', en: 'The magnifier button aims. Tap on, tap off. You walk slower and hit better.' },
  { pl: 'Okrągła ikonka to kocia zdolność. Stuknij. Sama się nie stuknie.', en: 'The round icon is your cat ability. Tap it. It will not tap itself.' },
  { pl: 'Na dole leżą zabawki: broń, Psik, Ogórek, Śledź i Kupa-Mina. Stuknij tę, którą chcesz. Śledź leci od razu, a broń sama wraca.', en: 'Your toys lie at the bottom: main weapon, Squirt, Cucumber, Herring and Poop Mine. Tap the one you want. The herring flies at once and the gun comes back.' },
  { pl: 'Pierwsze strzały lecą prosto. Potem broń ucieka w górę. Ciągnij kciuk w dół.', en: 'The first shots fly straight. Then the gun climbs. Pull your thumb down.' },
  { pl: 'Kto biega i skacze, ten trafia w ścianę. Kto stoi, ten trafia w nosek.', en: 'Run and jump, and you hit the wall. Stand still, and you hit the nose.' },
  { pl: 'U góry po lewej: pauza, tabela, czat, koło tańców, kamera i taniec 67. Bądź miłym kotkiem.', en: 'Top left: pause, scoreboard, chat, dance wheel, camera and the 67 dance. Be a nice kitty.' },
];

/** The same book for thumbs: page 1 is new, the other pages only lose their key names. */
function touchPages(): typeof HOWTO_PAGES {
  const line = (l: L10n): L10n => {
    if (/klawiszem M/.test(l.pl)) return { pl: 'Kotka zmieniasz w pauzie. Nowy kotek przychodzi po następnej drzemce.', en: 'Change your cat in the pause menu. The new kitty arrives after your next nap.' };
    if (/^T to taniec/.test(l.pl)) return { pl: 'Guzik 67 to taniec na życzenie. Obok jest koło tańców. Tańcz ostrożnie.', en: 'The 67 button is a dance on demand. The dance wheel is next to it. Dance carefully.' };
    const cut = (s: string, ability: string): string => s.replace(/ \([A-Z]\)/, '').replace(/ F (zamienia|swaps)[^.]*\./, '').replace(/ E: /, ` ${ability}: `);
    return { pl: cut(l.pl, 'Zdolność'), en: cut(l.en, 'Ability') };
  };
  return HOWTO_PAGES.map((p, i) => ({ title: p.title, lines: i === 0 ? TOUCH_WALK : p.lines.map(line) }));
}

const PICKUP_ART: Record<PickupKind, string> = { milk: MILK, tuna: TUNA, cream: CREAM, kibble: KIBBLE, armor: ARMOR, catnip: CATNIP, catnip67: CATNIP, chonk: TREAT, tecza: RAINBOW };
const LINE_COLORS = ['var(--red)', 'var(--blue)', 'var(--green)', 'var(--purple)', 'var(--orange)', 'var(--teal)'];

export function howtoScreen(ctx: ScreenCtx): Screen {
  const mem = ctx.mem as { page?: number };
  const pages = isTouch ? touchPages() : HOWTO_PAGES;
  const count = Math.max(1, pages.length);
  let page = clamp(mem.page ?? 0, 0, count - 1);
  const b = ctx.deps.getSettings().bindings;
  const key = (a: ActionId): string => keyName(b[a]?.[0]);
  const kbd = (a: ActionId): HTMLElement => h('kbd', { class: 'ksm-kbd', text: key(a) });

  const frame = pageFrame(ctx, { title: t('h.title'), backLabel: ctx.overlay ? t('c.done') : t('c.back'), color: 'var(--teal)', cls: 'ksm-howto' });
  const left = h('div', { class: 'ksm-hpage ksm-hpage-left' });
  const right = h('div', { class: 'ksm-hpage ksm-hpage-right' });
  const dots = h('div', { class: 'ksm-dots' });
  const nav = h('div', { class: 'ksm-howto-nav' });

  const art = (i: number): HTMLElement => {
    if (i === 0) {
      const grid = h('div', { class: 'ksm-keys' });
      if (isTouch) {
        for (const [what, does] of TOUCH_ROWS) grid.append(h('div', { class: 'ksm-keyrow' }, h('span', { class: 'ksm-keyrow-caps' }, h('kbd', { class: 'ksm-kbd', text: tr(what) })), h('span', { text: tr(does) })));
        return h('div', { class: 'ksm-hart' }, grid);
      }
      for (const row of KEY_ROWS) {
        const caps = h('span', { class: 'ksm-keyrow-caps' });
        row.forEach((a) => caps.append(kbd(a)));
        grid.append(h('div', { class: 'ksm-keyrow' }, caps, h('span', { text: row.length > 1 ? t('h.move') : actionName(row[0]) })));
      }
      return h('div', { class: 'ksm-hart' }, grid, h('p', { class: 'ksm-book ksm-hart-note', text: t('h.keys.h') }));
    }
    if (i === 1) {
      const grid = h('div', { class: 'ksm-hclasses' });
      for (const id of CLASS_IDS) {
        const c = CLASSES[id];
        grid.append(h('div', { class: 'ksm-hclass', style: `--c:${hex(c.colors.outfit)}` }, svg(classHead(id)), h('span', null, h('b', { text: tr(c.name) }), h('small', { text: tr(c.role) }))));
      }
      return h('div', { class: 'ksm-hart' }, grid);
    }
    if (i === 2) {
      const grid = h('div', { class: 'ksm-hpicks' });
      for (const k of Object.keys(PICKUP_INFO) as PickupKind[]) {
        const doodle = svg(PICKUP_ART[k]);
        if (k === 'catnip67') doodle.style.setProperty('--leaf', '#ff4fd8');
        grid.append(h('div', { class: 'ksm-hpick' }, doodle, h('b', { text: tr(PICKUP_INFO[k].name) }), h('small', { text: t('h.pk.' + k) })));
      }
      return h('div', { class: 'ksm-hart' }, grid);
    }
    return h(
      'div',
      { class: 'ksm-hart ksm-h67' },
      h('div', { class: 'ksm-h67-big', text: 'SIX SEVEN!' }),
      h('p', { class: 'ksm-h67-quote', text: t('h.67.quote') }),
      h('div', { class: 'ksm-h67-row' }, svg(STAR), h('p', { class: 'ksm-book', text: t('h.67.true') })),
      h('div', { class: 'ksm-h67-row' }, svg(POOP), h('p', { class: 'ksm-book', text: isTouch ? t('h.67.poop.touch') : t('h.67.poop', key('slot5')) })),
      h('div', { class: 'ksm-h67-row' }, svg(classHead(ctx.profile().classId, 'cool')), h('p', { class: 'ksm-book', text: isTouch ? t('h.67.dance.touch') : t('h.67.dance', key('emote67')) })),
    );
  };

  const paint = (): void => {
    const pg = pages[page];
    clear(left);
    clear(right);
    clear(dots);
    clear(nav);
    const lines = h('ul', { class: 'ksm-hlines ksm-scroll' });
    (pg?.lines ?? []).forEach((l, i) => {
      const paw = svg(PAW);
      paw.style.color = LINE_COLORS[i % LINE_COLORS.length];
      lines.append(h('li', null, paw, h('span', { text: tr(l) })));
    });
    add(left, h('h2', { class: 'ksm-htitle', text: pg ? tr(pg.title) : t('h.title') }), lines, h('span', { class: 'ksm-hpageno', text: String(page * 2 + 1) }));
    add(right, art(Math.min(page, 3)), h('span', { class: 'ksm-hpageno', text: String(page * 2 + 2) }));
    for (let i = 0; i < count; i++) {
      const d = h('button', { class: 'ksm-dot', attrs: { type: 'button', 'aria-label': t('h.page', i + 1, count), 'aria-current': String(i === page) }, data: { snd: 'ui_page' } });
      d.addEventListener('click', () => turn(i));
      dots.append(d);
    }
    const prev = btn(t('h.prev'), { cls: 'ksm-btn-sm', color: 'var(--paper)', snd: 'ui_page', icon: svg(ARROW_LEFT, 'ksm-ico'), onClick: () => turn(page - 1) });
    prev.disabled = page === 0;
    const last = page === count - 1;
    const next = btn(last ? t('h.ok') : t('h.next'), { cls: last ? '' : 'ksm-btn-sm', color: last ? 'var(--green)' : 'var(--yellow)', snd: last ? 'ui_click' : 'ui_page', onClick: () => (last ? ctx.back() : turn(page + 1)) });
    if (!last) next.append(svg(ARROW_RIGHT, 'ksm-ico'));
    add(nav, prev, dots, next);
  };
  const book = h('div', { class: 'ksm-howto-book' }, left, right);
  const turn = (to: number): void => {
    const next = clamp(to, 0, count - 1);
    if (next === page) return;
    book.classList.remove('is-fwd', 'is-back');
    void book.offsetWidth;
    book.classList.add(next > page ? 'is-fwd' : 'is-back');
    page = next;
    mem.page = page;
    paint();
  };
  paint();
  add(frame.body, book, nav);

  return {
    el: frame.el,
    onKey(e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return false;
      const to = page + (e.key === 'ArrowRight' ? 1 : -1);
      if (to >= 0 && to < count) ctx.deps.audio.play('ui_page');
      turn(to);
      return true;
    },
  };
}
