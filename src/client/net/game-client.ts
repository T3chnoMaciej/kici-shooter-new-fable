/**
 * Kici-Shooter 67 - the game client: prediction, reconciliation, interpolation.
 *
 * ONE implementation for offline and online play. It sends InputCmds, predicts the local cat with
 * the shared stepPlayer(), reconciles against the authoritative snapshots and interpolates
 * everybody else. Offline the room runs in-process (LoopbackTransport) and is ticked from update().
 *
 * No DOM access anywhere in this file: it also runs in node (tests) and in headless browsers.
 */
import type { CollisionWorld } from '../../shared/api';
import { buildCollisionWorld } from '../../shared/collision';
import { DT, GAME_VERSION, INTERP_DELAY_S, SNAPSHOT_EVERY, STEP_HEIGHT, TICK_RATE } from '../../shared/constants';
import { tunedWeapon, type Kits } from '../../shared/gunsmith';
import { getMap } from '../../shared/maps';
import { lerpAngle, r2 } from '../../shared/math';
import { copyPlayerCore, createPlayerCore, eyePosition, newStepOutput, resetStepOutput, stepPlayer } from '../../shared/player-step';
import { encodeClient, parseServer, sanitizeJoin, sanitizeName } from '../../shared/protocol';
import type {
  ClassId,
  ClientMsg,
  Cosmetics,
  EntityNet,
  GameEvent,
  InputCmd,
  JoinInfo,
  MatchResult,
  PlayerCore,
  PlayerNet,
  RoomInfo,
  RoomOptions,
  RosterEntry,
  SelfNet,
  ServerMsg,
  Snapshot,
  StepOutput,
  V3,
  Vec3,
  MapDef,
} from '../../shared/types';
import { currentSpread, recoilOffset } from '../../shared/weapon-step';
import type { EntityView, IGameClient, ILobby, InputSample, LocalView, PlayerView, WorldView } from '../contracts';
import { registerStrings, t } from '../i18n';
import { LoopbackTransport } from './transport';
import type { JoinedMsg, Transport } from './transport';

registerStrings({
  'net.noWebSocket': { pl: 'Ta przeglądarka nie umie w WebSocket. Kotek nie zadzwoni.', en: 'This browser has no WebSocket. Kitty cannot call.' },
  'net.badUrl': { pl: 'Ten adres serwera jest dziwny. Kotek go nie rozumie.', en: 'That server address looks odd. Kitty does not get it.' },
  'net.timeout': { pl: 'Serwer nie odpowiada. Może śpi w kartonie.', en: 'The server does not answer. Maybe it naps in a box.' },
  'net.connect': { pl: 'Nie udało się połączyć z serwerem.', en: 'Could not connect to the server.' },
  'net.closed': { pl: 'Połączenie z serwerem jest zamknięte.', en: 'The connection to the server is closed.' },
  'net.noReply': { pl: 'Serwer zamyślił się i nie odpowiedział.', en: 'The server got lost in thought and did not reply.' },
});

/** At most this many client ticks per rendered frame; a longer backlog is dropped. */
const MAX_TICKS_PER_FRAME = 5;
const MAX_PENDING = 120;
const SNAP_BUFFER = 32;
/** A prediction error above this is a respawn / teleport: snap instead of smoothing. */
const ERROR_SNAP_DIST = 2.5;
const ERROR_TAU_S = 0.1;
const STEP_TAU_S = 0.09;
/** A remote player moving further than this between two snapshots teleported / respawned. */
const TELEPORT_DIST = 6;
const MAX_EXTRAP_TICKS = 0.1 * TICK_RATE;
/** Same threshold the sim uses for 'land' events. */
const LAND_EVENT_SPEED = 9;
const ONLINE_DELAY_TICKS = INTERP_DELAY_S * TICK_RATE;
const PING_EVERY_S = 2;
const CONNECT_TIMEOUT_MS = 20000;
const REQUEST_TIMEOUT_MS = 8000;
const SHOT_RING = 16;

interface PV extends PlayerView {
  seen: number;
}
interface EV extends EntityView {
  seen: number;
}

const finite = (x: number): number => (typeof x === 'number' && Number.isFinite(x) ? x : 0);

function nowMs(): number {
  const perf = (globalThis as { performance?: { now(): number } }).performance;
  return perf && typeof perf.now === 'function' ? perf.now() : Date.now();
}

function defaultRoster(id: number): RosterEntry {
  return { id, name: 'Kotek', classId: 'psotka', cosmetics: { hat: 'none', skin: 'default', title: '' }, bot: false, level: 1, kills: 0, deaths: 0, score: 0, streak: 0, ping: 0 };
}

function findPlayer(list: PlayerNet[], id: number, hint: number): PlayerNet | undefined {
  const h = list[hint];
  if (h !== undefined && h.id === id) return h;
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return undefined;
}

function findEnt(list: EntityNet[], id: number, hint: number): EntityNet | undefined {
  const h = list[hint];
  if (h !== undefined && h.id === id) return h;
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return undefined;
}

// ---------------------------------------------------------------------------
// GameClient
// ---------------------------------------------------------------------------

