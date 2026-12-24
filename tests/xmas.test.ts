/**
 * Kici-Shooter 67 - "Kocia Wigilia": calendar, bombki and dishes, the First Star, festive bots and texts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SimOptions } from '../src/shared/api';
import { NAME_MAX_LEN, TICK_RATE } from '../src/shared/constants';
import { MAP_IDS } from '../src/shared/maps';
import { stubArena } from '../src/shared/maps/kit';
import { encodeClient, encodeServer, parseClient, parseServer } from '../src/shared/protocol';
import { RoomCore } from '../src/shared/room';
import { GameSim } from '../src/shared/sim';
import { ANNOUNCE, LOADING_TIPS, MEME_POPUPS, MENU_SUBTITLES, SERIES_TITLES, XMAS_BOT_NAMES, botChat, deathLine, narrateKill } from '../src/shared/texts';
import type { BotChatSituation } from '../src/shared/texts';
import type { ClassId, GameEvent, JoinInfo, KillCause, ServerMsg } from '../src/shared/types';
import { DISHES, STAR_EVERY_S, STAR_FIRST_S, earnBombki, forceXmas, humanVoiceNight, isEventItem, serveDishes, xmasActive, xmasEndsAt, xmasSeason, type XmasProfile } from '../src/shared/xmas';

/** Polish winter time -> epoch ms. */
const pl = (y: number, m: number, d: number, h = 0, min = 0): number => Date.UTC(y, m - 1, d, h - 1, min);

beforeEach(() => forceXmas(null));
afterEach(() => {
  forceXmas(null);
  vi.useRealTimers();
});

describe('calendar', () => {
  it('runs from 24 December to 6 January in Polish time', () => {
    expect(xmasActive(pl(2026, 12, 23, 23, 59))).toBe(false);
    expect(xmasActive(pl(2026, 12, 24))).toBe(true);
    expect(xmasActive(pl(2027, 1, 1))).toBe(true);
    expect(xmasActive(pl(2027, 1, 6, 23, 59))).toBe(true);
    expect(xmasActive(pl(2027, 1, 7))).toBe(false);
    expect(xmasActive(pl(2027, 6, 24))).toBe(false);
  });

  it('keeps one season over New Year', () => {
    expect(xmasSeason(pl(2026, 12, 24))).toBe('xmas26');
    expect(xmasSeason(pl(2026, 12, 31, 23, 59))).toBe('xmas26');
    expect(xmasSeason(pl(2027, 1, 1))).toBe('xmas26');
    expect(xmasSeason(pl(2027, 12, 24))).toBe('xmas27');
    expect(xmasEndsAt(pl(2026, 12, 24))).toBe(pl(2027, 1, 7));
    expect(xmasEndsAt(pl(2027, 1, 6, 23, 59))).toBe(pl(2027, 1, 7));
  });

  it('lets animals talk only on Christmas Eve night', () => {
    expect(humanVoiceNight(pl(2026, 12, 24, 17, 59))).toBe(false);
    expect(humanVoiceNight(pl(2026, 12, 24, 18))).toBe(true);
    expect(humanVoiceNight(pl(2026, 12, 25, 2, 59))).toBe(true);
    expect(humanVoiceNight(pl(2026, 12, 25, 3))).toBe(false);
  });
});

