import { TileType, type Vec2 } from '../level/types';

/** Anything the player can query for the ground under a point. */
export interface Terrain {
  /** Effective surface at world point (collapsed cracked ice reads as Void, rafts read as Ice). */
  surfaceAt(x: number, y: number): TileType;
}

/** Raw grid lookup; anything outside the grid is Void. */
export const gridTileAt = (grid: TileType[][], x: number, y: number): TileType => {
  const ty = Math.floor(y);
  const row = grid[ty];
  if (!row) return TileType.Void;
  const t = row[Math.floor(x)];
  return t === undefined ? TileType.Void : t;
};

export const isSolid = (t: TileType): boolean => t !== TileType.Void;

/** Circle vs circle overlap. */
export const circlesOverlap = (a: Vec2, ra: number, b: Vec2, rb: number): boolean => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const r = ra + rb;
  return dx * dx + dy * dy < r * r;
};

/** Squared distance from point p to segment ab. */
export const pointSegDistSq = (p: Vec2, a: Vec2, b: Vec2): number => {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len = abx * abx + aby * aby;
  let t = len > 0 ? ((p.x - a.x) * abx + (p.y - a.y) * aby) / len : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = a.x + abx * t - p.x;
  const cy = a.y + aby * t - p.y;
  return cx * cx + cy * cy;
};

/** Circle vs (thick) segment overlap. */
export const circleSegOverlap = (p: Vec2, r: number, a: Vec2, b: Vec2, thickness = 0): boolean => {
  const rr = r + thickness;
  return pointSegDistSq(p, a, b) < rr * rr;
};

/** Point inside an axis-aligned rectangle given by centre and full size. */
export const pointInRect = (p: Vec2, c: Vec2, size: Vec2): boolean =>
  Math.abs(p.x - c.x) <= size.x / 2 && Math.abs(p.y - c.y) <= size.y / 2;

/**
 * Perfectly elastic reflection of a velocity direction off a circular bumper.
 * Returns the reflected heading (radians) and the push-out position.
 */
export const reflectOffCircle = (
  pos: Vec2,
  heading: number,
  center: Vec2,
  minDist: number,
): { heading: number; pos: Vec2 } => {
  let nx = pos.x - center.x;
  let ny = pos.y - center.y;
  const d = Math.hypot(nx, ny) || 1e-6;
  nx /= d;
  ny /= d;
  const vx = Math.cos(heading);
  const vy = Math.sin(heading);
  const dot = vx * nx + vy * ny;
  // Only reflect if moving into the bumper; otherwise just push out along the normal.
  const rx = dot < 0 ? vx - 2 * dot * nx : vx;
  const ry = dot < 0 ? vy - 2 * dot * ny : vy;
  return {
    heading: Math.atan2(ry, rx),
    pos: { x: center.x + nx * minDist, y: center.y + ny * minDist },
  };
};
