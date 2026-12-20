/**
 * Kici-Shooter 67 - map validator.
 *
 *   npx tsx tools/validate-maps.ts [mapId...]     (no ids = every map in MAPS; exit code 1 when any map has errors)
 *
 * validateMap() is also used by tests/maps.test.ts. Errors must be fixed, warnings are design hints.
 */
import type { CollisionWorld, NavGraph } from '../src/shared/api';
import { buildCollisionWorld } from '../src/shared/collision';
import { DT, EYE_HEIGHT, PLAYER_HEIGHT, PLAYER_RADIUS } from '../src/shared/constants';
import { MAPS } from '../src/shared/maps';
import { stepMovement } from '../src/shared/movement';
import { buildNavGraph } from '../src/shared/nav';
import { createPlayerCore, newStepOutput, resetStepOutput } from '../src/shared/player-step';
import type { InputCmd, MapDef, PickupKind, V3, Vec3 } from '../src/shared/types';

export const POSTER_IDS = [
  '67', 'sigma', 'skibidi_kuweta', 'chonk_chart', 'if_i_fits', 'this_is_fine', 'kotki_stonks', 'no_thoughts', 'deal_with_it', 'wow_such_miau', 'keep_calm',
  'wanted', 'oiia', 'happy', 'polska_gurom', 'rodzic_1000', 'side_eye', 'gg_ez', 'loading_cat', 'touch_grass', 'nie', 'teczowy_sledz',
];
/** Required [min, max] count per pickup kind. */
const PICKUP_RULES: Record<PickupKind, [number, number]> = {
  tecza: [1, 1], catnip67: [1, 1], catnip: [2, 2], chonk: [1, 1], cream: [1, 1], milk: [4, 6], tuna: [2, 3], kibble: [4, 5], armor: [2, 3],
};
/** A map with fewer solids than this is still a scaffolding stub. */
export const MIN_SOLIDS = 40;

export interface MapStats {
  /** Bounds footprint in metres (x, z). */
  size: [number, number];
  solids: number;
  decor: number;
  posters: number;
  spawns: number;
  pickups: number;
  pads: number;
  teleporters: number;
  hazards: number;
  navNodes: number;
  /** Share (0..1) of sampled nav cells that belong to the main connected component. */
  navCoverage: number;
  /** Distinct walkable height levels (flat areas of >= 20 m2). */
  levels: number;
  /** Simulated flight per jump pad: landing feet position (null = never lands), apex above the pad, air time. */
  padFlights: { land: V3 | null; apex: number; timeS: number }[];
}
export interface MapReport {
  errors: string[];
  warnings: string[];
  stats: MapStats;
}

const f = (n: number): string => String(Math.round(n * 100) / 100);
const at = (p: V3): string => `(${f(p[0])}, ${f(p[1])}, ${f(p[2])})`;
const vec = (p: V3, dy = 0): Vec3 => ({ x: p[0], y: p[1] + dy, z: p[2] });

