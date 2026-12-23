import type { HaloId } from '../config/cosmetics';
import { glow, stamp, twinkle } from './TrailRenderer';

const TAU = Math.PI * 2;
const RX = 0.36;
const RY = 0.125;

const ring = (ctx: CanvasRenderingContext2D, colour: string, width: number, grow = 0): void => {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.ellipse(0, 0, RX + grow, RY + grow * 0.5, 0, 0, TAU);
  ctx.stroke();
};

/** Shapes circling the ring: those behind are drawn first, smaller and dimmer. */
const orbit = (n: number, turn: number, fn: (x: number, y: number, near: number, i: number) => void): void => {
  Array.from({ length: n }, (_, i) => ({ i, a: turn + (i / n) * TAU }))
    .sort((p, q) => Math.sin(p.a) - Math.sin(q.a))
    .forEach(({ i, a }) => fn(Math.cos(a) * RX, Math.sin(a) * RY, 0.5 + 0.5 * Math.sin(a), i));
};

const HALOS: Record<Exclude<HaloId, 'halo-none'>, (ctx: CanvasRenderingContext2D, t: number) => void> = {
  // Normal: a ring of ice with crystals circling it.
  'halo-frost': (ctx, t) => {
    stamp(ctx, glow('120,220,255'), 0, 0, 0.62, 0.6);
    ring(ctx, '#1F6FC4', 0.115);
    ring(ctx, '#7FE3FF', 0.07);
    ring(ctx, '#FFFFFF', 0.025);
    orbit(6, t * 1.5, (x, y, near) => {
      const h = 0.09 + 0.05 * near;
      const w = h * 0.55;
      for (const [grow, colour] of [[0.022, '#1F6FC4'], [0, '#D8F7FF']] as const) {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.moveTo(x, y - h - grow * 1.6);
        ctx.lineTo(x + w + grow, y);
        ctx.lineTo(x, y + h + grow * 1.6);
        ctx.lineTo(x - w - grow, y);
        ctx.fill();
      }
      ctx.fillStyle = '#8FDcFF';
      ctx.beginPath();
      ctx.moveTo(x, y - h);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x, y + h);
      ctx.fill();
    });
    for (let i = 0; i < 3; i++) {
      const u = (t * 0.7 + i / 3) % 1;
      stamp(ctx, twinkle('150,225,255'), Math.sin(i * 2.4 + t) * 0.4, 0.05 - u * 0.4, 0.1, Math.sin(u * Math.PI));
    }
  },
  // Hard: burning iron.
  'halo-ember': (ctx, t) => {
    stamp(ctx, glow('255,90,20'), 0, -0.04, 0.68, 0.75);
    orbit(12, t * 0.9, (x, y, near, i) => {
      const h = (0.15 + 0.09 * near) * (0.75 + 0.35 * Math.sin(t * 13 + i * 2.3));
      const sway = Math.sin(t * 8 + i) * 0.03;
      for (const [k, colour] of [[1.25, '#B81414'], [1, '#FF6A13'], [0.58, '#FFE066']] as const) {
        const w = 0.075 * k;
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.moveTo(x - w, y);
        ctx.quadraticCurveTo(x - w, y - h * k * 0.5, x + sway, y - h * k);
        ctx.quadraticCurveTo(x + w, y - h * k * 0.5, x + w, y);
        ctx.quadraticCurveTo(x, y + w, x - w, y);
        ctx.fill();
      }
    });
    ring(ctx, '#5A0B12', 0.1);
    ring(ctx, '#FF5A1F', 0.05);
    ring(ctx, '#FFD45C', 0.018);
    for (let i = 0; i < 5; i++) {
      const u = (t * 0.9 + i / 5) % 1;
      stamp(ctx, glow('255,190,70'), Math.sin(i * 5.1) * 0.36 + Math.sin(t * 4 + i) * 0.04, -u * 0.5, 0.06, 1 - u);
    }
  },
  // One Life: gold with little wings and turning rays.
  'halo-gold': (ctx, t) => {
    stamp(ctx, glow('255,215,90'), 0, 0, 0.78, 0.8);
    ctx.save();
    ctx.scale(1, 0.6);
    ctx.rotate(t * 0.5);
    ctx.fillStyle = 'rgba(255,226,120,0.55)';
    for (let i = 0; i < 12; i++) {
      const r = i % 2 ? 0.56 : 0.74;
      const a = (i / 12) * TAU;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - 0.07) * 0.34, Math.sin(a - 0.07) * 0.34);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.lineTo(Math.cos(a + 0.07) * 0.34, Math.sin(a + 0.07) * 0.34);
      ctx.fill();
    }
    ctx.restore();
    const flap = Math.sin(t * 5) * 0.22;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * (RX + 0.02), 0);
      ctx.scale(side, 1);
      ctx.rotate(-0.35 + flap);
      for (const [pad, colour] of [[0.022, '#C98A12'], [0, '#FFFDF2']] as const) {
        ctx.fillStyle = colour;
        ctx.beginPath();
        for (const [x, y, r, w, a] of [[0.17, -0.09, 0.2, 0.06, -0.55], [0.17, -0.01, 0.17, 0.055, -0.15], [0.13, 0.05, 0.12, 0.045, 0.25]] as const) {
          ctx.moveTo(x, y);
          ctx.ellipse(x, y, r + pad, w + pad, a, 0, TAU);
        }
        ctx.fill();
      }
      ctx.restore();
    }
    ring(ctx, '#A8650A', 0.125);
    ring(ctx, '#FFC933', 0.085);
    ring(ctx, '#FFF6C9', 0.028);
    // A gleam runs around the ring.
    const a = t * 2.6;
    stamp(ctx, twinkle('255,240,170'), Math.cos(a) * RX, Math.sin(a) * RY, 0.17, 0.75 + 0.25 * Math.sin(a));
  },
};

/** Draw a halo floating with its centre at (x, y), in world units. */
export const drawHalo = (ctx: CanvasRenderingContext2D, id: HaloId, x: number, y: number, t: number, scale = 1): void => {
  if (id === 'halo-none') return;
  ctx.save();
  ctx.translate(x, y + Math.sin(t * 3) * 0.025);
  ctx.scale(scale, scale);
  ctx.rotate(Math.sin(t * 1.7) * 0.06);
  HALOS[id](ctx, t);
  ctx.restore();
};
