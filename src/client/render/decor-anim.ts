/**
 * Kici-Shooter 67 - animated decor props (not merged by the map renderer, so each one is kept
 * to 1-5 draw calls): cloud, flower, balloon, star, planet, ufo, clock, mouse, butterfly, swing, carousel.
 */
import * as THREE from 'three';
import type { DecorKind } from '../../shared/types';
import { INK, PALETTE } from './toon';
import { darken, lighten } from './decor-draw';
import { Kit, type Ctx, type P2, type V3 } from './decor-kit';

export interface AnimDef {
  build(c: Ctx): THREE.Object3D;
  /** Returns the per-frame updater for one instance (ph = per-placement phase 0..6.28). */
  anim(o: THREE.Object3D, ph: number): (dtS: number, timeS: number) => void;
}

const P = PALETTE;
const HALF = Math.PI / 2;
const TAU = Math.PI * 2;
const DARK = 0x4a4458;

/** Smile arc (lower half of a ring) facing +Z. */
function smile(k: Kit, x: number, y: number, z: number, r: number, w = 0.018, flip = false): void {
  k.torus(INK, x, y, z, r, w, [0, 0, flip ? 0 : Math.PI], Math.PI, false);
}

function need(o: THREE.Object3D, name: string): THREE.Object3D {
  return o.getObjectByName(name) ?? o;
}

const STAR_PTS: P2[] = [];
for (let i = 0; i < 10; i++) {
  const r = i % 2 ? 0.3 : 0.62;
  const a = HALF + (i * Math.PI) / 5;
  STAR_PTS.push([Math.cos(a) * r, Math.sin(a) * r]);
}

