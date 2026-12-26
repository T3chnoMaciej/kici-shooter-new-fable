/**
 * Kici-Shooter 67 - gamepads, first of all a PS5 DualSense paired with a phone over Bluetooth.
 * The browser hands every pad over through the Gamepad API (Safari on iOS and Chrome on Android both map the
 * DualSense to the "standard" layout), so nothing here is Bluetooth specific and an Xbox pad works just as well.
 *
 * While cats fight, the pad feeds the same Input as the keyboard and the thumbs. Everywhere else (menus, pause,
 * result page, map vote) it walks over the buttons on the screen, see pad-nav.ts.
 * Only a button going DOWN counts: the cross that closed the pause card never makes the kitty jump.
 */
import type { AimHelp } from './aim-assist';
import type { EdgeAction, Input } from './input';
import { PadNav } from './pad-nav';
import { setPadActive } from './pad-labels';
import { isIos, isTouch } from './platform';
import type { ActionId, PadAction, Settings } from './store';

/** Standard layout: 0 cross, 1 circle, 2 square, 3 triangle, 4 L1, 5 R1, 6 L2, 7 R2, 8 create, 9 options, 10 L3, 11 R3, 12-15 d-pad, 16 PS, 17 touchpad. */
export const PAD_BUTTONS = 18;
export const PAD_OPTIONS = 9;

export interface PadState {
  lx: number;
  ly: number;
  rx: number;
  ry: number;
  down: boolean[];
}

export const newPadState = (): PadState => ({ lx: 0, ly: 0, rx: 0, ry: 0, down: new Array<boolean>(PAD_BUTTONS).fill(false) });

interface RawPad {
  id: string;
  mapping: string;
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

/** Sony pads the browser did not map (Firefox): Linux driver order -> standard order. */
const RAW_SONY: readonly number[] = [0, 1, 3, 2, 4, 5, 6, 7, 8, 9, 16, 10, 11];
const isRawSony = (p: RawPad): boolean => p.mapping !== 'standard' && p.axes.length >= 8 && /054c|dualsense|dualshock|playstation|wireless controller/i.test(p.id);

/** Reads one pad into `out`, whatever layout it came in. Triggers have a little play, so they never flutter. */
export function readPad(p: RawPad, out: PadState): PadState {
  const ax = (i: number): number => (Number.isFinite(p.axes[i]) ? p.axes[i] : 0);
  const raw = isRawSony(p);
  const was6 = out.down[6];
  const was7 = out.down[7];
  out.down.fill(false);
  for (let i = 0; i < p.buttons.length; i++) {
    const b = p.buttons[i];
    const to = raw ? (RAW_SONY[i] ?? -1) : i;
    if (!b || to < 0 || to >= PAD_BUTTONS) continue;
    // some Android versions report a resting trigger as half pressed
    out.down[to] = to === 6 || to === 7 ? (b.value > 0 ? b.value > ((to === 6 ? was6 : was7) ? 0.51 : 0.56) : b.pressed) : b.pressed || b.value > 0.5;
  }
  out.lx = ax(0);
  out.ly = ax(1);
  out.rx = ax(raw ? 3 : 2);
  out.ry = ax(raw ? 4 : 3);
  if (raw) {
    out.down[14] = ax(6) < -0.5;
    out.down[15] = ax(6) > 0.5;
    out.down[12] = ax(7) < -0.5;
    out.down[13] = ax(7) > 0.5;
  }
  return out;
}

const DEAD = 0.14;
const RIM = 0.94;
/** Stick deflection past the dead zone, 0..1 (round, not per axis). */
export function stickPush(x: number, y: number): number {
  const m = Math.hypot(x, y);
  return m <= DEAD ? 0 : Math.min(1, (m - DEAD) / (RIM - DEAD));
}

/** Radians per second at full deflection, before settings.padSens. */
const TURN_YAW = 3.1;
const TURN_PITCH = 2;
/** Holding the stick at the rim speeds the turn up: quick about-turns without a nervous centre. */
const BOOST = 0.7;
const BOOST_S = 0.35;

const HOLD = new Set<PadAction>(['fire', 'alt', 'jump', 'reload', 'ability', 'walk', 'scoreboard', 'emoteWheel']);

/**
 * iOS starts to watch the controllers when a page first asks about them, but only if that page is the active view at
 * that very moment. A home-screen app that asks while it is still launching gets nothing, and never will: a later tap
 * does not make up for it. So nothing in the game may touch navigator.getGamepads before a finger has been here.
 */
function wakeAfterTap(go: () => void): void {
  const tap = (): void => {
    window.removeEventListener('click', tap, true);
    // the tap makes the page the active view right after its click
    window.setTimeout(go, 250);
  };
  window.addEventListener('click', tap, true);
}

export interface PadDeps {
  input: Input;
  settings(): Settings;
  /** True while the pad should walk over buttons instead of moving the cat. */
  ui(): boolean;
  /** The chat has the keyboard: the pad can only put it away. */
  chat(): boolean;
  closeChat(): void;
  /** The pad takes over from the thumbs: whatever they latched (crouch, scope, scoreboard) must let go. */
  takeOver(): void;
  alive(): boolean;
  /** Circle or options outside a fight. */
  back(): void;
  /** Emote wheel open: the stick points at a dance. */
  wheel(x: number, y: number): void;
  assist(dt: number): AimHelp | null;
  hover(): void;
  connected(): void;
  /** The pad in use vanished (out of battery, Bluetooth gone). */
  lost(): void;
}

export class Pad {
  private readonly d: PadDeps;
  private readonly nav: PadNav;
  private readonly cur = newPadState();
  private readonly prev: boolean[] = new Array<boolean>(PAD_BUTTONS).fill(false);
  /** Action each held button started: a new binding must not leave the old one stuck. */
  private readonly held: (ActionId | '')[] = new Array<ActionId | ''>(PAD_BUTTONS).fill('');
  private index = -1;
  /** May look for pads (iOS: only after the first tap, see wakeAfterTap). */
  ready = false;
  private active = false;
  private mode: 'play' | 'ui' | 'chat' = 'ui';
  private crouched = false;
  private rimT = 0;
  /** The left stick pointed at a dance: it walks again only after it has been let go. */
  private parked = false;

