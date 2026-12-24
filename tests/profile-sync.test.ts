import { beforeEach, describe, expect, it } from 'vitest';
import { createProfileSync } from '../src/client/net/profile-sync';
import { defaultProfile, type Profile } from '../src/client/store';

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
});
