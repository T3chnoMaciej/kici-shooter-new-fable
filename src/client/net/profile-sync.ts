/**
 * Kici-Shooter 67 - account progress shared by several devices (phone + computer).
 * The account server simply stores the last copy it was sent, so every device first reads that copy and
 * adds only what the kitty earned HERE since the last common version. Nobody's XP gets lost.
 */
import { GUN_IDS, gunLevel, outfitGuns, seedGuns, unlockGun } from '../../shared/gunsmith';
import { claimedXp, serveDishes } from '../../shared/xmas';
import type { Profile } from '../store';

type Reply = { name: string; profile: unknown } | null;

export interface SyncDeps {
  /** The account in use, null when logged out. */
  session(): { token: string; name: string } | null;
  /** Reads ({ token }) or saves ({ token, profile }) the account copy; null = no answer. */
  request(token: string, profile?: Profile): Promise<Reply>;
  /** The live profile object: updated in place, open screens hold on to it. */
  profile(): Profile;
  /** The live profile was updated from the account. */
  changed(): void;
}

interface Memory {
  account: string;
  /** Last version both sides agreed on. */
  base: Profile | null;
  /** Sent, but the confirmation never came: maybe saved, maybe not. */
  sent: Profile | null;
}

const KEY = 'kici67.sync.v1';
/** Key order must not matter: a database may hand the copy back reordered. */
const flat = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const same = (a: unknown, b: unknown): boolean => flat(a) === flat(b);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

function addUp<T extends object>(mine: T, base: T, theirs: Partial<T>): T {
  const out = { ...mine } as Record<string, number>;
  const [m, b, r] = [mine, base, theirs] as Record<string, number>[];
  for (const k of new Set([...Object.keys(m), ...Object.keys(r)])) out[k] = k === 'bestStreak' ? Math.max(num(m[k]), num(r[k])) : num(r[k]) + Math.max(0, num(m[k]) - num(b[k]));
  return out as T;
}

/** Christmas event: rewards from both sides are kept, bombki of one season add up and never shrink, a newer season wins. */
function joinEvent(out: Profile, mine: Profile, theirs: Partial<Profile>, base?: Profile): void {
  const m = mine.xmas;
  const x = theirs.xmas;
  if (x && x.season === m.season) out.xmas = { season: m.season, bombki: Math.max(m.bombki, num(x.bombki) + (base?.xmas?.season === m.season ? Math.max(0, m.bombki - base.xmas.bombki) : 0)) };
  else out.xmas = x && x.season > m.season ? { season: x.season, bombki: num(x.bombki) } : m;
  out.extras = [...new Set([...mine.extras, ...(Array.isArray(theirs.extras) ? theirs.extras : [])])];
}

/** Gun XP of a copy; one saved before guns had levels is worth what its frags are worth. */
const gunsIn = (p: Partial<Profile>): Profile['guns'] => p.guns ?? seedGuns(p.classKills);

/** Gun XP adds up; attachments are merged gun by gun, because every level-up puts one on. */
function joinGuns(out: Profile, mine: Profile, theirs: Partial<Profile>, base: Profile): void {
  // an app older than gun levels saved the account without them: what both sides knew before still holds
  const other = theirs.guns ?? base.guns ?? gunsIn(theirs);
  out.guns = addUp(mine.guns, gunsIn(base), other);
  out.gear = { ...mine.gear };
  for (const id of GUN_IDS) {
    // no gear in the base: the other device chose attachments before this one knew them
    const g = theirs.gear?.[id];
    if (g && (!base.gear || same(mine.gear[id], base.gear[id]))) out.gear[id] = g;
    // a level that only the sum has reached
    const from = Math.max(gunLevel(num(mine.guns[id])).level, gunLevel(num(other[id])).level);
    unlockGun(out, id, from, gunLevel(num(out.guns[id])).level);
  }
}

/** Three-way merge: numbers add up, everything else is taken from the side that changed it (this device wins a tie). */
export function mergeProfile(mine: Profile, base: Profile, theirs: Partial<Profile>): Profile {
  const out = { ...mine } as Record<string, unknown>;
  for (const k of Object.keys(theirs) as (keyof Profile)[]) if (theirs[k] !== undefined && same(mine[k], base[k])) out[k] = theirs[k];
  const p = out as unknown as Profile;
  p.xp = num(theirs.xp) + Math.max(0, mine.xp - base.xp);
  p.stats = addUp(mine.stats, base.stats, theirs.stats ?? {});
  joinEvent(p, mine, theirs, base);
  // the same XP dish eaten on both devices is still one dish
  for (const k of mine.extras) if (theirs.extras?.includes(k) && !base.extras?.includes(k)) p.xp -= claimedXp(k);
  p.classKills = addUp(mine.classKills, base.classKills, theirs.classKills ?? {});
  joinGuns(p, mine, theirs, base);
  return p;
}

export function createProfileSync(d: SyncDeps): () => Promise<void> {
  const load = (account: string): Memory => {
    try {
      const m = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Memory | null;
      if (m && m.account === account) return m;
    } catch {
      // unreadable: start over
    }
    return { account, base: null, sent: null };
  };
  const store = (m: Memory): void => {
    try {
      localStorage.setItem(KEY, JSON.stringify(m));
    } catch {
      // storage full: the next sync falls back to "more xp wins"
    }
  };

  const once = async (): Promise<void> => {
    const sess = d.session();
    if (!sess) return;
    const r = await d.request(sess.token);
    if (!r || d.session()?.token !== sess.token) return; // no answer: nothing is pushed blindly, the next save tries again
    const mem = load(r.name);
    const mine = d.profile();
    const before = JSON.stringify(mine);
    const theirs = r.profile as Partial<Profile> | null;
    if (theirs && typeof theirs.xp === 'number') {
      if (mem.sent && theirs.xp === mem.sent.xp && same(theirs.stats, mem.sent.stats)) mem.base = mem.sent;
      if (mem.base) Object.assign(mine, mergeProfile(mine, mem.base, theirs));
      else {
        const ev = { ...mine };
        joinEvent(ev, mine, theirs);
        if (theirs.xp >= mine.xp) Object.assign(mine, theirs, { stats: { ...mine.stats, ...(theirs.stats ?? {}) }, cosmetics: { ...mine.cosmetics, ...(theirs.cosmetics ?? {}) }, guns: gunsIn(theirs) });
        mine.xmas = ev.xmas;
        mine.extras = ev.extras;
      }
    }
    if (theirs && !theirs.gear && !mem.base?.gear) outfitGuns(mine); // the account predates gun levels: put on what its frags unlocked
    serveDishes(mine); // bombki from two devices may add up to another dish
    mine.name = r.name; // the account owns the nick
    if (JSON.stringify(mine) !== before) d.changed();
    const copy = structuredClone(mine);
    if (theirs && same(copy, { ...copy, xmas: null, extras: null, guns: null, ...theirs })) {
      store({ account: r.name, base: copy, sent: null });
      return;
    }
    store({ account: r.name, base: mem.base, sent: copy });
    if (await d.request(sess.token, copy)) store({ account: r.name, base: copy, sent: null });
  };

  // one round trip at a time; saves that come in meanwhile are covered by one more
  let running: Promise<void> | null = null;
  let again = false;
  return () => {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        await once();
      } while (again);
    })().finally(() => (running = null));
    return running;
  };
}
