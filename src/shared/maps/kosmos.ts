/**
 * Kici-Shooter 67 - map "kosmos": Kosmiczna Kuweta (The Space Litter Box).
 *
 * Low gravity (0.45): floating islands over the void, laid out as a wheel, 76 x 79 m:
 *
 *   hub     - the MOON (y 0) with the Rainbow Cannon at the bottom of the central crater (y -1.2)
 *   north   - the SPACE STATION ring segment (deck 1.0, glazed corridor, roof perch 4.4)
 *   east    - the CHEESE asteroid (base 0.6, sniper block 2.9)
 *   south   - the ROCKET platform (0) with the gantry tower (4.0)
 *   west    - the LITTER BOX planet (sand 0.3, hood roof 3.6)
 *   spokes  - four rainbow bridges from the moon, 4 m wide
 *   rim     - NE: rainbow bridge + corner asteroid + rainbow ramp up to the cheese block
 *             SE / NW: belts of stepping-stone asteroids (the risky routes, no rims)
 *             SW: rainbow bridge + corner asteroid + rainbow bridge
 *   The two corner asteroids are linked by a wormhole (teleporter pair).
 *
 * Jump pads (g = 9 m/s^2): moon -> station roof, moon -> gantry top, cheese block -> moon, hood roof -> moon.
 * Falling off anything is death. Bot navigation only walks ramps of <= 0.06 rise / run, so the rainbow
 * ramps are that gentle and every perch with a steep ramp also has a stack of crates (steps of <= 1.2 m).
 * Decor conventions: standing props sit with pos on the floor, posters are centred on the wall,
 * flying things are centred in the air.
 */
import type { Decor, MapDef, Solid, SpawnPoint } from '../types';
import { box, cyl, decor, defaultTheme, pad, perimeter, pickup, ramp, spawn, tele } from './kit';

// --- palette ---------------------------------------------------------------
const MOON = 0xdcd8ec;
const MOON_DARK = 0xbdb6d8;
const ROCK = 0xa79fc6;
const ASTEROID = 0xc9b5ea;
const ASTEROID_2 = 0xb7c4f0;
const CHEESE = 0xffd65c;
const CHEESE_DARK = 0xf2b93b;
const STEEL = 0xdfe6f2;
const STEEL_DARK = 0xaab6cc;
const GLASS = 0x9fdcff;
const SAND = 0xf5e2a8;
const SAND_DARK = 0xecd08a;
const POO = 0x8a5a35;
const TEAL = 0x3fc1c0;
const TEAL_DARK = 0x2fa3a8;
const PINK = 0xff7eb6;
const ORANGE = 0xff8a3c;
const YELLOW = 0xffd23f;
const RED = 0xe8413c;
const PURPLE = 0x8b62d9;
const BLUE = 0x4c8fe6;
const WHITE = 0xffffff;

/** Spawn at (x, y, z) looking at (tx, tz). */
const look = (x: number, y: number, z: number, tx: number, tz: number): SpawnPoint => spawn(x, y, z, (Math.atan2(-(tx - x), -(tz - z)) * 180) / Math.PI);

/** Low rim (0.6 m) on a dangerous edge: stops you walking off, does not stop you jumping off. */
const rim = (x: number, y: number, z: number, sx: number, sz: number, style: 'metal' | 'cheese' | 'plastic', color: number): Solid => box(x, y, z, sx, 0.6, sz, style, color, { noNav: true });

