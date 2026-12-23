import { HOP_DISTANCE } from '../config/constants';
import { onBeat } from './EntityWorld';
import { pointsAlong } from './levels/builder';
import { TileType, type CheckpointDef, type LevelData, type Vec2 } from './types';

export interface ValidationIssue {
  level: number;
  severity: 'error' | 'warn';
  message: string;
}

/** Minimum continuous lane width (tiles) a regular route must keep. */
export const MIN_LANE_WIDTH = 1.5;
/** Maximum ideal path length of one checkpoint segment (≈15 s at ice speed). */
export const MAX_SEGMENT_LENGTH = 78;
/** Sub-tile sampling density for the traversal graph. */
const RES = 3;
/**
 * Longest take-off → landing span between lane samples the validator accepts for a hop:
 * the 2.2-tile blink plus the reach gained in coyote time (~0.3 tiles), minus a margin.
 * In practice this lets void gaps of up to ~2.0 tiles through.
 */
const SAFE_HOP = HOP_DISTANCE + 0.15;

/**
 * Static checks for one level: data integrity, checkpoint placement, pickups, and a traversal
 * pass that proves every checkpoint segment has a ≥1.5-tile-wide route (hops allowed when the
 * level unlocks them, raft paths count as floor) no longer than 78 tiles.
 */
