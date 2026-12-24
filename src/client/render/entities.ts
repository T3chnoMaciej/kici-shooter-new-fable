/**
 * Kici-Shooter 67 - networked entities (herrings, claws, poop mines, milk bowls, stink clouds)
 * and the floating map pickups (IEntityRenderer).
 *
 * Draw calls: one InstancedMesh per prop kind that is actually present (outline baked into the
 * geometry, see fx-models.ts) + one sprite system + one quad system. A map with all nine pickup kinds
 * and every entity kind on screen costs at most 9 + 6 + 2 = 17 draw calls.
 */
import * as THREE from 'three';
import type { EntityKind, MapDef, PickupKind } from '../../shared/types';
import { xmasActive } from '../../shared/xmas';
import type { EntityView, IEntityRenderer, Quality } from '../contracts';
import { INK, PALETTE, toonMaterial } from './toon';
import { FR, RAINBOW, rnd, rr, rs } from './fx-atlas';
import { QuadSystem } from './fx-quads';
import { SpriteSystem } from './fx-sprites';
import { bakeObject, getModel, type ModelId } from './fx-models';
import { createWeaponMesh } from './weapons';

const TAU = Math.PI * 2;

// --- entities with a mesh -------------------------------------------------
const E_SLEDZ = 0;
const E_FISHSHOT = 1;
const E_RAINFISH = 2;
const E_DRAPAK = 3;
const E_MINE = 4;
const E_BOWL = 5;
const ENT_MODEL: readonly ModelId[] = ['sledz', 'fishshot', 'sledz', 'drapak', 'mine', 'milk'];
const ENT_CAP: readonly number[] = [24, 24, 40, 48, 32, 8];

// --- pickups ----------------------------------------------------------------
const GLOW: Record<PickupKind, number> = {
  milk: 0x9fd0ff,
  tuna: 0x6fb7e8,
  cream: 0xff9ec4,
  kibble: 0xc58a4a,
  armor: 0xc9a26b,
  catnip: 0x59d66b,
  catnip67: 0xff4fd8,
  chonk: 0xffa23c,
  tecza: 0xffd23f,
};
const TILT: Record<PickupKind, number> = { milk: 0.4, tuna: 0.5, cream: 0.12, kibble: 0, armor: 0, catnip: 0.1, catnip67: 0.1, chonk: 0, tecza: 0.15 };
const PICKUP_SCALE = 1.15;

interface Rec {
  id: number;
  kind: EntityKind;
  seen: number;
  acc: number;
  acc2: number;
  spin: number;
  phase: number;
  quad: number;
  qx: number;
  qy: number;
  qz: number;
}

interface Pick {
  kind: PickupKind;
  mesh: THREE.InstancedMesh;
  idx: number;
  x: number;
  y: number;
  z: number;
  floor: number;
  /** -1 = not synced yet. */
  avail: number;
  tc: number;
  glow: number;
  ghost: number;
  phase: number;
  acc: number;
  acc2: number;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _f = new THREE.Vector3();
const _e = new THREE.Euler();
const AX = new THREE.Vector3(1, 0, 0);
const AY = new THREE.Vector3(0, 1, 0);
const AZ = new THREE.Vector3(0, 0, 1);
const NEG_Z = new THREE.Vector3(0, 0, -1);

const teczaCache = new Map<number, THREE.BufferGeometry>();
/** The rainbow cannon miniature: the real weapon mesh baked into one geometry, or our own toy cannon. */
function teczaGeometry(hull: number): THREE.BufferGeometry {
  const hit = teczaCache.get(hull);
  if (hit) return hit;
  let geo: THREE.BufferGeometry | null = null;
  try {
    geo = bakeObject(createWeaponMesh('tecza', 'default'), 0.72, hull, 4);
  } catch {
    geo = null;
  }
  if (!geo) geo = getModel('tecza', hull);
  teczaCache.set(hull, geo);
  return geo;
}

class EntityRenderer implements IEntityRenderer {
  private readonly group = new THREE.Group();
  private readonly S: SpriteSystem;
  private readonly Q: QuadSystem;
  private readonly q: number;
  private readonly map: MapDef;
  private readonly entMesh: THREE.InstancedMesh[] = [];
  private readonly entCount: number[] = [0, 0, 0, 0, 0, 0];
  private readonly byId = new Map<number, Rec>();
  private readonly live: Rec[] = [];
  private readonly pool: Rec[] = [];
  private readonly picks: Pick[] = [];
  private readonly pickMeshes: THREE.InstancedMesh[] = [];
  private stamp = 0;
  private hue = 0;

