/**
 * Kici-Shooter 67 - weapon state machine.
 *
 * Pure + deterministic: it runs on the server (authoritative) AND inside client prediction,
 * so everything it reads lives in PlayerCore / InputCmd and every "random" number is a hash
 * of the command sequence number. No allocations except the FireIntent of a shot.
 */
import { BTN, NUM_SLOTS, SLOT } from './types';
import type { FireIntent, InputCmd, PlayerCore, StepOutput, Vec3, WeaponDef, WeaponId } from './types';
import { WEAPON_IDS } from './defs';
import { tunedWeapon } from './gunsmith';
import { EYE_CROUCH_HEIGHT, EYE_HEIGHT, RUN_SPEED, SCOPE_FOV, TICK_RATE, secToTicks } from './constants';
import { clamp, hash32 } from './math';

/** Spread multiplier of a scoped weapon (laser pointer while zoomed). */
export const SCOPED_SPREAD_MUL = 0.02;
/** Ticks between the shots of one burst (55 ms). */
export const BURST_GAP_TICKS = Math.max(1, Math.round(0.055 * TICK_RATE));
/** A semi-auto trigger pull this many ticks before the weapon is ready is buffered instead of lost. */
export const SEMI_BUFFER_TICKS = 6;
/** Seconds the minigun needs to spin down. */
export const SPIN_DOWN_S = 0.5;
/** The spray index starts to recover after this many shot intervals without firing. */
export const RECOIL_HOLD_INTERVALS = 1.5;
/** Largest pitch a shot direction may have. */
export const PITCH_LIMIT = 1.55;

/** Half-range (radians) of the jitter added to spray shots beyond the end of the pattern. */
const PATTERN_JITTER = 0.0035;
const TWO_PI = Math.PI * 2;
const INV_U32 = 1 / 4294967296;

const WEAPON_INDEX: Record<string, number> = {};
for (let i = 0; i < WEAPON_IDS.length; i++) WEAPON_INDEX[WEAPON_IDS[i]] = i;

const recoilScratch: [number, number] = [0, 0];

/** Definition of the weapon in `slot` with its kit applied (undefined for an empty slot). */
export function weaponInSlot(core: PlayerCore, slot: number): WeaponDef | undefined {
  const id = core.weapons[slot];
  return id ? tunedWeapon(id as WeaponId, core.kits?.[slot]) : undefined;
}

/** Definition of the weapon the player currently holds (undefined for an empty slot). */
export function activeWeapon(core: PlayerCore): WeaponDef | undefined {
  return weaponInSlot(core, core.weapon);
}

/**
 * Spray pattern entry [yaw, pitch] (radians) for the consecutive-shot index.
 * Beyond the last entry the last entry repeats with a small deterministic jitter derived from `seq`
 * (single-entry patterns never jitter: those weapons have no spray).
 * Pass `out` to avoid the allocation.
 */
export function recoilOffset(def: WeaponDef, shotIndex: number, seq: number, out: [number, number] = [0, 0]): [number, number] {
  const pat = def.recoilPattern;
  const n = pat.length;
  let i = Math.floor(shotIndex);
  if (!(i > 0)) i = 0;
  if (n === 0) {
    out[0] = 0;
    out[1] = 0;
    return out;
  }
  if (i < n) {
    out[0] = pat[i][0];
    out[1] = pat[i][1];
    return out;
  }
  const last = pat[n - 1];
  if (n === 1) {
    out[0] = last[0];
    out[1] = last[1];
    return out;
  }
  const h = hash32(seq, i, 0x67);
  out[0] = last[0] + ((h & 0xffff) / 0xffff - 0.5) * 2 * PATTERN_JITTER;
  out[1] = last[1] + (((h >>> 16) & 0xffff) / 0xffff - 0.5) * 1.2 * PATTERN_JITTER;
  return out;
}

/**
 * Angular offset [yaw, pitch] actually applied to the bullet of spray index `shotIndex`.
 * It is the pattern RELATIVE to its first entry, so the first shot of every spray goes exactly
 * where the crosshair points (first-shot accuracy). The first entry of a pattern is therefore pure
 * view kick (see WeaponDef.viewKick) - which is what the single-entry patterns of the sniper,
 * shotgun, fish launcher and rainbow cannon describe.
 */
