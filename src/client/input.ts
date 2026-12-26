/**
 * Kici-Shooter 67 - keyboard / mouse input with rebindable actions and pointer lock.
 * Produces InputSample for the net layer and edge-triggered UI actions for the game loop.
 */
import { BTN, type EmoteId } from '../shared/types';
import type { InputSample } from './contracts';
import { SCOPE_FOV } from '../shared/constants';
import { isTouch } from './platform';
import type { ActionId, Settings } from './store';

const HOLD_BUTTONS: [ActionId, number][] = [
  ['fire', BTN.FIRE],
  ['alt', BTN.ALT],
  ['jump', BTN.JUMP],
  ['crouch', BTN.CROUCH],
  ['reload', BTN.RELOAD],
  ['ability', BTN.ABILITY],
  ['walk', BTN.WALK],
  ['sprint', BTN.SPRINT],
];

/** Actions that fire once per press and are consumed by the game loop. */
export type EdgeAction = 'chat' | 'camera' | 'cats' | 'pause' | 'emote67' | 'lastWeapon' | 'swapWeapon' | 'throwFish' | 'dropMine' | 'knife' | 'wheelUp' | 'wheelDown' | 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5' | 'slot6';

export class Input {
  yaw = 0;
  pitch = 0;
  /** Last word on every tick of input (quick throws, game.ts). */
  onSample: ((s: InputSample) => void) | null = null;
  /** Desired weapon slot. */
  slot = 0;
  prevSlot = 1;
  /** Look delta accumulated since the last consumeLook() (radians). */
  lookDX = 0;
  lookDY = 0;
  /** When false all gameplay input reads as idle (menus, chat, paused). */
  enabled = false;
  /** Field of view while looking through a sight, 0 = not zoomed: the view turns slower. */
  zoomFov = 0;
  locked = false;
  /** On-screen joystick, a unit vector or 0 (touch.ts). */
  stickX = 0;
  stickZ = 0;
  /** Left stick of a gamepad, length 0..1 (gamepad.ts). */
  padX = 0;
  padZ = 0;
  /** Fired when the pointer lock is lost without us asking (Esc pressed by the browser). */
  onLockLost: (() => void) | null = null;
  /** Fired on first user gesture (to unlock audio). */
  onGesture: (() => void) | null = null;

  private settings: Settings;
  private readonly down = new Set<string>();
  /** Actions held by on-screen buttons. */
  private readonly virtual = new Set<ActionId>();
  /** Actions held by gamepad buttons. */
  private readonly pad = new Set<ActionId>();
  private readonly codeToActions = new Map<string, ActionId[]>();
  private readonly edges: EdgeAction[] = [];
  private pendingEmote: EmoteId | '' = '';
  private expectUnlock = false;
  /** Sprint switched on with one press (gamepad L3): lasts until the kitty stops, shoots, aims or crouches. */
  private sprinting = false;
  /** Buttons pressed and released between two ticks still register for one tick. */
  private tapped = 0;