export function validateMap(map: MapDef): MapReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const E = (m: string): void => void errors.push(m);
  const W = (m: string): void => void warnings.push(m);
  const bmin = map.bounds.min;
  const bmax = map.bounds.max;
  const posters = map.decor.filter((d) => d.kind === 'poster');
  const stats: MapStats = {
    size: [bmax[0] - bmin[0], bmax[2] - bmin[2]],
    solids: map.solids.length, decor: map.decor.length, posters: posters.length, spawns: map.spawns.length, pickups: map.pickups.length,
    pads: map.jumpPads.length, teleporters: map.teleporters.length, hazards: map.hazards.length, navNodes: 0, navCoverage: 0, levels: 0, padFlights: [],
  };
  const inside = (p: V3, slack = 0): boolean => [0, 1, 2].every((a) => p[a] >= bmin[a] - slack && p[a] <= bmax[a] + slack);
  const count = (what: string, n: number, lo: number, hi: number, warnOnly = false): void => {
    if (n < lo || n > hi) (warnOnly ? W : E)(`${what}: ${n} (expected ${lo === hi ? lo : `${lo}-${hi}`})`);
  };

  // --- texts ---------------------------------------------------------------
  for (const k of ['name', 'bookTitle', 'story', 'moral'] as const) for (const l of ['pl', 'en'] as const) if (!map[k]?.[l]?.trim()) E(`${k}.${l} is empty`);
  if (!map.bookTitle.pl.startsWith('Kici-Shooter') || !map.bookTitle.en.startsWith('Kici-Shooter')) W('bookTitle should start with "Kici-Shooter" in both languages');
  if (!map.moral.pl.startsWith('Mora\u0142:') || !map.moral.en.startsWith('Moral:')) W('moral should start with "Mora\u0142:" / "Moral:"');
  if (/[\u2013\u2014]/.test(JSON.stringify(map))) E('a long dash character is used in a text / label (use "-")');

  // --- bounds, budget, solids ---------------------------------------------
  if (![0, 1, 2].every((a) => bmin[a] < bmax[a])) E('bounds.min must be below bounds.max on every axis');
  if (Math.min(...stats.size) < 40 || Math.max(...stats.size) > 90) W(`unusual footprint ${f(stats.size[0])} x ${f(stats.size[1])} m (expected about 50-80)`);
  if (map.solids.length < MIN_SOLIDS) E(`only ${map.solids.length} solids: this map is still a scaffolding stub (needs >= ${MIN_SOLIDS})`);
  count('solids', map.solids.length, 1, 240);
  count('decor items', map.decor.length, 0, 140);
  count('spawn points', map.spawns.length, 10, 14);
  count('pickups', map.pickups.length, 18, 24);
  count('jump pads', map.jumpPads.length, 2, 5);
  count('teleporters', map.teleporters.length, 0, 4);
  count('posters', posters.length, 8, 14, true);
  if (map.teleporters.length % 2) W('odd number of teleporters (they should come in pairs)');
  for (const k of Object.keys(PICKUP_RULES) as PickupKind[]) count(`'${k}' pickups`, map.pickups.filter((p) => p.kind === k).length, PICKUP_RULES[k][0], PICKUP_RULES[k][1]);
  for (const d of posters) if (!POSTER_IDS.includes(d.param ?? '')) W(`poster at ${at(d.pos)} has unknown id '${d.param ?? ''}'`);

  const S = map.solids;
  const zfight: string[] = [];
  S.forEach((a, i) => {
    const tag = `solid #${i} (${a.shape} ${a.style}${a.label ? ` "${a.label}"` : ''} at ${at(a.min)})`;
    if (![0, 1, 2].every((k) => a.max[k] - a.min[k] > 1e-4)) E(`${tag} has zero / negative size`);
    if (!inside(a.min, a.invisible ? 2 : 0.001) || !inside(a.max, a.invisible ? 2 : 0.001)) E(`${tag} sticks out of the map bounds`);
    for (let j = i + 1; j < S.length; j++) {
      const b = S[j];
      if ([0, 1, 2].every((k) => Math.abs(a.min[k] - b.min[k]) < 0.01 && Math.abs(a.max[k] - b.max[k]) < 0.01)) E(`${tag} has the same bounds as solid #${j}`);
      else if (!a.invisible && !b.invisible && a.shape !== 'ramp' && b.shape !== 'ramp' && Math.abs(a.max[1] - b.max[1]) < 0.015) {
        const ox = Math.min(a.max[0], b.max[0]) - Math.max(a.min[0], b.min[0]);
        const oz = Math.min(a.max[2], b.max[2]) - Math.max(a.min[2], b.min[2]);
        if (ox > 0.05 && oz > 0.05) zfight.push(`#${i}/#${j} at y=${f(a.max[1])} near (${f(Math.max(a.min[0], b.min[0]))}, ${f(Math.max(a.min[2], b.min[2]))})`);
      }
    }
  });
  if (zfight.length) W(`z-fighting risk, coplanar overlapping top faces: ${zfight.slice(0, 8).join('; ')}${zfight.length > 8 ? ` (+${zfight.length - 8} more)` : ''}`);
  map.hazards.forEach((h, i) => {
    if (!inside(h.min) || !inside(h.max) || ![0, 1, 2].every((a) => h.min[a] < h.max[a])) E(`hazard #${i} (${h.kind}) is degenerate or outside the bounds`);
  });

  // --- physics world + nav graph ------------------------------------------
  let world: CollisionWorld;
  let nav: NavGraph;
  try {
    world = buildCollisionWorld(map);
    nav = buildNavGraph(map, world);
  } catch (err) {
    E(`building the collision world / nav graph failed: ${(err as Error).message}`);
    return { errors, warnings, stats };
  }
  stats.navNodes = nav.size;
  /** On the ground (within tol) and the player hull fits there. */
  const stand = (label: string, p: V3, tol: number): boolean => {
    const g = world.groundHeight(p[0], p[2], p[1] + 0.3);
    if (!inside(p)) E(`${label} ${at(p)} is outside the bounds`);
    else if (g === null || Math.abs(g - p[1]) > tol) E(`${label} ${at(p)} is not on the ground (ground below it: ${g === null ? 'none' : `y=${f(g)}`})`);
    else if (world.overlapsCylinder(vec(p, 0.03), PLAYER_RADIUS, PLAYER_HEIGHT)) E(`${label} ${at(p)}: a cat does not fit there (overlaps a solid)`);
    else return true;
    return false;
  };
  /** A main-component nav node exists close to p (feet position). */
  const reach = (label: string, p: V3): boolean => {
    const n = nav.nearest(vec(p));
    if (n && Math.hypot(n.x - p[0], n.z - p[2]) <= 1.5 && Math.abs(n.y - p[1]) <= 1.2 && nav.isReachable(vec(p))) return true;
    E(`${label} ${at(p)} is not reachable for bots (no main-component nav node within 1.5 m; noNav surface or isolated spot?)`);
    return false;
  };

  // --- spawns ---------------------------------------------------------------
  map.spawns.forEach((s, i) => {
    const label = `spawn #${i}`;
    if (!stand(label, s.pos, 0.05) || !reach(label, s.pos)) return;
    if (world.overlapsCylinder(vec(s.pos, 0.55), 1.0, 0.9)) E(`${label} ${at(s.pos)} has less than 1 m clearance around it`);
    if (s.pos[1] < map.killY + 1) E(`${label} is at or below killY`);
    let seen = 0;
    map.spawns.forEach((o, j) => {
      if (j === i) return;
      if (world.lineOfSight(vec(s.pos, EYE_HEIGHT), vec(o.pos, EYE_HEIGHT))) seen++;
      if (j > i && Math.hypot(s.pos[0] - o.pos[0], s.pos[1] - o.pos[1], s.pos[2] - o.pos[2]) < 6) W(`spawns #${i} and #${j} are less than 6 m apart`);
    });
    if (seen > 2) W(`${label} ${at(s.pos)} sees ${seen} other spawns (max 2 recommended)`);
    for (const d of [1, 3, 5]) {
      const o = map.spawns[(i + d) % map.spawns.length];
      if (o !== s && !nav.findPath(vec(s.pos), vec(o.pos))) E(`no nav path from ${label} ${at(s.pos)} to spawn #${(i + d) % map.spawns.length} ${at(o.pos)}`);
    }
  });

  // --- pickups --------------------------------------------------------------
  map.pickups.forEach((p, i) => {
    const label = `pickup #${i} '${p.kind}'`;
    const g = world.groundHeight(p.pos[0], p.pos[2], p.pos[1] + 0.05);
    if (!inside(p.pos)) E(`${label} ${at(p.pos)} is outside the bounds`);
    else if (g === null || p.pos[1] - g < 0.3 || p.pos[1] - g > 1.2) E(`${label} ${at(p.pos)} must float 0.3-1.2 m above the ground (ground: ${g === null ? 'none' : `y=${f(g)}`})`);
    else if (world.overlapsCylinder(vec(p.pos, -0.2), 0.25, 0.4)) E(`${label} ${at(p.pos)} is inside a solid`);
    else reach(label, [p.pos[0], g, p.pos[2]]);
  });

  // --- jump pads: fly the real player controller ----------------------------
  const cmd: InputCmd = { seq: 0, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 0, emote: '', viewTick: -1 };
  const out = newStepOutput();
  map.jumpPads.forEach((p, i) => {
    const label = `jump pad #${i}`;
    stats.padFlights.push({ land: null, apex: 0, timeS: 0 });
    if (!stand(label, p.pos, 0.1) || !reach(label, p.pos)) return;
    const core = createPlayerCore('psotka');
    core.pos.x = p.pos[0]; core.pos.y = p.pos[1]; core.pos.z = p.pos[2];
    core.onGround = true;
    let launched = -1;
    let apex = 0;
    let t = 0;
    for (; t < 1500; t++) {
      resetStepOutput(out);
      cmd.seq = t;
      stepMovement(core, cmd, world, out);
      apex = Math.max(apex, core.pos.y - p.pos[1]);
      if (launched < 0 && out.jumpPad === i) launched = t;
      if (launched < 0 ? t > 5 : core.onGround && t - launched > 3) break;
      if (core.pos.y < map.killY || !inside([core.pos.x, core.pos.y, core.pos.z])) break;
    }
    const land: V3 = [core.pos.x, core.pos.y, core.pos.z];
    if (launched < 0) return E(`${label} ${at(p.pos)} does not trigger for a cat standing on it`);
    if (!core.onGround || core.pos.y < map.killY || !inside(land)) return E(`${label} ${at(p.pos)}: the flight never lands on solid ground (ends at ${at(land)})`);
    stats.padFlights[i] = { land, apex, timeS: (t - launched) * DT };
    if (Math.hypot(land[0] - p.pos[0], land[2] - p.pos[2]) < 1.5 && Math.abs(land[1] - p.pos[1]) < 0.6) W(`${label} ${at(p.pos)} lands right next to itself at ${at(land)}`);
    reach(`${label} landing`, land);
  });

  // --- teleporters ------------------------------------------------------------
  map.teleporters.forEach((t, i) => {
    if (stand(`teleporter #${i} trigger`, t.pos, 0.1)) reach(`teleporter #${i} trigger`, t.pos);
    if (stand(`teleporter #${i} dest`, t.dest, 0.1)) reach(`teleporter #${i} dest`, t.dest);
    map.teleporters.forEach((o, j) => {
      if (Math.hypot(t.dest[0] - o.pos[0], t.dest[1] - o.pos[1], t.dest[2] - o.pos[2]) < 2) E(`teleporter #${i} dest ${at(t.dest)} is within 2 m of the trigger of teleporter #${j}`);
    });
  });

  // --- nav coverage + height levels (1 m sample grid, every stacked floor) ---
  let total = 0;
  let main = 0;
  const hist = new Map<number, number>();
  for (let x = bmin[0] + 0.5; x < bmax[0]; x++) {
    for (let z = bmin[2] + 0.5; z < bmax[2]; z++) {
      let from = bmax[1];
      for (let k = 0; k < 10; k++) {
        const g = world.groundHeight(x, z, from);
        if (g === null) break;
        from = g - 0.5;
        const p = { x, y: g, z };
        const n = nav.nearest(p);
        if (!n || Math.abs(n.x - x) > 0.75 || Math.abs(n.z - z) > 0.75 || Math.abs(n.y - g) > 0.6) continue;
        total++;
        if (!nav.isReachable(p)) continue;
        main++;
        hist.set(Math.round(g * 2), (hist.get(Math.round(g * 2)) ?? 0) + 1);
      }
    }
  }
  stats.navCoverage = total ? main / total : 0;
  const flat = [...hist.entries()].filter(([, c]) => c >= 20).map(([k]) => k).sort((a, b) => a - b);
  stats.levels = flat.filter((k, i) => i === 0 || k - flat[i - 1] > 1).length;
  if (stats.navCoverage < 0.85) E(`the main nav component covers only ${f(stats.navCoverage * 100)}% of the walkable cells (>= 85% required): some area is cut off`);
  else if (stats.navCoverage < 0.95) W(`the main nav component covers ${f(stats.navCoverage * 100)}% of the walkable cells (>= 95% recommended)`);
  if (stats.levels < 3) W(`only ${stats.levels} distinct height level(s) with a real floor area (>= 3 required by the design rules)`);

  return { errors, warnings, stats };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
