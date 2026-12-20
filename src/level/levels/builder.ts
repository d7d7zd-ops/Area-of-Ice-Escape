import { TileType, type Vec2 } from '../types';

/**
 * Small authoring helper: paint tiles with rectangles and smooth (Catmull-Rom) corridors so
 * curved ice lanes can be written as a handful of control points.
 */
export class GridBuilder {
  readonly grid: TileType[][];

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.grid = Array.from({ length: height }, () => new Array<TileType>(width).fill(TileType.Void));
  }

  set(x: number, y: number, t: TileType): this {
    const row = this.grid[y];
    if (row && x >= 0 && x < this.width) row[x] = t;
    return this;
  }

  /** Inclusive tile rectangle. */
  rect(x0: number, y0: number, x1: number, y1: number, t: TileType): this {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.set(x, y, t);
    return this;
  }

  /** Paint every tile whose centre lies inside the circle. */
  disk(cx: number, cy: number, r: number, t: TileType, only?: TileType): this {
    for (let y = Math.floor(cy - r) - 1; y <= Math.ceil(cy + r) + 1; y++)
      for (let x = Math.floor(cx - r) - 1; x <= Math.ceil(cx + r) + 1; x++) {
        if (only !== undefined && this.grid[y]?.[x] !== only) continue;
        if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r) this.set(x, y, t);
      }
    return this;
  }

  /**
   * Paint every tile whose centre lies within `width/2` of a smooth curve through `points`.
   * `only` restricts painting to tiles currently of that type (e.g. paint over Void only).
   */
  corridor(points: Vec2[], width: number, t: TileType, only?: TileType): this {
    const samples = smoothPath(points, 8);
    const hw = width / 2;
    const hw2 = hw * hw;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of samples) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    for (let y = Math.floor(minY - hw) - 1; y <= Math.ceil(maxY + hw) + 1; y++) {
      for (let x = Math.floor(minX - hw) - 1; x <= Math.ceil(maxX + hw) + 1; x++) {
        if (only !== undefined && this.grid[y]?.[x] !== only) continue;
        const c = { x: x + 0.5, y: y + 0.5 };
        for (let i = 1; i < samples.length; i++) {
          if (segDistSq(c, samples[i - 1]!, samples[i]!) <= hw2) {
            this.set(x, y, t);
            break;
          }
        }
      }
    }
    return this;
  }

  /** Parse ASCII rows into the grid at an offset. Legend: see `ASCII_LEGEND`. */
  ascii(rows: string[], ox = 0, oy = 0): this {
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const t = ASCII_LEGEND[row[x]!];
        if (t !== undefined && t !== null) this.set(ox + x, oy + y, t);
      }
    });
    return this;
  }
}

/** `null` = leave unchanged. */
export const ASCII_LEGEND: Record<string, TileType | null> = {
  ' ': null,
  '.': TileType.Void,
  S: TileType.Snow,
  I: TileType.Ice,
  N: TileType.NitroIce,
  C: TileType.CrackedIce,
  X: TileType.CurseIce,
  F: TileType.Finish,
};

const segDistSq = (p: Vec2, a: Vec2, b: Vec2): number => {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const l = abx * abx + aby * aby;
  let t = l > 0 ? ((p.x - a.x) * abx + (p.y - a.y) * aby) / l : 0;
  t = Math.max(0, Math.min(1, t));
  const dx = a.x + abx * t - p.x;
  const dy = a.y + aby * t - p.y;
  return dx * dx + dy * dy;
};

/** Centripetal-ish uniform Catmull-Rom sampling through all control points. */
export const smoothPath = (pts: Vec2[], perSeg: number): Vec2[] => {
  if (pts.length < 3) return pts.map((p) => ({ ...p }));
  const out: Vec2[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push({ ...pts[pts.length - 1]! });
  return out;
};

/** Evenly spaced points along a smooth path (for guide coins). */
export const pointsAlong = (pts: Vec2[], spacing: number, skipStart = 0, skipEnd = 0): Vec2[] => {
  const s = smoothPath(pts, 16);
  const out: Vec2[] = [];
  let total = 0;
  const lens: number[] = [0];
  for (let i = 1; i < s.length; i++) {
    total += Math.hypot(s[i]!.x - s[i - 1]!.x, s[i]!.y - s[i - 1]!.y);
    lens.push(total);
  }
  for (let d = skipStart; d <= total - skipEnd; d += spacing) {
    let i = 1;
    while (i < lens.length - 1 && lens[i]! < d) i++;
    const seg = lens[i]! - lens[i - 1]! || 1;
    const t = (d - lens[i - 1]!) / seg;
    const a = s[i - 1]!;
    const b = s[i]!;
    out.push({ x: +(a.x + (b.x - a.x) * t).toFixed(2), y: +(a.y + (b.y - a.y) * t).toFixed(2) });
  }
  return out;
};