describe('dishes', () => {
  const now = pl(2026, 12, 24, 20);
  const fresh = (): XmasProfile => ({ xp: 0, xmas: { season: '', bombki: 0 }, extras: [] });

  it('serves every dish exactly once', () => {
    const p = fresh();
    expect(serveDishes(p)).toEqual([]);
    expect(earnBombki(p, 5, now)).toEqual([]);
    expect(earnBombki(p, 1, now)).toEqual([DISHES[0]]);
    expect(earnBombki(p, 0, now)).toEqual([]);
    expect(earnBombki(p, 1000, now)).toEqual(DISHES.slice(1));
    const xp = DISHES.reduce((s, d) => s + (d.reward.kind === 'xp' ? d.reward.xp : 0), 0);
    expect(p.xp).toBe(xp);
    expect(serveDishes(p)).toEqual([]);
    expect(p.xp).toBe(xp);
    expect(new Set(p.extras).size).toBe(DISHES.length);
  });

  it('starts from zero next year but keeps the rewards', () => {
    const p = fresh();
    earnBombki(p, 20, now);
    earnBombki(p, 4, pl(2027, 1, 3));
    expect(p.xmas).toEqual({ season: 'xmas26', bombki: 24 });
    earnBombki(p, 3, pl(2027, 12, 25));
    expect(p.xmas).toEqual({ season: 'xmas27', bombki: 3 });
    expect(p.extras).toContain('hat:santa');
  });
});

// ---------------------------------------------------------------------------

const COS = { hat: 'none', skin: 'default', title: '' } as const;

function starSim(over: Partial<SimOptions> = {}): { sim: GameSim; ids: number[] } {
  const sim = new GameSim({ map: stubArena(MAP_IDS[0], 'Test'), matchS: 367, fragLimit: 30, seed: 67, mapPool: MAP_IDS.slice(), noWarmup: true, xmas: true, ...over });
  const ids = (['psotka', 'babel', 'zmyk', 'rybka'] as ClassId[]).map((classId) => sim.addPlayer({ name: classId, classId, cosmetics: { ...COS }, bot: false, level: 1 }));
  return { sim, ids };
}

/** Steps `s` seconds, returns the events with the live tick they happened on. */
function run(sim: GameSim, s: number): { at: number; ev: GameEvent }[] {
  const out: { at: number; ev: GameEvent }[] = [];
  for (let i = 0; i < Math.round(s * TICK_RATE); i++) {
    sim.step();
    for (const ev of sim.drainEvents()) out.push({ at: sim.tick, ev });
  }
  return out;
}
const starsAt = (evs: { at: number; ev: GameEvent }[]): number[] => evs.filter((e) => e.ev.t === 'announce' && e.ev.key === 'xmas_star').map((e) => e.at / TICK_RATE);

describe('First Star', () => {
  it('comes out on time, every time, and not at the very end', () => {
    expect(starsAt(run(starSim().sim, 367))).toEqual([STAR_FIRST_S, STAR_FIRST_S + STAR_EVERY_S, STAR_FIRST_S + 2 * STAR_EVERY_S]);
    expect(starsAt(run(starSim({ matchS: STAR_FIRST_S + 15 }).sim, STAR_FIRST_S + 15))).toEqual([]);
    expect(starsAt(run(starSim({ matchS: STAR_FIRST_S + 16 }).sim, STAR_FIRST_S + 16))).toEqual([STAR_FIRST_S]);
  });

  it('gives everybody something and the last cat TRYB 67', () => {
    const { sim, ids } = starSim();
    run(sim, STAR_FIRST_S - 1);
    ids.forEach((id, i) => ((sim.getPlayer(id) as { score: number }).score = i === 2 ? 67 : 200 + i));
    const before = ids.map((id) => sim.selfNet(id)!);
    const evs = run(sim, 1);
    expect(starsAt(evs)).toEqual([STAR_FIRST_S]);
    const on67 = evs.flatMap(({ ev }) => (ev.t === 'powerup' && ev.on && ev.kind === 'mode67' ? [ev.by] : []));
    expect(on67).toEqual([ids[2]]);
    ids.forEach((id, i) => {
      const a = sim.selfNet(id)!;
      expect(a.hp).toBeGreaterThan(0);
      expect(JSON.stringify([a.hp, a.armor, a.powerups, a.core.ammo, a.core.reserve])).not.toBe(JSON.stringify([before[i].hp, before[i].armor, before[i].powerups, before[i].core.ammo, before[i].core.reserve]));
    });
    expect(evs.some(({ ev }) => ev.t === 'kill')).toBe(false);
  });

  it('has no last place while everybody is tied', () => {
    const evs = run(starSim().sim, STAR_FIRST_S);
    expect(starsAt(evs)).toHaveLength(1);
    expect(evs.some(({ ev }) => ev.t === 'powerup' && ev.kind === 'mode67')).toBe(false);
  });

  it('is deterministic, and nothing at all happens without the flag', () => {
    const a = JSON.stringify(run(starSim().sim, 200));
    expect(JSON.stringify(run(starSim().sim, 200))).toBe(a);
    const off = run(starSim({ xmas: false }).sim, 367);
    expect(starsAt(off)).toEqual([]);
    expect(off.some(({ ev }) => ev.t === 'powerup')).toBe(false);
  });
});