// --- hub: the moon ------------------------------------------------------------
const moon: Solid[] = [
  box(-13, -5, -13, 26, 5, 8, 'moon', MOON),
  box(-13, -5, 5, 26, 5, 8, 'moon', MOON),
  box(-13, -5, -5, 8, 5, 10, 'moon', MOON),
  box(5, -5, -5, 8, 5, 10, 'moon', MOON),
  // the crater: floor (1.2 m deep, so you can also hop out), two ramps, the glowing pedestal of the Rainbow Cannon
  box(-5, -5, -5, 10, 3.8, 10, 'moon', MOON_DARK),
  ramp(-5, -1.2, -5, 4, 1.2, 3, 'x-', 'moon', MOON),
  ramp(1, -1.2, 2, 4, 1.2, 3, 'x+', 'moon', MOON),
  cyl(0, -1.2, 0, 1.1, 0.25, 'plastic', PINK),
  // round mounds on the corners
  cyl(-11.5, -5.6, -11.5, 3.5, 5.95, 'moon', MOON_DARK),
  cyl(11.5, -5.6, -11.5, 3.5, 5.95, 'moon', MOON_DARK),
  cyl(-11.5, -5.6, 11.5, 3.5, 5.95, 'moon', MOON_DARK),
  cyl(11.5, -5.6, 11.5, 3.5, 5.95, 'moon', MOON_DARK),
  // moon rocks
  cyl(-8, 0, -8, 1.6, 2.8, 'moon', ROCK, { noNav: true }),
  cyl(8, 0, 8, 1.6, 2.8, 'moon', ROCK, { noNav: true }),
  box(8.5, 0, -7.5, 3, 1.2, 1.5, 'moon', ROCK),
  box(-11.5, 0, 6, 1.5, 1.2, 3, 'moon', ROCK),
  box(-4, 0, -12.6, 1.6, 2.4, 1.6, 'moon', ROCK, { noNav: true }),
  box(2.4, 0, 11, 1.6, 2.4, 1.6, 'moon', ROCK, { noNav: true }),
];

// --- spokes: rainbow bridges from the moon ----------------------------------------
// Every rainbow ramp rises at most 0.06 m per metre: that is what bot navigation can walk.
const spokes: Solid[] = [
  ramp(-2, 0, -30, 4, 1, 17, 'z-', 'rainbow', WHITE), // north, up to the station
  ramp(13, 0, -2, 11, 0.6, 4, 'x+', 'rainbow', WHITE), // east, up to the cheese
  box(-2, -0.3, 13, 4, 0.3, 17, 'rainbow', WHITE), // south, to the rocket platform
  box(-24, -0.3, -2, 11, 0.3, 4, 'rainbow', WHITE), // west, to the litter box
];

// --- north: the space station ring segment ---------------------------------------
const station: Solid[] = [
  box(-17, 0, -39, 34, 1, 9, 'metal', STEEL),
  box(-12, -1.8, -37.5, 24, 1.8, 6, 'metal', STEEL_DARK),
  // outer (north) wall: rails on the end decks, sill + panorama window along the corridor
  box(-17, 1, -39, 6, 1.1, 0.4, 'metal', TEAL, { noNav: true }),
  box(11, 1, -39, 6, 1.1, 0.4, 'metal', TEAL, { noNav: true }),
  box(-11, 1, -39, 22, 0.9, 0.4, 'metal', STEEL_DARK),
  box(-11, 1.9, -39, 22, 2.1, 0.4, 'glass', GLASS),
  // inner (south) wall with the airlock door facing the moon
  box(-11, 1, -30.4, 3.5, 3, 0.4, 'metal', ORANGE),
  box(-7.5, 1, -30.4, 5.5, 0.9, 0.4, 'metal', STEEL_DARK),
  box(-7.5, 1.9, -30.4, 5.5, 2.1, 0.4, 'glass', GLASS),
  box(7.5, 1, -30.4, 3.5, 3, 0.4, 'metal', ORANGE),
  box(2, 1, -30.4, 5.5, 0.9, 0.4, 'metal', STEEL_DARK),
  box(2, 1.9, -30.4, 5.5, 2.1, 0.4, 'glass', GLASS),
  // bulkheads with 3 m doors
  box(-11, 1, -38.6, 0.4, 3, 2.6, 'metal', STEEL_DARK),
  box(-11, 1, -33, 0.4, 3, 2.6, 'metal', STEEL_DARK),
  box(10.6, 1, -38.6, 0.4, 3, 2.6, 'metal', STEEL_DARK),
  box(10.6, 1, -33, 0.4, 3, 2.6, 'metal', STEEL_DARK),
  // roof (perch) + what stands on it
  box(-11, 4, -39, 22, 0.4, 9, 'metal', STEEL),
  cyl(-6, 4.4, -35, 1.3, 1.1, 'metal', TEAL),
  box(1.2, 4.4, -37.6, 2.6, 1.2, 1.4, 'metal', ORANGE),
  // ramp from the east deck to the roof
  ramp(11, 1, -38.6, 6, 3.4, 2.6, 'x-', 'metal', YELLOW),
  // cargo crates on the west deck: steps up to the roof
  box(-15, 1, -38.6, 2, 1.2, 2, 'metal', YELLOW),
  box(-13, 1, -38.6, 2, 2.3, 2, 'metal', ORANGE),
  // inside: consoles + the reactor column
  box(-6.5, 1, -36.2, 2.2, 1.1, 1.4, 'metal', ORANGE),
  box(4.5, 1, -33.6, 2.2, 1.1, 1.4, 'metal', TEAL),
  cyl(0, 1, -34.7, 0.9, 3, 'metal', PINK),
];

