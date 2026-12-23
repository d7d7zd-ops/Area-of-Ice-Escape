import type { ThemeId } from '../../config/constants';
import { mulberry32 } from '../../engine/MathUtil';
import type { PlayerPhysics } from '../../physics/PlayerPhysics';
import { solveLevel, type BotRoute } from '../Bot';
import type { EntityWorld } from '../EntityWorld';
import { Course, type LevelDef, bumper, crystalAt, laser, loopSaw, raft, ring, spike, vsaw } from '../levels/course';
import { TileType, type EntityConfig, type LevelData, type PrismColor, type Vec2 } from '../types';

/** Mechanics a generated level may draw from. */
export type Mech = 'saws' | 'sweepers' | 'spikes' | 'apex' | 'gaps' | 'air' | 'cracked' | 'laser' | 'nitro' | 'curse' | 'raft' | 'fork' | 'ring' | 'pinball' | 'vault' | 'wind' | 'tide' | 'bridge';

/** Overall shape of a generated level. */
export type Layout = 'snake' | 'stairs' | 'tower' | 'switchback' | 'spiral';

export interface GenSpec {
  id: number;
  name: string;
  theme: ThemeId;
  seed: number;
  /** 0 (gentle) .. 1 (brutal). */
  difficulty: number;
  /** Signature mechanic first: it always opens the level. */
  mechs: Mech[];
  layout: Layout;
  /** Legs of the course (each starts with a checkpoint). */
  rows: number;
  /** Night level lit by lanterns. */
  dark?: boolean;
  hop: boolean;
  /** Every leg is chased by an avalanche. */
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

type Dir = 'E' | 'S' | 'W' | 'N';
const FWD: Record<Dir, Vec2> = { E: { x: 1, y: 0 }, S: { x: 0, y: 1 }, W: { x: -1, y: 0 }, N: { x: 0, y: -1 } };

/** Leg-local coordinates: x along travel (0 = leg start), y across (0 = centre line). */
class Frame {
  readonly fwdV: Vec2;
  /** Local +y in the world: down for horizontal legs, right for vertical ones. */
  private readonly side: Vec2;

  constructor(
    readonly c: Course,
    /** World position of local (0, 0): whole tiles along the leg, tile centre across it. */
    readonly origin: Vec2,
    readonly dir: Dir,
  ) {
    this.fwdV = FWD[dir];
    this.side = this.fwdV.x ? { x: 0, y: 1 } : { x: 1, y: 0 };
  }

  P(x: number, y: number): Vec2 {
    const { origin: o, fwdV: a, side: b } = this;
    return { x: +(o.x + a.x * x + b.x * y).toFixed(3), y: +(o.y + a.y * x + b.y * y).toFixed(3) };
  }
  /** Rotate / mirror a local vector. */
  V(x: number, y: number): Vec2 {
    return { x: this.fwdV.x * x + this.side.x * y, y: this.fwdV.y * x + this.side.y * y };
  }
  lane(pts: [number, number][], w: number, tile: TileType = TileType.Ice, route = true): void {
    this.c.lane(pts.map(([x, y]) => this.P(x, y)), w, tile, { route });
  }
  paint(pts: [number, number][], w: number, tile: TileType): void {
    this.c.paint(pts.map(([x, y]) => this.P(x, y)), w, tile);
  }
  /** Tiles a0..a1 along the leg and dy0..dy1 across it (inclusive). */
  rect(a0: number, dy0: number, a1: number, dy1: number, t: TileType): void {
    const p = this.P(a0, dy0 - 0.5);
    const q = this.P(a1 + 1, dy1 + 0.5);
    this.c.rect(Math.round(Math.min(p.x, q.x)), Math.round(Math.min(p.y, q.y)), Math.round(Math.max(p.x, q.x)) - 1, Math.round(Math.max(p.y, q.y)) - 1, t);
  }
  gap(x: number, y: number, w: number, span = 6): void {
    const p = this.P(x, y);
    this.c.gap(p.x, p.y, this.fwdV.x, this.fwdV.y, w, span);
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
      case 'laser': {
        const a = e.initialAngle ?? 0;
        const v = this.V(Math.cos(a), Math.sin(a));
        const turn = this.fwdV.x * this.side.y - this.fwdV.y * this.side.x;
        return { ...e, pivot: P(e.pivot), angularSpeed: e.angularSpeed * turn, initialAngle: Math.atan2(v.y, v.x) };
      }
      case 'gate':
      case 'tide':
      case 'bridge':
        return { ...e, from: P(e.from), to: P(e.to) };
      case 'wind':
        return { ...e, from: P(e.from), to: P(e.to), push: this.V(e.push.x, e.push.y) };
      case 'beat':
      case 'collapse':
        return { ...e, path: e.path.map(P) };
      case 'avalanche':
        return { ...e, startPos: P(e.startPos), direction: this.V(e.direction.x, e.direction.y) };
      default:
        return { ...e, pos: P(e.pos) };
    }
  }
  /** Heading that points "forward" along this leg. */
  get fwd(): number {
    return Math.atan2(this.fwdV.y, this.fwdV.x);
  }
}

