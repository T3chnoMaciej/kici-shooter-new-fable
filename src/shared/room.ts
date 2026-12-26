/**
 * Kici-Shooter 67 - transport-agnostic game room.
 *
 * A RoomCore owns one GameSim, its bots and the human clients, and talks to the outside world only
 * through ClientMsg / ServerMsg. The dedicated server feeds it from WebSockets, offline play runs
 * the very same class in-process through a loopback, so there is exactly one game code path.
 *
 * Pure TS: no DOM / Node imports.
 */
import type { IRoomCore, RoomHooks } from './api';
import { BotManager } from './bots';
import { MAX_PLAYERS, SNAPSHOT_EVERY, TICK_RATE } from './constants';
import { MAP_IDS, getMap } from './maps';
import { sanitizeKits } from './gunsmith';
import { hash32 } from './math';
import { sanitizeName } from './protocol';
import { GameSim } from './sim';
import type { ClientMsg, GameEvent, InputCmd, JoinInfo, MatchPhase, RoomInfo, RoomOptions, ServerMsg } from './types';
import { xmasActive } from './xmas';

/** Longest input queue kept per client (older commands are dropped). */
const MAX_QUEUE = 12;
/** Above this queue length the room consumes two commands per tick to catch up. */
const CATCHUP_QUEUE = 4;
/** Roster messages are sent at most this often (ticks). */
const ROSTER_MIN_TICKS = Math.round(TICK_RATE / 4);

interface RoomClient {
  readonly id: number;
  readonly join: JoinInfo;
  /** Sim player id (changes on every map rotation). */
  playerId: number;
  queue: InputCmd[];
  /** Highest InputCmd.seq accepted into the queue. */
  lastQueued: number;
  /** Last InputCmd.seq handed to the sim. */
  ack: number;
  /** Events since the last snapshot sent to this client. */
  events: GameEvent[];
  ping: number;
  resultSent: boolean;
}

export class RoomCore implements IRoomCore {
  readonly id: string;
  readonly opts: RoomOptions;

  private readonly hooks: RoomHooks;
  private readonly clients = new Map<number, RoomClient>();
  /** Same clients as `clients`, as an array for allocation-free iteration. */
  private readonly list: RoomClient[] = [];
  private readonly seed: number;
  private matchNo = 0;
  private sim!: GameSim;
  private bots!: BotManager;
  private phase: MatchPhase = 'warmup';
  private rosterSeen = 0;
  private rosterTick = 0;

  /**
   * @param seed optional deterministic seed (map choice, sim, bots); random when omitted.
   */
  constructor(id: string, opts: RoomOptions, hooks: RoomHooks, seed?: number) {
    this.id = id;
    const maxPlayers = clampInt(opts.maxPlayers, 1, MAX_PLAYERS, MAX_PLAYERS);
    this.opts = {
      name: typeof opts.name === 'string' ? opts.name : '',
      mapId: typeof opts.mapId === 'string' ? opts.mapId : '',
      maxPlayers,
      fillBots: clampInt(opts.fillBots, 0, maxPlayers, 0),
      botLevel: opts.botLevel === 'kociak' || opts.botLevel === 'sigma' ? opts.botLevel : 'dachowiec',
      private: opts.private === true,
      matchS: Number.isFinite(opts.matchS) && opts.matchS > 0 ? opts.matchS : 367,
      fragLimit: clampInt(opts.fragLimit, 1, 1000, 30),
    };
    this.hooks = hooks;
    this.seed = seed !== undefined && Number.isFinite(seed) ? seed | 0 : (Math.random() * 0x7fffffff) | 0;
    this.startSim(this.opts.mapId);
    this.balanceBots();
  }

  get humanCount(): number {
    return this.list.length;
  }

  /** Current match phase. */
  get matchPhase(): MatchPhase {
    return this.phase;
  }

  /** Id of the map being played. */
  get mapId(): string {
    return this.sim.map.id;
  }

  /** Current simulation tick. */
  get tickNo(): number {
    return this.sim.tick;
  }

  /** True while a human seat is free. */
  canJoin(): boolean {
    return this.list.length < this.opts.maxPlayers;
  }