  constructor(scene: THREE.Scene, map: MapDef, quality: Quality) {
    this.map = map;
    this.q = quality === 'low' ? 0.4 : quality === 'medium' ? 0.7 : 1;
    const hull = quality === 'low' ? 0 : 0.02;
    this.group.name = 'entities';
    this.S = new SpriteSystem(quality === 'low' ? 256 : 640, 12);
    this.Q = new QuadSystem([8], map.pickups.length * 2 + 56, 9);
    this.group.add(this.Q.mesh, this.S.mesh);
    const mat = toonMaterial(0xffffff, { vertexColors: true });

    for (let k = 0; k < ENT_MODEL.length; k++) {
      const mesh = new THREE.InstancedMesh(getModel(ENT_MODEL[k], hull), mat, ENT_CAP[k]);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      this.entMesh.push(mesh);
      this.group.add(mesh);
    }

    const perKind = new Map<PickupKind, number>();
    for (const p of map.pickups) perKind.set(p.kind, (perKind.get(p.kind) ?? 0) + 1);
    const meshOf = new Map<PickupKind, THREE.InstancedMesh>();
    const next = new Map<PickupKind, number>();
    const festive = xmasActive();
    for (const [kind, count] of perKind) {
      const geo = kind === 'tecza' ? teczaGeometry(hull) : getModel(kind, hull, festive);
      const mesh = new THREE.InstancedMesh(geo, mat, count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      _m.makeScale(0, 0, 0);
      for (let i = 0; i < count; i++) mesh.setMatrixAt(i, _m);
      meshOf.set(kind, mesh);
      next.set(kind, 0);
      this.pickMeshes.push(mesh);
      this.group.add(mesh);
    }
    for (let i = 0; i < map.pickups.length; i++) {
      const p = map.pickups[i];
      const idx = next.get(p.kind)!;
      next.set(p.kind, idx + 1);
      const g = this.groundBelow(p.pos[0], p.pos[1] - 0.2, p.pos[2]);
      this.picks.push({
        kind: p.kind,
        mesh: meshOf.get(p.kind)!,
        idx,
        x: p.pos[0],
        y: p.pos[1],
        z: p.pos[2],
        floor: g > p.pos[1] - 1.6 ? g : p.pos[1] - 0.6,
        avail: -1,
        tc: 0,
        glow: this.Q.alloc(),
        ghost: this.Q.alloc(),
        phase: (i * 2.399) % TAU,
        acc: (i * 0.37) % 1,
        acc2: (i * 0.61) % 1,
      });
    }
    scene.add(this.group);
  }

  /** Top of the highest solid under a point (-Infinity when there is none). */
  private groundBelow(x: number, y: number, z: number): number {
    let best = -Infinity;
    const solids = this.map.solids;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      if (s.noCollide) continue;
      if (x < s.min[0] || x > s.max[0] || z < s.min[2] || z > s.max[2]) continue;
      const top = s.max[1];
      if (top <= y + 0.1 && top > best) best = top;
    }
    return best;
  }

  // -------------------------------------------------------------------------
  sync(ents: EntityView[], pickups: number[], dtS: number, timeS: number): void {
    const dt = Math.min(0.1, Math.max(0, dtS));
    this.stamp++;
    const counts = this.entCount;
    for (let k = 0; k < counts.length; k++) counts[k] = 0;
    for (let i = 0; i < ents.length; i++) this.updateEnt(ents[i], dt, timeS);
    const live = this.live;
    for (let i = live.length - 1; i >= 0; i--) {
      const r = live[i];
      if (r.seen === this.stamp) continue;
      if (r.quad >= 0) this.Q.release(r.quad);
      r.quad = -1;
      this.byId.delete(r.id);
      live[i] = live[live.length - 1];
      live.pop();
      this.pool.push(r);
    }
    for (let k = 0; k < counts.length; k++) {
      const mesh = this.entMesh[k];
      mesh.count = counts[k];
      mesh.visible = counts[k] > 0;
      if (counts[k] > 0) mesh.instanceMatrix.needsUpdate = true;
    }
    this.updatePickups(pickups, dt, timeS);
    this.S.update(dt);
    this.Q.update(dt);
  }