export class GameClient implements IGameClient {
  readonly view: WorldView;
  opts: RoomOptions;
  onMapChange: ((map: MapDef) => void) | null = null;
  onResult: ((r: MatchResult) => void) | null = null;
  onDisconnect: ((reason: string) => void) | null = null;

  private readonly transport: Transport;
  private world: CollisionWorld;
  private closed = false;
  private errors = 0;

  // --- clock -----------------------------------------------------------------
  /** Fixed-step accumulator (seconds). */
  private acc = 0;
  /** Estimated current server tick (fractional). */
  private estTick = 0;
  /** Server tick remote entities are rendered at. */
  private renderTick = 0;
  private haveClock = false;
  /** Offline: exact tick of the in-process room. */
  private offTick = 0;

  // --- prediction ------------------------------------------------------------
  private seq = 0;
  private readonly pending: InputCmd[] = [];
  private readonly core: PlayerCore = createPlayerCore('psotka');
  /** True once a snapshot with `you` arrived for the current map. */
  private hasPred = false;
  private alive = false;
  private readonly out: StepOutput = newStepOutput();
  private readonly silent: StepOutput = newStepOutput();
  /** Predicted position one client tick ago (render interpolation between ticks). */
  private readonly prevPos: Vec3 = { x: 0, y: 0, z: 0 };
  /** Visual prediction error still being blended out. */
  private readonly errOff: Vec3 = { x: 0, y: 0, z: 0 };
  /** Vertical camera offset that hides stair steps. */
  private stepOff = 0;
  private kickTau = 0.2;
  private readonly local: LocalView;
  private readonly shotSeqs: number[] = [];
  private shotAt = 0;
  private readonly ro0: [number, number] = [0, 0];
  private readonly ro1: [number, number] = [0, 0];
  private readonly sEye: Vec3 = { x: 0, y: 0, z: 0 };

  // --- replicated world ------------------------------------------------------
  private readonly snaps: Snapshot[] = [];
  private matchLeft = 0;
  private matchAt = 0;
  private readonly rosterById = new Map<number, RosterEntry>();
  private readonly entPool = new Map<number, EV>();
  private frame = 0;

  // --- io --------------------------------------------------------------------
  private events: GameEvent[] = [];
  private spare: GameEvent[] = [];
  private readonly frameCmds: InputCmd[] = [];
  private readonly inMsg: { t: 'in'; cmds: InputCmd[] };
  private pingAcc = PING_EVERY_S;
  private rtt = 0;

  constructor(transport: Transport, joined: JoinedMsg) {
    this.transport = transport;
    this.inMsg = { t: 'in', cmds: this.frameCmds };
    const map = getMap(joined.mapId);
    this.world = buildCollisionWorld(map);
    this.opts = joined.opts;
    this.view = {
      serverTick: joined.tick,
      map,
      match: { phase: joined.room.phase, timeLeft: 0, mapId: map.id, fragLimit: joined.opts.fragLimit, podium: [], voteOptions: [], voteCounts: [], nextMap: '' },
      localId: joined.yourId,
      local: null,
      players: new Map<number, PlayerView>(),
      ents: [],
      pickups: [],
      roster: joined.roster,
      ping: 0,
      online: transport.online,
      room: joined.room,
    };
    this.local = {
      id: joined.yourId,
      core: this.core,
      renderPos: { x: 0, y: 0, z: 0 },
      eye: { x: 0, y: 0, z: 0 },
      hp: 0,
      armor: 0,
      alive: false,
      respawnS: 0,
      killerId: -1,
      powerups: { zoomies: 0, mode67: 0, chonk: 0 },
      nextClass: this.core.classId,
      pooped: 0,
      revealed: [],
      spread: 0,
      kickPitch: 0,
      kickYaw: 0,
    };
    this.applyJoined(joined, false);
    transport.onClose = (reason) => this.handleClose(reason);
    transport.onMessage = (msg) => this.onMessage(msg);
  }

  // -------------------------------------------------------------------------
  // IGameClient
  // -------------------------------------------------------------------------

  update(dtS: number, sample: () => InputSample): void {
    if (this.closed) return;
    try {
      this.updateInner(dtS, sample);
    } catch (err) {
      this.report(err);
    }
  }

  pollEvents(): GameEvent[] {
    const out = this.events;
    this.events = this.spare;
    this.events.length = 0;
    this.spare = out;
    return out;
  }

  chat(text: string): void {
    if (typeof text === 'string' && text.trim()) this.send({ t: 'chat', text });
  }

  vote(idx: number): void {
    this.send({ t: 'vote', idx });
  }

  setClass(classId: ClassId): void {
    this.send({ t: 'class', classId });
  }

  setCosmetics(c: Cosmetics): void {
    this.send({ t: 'cosmetics', cosmetics: { hat: c.hat, skin: c.skin, title: c.title } });
  }

  setKits(kits: Kits): void {
    this.send({ t: 'kits', kits });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.transport.onMessage = null;
    this.transport.onClose = null;
    try {
      this.transport.close();
    } catch (err) {
      this.report(err);
    }
  }

