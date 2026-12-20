/**
 * Kici-Shooter 67 - visual effects (IEffects): a toddler picture book having a meme seizure.
 *
 * Built on four pooled GPU systems = 4 draw calls for every effect in the game:
 *   fx-sprites  billboard comic stickers (puffs, stars, bones, confetti, ...)
 *   fx-quads    surface aligned quads (decals, ground shockwaves)
 *   fx-beams    tracers
 *   fx-text     comic lettering + damage numbers
 * Every effect is written once into a ring buffer and animated in the vertex shader:
 * no per-frame CPU work and no allocations after construction.
 */
import * as THREE from 'three';
import type { PowerupId, TracerKind, Vec3, WeaponId } from '../../shared/types';
import type { IEffects, ImpactKind, Quality } from '../contracts';
import { INK } from './toon';
import { CONFETTI_COLORS, FR, RAINBOW, rnd, rr, rs } from './fx-atlas';
import { BEAM, BeamSystem } from './fx-beams';
import { QuadSystem } from './fx-quads';
import { SpriteSystem } from './fx-sprites';
import { TextSystem } from './fx-text';

const TAU = Math.PI * 2;
const YARN: readonly number[] = [0xff7eb6, 0x3fc1c0, 0xffd23f, 0x8b62d9, 0x59c46b, 0xff8a3c];
const DUST = 0xe8dfcb;
const POOP = 0x8a5a2b;
const POOP_DARK = 0x6b4420;
const DECALS = 0;
const RINGS = 1;

// scratch unit vector (random directions)
let ux = 0;
let uy = 1;
let uz = 0;
function randDir(): void {
  const y = rs();
  const a = rnd() * TAU;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  ux = r * Math.cos(a);
  uy = y;
  uz = r * Math.sin(a);
}
/** Random direction in the hemisphere around (nx, ny, nz). */
function randHemi(nx: number, ny: number, nz: number): void {
  randDir();
  if (ux * nx + uy * ny + uz * nz < 0) {
    ux = -ux;
    uy = -uy;
    uz = -uz;
  }
}
/** Mixes an sRGB hex colour towards white. */
function lighten(hex: number, k: number): number {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  return (Math.round(r + (255 - r) * k) << 16) | (Math.round(g + (255 - g) * k) << 8) | Math.round(b + (255 - b) * k);
}

class Effects implements IEffects {
  private readonly S: SpriteSystem;
  private readonly Q: QuadSystem;
  private readonly B: BeamSystem;
  private readonly T: TextSystem;
  private readonly q: number;
  private hue = 0;

  constructor(scene: THREE.Scene, quality: Quality) {
    this.q = quality === 'low' ? 0.4 : quality === 'medium' ? 0.7 : 1;
    this.S = new SpriteSystem(quality === 'low' ? 768 : quality === 'medium' ? 1280 : 2048, 12);
    this.Q = new QuadSystem([64, 48], 0, 10);
    this.B = new BeamSystem(quality === 'low' ? 96 : 192, 11);
    this.T = new TextSystem(96, 14);
    scene.add(this.Q.mesh, this.B.mesh, this.S.mesh, this.T.mesh);
  }

  /** Quality scaled particle count. */
  private n(count: number): number {
    return Math.max(1, Math.round(count * this.q));
  }

  // -------------------------------------------------------------------------
  tracer(from: Vec3, to: Vec3, kind: TracerKind): void {
    const B = this.B;
    const fx = from.x;
    const fy = from.y;
    const fz = from.z;
    const tx = to.x;
    const ty = to.y;
    const tz = to.z;
    switch (kind) {
      case 'kibble':
        B.emit(BEAM.KIBBLE, fx, fy, fz, tx, ty, tz, 0.085, 0.13, 0xa8733b, rnd(), 2.8);
        break;
      case 'yarn':
        B.emit(BEAM.YARN, fx, fy, fz, tx, ty, tz, 0.2, 0.2, YARN[Math.floor(rnd() * YARN.length)], rnd(), 4.5);
        break;
      case 'water':
        B.emit(BEAM.WATER, fx, fy, fz, tx, ty, tz, 0.1, 0.14, 0x9fd8ff, rnd(), 3.2);
        break;
      case 'laser':
        B.emit(BEAM.LASER, fx, fy, fz, tx, ty, tz, 0.13, 0.25, 0xff2a2a, rnd(), 3.5);
        break;
      case 'star':
        B.emit(BEAM.STAR, fx, fy, fz, tx, ty, tz, 0.07, 0.11, 0xdfe3ea, rnd(), 2.4);
        break;
      case 'slipper':
        B.emit(BEAM.SLIPPER, fx, fy, fz, tx, ty, tz, 0.15, 0.12, 0xd0473c, rnd(), 3.6);
        break;
      case 'rainbow':
        this.rainbowBeam(fx, fy, fz, tx, ty, tz);
        break;
      default:
        break;
    }
  }

