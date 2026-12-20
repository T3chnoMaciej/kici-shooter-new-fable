/**
 * Kici-Shooter 67 - bot navigation graph.
 *
 * A 1 m XZ grid is sampled over the map bounds; every cell gets one node per standable
 * surface (multi-level maps work). Directed edges:
 *   walk  8-neighbours at similar height (or along a continuous walkable slope)
 *   jump  up to a ledge a cat can jump onto (0.6 .. 1.25 m)
 *   drop  down from a ledge (one way)
 *   pad   jump pad flight (simulated with the real player controller)
 *   tele  teleporter
 * findPath is A* (binary heap) with light string pulling on flat walk stretches.
 */
import type { CollisionWorld, NavGraph } from './api';
import { DT, GRAVITY, PLAYER_HEIGHT, PLAYER_RADIUS, RUN_SPEED } from './constants';
import type { MapDef, Solid, Vec3 } from './types';

const CELL = 1;
/** Radius used to decide whether a cat can stand in a cell (a bit slimmer than the real hull). */
const NODE_RADIUS = 0.3;
const WALK_DY = 0.6;
const JUMP_DY = 1.25;
const DROP_DY = 12;
const KNEE = 0.4;
const CHEST = 0.9;
const HEAD = 1.3;
/** Steepest walkable slope (normal.y = 0.6) as rise over run, with a little slack. */
const MAX_SLOPE = 1.35;

const E_WALK = 0;
const E_JUMP = 1;
const E_DROP = 2;
const E_PAD = 3;
const E_TELE = 4;

/** Top surface of a solid at (x, z), or null when the point is outside its footprint. */
function surfaceY(s: Solid, x: number, z: number): number | null {
  const x0 = Math.min(s.min[0], s.max[0]);
  const x1 = Math.max(s.min[0], s.max[0]);
  const z0 = Math.min(s.min[2], s.max[2]);
  const z1 = Math.max(s.min[2], s.max[2]);
  const y0 = Math.min(s.min[1], s.max[1]);
  const y1 = Math.max(s.min[1], s.max[1]);
  if (s.shape === 'cyl') {
    const r = (x1 - x0) * 0.5;
    const ox = x - (x0 + x1) * 0.5;
    const oz = z - (z0 + z1) * 0.5;
    return ox * ox + oz * oz <= r * r ? y1 : null;
  }
  if (x < x0 || x > x1 || z < z0 || z > z1) return null;
  if (s.shape === 'ramp') {
    let f: number;
    if (s.dir === 'x+') f = (x - x0) / (x1 - x0);
    else if (s.dir === 'x-') f = (x1 - x) / (x1 - x0);
    else if (s.dir === 'z+') f = (z - z0) / (z1 - z0);
    else f = (z1 - z) / (z1 - z0);
    return y0 + (f < 0 ? 0 : f > 1 ? 1 : f) * (y1 - y0);
  }
  return y1;
}

class Nav implements NavGraph {
  size = 0;
  private readonly world: CollisionWorld;
  private readonly gx0: number;
  private readonly gz0: number;
  private readonly w: number;
  private readonly d: number;
  private nx: Float64Array = new Float64Array(0);
  private ny: Float64Array = new Float64Array(0);
  private nz: Float64Array = new Float64Array(0);
  /** Nodes of cell c are cellStart[c] .. cellStart[c + 1] - 1, sorted by height. */
  private readonly cellStart: Int32Array;
  private edgeStart: Int32Array = new Int32Array(1);
  private edgeTo: Int32Array = new Int32Array(0);
  private edgeCost: Float32Array = new Float32Array(0);
  private edgeKind: Uint8Array = new Uint8Array(0);
  private inMain: Uint8Array = new Uint8Array(0);
  private mainNodes: Int32Array = new Int32Array(0);
  /** Shortcut edges (pads, teleporters) for the A* heuristic: from node, to node, cost. */
  private scFrom: number[] = [];
  private scTo: number[] = [];
  private scCost: number[] = [];
  private scRest: number[] = [];
  // A* state
  private g: Float32Array = new Float32Array(0);
  private hc: Float32Array = new Float32Array(0);
  private parent: Int32Array = new Int32Array(0);
  private parentKind: Uint8Array = new Uint8Array(0);
  private seen: Uint32Array = new Uint32Array(0);
  private closed: Uint32Array = new Uint32Array(0);
  private query = 0;
  private heapNode: Int32Array = new Int32Array(0);
  private heapF: Float32Array = new Float32Array(0);
  private heapLen = 0;
  private pathNode: Int32Array = new Int32Array(0);
  private pathKind: Uint8Array = new Uint8Array(0);
  private readonly a: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly b: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(map: MapDef, world: CollisionWorld) {
    this.world = world;
    const bmin = map.bounds.min;
    const bmax = map.bounds.max;
    this.gx0 = bmin[0];
    this.gz0 = bmin[2];
    this.w = Math.max(1, Math.ceil((bmax[0] - bmin[0]) / CELL));
    this.d = Math.max(1, Math.ceil((bmax[2] - bmin[2]) / CELL));
    this.cellStart = new Int32Array(this.w * this.d + 1);
    this.buildNodes(map);
    this.buildEdges(map);
  }

