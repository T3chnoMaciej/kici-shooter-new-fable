/**
 * Kici-Shooter 67 - the match runtime: glues net client, renderer, cats, effects, audio, HUD and input.
 * One instance lives for the whole app; start(client) / stop() per session (a session may span many maps).
 */
import * as THREE from 'three';
import { buildCollisionWorld } from '../shared/collision';
import type { CollisionWorld } from '../shared/api';
import { CLASSES, PICKUP_INFO, WEAPONS } from '../shared/defs';
import { earnGunXp, kitsOf, type GunGain } from '../shared/gunsmith';
import { activeWeapon, aimFov, isScope } from '../shared/weapon-step';
import { DANCE67_SECONDS, EYE_HEIGHT, RUN_SPEED } from '../shared/constants';
import { levelFromXp, xpForMatch } from '../shared/progression';
import { KF, PF, PW, SLOT, type EmoteId, type GameEvent, type MapDef, type MatchResult, type Vec3, type WeaponId } from '../shared/types';
import { bombkiForMatch, earnBombki, xmasActive, xmasXpBonus } from '../shared/xmas';
import type { CatAnimInput, HudFrame, ICatModel, IAudio, IEffects, IEntityRenderer, IGameClient, IHud, IMapScene, IMenus, IViewModel, ImpactKind, PlayerView, SfxId, ViewModelInput, VoiceLine, WorldView, XmasResult } from './contracts';
import type { Engine } from './engine';
import { Input } from './input';
import { createCat } from './render/cat';
import { createEffects } from './render/effects';
import { createEntityRenderer } from './render/entities';
import { buildMapScene } from './render/map-scene';
import { releaseOutlines } from './render/toon';
import { createViewModel } from './render/weapons';
import { aimAssist, type AimHelp } from './aim-assist';
import type { Pad } from './gamepad';
import { QuickUse } from './quick-use';
import { isTouch } from './platform';
import type { Profile, Settings } from './store';
import type { TouchControls } from './touch';

export interface GameDeps {
  engine: Engine;
  audio: IAudio;
  hud: IHud;
  menus: IMenus;
  input: Input;
  /** On-screen controls (phones only). */
  touch: TouchControls | null;
  pad: Pad;
  getSettings(): Settings;
  getProfile(): Profile;
  saveProfile(p: Profile): void;
  /** The session ended (quit / disconnect). reason is user-presentable or ''. */
  onExit(reason: string): void;
}

interface CatEntry {
  model: ICatModel;
  classId: string;
  cosKey: string;
  alive: boolean;
  stepDist: number;
  trailT: number;
  anim: CatAnimInput;
  lastX: number;
  lastY: number;
  lastZ: number;
  lastYaw: number;
}

const IMPACT_KIND: Partial<Record<WeaponId, ImpactKind>> = { psikacze: 'water', psik: 'water', klebkomiot: 'yarn', kupa: 'poop', laser: 'spark', tecza: 'spark' };
const EMOTE_SFX: Partial<Record<EmoteId, SfxId>> = { oiia: 'oiia', happy: 'happy', chipi: 'chipi', dab: 'bruh', floss: 'rimshot', robot: 'ui_error', loaf: 'ui_page' };
const PICKUP_SFX: Record<string, SfxId> = {
  milk: 'pickup_health',
  tuna: 'pickup_health',
  cream: 'pickup_health',
  kibble: 'pickup_ammo',
  armor: 'pickup_armor',
  catnip: 'pickup_powerup',
  catnip67: 'pickup_powerup',
  chonk: 'pickup_powerup',
  tecza: 'pickup_super',
};

const TWO_PI = Math.PI * 2;
const wrap = (a: number): number => {
  a = (a + Math.PI) % TWO_PI;
  if (a < 0) a += TWO_PI;
  return a - Math.PI;
};

export class Game {
  client: IGameClient | null = null;
  thirdPerson = false;
  paused = false;
  /** Seconds since start(). */
  time = 0;

  private readonly d: GameDeps;
  private mapScene: IMapScene | null = null;
  private effects: IEffects | null = null;
  private ents: IEntityRenderer | null = null;
  private viewModel: IViewModel | null = null;
  private world: CollisionWorld | null = null;
  private readonly cats = new Map<number, CatEntry>();
  private readonly visibleIds = new Set<number>();
  private visCursor = 0;
  private overlayOpen = false;
  /** Class last asked for: picks are sent while the cats screen is still open, a respawn does not wait. */
  private askedClass = '';
  private lockLostAt = -10;
  private shake = 0;
  private heat = 0;
  private camDist = 3.4;
  private fov = 90;
  private landDip = 0;
  private wasAlive = false;
  private lastFireT = -10;
  private scoreboardOpen = false;
  private wheelOpen = false;
  readonly quick = new QuickUse();
  /** The gun a swap comes back to from the cucumber, a herring or a mine. */
  private lastGun = 0;
  private resultShown = false;
  /** When this match started, if that was during the Christmas event (a match over midnight still counts); 0 = no event. */
  private xmasAt = 0;
  private stopMode67: (() => void) | null = null;
  private stopSpin: (() => void) | null = null;
  private stopStink: (() => void) | null = null;
  private readonly timers = new Set<number>();
  private orbitAngle = 0;
  private built = false;

  private readonly v1 = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  private readonly v3 = new THREE.Vector3();
  private readonly p1: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly p2: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly look = { dx: 0, dy: 0 };
  private readonly vmIn: ViewModelInput = {
    weapon: '',
    skin: 'default',
    classId: 'psotka',
    speed: 0,
    onGround: true,
    velY: 0,
    zoom: false,
    scope: false,
    sprint: false,
    spin: 0,
    reloading: false,
    reloadProgress: 0,
    switching: false,
    lookDX: 0,
    lookDY: 0,
    dance67: false,
    ammo: 0,
    kit: '',
  };
  private readonly hudFrame: HudFrame;

