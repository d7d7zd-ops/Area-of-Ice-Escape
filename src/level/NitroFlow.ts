import { smoothPath } from './levels/builder';
import { TileType, type LevelData } from './types';

const cache = new WeakMap<LevelData, Map<number, number>>();

/**
 * Direction of travel (radians) for every nitro tile, keyed by y * width + x: the tangent of the
 * nearest point on the lane the nitro was painted along. Tiles without a path are absent.
 */
export const nitroFlow = (level: LevelData): ReadonlyMap<number, number> => {
  const hit = cache.get(level);
  if (hit) return hit;
  const samples: { x: number; y: number; a: number }[] = [];
  for (const path of level.nitroPaths ?? []) {
    const s = smoothPath(path, 12);
    for (let i = 0; i + 1 < s.length; i++) {
      const p = s[i]!;
      const q = s[i + 1]!;
      const a = Math.atan2(q.y - p.y, q.x - p.x);
      const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 0.5));
      for (let k = 0; k <= n; k++) samples.push({ x: p.x + ((q.x - p.x) * k) / n, y: p.y + ((q.y - p.y) * k) / n, a });
    }
  }
  const out = new Map<number, number>();
  if (samples.length) {
    level.grid.forEach((row, y) =>
      row.forEach((t, x) => {
        if (t !== TileType.NitroIce) return;
        let best = Infinity;
        let angle = 0;
        for (const s of samples) {
          const d = (s.x - x - 0.5) ** 2 + (s.y - y - 0.5) ** 2;
          if (d < best) {
            best = d;
            angle = s.a;
          }
        }
        out.set(y * level.width + x, angle);
      }),
    );
  }
  cache.set(level, out);
  return out;
};
