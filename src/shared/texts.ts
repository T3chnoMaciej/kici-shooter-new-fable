// SCAFFOLD STUB - the content author replaces this whole file, keeping every export + signature below.
/**
 * Kici-Shooter 67 - all the words: storybook narrator, kill feed, bot names + chat, morals, tips.
 * Pure data + pure functions; `rnd` parameters are floats in [0,1) supplied by the caller.
 *
 * Narrator grammar rule (Polish): names are arbitrary nicknames, so they only ever appear in the
 * NOMINATIVE and verbs are in the PRESENT TENSE (no gendered past tense, no declined names).
 * Good: "{k} ma Miau-K 47. {v} ma problem."  Bad: "{k} zastrzelił {v}a".
 */
import type { KillCause, L10n } from './types';

export type BotChatSituation = 'spawn' | 'kill' | 'death' | 'win' | 'lose' | 'idle' | 'true67' | 'poop' | 'greet' | 'vote';

/** One or two toddler-book sentences narrating a kill. Placeholders already substituted. */
export function narrateKill(cause: KillCause, flags: number, streak: number, killer: string, victim: string, rnd: number): L10n {
  void cause; void flags; void streak; void rnd;
  return { pl: `${killer} strzela. ${victim} idzie spać.`, en: `${killer} shoots. ${victim} goes to sleep.` };
}
/** Short line for the victim's death screen. */
export function deathLine(cause: KillCause, flags: number, rnd: number): L10n {
  void cause; void flags; void rnd;
  return { pl: 'Jesteś smutnym kotkiem.', en: 'You are a sad kitty.' };
}
/** Title for a multi kill (2 = double ...), null below 2. */
export function multiKillTitle(multi: number): L10n | null {
  return multi >= 2 ? { pl: 'DOUBLE KICI', en: 'DOUBLE KITTY' } : null;
}
/** Title for a kill streak (3, 5, 7, 10 ...), null when the streak number has no title. */
export function streakTitle(streak: number): L10n | null {
  return streak === 5 ? { pl: 'KOCI RAMPAGE', en: 'KITTY RAMPAGE' } : null;
}
/** Announcer texts by key (GameEvent 'announce' keys + client side ones). */
export const ANNOUNCE: Record<string, L10n> = {
  fight: { pl: 'DO KUWETY!', en: 'FIGHT!' },
  first_blood: { pl: 'PIERWSZE MIAU', en: 'FIRST MEOW' },
  one_minute: { pl: 'Została minuta', en: 'One minute left' },
  last_ten: { pl: '10 sekund!', en: '10 seconds!' },
  true67: { pl: 'TRUE SIX SEVEN!!!', en: 'TRUE SIX SEVEN!!!' },
};
/** Doge-speak style popup words shown around the screen on kills. */
export const MEME_POPUPS: string[] = ['wow', 'such frag', 'very miau', 'much 67'];
export const BOT_NAMES: string[] = ['xX_Mruczek_Xx', 'SigmaKot', 'SkibidiKuweta', 'PanKlusek', 'Pierożek2015', 'KotJanusza', 'MiauMaster67', 'Pysia', 'Bigos', 'DachowiecPL', 'Kluska', 'NieDlaPsa'];
export function botChat(situation: BotChatSituation, rnd: number): string {
  void situation; void rnd;
  return '67';
}
export const LOADING_TIPS: L10n[] = [{ pl: 'Trafienie w głowę boli bardziej. Tak jak w życiu.', en: 'Headshots hurt more. Just like in life.' }];
/** Rotating subtitles under the logo on the book-cover main menu ("Kici-Shooter 67 mówi: ..."). */
export const MENU_SUBTITLES: L10n[] = [{ pl: 'mówi: SIX SEVEN!', en: 'says: SIX SEVEN!' }];
/** Fake "also in this series" back-cover titles. */
export const SERIES_TITLES: L10n[] = [{ pl: 'Kici-Shooter idzie do przedszkola', en: 'Kici-Shooter goes to kindergarten' }];
/** Extra end-of-match morals (maps also have their own). */
export const MORALS: L10n[] = [{ pl: 'Morał: kto pierwszy, ten lepszy.', en: 'Moral: first come, first served.' }];
