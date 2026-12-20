/**
 * Kici-Shooter 67 - map "karton": Kartonowe Miasto (Cardboard City). The competitive map.
 *
 * An original three-lane arena built from moving boxes in an attic, mirrored west / east
 * (two "bases"), 64 x 54 m:
 *
 *   north  - THE STREET: one long straight sniper lane between tall boxes, a sniper nest at each end
 *   middle - a 3 x 3 grid of boxes with 4 m corridors: the open courtyard with the Rainbow Cannon
 *            in the centre, hollow "open boxes" (rooms with doors cut in the cardboard) north,
 *            south, west and east of it, solid stacks in the corners
 *   south  - the ALLEY at floor level and, above its south side, the CATWALK on top of stacked
 *            boxes (3 m, with a 4 m crow's nest), reached by flattened-cardboard ramps from both
 *            bases and by the shoebox bridge from the roof of the south box
 *
 * Roofs of the north and south boxes (3 m) are reached by jump pads ("bubble wrap trampolines").
 * Decor conventions: standing props sit with pos on the floor, posters / windows are centred on the wall.
 */
import type { Decor, MapDef, RampSolid, Solid, SpawnPoint } from '../types';
import { box, cyl, decor, defaultTheme, pad, perimeter, pickup, ramp, spawn } from './kit';

// --- palette ---------------------------------------------------------------
const K = 0xc9a26b; // cardboard
const K_LIGHT = 0xdcbb85;
const K_PALE = 0xe8cf9f;
const K_DARK = 0xb58a55;
const K_DEEP = 0xa67a48;
const FLOOR = 0x9a7250;
const TIN = 0xcfd6df;
const BLUE = 0x4c8fe6;
const RED = 0xe8413c;
const YELLOW = 0xffd23f;
const TEAL = 0x3fc1c0;
const PINK = 0xff7eb6;
const PURPLE = 0x8b62d9;
const GREEN = 0x59c46b;
const BUBBLE = 0xcfeaf6;

const look = (x: number, y: number, z: number, tx: number, tz: number): SpawnPoint => spawn(x, y, z, (Math.atan2(-(tx - x), -(tz - z)) * 180) / Math.PI);

/** Mirror solids west <-> east (x -> -x). */
function mirror(list: Solid[], relabel: string[] = []): Solid[] {
  return list.map((s, i) => {
    const m: Solid = { ...s, min: [-s.max[0], s.min[1], s.min[2]], max: [-s.min[0], s.max[1], s.max[2]] };
    if (m.shape === 'ramp') (m as RampSolid).dir = s.shape === 'ramp' && s.dir === 'x+' ? 'x-' : s.shape === 'ramp' && s.dir === 'x-' ? 'x+' : (m as RampSolid).dir;
    if (relabel[i] !== undefined) m.label = relabel[i];
    return m;
  });
}

type Door = [number, number];
/** Cardboard wall along X (from x0 to x1, min z = z, thickness t) with doorways cut out. */
function wallX(x0: number, x1: number, z: number, t: number, h: number, color: number, doors: Door[] = [], label?: string): Solid[] {
  const out: Solid[] = [];
  let a = x0;
  for (const [d0, d1] of [...doors].sort((p, q) => p[0] - q[0])) {
    if (d0 > a) out.push(box(a, 0, z, d0 - a, h, t, 'cardboard', color, { noNav: true }));
    a = d1;
  }
  if (x1 > a) out.push(box(a, 0, z, x1 - a, h, t, 'cardboard', color, { noNav: true }));
  if (label && out.length) out[out.length - 1].label = label;
  return out;
}
/** Cardboard wall along Z (from z0 to z1, min x = x, thickness t) with doorways cut out. */
function wallZ(z0: number, z1: number, x: number, t: number, h: number, color: number, doors: Door[] = [], label?: string): Solid[] {
  const out: Solid[] = [];
  let a = z0;
  for (const [d0, d1] of [...doors].sort((p, q) => p[0] - q[0])) {
    if (d0 > a) out.push(box(x, 0, a, t, h, d0 - a, 'cardboard', color, { noNav: true }));
    a = d1;
  }
  if (z1 > a) out.push(box(x, 0, a, t, h, z1 - a, 'cardboard', color, { noNav: true }));
  if (label && out.length) out[out.length - 1].label = label;
  return out;
}
/** Square crate. Crates too tall to hop onto (> 1.25 m) are off limits for bot navigation unless they are part of a staircase. */
const crate = (x: number, y: number, z: number, s: number, h: number, color: number, label?: string, noNav = h > 1.25): Solid =>
  box(x, y, z, s, h, s, 'cardboard', color, { ...(label ? { label } : {}), ...(noNav ? { noNav: true } : {}) });

