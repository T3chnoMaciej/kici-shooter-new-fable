/**
 * Kici-Shooter 67 - map "pokoj": Pokój Zabaw (The Playroom).
 *
 * Tiny cats on the floor of a giant child's room at night-light time. 60 x 60 m.
 * Height levels: floor 0 / block terrace 1.5 / "level 2" ring at 3.0 (bed - ruler - book stack -
 * train bridge - letter blocks - drawbridge - castle deck, plus the MIAU blocks) / shelf perch 5.4.
 *
 * Landmarks (north = -z, east = +x):
 *   NW  the bed (blue mattress, pink blanket ramp, drum trampoline, dark space underneath)
 *   C   the rug with the wooden train bridge on the "6" and "7" blocks (Rainbow Cannon on top)
 *   W   stack of books (stairs) + yellow ruler catwalk to the bed, dresser
 *   E   big letter blocks K-I-C-I with book stairs up to the plank and the shelf
 *   NE  the bookshelf sniper perch (trampoline below, teleporter in the alcove)
 *   SE  the cardboard castle (interior room + deck with battlements)
 *   SW  the M-I-A-U block hill (teleporter on top)
 */
import type { Decor, MapDef, PickupSpawn, Solid, SpawnPoint } from '../types';
import { box, cbox, clip, cyl, decor, defaultTheme, pad, pickup, ramp, spawn, tele } from './kit';

