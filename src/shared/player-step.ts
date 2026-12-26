/**
 * Kici-Shooter 67 - one tick of a single player: emotes, movement, weapons, ability trigger.
 *
 * `stepPlayer` is shared by the authoritative sim and by client prediction, so it is pure and
 * deterministic: it only reads PlayerCore + InputCmd + the static collision world.
 */
import { BTN, NUM_SLOTS, SLOT } from './types';
import type { ClassId, EmoteId, InputCmd, PlayerCore, StepOutput, Vec3, WeaponId } from './types';
import type { CollisionWorld } from './api';
import { CLASSES } from './defs';
import { tunedWeapon, type Kits } from './gunsmith';
import { EYE_CROUCH_HEIGHT, EYE_HEIGHT, secToTicks } from './constants';
import { stepMovement } from './movement';
import { stepWeapons } from './weapon-step';

export { viewDir } from './math';

/** Full-body emote durations in ticks. */
const EMOTE_TICKS: Record<EmoteId, number> = {
  sixseven: secToTicks(2.2),
  oiia: secToTicks(3.2),
  happy: secToTicks(3.2),
  loaf: secToTicks(8),
  chipi: secToTicks(3.2),
  dab: secToTicks(3.2),
  floss: secToTicks(3.2),
  robot: secToTicks(3.2),
};

/** Duration of an emote in ticks (0 for an unknown id). */
export function emoteTicks(id: string): number {
  return Object.prototype.hasOwnProperty.call(EMOTE_TICKS, id) ? EMOTE_TICKS[id as EmoteId] : 0;
}

/**
 * Resets `core` to a freshly spawned cat of the given class (full loadout, standing at the origin).
 * Keeps the object identity (and its nested vectors / arrays when present). `kits` = the player's tuned guns.
 */
export function resetPlayerCore(core: PlayerCore, classId: ClassId, kits?: Kits): PlayerCore {
  const cls = CLASSES[classId];
  const primary = tunedWeapon(cls.loadout[0], kits?.[cls.loadout[0]]);
  const sidearm = tunedWeapon(cls.loadout[1], kits?.[cls.loadout[1]]);
  core.classId = classId;
  if (core.pos) {
    core.pos.x = 0;
    core.pos.y = 0;
    core.pos.z = 0;
  } else {
    core.pos = { x: 0, y: 0, z: 0 };
  }
  if (core.vel) {
    core.vel.x = 0;
    core.vel.y = 0;
    core.vel.z = 0;
  } else {
    core.vel = { x: 0, y: 0, z: 0 };
  }
  core.yaw = 0;
  core.pitch = 0;
  core.onGround = true;
  core.crouch = 0;
  core.jumpsUsed = 0;
  core.lastButtons = 0;
  core.speedMul = cls.speed;
  core.jumpMul = cls.jumpMul;
  core.gravMul = 1;
  core.maxJumps = cls.maxJumps;
  core.frozen = false;
  core.weapon = SLOT.PRIMARY;
  core.switchTo = -1;
  core.switchT = 0;
  if (!core.ammo) core.ammo = new Array<number>(NUM_SLOTS);
  if (!core.reserve) core.reserve = new Array<number>(NUM_SLOTS);
  if (!core.weapons) core.weapons = new Array<WeaponId | ''>(NUM_SLOTS);
  if (!core.kits) core.kits = new Array<string>(NUM_SLOTS);
  core.ammo.length = NUM_SLOTS;
  core.reserve.length = NUM_SLOTS;
  core.weapons.length = NUM_SLOTS;
  for (let i = 0; i < NUM_SLOTS; i++) {
    core.ammo[i] = 0;
    core.reserve[i] = 0;
    core.weapons[i] = '';
    core.kits[i] = '';
  }
  core.weapons[SLOT.PRIMARY] = cls.loadout[0];
  core.weapons[SLOT.SIDEARM] = cls.loadout[1];
  core.weapons[SLOT.MELEE] = cls.loadout[2];
  core.kits[SLOT.PRIMARY] = kits?.[cls.loadout[0]] ?? '';
  core.kits[SLOT.SIDEARM] = kits?.[cls.loadout[1]] ?? '';
  core.weapons[SLOT.FISH] = 'sledz';
  core.weapons[SLOT.MINE] = 'kupa';
  core.ammo[SLOT.PRIMARY] = primary.clip;
  core.reserve[SLOT.PRIMARY] = primary.reserve;
  core.ammo[SLOT.SIDEARM] = sidearm.clip;
  core.reserve[SLOT.SIDEARM] = sidearm.reserve;
  core.ammo[SLOT.FISH] = cls.fish;
  core.ammo[SLOT.MINE] = cls.mines;
  core.reloadT = 0;
  core.fireCd = 0;
  core.shots = 0;
  core.sinceShot = 1000;
  core.burstLeft = 0;
  core.spin = 0;
  core.zoom = false;
  core.aim = 0;
  core.sprint = false;
  core.sprintT = 0;
  core.fireRateMul = 1;
  core.abilityCd = 0;
  core.abilityT = 0;
  core.emoteT = 0;
  core.emote = '';
  core.weaponLatch = -1;
  return core;
}

