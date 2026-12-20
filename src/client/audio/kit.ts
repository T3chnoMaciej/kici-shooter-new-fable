/**
 * Kici-Shooter 67 - synthesis toolkit.
 *
 * Every sound in the game (except the TTS voice lines) is built from these few
 * helpers. They only need a BaseAudioContext, so the very same recipe runs
 *   - live on the real AudioContext (music, loops, fallback), and
 *   - inside an OfflineAudioContext (pre-rendering SFX to buffers, self test).
 *
 * Conventions: `t` is an absolute context time in seconds, envelope points are
 * [secondsAfterT, value] pairs.
 */

export type Pts = readonly (readonly [number, number])[];
/** A constant, or an automation curve. */
export type Val = number | Pts;

export interface Kit {
  readonly ctx: BaseAudioContext;
  /** Multiplies oscillator frequencies and noise playback rate (used by the live fallback path). */
  pitch: number;
  /** Optional LFO node (output in cents) summed into every oscillator's detune: tape wobble. */
  wobble: AudioNode | null;
}

export function makeKit(ctx: BaseAudioContext): Kit {
  return { ctx, pitch: 1, wobble: null };
}

/** A sound recipe: schedules nodes on `k.ctx` that play into `out` starting at `t`. */
export type RecipeFn = (k: Kit, out: AudioNode, t: number) => void;

export interface Recipe {
  /** Total length in seconds (render length / voice lifetime). */
  dur: number;
  /** Target loudness: RMS of the loudest 50 ms after normalisation. */
  lvl: number;
  /** Static trim so the raw recipe is already close to `lvl` (used as-is by the live path). */
  g: number;
  /** Channels of the pre-rendered buffer. */
  ch?: 1 | 2;
  /** Minimum seconds between two plays of this sound (rate limit). */
  gap?: number;
  /** Random pitch variation per play (0.04 = +-4 %). */
  vary?: number;
  /** Stealing priority: 0 = ambience (steps, impacts), 1 = normal, 2 = must be heard. */
  prio?: 0 | 1 | 2;
  /** Hearing range multiplier for positional playback (1 = fades out at ~45 m). */
  range?: number;
  fn: RecipeFn;
}

// ---------------------------------------------------------------------------
// Deterministic random numbers (renders are reproducible).
// ---------------------------------------------------------------------------

export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Shared buffers. AudioBuffers are not tied to a context, so one set per
// sample rate serves the live context and every offline render.
// ---------------------------------------------------------------------------

const NOISE_SECONDS = 2;
const bufferCache = new Map<string, AudioBuffer>();

function newBuffer(channels: number, length: number, sampleRate: number): AudioBuffer {
  return new AudioBuffer({ numberOfChannels: channels, length, sampleRate });
}

export function whiteNoise(sampleRate: number): AudioBuffer {
  const key = `white:${sampleRate}`;
  let buf = bufferCache.get(key);
  if (!buf) {
    buf = newBuffer(1, Math.floor(sampleRate * NOISE_SECONDS), sampleRate);
    const d = buf.getChannelData(0);
    const r = prng(67);
    for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
    bufferCache.set(key, buf);
  }
  return buf;
}

/** Pink-ish noise (Paul Kellet's economy filter), softer and warmer than white. */
export function pinkNoise(sampleRate: number): AudioBuffer {
  const key = `pink:${sampleRate}`;
  let buf = bufferCache.get(key);
  if (!buf) {
    buf = newBuffer(1, Math.floor(sampleRate * NOISE_SECONDS), sampleRate);
    const d = buf.getChannelData(0);
    const r = prng(6767);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = r() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
    }
    bufferCache.set(key, buf);
  }
  return buf;
}

/**
 * Generated reverb impulse: stereo, exponentially decaying noise that gets darker
 * over time, with a few early reflections.
 */
