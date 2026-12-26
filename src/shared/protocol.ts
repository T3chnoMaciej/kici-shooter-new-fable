/**
 * Kici-Shooter 67 - wire protocol: JSON text frames.
 *
 * `parseClient` is the trust boundary of the dedicated server: everything a client can send is
 * validated and sanitised here (types, finite numbers, ranges, known ids, string lengths).
 * Malformed input yields null. Nothing in this file ever throws.
 *
 * Pure TS: no DOM / Node imports.
 */
import { CHAT_MAX_LEN, MAX_PLAYERS, NAME_MAX_LEN } from './constants';
import { CLASS_IDS } from './defs';
import { sanitizeKits } from './gunsmith';
import { MAP_IDS } from './maps';
import { HAT_NAMES, MAX_LEVEL, SKIN_NAMES, TITLES } from './progression';
import { EMOTES } from './types';
import type { BotLevel, ClassId, ClientMsg, Cosmetics, EmoteId, HatId, InputCmd, JoinInfo, RoomOptions, ServerMsg, SkinId } from './types';

/** Largest text frame the server accepts (bytes / UTF-16 units). */
export const MAX_FRAME_BYTES = 16 * 1024;
/** At most this many input commands per 'in' message (newer ones win). */
export const MAX_CMDS_PER_MSG = 8;
export const ROOM_NAME_MAX_LEN = 32;
export const PROFILE_ID_MAX_LEN = 64;
export const ROOM_ID_MAX_LEN = 16;
export const FALLBACK_NAME = 'Kotek';
/** Largest pitch a command may carry (same limit the simulation uses). */
const PITCH_LIMIT = 1.55;
const MAX_SEQ = 0x7fffffff;
const BOT_LEVELS: readonly BotLevel[] = ['kociak', 'dachowiec', 'sigma'];
const PROFILE_ID_RE = /^[A-Za-z0-9-]+$/;
const ROOM_ID_RE = /^[A-Za-z0-9_-]+$/;
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff9-\ufffb]/g;

type Obj = Record<string, unknown>;

const own = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clampNum = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const clampInt = (v: number, lo: number, hi: number): number => clampNum(Math.round(v), lo, hi);

// ---------------------------------------------------------------------------
// Sanitisers (exported: the offline path and the server reuse them)
// ---------------------------------------------------------------------------

/** Removes control / invisible formatting characters, collapses whitespace, trims and caps the length. */
export function cleanText(text: unknown, maxLen: number): string {
  if (typeof text !== 'string') return '';
  // cap the work on hostile megabyte strings before the regex passes
  const src = text.length > maxLen * 8 + 64 ? text.slice(0, maxLen * 8 + 64) : text;
  let out = src.replace(CONTROL_RE, ' ').replace(/\s+/g, ' ').trim();
  if (out.length > maxLen) {
    out = out.slice(0, maxLen);
    // never cut a surrogate pair in half
    const last = out.charCodeAt(out.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) out = out.slice(0, -1);
    out = out.trim();
  }
  return out;
}

/** Player name: cleaned, at most NAME_MAX_LEN characters, never empty. */
export function sanitizeName(name: unknown): string {
  return cleanText(name, NAME_MAX_LEN) || FALLBACK_NAME;
}

/** Cosmetics with unknown ids replaced by the defaults. Returns null when the value is not an object of strings. */
export function sanitizeCosmetics(v: unknown): Cosmetics | null {
  if (!isObj(v)) return null;
  const hat = v.hat;
  const skin = v.skin;
  const title = v.title;
  if (typeof hat !== 'string' || typeof skin !== 'string' || typeof title !== 'string') return null;
  return {
    hat: own(HAT_NAMES, hat) ? (hat as HatId) : 'none',
    skin: own(SKIN_NAMES, skin) ? (skin as SkinId) : 'default',
    title: own(TITLES, title) ? title : '',
  };
}

export function isClassId(v: unknown): v is ClassId {
  return typeof v === 'string' && (CLASS_IDS as string[]).indexOf(v) >= 0;
}

/** Validated copy of a JoinInfo or null. */
export function sanitizeJoin(v: unknown): JoinInfo | null {
  if (!isObj(v)) return null;
  const profileId = v.profileId;
  if (typeof profileId !== 'string' || profileId.length === 0 || profileId.length > PROFILE_ID_MAX_LEN || !PROFILE_ID_RE.test(profileId)) return null;
  if (typeof v.name !== 'string') return null;
  if (!isClassId(v.classId)) return null;
  const cosmetics = sanitizeCosmetics(v.cosmetics);
  if (!cosmetics) return null;
  if (!isNum(v.level)) return null;
  return {
    name: sanitizeName(v.name),
    profileId,
    classId: v.classId,
    cosmetics,
    level: clampInt(v.level, 1, MAX_LEVEL),
    kits: sanitizeKits(v.kits),
  };
}