  constructor(private readonly canvas: HTMLCanvasElement, settings: Settings) {
    this.settings = settings;
    this.rebuild();
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    // iOS only unlocks audio from a finger going up
    window.addEventListener('touchend', () => this.onGesture?.(), true);
    window.addEventListener('mousedown', (e) => this.onMouse(e, true));
    window.addEventListener('mouseup', (e) => this.onMouse(e, false));
    window.addEventListener('mousemove', (e) => this.onMove(e));
    window.addEventListener('wheel', (e) => this.onWheel(e), { passive: true });
    window.addEventListener('blur', () => this.down.clear());
    window.addEventListener('contextmenu', (e) => {
      if (this.locked || this.enabled) e.preventDefault();
    });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === this.canvas;
      if (was && !this.locked) {
        this.down.clear();
        if (!this.expectUnlock) this.onLockLost?.();
      }
      this.expectUnlock = false;
    });
  }

  setSettings(s: Settings): void {
    this.settings = s;
    this.rebuild();
  }

  private rebuild(): void {
    this.codeToActions.clear();
    const b = this.settings.bindings;
    for (const action of Object.keys(b) as ActionId[]) {
      for (const code of b[action] ?? []) {
        const list = this.codeToActions.get(code) ?? [];
        list.push(action);
        this.codeToActions.set(code, list);
      }
    }
  }

  lock(): void {
    if (this.locked || isTouch) return;
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      /* pointer lock unavailable (headless / denied) - game still works with keyboard */
    }
  }

  unlock(): void {
    if (!this.locked) return;
    this.expectUnlock = true;
    document.exitPointerLock();
  }

  isDown(action: ActionId): boolean {
    if (this.virtual.has(action) || this.pad.has(action)) return true;
    for (const code of this.settings.bindings[action] ?? []) if (this.down.has(code)) return true;
    return false;
  }

  /** Returns and clears queued edge actions. */
  drainEdges(): EdgeAction[] {
    if (!this.edges.length) return this.edges;
    return this.edges.splice(0, this.edges.length);
  }

  /** Holds / releases an action from an on-screen button. */
  setVirtual(action: ActionId, on: boolean): void {
    this.hold(this.virtual, action, on);
  }

  /** The same for a gamepad button. */
  setPad(action: ActionId, on: boolean): void {
    this.hold(this.pad, action, on);
  }

  private hold(set: Set<ActionId>, action: ActionId, on: boolean): void {
    if (!on) {
      set.delete(action);
      return;
    }
    if (set.has(action)) return;
    set.add(action);
    if (this.enabled) for (const [a, bit] of HOLD_BUTTONS) if (a === action) this.tapped |= bit;
  }

  releaseVirtual(): void {
    this.virtual.clear();
    this.stickX = this.stickZ = 0;
  }

  /** One press starts the sprint, the next one ends it, like in the big shooters. */
  toggleSprint(): void {
    this.sprinting = !this.sprinting;
  }

  releasePad(): void {
    this.pad.clear();
    this.sprinting = false;
    this.padX = this.padZ = 0;
  }

  pushEdge(a: EdgeAction): void {
    this.edges.push(a);
  }

  queueEmote(id: EmoteId): void {
    this.pendingEmote = id;
  }

  consumeLook(out: { dx: number; dy: number }): void {
    out.dx = this.lookDX;
    out.dy = this.lookDY;
    this.lookDX = 0;
    this.lookDY = 0;
  }

  /** Sets the desired weapon slot (remembers the previous for quick switch). */
  selectSlot(slot: number): void {
    if (slot === this.slot) return;
    this.prevSlot = this.slot;
    this.slot = slot;
  }

  /** One tick of input for the simulation. */
  readonly sample = (): InputSample => {
    let buttons = 0;
    let moveX = 0;
    let moveZ = 0;
    if (this.enabled) {
      for (const [action, bit] of HOLD_BUTTONS) if (this.isDown(action)) buttons |= bit;
      buttons |= this.tapped;
      if (this.isDown('forward')) moveZ += 1;
      if (this.isDown('back')) moveZ -= 1;
      if (this.isDown('right')) moveX += 1;
      if (this.isDown('left')) moveX -= 1;
      moveX += this.stickX + this.padX;
      moveZ += this.stickZ + this.padZ;
      if (this.sprinting) {
        if (moveZ <= 0.3 || buttons & (BTN.FIRE | BTN.ALT | BTN.CROUCH)) this.sprinting = false;
        else buttons |= BTN.SPRINT;
      }
    }
    this.tapped = 0;
    const emote = this.pendingEmote;
    this.pendingEmote = '';
    const s: InputSample = { moveX, moveZ, yaw: this.yaw, pitch: this.pitch, buttons, weapon: this.slot, emote };
    this.onSample?.(s);
    return s;
  };

  /** True when the event hit an interactive UI element (so it must not fire the gun / grab the pointer). */
  static isUiTarget(e: Event): boolean {
    const t = e.target as HTMLElement | null;
    return !!t && typeof t.closest === 'function' && !!t.closest('button, input, select, textarea, a, label, [role="button"], [data-ui]');
  }

  private isTyping(e: Event): boolean {
    const t = e.target as HTMLElement | null;
    return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  }

  private press(code: string, isDown: boolean, e: Event): void {
    const actions = this.codeToActions.get(code);
    if (isDown) {
      if (this.down.has(code)) return;
      this.down.add(code);
      if (!actions) return;
      for (const a of actions) {
        if (a === 'pause' || a === 'chat' || a === 'camera' || a === 'cats' || a === 'emote67' || a === 'lastWeapon' || a === 'swapWeapon' || a === 'throwFish' || a === 'dropMine' || a === 'knife' || a.startsWith('slot')) {
          this.edges.push(a as EdgeAction);
        }
        if (this.enabled) {
          for (const [action, bit] of HOLD_BUTTONS) if (action === a) this.tapped |= bit;
        }
      }
      if (this.enabled && actions.length) e.preventDefault();
    } else {
      this.down.delete(code);
    }
  }

  private onKey(e: KeyboardEvent, isDown: boolean): void {
    if (isDown) this.onGesture?.();
    if (this.isTyping(e)) {
      if (!isDown) this.down.delete(e.code);
      return;
    }
    if (e.code === 'Tab' && (this.enabled || this.locked)) e.preventDefault();
    if (isDown && e.repeat) {
      if (this.enabled) e.preventDefault();
      return;
    }
    this.press(e.code, isDown, e);
  }

  private onMouse(e: MouseEvent, isDown: boolean): void {
    if (isDown) this.onGesture?.();
    if (isTouch) return; // mouse events made up from taps
    if (!this.enabled && isDown) return;
    if (isDown && !this.locked && Input.isUiTarget(e)) return;
    this.press('Mouse' + e.button, isDown, e);
  }

  private onMove(e: MouseEvent): void {
    if (!this.locked || !this.enabled) return;
    // Some browsers report huge spikes when the pointer lock starts; clamp them.
    const mx = Math.max(-250, Math.min(250, e.movementX || 0));
    const my = Math.max(-250, Math.min(250, e.movementY || 0));
    this.lookBy(mx, my);
  }

  /** Turns the head by a mouse-like delta in pixels. */
  lookBy(mx: number, my: number): void {
    if (!this.enabled) return;
    const s = 0.0022 * this.settings.sensitivity * this.zoomFactor;
    this.turn(-mx * s, -my * s * (this.settings.invertY ? -1 : 1));
  }

  /** Turning speed multiplier of the sight in use. */
  get zoomFactor(): number {
    if (!this.zoomFov) return 1;
    return (this.zoomFov < SCOPE_FOV ? 0.32 : Math.min(1, this.zoomFov / 90)) * this.settings.zoomSensitivity;
  }

  /** Turns the head by radians (positive = left / up). */
  turn(dx: number, dy: number): void {
    if (!this.enabled) return;
    this.yaw += dx;
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch + dy));
    this.lookDX += dx;
    this.lookDY += dy;
  }

  private onWheel(e: WheelEvent): void {
    if (!this.enabled || !this.locked) return;
    const d = e.deltaY || e.deltaX; // Shift (the sprint) may turn the wheel sideways
    if (d) this.edges.push(d > 0 ? 'wheelDown' : 'wheelUp');
  }
}
