import type { ThemeId } from '../../config/constants';
import { mulberry32 } from '../../engine/MathUtil';
import type { PlayerPhysics } from '../../physics/PlayerPhysics';
import { solveLevel, type BotRoute } from '../Bot';
import type { EntityWorld } from '../EntityWorld';
import { Course, type LevelDef, crystalAt, laser, raft, spike, vsaw } from '../levels/course';
import { TileType, type EntityConfig, type LevelData, type Vec2 } from '../types';

/** Mechanics a generated level may draw from. */
export type Mech = 'saws' | 'sweepers' | 'spikes' | 'apex' | 'gaps' | 'air' | 'cracked' | 'laser' | 'nitro' | 'curse' | 'raft';

export interface GenSpec {
  id: number;
  name: string;
  theme: ThemeId;
  seed: number;
  /** 0 (gentle) .. 1 (brutal). */
  difficulty: number;
  mechs: Mech[];
  rows: number;
  hop: boolean;
  /** Every row is chased by an avalanche. */
  avalanche?: boolean;
}

export interface GeneratedLevel extends LevelDef {
  /** Fastest simulation speed (≤1.2) at which the reference bot still clears it — Hard mode. */
  hardScale: number;
  /** Which candidate seed was proven. */
  attempt: number;
}

/** Gold target: the reference bot's clean run + 20%, the same rule for every campaign level. */
export const parFor = (botTime: number): number => Math.ceil(botTime * 1.2);

const ROW_DY = 14;
const X0 = 8;

/** Row-local coordinates: x along travel (0 = row start), y across (0 = row centre line). */
class Frame {
  constructor(
    readonly c: Course,
    readonly rowY: number,
    readonly dir: 1 | -1,
    readonly X1: number,
  ) {}

  P(x: number, y: number): Vec2 {
    return { x: +(this.dir > 0 ? X0 + x : this.X1 - x).toFixed(3), y: +(this.rowY + y).toFixed(3) };
  }
  /** Local tile index → world tile index along the row. */
  T(a: number): number {
    return this.dir > 0 ? X0 + a : this.X1 - a - 1;
  }
  get tileY(): number {
    return Math.floor(this.rowY);
  }
  lane(pts: [number, number][], w: number, tile: TileType = TileType.Ice, route = true): void {
    this.c.lane(pts.map(([x, y]) => this.P(x, y)), w, tile, { route });
  }
  paint(pts: [number, number][], w: number, tile: TileType): void {
    this.c.paint(pts.map(([x, y]) => this.P(x, y)), w, tile);
  }
  rect(a0: number, dy0: number, a1: number, dy1: number, t: TileType): void {
    const x0 = this.T(a0);
    const x1 = this.T(a1);
    this.c.rect(Math.min(x0, x1), this.tileY + dy0, Math.max(x0, x1), this.tileY + dy1, t);
  }
  gap(x: number, y: number, w: number, span = 6): void {
    const p = this.P(x, y);
    this.c.gap(p.x, p.y, this.dir, 0, w, span);
  }
  via(x: number, y: number, r = 1): void {
    const p = this.P(x, y);
    this.c.via([p.x, p.y, r]);
  }
  /** Snow rest stop the player (and bot) can wait on before a timed hazard. */
  rest(a: number): void {
    this.rect(a, -1, a + 2, 1, TileType.Snow);
    this.c.go({ to: this.P(a + 1.5, 0), stop: true });
  }
  add(e: EntityConfig): void {
    this.c.add(this.mapEntity(e));
  }
  mapEntity(e: EntityConfig): EntityConfig {
    const P = (v: Vec2): Vec2 => this.P(v.x, v.y);
    switch (e.type) {
      case 'saw':
      case 'raft':
        return { ...e, waypoints: e.waypoints.map(P) };
      case 'laser':
        return this.dir > 0 ? { ...e, pivot: P(e.pivot) } : { ...e, pivot: P(e.pivot), angularSpeed: -e.angularSpeed, initialAngle: Math.PI - (e.initialAngle ?? 0) };
      case 'gate':
        return { ...e, from: P(e.from), to: P(e.to) };
      case 'avalanche':
        return { ...e, startPos: P(e.startPos), direction: { x: e.direction.x * this.dir, y: e.direction.y } };
      default:
        return { ...e, pos: P(e.pos) };
    }
  }
  /** Heading that points "forward" along this row. */
  get fwd(): number {
    return this.dir > 0 ? 0 : Math.PI;
  }
}

