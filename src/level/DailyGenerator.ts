import { mulberry32 } from '../engine/MathUtil';
import { solveLevel, type BotRoute, type BotStep } from './Bot';
import { Course, crystalAt, laser, spike, vsaw } from './levels/course';
import { TileType, type LevelData, type Vec2 } from './types';

export type DailyModifier = '1.2x Speed' | 'Mirror Mode' | 'No Checkpoints';
export const DAILY_MODIFIERS: DailyModifier[] = ['1.2x Speed', 'Mirror Mode', 'No Checkpoints'];

export interface DailyChallenge {
  /** UTC date key, YYYY-MM-DD. */
  date: string;
  seed: number;
  modifier: DailyModifier;
  /** Simulation speed multiplier implied by the modifier. */
  timeScale: number;
  templates: string[];
  level: LevelData;
  route: BotRoute;
}

export const DAILY_LEVEL_ID = 999;
const LANE_Y = 8.5;

type Rng = () => number;
/** A micro-template paints [x0, x0+len) along the lane and appends its bot route. */
interface Template {
  name: string;
  len: number;
  build(c: Course, x0: number, rng: Rng): void;
}

const pick = <T>(rng: Rng, arr: readonly T[]): T => arr[Math.floor(rng() * arr.length) % arr.length]!;

const TEMPLATES: Template[] = [
  {
    name: 'Saw Slalom',
    len: 24,
    build(c, x0, rng) {
      c.lane([{ x: x0, y: LANE_Y }, { x: x0 + 24, y: LANE_Y }], 3, TileType.Ice, { route: false });
      const speed = 2 + rng() * 0.6;
      const period = (2 * 2.2) / speed;
      const lag = 6 / 5.2 / period;
      const side = rng() < 0.5 ? 1 : -1;
      for (let k = 0; k < 3; k++) c.add(vsaw(x0 + 6 + k * 6, LANE_Y - 1.1, LANE_Y + 1.1, speed, -k * lag));
      c.via([x0 + 3, LANE_Y + 0.8 * side], [x0 + 21, LANE_Y + 0.8 * side], [x0 + 24, LANE_Y]);
    },
  },
  {
    name: 'Hop Gaps',
    len: 22,
    build(c, x0) {
      c.lane([{ x: x0, y: LANE_Y }, { x: x0 + 22, y: LANE_Y }], 2.8);
      c.gap(x0 + 6, LANE_Y, 1, 0).gap(x0 + 15, LANE_Y, 1, 0);
      c.add(crystalAt(x0 + 11, LANE_Y));
    },
  },
  {
    name: 'Pulse Wave',
    len: 24,
    build(c, x0, rng) {
      c.lane([{ x: x0, y: LANE_Y }, { x: x0 + 24, y: LANE_Y }], 2.4);
      const cycle = 2 + rng() * 0.6;
      const lag = 1.6 / 5.2 / cycle;
      for (let k = 0; k < 10; k++) {
        for (const o of [-0.6, 0.6]) c.add(spike(x0 + 5 + k * 1.6, LANE_Y + o, cycle, 0.7, -k * lag, 0.7));
      }
    },
  },
  {
    name: 'S-Bend',
    len: 24,
    build(c, x0, rng) {
      const up = rng() < 0.5 ? -1 : 1;
      const pts = [
        { x: x0, y: LANE_Y }, { x: x0 + 5, y: LANE_Y }, { x: x0 + 9, y: LANE_Y + 3.5 * up }, { x: x0 + 14, y: LANE_Y + 3.5 * up },
        { x: x0 + 19, y: LANE_Y - 1 * up }, { x: x0 + 24, y: LANE_Y },
      ];
      c.lane(pts, 2.8);
      c.add(spike(x0 + 11.5, LANE_Y + 2.6 * up, 2.2, 0.8, rng()));
    },
  },
  {
    name: 'Thin Ice',
    len: 24,
    build(c, x0) {
      const pts = [{ x: x0, y: LANE_Y }, { x: x0 + 6, y: LANE_Y }, { x: x0 + 11, y: LANE_Y - 2.5 }, { x: x0 + 17, y: LANE_Y - 2.5 }, { x: x0 + 24, y: LANE_Y }];
      c.lane(pts, 2.4);
      c.paint(pts.slice(1, 4), 3.2, TileType.CrackedIce);
      c.gap(x0 + 14, LANE_Y - 2.5, 1, 0);
    },
  },
  {
    name: 'Laser Gate',
    len: 22,
    build(c, x0, rng) {
      c.lane([{ x: x0, y: LANE_Y }, { x: x0 + 22, y: LANE_Y }], 3);
      const side = rng() < 0.5 ? -1 : 1;
      c.add(laser(x0 + 11, LANE_Y + 4.6 * side, 4.4, 2, (1.3 + rng() * 0.5) * (rng() < 0.5 ? -1 : 1), rng() * Math.PI));
    },
  },
  {
    name: 'Nitro Sweep',
    len: 28,
    build(c, x0, rng) {
      const up = rng() < 0.5 ? -1 : 1;
      const pts = [{ x: x0, y: LANE_Y }, { x: x0 + 4, y: LANE_Y }, { x: x0 + 11, y: LANE_Y + 4 * up }, { x: x0 + 18, y: LANE_Y }, { x: x0 + 24, y: LANE_Y - 2 * up }, { x: x0 + 28, y: LANE_Y }];
      c.lane(pts, 2.8);
      c.paint(pts.slice(1, 5), 3.4, TileType.NitroIce);
    },
  },
  {
    name: 'Curse Wiggle',
    len: 20,
    build(c, x0, rng) {
      const up = rng() < 0.5 ? -1 : 1;
      const pts = [{ x: x0, y: LANE_Y }, { x: x0 + 4, y: LANE_Y }, { x: x0 + 9, y: LANE_Y + 2.5 * up }, { x: x0 + 14, y: LANE_Y - 1 * up }, { x: x0 + 20, y: LANE_Y }];
      c.lane(pts, 2.8);
      c.paint(pts.slice(1, 4), 3.4, TileType.CurseIce);
    },
  },
];

