import { describe, expect, it } from 'vitest';
import type { CollisionWorld } from '../src/shared/api';
import { buildCollisionWorld } from '../src/shared/collision';
import { DT, JUMP_SPEED, GRAVITY, PLAYER_CROUCH_HEIGHT, PLAYER_HEIGHT, PLAYER_RADIUS, RUN_SPEED, STEP_HEIGHT } from '../src/shared/constants';
import { MAPS } from '../src/shared/maps';
import { box, cyl, defaultTheme, pad, perimeter, ramp, spawn, stubArena, tele } from '../src/shared/maps/kit';
import { Rng } from '../src/shared/math';
import { stepMovement } from '../src/shared/movement';
import { BTN, NUM_SLOTS } from '../src/shared/types';
import type { InputCmd, MapDef, PlayerCore, Solid, StepOutput, Vec3 } from '../src/shared/types';

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function mkMap(solids: Solid[], over: Partial<MapDef> = {}): MapDef {
  return {
    id: 'test',
    name: { pl: 'Test', en: 'Test' },
    bookTitle: { pl: 'Test', en: 'Test' },
    story: { pl: '', en: '' },
    moral: { pl: '', en: '' },
    theme: defaultTheme(),
    bounds: { min: [-30, -5, -30], max: [30, 30, 30] },
    killY: -10,
    solids,
    spawns: [spawn(0, 0, 0)],
    pickups: [],
    jumpPads: [],
    teleporters: [],
    hazards: [],
    decor: [],
    players: [2, 12],
    ...over,
  };
}

/** 60 x 60 m floor with its top at y = 0. */
const floor = (): Solid => box(-30, -1, -30, 60, 1, 60, 'paper', 0xffffff);

function mkCore(x = 0, y = 0, z = 0): PlayerCore {
  return {
    classId: 'psotka',
    pos: { x, y, z },
    vel: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    onGround: false,
    crouch: 0,
    jumpsUsed: 0,
    lastButtons: 0,
    speedMul: 1,
    jumpMul: 1,
    gravMul: 1,
    maxJumps: 1,
    frozen: false,
    weapon: 0,
    switchTo: -1,
    switchT: 0,
    ammo: new Array(NUM_SLOTS).fill(0),
    reserve: new Array(NUM_SLOTS).fill(0),
    weapons: new Array(NUM_SLOTS).fill(''),
    reloadT: 0,
    fireCd: 0,
    shots: 0,
    sinceShot: 0,
    burstLeft: 0,
    spin: 0,
    zoom: false,
    fireRateMul: 1,
    abilityCd: 0,
    abilityT: 0,
    emoteT: 0,
    emote: '',
  };
}

function mkOut(): StepOutput {
  return { fires: [], jumped: 0, landed: 0, reloadStarted: false, reloadDone: false, switched: false, dryFire: false, abilityUsed: false, emoteStarted: '', jumpPad: -1, teleporter: -1 };
}

function mkCmd(over: Partial<InputCmd> = {}): InputCmd {
  return { seq: 0, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 0, emote: '', viewTick: -1, ...over };
}

const out = mkOut();
function resetOut(): void {
  out.jumped = 0;
  out.landed = 0;
  out.jumpPad = -1;
  out.teleporter = -1;
}

/** One tick exactly like player-step does it: movement, then lastButtons. */
function tick(core: PlayerCore, world: CollisionWorld, cmd: InputCmd): StepOutput {
  resetOut();
  stepMovement(core, cmd, world, out);
  core.lastButtons = cmd.buttons;
  return out;
}

function run(core: PlayerCore, world: CollisionWorld, cmd: InputCmd, ticks: number, each?: (i: number, o: StepOutput) => void): void {
  for (let i = 0; i < ticks; i++) {
    const o = tick(core, world, cmd);
    if (each) each(i, o);
  }
}

/** Yaw looking along +X (forward = (-sin yaw, 0, -cos yaw)). */
const YAW_PX = -Math.PI / 2;
const YAW_NX = Math.PI / 2;
const hspeed = (c: PlayerCore): number => Math.hypot(c.vel.x, c.vel.z);
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const finite = (c: PlayerCore): boolean => Number.isFinite(c.pos.x + c.pos.y + c.pos.z + c.vel.x + c.vel.y + c.vel.z);

// ---------------------------------------------------------------------------
// raycasts
// ---------------------------------------------------------------------------