// --- palette (storybook pastels, see PALETTE in client/render/toon.ts) -------
const C = {
  floor: 0xe9cfa3,
  wall: 0xfbe2c2,
  skirting: 0xfffaf0,
  wood: 0xb07a4a,
  woodLight: 0xd9a066,
  woodPale: 0xe8c08a,
  red: 0xe8413c,
  softRed: 0xf0736a,
  orange: 0xff8a3c,
  yellow: 0xffd23f,
  cream: 0xffefb8,
  green: 0x59c46b,
  teal: 0x3fc1c0,
  blue: 0x4c8fe6,
  sky: 0xa9d2f5,
  purple: 0x8b62d9,
  pink: 0xff7eb6,
  white: 0xfff6e6,
  sheet: 0x86b4e6,
  cardboard: 0xc9a26b,
  cardboardLight: 0xdcbb8a,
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

/**
 * A staircase made of flat books lying on top of each other, each one shorter than the one below.
 * `dir` is the direction in which the stairs CLIMB. The footprint starts at (x, z) with size (sx, sz);
 * `landing` metres at the high end stay flat at full height.
 */
function bookStairs(
  x: number,
  y: number,
  z: number,
  sx: number,
  sz: number,
  dir: 'x+' | 'x-' | 'z+' | 'z-',
  stepH: number,
  tread: number,
  books: ReadonlyArray<readonly [string, number]>,
): Solid[] {
  const out: Solid[] = [];
  books.forEach(([label, color], i) => {
    const cut = i * tread; // how much shorter than the bottom book
    const by = y + i * stepH;
    if (dir === 'z-') out.push(box(x, by, z, sx, stepH, sz - cut, 'book', color, { label }));
    else if (dir === 'z+') out.push(box(x, by, z + cut, sx, stepH, sz - cut, 'book', color, { label }));
    else if (dir === 'x-') out.push(box(x, by, z, sx - cut, stepH, sz, 'book', color, { label }));
    else out.push(box(x + cut, by, z, sx - cut, stepH, sz, 'book', color, { label }));
  });
  return out;
}

// ---------------------------------------------------------------------------
// Shell: floor, wallpaper walls, skirting boards, invisible ceiling
// ---------------------------------------------------------------------------
const shell: Solid[] = [
  box(-R - 1, -1, -R - 1, 2 * R + 2, 1, 2 * R + 2, 'wood', C.floor),
  box(-R - 1, 0, -R - 1, 2 * R + 2, WALL_H, 1, 'paper', C.wall, NN), // north
  box(-R - 1, 0, R, 2 * R + 2, WALL_H, 1, 'paper', C.wall, NN), // south
  box(-R - 1, 0, -R, 1, WALL_H, 2 * R, 'paper', C.wall, NN), // west
  box(R, 0, -R, 1, WALL_H, 2 * R, 'paper', C.wall, NN), // east
  clip(-R - 1, WALL_H, -R - 1, 2 * R + 2, 1, 2 * R + 2),
  // skirting boards (visual only)
  box(-13, 0, -R, 39, 0.7, 0.1, 'plain', C.skirting, NC),
  box(-R, 0, R - 0.1, 43, 0.7, 0.1, 'plain', C.skirting, NC),
  box(-R, 0, -16, 0.1, 0.7, 28, 'plain', C.skirting, NC),
  box(R - 0.1, 0, -5.5, 0.1, 0.7, 20.5, 'plain', C.skirting, NC),
  // the rug: two thin visual layers, no collision (no lip to trip over)
  box(-11.5, 0, -10, 23, 0.02, 20, 'fabric', C.softRed, NC),
  box(-9.9, 0, -8.4, 19.8, 0.04, 16.8, 'fabric', C.cream, NC),
];

// ---------------------------------------------------------------------------
// NW: the bed (top 3.0, crawl space 2.4 below), blanket ramp, drum trampoline
// ---------------------------------------------------------------------------
const bed: Solid[] = [
  box(-R, 2.4, -29.4, 17, 0.6, 13.4, 'fabric', C.sky), // mattress x -30..-13, z -29.4..-16
  box(-21, 3.0, -29.4, 8, 0.03, 13.4, 'fabric', C.pink, NC), // blanket lying on the bed
  box(-R, 0, -R, 17, 5.4, 0.6, 'wood', C.wood, NN), // headboard
  cyl(-28.6, 0, -28, 0.6, 2.4, 'wood', C.wood),
  cyl(-14.4, 0, -28.4, 0.6, 2.4, 'wood', C.wood),
  cyl(-28.6, 0, -17.4, 0.6, 2.4, 'wood', C.wood),
  cyl(-14.4, 0, -17.4, 0.6, 2.4, 'wood', C.wood),
  box(-29.3, 3.0, -29.2, 7.2, 0.9, 3.2, 'fabric', C.white, NN), // pillow (the teddy sits here)
  box(-21.5, 3.0, -29.1, 6.6, 0.9, 3.0, 'fabric', C.cream, NN), // second pillow
  cyl(-25.7, 3.9, -27.6, 1.2, 2.4, 'plain', C.white, { invisible: true, noNav: true }), // teddy body collider
  ramp(-13, 0, -28.5, 6, 3.0, 5, 'x-', 'fabric', C.pink), // blanket hanging down to the floor
  box(-R, 0, -16.25, 9.5, 2.4, 0.25, 'fabric', C.sheet), // bed sheet hanging down on the south side (x -30..-20.5)
  // lost things under the bed
  box(-26.5, 0, -22.5, 2.6, 1.1, 1.8, 'cardboard', C.cardboard, { label: 'ZGUBIONE SKARPETKI' }),
  box(-19.5, 0, -25.5, 1.6, 1.6, 1.6, 'toyblock', C.orange, { label: '?' }),
  // drum trampoline south of the bed
  cyl(-21, 0, -12.2, 1.5, 0.4, 'plastic', C.red),
];

// ---------------------------------------------------------------------------
// W: ruler catwalk, book stack with stairs, dresser
// ---------------------------------------------------------------------------
const west: Solid[] = [
  box(-16, 2.75, -16, 3, 0.25, 13, 'wood', C.yellow), // the ruler: bed -> book stack
  // eight flat books: landing z -3..3 at 3.0, stairs descend south to z = 10
  ...bookStairs(-16, 0, -3, 4, 13, 'z-', 0.375, 1.0, [
    ['WIELKA KSIĘGA DRZEMEK', C.purple],
    ['ABC CELOWANIA', C.red],
    ['KOTEK NIE CHCE RESPAWNU', C.teal],
    ['LAGI I JA', C.yellow],
    ['GDZIE JEST MÓJ LOOT?', C.blue],
    ['SIGMA NA NOCNIKU', C.pink],
    ['LICZYMY: 6, 7', C.green],
    ['MIAU ZNACZY GG', C.orange],
  ]),
  box(-R, 0, -9, 4, 6.5, 11, 'wood', C.woodLight, NN), // dresser x -30..-26, z -9..2
  box(-26, 0.5, -8.4, 0.12, 1.6, 9.8, 'wood', C.woodPale, NC), // drawer fronts
  box(-26, 2.5, -8.4, 0.12, 1.6, 9.8, 'wood', C.woodPale, NC),
  box(-26, 4.5, -8.4, 0.12, 1.6, 9.8, 'wood', C.woodPale, NC),
  // brick pile in the west lane
  box(-23.5, 0, -6.5, 2, 1.2, 4, 'plastic', C.red, NN),
  box(-23.5, 1.2, -6.5, 2, 1.2, 2, 'plastic', C.yellow, NN),
  // stacking rings toy
  cyl(-21.5, 0, 5.5, 1.6, 0.5, 'plastic', C.blue),
  cyl(-21.5, 0.5, 5.5, 1.2, 0.5, 'plastic', C.green),
  cyl(-21.5, 1.0, 5.5, 0.8, 0.5, 'plastic', C.yellow),
  cyl(-21.5, 1.5, 5.5, 0.25, 0.9, 'wood', C.woodLight, NN),
];

// ---------------------------------------------------------------------------
// Centre: wooden train bridge on the "6" and "7" blocks, small letter blocks on the rug
// ---------------------------------------------------------------------------
const centre: Solid[] = [
  box(-12, 2.7, -2.5, 24, 0.3, 5, 'wood', C.woodLight), // bridge deck, top 3.0
  cbox(-5, 0, 0, 2.7, 2.7, 2.7, 'toyblock', C.blue, { label: '6' }),
  cbox(5, 0, 0, 2.7, 2.7, 2.7, 'toyblock', C.yellow, { label: '7' }),
  // crayon rails (visual only)
  box(-12, 3.0, -2.5, 8, 0.22, 0.22, 'plastic', C.red, NC),
  box(-4, 3.0, -2.5, 8, 0.22, 0.22, 'plastic', C.green, NC),
  box(4, 3.0, -2.5, 8, 0.22, 0.22, 'plastic', C.purple, NC),
  box(-12, 3.0, 2.28, 8, 0.22, 0.22, 'plastic', C.teal, NC),
  box(-4, 3.0, 2.28, 8, 0.22, 0.22, 'plastic', C.orange, NC),
  box(4, 3.0, 2.28, 8, 0.22, 0.22, 'plastic', C.blue, NC),
  // the toy train (cover on the bridge)
  box(7.4, 3.0, -2.2, 2.8, 1.7, 1.7, 'plastic', C.red, NN), // locomotive
  cyl(9.4, 4.7, -1.35, 0.4, 0.7, 'plastic', C.yellow, NN), // chimney
  box(4.4, 3.0, -2.2, 2.5, 1.1, 1.7, 'plastic', C.blue, NN), // wagon
  box(-9.6, 3.0, 0.5, 2.5, 1.1, 1.7, 'plastic', C.green, NN), // derailed wagon
  // PIF / PAF blocks on the rug (jumpable cover)
  cbox(-3.4, 0, -7, 1.2, 1.2, 1.2, 'toyblock', C.red, { label: 'P', noNav: true }),
  cbox(0, 0, -7.6, 1.2, 1.2, 1.2, 'toyblock', C.yellow, { label: 'I', noNav: true }),
  cbox(3.4, 0, -7, 1.2, 1.2, 1.2, 'toyblock', C.green, { label: 'F', noNav: true }),
  cbox(3.4, 0, 7, 1.2, 1.2, 1.2, 'toyblock', C.purple, { label: 'P', noNav: true }),
  cbox(0, 0, 7.6, 1.2, 1.2, 1.2, 'toyblock', C.orange, { label: 'A', noNav: true }),
  cbox(-3.4, 0, 7, 1.2, 1.2, 1.2, 'toyblock', C.teal, { label: 'F', noNav: true }),
  // launch drum south of the rug (to the bridge)
  cyl(0, 0, 11.6, 1.3, 0.3, 'plastic', C.teal),
];

// ---------------------------------------------------------------------------
// E: K-I-C-I letter blocks (3 m), book stairs up to 5.4, plank to the shelf, leaning book, drawbridge
// ---------------------------------------------------------------------------
const east: Solid[] = [
  box(12, 0, -13, 4, 3, 4, 'toyblock', C.red, { label: 'K' }),
  box(12, 0, -9, 4, 3, 4, 'toyblock', C.yellow, { label: 'I' }),
  box(12, 0, -5, 4, 3, 4, 'toyblock', C.green, { label: 'C' }),
  box(12, 0, -1, 4, 3, 4, 'toyblock', C.blue, { label: 'I' }),
  // six flat books on top of the blocks: stairs climb north from z = -3 to the 5.4 landing (z -13..-8)
  ...bookStairs(12, 3.0, -13, 4, 10, 'z-', 0.4, 1.0, [
    ['1000 I JEDEN RESPAWN', C.teal],
    ['TATA TEŻ CHCE GRAĆ', C.orange],
    ['OPOWIEŚCI Z KUWETY', C.purple],
    ['SKIBIDI ABECADŁO', C.pink],
    ['KTO ZJADŁ MÓJ KILLSTREAK?', C.blue],
    ['RODZIC CZYTA TO 1000. RAZ', C.red],
  ]),
  box(16, 5.15, -12.5, 10, 0.25, 3, 'wood', C.woodPale), // plank to the shelf, top 5.4
  ramp(16, 0, -0.5, 6, 3.0, 3, 'x-', 'book', C.purple, { label: 'BARDZO GŁODNY KAMPER' }), // leaning book
  box(13, 2.75, 3, 3, 0.25, 12, 'cardboard', C.cardboardLight, { label: 'MOST ZWODZONY' }), // drawbridge to the castle
];

// ---------------------------------------------------------------------------
// NE: bookshelf (perch at 5.4), alcove underneath, trampoline
// ---------------------------------------------------------------------------
const shelf: Solid[] = [
  box(26, 5.0, -29.5, 4, 0.4, 23.5, 'wood', C.wood), // perch board z -29.5..-6
  box(26, 9.0, -29.5, 4, 0.4, 23.5, 'wood', C.wood, NN), // upper board (roof of the perch)
  box(26, 0, -R, 4, 9.4, 0.5, 'wood', C.wood, NN), // side panels
  box(26, 0, -6, 4, 9.4, 0.5, 'wood', C.wood, NN),
  // books on the perch
  box(27.4, 5.4, -25.2, 2.6, 1.9, 0.8, 'book', C.green, { label: 'NOCNIK: PORADNIK TAKTYCZNY', noNav: true }),
  box(26.1, 5.4, -19.5, 0.8, 1.0, 2.8, 'book', C.orange, { label: 'DZIEŃ DOBRY, AWP', noNav: true }),
  box(27.4, 5.4, -14.6, 2.6, 2.1, 0.8, 'book', C.blue, { label: 'MAMA MÓWI: OSTATNI MECZ', noNav: true }),
  box(26.1, 5.4, -9.4, 0.8, 1.0, 2.6, 'book', C.pink, { label: 'BOBAS I GRANAT', noNav: true }),
  // books in the alcove
  box(26.8, 0, -22.4, 2.4, 2.5, 0.9, 'book', C.red, { label: 'PIERWSZA KSIĄŻKA O ODRZUCIE', noNav: true }),
  box(27.2, 0, -12.6, 2.8, 2.3, 0.9, 'book', C.teal, { label: 'KUP PAN KUWETĘ', noNav: true }),
  // trampoline to the perch
  cyl(21.5, 0, -24, 1.4, 0.3, 'plastic', C.pink),
  // cover in the north-east field
  cbox(15.5, 0, -21, 1.8, 1.8, 1.8, 'toyblock', C.purple, { label: 'A', noNav: true }),
  cbox(17.2, 0, -19.6, 1.2, 1.2, 1.2, 'toyblock', C.orange, { label: 'B', noNav: true }),
];

// ---------------------------------------------------------------------------
// N: standing books in the north field
// ---------------------------------------------------------------------------
const north: Solid[] = [
  box(0.6, 0, -23.4, 0.9, 2.6, 3.4, 'book', C.blue, { label: 'JAK ZROBIĆ 67', noNav: true }),
  box(1.6, 0, -23.4, 0.9, 2.3, 3.4, 'book', C.red, { label: 'MAŁA SIGMA IDZIE DO ŻŁOBKA', noNav: true }),
  box(2.6, 0, -23.0, 0.9, 2.8, 3.4, 'book', C.green, { label: 'KOTEK MYJE ŁAPKI (PO FRAGU)', noNav: true }),
  box(5.5, 0, -19.6, 6, 2.2, 2.4, 'plastic', C.red, NN), // wooden toy bus
  box(6.1, 2.2, -19.3, 4.8, 0.5, 1.8, 'plastic', C.yellow, NN), // bus roof
  cbox(-9.5, 0, -19.5, 1.8, 1.8, 1.8, 'toyblock', C.orange, { label: '3', noNav: true }),
  cbox(-4.5, 0, -17, 1.2, 1.2, 1.2, 'toyblock', C.teal, { label: '1', noNav: true }),
  cbox(8.2, 0, -16.5, 1.2, 1.2, 1.2, 'toyblock', C.pink, { label: '2', noNav: true }),
];

// ---------------------------------------------------------------------------
// SE: the cardboard castle (interior 2.6 high, deck at 3.0)
// ---------------------------------------------------------------------------
const castle: Solid[] = [
  // north wall with a 3 m gate (x 19..22)
  box(13, 0, 15, 6, 2.6, 0.5, 'cardboard', C.cardboard, { label: 'ZAMEK' }),
  box(22, 0, 15, 5, 2.6, 0.5, 'cardboard', C.cardboard, { label: 'TA STRONA DO GÓRY' }),
  box(27, 0, 15, 3, 3.0, 0.5, 'cardboard', C.cardboard, NN),
  // west wall with a 3 m gate (z 20..23)
  box(13, 0, 15.5, 0.5, 2.6, 4.5, 'cardboard', C.cardboard, { label: 'KRUCHE' }),
  box(13, 0, 23, 0.5, 2.6, 7, 'cardboard', C.cardboard, { label: '67 SZTUK' }),
  // deck (top 3.0) with an opening above the ramp
  box(13, 2.6, 15, 14, 0.4, 15, 'cardboard', C.cardboardLight),
  box(27, 2.6, 23, 3, 0.4, 7, 'cardboard', C.cardboardLight),
  ramp(27, 0, 17, 3, 3.0, 6, 'z+', 'cardboard', C.cardboard),
  // battlements (jumpable cover) on the north and west edges of the deck
  box(17.4, 3.0, 15, 1.3, 1.1, 0.7, 'cardboard', C.cardboard, NN),
  box(20.0, 3.0, 15, 1.3, 1.1, 0.7, 'cardboard', C.cardboard, NN),
  box(22.6, 3.0, 15, 1.3, 1.1, 0.7, 'cardboard', C.cardboard, NN),
  box(25.2, 3.0, 15, 1.3, 1.1, 0.7, 'cardboard', C.cardboard, NN),
  box(13, 3.0, 17.2, 0.7, 1.1, 1.3, 'cardboard', C.cardboard, NN),
  box(13, 3.0, 19.8, 0.7, 1.1, 1.3, 'cardboard', C.cardboard, NN),
  box(13, 3.0, 22.4, 0.7, 1.1, 1.3, 'cardboard', C.cardboard, NN),
  box(13, 3.0, 25.0, 0.7, 1.1, 1.3, 'cardboard', C.cardboard, NN),
  cyl(14.5, 3.0, 28.5, 1.4, 2.6, 'cardboard', C.cardboardLight, { label: 'IF I FITS', noNav: true }), // corner turret
  box(20.5, 3.0, 23.5, 2.2, 1.1, 1.4, 'cardboard', C.cardboard, { label: 'OSTROŻNIE: SIGMA', noNav: true }),
  // interior
  cyl(20, 0, 21.5, 0.9, 2.6, 'cardboard', C.cardboardLight), // paper roll pillar
  box(16.2, 0, 25.6, 2.6, 1.1, 1.6, 'cardboard', C.cardboard, { label: 'NIE RZUCAĆ KOTEM', noNav: true }),
  // crate outside the north gate
  box(18.8, 0, 9.6, 2.6, 1.2, 2.0, 'cardboard', C.cardboard, { label: 'KLOCKI 67 SZT.', noNav: true }),
  box(24, 0, 8, 3, 3, 3, 'toyblock', C.orange, { label: 'O', noNav: true }), // shape sorter cube
  box(22.2, 0, 2.6, 1.6, 1.6, 1.6, 'toyblock', C.teal, { label: 'Z', noNav: true }),
];

// ---------------------------------------------------------------------------
// SW: the M-I-A-U block hill (3 m blocks along the west wall, brick terrace at 1.5, wedge blocks)
// ---------------------------------------------------------------------------
const hill: Solid[] = [
  box(-R, 0, 27, 3, 3, 3, 'toyblock', C.purple, { label: 'M' }),
  box(-R, 0, 24, 3, 3, 3, 'toyblock', C.orange, { label: 'I' }),
  box(-R, 0, 21, 3, 3, 3, 'toyblock', C.teal, { label: 'A' }),
  box(-R, 0, 18, 3, 3, 3, 'toyblock', C.pink, { label: 'U' }),
  box(-27, 0, 21, 4, 1.5, 9, 'plastic', C.green), // brick terrace
  ramp(-23, 0, 26, 3, 1.5, 4, 'x-', 'wood', C.woodLight), // floor -> terrace
  ramp(-27, 1.5, 27.5, 3, 1.5, 2.5, 'x-', 'wood', C.yellow), // terrace -> block M
  ramp(-R, 0, 12, 3, 3, 6, 'z+', 'wood', C.woodLight), // long wedge along the wall -> block U
  // toy chest on the south wall
  box(-12, 0, 26, 9, 2.2, 4, 'wood', C.wood, NN),
  box(-12.2, 2.2, 25.8, 9.4, 0.3, 4.2, 'wood', C.woodLight), // lid (top 2.5)
  box(-14.2, 0, 26.5, 2, 1.25, 2, 'book', C.purple, { label: 'GRUBA KSIĘGA WYMÓWEK' }), // step: floor -> chest lid
  ramp(-2.8, 0, 26.8, 5, 2.5, 3, 'x-', 'book', C.teal, { label: 'UCZYMY SIĘ DZIELIĆ (NIE)' }), // leaning book -> chest
  cyl(-6, 0, 19.5, 2.2, 1.9, 'plastic', C.blue, NN), // big drum
  cyl(-6, 1.9, 19.5, 2.0, 0.12, 'plastic', C.white, NN), // drum skin
  cbox(-14.5, 0, 19.5, 1.6, 1.6, 1.6, 'toyblock', C.red, { label: '6', noNav: true }),
  cbox(-12.9, 0, 20.3, 1.2, 1.2, 1.2, 'toyblock', C.blue, { label: '7', noNav: true }),
  cbox(7, 0, 20, 1.8, 1.8, 1.8, 'toyblock', C.yellow, { label: 'X', noNav: true }),
  cbox(8.6, 0, 21.2, 1.2, 1.2, 1.2, 'toyblock', C.pink, { label: 'D', noNav: true }),
];

const solids: Solid[] = [...shell, ...bed, ...west, ...centre, ...east, ...shelf, ...north, ...castle, ...hill];

// ---------------------------------------------------------------------------
// Spawns (12): tucked behind cover, facing into the room
// ---------------------------------------------------------------------------
const spawns: SpawnPoint[] = [
  face(-23, 0, -19, -10, -12), // under the bed
  face(-27.8, 0, -12.5, -15, -8), // nook between bed and dresser
  face(-1, 0, -26.5, -8, -14), // behind the standing books
  face(18, 0, -27.5, 8, -16), // north-east field
  face(28, 0, -17.5, 20, -14), // shelf alcove
  face(27.5, 0, 5, 16, 4), // east floor
  face(24, 0, 27, 20, 20), // inside the castle
  face(28.5, 3.0, 28, 20, 20), // castle deck corner
  face(5.5, 0, 27.5, 2, 14), // south wall
  face(-17, 0, 27, -10, 16), // south-west floor
  face(-23.5, 0, 12, -14, 12), // west lane
  face(-28.5, 3.0, 19.5, -20, 14), // on the U block
];

// ---------------------------------------------------------------------------
// Pickups (22)
// ---------------------------------------------------------------------------
const pickups: PickupSpawn[] = [
  pickup('tecza', 0, 3.0, 0, 60, 25), // middle of the train bridge
  pickup('catnip67', -27, 0, -26, 75, 30), // deepest corner under the bed
  pickup('catnip', -28.5, 3.0, 25.5, 45), // MIAU blocks
  pickup('catnip', 14, 5.4, -11, 45), // top of the book stairs
  pickup('chonk', 23, 0, 24.5, 60, 20), // castle interior
  pickup('cream', -24, 3.0, -21, 60, 20), // on the bed
  pickup('milk', 0, 0, 0, 15), // under the bridge
  pickup('milk', -20, 0, -3, 15),
  pickup('milk', 8, 0, -22, 15),
  pickup('milk', 25, 0, 0, 15),
  pickup('milk', -7, 0, 17, 15),
  pickup('tuna', 28, 0, -9, 25), // shelf alcove
  pickup('tuna', -7.5, 2.5, 27.8, 25), // on the toy chest
  pickup('tuna', -19, 0, -9, 25),
  pickup('kibble', -14, 3.0, 0, 20), // book stack landing
  pickup('kibble', 21, 3.0, 27.5, 20), // castle deck
  pickup('kibble', 19, 0, -15, 20),
  pickup('kibble', -17, 0, 22.5, 20),
  pickup('kibble', -6, 0, -24, 20),
  pickup('armor', 28, 5.4, -22, 30), // shelf perch
  pickup('armor', -17, 0, -21, 30), // under the bed
  pickup('armor', 9, 0, 14, 30),
];

// ---------------------------------------------------------------------------
// Decor
// ---------------------------------------------------------------------------
const N_WALL = -R + 0.03;
const S_WALL = R - 0.03;
const W_WALL = -R + 0.03;
const E_WALL = R - 0.03;

const decorItems: Decor[] = [
  // posters (13)
  poster('happy', -21.5, 7.4, N_WALL, 0),
  poster('rodzic_1000', -3.5, 3.2, N_WALL, 0),
  poster('67', 6, 3.2, N_WALL, 0),
  poster('keep_calm', 14, 3.2, N_WALL, 0),
  poster('loading_cat', 22, 3.2, N_WALL, 0),
  poster('gg_ez', -19, 3.2, S_WALL, 180),
  poster('no_thoughts', -7.5, 4.6, S_WALL, 180),
  poster('chonk_chart', 5, 3.2, S_WALL, 180),
  poster('wanted', 21, 5.0, S_WALL, 180),
  poster('side_eye', W_WALL, 3.2, -12.5, 90),
  poster('if_i_fits', W_WALL, 3.2, 7, 90),
  poster('sigma', W_WALL, 5.6, 24, 90),
  poster('deal_with_it', E_WALL, 3.2, 3, -90),
  poster('touch_grass', E_WALL, 3.2, 10, -90),
  // windows and wall things
  decor('window', -4, 9.2, N_WALL, { scale: 2.2 }),
  decor('window', 14, 9.2, N_WALL, { scale: 2.2 }),
  decor('window', W_WALL, 9.2, 10, { yawDeg: 90, scale: 2.2 }),
  decor('clock', 4, 8.6, S_WALL, { yawDeg: 180, scale: 1.6 }),
  decor('star', -22, 10.5, N_WALL, { color: C.yellow }),
  decor('star', -17, 11.6, N_WALL, { color: C.yellow, scale: 0.7 }),
  decor('star', -26, 11.2, N_WALL, { color: C.yellow, scale: 0.8 }),
  decor('star', W_WALL, 10.8, -22, { yawDeg: 90, color: C.yellow, scale: 0.8 }),
  decor('star', W_WALL, 9.6, -18, { yawDeg: 90, color: C.yellow, scale: 0.6 }),
  decor('star', E_WALL, 11.4, 14, { yawDeg: -90, color: C.yellow, scale: 0.9 }),
  decor('star', E_WALL, 10.2, 20, { yawDeg: -90, color: C.yellow, scale: 0.6 }),
  // bunting across the room
  decor('bunting', -R + 0.2, 11.5, -R + 0.2, { pos2: [0, 12.5, 0] }),
  decor('bunting', R - 0.2, 11.5, -R + 0.2, { pos2: [0, 12.5, 0] }),
  decor('bunting', -R + 0.2, 11.5, R - 0.2, { pos2: [0, 12.5, 0] }),
  decor('bunting', R - 0.2, 11.5, R - 0.2, { pos2: [0, 12.5, 0] }),
  decor('bunting', 14.5, 5.6, 28.5, { pos2: [27, 4.6, 15.3] }), // castle flags
  decor('lamp', 0, 12.6, 0, { scale: 2.4, color: C.yellow }), // ceiling lamp
  decor('lamp', -28, 6.5, -6.5, { scale: 1.5, color: C.cream }), // night light on the dresser
  // the teddy on the pillow, friends on the furniture
  decor('teddy', -25.7, 3.9, -27.6, { yawDeg: 160, scale: 2.4 }),
  decor('duck', -28, 6.5, 0, { yawDeg: 100, scale: 1.6 }),
  decor('plant', -28, 6.5, -3.5, { scale: 1.6 }),
  decor('ball', -11, 2.5, 28.6, { scale: 1.3, color: C.red }),
  decor('duck', -9.6, 2.5, 29, { yawDeg: 200, scale: 1.4 }),
  decor('rocket', -4.4, 2.5, 29, { scale: 1.4 }),
  decor('plant', 28, 9.4, -26, { scale: 1.5 }),
  decor('duck', 28, 9.4, -20, { yawDeg: 80, scale: 1.4 }),
  decor('ball', 28, 9.4, -14, { scale: 1.3, color: C.blue }),
  decor('rocket', 28, 9.4, -9, { scale: 1.4 }),
  decor('balloon', -14.6, 7.5, -17, { color: C.red }),
  decor('balloon', -13.6, 8.3, -18, { color: C.yellow }),
  decor('balloon', 14.5, 8.4, 28.5, { color: C.pink }),
  decor('balloon', 25, 6.2, 6, { color: C.teal }),
  decor('balloon', -29, 8.6, 28.5, { color: C.green }),
  // toys on the floor
  decor('duck', 10.5, 0, -25.5, { yawDeg: 30, scale: 1.3 }),
  decor('duck', 12.2, 0, -24.6, { yawDeg: 55, scale: 0.9 }),
  decor('duck', 13.4, 0, -23.9, { yawDeg: 70, scale: 0.9 }),
  decor('duck', -9, 0, 23, { yawDeg: 200, scale: 1.2 }),
  decor('ball', -9.5, 0, -13, { scale: 1.2, color: C.blue }),
  decor('ball', 22, 0, 12, { scale: 1.0, color: C.yellow }),
  decor('ball', -24, 0, -18.5, { scale: 0.9, color: C.green }),
  decor('yarnball', -8.5, 0, 5.5, { color: C.pink, scale: 1.2 }),
  decor('yarnball', 9.5, 0, -6, { color: C.teal, scale: 1.0 }),
  decor('yarnball', 3, 0, 15.5, { color: C.purple, scale: 1.1 }),
  decor('yarnball', -18, 0, 15, { color: C.orange, scale: 0.9 }),
  decor('crayon', -7, 0, -12.5, { yawDeg: 25, color: C.red }),
  decor('crayon', -6.2, 0, -13.4, { yawDeg: 70, color: C.blue }),
  decor('crayon', 6.5, 0, 12.5, { yawDeg: -40, color: C.green }),
  decor('crayon', 18, 0, 3.8, { yawDeg: 10, color: C.purple }),
  decor('crayon', -19, 0, -1, { yawDeg: 120, color: C.orange }),
  decor('crayon', 9, 0, 27, { yawDeg: 95, color: C.yellow }),
  decor('crayon', 22.5, 0, -9, { yawDeg: -20, color: C.pink }),
  decor('crayon', -10, 0, 12, { yawDeg: 50, color: C.teal }),
  decor('mouse', 5, 0, -13, { yawDeg: 40 }),
  decor('mouse', -20, 0, 18, { yawDeg: 220 }),
  decor('mouse', 20, 0, 3, { yawDeg: 120 }),
  decor('pawprints', -6, 0.05, 3, { yawDeg: 30 }),
  decor('pawprints', 6, 0.05, -4, { yawDeg: 200 }),
  decor('pawprints', -18, 0.01, 9, { yawDeg: 180 }),
  decor('pawprints', 10, 0.01, 17, { yawDeg: -60 }),
  decor('pawprints', 4, 0.01, -18, { yawDeg: 90 }),
  decor('pawprints', 21, 0.01, -5, { yawDeg: 150 }),
  decor('pawprints', -10, 0.01, -21, { yawDeg: -120 }),
  decor('pawprints', -22, 3.04, -19, { yawDeg: 45 }),
  decor('fishbone', -22, 0, -27, { yawDeg: 30 }),
  decor('sign', 16.5, 0, 12.5, { yawDeg: 200, param: 'ZAMEK. WSTĘP 67 ZŁ' }),
  decor('sign', -10.5, 0, -15.5, { yawDeg: -30, param: 'NIE SPRZĄTAĆ!' }),
];

export const map: MapDef = {
  id: 'pokoj',
  name: { pl: 'Pokój Zabaw', en: 'The Playroom' },
  bookTitle: { pl: 'Kici-Shooter nie chce sprzątać', en: 'Kici-Shooter Does Not Want to Tidy Up' },
  story: {
    pl: 'To jest pokój zabaw. Na dywanie leżą klocki, książki i jedno Tęczowe Działo. Mama mówi: proszę posprzątać. Kotki sprzątają. Głównie siebie nawzajem.',
    en: 'This is the playroom. On the rug there are blocks, books and one Rainbow Cannon. Mummy says: tidy up, please. The kittens tidy up. Mostly each other.',
  },
  moral: {
    pl: 'Morał: zabawki odkładamy na miejsce. Tęczowe Działo też. Ale dopiero po meczu.',
    en: 'Moral: we put our toys away. The Rainbow Cannon too. But only after the match.',
  },
  theme: defaultTheme({
    sky: 'room',
    skyTop: 0xffe8c4,
    skyBottom: 0xfff4de,
    fogColor: 0xffecd0,
    fogNear: 70,
    fogFar: 190,
    ambient: 0xfff3e0,
    ambientGround: 0xe6c9a0,
    ambientIntensity: 1.1,
    sunColor: 0xffe2b0,
    sunIntensity: 1.5,
    sunDir: [0.35, 1, 0.25],
    outline: 0x33263a,
    gravity: 1,
    music: 'playroom',
  }),
  bounds: { min: [-R - 2, -3, -R - 2], max: [R + 2, WALL_H + 2, R + 2] },
  killY: -8,
  solids,
  spawns,
  pickups,
  jumpPads: [
    pad(-21, 0.4, -12.2, 0, 12.5, -6.3, 1.1), // drum -> bed
    pad(0, 0.3, 11.6, 0, 12.5, -11.6, 1.0), // drum -> middle of the train bridge
    pad(21.5, 0.3, -24, 5.6, 16, 0, 1.0), // trampoline -> shelf perch
  ],
  teleporters: [
    tele(-28.5, 3.0, 28.5, 28, 0, -20, 90), // M block -> shelf alcove
    tele(28, 0, -27, -28.5, 3.0, 22.5, -120), // shelf alcove -> A block
  ],
  hazards: [],
  decor: decorItems,
  players: [2, 12],
};
