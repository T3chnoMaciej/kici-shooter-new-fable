/**
 * Kici-Shooter 67 - static collision world (boxes, ramps, vertical cylinders).
 *
 * Everything is built on ONE primitive: sweeping a vertical cylinder (radius r, height h,
 * tracked point = feet centre) along a segment against convex solids. In configuration
 * space every solid becomes the intersection of
 *   - a Y slab            [min.y - h, max.y]
 *   - an XZ footprint     rounded rectangle (box / ramp) or circle (cylinder), grown by r
 *   - (ramps only)        the half space below the slope plane, pushed out by the cylinder rim
 * so a sweep is a ray-vs-convex interval test: exact for boxes and cylinders, slightly
 * conservative for the triangular side faces of ramps. With r = h = 0 the very same code
 * is an exact raycast. Because sweeps are continuous there is no tunnelling at any speed.
 *
 * The player controller (moveCylinder) is a Quake / Source style slide move:
 *   ground mode: horizontal slide (walkable slopes lift the velocity so horizontal speed is
 *                kept), step-up over ledges, then snap down to stay glued to stairs / ramps.
 *   air mode:    3D slide with velocity clipping, landing detection, ceilings.
 * The hull is always kept SKIN away from surfaces, which is what makes sliding along
 * seams between adjacent solids and resting in corners stable.
 *
 * Deterministic, allocation free in the hot paths (RayHit objects are only created on a hit;
 * the MoveResult returned by moveCylinder is ONE reused object per world - read it immediately).
 */
import type { CollisionWorld, MoveResult, RayHit } from './api';
import { MIN_WALKABLE_NORMAL_Y } from './constants';
import type { MapDef, Vec3 } from './types';

/** Spatial grid cell size (metres). */
const CELL = 4;
/** Distance the hull keeps from every surface. */
const SKIN = 0.001;
/** The hull is this much shorter than requested so a 1.5 m cat fits a 1.5 m gap. */
const HEIGHT_SHRINK = 0.01;
/** How far below the feet we look for ground while airborne. */
const GROUND_PROBE = 0.02;
/** Rising faster than this along a slope = still airborne (skimming), not standing. */
const GROUND_VY_MAX = 2.0;
/** Penetration deeper than this counts as an overlap. */
const OVERLAP_EPS = 1e-4;
const MAX_BUMPS = 6;
const MAX_PLANES = 5;
const MAX_RAY = 1e4;

const K_BOX = 0;
const K_RAMP = 1;
const K_CYL = 2;
const K_NONE = 3;

// --- scratch (single threaded, never held across calls) ----------------------
/** Normal of the last successful per-solid test. */
let sNx = 0;
let sNy = 0;
let sNz = 0;
/** Nearest hit of the last sweep / ray. */
let hNx = 0;
let hNy = 0;
let hNz = 0;
let hSolid = -1;
/** Footprint interval + entry normal. */
let fE = 0;
let fX = 0;
let fNx = 0;
let fNz = 0;
/** Penetration normal. */
let pNx = 0;
let pNy = 0;
let pNz = 0;
/** Slide move flags. */
let mWall = false;
let mCeil = false;
let mLanded = false;
let mStuck = false;
const plX = new Float64Array(MAX_PLANES);
const plY = new Float64Array(MAX_PLANES);
const plZ = new Float64Array(MAX_PLANES);
const plLift = new Uint8Array(MAX_PLANES);

/**
 * 2D line (p + t*d) against the rectangle [minx,maxx] x [minz,maxz] grown by r (rounded corners).
 * Sets fE / fX (entry / exit parameter, may be infinite when d = 0) and the entry normal.
 */
