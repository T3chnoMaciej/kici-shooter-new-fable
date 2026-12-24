/**
 * Kici-Shooter 67 - player accounts for online play: the HTTP side (config, register, login)
 * and the session token kept in localStorage. Passwords are never stored, only the token.
 */

/** The public server: the default for the desktop app (file://) where there is no page host. */
export const PUBLIC_SERVER_URL = 'wss://kici-shooter-67.onrender.com/ws';

export interface AuthConfig {
  /** false = the server has no accounts (LAN / desktop-hosted game): connect without a token. */
  required: boolean;
  /** hCaptcha site key ('' = captcha off). */
  sitekey: string;
  /** Registrations still available (0 = registration closed). */
  slots: number;
  max: number;
}

export interface AuthSession {
  token: string;
  name: string;
}

/** A refused login / registration. `message` is the server's ready, player-facing sentence. */
export class AuthError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
  }
}

const NO_AUTH: AuthConfig = { required: false, sitekey: '', slots: 0, max: 0 };
const KEY = 'kici67.auth.';
/** A sleeping free host needs up to a minute to wake up. */
const WAKE_TIMEOUT_MS = 70000;
/** A plain http host is a LAN box: it answers at once or not at all. */
const LAN_TIMEOUT_MS = 6000;
const POST_TIMEOUT_MS = 30000;

/** ws://host:1/ws -> http://host:1, wss://host/ws -> https://host. */
export function httpBase(wsUrl: string): string {
  return wsUrl
    .trim()
    .replace(/^ws/i, 'http')
    .replace(/[?#].*$/, '')
    .replace(/\/ws\/?$/i, '')
    .replace(/\/+$/, '');
}

async function fetchJson(url: string, timeoutMs: number, init?: RequestInit): Promise<{ status: number; ok: boolean; data: unknown }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal, cache: 'no-store' });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = null; // not JSON: an old server or somebody else's 404 page
    }
    return { status: res.status, ok: res.ok, data };
  } finally {
    clearTimeout(timer);
  }
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** Never rejects: any failure, 404 or non-JSON answer means "this server has no accounts". */
export async function fetchAuthConfig(wsUrl: string, timeoutMs?: number): Promise<AuthConfig> {
  const base = httpBase(wsUrl);
  try {
    const r = await fetchJson(base + '/api/auth/config', timeoutMs ?? (/^https:/i.test(base) ? WAKE_TIMEOUT_MS : LAN_TIMEOUT_MS));
    const d = r.data as Partial<AuthConfig> | null;
    if (!r.ok || !d || typeof d !== 'object' || typeof d.required !== 'boolean') return { ...NO_AUTH };
    return { required: d.required, sitekey: typeof d.sitekey === 'string' ? d.sitekey : '', slots: num(d.slots), max: num(d.max) };
  } catch {
    return { ...NO_AUTH };
  }
}

async function post(base: string, path: string, body: Record<string, string>, fallback: string): Promise<AuthSession> {
  let r: { status: number; ok: boolean; data: unknown };
  try {
    r = await fetchJson(base + path, POST_TIMEOUT_MS, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new AuthError('network', fallback);
  }
  const d = (r.data && typeof r.data === 'object' ? r.data : {}) as { token?: unknown; name?: unknown; error?: unknown; msg?: unknown };
  if (r.ok && typeof d.token === 'string' && d.token) return { token: d.token, name: typeof d.name === 'string' && d.name ? d.name : body.name };
  throw new AuthError(typeof d.error === 'string' && d.error ? d.error : 'http' + r.status, typeof d.msg === 'string' && d.msg ? d.msg : fallback);
}

/** `fallback` is shown when the server gave no sentence of its own (network down, odd answer). */
export function register(base: string, name: string, password: string, captcha: string, fallback: string): Promise<AuthSession> {
  return post(base, '/api/auth/register', { name, password, captcha }, fallback);
}

export function login(base: string, name: string, password: string, fallback: string): Promise<AuthSession> {
  return post(base, '/api/auth/login', { name, password }, fallback);
}

export function loadToken(base: string): AuthSession | null {
  try {
    const raw = localStorage.getItem(KEY + base);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<AuthSession> | null;
    return v && typeof v.token === 'string' && v.token ? { token: v.token, name: typeof v.name === 'string' ? v.name : '' } : null;
  } catch {
    return null;
  }
}

export function saveToken(base: string, s: AuthSession): void {
  try {
    localStorage.setItem(KEY + base, JSON.stringify({ token: s.token, name: s.name }));
  } catch {
    // private mode: the cat logs in again next time
  }
}

export function clearToken(base: string): void {
  try {
    localStorage.removeItem(KEY + base);
  } catch {
    // nothing to forget
  }
}

/**
 * Account progress lives on the account server. Without `profile` this reads the saved copy,
 * with it the copy is saved first. Null when offline, logged out or refused.
 */
export async function syncProfile(base: string, token: string, profile?: unknown): Promise<{ name: string; profile: unknown } | null> {
  try {
    const r = await fetchJson(base + '/api/auth/profile', WAKE_TIMEOUT_MS, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(profile ? { token, profile } : { token }) });
    const d = r.data as { name?: unknown; profile?: unknown } | null;
    return r.ok && d && typeof d.name === 'string' ? { name: d.name, profile: d.profile ?? null } : null;
  } catch {
    return null;
  }
}
