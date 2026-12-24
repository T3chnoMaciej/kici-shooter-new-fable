/**
 * Kici-Shooter 67 - the music sequencer. All compositions are original and live in this file.
 *
 * One 8-bar nursery motif (its last three notes are scale degrees 6 - 7 - 1) is used everywhere:
 *   menu     a music-box lullaby in C major,
 *   battle   the same notes re-harmonised in the relative minor over a beat, five moods,
 *            with three intensity layers (music box -> bass + drums -> phonk cowbell, 808, air horns),
 *   victory  a short brass fanfare that resolves, then a slower, calmer lullaby loop.
 *
 * During the Christmas event every track also gets sleigh bells and an original celesta counter-melody.
 *
 * The player is a step sequencer (16 steps per bar) with look-ahead scheduling on the
 * context clock. It only needs a BaseAudioContext, so the self test renders it offline.
 */
import type { MapTheme } from '../../shared/types';
import { xmasActive } from '../../shared/xmas';
import { amp, bell, bq, burst, drive, gn, makeKit, mtof, osc, perc, prng, tone, verb, type Kit } from './kit';
import { horn } from './sfx';

export type MoodId = MapTheme['music'];
export type TrackId = 'menu' | 'battle' | 'victory';
export const MOOD_IDS: readonly MoodId[] = ['playroom', 'kitchen', 'playground', 'cardboard', 'space'];

// ---------------------------------------------------------------------------
// Score
// ---------------------------------------------------------------------------

/** The motif: per bar [step, midi note, length in steps]. C major, C5 = 72. */
const MOTIF: [number, number, number][][] = [
  [[0, 76, 4], [4, 79, 4], [8, 76, 2], [10, 74, 2], [12, 72, 4]],
  [[0, 72, 4], [4, 76, 4], [8, 81, 4], [12, 79, 2], [14, 76, 2]],
  [[0, 77, 4], [4, 81, 2], [6, 79, 2], [8, 77, 4], [12, 76, 2], [14, 74, 2]],
  [[0, 74, 6], [6, 71, 2], [8, 74, 4], [12, 69, 2], [14, 71, 2]],
  [[0, 72, 4], [4, 76, 2], [6, 79, 2], [8, 84, 4], [12, 79, 4]],
  [[0, 81, 4], [4, 84, 2], [6, 81, 2], [8, 76, 4], [12, 72, 4]],
  [[0, 77, 4], [4, 74, 2], [6, 77, 2], [8, 81, 4], [12, 79, 2], [14, 77, 2]],
  [[0, 76, 2], [2, 74, 2], [4, 81, 2], [6, 83, 2], [8, 84, 8]],
];
/** Note starting at a step: [midi, length]. */
const MEL: ([number, number] | undefined)[] = new Array(128);
/** Note sounding at a step. */
const CUR: number[] = new Array(128).fill(72);
MOTIF.forEach((bar, b) => bar.forEach(([p, m, l]) => {
  MEL[b * 16 + p] = [m, l];
  for (let i = 0; i < l; i++) CUR[b * 16 + p + i] = m;
}));

/** Christmas counter-melody (celesta, our own tune): moves while the motif rests. Same format as MOTIF. */
const CAROL_MENU: [number, number, number][][] = [
  [[0, 84, 6], [6, 86, 2], [8, 88, 8]],
  [[0, 88, 6], [6, 86, 2], [8, 84, 8]],
  [[0, 81, 6], [6, 83, 2], [8, 84, 8]],
  [[0, 86, 8], [8, 83, 4], [12, 79, 4]],
  [[0, 88, 6], [6, 86, 2], [8, 84, 4], [12, 79, 4]],
  [[0, 84, 6], [6, 83, 2], [8, 81, 8]],
  [[0, 86, 6], [6, 84, 2], [8, 81, 4], [12, 77, 4]],
  [[0, 79, 4], [4, 86, 4], [8, 88, 8]],
];
/** The same tune bent to the minor battle chords. */
const CAROL_BATTLE: [number, number, number][][] = [
  [[0, 84, 6], [6, 86, 2], [8, 88, 8]],
  [[0, 84, 6], [6, 83, 2], [8, 81, 8]],
  [[0, 81, 6], [6, 83, 2], [8, 86, 8]],
  [[0, 86, 8], [8, 83, 4], [12, 79, 4]],
  [[0, 88, 6], [6, 86, 2], [8, 84, 4], [12, 81, 4]],
  [[0, 84, 6], [6, 83, 2], [8, 81, 8]],
  [[0, 86, 6], [6, 84, 2], [8, 81, 4], [12, 77, 4]],
  [[0, 83, 4], [4, 86, 4], [8, 88, 8]],
];
const perStep = (bars: [number, number, number][][]): ([number, number] | undefined)[] => {
  const out: ([number, number] | undefined)[] = new Array(128);
  bars.forEach((bar, b) => bar.forEach(([p, m, l]) => (out[b * 16 + p] = [m, l])));
  return out;
};
const CAR_MENU = perStep(CAROL_MENU);
const CAR_BATTLE = perStep(CAROL_BATTLE);

