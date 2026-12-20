import { Storage } from '../engine/Storage';

/** One ghost sample: position and facing. NaN angle = player not visible (death beat). */
export interface GhostFrame {
  x: number;
  y: number;
  a: number;
}

/** Ghost sampling rate: every 3rd physics step (20 Hz). */
export const GHOST_HZ = 20;
const STEP_EVERY = 3;

export interface StoredGhost {
  time: number;
  /** Delta-encoded centi-tile / centi-radian integers: "x,y,a;x,y,a;..." */
  data: string;
}

const encode = (frames: GhostFrame[]): string => {
  let px = 0;
  let py = 0;
  let pa = 0;
  const parts: string[] = [];
  for (const f of frames) {
    const x = Math.round(f.x * 100);
    const y = Math.round(f.y * 100);
    const a = Number.isNaN(f.a) ? 9999 : Math.round(f.a * 100);
    parts.push(`${(x - px).toString(36)},${(y - py).toString(36)},${a === 9999 ? 'h' : (a - pa).toString(36)}`);
    px = x;
    py = y;
    if (a !== 9999) pa = a;
  }
  return parts.join(';');
};

const decode = (data: string): GhostFrame[] => {
  const out: GhostFrame[] = [];
  let x = 0;
  let y = 0;
  let a = 0;
  if (!data) return out;
  for (const part of data.split(';')) {
    const [dx, dy, da] = part.split(',');
    x += parseInt(dx ?? '0', 36);
    y += parseInt(dy ?? '0', 36);
    let hidden = false;
    if (da === 'h') hidden = true;
    else a += parseInt(da ?? '0', 36);
    out.push({ x: x / 100, y: y / 100, a: hidden ? NaN : a / 100 });
  }
  return out;
};

/**
 * Records the current run at 20 Hz and replays the personal-best run as a ghost.
 * Storage key is per level (daily ghosts are keyed by date).
 */
export class GhostRecorder {
  private frames: GhostFrame[] = [];
  private stepCount = 0;
  private best: GhostFrame[] | null = null;
  bestTime: number | null = null;

  constructor(private key: string) {
    this.load(key);
  }

  load(key: string): void {
    this.key = key;
    const g = Storage.get<StoredGhost | null>(`ghost.${key}`, null);
    this.best = g && typeof g.data === 'string' ? decode(g.data) : null;
    this.bestTime = g && typeof g.time === 'number' ? g.time : null;
    this.reset();
  }

  reset(): void {
    this.frames = [];
    this.stepCount = 0;
  }

  /** Call once per physics step while the level timer runs. */
  record(x: number, y: number, angle: number, visible: boolean): void {
    if (this.stepCount++ % STEP_EVERY !== 0) return;
    this.frames.push({ x, y, a: visible ? angle : NaN });
  }

  /** Persist this run if it beats the stored best. Returns true when it is a new PB. */
  finish(time: number): boolean {
    if (this.bestTime !== null && time >= this.bestTime) return false;
    this.best = this.frames.slice();
    this.bestTime = time;
    Storage.set(`ghost.${this.key}`, { time, data: encode(this.frames) } satisfies StoredGhost);
    return true;
  }

  get hasGhost(): boolean {
    return !!this.best && this.best.length > 1;
  }

  /** Interpolated ghost pose at run time `t` (seconds), or null when finished / hidden. */
  sample(t: number): GhostFrame | null {
    const b = this.best;
    if (!b || b.length < 2) return null;
    const f = t * GHOST_HZ;
    const i = Math.floor(f);
    if (i >= b.length - 1) return null;
    const p = b[i]!;
    const q = b[i + 1]!;
    if (Number.isNaN(p.a) || Number.isNaN(q.a)) return null;
    const k = f - i;
    // Teleports (respawns) are not interpolated.
    if (Math.abs(q.x - p.x) > 3 || Math.abs(q.y - p.y) > 3) return { ...p };
    let da = q.a - p.a;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, a: p.a + da * k };
  }
}

export const ghostCodec = { encode, decode };