  /** The super weapon: a fat animated rainbow that lingers, wrapped in sparkles and stars. */
  private rainbowBeam(fx: number, fy: number, fz: number, tx: number, ty: number, tz: number): void {
    const S = this.S;
    this.B.emit(BEAM.RAINBOW, fx, fy, fz, tx, ty, tz, 0.7, 0.72, 0xffffff, rnd(), 10);
    const dx = tx - fx;
    const dy = ty - fy;
    const dz = tz - fz;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const count = this.n(Math.min(44, 10 + len * 1.6));
    for (let i = 0; i < count; i++) {
      const k = (i + rnd()) / count;
      randDir();
      const sp = rr(0.5, 1.6);
      const star = i % 3 === 0;
      S.color(star ? 0xffffff : lighten(RAINBOW[i % 6], 0.25));
      S.delay = k * 0.12 + rnd() * 0.3;
      S.rot = rnd() * TAU;
      S.rotVel = rs() * 5;
      S.drag = 1.5;
      S.gravity = star ? 2 : 0.5;
      S.emit(star ? FR.RAINBOW_STAR : FR.SPARKLE, fx + dx * k + ux * 0.3, fy + dy * k + uy * 0.3, fz + dz * k + uz * 0.3, ux * sp, uy * sp + 0.5, uz * sp, rr(0.45, 0.85), rr(0.2, 0.36), 0.08);
    }
    // muzzle bloom
    S.add = 1;
    S.shrink = false;
    S.color(0xffffff, 0.8);
    S.emit(FR.GLOW, fx, fy, fz, 0, 0, 0, 0.3, 0.8, 1.6);
    // impact burst
    S.rot = rnd() * TAU;
    S.emit(FR.BURST, tx, ty, tz, 0, 0, 0, 0.34, 0.5, 1.5);
    S.shrink = false;
    S.emit(FR.RAINBOW_RING, tx, ty, tz, 0, 0, 0, 0.5, 0.4, 2.0);
    const stars = this.n(9);
    for (let i = 0; i < stars; i++) {
      randDir();
      const sp = rr(3, 6);
      S.gravity = 6;
      S.drag = 1;
      S.rot = rnd() * TAU;
      S.rotVel = rs() * 9;
      S.emit(FR.RAINBOW_STAR, tx, ty, tz, ux * sp, uy * sp + 2, uz * sp, rr(0.5, 0.9), rr(0.26, 0.4), 0.12);
    }
  }

  // -------------------------------------------------------------------------
  muzzleFlash(pos: Vec3, dir: Vec3, weapon: WeaponId): void {
    const S = this.S;
    const x = pos.x + dir.x * 0.06;
    const y = pos.y + dir.y * 0.06;
    const z = pos.z + dir.z * 0.06;
    switch (weapon) {
      case 'miauk47':
        this.glow(x, y, z, 0xffb347, 0.5, 0.07);
        S.color(0xffd23f);
        S.rot = rnd() * TAU;
        S.emit(FR.BURST, x, y, z, dir.x, dir.y, dir.z, 0.075, 0.2, 0.3);
        break;
      case 'kapciomiot':
        this.glow(x, y, z, 0xffb347, 0.8, 0.09);
        S.color(0xff8a3c);
        S.rot = rnd() * TAU;
        S.emit(FR.BURST, x, y, z, dir.x, dir.y, dir.z, 0.11, 0.3, 0.48);
        S.color(0xffd23f);
        S.rot = rnd() * TAU;
        S.emit(FR.BURST, x, y, z, dir.x, dir.y, dir.z, 0.09, 0.16, 0.28);
        for (let i = 0; i < 2; i++) {
          S.color(0xf1edf7, 0.95);
          S.drag = 4;
          S.rot = rnd() * TAU;
          S.emit(FR.PUFF, x, y, z, dir.x * 2.5 + rs() * 0.6, dir.y * 2.5 + rnd() * 0.6, dir.z * 2.5 + rs() * 0.6, 0.35, 0.12, 0.26);
        }
        break;
      case 'klebkomiot': {
        const c = YARN[Math.floor(rnd() * YARN.length)];
        S.color(lighten(c, 0.5));
        S.rot = rnd() * TAU;
        S.drag = 5;
        S.emit(FR.PUFF2, x, y, z, dir.x * 1.5, dir.y * 1.5, dir.z * 1.5, 0.16, 0.12, 0.24);
        S.color(c);
        S.rot = rnd() * TAU;
        S.rotVel = rs() * 10;
        S.gravity = 5;
        S.emit(FR.THREAD, x, y, z, dir.x * 2 + rs(), dir.y * 2 + 1, dir.z * 2 + rs(), 0.3, 0.13, 0.1);
        break;
      }
      case 'psikacze':
      case 'psik':
        S.color(0x9fd8ff);
        S.rot = rnd() * TAU;
        S.emit(FR.SPLASH, x, y, z, dir.x, dir.y, dir.z, 0.11, 0.12, 0.26);
        for (let i = 0; i < 2; i++) {
          S.color(0xc4e8ff);
          S.gravity = 6;
          S.stretch = 1.5;
          S.emit(FR.DROP, x, y, z, dir.x * 4 + rs() * 1.2, dir.y * 4 + rnd() * 1.2, dir.z * 4 + rs() * 1.2, 0.25, 0.07, 0.05);
        }
        break;
      case 'laser':
        this.glow(x, y, z, 0xff3b30, 0.7, 0.12);
        S.color(0xff6b60);
        S.rot = rnd() * TAU;
        S.emit(FR.SPARKLE, x, y, z, 0, 0, 0, 0.12, 0.18, 0.34);
        break;
      case 'rybomiot':
        S.color(0xff8a3c);
        S.rot = rnd() * TAU;
        S.emit(FR.BURST, x, y, z, dir.x, dir.y, dir.z, 0.09, 0.22, 0.36);
        S.color(0xffffff, 0.95);
        S.drag = 4;
        S.rot = rnd() * TAU;
        S.emit(FR.PUFF, x, y, z, dir.x * 2, dir.y * 2 + 0.4, dir.z * 2, 0.4, 0.16, 0.34);
        break;
      case 'drapaki':
        S.color(0xffffff);
        S.rot = rnd() * TAU;
        S.emit(FR.SPARKLE, x, y, z, 0, 0, 0, 0.09, 0.1, 0.2);
        break;
      case 'tecza':
        this.glow(x, y, z, 0xffffff, 1.3, 0.16);
        S.rot = rnd() * TAU;
        S.rotVel = 6;
        S.emit(FR.RAINBOW_STAR, x, y, z, 0, 0, 0, 0.2, 0.3, 0.6);
        break;
      default:
        break; // ogorek / sledz / kupa are silent
    }
  }