  info(): RoomInfo {
    return {
      id: this.id,
      name: this.opts.name,
      mapId: this.sim.map.id,
      players: this.list.length,
      bots: this.bots.count,
      maxPlayers: this.opts.maxPlayers,
      phase: this.phase,
      private: this.opts.private,
    };
  }

  addClient(clientId: number, join: JoinInfo): void {
    if (this.clients.has(clientId)) return;
    const c: RoomClient = {
      id: clientId,
      join: {
        name: sanitizeName(join.name),
        profileId: join.profileId,
        classId: join.classId,
        cosmetics: { hat: join.cosmetics.hat, skin: join.cosmetics.skin, title: join.cosmetics.title },
        level: join.level,
        kits: sanitizeKits(join.kits),
      },
      playerId: -1,
      queue: [],
      lastQueued: 0,
      ack: 0,
      events: [],
      ping: 0,
      // somebody who walks in during the ceremony did not play this match
      resultSent: this.phase === 'end' || this.phase === 'vote',
    };
    this.clients.set(clientId, c);
    this.list.push(c);
    this.balanceBots(); // a bot yields its seat first
    c.playerId = this.addHuman(c);
    this.sendJoined(c);
  }

  removeClient(clientId: number): void {
    const c = this.clients.get(clientId);
    if (!c) return;
    this.clients.delete(clientId);
    const idx = this.list.indexOf(c);
    if (idx >= 0) this.list.splice(idx, 1);
    this.sim.removePlayer(c.playerId);
    this.balanceBots();
  }

  handle(clientId: number, msg: ClientMsg): void {
    const c = this.clients.get(clientId);
    if (!c || !msg) return;
    const sim = this.sim;
    switch (msg.t) {
      case 'in': {
        const cmds = msg.cmds;
        if (!Array.isArray(cmds)) return;
        const q = c.queue;
        for (let i = 0; i < cmds.length; i++) {
          const cmd = cmds[i];
          if (!cmd || !(cmd.seq > c.lastQueued)) continue; // duplicates / reordered / NaN
          c.lastQueued = cmd.seq;
          q.push(cmd);
          if (q.length > MAX_QUEUE) q.shift();
        }
        break;
      }
      case 'chat':
        if (typeof msg.text === 'string') sim.chat(c.playerId, msg.text);
        break;
      case 'vote':
        sim.vote(c.playerId, msg.idx);
        break;
      case 'class':
        c.join.classId = msg.classId;
        sim.setClass(c.playerId, msg.classId);
        break;
      case 'cosmetics':
        if (msg.cosmetics) {
          c.join.cosmetics = { hat: msg.cosmetics.hat, skin: msg.cosmetics.skin, title: msg.cosmetics.title };
          sim.setCosmetics(c.playerId, c.join.cosmetics);
        }
        break;
      case 'kits':
        c.join.kits = sanitizeKits(msg.kits);
        sim.setKits(c.playerId, c.join.kits);
        break;
      case 'ping':
        if (typeof msg.rtt === 'number' && Number.isFinite(msg.rtt)) {
          c.ping = msg.rtt;
          sim.setPing(c.playerId, msg.rtt);
        }
        this.hooks.send(c.id, { t: 'pong', c: msg.c, tick: sim.tick });
        break;
      default:
        break; // lobby messages are handled by the transport layer
    }
  }

  tick(): void {
    const sim = this.sim;
    const list = this.list;

    // --- inputs: one command per tick, two when a client's queue has grown ----
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const q = c.queue;
      if (q.length === 0) continue; // the sim repeats the previous command
      if (q.length > CATCHUP_QUEUE) q.shift();
      const cmd = q.shift() as InputCmd;
      sim.setInput(c.playerId, cmd);
      c.ack = cmd.seq;
    }

    this.bots.update();
    sim.step();