// --- shell: attic floor + the skyline of big moving boxes around the arena ------------------
const shell: Solid[] = [
  box(-34, -1, -29, 68, 1, 58, 'wood', FLOOR),
  // north
  box(-34, 0, -29, 22, 6.5, 2, 'cardboard', K_DARK, { noNav: true, label: 'PRZEPROWADZKI MIAU I SYN' }),
  box(-12, 0, -29, 22, 7.6, 2, 'cardboard', K, { noNav: true, label: 'STRYCH' }),
  box(10, 0, -29, 24, 6.0, 2, 'cardboard', K_DEEP, { noNav: true, label: 'NIE OTWIERAĆ DO 2067' }),
  // south
  box(-34, 0, 27, 28, 7.2, 2, 'cardboard', K, { noNav: true, label: 'RZECZY Z PIWNICY' }),
  box(-6, 0, 27, 22, 6.2, 2, 'cardboard', K_DARK, { noNav: true, label: 'OZDOBY ŚWIĄTECZNE' }),
  box(16, 0, 27, 18, 7.8, 2, 'cardboard', K_DEEP, { noNav: true, label: 'UBRANKA 0-3 M' }),
  // west
  box(-34, 0, -27, 2, 7.0, 27, 'cardboard', K_LIGHT, { noNav: true, label: 'BAZA NIEBIESKA' }),
  box(-34, 0, 0, 2, 6.2, 27, 'cardboard', K, { noNav: true, label: 'KRUCHE' }),
  // east
  box(32, 0, -27, 2, 6.4, 27, 'cardboard', K, { noNav: true, label: 'KRUCHE' }),
  box(32, 0, 0, 2, 7.4, 27, 'cardboard', K_LIGHT, { noNav: true, label: 'BAZA CZERWONA' }),
  ...perimeter([-32, 0, -27], [32, 20, 27]),
];

// --- middle: the courtyard ----------------------------------------------------------------
const courtyard: Solid[] = [
  ...wallX(-7, 7, -11, 0.6, 2.8, K_LIGHT, [[-1.6, 1.6]], 'IF I FITS'),
  ...wallX(-7, 7, 2.4, 0.6, 2.8, K_LIGHT, [[-1.6, 1.6]], 'I SITS'),
  ...wallZ(-10.4, 2.4, -7, 0.6, 2.8, K_PALE, [[-5.6, -2.4]]),
  ...wallZ(-10.4, 2.4, 6.4, 0.6, 2.8, K_PALE, [[-5.6, -2.4]]),
  // bubble wrap on the floor + the tin lid pedestal of the Rainbow Cannon
  box(-4.5, 0, -8.5, 9, 0.04, 9, 'plastic', BUBBLE),
  cyl(0, 0, -4, 1.8, 0.4, 'metal', TIN),
  // corner cover
  crate(-5.6, 0, -9.6, 1.5, 1.1, K_DARK, 'KRUCHE'),
  crate(4.1, 0, -9.6, 1.5, 1.7, K, '67 SZT.'),
  crate(-5.6, 0, 0.1, 1.5, 1.7, K, 'GÓRA'),
  crate(4.1, 0, 0.1, 1.5, 1.1, K_DARK, 'DÓŁ'),
];

// --- middle: west open box (mirrored to the east) --------------------------------------------
const westBox: Solid[] = [
  ...wallZ(-11, 3, -20, 0.6, 3.2, K, [[-9.4, -6.8]], 'TA STRONA DO GÓRY'),
  ...wallZ(-11, 3, -11.6, 0.6, 3.2, K, [[-5.4, -2.6]]),
  ...wallX(-19.4, -11.6, -11, 0.6, 3.2, K_DARK),
  ...wallX(-19.4, -11.6, 2.4, 0.6, 3.2, K_DARK, [[-17, -14.4]]),
  // partition: makes the way through twisty
  box(-15.6, 0, -10.4, 0.6, 3.2, 6, 'cardboard', K_PALE, { noNav: true }),
  crate(-13.6, 0, 0.4, 1.4, 1.1, K_DEEP),
  crate(-19.3, 0, -3.4, 1.3, 1.1, K_DEEP),
];

