/**
 * Kici-Shooter 67 - accounts and persistence for the dedicated server.
 *
 * Store: tiny key -> JSON-text storage. Postgres when DATABASE_URL is set (hosts without a disk),
 * otherwise plain files in the data directory.
 * Accounts: nick + scrypt password hash, HMAC-signed session tokens, hard cap on registrations.
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Pool } from 'pg';

export interface Store {
  /** Parsed JSON value or undefined (missing / corrupt). */
  read(key: string): Promise<unknown>;
  write(key: string, json: string): Promise<void>;
  close(): Promise<void>;
}

export function fileStore(dir: string): Store {
  const file = (key: string): string => path.join(dir, key + '.json');
  return {
    async read(key) {
      try {
        return JSON.parse(await fs.promises.readFile(file(key), 'utf8')) as unknown;
      } catch {
        return undefined;
      }
    },
    /** Atomic: temp file + rename. */
    async write(key, json) {
      await fs.promises.mkdir(dir, { recursive: true });
      const tmp = file(key) + '.tmp';
      await fs.promises.writeFile(tmp, json);
      await fs.promises.rename(tmp, file(key));
    },
    async close() {},
  };
}

// ponytail: one JSON row per key (all accounts in one row). Fine for a 10-account cap;
// move to a real users table with a unique index when the cap goes past a few hundred.
export async function pgStore(url: string, log: (line: string) => void): Promise<Store> {
  const local = /@(localhost|127\.0\.0\.1|[^/@.:]+)(:\d+)?\//.test(url); // bare host = private network
  const pool = new Pool({ connectionString: url, max: 2, ssl: local ? undefined : { rejectUnauthorized: false } });
  pool.on('error', (err) => log('baza: ' + String(err)));
  await pool.query('CREATE TABLE IF NOT EXISTS kici_kv (key text PRIMARY KEY, value text NOT NULL, updated timestamptz NOT NULL DEFAULT now())');
  return {
    async read(key) {
      const r = await pool.query<{ value: string }>('SELECT value FROM kici_kv WHERE key = $1', [key]);
      if (!r.rows.length) return undefined;
      try {
        return JSON.parse(r.rows[0].value) as unknown;
      } catch {
        return undefined;
      }
    },
    async write(key, json) {
      await pool.query('INSERT INTO kici_kv (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated = now()', [key, json]);
    },
    close: () => pool.end(),
  };
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

export const NAME_RE = /^[A-Za-z0-9_ąćęłńóśźżĄĆĘŁŃÓŚŹŻ-]{3,16}$/;
const PASSWORD_MIN = 6;
const PASSWORD_MAX = 72;
const TOKEN_TTL_MS = 30 * 24 * 3600 * 1000;

interface Account {
  name: string;
  salt: string;
  hash: string;
  created: number;
}

export type AuthResult = { ok: true; token: string; name: string } | { ok: false; status: number; error: string; msg: string };

const fail = (status: number, error: string, msg: string): AuthResult => ({ ok: false, status, error, msg });

const scrypt = (password: string, salt: string): Promise<string> =>
  new Promise((resolve, reject) => crypto.scrypt(password, salt, 32, (err, key) => (err ? reject(err) : resolve(key.toString('hex')))));

const b64 = (s: string | Buffer): string => Buffer.from(s).toString('base64url');

export class Accounts {
  private readonly users = new Map<string, Account>();
  private secret = '';

  constructor(
    private readonly store: Store,
    readonly max: number,
  ) {}

  async init(): Promise<void> {
    const data = await this.store.read('accounts');
    if (Array.isArray(data)) {
      for (const row of data as Account[]) {
        if (row && typeof row.name === 'string' && typeof row.salt === 'string' && typeof row.hash === 'string') this.users.set(row.name.toLowerCase(), row);
      }
    }
    const saved = await this.store.read('secret');
    if (typeof saved === 'string' && saved.length >= 32) this.secret = saved;
    else {
      this.secret = crypto.randomBytes(32).toString('hex');
      await this.store.write('secret', JSON.stringify(this.secret));
    }
  }

  get count(): number {
    return this.users.size;
  }

  get slots(): number {
    return Math.max(0, this.max - this.users.size);
  }

  async register(nameRaw: unknown, password: unknown): Promise<AuthResult> {
    const bad = this.validate(nameRaw, password);
    if (bad) return bad;
    const name = nameRaw as string;
    const key = name.toLowerCase();
    if (this.users.has(key)) return fail(409, 'taken', 'Ten nick jest zajęty. Inny kotek był szybszy.');
    if (this.slots <= 0) return fail(403, 'closed', 'Rejestracja zamknięta. Komplet kotków.');
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = await scrypt(password as string, salt);
    // re-check after the await: this block is synchronous, so the cap and the nick cannot be raced
    if (this.users.has(key)) return fail(409, 'taken', 'Ten nick jest zajęty. Inny kotek był szybszy.');
    if (this.slots <= 0) return fail(403, 'closed', 'Rejestracja zamknięta. Komplet kotków.');
    this.users.set(key, { name, salt, hash, created: Date.now() });
    try {
      await this.store.write('accounts', JSON.stringify(Array.from(this.users.values())));
    } catch {
      this.users.delete(key); // never hand out an account that was not saved
      return fail(503, 'storage', 'Baza śpi. Spróbuj za chwilę, kotku.');
    }
    return { ok: true, token: this.sign(name), name };
  }

  async login(nameRaw: unknown, password: unknown): Promise<AuthResult> {
    const wrong = fail(401, 'credentials', 'Zły nick albo hasło. Kotek kręci głową.');
    if (typeof nameRaw !== 'string' || typeof password !== 'string' || password.length > PASSWORD_MAX) return wrong;
    const user = this.users.get(nameRaw.toLowerCase());
    // hash even for unknown nicks, so the answer time does not reveal which nicks exist
    const hash = await scrypt(password, user ? user.salt : '00');
    if (!user || !crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(user.hash))) return wrong;
    return { ok: true, token: this.sign(user.name), name: user.name };
  }

  /** Account name for a valid, unexpired token of an existing account; otherwise null. */
  verify(token: unknown): string | null {
    if (typeof token !== 'string') return null;
    const dot = token.indexOf('.');
    if (dot <= 0) return null;
    const body = token.slice(0, dot);
    const mac = Buffer.from(token.slice(dot + 1));
    const want = Buffer.from(this.mac(body));
    if (mac.length !== want.length || !crypto.timingSafeEqual(mac, want)) return null;
    try {
      const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { n?: unknown; e?: unknown };
      if (typeof p.n !== 'string' || typeof p.e !== 'number' || p.e < Date.now()) return null;
      const user = this.users.get(p.n.toLowerCase());
      return user ? user.name : null;
    } catch {
      return null;
    }
  }

  /** Leaderboard key of an account (matches the protocol's profile id alphabet). */
  static profileId(name: string): string {
    return 'acc-' + crypto.createHash('sha256').update(name.toLowerCase()).digest('hex').slice(0, 32);
  }

  private validate(name: unknown, password: unknown): AuthResult | null {
    if (typeof name !== 'string' || !NAME_RE.test(name)) return fail(400, 'name', 'Nick: od 3 do 16 znaków. Litery, cyfry, kreska albo podkreślnik.');
    if (typeof password !== 'string' || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) return fail(400, 'password', `Hasło: od ${PASSWORD_MIN} do ${PASSWORD_MAX} znaków.`);
    return null;
  }

  private mac(body: string): string {
    return crypto.createHmac('sha256', this.secret).update(body).digest('base64url');
  }

  private sign(name: string): string {
    const body = b64(JSON.stringify({ n: name, e: Date.now() + TOKEN_TTL_MS }));
    return body + '.' + this.mac(body);
  }
}

/** hCaptcha server-side check. */
export async function verifyCaptcha(secret: string, sitekey: string, response: unknown): Promise<boolean> {
  if (typeof response !== 'string' || !response || response.length > 8000) return false;
  try {
    const res = await fetch('https://api.hcaptcha.com/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, sitekey, response }),
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}
