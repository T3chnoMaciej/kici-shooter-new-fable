/**
 * Kici-Shooter 67 - public API contracts of the CLIENT modules.
 * Types only. The integrator (src/client/game.ts, main.ts) codes against these
 * interfaces; each module implements them exactly and exports the listed factory.
 *
 *   net/game-client.ts   createOfflineClient(join, opts): IGameClient
 *                        connectOnline(url, join, token?): Promise<ILobby>
 *   render/cat.ts        createCat(classId, cosmetics, quality): ICatModel
 *   render/weapons.ts    createWeaponMesh(id, skin): THREE.Object3D   (grip at origin, barrel along -Z, userData.muzzle = THREE.Vector3 local)
 *                        createViewModel(quality): IViewModel
 *   render/map-scene.ts  buildMapScene(map, quality): IMapScene
 *   render/memes.ts      getPosterTexture(id): THREE.Texture ; POSTER_IDS: string[]
 *   render/effects.ts    createEffects(scene, quality): IEffects
 *   render/entities.ts   createEntityRenderer(scene, map, quality): IEntityRenderer
 *   audio/audio.ts       createAudio(): IAudio
 *   ui/menus.ts          createMenus(root, deps): IMenus
 *   ui/hud.ts            createHud(root, deps): IHud
 */
import type * as THREE from 'three';
import type {
  ClassId,
  Cosmetics,
  EmoteId,
  EntityKind,
  GameEvent,
  JoinInfo,
  LeaderboardEntry,
  MapDef,
  MapTheme,
  MatchNet,
  MatchResult,
  PickupKind,
  PlayerCore,
  PowerupId,
  RoomInfo,
  RoomOptions,
  RosterEntry,
  SkinId,
  TracerKind,
  Vec3,
  WeaponId,
} from '../shared/types';
import type { GunGain, Kits } from '../shared/gunsmith';
import type { Dish, XmasGain } from '../shared/xmas';
import type { Profile, Settings } from './store';

export type Quality = 'low' | 'medium' | 'high';

// ---------------------------------------------------------------------------
// net/game-client.ts
// ---------------------------------------------------------------------------

/** Raw input sampled by the game loop once per client tick. The net layer adds seq / viewTick. */
export interface InputSample {
  moveX: number;
  moveZ: number;
  yaw: number;
  pitch: number;
  buttons: number;
  weapon: number;
  emote: EmoteId | '';
}

export interface LocalView {
  id: number;
  /** Predicted core state (position etc. already smoothed for rendering in `eye` / `renderPos`). */
  core: PlayerCore;
  /** Smoothed feet position for rendering (prediction error corrections are blended in). */
  renderPos: Vec3;
  /** Smoothed eye position. */
  eye: Vec3;
  hp: number;
  armor: number;
  alive: boolean;
  respawnS: number;
  killerId: number;
  powerups: { zoomies: number; mode67: number; chonk: number };
  nextClass: ClassId;
  pooped: number;
  revealed: number[];
  /** Current total spread half-angle in radians (for the dynamic crosshair). */
  spread: number;
  /** Accumulated visual recoil kick (radians) to add to the camera pitch / yaw this frame. */
  kickPitch: number;
  kickYaw: number;
}

export interface PlayerView {
  id: number;
  /** Interpolated (remote) or predicted (local) feet position. */
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  /** PF bitmask. */
  flags: number;
  /** PW bitmask. */
  pw: number;
  weapon: WeaponId | '';
  hp: number;
  emote: EmoteId | '';
  isLocal: boolean;
  roster: RosterEntry;
}

export interface EntityView {
  id: number;
  kind: EntityKind;
  pos: Vec3;
  vel: Vec3;
  owner: number;
  age: number;
  st: number;
}

export interface WorldView {
  /** Latest server tick received. */
  serverTick: number;
  map: MapDef;
  match: MatchNet;
  localId: number;
  local: LocalView | null;
  /** All players incl. the local one (keyed by id). Entries persist while the player is in the room. */
  players: Map<number, PlayerView>;
  ents: EntityView[];
  /** 1 = pickup i of map.pickups is available. */
  pickups: number[];
  roster: RosterEntry[];
  ping: number;
  online: boolean;
  room: RoomInfo | null;
}