/** Chord: [root in semitones above C, third (3 = minor, 4 = major)]. */
type Chord = readonly [number, number];
const CH_MENU: Chord[] = [[0, 4], [9, 3], [5, 4], [7, 4], [0, 4], [9, 3], [2, 3], [7, 4]];
const END_MENU: Chord = [0, 4];
const CH_BATTLE: Chord[] = [[9, 3], [5, 4], [2, 3], [7, 4], [9, 3], [5, 4], [2, 3], [7, 4]];
const END_BATTLE: Chord = [9, 3];

/** Step bitmask. */
const P = (...steps: number[]): number => steps.reduce((a, b) => a | (1 << b), 0);

interface MoodCfg {
  bpm: number;
  /** Transposition in semitones. */
  key: number;
  /** Delay of the odd 16ths as a fraction of a step. */
  swing: number;
  /** Kick pattern for even / odd bars. */
  kick: [number, number];
  snare: number;
  trim: number;
}

const MOODS: Record<MoodId, MoodCfg> = {
  playroom: { bpm: 132, key: 0, swing: 0, kick: [P(0, 8), P(0, 8, 10)], snare: P(4, 12), trim: 0.6 },
  kitchen: { bpm: 116, key: -2, swing: 0.3, kick: [P(0, 10), P(0, 8)], snare: P(4, 12), trim: 0.58 },
  playground: { bpm: 150, key: 2, swing: 0, kick: [P(0, 8), P(0, 8, 14)], snare: P(4, 12), trim: 0.58 },
  cardboard: { bpm: 88, key: -3, swing: 0.36, kick: [P(0, 7, 10), P(0, 10, 11)], snare: P(4, 12), trim: 0.56 },
  space: { bpm: 104, key: -5, swing: 0, kick: [P(0, 4, 8, 12), P(0, 4, 8, 12)], snare: P(4, 12), trim: 0.58 },
};

const MENU_BPM = 84;
const CALM_BPM = 72;
const FANFARE_SD = 0.125;
const FANFARE_STEPS = 32;

/** Seconds of one full loop (the self test renders exactly this). */
export function loopSeconds(track: TrackId, mood: MoodId): number {
  if (track === 'menu') return (128 * 60) / MENU_BPM / 4;
  if (track === 'victory') return FANFARE_STEPS * FANFARE_SD + (128 * 60) / CALM_BPM / 4;
  return (128 * 60) / MOODS[mood].bpm / 4;
}

// ---------------------------------------------------------------------------
// Instruments
// ---------------------------------------------------------------------------

function kick(k: Kit, o: AudioNode, t: number, vol: number, f = 48): void {
  tone(k, o, t, { f: [[0, f * 3.4], [0.04, f * 1.3], [0.2, f]], dur: 0.24, vol, a: 0.001 });
}

function snare(k: Kit, o: AudioNode, t: number, vol: number): void {
  burst(k, o, t, { dur: 0.15, vol, f: 2100, q: 0.6 });
  tone(k, o, t, { type: 'triangle', f: [[0, 240], [0.08, 170]], dur: 0.09, vol: vol * 0.6 });
}

function hat(k: Kit, o: AudioNode, t: number, vol: number, dur = 0.04): void {
  burst(k, o, t, { dur, vol, type: 'highpass', f: 7500 });
}

/** Wooden spoon on a table. */
function spoon(k: Kit, o: AudioNode, t: number, vol: number): void {
  tone(k, o, t, { type: 'square', f: [[0, 1500], [0.02, 900]], dur: 0.03, vol });
}

