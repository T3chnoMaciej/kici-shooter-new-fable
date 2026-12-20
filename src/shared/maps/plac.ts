/**
 * Kici-Shooter 67 - map "plac": Plac Zabaw (The Playground).
 *
 * A sunny playground on grass, 60 x 56 m inside tall hedges. Landmarks:
 *   centre  - the sandbox that is obviously a giant litter box (rainbow cannon on the mound,
 *             red bucket + yellow shovel ramp as a mini tower)
 *   NW      - blue slide tower (stairs up, slide down, tunnel under it), 4.0 m
 *   NE      - wooden fort (roofed, 3.2 m) + rope bridge + second tower
 *   SW      - pink carousel island with a pad that flings cats into the sandbox
 *   S       - giant red swing set, its top beam is a sniper perch (pad access)
 *   SE      - paddling pool (water hurts: cats hate water) with the TRYB 67 catnip on the duck island
 *   W       - see-saw ramp up to the tree stump
 *
 * Decor conventions used here: standing props sit with pos on the floor under them, posters /
 * windows are centred on the wall, flying things (clouds, balloons, butterflies) are centred in the air.
 */
import type { Decor, MapDef, Solid, SpawnPoint } from '../types';
import { box, cyl, decor, defaultTheme, pad, perimeter, pickup, ramp, spawn, tele } from './kit';

// --- palette ---------------------------------------------------------------
const GRASS = 0x9bd873;
const HEDGE = 0x58b368;
const HEDGE_DARK = 0x4aa35d;
const WOOD = 0xd9a066;
const WOOD_DARK = 0xb07a4a;
const WOOD_LIGHT = 0xecc38b;
const TRUNK = 0x9a6b3f;
const SAND = 0xf5e2a8;
const SAND_DARK = 0xecd08a;
const POO = 0x8a5a35;
const RED = 0xe8413c;
const BLUE = 0x4c8fe6;
const YELLOW = 0xffd23f;
const PINK = 0xff7eb6;
const TEAL = 0x3fc1c0;
const ORANGE = 0xff8a3c;
const PURPLE = 0x8b62d9;
const STEEL = 0xd5dbe6;
const WATER = 0x8bd8f7;

/** Spawn at (x, y, z) looking at (tx, tz). */
const look = (x: number, y: number, z: number, tx: number, tz: number): SpawnPoint => spawn(x, y, z, (Math.atan2(-(tx - x), -(tz - z)) * 180) / Math.PI);

/** Giant park bench: a 1.1 m seat (jumpable cover) with a 2.6 m backrest (full cover). `back` = side the backrest is on. */
function bench(x: number, z: number, len: number, alongX: boolean, back: 1 | -1, color: number): Solid[] {
  const d = 1.8;
  const t = 0.4;
  if (alongX) {
    return [box(x, 0, z, len, 1.1, d, 'wood', color), box(x, 1.1, back > 0 ? z + d - t : z, len, 1.5, t, 'wood', WOOD_DARK)];
  }
  return [box(x, 0, z, d, 1.1, len, 'wood', color), box(back > 0 ? x + d - t : x, 1.1, z, t, 1.5, len, 'wood', WOOD_DARK)];
}

/** Stairs made of full-height blocks. Starts at the top (x0, topY) and descends along +x, `n` steps of `rise` x `run`. */
function stairsDownX(x0: number, z: number, width: number, topY: number, n: number, rise: number, run: number): Solid[] {
  const out: Solid[] = [];
  for (let i = 1; i <= n; i++) out.push(box(x0 + run * (i - 1), 0, z, run, topY - rise * i, width, 'wood', i % 2 ? WOOD_LIGHT : WOOD));
  return out;
}

/** Four round posts under / over a rectangular deck. */
function posts(x0: number, z0: number, x1: number, z1: number, y: number, h: number, r: number, color: number, style: 'wood' | 'metal' = 'wood'): Solid[] {
  return [cyl(x0, y, z0, r, h, style, color), cyl(x1, y, z0, r, h, style, color), cyl(x0, y, z1, r, h, style, color), cyl(x1, y, z1, r, h, style, color)];
}