  // -------------------------------------------------------------------------
  // frame
  // -------------------------------------------------------------------------

  private updateInner(dtIn: number, sample: () => InputSample): void {
    let dtS = dtIn > 0 && Number.isFinite(dtIn) ? dtIn : 0;
    if (dtS > 0.25) dtS = 0.25;
    const offline = !this.transport.online;
    this.acc += dtS;
    if (!offline) this.estTick += dtS * TICK_RATE;

    this.frameCmds.length = 0;
    let n = 0;
    while (this.acc + 1e-9 >= DT) {
      if (n >= MAX_TICKS_PER_FRAME) {
        this.acc %= DT; // drop the backlog (tab was in the background)
        break;
      }
      this.acc -= DT;
      if (this.acc < 0) this.acc = 0;
      n++;
      this.clientTick(sample, offline);
      if (this.closed) return;
    }
    if (!offline && this.frameCmds.length > 0) this.transport.send(this.inMsg);

    if (offline) this.estTick = this.offTick + this.acc * TICK_RATE;
    const rt = this.estTick - (offline ? SNAPSHOT_EVERY : ONLINE_DELAY_TICKS);
    // render time never runs backwards (except after a big clock correction)
    if (rt > this.renderTick || this.renderTick - rt > 30) this.renderTick = rt;

    // --- decays -----------------------------------------------------------
    const l = this.local;
    const kd = Math.exp(-dtS / this.kickTau);
    l.kickPitch *= kd;
    l.kickYaw *= kd;
    if (Math.abs(l.kickPitch) < 1e-5) l.kickPitch = 0;
    if (Math.abs(l.kickYaw) < 1e-5) l.kickYaw = 0;
    const ed = Math.exp(-dtS / ERROR_TAU_S);
    this.errOff.x *= ed;
    this.errOff.y *= ed;
    this.errOff.z *= ed;
    this.stepOff *= Math.exp(-dtS / STEP_TAU_S);

    this.refreshLocal();
    this.interpolate();

    const m = this.view.match;
    const since = this.estTick - this.matchAt;
    m.timeLeft = Math.max(0, this.matchLeft - (since > 0 ? since / TICK_RATE : 0));

    if (!offline) {
      this.pingAcc += dtS;
      if (this.pingAcc >= PING_EVERY_S) {
        this.pingAcc = 0;
        this.transport.send(this.rtt > 0 ? { t: 'ping', c: nowMs(), rtt: Math.round(this.rtt) } : { t: 'ping', c: nowMs() });
      }
    }
  }

  /** One fixed client tick: sample input, predict, send (and, offline, run the room). */
  private clientTick(sample: () => InputSample, offline: boolean): void {
    const s = sample();
    const cmd: InputCmd = {
      seq: ++this.seq,
      moveX: finite(s.moveX),
      moveZ: finite(s.moveZ),
      yaw: finite(s.yaw),
      pitch: finite(s.pitch),
      buttons: s.buttons | 0,
      weapon: s.weapon | 0,
      emote: s.emote || '',
      viewTick: this.renderTick > 0 ? this.renderTick : -1,
    };
    const pending = this.pending;
    pending.push(cmd);
    if (pending.length > MAX_PENDING) pending.shift();

    if (this.hasPred && this.alive) {
      const c = this.core;
      const prev = this.prevPos;
      const y0 = c.pos.y;
      const g0 = c.onGround;
      prev.x = c.pos.x;
      prev.y = y0;
      prev.z = c.pos.z;
      resetStepOutput(this.out);
      stepPlayer(c, cmd, this.world, this.out);
      if (this.out.teleporter >= 0) {
        // no smoothing across a teleport
        prev.x = c.pos.x;
        prev.y = c.pos.y;
        prev.z = c.pos.z;
        this.errOff.x = this.errOff.y = this.errOff.z = 0;
        this.stepOff = 0;
      } else if (g0 && c.onGround) {
        const dy = c.pos.y - y0;
        if ((dy > 0.11 || dy < -0.11) && dy <= STEP_HEIGHT + 0.05 && dy >= -STEP_HEIGHT - 0.05) {
          // stair step: keep the camera where it was and let it glide
          this.stepOff -= dy;
          if (this.stepOff > 0.7) this.stepOff = 0.7;
          else if (this.stepOff < -0.7) this.stepOff = -0.7;
        }
      }
      this.emitLocal();
    }

    this.frameCmds.push(cmd);
    if (offline) {
      this.transport.send(this.inMsg);
      this.frameCmds.length = 0;
      this.offTick++;
      this.transport.tick();
    }
  }