  constructor(deps: PadDeps) {
    this.d = deps;
    this.nav = new PadNav(deps.hover);
    if (isIos) wakeAfterTap(() => this.listen());
    else this.listen();
    const away = (e: Event): void => {
      if (e.isTrusted) this.setActive(false);
    };
    // on a phone the DualSense touchpad pretends to be a mouse: only real fingers bring the touch buttons back
    if (isTouch) window.addEventListener('touchstart', away, { capture: true, passive: true });
    else for (const t of ['mousedown', 'keydown']) window.addEventListener(t, away, true);
  }

  /** Asking for events also tells Android that the pad belongs to the page, not to the system. */
  private listen(): void {
    this.ready = true;
    window.addEventListener('gamepadconnected', () => this.d.connected());
  }

  /** Once per frame, before the game. */
  update(dt: number): void {
    if (!this.ready) return;
    const gp = this.pick();
    if (!gp) {
      if (this.index >= 0) {
        const inUse = this.active;
        this.index = -1;
        this.prev.fill(false);
        this.setActive(false);
        if (inUse) this.d.lost();
      }
      return;
    }
    const st = readPad(gp, this.cur);
    const mode = this.d.chat() ? 'chat' : this.d.ui() ? 'ui' : 'play';
    if (mode !== this.mode) {
      this.mode = mode;
      this.letGo();
      this.nav.reset();
    }
    let pressed = false;
    for (let i = 0; i < PAD_BUTTONS; i++) if (st.down[i] && !this.prev[i]) pressed = true;
    if (!this.active) {
      // the press that wakes the pad up does nothing else: the player has not seen the frame on the buttons yet
      if (pressed || Math.hypot(st.lx, st.ly) > 0.6 || Math.hypot(st.rx, st.ry) > 0.6) this.setActive(true);
    } else if (mode === 'play') this.play(st, dt);
    else if (mode === 'ui') this.menus(st, dt);
    else if ((st.down[1] && !this.prev[1]) || (st.down[PAD_OPTIONS] && !this.prev[PAD_OPTIONS])) this.d.closeChat();
    if (pressed) this.d.input.onGesture?.(); // Chrome lets a pad button start the sound
    for (let i = 0; i < PAD_BUTTONS; i++) this.prev[i] = st.down[i];
  }

