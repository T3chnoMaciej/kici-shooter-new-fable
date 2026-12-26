/** Kici-Shooter 67 - cats: class picker, live 3D preview and cosmetics (hats, weapon skins, titles, emote wheel). */
import { CLASSES, CLASS_IDS, WEAPONS } from '../../../shared/defs';
import { EMOTE_NAMES, HAT_NAMES, SKIN_NAMES, TITLES, UNLOCKS, isUnlocked, type UnlockKind } from '../../../shared/progression';
import { EMOTES, type ClassId, type EmoteId, type HatId, type SkinId } from '../../../shared/types';
import { DISHES, isEventItem, xmasActive } from '../../../shared/xmas';
import { registerStrings, t, tr } from '../../i18n';
import { isTouch } from '../../platform';
import { CHECK, PADLOCK, PAW, STAR, STAR_EMPTY, add, classHead, clamp, clear, h, hex, mountPreview, pageFrame, svg, tabBar, type Screen, type ScreenCtx } from './common';
import { paintGuns } from './guns';
import { keyName } from './keys';
import { select } from './play';
import { BAUBLE, bombkiText, dishFor, wantDish } from './xmas';

registerStrings({
  'k.title': { pl: 'Koty', en: 'Cats' },
  'k.narr': { pl: 'Tu mieszka siedem kotków. Każdy kotek ma swoją zabawkę. Zabawki są groźne.', en: 'Seven kitties live here. Each kitty has a toy. The toys are dangerous.' },
  'k.narr.match': { pl: 'Nowy kotek wejdzie po odrodzeniu. Świeżo odrodzony wchodzi od razu.', en: 'The new kitty joins after your next respawn. Right after a respawn it joins at once.' },
  'k.tab.cat': { pl: 'Kotek', en: 'Kitty' },
  'k.tab.guns': { pl: 'Broń', en: 'Guns' },
  'k.tab.hats': { pl: 'Czapki', en: 'Hats' },
  'k.tab.skins': { pl: 'Skórki', en: 'Skins' },
  'k.tab.titles': { pl: 'Tytuły', en: 'Titles' },
  'k.tab.wheel': { pl: 'Tańce', en: 'Emotes' },
  'k.diff': { pl: 'Trudność', en: 'Difficulty' },
  'k.hp': { pl: 'Zdrowie', en: 'Health' },
  'k.armor': { pl: 'Karton', en: 'Armor' },
  'k.speed': { pl: 'Szybkość', en: 'Speed' },
  'k.weapon': { pl: 'Ulubiona zabawka', en: 'Favourite toy' },
  'k.ability': { pl: 'Kocia zdolność [{0}] - co {1} s', en: 'Cat ability [{0}] - every {1} s' },
  'k.ability.touch': { pl: 'Kocia zdolność - co {0} s', en: 'Cat ability - every {0} s' },
  'k.passive': { pl: 'Zawsze', en: 'Always' },
  'k.locked': { pl: 'Odblokujesz na poziomie {0}', en: 'Unlocks at level {0}' },
  'k.xmas': { pl: 'Kocia Wigilia: {0} ({1})', en: 'Kitty Christmas Eve: {0} ({1})' },
  'k.notitle': { pl: 'Bez tytułu', en: 'No title' },
  'k.preview': { pl: 'Podgląd tańca', en: 'Emote preview' },
  'k.emote.none': { pl: 'Stoi grzecznie', en: 'Standing nicely' },
  'k.hats.h': { pl: 'Kotek w czapce jest kotkiem w czapce.', en: 'A kitty in a hat is a kitty in a hat.' },
  'k.skins.h': { pl: 'Skórka nie zmienia obrażeń. Zmienia wszystko inne.', en: 'A skin does not change the damage. It changes everything else.' },
  'k.titles.h': { pl: 'Tytuł widać w tabeli. Inne koty zazdroszczą.', en: 'The title shows on the scoreboard. Other cats get jealous.' },
  'k.wheel.h': { pl: 'Przytrzymaj [{0}], żeby otworzyć koło. Kliknij pole, potem wybierz taniec.', en: 'Hold [{0}] to open the wheel. Click a slot, then pick an emote.' },
  'k.wheel.h.touch': { pl: 'W grze koło otwiera guzik z tańcem. Stuknij pole, potem wybierz taniec.', en: 'In the game the dance button opens the wheel. Tap a slot, then pick an emote.' },
  'k.wheel.pick': { pl: 'Pole {0} tańczy:', en: 'Slot {0} dances:' },
});