interface Ctx {
  f: Frame;
  d: number;
  w: number;
  rng: () => number;
  hop: boolean;
  /** Running count of rafts (bot predicates index world.rafts). */
  rafts: { n: number };
  avalanche: boolean;
}

interface Template {
  mech: Mech;
  len: number;
  needsHop?: boolean;
  /** Uses a rest stop (timed hazard) — not allowed in avalanche rows. */
  timed?: boolean;
  /** Build at local x0; returns a star candidate (local). */
  build(k: Ctx, x0: number): [number, number];
}

const headingNear = (p: PlayerPhysics, a: number, tol = 0.3): boolean => Math.abs(Math.atan2(Math.sin(p.heading - a), Math.cos(p.heading - a))) < tol;

const TEMPLATES: Template[] = [
  {
    mech: 'saws',
    len: 24,
    timed: true,
    build({ f, d, w, rng, avalanche }, x0) {
      if (!avalanche) f.rest(x0);
      f.lane([[x0, 0], [x0 + 24, 0]], w, TileType.Ice, false);
      const speed = 1.8 + d * 1.0;
      const half = Math.max(0.55, w / 2 - 0.35);
      const period = (4 * half) / speed;
      const n = 2 + Math.round(d * 2);
      const gapX = 4.5;
      const lag = gapX / 5.2 / period;
      const side = rng() < 0.5 ? 1 : -1;
      for (let i = 0; i < n; i++) f.add(vsaw(x0 + 6 + i * gapX, -half, half, speed, -i * lag));
      f.via(x0 + 4, side * (half + 0.2));
      f.via(x0 + 6 + n * gapX, side * (half + 0.2));
      f.via(x0 + 24, 0);
      return [x0 + 6 + gapX * 0.5, -side * (half + 0.15)];
    },
  },
  {
    mech: 'sweepers',
    len: 26,
    build({ f, d, w }, x0) {
      const ww = Math.max(w, 2.8);
      f.lane([[x0, 0], [x0 + 26, 0]], ww, TileType.Ice, false);
      const sp = 2.2 + d * 0.8;
      f.add({ type: 'saw', waypoints: [{ x: x0 + 5, y: -0.6 }, { x: x0 + 12, y: -0.6 }], speed: sp, radius: 0.45 });
      f.add({ type: 'saw', waypoints: [{ x: x0 + 14, y: 0.6 }, { x: x0 + 21, y: 0.6 }], speed: sp, radius: 0.45, phaseOffset: 0.5 });
      f.via(x0 + 3, 0.6);
      f.via(x0 + 12.5, 0.75);
      f.via(x0 + 13.5, -0.75);
      f.via(x0 + 22, -0.7);
      f.via(x0 + 26, 0);
      return [x0 + 8.5, -1.1];
    },
  },
  {
    mech: 'spikes',
    len: 24,
    timed: true,
    build({ f, d, w, avalanche }, x0) {
      if (!avalanche) f.rest(x0);
      f.lane([[x0, 0], [x0 + 24, 0]], Math.min(w, 2.6), TileType.Ice);
      const cycle = 2.6 - d * 0.8;
      const lag = 1.6 / 5.2 / cycle;
      for (let k = 0; k < 10; k++) for (const o of [-0.6, 0.6]) f.add(spike(x0 + 5 + k * 1.6, o, cycle, 0.7, -k * lag, 0.7));
      return [x0 + 13, 1.0];
    },
  },
  {
    mech: 'apex',
    len: 26,
    timed: true,
    build({ f, d, w, rng, avalanche }, x0) {
      if (!avalanche) f.rest(x0);
      const up = rng() < 0.5 ? -1 : 1;
      const a = 3 + d;
      const pts: [number, number][] = [[x0, 0], [x0 + 5, 0], [x0 + 9, a * up], [x0 + 14, a * up], [x0 + 19, -0.8 * up], [x0 + 26, 0]];
      f.lane(pts, Math.max(w, 2.6));
      f.add(spike(x0 + 11.5, (a - 1.0) * up, 2.4 - d * 0.4, 0.8, rng()));
      f.add(spike(x0 + 18, -0.2 * up, 2.4 - d * 0.4, 0.8, rng()));
      return [x0 + 11.5, (a + 0.9) * up];
    },
  },
  {
    mech: 'gaps',
    len: 22,
    needsHop: true,
    build({ f, d, w }, x0) {
      f.lane([[x0, 0], [x0 + 22, 0]], Math.max(w, 2.4));
      const gw = d < 0.4 ? 1.8 : 2;
      f.gap(x0 + 6, 0, gw);
      f.add(crystalAt(x0 + 11, 0));
      f.gap(x0 + 16, 0, gw);
      return [x0 + 6, 0.9];
    },
  },
  {
    mech: 'air',
    len: 18,
    needsHop: true,
    build({ f, w }, x0) {
      f.lane([[x0, 0], [x0 + 7, 0]], Math.max(w, 2.4));
      f.rect(x0 + 5, -1, x0 + 6, 1, TileType.Ice);
      f.add(crystalAt(x0 + 8.6, 0));
      f.rect(x0 + 10, -1, x0 + 11, 1, TileType.Ice);
      f.lane([[x0 + 11, 0], [x0 + 18, 0]], Math.max(w, 2.4));
      return [x0 + 8.6, -0.7];
    },
  },
  {
    mech: 'cracked',
    len: 24,
    build({ f, d, w, hop, rng }, x0) {
      const up = rng() < 0.5 ? -1 : 1;
      const pts: [number, number][] = [[x0, 0], [x0 + 5, 0], [x0 + 10, 2.5 * up], [x0 + 16, 2.5 * up], [x0 + 24, 0]];
      f.lane(pts, Math.max(w, 2.3));
      f.paint(pts.slice(1, 4), 3.4, TileType.CrackedIce);
      if (hop && d > 0.25) f.gap(x0 + 13, 2.5 * up, 2);
      return [x0 + 13, (2.5 + 1.0) * up];
    },
  },
  {
    mech: 'laser',
    len: 22,
    timed: true,
    build({ f, d, w, rng, avalanche }, x0) {
      if (!avalanche) f.rest(x0);
      const ww = Math.max(w, 2.6);
      f.lane([[x0, 0], [x0 + 22, 0]], ww);
      const side = rng() < 0.5 ? -1 : 1;
      const arms = d > 0.55 ? 3 : 2;
      f.add(laser(x0 + 12, side * (ww / 2 + 3.2), 4.6, arms, (1.1 + d * 0.8) * (rng() < 0.5 ? 1 : -1), rng() * Math.PI));
      return [x0 + 12, -side * 0.9];
    },
  },
  {
    mech: 'nitro',
    len: 30,
    build({ f, d, w, rng }, x0) {
      const up = rng() < 0.5 ? -1 : 1;
      const a = 2.5 + d * 2;
      const pts: [number, number][] = [[x0, 0], [x0 + 4, 0], [x0 + 11, a * up], [x0 + 18, 0], [x0 + 25, -a * 0.6 * up], [x0 + 30, 0]];
      f.lane(pts, Math.max(w + 0.4, 2.6));
      f.paint(pts.slice(1, 5), 3.6, TileType.NitroIce);
      return [x0 + 11, (a + 1.0) * up];
    },
  },
  {
    mech: 'curse',
    len: 22,
    build({ f, d, w, rng }, x0) {
      const up = rng() < 0.5 ? -1 : 1;
      const pts: [number, number][] = [[x0, 0], [x0 + 4, 0], [x0 + 9, 2.2 * up], [x0 + 14, -1.2 * up], [x0 + 22, 0]];
      f.lane(pts, Math.max(w + 0.3, 2.6));
      f.paint(d > 0.5 ? pts.slice(1, 5) : pts.slice(1, 4), 3.4, TileType.CurseIce);
      return [x0 + 9, (2.2 + 1.0) * up];
    },
  },
  {
    mech: 'raft',
    len: 22,
    timed: true,
    build(k, x0) {
      const { f, d } = k;
      // Dock (snow) → raft shuttling over the void → far shore.
      f.lane([[x0, 0], [x0 + 3, 0]], 2.6, TileType.Ice, false);
      f.rect(x0 + 2, -1, x0 + 4, 1, TileType.Snow);
      f.c.go({ to: f.P(x0 + 3.5, 0), stop: true });
      const travel = 8 + Math.round(d * 4);
      const a = x0 + 5 + 1.5; // raft centre at the dock end (deck 3.0)
      const b = a + travel;
      const idx = k.rafts.n++;
      f.add(raft(3.0, { x: a, y: 0 }, { x: b, y: 0 }, 2.4 + d * 0.8, 0.9, 0));
      const pa = f.P(a, 0);
      const pb = f.P(b, 0);
      const fwd = f.fwd;
      const along = (w: EntityWorld): number => (w.rafts[idx]!.pos.x - pa.x) / (pb.x - pa.x);
      f.c.go(
        { to: f.P(b + 6, 0), until: (w, p) => !!w.raftAt(p.pos.x, p.pos.y) && w.rafts[idx]! === w.raftAt(p.pos.x, p.pos.y) },
        { raftOrbit: true, until: (w, p) => along(w) > 0.97 && headingNear(p, fwd) },
        { to: f.P(b + 6, 0), until: (_w, p) => Math.abs(p.pos.x - pb.x) > 2.2 },
      );
      const shore = b + 1.5;
      f.rect(Math.floor(shore), -1, Math.floor(shore) + 1, 1, TileType.Ice);
      f.lane([[shore + 1, 0], [x0 + 5 + travel + 3 + 6, 0]], 2.6);
      return [x0 + 5 + travel / 2 + 1.5, -2.1];
    },
  },
];

