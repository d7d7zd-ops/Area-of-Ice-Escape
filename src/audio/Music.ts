import type { ThemeId } from '../config/constants';

/** One world's tune: four chords, two four-bar melodies and a groove. All notes are MIDI numbers. */
interface Song {
  bpm: number;
  /** Sixteenths per bar: 16 = 4/4, 12 = 3/4. */
  steps: number;
  chords: [root: number, intervals: number[]][];
  a: string[];
  b: string[];
  lead: OscillatorType;
  /** Level of the lead's octave partial (bell-like when high). */
  shine: number;
  /** x = hit, . = rest; one character per sixteenth. */
  kick: string;
  snare: string;
  hat: string;
  bass: string;
}

const GLACIER: Song = {
  bpm: 98, steps: 16, lead: 'sine', shine: 0.35,
  chords: [[57, [0, 3, 7, 10]], [53, [0, 4, 7, 11]], [48, [0, 4, 7, 11]], [55, [0, 4, 7, 9]]],
  a: ['76 . . . 72 . 74 . 76 . . . 69 . . .', '72 . . . 69 . 72 . 76 . . . 77 . 76 .', '79 . . . 76 . 74 . 72 . . . 74 . 76 .', '74 . . . 71 . 74 . 79 . . . . . . .'],
  b: ['81 . . . 79 . 76 . 74 . . . 72 . 74 .', '76 . . . 72 . . . 69 . 72 . 76 . . .', '79 . . 76 . . 72 . 74 . . . 76 . . .', '74 . . . . . 71 . 69 . . . . . . .'],
  kick: 'x.......x.x.....', snare: '....x.......x...', hat: '..x...x...x...x.', bass: 'x.....x.x.....x.',
};
const MAGMA: Song = {
  bpm: 126, steps: 16, lead: 'sawtooth', shine: 0.1,
  chords: [[50, [0, 3, 7]], [46, [0, 4, 7]], [43, [0, 3, 7]], [45, [0, 4, 7]]],
  a: ['74 . . 74 . . 77 . 76 . 74 . 72 . 74 .', '77 . . 77 . . 74 . 70 . . . 74 . 77 .', '79 . . 77 . . 74 . 70 . 74 . 79 . . .', '76 . . 73 . . 76 . 81 . . . 76 . 73 .'],
  b: ['81 . . . 77 . 74 . 77 . . . 74 . . .', '82 . . . 81 . 77 . 74 . . . . . . .', '79 . . . 82 . 79 . 74 . . . 79 . . .', '81 . . . 79 . 76 . 73 . . . 76 . . .'],
  kick: 'x...x...x...x...', snare: '....x.......x..x', hat: 'x.x.x.x.x.x.x.x.', bass: 'x.xx..x.x.xx..x.',
};
const FAIRY: Song = {
  bpm: 104, steps: 12, lead: 'triangle', shine: 0.3,
  chords: [[52, [0, 3, 7, 10]], [45, [0, 4, 7]], [48, [0, 4, 7, 11]], [50, [0, 4, 7]]],
  a: ['71 . . . 76 . . . 78 . . .', '73 . . . 76 . . . 81 . . .', '79 . . . 76 . . . 71 . . .', '74 . . . 78 . . . 69 . . .'],
  b: ['83 . . . 79 . 78 . 76 . . .', '81 . . . 76 . . . 73 . . .', '79 . . . 83 . . . 76 . . .', '78 . . . 74 . . . . . . .'],
  kick: 'x.........x.', snare: '....x...x...', hat: '..x...x...x.', bass: 'x.......x...',
};
const RAINBOW: Song = {
  bpm: 118, steps: 16, lead: 'triangle', shine: 0.2,
  chords: [[48, [0, 4, 7]], [43, [0, 4, 7]], [45, [0, 3, 7]], [41, [0, 4, 7]]],
  a: ['76 . 79 . 84 . . 79 . . 76 . 79 . . .', '74 . 79 . 83 . . 79 . . 74 . 71 . . .', '72 . 76 . 81 . . 76 . . 72 . 76 . . .', '77 . 76 . 72 . . 69 . . 72 . 74 . . .'],
  b: ['84 . . . 83 . 79 . 76 . . . 79 . . .', '83 . . . 79 . 74 . 79 . . . . . . .', '81 . . . 79 . 76 . 72 . . . 76 . . .', '77 . . . 79 . 81 . 79 . . . 77 . 74 .'],
  kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.xx', bass: 'x..x..x.x..x..x.',
};
const SONGS: Record<ThemeId, Song> = { glacier: GLACIER, rift: GLACIER, magma: MAGMA, fairy: FAIRY, rainbow: RAINBOW };
/** What the lead plays in each four-bar block; the gap keeps the loop from wearing out. */
const FORM = ['a', 'b', null, 'b'] as const;

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/**
 * Adaptive procedural music. Pads, arpeggio and melody always play; the groove joins while the
 * skater slides; a low pulse rises as an avalanche closes in. Notes are scheduled slightly
 * ahead of time, so the clock that calls `schedule` can be sloppy.
 */
