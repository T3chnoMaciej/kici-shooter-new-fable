/**
 * Kici-Shooter 67 - player movement (Source flavoured: friction, ground / air acceleration,
 * air strafing, friendly bunny hops, crouch, multi jumps, jump pads, teleporters).
 *
 * Pure function of (core, cmd, world): runs identically on the server and in client prediction.
 * No allocations.
 */
import type { CollisionWorld } from './api';
import {
  ADS_MOVE_MUL,
  AIR_ACCEL,
  AIR_WISH_CAP,
  CROUCH_SPEED_MUL,
  CROUCH_TIME_S,
  DT,
  GRAVITY,
  GROUND_ACCEL,
  GROUND_FRICTION,
  JUMP_SPEED,
  MAX_FALL_SPEED,
  PLAYER_CROUCH_HEIGHT,
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
  RUN_SPEED,
  SCOPE_FOV,
  SCOPE_MOVE_MUL,
  SPRINT_MAX_MUL,
  SPRINT_OUT_S,
  SPRINT_SPEED_MUL,
  STEP_HEIGHT,
  STOP_SPEED,
  WALK_SPEED_MUL,
  secToTicks,
} from './constants';
import { WEAPONS } from './defs';
import { BTN } from './types';
import type { InputCmd, PlayerCore, StepOutput } from './types';

const PITCH_LIMIT = 1.55;
/** Air jumps are a little weaker than the first one. */
const AIR_JUMP_MUL = 0.92;
/** Trigger volume of pads / teleporters relative to their floor position. */
const TRIGGER_BELOW = 0.3;
const TRIGGER_ABOVE = 0.8;

/** Current collision height of a player (standing .. crouched). */
export function playerHeight(core: PlayerCore): number {
  return PLAYER_HEIGHT + (PLAYER_CROUCH_HEIGHT - PLAYER_HEIGHT) * core.crouch;
}