// --- solids ------------------------------------------------------------------
/** Marks decorative tops (hedges, tree trunks) as off limits for bot navigation: nobody can get up there. */
const noNav = (list: Solid[]): Solid[] => list.map((s) => ({ ...s, noNav: true }));

const ground: Solid[] = [box(-32, -1, -30, 64, 1, 60, 'grass', GRASS)];

/** Perimeter hedges (4 m tall, the clip walls of perimeter() stand in the same place). */
const hedges: Solid[] = [
  box(-32, 0, -30, 64, 4, 2, 'grass', HEDGE),
  box(-32, 0, 28, 64, 4, 2, 'grass', HEDGE),
  box(-32, 0, -28, 2, 4, 56, 'grass', HEDGE_DARK),
  box(30, 0, -28, 2, 4, 56, 'grass', HEDGE_DARK),
];

/** Hedge stubs: they make little spawn nooks along the perimeter and break the long outer sightlines. */
const hedgeStubs: Solid[] = [
  // north
  box(-10.5, 0, -28, 1.4, 2.6, 3.6, 'grass', HEDGE_DARK),
  box(3.5, 0, -28, 1.4, 2.6, 4.6, 'grass', HEDGE_DARK),
  box(11.2, 0, -28, 1.4, 2.6, 3.6, 'grass', HEDGE_DARK),
  box(23, 0, -28, 1.4, 2.6, 3.2, 'grass', HEDGE_DARK),
  // east
  box(26.4, 0, -15, 3.6, 2.6, 1.4, 'grass', HEDGE),
  box(26.4, 0, -6.2, 3.6, 2.6, 1.4, 'grass', HEDGE),
  box(26.4, 0, 4.6, 3.6, 2.6, 1.4, 'grass', HEDGE),
  // south
  box(13.2, 0, 25.2, 1.4, 2.6, 2.8, 'grass', HEDGE_DARK),
  box(3.6, 0, 24.4, 1.4, 2.6, 3.6, 'grass', HEDGE_DARK),
  box(-13.4, 0, 24.4, 1.4, 2.6, 3.6, 'grass', HEDGE_DARK),
  // west
  box(-30, 0, 9.6, 3.6, 2.6, 1.4, 'grass', HEDGE),
  box(-30, 0, 18.2, 3.6, 2.6, 1.4, 'grass', HEDGE),
  box(-30, 0, -6.6, 3.2, 2.6, 1.4, 'grass', HEDGE),
  box(-30, 0, -21.4, 3.6, 2.6, 1.4, 'grass', HEDGE),
];

/** Centre: the sandbox. Everybody knows what it really is. */
const sandbox: Solid[] = [
  box(-9, 0, -7, 18, 0.45, 1, 'wood', WOOD),
  box(-9, 0, 6, 18, 0.45, 1, 'wood', WOOD),
  box(-9, 0, -6, 1, 0.45, 12, 'wood', WOOD_LIGHT),
  box(8, 0, -6, 1, 0.45, 12, 'wood', WOOD_LIGHT),
  box(-8, 0, -6, 16, 0.2, 12, 'sand', SAND),
  // the mound with the rainbow cannon
  cyl(0, 0, 0, 2.4, 0.6, 'sand', SAND_DARK),
  // buried surprises
  cyl(-4.6, 0.2, -3.6, 0.5, 0.25, 'plain', POO),
  cyl(-5.7, 0.2, 2.9, 0.42, 0.2, 'plain', POO),
  cyl(1.6, 0.2, 4.7, 0.45, 0.22, 'plain', POO),
  // giant bucket + shovel ramp
  cyl(5.2, 0, -3.2, 1.7, 2.4, 'plastic', RED),
  ramp(4.3, 0.2, -2.0, 1.8, 2.2, 6.4, 'z-', 'plastic', YELLOW),
  // a toy block next to the bucket: the hop-up for cats who do not trust shovels
  box(7, 0.2, -4, 1, 1.1, 1, 'toyblock', TEAL, { label: 'M' }),
  // sand castle: low cover on the west side
  box(-6.4, 0.2, -1.2, 1.6, 1.0, 1.6, 'sand', SAND_DARK),
  cyl(-5.6, 1.2, -0.4, 0.5, 0.5, 'sand', SAND_DARK, { noNav: true }),
];

