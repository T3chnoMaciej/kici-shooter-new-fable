/**
 * Kici-Shooter 67 - networking tests: wire protocol, RoomCore match flow, the offline game client
 * (prediction in node) and an end-to-end run of the dedicated server with real WebSocket clients.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createOfflineClient } from '../src/client/net/game-client';
import type { InputSample } from '../src/client/contracts';
import { startServer } from '../src/server/index';
import { GAME_VERSION, SNAPSHOT_EVERY } from '../src/shared/constants';
import { MAP_IDS } from '../src/shared/maps';
import { Rng } from '../src/shared/math';
import { encodeClient, encodeServer, parseClient, parseServer, publicProfileId } from '../src/shared/protocol';
import { RoomCore } from '../src/shared/room';
import { BTN } from '../src/shared/types';
import type { ClientMsg, GameEvent, InputCmd, JoinInfo, LeaderboardEntry, MatchResult, RoomOptions, ServerMsg, Snapshot } from '../src/shared/types';
import { forceXmas } from '../src/shared/xmas';

forceXmas(false); // the same results on every day of the year

const join = (name: string, profileId: string): JoinInfo => ({ name, profileId, classId: 'psotka', cosmetics: { hat: 'none', skin: 'default', title: '' }, level: 3 });

const cmd = (seq: number, over: Partial<InputCmd> = {}): InputCmd => ({ seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 0, emote: '', viewTick: -1, ...over });

// ---------------------------------------------------------------------------
describe('protocol', () => {
  it('rejects hostile payloads without throwing', () => {
    const hostile: unknown[] = [
      '',
      ' ',
      'null',
      '[]',
      '42',
      '"in"',
      '{',
      '{"t":1}',
      '{"t":"nope"}',
      '{"t":"in"}',
      '{"t":"in","cmds":[]}',
      '{"t":"in","cmds":"x"}',
      '{"t":"in","cmds":[null]}',
      '{"t":"in","cmds":[{"seq":"1"}]}',
      '{"t":"in","cmds":[{"seq":1,"moveX":1e999,"moveZ":0,"yaw":0,"pitch":0,"buttons":0,"weapon":0}]}',
      '{"t":"in","cmds":[{"seq":1,"moveX":0,"moveZ":0,"yaw":0,"pitch":0,"buttons":0,"weapon":9}]}',
      '{"t":"in","cmds":[{"seq":-1,"moveX":0,"moveZ":0,"yaw":0,"pitch":0,"buttons":0,"weapon":0}]}',
      '{"t":"hello","v":67}',
      '{"t":"hello","v":67,"join":{"name":"x","profileId":"../../etc/passwd","classId":"psotka","cosmetics":{"hat":"none","skin":"default","title":""},"level":1}}',
      '{"t":"hello","v":67,"join":{"name":"x","profileId":"abc","classId":"pies","cosmetics":{"hat":"none","skin":"default","title":""},"level":1}}',
      '{"t":"hello","v":"67","join":null}',
      '{"t":"chat","text":123}',
      '{"t":"chat","text":"   "}',
      '{"t":"create","opts":null}',
      '{"t":"create","opts":{"name":1}}',
      '{"t":"join","roomId":"../../x"}',
      '{"t":"join","roomId":""}',
      '{"t":"vote","idx":-1}',
      '{"t":"vote","idx":1.5}',
      '{"t":"class","classId":"dog"}',
      '{"t":"cosmetics","cosmetics":"hat"}',
      '{"t":"ping","c":"x"}',
      '{"__proto__":{"t":"rooms"}}',
      '{"t":"in","cmds":[' + '0,'.repeat(5000) + '0]}',
      'x'.repeat(100000),
      undefined,
      null,
      123,
      { t: 'rooms' },
    ];
    for (const h of hostile) {
      let r: ClientMsg | null = { t: 'rooms' };
      expect(() => {
        r = parseClient(h as string);
      }).not.toThrow();
      expect(r).toBeNull();
      expect(() => parseServer(h as string)).not.toThrow();
    }
  });

  it('survives random garbage', () => {
    const rng = new Rng(67);
    const alphabet = '{}[]":,tincmdsseq0123456789.e-\\u nullfalsetrue hello';
    const base = encodeClient({ t: 'in', cmds: [cmd(1), cmd(2)] });
    for (let i = 0; i < 1500; i++) {
      let s = '';
      if (i % 2 === 0) {
        const len = rng.int(60);
        for (let j = 0; j < len; j++) s += alphabet[rng.int(alphabet.length)];
      } else {
        // mutate a valid frame
        const at = rng.int(base.length);
        s = base.slice(0, at) + alphabet[rng.int(alphabet.length)] + base.slice(at + rng.int(3));
      }
      let c: ClientMsg | null = null;
      expect(() => {
        c = parseClient(s);
        parseServer(s);
      }).not.toThrow();
      if (c) expect(typeof (c as ClientMsg).t).toBe('string');
    }
  });

  it('sanitises what it accepts', () => {
    const many: InputCmd[] = [];
    for (let i = 1; i <= 12; i++) many.push(cmd(i, { moveX: 5, moveZ: -9, pitch: 99, buttons: 0xfff, emote: 'bogus' as never }));
    const m = parseClient(JSON.stringify({ t: 'in', cmds: many }));
    expect(m && m.t).toBe('in');
    if (m && m.t === 'in') {
      expect(m.cmds.length).toBe(8);
      expect(m.cmds[7].seq).toBe(12);
      expect(m.cmds[0].moveX).toBe(1);
      expect(m.cmds[0].moveZ).toBe(-1);
      expect(Math.abs(m.cmds[0].pitch)).toBeLessThan(1.6);
      expect(m.cmds[0].buttons).toBe(0xff);
      expect(m.cmds[0].emote).toBe('');
    }
    const h = parseClient(JSON.stringify({ t: 'hello', v: GAME_VERSION, join: { ...join('  \u0000\u202e  ', 'abc-123'), cosmetics: { hat: 'nope', skin: 'gold', title: 'zzz' }, level: 9999 } }));
    expect(h && h.t).toBe('hello');
    if (h && h.t === 'hello') {
      expect(h.join.name).toBe('Kotek');
      expect(h.join.cosmetics).toEqual({ hat: 'none', skin: 'gold', title: '' });
      expect(h.join.level).toBeLessThanOrEqual(67);
    }
    const c = parseClient(JSON.stringify({ t: 'create', opts: { name: 'x'.repeat(99), mapId: 'zzz', maxPlayers: 99, fillBots: 50, botLevel: 'god', private: true, matchS: 1, fragLimit: 1000 } }));
    expect(c && c.t).toBe('create');
    if (c && c.t === 'create') {
      expect(c.opts).toEqual({ name: 'x'.repeat(32), mapId: '', maxPlayers: 12, fillBots: 12, botLevel: 'dachowiec', private: true, matchS: 60, fragLimit: 100 });
    }
    const chat = parseClient(JSON.stringify({ t: 'chat', text: 'a'.repeat(500) }));
    expect(chat && chat.t === 'chat' && chat.text.length).toBe(120);
    expect(parseClient(encodeClient({ t: 'ping', c: 5, rtt: 42 }))).toEqual({ t: 'ping', c: 5, rtt: 42 });
    expect(parseServer(encodeServer({ t: 'pong', c: 1, tick: 2 }))).toEqual({ t: 'pong', c: 1, tick: 2 });
    expect(parseServer('{"t":"snap","s":{"tick":1}}')).toBeNull();
    expect(publicProfileId('abc')).not.toContain('abc');
  });
});

// ---------------------------------------------------------------------------
describe('RoomCore', () => {
  it('plays a whole match: joined -> live -> end (one result) -> vote -> joined again', () => {
    const sent: ServerMsg[] = [];
    const results: { clientId: number; r: MatchResult }[] = [];
    const opts: RoomOptions = { name: 'Test', mapId: MAP_IDS[0], maxPlayers: 4, fillBots: 3, botLevel: 'kociak', private: false, matchS: 2, fragLimit: 30 };
    const room = new RoomCore(
      't1',
      opts,
      {
        send: (clientId, msg) => {
          expect(clientId).toBe(7);
          sent.push(msg);
        },
        onResult: (clientId, _join, r) => results.push({ clientId, r }),
      },
      6767,
    );
    expect(room.info().bots).toBe(3);
    room.addClient(7, join('Tester', 'p-1'));
    expect(room.humanCount).toBe(1);
    expect(room.info().bots).toBe(2); // a bot yielded its seat
    expect(sent.length).toBe(1);
    const first = sent[0];
    expect(first.t).toBe('joined');
    if (first.t !== 'joined') return;
    expect(first.mapId).toBe(MAP_IDS[0]);
    expect(first.roster.length).toBe(3);
    expect(first.roster.some((r) => r.id === first.yourId && !r.bot)).toBe(true);

    // hostile / odd in-room input never throws
    expect(() => room.handle(7, { t: 'in', cmds: [null as unknown as InputCmd] })).not.toThrow();
    expect(() => room.handle(999, { t: 'vote', idx: 0 })).not.toThrow();
    room.handle(7, { t: 'ping', c: 5, rtt: 40 });
    expect(sent[sent.length - 1]).toEqual({ t: 'pong', c: 5, tick: 0 });

    const phases: string[] = [];
    const snapTicks: number[] = [];
    let lastSnap: Snapshot | null = null;
    let seq = 0;
    let voted = false;
    let cursor = sent.length;
    let second: Extract<ServerMsg, { t: 'joined' }> | null = null;
    let snapsAfterSecond = 0;
    const maxTicks = (6 + 2 + 9 + 12 + 3) * 60;
    for (let i = 0; i < maxTicks && snapsAfterSecond < 3; i++) {
      seq++;
      room.handle(7, { t: 'in', cmds: [cmd(seq, { moveZ: 1, yaw: i * 0.01 })] });
      room.tick();
      for (; cursor < sent.length; cursor++) {
        const m = sent[cursor];
        if (m.t === 'joined') {
          second = m;
        } else if (m.t === 'snap') {
          lastSnap = m.s;
          if (second) snapsAfterSecond++;
          else snapTicks.push(m.s.tick);
          expect(m.s.ack).toBe(seq); // every input is consumed the tick it arrives
          for (const ev of m.s.events) if (ev.t === 'phase') phases.push(ev.phase);
          if (m.s.match.phase === 'vote' && !voted) {
            voted = true;
            expect(m.s.match.voteOptions.length).toBeGreaterThan(0);
            room.handle(7, { t: 'vote', idx: 0 });
          }
        }
      }
    }

    // 30 Hz snapshots
    expect(snapTicks.length).toBeGreaterThan(500);
    for (let i = 1; i < snapTicks.length; i++) expect(snapTicks[i] - snapTicks[i - 1]).toBe(SNAPSHOT_EVERY);
    // full phase cycle, then the next match starts
    expect(phases.slice(0, 4)).toEqual(['warmup', 'live', 'end', 'vote']);
    // exactly one result
    const resultMsgs = sent.filter((m) => m.t === 'result');
    expect(resultMsgs.length).toBe(1);
    expect(results.length).toBe(1);
    expect(results[0].clientId).toBe(7);
    expect(results[0].r.you).not.toBeNull();
    expect(results[0].r.standings.length).toBe(3);
    // map rotation
    expect(voted).toBe(true);
    expect(second).not.toBeNull();
    const sec = second as unknown as Extract<ServerMsg, { t: 'joined' }>;
    expect(MAP_IDS).toContain(sec.mapId);
    expect(sec.roster.length).toBe(3);
    expect(sec.tick).toBe(0);
    expect(lastSnap).not.toBeNull();
    const ls = lastSnap as unknown as Snapshot;
    expect(ls.you).not.toBeNull();
    expect(ls.players.length).toBe(3);
    expect(ls.players.some((p) => p.id === sec.yourId)).toBe(true);
    expect(ls.match.mapId).toBe(sec.mapId);

    room.removeClient(7);
    expect(room.humanCount).toBe(0);
    expect(room.info().bots).toBe(3);
  });
});

// ---------------------------------------------------------------------------
describe('offline game client', () => {
  it('runs 600 frames in node: predicts, moves, receives events', () => {
    const opts: RoomOptions = { name: 'Offline', mapId: MAP_IDS[0], maxPlayers: 12, fillBots: 4, botLevel: 'kociak', private: true, matchS: 120, fragLimit: 30 };
    const client = createOfflineClient(join('Gracz', 'offline-1'), opts);
    const view = client.view;
    expect(view.local).toBeNull();
    expect(view.online).toBe(false);
    expect(view.map.id).toBe(MAP_IDS[0]);
    expect(view.roster.length).toBe(4);
    expect(view.roster.some((r) => r.id === view.localId)).toBe(true);
    expect(view.match.phase).toBe('warmup');

    let frame = 0;
    const sample = (): InputSample => ({
      moveX: 0,
      moveZ: 1,
      yaw: frame * 0.004,
      pitch: 0,
      buttons: (frame % 90 === 0 ? BTN.JUMP : 0) | (frame > 420 && frame % 40 < 20 ? BTN.FIRE : 0),
      weapon: 0,
      emote: '',
    });
    const events: GameEvent[] = [];
    let travelled = 0;
    let px = 0;
    let pz = 0;
    let havePrev = false;
    for (frame = 0; frame < 600; frame++) {
      client.update(1 / 60, sample);
      for (const ev of client.pollEvents()) events.push(ev);
      const l = view.local;
      if (l && l.alive) {
        expect(Number.isFinite(l.renderPos.x + l.renderPos.y + l.renderPos.z + l.eye.y + l.spread)).toBe(true);
        if (havePrev) {
          const d = Math.hypot(l.renderPos.x - px, l.renderPos.z - pz);
          if (d < 1) travelled += d;
        }
        px = l.renderPos.x;
        pz = l.renderPos.z;
        havePrev = true;
      } else {
        havePrev = false;
      }
    }
    expect(view.local).not.toBeNull();
    expect(view.match.phase).toBe('live');
    expect(view.serverTick).toBeGreaterThan(560);
    expect(view.players.size).toBe(4);
    const me = view.players.get(view.localId);
    expect(me && me.isLocal).toBe(true);
    expect(me && me.roster.name).toBe('Gracz');
    expect(travelled).toBeGreaterThan(3);
    expect(events.length).toBeGreaterThan(0);
    expect(events.some((e) => e.t === 'phase' && e.phase === 'live')).toBe(true);
    // the local cat's cosmetics come from prediction exactly once (server echoes are suppressed)
    const myShots = events.filter((e): e is Extract<GameEvent, { t: 'shot' }> => e.t === 'shot' && e.by === view.localId);
    const seqs = new Set(myShots.map((s) => s.seq));
    expect(seqs.size).toBe(myShots.length);
    expect(events.some((e) => e.t === 'jump' && e.by === view.localId) || myShots.length > 0).toBe(true);

    // hostile frames never throw
    expect(() => client.update(NaN, sample)).not.toThrow();
    expect(() => client.update(5, () => ({ moveX: NaN, moveZ: Infinity, yaw: NaN, pitch: NaN, buttons: -1, weapon: 99, emote: '' }))).not.toThrow();
    client.chat('miau');
    client.setClass('zmyk');
    client.close();
    expect(() => client.update(1 / 60, sample)).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
describe('dedicated server (end to end)', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kici-net-'));
  afterAll(() => {
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  class TestClient {
    readonly ws: WebSocket;
    readonly inbox: ServerMsg[] = [];
    private waiters: { pred: (m: ServerMsg) => boolean; resolve: (m: ServerMsg) => void }[] = [];
    constructor(url: string) {
      this.ws = new WebSocket(url);
      this.ws.on('message', (data) => {
        const m = parseServer(String(data));
        if (!m) return;
        this.inbox.push(m);
        for (let i = 0; i < this.waiters.length; i++) {
          if (this.waiters[i].pred(m)) {
            const w = this.waiters.splice(i, 1)[0];
            w.resolve(m);
            break;
          }
        }
      });
    }
    open(): Promise<void> {
      return new Promise((resolve, reject) => {
        this.ws.once('open', () => resolve());
        this.ws.once('error', reject);
      });
    }
    send(m: ClientMsg): void {
      this.ws.send(encodeClient(m));
    }
    next<T extends ServerMsg>(pred: (m: ServerMsg) => boolean, ms = 8000): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout waiting for a server message')), ms);
        this.waiters.push({
          pred,
          resolve: (m) => {
            clearTimeout(timer);
            resolve(m as T);
          },
        });
      });
    }
  }

  it('seats two WebSocket clients in one room and answers HTTP', async () => {
    const srv = await startServer({ port: 0, dataDir, staticDir: dataDir, quiet: true });
    try {
      expect(srv.port).toBeGreaterThan(0);
      const url = `ws://127.0.0.1:${srv.port}/ws`;
      const a = new TestClient(url);
      const b = new TestClient(url);
      await Promise.all([a.open(), b.open()]);

      // garbage and pre-hello messages do not break the connection
      a.ws.send('garbage');
      a.send({ t: 'quick' });
      const refused = await a.next<Extract<ServerMsg, { t: 'error' }>>((m) => m.t === 'error');
      expect(refused.code).toBe('hello');

      a.send({ t: 'hello', v: GAME_VERSION, join: join('Ala', 'ala-1') });
      b.send({ t: 'hello', v: GAME_VERSION, join: join('Bolek', 'bolek-2') });
      const wa = await a.next<Extract<ServerMsg, { t: 'welcome' }>>((m) => m.t === 'welcome');
      await b.next((m) => m.t === 'welcome');
      expect(wa.v).toBe(GAME_VERSION);
      expect(wa.motd.length).toBeGreaterThan(0);

      a.send({ t: 'quick' });
      const ja = await a.next<Extract<ServerMsg, { t: 'joined' }>>((m) => m.t === 'joined');
      b.send({ t: 'quick' });
      const jb = await b.next<Extract<ServerMsg, { t: 'joined' }>>((m) => m.t === 'joined');
      expect(jb.room.id).toBe(ja.room.id);
      expect(jb.yourId).not.toBe(ja.yourId);
      expect(jb.room.players).toBe(2);

      const both = (m: ServerMsg): boolean => m.t === 'snap' && m.s.players.some((p) => p.id === ja.yourId) && m.s.players.some((p) => p.id === jb.yourId);
      const sa = await a.next<Extract<ServerMsg, { t: 'snap' }>>(both);
      const sb = await b.next<Extract<ServerMsg, { t: 'snap' }>>(both);
      expect(sa.s.you).not.toBeNull();
      expect(sb.s.players.length).toBe(8);

      // inputs are acknowledged
      a.send({ t: 'in', cmds: [cmd(1, { moveZ: 1 }), cmd(2, { moveZ: 1 })] });
      const acked = await a.next<Extract<ServerMsg, { t: 'snap' }>>((m) => m.t === 'snap' && m.s.ack >= 2);
      expect(acked.s.ack).toBe(2);

      a.send({ t: 'rooms' });
      const rooms = await a.next<Extract<ServerMsg, { t: 'rooms' }>>((m) => m.t === 'rooms');
      expect(rooms.rooms.length).toBe(1);
      expect(rooms.rooms[0].players).toBe(2);

      const health = (await (await fetch(`http://127.0.0.1:${srv.port}/health`)).json()) as { ok: boolean; rooms: number; players: number; uptime: number };
      expect(health.ok).toBe(true);
      expect(health.rooms).toBe(1);
      expect(health.players).toBe(2);
      const lbRes = await fetch(`http://127.0.0.1:${srv.port}/api/leaderboard`);
      expect(lbRes.status).toBe(200);
      expect(lbRes.headers.get('access-control-allow-origin')).toBe('*');
      const lb = (await lbRes.json()) as LeaderboardEntry[];
      expect(Array.isArray(lb)).toBe(true);
      const roomsHttp = (await (await fetch(`http://127.0.0.1:${srv.port}/api/rooms`)).json()) as unknown[];
      expect(roomsHttp.length).toBe(1);
      // path traversal stays inside the static dir
      const evil = await fetch(`http://127.0.0.1:${srv.port}/..%2f..%2f..%2fetc%2fpasswd`);
      expect(evil.status).toBeGreaterThanOrEqual(400);

      a.ws.close();
      b.ws.close();
    } finally {
      await srv.close();
    }
  });
});
