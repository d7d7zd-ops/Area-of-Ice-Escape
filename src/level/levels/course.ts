import type { BotRoute, BotStep } from '../Bot';
import { along } from '../Bot';
import { TileType, type CheckpointDef, type EntityConfig, type LevelData, type Storm, type Vec2 } from '../types';
import { GridBuilder, pointsAlong, smoothPath } from './builder';

export interface LevelDef {
  data: LevelData;
  /** Reference route for the solver bot and the title demo. */
  route: BotRoute;
  /** The same course over its shortcuts, if it has any. */
  fast?: BotRoute;
}

type Meta = Pick<LevelData, 'id' | 'chapter' | 'name' | 'theme' | 'unlockHop' | 'parTime'> & {
  width: number;
  height: number;
  silverMaxDeaths?: number;
  storm?: Storm;
  tree?: LevelData['tree'];
  dark?: boolean;
};

/**
 * Level authoring DSL: paints lanes/pads into a grid while recording a matching bot route,
 * so every hand-made level ships with a proof-of-completion path.
 */
export class Course {
  readonly b: GridBuilder;
  private spawn: CheckpointDef | null = null;
  private readonly cps: CheckpointDef[] = [];
  private readonly ents: EntityConfig[] = [];
  private readonly route: BotRoute = [];
  /** The same course over its shortcuts. */
  private readonly fast: BotRoute = [];
  private leg: 'both' | 'main' | 'fast' = 'both';
  private forked = false;
  private coins: Vec2[] = [];
  private readonly nitroPaths: Vec2[][] = [];
  private starId = 0;

  constructor(private readonly meta: Meta) {
    this.b = new GridBuilder(meta.width, meta.height);
  }

  private rec(...steps: BotStep[]): void {
    if (this.leg !== 'fast') this.route.push(...steps);
    if (this.leg !== 'main') this.fast.push(...steps);
  }

  /** Two ways to the next pad: the normal one, and a riskier shortcut. */
  fork(main: () => void, shortcut: () => void): this {
    this.forked = true;
    this.leg = 'main';
    main();
    this.leg = 'fast';
    shortcut();
    this.leg = 'both';
    return this;
  }

  /**
   * Shortcut inside a U-turn: two floes with crystals between a lane at `y` and the pad 14 tiles
   * below it. Turn off early, hop, hop, hop.
   */
  rungs(x: number, y: number): this {
    const t = Math.floor(y);
    this.b.rect(x - 1, t + 4, x + 1, t + 6, TileType.Ice).rect(x - 1, t + 9, x + 1, t + 10, TileType.Ice);
    this.ents.push({ type: 'crystal', pos: { x: x + 0.5, y: t + 5.4 } }, { type: 'crystal', pos: { x: x + 0.5, y: t + 9.8 } });
    return this.via([x + 0.5, t + 5.5, 0.8], [x + 0.5, t + 10, 0.8]);
  }

  /** 4×4 snow pad centred on integer (x, y). First pad is the spawn. Adds a bot stop. */
  pad(x: number, y: number, facing: number, size = 4): this {
    const h = size / 2;
    this.b.rect(x - h, y - h, x + h - 1, y + h - 1, TileType.Snow);
    const cp: CheckpointDef = { id: this.spawn ? this.cps.length + 1 : 0, pos: { x, y }, facing };
    if (!this.spawn) this.spawn = cp;
    else this.cps.push(cp);
    this.rec({ to: { x, y }, stop: true, cp: true });
    return this;
  }

  /** Paint a smooth lane over void only (never over pads / special tiles); route follows it. */
  lane(pts: Vec2[], width: number, tile: TileType = TileType.Ice, opts: { route?: boolean; spacing?: number } = {}): this {
    this.b.corridor(pts, width, tile, TileType.Void);
    if (opts.route !== false) this.rec(...along(pts, opts.spacing ?? 1.2));
    return this;
  }

  /** Repaint an existing lane (nitro / cracked / curse sections). Only touches `only` tiles (default Ice). */
  paint(pts: Vec2[], width: number, tile: TileType, only: TileType | null = TileType.Ice): this {
    this.b.corridor(pts, width, tile, only ?? undefined);
    if (tile === TileType.NitroIce) this.nitroPaths.push(pts);
    return this;
  }

