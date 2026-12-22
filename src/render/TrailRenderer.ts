import type { SkinId, TrailId } from '../config/cosmetics';
import { VISUAL_R } from '../config/constants';
import type { Vec2 } from '../level/types';
import { drawSkin, skinScale } from './SkinRenderer';

export interface TrailPoint {
  x: number;
  y: number;
  /** Sim time the point was laid down. */
  t: number;
  /** Start of a new strand (after a hop / respawn). */
  brk: boolean;
  /** Distance skated so far: patterns are anchored to it, so they stay put on the ice. */
  d: number;
}

/** Seconds a trail point lives. */
export const TRAIL_LIFE = 0.95;
const MAX_POINTS = 64;

/** Ring of recent skate positions, fed once per physics step. */
export class Trail {
  readonly pts: TrailPoint[] = [];
  private pendingBreak = true;

  push(p: Vec2, t: number): void {
    const last = this.pts[this.pts.length - 1];
    const d = last ? last.d + (this.pendingBreak ? 0 : Math.hypot(p.x - last.x, p.y - last.y)) : 0;
    this.pts.push({ x: p.x, y: p.y, t, brk: this.pendingBreak, d });
    this.pendingBreak = false;
    if (this.pts.length > MAX_POINTS) this.pts.shift();
  }

  /** The next point starts a fresh strand (no line across a blink or respawn). */
  cut(): void {
    this.pendingBreak = true;
  }

  clear(): void {
    this.pts.length = 0;
    this.pendingBreak = true;
  }

  prune(now: number): void {
    while (this.pts.length && now - this.pts[0]!.t > TRAIL_LIFE) this.pts.shift();
  }
}

const TAU = Math.PI * 2;

/** A point of the smoothed ribbon: position, unit normal, age (0 = fresh, 1 = gone) and distance. */
interface Node {
  x: number;
  y: number;
  nx: number;
  ny: number;
  a: number;
  d: number;
}
type Strand = Node[];

const strandsOf = (trail: Trail, now: number, head: Vec2 | null): Strand[] => {
  const out: Strand[] = [];
  let cur: Strand = [];
  const flush = (): void => {
    if (cur.length > 1) {
      for (let i = 0; i < cur.length; i++) {
        const p = cur[Math.max(0, i - 1)]!;
        const q = cur[Math.min(cur.length - 1, i + 1)]!;
        const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        cur[i]!.nx = -(q.y - p.y) / l;
        cur[i]!.ny = (q.x - p.x) / l;
      }
      out.push(cur);
    }
    cur = [];
  };
  const n = trail.pts.length;
  trail.pts.forEach((p, i) => {
    if (p.brk) flush();
    const last = i === n - 1;
    const ends = last || p.brk || trail.pts[i + 1]!.brk;
    if (i % 2 && !ends) return; // every other step is smooth enough
    const a = Math.min(1, Math.max(0, (now - p.t) / TRAIL_LIFE));
    const at = last && head && Math.hypot(head.x - p.x, head.y - p.y) < 0.5 ? head : p;
    cur.push({ x: at.x, y: at.y, nx: 0, ny: 0, a, d: p.d });
  });
  flush();
  return out;
};

/** Repeatable random number 0..1. */
const hash = (n: number, salt: number): number => {
  const s = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Visit marks spaced evenly along the skated distance, oldest first. */
const marks = (s: Strand, gap: number, fn: (p: Node, n: number) => void): void => {
  let i = 1;
  for (let n = Math.ceil(s[0]!.d / gap); n * gap <= s[s.length - 1]!.d; n++) {
    const d = n * gap;
    while (i < s.length - 1 && s[i]!.d < d) i++;
    const p = s[i - 1]!;
    const q = s[i]!;
    const u = q.d > p.d ? (d - p.d) / (q.d - p.d) : 0;
    const mix = (a: number, b: number): number => a + (b - a) * u;
    fn({ x: mix(p.x, q.x), y: mix(p.y, q.y), nx: mix(p.nx, q.nx), ny: mix(p.ny, q.ny), a: mix(p.a, q.a), d }, n);
  }
};

type Along = (p: Node) => number;

/** Fill the band between two side offsets as one shape: no seams, no overlapping beads. */
const band = (ctx: CanvasRenderingContext2D, s: Strand, from: Along, to: Along): void => {
  ctx.beginPath();
  for (const p of s) ctx.lineTo(p.x + p.nx * from(p), p.y + p.ny * from(p));
  for (let i = s.length - 1; i >= 0; i--) {
    const p = s[i]!;
    ctx.lineTo(p.x + p.nx * to(p), p.y + p.ny * to(p));
  }
  ctx.closePath();
  ctx.fill();
};

const line = (ctx: CanvasRenderingContext2D, s: Strand, off: Along, width: number): void => {
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const p of s) ctx.lineTo(p.x + p.nx * off(p), p.y + p.ny * off(p));
  ctx.stroke();
};

