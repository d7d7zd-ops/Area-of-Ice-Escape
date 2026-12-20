import type { TrailId } from '../config/cosmetics';
import type { Vec2 } from '../level/types';

export interface TrailPoint {
  x: number;
  y: number;
  /** Sim time the point was laid down. */
  t: number;
  /** Start of a new strand (after a hop / respawn). */
  brk: boolean;
}

/** Seconds a trail point lives. */
export const TRAIL_LIFE = 0.45;
const MAX_POINTS = 64;

/** Ring of recent skate positions, fed once per physics step. */
export class Trail {
  readonly pts: TrailPoint[] = [];
  private pendingBreak = true;

  push(p: Vec2, t: number): void {
    this.pts.push({ x: p.x, y: p.y, t, brk: this.pendingBreak });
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

/** Draw a trail in world space in the chosen style. `head` is the interpolated player position. */
export const drawTrail = (ctx: CanvasRenderingContext2D, trail: Trail, style: TrailId, now: number, head: Vec2 | null): void => {
  const pts = trail.pts;
  if (pts.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (style === 'neon-cyan' || style === 'flame' || style === 'rainbow') ctx.globalCompositeOperation = 'lighter';
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    if (b.brk) continue;
    const age = (now - b.t) / TRAIL_LIFE;
    if (age >= 1) continue;
    const k = 1 - age;
    const bx = i === pts.length - 1 && head ? head.x : b.x;
    const by = i === pts.length - 1 && head ? head.y : b.y;
    switch (style) {
      case 'neon-cyan':
        ctx.strokeStyle = `rgba(0,240,255,${0.15 * k})`;
        ctx.lineWidth = 0.45 * k;
        seg(ctx, a.x, a.y, bx, by);
        ctx.strokeStyle = `rgba(180,255,255,${0.9 * k})`;
        ctx.lineWidth = 0.1 * k + 0.02;
        seg(ctx, a.x, a.y, bx, by);
        break;
      case 'flame': {
        const fl = 0.85 + 0.3 * Math.sin(b.t * 40 + i);
        ctx.strokeStyle = `rgba(255,${Math.round(80 + 140 * k)},0,${0.45 * k})`;
        ctx.lineWidth = 0.5 * k * fl;
        seg(ctx, a.x, a.y, bx, by);
        ctx.strokeStyle = `rgba(255,240,170,${0.6 * k})`;
        ctx.lineWidth = 0.12 * k;
        seg(ctx, a.x, a.y, bx, by);
        break;
      }
      case 'rainbow':
        ctx.strokeStyle = `hsla(${(b.t * 360 * 1.2) % 360},95%,60%,${0.75 * k})`;
        ctx.lineWidth = 0.42 * k + 0.04;
        seg(ctx, a.x, a.y, bx, by);
        break;
      case 'pixel-sparks':
        if (i % 2 === 0) {
          const s = 0.16 * k + 0.04;
          ctx.fillStyle = i % 4 === 0 ? `rgba(255,255,255,${k})` : `rgba(120,255,160,${k})`;
          const jx = Math.sin(b.t * 91 + i) * 0.18 * age;
          const jy = Math.cos(b.t * 77 + i) * 0.18 * age;
          ctx.fillRect(b.x + jx - s / 2, b.y + jy - s / 2, s, s);
        }
        break;
      default:
        // Ice Mist: soft, wide, pale.
        ctx.strokeStyle = `rgba(235,250,255,${0.42 * k})`;
        ctx.lineWidth = 0.55 * k;
        seg(ctx, a.x, a.y, bx, by);
    }
  }
  ctx.restore();
};

const seg = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void => {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
};
