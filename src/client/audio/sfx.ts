/**
 * Kici-Shooter 67 - every synthesized sound: SFX, weapon fire, cat vocals, loops
 * and the stand-ins used when a TTS voice file is missing.
 *
 * All recipes are plain functions of (kit, out, time), so the engine can pre-render
 * them through an OfflineAudioContext (loudness normalised to `lvl`) and the self
 * test can measure them. Nursery toy sounds on one side, MLG montage noise on the other.
 */
import type { SfxId, VoiceLine } from '../contracts';
import type { WeaponId } from '../../shared/types';
import { amp, bell, bq, burst, drive, gn, makeKit, noise, osc, perc, lfo, prng, tone, verb, vox, type Kit, type Recipe, type RecipeFn } from './kit';

type Extra = Partial<Pick<Recipe, 'g' | 'ch' | 'gap' | 'vary' | 'prio' | 'range'>>;

function R(dur: number, lvl: number, fn: RecipeFn, x: Extra = {}): Recipe {
  return { dur, lvl, g: 0.35, ...x, fn };
}

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------

/** Tiny bright click. */
function click(k: Kit, o: AudioNode, t: number, vol = 0.4, f = 3000): void {
  burst(k, o, t, { dur: 0.014, vol, type: 'highpass', f });
}

/** A row of bells, `step` seconds apart. */
function bells(k: Kit, o: AudioNode, t: number, notes: readonly number[], step: number, dur: number, vol: number, ratio = 3.5, index = 1.1): void {
  notes.forEach((f, i) => bell(k, o, t + i * step, f, dur, vol, ratio, index));
}

/** Dry path plus a reverb send into the same destination. */
function wet(k: Kit, o: AudioNode, size: 'room' | 'hall', amount: number): AudioNode {
  const g = gn(k, o);
  g.connect(verb(k, o, size, amount));
  return g;
}

/**
 * Air horn voice: stacked, slightly detuned saw + square per interval, bending up
 * into the note. Used by the meme stinger and by the battle music turnarounds.
 */
export function horn(k: Kit, o: AudioNode, t: number, f: number, dur: number, vol: number, ivls: readonly number[] = [1, 1.498]): void {
  const g = amp(k, o, t, [[0, 0], [0.012, vol], [Math.max(0.03, dur - 0.05), vol * 0.85], [dur, 0]]);
  const lp = bq(k, g, 'lowpass', t, [[0, 1800], [0.03, 4500], [dur, 3200]], 1.4);
  for (const m of ivls) {
    osc(k, gn(k, lp, 0.3), 'sawtooth', t, dur, [[0, f * m * 0.9], [0.04, f * m], [dur, f * m * 0.98]]);
    osc(k, gn(k, lp, 0.18), 'square', t, dur, [[0, f * m * 0.905], [0.04, f * m * 1.008], [dur, f * m * 0.975]]);
  }
}

/** Whoosh: band-passed noise sweeping up and down. */
function whoosh(k: Kit, o: AudioNode, t: number, dur: number, f0: number, f1: number, f2: number, vol = 0.5, q = 1.1): void {
  burst(k, o, t, { dur, vol, f: [[0, f0], [dur * 0.45, f1], [dur, f2]], q, a: dur * 0.35, pink: true });
}

/** Low thud. */
function thud(k: Kit, o: AudioNode, t: number, f: number, dur: number, vol = 0.6): void {
  tone(k, o, t, { f: [[0, f * 2.2], [dur * 0.25, f], [dur, f * 0.6]], dur, vol, a: 0.002 });
}

const C5 = 523.25;
const D5 = 587.33;
const E5 = 659.25;
const G5 = 783.99;
const A5 = 880;
const B5 = 987.77;
const C6 = 1046.5;
const D6 = 1174.66;
const E6 = 1318.51;
const G6 = 1567.98;
const C7 = 2093;

// ---------------------------------------------------------------------------
// SFX
// ---------------------------------------------------------------------------

