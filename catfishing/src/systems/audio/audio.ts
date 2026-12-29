import type { CatId } from '../../types';
import { asset } from '../../utils/assets';
import { useSettings, type Channel, type Settings } from '../../store/settings';
import type { SoundCue } from '../animation/CatPlayer';
import { CATS } from '../../components/characters/catalog';

const FILES = ['creek', 'birds', 'birds-far', 'wind', 'meow-oyen', 'meow-oyen-2', 'meow-hitam', 'meow-puteh', 'purr', 'splash-big', 'splash-mid', 'splash-small', 'plop', 'paddle'] as const;
type File = (typeof FILES)[number];
const MEOW: Record<CatId, File[]> = { oyen: ['meow-oyen', 'meow-oyen-2'], hitam: ['meow-hitam'], puteh: ['meow-puteh'] };

/**
 * Recorded ambience and animal sounds (all CC0, see asset-manifest.json) plus a few synthesised cues and
 * quiet generated music. Nothing is created, fetched or played before the player's first click or key.
 */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private bus = {} as Record<Channel, GainNode>;
  private buffers = new Map<File, AudioBuffer>();
  private noise!: AudioBuffer;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private paused = false;
  private purring: { stop(): void } | null = null;
  /** For tests and the settings screen. */
  state: 'waiting' | 'running' | 'unavailable' = 'waiting';
  played: Record<string, number> = {};

  /** Call from a user gesture. Safe to call often. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { this.state = 'unavailable'; return; }
    const c = this.ctx;
    this.state = 'running';
    this.master = c.createGain();
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -9;
    limit.ratio.value = 8;
    this.master.connect(limit).connect(c.destination);
    for (const k of ['ambience', 'music', 'effects'] as const) { this.bus[k] = c.createGain(); this.bus[k].connect(this.master); }
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.apply(useSettings.getState(), 0);
    useSettings.subscribe((s) => this.apply(s, 0.12));
    document.addEventListener('visibilitychange', () => { if (document.hidden) void c.suspend(); else if (!this.paused) void c.resume(); });
    void this.load();
    this.music();
  }
  private async load() {
    await Promise.all(FILES.map(async (f) => {
      try { this.buffers.set(f, await this.ctx!.decodeAudioData(await (await fetch(asset(`audio/${f}.mp3`))).arrayBuffer())); } catch (e) { console.warn(`Sound "${f}" is not available`, e); }
    }));
    this.loop('creek', 0.62, 1);
    this.loop('creek', 0.3, 0.7);
    this.loop('wind', 0.16, 1);
    this.birds();
  }
  private apply(s: Settings, t: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, to = (p: AudioParam, v: number) => { p.cancelScheduledValues(now); p.setTargetAtTime(v, now, Math.max(0.005, t / 3)); };
    to(this.master.gain, s.muted ? 0 : 1);
    for (const k of ['ambience', 'music', 'effects'] as const) to(this.bus[k].gain, s.channelMuted[k] ? 0 : s.volume[k] ** 1.6);
  }
  setPaused(p: boolean) {
    if (p === this.paused) return;
    this.paused = p;
    if (!this.ctx) return;
    if (p) void this.ctx.suspend(); else if (!document.hidden) void this.ctx.resume();
  }
  private later(f: () => void, s: number) { this.timers.push(setTimeout(f, s * 1000)); if (this.timers.length > 60) this.timers.splice(0, 30); }

  /** Endless loop without a seam: copies overlap with an equal-power cross-fade. */
  private loop(file: File, gain: number, rate: number) {
    const c = this.ctx!, b = this.buffers.get(file);
    if (!b) return;
    const len = b.duration / rate, x = Math.min(1.6, len * 0.25);
    let next = c.currentTime + 0.05, first = true;
    const run = () => {
      while (next < c.currentTime + len) {
        const s = c.createBufferSource(), g = c.createGain(), t = next, up = new Float32Array(24), down = new Float32Array(24);
        for (let i = 0; i < 24; i++) { up[i] = Math.sin((i / 23) * 1.5708) * gain; down[i] = Math.cos((i / 23) * 1.5708) * gain; }
        s.buffer = b;
        s.playbackRate.value = rate;
        g.gain.setValueAtTime(0, t);
        g.gain.setValueCurveAtTime(up, t, first ? 1.6 : x);
        g.gain.setValueCurveAtTime(down, t + len - x, x);
        s.connect(g).connect(this.bus.ambience);
        s.start(t);
        first = false;
        next += len - x;
      }
      this.later(run, 1.5);
    };
    run();
  }
  /** Phrases of bird song now and then, at changing distance and side, rather than an obvious loop. */
  private birds() {
    const c = this.ctx!, f: File = Math.random() < 0.6 ? 'birds' : 'birds-far', b = this.buffers.get(f);
    if (b && c.state === 'running') {
      const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(), t = c.currentTime, v = 0.22 + Math.random() * 0.3;
      s.buffer = b;
      s.playbackRate.value = 0.94 + Math.random() * 0.1;
      p.pan.value = Math.random() * 1.4 - 0.7;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(v, t + 0.8);
      g.gain.setValueAtTime(v, t + b.duration - 1.6);
      g.gain.linearRampToValueAtTime(0, t + b.duration - 0.3);
      s.connect(g).connect(p).connect(this.bus.ambience);
      s.start();
    }
    this.later(() => this.birds(), 5 + Math.random() * 9);
  }

  private shot(file: File, gain: number, rate = 1, delay = 0) {
    const c = this.ctx, b = this.buffers.get(file);
    if (!c || !b) return;
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = b;
    s.playbackRate.value = rate;
    g.gain.value = gain;
    s.connect(g).connect(this.bus.effects);
    s.start(c.currentTime + delay);
  }
  /** Plucked, wooden tone used for the interface, the reveal and the music. */
  private pluck(freq: number, gain: number, delay: number, bus: Channel, decay = 1.5) {
    const c = this.ctx!, t = c.currentTime + delay, g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    g.connect(this.bus[bus]);
    for (const [m, a, d] of [[1, 1, 1], [2.01, 0.22, 0.45], [5.4, 0.09, 0.09]] as const) {
      const o = c.createOscillator(), h = c.createGain();
      o.frequency.value = freq * m;
      h.gain.setValueAtTime(a, t);
      h.gain.exponentialRampToValueAtTime(0.0008, t + decay * d);
      o.connect(h).connect(g);
      o.start(t);
      o.stop(t + decay + 0.05);
    }
  }
  private brush(freq: number, q: number, gain: number, length: number, delay = 0) {
    const c = this.ctx!, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    s.loop = true;
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    s.connect(f).connect(g).connect(this.bus.effects);
    s.start(t, Math.random());
    s.stop(t + length + 0.02);
  }
  private purr(seconds: number, rate: number) {
    const c = this.ctx, b = this.buffers.get('purr');
    if (!c || !b) return;
    this.purring?.stop();
    const s = c.createBufferSource(), g = c.createGain(), t = c.currentTime;
    s.buffer = b;
    s.loop = true;
    s.loopStart = 0.06;
    s.loopEnd = b.duration - 0.08;
    s.playbackRate.value = rate;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.5, t + 0.8);
    g.gain.setValueAtTime(0.5, t + seconds);
    g.gain.linearRampToValueAtTime(0, t + seconds + 1.2);
    s.connect(g).connect(this.bus.effects);
    s.start();
    s.stop(t + seconds + 1.3);
    this.purring = { stop: () => { g.gain.cancelScheduledValues(c.currentTime); g.gain.setTargetAtTime(0, c.currentTime, 0.15); s.stop(c.currentTime + 0.8); } };
  }

  cue(cue: SoundCue, strength: number, cat: CatId) {
    this.played[cue] = (this.played[cue] ?? 0) + 1;
    if (!this.ctx || this.ctx.state !== 'running') return;
    const r = 0.92 + Math.random() * 0.16, voice = CATS[cat].behaviour.voice;
    switch (cue) {
      case 'step': this.brush(240 + Math.random() * 120, 1.2, 0.09 * strength, 0.07); break;
      case 'hop': this.brush(700, 0.7, 0.07, 0.16); break;
      case 'splash': this.shot(strength > 1 ? 'splash-big' : strength > 0.6 ? 'splash-mid' : 'splash-small', Math.min(0.95, 0.35 + strength * 0.4), r); break;
      case 'plop': this.shot('plop', 0.55 * strength, r); break;
      case 'paddle': this.shot('paddle', 0.5 * strength, r); break;
      case 'shake': for (let i = 0; i < 9; i++) this.brush(1700 + (i % 2) * 700, 0.9, 0.12 * Math.sin((i + 1) * 0.31), 0.07, i * 0.082); this.shot('splash-small', 0.3, 1.25, 0.1); break;
      case 'miss': this.pluck(329.63, 0.13, 0, 'effects', 0.5); this.pluck(277.18, 0.13, 0.16, 'effects', 0.8); break;
      case 'catch': [440, 554.37, 659.25].forEach((f, i) => this.pluck(f, 0.17, i * 0.075, 'effects', 0.9)); break;
      case 'reveal': [293.66, 440, 587.33, 739.99, 880].forEach((f, i) => this.pluck(f, 0.17, i * 0.11, 'effects', 2.2)); this.purr(3.5, voice); break;
      case 'meow': { const m = MEOW[cat]; this.shot(m[Math.floor(Math.random() * m.length)], 0.6, 0.97 + Math.random() * 0.06); break; }
      case 'purr': this.purr(2.5, voice); break;
    }
  }
  tap() { if (this.ctx?.state === 'running') this.pluck(587.33, 0.05, 0, 'effects', 0.16); }
  /** A short sample, so a volume slider can be judged by ear. */
  preview(ch: Channel) { if (this.ctx?.state === 'running' && ch === 'effects') this.shot('splash-small', 0.6); }

  /** Sparse, unhurried plucks over a soft low fifth. Written as rules, so it never repeats exactly. */
  private music() {
    const scale = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.25, 739.99], roots = [146.83, 123.47, 98, 110];
    let bar = 0, at = 3;
    const play = () => {
      const c = this.ctx!;
      if (c.state === 'running' && !this.paused && useSettings.getState().volume.music > 0) {
        const root = roots[bar++ % 4], t = c.currentTime;
        for (const m of [1, 1.5]) {
          const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
          o.type = 'triangle';
          o.frequency.value = root * m;
          f.type = 'lowpass';
          f.frequency.value = 420;
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(0.10 / m, t + 2.2);
          g.gain.linearRampToValueAtTime(0, t + 7.4);
          o.connect(f).connect(g).connect(this.bus.music);
          o.start(t);
          o.stop(t + 7.5);
        }
        for (let b = 0; b < 8; b++) if (Math.random() < (b % 2 ? 0.32 : 0.62)) { at = Math.min(7, Math.max(0, at + Math.floor(Math.random() * 5) - 2)); this.pluck(scale[at] * (Math.random() < 0.12 ? 2 : 1), 0.10 + Math.random() * 0.05, b * 0.75 + Math.random() * 0.03, 'music', 2.8); }
      }
      this.later(play, 6);
    };
    this.later(play, 1.2);
  }
}
export const audio = new AudioEngine();
