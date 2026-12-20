/**
 * Kici-Shooter 67 - message transports of the game client.
 *
 * The GameClient talks to "a room somewhere" through this tiny interface. Offline play uses the
 * loopback (a RoomCore living in the same process), online play a WebSocket channel owned by the
 * lobby (see game-client.ts). No DOM access here: this file also runs in node (tests).
 */
import { RoomCore } from '../../shared/room';
import type { ClientMsg, JoinInfo, RoomOptions, ServerMsg } from '../../shared/types';

export type JoinedMsg = Extract<ServerMsg, { t: 'joined' }>;

export interface Transport {
  /** False for the in-process loopback. */
  readonly online: boolean;
  send(msg: ClientMsg): void;
  close(): void;
  /** Offline only: advances the in-process room by one simulation tick (no-op online). */
  tick(): void;
  onMessage: ((msg: ServerMsg) => void) | null;
  onClose: ((reason: string) => void) | null;
}

const LOCAL_CLIENT_ID = 1;

/** Runs a whole RoomCore (sim + bots) in-process. Messages are delivered synchronously as objects. */
export class LoopbackTransport implements Transport {
  readonly online = false;
  onClose: ((reason: string) => void) | null = null;
  private handler: ((msg: ServerMsg) => void) | null = null;
  private backlog: ServerMsg[] = [];
  private room: RoomCore | null;

  constructor(join: JoinInfo, opts: RoomOptions, seed?: number) {
    this.room = new RoomCore('offline', opts, { send: (_clientId, msg) => this.deliver(msg) }, seed);
    this.room.addClient(LOCAL_CLIENT_ID, join);
  }

  get onMessage(): ((msg: ServerMsg) => void) | null {
    return this.handler;
  }

  set onMessage(fn: ((msg: ServerMsg) => void) | null) {
    this.handler = fn;
    if (fn && this.backlog.length > 0) {
      const pending = this.backlog;
      this.backlog = [];
      for (let i = 0; i < pending.length; i++) fn(pending[i]);
    }
  }

  /** The 'joined' message produced when the local player entered the room (removed from the backlog). */
  takeJoined(): JoinedMsg {
    for (let i = 0; i < this.backlog.length; i++) {
      const m = this.backlog[i];
      if (m.t === 'joined') {
        this.backlog.splice(i, 1);
        return m;
      }
    }
    throw new Error('offline room did not accept the local player');
  }

  send(msg: ClientMsg): void {
    if (this.room) this.room.handle(LOCAL_CLIENT_ID, msg);
  }

  tick(): void {
    if (this.room) this.room.tick();
  }

  close(): void {
    const room = this.room;
    this.room = null;
    this.handler = null;
    this.backlog.length = 0;
    if (room) room.removeClient(LOCAL_CLIENT_ID);
  }

  private deliver(msg: ServerMsg): void {
    if (!this.room && this.handler === null) return;
    if (this.handler) this.handler(msg);
    else this.backlog.push(msg);
  }
}
