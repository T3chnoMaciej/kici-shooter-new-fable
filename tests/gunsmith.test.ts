/** Kici-Shooter 67 - gun levels, attachments and kit codes: rules, network hygiene, the sim and the profile. */
import { beforeEach, describe, expect, it } from 'vitest';
import { createProfileSync } from '../src/client/net/profile-sync';
import { defaultProfile, loadProfile, type Profile } from '../src/client/store';
import { CLASSES, WEAPONS } from '../src/shared/defs';
import { GUN_IDS, GUN_MODS, GUN_TRACKS, MAX_GUN_LEVEL, earnGunXp, gunLevel, gunSheet, gunXpForLevel, kitCode, kitOf, kitsOf, outfitGuns, sanitizeKits, seedGuns, toggleMod, tunedWeapon } from '../src/shared/gunsmith';
import { getMap, MAP_IDS } from '../src/shared/maps';
import { copyPlayerCore, createPlayerCore, newStepOutput, resetPlayerCore, resetStepOutput } from '../src/shared/player-step';
import { parseClient, encodeClient } from '../src/shared/protocol';
import { GameSim } from '../src/shared/sim';
import { BTN, SLOT, type ClientMsg, type PlayerCore } from '../src/shared/types';
import { aimFov, currentSpread, isScope, stepWeapons } from '../src/shared/weapon-step';
import { forceXmas } from '../src/shared/xmas';

forceXmas(false);
const cosmetics = { hat: 'none', skin: 'default', title: '' } as const;
const FULL = kitCode('miauk47', 10, ['rolka', 'lapki', 'tasma', 'kapsel']);

describe('gun levels', () => {
  it('the first level comes early, the last one after about 5000 XP', () => {
    expect(gunLevel(0)).toEqual({ level: 1, into: 0, need: 150 });
    expect(gunLevel(150).level).toBe(2);
    let all = 0;
    for (let l = 1; l < MAX_GUN_LEVEL; l++) all += gunXpForLevel(l);
    expect(all).toBe(4950);
    expect(gunLevel(all - 1).level).toBe(MAX_GUN_LEVEL - 1);
    expect(gunLevel(all * 9).level).toBe(MAX_GUN_LEVEL);
    expect(gunLevel(NaN).level).toBe(1);
  });

  it('every class has two guns that grow, and every attachment does something', () => {
    for (const c of Object.values(CLASSES)) for (const w of c.loadout.slice(0, 2)) expect(GUN_IDS).toContain(w);
    for (const id of GUN_IDS) {
      for (const u of GUN_TRACKS[id]!) expect(tunedWeapon(id, kitCode(id, u.level, [u.mod.id]))).not.toEqual({ ...tunedWeapon(id, kitCode(id, u.level, [])) });
    }
  });

  it('each level makes the rifle steadier, never stronger, and leaves the factory definition alone', () => {
    const factory = structuredClone(WEAPONS.miauk47);
    let last = gunSheet(WEAPONS.miauk47);
    for (let l = 2; l <= MAX_GUN_LEVEL; l++) {
      const d = tunedWeapon('miauk47', kitCode('miauk47', l, []));
      const s = gunSheet(d);
      expect(s.still).toBeLessThan(last.still);
      expect(s.run).toBeLessThan(last.run);
      expect(s.climb).toBeLessThan(last.climb);
      expect([d.damage, d.headMul, d.rpm, d.armorPen]).toEqual([factory.damage, factory.headMul, factory.rpm, factory.armorPen]);
      last = s;
    }
    expect(WEAPONS.miauk47).toEqual(factory);
    expect(tunedWeapon('miauk47', '')).toBe(WEAPONS.miauk47);
  });
});

