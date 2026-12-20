/** Kici-Shooter 67 - main menu: THE BOOK COVER. */
import './main.css';
import { NAME_MAX_LEN } from '../../../shared/constants';
import { rankForLevel } from '../../../shared/progression';
import { MENU_SUBTITLES, MEME_POPUPS, SERIES_TITLES } from '../../../shared/texts';
import { getLang, registerStrings, setLang, t, tr } from '../../i18n';
import type { Profile } from '../../store';
import { publisherMark, showPublisherSplashOnce } from '../publisher';
import {
  BURST,
  CLOUD,
  CRAYON_ARROW,
  PAW,
  PENCIL,
  SCRIBBLE,
  STAR,
  btn,
  catHead,
  fmtInt,
  h,
  hex,
  isDark,
  levelInfo,
  medalSvg,
  mountPreview,
  randomPick,
  svg,
  type Screen,
  type ScreenCtx,
  type ScreenId,
} from './common';

registerStrings({
  'm.play': { pl: 'Graj', en: 'Play' },
  'm.play.sub': { pl: 'z botami, bez internetu', en: 'with bots, no internet' },
  'm.online': { pl: 'Online', en: 'Online' },
  'm.online.sub': { pl: 'z prawdziwymi kotami', en: 'against real cats' },
  'm.cats': { pl: 'Koty', en: 'Cats' },
  'm.progress': { pl: 'Postępy', en: 'Progress' },
  'm.rank': { pl: 'Ranking', en: 'Ranking' },
  'm.settings': { pl: 'Ustawienia', en: 'Settings' },
  'm.howto': { pl: 'Jak grać', en: 'How to play' },
  'm.quit': { pl: 'Wyjdź', en: 'Quit' },
  'm.age1': { pl: 'Dla dzieci', en: 'For kids' },
  'm.age2': { pl: '2-6', en: '2-6' },
  'm.age3': { pl: 'lat', en: 'years' },
  'm.parents': { pl: 'Dla rodziców, którzy czytali to 1000 razy', en: 'For parents who have read it 1000 times' },
  'm.series': { pl: 'W serii ukazały się także:', en: 'Also in this series:' },
  'm.publisher': { pl: 'Wydawnictwo KUWETA', en: 'LITTER BOX Press' },
  'm.publisher.sub': { pl: 'Strony kartonowe. Odporne na gryzienie.', en: 'Board pages. Bite resistant.' },
  'm.tom': { pl: 'tom', en: 'vol.' },
  'm.price': { pl: '67 zł', en: '67 zł' },
  'm.price.sub': { pl: 'tylko', en: 'only' },
  'm.sold1': { pl: 'Ponad', en: 'Over' },
  'm.sold2': { pl: 'sprzedanych egzemplarzy', en: 'copies sold' },
  'm.level': { pl: 'Poziom {0}', en: 'Level {0}' },
  'm.name.edit': { pl: 'Kliknij, żeby zmienić imię kota', en: 'Click to rename your cat' },
  'm.card.open': { pl: 'Zobacz postępy', en: 'View progress' },
  'm.spine': { pl: 'KICI-SHOOTER 67', en: 'KICI-SHOOTER 67' },
  'm.lang': { pl: 'Język', en: 'Language' },
  'm.plewapol': { pl: 'wydaje', en: 'published by' },
  'm.plewapol.title': { pl: 'Grę wydaje Plewapol Games. Kotek podpisał umowę łapką.', en: 'Published by Plewapol Games. The cat signed the contract with a paw.' },
});

const LOGO = 'Kici-Shooter';
const LOGO_COLORS = ['var(--red)', 'var(--orange)', 'var(--yellow)', 'var(--green)', 'var(--teal)', 'var(--blue)', 'var(--purple)', 'var(--pink)'];
const SERIES_COLORS = ['var(--pink)', 'var(--teal)', 'var(--yellow)', 'var(--green)', 'var(--orange)'];
const DOGE_COLORS = ['#e8413c', '#4c8fe6', '#59c46b', '#8b62d9', '#ff8a3c'];

