/**
 * Kici-Shooter 67 - tests of the weapon state machine and the authoritative simulation.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { SimOptions } from '../src/shared/api';
import {
  ARMOR_ABSORB,
  DANCE67_SECONDS,
  END_SECONDS,
  KILL_HEAL,
  LAGCOMP_TICKS,
  MAX_ARMOR,
  MAX_OVERHEAL,
  MINE_ARM_S,
  MINE_MAX_PER_PLAYER,
  MODE67_DAMAGE_MUL,
  POINTS_HEADSHOT_BONUS,
  POINTS_KILL,
  POINTS_STREAK_BONUS,
  POINTS_TRUE67,
  POWERUP_ZOOMIES_S,
  RESPAWN_SECONDS,
  SPAWN_PROTECT_SECONDS,
  STINK_SLOW_MUL,
  TICK_RATE,
  VOTE_SECONDS,
  WARMUP_SECONDS,
  ZOOMIES_FIRERATE_MUL,
  ZOOMIES_SPEED_MUL,
  secToTicks,
} from '../src/shared/constants';
import { CLASSES, CLASS_IDS, WEAPONS } from '../src/shared/defs';
import { box, defaultTheme, perimeter, pickup, spawn } from '../src/shared/maps/kit';
import { Rng, pitchTo, v3, yawTo } from '../src/shared/math';
import { createPlayerCore, eyePosition, newStepOutput, resetStepOutput, stepPlayer, viewDir } from '../src/shared/player-step';
import { GameSim } from '../src/shared/sim';
import { BTN, EMOTES, KF, PF, PW, SLOT } from '../src/shared/types';
import type { ClassId, Cosmetics, GameEvent, InputCmd, MapDef, PickupKind, PlayerCore, StepOutput, Vec3 } from '../src/shared/types';
import { BURST_GAP_TICKS, SCOPED_SPREAD_MUL, currentSpread, recoilOffset, shotRecoil, stepWeapons } from '../src/shared/weapon-step';

// ---------------------------------------------------------------------------
// Test arena: flat floor, one wall, a row of pickups, one hot zone
// ---------------------------------------------------------------------------

const PICKUP_KINDS: PickupKind[] = ['milk', 'tuna', 'cream', 'kibble', 'armor', 'catnip', 'catnip67', 'chonk', 'tecza'];
const pickupX = (kind: PickupKind): number => -30 + 4 * PICKUP_KINDS.indexOf(kind);
const PICKUP_Z = 30;
const DELAYED_PICKUP_IDX = PICKUP_KINDS.length;
const HAZARD = { x: 32, z: 0 };

const MAP: MapDef = {
  id: 'testowa',
  name: { pl: 'Testowa', en: 'Test' },
  bookTitle: { pl: 'Kici-Shooter testuje', en: 'Kici-Shooter runs the tests' },
  story: { pl: 'To jest podloga. Podloga jest plaska.', en: 'This is a floor. The floor is flat.' },
  moral: { pl: 'Moral: testy przechodza.', en: 'Moral: the tests pass.' },
  theme: defaultTheme(),
  bounds: { min: [-40, -5, -40], max: [40, 30, 40] },
  killY: -10,
  solids: [box(-40, -1, -40, 80, 1, 80, 'paper', 0xfffaf0), box(-12, 0, 20, 8, 4, 1, 'brick', 0xb5523a), ...perimeter([-40, -1, -40], [40, 30, 40])],
  spawns: [spawn(-36, 0, -36, 225), spawn(36, 0, -36, 135), spawn(-36, 0, 36, -45), spawn(36, 0, 36, 45), spawn(-20, 0, -37, 180), spawn(20, 0, 37, 0)],
  pickups: [...PICKUP_KINDS.map((k) => pickup(k, pickupX(k), 0, PICKUP_Z, 5)), pickup('milk', 14, 0, PICKUP_Z, 5, 3)],
  jumpPads: [],
  teleporters: [],
  hazards: [{ min: [28, 0, -4], max: [36, 3, 4], dps: 60, kind: 'hot' }],
  decor: [],
  players: [2, 12],
};

const COSMETICS: Cosmetics = { hat: 'none', skin: 'default', title: '' };
const POOL = ['pokoj', 'kuchnia', 'plac', 'karton', 'kosmos'];

let SEQ = 1;
beforeEach(() => {
  SEQ = 1;
});

function mk(over: Partial<SimOptions> = {}): GameSim {
  return new GameSim({ map: MAP, matchS: 367, fragLimit: 30, seed: 67, mapPool: POOL, noWarmup: true, ...over });
}

function join(sim: GameSim, classId: ClassId = 'psotka', name: string = classId, bot = false): number {
  return sim.addPlayer({ name, classId, cosmetics: COSMETICS, bot, level: 1 });
}

function place(sim: GameSim, id: number, x: number, z: number, yaw = 0, y = 0): void {
  sim.debugTeleport(id, [x, y, z], yaw, 0);
}

/** Sends one command; by default it keeps the current view and the current (or pending) weapon. */
function input(sim: GameSim, id: number, over: Partial<InputCmd> = {}): void {
  const c = sim.getPlayer(id)!.core;
  sim.setInput(id, {
    seq: SEQ++,
    moveX: 0,
    moveZ: 0,
    yaw: c.yaw,
    pitch: c.pitch,
    buttons: 0,
    weapon: c.switchTo >= 0 ? c.switchTo : c.weapon,
    emote: '',
    viewTick: -1,
    ...over,
  });
}

function step(sim: GameSim, n = 1): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < n; i++) {
    sim.step();
    for (const e of sim.drainEvents()) out.push(e);
  }
  return out;
}

function scaleOf(sim: GameSim, id: number): number {
  return sim.debugPlayer(id).scale;
}
function bodyOf(sim: GameSim, id: number): Vec3 {
  const p = sim.getPlayer(id)!.core.pos;
  return { x: p.x, y: p.y + 0.55 * scaleOf(sim, id), z: p.z };
}
function headOf(sim: GameSim, id: number): Vec3 {
  const p = sim.getPlayer(id)!.core.pos;
  return { x: p.x, y: p.y + 1.22 * scaleOf(sim, id), z: p.z };
}
function aim(sim: GameSim, id: number, target: Vec3): { yaw: number; pitch: number } {
  const eye = eyePosition(sim.getPlayer(id)!.core, v3());
  return { yaw: yawTo(eye, target), pitch: pitchTo(eye, target) };
}

/** Pulls the trigger for one tick at `target`, then releases for one tick. Returns the events of both ticks. */
function tap(sim: GameSim, id: number, target: Vec3, extra: Partial<InputCmd> = {}): GameEvent[] {
  const a = aim(sim, id, target);
  input(sim, id, { ...a, ...extra, buttons: BTN.FIRE | (extra.buttons ?? 0) });
  const ev = step(sim);
  input(sim, id, { ...a, ...extra, buttons: (extra.buttons ?? 0) & ~BTN.FIRE });
  for (const e of step(sim)) ev.push(e);
  return ev;
}

/** Switches to a slot and waits until the weapon is drawn. */
function draw(sim: GameSim, id: number, slot: number): void {
  for (let i = 0; i < 80; i++) {
    const c = sim.getPlayer(id)!.core;
    if (c.weapon === slot && c.switchTo < 0) return;
    input(sim, id, { weapon: slot });
    step(sim);
  }
  throw new Error(`could not draw slot ${slot}`);
}

function ofType<T extends GameEvent['t']>(ev: GameEvent[], t: T): Extract<GameEvent, { t: T }>[] {
  return ev.filter((e) => e.t === t) as Extract<GameEvent, { t: T }>[];
}

function weaken(sim: GameSim, id: number, hp = 1): void {
  const p = sim.debugPlayer(id);
  p.hp = hp;
  p.armor = 0;
  p.spawnProtT = 0;
}

/** Shooter at (5, 0, 0) looking down -Z and a victim 10 m in front. */
function duel(shooterClass: ClassId = 'psotka', victimClass: ClassId = 'psotka', dist = 10, over: Partial<SimOptions> = {}): { sim: GameSim; a: number; b: number } {
  const sim = mk(over);
  const a = join(sim, shooterClass, 'A');
  const b = join(sim, victimClass, 'B');
  place(sim, a, 5, 0);
  place(sim, b, 5, -dist, Math.PI);
  sim.drainEvents();
  return { sim, a, b };
}

function heldCmd(core: PlayerCore, buttons: number, seq: number, weapon = core.weapon): InputCmd {
  return { seq, moveX: 0, moveZ: 0, yaw: core.yaw, pitch: core.pitch, buttons, weapon, emote: '', viewTick: -1 };
}

/** Runs stepWeapons the way stepPlayer does (fresh output, lastButtons bookkeeping). */
function wstep(core: PlayerCore, out: StepOutput, buttons: number, seq: number, weapon = core.switchTo >= 0 ? core.switchTo : core.weapon): StepOutput {
  resetStepOutput(out);
  stepWeapons(core, heldCmd(core, buttons, seq, weapon), out);
  core.lastButtons = buttons;
  return out;
}

const angleBetween = (a: Vec3, b: Vec3): number => Math.acos(Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z));

// ---------------------------------------------------------------------------
// Weapon state machine (pure)
// ---------------------------------------------------------------------------