describe('kit codes', () => {
  it('keep only what the gun has unlocked, one attachment per slot', () => {
    expect(kitCode('miauk47', 1, ['rolka'])).toBe('');
    expect(kitCode('miauk47', 3, ['lapki', 'gumka', 'rolka', 'nonsense'])).toBe('3.rolka.gumka');
    expect(kitCode('miauk47', 99, ['recznik', 'rolka'])).toBe('10.rolka');
    expect(kitCode('laser', 10, ['kapsel', 'proca'])).toBe('10');
    expect(kitCode('ogorek', 10, ['rolka'])).toBe('');
  });

  it('survive hostile input', () => {
    expect(sanitizeKits(null)).toEqual({});
    expect(sanitizeKits('x')).toEqual({});
    expect(sanitizeKits({ miauk47: 7, psik: '-3.rolka', laser: '1e9.lapki', ogorek: '9', __proto__: { drapaki: '9' }, klebkomiot: 'x'.repeat(5000) })).toEqual({});
    expect(sanitizeKits({ miauk47: '99.rolka.recznik.gumka.lapki' })).toEqual({ miauk47: '10.rolka.gumka' });
    const msg = (m: unknown): ClientMsg | null => parseClient(JSON.stringify(m));
    expect(msg({ t: 'kits', kits: { miauk47: '4.kapsel', bron: '9' } })).toEqual({ t: 'kits', kits: { miauk47: '4.kapsel' } });
    expect(msg({ t: 'kits' })).toEqual({ t: 'kits', kits: {} });
    const hello = { t: 'hello', v: 67, join: { name: 'K', profileId: 'abc', classId: 'psotka', cosmetics, level: 3, kits: { miauk47: '2.rolka.tasma' } } } as unknown as ClientMsg;
    expect(parseClient(encodeClient(hello))).toMatchObject({ join: { kits: { miauk47: '2.rolka' } } });
  });
});

describe('a tuned gun in the paws', () => {
  const out = newStepOutput();
  const hold = (core: PlayerCore, buttons: number, ticks: number): number => {
    let shots = 0;
    for (let i = 0; i < ticks; i++) {
      resetStepOutput(out);
      stepWeapons(core, { seq: 100 + i, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons, weapon: core.weapon, emote: '', viewTick: -1 }, out);
      core.lastButtons = buttons;
      shots += out.fires.length;
    }
    return shots;
  };

  it('spreads less on the run, and even less down the bottle cap sight', () => {
    const plain = createPlayerCore('psotka');
    const good = resetPlayerCore({} as PlayerCore, 'psotka', { miauk47: FULL });
    plain.vel.x = good.vel.x = 6.2;
    expect(currentSpread(good)).toBeLessThan(currentSpread(plain) * 0.45);
    const [hipGood, hipPlain] = [currentSpread(good), currentSpread(plain)];
    hold(good, BTN.ALT, 60);
    hold(plain, BTN.ALT, 60);
    expect([good.zoom, plain.zoom]).toEqual([true, true]);
    expect(currentSpread(plain)).toBeCloseTo(hipPlain * 0.55, 9);
    expect(currentSpread(good)).toBeCloseTo(hipGood * 0.55 * 0.6, 9);
  });

  it('holds the bigger bowl and reloads it full', () => {
    const c = resetPlayerCore({} as PlayerCore, 'psotka', { miauk47: kitCode('miauk47', 5, ['miska']) });
    expect(c.ammo[SLOT.PRIMARY]).toBe(40);
    hold(c, BTN.FIRE, 30);
    expect(c.ammo[SLOT.PRIMARY]).toBeLessThan(40);
    hold(c, 0, 1);
    hold(c, BTN.RELOAD, 200);
    expect(c.ammo[SLOT.PRIMARY]).toBe(40);
  });

  it('kits travel with the core; a core from an older server means factory guns', () => {
    const a = resetPlayerCore({} as PlayerCore, 'psotka', { miauk47: FULL });
    const b = copyPlayerCore({} as PlayerCore, structuredClone(a));
    expect(b.kits![0]).toBe(FULL);
    delete a.kits;
    copyPlayerCore(b, a);
    expect(b.kits![0]).toBe('');
    expect(currentSpread(a)).toBe(currentSpread(createPlayerCore('psotka')));
  });
});

describe('aiming', () => {
  const out = newStepOutput();
  const tick = (c: PlayerCore, buttons: number, seq: number): void => {
    resetStepOutput(out);
    stepWeapons(c, { seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons, weapon: c.weapon, emote: '', viewTick: -1 }, out);
    c.lastButtons = buttons;
  };

  it('every gun can aim, and that always helps; cucumbers, herrings and poop cannot', () => {
    for (const d of Object.values(WEAPONS)) {
      const gun = d.kind === 'hitscan' || d.kind === 'projectile';
      expect(d.zoomFov > 0).toBe(gun);
      if (gun && !isScope(d)) expect(d.zoomSpread!).toBeLessThan(1);
    }
    expect(Object.values(WEAPONS).filter(isScope).map((d) => d.id)).toEqual(['laser']);
    expect(aimFov(WEAPONS.laser, 110)).toBe(22);
    expect(aimFov(WEAPONS.miauk47, 70)).toBeLessThan(70);
  });

  it('the sights come up and go down gradually, a reload puts them away', () => {
    const c = createPlayerCore('psotka');
    tick(c, BTN.ALT, 1);
    expect(c.aim).toBeGreaterThan(0);
    expect(c.aim).toBeLessThan(0.2);
    for (let i = 2; i < 30; i++) tick(c, BTN.ALT, i);
    expect(c.aim).toBe(1);
    c.ammo[0] = 3;
    tick(c, BTN.ALT | BTN.RELOAD, 40);
    tick(c, BTN.ALT, 41);
    expect(c.zoom).toBe(false);
    expect(c.aim).toBeLessThan(1);
  });
});