export const SFX: Record<SfxId, Recipe> = {
  // ---- ui: soft pops, paper, music box ----------------------------------------------------
  ui_hover: R(0.07, 0.05, (k, o, t) => tone(k, o, t, { f: [[0, 640], [0.04, 900]], dur: 0.05, vol: 0.4 }), { gap: 0.03, prio: 0 }),
  ui_click: R(0.1, 0.09, (k, o, t) => {
    tone(k, o, t, { f: [[0, 560], [0.06, 300]], dur: 0.08, vol: 0.5 });
    click(k, o, t, 0.2);
  }),
  ui_back: R(0.14, 0.08, (k, o, t) => tone(k, o, t, { type: 'triangle', f: [[0, 430], [0.1, 230]], dur: 0.12, vol: 0.5 })),
  ui_page: R(0.45, 0.09, (k, o, t) => {
    whoosh(k, o, t, 0.3, 900, 3800, 1500, 0.5, 0.9);
    burst(k, o, t + 0.14, { dur: 0.2, vol: 0.3, type: 'highpass', f: [[0, 2500], [0.2, 5000]], a: 0.05 });
    click(k, o, t + 0.31, 0.12, 1500);
  }),
  ui_error: R(0.3, 0.09, (k, o, t) => {
    const lp = bq(k, o, 'lowpass', t, 1100, 0.7);
    tone(k, lp, t, { type: 'square', f: 196, dur: 0.1, vol: 0.4, hold: 0.05 });
    tone(k, lp, t + 0.12, { type: 'square', f: 147, dur: 0.15, vol: 0.4, hold: 0.08 });
  }),
  ui_levelup: R(1.5, 0.13, (k, o, t) => {
    const w = wet(k, o, 'room', 0.3);
    bells(k, w, t, [C5, E5, G5, C6, E6], 0.07, 0.5, 0.3, 2, 0.9);
    bells(k, w, t + 0.38, [C6, E6, G6], 0, 1.0, 0.2, 3.5, 0.9);
  }),
  ui_unlock: R(1.1, 0.12, (k, o, t) => {
    const w = wet(k, o, 'room', 0.3);
    bells(k, w, t, [E6, A5 * 2, C7, E6 * 2], 0.045, 0.6, 0.25, 3.5, 0.8);
    burst(k, w, t, { dur: 0.5, vol: 0.08, type: 'highpass', f: 7000, a: 0.1 });
  }),
  ui_vote: R(0.25, 0.09, (k, o, t) => {
    tone(k, o, t, { f: 660, dur: 0.07, vol: 0.4 });
    tone(k, o, t + 0.08, { f: 990, dur: 0.12, vol: 0.4 });
  }),
  ui_chat: R(0.2, 0.07, (k, o, t) => bell(k, o, t, 880, 0.16, 0.4, 2, 0.6)),
  // ---- Christmas event ----------------------------------------------------------------------
  xmas_star: R(2.7, 0.15, (k, o, t) => {
    const w = wet(k, o, 'room', 0.45);
    // the star climbs up: two celesta runs, the second one chasing the first
    bells(k, w, t, [C5, E5, G5, A5, C6, D6, E6, G6, A5 * 2, C7, D6 * 2, E6 * 2], 0.085, 0.75, 0.24, 2, 0.9);
    bells(k, w, t + 0.3, [G5, C6, D6, G6, C7, E6 * 2, G6 * 2], 0.1, 0.5, 0.1, 3.5, 0.8);
    bells(k, w, t + 1.02, [C6, E6, G6, C7], 0.012, 1.1, 0.2, 3.5, 0.9);
    burst(k, w, t + 0.2, { dur: 1.3, vol: 0.07, type: 'highpass', f: [[0, 5000], [1.2, 9000]], a: 0.7 });
    // sleigh bells trot away
    for (let i = 0; i < 6; i++) burst(k, w, t + 1.05 + i * 0.13, { dur: 0.1, vol: (i & 1 ? 0.12 : 0.22) * (1 - i * 0.1), f: 7600, q: 2.5 });
    // and the star turns out to be a kitten
    vox(k, w, t + 1.86, {
      dur: 0.42, vol: 0.5, f0: [[0, 620], [0.1, 900], [0.42, 560]], f1: [[0, 420], [0.12, 1050], [0.42, 480]], f2: [[0, 2300], [0.12, 1700], [0.42, 1100]],
      env: [[0, 0], [0.05, 0.8], [0.2, 1], [0.42, 0]],
    });
    bell(k, w, t + 2.26, C7, 0.35, 0.16, 3.5, 0.7);
  }, { ch: 2, gap: 1, prio: 2 }),
  xmas_bombka: R(0.26, 0.09, (k, o, t) => {
    bell(k, o, t, E6 * 2, 0.2, 0.35, 2.76, 0.7, 0.001);
    bell(k, o, t + 0.018, 3729, 0.13, 0.2, 1.41, 0.5, 0.001);
    click(k, o, t, 0.12, 6500);
  }, { gap: 0.045, vary: 0.05 }),
  ui_countdown: R(0.2, 0.11, (k, o, t) => tone(k, o, t, { f: 660, dur: 0.15, vol: 0.5, hold: 0.06 })),
  ui_go: R(0.7, 0.14, (k, o, t) => {
    tone(k, o, t, { f: 1320, dur: 0.45, vol: 0.4, hold: 0.15 });
    bell(k, o, t, 1980, 0.6, 0.25, 2, 0.8);
    bell(k, o, t, 660, 0.5, 0.25, 2, 0.8);
  }),

  // ---- player: soft paws ---------------------------------------------------------------------
  step: R(0.1, 0.06, (k, o, t) => {
    burst(k, o, t, { dur: 0.07, vol: 0.6, type: 'lowpass', f: 480, pink: true, a: 0.004 });
    tone(k, o, t, { f: [[0, 120], [0.05, 70]], dur: 0.06, vol: 0.4 });
  }, { gap: 0.07, vary: 0.14, prio: 0 }),
  step_soft: R(0.1, 0.035, (k, o, t) => burst(k, o, t, { dur: 0.07, vol: 0.6, type: 'lowpass', f: 260, pink: true, a: 0.008 }), { gap: 0.07, vary: 0.14, prio: 0 }),
  jump: R(0.25, 0.1, (k, o, t) => {
    const g = gn(k, o, 0);
    perc(g.gain, t, 0.5, 0.005, 0.2);
    const os = osc(k, g, 'sine', t, 0.2, [[0, 190], [0.07, 330], [0.18, 520]]);
    lfo(k, os.frequency, t, 0.2, 26, [[0, 0], [0.06, 22], [0.2, 6]]);
    tone(k, o, t, { type: 'triangle', f: [[0, 380], [0.1, 760]], dur: 0.1, vol: 0.1 });
  }, { vary: 0.06 }),
  double_jump: R(0.3, 0.1, (k, o, t) => {
    tone(k, o, t, { f: [[0, 420], [0.08, 900]], dur: 0.1, vol: 0.45 });
    tone(k, o, t + 0.07, { f: [[0, 640], [0.1, 1400]], dur: 0.14, vol: 0.45 });
    bell(k, o, t + 0.12, C7, 0.15, 0.12, 2, 0.6);
  }, { vary: 0.05 }),
  land: R(0.15, 0.08, (k, o, t) => {
    burst(k, o, t, { dur: 0.09, vol: 0.6, type: 'lowpass', f: 340, pink: true });
    thud(k, o, t, 85, 0.09, 0.5);
  }, { vary: 0.1, prio: 0 }),
  land_hard: R(0.32, 0.13, (k, o, t) => {
    thud(k, o, t, 62, 0.22, 0.8);
    burst(k, o, t, { dur: 0.14, vol: 0.5, type: 'lowpass', f: 600, pink: true });
    tone(k, o, t + 0.03, { f: [[0, 950], [0.06, 620]], dur: 0.07, vol: 0.1 });
  }, { vary: 0.08 }),
  hurt: R(0.3, 0.16, (k, o, t) => vox(k, o, t, {
    dur: 0.24, f0: [[0, 640], [0.05, 930], [0.24, 540]], f1: [[0, 950], [0.24, 720]], f2: [[0, 2500], [0.24, 1900]], f3: 3400,
    env: [[0, 0], [0.015, 1], [0.12, 0.8], [0.24, 0]], vol: 0.7, breath: 0.1,
  }), { vary: 0.08 }),
  death: R(1.15, 0.16, (k, o, t) => {
    const w = wet(k, o, 'room', 0.2);
    vox(k, w, t, {
      dur: 0.8, f0: [[0, 560], [0.1, 720], [0.8, 290]], f1: [[0, 500], [0.15, 950], [0.8, 430]], f2: [[0, 1900], [0.15, 2300], [0.8, 1000]],
      env: [[0, 0], [0.05, 0.9], [0.4, 1], [0.8, 0]], vol: 0.7, vib: [6, 30], breath: 0.06,
    });
    const g = gn(k, w, 0);
    perc(g.gain, t + 0.15, 0.22, 0.05, 0.85, 0.3);
    const os = osc(k, g, 'sine', t + 0.15, 0.85, [[0, 1500], [0.85, 360]]);
    lfo(k, os.frequency, t + 0.15, 0.85, 7, 18);
  }, { prio: 2 }),
  respawn: R(1.0, 0.12, (k, o, t) => {
    const w = wet(k, o, 'room', 0.3);
    bells(k, w, t, [G5, C6, E6, G6, C7], 0.05, 0.45, 0.25, 3.5, 0.8);
    burst(k, w, t, { dur: 0.35, vol: 0.08, type: 'highpass', f: [[0, 3000], [0.35, 9000]], a: 0.15 });
  }),
  reload: R(0.42, 0.11, (k, o, t) => {
    click(k, o, t, 0.5, 2500);
    tone(k, o, t, { type: 'square', f: [[0, 190], [0.03, 90]], dur: 0.04, vol: 0.3 });
    burst(k, o, t + 0.07, { dur: 0.14, vol: 0.25, f: [[0, 1200], [0.14, 2400]], q: 1.5, a: 0.03 });
    click(k, o, t + 0.27, 0.6, 2000);
    tone(k, o, t + 0.27, { type: 'triangle', f: [[0, 420], [0.04, 180]], dur: 0.05, vol: 0.35 });
  }, { vary: 0.04 }),
  reload_done: R(0.25, 0.1, (k, o, t) => {
    click(k, o, t, 0.5, 2200);
    click(k, o, t + 0.06, 0.6, 3000);
    bell(k, o, t + 0.06, 1800, 0.15, 0.15, 7.1, 0.5);
  }),
  switch: R(0.16, 0.08, (k, o, t) => {
    whoosh(k, o, t, 0.09, 1200, 2600, 1800, 0.4);
    click(k, o, t + 0.08, 0.5, 2400);
  }, { vary: 0.05 }),
  dry: R(0.06, 0.07, (k, o, t) => {
    tone(k, o, t, { type: 'square', f: 900, dur: 0.014, vol: 0.3 });
    click(k, o, t, 0.5, 4000);
  }, { gap: 0.12 }),
  zoom: R(0.2, 0.07, (k, o, t) => {
    tone(k, bq(k, o, 'lowpass', t, 2400, 1), t, { type: 'triangle', f: [[0, 300], [0.12, 950]], dur: 0.14, vol: 0.5 });
    click(k, o, t + 0.13, 0.3, 3500);
  }),

  // ---- combat feedback -------------------------------------------------------------------------
  hit: R(0.07, 0.2, (k, o, t) => {
    tone(k, o, t, { type: 'square', f: [[0, 2200], [0.03, 1500]], dur: 0.035, vol: 0.5, a: 0.001 });
    click(k, o, t, 0.5, 5000);
  }, { gap: 0.025, vary: 0.02, prio: 2 }),
  hit_head: R(0.4, 0.2, (k, o, t) => {
    bell(k, o, t, 2640, 0.3, 0.5, 3.5, 0.7);
    bell(k, o, t, 3960, 0.22, 0.25, 2, 0.5);
    click(k, o, t, 0.5, 5000);
  }, { gap: 0.025, prio: 2 }),
  // The cash register "ka-ching" plays scale degrees 6 - 7 - 1. Of course it does.
  kill: R(1.0, 0.2, (k, o, t) => {
    const w = wet(k, o, 'room', 0.25);
    burst(k, w, t, { dur: 0.05, vol: 0.3, type: 'highpass', f: 6000 });
    bell(k, w, t, A5 * 2, 0.2, 0.4, 3.5, 0.9);
    bell(k, w, t + 0.07, B5 * 2, 0.2, 0.4, 3.5, 0.9);
    bell(k, w, t + 0.14, C7, 0.75, 0.5, 3.5, 0.9);
    bell(k, w, t + 0.14, C7 * 1.5, 0.6, 0.2, 2, 0.6);
  }, { prio: 2 }),
  impact: R(0.08, 0.09, (k, o, t) => {
    burst(k, o, t, { dur: 0.04, vol: 0.6, f: 1400, q: 0.9 });
    tone(k, o, t, { f: [[0, 280], [0.04, 120]], dur: 0.045, vol: 0.4 });
  }, { gap: 0.03, vary: 0.18, prio: 0 }),
  impact_water: R(0.13, 0.08, (k, o, t) => {
    tone(k, o, t, { f: [[0, 900], [0.04, 1900]], dur: 0.045, vol: 0.5 });
    tone(k, o, t + 0.035, { f: [[0, 620], [0.05, 1500]], dur: 0.06, vol: 0.35 });
    burst(k, o, t, { dur: 0.04, vol: 0.2, type: 'highpass', f: 3500 });
  }, { gap: 0.03, vary: 0.18, prio: 0 }),
  whiz: R(0.2, 0.1, (k, o, t) => {
    burst(k, o, t, { dur: 0.15, vol: 0.5, f: [[0, 3400], [0.15, 700]], q: 3, a: 0.03 });
    tone(k, o, t, { f: [[0, 1900], [0.14, 600]], dur: 0.14, vol: 0.12, a: 0.03 });
  }, { gap: 0.06, vary: 0.15, prio: 0 }),
  melee_swing: R(0.28, 0.11, (k, o, t) => whoosh(k, o, t, 0.24, 450, 1700, 380, 0.6), { vary: 0.08 }),
  melee_hit: R(0.3, 0.2, (k, o, t) => {
    tone(k, o, t, { f: [[0, 270], [0.1, 130]], dur: 0.13, vol: 0.7, a: 0.001 });
    tone(k, o, t, { type: 'triangle', f: [[0, 560], [0.05, 300]], dur: 0.06, vol: 0.3 });
    tone(k, o, t + 0.05, { f: [[0, 1300], [0.04, 2000], [0.13, 1100]], dur: 0.14, vol: 0.3, a: 0.01 });
  }, { vary: 0.05, prio: 2 }),

  // ---- world -----------------------------------------------------------------------------------
  explosion: R(1.7, 0.33, (k, o, t) => {
    const w = wet(k, o, 'hall', 0.35);
    const d = drive(k, gn(k, w, 0.7), 4);
    tone(k, d, t, { f: [[0, 160], [0.08, 70], [0.6, 30]], dur: 0.8, vol: 0.9, a: 0.002, hold: 0.05 });
    burst(k, w, t, { dur: 1.1, vol: 0.5, type: 'lowpass', f: [[0, 5000], [0.15, 1400], [1.1, 180]], pink: true, a: 0.003 });
    burst(k, w, t, { dur: 0.06, vol: 0.6, type: 'highpass', f: 1800 });
    for (let i = 0; i < 4; i++) burst(k, w, t + 0.12 + i * 0.09, { dur: 0.08, vol: 0.14, f: 900 + i * 500, q: 2 });
  }, { ch: 2, range: 2.2, prio: 2, vary: 0.06 }),
  poop_splat: R(0.55, 0.2, (k, o, t) => {
    burst(k, o, t, { dur: 0.2, vol: 0.7, type: 'lowpass', f: [[0, 1400], [0.2, 240]], pink: true, a: 0.004 });
    for (let i = 0; i < 4; i++) tone(k, o, t + 0.03 + i * 0.045, { f: [[0, 380 + i * 90], [0.04, 900 + i * 120]], dur: 0.05, vol: 0.2 });
    const g = amp(k, o, t + 0.16, [[0, 0], [0.02, 0.35], [0.2, 0.25], [0.3, 0]]);
    const am = gn(k, g, 0.6);
    lfo(k, am.gain, t + 0.16, 0.3, 36, 0.4, 'sawtooth');
    osc(k, bq(k, am, 'lowpass', t, 480, 2), 'sawtooth', t + 0.16, 0.3, [[0, 98], [0.3, 66]]);
  }, { range: 1.4, vary: 0.1 }),
  mine_arm: R(0.3, 0.1, (k, o, t) => {
    const lp = bq(k, o, 'lowpass', t, 3200, 0.7);
    tone(k, lp, t, { type: 'square', f: 1480, dur: 0.07, vol: 0.4, hold: 0.04 });
    tone(k, lp, t + 0.12, { type: 'square', f: 1480, dur: 0.09, vol: 0.4, hold: 0.05 });
  }),
  mine_plant: R(0.2, 0.1, (k, o, t) => {
    burst(k, o, t, { dur: 0.13, vol: 0.6, f: [[0, 800], [0.13, 280]], q: 1.4, pink: true, a: 0.01 });
    tone(k, o, t, { f: [[0, 230], [0.1, 105]], dur: 0.11, vol: 0.4 });
  }),
  throw: R(0.22, 0.1, (k, o, t) => whoosh(k, o, t, 0.18, 600, 2300, 1400, 0.6), { vary: 0.08 }),
  bounce: R(0.16, 0.09, (k, o, t) => {
    tone(k, o, t, { f: [[0, 330], [0.04, 160], [0.12, 270]], dur: 0.13, vol: 0.6 });
    burst(k, o, t, { dur: 0.03, vol: 0.2, type: 'lowpass', f: 900 });
  }, { gap: 0.05, vary: 0.12, prio: 0 }),
  pickup_health: R(0.32, 0.14, (k, o, t) => {
    tone(k, o, t, { f: [[0, 300], [0.1, 950]], dur: 0.11, vol: 0.45, a: 0.02 });
    bell(k, o, t + 0.1, 1245, 0.18, 0.45, 2, 0.7);
  }),
  pickup_ammo: R(0.32, 0.14, (k, o, t) => {
    const r = prng(11);
    for (let i = 0; i < 6; i++) burst(k, o, t + i * 0.035 + r() * 0.012, { dur: 0.025, vol: 0.3 + r() * 0.25, f: 2600 + r() * 1800, q: 3 });
    click(k, o, t + 0.24, 0.5, 2000);
    tone(k, o, t + 0.24, { type: 'triangle', f: [[0, 500], [0.04, 240]], dur: 0.05, vol: 0.3 });
  }),
  pickup_armor: R(0.28, 0.14, (k, o, t) => {
    burst(k, o, t, { dur: 0.11, vol: 0.7, type: 'lowpass', f: 520, pink: true });
    thud(k, o, t, 110, 0.12, 0.5);
    burst(k, o, t + 0.05, { dur: 0.1, vol: 0.25, f: 950, q: 1.5, pink: true, a: 0.02 });
  }),
  pickup_powerup: R(1.2, 0.17, (k, o, t) => {
    const w = wet(k, o, 'room', 0.35);
    bells(k, w, t, [C5, E5, G5, B5, D6, G6, C7], 0.055, 0.5, 0.3, 2, 1.0);
    burst(k, w, t, { dur: 0.6, vol: 0.07, type: 'highpass', f: [[0, 2500], [0.6, 9000]], a: 0.3 });
  }, { prio: 2 }),
  pickup_super: R(2.3, 0.2, (k, o, t) => {
    const w = wet(k, o, 'hall', 0.5);
    const env: [number, number][] = [[0, 0], [0.9, 1], [1.3, 0.8], [1.8, 0]];
    [130.8, 196, 329.6, 392].forEach((f, i) => vox(k, w, t, {
      dur: 1.8, f0: f, f1: [[0, 500], [0.9, 780]], f2: [[0, 950], [0.9, 1250]], f3: 2700, env, vol: 0.3, vib: [5 + i * 0.4, 12], breath: 0.03, q: 5,
    }));
    bells(k, w, t + 0.7, [C6, E6, G6, C7, E6 * 2], 0.09, 0.7, 0.14, 3.5, 0.8);
  }, { ch: 2, prio: 2, range: 1.5 }),
  jumppad: R(0.5, 0.15, (k, o, t) => {
    const g = gn(k, o, 0);
    perc(g.gain, t, 0.55, 0.004, 0.42, 0.05);
    const os = osc(k, g, 'sine', t, 0.42, [[0, 130], [0.1, 300], [0.42, 760]]);
    lfo(k, os.frequency, t, 0.42, 23, [[0, 60], [0.42, 8]]);
    tone(k, o, t, { type: 'triangle', f: [[0, 90], [0.07, 240]], dur: 0.09, vol: 0.4 });
  }),
  teleport: R(0.65, 0.15, (k, o, t) => {
    const w = wet(k, o, 'room', 0.3);
    const g = gn(k, w, 0);
    perc(g.gain, t, 0.45, 0.03, 0.5, 0.12);
    const os = osc(k, g, 'sine', t, 0.5, [[0, 420], [0.22, 1700], [0.5, 300]]);
    lfo(k, os.frequency, t, 0.5, 31, [[0, 220], [0.5, 40]]);
    burst(k, w, t, { dur: 0.45, vol: 0.1, type: 'highpass', f: 5000, a: 0.2 });
  }),
  pickup_spawn: R(0.4, 0.09, (k, o, t) => {
    tone(k, o, t, { f: [[0, 500], [0.07, 1050]], dur: 0.08, vol: 0.4 });
    bell(k, o, t + 0.06, G6, 0.3, 0.3, 3.5, 0.7);
  }, { prio: 0 }),

  // ---- abilities ---------------------------------------------------------------------------------
  // Nine lives: nine notes.
  ab_nine_lives: R(1.4, 0.17, (k, o, t) => {
    const w = wet(k, o, 'hall', 0.4);
    bells(k, w, t, [C5, D5, E5, G5, A5, C6, D6, E6, G6], 0.06, 0.6, 0.25, 2, 0.9);
    const g = amp(k, w, t, [[0, 0], [0.5, 0.12], [1.2, 0]]);
    osc(k, g, 'triangle', t, 1.2, C5);
    osc(k, g, 'triangle', t, 1.2, G5);
  }),
  ab_belly_bounce: R(0.8, 0.28, (k, o, t) => {
    const w = wet(k, o, 'room', 0.25);
    tone(k, drive(k, gn(k, w, 0.6), 3), t, { f: [[0, 150], [0.06, 62], [0.4, 36]], dur: 0.45, vol: 0.9, a: 0.002 });
    burst(k, w, t, { dur: 0.25, vol: 0.4, type: 'lowpass', f: [[0, 2600], [0.25, 300]], pink: true });
    const g = gn(k, w, 0);
    perc(g.gain, t + 0.05, 0.35, 0.01, 0.5);
    const os = osc(k, g, 'sine', t + 0.05, 0.5, [[0, 150], [0.5, 560]]);
    lfo(k, os.frequency, t + 0.05, 0.5, 18, [[0, 50], [0.5, 5]]);
  }, { range: 1.6, prio: 2 }),
  ab_zoomies: R(0.75, 0.17, (k, o, t) => {
    const g = amp(k, o, t, [[0, 0], [0.05, 0.5], [0.5, 0.45], [0.65, 0]]);
    const am = gn(k, g, 0.6);
    lfo(k, am.gain, t, 0.65, [[0, 22], [0.6, 70]], 0.4, 'sawtooth');
    osc(k, bq(k, am, 'lowpass', t, [[0, 500], [0.6, 2600]], 2), 'sawtooth', t, 0.65, [[0, 85], [0.6, 430]]);
    whoosh(k, o, t + 0.1, 0.55, 400, 4200, 2500, 0.4);
  }),
  ab_red_dot: R(1.3, 0.16, (k, o, t) => {
    const w = wet(k, o, 'hall', 0.35);
    tone(k, bq(k, w, 'lowpass', t, 5000, 0.7), t, { type: 'sawtooth', f: [[0, 2600], [0.12, 320]], dur: 0.13, vol: 0.4 });
    bell(k, w, t + 0.14, 1480, 0.7, 0.45, 2, 0.5, 0.004);
    bell(k, w, t + 0.5, 1480, 0.6, 0.16, 2, 0.5, 0.004);
  }),
  ab_herring_rain: R(1.4, 0.16, (k, o, t) => {
    for (let i = 0; i < 3; i++) {
      const at = t + i * 0.17;
      const g = gn(k, o, 0);
      perc(g.gain, at, 0.35 - i * 0.07, 0.08, 1.0, 0.4);
      const os = osc(k, g, 'sine', at, 1.0, [[0, 2600 - i * 250], [1.0, 480]]);
      lfo(k, os.frequency, at, 1.0, 9, 30);
    }
    burst(k, o, t, { dur: 1.1, vol: 0.06, f: [[0, 5000], [1.1, 900]], q: 2, a: 0.3 });
  }, { range: 1.6 }),
  ab_box: R(0.6, 0.14, (k, o, t) => {
    const r = prng(23);
    for (let i = 0; i < 7; i++) burst(k, o, t + i * 0.055 + r() * 0.02, { dur: 0.05 + r() * 0.05, vol: 0.25 + r() * 0.3, f: 600 + r() * 1100, q: 1.2, pink: true, a: 0.012 });
    thud(k, o, t + 0.42, 120, 0.12, 0.5);
    burst(k, o, t + 0.42, { dur: 0.09, vol: 0.5, type: 'lowpass', f: 600, pink: true });
  }),
  ab_milk_bowl: R(1.0, 0.14, (k, o, t) => {
    const g = amp(k, o, t, [[0, 0], [0.06, 0.5], [0.42, 0.4], [0.55, 0]]);
    const am = gn(k, g, 0.6);
    lfo(k, am.gain, t, 0.55, 17, 0.35);
    noise(k, bq(k, am, 'bandpass', t, [[0, 2200], [0.5, 800]], 2.5), t, 0.55);
    tone(k, o, t + 0.1, { f: [[0, 300], [0.4, 620]], dur: 0.42, vol: 0.12, a: 0.1 });
    bell(k, o, t + 0.56, 1760, 0.35, 0.4, 2, 0.6);
    tone(k, o, t + 0.56, { f: [[0, 900], [0.05, 1600]], dur: 0.06, vol: 0.25 });
  }),
  ab_ready: R(0.6, 0.09, (k, o, t) => {
    bell(k, o, t, E6, 0.5, 0.4, 2, 0.7);
    bell(k, o, t + 0.01, B5 * 2, 0.4, 0.15, 2, 0.5);
  }),

  // ---- meme stingers -----------------------------------------------------------------------------
  airhorn: R(1.55, 0.3, (k, o, t) => {
    const w = wet(k, o, 'room', 0.22);
    const d = gn(k, drive(k, gn(k, w, 0.55), 2.5), 0.9);
    for (const [at, dur] of [[0, 0.15], [0.19, 0.15], [0.38, 0.85]]) {
      horn(k, d, t + at, 466, dur, 0.7, [1, 1.26]);
      horn(k, d, t + at, 466 * 1.5, dur, 0.3, [1]);
    }
  }, { ch: 2, prio: 2, gap: 0.1 }),
  vine_boom: R(2.2, 0.32, (k, o, t) => {
    const w = wet(k, o, 'hall', 0.7);
    tone(k, drive(k, gn(k, w, 0.6), 5), t, { f: [[0, 120], [0.05, 62], [0.7, 36]], dur: 0.9, vol: 0.9, a: 0.002, hold: 0.06 });
    burst(k, w, t, { dur: 0.3, vol: 0.5, type: 'lowpass', f: 240, pink: true });
    burst(k, w, t, { dur: 0.05, vol: 0.25, f: 900, q: 1 });
  }, { ch: 2, prio: 2 }),
  sad_trombone: R(2.4, 0.22, (k, o, t) => {
    const w = wet(k, o, 'room', 0.25);
    [[233, 0, 0.34], [220, 0.38, 0.34], [208, 0.76, 0.34], [196, 1.14, 0.98]].forEach(([f, at, d], i) => {
      const last = i === 3;
      const g = amp(k, w, t + at, [[0, 0], [0.03, 0.5], [d * 0.8, 0.42], [d, 0]]);
      const lp = bq(k, g, 'lowpass', t + at, [[0, 500], [0.07, 1700], [d, last ? 450 : 700]], 3);
      const os = osc(k, lp, 'sawtooth', t + at, d, [[0, f * 1.02], [0.05, f], [d, f * (last ? 0.93 : 0.985)]]);
      if (last) {
        lfo(k, os.detune, t + at, d, 5.5, [[0, 0], [d * 0.3, 10], [d, 45]]);
        lfo(k, lp.frequency, t + at, d, 5.5, 250);
      }
    });
  }, { prio: 2 }),
  bruh: R(0.5, 0.22, (k, o, t) => vox(k, o, t, {
    dur: 0.4, f0: [[0, 118], [0.4, 84]], f1: [[0, 300], [0.08, 560], [0.4, 440]], f2: [[0, 900], [0.08, 1050], [0.4, 900]],
    env: [[0, 0], [0.03, 1], [0.25, 0.8], [0.4, 0]], vol: 0.8, growl: [42, 0.5], tone: 3000, q: 5,
  }), { prio: 2 }),
  wow: R(0.7, 0.2, (k, o, t) => vox(k, o, t, {
    dur: 0.6, f0: [[0, 190], [0.25, 310], [0.6, 160]], f1: [[0, 330], [0.25, 800], [0.6, 340]], f2: [[0, 780], [0.25, 1250], [0.6, 700]],
    env: [[0, 0], [0.06, 0.8], [0.3, 1], [0.6, 0]], vol: 0.8, vib: [5, 15], q: 6,
  }), { prio: 2 }),
  // o - i - i - a - i, fast, with a cat-like nasal buzz.
  oiia: R(0.8, 0.2, (k, o, t) => {
    const s = 0.125;
    const f1: [number, number][] = [];
    const f2: [number, number][] = [];
    const env: [number, number][] = [[0, 0]];
    [[480, 900], [320, 2700], [320, 2800], [950, 1500], [320, 2700]].forEach(([a, b], i) => {
      f1.push([i * s, a], [i * s + s * 0.8, a]);
      f2.push([i * s, b], [i * s + s * 0.8, b]);
      env.push([i * s + 0.015, 1], [i * s + s * 0.7, 0.7], [i * s + s * 0.95, 0.15]);
    });
    env.push([5 * s + 0.03, 0]);
    vox(k, o, t, { dur: 5 * s + 0.04, f0: [[0, 620], [2 * s, 780], [3 * s, 560], [5 * s, 820]], f1, f2, f3: 3600, env, vol: 0.8, q: 8, breath: 0.04 });
  }, { prio: 2 }),
  happy: R(0.75, 0.17, (k, o, t) => {
    const lp = bq(k, o, 'lowpass', t, 3600, 0.7);
    [[C5, E5], [D5, 740], [E5, A5]].forEach(([a, b], i) => {
      tone(k, lp, t + i * 0.2, { type: 'square', f: [[0, a * 0.94], [0.03, a]], dur: 0.09, vol: 0.4 });
      tone(k, lp, t + i * 0.2 + 0.09, { type: 'square', f: [[0, b * 0.94], [0.03, b]], dur: 0.11, vol: 0.4 });
    });
  }, { prio: 2 }),
  chipi: R(0.85, 0.16, (k, o, t) => {
    const w = wet(k, o, 'room', 0.2);
    [[G5, 0], [E5, 0.12], [G5, 0.24], [C6, 0.36]].forEach(([f, at]) => bell(k, w, t + at, f, 0.3, 0.45, 2, 0.9));
    bell(k, w, t + 0.36, C7, 0.35, 0.12, 2, 0.6);
  }, { prio: 2 }),
  record_scratch: R(0.5, 0.2, (k, o, t) => {
    burst(k, o, t, { dur: 0.42, vol: 0.6, f: [[0, 900], [0.08, 3200], [0.16, 700], [0.26, 2600], [0.42, 300]], q: 2.5, a: 0.01, hold: 0.25 });
    tone(k, bq(k, o, 'lowpass', t, 2500, 1), t, { type: 'sawtooth', f: [[0, 400], [0.08, 1500], [0.16, 300], [0.26, 1100], [0.42, 120]], dur: 0.42, vol: 0.25, hold: 0.2 });
  }, { prio: 2 }),
  tada: R(1.6, 0.24, (k, o, t) => {
    const w = wet(k, o, 'hall', 0.35);
    const hit = (at: number, d: number, notes: number[], vol: number): void => {
      const g = amp(k, w, t + at, [[0, 0], [0.015, vol], [d * 0.7, vol * 0.75], [d, 0]]);
      const lp = bq(k, g, 'lowpass', t + at, [[0, 900], [0.04, 3400], [d, 1500]], 1);
      for (const f of notes) {
        osc(k, lp, 'sawtooth', t + at, d, f);
        osc(k, gn(k, lp, 0.5), 'sawtooth', t + at, d, f * 1.006);
      }
    };
    hit(0, 0.13, [261.6, 329.6, 392], 0.2);
    hit(0.17, 1.0, [261.6, 329.6, 392, C5, E5], 0.2);
    burst(k, w, t + 0.17, { dur: 0.9, vol: 0.15, type: 'highpass', f: 6000, a: 0.005 });
    thud(k, w, t + 0.17, 70, 0.3, 0.5);
  }, { ch: 2, prio: 2 }),
  rimshot: R(1.1, 0.2, (k, o, t) => {
    burst(k, o, t, { dur: 0.12, vol: 0.5, f: 2100, q: 0.6 });
    tone(k, o, t, { type: 'triangle', f: [[0, 250], [0.07, 180]], dur: 0.09, vol: 0.4 });
    thud(k, o, t + 0.16, 70, 0.2, 0.8);
    burst(k, o, t + 0.36, { dur: 0.65, vol: 0.35, type: 'highpass', f: 6500, a: 0.002 });
    tone(k, o, t + 0.36, { type: 'triangle', f: 820, dur: 0.03, vol: 0.3 });
  }, { prio: 2 }),
  fart: R(0.5, 0.18, (k, o, t) => {
    const g = amp(k, o, t, [[0, 0], [0.02, 0.6], [0.3, 0.5], [0.44, 0]]);
    const am = gn(k, g, 0.6);
    lfo(k, am.gain, t, 0.44, [[0, 36], [0.44, 22]], 0.4, 'sawtooth');
    const os = osc(k, bq(k, am, 'lowpass', t, [[0, 750], [0.44, 320]], 2), 'sawtooth', t, 0.44, [[0, 92], [0.12, 128], [0.3, 84], [0.44, 58]]);
    lfo(k, os.frequency, t, 0.44, 31, 12, 'square');
  }, { vary: 0.2, prio: 2 }),
};

