/**
 * Kici-Shooter 67 - dedicated server.
 *
 * One Node process: HTTP (built client from dist/, /api/leaderboard, /api/rooms, /health) plus a
 * WebSocket lobby on /ws that seats players in RoomCore instances. All rooms share one fixed-step
 * 60 Hz loop. Bundled by esbuild to dist-server/server.cjs ("npm run build:server"); the Electron
 * shell requires that bundle and calls startServer() to host LAN games.
 */
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';
import { WebSocketServer } from 'ws';
import type { RawData, WebSocket } from 'ws';
import { DEFAULT_PORT, FRAG_LIMIT, GAME_VERSION, MATCH_SECONDS, MAX_PLAYERS, TICK_RATE } from '../shared/constants';
import { MAX_FRAME_BYTES, encodeServer, parseClient, publicProfileId } from '../shared/protocol';
import { RoomCore } from '../shared/room';
import { Accounts, fileStore, pgStore, verifyCaptcha } from './auth';
import type { Store } from './auth';
import type { ClientMsg, JoinInfo, LeaderboardEntry, MatchResult, RoomInfo, RoomOptions, ServerMsg } from '../shared/types';

export interface ServerOptions {
  /** TCP port (0 = any free port). Default: env PORT or 6767. */
  port?: number;
  /** Directory with the built client. Default: env KICI_STATIC_DIR or ../dist next to the bundle. */
  staticDir?: string;
  /** Directory for leaderboard.json. Default: env KICI_DATA_DIR or ./data. */
  dataDir?: string;
  quiet?: boolean;
  /** Require an account to play. Default: env KICI_ACCOUNTS=1 or a configured DATABASE_URL. */
  accounts?: boolean;
}

export interface RunningServer {
  port: number;
  close(): Promise<void>;
}

const MAX_ROOMS = 40;
const MAX_CONNECTIONS = 200;
const MAX_CONNECTIONS_PER_IP = 8;
const MAX_MSGS_PER_SECOND = 240;
const MAX_BAD_MSGS = 30;
const HEARTBEAT_MS = 15000;
const EMPTY_ROOM_MS = 20000;
const TICK_MS = 1000 / TICK_RATE;
const MAX_CATCHUP_TICKS = 4;
const LEADERBOARD_TOP = 100;
const LEADERBOARD_CAP = 5000;
const SAVE_DEBOUNCE_MS = 1500;
const MAX_ACCOUNTS = 10;
const AUTH_POSTS_PER_MINUTE = 12;
const MAX_BODY_BYTES = 4096;
const MAX_PROFILE_BYTES = 256 * 1024;
/** A client that lets this much data pile up unsent is dropped. */
const MAX_BUFFERED_BYTES = 4 * 1024 * 1024;
const SLOW_BUFFERED_BYTES = 512 * 1024;
const WS_OPEN = 1;

const MOTDS = [
  'Witaj, kotku. Tu się nie dzielimy zabawkami. SIX SEVEN!',
  'To jest serwer. Serwer mruczy. Serwer liczy fragi po 67.',
  'Kotki są grzeczne. Kotki mają karabiny. Miłej zabawy!',
  'Dziś w kuwecie: skibidi, sigma i dużo śledzi.',
  'Mama mówi: najpierw frag, potem drzemka.',
];

const ROOM_NAMES = ['Puchatych Łapek', 'Zimnego Mleka', 'Kartonowego Pudła', 'Skibidi Kuwety', 'Głośnego Mruczenia', 'Latających Śledzi', 'Sigma Kotków', 'Sześć Siedem'];

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

// ---------------------------------------------------------------------------
// Leaderboard
// ---------------------------------------------------------------------------

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

class Leaderboard {
  private readonly entries = new Map<string, LeaderboardEntry>();
  private readonly store: Store;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;
  private readonly log: (line: string) => void;

  constructor(store: Store, log: (line: string) => void) {
    this.store = store;
    this.log = log;
  }

