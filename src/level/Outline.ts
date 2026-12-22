import { TileType, type LevelData, type Vec2 } from './types';

/**
 * The visible coastline of a level: the tile boundary of all ground, smoothed so diagonal runs
 * read as curves instead of staircases. Rendering draws it, and `LevelManager.surfaceAt` treats
 * the slivers it adds beyond the tiles as solid, so what looks like ice never drops you.
 */
export type Outline = Vec2[][];

/** Spacing of outline points along tile edges. */
const SPACING = 0.5;
/** How far smoothing may move a point from the true tile boundary (tiles). */
const MAX_SHIFT = 0.45;
const PASSES = 48;
/** How far a true right-angle corner (long straight runs both ways) may be rounded. */
const CORNER_SHIFT = 0.16;

const cache = new WeakMap<LevelData, Outline>();

export const levelOutline = (level: LevelData): Outline => {
  let o = cache.get(level);
  if (!o) {
    o = traceLoops(level.grid).map(smooth);
    cache.set(level, o);
  }
  return o;
};

/** Closed boundary loops of the non-void tiles, clockwise on screen (holes counter-clockwise). */
const traceLoops = (grid: TileType[][]): Vec2[][] => {
  const solid = (x: number, y: number): boolean => (grid[y]?.[x] ?? TileType.Void) !== TileType.Void;
  const out = new Map<string, Vec2[]>(); // start vertex -> end vertices
  const add = (ax: number, ay: number, bx: number, by: number): void => {
    const k = `${ax},${ay}`;
    const list = out.get(k);
    if (list) list.push({ x: bx, y: by });
    else out.set(k, [{ x: bx, y: by }]);
  };
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y]!.length; x++) {
      if (!solid(x, y)) continue;
      if (!solid(x, y - 1)) add(x, y, x + 1, y);
      if (!solid(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!solid(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!solid(x - 1, y)) add(x, y + 1, x, y);
    }
  }
  const loops: Vec2[][] = [];
  for (const [startKey, list] of out) {
    while (list.length) {
      const [sx, sy] = startKey.split(',').map(Number) as [number, number];
      const loop: Vec2[] = [{ x: sx, y: sy }];
      let cur = { x: sx, y: sy };
      let next = list.pop()!;
      while (next.x !== sx || next.y !== sy) {
        loop.push(next);
        const options = out.get(`${next.x},${next.y}`)!;
        // Where two tiles only touch at a corner, turn right so the loops stay separate.
        const rx = -(next.y - cur.y);
        const ry = next.x - cur.x;
        let i = options.findIndex((o) => o.x - next.x === rx && o.y - next.y === ry);
        if (i < 0) i = 0;
        cur = next;
        next = options.splice(i, 1)[0]!;
      }
      loops.push(loop);
    }
  }
  return loops;
};

/** Vertices where two runs of 2+ tiles meet: platform corners and gap edges, not stair steps. */
const squareCorners = (loop: Vec2[]): Vec2[] => {
  const n = loop.length;
  const v = (i: number): Vec2 => loop[((i % n) + n) % n]!;
  const straight = (i: number): boolean => v(i).x * 2 === v(i - 1).x + v(i + 1).x && v(i).y * 2 === v(i - 1).y + v(i + 1).y;
  return loop.filter((_, i) => !straight(i) && straight(i - 1) && straight(i + 1));
};

const smooth = (loop: Vec2[]): Vec2[] => {
  const corners = squareCorners(loop);
  const base: Vec2[] = [];
  loop.forEach((a, i) => {
    const b = loop[(i + 1) % loop.length]!;
    for (let k = 0; k < 1; k += SPACING) base.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
  });
  const n = base.length;
  const limit = base.map((p) =>
    corners.reduce((m, c) => Math.min(m, CORNER_SHIFT + Math.max(0, Math.hypot(p.x - c.x, p.y - c.y) - SPACING) * 0.3), MAX_SHIFT),
  );
  let cur = base;
  for (let pass = 0; pass < PASSES; pass++) {
    cur = cur.map((p, i) => {
      const a = cur[(i + n - 1) % n]!;
      const b = cur[(i + 1) % n]!;
      let x = 0.25 * a.x + 0.5 * p.x + 0.25 * b.x;
      let y = 0.25 * a.y + 0.5 * p.y + 0.25 * b.y;
      const o = base[i]!;
      const d = Math.hypot(x - o.x, y - o.y);
      const max = limit[i]!;
      if (d > max) {
        x = o.x + ((x - o.x) / d) * max;
        y = o.y + ((y - o.y) / d) * max;
      }
      return { x, y };
    });
  }
  return cur;
};

/** Non-zero winding test against every loop. */
export const insideOutline = (outline: Outline, x: number, y: number): boolean => {
  let winding = 0;
  for (const loop of outline) {
    let a = loop[loop.length - 1]!;
    for (const b of loop) {
      if (a.y <= y !== b.y <= y) {
        const side = (b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y);
        if (b.y > a.y && side > 0) winding++;
        else if (b.y <= a.y && side < 0) winding--;
      }
      a = b;
    }
  }
  return winding !== 0;
};
