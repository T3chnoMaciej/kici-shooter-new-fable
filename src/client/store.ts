/**
 * Kici-Shooter 67 - persistent profile + settings (localStorage).
 * Shared by menus, HUD and the game loop. No DOM besides localStorage.
 */
import type { ClassId, Cosmetics, EmoteId, Lang } from '../shared/types';
import { EMOTES } from '../shared/types';
import { outfitGuns, seedGuns, type GunProfile } from '../shared/gunsmith';
import { levelFromXp } from '../shared/progression';
import type { Quality } from './contracts';

export type ActionId =
  | 'forward' | 'back' | 'left' | 'right' | 'jump' | 'crouch' | 'walk' | 'sprint' | 'fire' | 'alt' | 'reload' | 'ability'
  | 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5' | 'slot6' | 'lastWeapon' | 'swapWeapon' | 'throwFish' | 'dropMine' | 'knife' | 'emoteWheel' | 'emote67'
  | 'chat' | 'scoreboard' | 'camera' | 'cats' | 'pause';

/** What a gamepad button may do: 'nextWeapon' stands in for the mouse wheel. '' = nothing. */
export type PadAction = ActionId | 'nextWeapon' | '';

/** Per button of the standard gamepad layout (gamepad.ts). Options (9) is always the pause. */
export const DEFAULT_PAD: PadAction[] = ['jump', 'crouch', 'reload', 'swapWeapon', 'dropMine', 'throwFish', 'alt', 'fire', 'scoreboard', 'pause', 'sprint', 'knife', 'emoteWheel', 'emote67', 'slot6', 'ability', '', 'cats'];
/** The defaults before (controls version 2). */
const PAD_V2: PadAction[] = ['jump', 'crouch', 'reload', 'nextWeapon', 'slot4', 'ability', 'alt', 'fire', 'scoreboard', 'pause', 'sprint', 'slot3', 'emoteWheel', 'slot5', 'lastWeapon', 'emote67', '', 'cats'];

/** KeyboardEvent.code values, or 'Mouse0' / 'Mouse1' / 'Mouse2'. */
export const DEFAULT_BINDINGS: Record<ActionId, string[]> = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  crouch: ['ControlLeft', 'KeyC'],
  walk: ['KeyZ'],
  sprint: ['ShiftLeft'],
  fire: ['Mouse0'],
  alt: ['Mouse2'],
  reload: ['KeyR'],
  ability: ['KeyE', 'KeyQ'],
  slot1: ['Digit1'],
  slot2: ['Digit2'],
  slot3: ['Digit3'],
  slot4: ['Digit4'],
  slot5: ['Digit5'],
  slot6: ['Digit6'],
  lastWeapon: [],
  swapWeapon: ['KeyF'],
  throwFish: ['KeyG'],
  dropMine: ['KeyX'],
  knife: ['Mouse1'],
  emoteWheel: ['KeyB'],
  emote67: ['KeyT'],
  chat: ['Enter', 'KeyY'],
  scoreboard: ['Tab'],
  camera: ['KeyV'],
  cats: ['KeyM'],
  pause: ['Escape', 'KeyP'],
};

export interface Settings {
  lang: Lang;
  /** Mouse sensitivity (1 = default). */
  sensitivity: number;
  /** Extra sensitivity multiplier while scoped. */
  zoomSensitivity: number;
  invertY: boolean;
  /** Phone: the right thumb is a stick (hold to keep turning) instead of a swipe pad. */
  aimStick: boolean;
  fov: number; // degrees, 70..110
  quality: Quality | 'auto';
  /** Render resolution scale 0.5..1 (of device pixels, capped). */
  renderScale: number;
  shadows: boolean;
  outlines: boolean;
  showFps: boolean;
  master: number; // 0..1
  sfx: number;
  music: number;
  voice: number;
  /** Start matches in third person. */
  thirdPerson: boolean;
  crosshair: 'dynamic' | 'dot' | 'cross' | 'paw';
  crosshairColor: string;
  /** Screen shake / flashing meme overlays intensity 0..1 (accessibility). */
  chaos: number;
  viewBob: boolean;
  bindings: Record<ActionId, string[]>;
  /** Version of the default controls these bindings were saved with (see upgradeControls). */
  controls: number;
  pad: PadAction[];
  /** Thumbstick turning speed (1 = default). */
  padSens: number;
  padInvertY: boolean;
  /** Aim assist for thumbsticks. */
  padAssist: boolean;
  padRumble: boolean;
}