function cowbell(k: Kit, o: AudioNode, t: number, f: number, vol: number): void {
  const g = gn(k, o, 0);
  perc(g.gain, t, vol, 0.001, 0.2);
  const b = bq(k, g, 'bandpass', t, f * 1.5, 1.2);
  osc(k, b, 'square', t, 0.2, f);
  osc(k, b, 'square', t, 0.2, f * 1.504);
}

/** Sleigh bells: a shaken handful of tiny jingles. */
function sleigh(k: Kit, o: AudioNode, t: number, vol: number): void {
  burst(k, o, t, { dur: 0.09, vol, f: 8200, q: 2.2, a: 0.003 });
  burst(k, o, t + 0.022, { dur: 0.13, vol: vol * 0.7, f: 6300, q: 3, a: 0.003 });
}

/** Chord / pad / stab: several oscillators through one filter and envelope. */
function chordHit(k: Kit, o: AudioNode, t: number, freqs: number[], dur: number, vol: number, type: OscillatorType, cutoff: number, attack = 0.005): void {
  const g = amp(k, o, t, [[0, 0], [Math.min(attack, dur * 0.4), vol], [dur * 0.7, vol * 0.7], [dur, 0]]);
  const lp = bq(k, g, 'lowpass', t, cutoff, 0.7);
  for (const f of freqs) osc(k, lp, type, t, dur, f);
}

function chip(k: Kit, o: AudioNode, t: number, f: number, dur: number, vol: number): void {
  chordHit(k, o, t, [f], Math.max(0.03, dur), vol, 'square', 4200, 0.004);
}

function bassNote(k: Kit, o: AudioNode, t: number, f: number, dur: number, vol: number, type: OscillatorType = 'triangle'): void {
  chordHit(k, o, t, [f], dur, vol, type, Math.min(1400, f * 5), 0.008);
}

/** Synthwave pluck: saw through a closing filter. */
function pluck(k: Kit, o: AudioNode, t: number, f: number, dur: number, vol: number): void {
  const g = gn(k, o, 0);
  perc(g.gain, t, vol, 0.003, dur);
  osc(k, bq(k, g, 'lowpass', t, [[0, 3600], [dur, 500]], 2), 'sawtooth', t, dur, f);
}

function brass(k: Kit, o: AudioNode, t: number, freqs: number[], dur: number, vol: number): void {
  const g = amp(k, o, t, [[0, 0], [0.02, vol], [dur * 0.75, vol * 0.8], [dur, 0]]);
  const lp = bq(k, g, 'lowpass', t, [[0, 700], [0.04, 3200], [dur, 1600]], 1);
  for (const f of freqs) {
    osc(k, lp, 'sawtooth', t, dur, f);
    osc(k, gn(k, lp, 0.5), 'sawtooth', t, dur, f * 1.006);
  }
}

// ---------------------------------------------------------------------------
// Track plumbing
// ---------------------------------------------------------------------------

interface Layers {
  /** Always on: percussion, accompaniment (dry). */
  base: GainNode;
  /** Always on: melody bus with a reverb send. */
  box: GainNode;
  /** Intensity ~0.5: bass + drums. */
  mid: GainNode;
  /** Intensity ~1: cowbell, air horns. */
  hi: GainNode;
  /** Input of the distorted 808 chain (into hi). */
  dist: GainNode;
  midOn: boolean;
  hiOn: boolean;
}

function makeLayers(k: Kit, out: AudioNode, wetAmount: number, baseGain: number): Layers {
  const base = gn(k, out, baseGain);
  const mid = gn(k, out, 0);
  const hi = gn(k, out, 0);
  const box = gn(k, base);
  box.connect(verb(k, out, 'hall', wetAmount));
  const dist = gn(k, drive(k, gn(k, hi, 0.3), 5), 1);
  return { base, box, mid, hi, dist, midOn: false, hiOn: false };
}

// ---------------------------------------------------------------------------
// Arrangements
// ---------------------------------------------------------------------------