export function shotRecoil(def: WeaponDef, shotIndex: number, seq: number, out: [number, number] = [0, 0]): [number, number] {
  recoilOffset(def, shotIndex, seq, out);
  const pat = def.recoilPattern;
  if (pat.length > 0) {
    out[0] -= pat[0][0];
    out[1] -= pat[0][1];
  }
  return out;
}

/** A real scope (round overlay, instant), not just sights. */
export const isScope = (def: WeaponDef): boolean => def.zoomFov > 0 && def.zoomFov < SCOPE_FOV;

/** Field of view while aiming, for a player whose normal view is `fov`: scopes are absolute, sights take a share. */
export const aimFov = (def: WeaponDef, fov: number): number => (def.zoomFov <= 0 ? fov : isScope(def) ? def.zoomFov : (fov * def.zoomFov) / 90);

/** Total spread cone half-angle (radians) a shot fired right now would have. */
export function currentSpread(core: PlayerCore): number {
  const def = activeWeapon(core);
  if (!def) return 0;
  let s = core.zoom && isScope(def) ? def.spreadBase * SCOPED_SPREAD_MUL : def.spreadBase;
  const speed = Math.hypot(core.vel.x, core.vel.z);
  s += def.spreadMove * clamp(speed / RUN_SPEED, 0, 1);
  if (!core.onGround) s += def.spreadAir;
  const perShot = def.spreadPerShot * core.shots;
  s += perShot < def.spreadMax ? perShot : def.spreadMax;
  if (core.crouch > 0.5) s *= def.spreadCrouchMul;
  if (def.zoomSpread !== undefined) s *= 1 + (def.zoomSpread - 1) * (core.aim ?? 0);
  return s;
}

/** True if the slot holds something the player can switch to right now. */
export function slotUsable(core: PlayerCore, slot: number): boolean {
  if (!(slot >= 0 && slot < NUM_SLOTS)) return false;
  const def = weaponInSlot(core, slot);
  if (!def) return false;
  if (def.kind === 'melee') return true;
  if (slot >= SLOT.FISH) return core.ammo[slot] > 0;
  return true;
}

/** Ticks between two shots of `def` at the given fire-rate multiplier. */
export function fireIntervalTicks(def: WeaponDef, fireRateMul: number): number {
  const mul = fireRateMul > 0 ? fireRateMul : 1;
  const t = Math.round((TICK_RATE * 60) / (def.rpm * mul));
  return t < 1 ? 1 : t;
}

/**
 * Starts switching to `slot` (no validation). Cancels reload, zoom, spin and bursts.
 * Exposed for the sim (rainbow cannon pickup forces a switch).
 */
export function beginWeaponSwitch(core: PlayerCore, slot: number): void {
  const def = weaponInSlot(core, slot);
  const t = def ? secToTicks(def.drawS) : 1;
  core.switchTo = slot;
  core.switchT = t < 1 ? 1 : t;
  core.reloadT = 0;
  core.zoom = false;
  core.aim = 0;
  core.spin = 0;
  core.burstLeft = 0;
}

function finishWeaponSwitch(core: PlayerCore): void {
  const old = core.weapon;
  if (old === SLOT.SUPER && core.switchTo !== SLOT.SUPER && core.ammo[SLOT.SUPER] <= 0) {
    // the empty rainbow cannon is thrown away
    core.weapons[SLOT.SUPER] = '';
    core.ammo[SLOT.SUPER] = 0;
  }
  core.weapon = core.switchTo;
  core.switchTo = -1;
  core.switchT = 0;
  core.shots = 0;
  core.fireCd = 0;
  core.burstLeft = 0;
  core.spin = 0;
}

/** Linear decay of the spray index back to 0 once the player stopped firing. */
function recoverRecoil(core: PlayerCore, def: WeaponDef | undefined): void {
  if (core.shots <= 0) return;
  if (!def) {
    core.shots = 0;
    return;
  }
  const hold = Math.ceil(((TICK_RATE * 60) / def.rpm) * RECOIL_HOLD_INTERVALS);
  if (core.sinceShot <= hold) return;
  let rec = secToTicks(def.recoilRecoverS);
  if (rec < 1) rec = 1;
  // remaining recovery ticks including this one; multiplying by (rem - 1) / rem every tick is an exact linear ramp
  const rem = hold + rec - core.sinceShot + 1;
  if (rem <= 1) core.shots = 0;
  else core.shots *= (rem - 1) / rem;
  if (core.shots < 1e-6) core.shots = 0;
}

