import { describe, expect, it } from 'vitest';
import { Accounts } from '../src/server/auth';
import type { Store } from '../src/server/auth';

function memStore(): Store {
  const m = new Map<string, string>();
  return {
    read: async (k) => (m.has(k) ? (JSON.parse(m.get(k) as string) as unknown) : undefined),
    write: async (k, v) => void m.set(k, v),
    close: async () => {},
  };
}

describe('accounts', () => {
  it('registers, logs in, signs tokens and closes registration at the cap', async () => {
    const store = memStore();
    const acc = new Accounts(store, 3);
    await acc.init();
    const a = await acc.register('Mruczek', 'tajnehaslo');
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(acc.verify(a.token)).toBe('Mruczek');
    expect(acc.verify(a.token.slice(0, -2) + 'xx')).toBeNull();
    expect(acc.verify('nope')).toBeNull();

    expect((await acc.register('mruczek', 'innehaslo')).ok).toBe(false); // nick taken, case-insensitive
    expect((await acc.register('x', 'tajnehaslo')).ok).toBe(false);
    expect((await acc.register('Filemon', '123')).ok).toBe(false);
    expect((await acc.login('MRUCZEK', 'tajnehaslo')).ok).toBe(true);
    expect((await acc.login('Mruczek', 'zlehaslo')).ok).toBe(false);
    expect((await acc.login('Nikt', 'tajnehaslo')).ok).toBe(false);

    // racing registrations cannot exceed the cap
    const rush = await Promise.all(['Kot1', 'Kot2', 'Kot3', 'Kot4'].map((n) => acc.register(n, 'tajnehaslo')));
    expect(rush.filter((r) => r.ok).length).toBe(2);
    expect(acc.slots).toBe(0);
    const late = await acc.register('Spozniony', 'tajnehaslo');
    expect(late.ok === false && late.error).toBe('closed');

    // a restart keeps accounts and the token secret
    const again = new Accounts(store, 3);
    await again.init();
    expect(again.count).toBe(3);
    expect(again.verify(a.token)).toBe('Mruczek');
    expect(Accounts.profileId('Mruczek')).toMatch(/^[A-Za-z0-9-]{1,64}$/);
  });
});