/** Validated + clamped copy of RoomOptions or null. */
export function sanitizeRoomOptions(v: unknown): RoomOptions | null {
  if (!isObj(v)) return null;
  if (typeof v.name !== 'string' || typeof v.mapId !== 'string') return null;
  if (!isNum(v.maxPlayers) || !isNum(v.fillBots) || !isNum(v.matchS) || !isNum(v.fragLimit)) return null;
  if (typeof v.botLevel !== 'string') return null;
  if (v.private !== undefined && typeof v.private !== 'boolean') return null;
  const maxPlayers = clampInt(v.maxPlayers, 2, MAX_PLAYERS);
  return {
    name: cleanText(v.name, ROOM_NAME_MAX_LEN),
    mapId: MAP_IDS.indexOf(v.mapId) >= 0 ? v.mapId : '',
    maxPlayers,
    fillBots: clampInt(v.fillBots, 0, maxPlayers),
    botLevel: BOT_LEVELS.indexOf(v.botLevel as BotLevel) >= 0 ? (v.botLevel as BotLevel) : 'dachowiec',
    private: v.private === true,
    matchS: clampInt(v.matchS, 60, 900),
    fragLimit: clampInt(v.fragLimit, 5, 100),
  };
}

/** Validated + clamped copy of one InputCmd or null. */
export function sanitizeCmd(v: unknown): InputCmd | null {
  if (!isObj(v)) return null;
  const { seq, moveX, moveZ, yaw, pitch, buttons, weapon, emote, viewTick } = v;
  if (!isNum(seq) || !isNum(moveX) || !isNum(moveZ) || !isNum(yaw) || !isNum(pitch) || !isNum(buttons) || !isNum(weapon)) return null;
  if (seq < 0 || seq > MAX_SEQ || Math.floor(seq) !== seq) return null;
  if (weapon < 0 || weapon > 5 || Math.floor(weapon) !== weapon) return null;
  if (emote !== undefined && typeof emote !== 'string') return null;
  let y = yaw;
  if (y > 1000 || y < -1000) {
    // absurd accumulated angle: wrap it (normal clients stay far below this)
    y = y % (Math.PI * 2);
  }
  let vt = isNum(viewTick) ? viewTick : -1;
  if (vt < -1) vt = -1;
  else if (vt > 1e9) vt = 1e9;
  return {
    seq,
    moveX: clampNum(moveX, -1, 1),
    moveZ: clampNum(moveZ, -1, 1),
    yaw: y,
    pitch: clampNum(pitch, -PITCH_LIMIT, PITCH_LIMIT),
    buttons: (buttons | 0) & 0x7f,
    weapon,
    emote: typeof emote === 'string' && (EMOTES as readonly string[]).indexOf(emote) >= 0 ? (emote as EmoteId) : '',
    viewTick: vt,
  };
}

// ---------------------------------------------------------------------------
// Encoding
// ---------------------------------------------------------------------------

export function encodeServer(msg: ServerMsg): string {
  return JSON.stringify(msg);
}

export function encodeClient(msg: ClientMsg): string {
  return JSON.stringify(msg);
}

function parseJson(raw: unknown, maxLen: number): Obj | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > maxLen) return null;
  if (raw.charCodeAt(0) !== 123 /* { */) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  return isObj(v) && typeof v.t === 'string' ? v : null;
}

// ---------------------------------------------------------------------------
// Client -> server (trust boundary)
// ---------------------------------------------------------------------------

