/**
 * Kici-Shooter 67 - "Kuźnia zabawek": every gun levels up by being used and unlocks attachments.
 *
 * A gun's level makes it steadier (spread and recoil, never damage); attachments go one per slot.
 * What a player brings into a match travels as a short canonical code per gun ("7.rolka.gumka"), lives in
 * PlayerCore.kits and turns the factory WeaponDef into a tuned one - the same on the server, in the client
 * prediction and in the UI. Pure TS: no DOM / Node imports.
 */
import { CLASSES, CLASS_IDS, WEAPONS } from './defs';
import type { ClassId, L10n, MatchResult, WeaponDef, WeaponId } from './types';

export const MAX_GUN_LEVEL = 10;
/** Each level above the first takes this much off the spread and the recoil. */
export const STEADY_PER_LEVEL = 0.03;

export type GunSlot = 'lufa' | 'chwyt' | 'magazynek' | 'celownik';
export type GunModId = 'rolka' | 'recznik' | 'proca' | 'gumka' | 'lapki' | 'miska' | 'tasma' | 'kapsel';

export interface GunMod {
  id: GunModId;
  slot: GunSlot;
  name: L10n;
  /** What it does, in numbers a kitty understands. */
  desc: L10n;
  /** Changes a private copy of the weapon definition. */
  apply(d: WeaponDef): void;
}

const deg = (x: number): number => (x * Math.PI) / 180;
const scaleRecoil = (d: WeaponDef, k: number): void => {
  d.recoilPattern = d.recoilPattern.map(([y, p]): [number, number] => [y * k, p * k]);
};

export const GUN_SLOTS: { id: GunSlot; name: L10n }[] = [
  { id: 'lufa', name: { pl: 'Lufa', en: 'Barrel' } },
  { id: 'chwyt', name: { pl: 'Chwyt', en: 'Grip' } },
  { id: 'magazynek', name: { pl: 'Magazynek', en: 'Magazine' } },
  { id: 'celownik', name: { pl: 'Celownik', en: 'Sight' } },
];

export const GUN_MODS: Record<GunModId, GunMod> = {
  rolka: {
    id: 'rolka',
    slot: 'lufa',
    name: { pl: 'Rolka po papierze', en: 'Toilet roll tube' },
    desc: { pl: 'Dłuższa lufa. Rozrzut -30%.', en: 'A longer barrel. Spread -30%.' },
    apply(d) {
      d.spreadBase *= 0.7;
      d.spreadPerShot *= 0.7;
      d.spreadMax *= 0.7;
    },
  },
  recznik: {
    id: 'recznik',
    slot: 'lufa',
    name: { pl: 'Rolka po ręczniku', en: 'Kitchen roll tube' },
    desc: { pl: 'Bardzo długa lufa. Zasięg +50%, rozrzut -10%.', en: 'A very long barrel. Range +50%, spread -10%.' },
    apply(d) {
      d.falloffStart *= 1.5;
      d.falloffEnd *= 1.5;
      d.spreadBase *= 0.9;
      d.spreadPerShot *= 0.9;
      d.spreadMax *= 0.9;
    },
  },
  proca: {
    id: 'proca',
    slot: 'lufa',
    name: { pl: 'Guma od majtek', en: 'Underpants elastic' },
    desc: { pl: 'Pocisk leci o 25% szybciej.', en: 'Shots fly 25% faster.' },
    apply(d) {
      if (d.projectile) d.projectile.speed *= 1.25;
    },
  },
  gumka: {
    id: 'gumka',
    slot: 'chwyt',
    name: { pl: 'Gumka recepturka', en: 'Rubber band' },
    desc: { pl: 'Trzyma lufę w dole. Odrzut -30%.', en: 'Keeps the barrel down. Recoil -30%.' },
    apply(d) {
      scaleRecoil(d, 0.7);
    },
  },
  lapki: {
    id: 'lapki',
    slot: 'chwyt',
    name: { pl: 'Miękkie łapki', en: 'Soft paws' },
    desc: { pl: 'Strzelanie w biegu i w skoku: rozrzut -45%.', en: 'Shooting on the run and in the air: spread -45%.' },
    apply(d) {
      d.spreadMove *= 0.55;
      d.spreadAir *= 0.55;
    },
  },
  miska: {
    id: 'miska',
    slot: 'magazynek',
    name: { pl: 'Większa miska', en: 'Bigger bowl' },
    desc: { pl: 'Magazynek większy o jedną trzecią.', en: 'The magazine holds a third more.' },
    apply(d) {
      d.clip = Math.ceil((d.clip * 4) / 3);
    },
  },
  tasma: {
    id: 'tasma',
    slot: 'magazynek',
    name: { pl: 'Dwie miski na taśmę', en: 'Two bowls and duct tape' },
    desc: { pl: 'Przeładowanie szybsze o 30%.', en: 'Reloading takes 30% less.' },
    apply(d) {
      d.reloadS *= 0.7;
    },
  },
  kapsel: {
    id: 'kapsel',
    slot: 'celownik',
    name: { pl: 'Kolimator z kapsla', en: 'Bottle cap sight' },
    desc: { pl: 'Celowanie z przybliżeniem: rozrzut -50%, ale kotek idzie wolniej.', en: 'Aim down the sight: spread -50%, but the kitty walks slower.' },
    apply(d) {
      d.zoomFov = 62;
      d.zoomSpread = 0.5;
    },
  },
};