export const ANIM: Partial<Record<DecorKind, AnimDef>> = {
  cloud: {
    build(c) {
      const k = new Kit(c.low);
      const w = c.color ?? 0xffffff;
      k.ball(w, 0, 0.15, 0, 1.25, 1.0, 1.0, null, 14);
      k.ball(w, -1.15, -0.1, 0.1, 0.9, 0.75, 0.8);
      k.ball(w, 1.2, -0.05, -0.05, 0.95, 0.8, 0.85);
      k.ball(w, 0.55, 0.45, 0.2, 0.8, 0.7, 0.75);
      k.ball(w, -0.5, 0.4, -0.2, 0.75, 0.65, 0.7);
      k.ball(w, -1.75, -0.3, 0, 0.5, 0.42, 0.5);
      k.ball(w, 1.85, -0.28, 0, 0.5, 0.42, 0.5);
      for (const s of [-1, 1]) {
        smile(k, s * 0.35, 0.12, 0.97, 0.1, 0.022);
        k.dot(P.pink, s * 0.62, -0.08, 0.86, 0.12, 0.05);
      }
      smile(k, 0, -0.12, 0.98, 0.09, 0.022);
      return k.mesh({ thick: 0.05, shadow: false });
    },
    anim(o, ph) {
      return (_dt, t) => {
        o.position.set(Math.sin(t * 0.13 + ph) * 0.7, Math.sin(t * 0.4 + ph * 2) * 0.25, 0);
      };
    },
  },

  flower: {
    build(c) {
      const k = new Kit(c.low);
      const col = c.color ?? P.pink;
      k.tube(0x4caf6a, [[0, 0, 0], [0.05, 0.5, 0], [0, 1.1, 0]], 0.05, 6, 6);
      for (const s of [-1, 1]) k.ball(P.green, s * 0.24, 0.42, 0, 0.26, 0.05, 0.12, [0, 0, s * 0.5], 8);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU;
        k.ball(col, Math.cos(a) * 0.31, 1.27 + Math.sin(a) * 0.31, 0, 0.2, 0.2, 0.07, null, 8);
      }
      k.ball(P.yellow, 0, 1.27, 0.03, 0.23, 0.23, 0.11, null, 10);
      for (const s of [-1, 1]) k.dot(INK, s * 0.08, 1.31, 0.135, 0.028, 0.02);
      smile(k, 0, 1.27, 0.133, 0.07, 0.016);
      return k.mesh({ thick: 0.025 });
    },
    anim(o, ph) {
      return (_dt, t) => {
        o.rotation.z = Math.sin(t * 1.4 + ph) * 0.09;
        o.rotation.x = Math.cos(t * 1.1 + ph) * 0.05;
      };
    },
  },

  balloon: {
    build(c) {
      const k = new Kit(c.low);
      const col = c.color ?? P.red;
      k.ball(col, 0, 0, 0, 0.55, 0.66, 0.55, null, 16);
      k.cyl(col, 0, -0.7, 0, 0.03, 0.1, 0.12, null, 8);
      k.dot(lighten(col, 0.65), -0.2, 0.26, 0.4, 0.11, 0.05, [-0.4, -0.45, 0]);
      const pts: V3[] = [];
      for (let j = 0; j <= 10; j++) pts.push([Math.sin(j * 1.3) * 0.07, -0.76 - j * 0.16, Math.cos(j * 1.3) * 0.07]);
      k.tube(0x6b647c, pts, 0.014, 30, 4, false);
      return k.mesh({ thick: 0.03 });
    },
    anim(o, ph) {
      return (_dt, t) => {
        o.position.y = Math.sin(t * 0.9 + ph) * 0.18;
        o.rotation.z = Math.sin(t * 0.6 + ph) * 0.09;
        o.rotation.x = Math.cos(t * 0.5 + ph) * 0.07;
      };
    },
  },

  star: {
    build(c) {
      const k = new Kit(c.low);
      k.extrude(c.color ?? P.yellow, STAR_PTS, 0.2, null, null, null, 0.07);
      for (const f of [1, -1]) {
        const z = f * 0.172;
        for (const s of [-1, 1]) {
          k.dot(INK, s * 0.11, 0.06, z, 0.04, 0.02);
          k.dot(P.pink, s * 0.2, -0.03, z, 0.05, 0.015);
        }
        k.at([0, -0.03, z], [0, f > 0 ? 0 : Math.PI, 0], null, () => smile(k, 0, 0, 0, 0.08));
      }
      return k.mesh({ thick: 0.035, shadow: false });
    },
    anim(o, ph) {
      return (_dt, t) => {
        o.rotation.y = t * 0.5 + ph;
        o.rotation.z = Math.sin(t * 0.7 + ph) * 0.15;
        o.scale.setScalar(1 + Math.sin(t * 3 + ph) * 0.07);
      };
    },
  },

  planet: {
    build(c) {
      const k = new Kit(c.low);
      const col = c.color ?? P.orange;
      k.at(null, null, 0.9, () => {
        k.ball(col, 0, 0, 0, 2.6, 2.6, 2.6, null, 24);
        k.torus(darken(col, 0.14), 0, 0.9, 0, 2.46, 0.11, [HALF, 0, 0], TAU, false);
        k.torus(lighten(col, 0.3), 0, -0.3, 0, 2.6, 0.1, [HALF, 0, 0], TAU, false);
        k.torus(darken(col, 0.14), 0, -1.2, 0, 2.33, 0.11, [HALF, 0, 0], TAU, false);
        k.ball(darken(col, 0.22), 1.3, 1.6, 1.25, 0.5, 0.5, 0.5, null, 10, false);
        k.ball(lighten(col, 0.35), -1.7, -0.6, 1.5, 0.42, 0.42, 0.42, null, 10, false);
        k.ball(darken(col, 0.22), -0.9, 0.3, -2.15, 0.46, 0.46, 0.46, null, 10, false);
        k.geo(new THREE.RingGeometry(3.05, 3.4, 36), P.pink, null, [-HALF, 0, 0], null, false);
        k.geo(new THREE.RingGeometry(3.4, 4.4, 36), lighten(P.yellow, 0.35), null, [-HALF, 0, 0], null, false);
        k.ball(P.paperShade, 3.9, 0.2, 0, 0.32);
      });
      const m = k.mesh({ thick: 0.07, shadow: false, double: true, name: 'spin' });
      const tilt = new THREE.Group();
      tilt.rotation.set(0.22, 0, 0.36);
      tilt.add(m);
      return tilt;
    },
    anim(o, ph) {
      const spin = need(o, 'spin');
      return (_dt, t) => {
        spin.rotation.y = t * 0.12 + ph;
      };
    },
  },

  ufo: {
    build(c) {
      const k = new Kit(c.low);
      const col = c.color ?? P.teal;
      const metal = 0xc3c6d6;
      k.lathe(metal, [[0, -0.45], [0.9, -0.4], [1.75, -0.08], [1.8, 0.02], [1.2, 0.3], [0.8, 0.38], [0, 0.4]]);
      k.torus(col, 0, -0.02, 0, 1.79, 0.1, [HALF, 0, 0]);
      k.ball(0xbfe6ff, 0, 0.36, 0, 0.8, 0.72, 0.8, null, 14);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        k.dot(i % 2 ? P.yellow : P.red, Math.cos(a) * 1.35, 0.24, Math.sin(a) * 1.35, 0.13);
      }
      k.cyl(metal, 0, 1.2, 0, 0.025, 0.025, 0.34, null, 6, false);
      k.dot(P.red, 0, 1.42, 0, 0.09);
      k.cyl(darken(metal, 0.25), 0, -0.5, 0, 0.55, 0.38, 0.14);
      k.dot(P.yellow, 0, -0.56, 0, 0.3, 0.1, [HALF, 0, 0]);
      // the pilot peeks through the dome
      for (const s of [-1, 1]) {
        k.dot(INK, s * 0.2, 0.72, 0.6, 0.06, 0.03);
        k.geo(new THREE.ConeGeometry(0.16, 0.3, 6), P.green, [s * 0.34, 1.08, 0], [0, 0, -s * 0.35], [1, 1, 0.5]);
      }
      smile(k, 0, 0.6, 0.71, 0.08);
      return k.mesh({ thick: 0.045, shadow: false });
    },
    anim(o, ph) {
      return (_dt, t) => {
        o.position.y = Math.sin(t * 1.1 + ph) * 0.25;
        o.rotation.y = t * 0.6 + ph;
        o.rotation.z = Math.sin(t * 0.8 + ph) * 0.08;
        o.rotation.x = Math.cos(t * 0.7 + ph) * 0.06;
      };
    },
  },

  clock: {
    build(c) {
      const root = new THREE.Group();
      const col = c.color ?? P.teal;
      const k = new Kit(c.low);
      k.cyl(col, 0, 0, 0.12, 0.95, 0.95, 0.24, [HALF, 0, 0], 22);
      k.cyl(0xfff7ea, 0, 0, 0.25, 0.78, 0.78, 0.03, [HALF, 0, 0], 22, false);
      for (const s of [-1, 1]) {
        k.geo(new THREE.ConeGeometry(0.34, 0.6, 10), col, [s * 0.62, 0.9, 0.12], [0, 0, -s * 0.5], [1, 1, 0.36]);
        k.dot(P.pink, s * 0.61, 0.86, 0.22, 0.14, 0.03);
        k.dot(INK, s * 0.27, 0.27, 0.272, 0.075, 0.02);
        smile(k, s * 0.09, -0.18, 0.272, 0.09);
        for (const w of [-1, 1]) k.box(INK, s * 0.47, -0.1 + w * 0.06, 0.27, 0.26, 0.02, 0.012, [0, 0, s * w * 0.18], false);
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        k.box(INK, Math.sin(a) * 0.66, Math.cos(a) * 0.66, 0.268, 0.05, i % 3 ? 0.08 : 0.16, 0.012, [0, 0, -a], false);
      }
      root.add(k.mesh({ thick: 0.035 }));
      k.box(INK, 0, 0.2, 0, 0.085, 0.46, 0.02, null, false);
      const hour = k.mesh({ thick: 0, shadow: false, name: 'hour' });
      hour.position.z = 0.285;
      k.box(INK, 0, 0.3, 0, 0.055, 0.68, 0.02, null, false);
      k.dot(P.pink, 0, 0, 0.02, 0.085, 0.04);
      const min = k.mesh({ thick: 0, shadow: false, name: 'min' });
      min.position.z = 0.31;
      k.tube(col, [[0, 0.1, 0], [0.04, -0.3, 0], [-0.1, -0.65, 0], [0.1, -0.95, 0], [0.3, -1.08, 0]], 0.085, 14, 7);
      k.ball(col, 0.3, -1.08, 0, 0.1);
      const tail = k.mesh({ thick: 0.03, name: 'tail' });
      tail.position.set(0, -0.9, 0.1);
      root.add(hour, min, tail);
      return root;
    },
    anim(o) {
      const hour = need(o, 'hour'), min = need(o, 'min'), tail = need(o, 'tail');
      return (_dt, t) => {
        // starts at 6:07, one "minute" per second so toddlers can see it move
        const m = 7 + t;
        min.rotation.z = -(m / 60) * TAU;
        hour.rotation.z = -((6 + m / 60) / 12) * TAU;
        tail.rotation.z = Math.sin(t * 3.2) * 0.45;
      };
    },
  },

  mouse: {
    build(c) {
      const k = new Kit(c.low);
      const g = c.color ?? 0xaeb4c4;
      k.ball(g, 0, 0.27, 0, 0.3, 0.25, 0.46);
      k.cyl(g, 0, 0.23, 0.5, 0.035, 0.2, 0.34, [HALF, 0, 0], 10);
      k.dot(P.pink, 0, 0.23, 0.68, 0.055);
      for (const s of [-1, 1]) {
        k.ball(g, s * 0.2, 0.52, 0.24, 0.15, 0.15, 0.04, null, 10);
        k.dot(P.pink, s * 0.2, 0.52, 0.27, 0.095, 0.02);
        k.dot(INK, s * 0.12, 0.36, 0.47, 0.035);
        for (const z of [-0.2, 0.2]) k.cyl(DARK, s * 0.23, 0.09, z, 0.09, 0.09, 0.06, [0, 0, HALF], 8, false);
        k.torus(P.yellow, s * 0.09, 0.74, -0.1, 0.08, 0.025, null, TAU, false);
      }
      k.cyl(P.yellow, 0, 0.58, -0.1, 0.025, 0.025, 0.22, null, 6, false);
      k.tube(P.pink, [[0, 0.2, -0.42], [0.12, 0.25, -0.62], [-0.08, 0.35, -0.8], [0.05, 0.5, -0.92]], 0.025, 10, 5, false);
      return k.mesh({ thick: 0.025 });
    },
    anim(o, ph) {
      return (_dt, t) => {
        const u = t * 0.9 + ph;
        const su = Math.sin(u), cu = Math.cos(u);
        o.position.set(1.5 * su, 0, 1.5 * su * cu);
        o.rotation.y = Math.atan2(cu, Math.cos(2 * u));
        o.rotation.z = Math.sin(t * 13 + ph) * 0.06;
      };
    },
  },

  butterfly: {
    build(c) {
      const root = new THREE.Group();
      const col = c.color ?? P.purple;
      const k = new Kit(true);
      k.caps(DARK, 0, 0, 0, 0.035, 0.26, [HALF, 0, 0], false);
      k.dot(DARK, 0, 0.01, 0.2, 0.05);
      for (const s of [-1, 1]) k.tube(DARK, [[s * 0.02, 0.03, 0.22], [s * 0.07, 0.1, 0.3], [s * 0.12, 0.12, 0.36]], 0.008, 4, 3, false);
      root.add(k.mesh({ thick: 0, shadow: false }));
      for (const s of [-1, 1]) {
        k.flat(col, s * 0.22, 0, 0.09, 0.21, 0.18, s * 0.3);
        k.flat(lighten(col, 0.3), s * 0.16, 0, -0.14, 0.15, 0.13, -s * 0.3);
        k.flat(P.paper, s * 0.25, 0.004, 0.1, 0.07);
        k.flat(P.yellow, s * 0.16, 0.004, -0.15, 0.05);
        k.flat(P.paper, s * 0.25, -0.004, 0.1, 0.07);
        root.add(k.mesh({ thick: 0, shadow: false, double: true, name: s < 0 ? 'wl' : 'wr' }));
      }
      root.scale.setScalar(1.6);
      return root;
    },
    anim(o, ph) {
      const wl = need(o, 'wl'), wr = need(o, 'wr');
      return (_dt, t) => {
        const u = t * 0.8 + ph;
        o.position.set(Math.sin(u) * 1.2 + Math.sin(2.3 * u) * 0.4, Math.sin(1.7 * u) * 0.4, Math.cos(1.3 * u));
        o.rotation.y = Math.atan2(Math.cos(u) * 1.2 + 0.92 * Math.cos(2.3 * u), -1.3 * Math.sin(1.3 * u));
        const f = 0.25 + Math.sin(t * 14 + ph) * 0.75;
        wr.rotation.z = f;
        wl.rotation.z = -f;
      };
    },
  },

  swing: {
    build(c) {
      const root = new THREE.Group();
      const col = c.color ?? P.red;
      const k = new Kit(c.low);
      for (const sx of [-2.3, 2.3]) {
        for (const sz of [-1.3, 1.3]) {
          k.caps(col, sx, 1.95, sz / 2, 0.1, 4.1, [-Math.atan(sz / 3.9), 0, 0]);
          k.ball(DARK, sx, 0.06, sz, 0.16, 0.08, 0.16, null, 8, false);
        }
        k.cyl(col, sx, 1.3, 0, 0.06, 0.06, 1.73, [HALF, 0, 0], 8);
        k.ball(P.yellow, sx * 1.07, 3.9, 0, 0.17);
      }
      k.cyl(P.blue, 0, 3.9, 0, 0.11, 0.11, 4.9, [0, 0, HALF], 10);
      root.add(k.mesh({ thick: 0.04 }));
      [P.yellow, P.green].forEach((seat, i) => {
        for (const s of [-1, 1]) k.cyl(0xe8d8b0, s * 0.4, -1.45, 0, 0.025, 0.025, 2.9, null, 5, false);
        k.box(seat, 0, -2.93, 0, 1.0, 0.1, 0.42);
        const m = k.mesh({ thick: 0, name: `s${i}` });
        m.position.set(i ? 1.05 : -1.05, 3.9, 0);
        root.add(m);
      });
      return root;
    },
    anim(o, ph) {
      const a = need(o, 's0'), b = need(o, 's1');
      return (_dt, t) => {
        a.rotation.x = Math.sin(t * 1.7 + ph) * 0.55;
        b.rotation.x = Math.sin(t * 1.7 + ph + 2.1) * 0.4;
      };
    },
  },

  carousel: {
    build(c) {
      const k = new Kit(c.low);
      const col = c.color ?? P.blue;
      const wedge: number[] = [P.red, P.yellow, P.teal, P.pink];
      for (let i = 0; i < 8; i++) k.geo(new THREE.CylinderGeometry(2, 2, 0.18, 4, 1, false, (i * Math.PI) / 4, Math.PI / 4), wedge[i % 4], [0, 0.35, 0]);
      k.torus(col, 0, 0.35, 0, 2.0, 0.1, [HALF, 0, 0]);
      k.cyl(0x6f6688, 0, 0.13, 0, 0.5, 0.7, 0.26);
      k.cyl(col, 0, 1.0, 0, 0.16, 0.2, 1.2);
      k.ball(P.yellow, 0, 1.7, 0, 0.22);
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        const cx = Math.cos(a), cz = Math.sin(a);
        k.tube(P.paper, [[cx * 0.1, 1.35, cz * 0.1], [cx, 1.5, cz], [cx * 1.68, 1.25, cz * 1.68], [cx * 1.75, 0.44, cz * 1.75]], 0.06, 14, 6);
      }
      return k.mesh({ thick: 0.04 });
    },
    anim(o, ph) {
      return (_dt, t) => {
        o.rotation.y = t * 0.7 + ph;
      };
    },
  },
};