/** Validates an already decoded value as a ClientMsg. Returns a fresh sanitised message or null. */
export function validateClient(v: unknown): ClientMsg | null {
  try {
    if (!isObj(v)) return null;
    switch (v.t) {
      case 'hello': {
        if (!isNum(v.v) || Math.floor(v.v) !== v.v || v.v < 0 || v.v > 1e6) return null;
        const join = sanitizeJoin(v.join);
        if (!join) return null;
        return typeof v.token === 'string' && v.token.length <= 300 ? { t: 'hello', v: v.v, join, token: v.token } : { t: 'hello', v: v.v, join };
      }
      case 'rooms':
        return { t: 'rooms' };
      case 'quick':
        return { t: 'quick' };
      case 'leaveRoom':
        return { t: 'leaveRoom' };
      case 'create': {
        const opts = sanitizeRoomOptions(v.opts);
        return opts ? { t: 'create', opts } : null;
      }
      case 'join': {
        const id = v.roomId;
        if (typeof id !== 'string' || id.length === 0 || id.length > ROOM_ID_MAX_LEN || !ROOM_ID_RE.test(id)) return null;
        return { t: 'join', roomId: id };
      }
      case 'in': {
        const list = v.cmds;
        if (!Array.isArray(list) || list.length === 0 || list.length > 64) return null;
        const start = list.length > MAX_CMDS_PER_MSG ? list.length - MAX_CMDS_PER_MSG : 0;
        const cmds: InputCmd[] = [];
        for (let i = start; i < list.length; i++) {
          const c = sanitizeCmd(list[i]);
          if (!c) return null;
          cmds.push(c);
        }
        return { t: 'in', cmds };
      }
      case 'chat': {
        if (typeof v.text !== 'string') return null;
        const text = cleanText(v.text, CHAT_MAX_LEN);
        return text ? { t: 'chat', text } : null;
      }
      case 'vote': {
        const idx = v.idx;
        if (!isNum(idx) || Math.floor(idx) !== idx || idx < 0 || idx > 7) return null;
        return { t: 'vote', idx };
      }
      case 'class':
        return isClassId(v.classId) ? { t: 'class', classId: v.classId } : null;
      case 'cosmetics': {
        const cosmetics = sanitizeCosmetics(v.cosmetics);
        return cosmetics ? { t: 'cosmetics', cosmetics } : null;
      }
      case 'kits':
        return { t: 'kits', kits: sanitizeKits(v.kits) };
      case 'ping': {
        if (!isNum(v.c)) return null;
        if (v.rtt !== undefined && !isNum(v.rtt)) return null;
        return isNum(v.rtt) ? { t: 'ping', c: v.c, rtt: clampInt(v.rtt, 0, 9999) } : { t: 'ping', c: v.c };
      }
      default:
        return null;
    }
  } catch {
    return null;
  }
}

/** Decodes + validates one text frame sent by a client. Never throws. */
export function parseClient(raw: string): ClientMsg | null {
  const v = parseJson(raw, MAX_FRAME_BYTES);
  return v ? validateClient(v) : null;
}

// ---------------------------------------------------------------------------
// Server -> client
// ---------------------------------------------------------------------------

/** Server frames can be larger than client frames (snapshots of a full room). */
const MAX_SERVER_FRAME = 1024 * 1024;

/**
 * Decodes one text frame sent by the server. The server is trusted for content, so this only
 * checks the shape the client code relies on (so a broken frame can never crash the game loop).
 */
export function parseServer(raw: string): ServerMsg | null {
  const v = parseJson(raw, MAX_SERVER_FRAME);
  if (!v) return null;
  try {
    switch (v.t) {
      case 'welcome':
        return isNum(v.v) && typeof v.motd === 'string' ? (v as unknown as ServerMsg) : null;
      case 'rooms':
        return Array.isArray(v.rooms) ? (v as unknown as ServerMsg) : null;
      case 'joined':
        return isObj(v.room) && isNum(v.yourId) && typeof v.mapId === 'string' && isNum(v.tick) && Array.isArray(v.roster) && isObj(v.opts) ? (v as unknown as ServerMsg) : null;
      case 'roster':
        return Array.isArray(v.roster) ? (v as unknown as ServerMsg) : null;
      case 'snap': {
        const s = v.s;
        if (!isObj(s) || !isNum(s.tick) || !isNum(s.ack)) return null;
        if (!Array.isArray(s.players) || !Array.isArray(s.ents) || !Array.isArray(s.pickups) || !Array.isArray(s.events) || !isObj(s.match)) return null;
        if (s.you !== null && !(isObj(s.you) && isObj(s.you.core))) return null;
        return v as unknown as ServerMsg;
      }
      case 'result':
        return isObj(v.r) && Array.isArray(v.r.standings) ? (v as unknown as ServerMsg) : null;
      case 'error':
        return typeof v.code === 'string' && typeof v.msg === 'string' ? (v as unknown as ServerMsg) : null;
      case 'pong':
        return isNum(v.c) && isNum(v.tick) ? (v as unknown as ServerMsg) : null;
      case 'kicked':
        return typeof v.reason === 'string' ? (v as unknown as ServerMsg) : null;
      default:
        return null;
    }
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Leaderboard identity
// ---------------------------------------------------------------------------

/**
 * Public (non-secret) form of a profile id. The raw profile id is the only thing that ties a
 * player to a leaderboard row, so the server never publishes it: /api/leaderboard entries carry
 * `profileId = publicProfileId(raw)`. A client finds its own row by hashing its own id.
 */
export function publicProfileId(profileId: string): string {
  let a = 0x811c9dc5;
  let b = 0x67676767;
  for (let i = 0; i < profileId.length; i++) {
    const c = profileId.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ (c + i), 0x85ebca6b);
    b ^= b >>> 13;
  }
  a ^= a >>> 15;
  a = Math.imul(a, 0x2c1b3c6d);
  a ^= a >>> 12;
  b = Math.imul(b ^ (a >>> 7), 0xc2b2ae35);
  b ^= b >>> 16;
  return 'p' + (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