  /** Short shake of the pad (0..1 each motor). */
  rumble(strong: number, weak: number, ms: number): void {
    if (!this.active || !this.d.settings().padRumble) return;
    try {
      const act = (navigator.getGamepads()[this.index] as { vibrationActuator?: { playEffect?(type: string, o: object): Promise<unknown> } } | null)?.vibrationActuator;
      act?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak })?.catch(() => undefined);
    } catch {
      /* no motors here */
    }
  }

  // -------------------------------------------------------------------------

  /** The pad somebody presses; phones may list things that are not pads at all. */
  private pick(): Gamepad | null {
    if (typeof navigator.getGamepads !== 'function') return null;
    let list: (Gamepad | null)[];
    try {
      list = Array.from(navigator.getGamepads());
    } catch {
      return null; // blocked by a permissions policy
    }
    const mine = this.index >= 0 ? list[this.index] : null;
    for (const g of list) {
      if (!g || !g.connected || g === mine || g.buttons.length < 10) continue;
      if (!g.buttons.some((b, i) => (i === 6 || i === 7 ? b.value > 0.8 : b.pressed))) continue;
      if (this.active && mine?.connected) continue; // two pads: the one in use keeps the cat
      this.index = g.index;
      return g;
    }
    return mine?.connected ? mine : null;
  }

  private setActive(on: boolean): void {
    if (on === this.active) return;
    this.active = on;
    setPadActive(on);
    if (on) this.d.takeOver();
    this.letGo();
    this.nav.reset();
  }

  /** Drops everything the pad holds in the game. */
  private letGo(): void {
    this.held.fill('');
    this.crouched = false;
    this.rimT = 0;
    this.parked = false;
    this.d.input.releasePad();
  }

  private menus(st: PadState, dt: number): void {
    const hit = (i: number): boolean => st.down[i] && !this.prev[i];
    // the last frag often comes in the middle of a jump or a crouch: those thumbs press nothing on the result page
    const quiet = this.nav.settle(dt);
    if (!quiet && (hit(1) || hit(PAD_OPTIONS))) this.d.back();
    else this.nav.update(st, (i) => !quiet && hit(i), dt);
  }

  private setCrouch(on: boolean): void {
    this.crouched = on;
    this.d.input.setPad('crouch', on);
  }

  private play(st: PadState, dt: number): void {
    const { input } = this.d;
    const s = this.d.settings();
    for (let i = 0; i < PAD_BUTTONS; i++) {
      if (st.down[i] === this.prev[i]) continue;
      if (!st.down[i]) {
        const a = this.held[i];
        this.held[i] = '';
        if (a && !this.held.includes(a)) input.setPad(a, false);
        continue;
      }
      const a: PadAction = i === PAD_OPTIONS ? 'pause' : (s.pad[i] ?? '');
      if (!a) continue;
      if (a === 'crouch') this.setCrouch(!this.crouched);
      else if (a === 'sprint') {
        this.setCrouch(false);
        input.toggleSprint();
      }
      else if (HOLD.has(a)) {
        if (a === 'jump') this.setCrouch(false);
        this.held[i] = a as ActionId;
        input.setPad(a as ActionId, true);
      } else if (a === 'throwFish') {
        this.held[i] = a; // flies when the button is let go
        input.setPad(a, true);
        input.pushEdge(a);
      } else input.pushEdge(a === 'nextWeapon' ? 'wheelDown' : (a as EdgeAction));
    }
    if (this.crouched && !this.d.alive()) this.setCrouch(false);

    const move = stickPush(st.lx, st.ly);
    const lm = Math.hypot(st.lx, st.ly) || 1;
    const wheel = input.isDown('emoteWheel');
    if (wheel && move > 0) this.parked = true;
    else if (move <= 0) this.parked = false;
    const walk = this.parked ? 0 : move;
    input.padX = (st.lx / lm) * walk;
    input.padZ = (-st.ly / lm) * walk;

    const aim = stickPush(st.rx, st.ry);
    if (wheel) {
      const useR = aim >= move;
      this.d.wheel(useR ? st.rx : st.lx, useR ? st.ry : st.ly);
      return;
    }
    const help = s.padAssist ? this.d.assist(dt) : null;
    if (help && (aim > 0 || move > 0)) input.turn(help.yaw, help.pitch);
    this.rimT = aim >= 0.98 ? this.rimT + dt : 0;
    if (aim <= 0) return;
    const rm = Math.hypot(st.rx, st.ry);
    const boost = 1 + BOOST * Math.min(1, Math.max(0, this.rimT - 0.12) / BOOST_S) * (help ? 0 : 1);
    // fine near the centre, quick at the rim
    const v = Math.pow(aim, 1.8) * s.padSens * input.zoomFactor * (help ? help.slow : 1) * dt;
    input.turn((-st.rx / rm) * v * TURN_YAW * boost, (-st.ry / rm) * v * TURN_PITCH * (s.padInvertY ? -1 : 1));
  }
}