  /** Local cosmetics straight from the prediction (the server echoes of these are suppressed). */
  private emitLocal(): void {
    const out = this.out;
    const c = this.core;
    const id = this.view.localId;
    const ev = this.events;
    if (out.jumped > 0) ev.push({ t: 'jump', by: id, n: out.jumped });
    if (out.landed > LAND_EVENT_SPEED && c.classId !== 'zmyk') ev.push({ t: 'land', by: id, speed: r2(out.landed) });
    if (out.reloadStarted) {
      const w = c.weapons[c.weapon];
      if (w) ev.push({ t: 'reload', by: id, w });
    }
    if (out.switched) {
      const w = c.weapons[c.switchTo >= 0 ? c.switchTo : c.weapon];
      if (w) ev.push({ t: 'switch', by: id, w });
    }
    if (out.dryFire) ev.push({ t: 'dry', by: id });

    const fires = out.fires;
    for (let i = 0; i < fires.length; i++) {
      const f = fires[i];
      const def = tunedWeapon(f.weapon, c.kits?.[f.slot]);
      if (!def) continue;
      const o = f.origin;
      const ends: V3[] = [];
      if (def.kind === 'hitscan') {
        for (let j = 0; j < f.dirs.length; j++) {
          const d = f.dirs[j];
          const hit = this.world.raycast(o, d, def.range);
          if (hit) ends.push([hit.point.x, hit.point.y, hit.point.z]);
          else ends.push([o.x + d.x * def.range, o.y + d.y * def.range, o.z + d.z * def.range]);
        }
      } else if (def.kind === 'melee' && f.dirs.length > 0) {
        const d = f.dirs[0];
        ends.push([o.x + d.x * def.range, o.y + d.y * def.range, o.z + d.z * def.range]);
      }
      ev.push({ t: 'shot', by: id, w: def.id, o: [o.x, o.y, o.z], e: ends, seq: f.seq });
      this.shotSeqs[this.shotAt] = f.seq;
      this.shotAt = (this.shotAt + 1) % SHOT_RING;

      // visual recoil: the step of the spray pattern this shot made
      const idx = c.shots - 1;
      recoilOffset(def, idx, f.seq, this.ro1);
      let dYaw = this.ro1[0];
      let dPitch = this.ro1[1];
      if (idx >= 1) {
        recoilOffset(def, idx - 1, f.seq, this.ro0);
        dYaw -= this.ro0[0];
        dPitch -= this.ro0[1];
      }
      const l = this.local;
      l.kickYaw += def.viewKick * dYaw;
      l.kickPitch += def.viewKick * dPitch;
      if (l.kickYaw > 0.3) l.kickYaw = 0.3;
      else if (l.kickYaw < -0.3) l.kickYaw = -0.3;
      if (l.kickPitch > 0.5) l.kickPitch = 0.5;
      else if (l.kickPitch < -0.3) l.kickPitch = -0.3;
      const tau = def.recoilRecoverS * 0.5;
      this.kickTau = tau > 0.05 ? tau : 0.05;
    }
  }

  private refreshLocal(): void {
    const l = this.local;
    if (this.view.local !== l) return;
    const c = this.core;
    const rp = l.renderPos;
    if (this.hasPred && this.alive) {
      let a = this.acc * TICK_RATE;
      if (a > 1) a = 1;
      else if (a < 0) a = 0;
      const p = this.prevPos;
      rp.x = p.x + (c.pos.x - p.x) * a + this.errOff.x;
      rp.y = p.y + (c.pos.y - p.y) * a + this.errOff.y;
      rp.z = p.z + (c.pos.z - p.z) * a + this.errOff.z;
    } else {
      rp.x = c.pos.x;
      rp.y = c.pos.y;
      rp.z = c.pos.z;
    }
    const eye = eyePosition(c, this.sEye);
    l.eye.x = rp.x;
    l.eye.y = rp.y + (eye.y - c.pos.y) + this.stepOff;
    l.eye.z = rp.z;
    l.spread = currentSpread(c);
  }

