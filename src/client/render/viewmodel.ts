/**
 * Kici-Shooter 67 - first-person view model: the current weapon held by two cartoon cat paws.
 *
 * Own scene + camera, rendered by the engine on top of the world after a depth clear.
 * Everything is procedural: idle breathing, walk bob (figure-eight), look sway, jump / land dip,
 * per-weapon recoil + toon muzzle flash, reload gestures, lower / raise on weapon switch, scope
 * hide, minigun spin and - most importantly - the SIX SEVEN paws dance after every kill.
 *
 * Paws are baked with the weapon kit (one merged mesh + one ink hull each), weapons come from
 * weapon-meshes.ts, so the whole view model costs about 8-16 draw calls.
 * update() does not allocate.
 */
import * as THREE from 'three';
import { CLASSES, WEAPONS } from '../../shared/defs';
import type { CatColors, ClassId, SkinId, WeaponDef, WeaponId } from '../../shared/types';
import type { IViewModel, Quality, ViewModelInput } from '../contracts';
import { canvasTexture, releaseOutlines } from './toon';
import { caps, cyl, instantiate, Kit, sph, torus } from './weapon-kit';
import type { Template } from './weapon-kit';
import { createWeaponMesh, sightLine } from './weapon-meshes';

const VM_FOV = 72;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
/** The six-seven gesture: paws bob in opposition at this frequency. */
const DANCE_HZ = 3.2;
const LOWER_S = 0.1;
const RAISE_S = 0.2;
const FLASH_S = 0.075;

type V3 = [number, number, number];
type Kind = 'gun' | 'dual' | 'melee' | 'throw' | 'place' | 'flick';

interface ViewCfg {
  kind: Kind;
  /** Grip position in camera space (x right, y up, -z forward). */
  pos: V3;
  /** Base rotation: [pitch, yaw, roll]. */
  rot: V3;
  scale: number;
  /** Right paw centre in weapon-local coordinates. */
  grip: V3;
  /** Off paw rest position in weapon-local coordinates (null = lowered out of view). */
  left: V3 | null;
  /** Off paw holds from above (carry handle) instead of from below. */
  over: boolean;
  /** Where the off paw works during a reload (weapon-local). */
  mag: V3;
  /** Recoil: metres back, radians up, recovery rate (1/s). */
  kb: number;
  ku: number;
  rate: number;
  /** Muzzle flash sprite size in metres. */
  flash: number;
}

const CFG: Record<WeaponId, ViewCfg> = {
  miauk47: { kind: 'gun', pos: [0.2, -0.165, -0.44], rot: [0.01, 0.05, 0], scale: 1, grip: [0.016, -0.03, 0.014], left: [0, -0.004, -0.27], over: false, mag: [0, -0.11, -0.13], kb: 0.035, ku: 0.05, rate: 16, flash: 0.17 },
  klebkomiot: { kind: 'gun', pos: [0.21, -0.24, -0.4], rot: [0.02, 0.07, 0], scale: 1, grip: [0.016, -0.035, 0.016], left: [0, 0.212, -0.125], over: true, mag: [-0.1, 0.16, -0.12], kb: 0.012, ku: 0.012, rate: 30, flash: 0.2 },
  psikacze: { kind: 'dual', pos: [0.2, -0.13, -0.46], rot: [0, 0.1, 0], scale: 1, grip: [0.02, -0.1, 0.035], left: null, over: false, mag: [0, 0, 0], kb: 0.02, ku: 0.07, rate: 18, flash: 0.13 },
  laser: { kind: 'gun', pos: [0.2, -0.185, -0.4], rot: [0.01, 0.05, 0], scale: 1, grip: [0.016, -0.032, 0.015], left: [0, -0.012, -0.3], over: false, mag: [0, 0.1, -0.4], kb: 0.08, ku: 0.12, rate: 7, flash: 0.14 },
  rybomiot: { kind: 'gun', pos: [0.2, -0.2, -0.4], rot: [0.02, 0.07, 0], scale: 1, grip: [0.016, -0.035, 0.016], left: [0, -0.055, -0.28], over: false, mag: [-0.07, 0.07, -0.07], kb: 0.07, ku: 0.14, rate: 8, flash: 0.22 },
  drapaki: { kind: 'flick', pos: [0.2, -0.22, -0.5], rot: [0.2, 0.3, -0.12], scale: 1, grip: [0.012, -0.04, 0.025], left: null, over: false, mag: [0, 0.1, 0], kb: 0, ku: 0, rate: 14, flash: 0 },
  kapciomiot: { kind: 'gun', pos: [0.19, -0.17, -0.42], rot: [0.02, 0.06, 0], scale: 1, grip: [0.014, -0.02, 0.055], left: [0, -0.035, -0.24], over: false, mag: [0, -0.02, -0.4], kb: 0.1, ku: 0.2, rate: 7, flash: 0.28 },
  psik: { kind: 'gun', pos: [0.15, -0.13, -0.46], rot: [0.02, 0.1, 0], scale: 1, grip: [0.016, -0.04, 0.032], left: null, over: false, mag: [0, 0.2, -0.03], kb: 0.02, ku: 0.07, rate: 18, flash: 0.13 },
  ogorek: { kind: 'melee', pos: [0.26, -0.24, -0.55], rot: [0.15, 0, -0.25], scale: 0.8, grip: [0.01, -0.01, 0.015], left: null, over: false, mag: [0, 0, 0], kb: 0, ku: 0, rate: 14, flash: 0 },
  sledz: { kind: 'throw', pos: [0.22, -0.16, -0.5], rot: [0.7, 0.25, -0.2], scale: 0.9, grip: [0.016, -0.015, 0.06], left: null, over: false, mag: [0, 0, 0], kb: 0, ku: 0, rate: 14, flash: 0 },
  kupa: { kind: 'place', pos: [0.15, -0.2, -0.46], rot: [0.12, 0.2, 0], scale: 0.9, grip: [0.012, -0.008, 0.04], left: null, over: false, mag: [0, 0, 0], kb: 0, ku: 0, rate: 14, flash: 0 },
  tecza: { kind: 'gun', pos: [0.21, -0.21, -0.4], rot: [0.02, 0.07, 0], scale: 1, grip: [0.016, -0.05, 0.006], left: [0, -0.04, -0.26], over: false, mag: [0, 0.22, 0], kb: 0.05, ku: 0.06, rate: 10, flash: 0.26 },
};

