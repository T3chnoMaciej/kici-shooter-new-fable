/** Kici-Shooter 67 - reading pads, walking over buttons, aim assist: the parts that need no browser. */
import { describe, expect, it } from 'vitest';
import { aimAssist } from '../src/client/aim-assist';
import { newPadState, readPad, stickPush } from '../src/client/gamepad';
import { pickNext } from '../src/client/pad-nav';
import type { WorldView } from '../src/client/contracts';
import { DEFAULT_PAD, defaultSettings, loadSettings, type Settings } from '../src/client/store';
import { PF } from '../src/shared/types';

const btns = (n: number, down: number[] = []): { pressed: boolean; value: number }[] => Array.from({ length: n }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 }));

describe('readPad', () => {
  it('takes the standard layout as it is', () => {
    const s = readPad({ id: 'DualSense', mapping: 'standard', axes: [0.1, -1, 0.5, 0.2], buttons: btns(18, [0, 17]) }, newPadState());
    expect([s.lx, s.ly, s.rx, s.ry]).toEqual([0.1, -1, 0.5, 0.2]);
    expect(s.down.flatMap((d, i) => (d ? [i] : []))).toEqual([0, 17]);
  });

  it('understands an unmapped DualSense: buttons, right stick and the d-pad that is an axis', () => {
    const s = readPad({ id: '054c-0ce6-DualSense Wireless Controller', mapping: '', axes: [0, 0, -1, 0.7, -0.4, -1, -1, 1], buttons: btns(13, [2, 3, 10]) }, newPadState());
    expect([s.rx, s.ry]).toEqual([0.7, -0.4]);
    expect(s.down.flatMap((d, i) => (d ? [i] : []))).toEqual([2, 3, 13, 14, 16]);
  });

  it('a resting trigger that reads half pressed does not fire, a held one does not flutter', () => {
    const st = newPadState();
    const pad = (v: number) => {
      const buttons = btns(17);
      buttons[7] = { pressed: v > 0, value: v };
      return { id: 'x', mapping: 'standard', axes: [0, 0, 0, 0], buttons };
    };
    expect(readPad(pad(0.5), st).down[7]).toBe(false);
    expect(readPad(pad(0.6), st).down[7]).toBe(true);
    expect(readPad(pad(0.53), st).down[7]).toBe(true);
    expect(readPad(pad(0.5), st).down[7]).toBe(false);
  });

  it('a drifting stick stands still and the rim is full speed', () => {
    expect(stickPush(0.08, -0.09)).toBe(0);
    expect(stickPush(0.7, 0.7)).toBe(1);
    expect(stickPush(0.5, 0)).toBeGreaterThan(0.3);
  });
});

describe('pickNext', () => {
  const r = (left: number, top: number, width = 100, height = 40): DOMRect => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
  it('stays in the row / column and never goes backwards', () => {
    const rects = [r(0, 0), r(120, 0), r(240, 0), r(0, 60), r(130, 58)];
    expect(pickNext(rects[0], rects.slice(1), 'right') + 1).toBe(1);
    expect(pickNext(rects[1], [rects[0], rects[2], rects[3], rects[4]], 'down')).toBe(3);
    expect(pickNext(rects[0], rects.slice(1), 'up')).toBe(-1);
    expect(pickNext(rects[2], rects.slice(0, 2), 'left')).toBe(1);
  });
});