// ---------------------------------------------------------------------------
// Weapons - all normalised to about the same loudness.
// ---------------------------------------------------------------------------

const W_LVL = 0.25;

export const WEAPON_SFX: Record<WeaponId, Recipe> = {
  miauk47: R(0.24, W_LVL, (k, o, t) => {
    burst(k, o, t, { dur: 0.055, vol: 0.9, f: 1800, q: 0.5, a: 0.001 });
    tone(k, o, t, { type: 'square', f: [[0, 250], [0.06, 70]], dur: 0.07, vol: 0.5, a: 0.001 });
    burst(k, drive(k, gn(k, o, 0.3), 6), t + 0.015, { dur: 0.15, vol: 0.5, f: [[0, 3600], [0.15, 1800]], q: 2.5 });
  }, { vary: 0.05, gap: 0.03, range: 1.7 }),
  klebkomiot: R(0.13, W_LVL * 0.85, (k, o, t) => {
    burst(k, o, t, { dur: 0.05, vol: 0.7, f: [[0, 1000], [0.05, 380]], q: 1, pink: true, a: 0.004 });
    tone(k, o, t, { f: [[0, 210], [0.05, 90]], dur: 0.06, vol: 0.6 });
  }, { vary: 0.07, gap: 0.025, range: 1.5 }),
  psikacze: R(0.14, W_LVL * 0.8, (k, o, t) => {
    burst(k, o, t, { dur: 0.1, vol: 0.6, type: 'highpass', f: [[0, 3000], [0.1, 5500]], a: 0.012 });
    burst(k, o, t, { dur: 0.07, vol: 0.4, f: 6200, q: 2, a: 0.01 });
    tone(k, o, t, { f: [[0, 500], [0.03, 900]], dur: 0.035, vol: 0.12 });
  }, { vary: 0.08, gap: 0.025, range: 1.3 }),
  laser: R(0.45, W_LVL, (k, o, t) => {
    tone(k, bq(k, o, 'lowpass', t, 6000, 0.7), t, { type: 'sawtooth', f: [[0, 2800], [0.16, 380]], dur: 0.17, vol: 0.5, a: 0.001 });
    tone(k, o, t, { f: [[0, 3400], [0.12, 900]], dur: 0.12, vol: 0.3 });
    bell(k, o, t + 0.01, 3520, 0.38, 0.25, 2, 0.5);
  }, { vary: 0.03, range: 2 }),
  rybomiot: R(0.4, W_LVL, (k, o, t) => {
    thud(k, o, t, 75, 0.17, 0.9);
    burst(k, o, t, { dur: 0.1, vol: 0.5, type: 'lowpass', f: 700, pink: true });
    burst(k, o, t + 0.1, { dur: 0.12, vol: 0.4, f: [[0, 1000], [0.12, 300]], q: 1.5, pink: true, a: 0.01 });
    tone(k, o, t + 0.11, { f: [[0, 480], [0.05, 950]], dur: 0.06, vol: 0.2 });
  }, { vary: 0.06, range: 1.7 }),
  drapaki: R(0.13, W_LVL * 0.55, (k, o, t) => {
    burst(k, o, t, { dur: 0.08, vol: 0.6, f: [[0, 2400], [0.08, 5200]], q: 2, a: 0.02 });
    tone(k, o, t + 0.01, { f: 3100, dur: 0.02, vol: 0.12 });
  }, { vary: 0.1, gap: 0.03, range: 0.8 }),
  kapciomiot: R(0.45, W_LVL * 1.1, (k, o, t) => {
    thud(k, o, t, 68, 0.15, 0.9);
    thud(k, o, t + 0.035, 60, 0.16, 0.8);
    burst(k, o, t, { dur: 0.14, vol: 0.6, type: 'lowpass', f: [[0, 2600], [0.14, 500]], pink: true, a: 0.001 });
    burst(k, o, t + 0.075, { dur: 0.05, vol: 0.5, type: 'highpass', f: 1900, a: 0.001 });
    burst(k, o, t + 0.1, { dur: 0.25, vol: 0.12, type: 'lowpass', f: 900, pink: true, a: 0.02 });
  }, { vary: 0.05, range: 1.8 }),
  psik: R(0.11, W_LVL * 0.7, (k, o, t) => {
    tone(k, o, t, { f: [[0, 700], [0.05, 1550]], dur: 0.06, vol: 0.5 });
    burst(k, o, t, { dur: 0.05, vol: 0.4, type: 'highpass', f: 4200, a: 0.006 });
  }, { vary: 0.08, range: 1.2 }),
  ogorek: R(0.27, W_LVL * 0.6, (k, o, t) => {
    whoosh(k, o, t, 0.22, 380, 1500, 300, 0.6);
    tone(k, o, t + 0.05, { f: [[0, 240], [0.1, 420]], dur: 0.1, vol: 0.08, a: 0.03 });
  }, { vary: 0.08, range: 0.8 }),
  sledz: R(0.27, W_LVL * 0.6, (k, o, t) => {
    whoosh(k, o, t, 0.2, 500, 1900, 900, 0.6);
    tone(k, o, t + 0.02, { f: [[0, 300], [0.08, 640]], dur: 0.09, vol: 0.15, a: 0.02 });
    burst(k, o, t + 0.12, { dur: 0.06, vol: 0.2, f: 700, q: 2, pink: true, a: 0.01 });
  }, { vary: 0.08, range: 0.8 }),
  kupa: R(0.25, W_LVL * 0.6, (k, o, t) => {
    const g = gn(k, o, 0);
    perc(g.gain, t, 0.7, 0.01, 0.18);
    const f = bq(k, g, 'lowpass', t, [[0, 1100], [0.18, 300]], 3);
    lfo(k, f.frequency, t, 0.18, 28, 180);
    noise(k, f, t, 0.18, true);
    tone(k, bq(k, o, 'lowpass', t, 500, 1), t, { type: 'sawtooth', f: [[0, 125], [0.12, 68]], dur: 0.13, vol: 0.4 });
  }, { vary: 0.1, range: 0.8 }),
  tecza: R(1.4, W_LVL * 1.15, (k, o, t) => {
    const w = wet(k, o, 'hall', 0.4);
    const g = amp(k, w, t, [[0, 0], [0.01, 0.35], [0.22, 0.4], [0.5, 0]]);
    const lp = bq(k, g, 'lowpass', t, [[0, 700], [0.25, 6500], [0.5, 1800]], 2);
    for (const f of [261.6, 329.6, 392, C5]) osc(k, lp, 'sawtooth', t, 0.5, [[0, f], [0.25, f * 2], [0.5, f * 2.02]]);
    burst(k, w, t, { dur: 0.3, vol: 0.4, f: [[0, 800], [0.25, 5000]], q: 0.8, a: 0.004 });
    thud(k, w, t, 70, 0.25, 0.7);
    const r = prng(67);
    for (let i = 0; i < 9; i++) bell(k, w, t + 0.22 + i * 0.085, C6 * Math.pow(2, Math.floor(r() * 12) / 12 + (i & 1)), 0.4, 0.14 - i * 0.01, 3.5, 0.7);
  }, { ch: 2, vary: 0.03, range: 2.2, prio: 2 }),
};

