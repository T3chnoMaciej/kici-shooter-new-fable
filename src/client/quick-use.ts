/**
 * Kici-Shooter 67 - quick throws, mines and the cucumber, like in the big shooters: one button throws and the gun is
 * back in the paws by itself. It only plays the buttons a player would press (switch, fire, switch back), so the
 * simulation and the server see nothing special. Runs once per client tick, inside Input.sample.
 */
import { WEAPONS } from '../shared/defs';
import { BTN, SLOT, type PlayerCore, type WeaponId } from '../shared/types';
import type { InputSample } from './contracts';

/** Ticks the paw stays out after the throw / hit before the gun comes back (the swing has to be seen). */
const AFTER_THROW = 9;
const AFTER_HIT = 15;
/** Gives up when nothing happened for this long: a mine wants the ground, a herring may be cooked in the hand. */
const PATIENCE = 90;

export class QuickUse {
  /** Slot in use, -1 = nothing going on. */
  slot = -1;
  private held = false;
  private t = 0;
  private done = -1;
  /** Fire was pressed for THIS use: the cooldown of the one before does not count. */
  private clicked = false;

  get active(): boolean {
    return this.slot >= 0;
  }

  /** `hold` = the button is still down: a herring flies when it is let go, so there is time to aim. */
  start(slot: number, hold: boolean): void {
    if (this.active && this.done < 0) return;
    this.slot = slot;
    this.held = hold && slot === SLOT.FISH;
    this.t = 0;
    this.done = -1;
    this.clicked = false;
  }

  release(slot: number): void {
    if (this.slot === slot) this.held = false;
  }

  cancel(): void {
    this.slot = -1;
    this.held = false;
  }

  /** Rewrites one tick of input while a quick use runs. `s.weapon` is the gun to come back to. */
  apply(s: InputSample, core: PlayerCore | null, alive: boolean): void {
    if (!this.active) return;
    if (!core || !alive || core.frozen) {
      this.cancel();
      return;
    }
    const slot = this.slot;
    if (this.done >= 0) {
      // let go of the trigger for a moment, then the gun
      s.buttons &= ~(BTN.FIRE | BTN.ALT);
      if (this.done-- > 0) s.weapon = slot;
      else this.cancel();
      return;
    }
    this.t++;
    if (this.held) this.t = Math.min(this.t, 2);
    else if (this.t > PATIENCE) {
      this.cancel();
      return;
    }
    s.weapon = slot;
    s.buttons &= ~(BTN.FIRE | BTN.ALT);
    const ready = core.weapon === slot && core.switchTo < 0;
    if (this.clicked && (!ready || core.fireCd > 0)) {
      // it flew (the last one makes the sim switch to the gun by itself)
      this.done = WEAPONS[core.weapons[slot] as WeaponId]?.kind === 'melee' ? AFTER_HIT : AFTER_THROW;
      return;
    }
    if (!ready || core.fireCd > 0) return;
    // a click every other tick: throws and mines only listen to the press
    if (!this.held && (core.lastButtons & BTN.FIRE) === 0) {
      s.buttons |= BTN.FIRE;
      this.clicked = true;
    }
  }
}
