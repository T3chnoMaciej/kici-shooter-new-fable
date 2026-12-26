/**
 * Kici-Shooter 67 - the authoritative game simulation.
 *
 * One GameSim = one match on one map: players, weapons, projectiles, explosive fish, poop mines,
 * pickups, catnip powerups, abilities, scoring, the SIX SEVEN machinery and the match phases
 * (warmup -> live -> end -> vote). Pure TypeScript, deterministic for a given seed + inputs.
 *
 * Tick order (see step()):
 *   1. every player: status timers, modifiers, stepPlayer(), abilities
 *   2. lag-compensation history is recorded
 *   3. every shot of this tick is resolved (so simultaneous shots trade kills)
 *   4. entities (projectiles, mines, stink clouds, milk bowls)
 *   5. pickups, hazards, world bounds, regeneration
 *   6. match phase timer
 */
import type { AddPlayerInfo, CollisionWorld, IGameSim, SimOptions, SimPlayerView } from './api';
import { KF, PF, PW, SLOT } from './types';
import type {
  AbilityId,
  ClassId,
  Cosmetics,
  EntityKind,
  EntityNet,
  FireIntent,
  GameEvent,
  InputCmd,
  KillCause,
  MapDef,
  MatchNet,
  MatchPhase,
  MatchResult,
  PickupKind,
  PlayerCore,
  PlayerNet,
  PowerupId,
  RosterEntry,
  SelfNet,
  StepOutput,
  V3,
  Vec3,
  WeaponDef,
  WeaponId,
} from './types';
import {
  ARMOR_ABSORB,
  BODY_RADIUS,
  BODY_Y0,
  BODY_Y1,
  CHAT_MAX_LEN,
  CHONK_DAMAGE_TAKEN_MUL,
  CHONK_SCALE,
  DANCE67_SECONDS,
  DT,
  END_SECONDS,
  GRAVITY,
  HEAD_CENTER_CROUCH_Y,
  HEAD_CENTER_Y,
  HEAD_RADIUS,
  KILL_HEAL,
  LAGCOMP_TICKS,
  MAX_ARMOR,
  MAX_OVERHEAL,
  MINE_ARM_S,
  MINE_DAMAGE,
  MINE_MAX_PER_PLAYER,
  MINE_SPLASH_RADIUS,
  MINE_TRIGGER_RADIUS,
  MODE67_DAMAGE_MUL,
  MULTIKILL_WINDOW_S,
  NAME_MAX_LEN,
  PICKUP_RADIUS,
  PLAYER_HEIGHT,
  POINTS_HEADSHOT_BONUS,
  POINTS_KILL,
  POINTS_STREAK_BONUS,
  POINTS_TRUE67,
  POOPED_SCREEN_S,
  POWERUP_CHONK_S,
  POWERUP_MODE67_S,
  POWERUP_ZOOMIES_S,
  RESPAWN_SECONDS,
  SPAWN_PROTECT_SECONDS,
  STINK_RADIUS,
  STINK_SECONDS,
  STINK_SLOW_MUL,
  TICK_RATE,
  TRUE67_STREAK,
  VOTE_SECONDS,
  WARMUP_SECONDS,
  ZOOMIES_FIRERATE_MUL,
  ZOOMIES_SPEED_MUL,
  secToTicks,
} from './constants';
import { CLASSES, WEAPONS } from './defs';
import { GUN_XP_DAMAGE, GUN_XP_HEAD, GUN_XP_KILL, isGun, tunedWeapon, type Kits } from './gunsmith';
import { Rng, clamp, r2, r3, toV3r, viewDir } from './math';
import { buildCollisionWorld } from './collision';
import { clonePlayerCore, createPlayerCore, emoteTicks, eyePosition, newStepOutput, resetPlayerCore, resetStepOutput, stepPlayer } from './player-step';
import { PITCH_LIMIT, beginWeaponSwitch } from './weapon-step';
import { STAR_EVERY_S, STAR_FIRST_S } from './xmas';

// ---------------------------------------------------------------------------
// Tuning that only the sim needs
// ---------------------------------------------------------------------------

const HIST = LAGCOMP_TICKS;
const MINE_ARM_TICKS = secToTicks(MINE_ARM_S);
const MINE_KNOCKBACK = 10;
const MINE_SELF_MUL = 0.6;
/** A pellet passing this close to a mine sets it off. */
const MINE_SHOOT_RADIUS = 0.35;
/** Delay (ticks) before a mine caught in another explosion goes off: chain reactions ripple. */
const MINE_CHAIN_TICKS = 5;
const STINK_TICKS = secToTicks(STINK_SECONDS);
const POOPED_TICKS = secToTicks(POOPED_SCREEN_S);
const RESPAWN_TICKS = secToTicks(RESPAWN_SECONDS);
const SPAWN_PROT_TICKS = secToTicks(SPAWN_PROTECT_SECONDS);
const DANCE67_TICKS = secToTicks(DANCE67_SECONDS);
const TRUE67_DANCE_TICKS = secToTicks(2);
const TRUE67_MODE67_TICKS = secToTicks(6.7);
const MULTIKILL_TICKS = secToTicks(MULTIKILL_WINDOW_S);
const CREDIT_TICKS = secToTicks(5);
const CHAT_GAP_TICKS = secToTicks(0.5);
const OWNER_IMMUNE_TICKS = secToTicks(0.15);
const PROJECTILE_MAX_TICKS = secToTicks(8);
/** Head wins over body when its hit is at most this much farther along the ray (times scale). */
const HEAD_PRIORITY = 0.3;
const BODY_CROUCH_SHRINK = 0.33;
const MELEE_CONE_COS = Math.cos((50 * Math.PI) / 180);
const BACKSTAB_DOT = -0.3;
const BACKSTAB_MUL = 3;
const LONGSHOT_DIST = 40;
const LAND_EVENT_SPEED = 9;
const THROW_PITCH_UP = 0.12;
const THROW_INHERIT_VEL = 0.5;
const ZOOMIES_ABILITY_SPEED = 1.6;
const CHONK_SPEED_MUL = 0.9;
const BOX_SPEED_MUL = 0.8;
const NINE_LIVES_HEAL = 45;
const BELLY_RADIUS = 5;
const BELLY_DAMAGE = 35;
const BELLY_KNOCKBACK = 14;
const BELLY_HOP = 6.5;
const RAIN_COUNT = 6;
const RAIN_RANGE = 60;
const RAIN_SPREAD = 3.5;
const RAIN_HEIGHT = 18;
const RAIN_SPEED = 22;
const RAIN_GAP_TICKS = secToTicks(0.15);
const RAIN_RADIUS = 3.6;
const RAIN_DAMAGE = 70;
const RAIN_KNOCKBACK = 9;
const BOWL_RADIUS = 2.5;
const BOWL_HEAL_PER_TICK = 20 / TICK_RATE;
const BABCIA_REGEN_PER_TICK = 4 / TICK_RATE;
const BABCIA_REGEN_DELAY_TICKS = secToTicks(4);
const OVERHEAL_DECAY_PER_TICK = 1 / TICK_RATE;
const PSOTKA_KILL_HEAL = 10;
const BABEL_EXPLOSION_MUL = 0.75;
const BABEL_KNOCKBACK_MUL = 0.4;
const RYBKA_SELF_MUL = 0.5;
const NO_LOS_DAMAGE_MUL = 0.25;
const NO_LOS_KNOCKBACK_MUL = 0.4;
/** The rainbow cannon beam bursts where it hits the scenery. */
const RAINBOW_BURST_RADIUS = 3;
const RAINBOW_BURST_DAMAGE = 60;
const RAINBOW_BURST_KNOCKBACK = 9;
const PICKUP_VERTICAL = 1.6;
const MINE_VERTICAL = 1.5;
const HAZARD_EVENT_TICKS = secToTicks(0.5);
const PING_ROSTER_STEP = 10;
const NEVER = -1000000;

const POWERUP_TICKS: Record<PowerupId, number> = {
  zoomies: secToTicks(POWERUP_ZOOMIES_S),
  mode67: secToTicks(POWERUP_MODE67_S),
  chonk: secToTicks(POWERUP_CHONK_S),
};
/** First Star presents (Christmas event), all of them ordinary pickups. */
const STAR_PRESENTS: readonly PickupKind[] = ['catnip', 'chonk', 'armor', 'cream', 'kibble'];
const STAR_FIRST_TICKS = secToTicks(STAR_FIRST_S);
const STAR_EVERY_TICKS = secToTicks(STAR_EVERY_S);
/** No star this close to the end of the match. */
const STAR_QUIET_TICKS = secToTicks(15);

const UP: Vec3 = { x: 0, y: 1, z: 0 };

// ---------------------------------------------------------------------------
// Small allocation-free geometry helpers
// ---------------------------------------------------------------------------

/** Ray (origin relative to the sphere centre, normalised dir) vs sphere. Returns distance or Infinity. */
function raySphere(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, r: number): number {
  const c = ox * ox + oy * oy + oz * oz - r * r;
  if (c <= 0) return 0;
  const b = ox * dx + oy * dy + oz * dz;
  if (b >= 0) return Infinity;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : 0;
}

/** Ray vs a vertical capsule on the Y axis through (0, *, 0) with segment y0..y1 (origin x/z relative to the axis). */
function rayCapsuleY(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, y0: number, y1: number, r: number): number {
  const a = dx * dx + dz * dz;
  const b = ox * dx + oz * dz;
  const c = ox * ox + oz * oz - r * r;
  if (c <= 0) {
    if (oy >= y0 && oy <= y1) return 0;
  } else if (a > 1e-12) {
    const disc = b * b - a * c;
    if (disc < 0) return Infinity;
    const t = (-b - Math.sqrt(disc)) / a;
    if (t < 0) return Infinity;
    const y = oy + t * dy;
    if (y >= y0 && y <= y1) return t;
  } else {
    return Infinity;
  }
  const t0 = raySphere(ox, oy - y0, oz, dx, dy, dz, r);
  const t1 = raySphere(ox, oy - y1, oz, dx, dy, dz, r);
  return t0 < t1 ? t0 : t1;
}

function damageFalloff(def: WeaponDef, d: number): number {
  if (d <= def.falloffStart) return 1;
  if (d >= def.falloffEnd || def.falloffEnd <= def.falloffStart) return def.minFalloff;
  return 1 + ((def.minFalloff - 1) * (d - def.falloffStart)) / (def.falloffEnd - def.falloffStart);
}

function isClassId(x: unknown): x is ClassId {
  return typeof x === 'string' && Object.prototype.hasOwnProperty.call(CLASSES, x);
}