describe('raycast', () => {
  const map = mkMap([
    floor(),
    box(4, 0, -1, 2, 2, 2, 'toyblock', 0xff0000), // x 4..6
    ramp(-8, 0, -2, 4, 2, 4, 'x-', 'wood', 0xaa7744), // high side at x = -8
    cyl(0, 0, 10, 1.5, 3, 'plastic', 0x00ff00),
    box(0, 0, -12, 2, 2, 2, 'glass', 0xffffff, { noCollide: true }),
    box(10, 0, 10, 2, 2, 2, 'plain', 0xffffff, { invisible: true }),
  ]);
  const world = buildCollisionWorld(map);

  it('hits a box side with the outward normal', () => {
    const h = world.raycast(v(0, 1, 0), v(1, 0, 0), 50);
    expect(h).not.toBeNull();
    expect(h!.t).toBeCloseTo(4, 6);
    expect(h!.point.x).toBeCloseTo(4, 6);
    expect(h!.normal).toEqual({ x: -1, y: 0, z: 0 });
    expect(h!.solid).toBe(1);
  });

  it('hits a box top from above and the floor', () => {
    const h = world.raycast(v(5, 10, 0), v(0, -1, 0), 50)!;
    expect(h.t).toBeCloseTo(8, 6);
    expect(h.normal.y).toBe(1);
    const f = world.raycast(v(1, 3, 1), v(0, -1, 0), 50)!;
    expect(f.t).toBeCloseTo(3, 6);
    expect(f.solid).toBe(0);
  });

  it('respects max distance and misses', () => {
    expect(world.raycast(v(0, 1, 0), v(1, 0, 0), 3.9)).toBeNull();
    expect(world.raycast(v(0, 5, 0), v(0, 1, 0), 100)).toBeNull();
    expect(world.raycast(v(0, 5, 0), v(1, 0, 0), 1000)).toBeNull();
  });

  it('hits the sloped face of a ramp with the slope normal', () => {
    // Slope rises towards -x: at x = -6 the surface is at y = 1.
    const h = world.raycast(v(-6, 5, 0), v(0, -1, 0), 50)!;
    expect(h.point.y).toBeCloseTo(1, 6);
    expect(h.normal.x).toBeCloseTo(1 / Math.sqrt(5), 6);
    expect(h.normal.y).toBeCloseTo(2 / Math.sqrt(5), 6);
    expect(h.normal.z).toBeCloseTo(0, 6);
    expect(h.solid).toBe(2);
    // Horizontal ray at y = 0.5 coming from the low side hits the slope at x = -5.
    const s = world.raycast(v(0, 0.5, 0), v(-1, 0, 0), 50)!;
    expect(s.point.x).toBeCloseTo(-5, 6);
    expect(s.normal.y).toBeCloseTo(2 / Math.sqrt(5), 6);
  });

  it('hits the back wall and the side triangle of a ramp', () => {
    const back = world.raycast(v(-12, 1, 0), v(1, 0, 0), 50)!;
    expect(back.point.x).toBeCloseTo(-8, 6);
    expect(back.normal).toEqual({ x: -1, y: 0, z: 0 });
    // Side: at x = -7 the wedge is 1.5 high. Below it is a hit, above it is a miss.
    const side = world.raycast(v(-7, 1, 6), v(0, 0, -1), 50)!;
    expect(side.point.z).toBeCloseTo(2, 6);
    expect(side.normal).toEqual({ x: 0, y: 0, z: 1 });
    expect(side.solid).toBe(2);
    const over = world.raycast(v(-7, 1.8, 6), v(0, 0, -1), 7.9);
    expect(over).toBeNull();
  });

  it('hits a cylinder side and cap', () => {
    const h = world.raycast(v(0, 1, 0), v(0, 0, 1), 50)!;
    expect(h.t).toBeCloseTo(8.5, 6);
    expect(h.normal.z).toBeCloseTo(-1, 6);
    expect(h.solid).toBe(3);
    const cap = world.raycast(v(0.5, 9, 10.5), v(0, -1, 0), 50)!;
    expect(cap.point.y).toBeCloseTo(3, 6);
    expect(cap.normal.y).toBe(1);
    // Passing the corner of the AABB but outside the circle: no hit on the cylinder.
    const miss = world.raycast(v(1.4, 9, 11.4), v(0, -1, 0), 50)!;
    expect(miss.solid).toBe(0);
    // Oblique hit: normal is radial.
    const ob = world.raycast(v(-5, 1, 11), v(1, 0, 0), 50)!;
    expect(Math.hypot(ob.point.x, ob.point.z - 10)).toBeCloseTo(1.5, 6);
    expect(ob.normal.x * 1.5).toBeCloseTo(ob.point.x, 6);
  });

  it('skips noCollide solids, hits invisible ones', () => {
    expect(world.raycast(v(1, 1, -20), v(0, 0, 1), 15)).toBeNull();
    const h = world.raycast(v(11, 1, 5), v(0, 0, 1), 50)!;
    expect(h.solid).toBe(5);
    expect(h.point.z).toBeCloseTo(10, 6);
  });

  it('line of sight', () => {
    expect(world.lineOfSight(v(0, 1, 0), v(3, 1, 0))).toBe(true);
    expect(world.lineOfSight(v(0, 1, 0), v(8, 1, 0))).toBe(false);
    expect(world.lineOfSight(v(0, 3, 0), v(8, 3, 0))).toBe(true);
    expect(world.lineOfSight(v(-20, 1, -20), v(20, 1, 3))).toBe(true);
    expect(world.lineOfSight(v(-20, 1, 10), v(20, 1, 10))).toBe(false);
  });

  it('random rays agree with a brute force march', () => {
    // Independent point-in-solid test written straight from the MapDef.
    const inside = (p: Vec3): boolean => {
      for (const s of map.solids) {
        if (s.noCollide) continue;
        if (p.x <= s.min[0] || p.x >= s.max[0] || p.y <= s.min[1] || p.y >= s.max[1] || p.z <= s.min[2] || p.z >= s.max[2]) continue;
        if (s.shape === 'cyl') {
          const cx = (s.min[0] + s.max[0]) / 2;
          const cz = (s.min[2] + s.max[2]) / 2;
          const r = (s.max[0] - s.min[0]) / 2;
          if (Math.hypot(p.x - cx, p.z - cz) >= r) continue;
        } else if (s.shape === 'ramp') {
          // Only 'x-' ramps in this map: high side at min x.
          const top = s.min[1] + ((s.max[0] - p.x) / (s.max[0] - s.min[0])) * (s.max[1] - s.min[1]);
          if (p.y >= top) continue;
        }
        return true;
      }
      return false;
    };
    const rng = new Rng(67);
    let hits = 0;
    for (let i = 0; i < 400; i++) {
      const o = v(rng.range(-28, 28), rng.range(0.2, 6), rng.range(-28, 28));
      if (inside(o)) continue;
      const yaw = rng.range(0, Math.PI * 2);
      const pitch = rng.range(-0.6, 0.3);
      const d = v(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));
      const h = world.raycast(o, d, 80);
      const end = h ? h.t : 80;
      let first = -1;
      for (let t = 0; t <= 80; t += 0.01) {
        if (inside(v(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t))) {
          first = t;
          break;
        }
      }
      if (first < 0) {
        // Outside the map nothing is solid; grazing misses are allowed to differ by a step.
        if (h) expect(inside(v(h.point.x + d.x * 0.02, h.point.y + d.y * 0.02, h.point.z + d.z * 0.02)) || Math.abs(h.normal.x * d.x + h.normal.y * d.y + h.normal.z * d.z) < 0.2).toBe(true);
        continue;
      }
      hits++;
      expect(h).not.toBeNull();
      expect(end).toBeGreaterThan(first - 0.0101);
      expect(end).toBeLessThanOrEqual(first + 1e-9);
      expect(h!.normal.x * d.x + h!.normal.y * d.y + h!.normal.z * d.z).toBeLessThan(0);
      expect(Math.hypot(h!.normal.x, h!.normal.y, h!.normal.z)).toBeCloseTo(1, 9);
    }
    expect(hits).toBeGreaterThan(150);
  });
});