  private glow(x: number, y: number, z: number, hex: number, size: number, life: number): void {
    const S = this.S;
    S.add = 1;
    S.shrink = false;
    S.color(hex, 0.85);
    S.emit(FR.GLOW, x, y, z, 0, 0, 0, life, size * 0.7, size);
  }

  // -------------------------------------------------------------------------
  impact(pos: Vec3, normal: Vec3, kind: ImpactKind, color?: number): void {
    const S = this.S;
    const Q = this.Q;
    let nx = normal.x;
    let ny = normal.y;
    let nz = normal.z;
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (nl < 1e-4) {
      nx = 0;
      ny = 1;
      nz = 0;
    } else {
      nx /= nl;
      ny /= nl;
      nz /= nl;
    }
    const x = pos.x + nx * 0.03;
    const y = pos.y + ny * 0.03;
    const z = pos.z + nz * 0.03;
    switch (kind) {
      case 'fur':
        this.furPuff(pos, color ?? 0xffffff, false);
        return;
      case 'water': {
        S.color(0x9fd8ff);
        S.rot = rnd() * TAU;
        S.emit(FR.SPLASH, x, y, z, nx * 0.4, ny * 0.4, nz * 0.4, 0.22, 0.12, 0.36);
        const c = this.n(3);
        for (let i = 0; i < c; i++) {
          randHemi(nx, ny, nz);
          const sp = rr(1.5, 3.2);
          S.color(0xc4e8ff);
          S.gravity = 8;
          S.stretch = 1.4;
          S.emit(FR.DROP, x, y, z, ux * sp, uy * sp + 1, uz * sp, rr(0.3, 0.5), rr(0.07, 0.11), 0.05);
        }
        Q.color(color ?? 0x6fb7e8, 0.42);
        Q.rot = rnd() * TAU;
        Q.grow = 0.25;
        Q.fadeOut = 3;
        Q.emit(DECALS, FR.STAIN, pos.x, pos.y, pos.z, nx, ny, nz, 0.12, rr(0.28, 0.4), 8);
        return;
      }
      case 'yarn': {
        const c = this.n(3);
        for (let i = 0; i < c; i++) {
          randHemi(nx, ny, nz);
          const sp = rr(1.2, 2.8);
          S.color(color ?? YARN[Math.floor(rnd() * YARN.length)]);
          S.gravity = 6;
          S.drag = 1.5;
          S.rot = rnd() * TAU;
          S.rotVel = rs() * 9;
          S.emit(FR.THREAD, x, y, z, ux * sp, uy * sp + 1, uz * sp, rr(0.4, 0.7), rr(0.12, 0.18), 0.1);
        }
        S.color(0xf7f1ff, 0.95);
        S.rot = rnd() * TAU;
        S.drag = 4;
        S.emit(FR.PUFF2, x, y, z, nx * 0.8, ny * 0.8 + 0.2, nz * 0.8, 0.3, 0.1, 0.24);
        Q.color(INK, 0.3);
        Q.rot = rnd() * TAU;
        Q.fadeOut = 3;
        Q.emit(DECALS, FR.SCUFF, pos.x, pos.y, pos.z, nx, ny, nz, 0.2, 0.2, 8);
        return;
      }
      case 'poop': {
        S.color(POOP);
        S.rot = rnd() * TAU;
        S.emit(FR.SPLAT, x, y, z, nx * 0.4, ny * 0.4, nz * 0.4, 0.3, 0.14, 0.4);
        const c = this.n(4);
        for (let i = 0; i < c; i++) {
          randHemi(nx, ny, nz);
          const sp = rr(1.5, 3.5);
          S.color(i % 2 ? POOP : POOP_DARK);
          S.gravity = 9;
          S.stretch = 1.4;
          S.emit(FR.DROP, x, y, z, ux * sp, uy * sp + 1.2, uz * sp, rr(0.35, 0.6), rr(0.09, 0.14), 0.07);
        }
        Q.color(color ?? POOP, 0.95);
        Q.rot = rnd() * TAU;
        Q.grow = 0.12;
        Q.fadeOut = 2.5;
        Q.emit(DECALS, FR.SPLAT_DECAL, pos.x, pos.y, pos.z, nx, ny, nz, 0.15, rr(0.4, 0.55), 8);
        return;
      }
      case 'spark': {
        const c = this.n(5);
        for (let i = 0; i < c; i++) {
          randHemi(nx, ny, nz);
          const sp = rr(3, 6.5);
          S.color(color ?? 0xffd23f);
          S.add = 0.6;
          S.gravity = 9;
          S.stretch = 2.6;
          S.emit(FR.STREAK, x, y, z, ux * sp, uy * sp + 1, uz * sp, rr(0.18, 0.34), rr(0.1, 0.16), 0.04);
        }
        S.color(0xfff3c4);
        S.rot = rnd() * TAU;
        S.emit(FR.SPARKLE, x, y, z, 0, 0, 0, 0.12, 0.16, 0.34);
        Q.color(INK, 0.5);
        Q.rot = rnd() * TAU;
        Q.fadeOut = 3;
        Q.emit(DECALS, FR.SCUFF, pos.x, pos.y, pos.z, nx, ny, nz, 0.18, 0.18, 8);
        return;
      }
      default: {
        // 'world': dust puff + tiny chips + ink scuff
        S.color(DUST, 0.95);
        S.rot = rnd() * TAU;
        S.rotVel = rs() * 1.5;
        S.drag = 4;
        S.emit(rnd() < 0.5 ? FR.PUFF : FR.PUFF2, x, y, z, nx * 1.1, ny * 1.1 + 0.3, nz * 1.1, rr(0.28, 0.4), 0.09, rr(0.22, 0.32));
        const c = this.n(3);
        for (let i = 0; i < c; i++) {
          randHemi(nx, ny, nz);
          const sp = rr(1.8, 4);
          S.color(color ?? 0xd9c9a8);
          S.gravity = 10;
          S.rot = rnd() * TAU;
          S.rotVel = rs() * 14;
          S.emit(FR.CHIP, x, y, z, ux * sp, uy * sp + 1.2, uz * sp, rr(0.3, 0.55), rr(0.05, 0.09), 0.04);
        }
        Q.color(INK, 0.55);
        Q.rot = rnd() * TAU;
        Q.fadeOut = 3;
        Q.emit(DECALS, FR.SCUFF, pos.x, pos.y, pos.z, nx, ny, nz, rr(0.2, 0.28), 0.24, 8);
      }
    }
  }