// --- north row: solid stacks in the corners, the hollow north box in the middle -----------------
const northWest: Solid[] = [
  box(-20, 0, -21, 4, 5.2, 6, 'cardboard', K_DARK, { noNav: true, label: 'KRUCHE' }),
  box(-16, 0, -21, 3.5, 4.2, 6, 'cardboard', K, { noNav: true, label: '67 SZT.' }),
];
const northBox: Solid[] = [
  box(-8.5, 2.7, -21, 17, 0.3, 6, 'cardboard', K_PALE, { label: 'NIE RZUCAĆ KOTEM' }),
  ...wallX(-8.5, 8.5, -21, 0.5, 2.7, K_LIGHT, [
    [-6.3, -3.7],
    [3.7, 6.3],
  ]),
  ...wallX(-8.5, 8.5, -15.5, 0.5, 2.7, K_LIGHT, [[-1.5, 1.5]]),
  ...wallZ(-20.5, -15.5, -8.5, 0.5, 2.7, K, [[-19.3, -16.7]]),
  ...wallZ(-20.5, -15.5, 8, 0.5, 2.7, K, [[-19.3, -16.7]]),
  box(-1.2, 0, -19.2, 2.4, 1.1, 1.5, 'cardboard', K_DEEP, { label: 'OSTROŻNIE KOT' }),
];

// --- south row: solid stacks in the corners, the hollow south box in the middle -----------------
const southWest: Solid[] = [
  box(-20, 0, 7, 4, 4.6, 6, 'cardboard', K, { noNav: true, label: 'TA STRONA DO GÓRY' }),
  box(-16, 0, 7, 4, 3.6, 6, 'cardboard', K_DARK, { noNav: true, label: 'ZABAWKI' }),
];
const southBox: Solid[] = [
  box(-8, 2.7, 7, 16, 0.3, 6, 'cardboard', K_PALE, { label: 'KLOCKI 6767 EL.' }),
  ...wallX(-8, 8, 7, 0.5, 2.7, K_LIGHT, [[-1.6, 1.6]]),
  ...wallX(-8, 8, 12.5, 0.5, 2.7, K_LIGHT, [
    [-6, -3.2],
    [3.2, 6],
  ]),
  ...wallZ(7.5, 12.5, -8, 0.5, 2.7, K),
  ...wallZ(7.5, 12.5, 7.5, 0.5, 2.7, K),
  crate(2.2, 0, 9.2, 1.4, 1.1, K_DEEP),
];

