import { TILE_COLORS, type ThemePalette } from '../config/constants';
import { TileType, type LevelData } from '../level/types';
import { shade } from './color';

/** Tiles per baked chunk side. */
const CHUNK = 8;
/** Floating-slab side-wall depth and drop-shadow reach, in tiles. */
export const SLAB_DEPTH = 0.3;
const SHADOW_REACH = 0.55;
/** Upper bound on baked pixels per tile (memory guard on high-DPR screens). */
const MAX_BAKE_PX = 96;
/** Maximum cached chunks (LRU). */
const MAX_CHUNKS = 36;

interface Chunk {
  /** null = nothing to draw (all void, no walls) — skipped entirely. */
  canvas: HTMLCanvasElement | null;
  used: number;
}

/** Tiles that are animated or change state are drawn live, never baked. */
export const isDynamicTile = (t: TileType): boolean => t === TileType.CrackedIce;

const hash = (x: number, y: number): number => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/**
 * Pre-renders the static terrain into offscreen chunk canvases: thick floating ice slabs with
 * a top face, a crisp bevel highlight, a dark side wall and a soft drop shadow into the abyss.
 * Chunks are baked lazily at the current zoom and kept in a small LRU cache.
 */
export class TileBaker {
  private chunks = new Map<string, Chunk>();
  private level: LevelData | null = null;
  private pal: ThemePalette | null = null;
  private px = 0;
  private frame = 0;

  /** Reset for a new level / theme / zoom. */
  prepare(level: LevelData, pal: ThemePalette, pxPerTile: number): void {
    const px = Math.max(8, Math.min(MAX_BAKE_PX, Math.round(pxPerTile)));
    if (level !== this.level || pal !== this.pal || px !== this.px) {
      this.chunks.clear();
      this.level = level;
      this.pal = pal;
      this.px = px;
    }
  }