  // -------------------------------------------------------------------------
  explosion(pos: Vec3, kind: 'fish' | 'poop' | 'belly' | 'rainbow', radius: number): void {
    const S = this.S;
    const Q = this.Q;
    const x = pos.x;
    const y = pos.y;
    const z = pos.z;
    const R = Math.max(1, radius);
    if (kind === 'fish') {
      // comic BOOM: flash + flat star-burst + white ring + bones, scales, smoke, scorch
      S.add = 1;
      S.shrink = false;
      S.color(0xfff3c4, 0.9);
      S.emit(FR.GLOW, x, y + 0.4, z, 0, 0, 0, 0.16, R * 1.4, R * 2.4);
      S.shrink = false;
      S.color(0xffffff, 0.95);
      S.emit(FR.RING_THICK, x, y + 0.45, z, 0, 0, 0, 0.3, R * 0.35, R * 1.9);
      Q.color(0xffffff, 0.9);
      Q.grow = 0.36;
      Q.fadeOut = 0.2;
      Q.emit(RINGS, FR.SHOCK, x, y + 0.02, z, 0, 1, 0, R * 0.4, R * 2.3, 0.4);
      Q.color(INK, 0.62);
      Q.rot = rnd() * TAU;
      Q.fadeIn = 0.1;
      Q.fadeOut = 3;
      Q.emit(DECALS, FR.SCORCH, x, y, z, 0, 1, 0, R * 1.3, R * 1.3, 10);
      const smoke = this.n(9);
      for (let i = 0; i < smoke; i++) {
        const a = (i / smoke) * TAU + rnd() * 0.5;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const sp = rr(1.4, 3.2);
        S.color(i % 3 === 0 ? 0xbdb7c9 : 0xedeaf4);
        S.drag = 2.2;
        S.gravity = -0.9;
        S.delay = rnd() * 0.1;
        S.rot = rnd() * TAU;
        S.rotVel = rs() * 1.2;
        S.emit(i % 2 ? FR.PUFF : FR.PUFF2, x + c * R * 0.22, y + 0.35 + rnd() * R * 0.25, z + s * R * 0.22, c * sp, rr(0.8, 2.4), s * sp, rr(0.75, 1.3), R * rr(0.24, 0.34), R * rr(0.36, 0.5));
      }
      S.rot = rs() * 0.4;
      S.rotVel = rs() * 0.6;
      S.emit(FR.BOOM, x, y + 0.55, z, 0, 0.5, 0, 0.44, R * 0.45, R * 1.15);
      for (let i = 0; i < 2; i++) {
        S.color(i ? 0xffd23f : 0xff8a3c);
        S.rot = rnd() * TAU;
        S.delay = 0.05 + 0.05 * i;
        S.emit(FR.BURST, x + rs() * R * 0.32, y + 0.5 + rnd() * R * 0.3, z + rs() * R * 0.32, 0, 0.5, 0, 0.3, R * 0.2, R * 0.5);
      }
      const bones = this.n(7);
      for (let i = 0; i < bones; i++) {
        randDir();
        const sp = rr(3.5, 7.5);
        S.color(0xfffaf0);
        S.gravity = 9;
        S.drag = 0.7;
        S.rot = rnd() * TAU;
        S.rotVel = rs() * 11;
        S.emit(FR.FISHBONE, x, y + 0.4, z, ux * sp, Math.abs(uy) * sp + 2.5, uz * sp, rr(0.85, 1.3), rr(0.32, 0.46), 0.3);
      }
      const scales = this.n(12);
      for (let i = 0; i < scales; i++) {
        randDir();
        const sp = rr(3, 7);
        S.color(i % 2 ? 0x9fc4dd : 0xdcebf5);
        S.gravity = 7;
        S.drag = 1.2;
        S.flip = rr(8, 16);
        S.rot = rnd() * TAU;
        S.rotVel = rs() * 6;
        S.emit(FR.SCALE, x, y + 0.4, z, ux * sp, Math.abs(uy) * sp + 2, uz * sp, rr(0.6, 1.1), rr(0.11, 0.18), 0.08);
      }
      const stars = this.n(8);
      for (let i = 0; i < stars; i++) {
        randDir();
        const sp = rr(4.5, 8.5);
        S.color(0xffd23f);
        S.gravity = 6;
        S.drag = 1;
        S.rot = rnd() * TAU;
        S.rotVel = rs() * 8;
        S.emit(FR.STAR, x, y + 0.4, z, ux * sp, Math.abs(uy) * sp + 1.5, uz * sp, rr(0.5, 0.85), rr(0.22, 0.34), 0.1);
      }
    } else if (kind === 'poop') {
      // brown splat burst + stink squiggles + flies + splat decals
      Q.color(POOP, 0.95);
      Q.rot = rnd() * TAU;
      Q.grow = 0.14;
      Q.fadeOut = 2.5;
      Q.emit(DECALS, FR.SPLAT_DECAL, x, y, z, 0, 1, 0, R * 0.3, R * 0.75, 10);
      const decals = this.n(5);
      for (let i = 0; i < decals; i++) {
        const a = (i / decals) * TAU + rnd();
        const d = R * rr(0.4, 0.85);
        const s = rr(0.4, 0.75);
        Q.color(i % 2 ? POOP : POOP_DARK, 0.95);
        Q.rot = rnd() * TAU;
        Q.grow = 0.12;
        Q.delay = 0.12 + rnd() * 0.15;
        Q.fadeOut = 2.5;
        Q.emit(DECALS, FR.SPLAT_DECAL, x + Math.cos(a) * d, y, z + Math.sin(a) * d, 0, 1, 0, s * 0.4, s, 9);
      }
      const cloud = this.n(5);
      for (let i = 0; i < cloud; i++) {
        S.color(i % 2 ? 0x9aa83a : 0x8a7a3a, 0.5);
        S.shrink = false;
        S.drag = 1.5;
        S.rot = rnd() * TAU;
        S.rotVel = rs() * 0.6;
        S.emit(FR.SOFT_PUFF, x + rs() * R * 0.3, y + rr(0.3, 0.9), z + rs() * R * 0.3, rs() * 1.2, rr(0.3, 0.8), rs() * 1.2, rr(1.2, 2), R * 0.35, R * rr(0.6, 0.85));
      }
      S.color(POOP);
      S.rot = rnd() * TAU;
      S.emit(FR.SPLAT, x, y + 0.45, z, 0, 0.4, 0, 0.46, R * 0.35, R * 1.0);
      S.color(POOP_DARK);
      S.rot = rnd() * TAU;
      S.delay = 0.05;
      S.emit(FR.SPLAT, x + rs() * 0.3, y + 0.6, z + rs() * 0.3, 0, 0.6, 0, 0.36, R * 0.2, R * 0.55);
      const drops = this.n(16);
      for (let i = 0; i < drops; i++) {
        randDir();
        const sp = rr(3, 7);
        S.color(i % 3 ? POOP : POOP_DARK);
        S.gravity = 10;
        S.drag = 0.6;
        S.stretch = 1.5;
        S.emit(FR.DROP, x, y + 0.35, z, ux * sp, Math.abs(uy) * sp + 2.5, uz * sp, rr(0.5, 0.95), rr(0.16, 0.26), 0.1);
      }
      const squiggles = this.n(5);
      for (let i = 0; i < squiggles; i++) {
        S.color(0xa9b83f, 0.95);
        S.delay = 0.12 + i * 0.16;
        S.wobble = 0.12;
        S.wobbleFreq = 3;
        S.shrink = false;
        S.emit(FR.SQUIGGLE, x + rs() * R * 0.4, y + 0.5, z + rs() * R * 0.4, 0, rr(0.5, 0.9), 0, rr(1.8, 2.6), rr(0.36, 0.5), rr(0.46, 0.62));
      }
      const flies = this.n(5);
      for (let i = 0; i < flies; i++) {
        S.wobble = rr(0.45, 0.85);
        S.wobbleFreq = rr(4, 7);
        S.delay = 0.15 + rnd() * 0.3;
        S.rot = rs() * 0.3;
        S.emit(FR.FLY, x + rs() * 0.5, y + rr(0.8, 1.5), z + rs() * 0.5, 0, 0.08, 0, rr(3, 4.2), 0.22, 0.22);
      }
    } else if (kind === 'belly') {
      // shockwave ring on the ground + dust
      Q.color(0xffffff, 0.95);
      Q.grow = 0.4;
      Q.fadeOut = 0.22;
      Q.emit(RINGS, FR.SHOCK, x, y + 0.03, z, 0, 1, 0, R * 0.3, R * 2.1, 0.46);
      Q.color(0xfff3c4, 0.7);
      Q.grow = 0.42;
      Q.fadeOut = 0.25;
      Q.delay = 0.09;
      Q.emit(RINGS, FR.RING_THICK, x, y + 0.03, z, 0, 1, 0, R * 0.2, R * 1.6, 0.46);
      S.shrink = false;
      S.color(0xffffff, 0.8);
      S.emit(FR.RING, x, y + 0.5, z, 0, 0, 0, 0.3, R * 0.3, R * 1.5);
      const dust = this.n(14);
      for (let i = 0; i < dust; i++) {
        const a = (i / dust) * TAU + rnd() * 0.3;
        const c = Math.cos(a);
        const s = Math.sin(a);
        S.color(DUST, 0.95);
        S.drag = 3;
        S.rot = rnd() * TAU;
        S.rotVel = rs();
        S.emit(i % 2 ? FR.PUFF : FR.PUFF2, x + c * 0.4, y + 0.18, z + s * 0.4, c * R * 2.4, rr(0.3, 1.1), s * R * 2.4, rr(0.5, 0.85), rr(0.3, 0.45), rr(0.5, 0.75));
      }
      const stars = this.n(5);
      for (let i = 0; i < stars; i++) {
        randDir();
        const sp = rr(3, 5.5);
        S.color(0xffd23f);
        S.gravity = 6;
        S.rot = rnd() * TAU;
        S.rotVel = rs() * 8;
        S.emit(FR.STAR, x, y + 0.5, z, ux * sp, Math.abs(uy) * sp + 2, uz * sp, rr(0.45, 0.75), rr(0.2, 0.3), 0.08);
      }
    } else {
      // rainbow ring + stars
      S.add = 1;
      S.shrink = false;
      S.color(0xffffff, 0.85);
      S.emit(FR.GLOW, x, y + 0.4, z, 0, 0, 0, 0.2, R * 1.2, R * 2.2);
      Q.grow = 0.42;
      Q.fadeOut = 0.22;
      Q.emit(RINGS, FR.RAINBOW_RING, x, y + 0.03, z, 0, 1, 0, R * 0.3, R * 2.1, 0.5);
      S.shrink = false;
      S.emit(FR.RAINBOW_RING, x, y + 0.5, z, 0, 0, 0, 0.5, R * 0.35, R * 2.0);
      const stars = this.n(16);
      for (let i = 0; i < stars; i++) {
        randDir();
        const sp = rr(3.5, 7.5);
        const plain = i % 2 === 0;
        S.color(plain ? RAINBOW[i % 6] : 0xffffff);
        S.gravity = 5;
        S.drag = 1;
        S.rot = rnd() * TAU;
        S.rotVel = rs() * 8;
        S.emit(plain ? FR.STAR : FR.RAINBOW_STAR, x, y + 0.4, z, ux * sp, Math.abs(uy) * sp + 2, uz * sp, rr(0.6, 1.0), rr(0.24, 0.38), 0.1);
      }
      const sparkles = this.n(10);
      for (let i = 0; i < sparkles; i++) {
        randDir();
        const sp = rr(1, 3);
        S.color(0xffffff);
        S.drag = 2;
        S.delay = rnd() * 0.2;
        S.rot = rnd() * TAU;
        S.emit(FR.SPARKLE, x + ux * R * 0.4, y + 0.5 + Math.abs(uy) * R * 0.4, z + uz * R * 0.4, ux * sp, uy * sp + 0.6, uz * sp, rr(0.4, 0.8), rr(0.2, 0.34), 0.06);
      }
    }
  }