export interface GunUnlock {
  level: number;
  mod: GunMod;
}

const track = (...list: [number, GunModId][]): GunUnlock[] => list.map(([level, id]) => ({ level, mod: GUN_MODS[id] }));

/** What each gun unlocks and when. Only guns listed here level up. */
export const GUN_TRACKS: Partial<Record<WeaponId, GunUnlock[]>> = {
  miauk47: track([2, 'rolka'], [3, 'gumka'], [4, 'kapsel'], [5, 'miska'], [6, 'lapki'], [7, 'tasma'], [9, 'recznik']),
  klebkomiot: track([2, 'rolka'], [3, 'gumka'], [5, 'miska'], [6, 'lapki'], [7, 'tasma'], [9, 'recznik']),
  psikacze: track([2, 'rolka'], [3, 'gumka'], [5, 'miska'], [6, 'lapki'], [7, 'tasma'], [9, 'recznik']),
  laser: track([2, 'lapki'], [4, 'tasma'], [6, 'miska'], [8, 'rolka']),
  rybomiot: track([2, 'proca'], [4, 'tasma'], [6, 'miska']),
  drapaki: track([2, 'proca'], [3, 'gumka'], [5, 'miska'], [7, 'tasma']),
  kapciomiot: track([2, 'rolka'], [4, 'tasma'], [6, 'miska'], [8, 'recznik']),
  psik: track([2, 'rolka'], [3, 'gumka'], [4, 'kapsel'], [5, 'miska'], [6, 'lapki'], [7, 'tasma']),
};
export const GUN_IDS = Object.keys(GUN_TRACKS) as WeaponId[];
export const isGun = (id: string): id is WeaponId => Object.prototype.hasOwnProperty.call(GUN_TRACKS, id);

// ---------------------------------------------------------------------------
// Gun XP
// ---------------------------------------------------------------------------

/** XP of one frag / of a headshot frag on top / of one point of damage. */
export const GUN_XP_KILL = 10;
export const GUN_XP_HEAD = 5;
export const GUN_XP_DAMAGE = 0.1;
/** Frags from before guns had levels count this much for the class's own gun. */
const GUN_XP_OLD_KILL = 20;

/** XP needed to go from `level` to `level + 1`: the first one comes with the first match. */
export const gunXpForLevel = (level: number): number => 150 + 100 * (level - 1);

export function gunLevel(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let left = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
  while (level < MAX_GUN_LEVEL) {
    const need = gunXpForLevel(level);
    if (left < need) return { level, into: left, need };
    left -= need;
    level++;
  }
  return { level: MAX_GUN_LEVEL, into: 0, need: 0 };
}

// ---------------------------------------------------------------------------
// Kit codes: "<level>.<mod>.<mod>", '' = straight from the factory
// ---------------------------------------------------------------------------

/** What a player brings into the match. A gun that is missing here is a factory one. */
export type Kits = Partial<Record<WeaponId, string>>;

/** Canonical code: the level clamped, only mods this gun has unlocked at that level, one per slot, in track order. */
export function kitCode(weapon: string, level: number, mods: readonly string[]): string {
  const list = isGun(weapon) ? GUN_TRACKS[weapon] : undefined;
  if (!list) return '';
  const lvl = Number.isFinite(level) ? Math.min(MAX_GUN_LEVEL, Math.max(1, Math.floor(level))) : 1;
  const taken = new Set<GunSlot>();
  let code = '';
  for (const u of list) {
    if (u.level > lvl || taken.has(u.mod.slot) || !mods.includes(u.mod.id)) continue;
    taken.add(u.mod.slot);
    code += '.' + u.mod.id;
  }
  return lvl > 1 ? lvl + code : '';
}

/** Whatever came over the network -> canonical codes. Never throws. */
export function sanitizeKits(v: unknown): Kits {
  const out: Kits = {};
  if (typeof v !== 'object' || v === null) return out;
  for (const id of GUN_IDS) {
    const raw = Object.prototype.hasOwnProperty.call(v, id) ? (v as Record<string, unknown>)[id] : undefined;
    if (typeof raw !== 'string' || raw.length > 48) continue;
    const [lvl, ...mods] = raw.split('.');
    const code = /^\d{1,2}$/.test(lvl) ? kitCode(id, Number(lvl), mods) : '';
    if (code) out[id] = code;
  }
  return out;
}

const tuned = new Map<string, WeaponDef>();