/**
 * Advances the weapon state machine by one tick. The caller must not call it while the player is
 * frozen or doing a full-body emote. Shots are appended to `out.fires`.
 */
export function stepWeapons(core: PlayerCore, cmd: InputCmd, out: StepOutput): void {
  const buttons = cmd.buttons;
  const last = core.lastButtons;
  const fireHeld = (buttons & BTN.FIRE) !== 0;
  const firePressed = fireHeld && (last & BTN.FIRE) === 0;
  const altHeld = (buttons & BTN.ALT) !== 0;
  const reloadPressed = (buttons & BTN.RELOAD) !== 0 && (last & BTN.RELOAD) === 0;

  // --- timers ---------------------------------------------------------------
  if (core.fireCd > 0) core.fireCd--;
  if (core.sinceShot < 1000000) core.sinceShot++;
  recoverRecoil(core, activeWeapon(core));

  // --- switching ------------------------------------------------------------
  if (core.switchTo >= 0) {
    if (core.switchT > 0) core.switchT--;
    if (core.switchT <= 0) finishWeaponSwitch(core);
  }
  let want = cmd.weapon | 0;
  const latch = core.weaponLatch;
  if (latch !== undefined && latch >= 0) {
    // a forced switch happened while the client was asking for slot `latch`: that stale wish is
    // ignored until the client asks for something else
    if (latch === want) want = -1;
    else core.weaponLatch = -1;
  }
  if (want >= 0 && want !== (core.switchTo >= 0 ? core.switchTo : core.weapon) && slotUsable(core, want)) {
    beginWeaponSwitch(core, want);
    out.switched = true;
  }

  const slot = core.weapon;
  const def = activeWeapon(core);
  const switching = core.switchTo >= 0;
  if (!def) {
    // empty hands (only possible if the sim took the weapon away): fall back to the primary
    core.zoom = false;
    core.aim = 0;
    core.spin = 0;
    core.burstLeft = 0;
    core.reloadT = 0;
    if (!switching && slot !== SLOT.PRIMARY && slotUsable(core, SLOT.PRIMARY)) {
      beginWeaponSwitch(core, SLOT.PRIMARY);
      core.weaponLatch = cmd.weapon | 0;
      out.switched = true;
    }
    return;
  }

  const needsAmmo = def.kind !== 'melee';
  const usesClip = def.clip > 0 && def.reloadS > 0;

  // --- reload ---------------------------------------------------------------
  if (core.reloadT > 0 && !switching) {
    core.reloadT--;
    if (core.reloadT === 0) {
      const space = def.clip - core.ammo[slot];
      const n = space < core.reserve[slot] ? space : core.reserve[slot];
      if (n > 0) {
        core.ammo[slot] += n;
        core.reserve[slot] -= n;
      }
      out.reloadDone = true;
    }
  }
  const empty = needsAmmo && core.ammo[slot] <= 0;
  if (!switching && core.reloadT === 0) {
    if (firePressed && empty) out.dryFire = true;
    if (usesClip && core.ammo[slot] < def.clip && core.reserve[slot] > 0 && core.burstLeft === 0 && (reloadPressed || (empty && fireHeld))) {
      core.reloadT = secToTicks(def.reloadS);
      if (core.reloadT < 1) core.reloadT = 1;
      out.reloadStarted = true;
    }
  }
  const reloading = core.reloadT > 0;

  // --- zoom + minigun spin ----------------------------------------------------
  core.zoom = altHeld && def.zoomFov > 0 && !reloading && !switching;
  const up = 1 / Math.max(1, (def.adsS ?? 0) * TICK_RATE);
  const aim = (core.aim ?? 0) + (core.zoom && !isScope(def) ? up : -up);
  core.aim = aim > 0.999999 ? 1 : aim < 1e-6 ? 0 : aim;
  if (def.spinUpS > 0) {
    if ((fireHeld || altHeld) && !reloading && !switching) {
      core.spin += 1 / (def.spinUpS * TICK_RATE);
      if (core.spin > 0.999999) core.spin = 1; // also absorbs float error of the accumulated steps
    } else {
      core.spin -= 1 / (SPIN_DOWN_S * TICK_RATE);
      if (core.spin < 0) core.spin = 0;
    }
  } else {
    core.spin = 0;
  }

  if (switching || reloading) {
    core.burstLeft = 0;
    return;
  }

  // --- trigger --------------------------------------------------------------
  // a gun is still on its way up right after a sprint; paws, throws and mines are not
  const raising = (core.sprintT ?? 0) > 0 && (def.kind === 'hitscan' || def.kind === 'projectile');
  const ready = core.fireCd <= 0 && !raising;
  // a quick click during a sprint still means a shot: it waits for the gun (and holds the sprint back) instead of getting lost
  if (raising && firePressed && !empty && def.spinUpS === 0) {
    core.burstLeft = def.burst > 1 ? def.burst : 1;
    if (def.burst > 1) core.shots = 0;
  }
  let trigger = false;
  if (def.burst > 1) {
    if (core.burstLeft > 0) {
      trigger = ready;
    } else if ((def.auto ? fireHeld : firePressed) && ready && !empty) {
      core.burstLeft = def.burst;
      core.shots = 0; // every burst replays the pattern from its first entry
      trigger = true;
    }
  } else if (def.spinUpS > 0) {
    trigger = fireHeld && core.spin >= 1 && ready;
  } else if (def.auto) {
    trigger = (fireHeld || core.burstLeft > 0) && ready;
  } else if (firePressed) {
    if (ready) trigger = true;
    else if (core.fireCd <= SEMI_BUFFER_TICKS) core.burstLeft = 1; // buffer the click
  } else if (core.burstLeft > 0 && ready) {
    trigger = true;
  }
  if (def.kind === 'mine' && !core.onGround) {
    // poop mines are placed on the ground
    trigger = false;
    core.burstLeft = 0;
  }
  if (empty) {
    trigger = false;
    core.burstLeft = 0;
  }
  if (!trigger) return;

  // --- fire -----------------------------------------------------------------
  const interval = fireIntervalTicks(def, core.fireRateMul);
  if (needsAmmo) core.ammo[slot]--;
  if (def.burst > 1) {
    core.burstLeft--;
    if (needsAmmo && core.ammo[slot] <= 0) core.burstLeft = 0;
    core.fireCd = core.burstLeft > 0 ? (BURST_GAP_TICKS < interval ? BURST_GAP_TICKS : interval) : interval;
  } else {
    core.burstLeft = 0;
    core.fireCd = interval;
  }

  const spread = currentSpread(core);
  shotRecoil(def, core.shots, cmd.seq, recoilScratch);
  const yaw = core.yaw + recoilScratch[0];
  const pitch = clamp(core.pitch + recoilScratch[1], -PITCH_LIMIT, PITCH_LIMIT);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  // forward / right / up of the (recoiled) view
  const fx = -sy * cp;
  const fy = sp;
  const fz = -cy * cp;
  const rx = cy;
  const rz = -sy;
  const ux = sy * sp;
  const uy = cp;
  const uz = cy * sp;

  const pellets = def.pellets > 0 ? def.pellets : 1;
  const widx = WEAPON_INDEX[def.id] | 0;
  const dirs: Vec3[] = new Array<Vec3>(pellets);
  for (let i = 0; i < pellets; i++) {
    if (spread > 0) {
      const h1 = hash32(cmd.seq, i, widx);
      const h2 = hash32(h1, i + 1, 0x6767);
      const a = spread * Math.sqrt(h1 * INV_U32);
      const phi = TWO_PI * (h2 * INV_U32);
      const sa = Math.sin(a);
      const ca = Math.cos(a);
      const c = Math.cos(phi) * sa;
      const s = Math.sin(phi) * sa;
      dirs[i] = { x: fx * ca + rx * c + ux * s, y: fy * ca + uy * s, z: fz * ca + rz * c + uz * s };
    } else {
      dirs[i] = { x: fx, y: fy, z: fz };
    }
  }
  const fire: FireIntent = {
    slot,
    weapon: def.id,
    origin: { x: core.pos.x, y: core.pos.y + EYE_HEIGHT + (EYE_CROUCH_HEIGHT - EYE_HEIGHT) * core.crouch, z: core.pos.z },
    dirs,
    seq: cmd.seq,
    alt: altHeld,
  };
  out.fires.push(fire);
  core.shots += 1;
  core.sinceShot = 0;

  // thrown things / the super weapon: put the primary back in the paws once they run out
  if (slot >= SLOT.FISH && core.ammo[slot] <= 0 && slotUsable(core, SLOT.PRIMARY)) {
    beginWeaponSwitch(core, SLOT.PRIMARY);
    core.weaponLatch = cmd.weapon | 0;
    out.switched = true;
  }
}