  rect(x0: number, y0: number, x1: number, y1: number, t: TileType): this {
    this.b.rect(x0, y0, x1, y1, t);
    return this;
  }

  finish(x0: number, y0: number, x1: number, y1: number): this {
    this.b.rect(x0, y0, x1, y1, TileType.Finish);
    return this;
  }

  /** Raw bot steps. */
  go(...steps: BotStep[]): this {
    this.rec(...steps);
    return this;
  }

  /**
   * Bot hops when crossing the line through `edge` perpendicular to `dir` (gap take-off), then
   * keeps aiming along `dir`.
   */
  hopAt(ex: number, ey: number, dx: number, dy: number, lead = 0.15): this {
    const l = Math.hypot(dx, dy);
    const ux = dx / l;
    const uy = dy / l;
    this.rec({
      to: { x: ex + ux * 3, y: ey + uy * 3 },
      until: (_w, p) => (p.pos.x - ex) * ux + (p.pos.y - ey) * uy >= -lead,
      hop: true,
    });
    return this;
  }

  /** Paint a void band of `width` across the lane at `c`, perpendicular to direction `dir`. */
  gap(cx: number, cy: number, dx: number, dy: number, width = 2, span = 5): this {
    const l = Math.hypot(dx, dy);
    const nx = -dy / l;
    const ny = dx / l;
    this.b.corridor(
      [{ x: cx - nx * span / 2, y: cy - ny * span / 2 }, { x: cx + nx * span / 2, y: cy + ny * span / 2 }],
      width,
      TileType.Void,
    );
    return this;
  }

  /** Bot aims at these points in order. */
  via(...pts: [number, number, number?][]): this {
    for (const [x, y, r] of pts) this.rec({ to: { x, y }, r: r ?? 1.0 });
    return this;
  }

  add(...e: EntityConfig[]): this {
    this.ents.push(...e);
    return this;
  }

  /** Ice that takes turns with the other group; the route follows it unless told otherwise. */
  beat(group: 0 | 1, path: Vec2[], cycleTime: number, width = 3.2, route = true): this {
    this.ents.push({ type: 'beat', group, path, width, cycleTime });
    if (route) this.rec(...along(path, 1.2));
    return this;
  }

  /** Wisps along a path, to find the way in the dark. */
  wisps(pts: Vec2[], every = 7, off = 0): this {
    for (const pos of pointsAlong(pts, every, every / 2)) this.ents.push({ type: 'lantern', pos: { x: pos.x, y: +(pos.y + off).toFixed(2) } });
    return this;
  }

  star(x: number, y: number): this {
    this.ents.push({ type: 'star', id: this.starId++, pos: { x, y } });
    return this;
  }

  /** Guide coins on a racing line through `pts` (outside → apex → outside). */
  guide(pts: Vec2[], width: number, spacing = 1.6): this {
    this.coins.push(...racingLine(pts, width, spacing));
    return this;
  }

  build(): LevelDef {
    if (!this.spawn) throw new Error(`L${this.meta.id}: no spawn pad`);
    const m = this.meta;
    return {
      data: {
        id: m.id,
        chapter: m.chapter,
        name: m.name,
        theme: m.theme,
        unlockHop: m.unlockHop,
        parTime: m.parTime,
        silverMaxDeaths: m.silverMaxDeaths ?? 5,
        width: m.width,
        height: m.height,
        grid: this.b.grid,
        spawn: this.spawn,
        checkpoints: this.cps,
        entities: this.ents,
        ...(m.storm ? { storm: m.storm } : {}),
        ...(m.tree ? { tree: m.tree } : {}),
        ...(m.dark ? { dark: true } : {}),
        ...(this.coins.length ? { guideCoins: this.coins } : {}),
        ...(this.nitroPaths.length ? { nitroPaths: this.nitroPaths } : {}),
      },
      route: this.route,
      ...(this.forked ? { fast: this.fast } : {}),
    };
  }
}

