/**
 * Kici-Shooter 67 - the audio engine (IAudio).
 *
 *   buses:  sfx, voice, music(+duck) -> master -> limiter -> speakers
 *   SFX:    every recipe (sfx.ts) is pre-rendered once through an OfflineAudioContext and
 *           loudness-normalised; until its buffer is ready a sound is synthesized live.
 *   3D:     cheap manual stereo pan + distance gain + distance low-pass, no PannerNodes.
 *   voice:  TTS mp3s from public/audio (lazy fetch + decode), synthesized stand-ins when a
 *           file is missing, cat vocals synthesized. Announcer lines queue up and duck the music.
 *   music:  step sequencer in music.ts, scheduled ahead on the context clock.
 *
 * Every method is a safe no-op before unlock() and when WebAudio is not available.
 */
import type { IAudio, PlayOpts, SfxId, VoiceLine } from '../contracts';
import type { Vec3, WeaponId } from '../../shared/types';
import { makeKit, type Kit, type Recipe } from './kit';
import { LOOPS, SFX, SFX_IDS, VOCALS, VOICE_FILES, WEAPON_IDS, WEAPON_SFX, renderRecipe, standIn, type LoopId } from './sfx';
import { MusicPlayer, type MoodId } from './music';

const MAX_VOICES = 24;
/** Sounds with range 1 are inaudible beyond this many metres. */
const HEAR_RANGE = 45;

interface Spatial {
  gain: number;
  pan: number;
  /** Low-pass cutoff (Hz); >= 14000 means no filter. */
  lp: number;
  positional: boolean;
}
const FLAT: Spatial = { gain: 1, pan: 0, lp: 20000, positional: false };

interface Voice {
  src: AudioBufferSourceNode | null;
  g: GainNode;
  tail: AudioNode;
  vol: number;
  prio: number;
  end: number;
}

type MusicTrack = 'menu' | 'battle' | 'victory' | 'none';

class AudioEngine implements IAudio {
  private ctx: AudioContext | null = null;
  private kit: Kit | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private voiceBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private duck: GainNode | null = null;
  private vols = { master: 0.8, sfx: 0.9, music: 0.55, voice: 1 };
  private readonly lis = { x: 0, y: 0, z: 0, fx: 0, fz: -1 };
  private readonly buffers = new Map<string, AudioBuffer>();
  private queue: [string, Recipe][] = [];
  private rendering = 0;
  private readonly lastPlay = new Map<string, number>();
  private readonly voices: Voice[] = [];
  private readonly voiceState = new Map<string, Promise<void> | 'missing'>();
  private player: MusicPlayer | null = null;
  private want: { track: MusicTrack; mood: MoodId } = { track: 'none', mood: 'playroom' };
  private intensity = 0;
  private intensityTarget = 0;
  private annUntil = 0;

  constructor(private readonly baseUrl?: string) {}

  // ---------------------------------------------------------------------------------------------
  // IAudio
  // ---------------------------------------------------------------------------------------------