  private put(k: number, x: number, y: number, z: number, sxz: number, sy: number): void {
    const i = this.entCount[k];
    if (i >= ENT_CAP[k]) return;
    _m.compose(_p.set(x, y, z), _q, _s.set(sxz, sy, sxz));
    this.entMesh[k].setMatrixAt(i, _m);
    this.entCount[k] = i + 1;
  }

  /** _q = nose (-Z) along the velocity, _f = unit velocity. Returns false when (almost) at rest. */
  private aim(e: EntityView, speed: number): boolean {
    if (speed < 0.3) {
      _f.set(0, 0, -1);
      _q.identity();
      return false;
    }
    _f.set(e.vel.x / speed, e.vel.y / speed, e.vel.z / speed);
    _q.setFromUnitVectors(NEG_Z, _f);
    return true;
  }

  private aura(r: Rec, kind: EntityKind, x: number, y: number, z: number, first: boolean): void {
    if (r.quad < 0) return;
    const dx = x - r.qx;
    const dy = y - r.qy;
    const dz = z - r.qz;
    if (!first && dx * dx + dy * dy + dz * dz < 0.01) return;
    r.qx = x;
    r.qy = y;
    r.qz = z;
    const Q = this.Q;
    if (kind === 'bowl') {
      // soft white heal aura, radius 2.5 m
      Q.color(0xffffff, 0.75);
      Q.pulse = 0.05;
      Q.pulseFreq = 3;
      Q.fadeIn = first ? 0.3 : 0;
      Q.set(r.quad, FR.DISC, x, y + 0.03, z, 0, 1, 0, 5.7, 5.7);
    } else {
      Q.color(0x8a9a3a, 0.24);
      Q.pulse = 0.03;
      Q.pulseFreq = 2;
      Q.fadeIn = first ? 0.5 : 0;
      Q.set(r.quad, FR.STAIN, x, y + 0.03, z, 0, 1, 0, 8.2, 8.2);
    }
  }

