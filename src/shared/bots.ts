/**
 * Kici-Shooter 67 - bot AI.
 *
 * BotManager drives every bot of one GameSim through sim.setInput(). The bots only use the public
 * sim API: getPlayers() for perception, sim.world for line of sight / ground probes, the nav graph
 * for paths and pickupsNet() (cached) for item availability.
 *
 * Per bot and tick: steering along the path, combat strafing, smooth aim and the trigger.
 * Every THINK ticks (staggered by bot id): perception, weapon choice, abilities, goals.
 * No allocations in the per-tick path (paths are the only allocation, at most 2 queries per tick).
 */
import type { IBotManager, NavGraph, SimPlayerView } from './api';
import { DT, EYE_CROUCH_HEIGHT, EYE_HEIGHT, GRAVITY, HEAD_CENTER_CROUCH_Y, HEAD_CENTER_Y, NAME_MAX_LEN, secToTicks } from './constants';
import { CLASSES, CLASS_IDS, WEAPONS } from './defs';
import { Rng, angleDiff, clamp, hash32, wrapAngle } from './math';
import { buildNavGraph } from './nav';
import type { GameSim } from './sim';
import { BOT_NAMES, XMAS_BOT_NAMES, botChat } from './texts';
import type { BotChatSituation } from './texts';
import { BTN, PF, PW, SLOT } from './types';
import type { AbilityId, BotLevel, ClassId, Cosmetics, EmoteId, HatId, InputCmd, MapDef, MatchPhase, PickupKind, PlayerCore, SkinId, Vec3, WeaponDef, WeaponId } from './types';
import { isScope, shotRecoil } from './weapon-step';
import { xmasActive } from './xmas';

/** Heavy thinking interval in ticks. */
const THINK = 8;
const NEVER = -1000000;
const MAX_CAND = 12;
const MAX_VIEW = 70;
/** cos(60 deg): half of the 120 degree view cone. */
const CONE_COS = 0.5;

interface Skill {
  /** Reaction delay before the first shot (ticks). */
  reactT: number;
  /** Max turn rate (rad/s). */
  turnRate: number;
  /** Stiffness of the critically damped aim spring. */
  stiff: number;
  /** Base aim noise (rad). */
  noise: number;
  headChance: number;
  /** Ticks a lost target is remembered. */
  memoryT: number;
  /** Chance to take an ability / gadget opportunity. */
  abilityChance: number;
  /** Chance per think to throw a herring when it makes sense. */
  fishChance: number;
  /** HP fraction below which the bot retreats to health mid-fight. */
  retreatHp: number;
  /** Fraction of the spray pattern that is countered. */
  recoilComp: number;
  /** Damage multiplier against people (bots among themselves always hit in full). */
  harm: number;
  /** At most this many bots pick the same person at once; the others look for somebody else. */
  crowd: number;
  /** Ticks on the trigger and ticks of catching breath, each stretched at random by up to a half. [0, 0] = never lets go. */
  burst: readonly [number, number];
  lvlLo: number;
  lvlHi: number;
}

const DEG = Math.PI / 180;
/**
 * Tuned against people, not against each other: kociak lets a beginner win, dachowiec is an even fight for somebody
 * who plays shooters, sigma is for those who ask for it. What makes a bot unfair is seven of them turning on one
 * player at once and never letting go of the trigger, so `crowd` and `burst` matter more than the aim.
 */
const SKILLS: Record<BotLevel, Skill> = {
  kociak: { reactT: 50, turnRate: 210 * DEG, stiff: 5, noise: 0.1, headChance: 0, memoryT: 60, abilityChance: 0.15, fishChance: 0.003, retreatHp: 0.1, recoilComp: 0, harm: 0.5, crowd: 1, burst: [8, 40], lvlLo: 1, lvlHi: 8 },
  dachowiec: { reactT: 34, turnRate: 300 * DEG, stiff: 7, noise: 0.07, headChance: 0.05, memoryT: 90, abilityChance: 0.25, fishChance: 0.008, retreatHp: 0.2, recoilComp: 0, harm: 0.85, crowd: 2, burst: [18, 17], lvlLo: 5, lvlHi: 24 },
  sigma: { reactT: 24, turnRate: 420 * DEG, stiff: 9, noise: 0.045, headChance: 0.15, memoryT: 160, abilityChance: 0.5, fishChance: 0.02, retreatHp: 0.3, recoilComp: 0, harm: 0.9, crowd: 3, burst: [26, 12], lvlLo: 20, lvlHi: 40 },
};

/** Preferred fighting distance [min, max] per weapon (metres). */
const RANGES: Record<WeaponId, readonly [number, number]> = {
  miauk47: [8, 28],
  klebkomiot: [5, 18],
  psikacze: [4, 14],
  laser: [18, 55],
  rybomiot: [9, 26],
  drapaki: [7, 24],
  kapciomiot: [2.5, 8],
  psik: [5, 20],
  ogorek: [0, 1.4],
  sledz: [8, 22],
  kupa: [0, 30],
  tecza: [5, 60],
};

const HATS: readonly HatId[] = ['bow', 'party', 'propeller', 'bucket', 'box', 'fish', 'shades', 'wizard', 'crown', 'halo67'];
const SKINS: readonly SkinId[] = ['default', 'default', 'default', 'default', 'pastel', 'pastel', 'cardboard', 'cardboard', 'gold', 'rainbow'];
const IDLE_EMOTES: readonly EmoteId[] = ['oiia', 'oiia', 'happy', 'chipi', 'floss', 'robot'];

type GoalKind = 'none' | 'roam' | 'pickup' | 'enemy';
type Action = '' | 'fish' | 'mine' | 'rain';

const v0 = (): Vec3 => ({ x: 0, y: 0, z: 0 });

/** Launch pitch (low arc) to hit a point dxz away and dy higher with speed v under gravity g. NaN = out of range. */
function ballisticPitch(dxz: number, dy: number, v: number, g: number): number {
  if (g < 0.01) return Math.atan2(dy, dxz);
  if (dxz < 0.01) return dy > 0 ? 1.2 : -1.2;
  const v2 = v * v;
  const disc = v2 * v2 - g * (g * dxz * dxz + 2 * dy * v2);
  if (disc < 0) return NaN;
  return Math.atan2(v2 - Math.sqrt(disc), g * dxz);
}

const isHealth = (k: PickupKind): boolean => k === 'milk' || k === 'tuna' || k === 'cream';

class Bot {
  readonly cmd: InputCmd = { seq: 0, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 0, emote: '', viewTick: -1 };
  seq = 0;
  ability: AbilityId = 'nine_lives';
  maxHp = 100;
  wasAlive = false;
  lastKills = 0;
  lastHp = 0;
  hurtT = NEVER;
  // --- navigation ---
  path: Vec3[] | null = null;
  pi = 0;
  readonly goal: Vec3 = v0();
  goalKind: GoalKind = 'none';
  goalIdx = -1;
  needPath = false;
  repathAt = 0;
  goalAt = 0;
  skipPick = -1;
  skipPickUntil = 0;
  noChaseUntil = 0;
  sx = 0;
  sz = 0;
  stuckAt = 0;
  stuckN = 0;
  moveTicks = 0;
  slowT = 0;
  unstuckUntil = 0;
  ux = 0;
  uz = 0;
  // --- target ---
  tgt = -1;
  vis = false;
  headOnly = false;
  tgtSince = 0;
  seenT = NEVER;
  lastVisT = 0;
  readonly seen: Vec3 = v0();
  reactAt = 0;
  head = false;
  headAt = 0;
  // --- aim ---
  yaw = 0;
  pitch = 0;
  yawV = 0;
  pitchV = 0;
  nYaw = 0;
  nPitch = 0;
  nYawT = 0;
  nPitchT = 0;
  noiseAt = 0;
  glance = 0;
  glanceAt = 0;
  lookYaw = 0;
  lookUntil = 0;
  aimErr = 9;
  // --- combat ---
  local = false;
  strafe = 1;
  strafeAt = 0;
  radial = 0;
  jumpAt = 0;
  doJump = false;
  crouchUntil = 0;
  burstEnd = 0;
  burstNext = 0;
  semiAt = 0;
  wantSlot = 0;
  action: Action = '';
  actionUntil = 0;
  actionCd = 0;
  actionAmmo = 0;
  readonly actionPos: Vec3 = v0();
  mineWish = false;
  abilityRollAt = 0;
  pressAbility = false;
  pressReload = false;
  // --- emotes / holds ---
  holdUntil = 0;
  holdFrom = 0;
  holdBox = false;
  emote: EmoteId | '' = '';
  emoteAt = -1;
  emoteHold = 0;
  idleEmoteAt = 0;
  bowlUntil = 0;
  bx = 0;
  bz = 0;
  // --- social ---
  voteAt = -1;
  sayAt = -1;
  sayKind: BotChatSituation = 'idle';

