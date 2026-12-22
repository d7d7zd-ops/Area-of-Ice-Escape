import { TILE_COLORS, type ThemePalette } from '../config/constants';
import { levelOutline } from '../level/Outline';
import { TileType, type LevelData } from '../level/types';
import { shade } from './color';
import { drawDrips, drawIslets } from './EdgeDecor';

/** Tiles per baked chunk side. */
const CHUNK = 8;
/** Floating-slab side-wall depth and drop-shadow reach, in tiles. */
export const SLAB_DEPTH = 0.3;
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
  /** Smoothed coastline of the current level, in tile units. */
  coast: Path2D = new Path2D();
  /** The coastline plus its side walls (clip region for tiles drawn live). */
  coastWithWalls: Path2D = new Path2D();

  /** Reset for a new level / theme / zoom. */
  prepare(level: LevelData, pal: ThemePalette, pxPerTile: number): void {
    const px = Math.max(8, Math.min(MAX_BAKE_PX, Math.round(pxPerTile)));
    if (level !== this.level || pal !== this.pal || px !== this.px) {
      this.chunks.clear();
      if (level !== this.level) this.buildCoast(level);
      this.level = level;
      this.pal = pal;
      this.px = px;
    }
  }

  private buildCoast(level: LevelData): void {
    const p = new Path2D();
    for (const loop of levelOutline(level)) {
      // Curve through the segment midpoints so no facet shows at any zoom.
      const n = loop.length;
      const mid = (i: number): [number, number] => [(loop[i]!.x + loop[(i + 1) % n]!.x) / 2, (loop[i]!.y + loop[(i + 1) % n]!.y) / 2];
      p.moveTo(...mid(n - 1));
      for (let i = 0; i < n; i++) p.quadraticCurveTo(loop[i]!.x, loop[i]!.y, ...mid(i));
      p.closePath();
    }
    this.coast = p;
    const w = new Path2D();
    w.addPath(p);
    w.addPath(p, new DOMMatrix().translate(0, SLAB_DEPTH));
    this.coastWithWalls = w;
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
    // Empty chunk? Neighbouring rows count too: walls hang down and the smoothed coast bulges up.
    let any = false;
    for (let y = cy * CHUNK - 1; y <= cy * CHUNK + CHUNK && !any; y++)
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
    const x0 = cx * CHUNK - 1;
    const y0 = cy * CHUNK - 1;
    const N = CHUNK + 2;
    const onePx = 1 / px;
    // Shapes are built over the chunk plus a 2-tile apron so rounding is consistent at seams.
    const bx0 = x0 - 1;
    const by0 = y0 - 1;
    const bx1 = x0 + N + 1;
    const by1 = y0 + N + 1;
    const isStatic = (x: number, y: number): boolean => {
      const t = at(x, y);
      return t !== TileType.Void && !isDynamicTile(t);
    };
    const slab = this.coast;
    /** Tiles of one material, spilling into neighbouring shore slivers (clip to `slab`). */
    const material = (mat: TileType, r: number): Path2D => {
      const member = (x: number, y: number): boolean =>
        at(x, y) === mat ||
        (at(x, y) === TileType.Void && (at(x - 1, y) === mat || at(x + 1, y) === mat || at(x, y - 1) === mat || at(x, y + 1) === mat));
      return roundedPath(bx0, by0, bx1, by1, member, member, r);
    };

    // 1) Soft drop shadow cast into the abyss (stacked offset fills, no blur filter needed).
    ctx.save();
    for (let k = 0; k < 5; k++) {
      ctx.globalAlpha = 0.07;
      ctx.translate(0.03, 0.12);
      ctx.fillStyle = '#000';
      ctx.fill(slab);
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // 2) Extruded side walls: the whole slab outline swept downward, dark at the base.
    const sideBase = pal.iceSide;
    const layers = Math.max(4, Math.round(SLAB_DEPTH * px * 0.5));
    for (let k = layers; k >= 1; k--) {
      const f = k / layers;
      ctx.save();
      ctx.translate(0, SLAB_DEPTH * f);
      ctx.fillStyle = shade(sideBase, -0.55 * f);
      ctx.fill(slab);
      ctx.restore();
    }
    // Snow / special materials tint their own walls.
    for (const [mat, col] of [
      [TileType.Snow, TILE_COLORS.snowSide],
      [TileType.NitroIce, '#0E4C99'],
      [TileType.CurseIce, '#5B2391'],
      [TileType.Finish, '#141F3B'],
    ] as const) {
      const path = material(mat, 0.34);
      for (let k = layers; k >= 1; k--) {
        const f = k / layers;
        ctx.save();
        ctx.translate(0, SLAB_DEPTH * f);
        ctx.clip(slab);
        ctx.fillStyle = shade(col, -0.5 * f);
        ctx.fill(path);
        ctx.restore();
      }
    }
    // Thin bright lip where the wall meets the top.
    ctx.save();
    ctx.translate(0, 0.05);
    ctx.fillStyle = shade(pal.iceSide, 0.35);
    ctx.fill(slab);
    ctx.restore();

    // 3) Top faces: ice base with a bevel highlight on the upper-left rims.
    ctx.save();
    ctx.clip(slab);
    ctx.fillStyle = shade(pal.iceTop, 0.55);
    ctx.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
    ctx.translate(0.05, 0.08);
    ctx.fillStyle = pal.iceTop;
    ctx.fill(slab);
    ctx.restore();

    // 4) Frosted texture clipped to the ice: big soft clouds, glints and speckles.
    ctx.save();
    ctx.clip(slab);
    for (let y = by0; y < by1; y++) {
      for (let x = bx0; x < bx1; x++) {
        if (!isStatic(x, y)) continue;
        const r = hash(x, y);
        if (r < 0.18) {
          const gx = x + hash(x + 7, y) ;
          const gy = y + hash(x, y + 7);
          const rg = ctx.createRadialGradient(gx, gy, 0, gx, gy, 1.0);
          rg.addColorStop(0, 'rgba(255,255,255,0.16)');
          rg.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = rg;
          ctx.fillRect(gx - 1, gy - 1, 2, 2);
        } else if (r > 0.86) {
          const gx = x + 0.2 + hash(x + 3, y) * 0.5;
          const gy = y + 0.2 + hash(x, y + 3) * 0.5;
          const rg = ctx.createRadialGradient(gx, gy, 0, gx, gy, 0.95);
          rg.addColorStop(0, 'rgba(0,40,80,0.07)');
          rg.addColorStop(1, 'rgba(0,40,80,0)');
          ctx.fillStyle = rg;
          ctx.fillRect(gx - 0.95, gy - 0.95, 1.9, 1.9);
        }
        if (r > 0.6 && r < 0.72) {
          ctx.strokeStyle = 'rgba(255,255,255,0.28)';
          ctx.lineWidth = 0.035;
          ctx.lineCap = 'round';
          ctx.beginPath();
          const o = hash(x + 1, y + 2) * 0.5;
          ctx.moveTo(x + o, y + 0.9);
          ctx.lineTo(x + o + 0.45, y + 0.45);
          ctx.moveTo(x + o + 0.18, y + 0.95);
          ctx.lineTo(x + o + 0.4, y + 0.73);
          ctx.stroke();
        }
        if (r > 0.3 && r < 0.36) {
          ctx.fillStyle = 'rgba(255,255,255,0.5)';
          ctx.beginPath();
          ctx.arc(x + hash(x, y + 9), y + hash(x + 9, y), 0.035, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();

    // Frosting along the whole coast.
    ctx.save();
    ctx.clip(slab);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 0.22;
    ctx.stroke(slab);
    ctx.restore();

    // Rainbow Dream: a prismatic rim along the coast; the ice itself stays plain so hazards read.
    if (lv.theme === 'rainbow') {
      const cols = ['255,110,180', '255,205,80', '95,235,160', '120,160,255'];
      const P = 8.8; // world-anchored period along x + y, so chunks join
      const d0 = Math.floor((bx0 + by0) / P) * P;
      const n = Math.ceil((bx1 + by1 - d0) / P);
      const band = (alpha: number): CanvasGradient => {
        const g = ctx.createLinearGradient(d0 / 2, d0 / 2, (d0 + n * P) / 2, (d0 + n * P) / 2);
        for (let i = 0; i <= n * 4; i++) g.addColorStop(i / (n * 4), `rgba(${cols[i % 4]},${alpha})`);
        return g;
      };
      ctx.save();
      ctx.clip(slab);
      ctx.fillStyle = band(0.1);
      ctx.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
      ctx.strokeStyle = band(0.6);
      ctx.lineWidth = 0.75;
      ctx.stroke(slab);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 0.18;
      ctx.stroke(slab);
      ctx.restore();
    }

    // 5) Material overlays with their own rounded shapes (snow drifts, nitro, curse, finish).
    const overlay = (mat: TileType, fill: () => void, rim: string): void => {
      const path = material(mat, 0.3);
      // Bevel: rim colour, then the fill shifted down-right leaves a lit upper-left edge.
      ctx.save();
      ctx.clip(slab);
      ctx.clip(path);
      ctx.fillStyle = rim;
      ctx.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
      ctx.translate(0.04, 0.07);
      ctx.clip(path);
      ctx.translate(-0.04, -0.07);
      fill();
      ctx.restore();
    };
    overlay(
      TileType.Snow,
      () => {
        ctx.fillStyle = TILE_COLORS.snowTop;
        ctx.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
        for (let y = y0; y < y0 + N; y++)
          for (let x = x0; x < x0 + N; x++) {
            if (at(x, y) !== TileType.Snow) continue;
            ctx.fillStyle = 'rgba(150,180,215,0.25)';
            for (let q = 0; q < 3; q++) {
              ctx.beginPath();
              ctx.arc(x + hash(x + q * 5, y) * 0.9 + 0.05, y + hash(x, y + q * 5) * 0.9 + 0.05, 0.035, 0, Math.PI * 2);
              ctx.fill();
            }
            if (hash(x, y) > 0.7) {
              const g2 = ctx.createRadialGradient(x + 0.5, y + 0.5, 0, x + 0.5, y + 0.5, 0.9);
              g2.addColorStop(0, 'rgba(190,215,240,0.35)');
              g2.addColorStop(1, 'rgba(190,215,240,0)');
              ctx.fillStyle = g2;
              ctx.fillRect(x - 0.4, y - 0.4, 1.8, 1.8);
            }
          }
      },
      'rgba(170,195,225,0.6)',
    );
    overlay(
      TileType.NitroIce,
      () => {
        ctx.fillStyle = '#1E8CF5';
        ctx.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
        sheen(ctx, bx0, by0, bx1, by1, 'rgba(255,255,255,0.08)');
      },
      'rgba(170,220,255,0.7)',
    );
    overlay(
      TileType.CurseIce,
      () => {
        ctx.fillStyle = '#A050F2';
        ctx.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
        sheen(ctx, bx0, by0, bx1, by1, 'rgba(255,255,255,0.07)');
      },
      'rgba(230,200,255,0.6)',
    );
    overlay(
      TileType.Finish,
      () => {
        for (let y = by0; y < by1; y++)
          for (let x = bx0; x < bx1; x++)
            for (let q = 0; q < 4; q++) {
              const qx = q % 2;
              const qy = q >> 1;
              ctx.fillStyle = (x * 2 + qx + y * 2 + qy) % 2 === 0 ? TILE_COLORS.finishA : TILE_COLORS.finishB;
              ctx.fillRect(x + qx * 0.5, y + qy * 0.5, 0.5 + onePx, 0.5 + onePx);
            }
      },
      'rgba(255,255,255,0.7)',
    );
    // Cracked ice is drawn live: punch its cells out of the static slab.
    for (let y = by0; y < by1; y++)
      for (let x = bx0; x < bx1; x++) if (at(x, y) === TileType.CrackedIce) ctx.clearRect(x, y, 1, 1);
    drawDrips(ctx, lv, bx0, by0, bx1, by1, SLAB_DEPTH);
    drawIslets(ctx, lv, bx0, by0, bx1, by1);
    return canvas;
  }
}

/** World-anchored diagonal sheen bands (seamless across chunks). */
const sheen = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, col: string): void => {
  ctx.strokeStyle = col;
  ctx.lineWidth = 0.35;
  ctx.beginPath();
  for (let d = Math.floor((x0 + y0) / 3) * 3; d < x1 + y1; d += 3) {
    ctx.moveTo(d - y0, y0);
    ctx.lineTo(d - y1, y1);
  }
  ctx.stroke();
};

/**
 * Union of unit squares for every tile where `member` holds, with exterior corners rounded
 * (a corner is rounded when neither orthogonal neighbour nor the diagonal is `ground`).
 */
const roundedPath = (
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  member: (x: number, y: number) => boolean,
  ground: (x: number, y: number) => boolean,
  r: number,
): Path2D => {
  const p = new Path2D();
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (!member(x, y)) continue;
      const open = (dx: number, dy: number): boolean => !ground(x + dx, y) && !ground(x, y + dy) && !ground(x + dx, y + dy);
      const tl = open(-1, -1) ? r : 0;
      const tr = open(1, -1) ? r : 0;
      const br = open(1, 1) ? r : 0;
      const bl = open(-1, 1) ? r : 0;
      p.moveTo(x + tl, y);
      p.lineTo(x + 1 - tr, y);
      if (tr) p.arcTo(x + 1, y, x + 1, y + tr, tr);
      p.lineTo(x + 1, y + 1 - br);
      if (br) p.arcTo(x + 1, y + 1, x + 1 - br, y + 1, br);
      p.lineTo(x + bl, y + 1);
      if (bl) p.arcTo(x, y + 1, x, y + 1 - bl, bl);
      p.lineTo(x, y + tl);
      if (tl) p.arcTo(x, y, x + tl, y, tl);
      p.closePath();
    }
  }
  // Concave fillets: soften inside corners (staircase diagonals read as smooth slopes).
  const f = r * 0.75;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (ground(x, y)) continue;
      for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        if (!member(x + dx, y) || !member(x, y + dy)) continue;
        const cx = dx < 0 ? x : x + 1; // corner point shared with both member neighbours
        const cy = dy < 0 ? y : y + 1;
        // Corner piece inside the void cell: C → P1 → (arc tangent at P1, P2) → C.
        p.moveTo(cx, cy);
        p.lineTo(cx - dx * f, cy);
        p.arcTo(cx, cy, cx, cy - dy * f, f);
        p.lineTo(cx, cy);
        p.closePath();
      }
    }
  }
  return p;
};