export interface IGameClient {
  readonly view: WorldView;
  readonly opts: RoomOptions;
  /**
   * Call once per rendered frame. Runs 0..n fixed client ticks (calls `sample` once per tick),
   * client-side prediction, interpolation of remote players, and - offline - the in-process room.
   */
  update(dtS: number, sample: () => InputSample): void;
  /**
   * Events to present since the last call. The local player's own shots are emitted
   * immediately from prediction (the server echo is suppressed), everything else comes from snapshots.
   */
  pollEvents(): GameEvent[];
  chat(text: string): void;
  vote(idx: number): void;
  setClass(classId: ClassId): void;
  setCosmetics(c: Cosmetics): void;
  /** Gun levels / attachments changed (gunsmith.ts): used from the next respawn. */
  setKits(kits: Kits): void;
  /** Fired when the room rotates to another map (view.map already replaced). The game must rebuild the scene. */
  onMapChange: ((map: MapDef) => void) | null;
  onResult: ((r: MatchResult) => void) | null;
  onDisconnect: ((reason: string) => void) | null;
  close(): void;
}

export interface ILobby {
  readonly motd: string;
  listRooms(): Promise<RoomInfo[]>;
  quickPlay(): Promise<IGameClient>;
  createRoom(opts: RoomOptions): Promise<IGameClient>;
  joinRoom(roomId: string): Promise<IGameClient>;
  close(): void;
}

// ---------------------------------------------------------------------------
// render/cat.ts
// ---------------------------------------------------------------------------

export interface CatAnimInput {
  /** Horizontal speed m/s. */
  speed: number;
  /** Movement direction relative to facing, radians (0 = forward, PI/2 = strafing left). */
  moveAngle: number;
  velY: number;
  onGround: boolean;
  crouch: boolean;
  /** Look pitch (the head + arms follow it). */
  pitch: number;
  weapon: WeaponId | '';
  reloading: boolean;
  zoom: boolean;
  spinning: boolean;
  /** Full-body emote ('' = none). */
  emote: EmoteId | '';
  /** Post-kill SIX SEVEN upper-body dance overlay. */
  dance67: boolean;
  /** Disguised as a cardboard box (Cien ability). */
  boxed: boolean;
  alive: boolean;
  /** PW bitmask (visual powerup effects: chonk = bigger, mode67 = rainbow shimmer, zoomies = speed lines). */
  pw: number;
  spawnProtected: boolean;
}

