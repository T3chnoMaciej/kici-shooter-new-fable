/**
 * Kici-Shooter 67 - on-screen controls for phones. Feeds the same Input the keyboard and mouse feed,
 * so the simulation, prediction and server see a perfectly ordinary player.
 *
 * Left part of the screen: floating joystick (gentle push = quiet walk). Everywhere else: the aiming thumb,
 * by default a swipe pad like in mobile shooters, or a real right stick (settings.aimStick).
 * Elements with data-kt are buttons. HOLD ones work at once and can be dragged to aim while held. TAP ones
 * only count as a short tap: a thumb that starts aiming on top of them just aims.
 * All touches are handled on the HUD root (one listener set), so any number of fingers work together.
 */
import type { EmoteId } from '../shared/types';
import { weaponInSlot } from '../shared/weapon-step';
import type { WorldView } from './contracts';
import type { EdgeAction, Input } from './input';
import type { ActionId } from './store';

export interface TouchDeps {
  input: Input;
  openChat(): void;
  wheel(): EmoteId[];
  /** True = the right thumb is a stick, false = a swipe pad. */
  aimStick(): boolean;
}

export interface TouchControls {
  /** Once per frame: shows the buttons that make sense for the current weapon. */
  update(view: WorldView): void;
  /** Lifts every finger (pause, app sent to the background, rotation). */
  release(): void;
}

const HOLD = new Set<string>(['fire', 'jump', 'alt']);
const TAP = new Set<string>(['ability', 'reload', 'crouch', 'slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6']);
const EDGE = new Set<string>(['pause', 'camera', 'emote67', 'cats']);
const TAP_SLOP = 14; // px
const TAP_MS = 900;

const STICK_R = 50;
const STICK_DEAD = 0.18;
/** Below this deflection the kitty tiptoes (same as holding Shift). */
const STICK_WALK = 0.55;
/** Pushing the thumb this far beyond the ring, forwards, is a sprint; it ends when the thumb comes back a little. */
const STICK_SPRINT = 1.5;
const STICK_SPRINT_OFF = 1.2;
/** A finger travels less than a mouse: pixels are worth more, quick flicks even more. */
const LOOK_GAIN = 2.5;
const LOOK_ACCEL_FROM = 0.45; // px per ms
const LOOK_ACCEL_MAX = 1.3;
/** Right stick: mouse-like pixels per second at full deflection. */
const AIM_SPEED = 1500;

