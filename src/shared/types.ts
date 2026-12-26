/**
 * Kici-Shooter 67 - shared data contracts.
 *
 * This file is the single source of truth for every type that crosses a module
 * boundary (sim <-> net <-> client render/audio/ui <-> server).
 * It contains NO logic. Pure TS types + a few `as const` tables.
 *
 * Conventions
 *  - Units: metres, seconds, radians. Y is up. Right-handed (three.js).
 *  - Player `pos` is the FEET position (bottom centre of the collision cylinder).
 *  - yaw = rotation around Y. yaw 0 looks down -Z. Positive yaw turns LEFT (CCW seen from above).
 *    pitch > 0 looks up. Forward vector:
 *        fx = -sin(yaw) * cos(pitch);  fy = sin(pitch);  fz = -cos(yaw) * cos(pitch)
 *    A three.js camera with rotation order 'YXZ', rotation.y = yaw, rotation.x = pitch looks along it.
 *  - The simulation runs at TICK_RATE (60 Hz) fixed steps. Durations inside runtime
 *    state are stored in TICKS (integers) unless the field name ends with `S` (seconds).
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Compact tuple form used in events / network payloads. */
export type V3 = [number, number, number];

export type Lang = 'pl' | 'en';
/** Localised string. Polish is the primary language of the game. */
export interface L10n {
  pl: string;
  en: string;
}

// ---------------------------------------------------------------------------
// IDs
// ---------------------------------------------------------------------------

export type ClassId = 'psotka' | 'babel' | 'zmyk' | 'wasik' | 'rybka' | 'cien' | 'babcia';

export type WeaponId =
  | 'miauk47' // assault rifle firing kibble
  | 'klebkomiot' // yarn-ball minigun
  | 'psikacze' // dual water spray bottles (SMG)
  | 'laser' // laser-pointer sniper rifle
  | 'rybomiot' // explosive fish launcher
  | 'drapaki' // burst throwing claws
  | 'kapciomiot' // double-barrel slipper shotgun
  | 'psik' // water pistol sidearm
  | 'ogorek' // cucumber (melee)
  | 'sledz' // hand-thrown explosive herring (grenade)
  | 'kupa' // poop mine
  | 'tecza'; // rainbow cannon (map super weapon pickup)

/** Weapon slots. A player always owns slots 0-4; slot 5 only while holding the super weapon. */
export const SLOT = {
  PRIMARY: 0,
  SIDEARM: 1,
  MELEE: 2,
  FISH: 3,
  MINE: 4,
  SUPER: 5,
} as const;
export const NUM_SLOTS = 6;

export type AbilityId =
  | 'nine_lives' // Psotka: burst heal
  | 'belly_bounce' // Babel: shockwave knockback
  | 'zoomies' // Zmyk: speed burst + extra jump
  | 'red_dot' // Wasik: reveals enemies through walls
  | 'herring_rain' // Rybka: fish air strike
  | 'box' // Cien: turns into a cardboard box (stealth)
  | 'milk_bowl'; // Babcia: healing milk bowl

export type PowerupId = 'zoomies' | 'mode67' | 'chonk';

export type PickupKind =
  | 'milk' // +25 hp
  | 'tuna' // +50 hp
  | 'cream' // +100 hp overheal (max 200)
  | 'kibble' // ammo refill (also +1 fish, +1 mine)
  | 'armor' // cardboard armor +50
  | 'catnip' // powerup: zoomies (speed + fire rate)
  | 'catnip67' // powerup: mode67 (damage x2.5 + chaos)
  | 'chonk' // powerup: chonk (big, damage resist)
  | 'tecza'; // super weapon: rainbow cannon

export type EmoteId = 'sixseven' | 'oiia' | 'happy' | 'loaf' | 'chipi' | 'dab' | 'floss' | 'robot';
export const EMOTES: readonly EmoteId[] = ['sixseven', 'oiia', 'happy', 'loaf', 'chipi', 'dab', 'floss', 'robot'] as const;