// ---------------------------------------------------------------------------

const tester: JoinInfo = { name: 'Tester', profileId: 'p-1', classId: 'psotka', cosmetics: { hat: 'star', skin: 'lampki', title: 'karp' }, level: 3 };

/** Runs a room with one human for `s` seconds and returns what the wire carried (encoded + parsed). */
function room(s: number, seed: number, fillBots = 12): ServerMsg[] {
  const out: ServerMsg[] = [];
  const r = new RoomCore(
    't',
    { name: 'Test', mapId: MAP_IDS[0], maxPlayers: 12, fillBots, botLevel: 'kociak', private: false, matchS: 367, fragLimit: 1000 },
    {
      send: (_id, msg) => {
        const back = parseServer(encodeServer(msg));
        expect(JSON.stringify(back)).toBe(JSON.stringify(msg));
        out.push(back!);
      },
    },
    seed,
  );
  const hello = parseClient(encodeClient({ t: 'hello', v: 1, join: tester }));
  if (hello?.t !== 'hello') throw new Error('hello refused');
  r.addClient(1, hello.join);
  for (let i = 0; i < s * TICK_RATE; i++) r.tick();
  return out;
}
const joinedOf = (msgs: ServerMsg[]): Extract<ServerMsg, { t: 'joined' }> => msgs.find((m) => m.t === 'joined') as Extract<ServerMsg, { t: 'joined' }>;

describe('rooms and bots', () => {
  it('carry event cosmetics over the wire', () => {
    forceXmas(true);
    const msgs = [1, 2, 3].flatMap((seed) => room(0.2, seed));
    const you = joinedOf(msgs).roster.find((r) => !r.bot)!;
    expect(you.cosmetics).toEqual(tester.cosmetics);
    const bots = msgs.flatMap((m) => (m.t === 'joined' ? m.roster.filter((r) => r.bot) : []));
    const hats = bots.filter((b) => isEventItem('hat', b.cosmetics.hat)).length / bots.length;
    expect(hats).toBeGreaterThan(0.3);
    expect(hats).toBeLessThan(0.8);
    expect(bots.some((b) => isEventItem('skin', b.cosmetics.skin))).toBe(true);
    expect(bots.some((b) => XMAS_BOT_NAMES.includes(b.name))).toBe(true);
    expect(msgs.some((m) => m.t === 'snap')).toBe(true);
  });

  it('are ordinary outside the event, but earned things stay usable', () => {
    forceXmas(false);
    const roster = [1, 2, 3].flatMap((seed) => joinedOf(room(0, seed)).roster);
    expect(roster.find((r) => !r.bot)!.cosmetics).toEqual(tester.cosmetics);
    expect(roster.some((r) => r.bot && (isEventItem('hat', r.cosmetics.hat) || isEventItem('skin', r.cosmetics.skin) || XMAS_BOT_NAMES.includes(r.name)))).toBe(false);
  });

  it('start a sim with the star only during the event', () => {
    const stars = (): number => room(76, 5, 2).reduce((n, m) => n + (m.t === 'snap' ? m.s.events.filter((e) => e.t === 'announce' && e.key === 'xmas_star').length : 0), 0);
    forceXmas(true);
    expect(stars()).toBe(1);
    forceXmas(false);
    expect(stars()).toBe(0);
  });
});

