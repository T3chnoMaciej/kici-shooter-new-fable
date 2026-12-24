/**
 * Kici-Shooter 67 - "Kocia Wigilia", the time-limited Christmas event (every year, 24 December - 6 January, Polish time).
 * Everything about its calendar, bombki (baubles) and the twelve dishes lives here. It switches itself on and off.
 */
import { HAT_NAMES, SKIN_NAMES, TITLES, type XpBreakdownLine } from './progression';
import type { L10n, MatchResult } from './types';

/** Poland in winter: CET, UTC+1. */
const CET_MS = 3600_000;

/** ?xmas=1 / ?xmas=0 (page address) and tests force the event on or off. null = follow the calendar. */
let forced: boolean | null = null;
export function forceXmas(on: boolean | null): void {
  forced = on;
}

function polishDate(now: number): Date {
  return new Date(now + CET_MS); // read with getUTC*
}

export function xmasActive(now: number = Date.now()): boolean {
  if (forced !== null) return forced;
  const d = polishDate(now);
  return (d.getUTCMonth() === 11 && d.getUTCDate() >= 24) || (d.getUTCMonth() === 0 && d.getUTCDate() <= 6);
}

/** Year of the December the season belongs to, e.g. "xmas26" until 6 January 2027. */
export function xmasSeason(now: number = Date.now()): string {
  const d = polishDate(now);
  return 'xmas' + String(d.getUTCFullYear() - (d.getUTCMonth() < 6 ? 1 : 0)).slice(-2);
}

/** Epoch ms when the running season ends (midnight after Three Kings' Day). */
export function xmasEndsAt(now: number = Date.now()): number {
  const d = polishDate(now);
  return Date.UTC(d.getUTCFullYear() + (d.getUTCMonth() < 6 ? 0 : 1), 0, 7) - CET_MS;
}

/** Christmas Eve night (18:00 - 03:00): Polish animals speak with a human voice. */
export function humanVoiceNight(now: number = Date.now()): boolean {
  const d = polishDate(now);
  if (d.getUTCMonth() !== 11) return false;
  return (d.getUTCDate() === 24 && d.getUTCHours() >= 18) || (d.getUTCDate() === 25 && d.getUTCHours() < 3);
}

// --- the First Star: a server-side moment of every event match --------------------
/** The first star comes out after 67 seconds of play, then again every two minutes and four seconds (24.12...). */
export const STAR_FIRST_S = 67;
export const STAR_EVERY_S = 124;

// --- bombki -------------------------------------------------------------------------
export const XMAS_XP_BONUS = 0.67;

export interface XmasGain {
  bombki: number;
  lines: { label: L10n; n: number }[];
}

export function bombkiForMatch(you: NonNullable<MatchResult['you']>): XmasGain {
  const lines: XmasGain['lines'] = [];
  const add = (pl: string, en: string, n: number): void => {
    if (n > 0) lines.push({ label: { pl, en }, n });
  };
  add('Kotek doczekał do końca', 'Kitty stayed until the end', 3);
  add(`Fragi x${you.kills}`, `Frags x${you.kills}`, you.kills);
  add(`Śledzik pod pierzynką x${you.fishKills}`, `Herring under a blanket x${you.fishKills}`, you.fishKills * 2);
  add('Pierwsze miejsce przy stole', 'First seat at the table', you.place === 1 ? 10 : 0);
  return { bombki: lines.reduce((s, l) => s + l.n, 0), lines };
}

export function xmasXpBonus(total: number): XpBreakdownLine {
  return { label: { pl: 'Świąteczna premia +67%', en: 'Christmas bonus +67%' }, xp: Math.round(total * XMAS_XP_BONUS) };
}

// --- twelve dishes --------------------------------------------------------------------
export interface Dish {
  /** Bombki needed (total in this season). */
  need: number;
  dish: L10n;
  /** What the narrator says about it. */
  joke: L10n;
  reward: { kind: 'hat' | 'skin' | 'title'; id: string; name: L10n } | { kind: 'xp'; xp: number };
}

const hat = (id: keyof typeof HAT_NAMES): Dish['reward'] => ({ kind: 'hat', id, name: HAT_NAMES[id] });
const skin = (id: keyof typeof SKIN_NAMES): Dish['reward'] => ({ kind: 'skin', id, name: SKIN_NAMES[id] });
const title = (id: string): Dish['reward'] => ({ kind: 'title', id, name: TITLES[id] });
const xp = (n: number): Dish['reward'] => ({ kind: 'xp', xp: n });

