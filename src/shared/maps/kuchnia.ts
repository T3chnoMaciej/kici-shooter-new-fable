/**
 * Kici-Shooter 67 - map "kuchnia": Kuchnia Babci (Grandma's Kitchen).
 *
 * Tiny cats in a giant kitchen. 60 x 60 m. North = -z, east = +x.
 * Height levels: floor 0 / stools + pantry base 1.0 / chair seats 2.0 / the "3.0 ring" (table - rolling pin -
 * pantry shelf, worktop - fridge shelf) / dish rack 4.1 / top of the fridge 7.0.
 *
 * Landmarks:
 *   C   the kitchen table with the red tablecloth (Rainbow Cannon), three chairs, sponge trampoline
 *   N   the worktop with the sink (pit arena, water puddle) and the dish rack catwalk; cutting board ramp
 *   E   the worktop with the stove (two hot burners), cookbook stairs at its south end
 *   NW  the open fridge: cheese wedge up to the glass shelf, door onto the worktop, sniper roof
 *   W   the pantry shelves, joined to the table by the rolling pin bridge
 *   S   potato crate, cat bowls, the bin and the mouse hole (teleporter to the top of the fridge)
 */
import type { Decor, MapDef, PickupSpawn, Solid, SpawnPoint } from '../types';
import { box, cbox, clip, cyl, decor, defaultTheme, pad, pickup, ramp, spawn, tele } from './kit';

const C = {
  tile: 0xf6ecd6,
  wall: 0xffe7b0,
  skirting: 0xfffaf0,
  backsplash: 0xfdfdf5,
  cabinet: 0x9fd8c4,
  worktop: 0xd9a066,
  wood: 0xb07a4a,
  woodPale: 0xe8c08a,
  steel: 0xc9d3dc,
  steelDark: 0x8e9aa6,
  stove: 0xf4f1ea,
  fridge: 0xeef5f8,
  cool: 0xbfe6f5,
  glass: 0xcdeffa,
  cheese: 0xffd23f,
  red: 0xe8413c,
  hot: 0xff6a3c,
  orange: 0xff8a3c,
  yellow: 0xffe066,
  cream: 0xffefb8,
  dough: 0xf7e3b5,
  green: 0x59c46b,
  teal: 0x3fc1c0,
  blue: 0x4c8fe6,
  purple: 0x8b62d9,
  pink: 0xff7eb6,
  white: 0xfff6e6,
  cardboard: 0xc9a26b,
  water: 0x7cc8f0,
  dark: 0x2a2233,
} as const;

/** Half size of the room interior. */
const R = 30;
const WALL_H = 14;
const NC = { noCollide: true } as const;
const NN = { noNav: true } as const;

/** Spawn at (x, y, z) looking towards (tx, tz). */
const face = (x: number, y: number, z: number, tx: number, tz: number): SpawnPoint => spawn(x, y, z, (Math.atan2(x - tx, z - tz) * 180) / Math.PI);
/** Poster on a wall: yawDeg 0 faces +z (north wall), 180 faces -z (south wall), 90 faces +x (west wall), -90 faces -x (east wall). */
const poster = (id: string, x: number, y: number, z: number, yawDeg: number): Decor => decor('poster', x, y, z, { param: id, yawDeg });

/** Kitchen cabinet with a wooden worktop: top surface at 3.0. */
const counter = (x: number, z: number, sx: number, sz: number): Solid[] => [box(x, 0, z, sx, 2.8, sz, 'plain', C.cabinet), box(x, 2.8, z, sx, 0.2, sz, 'wood', C.worktop)];

/** Chair: 4 x 4 m seat at 2.0 on four legs, backrest on the given side. */
function chair(x: number, z: number, back: 'n' | 's' | 'w', color: number): Solid[] {
  const out: Solid[] = [box(x, 1.7, z, 4, 0.3, 4, 'wood', color)];
  for (const [lx, lz] of [[0.5, 0.5], [3.5, 0.5], [0.5, 3.5], [3.5, 3.5]]) out.push(cyl(x + lx, 0, z + lz, 0.3, 1.7, 'wood', color, NN));
  if (back === 'n') out.push(box(x, 2.0, z, 4, 4.4, 0.4, 'wood', color, NN));
  else if (back === 's') out.push(box(x, 2.0, z + 3.6, 4, 4.4, 0.4, 'wood', color, NN));
  else out.push(box(x, 2.0, z, 0.4, 4.4, 4, 'wood', color, NN));
  return out;
}