describe('texts', () => {
  const RND = Array.from({ length: 1000 }, (_, i) => i / 1000);
  const SITS: BotChatSituation[] = ['spawn', 'kill', 'death', 'win', 'lose', 'idle', 'true67', 'poop', 'greet', 'vote'];
  /** Share of the draws that gives a line which does not exist outside the event. */
  const festiveShare = (f: (r: number) => string): number => {
    forceXmas(false);
    const plain = new Set(RND.map(f));
    forceXmas(true);
    return RND.filter((r) => !plain.has(f(r))).length / RND.length;
  };

  it('mixes festive lines into the shared arrays only during the event', () => {
    for (const list of [MENU_SUBTITLES, LOADING_TIPS, SERIES_TITLES, MEME_POPUPS] as (string | { pl: string })[][]) {
      const all = (): string[] => list.map((l) => (typeof l === 'string' ? l : l.pl));
      forceXmas(false);
      const plain = all();
      expect(plain).toHaveLength(list.length);
      forceXmas(true);
      const xmas = all();
      expect(xmas).toHaveLength(list.length);
      expect([...list]).toHaveLength(xmas.length);
      expect(list.filter(() => true)).toHaveLength(xmas.length);
      const share = 1 - plain.length / xmas.length;
      expect(share).toBeGreaterThan(0.33);
      expect(share).toBeLessThan(0.45);
      expect(plain.every((l) => xmas.includes(l))).toBe(true);
      forceXmas(false);
      expect(all()).toEqual(plain);
    }
    expect(new Set(SERIES_TITLES.map((l) => l.pl)).size).toBe(SERIES_TITLES.length);
    expect(ANNOUNCE.xmas_star.pl).toContain('GWIAZDKA');
  });

  it('narrates kills festively about 40% of the time and always names both cats', () => {
    for (const cause of ['sledz', 'kapciomiot', 'ogorek', 'kupa', 'miauk47', 'laser'] as KillCause[]) {
      const share = festiveShare((r) => narrateKill(cause, 0, 1, 'Ala', 'Ola', r).pl);
      expect(share).toBeGreaterThan(0.25);
      expect(share).toBeLessThan(0.5);
      for (const r of RND) {
        const l = narrateKill(cause, 0, 1, 'Ala', 'Ola', r);
        for (const s of [l.pl, l.en]) expect(s.includes('Ala') && s.includes('Ola') && !s.includes('{')).toBe(true);
      }
    }
    expect(festiveShare((r) => deathLine('sledz', 0, r).pl)).toBeGreaterThan(0.25);
  });

  it('keeps bot chat short, and polite on Christmas Eve night', () => {
    vi.useFakeTimers();
    const night = new Set<string>();
    for (const sit of SITS) {
      vi.setSystemTime(pl(2026, 12, 27, 12));
      expect(festiveShare((r) => botChat(sit, r))).toBeCloseTo(0.4, 1);
      const day = new Set(RND.map((r) => botChat(sit, r)));
      vi.setSystemTime(pl(2026, 12, 24, 20));
      for (const r of RND) if (!day.has(botChat(sit, r))) night.add(botChat(sit, r));
      for (const l of [...day, ...night]) expect(l.length).toBeLessThanOrEqual(80);
      // ?xmas=0 switches the voices off as well
      forceXmas(false);
      expect(RND.some((r) => night.has(botChat(sit, r)))).toBe(false);
    }
    expect(night.size).toBeGreaterThanOrEqual(20);
    expect(night.has('Dobry wieczór. Czy ktoś z Państwa ma sól?')).toBe(true);
    for (const n of XMAS_BOT_NAMES) expect(n.length).toBeLessThanOrEqual(NAME_MAX_LEN);
  });
});