// ---------------------------------------------------------------------------
// Cat vocals (formant synth, no TTS)
// ---------------------------------------------------------------------------

export type CatVocal = 'meow' | 'meow_angry' | 'meow_sad' | 'hiss' | 'purr';

export const VOCALS: Record<CatVocal, Recipe> = {
  meow: R(0.72, 0.18, (k, o, t) => vox(k, o, t, {
    dur: 0.64, f0: [[0, 520], [0.1, 770], [0.36, 700], [0.64, 470]], f1: [[0, 480], [0.12, 1150], [0.4, 900], [0.64, 430]],
    f2: [[0, 1900], [0.12, 2700], [0.4, 1700], [0.64, 1000]], f3: 3500,
    env: [[0, 0], [0.05, 0.8], [0.3, 1], [0.5, 0.6], [0.64, 0]], vol: 0.8, vib: [6.5, 14], breath: 0.06,
  }), { vary: 0.06 }),
  meow_angry: R(0.85, 0.2, (k, o, t) => vox(k, drive(k, gn(k, o, 0.6), 3), t, {
    dur: 0.76, f0: [[0, 400], [0.15, 580], [0.5, 520], [0.76, 300]], f1: [[0, 600], [0.15, 1250], [0.76, 700]],
    f2: [[0, 1700], [0.15, 2400], [0.76, 1300]], f3: 3300,
    env: [[0, 0], [0.04, 1], [0.5, 0.9], [0.76, 0]], vol: 0.8, growl: [48, 0.8], breath: 0.12,
  }), { vary: 0.06 }),
  meow_sad: R(1.1, 0.14, (k, o, t) => vox(k, o, t, {
    dur: 1.0, f0: [[0, 600], [0.15, 650], [1.0, 370]], f1: [[0, 450], [0.2, 900], [1.0, 420]],
    f2: [[0, 1800], [0.2, 2300], [1.0, 950]], f3: 3400,
    env: [[0, 0], [0.1, 0.8], [0.5, 0.9], [1.0, 0]], vol: 0.7, vib: [5, 32], breath: 0.08, tone: 4500,
  }), { vary: 0.05 }),
  hiss: R(0.8, 0.15, (k, o, t) => {
    burst(k, o, t, { dur: 0.05, vol: 0.4, f: 1600, q: 1.2, a: 0.004 });
    const g = amp(k, o, t, [[0, 0], [0.06, 0.6], [0.45, 0.5], [0.72, 0]]);
    noise(k, bq(k, g, 'highpass', t, [[0, 2600], [0.7, 4200]], 0.8), t, 0.72);
    noise(k, bq(k, gn(k, g, 0.6), 'bandpass', t, [[0, 5200], [0.7, 6800]], 3), t, 0.72);
  }, { vary: 0.06 }),
  purr: R(1.7, 0.1, (k, o, t) => {
    const g = amp(k, o, t, [[0, 0], [0.15, 0.8], [0.7, 0.6], [0.85, 0.9], [1.45, 0.7], [1.6, 0]]);
    const am = gn(k, g, 0.5);
    lfo(k, am.gain, t, 1.6, [[0, 24], [0.7, 27], [0.75, 21], [1.6, 25]], 0.5, 'sawtooth');
    noise(k, bq(k, am, 'lowpass', t, 260, 1), t, 1.6, true);
    noise(k, bq(k, gn(k, am, 0.25), 'bandpass', t, 900, 1.5), t, 1.6, true);
    osc(k, gn(k, am, 0.5), 'triangle', t, 1.6, [[0, 52], [0.7, 58], [0.75, 50], [1.6, 54]]);
  }),
};