export function stepMovement(core: PlayerCore, cmd: InputCmd, world: CollisionWorld, out: StepOutput): void {
  const pos = core.pos;
  const vel = core.vel;
  const map = world.map;

  // --- view ---
  if (Number.isFinite(cmd.yaw)) core.yaw = cmd.yaw;
  if (Number.isFinite(cmd.pitch)) core.pitch = cmd.pitch < -PITCH_LIMIT ? -PITCH_LIMIT : cmd.pitch > PITCH_LIMIT ? PITCH_LIMIT : cmd.pitch;

  const frozen = core.frozen;
  const buttons = frozen ? 0 : cmd.buttons;
  let moveX = frozen || !Number.isFinite(cmd.moveX) ? 0 : cmd.moveX;
  let moveZ = frozen || !Number.isFinite(cmd.moveZ) ? 0 : cmd.moveZ;
  if (moveX > 1) moveX = 1;
  else if (moveX < -1) moveX = -1;
  if (moveZ > 1) moveZ = 1;
  else if (moveZ < -1) moveZ = -1;

  // --- crouch ---
  const crouchStep = DT / CROUCH_TIME_S;
  if ((buttons & BTN.CROUCH) !== 0) {
    core.crouch = core.crouch + crouchStep >= 1 ? 1 : core.crouch + crouchStep;
  } else if (core.crouch > 0) {
    // Only stand up when there is room for the whole standing cat.
    if (!world.overlapsCylinder(pos, PLAYER_RADIUS, PLAYER_HEIGHT)) core.crouch = core.crouch - crouchStep <= 0 ? 0 : core.crouch - crouchStep;
  }
  const crouch = core.crouch;
  const height = PLAYER_HEIGHT + (PLAYER_CROUCH_HEIGHT - PLAYER_HEIGHT) * crouch;

  // --- wish direction ---
  const sy = Math.sin(core.yaw);
  const cy = Math.cos(core.yaw);
  let wx = -sy * moveZ + cy * moveX;
  let wz = -cy * moveZ - sy * moveX;
  let wishLen = Math.hypot(wx, wz);
  if (wishLen > 1e-6) {
    wx /= wishLen;
    wz /= wishLen;
    if (wishLen > 1) wishLen = 1;
  } else {
    wx = 0;
    wz = 0;
    wishLen = 0;
  }
  let maxSpeed = RUN_SPEED * core.speedMul;
  const wid = core.weapons[core.weapon];
  const held = wid ? WEAPONS[wid] : undefined;
  if (held) maxSpeed *= held.moveMul;
  // Sprint: forwards, standing, gun down. Pulling the trigger or raising the sights ends it on the spot.
  const aims = (buttons & BTN.ALT) !== 0 && held !== undefined && held.zoomFov > 0;
  const sprint =
    (buttons & BTN.SPRINT) !== 0 &&
    moveZ > 0.3 &&
    moveZ >= Math.abs(moveX) * 0.7 &&
    !aims &&
    (buttons & (BTN.FIRE | BTN.CROUCH | BTN.WALK)) === 0 &&
    crouch < 0.5 &&
    core.burstLeft === 0 && // a shot asked for during the sprint comes out first
    (core.onGround || core.sprint === true);
  core.sprint = sprint;
  if (sprint) {
    core.sprintT = secToTicks(SPRINT_OUT_S);
    wishLen = 1;
    maxSpeed = Math.max(maxSpeed, Math.min(maxSpeed * SPRINT_SPEED_MUL, RUN_SPEED * SPRINT_MAX_MUL));
  } else if ((core.sprintT ?? 0) > 0) core.sprintT = (core.sprintT ?? 0) - 1;
  if ((buttons & BTN.WALK) !== 0) maxSpeed *= WALK_SPEED_MUL;
  maxSpeed *= 1 + (CROUCH_SPEED_MUL - 1) * crouch;
  if (core.zoom && held && held.zoomFov < SCOPE_FOV) maxSpeed *= SCOPE_MOVE_MUL;
  else maxSpeed *= 1 - (1 - ADS_MOVE_MUL) * (core.aim ?? 0);
  const wishSpeed = maxSpeed * wishLen;

  // --- jumping ---
  // A grounded player that got an upward kick (knockback) is treated as airborne.
  let grounded = core.onGround && vel.y <= 0.1;
  const jumpHeld = (buttons & BTN.JUMP) !== 0;
  if (grounded) {
    core.jumpsUsed = 0;
    if (jumpHeld) {
      // Holding jump hops again on the landing tick, before friction: friendly bunny hop.
      vel.y = JUMP_SPEED * core.jumpMul;
      grounded = false;
      core.jumpsUsed = 1;
      out.jumped = 1;
    }
  } else {
    // Walking off a ledge spends the first jump.
    if (core.jumpsUsed < 1) core.jumpsUsed = 1;
    if (jumpHeld && (core.lastButtons & BTN.JUMP) === 0 && core.jumpsUsed < core.maxJumps) {
      vel.y = JUMP_SPEED * core.jumpMul * AIR_JUMP_MUL;
      core.jumpsUsed++;
      out.jumped = core.jumpsUsed;
    }
  }

  // --- friction + acceleration ---
  if (grounded) {
    const speed = Math.hypot(vel.x, vel.z);
    if (speed > 1e-4) {
      const control = speed < STOP_SPEED ? STOP_SPEED : speed;
      let ns = speed - control * GROUND_FRICTION * DT;
      if (ns < 0) ns = 0;
      ns /= speed;
      vel.x *= ns;
      vel.z *= ns;
    } else {
      vel.x = 0;
      vel.z = 0;
    }
    if (wishSpeed > 0) {
      const add = wishSpeed - (vel.x * wx + vel.z * wz);
      if (add > 0) {
        let acc = GROUND_ACCEL * DT * wishSpeed;
        if (acc > add) acc = add;
        vel.x += wx * acc;
        vel.z += wz * acc;
      }
    }
    vel.y = 0;
  } else if (wishSpeed > 0) {
    // Air: full acceleration but towards a tiny wish speed. This is what makes strafing work.
    const cap = wishSpeed < AIR_WISH_CAP ? wishSpeed : AIR_WISH_CAP;
    const add = cap - (vel.x * wx + vel.z * wz);
    if (add > 0) {
      let acc = AIR_ACCEL * DT * wishSpeed;
      if (acc > add) acc = add;
      vel.x += wx * acc;
      vel.z += wz * acc;
    }
  }

  // --- gravity (half step before, half step after the move: exact parabola) ---
  const halfG = GRAVITY * map.theme.gravity * core.gravMul * DT * 0.5;
  if (!grounded) {
    vel.y -= halfG;
    if (vel.y < -MAX_FALL_SPEED) vel.y = -MAX_FALL_SPEED;
  }
  const preVy = vel.y;

  // --- move ---
  const res = world.moveCylinder(pos, vel, PLAYER_RADIUS, height, DT, STEP_HEIGHT, grounded);
  const nowGround = res.onGround;
  if (nowGround) {
    vel.y = 0;
    if (!grounded && out.jumped === 0) {
      out.landed = preVy < 0 ? -preVy : 0.01;
      core.jumpsUsed = 0;
    }
  } else {
    if (!grounded) {
      vel.y -= halfG;
      if (vel.y < -MAX_FALL_SPEED) vel.y = -MAX_FALL_SPEED;
    }
    if (core.jumpsUsed < 1) core.jumpsUsed = 1;
  }
  core.onGround = nowGround;

  // --- jump pads ---
  const pads = map.jumpPads;
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    const dx = pos.x - p.pos[0];
    const dz = pos.z - p.pos[2];
    if (dx * dx + dz * dz >= p.radius * p.radius) continue;
    const dy = pos.y - p.pos[1];
    if (dy < -TRIGGER_BELOW || dy > TRIGGER_ABOVE) continue;
    // Already flying the way the pad throws (the launch from last tick): do not retrigger.
    const pv = p.vel;
    const along = vel.x * pv[0] + vel.y * pv[1] + vel.z * pv[2];
    if (vel.y >= pv[1] * 0.5 && along >= 0.5 * (pv[0] * pv[0] + pv[1] * pv[1] + pv[2] * pv[2])) continue;
    vel.x = pv[0];
    vel.y = pv[1];
    vel.z = pv[2];
    core.onGround = false;
    core.jumpsUsed = 1;
    out.jumpPad = i;
    out.landed = 0;
    break;
  }

  // --- teleporters ---
  const teles = map.teleporters;
  for (let i = 0; i < teles.length; i++) {
    const tp = teles[i];
    const dx = pos.x - tp.pos[0];
    const dz = pos.z - tp.pos[2];
    if (dx * dx + dz * dz >= tp.radius * tp.radius) continue;
    const dy = pos.y - tp.pos[1];
    if (dy < -TRIGGER_BELOW || dy > TRIGGER_ABOVE) continue;
    pos.x = tp.dest[0];
    pos.y = tp.dest[1];
    pos.z = tp.dest[2];
    vel.x = 0;
    vel.z = 0;
    out.teleporter = i;
    break;
  }
}