interface Ctx {
  f: Frame;
  d: number;
  w: number;
  rng: () => number;
  hop: boolean;
  theme: ThemeId;
  /** Level-wide counters: rafts (bot predicates index world.rafts), keys, active bridge colour. */
  count: { raft: number; key: number; prism: PrismColor };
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
      const idx = k.count.raft++;
      f.add(raft(3.0, { x: a, y: 0 }, { x: b, y: 0 }, 2.4 + d * 0.8, 0.9, 0));
      const pa = f.P(a, 0);
      const pb = f.P(b, 0);
      const fwd = f.fwd;
      const along = (w: EntityWorld): number => ((w.rafts[idx]!.pos.x - pa.x) * f.fwdV.x + (w.rafts[idx]!.pos.y - pa.y) * f.fwdV.y) / (b - a);
      f.c.go(
        { to: f.P(b + 6, 0), until: (w, p) => !!w.raftAt(p.pos.x, p.pos.y) && w.rafts[idx]! === w.raftAt(p.pos.x, p.pos.y) },
        { raftOrbit: true, until: (w, p) => along(w) > 0.97 && headingNear(p, fwd) },
        { to: f.P(b + 6, 0), until: (_w, p) => (p.pos.x - pb.x) * f.fwdV.x + (p.pos.y - pb.y) * f.fwdV.y > 2.2 },
      );
      const shore = b + 1.5;
      f.rect(Math.floor(shore), -1, Math.floor(shore) + 1, 1, TileType.Ice);
      f.lane([[shore + 1, 0], [x0 + 5 + travel + 3 + 6, 0]], 2.6);
      return [x0 + 5 + travel / 2 + 1.5, -2.1];
    },
  },
  {
    // Two ways round a hole: a long calm arc, or straight on past the saws for the star.
    mech: 'fork',
    len: 28,
    build({ f, d, w, rng }, x0) {
      const up = rng() < 0.5 ? -1 : 1;
      f.lane([[x0 + 3, 0], [x0 + 25, 0]], 2.4, TileType.Ice, false);
      f.lane([[x0, 0], [x0 + 4, 0], [x0 + 9, 4.6 * up], [x0 + 14, 5 * up], [x0 + 19, 4.6 * up], [x0 + 24, 0], [x0 + 28, 0]], Math.max(w, 2.6));
      const speed = 1.6 + d * 0.8;
      f.add(vsaw(x0 + 11, -0.9, 0.9, speed, rng()));
      f.add(vsaw(x0 + 17, -0.9, 0.9, speed, rng()));
      if (d > 0.5) f.add(spike(x0 + 14, 5 * up + 0.7, 2.4, 0.7, rng()));
      return [x0 + 14, 0];
    },
  },
  {
    // A round track, either way about: a lighthouse beam (or a pair of circling saws) sweeps it.
    mech: 'ring',
    len: 28,
    timed: true,
    build({ f, d, rng, theme }, x0) {
      f.rest(x0);
      const R = 5.6;
      const cx = x0 + 14;
      const side = rng() < 0.5 ? -1 : 1;
      const arc = (sg: number): [number, number][] => ring(cx, 0, R, Math.PI, Math.PI + sg * Math.PI, 12).map((p) => [p.x, p.y]);
      const w = 3 - d * 0.3;
      f.lane([[x0, 0], [cx - R, 0]], 2.8);
      f.lane(arc(-side), w, TileType.Ice, false);
      f.lane(arc(side), w);
      f.lane([[cx + R, 0], [x0 + 28, 0]], 2.8);
      if (theme === 'glacier') {
        const loop = ring(cx, 0, R, 0, Math.PI * 2, 16).slice(0, 16).map((p) => [p.x, p.y] as [number, number]);
        if (rng() < 0.5) loop.reverse();
        f.add(loopSaw(loop, 2.2 + d, 0));
        f.add(loopSaw(loop, 2.2 + d, 0.5));
      } else {
        f.add(laser(cx, 0, R + w / 2 + 0.2, d > 0.6 ? 2 : 1, (0.7 + d * 0.4) * (rng() < 0.5 ? 1 : -1), rng() * Math.PI * 2));
      }
      return [cx, -side * (R + 0.9)];
    },
  },
  {
    // Bumpers in a wide lane: weave, or bounce.
    mech: 'pinball',
    len: 26,
    build({ f, d, rng }, x0) {
      const up = rng() < 0.5 ? -1 : 1;
      f.lane([[x0, 0], [x0 + 26, 0]], 4.6, TileType.Ice, false);
      const n = d > 0.5 ? 5 : 4;
      const step = 17 / n;
      for (let i = 0; i < n; i++) {
        const sg = i % 2 ? -up : up;
        f.add(bumper(x0 + 5 + i * step, 0.75 * sg, 0.5));
        f.via(x0 + 5 + i * step, -0.95 * sg, 0.8);
      }
      f.via(x0 + 26, 0);
      return [x0 + 5 + step, 1.6 * up];
    },
  },
  {
    // The straight way is locked: swing through the side pocket for the key first.
    mech: 'vault',
    len: 28,
    build({ f, d, w, rng, count }, x0) {
      const up = rng() < 0.5 ? -1 : 1;
      f.lane([[x0 + 3, 0], [x0 + 22, 0]], 2.4, TileType.Ice, false);
      f.lane([[x0, 0], [x0 + 4, 0], [x0 + 8.5, 4.4 * up], [x0 + 12.5, 4.8 * up], [x0 + 17, 1.6 * up], [x0 + 20, 0], [x0 + 28, 0]], Math.max(w, 2.7));
      const id = `v${count.key++}`;
      f.add({ type: 'key', id, pos: { x: x0 + 11, y: 4.75 * up } });
      f.add({ type: 'gate', keyId: id, from: { x: x0 + 23, y: -2 }, to: { x: x0 + 23, y: 2 } });
      if (d > 0.4) f.add(spike(x0 + 15.5, 1.8 * up, 2.4, 0.7, rng()));
      return [x0 + 12, 0];
    },
  },
  {
    // Crosswinds: gusts shove you toward one edge, then the other.
    mech: 'wind',
    len: 28,
    build({ f, d, w, rng }, x0) {
      const up = rng() < 0.5 ? -1 : 1;
      f.lane([[x0, 0], [x0 + 28, 0]], Math.max(w + 0.4, 3.2), TileType.Ice);
      const push = 1.7 + d * 0.8;
      const cyc = 3 - d * 0.4;
      const ph = rng();
      [up, -up].forEach((sg, i) =>
        f.add({ type: 'wind', from: { x: x0 + 4 + i * 11, y: -3 }, to: { x: x0 + 13 + i * 11, y: 3 }, push: { x: 0, y: push * sg }, cycleTime: cyc, blowTime: 1.4, telegraphTime: 0.7, phaseOffset: ph + i * 0.35 }),
      );
      if (d > 0.4) f.add(spike(x0 + 14, 0, 2.4, 0.7, rng()));
      return [x0 + 9, 1.35 * up];
    },
  },
  {
    // The lava tide rolls down the lane in waves: ride the calm behind one.
    mech: 'tide',
    len: 28,
    timed: true,
    build({ f, d, w }, x0) {
      f.rest(x0);
      const ww = Math.max(w, 2.8);
      f.lane([[x0, 0], [x0 + 28, 0]], ww, TileType.Ice);
      const cyc = 3 - d * 0.5;
      const n = d > 0.5 ? 4 : 3;
      const pitch = 20 / n;
      for (let i = 0; i < n; i++) {
        const x = x0 + 5 + i * pitch;
        f.add({ type: 'tide', from: { x, y: -2.5 }, to: { x: x + pitch * 0.7, y: 2.5 }, cycleTime: cyc, activeDuration: 0.9, telegraphTime: 0.8, phaseOffset: -(i * pitch) / 5.2 / cyc });
      }
      return [x0 + 5 + pitch * 1.35, 1];
    },
  },
  {
    // Rainbow bridges: only the switched-on colour is there. Touch the right prism on the way in.
    mech: 'bridge',
    len: 26,
    build({ f, d, w, rng, count }, x0) {
      const ww = Math.max(w, 3.2);
      const span = (x: number): void => {
        const color = (1 - count.prism) as PrismColor;
        count.prism = color;
        const sg = rng() < 0.5 ? -1 : 1;
        f.add({ type: 'prism', color, pos: { x: x + 6.5, y: sg } });
        f.add({ type: 'prism', color: (1 - color) as PrismColor, pos: { x: x + 6.5, y: -sg } });
        f.add({ type: 'bridge', color, from: { x: x + 11, y: -1.5 }, to: { x: x + 18, y: 1.5 } });
        f.lane([[x, 0], [x + 11.5, 0]], ww, TileType.Ice, false);
        f.via(x + 3, sg * 0.8);
        f.via(x + 6.5, sg, 0.5);
        f.via(x + 10.5, 0, 0.8);
        f.via(x + 14.5, 0);
        f.via(x + 18.5, 0);
      };
      const twice = d > 0.6;
      span(x0);
      if (twice) span(x0 + 17);
      f.lane([[x0 + (twice ? 34.5 : 17.5), 0], [x0 + (twice ? 42 : 26), 0]], ww);
      return [x0 + 14.5, 1.1];
    },
  },
];

