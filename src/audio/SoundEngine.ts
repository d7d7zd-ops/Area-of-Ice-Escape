import type { ThemeId } from '../config/constants';
import { Storage } from '../engine/Storage';
import { Music } from './Music';

type Wave = OscillatorType;

/**
 * Fully procedural Web Audio sound: no audio files. The context is created lazily and resumed
 * on the first user gesture (browser autoplay policy). Every method is a safe no-op when
 * Web Audio is unavailable.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  // Continuous skate loop.
  private slideSrc: AudioBufferSourceNode | null = null;
  private slideFilter: BiquadFilterNode | null = null;
  private slideGain: GainNode | null = null;
  // Avalanche rumble loop.
  private rumbleGain: GainNode | null = null;

  private music: Music | null = null;
  private musicOut: GainNode | null = null;
  private musicDuck: GainNode | null = null;
  private theme: ThemeId | null = null;
  private musicOff: boolean;

  private userMuted: boolean;
  /** Reasons the host has silenced audio (ad, hidden tab, attract demo), independent of the player's setting. */
  private hostReasons = new Set<string>();

  private get hostMuted(): boolean {
    return this.hostReasons.size > 0;
  }

  constructor() {
    this.userMuted = Storage.get<boolean>('muted', false);
    this.musicOff = Storage.get<boolean>('musicOff', false);
    const unlock = (): void => {
      this.ensure();
      void this.ctx?.resume().catch(() => undefined);
    };
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlock, { passive: true });
  }

  get muted(): boolean {
    return this.userMuted;
  }

  setMuted(m: boolean): void {
    this.userMuted = m;
    Storage.set('muted', m);
    this.applyVolume();
  }

  toggleMute(): boolean {
    this.setMuted(!this.userMuted);
    return this.userMuted;
  }

  get musicEnabled(): boolean {
    return !this.musicOff;
  }

  toggleMusic(): void {
    this.musicOff = !this.musicOff;
    Storage.set('musicOff', this.musicOff);
    this.applyVolume();
  }

  /** Choose the tune; starts with the first user gesture. */
  playMusic(theme: ThemeId): void {
    this.theme = theme;
    this.music?.setTheme(theme);
  }

  /** The attract demo silences effects only: menus keep their music. */
  private get musicAudible(): boolean {
    return !this.userMuted && !this.musicOff && ![...this.hostReasons].some((r) => r !== 'demo');
  }

  /** Host-level mute for a named reason ('ad', 'hidden', 'demo'). */
  setHostMuted(m: boolean, reason = 'hidden'): void {
    if (m) this.hostReasons.add(reason);
    else this.hostReasons.delete(reason);
    this.applyVolume();
  }

  private applyVolume(): void {
    if (!this.ctx || !this.master) return;
    const v = this.userMuted || this.hostMuted ? 0 : 0.8;
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
    this.musicOut?.gain.setTargetAtTime(this.musicAudible ? 1.6 : 0, this.ctx.currentTime, 0.05);
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      const ctx = new Ctor();
      this.ctx = ctx;
      this.master = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master.connect(comp).connect(ctx.destination);
      this.sfx = ctx.createGain();
      this.sfx.gain.value = 0.9;
      this.sfx.connect(this.master);
      // 2 s of white noise shared by all noisy sounds.
      const len = ctx.sampleRate * 2;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.musicOut = ctx.createGain();
      this.musicOut.gain.value = 0;
      this.musicDuck = ctx.createGain();
      this.musicDuck.connect(this.musicOut).connect(comp);
      this.music = new Music(ctx, this.musicDuck, this.noise);
      if (this.theme) this.music.setTheme(this.theme);
      window.setInterval(() => {
        if (ctx.state === 'running' && this.musicAudible) this.music?.schedule(ctx.currentTime + 0.25);
      }, 60);
      this.applyVolume();
      this.startLoops();
      return ctx;
    } catch {
      this.ctx = null;
      return null;
    }
  }

  private ready(): AudioContext | null {
    const c = this.ctx;
    if (!c || c.state !== 'running' || this.userMuted || this.hostMuted) return null;
    return c;
  }

  // ------------------------------------------------------------------ building blocks
  private tone(freq: number, dur: number, opts: { type?: Wave; gain?: number; to?: number; delay?: number; attack?: number } = {}): void {
    const c = this.ready();
    if (!c || !this.sfx) return;
    const t0 = c.currentTime + (opts.delay ?? 0);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = opts.type ?? 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
    const peak = opts.gain ?? 0.25;
    const a = opts.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.sfx);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  private noiseBurst(dur: number, opts: { type?: BiquadFilterType; freq?: number; q?: number; gain?: number; delay?: number; to?: number } = {}): void {
    const c = this.ready();
    if (!c || !this.sfx || !this.noise) return;
    const t0 = c.currentTime + (opts.delay ?? 0);
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = opts.type ?? 'bandpass';
    f.frequency.setValueAtTime(opts.freq ?? 2000, t0);
    if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
    f.Q.value = opts.q ?? 1;
    const g = c.createGain();
    g.gain.setValueAtTime(opts.gain ?? 0.3, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + dur + 0.02);
  }

  private startLoops(): void {
    const c = this.ctx;
    if (!c || !this.noise || !this.sfx) return;
    // Ice skate hiss: band-passed noise whose centre / level follow speed and turning.
    this.slideSrc = c.createBufferSource();
    this.slideSrc.buffer = this.noise;
    this.slideSrc.loop = true;
    this.slideFilter = c.createBiquadFilter();
    this.slideFilter.type = 'bandpass';
    this.slideFilter.frequency.value = 900;
    this.slideFilter.Q.value = 1.2;
    this.slideGain = c.createGain();
    this.slideGain.gain.value = 0;
    this.slideSrc.connect(this.slideFilter).connect(this.slideGain).connect(this.sfx);
    this.slideSrc.start();
    // Avalanche rumble: low-passed noise.
    const r = c.createBufferSource();
    r.buffer = this.noise;
    r.loop = true;
    const lf = c.createBiquadFilter();
    lf.type = 'lowpass';
    lf.frequency.value = 160;
    this.rumbleGain = c.createGain();
    this.rumbleGain.gain.value = 0;
    r.connect(lf).connect(this.rumbleGain).connect(this.sfx);
    r.start();
  }

  // ------------------------------------------------------------------ continuous
  /**
   * Update the skate hiss every frame. `turn` 0..1 = how hard the blades carve: a hard turn
   * opens the filter and boosts the level for the scraping "shhhk".
   */
  updateSlide(speed: number, turn: number, onIce: boolean, nitro: boolean): void {
    const c = this.ctx;
    if (!c || !this.slideFilter || !this.slideGain) return;
    const moving = onIce && speed > 0.1;
    this.music?.setDrive(moving && !this.hostReasons.has('demo'));
    const base = moving ? 0.035 + Math.min(speed, 8) * 0.004 : 0;
    const scrape = moving ? turn * turn * 0.11 : 0;
    const t = c.currentTime;
    this.slideGain.gain.setTargetAtTime(base + scrape, t, 0.05);
    this.slideFilter.frequency.setTargetAtTime((nitro ? 1300 : 850) + turn * 2200, t, 0.05);
    this.slideFilter.Q.setTargetAtTime(1 + turn * 2.5, t, 0.08);
  }

  /** 0 = silent, 1 = wall right behind you. */
  updateRumble(level: number): void {
    const c = this.ctx;
    if (!c || !this.rumbleGain) return;
    this.music?.setTension(this.hostReasons.has('demo') ? 0 : Math.max(0, Math.min(1, level)));
    this.rumbleGain.gain.setTargetAtTime(Math.max(0, Math.min(1, level)) * 0.5, c.currentTime, 0.15);
  }

  stopContinuous(): void {
    this.updateSlide(0, 0, false, false);
    this.updateRumble(0);
  }

  // ------------------------------------------------------------------ one-shots
  /** Micro blink: fast 320 → 980 Hz up-sweep over 110 ms plus an air puff. */
  hop(): void {
    this.tone(320, 0.11, { type: 'sine', to: 980, gain: 0.28 });
    this.tone(640, 0.09, { type: 'triangle', to: 1960, gain: 0.06 });
    this.noiseBurst(0.12, { type: 'highpass', freq: 2500, gain: 0.12 });
  }

  /** Hop recharged: tiny glassy tick. */
  hopReady(): void {
    this.tone(1760, 0.06, { type: 'sine', gain: 0.07 });
    this.tone(2637, 0.05, { type: 'sine', gain: 0.04, delay: 0.03 });
  }

  /** Shatter: low thump + three staggered glassy bursts. */
  crash(): void {
    this.tone(140, 0.22, { type: 'sine', to: 40, gain: 0.5 });
    this.noiseBurst(0.18, { type: 'lowpass', freq: 900, gain: 0.35 });
    for (let i = 0; i < 3; i++) {
      const f = 2200 + Math.random() * 2600;
      this.tone(f, 0.09, { type: i % 2 ? 'square' : 'triangle', gain: 0.06, delay: 0.015 * (i + 1), to: f * 0.7 });
      this.noiseBurst(0.07, { type: 'highpass', freq: 4000 + Math.random() * 2000, gain: 0.12, delay: 0.015 * (i + 1) });
    }
  }

  /** Thin ice starting to give. */
  crack(): void {
    this.noiseBurst(0.06, { type: 'bandpass', freq: 3200 + Math.random() * 1500, q: 6, gain: 0.18 });
  }

  /** Energy crystal: C5 → G5. */
  crystal(): void {
    this.tone(523.25, 0.18, { type: 'triangle', gain: 0.2 });
    this.tone(783.99, 0.26, { type: 'triangle', gain: 0.2, delay: 0.07 });
  }

  /** Gold star: E5 → B5 → E6. */
  star(): void {
    [659.25, 987.77, 1318.51].forEach((f, i) => this.tone(f, 0.28, { type: 'sine', gain: 0.2, delay: i * 0.07 }));
    this.tone(2637, 0.4, { type: 'sine', gain: 0.04, delay: 0.2 });
  }

  /** Checkpoint: soft bell (inharmonic partials, long decay). */
  checkpoint(): void {
    const f = 880;
    this.tone(f, 1.1, { type: 'sine', gain: 0.16 });
    this.tone(f * 2.76, 0.6, { type: 'sine', gain: 0.05 });
    this.tone(f * 5.4, 0.3, { type: 'sine', gain: 0.025 });
  }

  /** Lantern wakes: a soft rising chime. */
  lantern(): void {
    [880, 1318.51, 1760].forEach((f, i) => this.tone(f, 0.35, { type: 'sine', gain: 0.07, delay: i * 0.06 }));
  }

  /** Rainbow bridge switches colour. */
  prism(color: number): void {
    const f = color ? 659.25 : 523.25;
    this.tone(f, 0.16, { type: 'triangle', gain: 0.18 });
    this.tone(f * 1.5, 0.3, { type: 'triangle', gain: 0.14, delay: 0.08 });
  }

  /** Beat tiles change turns: a soft pair of notes that tells which group is open. */
  beat(group: number): void {
    this.tone(group ? 587.33 : 440, 0.12, { type: 'sine', gain: 0.1 });
  }

  /** A gust starts. */
  gust(): void {
    this.noiseBurst(1.1, { type: 'bandpass', freq: 380, to: 900, q: 0.7, gain: 0.16 });
  }

  /** The lava tide washes over the ice. */
  lava(): void {
    this.noiseBurst(0.5, { type: 'lowpass', freq: 700, to: 220, gain: 0.22 });
  }

  key(): void {
    this.tone(1046.5, 0.12, { type: 'square', gain: 0.06 });
    this.tone(1568, 0.2, { type: 'square', gain: 0.06, delay: 0.06 });
  }

  /** Bumper: rubbery boing. */
  bounce(): void {
    this.tone(220, 0.18, { type: 'sine', to: 520, gain: 0.3 });
    this.tone(110, 0.12, { type: 'triangle', gain: 0.15 });
  }

  /** Level clear: bright 4-step rising synth chord. */
  victory(): void {
    // Let the fanfare through.
    if (this.ctx && this.musicDuck) {
      this.musicDuck.gain.setTargetAtTime(0.25, this.ctx.currentTime, 0.05);
      this.musicDuck.gain.setTargetAtTime(1, this.ctx.currentTime + 1.4, 0.5);
    }
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.tone(f, 0.9 - i * 0.1, { type: 'sawtooth', gain: 0.07, delay: i * 0.09, attack: 0.02 });
      this.tone(f * 2, 0.6, { type: 'sine', gain: 0.05, delay: i * 0.09 });
    });
    this.tone(261.63, 1.1, { type: 'triangle', gain: 0.15, delay: 0.27 });
  }

  /** Frost Energy move: one step up a pentatonic scale per link of the chain. */
  chain(combo: number): void {
    const f = 587.33 * 2 ** ([0, 2, 4, 7, 9, 12][Math.min(5, Math.max(0, combo - 1))]! / 12);
    this.tone(f, 0.12, { type: 'triangle', gain: 0.12 });
    this.tone(f * 2, 0.09, { type: 'sine', gain: 0.04, delay: 0.02 });
  }

  /** Frost Energy is full. */
  frostFull(): void {
    [1174.66, 1760, 2349.32].forEach((f, i) => this.tone(f, 0.22, { type: 'sine', gain: 0.1, delay: i * 0.05 }));
  }

  /** Frost Rush whoosh. */
  rush(): void {
    this.noiseBurst(0.45, { type: 'bandpass', freq: 500, to: 3500, q: 0.8, gain: 0.35 });
    this.tone(220, 0.35, { type: 'sawtooth', to: 880, gain: 0.07 });
  }

  /** UI click. */
  click(): void {
    this.tone(900, 0.04, { type: 'square', gain: 0.05 });
  }
}

export const sound = new SoundEngine();
