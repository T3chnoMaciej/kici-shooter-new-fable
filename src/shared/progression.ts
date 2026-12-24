/**
 * Kici-Shooter 67 - progression: XP, levels, ranks, unlocks.
 * Pure data + pure functions (used by client profile store, UI and server leaderboard).
 */
import type { EmoteId, HatId, L10n, MatchResult, SkinId } from './types';

export const MAX_LEVEL = 67;

/** XP needed to go from `level` to `level + 1`. */
export function xpForLevel(level: number): number {
  return Math.round(300 + 67 * (level - 1) + 6.7 * (level - 1) * (level - 1));
}

/** Total XP -> { level, into (xp inside the current level), need (xp for next level) }. */
export function levelFromXp(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let left = Math.max(0, Math.floor(xp));
  while (level < MAX_LEVEL) {
    const need = xpForLevel(level);
    if (left < need) return { level, into: left, need };
    left -= need;
    level++;
  }
  return { level: MAX_LEVEL, into: 0, need: 0 };
}

export interface Rank {
  minLevel: number;
  name: L10n;
  /** Emoji-free short badge text drawn inside the rank medal. */
  badge: string;
  color: number;
}

/** A loving parody of a certain tactical shooter's rank ladder. */
export const RANKS: Rank[] = [
  { minLevel: 1, name: { pl: 'Ślepy Kociak', en: 'Blind Kitten' }, badge: 'I', color: 0x9aa3ad },
  { minLevel: 4, name: { pl: 'Kociak z Kartonu', en: 'Cardboard Kitten' }, badge: 'II', color: 0xc9a26b },
  { minLevel: 8, name: { pl: 'Dachowiec', en: 'Alley Cat' }, badge: 'III', color: 0x8f9bb3 },
  { minLevel: 13, name: { pl: 'Dachowiec Elitarny', en: 'Alley Cat Elite' }, badge: 'IV', color: 0x6fb7e8 },
  { minLevel: 19, name: { pl: 'Łowca Kropki', en: 'Dot Hunter' }, badge: 'V', color: 0xe8413c },
  { minLevel: 26, name: { pl: 'Mistrz Kuwety', en: 'Litter Box Master' }, badge: 'VI', color: 0xb5651d },
  { minLevel: 34, name: { pl: 'Legendarny Mruczek', en: 'Legendary Purrer' }, badge: 'VII', color: 0xffd23f },
  { minLevel: 43, name: { pl: 'Sigma Kot', en: 'Sigma Cat' }, badge: 'Σ', color: 0x5b3a8c },
  { minLevel: 55, name: { pl: 'Najwyższy Kot Pierwszej Klasy', en: 'Supreme Cat First Class' }, badge: '★', color: 0x43b86a },
  { minLevel: 67, name: { pl: 'Kici Global Elite 67', en: 'Kici Global Elite 67' }, badge: '67', color: 0xff4fd8 },
];

export function rankForLevel(level: number): Rank {
  let r = RANKS[0];
  for (const rank of RANKS) if (level >= rank.minLevel) r = rank;
  return r;
}

export type UnlockKind = 'hat' | 'skin' | 'emote' | 'title';
export interface Unlock {
  level: number;
  kind: UnlockKind;
  id: string;
  name: L10n;
}

export const HAT_NAMES: Record<HatId, L10n> = {
  none: { pl: 'Bez czapki', en: 'No hat' },
  bow: { pl: 'Kokardka', en: 'Bow' },
  party: { pl: 'Czapeczka urodzinowa', en: 'Party hat' },
  propeller: { pl: 'Czapka ze śmigiełkiem', en: 'Propeller cap' },
  bucket: { pl: 'Wiaderko z piaskownicy', en: 'Sandbox bucket' },
  box: { pl: 'Karton (mieści się)', en: 'Box (it fits)' },
  fish: { pl: 'Śledź na głowie', en: 'Herring hat' },
  shades: { pl: 'Okulary kozaka', en: 'Deal-with-it shades' },
  wizard: { pl: 'Kapelusz czarodzieja', en: 'Wizard hat' },
  crown: { pl: 'Korona', en: 'Crown' },
  halo67: { pl: 'Aureola 67', en: 'Halo 67' },
  santa: { pl: 'Czapka Mikołaja', en: 'Santa hat' },
  antlers: { pl: 'Rogi renifera', en: 'Reindeer antlers' },
  star: { pl: 'Pierwsza Gwiazdka', en: 'First Star' },
};