const ACT_S: Record<Kind, number> = { gun: 0, dual: 0, melee: 0.36, throw: 0.42, place: 0.5, flick: 0.2 };

const _box = new THREE.Box3();
/** Height of a weapon mesh above its grip. */
function topOf(mesh: THREE.Object3D): number {
  const parent = mesh.parent;
  mesh.removeFromParent();
  mesh.updateWorldMatrix(false, true);
  _box.setFromObject(mesh);
  parent?.add(mesh);
  return Number.isFinite(_box.max.y) ? _box.max.y : 0.13;
}

function clamp(x: number, a: number, b: number): number {
  return x < a ? a : x > b ? b : x;
}
function smooth(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function bump(x: number, c: number, w: number): number {
  const d = Math.abs(x - c) / w;
  return d >= 1 ? 0 : (1 - d * d) * (1 - d * d);
}
function damp(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

/** Paw orientation from yaw / pitch / roll. Paw-local: palm = -Y, toes = -Z, elbow = +Z. */
function pawQuat(yaw: number, pitch: number, roll: number): THREE.Quaternion {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
}
// gripping paws show their furry back to the camera (palm down, wrapped over the grip)
const Q_GRIP_R = pawQuat(0.32, 0.38, -0.3);
const Q_GRIP_L = pawQuat(-0.32, 0.38, 0.3);
const PAW_SCALE = 0.92;
const Q_UNDER_L = pawQuat(-0.75, 0.3, Math.PI - 0.45);
const Q_OVER_L = pawQuat(-0.8, 0.15, 0.35);
const LOW_X = 0.2;
const LOW_Y = -0.56;
const LOW_Z = -0.36;

// ---------------------------------------------------------------------------
// Paws (mitten paw with pink toe beans, fur forearm, sleeve in the outfit colour)
// ---------------------------------------------------------------------------

const pawTemplates = new Map<string, Template>();
const pawHulls: Map<string, THREE.BufferGeometry | null>[] = [new Map(), new Map()];

function pawTemplate(classId: ClassId, side: 1 | -1): Template {
  const key = classId + (side > 0 ? '|R' : '|L');
  let tpl = pawTemplates.get(key);
  if (tpl) return tpl;
  const c: CatColors = (CLASSES[classId] ?? CLASSES.psotka).colors;
  const BEAN = 0xff8fb4;
  const k = new Kit();
  k.outline = 0.0042;
  // mitten: palm, three toes, thumb on the inner side
  k.add(sph(0.05, 14, 10), c.fur2, { s: [1.12, 0.82, 1.18] });
  k.add(sph(0.023, 10, 8), c.fur2, { p: [-0.034, 0.002, -0.045] });
  k.add(sph(0.025, 10, 8), c.fur2, { p: [0, 0.004, -0.056] });
  k.add(sph(0.023, 10, 8), c.fur2, { p: [0.034, 0.002, -0.045] });
  k.add(sph(0.022, 10, 8), c.fur2, { p: [-side * 0.052, -0.004, 0] });
  // toe beans on the palm
  k.add(sph(0.024, 10, 6), BEAN, { p: [0, -0.034, 0.008], s: [1.25, 0.4, 1.05], o: 0 });
  k.add(sph(0.011, 8, 6), BEAN, { p: [-0.034, -0.019, -0.047], s: [1, 0.5, 1], o: 0 });
  k.add(sph(0.012, 8, 6), BEAN, { p: [0, -0.019, -0.058], s: [1, 0.5, 1], o: 0 });
  k.add(sph(0.011, 8, 6), BEAN, { p: [0.034, -0.019, -0.047], s: [1, 0.5, 1], o: 0 });
  // forearm, cuff, long sleeve (its far end is always off screen)
  k.add(caps(0.035, 0.15, 10), c.fur, { p: [0, 0, 0.12] });
  k.add(torus(0.046, 0.013, 6, 14), c.outfit2, { p: [0, 0, 0.19] });
  k.add(cyl(0.045, 0.056, 0.6, 12), c.outfit, { p: [0, 0, 0.49] });
  tpl = k.build('default', 1, pawHulls[side > 0 ? 0 : 1]);
  pawTemplates.set(key, tpl);
  return tpl;
}

// ---------------------------------------------------------------------------
// Muzzle flash textures (comic star / water splash)
// ---------------------------------------------------------------------------

const flashTex = new Map<string, THREE.CanvasTexture>();

function flashTexture(kind: 'star' | 'water'): THREE.CanvasTexture {
  const hit = flashTex.get(kind);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (kind === 'star') {
    const star = (rOut: number, rIn: number, n: number, rot: number): void => {
      ctx.beginPath();
      for (let i = 0; i < n * 2; i++) {
        const wob = i % 4 === 0 ? 1 : 0.86;
        const r = i % 2 === 0 ? rOut * wob : rIn;
        const a = rot + (i * Math.PI) / n;
        const x = 64 + Math.cos(a) * r;
        const y = 64 + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };
    star(58, 30, 8, 0.2);
    ctx.fillStyle = '#ffd23f';
    ctx.fill();
    ctx.strokeStyle = '#ff8a3c';
    ctx.lineWidth = 6;
    ctx.stroke();
    star(38, 19, 8, 0.2);
    ctx.fillStyle = '#fff6c4';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(64, 64, 13, 0, TAU);
    ctx.fill();
  } else {
    const drop = (x: number, y: number, r: number, a: number): void => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.7);
      ctx.quadraticCurveTo(r * 1.25, 0, 0, r);
      ctx.quadraticCurveTo(-r * 1.25, 0, 0, -r * 1.7);
      ctx.closePath();
      ctx.fillStyle = '#8fd8ff';
      ctx.fill();
      ctx.strokeStyle = '#3f8fd6';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-r * 0.25, r * 0.1, r * 0.26, 0, TAU);
      ctx.fill();
      ctx.restore();
    };
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + 0.3;
      const d = i % 2 === 0 ? 40 : 30;
      drop(64 + Math.sin(a) * d, 64 - Math.cos(a) * d, i % 2 === 0 ? 10 : 8, a + Math.PI);
    }
    ctx.fillStyle = '#d9f4ff';
    ctx.strokeStyle = '#3f8fd6';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(64, 64, 17, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }
  const t = canvasTexture(c);
  flashTex.set(kind, t);
  return t;
}