const T_BY_MECH = new Map(TEMPLATES.map((t) => [t.mech, t]));

/** Lengthen a template budget so rafts (variable travel) fit. */
const tLen = (t: Template, d: number): number => (t.mech === 'raft' ? 5 + 8 + Math.round(d * 4) + 3 + 6 + 1 : t.len);

// U-turns end exactly on the next row's checkpoint pad (local x = -3 of that row).
const eastTurn = (x: number, y: number): Vec2[] => [
  { x, y }, { x: x + 4.5, y: y + 1 }, { x: x + 7.5, y: y + 5 }, { x: x + 7.5, y: y + 9 }, { x: x + 5.5, y: y + 12.5 }, { x: x + 3, y: y + 14 },
];
const westTurn = (x: number, y: number): Vec2[] => [
  { x, y }, { x: x - 4.5, y: y + 1 }, { x: x - 7.5, y: y + 5 }, { x: x - 7.5, y: y + 9 }, { x: x - 5.5, y: y + 12.5 }, { x: x - 3, y: y + 14 },
];

/** Build one candidate layout (deterministic for a seed). */
const buildCandidate = (spec: GenSpec, seed: number): LevelDef => {
  const rng = mulberry32(seed);
  const d = spec.difficulty;
  const w = +(3.2 - d * 1.0).toFixed(2);
  const pool = spec.mechs.filter((m) => spec.hop || !T_BY_MECH.get(m)!.needsHop);
  // Plan rows: 1-2 templates each. Draw from a shuffled bag (reshuffled when empty) so every
  // mechanic appears, rows don't repeat, and the same template never runs twice in a row.
  let bag: Mech[] = [];
  let lastMech: Mech | null = null;
  const draw = (): Template => {
    if (!bag.length) bag = pool.slice().sort(() => rng() - 0.5);
    let i = bag.findIndex((m) => m !== lastMech && !(spec.avalanche && m === 'raft'));
    if (i < 0) i = 0;
    const m = bag.splice(i, 1)[0]!;
    let t = T_BY_MECH.get(m)!;
    if (spec.avalanche && t.mech === 'raft') t = T_BY_MECH.get('nitro')!;
    lastMech = t.mech;
    return t;
  };
  const rows: Template[][] = [];
  for (let r = 0; r < spec.rows; r++) {
    const row: Template[] = [];
    let len = 0;
    // Keep each checkpoint segment (row + U-turn) under ~78 tiles of ideal path.
    const target = 24 + d * 6;
    let pending: Template | null = null;
    while (len < target && row.length < 2) {
      const t = pending ?? draw();
      pending = null;
      // A second template only if the row stays short enough.
      if (row.length && len + tLen(t, d) + 2 > 50) {
        pending = t;
        bag.unshift(t.mech);
        break;
      }
      row.push(t);
      len += tLen(t, d) + 2;
    }
    rows.push(row);
  }
  const rowLens = rows.map((row) => row.reduce((n, t) => n + tLen(t, d) + 2, 0) + 2);
  const L = Math.max(...rowLens);
  const X1 = X0 + L;
  const width = X1 + 12;
  const height = 8 + spec.rows * ROW_DY + 4;
  const c = new Course({ id: spec.id, chapter: 1, name: spec.name, theme: spec.theme as LevelData['theme'], unlockHop: spec.hop, parTime: 99, width, height });
  const stars: Vec2[] = [];
  const raftCount = { n: 0 };
  rows.forEach((row, r) => {
    const dir: 1 | -1 = r % 2 === 0 ? 1 : -1;
    const rowY = 8.5 + r * ROW_DY;
    const f = new Frame(c, rowY, dir, X1);
    // Checkpoint pad at the row start (spawn on row 0).
    const padP = f.P(-3, 0);
    c.pad(Math.round(padP.x), Math.round(rowY - 0.5), f.fwd);
    if (spec.avalanche) {
      c.add(f.mapEntity({ type: 'avalanche', startPos: { x: -9, y: 0 }, direction: { x: 1, y: 0 }, speed: 3.9 + d * 0.6, triggerCheckpointId: r, width: 11 }));
    }
    f.lane([[-3, 0], [0, 0]], 2.8);
    let x = 0;
    const k: Ctx = { f, d, w, rng, hop: spec.hop, rafts: raftCount, avalanche: !!spec.avalanche };
    for (const t of row) {
      const [sx, sy] = t.build(k, x);
      stars.push(f.P(sx, sy));
      x += tLen(t, d);
      f.lane([[x, 0], [x + 2, 0]], 2.8);
      x += 2;
    }
    // Filler to the common row end: a gentle S-bend instead of a dead straight.
    const fill = L - x;
    if (fill > 10) {
      const a = (rng() < 0.5 ? 1 : -1) * Math.min(2.2, fill / 8);
      f.lane([[x, 0], [x + fill * 0.3, a], [x + fill * 0.7, -a], [L, 0]], 2.9);
    } else {
      f.lane([[x, 0], [L, 0]], 2.8);
    }
    if (r < spec.rows - 1) {
      const end = f.P(L, 0);
      c.lane(dir > 0 ? eastTurn(end.x, rowY) : westTurn(end.x, rowY), 2.8);
    } else {
      const a = f.T(L);
      const b = f.T(L + 3);
      c.finish(Math.min(a, b), f.tileY - 2, Math.max(a, b), f.tileY + 2);
      f.lane([[L, 0], [L + 3, 0]], 2.8);
    }
  });
  // Three stars spread through the level.
  const pick = [0, Math.floor(stars.length / 2), stars.length - 1];
  for (const i of pick) c.star(stars[i]!.x, stars[i]!.y);
  return c.build();
};