// ---------------------------------------------------------------------------
// Shell: tile floor, walls, skirting, backsplash, wall cabinets
// ---------------------------------------------------------------------------
const shell: Solid[] = [
  box(-R - 1, -1, -R - 1, 2 * R + 2, 1, 2 * R + 2, 'tile', C.tile),
  box(-R - 1, 0, -R - 1, 2 * R + 2, WALL_H, 1, 'plain', C.wall, NN), // north
  box(-R - 1, 0, R, 2 * R + 2, WALL_H, 1, 'plain', C.wall, NN), // south
  box(-R - 1, 0, -R, 1, WALL_H, 2 * R, 'plain', C.wall, NN), // west
  box(R, 0, -R, 1, WALL_H, 2 * R, 'plain', C.wall, NN), // east
  clip(-R - 1, WALL_H, -R - 1, 2 * R + 2, 1, 2 * R + 2),
  box(-R, 0, 29.9, 9, 0.7, 0.1, 'plain', C.skirting, NC), // south skirting, left of the mouse hole
  box(-19, 0, 29.9, 49, 0.7, 0.1, 'plain', C.skirting, NC),
  box(-21, 0, 29.88, 2, 1.4, 0.12, 'plain', C.dark, NC), // the mouse hole
  box(-R, 0, 18, 0.1, 0.7, 11.9, 'plain', C.skirting, NC),
  box(29.9, 0, 16, 0.1, 0.7, 13.9, 'plain', C.skirting, NC),
  box(-18, 3.0, -R, 48, 2.6, 0.06, 'tile', C.backsplash, NC), // tiles above the worktops
  box(29.94, 3.0, -24, 0.06, 2.6, 32, 'tile', C.backsplash, NC),
  box(-17, 7.5, -R, 17, 4, 2, 'plain', C.cabinet, NN), // wall cabinets
  box(14, 7.5, -R, 16, 4, 2, 'plain', C.cabinet, NN),
  box(26.5, 7.5, -13, 3.5, 1.6, 8, 'metal', C.steel, NN), // cooker hood
];

// ---------------------------------------------------------------------------
// NW: the open fridge (floor 0.4, glass shelf 3.0 with a door onto the worktop, roof 7.0)
// ---------------------------------------------------------------------------
const fridge: Solid[] = [
  box(-R, 0, -R, 11.5, 0.4, 8, 'plain', C.cool), // inner floor
  box(-R, 6.6, -R, 12, 0.4, 8, 'metal', C.fridge), // roof, top 7.0
  box(-18.5, 0, -R, 0.5, 3.0, 8, 'metal', C.fridge), // east wall, lower part
  box(-18.5, 3.0, -26.5, 0.5, 3.6, 4.5, 'metal', C.fridge), // east wall, south of the shelf door
  box(-18.5, 5.4, -R, 0.5, 1.2, 3.5, 'metal', C.fridge), // lintel above the shelf door
  box(-18.5, 0.3, -22, 0.5, 6.7, 7.5, 'metal', C.fridge, NN), // the open door
  box(-R, 0.4, -R, 0.06, 6.2, 8, 'plain', C.cool, NC), // inner lining
  box(-29.94, 0.4, -R, 11.44, 6.2, 0.06, 'plain', C.cool, NC),
  box(-R, 2.75, -R, 11.5, 0.25, 3.5, 'glass', C.glass), // glass shelf, top 3.0
  ramp(-R, 0.4, -26.5, 3, 2.6, 4.5, 'z-', 'cheese', C.cheese), // cheese wedge: floor -> shelf
  cbox(-25, 0.4, -24, 1.4, 1.4, 1.4, 'cheese', C.cheese, NN),
  cyl(-25, 0.4, -28, 1.2, 1.0, 'cheese', C.orange, NN), // cheese wheel under the shelf
  cyl(-27, 3.0, -28.6, 0.8, 1.6, 'glass', C.green, NN), // pickle jar on the shelf
  cyl(-24, 0, -16, 1.2, 0.3, 'metal', C.steelDark), // pot lid trampoline -> roof
];