function cleanText(text: unknown, maxLen: number): string {
  if (typeof text !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').trim().slice(0, maxLen).trim();
}

function newCmd(): InputCmd {
  return { seq: 0, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 0, emote: '', viewTick: -1 };
}

// ---------------------------------------------------------------------------
// Runtime records
// ---------------------------------------------------------------------------

/** A simulated player. Exposed (read-only through SimPlayerView) to bots, the room and tests. */
export class SimPlayer implements SimPlayerView {
  readonly id: number;
  name: string;
  bot: boolean;
  level: number;
  cosmetics: Cosmetics;
  /** Tuned guns used from the next spawn on. */
  kits: Kits;
  /** Damage multiplier against people (bots). */
  readonly harm: number;
  ping = 0;
  pingRoster = 0;
  readonly core: PlayerCore;
  /** Health (may be fractional internally; replicated rounded up). */
  hp = 0;
  armor = 0;
  alive = false;
  kills = 0;
  deaths = 0;
  score = 0;
  streak = 0;
  nextClass: ClassId;

  // input
  readonly cmd: InputCmd = newCmd();
  fresh = false;
  readonly out: StepOutput = newStepOutput();

  // timers (ticks)
  respawnT = 0;
  spawnProtT = 0;
  /** Has not moved, pressed anything or been hit since the spawn: may still swap the class in place. */
  untouched = false;
  dance67T = 0;
  zoomiesT = 0;
  mode67T = 0;
  chonkT = 0;
  poopedT = 0;
  stinkImmuneT = 0;
  inStink = false;
  /** Marked by somebody's red dot this tick. */
  marked = false;

  // combat bookkeeping
  killerId = -1;
  /** Who killed this player last (revenge target). */
  nemesisId = -1;
  lastDamageTick = NEVER;
  lastAttackerId = -1;
  lastAttackTick = NEVER;
  multi = 0;
  lastKillTick = NEVER;
  lastChatTick = NEVER;
  hazardAcc = 0;
  hazardEvTick = NEVER;
  vote = -1;

  // match stats
  headshots = 0;
  bestStreak = 0;
  true67 = 0;
  poopKills = 0;
  fishKills = 0;
  meleeKills = 0;
  damage = 0;
  readonly gunXp: Partial<Record<WeaponId, number>> = {};

  // lag compensation history (ring buffers indexed by tick % HIST)
  readonly hx = new Float64Array(HIST);
  readonly hy = new Float64Array(HIST);
  readonly hz = new Float64Array(HIST);
  readonly hc = new Float64Array(HIST);
  readonly ha = new Uint8Array(HIST);
  readonly ht = new Int32Array(HIST).fill(-1);
  /** Position / crouch used by the hit tests of the shot being resolved (possibly rewound). */
  rx = 0;
  ry = 0;
  rz = 0;
  rc = 0;

  constructor(id: number, info: AddPlayerInfo, classId: ClassId) {
    this.id = id;
    this.name = info.name;
    this.bot = info.bot;
    this.level = info.level;
    this.cosmetics = info.cosmetics;
    this.kits = info.kits ?? {};
    this.harm = info.harm ?? 1;
    this.nextClass = classId;
    this.core = createPlayerCore(classId);
    this.core.frozen = true;
  }

  /** Model / hitbox scale right now. */
  get scale(): number {
    const s = CLASSES[this.core.classId].scale;
    return this.chonkT > 0 ? s * CHONK_SCALE : s;
  }

  get maxHp(): number {
    return CLASSES[this.core.classId].hp;
  }

  get flags(): number {
    const c = this.core;
    let f = 0;
    if (this.alive) {
      f |= PF.ALIVE;
      if (c.onGround) f |= PF.GROUND;
      if (c.crouch > 0.5) f |= PF.CROUCH;
      if (c.reloadT > 0) f |= PF.RELOAD;
      if (c.zoom) f |= PF.ZOOM;
      if (this.spawnProtT > 0) f |= PF.SPAWN_PROT;
      if (c.abilityT > 0) {
        f |= PF.ABILITY;
        if (CLASSES[c.classId].ability.id === 'box') f |= PF.BOXED;
      }
      if (this.dance67T > 0) f |= PF.DANCE67;
      if (c.spin >= 1) f |= PF.SPINNING;
      if (this.marked) f |= PF.REVEALED;
    }
    return f;
  }

  get pw(): number {
    return (this.zoomiesT > 0 ? PW.ZOOMIES : 0) | (this.mode67T > 0 ? PW.MODE67 : 0) | (this.chonkT > 0 ? PW.CHONK : 0);
  }
}

interface Ent {
  id: number;
  k: EntityKind;
  pos: Vec3;
  vel: Vec3;
  owner: number;
  age: number;
  st: number;
  /** Ticks before the entity appears (staggered herring rain). */
  delay: number;
  /** Age at which the fuse / lifetime ends (0 = never). */
  life: number;
  w: WeaponId;
  cause: KillCause;
  radius: number;
  grav: number;
  bounce: number;
  splashR: number;
  splashD: number;
  knock: number;
  selfMul: number;
  direct: number;
  headMul: number;
  armorPen: number;
  /** Mines: ticks until a forced detonation (-1 = none) and who gets the credit. */
  det: number;
  detBy: number;
  dead: boolean;
}

interface PickupState {
  active: boolean;
  /** Ticks until it (re)appears while inactive. */
  t: number;
}

// ---------------------------------------------------------------------------
// GameSim
// ---------------------------------------------------------------------------

export class GameSim implements IGameSim {
  tick = 0;
  readonly map: MapDef;
  readonly world: CollisionWorld;
  rosterVersion = 0;
  finished = false;
  nextMapId = '';

  private readonly opts: SimOptions;
  private readonly rng: Rng;
  private readonly players: SimPlayer[] = [];
  private readonly byId: (SimPlayer | undefined)[] = [];
  private nextPlayerId = 1;
  private ents: Ent[] = [];
  private nextEntId = 1;
  private readonly pickups: PickupState[] = [];
  private events: GameEvent[] = [];

  private phase: MatchPhase;
  /** Ticks left in the current phase. */
  private phaseT: number;
  private readonly matchTicks: number;
  private liveTicks = 0;
  private firstBlood = false;
  private endRequested = false;
  private podium: number[] = [];
  private winnerId = -1;
  private voteOptions: string[] = [];
  private readonly mapGravity: number;

  // scratch (no per-tick allocations)
  private readonly sEye: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly sDir: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly sA: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly sB: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly sC: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly sN: Vec3 = { x: 0, y: 0, z: 0 };
  private hitHead = false;
  private readonly hvP: SimPlayer[] = [];
  private readonly hvDmg: number[] = [];
  private readonly hvHeadDmg: number[] = [];
  private readonly hvX: number[] = [];
  private readonly hvY: number[] = [];
  private readonly hvZ: number[] = [];
  private readonly hvDist: number[] = [];
  private hvN = 0;
  private readonly spawnScore: number[] = [];
  private readonly spawnBest: number[] = [-1, -1, -1];

  constructor(opts: SimOptions) {
    this.opts = opts;
    this.map = opts.map;
    this.world = buildCollisionWorld(opts.map);
    this.rng = new Rng(opts.seed);
    this.mapGravity = opts.map.theme.gravity > 0 ? opts.map.theme.gravity : 1;
    this.matchTicks = Math.max(1, secToTicks(opts.matchS));
    for (let i = 0; i < this.map.pickups.length; i++) {
      const delay = secToTicks(this.map.pickups[i].initialDelayS ?? 0);
      this.pickups.push({ active: delay <= 0, t: delay > 0 ? delay : 0 });
    }
    if (opts.noWarmup) {
      this.phase = 'live';
      this.phaseT = this.matchTicks;
      this.events.push({ t: 'phase', phase: 'live', mapId: this.map.id });
      this.events.push({ t: 'announce', key: 'fight', by: -1 });
    } else {
      this.phase = 'warmup';
      this.phaseT = secToTicks(WARMUP_SECONDS);
      this.events.push({ t: 'phase', phase: 'warmup', mapId: this.map.id });
    }
  }

  // -------------------------------------------------------------------------
  // Players
  // -------------------------------------------------------------------------

  addPlayer(info: AddPlayerInfo): number {
    const classId: ClassId = isClassId(info.classId) ? info.classId : 'psotka';
    const id = this.nextPlayerId++;
    const p = new SimPlayer(id, info, classId);
    p.name = cleanText(info.name, NAME_MAX_LEN) || `Kot ${id}`;
    p.level = Number.isFinite(info.level) ? Math.max(1, Math.floor(info.level)) : 1;
    p.cosmetics = { hat: info.cosmetics.hat, skin: info.cosmetics.skin, title: info.cosmetics.title };
    this.players.push(p);
    this.byId[id] = p;
    this.rosterVersion++;
    this.events.push({ t: 'join', id, name: p.name, bot: p.bot });
    this.spawn(p);
    return id;
  }

  removePlayer(id: number): void {
    const p = this.byId[id];
    if (!p) return;
    const idx = this.players.indexOf(p);
    if (idx >= 0) this.players.splice(idx, 1);
    this.byId[id] = undefined;
    p.alive = false;
    for (let i = 0; i < this.ents.length; i++) if (this.ents[i].owner === id) this.ents[i].dead = true;
    this.compactEnts();
    this.rosterVersion++;
    this.events.push({ t: 'leave', id, name: p.name });
  }

  setClass(id: number, classId: ClassId): void {
    const p = this.byId[id];
    if (!p || !isClassId(classId)) return;
    p.nextClass = classId;
    if (p.core.classId !== classId && this.onStartingLine(p)) {
      this.swapInPlace(p);
      this.rosterVersion++;
    }
  }

  setKits(id: number, kits: Kits): void {
    const p = this.byId[id];
    if (!p || !kits) return;
    p.kits = kits;
    const [primary, sidearm] = CLASSES[p.core.classId].loadout;
    const fits = (kits[primary] ?? '') === p.core.kits?.[SLOT.PRIMARY] && (kits[sidearm] ?? '') === p.core.kits?.[SLOT.SIDEARM];
    if (!fits && this.onStartingLine(p)) this.swapInPlace(p);
  }

  /** Warmup, or fresh from a respawn without having touched anything: the cat may still be swapped in place. */
  private onStartingLine(p: SimPlayer): boolean {
    return p.alive && (this.phase === 'warmup' || (this.phase === 'live' && p.untouched));
  }

  private swapInPlace(p: SimPlayer): void {
    const c = p.core;
    const x = c.pos.x;
    const y = c.pos.y;
    const z = c.pos.z;
    const yaw = c.yaw;
    const pitch = c.pitch;
    resetPlayerCore(c, p.nextClass, p.kits);
    c.pos.x = x;
    c.pos.y = y;
    c.pos.z = z;
    c.yaw = yaw;
    c.pitch = pitch;
    c.frozen = this.phase !== 'live';
    c.lastButtons = p.cmd.buttons;
    p.hp = CLASSES[p.nextClass].hp;
    p.armor = CLASSES[p.nextClass].armor;
  }

  setCosmetics(id: number, cosmetics: Cosmetics): void {
    const p = this.byId[id];
    if (!p || !cosmetics) return;
    p.cosmetics = { hat: cosmetics.hat, skin: cosmetics.skin, title: cosmetics.title };
    this.rosterVersion++;
  }

  setPing(id: number, ms: number): void {
    const p = this.byId[id];
    if (!p || !Number.isFinite(ms)) return;
    p.ping = clamp(Math.round(ms), 0, 9999);
    if (Math.abs(p.ping - p.pingRoster) >= PING_ROSTER_STEP) {
      p.pingRoster = p.ping;
      this.rosterVersion++;
    }
  }

  setInput(id: number, cmd: InputCmd): void {
    const p = this.byId[id];
    if (!p) return;
    const c = p.cmd;
    c.seq = cmd.seq | 0;
    c.moveX = cmd.moveX >= -1 && cmd.moveX <= 1 ? cmd.moveX : cmd.moveX > 1 ? 1 : cmd.moveX < -1 ? -1 : 0;
    c.moveZ = cmd.moveZ >= -1 && cmd.moveZ <= 1 ? cmd.moveZ : cmd.moveZ > 1 ? 1 : cmd.moveZ < -1 ? -1 : 0;
    c.yaw = Number.isFinite(cmd.yaw) ? cmd.yaw : c.yaw;
    c.pitch = Number.isFinite(cmd.pitch) ? clamp(cmd.pitch, -PITCH_LIMIT, PITCH_LIMIT) : c.pitch;
    c.buttons = cmd.buttons | 0;
    c.weapon = cmd.weapon | 0;
    c.emote = typeof cmd.emote === 'string' && emoteTicks(cmd.emote) > 0 ? cmd.emote : '';
    c.viewTick = Number.isFinite(cmd.viewTick) ? cmd.viewTick : -1;
    p.fresh = true;
  }

  getPlayer(id: number): SimPlayerView | undefined {
    return this.byId[id];
  }

  /** Live list of players in id order. Do not mutate. */
  getPlayers(): SimPlayerView[] {
    return this.players;
  }

  // -------------------------------------------------------------------------
  // Test / tooling helpers
  // -------------------------------------------------------------------------

  /** Mutable player record (tests and tools only). */
  debugPlayer(id: number): SimPlayer {
    const p = this.byId[id];
    if (!p) throw new Error(`no player ${id}`);
    return p;
  }

  /** Puts a player somewhere, standing still, without spawn protection (tests and tools only). */
  debugTeleport(id: number, pos: Vec3 | V3, yaw = 0, pitch = 0): void {
    const p = this.debugPlayer(id);
    const c = p.core;
    if (Array.isArray(pos)) {
      c.pos.x = pos[0];
      c.pos.y = pos[1];
      c.pos.z = pos[2];
    } else {
      c.pos.x = pos.x;
      c.pos.y = pos.y;
      c.pos.z = pos.z;
    }
    c.vel.x = 0;
    c.vel.y = 0;
    c.vel.z = 0;
    c.yaw = yaw;
    c.pitch = pitch;
    c.onGround = true;
    p.cmd.yaw = yaw;
    p.cmd.pitch = pitch;
    p.spawnProtT = 0;
  }

  /** Number of live entities of a kind (tests and tools only). */
  debugCountEnts(kind: EntityKind): number {
    let n = 0;
    for (let i = 0; i < this.ents.length; i++) if (!this.ents[i].dead && this.ents[i].delay <= 0 && this.ents[i].k === kind) n++;
    return n;
  }

  // -------------------------------------------------------------------------
  // Step
  // -------------------------------------------------------------------------

  step(): void {
    if (this.finished) return;
    this.tick++;
    const live = this.phase === 'live';
    const players = this.players;

    for (let i = 0; i < players.length; i++) this.stepOnePlayer(players[i], live);

    // lag compensation history: state after movement of this tick
    const hi = this.tick % HIST;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      p.hx[hi] = p.core.pos.x;
      p.hy[hi] = p.core.pos.y;
      p.hz[hi] = p.core.pos.z;
      p.hc[hi] = p.core.crouch;
      p.ha[hi] = p.alive ? 1 : 0;
      p.ht[hi] = this.tick;
    }

    if (live) {
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        const fires = p.out.fires;
        for (let j = 0; j < fires.length; j++) this.resolveFire(p, fires[j]);
      }
    }

    this.stepEntities(live);

    if (live) {
      this.stepPickups();
      this.stepEnvironment();
    }
    this.updateMarks();
    this.stepPhase();
  }

  drainEvents(): GameEvent[] {
    const ev = this.events;
    this.events = [];
    return ev;
  }

  private stepOnePlayer(p: SimPlayer, live: boolean): void {
    const core = p.core;
    const out = p.out;
    resetStepOutput(out);
    if (!p.alive) {
      if (p.respawnT > 0) p.respawnT--;
      if (p.respawnT <= 0) this.spawn(p);
      return;
    }

    if (live) {
      if (p.cmd.moveX !== 0 || p.cmd.moveZ !== 0 || p.cmd.buttons !== 0) p.untouched = false;
      if (p.spawnProtT > 0) p.spawnProtT--;
      if (p.dance67T > 0) p.dance67T--;
      if (p.poopedT > 0) p.poopedT--;
      if (p.stinkImmuneT > 0) p.stinkImmuneT--;
      if (p.zoomiesT > 0 && --p.zoomiesT === 0) this.events.push({ t: 'powerup', by: p.id, kind: 'zoomies', on: false });
      if (p.mode67T > 0 && --p.mode67T === 0) this.events.push({ t: 'powerup', by: p.id, kind: 'mode67', on: false });
      if (p.chonkT > 0 && --p.chonkT === 0) this.events.push({ t: 'powerup', by: p.id, kind: 'chonk', on: false });
    }

    // modifiers from class + state
    const cls = CLASSES[core.classId];
    const abilityId = cls.ability.id;
    const abilityOn = core.abilityT > 0;
    let speed = cls.speed;
    if (p.zoomiesT > 0) speed *= ZOOMIES_SPEED_MUL;
    if (abilityOn && abilityId === 'zoomies') speed *= ZOOMIES_ABILITY_SPEED;
    if (p.inStink && p.stinkImmuneT === 0) speed *= STINK_SLOW_MUL;
    if (p.chonkT > 0) speed *= CHONK_SPEED_MUL;
    if (abilityOn && abilityId === 'box') speed *= BOX_SPEED_MUL;
    core.speedMul = speed;
    core.jumpMul = cls.jumpMul;
    core.gravMul = 1;
    core.maxJumps = cls.maxJumps + (abilityOn && abilityId === 'zoomies' ? 1 : 0);
    core.fireRateMul = p.zoomiesT > 0 ? ZOOMIES_FIRERATE_MUL : 1;
    core.frozen = !live;

    // input: a missing command repeats the previous one without its edge-triggered parts
    const cmd = p.cmd;
    if (!p.fresh) {
      cmd.emote = '';
      if (cmd.viewTick >= 0) cmd.viewTick += 1;
    }
    p.fresh = false;

    const px = core.pos.x;
    const py = core.pos.y;
    const pz = core.pos.z;
    stepPlayer(core, cmd, this.world, out);

    const ev = this.events;
    if (out.jumped > 0) ev.push({ t: 'jump', by: p.id, n: out.jumped });
    if (out.landed > LAND_EVENT_SPEED && core.classId !== 'zmyk') ev.push({ t: 'land', by: p.id, speed: r2(out.landed) });
    if (out.reloadStarted) {
      const w = core.weapons[core.weapon];
      if (w) ev.push({ t: 'reload', by: p.id, w });
    }
    if (out.switched) {
      const w = core.weapons[core.switchTo >= 0 ? core.switchTo : core.weapon];
      if (w) ev.push({ t: 'switch', by: p.id, w });
    }
    if (out.dryFire) ev.push({ t: 'dry', by: p.id });
    if (out.emoteStarted) ev.push({ t: 'emote', by: p.id, id: out.emoteStarted });
    if (out.jumpPad >= 0) ev.push({ t: 'jumppad', by: p.id, idx: out.jumpPad });
    if (out.teleporter >= 0) ev.push({ t: 'teleport', by: p.id, from: [r2(px), r2(py), r2(pz)], to: toV3r(core.pos) });
    if (out.fires.length > 0) {
      p.spawnProtT = 0;
      if (abilityOn && abilityId === 'box') core.abilityT = 0; // shooting ends the disguise
    }
    if (out.abilityUsed) this.useAbility(p, abilityId);
  }

  // -------------------------------------------------------------------------
  // Spawning
  // -------------------------------------------------------------------------

  private spawn(p: SimPlayer): void {
    const core = p.core;
    if (core.classId !== p.nextClass) this.rosterVersion++;
    resetPlayerCore(core, p.nextClass, p.kits);
    const cls = CLASSES[core.classId];

    const spawns = this.map.spawns;
    if (spawns.length > 0) {
      const idx = this.pickSpawn(p);
      const s = spawns[idx];
      core.pos.x = s.pos[0];
      core.pos.y = s.pos[1];
      core.pos.z = s.pos[2];
      core.yaw = s.yaw;
    }
    core.frozen = this.phase !== 'live';
    core.lastButtons = p.cmd.buttons;
    p.cmd.yaw = core.yaw;
    p.cmd.pitch = 0;
    p.cmd.emote = '';
    p.hp = cls.hp;
    p.armor = cls.armor;
    p.alive = true;
    p.untouched = true;
    p.respawnT = 0;
    p.spawnProtT = SPAWN_PROT_TICKS;
    p.dance67T = 0;
    p.zoomiesT = 0;
    p.mode67T = 0;
    p.chonkT = 0;
    p.poopedT = 0;
    p.stinkImmuneT = 0;
    p.inStink = false;
    p.marked = false;
    p.killerId = -1;
    p.lastAttackerId = -1;
    p.lastAttackTick = NEVER;
    p.lastDamageTick = NEVER;
    p.hazardAcc = 0;
    this.events.push({ t: 'spawn', id: p.id, pos: toV3r(core.pos) });
  }

  /** Spawn point that maximises the distance to the nearest living enemy (random among the best 3). */
  private pickSpawn(p: SimPlayer): number {
    const spawns = this.map.spawns;
    const players = this.players;
    const score = this.spawnScore;
    let anyEnemy = false;
    for (let i = 0; i < spawns.length; i++) {
      const s = spawns[i].pos;
      let best = Infinity;
      for (let j = 0; j < players.length; j++) {
        const o = players[j];
        if (o === p || !o.alive) continue;
        anyEnemy = true;
        const dx = o.core.pos.x - s[0];
        const dy = o.core.pos.y - s[1];
        const dz = o.core.pos.z - s[2];
        const d = dx * dx + dy * dy + dz * dz;
        if (d < best) best = d;
      }
      score[i] = best;
    }
    if (!anyEnemy) return this.rng.int(spawns.length);
    const top = this.spawnBest;
    top[0] = top[1] = top[2] = -1;
    let n = 0;
    for (let k = 0; k < 3 && k < spawns.length; k++) {
      let bi = -1;
      for (let i = 0; i < spawns.length; i++) {
        if (i === top[0] || i === top[1] || i === top[2]) continue;
        if (bi < 0 || score[i] > score[bi]) bi = i;
      }
      if (bi < 0) break;
      top[k] = bi;
      n++;
    }
    return top[this.rng.int(n)];
  }

  // -------------------------------------------------------------------------
  // Lag compensation + hit tests
  // -------------------------------------------------------------------------

  /** Writes the position `t` had at (fractional) tick `viewTick` into t.rx/ry/rz/rc. viewTick < 0 = now. */
  private rewind(t: SimPlayer, viewTick: number): void {
    const c = t.core;
    t.rx = c.pos.x;
    t.ry = c.pos.y;
    t.rz = c.pos.z;
    t.rc = c.crouch;
    if (!(viewTick >= 0)) return;
    const oldest = this.tick - HIST + 1;
    let vt = viewTick;
    if (vt >= this.tick) return;
    if (vt < oldest) vt = oldest;
    if (vt < 0) return;
    const t0 = Math.floor(vt);
    const f = vt - t0;
    const i0 = t0 % HIST;
    if (t.ht[i0] !== t0 || t.ha[i0] === 0) return;
    const x0 = t.hx[i0];
    const y0 = t.hy[i0];
    const z0 = t.hz[i0];
    const c0 = t.hc[i0];
    const t1 = t0 + 1;
    const i1 = t1 % HIST;
    if (f > 0 && t1 <= this.tick && t.ht[i1] === t1 && t.ha[i1] === 1) {
      const dx = t.hx[i1] - x0;
      const dy = t.hy[i1] - y0;
      const dz = t.hz[i1] - z0;
      if (dx * dx + dy * dy + dz * dz < 9) {
        t.rx = x0 + dx * f;
        t.ry = y0 + dy * f;
        t.rz = z0 + dz * f;
        t.rc = c0 + (t.hc[i1] - c0) * f;
        return;
      }
      if (f >= 0.5) {
        // teleported between the two samples: do not interpolate through the map
        t.rx = t.hx[i1];
        t.ry = t.hy[i1];
        t.rz = t.hz[i1];
        t.rc = t.hc[i1];
        return;
      }
    }
    t.rx = x0;
    t.ry = y0;
    t.rz = z0;
    t.rc = c0;
  }

  private rewindOthers(shooter: SimPlayer, viewTick: number): void {
    const players = this.players;
    for (let i = 0; i < players.length; i++) {
      const t = players[i];
      if (t !== shooter && t.alive) this.rewind(t, viewTick);
    }
  }

  /**
   * Ray vs the hitboxes (head sphere + body capsule) of `t` at t.rx/ry/rz. `grow` inflates them
   * (projectile radius). Returns the distance or Infinity and sets this.hitHead.
   */
  private rayPlayer(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, t: SimPlayer, grow: number): number {
    const s = t.scale;
    const lx = ox - t.rx;
    const lz = oz - t.rz;
    // cheap reject: closest approach to the vertical axis must be within the fattest radius
    const headY = t.ry + (HEAD_CENTER_Y + (HEAD_CENTER_CROUCH_Y - HEAD_CENTER_Y) * t.rc) * s;
    const tHead = raySphere(lx, oy - headY, lz, dx, dy, dz, HEAD_RADIUS * s + grow);
    const y0 = t.ry + BODY_Y0 * s;
    const y1 = t.ry + BODY_Y1 * (1 - BODY_CROUCH_SHRINK * t.rc) * s;
    const tBody = rayCapsuleY(lx, oy, lz, dx, dy, dz, y0, y1, BODY_RADIUS * s + grow);
    if (tHead <= tBody + HEAD_PRIORITY * s) {
      this.hitHead = tHead < Infinity;
      return tHead;
    }
    this.hitHead = false;
    return tBody;
  }

  // -------------------------------------------------------------------------
  // Shots
  // -------------------------------------------------------------------------

  private resolveFire(p: SimPlayer, fi: FireIntent): void {
    const def = tunedWeapon(fi.weapon, p.core.kits?.[fi.slot]);
    if (!def) return;
    switch (def.kind) {
      case 'hitscan':
        this.rewindOthers(p, p.cmd.viewTick);
        this.fireHitscan(p, fi, def);
        break;
      case 'melee':
        this.rewindOthers(p, p.cmd.viewTick);
        this.fireMelee(p, fi, def);
        break;
      case 'projectile':
        this.events.push({ t: 'shot', by: p.id, w: def.id, o: toV3r(fi.origin), e: [], seq: fi.seq });
        for (let i = 0; i < fi.dirs.length; i++) this.spawnProjectile(p, def, fi.origin, fi.dirs[i], false);
        break;
      case 'throw':
        this.events.push({ t: 'shot', by: p.id, w: def.id, o: toV3r(fi.origin), e: [], seq: fi.seq });
        this.spawnProjectile(p, def, fi.origin, fi.dirs[0], true);
        break;
      case 'mine':
        this.events.push({ t: 'shot', by: p.id, w: def.id, o: toV3r(fi.origin), e: [], seq: fi.seq });
        this.placeMine(p);
        break;
    }
  }

  private addVictim(t: SimPlayer, dmg: number, head: boolean, x: number, y: number, z: number, dist: number): void {
    for (let i = 0; i < this.hvN; i++) {
      if (this.hvP[i] === t) {
        this.hvDmg[i] += dmg;
        if (head) this.hvHeadDmg[i] += dmg;
        return;
      }
    }
    const i = this.hvN++;
    this.hvP[i] = t;
    this.hvDmg[i] = dmg;
    this.hvHeadDmg[i] = head ? dmg : 0;
    this.hvX[i] = x;
    this.hvY[i] = y;
    this.hvZ[i] = z;
    this.hvDist[i] = dist;
  }

  private fireHitscan(p: SimPlayer, fi: FireIntent, def: WeaponDef): void {
    const o = fi.origin;
    const players = this.players;
    const ends: V3[] = [];
    this.events.push({ t: 'shot', by: p.id, w: def.id, o: toV3r(o), e: ends, seq: fi.seq });
    this.hvN = 0;
    let impacts = 0;
    let burstX = 0;
    let burstY = 0;
    let burstZ = 0;
    let burst = false;

    for (let k = 0; k < fi.dirs.length; k++) {
      const d = fi.dirs[k];
      const wall = this.world.raycast(o, d, def.range);
      let wallT = def.range;
      let hasWall = false;
      if (wall) {
        wallT = wall.t;
        hasWall = true;
        this.sA.x = wall.point.x;
        this.sA.y = wall.point.y;
        this.sA.z = wall.point.z;
        this.sN.x = wall.normal.x;
        this.sN.y = wall.normal.y;
        this.sN.z = wall.normal.z;
      }
      let endT = wallT;
      let hitPlayer = false;
      if (def.penetrate) {
        for (let i = 0; i < players.length; i++) {
          const t = players[i];
          if (t === p || !t.alive) continue;
          const tt = this.rayPlayer(o.x, o.y, o.z, d.x, d.y, d.z, t, 0);
          if (tt < wallT) {
            const head = this.hitHead;
            this.addVictim(t, def.damage * damageFalloff(def, tt) * (head ? def.headMul : 1), head, o.x + d.x * tt, o.y + d.y * tt, o.z + d.z * tt, tt);
          }
        }
      } else {
        let best: SimPlayer | null = null;
        let bestT = wallT;
        let bestHead = false;
        for (let i = 0; i < players.length; i++) {
          const t = players[i];
          if (t === p || !t.alive) continue;
          const tt = this.rayPlayer(o.x, o.y, o.z, d.x, d.y, d.z, t, 0);
          if (tt < bestT) {
            bestT = tt;
            best = t;
            bestHead = this.hitHead;
          }
        }
        if (best) {
          hitPlayer = true;
          endT = bestT;
          this.addVictim(best, def.damage * damageFalloff(def, bestT) * (bestHead ? def.headMul : 1), bestHead, o.x + d.x * bestT, o.y + d.y * bestT, o.z + d.z * bestT, bestT);
        }
      }
      ends.push([r2(o.x + d.x * endT), r2(o.y + d.y * endT), r2(o.z + d.z * endT)]);
      if (hasWall && !hitPlayer) {
        if (impacts < 3) {
          impacts++;
          this.events.push({ t: 'impact', w: def.id, pos: toV3r(this.sA), n: [r2(this.sN.x), r2(this.sN.y), r2(this.sN.z)] });
        }
        if (def.penetrate && !burst) {
          burst = true;
          burstX = this.sA.x + this.sN.x * 0.15;
          burstY = this.sA.y + this.sN.y * 0.15;
          burstZ = this.sA.z + this.sN.z * 0.15;
        }
      }
      this.shootMines(p, o, d, endT);
    }

    for (let i = 0; i < this.hvN; i++) {
      const t = this.hvP[i];
      const head = this.hvHeadDmg[i] * 2 >= this.hvDmg[i] && this.hvHeadDmg[i] > 0;
      const flags = this.hvDist[i] > LONGSHOT_DIST ? KF.LONGSHOT : 0;
      this.applyDamage(t, p, this.hvDmg[i], def.armorPen, def.id, flags, head, this.hvX[i], this.hvY[i], this.hvZ[i], this.hvDist[i]);
    }
    this.hvN = 0;

    if (burst) {
      this.sC.x = burstX;
      this.sC.y = burstY;
      this.sC.z = burstZ;
      this.explode('rainbow', this.sC, RAINBOW_BURST_RADIUS, RAINBOW_BURST_DAMAGE, RAINBOW_BURST_KNOCKBACK, 0.5, 1, p.id, def.id, 0, false);
    }
  }

  /** Mines near the pellet segment get shot and go off on the next tick (credited to the shooter). */
  private shootMines(p: SimPlayer, o: Vec3, d: Vec3, len: number): void {
    const ents = this.ents;
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i];
      if (e.k !== 'mine' || e.dead || e.det >= 0) continue;
      const mx = e.pos.x - o.x;
      const my = e.pos.y + 0.12 - o.y;
      const mz = e.pos.z - o.z;
      const t = clamp(mx * d.x + my * d.y + mz * d.z, 0, len);
      const cx = mx - d.x * t;
      const cy = my - d.y * t;
      const cz = mz - d.z * t;
      if (cx * cx + cy * cy + cz * cz < MINE_SHOOT_RADIUS * MINE_SHOOT_RADIUS) {
        e.det = 1;
        e.detBy = p.id;
      }
    }
  }

  private fireMelee(p: SimPlayer, fi: FireIntent, def: WeaponDef): void {
    const o = fi.origin;
    const d = fi.dirs[0];
    const players = this.players;
    let best: SimPlayer | null = null;
    let bestD = Infinity;
    let bx = 0;
    let by = 0;
    let bz = 0;
    for (let i = 0; i < players.length; i++) {
      const t = players[i];
      if (t === p || !t.alive) continue;
      const s = t.scale;
      const ty = clamp(o.y, t.ry + 0.2 * s, t.ry + 1.3 * s);
      const vx = t.rx - o.x;
      const vy = ty - o.y;
      const vz = t.rz - o.z;
      const dist = Math.hypot(vx, vy, vz);
      if (dist > def.range || dist >= bestD) continue;
      if (dist > 1e-4 && (vx * d.x + vy * d.y + vz * d.z) / dist < MELEE_CONE_COS) continue;
      this.sB.x = t.rx;
      this.sB.y = ty;
      this.sB.z = t.rz;
      if (!this.world.lineOfSight(o, this.sB)) continue;
      best = t;
      bestD = dist;
      bx = t.rx;
      by = ty;
      bz = t.rz;
    }
    if (!best) {
      const wall = this.world.raycast(o, d, def.range);
      const len = wall ? wall.t : def.range;
      this.events.push({ t: 'shot', by: p.id, w: def.id, o: toV3r(o), e: [[r2(o.x + d.x * len), r2(o.y + d.y * len), r2(o.z + d.z * len)]], seq: fi.seq });
      if (wall) this.events.push({ t: 'impact', w: def.id, pos: toV3r(wall.point), n: [r2(wall.normal.x), r2(wall.normal.y), r2(wall.normal.z)] });
      return;
    }
    this.events.push({ t: 'shot', by: p.id, w: def.id, o: toV3r(o), e: [[r2(bx), r2(by), r2(bz)]], seq: fi.seq });
    // backstab: the attacker stands behind the victim
    const vyaw = best.core.yaw;
    const fx = -Math.sin(vyaw);
    const fz = -Math.cos(vyaw);
    let ax = p.core.pos.x - bx;
    let az = p.core.pos.z - bz;
    const al = Math.hypot(ax, az);
    let backstab = false;
    if (al > 1e-4) {
      ax /= al;
      az /= al;
      backstab = fx * ax + fz * az < BACKSTAB_DOT;
    }
    let dmg = def.damage;
    let flags = 0;
    if (backstab) {
      flags = KF.BACKSTAB;
      dmg *= BACKSTAB_MUL;
      if (p.core.classId === 'cien') dmg = 100000; // instant heart attack
    }
    this.applyDamage(best, p, dmg, def.armorPen, def.id, flags, false, bx, by, bz, bestD);
  }

  // -------------------------------------------------------------------------
  // Damage + kills
  // -------------------------------------------------------------------------

  /**
   * Applies damage to `victim` (spawn protection, chonk, armor, mode67 of the attacker) and handles the
   * kill. `attacker` null = the environment. Returns the health actually removed.
   */
  private applyDamage(victim: SimPlayer, attacker: SimPlayer | null, raw: number, armorPen: number, cause: KillCause, kflags: number, head: boolean, x: number, y: number, z: number, dist: number): number {
    if (!victim.alive || this.phase !== 'live' || victim.spawnProtT > 0 || !(raw > 0)) return 0;
    let dmg = raw;
    const foreign = attacker !== null && attacker !== victim;
    if (foreign && attacker.mode67T > 0) dmg *= MODE67_DAMAGE_MUL;
    if (foreign && attacker.bot && !victim.bot) dmg *= attacker.harm;
    if (victim.chonkT > 0) dmg *= CHONK_DAMAGE_TAKEN_MUL;
    let absorbed = 0;
    if (victim.armor > 0 && armorPen < 1) {
      absorbed = dmg * (1 - armorPen) * ARMOR_ABSORB;
      if (absorbed > victim.armor) absorbed = victim.armor;
      victim.armor -= absorbed;
      if (victim.armor < 1e-6) victim.armor = 0;
    }
    const hpDmg = dmg - absorbed;
    const dealt = hpDmg < victim.hp ? hpDmg : victim.hp;
    victim.hp -= hpDmg;
    victim.lastDamageTick = this.tick;
    victim.untouched = false;
    if (foreign) {
      victim.lastAttackerId = attacker.id;
      victim.lastAttackTick = this.tick;
      attacker.damage += dealt;
      if (isGun(cause)) attacker.gunXp[cause] = (attacker.gunXp[cause] ?? 0) + dealt * GUN_XP_DAMAGE;
    }
    this.events.push({
      t: 'hit',
      by: attacker ? attacker.id : victim.id,
      on: victim.id,
      dmg: Math.max(1, Math.round(dealt)),
      head,
      pos: [r2(x), r2(y), r2(z)],
      armor: absorbed > 0,
    });
    if (victim.hp <= 0) this.kill(victim, attacker, cause, kflags | (head ? KF.HEADSHOT : 0), dist);
    return dealt;
  }

  private kill(victim: SimPlayer, attacker: SimPlayer | null, cause: KillCause, flagsIn: number, dist: number): void {
    if (!victim.alive) return;
    let flags = flagsIn;
    let killer = attacker;
    if (!killer && victim.lastAttackerId >= 0 && this.tick - victim.lastAttackTick <= CREDIT_TICKS) {
      // pushed into the void / finished off by the scenery: the last attacker gets the frag
      killer = this.byId[victim.lastAttackerId] ?? null;
    }
    if (killer === victim) killer = null;
    if (victim.streak >= 3) flags |= KF.ENDED_STREAK;
    if (victim.core.emoteT > 0) flags |= KF.WHILE_DANCING;

    const vc = victim.core;
    victim.alive = false;
    victim.hp = 0;
    victim.deaths++;
    victim.streak = 0;
    victim.respawnT = RESPAWN_TICKS;
    victim.dance67T = 0;
    victim.poopedT = 0;
    victim.inStink = false;
    victim.marked = false;
    victim.spawnProtT = 0;
    if (victim.zoomiesT > 0) this.events.push({ t: 'powerup', by: victim.id, kind: 'zoomies', on: false });
    if (victim.mode67T > 0) this.events.push({ t: 'powerup', by: victim.id, kind: 'mode67', on: false });
    if (victim.chonkT > 0) this.events.push({ t: 'powerup', by: victim.id, kind: 'chonk', on: false });
    victim.zoomiesT = 0;
    victim.mode67T = 0;
    victim.chonkT = 0;
    vc.frozen = true;
    vc.emote = '';
    vc.emoteT = 0;
    vc.zoom = false;
    vc.aim = 0;
    vc.sprint = false;
    vc.spin = 0;
    vc.abilityT = 0;
    vc.vel.x = 0;
    vc.vel.y = 0;
    vc.vel.z = 0;

    let streak = 0;
    let multi = 0;
    let true67 = false;
    if (!killer) {
      flags |= KF.SUICIDE;
      flags &= ~(KF.HEADSHOT | KF.LONGSHOT | KF.BACKSTAB);
      victim.kills = victim.kills > 0 ? victim.kills - 1 : 0;
      victim.score = victim.score > POINTS_KILL ? victim.score - POINTS_KILL : 0;
      victim.killerId = -1;
    } else {
      const head = (flags & KF.HEADSHOT) !== 0;
      killer.kills++;
      if (killer.alive) {
        killer.streak++;
        if (killer.streak > killer.bestStreak) killer.bestStreak = killer.streak;
        if (!killer.core.onGround) flags |= KF.AIRBORNE;
      }
      streak = killer.streak;
      if (!this.firstBlood) {
        this.firstBlood = true;
        flags |= KF.FIRST_BLOOD;
      }
      if (killer.nemesisId === victim.id) {
        flags |= KF.REVENGE;
        killer.nemesisId = -1;
      }
      killer.multi = this.tick - killer.lastKillTick <= MULTIKILL_TICKS ? killer.multi + 1 : 1;
      killer.lastKillTick = this.tick;
      multi = killer.multi;
      killer.score += POINTS_KILL + (head ? POINTS_HEADSHOT_BONUS : 0) + Math.round(POINTS_STREAK_BONUS * streak);
      if (head) killer.headshots++;
      if (flags & KF.POOP) killer.poopKills++;
      if (cause === 'sledz' || cause === 'rybomiot' || cause === 'herring_rain') killer.fishKills++;
      if (cause === 'ogorek') killer.meleeKills++;
      if (isGun(cause)) killer.gunXp[cause] = (killer.gunXp[cause] ?? 0) + GUN_XP_KILL + (head ? GUN_XP_HEAD : 0);
      if (killer.alive) {
        const max = killer.maxHp;
        if (killer.hp < max) {
          const heal = KILL_HEAL + (killer.core.classId === 'psotka' ? PSOTKA_KILL_HEAL : 0);
          killer.hp = killer.hp + heal < max ? killer.hp + heal : max;
        }
        if (killer.dance67T < DANCE67_TICKS) killer.dance67T = DANCE67_TICKS;
        if (killer.streak === TRUE67_STREAK) {
          true67 = true;
          flags |= KF.TRUE67;
          killer.true67++;
          killer.score += POINTS_TRUE67;
          if (killer.mode67T < TRUE67_MODE67_TICKS) killer.mode67T = TRUE67_MODE67_TICKS;
          this.events.push({ t: 'powerup', by: killer.id, kind: 'mode67', on: true });
          for (let i = 0; i < this.players.length; i++) {
            const o = this.players[i];
            if (o.alive && o.dance67T < TRUE67_DANCE_TICKS) o.dance67T = TRUE67_DANCE_TICKS;
          }
        }
      }
      victim.killerId = killer.id;
      victim.nemesisId = killer.id;
    }
    this.rosterVersion++;
    this.events.push({
      t: 'kill',
      by: killer ? killer.id : victim.id,
      on: victim.id,
      cause,
      flags,
      streak,
      multi,
      pos: toV3r(vc.pos),
      dist: r2(killer ? dist : 0),
    });
    if (true67 && killer) this.events.push({ t: 'true67', by: killer.id });
    if (killer && killer.kills >= this.opts.fragLimit && this.opts.fragLimit > 0) this.endRequested = true;
  }

  /**
   * Explosion: damage + knockback for every living cat in range, chain-detonates armed mines.
   * `selfMul` < 0 leaves the owner untouched (belly bounce).
   */
  private explode(kind: 'fish' | 'poop' | 'belly' | 'rainbow', c: Vec3, radius: number, damage: number, knock: number, armorPen: number, selfMul: number, ownerId: number, cause: KillCause, kflags: number, poop: boolean): void {
    const cx = c.x;
    const cy = c.y;
    const cz = c.z;
    this.events.push({ t: 'explode', kind, pos: [r2(cx), r2(cy), r2(cz)], r: radius, by: ownerId });
    const owner = this.byId[ownerId] ?? null;
    const live = this.phase === 'live';
    const players = this.players;
    const from = this.sA;
    const to = this.sB;
    for (let i = 0; i < players.length; i++) {
      const t = players[i];
      if (!t.alive) continue;
      const self = t.id === ownerId;
      if (self && selfMul < 0) continue;
      const tc = t.core;
      const s = t.scale;
      const ny = clamp(cy, tc.pos.y + 0.15, tc.pos.y + 1.2 * s);
      const ddx = tc.pos.x - cx;
      const ddy = ny - cy;
      const ddz = tc.pos.z - cz;
      const d = Math.hypot(ddx, ddy, ddz);
      if (d >= radius) continue;
      from.x = cx;
      from.y = cy;
      from.z = cz;
      to.x = tc.pos.x;
      to.y = tc.pos.y + 0.75 * s;
      to.z = tc.pos.z;
      const los = this.world.lineOfSight(from, to);
      const babel = tc.classId === 'babel';
      let dmg = damage * (1 - (0.8 * d) / radius) * (los ? 1 : NO_LOS_DAMAGE_MUL);
      if (self) {
        dmg *= selfMul;
        if (tc.classId === 'rybka') dmg *= RYBKA_SELF_MUL;
      }
      if (babel) dmg *= BABEL_EXPLOSION_MUL;
      if (live && t.spawnProtT === 0 && knock > 0) {
        const kb = knock * (1 - (0.6 * d) / radius) * (babel ? BABEL_KNOCKBACK_MUL : 1) * (los ? 1 : NO_LOS_KNOCKBACK_MUL);
        let kx = to.x - cx;
        let ky = to.y - cy;
        let kz = to.z - cz;
        const kl = Math.hypot(kx, ky, kz);
        if (kl > 1e-3) {
          kx /= kl;
          ky /= kl;
          kz /= kl;
        } else {
          kx = 0;
          ky = 1;
          kz = 0;
        }
        tc.vel.x += kx * kb;
        tc.vel.y += ky * kb + kb * 0.35;
        tc.vel.z += kz * kb;
        if (tc.vel.y > 0.5) tc.onGround = false;
      }
      this.applyDamage(t, owner, dmg, armorPen, cause, kflags, false, to.x, to.y, to.z, d);
      if (poop && t.alive && live) t.poopedT = POOPED_TICKS;
    }
    // chain reaction: armed mines caught in the blast
    const ents = this.ents;
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i];
      if (e.k !== 'mine' || e.dead || e.st !== 1 || e.det >= 0) continue;
      const dx = e.pos.x - cx;
      const dy = e.pos.y - cy;
      const dz = e.pos.z - cz;
      if (dx * dx + dy * dy + dz * dz < radius * radius) {
        e.det = MINE_CHAIN_TICKS;
        e.detBy = ownerId;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Entities
  // -------------------------------------------------------------------------

  private newEnt(k: EntityKind, owner: number, x: number, y: number, z: number): Ent {
    const e: Ent = {
      id: this.nextEntId++,
      k,
      pos: { x, y, z },
      vel: { x: 0, y: 0, z: 0 },
      owner,
      age: 0,
      st: 0,
      delay: 0,
      life: 0,
      w: 'sledz',
      cause: 'sledz',
      radius: 0.2,
      grav: 0,
      bounce: 0,
      splashR: 0,
      splashD: 0,
      knock: 0,
      selfMul: 1,
      direct: 0,
      headMul: 1,
      armorPen: 0.5,
      det: -1,
      detBy: -1,
      dead: false,
    };
    this.ents.push(e);
    return e;
  }

  private spawnProjectile(p: SimPlayer, def: WeaponDef, origin: Vec3, dir: Vec3, thrown: boolean): void {
    const pd = def.projectile;
    if (!pd) return;
    const d = this.sDir;
    if (thrown) {
      const yaw = Math.atan2(-dir.x, -dir.z);
      const pitch = clamp(Math.asin(clamp(dir.y, -1, 1)) + THROW_PITCH_UP, -PITCH_LIMIT, PITCH_LIMIT);
      viewDir(yaw, pitch, d);
    } else {
      d.x = dir.x;
      d.y = dir.y;
      d.z = dir.z;
    }
    // start a little in front of the face, but never on the far side of a wall
    const start = this.sA;
    start.x = origin.x + d.x * 0.35;
    start.y = origin.y + d.y * 0.35 - 0.08;
    start.z = origin.z + d.z * 0.35;
    const blocked = this.world.sweepSphere(origin, start, pd.radius);
    const e = blocked ? this.newEnt(pd.ent, p.id, blocked.point.x, blocked.point.y, blocked.point.z) : this.newEnt(pd.ent, p.id, start.x, start.y, start.z);
    e.vel.x = d.x * pd.speed;
    e.vel.y = d.y * pd.speed;
    e.vel.z = d.z * pd.speed;
    if (thrown) {
      e.vel.x += p.core.vel.x * THROW_INHERIT_VEL;
      e.vel.y += p.core.vel.y * THROW_INHERIT_VEL;
      e.vel.z += p.core.vel.z * THROW_INHERIT_VEL;
    }
    e.w = def.id;
    e.cause = def.id;
    e.radius = pd.radius;
    e.grav = pd.gravity;
    e.bounce = pd.bounce;
    e.splashR = pd.splashRadius;
    e.splashD = pd.splashDamage;
    e.knock = pd.knockback;
    e.selfMul = pd.selfDamageMul;
    e.direct = def.damage;
    e.headMul = def.headMul;
    e.armorPen = def.armorPen;
    e.life = pd.fuseS > 0 ? secToTicks(pd.fuseS) : PROJECTILE_MAX_TICKS;
  }

  private placeMine(p: SimPlayer): void {
    const pos = p.core.pos;
    const g = this.world.groundHeight(pos.x, pos.z, pos.y + 0.3);
    const y = g !== null && pos.y - g < 1.5 ? g : pos.y;
    // at most MINE_MAX_PER_PLAYER per owner: the oldest one quietly disappears
    let count = 0;
    let oldest: Ent | null = null;
    for (let i = 0; i < this.ents.length; i++) {
      const e = this.ents[i];
      if (e.k !== 'mine' || e.dead || e.owner !== p.id) continue;
      count++;
      if (!oldest || e.id < oldest.id) oldest = e;
    }
    if (count >= MINE_MAX_PER_PLAYER && oldest) oldest.dead = true;
    const e = this.newEnt('mine', p.id, pos.x, y, pos.z);
    e.w = 'kupa';
    e.cause = 'kupa';
    e.armorPen = WEAPONS.kupa.armorPen;
  }

  private detonateMine(e: Ent, byId: number): void {
    e.dead = true;
    const c = this.sC;
    c.x = e.pos.x;
    c.y = e.pos.y + 0.15;
    c.z = e.pos.z;
    const sx = e.pos.x;
    const sy = e.pos.y;
    const sz = e.pos.z;
    this.explode('poop', c, MINE_SPLASH_RADIUS, MINE_DAMAGE, MINE_KNOCKBACK, e.armorPen, MINE_SELF_MUL, byId, 'kupa', KF.POOP, true);
    const stink = this.newEnt('stink', byId, sx, sy, sz);
    stink.life = STINK_TICKS;
  }

  private explodeFish(e: Ent): void {
    e.dead = true;
    const c = this.sC;
    c.x = e.pos.x;
    c.y = e.pos.y;
    c.z = e.pos.z;
    this.explode('fish', c, e.splashR, e.splashD, e.knock, e.armorPen, e.selfMul, e.owner, e.cause, 0, false);
  }

  private stepEntities(live: boolean): void {
    const players = this.players;
    for (let i = 0; i < players.length; i++) players[i].inStink = false;
    const ents = this.ents;
    // entities spawned during this loop (stink clouds, chain reactions) are stepped from the next tick on
    const n = ents.length;
    for (let i = 0; i < n; i++) {
      const e = ents[i];
      if (e.dead) continue;
      if (e.delay > 0) {
        e.delay--;
        continue;
      }
      e.age++;
      switch (e.k) {
        case 'mine':
          this.stepMine(e, live);
          break;
        case 'stink':
          if (e.age >= e.life) e.dead = true;
          else this.stepStink(e);
          break;
        case 'bowl':
          if (e.age >= e.life) e.dead = true;
          else if (live) this.stepBowl(e);
          break;
        default:
          this.stepProjectile(e);
          break;
      }
    }
    this.compactEnts();
  }

  private compactEnts(): void {
    const ents = this.ents;
    let w = 0;
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i];
      if (!e.dead) ents[w++] = e;
    }
    ents.length = w;
  }

  private stepMine(e: Ent, live: boolean): void {
    if (e.st === 0 && e.age >= MINE_ARM_TICKS) {
      e.st = 1;
      this.events.push({ t: 'minearm', id: e.id, pos: toV3r(e.pos) });
    }
    if (e.det >= 0) {
      if (e.det > 0) e.det--;
      if (e.det === 0) this.detonateMine(e, e.detBy);
      return;
    }
    if (e.st !== 1 || !live) return;
    const players = this.players;
    for (let i = 0; i < players.length; i++) {
      const t = players[i];
      if (!t.alive || t.id === e.owner || t.spawnProtT > 0) continue;
      const dx = t.core.pos.x - e.pos.x;
      const dz = t.core.pos.z - e.pos.z;
      if (dx * dx + dz * dz > MINE_TRIGGER_RADIUS * MINE_TRIGGER_RADIUS) continue;
      const dy = t.core.pos.y - e.pos.y;
      if (dy > MINE_VERTICAL || dy < -MINE_VERTICAL) continue;
      this.detonateMine(e, e.owner);
      return;
    }
  }

  private stepStink(e: Ent): void {
    const players = this.players;
    for (let i = 0; i < players.length; i++) {
      const t = players[i];
      if (!t.alive) continue;
      const dx = t.core.pos.x - e.pos.x;
      const dy = t.core.pos.y + 0.7 - (e.pos.y + 0.7);
      const dz = t.core.pos.z - e.pos.z;
      if (dx * dx + dy * dy + dz * dz < STINK_RADIUS * STINK_RADIUS) t.inStink = true;
    }
  }

  private stepBowl(e: Ent): void {
    const players = this.players;
    for (let i = 0; i < players.length; i++) {
      const t = players[i];
      if (!t.alive) continue;
      const dx = t.core.pos.x - e.pos.x;
      const dy = t.core.pos.y - e.pos.y;
      const dz = t.core.pos.z - e.pos.z;
      if (dx * dx + dy * dy + dz * dz > BOWL_RADIUS * BOWL_RADIUS) continue;
      const max = t.maxHp;
      if (t.hp < max) t.hp = t.hp + BOWL_HEAL_PER_TICK < max ? t.hp + BOWL_HEAL_PER_TICK : max;
    }
  }

  private stepProjectile(e: Ent): void {
    const pos = e.pos;
    const vel = e.vel;
    vel.y -= GRAVITY * e.grav * this.mapGravity * DT;
    const speed = Math.hypot(vel.x, vel.y, vel.z);
    const next = this.sB;
    next.x = pos.x + vel.x * DT;
    next.y = pos.y + vel.y * DT;
    next.z = pos.z + vel.z * DT;
    let segLen = speed * DT;

    let hasWall = false;
    let wx = 0;
    let wy = 0;
    let wz = 0;
    let nx = 0;
    let ny = 1;
    let nz = 0;
    if (segLen > 1e-6) {
      const wall = this.world.sweepSphere(pos, next, e.radius);
      if (wall) {
        hasWall = true;
        wx = wall.point.x;
        wy = wall.point.y;
        wz = wall.point.z;
        nx = wall.normal.x;
        ny = wall.normal.y;
        nz = wall.normal.z;
        const wl = Math.hypot(wx - pos.x, wy - pos.y, wz - pos.z);
        if (wl < segLen) segLen = wl;
      }
    }

    // direct hit on a cat before the wall?
    if (speed > 1e-6) {
      const dx = vel.x / speed;
      const dy = vel.y / speed;
      const dz = vel.z / speed;
      const players = this.players;
      let best: SimPlayer | null = null;
      let bestT = segLen;
      let bestHead = false;
      for (let i = 0; i < players.length; i++) {
        const t = players[i];
        if (!t.alive) continue;
        if (t.id === e.owner && e.age <= OWNER_IMMUNE_TICKS) continue;
        const tc = t.core;
        // cheap reject before the exact test
        const qx = tc.pos.x - pos.x;
        const qz = tc.pos.z - pos.z;
        const reach = segLen + 1.2 * t.scale;
        if (qx * qx + qz * qz > reach * reach) continue;
        t.rx = tc.pos.x;
        t.ry = tc.pos.y;
        t.rz = tc.pos.z;
        t.rc = tc.crouch;
        const tt = this.rayPlayer(pos.x, pos.y, pos.z, dx, dy, dz, t, e.radius);
        if (tt <= bestT) {
          bestT = tt;
          best = t;
          bestHead = this.hitHead;
        }
      }
      if (best) {
        pos.x += dx * bestT;
        pos.y += dy * bestT;
        pos.z += dz * bestT;
        const owner = this.byId[e.owner] ?? null;
        if (e.k === 'drapak') {
          e.dead = true;
          this.applyDamage(best, owner, e.direct * (bestHead ? e.headMul : 1), e.armorPen, e.cause, 0, bestHead, pos.x, pos.y, pos.z, bestT);
        } else {
          this.applyDamage(best, owner, e.direct, e.armorPen, e.cause, 0, false, pos.x, pos.y, pos.z, bestT);
          this.explodeFish(e);
        }
        return;
      }
    }

    if (hasWall) {
      pos.x = wx + nx * 0.002;
      pos.y = wy + ny * 0.002;
      pos.z = wz + nz * 0.002;
      if (e.k === 'drapak') {
        e.dead = true;
        this.events.push({ t: 'impact', w: e.w, pos: toV3r(pos), n: [r2(nx), r2(ny), r2(nz)] });
        return;
      }
      if (e.bounce <= 0) {
        this.explodeFish(e);
        return;
      }
      const vn = vel.x * nx + vel.y * ny + vel.z * nz;
      if (vn < 0) {
        // split into normal + tangential parts: bounce the first, rub the second
        const tx = vel.x - vn * nx;
        const ty = vel.y - vn * ny;
        const tz = vel.z - vn * nz;
        let back = -vn * e.bounce;
        let rub = 0.8;
        if (ny > 0.6 && back < 1.2) {
          // too slow to hop again: the fish flops and slides to a stop
          back = 0;
          rub = 0.6;
        }
        vel.x = tx * rub + nx * back;
        vel.y = ty * rub + ny * back;
        vel.z = tz * rub + nz * back;
      }
    } else {
      pos.x = next.x;
      pos.y = next.y;
      pos.z = next.z;
    }

    if (e.life > 0 && e.age >= e.life) {
      if (e.k === 'drapak') e.dead = true;
      else this.explodeFish(e);
      return;
    }
    const b = this.map.bounds;
    if (pos.y < this.map.killY - 5 || pos.x < b.min[0] - 5 || pos.x > b.max[0] + 5 || pos.z < b.min[2] - 5 || pos.z > b.max[2] + 5 || pos.y > b.max[1] + 40) e.dead = true;
  }

  // -------------------------------------------------------------------------
  // Abilities
  // -------------------------------------------------------------------------

  private useAbility(p: SimPlayer, id: AbilityId): void {
    const core = p.core;
    this.events.push({ t: 'ability', by: p.id, id, pos: toV3r(core.pos) });
    switch (id) {
      case 'nine_lives': {
        const max = p.maxHp;
        if (p.hp < max) p.hp = p.hp + NINE_LIVES_HEAL < max ? p.hp + NINE_LIVES_HEAL : max;
        p.poopedT = 0;
        p.inStink = false;
        p.stinkImmuneT = STINK_TICKS;
        break;
      }
      case 'belly_bounce': {
        const c = this.sC;
        c.x = core.pos.x;
        c.y = core.pos.y + 0.6;
        c.z = core.pos.z;
        this.explode('belly', c, BELLY_RADIUS, BELLY_DAMAGE, BELLY_KNOCKBACK, 0.5, -1, p.id, 'belly_bounce', 0, false);
        core.vel.y = BELLY_HOP;
        core.onGround = false;
        break;
      }
      case 'herring_rain':
        this.herringRain(p);
        break;
      case 'milk_bowl': {
        const g = this.world.groundHeight(core.pos.x, core.pos.z, core.pos.y + 0.3);
        const y = g !== null && core.pos.y - g < 3 ? g : core.pos.y;
        const e = this.newEnt('bowl', p.id, core.pos.x, y, core.pos.z);
        e.life = secToTicks(CLASSES[core.classId].ability.durationS);
        break;
      }
      case 'zoomies':
      case 'red_dot':
      case 'box':
        // timed abilities: driven by core.abilityT (modifiers, PF flags, selfNet.revealed)
        break;
    }
  }

  private herringRain(p: SimPlayer): void {
    const eye = eyePosition(p.core, this.sEye);
    const dir = viewDir(p.core.yaw, p.core.pitch, this.sDir);
    const hit = this.world.raycast(eye, dir, RAIN_RANGE);
    let tx: number;
    let ty: number;
    let tz: number;
    if (hit) {
      tx = hit.point.x + hit.normal.x * 0.4;
      ty = hit.point.y + hit.normal.y * 0.4;
      tz = hit.point.z + hit.normal.z * 0.4;
    } else {
      tx = eye.x + dir.x * RAIN_RANGE;
      ty = eye.y + dir.y * RAIN_RANGE;
      tz = eye.z + dir.z * RAIN_RANGE;
      const g = this.world.groundHeight(tx, tz, ty);
      if (g !== null) ty = g + 0.3;
    }
    const from = this.sA;
    const to = this.sB;
    for (let i = 0; i < RAIN_COUNT; i++) {
      const ang = this.rng.next() * Math.PI * 2;
      const rad = RAIN_SPREAD * Math.sqrt(this.rng.next());
      from.x = tx;
      from.y = ty + 0.2;
      from.z = tz;
      to.x = tx + Math.cos(ang) * rad;
      to.y = ty + 0.2;
      to.z = tz + Math.sin(ang) * rad;
      if (!this.world.lineOfSight(from, to)) {
        to.x = tx;
        to.z = tz;
      }
      const ceil = this.world.raycast(to, UP, RAIN_HEIGHT);
      const h = ceil ? Math.max(0.3, ceil.t - 0.5) : RAIN_HEIGHT;
      const e = this.newEnt('rainfish', p.id, to.x, to.y + h, to.z);
      e.vel.y = -RAIN_SPEED;
      e.delay = i * RAIN_GAP_TICKS;
      e.life = PROJECTILE_MAX_TICKS;
      e.w = 'sledz';
      e.cause = 'herring_rain';
      e.radius = 0.22;
      e.grav = 0;
      e.bounce = 0;
      e.splashR = RAIN_RADIUS;
      e.splashD = RAIN_DAMAGE;
      e.knock = RAIN_KNOCKBACK;
      e.selfMul = 0.5;
      e.direct = WEAPONS.sledz.damage;
      e.armorPen = WEAPONS.sledz.armorPen;
    }
  }

  // -------------------------------------------------------------------------
  // Pickups, hazards, regeneration
  // -------------------------------------------------------------------------

  private stepPickups(): void {
    const defs = this.map.pickups;
    const players = this.players;
    for (let i = 0; i < defs.length; i++) {
      const st = this.pickups[i];
      if (!st.active) {
        if (--st.t <= 0) {
          st.active = true;
          st.t = 0;
        }
        continue;
      }
      const pos = defs[i].pos;
      for (let j = 0; j < players.length; j++) {
        const p = players[j];
        if (!p.alive) continue;
        const dx = p.core.pos.x - pos[0];
        const dz = p.core.pos.z - pos[2];
        if (dx * dx + dz * dz > PICKUP_RADIUS * PICKUP_RADIUS) continue;
        const dy = p.core.pos.y + 0.6 - pos[1];
        if (dy > PICKUP_VERTICAL || dy < -PICKUP_VERTICAL) continue;
        if (!this.takePickup(p, defs[i].kind)) continue;
        st.active = false;
        st.t = Math.max(1, secToTicks(defs[i].respawnS));
        this.events.push({ t: 'pickup', by: p.id, kind: defs[i].kind, idx: i, pos: [pos[0], pos[1], pos[2]] });
        break;
      }
    }
  }

  private givePowerup(p: SimPlayer, kind: PowerupId): void {
    const ticks = POWERUP_TICKS[kind];
    if (kind === 'zoomies') p.zoomiesT = ticks;
    else if (kind === 'mode67') p.mode67T = Math.max(p.mode67T, ticks);
    else p.chonkT = ticks;
    this.events.push({ t: 'powerup', by: p.id, kind, on: true });
  }

  /** Applies a pickup. Returns false when the cat has no use for it (it stays on the floor). */
  private takePickup(p: SimPlayer, kind: PickupKind): boolean {
    const core = p.core;
    const cls = CLASSES[core.classId];
    switch (kind) {
      case 'milk':
      case 'tuna': {
        if (p.hp >= cls.hp) return false;
        p.hp = Math.min(cls.hp, p.hp + (kind === 'milk' ? 25 : 50));
        return true;
      }
      case 'cream': {
        if (p.hp >= MAX_OVERHEAL) return false;
        p.hp = Math.min(MAX_OVERHEAL, p.hp + 100);
        return true;
      }
      case 'armor': {
        if (p.armor >= MAX_ARMOR) return false;
        p.armor = Math.min(MAX_ARMOR, p.armor + 50);
        return true;
      }
      case 'kibble': {
        let took = false;
        for (let s = SLOT.PRIMARY; s <= SLOT.SIDEARM; s++) {
          const w = core.weapons[s];
          if (!w) continue;
          const full = WEAPONS[w].reserve;
          if (core.reserve[s] < full) {
            core.reserve[s] = full;
            took = true;
          }
        }
        if (core.ammo[SLOT.FISH] < cls.fish + 1) {
          core.ammo[SLOT.FISH]++;
          took = true;
        }
        if (core.ammo[SLOT.MINE] < cls.mines + 1) {
          core.ammo[SLOT.MINE]++;
          took = true;
        }
        return took;
      }
      case 'catnip':
        this.givePowerup(p, 'zoomies');
        return true;
      case 'catnip67':
        this.givePowerup(p, 'mode67');
        return true;
      case 'chonk':
        this.givePowerup(p, 'chonk');
        return true;
      case 'tecza': {
        const clip = WEAPONS.tecza.clip;
        if (core.weapons[SLOT.SUPER] === 'tecza' && core.ammo[SLOT.SUPER] >= clip) return false;
        core.weapons[SLOT.SUPER] = 'tecza';
        core.ammo[SLOT.SUPER] = clip;
        core.reserve[SLOT.SUPER] = 0;
        if (core.weapon !== SLOT.SUPER && core.switchTo !== SLOT.SUPER) {
          beginWeaponSwitch(core, SLOT.SUPER);
          core.weaponLatch = p.cmd.weapon;
          this.events.push({ t: 'switch', by: p.id, w: 'tecza' });
        } else if (core.weapon === SLOT.SUPER && core.switchTo >= 0) {
          // it was on its way out (empty): keep it in the paws
          core.switchTo = -1;
          core.switchT = 0;
          core.weaponLatch = p.cmd.weapon;
        }
        return true;
      }
    }
    return false;
  }

  /** Christmas event: the First Star gives every living cat one present it can use. */
  private firstStar(): void {
    this.events.push({ t: 'announce', key: 'xmas_star', by: -1 });
    const players = this.players;
    // the last cat (by points, somebody has to be ahead) was the best behaved one
    let last: SimPlayer | null = null;
    let top = 0;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (p.score > top) top = p.score;
      if (p.alive && (!last || p.score < last.score || (p.score === last.score && p.deaths > last.deaths))) last = p;
    }
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (!p.alive) continue;
      if (p === last && p.score < top) {
        this.takePickup(p, 'catnip67');
        continue;
      }
      let k = this.rng.int(STAR_PRESENTS.length);
      while (!this.takePickup(p, STAR_PRESENTS[k])) k = (k + 1) % STAR_PRESENTS.length; // catnip is always welcome
    }
  }

  private stepEnvironment(): void {
    const players = this.players;
    const hazards = this.map.hazards;
    const b = this.map.bounds;
    const killY = this.map.killY;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (!p.alive) continue;
      const pos = p.core.pos;

      // the edge of the world
      if (pos.y < killY || pos.x < b.min[0] || pos.x > b.max[0] || pos.y < b.min[1] || pos.y > b.max[1] || pos.z < b.min[2] || pos.z > b.max[2] || !(pos.x === pos.x && pos.y === pos.y && pos.z === pos.z)) {
        this.kill(p, null, 'world', 0, 0);
        continue;
      }

      // hazard zones
      for (let h = 0; h < hazards.length; h++) {
        const hz = hazards[h];
        if (pos.x < hz.min[0] || pos.x > hz.max[0] || pos.z < hz.min[2] || pos.z > hz.max[2] || pos.y > hz.max[1] || pos.y + PLAYER_HEIGHT < hz.min[1]) continue;
        if (p.spawnProtT > 0) continue;
        const dmg = hz.dps * DT;
        p.hp -= dmg;
        p.lastDamageTick = this.tick;
        p.hazardAcc += dmg;
        if (p.hp <= 0 || this.tick - p.hazardEvTick >= HAZARD_EVENT_TICKS) {
          p.hazardEvTick = this.tick;
          this.events.push({ t: 'hit', by: p.id, on: p.id, dmg: Math.max(1, Math.round(p.hazardAcc)), head: false, pos: toV3r(pos), armor: false });
          p.hazardAcc = 0;
        }
        if (p.hp <= 0) {
          this.kill(p, null, 'hazard', 0, 0);
          break;
        }
      }
      if (!p.alive) continue;

      // passives: granny regenerates, overheal melts away
      const max = p.maxHp;
      if (p.hp > max) {
        p.hp = p.hp - OVERHEAL_DECAY_PER_TICK > max ? p.hp - OVERHEAL_DECAY_PER_TICK : max;
      } else if (p.hp < max && p.core.classId === 'babcia' && this.tick - p.lastDamageTick > BABCIA_REGEN_DELAY_TICKS) {
        p.hp = p.hp + BABCIA_REGEN_PER_TICK < max ? p.hp + BABCIA_REGEN_PER_TICK : max;
      }
    }
  }

  /** PF.REVEALED: a living enemy has the red dot ability running. */
  private updateMarks(): void {
    const players = this.players;
    let dots = 0;
    let dotId = -1;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (p.alive && p.core.abilityT > 0 && CLASSES[p.core.classId].ability.id === 'red_dot') {
        dots++;
        dotId = p.id;
      }
    }
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      p.marked = p.alive && (dots > 1 || (dots === 1 && p.id !== dotId));
    }
  }

  // -------------------------------------------------------------------------
  // Match flow
  // -------------------------------------------------------------------------

  private stepPhase(): void {
    switch (this.phase) {
      case 'warmup':
        if (--this.phaseT <= 0) this.startLive();
        break;
      case 'live':
        this.liveTicks++;
        this.phaseT--;
        if (this.phaseT === 60 * TICK_RATE && this.matchTicks > 60 * TICK_RATE) this.events.push({ t: 'announce', key: 'one_minute', by: -1 });
        if (this.phaseT === 10 * TICK_RATE && this.matchTicks > 10 * TICK_RATE) this.events.push({ t: 'announce', key: 'last_ten', by: -1 });
        if (this.opts.xmas && this.liveTicks >= STAR_FIRST_TICKS && (this.liveTicks - STAR_FIRST_TICKS) % STAR_EVERY_TICKS === 0 && this.phaseT > STAR_QUIET_TICKS && !this.endRequested) this.firstStar();
        if (this.phaseT <= 0 || this.endRequested) this.startEnd();
        break;
      case 'end': {
        // the winner keeps doing the SIX SEVEN on the podium
        const w = this.byId[this.winnerId];
        if (w && w.alive && w.core.emoteT === 0) this.startEmote(w, 'sixseven');
        if (--this.phaseT <= 0) this.startVote();
        break;
      }
      case 'vote':
        if (--this.phaseT <= 0) this.finishVote();
        break;
    }
  }

  private startEmote(p: SimPlayer, id: 'sixseven'): void {
    p.core.emote = id;
    p.core.emoteT = emoteTicks(id);
    this.events.push({ t: 'emote', by: p.id, id });
  }

  private startLive(): void {
    this.phase = 'live';
    this.phaseT = this.matchTicks;
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (p.alive) {
        p.spawnProtT = SPAWN_PROT_TICKS;
        p.core.frozen = false;
      }
    }
    this.events.push({ t: 'phase', phase: 'live', mapId: this.map.id });
    this.events.push({ t: 'announce', key: 'fight', by: -1 });
  }

  private standings(): SimPlayer[] {
    return this.players.slice().sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.score - a.score || a.id - b.id);
  }

  private startEnd(): void {
    this.phase = 'end';
    this.phaseT = secToTicks(END_SECONDS);
    this.endRequested = false;
    const order = this.standings();
    this.podium = [];
    for (let i = 0; i < order.length && i < 3; i++) this.podium.push(order[i].id);
    this.winnerId = order.length > 0 ? order[0].id : -1;
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (!p.alive) this.spawn(p); // everybody attends the ceremony
      p.core.frozen = true;
      p.core.zoom = false;
      p.core.aim = 0;
      p.core.sprint = false;
      p.core.spin = 0;
      p.core.emote = '';
      p.core.emoteT = 0;
    }
    this.events.push({ t: 'phase', phase: 'end', mapId: this.map.id });
    const w = this.byId[this.winnerId];
    if (w) this.startEmote(w, 'sixseven');
  }

  private startVote(): void {
    this.phase = 'vote';
    this.phaseT = secToTicks(VOTE_SECONDS);
    const pool: string[] = [];
    for (let i = 0; i < this.opts.mapPool.length; i++) if (pool.indexOf(this.opts.mapPool[i]) < 0) pool.push(this.opts.mapPool[i]);
    this.voteOptions = [];
    while (this.voteOptions.length < 3 && pool.length > 0) {
      const k = this.rng.int(pool.length);
      this.voteOptions.push(pool[k]);
      pool.splice(k, 1);
    }
    for (let i = 0; i < this.players.length; i++) this.players[i].vote = -1;
    this.events.push({ t: 'phase', phase: 'vote', mapId: this.map.id });
  }

  private voteCounts(): number[] {
    const counts: number[] = [];
    for (let i = 0; i < this.voteOptions.length; i++) counts.push(0);
    for (let i = 0; i < this.players.length; i++) {
      const v = this.players[i].vote;
      if (v >= 0 && v < counts.length) counts[v]++;
    }
    return counts;
  }

  private finishVote(): void {
    this.phaseT = 0;
    if (this.voteOptions.length === 0) {
      this.nextMapId = this.map.id;
    } else {
      const counts = this.voteCounts();
      let max = 0;
      for (let i = 0; i < counts.length; i++) if (counts[i] > max) max = counts[i];
      const best: number[] = [];
      for (let i = 0; i < counts.length; i++) if (counts[i] === max) best.push(i);
      this.nextMapId = this.voteOptions[best[this.rng.int(best.length)]];
    }
    this.finished = true;
  }

  vote(id: number, optionIdx: number): void {
    const p = this.byId[id];
    if (!p || this.phase !== 'vote' || this.finished) return;
    if (!Number.isInteger(optionIdx) || optionIdx < 0 || optionIdx >= this.voteOptions.length) return;
    p.vote = optionIdx;
  }

  chat(id: number, text: string): void {
    const p = this.byId[id];
    if (!p) return;
    const clean = cleanText(text, CHAT_MAX_LEN);
    if (!clean) return;
    if (this.tick - p.lastChatTick < CHAT_GAP_TICKS) return;
    p.lastChatTick = this.tick;
    this.events.push({ t: 'chat', by: id, name: p.name, text: clean, kind: p.bot ? 'bot' : 'chat' });
  }

  result(id: number): MatchResult {
    const order = this.standings();
    const standings: MatchResult['standings'] = [];
    let you: MatchResult['you'] = null;
    for (let i = 0; i < order.length; i++) {
      const p = order[i];
      standings.push({ id: p.id, name: p.name, bot: p.bot, classId: p.core.classId, kills: p.kills, deaths: p.deaths, score: p.score });
      if (p.id === id) {
        you = {
          place: i + 1,
          kills: p.kills,
          deaths: p.deaths,
          headshots: p.headshots,
          bestStreak: p.bestStreak,
          true67: p.true67,
          score: p.score,
          poopKills: p.poopKills,
          fishKills: p.fishKills,
          meleeKills: p.meleeKills,
          damage: Math.round(p.damage),
          guns: Object.fromEntries(Object.entries(p.gunXp).map(([w, xp]) => [w, Math.round(xp)])),
        };
      }
    }
    return { mapId: this.map.id, standings, you, durationS: Math.round(this.liveTicks / TICK_RATE) };
  }

  // -------------------------------------------------------------------------
  // Replication
  // -------------------------------------------------------------------------

  playersNet(): PlayerNet[] {
    const out: PlayerNet[] = [];
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      const c = p.core;
      out.push({
        id: p.id,
        pos: toV3r(c.pos),
        vel: toV3r(c.vel),
        yaw: r3(c.yaw),
        pitch: r3(c.pitch),
        flags: p.flags,
        pw: p.pw,
        w: c.weapons[c.weapon] ?? '',
        hp: p.alive ? Math.max(1, Math.ceil(p.hp)) : 0,
        emote: c.emote,
      });
    }
    return out;
  }

  entsNet(): EntityNet[] {
    const out: EntityNet[] = [];
    for (let i = 0; i < this.ents.length; i++) {
      const e = this.ents[i];
      if (e.dead || e.delay > 0) continue;
      out.push({ id: e.id, k: e.k, pos: toV3r(e.pos), vel: toV3r(e.vel), owner: e.owner, age: e.age, st: e.st });
    }
    return out;
  }

  pickupsNet(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.pickups.length; i++) out.push(this.pickups[i].active ? 1 : 0);
    return out;
  }

  matchNet(): MatchNet {
    const late = this.phase === 'end' || this.phase === 'vote';
    return {
      phase: this.phase,
      timeLeft: Math.max(0, Math.ceil((this.phaseT / TICK_RATE) * 10) / 10),
      mapId: this.map.id,
      fragLimit: this.opts.fragLimit,
      podium: late ? this.podium.slice() : [],
      voteOptions: this.phase === 'vote' ? this.voteOptions.slice() : [],
      voteCounts: this.phase === 'vote' ? this.voteCounts() : [],
      nextMap: this.nextMapId,
    };
  }

  selfNet(id: number): SelfNet | null {
    const p = this.byId[id];
    if (!p) return null;
    const revealed: number[] = [];
    if (p.alive && p.core.abilityT > 0 && CLASSES[p.core.classId].ability.id === 'red_dot') {
      for (let i = 0; i < this.players.length; i++) {
        const o = this.players[i];
        if (o !== p && o.alive) revealed.push(o.id);
      }
    }
    return {
      core: clonePlayerCore(p.core),
      hp: p.alive ? Math.max(1, Math.ceil(p.hp)) : 0,
      armor: Math.ceil(p.armor),
      alive: p.alive,
      respawnS: p.alive ? 0 : r2(p.respawnT / TICK_RATE),
      killerId: p.alive ? -1 : p.killerId,
      powerups: { zoomies: r2(p.zoomiesT / TICK_RATE), mode67: r2(p.mode67T / TICK_RATE), chonk: r2(p.chonkT / TICK_RATE) },
      nextClass: p.nextClass,
      pooped: r2(p.poopedT / TICK_RATE),
      revealed,
    };
  }

  roster(): RosterEntry[] {
    const out: RosterEntry[] = [];
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      out.push({
        id: p.id,
        name: p.name,
        classId: p.core.classId,
        cosmetics: { hat: p.cosmetics.hat, skin: p.cosmetics.skin, title: p.cosmetics.title },
        bot: p.bot,
        level: p.level,
        kills: p.kills,
        deaths: p.deaths,
        score: p.score,
        streak: p.streak,
        ping: p.ping,
      });
    }
    return out;
  }
}