describe('weapon-step', () => {
  it('creates a full loadout per class', () => {
    for (const id of CLASS_IDS) {
      const cls = CLASSES[id];
      const c = createPlayerCore(id);
      expect(c.weapons).toEqual([cls.loadout[0], cls.loadout[1], cls.loadout[2], 'sledz', 'kupa', '']);
      expect(c.ammo[SLOT.PRIMARY]).toBe(WEAPONS[cls.loadout[0]].clip);
      expect(c.reserve[SLOT.PRIMARY]).toBe(WEAPONS[cls.loadout[0]].reserve);
      expect(c.ammo[SLOT.SIDEARM]).toBe(WEAPONS[cls.loadout[1]].clip);
      expect(c.ammo[SLOT.FISH]).toBe(cls.fish);
      expect(c.ammo[SLOT.MINE]).toBe(cls.mines);
      expect(c.speedMul).toBe(cls.speed);
      expect(c.maxJumps).toBe(cls.maxJumps);
      expect(c.switchTo).toBe(-1);
      expect(c.weapon).toBe(0);
    }
  });

  it('a click in full sprint: exactly one shot (or burst) as soon as the gun is up, none later on its own', () => {
    const sim = mk();
    for (const cls of CLASS_IDS) {
      if (cls === 'babel') continue; // the yarn minigun has to spin up first
      for (const click of [1, 5]) {
        const core = createPlayerCore(cls);
        core.pos = { x: 5, y: 0, z: 30 };
        const out = newStepOutput();
        const shots: number[] = [];
        for (let t = 0; t < 160; t++) {
          const fire = t >= 40 && t < 40 + click ? BTN.FIRE : 0;
          resetStepOutput(out);
          stepPlayer(core, { seq: t, moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: (t < 110 ? BTN.SPRINT : 0) | fire, weapon: 0, emote: '', viewTick: -1 }, sim.world, out);
          for (let i = 0; i < out.fires.length; i++) shots.push(t);
          if (t === 39 || t === 80) expect(core.sprint).toBe(true); // and the held sprint goes on after it
        }
        expect(shots.length).toBe(WEAPONS[CLASSES[cls].loadout[0]].burst);
        expect(shots[0]).toBeLessThan(53);
        expect(shots[shots.length - 1]).toBeLessThan(65);
      }
    }
  });

  it('spray pattern is deterministic: same seq -> same directions, and it climbs', () => {
    const run = (seqBase: number): Vec3[] => {
      const core = createPlayerCore('psotka');
      const out = newStepOutput();
      const dirs: Vec3[] = [];
      for (let t = 0; t < 60; t++) {
        wstep(core, out, BTN.FIRE, seqBase + t);
        for (const f of out.fires) dirs.push(f.dirs[0]);
      }
      return dirs;
    };
    const a = run(100);
    const b = run(100);
    const c = run(5000);
    expect(a.length).toBe(10); // 600 rpm = one shot every 6 ticks
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    // first shot goes (almost) exactly where the cat looks, later shots climb with the pattern
    const fwd = viewDir(0, 0);
    expect(angleBetween(a[0], fwd)).toBeLessThan(WEAPONS.miauk47.spreadBase + 1e-9);
    expect(a[9].y).toBeGreaterThan(a[3].y);
    expect(a[3].y).toBeGreaterThan(a[0].y + 0.01);
    for (const d of a) expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 9);
  });

  it('recoilOffset follows the pattern and jitters deterministically past its end', () => {
    const def = WEAPONS.psikacze;
    const n = def.recoilPattern.length;
    expect(recoilOffset(def, 3, 1)).toEqual(def.recoilPattern[3]);
    const past1 = recoilOffset(def, n + 4, 777);
    const past2 = recoilOffset(def, n + 4, 777);
    const past3 = recoilOffset(def, n + 4, 778);
    expect(past1).toEqual(past2);
    expect(past1).not.toEqual(past3);
    expect(Math.abs(past1[0] - def.recoilPattern[n - 1][0])).toBeLessThan(0.01);
    // bullets use the pattern relative to its first entry: the first shot is always dead on
    for (const w of Object.values(WEAPONS)) expect(shotRecoil(w, 0, 5)).toEqual([0, 0]);
    expect(shotRecoil(WEAPONS.laser, 3, 5)).toEqual([0, 0]);
  });

  it('spray index recovers linearly after the trigger is released', () => {
    const core = createPlayerCore('psotka');
    const out = newStepOutput();
    for (let t = 0; t < 30; t++) wstep(core, out, BTN.FIRE, t);
    expect(core.shots).toBe(5);
    const hold = Math.ceil(6 * 1.5);
    const rec = secToTicks(WEAPONS.miauk47.recoilRecoverS);
    // the 5th shot left on call 24 (sinceShot = 0); calls 25..29 already counted 5 ticks
    for (let t = 0; t < hold - 5; t++) wstep(core, out, 0, 100 + t);
    expect(core.shots).toBe(5);
    for (let t = 0; t < Math.floor(rec / 2); t++) wstep(core, out, 0, 200 + t);
    expect(core.shots).toBeCloseTo(5 * (1 - Math.floor(rec / 2) / rec), 6);
    for (let t = 0; t < rec; t++) wstep(core, out, 0, 300 + t);
    expect(core.shots).toBe(0);
  });

  it('spread grows with movement, air time and spray; crouching and scoping shrink it', () => {
    const core = createPlayerCore('psotka');
    const def = WEAPONS.miauk47;
    expect(currentSpread(core)).toBeCloseTo(def.spreadBase, 12);
    core.vel.x = 100;
    expect(currentSpread(core)).toBeCloseTo(def.spreadBase + def.spreadMove, 12);
    core.onGround = false;
    expect(currentSpread(core)).toBeCloseTo(def.spreadBase + def.spreadMove + def.spreadAir, 12);
    core.onGround = true;
    core.vel.x = 0;
    core.shots = 4;
    expect(currentSpread(core)).toBeCloseTo(def.spreadBase + 4 * def.spreadPerShot, 12);
    core.shots = 1000;
    expect(currentSpread(core)).toBeCloseTo(def.spreadBase + def.spreadMax, 12);
    core.crouch = 1;
    expect(currentSpread(core)).toBeCloseTo((def.spreadBase + def.spreadMax) * def.spreadCrouchMul, 12);

    const sniper = createPlayerCore('wasik');
    expect(currentSpread(sniper)).toBeCloseTo(WEAPONS.laser.spreadBase, 12);
    sniper.zoom = true;
    expect(currentSpread(sniper)).toBeCloseTo(WEAPONS.laser.spreadBase * SCOPED_SPREAD_MUL, 12);
  });

  it('scoped laser shots are accurate, hip fire is not', () => {
    const worst = (buttons: number): number => {
      let max = 0;
      for (let s = 0; s < 40; s++) {
        const core = createPlayerCore('wasik');
        const out = wstep(core, newStepOutput(), buttons, 1000 + s * 7);
        expect(out.fires.length).toBe(1);
        expect(core.zoom).toBe((buttons & BTN.ALT) !== 0);
        max = Math.max(max, angleBetween(out.fires[0].dirs[0], viewDir(0, 0)));
      }
      return max;
    };
    const scoped = worst(BTN.FIRE | BTN.ALT);
    const hip = worst(BTN.FIRE);
    expect(scoped).toBeLessThanOrEqual(WEAPONS.laser.spreadBase * SCOPED_SPREAD_MUL + 1e-9);
    expect(scoped).toBeLessThan(0.001);
    expect(hip).toBeGreaterThan(0.02);
    expect(hip).toBeLessThanOrEqual(WEAPONS.laser.spreadBase + 1e-9);
  });

  it('reloads on the key, dry fires on an empty clip and auto reloads', () => {
    const core = createPlayerCore('psotka');
    const out = newStepOutput();
    const def = WEAPONS.miauk47;
    const reloadTicks = secToTicks(def.reloadS);

    // full clip: the reload key does nothing
    wstep(core, out, BTN.RELOAD, 1);
    expect(out.reloadStarted).toBe(false);
    wstep(core, out, 0, 2);

    // manual reload with a partly used clip
    core.ammo[0] = 11;
    wstep(core, out, BTN.RELOAD, 3);
    expect(out.reloadStarted).toBe(true);
    expect(core.reloadT).toBe(reloadTicks);
    // no shooting while reloading
    for (let t = 0; t < reloadTicks - 1; t++) {
      wstep(core, out, BTN.FIRE, 10 + t);
      expect(out.fires.length).toBe(0);
      expect(out.reloadDone).toBe(false);
    }
    wstep(core, out, 0, 500);
    expect(out.reloadDone).toBe(true);
    expect(core.ammo[0]).toBe(def.clip);
    expect(core.reserve[0]).toBe(def.reserve - (def.clip - 11));

    // last round, then a click on the empty clip: dry fire + automatic reload
    core.ammo[0] = 1;
    wstep(core, out, BTN.FIRE, 600);
    expect(out.fires.length).toBe(1);
    expect(core.ammo[0]).toBe(0);
    wstep(core, out, 0, 601);
    expect(out.dryFire).toBe(false);
    wstep(core, out, BTN.FIRE, 602);
    expect(out.dryFire).toBe(true);
    expect(out.reloadStarted).toBe(true);
    expect(out.fires.length).toBe(0);
    // holding the trigger does not repeat the dry click
    wstep(core, out, BTN.FIRE, 603);
    expect(out.dryFire).toBe(false);
    for (let t = 0; t < reloadTicks; t++) wstep(core, out, 0, 700 + t);
    expect(core.ammo[0]).toBe(def.clip);

    // nothing left at all: every click is a dry click, no reload
    core.ammo[0] = 0;
    core.reserve[0] = 0;
    wstep(core, out, BTN.FIRE, 900);
    expect(out.dryFire).toBe(true);
    expect(out.reloadStarted).toBe(false);
    wstep(core, out, 0, 901);
    wstep(core, out, BTN.FIRE, 902);
    expect(out.dryFire).toBe(true);

    // a partial reserve only fills what it has
    core.reserve[0] = 7;
    wstep(core, out, 0, 903);
    wstep(core, out, BTN.RELOAD, 904);
    expect(out.reloadStarted).toBe(true);
    for (let t = 0; t < reloadTicks; t++) wstep(core, out, 0, 1000 + t);
    expect(core.ammo[0]).toBe(7);
    expect(core.reserve[0]).toBe(0);
  });

  it('holding fire on an automatic weapon reloads by itself when the clip runs dry', () => {
    const core = createPlayerCore('psotka');
    const out = newStepOutput();
    core.ammo[0] = 2;
    let shots = 0;
    let started = 0;
    let dry = 0;
    for (let t = 0; t < 40; t++) {
      wstep(core, out, BTN.FIRE, t);
      shots += out.fires.length;
      if (out.reloadStarted) started++;
      if (out.dryFire) dry++;
    }
    expect(shots).toBe(2);
    expect(started).toBe(1);
    expect(dry).toBe(0);
    expect(core.reloadT).toBeGreaterThan(0);
  });

  it('weapon switching takes the draw time of the new weapon and blocks firing', () => {
    const core = createPlayerCore('psotka');
    const out = newStepOutput();
    const drawTicks = secToTicks(WEAPONS.psik.drawS);
    core.ammo[0] = 10;
    wstep(core, out, BTN.RELOAD, 1); // start a reload that the switch must cancel
    expect(core.reloadT).toBeGreaterThan(0);
    wstep(core, out, BTN.FIRE, 2, SLOT.SIDEARM);
    expect(out.switched).toBe(true);
    expect(core.switchTo).toBe(SLOT.SIDEARM);
    expect(core.switchT).toBe(drawTicks);
    expect(core.reloadT).toBe(0);
    expect(core.weapon).toBe(SLOT.PRIMARY);
    for (let t = 1; t < drawTicks; t++) {
      wstep(core, out, t % 2 ? 0 : BTN.FIRE, 10 + t, SLOT.SIDEARM);
      expect(out.fires.length).toBe(0);
      expect(out.switched).toBe(false);
      expect(core.weapon).toBe(SLOT.PRIMARY);
    }
    core.lastButtons = 0;
    wstep(core, out, BTN.FIRE, 99, SLOT.SIDEARM);
    expect(core.weapon).toBe(SLOT.SIDEARM);
    expect(core.switchTo).toBe(-1);
    expect(out.fires.length).toBe(1);
    expect(out.fires[0].weapon).toBe('psik');
    expect(core.ammo[0]).toBe(10); // the cancelled reload did not complete

    // empty fish slot / empty super slot cannot be selected
    core.ammo[SLOT.FISH] = 0;
    wstep(core, out, 0, 200, SLOT.FISH);
    expect(out.switched).toBe(false);
    wstep(core, out, 0, 201, SLOT.SUPER);
    expect(out.switched).toBe(false);
    wstep(core, out, 0, 202, 17);
    expect(out.switched).toBe(false);
    // melee always can
    wstep(core, out, 0, 203, SLOT.MELEE);
    expect(out.switched).toBe(true);
    expect(core.switchT).toBe(secToTicks(WEAPONS.ogorek.drawS));
  });

  it('semi-auto weapons need a new trigger pull for every shot', () => {
    const core = createPlayerCore('psotka');
    core.weapon = SLOT.SIDEARM;
    const out = newStepOutput();
    let shots = 0;
    for (let t = 0; t < 120; t++) shots += wstep(core, out, BTN.FIRE, t).fires.length;
    expect(shots).toBe(1);
    wstep(core, out, 0, 500);
    shots = 0;
    for (let t = 0; t < 60; t++) shots += wstep(core, out, t % 20 === 0 ? BTN.FIRE : 0, 600 + t).fires.length;
    expect(shots).toBe(3);
    expect(core.ammo[SLOT.SIDEARM]).toBe(WEAPONS.psik.clip - 4);
  });

  it('semi-auto clicks slightly too early are buffered, far too early are dropped', () => {
    const interval = Math.round((TICK_RATE * 60) / WEAPONS.psik.rpm);
    const run = (clickAt: number): number => {
      const core = createPlayerCore('psotka');
      core.weapon = SLOT.SIDEARM;
      const out = newStepOutput();
      let shots = 0;
      for (let t = 0; t < 40; t++) shots += wstep(core, out, t === 0 || t === clickAt ? BTN.FIRE : 0, t).fires.length;
      return shots;
    };
    expect(run(interval - 2)).toBe(2);
    expect(run(1 + 1)).toBe(1);
    expect(run(interval)).toBe(2);
  });

  it('the minigun has to spin up before it fires; ALT pre-spins it', () => {
    const def = WEAPONS.klebkomiot;
    const spinTicks = Math.round(def.spinUpS * TICK_RATE);
    const core = createPlayerCore('babel');
    const out = newStepOutput();
    let first = -1;
    for (let t = 1; t <= 80 && first < 0; t++) if (wstep(core, out, BTN.FIRE, t).fires.length > 0) first = t;
    expect(first).toBe(spinTicks);
    expect(core.spin).toBe(1);
    // released: spins down over 0.5 s
    for (let t = 0; t < 15; t++) wstep(core, out, 0, 100 + t);
    expect(core.spin).toBeGreaterThan(0);
    expect(core.spin).toBeLessThan(1);
    for (let t = 0; t < 20; t++) wstep(core, out, 0, 200 + t);
    expect(core.spin).toBe(0);
    // pre-spin with ALT, then FIRE shoots on the very first tick
    for (let t = 0; t < spinTicks; t++) expect(wstep(core, out, BTN.ALT, 300 + t).fires.length).toBe(0);
    expect(core.spin).toBe(1);
    expect(wstep(core, out, BTN.ALT | BTN.FIRE, 400).fires.length).toBe(1);
  });

  it('burst weapons fire their whole burst per pull with the rpm delay between bursts', () => {
    const def = WEAPONS.drapaki;
    const interval = Math.round((TICK_RATE * 60) / def.rpm);
    const core = createPlayerCore('cien');
    const out = newStepOutput();
    const at: number[] = [];
    for (let t = 0; t < 80; t++) if (wstep(core, out, t === 0 ? BTN.FIRE : 0, t).fires.length > 0) at.push(t);
    expect(at).toEqual([0, BURST_GAP_TICKS, 2 * BURST_GAP_TICKS]);
    expect(core.ammo[0]).toBe(def.clip - 3);

    // held: burst after burst
    const held = createPlayerCore('cien');
    const at2: number[] = [];
    for (let t = 0; t < 2 * BURST_GAP_TICKS + interval + 1; t++) if (wstep(held, out, BTN.FIRE, t).fires.length > 0) at2.push(t);
    expect(at2).toEqual([0, BURST_GAP_TICKS, 2 * BURST_GAP_TICKS, 2 * BURST_GAP_TICKS + interval]);
  });

  it('shotgun fires one intent with all pellets inside the spread cone', () => {
    const core = createPlayerCore('babcia');
    const out = wstep(core, newStepOutput(), BTN.FIRE, 42);
    expect(out.fires.length).toBe(1);
    const dirs = out.fires[0].dirs;
    expect(dirs.length).toBe(WEAPONS.kapciomiot.pellets);
    const fwd = viewDir(0, 0);
    let spreadSeen = 0;
    for (const d of dirs) {
      const a = angleBetween(d, fwd);
      expect(a).toBeLessThanOrEqual(WEAPONS.kapciomiot.spreadBase + 1e-9);
      spreadSeen = Math.max(spreadSeen, a);
    }
    expect(spreadSeen).toBeGreaterThan(WEAPONS.kapciomiot.spreadBase * 0.4);
    expect(new Set(dirs.map((d) => d.x.toFixed(6))).size).toBe(dirs.length);
  });

  it('zoomies fire rate bonus shortens the shot interval', () => {
    const count = (mul: number): number => {
      const core = createPlayerCore('psotka');
      core.fireRateMul = mul;
      const out = newStepOutput();
      let n = 0;
      for (let t = 0; t < 60; t++) n += wstep(core, out, BTN.FIRE, t).fires.length;
      return n;
    };
    expect(count(1)).toBe(10);
    expect(count(ZOOMIES_FIRERATE_MUL)).toBe(12);
  });

  it('throwing the last herring puts the primary back and ignores the stale slot wish', () => {
    const core = createPlayerCore('zmyk'); // one herring
    const out = newStepOutput();
    wstep(core, out, 0, 1, SLOT.FISH);
    for (let t = 0; t < secToTicks(WEAPONS.sledz.drawS); t++) wstep(core, out, 0, 2 + t, SLOT.FISH);
    expect(core.weapon).toBe(SLOT.FISH);
    wstep(core, out, BTN.FIRE, 50, SLOT.FISH);
    expect(out.fires.length).toBe(1);
    expect(out.fires[0].weapon).toBe('sledz');
    expect(core.ammo[SLOT.FISH]).toBe(0);
    expect(core.switchTo).toBe(SLOT.PRIMARY);
    expect(out.switched).toBe(true);
    for (let t = 0; t < 60; t++) wstep(core, out, 0, 60 + t, SLOT.FISH);
    expect(core.weapon).toBe(SLOT.PRIMARY);
    // a kibble bag later: still no surprise switch while the client keeps sending the old wish
    core.ammo[SLOT.FISH] = 1;
    wstep(core, out, 0, 200, SLOT.FISH);
    expect(out.switched).toBe(false);
    // the player picks another slot and then the fish again: works
    wstep(core, out, 0, 201, SLOT.PRIMARY);
    wstep(core, out, 0, 202, SLOT.FISH);
    expect(out.switched).toBe(true);
    expect(core.switchTo).toBe(SLOT.FISH);
  });

  it('poop mines can only be placed while standing on the ground', () => {
    const core = createPlayerCore('psotka');
    core.weapon = SLOT.MINE;
    const out = newStepOutput();
    core.onGround = false;
    expect(wstep(core, out, BTN.FIRE, 1).fires.length).toBe(0);
    wstep(core, out, 0, 2);
    core.onGround = true;
    expect(wstep(core, out, BTN.FIRE, 3).fires.length).toBe(1);
    expect(core.ammo[SLOT.MINE]).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Hitscan damage
// ---------------------------------------------------------------------------

describe('sim: shooting', () => {
  it('body shot: damage, armor absorption, hit + shot events', () => {
    const { sim, a, b } = duel();
    const ev = tap(sim, a, bodyOf(sim, b));
    const def = WEAPONS.miauk47;
    const absorbed = def.damage * (1 - def.armorPen) * ARMOR_ABSORB;
    const v = sim.getPlayer(b)!;
    expect(v.armor).toBeCloseTo(CLASSES.psotka.armor - absorbed, 9);
    expect(v.hp).toBeCloseTo(100 - (def.damage - absorbed), 9);
    const shots = ofType(ev, 'shot');
    expect(shots.length).toBe(1);
    expect(shots[0].by).toBe(a);
    expect(shots[0].w).toBe('miauk47');
    expect(shots[0].e.length).toBe(1);
    expect(shots[0].e[0][2]).toBeCloseTo(-10 + 0.36, 1);
    const hits = ofType(ev, 'hit');
    expect(hits.length).toBe(1);
    expect(hits[0]).toMatchObject({ by: a, on: b, head: false, armor: true, dmg: Math.round(def.damage - absorbed) });
    expect(sim.getPlayer(a)!.core.ammo[0]).toBe(def.clip - 1);
    expect(sim.result(a).you!.damage).toBe(Math.round(def.damage - absorbed));
  });

  it('headshot multiplies the damage', () => {
    const { sim, a, b } = duel();
    const ev = tap(sim, a, headOf(sim, b));
    const def = WEAPONS.miauk47;
    const dmg = def.damage * def.headMul;
    const absorbed = dmg * (1 - def.armorPen) * ARMOR_ABSORB;
    expect(sim.getPlayer(b)!.hp).toBeCloseTo(100 - (dmg - absorbed), 9);
    expect(sim.getPlayer(b)!.armor).toBeCloseTo(25 - absorbed, 9);
    expect(ofType(ev, 'hit')[0].head).toBe(true);
  });

  it('armor only lasts as long as there is armor; armor piercing weapons ignore it', () => {
    const { sim, a, b } = duel();
    sim.debugPlayer(b).armor = 1;
    tap(sim, a, bodyOf(sim, b));
    expect(sim.getPlayer(b)!.armor).toBe(0);
    expect(sim.getPlayer(b)!.hp).toBeCloseTo(100 - (WEAPONS.miauk47.damage - 1), 9);

    // cucumber: armorPen 1
    const m = duel('psotka', 'babel', 1.5);
    draw(m.sim, m.a, SLOT.MELEE);
    const ev = tap(m.sim, m.a, bodyOf(m.sim, m.b));
    expect(ofType(ev, 'hit')[0].armor).toBe(false);
    expect(m.sim.getPlayer(m.b)!.armor).toBe(CLASSES.babel.armor);
    expect(m.sim.getPlayer(m.b)!.hp).toBeCloseTo(CLASSES.babel.hp - WEAPONS.ogorek.damage, 9);
  });

  it('damage falls off with distance', () => {
    const sim = mk();
    const a = join(sim, 'psotka', 'A');
    const b = join(sim, 'zmyk', 'B'); // no armor
    place(sim, a, 5, 30);
    place(sim, b, 5, -20);
    tap(sim, a, bodyOf(sim, b));
    const def = WEAPONS.miauk47;
    // the ray hits the front of the body capsule
    const dist = 50 - 0.36 * CLASSES.zmyk.scale;
    const f = 1 + ((def.minFalloff - 1) * (dist - def.falloffStart)) / (def.falloffEnd - def.falloffStart);
    expect(f).toBeLessThan(0.9);
    expect(sim.getPlayer(b)!.hp).toBeCloseTo(CLASSES.zmyk.hp - def.damage * f, 1);
  });

  it('walls stop bullets and produce impact events', () => {
    const sim = mk();
    const a = join(sim, 'psotka', 'A');
    const b = join(sim, 'psotka', 'B');
    place(sim, a, -8, 15); // wall spans x -12..-4 at z 20..21
    place(sim, b, -8, 25);
    const ev = tap(sim, a, bodyOf(sim, b));
    expect(sim.getPlayer(b)!.hp).toBe(100);
    expect(ofType(ev, 'hit').length).toBe(0);
    const imp = ofType(ev, 'impact');
    expect(imp.length).toBe(1);
    expect(imp[0].pos[2]).toBeCloseTo(20, 1);
    expect(imp[0].n).toEqual([0, 0, -1]);
    expect(ofType(ev, 'shot')[0].e[0][2]).toBeCloseTo(20, 1);
  });

  it('shotgun pellets aggregate into one hit event per victim', () => {
    const { sim, a, b } = duel('babcia', 'babel', 3);
    const ev = tap(sim, a, bodyOf(sim, b));
    const shots = ofType(ev, 'shot');
    expect(shots.length).toBe(1);
    expect(shots[0].e.length).toBe(WEAPONS.kapciomiot.pellets);
    const hits = ofType(ev, 'hit');
    expect(hits.length).toBe(1);
    expect(hits[0].on).toBe(b);
    const def = WEAPONS.kapciomiot;
    const v = sim.getPlayer(b)!;
    const lost = CLASSES.babel.hp - v.hp + (CLASSES.babel.armor - v.armor);
    // all 9 pellets land on a big cat 3 m away (some may clip the head)
    expect(lost).toBeGreaterThanOrEqual(def.damage * def.pellets - 1e-6);
    expect(lost).toBeLessThanOrEqual(def.damage * def.pellets * def.headMul + 1e-6);
    expect(hits[0].dmg).toBe(Math.round(CLASSES.babel.hp - v.hp));
    expect(ofType(ev, 'impact').length).toBe(0);
  });

  it('shotgun into the wall: at most 3 impact events per shot', () => {
    const sim = mk();
    const a = join(sim, 'babcia', 'A');
    place(sim, a, -8, 15);
    const ev = tap(sim, a, { x: -8, y: 1, z: 20 });
    expect(ofType(ev, 'shot')[0].e.length).toBe(9);
    expect(ofType(ev, 'impact').length).toBe(3);
  });

  it('scoped laser headshot kills across the map, a body shot does not', () => {
    const sim = mk();
    const a = join(sim, 'wasik', 'A');
    const b = join(sim, 'psotka', 'B');
    const c = join(sim, 'psotka', 'C');
    place(sim, a, 5, 35);
    place(sim, b, 5, -34);
    place(sim, c, 12, -34);
    let ev = tap(sim, a, bodyOf(sim, c), { buttons: BTN.ALT });
    const def = WEAPONS.laser;
    const absorbed = def.damage * (1 - def.armorPen) * ARMOR_ABSORB;
    expect(sim.getPlayer(c)!.hp).toBeCloseTo(100 - def.damage + absorbed, 6);
    expect(sim.getPlayer(a)!.flags & PF.ZOOM).toBe(PF.ZOOM);
    // semi-auto sniper: wait for the next shot
    for (let i = 0; i < 90; i++) {
      input(sim, a, { buttons: BTN.ALT });
      step(sim);
    }
    ev = tap(sim, a, headOf(sim, b), { buttons: BTN.ALT });
    const kills = ofType(ev, 'kill');
    expect(kills.length).toBe(1);
    expect(kills[0]).toMatchObject({ by: a, on: b, cause: 'laser' });
    expect(kills[0].flags & KF.HEADSHOT).toBe(KF.HEADSHOT);
    expect(kills[0].flags & KF.LONGSHOT).toBe(KF.LONGSHOT);
    expect(kills[0].dist).toBeGreaterThan(60);
    expect(sim.getPlayer(b)!.alive).toBe(false);
  });

  it('mode67 multiplies damage dealt, chonk halves damage taken', () => {
    const { sim, a, b } = duel('psotka', 'zmyk');
    sim.debugPlayer(a).mode67T = 600;
    tap(sim, a, bodyOf(sim, b));
    expect(sim.getPlayer(b)!.hp).toBeCloseTo(CLASSES.zmyk.hp - WEAPONS.miauk47.damage * MODE67_DAMAGE_MUL, 9);
    expect(sim.getPlayer(a)!.pw & PW.MODE67).toBe(PW.MODE67);

    const d2 = duel('psotka', 'zmyk');
    d2.sim.debugPlayer(d2.b).chonkT = 600;
    tap(d2.sim, d2.a, bodyOf(d2.sim, d2.b));
    expect(d2.sim.getPlayer(d2.b)!.hp).toBeCloseTo(CLASSES.zmyk.hp - WEAPONS.miauk47.damage * 0.5, 9);
    expect(d2.sim.getPlayer(d2.b)!.pw & PW.CHONK).toBe(PW.CHONK);
  });

  it('a repeated command keeps the trigger held but never repeats an emote', () => {
    const { sim, a, b } = duel('psotka', 'babel');
    const t = aim(sim, a, bodyOf(sim, b));
    input(sim, a, { ...t, buttons: BTN.FIRE });
    const ev = step(sim, 31); // no further setInput: the command repeats
    expect(ofType(ev, 'shot').length).toBe(6);

    const s2 = mk();
    const p = join(s2, 'psotka');
    place(s2, p, 0, 0);
    input(s2, p, { emote: 'happy' });
    const ev2 = step(s2, 400);
    expect(ofType(ev2, 'emote').length).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Melee
// ---------------------------------------------------------------------------

describe('sim: cucumber', () => {
  it('hits from the front for normal damage and needs range, cone and line of sight', () => {
    const { sim, a, b } = duel('psotka', 'babel', 1.5);
    draw(sim, a, SLOT.MELEE);
    let ev = tap(sim, a, bodyOf(sim, b));
    expect(ofType(ev, 'shot')[0].w).toBe('ogorek');
    expect(ofType(ev, 'hit')[0]).toMatchObject({ by: a, on: b, dmg: WEAPONS.ogorek.damage });
    // out of reach
    place(sim, b, 5, -4, Math.PI);
    for (let i = 0; i < 40; i++) step(sim);
    ev = tap(sim, a, bodyOf(sim, b));
    expect(ofType(ev, 'shot').length).toBe(1);
    expect(ofType(ev, 'hit').length).toBe(0);
    // in reach but behind the attacker
    place(sim, b, 5, 1.2, 0);
    for (let i = 0; i < 40; i++) step(sim);
    ev = tap(sim, a, { x: 5, y: 1, z: -5 });
    expect(ofType(ev, 'hit').length).toBe(0);
  });

  it('backstab deals triple damage and flags the kill', () => {
    // victim looks down -Z, attacker stands behind it at +Z
    const { sim, a, b } = duel('psotka', 'psotka', 1.5);
    place(sim, b, 5, -1.5, 0);
    draw(sim, a, SLOT.MELEE);
    const ev = tap(sim, a, bodyOf(sim, b));
    const kill = ofType(ev, 'kill')[0];
    expect(kill).toMatchObject({ by: a, on: b, cause: 'ogorek' });
    expect(kill.flags & KF.BACKSTAB).toBe(KF.BACKSTAB);
    expect(sim.result(a).you!.meleeKills).toBe(1);

    // a big cat survives a normal cat's backstab ...
    const d2 = duel('psotka', 'babel', 1.5);
    place(d2.sim, d2.b, 5, -1.5, 0);
    draw(d2.sim, d2.a, SLOT.MELEE);
    tap(d2.sim, d2.a, bodyOf(d2.sim, d2.b));
    expect(d2.sim.getPlayer(d2.b)!.hp).toBeCloseTo(CLASSES.babel.hp - 3 * WEAPONS.ogorek.damage, 9);

    // ... but not the ninja's
    const d3 = duel('cien', 'babel', 1.5);
    place(d3.sim, d3.b, 5, -1.5, 0);
    draw(d3.sim, d3.a, SLOT.MELEE);
    const ev3 = tap(d3.sim, d3.a, bodyOf(d3.sim, d3.b));
    expect(ofType(ev3, 'kill')[0].flags & KF.BACKSTAB).toBe(KF.BACKSTAB);
    expect(ofType(ev3, 'hit')[0].dmg).toBe(CLASSES.babel.hp);
  });
});

// ---------------------------------------------------------------------------
// Projectiles, herrings, mines
// ---------------------------------------------------------------------------

describe('sim: explosive fish', () => {
  it('thrown herring bounces, explodes on its fuse, hurts and knocks back', () => {
    const sim = mk();
    const a = join(sim, 'psotka', 'A');
    const b = join(sim, 'babel', 'B');
    const c = join(sim, 'psotka', 'C');
    place(sim, a, 5, 0);
    draw(sim, a, SLOT.FISH);
    // lob it at the floor a few metres ahead
    input(sim, a, { pitch: -0.5, buttons: BTN.FIRE });
    let ev = step(sim);
    expect(ofType(ev, 'shot')[0].w).toBe('sledz');
    expect(sim.getPlayer(a)!.core.ammo[SLOT.FISH]).toBe(CLASSES.psotka.fish - 1);
    expect(sim.entsNet().filter((e) => e.k === 'sledz').length).toBe(1);
    input(sim, a, { pitch: -0.5 });

    let boom: Extract<GameEvent, { t: 'explode' }> | undefined;
    let bounced = false;
    let lastVy = 0;
    let ticks = 0;
    let fishPos: number[] = [0, 0, 0];
    while (!boom && ticks < 200) {
      const fish = sim.entsNet().find((e) => e.k === 'sledz');
      if (fish) {
        fishPos = fish.pos;
        if (lastVy < 0 && fish.vel[1] > 0) bounced = true;
        lastVy = fish.vel[1];
        // park the victims right next to where the herring is about to go off
        if (fish.age === secToTicks(WEAPONS.sledz.projectile!.fuseS) - 1) {
          place(sim, b, fishPos[0] + 2, fishPos[2], 0);
          place(sim, c, fishPos[0], fishPos[2] + 30 > 38 ? fishPos[2] - 30 : fishPos[2] + 30, 0);
        }
      }
      ev = step(sim);
      boom = ofType(ev, 'explode')[0];
      ticks++;
    }
    expect(boom).toBeDefined();
    expect(bounced).toBe(true);
    // the fuse counts flight ticks and the herring already flew during the tick it was thrown
    expect(ticks).toBe(secToTicks(WEAPONS.sledz.projectile!.fuseS) - 1);
    expect(boom!.kind).toBe('fish');
    expect(boom!.by).toBe(a);
    expect(boom!.r).toBe(WEAPONS.sledz.projectile!.splashRadius);
    const hit = ofType(ev, 'hit').find((h) => h.on === b)!;
    expect(hit.by).toBe(a);
    expect(hit.dmg).toBeGreaterThan(20);
    const vb = sim.getPlayer(b)!;
    expect(vb.hp).toBeLessThan(CLASSES.babel.hp);
    // knocked away from the blast (+x) and up
    expect(vb.core.vel.x).toBeGreaterThan(1);
    expect(vb.core.vel.y).toBeGreaterThan(0.5);
    expect(vb.core.onGround).toBe(false);
    // far away cat: untouched
    expect(sim.getPlayer(c)!.hp).toBe(100);
    expect(sim.getPlayer(c)!.core.vel.x).toBe(0);
    expect(sim.entsNet().filter((e) => e.k === 'sledz').length).toBe(0);
    step(sim, 30);
    expect(vb.core.pos.x).toBeGreaterThan(fishPos[0] + 2.2);
  });

  it('herring explosion: full splash formula at a known distance, self damage is reduced', () => {
    const sim = mk();
    const a = join(sim, 'psotka', 'A');
    const b = join(sim, 'zmyk', 'B');
    place(sim, a, 5, 0);
    place(sim, b, 30, -30, 0);
    draw(sim, a, SLOT.FISH);
    input(sim, a, { pitch: -0.5, buttons: BTN.FIRE });
    step(sim);
    input(sim, a, { pitch: -0.5 });
    const fuse = secToTicks(WEAPONS.sledz.projectile!.fuseS);
    let ev: GameEvent[] = [];
    let bx = 0;
    let bz = 0;
    for (let i = 0; i < 200 && ofType(ev, 'explode').length === 0; i++) {
      const fish = sim.entsNet().find((e) => e.k === 'sledz');
      // the herring lies on the floor and is about to go off: thrower 1 m away, victim 3 m away
      // (a cat touching the fish would set it off as a direct hit)
      if (fish && fish.age === fuse - 1) {
        bx = fish.pos[0];
        bz = fish.pos[2] - 3;
        place(sim, a, fish.pos[0] + 1, fish.pos[2]);
        place(sim, b, bx, bz, 0);
      }
      ev = step(sim);
    }
    const boom = ofType(ev, 'explode')[0];
    const pd = WEAPONS.sledz.projectile!;
    const hitA = ofType(ev, 'hit').find((h) => h.on === a)!;
    const hitB = ofType(ev, 'hit').find((h) => h.on === b)!;
    expect(hitA.by).toBe(a);
    // victim B: distance from the blast centre to the nearest point of its body axis
    const dB = Math.hypot(bx - boom.pos[0], Math.max(0, 0.15 - boom.pos[1]), bz - boom.pos[2]);
    expect(CLASSES.zmyk.hp - sim.getPlayer(b)!.hp).toBeCloseTo(pd.splashDamage * (1 - (0.8 * dB) / pd.splashRadius), 0);
    expect(hitB.dmg).toBeGreaterThan(hitA.dmg);
    // thrower: closer, but only selfDamageMul of it (minus armor)
    const pa = sim.getPlayer(a)!;
    const lostA = 100 - pa.hp + (25 - pa.armor);
    expect(lostA).toBeLessThan(pd.splashDamage * pd.selfDamageMul + 1e-6);
    expect(lostA).toBeGreaterThan(pd.splashDamage * pd.selfDamageMul * 0.5);
    expect(pa.alive).toBe(true);
  });

  it('rybomiot fish bounce off the floor and explode on the fuse', () => {
    const sim = mk();
    const a = join(sim, 'rybka', 'A');
    place(sim, a, 5, 30, 0);
    input(sim, a, { pitch: -0.25, buttons: BTN.FIRE });
    let ev = step(sim);
    expect(ofType(ev, 'shot')[0].w).toBe('rybomiot');
    expect(sim.getPlayer(a)!.core.ammo[0]).toBe(WEAPONS.rybomiot.clip - 1);
    input(sim, a, { pitch: -0.25 });
    let bounces = 0;
    let lastVy = -1;
    let maxYAfterBounce = 0;
    let boomTick = -1;
    for (let t = 1; t <= 200 && boomTick < 0; t++) {
      const fish = sim.entsNet().find((e) => e.k === 'fishshot');
      if (fish) {
        expect(fish.owner).toBe(a);
        expect(fish.pos[1]).toBeGreaterThan(0.15);
        if (lastVy < 0 && fish.vel[1] > 0) bounces++;
        if (bounces > 0) maxYAfterBounce = Math.max(maxYAfterBounce, fish.pos[1]);
        lastVy = fish.vel[1];
      }
      ev = step(sim);
      if (ofType(ev, 'explode').length > 0) boomTick = t;
    }
    expect(bounces).toBeGreaterThanOrEqual(1);
    expect(maxYAfterBounce).toBeGreaterThan(0.4);
    // the fish already flew during the tick it was fired
    expect(boomTick).toBe(secToTicks(WEAPONS.rybomiot.projectile!.fuseS) - 1);
    expect(ofType(ev, 'explode')[0]).toMatchObject({ kind: 'fish', by: a, r: WEAPONS.rybomiot.projectile!.splashRadius });
    expect(sim.debugCountEnts('fishshot')).toBe(0);
  });

  it('rybomiot direct hit: direct damage plus the explosion, credited as a fish kill', () => {
    const { sim, a, b } = duel('rybka', 'babel', 12);
    let ev = tap(sim, a, bodyOf(sim, b));
    for (let i = 0; i < 60 && ofType(ev, 'explode').length === 0; i++) ev = step(sim);
    const boom = ofType(ev, 'explode')[0];
    expect(Math.hypot(boom.pos[0] - 5, boom.pos[2] + 12)).toBeLessThan(1);
    const hits = ofType(ev, 'hit').filter((h) => h.on === b);
    expect(hits.length).toBe(2);
    const v = sim.getPlayer(b)!;
    const lost = CLASSES.babel.hp - v.hp + (CLASSES.babel.armor - v.armor);
    expect(lost).toBeGreaterThan(WEAPONS.rybomiot.damage + 40);
    // finish the job
    weaken(sim, b, 5);
    step(sim, 70);
    ev = tap(sim, a, bodyOf(sim, b));
    for (let i = 0; i < 60 && ofType(ev, 'kill').length === 0; i++) ev = step(sim);
    expect(ofType(ev, 'kill')[0]).toMatchObject({ by: a, on: b, cause: 'rybomiot' });
    expect(sim.result(a).you!.fishKills).toBe(1);
  });

  it('own explosions launch the shooter (fish jump) and hurt Rybka only half', () => {
    const sim = mk();
    const r = join(sim, 'rybka', 'R');
    place(sim, r, 5, 30, 0);
    input(sim, r, { pitch: -0.25, buttons: BTN.FIRE });
    let ev = step(sim);
    input(sim, r, { pitch: -0.25 });
    const pd = WEAPONS.rybomiot.projectile!;
    const fuse = secToTicks(pd.fuseS);
    for (let i = 0; i < 200 && ofType(ev, 'explode').length === 0; i++) {
      const fish = sim.entsNet().find((e) => e.k === 'fishshot');
      // the fish lies on the floor and is about to go off: stand right next to it (not on it)
      if (fish && fish.age === fuse - 1) place(sim, r, fish.pos[0] + 0.8, fish.pos[2]);
      ev = step(sim);
    }
    expect(ofType(ev, 'explode').length).toBe(1);
    const p = sim.getPlayer(r)!;
    expect(p.core.vel.y).toBeGreaterThan(5);
    const lost = CLASSES.rybka.hp - p.hp + (CLASSES.rybka.armor - p.armor);
    expect(lost).toBeLessThanOrEqual(pd.splashDamage * pd.selfDamageMul * 0.5 + 1e-6);
    expect(lost).toBeGreaterThan(5);
  });

  it('drapaki: three claw stars per pull that hit as projectiles', () => {
    const { sim, a, b } = duel('cien', 'babel', 10);
    const t = aim(sim, a, bodyOf(sim, b));
    input(sim, a, { ...t, buttons: BTN.FIRE });
    let ev = step(sim);
    expect(sim.debugCountEnts('drapak')).toBe(1);
    input(sim, a, t);
    for (const e of step(sim, 30)) ev.push(e);
    expect(ofType(ev, 'shot').filter((s) => s.w === 'drapaki').length).toBe(3);
    const hits = ofType(ev, 'hit').filter((h) => h.on === b);
    expect(hits.length).toBe(3);
    const def = WEAPONS.drapaki;
    const v = sim.getPlayer(b)!;
    const lost = CLASSES.babel.hp - v.hp + (CLASSES.babel.armor - v.armor);
    expect(lost).toBeGreaterThanOrEqual(3 * def.damage - 1e-6);
    expect(sim.debugCountEnts('drapak')).toBe(0);
    // a miss sticks into the wall with an impact event
    place(sim, a, -8, 15);
    step(sim, 40); // the rpm delay between bursts
    ev = tap(sim, a, { x: -8, y: 1.2, z: 20 });
    for (const e of step(sim, 20)) ev.push(e);
    expect(ofType(ev, 'impact').filter((i) => i.w === 'drapaki').length).toBe(3);
  });
});

describe('sim: poop mines', () => {
  function layMine(sim: GameSim, id: number): GameEvent[] {
    draw(sim, id, SLOT.MINE);
    input(sim, id, { buttons: BTN.FIRE });
    const ev = step(sim);
    input(sim, id);
    for (const e of step(sim)) ev.push(e);
    return ev;
  }

  it('arms after a second, triggers on an enemy, poops the screen and leaves a stink cloud', () => {
    const sim = mk();
    const a = join(sim, 'psotka', 'A');
    const b = join(sim, 'babel', 'B');
    place(sim, a, 5, 0);
    const ev0 = layMine(sim, a);
    expect(ofType(ev0, 'shot')[0].w).toBe('kupa');
    expect(sim.getPlayer(a)!.core.ammo[SLOT.MINE]).toBe(0);
    let mines = sim.entsNet().filter((e) => e.k === 'mine');
    expect(mines.length).toBe(1);
    expect(mines[0]).toMatchObject({ owner: a, st: 0, pos: [5, 0, 0] });

    // not armed yet: an enemy can walk over it
    place(sim, b, 5.5, 0);
    let ev = step(sim, 20);
    expect(ofType(ev, 'explode').length).toBe(0);
    place(sim, b, 30, 30);
    place(sim, a, 5, 10);
    ev = step(sim, secToTicks(MINE_ARM_S));
    const arm = ofType(ev, 'minearm');
    expect(arm.length).toBe(1);
    expect(arm[0].id).toBe(mines[0].id);
    mines = sim.entsNet().filter((e) => e.k === 'mine');
    expect(mines[0].st).toBe(1);

    // the owner does not trigger it
    place(sim, a, 5, 0.5);
    ev = step(sim, 10);
    expect(ofType(ev, 'explode').length).toBe(0);
    place(sim, a, 5, 20);

    // an enemy does (a chonky one survives)
    place(sim, b, 6, 0);
    ev = step(sim);
    const boom = ofType(ev, 'explode');
    expect(boom.length).toBe(1);
    expect(boom[0]).toMatchObject({ kind: 'poop', by: a });
    const vb = sim.getPlayer(b)!;
    expect(vb.alive).toBe(true);
    expect(vb.hp).toBeLessThan(CLASSES.babel.hp);
    expect(sim.selfNet(b)!.pooped).toBeGreaterThan(3.9);
    expect(sim.selfNet(a)!.pooped).toBe(0);
    expect(sim.entsNet().filter((e) => e.k === 'mine').length).toBe(0);
    const stink = sim.entsNet().filter((e) => e.k === 'stink');
    expect(stink.length).toBe(1);

    // inside the cloud: slowed
    place(sim, b, 6, 0);
    step(sim, 2);
    expect(vb.core.speedMul).toBeCloseTo(CLASSES.babel.speed * STINK_SLOW_MUL, 9);
    // outside: normal
    place(sim, b, 20, 0);
    step(sim, 2);
    expect(vb.core.speedMul).toBeCloseTo(CLASSES.babel.speed, 9);
    // the cloud blows away after a while
    step(sim, 5 * TICK_RATE);
    expect(sim.entsNet().filter((e) => e.k === 'stink').length).toBe(0);
    place(sim, b, 6, 0);
    step(sim, 2);
    expect(vb.core.speedMul).toBeCloseTo(CLASSES.babel.speed, 9);
    step(sim, 4 * TICK_RATE);
    expect(sim.selfNet(b)!.pooped).toBe(0);
  });

  it('mine kills carry the POOP flag and count as poop kills', () => {
    const sim = mk();
    const a = join(sim, 'psotka', 'A');
    const b = join(sim, 'zmyk', 'B');
    place(sim, a, 5, 0);
    layMine(sim, a);
    place(sim, a, 5, 20);
    step(sim, 70);
    place(sim, b, 5.3, 0);
    const ev = step(sim, 2);
    const kill = ofType(ev, 'kill')[0];
    expect(kill).toMatchObject({ by: a, on: b, cause: 'kupa' });
    expect(kill.flags & KF.POOP).toBe(KF.POOP);
    expect(sim.result(a).you!.poopKills).toBe(1);
    expect(sim.selfNet(b)!.pooped).toBe(0); // dead cats see no poop
  });

  it('mines survive their owner and chain-react', () => {
    const sim = mk();
    const a = join(sim, 'rybka', 'A'); // three mines
    const b = join(sim, 'babel', 'B');
    place(sim, b, 30, 30);
    const xs = [5, 8, 11];
    for (const x of xs) {
      place(sim, a, x, 0);
      layMine(sim, a);
      step(sim, 62);
    }
    expect(sim.entsNet().filter((e) => e.k === 'mine').length).toBe(3);
    step(sim, 70);
    expect(sim.entsNet().filter((e) => e.k === 'mine' && e.st === 1).length).toBe(3);
    // owner dies: mines stay
    place(sim, a, 0, 0, 0, -30);
    const dead = step(sim, 2);
    expect(ofType(dead, 'kill')[0].cause).toBe('world');
    expect(sim.entsNet().filter((e) => e.k === 'mine').length).toBe(3);
    // an enemy steps on the first one: all three go off one after another
    weaken(sim, b, 500);
    place(sim, b, 4, 0);
    const ev = step(sim, 20);
    const booms = ofType(ev, 'explode').filter((e) => e.kind === 'poop');
    expect(booms.length).toBe(3);
    expect(booms.map((e) => e.pos[0])).toEqual([5, 8, 11]);
    expect(sim.entsNet().filter((e) => e.k === 'mine').length).toBe(0);
    expect(sim.entsNet().filter((e) => e.k === 'stink').length).toBe(3);
  });

  it('a mine can be shot (credited to the shooter) and only three stay per owner', () => {
    const sim = mk();
    const a = join(sim, 'psotka', 'A');
    const b = join(sim, 'zmyk', 'B');
    const c = join(sim, 'psotka', 'C');
    place(sim, a, 5, 0);
    layMine(sim, a);
    place(sim, a, 30, 30);
    place(sim, b, 5.8, -3); // next to the mine, outside the trigger radius
    place(sim, c, 5, 12);
    step(sim, 70);
    expect(sim.debugCountEnts('mine')).toBe(1);
    weaken(sim, b, 30); // 3 m from the mine: the blast alone would not finish a healthy cat
    let ev = tap(sim, c, { x: 5, y: 0.12, z: 0 });
    for (const e of step(sim, 3)) ev.push(e);
    const boom = ofType(ev, 'explode')[0];
    expect(boom).toMatchObject({ kind: 'poop', by: c });
    const kill = ofType(ev, 'kill')[0];
    expect(kill).toMatchObject({ by: c, on: b, cause: 'kupa' });
    expect(kill.flags & KF.POOP).toBe(KF.POOP);

    // limit per owner
    const s2 = mk();
    const r = join(s2, 'rybka', 'R');
    s2.debugPlayer(r).core.ammo[SLOT.MINE] = 5;
    const ids: number[] = [];
    for (let i = 0; i < 5; i++) {
      place(s2, r, -20 + i * 6, -10);
      layMine(s2, r);
      ids.push(Math.max(...s2.entsNet().filter((e) => e.k === 'mine').map((e) => e.id)));
      step(s2, 62);
    }
    const left = s2.entsNet().filter((e) => e.k === 'mine');
    expect(left.length).toBe(MINE_MAX_PER_PLAYER);
    expect(left.map((e) => e.id).sort((x, y) => x - y)).toEqual(ids.slice(2));
  });
});

// ---------------------------------------------------------------------------
// Abilities
// ---------------------------------------------------------------------------

describe('sim: abilities', () => {
  function useAbility(sim: GameSim, id: number, over: Partial<InputCmd> = {}): GameEvent[] {
    input(sim, id, { ...over, buttons: BTN.ABILITY | (over.buttons ?? 0) });
    const ev = step(sim);
    input(sim, id, over);
    for (const e of step(sim)) ev.push(e);
    return ev;
  }

  it('nine lives (Psotka): heals 45, clears poop and stink, has a cooldown', () => {
    const sim = mk();
    const a = join(sim, 'psotka');
    place(sim, a, 5, 0);
    const p = sim.debugPlayer(a);
    p.hp = 30;
    p.poopedT = 200;
    let ev = useAbility(sim, a);
    expect(ofType(ev, 'ability')[0]).toMatchObject({ by: a, id: 'nine_lives' });
    expect(p.hp).toBe(75);
    expect(p.poopedT).toBe(0);
    expect(p.core.abilityCd).toBe(secToTicks(CLASSES.psotka.ability.cooldownS) - 1);
    // on cooldown
    p.hp = 30;
    ev = useAbility(sim, a);
    expect(ofType(ev, 'ability').length).toBe(0);
    expect(p.hp).toBe(30);
    // capped at the class maximum
    step(sim, secToTicks(CLASSES.psotka.ability.cooldownS));
    p.hp = 90;
    ev = useAbility(sim, a);
    expect(ofType(ev, 'ability').length).toBe(1);
    expect(p.hp).toBe(100);
  });

  it('belly bounce (Babel): shockwave damages and throws enemies, hops the user', () => {
    const sim = mk();
    const a = join(sim, 'babel', 'A');
    const b = join(sim, 'psotka', 'B');
    const c = join(sim, 'psotka', 'C');
    place(sim, a, 5, 0);
    place(sim, b, 7, 0);
    place(sim, c, 5, -12);
    sim.debugPlayer(b).armor = 0;
    input(sim, a, { buttons: BTN.ABILITY });
    const ev = step(sim);
    expect(ofType(ev, 'ability')[0].id).toBe('belly_bounce');
    expect(ofType(ev, 'explode')[0]).toMatchObject({ kind: 'belly', by: a, r: 5 });
    const pa = sim.getPlayer(a)!;
    const pb = sim.getPlayer(b)!;
    expect(pa.hp).toBe(CLASSES.babel.hp);
    expect(pa.core.vel.y).toBeCloseTo(6.5, 9);
    expect(pb.hp).toBeCloseTo(100 - 35 * (1 - (0.8 * 2) / 5), 6);
    expect(pb.core.vel.x).toBeGreaterThan(6);
    expect(pb.core.vel.y).toBeGreaterThan(1);
    expect(sim.getPlayer(c)!.hp).toBe(100);
    // kill credit
    weaken(sim, c, 3);
    step(sim, secToTicks(CLASSES.babel.ability.cooldownS));
    place(sim, a, 5, 0);
    place(sim, c, 6, 0);
    input(sim, a);
    step(sim);
    input(sim, a, { buttons: BTN.ABILITY });
    const ev2 = step(sim);
    expect(ofType(ev2, 'kill')[0]).toMatchObject({ by: a, on: c, cause: 'belly_bounce' });
  });

  it('zoomies (Zmyk): faster and one more jump while it lasts', () => {
    const sim = mk();
    const a = join(sim, 'zmyk');
    place(sim, a, 5, 0);
    const core = sim.getPlayer(a)!.core;
    step(sim);
    expect(core.speedMul).toBeCloseTo(CLASSES.zmyk.speed, 9);
    expect(core.maxJumps).toBe(2);
    useAbility(sim, a);
    step(sim);
    expect(core.speedMul).toBeCloseTo(CLASSES.zmyk.speed * 1.6, 9);
    expect(core.maxJumps).toBe(3);
    expect(sim.getPlayer(a)!.flags & PF.ABILITY).toBe(PF.ABILITY);
    // three jumps in the air
    let jumps = 0;
    for (let t = 0; t < 60; t++) {
      input(sim, a, { buttons: t % 12 < 2 ? BTN.JUMP : 0 });
      jumps += ofType(step(sim), 'jump').length;
      if (jumps === 3) break;
    }
    expect(jumps).toBe(3);
    step(sim, secToTicks(CLASSES.zmyk.ability.durationS));
    expect(core.speedMul).toBeCloseTo(CLASSES.zmyk.speed, 9);
    expect(core.maxJumps).toBe(2);
    expect(sim.getPlayer(a)!.flags & PF.ABILITY).toBe(0);
  });

  it('red dot (Wasik): reveals every living enemy to the user while active', () => {
    const sim = mk();
    const a = join(sim, 'wasik', 'A');
    const b = join(sim, 'psotka', 'B');
    const c = join(sim, 'psotka', 'C');
    place(sim, a, 5, 0);
    place(sim, b, 5, -10);
    place(sim, c, 10, 10);
    step(sim);
    expect(sim.selfNet(a)!.revealed).toEqual([]);
    useAbility(sim, a);
    expect(sim.selfNet(a)!.revealed).toEqual([b, c]);
    expect(sim.selfNet(b)!.revealed).toEqual([]);
    expect(sim.getPlayer(b)!.flags & PF.REVEALED).toBe(PF.REVEALED);
    expect(sim.getPlayer(a)!.flags & PF.REVEALED).toBe(0);
    // dead cats are not revealed
    place(sim, c, 0, 0, 0, -30);
    step(sim, 2);
    expect(sim.selfNet(a)!.revealed).toEqual([b]);
    step(sim, secToTicks(CLASSES.wasik.ability.durationS));
    expect(sim.selfNet(a)!.revealed).toEqual([]);
    expect(sim.getPlayer(b)!.flags & PF.REVEALED).toBe(0);
  });

  it('herring rain (Rybka): six fish fall where the cat looks', () => {
    const sim = mk();
    const a = join(sim, 'rybka', 'A');
    const b = join(sim, 'babel', 'B');
    place(sim, a, 5, 10);
    place(sim, b, 5, -5, 0);
    weaken(sim, b, 2000);
    const t = aim(sim, a, { x: 5, y: 0, z: -5 });
    input(sim, a, { ...t, buttons: BTN.ABILITY });
    let ev = step(sim);
    expect(ofType(ev, 'ability')[0].id).toBe('herring_rain');
    input(sim, a, t);
    // the fish appear one after another
    expect(sim.debugCountEnts('rainfish')).toBe(1);
    const first = sim.entsNet().find((e) => e.k === 'rainfish')!;
    expect(first.pos[1]).toBeGreaterThan(15);
    expect(first.vel[1]).toBe(-22);
    expect(Math.hypot(first.pos[0] - 5, first.pos[2] + 5)).toBeLessThanOrEqual(3.6);
    for (const e of step(sim, 9)) ev.push(e);
    expect(sim.debugCountEnts('rainfish')).toBe(2);
    for (const e of step(sim, 150)) ev.push(e);
    const booms = ofType(ev, 'explode');
    expect(booms.length).toBe(6);
    for (const boom of booms) {
      expect(boom).toMatchObject({ kind: 'fish', by: a, r: 3.6 });
      expect(Math.hypot(boom.pos[0] - 5, boom.pos[2] + 5)).toBeLessThanOrEqual(3.6);
      expect(boom.pos[1]).toBeLessThan(2.5);
    }
    expect(ofType(ev, 'hit').filter((h) => h.on === b && h.by === a).length).toBeGreaterThanOrEqual(3);
    expect(sim.debugCountEnts('rainfish')).toBe(0);
    // kills are credited as herring rain / fish kills
    const s2 = mk();
    const r = join(s2, 'rybka', 'R');
    const v = join(s2, 'zmyk', 'V');
    place(s2, r, 5, 10);
    place(s2, v, 5, -5);
    weaken(s2, v, 10); // any fish of the rain finishes it
    const t2 = aim(s2, r, { x: 5, y: 0, z: -5 });
    input(s2, r, { ...t2, buttons: BTN.ABILITY });
    const ev2 = step(s2, 160);
    const kill = ofType(ev2, 'kill')[0];
    expect(kill).toMatchObject({ by: r, on: v, cause: 'herring_rain' });
    expect(s2.result(r).you!.fishKills).toBe(1);
  });

  it('herring rain stays below a ceiling', () => {
    const lowMap: MapDef = { ...MAP, id: 'niska', solids: [...MAP.solids, box(-40, 5, -40, 80, 1, 80, 'plain', 0xffffff)] };
    const sim = mk({ map: lowMap });
    const a = join(sim, 'rybka', 'A');
    place(sim, a, 5, 10);
    const t = aim(sim, a, { x: 5, y: 0, z: -5 });
    input(sim, a, { ...t, buttons: BTN.ABILITY });
    step(sim);
    const fish = sim.entsNet().find((e) => e.k === 'rainfish')!;
    expect(fish.pos[1]).toBeLessThan(5);
    expect(fish.pos[1]).toBeGreaterThan(3.5);
    const ev = step(sim, 120);
    expect(ofType(ev, 'explode').length).toBe(6);
    for (const boom of ofType(ev, 'explode')) expect(boom.pos[1]).toBeLessThan(1);
  });

  it('box (Cien): disguise while active, slower, ends when shooting', () => {
    const sim = mk();
    const a = join(sim, 'cien');
    place(sim, a, 5, 0);
    useAbility(sim, a);
    step(sim);
    const p = sim.getPlayer(a)!;
    expect(p.flags & PF.BOXED).toBe(PF.BOXED);
    expect(p.core.speedMul).toBeCloseTo(CLASSES.cien.speed * 0.8, 9);
    input(sim, a, { buttons: BTN.FIRE });
    step(sim);
    expect(p.flags & PF.BOXED).toBe(0);
    expect(p.core.abilityT).toBe(0);
    // runs out by itself too
    step(sim, secToTicks(CLASSES.cien.ability.cooldownS));
    input(sim, a);
    step(sim);
    useAbility(sim, a);
    expect(p.flags & PF.BOXED).toBe(PF.BOXED);
    step(sim, secToTicks(CLASSES.cien.ability.durationS));
    expect(p.flags & PF.BOXED).toBe(0);
  });

  it('milk bowl (Babcia): heals every cat nearby up to its maximum, then disappears', () => {
    const sim = mk();
    const a = join(sim, 'babcia', 'A');
    const b = join(sim, 'psotka', 'B');
    const c = join(sim, 'psotka', 'C');
    place(sim, a, 5, 0);
    place(sim, b, 6.5, 0);
    place(sim, c, 5, 8);
    sim.debugPlayer(a).hp = 100;
    sim.debugPlayer(b).hp = 20;
    sim.debugPlayer(c).hp = 20;
    // granny was hurt a moment ago, so her own regeneration stays out of the picture
    sim.debugPlayer(a).lastDamageTick = sim.tick;
    useAbility(sim, a);
    const bowl = sim.entsNet().filter((e) => e.k === 'bowl');
    expect(bowl.length).toBe(1);
    expect(bowl[0]).toMatchObject({ owner: a, pos: [5, 0, 0] });
    step(sim, 58);
    // two ticks of the tap + 58 = 60 ticks of milk
    expect(sim.getPlayer(b)!.hp).toBeCloseTo(40, 6);
    expect(sim.getPlayer(a)!.hp).toBeCloseTo(120, 6);
    expect(sim.getPlayer(c)!.hp).toBe(20);
    step(sim, 60);
    expect(sim.getPlayer(a)!.hp).toBe(CLASSES.babcia.hp);
    step(sim, secToTicks(CLASSES.babcia.ability.durationS) - 120);
    expect(sim.debugCountEnts('bowl')).toBe(0);
    // 6 s of milk at 20 hp/s
    expect(sim.getPlayer(b)!.hp).toBe(100);
    sim.debugPlayer(b).hp = 50;
    step(sim, 30);
    expect(sim.getPlayer(b)!.hp).toBe(50);
  });

  it('abilities do not fire while frozen in warmup', () => {
    const sim = mk({ noWarmup: false });
    const a = join(sim, 'psotka');
    sim.debugPlayer(a).hp = 10;
    const ev = useAbility(sim, a);
    expect(ofType(ev, 'ability').length).toBe(0);
    expect(sim.getPlayer(a)!.hp).toBe(10);
  });
});

// ---------------------------------------------------------------------------
// Passives
// ---------------------------------------------------------------------------

describe('sim: passives', () => {
  it('Babcia regenerates after 4 s without damage', () => {
    const { sim, a, b } = duel('psotka', 'babcia');
    tap(sim, a, bodyOf(sim, b));
    const v = sim.getPlayer(b)!;
    const hurt = v.hp;
    expect(hurt).toBeLessThan(CLASSES.babcia.hp);
    step(sim, 4 * TICK_RATE - 2);
    expect(v.hp).toBe(hurt);
    step(sim, TICK_RATE);
    expect(v.hp).toBeGreaterThan(hurt + 3.5);
    expect(v.hp).toBeLessThan(hurt + 4.5);
    step(sim, 20 * TICK_RATE);
    expect(v.hp).toBe(CLASSES.babcia.hp);
    // nobody else regenerates
    const d2 = duel('psotka', 'psotka');
    tap(d2.sim, d2.a, bodyOf(d2.sim, d2.b));
    const hp = d2.sim.getPlayer(d2.b)!.hp;
    step(d2.sim, 10 * TICK_RATE);
    expect(d2.sim.getPlayer(d2.b)!.hp).toBe(hp);
  });

  it('Babel shrugs off part of explosions and most of the knockback', () => {
    const run = (cls: ClassId): { lost: number; vx: number } => {
      const sim = mk();
      const a = join(sim, 'babel', 'A');
      const b = join(sim, cls, 'B');
      place(sim, a, 5, 0);
      place(sim, b, 7, 0);
      const p = sim.debugPlayer(b);
      const hp0 = p.hp; // no overheal: it would melt away during the tick and skew the ratio
      p.armor = 0;
      input(sim, a, { buttons: BTN.ABILITY });
      step(sim);
      return { lost: hp0 - p.hp, vx: p.core.vel.x };
    };
    const normal = run('psotka');
    const heavy = run('babel');
    expect(heavy.lost).toBeCloseTo(normal.lost * 0.75, 6);
    // the push goes from the belly (0.6 m up) to the chest (0.75 m * scale), which sits higher on a big cat
    const kx = (cls: ClassId): number => 2 / Math.hypot(2, 0.75 * CLASSES[cls].scale - 0.6);
    expect(heavy.vx / kx('babel')).toBeCloseTo((normal.vx / kx('psotka')) * 0.4, 6);
  });

  it('Zmyk lands silently, everybody else thumps', () => {
    const land = (cls: ClassId): number => {
      const sim = mk();
      const a = join(sim, cls);
      place(sim, a, 5, 0, 0, 8);
      sim.getPlayer(a)!.core.onGround = false;
      return ofType(step(sim, 120), 'land').length;
    };
    expect(land('psotka')).toBe(1);
    expect(land('zmyk')).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Pickups + powerups
// ---------------------------------------------------------------------------

describe('sim: pickups', () => {
  function grab(sim: GameSim, id: number, kind: PickupKind): GameEvent[] {
    place(sim, id, pickupX(kind), PICKUP_Z);
    return step(sim);
  }

  it('milk, tuna and cream heal with their caps', () => {
    const sim = mk();
    const a = join(sim, 'psotka');
    const p = sim.debugPlayer(a);
    // full health: milk and tuna stay on the floor
    expect(ofType(grab(sim, a, 'milk'), 'pickup').length).toBe(0);
    expect(ofType(grab(sim, a, 'tuna'), 'pickup').length).toBe(0);
    expect(sim.pickupsNet()[PICKUP_KINDS.indexOf('milk')]).toBe(1);
    p.hp = 10;
    let ev = grab(sim, a, 'milk');
    expect(ofType(ev, 'pickup')[0]).toMatchObject({ by: a, kind: 'milk', idx: 0 });
    expect(p.hp).toBe(35);
    expect(sim.pickupsNet()[0]).toBe(0);
    ev = grab(sim, a, 'tuna');
    expect(p.hp).toBe(85);
    p.hp = 90;
    step(sim, 5 * TICK_RATE + 1);
    expect(sim.pickupsNet()[0]).toBe(1); // respawned
    grab(sim, a, 'milk');
    expect(p.hp).toBe(100);
    // cream overheals up to 200, then melts away 1 hp/s
    ev = grab(sim, a, 'cream');
    expect(ofType(ev, 'pickup')[0].kind).toBe('cream');
    expect(p.hp).toBeCloseTo(200, 1);
    expect(sim.playersNet().find((n) => n.id === a)!.hp).toBe(200);
    place(sim, a, 0, 0);
    step(sim, 5 * TICK_RATE);
    expect(p.hp).toBeCloseTo(195, 1);
    expect(p.hp).toBeLessThanOrEqual(MAX_OVERHEAL);
    // at 200 the cream is not taken
    step(sim, 2);
    p.hp = MAX_OVERHEAL;
    expect(ofType(grab(sim, a, 'cream'), 'pickup').length).toBe(0);
  });

  it('armor adds 50 up to 100', () => {
    const sim = mk();
    const a = join(sim, 'psotka');
    const p = sim.debugPlayer(a);
    grab(sim, a, 'armor');
    expect(p.armor).toBe(75);
    step(sim, 5 * TICK_RATE + 1);
    grab(sim, a, 'armor');
    expect(p.armor).toBe(MAX_ARMOR);
    step(sim, 5 * TICK_RATE + 1);
    expect(ofType(grab(sim, a, 'armor'), 'pickup').length).toBe(0);
  });

  it('kibble refills reserves, herrings and mines - only when something is missing', () => {
    const sim = mk();
    const a = join(sim, 'psotka');
    const core = sim.getPlayer(a)!.core;
    // a fresh cat can still carry one more herring and one more mine
    let ev = grab(sim, a, 'kibble');
    expect(ofType(ev, 'pickup').length).toBe(1);
    expect(core.ammo[SLOT.FISH]).toBe(CLASSES.psotka.fish + 1);
    expect(core.ammo[SLOT.MINE]).toBe(CLASSES.psotka.mines + 1);
    step(sim, 5 * TICK_RATE + 1);
    // now it is full
    ev = grab(sim, a, 'kibble');
    expect(ofType(ev, 'pickup').length).toBe(0);
    core.reserve[0] = 3;
    core.reserve[1] = 0;
    core.ammo[SLOT.FISH] = 0;
    ev = step(sim);
    expect(ofType(ev, 'pickup').length).toBe(1);
    expect(core.reserve[0]).toBe(WEAPONS.miauk47.reserve);
    expect(core.reserve[1]).toBe(WEAPONS.psik.reserve);
    expect(core.ammo[SLOT.FISH]).toBe(1);
    expect(core.ammo[SLOT.MINE]).toBe(CLASSES.psotka.mines + 1);
  });

  it('catnip: zoomies powerup with timer, speed and fire rate, on/off events', () => {
    const sim = mk();
    const a = join(sim, 'psotka');
    const ev = grab(sim, a, 'catnip');
    expect(ofType(ev, 'powerup')[0]).toMatchObject({ by: a, kind: 'zoomies', on: true });
    expect(sim.selfNet(a)!.powerups.zoomies).toBe(POWERUP_ZOOMIES_S);
    expect(sim.getPlayer(a)!.pw).toBe(PW.ZOOMIES);
    place(sim, a, 0, 0);
    step(sim);
    const core = sim.getPlayer(a)!.core;
    expect(core.speedMul).toBeCloseTo(ZOOMIES_SPEED_MUL, 9);
    expect(core.fireRateMul).toBe(ZOOMIES_FIRERATE_MUL);
    const ev2 = step(sim, POWERUP_ZOOMIES_S * TICK_RATE - 2);
    expect(ofType(ev2, 'powerup').length).toBe(0);
    expect(sim.getPlayer(a)!.pw).toBe(PW.ZOOMIES);
    const ev3 = step(sim, 2);
    expect(ofType(ev3, 'powerup')[0]).toMatchObject({ by: a, kind: 'zoomies', on: false });
    expect(sim.getPlayer(a)!.pw).toBe(0);
    step(sim);
    expect(core.speedMul).toBe(1);
    expect(core.fireRateMul).toBe(1);
    expect(sim.selfNet(a)!.powerups.zoomies).toBe(0);
  });

  it('catnip67 and chonk treats', () => {
    const sim = mk();
    const a = join(sim, 'psotka');
    let ev = grab(sim, a, 'catnip67');
    expect(ofType(ev, 'powerup')[0]).toMatchObject({ kind: 'mode67', on: true });
    expect(sim.selfNet(a)!.powerups.mode67).toBe(10);
    ev = grab(sim, a, 'chonk');
    expect(ofType(ev, 'powerup')[0]).toMatchObject({ kind: 'chonk', on: true });
    expect(sim.selfNet(a)!.powerups.chonk).toBe(15);
    expect(sim.getPlayer(a)!.pw).toBe(PW.MODE67 | PW.CHONK);
    expect(sim.debugPlayer(a).scale).toBeCloseTo(1.45, 9);
    place(sim, a, 0, 0);
    step(sim);
    expect(sim.getPlayer(a)!.core.speedMul).toBeCloseTo(0.9, 9);
    // powerups are lost on death, with off events
    place(sim, a, 0, 0, 0, -30);
    const dead = step(sim, 2);
    expect(ofType(dead, 'powerup').filter((e) => !e.on).map((e) => e.kind).sort()).toEqual(['chonk', 'mode67']);
    expect(sim.getPlayer(a)!.pw).toBe(0);
  });

  it('delayed pickups appear later; pickup respawn timers run', () => {
    const sim = mk();
    const a = join(sim, 'psotka');
    sim.debugPlayer(a).hp = 50;
    expect(sim.pickupsNet()[DELAYED_PICKUP_IDX]).toBe(0);
    place(sim, a, 14, PICKUP_Z);
    step(sim, 3 * TICK_RATE - 2);
    expect(sim.pickupsNet()[DELAYED_PICKUP_IDX]).toBe(0);
    expect(sim.getPlayer(a)!.hp).toBe(50);
    const ev = step(sim, 3);
    expect(ofType(ev, 'pickup')[0]).toMatchObject({ kind: 'milk', idx: DELAYED_PICKUP_IDX });
    expect(sim.getPlayer(a)!.hp).toBe(75);
    expect(sim.pickupsNet().length).toBe(MAP.pickups.length);
  });

  it('rainbow cannon: forced draw, pierces every cat on the line, three shots, then it is gone', () => {
    const sim = mk();
    const a = join(sim, 'psotka', 'A');
    const b = join(sim, 'psotka', 'B');
    const c = join(sim, 'babel', 'C');
    const core = sim.getPlayer(a)!.core;
    let ev = grab(sim, a, 'tecza');
    expect(ofType(ev, 'pickup')[0].kind).toBe('tecza');
    expect(core.weapons[SLOT.SUPER]).toBe('tecza');
    expect(core.ammo[SLOT.SUPER]).toBe(3);
    expect(core.switchTo).toBe(SLOT.SUPER);
    expect(ofType(ev, 'switch')[0].w).toBe('tecza');
    // the client keeps asking for its old slot: the cannon is drawn anyway
    for (let i = 0; i < secToTicks(WEAPONS.tecza.drawS) + 1; i++) {
      input(sim, a, { weapon: SLOT.PRIMARY });
      step(sim);
    }
    expect(core.weapon).toBe(SLOT.SUPER);
    expect(sim.playersNet().find((n) => n.id === a)!.w).toBe('tecza');

    place(sim, a, 5, 10);
    place(sim, b, 5, 0);
    place(sim, c, 5, -8);
    // aim level (head height): a shot at the body would dive into the floor before the second cat
    ev = tap(sim, a, headOf(sim, b), { weapon: SLOT.PRIMARY });
    const hits = ofType(ev, 'hit');
    expect(hits.map((h) => h.on).sort()).toEqual([b, c].sort());
    const kills = ofType(ev, 'kill');
    expect(kills.length).toBe(2);
    expect(kills.every((k) => k.by === a && k.cause === 'tecza')).toBe(true);
    expect(kills[1].multi).toBe(2);
    // the beam bursts where it hits the scenery
    const burst = ofType(ev, 'explode')[0];
    expect(burst).toMatchObject({ kind: 'rainbow', by: a });
    expect(burst.pos[2]).toBeLessThan(-39);
    expect(core.ammo[SLOT.SUPER]).toBe(2);

    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < 70; i++) {
        input(sim, a, { weapon: SLOT.PRIMARY });
        step(sim);
      }
      ev = tap(sim, a, { x: 5, y: 1, z: -30 }, { weapon: SLOT.PRIMARY });
      expect(ofType(ev, 'shot')[0].w).toBe('tecza');
    }
    expect(core.ammo[SLOT.SUPER]).toBe(0);
    expect(core.switchTo).toBe(SLOT.PRIMARY);
    for (let i = 0; i < 40; i++) {
      input(sim, a, { weapon: SLOT.PRIMARY });
      step(sim);
    }
    expect(core.weapon).toBe(SLOT.PRIMARY);
    expect(core.weapons[SLOT.SUPER]).toBe('');
    // and the empty slot cannot be selected again
    input(sim, a, { weapon: SLOT.SUPER });
    ev = step(sim);
    expect(ofType(ev, 'switch').length).toBe(0);
    expect(core.switchTo).toBe(-1);
  });

  it('dead cats do not collect pickups', () => {
    const sim = mk();
    const a = join(sim, 'psotka');
    place(sim, a, 0, 0, 0, -30);
    step(sim, 2);
    expect(sim.getPlayer(a)!.alive).toBe(false);
    const c = sim.getPlayer(a)!.core;
    c.pos.x = pickupX('catnip');
    c.pos.y = 0;
    c.pos.z = PICKUP_Z;
    const ev = step(sim, 5);
    expect(ofType(ev, 'pickup').length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Hazards + world bounds
// ---------------------------------------------------------------------------

describe('sim: environment', () => {
  it('hazard zones burn, kill with cause hazard and count as a suicide', () => {
    const sim = mk();
    const a = join(sim, 'psotka');
    sim.debugPlayer(a).kills = 3;
    sim.debugPlayer(a).score = 300;
    place(sim, a, HAZARD.x, HAZARD.z);
    let ev = step(sim, 30);
    expect(sim.getPlayer(a)!.hp).toBeCloseTo(70, 6);
    expect(sim.getPlayer(a)!.armor).toBe(25);
    const hits = ofType(ev, 'hit');
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0]).toMatchObject({ by: a, on: a });
    ev = step(sim, 75);
    const kill = ofType(ev, 'kill')[0];
    expect(kill).toMatchObject({ by: a, on: a, cause: 'hazard', streak: 0 });
    expect(kill.flags & KF.SUICIDE).toBe(KF.SUICIDE);
    const p = sim.getPlayer(a)!;
    expect(p.alive).toBe(false);
    expect(p.kills).toBe(2);
    expect(p.score).toBe(300 - POINTS_KILL);
    expect(p.deaths).toBe(1);
  });

  it('leaving the map kills; a recent attacker gets the credit', () => {
    const { sim, a, b } = duel();
    tap(sim, a, bodyOf(sim, b));
    place(sim, b, 60, 0);
    const ev = step(sim, 2);
    const kill = ofType(ev, 'kill')[0];
    expect(kill).toMatchObject({ by: a, on: b, cause: 'world' });
    expect(kill.flags & KF.SUICIDE).toBe(0);
    expect(sim.getPlayer(a)!.kills).toBe(1);

    // without an attacker (or after 5 s) it is a plain suicide and never goes below zero
    const d2 = duel();
    tap(d2.sim, d2.a, bodyOf(d2.sim, d2.b));
    step(d2.sim, 5 * TICK_RATE + 5);
    place(d2.sim, d2.b, 5, 0, 0, -30);
    const ev2 = step(d2.sim, 2);
    const k2 = ofType(ev2, 'kill')[0];
    expect(k2).toMatchObject({ by: d2.b, on: d2.b, cause: 'world' });
    expect(k2.flags & KF.SUICIDE).toBe(KF.SUICIDE);
    expect(d2.sim.getPlayer(d2.b)!.kills).toBe(0);
    expect(d2.sim.getPlayer(d2.b)!.score).toBe(0);
    expect(d2.sim.getPlayer(d2.a)!.kills).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Spawning
// ---------------------------------------------------------------------------

describe('sim: spawning', () => {
  it('spawn protection blocks damage and ends after 1.5 s or on the first shot', () => {
    const sim = mk();
    const a = join(sim, 'psotka', 'A');
    const b = join(sim, 'psotka', 'B');
    expect(sim.getPlayer(b)!.flags & PF.SPAWN_PROT).toBe(PF.SPAWN_PROT);
    const prot = SPAWN_PROTECT_SECONDS * TICK_RATE;
    // move them without touching the protection
    const ca = sim.getPlayer(a)!.core;
    const cb = sim.getPlayer(b)!.core;
    ca.pos.x = 5;
    ca.pos.z = 0;
    cb.pos.x = 5;
    cb.pos.z = -10;
    let ev = tap(sim, a, bodyOf(sim, b));
    expect(ofType(ev, 'shot').length).toBe(1);
    expect(ofType(ev, 'hit').length).toBe(0);
    expect(sim.getPlayer(b)!.hp).toBe(100);
    // the shooter lost its own protection by firing
    expect(sim.getPlayer(a)!.flags & PF.SPAWN_PROT).toBe(0);
    expect(sim.getPlayer(b)!.flags & PF.SPAWN_PROT).toBe(PF.SPAWN_PROT);
    step(sim, prot - 3);
    expect(sim.getPlayer(b)!.flags & PF.SPAWN_PROT).toBe(PF.SPAWN_PROT);
    step(sim, 1);
    expect(sim.getPlayer(b)!.flags & PF.SPAWN_PROT).toBe(0);
    ev = tap(sim, a, bodyOf(sim, b));
    expect(ofType(ev, 'hit').length).toBe(1);
    // protected cats do not set off mines and are not thrown around
    const s2 = mk();
    const m = join(s2, 'babel', 'M');
    const v = join(s2, 'psotka', 'V');
    place(s2, m, 5, 0);
    const cv = s2.getPlayer(v)!.core;
    cv.pos.x = 6;
    cv.pos.z = 0;
    input(s2, m, { buttons: BTN.ABILITY });
    step(s2);
    expect(s2.getPlayer(v)!.hp).toBe(100);
    expect(cv.vel.x).toBe(0);
  });

  it('dead cats respawn after 2.5 s with the class they picked', () => {
    const { sim, a, b } = duel();
    weaken(sim, b);
    const rv = sim.rosterVersion;
    const ev = tap(sim, a, bodyOf(sim, b));
    expect(ofType(ev, 'kill').length).toBe(1);
    expect(sim.rosterVersion).toBeGreaterThan(rv);
    const self = sim.selfNet(b)!;
    expect(self.alive).toBe(false);
    expect(self.hp).toBe(0);
    expect(self.killerId).toBe(a);
    expect(self.respawnS).toBeCloseTo(RESPAWN_SECONDS - 1 / TICK_RATE, 1);
    expect(sim.playersNet().find((n) => n.id === b)!.flags & PF.ALIVE).toBe(0);
    expect(sim.playersNet().find((n) => n.id === b)!.hp).toBe(0);
    sim.setClass(b, 'babel');
    expect(sim.selfNet(b)!.nextClass).toBe('babel');
    expect(sim.getPlayer(b)!.core.classId).toBe('psotka');
    const rv2 = sim.rosterVersion;
    const ev2 = step(sim, RESPAWN_SECONDS * TICK_RATE);
    const sp = ofType(ev2, 'spawn');
    expect(sp.length).toBe(1);
    expect(sp[0].id).toBe(b);
    const p = sim.getPlayer(b)!;
    expect(p.alive).toBe(true);
    expect(p.core.classId).toBe('babel');
    expect(p.hp).toBe(CLASSES.babel.hp);
    expect(p.armor).toBe(CLASSES.babel.armor);
    expect(p.core.weapons[0]).toBe('klebkomiot');
    expect(p.flags & PF.SPAWN_PROT).toBe(PF.SPAWN_PROT);
    expect(sim.roster().find((r) => r.id === b)!.classId).toBe('babel');
    expect(sim.rosterVersion).toBeGreaterThan(rv2);
    expect(sim.selfNet(b)!.killerId).toBe(-1);
    // a living cat keeps its class until the next respawn
    sim.setClass(a, 'zmyk');
    step(sim, 10);
    expect(sim.getPlayer(a)!.core.classId).toBe('psotka');
    expect(sim.selfNet(a)!.nextClass).toBe('zmyk');
  });

  it('swaps the class at once right after a respawn, until the cat moves or gets hurt', () => {
    const { sim, a, b } = duel();
    weaken(sim, b);
    tap(sim, a, bodyOf(sim, b));
    input(sim, b);
    step(sim, RESPAWN_SECONDS * TICK_RATE + 5);
    expect(sim.getPlayer(b)!.alive).toBe(true);
    const pos = { ...sim.getPlayer(b)!.core.pos };
    sim.setClass(b, 'babel');
    expect(sim.getPlayer(b)!.core.classId).toBe('babel');
    expect(sim.getPlayer(b)!.hp).toBe(CLASSES.babel.hp);
    expect(sim.getPlayer(b)!.core.pos).toEqual(pos);
    expect(sim.getPlayer(b)!.core.frozen).toBe(false);
    input(sim, b, { moveZ: 1 });
    step(sim, 2);
    sim.setClass(b, 'zmyk');
    expect(sim.getPlayer(b)!.core.classId).toBe('babel');
    expect(sim.selfNet(b)!.nextClass).toBe('zmyk');
  });

  it('respawns far away from living enemies', () => {
    const sim = mk();
    const a = join(sim, 'psotka', 'A');
    const b = join(sim, 'psotka', 'B');
    sim.drainEvents(); // forget the spawns of the joins
    for (let round = 0; round < 12; round++) {
      // enemy camps the (-36, -36) corner
      place(sim, a, -34, -34);
      place(sim, b, 0, 0, 0, -30);
      const ev = step(sim, RESPAWN_SECONDS * TICK_RATE + 3);
      const sp = ofType(ev, 'spawn').find((s) => s.id === b)!;
      const d = Math.hypot(sp.pos[0] + 34, sp.pos[2] + 34);
      // the three farthest spawn points are all more than 70 m away
      expect(d).toBeGreaterThan(70);
    }
  });

  it('players joining mid-match spawn right away with events', () => {
    const sim = mk();
    step(sim, 100);
    const id = join(sim, 'wasik', '  Hrabia\u0007 Test z bardzo dlugim imieniem  ');
    const ev = sim.drainEvents();
    expect(ofType(ev, 'join')[0]).toMatchObject({ id, bot: false });
    expect(ofType(ev, 'join')[0].name.length).toBeLessThanOrEqual(16);
    expect(ofType(ev, 'join')[0].name).not.toContain('\u0007');
    expect(ofType(ev, 'spawn')[0].id).toBe(id);
    const p = sim.getPlayer(id)!;
    expect(p.alive).toBe(true);
    expect(MAP.spawns.some((s) => s.pos[0] === p.core.pos.x && s.pos[2] === p.core.pos.z)).toBe(true);
    const id2 = join(sim, 'psotka', 'Drugi', true);
    expect(id2).toBe(id + 1);
    expect(sim.getPlayers().map((q) => q.id)).toEqual([id, id2]);
    sim.removePlayer(id);
    const ev2 = sim.drainEvents();
    expect(ofType(ev2, 'leave')[0]).toMatchObject({ id });
    expect(sim.getPlayer(id)).toBeUndefined();
    expect(sim.selfNet(id)).toBeNull();
    expect(sim.roster().map((r) => r.id)).toEqual([id2]);
    // ids are never reused
    expect(join(sim, 'psotka', 'Trzeci')).toBe(id2 + 1);
  });
});

// ---------------------------------------------------------------------------
// Kills, flags, score
// ---------------------------------------------------------------------------

describe('sim: kills and score', () => {
  it('first blood, score maths, kill heal, dance, death bookkeeping', () => {
    const sim = mk();
    const a = join(sim, 'psotka', 'A');
    const b = join(sim, 'zmyk', 'B');
    const c = join(sim, 'zmyk', 'C');
    place(sim, a, 5, 0);
    place(sim, b, 5, -10);
    place(sim, c, 12, -10);
    weaken(sim, b);
    weaken(sim, c);
    sim.debugPlayer(a).hp = 50;
    let ev = tap(sim, a, bodyOf(sim, b));
    let kill = ofType(ev, 'kill')[0];
    expect(kill).toMatchObject({ by: a, on: b, cause: 'miauk47', streak: 1, multi: 1 });
    expect(kill.flags).toBe(KF.FIRST_BLOOD);
    expect(kill.dist).toBeCloseTo(10, 0);
    const pa = sim.getPlayer(a)!;
    expect(pa.kills).toBe(1);
    expect(pa.streak).toBe(1);
    expect(pa.score).toBe(POINTS_KILL + Math.round(POINTS_STREAK_BONUS));
    // Psotka heals 15 + 10 per kill
    expect(pa.hp).toBe(50 + KILL_HEAL + 10);
    expect(pa.flags & PF.DANCE67).toBe(PF.DANCE67);
    const pb = sim.getPlayer(b)!;
    expect(pb.alive).toBe(false);
    expect(pb.deaths).toBe(1);
    // second kill: headshot, multi kill, no first blood
    step(sim, 40);
    ev = tap(sim, a, headOf(sim, c));
    kill = ofType(ev, 'kill')[0];
    expect(kill.flags).toBe(KF.HEADSHOT);
    expect(kill.streak).toBe(2);
    expect(kill.multi).toBe(2);
    expect(pa.score).toBe(POINTS_KILL + Math.round(POINTS_STREAK_BONUS) + POINTS_KILL + POINTS_HEADSHOT_BONUS + Math.round(POINTS_STREAK_BONUS * 2));
    expect(pa.hp).toBe(100); // capped at the class maximum
    expect(sim.result(a).you).toMatchObject({ place: 1, kills: 2, deaths: 0, headshots: 1, bestStreak: 2, true67: 0, score: pa.score });
    // the dance ends
    step(sim, DANCE67_SECONDS * TICK_RATE);
    expect(pa.flags & PF.DANCE67).toBe(0);
    // roster mirrors the score board
    expect(sim.roster().find((r) => r.id === a)).toMatchObject({ kills: 2, deaths: 0, score: pa.score, streak: 2 });
  });

  it('other classes heal 15 per kill and overhealed cats do not heal', () => {
    const { sim, a, b } = duel('babcia', 'zmyk', 3);
    weaken(sim, b);
    sim.debugPlayer(a).hp = 50;
    sim.debugPlayer(a).lastDamageTick = sim.tick;
    tap(sim, a, bodyOf(sim, b));
    expect(sim.getPlayer(a)!.hp).toBe(50 + KILL_HEAL);

    const d2 = duel('psotka', 'zmyk');
    weaken(d2.sim, d2.b);
    d2.sim.debugPlayer(d2.a).hp = 150;
    tap(d2.sim, d2.a, bodyOf(d2.sim, d2.b));
    expect(d2.sim.getPlayer(d2.a)!.hp).toBeLessThanOrEqual(150);
    expect(d2.sim.getPlayer(d2.a)!.hp).toBeGreaterThan(149.9);
  });

  it('revenge, ended streak and killing a dancing cat', () => {
    const { sim, a, b } = duel('psotka', 'psotka');
    weaken(sim, b);
    tap(sim, a, bodyOf(sim, b));
    step(sim, RESPAWN_SECONDS * TICK_RATE + 2);
    expect(sim.getPlayer(b)!.alive).toBe(true);
    // B comes back and takes revenge while A is busy dancing and on a streak of 3
    place(sim, a, 5, 0);
    place(sim, b, 5, -10, Math.PI);
    sim.debugPlayer(a).streak = 3;
    weaken(sim, a);
    input(sim, a, { emote: 'floss' });
    step(sim);
    input(sim, a);
    expect(sim.playersNet().find((n) => n.id === a)!.emote).toBe('floss');
    const ev = tap(sim, b, bodyOf(sim, a));
    const kill = ofType(ev, 'kill')[0];
    expect(kill).toMatchObject({ by: b, on: a });
    expect(kill.flags & KF.REVENGE).toBe(KF.REVENGE);
    expect(kill.flags & KF.ENDED_STREAK).toBe(KF.ENDED_STREAK);
    expect(kill.flags & KF.WHILE_DANCING).toBe(KF.WHILE_DANCING);
    expect(kill.flags & KF.FIRST_BLOOD).toBe(0);
    expect(sim.getPlayer(a)!.streak).toBe(0);
    expect(sim.playersNet().find((n) => n.id === a)!.emote).toBe('');
  });

  it('airborne kills are flagged', () => {
    const { sim, a, b } = duel('psotka', 'zmyk');
    weaken(sim, b);
    input(sim, a, { buttons: BTN.JUMP });
    step(sim, 5);
    expect(sim.getPlayer(a)!.core.onGround).toBe(false);
    // jumping makes the rifle wildly inaccurate: get close
    place(sim, b, 5, -1.2);
    sim.getPlayer(a)!.core.onGround = false;
    const t = aim(sim, a, bodyOf(sim, b));
    input(sim, a, { ...t, buttons: BTN.FIRE | BTN.JUMP });
    const ev = step(sim);
    const kill = ofType(ev, 'kill')[0];
    expect(kill.flags & KF.AIRBORNE).toBe(KF.AIRBORNE);
  });

  it('blowing yourself up is a suicide', () => {
    const sim = mk();
    const a = join(sim, 'psotka', 'A');
    place(sim, a, 5, 0);
    draw(sim, a, SLOT.FISH);
    sim.debugPlayer(a).kills = 2;
    sim.debugPlayer(a).score = 500;
    sim.debugPlayer(a).hp = 10;
    input(sim, a, { pitch: -1.5, buttons: BTN.FIRE });
    let ev = step(sim);
    input(sim, a, { pitch: -1.5 });
    for (let i = 0; i < 200 && ofType(ev, 'kill').length === 0; i++) ev = step(sim);
    const kill = ofType(ev, 'kill')[0];
    expect(kill).toMatchObject({ by: a, on: a, cause: 'sledz', streak: 0, multi: 0 });
    expect(kill.flags & KF.SUICIDE).toBe(KF.SUICIDE);
    expect(sim.getPlayer(a)!.kills).toBe(1);
    expect(sim.getPlayer(a)!.score).toBe(500 - POINTS_KILL);
    expect(sim.selfNet(a)!.killerId).toBe(-1);
  });

  it('simultaneous shots trade kills', () => {
    const { sim, a, b } = duel('psotka', 'psotka');
    weaken(sim, a);
    weaken(sim, b);
    const ta = aim(sim, a, bodyOf(sim, b));
    const tb = aim(sim, b, bodyOf(sim, a));
    input(sim, a, { ...ta, buttons: BTN.FIRE });
    input(sim, b, { ...tb, buttons: BTN.FIRE });
    const ev = step(sim);
    const kills = ofType(ev, 'kill');
    expect(kills.length).toBe(2);
    expect(sim.getPlayer(a)!.alive).toBe(false);
    expect(sim.getPlayer(b)!.alive).toBe(false);
    expect(sim.getPlayer(a)!.kills).toBe(1);
    expect(sim.getPlayer(b)!.kills).toBe(1);
    // the posthumous frag does not start a streak
    expect(sim.getPlayer(b)!.streak).toBe(0);
  });

  it('TRUE SIX SEVEN: the seventh kill in a row melts the server', () => {
    const sim = mk({ fragLimit: 100 });
    const a = join(sim, 'psotka', 'A');
    const victims: number[] = [];
    for (let i = 0; i < 7; i++) victims.push(join(sim, 'zmyk', `V${i}`));
    const bystander = join(sim, 'babel', 'Widz');
    place(sim, a, 5, 0);
    place(sim, bystander, -20, -20);
    victims.forEach((v, i) => place(sim, v, -30 + i * 4, -30));
    sim.drainEvents();
    let score = 0;
    for (let i = 0; i < 7; i++) {
      const v = victims[i];
      place(sim, v, 5, -10);
      weaken(sim, v);
      const ev = tap(sim, a, bodyOf(sim, v));
      const kill = ofType(ev, 'kill')[0];
      expect(kill).toMatchObject({ by: a, on: v, streak: i + 1 });
      score += POINTS_KILL + Math.round(POINTS_STREAK_BONUS * (i + 1));
      if (i < 6) {
        expect(kill.flags & KF.TRUE67).toBe(0);
        expect(ofType(ev, 'true67').length).toBe(0);
        expect(sim.getPlayer(a)!.score).toBe(score);
        // the victim respawns later somewhere else; keep it out of the way and let the recoil settle
        step(sim, 45);
      } else {
        expect(kill.flags & KF.TRUE67).toBe(KF.TRUE67);
        expect(ofType(ev, 'true67')).toEqual([{ t: 'true67', by: a }]);
        expect(ev.findIndex((e) => e.t === 'true67')).toBeGreaterThan(ev.findIndex((e) => e.t === 'kill'));
        score += POINTS_TRUE67;
        expect(sim.getPlayer(a)!.score).toBe(score);
        expect(ofType(ev, 'powerup').some((e) => e.by === a && e.kind === 'mode67' && e.on)).toBe(true);
        expect(sim.selfNet(a)!.powerups.mode67).toBeCloseTo(6.7, 1);
        expect(sim.getPlayer(a)!.pw & PW.MODE67).toBe(PW.MODE67);
        // EVERY living cat dances
        for (const p of sim.getPlayers()) if (p.alive) expect(p.flags & PF.DANCE67).toBe(PF.DANCE67);
        expect(sim.getPlayer(bystander)!.flags & PF.DANCE67).toBe(PF.DANCE67);
        step(sim, 100);
        expect(sim.getPlayer(a)!.flags & PF.DANCE67).toBe(PF.DANCE67);
        step(sim, 20);
        expect(sim.getPlayer(bystander)!.flags & PF.DANCE67).toBe(0);
      }
      // park respawned victims away from the firing line
      for (const o of victims) if (sim.getPlayer(o)!.alive && o !== victims[i + 1]) place(sim, o, -30 + victims.indexOf(o) * 4, -30);
    }
    expect(sim.result(a).you).toMatchObject({ kills: 7, bestStreak: 7, true67: 1 });
    // kill number eight is just a kill
    step(sim, RESPAWN_SECONDS * TICK_RATE);
    const v = victims[0];
    place(sim, v, 5, -10);
    weaken(sim, v);
    const ev = tap(sim, a, bodyOf(sim, v));
    expect(ofType(ev, 'kill')[0].streak).toBe(8);
    expect(ofType(ev, 'kill')[0].flags & KF.TRUE67).toBe(0);
    expect(ofType(ev, 'true67').length).toBe(0);
  });

  it('result() ranks by kills, then fewer deaths', () => {
    const sim = mk();
    const a = join(sim, 'psotka', 'A');
    const b = join(sim, 'babel', 'B', true);
    const c = join(sim, 'zmyk', 'C');
    sim.debugPlayer(a).kills = 3;
    sim.debugPlayer(a).deaths = 5;
    sim.debugPlayer(b).kills = 3;
    sim.debugPlayer(b).deaths = 1;
    sim.debugPlayer(c).kills = 7;
    const r = sim.result(a);
    expect(r.mapId).toBe('testowa');
    expect(r.standings.map((s) => s.id)).toEqual([c, b, a]);
    expect(r.standings[1]).toMatchObject({ name: 'B', bot: true, classId: 'babel', kills: 3, deaths: 1 });
    expect(r.you!.place).toBe(3);
    expect(sim.result(999).you).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Emotes, chat, roster
// ---------------------------------------------------------------------------

describe('sim: social', () => {
  it('emotes start on the ground, replicate, block shooting and are cancelled by input', () => {
    const { sim, a, b } = duel('psotka', 'babel');
    input(sim, a, { emote: 'oiia' });
    let ev = step(sim);
    expect(ofType(ev, 'emote')).toEqual([{ t: 'emote', by: a, id: 'oiia' }]);
    expect(sim.playersNet().find((n) => n.id === a)!.emote).toBe('oiia');
    expect(sim.getPlayer(a)!.core.emoteT).toBe(secToTicks(3.2));
    // it runs out by itself
    input(sim, a);
    step(sim, secToTicks(3.2) - 1);
    expect(sim.playersNet().find((n) => n.id === a)!.emote).toBe('oiia');
    step(sim, 1);
    expect(sim.playersNet().find((n) => n.id === a)!.emote).toBe('');
    // moving cancels
    input(sim, a, { emote: 'loaf' });
    step(sim);
    expect(sim.getPlayer(a)!.core.emoteT).toBe(secToTicks(8));
    input(sim, a, { moveZ: 1 });
    step(sim);
    expect(sim.getPlayer(a)!.core.emote).toBe('');
    // firing cancels and shoots in the same tick
    place(sim, a, 5, 0);
    input(sim, a, { emote: 'sixseven' });
    step(sim);
    expect(sim.getPlayer(a)!.core.emoteT).toBe(secToTicks(2.2));
    ev = tap(sim, a, bodyOf(sim, b));
    expect(sim.getPlayer(a)!.core.emote).toBe('');
    expect(ofType(ev, 'shot').length).toBe(1);
    // not in the air, and unknown ids are ignored
    input(sim, a, { buttons: BTN.JUMP });
    step(sim, 3);
    input(sim, a, { emote: 'dab' });
    ev = step(sim);
    expect(ofType(ev, 'emote').length).toBe(0);
    step(sim, 90);
    input(sim, a, { emote: 'hack' as never });
    ev = step(sim);
    expect(ofType(ev, 'emote').length).toBe(0);
    for (const id of EMOTES) {
      input(sim, a, { emote: id });
      expect(ofType(step(sim), 'emote')[0].id).toBe(id);
      input(sim, a, { moveX: 1 });
      step(sim);
    }
  });

  it('chat is trimmed, cleaned, capped and rate limited', () => {
    const sim = mk();
    const a = join(sim, 'psotka', 'Ala');
    const bot = join(sim, 'zmyk', 'Bot', true);
    sim.drainEvents();
    sim.chat(a, '   six\u0000 seven\n  ');
    sim.chat(a, 'spam');
    sim.chat(a, '   ');
    sim.chat(999, 'duch');
    let ev = sim.drainEvents();
    expect(ev).toEqual([{ t: 'chat', by: a, name: 'Ala', text: 'six  seven', kind: 'chat' }]);
    step(sim, 29);
    sim.chat(a, 'za wczesnie');
    expect(sim.drainEvents().length).toBe(0);
    step(sim, 1);
    sim.chat(a, 'x'.repeat(500));
    sim.chat(bot, 'gg ez');
    ev = sim.drainEvents();
    expect(ev.length).toBe(2);
    expect((ev[0] as Extract<GameEvent, { t: 'chat' }>).text.length).toBe(120);
    expect(ev[1]).toMatchObject({ by: bot, name: 'Bot', text: 'gg ez', kind: 'bot' });
  });

  it('roster and rosterVersion follow joins, cosmetics, ping and leaves', () => {
    const sim = mk();
    const v0 = sim.rosterVersion;
    const a = join(sim, 'psotka', 'Ala');
    expect(sim.rosterVersion).toBe(v0 + 1);
    expect(sim.roster()).toEqual([{ id: a, name: 'Ala', classId: 'psotka', cosmetics: COSMETICS, bot: false, level: 1, kills: 0, deaths: 0, score: 0, streak: 0, ping: 0 }]);
    sim.setCosmetics(a, { hat: 'crown', skin: 'gold', title: 'sigma' });
    expect(sim.rosterVersion).toBe(v0 + 2);
    expect(sim.roster()[0].cosmetics).toEqual({ hat: 'crown', skin: 'gold', title: 'sigma' });
    sim.setPing(a, 42);
    expect(sim.rosterVersion).toBe(v0 + 3);
    expect(sim.roster()[0].ping).toBe(42);
    sim.setPing(a, 44); // jitter does not spam the roster
    expect(sim.rosterVersion).toBe(v0 + 3);
    step(sim, 50);
    expect(sim.rosterVersion).toBe(v0 + 3);
    sim.removePlayer(a);
    expect(sim.rosterVersion).toBe(v0 + 4);
    expect(sim.roster()).toEqual([]);
  });

  it('replication helpers return fresh, rounded, plain data', () => {
    const { sim, a, b } = duel('psotka', 'babel');
    input(sim, a, { yaw: 1.23456789, pitch: 0.123456789, moveZ: 1 });
    step(sim, 7);
    const n1 = sim.playersNet();
    const n2 = sim.playersNet();
    expect(n1).toEqual(n2);
    expect(n1).not.toBe(n2);
    expect(n1[0].pos).not.toBe(n2[0].pos);
    const me = n1.find((n) => n.id === a)!;
    expect(me.yaw).toBe(1.235);
    expect(me.pitch).toBe(0.123);
    for (const v of [...me.pos, ...me.vel]) expect(Math.round(v * 100) / 100).toBe(v);
    expect(me.flags & (PF.ALIVE | PF.GROUND)).toBe(PF.ALIVE | PF.GROUND);
    expect(me.w).toBe('miauk47');
    expect(me.hp).toBe(100);
    expect(JSON.parse(JSON.stringify(n1))).toEqual(n1);

    const self = sim.selfNet(a)!;
    const core = sim.getPlayer(a)!.core;
    expect(self.core).toEqual(core);
    expect(self.core).not.toBe(core);
    expect(self.core.pos).not.toBe(core.pos);
    expect(self.core.vel).not.toBe(core.vel);
    expect(self.core.ammo).not.toBe(core.ammo);
    expect(self.core.reserve).not.toBe(core.reserve);
    expect(self.core.weapons).not.toBe(core.weapons);
    self.core.ammo[0] = 0;
    self.core.pos.x = 999;
    expect(core.ammo[0]).toBe(30);
    expect(core.pos.x).not.toBe(999);
    expect(self).toMatchObject({ hp: 100, armor: 25, alive: true, respawnS: 0, killerId: -1, nextClass: 'psotka', pooped: 0, revealed: [] });
    expect(sim.selfNet(b)!.hp).toBe(180);

    const m = sim.matchNet();
    expect(m).toMatchObject({ phase: 'live', mapId: 'testowa', fragLimit: 30, podium: [], voteOptions: [], voteCounts: [], nextMap: '' });
    expect(m.timeLeft).toBeCloseTo(367 - 7 / 60, 1);
    expect(sim.pickupsNet().length).toBe(MAP.pickups.length);
    expect(sim.entsNet()).toEqual([]);
    expect(sim.world.map).toBe(MAP);
    expect(sim.map).toBe(MAP);
  });

  it('garbage input is sanitised', () => {
    const sim = mk();
    const a = join(sim, 'psotka');
    place(sim, a, 5, 0);
    sim.setInput(a, { seq: 1, moveX: NaN, moveZ: 99, yaw: Infinity, pitch: 50, buttons: 0, weapon: 77, emote: 'nope' as never, viewTick: NaN });
    sim.setInput(999, { seq: 1, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 0, emote: '', viewTick: -1 });
    step(sim, 30);
    const c = sim.getPlayer(a)!.core;
    for (const v of [c.pos.x, c.pos.y, c.pos.z, c.vel.x, c.vel.y, c.vel.z, c.yaw, c.pitch]) expect(Number.isFinite(v)).toBe(true);
    expect(c.pitch).toBeLessThanOrEqual(1.55);
    expect(c.weapon).toBe(0);
    expect(c.pos.z).toBeLessThan(-1); // moveZ was clamped to 1: it walked forward
  });
});

// ---------------------------------------------------------------------------
// Match flow
// ---------------------------------------------------------------------------

describe('sim: match phases', () => {
  it('warmup -> live -> end -> vote -> finished', () => {
    const sim = mk({ noWarmup: false, matchS: 12 });
    const a = join(sim, 'psotka', 'A');
    const b = join(sim, 'zmyk', 'B');
    const c = join(sim, 'babel', 'C');
    let ev = sim.drainEvents();
    expect(ofType(ev, 'phase')).toEqual([{ t: 'phase', phase: 'warmup', mapId: 'testowa' }]);
    expect(sim.matchNet()).toMatchObject({ phase: 'warmup', timeLeft: WARMUP_SECONDS });
    expect(sim.getPlayers().every((p) => p.alive)).toBe(true);

    // frozen during the countdown: no walking, no shooting - but looking around works
    const start = { ...sim.getPlayer(a)!.core.pos };
    input(sim, a, { moveZ: 1, yaw: 0.5, buttons: BTN.FIRE });
    ev = step(sim, 60);
    expect(sim.getPlayer(a)!.core.pos).toEqual(start);
    expect(sim.getPlayer(a)!.core.yaw).toBe(0.5);
    expect(sim.getPlayer(a)!.core.frozen).toBe(true);
    expect(ofType(ev, 'shot').length).toBe(0);
    // class changes apply at once in warmup
    sim.setClass(c, 'wasik');
    expect(sim.getPlayer(c)!.core.classId).toBe('wasik');
    expect(sim.getPlayer(c)!.hp).toBe(CLASSES.wasik.hp);
    expect(sim.matchNet().timeLeft).toBe(WARMUP_SECONDS - 1);
    input(sim, a);
    ev = step(sim, WARMUP_SECONDS * TICK_RATE - 61);
    expect(sim.matchNet().phase).toBe('warmup');
    expect(ofType(ev, 'phase').length).toBe(0);
    ev = step(sim, 1);
    expect(ofType(ev, 'phase')).toEqual([{ t: 'phase', phase: 'live', mapId: 'testowa' }]);
    expect(ofType(ev, 'announce')).toEqual([{ t: 'announce', key: 'fight', by: -1 }]);
    expect(sim.matchNet()).toMatchObject({ phase: 'live', timeLeft: 12 });
    // everybody starts the round protected
    expect(sim.getPlayers().every((p) => (p.flags & PF.SPAWN_PROT) !== 0)).toBe(true);

    // A scores once
    place(sim, a, 5, 0);
    place(sim, b, 5, -10);
    weaken(sim, b);
    ev = tap(sim, a, bodyOf(sim, b));
    expect(ofType(ev, 'kill').length).toBe(1);
    expect(sim.getPlayer(a)!.core.frozen).toBe(false);

    ev = step(sim, 2 * TICK_RATE - 3);
    expect(ofType(ev, 'announce').length).toBe(0);
    ev = step(sim, 1);
    expect(ofType(ev, 'announce')).toEqual([{ t: 'announce', key: 'last_ten', by: -1 }]);
    expect(sim.matchNet().timeLeft).toBe(10);
    ev = step(sim, 10 * TICK_RATE - 1);
    expect(sim.matchNet().phase).toBe('live');
    ev = step(sim, 1);

    // --- end: podium, frozen, the winner dances ---
    expect(ofType(ev, 'phase')).toEqual([{ t: 'phase', phase: 'end', mapId: 'testowa' }]);
    const m = sim.matchNet();
    expect(m).toMatchObject({ phase: 'end', timeLeft: END_SECONDS });
    expect(m.podium).toEqual([a, c, b]);
    expect(ofType(ev, 'emote')).toEqual([{ t: 'emote', by: a, id: 'sixseven' }]);
    expect(sim.playersNet().find((n) => n.id === a)!.emote).toBe('sixseven');
    expect(sim.getPlayers().every((p) => p.alive && p.core.frozen)).toBe(true);
    const r = sim.result(a);
    expect(r.standings.map((s) => s.id)).toEqual([a, c, b]);
    expect(r.you).toMatchObject({ place: 1, kills: 1 });
    expect(r.durationS).toBe(12);
    expect(sim.result(b).you).toMatchObject({ place: 3, deaths: 1 });
    // nothing can be shot any more, votes are not open yet
    place(sim, a, 5, 0);
    place(sim, c, 5, -10);
    ev = tap(sim, a, bodyOf(sim, c));
    expect(ofType(ev, 'shot').length).toBe(0);
    sim.vote(a, 0);
    ev = step(sim, END_SECONDS * TICK_RATE - 3);
    expect(sim.matchNet().phase).toBe('end');
    // still dancing (the emote restarts for the whole ceremony)
    expect(sim.playersNet().find((n) => n.id === a)!.emote).toBe('sixseven');
    expect(ofType(ev, 'emote').length).toBeGreaterThanOrEqual(3);
    ev = step(sim, 1);

    // --- vote ---
    expect(ofType(ev, 'phase')).toEqual([{ t: 'phase', phase: 'vote', mapId: 'testowa' }]);
    let v = sim.matchNet();
    expect(v).toMatchObject({ phase: 'vote', timeLeft: VOTE_SECONDS, nextMap: '' });
    expect(v.podium).toEqual([a, c, b]);
    expect(v.voteOptions.length).toBe(3);
    expect(new Set(v.voteOptions).size).toBe(3);
    for (const o of v.voteOptions) expect(POOL).toContain(o);
    expect(v.voteCounts).toEqual([0, 0, 0]);
    sim.vote(a, 1);
    sim.vote(b, 1);
    sim.vote(c, 0);
    expect(sim.matchNet().voteCounts).toEqual([1, 2, 0]);
    sim.vote(c, 2); // changed its mind
    sim.vote(c, 7); // invalid: ignored
    sim.vote(c, -1);
    sim.vote(c, 0.5);
    sim.vote(999, 0);
    expect(sim.matchNet().voteCounts).toEqual([0, 2, 1]);
    step(sim, VOTE_SECONDS * TICK_RATE - 1);
    expect(sim.finished).toBe(false);
    expect(sim.nextMapId).toBe('');
    step(sim, 1);
    expect(sim.finished).toBe(true);
    v = sim.matchNet();
    expect(sim.nextMapId).toBe(v.voteOptions[1]);
    expect(v.nextMap).toBe(v.voteOptions[1]);
    expect(v.timeLeft).toBe(0);
    // a finished sim does not move any more
    const tick = sim.tick;
    step(sim, 10);
    expect(sim.tick).toBe(tick);
  });

  it('announces the last minute', () => {
    const sim = mk({ matchS: 62 });
    join(sim, 'psotka');
    const first = sim.drainEvents();
    expect(ofType(first, 'phase')).toEqual([{ t: 'phase', phase: 'live', mapId: 'testowa' }]);
    expect(ofType(first, 'announce')).toEqual([{ t: 'announce', key: 'fight', by: -1 }]);
    let ev = step(sim, 2 * TICK_RATE - 1);
    expect(ofType(ev, 'announce').length).toBe(0);
    ev = step(sim, 1);
    expect(ofType(ev, 'announce')).toEqual([{ t: 'announce', key: 'one_minute', by: -1 }]);
    ev = step(sim, 50 * TICK_RATE);
    expect(ofType(ev, 'announce')).toEqual([{ t: 'announce', key: 'last_ten', by: -1 }]);
  });

  it('the frag limit ends the match early', () => {
    const { sim, a, b } = duel('psotka', 'zmyk', 10, { fragLimit: 2 });
    weaken(sim, b);
    let ev = tap(sim, a, bodyOf(sim, b));
    expect(sim.matchNet().phase).toBe('live');
    step(sim, RESPAWN_SECONDS * TICK_RATE + 2);
    place(sim, b, 5, -10);
    weaken(sim, b);
    const t = aim(sim, a, bodyOf(sim, b));
    input(sim, a, { ...t, buttons: BTN.FIRE });
    ev = step(sim);
    expect(ofType(ev, 'kill').length).toBe(1);
    expect(ofType(ev, 'phase')).toEqual([{ t: 'phase', phase: 'end', mapId: 'testowa' }]);
    const m = sim.matchNet();
    expect(m.phase).toBe('end');
    expect(m.podium).toEqual([a, b]);
    // the dead cat is put back on its paws for the ceremony
    expect(sim.getPlayer(b)!.alive).toBe(true);
    expect(sim.result(a).durationS).toBeLessThan(10);
  });

  it('vote: ties and empty votes pick randomly among the candidates, small pools offer fewer maps', () => {
    const toVote = (over: Partial<SimOptions>): { sim: GameSim; ids: number[] } => {
      const sim = mk({ matchS: 1, ...over });
      const ids = [join(sim, 'psotka', 'A'), join(sim, 'psotka', 'B')];
      step(sim, (1 + END_SECONDS) * TICK_RATE);
      expect(sim.matchNet().phase).toBe('vote');
      return { sim, ids };
    };
    // nobody votes
    const winners = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const { sim } = toVote({ seed });
      const options = sim.matchNet().voteOptions;
      step(sim, VOTE_SECONDS * TICK_RATE);
      expect(sim.finished).toBe(true);
      expect(options).toContain(sim.nextMapId);
      winners.add(sim.nextMapId);
    }
    expect(winners.size).toBeGreaterThan(1);
    // a tie between option 0 and 2: never option 1
    for (let seed = 1; seed <= 8; seed++) {
      const { sim, ids } = toVote({ seed });
      const options = sim.matchNet().voteOptions;
      sim.vote(ids[0], 0);
      sim.vote(ids[1], 2);
      step(sim, VOTE_SECONDS * TICK_RATE);
      expect([options[0], options[2]]).toContain(sim.nextMapId);
    }
    // small pools
    const two = toVote({ mapPool: ['pokoj', 'kosmos', 'pokoj'] });
    expect(two.sim.matchNet().voteOptions.slice().sort()).toEqual(['kosmos', 'pokoj']);
    const none = toVote({ mapPool: [] });
    expect(none.sim.matchNet().voteOptions).toEqual([]);
    step(none.sim, VOTE_SECONDS * TICK_RATE);
    expect(none.sim.nextMapId).toBe('testowa');
  });
});

// ---------------------------------------------------------------------------
// Lag compensation
// ---------------------------------------------------------------------------

describe('sim: lag compensation', () => {
  function scenario(): { sim: GameSim; a: number; b: number; trail: Map<number, Vec3> } {
    const sim = mk();
    const a = join(sim, 'psotka', 'A');
    const b = join(sim, 'zmyk', 'B');
    place(sim, a, 5, 10);
    place(sim, b, -5, -5, 0);
    const trail = new Map<number, Vec3>();
    for (let i = 0; i < 80; i++) {
      input(sim, b, { moveX: 1 }); // strafes right (+x) at full speed
      step(sim);
      trail.set(sim.tick, { ...sim.getPlayer(b)!.core.pos });
    }
    return { sim, a, b, trail };
  }
  const bodyAt = (p: Vec3): Vec3 => ({ x: p.x, y: p.y + 0.55 * CLASSES.zmyk.scale, z: p.z });

  function shootAt(s: ReturnType<typeof scenario>, target: Vec3, viewTick: number): GameEvent[] {
    const t = aim(s.sim, s.a, target);
    input(s.sim, s.a, { ...t, buttons: BTN.FIRE, viewTick });
    input(s.sim, s.b, { moveX: 1 });
    return step(s.sim);
  }

  it('a shot aimed at where the target WAS hits when viewTick says so', () => {
    const s = scenario();
    const past = s.sim.tick - 12;
    const was = s.trail.get(past)!;
    const now = s.sim.getPlayer(s.b)!.core.pos;
    expect(now.x - was.x).toBeGreaterThan(1); // the target really moved on
    const ev = shootAt(s, bodyAt(was), past);
    const hit = ofType(ev, 'hit');
    expect(hit.length).toBe(1);
    expect(hit[0]).toMatchObject({ by: s.a, on: s.b });
    expect(hit[0].pos[0]).toBeCloseTo(was.x, 0);
  });

  it('the same shot without lag compensation misses', () => {
    const s = scenario();
    const was = s.trail.get(s.sim.tick - 12)!;
    expect(ofType(shootAt(s, bodyAt(was), -1), 'hit').length).toBe(0);
    // and aiming at the present position with a stale viewTick misses too
    const s2 = scenario();
    const now = { ...s2.sim.getPlayer(s2.b)!.core.pos };
    expect(ofType(shootAt(s2, bodyAt(now), s2.sim.tick - 12), 'hit').length).toBe(0);
  });

  it('fractional view ticks interpolate, ancient ones clamp to the history length', () => {
    const s = scenario();
    const t0 = s.sim.tick - 20;
    const p0 = s.trail.get(t0)!;
    const p1 = s.trail.get(t0 + 1)!;
    const mid = { x: (p0.x + p1.x) / 2, y: p0.y, z: (p0.z + p1.z) / 2 };
    expect(ofType(shootAt(s, bodyAt(mid), t0 + 0.5), 'hit').length).toBe(1);

    const s2 = scenario();
    // the shot is resolved one tick later; the oldest kept sample is LAGCOMP_TICKS - 1 ticks before that
    const oldest = s2.sim.tick + 1 - (LAGCOMP_TICKS - 1);
    expect(ofType(shootAt(s2, bodyAt(s2.trail.get(oldest)!), 3), 'hit').length).toBe(1);
    const s3 = scenario();
    expect(ofType(shootAt(s3, bodyAt(s3.trail.get(3)!), 3), 'hit').length).toBe(0);
  });

  it('a repeated command keeps its lag compensation offset', () => {
    const s = scenario();
    const past = s.sim.tick - 12;
    const t = aim(s.sim, s.a, bodyAt(s.trail.get(past)!));
    input(s.sim, s.a, { ...t, viewTick: past - 1 });
    input(s.sim, s.b, { moveX: 1 });
    step(s.sim);
    // no new command for A: the old one repeats, its viewTick advances by one tick
    expect(s.sim.debugPlayer(s.a).cmd.viewTick).toBe(past - 1);
    input(s.sim, s.b, { moveX: 1 });
    step(s.sim);
    expect(s.sim.debugPlayer(s.a).cmd.viewTick).toBe(past);
  });
});

// ---------------------------------------------------------------------------
// Determinism, fuzz, performance
// ---------------------------------------------------------------------------

interface FuzzState {
  yaw: number;
  pitch: number;
  buttons: number;
  mx: number;
  mz: number;
  weapon: number;
}

function drive(sim: GameSim, ids: number[], states: FuzzState[], rng: Rng, seqBase: number): void {
  for (let k = 0; k < ids.length; k++) {
    const s = states[k];
    if (rng.chance(0.06)) {
      s.yaw = rng.range(-Math.PI, Math.PI);
      s.pitch = rng.range(-0.6, 0.4);
    }
    if (rng.chance(0.12)) {
      s.buttons = rng.int(256);
      s.mx = rng.int(3) - 1;
      s.mz = rng.int(3) - 1;
    }
    if (rng.chance(0.03)) s.weapon = rng.int(7) - 1;
    const emote = rng.chance(0.004) ? rng.pick(EMOTES) : '';
    if (rng.chance(0.03)) continue; // dropped packet: the sim repeats the last command
    sim.setInput(ids[k], { seq: seqBase + k, moveX: s.mx, moveZ: s.mz, yaw: s.yaw, pitch: s.pitch, buttons: s.buttons, weapon: s.weapon, emote, viewTick: rng.chance(0.5) ? sim.tick - rng.range(0, 20) : -1 });
  }
}

function fuzzSim(seed: number, players: number, over: Partial<SimOptions> = {}): { sim: GameSim; ids: number[]; states: FuzzState[]; rng: Rng } {
  const sim = mk({ seed, fragLimit: 100000, ...over });
  const ids: number[] = [];
  for (let i = 0; i < players; i++) ids.push(join(sim, CLASS_IDS[i % CLASS_IDS.length], `Kot${i}`, i % 2 === 0));
  const states = ids.map(() => ({ yaw: 0, pitch: 0, buttons: 0, mx: 0, mz: 0, weapon: 0 }));
  return { sim, ids, states, rng: new Rng(seed * 7919 + 13) };
}

function fingerprint(sim: GameSim, ids: number[]): string {
  return JSON.stringify({ tick: sim.tick, players: sim.playersNet(), ents: sim.entsNet(), pickups: sim.pickupsNet(), match: sim.matchNet(), roster: sim.roster(), selves: ids.map((id) => sim.selfNet(id)) });
}

describe('sim: determinism', () => {
  it('two sims with the same seed and inputs stay identical for 2000 ticks', () => {
    const run = (seed: number): { prints: string[]; events: number } => {
      const f = fuzzSim(seed, 8);
      const prints: string[] = [];
      let events = 0;
      let eventPrint = '';
      for (let t = 0; t < 2000; t++) {
        drive(f.sim, f.ids, f.states, f.rng, t * 16);
        f.sim.step();
        const ev = f.sim.drainEvents();
        events += ev.length;
        if (ev.length > 0) eventPrint = JSON.stringify(ev);
        if (t % 100 === 99) prints.push(fingerprint(f.sim, f.ids) + eventPrint);
      }
      return { prints, events };
    };
    const a = run(67);
    const b = run(67);
    const c = run(68);
    expect(a.events).toBeGreaterThan(500);
    expect(a.events).toBe(b.events);
    expect(a.prints).toEqual(b.prints);
    expect(a.prints[a.prints.length - 1]).not.toBe(c.prints[c.prints.length - 1]);
  });
});

describe('sim: fuzz', () => {
  function checkInvariants(sim: GameSim, ids: number[]): void {
    for (const n of sim.playersNet()) {
      for (const v of [...n.pos, ...n.vel, n.yaw, n.pitch, n.hp, n.flags, n.pw]) expect(Number.isFinite(v)).toBe(true);
      expect(n.hp).toBeGreaterThanOrEqual(0);
      expect(n.hp).toBeLessThanOrEqual(MAX_OVERHEAL);
      expect(n.pos[0]).toBeGreaterThanOrEqual(-41);
      expect(n.pos[0]).toBeLessThanOrEqual(41);
      expect(n.pos[2]).toBeGreaterThanOrEqual(-41);
      expect(n.pos[2]).toBeLessThanOrEqual(41);
      expect(n.pos[1]).toBeGreaterThanOrEqual(-10.5);
      expect((n.flags & PF.ALIVE) !== 0).toBe(n.hp > 0);
    }
    for (const id of ids) {
      const p = sim.getPlayer(id);
      const self = sim.selfNet(id);
      if (!p || !self) continue;
      expect(p.hp).toBeLessThanOrEqual(MAX_OVERHEAL);
      expect(p.armor).toBeGreaterThanOrEqual(0);
      expect(p.armor).toBeLessThanOrEqual(MAX_ARMOR);
      expect(p.kills).toBeGreaterThanOrEqual(0);
      expect(p.score).toBeGreaterThanOrEqual(0);
      expect(p.alive ? p.hp > 0 : p.hp === 0).toBe(true);
      const c = p.core;
      for (const v of [c.shots, c.spin, c.crouch, c.speedMul, c.fireCd, c.reloadT, c.switchT, c.abilityCd, c.abilityT, c.emoteT]) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
      }
      expect(c.weapon).toBeGreaterThanOrEqual(0);
      expect(c.weapon).toBeLessThan(6);
      for (let s = 0; s < 6; s++) {
        expect(Number.isInteger(c.ammo[s]) && c.ammo[s] >= 0).toBe(true);
        expect(Number.isInteger(c.reserve[s]) && c.reserve[s] >= 0).toBe(true);
      }
      expect(c.ammo[0]).toBeLessThanOrEqual(WEAPONS[CLASSES[c.classId].loadout[0]].clip);
      expect(self.respawnS).toBeGreaterThanOrEqual(0);
      expect(self.respawnS).toBeLessThanOrEqual(RESPAWN_SECONDS);
    }
    const ents = sim.entsNet();
    expect(ents.length).toBeLessThan(120);
    for (const e of ents) for (const v of [...e.pos, ...e.vel]) expect(Number.isFinite(v)).toBe(true);
  }

  it('6000 ticks of random inputs for 8 cats: no exceptions, no NaN, sane state', () => {
    const f = fuzzSim(4242, 8, { matchS: 600 });
    const seen = new Set<string>();
    const causes = new Set<string>();
    for (let t = 0; t < 6000; t++) {
      drive(f.sim, f.ids, f.states, f.rng, t * 16);
      if (f.rng.chance(0.002)) f.sim.setClass(f.rng.pick(f.ids), f.rng.pick(CLASS_IDS));
      if (f.rng.chance(0.002)) f.sim.chat(f.rng.pick(f.ids), 'six seven');
      if (f.rng.chance(0.001)) f.sim.setPing(f.rng.pick(f.ids), f.rng.int(300));
      f.sim.step();
      for (const e of f.sim.drainEvents()) {
        seen.add(e.t);
        if (e.t === 'kill') {
          causes.add(e.cause);
          expect(f.ids).toContain(e.by);
          expect(f.ids).toContain(e.on);
        }
        if (e.t === 'hit') {
          expect(e.dmg).toBeGreaterThan(0);
          expect(Number.isFinite(e.dmg)).toBe(true);
        }
        if (e.t === 'shot') for (const p of e.e) for (const v of p) expect(Number.isFinite(v)).toBe(true);
      }
      if (t % 10 === 0) checkInvariants(f.sim, f.ids);
    }
    checkInvariants(f.sim, f.ids);
    expect(f.sim.matchNet().phase).toBe('live');
    for (const t of ['shot', 'hit', 'kill', 'explode', 'spawn', 'reload', 'switch', 'jump', 'ability', 'impact', 'emote', 'minearm', 'chat']) expect(seen).toContain(t);
    expect(causes.size).toBeGreaterThan(1);
    const total = f.sim.roster().reduce((n, r) => n + r.deaths, 0);
    expect(total).toBeGreaterThan(0); // random paws rarely hit: 1 to 8 naps depending on the seed
  });

  it('random inputs through a whole match including players coming and going', () => {
    const f = fuzzSim(99, 6, { matchS: 30, noWarmup: false, fragLimit: 5 });
    let guard = 0;
    while (!f.sim.finished && guard++ < 20000) {
      drive(f.sim, f.ids, f.states, f.rng, guard * 16);
      if (f.rng.chance(0.003) && f.ids.length > 2) {
        const k = f.rng.int(f.ids.length);
        f.sim.removePlayer(f.ids[k]);
        f.ids.splice(k, 1);
        f.states.splice(k, 1);
      }
      if (f.rng.chance(0.003) && f.ids.length < 10) {
        f.ids.push(join(f.sim, f.rng.pick(CLASS_IDS), `Nowy${guard}`));
        f.states.push({ yaw: 0, pitch: 0, buttons: 0, mx: 0, mz: 0, weapon: 0 });
      }
      if (f.rng.chance(0.01)) f.sim.vote(f.rng.pick(f.ids), f.rng.int(4));
      f.sim.step();
      f.sim.drainEvents();
      if (guard % 10 === 0) checkInvariants(f.sim, f.ids);
    }
    expect(f.sim.finished).toBe(true);
    expect(POOL).toContain(f.sim.nextMapId);
    const r = f.sim.result(f.ids[0]);
    expect(r.standings.length).toBe(f.ids.length);
    for (let i = 1; i < r.standings.length; i++) expect(r.standings[i - 1].kills).toBeGreaterThanOrEqual(r.standings[i].kills);
  });

  it('stays well inside the tick budget with 12 cats', () => {
    const f = fuzzSim(7, 12, { matchS: 600 });
    for (let t = 0; t < 600; t++) {
      drive(f.sim, f.ids, f.states, f.rng, t * 16);
      f.sim.step();
      f.sim.drainEvents();
    }
    let best = Infinity;
    for (let batch = 0; batch < 4; batch++) {
      const t0 = performance.now();
      for (let t = 0; t < 1000; t++) {
        drive(f.sim, f.ids, f.states, f.rng, 100000 + (batch * 1000 + t) * 16);
        f.sim.step();
        f.sim.drainEvents();
      }
      best = Math.min(best, (performance.now() - t0) / 1000);
    }
    // budget: 0.4 ms per tick (the best batch is used so a busy CI machine does not flake)
    expect(best).toBeLessThan(0.4);
  });
});