/** NW: the blue slide tower. */
const slideTower: Solid[] = [
  box(-23, 3.7, -20, 6, 0.3, 6, 'plastic', BLUE),
  ...posts(-22.6, -19.6, -17.4, -14.4, 0, 3.7, 0.4, STEEL, 'metal'),
  // tunnel under the deck (runs west - east)
  box(-22.2, 0, -20, 4.4, 3.7, 0.4, 'plastic', YELLOW),
  box(-22.2, 0, -14.4, 4.4, 3.7, 0.4, 'plastic', YELLOW),
  // stairs: landing + 9 steps down towards the east
  box(-23, 0, -23, 3, 4.0, 3, 'wood', WOOD),
  ...stairsDownX(-20, -23, 3, 4.0, 9, 0.4, 0.8),
  // the slide (down towards the south)
  ramp(-21.5, 0, -14, 3, 4.0, 8, 'z-', 'plastic', YELLOW),
  // railings (the east side stays open: the spring rider lands cats there)
  box(-23, 4.0, -20, 0.3, 1.0, 6, 'plastic', RED),
  box(-20, 4.0, -20, 3, 1.0, 0.3, 'plastic', RED),
  box(-23, 4.0, -23, 0.3, 1.0, 3, 'plastic', RED),
  box(-22.7, 4.0, -23, 2.7, 1.0, 0.3, 'plastic', RED),
  box(-22.7, 4.0, -14.3, 1.2, 1.0, 0.3, 'plastic', RED),
  box(-18.5, 4.0, -14.3, 1.5, 1.0, 0.3, 'plastic', RED),
  // roof
  ...posts(-22.7, -19.7, -17.3, -14.6, 4.0, 3.4, 0.15, STEEL, 'metal'),
  box(-23.5, 7.4, -20.5, 7, 0.4, 7, 'plastic', RED, { noNav: true }),
  box(-22, 7.8, -19, 4, 0.5, 4, 'plastic', ORANGE, { noNav: true }),
];

/** NE: the wooden fort, the rope bridge and the second tower. */
const fort: Solid[] = [
  // fort A deck + legs + den walls underneath
  box(14, 2.9, -22, 8, 0.3, 8, 'wood', WOOD),
  ...posts(14.5, -21.5, 21.5, -14.5, 0, 2.9, 0.45, TRUNK),
  box(15, 0, -22, 6, 2.9, 0.4, 'wood', WOOD_DARK),
  box(14, 0, -21, 0.4, 2.9, 3.4, 'wood', WOOD_DARK),
  box(21.6, 0, -18.4, 0.4, 2.9, 3.4, 'wood', WOOD_DARK),
  // ramp up to fort A (from the south)
  ramp(15, 0, -14, 3, 3.2, 6.4, 'z-', 'wood', WOOD_LIGHT),
  // fort A railings
  box(14, 3.2, -22, 8, 1.0, 0.3, 'wood', WOOD_DARK),
  box(14, 3.2, -21.7, 0.3, 1.0, 4.5, 'wood', WOOD_DARK),
  box(21.7, 3.2, -21.7, 0.3, 1.0, 7.7, 'wood', WOOD_DARK),
  box(14, 3.2, -14.3, 1, 1.0, 0.3, 'wood', WOOD_DARK),
  box(18, 3.2, -14.3, 0.8, 1.0, 0.3, 'wood', WOOD_DARK),
  // fort A roof
  ...posts(14.3, -21.7, 21.7, -14.3, 4.2, 2.2, 0.16, TRUNK),
  box(13.5, 6.4, -22.5, 9, 0.4, 9, 'wood', RED, { noNav: true }),
  box(15.5, 6.8, -20.5, 5, 0.5, 5, 'wood', ORANGE, { noNav: true }),
  // rope bridge
  box(18.8, 2.95, -14, 3.4, 0.25, 10, 'wood', WOOD_DARK),
  cyl(19, 3.2, -11.5, 0.18, 1.0, 'wood', TRUNK),
  cyl(19, 3.2, -9, 0.18, 1.0, 'wood', TRUNK),
  cyl(19, 3.2, -6.5, 0.18, 1.0, 'wood', TRUNK),
  cyl(22, 3.2, -11.5, 0.18, 1.0, 'wood', TRUNK),
  cyl(22, 3.2, -9, 0.18, 1.0, 'wood', TRUNK),
  cyl(22, 3.2, -6.5, 0.18, 1.0, 'wood', TRUNK),
  // tower B deck + legs
  box(17.5, 2.9, -4, 6, 0.3, 6, 'wood', WOOD),
  ...posts(18, -3.5, 23, 1.5, 0, 2.9, 0.45, TRUNK),
  // ramp down from tower B (to the south)
  ramp(19, 0, 2, 3, 3.2, 6.4, 'z-', 'wood', WOOD_LIGHT),
  // tower B railings
  box(17.5, 3.2, -3.7, 0.3, 1.0, 5.7, 'wood', WOOD_DARK),
  box(23.2, 3.2, -3.7, 0.3, 1.0, 5.7, 'wood', WOOD_DARK),
  box(17.5, 3.2, -4, 1.3, 1.0, 0.3, 'wood', WOOD_DARK),
  box(22.2, 3.2, -4, 1.3, 1.0, 0.3, 'wood', WOOD_DARK),
  box(22, 3.2, 1.7, 1.2, 1.0, 0.3, 'wood', WOOD_DARK),
];