export const SKIN_NAMES: Record<SkinId, L10n> = {
  default: { pl: 'Fabryczna', en: 'Factory' },
  pastel: { pl: 'Pastelowa Kredka', en: 'Pastel Crayon' },
  cardboard: { pl: 'Kartonowa', en: 'Cardboard' },
  gold: { pl: 'Złota Rybka', en: 'Goldfish' },
  rainbow: { pl: 'Tęczowy Doppler', en: 'Rainbow Doppler' },
  piernik: { pl: 'Piernikowa', en: 'Gingerbread' },
  lampki: { pl: 'Lampki z Choinki', en: 'Fairy Lights' },
};

export const EMOTE_NAMES: Record<EmoteId, L10n> = {
  sixseven: { pl: 'SIX SEVEN', en: 'SIX SEVEN' },
  oiia: { pl: 'Kręciołek OIIA', en: 'OIIA Spin' },
  happy: { pl: 'Hepi Hepi Hepi', en: 'Happy Happy Happy' },
  loaf: { pl: 'Bochenek', en: 'Loaf' },
  chipi: { pl: 'Czipi Czapa', en: 'Chipi Chapa' },
  dab: { pl: 'Dab (rocznik 2016)', en: 'Dab (vintage 2016)' },
  floss: { pl: 'Nitkowanie', en: 'Floss' },
  robot: { pl: 'Robot', en: 'Robot' },
};

export const TITLES: Record<string, L10n> = {
  '': { pl: '', en: '' },
  kociak: { pl: 'Świeży Kociak', en: 'Fresh Kitten' },
  kuweta: { pl: 'Postrach Kuwety', en: 'Terror of the Litter Box' },
  chrupek: { pl: 'Pożeracz Chrupków', en: 'Kibble Devourer' },
  trzecia: { pl: 'Biegacz o 3:00', en: '3 AM Sprinter' },
  szklanka: { pl: 'Zrzucacz Szklanek', en: 'Glass Pusher' },
  rodzic: { pl: 'Rodzic po 1000 Czytaniach', en: 'Parent After 1000 Readings' },
  sigma: { pl: 'Sigma', en: 'Sigma' },
  sixseven: { pl: 'SIX SEVEN', en: 'SIX SEVEN' },
  barszcz: { pl: 'Plama z Barszczu', en: 'Beetroot Stain' },
  karp: { pl: 'Karp z Wanny', en: 'Bathtub Carp' },
  samwkuwecie: { pl: 'Sam w Kuwecie', en: 'Litter Box Alone' },
};