  /** Fills view.players / view.ents for the current render tick. */
  private interpolate(): void {
    const snaps = this.snaps;
    const n = snaps.length;
    if (n === 0) return;
    const view = this.view;
    const latest = snaps[n - 1];
    const rt = this.renderTick;

    // bracketing snapshots: a.tick <= rt <= b.tick
    let ia = n - 1;
    while (ia > 0 && snaps[ia].tick > rt) ia--;
    const a = snaps[ia];
    let b = a;
    let f = 0;
    let extraS = 0;
    if (a.tick > rt) {
      // render time is older than everything we have
      f = 0;
    } else if (ia < n - 1) {
      b = snaps[ia + 1];
      f = (rt - a.tick) / (b.tick - a.tick);
      if (f > 1) f = 1;
    } else {
      // starving: extrapolate a little, then freeze
      const over = rt - a.tick;
      extraS = (over < MAX_EXTRAP_TICKS ? over : MAX_EXTRAP_TICKS) / TICK_RATE;
    }

    const mark = ++this.frame;
    const players = view.players as Map<number, PV>;
    const localId = view.localId;
    const l = this.local;
    const predicted = view.local === l && this.hasPred;
    const list = latest.players;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      let pv = players.get(p.id);
      if (!pv) {
        pv = {
          id: p.id,
          pos: { x: p.pos[0], y: p.pos[1], z: p.pos[2] },
          vel: { x: 0, y: 0, z: 0 },
          yaw: p.yaw,
          pitch: p.pitch,
          flags: p.flags,
          pw: p.pw,
          weapon: p.w,
          hp: p.hp,
          emote: p.emote,
          isLocal: false,
          roster: this.rosterById.get(p.id) ?? defaultRoster(p.id),
          seen: mark,
        };
        players.set(p.id, pv);
      }
      pv.seen = mark;
      pv.isLocal = p.id === localId;
      if (pv.isLocal && predicted) {
        const c = this.core;
        pv.pos.x = l.renderPos.x;
        pv.pos.y = l.renderPos.y;
        pv.pos.z = l.renderPos.z;
        pv.vel.x = c.vel.x;
        pv.vel.y = c.vel.y;
        pv.vel.z = c.vel.z;
        pv.yaw = c.yaw;
        pv.pitch = c.pitch;
        pv.flags = p.flags;
        pv.pw = p.pw;
        pv.hp = l.hp;
        if (this.alive) {
          pv.weapon = c.weapons[c.weapon] ?? '';
          pv.emote = c.emote;
        } else {
          pv.weapon = p.w;
          pv.emote = p.emote;
        }
        continue;
      }
      const pb = findPlayer(b.players, p.id, i) ?? p;
      const pa = findPlayer(a.players, p.id, i) ?? pb;
      const dx = pb.pos[0] - pa.pos[0];
      const dy = pb.pos[1] - pa.pos[1];
      const dz = pb.pos[2] - pa.pos[2];
      if (pa === pb || dx * dx + dy * dy + dz * dz > TELEPORT_DIST * TELEPORT_DIST) {
        pv.pos.x = pb.pos[0] + pb.vel[0] * extraS;
        pv.pos.y = pb.pos[1] + pb.vel[1] * extraS;
        pv.pos.z = pb.pos[2] + pb.vel[2] * extraS;
        pv.vel.x = pb.vel[0];
        pv.vel.y = pb.vel[1];
        pv.vel.z = pb.vel[2];
        pv.yaw = pb.yaw;
        pv.pitch = pb.pitch;
      } else {
        pv.pos.x = pa.pos[0] + dx * f;
        pv.pos.y = pa.pos[1] + dy * f;
        pv.pos.z = pa.pos[2] + dz * f;
        pv.vel.x = pa.vel[0] + (pb.vel[0] - pa.vel[0]) * f;
        pv.vel.y = pa.vel[1] + (pb.vel[1] - pa.vel[1]) * f;
        pv.vel.z = pa.vel[2] + (pb.vel[2] - pa.vel[2]) * f;
        pv.yaw = lerpAngle(pa.yaw, pb.yaw, f);
        pv.pitch = pa.pitch + (pb.pitch - pa.pitch) * f;
      }
      pv.flags = pb.flags;
      pv.pw = pb.pw;
      pv.weapon = pb.w;
      pv.hp = pb.hp;
      pv.emote = pb.emote;
    }
    if (players.size > list.length) {
      for (const [id, pv] of players) if (pv.seen !== mark) players.delete(id);
    }