  // -------------------------------------------------------------------------
  // build
  // -------------------------------------------------------------------------

  private buildNodes(map: MapDef): void {
    const w = this.w;
    const d = this.d;
    const world = this.world;
    const bmin = map.bounds.min;
    const bmax = map.bounds.max;
    const cand: number[][] = new Array(w * d);
    for (let i = 0; i < map.solids.length; i++) {
      const s = map.solids[i];
      if (s.noCollide || s.noNav || s.invisible) continue;
      const x0 = Math.min(s.min[0], s.max[0]);
      const x1 = Math.max(s.min[0], s.max[0]);
      const z0 = Math.min(s.min[2], s.max[2]);
      const z1 = Math.max(s.min[2], s.max[2]);
      let cx0 = Math.ceil((x0 - this.gx0) / CELL - 0.5);
      let cx1 = Math.floor((x1 - this.gx0) / CELL - 0.5);
      let cz0 = Math.ceil((z0 - this.gz0) / CELL - 0.5);
      let cz1 = Math.floor((z1 - this.gz0) / CELL - 0.5);
      if (cx0 < 0) cx0 = 0;
      if (cz0 < 0) cz0 = 0;
      if (cx1 >= w) cx1 = w - 1;
      if (cz1 >= d) cz1 = d - 1;
      for (let cz = cz0; cz <= cz1; cz++) {
        const z = this.gz0 + (cz + 0.5) * CELL;
        for (let cx = cx0; cx <= cx1; cx++) {
          const x = this.gx0 + (cx + 0.5) * CELL;
          const y = surfaceY(s, x, z);
          if (y === null) continue;
          const c = cz * w + cx;
          (cand[c] ??= []).push(y);
        }
      }
    }
    const xs: number[] = [];
    const ys: number[] = [];
    const zs: number[] = [];
    const p = this.a;
    const topY = bmax[1];
    const lowY = Math.max(bmin[1], map.killY);
    for (let cz = 0; cz < d; cz++) {
      const z = this.gz0 + (cz + 0.5) * CELL;
      for (let cx = 0; cx < w; cx++) {
        const c = cz * w + cx;
        this.cellStart[c] = xs.length;
        const list = cand[c];
        if (!list) continue;
        const x = this.gx0 + (cx + 0.5) * CELL;
        if (x >= bmax[0] || z >= bmax[2]) continue;
        list.sort((m, n) => m - n);
        let last = -Infinity;
        for (let k = 0; k < list.length; k++) {
          const y = list[k];
          // Several solids sharing (almost) the same top make one node.
          if (k + 1 < list.length && list[k + 1] - y < 0.05) continue;
          if (y - last < 0.05) continue;
          if (y <= lowY || y + 0.5 >= topY) continue;
          if (this.inHazard(map, x, y, z)) continue;
          p.x = x;
          // lift the probe so it clears slopes (a flat-bottomed cylinder would clip the uphill side of a ramp)
          p.y = y + 0.35;
          p.z = z;
          if (world.overlapsCylinder(p, NODE_RADIUS, PLAYER_HEIGHT - 0.33)) continue;
          xs.push(x);
          ys.push(y);
          zs.push(z);
          last = y;
        }
      }
    }
    this.cellStart[w * d] = xs.length;
    this.size = xs.length;
    this.nx = Float64Array.from(xs);
    this.ny = Float64Array.from(ys);
    this.nz = Float64Array.from(zs);
  }

