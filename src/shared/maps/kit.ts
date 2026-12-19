/**
 * Kici-Shooter 67 - map authoring kit: tiny helpers to write MapDef data by hand.
 * Map files may define extra private helpers, but must export a plain MapDef.
 */
import type { BoxSolid, CylSolid, Decor, DecorKind, JumpPad, MapDef, MapTheme, PickupKind, PickupSpawn, RampDir, RampSolid, Solid, SpawnPoint, SurfaceStyle, Teleporter, V3 } from '../types';

type Extra = Partial<Pick<BoxSolid, 'label' | 'noCollide' | 'invisible' | 'noNav'>>;

/** Box from min corner + size. */
export const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, style: SurfaceStyle, color: number, extra: Extra = {}): BoxSolid => ({
  shape: 'box',
  min: [x, y, z],
  max: [x + sx, y + sy, z + sz],
  style,
  color,
  ...extra,
});
/** Box from centre (x,z), bottom y and size. */
export const cbox = (cx: number, y: number, cz: number, sx: number, sy: number, sz: number, style: SurfaceStyle, color: number, extra: Extra = {}): BoxSolid =>
  box(cx - sx / 2, y, cz - sz / 2, sx, sy, sz, style, color, extra);
/** Ramp from min corner + size, `dir` points to the high side. */
export const ramp = (x: number, y: number, z: number, sx: number, sy: number, sz: number, dir: RampDir, style: SurfaceStyle, color: number, extra: Extra = {}): RampSolid => ({
  shape: 'ramp',
  dir,
  min: [x, y, z],
  max: [x + sx, y + sy, z + sz],
  style,
  color,
  ...extra,
});
/** Vertical cylinder: centre (cx, cz), bottom y, radius, height. */
export const cyl = (cx: number, y: number, cz: number, r: number, h: number, style: SurfaceStyle, color: number, extra: Extra = {}): CylSolid => ({
  shape: 'cyl',
  min: [cx - r, y, cz - r],
  max: [cx + r, y + h, cz + r],
  style,
  color,
  ...extra,
});
/** Invisible clip wall. */
export const clip = (x: number, y: number, z: number, sx: number, sy: number, sz: number): BoxSolid => box(x, y, z, sx, sy, sz, 'plain', 0xffffff, { invisible: true, noNav: true });

export const spawn = (x: number, y: number, z: number, yawDeg = 0): SpawnPoint => ({ pos: [x, y, z], yaw: (yawDeg * Math.PI) / 180 });
export const pickup = (kind: PickupKind, x: number, y: number, z: number, respawnS: number, initialDelayS = 0): PickupSpawn => ({ kind, pos: [x, y + 0.6, z], respawnS, initialDelayS });
export const pad = (x: number, y: number, z: number, vx: number, vy: number, vz: number, radius = 0.9): JumpPad => ({ pos: [x, y, z], radius, vel: [vx, vy, vz] });
export const tele = (x: number, y: number, z: number, dx: number, dy: number, dz: number, destYawDeg = 0, radius = 0.8): Teleporter => ({
  pos: [x, y, z],
  radius,
  dest: [dx, dy, dz],
  destYaw: (destYawDeg * Math.PI) / 180,
});
export const decor = (kind: DecorKind, x: number, y: number, z: number, opts: Partial<Omit<Decor, 'kind' | 'pos'>> & { yawDeg?: number } = {}): Decor => {
  const { yawDeg, ...rest } = opts;
  return { kind, pos: [x, y, z], ...(yawDeg !== undefined ? { yaw: (yawDeg * Math.PI) / 180 } : {}), ...rest };
};

/** Four invisible clip walls + (optional) invisible ceiling around the bounds. */
export const perimeter = (min: V3, max: V3, ceiling = true): Solid[] => {
  const t = 1;
  const h = max[1] - min[1];
  const out: Solid[] = [
    clip(min[0] - t, min[1], min[2] - t, t, h, max[2] - min[2] + 2 * t),
    clip(max[0], min[1], min[2] - t, t, h, max[2] - min[2] + 2 * t),
    clip(min[0], min[1], min[2] - t, max[0] - min[0], h, t),
    clip(min[0], min[1], max[2], max[0] - min[0], h, t),
  ];
  if (ceiling) out.push(clip(min[0] - t, max[1], min[2] - t, max[0] - min[0] + 2 * t, t, max[2] - min[2] + 2 * t));
  return out;
};

export const defaultTheme = (over: Partial<MapTheme> = {}): MapTheme => ({
  sky: 'page',
  skyTop: 0xcfeaff,
  skyBottom: 0xfffaf0,
  fogColor: 0xfffaf0,
  fogNear: 60,
  fogFar: 160,
  ambient: 0xffffff,
  ambientGround: 0xe8d8c0,
  ambientIntensity: 1.15,
  sunColor: 0xfff4dc,
  sunIntensity: 1.6,
  sunDir: [0.5, 1, 0.35],
  outline: 0x2a2233,
  gravity: 1,
  music: 'playroom',
  ...over,
});

/** Minimal flat arena (used only as scaffolding while real maps are being authored, and by tests). */
export function stubArena(id: string, name: string, size = 40): MapDef {
  const h = size / 2;
  return {
    id,
    name: { pl: name, en: name },
    bookTitle: { pl: `Kici-Shooter: ${name}`, en: `Kici-Shooter: ${name}` },
    story: { pl: 'To jest arena. Arena jest płaska.', en: 'This is an arena. The arena is flat.' },
    moral: { pl: 'Morał: nie strzelamy do kolegów. Chyba że mają więcej punktów.', en: 'Moral: we do not shoot our friends. Unless they have more points.' },
    theme: defaultTheme(),
    bounds: { min: [-h, -5, -h], max: [h, 30, h] },
    killY: -10,
    solids: [
      box(-h, -1, -h, size, 1, size, 'paper', 0xfffaf0),
      cbox(0, 0, 0, 4, 2, 4, 'toyblock', 0xe8413c, { label: 'A' }),
      cbox(-8, 0, 6, 3, 1.5, 3, 'toyblock', 0x4c8fe6, { label: 'B' }),
      cbox(9, 0, -7, 3, 3, 3, 'toyblock', 0xffd23f, { label: 'C' }),
      ramp(2, 0, -2, 4, 2, 4, 'x-', 'wood', 0xb07a4a),
      ...perimeter([-h, -1, -h], [h, 30, h]),
    ],
    spawns: [spawn(-15, 0, -15, 225), spawn(15, 0, -15, 135), spawn(-15, 0, 15, -45), spawn(15, 0, 15, 45), spawn(0, 0, -16, 180), spawn(0, 0, 16, 0), spawn(-16, 0, 0, -90), spawn(16, 0, 0, 90)],
    pickups: [pickup('milk', -6, 0, -6, 15), pickup('kibble', 6, 0, 6, 20), pickup('catnip', 0, 2, 0, 45, 10), pickup('armor', -12, 0, 10, 30)],
    jumpPads: [pad(12, 0, 0, 0, 12, 0)],
    teleporters: [],
    hazards: [],
    decor: [decor('poster', 0, 2, -h + 0.05, { param: '67' })],
    players: [2, 12],
  };
}
