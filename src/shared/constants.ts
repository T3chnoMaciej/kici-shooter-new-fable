/** Kici-Shooter 67 - shared tuning constants. */

export const GAME_VERSION = 67;
export const DEFAULT_PORT = 6767;

/** Fixed simulation rate (Hz). */
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
/** Server sends one snapshot every N ticks (30 Hz). */
export const SNAPSHOT_EVERY = 2;
/** Client renders remote entities this far in the past (seconds). */
export const INTERP_DELAY_S = 0.1;
/** Lag compensation history length (ticks). */
export const LAGCOMP_TICKS = 60;

export const secToTicks = (s: number): number => Math.round(s * TICK_RATE);

// --- Player body -----------------------------------------------------------
export const PLAYER_RADIUS = 0.38;
export const PLAYER_HEIGHT = 1.5;
export const PLAYER_CROUCH_HEIGHT = 1.05;
export const EYE_HEIGHT = 1.28;
export const EYE_CROUCH_HEIGHT = 0.86;
/** Head hitbox: sphere. Cats have big storybook heads - headshots are generous. */
export const HEAD_RADIUS = 0.34;
export const HEAD_CENTER_Y = 1.22;
export const HEAD_CENTER_CROUCH_Y = 0.82;
/** Body hitbox: vertical capsule from BODY_Y0 to BODY_Y1 with BODY_RADIUS. */
export const BODY_RADIUS = 0.36;
export const BODY_Y0 = 0.12;
export const BODY_Y1 = 0.92;

// --- Movement (Source-engine flavoured so strafing / bunny hops work) ------
export const GRAVITY = 20;
export const RUN_SPEED = 6.2;
export const WALK_SPEED_MUL = 0.52;
export const CROUCH_SPEED_MUL = 0.42;
/** Sprint: forward only, no shooting, no aiming. */
export const SPRINT_SPEED_MUL = 1.35;
/** Sprinting on top of zoomies and fast cats never gets beyond this (x RUN_SPEED), unless they are faster anyway. */
export const SPRINT_MAX_MUL = 1.75;
/** The gun needs this long to come up after a sprint. */
export const SPRINT_OUT_S = 0.17;
/** Walking speed while looking down the sights (a real scope: 0.5). */
export const ADS_MOVE_MUL = 0.68;
export const SCOPE_MOVE_MUL = 0.5;
/** Sights narrower than this are a real scope: round overlay, instant, very accurate. */
export const SCOPE_FOV = 40;
export const GROUND_ACCEL = 11; // Quake-style accelerate constant
export const GROUND_FRICTION = 7.2;
export const STOP_SPEED = 2.2;
export const AIR_ACCEL = 28;
/** Max wish speed while airborne (enables air strafing without free air speed). */
export const AIR_WISH_CAP = 0.85;
export const JUMP_SPEED = 7.4;
export const STEP_HEIGHT = 0.5;
export const CROUCH_TIME_S = 0.14;
export const MAX_FALL_SPEED = 40;
/** Slopes steeper than this (normal.y below) are not walkable. */
export const MIN_WALKABLE_NORMAL_Y = 0.6;

// --- Match -----------------------------------------------------------------
/** 6:07. Obviously. */
export const MATCH_SECONDS = 367;
export const FRAG_LIMIT = 30;
export const WARMUP_SECONDS = 6;
export const END_SECONDS = 9;
export const VOTE_SECONDS = 12;
export const RESPAWN_SECONDS = 2.5;
export const SPAWN_PROTECT_SECONDS = 1.5;
export const MAX_PLAYERS = 12;
export const DEFAULT_OFFLINE_PLAYERS = 8;

// --- Scoring: every frag is worth 67 points. Obviously. --------------------
export const POINTS_KILL = 67;
export const POINTS_HEADSHOT_BONUS = 33;
export const POINTS_STREAK_BONUS = 6.7; // x streak
export const POINTS_TRUE67 = 670;
/** HP restored to the killer on every frag. */
export const KILL_HEAL = 15;
/** Seconds the post-kill SIX SEVEN dance overlay lasts. */
export const DANCE67_SECONDS = 1.4;
/** Kills needed without dying for the TRUE SIX SEVEN (kill number 7, right after 6). */
export const TRUE67_STREAK = 7;
/** Window (seconds) in which consecutive kills count as a multi-kill. */
export const MULTIKILL_WINDOW_S = 4;

// --- Powerups / pickups ----------------------------------------------------
export const POWERUP_ZOOMIES_S = 12;
export const POWERUP_MODE67_S = 10;
export const POWERUP_CHONK_S = 15;
export const ZOOMIES_SPEED_MUL = 1.35;
export const ZOOMIES_FIRERATE_MUL = 1.25;
export const MODE67_DAMAGE_MUL = 2.5;
export const CHONK_DAMAGE_TAKEN_MUL = 0.5;
export const CHONK_SCALE = 1.45;
export const MAX_OVERHEAL = 200;
export const MAX_ARMOR = 100;
/** Fraction of (non-penetrating) damage absorbed by armor while armor lasts. */
export const ARMOR_ABSORB = 0.5;
export const PICKUP_RADIUS = 1.0;

// --- Mines / explosives ----------------------------------------------------
export const MINE_ARM_S = 1.0;
export const MINE_TRIGGER_RADIUS = 1.7;
export const MINE_SPLASH_RADIUS = 4.2;
export const MINE_DAMAGE = 120;
export const MINE_MAX_PER_PLAYER = 3;
export const STINK_SECONDS = 5;
export const STINK_RADIUS = 3.2;
export const STINK_SLOW_MUL = 0.7;
export const POOPED_SCREEN_S = 4;

// --- Chat --------------------------------------------------------------------
export const CHAT_MAX_LEN = 120;
export const NAME_MAX_LEN = 16;