/** Colour (r,g,b) that fades out towards the end of the tail. */
type Fade = (rgb: string, alpha: number) => CanvasGradient;
const fader = (ctx: CanvasRenderingContext2D, strands: Strand[]): Fade => {
  const last = strands[strands.length - 1]!;
  const h = last[last.length - 1]!;
  let r = 0.5;
  for (const s of strands) for (const p of s) r = Math.max(r, Math.hypot(p.x - h.x, p.y - h.y));
  return (rgb, alpha) => {
    const g = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, r);
    g.addColorStop(0, `rgba(${rgb},${alpha})`);
    g.addColorStop(0.45, `rgba(${rgb},${alpha * 0.85})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    return g;
  };
};

// ---------------------------------------------------------------- sprites
const SPRITE = 96;
const sprites = new Map<string, HTMLCanvasElement>();
/** Small picture drawn once in a -1..1 square, then stamped (cheap glow). */
const sprite = (key: string, paint: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement => {
  let c = sprites.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = SPRITE;
    const g = c.getContext('2d')!;
    g.translate(SPRITE / 2, SPRITE / 2);
    g.scale(SPRITE / 2, SPRITE / 2);
    paint(g);
    sprites.set(key, c);
  }
  return c;
};

export const stamp = (ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, x: number, y: number, r: number, alpha: number, rot = 0): void => {
  if (alpha <= 0.01 || r <= 0) return;
  ctx.globalAlpha = Math.min(1, alpha);
  if (rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.drawImage(img, -r, -r, r * 2, r * 2);
    ctx.restore();
  } else ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
};

export const glow = (rgb: string): HTMLCanvasElement =>
  sprite(`glow${rgb}`, (c) => {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(${rgb},1)`);
    g.addColorStop(0.35, `rgba(${rgb},0.45)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
  });

/** Four-pointed twinkle with a coloured halo. */
export const twinkle = (rgb: string): HTMLCanvasElement =>
  sprite(`star${rgb}`, (c) => {
    c.globalAlpha = 0.75;
    c.drawImage(glow(rgb), -0.8, -0.8, 1.6, 1.6);
    c.globalAlpha = 1;
    c.fillStyle = '#fff';
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? 0.14 : 0.92;
      c.lineTo(Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r);
    }
    c.fill();
  });

const flake = (kind: number): HTMLCanvasElement =>
  sprite(`flake${kind}`, (c) => {
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const arms = (): void => {
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        c.save();
        c.rotate((i * Math.PI) / 3);
        c.moveTo(0, 0);
        c.lineTo(0.82, 0);
        for (const [at, len] of kind ? [[0.42, 0.26]] : [[0.34, 0.22], [0.58, 0.2]]) {
          c.moveTo(at! + len! * 0.7, -len!);
          c.lineTo(at!, 0);
          c.lineTo(at! + len! * 0.7, len!);
        }
        c.restore();
      }
      c.stroke();
    };
    // A blue rim keeps the white crystal readable on pale ice.
    c.strokeStyle = 'rgba(38,122,214,0.85)';
    c.lineWidth = 0.3;
    arms();
    c.strokeStyle = '#fff';
    c.lineWidth = 0.15;
    arms();
  });

const droplet = (): HTMLCanvasElement =>
  sprite('drop', (c) => {
    const g = c.createRadialGradient(-0.25, -0.3, 0.05, 0, 0, 0.9);
    g.addColorStop(0, '#E9FCFF');
    g.addColorStop(0.35, '#58CBFF');
    g.addColorStop(1, '#0B62CF');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, 0.85, 0, TAU);
    c.fill();
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc(-0.3, -0.34, 0.2, 0, TAU);
    c.fill();
  });

/** The character itself as a spirit of light. */
const spirit = (skin: SkinId, colour: string): HTMLCanvasElement =>
  sprite(`spirit${skin}${colour}`, (c) => {
    drawSkin(c, skin, 1.12, 0, 0, { curl: 1, roll: 0 });
    c.globalCompositeOperation = 'source-atop';
    c.globalAlpha = 0.62;
    c.fillStyle = colour;
    c.fillRect(-1, -1, 2, 2);
  });

/** Upright ray of northern light: green foot, blue middle, violet tip. */
const ray = (): HTMLCanvasElement =>
  sprite('ray', (c) => {
    const g = c.createLinearGradient(0, 1, 0, -1);
    g.addColorStop(0, 'rgba(20,235,140,0)');
    g.addColorStop(0.1, 'rgba(20,235,140,1)');
    g.addColorStop(0.45, 'rgba(20,120,240,0.95)');
    g.addColorStop(0.8, 'rgba(150,40,250,0.75)');
    g.addColorStop(1, 'rgba(190,70,255,0)');
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.globalCompositeOperation = 'destination-in';
    const s = c.createLinearGradient(-1, 0, 1, 0);
    s.addColorStop(0, 'rgba(0,0,0,0)');
    s.addColorStop(0.5, '#000');
    s.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = s;
    c.fillRect(-1, -1, 2, 2);
  });

/** Tongue of fire, tip up. */
const tongue = (): HTMLCanvasElement =>
  sprite('tongue', (c) => {
    for (const [k, col] of [[1, '#C41A0E'], [0.8, '#FF5A12'], [0.56, '#FFA41F'], [0.32, '#FFF0A0']] as const) {
      c.fillStyle = col;
      c.beginPath();
      c.moveTo(0.1 * k, 0.75 - 1.65 * k);
      c.bezierCurveTo(0.2 * k, 0.75 - 1.1 * k, 0.72 * k, 0.75 - 0.8 * k, 0.6 * k, 0.75 - 0.3 * k);
      c.bezierCurveTo(0.5 * k, 0.78, -0.5 * k, 0.78, -0.6 * k, 0.75 - 0.3 * k);
      c.bezierCurveTo(-0.7 * k, 0.75 - 0.75 * k, -0.15 * k, 0.75 - 0.9 * k, 0.1 * k, 0.75 - 1.65 * k);
      c.fill();
    }
  });

const leaf = (): HTMLCanvasElement =>
  sprite('leaf', (c) => {
    for (const [k, col] of [[1, '#0C4A35'], [0.78, '#2FC46B']] as const) {
      c.fillStyle = col;
      c.beginPath();
      c.moveTo(-0.9 * k, 0);
      c.quadraticCurveTo(0, -0.75 * k, 0.9 * k, 0);
      c.quadraticCurveTo(0, 0.75 * k, -0.9 * k, 0);
      c.fill();
    }
    c.strokeStyle = '#B9FFC8';
    c.lineWidth = 0.08;
    c.beginPath();
    c.moveTo(-0.6, 0);
    c.lineTo(0.6, 0);
    c.stroke();
  });

// ---------------------------------------------------------------- styles
type Style = (ctx: CanvasRenderingContext2D, strands: Strand[], now: number, fade: Fade, skin: SkinId) => void;

const RAINBOW = ['255,59,92', '255,138,31', '255,217,46', '61,220,107', '34,199,255', '74,107,255', '176,75,255'];

const rainbow: Style = (ctx, strands, now, fade) => {
  const half: Along = (p) => 0.36 * (1 - p.a) ** 0.55;
  // The ribbon ripples like silk, more and more towards its end.
  const wave: Along = (p) => Math.sin(p.d * 2.4 - now * 7) * 0.2 * p.a;
  for (const s of strands) {
    ctx.fillStyle = fade('255,120,220', 0.22);
    band(ctx, s, (p) => wave(p) - half(p) * 1.75, (p) => wave(p) + half(p) * 1.75);
    ctx.fillStyle = fade('255,255,255', 0.5);
    band(ctx, s, (p) => wave(p) - half(p) * 1.2, (p) => wave(p) + half(p) * 1.2);
    RAINBOW.forEach((rgb, i) => {
      ctx.fillStyle = fade(rgb, 0.95);
      const n = RAINBOW.length;
      band(ctx, s, (p) => wave(p) + half(p) * ((i / n) * 2 - 1), (p) => wave(p) + half(p) * (((i + 1.12) / n) * 2 - 1));
    });
    // Pulses of light race down the ribbon.
    for (let i = 0; i < 3; i++) {
      const p = s[Math.floor((1 - ((now * 1.3 + i / 3) % 1)) * (s.length - 1))]!;
      stamp(ctx, glow('255,255,255'), p.x + p.nx * wave(p), p.y + p.ny * wave(p), 0.5 * (1 - p.a * 0.6), 0.75 * (1 - p.a));
    }
    marks(s, 0.24, (p, n) => {
      const side = (hash(n, 1) < 0.5 ? -1 : 1) * (0.2 + hash(n, 2) * 0.35 + p.a * 0.35);
      const blink = 0.55 + 0.45 * Math.sin(now * 13 + n * 2.1);
      stamp(ctx, twinkle(RAINBOW[Math.floor(hash(n, 3) * 7)]!), p.x + p.nx * side, p.y + p.ny * side - p.a * 0.2, (0.12 + 0.14 * hash(n, 4)) * (0.6 + 0.4 * blink), (1 - p.a) * 1.3 * blink, now + n);
    });
  }
};

const phantom: Style = (ctx, strands, now, fade, skin) => {
  const helix = (sign: number): Along => (p) => sign * Math.sin(p.d * 3.1 - now * 6) * (0.13 + 0.24 * p.a);
  for (const s of strands) {
    const w: Along = (p) => 0.4 * (1 - p.a) ** 0.6;
    ctx.fillStyle = fade('110,40,235', 0.3);
    band(ctx, s, (p) => -w(p), w);
    ctx.fillStyle = fade('38,8,120', 0.5);
    band(ctx, s, (p) => -w(p) * 0.55, (p) => w(p) * 0.55);
    // Two spirit flames wind around each other.
    for (const [sign, rgb] of [[1, '0,229,255'], [-1, '255,56,214']] as const) {
      const at = helix(sign);
      const thin: Along = (p) => 0.1 * (1 - p.a) ** 0.7;
      ctx.fillStyle = fade(rgb, 0.4);
      band(ctx, s, (p) => at(p) - thin(p) * 1.9, (p) => at(p) + thin(p) * 1.9);
      ctx.fillStyle = fade(rgb, 1);
      band(ctx, s, (p) => at(p) - thin(p) * 0.75, (p) => at(p) + thin(p) * 0.75);
      ctx.fillStyle = fade('255,255,255', 0.95);
      band(ctx, s, (p) => at(p) - thin(p) * 0.28, (p) => at(p) + thin(p) * 0.28);
    }
    // Afterimages of the character, split into cyan and magenta like a glitch.
    marks(s, 1.05, (p, n) => {
      if (p.a < 0.1) return;
      const k = (1 - p.a) ** 1.1;
      const r = ((VISUAL_R * skinScale(skin)) / 1.12) * (0.88 + 0.3 * p.a);
      const split = 0.05 + 0.16 * p.a + 0.03 * Math.sin(now * 31 + n * 5);
      const y = p.y - p.a * 0.18;
      stamp(ctx, spirit(skin, '#00E5FF'), p.x - split, y, r, k * 0.85);
      stamp(ctx, spirit(skin, '#FF38D6'), p.x + split, y, r, k * 0.85);
      stamp(ctx, spirit(skin, '#5B2BE0'), p.x, y, r, k * 1.1);
    });
    marks(s, 0.3, (p, n) => {
      const side = (hash(n, 7) - 0.5) * (0.5 + p.a);
      stamp(ctx, glow(n % 2 ? '120,240,255' : '255,140,240'), p.x + p.nx * side, p.y + p.ny * side - p.a * 0.7, 0.07 + 0.06 * hash(n, 8), (1 - p.a) * 1.2);
    });
  }
};

const snow: Style = (ctx, strands, now, fade) => {
  ctx.lineCap = 'round';
  for (const s of strands) {
    const w: Along = (p) => (0.34 + 0.05 * Math.sin(p.d * 9)) * (1 - p.a) ** 0.5;
    ctx.fillStyle = fade('70,160,240', 0.4);
    band(ctx, s, (p) => -w(p) * 1.25, (p) => w(p) * 1.25);
    ctx.fillStyle = fade('240,250,255', 0.85);
    band(ctx, s, (p) => -w(p), w);
    // Frost ferns grow out of both sides of the track.
    for (const [rgb, width] of [['60,150,235', 0.075], ['255,255,255', 0.04]] as const) {
      ctx.strokeStyle = fade(rgb, 0.95);
      ctx.lineWidth = width;
      ctx.beginPath();
      marks(s, 0.3, (p, n) => {
        const grow = Math.min(1, p.a * 3.5) * (0.3 + 0.3 * hash(n, 1)) * (1 - p.a * 0.5);
        const tx = p.ny; // forward along the track
        const ty = -p.nx;
        for (const side of [-1, 1]) {
          const bx = p.x + p.nx * side * 0.16;
          const by = p.y + p.ny * side * 0.16;
          const dx = p.nx * side * 0.8 - tx * 0.6;
          const dy = p.ny * side * 0.8 - ty * 0.6;
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + dx * grow, by + dy * grow);
          ctx.moveTo(bx + dx * grow * 0.55, by + dy * grow * 0.55);
          ctx.lineTo(bx + dx * grow * 0.55 - tx * grow * 0.4, by + dy * grow * 0.55 - ty * grow * 0.4);
        }
      });
      ctx.stroke();
    }
    // Flakes whirl up and drift away on the wind.
    marks(s, 0.15, (p, n) => {
      const big = n % 3 === 0;
      const swirl = hash(n, 3) * TAU + now * 3.2;
      const out = 0.12 + p.a * (0.45 + 0.5 * hash(n, 4));
      const x = p.x + Math.cos(swirl) * out + p.a * 0.25;
      const y = p.y + Math.sin(swirl) * out * 0.7 - p.a * 0.3;
      const show = Math.min(1, p.a * 9) * (1 - p.a) * 1.7;
      if (big) stamp(ctx, flake(n % 2), x, y, 0.2 + 0.13 * hash(n, 5), show, now * (n % 2 ? 2.4 : -2.4) + n);
      else stamp(ctx, twinkle('90,190,255'), x, y, 0.1 + 0.07 * hash(n, 5), show * (0.6 + 0.4 * Math.sin(now * 15 + n)), n);
    });
  }
};

const cloud: Style = (ctx, strands, now) => {
  // Solid circles in one shape per layer melt into a single cloud bank.
  const puffs: { x: number; y: number; r: number }[] = [];
  const curls: { x: number; y: number; r: number; dir: number }[] = [];
  for (const s of strands) {
    marks(s, 0.15, (p, n) => {
      const swell = Math.min(1, 0.65 + p.a * 2) * Math.max(0, 1 - p.a ** 2.2); // swells up, then melts away
      const side = (hash(n, 1) - 0.5) * (0.5 + 0.4 * p.a);
      const bob = Math.sin(now * 3 + n * 1.7) * 0.025;
      puffs.push({ x: p.x + p.nx * side + p.a * 0.12, y: p.y + p.ny * side + bob - p.a * 0.1, r: (0.2 + 0.14 * hash(n, 2)) * swell });
    });
    marks(s, 0.72, (p, n) => {
      if (p.a > 0.08) curls.push({ x: p.x + p.nx * (n % 2 ? 0.12 : -0.12) + p.a * 0.12, y: p.y - p.a * 0.1, r: 0.24 * Math.min(1, p.a * 5) * (1 - p.a) ** 0.5, dir: n % 2 ? 1 : -1 });
    });
  }
  const layer = (colour: string | CanvasGradient, grow: number, dy: number, alpha: number): void => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = colour;
    ctx.beginPath();
    for (const p of puffs) {
      const r = p.r * grow;
      if (r < 0.02) continue;
      ctx.moveTo(p.x + r, p.y + dy * p.r);
      ctx.arc(p.x, p.y + dy * p.r, r, 0, TAU);
    }
    ctx.fill('nonzero');
  };
  layer('#3E57B8', 1.12, 0.42, 0.28);
  layer('#8EA6F0', 1.12, 0.12, 0.95);
  layer('#FFC9DC', 0.98, 0.02, 1);
  layer('#FFFFFF', 0.86, -0.14, 1);
  // Lucky-cloud curls.
  ctx.globalAlpha = 1;
  ctx.lineCap = 'round';
  for (const [colour, width] of [['#7C93EA', 0.055], ['#FFE3A3', 0.02]] as const) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const c of curls) {
      for (let i = 0; i <= 18; i++) {
        const u = i / 18;
        const ang = c.dir * (u * TAU * 1.35 - now * 0.8);
        const r = c.r * (0.12 + 0.88 * u);
        const x = c.x + Math.cos(ang) * r;
        const y = c.y + Math.sin(ang) * r * 0.85;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
    }
    ctx.stroke();
  }
  for (const s of strands)
    marks(s, 0.5, (p, n) => {
      const side = (hash(n, 5) - 0.5) * 1.1;
      stamp(ctx, twinkle('255,205,110'), p.x + p.nx * side, p.y + p.ny * side - p.a * 0.45, 0.13, Math.sin(p.a * Math.PI) * (0.6 + 0.4 * Math.sin(now * 9 + n * 3)));
    });
};

const water: Style = (ctx, strands, now, fade) => {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const half: Along = (p) => 0.35 * (1 - p.a) ** 0.5;
  const left: Along = (p) => -half(p) - Math.sin(p.d * 5 + now * 9) * 0.05;
  const right: Along = (p) => half(p) + Math.sin(p.d * 5.7 + now * 8 + 2) * 0.05;
  for (const s of strands) {
    // Rings spread where the stream has passed.
    marks(s, 0.8, (p, n) => {
      const r = 0.2 + p.a * 0.75;
      const x = p.x + p.nx * (n % 2 ? 0.25 : -0.25);
      const y = p.y + p.ny * (n % 2 ? 0.25 : -0.25);
      for (const [rgb, width] of [['20,110,215', 0.07], ['235,252,255', 0.03]] as const) {
        ctx.strokeStyle = `rgba(${rgb},${0.75 * (1 - p.a)})`;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * 0.72, 0, 0, TAU);
        ctx.stroke();
      }
    });
    ctx.fillStyle = fade('6,70,190', 0.9);
    band(ctx, s, (p) => left(p) * 1.12, (p) => right(p) * 1.12);
    ctx.fillStyle = fade('18,140,240', 0.95);
    band(ctx, s, (p) => left(p) * 0.9, (p) => right(p) * 0.9);
    ctx.fillStyle = fade('64,214,255', 0.8);
    band(ctx, s, (p) => left(p) * 0.45 + Math.sin(p.d * 3.3 + now * 6) * 0.07, (p) => right(p) * 0.4 + Math.sin(p.d * 3.3 + now * 6) * 0.07);
    // Current lines run along the stream; foam rides its edges.
    ctx.strokeStyle = fade('225,250,255', 0.95);
    [-0.55, -0.12, 0.32, 0.68].forEach((k, i) => {
      ctx.setLineDash([0.22 + 0.12 * i, 0.4]);
      ctx.lineDashOffset = now * (3.4 + i * 0.7) + i * 0.3;
      line(ctx, s, (p) => half(p) * k + Math.sin(p.d * 3.6 + now * 5 + i) * 0.045, 0.035);
    });
    ctx.setLineDash([]);
    ctx.strokeStyle = fade('255,255,255', 0.95);
    line(ctx, s, left, 0.05);
    line(ctx, s, right, 0.05);
    // Splashes: drops leap up and fall back.
    marks(s, 0.13, (p, n) => {
      const age = p.a * TRAIL_LIFE;
      const up = 1.7 + 1.5 * hash(n, 1);
      const z = up * age - 4.6 * age * age;
      if (z < 0) return;
      const side = (hash(n, 2) < 0.5 ? -1 : 1) * (0.2 + age * (0.5 + 0.9 * hash(n, 3)));
      stamp(ctx, droplet(), p.x + p.nx * side, p.y + p.ny * side - z, 0.045 + 0.055 * hash(n, 4), 1);
    });
  }
};

const aurora: Style = (ctx, strands, now, fade) => {
  for (const s of strands) {
    const w: Along = (p) => 0.36 * (1 - p.a) ** 0.5;
    ctx.fillStyle = fade('20,30,120', 0.42);
    band(ctx, s, (p) => -w(p) * 1.15, (p) => w(p) * 1.15);
    ctx.fillStyle = fade('20,215,150', 0.55);
    band(ctx, s, (p) => -w(p) * 0.6, (p) => w(p) * 0.6);
    // Two curtains of light sway over the track.
    for (const [side, phase] of [[-1, 0], [1, 2.2]] as const) {
      const at: Along = (p) => side * w(p) * 0.55 + Math.sin(p.d * 2.1 + now * 2.6 + phase) * (0.08 + 0.2 * p.a);
      marks(s, 0.085, (p, n) => {
        const tall = (0.34 + 0.16 * Math.sin(p.d * 3.7 - now * 4 + phase) + 0.12 * hash(n, 3)) * (1 - p.a * 0.45);
        const shine = (0.55 + 0.45 * Math.sin(p.d * 5.3 + now * 6 + phase)) * Math.min(1, (1 - p.a) * 1.6);
        const x = p.x + p.nx * at(p);
        const y = p.y + p.ny * at(p);
        ctx.globalAlpha = Math.max(0, 0.5 + 0.5 * shine) * Math.min(1, (1 - p.a) * 2);
        ctx.drawImage(ray(), x - 0.13, y - tall * 2, 0.26, tall * 2.15);
      });
      ctx.globalAlpha = 1;
      ctx.lineCap = 'round';
      ctx.strokeStyle = fade('190,255,225', 0.9);
      line(ctx, s, at, 0.035);
    }
    marks(s, 0.4, (p, n) => {
      const side = (hash(n, 5) - 0.5) * 1.3;
      stamp(ctx, twinkle('130,255,215'), p.x + p.nx * side, p.y + p.ny * side - p.a * 0.5, 0.08 + 0.08 * hash(n, 6), (1 - p.a) * (0.65 + 0.35 * Math.sin(now * 11 + n * 2)));
    });
  }
};

const flame: Style = (ctx, strands, now, fade) => {
  for (const s of strands) {
    const lick = (seed: number): Along => (p) => (0.75 + 0.18 * Math.sin(p.d * 7 + now * 17 + seed) + 0.14 * Math.sin(p.d * 13 - now * 23 + seed * 2)) * (1 - p.a) ** 0.65;
    const l = lick(1);
    const r = lick(4);
    for (const [rgb, k, alpha] of [['60,8,10', 0.52, 0.55], ['205,28,12', 0.42, 0.95], ['255,98,18', 0.31, 1], ['255,190,44', 0.19, 1], ['255,250,205', 0.08, 1]] as const) {
      ctx.fillStyle = fade(rgb, alpha);
      band(ctx, s, (p) => -l(p) * k, (p) => r(p) * k);
    }
    // Tongues leap up behind the skater and burn out.
    marks(s, 0.19, (p, n) => {
      const side = (hash(n, 1) - 0.5) * 0.62;
      const pop = Math.min(1, 0.35 + p.a * 5) * (1 - p.a) ** 0.8;
      const flick = 0.85 + 0.25 * Math.sin(now * 21 + n * 2.7);
      const size = (0.17 + 0.15 * hash(n, 2)) * pop;
      const x = p.x + p.nx * side;
      const y = p.y + p.ny * side - p.a * 0.35;
      ctx.globalAlpha = Math.min(1, (1 - p.a) * 2.2);
      ctx.drawImage(tongue(), x - size, y - size * 1.6 * flick, size * 2, size * 2.3 * flick);
    });
    ctx.globalAlpha = 1;
    marks(s, 0.12, (p, n) => {
      const x = p.x + p.nx * (hash(n, 4) - 0.5) * 0.9 + Math.sin(now * 6 + n) * 0.06;
      const y = p.y + p.ny * (hash(n, 4) - 0.5) * 0.9 - p.a * (0.5 + 0.8 * hash(n, 5));
      stamp(ctx, glow(n % 3 ? '255,170,40' : '255,80,20'), x, y, 0.05 + 0.05 * hash(n, 6), Math.min(1, (1 - p.a) * 1.6));
    });
  }
};

const firefly: Style = (ctx, strands, now, fade) => {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strands) {
    const w: Along = (p) => 0.34 * (1 - p.a) ** 0.5;
    ctx.fillStyle = fade('8,70,58', 0.5);
    band(ctx, s, (p) => -w(p) * 1.1, (p) => w(p) * 1.1);
    ctx.fillStyle = fade('150,255,120', 0.3);
    band(ctx, s, (p) => -w(p) * 0.55, (p) => w(p) * 0.55);
    // Two vines braid along the track and sprout leaves.
    for (const sign of [-1, 1]) {
      const at: Along = (p) => sign * Math.sin(p.d * 3) * 0.2 * (1 - p.a * 0.4);
      ctx.strokeStyle = fade('9,66,46', 1);
      line(ctx, s, at, 0.095);
      ctx.strokeStyle = fade('74,222,116', 1);
      line(ctx, s, at, 0.045);
      marks(s, 0.34, (p, n) => {
        const out = n % 2 ? 1 : -1;
        const grow = Math.min(1, p.a * 6) * 0.17 * (1 - p.a * 0.5);
        const ang = Math.atan2(p.ny * out, p.nx * out) + 0.5 * sign + Math.sin(now * 4 + n) * 0.12;
        const x = p.x + p.nx * at(p);
        const y = p.y + p.ny * at(p);
        stamp(ctx, leaf(), x + Math.cos(ang) * grow, y + Math.sin(ang) * grow, grow, (1 - p.a) * 2, ang);
      });
    }
    // Fireflies wander off, each drawing a thread of light.
    marks(s, 0.26, (p, n) => {
      const wide = 0.2 + p.a * 0.55;
      const at = (t: number): Vec2 => ({
        x: p.x + Math.sin(t * (1.7 + hash(n, 1)) + n * 2.4) * wide,
        y: p.y + Math.cos(t * (2.1 + hash(n, 2)) + n * 1.3) * wide * 0.75 - p.a * 0.35,
      });
      const show = Math.min(1, p.a * 8) * Math.min(1, (1 - p.a) * 2) * (0.7 + 0.3 * Math.sin(now * 8 + n * 3));
      for (let i = 5; i > 0; i--) {
        const q = at(now - i * 0.05);
        stamp(ctx, glow('190,255,70'), q.x, q.y, 0.075 - i * 0.007, show * (0.55 - i * 0.08));
      }
      const q = at(now);
      stamp(ctx, glow('210,255,60'), q.x, q.y, 0.25, show * 0.85);
      stamp(ctx, glow('255,255,225'), q.x, q.y, 0.085, show * 1.4);
    });
  }
};

const stardust: Style = (ctx, strands, now, fade) => {
  for (const s of strands) {
    const w: Along = (p) => (0.38 + 0.03 * Math.sin(p.d * 6 + now * 3)) * (1 - p.a) ** 0.5;
    // A tear in the sky: gold rim, deep space inside.
    ctx.fillStyle = fade('255,196,64', 0.95);
    band(ctx, s, (p) => -w(p) * 1.1, (p) => w(p) * 1.1);
    ctx.fillStyle = fade('22,14,74', 1);
    band(ctx, s, (p) => -w(p) * 0.96, (p) => w(p) * 0.96);
    marks(s, 0.42, (p, n) => {
      const side = (hash(n, 1) - 0.5) * 0.35;
      stamp(ctx, glow(['255,80,190', '70,140,255', '150,90,255'][n % 3]!), p.x + p.nx * side, p.y + p.ny * side, 0.36 * (1 - p.a) ** 0.5, (1 - p.a) * 0.95);
    });
    // Constellations.
    const stars: { x: number; y: number; a: number; n: number }[] = [];
    marks(s, 0.3, (p, n) => {
      const side = (n % 2 ? 1 : -1) * (0.08 + 0.14 * hash(n, 2)) * (1 - p.a * 0.5);
      stars.push({ x: p.x + p.nx * side, y: p.y + p.ny * side, a: p.a, n });
    });
    ctx.strokeStyle = fade('210,225,255', 0.8);
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    for (const q of stars) ctx.lineTo(q.x, q.y);
    ctx.stroke();
    for (const q of stars) stamp(ctx, twinkle('150,190,255'), q.x, q.y, 0.13 + 0.03 * Math.sin(now * 9 + q.n * 2), (1 - q.a) * 1.6);
    // Shooting stars race from the skater down the trail.
    for (let i = 0; i < 2; i++) {
      const u = (now * 1.1 + i / 2) % 1;
      const side = i ? 0.2 : -0.17;
      for (let j = 0; j < 7; j++) {
        const at = s[Math.floor((1 - Math.max(0, u - j * 0.022)) * (s.length - 1))]!;
        stamp(ctx, j ? glow('255,236,160') : twinkle('255,225,120'), at.x + at.nx * side, at.y + at.ny * side, j ? 0.09 - j * 0.009 : 0.19, (1 - at.a) * (1.3 - j * 0.16));
      }
    }
    // Gold dust shakes loose.
    marks(s, 0.11, (p, n) => {
      const side = (hash(n, 5) < 0.5 ? -1 : 1) * (0.3 + p.a * (0.2 + 0.6 * hash(n, 6)));
      stamp(ctx, n % 4 ? glow('255,190,50') : twinkle('255,200,80'), p.x + p.nx * side, p.y + p.ny * side + p.a * p.a * 0.3, n % 4 ? 0.045 : 0.11, Math.min(1, (1 - p.a) * 1.5) * (0.6 + 0.4 * Math.sin(now * 14 + n * 1.9)));
    });
  }
};

const STYLES: Record<Exclude<TrailId, 'none'>, Style> = { rainbow, phantom, snow, cloud, water, aurora, flame, firefly, stardust };

/** Draw a trail in world space in the chosen style. `head` is the interpolated player position. */
export const drawTrail = (ctx: CanvasRenderingContext2D, trail: Trail, style: TrailId, now: number, head: Vec2 | null, skin: SkinId): void => {
  if (style === 'none') return;
  const strands = strandsOf(trail, now, head);
  if (!strands.length) return;
  ctx.save();
  ctx.imageSmoothingQuality = 'medium'; // small flakes stay crisp instead of noisy
  STYLES[style](ctx, strands, now, fader(ctx, strands), skin);
  ctx.restore();
};
