import { beforeEach, describe, expect, it } from 'vitest';
import { createProfileSync } from '../src/client/net/profile-sync';
import { defaultProfile, type Profile } from '../src/client/store';
import { earnBombki } from '../src/shared/xmas';

/** One account on the server (last write wins, like the real one) and devices with their own storage. */
function world() {
  const server = { copy: null as Profile | null, down: false, loseReply: false };
  const device = (xp = 0) => {
    const disk = new Map<string, string>();
    const p = { ...defaultProfile(), xp };
    const sync = createProfileSync({
      session: () => ({ token: 't', name: 'Kot' }),
      request: async (_t, sent) => {
        if (server.down) return null;
        if (sent) server.copy = structuredClone(sent);
        if (sent && server.loseReply) return null;
        return { name: 'Kot', profile: structuredClone(server.copy) };
      },
      profile: () => p,
      changed: () => {},
    });
    return {
      p,
      sync: async () => {
        (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v) };
        await sync();
      },
      earn: (n: number) => {
        p.xp += n;
        p.stats.kills += n / 10;
      },
    };
  };
  return { server, device };
}

describe('profile sync between devices', () => {
  let w: ReturnType<typeof world>;
  beforeEach(() => {
    w = world();
  });

  it('a new phone takes the account progress', async () => {
    const pc = w.device(300);
    await pc.sync();
    const phone = w.device(0);
    await phone.sync();
    expect(phone.p.xp).toBe(300);
    expect(phone.p.name).toBe('Kot');
  });

  it('adds up what both devices earned, whoever saves last', async () => {
    const pc = w.device(300);
    await pc.sync();
    const phone = w.device(0);
    await phone.sync();
    pc.earn(200);
    await pc.sync();
    phone.earn(250);
    phone.p.classId = 'babel';
    await phone.sync();
    await pc.sync();
    expect([w.server.copy!.xp, phone.p.xp, pc.p.xp]).toEqual([750, 750, 750]);
    expect(pc.p.stats.kills).toBe(45);
    expect(pc.p.classId).toBe('babel');
  });

  it('adds up bombki from two devices, serves the dishes they pay for, and a new season starts from zero', async () => {
    const dec = Date.UTC(2026, 11, 26, 12);
    const pc = w.device(0);
    earnBombki(pc.p, 10, dec);
    await pc.sync();
    const phone = w.device(0);
    await phone.sync();
    expect(phone.p.xmas).toEqual({ season: 'xmas26', bombki: 10 });
    earnBombki(pc.p, 5, dec);
    await pc.sync();
    earnBombki(phone.p, 7, dec);
    expect(phone.p.extras).not.toContain('hat:santa'); // 17 here, 18 needed
    await phone.sync();
    await pc.sync();
    expect([w.server.copy!.xmas.bombki, phone.p.xmas.bombki, pc.p.xmas.bombki]).toEqual([22, 22, 22]);
    expect(phone.p.extras).toEqual(['title:barszcz', 'hat:santa']);
    expect(pc.p.extras.slice().sort()).toEqual(['hat:santa', 'title:barszcz']);

    earnBombki(phone.p, 2, Date.UTC(2027, 11, 24, 12));
    await phone.sync();
    await pc.sync();
    expect(pc.p.xmas).toEqual({ season: 'xmas27', bombki: 2 });
    expect(pc.p.extras).toContain('hat:santa');
  });

  it('never pushes blindly while the server sleeps and never counts twice after a lost reply', async () => {
    const pc = w.device(800);
    await pc.sync();
    w.server.down = true;
    pc.earn(100);
    await pc.sync();
    expect(w.server.copy!.xp).toBe(800);
    w.server.down = false;
    w.server.loseReply = true;
    await pc.sync();
    expect(w.server.copy!.xp).toBe(900);
    w.server.loseReply = false;
    pc.earn(50);
    await pc.sync();
    await pc.sync();
    expect([w.server.copy!.xp, pc.p.xp]).toEqual([950, 950]);
  });

  it('keeps event rewards and bombki when a guest logs in or an old app drops the fields', async () => {
    const pc = w.device(3000);
    pc.p.xmas = { season: 'xmas26', bombki: 120 };
    pc.p.extras = ['hat:santa'];
    await pc.sync();
    const phone = w.device(9000); // guest with more XP
    phone.p.xmas = { season: 'xmas26', bombki: 7 };
    await phone.sync();
    expect(phone.p.xmas.bombki).toBe(120);
    expect(phone.p.extras).toContain('hat:santa');
    // desktop app 1.0.2 pushes a copy without the fields
    const old = structuredClone(w.server.copy!) as Partial<Profile>;
    delete old.xmas;
    delete old.extras;
    w.server.copy = old as Profile;
    await pc.sync();
    expect(w.server.copy!.xmas.bombki).toBe(120);
    expect(w.server.copy!.extras).toContain('hat:santa');
  });

  it('pays an XP dish once even when both devices reach it', async () => {
    const pc = w.device(1000);
    pc.p.xmas = { season: 'xmas26', bombki: 30 };
    pc.p.extras = ['title:barszcz', 'hat:santa'];
    await pc.sync();
    const phone = w.device(0);
    await phone.sync();
    for (const d of [pc, phone]) {
      d.p.xmas = { season: 'xmas26', bombki: 36 };
      d.p.extras = [...d.p.extras, 'xp:xmas26:35'];
      d.p.xp += 167;
    }
    await pc.sync();
    await phone.sync();
    expect([phone.p.xp, phone.p.xmas.bombki]).toEqual([1167, 42]);
  });
});