// --- south: the catwalk on stacked boxes, the crow's nest and the shoebox bridge ----------------
const catwalk: Solid[] = [
  box(-23, 0, 20.5, 8, 3, 6.5, 'cardboard', K_LIGHT, { label: 'KSIĄŻECZKI (1000 RAZY)' }),
  box(-15, 0, 20.5, 8, 3, 6.5, 'cardboard', K, { label: 'KRUCHE' }),
  box(-7, 0, 20.5, 14, 3, 6.5, 'cardboard', K_PALE, { label: 'SIGMA TRANSPORT' }),
  box(7, 0, 20.5, 8, 3, 6.5, 'cardboard', K, { label: 'NIE RZUCAĆ KOTEM' }),
  box(15, 0, 20.5, 8, 3, 6.5, 'cardboard', K_LIGHT, { label: 'KUWETA (CZYSTA)' }),
  // crow's nest + its two little ramps
  box(-4, 3, 23.5, 8, 1, 3.5, 'cardboard', K_DARK, { label: '67' }),
  ramp(-7, 3, 23.5, 3, 1, 3.5, 'x+', 'cardboard', K_LIGHT),
  ramp(4, 3, 23.5, 3, 1, 3.5, 'x-', 'cardboard', K_LIGHT),
  // flattened-cardboard ramps from the bases
  ramp(-29, 0, 21.5, 6, 3, 5.5, 'x+', 'cardboard', K_PALE, { label: 'GÓRA' }),
  ramp(23, 0, 21.5, 6, 3, 5.5, 'x-', 'cardboard', K_PALE, { label: 'GÓRA' }),
  // the shoebox bridge to the roof of the south box (with shoebox rims) and its pillar
  box(-2, 2.7, 13, 4, 0.3, 7.5, 'cardboard', 0xf2f2ee, { label: 'BUTY ROZM. 67' }),
  box(-2, 3, 13, 0.25, 0.6, 7.5, 'cardboard', 0xe8413c),
  box(1.75, 3, 13, 0.25, 0.6, 7.5, 'cardboard', 0xe8413c),
  box(-0.8, 0, 16.2, 1.6, 2.7, 1.6, 'cardboard', K_DEEP, { label: 'KRUCHE' }),
];
/** Catwalk dressing on the west half (mirrored). */
const catwalkWest: Solid[] = [
  // parapet + crate as cover up top
  box(-21, 3, 20.5, 4, 1.1, 0.5, 'cardboard', K_DARK),
  crate(-11.6, 3, 22.6, 1.4, 1.2, K_DEEP, 'KRUCHE'),
  crate(-18.6, 3, 24.6, 1.4, 1.1, K_DARK),
  // crate steps from the alley (jump, jump, jump)
  crate(-16, 0, 19, 1.5, 1.0, K_DARK),
  crate(-14.5, 0, 19, 1.5, 2.0, K_DEEP, 'IF I FITS', false),
];

// --- lanes dressing (west half, mirrored) --------------------------------------------------------
const streetWest: Solid[] = [
  // sniper nest at the end of the street (2 m stack + a flattened-cardboard ramp)
  box(-27.6, 0, -27, 3.4, 2.0, 2.6, 'cardboard', K_LIGHT, { label: 'OSTROŻNIE KOT' }),
  ramp(-24.2, 0, -27, 4.2, 2.0, 2.6, 'x-', 'cardboard', K_PALE),
  // a small box next to the nest: the hop-up
  box(-27, 0, -24.4, 1, 1.0, 1.4, 'cardboard', K_DARK),
  // cover along the street
  box(-12, 0, -27, 1.7, 1.7, 2.0, 'cardboard', K_DEEP, { noNav: true, label: 'KRUCHE' }),
  crate(-8.6, 0, -24.9, 1.5, 1.1, K_DARK),
  cyl(-18.5, 0, -22.2, 0.9, 1.5, 'metal', TIN, { noNav: true }),
];
const alleyWest: Solid[] = [
  cyl(-10, 0, 16.4, 1.2, 2.2, 'metal', BLUE, { noNav: true }),
  crate(-5.4, 0, 18.4, 1.5, 1.1, K_DARK, 'DÓŁ'),
  crate(-20.6, 0, 14.2, 1.6, 1.6, K_DEEP),
];
const baseWest: Solid[] = [
  // big boxes that split the base into three spawn bays
  box(-32, 0, -10.6, 4.6, 3.4, 3.2, 'cardboard', K_DARK, { noNav: true, label: 'NIE RZUCAĆ KOTEM' }),
  box(-32, 0, 3.8, 4.6, 2.6, 3.2, 'cardboard', K_LIGHT, { noNav: true, label: 'PAMIĄTKI' }),
  crate(-24.6, 0, -1.6, 1.5, 1.1, K_DEEP),
  cyl(-24.4, 0, 10.2, 1.1, 2.0, 'metal', BLUE, { noNav: true }),
  crate(-24.2, 0, -16.4, 1.5, 1.6, K_DARK, 'KRUCHE'),
];