// ---------------------------------------------------------------------------
// N + E: the L-shaped worktop (3.0): sink, dish rack, cutting board, stove, cookbook stairs
// ---------------------------------------------------------------------------
const COOKBOOKS: ReadonlyArray<readonly [string, number]> = [
  ['ROSÓŁ W 67 KROKACH', C.red],
  ['PIEROGI DLA OPORNYCH', C.teal],
  ['KOTLET I KARABIN', C.yellow],
  ['SZARLOTKA TAKTYCZNA', C.purple],
  ['KOMPOT: PORADNIK', C.pink],
  ['ŚLEDŹ NA WYBUCHOWO', C.blue],
  ['BABCIA WIE LEPIEJ', C.green],
  ['JEDZ, BO WYSTYGNIE', C.orange],
];
const worktop: Solid[] = [
  ...counter(-18, -R, 20, 6), // fridge .. sink
  // sink x 2..12: basin floor 2.0 (interior z -29..-25), rims 3.0
  box(2, 0, -R, 10, 2.0, 6, 'metal', C.steel),
  box(2, 2.0, -R, 10, 1.0, 1, 'metal', C.steel),
  box(2, 2.0, -25, 10, 1.0, 1, 'metal', C.steel),
  ramp(2, 2.0, -29, 2.5, 1.0, 1.8, 'x-', 'fabric', C.yellow), // sponge wedge: basin -> worktop
  ramp(9.5, 2.0, -26.8, 2.5, 1.0, 1.8, 'x+', 'plain', C.white), // leaning plate: basin -> worktop
  box(4.6, 2.0, -28.6, 4.8, 0.06, 2.4, 'water', C.water, NC), // puddle
  cyl(7, 3.0, -29.5, 0.45, 2.6, 'metal', C.steelDark, NN), // tap
  box(6.7, 5.1, -29.3, 0.6, 0.4, 2.4, 'metal', C.steelDark, NC),
  ...counter(12, -R, 18, 6), // sink .. north-east corner
  box(19, 3.0, -R, 10, 1.1, 3, 'metal', C.steelDark), // dish rack catwalk, top 4.1
  box(22, 4.1, -R, 0.3, 1.8, 1.4, 'plain', C.white, NN), // plates drying on the rack
  box(26, 4.1, -28.4, 0.3, 1.8, 1.4, 'plain', C.cream, NN),
  ramp(14, 0, -24, 4, 3.0, 6, 'z-', 'wood', C.woodPale), // cutting board: floor -> worktop
  ...counter(24, -24, 6, 10), // east run, north of the stove
  box(24, 0, -14, 6, 3.0, 10, 'metal', C.stove), // stove
  box(23.94, 0.5, -12.5, 0.06, 1.8, 7, 'glass', C.dark, NC), // oven door
  cyl(26, 3.0, -12, 0.9, 0.03, 'plain', C.hot, NC), // hot burners
  cyl(26, 3.0, -9, 0.9, 0.03, 'plain', C.hot, NC),
  cyl(28.5, 3.0, -12, 0.9, 0.03, 'plain', C.dark, NC),
  cyl(28, 3.0, -6, 1.2, 1.8, 'metal', C.red, NN), // the pot of rosol
  ...counter(24, -4, 6, 12), // east run, south of the stove
  // eight flat cookbooks: stairs climb north from z = 16 to the worktop end at z = 8
  ...COOKBOOKS.map(([label, color], i) => box(26, i * 0.375, 8, 4, 0.375, 8 - i, 'book', color, { label })),
];