export interface LocalRecord {
  name: string;
  bot: boolean;
  kills: number;
  deaths: number;
  wins: number;
  matches: number;
  score: number;
}

export interface ProfileStats {
  matches: number;
  wins: number;
  kills: number;
  deaths: number;
  headshots: number;
  bestStreak: number;
  true67: number;
  poopKills: number;
  fishKills: number;
  meleeKills: number;
  damage: number;
  score: number;
  playS: number;
}

export interface Profile extends GunProfile {
  profileId: string;
  name: string;
  xp: number;
  classId: ClassId;
  cosmetics: Cosmetics;
  /** Emotes assigned to the 8 wheel slots. */
  wheel: EmoteId[];
  stats: ProfileStats;
  /** Kills per class id (mastery). */
  classKills: Partial<Record<ClassId, number>>;
  /** Local (offline) leaderboard keyed by player name. */
  local: Record<string, LocalRecord>;
  lastServer: string;
  seenHowTo: boolean;
  /** Christmas event: bombki of the running season (shared/xmas.ts). */
  xmas: { season: string; bombki: number };
  /** Rewards from events, kept forever ("hat:santa"). */
  extras: string[];
  /** Offline setup remembered between sessions. */
  lastOffline: { mapId: string; bots: number; botLevel: 'kociak' | 'dachowiec' | 'sigma' };
}

const SETTINGS_KEY = 'kici67.settings.v1';
const PROFILE_KEY = 'kici67.profile.v1';

function uuid(): string {
  const c = globalThis.crypto;
  if (c && 'randomUUID' in c) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function detectLang(): Lang {
  const l = (globalThis.navigator?.language ?? 'pl').toLowerCase();
  return l.startsWith('pl') ? 'pl' : 'en';
}

export function defaultSettings(): Settings {
  return {
    lang: detectLang(),
    sensitivity: 1,
    zoomSensitivity: 1,
    invertY: false,
    aimStick: false,
    fov: 90,
    quality: 'auto',
    renderScale: 1,
    shadows: true,
    outlines: true,
    showFps: false,
    master: 0.8,
    sfx: 0.9,
    music: 0.55,
    voice: 1,
    thirdPerson: false,
    crosshair: 'dynamic',
    crosshairColor: '#ffffff',
    chaos: 1,
    viewBob: true,
    bindings: structuredClone(DEFAULT_BINDINGS),
    controls: CONTROLS_VERSION,
    pad: [...DEFAULT_PAD],
    padSens: 1,
    padInvertY: false,
    padAssist: true,
    padRumble: true,
  };
}

const DEFAULT_NAMES = ['Mruczek', 'Puszek', 'Filutek', 'Kluska', 'Pączek', 'Pierożek', 'Kotlet', 'Bigos', 'Ogórek', 'Rosół'];

export function defaultProfile(): Profile {
  return {
    profileId: uuid(),
    name: DEFAULT_NAMES[Math.floor(Math.random() * DEFAULT_NAMES.length)] + (10 + Math.floor(Math.random() * 90)),
    xp: 0,
    classId: 'psotka',
    cosmetics: { hat: 'none', skin: 'default', title: 'kociak' },
    wheel: [...EMOTES],
    stats: { matches: 0, wins: 0, kills: 0, deaths: 0, headshots: 0, bestStreak: 0, true67: 0, poopKills: 0, fishKills: 0, meleeKills: 0, damage: 0, score: 0, playS: 0 },
    classKills: {},
    local: {},
    lastServer: '',
    seenHowTo: false,
    xmas: { season: '', bombki: 0 },
    extras: [],
    guns: {},
    gear: {},
    lastOffline: { mapId: '', bots: 8, botLevel: 'dachowiec' },
  };
}

const isRecord = (v: unknown): boolean => typeof v === 'object' && v !== null && !Array.isArray(v);

function read<T>(key: string): Partial<T> | null {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    return raw ? (JSON.parse(raw) as Partial<T>) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full / unavailable - progress just is not persisted */
  }
}