type TabId = 'cat' | 'guns' | 'hats' | 'skins' | 'titles' | 'wheel';

const SKIN_SWATCH: Record<SkinId, string> = {
  default: 'linear-gradient(135deg, #8f9bb3, #5a5066)',
  pastel: 'linear-gradient(135deg, #ffb3d1, #b3e5ff 50%, #fff3b0)',
  cardboard: 'repeating-linear-gradient(90deg, #c9a26b 0 6px, #b98d57 6px 8px)',
  gold: 'linear-gradient(135deg, #fff3b0, #ffc93c 45%, #d99a1c)',
  rainbow: 'linear-gradient(90deg, #e8413c, #ff8a3c, #ffd23f, #59c46b, #4c8fe6, #8b62d9)',
  piernik: 'radial-gradient(circle at 50% 50%, #fff 0 22%, transparent 24%) 0 0 / 12px 100%, linear-gradient(#c98046, #a5622f)',
  lampki:
    'radial-gradient(circle at 6px 50%, #e8413c 0 3px, transparent 4px) 0 0 / 40px 100%, radial-gradient(circle at 16px 50%, #ffd23f 0 3px, transparent 4px) 0 0 / 40px 100%, radial-gradient(circle at 26px 50%, #7fe08f 0 3px, transparent 4px) 0 0 / 40px 100%, radial-gradient(circle at 36px 50%, #7fc4ff 0 3px, transparent 4px) 0 0 / 40px 100%, #1f5a40',
};

const unlockLevel = (kind: UnlockKind, id: string): number => UNLOCKS.find((u) => u.kind === kind && u.id === id)?.level ?? 1;
const byLevel = <T extends string>(kind: UnlockKind, ids: T[]): T[] => ids.slice().sort((a, b) => unlockLevel(kind, a) - unlockLevel(kind, b));

const MAX_HP = Math.max(...CLASS_IDS.map((c) => CLASSES[c].hp));
const MAX_ARMOR = Math.max(1, ...CLASS_IDS.map((c) => CLASSES[c].armor));
const MAX_SPEED = Math.max(...CLASS_IDS.map((c) => CLASSES[c].speed));