/** SE: the paddling pool. Water is lava. Ask any cat. */
const pool: Solid[] = [
  box(14, 0, 15, 12, 0.45, 0.8, 'plastic', TEAL),
  box(14, 0, 24.2, 12, 0.45, 0.8, 'plastic', TEAL),
  box(14, 0, 15.8, 0.8, 0.45, 8.4, 'plastic', BLUE),
  box(25.2, 0, 15.8, 0.8, 0.45, 8.4, 'plastic', BLUE),
  box(14.8, 0, 15.8, 10.4, 0.3, 8.4, 'water', WATER, { noCollide: true }),
  // the duck island
  cyl(20, 0, 20, 1.6, 0.45, 'plastic', YELLOW),
  // a plank from the north rim to the duck island: the only dry way in
  box(19, 0.33, 15, 2, 0.15, 4, 'wood', WOOD_LIGHT),
];

/** S: the giant swing set. The top beam is a perch. */
const swings: Solid[] = [
  box(-10.5, 4.4, 18.8, 19, 0.5, 2.4, 'metal', RED),
  cyl(-10, 0, 20, 0.45, 4.4, 'metal', RED),
  cyl(-1, 0, 20, 0.45, 4.4, 'metal', RED),
  cyl(8, 0, 20, 0.45, 4.4, 'metal', RED),
];

/** SW: the carousel island. */
const carousel: Solid[] = [
  cyl(-19, 0, 17, 5.5, 0.4, 'plastic', PINK),
  cyl(-19, 0.4, 17, 0.7, 2.8, 'metal', YELLOW),
  cyl(-19.6, 0.4, 20.45, 0.6, 1.0, 'plastic', TEAL),
  cyl(-22.45, 0.4, 16.4, 0.6, 1.0, 'plastic', YELLOW),
  cyl(-20.2, 0.4, 13.7, 0.6, 1.0, 'plastic', BLUE),
];

/** W: see-saw ramp + tree stump. */
const seesaw: Solid[] = [
  ramp(-27.5, 0, -2.4, 2, 2.4, 8, 'z+', 'wood', RED),
  cyl(-26.5, 0, 7.6, 2.2, 2.4, 'wood', TRUNK),
  // a chopping block: the step up to the stump
  box(-24, 0, 7, 1, 1.2, 1, 'wood', WOOD_DARK),
];