// ---------------------------------------------------------------------------
// Stand-ins for missing TTS files: wordless formant yelling with the right rhythm.
// ---------------------------------------------------------------------------

const standIns = new Map<VoiceLine, Recipe>();

export function standIn(line: VoiceLine): Recipe {
  let r = standIns.get(line);
  if (r) return r;
  if (line.startsWith('ann_')) {
    const syl = line === 'ann_true67' || line === 'ann_one_minute' || line === 'ann_vote' ? 3 : 2;
    r = R(syl * 0.3 + 1.1, 0.24, (k, o, t) => {
      const w = wet(k, o, 'hall', 0.5);
      for (let i = 0; i < syl; i++) {
        vox(k, w, t + i * 0.3, {
          dur: 0.26, f0: [[0, 108 - i * 4], [0.26, 86]], f1: [[0, 640], [0.26, 470]], f2: [[0, 1200], [0.26, 1000]],
          env: [[0, 0], [0.03, 1], [0.2, 0.8], [0.26, 0]], vol: 0.8, growl: [30, 0.4], tone: 3500, q: 5,
        });
      }
    }, { prio: 2, vary: 0 });
  } else {
    const sc = line === 'sixseven_long' ? 2.6 : 1;
    r = R(0.7 * sc + (sc > 1 ? 0.7 : 0.12), 0.26, (k, o, t) => {
      const w = wet(k, o, 'room', sc > 1 ? 0.45 : 0.15);
      const d = drive(k, gn(k, w, 0.6), 3);
      // "s-i-ks"
      burst(k, d, t, { dur: 0.07 * sc, vol: 0.25, type: 'highpass', f: 5500, a: 0.01 });
      vox(k, d, t + 0.05 * sc, { dur: 0.16 * sc, f0: [[0, 640], [0.16 * sc, 720]], f1: 330, f2: 2600, env: [[0, 0], [0.02, 1], [0.12 * sc, 0.8], [0.16 * sc, 0]], vol: 0.7 });
      burst(k, d, t + 0.2 * sc, { dur: 0.06 * sc, vol: 0.2, type: 'highpass', f: 5000, a: 0.01 });
      // "s-e-ven"
      burst(k, d, t + 0.29 * sc, { dur: 0.06 * sc, vol: 0.22, type: 'highpass', f: 5500, a: 0.01 });
      vox(k, d, t + 0.34 * sc, {
        dur: 0.34 * sc, f0: [[0, 760], [0.12 * sc, 880], [0.34 * sc, 600]], f1: [[0, 560], [0.15 * sc, 520], [0.34 * sc, 420]], f2: [[0, 1900], [0.34 * sc, 1500]],
        env: [[0, 0], [0.02, 1], [0.14 * sc, 0.6], [0.18 * sc, 1], [0.34 * sc, 0]], vol: 0.7,
      });
    }, { prio: 2, vary: 0 });
  }
  standIns.set(line, r);
  return r;
}