describe('kits and gun XP in a match', () => {
  const sim = (noWarmup: boolean): GameSim => new GameSim({ map: getMap(MAP_IDS[0]), matchS: 100, fragLimit: 30, seed: 7, mapPool: MAP_IDS.slice(), noWarmup });
  const add = (s: GameSim, kits = {}): number => s.addPlayer({ name: 'K', classId: 'psotka', cosmetics, bot: false, level: 1, kits });

  it('new attachments wait for the respawn once the cat has moved, on the starting line they are at once there', () => {
    const w = sim(false);
    const id = add(w);
    w.setKits(id, { miauk47: FULL });
    expect(w.getPlayer(id)!.core.kits![0]).toBe(FULL);
    const s = sim(true);
    const me = add(s);
    s.debugPlayer(me).untouched = false;
    s.setKits(me, { miauk47: FULL });
    expect(s.getPlayer(me)!.core.kits![0]).toBe('');
    s.setClass(me, 'babel');
    expect(s.debugPlayer(me).kits).toEqual({ miauk47: FULL });
  });

  it('counts damage and frags for the gun that made them', () => {
    // the playroom without its toys: nothing stands in the way
    const s = new GameSim({ map: { ...getMap(MAP_IDS[0]), solids: [], jumpPads: [], teleporters: [], hazards: [], pickups: [] }, matchS: 100, fragLimit: 30, seed: 7, mapPool: MAP_IDS.slice(), noWarmup: true });
    const a = add(s);
    const b = add(s);
    const pb = s.debugPlayer(b);
    pb.armor = 0;
    pb.hp = 20;
    for (let i = 1; i < 60 && pb.alive; i++) {
      pb.spawnProtT = 0;
      s.debugTeleport(a, [0, 2, 2], 0, 0);
      s.debugTeleport(b, [0, 2, -2], Math.PI, 0);
      s.setInput(a, { seq: i, moveX: 0, moveZ: 0, yaw: 0, pitch: -0.17, buttons: BTN.FIRE, weapon: 0, emote: '', viewTick: -1 });
      s.step();
    }
    expect(pb.alive).toBe(false);
    const guns = s.result(a).you!.guns!;
    expect(guns.miauk47).toBeGreaterThanOrEqual(12);
    expect(Object.keys(guns)).toEqual(['miauk47']);
    expect(s.result(b).you!.guns).toEqual({});
  });
});