const benches: Solid[] = [
  ...bench(-3, -13, 6, true, -1, WOOD), // north of the sandbox, backrest to the north
  ...bench(-16, -2, 6, false, -1, WOOD_LIGHT), // west of the sandbox, backrest to the west
  ...bench(11.5, -3, 6, false, 1, WOOD), // east of the sandbox, backrest to the east
  ...bench(4.5, 11.2, 6, true, 1, WOOD_LIGHT), // south of the sandbox, backrest to the south
];

const trees: Solid[] = [cyl(8.5, 0, -17, 0.8, 5, 'wood', TRUNK), cyl(-12, 0, 9.5, 0.8, 5, 'wood', TRUNK), cyl(26, 0, 9, 0.8, 5, 'wood', TRUNK), cyl(-6, 0, -19.5, 0.8, 5, 'wood', TRUNK)];

/** Giant forgotten toys: cover out in the open. */
const toys: Solid[] = [
  // toy blocks north-east of the sandbox
  box(9.5, 0, -11.5, 1.6, 1.6, 1.6, 'toyblock', RED, { label: '6', noNav: true }),
  box(11.1, 0, -11.5, 1.6, 1.6, 1.6, 'toyblock', BLUE, { label: '7', noNav: true }),
  // ball-pit crate south-west of the sandbox
  box(-13.5, 0, 3.5, 2.2, 1.1, 2.2, 'plastic', PURPLE),
  // toy blocks in the south lane
  box(-4.2, 0, 14, 1.5, 1.5, 1.5, 'toyblock', YELLOW, { label: 'K', noNav: true }),
  box(-2.7, 0, 14, 1.5, 1.5, 1.5, 'toyblock', TEAL, { label: 'I', noNav: true }),
  box(-4.2, 1.5, 14, 1.5, 1.5, 1.5, 'toyblock', PINK, { label: 'C', noNav: true }),
  // watering can (a fat tin) by the pool
  cyl(11, 0, 19.5, 1.2, 2.0, 'metal', TEAL, { noNav: true }),
  // M-I-A-U blocks between the fort ramp and the pool
  box(14.2, 0, 11.6, 1.5, 1.5, 1.5, 'toyblock', PINK, { label: 'M', noNav: true }),
  box(15.7, 0, 11.6, 1.5, 1.5, 1.5, 'toyblock', YELLOW, { label: 'I', noNav: true }),
  box(17.2, 0, 11.6, 1.5, 1.5, 1.5, 'toyblock', TEAL, { label: 'A', noNav: true }),
  box(18.7, 0, 11.6, 1.5, 1.5, 1.5, 'toyblock', RED, { label: 'U', noNav: true }),
  // toy dump truck parked in the west field (bed is jumpable cover, cab is full cover)
  box(-22.5, 0, 4.6, 3.4, 1.2, 2.2, 'plastic', YELLOW),
  box(-19.1, 0, 4.6, 1.6, 2.2, 2.2, 'plastic', ORANGE),
  // spring rider bases (low discs under the jump pads)
  cyl(0, 0, 10.6, 1.1, 0.12, 'plastic', ORANGE),
  cyl(-8, 0, -12, 1.1, 0.12, 'plastic', PURPLE),
  cyl(12.6, 0, 9.4, 1.1, 0.12, 'plastic', TEAL),
];

const solids: Solid[] = [...ground, ...noNav(hedges), ...noNav(hedgeStubs), ...sandbox, ...slideTower, ...fort, ...pool, ...swings, ...carousel, ...seesaw, ...benches, ...noNav(trees), ...toys, ...perimeter([-30, 0, -28], [30, 24, 28])];

// --- decor ---------------------------------------------------------------------
const posterN = (id: string, x: number): Decor => decor('poster', x, 2.1, -27.97, { param: id });
const posterS = (id: string, x: number): Decor => decor('poster', x, 2.1, 27.97, { param: id, yawDeg: 180 });
const posterW = (id: string, z: number): Decor => decor('poster', -29.97, 2.1, z, { param: id, yawDeg: 90 });
const posterE = (id: string, z: number): Decor => decor('poster', 29.97, 2.1, z, { param: id, yawDeg: -90 });