const CONTROLS_VERSION = 3;

function upgradeControls(out: Settings, saved: Partial<Settings>): void {
  if ((saved.controls ?? 1) < 2) bringSprint(out, saved);
  bringQuickUse(out, saved);
}

/**
 * Version 3: triangle swaps the two guns, L1 / R1 throw at once, R3 hits at once, the ability moves to the d-pad.
 * Keys and buttons the player had changed stay what they are.
 */
function bringQuickUse(out: Settings, saved: Partial<Settings>): void {
  const b = out.bindings;
  const old = saved.bindings;
  if (old) {
    const take = (to: ActionId, from: ActionId, code: string): void => {
      if (old[to]) return;
      b[to] = b[from].includes(code) ? [code] : [];
      b[from] = b[from].filter((c) => c !== code);
    };
    take('throwFish', 'slot4', 'KeyG');
    take('dropMine', 'slot5', 'KeyX');
    take('swapWeapon', 'lastWeapon', 'KeyF');
    if (!old.knife && (Object.keys(b) as ActionId[]).some((a) => a !== 'knife' && b[a].includes('Mouse1'))) b.knife = [];
  }
  if (!Array.isArray(saved.pad)) return;
  const mine = out.pad;
  const next = mine.map((a, i) => (a === PAD_V2[i] ? DEFAULT_PAD[i] : a));
  // never lose the ability because its new button was already taken
  if (mine.includes('ability') && !next.includes('ability')) next[mine.indexOf('ability')] = 'ability';
  out.pad = next;
}

/** Version 2 brought the sprint: it gets Shift and L3 from walking and the 67 dance, unless the player had moved those. */
function bringSprint(out: Settings, saved: Partial<Settings>): void {
  const b = out.bindings;
  const old = saved.bindings;
  if (old && !old.sprint) {
    const others = (code: string, but: ActionId[]): boolean => (Object.keys(b) as ActionId[]).some((a) => !but.includes(a) && b[a].includes(code));
    if (others('ShiftLeft', ['walk', 'sprint'])) b.sprint = [];
    else {
      const rest = (old.walk ?? ['ShiftLeft']).filter((c) => c !== 'ShiftLeft');
      b.walk = rest.length || others('KeyZ', ['walk']) ? rest : ['KeyZ'];
    }
  }
  if (Array.isArray(saved.pad) && !out.pad.includes('sprint') && out.pad[10] === 'emote67') {
    out.pad[10] = 'sprint';
    if (out.pad[15] === 'camera') out.pad[15] = 'emote67';
  }
}

export function loadSettings(): Settings {
  const d = defaultSettings();
  const s = read<Settings>(SETTINGS_KEY);
  if (!s) return d;
  const out = { ...d, ...s } as Settings;
  out.bindings = { ...d.bindings, ...(s.bindings ?? {}) };
  if (!Array.isArray(out.pad) || out.pad.length !== d.pad.length) out.pad = d.pad;
  if ((s.controls ?? 1) < CONTROLS_VERSION) upgradeControls(out, s);
  out.controls = CONTROLS_VERSION;
  return out;
}

export function saveSettings(s: Settings): void {
  write(SETTINGS_KEY, s);
}

export function loadProfile(): Profile {
  const d = defaultProfile();
  const p = read<Profile>(PROFILE_KEY);
  if (!p) {
    write(PROFILE_KEY, d);
    return d;
  }
  const out = { ...d, ...p } as Profile;
  out.stats = { ...d.stats, ...(p.stats ?? {}) };
  out.cosmetics = { ...d.cosmetics, ...(p.cosmetics ?? {}) };
  out.lastOffline = { ...d.lastOffline, ...(p.lastOffline ?? {}) };
  if (!Array.isArray(out.extras)) out.extras = [];
  if (!isRecord(out.gear)) out.gear = {};
  if (!isRecord(p.guns)) {
    out.guns = seedGuns(out.classKills);
    outfitGuns(out);
  }
  if (!Array.isArray(out.wheel) || out.wheel.length !== 8) out.wheel = [...EMOTES];
  return out;
}

export function saveProfile(p: Profile): void {
  write(PROFILE_KEY, p);
}

export function profileLevel(p: Profile): number {
  return levelFromXp(p.xp).level;
}
