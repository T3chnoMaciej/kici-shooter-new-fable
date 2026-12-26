/** Kici-Shooter 67 - "Broń" tab of the cats screen: the level of the kitty's guns, what they can do now, attachments. */
import { CLASSES, WEAPONS } from '../../../shared/defs';
import { GUN_SLOTS, GUN_TRACKS, MAX_GUN_LEVEL, gunLevel, gunSheet, kitOf, toggleMod, tunedWeapon } from '../../../shared/gunsmith';
import type { WeaponId } from '../../../shared/types';
import { registerStrings, t, tr } from '../../i18n';
import { WEAPON_ICONS } from '../hud/icons';
import { CHECK, PADLOCK, add, clamp, h, segmented, svg, type ScreenCtx } from './common';

registerStrings({
  'gun.level': { pl: 'Poziom {0}', en: 'Level {0}' },
  'gun.max': { pl: 'Poziom {0} - MAX', en: 'Level {0} - MAX' },
  'gun.xp': { pl: '{0} / {1} XP', en: '{0} / {1} XP' },
  'gun.hint': { pl: 'Zabawka rośnie, kiedy się nią bawisz: za fragi, strzały w głowę i trafienia. Każdy poziom to mniejszy rozrzut i odrzut.', en: 'A toy grows when you play with it: frags, headshots and hits. Every level means less spread and recoil.' },
  'gun.hint.match': { pl: 'Nowe dodatki działają od następnego odrodzenia.', en: 'New attachments work from the next respawn.' },
  'gun.next': { pl: 'Na poziomie {0}: {1}', en: 'At level {0}: {1}' },
  'gun.next.steady': { pl: 'Na następnym poziomie: jeszcze celniej', en: 'At the next level: steadier still' },
  'gun.done': { pl: 'Ta zabawka umie już wszystko.', en: 'This toy knows everything by now.' },
  'gun.s.still': { pl: 'Rozrzut', en: 'Spread' },
  'gun.s.run': { pl: 'W biegu', en: 'Running' },
  'gun.s.climb': { pl: 'Odrzut', en: 'Recoil' },
  'gun.s.clip': { pl: 'Magazynek', en: 'Magazine' },
  'gun.s.reload': { pl: 'Ładowanie', en: 'Reload' },
  'gun.locked': { pl: 'Odblokujesz na poziomie {0} tej broni', en: "Unlocks at this gun's level {0}" },
  'gun.pick': { pl: 'Wybór broni', en: 'Pick a gun' },
});

/** Fills `panel`; `changed` saves the profile and repaints. */
export function paintGuns(ctx: ScreenCtx, panel: HTMLElement, mem: { gun?: number }, changed: () => void): void {
  const p = ctx.profile();
  const loadout = CLASSES[p.classId].loadout;
  const guns: WeaponId[] = [loadout[0], loadout[1]];
  const id = guns[mem.gun ?? 0] ?? guns[0];
  const lv = gunLevel(p.guns[id] ?? 0);
  const track = GUN_TRACKS[id] ?? [];
  const max = lv.level >= MAX_GUN_LEVEL;
  const next = track.find((u) => u.level > lv.level);

  const now = gunSheet(tunedWeapon(id, kitOf(p, id)));
  const was = gunSheet(WEAPONS[id]);
  /** Fuller bar = better; the factory gun sits at the notch. */
  const stat = (label: string, better: number, val: string): HTMLElement =>
    h(
      'div',
      { class: 'ksm-stat ksm-gunstat' + (better > 1.004 ? ' is-up' : '') },
      h('span', { class: 'ksm-stat-label', text: label }),
      h('span', { class: 'ksm-stat-bar' }, h('i', { style: `width:${(clamp(0.4 * better, 0.04, 1) * 100).toFixed(1)}%` })),
      h('b', { text: val }),
    );
  const less = (a: number, b: number): number => (b > 0 ? a / b : 1);
  const degs = (x: number): string => x.toFixed(1) + '°';

  const mods = h('div', { class: 'ksm-items ksm-gunmods' });
  for (const u of track) {
    const locked = u.level > lv.level;
    const on = !locked && (p.gear[id] ?? []).includes(u.mod.id);
    const slot = GUN_SLOTS.find((s) => s.id === u.mod.slot);
    const b = h(
      'button',
      { class: 'ksm-item ksm-gunmod' + (locked ? ' is-locked' : ''), attrs: { type: 'button', 'aria-checked': String(on), role: 'checkbox', 'aria-disabled': String(locked) } },
      h('small', { class: 'ksm-gunmod-slot', text: slot ? tr(slot.name) : '' }),
      h('span', { class: 'ksm-item-name', text: tr(u.mod.name) }),
      h('span', { class: 'ksm-gunmod-desc', text: tr(u.mod.desc) }),
      locked ? h('span', { class: 'ksm-item-lock' }, svg(PADLOCK), h('small', { text: t('c.lvl', u.level) })) : null,
      on ? svg(CHECK, 'ksm-item-check') : null,
    );
    if (locked) {
      b.dataset.snd = 'ui_error';
      b.title = t('gun.locked', u.level);
    }
    b.addEventListener('click', () => {
      if (locked) {
        b.classList.remove('is-wiggle');
        void b.offsetWidth;
        b.classList.add('is-wiggle');
        return;
      }
      toggleMod(p, id, u.mod.id);
      changed();
    });
    mods.append(b);
  }

  const icon = h('span', { class: 'ksm-gun-ico' });
  icon.innerHTML = WEAPON_ICONS[id];
  add(
    panel,
    h(
      'div',
      { class: 'ksm-gun' },
      segmented<number>(
        guns.map((g, i) => ({ value: i, label: tr(WEAPONS[g].name), color: 'var(--orange)' })),
        guns.indexOf(id),
        (i) => {
          mem.gun = i;
          changed();
        },
      ),
      h(
        'div',
        { class: 'ksm-gun-head' },
        icon,
        h(
          'div',
          { class: 'ksm-gun-lvl' },
          h('b', { text: t(max ? 'gun.max' : 'gun.level', lv.level) }),
          h('span', { class: 'ksm-stat-bar' }, h('i', { style: `width:${max ? 100 : Math.round((lv.into / lv.need) * 100)}%;background:var(--yellow)` })),
          h('small', { text: max ? t('gun.done') : t('gun.xp', lv.into, lv.need) + ' · ' + (next ? t('gun.next', next.level, tr(next.mod.name)) : t('gun.next.steady')) }),
        ),
      ),
      h(
        'div',
        { class: 'ksm-stats' },
        stat(t('gun.s.still'), less(was.still, now.still), degs(now.still)),
        stat(t('gun.s.run'), less(was.run, now.run), degs(now.run)),
        stat(t('gun.s.climb'), less(was.climb, now.climb), degs(now.climb)),
        stat(t('gun.s.clip'), now.clip / was.clip, String(now.clip)),
        stat(t('gun.s.reload'), less(was.reloadS, now.reloadS), now.reloadS.toFixed(1) + ' s'),
      ),
      mods,
      h('p', { class: 'ksm-items-hint ksm-book', text: t('gun.hint') + (ctx.overlay ? ' ' + t('gun.hint.match') : '') }),
    ),
  );
}
