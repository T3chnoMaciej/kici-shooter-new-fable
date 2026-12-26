/**
 * Kici-Shooter 67 - public API contracts of the shared (client + server) modules.
 *
 * Each module below is implemented in its own file and MUST export exactly the
 * functions / classes described here (the implementing file may export more).
 * Types only - no logic in this file.
 *
 *   collision.ts    buildCollisionWorld(map): CollisionWorld
 *   movement.ts     stepMovement(core, cmd, world, out): void
 *   nav.ts          buildNavGraph(map, world): NavGraph
 *   weapon-step.ts  stepWeapons(core, cmd, out): void ; currentSpread(core): number
 *   player-step.ts  createPlayerCore(classId), newStepOutput(), resetStepOutput(out),
 *                   stepPlayer(core, cmd, world, out), eyePosition(core, out), viewDir(yaw, pitch, out)
 *   sim.ts          class GameSim implements IGameSim
 *   bots.ts         class BotManager implements IBotManager
 *   room.ts         class RoomCore implements IRoomCore
 *   maps/index.ts   MAPS: Record<string, MapDef>, MAP_IDS: string[], getMap(id): MapDef
 *   texts.ts        narrator lines, bot names, bot chat, kill feed phrases (see docs/ARCHITECTURE.md)
 */
import type { Kits } from './gunsmith';
import type {
  BotLevel,
  ClassId,
  ClientMsg,
  Cosmetics,
  EntityNet,
  GameEvent,
  InputCmd,
  JoinInfo,
  MapDef,
  MatchNet,
  MatchResult,
  PlayerCore,
  PlayerNet,
  RoomInfo,
  RoomOptions,
  RosterEntry,
  SelfNet,
  ServerMsg,
  StepOutput,
  Vec3,
} from './types';

// ---------------------------------------------------------------------------
// collision.ts
// ---------------------------------------------------------------------------

export interface RayHit {
  /** Distance along the ray. */
  t: number;
  point: Vec3;
  normal: Vec3;
  /** Index into MapDef.solids. */
  solid: number;
}

export interface MoveResult {
  onGround: boolean;
  /** Y of the ground normal under the player (1 = flat). */
  groundNormalY: number;
  /** True if horizontal movement was blocked by a wall this step. */
  hitWall: boolean;
  /** True if the head hit a ceiling. */
  hitCeiling: boolean;
}

/** Static collision world for one map (boxes, ramps, cylinders). Immutable after build; cheap to query (uses a spatial grid). */
export interface CollisionWorld {
  readonly map: MapDef;
  /** Ray against the static world. `dir` must be normalised. Returns nearest hit or null. */
  raycast(origin: Vec3, dir: Vec3, maxDist: number): RayHit | null;
  /** True if nothing solid is between a and b. */
  lineOfSight(a: Vec3, b: Vec3): boolean;
  /** Sweeps a sphere from `from` to `to`. Returns first hit (point = sphere centre at impact) or null. */
  sweepSphere(from: Vec3, to: Vec3, radius: number): RayHit | null;
  /**
   * Moves a vertical cylinder (pos = feet centre) by vel*dt with collide-and-slide,
   * step-up (<= stepHeight, only when grounded) and walkable slopes. Mutates pos and vel
   * (velocity is clipped against what was hit). Never tunnels at speeds <= 60 m/s.
   */
  moveCylinder(pos: Vec3, vel: Vec3, radius: number, height: number, dt: number, stepHeight: number, wasOnGround: boolean): MoveResult;
  /** True if a cylinder at pos intersects any solid. */
  overlapsCylinder(pos: Vec3, radius: number, height: number): boolean;
  /** Highest standable surface Y at (x, z) that is <= fromY (+small epsilon), or null if none (void). */
  groundHeight(x: number, z: number, fromY: number): number | null;
}

// ---------------------------------------------------------------------------
// nav.ts
// ---------------------------------------------------------------------------

export interface NavGraph {
  /** Number of nodes (for debugging / tests). */
  readonly size: number;
  /**
   * Path of waypoints (feet positions) from `from` to `to`, both snapped to the nearest
   * nav node. Returns null when unreachable. The path may use drops, jump pads and teleporters.
   * `maxNodes` caps A* expansion.
   */
  findPath(from: Vec3, to: Vec3, maxNodes?: number): Vec3[] | null;
  /** Random reachable standable position (uniform over nodes of the largest connected component). r in [0,1). */
  randomPoint(r: number): Vec3;
  /** Nearest nav node position to p (or null if the map has no nodes near). */
  nearest(p: Vec3): Vec3 | null;
  /** True if the nav node nearest to p belongs to the main connected component. */
  isReachable(p: Vec3): boolean;
}

// ---------------------------------------------------------------------------
// sim.ts
// ---------------------------------------------------------------------------