const cache = new Map<number, GeneratedLevel>();

/** Pre-computed solver results (see scripts/bake-campaign.ts): skips solving at runtime. */
export interface BakedGen {
  attempt: number;
  par: number;
  hardScale: number;
}

export const candidateSeed = (spec: GenSpec, attempt: number): number => (spec.seed * 7919 + attempt * 104729) >>> 0;

/**
 * Generate a campaign level: deterministic candidates from the spec's seed, each proven with
 * the solver bot (normal speed, then Hard speed). With `baked` data the proven candidate is
 * rebuilt directly (a few ms). Results are cached per id.
 */
export const generateLevel = (spec: GenSpec, baked?: BakedGen): GeneratedLevel => {
  const hit = cache.get(spec.id);
  if (hit) return hit;
  if (baked) {
    const def = buildCandidate(spec, candidateSeed(spec, baked.attempt));
    def.data.parTime = baked.par;
    const out: GeneratedLevel = { ...def, hardScale: baked.hardScale, attempt: baked.attempt };
    cache.set(spec.id, out);
    return out;
  }
  let fallback: GeneratedLevel | null = null;
  for (let attempt = 0; attempt < 16; attempt++) {
    const def = buildCandidate(spec, candidateSeed(spec, attempt));
    const s = solveLevel(def.data, def.route, 8, 1);
    def.data.parTime = parFor(s.best.time);
    let hardScale = 1;
    for (const hs of [1.2, 1.1]) {
      if (solveLevel(def.data, def.route, 8, hs).ok) {
        hardScale = hs;
        break;
      }
    }
    const out: GeneratedLevel = { ...def, hardScale, attempt };
    if (s.ok) {
      cache.set(spec.id, out);
      return out;
    }
    fallback ??= out;
  }
  cache.set(spec.id, fallback!);
  return fallback!;
};

export type { BotRoute };