/** UTC date key for a timestamp. */
export const utcDateKey = (now: Date = new Date()): string => now.toISOString().slice(0, 10);

/** FNV-1a 32-bit hash of a string. */
export const hashString = (s: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
};

const buildCandidate = (seed: number): Omit<DailyChallenge, 'date'> => {
  const rng = mulberry32(seed);
  const pool = TEMPLATES.slice();
  const chosen: Template[] = [];
  for (let i = 0; i < 4; i++) chosen.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]!);
  const modifier = pick(rng, DAILY_MODIFIERS);
  const theme = pick(rng, ['glacier', 'magma', 'fairy', 'rainbow'] as const);
  const width = 6 + chosen.reduce((n, t) => n + t.len + 4, 0) + 8;
  const c = new Course({ id: DAILY_LEVEL_ID, chapter: 1, name: 'Daily Drift', theme, unlockHop: true, parTime: 60, width, height: 18 });
  c.pad(4, 8, 0);
  let x = 6;
  chosen.forEach((t, i) => {
    t.build(c, x, rng);
    x += t.len;
    c.lane([{ x, y: LANE_Y }, { x: x + 4, y: LANE_Y }], 2.8);
    if (i < chosen.length - 1) c.pad(x + 2, 8, 0);
    x += 4;
  });
  c.finish(x, 6, x + 3, 10);
  // Stars: one in each of the first three templates, slightly off the line.
  let sx = 6;
  for (let i = 0; i < 3; i++) {
    const t = chosen[i]!;
    c.star(sx + t.len * 0.5, LANE_Y + (rng() < 0.5 ? -0.9 : 0.9));
    sx += t.len + 4;
  }
  const def = c.build();
  return { seed, modifier, timeScale: modifier === '1.2x Speed' ? 1.2 : 1, templates: chosen.map((t) => t.name), level: def.data, route: def.route };
};

/** Mirror a level (and its point-based route) left ↔ right. */
export const mirrorLevel = (lv: LevelData, route: BotRoute): { level: LevelData; route: BotRoute } => {
  const W = lv.width;
  const mx = (p: Vec2): Vec2 => ({ x: +(W - p.x).toFixed(3), y: p.y });
  const ma = (a: number): number => Math.PI - a;
  const level: LevelData = {
    ...lv,
    grid: lv.grid.map((row) => row.slice().reverse()),
    spawn: { ...lv.spawn, pos: mx(lv.spawn.pos), facing: ma(lv.spawn.facing) },
    checkpoints: lv.checkpoints.map((c) => ({ ...c, pos: mx(c.pos), facing: ma(c.facing) })),
    entities: lv.entities.map((e) => {
      switch (e.type) {
        case 'saw':
        case 'raft':
          return { ...e, waypoints: e.waypoints.map(mx) };
        case 'laser':
          return { ...e, pivot: mx(e.pivot), angularSpeed: -e.angularSpeed, initialAngle: ma(e.initialAngle ?? 0) };
        case 'gate':
        case 'bridge':
        case 'tide':
          return { ...e, from: mx(e.from), to: mx(e.to) };
        case 'wind':
          return { ...e, from: mx(e.from), to: mx(e.to), push: { x: -e.push.x, y: e.push.y } };
        case 'beat':
        case 'collapse':
          return { ...e, path: e.path.map(mx) };
        case 'avalanche':
          return { ...e, startPos: mx(e.startPos), direction: { x: -e.direction.x, y: e.direction.y } };
        default:
          return { ...e, pos: mx(e.pos) };
      }
    }),
    ...(lv.guideCoins ? { guideCoins: lv.guideCoins.map(mx) } : {}),
    ...(lv.nitroPaths ? { nitroPaths: lv.nitroPaths.map((p) => p.map(mx)) } : {}),
  };
  const mirrored: BotRoute = route.map((s): BotStep => (s.to ? { ...s, to: mx(s.to) } : { ...s }));
  return { level, route: mirrored };
};

/**
 * Build the Daily Drift for a UTC date: 4 seeded micro-templates + 1 modifier. Every candidate
 * is proven with the solver bot; an unsolvable roll re-seeds deterministically.
 */
export const generateDaily = (date: string = utcDateKey()): DailyChallenge => {
  const base = hashString(`frost-drift:${date}`);
  let fallback: DailyChallenge | null = null;
  for (let attempt = 0; attempt < 12; attempt++) {
    const cand = buildCandidate((base + attempt * 0x9e3779b1) >>> 0);
    let { level, route } = cand;
    if (cand.modifier === 'Mirror Mode') ({ level, route } = mirrorLevel(level, route));
    const solved = solveLevel(level, route, 6, cand.timeScale);
    // Par: the bot's clean run time (as shown by the in-game timer) + 15%.
    level.parTime = Math.ceil(solved.best.time * 1.15);
    if (cand.modifier === 'No Checkpoints') level = { ...level, checkpoints: [] };
    const ch: DailyChallenge = { ...cand, date, level, route };
    if (solved.ok) return ch;
    fallback ??= ch;
  }
  return fallback!;
};