const T_BY_MECH = new Map(TEMPLATES.map((t) => [t.mech, t]));

/** Lengthen a template budget so rafts (variable travel) fit. */
const tLen = (t: Template, d: number): number =>
  t.mech === 'raft' ? 5 + 8 + Math.round(d * 4) + 3 + 6 + 1 : t.mech === 'bridge' && d > 0.6 ? 42 : t.len;

const LEGS: Record<Layout, (i: number) => Dir> = {
  snake: (i) => (i % 2 ? 'W' : 'E'),
  stairs: (i) => (i % 2 ? 'S' : 'E'),
  tower: (i) => (i % 2 ? 'N' : 'S'),
  switchback: (i) => (['E', 'S', 'W', 'S'] as const)[i % 4]!,
  spiral: (i) => (['E', 'S', 'W', 'N', 'E'] as const)[i % 5]!,
};

const add = (p: Vec2, a: Vec2, k: number, b: Vec2 = a, m = 0): Vec2 => ({ x: p.x + a.x * k + b.x * m, y: p.y + a.y * k + b.y * m });

/** Smooth bend from the end of one leg onto the checkpoint pad (local x = -3) of the next. */
const turn = (end: Vec2, from: Dir, to: Dir): { pts: Vec2[]; origin: Vec2 } => {
  const a = FWD[from];
  const b = FWD[to];
  if (a.x * b.x + a.y * b.y === 0) {
    const pad = add(end, a, 6.5, b, 5.5);
    return { pts: [end, add(end, a, 3.4, b, 0.6), add(end, a, 5.8, b, 2.8), pad], origin: add(pad, b, 3) };
  }
  // U-turn: always onto the next line down (or to the right).
  const s = a.x ? FWD.S : FWD.E;
  const pad = add(end, a, 3, s, 14);
  return {
    pts: [end, add(end, a, 4.5, s, 1), add(end, a, 7.5, s, 5), add(end, a, 7.5, s, 9), add(end, a, 5.5, s, 12.5), pad],
    origin: add(end, s, 14),
  };
};