export interface SimOptions {
  map: MapDef;
  /** Match length in seconds. */
  matchS: number;
  fragLimit: number;
  /** Deterministic RNG seed. */
  seed: number;
  /** All map ids that may be offered in the end-of-match vote. */
  mapPool: string[];
  /** Christmas event match: the First Star brings presents (xmas.ts). */
  xmas?: boolean;
  /** Skip the warmup countdown (tests). */
  noWarmup?: boolean;
}

export interface AddPlayerInfo {
  name: string;
  classId: ClassId;
  cosmetics: Cosmetics;
  bot: boolean;
  level: number;
  /** Tuned guns (gunsmith.ts), already sanitised. */
  kits?: Kits;
  /** Bots: damage multiplier against people. */
  harm?: number;
}

/** Read-only view of a simulated player, exposed for bots / room / tests. */
export interface SimPlayerView {
  readonly id: number;
  readonly name: string;
  readonly bot: boolean;
  readonly core: PlayerCore;
  readonly hp: number;
  readonly armor: number;
  readonly alive: boolean;
  readonly kills: number;
  readonly deaths: number;
  readonly score: number;
  readonly streak: number;
  /** PF bitmask as replicated. */
  readonly flags: number;
  /** PW bitmask as replicated. */
  readonly pw: number;
}

export interface IGameSim {
  readonly tick: number;
  readonly map: MapDef;
  readonly world: CollisionWorld;
  /** Adds a player (spawns immediately if the match is live, else at phase start). Returns the new id (small ints, never reused within a sim). */
  addPlayer(info: AddPlayerInfo): number;
  removePlayer(id: number): void;
  /** Class change takes effect on next respawn (immediately if dead / warmup). */
  setClass(id: number, classId: ClassId): void;
  setCosmetics(id: number, cosmetics: Cosmetics): void;
  /** New gun levels / attachments (sanitised): from the next respawn, at once for a cat still on the starting line. */
  setKits(id: number, kits: Kits): void;
  setPing(id: number, ms: number): void;
  /** Sets the command the player will use on the next step(). If none is set for a tick the previous one is repeated (with edge-triggered fields cleared). */
  setInput(id: number, cmd: InputCmd): void;
  /** Advances the simulation by one tick. */
  step(): void;
  /** Returns and clears events produced since the last call. */
  drainEvents(): GameEvent[];
  getPlayer(id: number): SimPlayerView | undefined;
  getPlayers(): SimPlayerView[];
  // --- replication helpers (fresh plain objects, numbers rounded sensibly) ---
  playersNet(): PlayerNet[];
  entsNet(): EntityNet[];
  pickupsNet(): number[];
  matchNet(): MatchNet;
  selfNet(id: number): SelfNet | null;
  roster(): RosterEntry[];
  /** Increments whenever roster() content changed (join/leave/class/score). */
  readonly rosterVersion: number;
  // --- match flow ---
  vote(id: number, optionIdx: number): void;
  chat(id: number, text: string): void;
  /** Available once phase is 'end' or later. */
  result(id: number): MatchResult;
  /** True once the vote phase finished; `nextMapId` then holds the winner. The owner must then build a new sim. */
  readonly finished: boolean;
  readonly nextMapId: string;
}

// ---------------------------------------------------------------------------
// bots.ts
// ---------------------------------------------------------------------------

export interface IBotManager {
  /** Number of bots currently controlled. */
  readonly count: number;
  /** Adds a bot player to the sim (random meme name + random class unless given). Returns its id. */
  addBot(classId?: ClassId): number;
  /** Removes one bot (the lowest scoring) from the sim. Returns false if there are none. */
  removeBot(): boolean;
  /** Call once per tick BEFORE sim.step(): computes and sets every bot's InputCmd, bot chat, bot votes, bot emotes. */
  update(): void;
}

// ---------------------------------------------------------------------------
// room.ts  (transport-agnostic room: used by the WebSocket server AND the offline loopback)
// ---------------------------------------------------------------------------

export interface RoomHooks {
  /** Deliver a message to one client. */
  send(clientId: number, msg: ServerMsg): void;
  /** Called once per finished match for every human (leaderboard persistence). */
  onResult?(clientId: number, join: JoinInfo, result: MatchResult): void;
}

export interface IRoomCore {
  readonly id: string;
  readonly opts: RoomOptions;
  readonly humanCount: number;
  info(): RoomInfo;
  /** Adds a human client; sends it a 'joined' message. clientId is transport level (not the sim player id). */
  addClient(clientId: number, join: JoinInfo): void;
  removeClient(clientId: number): void;
  /** Handles in-room messages: 'in', 'chat', 'vote', 'class', 'cosmetics', 'ping'. */
  handle(clientId: number, msg: ClientMsg): void;
  /** Runs exactly one simulation tick (inputs -> bots -> sim.step -> snapshots / roster / results / map rotation). */
  tick(): void;
}

export type { BotLevel };