  /** Draw all chunks overlapping the view. ctx must be in world (tile) space. */
  draw(ctx: CanvasRenderingContext2D, left: number, top: number, wTiles: number, hTiles: number): void {
    const lv = this.level;
    if (!lv) return;
    this.frame++;
    const cx0 = Math.max(0, Math.floor(left / CHUNK));
    const cy0 = Math.max(0, Math.floor(top / CHUNK));
    const cx1 = Math.min(Math.ceil(lv.width / CHUNK) - 1, Math.floor((left + wTiles) / CHUNK));
    // One more chunk row below the grid holds the last row's walls and shadows.
    const cy1 = Math.min(Math.ceil((lv.height + 1) / CHUNK) - 1, Math.floor((top + hTiles) / CHUNK));
    const px = this.px;
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = this.chunk(cx, cy);
        if (!c.canvas) continue;
        // Source skips the 1-tile bake margin so edge texels sample real neighbour pixels (no seams).
        ctx.drawImage(c.canvas, px, px, CHUNK * px, CHUNK * px, cx * CHUNK, cy * CHUNK, CHUNK, CHUNK);
      }
    }
    if (this.chunks.size > MAX_CHUNKS) this.evict();
  }

  private chunk(cx: number, cy: number): Chunk {
    const key = `${cx},${cy}`;
    let c = this.chunks.get(key);
    if (!c) {
      c = { canvas: this.bake(cx, cy), used: this.frame };
      this.chunks.set(key, c);
    }
    c.used = this.frame;
    return c;
  }

  private evict(): void {
    const arr = [...this.chunks.entries()].sort((a, b) => a[1].used - b[1].used);
    for (let i = 0; i < arr.length - MAX_CHUNKS; i++) this.chunks.delete(arr[i]![0]);
  }

  private bake(cx: number, cy: number): HTMLCanvasElement | null {
    const lv = this.level!;
    // Empty chunk (no static tile in it or in the row above that could cast a wall)?
    let any = false;
    for (let y = cy * CHUNK - 1; y < cy * CHUNK + CHUNK && !any; y++)
      for (let x = cx * CHUNK - 1; x <= cx * CHUNK + CHUNK && !any; x++) {
        const t = lv.grid[y]?.[x];
        any = t !== undefined && t !== TileType.Void && !isDynamicTile(t);
      }
    if (!any) return null;
    const pal = this.pal!;
    const px = this.px;
    // Baked with a 1-tile margin on every side; walls/shadows of the row above fall into it.
    const canvas = document.createElement('canvas');
    canvas.width = (CHUNK + 2) * px;
    canvas.height = (CHUNK + 2) * px;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(px, px);
    ctx.translate(-cx * CHUNK + 1, -cy * CHUNK + 1);
    const g = lv.grid;
    const at = (x: number, y: number): TileType => g[y]?.[x] ?? TileType.Void;
    const solid = (x: number, y: number): boolean => at(x, y) !== TileType.Void;
    const x0 = cx * CHUNK - 1;
    const y0 = cy * CHUNK - 1;
    const N = CHUNK + 2;
    const onePx = 1 / px;

    // 1) Drop shadows + side walls (only into void below a solid tile).
    for (let y = y0; y < y0 + N; y++) {
      for (let x = x0; x < x0 + N; x++) {
        const t = at(x, y);
        if (t === TileType.Void || isDynamicTile(t) || solid(x, y + 1)) continue;
        const sg = ctx.createLinearGradient(0, y + 1 + SLAB_DEPTH, 0, y + 1 + SLAB_DEPTH + SHADOW_REACH);
        sg.addColorStop(0, 'rgba(0,0,0,0.35)');
        sg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(x - 0.08, y + 1 + SLAB_DEPTH, 1.16, SHADOW_REACH);
        const side = t === TileType.Snow ? TILE_COLORS.snowSide : sideColor(t, pal);
        const wg = ctx.createLinearGradient(0, y + 1, 0, y + 1 + SLAB_DEPTH);
        wg.addColorStop(0, side);
        wg.addColorStop(1, shade(side, -0.45));
        ctx.fillStyle = wg;
        ctx.fillRect(x, y + 1, 1 + onePx, SLAB_DEPTH);
        // Vertical ice striations on the wall.
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        const r = hash(x, y);
        ctx.fillRect(x + 0.15 + r * 0.5, y + 1, 0.05, SLAB_DEPTH * 0.8);
        // Wall ends get a darker vertical edge where the slab stops.
        if (!solid(x - 1, y) || solid(x - 1, y + 1)) {
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          ctx.fillRect(x, y + 1, 0.06, SLAB_DEPTH);
        }
        if (!solid(x + 1, y) || solid(x + 1, y + 1)) {
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.fillRect(x + 1 - 0.06, y + 1, 0.06, SLAB_DEPTH);
        }
      }
    }

    // 2) Top faces.
    for (let y = y0; y < y0 + N; y++) {
      for (let x = x0; x < x0 + N; x++) {
        const t = at(x, y);
        if (t === TileType.Void || isDynamicTile(t)) continue;
        drawTop(ctx, t, x, y, pal);
      }
    }

    // 3) Edges: bevel highlight on top edges, soft rims elsewhere, snow fluff.
    for (let y = y0; y < y0 + N; y++) {
      for (let x = x0; x < x0 + N; x++) {
        const t = at(x, y);
        if (t === TileType.Void || isDynamicTile(t)) continue;
        if (!solid(x, y - 1)) {
          ctx.fillStyle = 'rgba(255,255,255,0.95)';
          ctx.fillRect(x, y, 1 + onePx, 2 * onePx + 0.02);
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.fillRect(x, y + 2 * onePx + 0.02, 1 + onePx, 0.06);
        }
        if (!solid(x - 1, y)) {
          ctx.fillStyle = 'rgba(255,255,255,0.45)';
          ctx.fillRect(x, y, 0.05, 1 + onePx);
        }
        if (!solid(x + 1, y)) {
          ctx.fillStyle = 'rgba(0,30,60,0.22)';
          ctx.fillRect(x + 0.95, y, 0.05, 1 + onePx);
        }
        if (!solid(x, y + 1)) {
          ctx.fillStyle = 'rgba(0,30,60,0.18)';
          ctx.fillRect(x, y + 0.94, 1 + onePx, 0.06);
        }
        // Snow meeting ice: soft scalloped drift edge.
        if (t === TileType.Snow) {
          ctx.fillStyle = TILE_COLORS.snowTop;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const n = at(x + dx, y + dy);
            if (n === TileType.Void || n === TileType.Snow) continue;
            for (let k = 0; k < 3; k++) {
              const u = (k + 0.5) / 3;
              const bx = dx === 0 ? x + u : dx > 0 ? x + 1 : x;
              const by = dy === 0 ? y + u : dy > 0 ? y + 1 : y;
              ctx.beginPath();
              ctx.arc(bx, by, 0.14 + hash(x * 3 + k, y) * 0.05, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }
    }
    return canvas;
  }
}

const sideColor = (t: TileType, pal: ThemePalette): string => {
  switch (t) {
    case TileType.NitroIce:
      return '#0E4C99';
    case TileType.CurseIce:
      return '#5B2391';
    case TileType.Finish:
      return '#7A1430';
    default:
      return pal.iceSide;
  }
};

const drawTop = (ctx: CanvasRenderingContext2D, t: TileType, x: number, y: number, pal: ThemePalette): void => {
  const r = hash(x, y);
  switch (t) {
    case TileType.Snow: {
      ctx.fillStyle = TILE_COLORS.snowTop;
      ctx.fillRect(x, y, 1.002, 1.002);
      ctx.fillStyle = 'rgba(150,180,210,0.22)';
      for (let k = 0; k < 3; k++) {
        const a = hash(x + k * 17, y - k * 5);
        const b = hash(x - k * 11, y + k * 3);
        ctx.fillRect(x + a * 0.9, y + b * 0.9, 0.06, 0.06);
      }
      break;
    }
    case TileType.Finish: {
      ctx.fillStyle = TILE_COLORS.finishA;
      ctx.fillRect(x, y, 1.002, 1.002);
      ctx.fillStyle = TILE_COLORS.finishB;
      ctx.fillRect(x, y, 0.5, 0.5);
      ctx.fillRect(x + 0.5, y + 0.5, 0.5, 0.5);
      break;
    }
    case TileType.NitroIce: {
      ctx.fillStyle = shade(TILE_COLORS.nitro, (r - 0.5) * 0.08);
      ctx.fillRect(x, y, 1.002, 1.002);
      break;
    }
    case TileType.CurseIce: {
      ctx.fillStyle = shade(TILE_COLORS.curse, (r - 0.5) * 0.08);
      ctx.fillRect(x, y, 1.002, 1.002);
      break;
    }
    default: {
      // Regular ice: per-tile brightness jitter + glossy diagonal streaks.
      ctx.fillStyle = shade(pal.iceTop, (r - 0.5) * 0.07);
      ctx.fillRect(x, y, 1.002, 1.002);
      if (r > 0.55) {
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 0.035;
        ctx.beginPath();
        const o = r * 0.6;
        ctx.moveTo(x + o, y + 0.95);
        ctx.lineTo(x + o + 0.35, y + 0.6);
        ctx.stroke();
      }
      if (r < 0.12) {
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.arc(x + 0.3 + r * 3, y + 0.3, 0.04, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
};
