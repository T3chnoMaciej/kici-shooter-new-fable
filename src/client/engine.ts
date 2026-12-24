/**
 * Kici-Shooter 67 - render engine: WebGL renderer, quality management, dynamic resolution.
 * Tuned for integrated GPUs (Intel Iris Plus): no post-processing, capped pixel ratio,
 * automatic resolution scaling when the frame rate drops.
 */
import * as THREE from 'three';
import type { IViewModel, Quality } from './contracts';
import { isTouch } from './platform';
import type { Settings } from './store';
import { setOutlinesEnabled } from './render/toon';

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(90, 16 / 9, 0.08, 400);
  quality: Quality = 'medium';
  /** GPU string (for diagnostics / auto quality). */
  gpu = '';
  fps = 60;
  /** Called when the effective quality changes (scene must be rebuilt for shadows etc.). */
  onQualityChanged: ((q: Quality) => void) | null = null;

  private settings: Settings | null = null;
  private dynScale = 1;
  private frames = 0;
  private fpsTimer = 0;
  private slowTime = 0;
  private fastTime = 0;
  private width = 1;
  private height = 1;
  private readonly softwareGl: boolean;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.autoClear = false;
    this.scene.background = new THREE.Color(0xfffaf0);
    this.camera.rotation.order = 'YXZ';
    try {
      const gl = this.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      this.gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    } catch {
      this.gpu = '';
    }
    this.softwareGl = /swiftshader|llvmpipe|software/i.test(this.gpu);
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  /** Picks a quality tier for 'auto' from the GPU string. */
  private detectQuality(): Quality {
    const g = this.gpu.toLowerCase();
    if (this.softwareGl) return 'low';
    if (/apple m\d|apple gpu|nvidia|geforce|rtx|gtx|radeon rx|radeon pro|arc\b/.test(g)) return 'high';
    if (/intel|iris|uhd|hd graphics|mali|adreno|powervr/.test(g)) return 'medium';
    return 'medium';
  }

  applySettings(s: Settings): void {
    this.settings = s;
    const q: Quality = s.quality === 'auto' ? this.detectQuality() : s.quality;
    const changed = q !== this.quality;
    this.quality = q;
    this.renderer.shadowMap.enabled = s.shadows && q !== 'low';
    setOutlinesEnabled(s.outlines);
    this.updatePixelRatio();
    if (changed) this.onQualityChanged?.(q);
  }

  private updatePixelRatio(): void {
    const s = this.settings;
    const cap = this.quality === 'high' ? 2 : this.quality === 'medium' ? 1.5 : 1;
    const base = Math.min(window.devicePixelRatio || 1, cap);
    const scale = (s?.renderScale ?? 1) * this.dynScale;
    this.renderer.setPixelRatio(Math.max(0.5, base * scale));
    this.renderer.setSize(this.width, this.height, false);
  }

  resize(): void {
    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.updatePixelRatio();
  }

  get aspect(): number {
    return this.width / this.height;
  }

  /** Call once per frame before render. Tracks fps and adapts the resolution scale. */
  tick(dt: number): void {
    this.frames++;
    this.fpsTimer += dt;
    if (this.fpsTimer >= 0.5) {
      this.fps = Math.round(this.frames / this.fpsTimer);
      this.frames = 0;
      this.fpsTimer = 0;
      if (this.softwareGl) return; // headless / software GL: do not chase frame rate
      if (isTouch && this.fps >= 28 && this.fps <= 32) return; // iOS Low Power Mode caps at 30: fewer pixels would not help
      if (this.fps < 48) {
        this.slowTime += 0.5;
        this.fastTime = 0;
      } else if (this.fps >= 58) {
        this.fastTime += 0.5;
        this.slowTime = 0;
      } else {
        this.slowTime = 0;
        this.fastTime = 0;
      }
      if (this.slowTime >= 1.5 && this.dynScale > 0.55) {
        this.dynScale = Math.max(0.55, this.dynScale - 0.12);
        this.slowTime = 0;
        this.updatePixelRatio();
      } else if (this.fastTime >= 6 && this.dynScale < 1) {
        this.dynScale = Math.min(1, this.dynScale + 0.06);
        this.fastTime = 0;
        this.updatePixelRatio();
      }
    }
  }

  render(viewModel: IViewModel | null): void {
    const r = this.renderer;
    r.clear(true, true, false);
    r.render(this.scene, this.camera);
    if (viewModel) {
      r.clearDepth();
      r.render(viewModel.scene, viewModel.camera);
    }
  }

  /** Projects a world position to CSS pixels; null if behind the camera. */
  private readonly _v = new THREE.Vector3();
  project(x: number, y: number, z: number): { x: number; y: number; dist: number } | null {
    const v = this._v.set(x, y, z);
    const dist = v.distanceTo(this.camera.position);
    v.project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: (v.x * 0.5 + 0.5) * this.width, y: (-v.y * 0.5 + 0.5) * this.height, dist };
  }
}
