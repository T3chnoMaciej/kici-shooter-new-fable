/** Kici-Shooter 67 HUD - weapon card, slot strip, ability disc (bottom right) and the reload prompt / ring (centre). */
import type { LocalView } from '../../contracts';
import { NUM_SLOTS, SLOT, type AbilityId, type ClassId, type WeaponId } from '../../../shared/types';
import { CLASSES, WEAPONS } from '../../../shared/defs';
import { MAX_GUN_LEVEL, isGun } from '../../../shared/gunsmith';
import { weaponInSlot } from '../../../shared/weapon-step';
import { TICK_RATE } from '../../../shared/constants';
import { t, tr } from '../../i18n';
import { padActive, padHint } from '../../pad-labels';
import { isTouch } from '../../platform';
import { add, anim, bindLabel, h, ico, keyLabel, type HudCtx } from './dom';
import { ABILITY_ICONS, WEAPON_ICONS } from './icons';

const RING_C = 2 * Math.PI * 20;
/** Buttons that use the slot at once (first two: the one that swaps the guns). */
const QUICK = ['swapWeapon', 'swapWeapon', 'knife', 'throwFish', 'dropMine', ''] as const;
const SLOT_ACTIONS = ['slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6'] as const;

export interface WeaponWidget {
  el: HTMLElement;
  /** Centre-screen prompt (lives in the crosshair layer). */
  prompt: HTMLElement;
  update(local: LocalView | null): void;
  relabel(): void;
  reset(): void;
}