export class Music {
  private song: Song | null = null;
  private next: Song | null = null;
  private step = 0;
  private at = 0;
  private readonly calm: GainNode;
  private readonly drive: GainNode;
  private readonly tension: GainNode;
  private driveOn = false;
  private tensionLv = 0;

  constructor(
    private readonly ctx: BaseAudioContext,
    out: AudioNode,
    private readonly noise: AudioBuffer,
  ) {
    const bus = (v: number): GainNode => {
      const g = ctx.createGain();
      g.gain.value = v;
      g.connect(out);
      return g;
    };
    this.calm = bus(1);
    this.drive = bus(0);
    this.tension = bus(0);
  }

  /** Switch tunes at the next bar line (at once when nothing plays yet). */
  setTheme(theme: ThemeId): void {
    const s = SONGS[theme];
    if (!this.song) {
      this.song = s;
      this.step = 0;
      this.at = 0;
    }
    this.next = s === this.song ? null : s;
  }

  /** Groove in quickly when a slide starts, out gently on snow. */
  setDrive(on: boolean): void {
    if (on === this.driveOn) return;
    this.driveOn = on;
    this.drive.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, on ? 0.12 : 0.5);
  }

  /** 0 = calm, 1 = the avalanche is right behind. */
  setTension(v: number): void {
    if (Math.abs(v - this.tensionLv) < 0.03 && !(v === 0 && this.tensionLv > 0)) return;
    this.tensionLv = v;
    this.tension.gain.setTargetAtTime(v, this.ctx.currentTime, 0.2);
  }

  /** Queue everything that starts before `until` (context time). */
  schedule(until: number): void {
    if (!this.song) return;
    // First call, or the timer was throttled: carry on from now instead of catching up.
    if (this.at < this.ctx.currentTime) this.at = this.ctx.currentTime + 0.05;
    while (this.at < until) {
      if (this.next && this.step % this.song.steps === 0) {
        this.song = this.next;
        this.next = null;
        this.step = 0;
      }
      this.playStep(this.song, this.at);
      this.at += 15 / this.song.bpm;
      this.step = (this.step + 1) % (this.song.steps * 16);
    }
  }

  private playStep(s: Song, t: number): void {
    const bar = Math.floor(this.step / s.steps);
    const i = this.step % s.steps;
    const sixteenth = 15 / s.bpm;
    const [root, ivs] = s.chords[bar % 4]!;
    if (i === 0) {
      for (const iv of ivs) this.note(this.calm, hz(root + iv), t, sixteenth * s.steps * 1.1, 'triangle', 0.035, 0.35);
    }
    if (i % 2 === 0) {
      // Up-and-down arpeggio an octave above the pad.
      const n = ivs.length;
      const k = (i / 2) % (2 * n - 2);
      this.note(this.calm, hz(root + 12 + ivs[k < n ? k : 2 * n - 2 - k]!), t, 0.35, 'sine', 0.028);
    }
    const part = FORM[Math.floor(bar / 4)];
    if (part) {
      const m = Number(s[part][bar % 4]!.split(' ')[i]);
      if (m) {
        const g = s.lead === 'sawtooth' ? 0.034 : 0.075;
        this.note(this.calm, hz(m), t, 0.75, s.lead, g, 0.012);
        this.note(this.calm, hz(m + 12), t, 0.45, 'sine', g * s.shine);
      }
    }
    if (s.bass[i] === 'x') this.note(this.drive, hz(root > 50 ? root - 24 : root - 12), t, sixteenth * 2.2, 'triangle', 0.17);
    if (s.kick[i] === 'x') this.note(this.drive, 130, t, 0.16, 'sine', 0.24, 0.003, 42);
    if (s.snare[i] === 'x') this.hit(this.drive, t, 0.11, 1900, 0.085);
    if (s.hat[i] === 'x') this.hit(this.drive, t, 0.035, 7500, 0.04);
    // Heartbeat pulse with a grinding semitone above the root.
    if (i % 2 === 0) this.note(this.tension, hz(root > 50 ? root - 24 : root - 12), t, sixteenth * 1.5, 'sawtooth', 0.06);
    if (i % 4 === 2) this.note(this.tension, hz(root + 13), t, sixteenth, 'triangle', 0.04);
  }

  private note(bus: AudioNode, freq: number, t: number, dur: number, type: OscillatorType, gain: number, attack = 0.006, to = 0): void {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hit(bus: AudioNode, t: number, dur: number, freq: number, gain: number): void {
    const n = this.ctx.createBufferSource();
    n.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f).connect(g).connect(bus);
    n.start(t, (this.step % 16) * 0.1);
    n.stop(t + dur + 0.02);
  }
}
