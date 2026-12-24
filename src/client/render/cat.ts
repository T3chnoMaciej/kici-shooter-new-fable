/**
 * Kici-Shooter 67 - the cats: model assembly + the whole procedural animation system.
 *
 * A cat = one skinned body mesh (merged geometry from cat-build.ts, vertex colours) + its ink hull
 * (same geometry, same skeleton) + a face patch whose canvas atlas holds the expressions.
 * Limbs are driven by a tiny analytic two-bone IK: every state (idle, run, aim, SIX SEVEN, emotes,
 * death) only produces paw / foot targets, and states are blended by lerping those targets, so nothing pops.
 *
 * Model space: origin = feet, +Y up, the cat faces -Z, its right paw is at +X.
 */
import * as THREE from 'three';
import type { ClassId, Cosmetics, EmoteId, WeaponId } from '../../shared/types';
import { PW } from '../../shared/types';
import { CLASSES } from '../../shared/defs';
import type { CatAnimInput, ICatModel, Quality } from '../contracts';
import { INK, PALETTE, addBoxOutline, canvasTexture, getOutlinesEnabled, toonMaterial } from './toon';
import { ANKLE_H, ARM_L1, B, BONE_COUNT, BONE_PARENT, HEAD, HIP_Y, LEG_L1, LEG_L2, NECK_Y, getCatGeometry, getRig, headNormal, headPoint, type Rig } from './cat-build';
import { CatGeoBuilder, luma, trs } from './cat-geo';
import { createWeaponMesh } from './weapons';

export const DEFAULT_ANIM: CatAnimInput = {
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
};

const TAU = Math.PI * 2;
const IDENTITY = new THREE.Matrix4();
const DOWN = new THREE.Vector3(0, -1, 0);
const XAXIS = new THREE.Vector3(1, 0, 0);
/** Shoulder to paw centre along the forearm. */
const FORE_LEN = 0.185;
const OUTLINE_T = 0.016;
const BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 2.1);

const TWO_HANDED: ReadonlySet<string> = new Set<WeaponId>(['miauk47', 'klebkomiot', 'laser', 'rybomiot', 'kapciomiot', 'tecza']);
/** How far the paws hang out to the side (clears skirts and bellies) and how far the chest sticks out. */
const HANG: Record<string, number> = { dress: 0.12, overalls: 0.14, hoodie: 0.07, suit: 0.07, raincoat: 0.11, ninja: 0.06, apron: 0.12 };
const FRONT: Record<string, number> = { dress: 0.18, overalls: 0.25, hoodie: 0.18, suit: 0.17, raincoat: 0.19, ninja: 0.17, apron: 0.19 };

/** Robot emote key poses: right paw (x beyond the shoulder, y above it, z), left paw, head yaw, chest yaw. */
const ROBOT: readonly (readonly number[])[] = [
  [0.17, 0.2, -0.03, 0.02, -0.15, -0.3, 0.45, 0.2],
  [0.02, 0, -0.33, 0.17, 0.2, -0.03, -0.45, -0.2],
  [0.4, 0, 0, 0.02, 0, -0.32, 0, 0.25],
  [0.02, 0, -0.4, 0.02, 0, -0.4, 0, -0.25],
];
const TAIL_RX: readonly number[] = [-0.55, -0.5, -0.35, 0.45];

// ---------------------------------------------------------------------------
// Face atlas (one 512 x 512 canvas per class: 2 x 4 expression cells)
// ---------------------------------------------------------------------------

const EX = { neutral: 0, blink: 1, happy: 2, hit: 3, dead: 4, angry: 5, scared: 6, deadpan: 7 } as const;
const FACE_W = 256;
const FACE_H = 128;
const FACE_AZ = 50;
const FACE_EL0 = -30;
const FACE_EL1 = 26;

function css(c: number): string {
  return '#' + c.toString(16).padStart(6, '0');
}
function ell(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string | null, stroke: string | null = null, lw = 3): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = lw;
    g.stroke();
  }
}
function seg(g: CanvasRenderingContext2D, pts: number[], color: string, lw: number): void {
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.stroke();
}
function arc(g: CanvasRenderingContext2D, x: number, y: number, r: number, a0: number, a1: number, color: string, lw: number): void {
  g.beginPath();
  g.arc(x, y, r, a0 * Math.PI, a1 * Math.PI);
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.stroke();
}

function drawFace(g: CanvasRenderingContext2D, classId: ClassId, e: number): void {
  const c = CLASSES[classId].colors;
  const ninja = classId === 'cien';
  const skin = ninja ? c.fur2 : c.fur;
  const dark = luma(skin) < 0.38;
  const ink = css(INK);
  const line = ninja ? css(c.eye) : dark ? '#f2ede2' : ink;
  const cx = FACE_W / 2;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (ninja) {
    // the eye slit of the mask
    g.fillStyle = css(c.fur2);
    g.fillRect(50, 29, 156, 46);
    ell(g, 50, 52, 23, 23, css(c.fur2));
    ell(g, 206, 52, 23, 23, css(c.fur2));
  } else {
    const fur2 = css(c.fur2);
    ell(g, cx - 17, 90, 25, 20, fur2);
    ell(g, cx + 17, 90, 25, 20, fur2);
    ell(g, cx, 80, 21, 16, fur2);
    ell(g, cx - 88, 82, 15, 9, 'rgba(255,118,150,0.5)');
    ell(g, cx + 88, 82, 15, 9, 'rgba(255,118,150,0.5)');
  }
  const wide = classId === 'zmyk' || e === EX.scared;
  const colored = luma(c.eye) > 0.2;
  for (const s of [-1, 1]) {
    const x = cx + s * 59;
    const y = 51;
    if (e === EX.blink) arc(g, x, y - 5, 12, 0.15, 0.85, line, 5);
    else if (e === EX.happy) arc(g, x, y + 9, 13, 1.15, 1.85, line, 6);
    else if (e === EX.hit) seg(g, [x + s * 10, y - 10, x - s * 8, y, x + s * 10, y + 10], line, 6);
    else if (e === EX.dead) {
      seg(g, [x - 10, y - 10, x + 10, y + 10], line, 6);
      seg(g, [x + 10, y - 10, x - 10, y + 10], line, 6);
    } else {
      const rx = wide ? 17 : 13;
      const ry = wide ? 18 : 16;
      if (wide || dark || colored) {
        ell(g, x, y, rx, ry, ninja ? css(c.eye) : '#fffdf5', dark ? null : ink, 3);
        if (colored && !ninja) ell(g, x, y + 1, rx * 0.74, ry * 0.76, css(c.eye));
        if (ninja) ell(g, x, y + 1, wide ? 3 : 4, 11, ink);
        else ell(g, x, y + 1, wide ? 6 : colored ? 6 : 8.5, wide ? 7 : colored ? 8.5 : 11.5, ink);
      } else ell(g, x, y, 11, 14, ink);
      ell(g, x - 4, y - 6, wide ? 2.6 : 3.6, wide ? 2.6 : 3.6, '#ffffff');
      if (e === EX.angry) seg(g, [x + s * 15, y - 27, x - s * 13, y - 16], line, 6);
      else if (e === EX.scared) seg(g, [x + s * 14, y - 26, x - s * 10, y - 32], line, 4.5);
      else if (e === EX.deadpan) {
        // half-closed lid: erase the top of the eye so the head colour shows through
        g.globalCompositeOperation = 'destination-out';
        g.fillStyle = '#000';
        g.fillRect(x - rx - 4, y - ry - 4, rx * 2 + 8, ry + 2);
        g.globalCompositeOperation = 'source-over';
        seg(g, [x - rx - 1, y - 2, x + rx + 1, y - 2], line, 4.5);
      }
    }
  }
  if (ninja) return;
  const my = classId === 'wasik' ? 94 : 89;
  if (e === EX.happy) {
    g.beginPath();
    g.moveTo(cx - 15, my - 3);
    g.lineTo(cx + 15, my - 3);
    g.arc(cx, my - 3, 15, 0, Math.PI);
    g.closePath();
    g.fillStyle = '#8a2f45';
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = 3.5;
    g.stroke();
    ell(g, cx, my + 7, 8, 4.5, '#ff8fa8');
  } else if (e === EX.hit || e === EX.scared) {
    ell(g, cx, my + 3, e === EX.hit ? 6 : 7, e === EX.hit ? 7 : 9, '#8a2f45', ink, 3);
  } else if (e === EX.dead) {
    ell(g, cx + 6, my + 9, 6, 9, '#ff8fa8', ink, 2.5);
    seg(g, [cx + 6, my + 5, cx + 6, my + 12], '#d9607e', 2);
    seg(g, [cx - 12, my + 1, cx + 12, my + 1], ink, 4);
  } else if (e === EX.angry) {
    arc(g, cx, my + 12, 12, 1.22, 1.78, ink, 4);
  } else if (e === EX.deadpan) {
    seg(g, [cx - 10, my + 2, cx + 10, my + 2], ink, 4);
  } else {
    seg(g, [cx, 84, cx, my - 2], ink, 3.5);
    arc(g, cx - 8, my - 2, 8, 0.05, 0.95, ink, 4);
    arc(g, cx + 8, my - 2, 8, 0.05, 0.95, ink, 4);
  }
}