const svg = (body: string): string => `<svg viewBox="0 0 48 48" fill="none" stroke="#2a2233" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS: Record<string, string> = {
  fire: svg('<circle cx="24" cy="24" r="13" fill="#fffaf0"/><path d="M24 4v12M24 32v12M4 24h12M32 24h12"/><circle cx="24" cy="24" r="3" fill="#2a2233"/>'),
  jump: svg('<path d="M24 7 38 23h-8v11H18V23h-8z" fill="#fffaf0"/><path d="M13 41h22"/>'),
  crouch: svg('<path d="M24 41 38 25h-8V14H18v11h-8z" fill="#fffaf0"/><path d="M13 7h22"/>'),
  reload: svg('<path d="M38 24a14 14 0 1 1-5-10.7"/><path d="M35 5v10H25" fill="none"/>'),
  sprint: svg('<path d="M13 24 24 12l11 12M13 38l11-12 11 12" />'),
  scope: svg('<circle cx="21" cy="21" r="13" fill="#fffaf0"/><path d="m31 31 11 11M21 14v14M14 21h14"/>'),
  cats: svg('<path d="M10 40V9l9 7h10l9-7v31q-14 6-28 0z" fill="#ffa23c"/><path d="M18 25v2M30 25v2M20 33q4 3 8 0"/>'),
  pause: svg('<path d="M17 11v26M31 11v26" stroke-width="8"/>'),
  scoreboard: svg('<path d="M8 40V26h10v14M18 40V10h12v30M30 40V20h10v20" fill="#ffd23f"/><path d="M5 40h38"/>'),
  chat: svg('<path d="M7 9h34v23H23l-10 9v-9H7z" fill="#fffaf0"/><path d="M15 20h.1M24 20h.1M33 20h.1" stroke-width="6"/>'),
  emoteWheel: svg('<circle cx="24" cy="24" r="17" fill="#ff7eb6"/><path d="M17 19v2M31 19v2M15 28c4 7 14 7 18 0"/>'),
  camera: svg('<rect x="5" y="14" width="38" height="25" rx="6" fill="#fffaf0"/><path d="M17 14l3-6h8l3 6"/><circle cx="24" cy="26" r="7" fill="#4c8fe6"/>'),
};

interface Finger {
  role: 'stick' | 'look' | 'aim' | 'none';
  /** Held action button (may be combined with look). */
  action: ActionId | null;
  el: HTMLElement | null;
  /** Where and when it landed. */
  x0: number;
  y0: number;
  t0: number;
  /** What the lift does (chat must open inside the touchend: iOS only then shows the keyboard). */
  tap: string;
  x: number;
  y: number;
  t: number;
}

export function createTouch(hud: HTMLElement, deps: TouchDeps): TouchControls {
  const { input } = deps;
  const fingers = new Map<number, Finger>();

  const div = (cls: string, parent: HTMLElement): HTMLElement => {
    const d = document.createElement('div');
    d.className = cls;
    parent.append(d);
    return d;
  };
  const root = document.createElement('div');
  root.className = 'kt';
  const btn = (parent: HTMLElement, id: string, html = ICONS[id]): HTMLElement => {
    const b = div('kt-btn kt-' + id, parent);
    b.dataset.kt = id;
    b.innerHTML = html;
    return b;
  };
  const bar = div('kt-bar', root);
  for (const id of ['pause', 'cats', 'scoreboard', 'chat', 'emoteWheel', 'camera']) btn(bar, id);
  btn(bar, 'emote67', '<b>67</b>');
  const stick = div('kt-stick', root);
  const knob = div('kt-knob', stick);
  div('kt-sprint', stick).innerHTML = ICONS.sprint;
  const pad = div('kt-pad', root);
  // the swipe pad's thumb mark: rests in the empty aiming area, jumps under the thumb
  const aim = div('kt-aim', root);
  const aimKnob = div('kt-aim-knob', aim);
  btn(pad, 'fire');
  // second trigger for the left hand: shoot while the right thumb keeps aiming
  btn(pad, 'fire').classList.add('kt-fire2');
  btn(pad, 'jump');
  const crouchBtn = btn(pad, 'crouch');
  btn(pad, 'reload');
  const altBtn = btn(pad, 'alt', ICONS.scope);
  // above the scope overlay but under every HUD card: cards let touches through, panels stay on top
  hud.querySelector('.kh-scope')!.after(root);

  // HUD pieces that double as buttons
  const tag = (sel: string, id: string): void => hud.querySelectorAll<HTMLElement>(sel).forEach((e, i) => (e.dataset.kt = id.replace('#', String(i + 1))));
  tag('.kh-ab', 'ability');
  tag('.kh-slot', 'slot#');
  tag('.kh-mi', 'scoreboard');
  tag('.kh-death-cats', 'cats');
  tag('.kh-wheel', 'wheel');
  tag('.kh-wheel-slot', 'wheel#');

  let altToggle = false;
  let runBlocked = false;
  let altShown = '';
  let lastWeapon = '';
  let lastPhase = '';
  let aimX = 0;
  let aimY = 0;
  let lastT = 0;

  const setCrouch = (on: boolean): void => {
    input.setVirtual('crouch', on);
    crouchBtn.classList.toggle('is-on', on);
  };
  const setAlt = (on: boolean): void => {
    input.setVirtual('alt', on);
    altBtn.classList.toggle('is-on', on);
  };

  const moveStick = (f: Finger, x: number, y: number): void => {
    const dx = x - f.x;
    const dy = y - f.y;
    const len = Math.hypot(dx, dy);
    const k = len > STICK_R ? STICK_R / len : 1;
    knob.style.transform = `translate(${(dx * k).toFixed(1)}px,${(dy * k).toFixed(1)}px)`;
    const d = len / STICK_R;
    const go = d > STICK_DEAD;
    input.stickX = go ? dx / len : 0;
    input.stickZ = go ? -dy / len : 0;
    input.setVirtual('walk', go && d < STICK_WALK);
    stick.classList.toggle('is-walk', go && d < STICK_WALK);
    const was = input.isDown('sprint');
    if (d < STICK_SPRINT_OFF) runBlocked = false;
    const run = !runBlocked && d > (was ? STICK_SPRINT_OFF : STICK_SPRINT) && -dy > Math.abs(dx);
    if (run && !was) {
      // the push wins over whatever was latched before it
      setCrouch(false);
      setAlt(false);
    }
    input.setVirtual('sprint', run);
    stick.classList.toggle('is-sprint', run);
  };
  /** Crouch or aim tapped in full sprint: it ends, and the thumb has to come back before the next one. */
  const stopRun = (): void => {
    if (!input.isDown('sprint')) return;
    runBlocked = true;
    input.setVirtual('sprint', false);
    stick.classList.remove('is-sprint');
  };
  const dropStick = (): void => {
    runBlocked = false;
    input.stickX = input.stickZ = 0;
    input.setVirtual('walk', false);
    input.setVirtual('sprint', false);
    stick.classList.remove('is-held', 'is-walk', 'is-sprint');
    stick.style.left = stick.style.top = '';
    knob.style.transform = '';
  };

  const showAim = (f: Finger, x: number, y: number): void => {
    const dx = x - f.x0;
    const dy = y - f.y0;
    const len = Math.hypot(dx, dy);
    const k = len > STICK_R ? STICK_R / len : 1;
    aimKnob.style.transform = `translate(${(dx * k).toFixed(1)}px,${(dy * k).toFixed(1)}px)`;
    aimX = (dx * k) / STICK_R;
    aimY = (dy * k) / STICK_R;
  };
  const dropAim = (): void => {
    if ([...fingers.values()].some((o) => o.role === 'aim')) return;
    aimX = aimY = 0;
    aim.classList.remove('is-held');
    aim.style.left = aim.style.top = '';
    aimKnob.style.transform = '';
  };
  const doTap = (id: string): void => {
    if (id === 'crouch') {
      stopRun();
      setCrouch(!input.isDown('crouch'));
    } else if (id === 'slot4' || id === 'slot5') input.pushEdge(id === 'slot4' ? 'throwFish' : 'dropMine'); // used at once, the gun comes back by itself
    else if (id.startsWith('slot')) input.pushEdge(id as EdgeAction);
    else {
      // pressed and released at once: Input keeps it for exactly one tick
      input.setVirtual(id as ActionId, true);
      input.setVirtual(id as ActionId, false);
    }
  };

  const lift = (id: number, f: Finger, cancelled: boolean, at = 0): void => {
    fingers.delete(id);
    f.el?.classList.remove('is-down');
    if (f.role === 'stick') dropStick();
    // two fingers may hold the same action (gun card + reload button)
    if (f.action && ![...fingers.values()].some((o) => o.action === f.action)) input.setVirtual(f.action, false);
    if (f.role === 'look' || f.role === 'aim') dropAim();
    if (cancelled || !f.tap) return;
    if (f.tap === 'chat') deps.openChat();
    else if (at - f.t0 < TAP_MS) doTap(f.tap);
  };
  /** A finger whose end we never saw (system gesture, alert) must not keep the gun firing. */
  const reconcile = (live: TouchList): void => {
    for (const [id, f] of fingers) if (!Array.from(live).some((t) => t.identifier === id)) lift(id, f, true);
  };

  const pressButton = (id: string, f: Finger): void => {
    if (id.startsWith('wheel')) {
      const e = id === 'wheel' ? undefined : deps.wheel()[Number(id.slice(5)) - 1];
      if (e) input.queueEmote(e);
      input.setVirtual('emoteWheel', false);
    } else if (id === 'emoteWheel') input.setVirtual('emoteWheel', true);
    else if (id === 'scoreboard') input.setVirtual('scoreboard', true);
    else if (id === 'chat') f.tap = 'chat';
    else if (TAP.has(id)) {
      f.tap = id;
      f.role = 'look';
    } else if (id === 'alt' && altToggle) {
      stopRun();
      setAlt(!input.isDown('alt'));
    } else if (HOLD.has(id)) {
      f.action = id as ActionId;
      input.setVirtual(f.action, true);
    } else if (EDGE.has(id)) input.pushEdge(id as EdgeAction);
    if (HOLD.has(id)) f.role = 'look';
  };

  hud.addEventListener(
    'touchstart',
    (e) => {
      reconcile(e.touches);
      const wasBoard = input.isDown('scoreboard');
      input.setVirtual('scoreboard', false); // any tap closes the board
      for (const t of Array.from(e.changedTouches)) {
        const target = t.target as HTMLElement;
        const b = target.closest<HTMLElement>('[data-kt]');
        if (!b && !root.contains(target)) continue; // pause card, vote, result: ordinary taps
        e.preventDefault(); // no synthetic mouse, no text loupe, no scrolling
        // touching the world with the keyboard up puts the keyboard away
        if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
        const f: Finger = { role: 'none', action: null, el: b, tap: '', x: t.clientX, y: t.clientY, t: e.timeStamp, x0: t.clientX, y0: t.clientY, t0: e.timeStamp };
        if (b) {
          b.classList.add('is-down');
          if (!(wasBoard && b.dataset.kt === 'scoreboard')) pressButton(b.dataset.kt!, f);
        } else if (t.clientX < window.innerWidth * 0.42 && ![...fingers.values()].some((o) => o.role === 'stick')) {
          f.role = 'stick';
          stick.classList.add('is-held');
          stick.style.left = f.x + 'px';
          stick.style.top = f.y + 'px';
        } else {
          f.role = 'aim';
          aim.classList.add('is-held');
          aim.style.left = f.x + 'px';
          aim.style.top = f.y + 'px';
        }
        fingers.set(t.identifier, f);
      }
    },
    { passive: false },
  );
  hud.addEventListener(
    'touchmove',
    (e) => {
      for (const t of Array.from(e.changedTouches)) {
        const f = fingers.get(t.identifier);
        if (!f) continue;
        e.preventDefault();
        if (f.role === 'stick') moveStick(f, t.clientX, t.clientY);
        else if (f.role === 'look' || f.role === 'aim') {
          if (f.tap && f.tap !== 'chat' && Math.hypot(t.clientX - f.x0, t.clientY - f.y0) > TAP_SLOP) f.tap = '';
          if (f.role === 'aim') {
            showAim(f, t.clientX, t.clientY);
            if (deps.aimStick()) continue; // turned frame by frame in update()
          }
          const dx = t.clientX - f.x;
          const dy = t.clientY - f.y;
          const v = Math.hypot(dx, dy) / Math.max(4, e.timeStamp - f.t);
          const g = LOOK_GAIN * (1 + Math.min(LOOK_ACCEL_MAX, Math.max(0, v - LOOK_ACCEL_FROM)));
          input.lookBy(dx * g, dy * g);
          f.x = t.clientX;
          f.y = t.clientY;
          f.t = e.timeStamp;
        }
      }
    },
    { passive: false },
  );
  const onEnd = (e: TouchEvent): void => {
    for (const t of Array.from(e.changedTouches)) {
      const f = fingers.get(t.identifier);
      if (!f) continue;
      if (e.cancelable) e.preventDefault();
      lift(t.identifier, f, e.type === 'touchcancel', e.timeStamp);
    }
  };
  hud.addEventListener('touchend', onEnd, { passive: false });
  hud.addEventListener('touchcancel', onEnd, { passive: false });

  const release = (): void => {
    for (const [id, f] of fingers) lift(id, f, true);
    input.releaseVirtual();
    setCrouch(false);
    setAlt(false);
  };

  return {
    update(view: WorldView): void {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      const push = Math.hypot(aimX, aimY);
      // squared response: fine near the centre, quick at the rim
      if (push > 0.08 && deps.aimStick()) input.lookBy(aimX * push * AIM_SPEED * dt, aimY * push * AIM_SPEED * 0.7 * dt);
      const local = view.local;
      // nothing latched may outlive its moment: the wheel dies with the cat, the board with the match
      if (!local?.alive) input.setVirtual('emoteWheel', false);
      if (view.match.phase !== lastPhase) {
        lastPhase = view.match.phase;
        if (lastPhase === 'end') release();
      }
      const core = local?.core;
      const slot = core ? (core.switchTo >= 0 ? core.switchTo : core.weapon) : 0;
      // the kit counts too: a sight put on between two respawns brings the scope button
      const wid = local?.alive && core?.weapons[slot] ? core.weapons[slot] + ' ' + (core.kits?.[slot] ?? '') : '';
      if (wid !== lastWeapon) {
        lastWeapon = wid;
        const def = wid && core ? weaponInSlot(core, slot) : null;
        // every gun aims with a tap on, tap off; the yarn minigun spins up at the same time
        const kind = def && def.zoomFov > 0 ? 'scope' : '';
        altToggle = kind === 'scope';
        for (const f of fingers.values()) if (f.action === 'alt') f.action = null;
        setAlt(false);
        if (kind !== altShown) {
          altShown = kind;
          altBtn.classList.toggle('is-shown', kind !== '');
          if (kind) altBtn.innerHTML = ICONS[kind];
        }
        if (!wid) setCrouch(false);
      }
    },
    release,
  };
}