/** Music-box lullaby (menu, and the calm part of the victory track). */
function lullabyStep(k: Kit, L: Layers, s: number, t: number, sd: number, wink: boolean): void {
  const bar = (s >> 4) & 7;
  const pos = s & 15;
  const loop = s >> 7;
  const [cr, q] = bar === 7 && pos >= 8 ? END_MENU : CH_MENU[bar];
  const mi = 60 + (cr > 6 ? cr - 12 : cr);
  const mel = MEL[bar * 16 + pos];
  if (mel) {
    bell(k, L.box, t, mtof(mel[0]), 1.3 + mel[1] * 0.12, 0.2, 4, 0.9);
    // Second time round an octave sparkle joins in.
    if (loop & 1) bell(k, L.box, t + 0.012, mtof(mel[0] + 12), 0.9, 0.05, 4, 0.6);
  }
  if ((pos & 1) === 0) {
    const arp = [mi - 12, mi - 5, mi, mi + q, mi + 7, mi + q, mi, mi - 5];
    bell(k, L.box, t, mtof(arp[pos >> 1]), 0.9, 0.07, 2, 0.8);
  }
  if (pos === 0 || (bar === 7 && pos === 8)) {
    const len = (bar === 7 ? 8 : 16) * sd;
    chordHit(k, L.base, t, [mtof(mi - 12), mtof(mi - 12 + q), mtof(mi - 5)], len, 0.04, 'triangle', 900, 0.5);
    tone(k, L.base, t, { f: mtof(36 + cr), dur: 6 * sd, vol: 0.14, a: 0.02 });
  }
  // The wink: a tiny toy air horn goes "toot toot" under the last note of every second page.
  if (wink && (loop & 1) && bar === 7 && (pos === 12 || pos === 14)) horn(k, L.box, t, mtof(67), 0.11, 0.035);
}

/** Christmas layer over the lullaby: clearly festive. */
function xmasMenuStep(k: Kit, L: Layers, s: number, t: number, sd: number): void {
  const pos = s & 15;
  if ((pos & 1) === 0) sleigh(k, L.base, t, (pos & 3) === 0 ? 0.26 : 0.09);
  if (pos === 15) sleigh(k, L.base, t, 0.06);
  const c = CAR_MENU[s & 127];
  if (c) {
    const d = 0.8 + c[1] * sd;
    bell(k, L.box, t, mtof(c[0]), d, 0.12, 2, 0.9);
    // the second half is sung an octave lower as well
    if ((s & 127) >= 64) bell(k, L.box, t + 0.01, mtof(c[0] - 12), d, 0.05, 2, 0.6);
  }
  // a church tower far away in the snow
  if ((s & 63) === 0) bell(k, L.box, t, mtof(60), 2.6, 0.1, 2.76, 1.1);
}

/** Christmas layer in battle: quiet, and it hands over to the drums when the chaos starts. */
function xmasBattleStep(k: Kit, L: Layers, mood: MoodId, s: number, t0: number, sd: number): void {
  const c = MOODS[mood];
  const pos = s & 15;
  const t = t0 + (pos & 1 ? c.swing * sd : 0);
  if ((pos & 3) === 0) sleigh(k, L.base, t, 0.09);
  if (L.midOn && (pos & 3) === 2) sleigh(k, L.mid, t, 0.06);
  const m = CAR_BATTLE[s & 127];
  // every second page only, so the motif keeps the stage
  if (m && (s >> 7) % 2 === 0) bell(k, L.box, t, mtof(m[0] + c.key), 0.5 + m[1] * sd, 0.06, 2, 0.8);
}

/** Victory fanfare: [step, length, melody, harmony]. Ends on 6 - 7 - 1. */
const FANFARE: [number, number, number, number[]][] = [
  [0, 2, 72, [64, 67]], [3, 1, 72, [64, 67]], [4, 2, 76, [67, 72]], [6, 2, 79, [72, 76]], [8, 6, 84, [72, 76, 79]], [14, 2, 79, [71, 74]],
  [16, 3, 81, [65, 72, 77]], [20, 3, 83, [67, 74, 79]], [24, 8, 84, [60, 67, 72, 76, 79]],
];

function fanfareStep(k: Kit, L: Layers, s: number, t: number, sd: number): void {
  for (const [at, len, m, harm] of FANFARE) {
    if (at !== s) continue;
    const last = at === 24;
    const dur = (last ? 12 : len) * sd * 0.95;
    brass(k, L.box, t, [m, ...harm].map(mtof), dur, 0.075);
    bell(k, L.box, t, mtof(m + 12), 0.8, 0.07, 3.5, 0.8);
  }
  if (s === 0 || s === 4 || s === 8 || s === 16 || s === 20 || s === 24) kick(k, L.base, t, 0.5, s === 20 ? 49 : 65);
  if (s >= 20 && s < 24) snare(k, L.base, t, 0.08 + (s - 20) * 0.05);
  if (s === 22 || s === 23) snare(k, L.base, t + sd * 0.5, 0.2);
  if (s === 8 || s === 24) burst(k, L.box, t, { dur: 1.4, vol: 0.16, type: 'highpass', f: 5500, a: 0.004 });
}

