/**
 * Kici-Shooter 67 - tiny i18n. Polish is primary, English secondary.
 * Modules register their own string tables: registerStrings({ 'menu.play': { pl: 'Graj', en: 'Play' } })
 * and read with t('menu.play') or tr(l10nObject). Use {0}, {1} placeholders for params.
 */
import type { L10n, Lang } from '../shared/types';

let lang: Lang = 'pl';
const table = new Map<string, L10n>();
const listeners = new Set<(l: Lang) => void>();

export function setLang(l: Lang): void {
  if (l === lang) return;
  lang = l;
  for (const fn of listeners) fn(l);
}
export function getLang(): Lang {
  return lang;
}
/** Subscribe to language changes (returns unsubscribe). */
export function onLangChange(fn: (l: Lang) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function registerStrings(strings: Record<string, L10n>): void {
  for (const k in strings) table.set(k, strings[k]);
}
function fmt(s: string, params: (string | number)[]): string {
  return params.length ? s.replace(/\{(\d+)\}/g, (_, i) => String(params[Number(i)] ?? '')) : s;
}
export function t(key: string, ...params: (string | number)[]): string {
  const e = table.get(key);
  if (!e) return key;
  return fmt(e[lang] || e.pl, params);
}
/** Translate an inline L10n object. */
export function tr(l: L10n, ...params: (string | number)[]): string {
  return fmt(l[lang] || l.pl, params);
}