// --- north-east: gentle bridge, corner asteroid, gentle ramp up to the cheese block ---------
const northEast: Solid[] = [
  cyl(32, -2.4, -34, 5, 3.95, 'moon', ASTEROID),
  ramp(17, 1, -36, 11, 0.6, 4, 'x+', 'rainbow', WHITE),
  ramp(31, 1.6, -31, 4, 1.3, 23, 'z+', 'rainbow', WHITE),
  // rock nook around the spawn (open to the east)
  box(30.6, 1.55, -36.1, 3.8, 2.4, 0.6, 'moon', ROCK, { noNav: true }),
  box(30.6, 1.55, -38.6, 0.6, 2.4, 2.5, 'moon', ROCK, { noNav: true }),
];

// --- east: the cheese asteroid ---------------------------------------------------
const cheese: Solid[] = [
  box(24, -3, -8, 14, 3.6, 16, 'cheese', CHEESE),
  box(31, 0.6, -8, 7, 2.3, 7, 'cheese', CHEESE_DARK),
  ramp(25, 0.6, -8, 6, 2.3, 3.5, 'x+', 'cheese', CHEESE),
  // a cheese cube: the hop-up to the block from the south
  box(33, 0.6, -1, 2, 1.15, 2, 'cheese', CHEESE),
  // cheese chunks as cover
  box(31.5, 0.6, 2.5, 3, 2.2, 2, 'cheese', CHEESE_DARK, { noNav: true }),
  cyl(27.5, 0.6, 5, 1.2, 1.3, 'cheese', CHEESE_DARK, { noNav: true }),
  box(25, 0.6, -3.6, 1.6, 1.4, 1.2, 'cheese', CHEESE_DARK, { noNav: true }),
  // rims
  rim(37.6, 0.6, -1, 0.4, 9, 'cheese', CHEESE_DARK),
  rim(30.5, 0.6, 7.6, 7.1, 0.4, 'cheese', CHEESE_DARK),
  rim(37.6, 2.9, -8, 0.4, 7, 'cheese', CHEESE),
  rim(35, 2.9, -8, 2.6, 0.4, 'cheese', CHEESE),
];

// --- west: the litter box planet ---------------------------------------------------
const litter: Solid[] = [
  box(-38, -3.5, -9, 14, 3.5, 18, 'plastic', TEAL),
  box(-37, 0, -8, 12, 0.3, 16, 'sand', SAND),
  // tray rims (gaps: east = moon bridge, north-east = asteroid belt, south-east = rainbow bridge)
  box(-25, 0, -9, 1, 1.8, 7, 'plastic', PINK, { noNav: true }),
  box(-25, 0, 2, 1, 1.8, 7, 'plastic', PINK, { noNav: true }),
  box(-33, 0, -9, 4, 1.2, 1, 'plastic', PINK),
  box(-33, 0, 8, 4, 1.2, 1, 'plastic', PINK),
  // the hood: tall walls on the west third + roof + two posts
  box(-38, 0, -9, 5, 3.3, 1, 'plastic', TEAL_DARK),
  box(-38, 0, 8, 5, 3.3, 1, 'plastic', TEAL_DARK),
  box(-38, 0, -8, 1, 3.3, 16, 'plastic', TEAL_DARK),
  box(-38, 3.3, -9, 6, 0.3, 18, 'plastic', PINK),
  cyl(-32.5, 0.3, -4.5, 0.4, 3, 'plastic', YELLOW),
  cyl(-32.5, 0.3, 4.8, 0.4, 3, 'plastic', YELLOW),
  rim(-38, 3.6, -9, 0.4, 18, 'plastic', TEAL),
  // the giant scoop: ramp from the sand to the hood roof, straight ahead of the moon bridge
  ramp(-32, 0.3, -1.5, 6, 3.3, 3, 'x-', 'plastic', YELLOW),
  // bags of litter: steps up to the hood roof
  box(-30, 0.3, 2, 2, 1.2, 2, 'cardboard', SAND_DARK, { label: 'ŻWIREK 67 KG' }),
  box(-32, 0.3, 2, 2, 2.3, 2, 'cardboard', TEAL_DARK, { label: 'ŻWIREK' }),
  // sand mound + buried surprises
  cyl(-30.5, 0.3, -5, 2, 0.4, 'sand', SAND_DARK),
  cyl(-29.2, 0.3, 6.6, 0.5, 0.25, 'plain', POO, { noNav: true }),
  cyl(-34.8, 0.3, 6.4, 0.45, 0.22, 'plain', POO, { noNav: true }),
];