// ---------------------------------------------------------------- entity shorthands
export const vsaw = (x: number, y0: number, y1: number, speed = 2.4, phase = 0, radius = 0.45): EntityConfig => ({
  type: 'saw', waypoints: [{ x, y: y0 }, { x, y: y1 }], speed, radius, phaseOffset: phase,
});
export const hsaw = (y: number, x0: number, x1: number, speed = 2.4, phase = 0, radius = 0.45): EntityConfig => ({
  type: 'saw', waypoints: [{ x: x0, y }, { x: x1, y }], speed, radius, phaseOffset: phase,
});
export const loopSaw = (pts: [number, number][], speed: number, phase = 0, radius = 0.45): EntityConfig => ({
  type: 'saw', waypoints: pts.map(([x, y]) => ({ x, y })), closedLoop: true, speed, radius, phaseOffset: phase,
});
export const spike = (x: number, y: number, cycle = 2.4, active = 0.7, phase = 0, telegraph = 0.8, radius = 0.55): EntityConfig => ({
  type: 'spike', pos: { x, y }, radius, cycleTime: cycle, activeDuration: active, telegraphTime: telegraph, phaseOffset: phase,
});
export const crystal = (x: number, y: number): EntityConfig => ({ type: 'crystal', pos: { x, y } });
export const bumper = (x: number, y: number, radius = 0.48): EntityConfig => ({ type: 'bumper', pos: { x, y }, radius });
export const crystalAt = (x: number, y: number, respawnTime = 3): EntityConfig => ({ type: 'crystal', pos: { x, y }, respawnTime });
export const raft = (size: number, from: Vec2, to: Vec2, speed: number, pause = 0.6, phase = 0): EntityConfig => ({
  type: 'raft', size: { x: size, y: size }, waypoints: [from, to], speed, pauseAtEnds: pause, phaseOffset: phase,
});
export const laser = (x: number, y: number, length: number, arms: number, angularSpeed: number, initialAngle = 0): EntityConfig => ({
  type: 'laser', pivot: { x, y }, length, arms, angularSpeed, initialAngle,
});

/** Points on a circle from angle a0 to a1 (screen space: increasing angle = clockwise). */
export const ring = (cx: number, cy: number, r: number, a0: number, a1: number, n = 16): Vec2[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return { x: +(cx + Math.cos(a) * r).toFixed(2), y: +(cy + Math.sin(a) * r).toFixed(2) };
  });

/**
 * Racing line for guide coins: offset the centreline away from upcoming bends (turn-in from the
 * outside) and toward the bend's centre at the apex.
 */
export const racingLine = (pts: Vec2[], width: number, spacing: number): Vec2[] => {
  const s = smoothPath(pts, 24);
  // Arc-length parameterisation.
  const cum = [0];
  for (let i = 1; i < s.length; i++) cum.push(cum[i - 1]! + Math.hypot(s[i]!.x - s[i - 1]!.x, s[i]!.y - s[i - 1]!.y));
  const total = cum[cum.length - 1]!;
  const at = (d: number): { p: Vec2; ang: number } => {
    d = Math.max(0, Math.min(total - 1e-6, d));
    let i = 1;
    while (i < cum.length - 1 && cum[i]! < d) i++;
    const a = s[i - 1]!;
    const b = s[i]!;
    const k = (d - cum[i - 1]!) / (cum[i]! - cum[i - 1]! || 1);
    return { p: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, ang: Math.atan2(b.y - a.y, b.x - a.x) };
  };
  const curv = (d: number): number => {
    const h = 0.8;
    let da = at(d + h).ang - at(d - h).ang;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    return da / (2 * h);
  };
  const maxOff = Math.max(0, width / 2 - 0.65);
  const out: Vec2[] = [];
  for (let d = spacing; d <= total - spacing * 0.5; d += spacing) {
    const { p, ang } = at(d);
    // + = toward the inside of a right-hand (clockwise) bend.
    const off = Math.max(-maxOff, Math.min(maxOff, (curv(d) * 1.6 - curv(d + 2.6) * 1.9) * 4));
    const nx = -Math.sin(ang);
    const ny = Math.cos(ang);
    out.push({ x: +(p.x + nx * off).toFixed(2), y: +(p.y + ny * off).toFixed(2) });
  }
  return out;
};
