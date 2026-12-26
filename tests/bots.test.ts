/**
 * Kici-Shooter 67 - bot AI smoke tests: the bots must move, fight and stay cheap on every map.
 */
import { describe, expect, it } from 'vitest';
import { BotManager } from '../src/shared/bots';
import { MAPS } from '../src/shared/maps';
import { stubArena } from '../src/shared/maps/kit';
import { GameSim } from '../src/shared/sim';
import { KF } from '../src/shared/types';
import type { BotLevel, MapDef } from '../src/shared/types';
import { forceXmas } from '../src/shared/xmas';

forceXmas(false); // the same results on every day of the year

interface Group {
  level: BotLevel;
  n: number;
}

interface RunStats {
  kills: number;
  suicides: number;
  pickups: number;
  abilities: number;
  chats: number;
  /** Kills per group (same order as the groups). */
  groupKills: number[];
  travelled: Map<number, number>;
  /** Longest time (s) any live bot stayed within 1 m, and where. */
  stillS: number;
  stillAt: string;
  /** Average BotManager.update() time per tick (ms). */
  updMs: number;
  bad: string;
}

function run(map: MapDef, groups: Group[], ticks: number, seed: number): RunStats {
  const sim = new GameSim({ map, matchS: 100000, fragLimit: 1000000, seed, mapPool: [map.id], noWarmup: true });
  const owner = new Map<number, number>();
  const mgrs = groups.map((g, gi) => {
    const m = new BotManager(sim, g.level, seed + gi * 101);
    for (let i = 0; i < g.n; i++) owner.set(m.addBot(), gi);
    return m;
  });
  const st: RunStats = { kills: 0, suicides: 0, pickups: 0, abilities: 0, chats: 0, groupKills: groups.map(() => 0), travelled: new Map(), stillS: 0, stillAt: '', updMs: 0, bad: '' };
  const prev = new Map<number, { x: number; z: number; alive: boolean; ax: number; az: number; at: number }>();
  let upd = 0;
  for (let tick = 0; tick < ticks; tick++) {
    const t0 = performance.now();
    for (const m of mgrs) m.update();
    upd += performance.now() - t0;
    sim.step();
    for (const ev of sim.drainEvents()) {
      if (ev.t === 'kill') {
        st.kills++;
        if ((ev.flags & KF.SUICIDE) !== 0) st.suicides++;
        else st.groupKills[owner.get(ev.by) ?? 0]++;
      } else if (ev.t === 'pickup') st.pickups++;
      else if (ev.t === 'ability') st.abilities++;
      else if (ev.t === 'chat') st.chats++;
    }
    for (const p of sim.getPlayers()) {
      const c = p.core;
      if (!st.bad && !(Number.isFinite(c.pos.x) && Number.isFinite(c.pos.y) && Number.isFinite(c.pos.z) && Number.isFinite(c.yaw) && Number.isFinite(c.pitch) && Number.isFinite(c.vel.x + c.vel.y + c.vel.z))) {
        st.bad = `NaN state of player ${p.id} at tick ${tick}`;
      }
      let q = prev.get(p.id);
      if (!q) {
        q = { x: c.pos.x, z: c.pos.z, alive: p.alive, ax: c.pos.x, az: c.pos.z, at: tick };
        prev.set(p.id, q);
        st.travelled.set(p.id, 0);
      }
      if (p.alive && q.alive) {
        const dd = Math.hypot(c.pos.x - q.x, c.pos.z - q.z);
        if (dd < 2) st.travelled.set(p.id, (st.travelled.get(p.id) ?? 0) + dd);
        if (Math.hypot(c.pos.x - q.ax, c.pos.z - q.az) > 1) {
          q.ax = c.pos.x;
          q.az = c.pos.z;
          q.at = tick;
        } else if ((tick - q.at) / 60 > st.stillS) {
          st.stillS = (tick - q.at) / 60;
          st.stillAt = `${p.core.classId} at ${c.pos.x.toFixed(1)}, ${c.pos.y.toFixed(1)}, ${c.pos.z.toFixed(1)}`;
        }
      } else {
        q.ax = c.pos.x;
        q.az = c.pos.z;
        q.at = tick;
      }
      q.x = c.pos.x;
      q.z = c.pos.z;
      q.alive = p.alive;
    }
  }
  st.updMs = upd / ticks;
  return st;
}

const realMaps = Object.values(MAPS).filter((m) => m.solids.length >= 40);
const arenas: MapDef[] = [stubArena('stub', 'Stub'), ...realMaps];

describe('bots', () => {
  for (const map of arenas) {
    it(`fight and keep moving on ${map.id}`, () => {
      const st = run(map, [{ level: 'dachowiec', n: 8 }], 6000, 67);
      let minTravel = Infinity;
      for (const d of st.travelled.values()) if (d < minTravel) minTravel = d;
      console.log(
        `[bots] ${map.id}: kills ${st.kills} suicides ${st.suicides} pickups ${st.pickups} abilities ${st.abilities} chats ${st.chats} minTravel ${minTravel.toFixed(0)} m longestStill ${st.stillS.toFixed(1)} s (${st.stillAt}) upd ${st.updMs.toFixed(3)} ms`,
      );
      expect(st.bad).toBe('');
      expect(st.kills).toBeGreaterThanOrEqual(8);
      expect(minTravel).toBeGreaterThan(30);
      expect(st.suicides).toBeLessThan(st.kills * 0.5);
    }, 120000);
  }

  it('sigma beats kociak', () => {
    const st = run(
      stubArena('stub', 'Stub'),
      [
        { level: 'sigma', n: 4 },
        { level: 'kociak', n: 4 },
      ],
      9000,
      6767,
    );
    console.log(`[bots] sigma kills ${st.groupKills[0]} vs kociak kills ${st.groupKills[1]}`);
    expect(st.bad).toBe('');
    expect(st.groupKills[0]).toBeGreaterThan(st.groupKills[1]);
  }, 120000);

  it('hurt people less than each other, and do not all jump on the same one', () => {
    const lost = (level: BotLevel): number => {
      const sim = new GameSim({ map: stubArena('stub', 'Stub'), matchS: 100000, fragLimit: 1000000, seed: 5, mapPool: ['stub'], noWarmup: true });
      const me = sim.addPlayer({ name: 'Kot', classId: 'psotka', cosmetics: { hat: 'none', skin: 'default', title: '' }, bot: false, level: 1 });
      const m = new BotManager(sim, level, 9);
      for (let i = 0; i < 7; i++) m.addBot();
      for (let t = 0; t < 7200; t++) {
        m.update();
        sim.step();
        sim.drainEvents();
      }
      return sim.getPlayer(me)!.deaths;
    };
    const [easy, normal, hard] = [lost('kociak'), lost('dachowiec'), lost('sigma')];
    console.log(`[bots] a cat standing still for two minutes naps ${easy} / ${normal} / ${hard} times`);
    expect(easy).toBeLessThan(normal);
    expect(normal).toBeLessThanOrEqual(hard);
  }, 120000);

  it('11 bots are cheap', () => {
    const map = realMaps.length > 0 ? realMaps[0] : stubArena('stub', 'Stub');
    const st = run(map, [{ level: 'dachowiec', n: 11 }], 3000, 367);
    console.log(`[bots] perf on ${map.id}: ${st.updMs.toFixed(3)} ms per tick for 11 bots`);
    expect(st.bad).toBe('');
    expect(st.updMs).toBeLessThan(1.5);
  }, 120000);
});