function rectFoot(minx: number, minz: number, maxx: number, maxz: number, r: number, px: number, pz: number, dx: number, dz: number): boolean {
  const ex0 = minx - r;
  const ex1 = maxx + r;
  const ez0 = minz - r;
  const ez1 = maxz + r;
  let te = -Infinity;
  let tx = Infinity;
  let eAxis = -1;
  let xAxis = -1;
  let eSign = 0;
  if (dx === 0) {
    if (px <= ex0 || px >= ex1) return false;
  } else {
    const inv = 1 / dx;
    if (dx > 0) {
      te = (ex0 - px) * inv;
      tx = (ex1 - px) * inv;
      eSign = -1;
    } else {
      te = (ex1 - px) * inv;
      tx = (ex0 - px) * inv;
      eSign = 1;
    }
    eAxis = 0;
    xAxis = 0;
  }
  if (dz === 0) {
    if (pz <= ez0 || pz >= ez1) return false;
  } else {
    const inv = 1 / dz;
    let a: number;
    let b: number;
    let s: number;
    if (dz > 0) {
      a = (ez0 - pz) * inv;
      b = (ez1 - pz) * inv;
      s = -1;
    } else {
      a = (ez1 - pz) * inv;
      b = (ez0 - pz) * inv;
      s = 1;
    }
    if (a > te) {
      te = a;
      eAxis = 1;
      eSign = s;
    }
    if (b < tx) {
      tx = b;
      xAxis = 1;
    }
  }
  if (te >= tx) return false;
  let nx = eAxis === 0 ? eSign : 0;
  let nz = eAxis === 1 ? eSign : 0;
  if (r > 0) {
    if (eAxis < 0) {
      // No horizontal motion: plain point test against the rounded corners.
      const qx = px < minx ? minx : px > maxx ? maxx : px;
      const qz = pz < minz ? minz : pz > maxz ? maxz : pz;
      const ddx = px - qx;
      const ddz = pz - qz;
      if (ddx * ddx + ddz * ddz >= r * r) return false;
    } else {
      const a = dx * dx + dz * dz;
      // Entry through a corner square -> the real entry is the corner circle (or a miss).
      let cx = 0;
      let cz = 0;
      let corner = false;
      if (eAxis === 0) {
        const ez = pz + dz * te;
        if (ez < minz) {
          corner = true;
          cz = minz;
        } else if (ez > maxz) {
          corner = true;
          cz = maxz;
        }
        cx = eSign < 0 ? minx : maxx;
      } else {
        const ex = px + dx * te;
        if (ex < minx) {
          corner = true;
          cx = minx;
        } else if (ex > maxx) {
          corner = true;
          cx = maxx;
        }
        cz = eSign < 0 ? minz : maxz;
      }
      if (corner) {
        const ox = px - cx;
        const oz = pz - cz;
        const b = ox * dx + oz * dz;
        const disc = b * b - a * (ox * ox + oz * oz - r * r);
        if (disc <= 0) return false;
        te = (-b - Math.sqrt(disc)) / a;
        nx = (ox + dx * te) / r;
        nz = (oz + dz * te) / r;
      }
      // Same for the exit point.
      corner = false;
      if (xAxis === 0) {
        const xz = pz + dz * tx;
        if (xz < minz) {
          corner = true;
          cz = minz;
        } else if (xz > maxz) {
          corner = true;
          cz = maxz;
        }
        cx = dx > 0 ? maxx : minx;
      } else {
        const xx = px + dx * tx;
        if (xx < minx) {
          corner = true;
          cx = minx;
        } else if (xx > maxx) {
          corner = true;
          cx = maxx;
        }
        cz = dz > 0 ? maxz : minz;
      }
      if (corner) {
        const ox = px - cx;
        const oz = pz - cz;
        const b = ox * dx + oz * dz;
        const disc = b * b - a * (ox * ox + oz * oz - r * r);
        if (disc <= 0) return false;
        tx = (-b + Math.sqrt(disc)) / a;
      }
      if (te >= tx) return false;
    }
  }
  fE = te;
  fX = tx;
  fNx = nx;
  fNz = nz;
  return true;
}

class World implements CollisionWorld {
  readonly map: MapDef;
  private readonly count: number;
  private readonly kind: Uint8Array;
  private readonly x0: Float64Array;
  private readonly y0: Float64Array;
  private readonly z0: Float64Array;
  private readonly x1: Float64Array;
  private readonly y1: Float64Array;
  private readonly z1: Float64Array;
  /** Ramp slope plane: unit normal (ny > 0), d, horizontal length of the normal, direction 0..3. */
  private readonly rnx: Float64Array;
  private readonly rny: Float64Array;
  private readonly rnz: Float64Array;
  private readonly rd: Float64Array;
  private readonly rnh: Float64Array;
  private readonly rdir: Uint8Array;
  /** Cylinder centre + radius. */
  private readonly ccx: Float64Array;
  private readonly ccz: Float64Array;
  private readonly ccr: Float64Array;
  // grid
  private gx0 = 0;
  private gz0 = 0;
  private gw = 1;
  private gd = 1;
  private cells: Int32Array[] = [];
  private readonly stamps: Int32Array;
  private stamp = 0;
  private readonly res: MoveResult = { onGround: false, groundNormalY: 1, hitWall: false, hitCeiling: false };

