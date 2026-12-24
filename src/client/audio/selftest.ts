/**
 * Kici-Shooter 67 - objective audio self test (dev only, used by dev/audio.html).
 *
 * Nobody can listen in CI, so everything is rendered through OfflineAudioContexts and measured:
 * every SFX / weapon / cat vocal / stand-in (as the engine plays them: normalised buffers),
 * every loop, every music track + mood + intensity, and every TTS mp3 must decode.
 */
import { forceXmas } from '../../shared/xmas';
import type { IAudio, SfxId, VoiceLine } from '../contracts';
import { createAudio } from './audio';
import { makeKit, type Recipe } from './kit';
import { MOOD_IDS, loopSeconds, renderMusic, type MoodId, type TrackId } from './music';
import { LOOPS, LOOP_IDS, SFX, SFX_IDS, VOCALS, VOICE_FILES, VOICE_LINES, WEAPON_IDS, WEAPON_SFX, measure, renderRecipe, standIn } from './sfx';

export interface SelfTestResult {
  ok: boolean;
  total: number;
  failed: string[];
  /** One line per sound: id, duration, peak, rms, flags (UPPER CASE flags are failures). */
  rows: string[];
}

interface Stats {
  peak: number;
  /** RMS over the whole buffer. */
  rms: number;
  /** Time of the last audible sample. */
  end: number;
  /** Level just before the end of the buffer relative to the peak (cut-off tails). */
  tail: number;
  finite: boolean;
  /** Longest stretch of near silence after the first sound, seconds. */
  gap: number;
}

function stats(buf: AudioBuffer): Stats {
  const sr = buf.sampleRate;
  let peak = 0;
  let sum = 0;
  let finite = true;
  let last = 0;
  let tail = 0;
  const n = buf.length;
  const hop = Math.floor(sr * 0.25);
  const blocks = new Float64Array(Math.ceil(n / hop));
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) {
      const a = Math.abs(d[i]);
      if (!Number.isFinite(a)) finite = false;
      if (a > peak) peak = a;
      sum += a * a;
      blocks[Math.floor(i / hop)] += a * a;
    }
  }
  const thr = Math.max(0.002, peak * 0.01);
  const t0 = Math.max(0, n - Math.floor(sr * 0.04));
  const t1 = Math.max(0, n - Math.floor(sr * 0.012));
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = n - 1; i > last; i--) {
      if (Math.abs(d[i]) > thr) {
        last = i;
        break;
      }
    }
    for (let i = t0; i < t1; i++) tail = Math.max(tail, Math.abs(d[i]));
  }
  let gap = 0;
  let run = 0;
  let started = false;
  for (let b = 0; b < blocks.length - 1; b++) {
    const r = Math.sqrt(blocks[b] / (hop * buf.numberOfChannels));
    if (r > 0.004) {
      started = true;
      run = 0;
    } else if (started) {
      run += 0.25;
      gap = Math.max(gap, run);
    }
  }
  return { peak, rms: Math.sqrt(sum / Math.max(1, n * buf.numberOfChannels)), end: last / sr, tail: peak > 0 ? tail / peak : 0, finite, gap };
}

const f2 = (x: number): string => x.toFixed(2);
const f3 = (x: number): string => x.toFixed(3);