export function createWeapon(ctx: HudCtx): WeaponWidget {
  const el = h('div', 'kh-weap');

  // --- ability ---------------------------------------------------------
  const ab = h('div', 'kh-ab');
  const abDisc = h('div', 'kh-ab-disc');
  const abIcon = ico('', 'kh-ab-ico');
  const abSweep = h('i', 'kh-ab-sweep');
  const abCd = h('span', 'kh-ab-cd');
  add(abDisc, abIcon, abSweep, abCd);
  const abKey = h('span', 'kh-key kh-ab-key');
  const abName = h('div', 'kh-ab-name');
  const abDur = h('div', 'kh-ab-dur kh-off');
  const abDurFill = h('i');
  abDur.appendChild(abDurFill);
  add(ab, abDisc, abKey, abName, abDur);

  // --- gun card ----------------------------------------------------------
  const gun = h('div', 'kh-gun');
  const gunName = h('div', 'kh-gun-name');
  const gunTxt = h('span');
  const gunLvl = h('b', 'kh-gun-lvl kh-off');
  add(gunName, gunLvl, gunTxt);
  const gunIco = ico('', 'kh-gun-ico');
  const ammo = h('div', 'kh-ammo');
  const clip = h('span', 'kh-clip', '0');
  const res = h('span', 'kh-res');
  add(ammo, clip, res);
  add(gun, gunName, gunIco, ammo);

  // --- slot strip --------------------------------------------------------
  const strip = h('div', 'kh-slots');
  const slots: { box: HTMLElement; key: HTMLElement; icon: HTMLElement; n: HTMLElement; w: string; cnt: number; empty: boolean; keyTxt: string }[] = [];
  for (let i = 0; i < NUM_SLOTS; i++) {
    const box = h('div', 'kh-slot');
    const key = h('span', 'kh-slot-key');
    const icon = ico('', 'kh-slot-ico');
    const n = h('span', 'kh-slot-n kh-off');
    add(box, key, icon, n);
    strip.appendChild(box);
    slots.push({ box, key, icon, n, w: '?', cnt: -1, empty: false, keyTxt: '' });
  }

  const right = h('div', 'kh-weap-col');
  add(right, strip, gun);
  add(el, ab, right);

  // --- centre prompt -------------------------------------------------------
  const prompt = h('div', 'kh-prompt kh-off');
  const ring = h('span', 'kh-ring kh-off');
  ring.innerHTML =
    '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" fill="rgba(255,250,240,.85)" stroke="#2a2233" stroke-width="7"/>' +
    `<circle class="kh-ring-fill" cx="24" cy="24" r="20" fill="none" stroke="#ffd23f" stroke-width="4.5" stroke-dasharray="${RING_C.toFixed(2)}" stroke-dashoffset="${RING_C.toFixed(2)}" transform="rotate(-90 24 24)"/></svg>`;
  const ringFill = ring.querySelector('.kh-ring-fill') as SVGCircleElement;
  const ringIco = ico('', 'kh-ring-ico');
  ring.appendChild(ringIco);
  const promptTxt = h('span', 'kh-prompt-txt kh-off');
  add(prompt, ring, promptTxt);

  // --- state -----------------------------------------------------------
  let lastWeapon: WeaponId | '' | '?' = '?';
  let lastSlot = -1;
  let lastKit = '';
  let lastClip = '';
  let lastRes = '';
  let lastAmmoCls = '';
  let openUntil = 0;
  let isOpen = false;
  let lastSuper = false;
  slots[SLOT.SUPER].box.classList.add('kh-off');
  let lastClass: ClassId | '' = '';
  let lastAbility: AbilityId | '' = '';
  let lastCdSec = -1;
  let lastSweep = -1;
  let lastAbKey = '';
  let lastAbState = '';
  let lastDur = -1;
  let prevCd = 0;
  let lastPrompt = '';
  let lastRing = -1;
  let ringOn = false;
  let promptOn = false;
  let lastReloadKey = '';
  let langRev = -1;

  function relabel(): void {
    lastWeapon = '?';
    lastAbility = '';
    lastPrompt = '';
    lastAbKey = '';
    lastAbState = '';
    lastCdSec = -1;
    for (const s of slots) s.keyTxt = '';
  }

  function reset(): void {
    relabel();
    prevCd = 0;
    lastClass = '';
    openUntil = 0;
  }

  function setPrompt(kind: string, text: string, pulse: boolean): void {
    if (kind === lastPrompt) return;
    lastPrompt = kind;
    const on = kind !== '';
    promptTxt.classList.toggle('kh-off', !on);
    if (on) {
      promptTxt.textContent = text;
      promptTxt.classList.toggle('is-pulse', pulse);
      promptTxt.classList.toggle('is-empty', kind === 'empty');
    }
  }

  function update(local: LocalView | null): void {
    if (!local) return;
    const core = local.core;
    const s = ctx.settings;
    if (langRev !== ctx.langRev) {
      langRev = ctx.langRev;
      relabel();
    }

    // ----- weapon card -----
    const slot = core.switchTo >= 0 && core.switchTo < NUM_SLOTS ? core.switchTo : core.weapon;
    const wid = (core.weapons[slot] ?? '') as WeaponId | '';
    const kit = core.kits?.[slot] ?? '';
    if (wid !== lastWeapon || slot !== lastSlot || kit !== lastKit) {
      const changedSlot = slot !== lastSlot;
      lastWeapon = wid;
      lastSlot = slot;
      lastKit = kit;
      gunTxt.textContent = wid ? tr(WEAPONS[wid].name) : '';
      const lvl = parseInt(kit, 10) || 1;
      gunLvl.classList.toggle('kh-off', !isGun(wid));
      gunLvl.textContent = lvl >= MAX_GUN_LEVEL ? t('hud.gun.max') : t('hud.gun.level', lvl);
      gunIco.innerHTML = wid ? WEAPON_ICONS[wid] : '';
      ringIco.innerHTML = wid ? WEAPON_ICONS[wid] : '';
      for (let i = 0; i < slots.length; i++) slots[i].box.classList.toggle('is-cur', i === slot);
      if (changedSlot) {
        openUntil = ctx.time + 2.4;
        anim(gun, [{ transform: 'translateX(18%) rotate(4deg)', opacity: 0.4 }, { transform: 'translateX(-2%) rotate(0.5deg)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], 260, { fill: 'none' });
      }
      lastClip = '';
      lastAmmoCls = '?';
    }
    const open = ctx.time < openUntil;
    if (open !== isOpen) {
      isOpen = open;
      strip.classList.toggle('is-open', open);
    }

    const def = weaponInSlot(core, slot) ?? null;
    const am = core.ammo[slot] ?? 0;
    const rs = core.reserve[slot] ?? 0;
    let clipTxt = '';
    let resTxt = '';
    let ammoCls = '';
    if (def) {
      if (def.kind === 'melee') {
        clipTxt = '\u221e';
      } else if (def.kind === 'throw' || def.kind === 'mine') {
        clipTxt = 'x' + am;
        ammoCls = am <= 0 ? 'is-empty' : '';
      } else {
        clipTxt = String(am);
        resTxt = '/ ' + rs;
        ammoCls = am <= 0 ? 'is-empty' : am <= Math.ceil(def.clip * 0.25) ? 'is-low' : '';
      }
    }
    if (clipTxt !== lastClip) {
      lastClip = clipTxt;
      clip.textContent = clipTxt;
    }
    if (resTxt !== lastRes) {
      lastRes = resTxt;
      res.textContent = resTxt;
    }
    if (ammoCls !== lastAmmoCls) {
      lastAmmoCls = ammoCls;
      ammo.className = 'kh-ammo ' + ammoCls;
    }

    // ----- slot strip -----
    const hasSuper = !!core.weapons[SLOT.SUPER];
    if (hasSuper !== lastSuper) {
      lastSuper = hasSuper;
      slots[SLOT.SUPER].box.classList.toggle('kh-off', !hasSuper);
    }
    for (let i = 0; i < NUM_SLOTS; i++) {
      const sl = slots[i];
      const w = core.weapons[i] ?? '';
      if (w !== sl.w) {
        sl.w = w;
        sl.icon.innerHTML = w ? WEAPON_ICONS[w as WeaponId] : '';
        sl.cnt = -1;
      }
      const pad = padActive() ? padHint(s, SLOT_ACTIONS[i]) || padHint(s, QUICK[i]) || ' ' : '';
      const code = pad || (s.bindings[SLOT_ACTIONS[i]]?.[0] ?? '');
      if (code !== sl.keyTxt) {
        sl.keyTxt = code;
        sl.key.textContent = pad || keyLabel(code);
      }
      if (!w) continue;
      const a = core.ammo[i] ?? 0;
      const isCount = i === SLOT.FISH || i === SLOT.MINE || i === SLOT.SUPER;
      if (isCount && a !== sl.cnt) {
        sl.cnt = a;
        sl.n.textContent = String(a);
        sl.n.classList.remove('kh-off');
      }
      const k = WEAPONS[w as WeaponId].kind;
      const empty = k === 'melee' ? false : isCount ? a <= 0 : a <= 0 && (core.reserve[i] ?? 0) <= 0;
      if (empty !== sl.empty) {
        sl.empty = empty;
        sl.box.classList.toggle('is-empty', empty);
      }
    }

    // ----- reload ring + prompt (centre) -----
    const usesClip = !!def && def.clip > 0 && (def.kind === 'hitscan' || def.kind === 'projectile');
    const reloading = core.reloadT > 0 && !!def;
    if (reloading !== ringOn) {
      ringOn = reloading;
      ring.classList.toggle('kh-off', !reloading);
      lastRing = -1;
    }
    if (reloading && def) {
      const total = Math.max(1, def.reloadS * TICK_RATE);
      const p = Math.round((1 - Math.min(1, core.reloadT / total)) * 48);
      if (p !== lastRing) {
        lastRing = p;
        ringFill.setAttribute('stroke-dashoffset', (RING_C * (1 - p / 48)).toFixed(1));
      }
    }
    const padReload = padHint(s, 'reload');
    const reloadKey = padReload || (s.bindings.reload?.[0] ?? '');
    if (reloadKey !== lastReloadKey) {
      lastReloadKey = reloadKey;
      lastPrompt = '?';
    }
    if (!local.alive || reloading || !usesClip || !def || core.switchTo >= 0) setPrompt('', '', false);
    else if (am <= 0 && rs <= 0) setPrompt('empty', t('hud.noammo'), false);
    else if (am <= Math.ceil(def.clip * 0.25) && rs > 0) setPrompt(am <= 0 ? 'reload0' : 'reload', padReload ? t('hud.reload', padReload) : isTouch ? t('hud.reload.touch') : t('hud.reload', keyLabel(reloadKey)), am <= 0);
    else setPrompt('', '', false);
    const showPrompt = local.alive && (reloading || lastPrompt !== '');
    if (showPrompt !== promptOn) {
      promptOn = showPrompt;
      prompt.classList.toggle('kh-off', !showPrompt);
    }

    // ----- ability -----
    const cls = CLASSES[core.classId];
    const abDef = cls.ability;
    if (abDef.id !== lastAbility) {
      lastAbility = abDef.id;
      abIcon.innerHTML = ABILITY_ICONS[abDef.id];
      abName.textContent = tr(abDef.name);
      lastCdSec = -1;
      lastSweep = -1;
    }
    if (core.classId !== lastClass) {
      lastClass = core.classId;
      prevCd = core.abilityCd; // class changed: no "ready" fanfare for the fresh cooldown state
    }
    const padAb = padHint(s, 'ability');
    const abKeyCode = padAb || (s.bindings.ability?.[0] ?? '');
    if (abKeyCode !== lastAbKey) {
      lastAbKey = abKeyCode;
      abKey.textContent = padAb || bindLabel(s, 'ability');
    }
    const cd = core.abilityCd;
    const active = core.abilityT > 0;
    const abState = active ? 'is-active' : cd > 0 ? 'is-cd' : 'is-ready';
    if (abState !== lastAbState) {
      lastAbState = abState;
      ab.className = 'kh-ab ' + abState;
      abDur.classList.toggle('kh-off', !active);
    }
    const cdSec = cd > 0 ? Math.ceil(cd / TICK_RATE) : 0;
    if (cdSec !== lastCdSec) {
      lastCdSec = cdSec;
      abCd.textContent = cdSec > 0 ? String(cdSec) : '';
    }
    const sweep = cd > 0 ? Math.round(Math.min(1, cd / Math.max(1, abDef.cooldownS * TICK_RATE)) * 90) : 0;
    if (sweep !== lastSweep) {
      lastSweep = sweep;
      abSweep.style.setProperty('--cd', (sweep / 90).toFixed(3));
    }
    if (active && abDef.durationS > 0) {
      const d = Math.round(Math.min(1, core.abilityT / (abDef.durationS * TICK_RATE)) * 40);
      if (d !== lastDur) {
        lastDur = d;
        abDurFill.style.transform = `scaleX(${d / 40})`;
      }
    }
    if (prevCd > 0 && cd <= 0 && local.alive) {
      ctx.audio.play('ab_ready');
      anim(abDisc, [{ transform: 'scale(1)' }, { transform: 'scale(1.35) rotate(-8deg)' }, { transform: 'scale(0.94) rotate(4deg)' }, { transform: 'scale(1)' }], 520, { fill: 'none' });
    }
    prevCd = cd;
  }

  return { el, prompt, update, relabel, reset };
}