// --- south: the rocket platform -----------------------------------------------------
const rocketPad: Solid[] = [
  box(-10, -3, 30, 20, 3, 10, 'metal', STEEL),
  // launch stand + the (invisible) body of the rocket decor
  cyl(-6, 0, 35, 2.4, 0.4, 'metal', RED),
  cyl(-6, 0.4, 35, 1.4, 8, 'plain', WHITE, { invisible: true, noNav: true }),
  // gantry tower + its ramp
  box(5, 0, 35, 5, 4, 5, 'metal', ORANGE),
  ramp(-3, 0, 37, 8, 4, 3, 'x+', 'metal', YELLOW),
  rim(5, 4, 39.6, 5, 0.4, 'metal', STEEL_DARK),
  rim(9.6, 4, 35, 0.4, 4.6, 'metal', STEEL_DARK),
  // blast shield (shelters the spawn by the gantry), fuel tank + crate
  box(3, 0, 30, 7, 2.4, 0.6, 'metal', YELLOW, { noNav: true }),
  cyl(3.5, 0, 33.2, 1.2, 1.8, 'metal', TEAL, { noNav: true }),
  box(-5.5, 0, 30.5, 2.2, 1.2, 1.6, 'metal', STEEL_DARK),
  // rims
  rim(-10, 0, 39.6, 7, 0.4, 'metal', STEEL_DARK),
  rim(-10, 0, 35, 0.4, 4.6, 'metal', STEEL_DARK),
];

// --- south-west: bridge, corner asteroid, bridge -------------------------------------
const southWest: Solid[] = [
  cyl(-27, -4, 33, 5.2, 3.95, 'moon', ASTEROID_2),
  box(-29, -0.3, 9, 4, 0.3, 20, 'rainbow', WHITE),
  box(-23, -0.3, 31, 13, 0.3, 4, 'rainbow', WHITE),
  // rock nook around the spawn (open to the west)
  box(-29.6, -0.05, 34.4, 3.2, 2.4, 0.6, 'moon', ROCK, { noNav: true }),
  box(-26.4, -0.05, 34.4, 0.6, 2.4, 3, 'moon', ROCK, { noNav: true }),
];

/** Stepping-stone asteroid: centre, top y, radius. */
const stone = (x: number, z: number, top: number, r: number, color: number): Solid => cyl(x, top - 2.2, z, r, 2.2, 'moon', color);

// --- south-east belt: cheese -> rocket platform ---------------------------------------
const beltSE: Solid[] = [
  stone(27, 11, 0.3, 3.3, ASTEROID),
  stone(23.5, 15, 0.6, 3.3, ASTEROID_2),
  stone(20, 19, 0.3, 3.3, ASTEROID),
  stone(17.5, 23.7, 0.6, 3.3, ASTEROID_2),
  stone(14.5, 28, 0.25, 3.3, ASTEROID),
  stone(11.2, 32, -0.05, 3.3, ASTEROID_2),
];