/** New player state with the full loadout of the class. */
export function createPlayerCore(classId: ClassId): PlayerCore {
  return resetPlayerCore({} as PlayerCore, classId);
}

/** Deep copy of `src` into `dst` (no allocations when `dst` already has its vectors / arrays). */
export function copyPlayerCore(dst: PlayerCore, src: PlayerCore): PlayerCore {
  dst.classId = src.classId;
  if (dst.pos) {
    dst.pos.x = src.pos.x;
    dst.pos.y = src.pos.y;
    dst.pos.z = src.pos.z;
  } else {
    dst.pos = { x: src.pos.x, y: src.pos.y, z: src.pos.z };
  }
  if (dst.vel) {
    dst.vel.x = src.vel.x;
    dst.vel.y = src.vel.y;
    dst.vel.z = src.vel.z;
  } else {
    dst.vel = { x: src.vel.x, y: src.vel.y, z: src.vel.z };
  }
  dst.yaw = src.yaw;
  dst.pitch = src.pitch;
  dst.onGround = src.onGround;
  dst.crouch = src.crouch;
  dst.jumpsUsed = src.jumpsUsed;
  dst.lastButtons = src.lastButtons;
  dst.speedMul = src.speedMul;
  dst.jumpMul = src.jumpMul;
  dst.gravMul = src.gravMul;
  dst.maxJumps = src.maxJumps;
  dst.frozen = src.frozen;
  dst.weapon = src.weapon;
  dst.switchTo = src.switchTo;
  dst.switchT = src.switchT;
  if (!dst.ammo) dst.ammo = new Array<number>(NUM_SLOTS);
  if (!dst.reserve) dst.reserve = new Array<number>(NUM_SLOTS);
  if (!dst.weapons) dst.weapons = new Array<WeaponId | ''>(NUM_SLOTS);
  if (!dst.kits) dst.kits = new Array<string>(NUM_SLOTS);
  dst.ammo.length = NUM_SLOTS;
  dst.reserve.length = NUM_SLOTS;
  dst.weapons.length = NUM_SLOTS;
  for (let i = 0; i < NUM_SLOTS; i++) {
    dst.ammo[i] = src.ammo[i] ?? 0;
    dst.reserve[i] = src.reserve[i] ?? 0;
    dst.weapons[i] = src.weapons[i] ?? '';
    dst.kits[i] = src.kits?.[i] ?? '';
  }
  dst.reloadT = src.reloadT;
  dst.fireCd = src.fireCd;
  dst.shots = src.shots;
  dst.sinceShot = src.sinceShot;
  dst.burstLeft = src.burstLeft;
  dst.spin = src.spin;
  dst.zoom = src.zoom;
  dst.aim = src.aim ?? 0;
  dst.sprint = src.sprint ?? false;
  dst.sprintT = src.sprintT ?? 0;
  dst.fireRateMul = src.fireRateMul;
  dst.abilityCd = src.abilityCd;
  dst.abilityT = src.abilityT;
  dst.emoteT = src.emoteT;
  dst.emote = src.emote;
  dst.weaponLatch = src.weaponLatch ?? -1;
  return dst;
}

