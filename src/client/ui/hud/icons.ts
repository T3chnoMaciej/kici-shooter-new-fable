/**
 * Kici-Shooter 67 HUD - original inline SVG icons in the storybook style:
 * thick ink outlines, flat pastel fills, round friendly shapes. All markup here is static and trusted.
 */
import type { AbilityId, CatColors, EmoteId, KillCause, PickupKind, PowerupId, WeaponId } from '../../../shared/types';

const INK = '#2a2233';

function svg(body: string, vb = '0 0 48 48', sw = 2.6): string {
  return `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g fill="none" stroke="${INK}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;
}

const hx = (n: number): string => '#' + (n & 0xffffff).toString(16).padStart(6, '0');

// ---------------------------------------------------------------------------
// Weapons (pointing right)
// ---------------------------------------------------------------------------

export const WEAPON_ICONS: Record<WeaponId, string> = {
  miauk47: svg(
    '<path d="M3 23l11-3v9L3 32z" fill="#b07a4a"/><rect x="14" y="19" width="19" height="9" rx="2" fill="#9aa3b5"/>' +
      '<rect x="33" y="21" width="12" height="4" rx="1.5" fill="#5a5066"/><path d="M22 28h7l3 12-6 2z" fill="#ffd23f"/>' +
      '<path d="M15 28h5l-1 8h-5z" fill="#b07a4a"/><path d="M42 21v-4M19 19v-3h8v3"/>',
  ),
  klebkomiot: svg(
    '<rect x="20" y="17" width="25" height="4.5" rx="1.5" fill="#9aa3b5"/><rect x="20" y="23" width="25" height="4.5" rx="1.5" fill="#c4cad6"/>' +
      '<rect x="20" y="29" width="25" height="4.5" rx="1.5" fill="#9aa3b5"/><rect x="34" y="15" width="5" height="21" rx="2" fill="#5a5066"/>' +
      '<circle cx="14" cy="26" r="11" fill="#ff7eb6"/><path d="M6 22q8 6 18-2M5 28q9 5 19-1M10 17q-1 9 4 19" stroke-width="1.8"/><path d="M9 14q4-7 11-3"/>',
  ),
  psikacze: svg(
    '<path d="M17 22h13l2 22H15z" fill="#7fd1e8"/><rect x="19.5" y="15" width="8" height="7" fill="#fffaf0"/>' +
      '<path d="M15 7h16v8H15z" fill="#ff8a3c"/><rect x="9" y="8.5" width="6" height="4" fill="#ff8a3c"/><path d="M28 15q6 2 5 8"/>' +
      '<path d="M18 31h11" stroke="#fffaf0" stroke-width="3"/><circle cx="4" cy="6" r="1.4" fill="#4c8fe6" stroke-width="1.4"/><circle cx="3" cy="13" r="1.4" fill="#4c8fe6" stroke-width="1.4"/><circle cx="5.5" cy="18" r="1.2" fill="#4c8fe6" stroke-width="1.4"/>',
  ),
  laser: svg(
    '<rect x="3" y="24" width="27" height="9" rx="4.5" fill="#5a5066"/><rect x="30" y="25.5" width="4" height="6" fill="#ffd23f"/>' +
      '<circle cx="13" cy="28.5" r="2.2" fill="#e8413c" stroke-width="1.6"/><path d="M35 28l6-9" stroke="#e8413c" stroke-width="2" stroke-dasharray="1 4"/>' +
      '<circle cx="41" cy="14" r="5" fill="#e8413c"/><path d="M41 4v3M41 21v3M31 14h3M48 14h-3" stroke="#e8413c" stroke-width="2"/>',
  ),
  rybomiot: svg(
    '<rect x="3" y="19" width="24" height="11" rx="3" fill="#3fc1c0"/><path d="M27 16h5v17h-5z" fill="#59c46b"/><path d="M11 30h7l-1 9h-6z" fill="#b07a4a"/>' +
      '<path d="M32 24.500q7-8 12 0q-5 8-12 0z" fill="#8fc7ee"/><path d="M43 24.500l4-4v8z" fill="#6aa8d6"/><circle cx="36" cy="23.500" r="0.9" fill="#2a2233" stroke-width="1"/><path d="M8 19v-4h7"/>',
  ),
  drapaki: svg(
    '<path d="M24 3l4.500 16L45 24l-16.500 5L24 45l-4.500-16L3 24l16.500-5z" fill="#d9dde6"/><circle cx="24" cy="24" r="4" fill="#ff7eb6"/>' +
      '<path d="M24 9v6M39 24h-6M24 39v-6M9 24h6" stroke-width="1.6"/>',
  ),
  kapciomiot: svg(
    '<path d="M3 19l14-4v12L5 31z" fill="#b07a4a"/><rect x="17" y="13" width="28" height="6" rx="1.5" fill="#9aa3b5"/><rect x="17" y="19" width="28" height="6" rx="1.5" fill="#c4cad6"/>' +
      '<path d="M22 25q0 5-4 5"/><path d="M20 42v-3q0-6 9-6l12 2q5 1 5 5v2z" fill="#ff7eb6"/><path d="M20 39h26" stroke-width="1.8"/><circle cx="29" cy="34" r="2.600" fill="#fffaf0" stroke-width="1.6"/>',
  ),
  psik: svg(
    '<path d="M5 17h30l5 4v5H23l-2 13h-9l2-13H5z" fill="#4c8fe6"/><ellipse cx="19" cy="12" rx="9" ry="5" fill="#7fd1e8"/>' +
      '<rect x="40" y="20.500" width="5" height="3.500" fill="#ff8a3c"/><path d="M25 26q3 6-2 6"/><path d="M10 21h14" stroke="#fffaf0" stroke-width="2.200"/>',
  ),
  ogorek: svg(
    '<g transform="rotate(-32 24 24)"><rect x="4" y="16" width="40" height="16" rx="8" fill="#59c46b"/><path d="M10 20q14-3 28 0" stroke="#b9ecb0" stroke-width="2.400"/>' +
      '<path d="M13 27v.1M21 28v.1M29 28v.1M36 26v.1M17 23v.1M32 23v.1" stroke="#2f8a43" stroke-width="2.600"/></g>',
  ),
  sledz: svg(
    '<path d="M4 27q15-15 31-2q-16 14-31 2z" fill="#8fc7ee"/><path d="M34 25l10-7v15z" fill="#6aa8d6"/><circle cx="12" cy="25" r="1.300" fill="#2a2233" stroke-width="1"/>' +
      '<path d="M18 20q2 6 0 12M24 19q2 7 0 14" stroke-width="1.500"/><path d="M21 18q0-9 8-10"/>' +
      '<path d="M33 3l1.500 3.500L38 8l-3.500 1.500L33 13l-1.500-3.500L28 8l3.500-1.500z" fill="#ffd23f" stroke-width="1.800"/>',
  ),
  kupa: svg(
    '<path d="M7 42q-3-9 6-11q-4-8 5-10q-1-8 8-12q5 5 4 11q9 2 5 11q9 2 6 11z" fill="#a8743f"/>' +
      '<path d="M15 31q9 3 18 0M19 21q5 2 10 0" stroke-width="1.800"/><circle cx="19" cy="35.500" r="1.500" fill="#2a2233" stroke-width="1"/><circle cx="29" cy="35.500" r="1.500" fill="#2a2233" stroke-width="1"/>' +
      '<path d="M21.500 38.500q2.500 2 5 0" stroke-width="1.800"/><path d="M40 12q-3 3 0 6M44 8q-3 4 0 8" stroke="#59c46b" stroke-width="2"/>',
  ),
  tecza: svg(
    '<path d="M26 26q10-18 21-8" stroke="#e8413c" stroke-width="3.400"/><path d="M26 29q10-13 20-6" stroke="#ffd23f" stroke-width="3.400"/><path d="M26 32q9-8 18-3" stroke="#4c8fe6" stroke-width="3.400"/>' +
      '<rect x="3" y="20" width="23" height="14" rx="4" fill="#fffaf0"/><path d="M26 18v18" stroke-width="3.400"/><path d="M9 34l-1 8h7l1-8" fill="#ff7eb6"/>' +
      '<path d="M12 23.500l1.200 2.300 2.500.4-1.800 1.800.4 2.500-2.300-1.200-2.300 1.200.4-2.500-1.800-1.800 2.500-.4z" fill="#ffd23f" stroke-width="1.400"/>',
  ),
};

const BELLY = svg(
  '<circle cx="24" cy="25" r="13" fill="#f2a23c"/><ellipse cx="24" cy="27" rx="7.500" ry="8" fill="#fff3d6" stroke-width="1.800"/><path d="M24 27v.1" stroke-width="3"/>' +
    '<path d="M5 15q-4 10 0 20M43 15q4 10 0 20M11 7q13-6 26 0M11 43q13 6 26 0" stroke="#e8413c" stroke-width="2.400"/>',
);
const RAIN = svg(
  '<path d="M10 16q-6 0-6-5t6-5q2-5 8-4t7 5q6-1 8 3t-3 6z" fill="#fffaf0"/>' +
    '<g transform="rotate(62 15 32)"><path d="M6 32q9-8 17 0q-8 8-17 0z" fill="#8fc7ee"/><path d="M22 32l6-4v8z" fill="#6aa8d6"/></g>' +
    '<g transform="rotate(62 34 30)"><path d="M26 30q8-7 15 0q-7 7-15 0z" fill="#8fc7ee"/><path d="M40 30l5-3.500v7z" fill="#6aa8d6"/></g>' +
    '<path d="M25 22v5M8 22v3M40 16v4" stroke-width="2"/>',
);
const WORLD = svg(
  '<path d="M24 3l5 9 10-3-3 10 9 5-9 5 3 10-10-3-5 9-5-9-10 3 3-10-9-5 9-5-3-10 10 3z" fill="#ffd23f"/><path d="M24 15v11" stroke-width="4"/><path d="M24 33v.1" stroke-width="4.400"/>',
);
const HAZARD = svg(
  '<path d="M24 4q14 15 12 26q-2 12-12 13q-10-1-12-13q-1-8 5-14q1 6 4 6q0-10 3-18z" fill="#ff8a3c"/><path d="M24 24q6 7 5 12q-1 5-5 5t-5-5q-1-5 5-12z" fill="#ffd23f" stroke-width="2"/>',
);

export function causeIcon(cause: KillCause): string {
  if (cause === 'belly_bounce') return BELLY;
  if (cause === 'herring_rain') return RAIN;
  if (cause === 'world') return WORLD;
  if (cause === 'hazard') return HAZARD;
  return WEAPON_ICONS[cause] ?? WORLD;
}

// ---------------------------------------------------------------------------
// Abilities, powerups, pickups
// ---------------------------------------------------------------------------

const BOLT = svg('<path d="M28 3L9 27h11l-4 18 21-26H25z" fill="#ffd23f"/><path d="M4 12h7M2 20h6M38 34h7M36 42h6" stroke-width="2"/>');

export const ABILITY_ICONS: Record<AbilityId, string> = {
  nine_lives: svg(
    '<path d="M24 43Q3 28 6 15q2-8 10-8q5 0 8 5q3-5 8-5q8 0 10 8q3 13-18 28z" fill="#ff7eb6"/>' +
      `<text x="24" y="31" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="19" fill="#fffaf0" stroke="${INK}" stroke-width="1.400" paint-order="stroke">9</text>`,
  ),
  belly_bounce: BELLY,
  zoomies: BOLT,
  red_dot: svg(
    '<circle cx="24" cy="24" r="15" fill="#fffaf0"/><circle cx="24" cy="24" r="6" fill="#e8413c"/><path d="M24 3v9M24 36v9M3 24h9M36 24h9"/>',
  ),
  herring_rain: RAIN,
  box: svg(
    '<path d="M6 17l18-8 18 8v20l-18 8-18-8z" fill="#c9a26b"/><path d="M6 17l18 8 18-8M24 25v20"/><path d="M15 13l18 8" stroke="#fffaf0" stroke-width="3"/>' +
      '<path d="M10 28l10 4.500v5L10 33z" fill="#2a2233" stroke-width="1.400"/><circle cx="13.500" cy="32" r="1.200" fill="#ffd23f" stroke="none"/><circle cx="17.500" cy="34" r="1.200" fill="#ffd23f" stroke="none"/>',
  ),
  milk_bowl: svg(
    '<path d="M4 22h40q0 18-20 18T4 22z" fill="#4c8fe6"/><ellipse cx="24" cy="22" rx="20" ry="6" fill="#fffaf0"/>' +
      '<path d="M14 21q3-2 6 0M27 23q3-2 6 0" stroke="#9cc6f0" stroke-width="2"/><path d="M19 12q-2-3 0-6M27 12q-2-3 0-6" stroke-width="2"/>',
  ),
};

export const POWERUP_ICONS: Record<PowerupId, string> = {
  zoomies: BOLT,
  mode67: svg(
    '<path d="M24 2l5 7 8-3 1 9 8 3-4 7 4 8-8 2-1 9-8-3-5 7-5-7-8 3-1-9-8-2 4-8-4-7 8-3 1-9 8 3z" fill="#ff4fd8"/>' +
      `<text x="24" y="31" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="18" fill="#fffaf0" stroke="${INK}" stroke-width="1.400" paint-order="stroke">67</text>`,
  ),
  chonk: svg(
    '<path d="M9 14L7 3l11 5M39 14l2-11-11 5" fill="#ffa23c"/><ellipse cx="24" cy="27" rx="21" ry="17" fill="#ffa23c"/><ellipse cx="24" cy="32" rx="9" ry="6" fill="#fff3d6" stroke-width="1.600"/>' +
      '<path d="M15 23v.1M33 23v.1" stroke-width="4"/><path d="M22.500 29h3l-1.500 2z" fill="#ff7eb6" stroke-width="1.400"/><path d="M4 28h6M38 28h6" stroke-width="1.600"/>',
  ),
};

const BOTTLE = svg(
  '<path d="M18 4h12v8q8 4 8 12v16q0 4-4 4H14q-4 0-4-4V24q0-8 8-12z" fill="#fffaf0"/><rect x="17" y="3" width="14" height="6" rx="2" fill="#4c8fe6"/><path d="M10 26h28M10 36h28" stroke="#9cc6f0" stroke-width="2"/><path d="M19 30q5-3 10 0" stroke-width="1.800"/>',
);
const SHIELD = svg(
  '<path d="M24 4l17 5v14q0 14-17 21Q7 37 7 23V9z" fill="#c9a26b"/><path d="M12 15l24 12M12 23l22 11" stroke="#a8804c" stroke-width="2"/><path d="M19 3v40" stroke="#e9d3a6" stroke-width="5" stroke-opacity=".9"/><path d="M24 4l17 5v14q0 14-17 21Q7 37 7 23V9z"/>',
);

export const PICKUP_ICONS: Record<PickupKind, string> = {
  milk: BOTTLE,
  tuna: svg(
    '<ellipse cx="24" cy="34" rx="18" ry="8" fill="#6fb7e8"/><path d="M6 20v14M42 20v14" /><rect x="6" y="20" width="36" height="14" fill="#6fb7e8" stroke="none"/><ellipse cx="24" cy="20" rx="18" ry="8" fill="#c4cad6"/>' +
      '<path d="M16 20q6-5 12 0q-6 5-12 0zM27 20l5-3v6z" fill="#8fc7ee" stroke-width="1.600"/>',
  ),
  cream: svg(
    '<path d="M10 30q-4-8 4-10q0-8 8-8q1-7 6-8q3 5 1 9q8 1 7 8q6 3 2 9z" fill="#fff1c9"/><path d="M8 30h32l-4 14H12z" fill="#ff7eb6"/><path d="M16 22q6 3 14-1M21 13q4 2 8 0" stroke-width="1.600"/><circle cx="27" cy="5" r="3" fill="#e8413c" stroke-width="1.800"/>',
  ),
  kibble: svg(
    '<path d="M11 12l4-8h18l4 8v28q0 4-4 4H15q-4 0-4-4z" fill="#c58a4a"/><path d="M11 12h26"/><circle cx="24" cy="27" r="8" fill="#fffaf0" stroke-width="1.800"/>' +
      '<path d="M20 26v.1M28 26v.1" stroke-width="2.600"/><path d="M22 30q2 1.500 4 0" stroke-width="1.600"/><path d="M18 21l-1-4 4 2M30 21l1-4-4 2" stroke-width="1.600"/>',
  ),
  armor: SHIELD,
  catnip: svg(
    '<path d="M24 44V22" stroke="#2f8a43" stroke-width="3"/><path d="M24 24Q8 24 6 8q16 0 18 16zM24 24q16 0 18-16q-16 0-18 16z" fill="#59d66b"/><path d="M24 36q-10 2-14-8q11-2 14 8zM24 36q10 2 14-8q-11-2-14 8z" fill="#8fe89a"/>',
  ),
  catnip67: svg(
    '<path d="M24 44V22" stroke="#2f8a43" stroke-width="3"/><path d="M24 24Q8 24 6 8q16 0 18 16zM24 24q16 0 18-16q-16 0-18 16z" fill="#ff4fd8"/><path d="M24 36q-10 2-14-8q11-2 14 8zM24 36q10 2 14-8q-11-2-14 8z" fill="#ffd23f"/>' +
      `<text x="24" y="21" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="13" fill="#fffaf0" stroke="${INK}" stroke-width="1.200" paint-order="stroke">67</text>`,
  ),
  chonk: POWERUP_ICONS.chonk,
  tecza: WEAPON_ICONS.tecza,
};

export const ICON_BOTTLE = BOTTLE;
export const ICON_SHIELD = SHIELD;

// ---------------------------------------------------------------------------
// Emotes
// ---------------------------------------------------------------------------

const catHead = (cx: number, cy: number, r: number, fill: string): string =>
  `<path d="M${cx - r * 0.95} ${cy - r * 0.3}l${-r * 0.1} ${-r * 1.05} ${r * 0.75} ${r * 0.5}M${cx + r * 0.95} ${cy - r * 0.3}l${r * 0.1} ${-r * 1.05} ${-r * 0.75} ${r * 0.5}" fill="${fill}"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;

export const EMOTE_ICONS: Record<EmoteId, string> = {
  sixseven: svg(
    `<text x="24" y="30" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="21" fill="#ffd23f" stroke="${INK}" stroke-width="1.800" paint-order="stroke">67</text>` +
      '<path d="M4 16q4-5 8 0v6H4zM36 34q4-5 8 0v6h-8z" fill="#fff3d6"/><path d="M8 9V4M5 6.500L8 4l3 2.500M40 41v4M37 42.500l3 2.500 3-2.500" stroke-width="2"/>',
  ),
  oiia: svg(
    catHead(24, 25, 8, '#d9dde6') +
      '<path d="M21 24v.1M27 24v.1" stroke-width="2.600"/><path d="M7 30A18 18 0 0 0 38 37" stroke="#4c8fe6" stroke-width="3"/><path d="M41 18A18 18 0 0 0 10 11" stroke="#e8413c" stroke-width="3"/>' +
      '<path d="M39 31l-1 7-6-3M9 17l1-7 6 3" stroke-width="2.200"/>',
  ),
  happy: svg(
    catHead(24, 24, 13, '#ffd23f') +
      '<path d="M17 21q2-3 4 0M27 21q2-3 4 0" stroke-width="2.200"/><path d="M17 27q7 9 14 0z" fill="#e8413c" stroke-width="2"/><path d="M4 40l3-5M44 40l-3-5M24 45v-5" stroke-width="2"/>',
  ),
  loaf: svg(
    '<path d="M13 19l-2-9 8 5M31 15l8-5-2 9" fill="#e0a050"/><path d="M6 40q-3-22 18-22t18 22q0 3-3 3H9q-3 0-3-3z" fill="#e0a050"/>' +
      '<path d="M16 28v.1M26 28v.1" stroke-width="3"/><path d="M19.500 32q1.500 1.500 3 0" stroke-width="1.600"/><path d="M31 24l4 3M36 31l3 2M12 38h6M30 38h6" stroke="#a8743f" stroke-width="2"/>',
  ),
  chipi: svg(
    '<path d="M12 33V12l14-4v20" /><ellipse cx="8" cy="34" rx="5" ry="4" fill="#ff7eb6"/><ellipse cx="22" cy="29" rx="5" ry="4" fill="#ff7eb6"/>' +
      '<path d="M36 38V23" /><path d="M36 23q7 1 7 7" /><ellipse cx="32" cy="39" rx="5" ry="4" fill="#3fc1c0"/><path d="M36 5l1.300 3.200L40 9.500l-2.700 1.300L36 14l-1.300-3.200L32 9.500l2.700-1.300z" fill="#ffd23f" stroke-width="1.600"/>',
  ),
  dab: svg(
    catHead(21, 17, 8, '#9aa3b5') +
      '<path d="M22 26l2 12M24 38l-6 7M24 38l7 6" stroke-width="3"/><path d="M4 26l16 2 14-12" stroke-width="3.400"/><path d="M27 21L45 6" stroke-width="3.400"/><path d="M38 20l5 2M40 27l4 3" stroke="#e8413c" stroke-width="2"/>',
  ),
  floss: svg(
    catHead(24, 12, 7.500, '#59c46b') +
      '<path d="M24 20q3 9 0 16M24 36l-6 9M24 36l6 9" stroke-width="3"/><path d="M25 24q-9 2-15 12M26 25q-6 6-14 4" stroke-width="3"/><path d="M36 22q5 6 0 13M41 19q7 9 0 19" stroke="#4c8fe6" stroke-width="2"/>',
  ),
  robot: svg(
    '<rect x="11" y="13" width="26" height="20" rx="3" fill="#c4cad6"/><path d="M11 16l-2-8 8 5M37 16l2-8-8 5" fill="#c4cad6"/><rect x="16" y="19" width="5" height="5" fill="#e8413c" stroke-width="1.800"/><rect x="27" y="19" width="5" height="5" fill="#e8413c" stroke-width="1.800"/>' +
      '<path d="M18 29h12" stroke-dasharray="2 3"/><path d="M24 13V6" /><circle cx="24" cy="5" r="2.200" fill="#ffd23f" stroke-width="1.800"/><path d="M11 38h-6v6M37 38h6v6M17 33v10M31 33v10" stroke-width="2.800"/>',
  ),
};

// ---------------------------------------------------------------------------
// Cats, doodles, meme props
// ---------------------------------------------------------------------------

/** Our house-style cat face: round head, pointy ears, dot eyes, tiny nose, whiskers. `sad` = X eyes. */
export function catFace(c: CatColors, sad = false): string {
  const fur = hx(c.fur);
  const dark = (c.fur & 0xff) + ((c.fur >> 8) & 0xff) + ((c.fur >> 16) & 0xff) < 220;
  const eye = dark ? '#fffaf0' : INK;
  const eyes = sad
    ? `<path d="M14.500 20l5 5M19.500 20l-5 5M28.500 20l5 5M33.500 20l-5 5" stroke="${eye}" stroke-width="2.200"/>`
    : `<path d="M17 23v.1M31 23v.1" stroke="${eye}" stroke-width="4.200"/>`;
  const mouth = sad ? '<path d="M21 34q3-3 6 0" stroke-width="1.800"/>' : '<path d="M20.500 31q1.800 2.400 3.500 0q1.800 2.400 3.500 0" stroke-width="1.800"/>';
  return svg(
    `<path d="M8 19L6 4l13 7z" fill="${fur}"/><path d="M40 19l2-15-13 7z" fill="${fur}"/><path d="M10 13L9 8l5 3zM38 13l1-5-5 3z" fill="${hx(c.ear)}" stroke="none"/>` +
      `<path d="M10 39q14 9 28 0v7H10z" fill="${hx(c.outfit)}"/>` +
      `<circle cx="24" cy="25" r="18" fill="${fur}"/><ellipse cx="24" cy="31" rx="8.500" ry="6" fill="${hx(c.fur2)}" stroke="none"/>` +
      eyes +
      `<path d="M22 27.500h4l-2 2.500z" fill="#ff7eb6" stroke-width="1.400"/>${mouth}` +
      `<path d="M3 27l8 1M3 33l8-2M45 27l-8 1M45 33l-8-2" stroke-width="1.500"/>`,
  );
}

export const ICON_PAW = svg(
  '<path d="M24 24q9 0 12 9q2 9-6 9q-3 0-6-2q-3 2-6 2q-8 0-6-9q3-9 12-9z" fill="currentColor"/><ellipse cx="9" cy="20" rx="4" ry="5.500" fill="currentColor"/><ellipse cx="18" cy="11" rx="4" ry="5.500" fill="currentColor"/>' +
    '<ellipse cx="30" cy="11" rx="4" ry="5.500" fill="currentColor"/><ellipse cx="39" cy="20" rx="4" ry="5.500" fill="currentColor"/>',
  '0 0 48 48',
  2.2,
);

export const ICON_STAR = svg('<path d="M24 3l6 13 14 2-10 10 3 15-13-7-13 7 3-15L4 18l14-2z" fill="#ffd23f"/>');
export const ICON_HEART = svg('<path d="M24 43Q3 28 6 15q2-8 10-8q5 0 8 5q3-5 8-5q8 0 10 8q3 13-18 28z" fill="#ff7eb6"/>');
export const ICON_CLOCK = svg('<circle cx="24" cy="26" r="17" fill="#fffaf0"/><path d="M24 15v11l7 5M17 4h14M24 4v5"/>');
export const ICON_HEAD = svg('<circle cx="24" cy="24" r="16" fill="#fffaf0"/><circle cx="24" cy="24" r="5" fill="#e8413c"/><path d="M24 3v9M24 36v9M3 24h9M36 24h9"/>');
export const ICON_BACK = svg('<path d="M10 6l24 4-3 34-24-4z" fill="#fffaf0"/><path d="M30 14l8 10-8 10" stroke="#e8413c" stroke-width="3.400"/><path d="M38 24H18" stroke="#e8413c" stroke-width="3.400"/>');
export const ICON_CROWN = svg('<path d="M5 38l-2-24 12 10 9-18 9 18 12-10-2 24z" fill="#ffd23f"/><path d="M5 38h38" /><circle cx="24" cy="29" r="3" fill="#e8413c" stroke-width="1.800"/>');

// Christmas event
const STAR = '<path d="M24 3l6.200 13.400 14.800 1.800-10.900 10.100 2.900 14.600L24 35.700l-13 7.200 2.900-14.600L3 18.200l14.800-1.800z" fill="#ffd23f"/>';
/** The First Star: it has a face, whiskers and a comet tail, like on grandma's cards. */
export const ICON_FIRST_STAR = svg(
  '<path d="M54 16Q34 2 4 4q14 5 20 10-12-1-22 3 18 1 28 8-10 1-16 6 20-3 34 4z" fill="#fff0a8" stroke-width="2.400"/>' +
    '<g transform="translate(44 0) scale(1.12)">' + STAR +
    '<path d="M18.500 23v2.500M29.500 23v2.500" stroke-width="3.400"/><path d="M21 29q1.500 2 3 0q1.500 2 3 0" stroke-width="2"/>' +
    '<path d="M14 27l-6 1M14 30l-5 3M34 27l6 1M34 30l5 3" stroke-width="1.500"/><circle cx="15.500" cy="27.500" r="1.800" fill="#ff9cc8" stroke="none"/><circle cx="32.500" cy="27.500" r="1.800" fill="#ff9cc8" stroke="none"/></g>',
  '0 0 102 52',
  2.8,
);
export const ICON_BOMBKA = svg('<path d="M20 5q4-4 8 0" /><rect x="19" y="7" width="10" height="7" rx="2" fill="#ffd23f"/><circle cx="24" cy="29" r="15.500" fill="#e8413c"/><path d="M9 26q7.500 6 15 0t15 0" stroke="#fffaf0" stroke-width="3"/><path d="M15 21q2-4 6-5" stroke="#ffb3b0" stroke-width="2.600"/>');
/** Snow lying on the top edge of the HP card, with a sprig of holly. */
export const SNOW_CAP = svg(
  '<path d="M4 15Q3 6 12 7q4-7 13-3 8-5 16 0 9-4 16 1 10-3 14 3 8 0 8 5 0 6-6 4-4 6-9 1-7 5-12-1-4 8-9 1-6 4-10-1-5 6-11 0-6 6-11 0-6 3-7-2z" fill="#fff" stroke-width="2"/>' +
    '<path d="M17 13Q8 15 5 7q8-4 12 6zM19 13q10 1 12-8-9-3-12 8z" fill="#59c46b" stroke-width="1.800"/><circle cx="16" cy="14.500" r="2.600" fill="#e8413c" stroke-width="1.500"/><circle cx="20.500" cy="14.500" r="2.600" fill="#e8413c" stroke-width="1.500"/>',
  '0 0 84 24',
  2,
);
/** Dad's lights: one of them never works. */
export const GARLAND = svg(
  '<path d="M2 5q34 14 68 3t68 3 68-3 68 3 68-3 62 0" stroke-width="2"/>' +
    ['#e8413c', '#ffd23f', '#59c46b', '#4c8fe6', '#ff7eb6', '#d9d4c8', '#ffd23f', '#e8413c', '#59c46b', '#ff8a3c']
      .map((c, i) => `<path d="M${20 + i * 40} ${i & 1 ? 9 : 11}q-6 9 0 13 6-4 0-13z" fill="${c}" stroke-width="1.800"/>`)
      .join(''),
  '0 -7 406 35',
  2,
);

/** Kill confirmation: a little star burst (no skulls in a toddler book). */
export const ICON_BURST = svg(
  '<path d="M24 2l4 12 10-8-4 12 12 2-10 7 8 9-12-1 1 12-9-8-9 8 1-12-12 1 8-9-10-7 12-2-4-12 10 8z" fill="#ffd23f"/>',
  '0 0 48 48',
  2.2,
);

/** Our own procedural-looking air horn (a can with a trumpet), not anybody's logo. */
export const ICON_AIRHORN = svg(
  '<rect x="6" y="24" width="13" height="20" rx="3" fill="#e8413c"/><path d="M9 24v-5h7v5" fill="#c4cad6"/><path d="M16 21h8l16-12v24L24 21" fill="#ffd23f"/><ellipse cx="40" cy="21" rx="3.500" ry="12" fill="#ff8a3c"/>' +
    '<path d="M9 31h7" stroke="#fffaf0" stroke-width="2.400"/>',
);

/** Pixel "deal with it" shades, drawn from scratch on a 26 x 7 pixel grid. */
export const ICON_SHADES = (() => {
  const rows = ['11111111111111111111111111', '00111111111100111111111100', '00121211111100121211111100', '00012121111000012121111000', '00001111110000001111110000', '00000111100000000111100000'];
  let body = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch !== '0') body += `<rect x="${x}" y="${y}" width="1.050" height="1.050" fill="${ch === '2' ? '#ffffff' : '#111111'}"/>`;
    }
  });
  return `<svg viewBox="0 0 26 6" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
})();

export const ICON_FLY = svg(
  '<ellipse cx="17" cy="18" rx="9" ry="5" fill="#eaf6ff" stroke-width="1.800" transform="rotate(-30 17 18)"/><ellipse cx="31" cy="18" rx="9" ry="5" fill="#eaf6ff" stroke-width="1.800" transform="rotate(30 31 18)"/><ellipse cx="24" cy="28" rx="7" ry="9" fill="#3a3a44"/><path d="M21 22v.1M27 22v.1" stroke="#e8413c" stroke-width="3"/>',
);

const SPLATS = [
  'M50 8q14-6 22 6q16-6 20 10q10 12-2 24q8 16-8 22q-2 18-20 14q-12 12-26 0q-18 4-20-14q-14-8-6-24q-10-14 6-22q4-16 18-12q6-8 16-4z',
  'M40 6q16-4 24 8q18-2 20 14q14 10 4 24q6 18-12 22q-6 14-22 8q-14 10-26-2q-18 0-18-18q-12-12 0-24q-2-16 14-18q4-12 16-14z',
  'M52 10q12-8 22 4q14 0 14 14q12 10 2 22q6 14-8 20q-4 16-20 10q-10 12-24 2q-16 4-18-12q-14-6-8-20q-8-14 6-20q2-14 16-12q8-12 18-8z',
];

/** Brown cartoon poop splat with drips, highlight and outline. `variant` 0..2. */
export function splat(variant: number): string {
  const d = SPLATS[variant % SPLATS.length];
  return (
    `<svg viewBox="-6 -4 112 132" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">` +
    `<path d="M24 70q-2 26 4 44q3 6 7 0q4-20 1-44zM58 76q-3 18 1 30q3 6 6 0q3-14 1-30zM78 62q-1 12 2 20q2 4 4 0q2-10 0-20z" fill="#8a5a2c"/>` +
    `<path d="${d}" fill="#9a6a3f"/><path d="M30 26q10-10 24-8" stroke="#c99a66" stroke-width="5" fill="none"/><path d="M62 60q8 2 14-6" stroke="#7a4f24" stroke-width="3" fill="none"/>` +
    `<circle cx="20" cy="48" r="3" fill="#c99a66" stroke="none"/><circle cx="70" cy="30" r="2.400" fill="#c99a66" stroke="none"/></g></svg>`
  );
}