// ---------------------------------------------------------------------------
// Centre: the table (3.0), chairs (2.0), stools (1.0), sponge trampolines
// ---------------------------------------------------------------------------
const table: Solid[] = [
  box(-9, 2.7, -6, 18, 0.3, 12, 'wood', C.wood),
  box(-7.5, 3.0, -4.5, 15, 0.03, 9, 'fabric', C.red, NC), // tablecloth
  cyl(-8, 0, -5, 0.6, 2.7, 'wood', C.wood, NN),
  cyl(8, 0, -5, 0.6, 2.7, 'wood', C.wood, NN),
  cyl(-8, 0, 5, 0.6, 2.7, 'wood', C.wood, NN),
  cyl(8, 0, 5, 0.6, 2.7, 'wood', C.wood, NN),
  cyl(-5, 3.0, 2.5, 1.2, 1.6, 'plastic', C.blue, NN), // teapot
  cyl(-4, 3.0, -3.2, 0.8, 1.3, 'plastic', C.pink, NN), // mug
  cyl(4.5, 3.0, -3, 0.9, 1.1, 'plastic', C.white, NN), // sugar bowl
  cyl(5.5, 3.0, 3.2, 1.6, 0.9, 'plain', C.woodPale, NN), // the apple pie
  ...chair(-6, 6, 's', C.blue),
  ...chair(2, -10, 'n', C.green),
  ...chair(-13, -2, 'w', C.orange),
  cyl(-1, 0, 8, 1.1, 1.0, 'fabric', C.dough), // giant pierogi used as footstools
  cyl(1, 0, -8, 1.1, 1.0, 'fabric', C.dough),
  cyl(-11, 0, -3, 1.1, 1.0, 'metal', C.teal), // tuna tin
  box(12, 0, -1, 2, 0.4, 2, 'fabric', C.yellow), // sponge -> table
  box(18, 0, 0, 2, 0.4, 2, 'fabric', C.green), // sponge -> east worktop
];

// ---------------------------------------------------------------------------
// W: pantry (base 1.0, shelf 3.0) and the rolling pin bridge to the table
// ---------------------------------------------------------------------------
const pantry: Solid[] = [
  box(-R, 0, -16, 4, 1.0, 34, 'wood', C.wood), // base, z -16..18
  box(-R, 2.75, -10, 4, 0.25, 22, 'wood', C.woodPale), // shelf, z -10..12
  box(-R, 1.0, -13, 4, 1.0, 3, 'cardboard', C.cardboard, { label: 'MĄKA' }), // steps up to the shelf (top 2.0)
  box(-R, 1.0, 12, 4, 1.0, 3, 'cardboard', C.cardboard, { label: 'CUKIER' }),
  cyl(-29, 1.0, -5, 0.8, 1.75, 'glass', C.green, NN), // jars holding the shelf
  cyl(-29, 1.0, 7, 0.8, 1.75, 'glass', C.red, NN),
  box(-29.8, 3.0, -6.5, 1.2, 2.2, 2.5, 'cardboard', C.orange, { label: 'CHRUPKI SIGMA', noNav: true }),
  cyl(-29, 3.0, 10.5, 0.7, 1.5, 'glass', C.purple, NN),
  box(-26, 2.6, 3, 17, 0.4, 2, 'wood', C.woodPale), // rolling pin: shelf -> table
  cyl(-18, 0, 4, 1.0, 2.6, 'glass', C.green, NN), // big pickle jar under the rolling pin
];

// ---------------------------------------------------------------------------
// Floor cover and the south side
// ---------------------------------------------------------------------------
const floor: Solid[] = [
  box(-16, 0, 19, 6, 2.0, 6, 'cardboard', C.cardboard, { label: 'ZIEMNIAKI 67 KG' }), // potato crate
  box(-10, 0, 20, 3, 1.0, 3, 'cardboard', C.cardboard, { label: 'KRUCHE' }),
  cyl(17, 0, 22, 2.3, 4.6, 'metal', C.steel, NN), // the bin
  cyl(17, 4.6, 22, 2.45, 0.2, 'metal', C.steelDark, NN),
  cyl(1, 0, 23, 1.6, 0.45, 'plastic', C.red), // cat bowls
  cyl(5, 0, 23, 1.6, 0.45, 'plastic', C.blue),
  cyl(5, 0.45, 23, 1.3, 0.03, 'water', C.water, NC),
  box(-10, 0, -17, 1.8, 3.2, 1.8, 'cardboard', C.white, { label: 'MLEKO', noNav: true }),
  box(-6, 0, -18.5, 5, 1.1, 2.2, 'cardboard', C.cardboard, { label: 'JAJA 67 SZT.', noNav: true }),
  cyl(18, 0, -12, 1.4, 2.4, 'fabric', C.white, NN), // sack of flour
  cyl(15, 0, 8, 1.0, 1.2, 'metal', C.red, NN), // tins
  cyl(20.5, 0, 9.5, 1.0, 1.9, 'metal', C.yellow, NN),
  cyl(-21, 0, -8, 1.1, 2.0, 'glass', C.purple, NN), // jam jar
  cyl(-20, 0, 11, 1.3, 1.2, 'fabric', C.cream, NN), // sack of sugar
  cbox(9, 0, 17, 1.2, 1.2, 1.2, 'plain', C.white, NN), // sugar cubes
  cbox(10.4, 0, 17.6, 1.2, 1.2, 1.2, 'plain', C.white, NN),
  cbox(2.5, 0, 13.5, 1.2, 1.2, 1.2, 'plain', C.white, NN),
  box(12, 0, 13, 5, 3.2, 2, 'cardboard', C.orange, { label: 'PŁATKI: 67% CUKRU', noNav: true }), // full cover between the stairs and the south
  box(-4, 0, 17, 2, 2.6, 3.5, 'cardboard', C.teal, { label: 'KARMA DLA SIGMY', noNav: true }), // bag of kibble
  cyl(13, 0, -8, 1.0, 3.4, 'glass', C.yellow, NN), // bottle of oil
  cyl(8, 0, -19, 1.0, 1.2, 'metal', C.green, NN), // tin of peas
];

