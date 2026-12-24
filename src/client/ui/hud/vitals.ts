/** Kici-Shooter 67 HUD - vitals (milk bottle HP, cardboard armor) + powerup pills. Bottom left. */
import type { LocalView } from '../../contracts';
import type { ClassId, PowerupId } from '../../../shared/types';
import { CLASSES } from '../../../shared/defs';
import { MAX_OVERHEAL, POWERUP_CHONK_S, POWERUP_MODE67_S, POWERUP_ZOOMIES_S } from '../../../shared/constants';
import { t, tr } from '../../i18n';
import { add, h, ico, type HudCtx } from './dom';
import { ICON_SHIELD, POWERUP_ICONS, SNOW_CAP } from './icons';

const PW_IDS: PowerupId[] = ['zoomies', 'mode67', 'chonk'];
const PW_MAX: Record<PowerupId, number> = { zoomies: POWERUP_ZOOMIES_S, mode67: POWERUP_MODE67_S, chonk: POWERUP_CHONK_S };

export interface Vitals {
  el: HTMLElement;
  update(local: LocalView | null): void;
  relabel(): void;
}

export function createVitals(_ctx: HudCtx): Vitals {
  const el = h('div', 'kh-vitals');

  // powerup pills (stacked above the card)
  const pwRow = h('div', 'kh-pws');
  const pws = PW_IDS.map((id) => {
    const pill = h('div', `kh-pw kh-pw-${id} kh-off`);
    const name = h('span', 'kh-pw-name');
    const sec = h('span', 'kh-pw-sec');
    const bar = h('i', 'kh-pw-bar');
    add(pill, ico(POWERUP_ICONS[id]), name, sec, bar);
    pwRow.appendChild(pill);
    return { id, pill, name, sec, bar, lastSec: -1, lastBar: -1, on: false, max: PW_MAX[id] };
  });

  // the cat picked for the next life
  const next = h('div', 'kh-pw kh-next kh-off');
  let lastNext: ClassId | '' = '';
  pwRow.appendChild(next);

  // hp card
  const card = h('div', 'kh-hp');
  const label = h('span', 'kh-hp-label');
  const num = h('div', 'kh-hp-num', '100');
  const bottle = h('div', 'kh-bottle');
  const glass = h('div', 'kh-bottle-glass');
  const milk = h('i', 'kh-bottle-milk');
  const cream = h('i', 'kh-bottle-cream');
  const marks = h('i', 'kh-bottle-marks');
  add(glass, milk, cream, marks);
  add(bottle, glass, h('i', 'kh-bottle-neck'), h('i', 'kh-bottle-cap'));
  const over = h('span', 'kh-hp-over kh-off');
  add(card, label, num, bottle, ico(SNOW_CAP, 'kh-xsnow'), over);

  // armor tag
  const armor = h('div', 'kh-armor');
  const armorNum = h('span', 'kh-armor-num', '0');
  add(armor, ico(ICON_SHIELD), armorNum);

  const row = h('div', 'kh-vitals-row');
  add(row, card, armor);
  add(el, pwRow, row);

  let lastHp = -1;
  let lastArmor = -1;
  let lastMilk = -1;
  let lastCream = -1;
  let lastState = '';
  let lastOver = false;

  function relabel(): void {
    label.textContent = t('hud.hp');
    lastNext = '';
    next.classList.add('kh-off');
    over.textContent = t('hud.overheal');
    for (const p of pws) p.name.textContent = t('hud.pw.' + p.id);
  }
  relabel();

  function update(local: LocalView | null): void {
    if (!local) return;
    const nx = local.nextClass !== local.core.classId ? local.nextClass : '';
    if (nx !== lastNext) {
      lastNext = nx;
      next.classList.toggle('kh-off', !nx);
      if (nx) next.textContent = t('hud.nextcat', tr(CLASSES[nx].name));
    }
    const hp = local.alive ? Math.max(0, Math.ceil(local.hp)) : 0;
    const max = CLASSES[local.core.classId].hp;
    if (hp !== lastHp) {
      lastHp = hp;
      num.textContent = String(hp);
      const frac = Math.round(Math.min(1, hp / max) * 100);
      if (frac !== lastMilk) {
        lastMilk = frac;
        milk.style.transform = `scaleX(${frac / 100})`;
      }
      const overFrac = hp > max ? Math.round(Math.min(1, (hp - max) / Math.max(1, MAX_OVERHEAL - max)) * 100) : 0;
      if (overFrac !== lastCream) {
        lastCream = overFrac;
        cream.style.transform = `scaleX(${overFrac / 100})`;
      }
      const isOver = hp > max;
      if (isOver !== lastOver) {
        lastOver = isOver;
        over.classList.toggle('kh-off', !isOver);
      }
      const state = (hp === 67 ? 'is-67 ' : '') + (isOver ? 'is-over' : hp <= 0 ? 'is-dead' : hp < 30 ? 'is-low' : hp < max * 0.6 ? 'is-mid' : 'is-ok');
      if (state !== lastState) {
        lastState = state;
        card.className = 'kh-hp ' + state;
      }
    }
    const ar = Math.max(0, Math.ceil(local.armor));
    if (ar !== lastArmor) {
      lastArmor = ar;
      armorNum.textContent = String(ar);
      armor.classList.toggle('is-none', ar <= 0);
    }
    const pu = local.powerups;
    for (let i = 0; i < pws.length; i++) {
      const p = pws[i];
      const left = pu[p.id];
      const on = left > 0;
      if (on !== p.on) {
        p.on = on;
        p.pill.classList.toggle('kh-off', !on);
        p.lastSec = -1;
        p.lastBar = -1;
      }
      if (!on) continue;
      const sec = Math.ceil(left);
      if (sec !== p.lastSec) {
        p.lastSec = sec;
        p.sec.textContent = sec + 's';
        p.pill.classList.toggle('is-ending', sec <= 3);
      }
      const bar = Math.round(Math.min(1, left / p.max) * 50);
      if (bar !== p.lastBar) {
        p.lastBar = bar;
        p.bar.style.transform = `scaleX(${bar / 50})`;
      }
    }
  }

  return { el, update, relabel };
}