export function impulse(sampleRate: number, seconds: number, bright: number): AudioBuffer {
  const key = `ir:${sampleRate}:${seconds}:${bright}`;
  let buf = bufferCache.get(key);
  if (!buf) {
    const len = Math.floor(sampleRate * seconds);
    buf = newBuffer(2, len, sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      const r = prng(1000 + c * 77 + Math.floor(seconds * 100));
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const x = i / len;
        // The low-pass closes as the tail decays (air absorption).
        const coef = bright * (1 - x * 0.85) + 0.04;
        lp += ((r() * 2 - 1) - lp) * Math.min(1, coef);
        d[i] = lp * Math.pow(1 - x, 2.2) * Math.exp(-3.2 * x);
      }
      // Early reflections.
      for (let e = 0; e < 6; e++) {
        const at = Math.floor(sampleRate * (0.007 + r() * 0.05));
        if (at < len) d[at] += (r() > 0.5 ? 1 : -1) * (0.5 - e * 0.06);
      }
      // Normalise the energy so different sizes are comparably loud.
      let sum = 0;
      for (let i = 0; i < len; i++) sum += d[i] * d[i];
      const norm = 1 / Math.sqrt(sum + 1e-9);
      for (let i = 0; i < len; i++) d[i] *= norm;
    }
    bufferCache.set(key, buf);
  }
  return buf;
}

const curveCache = new Map<number, Float32Array<ArrayBuffer>>();

/** Soft-clipping curve. amount 1 = gentle warmth, 30+ = fuzz. */
function driveCurve(amount: number): Float32Array<ArrayBuffer> {
  let c = curveCache.get(amount);
  if (!c) {
    const n = 1024;
    c = new Float32Array(new ArrayBuffer(n * 4));
    const norm = Math.tanh(amount);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = Math.tanh(x * amount) / norm;
    }
    curveCache.set(amount, c);
  }
  return c;
}

// ---------------------------------------------------------------------------
// Node helpers
// ---------------------------------------------------------------------------

/** Applies a constant or an automation curve to a param. `mul` scales every value. */
export function setv(p: AudioParam, t: number, v: Val, exp = false, mul = 1): void {
  if (typeof v === 'number') {
    p.setValueAtTime(v * mul, t);
    return;
  }
  p.setValueAtTime(v[0][1] * mul, t + v[0][0]);
  for (let i = 1; i < v.length; i++) {
    const val = v[i][1] * mul;
    if (exp) p.exponentialRampToValueAtTime(Math.max(1e-4, val), t + v[i][0]);
    else p.linearRampToValueAtTime(val, t + v[i][0]);
  }
}

/** Percussive envelope: linear attack, optional hold, exponential decay to silence at `dur`. */
export function perc(p: AudioParam, t: number, peak: number, attack: number, dur: number, hold = 0): void {
  const a = Math.min(attack, dur * 0.5);
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(peak, t + a);
  if (hold > 0) p.setValueAtTime(peak, t + Math.min(a + hold, dur * 0.9));
  p.exponentialRampToValueAtTime(Math.max(1e-5, peak * 0.004), t + dur);
  p.linearRampToValueAtTime(0, t + dur + 0.008);
}

export function gn(k: Kit, out: AudioNode | null, value = 1): GainNode {
  const g = k.ctx.createGain();
  g.gain.value = value;
  if (out) g.connect(out);
  return g;
}

/** Gain node driven by a linear envelope (starts silent). */
export function amp(k: Kit, out: AudioNode | null, t: number, pts: Pts): GainNode {
  const g = gn(k, out, 0);
  setv(g.gain, t, pts);
  return g;
}

export function bq(k: Kit, out: AudioNode | null, type: BiquadFilterType, t: number, f: Val, q = 0.7, gainDb = 0): BiquadFilterNode {
  const b = k.ctx.createBiquadFilter();
  b.type = type;
  b.Q.value = q;
  b.gain.value = gainDb;
  if (typeof f === 'number') b.frequency.value = f;
  else setv(b.frequency, t, f, true);
  if (out) b.connect(out);
  return b;
}