const faceAtlas = new Map<ClassId, THREE.CanvasTexture>();
function getFaceAtlas(classId: ClassId): THREE.CanvasTexture {
  let tex = faceAtlas.get(classId);
  if (tex) return tex;
  const cv = document.createElement('canvas');
  cv.width = FACE_W * 2;
  cv.height = FACE_H * 4;
  const g = cv.getContext('2d')!;
  for (let e = 0; e < 8; e++) {
    g.save();
    g.translate((e % 2) * FACE_W, (e >> 1) * FACE_H);
    g.beginPath();
    g.rect(0, 0, FACE_W, FACE_H);
    g.clip();
    drawFace(g, classId, e);
    g.restore();
  }
  tex = canvasTexture(cv);
  faceAtlas.set(classId, tex);
  return tex;
}

let faceGeo: THREE.BufferGeometry | null = null;
/** Patch on the front of the head ellipsoid, in head-bone space. */
function getFaceGeometry(): THREE.BufferGeometry {
  if (faceGeo) return faceGeo;
  const na = 12;
  const ne = 8;
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let j = 0; j <= ne; j++) {
    for (let i = 0; i <= na; i++) {
      const az = -FACE_AZ + (2 * FACE_AZ * i) / na;
      const el = FACE_EL0 + ((FACE_EL1 - FACE_EL0) * j) / ne;
      headPoint(az, el, 1.014, p);
      headNormal(az, el, n);
      pos.push(p.x, p.y - NECK_Y, p.z);
      nrm.push(n.x, n.y, n.z);
      uv.push(1 - i / na, j / ne);
    }
  }
  for (let j = 0; j < ne; j++) {
    for (let i = 0; i < na; i++) {
      const a = j * (na + 1) + i;
      const up = a + na + 1;
      idx.push(a, up, a + 1, a + 1, up, up + 1);
    }
  }
  faceGeo = new THREE.BufferGeometry();
  faceGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  faceGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  faceGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  faceGeo.setIndex(idx);
  return faceGeo;
}

// ---------------------------------------------------------------------------
// Ink hull for the skinned body (welded normals + per-vertex thickness from cat-geo)
// ---------------------------------------------------------------------------

function makeHullMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uColor: { value: new THREE.Color(INK) }, uThickness: { value: OUTLINE_T }, uOpacity: { value: 1 } },
    ]),
    vertexShader: /* glsl */ `
      attribute vec3 aOutN;
      attribute float aOutT;
      uniform float uThickness;
      #include <common>
      #include <skinning_pars_vertex>
      #include <fog_pars_vertex>
      void main() {
        #include <skinbase_vertex>
        vec3 objectNormal = aOutN;
        #include <skinnormal_vertex>
        vec3 transformed = position;
        #include <skinning_vertex>
        transformed += normalize(objectNormal) * uThickness * aOutT;
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(uColor, uOpacity);
        #include <fog_fragment>
      }`,
    side: THREE.BackSide,
    fog: true,
  });
}

// ---------------------------------------------------------------------------
// Shared props: dizzy stars, the cardboard box disguise
// ---------------------------------------------------------------------------

let starsGeo: THREE.BufferGeometry | null = null;
function getStarsGeometry(): THREE.BufferGeometry {
  if (starsGeo) return starsGeo;
  const b = new CatGeoBuilder();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    b.add(new THREE.OctahedronGeometry(1, 0), trs(Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25, 0, a, 0.3, 0.055, 0.085, 0.055), { color: i === 1 ? 0xffffff : 0xffd23f, bone: 0 });
    const a2 = a + TAU / 6;
    b.add(new THREE.OctahedronGeometry(1, 0), trs(Math.cos(a2) * 0.2, 0.05, Math.sin(a2) * 0.2, 0, a2, 0, 0.026, 0.04, 0.026), { color: 0xff7eb6, bone: 0 });
  }
  starsGeo = b.build(false);
  return starsGeo;
}

interface BoxKit {
  box: THREE.BufferGeometry;
  mat: THREE.MeshToonMaterial;
  holes: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  foot: THREE.BufferGeometry;
}
let boxKit: BoxKit | null = null;
function getBoxKit(): BoxKit {
  if (boxKit) return boxKit;
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const g = cv.getContext('2d')!;
  g.fillStyle = css(PALETTE.cardboard);
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(120,85,40,0.17)';
  g.lineWidth = 2;
  for (let y = 7; y < 256; y += 12) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(256, y);
    g.stroke();
  }
  g.strokeStyle = 'rgba(110,75,35,0.5)';
  g.lineWidth = 10;
  g.strokeRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(238,218,170,0.92)';
  g.fillRect(106, 0, 44, 62);
  g.save();
  g.translate(140, 186);
  g.rotate(-0.13);
  g.strokeStyle = '#c8322e';
  g.fillStyle = '#c8322e';
  g.lineWidth = 5;
  g.strokeRect(-82, -28, 164, 56);
  g.font = '900 38px "Trebuchet MS", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('KRUCHE', 0, 2);
  g.restore();
  // "this side up" arrows
  g.fillStyle = 'rgba(42,34,51,0.7)';
  for (const x of [34, 222]) {
    g.beginPath();
    g.moveTo(x, 70);
    g.lineTo(x + 14, 90);
    g.lineTo(x + 5, 90);
    g.lineTo(x + 5, 116);
    g.lineTo(x - 5, 116);
    g.lineTo(x - 5, 90);
    g.lineTo(x - 14, 90);
    g.closePath();
    g.fill();
  }
  const holes = new CatGeoBuilder();
  const eyes = new CatGeoBuilder();
  for (const s of [1, -1]) {
    holes.add(new THREE.CircleGeometry(1, 14), trs(s * 0.15, 0.14, -0.454, 0, Math.PI, 0, 0.085, 0.07, 1), { color: INK, bone: 0 });
    eyes.add(new THREE.CircleGeometry(1, 12), trs(s * 0.15, 0.13, -0.459, 0, Math.PI, 0, 0.052, 0.046, 1), { color: 0xf6d743, bone: 0 });
    eyes.add(new THREE.CircleGeometry(1, 8), trs(s * 0.15, 0.13, -0.464, 0, Math.PI, 0, 0.014, 0.04, 1), { color: INK, bone: 0 });
  }
  boxKit = {
    box: new THREE.BoxGeometry(0.9, 0.9, 0.9),
    mat: toonMaterial(0xffffff, { map: canvasTexture(cv) }),
    holes: holes.build(false),
    eyes: eyes.build(false),
    foot: new THREE.SphereGeometry(0.085, 8, 6),
  };
  return boxKit;
}

