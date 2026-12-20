/**
 * Kici-Shooter 67 - shared storybook look: toon materials + ink outlines.
 * EVERY render module must use these helpers so the whole game reads as one picture book.
 *
 * Look: flat pastel colours, 3-step cel shading, dark ink outlines (inverted hull).
 * Performance: materials are cached by parameters; outlines can be globally disabled.
 */
import * as THREE from 'three';

export const INK = 0x2a2233; // soft dark purple-black "ink" used for outlines, eyes, text

let gradientMap: THREE.DataTexture | null = null;
function getGradient(): THREE.DataTexture {
  if (gradientMap) return gradientMap;
  // 3 tones: shadow, mid, light
  const data = new Uint8Array([150, 150, 150, 255, 215, 215, 215, 255, 255, 255, 255, 255]);
  gradientMap = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  gradientMap.minFilter = THREE.NearestFilter;
  gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.generateMipmaps = false;
  gradientMap.needsUpdate = true;
  return gradientMap;
}

const toonCache = new Map<string, THREE.MeshToonMaterial>();

export interface ToonOpts {
  map?: THREE.Texture | null;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  vertexColors?: boolean;
  emissive?: number;
  emissiveIntensity?: number;
  /** Set true to get a fresh (uncached) material you may mutate (e.g. per-cat opacity). */
  unique?: boolean;
}

/** Cel-shaded material. Cached unless opts.unique. */
export function toonMaterial(color: number, opts: ToonOpts = {}): THREE.MeshToonMaterial {
  const key = opts.unique || opts.map
    ? ''
    : `${color}|${opts.transparent ? 1 : 0}|${opts.opacity ?? 1}|${opts.side ?? 0}|${opts.vertexColors ? 1 : 0}|${opts.emissive ?? 0}|${opts.emissiveIntensity ?? 0}`;
  if (key) {
    const hit = toonCache.get(key);
    if (hit) return hit;
  }
  const m = new THREE.MeshToonMaterial({
    color,
    gradientMap: getGradient(),
    map: opts.map ?? null,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
    vertexColors: opts.vertexColors ?? false,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
  });
  if (key) toonCache.set(key, m);
  return m;
}

let outlinesEnabled = true;
const outlineMeshes = new Set<THREE.Mesh>();
const outlineMats = new Map<string, THREE.ShaderMaterial>();

/** Ink outline material (inverted hull: back faces pushed out along normals, constant-ish world thickness). */
export function outlineMaterial(color: number = INK, thickness = 0.025): THREE.ShaderMaterial {
  const key = `${color}|${thickness}`;
  const hit = outlineMats.get(key);
  if (hit) return hit;
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uColor: { value: new THREE.Color(color) },
        uThickness: { value: thickness },
        uOpacity: { value: 1 },
      },
    ]),
    vertexShader: /* glsl */ `
      uniform float uThickness;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vec3 p = position + normalize(normal) * uThickness;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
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
  outlineMats.set(key, m);
  return m;
}

/**
 * Adds an ink outline to a mesh as a child mesh sharing the geometry.
 * Works best on smooth (shared-normal) geometry: spheres, capsules, cylinders, rounded shapes.
 * For hard-edged boxes prefer `addBoxOutline` (scaled hull) to avoid corner gaps.
 */
export function addOutline(mesh: THREE.Mesh, thickness = 0.025, color: number = INK): THREE.Mesh {
  const o = new THREE.Mesh(mesh.geometry, outlineMaterial(color, thickness));
  o.name = 'outline';
  o.raycast = () => {};
  o.castShadow = false;
  o.receiveShadow = false;
  o.visible = outlinesEnabled;
  mesh.add(o);
  outlineMeshes.add(o);
  return o;
}

const basicBack = new Map<number, THREE.MeshBasicMaterial>();
/** Outline for box-like meshes: a slightly larger back-face copy. `grow` is in local units per side. */
export function addBoxOutline(mesh: THREE.Mesh, grow = 0.03, color: number = INK): THREE.Mesh {
  let mat = basicBack.get(color);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
    basicBack.set(color, mat);
  }
  const o = new THREE.Mesh(mesh.geometry, mat);
  mesh.geometry.computeBoundingBox();
  const size = new THREE.Vector3();
  mesh.geometry.boundingBox!.getSize(size);
  o.scale.set(1 + (2 * grow) / Math.max(size.x, 1e-3), 1 + (2 * grow) / Math.max(size.y, 1e-3), 1 + (2 * grow) / Math.max(size.z, 1e-3));
  const c = new THREE.Vector3();
  mesh.geometry.boundingBox!.getCenter(c);
  o.position.set(c.x * (1 - o.scale.x), c.y * (1 - o.scale.y), c.z * (1 - o.scale.z));
  o.name = 'outline';
  o.raycast = () => {};
  o.visible = outlinesEnabled;
  mesh.add(o);
  outlineMeshes.add(o);
  return o;
}

/** Forget an outline mesh (call when disposing objects that used addOutline / addBoxOutline). */
export function releaseOutlines(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o.name === 'outline') outlineMeshes.delete(o as THREE.Mesh);
  });
}

/** Global outline toggle (settings / low quality). */
export function setOutlinesEnabled(on: boolean): void {
  outlinesEnabled = on;
  for (const o of outlineMeshes) o.visible = on;
}
export function getOutlinesEnabled(): boolean {
  return outlinesEnabled;
}

/** Storybook palette shared by UI + 3D. */
export const PALETTE = {
  paper: 0xfffaf0,
  paperShade: 0xf3e9d6,
  ink: INK,
  red: 0xe8413c,
  orange: 0xff8a3c,
  yellow: 0xffd23f,
  green: 0x59c46b,
  teal: 0x3fc1c0,
  blue: 0x4c8fe6,
  purple: 0x8b62d9,
  pink: 0xff7eb6,
  brown: 0xb07a4a,
  cardboard: 0xc9a26b,
} as const;

/** Makes a CanvasTexture with sane defaults for hand-drawn textures. */
export function canvasTexture(canvas: HTMLCanvasElement, repeat = false): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  return t;
}