  /** Missing / corrupt data is tolerated: the board simply starts empty. */
  async load(): Promise<void> {
    const data = await this.store.read('leaderboard').catch(() => undefined);
    if (typeof data !== 'object' || data === null) return;
    const rows: unknown[] = Array.isArray(data) ? data : Object.values(data as Record<string, unknown>);
    for (const row of rows) {
      if (typeof row !== 'object' || row === null) continue;
      const r = row as Record<string, unknown>;
      if (typeof r.profileId !== 'string' || !r.profileId || r.profileId.length > 64) continue;
      this.entries.set(r.profileId, {
        profileId: r.profileId,
        name: typeof r.name === 'string' ? r.name.slice(0, 32) : 'Kotek',
        level: num(r.level) || 1,
        kills: num(r.kills),
        deaths: num(r.deaths),
        wins: num(r.wins),
        matches: num(r.matches),
        score: num(r.score),
        best67: num(r.best67),
        bestStreak: num(r.bestStreak),
        updated: num(r.updated),
      });
      if (this.entries.size >= LEADERBOARD_CAP) break;
    }
  }

  record(join: JoinInfo, result: MatchResult): void {
    const you = result.you;
    if (!you) return;
    let e = this.entries.get(join.profileId);
    if (!e) {
      e = { profileId: join.profileId, name: join.name, level: join.level, kills: 0, deaths: 0, wins: 0, matches: 0, score: 0, best67: 0, bestStreak: 0, updated: 0 };
      this.entries.set(join.profileId, e);
    }
    e.name = join.name;
    e.level = join.level;
    e.kills += num(you.kills);
    e.deaths += num(you.deaths);
    if (you.place === 1) e.wins += 1;
    e.matches += 1;
    e.score += Math.round(num(you.score));
    e.best67 += num(you.true67);
    if (you.bestStreak > e.bestStreak) e.bestStreak = you.bestStreak;
    e.updated = Date.now();
    if (this.entries.size > LEADERBOARD_CAP) {
      let worst: LeaderboardEntry | null = null;
      for (const x of this.entries.values()) if (x !== e && (!worst || x.score < worst.score)) worst = x;
      if (worst) this.entries.delete(worst.profileId);
    }
    this.dirty = true;
    if (!this.timer) this.timer = setTimeout(() => void this.save(), SAVE_DEBOUNCE_MS);
  }

  /** Best rows by score. Profile ids are published only in their hashed public form. */
  top(n: number): LeaderboardEntry[] {
    const all = Array.from(this.entries.values());
    all.sort((a, b) => b.score - a.score || b.kills - a.kills);
    const out: LeaderboardEntry[] = [];
    for (let i = 0; i < all.length && i < n; i++) out.push({ ...all[i], profileId: publicProfileId(all[i].profileId) });
    return out;
  }

  private serialise(): string {
    const obj: Record<string, LeaderboardEntry> = {};
    for (const [k, v] of this.entries) obj[k] = v;
    return JSON.stringify(obj);
  }

  /** Debounced write. */
  private save(): Promise<void> {
    this.timer = null;
    if (!this.dirty) return Promise.resolve();
    this.dirty = false;
    return this.store.write('leaderboard', this.serialise()).catch((err: unknown) => this.log('leaderboard: zapis nieudany: ' + String(err)));
  }

  /** Final write (shutdown). */
  flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    return this.save();
  }
}

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------

interface Conn {
  id: number;
  ws: WebSocket;
  ip: string;
  join: JoinInfo | null;
  room: ServerRoom | null;
  alive: boolean;
  windowStart: number;
  windowCount: number;
  bad: number;
}

interface ServerRoom {
  core: RoomCore;
  /** Epoch ms since the room has no humans (0 = occupied). */
  emptySince: number;
}

function defaultStaticDir(): string {
  if (process.env.KICI_STATIC_DIR) return path.resolve(process.env.KICI_STATIC_DIR);
  // CommonJS bundle: dist-server/server.cjs -> ../dist ; dev (tsx, ESM): ./dist of the project
  if (typeof __dirname === 'string' && /dist-server$/.test(__dirname)) return path.resolve(__dirname, '..', 'dist');
  return path.resolve(process.cwd(), 'dist');
}