export type HatId =
  | 'none'
  | 'bow'
  | 'party'
  | 'propeller'
  | 'bucket'
  | 'box'
  | 'fish'
  | 'shades'
  | 'wizard'
  | 'crown'
  | 'halo67'
  // Christmas event (xmas.ts)
  | 'santa'
  | 'antlers'
  | 'star';

export type SkinId = 'default' | 'pastel' | 'cardboard' | 'gold' | 'rainbow' | 'piernik' | 'lampki';

export interface Cosmetics {
  hat: HatId;
  skin: SkinId; // weapon skin
  title: string; // title id from progression (may be '')
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

/** Button bitmask for InputCmd.buttons */
export const BTN = {
  FIRE: 1,
  ALT: 2, // secondary fire: scope / minigun spin / etc.
  JUMP: 4,
  CROUCH: 8,
  RELOAD: 16,
  ABILITY: 32,
  WALK: 64, // slow, silent, accurate
  SPRINT: 128, // fast, forward only, the gun is down
} as const;

/** One simulation tick worth of player input. Produced client side (or by a bot). */
export interface InputCmd {
  /** Monotonic per-client sequence number (one per client tick). */
  seq: number;
  /** Strafe axis: -1 = left, +1 = right. */
  moveX: number;
  /** Forward axis: +1 = forward, -1 = backward. */
  moveZ: number;
  yaw: number;
  pitch: number;
  /** BTN bitmask. */
  buttons: number;
  /** Desired weapon slot (0..5). */
  weapon: number;
  /** Emote to start this tick ('' = none). Edge-triggered. */
  emote: EmoteId | '';
  /**
   * Server tick (fractional) at which the client was rendering remote players when
   * this command was sampled. Used for lag compensation. Bots / offline may send -1.
   */
  viewTick: number;
}

// ---------------------------------------------------------------------------
// Definitions (static game data, see defs.ts)
// ---------------------------------------------------------------------------

export type WeaponKind = 'hitscan' | 'projectile' | 'melee' | 'throw' | 'mine';
export type TracerKind = 'kibble' | 'yarn' | 'water' | 'laser' | 'star' | 'slipper' | 'rainbow' | 'fish' | 'none';

export interface ProjectileDef {
  /** Entity kind spawned. */
  ent: EntityKind;
  speed: number; // m/s
  gravity: number; // multiplier of world gravity
  fuseS: number; // explodes after this long (0 = on impact only)
  bounce: number; // restitution 0..1 (0 = explode/stick on impact)
  radius: number; // collision radius
  splashRadius: number;
  splashDamage: number; // max damage at centre
  selfDamageMul: number;
  knockback: number; // impulse m/s at centre
}

export interface WeaponDef {
  id: WeaponId;
  slot: number;
  kind: WeaponKind;
  name: L10n;
  desc: L10n;
  /** Verb phrase for the storybook narrator, e.g. pl: "nakarmiła ołowiem z Miau-K 47". Used as: "<killer> <verb> <victim>." */
  killVerb: L10n;
  damage: number; // per pellet / per hit / direct projectile hit
  headMul: number;
  /** 0..1 - fraction of damage that ignores armor. */
  armorPen: number;
  rpm: number;
  auto: boolean;
  pellets: number;
  burst: number; // shots per trigger pull for burst weapons (1 = normal)
  clip: number; // 0 = no clip (melee / uses reserve directly)
  reserve: number; // starting reserve ammo (for fish/mines: starting count comes from class)
  reloadS: number;
  drawS: number; // time before the weapon can fire after switching to it
  range: number; // max range (melee: reach)
  falloffStart: number;
  falloffEnd: number;
  minFalloff: number; // damage multiplier at/after falloffEnd
  /** Spread cone half-angles in radians. */
  spreadBase: number;
  spreadMove: number; // added at full run speed
  spreadAir: number; // added while airborne
  spreadCrouchMul: number; // multiplier while crouching
  spreadPerShot: number; // added per consecutive shot
  spreadMax: number;
  /** Spray pattern: cumulative [yaw, pitch] offsets in radians indexed by consecutive shot number. Last entry repeats with jitter. */
  recoilPattern: [number, number][];
  /** Fraction of the recoil that is also applied visually as camera kick. */
  viewKick: number;
  /** Seconds until the spray index fully resets after the last shot. */
  recoilRecoverS: number;
  /** Movement speed multiplier while holding this weapon. */
  moveMul: number;
  /** FOV in degrees when aiming with ALT, for a 90 degree view (0 = this toy cannot aim, below SCOPE_FOV = a real scope). */
  zoomFov: number;
  /** Sights that only steady the hand: spread multiplier while zoomed (undefined = a real scope, SCOPED_SPREAD_MUL). */
  zoomSpread?: number;
  /** Seconds to bring such sights up to the eye. */
  adsS?: number;
  /** Spin-up time in seconds before firing starts (minigun). 0 = none. */
  spinUpS: number;
  silent: boolean;
  /** Hitscan passes through players (rainbow cannon). */
  penetrate: boolean;
  tracer: TracerKind;
  projectile?: ProjectileDef;
}

export interface AbilityDef {
  id: AbilityId;
  name: L10n;
  desc: L10n;
  cooldownS: number;
  durationS: number; // 0 = instant
}

export interface CatColors {
  fur: number; // main fur colour (hex)
  fur2: number; // muzzle / belly / paws
  ear: number; // inner ear
  outfit: number; // clothes main colour
  outfit2: number; // clothes detail (stripes, dots)
  accent: number; // accessory colour
  eye: number;
}

export interface ClassDef {
  id: ClassId;
  name: L10n; // character name, e.g. "Psotka"
  role: L10n; // e.g. "Szturmowiec"
  /** Storybook intro sentence(s) in the simple narrator style. */
  story: L10n;
  desc: L10n;
  hp: number;
  armor: number;
  /** Movement speed multiplier (1 = 6.2 m/s run). */
  speed: number;
  jumpMul: number;
  maxJumps: number;
  /** Model + hitbox scale. */
  scale: number;
  /** [primary, sidearm, melee] */
  loadout: [WeaponId, WeaponId, WeaponId];
  fish: number; // starting explosive herrings
  mines: number; // starting poop mines
  ability: AbilityDef;
  passive: L10n;
  colors: CatColors;
  /** Outfit archetype rendered by the cat model. */
  outfit: 'dress' | 'overalls' | 'hoodie' | 'suit' | 'raincoat' | 'ninja' | 'apron';
  /** Voice pitch multiplier for meows / SIX SEVEN. */
  voicePitch: number;
  /** Difficulty stars 1..3 shown in the class picker. */
  difficulty: number;
}

// ---------------------------------------------------------------------------
// Maps
// ---------------------------------------------------------------------------

/** Visual surface style. The renderer maps each to a procedural (canvas) texture / look. */
export type SurfaceStyle =
  | 'plain' // flat painted colour
  | 'wood' // planks
  | 'toyblock' // glossy toy cube with bevel + optional letter label
  | 'book' // book: cover colour, white page edges, label = title on spine/cover
  | 'cardboard' // corrugated box, tape, label = stamp text
  | 'fabric' // carpet / cushions / blanket
  | 'tile' // kitchen tiles
  | 'metal' // steel / appliances
  | 'grass'
  | 'sand' // sandbox / litter
  | 'plastic' // playground plastic, shiny
  | 'glass' // translucent
  | 'cheese' // yellow with holes
  | 'rainbow' // animated rainbow (space bridges)
  | 'moon' // crater rock
  | 'paper' // drawn-on paper, doodles
  | 'brick'
  | 'water'; // non-solid visual surface

export type RampDir = 'x+' | 'x-' | 'z+' | 'z-';

interface SolidBase {
  /** Axis-aligned bounds. */
  min: V3;
  max: V3;
  style: SurfaceStyle;
  /** Base colour (hex). */
  color: number;
  /** Optional text drawn on the sides / top (toy block letter, book title, box stamp...). */
  label?: string;
  /** Visual only, no collision (e.g. water, glass cover you can walk through). */
  noCollide?: boolean;
  /** Collides, but is not rendered (invisible wall / clip brush). */
  invisible?: boolean;
  /** Excluded from bot nav surfaces (decor tops bots should not path onto). */
  noNav?: boolean;
}
/** Axis-aligned box. */
export interface BoxSolid extends SolidBase {
  shape: 'box';
}
/** Wedge filling the AABB: the top surface rises from min.y at the low side to max.y at the high side. `dir` points to the HIGH side. */
export interface RampSolid extends SolidBase {
  shape: 'ramp';
  dir: RampDir;
}
/** Vertical cylinder inscribed in the AABB footprint (uses min/max x,z for centre + radius = half of x size). */
export interface CylSolid extends SolidBase {
  shape: 'cyl';
}
export type Solid = BoxSolid | RampSolid | CylSolid;

export interface SpawnPoint {
  pos: V3;
  yaw: number;
}

export interface PickupSpawn {
  kind: PickupKind;
  pos: V3; // floating position (about 0.6 m above floor)
  respawnS: number;
  /** Seconds after match start before first appearance (0 = immediately). */
  initialDelayS?: number;
}

export interface JumpPad {
  /** Trigger box centre (on the floor) and half size (x,z); height 0.6 m. */
  pos: V3;
  radius: number;
  /** Launch velocity applied (replaces player velocity). */
  vel: V3;
}

export interface Teleporter {
  pos: V3;
  radius: number;
  dest: V3;
  destYaw: number;
}

export interface HazardZone {
  min: V3;
  max: V3;
  /** Damage per second while inside. */
  dps: number;
  kind: 'water' | 'hot' | 'void';
}

export type DecorKind =
  | 'poster' // meme poster on a wall. param = poster id / text
  | 'sign' // free-standing sign with text (param)
  | 'cloud'
  | 'tree'
  | 'bush'
  | 'flower'
  | 'lamp'
  | 'balloon'
  | 'bunting' // string of flags between pos and pos2
  | 'star'
  | 'planet'
  | 'rocket'
  | 'ufo'
  | 'yarnball'
  | 'fishbone'
  | 'teddy'
  | 'duck' // rubber duck
  | 'crayon'
  | 'ball'
  | 'pawprints' // decal on the floor
  | 'rug' // decal on the floor, param = pattern
  | 'window' // window on a wall with sky behind
  | 'clock'
  | 'plant' // potted plant
  | 'mouse' // wind-up toy mouse that wanders
  | 'butterfly'
  | 'litterbox'
  | 'cactus'
  | 'swing' // animated playground swing
  | 'carousel'; // animated

export interface Decor {
  kind: DecorKind;
  pos: V3;
  /** Rotation around Y in radians (posters face +Z at yaw 0). */
  yaw?: number;
  scale?: number;
  color?: number;
  /** Kind-specific parameter (poster id, sign text, rug pattern...). */
  param?: string;
  pos2?: V3;
}

export interface MapTheme {
  /** Sky / backdrop style. */
  sky: 'page' | 'room' | 'kitchen' | 'sunny' | 'cardboard' | 'space';
  skyTop: number;
  skyBottom: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  ambient: number; // hemisphere light sky colour
  ambientGround: number;
  ambientIntensity: number;
  sunColor: number;
  sunIntensity: number;
  sunDir: V3; // direction TO the sun (normalised-ish)
  /** Colour of the storybook outline for this map. */
  outline: number;
  /** World gravity multiplier (space map < 1). */
  gravity: number;
  /** Music mood for the battle track. */
  music: 'playroom' | 'kitchen' | 'playground' | 'cardboard' | 'space';
}

export interface MapDef {
  id: string;
  name: L10n;
  /** Parody storybook title shown on the loading "book page", e.g. "Kici-Shooter w kuchni". */
  bookTitle: L10n;
  /** 2-4 sentences of simple narrator prose for the loading page. */
  story: L10n;
  /** One-line moral shown at the end of the match. */
  moral: L10n;
  theme: MapTheme;
  /** Playable bounds. Leaving them (or falling below killY) kills the player. */
  bounds: { min: V3; max: V3 };
  killY: number;
  solids: Solid[];
  spawns: SpawnPoint[];
  pickups: PickupSpawn[];
  jumpPads: JumpPad[];
  teleporters: Teleporter[];
  hazards: HazardZone[];
  decor: Decor[];
  /** Recommended player count range. */
  players: [number, number];
}

// ---------------------------------------------------------------------------
// Runtime player state
// ---------------------------------------------------------------------------

/**
 * The part of a player's state that is simulated by `stepPlayer()` and therefore
 * PREDICTED on the owning client. The server sends it in full to its owner every
 * snapshot (`Snapshot.you.core`). Everything `stepPlayer` reads must live here.
 */
export interface PlayerCore {
  classId: ClassId;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  onGround: boolean;
  /** 0 = standing, 1 = fully crouched. */
  crouch: number;
  jumpsUsed: number;
  /** Previous tick button bitmask (for edge detection). */
  lastButtons: number;
  /** Movement modifiers - written by the sim (class, powerups, abilities, status), read by stepPlayer. */
  speedMul: number;
  jumpMul: number;
  gravMul: number;
  maxJumps: number;
  /** When true the player cannot move / shoot (warmup countdown, match end, dead). View angles still update. */
  frozen: boolean;
  /** Active weapon slot. */
  weapon: number;
  /** Slot being switched to (-1 if none) and ticks until ready. */
  switchTo: number;
  switchT: number;
  /** Per slot (length NUM_SLOTS): rounds in clip (or count for fish / mines). */
  ammo: number[];
  /** Per slot reserve ammo. */
  reserve: number[];
  /** Per slot weapon id ('' = empty slot). */
  weapons: (WeaponId | '')[];
  /** Per slot kit code of the weapon (gunsmith.ts, '' = factory). Missing = all factory (servers older than kits). */
  kits?: string[];
  /** Ticks left in the current reload (0 = not reloading). */
  reloadT: number;
  /** Ticks until the weapon may fire again. */
  fireCd: number;
  /** Consecutive-shot spray index (float; decays while not firing). */
  shots: number;
  /** Ticks since last shot (for recoil recovery). */
  sinceShot: number;
  /** Remaining shots of an ongoing burst. */
  burstLeft: number;
  /** Minigun spin 0..1. */
  spin: number;
  /** Aiming (scope or sights). */
  zoom: boolean;
  /** How far the sights are up, 0..1 (always 0 for real scopes). Missing = 0 (older servers), like the two below. */
  aim?: number;
  sprint?: boolean;
  /** Ticks until the gun is up again after a sprint. */
  sprintT?: number;
  /** Fire-rate multiplier from powerups. */
  fireRateMul: number;
  /** Ticks until the ability may be used again. */
  abilityCd: number;
  /** Ticks the ability stays active (0 = inactive). */
  abilityT: number;
  /** Ticks left of the current full-body emote (0 = none). Cancelled by moving/firing. */
  emoteT: number;
  emote: EmoteId | '';
  /**
   * Set (to the InputCmd.weapon value seen at that moment) when the sim / stepWeapons forces a weapon
   * switch (rainbow cannon pickup, last herring thrown). While InputCmd.weapon still equals it, the
   * stale wish is ignored; as soon as the client asks for another slot it resets to -1. -1 / undefined = none.
   */
  weaponLatch?: number;
}

/** A shot decided by stepPlayer. The sim resolves it (hits / projectile spawn); the client predicts cosmetics from it. */
export interface FireIntent {
  slot: number;
  weapon: WeaponId;
  /** Eye position the shot originates from. */
  origin: Vec3;
  /** One normalised direction per pellet (spread + recoil already applied, deterministic from seed). */
  dirs: Vec3[];
  /** InputCmd.seq that produced the shot. */
  seq: number;
  alt: boolean;
}

/** Side effects produced by stepPlayer that the caller may want (sounds / events). */
export interface StepOutput {
  fires: FireIntent[];
  jumped: number; // 0 = no, 1 = ground jump, 2+ = air jump index
  landed: number; // impact speed (m/s) if landed this tick, else 0
  reloadStarted: boolean;
  reloadDone: boolean;
  switched: boolean;
  dryFire: boolean;
  abilityUsed: boolean;
  emoteStarted: EmoteId | '';
  jumpPad: number; // index of triggered jump pad or -1
  teleporter: number; // index of triggered teleporter or -1
}

// ---------------------------------------------------------------------------
// Network state (snapshots)
// ---------------------------------------------------------------------------

/** Flags for PlayerNet.flags */
export const PF = {
  ALIVE: 1,
  GROUND: 2,
  CROUCH: 4,
  RELOAD: 8,
  ZOOM: 16,
  SPAWN_PROT: 32,
  BOXED: 64, // Cien ability: looks like a cardboard box
  ABILITY: 128, // class ability active
  DANCE67: 256, // doing the post-kill SIX SEVEN dance (upper body overlay)
  SPINNING: 512, // minigun spun up
  REVEALED: 1024, // marked by red dot (visible through walls to the marker)
} as const;

/** Powerup bitmask for PlayerNet.pw */
export const PW = {
  ZOOMIES: 1,
  MODE67: 2,
  CHONK: 4,
} as const;

/** Per-player dynamic state replicated to everyone, every snapshot. */
export interface PlayerNet {
  id: number;
  pos: V3;
  vel: V3;
  yaw: number;
  pitch: number;
  flags: number; // PF bitmask
  pw: number; // PW bitmask
  /** Active weapon id. */
  w: WeaponId | '';
  hp: number;
  /** Current full-body emote ('' = none). */
  emote: EmoteId | '';
}

/** Slow-changing per-player info, sent on change (roster message). */
export interface RosterEntry {
  id: number;
  name: string;
  classId: ClassId;
  cosmetics: Cosmetics;
  bot: boolean;
  level: number;
  kills: number;
  deaths: number;
  score: number;
  streak: number;
  ping: number;
}

export type EntityKind =
  | 'sledz' // thrown explosive herring
  | 'fishshot' // rybomiot projectile
  | 'rainfish' // herring rain fish
  | 'drapak' // thrown claw star
  | 'mine' // poop mine
  | 'bowl' // milk bowl (heal zone)
  | 'stink'; // lingering stink cloud after a poop mine

export interface EntityNet {
  id: number;
  k: EntityKind;
  pos: V3;
  vel: V3;
  owner: number;
  /** Age in ticks. */
  age: number;
  /** Kind specific state: mine 0 = arming, 1 = armed. */
  st: number;
}

export type MatchPhase = 'warmup' | 'live' | 'end' | 'vote';

export interface MatchNet {
  phase: MatchPhase;
  /** Seconds left in the current phase. */
  timeLeft: number;
  mapId: string;
  fragLimit: number;
  /** During 'end'/'vote': ordered podium (player ids, best first). */
  podium: number[];
  /** During 'vote': candidate map ids and vote counts. */
  voteOptions: string[];
  voteCounts: number[];
  /** Map id chosen once the vote resolves ('' before). */
  nextMap: string;
}

/** Own-player state sent only to the owner. */
export interface SelfNet {
  core: PlayerCore;
  hp: number;
  armor: number;
  alive: boolean;
  /** Seconds until respawn while dead. */
  respawnS: number;
  /** Player id of the last killer while dead (-1 none) - for the death cam. */
  killerId: number;
  /** Remaining seconds per powerup. */
  powerups: { zoomies: number; mode67: number; chonk: number };
  /** Class that will be used on next respawn. */
  nextClass: ClassId;
  /** Poop-splat screen effect seconds remaining. */
  pooped: number;
  /** Ids of players currently revealed to this player (red dot ability). */
  revealed: number[];
}

export interface Snapshot {
  /** Server tick of this snapshot. */
  tick: number;
  /** Last InputCmd.seq processed for the receiving client. */
  ack: number;
  you: SelfNet | null;
  players: PlayerNet[];
  ents: EntityNet[];
  /** Bit i set = pickup i (index into MapDef.pickups) currently available. As array of 0/1 for simplicity. */
  pickups: number[];
  match: MatchNet;
  /** Events since the previous snapshot sent to this client (reliable + ordered). */
  events: GameEvent[];
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

/** Flags for KillEvent.flags */
export const KF = {
  HEADSHOT: 1,
  FIRST_BLOOD: 2,
  REVENGE: 4,
  AIRBORNE: 8, // killer was in the air
  LONGSHOT: 16,
  BACKSTAB: 32,
  SUICIDE: 64,
  POOP: 128, // killed by a poop mine
  TRUE67: 256, // this kill completed a "TRUE SIX SEVEN" (kills #6 and #7 in a row without dying)
  ENDED_STREAK: 512, // victim had a streak >= 3
  WHILE_DANCING: 1024, // victim was emoting
} as const;

export type KillCause = WeaponId | 'belly_bounce' | 'herring_rain' | 'world' | 'hazard';

export type GameEvent =
  /** A weapon was fired (hitscan / melee swing / throw). `e` = end point per pellet (hit point or max range). */
  | { t: 'shot'; by: number; w: WeaponId; o: V3; e: V3[]; seq: number }
  /** Damage dealt. `pos` = impact position. */
  | { t: 'hit'; by: number; on: number; dmg: number; head: boolean; pos: V3; armor: boolean }
  /** Hitscan / projectile hit the world (for impact puffs + decals). */
  | { t: 'impact'; w: WeaponId; pos: V3; n: V3 }
  | { t: 'kill'; by: number; on: number; cause: KillCause; flags: number; streak: number; multi: number; pos: V3; dist: number }
  /** Kills #6 and #7 without dying: global meme meltdown. */
  | { t: 'true67'; by: number }
  | { t: 'explode'; kind: 'fish' | 'poop' | 'belly' | 'rainbow'; pos: V3; r: number; by: number }
  | { t: 'spawn'; id: number; pos: V3 }
  | { t: 'pickup'; by: number; kind: PickupKind; idx: number; pos: V3 }
  | { t: 'powerup'; by: number; kind: PowerupId; on: boolean }
  | { t: 'ability'; by: number; id: AbilityId; pos: V3 }
  | { t: 'emote'; by: number; id: EmoteId }
  | { t: 'jump'; by: number; n: number }
  | { t: 'land'; by: number; speed: number }
  | { t: 'reload'; by: number; w: WeaponId }
  | { t: 'switch'; by: number; w: WeaponId }
  | { t: 'dry'; by: number }
  | { t: 'jumppad'; by: number; idx: number }
  | { t: 'teleport'; by: number; from: V3; to: V3 }
  | { t: 'minearm'; id: number; pos: V3 }
  | { t: 'chat'; by: number; name: string; text: string; kind: 'chat' | 'system' | 'bot' }
  | { t: 'join'; id: number; name: string; bot: boolean }
  | { t: 'leave'; id: number; name: string }
  | { t: 'phase'; phase: MatchPhase; mapId: string }
  /** Time warnings etc: key is an announcer line id, e.g. 'one_minute', 'last_ten'. */
  | { t: 'announce'; key: string; by: number };

// ---------------------------------------------------------------------------
// Client <-> server protocol (JSON text frames over WebSocket, see protocol.ts)
// ---------------------------------------------------------------------------

export interface RoomInfo {
  id: string;
  name: string;
  mapId: string;
  players: number; // humans
  bots: number;
  maxPlayers: number;
  phase: MatchPhase;
  private: boolean;
}

export type BotLevel = 'kociak' | 'dachowiec' | 'sigma';

export interface RoomOptions {
  name: string;
  mapId: string; // '' = random
  maxPlayers: number; // 2..12
  /** Fill empty slots with bots up to this total player count (0 = no bots). */
  fillBots: number;
  botLevel: BotLevel;
  private: boolean;
  /** Match length in seconds (default 367 = 6:07). */
  matchS: number;
  fragLimit: number;
}

export interface JoinInfo {
  name: string;
  /** Stable anonymous profile id (uuid stored client side) - leaderboard key. */
  profileId: string;
  classId: ClassId;
  cosmetics: Cosmetics;
  level: number;
  /** Gun levels + attachments: kit code per gun (gunsmith.ts). */
  kits?: Partial<Record<WeaponId, string>>;
}

export interface LeaderboardEntry {
  profileId: string;
  name: string;
  level: number;
  kills: number;
  deaths: number;
  wins: number;
  matches: number;
  score: number;
  best67: number; // number of TRUE SIX SEVENs
  bestStreak: number;
  updated: number; // epoch ms
}

export interface MatchResult {
  mapId: string;
  /** Final standings, best first. */
  standings: { id: number; name: string; bot: boolean; classId: ClassId; kills: number; deaths: number; score: number }[];
  /** Per-receiver stats for progression. */
  you: {
    place: number;
    kills: number;
    deaths: number;
    headshots: number;
    bestStreak: number;
    true67: number;
    score: number;
    poopKills: number;
    fishKills: number;
    meleeKills: number;
    damage: number;
    /** XP earned per gun (gunsmith.ts). */
    guns?: Partial<Record<WeaponId, number>>;
  } | null;
  durationS: number;
}

export type ClientMsg =
  | { t: 'hello'; v: number; join: JoinInfo; /** Account session token (servers with accounts enabled). */ token?: string }
  | { t: 'rooms' }
  | { t: 'quick' }
  | { t: 'create'; opts: RoomOptions }
  | { t: 'join'; roomId: string }
  | { t: 'leaveRoom' }
  | { t: 'in'; cmds: InputCmd[] }
  | { t: 'chat'; text: string }
  | { t: 'vote'; idx: number }
  | { t: 'class'; classId: ClassId }
  | { t: 'cosmetics'; cosmetics: Cosmetics }
  | { t: 'kits'; kits: Partial<Record<WeaponId, string>> }
  | { t: 'ping'; c: number; /** Optional: round trip time (ms) the client measured from the previous pong. */ rtt?: number };

export type ServerMsg =
  | { t: 'welcome'; v: number; motd: string }
  | { t: 'rooms'; rooms: RoomInfo[] }
  | { t: 'joined'; room: RoomInfo; yourId: number; mapId: string; tick: number; roster: RosterEntry[]; opts: RoomOptions }
  | { t: 'roster'; roster: RosterEntry[] }
  | { t: 'snap'; s: Snapshot }
  | { t: 'result'; r: MatchResult }
  | { t: 'error'; code: string; msg: string }
  | { t: 'pong'; c: number; tick: number }
  | { t: 'kicked'; reason: string };