/** Independent deep copy of a PlayerCore. */
export function clonePlayerCore(src: PlayerCore): PlayerCore {
  return copyPlayerCore({} as PlayerCore, src);
}

export function newStepOutput(): StepOutput {
  return {
    fires: [],
    jumped: 0,
    landed: 0,
    reloadStarted: false,
    reloadDone: false,
    switched: false,
    dryFire: false,
    abilityUsed: false,
    emoteStarted: '',
    jumpPad: -1,
    teleporter: -1,
  };
}

export function resetStepOutput(out: StepOutput): void {
  out.fires.length = 0;
  out.jumped = 0;
  out.landed = 0;
  out.reloadStarted = false;
  out.reloadDone = false;
  out.switched = false;
  out.dryFire = false;
  out.abilityUsed = false;
  out.emoteStarted = '';
  out.jumpPad = -1;
  out.teleporter = -1;
}

/** Eye (camera / muzzle) position of a player. */
export function eyePosition(core: PlayerCore, out: Vec3): Vec3 {
  out.x = core.pos.x;
  out.y = core.pos.y + EYE_HEIGHT + (EYE_CROUCH_HEIGHT - EYE_HEIGHT) * core.crouch;
  out.z = core.pos.z;
  return out;
}

/**
 * Advances one player by one tick. The caller resets `out` (resetStepOutput) beforehand and, on the
 * server, writes the movement modifiers (speedMul, maxJumps, fireRateMul, frozen ...) into `core`.
 * Order: emote -> movement -> weapons -> ability trigger -> lastButtons.
 */
export function stepPlayer(core: PlayerCore, cmd: InputCmd, world: CollisionWorld, out: StepOutput): void {
  const buttons = cmd.buttons;

  // --- full-body emotes -------------------------------------------------------
  const busy = cmd.moveX !== 0 || cmd.moveZ !== 0 || (buttons & (BTN.JUMP | BTN.FIRE | BTN.ABILITY)) !== 0;
  if (core.emoteT > 0) {
    if (busy && !core.frozen) {
      core.emoteT = 0;
      core.emote = '';
    } else {
      core.emoteT--;
      if (core.emoteT <= 0) {
        core.emoteT = 0;
        core.emote = '';
      }
    }
  } else if (cmd.emote !== '' && core.onGround && !core.frozen && !busy) {
    const ticks = emoteTicks(cmd.emote);
    if (ticks > 0) {
      core.emote = cmd.emote;
      core.emoteT = ticks;
      core.zoom = false;
      core.aim = 0;
      core.spin = 0;
      core.burstLeft = 0;
      out.emoteStarted = cmd.emote;
    }
  }

  // --- movement -----------------------------------------------------------------
  stepMovement(core, cmd, world, out);

  // --- weapons ------------------------------------------------------------------
  if (!core.frozen && core.emoteT === 0) stepWeapons(core, cmd, out);

  // --- ability ------------------------------------------------------------------
  if (core.abilityCd > 0) core.abilityCd--;
  if (core.abilityT > 0) core.abilityT--;
  if (!core.frozen && core.abilityCd === 0 && (buttons & BTN.ABILITY) !== 0 && (core.lastButtons & BTN.ABILITY) === 0) {
    const ab = CLASSES[core.classId].ability;
    core.abilityCd = secToTicks(ab.cooldownS);
    core.abilityT = secToTicks(ab.durationS);
    out.abilityUsed = true;
  }

  core.lastButtons = buttons;
}