/** One-off props that break the symmetry (so you always know which side you are on). */
const oneOffs: Solid[] = [
  // bubble wrap roll in the east alley, tape roll in the west base
  cyl(6.4, 0, 14.6, 0.9, 1.5, 'plastic', BUBBLE, { noNav: true }),
  cyl(-27.5, 0, 17.6, 1.3, 0.9, 'plastic', YELLOW),
  // a forgotten book in the middle of the street: low cover next to the TRYB 67 catnip
  box(-1.6, 0, -27, 3.2, 0.5, 2.2, 'book', PURPLE, { label: 'Kotek mówi NIE' }),
  box(-1.3, 0.5, -26.9, 2.6, 0.45, 1.9, 'book', GREEN, { label: 'Kotek nie chce spać. Tom 67' }),
  // toy blocks in the bases
  box(-22.9, 0, 4.2, 1.4, 1.4, 1.4, 'toyblock', BLUE, { label: 'K', noNav: true }),
  box(-22.9, 0, 5.6, 1.4, 1.4, 1.4, 'toyblock', TEAL, { label: 'I', noNav: true }),
  box(21.5, 0, 4.2, 1.4, 1.4, 1.4, 'toyblock', RED, { label: 'C', noNav: true }),
  box(21.5, 0, 5.6, 1.4, 1.4, 1.4, 'toyblock', PINK, { label: 'I', noNav: true }),
];

const solids: Solid[] = [
  ...shell,
  ...courtyard,
  ...westBox,
  ...mirror(westBox, ['KRUCHE']),
  ...northWest,
  ...mirror(northWest, ['ŚWIĘTA', 'IF I FITS']),
  ...northBox,
  ...southWest,
  ...mirror(southWest, ['PAMIĄTKI', 'NIE WIEM CO TO']),
  ...southBox,
  ...catwalk,
  ...catwalkWest,
  ...mirror(catwalkWest),
  ...streetWest,
  ...mirror(streetWest).map((s) => (s.shape === 'cyl' ? { ...s, color: TIN } : s)),
  ...alleyWest,
  ...mirror(alleyWest).map((s) => (s.shape === 'cyl' ? { ...s, color: RED } : s)),
  ...baseWest,
  ...mirror(baseWest).map((s) => (s.shape === 'cyl' ? { ...s, color: RED } : s)),
  ...oneOffs,
];