export function drive(k: Kit, out: AudioNode | null, amount: number): WaveShaperNode {
  const w = k.ctx.createWaveShaper();
  w.curve = driveCurve(amount);
  if (out) w.connect(out);
  return w;
}

export function pan(k: Kit, out: AudioNode | null, value: number): AudioNode {
  const p = k.ctx.createStereoPanner();
  p.pan.value = value;
  if (out) p.connect(out);
  return p;
}

/** Oscillator running from t for dur seconds. Frequency curves are exponential by default. */
export function osc(k: Kit, out: AudioNode | null, type: OscillatorType, t: number, dur: number, f: Val, expF = true): OscillatorNode {
  const o = k.ctx.createOscillator();
  o.type = type;
  setv(o.frequency, t, f, expF, k.pitch);
  if (k.wobble) k.wobble.connect(o.detune);
  if (out) o.connect(out);
  o.start(t);
  o.stop(t + dur + 0.03);
  return o;
}

let noiseSeq = 0;

/** Looping noise source running from t for dur seconds. */
export function noise(k: Kit, out: AudioNode | null, t: number, dur: number, pink = false, rate = 1): AudioBufferSourceNode {
  const s = k.ctx.createBufferSource();
  s.buffer = pink ? pinkNoise(k.ctx.sampleRate) : whiteNoise(k.ctx.sampleRate);
  s.loop = true;
  s.playbackRate.value = rate * k.pitch;
  if (out) s.connect(out);
  // Different start offsets so layered bursts are not copies of each other.
  noiseSeq = (noiseSeq + 1) % 97;
  s.start(t, (noiseSeq * 0.0137 * NOISE_SECONDS * 7) % (NOISE_SECONDS - 0.05));
  s.stop(t + dur + 0.03);
  return s;
}

/** Sine LFO connected to a param. `depth` is in the param's units. */
export function lfo(k: Kit, target: AudioParam, t: number, dur: number, rate: Val, depth: Val, type: OscillatorType = 'sine'): void {
  const g = k.ctx.createGain();
  if (typeof depth === 'number') g.gain.value = depth;
  else {
    g.gain.value = depth[0][1];
    setv(g.gain, t, depth);
  }
  g.connect(target);
  const o = k.ctx.createOscillator();
  o.type = type;
  setv(o.frequency, t, rate, false);
  o.connect(g);
  o.start(t);
  o.stop(t + dur + 0.03);
}

const verbCache = new WeakMap<AudioNode, Map<string, AudioNode>>();

/**
 * Reverb send for a destination: returns an input node; whatever is connected to it
 * comes out of `out` wet only. One convolver per (destination, size).
 */
export function verb(k: Kit, out: AudioNode, size: 'room' | 'hall' = 'room', wet = 1): AudioNode {
  let per = verbCache.get(out);
  if (!per) {
    per = new Map();
    verbCache.set(out, per);
  }
  let conv = per.get(size);
  if (!conv) {
    const c = k.ctx.createConvolver();
    c.normalize = false;
    c.buffer = size === 'room' ? impulse(k.ctx.sampleRate, 0.7, 0.55) : impulse(k.ctx.sampleRate, 2.2, 0.35);
    c.connect(out);
    conv = c;
    per.set(size, conv);
  }
  return gn(k, conv, wet);
}

// ---------------------------------------------------------------------------
// One-line voices
// ---------------------------------------------------------------------------

export interface ToneOpts {
  type?: OscillatorType;
  f: Val;
  dur: number;
  vol?: number;
  a?: number;
  hold?: number;
  /** Linear instead of exponential frequency ramps. */
  lin?: boolean;
}

/** Pitched blip with a percussive envelope. */
export function tone(k: Kit, out: AudioNode, t: number, o: ToneOpts): void {
  const g = gn(k, out, 0);
  perc(g.gain, t, o.vol ?? 0.5, o.a ?? 0.004, o.dur, o.hold ?? 0);
  osc(k, g, o.type ?? 'sine', t, o.dur, o.f, !o.lin);
}