// --- north-west belt: station -> litter box --------------------------------------------
const beltNW: Solid[] = [
  stone(-19.3, -33, 0.7, 3.3, ASTEROID_2),
  stone(-24, -30.5, 0.95, 3.3, ASTEROID),
  stone(-28, -27, 0.7, 3.3, ASTEROID_2),
  stone(-30, -21.8, 0.95, 3.3, ASTEROID),
  stone(-29.5, -16.6, 0.6, 3.3, ASTEROID_2),
  stone(-27, -11.6, 0.28, 4, ASTEROID),
];

const solids: Solid[] = [...moon, ...spokes, ...station, ...northEast, ...cheese, ...litter, ...rocketPad, ...southWest, ...beltSE, ...beltNW, ...perimeter([-41, -23, -41], [41, 39, 41])];

// --- decor -------------------------------------------------------------------------
const star = (x: number, y: number, z: number, scale = 1, color = YELLOW): Decor => decor('star', x, y, z, { scale, color });

const decorList: Decor[] = [
  // meme posters
  decor('poster', -36.97, 1.9, -5, { param: 'skibidi_kuweta', yawDeg: 90 }),
  decor('poster', -36.97, 1.9, 5, { param: 'if_i_fits', yawDeg: 90 }),
  decor('poster', 30.97, 1.75, -2.75, { param: 'chonk_chart', yawDeg: -90, scale: 0.8 }),
  decor('poster', 33, 1.7, 4.53, { param: 'kotki_stonks', scale: 0.8 }),
  decor('poster', 7.5, 2, 34.97, { param: '67', yawDeg: 180 }),
  decor('poster', -11.03, 2.5, -31.7, { param: 'sigma', yawDeg: -90 }),
  decor('poster', 10.57, 2.5, -31.7, { param: 'this_is_fine', yawDeg: -90 }),
  decor('poster', -10.57, 2.5, -31.7, { param: 'no_thoughts', yawDeg: 90 }),
  decor('poster', 11.03, 2.5, -31.7, { param: 'deal_with_it', yawDeg: 90 }),
  decor('poster', -9.25, 2.5, -29.97, { param: 'wow_such_miau' }),
  decor('poster', 9.25, 2.5, -29.97, { param: 'polska_gurom' }),
  // rockets, saucers, planets
  decor('rocket', -6, 0.4, 35, { scale: 2 }),
  decor('rocket', 26, 17, 32, { scale: 0.8, yawDeg: 40 }),
  decor('ufo', -20, 13, 17, { scale: 1.4 }),
  decor('ufo', 22, 17, -21, { scale: 1.2, color: PINK }),
  decor('ufo', 2, 23, 46, { scale: 2, color: TEAL }),
  decor('planet', -62, 20, -52, { scale: 6, color: PINK }),
  decor('planet', 66, 28, 8, { scale: 8, color: TEAL }),
  decor('planet', 12, 36, 64, { scale: 5, color: YELLOW }),
  decor('planet', -60, 10, 42, { scale: 4, color: PURPLE }),
  decor('planet', 50, -6, -58, { scale: 5, color: ORANGE }),
  // stars
  star(-46, 14, -30, 1.4),
  star(-50, 30, 4, 1.8, WHITE),
  star(-44, 6, 28, 1.2, PINK),
  star(-30, 34, 48, 1.6),
  star(-8, 28, 50, 1.2, WHITE),
  star(24, 12, 48, 1.4),
  star(46, 26, 34, 1.8, WHITE),
  star(50, 8, -14, 1.2, TEAL),
  star(44, 32, -40, 1.6),
  star(18, 24, -50, 1.4, WHITE),
  star(-12, 36, -48, 1.8),
  star(-34, 22, -48, 1.2, PINK),
  star(0, 38, 0, 2.2, WHITE),
  star(-22, 30, -8, 1, YELLOW),
  star(26, 34, 6, 1, WHITE),
  star(-48, -8, -10, 1.4, WHITE),
  star(46, -10, 22, 1.4),
  star(4, -12, -46, 1.6, PINK),
  // signs
  decor('sign', 3, 0, -9.5, { param: 'TU BYŁ KOT', yawDeg: 160 }),
  decor('sign', -24.5, 1.8, -5.5, { param: 'KUWETA: 67 LAT ŚWIETLNYCH', yawDeg: -90 }),
  decor('sign', 25, 0.6, 6.8, { param: 'SER. NIE LIZAĆ', yawDeg: -70 }),
  decor('sign', 9.2, 0, 34, { param: 'ODLOT 6:07', yawDeg: 180 }),
  decor('sign', -16.4, 1, -37.6, { param: 'STACJA MIAU', yawDeg: 90 }),
  decor('litterbox', 3.5, 0, 10, { yawDeg: 20 }),
  // party in orbit
  decor('balloon', 8, 5.4, 8, { color: RED }),
  decor('balloon', -8, 5.4, -8, { color: BLUE }),
  decor('balloon', 36.5, 6.6, -7, { color: PINK }),
  decor('balloon', -37, 6.2, 8, { color: YELLOW }),
  decor('balloon', 9, 6.6, 39, { color: TEAL }),
  decor('bunting', 7.5, 4.8, 35.2, { pos2: [-6, 8.4, 35] }),
  decor('bunting', -32.5, 3.3, -4.5, { pos2: [-32.5, 3.3, 4.8] }),
  decor('bunting', 31, 2.9, -1, { pos2: [27.5, 1.9, 5] }),
  decor('bunting', -11, 4.4, -30, { pos2: [11, 4.4, -30] }),
  // lost toys
  decor('teddy', 36.8, 2.9, -2, { yawDeg: -90, scale: 1.2 }),
  decor('teddy', -10.75, 1.2, 7.5, { yawDeg: 60 }),
  decor('duck', -36.5, 3.6, 7.6, { yawDeg: 70, scale: 1.3 }),
  decor('duck', -9, 4.4, -31.5, { yawDeg: 200 }),
  decor('yarnball', -20, 9, -10, { color: PINK, scale: 2 }),
  decor('yarnball', 18, 11, 12, { color: TEAL, scale: 1.6 }),
  decor('yarnball', 0, 14, -22, { color: YELLOW, scale: 1.8 }),
  decor('mouse', -3, 1, -37.4),
  decor('mouse', 4, 0, 9),
  decor('mouse', -2, 0, 38.6),
  decor('fishbone', -15, 6, 22, { yawDeg: 30, scale: 1.5 }),
  decor('fishbone', 26, 7, -18, { yawDeg: 120, scale: 1.5 }),
  decor('fishbone', 2.4, -1.19, -3.2, { yawDeg: 70 }),
  decor('crayon', -3, -1.19, 3.6, { color: RED, yawDeg: 40 }),
  decor('crayon', 29.6, 0.6, 6.4, { color: BLUE, yawDeg: 110 }),
  decor('ball', -34, 0.3, -1, { color: RED }),
  decor('ball', 12.5, 1, -31.2, { color: YELLOW }),
  decor('lamp', -9.3, 0, 30.8),
  decor('lamp', 9.2, 4, 39),
  decor('plant', 9.6, 1, -37.8),
  decor('plant', -9.8, 1, -31.2),
  decor('cactus', -24.4, -0.05, 29.6),
  decor('pawprints', 0, 0.01, -10, { yawDeg: 0 }),
  decor('pawprints', 10, 0.01, 0, { yawDeg: -90 }),
  decor('pawprints', -10, 0.01, 1, { yawDeg: 90 }),
  decor('pawprints', 0, 0.01, 21, { yawDeg: 180 }),
  decor('pawprints', -28, 0.31, -3, { yawDeg: 60 }),
  decor('pawprints', -18, 0.01, 0, { yawDeg: 90 }),
];