// ---------------------------------------------------------------------------
// Two-bone IK (rest direction of both bones: -Y), solved in the parent's space
// ---------------------------------------------------------------------------

const _d = new THREE.Vector3();
const _pl = new THREE.Vector3();
const _u = new THREE.Vector3();
const _f = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qh = new THREE.Quaternion();
const _qg = new THREE.Quaternion();
const _eu = new THREE.Euler();
const _v = new THREE.Vector3();
const _hr = new THREE.Vector3();
const _hl = new THREE.Vector3();
const _fr = new THREE.Vector3();
const _fl = new THREE.Vector3();
const _gp = new THREE.Vector3();
const _col = new THREE.Color();

function solveLimb(upper: THREE.Object3D, lower: THREE.Object3D, sx: number, sy: number, sz: number, t: THREE.Vector3, px: number, py: number, pz: number, l1: number, l2: number): void {
  _d.set(t.x - sx, t.y - sy, t.z - sz);
  let dist = _d.length();
  if (dist < 1e-4) {
    _d.set(0, -1, 0);
    dist = 1e-4;
  } else _d.multiplyScalar(1 / dist);
  const dc = Math.min(Math.max(dist, Math.abs(l1 - l2) + 0.012), l1 + l2 - 0.002);
  const cosA = Math.min(1, Math.max(-1, (l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc)));
  const sinA = Math.sqrt(1 - cosA * cosA);
  _pl.set(px, py, pz);
  _pl.addScaledVector(_d, -_pl.dot(_d));
  if (_pl.lengthSq() < 1e-6) _pl.set(_d.y, -_d.x, 0.001);
  _pl.normalize();
  _u.copy(_d).multiplyScalar(cosA).addScaledVector(_pl, sinA);
  _f.copy(_d).multiplyScalar(dc).addScaledVector(_u, -l1).normalize();
  upper.quaternion.setFromUnitVectors(DOWN, _u);
  _q.setFromUnitVectors(_u, _f);
  lower.quaternion.copy(upper.quaternion).invert().multiply(_q).multiply(upper.quaternion);
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const mixAt = (p0: readonly number[], p1: readonly number[], i: number, e: number): number => p0[i] + (p1[i] - p0[i]) * e;
let seedCounter = 1;

// ---------------------------------------------------------------------------
// The cat
// ---------------------------------------------------------------------------

class Cat implements ICatModel {
  readonly root = new THREE.Group();
  private pivot = new THREE.Group();
  private bones: THREE.Bone[] = [];
  private skeleton: THREE.Skeleton;
  private body: THREE.SkinnedMesh;
  private hull: THREE.SkinnedMesh;
  private face: THREE.Mesh;
  private bodyMat: THREE.MeshToonMaterial;
  private hullMat: THREE.ShaderMaterial;
  private faceMat: THREE.MeshToonMaterial;
  private faceTex: THREE.Texture;
  private gun = new THREE.Group();
  private gunL = new THREE.Group();
  private weaponObjs = new Map<string, THREE.Object3D[]>();
  private curWeapon: WeaponId | '' = '';
  private curObjs: THREE.Object3D[] = [];
  private fireSide = 0;
  private stars: THREE.Mesh | null = null;
  private boxGroup: THREE.Group | null = null;
  private boxEyes: THREE.Mesh | null = null;
  private boxFeet: THREE.Mesh[] = [];

  private classId: ClassId;
  private cos: Cosmetics;
  private quality: Quality;
  private rig: Rig;
  private baseScale = 1;
  private hang = 0.07;
  private front = 0.17;

  private time = 0;
  private seed: number;
  private visible = true;
  private opacity = 1;
  private expr = -1;
  private flash = 0;
  private rainbowOn = false;

  private moveW = 0;
  private runW = 0;
  private airW = 0;
  private crouchW = 0;
  private aimW = 0;
  private twoW = 0;
  private dualW = 0;
  private danceW = 0;
  private emoteW = 0;
  private emoteId: EmoteId | '' = '';
  private boxW = 0;
  private chonkW = 0;
  private zoomW = 0;
  private reloadW = 0;
  private zoomiesW = 0;
  private tuck = 1;
  private dirX = 0;
  private dirZ = -1;
  private phase = 0;
  private spin = 0;
  private pitchS = 0;
  private fireK = 0;
  private hitK = 0;
  private landK = 0;
  private angryT = 0;
  private wasGround = true;
  private lastVelY = 0;
  private blinkT = 1.5;
  private earT = 2;
  private earSide = 0;
  private dead = false;
  private deadT = 0;
  private deathYaw = 0;
  private deathX = 0;
  private deathZ = 1;

  constructor(classId: ClassId, cosmetics: Cosmetics, quality: Quality) {
    this.classId = classId;
    this.cos = { hat: cosmetics.hat, skin: cosmetics.skin, title: cosmetics.title };
    this.quality = quality;
    this.rig = getRig(classId);
    this.seed = (seedCounter++ * 2654435761) >>> 0;
    this.root.name = 'cat';
    this.pivot.rotation.order = 'YXZ';
    this.root.add(this.pivot);
    for (let i = 0; i < BONE_COUNT; i++) {
      const b = new THREE.Bone();
      b.position.copy(this.rig.local[i]);
      this.bones.push(b);
    }
    for (let i = 0; i < BONE_COUNT; i++) {
      const p = BONE_PARENT[i];
      if (p >= 0) this.bones[p].add(this.bones[i]);
    }
    this.pivot.add(this.bones[B.hips]);
    this.skeleton = new THREE.Skeleton(this.bones, this.rig.inverses);

    const geo = getCatGeometry(classId, this.cos.hat, quality);
    this.bodyMat = toonMaterial(0xffffff, { vertexColors: true, unique: true });
    this.body = new THREE.SkinnedMesh(geo, this.bodyMat);
    this.body.bind(this.skeleton, IDENTITY);
    this.body.boundingSphere = BOUNDS;
    this.body.castShadow = quality !== 'low';
    this.hullMat = makeHullMaterial();
    this.hull = new THREE.SkinnedMesh(geo, this.hullMat);
    this.hull.name = 'outline';
    this.hull.bind(this.skeleton, IDENTITY);
    this.hull.boundingSphere = BOUNDS;
    this.hull.raycast = () => {};
    this.pivot.add(this.body, this.hull);

    this.faceTex = this.cloneFaceTexture();
    this.faceMat = toonMaterial(0xffffff, { map: this.faceTex, transparent: true, unique: true });
    this.faceMat.depthWrite = false;
    this.faceMat.polygonOffset = true;
    this.faceMat.polygonOffsetFactor = -1;
    this.faceMat.polygonOffsetUnits = -4;
    this.face = new THREE.Mesh(getFaceGeometry(), this.faceMat);
    this.face.raycast = () => {};
    this.bones[B.head].add(this.face);

    this.gun.rotation.order = 'YXZ';
    this.gunL.rotation.order = 'YXZ';
    this.bones[B.chest].add(this.gun, this.gunL);
    this.applyClassParams();
    this.update(0, DEFAULT_ANIM);
  }

  private cloneFaceTexture(): THREE.Texture {
    const tex = getFaceAtlas(this.classId).clone();
    tex.repeat.set(0.5, 0.25);
    tex.needsUpdate = true;
    this.expr = -1;
    return tex;
  }

  private applyClassParams(): void {
    const def = CLASSES[this.classId];
    this.baseScale = def.scale;
    this.hang = HANG[def.outfit] ?? 0.08;
    this.front = FRONT[def.outfit] ?? 0.18;
  }

  private rand(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private setExpr(e: number): void {
    if (e === this.expr) return;
    this.expr = e;
    this.faceTex.offset.set((e % 2) * 0.5, 1 - ((e >> 1) + 1) * 0.25);
  }

  // -------------------------------------------------------------------------
  // weapons
  // -------------------------------------------------------------------------

  private makeWeapon(id: WeaponId): THREE.Object3D {
    try {
      const o = createWeaponMesh(id, this.cos.skin);
      if (o) return o;
    } catch {
      // the weapons module may be unavailable in a harness: fall through to a tiny stand-in
    }
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.3), toonMaterial(0x8a8f99));
    m.position.z = -0.12;
    g.add(m);
    g.userData.muzzle = new THREE.Vector3(0, 0, -0.28);
    return g;
  }

  private setWeapon(id: WeaponId | ''): void {
    if (id === this.curWeapon) return;
    for (const o of this.curObjs) o.visible = false;
    this.curWeapon = id;
    this.curObjs = [];
    if (id === '') return;
    let arr = this.weaponObjs.get(id);
    if (!arr) {
      arr = [this.makeWeapon(id)];
      this.gun.add(arr[0]);
      if (id === 'psikacze') {
        const o2 = this.makeWeapon(id);
        this.gunL.add(o2);
        arr.push(o2);
      }
      this.weaponObjs.set(id, arr);
    }
    for (const o of arr) o.visible = true;
    this.curObjs = arr;
  }

  private dropWeapons(): void {
    for (const arr of this.weaponObjs.values()) for (const o of arr) o.removeFromParent();
    this.weaponObjs.clear();
    this.curWeapon = '';
    this.curObjs = [];
  }

  // -------------------------------------------------------------------------
  // lazily created props
  // -------------------------------------------------------------------------

  private ensureStars(): THREE.Mesh {
    if (!this.stars) {
      this.stars = new THREE.Mesh(getStarsGeometry(), toonMaterial(0xffffff, { vertexColors: true, emissive: 0x554422 }));
      this.stars.raycast = () => {};
      this.root.add(this.stars);
    }
    return this.stars;
  }

  private ensureBox(): THREE.Group {
    if (this.boxGroup) return this.boxGroup;
    const kit = getBoxKit();
    const grp = new THREE.Group();
    const box = new THREE.Mesh(kit.box, kit.mat);
    box.castShadow = this.quality !== 'low';
    addBoxOutline(box, 0.02);
    const vc = toonMaterial(0xffffff, { vertexColors: true });
    const holes = new THREE.Mesh(kit.holes, vc);
    this.boxEyes = new THREE.Mesh(kit.eyes, vc);
    box.add(holes, this.boxEyes);
    box.name = 'box';
    grp.add(box);
    const footMat = toonMaterial(CLASSES[this.classId].colors.fur2);
    for (const s of [1, -1]) {
      const f = new THREE.Mesh(kit.foot, footMat);
      f.scale.set(1, 0.62, 1.45);
      f.position.set(s * 0.2, 0.05, 0);
      grp.add(f);
      this.boxFeet.push(f);
    }
    grp.visible = false;
    this.root.add(grp);
    this.boxGroup = grp;
    return grp;
  }

  private updateBox(dt: number, inp: CatAnimInput): void {
    const grp = this.ensureBox();
    const box = grp.children[0];
    const m = this.moveW;
    const sn = Math.sin(this.phase * 1.4);
    const pop = 0.6 + 0.4 * clamp01((this.boxW - 0.5) * 2);
    grp.scale.setScalar(pop);
    box.position.set(0, 0.45 + m * (0.07 + 0.012 * Math.abs(sn)), 0);
    box.rotation.set(0, 0, m * 0.045 * sn);
    if (this.boxEyes) {
      const open = clamp01(m * 1.6);
      this.boxEyes.visible = open > 0.03;
      this.boxEyes.scale.set(1, open, 1);
      this.boxEyes.position.y = 0.13 * (1 - open);
    }
    for (let i = 0; i < this.boxFeet.length; i++) {
      const f = this.boxFeet[i];
      const s = i === 0 ? 1 : -1;
      f.visible = m > 0.05;
      f.position.set(s * 0.2 + this.dirX * 0.12 * m * sn * s, 0.05 + 0.03 * m * Math.max(0, sn * s), this.dirZ * 0.14 * m * sn * s);
    }
    void dt;
    void inp;
  }

  // -------------------------------------------------------------------------
  // ICatModel
  // -------------------------------------------------------------------------

  update(dtS: number, inp: CatAnimInput): void {
    const dt = Math.min(Math.max(dtS, 0), 0.1);
    this.time += dt;
    const t = this.time;
    if (!inp.alive && !this.dead) this.die(0, 0);
    const dead = this.dead;
    const k8 = 1 - Math.exp(-8 * dt);
    const k12 = 1 - Math.exp(-12 * dt);
    const k18 = 1 - Math.exp(-18 * dt);

    // one-shots
    this.fireK *= Math.exp(-11 * dt);
    this.hitK *= Math.exp(-6 * dt);
    this.landK *= Math.exp(-8 * dt);
    this.angryT -= dt;
    if (inp.onGround && !this.wasGround) this.landK = Math.min(1, Math.max(0.35, -this.lastVelY / 9));
    this.wasGround = inp.onGround;
    this.lastVelY = inp.velY;

    // state weights
    const sp = dead ? 0 : inp.speed;
    const pw = inp.pw;
    this.moveW += (clamp01(sp / 1.5) - this.moveW) * k12;
    this.runW += (clamp01((sp - 2.2) / 2.6) - this.runW) * k8;
    this.airW += ((inp.onGround || dead ? 0 : 1) - this.airW) * k12;
    this.crouchW += ((inp.crouch && !dead ? 1 : 0) - this.crouchW) * k12;
    this.tuck += ((inp.velY > 0 ? 1 : 0.45) - this.tuck) * k8;
    this.chonkW += (((pw & PW.CHONK) !== 0 ? 1 : 0) - this.chonkW) * (1 - Math.exp(-5 * dt));
    this.zoomiesW += (((pw & PW.ZOOMIES) !== 0 ? 1 : 0) - this.zoomiesW) * k8;
    const boxed = inp.boxed && !dead;
    this.boxW += ((boxed ? 1 : 0) - this.boxW) * k18;
    if (sp > 0.2) {
      this.dirX += (-Math.sin(inp.moveAngle) - this.dirX) * k12;
      this.dirZ += (-Math.cos(inp.moveAngle) - this.dirZ) * k12;
    }
    this.phase += dt * TAU * (sp > 0.15 ? 1.7 + sp * 0.33 : 0);
    this.pitchS += (inp.pitch - this.pitchS) * k18;

    const wantE: EmoteId | '' = dead || boxed ? '' : inp.emote;
    if (wantE !== '' && (this.emoteId === wantE || this.emoteW < 0.03)) {
      this.emoteId = wantE;
      this.emoteW += (1 - this.emoteW) * k12;
    } else {
      this.emoteW += (0 - this.emoteW) * k18;
      if (this.emoteW < 0.002) this.emoteW = 0;
    }
    const eId = this.emoteId;
    this.danceW += ((inp.dance67 && !dead ? 1 : 0) - this.danceW) * k12;
    const fullDance = eId === 'sixseven' ? this.emoteW : 0;
    const wD = Math.max(this.danceW, fullDance);
    const wEm = eId === 'sixseven' ? 0 : this.emoteW;

    const wid = inp.weapon;
    this.setWeapon(wid);
    const armed = wid !== '' && !dead;
    this.aimW += ((armed ? 1 : 0) - this.aimW) * k12;
    this.twoW += ((armed && TWO_HANDED.has(wid) ? 1 : 0) - this.twoW) * k12;
    this.dualW += ((armed && wid === 'psikacze' ? 1 : 0) - this.dualW) * k12;
    this.zoomW += ((inp.zoom && armed ? 1 : 0) - this.zoomW) * k12;
    this.reloadW += ((inp.reloading && armed ? 1 : 0) - this.reloadW) * k12;

    if (eId === 'oiia' && wEm > 0.01) this.spin += dt * 15 * wEm;
    else if (this.spin !== 0) {
      this.spin = ((((this.spin + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
      this.spin *= Math.exp(-10 * dt);
      if (Math.abs(this.spin) < 0.002) this.spin = 0;
    }

    // blinking + ear twitches
    this.blinkT -= dt;
    if (this.blinkT < -0.13) this.blinkT = 2 + this.rand() * 3;
    this.earT -= dt;
    if (this.earT < -0.3) {
      this.earT = 1.5 + this.rand() * 3;
      this.earSide = this.rand() < 0.5 ? 0 : 1;
    }

    this.pivot.visible = this.visible;
    if (!this.visible) return;

    // material effects
    let flash = this.hitK * 0.6;
    if (inp.spawnProtected && !dead) flash = Math.max(flash, 0.22 + 0.2 * Math.sin(t * 9));
    if (flash < 0.004) flash = 0;
    if (flash !== this.flash) {
      this.flash = flash;
      this.bodyMat.emissive.setRGB(flash, flash, flash);
    }
    const rainbow = (pw & PW.MODE67) !== 0 && !dead;
    if (rainbow) {
      _col.setHSL((t * 0.8) % 1, 0.95, 0.8);
      this.bodyMat.color.copy(_col);
      (this.hullMat.uniforms.uColor.value as THREE.Color).setHSL((t * 0.8 + 0.45) % 1, 0.85, 0.42);
      this.rainbowOn = true;
    } else if (this.rainbowOn) {
      this.rainbowOn = false;
      this.bodyMat.color.set(0xffffff);
      (this.hullMat.uniforms.uColor.value as THREE.Color).set(INK);
    }

    // cardboard box disguise replaces the whole cat
    const showBox = this.boxW > 0.5;
    this.body.visible = !showBox;
    this.hull.visible = !showBox && getOutlinesEnabled();
    this.face.visible = !showBox;
    if (this.boxGroup || showBox) {
      const grp = this.ensureBox();
      grp.visible = showBox;
      if (showBox) this.updateBox(dt, inp);
    }
    if (showBox) {
      this.gun.visible = false;
      this.gunL.visible = false;
      if (this.stars) this.stars.visible = false;
      return;
    }

    const rig = this.rig;
    const bn = this.bones;
    const shX = rig.shX;
    const sy = rig.local[B.armR].y;
    const m = this.moveW;
    const r = this.runW;
    const a = this.airW;
    const cr = this.crouchW;
    const ph = this.phase;
    const sn = Math.sin(ph);
    const cs = Math.cos(ph);
    const fwd = -this.dirZ;

    // ---- base pose: idle + locomotion --------------------------------------
    let hipY = HIP_Y - 0.008 + Math.sin(t * 2.1) * 0.004;
    hipY += m * (0.012 + 0.02 * r) * Math.cos(2 * ph + 0.5) - m * 0.012;
    hipY -= cr * 0.11 + this.landK * 0.08;
    let hipX = cr * m * 0.03 * sn;
    let hRx = 0.2 * r * this.dirZ - 0.05 * cr;
    let hRy = 0.15 * m * cs * fwd;
    let hRz = -0.13 * r * this.dirX + cr * m * 0.1 * sn;
    let cY = Math.sin(t * 2.1 + 0.6) * 0.004;
    let cRx = -0.12 * cr + 0.2 * this.hitK - 0.05 * this.zoomiesW * m;
    let cRy = 0;
    let cRz = 0;
    let dRx = -hRx * 0.8 + 0.1 * cr + 0.12 * this.hitK;
    let dRy = Math.sin(t * 0.7) * 0.06 * (1 - m);
    let dRz = Math.sin(t * 1.1) * 0.03;
    let pvX = 0;
    let pvY = 0;
    let sclXZ = 1 + 0.06 * this.landK + 0.05 * this.hitK;
    let sclY = 1 - 0.1 * this.landK - 0.05 * this.hitK;

    const A = m * (0.06 + 0.1 * r) * (1 - 0.3 * cr);
    const lift = m * (0.045 + 0.06 * r);
    const stance = rig.hipX + cr * 0.035;
    _fr.set(stance + this.dirX * A * cs, ANKLE_H + lift * Math.max(0, -sn), this.dirZ * A * cs);
    _fl.set(-stance - this.dirX * A * cs, ANKLE_H + lift * Math.max(0, sn), -this.dirZ * A * cs);
    let fpR = 0.45 * m * cs * fwd;
    let fpL = -fpR;
    if (a > 0.001) {
      const ty = hipY - 0.14 * this.tuck - 0.26 * (1 - this.tuck);
      _v.set(rig.hipX + 0.03, ty, -0.09 * this.tuck - 0.03);
      _fr.lerp(_v, a);
      _v.set(-rig.hipX - 0.03, ty + 0.03, -0.05 * this.tuck + 0.02);
      _fl.lerp(_v, a);
      fpR += (-0.35 - fpR) * a;
      fpL += (-0.35 - fpL) * a;
    }

    const hx = shX + this.hang + 0.02 * r;
    const hy = sy - 0.32 + 0.13 * r;
    const hz = -0.02 - 0.08 * r - 0.04 * cr;
    const sw = 0.15 * m * cs * fwd;
    _hr.set(hx + Math.sin(t * 1.3) * 0.004, hy - sw * 0.3, hz + sw);
    _hl.set(-hx - Math.sin(t * 1.3 + 1) * 0.004, hy + sw * 0.3, hz - sw);
    cRy -= 0.2 * m * cs * fwd;
    if (a > 0.001) {
      _v.set(shX + 0.15, sy + 0.1 * this.tuck, -0.05);
      _hr.lerp(_v, a);
      _v.x = -_v.x;
      _hl.lerp(_v, a);
    }

    // ---- aiming / weapon ---------------------------------------------------
    const aimEff = this.aimW * (1 - wD) * (1 - wEm);
    const two = this.twoW;
    const dual = this.dualW;
    const melee = wid === 'ogorek';
    const thrown = wid === 'sledz' || wid === 'kupa';
    const fk = this.fireK;
    const twist = 0.38 * two * aimEff;
    cRy = cRy * (1 - 0.7 * aimEff) - twist;
    cRx += this.pitchS * 0.4 * (1 - wEm) + 0.04 * fk * aimEff;
    dRx += this.pitchS * 0.5 * (1 - wEm) - 0.06 * this.zoomW;
    dRy += twist;
    dRz += 0.14 * this.zoomW * two;
    let gRx = this.pitchS * 0.6 + 0.16 * fk - 0.55 * this.reloadW;
    const gRy = 0.38 * two;
    const gRz = 0.35 * this.reloadW;
    _gp.set(shX + 0.03 - (shX - 0.04) * two, sy - 0.1 - 0.02 * two + 0.07 * this.zoomW, -(this.front + 0.09) + 0.09 * two + 0.045 * fk);
    if (melee) {
      gRx += 0.95 - 1.7 * fk;
      _gp.y += 0.04;
      _gp.z -= 0.08 * fk;
    } else if (thrown) {
      gRx += 0.25;
      _gp.z -= 0.14 * fk;
      _gp.y += 0.1 * fk;
    }
    _hr.lerp(_gp, aimEff);
    const leftAim = aimEff * Math.max(two, dual);
    if (leftAim > 0.001) {
      if (dual >= two) _v.set(-_gp.x, _gp.y, _gp.z + (this.fireSide === 0 ? 0 : 0.03 * fk));
      else {
        _qg.setFromEuler(_eu.set(gRx, gRy, gRz, 'YXZ'));
        if (this.reloadW > 0.05) _v.set(-0.03, -0.07 + 0.03 * Math.sin(t * 13), -0.05);
        else _v.set(-0.02, 0, -0.15);
        _v.applyQuaternion(_qg).add(_gp);
      }
      _hl.lerp(_v, leftAim);
    }

    // ---- SIX SEVEN (overlay after a kill and full-body emote) ---------------
    let tailWagA = 0.16 + 0.1 * m;
    let tailWagF = 2.2 + 5 * m;
    let tailLift = 1 - 0.55 * r + 0.3 * a;
    let tailSide = 0;
    let tailRoot = 0;
    if (wD > 0.001) {
      const bob = Math.sin(t * TAU * 3.2);
      _v.set(shX + 0.12, sy - 0.01 + 0.11 * bob, -0.19);
      _hr.lerp(_v, wD);
      _v.set(-shX - 0.12, sy - 0.01 - 0.11 * bob, -0.19);
      _hl.lerp(_v, wD);
      cRz += 0.07 * bob * wD;
      cY += 0.012 * Math.abs(bob) * wD;
      dRz -= 0.17 * bob * wD;
      dRx += 0.06 * wD;
      tailWagA += (0.5 - tailWagA) * wD;
      tailWagF += (20 - tailWagF) * wD;
      hipY -= 0.035 * Math.abs(bob) * fullDance;
      hRz -= 0.05 * bob * fullDance;
    }

    // ---- full-body emotes ---------------------------------------------------
    if (wEm > 0.001) {
      const w = wEm;
      if (eId === 'oiia') {
        _v.set(shX + this.hang * 0.6, sy - 0.34, 0);
        _hr.lerp(_v, w);
        _v.x = -_v.x;
        _hl.lerp(_v, w);
        dRy *= 1 - w;
        dRz *= 1 - w;
        tailLift += (1.5 - tailLift) * w;
      } else if (eId === 'happy') {
        const j = Math.abs(Math.sin(t * TAU * 1.3));
        pvY += 0.24 * j * w;
        hipY -= 0.05 * (1 - j) * w;
        _v.set(shX + 0.12 + 0.03 * Math.sin(t * 9), sy + 0.32, -0.03);
        _hr.lerp(_v, w);
        _v.set(-shX - 0.12 + 0.03 * Math.sin(t * 9 + 2), sy + 0.32, -0.03);
        _hl.lerp(_v, w);
        _fr.y += 0.05 * j * w;
        _fl.y += 0.07 * j * w;
        dRx += 0.16 * w;
        sclY *= 1 - 0.08 * (1 - j) * (1 - j) * w;
        tailWagA += (0.45 - tailWagA) * w;
        tailWagF += (14 - tailWagF) * w;
      } else if (eId === 'loaf') {
        hipY += (0.115 - hipY) * w;
        cRx -= 0.2 * w;
        dRx += 0.12 * w;
        _v.set(rig.hipX + 0.03, 0.05, -0.1);
        _fr.lerp(_v, w);
        _v.x = -_v.x;
        _fl.lerp(_v, w);
        _v.set(0.09, sy - 0.21, -0.13);
        _hr.lerp(_v, w);
        _v.x = -_v.x;
        _hl.lerp(_v, w);
        sclXZ *= 1 + 0.07 * w;
        sclY *= 1 - 0.05 * w;
        pvX += Math.sin(t * 52) * 0.003 * w;
        tailLift *= 1 - w;
        tailSide = 0.8 * w;
        tailWagA *= 1 - 0.7 * w;
      } else if (eId === 'chipi') {
        const s = Math.sin(t * TAU * 2);
        const th = t * TAU * 3.5;
        hipX += 0.055 * s * w;
        hipY -= 0.02 * Math.abs(s) * w;
        hRz -= 0.14 * s * w;
        cRz += 0.22 * s * w;
        dRz -= 0.12 * s * w;
        _v.set(0.1 + 0.05 * Math.cos(th), sy - 0.08 + 0.05 * Math.sin(th), -this.front - 0.07);
        _hr.lerp(_v, w);
        _v.set(-0.1 - 0.05 * Math.cos(th), sy - 0.08 - 0.05 * Math.sin(th), -this.front - 0.07);
        _hl.lerp(_v, w);
        tailWagA += (0.4 - tailWagA) * w;
        tailWagF += (12 - tailWagF) * w;
      } else if (eId === 'dab') {
        const bnc = Math.abs(Math.sin(t * TAU * 1.6));
        _v.set(-0.8, sy + 0.5, -0.05);
        _hl.lerp(_v, w);
        _v.set(-0.1, sy + 0.12, -this.front - 0.03);
        _hr.lerp(_v, w);
        cRz += 0.24 * w;
        cRy += 0.2 * w;
        dRx -= 0.4 * w;
        dRy += 0.4 * w;
        dRz += 0.18 * w;
        hipY -= 0.025 * bnc * w;
        hipX -= 0.03 * w;
      } else if (eId === 'floss') {
        const s = Math.sin(t * TAU * 2.2);
        const fz = Math.min(1, Math.max(-1, Math.sin(t * TAU * 1.1 + 0.8) * 4));
        _v.set(shX + 0.02 + 0.2 * s, sy - 0.3, -0.22 * fz);
        _hr.lerp(_v, w);
        _v.set(-shX - 0.02 + 0.2 * s, sy - 0.3, 0.22 * fz);
        _hl.lerp(_v, w);
        hipX -= 0.06 * s * w;
        hRz += 0.16 * s * w;
        cRz -= 0.1 * s * w;
        dRz += 0.06 * s * w;
      } else if (eId === 'robot') {
        const st = t * 2.2;
        const k = Math.floor(st);
        const f = Math.min(1, (st - k) / 0.2);
        const e = f * f * (3 - 2 * f);
        const p0 = ROBOT[(k + 3) % 4];
        const p1 = ROBOT[k % 4];
        _v.set(shX + mixAt(p0, p1, 0, e), sy + mixAt(p0, p1, 1, e), mixAt(p0, p1, 2, e));
        _hr.lerp(_v, w);
        _v.set(-shX - mixAt(p0, p1, 3, e), sy + mixAt(p0, p1, 4, e), mixAt(p0, p1, 5, e));
        _hl.lerp(_v, w);
        dRy = dRy * (1 - w) + mixAt(p0, p1, 6, e) * w;
        cRy += mixAt(p0, p1, 7, e) * w;
        dRz *= 1 - w;
        hipY -= 0.015 * (1 - e) * w;
        tailLift += (0.2 - tailLift) * w;
        tailWagA *= 1 - w;
      }
    }

    // ---- death flop ----------------------------------------------------------
    let de = 0;
    if (dead) {
      this.deadT += dt;
      const p = Math.min(1, this.deadT / 0.55);
      de = 1 - (1 - p) * (1 - p);
      let tw = 0;
      if (this.deadT > 0.7 && this.deadT < 1.25) {
        const u = (this.deadT - 0.7) / 0.55;
        tw = Math.sin(u * Math.PI * 3) * 0.07 * (1 - u);
      }
      _v.set(rig.hipX + 0.05, hipY - 0.05 + tw, -0.25);
      _fr.lerp(_v, de);
      _v.set(-rig.hipX - 0.05, hipY - 0.03 - tw, -0.24);
      _fl.lerp(_v, de);
      _v.set(shX + 0.3, sy + 0.06, -0.1);
      _hr.lerp(_v, de);
      _v.set(-shX - 0.3, sy - 0.04, -0.1);
      _hl.lerp(_v, de);
      dRz += 0.25 * de;
      tailLift *= 1 - de;
      tailRoot = 1.35 * de;
      tailWagA *= 1 - de;
    }

    // ---- apply to the skeleton ----------------------------------------------
    const S = this.baseScale * (1 + 0.45 * this.chonkW);
    this.pivot.scale.set(S * sclXZ, S * sclY, S * sclXZ);
    if (dead) {
      const p = Math.min(1, this.deadT / 0.55);
      this.pivot.position.set(this.deathX * 0.3 * de, (0.32 * de + 0.3 * Math.sin(Math.PI * p)) * S, this.deathZ * 0.3 * de);
      this.pivot.rotation.set((Math.PI / 2) * de, (this.deathYaw + TAU) * de, 0);
    } else {
      this.pivot.position.set(pvX, pvY * S, 0);
      this.pivot.rotation.set(0, this.spin, 0);
    }
    const hips = bn[B.hips];
    hips.position.set(hipX, hipY, 0);
    hips.rotation.set(hRx, hRy, hRz);
    const chest = bn[B.chest];
    const cl = rig.local[B.chest];
    chest.position.set(cl.x, cl.y + cY, cl.z);
    chest.rotation.set(cRx, cRy, cRz);
    bn[B.head].rotation.set(dRx, dRy, dRz);
    const round = 1 + 0.22 * this.chonkW;
    bn[B.torsoLo].scale.set(round, 1, round);
    bn[B.torsoHi].scale.set(1 + 0.12 * this.chonkW, 1, 1 + 0.12 * this.chonkW);

    // legs: targets are in model space, the solver wants hips space
    _qh.copy(hips.quaternion).invert();
    _v.copy(_fr).sub(hips.position).applyQuaternion(_qh);
    solveLimb(bn[B.thighR], bn[B.shinR], rig.hipX, 0, 0, _v, 0.2, 0.15, -1, LEG_L1, LEG_L2);
    bn[B.footR].quaternion.copy(hips.quaternion).multiply(bn[B.thighR].quaternion).multiply(bn[B.shinR].quaternion).invert().multiply(_q.setFromAxisAngle(XAXIS, fpR));
    _v.copy(_fl).sub(hips.position).applyQuaternion(_qh);
    solveLimb(bn[B.thighL], bn[B.shinL], -rig.hipX, 0, 0, _v, -0.2, 0.15, -1, LEG_L1, LEG_L2);
    bn[B.footL].quaternion.copy(hips.quaternion).multiply(bn[B.thighL].quaternion).multiply(bn[B.shinL].quaternion).invert().multiply(_q.setFromAxisAngle(XAXIS, fpL));

    // arms: targets and shoulders are both in chest space
    solveLimb(bn[B.armR], bn[B.foreR], shX, sy, 0, _hr, 0.5, -0.6, 0.7, ARM_L1, FORE_LEN);
    solveLimb(bn[B.armL], bn[B.foreL], -shX, sy, 0, _hl, -0.5, -0.6, 0.7, ARM_L1, FORE_LEN);

    // weapon follows the right paw
    const showGun = aimEff > 0.5 && this.opacity > 0.4 && this.curObjs.length > 0;
    this.gun.visible = showGun;
    this.gunL.visible = showGun && this.curObjs.length > 1;
    if (showGun) {
      this.gun.position.copy(_hr);
      this.gun.rotation.set(gRx - (this.fireSide === 1 ? 0.16 * fk : 0), gRy, gRz);
      this.gunL.position.copy(_hl);
      this.gunL.rotation.set(this.pitchS * 0.6 + (this.fireSide === 1 ? 0.16 * fk : 0), 0, 0);
      for (const o of this.curObjs) {
        const ud = o.userData as { spinNode?: THREE.Object3D; animate?: (time: number) => void };
        if (inp.spinning && ud.spinNode) ud.spinNode.rotation.z += dt * 26;
        if (typeof ud.animate === 'function') ud.animate(t);
      }
    }

    // tail, ears, ribbons, hat
    for (let i = 0; i < 4; i++) {
      const rx = i < 3 ? TAIL_RX[i] * tailLift : TAIL_RX[i] * (1 - r) * (1 - de);
      const ry = (i === 0 ? tailRoot : 0) + tailSide + tailWagA * Math.sin(t * tailWagF - i * 0.75) * (0.5 + i * 0.25);
      bn[B.tail0 + i].rotation.set(rx, ry, 0);
    }
    const twitch = this.earT < 0 ? 0.32 * Math.sin(Math.PI * (-this.earT / 0.3)) : 0;
    const earBack = 0.45 * this.zoomiesW + 0.25 * a + 0.2 * this.hitK;
    const droop = 0.4 * de + 0.12 * (eId === 'loaf' ? wEm : 0);
    bn[B.earL].rotation.set(earBack, 0, droop + (this.earSide === 0 ? twitch : 0));
    bn[B.earR].rotation.set(earBack, 0, -droop - (this.earSide === 1 ? twitch : 0));
    bn[B.rib1].rotation.set(0.5 * (1 - r) + 0.1 * Math.sin(t * 5.3), 0.18 * Math.sin(t * 3.1), 0);
    bn[B.rib2].rotation.set(0.3 * (1 - r) + 0.22 * Math.sin(t * 8.7 + 1) * (0.3 + r), 0.2 * Math.sin(t * 4.3 + 2), 0);
    const hat = bn[B.hat];
    const hl = rig.local[B.hat];
    if (this.cos.hat === 'propeller') {
      hat.rotation.y += dt * (9 + 14 * m);
      hat.position.set(hl.x, hl.y, hl.z);
    } else {
      hat.rotation.y = this.cos.hat === 'star' ? Math.sin(t * 1.3) * 0.4 : 0;
      hat.position.set(hl.x, hl.y + Math.sin(t * 2.4) * 0.018, hl.z);
    }

    // face
    let ex: number = EX.neutral;
    if (dead) ex = EX.dead;
    else if (this.hitK > 0.25) ex = EX.hit;
    else if (wEm > 0.4) ex = eId === 'oiia' || eId === 'robot' ? EX.deadpan : eId === 'loaf' ? EX.blink : EX.happy;
    else if (wD > 0.4) ex = EX.happy;
    else if (this.angryT > 0) ex = EX.angry;
    else if (this.zoomiesW > 0.5 || (a > 0.6 && inp.velY < -9)) ex = EX.scared;
    else if (this.blinkT < 0) ex = EX.blink;
    this.setExpr(ex);

    // dizzy stars over a dead cat / sparkles around a MODE 67 cat
    if ((dead && this.deadT > 0.35) || rainbow) {
      const st = this.ensureStars();
      st.visible = true;
      if (dead) {
        _v.set(0, HEAD.cy * S, 0).applyQuaternion(this.pivot.quaternion).add(this.pivot.position);
        st.position.set(_v.x, _v.y + 0.5 * S, _v.z);
        st.rotation.set(0.25, t * 3.2, 0);
        st.scale.setScalar(S);
      } else {
        st.position.set(0, 0.85 * S + pvY * S, 0);
        st.rotation.set(0.5 * Math.sin(t * 1.7), t * 4.2, 0.4 * Math.cos(t * 1.3));
        st.scale.setScalar(S * 1.5);
      }
    } else if (this.stars) this.stars.visible = false;
  }

  triggerFire(): void {
    this.fireK = 1;
    this.angryT = 0.4;
    if (this.curObjs.length > 1) this.fireSide = 1 - this.fireSide;
  }

  triggerHit(): void {
    this.hitK = 1;
  }

  die(dirX: number, dirZ: number): void {
    const yaw = this.root.rotation.y;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    let lx = dirX * c - dirZ * s;
    let lz = dirX * s + dirZ * c;
    const len = Math.hypot(lx, lz);
    if (len < 1e-4) {
      lx = 0;
      lz = 1;
    } else {
      lx /= len;
      lz /= len;
    }
    this.dead = true;
    this.deadT = 0;
    this.deathX = lx;
    this.deathZ = lz;
    this.deathYaw = Math.atan2(lx, lz);
    this.spin = 0;
  }

  revive(): void {
    this.dead = false;
    this.deadT = 0;
    this.emoteW = 0;
    this.emoteId = '';
    this.danceW = 0;
    this.hitK = 0;
    this.fireK = 0;
    this.landK = 0;
    this.spin = 0;
    this.airW = 0;
    this.wasGround = true;
    this.pivot.position.set(0, 0, 0);
    this.pivot.rotation.set(0, 0, 0);
    if (this.stars) this.stars.visible = false;
    this.setExpr(EX.neutral);
  }

  setClass(classId: ClassId): void {
    if (classId === this.classId) return;
    this.classId = classId;
    this.rig = getRig(classId);
    for (let i = 0; i < BONE_COUNT; i++) this.bones[i].position.copy(this.rig.local[i]);
    this.skeleton.boneInverses = this.rig.inverses;
    this.applyClassParams();
    const geo = getCatGeometry(classId, this.cos.hat, this.quality);
    this.body.geometry = geo;
    this.hull.geometry = geo;
    this.faceTex.dispose();
    this.faceTex = this.cloneFaceTexture();
    this.faceMat.map = this.faceTex;
    const footMat = toonMaterial(CLASSES[classId].colors.fur2);
    for (const f of this.boxFeet) f.material = footMat;
  }

  setCosmetics(c: Cosmetics): void {
    if (c.hat !== this.cos.hat) {
      this.cos.hat = c.hat;
      const geo = getCatGeometry(this.classId, c.hat, this.quality);
      this.body.geometry = geo;
      this.hull.geometry = geo;
      this.bones[B.hat].rotation.y = 0;
    }
    if (c.skin !== this.cos.skin) {
      this.cos.skin = c.skin;
      this.dropWeapons();
    }
    this.cos.title = c.title;
  }

  setOpacity(alpha: number): void {
    const a = clamp01(alpha);
    if (a === this.opacity) return;
    this.opacity = a;
    const tr = a < 0.999;
    if (this.bodyMat.transparent !== tr) {
      this.bodyMat.transparent = tr;
      this.hullMat.transparent = tr;
      this.bodyMat.needsUpdate = true;
      this.hullMat.needsUpdate = true;
    }
    this.bodyMat.opacity = a;
    this.hullMat.uniforms.uOpacity.value = a;
    this.faceMat.opacity = a;
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.pivot.visible = v;
    if (!v) {
      if (this.boxGroup) this.boxGroup.visible = false;
      if (this.stars) this.stars.visible = false;
    }
  }

  getMuzzleWorld(out: THREE.Vector3): THREE.Vector3 {
    const o = this.curObjs.length > 0 ? this.curObjs[Math.min(this.fireSide, this.curObjs.length - 1)] : null;
    if (o && this.boxW < 0.5) {
      o.updateWorldMatrix(true, false);
      const mz = o.userData.muzzle as THREE.Vector3 | undefined;
      if (mz) out.copy(mz);
      else out.set(0, 0, -0.3);
      return out.applyMatrix4(o.matrixWorld);
    }
    this.root.updateWorldMatrix(true, false);
    return out.set(0.15, 0.7 * this.baseScale, -0.4).applyMatrix4(this.root.matrixWorld);
  }

  getHeadWorld(out: THREE.Vector3): THREE.Vector3 {
    if (this.boxW >= 0.5) {
      this.root.updateWorldMatrix(true, false);
      return out.set(0, 0.6, 0).applyMatrix4(this.root.matrixWorld);
    }
    const head = this.bones[B.head];
    head.updateWorldMatrix(true, false);
    return out.set(0, HEAD.cy - NECK_Y, 0).applyMatrix4(head.matrixWorld);
  }

  dispose(): void {
    this.dropWeapons();
    this.root.removeFromParent();
    this.bodyMat.dispose();
    this.hullMat.dispose();
    this.faceMat.dispose();
    this.faceTex.dispose();
    this.skeleton.dispose();
  }
}

export function createCat(classId: ClassId, cosmetics: Cosmetics, quality: Quality): ICatModel {
  return new Cat(classId, cosmetics, quality);
}
