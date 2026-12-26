/** Kici-Shooter 67 - is a gamepad the thing in the player's hands right now, and what its buttons are called. */
import { t, registerStrings } from './i18n';
import type { PadAction, Settings } from './store';

registerStrings({ 'pad.touchpad': { pl: 'Panel dotykowy', en: 'Touchpad' } });

const NAMES = ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', '↑', '↓', '←', '→', 'PS'];

let active = false;
let ready = false;

/** True once the game may ask the browser for pads (iOS: after the first tap, see gamepad.ts). */
export const padsReady = (): boolean => ready;
export function setPadsReady(): void {
  ready = true;
}

export const padActive = (): boolean => active;

/** `html.is-pad` hides the thumb buttons and shows the pad hints. */
export function setPadActive(on: boolean): void {
  active = on;
  document.documentElement.classList.toggle('is-pad', on);
}

export const padButtonName = (i: number): string => NAMES[i] ?? t('pad.touchpad');

/** Button label of an action while the pad is in use, '' otherwise (or when nothing is bound to it). */
export function padHint(s: Settings, action: PadAction): string {
  if (!active) return '';
  const i = s.pad.indexOf(action);
  return i < 0 ? '' : padButtonName(i);
}