  private inHazard(map: MapDef, x: number, y: number, z: number): boolean {
    for (let i = 0; i < map.hazards.length; i++) {
      const hz = map.hazards[i];
      if (x < hz.min[0] || x > hz.max[0] || z < hz.min[2] || z > hz.max[2]) continue;
      if (y + 1 >= hz.min[1] && y <= hz.max[1]) return true;
    }
    return false;
  }

  /** Node in cell (cx, cz) whose height is within tol of y, or -1. */
  private nodeAt(cx: number, cz: number, y: number, tol: number): number {
    if (cx < 0 || cz < 0 || cx >= this.w || cz >= this.d) return -1;
    const c = cz * this.w + cx;
    let best = -1;
    let bd = tol;
    for (let i = this.cellStart[c]; i < this.cellStart[c + 1]; i++) {
      const dy = Math.abs(this.ny[i] - y);
      if (dy <= bd) {
        bd = dy;
        best = i;
      }
    }
    return best;
  }

  /** Knee, chest (with body width) and head clearance between two feet positions. */
  private clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const a = this.a;
    const b = this.b;
    const world = this.world;
    a.x = ax;
    a.z = az;
    b.x = bx;
    b.z = bz;
    a.y = ay + KNEE;
    b.y = by + KNEE;
    if (!world.lineOfSight(a, b)) return false;
    a.y = ay + HEAD;
    b.y = by + HEAD;
    if (!world.lineOfSight(a, b)) return false;
    a.y = ay + CHEST;
    b.y = by + CHEST;
    return world.sweepSphere(a, b, NODE_RADIUS) === null;
  }

  private columnClear(x: number, z: number, yLow: number, yHigh: number): boolean {
    const a = this.a;
    const b = this.b;
    a.x = x;
    a.z = z;
    a.y = yHigh;
    b.x = x;
    b.z = z;
    b.y = yLow;
    return this.world.lineOfSight(a, b);
  }

  private buildEdges(map: MapDef): void {
    const n = this.size;
    const w = this.w;
    const world = this.world;
    const nx = this.nx;
    const ny = this.ny;
    const nz = this.nz;
    const from: number[] = [];
    const to: number[] = [];
    const cost: number[] = [];
    const kind: number[] = [];
    const add = (f: number, t: number, c: number, k: number): void => {
      from.push(f);
      to.push(t);
      cost.push(c);
      kind.push(k);
    };
    // Each unordered pair of neighbouring nodes is examined once.
    const offX = [1, 0, 1, 1];
    const offZ = [0, 1, 1, -1];
    for (let cz = 0; cz < this.d; cz++) {
      for (let cx = 0; cx < w; cx++) {
        const c = cz * w + cx;
        for (let i = this.cellStart[c]; i < this.cellStart[c + 1]; i++) {
          for (let o = 0; o < 4; o++) {
            const ox = cx + offX[o];
            const oz = cz + offZ[o];
            if (ox < 0 || oz < 0 || ox >= w || oz >= this.d) continue;
            const diag = o >= 2;
            const oc = oz * w + ox;
            for (let j = this.cellStart[oc]; j < this.cellStart[oc + 1]; j++) {
              const lo = ny[i] <= ny[j] ? i : j;
              const hi = lo === i ? j : i;
              const dy = ny[hi] - ny[lo];
              if (dy > DROP_DY) continue;
              const run = diag ? Math.SQRT2 : 1;
              const mx = (nx[i] + nx[j]) * 0.5;
              const mz = (nz[i] + nz[j]) * 0.5;
              let walk = false;
              if (dy <= MAX_SLOPE * run) {
                // Ground between the two nodes: no pit, and for bigger height differences a continuous slope.
                const gh = world.groundHeight(mx, mz, ny[hi] + 0.1);
                if (gh !== null) {
                  if (dy <= WALK_DY) walk = gh >= ny[lo] - 0.3;
                  else walk = Math.abs(gh - (ny[lo] + ny[hi]) * 0.5) <= 0.15;
                }
              }
              if (walk) {
                if (diag) {
                  // No corner cutting: both orthogonal neighbours must be standable too.
                  if (this.nodeAt(ox, cz, ny[i], WALK_DY) < 0 || this.nodeAt(cx, oz, ny[i], WALK_DY) < 0) continue;
                }
                if (!this.clear(nx[i], ny[i], nz[i], nx[j], ny[j], nz[j])) continue;
                const len = Math.hypot(run, dy);
                add(i, j, len, E_WALK);
                add(j, i, len, E_WALK);
                continue;
              }
              if (diag || dy <= WALK_DY) continue;
              // Ledge: step out at the upper level, then straight down.
              if (!this.clear(nx[hi], ny[hi], nz[hi], nx[lo], ny[hi], nz[lo])) continue;
              if (!this.columnClear(nx[lo], nz[lo], ny[lo] + 0.3, ny[hi] + KNEE)) continue;
              add(hi, lo, run + 0.5 + dy * 0.25, E_DROP);
              if (dy <= JUMP_DY && this.columnClear(nx[lo], nz[lo], ny[lo] + HEAD, ny[hi] + PLAYER_HEIGHT - 0.05)) add(lo, hi, run + dy + 1.2, E_JUMP);
            }
          }
        }
      }
    }

    // Jump pads: fly the arc with the real controller.
    for (let i = 0; i < map.jumpPads.length; i++) {
      const pad = map.jumpPads[i];
      const src = this.nearestIndex(pad.pos[0], pad.pos[1], pad.pos[2], 3, false);
      if (src < 0) continue;
      this.padEdges(map, i, src, add);
    }
    for (let i = 0; i < map.teleporters.length; i++) {
      const tp = map.teleporters[i];
      const src = this.nearestIndex(tp.pos[0], tp.pos[1], tp.pos[2], 3, false);
      const dst = this.nearestIndex(tp.dest[0], tp.dest[1], tp.dest[2], 4, false);
      if (src < 0 || dst < 0 || src === dst) continue;
      add(src, dst, 1.5, E_TELE);
    }

    // CSR
    const m = from.length;
    const start = new Int32Array(n + 1);
    for (let e = 0; e < m; e++) start[from[e] + 1]++;
    for (let i = 0; i < n; i++) start[i + 1] += start[i];
    const fill = start.slice(0, n);
    this.edgeTo = new Int32Array(m);
    this.edgeCost = new Float32Array(m);
    this.edgeKind = new Uint8Array(m);
    for (let e = 0; e < m; e++) {
      const at = fill[from[e]]++;
      this.edgeTo[at] = to[e];
      this.edgeCost[at] = cost[e];
      this.edgeKind[at] = kind[e];
      if (kind[e] === E_PAD || kind[e] === E_TELE) {
        this.scFrom.push(from[e]);
        this.scTo.push(to[e]);
        this.scCost.push(cost[e]);
        this.scRest.push(0);
      }
    }
    this.edgeStart = start;

    this.buildComponents(map, from, to, kind);

    this.g = new Float32Array(n);
    this.hc = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.parentKind = new Uint8Array(n);
    this.seen = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    this.heapNode = new Int32Array(m + n + 8);
    this.heapF = new Float32Array(m + n + 8);
    this.pathNode = new Int32Array(n + 1);
    this.pathKind = new Uint8Array(n + 1);
  }

  private padEdges(map: MapDef, index: number, src: number, add: (f: number, t: number, c: number, k: number) => void): void {
    const pad = map.jumpPads[index];
    const world = this.world;
    const pos: Vec3 = { x: pad.pos[0], y: pad.pos[1] + 0.05, z: pad.pos[2] };
    const vel: Vec3 = { x: pad.vel[0], y: pad.vel[1], z: pad.vel[2] };
    const halfG = GRAVITY * map.theme.gravity * DT * 0.5;
    const targets: number[] = [];
    const costs: number[] = [];
    const push = (node: number, c: number): void => {
      if (node < 0 || node === src || targets.includes(node)) return;
      targets.push(node);
      costs.push(c);
    };
    let landed = false;
    let ticks = 0;
    for (; ticks < 1500; ticks++) {
      vel.y -= halfG;
      const res = world.moveCylinder(pos, vel, PLAYER_RADIUS, PLAYER_HEIGHT, DT, 0, false);
      if (res.onGround && ticks > 1) {
        landed = true;
        break;
      }
      vel.y -= halfG;
      if (pos.y < map.killY) break;
      // On the way down a little air control reaches ledges next to the arc.
      if (vel.y < 0 && ticks % 4 === 0 && targets.length < 6) {
        const reach = Math.min(2.5, 0.6 * ticks * DT) + 0.5;
        const r = Math.ceil(reach);
        const cx = Math.floor((pos.x - this.gx0) / CELL);
        const cz = Math.floor((pos.z - this.gz0) / CELL);
        for (let oz = -r; oz <= r; oz++) {
          for (let ox = -r; ox <= r; ox++) {
            const node = this.nodeAt(cx + ox, cz + oz, pos.y - 0.3, 0.3);
            if (node < 0 || this.ny[node] < pad.pos[1] + JUMP_DY) continue;
            if (Math.hypot(this.nx[node] - pos.x, this.nz[node] - pos.z) > reach) continue;
            this.a.x = pos.x;
            this.a.y = pos.y + CHEST;
            this.a.z = pos.z;
            this.b.x = this.nx[node];
            this.b.y = this.ny[node] + CHEST;
            this.b.z = this.nz[node];
            if (world.sweepSphere(this.a, this.b, NODE_RADIUS) !== null) continue;
            push(node, 1.5 + ticks * DT * RUN_SPEED * 0.5);
          }
        }
      }
    }
    if (landed) push(this.nearestIndex(pos.x, pos.y, pos.z, 3, false), 1.5 + ticks * DT * RUN_SPEED * 0.5);
    for (let k = 0; k < targets.length; k++) add(src, targets[k], costs[k], E_PAD);
  }

  private buildComponents(map: MapDef, from: number[], to: number[], kind: number[]): void {
    const n = this.size;
    this.inMain = new Uint8Array(n);
    if (n === 0) {
      this.mainNodes = new Int32Array(0);
      return;
    }
    // Union-find over two-way links (walk + jump, every jump has its drop back).
    const uf = new Int32Array(n);
    for (let i = 0; i < n; i++) uf[i] = i;
    const find = (x: number): number => {
      while (uf[x] !== x) {
        uf[x] = uf[uf[x]];
        x = uf[x];
      }
      return x;
    };
    for (let e = 0; e < from.length; e++) {
      if (kind[e] !== E_WALK && kind[e] !== E_JUMP) continue;
      const ra = find(from[e]);
      const rb = find(to[e]);
      if (ra !== rb) uf[ra] = rb;
    }
    const sizeOf = new Int32Array(n);
    for (let i = 0; i < n; i++) sizeOf[find(i)]++;
    const spawnsIn = new Int32Array(n);
    for (let i = 0; i < map.spawns.length; i++) {
      const sp = map.spawns[i].pos;
      const node = this.nearestIndex(sp[0], sp[1], sp[2], 4, false);
      if (node >= 0) spawnsIn[find(node)]++;
    }
    let root = find(0);
    for (let i = 0; i < n; i++) {
      if (uf[i] !== i) continue;
      if (spawnsIn[i] > spawnsIn[root] || (spawnsIn[i] === spawnsIn[root] && sizeOf[i] > sizeOf[root])) root = i;
    }
    // Everything that can be reached from the core AND can get back to it (pads, drops, teleporters).
    const fwd = new Uint8Array(n);
    const back = new Uint8Array(n);
    const queue = new Int32Array(n);
    const m = from.length;
    const rstart = new Int32Array(n + 1);
    for (let e = 0; e < m; e++) rstart[to[e] + 1]++;
    for (let i = 0; i < n; i++) rstart[i + 1] += rstart[i];
    const rfill = rstart.slice(0, n);
    const rfrom = new Int32Array(m);
    for (let e = 0; e < m; e++) rfrom[rfill[to[e]]++] = from[e];
    let head = 0;
    let tail = 0;
    for (let i = 0; i < n; i++) {
      if (find(i) === root) {
        fwd[i] = 1;
        queue[tail++] = i;
      }
    }
    while (head < tail) {
      const u = queue[head++];
      for (let e = this.edgeStart[u]; e < this.edgeStart[u + 1]; e++) {
        const v = this.edgeTo[e];
        if (fwd[v] === 0) {
          fwd[v] = 1;
          queue[tail++] = v;
        }
      }
    }
    head = 0;
    tail = 0;
    for (let i = 0; i < n; i++) {
      if (find(i) === root) {
        back[i] = 1;
        queue[tail++] = i;
      }
    }
    while (head < tail) {
      const u = queue[head++];
      for (let e = rstart[u]; e < rstart[u + 1]; e++) {
        const v = rfrom[e];
        if (back[v] === 0) {
          back[v] = 1;
          queue[tail++] = v;
        }
      }
    }
    const main: number[] = [];
    for (let i = 0; i < n; i++) {
      if (fwd[i] === 1 && back[i] === 1) {
        this.inMain[i] = 1;
        main.push(i);
      }
    }
    this.mainNodes = Int32Array.from(main);
  }

  // -------------------------------------------------------------------------
  // queries
  // -------------------------------------------------------------------------

  /** Nearest node to a feet position (search rings of cells). mainOnly restricts to the main component. */
  private nearestIndex(x: number, y: number, z: number, maxRing: number, mainOnly: boolean): number {
    const w = this.w;
    const d = this.d;
    let cx = Math.floor((x - this.gx0) / CELL);
    let cz = Math.floor((z - this.gz0) / CELL);
    if (cx < 0) cx = 0;
    else if (cx >= w) cx = w - 1;
    if (cz < 0) cz = 0;
    else if (cz >= d) cz = d - 1;
    let best = -1;
    let bestD = Infinity;
    for (let ring = 0; ring <= maxRing; ring++) {
      // Nothing in this ring can beat what we have.
      if (best >= 0 && ring - 1 > bestD) break;
      for (let oz = -ring; oz <= ring; oz++) {
        const zz = cz + oz;
        if (zz < 0 || zz >= d) continue;
        const edge = oz === -ring || oz === ring;
        for (let ox = -ring; ox <= ring; ox += edge ? 1 : 2 * ring || 1) {
          const xx = cx + ox;
          if (xx < 0 || xx >= w) continue;
          const c = zz * w + xx;
          for (let i = this.cellStart[c]; i < this.cellStart[c + 1]; i++) {
            if (mainOnly && this.inMain[i] === 0) continue;
            let dy = this.ny[i] - y;
            // A node above the feet is a worse match than one below (we stand ON nodes).
            if (dy > 0.6) dy *= 2;
            const dist = Math.hypot(this.nx[i] - x, dy, this.nz[i] - z);
            if (dist < bestD) {
              bestD = dist;
              best = i;
            }
          }
        }
      }
    }
    return best;
  }

  nearest(p: Vec3): Vec3 | null {
    const i = this.nearestIndex(p.x, p.y, p.z, 10, false);
    return i < 0 ? null : { x: this.nx[i], y: this.ny[i], z: this.nz[i] };
  }

  isReachable(p: Vec3): boolean {
    const i = this.nearestIndex(p.x, p.y, p.z, 10, false);
    return i >= 0 && this.inMain[i] === 1;
  }

  randomPoint(r: number): Vec3 {
    const list = this.mainNodes;
    if (list.length === 0) return { x: 0, y: 0, z: 0 };
    let k = Math.floor((r < 0 ? 0 : r) * list.length);
    if (!(k >= 0)) k = 0;
    if (k >= list.length) k = list.length - 1;
    const i = list[k];
    return { x: this.nx[i], y: this.ny[i], z: this.nz[i] };
  }

  private heapPush(node: number, f: number): void {
    const hn = this.heapNode;
    const hf = this.heapF;
    let i = this.heapLen++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hf[p] <= f) break;
      hn[i] = hn[p];
      hf[i] = hf[p];
      i = p;
    }
    hn[i] = node;
    hf[i] = f;
  }

  private heapPop(): number {
    const hn = this.heapNode;
    const hf = this.heapF;
    const top = hn[0];
    const len = --this.heapLen;
    if (len > 0) {
      const node = hn[len];
      const f = hf[len];
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= len) break;
        if (c + 1 < len && hf[c + 1] < hf[c]) c++;
        if (hf[c] >= f) break;
        hn[i] = hn[c];
        hf[i] = hf[c];
        i = c;
      }
      hn[i] = node;
      hf[i] = f;
    }
    return top;
  }

  private heuristic(i: number, goal: number): number {
    const x = this.nx[i];
    const y = this.ny[i];
    const z = this.nz[i];
    let h = Math.hypot(x - this.nx[goal], y - this.ny[goal], z - this.nz[goal]);
    for (let k = 0; k < this.scFrom.length; k++) {
      const s = this.scFrom[k];
      const via = Math.hypot(x - this.nx[s], y - this.ny[s], z - this.nz[s]) + this.scRest[k];
      if (via < h) h = via;
    }
    return h;
  }

  /** True if a cat can walk the straight line between two nodes on the same flat level. */
  private straight(i: number, j: number): boolean {
    const ax = this.nx[i];
    const az = this.nz[i];
    const y = this.ny[i];
    const dx = this.nx[j] - ax;
    const dz = this.nz[j] - az;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) return true;
    const px = (-dz / len) * 0.3;
    const pz = (dx / len) * 0.3;
    const steps = Math.ceil(len / 0.35);
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const x = ax + dx * t;
      const z = az + dz * t;
      for (let side = -1; side <= 1; side++) {
        const cx = Math.floor((x + px * side - this.gx0) / CELL);
        const cz = Math.floor((z + pz * side - this.gz0) / CELL);
        if (this.nodeAt(cx, cz, y, 0.25) < 0) return false;
      }
    }
    return true;
  }

  findPath(from: Vec3, to: Vec3, maxNodes?: number): Vec3[] | null {
    const n = this.size;
    if (n === 0) return null;
    const start = this.nearestIndex(from.x, from.y, from.z, 10, false);
    const goal = this.nearestIndex(to.x, to.y, to.z, 10, false);
    if (start < 0 || goal < 0) return null;
    if (start === goal) return [{ x: this.nx[goal], y: this.ny[goal], z: this.nz[goal] }];
    const limit = maxNodes !== undefined && maxNodes > 0 ? maxNodes : n;
    let q = ++this.query;
    if (q >= 0xfffffff0) {
      this.seen.fill(0);
      this.closed.fill(0);
      this.query = 1;
      q = 1;
    }
    for (let k = 0; k < this.scFrom.length; k++) {
      const t = this.scTo[k];
      this.scRest[k] = this.scCost[k] + Math.hypot(this.nx[t] - this.nx[goal], this.ny[t] - this.ny[goal], this.nz[t] - this.nz[goal]);
    }
    const g = this.g;
    const seen = this.seen;
    const closed = this.closed;
    this.heapLen = 0;
    g[start] = 0;
    seen[start] = q;
    this.parent[start] = -1;
    this.hc[start] = this.heuristic(start, goal);
    this.heapPush(start, this.hc[start]);
    let expanded = 0;
    let found = false;
    while (this.heapLen > 0) {
      const u = this.heapPop();
      if (closed[u] === q) continue;
      closed[u] = q;
      if (u === goal) {
        found = true;
        break;
      }
      if (++expanded > limit) break;
      const gu = g[u];
      for (let e = this.edgeStart[u]; e < this.edgeStart[u + 1]; e++) {
        const v = this.edgeTo[e];
        if (closed[v] === q) continue;
        const ng = gu + this.edgeCost[e];
        if (seen[v] === q) {
          if (ng >= g[v]) continue;
        } else {
          seen[v] = q;
          this.hc[v] = this.heuristic(v, goal);
        }
        g[v] = ng;
        this.parent[v] = u;
        this.parentKind[v] = this.edgeKind[e];
        this.heapPush(v, ng + this.hc[v]);
      }
    }
    if (!found) return null;
    // Reconstruct (goal -> start), then emit forward with string pulling.
    const pn = this.pathNode;
    const pk = this.pathKind;
    let len = 0;
    for (let u = goal; u >= 0; u = this.parent[u]) {
      pn[len] = u;
      pk[len] = u === start ? E_WALK : this.parentKind[u];
      len++;
    }
    // pn[len - 1] = start ... pn[0] = goal; pk[k] = kind of the edge arriving at pn[k].
    const out: Vec3[] = [];
    let i = len - 1;
    out.push({ x: this.nx[pn[i]], y: this.ny[pn[i]], z: this.nz[pn[i]] });
    while (i > 0) {
      let j = i - 1;
      if (pk[j] === E_WALK) {
        const y0 = this.ny[pn[i]];
        while (j > 0 && i - j < 24 && pk[j - 1] === E_WALK && Math.abs(this.ny[pn[j - 1]] - y0) <= 0.2 && Math.abs(this.ny[pn[j]] - y0) <= 0.2 && this.straight(pn[i], pn[j - 1])) j--;
      }
      out.push({ x: this.nx[pn[j]], y: this.ny[pn[j]], z: this.nz[pn[j]] });
      i = j;
    }
    return out;
  }
}

export function buildNavGraph(map: MapDef, world: CollisionWorld): NavGraph {
  return new Nav(map, world);
}
