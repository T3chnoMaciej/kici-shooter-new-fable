/**
 * Kici-Shooter 67 - aim assist for thumbsticks (gamepad only, settings.padAssist).
 * Two gentle things consoles do: the stick turns slower while the crosshair is on a cat, and the view follows a
 * part of that cat's sideways movement. It never aims by itself: without a moving stick nothing happens (gamepad.ts).
 * Only cats the camera really sees count, and a cat pretending to be a cardboard box stays a cardboard box.
 */
import { CLASSES } from '../shared/defs';
import { PF, type Vec3 } from '../shared/types';
import type { WorldView } from './contracts';

export interface AimHelp {
  /** Turn speed multiplier, 1 = no cat near the crosshair. */
  slow: number;
  /** Radians the target moved on the screen since the last frame, already scaled down. */
  yaw: number;
  pitch: number;
}

/** Half of a cat's width / the height aimed at (chest), metres at scale 1. */
const HALF_W = 0.42;
const AIM_Y = 0.85;
/** The helping zone around a cat: this many cat widths plus a little for the far ones (radians). */
const ZONE = 2.2;
const ZONE_MIN = 0.02;
const MAX_DIST = 60;
const SLOW = 0.5;
const FOLLOW = 0.4;
/** A target that jumps further than this in one frame teleported. */
const MAX_STEP = 0.12;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

const help: AimHelp = { slow: 1, yaw: 0, pitch: 0 };
let lastId = -1;
let lastYaw = 0;
let lastPitch = 0;

/** Null when no cat is close to the crosshair. The returned object is reused. */
export function aimAssist(view: WorldView, eye: Vec3, yaw: number, pitch: number, visible: ReadonlySet<number>, dt: number): AimHelp | null {
  let best = -1;
  let bestOff = Infinity;
  let bestNear = 0;
  let toYaw = 0;
  let toPitch = 0;
  for (const p of view.players.values()) {
    if (p.isLocal || !(p.flags & PF.ALIVE) || p.flags & PF.BOXED || !visible.has(p.id)) continue;
    const scale = CLASSES[p.roster.classId].scale;
    const dx = p.pos.x - eye.x;
    const dy = p.pos.y + AIM_Y * scale - eye.y;
    const dz = p.pos.z - eye.z;
    const flat = Math.hypot(dx, dz);
    if (flat < 0.3 || flat > MAX_DIST) continue;
    const ty = Math.atan2(-dx, -dz);
    const tp = Math.atan2(dy, flat);
    const r = Math.atan((HALF_W * scale) / flat);
    const zone = r * ZONE + ZONE_MIN;
    // a cat is taller than it is wide
    const off = Math.hypot(wrap(ty - yaw) * Math.cos(pitch), (tp - pitch) * 0.6);
    if (off > zone || off >= bestOff) continue;
    best = p.id;
    bestOff = off;
    bestNear = off <= r ? 1 : 1 - (off - r) / (zone - r);
    toYaw = ty;
    toPitch = tp;
  }
  const same = best === lastId;
  const stepYaw = same ? wrap(toYaw - lastYaw) : 0;
  const stepPitch = same ? toPitch - lastPitch : 0;
  lastId = best;
  lastYaw = toYaw;
  lastPitch = toPitch;
  if (best < 0) return null;
  const ok = dt > 0 && Math.abs(stepYaw) < MAX_STEP && Math.abs(stepPitch) < MAX_STEP;
  help.slow = 1 - SLOW * bestNear;
  help.yaw = ok ? stepYaw * FOLLOW * bestNear : 0;
  help.pitch = ok ? stepPitch * FOLLOW * 0.5 * bestNear : 0;
  return help;
}