    // --- entities -----------------------------------------------------------
    const pool = this.entPool;
    const out = view.ents;
    const ents = b.ents;
    let k = 0;
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i];
      let ev = pool.get(e.id);
      if (!ev) {
        ev = { id: e.id, kind: e.k, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, owner: e.owner, age: e.age, st: e.st, seen: mark };
        pool.set(e.id, ev);
      }
      ev.seen = mark;
      ev.kind = e.k;
      ev.owner = e.owner;
      ev.st = e.st;
      ev.vel.x = e.vel[0];
      ev.vel.y = e.vel[1];
      ev.vel.z = e.vel[2];
      const ea = a !== b ? findEnt(a.ents, e.id, i) : undefined;
      if (ea) {
        ev.pos.x = ea.pos[0] + (e.pos[0] - ea.pos[0]) * f;
        ev.pos.y = ea.pos[1] + (e.pos[1] - ea.pos[1]) * f;
        ev.pos.z = ea.pos[2] + (e.pos[2] - ea.pos[2]) * f;
        ev.age = ea.age + (e.age - ea.age) * f;
      } else {
        ev.pos.x = e.pos[0] + e.vel[0] * extraS;
        ev.pos.y = e.pos[1] + e.vel[1] * extraS;
        ev.pos.z = e.pos[2] + e.vel[2] * extraS;
        ev.age = e.age + extraS * TICK_RATE;
      }
      out[k++] = ev;
    }
    out.length = k;
    if (pool.size > k) {
      for (const [id, ev] of pool) if (ev.seen !== mark) pool.delete(id);
    }
  }

  // -------------------------------------------------------------------------
  // messages
  // -------------------------------------------------------------------------

  private onMessage(msg: ServerMsg): void {
    if (this.closed) return;
    switch (msg.t) {
      case 'snap':
        this.onSnap(msg.s);
        break;
      case 'roster':
        this.view.roster = msg.roster;
        this.syncRoster();
        break;
      case 'joined':
        // a second 'joined' = the room rotated to another map
        this.applyJoined(msg, true);
        if (this.onMapChange) this.onMapChange(this.view.map);
        break;
      case 'result':
        if (this.onResult) this.onResult(msg.r);
        break;
      case 'pong': {
        const r = nowMs() - msg.c;
        if (r >= 0 && r < 10000) {
          this.rtt = this.rtt > 0 ? this.rtt * 0.7 + r * 0.3 : r;
          this.view.ping = Math.round(this.rtt);
        }
        break;
      }
      case 'kicked': {
        const reason = msg.reason;
        try {
          this.transport.close();
        } catch (err) {
          this.report(err);
        }
        this.handleClose(reason);
        break;
      }
      default:
        break; // welcome / rooms / error are lobby business
    }
  }

  private applyJoined(msg: JoinedMsg, rebuild: boolean): void {
    const v = this.view;
    if (rebuild) {
      v.map = getMap(msg.mapId);
      this.world = buildCollisionWorld(v.map);
    }
    this.opts = msg.opts;
    v.localId = msg.yourId;
    v.roster = msg.roster;
    v.room = msg.room;
    v.serverTick = msg.tick;
    v.local = null;
    v.players.clear();
    v.ents.length = 0;
    v.pickups = [];
    const m = v.match;
    m.phase = msg.room.phase;
    m.timeLeft = 0;
    m.mapId = v.map.id;
    m.fragLimit = msg.opts.fragLimit;
    m.podium = [];
    m.voteOptions = [];
    m.voteCounts = [];
    m.nextMap = '';
    this.matchLeft = 0;
    this.matchAt = msg.tick;

    this.snaps.length = 0;
    this.entPool.clear();
    this.pending.length = 0;
    this.hasPred = false;
    this.alive = false;
    this.errOff.x = this.errOff.y = this.errOff.z = 0;
    this.stepOff = 0;
    const l = this.local;
    l.id = msg.yourId;
    l.alive = false;
    l.kickPitch = 0;
    l.kickYaw = 0;
    this.acc = 0;
    this.estTick = msg.tick;
    this.offTick = msg.tick;
    this.renderTick = msg.tick - (this.transport.online ? ONLINE_DELAY_TICKS : SNAPSHOT_EVERY);
    this.haveClock = false;
    this.syncRoster();
  }

  private syncRoster(): void {
    const byId = this.rosterById;
    byId.clear();
    const roster = this.view.roster;
    for (let i = 0; i < roster.length; i++) byId.set(roster[i].id, roster[i]);
    for (const pv of this.view.players.values()) {
      const r = byId.get(pv.id);
      if (r) pv.roster = r;
    }
  }

  private onSnap(s: Snapshot): void {
    const snaps = this.snaps;
    if (snaps.length > 0 && s.tick <= snaps[snaps.length - 1].tick) return; // stale
    snaps.push(s);
    if (snaps.length > SNAP_BUFFER) snaps.shift();
    const view = this.view;
    view.serverTick = s.tick;

    if (this.transport.online) {
      if (!this.haveClock) {
        this.haveClock = true;
        this.estTick = s.tick;
      } else {
        const d = s.tick - this.estTick;
        if (d > 12 || d < -12) this.estTick = s.tick;
        else this.estTick += d * 0.1;
      }
    }

    const sm = s.match;
    const m = view.match;
    m.phase = sm.phase;
    m.timeLeft = sm.timeLeft;
    m.mapId = sm.mapId;
    m.fragLimit = sm.fragLimit;
    m.podium = sm.podium;
    m.voteOptions = sm.voteOptions;
    m.voteCounts = sm.voteCounts;
    m.nextMap = sm.nextMap;
    this.matchLeft = sm.timeLeft;
    this.matchAt = s.tick;
    view.pickups = s.pickups;

    // events: everything except the echoes of what the prediction already presented
    const me = view.localId;
    const echo = this.hasPred;
    const evs = s.events;
    for (let i = 0; i < evs.length; i++) {
      const ev = evs[i];
      switch (ev.t) {
        case 'shot':
          if (ev.by === me && this.shotSeqs.indexOf(ev.seq) >= 0) continue;
          break;
        case 'jump':
        case 'land':
        case 'reload':
        case 'switch':
        case 'dry':
          if (ev.by === me && echo) continue;
          break;
        default:
          break;
      }
      this.events.push(ev);
    }

    if (s.you) this.reconcile(s.you, s.ack);
  }

  /** Adopts the authoritative own state and replays the commands the server has not seen yet. */
  private reconcile(you: SelfNet, ack: number): void {
    const l = this.local;
    l.id = this.view.localId;
    l.hp = you.hp;
    l.armor = you.armor;
    l.alive = you.alive;
    l.respawnS = you.respawnS;
    l.killerId = you.killerId;
    l.powerups.zoomies = you.powerups.zoomies;
    l.powerups.mode67 = you.powerups.mode67;
    l.powerups.chonk = you.powerups.chonk;
    l.nextClass = you.nextClass;
    l.pooped = you.pooped;
    l.revealed = you.revealed;

    const c = this.core;
    const wasPredicting = this.hasPred && this.alive;
    const ox = c.pos.x;
    const oy = c.pos.y;
    const oz = c.pos.z;
    copyPlayerCore(c, you.core);

    const pending = this.pending;
    let k = 0;
    while (k < pending.length && pending[k].seq <= ack) k++;
    if (k > 0) pending.splice(0, k);

    this.hasPred = true;
    this.alive = you.alive;
    const prev = this.prevPos;
    const e = this.errOff;
    if (you.alive) {
      for (let i = 0; i < pending.length; i++) {
        resetStepOutput(this.silent);
        stepPlayer(c, pending[i], this.world, this.silent);
      }
      if (wasPredicting) {
        const ex = ox - c.pos.x;
        const ey = oy - c.pos.y;
        const ez = oz - c.pos.z;
        e.x += ex;
        e.y += ey;
        e.z += ez;
        prev.x -= ex;
        prev.y -= ey;
        prev.z -= ez;
        if (e.x * e.x + e.y * e.y + e.z * e.z > ERROR_SNAP_DIST * ERROR_SNAP_DIST) {
          // respawn / teleport / big correction: snap
          e.x = e.y = e.z = 0;
          prev.x = c.pos.x;
          prev.y = c.pos.y;
          prev.z = c.pos.z;
          this.stepOff = 0;
        }
      } else {
        e.x = e.y = e.z = 0;
        prev.x = c.pos.x;
        prev.y = c.pos.y;
        prev.z = c.pos.z;
        this.stepOff = 0;
      }
    } else {
      e.x = e.y = e.z = 0;
      prev.x = c.pos.x;
      prev.y = c.pos.y;
      prev.z = c.pos.z;
      this.stepOff = 0;
    }
    if (this.view.local !== l) {
      this.view.local = l;
      this.refreshLocal();
    }
  }

  // -------------------------------------------------------------------------

  private send(msg: ClientMsg): void {
    if (this.closed) return;
    try {
      this.transport.send(msg);
    } catch (err) {
      this.report(err);
    }
  }

  private handleClose(reason: string): void {
    if (this.closed) return;
    this.closed = true;
    this.transport.onMessage = null;
    this.transport.onClose = null;
    if (this.onDisconnect) this.onDisconnect(reason);
  }

  private report(err: unknown): void {
    if (this.errors++ < 5) console.error('[kici-net]', err);
  }
}