const decorList: Decor[] = [
  // meme posters pinned to the hedges
  posterN('touch_grass', -15),
  posterN('67', 0),
  posterN('rodzic_1000', 18),
  posterS('skibidi_kuweta', -20),
  posterS('wow_such_miau', -4),
  posterS('this_is_fine', 20),
  posterW('sigma', -14),
  posterW('if_i_fits', 2),
  posterW('polska_gurom', 14),
  posterE('chonk_chart', -10.5),
  posterE('side_eye', -1),
  posterE('gg_ez', 19),
  // trees (crowns over the trunk cylinders)
  decor('tree', 8.5, 0, -17, { scale: 1.3 }),
  decor('tree', -12, 0, 9.5, { scale: 1.2 }),
  decor('tree', 26, 0, 9, { scale: 1.25 }),
  decor('tree', -6, 0, -19.5, { scale: 1.1 }),
  // playground machinery
  decor('swing', -5.5, 0, 20, { color: BLUE }),
  decor('swing', 3.5, 0, 20, { color: YELLOW }),
  decor('carousel', -19, 0.4, 17, { scale: 1.2 }),
  decor('litterbox', -10.6, 0, 8.6, { yawDeg: 35 }),
  decor('sign', 10, 0, 8, { param: 'TO NIE JEST KUWETA', yawDeg: 200 }),
  decor('sign', -11.2, 0, -8.6, { param: 'PIASKOWNICA (KUWETA)', yawDeg: 45 }),
  decor('sign', 12.8, 0, 14, { param: 'KOTOM WSTĘP WZBRONIONY', yawDeg: 160 }),
  decor('sign', -24.5, 0, -4.5, { param: 'HUŚTAWKA 6-7 LAT', yawDeg: -90 }),
  // sky
  decor('cloud', -22, 21, -34, { scale: 2.2 }),
  decor('cloud', 6, 24, -40, { scale: 3 }),
  decor('cloud', 34, 20, -22, { scale: 2 }),
  decor('cloud', 40, 23, 12, { scale: 2.6 }),
  decor('cloud', -40, 22, 6, { scale: 2.4 }),
  decor('cloud', -14, 25, 40, { scale: 3 }),
  decor('cloud', 20, 21, 38, { scale: 2 }),
  decor('balloon', -17.3, 9, -14.6, { color: RED }),
  decor('balloon', 21.7, 8.4, -14.3, { color: YELLOW }),
  decor('balloon', 23, 5.4, 1.5, { color: PINK }),
  decor('balloon', 8, 6.6, 20, { color: BLUE }),
  decor('balloon', -26.5, 4.6, 7.6, { color: PURPLE }),
  decor('balloon', -19, 5, 17, { color: TEAL }),
  decor('bunting', -17.3, 7.4, -14.6, { pos2: [-6, 5.2, -19.5] }),
  decor('bunting', -6, 5.2, -19.5, { pos2: [8.5, 5.4, -17] }),
  decor('bunting', 8.5, 5.4, -17, { pos2: [13.6, 6.5, -18] }),
  decor('bunting', 19, 4.2, -14, { pos2: [19, 4.2, -4] }),
  decor('bunting', 22, 4.2, -14, { pos2: [22, 4.2, -4] }),
  decor('bunting', 8.4, 4.9, 20, { pos2: [26, 5.2, 9] }),
  decor('bunting', -10.4, 4.9, 20, { pos2: [-12, 5.2, 9.5] }),
  decor('butterfly', -4, 2.2, -9, { color: PINK }),
  decor('butterfly', 9, 1.8, 6.5, { color: YELLOW }),
  decor('butterfly', -22, 2.6, 6, { color: BLUE }),
  decor('butterfly', 22, 2.4, 12, { color: ORANGE }),
  decor('butterfly', 0, 3.2, 24, { color: PURPLE }),
  decor('butterfly', 24, 2, -25, { color: PINK }),
  // flower beds along the hedges
  decor('flower', -24, 0, -27.2, { color: RED }),
  decor('flower', -2, 0, -27.3, { color: YELLOW }),
  decor('flower', 7.5, 0, -27.2, { color: PINK }),
  decor('flower', 27.5, 0, -27, { color: PURPLE }),
  decor('flower', 29.2, 0, -18, { color: YELLOW }),
  decor('flower', 29.2, 0, 14.5, { color: RED }),
  decor('flower', 22, 0, 27.3, { color: PINK }),
  decor('flower', -1, 0, 27.3, { color: YELLOW }),
  decor('flower', -24, 0, 27.2, { color: PURPLE }),
  decor('flower', -29.2, 0, 22, { color: RED }),
  decor('flower', -29.2, 0, 1.5, { color: PINK }),
  decor('flower', -29.2, 0, -17, { color: YELLOW }),
  decor('bush', -29, 0, -27, { scale: 1.3 }),
  decor('bush', 29, 0, 27, { scale: 1.3 }),
  decor('bush', 29, 0, -27, { scale: 1.2 }),
  decor('bush', -29, 0, 27, { scale: 1.2 }),
  decor('bush', 22.4, 0, 12.4, { scale: 0.9 }),
  decor('bush', -14.5, 0, -8, { scale: 0.9 }),
  // forgotten toys
  decor('duck', 17.5, 0.3, 18, { scale: 1.6, yawDeg: 40 }),
  decor('duck', 23, 0.3, 22, { scale: 1.2, yawDeg: 200 }),
  decor('duck', 20, 0.45, 20.9, { scale: 0.8, yawDeg: 180 }),
  decor('ball', -3.5, 0.2, 3.4, { color: RED, scale: 1.2 }),
  decor('ball', 13.4, 0, 6, { color: BLUE, scale: 1.6 }),
  decor('ball', -24, 0, 22.5, { color: YELLOW }),
  decor('teddy', 0.8, 1.1, -12, { yawDeg: 180, scale: 1.2 }),
  decor('teddy', 12.2, 1.1, 1.6, { yawDeg: 90 }),
  decor('crayon', 3.2, 0.2, -4.6, { color: BLUE, yawDeg: 30 }),
  decor('crayon', -2.4, 0.2, 4.4, { color: RED, yawDeg: 110 }),
  decor('yarnball', -15, 1.1, 2.4, { color: PINK }),
  decor('fishbone', 6.8, 0.2, 3.4, { yawDeg: 70 }),
  decor('mouse', -9, 0, 14.5),
  decor('mouse', 9, 0, -21),
  decor('lamp', -11.5, 0, -24.5),
  decor('lamp', 12.6, 0, 26.6),
  decor('pawprints', -11.5, 0.01, 0, { yawDeg: 90 }),
  decor('pawprints', 0, 0.01, -9.5, { yawDeg: 0 }),
  decor('pawprints', 10.2, 0.01, 4.4, { yawDeg: -60 }),
  decor('pawprints', -6, 0.01, 23, { yawDeg: 80 }),
  decor('pawprints', 24.6, 0.01, -9, { yawDeg: 10 }),
  decor('pawprints', -25.6, 0.01, -12, { yawDeg: 170 }),
];