  private updateEnt(e: EntityView, dt: number, t: number): void {
    const S = this.S;
    const p = e.pos;
    let r = this.byId.get(e.id);
    let first = false;
    if (!r) {
      first = true;
      r = this.pool.pop() ?? { id: 0, kind: e.kind, seen: 0, acc: 0, acc2: 0, spin: 0, phase: 0, quad: -1, qx: 0, qy: 0, qz: 0 };
      r.id = e.id;
      r.kind = e.kind;
      r.acc = 0;
      r.acc2 = 0;
      r.phase = (e.id * 2.399) % TAU;
      r.spin = r.phase;
      r.quad = e.kind === 'bowl' || e.kind === 'stink' || e.kind === 'rainfish' ? this.Q.alloc() : -1;
      this.byId.set(e.id, r);
      this.live.push(r);
    }
    r.seen = this.stamp;
    r.acc += dt;
    r.acc2 += dt;
    const speed = Math.hypot(e.vel.x, e.vel.y, e.vel.z);
    switch (e.kind) {
      case 'sledz': {
        // thrown herring tumbling end over end, with a sparkling fuse
        const moving = this.aim(e, speed);
        if (moving) r.spin += dt * Math.min(18, 5 + speed * 0.9);
        _q.multiply(_q2.setFromAxisAngle(AX, r.spin));
        if (!moving) _q.setFromAxisAngle(AY, r.phase).multiply(_q2.setFromAxisAngle(AZ, Math.PI / 2));
        this.put(E_SLEDZ, p.x, p.y, p.z, 1.2, 1.2);
        if (r.acc > 0.045) {
          r.acc = 0;
          S.color(rnd() < 0.5 ? 0xffd23f : 0xffffff);
          S.gravity = 3;
          S.rot = rnd() * TAU;
          S.emit(FR.SPARKLE, p.x + rs() * 0.1, p.y + 0.06 + rs() * 0.1, p.z + rs() * 0.1, rs() * 0.9, rr(0.4, 1.5), rs() * 0.9, rr(0.25, 0.42), rr(0.2, 0.3), 0.04);
        }
        break;
      }
      case 'fishshot': {
        // launcher fish: fat, orange fins, wiggling, leaves toon smoke puffs
        this.aim(e, speed);
        _q.multiply(_q2.setFromAxisAngle(AZ, Math.sin(t * 22 + r.phase) * 0.3));
        this.put(E_FISHSHOT, p.x, p.y, p.z, 1.25, 1.25);
        if (r.acc > 0.034 / this.q) {
          r.acc = 0;
          S.color(0xf1edf7, 0.95);
          S.drag = 2;
          S.rot = rnd() * TAU;
          S.rotVel = rs() * 2;
          S.emit(rnd() < 0.5 ? FR.PUFF : FR.PUFF2, p.x - _f.x * 0.3 + rs() * 0.05, p.y - _f.y * 0.3 + rs() * 0.05, p.z - _f.z * 0.3 + rs() * 0.05, -_f.x + rs() * 0.3, -_f.y + 0.3, -_f.z + rs() * 0.3, rr(0.35, 0.55), 0.12, rr(0.24, 0.36));
        }
        break;
      }
      case 'rainfish': {
        // herring rain: nose-down fish with a whistle streak and a growing ink target on the ground
        if (!this.aim(e, speed)) _q.setFromAxisAngle(AX, -Math.PI / 2);
        r.spin += dt * 7;
        _q.multiply(_q2.setFromAxisAngle(AZ, r.spin));
        this.put(E_RAINFISH, p.x, p.y, p.z, 1.3, 1.3);
        if (first && r.quad >= 0) {
          const gy = this.groundBelow(p.x, p.y, p.z);
          if (gy > -Infinity) {
            const Q = this.Q;
            Q.color(PALETTE.red, 0.9);
            Q.grow = Math.max(0.15, Math.min(3, (p.y - gy) / Math.max(6, -e.vel.y)));
            Q.rotVel = 1.2;
            Q.fadeIn = 0.1;
            Q.set(r.quad, FR.TARGET, p.x, gy + 0.02, p.z, 0, 1, 0, 0.6, 2.8);
          }
        }
        if (r.acc > 0.07 / this.q) {
          r.acc = 0;
          S.color(0xffffff, 0.95);
          S.stretch = 1.7;
          S.emit(FR.SPEED, p.x - _f.x * 0.75 + rs() * 0.1, p.y - _f.y * 0.75, p.z - _f.z * 0.75 + rs() * 0.1, _f.x * 1.5, _f.y * 1.5, _f.z * 1.5, 0.26, 0.36, 0.2);
        }
        break;
      }
      case 'drapak': {
        // spinning claw star
        this.aim(e, speed);
        r.spin += dt * 28;
        _q.multiply(_q2.setFromAxisAngle(AZ, 0.95)).multiply(_q2.setFromAxisAngle(AY, r.spin));
        this.put(E_DRAPAK, p.x, p.y, p.z, 1.6, 1.6);
        if (speed > 1 && r.acc > 0.07 / this.q) {
          r.acc = 0;
          S.color(0xffffff, 0.9);
          S.stretch = 1.6;
          S.emit(FR.SPEED, p.x - _f.x * 0.45, p.y - _f.y * 0.45, p.z - _f.z * 0.45, _f.x * 1.2, _f.y * 1.2, _f.z * 1.2, 0.18, 0.24, 0.12);
        }
        break;
      }
      case 'mine': {
        // cute poop: jiggles while arming, then breathes with a blinking red light + stink lines
        const armed = e.st === 1;
        const wob = armed ? 0.035 * Math.sin(t * 3 + r.phase) : 0.1 * Math.sin(t * 16);
        _q.setFromAxisAngle(AY, r.phase);
        this.put(E_MINE, p.x, p.y - 0.03, p.z, 1 - wob * 0.6, 1 + wob);
        if (armed) {
          if (r.acc > 0.9) {
            r.acc = 0;
            S.add = 1;
            S.shrink = false;
            S.color(0xff3b30, 0.95);
            S.emit(FR.GLOW, p.x, p.y + 0.43, p.z, 0, 0, 0, 0.3, 0.55, 0.3);
            S.color(0xff3b30);
            S.emit(FR.DOT, p.x, p.y + 0.43, p.z, 0, 0, 0, 0.22, 0.09, 0.07);
          }
          if (r.acc2 > 1.3 / this.q) {
            r.acc2 = 0;
            S.color(0xa9b83f, 0.9);
            S.shrink = false;
            S.wobble = 0.04;
            S.wobbleFreq = 3;
            S.emit(FR.SQUIGGLE, p.x + rs() * 0.18, p.y + 0.55, p.z + rs() * 0.18, 0, 0.35, 0, 1.3, 0.18, 0.26);
          }
        }
        break;
      }
      case 'bowl': {
        _q.setFromAxisAngle(AY, r.phase);
        this.put(E_BOWL, p.x, p.y + 0.13, p.z, 1.3, 1.3);
        this.aura(r, 'bowl', p.x, p.y, p.z, first);
        if (r.acc > 0.4 / this.q) {
          r.acc = 0;
          const a = rnd() * TAU;
          const d = rr(0.3, 2.1);
          S.color(rnd() < 0.6 ? 0x59c46b : 0xffffff);
          S.wobble = 0.05;
          S.wobbleFreq = 3;
          S.emit(FR.PLUS, p.x + Math.cos(a) * d, p.y + 0.2, p.z + Math.sin(a) * d, 0, rr(0.5, 0.9), 0, rr(0.9, 1.3), 0.16, 0.24);
        }
        break;
      }
      default: {
        // 'stink': lingering green-brown cloud, radius ~3.2 m
        this.aura(r, 'stink', p.x, p.y, p.z, first);
        if (r.acc > 0.1 / this.q) {
          r.acc = 0;
          const a = rnd() * TAU;
          const d = Math.sqrt(rnd()) * 2.5;
          S.color(rnd() < 0.5 ? 0x9aa83a : 0x8a7a3a, 0.42);
          S.shrink = false;
          S.rot = rnd() * TAU;
          S.rotVel = rs() * 0.5;
          S.wobble = 0.15;
          S.wobbleFreq = 1.2;
          S.emit(FR.SOFT_PUFF, p.x + Math.cos(a) * d, p.y + rr(0.3, 1.5), p.z + Math.sin(a) * d, rs() * 0.3, rr(0.1, 0.4), rs() * 0.3, rr(1.6, 2.4), 1.0, rr(1.5, 1.9));
        }
        if (r.acc2 > 0.42 / this.q) {
          r.acc2 = 0;
          const a = rnd() * TAU;
          const d = Math.sqrt(rnd()) * 2.6;
          if (rnd() < 0.7) {
            S.color(0xa9b83f, 0.95);
            S.shrink = false;
            S.wobble = 0.1;
            S.wobbleFreq = 3;
            S.emit(FR.SQUIGGLE, p.x + Math.cos(a) * d, p.y + rr(0.4, 1.0), p.z + Math.sin(a) * d, 0, rr(0.4, 0.8), 0, rr(1.4, 2), 0.32, 0.46);
          } else {
            S.wobble = rr(0.4, 0.8);
            S.wobbleFreq = rr(4, 7);
            S.emit(FR.FLY, p.x + Math.cos(a) * d, p.y + rr(0.8, 1.6), p.z + Math.sin(a) * d, 0, 0.05, 0, rr(2, 3), 0.2, 0.2);
          }
        }
        break;
      }
    }
  }