/** The mp3 files rendered by tools/gen-voices.sh. */
export const VOICE_FILES: readonly string[] = [
  'sixseven_1', 'sixseven_2', 'sixseven_3', 'sixseven_4', 'sixseven_long',
  'ann_first_blood', 'ann_double', 'ann_triple', 'ann_multi', 'ann_rampage', 'ann_headshot', 'ann_humiliation', 'ann_one_minute',
  'ann_last_ten', 'ann_fight', 'ann_winner', 'ann_loser', 'ann_true67', 'ann_poop', 'ann_revenge', 'ann_vote',
];

export const VOICE_LINES: readonly VoiceLine[] = [
  'sixseven', 'sixseven_long', 'meow', 'meow_angry', 'meow_sad', 'hiss', 'purr',
  'ann_first_blood', 'ann_double', 'ann_triple', 'ann_multi', 'ann_rampage', 'ann_headshot', 'ann_humiliation', 'ann_one_minute',
  'ann_last_ten', 'ann_fight', 'ann_winner', 'ann_loser', 'ann_true67', 'ann_poop', 'ann_revenge', 'ann_vote',
];

// ---------------------------------------------------------------------------
// Loops (run live until stopped)
// ---------------------------------------------------------------------------

export type LoopId = 'minigun_spin' | 'mode67' | 'stink';