export const map: MapDef = {
  id: 'plac',
  name: { pl: 'Plac Zabaw', en: 'The Playground' },
  bookTitle: { pl: 'Kici-Shooter na placu zabaw', en: 'Kici-Shooter at the Playground' },
  story: {
    pl: 'To jest plac zabaw. Na placu jest piaskownica. Koty myślą, że to kuweta. Koty mają rację. Mama mówi: nie sypiemy piaskiem. O wybuchowych śledziach mama nic nie mówiła.',
    en: 'This is the playground. The playground has a sandbox. The cats think it is a litter box. The cats are right. Mummy says: we do not throw sand. Mummy never said anything about explosive herrings.',
  },
  moral: {
    pl: 'Morał: na zjeżdżalnię czekamy w kolejce. Chyba że mamy Tęczowe Działo.',
    en: 'Moral: we wait for our turn on the slide. Unless we have the Rainbow Cannon.',
  },
  theme: defaultTheme({
    sky: 'sunny',
    skyTop: 0x6ec1ff,
    skyBottom: 0xdff4ff,
    fogColor: 0xdff4ff,
    fogNear: 70,
    fogFar: 190,
    ambient: 0xffffff,
    ambientGround: 0xbfe59a,
    ambientIntensity: 1.2,
    sunColor: 0xfff2c4,
    sunIntensity: 1.8,
    sunDir: [0.45, 1, 0.3],
    outline: 0x2b2a3a,
    gravity: 1,
    music: 'playground',
  }),
  bounds: { min: [-33, -4, -31], max: [33, 26, 31] },
  killY: -5,
  solids,
  spawns: [
    look(-26.5, 0, -25.4, -14, -10), // 0 NW corner
    look(-0.5, 0, -26.2, -4, -10), // 1 north nook
    look(8, 0, -26.2, 6, -10), // 2 north nook
    look(27.6, 0, -25.6, 12, -12), // 3 NE corner
    look(28, 0, -10.6, 12, -6), // 4 east nook
    look(28, 0, 0.4, 10, 2), // 5 east nook
    look(28, 0, 26.2, 12, 12), // 6 SE corner behind the pool
    look(8.5, 0, 26.2, 2, 8), // 7 south nook
    look(-5, 0, 26.2, -2, 8), // 8 south nook
    look(-27.4, 0, 25.6, -12, 10), // 9 SW corner
    look(-28, 0, 14, -10, 6), // 10 west nook
    look(16.2, 0, -19.4, 19, -10), // 11 the den under the fort
    look(-20, 0, -17, -6, -12), // 12 the tunnel under the slide
  ],
  pickups: [
    pickup('tecza', 0, 0.6, 0, 60, 25),
    pickup('catnip67', 20, 0.45, 20, 75, 30),
    pickup('catnip', -17.4, 0.4, 19.4, 45),
    pickup('catnip', 17.5, 0, -25.5, 45),
    pickup('chonk', 16.5, 3.2, -19.5, 60, 20),
    pickup('cream', -21.5, 4.0, -18.5, 60, 20),
    pickup('milk', -26, 0, -17, 15),
    pickup('milk', -23.6, 0, 1, 15),
    pickup('milk', -1, 0, 24.5, 15),
    pickup('milk', 27, 0, -18.5, 15),
    pickup('milk', 4.5, 0, -17, 15),
    pickup('milk', 15.4, 0, 0, 15),
    pickup('tuna', 3.5, 4.9, 20, 25),
    pickup('tuna', 20.5, 3.2, -2.4, 25),
    pickup('tuna', -12, 0, -3, 25),
    pickup('kibble', -12.5, 0, -15, 20),
    pickup('kibble', 24.5, 0, -1, 20),
    pickup('kibble', -19, 0, 26, 20),
    pickup('kibble', 9.5, 0, 14.5, 20),
    pickup('kibble', -3, 0.2, 3.5, 20),
    pickup('armor', 5.2, 2.4, -3.2, 30),
    pickup('armor', -26.5, 2.4, 7.6, 30),
    pickup('armor', 27.5, 0, 20, 30),
  ],
  jumpPads: [
    // spring rider south of the sandbox -> the swing beam
    pad(0, 0.12, 10.6, 0.3, 15.5, 8.45),
    // spring rider north-west of the sandbox -> the slide tower deck
    pad(-8, 0.12, -12, -11.3, 14.4, -4.7),
    // spring rider south-east of the sandbox -> fort tower B
    pad(12.6, 0.12, 9.4, 6.5, 14.7, -8.6),
    // the carousel flings you into the litter box
    pad(-15.7, 0.4, 14.1, 14.5, 11, -13.0),
  ],
  teleporters: [
    // cat flaps in the hedges: west <-> east
    tele(-28.6, 0, -9.4, 25.2, 0, 12.6, 90),
    tele(28.6, 0, 12.6, -25.2, 0, -9.4, -90),
  ],
  hazards: [{ min: [14.8, -0.5, 15.8], max: [25.2, 0.38, 24.2], dps: 12, kind: 'water' }],
  decor: decorList,
  players: [2, 12],
};