// --- decor ------------------------------------------------------------------------------------
const decorList: Decor[] = [
  // posters on the big perimeter boxes
  decor('poster', -22, 2.2, -26.97, { param: 'sigma' }),
  decor('poster', 21, 2.2, -26.97, { param: 'gg_ez' }),
  decor('poster', 0, 4.6, -26.97, { param: '67', scale: 1.4 }),
  decor('poster', -31.97, 2.2, -19, { param: 'if_i_fits', yawDeg: 90 }),
  decor('poster', -31.97, 2.2, 14, { param: 'keep_calm', yawDeg: 90 }),
  decor('poster', 31.97, 2.2, -19, { param: 'deal_with_it', yawDeg: -90 }),
  decor('poster', 31.97, 2.2, 14, { param: 'wanted', yawDeg: -90 }),
  decor('poster', -14, 5.2, 26.97, { param: 'loading_cat', yawDeg: 180 }),
  decor('poster', 14, 5.2, 26.97, { param: 'rodzic_1000', yawDeg: 180 }),
  // posters on the boxes in the middle
  decor('poster', -18, 2.4, -14.97, { param: 'no_thoughts' }),
  decor('poster', 18, 2.4, -14.97, { param: 'kotki_stonks' }),
  decor('poster', -18, 2.2, 6.97, { param: 'side_eye', yawDeg: 180 }),
  decor('poster', 18, 2.2, 6.97, { param: 'oiia', yawDeg: 180 }),
  decor('poster', -4.3, 1.5, -10.37, { param: 'nie', scale: 0.8 }),
  // attic windows + lamps
  decor('window', -12, 5, -26.97, { scale: 1.4 }),
  decor('window', 12, 4.4, -26.97, { scale: 1.2 }),
  decor('window', 31.97, 5.2, 6, { yawDeg: -90, scale: 1.3 }),
  decor('window', -31.97, 4.8, -6, { yawDeg: 90, scale: 1.3 }),
  decor('lamp', 0, 9, -4, { scale: 1.5 }),
  decor('lamp', -26, 9, 0),
  decor('lamp', 26, 9, 0),
  decor('lamp', 0, 9, 17),
  decor('clock', 0, 4.9, 26.97, { yawDeg: 180 }),
  // packing-tape bunting
  decor('bunting', -20, 5.2, -21, { pos2: [-8.5, 3.2, -21] }),
  decor('bunting', 8.5, 3.2, -21, { pos2: [20, 5.2, -21] }),
  decor('bunting', -7, 2.9, -11, { pos2: [7, 2.9, -11] }),
  decor('bunting', -7, 2.9, 3, { pos2: [7, 2.9, 3] }),
  decor('bunting', -16, 4.7, 13, { pos2: [-2, 3.7, 20.5] }),
  decor('bunting', 16, 4.7, 13, { pos2: [2, 3.7, 20.5] }),
  // things you find in an attic
  decor('yarnball', -13.2, 0, -13, { color: PINK }),
  decor('yarnball', 21.4, 0, -12.6, { color: TEAL, scale: 1.3 }),
  decor('yarnball', 3, 3, 24.4, { color: YELLOW }),
  decor('yarnball', -27.4, 2, -26, { color: BLUE, scale: 0.8 }),
  decor('teddy', -18, 5.2, -18, { yawDeg: 20, scale: 1.4 }),
  decor('teddy', 14, 3.6, 10, { yawDeg: 200, scale: 1.2 }),
  decor('teddy', -30, 3.4, -9, { yawDeg: 90 }),
  decor('duck', 18, 5.2, -18, { yawDeg: -30, scale: 1.4 }),
  decor('duck', 30, 2.6, 5.4, { yawDeg: -90 }),
  decor('ball', -14, 3.6, 10, { color: RED, scale: 1.3 }),
  decor('ball', 23.4, 0, 18.4, { color: YELLOW }),
  decor('plant', 29.6, 3.4, -9, { scale: 1.2 }),
  decor('plant', -30, 2.6, 5.4),
  decor('cactus', 5.6, 3, -19.4),
  decor('crayon', -3.4, 0.04, -6.4, { color: RED, yawDeg: 40 }),
  decor('crayon', 3.6, 0.04, -1.4, { color: BLUE, yawDeg: 130 }),
  decor('crayon', 12.6, 0, 18.8, { color: GREEN, yawDeg: 80 }),
  decor('crayon', -25, 0, -20, { color: YELLOW, yawDeg: 10 }),
  decor('fishbone', -9.2, 0, 4.6, { yawDeg: 30 }),
  decor('fishbone', 15.4, 0, -24.4, { yawDeg: 100 }),
  decor('mouse', -21.6, 0, -13),
  decor('mouse', 9, 0, 0),
  decor('mouse', 2, 0, 15),
  decor('mouse', 14, 3, 23),
  decor('rug', -27, 0.01, -3.4, { param: 'paws', scale: 1.2, yawDeg: 90 }),
  decor('rug', 27, 0.01, -3.4, { param: 'stripes', scale: 1.2, yawDeg: 90 }),
  decor('rug', 0, 0.01, 10, { param: 'bubble' }),
  decor('pawprints', -16, 0.01, -24, { yawDeg: 90 }),
  decor('pawprints', 12, 0.01, -24, { yawDeg: -90 }),
  decor('pawprints', -10, 0.01, -1, { yawDeg: 0 }),
  decor('pawprints', 10, 0.01, 5, { yawDeg: 180 }),
  decor('pawprints', -14, 0.01, 16.6, { yawDeg: 90 }),
  decor('pawprints', 0, 3.01, 17, { yawDeg: 0 }),
  decor('pawprints', -26, 1.6, 24.2, { yawDeg: 90 }),
  decor('sign', -22.4, 0, -22.6, { param: 'ULICA SNAJPERSKA', yawDeg: -90 }),
  decor('sign', 22.4, 0, 18.6, { param: 'ZAUŁEK 67', yawDeg: 90 }),
  decor('sign', 0, 0, 4.6, { param: 'PLAC KARTONOWY', yawDeg: 0 }),
  decor('balloon', -29, 5, 24, { color: BLUE }),
  decor('balloon', 29, 5, 24, { color: RED }),
  decor('balloon', 0, 6.4, 25.4, { color: YELLOW }),
  decor('star', -6, 8.5, -18, { color: YELLOW }),
  decor('star', 9, 9, 8, { color: YELLOW }),
];