/** The weapon as this kit makes it. `code` must be canonical ('' / undefined = factory). Cached: never mutate the result. */
export function tunedWeapon(id: WeaponId, code: string | undefined): WeaponDef {
  const base = WEAPONS[id];
  if (!code) return base;
  const key = id + ' ' + code;
  let d = tuned.get(key);
  if (d) return d;
  d = { ...base, projectile: base.projectile ? { ...base.projectile } : undefined };
  const [lvl, ...mods] = code.split('.');
  const steady = 1 - STEADY_PER_LEVEL * (Number(lvl) - 1);
  d.spreadBase *= steady;
  d.spreadMove *= steady;
  d.spreadAir *= steady;
  d.spreadPerShot *= steady;
  d.spreadMax *= steady;
  scaleRecoil(d, steady);
  for (const m of mods) GUN_MODS[m as GunModId]?.apply(d);
  tuned.set(key, d);
  return d;
}

// ---------------------------------------------------------------------------
// The player's profile (client/store.ts)
// ---------------------------------------------------------------------------

export interface GunProfile {
  /** XP per gun. */
  guns: Partial<Record<WeaponId, number>>;
  /** Attachments put on each gun. */
  gear: Partial<Record<WeaponId, string[]>>;
}

/** Profiles older than gun levels: the frags each class already has are worth XP for its gun. */
export function seedGuns(classKills: Partial<Record<ClassId, number>> | undefined): GunProfile['guns'] {
  const out: GunProfile['guns'] = {};
  for (const c of CLASS_IDS) {
    const kills = classKills?.[c];
    if (typeof kills === 'number' && kills > 0) out[CLASSES[c].loadout[0]] = Math.floor(kills) * GUN_XP_OLD_KILL;
  }
  return out;
}

export const levelOf = (p: GunProfile, id: WeaponId): number => gunLevel(p.guns[id] ?? 0).level;

/** Attachments unlocked after level `from` up to `to`; each goes on at once when its slot is empty. */
export function unlockGun(p: GunProfile, id: WeaponId, from: number, to: number): GunMod[] {
  const fresh = (GUN_TRACKS[id] ?? []).filter((u) => u.level > from && u.level <= to).map((u) => u.mod);
  for (const m of fresh) {
    const on = p.gear[id] ?? [];
    if (!on.some((x) => GUN_MODS[x as GunModId]?.slot === m.slot)) p.gear[id] = [...on, m.id];
  }
  return fresh;
}

/** First run after the update: the guns come with everything the old frags pay for. */
export function outfitGuns(p: GunProfile): void {
  for (const id of GUN_IDS) unlockGun(p, id, 1, levelOf(p, id));
}

/** Puts an attachment on (whatever was in that slot comes off) or takes it off. */
export function toggleMod(p: GunProfile, id: WeaponId, mod: GunModId): void {
  const on = p.gear[id] ?? [];
  p.gear[id] = on.includes(mod) ? on.filter((x) => x !== mod) : [...on.filter((x) => GUN_MODS[x as GunModId]?.slot !== GUN_MODS[mod].slot), mod];
}

export function kitOf(p: GunProfile, id: WeaponId): string {
  return kitCode(id, levelOf(p, id), p.gear[id] ?? []);
}

export function kitsOf(p: GunProfile): Kits {
  const out: Kits = {};
  for (const id of GUN_IDS) {
    const code = kitOf(p, id);
    if (code) out[id] = code;
  }
  return out;
}

export interface GunGain {
  weapon: WeaponId;
  xp: number;
  before: number;
  after: number;
  mods: GunMod[];
}

/** Adds the XP a finished match brought. Best gun first. */
export function earnGunXp(p: GunProfile, gained: NonNullable<MatchResult['you']>['guns']): GunGain[] {
  const out: GunGain[] = [];
  for (const id of GUN_IDS) {
    const xp = Math.round(gained?.[id] ?? 0);
    if (!(xp > 0)) continue;
    const before = levelOf(p, id);
    p.guns[id] = (p.guns[id] ?? 0) + xp;
    const after = levelOf(p, id);
    out.push({ weapon: id, xp, before, after, mods: unlockGun(p, id, before, after) });
  }
  return out.sort((a, b) => b.xp - a.xp);
}

// ---------------------------------------------------------------------------
// Numbers for the UI
// ---------------------------------------------------------------------------

export interface GunSheet {
  /** Spread half-angles in degrees: standing still after a few shots, and running. */
  still: number;
  run: number;
  /** How far up the spray climbs, degrees. */
  climb: number;
  clip: number;
  reloadS: number;
}

export function gunSheet(d: WeaponDef): GunSheet {
  const still = d.spreadBase + Math.min(d.spreadMax, d.spreadPerShot * 5);
  const first = d.recoilPattern[0][1];
  const top = d.recoilPattern.length > 1 ? Math.max(...d.recoilPattern.map((r) => r[1])) - first : first;
  return { still: still / deg(1), run: (still + d.spreadMove) / deg(1), climb: top / deg(1), clip: d.clip, reloadS: d.reloadS };
}