describe('sweepSphere / groundHeight / overlapsCylinder', () => {
  const map = mkMap([floor(), box(4, 0, -1, 2, 2, 2, 'toyblock', 0xff0000), ramp(-8, 0, -2, 4, 2, 4, 'x-', 'wood', 0xaa7744), cyl(0, 0, 10, 1.5, 3, 'plastic', 0x00ff00)]);
  const world = buildCollisionWorld(map);

  it('sphere stops one radius before a wall and the floor', () => {
    const h = world.sweepSphere(v(0, 1, 0), v(10, 1, 0), 0.25)!;
    expect(h.point.x).toBeCloseTo(3.75, 6);
    expect(h.normal.x).toBe(-1);
    const f = world.sweepSphere(v(1, 3, 1), v(1, -3, 1), 0.25)!;
    expect(f.point.y).toBeCloseTo(0.25, 6);
    expect(f.normal.y).toBe(1);
    expect(world.sweepSphere(v(0, 1, 0), v(3, 1, 0), 0.25)).toBeNull();
  });

  it('sphere rests on a slope at exactly one radius along the normal', () => {
    const h = world.sweepSphere(v(-6, 5, 0), v(-6, -1, 0), 0.25)!;
    // Slope plane through (-4, 0) with normal (1, 2) / sqrt5: the centre must end one radius away from it.
    const dist = ((h.point.x + 4) * 1 + h.point.y * 2) / Math.sqrt(5);
    expect(dist).toBeCloseTo(0.25, 6);
    expect(h.normal.y).toBeCloseTo(2 / Math.sqrt(5), 6);
  });

  it('never lets a fast sphere through a thin wall', () => {
    const thin = buildCollisionWorld(mkMap([floor(), box(5, 0, -5, 0.1, 4, 10, 'plain', 0)]));
    const h = thin.sweepSphere(v(0, 1, 0), v(40, 1.5, 2), 0.15);
    expect(h).not.toBeNull();
    expect(h!.point.x).toBeLessThan(5);
  });

  it('groundHeight finds the highest surface below', () => {
    expect(world.groundHeight(1, 1, 5)).toBeCloseTo(0, 9);
    expect(world.groundHeight(5, 0, 5)).toBeCloseTo(2, 9);
    expect(world.groundHeight(5, 0, 1)).toBeCloseTo(0, 9);
    expect(world.groundHeight(-6, 0, 5)).toBeCloseTo(1, 9);
    expect(world.groundHeight(0, 10, 5)).toBeCloseTo(3, 9);
    expect(world.groundHeight(1.4, 11.4, 5)).toBeCloseTo(0, 9);
    expect(world.groundHeight(1, 1, -3)).toBeNull();
    expect(world.groundHeight(500, 0, 5)).toBeNull();
  });

  it('overlapsCylinder', () => {
    expect(world.overlapsCylinder(v(0, 0.01, 0), PLAYER_RADIUS, PLAYER_HEIGHT)).toBe(false);
    expect(world.overlapsCylinder(v(0, -0.2, 0), PLAYER_RADIUS, PLAYER_HEIGHT)).toBe(true);
    expect(world.overlapsCylinder(v(3.7, 0.01, 0), PLAYER_RADIUS, PLAYER_HEIGHT)).toBe(true);
    expect(world.overlapsCylinder(v(3.6, 0.01, 0), PLAYER_RADIUS, PLAYER_HEIGHT)).toBe(false);
    // Next to the rounded side of the cylinder.
    expect(world.overlapsCylinder(v(1.35, 0.01, 11.35), PLAYER_RADIUS, PLAYER_HEIGHT)).toBe(false);
    expect(world.overlapsCylinder(v(1.2, 0.01, 11.2), PLAYER_RADIUS, PLAYER_HEIGHT)).toBe(true);
    // Above the ramp surface is free, inside is not.
    expect(world.overlapsCylinder(v(-6, 1.6, 0), PLAYER_RADIUS, PLAYER_HEIGHT)).toBe(false);
    expect(world.overlapsCylinder(v(-6, 1.0, 0), PLAYER_RADIUS, PLAYER_HEIGHT)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// walking
// ---------------------------------------------------------------------------

describe('ground movement', () => {
  it('reaches RUN_SPEED on flat ground and stops with friction', () => {
    const world = buildCollisionWorld(mkMap([floor()]));
    const c = mkCore(0, 0.5, 0);
    run(c, world, mkCmd(), 40);
    expect(c.onGround).toBe(true);
    expect(c.pos.y).toBeLessThan(0.01);
    expect(c.pos.y).toBeGreaterThan(-1e-9);
    run(c, world, mkCmd({ moveZ: 1 }), 90);
    expect(hspeed(c)).toBeCloseTo(RUN_SPEED, 3);
    expect(c.vel.z).toBeCloseTo(-RUN_SPEED, 3);
    expect(c.pos.z).toBeLessThan(-7);
    expect(c.onGround).toBe(true);
    // Diagonal input is not faster.
    run(c, world, mkCmd({ moveZ: 1, moveX: 1 }), 60);
    expect(hspeed(c)).toBeCloseTo(RUN_SPEED, 3);
    run(c, world, mkCmd(), 40);
    expect(hspeed(c)).toBe(0);
    const rest = c.pos.z;
    run(c, world, mkCmd(), 30);
    expect(c.pos.z).toBe(rest);
  });

  it('walk, crouch and frozen modifiers', () => {
    const world = buildCollisionWorld(mkMap([floor()]));
    const c = mkCore(0, 0, 0);
    run(c, world, mkCmd({ moveZ: 1, buttons: BTN.WALK }), 90);
    expect(hspeed(c)).toBeCloseTo(RUN_SPEED * 0.52, 3);
    run(c, world, mkCmd({ moveZ: 1, buttons: BTN.CROUCH }), 90);
    expect(c.crouch).toBe(1);
    expect(hspeed(c)).toBeCloseTo(RUN_SPEED * 0.42, 3);
    c.frozen = true;
    run(c, world, mkCmd({ moveZ: 1, buttons: BTN.JUMP | BTN.CROUCH, yaw: 1, pitch: 9 }), 60);
    expect(hspeed(c)).toBe(0);
    expect(c.onGround).toBe(true);
    expect(c.crouch).toBe(0);
    expect(c.yaw).toBe(1);
    expect(c.pitch).toBeCloseTo(1.55, 9);
  });

  it('sprint: forwards only, ended by the trigger, the sights and a crouch, then the gun needs a moment', () => {
    const world = buildCollisionWorld(mkMap([floor()]));
    const speed = (over: Parameters<typeof mkCmd>[0]): number => {
      const c = mkCore(0, 0, 0);
      c.weapons = ['miauk47', '', '', '', '', ''];
      run(c, world, mkCmd(over), 60);
      return hspeed(c) / (RUN_SPEED * 0.93);
    };
    const S = BTN.SPRINT;
    expect(speed({ moveZ: 1, buttons: S })).toBeCloseTo(1.35, 2);
    expect(speed({ moveZ: 1, moveX: 1, buttons: S })).toBeCloseTo(1.35, 2);
    expect(speed({ moveZ: 0.5, buttons: S })).toBeCloseTo(1.35, 2);
    for (const slow of [{ moveZ: -1 }, { moveX: 1 }, { moveZ: 1, buttons: BTN.FIRE }, { moveZ: 1, buttons: BTN.ALT }]) expect(speed({ ...slow, buttons: S | (slow.buttons ?? 0) })).toBeLessThan(1.01);
    const c = mkCore(0, 0, 0);
    run(c, world, mkCmd({ moveZ: 1, buttons: S }), 30);
    expect(c.sprint).toBe(true);
    const wait = c.sprintT!;
    expect(wait).toBeGreaterThan(5);
    run(c, world, mkCmd({ moveZ: 1, buttons: S | BTN.FIRE }), wait - 1);
    expect([c.sprint, c.sprintT]).toEqual([false, 1]);
    // fast cats do not break the sound barrier
    c.speedMul = 1.7;
    run(c, world, mkCmd({ moveZ: 1, buttons: S }), 90);
    expect(hspeed(c)).toBeLessThan(RUN_SPEED * 1.76);
  });

  it('slides along a wall without sticking', () => {
    // Wall made of several adjacent boxes: the seams must not catch the player.
    const solids: Solid[] = [floor()];
    for (let i = 0; i < 12; i++) solids.push(box(5, 0, -12 + i * 2, 1, 3, 2, 'brick', 0xaa0000));
    const world = buildCollisionWorld(mkMap(solids));
    const c = mkCore(4, 0, 9);
    // Look 45 degrees into the wall (+x) while moving towards -z.
    const yaw = -Math.PI / 4;
    let minStep = Infinity;
    let prevZ = c.pos.z;
    run(c, world, mkCmd({ moveZ: 1, yaw }), 150, (i) => {
      if (i > 40) minStep = Math.min(minStep, prevZ - c.pos.z);
      prevZ = c.pos.z;
      expect(c.pos.x).toBeLessThanOrEqual(5 - PLAYER_RADIUS + 1e-9);
    });
    expect(c.pos.x).toBeCloseTo(5 - PLAYER_RADIUS, 2);
    expect(c.pos.z).toBeLessThan(0);
    // Steady slide: every tick advances, at the tangential part of the wish speed.
    expect(minStep).toBeGreaterThan(RUN_SPEED * Math.SQRT1_2 * DT * 0.9);
    expect(c.vel.x).toBeCloseTo(0, 6);
    expect(c.onGround).toBe(true);
  });

  it('rests in a corner without jitter', () => {
    const world = buildCollisionWorld(mkMap([floor(), box(5, 0, -10, 1, 3, 20, 'brick', 0), box(-10, 0, -6, 20, 3, 1, 'brick', 0)]));
    const c = mkCore(3, 0, -3);
    run(c, world, mkCmd({ moveZ: 1, yaw: -Math.PI / 4 }), 120);
    const x = c.pos.x;
    const z = c.pos.z;
    expect(x).toBeCloseTo(5 - PLAYER_RADIUS, 2);
    expect(z).toBeCloseTo(-5 + PLAYER_RADIUS, 2);
    run(c, world, mkCmd({ moveZ: 1, yaw: -Math.PI / 4 }), 60, () => {
      expect(Math.abs(c.pos.x - x)).toBeLessThan(1e-6);
      expect(Math.abs(c.pos.z - z)).toBeLessThan(1e-6);
    });
    expect(world.overlapsCylinder(c.pos, PLAYER_RADIUS, PLAYER_HEIGHT)).toBe(false);
  });

  it('walks around a round pillar and a box corner smoothly', () => {
    const world = buildCollisionWorld(mkMap([floor(), cyl(0, 0, -6, 1, 3, 'plastic', 0), box(-1, 0, -16, 2, 3, 2, 'brick', 0)]));
    const c = mkCore(0.2, 0, 0);
    run(c, world, mkCmd({ moveZ: 1 }), 400, () => {
      expect(Math.hypot(c.pos.x, c.pos.z + 6)).toBeGreaterThan(1 + PLAYER_RADIUS - 1e-9);
    });
    // Deflected around both obstacles, never stopped.
    expect(c.pos.z).toBeLessThan(-20);
    expect(c.pos.x).toBeGreaterThan(1);
  });

  it('walks up and down a ramp, stays grounded and keeps its speed', () => {
    // Ramp rising towards +x from y = 0 to y = 2 over 4 m, then a platform.
    const world = buildCollisionWorld(mkMap([floor(), ramp(2, 0, -2, 4, 2, 4, 'x+', 'wood', 0), box(6, 0, -2, 6, 2, 4, 'wood', 0)]));
    const c = mkCore(-3, 0, 0);
    let air = 0;
    let maxUp = 0;
    let prevY = 0;
    run(c, world, mkCmd({ moveZ: 1, yaw: YAW_PX }), 100, (i) => {
      if (i > 5 && !c.onGround) air++;
      maxUp = Math.max(maxUp, c.pos.y - prevY);
      prevY = c.pos.y;
      if (c.pos.x > 3 && c.pos.x < 5.5) expect(c.vel.x).toBeCloseTo(RUN_SPEED, 3);
    });
    expect(air).toBe(0);
    expect(c.pos.x).toBeGreaterThan(6.5);
    expect(c.pos.y).toBeCloseTo(2, 2);
    // No pops: the climb per tick is bounded by slope * speed.
    expect(maxUp).toBeLessThan(RUN_SPEED * DT * 0.5 + 0.01);
    // Back down: glued to the slope, no bouncing.
    let maxDown = 0;
    prevY = c.pos.y;
    run(c, world, mkCmd({ moveZ: 1, yaw: YAW_NX }), 110, () => {
      if (!c.onGround) air++;
      maxDown = Math.max(maxDown, prevY - c.pos.y);
      prevY = c.pos.y;
      // On the slope the feet follow the surface (rim contact: at most r * slope above it).
      if (c.pos.x > 2.5 && c.pos.x < 5.5) {
        const surf = (c.pos.x - 2) * 0.5;
        expect(c.pos.y).toBeGreaterThan(surf - 1e-6);
        expect(c.pos.y).toBeLessThan(surf + PLAYER_RADIUS * 0.5 + 0.01);
      }
    });
    expect(air).toBe(0);
    expect(maxDown).toBeLessThan(RUN_SPEED * DT * 0.5 + 0.01);
    expect(c.pos.x).toBeLessThan(1);
    expect(c.pos.y).toBeCloseTo(0, 2);
  });

  it('stands still on a ramp', () => {
    const world = buildCollisionWorld(mkMap([floor(), ramp(2, 0, -2, 4, 2, 4, 'x+', 'wood', 0)]));
    const c = mkCore(4, 3, 0);
    run(c, world, mkCmd(), 80);
    expect(c.onGround).toBe(true);
    const x = c.pos.x;
    const y = c.pos.y;
    run(c, world, mkCmd(), 60);
    expect(c.pos.x).toBe(x);
    expect(c.pos.y).toBe(y);
    expect(x).toBeCloseTo(4, 6);
  });

  it('slides down a slope that is too steep and cannot climb it', () => {
    // 4 m up over 1.5 m: normal.y = 0.35 < 0.6.
    const world = buildCollisionWorld(mkMap([floor(), ramp(2, 0, -2, 1.5, 4, 4, 'x+', 'wood', 0)]));
    const c = mkCore(-1, 0, 0);
    run(c, world, mkCmd({ moveZ: 1, yaw: YAW_PX }), 120);
    expect(c.pos.y).toBeLessThan(0.01);
    expect(c.pos.x).toBeLessThan(2);
    // Dropped onto it: slides down to the floor.
    const d = mkCore(3, 5, 0);
    run(d, world, mkCmd(), 150);
    expect(d.onGround).toBe(true);
    expect(d.pos.y).toBeLessThan(0.01);
    expect(d.pos.x).toBeLessThan(2 - PLAYER_RADIUS + 0.01);
  });

  it('climbs 0.4 m stairs but not a 0.8 m ledge', () => {
    const solids: Solid[] = [floor()];
    for (let i = 0; i < 5; i++) solids.push(box(2 + i * 0.6, 0, -2, 0.6, 0.4 * (i + 1), 4, 'wood', 0));
    solids.push(box(5, 0, -2, 5, 2, 4, 'wood', 0));
    solids.push(box(-6, 0, -2, 2, 0.8, 4, 'wood', 0));
    const world = buildCollisionWorld(mkMap(solids));
    const c = mkCore(0, 0, 0);
    let air = 0;
    run(c, world, mkCmd({ moveZ: 1, yaw: YAW_PX }), 80, () => {
      if (!c.onGround) air++;
    });
    expect(air).toBe(0);
    expect(c.pos.y).toBeCloseTo(2, 2);
    expect(c.pos.x).toBeGreaterThan(6);
    expect(hspeed(c)).toBeCloseTo(RUN_SPEED, 2);
    // And back down the stairs without ever leaving the ground.
    run(c, world, mkCmd({ moveZ: 1, yaw: YAW_NX }), 80, () => {
      if (!c.onGround) air++;
    });
    expect(air).toBe(0);
    expect(c.pos.y).toBeCloseTo(0, 2);
    // The 0.8 m ledge blocks.
    run(c, world, mkCmd({ moveZ: 1, yaw: YAW_NX }), 120);
    expect(c.pos.y).toBeCloseTo(0, 2);
    expect(c.pos.x).toBeCloseTo(-4 + PLAYER_RADIUS, 2);
    expect(STEP_HEIGHT).toBeLessThan(0.8);
  });

  it('walks off a ledge and lands with an impact', () => {
    const world = buildCollisionWorld(mkMap([floor(), box(-4, 0, -2, 4, 3, 4, 'wood', 0)]));
    const c = mkCore(-2, 3, 0);
    let landed = 0;
    let wasAir = false;
    run(c, world, mkCmd({ moveZ: 1, yaw: YAW_PX }), 90, (_, o) => {
      if (!c.onGround) {
        wasAir = true;
        expect(c.jumpsUsed).toBe(1);
      }
      if (o.landed > 0 && wasAir) landed = o.landed;
    });
    expect(wasAir).toBe(true);
    expect(c.onGround).toBe(true);
    expect(c.pos.y).toBeCloseTo(0, 2);
    // v = sqrt(2 g h)
    expect(landed).toBeGreaterThan(Math.sqrt(2 * GRAVITY * 3) - 0.6);
    expect(landed).toBeLessThan(Math.sqrt(2 * GRAVITY * 3) + 0.2);
    expect(c.jumpsUsed).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// jumping
// ---------------------------------------------------------------------------

describe('jumping', () => {
  const world = buildCollisionWorld(mkMap([floor(), box(8, 2.4, -2, 4, 1, 4, 'wood', 0)]));

  it('reaches the expected apex and lands again', () => {
    const c = mkCore(0, 0, 0);
    run(c, world, mkCmd(), 5);
    let apex = 0;
    let jumps = 0;
    let lands = 0;
    expect(tick(c, world, mkCmd({ buttons: BTN.JUMP })).jumped).toBe(1);
    expect(c.onGround).toBe(false);
    run(c, world, mkCmd(), 70, (_, oo) => {
      apex = Math.max(apex, c.pos.y);
      if (oo.jumped) jumps++;
      if (oo.landed > 0) lands++;
    });
    const expected = (JUMP_SPEED * JUMP_SPEED) / (2 * GRAVITY);
    expect(expected).toBeCloseTo(1.369, 3);
    expect(apex).toBeGreaterThan(expected - 0.02);
    expect(apex).toBeLessThan(expected + 0.02);
    expect(jumps).toBe(0);
    expect(lands).toBe(1);
    expect(c.onGround).toBe(true);
    expect(c.pos.y).toBeCloseTo(0, 2);
  });

  it('double jump only with maxJumps 2', () => {
    for (const maxJumps of [1, 2]) {
      const c = mkCore(0, 0, 0);
      c.maxJumps = maxJumps;
      run(c, world, mkCmd(), 5);
      tick(c, world, mkCmd({ buttons: BTN.JUMP }));
      run(c, world, mkCmd(), 15);
      const second = tick(c, world, mkCmd({ buttons: BTN.JUMP })).jumped;
      let apex = 0;
      let extra = second;
      // Holding the button must not trigger more air jumps.
      run(c, world, mkCmd({ buttons: BTN.JUMP }), 25, (_, oo) => {
        apex = Math.max(apex, c.pos.y);
        if (oo.jumped && !c.onGround && oo.jumped > 1) extra = oo.jumped;
      });
      if (maxJumps === 1) {
        expect(second).toBe(0);
        expect(apex).toBeLessThan(1.4);
      } else {
        expect(second).toBe(2);
        expect(extra).toBe(2);
        expect(c.jumpsUsed).toBe(2);
        expect(apex).toBeGreaterThan(2.2);
      }
    }
  });

  it('holding jump auto-hops', () => {
    const c = mkCore(0, 0, 0);
    let hops = 0;
    run(c, world, mkCmd({ buttons: BTN.JUMP }), 200, (_, o) => {
      if (o.jumped === 1) hops++;
    });
    expect(hops).toBeGreaterThanOrEqual(4);
    expect(hops).toBeLessThanOrEqual(6);
  });

  it('bumps its head on a ceiling', () => {
    const c = mkCore(10, 0, 0);
    run(c, world, mkCmd(), 5);
    let top = 0;
    run(c, world, mkCmd({ buttons: BTN.JUMP }), 30, () => {
      top = Math.max(top, c.pos.y + PLAYER_HEIGHT);
    });
    // The hull is 1 cm shorter than the nominal height.
    expect(top).toBeLessThanOrEqual(2.41);
    expect(top).toBeGreaterThan(2.35);
    const m = buildCollisionWorld(mkMap([floor(), box(-2, 2.0, -2, 4, 1, 4, 'wood', 0)]));
    const p = v(0, 0.2, 0);
    const vel = v(0, 5, 0);
    const r = m.moveCylinder(p, vel, PLAYER_RADIUS, PLAYER_HEIGHT, 0.1, STEP_HEIGHT, false);
    expect(r.hitCeiling).toBe(true);
    expect(vel.y).toBe(0);
    expect(p.y + PLAYER_HEIGHT).toBeLessThanOrEqual(2.01);
  });

  it('low gravity maps jump higher', () => {
    const moon = buildCollisionWorld(mkMap([floor()], { theme: defaultTheme({ gravity: 0.5 }) }));
    const c = mkCore(0, 0, 0);
    run(c, moon, mkCmd(), 5);
    tick(c, moon, mkCmd({ buttons: BTN.JUMP }));
    let apex = 0;
    run(c, moon, mkCmd(), 120, () => {
      apex = Math.max(apex, c.pos.y);
    });
    expect(apex).toBeCloseTo((JUMP_SPEED * JUMP_SPEED) / GRAVITY, 1);
  });

  it('bunny hopping with air strafing gains speed beyond RUN_SPEED', () => {
    const big = buildCollisionWorld(mkMap([box(-200, -1, -200, 400, 1, 400, 'paper', 0)], { bounds: { min: [-200, -5, -200], max: [200, 30, 200] } }));
    const c = mkCore(0, 0, 0);
    run(c, big, mkCmd({ moveZ: 1 }), 60);
    expect(hspeed(c)).toBeCloseTo(RUN_SPEED, 2);
    let yaw = 0;
    let dir = 1;
    const rate = (2.2 * Math.PI) / 180;
    for (let i = 0; i < 360; i++) {
      if (i % 30 === 0) dir = -dir;
      // Strafe right while turning right, strafe left while turning left.
      yaw -= dir * rate;
      tick(c, big, mkCmd({ moveX: dir, yaw, buttons: BTN.JUMP }));
    }
    expect(hspeed(c)).toBeGreaterThan(RUN_SPEED * 1.4);
    // Without strafing, holding forward + jump does not gain anything.
    const d = mkCore(0, 0, 0);
    run(d, big, mkCmd({ moveZ: 1 }), 60);
    run(d, big, mkCmd({ moveZ: 1, buttons: BTN.JUMP }), 300);
    expect(hspeed(d)).toBeLessThan(RUN_SPEED * 1.02);
    expect(hspeed(d)).toBeGreaterThan(RUN_SPEED * 0.9);
  });
});

// ---------------------------------------------------------------------------
// robustness
// ---------------------------------------------------------------------------

describe('robustness', () => {
  it('does not tunnel through a 0.5 m wall at 60 m/s', () => {
    const world = buildCollisionWorld(mkMap([floor(), box(5, 0, -10, 0.5, 4, 20, 'brick', 0), box(-10, 6, -10, 20, 0.5, 20, 'brick', 0), box(-10, 0, 7, 20, 4, 0.5, 'brick', 0)]));
    for (const grounded of [true, false]) {
      const p = v(0, grounded ? 0.001 : 1, 0);
      const vel = v(60, 0, 0);
      for (let i = 0; i < 20; i++) {
        vel.x = 60;
        world.moveCylinder(p, vel, PLAYER_RADIUS, PLAYER_HEIGHT, DT, STEP_HEIGHT, grounded);
        expect(p.x).toBeLessThanOrEqual(5 - PLAYER_RADIUS);
      }
      expect(p.x).toBeCloseTo(5 - PLAYER_RADIUS, 2);
    }
    // Diagonal, into the corner, and straight up / down.
    const p = v(0, 1, 0);
    const vel = v(42, 0, 42);
    for (let i = 0; i < 30; i++) {
      vel.x = 42;
      vel.z = 42;
      world.moveCylinder(p, vel, PLAYER_RADIUS, PLAYER_HEIGHT, DT, STEP_HEIGHT, false);
    }
    expect(p.x).toBeLessThanOrEqual(5 - PLAYER_RADIUS);
    expect(p.z).toBeLessThanOrEqual(7 - PLAYER_RADIUS);
    const up = v(0, 1, 0);
    const uv = v(0, 60, 0);
    for (let i = 0; i < 10; i++) {
      uv.y = 60;
      world.moveCylinder(up, uv, PLAYER_RADIUS, PLAYER_HEIGHT, DT, STEP_HEIGHT, false);
    }
    expect(up.y + PLAYER_HEIGHT).toBeLessThanOrEqual(6.01);
    const down = v(0, 5, 0);
    const dv = v(0, -60, 0);
    let r = world.moveCylinder(down, dv, PLAYER_RADIUS, PLAYER_HEIGHT, DT, STEP_HEIGHT, false);
    for (let i = 0; i < 10; i++) {
      dv.y = -60;
      r = world.moveCylinder(down, dv, PLAYER_RADIUS, PLAYER_HEIGHT, DT, STEP_HEIGHT, false);
    }
    expect(down.y).toBeGreaterThanOrEqual(0);
    expect(down.y).toBeLessThan(0.01);
    expect(r.onGround).toBe(true);
  });

  it('pushes a player that spawned inside geometry out', () => {
    const world = buildCollisionWorld(mkMap([floor(), box(5, 0, -10, 1, 4, 20, 'brick', 0)]));
    const c = mkCore(4.8, -0.2, 0);
    run(c, world, mkCmd(), 3);
    expect(world.overlapsCylinder(c.pos, PLAYER_RADIUS, PLAYER_HEIGHT)).toBe(false);
    expect(c.pos.y).toBeGreaterThanOrEqual(0);
    expect(c.pos.y).toBeLessThan(0.01);
    expect(c.pos.x).toBeLessThanOrEqual(5 - PLAYER_RADIUS);
    expect(c.onGround).toBe(true);
  });

  it('crouches under a 1.2 m ceiling and cannot stand up there', () => {
    const world = buildCollisionWorld(mkMap([floor(), box(3, 1.2, -3, 6, 1, 6, 'wood', 0)]));
    const c = mkCore(0, 0, 0);
    // Standing: blocked by the edge of the low ceiling.
    run(c, world, mkCmd({ moveZ: 1, yaw: YAW_PX }), 90);
    expect(c.pos.x).toBeCloseTo(3 - PLAYER_RADIUS, 2);
    // Crouched: fits (1.05 m).
    run(c, world, mkCmd({ moveZ: 1, yaw: YAW_PX, buttons: BTN.CROUCH }), 80);
    expect(c.crouch).toBe(1);
    expect(c.pos.x).toBeGreaterThan(4);
    expect(c.pos.x).toBeLessThan(8);
    // Releasing crouch under the ceiling keeps the cat crouched.
    run(c, world, mkCmd({ yaw: YAW_PX }), 40);
    expect(c.crouch).toBe(1);
    expect(world.overlapsCylinder(c.pos, PLAYER_RADIUS, PLAYER_CROUCH_HEIGHT)).toBe(false);
    expect(world.overlapsCylinder(c.pos, PLAYER_RADIUS, PLAYER_HEIGHT)).toBe(true);
    // Walking out the other side stands up again.
    run(c, world, mkCmd({ moveZ: 1, yaw: YAW_PX }), 200);
    expect(c.pos.x).toBeGreaterThan(9 + PLAYER_RADIUS);
    expect(c.crouch).toBe(0);
  });

  it('a 1.5 m cat fits a 1.5 m gap', () => {
    const world = buildCollisionWorld(mkMap([floor(), box(3, PLAYER_HEIGHT, -3, 3, 1, 6, 'wood', 0)]));
    const c = mkCore(0, 0, 0);
    run(c, world, mkCmd({ moveZ: 1, yaw: YAW_PX }), 120);
    expect(c.pos.x).toBeGreaterThan(7);
  });

  it('jump pad launches once', () => {
    const world = buildCollisionWorld(mkMap([floor()], { jumpPads: [pad(4, 0, 0, 5, 14, 0)] }));
    const c = mkCore(0, 0, 0);
    let launches = 0;
    let apex = 0;
    let done = false;
    run(c, world, mkCmd({ moveZ: 1, yaw: YAW_PX }), 60, (_, o) => {
      if (o.jumpPad === 0) launches++;
    });
    expect(launches).toBe(1);
    expect(c.onGround).toBe(false);
    expect(c.jumpsUsed).toBe(1);
    run(c, world, mkCmd(), 200, (_, o) => {
      apex = Math.max(apex, c.pos.y);
      if (o.jumpPad === 0) launches++;
      if (c.onGround) done = true;
    });
    expect(launches).toBe(1);
    expect(done).toBe(true);
    expect(apex).toBeGreaterThan((14 * 14) / (2 * GRAVITY) - 0.3);
    expect(apex).toBeLessThan((14 * 14) / (2 * GRAVITY) + 0.3);
  });

  it('standing on a jump pad keeps bouncing', () => {
    const world = buildCollisionWorld(mkMap([floor()], { jumpPads: [pad(0, 0, 0, 0, 10, 0)] }));
    const c = mkCore(0, 0, 0);
    let launches = 0;
    run(c, world, mkCmd(), 400, (_, o) => {
      if (o.jumpPad === 0) launches++;
    });
    expect(launches).toBeGreaterThanOrEqual(5);
    expect(launches).toBeLessThanOrEqual(8);
  });

  it('teleporter moves the player and zeroes horizontal velocity', () => {
    const world = buildCollisionWorld(mkMap([floor()], { teleporters: [tele(4, 0, 0, -20, 0, 12, 90)] }));
    const c = mkCore(0, 0, 0);
    let hits = 0;
    let at = -1;
    run(c, world, mkCmd({ moveZ: 1, yaw: YAW_PX }), 60, (i, o) => {
      if (o.teleporter === 0) {
        hits++;
        at = i;
        expect(c.pos.x).toBe(-20);
        expect(c.pos.z).toBe(12);
        expect(hspeed(c)).toBe(0);
        expect(c.yaw).toBe(YAW_PX);
      }
    });
    expect(hits).toBe(1);
    expect(at).toBeGreaterThan(20);
    expect(c.pos.x).toBeGreaterThan(-20);
    expect(c.pos.z).toBeCloseTo(12, 6);
    expect(c.onGround).toBe(true);
  });

  /** 300 ticks of random input from every spawn. Returns how often the player left the bounds. */
  function soak(map: MapDef, seed: number): number {
    const world = buildCollisionWorld(map);
    const rng = new Rng(seed);
    const b = map.bounds;
    let left = 0;
    for (let s = 0; s < map.spawns.length; s++) {
      const sp = map.spawns[s];
      const c = mkCore(sp.pos[0], sp.pos[1], sp.pos[2]);
      c.maxJumps = s % 2 === 0 ? 2 : 1;
      c.speedMul = s % 3 === 0 ? 1.35 : 1;
      const cmd = mkCmd({ yaw: sp.yaw });
      for (let i = 0; i < 300; i++) {
        if (i % 12 === 0) {
          cmd.moveX = rng.int(3) - 1;
          cmd.moveZ = rng.int(3) - 1;
          cmd.buttons = (rng.chance(0.3) ? BTN.JUMP : 0) | (rng.chance(0.2) ? BTN.CROUCH : 0) | (rng.chance(0.1) ? BTN.WALK : 0);
        }
        cmd.yaw += rng.range(-0.15, 0.15);
        cmd.seq = i;
        tick(c, world, cmd);
        if (!finite(c)) throw new Error(`${map.id}: NaN at tick ${i} from spawn ${s}`);
        const h = PLAYER_HEIGHT + (PLAYER_CROUCH_HEIGHT - PLAYER_HEIGHT) * c.crouch;
        if (world.overlapsCylinder(c.pos, PLAYER_RADIUS, h)) throw new Error(`${map.id}: inside a solid at tick ${i} from spawn ${s}: ${c.pos.x}, ${c.pos.y}, ${c.pos.z}`);
        const inside = c.pos.x >= b.min[0] && c.pos.x <= b.max[0] && c.pos.y >= b.min[1] && c.pos.y <= b.max[1] && c.pos.z >= b.min[2] && c.pos.z <= b.max[2];
        if (!inside || c.pos.y < map.killY) {
          // The sim kills and respawns here.
          left++;
          c.pos.x = sp.pos[0];
          c.pos.y = sp.pos[1];
          c.pos.z = sp.pos[2];
          c.vel.x = c.vel.y = c.vel.z = 0;
        }
      }
    }
    return left;
  }

  it('random walk soak in a walled arena: never leaves the bounds, never NaN, never inside a solid', () => {
    for (const seed of [67, 6767, 676767]) expect(soak(stubArena('soak', 'Soak'), seed)).toBe(0);
  });

  it('random walk soak on every shipped map: never NaN, never inside a solid, never escapes upwards or sideways through walls', () => {
    for (const id of Object.keys(MAPS)) {
      const map = MAPS[id];
      expect(map.spawns.length).toBeGreaterThan(0);
      const left = soak(map, 6767);
      // Open maps (floating islands) may legitimately drop players into the void; walled ones never do.
      const world = buildCollisionWorld(map);
      const b = map.bounds;
      const walled = !world.lineOfSight(v((b.min[0] + b.max[0]) / 2, b.max[1] - 0.5, (b.min[2] + b.max[2]) / 2), v(b.min[0] - 0.5, b.max[1] - 0.5, (b.min[2] + b.max[2]) / 2));
      if (walled && map.hazards.length === 0) expect(left).toBe(0);
    }
  });
});