/** Player card shared by the cover and the progress screen header. */
export function playerCard(ctx: ScreenCtx, editable: boolean): HTMLElement {
  const p = ctx.profile();
  const li = levelInfo(p);
  const rank = rankForLevel(li.level);
  const medal = h('div', { class: 'ksm-pcard-medal' }, svg(medalSvg(hex(rank.color), rank.badge, isDark(rank.color))));
  const input = h('input', {
    class: 'ksm-name-input',
    title: t('m.name.edit'),
    attrs: { type: 'text', maxlength: String(NAME_MAX_LEN), spellcheck: 'false', autocomplete: 'off', 'aria-label': t('m.name.edit') },
  });
  input.value = p.name;
  if (!editable) input.readOnly = true;
  const commit = (): void => {
    const prof = ctx.profile();
    const next = input.value.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX_LEN);
    if (!next) {
      input.value = prof.name;
      return;
    }
    input.value = next;
    if (next === prof.name) return;
    renamePlayer(prof, next);
    ctx.deps.saveProfile(prof);
  };
  input.addEventListener('blur', commit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
  });
  input.addEventListener('click', (e) => e.stopPropagation());
  const xpPct = li.need > 0 ? (li.into / li.need) * 100 : 100;
  const xpText = li.need > 0 ? `${fmtInt(li.into)} / ${fmtInt(li.need)} XP` : 'MAX 67';
  const card = h(
    'div',
    { class: 'ksm-pcard' },
    medal,
    h(
      'div',
      { class: 'ksm-pcard-main' },
      h('div', { class: 'ksm-pcard-name' }, input, editable ? svg(PENCIL, 'ksm-pcard-pencil') : null),
      h('div', { class: 'ksm-pcard-rank' }, h('b', { text: t('m.level', li.level) }), h('span', { text: tr(rank.name) })),
      h('div', { class: 'ksm-xpbar' }, h('div', { class: 'ksm-xpbar-fill', style: `width:${xpPct.toFixed(1)}%` }), h('span', { class: 'ksm-xpbar-text', text: xpText })),
    ),
  );
  return card;
}

/** Renames the player and keeps the local leaderboard record attached to the new name. */
function renamePlayer(p: Profile, next: string): void {
  const old = p.local[p.name];
  if (old && !old.bot) {
    delete p.local[p.name];
    const clash = p.local[next];
    if (clash && !clash.bot) {
      clash.kills += old.kills;
      clash.deaths += old.deaths;
      clash.wins += old.wins;
      clash.matches += old.matches;
      clash.score += old.score;
    } else {
      p.local[next] = { ...old, name: next };
    }
  }
  p.name = next;
}