// ---------------------------------------------------------------------------
// offline
// ---------------------------------------------------------------------------

/**
 * Starts an in-process room (sim + bots) and returns its client. Synchronous: view.map,
 * view.localId and view.roster are valid on return; view.local stays null until the first snapshot.
 */
export function createOfflineClient(join: JoinInfo, opts: RoomOptions): IGameClient {
  const safeJoin: JoinInfo = sanitizeJoin(join) ?? {
    name: sanitizeName(join ? join.name : ''),
    profileId: 'offline',
    classId: 'psotka',
    cosmetics: { hat: 'none', skin: 'default', title: '' },
    level: 1,
  };
  const transport = new LoopbackTransport(safeJoin, opts);
  return new GameClient(transport, transport.takeJoined());
}

// ---------------------------------------------------------------------------
// online
// ---------------------------------------------------------------------------

interface Waiter {
  kind: 'rooms' | 'joined';
  resolve: (v: never) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** One WebSocket: lobby requests + (at most) one game channel at a time. */
class Lobby implements ILobby {
  motd = '';
  private readonly ws: WebSocket;
  private readonly waiters: Waiter[] = [];
  private chan: Transport | null = null;
  private dead = false;
  /** close() was called while a match was running: hang up when the match ends. */
  private closeWhenIdle = false;

  constructor(ws: WebSocket) {
    this.ws = ws;
  }

  get busy(): boolean {
    return this.chan !== null;
  }

  listRooms(): Promise<RoomInfo[]> {
    return this.request<RoomInfo[]>('rooms', { t: 'rooms' });
  }

  quickPlay(): Promise<IGameClient> {
    return this.request<IGameClient>('joined', { t: 'quick' });
  }

  createRoom(opts: RoomOptions): Promise<IGameClient> {
    return this.request<IGameClient>('joined', { t: 'create', opts });
  }

  joinRoom(roomId: string): Promise<IGameClient> {
    return this.request<IGameClient>('joined', { t: 'join', roomId });
  }

  close(): void {
    if (this.dead) return;
    if (this.chan) {
      this.closeWhenIdle = true;
      return;
    }
    this.destroy(t('net.closed'));
  }

  /** Hangs up immediately. */
  destroy(reason: string): void {
    if (this.dead) return;
    this.dead = true;
    try {
      this.ws.close();
    } catch {
      // already closed
    }
    this.fail(reason);
  }

  sendRaw(msg: ClientMsg): void {
    if (this.dead || this.ws.readyState !== 1) return;
    try {
      this.ws.send(encodeClient(msg));
    } catch {
      // the close event follows
    }
  }