describe('guns in the profile', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  });

  it('old frags are worth levels on the first start, with the attachments already on', () => {
    const { guns, gear, ...old } = defaultProfile();
    expect([guns, gear]).toEqual([{}, {}]);
    store.set('kici67.profile.v1', JSON.stringify({ ...old, classKills: { psotka: 100, wasik: 5 } }));
    const p = loadProfile();
    expect(p.guns).toEqual({ miauk47: 2000, laser: 100 });
    expect(gunLevel(p.guns.miauk47!).level).toBe(6);
    expect(kitOf(p, 'miauk47')).toBe('6.rolka.gumka.kapsel.miska');
    // and only once: saved guns are never seeded again
    p.guns.miauk47 = 0;
    store.set('kici67.profile.v1', JSON.stringify(p));
    expect(loadProfile().guns.miauk47).toBe(0);
  });

  it('a match brings XP, the new attachment goes on by itself unless the slot is taken', () => {
    const p = defaultProfile();
    expect(earnGunXp(p, { miauk47: 160, psik: 20 })).toMatchObject([
      { weapon: 'miauk47', before: 1, after: 2, mods: [{ id: 'rolka' }] },
      { weapon: 'psik', before: 1, after: 1, mods: [] },
    ]);
    expect(kitsOf(p)).toEqual({ miauk47: '2.rolka' });
    earnGunXp(p, { miauk47: 100000 });
    expect(p.gear.miauk47).toEqual(['rolka', 'gumka', 'kapsel', 'miska']);
    toggleMod(p, 'miauk47', 'lapki');
    expect(kitOf(p, 'miauk47')).toBe('10.rolka.kapsel.miska.lapki');
    toggleMod(p, 'miauk47', 'lapki');
    expect(kitOf(p, 'miauk47')).toBe('10.rolka.kapsel.miska');
    expect(earnGunXp(p, undefined)).toEqual([]);
  });

  /** One account copy and two devices; `old` profiles come from before gun levels. */
  function device(server: { copy: unknown }, p: Profile): () => Promise<void> {
    const disk = new Map<string, string>();
    const sync = createProfileSync({
      session: () => ({ token: 't', name: 'Kot' }),
      request: async (_t, sent) => {
        if (sent) server.copy = structuredClone(sent);
        return { name: 'Kot', profile: structuredClone(server.copy) };
      },
      profile: () => p,
      changed: () => {},
    });
    return async () => {
      (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v) };
      await sync();
    };
  }

  it('gun XP from two devices adds up, attachments follow the device that changed them', async () => {
    const server = { copy: null as unknown };
    const pc = defaultProfile();
    pc.xp = 10;
    pc.guns = { miauk47: 1000 };
    outfitGuns(pc);
    const phone = defaultProfile();
    const [syncPc, syncPhone] = [device(server, pc), device(server, phone)];
    await syncPc();
    await syncPhone();
    expect(phone.guns).toEqual({ miauk47: 1000 });
    expect(phone.gear.miauk47).toEqual(pc.gear.miauk47);
    earnGunXp(pc, { miauk47: 30 });
    earnGunXp(phone, { miauk47: 50, psik: 5 });
    toggleMod(phone, 'miauk47', 'kapsel');
    await syncPc();
    await syncPhone();
    await syncPc();
    expect(pc.guns).toEqual({ miauk47: 1080, psik: 5 });
    expect(pc.gear.miauk47).not.toContain('kapsel');
  });

  it('level-ups on both devices keep both attachments, a level only the sum reaches brings its own', async () => {
    const server = { copy: null as unknown };
    const [pc, phone] = [defaultProfile(), defaultProfile()];
    const [syncPc, syncPhone] = [device(server, pc), device(server, phone)];
    await syncPc();
    await syncPhone();
    earnGunXp(pc, { laser: 200, psik: 100 });
    earnGunXp(phone, { miauk47: 200, psik: 100 });
    await syncPc();
    await syncPhone();
    await syncPc();
    for (const p of [pc, phone]) expect(kitsOf(p)).toEqual({ laser: '2.lapki', miauk47: '2.rolka', psik: '2.rolka' });
  });

  it('an old app that overwrites the account does not take the gun levels away', async () => {
    const server = { copy: null as unknown };
    const p = { ...defaultProfile(), xp: 900, classKills: { psotka: 50 }, guns: { miauk47: 1400, psik: 600 }, gear: { miauk47: ['rolka'] } };
    const sync = device(server, p);
    await sync();
    const { guns: _g, gear: _e, ...old } = structuredClone(server.copy) as Profile;
    server.copy = { ...old, xp: 1000 };
    await sync();
    expect([p.xp, p.guns, p.gear]).toEqual([1000, { miauk47: 1400, psik: 600 }, { miauk47: ['rolka'] }]);
    expect((server.copy as Profile).guns).toEqual(p.guns);
  });

  it('an account from before gun levels gets its levels exactly once', async () => {
    const { guns: _g, gear: _e, ...old } = { ...defaultProfile(), xp: 5000, classKills: { psotka: 50 } };
    const server = { copy: old as unknown };
    const phone = defaultProfile();
    const pc = defaultProfile();
    const [syncPhone, syncPc] = [device(server, phone), device(server, pc)];
    await syncPhone();
    expect(phone.guns).toEqual(seedGuns({ psotka: 50 }));
    expect(kitOf(phone, 'miauk47')).toBe('4.rolka.gumka.kapsel');
    await syncPc();
    await syncPhone();
    await syncPc();
    expect([phone.guns, pc.guns]).toEqual([{ miauk47: 1000 }, { miauk47: 1000 }]);
  });
});

it('attachment texts promise what the numbers do', () => {
  const d = structuredClone(WEAPONS.miauk47);
  GUN_MODS.tasma.apply(d);
  expect(d.reloadS / WEAPONS.miauk47.reloadS).toBeCloseTo(0.7);
  GUN_MODS.miska.apply(d);
  expect(d.clip).toBe(40);
});