export const DISHES: Dish[] = [
  { need: 6, dish: { pl: 'Barszcz', en: 'Beetroot soup' }, joke: { pl: 'Barszcz jest czerwony. Obrus też już jest czerwony.', en: 'The soup is red. Now the tablecloth is red too.' }, reward: title('barszcz') },
  { need: 18, dish: { pl: 'Uszka', en: 'Little ears' }, joke: { pl: 'To są uszka. Kotek sprawdza, czy ma swoje.', en: 'These are little ears. Kitty checks its own.' }, reward: hat('santa') },
  { need: 35, dish: { pl: 'Pierogi', en: 'Pierogi' }, joke: { pl: 'Było sto pierogów. Kotek nie umie liczyć. Teraz jest zero.', en: 'There were a hundred pierogi. Kitty cannot count. Now there are zero.' }, reward: xp(167) },
  { need: 55, dish: { pl: 'Karp', en: 'Carp' }, joke: { pl: 'Karp mieszkał w wannie. Karp i kotek zostali kolegami. Niezręcznie.', en: 'The carp lived in the bathtub. The carp and the kitty became friends. Awkward.' }, reward: title('karp') },
  { need: 80, dish: { pl: 'Śledzik', en: 'Herring' }, joke: { pl: 'Śledzik jest w oleju. Drugi śledzik wybucha.', en: 'One herring is in oil. The other one explodes.' }, reward: xp(267) },
  { need: 110, dish: { pl: 'Kapusta z grochem', en: 'Cabbage with peas' }, joke: { pl: 'Kapusta z grochem. W nocy będzie głośno.', en: 'Cabbage with peas. The night will be loud.' }, reward: hat('antlers') },
  { need: 145, dish: { pl: 'Kompot z suszu', en: 'Dried fruit compote' }, joke: { pl: 'Kompot z suszu. Nikt go nie lubi. Wszyscy piją.', en: 'Dried fruit compote. Nobody likes it. Everybody drinks it.' }, reward: xp(367) },
  { need: 180, dish: { pl: 'Pierniki', en: 'Gingerbread' }, joke: { pl: 'Piernik jest twardy. Piernik nadaje się na karabin.', en: 'The gingerbread is hard. It makes a good rifle.' }, reward: skin('piernik') },
  { need: 220, dish: { pl: 'Kutia', en: 'Kutia' }, joke: { pl: 'Kutia. Kotek pyta, co to jest. Nikt nie wie.', en: 'Kutia. Kitty asks what it is. Nobody knows.' }, reward: title('samwkuwecie') },
  { need: 265, dish: { pl: 'Makowiec', en: 'Poppy seed roll' }, joke: { pl: 'Kotek ma mak w zębach. Kotek się uśmiecha na zdjęciu.', en: 'Kitty has poppy seeds in its teeth. Kitty smiles for the photo.' }, reward: xp(670) },
  { need: 315, dish: { pl: 'Sernik', en: 'Cheesecake' }, joke: { pl: 'Sernik z rodzynkami. Rodzina się podzieliła. Będzie dogrywka.', en: 'Cheesecake with raisins. The family is divided. There will be overtime.' }, reward: skin('lampki') },
  { need: 367, dish: { pl: 'Puste miejsce przy stole', en: 'The empty seat at the table' }, joke: { pl: 'To miejsce było dla niespodziewanego gościa. To Ty.', en: 'This seat was for an unexpected guest. It is you.' }, reward: hat('star') },
];

/** The part of the player profile the event uses (see client/store.ts). */
export interface XmasProfile {
  xp: number;
  xmas: { season: string; bombki: number };
  /** Rewards owned for good: "hat:santa", "skin:piernik", "title:karp"; paid XP dishes: "xp:xmas26:35". */
  extras: string[];
}

const claimKey = (season: string, d: Dish): string => (d.reward.kind === 'xp' ? `xp:${season}:${d.need}` : `${d.reward.kind}:${d.reward.id}`);

/** XP paid out under a claim key (0 for everything that is not an XP dish). */
export function claimedXp(key: string): number {
  if (!key.startsWith('xp:')) return 0;
  const d = DISHES.find((x) => x.need === Number(key.slice(key.lastIndexOf(':') + 1)));
  return d && d.reward.kind === 'xp' ? d.reward.xp : 0;
}

export function dishDone(p: XmasProfile, d: Dish): boolean {
  return p.extras.includes(claimKey(p.xmas.season, d));
}

/** Hands out every dish the bombki already pay for. Returns the new ones. */
export function serveDishes(p: XmasProfile): Dish[] {
  const out: Dish[] = [];
  if (!p.xmas.season) return out;
  for (const d of DISHES) {
    if (p.xmas.bombki < d.need || dishDone(p, d)) continue;
    p.extras.push(claimKey(p.xmas.season, d));
    if (d.reward.kind === 'xp') p.xp += d.reward.xp;
    out.push(d);
  }
  return out;
}

/** Adds bombki to the running season (last year's count does not carry over). */
export function earnBombki(p: XmasProfile, n: number, now: number = Date.now()): Dish[] {
  const season = xmasSeason(now);
  if (p.xmas.season !== season) p.xmas = { season, bombki: 0 };
  p.xmas.bombki += Math.max(0, Math.round(n));
  return serveDishes(p);
}

/** Event-only cosmetics: never unlocked by level. */
const EVENT_ITEMS = new Set(DISHES.flatMap((d) => (d.reward.kind === 'xp' ? [] : [`${d.reward.kind}:${d.reward.id}`])));
export const isEventItem = (kind: string, id: string): boolean => EVENT_ITEMS.has(`${kind}:${id}`);