export const validateLevel = (level: LevelData): ValidationIssue[] => {
  const issues: ValidationIssue[] = [];
  const err = (message: string): void => void issues.push({ level: level.id, severity: 'error', message });
  const warn = (message: string): void => void issues.push({ level: level.id, severity: 'warn', message });
  const { width: W, height: H, grid } = level;

  // ---- Grid shape ----
  if (grid.length !== H) err(`grid has ${grid.length} rows, expected height ${H}`);
  grid.forEach((row, y) => {
    if (row.length !== W) err(`row ${y} has ${row.length} cells, expected width ${W}`);
  });
  const tile = (x: number, y: number): TileType => grid[y]?.[x] ?? TileType.Void;
  const inBounds = (p: Vec2): boolean => p.x >= 0 && p.y >= 0 && p.x <= W && p.y <= H;

  // ---- Checkpoints ----
  const route: CheckpointDef[] = [level.spawn, ...level.checkpoints];
  const ids = new Set<number>();
  for (const cp of route) {
    const label = cp === level.spawn ? 'spawn' : `checkpoint ${cp.id}`;
    if (ids.has(cp.id)) err(`duplicate checkpoint id ${cp.id}`);
    ids.add(cp.id);
    const tx = Math.floor(cp.pos.x);
    const ty = Math.floor(cp.pos.y);
    if (tile(tx, ty) !== TileType.Snow) {
      err(`${label} at (${cp.pos.x}, ${cp.pos.y}) is not on Snow`);
      continue;
    }
    let has2x2 = false;
    for (let oy = -1; oy <= 0 && !has2x2; oy++)
      for (let ox = -1; ox <= 0 && !has2x2; ox++) {
        has2x2 =
          tile(tx + ox, ty + oy) === TileType.Snow &&
          tile(tx + ox + 1, ty + oy) === TileType.Snow &&
          tile(tx + ox, ty + oy + 1) === TileType.Snow &&
          tile(tx + ox + 1, ty + oy + 1) === TileType.Snow;
      }
    if (!has2x2) err(`${label} is not inside a 2×2 block of Snow`);
  }

  // ---- Finish ----
  let finishTiles = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (tile(x, y) === TileType.Finish) finishTiles++;
  if (finishTiles === 0) err('level has no Finish tile');

  // ---- Entities ----
  const stars = level.entities.filter((e) => e.type === 'star');
  const prisms = new Set(level.entities.flatMap((e) => (e.type === 'prism' ? [e.color] : [])));
  if (stars.length !== 3) err(`level must have exactly 3 stars, found ${stars.length}`);
  const starIds = new Set(stars.map((s) => (s.type === 'star' ? s.id : -1)));
  if (starIds.size !== stars.length) err('star ids are not unique');
  const keyIds = new Set<string>();
  for (const e of level.entities) if (e.type === 'key') {
    if (keyIds.has(e.id)) err(`duplicate key id "${e.id}"`);
    keyIds.add(e.id);
  }
  level.entities.forEach((e, i) => {
    const tag = `${e.type}#${i}`;
    switch (e.type) {
      case 'saw':
        if (e.waypoints.length < 2) err(`${tag} needs at least 2 waypoints`);
        if (e.speed <= 0) err(`${tag} speed must be > 0`);
        e.waypoints.forEach((p) => inBounds(p) || err(`${tag} waypoint out of bounds`));
        break;
      case 'spike':
        if (e.telegraphTime + e.activeDuration > e.cycleTime) err(`${tag} telegraph + active exceeds cycle`);
        if (!inBounds(e.pos)) err(`${tag} out of bounds`);
        break;
      case 'laser':
        if (e.arms < 1 || e.arms > 4) err(`${tag} arms must be 1..4`);
        if (!inBounds(e.pivot)) err(`${tag} pivot out of bounds`);
        break;
      case 'raft':
        if (e.waypoints.length < 1) err(`${tag} needs waypoints`);
        if (e.size.x < MIN_LANE_WIDTH || e.size.y < MIN_LANE_WIDTH) warn(`${tag} deck is smaller than ${MIN_LANE_WIDTH} tiles`);
        break;
      case 'gate':
        if (!keyIds.has(e.keyId)) err(`${tag} has no key with id "${e.keyId}"`);
        break;
      case 'crystal':
        if (!level.unlockHop) warn(`${tag} is useless: hop is locked on this level`);
        break;
      case 'avalanche':
        if (Math.abs(Math.hypot(e.direction.x, e.direction.y) - 1) > 0.01) err(`${tag} direction must be a unit vector`);
        if (!ids.has(e.triggerCheckpointId)) err(`${tag} triggers on unknown checkpoint ${e.triggerCheckpointId}`);
        break;
      case 'beat':
        if (e.path.length < 2 || e.width < MIN_LANE_WIDTH || e.cycleTime <= 0) err(`${tag} needs a path, a width and a cycle`);
        break;
      case 'collapse':
        if (e.path.length < 2 || e.speed <= 0) err(`${tag} needs a path and a speed`);
        if (!ids.has(e.triggerCheckpointId)) err(`${tag} triggers on unknown checkpoint ${e.triggerCheckpointId}`);
        break;
      case 'wind':
      case 'tide':
        if (!inBounds(e.from) || !inBounds(e.to)) err(`${tag} out of bounds`);
        if (e.telegraphTime + (e.type === 'wind' ? e.blowTime : e.activeDuration) > e.cycleTime) err(`${tag} telegraph + active exceeds cycle`);
        break;
      case 'bridge':
        if (!inBounds(e.from) || !inBounds(e.to)) err(`${tag} out of bounds`);
        if (!prisms.has(e.color)) err(`${tag} has no prism of its colour`);
        break;
      case 'star':
      case 'key':
      case 'lantern':
      case 'leaf':
      case 'flag':
      case 'prism':
      case 'bumper':
        if (!inBounds(e.pos)) err(`${tag} out of bounds`);
        break;
    }
  });

  // ---- Pickups must sit on (or within a blink of) the floor ----
  const floorNear = (p: Vec2, r: number): boolean => {
    for (let y = Math.floor(p.y - r); y <= Math.floor(p.y + r); y++)
      for (let x = Math.floor(p.x - r); x <= Math.floor(p.x + r); x++) {
        if (tile(x, y) === TileType.Void) continue;
        const dx = Math.max(x - p.x, 0, p.x - (x + 1));
        const dy = Math.max(y - p.y, 0, p.y - (y + 1));
        if (Math.hypot(dx, dy) <= r) return true;
      }
    return false;
  };
  const beats = level.entities.flatMap((e) => (e.type === 'beat' ? [{ cfg: { width: e.width + 1 }, pts: e.path.length < 3 ? e.path : pointsAlong(e.path, 0.5) }] : []));
  const onRaftPath = (p: Vec2): boolean =>
    level.entities.some((e) => e.type === 'raft' && e.waypoints.some((a, i) => {
      const b = e.waypoints[Math.min(i + 1, e.waypoints.length - 1)]!;
      const minX = Math.min(a.x, b.x) - e.size.x / 2 - 1.6;
      const maxX = Math.max(a.x, b.x) + e.size.x / 2 + 1.6;
      const minY = Math.min(a.y, b.y) - e.size.y / 2 - 1.6;
      const maxY = Math.max(a.y, b.y) + e.size.y / 2 + 1.6;
      return p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY;
    }));
  for (const e of level.entities) {
    if (e.type !== 'star' && e.type !== 'key') continue;
    const reach = level.unlockHop ? 1.6 : 0.6;
    const nearCrystal = level.unlockHop && level.entities.some((c) => c.type === 'crystal' && Math.hypot(c.pos.x - e.pos.x, c.pos.y - e.pos.y) <= 2.2);
    if (!floorNear(e.pos, reach) && !onRaftPath(e.pos) && !beats.some((b) => onBeat(b, e.pos.x, e.pos.y)) && !nearCrystal) warn(`${e.type} at (${e.pos.x}, ${e.pos.y}) is out of reach of any floor`);
  }

  // ---- Traversal ----
  if (issues.some((i) => i.severity === 'error')) return issues;
  const nav = buildNav(level);
  const finishIdx: number[] = [];
  for (let i = 0; i < nav.n; i++) if (nav.finish[i]) finishIdx.push(i);
  for (let r = 0; r < route.length; r++) {
    const from = route[r]!;
    const src = nav.sampleAt(from.pos);
    const dist = nav.dijkstra(src);
    const next = route[r + 1];
    let d: number;
    let label: string;
    if (next) {
      d = dist[nav.sampleAt(next.pos)] ?? Infinity;
      label = `checkpoint ${from.id} → ${next.id}`;
    } else {
      d = Infinity;
      for (const f of finishIdx) d = Math.min(d, dist[f]!);
      label = `checkpoint ${from.id} → finish`;
    }
    if (!Number.isFinite(d)) err(`${label}: no route with a lane ≥ ${MIN_LANE_WIDTH} tiles wide${level.unlockHop ? ' (hops ≤ ' + SAFE_HOP.toFixed(1) + ')' : ''}`);
    else if (d > MAX_SEGMENT_LENGTH) warn(`${label}: ideal path ${d.toFixed(1)} tiles exceeds ${MAX_SEGMENT_LENGTH}`);
  }
  return issues;
};