  // -------------------------------------------------------------------------
  furPuff(pos: Vec3, color: number, big: boolean): void {
    const S = this.S;
    const x = pos.x;
    const y = pos.y;
    const z = pos.z;
    const light = lighten(color, 0.45);
    const puffs = big ? this.n(4) : 1;
    for (let i = 0; i < puffs; i++) {
      S.color(light, 0.95);
      S.drag = 3;
      S.rot = rnd() * TAU;
      S.rotVel = rs() * 1.5;
      S.delay = big ? rnd() * 0.08 : 0;
      const sz = big ? rr(0.5, 0.75) : rr(0.24, 0.32);
      S.emit(i % 2 ? FR.PUFF : FR.PUFF2, x + (big ? rs() * 0.25 : 0), y + (big ? rs() * 0.25 : 0), z + (big ? rs() * 0.25 : 0), rs() * (big ? 1.4 : 0.5), rr(0.3, 1.0), rs() * (big ? 1.4 : 0.5), big ? rr(0.6, 0.95) : 0.32, sz * 0.5, sz);
    }
    const tufts = this.n(big ? 18 : 5);
    for (let i = 0; i < tufts; i++) {
      randDir();
      const sp = big ? rr(2, 5.2) : rr(1.4, 3.2);
      S.color(i % 3 === 2 ? light : color);
      S.gravity = 3.5;
      S.drag = 2.4;
      S.rot = rnd() * TAU;
      S.rotVel = rs() * 7;
      S.wobble = 0.05;
      S.wobbleFreq = 5;
      const sz = big ? rr(0.2, 0.34) : rr(0.13, 0.2);
      S.emit(FR.TUFT, x, y, z, ux * sp, uy * sp + 1.3, uz * sp, big ? rr(0.8, 1.4) : rr(0.45, 0.8), sz, sz * 0.8);
    }
    const stars = big ? this.n(7) : 2 + (rnd() < 0.5 ? 1 : 0);
    for (let i = 0; i < stars; i++) {
      randDir();
      const sp = big ? rr(2.5, 5) : rr(1.6, 3);
      S.color(0xffd23f);
      S.gravity = 5;
      S.drag = 1.2;
      S.rot = rnd() * TAU;
      S.rotVel = rs() * 8;
      const sz = big ? rr(0.2, 0.3) : rr(0.12, 0.17);
      S.emit(FR.STAR, x, y, z, ux * sp, Math.abs(uy) * sp + 1.5, uz * sp, big ? rr(0.6, 1) : rr(0.35, 0.55), sz, sz * 0.4);
    }
    if (big) {
      // tiny ghost-star floating up: the cat "is sad" for a moment
      S.shrink = false;
      S.delay = 0.18;
      S.wobble = 0.12;
      S.wobbleFreq = 2.6;
      S.emit(FR.GHOST, x, y + 0.3, z, 0, 0.85, 0, 2.3, 0.42, 0.56);
    }
  }