export function mainScreen(ctx: ScreenCtx): Screen {
  const { deps } = ctx;
  const p = ctx.profile();
  let disposePreview: (() => void) | null = null;

  // Publisher card: once per page load, on top of the menu while it builds underneath (never awaited).
  showPublisherSplashOnce();

  // --- logo ---------------------------------------------------------------
  const logo = h('h1', { class: 'ksm-logo', attrs: { 'aria-label': 'Kici-Shooter 67' } });
  [...LOGO].forEach((ch, i) => {
    const s = h('span', { class: 'ksm-logo-ch', text: ch, attrs: { 'aria-hidden': 'true' } });
    s.style.setProperty('--c', LOGO_COLORS[i % LOGO_COLORS.length]);
    s.style.setProperty('--rot', `${((i * 37) % 9) - 4}deg`);
    s.style.setProperty('--dy', `${((i * 53) % 5) - 2}`);
    logo.append(s);
  });
  const badge = h('div', { class: 'ksm-logo-67', attrs: { 'aria-hidden': 'true' } }, svg(BURST), h('span', { text: '67' }));
  const subtitle = h('p', { class: 'ksm-subtitle' });
  const doge = [h('span', { class: 'ksm-doge ksm-doge-a' }), h('span', { class: 'ksm-doge ksm-doge-b' })];
  let subIdx = Math.floor(Math.random() * MENU_SUBTITLES.length);
  const paintSub = (): void => {
    const text = tr(MENU_SUBTITLES[subIdx % MENU_SUBTITLES.length]);
    subtitle.textContent = text;
    subtitle.classList.toggle('is-long', text.length > 30);
    subtitle.classList.toggle('is-xlong', text.length > 44);
    subtitle.classList.remove('is-pop');
    void subtitle.offsetWidth;
    subtitle.classList.add('is-pop');
    const words = randomPick(MEME_POPUPS, doge.length);
    doge.forEach((d, i) => {
      d.textContent = words[i] ?? '';
      d.style.color = DOGE_COLORS[Math.floor(Math.random() * DOGE_COLORS.length)];
      d.classList.remove('is-pop');
      void d.offsetWidth;
      d.classList.add('is-pop');
    });
  };
  paintSub();
  const timer = window.setInterval(() => {
    subIdx++;
    paintSub();
  }, 4670);

  // --- navigation -----------------------------------------------------------
  const nav = (id: ScreenId) => (): void => ctx.go(id);
  const big = (label: string, sub: string, color: string, cls: string, fn: () => void): HTMLButtonElement => {
    const b = btn(label, { color, cls: 'ksm-nav-btn ' + cls, onClick: fn });
    b.append(h('span', { class: 'ksm-nav-sub', text: sub }));
    return b;
  };
  const navEl = h(
    'nav',
    { class: 'ksm-nav' },
    big(t('m.play'), t('m.play.sub'), 'var(--red)', 'ksm-nav-play', nav('play')),
    big(t('m.online'), t('m.online.sub'), 'var(--blue)', 'ksm-nav-online', nav('online')),
    h(
      'div',
      { class: 'ksm-nav-grid' },
      btn(t('m.cats'), { color: 'var(--pink)', cls: 'ksm-nav-small', onClick: nav('cats') }),
      btn(t('m.progress'), { color: 'var(--yellow)', cls: 'ksm-nav-small', onClick: nav('progress') }),
      btn(t('m.rank'), { color: 'var(--green)', cls: 'ksm-nav-small', onClick: nav('leaderboard') }),
      btn(t('m.settings'), { color: '#c9b3f5', cls: 'ksm-nav-small', onClick: nav('settings') }),
      btn(t('m.howto'), { color: 'var(--teal)', cls: 'ksm-nav-small', snd: 'ui_page', onClick: nav('howto') }),
      deps.isDesktop && deps.quitApp ? btn(t('m.quit'), { color: 'var(--paper-shade)', cls: 'ksm-nav-small', snd: 'ui_back', onClick: () => deps.quitApp?.() }) : null,
    ),
  );

  // --- hero illustration ------------------------------------------------------
  const canvas = h('canvas', { class: 'ksm-hero-canvas' });
  const hero = h(
    'div',
    { class: 'ksm-hero', attrs: { 'aria-hidden': 'true' } },
    h('div', { class: 'ksm-hero-sun' }, h('div', { class: 'ksm-hero-hill' })),
    svg(CLOUD, 'ksm-hero-cloud ksm-hero-cloud-a'),
    svg(CLOUD, 'ksm-hero-cloud ksm-hero-cloud-b'),
    svg(STAR, 'ksm-hero-star ksm-hero-star-a'),
    svg(STAR, 'ksm-hero-star ksm-hero-star-b'),
    svg(STAR, 'ksm-hero-star ksm-hero-star-c'),
    canvas,
    doge[0],
    doge[1],
    h('div', { class: 'ksm-sold' }, svg(BURST), h('span', { class: 'ksm-sold-text' }, h('small', { text: t('m.sold1') }), h('b', { text: '67' }), h('small', { text: t('m.sold2') }))),
  );

  // --- stickers -------------------------------------------------------------
  const stickers = h(
    'div',
    { class: 'ksm-stickers', attrs: { 'aria-hidden': 'true' } },
    h('div', { class: 'ksm-age' }, h('span', { text: t('m.age1') }), h('b', { text: t('m.age2') }), h('span', { text: t('m.age3') }), svg(SCRIBBLE, 'ksm-age-scribble')),
    h('div', { class: 'ksm-parents' }, svg(CRAYON_ARROW, 'ksm-parents-arrow'), h('span', { text: t('m.parents') })),
    h('div', { class: 'ksm-price' }, svg(BURST), h('span', { class: 'ksm-price-text' }, h('small', { text: t('m.price.sub') }), h('b', { text: t('m.price') }))),
  );

  // --- player card + language -------------------------------------------------
  const langBtn = (l: 'pl' | 'en'): HTMLButtonElement => {
    const b = h('button', { class: 'ksm-lang-btn', text: l.toUpperCase(), attrs: { type: 'button', 'aria-pressed': String(getLang() === l) } });
    b.addEventListener('click', () => {
      if (getLang() === l) return;
      const s = deps.getSettings();
      s.lang = l;
      deps.saveSettings(s);
      deps.onSettingsChanged(s);
      setLang(l);
    });
    return b;
  };
  const card = playerCard(ctx, true);
  card.classList.add('ksm-focusable');
  card.title = t('m.card.open');
  card.addEventListener('click', () => {
    deps.audio.play('ui_click');
    ctx.go('progress');
  });
  const top = h('div', { class: 'ksm-cover-corner' }, h('div', { class: 'ksm-lang', attrs: { role: 'group', 'aria-label': t('m.lang') } }, langBtn('pl'), langBtn('en')), card);

  // --- footer -----------------------------------------------------------------
  const seriesMem = ctx.mem as { series?: number[] };
  if (!seriesMem.series || seriesMem.series.some((i) => i >= SERIES_TITLES.length)) {
    seriesMem.series = randomPick(
      SERIES_TITLES.map((_, i) => i),
      3,
    );
  }
  const series = h('div', { class: 'ksm-series' }, h('span', { class: 'ksm-series-label', text: t('m.series') }));
  const seriesList = h('div', { class: 'ksm-series-list' });
  seriesMem.series.forEach((idx, i) => {
    const mini = h('span', { class: 'ksm-series-cover' }, svg(catHead({ fur: '#fffaf0', fur2: '#fff', ear: '#f4a6b8', eye: '#2a2233' }, i === 1 ? 'cool' : i === 2 ? 'wow' : 'happy')));
    mini.style.setProperty('--c', SERIES_COLORS[(idx + i) % SERIES_COLORS.length]);
    seriesList.append(h('div', { class: 'ksm-series-item' }, mini, h('span', { class: 'ksm-series-title', text: tr(SERIES_TITLES[idx]) })));
  });
  series.append(seriesList);
  const foot = h(
    'footer',
    { class: 'ksm-cover-foot' },
    series,
    h('span', { class: 'ksm-plewapol pwp-chip', title: t('m.plewapol.title') }, h('span', { class: 'pwp-chip-label', text: t('m.plewapol') }), publisherMark('sm')),
    h(
      'div',
      { class: 'ksm-publisher' },
      h('span', { class: 'ksm-publisher-mark' }, svg(PAW)),
      h('span', { class: 'ksm-publisher-text' }, h('b', { text: t('m.publisher') }), h('small', { text: t('m.publisher.sub') })),
      h('span', { class: 'ksm-version', text: 'v67' }),
    ),
  );

  // --- cover ------------------------------------------------------------------
  const spine = h(
    'div',
    { class: 'ksm-spine', attrs: { 'aria-hidden': 'true' } },
    h('div', { class: 'ksm-spine-tom' }, h('small', { text: t('m.tom') }), h('b', { text: '67' })),
    h('div', { class: 'ksm-spine-title', text: t('m.spine') }),
    h('div', { class: 'ksm-spine-paw' }, svg(PAW)),
  );
  const face = h('div', { class: 'ksm-cover-face' }, hero, h('div', { class: 'ksm-cover-title' }, h('div', { class: 'ksm-logo-row' }, logo, badge), subtitle), top, navEl, stickers, foot);
  const el = h('section', { class: 'ksm-screen ksm-main' }, h('div', { class: 'ksm-cover' }, spine, face));

  return {
    el,
    mounted() {
      disposePreview = mountPreview(deps, canvas, () => {
        const prof = ctx.profile();
        return { classId: prof.classId, cosmetics: prof.cosmetics, emote: 'sixseven' };
      });
      void p;
    },
    dispose() {
      window.clearInterval(timer);
      disposePreview?.();
      disposePreview = null;
    },
  };
}