/** Sub-tile sample graph with lane clearance; void covered by a raft's travel counts as floor. */
const buildNav = (level: LevelData) => {
  const { width: W, height: H, grid } = level;
  const floor = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((grid[y]?.[x] ?? 0) !== TileType.Void) floor[y * W + x] = 1;
  for (const e of level.entities) {
    if (e.type === 'bridge') {
      for (let y = Math.floor(Math.min(e.from.y, e.to.y)); y < Math.max(e.from.y, e.to.y); y++)
        for (let x = Math.floor(Math.min(e.from.x, e.to.x)); x < Math.max(e.from.x, e.to.x); x++) if (x >= 0 && y >= 0 && x < W && y < H) floor[y * W + x] = 1;
    }
    if (e.type === 'leaf') for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.hypot(x + 0.5 - e.pos.x, y + 0.5 - e.pos.y) <= e.radius) floor[y * W + x] = 1;
    if (e.type === 'beat') {
      const b = { cfg: e, pts: e.path.length < 3 ? e.path : pointsAlong(e.path, 0.5) };
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (onBeat(b, x + 0.5, y + 0.5)) floor[y * W + x] = 1;
    }
    if (e.type !== 'raft') continue;
    const pts = e.waypoints;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[Math.min(i + 1, pts.length - 1)]!;
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 4));
      for (let s = 0; s <= steps; s++) {
        const cx = a.x + ((b.x - a.x) * s) / steps;
        const cy = a.y + ((b.y - a.y) * s) / steps;
        for (let y = Math.floor(cy - e.size.y / 2); y < cy + e.size.y / 2; y++)
          for (let x = Math.floor(cx - e.size.x / 2); x < cx + e.size.x / 2; x++) {
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            if (Math.abs(x + 0.5 - cx) <= e.size.x / 2 && Math.abs(y + 0.5 - cy) <= e.size.y / 2) floor[y * W + x] = 1;
          }
      }
    }
  }
  const isFloor = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H && floor[y * W + x] === 1;

  const SW = W * RES;
  const SH = H * RES;
  const n = SW * SH;
  const clear = new Float32Array(n);
  const finish = new Uint8Array(n);
  const need = MIN_LANE_WIDTH / 2;
  for (let sy = 0; sy < SH; sy++)
    for (let sx = 0; sx < SW; sx++) {
      const px = (sx + 0.5) / RES;
      const py = (sy + 0.5) / RES;
      const tx = Math.floor(px);
      const ty = Math.floor(py);
      const i = sy * SW + sx;
      if (!isFloor(tx, ty)) continue;
      if (grid[ty]?.[tx] === TileType.Finish) finish[i] = 1;
      let best = 2;
      for (let y = ty - 2; y <= ty + 2; y++)
        for (let x = tx - 2; x <= tx + 2; x++) {
          if (isFloor(x, y)) continue;
          const dx = Math.max(x - px, 0, px - (x + 1));
          const dy = Math.max(y - py, 0, py - (y + 1));
          best = Math.min(best, Math.hypot(dx, dy));
        }
      clear[i] = best;
    }
  // Morphological opening: the region swept by a 1.5-wide disk that fits somewhere. This keeps
  // the edges of wide lanes (needed for hop take-off) while removing narrow strips entirely.
  const open = new Uint8Array(n);
  const rS = Math.ceil(need * RES);
  for (let sy = 0; sy < SH; sy++)
    for (let sx = 0; sx < SW; sx++) {
      if (clear[sy * SW + sx]! < need - 1e-6) continue;
      for (let oy = -rS; oy <= rS; oy++)
        for (let ox = -rS; ox <= rS; ox++) {
          if (Math.hypot(ox, oy) / RES > need + 1e-6) continue;
          const x = sx + ox;
          const y = sy + oy;
          if (x < 0 || y < 0 || x >= SW || y >= SH) continue;
          if (clear[y * SW + x]! > 0) open[y * SW + x] = 1;
        }
    }
  const passable = (i: number): boolean => open[i] === 1;

  // Neighbour offsets: 8-way steps plus straight hop jumps across void.
  const steps8: [number, number, number][] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) steps8.push([dx, dy, Math.hypot(dx, dy) / RES]);
  const hops: [number, number, number][] = [];
  if (level.unlockHop) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      for (let len = 1; len <= SAFE_HOP + 1e-6; len += 1 / RES) {
        hops.push([Math.round(Math.cos(a) * len * RES), Math.round(Math.sin(a) * len * RES), len]);
      }
    }
  }

  const sampleAt = (p: Vec2): number => {
    const sx = Math.max(0, Math.min(SW - 1, Math.floor(p.x * RES)));
    const sy = Math.max(0, Math.min(SH - 1, Math.floor(p.y * RES)));
    return sy * SW + sx;
  };

  // Crystals refill the hop mid-air: a blink that sweeps through one may land over the void and
  // chain straight into another blink (modelled as "air" nodes n..2n-1).
  const crystals = level.unlockHop
    ? level.entities.flatMap((e) => (e.type === 'crystal' ? [e.pos] : []))
    : [];
  const PICK = 0.6;
  const sweepsCrystal = (ax: number, ay: number, bx: number, by: number): boolean => {
    for (const c of crystals) {
      const abx = bx - ax;
      const aby = by - ay;
      const l = abx * abx + aby * aby;
      let t = l > 0 ? ((c.x - ax) * abx + (c.y - ay) * aby) / l : 0;
      t = Math.max(0, Math.min(1, t));
      if (Math.hypot(ax + abx * t - c.x, ay + aby * t - c.y) <= PICK) return true;
    }
    return false;
  };

  const dijkstra = (src: number): Float64Array => {
    const dist = new Float64Array(n * 2).fill(Infinity);
    if (!passable(src)) return dist;
    dist[src] = 0;
    const heap = new MinHeap();
    heap.push(src, 0);
    while (heap.size) {
      const [node, d] = heap.pop();
      if (d > dist[node]!) continue;
      const air = node >= n;
      const i = air ? node - n : node;
      const sx = i % SW;
      const sy = (i - sx) / SW;
      const relax = (j: number, cost: number): void => {
        const nd = d + cost;
        if (nd < dist[j]!) {
          dist[j] = nd;
          heap.push(j, nd);
        }
      };
      if (!air) {
        for (const [dx, dy, c] of steps8) {
          const nx = sx + dx;
          const ny = sy + dy;
          if (nx < 0 || ny < 0 || nx >= SW || ny >= SH) continue;
          const j = ny * SW + nx;
          if (passable(j)) relax(j, c);
        }
      }
      if (hops.length && (air || clear[i]! < 1)) {
        const ax = (sx + 0.5) / RES;
        const ay = (sy + 0.5) / RES;
        for (const [dx, dy, c] of hops) {
          const nx = sx + dx;
          const ny = sy + dy;
          if (nx < 0 || ny < 0 || nx >= SW || ny >= SH) continue;
          const j = ny * SW + nx;
          if (passable(j)) relax(j, c);
          else if (crystals.length && sweepsCrystal(ax, ay, (nx + 0.5) / RES, (ny + 0.5) / RES)) relax(j + n, c);
        }
      }
    }
    return dist;
  };

  return { n, finish, sampleAt, dijkstra };
};