  constructor(
    readonly id: number,
    readonly rng: Rng,
    readonly thinkOff: number,
  ) {}
}

export class BotManager implements IBotManager {
  private readonly sim: GameSim;
  private readonly map: MapDef;
  private readonly nav: NavGraph;
  private readonly rng: Rng;
  private readonly skill: Skill;
  private readonly seed: number;
  private readonly bots: Bot[] = [];
  private phase: MatchPhase | '' = '';
  private phaseAt = 0;
  private voteN = 3;
  private avail: number[] = [];
  private availAt = 0;
  /** Nav node (feet position) of every pickup, null when it cannot be reached. */
  private readonly pickNode: (Vec3 | null)[] = [];
  private chatAt = 0;
  private pathBudget = 0;
  private losBudget = 0;
  private readonly mapG: number;
  private readonly maxDrop: number;
  // scratch
  private readonly eye: Vec3 = v0();
  private readonly a: Vec3 = v0();
  private readonly cand: (SimPlayerView | null)[] = new Array<SimPlayerView | null>(MAX_CAND).fill(null);
  private readonly candS: number[] = new Array<number>(MAX_CAND).fill(0);
  private readonly recoil: [number, number] = [0, 0];
  private mx = 0;
  private mz = 0;
  private wantJump = false;
  private wpDy = 0;

  constructor(sim: GameSim, level: BotLevel, seed: number) {
    this.sim = sim;
    this.map = sim.map;
    this.seed = seed | 0;
    this.rng = new Rng(hash32(seed | 0, 0x6767, 1));
    this.skill = SKILLS[level] ?? SKILLS.dachowiec;
    this.nav = buildNavGraph(sim.map, sim.world);
    this.mapG = sim.map.theme.gravity > 0 ? sim.map.theme.gravity : 1;
    this.maxDrop = this.mapG < 0.8 ? 0.8 : 1.6;
    const picks = sim.map.pickups;
    const tmp = v0();
    for (let i = 0; i < picks.length; i++) {
      tmp.x = picks[i].pos[0];
      tmp.y = picks[i].pos[1] - 0.6;
      tmp.z = picks[i].pos[2];
      const n = this.nav.nearest(tmp);
      const ok = n !== null && this.nav.isReachable(n) && Math.hypot(n.x - tmp.x, n.z - tmp.z) < 1.6 && Math.abs(n.y - tmp.y) < 1.6;
      this.pickNode.push(ok ? n : null);
    }
  }

  get count(): number {
    return this.bots.length;
  }

  addBot(classId?: ClassId): number {
    const sk = this.skill;
    const rng = this.rng;
    const id = this.sim.addPlayer({
      name: this.pickName(),
      classId: classId ?? this.pickClass(),
      cosmetics: this.pickCosmetics(),
      bot: true,
      level: sk.lvlLo + rng.int(sk.lvlHi - sk.lvlLo + 1),
      harm: sk.harm,
    });
    this.bots.push(new Bot(id, new Rng(hash32(this.seed, id, 0x67)), id % THINK));
    return id;
  }

  /** How many bots already have this person in their sights. */
  private chasers(id: number): number {
    let n = 0;
    for (const b of this.bots) if (b.tgt === id && b.vis) n++;
    return n;
  }

  removeBot(): boolean {
    const bots = this.bots;
    if (bots.length === 0) return false;
    let worst = bots.length - 1;
    let worstScore = Infinity;
    for (let i = bots.length - 1; i >= 0; i--) {
      const p = this.sim.getPlayer(bots[i].id);
      const s = p ? p.score : -Infinity;
      if (s < worstScore) {
        worstScore = s;
        worst = i;
      }
    }
    const id = bots[worst].id;
    bots.splice(worst, 1);
    this.sim.removePlayer(id);
    return true;
  }