function battleStep(k: Kit, L: Layers, mood: MoodId, s: number, t0: number, sd: number, rnd: () => number): void {
  const c = MOODS[mood];
  const bar = (s >> 4) & 7;
  const pos = s & 15;
  const t = t0 + (pos & 1 ? c.swing * sd : 0);
  const [cr, q] = bar === 7 && pos >= 8 ? END_BATTLE : CH_BATTLE[bar];
  const N = (m: number): number => mtof(m + c.key);
  const lo = 36 + cr;
  const mi = 60 + (cr > 6 ? cr - 12 : cr);
  const tri = [mi, mi + q, mi + 7, mi + 12];
  const mel = MEL[bar * 16 + pos];
  const on8 = (pos & 1) === 0;
  const off8 = (pos & 3) === 2;
  const beat = (pos & 3) === 0;

  // --- layer 0: the innocent part -------------------------------------------------------------
  switch (mood) {
    case 'playroom': // toy piano + chiptune
      if (mel) {
        bell(k, L.box, t, N(mel[0]), 0.5 + mel[1] * 0.05, 0.2, 3, 1.3);
        chip(k, L.base, t, N(mel[0] + 12), mel[1] * sd * 0.8, 0.025);
      }
      chip(k, L.base, t, N(tri[pos & 3]), sd * 0.85, 0.032);
      if (off8) hat(k, L.base, t, 0.07);
      break;
    case 'kitchen': // pots, pans and a wooden spoon, swung
      if (mel) bell(k, L.box, t, N(mel[0]), 0.6, 0.2, 2.76, 0.9);
      if (on8) spoon(k, L.base, t, off8 ? 0.08 : 0.045);
      if (pos === 4 || pos === 12) bell(k, L.base, t, N(84 + (bar & 1 ? 7 : 0)), 0.25, 0.05, 5.4, 1.2);
      if (pos === 15) spoon(k, L.base, t, 0.05);
      break;
    case 'playground': // bouncy ska
      if (mel) {
        bell(k, L.box, t, N(mel[0]), 0.4, 0.2, 1, 1.1);
        chip(k, L.base, t, N(mel[0]), Math.min(mel[1], 2) * sd * 0.9, 0.03);
      }
      if (off8) chordHit(k, L.base, t, [N(tri[0]), N(tri[1]), N(tri[2])], sd * 1.1, 0.04, 'sawtooth', 2600);
      if (on8) hat(k, L.base, t, off8 ? 0.06 : 0.035);
      break;
    case 'cardboard': // lo-fi boom-bap on a worn tape
      if (mel) bell(k, L.box, t, N(mel[0]), 1.0, 0.22, 1, 0.6);
      if (pos === 0 || pos === 6) for (const m of [tri[0], tri[1], tri[2]]) bell(k, L.base, t, N(m), 1.2, 0.045, 1, 0.5);
      if (off8) hat(k, L.base, t, 0.05);
      if (rnd() < 0.3) burst(k, L.base, t + rnd() * sd, { dur: 0.006, vol: 0.02 + rnd() * 0.03, type: 'highpass', f: 5000 });
      break;
    case 'space': { // slow-gravity synthwave
      if (mel) bell(k, L.box, t, N(mel[0]), 1.2, 0.2, 2, 1.0);
      const arp = [tri[0], tri[2], tri[3], tri[1] + 12, tri[2] + 12, tri[1] + 12, tri[3], tri[2]];
      pluck(k, L.box, t, N(arp[pos & 7]), sd * 1.8, 0.04);
      if (pos === 0) chordHit(k, L.base, t, [N(tri[0] - 12), N(tri[1]), N(tri[2])], 16 * sd, 0.03, 'sawtooth', 1100, 0.6);
      if (off8) hat(k, L.base, t, 0.04);
      break;
    }
  }

  // --- layer 1: bass + drums -------------------------------------------------------------------
  if (L.midOn) {
    const kicks = c.kick[bar & 1];
    if ((kicks >> pos) & 1) kick(k, L.mid, t, 0.55);
    if ((c.snare >> pos) & 1) snare(k, L.mid, t, 0.3);
    if (bar === 7 && pos >= 12) snare(k, L.mid, t, 0.12 + (pos - 12) * 0.04);
    switch (mood) {
      case 'playroom':
        if (on8) bassNote(k, L.mid, t, N(lo + ((pos >> 1) & 1 ? 12 : 0)), sd * 1.7, 0.22);
        break;
      case 'kitchen':
        if (beat) bassNote(k, L.mid, t, N(lo + [0, q, 7, 9][pos >> 2]), sd * 3.5, 0.26);
        if (pos === 4 || pos === 12) bell(k, L.mid, t, N(72), 0.18, 0.1, 2.76, 2.2);
        break;
      case 'playground':
        if (beat) bassNote(k, L.mid, t, N(lo + [0, 7, 12, 7][pos >> 2]), sd * 2.4, 0.26);
        if (pos === 14 && (bar & 1)) spoon(k, L.mid, t, 0.12);
        break;
      case 'cardboard':
        if ((kicks >> pos) & 1) bassNote(k, L.mid, t, N(lo), sd * 3, 0.3, 'sine');
        break;
      case 'space':
        if (on8) bassNote(k, L.mid, t, N(lo + (off8 ? 12 : 0)), sd * 1.6, 0.13, 'sawtooth');
        break;
    }
  }

  // --- layer 2: meme chaos ------------------------------------------------------------------------
  if (L.hiOn) {
    // Distorted 808 following a tresillo.
    const sub = bar & 1 ? P(0, 3, 8, 11) : P(0, 6, 10);
    if ((sub >> pos) & 1) tone(k, L.dist, t, { f: [[0, N(lo) * 1.8], [0.05, N(lo)]], dur: sd * 3.2, vol: 0.7, a: 0.002, hold: sd });
    // Phonk cowbell hammering the motif.
    if ((P(0, 3, 6, 8, 11, 14) >> pos) & 1) cowbell(k, L.hi, t, N(CUR[bar * 16 + pos]), 0.13);
    if (pos & 1) hat(k, L.hi, t, 0.05, 0.03);
    // Air horn stabs on the turnarounds.
    if (bar === 3 && (pos === 12 || pos === 14)) horn(k, L.hi, t, N(67), sd * 1.7, 0.16);
    if (bar === 7 && (pos === 8 || pos === 11 || pos === 14)) horn(k, L.hi, t, N(69), sd * (pos === 14 ? 2 : 2.6), 0.18);
  }
}

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------