  unlock(): void {
    if (this.ctx) {
      this.resume();
      return;
    }
    if (typeof window === 'undefined') return;
    const AC: typeof AudioContext | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    let ctx: AudioContext;
    try {
      ctx = new AC({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    this.ctx = ctx;
    this.kit = makeKit(ctx);

    // master -> limiter -> out
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 6;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    limiter.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(limiter);
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.voiceBus = ctx.createGain();
    this.voiceBus.connect(this.master);
    this.duck = ctx.createGain();
    this.duck.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.connect(this.duck);
    this.applyVolumes(0);

    this.player = new MusicPlayer(ctx, this.musicBus);
    this.player.set(this.want.track, this.want.mood);

    // Pre-render: UI first (needed right away), then weapons, then everything else.
    const ui = SFX_IDS.filter((id) => id.startsWith('ui_'));
    const rest = SFX_IDS.filter((id) => !id.startsWith('ui_'));
    this.queue = [
      ...ui.map((id): [string, Recipe] => [`s:${id}`, SFX[id]]),
      ...WEAPON_IDS.map((id): [string, Recipe] => [`w:${id}`, WEAPON_SFX[id]]),
      ...rest.map((id): [string, Recipe] => [`s:${id}`, SFX[id]]),
      ...Object.entries(VOCALS).map(([id, r]): [string, Recipe] => [`c:${id}`, r]),
    ];
    this.pump();
    for (const name of VOICE_FILES) this.loadVoice(name);

    // The sequencer must keep running when frames stop (hidden tab): a timer backs up update().
    setInterval(() => this.tick(), 110);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) this.resume();
        this.tick();
      });
    }
    this.resume();
  }

  setVolumes(v: { master: number; sfx: number; music: number; voice: number }): void {
    const c = (x: number): number => (Number.isFinite(x) ? Math.min(1.5, Math.max(0, x)) : 0);
    this.vols = { master: c(v.master), sfx: c(v.sfx), music: c(v.music), voice: c(v.voice) };
    this.applyVolumes(0.03);
  }

  setListener(pos: Vec3, forward: Vec3): void {
    const l = this.lis;
    l.x = pos.x;
    l.y = pos.y;
    l.z = pos.z;
    const len = Math.hypot(forward.x, forward.z);
    if (len > 1e-4) {
      l.fx = forward.x / len;
      l.fz = forward.z / len;
    }
  }

  play(id: SfxId, opts?: PlayOpts): void {
    const r = SFX[id];
    if (r && this.sfxBus) this.playRecipe(`s:${id}`, r, this.sfxBus, opts, 1);
  }

  weaponFire(weapon: WeaponId, opts?: PlayOpts): void {
    const r = WEAPON_SFX[weapon];
    // The local gun (no position) sits a little above everyone else's.
    if (r && this.sfxBus) this.playRecipe(`w:${weapon}`, r, this.sfxBus, opts, opts?.pos ? 1 : 1.1);
  }

  voice(line: VoiceLine, opts?: PlayOpts): void {
    const ctx = this.ctx;
    const bus = this.voiceBus;
    if (!ctx || !bus) return;
    const cat = (VOCALS as Partial<Record<VoiceLine, Recipe>>)[line];
    if (cat) {
      this.playRecipe(`c:${line}`, cat, bus, opts, 1);
      return;
    }
    const name = line === 'sixseven' ? `sixseven_${1 + Math.floor(Math.random() * 4)}` : line;
    const buf = this.buffers.get(`v:${name}`);
    if (buf) {
      this.playVoice(line, buf, opts);
      return;
    }
    const st = this.loadVoice(name);
    if (st === 'missing') {
      this.playRecipe(`f:${line}`, standIn(line), bus, opts, 1);
      return;
    }
    // Still loading: wait a moment for it (the caller may reuse its position vector, so copy it).
    const t0 = ctx.currentTime;
    const o: PlayOpts | undefined = opts?.pos ? { ...opts, pos: { x: opts.pos.x, y: opts.pos.y, z: opts.pos.z } } : opts;
    void st.then(() => {
      if (ctx.currentTime - t0 > 0.6) return;
      const b = this.buffers.get(`v:${name}`);
      if (b) this.playVoice(line, b, o);
      else this.playRecipe(`f:${line}`, standIn(line), bus, o, 1);
    });
  }

  music(track: MusicTrack, mood?: MoodId): void {
    this.want = { track, mood: mood ?? this.want.mood };
    this.player?.set(track, this.want.mood);
    this.tick();
  }

  setIntensity(x: number): void {
    this.intensityTarget = Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0;
  }

  loop(id: LoopId, opts?: PlayOpts): () => void {
    const ctx = this.ctx;
    const k = this.kit;
    const bus = this.sfxBus;
    const def = LOOPS[id];
    if (!ctx || !k || !bus || !def) return () => undefined;
    const sp = this.spatial(opts?.pos, 1) ?? { gain: 0, pan: 0, lp: 20000, positional: true };
    const now = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime((opts?.volume ?? 1) * def.level * sp.gain, now, 0.06);
    let tail: AudioNode = g;
    if (sp.positional) {
      const p = ctx.createStereoPanner();
      p.pan.value = sp.pan;
      g.connect(p);
      tail = p;
    }
    tail.connect(bus);
    k.pitch = opts?.pitch ?? 1;
    let srcs: AudioScheduledSourceNode[] = [];
    try {
      srcs = def.fn(k, g, now);
    } finally {
      k.pitch = 1;
    }
    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(0, t, 0.04);
      for (const s of srcs) {
        try {
          s.stop(t + 0.3);
        } catch {
          // already stopped
        }
      }
      setTimeout(() => tail.disconnect(), 500);
    };
  }

  update(dtS: number): void {
    if (!this.ctx) return;
    const d = this.intensityTarget - this.intensity;
    this.intensity += d * Math.min(1, Math.max(0, dtS) * 2);
    this.player?.setIntensity(this.intensity);
    this.tick();
  }

  // ---------------------------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------------------------

  private resume(): void {
    const ctx = this.ctx;
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => undefined);
  }

  private applyVolumes(tc: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const set = (g: GainNode | null, v: number): void => {
      if (!g) return;
      if (tc > 0) g.gain.setTargetAtTime(v, ctx.currentTime, tc);
      else g.gain.value = v;
    };
    set(this.master, this.vols.master);
    set(this.sfxBus, this.vols.sfx);
    set(this.voiceBus, this.vols.voice);
    set(this.musicBus, this.vols.music);
  }

  /** Music scheduling + voice bookkeeping. Called from update() and from a timer. */
  private tick(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    this.player?.schedule();
    const now = ctx.currentTime;
    for (let i = this.voices.length - 1; i >= 0; i--) {
      const v = this.voices[i];
      if (now > v.end + 0.05) {
        v.tail.disconnect();
        this.voices.splice(i, 1);
      }
    }
  }

  /** Pan / gain / low-pass of a world position relative to the listener. null = out of earshot. */
  private spatial(pos: Vec3 | undefined, range: number): Spatial | null {
    if (!pos) return FLAT;
    const l = this.lis;
    const dx = pos.x - l.x;
    const dy = pos.y - l.y;
    const dz = pos.z - l.z;
    const dist = Math.hypot(dx, dy, dz);
    const max = HEAR_RANGE * range;
    if (dist >= max) return null;
    const x = dist / max;
    const inv = 1 / Math.max(dist, 0.001);
    // right = forward x up = (-fz, 0, fx)
    const side = (dx * -l.fz + dz * l.fx) * inv;
    const front = (dx * l.fx + dz * l.fz) * inv;
    const near = Math.min(1, dist / 1.5);
    let gain = (5 / (5 + dist)) * (1 - x * x);
    let lp = 20000 / (1 + dist / 9);
    if (front < 0) {
      gain *= 1 + front * 0.15;
      lp *= 1 + front * 0.3;
    }
    return { gain, pan: Math.max(-1, Math.min(1, side)) * 0.9 * near, lp, positional: true };
  }

  private playRecipe(key: string, r: Recipe, bus: AudioNode, opts: PlayOpts | undefined, boost: number): void {
    const ctx = this.ctx;
    const k = this.kit;
    if (!ctx || !k) return;
    if (ctx.state !== 'running') {
      this.resume();
      return;
    }
    const now = ctx.currentTime;
    if (now - (this.lastPlay.get(key) ?? -1) < (r.gap ?? 0.015)) return;
    const sp = this.spatial(opts?.pos, r.range ?? 1);
    if (!sp) return;
    const vol = Math.max(0, opts?.volume ?? 1) * sp.gain * boost;
    if (vol < 0.004) return;
    this.lastPlay.set(key, now);
    const vary = r.vary ?? 0.03;
    const rate = Math.max(0.25, Math.min(4, (opts?.pitch ?? 1) * (1 + (Math.random() * 2 - 1) * vary)));
    const prio = r.prio ?? 1;
    const buf = this.buffers.get(key);
    if (buf) {
      this.startBuffer(buf, bus, vol, rate, sp, prio, now);
      return;
    }
    // Not rendered yet: synthesize live and move the recipe to the front of the render queue.
    const i = this.queue.findIndex((q) => q[0] === key);
    if (i > 0) this.queue.unshift(this.queue.splice(i, 1)[0]);
    else if (i < 0 && key.startsWith('f:')) {
      this.queue.unshift([key, r]);
      this.pump();
    }
    if (!this.admit(prio, vol, now)) return;
    const g = ctx.createGain();
    g.gain.value = vol * r.g;
    const tail = this.route(g, sp, bus);
    k.pitch = rate;
    try {
      r.fn(k, g, now + 0.004);
    } catch {
      // a broken recipe must never take the game down
    } finally {
      k.pitch = 1;
    }
    this.voices.push({ src: null, g, tail, vol, prio, end: now + r.dur / rate + 0.1 });
  }

  private playVoice(line: VoiceLine, buf: AudioBuffer, opts: PlayOpts | undefined): void {
    const ctx = this.ctx;
    const bus = this.voiceBus;
    if (!ctx || !bus) return;
    if (ctx.state !== 'running') {
      this.resume();
      return;
    }
    const sp = this.spatial(opts?.pos, 1.6);
    if (!sp) return;
    const now = ctx.currentTime;
    const ann = line.startsWith('ann_');
    let when = now;
    let rate = opts?.pitch ?? 1;
    if (ann) {
      // One announcer at a time: later lines wait their turn, stale ones are dropped.
      when = Math.max(now, this.annUntil);
      if (when - now > 3.5) return;
      this.annUntil = when + (buf.duration / rate) * 0.8;
      if (this.duck) {
        this.duck.gain.setTargetAtTime(0.5, when, 0.05);
        this.duck.gain.setTargetAtTime(1, when + buf.duration / rate, 0.3);
      }
    } else {
      const key = `v:${line}`;
      if (now - (this.lastPlay.get(key) ?? -1) < 0.05) return;
      this.lastPlay.set(key, now);
      rate *= 1 + (Math.random() * 2 - 1) * 0.03;
    }
    rate = Math.max(0.4, Math.min(2.5, rate));
    this.startBuffer(buf, bus, Math.max(0, opts?.volume ?? 1) * sp.gain * (ann ? 1 : 0.85), rate, sp, 2, when);
  }

  private startBuffer(buf: AudioBuffer, bus: AudioNode, vol: number, rate: number, sp: Spatial, prio: number, when: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.admit(prio, vol, ctx.currentTime)) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = vol;
    if (sp.lp < 14000) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = Math.max(900, sp.lp);
      f.Q.value = 0.5;
      src.connect(f);
      f.connect(g);
    } else src.connect(g);
    const tail = this.route(g, sp, bus);
    src.start(when);
    this.voices.push({ src, g, tail, vol, prio, end: when + buf.duration / rate });
  }

  private route(g: GainNode, sp: Spatial, bus: AudioNode): AudioNode {
    if (!sp.positional || !this.ctx) {
      g.connect(bus);
      return g;
    }
    const p = this.ctx.createStereoPanner();
    p.pan.value = sp.pan;
    g.connect(p);
    p.connect(bus);
    return p;
  }

  /** Voice limiting: when full, steal the least important / quietest voice, or refuse the new one. */
  private admit(prio: number, vol: number, now: number): boolean {
    if (this.voices.length < MAX_VOICES) return true;
    let pick = -1;
    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i];
      if (pick < 0 || v.prio < this.voices[pick].prio || (v.prio === this.voices[pick].prio && v.vol < this.voices[pick].vol)) pick = i;
    }
    const victim = this.voices[pick];
    if (victim.prio > prio || (victim.prio === prio && victim.vol > vol * 1.5)) return false;
    victim.g.gain.cancelScheduledValues(now);
    victim.g.gain.setTargetAtTime(0, now, 0.012);
    if (victim.src) {
      try {
        victim.src.stop(now + 0.08);
      } catch {
        // not started yet
      }
    }
    const tail = victim.tail;
    setTimeout(() => tail.disconnect(), 150);
    this.voices.splice(pick, 1);
    return true;
  }

  private pump(): void {
    const ctx = this.ctx;
    if (!ctx || typeof OfflineAudioContext === 'undefined') return;
    while (this.rendering < 2 && this.queue.length) {
      const item = this.queue.shift();
      if (!item || this.buffers.has(item[0])) continue;
      this.rendering++;
      renderRecipe(item[1], ctx.sampleRate)
        .then((x) => {
          this.buffers.set(item[0], x.buf);
        }, () => undefined)
        .then(() => {
          this.rendering--;
          this.pump();
        });
    }
  }

  private loadVoice(name: string): Promise<void> | 'missing' {
    const known = this.voiceState.get(name);
    if (known) return known;
    const ctx = this.ctx;
    if (!ctx || typeof document === 'undefined') {
      this.voiceState.set(name, 'missing');
      return 'missing';
    }
    let url: string;
    try {
      url = new URL(`audio/${name}.mp3`, this.baseUrl ?? document.baseURI).href;
    } catch {
      this.voiceState.set(name, 'missing');
      return 'missing';
    }
    const p = loadBytes(url)
      .then((bytes) => ctx.decodeAudioData(bytes))
      .then(
        (buf) => {
          this.buffers.set(`v:${name}`, buf);
        },
        () => {
          this.voiceState.set(name, 'missing');
        },
      );
    this.voiceState.set(name, p);
    return p;
  }
}