const solids: Solid[] = [...shell, ...fridge, ...worktop, ...table, ...pantry, ...floor];

// ---------------------------------------------------------------------------
// Spawns (12)
// ---------------------------------------------------------------------------
const spawns: SpawnPoint[] = [
  face(-22, 0.4, -24.2, -10, -12), // inside the fridge
  face(-28, 0, -19, -14, -12), // between the fridge and the pantry
  face(-4, 0, -21.5, 0, -8), // under the sink cabinets
  face(20.5, 0, -21, 10, -12), // nook behind the cutting board
  face(27, 3.0, -19, 12, -12), // east worktop
  face(21, 0, 12, 10, 4), // by the cookbook stairs
  face(27, 0, 26, 14, 16), // south-east corner
  face(17, 0, 26.5, 6, 22), // behind the bin
  face(-18.5, 0, 22.5, -22, 8), // behind the potato crate
  face(-22, 0, 14, -10, 8), // west lane
  face(-28, 3.0, 0, -12, 0), // pantry shelf
  face(-13, 3.0, -27, -6, -10), // north worktop
];

// ---------------------------------------------------------------------------
// Pickups (21)
// ---------------------------------------------------------------------------
const pickups: PickupSpawn[] = [
  pickup('tecza', 0, 3.0, 0, 60, 25), // middle of the table
  pickup('catnip67', 6.5, 2.0, -26.9, 75, 30), // in the sink puddle
  pickup('catnip', -22, 3.0, -28.5, 45), // fridge shelf
  pickup('catnip', 24.5, 4.1, -28.5, 45), // dish rack
  pickup('chonk', -13, 2.0, 22, 60, 20), // potato crate
  pickup('cream', 26, 3.0, -10.5, 60, 20), // between the hot burners
  pickup('milk', 0, 0, 0, 15), // under the table
  pickup('milk', 1, 0.45, 23, 15), // in the cat bowl
  pickup('milk', -20, 0, -2, 15),
  pickup('milk', -20.5, 0.4, -27.5, 15), // in the fridge
  pickup('milk', 19, 0, -6, 15),
  pickup('tuna', 22, 0, 19, 25),
  pickup('tuna', -27.5, 1.0, 2, 25), // pantry base, under the shelf
  pickup('tuna', -4, 3.0, -27, 25), // north worktop
  pickup('kibble', 10, 0, -15, 20),
  pickup('kibble', -8, 0, 15, 20),
  pickup('kibble', 27, 3.0, 3, 20), // east worktop
  pickup('kibble', -28, 3.0, 8, 20), // pantry shelf
  pickup('armor', -21, 7.0, -25, 30), // top of the fridge
  pickup('armor', 10, 0, 27, 30),
  pickup('armor', -10.5, 2.0, 0, 30), // west chair
];

// ---------------------------------------------------------------------------
// Decor
// ---------------------------------------------------------------------------
const N_WALL = -R + 0.03;
const S_WALL = R - 0.03;
const W_WALL = -R + 0.03;
const E_WALL = R - 0.03;