  // -------------------------------------------------------------------------
  private sparkle(x: number, y: number, z: number, hex: number, frame: number, size: number): void {
    const S = this.S;
    S.color(hex);
    S.rot = rnd() * TAU;
    S.rotVel = rs() * 3;
    S.drag = 1.5;
    S.emit(frame, x + rs() * 0.3, y + rr(-0.1, 0.4), z + rs() * 0.3, rs() * 0.3, rr(0.3, 0.8), rs() * 0.3, rr(0.5, 0.9), size, size * 0.3);
  }

  private updatePickups(pickups: number[], dt: number, t: number): void {
    const Q = this.Q;
    const S = this.S;
    const picks = this.picks;
    for (let i = 0; i < picks.length; i++) {
      const k = picks[i];
      const a = i < pickups.length && pickups[i] ? 1 : 0;
      if (a !== k.avail) {
        const first = k.avail < 0;
        k.avail = a;
        k.tc = first ? 10 : 0;
        if (a) {
          Q.hide(k.ghost);
          Q.color(GLOW[k.kind], 0.8);
          Q.pulse = 0.07;
          Q.pulseFreq = 2.6;
          Q.fadeIn = 0.3;
          Q.set(k.glow, FR.DISC, k.x, k.floor + 0.02, k.z, 0, 1, 0, 1.2, 1.2);
          if (!first) {
            const n = Math.max(2, Math.round(6 * this.q));
            for (let j = 0; j < n; j++) {
              const ang = (j / n) * TAU;
              S.color(j % 2 ? GLOW[k.kind] : 0xffffff);
              S.drag = 2;
              S.rot = rnd() * TAU;
              S.emit(FR.SPARKLE, k.x, k.y, k.z, Math.cos(ang) * 1.6, rr(0.6, 1.8), Math.sin(ang) * 1.6, rr(0.4, 0.6), 0.2, 0.05);
            }
          }
        } else {
          Q.hide(k.glow);
          Q.color(INK, 0.34);
          Q.rotVel = 0.6;
          Q.fadeIn = 0.4;
          Q.set(k.ghost, FR.GHOST_RING, k.x, k.floor + 0.02, k.z, 0, 1, 0, 0.95, 0.95);
        }
      }
      k.tc += dt;
      let s: number;
      if (a) {
        // pop in with a bounce
        const pu = Math.min(1, k.tc / 0.42) - 1;
        s = 1 + 3.9 * pu * pu * pu + 2.9 * pu * pu;
      } else {
        // shrink-pop out
        s = k.tc < 0.07 ? 1 + k.tc * 3.5 : Math.max(0, 1.245 * (1 - (k.tc - 0.07) / 0.13));
      }
      s *= PICKUP_SCALE;
      const y = k.y + 0.07 * Math.sin(t * 2.1 + k.phase);
      _q.setFromEuler(_e.set(TILT[k.kind], t * 1.2 + k.phase, 0, 'YXZ'));
      _m.compose(_p.set(k.x, y, k.z), _q, _s.set(s, s, s));
      k.mesh.setMatrixAt(k.idx, _m);
      if (!a || k.tc < 0.3) continue;
      // ambient sparkle of the special items
      k.acc += dt * this.q;
      switch (k.kind) {
        case 'catnip':
          if (k.acc > 0.42) {
            k.acc = 0;
            this.sparkle(k.x, y + 0.15, k.z, rnd() < 0.5 ? 0x8be08f : 0xffffff, FR.SPARKLE, 0.16);
          }
          break;
        case 'catnip67':
          if (k.acc > 0.26) {
            k.acc = 0;
            S.add = 0.4;
            this.sparkle(k.x, y + 0.15, k.z, rnd() < 0.5 ? 0xff4fd8 : 0xffc4f3, FR.SPARKLE, 0.2);
          }
          k.acc2 += dt;
          if (k.acc2 > 0.8) {
            k.acc2 = 0;
            S.color(0xff4fd8);
            S.shrink = false;
            S.rot = rs() * 0.2;
            S.wobble = 0.04;
            S.wobbleFreq = 2.5;
            S.emit(FR.NUM67, k.x, y + 0.55, k.z, 0, 0.28, 0, 1.6, 0.34, 0.42);
          }
          break;
        case 'chonk':
          if (k.acc > 0.5) {
            k.acc = 0;
            this.sparkle(k.x, y + 0.1, k.z, rnd() < 0.5 ? 0xffd23f : 0xffffff, FR.SPARKLE, 0.18);
          }
          break;
        case 'tecza':
          if (k.acc > 0.13) {
            k.acc = 0;
            this.hue = (this.hue + 1) % 6;
            const star = this.hue % 2 === 0;
            this.sparkle(k.x, y + 0.05, k.z, star ? 0xffffff : RAINBOW[this.hue], star ? FR.RAINBOW_STAR : FR.SPARKLE, star ? 0.2 : 0.17);
          }
          break;
        default:
          break;
      }
    }
    const meshes = this.pickMeshes;
    for (let i = 0; i < meshes.length; i++) meshes[i].instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    // geometries + the toon material are shared caches: only the instance buffers are ours
    for (const m of this.entMesh) m.dispose();
    for (const m of this.pickMeshes) m.dispose();
    this.S.dispose();
    this.Q.dispose();
    this.byId.clear();
    this.live.length = 0;
    this.picks.length = 0;
  }
}

export function createEntityRenderer(scene: THREE.Scene, map: MapDef, quality: Quality): IEntityRenderer {
  return new EntityRenderer(scene, map, quality);
}