  constructor(deps: GameDeps) {
    this.d = deps;
    this.hudFrame = {
      view: null as unknown as WorldView,
      thirdPerson: false,
      pointerLocked: false,
      fps: 60,
      project: (w: Vec3) => this.d.engine.project(w.x, w.y, w.z),
      visibleIds: this.visibleIds,
    };
    deps.input.onSample = (s) => {
      const local = this.client?.view.local;
      if (!deps.input.enabled) this.quick.cancel();
      else this.quick.apply(s, local?.core ?? null, !!local?.alive);
    };
    deps.input.onLockLost = () => {
      this.lockLostAt = performance.now();
      if (this.client && !this.overlayOpen && !this.d.hud.capturesInput && this.matchPhase() !== 'end' && this.matchPhase() !== 'vote') this.setPaused(true);
    };
    document.addEventListener('mousedown', (e) => {
      if (!this.client || this.paused || this.overlayOpen || this.d.hud.capturesInput || this.d.menus.visible) return;
      const ph = this.matchPhase();
      if (ph === 'end' || ph === 'vote') return;
      if (!Input.isUiTarget(e)) this.d.input.lock();
    });
    // no pointer lock to lose on a phone: leaving the app is the "Esc"
    if (isTouch) document.addEventListener('visibilitychange', () => document.hidden && this.interrupt());
    deps.engine.onQualityChanged = () => {
      if (this.client && this.built) this.buildMap(this.client.view.map);
    };
  }

  get running(): boolean {
    return this.client !== null;
  }

  private matchPhase(): string {
    return this.client?.view.match.phase ?? '';
  }

  // -------------------------------------------------------------------------
  // lifecycle
  // -------------------------------------------------------------------------

  /** Builds the 3D scene for the client's current map. Call before the first frame. */
  start(client: IGameClient): void {
    this.stop();
    const { engine, input, hud, audio } = this.d;
    const s = this.d.getSettings();
    this.client = client;
    this.time = 0;
    this.thirdPerson = s.thirdPerson;
    this.paused = false;
    this.overlayOpen = false;
    this.resultShown = false;
    this.wasAlive = false;
    this.fov = s.fov;
    input.slot = 0;
    input.prevSlot = 1;
    this.effects = createEffects(engine.scene, engine.quality);
    this.viewModel = createViewModel(engine.quality);
    this.viewModel.setAspect(engine.aspect);
    this.buildMap(client.view.map);
    client.onMapChange = (map) => this.onMapChange(map);
    client.onResult = (r) => this.onResult(r);
    client.onDisconnect = (reason) => {
      this.stop();
      this.d.onExit(reason || 'disconnected');
    };
    hud.reset();
    hud.show();
    audio.music('battle', client.view.map.theme.music);
    input.lock();
  }

  private buildMap(map: MapDef): void {
    if (!this.resultShown) this.xmasAt = xmasActive() ? Date.now() : 0;
    const { engine } = this.d;
    this.disposeMap();
    this.world = buildCollisionWorld(map);
    this.mapScene = buildMapScene(map, engine.quality);
    engine.scene.add(this.mapScene.group);
    this.mapScene.applyTo(engine.scene);
    this.ents = createEntityRenderer(engine.scene, map, engine.quality);
    this.built = true;
  }

  private disposeMap(): void {
    const { engine } = this.d;
    for (const e of this.cats.values()) this.removeCat(e);
    this.cats.clear();
    this.visibleIds.clear();
    if (this.mapScene) {
      engine.scene.remove(this.mapScene.group);
      this.mapScene.dispose();
      this.mapScene = null;
    }
    this.ents?.dispose();
    this.ents = null;
    this.world = null;
    this.built = false;
  }

  private onMapChange(map: MapDef): void {
    const { menus, hud, audio, input } = this.d;
    menus.closeOverlay(); // cats / settings opened during the vote: keep what was picked, give the controls back
    this.resultShown = false;
    hud.reset();
    hud.hide();
    input.unlock();
    this.buildMap(map);
    audio.music('battle', map.theme.music);
    audio.play('ui_page');
    void menus.showLoading(map, Promise.resolve(), 2600).then(() => {
      if (!this.client) return;
      menus.hide();
      hud.show();
      input.slot = 0;
      if (!this.paused) input.lock();
    });
  }

  stop(): void {
    const { engine, hud, input } = this.d;
    if (!this.client && !this.built) return;
    for (const t of this.timers) window.clearTimeout(t);
    this.timers.clear();
    this.stopLoops();
    const c = this.client;
    this.client = null;
    if (c) {
      c.onDisconnect = null;
      c.onMapChange = null;
      c.onResult = null;
      c.close();
    }
    this.disposeMap();
    this.effects?.dispose();
    this.effects = null;
    this.viewModel?.dispose();
    this.viewModel = null;
    engine.scene.fog = null;
    hud.setPaused(false);
    hud.hide();
    input.enabled = false;
    this.d.touch?.release();
    input.unlock();
  }

  private stopLoops(): void {
    this.stopMode67?.();
    this.stopMode67 = null;
    this.stopSpin?.();
    this.stopSpin = null;
    this.stopStink?.();
    this.stopStink = null;
  }