export interface LoopDef {
  /** Output gain at volume 1. */
  level: number;
  /** Builds the loop into `out`, returns every source so the caller can stop them. */
  fn(k: Kit, out: AudioNode, t: number): AudioScheduledSourceNode[];
}

function loopOsc(k: Kit, dest: AudioNode | AudioParam, type: OscillatorType, f: number, t: number, into: AudioScheduledSourceNode[]): OscillatorNode {
  const o = k.ctx.createOscillator();
  o.type = type;
  o.frequency.value = f;
  if (dest instanceof AudioParam) o.connect(dest);
  else o.connect(dest);
  o.start(t);
  into.push(o);
  return o;
}

function loopNoise(k: Kit, dest: AudioNode, t: number, into: AudioScheduledSourceNode[]): void {
  const s = noise(k, dest, t, 1e6, true);
  into.push(s);
}

/** LFO for loops: oscillator -> depth gain -> param. */
function loopLfo(k: Kit, target: AudioParam, rate: number, depth: number, t: number, into: AudioScheduledSourceNode[], type: OscillatorType = 'sine'): void {
  const d = gn(k, null, depth);
  d.connect(target);
  loopOsc(k, d, type, rate, t, into);
}

export const LOOPS: Record<LoopId, LoopDef> = {
  // Toy motor: buzzy rotor with a fast flutter and a little air.
  minigun_spin: {
    level: 0.22,
    fn(k, out, t) {
      const S: AudioScheduledSourceNode[] = [];
      const am = gn(k, bq(k, out, 'lowpass', t, 1500, 0.8), 0.6);
      loopLfo(k, am.gain, 38 * k.pitch, 0.35, t, S, 'sawtooth');
      loopOsc(k, am, 'sawtooth', 96 * k.pitch, t, S);
      loopOsc(k, gn(k, am, 0.4), 'square', 193 * k.pitch, t, S);
      loopNoise(k, bq(k, gn(k, out, 0.12), 'bandpass', t, 2400, 1.5), t, S);
      return S;
    },
  },
  // TRYB 67: a wobbly siren pad pulsing 6.7 times a second.
  mode67: {
    level: 0.2,
    fn(k, out, t) {
      const S: AudioScheduledSourceNode[] = [];
      const am = gn(k, bq(k, out, 'lowpass', t, 1300, 1.2), 0.6);
      loopLfo(k, am.gain, 6.7, 0.35, t, S);
      const a = loopOsc(k, gn(k, am, 0.5), 'sawtooth', 330 * k.pitch, t, S);
      const b = loopOsc(k, gn(k, am, 0.35), 'triangle', 495 * k.pitch, t, S);
      loopLfo(k, a.frequency, 0.67, 45, t, S);
      loopLfo(k, b.frequency, 0.67, 67, t, S);
      return S;
    },
  },
  // A fly doing laps around a stink cloud.
  stink: {
    level: 0.3,
    fn(k, out, t) {
      const S: AudioScheduledSourceNode[] = [];
      const am = gn(k, bq(k, out, 'bandpass', t, 1300, 1.2), 0.6);
      loopLfo(k, am.gain, 0.8, 0.4, t, S);
      const a = loopOsc(k, am, 'sawtooth', 205 * k.pitch, t, S);
      loopLfo(k, a.frequency, 6, 16, t, S);
      loopLfo(k, a.frequency, 0.43, 30, t, S);
      return S;
    },
  },
};