/** Paper medal with ribbons. place 1..3. */
export function medal(place: number): string {
  const fill = place === 1 ? '#ffd23f' : place === 2 ? '#d9dde6' : '#e0a050';
  const rib = place === 1 ? '#e8413c' : place === 2 ? '#4c8fe6' : '#59c46b';
  return svg(
    `<path d="M14 26L8 46l8-4 4 6 5-18zM34 26l6 20-8-4-4 6-5-18z" fill="${rib}"/><circle cx="24" cy="19" r="16" fill="${fill}"/><circle cx="24" cy="19" r="11.500" stroke-width="1.600" stroke-dasharray="1 3.500"/>` +
      `<text x="24" y="26" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="18" fill="#fffaf0" stroke="${INK}" stroke-width="1.600" paint-order="stroke">${place}</text>`,
  );
}

/** Cover doodle per map sky type (used on the vote "book covers"). */
export function skyDoodle(sky: string): string {
  switch (sky) {
    case 'space':
      return svg(
        '<circle cx="34" cy="14" r="8" fill="#ffd23f"/><ellipse cx="34" cy="14" rx="13" ry="3.500" transform="rotate(-20 34 14)" stroke-width="2"/><path d="M10 8l1.300 3.200L14.500 12.500l-3.200 1.300L10 17l-1.300-3.200L5.500 12.500l3.200-1.300zM16 32l1 2.400 2.400 1-2.400 1-1 2.400-1-2.400-2.400-1 2.400-1z" fill="#fffaf0" stroke-width="1.600"/><path d="M40 34l1 2.400 2.400 1-2.400 1-1 2.400-1-2.400-2.400-1 2.400-1z" fill="#fffaf0" stroke-width="1.600"/>',
      );
    case 'kitchen':
      return svg(
        '<path d="M8 22h32v10q0 10-10 10H18q-10 0-10-10z" fill="#e8413c"/><path d="M4 22h40M40 26h4q3 0 3 4t-3 4h-4" /><path d="M17 15q-3-4 0-8M25 15q-3-4 0-8M33 15q-3-4 0-8" stroke-width="2"/>',
      );
    case 'sunny':
      return svg(
        '<circle cx="24" cy="24" r="10" fill="#ffd23f"/><path d="M24 3v7M24 38v7M3 24h7M38 24h7M9 9l5 5M34 34l5 5M39 9l-5 5M14 34l-5 5" stroke-width="3"/><path d="M20 23v.1M28 23v.1" stroke-width="2.600"/><path d="M20.500 27q3.500 3 7 0" stroke-width="1.800"/>',
      );
    case 'cardboard':
      return svg('<path d="M6 17l18-8 18 8v20l-18 8-18-8z" fill="#c9a26b"/><path d="M6 17l18 8 18-8M24 25v20"/><path d="M15 13l18 8" stroke="#fffaf0" stroke-width="3"/><path d="M30 34l6-2.700v5L30 39z" fill="#fffaf0" stroke-width="1.600"/>');
    case 'room':
      return svg(
        '<rect x="5" y="22" width="18" height="18" rx="2" fill="#e8413c"/><rect x="25" y="22" width="18" height="18" rx="2" fill="#4c8fe6"/><rect x="15" y="4" width="18" height="18" rx="2" fill="#ffd23f"/>' +
          `<g font-family="Anton,Impact,sans-serif" font-size="12" fill="#fffaf0" stroke="${INK}" stroke-width="1.200" paint-order="stroke" text-anchor="middle"><text x="24" y="18">6</text><text x="14" y="36">7</text><text x="34" y="36">!</text></g>`,
      );
    default:
      return svg('<path d="M10 6h28v36H10z" fill="#fffaf0"/><path d="M16 15h16M16 22h16M16 29h10" stroke-width="2"/><path d="M30 33l1.500 3.500L35 38l-3.500 1.500L30 43l-1.500-3.500L25 38l3.500-1.500z" fill="#ffd23f" stroke-width="1.600"/>');
  }
}

/** A scribbled cloud for paper decorations. */
export const DOODLE_CLOUD =
  '<svg viewBox="0 0 120 60" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M26 50q-20 0-20-15t18-15q4-16 24-14t22 14q14-6 24 4t4 20q-4 6-14 6z" fill="#fffaf0" stroke="#2a2233" stroke-width="3" stroke-linejoin="round"/></svg>';