  update(): void {
    const sim = this.sim;
    const tick = sim.tick;
    this.pathBudget = 2;
    this.losBudget = 14;
    if (tick >= this.phaseAt) {
      this.phaseAt = tick + 15;
      const m = sim.matchNet();
      if (m.phase !== this.phase) {
        this.phase = m.phase;
        this.onPhase(m.phase, m.podium, m.voteOptions.length, tick);
      }
    }
    if (tick >= this.availAt) {
      this.availAt = tick + 30;
      this.avail = sim.pickupsNet();
    }
    const players = sim.getPlayers();
    const bots = this.bots;
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      const p = sim.getPlayer(b.id);
      if (!p) {
        bots.splice(i, 1);
        i--;
        continue;
      }
      this.updateBot(b, p, players, tick);
    }
  }

  // -------------------------------------------------------------------------
  // Lobby helpers
  // -------------------------------------------------------------------------

  private pickName(): string {
    const players = this.sim.getPlayers();
    const names = xmasActive() && this.rng.chance(0.4) ? XMAS_BOT_NAMES : BOT_NAMES;
    const n = names.length;
    const start = this.rng.int(n > 0 ? n : 1);
    for (let k = 0; k < n; k++) {
      const name = names[(start + k) % n].slice(0, NAME_MAX_LEN);
      let used = false;
      for (let i = 0; i < players.length; i++) {
        if (players[i].name === name) {
          used = true;
          break;
        }
      }
      if (!used && name.length > 0) return name;
    }
    return `Kot ${players.length + 1}`;
  }

  private pickClass(): ClassId {
    const counts: Record<string, number> = {};
    for (let i = 0; i < CLASS_IDS.length; i++) counts[CLASS_IDS[i]] = 0;
    for (let i = 0; i < this.bots.length; i++) {
      const p = this.sim.getPlayer(this.bots[i].id);
      if (p) counts[p.core.classId]++;
    }
    let min = Infinity;
    for (let i = 0; i < CLASS_IDS.length; i++) if (counts[CLASS_IDS[i]] < min) min = counts[CLASS_IDS[i]];
    const pool: ClassId[] = [];
    for (let i = 0; i < CLASS_IDS.length; i++) if (counts[CLASS_IDS[i]] === min) pool.push(CLASS_IDS[i]);
    return pool[this.rng.int(pool.length)];
  }

  private pickCosmetics(): Cosmetics {
    const rng = this.rng;
    const c: Cosmetics = { hat: rng.chance(0.5) ? 'none' : HATS[rng.int(HATS.length)], skin: SKINS[rng.int(SKINS.length)], title: '' };
    if (xmasActive()) {
      const h = rng.next();
      if (h < 0.55) c.hat = h < 0.05 ? 'star' : h < 0.31 ? 'santa' : 'antlers';
      if (rng.chance(0.35)) c.skin = rng.chance(0.5) ? 'piernik' : 'lampki';
    }
    return c;
  }

  // -------------------------------------------------------------------------
  // Social: chat, votes, phases
  // -------------------------------------------------------------------------

  /** At most one bot message every ~6 s per room. */
  private say(b: Bot, kind: BotChatSituation, prob: number): boolean {
    const tick = this.sim.tick;
    if (tick < this.chatAt || !b.rng.chance(prob)) return false;
    this.sim.chat(b.id, botChat(kind, b.rng.next()));
    this.chatAt = tick + 360 + b.rng.int(300);
    return true;
  }

  private onPhase(phase: MatchPhase, podium: number[], voteN: number, tick: number): void {
    const bots = this.bots;
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      const rng = b.rng;
      b.voteAt = -1;
      b.sayAt = -1;
      if (phase === 'live') {
        if (rng.chance(0.35)) {
          b.sayAt = tick + 60 + rng.int(480);
          b.sayKind = 'greet';
        }
      } else if (phase === 'end') {
        const won = podium.length > 0 && podium[0] === b.id;
        if (won) {
          b.sayAt = tick + 50 + rng.int(120);
          b.sayKind = 'win';
        } else {
          if (rng.chance(0.35)) {
            b.sayAt = tick + 120 + rng.int(300);
            b.sayKind = 'lose';
          }
          if (rng.chance(0.6)) {
            b.emote = rng.chance(0.5) ? 'loaf' : 'dab';
            b.emoteAt = tick + 20 + rng.int(200);
          }
        }
      } else if (phase === 'vote') {
        this.voteN = voteN > 0 ? voteN : 3;
        b.voteAt = tick + 60 + rng.int(480);
        if (rng.chance(0.3)) {
          b.sayAt = tick + 90 + rng.int(400);
          b.sayKind = 'vote';
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Per bot update
  // -------------------------------------------------------------------------

  private updateBot(b: Bot, p: SimPlayerView, players: SimPlayerView[], tick: number): void {
    const sim = this.sim;
    const core = p.core;
    const cmd = b.cmd;
    cmd.seq = ++b.seq;
    cmd.buttons = 0;
    cmd.moveX = 0;
    cmd.moveZ = 0;
    cmd.emote = '';
    cmd.viewTick = -1;

    if (b.sayAt >= 0 && tick >= b.sayAt) {
      if (this.say(b, b.sayKind, 1) || tick > b.sayAt + 240) b.sayAt = -1;
    }
    if (p.kills > b.lastKills) {
      b.lastKills = p.kills;
      if (p.streak === 7) this.say(b, 'true67', 0.8);
      else this.say(b, 'kill', 0.22);
      if (this.phase === 'live' && b.rng.chance(0.4)) {
        b.emote = 'sixseven';
        b.emoteAt = tick + 12 + b.rng.int(24);
        b.emoteHold = 40 + b.rng.int(20);
      }
    } else if (p.kills < b.lastKills) {
      b.lastKills = p.kills;
    }

    if (!p.alive) {
      if (b.wasAlive) {
        b.wasAlive = false;
        this.say(b, 'death', 0.2);
      }
      cmd.yaw = b.yaw;
      cmd.pitch = b.pitch;
      sim.setInput(b.id, cmd);
      return;
    }
    if (!b.wasAlive) this.onSpawn(b, p, tick);

    if (this.phase !== 'live') {
      // frozen phases: only votes and emotes
      if (this.phase === 'vote' && b.voteAt >= 0 && tick >= b.voteAt) {
        sim.vote(b.id, b.rng.int(this.voteN));
        b.voteAt = -1;
      }
      if (this.phase === 'end' && b.emoteAt >= 0 && tick >= b.emoteAt) {
        if (b.emote !== 'sixseven') cmd.emote = b.emote;
        b.emoteAt = -1;
      }
      cmd.yaw = b.yaw;
      cmd.pitch = b.pitch;
      cmd.weapon = b.wantSlot;
      sim.setInput(b.id, cmd);
      return;
    }

    if (p.hp < b.lastHp - 0.5) b.hurtT = tick;
    b.lastHp = p.hp;
    if ((tick + b.thinkOff) % THINK === 0) this.think(b, p, players, tick);
    this.act(b, p, tick);
    sim.setInput(b.id, cmd);
  }

  private onSpawn(b: Bot, p: SimPlayerView, tick: number): void {
    const core = p.core;
    const rng = b.rng;
    b.wasAlive = true;
    b.ability = CLASSES[core.classId].ability.id;
    b.maxHp = CLASSES[core.classId].hp;
    b.lastHp = p.hp;
    b.hurtT = NEVER;
    b.path = null;
    b.pi = 0;
    b.goalKind = 'none';
    b.goalIdx = -1;
    b.needPath = false;
    b.goalAt = 0;
    b.repathAt = 0;
    b.sx = core.pos.x;
    b.sz = core.pos.z;
    b.stuckAt = tick + 90;
    b.stuckN = 0;
    b.moveTicks = 0;
    b.slowT = 0;
    b.unstuckUntil = 0;
    b.tgt = -1;
    b.vis = false;
    b.seenT = NEVER;
    b.lastVisT = tick;
    b.yaw = core.yaw;
    b.pitch = 0;
    b.yawV = 0;
    b.pitchV = 0;
    b.nYaw = 0;
    b.nPitch = 0;
    b.lookUntil = 0;
    b.local = false;
    b.jumpAt = tick + 60 + rng.int(200);
    b.doJump = false;
    b.crouchUntil = 0;
    b.wantSlot = SLOT.PRIMARY;
    b.action = '';
    b.actionCd = tick + 120;
    b.mineWish = false;
    b.pressAbility = false;
    b.pressReload = false;
    b.abilityRollAt = tick + 60;
    b.holdUntil = 0;
    b.holdBox = false;
    b.emoteAt = -1;
    b.idleEmoteAt = tick + 300 + rng.int(600);
    b.bowlUntil = 0;
    this.say(b, 'spawn', 0.05);
  }

  private rollAbility(b: Bot, tick: number): boolean {
    if (tick < b.abilityRollAt) return false;
    if (b.rng.chance(this.skill.abilityChance)) return true;
    b.abilityRollAt = tick + 180;
    return false;
  }

  /** True if a cat may walk to (x, z) from height y: ground close below, inside the map, no hazard. */
  private safeAt(x: number, z: number, y: number): boolean {
    const m = this.map;
    const bmin = m.bounds.min;
    const bmax = m.bounds.max;
    if (x < bmin[0] + 0.6 || x > bmax[0] - 0.6 || z < bmin[2] + 0.6 || z > bmax[2] - 0.6) return false;
    const g = this.sim.world.groundHeight(x, z, y + 0.7);
    if (g === null || g < y - this.maxDrop) return false;
    const hz = m.hazards;
    for (let i = 0; i < hz.length; i++) {
      const h = hz[i];
      if (x > h.min[0] - 0.3 && x < h.max[0] + 0.3 && z > h.min[2] - 0.3 && z < h.max[2] + 0.3 && g < h.max[1] + 0.05 && g > h.min[1] - 2) return false;
    }
    return true;
  }

  /** Probes the combat move (radial r toward the unit bearing (ux, uz), strafe s). */
  private safeMove(pos: Vec3, ux: number, uz: number, r: number, s: number): boolean {
    const dx = ux * r - uz * s;
    const dz = uz * r + ux * s;
    const l = Math.hypot(dx, dz);
    if (l < 0.01) return true;
    return this.safeAt(pos.x + (dx / l) * 1.2, pos.z + (dz / l) * 1.2, pos.y);
  }

  private pickValue(kind: PickupKind, p: SimPlayerView, core: PlayerCore, hpFrac: number): number {
    const need = 1 - hpFrac;
    switch (kind) {
      case 'milk':
        return need > 0.5 ? 70 : need > 0.15 ? 22 : 0;
      case 'tuna':
        return need > 0.5 ? 85 : need > 0.15 ? 30 : 0;
      case 'cream':
        return need > 0.5 ? 100 : 40;
      case 'armor':
        return p.armor < 50 ? 34 : p.armor < 100 ? 10 : 0;
      case 'kibble': {
        const def = WEAPONS[CLASSES[core.classId].loadout[0]];
        if (core.ammo[SLOT.PRIMARY] + core.reserve[SLOT.PRIMARY] < def.clip) return 60;
        return core.ammo[SLOT.FISH] <= 0 || core.ammo[SLOT.MINE] <= 0 ? 14 : 0;
      }
      case 'catnip':
        return (p.pw & PW.ZOOMIES) !== 0 ? 20 : 75;
      case 'catnip67':
        return (p.pw & PW.MODE67) !== 0 ? 20 : 80;
      case 'chonk':
        return (p.pw & PW.CHONK) !== 0 ? 20 : 75;
      case 'tecza':
        return core.weapons[SLOT.SUPER] === 'tecza' && core.ammo[SLOT.SUPER] > 0 ? 0 : 95;
      default:
        return 0;
    }
  }

  private setGoal(b: Bot, kind: GoalKind, x: number, y: number, z: number, idx: number): void {
    const g = b.goal;
    const dx = g.x - x;
    const dy = g.y - y;
    const dz = g.z - z;
    if (b.goalKind !== kind || b.goalIdx !== idx || (kind !== 'enemy' && dx * dx + dy * dy + dz * dz > 2.25)) b.needPath = true;
    b.goalKind = kind;
    b.goalIdx = idx;
    g.x = x;
    g.y = y;
    g.z = z;
  }

  private roamGoal(b: Bot, players: SimPlayerView[]): void {
    const rng = b.rng;
    const r = rng.next();
    const a = this.a;
    let have = false;
    if (r < 0.4 && players.length > 1) {
      const o = players[rng.int(players.length)];
      if (o.id !== b.id && o.alive) {
        a.x = o.core.pos.x;
        a.y = o.core.pos.y;
        a.z = o.core.pos.z;
        have = true;
      }
    } else if (r < 0.65 && this.pickNode.length > 0) {
      const n = this.pickNode[rng.int(this.pickNode.length)];
      if (n) {
        this.setGoal(b, 'roam', n.x, n.y, n.z, -1);
        return;
      }
    }
    if (have) {
      const n = this.nav.nearest(a);
      if (n && this.nav.isReachable(n)) {
        this.setGoal(b, 'roam', n.x, n.y, n.z, -1);
        return;
      }
    }
    const q = this.nav.randomPoint(rng.next());
    this.setGoal(b, 'roam', q.x, q.y, q.z, -1);
  }

  private startAction(b: Bot, kind: Action, slot: number, core: PlayerCore, x: number, y: number, z: number, tick: number, ticks: number): void {
    b.action = kind;
    b.actionUntil = tick + ticks;
    b.actionAmmo = slot >= 0 ? core.ammo[slot] : 0;
    b.actionPos.x = x;
    b.actionPos.y = y;
    b.actionPos.z = z;
  }

  // -------------------------------------------------------------------------
  // Heavy thinking (every THINK ticks)
  // -------------------------------------------------------------------------

  private think(b: Bot, p: SimPlayerView, players: SimPlayerView[], tick: number): void {
    const sk = this.skill;
    const sim = this.sim;
    const world = sim.world;
    const rng = b.rng;
    const core = p.core;
    const pos = core.pos;
    const eye = this.eye;
    eye.x = pos.x;
    eye.y = pos.y + EYE_HEIGHT + (EYE_CROUCH_HEIGHT - EYE_HEIGHT) * core.crouch;
    eye.z = pos.z;
    const fx = -Math.sin(b.yaw);
    const fz = -Math.cos(b.yaw);
    const hurt = tick - b.hurtT < 90;
    const redDot = b.ability === 'red_dot' && core.abilityT > 0;

    // --- perception ---------------------------------------------------------
    const cand = this.cand;
    const candS = this.candS;
    let n = 0;
    let nearD = 1e9;
    let near: SimPlayerView | null = null;
    for (let i = 0; i < players.length; i++) {
      const o = players[i];
      if (o.id === b.id || !o.alive) continue;
      const oc = o.core;
      const dx = oc.pos.x - pos.x;
      const dy = oc.pos.y - pos.y;
      const dz = oc.pos.z - pos.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < nearD) {
        nearD = d;
        near = o;
      }
      if (d > MAX_VIEW) continue;
      // Cien's box disguise works while the box stands still
      if ((o.flags & PF.BOXED) !== 0 && d > 3 && Math.abs(oc.vel.x) + Math.abs(oc.vel.z) < 0.5) continue;
      const cur = o.id === b.tgt;
      const dxz = Math.sqrt(dx * dx + dz * dz);
      const inCone = dxz < 0.01 || (dx * fx + dz * fz) / dxz > CONE_COS;
      if (!(inCone || d < 6 || cur || (hurt && d < 45))) continue;
      if (!o.bot && !cur && !hurt && d > 4 && this.chasers(o.id) >= sk.crowd) continue;
      if (n < MAX_CAND) {
        cand[n] = o;
        candS[n] = d - (cur ? 8 : 0) - (o.hp < 40 ? 4 : 0) + (inCone ? 0 : 5);
        n++;
      }
    }
    const n0 = n;
    let seen: SimPlayerView | null = null;
    let headOnly = false;
    let checked = 0;
    const a = this.a;
    for (let k = 0; k < 3 && n > 0 && this.losBudget > 0; k++) {
      let bi = 0;
      for (let j = 1; j < n; j++) if (candS[j] < candS[bi]) bi = j;
      const o = cand[bi] as SimPlayerView;
      cand[bi] = cand[n - 1];
      candS[bi] = candS[n - 1];
      n--;
      const oc = o.core;
      a.x = oc.pos.x;
      a.y = oc.pos.y + 0.7;
      a.z = oc.pos.z;
      this.losBudget--;
      checked++;
      if (world.lineOfSight(eye, a)) {
        seen = o;
        break;
      }
      if (k === 0) {
        a.y = oc.pos.y + HEAD_CENTER_Y + (HEAD_CENTER_CROUCH_Y - HEAD_CENTER_Y) * oc.crouch;
        this.losBudget--;
        if (world.lineOfSight(eye, a)) {
          seen = o;
          headOnly = true;
          break;
        }
      }
    }
    for (let j = 0; j < n0; j++) cand[j] = null;

    if (seen) {
      if (seen.id !== b.tgt) {
        b.tgt = seen.id;
        b.tgtSince = tick;
        b.reactAt = tick + Math.round(sk.reactT * (0.8 + 0.5 * rng.next()));
        b.head = rng.chance(sk.headChance);
        b.headAt = tick + 90;
        if (seen.core.emote === 'oiia' && b.emoteAt < 0 && rng.chance(0.3)) {
          // oiia spin battle
          b.emote = 'oiia';
          b.emoteAt = tick;
          b.emoteHold = 50;
          b.reactAt = tick + 55;
        }
      } else if (!b.vis && tick - b.seenT > 40) {
        const again = tick + (sk.reactT >> 1);
        if (again > b.reactAt) b.reactAt = again;
      }
      if (tick >= b.headAt) {
        b.head = rng.chance(sk.headChance);
        b.headAt = tick + 90;
      }
      b.vis = true;
      b.headOnly = headOnly;
      b.seenT = tick;
      b.lastVisT = tick;
      b.seen.x = seen.core.pos.x;
      b.seen.y = seen.core.pos.y;
      b.seen.z = seen.core.pos.z;
    } else if (checked > 0 || n0 === 0) {
      b.vis = false;
      if (b.tgt >= 0 && tick - b.seenT > sk.memoryT) b.tgt = -1;
      if (redDot && near) {
        // the red dot shows everyone through walls: hunt the nearest
        if (b.tgt < 0) {
          b.tgt = near.id;
          b.tgtSince = tick;
          b.reactAt = tick + sk.reactT;
        }
        const o = b.tgt === near.id ? near : sim.getPlayer(b.tgt);
        if (o && o.alive) {
          b.seen.x = o.core.pos.x;
          b.seen.y = o.core.pos.y;
          b.seen.z = o.core.pos.z;
          b.seenT = tick;
        }
      }
      if (hurt && b.tgt < 0 && tick >= b.lookUntil) {
        b.lookYaw = b.yaw + Math.PI * (0.55 + 0.45 * rng.next()) * (rng.chance(0.5) ? 1 : -1);
        b.lookUntil = tick + 45;
      }
    }

    let t: SimPlayerView | undefined = b.tgt >= 0 ? sim.getPlayer(b.tgt) : undefined;
    if (t === undefined || !t.alive) {
      t = undefined;
      b.tgt = -1;
      b.vis = false;
    }
    const vis = b.vis && t !== undefined;
    let d = 0;
    if (t !== undefined) {
      const q = vis ? t.core.pos : b.seen;
      d = Math.hypot(q.x - pos.x, q.y - pos.y, q.z - pos.z);
    }
    const hpFrac = p.hp / b.maxHp;
    const weak = hpFrac < sk.retreatHp;

    // --- weapon choice --------------------------------------------------------
    const ammo = core.ammo;
    const res = core.reserve;
    const prim = WEAPONS[CLASSES[core.classId].loadout[0]];
    const hasSuper = core.weapons[SLOT.SUPER] === 'tecza' && ammo[SLOT.SUPER] > 0;
    let want: number = SLOT.PRIMARY;
    if (hasSuper) {
      want = SLOT.SUPER;
    } else if (vis && t !== undefined) {
      const tc = t.core;
      const unaware = d > 0.01 && (-Math.sin(tc.yaw) * (pos.x - tc.pos.x) - Math.cos(tc.yaw) * (pos.z - tc.pos.z)) / d < -0.15;
      const primOut = ammo[SLOT.PRIMARY] <= 0;
      const sideOk = ammo[SLOT.SIDEARM] > 0;
      if (d < 2.1 && (unaware || (primOut && !sideOk))) want = SLOT.MELEE;
      else if (b.wantSlot === SLOT.MELEE && d < 2.6) want = SLOT.MELEE;
      else if (core.classId === 'cien' && unaware && d < 4.5) want = SLOT.MELEE;
      else if (primOut && res[SLOT.PRIMARY] <= 0) want = sideOk || res[SLOT.SIDEARM] > 0 ? SLOT.SIDEARM : SLOT.MELEE;
      else if (primOut && sideOk && d < 16) want = SLOT.SIDEARM;
      else if (prim.projectile !== undefined && prim.projectile.splashRadius > 0 && d < 5.5 && sideOk) want = SLOT.SIDEARM;
    } else if (ammo[SLOT.PRIMARY] <= 0 && res[SLOT.PRIMARY] <= 0) {
      want = ammo[SLOT.SIDEARM] > 0 || res[SLOT.SIDEARM] > 0 ? SLOT.SIDEARM : SLOT.MELEE;
    }
    b.wantSlot = want;
    if (want <= SLOT.SIDEARM && core.weapon === want && core.switchTo < 0 && core.reloadT === 0 && res[want] > 0) {
      const wd = want === SLOT.PRIMARY ? prim : WEAPONS.psik;
      // reload when empty, or when it is safe and the clip is half gone
      if (ammo[want] <= 0 || (!vis && tick - b.seenT > 50 && wd.clip > 0 && ammo[want] < wd.clip * 0.5)) b.pressReload = true;
    }

    // --- gadgets: herring, poop mine, herring rain ---------------------------------
    if (b.action === '' && tick >= b.actionCd && !hasSuper && tick >= b.holdUntil) {
      if (t !== undefined && ammo[SLOT.FISH] > 0 && d > 7.5 && d < 24 && (vis || tick - b.seenT < 90) && tick >= b.reactAt) {
        let grp = 0;
        if (vis) {
          for (let i = 0; i < players.length; i++) {
            const o = players[i];
            if (o.id === b.id || o.id === t.id || !o.alive) continue;
            if (Math.abs(o.core.pos.x - t.core.pos.x) + Math.abs(o.core.pos.z - t.core.pos.z) < 5) grp++;
          }
        }
        if (rng.chance(sk.fishChance * (vis ? 1 : 2.5) * (1 + grp))) this.startAction(b, 'fish', SLOT.FISH, core, b.seen.x, b.seen.y, b.seen.z, tick, 100);
      }
      if (b.action === '' && b.mineWish && ammo[SLOT.MINE] > 0 && core.onGround && !vis) this.startAction(b, 'mine', SLOT.MINE, core, pos.x, pos.y, pos.z, tick, 80);
      if (b.action === '' && b.ability === 'herring_rain' && core.abilityCd === 0 && vis && d > 10 && d < 40 && tick >= b.reactAt && this.rollAbility(b, tick)) {
        this.startAction(b, 'rain', -1, core, b.seen.x, b.seen.y, b.seen.z, tick, 50);
      }
    }
    b.mineWish = false;

    // --- class ability --------------------------------------------------------------
    if (core.abilityCd === 0 && !b.pressAbility && b.action === '') {
      let use = false;
      switch (b.ability) {
        case 'nine_lives':
          use = hpFrac < 0.45;
          break;
        case 'belly_bounce':
          use = vis && d < 3.6;
          break;
        case 'zoomies':
          use = (vis && d > 14) || (b.tgt >= 0 && !vis) || (b.goalKind === 'pickup' && hpFrac < 0.5);
          break;
        case 'red_dot':
          use = b.tgt < 0 && tick - b.lastVisT > 240;
          break;
        case 'box':
          use = hpFrac < 0.6 && !vis && tick - b.lastVisT > 45 && core.onGround;
          break;
        case 'milk_bowl':
          use = core.onGround && ((hpFrac < 0.6 && !vis) || hpFrac < 0.45);
          break;
        default:
          break;
      }
      if (use && this.rollAbility(b, tick)) {
        b.pressAbility = true;
        if (b.ability === 'box') {
          b.holdUntil = tick + secToTicks(CLASSES.cien.ability.durationS);
          b.holdFrom = tick;
          b.holdBox = true;
        } else if (b.ability === 'milk_bowl' && !vis) {
          b.bowlUntil = tick + 200;
          b.bx = pos.x;
          b.bz = pos.z;
        }
      }
    }
    if (b.bowlUntil > tick && hpFrac >= 1) b.bowlUntil = 0;

    // --- goals ----------------------------------------------------------------------
    if (b.goalKind !== 'none') {
      const gx = b.goal.x - pos.x;
      const gz = b.goal.z - pos.z;
      const close = gx * gx + gz * gz < (b.goalKind === 'pickup' ? 0.5 : 2.2) && Math.abs(b.goal.y - pos.y) < 2;
      const pathDone = b.path === null && !b.needPath;
      if (b.goalKind === 'enemy') {
        if (!vis && (close || pathDone)) {
          // he is gone
          b.tgt = -1;
          t = undefined;
          b.goalKind = 'none';
          b.goalAt = 0;
        }
      } else if (close || pathDone) {
        if (b.goalKind === 'pickup') {
          b.skipPick = b.goalIdx;
          b.skipPickUntil = tick + 90;
          b.mineWish = rng.chance(0.3 * sk.abilityChance);
        } else {
          b.mineWish = rng.chance(0.05 * sk.abilityChance);
        }
        b.goalKind = 'none';
        b.goalAt = 0;
        b.path = null;
      }
    }
    if (tick >= b.goalAt) {
      b.goalAt = tick + 20 + rng.int(14);
      const picks = this.map.pickups;
      const avail = this.avail;
      let bestI = -1;
      let bestS = 0;
      for (let i = 0; i < picks.length; i++) {
        const node = this.pickNode[i];
        if (!node || !avail[i] || (i === b.skipPick && tick < b.skipPickUntil)) continue;
        const kind = picks[i].kind;
        const val = this.pickValue(kind, p, core, hpFrac);
        if (val <= 0) continue;
        const s = val / (Math.hypot(node.x - pos.x, node.y - pos.y, node.z - pos.z) + 8);
        const thr = vis ? (weak && isHealth(kind) ? 1.5 : 4.5) : 1.3;
        if (s >= thr && s > bestS) {
          bestS = s;
          bestI = i;
        }
      }
      if (bestI >= 0) {
        const node = this.pickNode[bestI] as Vec3;
        this.setGoal(b, 'pickup', node.x, node.y, node.z, bestI);
      } else if (t !== undefined && tick >= b.noChaseUntil) {
        const q = vis ? t.core.pos : b.seen;
        this.setGoal(b, 'enemy', q.x, q.y, q.z, -1);
      } else if (b.goalKind !== 'roam') {
        this.roamGoal(b, players);
      }
    }

    // --- combat movement parameters ---------------------------------------------------
    if (vis && t !== undefined) {
      const wid = core.weapons[want];
      const wdef: WeaponDef = wid ? WEAPONS[wid] : prim;
      const rg = RANGES[wdef.id];
      b.local = b.goalKind !== 'pickup' && d <= Math.max(rg[1] * 1.15, 3);
      if (tick >= b.strafeAt) {
        b.strafe = b.strafe === 0 ? (rng.chance(0.5) ? 1 : -1) : rng.chance(0.8) ? -b.strafe : b.strafe;
        b.strafeAt = tick + 16 + rng.int(46);
      }
      b.radial = d > rg[1] ? 1 : d < rg[0] ? -1 : 0;
      if (b.local && core.onGround) {
        const ux = t.core.pos.x - pos.x;
        const uz = t.core.pos.z - pos.z;
        const l = Math.hypot(ux, uz) || 1;
        const nx = ux / l;
        const nz = uz / l;
        if (!this.safeMove(pos, nx, nz, b.radial, b.strafe)) {
          if (this.safeMove(pos, nx, nz, b.radial, -b.strafe)) b.strafe = -b.strafe;
          else if (b.radial !== 0 && this.safeMove(pos, nx, nz, b.radial, 0)) b.strafe = 0;
          else if (this.safeMove(pos, nx, nz, 0, b.strafe)) b.radial = 0;
          else {
            b.strafe = 0;
            b.radial = 0;
          }
        }
      }
      if (tick >= b.jumpAt) {
        const hoppy = core.classId === 'zmyk' || core.classId === 'cien';
        b.jumpAt = tick + (hoppy ? 45 + rng.int(100) : 150 + rng.int(300));
        if (!isScope(wdef) && d > 2.5) b.doJump = true;
      }
      if (tick >= b.crouchUntil + 90 && d > 14 && wdef.kind === 'hitscan' && rng.chance(0.06)) b.crouchUntil = tick + 25 + rng.int(40);
    } else {
      b.local = false;
    }

    // --- idle fun -------------------------------------------------------------------
    if (b.tgt < 0 && tick - b.lastVisT > 360 && tick >= b.idleEmoteAt && b.emoteAt < 0 && b.action === '') {
      b.idleEmoteAt = tick + 500 + rng.int(900);
      if (nearD < 25 && rng.chance(0.5)) {
        b.emote = IDLE_EMOTES[rng.int(IDLE_EMOTES.length)];
        b.emoteAt = tick;
        b.emoteHold = 50 + rng.int(30);
      } else {
        this.say(b, 'idle', 0.15);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Path following
  // -------------------------------------------------------------------------

  /** Steers along the path. Writes this.mx / this.mz / this.wantJump / this.wpDy. False when there is nothing to follow. */
  private follow(b: Bot, core: PlayerCore): boolean {
    const path = b.path;
    if (!path) return false;
    const pos = core.pos;
    let guard = 0;
    while (b.pi < path.length && guard++ < 4) {
      const wp = path[b.pi];
      const dx = wp.x - pos.x;
      const dz = wp.z - pos.z;
      const dy = wp.y - pos.y;
      const d2 = dx * dx + dz * dz;
      const level = dy < 0.7 && dy > -3;
      let reached = level && d2 < 0.3;
      if (!reached && level && b.pi > 0 && d2 < 2.25) {
        const pv = path[b.pi - 1];
        reached = (pos.x - wp.x) * (wp.x - pv.x) + (pos.z - wp.z) * (wp.z - pv.z) > 0;
      }
      if (!reached) break;
      b.pi++;
    }
    if (b.pi >= path.length) {
      b.path = null;
      return false;
    }
    const wp = path[b.pi];
    const dx = wp.x - pos.x;
    const dz = wp.z - pos.z;
    const dy = wp.y - pos.y;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d > 0.001) {
      this.mx = dx / d;
      this.mz = dz / d;
    } else {
      this.mx = 0;
      this.mz = 0;
    }
    this.wpDy = dy;
    if (core.onGround) {
      if (dy > 0.65 && d < 1.8) this.wantJump = true;
    } else if (core.jumpsUsed < core.maxJumps && core.vel.y < 0.5 && dy > 0.4 && d < 3) {
      this.wantJump = true;
    }
    return true;
  }

  // -------------------------------------------------------------------------
  // Every tick: steering, aim, trigger
  // -------------------------------------------------------------------------

  private act(b: Bot, p: SimPlayerView, tick: number): void {
    const sk = this.skill;
    const sim = this.sim;
    const rng = b.rng;
    const core = p.core;
    const pos = core.pos;
    const cmd = b.cmd;
    const last = core.lastButtons;

    let t: SimPlayerView | undefined = b.tgt >= 0 ? sim.getPlayer(b.tgt) : undefined;
    if (t === undefined || !t.alive) {
      t = undefined;
      b.tgt = -1;
      b.vis = false;
    }
    const vis = b.vis && t !== undefined;

    // --- gadget bookkeeping -----------------------------------------------------
    if (b.action !== '') {
      const slot = b.action === 'fish' ? SLOT.FISH : SLOT.MINE;
      const used = b.action !== 'rain' && core.ammo[slot] < b.actionAmmo;
      if (used || tick >= b.actionUntil || (b.action === 'mine' && vis)) {
        if (used && b.action === 'mine') this.say(b, 'poop', 0.15);
        b.action = '';
        b.actionCd = tick + 200 + rng.int(200);
      }
    }

    // --- holds (emotes, box disguise) ----------------------------------------------
    let hold = tick < b.holdUntil;
    if (hold) {
      if (b.holdBox && tick > b.holdFrom + 12 && core.abilityT === 0) hold = false;
      else if (vis && t !== undefined && tick >= b.reactAt && (!b.holdBox || Math.hypot(t.core.pos.x - pos.x, t.core.pos.z - pos.z) < 14)) hold = false;
      if (!hold) b.holdUntil = 0;
    }
    if (b.emoteAt >= 0 && tick >= b.emoteAt) {
      if (tick > b.emoteAt + 40 || (vis && tick >= b.reactAt)) {
        b.emoteAt = -1;
      } else if (core.onGround && b.action === '' && !hold) {
        cmd.emote = b.emote;
        b.holdUntil = tick + b.emoteHold;
        b.holdFrom = tick;
        b.holdBox = false;
        b.emoteAt = -1;
        hold = true;
      }
    }

    // --- movement ------------------------------------------------------------------
    let mx = 0;
    let mz = 0;
    let jump = false;
    let pathMove = false;
    const speed = Math.hypot(core.vel.x, core.vel.z);
    this.wantJump = false;
    this.wpDy = 0;
    const localFight = vis && b.local && t !== undefined;
    if (!hold) {
      if (tick < b.bowlUntil && !vis) {
        // Babcia guards her milk bowl for a moment (but keeps shuffling)
        const dx = b.bx - pos.x;
        const dz = b.bz - pos.z;
        const l = Math.hypot(dx, dz);
        if (l > 1.3) {
          mx = dx / l;
          mz = dz / l;
        } else {
          mx = Math.cos(tick * 0.045);
          mz = Math.sin(tick * 0.045);
          if (!this.safeAt(pos.x + mx, pos.z + mz, pos.y)) {
            mx = 0;
            mz = 0;
          }
        }
      } else if (localFight && t !== undefined) {
        const ux = t.core.pos.x - pos.x;
        const uz = t.core.pos.z - pos.z;
        const l = Math.hypot(ux, uz) || 1;
        mx = (ux / l) * b.radial - (uz / l) * b.strafe;
        mz = (uz / l) * b.radial + (ux / l) * b.strafe;
        const ml = Math.hypot(mx, mz);
        if (ml > 0.01) {
          mx /= ml;
          mz /= ml;
          // bumped into something: strafe the other way
          if (core.onGround && speed < 1) {
            if (++b.slowT > 10) {
              b.strafe = -b.strafe;
              b.slowT = 0;
            }
          } else {
            b.slowT = 0;
          }
        }
        if (b.doJump && core.onGround) jump = true;
        b.doJump = false;
      } else {
        if (b.goalKind !== 'none' && (b.needPath || tick >= b.repathAt) && core.onGround && this.pathBudget > 0) {
          this.pathBudget--;
          const path = this.nav.findPath(pos, b.goal, 6000);
          b.needPath = false;
          b.repathAt = tick + (b.goalKind === 'enemy' ? 60 + rng.int(45) : 150 + rng.int(60));
          if (path && path.length > 0) {
            b.path = path;
            b.pi = path.length > 1 ? 1 : 0;
          } else {
            if (b.goalKind === 'pickup') {
              b.skipPick = b.goalIdx;
              b.skipPickUntil = tick + 600;
            } else if (b.goalKind === 'enemy') {
              b.noChaseUntil = tick + 120;
            }
            b.path = null;
            b.goalKind = 'none';
            b.goalAt = 0;
          }
        }
        pathMove = this.follow(b, core);
        if (pathMove) {
          mx = this.mx;
          mz = this.mz;
          jump = this.wantJump;
          // blocked by something low: hop over it
          if (core.onGround && speed < 1.2) {
            if (++b.slowT > 12) {
              jump = true;
              b.slowT = 0;
            }
          } else {
            b.slowT = 0;
          }
        }
      }
    }

    // --- stuck detection ------------------------------------------------------------
    if (pathMove) b.moveTicks++;
    if (tick >= b.stuckAt) {
      const moved = Math.hypot(pos.x - b.sx, pos.z - b.sz);
      if (b.moveTicks > 60 && moved < 0.5) {
        b.stuckN++;
        const ang = rng.next() * Math.PI * 2;
        b.ux = Math.cos(ang);
        b.uz = Math.sin(ang);
        b.unstuckUntil = tick + 26;
        if (b.stuckN >= 4) {
          // still stuck after ~6 s: go somewhere else entirely
          const q = this.nav.randomPoint(rng.next());
          b.tgt = -1;
          b.noChaseUntil = tick + 180;
          this.setGoal(b, 'roam', q.x, q.y, q.z, -1);
          b.needPath = true;
          b.goalAt = tick + 120;
          b.stuckN = 0;
        } else if (b.goalKind === 'enemy') {
          b.needPath = true;
        } else {
          if (b.goalKind === 'pickup') {
            b.skipPick = b.goalIdx;
            b.skipPickUntil = tick + 600;
          }
          b.goalKind = 'none';
          b.goalAt = 0;
          b.path = null;
        }
      } else if (moved >= 0.5) {
        b.stuckN = 0;
      }
      b.sx = pos.x;
      b.sz = pos.z;
      b.stuckAt = tick + 90;
      b.moveTicks = 0;
    }
    if (tick < b.unstuckUntil && !hold) {
      mx = b.ux;
      mz = b.uz;
      if (tick === b.unstuckUntil - 25 || tick === b.unstuckUntil - 12) jump = true;
    }

    // --- aim -------------------------------------------------------------------------
    const ex = pos.x;
    const ey = pos.y + EYE_HEIGHT + (EYE_CROUCH_HEIGHT - EYE_HEIGHT) * core.crouch;
    const ez = pos.z;
    const wid = core.weapons[core.weapon];
    const def: WeaponDef = wid ? WEAPONS[wid] : WEAPONS.psik;
    let wantYaw = b.yaw;
    let wantPitch = 0;
    let k = 6;
    let aimed = false;
    let d = 0;
    if (b.action === 'fish' || b.action === 'rain') {
      const ap = b.actionPos;
      if (vis && t !== undefined) {
        const lead = b.action === 'fish' ? 0.5 : 0.25;
        ap.x = t.core.pos.x + t.core.vel.x * lead;
        ap.y = t.core.pos.y;
        ap.z = t.core.pos.z + t.core.vel.z * lead;
      }
      const ax = ap.x - ex;
      const az = ap.z - ez;
      const ay = ap.y + 0.1 - ey;
      const dxz = Math.hypot(ax, az);
      d = Math.hypot(dxz, ay);
      wantYaw = Math.atan2(-ax, -az);
      if (b.action === 'fish') {
        const pd = WEAPONS.sledz.projectile;
        const pitch = pd ? ballisticPitch(dxz, ay, pd.speed, GRAVITY * pd.gravity * this.mapG) : NaN;
        if (pitch !== pitch) {
          b.action = '';
          b.actionCd = tick + 120;
        } else {
          wantPitch = pitch;
        }
      } else {
        wantPitch = Math.atan2(ay, dxz);
      }
      k = sk.stiff;
      aimed = true;
    } else if (t !== undefined && (vis || tick - b.seenT < 25) && !hold) {
      const tc = t.core;
      let ax = tc.pos.x - ex;
      let az = tc.pos.z - ez;
      const useHead = (b.head || b.headOnly) && def.pellets <= 1 && def.projectile === undefined && def.kind !== 'melee';
      let ay = tc.pos.y + (useHead || b.headOnly ? HEAD_CENTER_Y + (HEAD_CENTER_CROUCH_Y - HEAD_CENTER_Y) * tc.crouch : 0.62) - ey;
      let dxz = Math.sqrt(ax * ax + az * az);
      const pd = def.projectile;
      if (pd !== undefined) {
        const time = dxz / pd.speed;
        ax += tc.vel.x * time;
        az += tc.vel.z * time;
        if (!tc.onGround) ay += tc.vel.y * time * 0.5;
        else if (pd.splashRadius > 0 && dxz > 5 && !b.headOnly) ay = tc.pos.y + 0.12 - ey;
        dxz = Math.sqrt(ax * ax + az * az);
        const pitch = ballisticPitch(dxz, ay, pd.speed, GRAVITY * pd.gravity * this.mapG);
        wantPitch = pitch === pitch ? pitch : 0.5;
      } else {
        wantPitch = Math.atan2(ay, dxz);
      }
      d = Math.sqrt(dxz * dxz + ay * ay);
      wantYaw = Math.atan2(-ax, -az);
      // aim noise: shrinks while tracking, grows with target speed and distance
      if (tick >= b.noiseAt) {
        const track = clamp(1.7 - (tick - b.tgtSince) / 150, 0.65, 1.7);
        const amp = sk.noise * (1 + (Math.abs(tc.vel.x) + Math.abs(tc.vel.z)) * 0.07 + d * 0.012) * track;
        b.nYawT = (rng.next() + rng.next() + rng.next() - 1.5) * 1.15 * amp;
        b.nPitchT = (rng.next() + rng.next() + rng.next() - 1.5) * 0.7 * amp;
        b.noiseAt = tick + 10 + rng.int(14);
      }
      b.nYaw += (b.nYawT - b.nYaw) * 0.12;
      b.nPitch += (b.nPitchT - b.nPitch) * 0.12;
      wantYaw += b.nYaw;
      wantPitch += b.nPitch;
      if (sk.recoilComp > 0 && core.shots > 0.5 && def.kind === 'hitscan' && def.auto) {
        const r = shotRecoil(def, Math.floor(core.shots), cmd.seq, this.recoil);
        wantYaw -= r[0] * sk.recoilComp;
        wantPitch -= r[1] * sk.recoilComp;
      }
      k = sk.stiff;
      aimed = true;
    } else if (!hold) {
      // roaming gaze: follow the path with small glances
      if (tick < b.lookUntil) {
        wantYaw = b.lookYaw;
      } else if (b.tgt >= 0 && Math.hypot(b.seen.x - ex, b.seen.z - ez) < 14) {
        wantYaw = Math.atan2(-(b.seen.x - ex), -(b.seen.z - ez));
        wantPitch = clamp(Math.atan2(b.seen.y + 0.7 - ey, Math.hypot(b.seen.x - ex, b.seen.z - ez)), -0.6, 0.6);
      } else if (mx !== 0 || mz !== 0) {
        if (tick >= b.glanceAt) {
          b.glance = rng.chance(0.55) ? (rng.next() - 0.5) * 1.5 : 0;
          b.glanceAt = tick + 40 + rng.int(110);
        }
        wantYaw = Math.atan2(-mx, -mz) + b.glance;
        wantPitch = clamp(this.wpDy * 0.1, -0.3, 0.3);
      }
    }
    if (hold) {
      b.yawV = 0;
      b.pitchV = 0;
    } else {
      const eyaw = angleDiff(b.yaw, wantYaw);
      b.yawV = clamp(b.yawV + (k * k * eyaw - 2 * k * b.yawV) * DT, -sk.turnRate, sk.turnRate);
      b.yaw = wrapAngle(b.yaw + b.yawV * DT);
      const ep = clamp(wantPitch, -1.4, 1.4) - b.pitch;
      b.pitchV = clamp(b.pitchV + (k * k * ep - 2 * k * b.pitchV) * DT, -sk.turnRate, sk.turnRate);
      b.pitch = clamp(b.pitch + b.pitchV * DT, -1.4, 1.4);
    }
    b.aimErr = aimed ? Math.hypot(angleDiff(b.yaw, wantYaw), wantPitch - b.pitch) : 9;

    // --- trigger + buttons -------------------------------------------------------------
    let buttons = 0;
    const equipped = core.switchTo < 0;
    if (!hold) {
      if (b.action === 'fish') {
        if (core.weapon === SLOT.FISH && equipped && b.aimErr < 0.07 && (last & BTN.FIRE) === 0 && core.fireCd <= 0) {
          // never throw into a wall right in front of the nose
          const cp = Math.cos(b.pitch);
          const eye = this.eye;
          const a = this.a;
          eye.x = ex;
          eye.y = ey;
          eye.z = ez;
          a.x = ex - Math.sin(b.yaw) * cp * 3.2;
          a.y = ey + Math.sin(b.pitch) * 3.2;
          a.z = ez - Math.cos(b.yaw) * cp * 3.2;
          if (sim.world.lineOfSight(eye, a)) {
            buttons |= BTN.FIRE;
          } else {
            b.action = '';
            b.actionCd = tick + 150;
          }
        }
      } else if (b.action === 'mine') {
        if (core.weapon === SLOT.MINE && equipped && core.onGround && (last & BTN.FIRE) === 0 && core.fireCd <= 0) buttons |= BTN.FIRE;
      } else if (b.action === 'rain') {
        if (vis && b.aimErr < 0.07) {
          b.pressAbility = true;
          b.action = '';
          b.actionCd = tick + 120;
        }
      } else if (vis && aimed && tick >= b.reactAt && equipped && core.weapon === b.wantSlot && core.reloadT === 0) {
        const melee = def.kind === 'melee';
        let tol = melee ? 0.45 : d > 0.5 ? Math.max(0.035, 0.5 / d) : 0.5;
        if (def.pellets > 1 || def.spinUpS > 0) tol *= 1.7;
        const inRange = melee ? d < def.range + 0.2 : d < def.range && (def.pellets <= 1 || d < 17);
        if (b.aimErr < tol && inRange) {
          if (def.auto) {
            let fire = true;
            const [on, off] = sk.burst;
            const far = def.kind === 'hitscan' && def.spinUpS === 0 && d > 20;
            if (far || on > 0) {
              // short bursts: tap fire at range, and a pause to catch breath that a person can use
              if (tick >= b.burstNext) {
                b.burstEnd = tick + (far ? 10 + rng.int(14) : on + rng.int((on >> 1) + 1));
                b.burstNext = b.burstEnd + Math.max(far ? 12 + rng.int(14) : 0, off > 0 ? off + rng.int((off >> 1) + 1) : 0);
              }
              fire = tick < b.burstEnd;
            }
            if (fire) buttons |= BTN.FIRE;
          } else if ((last & BTN.FIRE) === 0 && core.fireCd <= 0 && tick >= b.semiAt) {
            if (!isScope(def) || d < 10 || (core.zoom && speed < 1.2)) {
              buttons |= BTN.FIRE;
              b.semiAt = tick + 2 + rng.int(5) + (sk.burst[1] >> 1);
            }
          }
        }
      }
      if (b.action === '') {
        // spin the minigun up early, scope the laser and stand still for the shot
        if (def.spinUpS > 0 && tick - b.seenT < 180) buttons |= BTN.ALT;
        if (isScope(def) && vis && d > 10 && core.weapon === b.wantSlot) {
          buttons |= BTN.ALT;
          if (core.fireCd <= 24 && core.reloadT === 0 && core.ammo[core.weapon] > 0 && tick >= b.unstuckUntil) {
            mx = 0;
            mz = 0;
            jump = false;
          }
        }
      }
      if (jump && (last & BTN.JUMP) === 0) buttons |= BTN.JUMP;
      if (vis && tick < b.crouchUntil) buttons |= BTN.CROUCH;
      if (b.pressReload) {
        if ((last & BTN.RELOAD) === 0 && buttons === (buttons & ~BTN.FIRE)) buttons |= BTN.RELOAD;
        b.pressReload = false;
      }
    }
    if (b.pressAbility) {
      if (core.abilityCd === 0 && (last & BTN.ABILITY) === 0) buttons |= BTN.ABILITY;
      b.pressAbility = false;
    }

    // --- write the command ---------------------------------------------------------------
    if (hold) {
      mx = 0;
      mz = 0;
    }
    const sy = Math.sin(b.yaw);
    const cy = Math.cos(b.yaw);
    cmd.moveZ = -mx * sy - mz * cy;
    cmd.moveX = mx * cy - mz * sy;
    cmd.yaw = b.yaw;
    cmd.pitch = b.pitch;
    cmd.buttons = buttons;
    cmd.weapon = b.action === 'fish' ? SLOT.FISH : b.action === 'mine' ? SLOT.MINE : b.wantSlot;
  }
}