export async function startServer(opts: ServerOptions = {}): Promise<RunningServer> {
  const envPort = Number(process.env.PORT);
  const port = opts.port ?? (Number.isFinite(envPort) && envPort > 0 ? envPort : DEFAULT_PORT);
  const staticDir = path.resolve(opts.staticDir ?? defaultStaticDir());
  const dataDir = path.resolve(opts.dataDir ?? process.env.KICI_DATA_DIR ?? './data');
  const quiet = opts.quiet === true;
  const log = (line: string): void => {
    if (!quiet) console.log('[kici] ' + line);
  };

  const startedAt = Date.now();
  const dbUrl = process.env.DATABASE_URL ?? '';
  const store: Store = dbUrl ? await pgStore(dbUrl, log) : fileStore(dataDir);
  const board = new Leaderboard(store, log);
  await board.load();
  const accountsOn = opts.accounts ?? (process.env.KICI_ACCOUNTS === '1' || dbUrl !== '');
  const accounts = new Accounts(store, MAX_ACCOUNTS);
  if (accountsOn) await accounts.init();
  const captchaSecret = process.env.HCAPTCHA_SECRET ?? '';
  const captchaSitekey = captchaSecret ? (process.env.HCAPTCHA_SITEKEY ?? '') : '';
  const authHits = new Map<string, number>();
  /** Behind the host's proxy the socket address is the proxy: use the forwarded client address. */
  const clientIp = (req: http.IncomingMessage): string => {
    const fwd = process.env.KICI_TRUST_PROXY === '1' ? req.headers['x-forwarded-for'] : undefined;
    const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0].trim();
    return first || req.socket.remoteAddress || 'unknown';
  };
  const conns = new Map<number, Conn>();
  const perIp = new Map<string, number>();
  const rooms = new Map<string, ServerRoom>();
  let nextConnId = 1;
  let roomCounter = 0;
  let closing = false;

  // --- helpers ---------------------------------------------------------------

  const sendTo = (conn: Conn, msg: ServerMsg): void => {
    const ws = conn.ws;
    if (ws.readyState !== WS_OPEN) return;
    const buffered = ws.bufferedAmount;
    if (buffered > MAX_BUFFERED_BYTES) {
      ws.terminate();
      return;
    }
    if (buffered > SLOW_BUFFERED_BYTES && msg.t === 'snap') return; // slow line: skip a snapshot
    try {
      ws.send(encodeServer(msg));
    } catch {
      // the close event cleans up
    }
  };

  const sendError = (conn: Conn, code: string, msg: string): void => sendTo(conn, { t: 'error', code, msg });

  const publicRooms = (): RoomInfo[] => {
    const out: RoomInfo[] = [];
    for (const r of rooms.values()) if (!r.core.opts.private) out.push(r.core.info());
    return out;
  };

  const humanTotal = (): number => {
    let n = 0;
    for (const r of rooms.values()) n += r.core.humanCount;
    return n;
  };

  const createRoom = (roomOpts: RoomOptions): ServerRoom | null => {
    if (rooms.size >= MAX_ROOMS) return null;
    roomCounter++;
    const id = 'r' + roomCounter.toString(36) + Math.floor(Math.random() * 1679616).toString(36);
    const o: RoomOptions = { ...roomOpts, name: roomOpts.name || `Pokój ${ROOM_NAMES[roomCounter % ROOM_NAMES.length]} #${roomCounter}` };
    const core = new RoomCore(id, o, {
      send: (clientId, msg) => {
        const c = conns.get(clientId);
        if (c) sendTo(c, msg);
      },
      onResult: (_clientId, join, result) => board.record(join, result),
    });
    const room: ServerRoom = { core, emptySince: Date.now() };
    rooms.set(id, room);
    log(`pokój ${id} "${o.name}" otwarty (${rooms.size} razem)`);
    return room;
  };

  const leaveRoom = (conn: Conn): void => {
    const room = conn.room;
    if (!room) return;
    conn.room = null;
    try {
      room.core.removeClient(conn.id);
    } catch (err) {
      log('removeClient: ' + String(err));
    }
    if (room.core.humanCount === 0) room.emptySince = Date.now();
  };

  const enterRoom = (conn: Conn, room: ServerRoom): void => {
    if (!conn.join) return;
    if (conn.room === room) return;
    if (!room.core.canJoin()) {
      sendError(conn, 'full', 'Ten pokój jest pełny. Kotki siedzą już jeden na drugim.');
      return;
    }
    leaveRoom(conn);
    conn.room = room;
    room.emptySince = 0;
    room.core.addClient(conn.id, conn.join);
  };

  const destroyRoom = (room: ServerRoom, reason: string): void => {
    rooms.delete(room.core.id);
    for (const c of conns.values()) {
      if (c.room !== room) continue;
      c.room = null;
      sendTo(c, { t: 'kicked', reason });
    }
  };

  const quickPlay = (conn: Conn): void => {
    leaveRoom(conn); // quick play always answers with a fresh 'joined'
    let best: ServerRoom | null = null;
    for (const r of rooms.values()) {
      if (r.core.opts.private || !r.core.canJoin() || r.core.matchPhase === 'vote') continue;
      if (!best || r.core.humanCount > best.core.humanCount) best = r;
    }
    if (!best) {
      best = createRoom({ name: '', mapId: '', maxPlayers: MAX_PLAYERS, fillBots: 8, botLevel: 'dachowiec', private: false, matchS: MATCH_SECONDS, fragLimit: FRAG_LIMIT });
    }
    if (!best) {
      sendError(conn, 'busy', 'Serwer jest pełen pokoi. Spróbuj za chwilę, kotku.');
      return;
    }
    enterRoom(conn, best);
  };

  const onClientMsg = (conn: Conn, msg: ClientMsg): void => {
    if (msg.t === 'hello') {
      if (msg.v !== GAME_VERSION) {
        sendError(conn, 'version', 'Masz inną wersję gry niż serwer. Odśwież stronę, kotku.');
        return;
      }
      if (accountsOn) {
        const name = accounts.verify(msg.token);
        if (!name) {
          sendError(conn, 'auth', 'Zaloguj się, kotku. Bez konta nie wpuszczamy.');
          return;
        }
        // the account decides the nick and the leaderboard row, not the client
        conn.join = { ...msg.join, name, profileId: Accounts.profileId(name) };
      } else conn.join = msg.join;
      sendTo(conn, { t: 'welcome', v: GAME_VERSION, motd: MOTDS[Math.floor(Math.random() * MOTDS.length)] });
      return;
    }
    if (!conn.join) {
      sendError(conn, 'hello', 'Najpierw się przywitaj, kotku.');
      return;
    }
    switch (msg.t) {
      case 'rooms':
        sendTo(conn, { t: 'rooms', rooms: publicRooms() });
        break;
      case 'quick':
        quickPlay(conn);
        break;
      case 'create': {
        const room = createRoom(msg.opts);
        if (!room) sendError(conn, 'busy', 'Serwer jest pełen pokoi. Spróbuj za chwilę, kotku.');
        else enterRoom(conn, room);
        break;
      }
      case 'join': {
        const room = rooms.get(msg.roomId);
        if (!room) sendError(conn, 'notfound', 'Nie ma takiego pokoju. Może schował się w kartonie.');
        else enterRoom(conn, room);
        break;
      }
      case 'leaveRoom':
        leaveRoom(conn);
        sendTo(conn, { t: 'rooms', rooms: publicRooms() });
        break;
      default:
        if (conn.room) conn.room.core.handle(conn.id, msg);
        break;
    }
  };

  // --- HTTP ------------------------------------------------------------------

  const sendJson = (res: http.ServerResponse, status: number, body: unknown, head: boolean): void => {
    const text = JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(text),
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(head ? undefined : text);
  };

  const sendPlain = (res: http.ServerResponse, status: number, text: string): void => {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': Buffer.byteLength(text), 'Cache-Control': 'no-store' });
    res.end(text);
  };

  const serveFile = (res: http.ServerResponse, file: string, urlPath: string, head: boolean, fallback: boolean): void => {
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) {
        if (fallback) serveFile(res, path.join(staticDir, 'index.html'), '/index.html', head, false);
        else sendPlain(res, 404, 'Nie ma takiej strony. Kotek szukał wszędzie.');
        return;
      }
      const ext = path.extname(file).toLowerCase();
      const cache = ext === '.html' ? 'no-cache' : urlPath.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
      res.writeHead(200, {
        'Content-Type': CONTENT_TYPES[ext] ?? 'application/octet-stream',
        'Content-Length': st.size,
        'Cache-Control': cache,
        'X-Content-Type-Options': 'nosniff',
      });
      if (head) {
        res.end();
        return;
      }
      const stream = fs.createReadStream(file);
      stream.on('error', () => res.destroy());
      stream.pipe(res);
    });
  };

  const readBody = (req: http.IncomingMessage, maxBytes = MAX_BODY_BYTES): Promise<Record<string, unknown> | null> =>
    new Promise((resolve) => {
      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', (c: Buffer) => {
        size += c.length;
        if (size > maxBytes) {
          resolve(null);
          req.destroy();
        } else chunks.push(c);
      });
      req.on('error', () => resolve(null));
      req.on('end', () => {
        try {
          const v: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          resolve(typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null);
        } catch {
          resolve(null);
        }
      });
    });

  const onAuth = async (req: http.IncomingMessage, res: http.ServerResponse, pathname: string, method: string): Promise<void> => {
    if (pathname === '/api/auth/config' && (method === 'GET' || method === 'HEAD')) {
      sendJson(res, 200, { required: accountsOn, sitekey: captchaSitekey, slots: accountsOn ? accounts.slots : 0, max: accounts.max }, method === 'HEAD');
      return;
    }
    if (pathname === '/api/auth/profile' && method === 'POST' && accountsOn) {
      // Account progress: { token } reads the saved profile, { token, profile } saves it first.
      // ponytail: last write wins, the client picks the copy with more xp. Per-field merge if two devices ever fight.
      const body = await readBody(req, MAX_PROFILE_BYTES);
      const name = body ? accounts.verify(body.token) : null;
      if (!body || !name) {
        sendJson(res, 401, { error: 'auth', msg: 'Zaloguj się, kotku. Bez konta nie wpuszczamy.' }, false);
        return;
      }
      const key = 'profile-' + Accounts.profileId(name);
      const mine = typeof body.profile === 'object' && body.profile !== null ? body.profile : null;
      if (mine) await store.write(key, JSON.stringify(mine));
      sendJson(res, 200, { name, profile: mine ?? (await store.read(key)) ?? null }, false);
      return;
    }
    const action = pathname === '/api/auth/register' ? 'register' : pathname === '/api/auth/login' ? 'login' : '';
    if (!action || !accountsOn) {
      sendJson(res, 404, { error: 'notfound', msg: 'Tu nie ma kont, kotku.' }, false);
      return;
    }
    if (method !== 'POST') {
      sendJson(res, 405, { error: 'method', msg: 'Tak nie wolno.' }, false);
      return;
    }
    const ip = clientIp(req);
    const hits = (authHits.get(ip) ?? 0) + 1;
    authHits.set(ip, hits);
    if (hits > AUTH_POSTS_PER_MINUTE) {
      sendJson(res, 429, { error: 'slow', msg: 'Za szybko, kotku. Odpocznij minutę.' }, false);
      return;
    }
    const body = await readBody(req);
    if (!body) {
      sendJson(res, 400, { error: 'body', msg: 'Kotek nie rozumie tej wiadomości.' }, false);
      return;
    }
    if (action === 'register' && captchaSitekey && accounts.slots > 0 && !(await verifyCaptcha(captchaSecret, captchaSitekey, body.captcha))) {
      sendJson(res, 400, { error: 'captcha', msg: 'Zaznacz, że nie jesteś robotem. Roboty nie mają ogonków.' }, false);
      return;
    }
    const r = action === 'register' ? await accounts.register(body.name, body.password) : await accounts.login(body.name, body.password);
    if (r.ok) {
      if (action === 'register') log(`nowe konto "${r.name}" (${accounts.count}/${accounts.max})`);
      sendJson(res, 200, { token: r.token, name: r.name }, false);
    } else sendJson(res, r.status, { error: r.error, msg: r.msg }, false);
  };

  const onHttp = (req: http.IncomingMessage, res: http.ServerResponse): void => {
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    } catch {
      sendPlain(res, 400, 'Zły adres.');
      return;
    }
    const method = req.method ?? 'GET';
    const head = method === 'HEAD';
    if (pathname === '/health' || pathname.startsWith('/api/')) {
      if (method === 'OPTIONS') {
        res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' });
        res.end();
        return;
      }
      if (pathname.startsWith('/api/auth/')) {
        onAuth(req, res, pathname, method).catch((err: unknown) => {
          log('auth: ' + String(err));
          if (!res.headersSent) sendJson(res, 500, { error: 'server', msg: 'Kotek coś zepsuł.' }, false);
        });
        return;
      }
      if (method !== 'GET' && !head) {
        sendJson(res, 405, { error: 'method' }, false);
        return;
      }
      if (pathname === '/health') sendJson(res, 200, { ok: true, rooms: rooms.size, players: humanTotal(), uptime: Math.round((Date.now() - startedAt) / 1000) }, head);
      else if (pathname === '/api/leaderboard') sendJson(res, 200, board.top(LEADERBOARD_TOP), head);
      else if (pathname === '/api/rooms') sendJson(res, 200, publicRooms(), head);
      else sendJson(res, 404, { error: 'notfound' }, head);
      return;
    }
    if (method !== 'GET' && !head) {
      sendPlain(res, 405, 'Tak nie wolno.');
      return;
    }
    if (pathname.indexOf('\0') >= 0) {
      sendPlain(res, 400, 'Zły adres.');
      return;
    }
    const rel = pathname === '/' || pathname.endsWith('/') ? pathname + 'index.html' : pathname;
    const file = path.resolve(staticDir, '.' + path.posix.normalize('/' + rel));
    // path traversal protection: the resolved file must stay inside staticDir
    if (file !== staticDir && !file.startsWith(staticDir + path.sep)) {
      sendPlain(res, 403, 'Tam nie wolno, kotku.');
      return;
    }
    // unknown extension-less paths fall back to the app shell
    serveFile(res, file, rel, head, path.extname(file) === '');
  };

  const server = http.createServer((req, res) => {
    try {
      onHttp(req, res);
    } catch (err) {
      log('http: ' + String(err));
      if (!res.headersSent) sendPlain(res, 500, 'Kotek coś zepsuł.');
      else res.destroy();
    }
  });

  // --- WebSocket ---------------------------------------------------------------

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES, perMessageDeflate: false });

  const refuse = (socket: import('node:stream').Duplex, status: string): void => {
    try {
      socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    } catch {
      // ignore
    }
    socket.destroy();
  };

  server.on('upgrade', (req, socket, headBuf) => {
    let pathname = '/';
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    } catch {
      refuse(socket, '400 Bad Request');
      return;
    }
    if (pathname !== '/ws' && pathname !== '/ws/' && pathname !== '/') {
      refuse(socket, '404 Not Found');
      return;
    }
    const ip = clientIp(req);
    if (closing || conns.size >= MAX_CONNECTIONS || (perIp.get(ip) ?? 0) >= MAX_CONNECTIONS_PER_IP) {
      refuse(socket, '503 Service Unavailable');
      return;
    }
    wss.handleUpgrade(req, socket, headBuf, (ws) => onConnection(ws, ip));
  });

  const onConnection = (ws: WebSocket, ip: string): void => {
    const conn: Conn = { id: nextConnId++, ws, ip, join: null, room: null, alive: true, windowStart: Date.now(), windowCount: 0, bad: 0 };
    conns.set(conn.id, conn);
    perIp.set(ip, (perIp.get(ip) ?? 0) + 1);

    ws.on('pong', () => {
      conn.alive = true;
    });
    ws.on('error', () => {
      // 'close' follows
    });
    ws.on('close', () => {
      if (!conns.delete(conn.id)) return;
      const left = (perIp.get(ip) ?? 1) - 1;
      if (left > 0) perIp.set(ip, left);
      else perIp.delete(ip);
      leaveRoom(conn);
    });
    ws.on('message', (data: RawData, isBinary: boolean) => {
      // rate limit: a flooding connection is dropped
      const now = Date.now();
      if (now - conn.windowStart >= 1000) {
        conn.windowStart = now;
        conn.windowCount = 0;
      }
      if (++conn.windowCount > MAX_MSGS_PER_SECOND) {
        ws.terminate();
        return;
      }
      let msg: ClientMsg | null = null;
      if (!isBinary) {
        const raw = Array.isArray(data) ? Buffer.concat(data).toString('utf8') : Buffer.isBuffer(data) ? data.toString('utf8') : Buffer.from(data).toString('utf8');
        msg = parseClient(raw);
      }
      if (!msg) {
        if (++conn.bad > MAX_BAD_MSGS) ws.close(1008, 'bad messages');
        return;
      }
      try {
        onClientMsg(conn, msg);
      } catch (err) {
        log('message: ' + String(err));
      }
    });
  };

  // --- loops -------------------------------------------------------------------

  const hr = (): number => Number(process.hrtime.bigint() / 1000n) / 1000;
  let last = hr();
  let acc = 0;
  const loop = setInterval(() => {
    const now = hr();
    acc += now - last;
    last = now;
    let n = 0;
    while (acc >= TICK_MS && n < MAX_CATCHUP_TICKS) {
      acc -= TICK_MS;
      n++;
      for (const room of rooms.values()) {
        if (room.core.humanCount === 0) continue; // nobody watches: the cats nap
        try {
          room.core.tick();
        } catch (err) {
          log(`pokój ${room.core.id} wybuchł: ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
          destroyRoom(room, 'Pokój się zepsuł. Kotek przeprasza.');
        }
      }
    }
    if (acc > TICK_MS) acc = 0; // hopelessly behind: drop the backlog instead of spiralling
  }, 4);

  const housekeeping = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.core.humanCount > 0) {
        room.emptySince = 0;
      } else {
        if (room.emptySince === 0) room.emptySince = now;
        if (now - room.emptySince >= EMPTY_ROOM_MS) {
          rooms.delete(room.core.id);
          log(`pokój ${room.core.id} zamknięty (pusty)`);
        }
      }
    }
  }, 1000);
  const authWindow = setInterval(() => authHits.clear(), 60000);

  const heartbeat = setInterval(() => {
    for (const conn of conns.values()) {
      if (!conn.alive) {
        conn.ws.terminate();
        continue;
      }
      conn.alive = false;
      try {
        conn.ws.ping();
      } catch {
        conn.ws.terminate();
      }
    }
  }, HEARTBEAT_MS);

  // --- start / stop ------------------------------------------------------------

  const actualPort = await new Promise<number>((resolve, reject) => {
    const onError = (err: Error): void => reject(err);
    server.once('error', onError);
    server.listen(port, () => {
      server.removeListener('error', onError);
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : port);
    });
  }).catch((err: unknown) => {
    clearInterval(loop);
    clearInterval(housekeeping);
    clearInterval(heartbeat);
    clearInterval(authWindow);
    throw err;
  });
  server.on('error', (err) => log('http: ' + String(err)));

  log(`Kici-Shooter 67 mruczy na http://localhost:${actualPort}  (WebSocket: ws://localhost:${actualPort}/ws, klient: ${staticDir}${accountsOn ? `, konta: ${accounts.count}/${accounts.max}, captcha: ${captchaSitekey ? 'tak' : 'nie'}` : ''})`);

  let closed: Promise<void> | null = null;
  const close = (): Promise<void> => {
    if (closed) return closed;
    closing = true;
    clearInterval(loop);
    clearInterval(housekeeping);
    clearInterval(heartbeat);
    clearInterval(authWindow);
    for (const conn of conns.values()) conn.ws.terminate();
    rooms.clear();
    closed = new Promise<void>((resolve) => {
      wss.close(() => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
    })
      .then(() => board.flush())
      .then(() => store.close().catch(() => undefined));
    return closed;
  };

  return { port: actualPort, close };
}

// ---------------------------------------------------------------------------
// Entry point: runs only when executed directly (node dist-server/server.cjs, tsx src/server/index.ts)
// ---------------------------------------------------------------------------

function isMainModule(): boolean {
  try {
    if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) return true;
  } catch {
    // ESM: no require
  }
  const entry = (process.argv[1] ?? '').replace(/\\/g, '/');
  return /(^|\/)server\.cjs$/.test(entry) || /(^|\/)src\/server\/index\.ts$/.test(entry);
}

if (isMainModule()) {
  startServer()
    .then((srv) => {
      const stop = (): void => {
        void srv.close().then(() => process.exit(0));
        setTimeout(() => process.exit(0), 4000).unref();
      };
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
    })
    .catch((err: unknown) => {
      console.error('[kici] Serwer nie wstał:', err);
      process.exit(1);
    });
}