class MinHeap {
  private ids: number[] = [];
  private keys: number[] = [];
  get size(): number {
    return this.ids.length;
  }
  push(id: number, key: number): void {
    const a = this.ids;
    const k = this.keys;
    a.push(id);
    k.push(key);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p]! <= key) break;
      a[i] = a[p]!;
      k[i] = k[p]!;
      i = p;
    }
    a[i] = id;
    k[i] = key;
  }
  pop(): [number, number] {
    const a = this.ids;
    const k = this.keys;
    const top: [number, number] = [a[0]!, k[0]!];
    const lastId = a.pop()!;
    const lastKey = k.pop()!;
    if (a.length) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= a.length) break;
        const r = l + 1;
        const c = r < a.length && k[r]! < k[l]! ? r : l;
        if (k[c]! >= lastKey) break;
        a[i] = a[c]!;
        k[i] = k[c]!;
        i = c;
      }
      a[i] = lastId;
      k[i] = lastKey;
    }
    return top;
  }
}

/** Validate many levels and print a compact report. Returns the number of errors. */
export const reportLevels = (levels: LevelData[], log: (msg: string) => void = console.warn): number => {
  let errors = 0;
  for (const lv of levels) {
    const issues = validateLevel(lv);
    for (const i of issues) {
      if (i.severity === 'error') errors++;
      log(`[LevelValidator] L${lv.id} "${lv.name}" ${i.severity.toUpperCase()}: ${i.message}`);
    }
  }
  return errors;
};