/** fetch() with an XMLHttpRequest fallback (file:// pages in the desktop shell). */
function loadBytes(url: string): Promise<ArrayBuffer> {
  const viaXhr = (): Promise<ArrayBuffer> =>
    new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open('GET', url);
      x.responseType = 'arraybuffer';
      x.onload = () => {
        const ok = (x.status === 0 || (x.status >= 200 && x.status < 300)) && x.response instanceof ArrayBuffer && x.response.byteLength > 0;
        if (ok) resolve(x.response as ArrayBuffer);
        else reject(new Error(`audio ${x.status}`));
      };
      x.onerror = () => reject(new Error('audio load failed'));
      x.send();
    });
  if (typeof fetch !== 'function') return viaXhr();
  return fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`audio ${r.status}`);
      return r.arrayBuffer();
    })
    .catch(viaXhr);
}

/**
 * Creates the audio engine. `baseUrl` (optional, defaults to document.baseURI) is what
 * "audio/<line>.mp3" is resolved against - only dev pages outside the web root need it.
 */
export function createAudio(baseUrl?: string): IAudio {
  return new AudioEngine(baseUrl);
}

export { SFX_IDS, WEAPON_IDS, LOOP_IDS, VOICE_LINES } from './sfx';
export { MOOD_IDS } from './music';
