import { TileType, type LevelData } from '../level/types';

/**
 * Per-world scenery baked around the slabs. Everything hangs below the coast or floats far out
 * over the abyss, so none of it can be mistaken for something on the track.
 */
const hash = (x: number, y: number, k: number): number => {
  let h = (x * 374761393 + y * 668265263 + k * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const tileAt = (lv: LevelData, x: number, y: number): TileType => lv.grid[y]?.[x] ?? TileType.Void;

const dot = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, col: string): void => {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
};

/** A tapered hanging shape of length `len` and half-width `w`. */
const spike = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, len: number, col: string): void => {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(x - w, y);
  ctx.quadraticCurveTo(x - w * 0.2, y + len * 0.5, x, y + len);
  ctx.quadraticCurveTo(x + w * 0.2, y + len * 0.5, x + w, y);
  ctx.closePath();
  ctx.fill();
};

export const drawDrips = (ctx: CanvasRenderingContext2D, lv: LevelData, x0: number, y0: number, x1: number, y1: number, depth: number): void => {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      // Only under a straight stretch of south coast with open air below.
      if (tileAt(lv, x, y) === TileType.Void || tileAt(lv, x, y) === TileType.CrackedIce) continue;
      if (tileAt(lv, x - 1, y) === TileType.Void || tileAt(lv, x + 1, y) === TileType.Void) continue;
      if ([-1, 0, 1].some((d) => tileAt(lv, x + d, y + 1) !== TileType.Void) || tileAt(lv, x, y + 2) !== TileType.Void) continue;
      if (hash(x, y, 1) > 0.5) continue;
      const n = 1 + Math.floor(hash(x, y, 2) * 3);
      const base = y + 1 + depth - 0.03;
      for (let i = 0; i < n; i++) {
        const px = x + 0.18 + ((i + hash(x, y, 3 + i) * 0.7) / n) * 0.7;
        const len = 0.18 + hash(x, y, 9 + i) * 0.42;
        if (lv.theme === 'magma') {
          spike(ctx, px, base, 0.1, len, '#3B1F22');
          spike(ctx, px, base, 0.045, len * 0.75, '#FF8A2A');
          dot(ctx, px, base + len * 1.15, 0.03, 'rgba(255,170,60,0.8)');
        } else if (lv.theme === 'fairy') {
          ctx.strokeStyle = '#2F8F6E';
          ctx.lineWidth = 0.035;
          ctx.beginPath();
          ctx.moveTo(px, base);
          ctx.quadraticCurveTo(px + 0.16, base + len * 0.6, px, base + len * 1.2);
          ctx.stroke();
          const glow = hash(x, y, 20 + i) > 0.5 ? '255,228,130' : '140,255,220';
          dot(ctx, px, base + len * 1.2, 0.11, `rgba(${glow},0.22)`);
          dot(ctx, px, base + len * 1.2, 0.045, `rgba(${glow},0.95)`);
        } else if (lv.theme === 'rainbow') {
          const col = ['#FF9BC8', '#FFE08A', '#9DF2C4', '#A9C4FF'][Math.floor(hash(x, y, 30 + i) * 4)]!;
          ctx.strokeStyle = col;
          ctx.lineWidth = 0.14;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(px, base);
          ctx.lineTo(px, base + len * 0.6);
          ctx.stroke();
          dot(ctx, px - 0.025, base + len * 0.6 - 0.02, 0.025, 'rgba(255,255,255,0.9)');
        } else {
          spike(ctx, px, base, 0.09, len, 'rgba(190,236,255,0.85)');
          spike(ctx, px - 0.02, base, 0.03, len * 0.7, 'rgba(255,255,255,0.9)');
        }
      }
    }
  }
};

/** Small drifting chunks of each world, far from any track. */
export const drawIslets = (ctx: CanvasRenderingContext2D, lv: LevelData, x0: number, y0: number, x1: number, y1: number): void => {
  const [rock, cap] =
    lv.theme === 'magma'
      ? ['#4A2A2A', '#FF7A2A']
      : lv.theme === 'fairy'
        ? ['#17443C', '#5FD6A8']
        : lv.theme === 'rainbow'
          ? ['#7A5FC0', '#FFB7DD']
          : ['#2A557A', '#E8F6FF'];
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (hash(x, y, 40) > 0.02) continue;
      let clear = true;
      for (let dy = -2; dy <= 2 && clear; dy++)
        for (let dx = -2; dx <= 2 && clear; dx++) clear = tileAt(lv, x + dx, y + dy) === TileType.Void;
      if (!clear) continue;
      const cx = x + 0.5;
      const cy = y + 0.45;
      const r = 0.1 + hash(x, y, 41) * 0.16;
      ctx.save();
      ctx.globalAlpha = 0.38;
      // A jagged pebble, deliberately unlike a flat platform.
      ctx.fillStyle = rock;
      ctx.beginPath();
      ctx.moveTo(cx - r, cy);
      ctx.lineTo(cx - r * 0.35, cy - r * 0.8);
      ctx.lineTo(cx + r * 0.55, cy - r * 0.45);
      ctx.lineTo(cx + r, cy + r * 0.15);
      ctx.lineTo(cx + r * 0.1, cy + r * 1.3);
      ctx.closePath();
      ctx.fill();
      dot(ctx, cx - r * 0.1, cy - r * 0.45, r * 0.22, cap);
      ctx.restore();
    }
  }
};