  onServer(msg: ServerMsg): void {
    switch (msg.t) {
      case 'rooms': {
        const w = this.take('rooms');
        if (w) (w.resolve as (v: RoomInfo[]) => void)(msg.rooms);
        break;
      }
      case 'joined': {
        const w = this.take('joined');
        if (w) {
          const chan = this.openChannel();
          (w.resolve as (v: IGameClient) => void)(new GameClient(chan, msg));
        } else if (this.chan && this.chan.onMessage) {
          this.chan.onMessage(msg);
        }
        break;
      }
      case 'error': {
        const w = this.waiters.shift();
        if (w) {
          clearTimeout(w.timer);
          w.reject(new Error(msg.msg || t('net.connect')));
        }
        break;
      }
      case 'welcome':
        this.motd = msg.motd;
        break;
      default:
        if (this.chan && this.chan.onMessage) {
          try {
            this.chan.onMessage(msg);
          } catch (err) {
            console.error('[kici-net]', err);
          }
        }
        break;
    }
  }

  onSocketClose(): void {
    if (this.dead) return;
    this.dead = true;
    this.fail('disconnected');
  }

  private openChannel(): Transport {
    // a previous match on this socket (if any) is silently replaced
    const old = this.chan;
    if (old) {
      old.onMessage = null;
      old.onClose = null;
    }
    const chan: Transport = {
      online: true,
      onMessage: null,
      onClose: null,
      send: (m) => {
        if (this.chan === chan) this.sendRaw(m);
      },
      tick: () => undefined,
      close: () => {
        if (this.chan !== chan) return;
        this.chan = null;
        this.sendRaw({ t: 'leaveRoom' });
        if (this.closeWhenIdle) this.destroy(t('net.closed'));
      },
    };
    this.chan = chan;
    return chan;
  }

  private request<T>(kind: Waiter['kind'], msg: ClientMsg): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (this.dead || this.ws.readyState !== 1) {
        reject(new Error(t('net.closed')));
        return;
      }
      const w: Waiter = {
        kind,
        resolve: resolve as (v: never) => void,
        reject,
        timer: setTimeout(() => {
          const i = this.waiters.indexOf(w);
          if (i >= 0) this.waiters.splice(i, 1);
          reject(new Error(t('net.noReply')));
        }, REQUEST_TIMEOUT_MS),
      };
      this.waiters.push(w);
      this.sendRaw(msg);
    });
  }

  private take(kind: Waiter['kind']): Waiter | null {
    for (let i = 0; i < this.waiters.length; i++) {
      const w = this.waiters[i];
      if (w.kind === kind) {
        this.waiters.splice(i, 1);
        clearTimeout(w.timer);
        return w;
      }
    }
    return null;
  }

  /** Rejects everything pending and tells the running match (if any) that the line is dead. */
  private fail(reason: string): void {
    const ws = this.waiters.splice(0, this.waiters.length);
    for (let i = 0; i < ws.length; i++) {
      clearTimeout(ws[i].timer);
      ws[i].reject(new Error(reason === 'disconnected' ? t('net.closed') : reason));
    }
    const chan = this.chan;
    this.chan = null;
    if (chan && chan.onClose) chan.onClose(reason);
  }
}

/** The page keeps one server connection: an idle older lobby is hung up when a new one opens. */
let lastLobby: Lobby | null = null;

/**
 * Opens the WebSocket, says hello and resolves with the lobby once the server welcomed us.
 * Rejects with a readable (localised) Error on timeout, refusal or version mismatch.
 * `token` is the account session token (servers with accounts). When the server refuses before
 * the welcome, the Error carries the server's code: `err.code === 'auth'` = missing / expired token.
 */
export function connectOnline(url: string, join: JoinInfo, token?: string): Promise<ILobby> {
  return new Promise<ILobby>((resolve, reject) => {
    const WS = (globalThis as { WebSocket?: typeof WebSocket }).WebSocket;
    if (!WS) {
      reject(new Error(t('net.noWebSocket')));
      return;
    }
    let ws: WebSocket;
    try {
      ws = new WS(url);
    } catch {
      reject(new Error(t('net.badUrl')));
      return;
    }
    const lobby = new Lobby(ws);
    let settled = false;
    const fail = (message: string, code?: string): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      lobby.destroy(message);
      const err: Error & { code?: string } = new Error(message);
      if (code) err.code = code;
      reject(err);
    };
    const timer = setTimeout(() => fail(t('net.timeout')), CONNECT_TIMEOUT_MS);
    ws.onopen = () => lobby.sendRaw(token ? { t: 'hello', v: GAME_VERSION, join, token } : { t: 'hello', v: GAME_VERSION, join });
    ws.onerror = () => fail(t('net.connect'));
    ws.onclose = () => {
      if (!settled) fail(t('net.connect'));
      else lobby.onSocketClose();
    };
    ws.onmessage = (e: MessageEvent) => {
      if (typeof e.data !== 'string') return;
      const msg = parseServer(e.data);
      if (!msg) return;
      if (settled) {
        lobby.onServer(msg);
        return;
      }
      if (msg.t === 'welcome') {
        settled = true;
        clearTimeout(timer);
        lobby.motd = msg.motd;
        if (lastLobby && lastLobby !== lobby && !lastLobby.busy) lastLobby.destroy(t('net.closed'));
        lastLobby = lobby;
        resolve(lobby);
      } else if (msg.t === 'error' || msg.t === 'kicked') {
        if (msg.t === 'error') fail(msg.msg || t('net.connect'), msg.code);
        else fail(msg.reason);
      }
    };
  });
}