describe('aim assist', () => {
  const view = (x: number, z: number, flags: number = PF.ALIVE): WorldView =>
    ({ players: new Map([[2, { id: 2, isLocal: false, flags, pos: { x, y: 0, z }, roster: { classId: 'psotka' } }]]) }) as unknown as WorldView;
  const eye = { x: 0, y: 0.85, z: 0 };
  const seen = new Set([2]);

  it('slows down on a cat, follows part of its movement, ignores the rest of the world', () => {
    const on = aimAssist(view(0, -10), eye, 0, 0, seen, 0.016)!;
    expect(on.slow).toBeCloseTo(0.5);
    expect(on.yaw).toBe(0); // a new target never drags the view
    const step = aimAssist(view(0.1, -10), eye, 0, 0, seen, 0.016)!;
    expect(step.yaw).toBeLessThan(0); // the cat runs right
    expect(step.yaw).toBeGreaterThan(-0.01);
    expect(aimAssist(view(6, -10), eye, 0, 0, seen, 0.016)).toBeNull();
  });

  it('does not betray cats behind a wall, napping cats or cardboard boxes', () => {
    expect(aimAssist(view(0, -10), eye, 0, 0, new Set(), 0.016)).toBeNull();
    expect(aimAssist(view(0, -10, 0), eye, 0, 0, seen, 0.016)).toBeNull();
    expect(aimAssist(view(0, -10, PF.ALIVE | PF.BOXED), eye, 0, 0, seen, 0.016)).toBeNull();
  });
});

describe('controls saved before the sprint existed', () => {
  const load = (change: (s: Settings) => void): Settings => {
    const s = defaultSettings() as Omit<Settings, 'controls'> & { controls?: number } as Settings;
    delete (s as Partial<Settings>).controls;
    delete (s.bindings as Partial<Settings['bindings']>).sprint;
    s.bindings.walk = ['ShiftLeft'];
    s.pad[10] = 'emote67';
    s.pad[15] = 'camera';
    change(s);
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: () => JSON.stringify(s), setItem: () => {} };
    return loadSettings();
  };

  it('Shift and L3 become the sprint, the rest moves over', () => {
    const s = load(() => {});
    expect([s.bindings.sprint, s.bindings.walk]).toEqual([['ShiftLeft'], ['KeyZ']]);
    expect(s.pad).toEqual(DEFAULT_PAD);
  });

  it('keys the player had moved stay where they are', () => {
    const s = load((o) => {
      o.bindings.walk = ['KeyN'];
      o.bindings.jump = ['Space', 'ShiftLeft'];
      o.pad[10] = 'reload';
    });
    expect([s.bindings.sprint, s.bindings.walk, s.bindings.jump]).toEqual([[], ['KeyN'], ['Space', 'ShiftLeft']]);
    expect(s.pad[10]).toBe('reload');
  });

  it('once only: a sprint taken off L3 afterwards stays off', () => {
    const s = load((o) => {
      o.controls = 3;
      o.bindings.sprint = [];
    });
    expect(s.pad[10]).toBe('emote67');
    expect(s.bindings.sprint).toEqual([]);
  });

  /** Saved by the version with the sprint, before triangle swapped guns and L1 / R1 threw. */
  const V2 = ['jump', 'crouch', 'reload', 'nextWeapon', 'slot4', 'ability', 'alt', 'fire', 'scoreboard', 'pause', 'sprint', 'slot3', 'emoteWheel', 'slot5', 'lastWeapon', 'emote67', '', 'cats'];
  const v2 = (o: Settings): void => {
    o.controls = 2;
    o.pad = V2.slice() as Settings['pad'];
    o.bindings.sprint = ['ShiftLeft'];
    o.bindings.walk = ['KeyZ'];
    o.bindings.slot4 = ['Digit4', 'KeyG'];
    o.bindings.slot5 = ['Digit5', 'KeyX'];
    o.bindings.lastWeapon = ['KeyF'];
    for (const a of ['swapWeapon', 'throwFish', 'dropMine', 'knife']) delete (o.bindings as Record<string, unknown>)[a];
  };

  it('untouched version 2 controls become exactly the new defaults', () => {
    const s = load(v2);
    expect(s.pad).toEqual(DEFAULT_PAD);
    expect(s.bindings).toEqual(defaultSettings().bindings);
  });

  it('own buttons survive, and the ability never disappears', () => {
    const s = load((o) => {
      v2(o);
      o.pad[15] = 'camera'; // the ability would like to live there
      o.bindings.lastWeapon = ['KeyQ'];
    });
    expect([s.pad[15], s.pad[5], s.pad[3]]).toEqual(['camera', 'ability', 'swapWeapon']);
    expect([s.bindings.lastWeapon, s.bindings.swapWeapon]).toEqual([['KeyQ'], []]);
  });
});