const decorItems: Decor[] = [
  // posters (11)
  poster('skibidi_kuweta', -10, 3.2, S_WALL, 180),
  poster('kotki_stonks', 4, 3.2, S_WALL, 180),
  poster('67', 14, 3.2, S_WALL, 180),
  poster('wow_such_miau', 24, 3.2, S_WALL, 180),
  poster('polska_gurom', W_WALL, 7.6, -4, 90),
  poster('oiia', W_WALL, 7.6, 6, 90),
  poster('sigma', W_WALL, 3.2, 23, 90),
  poster('this_is_fine', E_WALL, 7.2, -19, -90),
  poster('teczowy_sledz', E_WALL, 7.2, 2, -90),
  poster('nie', E_WALL, 3.2, 22, -90),
  poster('chonk_chart', -17.97, 4.2, -18.2, 90), // on the fridge door
  // walls and ceiling
  decor('window', 7, 9, N_WALL, { scale: 2.2 }),
  decor('window', E_WALL, 9, 22, { yawDeg: -90, scale: 2.2 }),
  decor('clock', -4, 9, S_WALL, { yawDeg: 180, scale: 1.8 }),
  decor('lamp', 0, 12.6, 0, { scale: 2.4, color: C.yellow }),
  decor('lamp', 20, 12.6, -20, { scale: 1.6, color: C.cream }),
  decor('bunting', -R + 0.2, 11.5, R - 0.2, { pos2: [0, 12.5, 0] }),
  decor('bunting', R - 0.2, 11.5, R - 0.2, { pos2: [0, 12.5, 0] }),
  decor('bunting', -18, 11.5, -R + 2.2, { pos2: [0, 12.5, 0] }),
  decor('bunting', R - 0.2, 11.5, -R + 2.2, { pos2: [0, 12.5, 0] }),
  decor('balloon', -12.8, 8.2, -1.5, { color: C.red }),
  decor('balloon', -12.8, 7.6, 1.2, { color: C.yellow }),
  decor('balloon', 16, 7.5, 21.5, { color: C.teal }),
  decor('balloon', -28, 9.6, -28, { color: C.pink }),
  // on the furniture
  decor('flower', 0.8, 3.0, -2.4, { scale: 1.6 }),
  decor('flower', -1, 3.0, 2.6, { scale: 1.3 }),
  decor('plant', -16.5, 3.0, -28.8, { scale: 1.4 }),
  decor('plant', 28.6, 3.0, -22.6, { scale: 1.3 }),
  decor('plant', -19.6, 7.0, -29, { scale: 1.5 }),
  decor('cactus', -29, 3.0, -8.6, { scale: 1.3 }),
  decor('cactus', 28.8, 3.0, 6.6, { scale: 1.2 }),
  decor('duck', 11.2, 3.0, -29.5, { yawDeg: 200, scale: 1.2 }),
  decor('duck', 3, 3.0, -29.5, { yawDeg: 160, scale: 0.9 }),
  decor('fishbone', 27.6, 4.1, -28.6, { yawDeg: 40 }),
  decor('ball', -14.5, 2.0, 20.5, { scale: 0.9, color: C.wood }), // potatoes
  decor('ball', -11.6, 2.0, 23.4, { scale: 0.8, color: C.wood }),
  decor('ball', -12, 2.0, 20.2, { scale: 0.7, color: C.woodPale }),
  decor('ball', -27.6, 7.0, -23.5, { scale: 1.1, color: C.orange }),
  decor('teddy', -28.6, 3.0, 4.5, { yawDeg: 90, scale: 1.2 }),
  decor('rocket', -28.8, 3.0, -2.6, { scale: 1.1 }),
  // on the floor
  decor('rug', 3, 0.01, 23, { param: 'paws', scale: 2.2, color: C.teal }),
  decor('rug', 0, 0.01, 0, { param: 'check', scale: 3.2, color: C.cream }),
  decor('litterbox', 26, 0, 21, { yawDeg: -90 }),
  decor('fishbone', 20.4, 0, 24.6, { yawDeg: 70 }),
  decor('fishbone', 7.6, 0, 24.5, { yawDeg: -20 }),
  decor('mouse', -18.5, 0, 27.5, { yawDeg: 20 }),
  decor('mouse', -22.5, 0, 25.5, { yawDeg: 150 }),
  decor('mouse', 12, 0, 12, { yawDeg: -60 }),
  decor('yarnball', -4, 0, 2.5, { color: C.pink, scale: 1.1 }),
  decor('yarnball', 14.5, 0, -6, { color: C.teal, scale: 1.0 }),
  decor('yarnball', -17, 0, -12, { color: C.purple, scale: 0.9 }),
  decor('ball', 4, 0, 13, { scale: 1.0, color: C.green }), // a lost pea
  decor('ball', 5.2, 0, 13.8, { scale: 0.8, color: C.green }),
  decor('ball', 22, 0, -17, { scale: 1.1, color: C.red }), // a lost tomato
  decor('duck', -24, 0, 21, { yawDeg: 60, scale: 1.2 }),
  decor('pawprints', -6, 0.01, 11.5, { yawDeg: 20 }),
  decor('pawprints', 12, 0.01, -9, { yawDeg: 210 }),
  decor('pawprints', -15, 0.01, -8, { yawDeg: 120 }),
  decor('pawprints', 21, 0.01, 4.5, { yawDeg: -70 }),
  decor('pawprints', -22, 0.01, 18, { yawDeg: 170 }),
  decor('pawprints', -8, 3.01, -27, { yawDeg: 90 }),
  decor('pawprints', 3, 3.04, -1, { yawDeg: -40 }),
  decor('sign', -17, 0, 25.5, { yawDeg: 200, param: 'MYSZY: WSTĘP WOLNY' }),
  decor('sign', 21.5, 0, -15.5, { yawDeg: -60, param: 'UWAGA: GORĄCE' }),
  decor('sign', -14.5, 0, -19, { yawDeg: 150, param: 'LODÓWKA. NIE WCHODZIĆ (PO 22:00)' }),
];