/** Build one candidate layout (deterministic for a seed). */
const buildCandidate = (spec: GenSpec, seed: number): LevelDef => {
  const rng = mulberry32(seed);
  const d = spec.difficulty;
  const w = +(3.2 - d * 1.0).toFixed(2);
  const pool = spec.mechs.filter((m) => spec.hop || !T_BY_MECH.get(m)!.needsHop);
  // Plan legs: 1-2 templates each. Draw from a shuffled bag (reshuffled when empty) so every
  // mechanic appears, rows don't repeat, and the same template never runs twice in a row.
  let bag: Mech[] = [];
  let lastMech: Mech | null = null;
  let first = true;
  const draw = (): Template => {
    if (!bag.length) bag = pool.slice().sort(() => rng() - 0.5);
    if (first) bag.sort((a, b) => +(b === pool[0]) - +(a === pool[0]));
    first = false;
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
    // Keep each checkpoint segment (leg + bend) under ~78 tiles of ideal path.
    const target = spec.layout === 'spiral' && r >= 3 ? 1 : 24 + d * 6;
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
  const lens = rows.map((row) => row.reduce((n, t) => n + tLen(t, d) + 2, 0) + 2);
  if (spec.layout === 'snake' || spec.layout === 'tower') lens.fill(Math.max(...lens));
  if (spec.layout === 'spiral') {
    // Outer legs must clear the inner ones.
    if (lens[3]) lens[1] = Math.max(lens[1]!, lens[3] + 15);
    if (lens[4]) lens[2] = Math.max(lens[2]!, lens[4] + 14);
  }
  // Trace the legs from (0, 0), then shift everything into the grid.
  const legs: { dir: Dir; origin: Vec2; bend: Vec2[] }[] = [];
  let origin: Vec2 = LEGS[spec.layout](0) === 'E' ? { x: 0, y: 0.5 } : { x: 0.5, y: 0 };
  const reach: Vec2[] = [];
  rows.forEach((_, r) => {
    const dir = LEGS[spec.layout](r);
    const end = add(origin, FWD[dir], lens[r]!);
    const t = r < rows.length - 1 ? turn(end, dir, LEGS[spec.layout](r + 1)) : null;
    legs.push({ dir, origin, bend: t?.pts ?? [] });
    reach.push(add(origin, FWD[dir], -5), add(end, FWD[dir], 4), ...(t?.pts ?? []));
    if (t) origin = t.origin;
  });
  const MARGIN = 9;
  const dx = MARGIN - Math.floor(Math.min(...reach.map((p) => p.x)));
  const dy = MARGIN - Math.floor(Math.min(...reach.map((p) => p.y)));
  const shift = (p: Vec2): Vec2 => ({ x: p.x + dx, y: p.y + dy });
  const width = Math.ceil(Math.max(...reach.map((p) => p.x))) + dx + MARGIN;
  const height = Math.ceil(Math.max(...reach.map((p) => p.y))) + dy + MARGIN;
  const c = new Course({ id: spec.id, chapter: 1, name: spec.name, theme: spec.theme as LevelData['theme'], unlockHop: spec.hop, parTime: 99, width, height });
  const stars: Vec2[] = [];
  const count: Ctx['count'] = { raft: 0, key: 0, prism: 0 };
  rows.forEach((row, r) => {
    const leg = legs[r]!;
    const f = new Frame(c, shift(leg.origin), leg.dir);
    const L = lens[r]!;
    // Checkpoint pad at the leg start (spawn on leg 0).
    const pad = f.P(-3, 0);
    c.pad(Math.round(pad.x - (f.fwdV.x ? 0 : 0.5)), Math.round(pad.y - (f.fwdV.x ? 0.5 : 0)), f.fwd);
    if (spec.avalanche) {
      f.add({ type: 'avalanche', startPos: { x: -9, y: 0 }, direction: { x: 1, y: 0 }, speed: 3.9 + d * 0.6, triggerCheckpointId: r, width: 11 });
    }
    f.lane([[-3, 0], [0, 0]], 2.8);
    let x = 0;
    const k: Ctx = { f, d, w, rng, hop: spec.hop, theme: spec.theme, count, avalanche: !!spec.avalanche };
    for (const t of row) {
      const [sx, sy] = t.build(k, x);
      stars.push(f.P(sx, sy));
      x += tLen(t, d);
      f.lane([[x, 0], [x + 2, 0]], 2.8);
      x += 2;
    }
    // Filler to the leg end: gentle S-bends instead of a dead straight.
    const fill = L - x;
    if (fill > 10) {
      const bends = Math.max(1, Math.round(fill / 14));
      const a = (rng() < 0.5 ? 1 : -1) * Math.min(2.2, fill / bends / 6);
      const pts: [number, number][] = [[x, 0]];
      for (let i = 0; i < bends; i++) pts.push([x + (fill * (i + 0.3)) / bends, a], [x + (fill * (i + 0.7)) / bends, -a]);
      f.lane([...pts, [L, 0]], 2.9);
    } else {
      f.lane([[x, 0], [L, 0]], 2.8);
    }
    if (leg.bend.length) {
      c.lane(leg.bend.map(shift), 2.8);
    } else {
      f.rect(L, -2, L + 3, 2, TileType.Finish);
      f.lane([[L, 0], [L + 3, 0]], 2.8);
    }
  });
  // Three stars spread through the level.
  const pick = [0, Math.floor(stars.length / 2), stars.length - 1];
  for (const i of pick) c.star(stars[i]!.x, stars[i]!.y);
  const def = c.build();
  if (spec.dark) {
    def.data.dark = true;
    // Lanterns hang over the way, close enough to lead from one to the next.
    let last: Vec2 = def.data.spawn.pos;
    for (const { to } of def.route) {
      if (!to || Math.hypot(to.x - last.x, to.y - last.y) < 9) continue;
      def.data.entities.push({ type: 'lantern', pos: { ...to } });
      last = to;
    }
  }
  return def;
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
