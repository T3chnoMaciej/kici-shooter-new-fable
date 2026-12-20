/**
 * Kici-Shooter 67 - menus: hand-drawn (inline SVG) "book cover" illustrations for the arenas,
 * shared by the map picker and the loading page. One doodle per sky style of MapTheme.
 */
import type { MapDef, MapTheme } from '../../../shared/types';
import { h, hex, isDark, svg } from './common';

const INK = '#2a2233';
const S = `stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"`;
const CAT_EARS = (x: number, y: number, fur: string): string =>
  `<g ${S}><path d="M${x - 16} ${y} l-3 -19 16 9 Z M${x + 16} ${y} l3 -19 -16 9 Z" fill="${fur}"/><path d="M${x - 24} ${y + 14} a24 20 0 0 1 48 0 Z" fill="${fur}"/></g><circle cx="${x - 9}" cy="${y + 5}" r="2.800" fill="${INK}"/><circle cx="${x + 9}" cy="${y + 5}" r="2.800" fill="${INK}"/><path d="M${x - 3} ${y + 9} h6 l-3 3.500 Z" fill="#f48aa6" stroke="${INK}" stroke-width="1.600"/>`;

const DOODLES: Record<MapTheme['sky'], string> = {
  // toy blocks tower + ball
  room: `<svg viewBox="0 0 200 140"><ellipse cx="100" cy="126" rx="88" ry="9" fill="${INK}" opacity="0.12"/>
<g ${S}><rect x="34" y="78" width="46" height="46" rx="6" fill="#e8413c"/><rect x="84" y="78" width="46" height="46" rx="6" fill="#4c8fe6"/><rect x="58" y="32" width="46" height="46" rx="6" fill="#ffd23f"/>
<circle cx="160" cy="102" r="22" fill="#59c46b"/><path d="M140 94 q20 10 40 0 M146 116 q14 -12 30 -2" fill="none"/></g>
<g font-family="'Baloo 2', sans-serif" font-weight="800" font-size="30" fill="#fffaf0" text-anchor="middle"><text x="57" y="112">6</text><text x="107" y="112">7</text><text x="81" y="66" fill="${INK}">K</text></g>
${CAT_EARS(152, 60, '#b9bcc6')}</svg>`,
  // steaming pot on checkered tiles
  kitchen: `<svg viewBox="0 0 200 140"><g stroke="${INK}" stroke-width="3"><path d="M10 124 h180" /><path d="M30 112 h28 v12 h-28 Z M86 112 h28 v12 h-28 Z M142 112 h28 v12 h-28 Z" fill="#fffaf0"/><path d="M58 112 h28 v12 h-28 Z M114 112 h28 v12 h-28 Z" fill="#7fd1e8"/></g>
<g ${S}><path d="M52 58 h96 v38 a16 16 0 0 1 -16 16 h-64 a16 16 0 0 1 -16 -16 Z" fill="#e8413c"/><path d="M52 66 h-16 M148 66 h16" /><path d="M46 58 h108" stroke-width="7"/><path d="M160 30 l14 54" /><ellipse cx="158" cy="26" rx="9" ry="12" fill="#dfe6ee" transform="rotate(-14 158 26)"/></g>
<path d="M78 46 q-8 -10 0 -18 q8 -8 0 -18 M102 46 q-8 -10 0 -18 q8 -8 0 -18 M126 46 q-8 -10 0 -18" fill="none" stroke="${INK}" stroke-width="3.400" stroke-linecap="round" opacity="0.55"/>
${CAT_EARS(100, 44, '#f2a23c')}</svg>`,
  // sun, slide and a tree
  sunny: `<svg viewBox="0 0 200 140"><g ${S}><circle cx="36" cy="32" r="17" fill="#ffd23f"/><path d="M36 4 v6 M36 54 v6 M8 32 h6 M58 32 h6 M16 12 l4 4 M52 48 l4 4 M56 12 l-4 4 M16 52 l4 -4" />
<path d="M0 124 q50 -18 100 -6 q50 12 100 -8 v30 h-200 Z" fill="#9fe0a2"/>
<path d="M150 118 v-42" stroke-width="8" stroke="#b07a4a"/><circle cx="150" cy="56" r="26" fill="#59c46b"/><circle cx="132" cy="70" r="15" fill="#59c46b"/><circle cx="168" cy="70" r="15" fill="#59c46b"/>
<path d="M78 116 v-66 h22 v66 M78 64 h22 M78 80 h22 M78 96 h22" fill="none"/><path d="M100 52 q26 6 34 64" fill="none" stroke="#e8413c" stroke-width="10"/><path d="M100 46 q32 4 40 70" fill="none"/></g>
${CAT_EARS(89, 34, '#3a3a44')}</svg>`,
  // cardboard boxes with someone inside
  cardboard: `<svg viewBox="0 0 200 140"><ellipse cx="100" cy="128" rx="90" ry="8" fill="${INK}" opacity="0.12"/>
${CAT_EARS(92, 40, '#23232b').replace(/fill="#2a2233"/g, 'fill="#f6d743"')}
<g ${S}><path d="M40 62 h104 v62 h-104 Z" fill="#c9a26b"/><path d="M40 62 l-18 -16 h44 l14 16 Z M144 62 l20 -18 h-46 l-14 18 Z" fill="#dcb987"/><path d="M92 62 v20" stroke="#fffaf0" stroke-width="10"/>
<rect x="150" y="88" width="40" height="36" fill="#b98d57"/><path d="M150 100 h40" /></g>
<text x="92" y="112" font-family="'Anton', Impact, sans-serif" font-size="22" fill="${INK}" text-anchor="middle" opacity="0.7">NIE OTWIERAĆ</text></svg>`.replace('NIE OTWIERAĆ', '67'),
  // planet, rocket, stars
  space: `<svg viewBox="0 0 200 140"><g fill="#ffd23f" stroke="${INK}" stroke-width="2.400" stroke-linejoin="round"><path d="M24 20 l3 7 7 1 -5 5 1 7 -6 -4 -6 4 1 -7 -5 -5 7 -1 Z"/><path d="M176 96 l2.500 6 6 1 -4.500 4 1 6 -5 -3.500 -5 3.500 1 -6 -4.500 -4 6 -1 Z"/><path d="M120 12 l2 5 5 0.500 -4 3.500 1 5 -4 -3 -4 3 1 -5 -4 -3.500 5 -0.500 Z"/></g>
<g ${S}><circle cx="66" cy="84" r="34" fill="#ff7eb6"/><path d="M40 70 q10 8 24 2 M54 100 q16 6 34 -6" fill="none" stroke-width="3"/><ellipse cx="66" cy="84" rx="54" ry="13" fill="none" transform="rotate(-18 66 84)"/>
<path d="M150 22 q20 22 12 58 h-24 q-8 -36 12 -58 Z" fill="#fffaf0"/><circle cx="150" cy="50" r="8" fill="#7fd1e8"/><path d="M138 70 l-12 16 14 -4 Z M162 70 l12 16 -14 -4 Z" fill="#e8413c"/><path d="M144 82 q6 18 6 22 q0 -4 6 -22 Z" fill="#ff8a3c"/></g></svg>`,
  // a crayon drawing on a page
  page: `<svg viewBox="0 0 200 140"><g ${S}><path d="M26 118 q40 -34 74 -8 q30 22 74 -14" fill="none" stroke="#4c8fe6" stroke-width="6"/><path d="M40 40 l26 -8 8 24 -26 8 Z" fill="#ffd23f"/><circle cx="150" cy="48" r="22" fill="#ff7eb6"/>
<path d="M118 126 l44 -44 12 12 -44 44 -16 4 Z" fill="#e8413c"/><path d="M118 126 l4 -16 12 12 Z" fill="#fffaf0"/></g>
${CAT_EARS(100, 76, '#f5f1e6')}</svg>`,
};

export function mapDoodle(map: MapDef): SVGSVGElement {
  return svg(DOODLES[map.theme.sky] ?? DOODLES.page, 'ksm-mapart');
}

/** CSS custom properties for a mini book cover in the colours of the map theme. */
export function mapCoverStyle(map: MapDef): string {
  const top = map.theme.skyTop;
  const bottom = map.theme.skyBottom;
  const dark = isDark(top) && isDark(bottom);
  return `--top:${hex(top)};--bot:${hex(bottom)};--cover-ink:${dark ? '#fffaf0' : INK};`;
}

/** A mini book cover for a map: series line, title, doodle. */
export function mapCover(map: MapDef, title: string, series: string): HTMLElement {
  return h(
    'div',
    { class: 'ksm-mcover', style: mapCoverStyle(map) },
    h('span', { class: 'ksm-mcover-series', text: series }),
    h('span', { class: 'ksm-mcover-title', text: title }),
    mapDoodle(map),
  );
}