    // --- events ---------------------------------------------------------------
    const events = sim.drainEvents();
    let ended = false;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.t === 'phase') {
        if (ev.phase === 'end' && this.phase !== 'end') ended = true;
        this.phase = ev.phase;
      }
      for (let j = 0; j < list.length; j++) list[j].events.push(ev);
    }

    // --- snapshots (shared parts are built once) ------------------------------
    if (sim.tick % SNAPSHOT_EVERY === 0 && list.length > 0) {
      const players = sim.playersNet();
      const ents = sim.entsNet();
      const pickups = sim.pickupsNet();
      const match = sim.matchNet();
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const evs = c.events;
        c.events = [];
        this.hooks.send(c.id, { t: 'snap', s: { tick: sim.tick, ack: c.ack, you: sim.selfNet(c.playerId), players, ents, pickups, match, events: evs } });
      }
    }

    // --- roster ---------------------------------------------------------------
    if (sim.rosterVersion !== this.rosterSeen && sim.tick - this.rosterTick >= ROSTER_MIN_TICKS) {
      this.rosterSeen = sim.rosterVersion;
      this.rosterTick = sim.tick;
      if (list.length > 0) {
        const msg: ServerMsg = { t: 'roster', roster: sim.roster() };
        for (let i = 0; i < list.length; i++) this.hooks.send(list[i].id, msg);
      }
    }

    // --- results (once per human per match) -----------------------------------
    if (ended) {
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c.resultSent) continue;
        c.resultSent = true;
        const r = sim.result(c.playerId);
        this.hooks.send(c.id, { t: 'result', r });
        if (this.hooks.onResult) this.hooks.onResult(c.id, c.join, r);
      }
    }

    // --- map rotation -----------------------------------------------------------
    if (sim.finished) this.rotate(sim.nextMapId);
  }

  // ---------------------------------------------------------------------------

  private startSim(mapId: string): void {
    const n = this.matchNo++;
    const id = MAP_IDS.indexOf(mapId) >= 0 ? mapId : MAP_IDS[hash32(this.seed, n, 0x6767) % MAP_IDS.length];
    const simSeed = hash32(this.seed, n, 67);
    this.sim = new GameSim({
      map: getMap(id),
      matchS: this.opts.matchS,
      fragLimit: this.opts.fragLimit,
      seed: simSeed,
      mapPool: MAP_IDS.slice(),
      xmas: xmasActive(), // asked again on every map rotation
    });
    this.bots = new BotManager(this.sim, this.opts.botLevel, hash32(simSeed, 6, 7));
    this.phase = this.sim.matchNet().phase;
    this.rosterSeen = this.sim.rosterVersion;
    this.rosterTick = 0;
  }

  private addHuman(c: RoomClient): number {
    const j = c.join;
    return this.sim.addPlayer({ name: j.name, classId: j.classId, cosmetics: j.cosmetics, bot: false, level: j.level, kits: j.kits });
  }

  /** Keeps the total player count at opts.fillBots: bots = max(0, fillBots - humans). */
  private balanceBots(): void {
    const total = this.opts.fillBots < this.opts.maxPlayers ? this.opts.fillBots : this.opts.maxPlayers;
    const want = total - this.list.length > 0 ? total - this.list.length : 0;
    let guard = MAX_PLAYERS * 2;
    while (this.bots.count < want && guard-- > 0) this.bots.addBot();
    while (this.bots.count > want && guard-- > 0) if (!this.bots.removeBot()) break;
  }

  private sendJoined(c: RoomClient): void {
    const o = this.opts;
    this.hooks.send(c.id, {
      t: 'joined',
      room: this.info(),
      yourId: c.playerId,
      mapId: this.sim.map.id,
      tick: this.sim.tick,
      roster: this.sim.roster(),
      opts: { name: o.name, mapId: o.mapId, maxPlayers: o.maxPlayers, fillBots: o.fillBots, botLevel: o.botLevel, private: o.private, matchS: o.matchS, fragLimit: o.fragLimit },
    });
  }

  /** New sim on the voted map: every human is re-added (new player ids) and told with a second 'joined'. */
  private rotate(nextMapId: string): void {
    this.startSim(nextMapId);
    const list = this.list;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      c.queue.length = 0;
      c.events = [];
      c.resultSent = false;
      c.playerId = this.addHuman(c);
      if (c.ping > 0) this.sim.setPing(c.playerId, c.ping);
    }
    this.balanceBots();
    this.rosterSeen = this.sim.rosterVersion;
    for (let i = 0; i < list.length; i++) this.sendJoined(list[i]);
  }
}

function clampInt(v: number, lo: number, hi: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  const r = Math.round(v);
  return r < lo ? lo : r > hi ? hi : r;
}