export const map: MapDef = {
  id: 'kuchnia',
  name: { pl: 'Kuchnia Babci', en: "Grandma's Kitchen" },
  bookTitle: { pl: 'Kici-Shooter gotuje rosół', en: 'Kici-Shooter Cooks Chicken Soup' },
  story: {
    pl: 'To jest kuchnia Babci. Babcia gotuje rosół. Kotki pomagają. Kotki dodają do rosołu śledzie. Wybuchowe śledzie.',
    en: "This is Grandma's kitchen. Grandma is cooking chicken soup. The kittens are helping. The kittens add herrings to the soup. Exploding herrings.",
  },
  moral: {
    pl: 'Morał: przy stole nie strzelamy. Na stole - jak najbardziej.',
    en: 'Moral: we do not shoot at the table. On the table - absolutely.',
  },
  theme: defaultTheme({
    sky: 'kitchen',
    skyTop: 0xfff0c8,
    skyBottom: 0xfff8e6,
    fogColor: 0xfff1d6,
    fogNear: 70,
    fogFar: 190,
    ambient: 0xfff6e0,
    ambientGround: 0xe8d2a8,
    ambientIntensity: 1.15,
    sunColor: 0xffe6b0,
    sunIntensity: 1.55,
    sunDir: [0.3, 1, -0.35],
    outline: 0x3a2a2a,
    gravity: 1,
    music: 'kitchen',
  }),
  bounds: { min: [-R - 2, -3, -R - 2], max: [R + 2, WALL_H + 2, R + 2] },
  killY: -8,
  solids,
  spawns,
  pickups,
  jumpPads: [
    pad(13, 0.4, 0, -8.2, 12, 0, 0.9), // sponge -> table
    pad(-24, 0.3, -16, 0, 18, -7.1, 1.0), // pot lid -> top of the fridge
    pad(19, 0.4, 1, 8.2, 12, 0, 0.9), // sponge -> east worktop
  ],
  teleporters: [
    tele(-20, 0, 28.8, -24, 7.0, -25.5, 180), // mouse hole -> top of the fridge
    tele(-28.5, 7.0, -28.5, -15, 0, 27, 0), // top of the fridge -> by the mouse hole
  ],
  hazards: [
    { min: [4.6, 2.0, -28.6], max: [9.4, 3.0, -26.2], dps: 4, kind: 'water' }, // sink puddle: cats hate water
    { min: [25, 3.0, -13], max: [27, 4.2, -11], dps: 25, kind: 'hot' }, // stove burners
    { min: [25, 3.0, -10], max: [27, 4.2, -8], dps: 25, kind: 'hot' },
  ],
  decor: decorItems,
  players: [2, 12],
};