export function catsScreen(ctx: ScreenCtx): Screen {
  const { deps } = ctx;
  const mem = ctx.mem as { tab?: TabId; slot?: number; gun?: number };
  const level = ctx.level();
  const prof = ctx.profile;
  let tab: TabId = mem.tab ?? 'cat';
  let emote: EmoteId | '' = '';
  let disposePreview: (() => void) | null = null;
  const save = (): void => deps.saveProfile(prof());
  /** Christmas items: owned forever, waiting on the table during the event (first in the tab), hidden otherwise. */
  const xmas = xmasActive();
  const owned = (kind: UnlockKind, id: string): boolean => prof().extras.includes(`${kind}:${id}`);
  const shelf = <T extends string>(kind: UnlockKind, ids: T[]): T[] => {
    const event = ids.filter((id) => isEventItem(kind, id) && (xmas || owned(kind, id)));
    const normal = byLevel(kind, ids.filter((id) => !isEventItem(kind, id)));
    return xmas ? [...normal.slice(0, 1), ...event, ...normal.slice(1)] : [...normal, ...event];
  };

  const frame = pageFrame(ctx, {
    title: t('k.title'),
    backLabel: ctx.overlay ? t('c.done') : t('c.back'),
    narrator: ctx.overlay ? t('k.narr.match') : t('k.narr'),
    color: 'var(--pink)',
    cls: 'ksm-cats',
  });

  // --- class list ----------------------------------------------------------------
  const classBtns = new Map<ClassId, HTMLButtonElement>();
  const list = h('div', { class: 'ksm-classes', attrs: { role: 'radiogroup', 'aria-label': t('k.title') } });
  for (const id of CLASS_IDS) {
    const c = CLASSES[id];
    const b = h(
      'button',
      { class: 'ksm-classbtn', style: `--c:${hex(c.colors.outfit)}`, attrs: { type: 'button', role: 'radio', 'aria-checked': String(prof().classId === id) } },
      svg(classHead(id)),
      h('span', null, h('b', { text: tr(c.name) }), h('small', { text: tr(c.role) })),
    );
    b.addEventListener('click', () => {
      if (prof().classId === id) return;
      prof().classId = id;
      save();
      classBtns.forEach((x, k) => x.setAttribute('aria-checked', String(k === id)));
      paintPlate();
      if (tab === 'cat' || tab === 'guns') paintPanel(true);
    });
    classBtns.set(id, b);
    list.append(b);
  }

  // --- stage: live preview -------------------------------------------------------
  const canvas = h('canvas', { class: 'ksm-cats-canvas' });
  const plateName = h('b');
  const plateTitle = h('span');
  const view = h('div', { class: 'ksm-cats-view' }, h('div', { class: 'ksm-cats-spot' }), canvas);
  const emoteSel = select<EmoteId | ''>(
    [{ value: '', label: t('k.emote.none') }, ...EMOTES.filter((e) => isUnlocked('emote', e, level)).map((e) => ({ value: e, label: tr(EMOTE_NAMES[e]) }))],
    emote,
    t('k.preview'),
    (v) => {
      emote = v;
    },
  );
  const setEmote = (e: EmoteId): void => {
    emote = e;
    emoteSel.value = e;
    if (emoteSel.value !== e) emoteSel.value = '';
  };
  const paintPlate = (): void => {
    const p = prof();
    const c = CLASSES[p.classId];
    plateName.textContent = tr(c.name);
    const title = TITLES[p.cosmetics.title];
    plateTitle.textContent = title ? tr(title) : '';
    view.style.setProperty('--c', hex(c.colors.outfit));
  };
  const stage = h(
    'div',
    { class: 'ksm-cats-stage' },
    view,
    h('div', { class: 'ksm-cats-plate' }, plateName, plateTitle),
    h('label', { class: 'ksm-cats-emote' }, h('span', { class: 'ksm-label', text: t('k.preview') }), emoteSel),
  );

  // --- side panel ------------------------------------------------------------------
  const panel = h('div', { class: 'ksm-tabpanel ksm-cats-panel ksm-scroll' });

  const paintInfo = (): void => {
    const c = CLASSES[prof().classId];
    const w = WEAPONS[c.loadout[0]];
    const stars = h('span', { class: 'ksm-stars', title: t('k.diff') });
    for (let i = 1; i <= 3; i++) stars.append(svg(i <= c.difficulty ? STAR : STAR_EMPTY));
    const stat = (label: string, frac: number, val: string, color: string): HTMLElement =>
      h(
        'div',
        { class: 'ksm-stat' },
        h('span', { class: 'ksm-stat-label', text: label }),
        h('span', { class: 'ksm-stat-bar' }, h('i', { style: `width:${(clamp(frac, 0.04, 1) * 100).toFixed(0)}%;background:${color}` })),
        h('b', { text: val }),
      );
    const block = (label: string, name: string, desc: string, color: string, cls = ''): HTMLElement =>
      h('div', { class: 'ksm-kblock ' + cls, style: `--c:${color}` }, h('span', { class: 'ksm-label', text: label }), h('b', { text: name }), h('p', { text: desc }));
    const abilityKey = keyName(deps.getSettings().bindings.ability?.[0]);
    add(
      panel,
      h(
        'div',
        { class: 'ksm-kinfo', style: `--c:${hex(c.colors.outfit)}` },
        h('div', { class: 'ksm-kinfo-head' }, h('h2', { text: tr(c.name) }), h('span', { class: 'ksm-role', text: tr(c.role) }), h('span', { class: 'ksm-label ksm-diff', text: t('k.diff') }), stars),
        h('p', { class: 'ksm-kstory', text: tr(c.story) }),
        h('p', { class: 'ksm-kdesc', text: tr(c.desc) }),
        h(
          'div',
          { class: 'ksm-stats' },
          stat(t('k.hp'), c.hp / MAX_HP, String(c.hp), 'var(--red)'),
          stat(t('k.armor'), c.armor / MAX_ARMOR, String(c.armor), 'var(--cardboard)'),
          stat(t('k.speed'), (c.speed - 0.6) / (MAX_SPEED - 0.6), Math.round(c.speed * 100) + '%', 'var(--teal)'),
        ),
        h(
          'div',
          { class: 'ksm-kblocks' },
          block(t('k.weapon'), tr(w.name), tr(w.desc), 'var(--orange)', 'ksm-kblock-wide'),
          block(isTouch ? t('k.ability.touch', c.ability.cooldownS) : t('k.ability', abilityKey, c.ability.cooldownS), tr(c.ability.name), tr(c.ability.desc), 'var(--purple)'),
          block(t('k.passive'), tr(c.passive), '', 'var(--green)', 'ksm-kblock-passive'),
        ),
      ),
    );
  };

  const item = (kind: UnlockKind, id: string, name: string, selected: boolean, pick: () => void, swatch?: string): HTMLButtonElement => {
    const free = kind === 'title' && id === '';
    const need = free ? 1 : unlockLevel(kind, id);
    const event = isEventItem(kind, id);
    const locked = !free && !(event ? owned(kind, id) : isUnlocked(kind, id, level));
    const dish = event ? dishFor(kind, id) : -1;
    const b = h(
      'button',
      { class: 'ksm-item' + (locked ? ' is-locked' : '') + (event ? ' is-xmas' : ''), attrs: { type: 'button', role: 'radio', 'aria-checked': String(selected), 'aria-disabled': String(locked && !event) } },
      swatch ? h('i', { class: 'ksm-item-swatch', style: `background:${swatch}` }) : null,
      h('span', { class: 'ksm-item-name', text: name }),
      locked ? h('span', { class: 'ksm-item-lock' }, svg(event ? BAUBLE : PADLOCK), h('small', { text: event ? bombkiText(DISHES[dish].need) : t('c.lvl', need) })) : null,
      selected && !locked ? svg(CHECK, 'ksm-item-check') : null,
    );
    if (locked) {
      b.dataset.snd = 'ui_error';
      b.title = t('k.locked', need);
    }
    if (locked && event) {
      b.dataset.snd = 'ui_page';
      b.title = t('k.xmas', tr(DISHES[dish].dish), bombkiText(DISHES[dish].need));
    }
    b.addEventListener('click', () => {
      if (locked && event) {
        wantDish(dish);
        ctx.go('xmas');
        return;
      }
      if (locked) {
        b.classList.remove('is-wiggle');
        void b.offsetWidth;
        b.classList.add('is-wiggle');
        return;
      }
      pick();
      save();
      paintPlate();
      paintPanel(false);
    });
    return b;
  };

  const grid = (hint: string, items: HTMLElement[], cls = ''): void => {
    const g = h('div', { class: 'ksm-items ' + cls, attrs: { role: 'radiogroup' } });
    add(g, ...items);
    add(panel, h('p', { class: 'ksm-items-hint ksm-book', text: hint }), g);
  };

  const paintWheel = (): void => {
    const p = prof();
    const slot = clamp(mem.slot ?? 0, 0, 7);
    const ring = h('div', { class: 'ksm-wheel' });
    p.wheel.forEach((em, i) => {
      const b = h(
        'button',
        { class: 'ksm-wheel-slot', style: `--a:${i * 45}deg`, attrs: { type: 'button', 'aria-pressed': String(i === slot) } },
        h('small', { text: String(i + 1) }),
        h('span', { text: tr(EMOTE_NAMES[em] ?? EMOTE_NAMES.sixseven) }),
      );
      b.addEventListener('click', () => {
        mem.slot = i;
        setEmote(em);
        paintPanel(false);
      });
      ring.append(b);
    });
    ring.append(h('div', { class: 'ksm-wheel-hub' }, svg(PAW)));
    const picks = h('div', { class: 'ksm-items ksm-items-emotes', attrs: { role: 'radiogroup' } });
    for (const em of byLevel('emote', [...EMOTES])) {
      picks.append(
        item('emote', em, tr(EMOTE_NAMES[em]), p.wheel[slot] === em, () => {
          p.wheel[slot] = em;
          setEmote(em);
        }),
      );
    }
    add(
      panel,
      h(
        'div',
        { class: 'ksm-wheel-wrap' },
        h('div', { class: 'ksm-wheel-col' }, ring, h('p', { class: 'ksm-items-hint ksm-book', text: isTouch ? t('k.wheel.h.touch') : t('k.wheel.h', keyName(deps.getSettings().bindings.emoteWheel?.[0])) })),
        h('div', { class: 'ksm-wheel-col ksm-wheel-picks' }, h('span', { class: 'ksm-label', text: t('k.wheel.pick', slot + 1) }), picks),
      ),
    );
  };

  function paintPanel(resetScroll: boolean): void {
    const top = panel.scrollTop;
    clear(panel);
    const cos = prof().cosmetics;
    if (tab === 'cat') paintInfo();
    else if (tab === 'guns')
      paintGuns(ctx, panel, mem, () => {
        save();
        paintPanel(false);
      });
    else if (tab === 'hats') {
      grid(
        t('k.hats.h'),
        shelf('hat', Object.keys(HAT_NAMES) as HatId[]).map((id) =>
          item('hat', id, tr(HAT_NAMES[id]), cos.hat === id, () => {
            cos.hat = id;
          }),
        ),
      );
    } else if (tab === 'skins') {
      grid(
        t('k.skins.h'),
        shelf('skin', Object.keys(SKIN_NAMES) as SkinId[]).map((id) =>
          item(
            'skin',
            id,
            tr(SKIN_NAMES[id]),
            cos.skin === id,
            () => {
              cos.skin = id;
            },
            SKIN_SWATCH[id],
          ),
        ),
      );
    } else if (tab === 'titles') {
      grid(
        t('k.titles.h'),
        ['', ...shelf('title', Object.keys(TITLES).filter((k) => k !== ''))].map((id) =>
          item('title', id, id ? tr(TITLES[id]) : t('k.notitle'), cos.title === id, () => {
            cos.title = id;
          }),
        ),
      );
    } else paintWheel();
    panel.scrollTop = resetScroll ? 0 : top;
  }

  const bar = tabBar(
    [
      { id: 'cat', label: t('k.tab.cat'), color: 'var(--pink)' },
      { id: 'guns', label: t('k.tab.guns'), color: 'var(--red)' },
      { id: 'hats', label: t('k.tab.hats'), color: 'var(--yellow)' },
      { id: 'skins', label: t('k.tab.skins'), color: 'var(--orange)' },
      { id: 'titles', label: t('k.tab.titles'), color: 'var(--teal)' },
      { id: 'wheel', label: t('k.tab.wheel'), color: '#c9b3f5' },
    ],
    tab,
    (id) => {
      tab = id as TabId;
      mem.tab = tab;
      paintPanel(true);
    },
  );

  paintPlate();
  paintPanel(true);
  frame.body.append(list, stage, h('div', { class: 'ksm-cats-side' }, bar, panel));

  return {
    el: frame.el,
    mounted() {
      disposePreview = mountPreview(deps, canvas, () => {
        const p = prof();
        return { classId: p.classId, cosmetics: p.cosmetics, emote };
      });
    },
    dispose() {
      disposePreview?.();
      disposePreview = null;
    },
  };
}