  constructor(map: MapDef) {
    this.map = map;
    const solids = map.solids;
    const n = solids.length;
    this.count = n;
    this.kind = new Uint8Array(n);
    this.x0 = new Float64Array(n);
    this.y0 = new Float64Array(n);
    this.z0 = new Float64Array(n);
    this.x1 = new Float64Array(n);
    this.y1 = new Float64Array(n);
    this.z1 = new Float64Array(n);
    this.rnx = new Float64Array(n);
    this.rny = new Float64Array(n);
    this.rnz = new Float64Array(n);
    this.rd = new Float64Array(n);
    this.rnh = new Float64Array(n);
    this.rdir = new Uint8Array(n);
    this.ccx = new Float64Array(n);
    this.ccz = new Float64Array(n);
    this.ccr = new Float64Array(n);
    this.stamps = new Int32Array(n);

    let bx0 = Infinity;
    let bz0 = Infinity;
    let bx1 = -Infinity;
    let bz1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const s = solids[i];
      const ax = Math.min(s.min[0], s.max[0]);
      const ay = Math.min(s.min[1], s.max[1]);
      const az = Math.min(s.min[2], s.max[2]);
      const cx = Math.max(s.min[0], s.max[0]);
      const cy = Math.max(s.min[1], s.max[1]);
      const cz = Math.max(s.min[2], s.max[2]);
      this.x0[i] = ax;
      this.y0[i] = ay;
      this.z0[i] = az;
      this.x1[i] = cx;
      this.y1[i] = cy;
      this.z1[i] = cz;
      const sx = cx - ax;
      const sy = cy - ay;
      const sz = cz - az;
      const finite = Number.isFinite(ax + ay + az + cx + cy + cz);
      if (s.noCollide || !finite || sx <= 0 || sy <= 0 || sz <= 0) {
        this.kind[i] = K_NONE;
        continue;
      }
      if (s.shape === 'cyl') {
        this.kind[i] = K_CYL;
        const r = sx * 0.5;
        this.ccx[i] = (ax + cx) * 0.5;
        this.ccz[i] = (az + cz) * 0.5;
        this.ccr[i] = r;
        // The collision footprint is the circle: keep the AABB tight around it.
        this.z0[i] = this.ccz[i] - r;
        this.z1[i] = this.ccz[i] + r;
      } else if (s.shape === 'ramp') {
        this.kind[i] = K_RAMP;
        let nx = 0;
        let ny = 0;
        let nz = 0;
        let qx = ax;
        let qz = az;
        let dir = 0;
        if (s.dir === 'x+') {
          nx = -sy;
          ny = sx;
          dir = 0;
        } else if (s.dir === 'x-') {
          nx = sy;
          ny = sx;
          qx = cx;
          dir = 1;
        } else if (s.dir === 'z+') {
          nz = -sy;
          ny = sz;
          dir = 2;
        } else {
          nz = sy;
          ny = sz;
          qz = cz;
          dir = 3;
        }
        const l = Math.hypot(nx, ny, nz);
        nx /= l;
        ny /= l;
        nz /= l;
        this.rnx[i] = nx;
        this.rny[i] = ny;
        this.rnz[i] = nz;
        this.rd[i] = nx * qx + ny * ay + nz * qz;
        this.rnh[i] = Math.hypot(nx, nz);
        this.rdir[i] = dir;
      } else {
        this.kind[i] = K_BOX;
      }
      if (this.x0[i] < bx0) bx0 = this.x0[i];
      if (this.z0[i] < bz0) bz0 = this.z0[i];
      if (this.x1[i] > bx1) bx1 = this.x1[i];
      if (this.z1[i] > bz1) bz1 = this.z1[i];
    }
    if (bx0 > bx1) {
      bx0 = 0;
      bz0 = 0;
      bx1 = CELL;
      bz1 = CELL;
    }
    this.gx0 = bx0 - 0.5;
    this.gz0 = bz0 - 0.5;
    this.gw = Math.max(1, Math.ceil((bx1 + 0.5 - this.gx0) / CELL));
    this.gd = Math.max(1, Math.ceil((bz1 + 0.5 - this.gz0) / CELL));
    const lists: number[][] = [];
    for (let c = 0; c < this.gw * this.gd; c++) lists.push([]);
    for (let i = 0; i < n; i++) {
      if (this.kind[i] === K_NONE) continue;
      const cx0 = this.cellX(this.x0[i]);
      const cx1 = this.cellX(this.x1[i]);
      const cz0 = this.cellZ(this.z0[i]);
      const cz1 = this.cellZ(this.z1[i]);
      for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) lists[cz * this.gw + cx].push(i);
    }
    this.cells = lists.map((l) => Int32Array.from(l));
  }

  private cellX(x: number): number {
    const c = Math.floor((x - this.gx0) / CELL);
    return c < 0 ? 0 : c >= this.gw ? this.gw - 1 : c;
  }

  private cellZ(z: number): number {
    const c = Math.floor((z - this.gz0) / CELL);
    return c < 0 ? 0 : c >= this.gd ? this.gd - 1 : c;
  }

  /** Surface height of ramp i at (x, z), clamped to the ramp footprint. */
  private rampY(i: number, x: number, z: number): number {
    let f: number;
    const dir = this.rdir[i];
    if (dir === 0) f = (x - this.x0[i]) / (this.x1[i] - this.x0[i]);
    else if (dir === 1) f = (this.x1[i] - x) / (this.x1[i] - this.x0[i]);
    else if (dir === 2) f = (z - this.z0[i]) / (this.z1[i] - this.z0[i]);
    else f = (this.z1[i] - z) / (this.z1[i] - this.z0[i]);
    if (f < 0) f = 0;
    else if (f > 1) f = 1;
    return this.y0[i] + f * (this.y1[i] - this.y0[i]);
  }

  /**
   * Penetration of the hull (feet at p) into solid i: distance to the nearest way out
   * (>= -1e-9 when inside or touching, -1 when clearly outside). Sets pN to the way out.
   */
  private pen(i: number, px: number, py: number, pz: number, r: number, h: number, sphere: boolean): number {
    const EPS = 1e-9;
    let best = this.y1[i] - py;
    if (best < -EPS) return -1;
    let nx = 0;
    let ny = 1;
    let nz = 0;
    let d = py - (this.y0[i] - h);
    if (d < -EPS) return -1;
    if (d < best) {
      best = d;
      ny = -1;
    }
    const k = this.kind[i];
    if (k === K_CYL) {
      const ox = px - this.ccx[i];
      const oz = pz - this.ccz[i];
      const dist = Math.hypot(ox, oz);
      d = this.ccr[i] + r - dist;
      if (d < -EPS) return -1;
      if (d < best) {
        best = d;
        ny = 0;
        if (dist > 1e-9) {
          nx = ox / dist;
          nz = oz / dist;
        } else {
          nx = 1;
          nz = 0;
        }
      }
    } else {
      const minx = this.x0[i];
      const maxx = this.x1[i];
      const minz = this.z0[i];
      const maxz = this.z1[i];
      const qx = px < minx ? minx : px > maxx ? maxx : px;
      const qz = pz < minz ? minz : pz > maxz ? maxz : pz;
      const ddx = px - qx;
      const ddz = pz - qz;
      const d2 = ddx * ddx + ddz * ddz;
      if (d2 > 0) {
        const dist = Math.sqrt(d2);
        d = r - dist;
        if (d < -EPS) return -1;
        if (d < best) {
          best = d;
          nx = ddx / dist;
          ny = 0;
          nz = ddz / dist;
        }
      } else {
        // Feet centre inside the core rectangle: nearest side.
        let m = px - minx;
        let mx = -1;
        let mz = 0;
        if (maxx - px < m) {
          m = maxx - px;
          mx = 1;
        }
        if (pz - minz < m) {
          m = pz - minz;
          mx = 0;
          mz = -1;
        }
        if (maxz - pz < m) {
          m = maxz - pz;
          mx = 0;
          mz = 1;
        }
        d = m + r;
        if (d < best) {
          best = d;
          nx = mx;
          ny = 0;
          nz = mz;
        }
      }
      if (k === K_RAMP) {
        const rx = this.rnx[i];
        const ry = this.rny[i];
        const rz = this.rnz[i];
        d = this.rd[i] + (sphere ? r * (1 - ry) : r * this.rnh[i]) - (rx * px + ry * py + rz * pz);
        if (d < -EPS) return -1;
        if (d < best) {
          best = d;
          nx = rx;
          ny = ry;
          nz = rz;
        }
      }
    }
    pNx = nx;
    pNy = ny;
    pNz = nz;
    return best;
  }

  /**
   * Sweeps the hull (feet at p, radius r, height h) by d against solid i.
   * Returns the hit fraction in [0, tMax) and sets sN, or -1.
   */
  private test(i: number, px: number, py: number, pz: number, dx: number, dy: number, dz: number, r: number, h: number, sphere: boolean, tMax: number): number {
    let tE = -Infinity;
    let tX = Infinity;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    const ya = this.y0[i] - h;
    const yb = this.y1[i];
    if (dy === 0) {
      if (py <= ya || py >= yb) return -1;
    } else if (dy > 0) {
      const inv = 1 / dy;
      tE = (ya - py) * inv;
      tX = (yb - py) * inv;
      ny = -1;
    } else {
      const inv = 1 / dy;
      tE = (yb - py) * inv;
      tX = (ya - py) * inv;
      ny = 1;
    }
    if (tX <= 0 || tE >= tMax) return -1;
    const k = this.kind[i];
    if (k === K_CYL) {
      const R = this.ccr[i] + r;
      const ox = px - this.ccx[i];
      const oz = pz - this.ccz[i];
      const a = dx * dx + dz * dz;
      const c = ox * ox + oz * oz - R * R;
      if (a < 1e-24) {
        if (c >= 0) return -1;
      } else {
        const b = ox * dx + oz * dz;
        const disc = b * b - a * c;
        if (disc <= 0) return -1;
        const sq = Math.sqrt(disc);
        const te = (-b - sq) / a;
        const tx = (-b + sq) / a;
        if (te > tE) {
          tE = te;
          nx = (ox + dx * te) / R;
          ny = 0;
          nz = (oz + dz * te) / R;
        }
        if (tx < tX) tX = tx;
      }
    } else {
      if (!rectFoot(this.x0[i], this.z0[i], this.x1[i], this.z1[i], r, px, pz, dx, dz)) return -1;
      if (fE > tE) {
        tE = fE;
        nx = fNx;
        ny = 0;
        nz = fNz;
      }
      if (fX < tX) tX = fX;
      if (k === K_RAMP) {
        const rx = this.rnx[i];
        const ry = this.rny[i];
        const rz = this.rnz[i];
        const dd = this.rd[i] + (sphere ? r * (1 - ry) : r * this.rnh[i]);
        const f0 = rx * px + ry * py + rz * pz - dd;
        const fd = rx * dx + ry * dy + rz * dz;
        if (fd < 0) {
          const t = -f0 / fd;
          if (t > tE) {
            tE = t;
            nx = rx;
            ny = ry;
            nz = rz;
          }
        } else if (fd > 0) {
          const t = -f0 / fd;
          if (t < tX) tX = t;
        } else if (f0 >= 0) return -1;
      }
    }
    if (tE >= tX || tX <= 0 || tE >= tMax) return -1;
    if (tE >= 0) {
      sNx = nx;
      sNy = ny;
      sNz = nz;
      return tE;
    }
    // Starting inside (or exactly on the surface): block only motion that goes deeper.
    if (this.pen(i, px, py, pz, r, h, sphere) < -1e-9) return -1;
    if (dx * pNx + dy * pNy + dz * pNz < 0) {
      sNx = pNx;
      sNy = pNy;
      sNz = pNz;
      return 0;
    }
    return -1;
  }

  /** Hull sweep against everything near the segment. Returns the hit fraction (1 = free) and sets hN / hSolid. */
  private sweep(px: number, py: number, pz: number, dx: number, dy: number, dz: number, r: number, h: number, sphere: boolean): number {
    hSolid = -1;
    let best = 1;
    const xa = (dx < 0 ? px + dx : px) - r;
    const xb = (dx > 0 ? px + dx : px) + r;
    const za = (dz < 0 ? pz + dz : pz) - r;
    const zb = (dz > 0 ? pz + dz : pz) + r;
    const gw = this.gw;
    let cx0 = Math.floor((xa - this.gx0) / CELL);
    let cx1 = Math.floor((xb - this.gx0) / CELL);
    let cz0 = Math.floor((za - this.gz0) / CELL);
    let cz1 = Math.floor((zb - this.gz0) / CELL);
    if (cx1 < 0 || cz1 < 0 || cx0 >= gw || cz0 >= this.gd) return 1;
    if (cx0 < 0) cx0 = 0;
    if (cz0 < 0) cz0 = 0;
    if (cx1 >= gw) cx1 = gw - 1;
    if (cz1 >= this.gd) cz1 = this.gd - 1;
    const stamp = ++this.stamp;
    const stamps = this.stamps;
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const list = this.cells[cz * gw + cx];
        for (let k = 0; k < list.length; k++) {
          const i = list[k];
          if (stamps[i] === stamp) continue;
          stamps[i] = stamp;
          const t = this.test(i, px, py, pz, dx, dy, dz, r, h, sphere, best);
          if (t >= 0 && t < best) {
            best = t;
            hNx = sNx;
            hNy = sNy;
            hNz = sNz;
            hSolid = i;
          }
        }
      }
    }
    return best;
  }

  /** Point ray through the grid (DDA). d is the full segment; returns the hit fraction (1 = free). */
  private ray(px: number, py: number, pz: number, dx: number, dy: number, dz: number, anyHit: boolean): number {
    hSolid = -1;
    let best = 1;
    const gw = this.gw;
    const gd = this.gd;
    const gx0 = this.gx0;
    const gz0 = this.gz0;
    const gx1 = gx0 + gw * CELL;
    const gz1 = gz0 + gd * CELL;
    let t0 = 0;
    let t1 = 1;
    if (dx === 0) {
      if (px < gx0 || px > gx1) return 1;
    } else {
      let ta = (gx0 - px) / dx;
      let tb = (gx1 - px) / dx;
      if (ta > tb) {
        const s = ta;
        ta = tb;
        tb = s;
      }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
    }
    if (dz === 0) {
      if (pz < gz0 || pz > gz1) return 1;
    } else {
      let ta = (gz0 - pz) / dz;
      let tb = (gz1 - pz) / dz;
      if (ta > tb) {
        const s = ta;
        ta = tb;
        tb = s;
      }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
    }
    if (t0 > t1) return 1;
    let cx = this.cellX(px + dx * t0);
    let cz = this.cellZ(pz + dz * t0);
    const stepX = dx > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    let tMaxX = dx !== 0 ? (gx0 + (cx + (dx > 0 ? 1 : 0)) * CELL - px) / dx : Infinity;
    let tMaxZ = dz !== 0 ? (gz0 + (cz + (dz > 0 ? 1 : 0)) * CELL - pz) / dz : Infinity;
    const tDeltaX = dx !== 0 ? CELL / Math.abs(dx) : Infinity;
    const tDeltaZ = dz !== 0 ? CELL / Math.abs(dz) : Infinity;
    const stamp = ++this.stamp;
    const stamps = this.stamps;
    for (;;) {
      const list = this.cells[cz * gw + cx];
      for (let k = 0; k < list.length; k++) {
        const i = list[k];
        if (stamps[i] === stamp) continue;
        stamps[i] = stamp;
        const t = this.test(i, px, py, pz, dx, dy, dz, 0, 0, false, best);
        if (t >= 0 && t < best) {
          best = t;
          hNx = sNx;
          hNy = sNy;
          hNz = sNz;
          hSolid = i;
          if (anyHit) return best;
        }
      }
      const tNext = tMaxX < tMaxZ ? tMaxX : tMaxZ;
      if (best <= tNext || tNext > t1) break;
      if (tMaxX < tMaxZ) {
        cx += stepX;
        tMaxX += tDeltaX;
        if (cx < 0 || cx >= gw) break;
      } else {
        cz += stepZ;
        tMaxZ += tDeltaZ;
        if (cz < 0 || cz >= gd) break;
      }
    }
    return best;
  }

  raycast(origin: Vec3, dir: Vec3, maxDist: number): RayHit | null {
    const dist = maxDist < MAX_RAY ? maxDist : MAX_RAY;
    if (!(dist > 0)) return null;
    const t = this.ray(origin.x, origin.y, origin.z, dir.x * dist, dir.y * dist, dir.z * dist, false);
    if (t >= 1) return null;
    const d = t * dist;
    return {
      t: d,
      point: { x: origin.x + dir.x * d, y: origin.y + dir.y * d, z: origin.z + dir.z * d },
      normal: { x: hNx, y: hNy, z: hNz },
      solid: hSolid,
    };
  }

  lineOfSight(a: Vec3, b: Vec3): boolean {
    return this.ray(a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z, true) >= 1;
  }

  sweepSphere(from: Vec3, to: Vec3, radius: number): RayHit | null {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const r = radius > 0 ? radius : 0;
    // The sphere is swept as its circumscribed vertical cylinder (exact on floors, walls,
    // ceilings and slopes; a touch early on convex edges, which is the safe side).
    const t = this.sweep(from.x, from.y - r, from.z, dx, dy, dz, r, 2 * r, true);
    if (t >= 1) return null;
    return {
      t: t * Math.hypot(dx, dy, dz),
      point: { x: from.x + dx * t, y: from.y + dy * t, z: from.z + dz * t },
      normal: { x: hNx, y: hNy, z: hNz },
      solid: hSolid,
    };
  }

  private overlap(px: number, py: number, pz: number, r: number, h: number): boolean {
    const gw = this.gw;
    let cx0 = Math.floor((px - r - this.gx0) / CELL);
    let cx1 = Math.floor((px + r - this.gx0) / CELL);
    let cz0 = Math.floor((pz - r - this.gz0) / CELL);
    let cz1 = Math.floor((pz + r - this.gz0) / CELL);
    if (cx1 < 0 || cz1 < 0 || cx0 >= gw || cz0 >= this.gd) return false;
    if (cx0 < 0) cx0 = 0;
    if (cz0 < 0) cz0 = 0;
    if (cx1 >= gw) cx1 = gw - 1;
    if (cz1 >= this.gd) cz1 = this.gd - 1;
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const list = this.cells[cz * gw + cx];
        for (let k = 0; k < list.length; k++) {
          if (this.pen(list[k], px, py, pz, r, h, false) > OVERLAP_EPS) return true;
        }
      }
    }
    return false;
  }

  overlapsCylinder(pos: Vec3, radius: number, height: number): boolean {
    return this.overlap(pos.x, pos.y, pos.z, radius, Math.max(0.05, height - HEIGHT_SHRINK));
  }

  groundHeight(x: number, z: number, fromY: number): number | null {
    const gx = Math.floor((x - this.gx0) / CELL);
    const gz = Math.floor((z - this.gz0) / CELL);
    if (gx < 0 || gz < 0 || gx >= this.gw || gz >= this.gd) return null;
    const list = this.cells[gz * this.gw + gx];
    const limit = fromY + 0.01;
    let best = -Infinity;
    for (let k = 0; k < list.length; k++) {
      const i = list[k];
      if (x < this.x0[i] || x > this.x1[i] || z < this.z0[i] || z > this.z1[i]) continue;
      const kind = this.kind[i];
      let top = this.y1[i];
      if (kind === K_CYL) {
        const ox = x - this.ccx[i];
        const oz = z - this.ccz[i];
        if (ox * ox + oz * oz > this.ccr[i] * this.ccr[i]) continue;
      } else if (kind === K_RAMP) {
        top = this.rampY(i, x, z);
      }
      if (top <= limit && top > best) best = top;
    }
    return best === -Infinity ? null : best;
  }

  /** Pushes an overlapping hull out along the shortest way (deepest solid first). */
  private depenetrate(pos: Vec3, r: number, h: number): void {
    const gw = this.gw;
    for (let iter = 0; iter < 8; iter++) {
      let cx0 = Math.floor((pos.x - r - this.gx0) / CELL);
      let cx1 = Math.floor((pos.x + r - this.gx0) / CELL);
      let cz0 = Math.floor((pos.z - r - this.gz0) / CELL);
      let cz1 = Math.floor((pos.z + r - this.gz0) / CELL);
      if (cx1 < 0 || cz1 < 0 || cx0 >= gw || cz0 >= this.gd) return;
      if (cx0 < 0) cx0 = 0;
      if (cz0 < 0) cz0 = 0;
      if (cx1 >= gw) cx1 = gw - 1;
      if (cz1 >= this.gd) cz1 = this.gd - 1;
      let deep = 1e-7;
      let nx = 0;
      let ny = 0;
      let nz = 0;
      let found = false;
      for (let cz = cz0; cz <= cz1; cz++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const list = this.cells[cz * gw + cx];
          for (let k = 0; k < list.length; k++) {
            const d = this.pen(list[k], pos.x, pos.y, pos.z, r, h, false);
            if (d > deep) {
              deep = d;
              nx = pNx;
              ny = pNy;
              nz = pNz;
              found = true;
            }
          }
        }
      }
      if (!found) return;
      const push = deep + SKIN;
      pos.x += nx * push;
      pos.y += ny * push;
      pos.z += nz * push;
    }
    // Wedged between solids: look for free space straight above.
    for (let k = 1; k <= 24; k++) {
      const y = pos.y + k * 0.25;
      if (!this.overlap(pos.x, y, pos.z, r, h)) {
        pos.y = y;
        return;
      }
    }
  }

  /**
   * Collide-and-slide for vel * dt. Ground mode: horizontal intent, walkable slopes lift the
   * velocity (horizontal speed kept), steep faces act as vertical walls. Air mode: plain clipping,
   * falling onto a walkable surface counts as a landing.
   */
  private slide(pos: Vec3, vel: Vec3, dt: number, r: number, h: number, ground: boolean): void {
    mWall = false;
    mCeil = false;
    mLanded = false;
    mStuck = false;
    let timeLeft = dt;
    let np = 0;
    const ovx = vel.x;
    const ovy = vel.y;
    const ovz = vel.z;
    for (let bump = 0; bump < MAX_BUMPS; bump++) {
      const dx = vel.x * timeLeft;
      const dy = vel.y * timeLeft;
      const dz = vel.z * timeLeft;
      if (dx * dx + dy * dy + dz * dz < 1e-14) break;
      const t = this.sweep(pos.x, pos.y, pos.z, dx, dy, dz, r, h, false);
      if (t >= 1) {
        pos.x += dx;
        pos.y += dy;
        pos.z += dz;
        break;
      }
      let nx = hNx;
      let ny = hNy;
      let nz = hNz;
      // Advance to the contact, stopping SKIN short of the surface (measured along its normal).
      const dn = dx * nx + dy * ny + dz * nz;
      const adv = dn < 0 ? t + SKIN / dn : t;
      if (adv > 0) {
        pos.x += dx * adv;
        pos.y += dy * adv;
        pos.z += dz * adv;
        timeLeft *= 1 - adv;
      }
      let lift = 0;
      if (ny >= MIN_WALKABLE_NORMAL_Y) {
        if (ground) lift = 1;
        else if (vel.y <= 0) {
          lift = 1;
          mLanded = true;
        }
      } else if (ny <= -0.5) {
        mCeil = true;
      } else {
        mWall = true;
        if (ground && ny > 0) {
          const l = Math.hypot(nx, nz);
          nx /= l;
          nz /= l;
          ny = 0;
        }
      }
      // Hitting a plane we already slide on: epsilon trouble, nudge away from it.
      let dup = false;
      for (let j = 0; j < np; j++) {
        if (nx * plX[j] + ny * plY[j] + nz * plZ[j] > 0.999) {
          dup = true;
          break;
        }
      }
      if (dup) {
        vel.x += nx * 0.02;
        vel.y += ny * 0.02;
        vel.z += nz * 0.02;
        continue;
      }
      if (np >= MAX_PLANES) {
        vel.x = 0;
        vel.y = 0;
        vel.z = 0;
        mStuck = !ground;
        break;
      }
      plX[np] = nx;
      plY[np] = ny;
      plZ[np] = nz;
      plLift[np] = lift;
      np++;
      // Find a velocity that does not move into any plane touched so far.
      const vx = vel.x;
      const vy = vel.y;
      const vz = vel.z;
      let cx = 0;
      let cy = 0;
      let cz = 0;
      let found = false;
      for (let i = 0; i < np && !found; i++) {
        const ax = plX[i];
        const ay = plY[i];
        const az = plZ[i];
        const d = vx * ax + vy * ay + vz * az;
        if (d >= 0) {
          cx = vx;
          cy = vy;
          cz = vz;
        } else if (plLift[i] === 1) {
          cx = vx;
          cy = -(ax * vx + az * vz) / ay;
          cz = vz;
        } else {
          cx = vx - ax * d;
          cy = vy - ay * d;
          cz = vz - az * d;
        }
        found = true;
        for (let j = 0; j < np; j++) {
          if (j !== i && cx * plX[j] + cy * plY[j] + cz * plZ[j] < -1e-9) {
            found = false;
            break;
          }
        }
      }
      let dead = false;
      if (found) {
        vel.x = cx;
        vel.y = cy;
        vel.z = cz;
      } else if (np === 2) {
        // Slide along the crease between the two planes.
        let ex = plY[0] * plZ[1] - plZ[0] * plY[1];
        let ey = plZ[0] * plX[1] - plX[0] * plZ[1];
        let ez = plX[0] * plY[1] - plY[0] * plX[1];
        const l = Math.hypot(ex, ey, ez);
        if (l < 1e-6) dead = true;
        else {
          ex /= l;
          ey /= l;
          ez /= l;
          const s = ex * vx + ey * vy + ez * vz;
          vel.x = ex * s;
          vel.y = ey * s;
          vel.z = ez * s;
        }
      } else {
        dead = true;
      }
      // Never turn around against the original direction (kills corner jitter).
      if (dead || vel.x * ovx + vel.y * ovy + vel.z * ovz <= 0) {
        vel.x = 0;
        vel.y = 0;
        vel.z = 0;
        if (!ground && np >= 2) {
          for (let j = 0; j < np; j++) if (plY[j] > 0.1) mStuck = true;
        }
        break;
      }
    }
  }

  moveCylinder(pos: Vec3, vel: Vec3, radius: number, height: number, dt: number, stepHeight: number, wasOnGround: boolean): MoveResult {
    const res = this.res;
    res.onGround = false;
    res.groundNormalY = 1;
    res.hitWall = false;
    res.hitCeiling = false;
    const r = radius > 0.01 ? radius : 0.01;
    const h = Math.max(0.05, height - HEIGHT_SHRINK);
    if (!Number.isFinite(pos.x + pos.y + pos.z)) return res;
    if (!Number.isFinite(vel.x + vel.y + vel.z)) {
      vel.x = 0;
      vel.y = 0;
      vel.z = 0;
    }
    const step = dt > 0 ? dt : 0;
    this.depenetrate(pos, r, h);

    if (wasOnGround && vel.y <= 1e-6) {
      // ---------------- ground move ----------------
      const vy0 = vel.y;
      const sx = pos.x;
      const sy = pos.y;
      const sz = pos.z;
      const vx0 = vel.x;
      const vz0 = vel.z;
      vel.y = 0;
      this.slide(pos, vel, step, r, h, true);
      let wall = mWall;
      if (mWall && stepHeight > 0 && vx0 * vx0 + vz0 * vz0 > 1e-10) {
        // Blocked by something: try again one step higher and keep whichever got further.
        const ax = pos.x;
        const ay = pos.y;
        const az = pos.z;
        const avx = vel.x;
        const avz = vel.z;
        let useStep = false;
        let up = stepHeight;
        const tu = this.sweep(sx, sy, sz, 0, stepHeight, 0, r, h, false);
        if (tu < 1) up = tu * stepHeight - SKIN;
        if (up > 0.01) {
          pos.x = sx;
          pos.y = sy + up;
          pos.z = sz;
          vel.x = vx0;
          vel.y = 0;
          vel.z = vz0;
          this.slide(pos, vel, step, r, h, true);
          const stepWall = mWall;
          const bx = pos.x - sx;
          const bz = pos.z - sz;
          const dax = ax - sx;
          const daz = az - sz;
          if (bx * bx + bz * bz > dax * dax + daz * daz + 1e-9) {
            const td = this.sweep(pos.x, pos.y, pos.z, 0, -up, 0, r, h, false);
            if (td >= 1) {
              pos.y -= up;
              useStep = true;
            } else if (hNy >= MIN_WALKABLE_NORMAL_Y) {
              const adv = td * up - SKIN;
              if (adv > 0) pos.y -= adv;
              useStep = true;
            }
            if (useStep) wall = stepWall;
          }
        }
        if (!useStep) {
          pos.x = ax;
          pos.y = ay;
          pos.z = az;
          vel.x = avx;
          vel.z = avz;
        }
      }
      vel.y = 0;
      res.hitWall = wall;
      // Stay glued to stairs and ramps on the way down.
      const reach = stepHeight > GROUND_PROBE ? stepHeight : GROUND_PROBE;
      const t = this.sweep(pos.x, pos.y, pos.z, 0, -reach, 0, r, h, false);
      if (t < 1 && hNy >= MIN_WALKABLE_NORMAL_Y) {
        const adv = t * reach - SKIN;
        if (adv > 0) pos.y -= adv;
        res.onGround = true;
        res.groundNormalY = hNy;
      } else {
        vel.y = vy0;
      }
      return res;
    }

    // ---------------- air move ----------------
    this.slide(pos, vel, step, r, h, false);
    res.hitWall = mWall;
    res.hitCeiling = mCeil;
    const landed = mLanded;
    const stuck = mStuck;
    const t = this.sweep(pos.x, pos.y, pos.z, 0, -GROUND_PROBE, 0, r, h, false);
    if (t < 1 && hNy >= MIN_WALKABLE_NORMAL_Y && (landed || vel.y <= GROUND_VY_MAX)) {
      res.onGround = true;
      res.groundNormalY = hNy;
      vel.y = 0;
    } else if (stuck) {
      // Wedged in a notch between steep faces: let the cat stand (and jump out).
      res.onGround = true;
      res.groundNormalY = MIN_WALKABLE_NORMAL_Y;
      vel.y = 0;
    }
    return res;
  }
}

export function buildCollisionWorld(map: MapDef): CollisionWorld {
  return new World(map);
}