export interface BurstOpts {
  dur: number;
  vol?: number;
  type?: BiquadFilterType;
  f: Val;
  q?: number;
  a?: number;
  hold?: number;
  pink?: boolean;
  rate?: number;
}

/** Filtered noise burst with a percussive envelope. */
export function burst(k: Kit, out: AudioNode, t: number, o: BurstOpts): void {
  const g = gn(k, out, 0);
  perc(g.gain, t, o.vol ?? 0.5, o.a ?? 0.002, o.dur, o.hold ?? 0);
  const f = bq(k, g, o.type ?? 'bandpass', t, o.f, o.q ?? 0.8);
  noise(k, f, t, o.dur, o.pink ?? false, o.rate ?? 1);
}

/**
 * FM bell / music box / glockenspiel. ratio 3.5 = bell, 2 = celesta, 7.1 = glock tick,
 * 1 = soft electric piano.
 */
export function bell(k: Kit, out: AudioNode, t: number, f: number, dur: number, vol: number, ratio = 3.5, index = 1.6, attack = 0.002): void {
  const g = gn(k, out, 0);
  perc(g.gain, t, vol, attack, dur);
  const car = osc(k, g, 'sine', t, dur, f);
  const mg = gn(k, null, 0);
  mg.connect(car.frequency);
  const dev = f * ratio * index * k.pitch;
  mg.gain.setValueAtTime(dev, t);
  mg.gain.exponentialRampToValueAtTime(Math.max(0.01, dev * 0.02), t + dur * 0.6);
  osc(k, mg, 'sine', t, dur, f * ratio);
}

export interface VoxOpts {
  dur: number;
  /** Fundamental (Hz). */
  f0: Val;
  /** Formant centre frequencies. */
  f1: Val;
  f2: Val;
  f3?: Val;
  /** Amplitude envelope (linear points, peak 1). */
  env: Pts;
  vol?: number;
  q?: number;
  wave?: OscillatorType;
  /** Amount of breath noise mixed into the source. */
  breath?: number;
  /** [rateHz, depthCents] */
  vib?: readonly [number, number];
  /** [rateHz, depth 0..1] amplitude roughness. */
  growl?: readonly [number, number];
  /** Low-pass over everything (Hz). */
  tone?: number;
}

/** Formant voice: a buzzy source through parallel band-pass "vowel" filters. */
export function vox(k: Kit, out: AudioNode, t: number, o: VoxOpts): void {
  const vol = o.vol ?? 0.5;
  const g = amp(k, out, t, o.env.map(([x, v]) => [x, v * vol] as const));
  let head: AudioNode = g;
  if (o.growl) {
    const rough = gn(k, g, 1 - o.growl[1] * 0.5);
    lfo(k, rough.gain, t, o.dur, o.growl[0], o.growl[1] * 0.5, 'sawtooth');
    head = rough;
  }
  const lp = bq(k, head, 'lowpass', t, o.tone ?? 6500, 0.5);
  const inp = gn(k, null, 1);
  const q = o.q ?? 7;
  const fs: Val[] = [o.f1, o.f2];
  if (o.f3 !== undefined) fs.push(o.f3);
  const weights = [1, 0.75, 0.4];
  for (let i = 0; i < fs.length; i++) {
    const w = gn(k, lp, weights[i]);
    inp.connect(bq(k, w, 'bandpass', t, fs[i], q));
  }
  // A little of the dry source keeps the voice from sounding hollow.
  inp.connect(gn(k, lp, 0.06));
  const src = osc(k, inp, o.wave ?? 'sawtooth', t, o.dur, o.f0);
  if (o.vib) lfo(k, src.detune, t, o.dur, o.vib[0], o.vib[1]);
  if (o.breath) noise(k, gn(k, inp, o.breath), t, o.dur, true);
}

/** MIDI note number to Hz. */
export function mtof(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}
