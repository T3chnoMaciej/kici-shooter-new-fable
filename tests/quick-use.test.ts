/** Kici-Shooter 67 - one-button throws, mines and cucumber hits, played through the real player step. */
import { describe, expect, it } from 'vitest';
import type { InputSample } from '../src/client/contracts';
import { QuickUse } from '../src/client/quick-use';
import { buildCollisionWorld } from '../src/shared/collision';
import { stubArena } from '../src/shared/maps/kit';
import { createPlayerCore, newStepOutput, resetStepOutput, stepPlayer } from '../src/shared/player-step';
import { BTN, SLOT, type PlayerCore } from '../src/shared/types';

const map = stubArena('stub', 'Stub');
const world = buildCollisionWorld(map);

function hands(gun = 0) {
  const core: PlayerCore = createPlayerCore('psotka');
  [core.pos.x, core.pos.y, core.pos.z] = map.spawns[0].pos;
  const q = new QuickUse();
  const out = newStepOutput();
  let seq = 0;
  const log: { t: number; w: string }[] = [];
  const st = { gun, buttons: 0 };
  const run = (ticks: number): void => {
    for (let i = 0; i < ticks; i++) {
      const s: InputSample = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: st.buttons, weapon: st.gun, emote: '' };
      q.apply(s, core, true);
      resetStepOutput(out);
      stepPlayer(core, { seq: ++seq, viewTick: -1, ...s }, world, out);
      for (const f of out.fires) log.push({ t: seq, w: f.weapon });
    }
  };
  run(60);
  return { core, q, run, log, st, now: () => seq };
}

describe('quick use', () => {
  it('throws exactly one herring and the gun that was held comes back, within a second', () => {
    for (const gun of [SLOT.PRIMARY, SLOT.SIDEARM]) {
      const h = hands(gun);
      const t0 = h.now();
      h.q.start(SLOT.FISH, true);
      h.q.release(SLOT.FISH);
      h.run(60);
      expect(h.log.map((x) => x.w)).toEqual(['sledz']);
      expect(h.log[0].t - t0).toBeLessThan(26);
      expect([h.core.weapon, h.core.switchTo, h.q.active, h.core.ammo[SLOT.FISH]]).toEqual([gun, -1, false, 1]);
    }
  });

  it('holds the herring while the button is down, and the trigger in the other paw waits', () => {
    const h = hands();
    h.st.buttons = BTN.FIRE;
    h.run(1);
    h.log.length = 0;
    h.q.start(SLOT.FISH, true);
    h.run(200);
    expect(h.log).toEqual([]);
    h.q.release(SLOT.FISH);
    h.run(10);
    expect(h.log.map((x) => x.w)).toEqual(['sledz']);
    h.run(60);
    expect(h.log[1].w).toBe('miauk47'); // still held: the rifle goes on
  });

  it('the last herring from the pistol comes back to the pistol', () => {
    const h = hands(SLOT.SIDEARM);
    h.core.ammo[SLOT.FISH] = 1;
    h.q.start(SLOT.FISH, false);
    h.run(90);
    expect([h.log.length, h.core.weapon, h.core.ammo[SLOT.FISH]]).toEqual([1, SLOT.SIDEARM, 0]);
  });

  it('two presses in a row throw two, a mine is planted, a cucumber swings once', () => {
    const h = hands();
    h.q.start(SLOT.FISH, false);
    h.run(26);
    h.q.start(SLOT.FISH, false);
    h.run(150);
    h.q.start(SLOT.MINE, false);
    h.run(80);
    h.q.start(SLOT.MELEE, false);
    h.run(80);
    expect(h.log.map((x) => x.w)).toEqual(['sledz', 'sledz', 'kupa', 'ogorek']);
    expect([h.core.weapon, h.q.active]).toEqual([SLOT.PRIMARY, false]);
  });
});