  private later(ms: number, fn: () => void): void {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      if (this.client) fn();
    }, ms);
    this.timers.add(id);
  }

  // -------------------------------------------------------------------------
  // pause / overlays (called by HUD deps via main.ts)
  // -------------------------------------------------------------------------

  setPaused(p: boolean): void {
    if (!this.client) return;
    this.paused = p;
    this.d.hud.setPaused(p);
    if (p) {
      this.d.touch?.release();
      this.d.input.unlock();
    } else if (!this.ceremony) this.d.input.lock();
  }

  /** Result page or map vote: nobody shoots, the pointer stays free. */
  get ceremony(): boolean {
    const ph = this.matchPhase();
    return ph === 'end' || ph === 'vote';
  }

  /** App sent to the background, phone turned upright, gamepad gone. */
  interrupt(): void {
    this.d.touch?.release();
    const ph = this.matchPhase();
    if (this.client && !this.paused && !this.overlayOpen && (ph === 'live' || ph === 'warmup')) this.setPaused(true);
  }

  openSettings(): void {
    this.overlayOpen = true;
    this.d.input.unlock();
    this.d.menus.openSettings(() => {
      this.overlayOpen = false;
      if (this.client && !this.paused && !this.ceremony) this.d.input.lock();
    });
  }

  openCats(): void {
    if (!this.client) return;
    this.overlayOpen = true;
    this.d.input.unlock();
    this.askedClass = this.d.getProfile().classId;
    this.d.menus.openCats((changed) => {
      this.overlayOpen = false;
      this.askedClass = '';
      const c = this.client;
      if (!c) return;
      if (changed) {
        const p = this.d.getProfile();
        c.setKits(kitsOf(p)); // before the class: a cat swapped in place then comes with its own gun
        c.setClass(p.classId);
        c.setCosmetics(p.cosmetics);
      }
      if (!this.paused && !this.ceremony) this.d.input.lock();
    });
  }

  emote(id: EmoteId): void {
    this.d.input.queueEmote(id);
  }

  applySettings(s: Settings): void {
    this.viewModel?.setAspect(this.d.engine.aspect);
    void s;
  }

  // -------------------------------------------------------------------------
  // frame
  // -------------------------------------------------------------------------

  frame(dt: number): void {
    const c = this.client;
    if (!c || !this.built) return;
    const { engine, input, hud, audio } = this.d;
    const settings = this.d.getSettings();
    this.time += dt;
    const view = c.view;
    const phase = view.match.phase;
    const inMatchUi = phase === 'end' || phase === 'vote';

    // --- input state -------------------------------------------------------
    this.handleEdges(view);
    const sb = input.isDown('scoreboard') && !hud.capturesInput;
    if (sb !== this.scoreboardOpen) {
      this.scoreboardOpen = sb;
      hud.setScoreboard(sb);
    }
    const wheel = input.isDown('emoteWheel') && !hud.capturesInput && !this.paused && !this.overlayOpen && !!view.local?.alive;
    if (wheel !== this.wheelOpen) {
      this.wheelOpen = wheel;
      hud.setEmoteWheel(wheel);
    }
    input.enabled = !this.paused && !this.overlayOpen && !hud.capturesInput && !this.wheelOpen && !inMatchUi;
    if (inMatchUi && input.locked) input.unlock();
    this.d.touch?.update(view);
    if (this.overlayOpen && this.askedClass) {
      const want = this.d.getProfile().classId;
      if (want !== this.askedClass) c.setClass((this.askedClass = want));
    }
    const local0 = view.local;
    const aimed = local0?.core.zoom ? activeWeapon(local0.core) : undefined;
    input.zoomFov = aimed?.zoomFov ?? 0;
    if (local0 && local0.alive) {
      // follow weapon switches forced by the sim (rainbow cannon pickup, last herring thrown...)
      const st = local0.core.switchTo;
      if (st === SLOT.SUPER) this.quick.cancel(); // a rainbow beats a herring
      if (st >= 0 && st !== input.slot && !this.quick.active) input.slot = st;
    }
    if (input.slot === SLOT.PRIMARY || input.slot === SLOT.SIDEARM) this.lastGun = input.slot;
    if (!input.isDown('throwFish')) this.quick.release(SLOT.FISH);

    // --- simulate ----------------------------------------------------------
    c.update(dt, input.sample);
    if (this.client !== c) return; // disconnected during update
    const events = c.pollEvents();
    for (let i = 0; i < events.length; i++) this.onEvent(events[i], view);

    const local = view.local;
    if (local) {
      if (local.alive && !this.wasAlive) {
        input.slot = 0;
        input.prevSlot = 1;
        this.lastGun = 0;
        this.quick.cancel();
      }
      this.wasAlive = local.alive;
    }

    // --- world -------------------------------------------------------------
    this.syncCats(dt, view);
    this.updateCamera(dt, view, settings);
    this.updateLoops(view);
    this.updateVisible(view);

    const fp = !!local && local.alive && !this.isThirdPerson(view) && !inMatchUi;
    const vm = this.viewModel;
    if (vm && local) {
      input.consumeLook(this.look);
      const core = local.core;
      const def = activeWeapon(core);
      const vi = this.vmIn;
      const held = core.switchTo >= 0 ? core.switchTo : core.weapon;
      vi.weapon = core.weapons[held] || '';
      vi.kit = core.kits?.[held] ?? '';
      vi.skin = this.d.getProfile().cosmetics.skin;
      vi.classId = core.classId;
      vi.speed = Math.hypot(core.vel.x, core.vel.z);
      vi.onGround = core.onGround;
      vi.velY = core.vel.y;
      vi.zoom = core.zoom;
      vi.scope = !!def && isScope(def);
      vi.sprint = core.sprint === true;
      vi.spin = core.spin;
      vi.reloading = core.reloadT > 0;
      vi.reloadProgress = def && core.reloadT > 0 && def.reloadS > 0 ? 1 - core.reloadT / (def.reloadS * 60) : 0;
      vi.switching = core.switchTo >= 0;
      vi.lookDX = this.look.dx;
      vi.lookDY = this.look.dy;
      const me = view.players.get(view.localId);
      vi.dance67 = !!me && (me.flags & PF.DANCE67) !== 0 && this.time - this.lastFireT > 0.25;
      vi.ammo = core.ammo[core.weapon] ?? 0;
      vm.update(dt, vi);
    }

    this.effects?.update(dt, engine.camera);
    this.ents?.sync(view.ents, view.pickups, dt, this.time);
    this.mapScene?.update(dt, this.time, engine.camera.position);

    // --- audio -------------------------------------------------------------
    const cam = engine.camera;
    cam.getWorldDirection(this.v1);
    this.p1.x = cam.position.x;
    this.p1.y = cam.position.y;
    this.p1.z = cam.position.z;
    this.p2.x = this.v1.x;
    this.p2.y = this.v1.y;
    this.p2.z = this.v1.z;
    audio.setListener(this.p1, this.p2);
    this.heat = Math.max(0, this.heat - dt * 0.12);
    const mode67 = (local?.powerups.mode67 ?? 0) > 0;
    audio.setIntensity(phase === 'live' ? Math.min(1, (mode67 ? 1 : 0) + this.heat) : 0.15);

    // --- hud ---------------------------------------------------------------
    const f = this.hudFrame;
    f.view = view;
    f.thirdPerson = !fp;
    f.pointerLocked = input.locked;
    f.fps = engine.fps;
    hud.update(dt, f);

    engine.render(fp ? vm : null);
  }

  private isThirdPerson(view: WorldView): boolean {
    if (this.thirdPerson) return true;
    const me = view.players.get(view.localId);
    return !!me && me.emote !== '';
  }

  /** Gamepad helper: how close the crosshair is to a cat the player can see. */
  readonly assist = (dt: number): AimHelp | null => {
    const view = this.client?.view;
    const local = view?.local;
    if (!view || !local?.alive || !this.d.input.enabled) return null;
    const def = activeWeapon(local.core);
    if (!def || def.kind === 'throw' || def.kind === 'mine') return null;
    return aimAssist(view, local.eye, this.d.input.yaw, this.d.input.pitch, this.visibleIds, dt);
  };

  private usable(view: WorldView, slot: number): boolean {
    const core = view.local?.core;
    if (!core || !core.weapons[slot]) return false;
    return slot < SLOT.FISH || core.ammo[slot] > 0;
  }

  /** Throws / plants / hits at once; the gun comes back by itself. */
  quickUse(view: WorldView, slot: number, hold: boolean): void {
    const { input } = this.d;
    if (!view.local?.alive) return;
    if (!this.usable(view, slot)) {
      this.d.audio.play('ui_error', { volume: 0.4 });
      return;
    }
    // a herring or a cucumber already in the paws is used up the same way: afterwards it is time for a gun
    if (input.slot !== SLOT.SUPER && input.slot > SLOT.SIDEARM) input.slot = this.lastGun;
    this.quick.start(slot, hold);
  }

  private select(slot: number): void {
    this.quick.cancel();
    this.d.input.selectSlot(slot);
  }

  private handleEdges(view: WorldView): void {
    const { input, hud } = this.d;
    const edges = input.drainEdges();
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (e === 'pause') {
        if (performance.now() - this.lockLostAt < 250) continue;
        if (hud.capturesInput || this.overlayOpen) continue;
        this.setPaused(!this.paused);
        continue;
      }
      if (this.paused || this.overlayOpen || hud.capturesInput) continue;
      switch (e) {
        case 'chat':
          hud.openChat();
          break;
        case 'camera':
          this.thirdPerson = !this.thirdPerson;
          this.d.audio.play('ui_click');
          break;
        case 'cats':
          this.openCats();
          break;
        case 'emote67':
          input.queueEmote('sixseven');
          break;
        case 'lastWeapon':
          if (this.usable(view, input.prevSlot)) this.select(input.prevSlot);
          break;
        case 'swapWeapon':
          // gun <-> pistol, and from anything else back to the gun used last
          this.select(input.slot === SLOT.PRIMARY ? SLOT.SIDEARM : input.slot === SLOT.SIDEARM ? SLOT.PRIMARY : this.lastGun);
          break;
        case 'throwFish':
          this.quickUse(view, SLOT.FISH, true);
          break;
        case 'dropMine':
          this.quickUse(view, SLOT.MINE, false);
          break;
        case 'knife':
          this.quickUse(view, SLOT.MELEE, false);
          break;
        case 'wheelUp':
        case 'wheelDown': {
          const dir = e === 'wheelDown' ? 1 : -1;
          let s = input.slot;
          for (let k = 0; k < 6; k++) {
            s = (s + dir + 6) % 6;
            if (this.usable(view, s)) {
              this.select(s);
              break;
            }
          }
          break;
        }
        default: {
          const slot = Number(e.slice(4)) - 1;
          if (this.usable(view, slot)) this.select(slot);
          else this.d.audio.play('ui_error', { volume: 0.4 });
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // cats
  // -------------------------------------------------------------------------

  private removeCat(e: CatEntry): void {
    this.d.engine.scene.remove(e.model.root);
    releaseOutlines(e.model.root);
    e.model.dispose();
  }

  private syncCats(dt: number, view: WorldView): void {
    const { engine, audio } = this.d;
    const fx = this.effects;
    const tp = this.isThirdPerson(view) || view.match.phase === 'end' || view.match.phase === 'vote';
    for (const [id, e] of this.cats) {
      if (!view.players.has(id)) {
        this.removeCat(e);
        this.cats.delete(id);
        this.visibleIds.delete(id);
      }
    }
    for (const p of view.players.values()) {
      let e = this.cats.get(p.id);
      const cos = p.roster.cosmetics;
      const cosKey = cos.hat + '|' + cos.skin;
      if (!e) {
        const model = createCat(p.roster.classId, cos, engine.quality);
        engine.scene.add(model.root);
        e = {
          model,
          classId: p.roster.classId,
          cosKey,
          alive: true,
          stepDist: 0,
          trailT: 0,
          lastX: p.pos.x,
          lastY: p.pos.y,
          lastZ: p.pos.z,
          lastYaw: p.yaw,
          anim: {
            speed: 0,
            moveAngle: 0,
            velY: 0,
            onGround: true,
            crouch: false,
            pitch: 0,
            weapon: '',
            reloading: false,
            zoom: false,
            spinning: false,
            emote: '',
            dance67: false,
            boxed: false,
            alive: true,
            pw: 0,
            spawnProtected: false,
          },
        };
        this.cats.set(p.id, e);
      }
      if (e.classId !== p.roster.classId) {
        e.model.setClass(p.roster.classId);
        e.classId = p.roster.classId;
      }
      if (e.cosKey !== cosKey) {
        e.model.setCosmetics(cos);
        e.cosKey = cosKey;
      }
      const alive = (p.flags & PF.ALIVE) !== 0;
      if (alive && !e.alive) e.model.revive();
      else if (!alive && e.alive) e.model.die(-Math.sin(p.yaw + Math.PI), -Math.cos(p.yaw + Math.PI));
      e.alive = alive;

      const local = p.isLocal ? view.local : null;
      const px = local ? local.renderPos.x : p.pos.x;
      const py = local ? local.renderPos.y : p.pos.y;
      const pz = local ? local.renderPos.z : p.pos.z;
      const yaw = p.isLocal ? this.d.input.yaw : p.yaw;
      if (alive) {
        e.lastX = px;
        e.lastY = py;
        e.lastZ = pz;
        e.lastYaw = yaw;
      }
      e.model.root.position.set(e.lastX, e.lastY, e.lastZ);
      e.model.root.rotation.y = e.lastYaw;
      e.model.setVisible(!(p.isLocal && !tp && alive));

      const a = e.anim;
      const speed = Math.hypot(p.vel.x, p.vel.z);
      a.speed = speed;
      a.moveAngle = speed > 0.2 ? wrap(Math.atan2(-p.vel.x, -p.vel.z) - yaw) : 0;
      a.velY = p.vel.y;
      a.onGround = (p.flags & PF.GROUND) !== 0;
      a.crouch = (p.flags & PF.CROUCH) !== 0;
      a.pitch = p.isLocal ? this.d.input.pitch : p.pitch;
      a.weapon = p.weapon;
      a.reloading = (p.flags & PF.RELOAD) !== 0;
      a.zoom = (p.flags & PF.ZOOM) !== 0;
      a.spinning = (p.flags & PF.SPINNING) !== 0;
      a.emote = p.emote;
      a.dance67 = (p.flags & PF.DANCE67) !== 0;
      a.boxed = (p.flags & PF.BOXED) !== 0;
      a.alive = alive;
      a.pw = p.pw;
      a.spawnProtected = (p.flags & PF.SPAWN_PROT) !== 0;
      e.model.update(dt, a);

      if (!alive) continue;
      // footsteps
      if (a.onGround && speed > 3.3 && !a.boxed) {
        e.stepDist += speed * dt;
        if (e.stepDist > 2.4) {
          e.stepDist = 0;
          const quiet = p.roster.classId === 'cien';
          if (p.isLocal) audio.play(quiet ? 'step_soft' : 'step', { volume: quiet ? 0.2 : 0.45 });
          else if (!quiet) {
            this.p1.x = px;
            this.p1.y = py;
            this.p1.z = pz;
            audio.play('step', { pos: this.p1, volume: 0.9 });
          }
        }
      }
      // powerup trails
      if (p.pw && fx && speed > 1) {
        e.trailT -= dt;
        if (e.trailT <= 0) {
          e.trailT = 0.07;
          this.p1.x = px;
          this.p1.y = py + 0.6;
          this.p1.z = pz;
          fx.trail(this.p1, p.pw & PW.MODE67 ? 'mode67' : p.pw & PW.ZOOMIES ? 'zoomies' : 'chonk');
        }
      }
    }
  }

  private updateVisible(view: WorldView): void {
    const w = this.world;
    if (!w) return;
    const cam = this.d.engine.camera.position;
    const ids = Array.from(view.players.keys());
    if (!ids.length) return;
    for (let k = 0; k < 3; k++) {
      this.visCursor = (this.visCursor + 1) % ids.length;
      const id = ids[this.visCursor];
      const p = view.players.get(id);
      if (!p || p.isLocal || !(p.flags & PF.ALIVE)) {
        this.visibleIds.delete(id);
        continue;
      }
      this.p1.x = cam.x;
      this.p1.y = cam.y;
      this.p1.z = cam.z;
      this.p2.x = p.pos.x;
      this.p2.y = p.pos.y + 1.2;
      this.p2.z = p.pos.z;
      if (w.lineOfSight(this.p1, this.p2)) this.visibleIds.add(id);
      else this.visibleIds.delete(id);
    }
  }

  // -------------------------------------------------------------------------
  // camera
  // -------------------------------------------------------------------------

  private updateCamera(dt: number, view: WorldView, s: Settings): void {
    const { engine, input } = this.d;
    const cam = engine.camera;
    const local = view.local;
    const phase = view.match.phase;
    const chaos = s.chaos;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.landDip = Math.max(0, this.landDip - dt * 6);
    let targetFov = s.fov;

    const orbit = (cx: number, cy: number, cz: number, dist: number, height: number, speed: number): void => {
      this.orbitAngle += dt * speed;
      const ox = Math.sin(this.orbitAngle) * dist;
      const oz = Math.cos(this.orbitAngle) * dist;
      this.camTo(cx + ox, cy + height, cz + oz, cx, cy, cz);
      cam.lookAt(cx, cy, cz);
    };

    const winner = (phase === 'end' || phase === 'vote') && view.match.podium.length ? view.players.get(view.match.podium[0]) : undefined;
    if (winner) {
      orbit(winner.pos.x, winner.pos.y + 0.9, winner.pos.z, 3.6, 0.7, 0.5);
    } else if (!local) {
      const b = view.map.bounds;
      orbit((b.min[0] + b.max[0]) / 2, 2, (b.min[2] + b.max[2]) / 2, 26, 14, 0.12);
    } else if (!local.alive) {
      const killer = local.killerId >= 0 && local.killerId !== view.localId ? view.players.get(local.killerId) : undefined;
      const me = this.cats.get(view.localId);
      if (killer && killer.flags & PF.ALIVE) orbit(killer.pos.x, killer.pos.y + 0.9, killer.pos.z, 3.4, 0.9, 0.7);
      else if (me) orbit(me.lastX, me.lastY + 0.5, me.lastZ, 4, 1.6, 0.5);
    } else {
      const yaw = input.yaw + local.kickYaw;
      const pitch = Math.max(-1.55, Math.min(1.55, input.pitch + local.kickPitch));
      const tp = this.isThirdPerson(view);
      if (!tp) {
        cam.position.set(local.eye.x, local.eye.y - this.landDip * 0.12, local.eye.z);
      } else {
        const scale = CLASSES[local.core.classId].scale;
        const px = local.renderPos.x;
        const py = local.renderPos.y + EYE_HEIGHT * scale + 0.15;
        const pz = local.renderPos.z;
        const cp = Math.cos(pitch);
        const fx = -Math.sin(yaw) * cp;
        const fy = Math.sin(pitch);
        const fz = -Math.cos(yaw) * cp;
        const rx = Math.cos(yaw);
        const rz = -Math.sin(yaw);
        const emoting = view.players.get(view.localId)?.emote !== '';
        const want = emoting && !this.thirdPerson ? 3.8 : 3.4;
        const side = emoting && !this.thirdPerson ? 0 : 0.7;
        let dx = -fx * want + rx * side;
        let dy = -fy * want + 0.35;
        let dz = -fz * want + rz * side;
        const len = Math.hypot(dx, dy, dz);
        dx /= len;
        dy /= len;
        dz /= len;
        let dist = len;
        if (this.world) {
          this.p1.x = px;
          this.p1.y = py;
          this.p1.z = pz;
          this.p2.x = dx;
          this.p2.y = dy;
          this.p2.z = dz;
          const hit = this.world.raycast(this.p1, this.p2, len + 0.3);
          if (hit) dist = Math.max(0.4, hit.t - 0.3);
        }
        this.camDist = dist < this.camDist ? dist : this.camDist + (dist - this.camDist) * Math.min(1, dt * 8);
        cam.position.set(px + dx * this.camDist, py + dy * this.camDist, pz + dz * this.camDist);
      }
      cam.rotation.set(pitch, yaw, 0, 'YXZ');
      const core = local.core;
      const held = activeWeapon(core);
      if (core.zoom && held) targetFov = Math.min(s.fov, aimFov(held, s.fov));
      else {
        const sp = Math.hypot(core.vel.x, core.vel.z);
        if (sp > RUN_SPEED * 1.15) targetFov = s.fov + Math.min(12, (sp - RUN_SPEED * 1.15) * 1.6);
      }
    }
    if (this.shake > 0 && chaos > 0) {
      const k = this.shake * this.shake * 0.05 * chaos;
      cam.rotation.x += (Math.random() - 0.5) * k;
      cam.rotation.y += (Math.random() - 0.5) * k;
      cam.rotation.z = (Math.random() - 0.5) * k * 0.6;
    } else cam.rotation.z = 0;
    this.fov += (targetFov - this.fov) * Math.min(1, dt * 14);
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }

  /** Moves the camera towards a point, staying outside walls relative to the look target. */
  private camTo(x: number, y: number, z: number, tx: number, ty: number, tz: number): void {
    const cam = this.d.engine.camera;
    let dx = x - tx;
    let dy = y - ty;
    let dz = z - tz;
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len;
    dy /= len;
    dz /= len;
    let dist = len;
    if (this.world) {
      this.p1.x = tx;
      this.p1.y = ty;
      this.p1.z = tz;
      this.p2.x = dx;
      this.p2.y = dy;
      this.p2.z = dz;
      const hit = this.world.raycast(this.p1, this.p2, len + 0.3);
      if (hit) dist = Math.max(0.5, hit.t - 0.3);
    }
    cam.position.set(tx + dx * dist, ty + dy * dist, tz + dz * dist);
  }

  private addShake(amount: number, pos?: [number, number, number]): void {
    let k = amount;
    if (pos) {
      const c = this.d.engine.camera.position;
      const dist = Math.hypot(c.x - pos[0], c.y - pos[1], c.z - pos[2]);
      k *= Math.max(0, 1 - dist / 22);
    }
    this.shake = Math.min(1.6, this.shake + k);
  }

  // -------------------------------------------------------------------------
  // loops
  // -------------------------------------------------------------------------

  private updateLoops(view: WorldView): void {
    const { audio } = this.d;
    const local = view.local;
    const m67 = !!local && local.alive && local.powerups.mode67 > 0;
    if (m67 && !this.stopMode67) this.stopMode67 = audio.loop('mode67', { volume: 0.5 });
    else if (!m67 && this.stopMode67) {
      this.stopMode67();
      this.stopMode67 = null;
    }
    const spin = !!local && local.alive && local.core.spin > 0.15 && local.core.weapons[local.core.weapon] === 'klebkomiot';
    if (spin && !this.stopSpin) this.stopSpin = audio.loop('minigun_spin', { volume: 0.5 });
    else if (!spin && this.stopSpin) {
      this.stopSpin();
      this.stopSpin = null;
    }
    const stink = !!local && local.alive && local.pooped > 0;
    if (stink && !this.stopStink) this.stopStink = audio.loop('stink', { volume: 0.4 });
    else if (!stink && this.stopStink) {
      this.stopStink();
      this.stopStink = null;
    }
  }

  // -------------------------------------------------------------------------
  // events -> presentation
  // -------------------------------------------------------------------------

  private pos(v: [number, number, number], out: Vec3 = this.p1): Vec3 {
    out.x = v[0];
    out.y = v[1];
    out.z = v[2];
    return out;
  }

  private onEvent(ev: GameEvent, view: WorldView): void {
    const { audio, hud, engine } = this.d;
    const fx = this.effects;
    const me = view.localId;
    hud.onEvent(ev, view);
    if (!fx) return;
    switch (ev.t) {
      case 'shot': {
        const def = WEAPONS[ev.w];
        const mine = ev.by === me;
        const fp = mine && !this.isThirdPerson(view) && !!view.local?.alive;
        const cat = this.cats.get(ev.by);
        const muzzle = this.v2;
        if (fp && this.viewModel) {
          this.viewModel.fire();
          this.viewModel.getMuzzleWorld(engine.camera, muzzle);
        } else if (cat) {
          cat.model.triggerFire();
          cat.model.getMuzzleWorld(muzzle);
        } else muzzle.set(ev.o[0], ev.o[1], ev.o[2]);
        const from: Vec3 = { x: muzzle.x, y: muzzle.y, z: muzzle.z };
        if (mine) {
          this.lastFireT = this.time;
          this.heat = Math.min(1, this.heat + 0.03);
          audio.weaponFire(ev.w);
          this.d.pad.rumble(def.damage * def.pellets > 60 ? 0.6 : 0.12, 0.35, 45);
        } else audio.weaponFire(ev.w, { pos: this.pos(ev.o) });
        if (def.kind === 'hitscan') {
          const n = ev.e.length;
          for (let i = 0; i < n; i++) fx.tracer(from, this.pos(ev.e[i], this.p2), def.tracer);
          if (n) {
            const e0 = ev.e[0];
            const dx = e0[0] - from.x;
            const dy = e0[1] - from.y;
            const dz = e0[2] - from.z;
            const l = Math.hypot(dx, dy, dz) || 1;
            if (!def.silent) fx.muzzleFlash(from, { x: dx / l, y: dy / l, z: dz / l }, ev.w);
          }
          if (ev.w === 'tecza') this.addShake(0.5, ev.o);
        }
        break;
      }
      case 'hit': {
        const victim = view.players.get(ev.on);
        const color = victim ? CLASSES[victim.roster.classId].colors.fur : 0xffffff;
        const p = this.pos(ev.pos);
        fx.furPuff(p, color, false);
        this.cats.get(ev.on)?.model.triggerHit();
        if (ev.by === me && ev.on !== me) {
          fx.damageNumber(p, ev.dmg, ev.head);
          hud.hitMarker(ev.head, false);
          audio.play(ev.head ? 'hit_head' : 'hit', { volume: 0.8 });
          this.heat = Math.min(1, this.heat + 0.06);
        }
        if (ev.on === me) {
          const attacker = view.players.get(ev.by);
          let angle: number | null = null;
          if (attacker && ev.by !== me && view.local) {
            const yawTo = Math.atan2(-(attacker.pos.x - view.local.renderPos.x), -(attacker.pos.z - view.local.renderPos.z));
            angle = wrap(yawTo - this.d.input.yaw);
          }
          hud.flashDamage(ev.dmg, angle);
          audio.play('hurt', { volume: 0.7 });
          this.addShake(Math.min(0.5, ev.dmg / 80));
          this.d.pad.rumble(Math.min(1, 0.3 + ev.dmg / 80), 0.3, 130);
          this.heat = Math.min(1, this.heat + 0.08);
        } else if (ev.by !== me) audio.play('impact', { pos: p, volume: 0.5 });
        break;
      }
      case 'impact': {
        const kind = IMPACT_KIND[ev.w] ?? 'world';
        const p = this.pos(ev.pos);
        fx.impact(p, this.pos(ev.n, this.p2), kind);
        audio.play(kind === 'water' ? 'impact_water' : 'impact', { pos: p, volume: 0.5 });
        break;
      }
      case 'kill':
        this.onKill(ev, view);
        break;
      case 'true67': {
        audio.play('airhorn');
        audio.voice('sixseven_long');
        this.later(900, () => audio.voice('ann_true67'));
        this.later(450, () => audio.play('airhorn', { pitch: 1.12 }));
        this.addShake(1.2);
        this.heat = 1;
        for (const c of this.cats.values()) {
          if (!c.alive) continue;
          c.model.getHeadWorld(this.v3);
          fx.confetti({ x: this.v3.x, y: this.v3.y + 0.4, z: this.v3.z }, 30);
        }
        break;
      }
      case 'explode': {
        const p = this.pos(ev.pos);
        fx.explosion(p, ev.kind, ev.r);
        audio.play(ev.kind === 'poop' ? 'poop_splat' : ev.kind === 'belly' ? 'ab_belly_bounce' : 'explosion', { pos: p });
        if (ev.kind === 'poop') audio.play('fart', { pos: p, volume: 0.7 });
        fx.comicText({ x: p.x, y: p.y + 1.4, z: p.z }, ev.kind === 'poop' ? 'PLASK!' : ev.kind === 'belly' ? 'BĘC!' : 'BUM!', ev.kind === 'poop' ? 0x8a5a2b : 0xffd23f, 1.3);
        this.addShake(ev.kind === 'belly' ? 0.5 : 0.9, ev.pos);
        break;
      }
      case 'spawn': {
        const p = this.pos(ev.pos);
        fx.ring({ x: p.x, y: p.y + 0.1, z: p.z }, 0xffffff);
        if (ev.id === me) audio.play('respawn', { volume: 0.7 });
        break;
      }
      case 'pickup': {
        const p = this.pos(ev.pos);
        fx.ring(p, PICKUP_INFO[ev.kind].color);
        const sfx = PICKUP_SFX[ev.kind] ?? 'pickup_health';
        if (ev.by === me) audio.play(sfx);
        else audio.play(sfx, { pos: p, volume: 0.7 });
        break;
      }
      case 'powerup':
        if (ev.on && ev.kind === 'mode67') {
          const cat = this.cats.get(ev.by);
          if (cat) {
            cat.model.getHeadWorld(this.v3);
            fx.comicText({ x: this.v3.x, y: this.v3.y + 0.7, z: this.v3.z }, 'TRYB 67!', 0xff4fd8, 1.2);
          }
          if (ev.by === me) audio.play('wow');
        }
        break;
      case 'ability': {
        const p = this.pos(ev.pos);
        const id = ('ab_' + ev.id) as SfxId;
        if (ev.by === me) audio.play(id);
        else audio.play(id, { pos: p });
        if (ev.id !== 'box') fx.ring({ x: p.x, y: p.y + 0.2, z: p.z }, ev.id === 'red_dot' ? 0xe8413c : ev.id === 'nine_lives' ? 0x59c46b : 0xffffff);
        break;
      }
      case 'emote': {
        const pl = view.players.get(ev.by);
        const opts = ev.by === me || !pl ? undefined : { pos: { x: pl.pos.x, y: pl.pos.y + 1, z: pl.pos.z } };
        if (ev.id === 'sixseven') audio.voice('sixseven', { ...opts, pitch: pl ? CLASSES[pl.roster.classId].voicePitch : 1 });
        else {
          const sfx = EMOTE_SFX[ev.id];
          if (sfx) audio.play(sfx, opts);
        }
        break;
      }
      case 'jump': {
        const pl = view.players.get(ev.by);
        if (!pl) break;
        if (ev.by === me) audio.play(ev.n > 1 ? 'double_jump' : 'jump', { volume: 0.5 });
        else audio.play(ev.n > 1 ? 'double_jump' : 'jump', { pos: pl.pos, volume: 0.6 });
        if (ev.n > 1) fx.ring({ x: pl.pos.x, y: pl.pos.y, z: pl.pos.z }, 0xffffff);
        else fx.dust(pl.pos, 0.5);
        break;
      }
      case 'land': {
        const pl = view.players.get(ev.by);
        if (!pl) break;
        const hard = ev.speed > 14;
        if (ev.by === me) {
          audio.play(hard ? 'land_hard' : 'land', { volume: 0.6 });
          this.landDip = Math.min(1.5, ev.speed / 10);
        } else audio.play(hard ? 'land_hard' : 'land', { pos: pl.pos });
        fx.dust(pl.pos, hard ? 1 : 0.6);
        break;
      }
      case 'reload':
        if (ev.by === me) audio.play('reload');
        else {
          const pl = view.players.get(ev.by);
          if (pl) audio.play('reload', { pos: pl.pos, volume: 0.6 });
        }
        break;
      case 'switch':
        if (ev.by === me) audio.play('switch', { volume: 0.6 });
        break;
      case 'dry':
        if (ev.by === me) audio.play('dry');
        break;
      case 'jumppad': {
        this.mapScene?.pulseJumpPad(ev.idx);
        const pad = view.map.jumpPads[ev.idx];
        if (pad) {
          const p = this.pos(pad.pos);
          if (ev.by === me) audio.play('jumppad');
          else audio.play('jumppad', { pos: p });
          fx.dust(p, 1);
        }
        break;
      }
      case 'teleport': {
        const a = this.pos(ev.from);
        fx.ring({ x: a.x, y: a.y + 0.8, z: a.z }, 0x8b62d9);
        const b = this.pos(ev.to, this.p2);
        fx.ring({ x: b.x, y: b.y + 0.8, z: b.z }, 0x8b62d9);
        if (ev.by === me) audio.play('teleport');
        else audio.play('teleport', { pos: b });
        break;
      }
      case 'minearm':
        audio.play('mine_arm', { pos: this.pos(ev.pos), volume: 0.8 });
        break;
      case 'chat':
        if (ev.by !== me) audio.play('ui_chat', { volume: 0.5 });
        break;
      case 'phase':
        if (ev.phase === 'live') {
          audio.play('ui_go');
          audio.voice('ann_fight');
          audio.music('battle', view.map.theme.music);
        } else if (ev.phase === 'end') {
          audio.music('victory');
          const won = view.match.podium[0] === me;
          audio.play(won ? 'tada' : 'sad_trombone');
          this.later(1300, () => audio.voice(won ? 'ann_winner' : 'ann_loser'));
          const w = this.cats.get(view.match.podium[0]);
          if (w) {
            w.model.getHeadWorld(this.v3);
            fx.confetti({ x: this.v3.x, y: this.v3.y + 1, z: this.v3.z }, 120);
          }
        } else if (ev.phase === 'vote') audio.voice('ann_vote');
        break;
      case 'announce':
        if (ev.key === 'one_minute') audio.voice('ann_one_minute');
        else if (ev.key === 'last_ten') audio.voice('ann_last_ten');
        else if (ev.key === 'xmas_star') {
          audio.play('xmas_star');
          for (const c of this.cats.values()) if (c.alive) fx.confetti({ x: c.lastX, y: c.lastY + 1.6, z: c.lastZ }, 14);
        }
        break;
      default:
        break;
    }
  }

  private onKill(ev: Extract<GameEvent, { t: 'kill' }>, view: WorldView): void {
    const { audio, hud } = this.d;
    const fx = this.effects!;
    const me = view.localId;
    const suicide = (ev.flags & KF.SUICIDE) !== 0 || ev.by === ev.on;
    const killer = view.players.get(ev.by);
    const victim = view.players.get(ev.on);
    const vcat = this.cats.get(ev.on);
    const p = this.pos(ev.pos);
    if (vcat && victim) {
      let dx = 0;
      let dz = 1;
      if (killer && !suicide) {
        dx = victim.pos.x - killer.pos.x;
        dz = victim.pos.z - killer.pos.z;
        const l = Math.hypot(dx, dz) || 1;
        dx /= l;
        dz /= l;
      }
      vcat.model.die(dx, dz);
      vcat.alive = false;
      fx.furPuff({ x: p.x, y: p.y + 0.8, z: p.z }, CLASSES[victim.roster.classId].colors.fur, true);
    }
    if (ev.on === me) {
      audio.play('death');
      this.addShake(0.8);
      if (ev.cause === 'ogorek') this.later(500, () => audio.voice('ann_humiliation'));
      else if (suicide) this.later(350, () => audio.play('bruh'));
      else if (ev.flags & KF.POOP) this.later(350, () => audio.play('sad_trombone'));
    } else if (victim) audio.play('death', { pos: p, volume: 0.8 });

    if (suicide || !killer) return;
    // --- SIX SEVEN! (every single kill) --------------------------------------
    const kcat = this.cats.get(ev.by);
    const pitch = CLASSES[killer.roster.classId].voicePitch;
    if (kcat) {
      kcat.model.getHeadWorld(this.v3);
      fx.comicText({ x: this.v3.x, y: this.v3.y + 0.75, z: this.v3.z }, 'SIX SEVEN!', 0xffd23f, ev.by === me ? 1 : 1.25);
      if (ev.by !== me) fx.confetti({ x: this.v3.x, y: this.v3.y + 0.5, z: this.v3.z }, 14);
    }
    if (ev.by === me) {
      this.d.pad.rumble(0.5, 0.9, 200);
      audio.voice('sixseven', { pitch });
      audio.play('kill');
      hud.hitMarker((ev.flags & KF.HEADSHOT) !== 0, true);
      this.heat = Math.min(1, this.heat + 0.35);
      let line: VoiceLine | null = null;
      if (ev.flags & KF.TRUE67) line = null;
      else if (ev.flags & KF.FIRST_BLOOD) line = 'ann_first_blood';
      else if (ev.multi >= 4) line = 'ann_multi';
      else if (ev.multi === 3) line = 'ann_triple';
      else if (ev.multi === 2) line = 'ann_double';
      else if (ev.streak === 5 || ev.streak === 10) line = 'ann_rampage';
      else if (ev.cause === 'ogorek') line = 'ann_humiliation';
      else if (ev.flags & KF.POOP) line = 'ann_poop';
      else if (ev.flags & KF.REVENGE) line = 'ann_revenge';
      else if (ev.flags & KF.HEADSHOT) line = 'ann_headshot';
      if (line) {
        const l = line;
        this.later(750, () => audio.voice(l));
      }
      if (ev.multi >= 2) this.later(150, () => audio.play('airhorn', { volume: 0.7 }));
      if (ev.flags & KF.ENDED_STREAK) audio.play('record_scratch', { volume: 0.7 });
      if (ev.flags & KF.POOP) audio.play('fart', { volume: 0.6 });
    } else {
      const kp = { x: killer.pos.x, y: killer.pos.y + 1.2, z: killer.pos.z };
      audio.voice('sixseven', { pos: kp, pitch, volume: ev.on === me ? 1.2 : 0.9 });
    }
    void DANCE67_SECONDS;
  }

  // -------------------------------------------------------------------------
  // results / progression
  // -------------------------------------------------------------------------

  private onResult(r: MatchResult): void {
    if (this.resultShown) return;
    this.resultShown = true;
    const c = this.client;
    if (!c) return;
    const profile = this.d.getProfile();
    const before = levelFromXp(profile.xp).level;
    let total = 0;
    let lines: { label: { pl: string; en: string }; xp: number }[] = [];
    let xmas: XmasResult | undefined;
    let guns: GunGain[] = [];
    if (r.you) {
      const xp = xpForMatch(r.you, r.standings.length);
      total = xp.total;
      lines = xp.lines;
      if (this.xmasAt) {
        const bonus = xmasXpBonus(total);
        lines.push(bonus);
        total += bonus.xp;
        const gain = bombkiForMatch(r.you);
        xmas = { ...gain, dishes: earnBombki(profile, gain.bombki, this.xmasAt), total: profile.xmas.bombki };
      }
      profile.xp += total;
      const st = profile.stats;
      st.matches++;
      if (r.you.place === 1) st.wins++;
      st.kills += r.you.kills;
      st.deaths += r.you.deaths;
      st.headshots += r.you.headshots;
      st.bestStreak = Math.max(st.bestStreak, r.you.bestStreak);
      st.true67 += r.you.true67;
      st.poopKills += r.you.poopKills;
      st.fishKills += r.you.fishKills;
      st.meleeKills += r.you.meleeKills;
      st.damage += Math.round(r.you.damage);
      st.score += r.you.score;
      st.playS += Math.round(r.durationS);
      profile.classKills[profile.classId] = (profile.classKills[profile.classId] ?? 0) + r.you.kills;
      guns = earnGunXp(profile, r.you.guns);
      c.setKits(kitsOf(profile)); // the next map already starts with the better gun
    }
    r.standings.forEach((sEntry, i) => {
      const rec = profile.local[sEntry.name] ?? { name: sEntry.name, bot: sEntry.bot, kills: 0, deaths: 0, wins: 0, matches: 0, score: 0 };
      rec.bot = sEntry.bot;
      rec.kills += sEntry.kills;
      rec.deaths += sEntry.deaths;
      rec.matches++;
      rec.score += sEntry.score;
      if (i === 0) rec.wins++;
      profile.local[sEntry.name] = rec;
    });
    // keep the local table bounded
    const names = Object.keys(profile.local);
    if (names.length > 120) {
      names.sort((a, b) => profile.local[a].score - profile.local[b].score);
      for (const n of names.slice(0, names.length - 120)) if (n !== profile.name) delete profile.local[n];
    }
    this.d.saveProfile(profile);
    const after = levelFromXp(profile.xp).level;
    this.d.input.unlock();
    this.d.hud.showResult(r, { total, lines, levelBefore: before, levelAfter: after, xmas, guns }, c.view.map);
  }
}