export const map: MapDef = {
  id: 'kosmos',
  name: { pl: 'Kosmiczna Kuweta', en: 'The Space Litter Box' },
  bookTitle: { pl: 'Kici-Shooter leci w kosmos', en: 'Kici-Shooter Flies to Space' },
  story: {
    pl: 'To jest kosmos. W kosmosie jest cicho. Nikt nie słyszy, jak miauczysz. Księżyc jest z kamienia. Asteroida jest z sera. A tamta planeta to kuweta. Koty sprawdziły.',
    en: 'This is space. Space is quiet. Nobody can hear you meow. The moon is made of rock. The asteroid is made of cheese. And that planet over there is a litter box. The cats have checked.',
  },
  moral: {
    pl: 'Morał: nie skaczemy z tęczy w przepaść. Grawitacja jest słaba, ale pamiętliwa.',
    en: 'Moral: we do not jump off the rainbow into the void. Gravity is weak, but it holds a grudge.',
  },
  theme: defaultTheme({
    sky: 'space',
    skyTop: 0x150f3d,
    skyBottom: 0x4a2a7a,
    fogColor: 0x2a1a55,
    fogNear: 90,
    fogFar: 260,
    ambient: 0xd6d8ff,
    ambientGround: 0x7a5fb0,
    ambientIntensity: 1.25,
    sunColor: 0xfff6e0,
    sunIntensity: 1.5,
    sunDir: [0.4, 1, 0.25],
    outline: 0x1a1230,
    gravity: 0.45,
    music: 'space',
  }),
  bounds: { min: [-42, -24, -42], max: [42, 40, 42] },
  killY: -12,
  solids,
  spawns: [
    look(-8.3, 1, -32.6, 0, -34), // 0 station corridor, west
    look(8.3, 1, -36.8, 0, -34), // 1 station corridor, east
    look(-15, 1, -31.2, -19, -33), // 2 station west deck
    look(33, 1.55, -37.3, 36, -33), // 3 north-east asteroid, in the rock nook
    look(36, 0.6, 5.8, 26, 2), // 4 cheese, behind the chunk
    look(-8, 0, 38.2, 0, 31), // 5 rocket platform, behind the rocket
    look(8, 0, 32, 0, 24), // 6 rocket platform, by the gantry
    look(-28.5, -0.05, 36.2, -31, 33), // 7 south-west asteroid, in the rock nook
    look(-35, 0.3, -5.5, -27, -3), // 8 under the litter box hood
    look(-26.6, 0.3, 5.2, -18, 0), // 9 litter box sand
  ],
  pickups: [
    pickup('tecza', 0, -0.95, 0, 60, 25),
    pickup('catnip67', -28, 0.7, -27, 75, 30),
    pickup('catnip', 0, 1, -32.5, 45),
    pickup('catnip', 20, 0.3, 19, 45),
    pickup('chonk', -35, 3.6, 0, 60, 20),
    pickup('cream', 36, 2.9, -6, 60, 20),
    pickup('milk', 11.5, 0.35, -11.5, 15),
    pickup('milk', -11.5, 0.35, 11.5, 15),
    pickup('milk', -15.5, 1, -35, 15),
    pickup('milk', -27, 0.3, -6.6, 15),
    pickup('milk', 0, 0, 34, 15),
    pickup('tuna', 7.5, 4, 37.5, 25),
    pickup('tuna', 0, 4.4, -34.5, 25),
    pickup('tuna', -35.5, 0.3, 5, 25),
    pickup('kibble', -9, 0, 3, 20),
    pickup('kibble', 9.5, 0, 3, 20),
    pickup('kibble', -27, -0.05, 32.5, 20),
    pickup('kibble', 32, 1.55, -33.2, 20),
    pickup('kibble', -8.5, 0, 32.3, 20),
    pickup('armor', 29, 0.6, 2, 30),
    pickup('armor', 14, 1, -33, 30),
  ],
  jumpPads: [
    // moon -> station roof
    pad(6.5, 0, -10.5, 0, 14, -8.71),
    // moon -> top of the gantry tower
    pad(-6.5, 0, 10.5, 5.51, 13, 10.63),
    // cheese block -> moon (east of the crater)
    pad(32.5, 2.9, -2.5, -9.67, 10, 0),
    // litter box hood roof -> moon (west of the crater)
    pad(-33.5, 3.6, -6.5, 9.85, 10, 1.58),
  ],
  teleporters: [
    // the wormhole between the two corner asteroids
    tele(29.9, 1.55, -31, -24.8, -0.05, 36.2, -45),
    tele(-30.2, -0.05, 31.6, 35.3, 1.55, -33.4, 90),
  ],
  hazards: [{ min: [-42, -24, -42], max: [42, -9, 42], dps: 200, kind: 'void' }],
  decor: decorList,
  players: [2, 12],
};