// ---------------------------------------------------------------------------
// The view model
// ---------------------------------------------------------------------------

const _e = new THREE.Euler();
const _qArm = new THREE.Quaternion();
const _q = new THREE.Quaternion();
const _qR = new THREE.Quaternion();
const _qL = new THREE.Quaternion();
const _pR = new THREE.Vector3();
const _pL = new THREE.Vector3();
const _v = new THREE.Vector3();

class ViewModel implements IViewModel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(VM_FOV, 16 / 9, 0.01, 10);

  private readonly rig = new THREE.Group();
  private readonly gun = new THREE.Group();
  private readonly gunL = new THREE.Group();
  private readonly pawR = new THREE.Group();
  private readonly pawL = new THREE.Group();
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0xe6d8c8, 1.6);
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1.9);
  private readonly starMat: THREE.SpriteMaterial;
  private readonly waterMat: THREE.SpriteMaterial;
  private readonly flash: THREE.Sprite;
  private readonly meshes = new Map<string, THREE.Object3D>();
  private readonly paws = new Map<string, THREE.Object3D>();
  private readonly halos: boolean;

  private classId: ClassId | '' = '';
  private shownId: WeaponId | '' = '';
  private shownSkin: SkinId = 'default';
  private shownKit = '';
  /** Looking through an attached sight: the gun moves to the middle. */
  private adsB = 0;
  /** Top of the shown gun (weapon-local): without a sight the eye looks just over it. */
  private gunTop = 0.13;
  /** Running with the gun down. */
  private runB = 0;
  private cfg: ViewCfg | null = null;
  private def: WeaponDef | null = null;
  private mesh: THREE.Object3D | null = null;
  private meshL: THREE.Object3D | null = null;
  private spinNode: THREE.Object3D | null = null;
  private breakNode: THREE.Object3D | null = null;
  private ammoNodes: THREE.Object3D[] | null = null;
  private animate: ((t: number) => void) | null = null;
  private flashKind: 'star' | 'water' | 'none' = 'none';

  private time = 0;
  private lower = 1;
  private kick = 0;
  private kickL = 0;
  private side = 0;
  private shots = 0;
  private fireT = 99;
  private acting = false;
  private flashT = 0;
  private danceB = 0;
  private danceT = 0;
  private wasDance = false;
  private zoomB = 0;
  private bobAmp = 0;
  private bobPhase = 0;
  private swayX = 0;
  private swayY = 0;
  private airY = 0;
  private dip = 0;
  private dipV = 0;
  private wasGround = true;
  private lastVelY = 0;

  constructor(quality: Quality) {
    this.halos = quality !== 'low';
    this.sun.position.set(-0.5, 1.2, 0.9);
    this.gun.rotation.order = 'YXZ';
    this.gunL.rotation.order = 'YXZ';
    this.rig.add(this.gun, this.gunL, this.pawR, this.pawL);
    this.scene.add(this.hemi, this.sun, this.rig);
    this.starMat = new THREE.SpriteMaterial({ map: flashTexture('star'), transparent: true, depthTest: false, depthWrite: false });
    this.waterMat = new THREE.SpriteMaterial({ map: flashTexture('water'), transparent: true, depthTest: false, depthWrite: false });
    this.flash = new THREE.Sprite(this.starMat);
    this.flash.renderOrder = 20;
    this.flash.visible = false;
    this.gun.add(this.flash);
    this.pawR.position.set(LOW_X, LOW_Y, LOW_Z);
    this.pawL.position.set(-LOW_X, LOW_Y, LOW_Z);
    this.pawR.scale.setScalar(PAW_SCALE);
    this.pawL.scale.setScalar(PAW_SCALE);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect > 0 ? aspect : 1;
    this.camera.updateProjectionMatrix();
  }

  fire(): void {
    const cfg = this.cfg;
    const mesh = this.mesh;
    if (!cfg || !mesh) return;
    this.shots++;
    this.fireT = 0;
    this.acting = ACT_S[cfg.kind] > 0;
    if (cfg.kind === 'dual' && (this.shots & 1) === 0) {
      this.kickL = 1;
      this.side = 1;
    } else {
      this.kick = 1;
      this.side = 0;
    }
    if (this.flashKind !== 'none') {
      const g = this.side === 1 ? this.gunL : this.gun;
      const f = this.flash;
      if (f.parent !== g) g.add(f);
      f.position.copy(mesh.userData.muzzle as THREE.Vector3);
      f.position.z -= 0.035;
      const mat = this.flashKind === 'water' ? this.waterMat : this.starMat;
      mat.rotation = this.shots * 2.39996;
      if (this.shownId === 'tecza') mat.color.setHSL((this.shots * 0.173) % 1, 0.95, 0.72);
      else mat.color.setHex(0xffffff);
      f.material = mat;
      this.flashT = FLASH_S;
    }
  }

  getMuzzleWorld(mainCamera: THREE.Camera, out: THREE.Vector3): THREE.Vector3 {
    const mesh = this.mesh;
    if (mesh) {
      const g = this.side === 1 && this.meshL ? this.gunL : this.gun;
      g.updateWorldMatrix(true, false);
      out.copy(mesh.userData.muzzle as THREE.Vector3).applyMatrix4(g.matrixWorld);
    } else {
      out.set(0.16, -0.14, -0.5);
    }
    // the view-model camera sits at the origin, so `out` is in view space: compensate for the
    // different field of view so the point lands on the same pixel in the main camera
    const pc = mainCamera as THREE.PerspectiveCamera;
    if (pc.isPerspectiveCamera) {
      const k = Math.tan(pc.fov * DEG * 0.5) / (Math.max(pc.zoom, 1e-3) * Math.tan(VM_FOV * DEG * 0.5));
      out.x *= k;
      out.y *= k;
    }
    if (out.z > -0.25) out.z = -0.25;
    return out.applyMatrix4(mainCamera.matrixWorld);
  }

  dispose(): void {
    for (const m of this.meshes.values()) releaseOutlines(m);
    for (const m of this.paws.values()) releaseOutlines(m);
    this.meshes.clear();
    this.paws.clear();
    this.starMat.dispose();
    this.waterMat.dispose();
    this.hemi.dispose();
    this.sun.dispose();
    this.gun.clear();
    this.gunL.clear();
    this.pawR.clear();
    this.pawL.clear();
    this.scene.clear();
    this.mesh = null;
    this.meshL = null;
    this.cfg = null;
  }

  // -------------------------------------------------------------------------

  private getPaw(classId: ClassId, side: 1 | -1): THREE.Object3D {
    const key = classId + (side > 0 ? '|R' : '|L');
    let o = this.paws.get(key);
    if (!o) {
      o = instantiate(pawTemplate(classId, side), false);
      this.paws.set(key, o);
    }
    return o;
  }

  private setClass(classId: ClassId): void {
    this.classId = classId;
    this.pawR.clear();
    this.pawL.clear();
    this.pawR.add(this.getPaw(classId, 1));
    this.pawL.add(this.getPaw(classId, -1));
  }

  private getMesh(id: WeaponId, skin: SkinId, n: number): THREE.Object3D {
    const mods = this.shownKit.split('.').slice(1);
    const key = `${id}|${skin}|${n}|${mods.join('.')}`;
    let o = this.meshes.get(key);
    if (!o) {
      o = createWeaponMesh(id, skin, { outline: 0.55, halos: this.halos, mods });
      this.meshes.set(key, o);
    }
    return o;
  }

  /** Called at the bottom of the lower / raise move. */
  private swap(id: WeaponId | '', skin: SkinId, kit: string): void {
    if (this.mesh) this.gun.remove(this.mesh);
    if (this.meshL) this.gunL.remove(this.meshL);
    this.mesh = null;
    this.meshL = null;
    this.spinNode = null;
    this.breakNode = null;
    this.ammoNodes = null;
    this.animate = null;
    this.shownId = id;
    this.shownSkin = skin;
    this.shownKit = kit;
    this.kick = 0;
    this.kickL = 0;
    this.fireT = 99;
    this.acting = false;
    this.flashT = 0;
    this.side = 0;
    const cfg = id ? CFG[id] : undefined;
    const def = id ? WEAPONS[id] : undefined;
    if (!id || !cfg || !def) {
      this.cfg = null;
      this.def = null;
      this.shownId = id;
      return;
    }
    this.cfg = cfg;
    this.def = def;
    const mesh = this.getMesh(id, skin, 0);
    this.mesh = mesh;
    this.gun.add(mesh);
    this.gun.scale.setScalar(cfg.scale);
    // a paw holding on from above needs room under the eye too
    this.gunTop = sightLine(id, kit) ?? topOf(mesh) * cfg.scale + (cfg.over ? 0.1 : 0.012);
    if (cfg.kind === 'dual') {
      this.meshL = this.getMesh(id, skin, 1);
      this.gunL.add(this.meshL);
      this.gunL.scale.setScalar(cfg.scale);
    }
    const ud = mesh.userData;
    this.spinNode = (ud.spinNode as THREE.Object3D | undefined) ?? null;
    this.breakNode = (ud.breakNode as THREE.Object3D | undefined) ?? null;
    this.ammoNodes = (ud.ammoNodes as THREE.Object3D[] | undefined) ?? null;
    this.animate = (ud.animate as ((t: number) => void) | undefined) ?? null;
    if (this.breakNode) this.breakNode.rotation.x = 0;
    if (cfg.flash <= 0 || def.silent || def.kind === 'melee' || def.kind === 'throw' || def.kind === 'mine') this.flashKind = 'none';
    else this.flashKind = def.tracer === 'water' ? 'water' : 'star';
  }

  update(dtS: number, input: ViewModelInput): void {
    const dt = clamp(dtS, 0, 0.1);
    this.time += dt;
    if (input.classId !== this.classId) this.setClass(input.classId);

    // --- weapon switch: lower the old one, swap at the bottom, raise the new one ---
    const mismatch = input.weapon !== this.shownId || (input.weapon !== '' && (input.skin !== this.shownSkin || input.kit !== this.shownKit));
    if (mismatch) {
      this.lower = Math.min(1, this.lower + dt / LOWER_S);
      if (this.lower >= 1) this.swap(input.weapon, input.skin, input.kit);
    } else if (this.shownId === '') this.lower = 1;
    else this.lower = Math.max(0, this.lower - dt / RAISE_S);

    const mesh = this.mesh;
    const def = this.def;
    const has = mesh !== null && def !== null && this.cfg !== null;
    const cfg = this.cfg ?? CFG.psik;
    const kind = cfg.kind;
    const id = this.shownId;

    // --- smoothed inputs ---
    if (input.dance67 && !this.wasDance) this.danceT = 0;
    this.wasDance = input.dance67;
    this.danceB += ((input.dance67 ? 1 : 0) - this.danceB) * damp(input.dance67 ? 15 : 10, dt);
    if (this.danceB > 0.002) this.danceT += dt;
    const db = this.danceB < 0.002 ? 0 : this.danceB;
    const wantZoom = input.zoom && input.scope;
    this.zoomB += ((wantZoom ? 1 : 0) - this.zoomB) * damp(16, dt);
    this.adsB += ((input.zoom && !input.scope && has ? 1 : 0) - this.adsB) * damp(18, dt);
    if (this.adsB < 0.002) this.adsB = 0;
    const calm = 1 - 0.8 * this.adsB;
    this.runB += ((input.sprint && has ? 1 : 0) - this.runB) * damp(13, dt);
    if (this.runB < 0.002) this.runB = 0;

    const sp = Math.min(input.speed / 6.2, 1.5);
    this.bobAmp += ((input.onGround ? sp : 0) - this.bobAmp) * damp(9, dt);
    this.bobPhase += dt * input.speed * 1.55;
    if (this.bobPhase > TAU) this.bobPhase -= TAU;

    const inv = dt > 1e-4 ? 1 / dt : 0;
    this.swayX += (clamp(-input.lookDX * inv * 0.011, -0.04, 0.04) - this.swayX) * damp(11, dt);
    this.swayY += (clamp(input.lookDY * inv * 0.011, -0.03, 0.03) - this.swayY) * damp(11, dt);

    this.airY += ((input.onGround ? 0 : clamp(-input.velY * 0.004, -0.03, 0.03)) - this.airY) * damp(10, dt);
    if (input.onGround && !this.wasGround) this.dipV -= Math.min(0.9, Math.max(0, -this.lastVelY) * 0.06);
    this.wasGround = input.onGround;
    this.lastVelY = input.velY;
    this.dipV += (-140 * this.dip - 16 * this.dipV) * dt;
    this.dip = clamp(this.dip + this.dipV * dt, -0.08, 0.08);

    this.kick *= Math.exp(-cfg.rate * dt);
    this.kickL *= Math.exp(-cfg.rate * dt);
    this.fireT += dt;

    // --- whole rig: bob (figure-eight), look sway, jump / land dip, breathing ---
    const rig = this.rig;
    const bs = Math.sin(this.bobPhase);
    rig.position.set(
      (this.swayX + bs * 0.01 * this.bobAmp) * calm,
      (this.swayY + Math.sin(this.bobPhase * 2) * 0.006 * this.bobAmp + this.airY + this.dip + Math.sin(this.time * 1.7) * 0.0025) * calm,
      0,
    );
    rig.rotation.set(this.swayY * 0.6 + this.dip * 0.8, this.swayX * 0.7, Math.sin(this.time * 1.1) * 0.005 + bs * 0.012 * this.bobAmp);

    // --- one-shot actions: melee swing, throw, place, claw flick ---
    let act = 0;
    let released = false;
    if (this.acting) {
      const u = this.fireT / ACT_S[kind];
      if (u >= 1 || ACT_S[kind] <= 0) {
        this.acting = false;
      } else if (kind === 'melee') {
        act = u < 0.22 ? -0.3 * smooth(0, 0.22, u) : u < 0.5 ? -0.3 + 1.3 * smooth(0.22, 0.5, u) : 1 - smooth(0.5, 1, u);
      } else if (kind === 'throw') {
        act = u < 0.35 ? -0.6 * smooth(0, 0.35, u) : -0.6 + 1.6 * smooth(0.35, 0.55, u);
        released = u > 0.5;
      } else if (kind === 'place') {
        act = smooth(0, 0.5, u);
        released = u > 0.5;
      } else {
        act = u < 0.3 ? smooth(0, 0.3, u) : 1 - smooth(0.3, 1, u);
      }
      if (released) {
        // the paw sinks away and comes back up with a fresh one
        const out = smooth(0.6, 1, u);
        this.lower = Math.max(this.lower, out);
        act *= 1 - out;
      }
    }

    const le = this.lower * this.lower * (3 - 2 * this.lower);
    const drop = Math.max(le, this.zoomB, db);
    let px = cfg.pos[0];
    let py = cfg.pos[1] - drop * 0.42;
    let pz = cfg.pos[2];
    let rx = cfg.rot[0] - drop * 0.28;
    let ry = cfg.rot[1];
    let rz = cfg.rot[2] + drop * 0.22;
    if (this.adsB > 0 && id) {
      const k = this.adsB;
      // two bottles part to the left and right, claws are only raised; everything else moves under the eye
      const centre = kind === 'gun';
      px += ((centre ? 0 : px * 0.62) - px) * k;
      py += ((centre ? -this.gunTop : py + 0.03) - drop * 0.42 - py) * k;
      rx += (-drop * 0.28 - rx) * k;
      ry += (0 - ry) * k;
    }
    if (this.runB > 0) {
      // gun across the chest, muzzle to the side, pumping with the steps
      const k = this.runB;
      const step = Math.sin(this.bobPhase);
      ry += 0.62 * k;
      rz += (0.28 + step * 0.05) * k;
      rx -= 0.2 * k;
      px += (step * 0.022 - 0.045) * k;
      py -= (0.05 + Math.abs(Math.cos(this.bobPhase)) * 0.022) * k;
    }

    // --- reload ---
    const p = has && input.reloading && !mismatch ? clamp(input.reloadProgress, 0, 1) : 0;
    let shake = 0;
    if (p > 0) {
      const rw = smooth(0, 0.18, p) * (1 - smooth(0.82, 1, p));
      if (kind === 'dual') {
        shake = Math.sin(p * TAU * 5) * rw;
        rx += 0.32 * rw;
        py -= 0.02 * rw;
      } else {
        rx += 0.26 * rw;
        rz += 0.4 * rw;
        px -= 0.02 * rw;
        py -= 0.035 * rw - 0.014 * bump(p, 0.74, 0.06);
      }
    }
    if (this.breakNode) this.breakNode.rotation.x = p > 0 ? -0.55 * smooth(0.08, 0.25, p) * (1 - smooth(0.78, 0.95, p)) : 0;

    // --- minigun: spin + rattle ---
    if (this.spinNode && input.spin > 0.01) {
      this.spinNode.rotation.z = (this.spinNode.rotation.z + dt * input.spin * 30) % TAU;
      px += Math.sin(this.time * 61) * 0.0012 * input.spin;
      py += Math.sin(this.time * 47) * 0.0012 * input.spin;
    }

    // paws follow recoil rigidly but swings / throws only loosely (the arm must not flip over)
    let ax = rx;
    let az = rz;
    if (act !== 0) {
      const fw = Math.max(act, 0);
      if (kind === 'melee') {
        rx -= 1.3 * act;
        rz += 0.5 * fw;
        px -= 0.16 * fw;
        py -= 0.07 * fw;
        pz -= 0.14 * fw;
      } else if (kind === 'throw') {
        rx -= 0.9 * act;
        pz -= 0.2 * act;
        py += 0.05 * Math.max(-act, 0) - 0.03 * fw;
      } else if (kind === 'place') {
        rx -= 0.3 * act;
        py -= 0.09 * act;
        pz -= 0.12 * act;
      } else {
        rx -= 0.6 * act;
        pz -= 0.1 * act;
        py += 0.02 * act;
      }
      ax += (rx - ax) * 0.3;
      az += (rz - az) * 0.3;
    }

    const kr = this.kick;
    const kl = this.kickL;
    const rollSign = (this.shots & 1) === 0 ? 1 : -1;
    const gun = this.gun;
    gun.position.set(px, py + kr * cfg.kb * 0.25 + shake * 0.022, pz + kr * cfg.kb);
    gun.rotation.set(rx + kr * cfg.ku, ry, rz + kr * cfg.ku * 0.3 * rollSign + shake * 0.22);
    gun.updateMatrix();
    _qArm.setFromEuler(_e.set(ax + kr * cfg.ku, ry, az + kr * cfg.ku * 0.3 * rollSign + shake * 0.22, 'YXZ'));

    // --- right paw ---
    if (has) {
      _pR.set(cfg.grip[0], cfg.grip[1], cfg.grip[2]).applyMatrix4(gun.matrix);
      _qR.multiplyQuaternions(_qArm, Q_GRIP_R);
    } else {
      _pR.set(LOW_X, LOW_Y, LOW_Z);
      _qR.copy(Q_GRIP_R);
    }

    // --- left paw (second bottle, off-hand support, reload gestures) ---
    const gunL = this.gunL;
    if (has && this.meshL) {
      gunL.position.set(-px, py + kl * cfg.kb * 0.25 - shake * 0.022, pz + kl * cfg.kb);
      gunL.rotation.set(rx + kl * cfg.ku, -ry, -rz - shake * 0.22);
      gunL.updateMatrix();
      _pL.set(-cfg.grip[0], cfg.grip[1], cfg.grip[2]).applyMatrix4(gunL.matrix);
      _qL.multiplyQuaternions(gunL.quaternion, Q_GRIP_L);
    } else {
      if (has && cfg.left) {
        _pL.set(cfg.left[0], cfg.left[1], cfg.left[2]).applyMatrix4(gun.matrix);
        _qL.multiplyQuaternions(gun.quaternion, cfg.over ? Q_OVER_L : Q_UNDER_L);
      } else {
        _pL.set(-LOW_X, LOW_Y, LOW_Z);
        _qL.copy(Q_GRIP_L);
      }
      if (p > 0 && kind === 'gun') {
        let a: number;
        let pull = 0;
        if (id === 'kapciomiot') {
          // stuff one slipper into each barrel
          a = Math.max(bump(p, 0.42, 0.13), bump(p, 0.62, 0.13));
        } else {
          // grab the magazine, pull it out of view, bring a new one, slap it in
          a = smooth(0.08, 0.26, p) * (1 - smooth(0.8, 0.96, p));
          pull = bump(p, 0.5, 0.22);
        }
        _v.set(cfg.mag[0], cfg.mag[1], cfg.mag[2]).applyMatrix4(gun.matrix);
        _q.multiplyQuaternions(gun.quaternion, Q_UNDER_L);
        _pL.lerp(_v, a);
        _qL.slerp(_q, a);
        _pL.y -= pull * 0.2;
      }
    }

    // --- THE 67 DANCE: both paws up, palms up, bobbing in opposition ---
    if (db > 0) {
      const ph = this.danceT * TAU * DANCE_HZ;
      const s = Math.sin(ph);
      const sh = Math.sin(ph * 0.5) * 0.012;
      _v.set(0.17 + sh, -0.085 + 0.055 * s, -0.5);
      _q.setFromEuler(_e.set(0.52 - 0.09 * s, 0.05, Math.PI + 0.12, 'YXZ'));
      _pR.lerp(_v, db);
      _qR.slerp(_q, db);
      _v.set(-0.17 + sh, -0.085 - 0.055 * s, -0.5);
      _q.setFromEuler(_e.set(0.52 + 0.09 * s, -0.05, Math.PI - 0.12, 'YXZ'));
      _pL.lerp(_v, db);
      _qL.slerp(_q, db);
    }
    this.pawR.position.copy(_pR);
    this.pawR.quaternion.copy(_qR);
    this.pawL.position.copy(_pL);
    this.pawL.quaternion.copy(_qL);

    // --- ammo dependent details ---
    const nodes = this.ammoNodes;
    if (nodes) {
      const n = nodes.length;
      for (let i = 0; i < n; i++) {
        let vis: boolean;
        if (id === 'kapciomiot') vis = p > 0 ? p > 0.42 + i * 0.2 : input.switching || input.ammo > i;
        else vis = input.switching || input.ammo >= n || i < input.ammo;
        nodes[i].visible = vis;
      }
    }
    const empty = (kind === 'throw' || kind === 'place') && !input.switching && !mismatch && input.ammo <= 0;

    // --- visibility, skins, flash ---
    rig.visible = this.zoomB < 0.97;
    const show = has && db < 0.97 && !released && !empty;
    gun.visible = show;
    gunL.visible = show && this.meshL !== null;
    if (this.animate) this.animate(this.time);
    const f = this.flash;
    if (this.flashT > 0) {
      this.flashT -= dt;
      const k = 1 - Math.max(this.flashT, 0) / FLASH_S;
      f.visible = this.flashT > 0;
      f.scale.setScalar(cfg.flash * (0.7 + 0.65 * k));
    } else if (f.visible) f.visible = false;
  }
}

export function createViewModel(quality: Quality): IViewModel {
  return new ViewModel(quality);
}