/** Everything unlocked at level 1 is free from the start. */
export const UNLOCKS: Unlock[] = [
  { level: 1, kind: 'hat', id: 'none', name: HAT_NAMES.none },
  { level: 1, kind: 'skin', id: 'default', name: SKIN_NAMES.default },
  { level: 1, kind: 'emote', id: 'sixseven', name: EMOTE_NAMES.sixseven },
  { level: 1, kind: 'emote', id: 'loaf', name: EMOTE_NAMES.loaf },
  { level: 1, kind: 'emote', id: 'happy', name: EMOTE_NAMES.happy },
  { level: 1, kind: 'title', id: 'kociak', name: TITLES.kociak },
  { level: 2, kind: 'hat', id: 'bow', name: HAT_NAMES.bow },
  { level: 3, kind: 'emote', id: 'oiia', name: EMOTE_NAMES.oiia },
  { level: 4, kind: 'hat', id: 'party', name: HAT_NAMES.party },
  { level: 5, kind: 'skin', id: 'pastel', name: SKIN_NAMES.pastel },
  { level: 6, kind: 'title', id: 'chrupek', name: TITLES.chrupek },
  { level: 7, kind: 'emote', id: 'chipi', name: EMOTE_NAMES.chipi },
  { level: 8, kind: 'hat', id: 'propeller', name: HAT_NAMES.propeller },
  { level: 10, kind: 'emote', id: 'dab', name: EMOTE_NAMES.dab },
  { level: 11, kind: 'title', id: 'kuweta', name: TITLES.kuweta },
  { level: 12, kind: 'hat', id: 'bucket', name: HAT_NAMES.bucket },
  { level: 14, kind: 'skin', id: 'cardboard', name: SKIN_NAMES.cardboard },
  { level: 16, kind: 'hat', id: 'box', name: HAT_NAMES.box },
  { level: 18, kind: 'emote', id: 'floss', name: EMOTE_NAMES.floss },
  { level: 20, kind: 'title', id: 'trzecia', name: TITLES.trzecia },
  { level: 22, kind: 'hat', id: 'fish', name: HAT_NAMES.fish },
  { level: 25, kind: 'emote', id: 'robot', name: EMOTE_NAMES.robot },
  { level: 28, kind: 'hat', id: 'shades', name: HAT_NAMES.shades },
  { level: 30, kind: 'title', id: 'szklanka', name: TITLES.szklanka },
  { level: 33, kind: 'skin', id: 'gold', name: SKIN_NAMES.gold },
  { level: 38, kind: 'hat', id: 'wizard', name: HAT_NAMES.wizard },
  { level: 43, kind: 'title', id: 'sigma', name: TITLES.sigma },
  { level: 48, kind: 'hat', id: 'crown', name: HAT_NAMES.crown },
  { level: 55, kind: 'skin', id: 'rainbow', name: SKIN_NAMES.rainbow },
  { level: 60, kind: 'title', id: 'rodzic', name: TITLES.rodzic },
  { level: 67, kind: 'hat', id: 'halo67', name: HAT_NAMES.halo67 },
  { level: 67, kind: 'title', id: 'sixseven', name: TITLES.sixseven },
];

export function isUnlocked(kind: UnlockKind, id: string, level: number): boolean {
  const u = UNLOCKS.find((x) => x.kind === kind && x.id === id);
  return !!u && level >= u.level;
}

export function unlocksAtLevel(level: number): Unlock[] {
  return UNLOCKS.filter((u) => u.level === level);
}

export interface XpBreakdownLine {
  label: L10n;
  xp: number;
}

/** XP earned from a finished match. Deterministic, shared by client (award) and UI (breakdown). */
export function xpForMatch(you: NonNullable<MatchResult['you']>, playerCount: number): { total: number; lines: XpBreakdownLine[] } {
  const lines: XpBreakdownLine[] = [];
  const add = (pl: string, en: string, xp: number): void => {
    if (xp > 0) lines.push({ label: { pl, en }, xp: Math.round(xp) });
  };
  add('Ukończony mecz', 'Match completed', 67);
  add(`Fragi x${you.kills}`, `Frags x${you.kills}`, you.kills * 20);
  add(`Trafienia w głowę x${you.headshots}`, `Headshots x${you.headshots}`, you.headshots * 10);
  add(`Najlepsza seria: ${you.bestStreak}`, `Best streak: ${you.bestStreak}`, you.bestStreak >= 3 ? you.bestStreak * 12 : 0);
  add(`TRUE SIX SEVEN x${you.true67}`, `TRUE SIX SEVEN x${you.true67}`, you.true67 * 670);
  add(`Kupa-fragi x${you.poopKills}`, `Poop frags x${you.poopKills}`, you.poopKills * 25);
  add(`Ogórkowe fragi x${you.meleeKills}`, `Cucumber frags x${you.meleeKills}`, you.meleeKills * 30);
  const placeXp = you.place === 1 ? 250 : you.place === 2 ? 150 : you.place === 3 ? 100 : 0;
  const placeLabel = ['', 'Pierwsze miejsce!', 'Drugie miejsce', 'Trzecie miejsce'][you.place] ?? '';
  const placeLabelEn = ['', 'First place!', 'Second place', 'Third place'][you.place] ?? '';
  add(placeLabel, placeLabelEn, playerCount >= 3 ? placeXp : placeXp / 2);
  const total = lines.reduce((s, l) => s + l.xp, 0);
  return { total, lines };
}