export async function audioSelfTest(baseUrl: string, verbose = true): Promise<SelfTestResult> {
  const rows: string[] = [];
  const failed: string[] = [];
  let total = 0;
  const report = (id: string, text: string, flags: string[]): void => {
    total++;
    const bad = flags.filter((f) => f === f.toUpperCase());
    if (bad.length) failed.push(`${id}: ${bad.join(' ')}`);
    if (verbose || bad.length) rows.push(`${id} ${text}${flags.length ? ' ' + flags.join(' ') : ''}`);
  };

  // --- recipes -----------------------------------------------------------------------------------
  const recipes: [string, Recipe][] = [
    ...SFX_IDS.map((id): [string, Recipe] => [`sfx/${id}`, SFX[id]]),
    ...WEAPON_IDS.map((id): [string, Recipe] => [`weapon/${id}`, WEAPON_SFX[id]]),
    ...Object.entries(VOCALS).map(([id, r]): [string, Recipe] => [`cat/${id}`, r]),
    ...(['sixseven', 'sixseven_long', 'ann_fight', 'ann_true67'] as VoiceLine[]).map((id): [string, Recipe] => [`standin/${id}`, standIn(id)]),
  ];
  const weaponRms: number[] = [];
  for (const [id, r] of recipes) {
    const flags: string[] = [];
    try {
      const x = await renderRecipe(r, 44100);
      const m = measure(x.buf);
      const s = stats(x.buf);
      if (!s.finite) flags.push('NAN');
      if (x.rawPeak < 0.003 || m.rms < 0.01) flags.push('SILENT');
      if (s.peak > 0.99) flags.push('CLIP');
      if (s.end > 3.5) flags.push('LONG');
      if (s.end < 0.012) flags.push('SHORT');
      if (s.tail > 0.08) flags.push('CUT');
      if (m.rms < r.lvl * 0.6) flags.push('spiky');
      if (id.startsWith('weapon/')) weaponRms.push(m.rms);
      report(id, `d=${f2(s.end)} pk=${f2(s.peak)} rms=${f3(m.rms)} raw=${f2(x.rawPeak)}`, flags);
    } catch (e) {
      report(id, String(e), ['THROW']);
    }
  }
  if (weaponRms.length) {
    const lo = Math.min(...weaponRms);
    const hi = Math.max(...weaponRms);
    report('balance/weapons', `min=${f3(lo)} max=${f3(hi)}`, hi > lo * 3 ? ['UNBALANCED'] : []);
  }

  // --- loops -------------------------------------------------------------------------------------
  for (const id of LOOP_IDS) {
    const flags: string[] = [];
    try {
      const ctx = new OfflineAudioContext(1, 66150, 44100);
      const g = ctx.createGain();
      g.gain.value = LOOPS[id].level;
      g.connect(ctx.destination);
      LOOPS[id].fn(makeKit(ctx), g, 0);
      const s = stats(await ctx.startRendering());
      if (!s.finite) flags.push('NAN');
      if (s.rms < 0.003) flags.push('SILENT');
      if (s.peak > 0.99) flags.push('CLIP');
      report(`loop/${id}`, `pk=${f2(s.peak)} rms=${f3(s.rms)}`, flags);
    } catch (e) {
      report(`loop/${id}`, String(e), ['THROW']);
    }
  }

  // --- music -------------------------------------------------------------------------------------
  const music = async (id: string, track: TrackId, mood: MoodId, x: number, seconds: number): Promise<number> => {
    const flags: string[] = [];
    try {
      const s = stats(await renderMusic(track, mood, x, seconds));
      if (!s.finite) flags.push('NAN');
      if (s.rms < 0.005) flags.push('SILENT');
      if (s.peak > 0.99) flags.push('CLIP');
      if (s.gap > 1.5) flags.push('GAP');
      report(id, `len=${f2(seconds)} pk=${f2(s.peak)} rms=${f3(s.rms)} gap=${f2(s.gap)}`, flags);
      return s.rms;
    } catch (e) {
      report(id, String(e), ['THROW']);
      return 0;
    }
  };
  // the whole score twice: every day, and with the Christmas layer
  for (const xmas of [false, true]) {
    forceXmas(xmas);
    const pre = xmas ? 'music/xmas' : 'music';
    await music(`${pre}/menu`, 'menu', 'playroom', 0, loopSeconds('menu', 'playroom') * 2);
    await music(`${pre}/victory`, 'victory', 'playroom', 0, 16);
    for (const mood of MOOD_IDS) {
      const len = loopSeconds('battle', mood);
      const a = await music(`${pre}/battle/${mood}@0`, 'battle', mood, 0, len / 2);
      const b = await music(`${pre}/battle/${mood}@0.5`, 'battle', mood, 0.5, len / 2);
      const c = await music(`${pre}/battle/${mood}@1`, 'battle', mood, 1, len);
      report(`${pre}/battle/${mood}/layers`, `${f3(a)} < ${f3(b)} < ${f3(c)}`, a < b && b < c ? [] : ['LAYERS']);
    }
  }
  forceXmas(null);

  // --- voice files -------------------------------------------------------------------------------
  const dec = new OfflineAudioContext(1, 1, 44100);
  for (const name of VOICE_FILES) {
    const flags: string[] = [];
    let text = '';
    try {
      const res = await fetch(new URL(`audio/${name}.mp3`, baseUrl).href);
      if (!res.ok) flags.push('MISSING');
      else {
        const buf = await dec.decodeAudioData(await res.arrayBuffer());
        const s = stats(buf);
        if (buf.duration < 0.3 || buf.duration > 4) flags.push('DURATION');
        if (s.peak < 0.05) flags.push('SILENT');
        text = `d=${f2(buf.duration)} pk=${f2(s.peak)} rms=${f3(s.rms)} sr=${buf.sampleRate}`;
      }
    } catch (e) {
      text = String(e);
      flags.push('DECODE');
    }
    report(`mp3/${name}`, text, flags);
  }

  // --- engine smoke test: nothing may throw, before or after unlock ----------------------------------
  try {
    const drive = (a: IAudio): void => {
      a.setVolumes({ master: 0.4, sfx: 1, music: 0.5, voice: 1 });
      a.setListener({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 });
      for (const id of SFX_IDS) {
        a.play(id as SfxId);
        a.play(id as SfxId, { pos: { x: 6, y: 1, z: -8 }, volume: 0.7, pitch: 1.1 });
      }
      a.play('explosion', { pos: { x: 500, y: 0, z: 0 } });
      for (const w of WEAPON_IDS) {
        a.weaponFire(w);
        a.weaponFire(w, { pos: { x: -10, y: 1, z: 4 } });
      }
      for (const v of VOICE_LINES) a.voice(v, { pitch: 1.2 });
      const stops = LOOP_IDS.map((id) => a.loop(id, { volume: 0.5 }));
      a.music('menu');
      a.music('battle', 'space');
      a.setIntensity(1);
      for (let i = 0; i < 5; i++) a.update(0.016);
      a.music('victory');
      a.update(0.5);
      for (const s of stops) s();
    };
    const cold = createAudio(baseUrl);
    drive(cold);
    const a = createAudio(baseUrl);
    a.unlock();
    await new Promise((r) => setTimeout(r, 300));
    drive(a);
    await new Promise((r) => setTimeout(r, 700));
    drive(a);
    a.music('none');
    a.setVolumes({ master: 0, sfx: 0, music: 0, voice: 0 });
    report('engine/smoke', 'ok', []);
  } catch (e) {
    report('engine/smoke', String(e), ['THROW']);
  }

  return { ok: failed.length === 0, total, failed, rows };
}