interface Track {
  id: TrackId;
  gain: GainNode;
  tail: AudioNode;
  L: Layers;
  step: number;
  nextT: number;
  sd(step: number): number;
  fn(step: number, t: number, sd: number): void;
  srcs: AudioScheduledSourceNode[];
  /** Intensity last written to the layer gains. */
  applied: number;
}

function smooth(a: number, b: number, x: number): number {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

export class MusicPlayer {
  private cur: Track | null = null;
  private key = 'none';
  private x = 0;

  constructor(private readonly ctx: BaseAudioContext, private readonly out: AudioNode) {}

  /** Starts / crossfades to a track ('battle' uses the mood). Same track again = no-op. */
  set(track: TrackId | 'none', mood: MoodId = 'playroom', fade = 0.8): void {
    const key = track === 'battle' ? `battle:${mood}` : track;
    if (key === this.key) return;
    this.key = key;
    const now = this.ctx.currentTime;
    const old = this.cur;
    this.cur = null;
    if (old) {
      const g = old.gain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0, now + Math.max(0.05, fade));
      setTimeout(() => {
        for (const s of old.srcs) {
          try {
            s.stop();
          } catch {
            // already stopped
          }
        }
        old.tail.disconnect();
      }, (fade + 2.5) * 1000);
    }
    if (track === 'none') return;
    this.cur = this.build(track, mood, now + 0.06, fade);
    this.applyIntensity(true);
  }

  setIntensity(x: number): void {
    this.x = Math.min(1, Math.max(0, x));
    this.applyIntensity(false);
  }

  /**
   * Schedules every step that starts before the horizon (default: a short look-ahead, longer
   * when the tab is hidden and timers are throttled). After a hitch it skips the missed steps
   * and stays on the grid instead of playing a burst of late notes.
   */
  schedule(horizon?: number): void {
    const tr = this.cur;
    if (!tr) return;
    const now = this.ctx.currentTime;
    if (horizon === undefined && tr.nextT < now - 0.03) {
      while (tr.nextT < now + 0.02) {
        tr.nextT += tr.sd(tr.step);
        tr.step++;
      }
    }
    const hidden = typeof document !== 'undefined' && document.hidden;
    const end = horizon ?? now + (hidden ? 1.6 : 0.35);
    let guard = 0;
    while (tr.nextT < end && guard++ < 4096) {
      const sd = tr.sd(tr.step);
      tr.fn(tr.step, tr.nextT, sd);
      tr.nextT += sd;
      tr.step++;
    }
  }

  private applyIntensity(force: boolean): void {
    const tr = this.cur;
    if (!tr || tr.id !== 'battle') return;
    if (!force && Math.abs(this.x - tr.applied) < 0.02) return;
    tr.applied = this.x;
    const mid = smooth(0.18, 0.5, this.x);
    const hi = smooth(0.62, 0.95, this.x);
    tr.L.midOn = this.x > 0.15;
    tr.L.hiOn = this.x > 0.58;
    if (force) {
      tr.L.mid.gain.value = mid;
      tr.L.hi.gain.value = hi;
    } else {
      const now = this.ctx.currentTime;
      tr.L.mid.gain.setTargetAtTime(mid, now, 0.3);
      tr.L.hi.gain.setTargetAtTime(hi, now, 0.3);
    }
  }

  private build(id: TrackId, mood: MoodId, at: number, fade: number): Track {
    const ctx = this.ctx;
    const k = makeKit(ctx);
    const gain = ctx.createGain();
    const trim = id === 'battle' ? MOODS[mood].trim : id === 'menu' ? 0.9 : 0.8;
    if (fade > 0) {
      gain.gain.value = 0;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(trim, at + fade);
    } else gain.gain.value = trim;
    const srcs: AudioScheduledSourceNode[] = [];
    let tail: AudioNode = gain;
    const tape = id === 'battle' && mood === 'cardboard';
    if (tape) {
      // Worn tape: dull top end and a slow pitch wobble on every oscillator.
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5200;
      gain.connect(lp);
      tail = lp;
      const depth = ctx.createGain();
      depth.gain.value = 10;
      const wob = ctx.createOscillator();
      wob.frequency.value = 0.55;
      wob.connect(depth);
      wob.start(at);
      srcs.push(wob);
      k.wobble = depth;
    }
    tail.connect(this.out);
    // In battle the innocent layer is pushed up a little so the calm state is not drowned by gunfire.
    const L = makeLayers(k, gain, id === 'battle' ? (mood === 'space' ? 0.7 : 0.35) : 0.5, id === 'battle' ? 1.25 : 1);
    const xmas = xmasActive();
    const base = { id, gain, tail, L, step: 0, nextT: at, srcs, applied: -1 };
    if (id === 'menu') {
      const sd = 60 / MENU_BPM / 4;
      return { ...base, sd: () => sd, fn: (s, t, d) => {
        lullabyStep(k, L, s, t, d, true);
        if (xmas) xmasMenuStep(k, L, s, t, d);
      } };
    }
    if (id === 'victory') {
      const calm = 60 / CALM_BPM / 4;
      return {
        ...base,
        sd: (s) => (s < FANFARE_STEPS ? FANFARE_SD : calm),
        fn: (s, t, d) => (s < FANFARE_STEPS ? fanfareStep(k, L, s, t, d) : lullabyStep(k, L, s - FANFARE_STEPS, t, d, false)),
      };
    }
    const sd = 60 / MOODS[mood].bpm / 4;
    const rnd = prng(67);
    return { ...base, sd: () => sd, fn: (s, t, d) => {
      battleStep(k, L, mood, s, t, d, rnd);
      if (xmas) xmasBattleStep(k, L, mood, s, t, d);
    } };
  }
}

/** Offline render of a track from its start (self test / tools). */
export async function renderMusic(track: TrackId, mood: MoodId, intensity: number, seconds: number, sampleRate = 44100): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const p = new MusicPlayer(ctx, ctx.destination);
  p.setIntensity(intensity);
  p.set(track, mood, 0);
  p.schedule(seconds);
  return ctx.startRendering();
}
