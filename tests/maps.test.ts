import { describe, expect, it } from 'vitest';
import { MAP_IDS, MAPS, getMap } from '../src/shared/maps';
import { MIN_SOLIDS, validateMap } from '../tools/validate-maps';

describe('maps', () => {
  it('registry holds the five arenas', () => {
    expect([...MAP_IDS].sort()).toEqual(['karton', 'kosmos', 'kuchnia', 'plac', 'pokoj']);
    expect(getMap('nope')).toBe(MAPS[MAP_IDS[0]]);
  });

  for (const id of MAP_IDS) {
    it(`${id} is a finished map that passes the validator`, () => {
      const map = MAPS[id];
      expect(map.id).toBe(id);
      // Scaffolding stubs (kit.stubArena) have a handful of solids: an unfinished map must fail here.
      expect(map.solids.length, `${id} is still a stub`).toBeGreaterThanOrEqual(MIN_SOLIDS);
      expect(validateMap(map).errors).toEqual([]);
    }, 60_000);
  }
});