export const map: MapDef = {
  id: 'karton',
  name: { pl: 'Kartonowe Miasto', en: 'Cardboard City' },
  bookTitle: { pl: 'Kici-Shooter mówi: PIF-PAF!', en: 'Kici-Shooter Says: BANG-BANG!' },
  story: {
    pl: 'To jest strych. Na strychu stoją kartony. W kartonach mieszkają koty. Każdy kot mówi: jak się mieszczę, to siedzę. A potem każdy kot mówi: PIF-PAF!',
    en: 'This is the attic. The attic is full of boxes. The boxes are full of cats. Every cat says: if I fits, I sits. And then every cat says: BANG-BANG!',
  },
  moral: {
    pl: 'Morał: droga zabawka jest fajna. Ale karton po zabawce jest lepszy.',
    en: 'Moral: the expensive toy is nice. But the box it came in is better.',
  },
  theme: defaultTheme({
    sky: 'cardboard',
    skyTop: 0xd9b888,
    skyBottom: 0xfff0d2,
    fogColor: 0xf3deb8,
    fogNear: 55,
    fogFar: 150,
    ambient: 0xfff3dc,
    ambientGround: 0xc9a26b,
    ambientIntensity: 1.15,
    sunColor: 0xffe2a8,
    sunIntensity: 1.5,
    sunDir: [0.35, 1, -0.45],
    outline: 0x3a2a1c,
    gravity: 1,
    music: 'cardboard',
  }),
  bounds: { min: [-34, -4, -29], max: [34, 22, 29] },
  killY: -5,
  solids,
  spawns: [
    // west base bays
    look(-29.4, 0, -16.6, -20, -13),
    look(-29.4, 0, -3.4, -20, -8),
    look(-29.4, 0, 11.6, -20, 15),
    // east base bays
    look(29.4, 0, -16.6, 20, -13),
    look(29.4, 0, -3.4, 20, -8),
    look(29.4, 0, 11.6, 20, 15),
    // inside the west / east open boxes
    look(-13.3, 0, -8.4, -13.3, 0),
    look(13.3, 0, -8.4, 13.3, 0),
    // the alley
    look(-17.6, 0, 15.6, -8, 15),
    look(17.6, 0, 15.6, 8, 15),
    // the street, tucked behind the tall crates
    look(-14.6, 0, -25.6, -14, -18),
    look(14.6, 0, -25.6, 14, -18),
  ],
  pickups: [
    pickup('tecza', 0, 0.4, -4, 60, 25),
    pickup('catnip67', 0, 0, -23.4, 75, 30),
    pickup('catnip', -17.6, 0, 0.4, 45),
    pickup('catnip', 17.6, 0, 0.4, 45),
    pickup('chonk', 0, 4, 25.2, 60, 20),
    pickup('cream', 0, 0, -16.8, 60, 20),
    pickup('armor', 0, 0, 10.4, 30),
    pickup('armor', -25.9, 2, -25.7, 30),
    pickup('armor', 25.9, 2, -25.7, 30),
    pickup('milk', -26, 0, -13.4, 15),
    pickup('milk', 26, 0, -13.4, 15),
    pickup('milk', -26.6, 0, 14.4, 15),
    pickup('milk', 26.6, 0, 14.4, 15),
    pickup('milk', -10.5, 0, -18.6, 15),
    pickup('milk', 10.5, 0, -18.6, 15),
    pickup('tuna', 0, 3, -18, 25),
    pickup('tuna', 0, 3, 9.4, 25),
    pickup('tuna', 0, 0, 14.6, 25),
    pickup('kibble', -9, 0, -4, 20),
    pickup('kibble', 9, 0, -4, 20),
    pickup('kibble', -15, 3, 24.4, 20),
    pickup('kibble', 15, 3, 24.4, 20),
  ],
  jumpPads: [
    // bubble wrap trampolines: corridor corners -> roof of the south box
    pad(-9.8, 0, 4.8, 4.9, 13.6, 5.3),
    pad(9.8, 0, 4.8, -4.9, 13.6, 5.3),
    // corridor corners -> roof of the north box
    pad(-10.6, 0, -12.8, 5.2, 13.6, -4.9),
    pad(10.6, 0, -12.8, -5.2, 13.6, -4.9),
  ],
  teleporters: [],
  hazards: [],
  decor: decorList,
  players: [2, 12],
};