if (typeof process !== 'undefined' && /validate-maps\.[cm]?[jt]s$/.test(process.argv[1] ?? '')) {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(MAPS);
  const summary: string[] = [];
  let failed = false;
  for (const id of ids) {
    const map = MAPS[id];
    if (!map) {
      console.log(`\n=== ${id} ===\n  ERROR  unknown map id (known: ${Object.keys(MAPS).join(', ')})`);
      summary.push(`  ${id.padEnd(10)} FAILED  unknown map id`);
      failed = true;
      continue;
    }
    const { errors, warnings, stats: s } = validateMap(map);
    console.log(`\n=== ${id}  "${map.name.pl}"  ${f(s.size[0])} x ${f(s.size[1])} m ===`);
    console.log(`  solids ${s.solids}/240  decor ${s.decor}/140 (posters ${s.posters})  spawns ${s.spawns}  pickups ${s.pickups}  pads ${s.pads}  teleporters ${s.teleporters}  hazards ${s.hazards}`);
    console.log(`  nav: ${s.navNodes} nodes, main component ${f(s.navCoverage * 100)}%, ${s.levels} height levels`);
    s.padFlights.forEach((p, i) => console.log(`  pad #${i} ${at(map.jumpPads[i].pos)} -> ${p.land ? `lands ${at(p.land)}, apex +${f(p.apex)} m, ${f(p.timeS)} s` : 'NO LANDING'}`));
    for (const e of errors) console.log(`  ERROR  ${e}`);
    for (const w of warnings) console.log(`  warn   ${w}`);
    console.log(`  RESULT: ${errors.length ? 'FAILED' : 'OK'} (${errors.length} errors, ${warnings.length} warnings)`);
    summary.push(`  ${id.padEnd(10)} ${errors.length ? 'FAILED' : 'OK    '}  ${errors.length} errors, ${warnings.length} warnings`);
    if (errors.length) failed = true;
  }
  console.log(`\nSUMMARY\n${summary.join('\n')}`);
  process.exit(failed ? 1 : 0);
}
