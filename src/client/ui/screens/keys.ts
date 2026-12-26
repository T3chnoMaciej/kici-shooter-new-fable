/** Kici-Shooter 67 - friendly names for KeyboardEvent.code / mouse button bindings + action labels. */
import { registerStrings, t } from '../../i18n';
import type { ActionId, PadAction } from '../../store';

registerStrings({
  'key.Space': { pl: 'Spacja', en: 'Space' },
  'key.ShiftLeft': { pl: 'Lewy Shift', en: 'Left Shift' },
  'key.ShiftRight': { pl: 'Prawy Shift', en: 'Right Shift' },
  'key.ControlLeft': { pl: 'Lewy Ctrl', en: 'Left Ctrl' },
  'key.ControlRight': { pl: 'Prawy Ctrl', en: 'Right Ctrl' },
  'key.AltLeft': { pl: 'Lewy Alt', en: 'Left Alt' },
  'key.AltRight': { pl: 'Prawy Alt', en: 'Right Alt' },
  'key.MetaLeft': { pl: 'Lewy Cmd', en: 'Left Cmd' },
  'key.MetaRight': { pl: 'Prawy Cmd', en: 'Right Cmd' },
  'key.Enter': { pl: 'Enter', en: 'Enter' },
  'key.NumpadEnter': { pl: 'Num Enter', en: 'Num Enter' },
  'key.Tab': { pl: 'Tab', en: 'Tab' },
  'key.Escape': { pl: 'Esc', en: 'Esc' },
  'key.Backspace': { pl: 'Backspace', en: 'Backspace' },
  'key.CapsLock': { pl: 'Caps Lock', en: 'Caps Lock' },
  'key.Delete': { pl: 'Delete', en: 'Delete' },
  'key.Insert': { pl: 'Insert', en: 'Insert' },
  'key.Home': { pl: 'Home', en: 'Home' },
  'key.End': { pl: 'End', en: 'End' },
  'key.PageUp': { pl: 'Page Up', en: 'Page Up' },
  'key.PageDown': { pl: 'Page Down', en: 'Page Down' },
  'key.Mouse0': { pl: 'LPM', en: 'LMB' },
  'key.Mouse1': { pl: 'Kółko', en: 'Wheel click' },
  'key.Mouse2': { pl: 'PPM', en: 'RMB' },
  'key.Mouse3': { pl: 'Mysz 4', en: 'Mouse 4' },
  'key.Mouse4': { pl: 'Mysz 5', en: 'Mouse 5' },
  'key.none': { pl: '-', en: '-' },

  'act.forward': { pl: 'Do przodu', en: 'Move forward' },
  'act.back': { pl: 'Do tyłu', en: 'Move back' },
  'act.left': { pl: 'W lewo', en: 'Strafe left' },
  'act.right': { pl: 'W prawo', en: 'Strafe right' },
  'act.jump': { pl: 'Skok', en: 'Jump' },
  'act.crouch': { pl: 'Kucanie', en: 'Crouch' },
  'act.walk': { pl: 'Skradanie (cicho i celnie)', en: 'Walk (silent + accurate)' },
  'act.sprint': { pl: 'Sprint', en: 'Sprint' },
  'act.fire': { pl: 'Strzał', en: 'Fire' },
  'act.alt': { pl: 'Celowanie / luneta', en: 'Aim / scope' },
  'act.reload': { pl: 'Przeładowanie', en: 'Reload' },
  'act.ability': { pl: 'Kocia zdolność', en: 'Cat ability' },
  'act.slot1': { pl: 'Broń główna', en: 'Primary weapon' },
  'act.slot2': { pl: 'Psik (pistolet na wodę)', en: 'Squirt (water pistol)' },
  'act.slot3': { pl: 'Ogórek', en: 'Cucumber' },
  'act.slot4': { pl: 'Śledź wybuchowy', en: 'Explosive herring' },
  'act.slot5': { pl: 'Kupa-mina', en: 'Poop mine' },
  'act.slot6': { pl: 'Tęczowe Działo', en: 'Rainbow Cannon' },
  'act.lastWeapon': { pl: 'Ostatnio trzymana rzecz', en: 'Last held thing' },
  'act.swapWeapon': { pl: 'Zamiana: karabin / pistolet', en: 'Swap: gun / pistol' },
  'act.throwFish': { pl: 'Rzut śledziem', en: 'Throw a herring' },
  'act.dropMine': { pl: 'Podłożenie kupy-miny', en: 'Plant a poop mine' },
  'act.knife': { pl: 'Szybki cios ogórkiem', en: 'Quick cucumber hit' },
  'act.nextWeapon': { pl: 'Następna broń', en: 'Next weapon' },
  'act.nothing': { pl: '- nic -', en: '- nothing -' },
  'act.emoteWheel': { pl: 'Koło tańców', en: 'Emote wheel' },
  'act.emote67': { pl: 'Taniec SIX SEVEN', en: 'SIX SEVEN dance' },
  'act.chat': { pl: 'Czat', en: 'Chat' },
  'act.scoreboard': { pl: 'Tabela wyników', en: 'Scoreboard' },
  'act.camera': { pl: 'Kamera 1. / 3. osoba', en: 'Camera 1st / 3rd person' },
  'act.cats': { pl: 'Zmiana kota', en: 'Change cat' },
  'act.pause': { pl: 'Pauza', en: 'Pause' },
});

const ARROWS: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
const SYMBOLS: Record<string, string> = {
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
};

/** Human readable name of a binding code (KeyboardEvent.code or 'MouseN'). */
export function keyName(code: string | undefined): string {
  if (!code) return t('key.none');
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  if (code.startsWith('Numpad') && code !== 'NumpadEnter') return 'Num ' + code.slice(6);
  if (/^F\d{1,2}$/.test(code)) return code;
  if (ARROWS[code]) return ARROWS[code];
  if (SYMBOLS[code]) return SYMBOLS[code];
  const key = 'key.' + code;
  const name = t(key);
  return name === key ? code : name;
}

export function actionName(a: PadAction): string {
  return t('act.' + (a || 'nothing'));
}

/** What a gamepad button can be set to (sticks move and look, options pauses, a chat needs a keyboard). */
export const PAD_ACTIONS: PadAction[] = ['fire', 'alt', 'jump', 'crouch', 'reload', 'ability', 'swapWeapon', 'throwFish', 'dropMine', 'knife', 'nextWeapon', 'lastWeapon', 'slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6', 'sprint', 'walk', 'emote67', 'emoteWheel', 'scoreboard', 'camera', 'cats', ''];

export const ACTION_GROUPS: { id: string; actions: ActionId[] }[] = [
  { id: 'move', actions: ['forward', 'back', 'left', 'right', 'jump', 'crouch', 'sprint', 'walk'] },
  { id: 'fight', actions: ['fire', 'alt', 'reload', 'ability', 'swapWeapon', 'throwFish', 'dropMine', 'knife', 'slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6', 'lastWeapon'] },
  { id: 'meme', actions: ['emote67', 'emoteWheel', 'chat', 'scoreboard', 'camera', 'cats', 'pause'] },
];