  confetti(pos: Vec3, count: number): void {
    const S = this.S;
    const c = Math.min(180, this.n(count));
    for (let i = 0; i < c; i++) {
      const a = rnd() * TAU;
      const h = rr(0.4, 2.8);
      S.color(CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
      S.gravity = 5.5;
      S.drag = 1.7;
      S.flip = rr(7, 16);
      S.rot = rnd() * TAU;
      S.rotVel = rs() * 5;
      S.wobble = rr(0.08, 0.22);
      S.wobbleFreq = rr(3, 5);
      S.delay = rnd() * 0.06;
      const sz = rr(0.1, 0.16);
      S.emit(FR.CONFETTI, pos.x, pos.y, pos.z, Math.cos(a) * h, rr(3.5, 7.5), Math.sin(a) * h, rr(1.6, 2.7), sz, sz);
    }
    S.color(0xffffff);
    S.rot = rnd() * TAU;
    S.emit(FR.BURST, pos.x, pos.y, pos.z, 0, 0.5, 0, 0.16, 0.25, 0.6);
  }

  damageNumber(pos: Vec3, dmg: number, head: boolean): void {
    this.T.number(pos.x, pos.y + 0.15, pos.z, dmg, head);
  }

  comicText(pos: Vec3, text: string, color: number, scale: number): void {
    this.T.comic(pos.x, pos.y, pos.z, text, color, scale);
  }

  ring(pos: Vec3, color: number): void {
    const S = this.S;
    const Q = this.Q;
    const x = pos.x;
    const y = pos.y;
    const z = pos.z;
    const spark = color === 0xffffff ? 0xfff3c4 : lighten(color, 0.35);
    S.shrink = false;
    S.color(color, 0.95);
    S.emit(FR.RING, x, y + 0.1, z, 0, 0.4, 0, 0.42, 0.3, 1.5);
    Q.color(color, 0.85);
    Q.grow = 0.38;
    Q.fadeOut = 0.2;
    Q.emit(RINGS, FR.RING_THICK, x, y + 0.02, z, 0, 1, 0, 0.3, 1.7, 0.44);
    const c = this.n(7);
    for (let i = 0; i < c; i++) {
      const a = (i / c) * TAU + rnd() * 0.5;
      const sp = rr(1, 2.2);
      S.color(i % 2 ? spark : 0xffffff);
      S.drag = 2;
      S.rot = rnd() * TAU;
      S.rotVel = rs() * 4;
      S.emit(FR.SPARKLE, x + Math.cos(a) * 0.3, y + 0.15, z + Math.sin(a) * 0.3, Math.cos(a) * sp, rr(1, 2.8), Math.sin(a) * sp, rr(0.4, 0.7), rr(0.16, 0.26), 0.05);
    }
  }

  trail(pos: Vec3, kind: PowerupId): void {
    const S = this.S;
    const x = pos.x + rs() * 0.18;
    const z = pos.z + rs() * 0.18;
    if (kind === 'mode67') {
      this.hue = (this.hue + 1) % 6;
      S.color(RAINBOW[this.hue], 0.9);
      S.rot = rnd() * TAU;
      S.emit(FR.SOFT_PUFF, x, pos.y + rr(0.3, 1.0), z, 0, 0.3, 0, 0.55, 0.5, 0.3);
      if (this.hue % 2 === 0) {
        S.rot = rnd() * TAU;
        S.rotVel = rs() * 6;
        S.gravity = 2;
        S.emit(FR.RAINBOW_STAR, x, pos.y + rr(0.5, 1.3), z, rs() * 0.8, rr(0.6, 1.6), rs() * 0.8, 0.6, 0.2, 0.08);
      }
    } else if (kind === 'zoomies') {
      S.color(0xffffff, 0.75);
      S.rot = rnd() * TAU;
      S.emit(FR.SOFT_PUFF, x, pos.y + rr(0.1, 0.5), z, 0, 0.2, 0, 0.4, 0.4, 0.2);
      S.color(rnd() < 0.5 ? 0x59c46b : 0x8be08f);
      S.gravity = 3;
      S.drag = 1.5;
      S.rot = rnd() * TAU;
      S.rotVel = rs() * 8;
      S.flip = 9;
      S.emit(FR.LEAF, x, pos.y + rr(0.3, 1.0), z, rs() * 1.2, rr(0.5, 1.5), rs() * 1.2, 0.6, 0.15, 0.1);
    } else {
      S.color(0xffa23c);
      S.wobble = 0.08;
      S.wobbleFreq = 4;
      S.rot = rs() * 0.3;
      S.emit(FR.HEART, x, pos.y + rr(0.6, 1.3), z, 0, 0.7, 0, 0.8, 0.14, 0.2);
    }
  }

  dust(pos: Vec3, amount: number): void {
    const S = this.S;
    const k = Math.max(0.2, Math.min(1.5, amount));
    const c = this.n(3 + 5 * k);
    for (let i = 0; i < c; i++) {
      const a = (i / c) * TAU + rnd();
      const sp = rr(0.8, 2) * (0.6 + k * 0.6);
      S.color(DUST, 0.95);
      S.drag = 3.2;
      S.rot = rnd() * TAU;
      S.rotVel = rs();
      S.emit(i % 2 ? FR.PUFF : FR.PUFF2, pos.x + Math.cos(a) * 0.15, pos.y + 0.1, pos.z + Math.sin(a) * 0.15, Math.cos(a) * sp, rr(0.2, 0.8), Math.sin(a) * sp, rr(0.35, 0.6), 0.1 + k * 0.08, rr(0.22, 0.38) * (0.6 + k * 0.5));
    }
  }

  // -------------------------------------------------------------------------
  update(dtS: number, camera: THREE.Camera): void {
    let px = 0.002;
    const cam = camera as THREE.PerspectiveCamera;
    if (cam.isPerspectiveCamera) px = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, window.innerHeight);
    this.S.update(dtS);
    this.Q.update(dtS);
    this.B.update(dtS, px);
    this.T.update(dtS);
  }

  dispose(): void {
    this.S.dispose();
    this.Q.dispose();
    this.B.dispose();
    this.T.dispose();
  }
}

export function createEffects(scene: THREE.Scene, quality: Quality): IEffects {
  return new Effects(scene, quality);
}