// ---------------------------------------------------------------------------
// Offline rendering + loudness normalisation
// ---------------------------------------------------------------------------

export interface Loudness {
  peak: number;
  /** RMS of the loudest 50 ms window. */
  rms: number;
}

export function measure(buf: AudioBuffer): Loudness {
  const win = Math.max(1, Math.min(buf.length, Math.floor(buf.sampleRate * 0.05)));
  const hop = Math.max(1, win >> 1);
  let peak = 0;
  let best = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > peak) peak = a;
    }
    for (let s = 0; s + win <= d.length; s += hop) {
      let sum = 0;
      for (let i = s; i < s + win; i++) sum += d[i] * d[i];
      if (sum > best) best = sum;
    }
  }
  return { peak, rms: Math.sqrt(best / win) };
}

export interface Rendered {
  buf: AudioBuffer;
  /** Peak of the recipe before normalisation. */
  rawPeak: number;
}

/** Renders a recipe offline and normalises it to its target loudness (peak capped at 0.95). */
export async function renderRecipe(r: Recipe, sampleRate: number): Promise<Rendered> {
  const ctx = new OfflineAudioContext(r.ch ?? 1, Math.ceil((r.dur + 0.03) * sampleRate), sampleRate);
  r.fn(makeKit(ctx), ctx.destination, 0.004);
  const buf = await ctx.startRendering();
  const m = measure(buf);
  let scale = m.rms > 1e-6 ? r.lvl / m.rms : 0;
  if (m.peak * scale > 0.95) scale = 0.95 / m.peak;
  const fade = Math.min(buf.length, Math.floor(sampleRate * 0.008));
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] *= scale;
    for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade;
  }
  return { buf, rawPeak: m.peak };
}

export const SFX_IDS = Object.keys(SFX) as SfxId[];
export const WEAPON_IDS = Object.keys(WEAPON_SFX) as WeaponId[];
export const LOOP_IDS = Object.keys(LOOPS) as LoopId[];