export interface ICatModel {
  /** Add this to the scene. Origin = feet, facing -Z at rotation.y = 0 (set root.rotation.y = yaw). */
  readonly root: THREE.Group;
  update(dtS: number, input: CatAnimInput): void;
  /** One-shot animation triggers. */
  triggerFire(): void;
  triggerHit(): void;
  /** Plays the comedic death (flops over, X eyes, floating soul-star). dir = horizontal knock direction. */
  die(dirX: number, dirZ: number): void;
  /** Resets after die(). */
  revive(): void;
  setClass(classId: ClassId): void;
  setCosmetics(c: Cosmetics): void;
  /** 0..1 opacity for stealth effects (1 = solid). */
  setOpacity(alpha: number): void;
  /** Hide (first person local player still needs shadow: use setFirstPersonHidden). */
  setVisible(v: boolean): void;
  /** World position of the held weapon's muzzle (for third-person tracers). */
  getMuzzleWorld(out: THREE.Vector3): THREE.Vector3;
  /** World position of the head centre (name tags, sunglasses drop, killcam target). */
  getHeadWorld(out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// render/weapons.ts
// ---------------------------------------------------------------------------

export interface ViewModelInput {
  weapon: WeaponId | '';
  skin: SkinId;
  classId: ClassId;
  /** Horizontal speed m/s (for bobbing). */
  speed: number;
  onGround: boolean;
  velY: number;
  /** Aiming: a real scope hides the gun, sights bring it to the middle. */
  zoom: boolean;
  scope: boolean;
  /** Running with the gun down. */
  sprint: boolean;
  /** Minigun spin 0..1 */
  spin: number;
  reloading: boolean;
  /** 0..1 progress of the reload (0 when not reloading). */
  reloadProgress: number;
  /** True while switching weapons (lower / raise). */
  switching: boolean;
  /** Mouse look delta this frame (radians) for weapon sway. */
  lookDX: number;
  lookDY: number;
  /** Post-kill 67 dance: the two paws do the up-down SIX SEVEN gesture. */
  dance67: boolean;
  /** Ammo in clip (some models show it, e.g. slippers in the barrels). */
  ammo: number;
  /** Kit code of the weapon (attachments are drawn on it). */
  kit: string;
}

/** First-person weapon + paws rendered in its own scene on top of the world. */
export interface IViewModel {
  /** Scene containing the view model (lit independently). Rendered by the engine with `camera` after clearing depth. */
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  update(dtS: number, input: ViewModelInput): void;
  fire(): void;
  /** World-space (main scene) muzzle position given the main camera, for first-person tracers. */
  getMuzzleWorld(mainCamera: THREE.Camera, out: THREE.Vector3): THREE.Vector3;
  setAspect(aspect: number): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// render/map-scene.ts
// ---------------------------------------------------------------------------

export interface IMapScene {
  /** Everything static + animated decor of the map, incl. sky dome, lights, jump pad + teleporter visuals. */
  readonly group: THREE.Group;
  /** Animated things (rainbow surfaces, clouds, swings, wandering toy mice, jump pad pulses). */
  update(dtS: number, timeS: number, cameraPos: THREE.Vector3): void;
  /** Applies fog + background to the scene. */
  applyTo(scene: THREE.Scene): void;
  /** Triggers the bounce animation of a jump pad. */
  pulseJumpPad(idx: number): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// render/effects.ts + render/entities.ts
// ---------------------------------------------------------------------------

export type ImpactKind = 'world' | 'fur' | 'water' | 'yarn' | 'poop' | 'spark';

export interface IEffects {
  tracer(from: Vec3, to: Vec3, kind: TracerKind): void;
  muzzleFlash(pos: Vec3, dir: Vec3, weapon: WeaponId): void;
  impact(pos: Vec3, normal: Vec3, kind: ImpactKind, color?: number): void;
  explosion(pos: Vec3, kind: 'fish' | 'poop' | 'belly' | 'rainbow', radius: number): void;
  /** Fur puff + little stars when a cat is hit (no blood - storybook!). */
  furPuff(pos: Vec3, color: number, big: boolean): void;
  confetti(pos: Vec3, count: number): void;
  /** Floating comic damage number. */
  damageNumber(pos: Vec3, dmg: number, head: boolean): void;
  /** Big comic-style 3D text that pops and floats up (e.g. "SIX SEVEN!", "BUM!", "PAC!"). */
  comicText(pos: Vec3, text: string, color: number, scale: number): void;
  /** Ring / sparkles when a pickup is taken or a player spawns. */
  ring(pos: Vec3, color: number): void;
  /** Rainbow / speed trail segment behind a player with a powerup. Call every few frames. */
  trail(pos: Vec3, kind: PowerupId): void;
  /** Dust puff for jumps / landings / footsteps. */
  dust(pos: Vec3, amount: number): void;
  update(dtS: number, camera: THREE.Camera): void;
  dispose(): void;
}

export interface IEntityRenderer {
  /** Creates / updates / removes meshes for networked entities and map pickups. */
  sync(ents: EntityView[], pickups: number[], dtS: number, timeS: number): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// audio/audio.ts
// ---------------------------------------------------------------------------

export type SfxId =
  // ui
  | 'ui_hover' | 'ui_click' | 'ui_back' | 'ui_page' | 'ui_error' | 'ui_levelup' | 'ui_unlock' | 'ui_vote' | 'ui_chat' | 'ui_countdown' | 'ui_go'
  // player
  | 'step' | 'step_soft' | 'jump' | 'double_jump' | 'land' | 'land_hard' | 'hurt' | 'death' | 'respawn' | 'reload' | 'reload_done' | 'switch' | 'dry' | 'zoom'
  // combat feedback
  | 'hit' | 'hit_head' | 'kill' | 'impact' | 'impact_water' | 'whiz' | 'melee_swing' | 'melee_hit'
  // world
  | 'explosion' | 'poop_splat' | 'mine_arm' | 'mine_plant' | 'throw' | 'bounce' | 'pickup_health' | 'pickup_ammo' | 'pickup_armor' | 'pickup_powerup' | 'pickup_super' | 'jumppad' | 'teleport' | 'pickup_spawn'
  // abilities
  | 'ab_nine_lives' | 'ab_belly_bounce' | 'ab_zoomies' | 'ab_red_dot' | 'ab_herring_rain' | 'ab_box' | 'ab_milk_bowl' | 'ab_ready'
  // meme stingers
  | 'xmas_star' | 'xmas_bombka'
  | 'airhorn' | 'vine_boom' | 'sad_trombone' | 'bruh' | 'wow' | 'oiia' | 'happy' | 'chipi' | 'record_scratch' | 'tada' | 'rimshot' | 'fart';

/** Pre-rendered voice lines (TTS, pitched per class). */
export type VoiceLine =
  | 'sixseven' // "SIX SEVEN!" - screamed after EVERY kill
  | 'sixseven_long' // "SIIIIX SEVEEEEN!" for the TRUE SIX SEVEN
  | 'meow' | 'meow_angry' | 'meow_sad' | 'hiss' | 'purr'
  // announcer
  | 'ann_first_blood' | 'ann_double' | 'ann_triple' | 'ann_multi' | 'ann_rampage' | 'ann_headshot' | 'ann_humiliation'
  | 'ann_one_minute' | 'ann_last_ten' | 'ann_fight' | 'ann_winner' | 'ann_loser' | 'ann_true67' | 'ann_poop' | 'ann_revenge' | 'ann_vote';

export interface PlayOpts {
  /** World position for 3D panning / attenuation. Omit for 2D (UI / local player). */
  pos?: Vec3;
  volume?: number;
  /** Playback rate multiplier. */
  pitch?: number;
}

export interface IAudio {
  /** Must be called from a user gesture once (resumes the AudioContext, starts loading samples). */
  unlock(): void;
  setVolumes(v: { master: number; sfx: number; music: number; voice: number }): void;
  setListener(pos: Vec3, forward: Vec3): void;
  play(id: SfxId, opts?: PlayOpts): void;
  /** Weapon fire sound (each weapon has its own synthesized character). pos omitted = local player's gun. */
  weaponFire(weapon: WeaponId, opts?: PlayOpts): void;
  voice(line: VoiceLine, opts?: PlayOpts): void;
  /** Starts / crossfades music. 'battle' uses the map mood. */
  music(track: 'menu' | 'battle' | 'victory' | 'none', mood?: MapTheme['music']): void;
  /** 0..1 - drives extra battle music layers (0 = calm music box, 1 = full meme-phonk chaos). */
  setIntensity(x: number): void;
  /** Loop for continuous things: minigun spin etc. Returns a stop function. */
  loop(id: 'minigun_spin' | 'mode67' | 'stink', opts?: PlayOpts): () => void;
  update(dtS: number): void;
}

// ---------------------------------------------------------------------------
// ui/menus.ts  (everything outside a match)
// ---------------------------------------------------------------------------

export interface OfflineSetup {
  mapId: string; // '' = random
  bots: number; // total players incl. you
  botLevel: RoomOptions['botLevel'];
  matchS: number;
  fragLimit: number;
}

export interface MenuDeps {
  audio: IAudio;
  /** Persistent profile + settings (see store.ts). Menus mutate via store functions and call onSettingsChanged. */
  getProfile(): Profile;
  getSettings(): Settings;
  saveProfile(p: Profile): void;
  saveSettings(s: Settings): void;
  /** Called after any settings change so the game can apply them live. */
  onSettingsChanged(s: Settings): void;
  startOffline(setup: OfflineSetup): void;
  /**
   * Connect to a server (ws url). Resolves with the lobby or rejects with a user-presentable error.
   * `token` = account session token (servers with accounts); a rejection with `.code === 'auth'`
   * means the token is missing or expired.
   */
  connect(url: string, token?: string): Promise<ILobby>;
  /** Called when the user picked/created a room and the join succeeded. */
  startOnline(client: IGameClient): void;
  /** Fetch global leaderboard from a server base url (http). */
  fetchLeaderboard(serverUrl: string): Promise<LeaderboardEntry[]>;
  /** Renders a live 3D preview of a cat into the given canvas (class picker / customisation). Returns a disposer. */
  mountCatPreview(canvas: HTMLCanvasElement, getState: () => { classId: ClassId; cosmetics: Cosmetics; emote: EmoteId | '' }): () => void;
  /** True when running inside the Electron desktop shell. */
  isDesktop: boolean;
  /** Desktop only: host a LAN server in-process. Resolves with ws url. */
  hostLan?(): Promise<string>;
  quitApp?(): void;
}

export interface IMenus {
  /** Shows the main menu (book cover). */
  showMain(): void;
  /** Hides all menu screens (match is starting). */
  hide(): void;
  /** Storybook loading page for a map. Resolves when the page has been shown for at least minMs and `ready` resolved. */
  showLoading(map: MapDef, ready: Promise<void>, minMs: number): Promise<void>;
  /** Opens the settings screen as an overlay (also used from the in-match pause menu). onClose is called when dismissed. */
  openSettings(onClose: () => void): void;
  /** Opens the class + cosmetics picker as an overlay (used in-match too). */
  openCats(onClose: (changed: boolean) => void): void;
  /** Shows an error toast / dialog. */
  showError(msg: string): void;
  /** Friendly toast, also during a match. */
  notify(msg: string): void;
  /** Closes the settings / cats overlay as if the player had pressed "done" (no-op when none is open). */
  closeOverlay(): void;
  /** One step back, like Escape (gamepad circle). */
  back(): void;
  readonly visible: boolean;
}

// ---------------------------------------------------------------------------
// ui/hud.ts  (everything during a match)
// ---------------------------------------------------------------------------

export interface HudDeps {
  audio: IAudio;
  getProfile(): Profile;
  getSettings(): Settings;
  sendChat(text: string): void;
  vote(idx: number): void;
  /** Pause menu actions. */
  resume(): void;
  openSettings(): void;
  openCats(): void;
  quitToMenu(): void;
  /** Opens the pause card (result page + map vote, where a phone has no pause button). */
  pause(): void;
  /** Emote picked from the emote wheel. */
  emote(id: EmoteId): void;
}

export interface HudFrame {
  view: WorldView;
  /** True if camera is in third person. */
  thirdPerson: boolean;
  /** Pointer is locked (playing) vs. free (paused / chat). */
  pointerLocked: boolean;
  fps: number;
  /** Screen-space projector for name tags: returns null when behind the camera. Coordinates in CSS px. */
  project(world: Vec3): { x: number; y: number; dist: number } | null;
  /** Ids of players the local player can currently see (line of sight) - for name tags. */
  visibleIds: Set<number>;
}

/** Christmas event part of the result page. */
export interface XmasResult extends XmasGain {
  /** Dishes (rewards) reached with this match. */
  dishes: Dish[];
  /** All bombki of the season so far. */
  total: number;
}

export interface IHud {
  show(): void;
  hide(): void;
  /** Per-frame update of all HUD widgets from the world view. */
  update(dtS: number, frame: HudFrame): void;
  /** Feed every game event through the HUD (kill feed, hit markers, announcements, chat, meme popups...). */
  onEvent(ev: GameEvent, view: WorldView): void;
  /** Match result arrived: show podium text, XP breakdown, level ups, unlocks, the moral, then the map vote. */
  showResult(r: MatchResult, xp: { total: number; lines: { label: { pl: string; en: string }; xp: number }[]; levelBefore: number; levelAfter: number; xmas?: XmasResult; guns?: GunGain[] }, map: MapDef): void;
  /** Open / close widgets driven by input.ts. */
  setScoreboard(open: boolean): void;
  openChat(): void;
  closeChat(): void;
  setEmoteWheel(open: boolean): void;
  /** Gamepad: points at a wheel slot with a stick (-1..1, y down). */
  aimEmoteWheel(x: number, y: number): void;
  setPaused(paused: boolean): void;
  /** True while a text field has focus or a modal is open (game input must be ignored). */
  readonly capturesInput: boolean;
  /** Local feedback hooks. */
  flashDamage(amount: number, dirAngle: number | null): void;
  hitMarker(head: boolean, kill: boolean): void;
  /** Resets per-match state (kill feed etc.) when a new map starts. */
  reset(): void;
}

export type { PickupKind };
