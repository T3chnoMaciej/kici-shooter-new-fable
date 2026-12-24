/**
 * Kici-Shooter 67 - small standalone 3D views used by the menus:
 *  - mountCatPreview: a live cat on a transparent canvas (class picker, book cover hero)
 *  - MenuBackdrop: a slowly orbiting arena with dancing cats behind the main menu
 */
import * as THREE from 'three';
import { MAPS, MAP_IDS } from '../shared/maps';
import { EMOTES, type ClassId, type Cosmetics, type EmoteId } from '../shared/types';
import { CLASS_IDS } from '../shared/defs';
import { xmasActive } from '../shared/xmas';
import type { CatAnimInput, ICatModel, IMapScene } from './contracts';
import type { Engine } from './engine';
import { createCat } from './render/cat';
import { buildMapScene } from './render/map-scene';
import { releaseOutlines } from './render/toon';

function idleAnim(): CatAnimInput {
  return {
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
}

export function mountCatPreview(canvas: HTMLCanvasElement, getState: () => { classId: ClassId; cosmetics: Cosmetics; emote: EmoteId | '' }): () => void {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch {
    return () => {};
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe8d8c0, 1.25));
  const sun = new THREE.DirectionalLight(0xfff4dc, 1.5);
  sun.position.set(2.5, 4, 3.5);
  scene.add(sun);
  // soft blob shadow
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.62, 24), new THREE.MeshBasicMaterial({ color: 0x2a2233, transparent: true, opacity: 0.16, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.005;
  scene.add(shadow);

  let state = getState();
  let cat: ICatModel = createCat(state.classId, state.cosmetics, 'high');
  let key = state.classId + '|' + state.cosmetics.hat + '|' + state.cosmetics.skin;
  scene.add(cat.root);
  const anim = idleAnim();
  let raf = 0;
  let last = performance.now();
  let w = 0;
  let h = 0;
  let turn = 0.35;
  let dead = false;

  const frame = (now: number): void => {
    if (dead) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (cw === 0 || ch === 0) return;
    if (cw !== w || ch !== h) {
      w = cw;
      h = ch;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(cw, ch, false);
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
    }
    state = getState();
    const k = state.classId + '|' + state.cosmetics.hat + '|' + state.cosmetics.skin;
    if (k !== key) {
      key = k;
      scene.remove(cat.root);
      releaseOutlines(cat.root);
      cat.dispose();
      cat = createCat(state.classId, state.cosmetics, 'high');
      scene.add(cat.root);
    }
    anim.emote = state.emote;
    turn += dt * (state.emote ? 0 : 0.35);
    cat.root.rotation.y = Math.PI + Math.sin(turn) * 0.55;
    cat.update(dt, anim);
    camera.position.set(0, 1.05, 5.2);
    camera.lookAt(0, 0.82, 0);
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(frame);

  return () => {
    dead = true;
    cancelAnimationFrame(raf);
    scene.remove(cat.root);
    releaseOutlines(cat.root);
    cat.dispose();
    shadow.geometry.dispose();
    (shadow.material as THREE.Material).dispose();
    renderer.dispose();
    renderer.forceContextLoss(); // phones allow only a handful of live WebGL contexts
  };
}

/** Orbiting arena with a few dancing cats, shown behind the menus. */
export class MenuBackdrop {
  private scene: IMapScene | null = null;
  private cats: { model: ICatModel; anim: CatAnimInput }[] = [];
  private angle = Math.random() * 6;
  private time = 0;
  private cx = 0;
  private cz = 0;
  private radius = 30;

  constructor(private readonly engine: Engine) {}

  get active(): boolean {
    return this.scene !== null;
  }

  build(): void {
    this.dispose();
    const map = MAPS[MAP_IDS[Math.floor(Math.random() * MAP_IDS.length)]];
    const { engine } = this;
    this.scene = buildMapScene(map, engine.quality);
    engine.scene.add(this.scene.group);
    this.scene.applyTo(engine.scene);
    const b = map.bounds;
    this.cx = (b.min[0] + b.max[0]) / 2;
    this.cz = (b.min[2] + b.max[2]) / 2;
    this.radius = Math.min(34, Math.max(18, Math.min(b.max[0] - b.min[0], b.max[2] - b.min[2]) * 0.42));
    const n = Math.min(5, map.spawns.length);
    for (let i = 0; i < n; i++) {
      const sp = map.spawns[Math.floor((i / n) * map.spawns.length)];
      const classId = CLASS_IDS[(i * 3 + 1) % CLASS_IDS.length];
      const model = createCat(classId, { hat: !xmasActive() ? 'none' : i === 1 ? 'antlers' : 'santa', skin: 'default', title: '' }, engine.quality);
      model.root.position.set(sp.pos[0], sp.pos[1], sp.pos[2]);
      model.root.rotation.y = sp.yaw;
      engine.scene.add(model.root);
      const anim = idleAnim();
      anim.emote = i === 0 ? 'sixseven' : EMOTES[(i * 2 + 1) % EMOTES.length];
      this.cats.push({ model, anim });
    }
  }

  update(dt: number): void {
    if (!this.scene) return;
    this.time += dt;
    this.angle += dt * 0.07;
    const cam = this.engine.camera;
    cam.position.set(this.cx + Math.sin(this.angle) * this.radius, 13 + Math.sin(this.time * 0.2) * 2, this.cz + Math.cos(this.angle) * this.radius);
    cam.lookAt(this.cx, 1.5, this.cz);
    if (cam.fov !== 60) {
      cam.fov = 60;
      cam.updateProjectionMatrix();
    }
    for (const c of this.cats) c.model.update(dt, c.anim);
    this.scene.update(dt, this.time, cam.position);
  }

  dispose(): void {
    const { engine } = this;
    for (const c of this.cats) {
      engine.scene.remove(c.model.root);
      releaseOutlines(c.model.root);
      c.model.dispose();
    }
    this.cats = [];
    if (this.scene) {
      engine.scene.remove(this.scene.group);
      this.scene.dispose();
      this.scene = null;
    }
  }
}
