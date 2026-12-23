import { CRYSTAL_PICKUP_R, HITBOX_R, VISUAL_R } from '../config/constants';
import { NO_PERK, type Perk } from '../config/perks';
import { circleSegOverlap, pointInRect, pointSegDistSq } from '../physics/Collision';
import { pointsAlong } from './levels/builder';
import { PathMotion } from './PathMotion';
import { TileType, beatState, type CheckpointDef, type EntityConfig, type LevelData, type PrismColor, type Vec2 } from './types';

type Cfg<T extends EntityConfig['type']> = Extract<EntityConfig, { type: T }>;

export interface SawRT {
  cfg: Cfg<'saw'>;
  motion: PathMotion;
  pos: Vec2;
}
export type SpikePhase = 'idle' | 'telegraph' | 'active';
export interface SpikeRT {
  cfg: Cfg<'spike'>;
  phase: SpikePhase;
  /** 0..1 progress inside the current phase. */
  progress: number;
}
export interface LaserRT {
  cfg: Cfg<'laser'>;
  angle: number;
  /** Beam end points (world). */
  ends: Vec2[];
}
export interface BumperRT {
  cfg: Cfg<'bumper'>;
  /** Seconds since the last hit (drives squash animation). */
  hitT: number;
}
export interface RaftRT {
  cfg: Cfg<'raft'>;
  motion: PathMotion;
  pos: Vec2;
  vel: Vec2;
}
export interface CrystalRT {
  cfg: Cfg<'crystal'>;
  /** >0 while waiting to respawn. */
  cooldown: number;
}
export interface KeyRT {
  cfg: Cfg<'key'>;
  taken: boolean;
}
export interface GateRT {
  cfg: Cfg<'gate'>;
  open: boolean;
  /** 0 closed → 1 fully open (animation). */
  openT: number;
}
export interface StarRT {
  cfg: Cfg<'star'>;
  taken: boolean;
}
export interface AvalancheRT {
  cfg: Cfg<'avalanche'>;
  state: 'idle' | 'armed' | 'running' | 'done';
  /** Front-line centre. */
  pos: Vec2;
  armT: number;
}

export interface CollapseRT {
  cfg: Cfg<'collapse'>;
  state: 'idle' | 'armed' | 'running' | 'done';
  /** Path distance of the break, in tiles. */
  front: number;
  armT: number;
  /** Tile key → path distance at which that tile goes. */
  tiles: ReadonlyMap<number, number>;
}

export interface LeafRT {
  cfg: Cfg<'leaf'>;
  /** Seconds since it was first stood on, or null while fresh. */
  t: number | null;
}
/** A lily pad holds this long, and is back after LEAF_BACK. */
export const LEAF_HOLD = 1.1;
export const LEAF_BACK = 5;

export interface BeatRT {
  cfg: Cfg<'beat'>;
  /** Smoothed centre line. */
  pts: Vec2[];
  on: boolean;
  /** Seconds until it switches. */
  left: number;
  /** 0 closed → 1 open (animation only). */
  glow: number;
}

export interface WindRT {
  cfg: Cfg<'wind'>;
  /** 0 calm .. 1 full gust. */
  power: number;
  /** 0..1 while a gust is about to start. */
  warn: number;
}
export interface TideRT {
  cfg: Cfg<'tide'>;
  phase: SpikePhase;
  progress: number;
}
export interface LanternRT {
  cfg: Cfg<'lantern'>;
  lit: boolean;
  /** 0 dark → 1 fully lit (animation). */
  glow: number;
}
export interface BridgeRT {
  cfg: Cfg<'bridge'>;
  /** 0 gone → 1 solid (animation only; rules follow the active colour at once). */
  glow: number;
}
export interface PrismRT {
  cfg: Cfg<'prism'>;
}

export type InteractionEvent =
  | { kind: 'death'; cause: 'saw' | 'spike' | 'laser' | 'gate' | 'avalanche' | 'lava' }
  | { kind: 'lantern'; at: Vec2 }
  | { kind: 'prism'; at: Vec2; color: PrismColor }
  | { kind: 'bounce'; heading: number; pos: Vec2; at: Vec2 }
  | { kind: 'crystal'; at: Vec2 }
  | { kind: 'key'; id: string; at: Vec2 }
  | { kind: 'star'; id: number; at: Vec2 };

/** Seconds a freshly armed avalanche waits at the checkpoint before chasing. */
export const AVALANCHE_GRACE = 1.5;
const PICKUP_R = HITBOX_R + 0.38;
/** Passing this close wakes a lantern. */
const LANTERN_R = 2;
/** The wash of the lava tide stops this far inside its painted edge. */
const TIDE_MARGIN = 0.12;
/** Gusts swell and fade over this long. */
const GUST_RAMP = 0.25;
const LASER_HALF_THICKNESS = 0.07;
const LASER_HUB_R = 0.3;
const GATE_HALF_THICKNESS = 0.12;

/**
 * Runtime state for every dynamic entity of a level. Motion is a pure function of the shared
 * hazard clock so patterns are learnable. Key/star pickups are provisional until the next
 * checkpoint commits them; a death reverts them.
 */
export class EntityWorld {
  clock = 0;
  readonly saws: SawRT[] = [];
  readonly spikes: SpikeRT[] = [];
  readonly lasers: LaserRT[] = [];
  readonly bumpers: BumperRT[] = [];
  readonly rafts: RaftRT[] = [];
  readonly crystals: CrystalRT[] = [];
  readonly keys: KeyRT[] = [];
  readonly gates: GateRT[] = [];
  readonly stars: StarRT[] = [];
  readonly avalanches: AvalancheRT[] = [];
  readonly collapses: CollapseRT[] = [];
  readonly flags: Vec2[] = [];
  readonly beats: BeatRT[] = [];
  readonly leaves: LeafRT[] = [];
  readonly winds: WindRT[] = [];
  readonly tides: TideRT[] = [];
  readonly lanterns: LanternRT[] = [];
  readonly bridges: BridgeRT[] = [];
  readonly prisms: PrismRT[] = [];
  /** Colour of the bridges that are solid right now. */
  prism: PrismColor = 0;
  /** Advantage of the character being played. */
  perk: Perk = NO_PERK;
  /** Clock time the skater got into flooded lava, or null. */
  lavaSince: number | null = null;
  private committedPrism: PrismColor = 0;
  /** Whether respawning rewinds the hazard clock (levels with an avalanche). */
  readonly rewindOnRespawn: boolean;

  private committedKeys = new Set<string>();
  private committedStars = new Set<number>();
  private bumperLock = 0;
  private readonly width: number;

  constructor(level: LevelData) {
    this.width = level.width;
    for (const e of level.entities) {
      switch (e.type) {
        case 'saw':
          this.saws.push({
            cfg: e,
            motion: new PathMotion(e.waypoints, e.speed, !!e.closedLoop, 0, e.phaseOffset ?? 0),
            pos: { ...e.waypoints[0]! },
          });
          break;
        case 'spike':
          this.spikes.push({ cfg: e, phase: 'idle', progress: 0 });
          break;
        case 'laser':
          this.lasers.push({ cfg: e, angle: e.initialAngle ?? 0, ends: [] });
          break;
        case 'bumper':
          this.bumpers.push({ cfg: e, hitT: 1 });
          break;
        case 'raft':
          this.rafts.push({
            cfg: e,
            motion: new PathMotion(e.waypoints, e.speed, false, e.pauseAtEnds ?? 0, e.phaseOffset ?? 0),
            pos: { ...e.waypoints[0]! },
            vel: { x: 0, y: 0 },
          });
          break;
        case 'crystal':
          this.crystals.push({ cfg: e, cooldown: 0 });
          break;
        case 'key':
          this.keys.push({ cfg: e, taken: false });
          break;
        case 'gate':
          this.gates.push({ cfg: e, open: false, openT: 0 });
          break;
        case 'star':
          this.stars.push({ cfg: e, taken: false });
          break;
        case 'avalanche':
          this.avalanches.push({ cfg: e, state: 'idle', pos: { ...e.startPos }, armT: 0 });
          break;
        case 'collapse':
          this.collapses.push({ cfg: e, state: 'idle', front: -e.headStart, armT: 0, tiles: tilesAlong(level, e) });
          break;
        case 'leaf':
          this.leaves.push({ cfg: e, t: null });
          break;
        case 'beat':
          this.beats.push({ cfg: e, pts: e.path.length < 3 ? e.path : pointsAlong(e.path, 0.5), on: false, left: 0, glow: 0 });
          break;
        case 'flag':
          this.flags.push(e.pos);
          break;
        case 'wind':
          this.winds.push({ cfg: e, power: 0, warn: 0 });
          break;
        case 'tide':
          this.tides.push({ cfg: e, phase: 'idle', progress: 0 });
          break;
        case 'lantern':
          this.lanterns.push({ cfg: e, lit: false, glow: 0 });
          break;
        case 'bridge':
          this.bridges.push({ cfg: e, glow: e.color === 0 ? 1 : 0 });
          break;
        case 'prism':
          this.prisms.push({ cfg: e });
          break;
      }
    }
    this.rewindOnRespawn = this.avalanches.length + this.collapses.length > 0;
    this.pose(0);
  }

  get starsTaken(): number {
    return this.stars.reduce((n, s) => n + (s.taken ? 1 : 0), 0);
  }

  /** Advance the hazard clock and all time-driven entities. */
  update(dt: number, playerMoving: boolean): void {
    this.clock += dt;
    this.pose(dt);
    if (this.bumperLock > 0) this.bumperLock -= dt;
    for (const b of this.bumpers) b.hitT += dt;
    for (const c of this.crystals) if (c.cooldown > 0) c.cooldown = Math.max(0, c.cooldown - dt);
    for (const g of this.gates) g.openT = Math.max(0, Math.min(1, g.openT + (g.open ? dt : -dt) * 4));
    for (const l of this.lanterns) if (l.lit && l.glow < 1) l.glow = Math.min(1, l.glow + dt * 2);
    for (const l of this.leaves) if (l.t !== null && (l.t += dt) >= LEAF_BACK) l.t = null;
    for (const b of this.beats) b.glow = Math.max(0, Math.min(1, b.glow + (b.on ? dt : -dt) * 7));
    for (const b of this.bridges) b.glow = Math.max(0, Math.min(1, b.glow + (b.cfg.color === this.prism ? dt : -dt) * 6));
    for (const a of this.avalanches) {
      if (a.state === 'armed') {
        a.armT += dt;
        if (a.armT >= AVALANCHE_GRACE || playerMoving) a.state = 'running';
      }
      if (a.state === 'running') {
        a.pos.x += a.cfg.direction.x * a.cfg.speed * this.perk.avalanche * dt;
        a.pos.y += a.cfg.direction.y * a.cfg.speed * this.perk.avalanche * dt;
      }
    }
    for (const c of this.collapses) {
      if (c.state === 'armed') {
        c.armT += dt;
        if (c.armT >= AVALANCHE_GRACE || playerMoving) c.state = 'running';
      }
      if (c.state === 'running') c.front += c.cfg.speed * this.perk.avalanche * dt;
    }
  }

  /** Has the track crumbled away at this tile? */
  goneAt(tx: number, ty: number): boolean {
    const k = ty * this.width + tx;
    return this.collapses.some((c) => c.front > (c.tiles.get(k) ?? Infinity));
  }

  /** Tiles between a running break and p, or null when none is after it. */
  breakBehind(p: Vec2): number | null {
    const k = Math.floor(p.y) * this.width + Math.floor(p.x);
    for (const c of this.collapses) {
      const d = c.tiles.get(k);
      if (c.state === 'running' && d !== undefined) return Math.max(0, d - c.front);
    }
    return null;
  }

  /** Recompute positions from the clock (dt only used for raft velocity). */
  private pose(dt: number): void {
    const t = this.clock;
    for (const s of this.saws) s.motion.at(t, s.pos);
    for (const r of this.rafts) {
      const px = r.pos.x;
      const py = r.pos.y;
      r.motion.at(t, r.pos);
      r.vel.x = dt > 0 ? (r.pos.x - px) / dt : 0;
      r.vel.y = dt > 0 ? (r.pos.y - py) / dt : 0;
    }
    for (const b of this.beats) Object.assign(b, beatState(b.cfg, t));
    for (const sp of this.spikes) cycle(sp, t);
    for (const td of this.tides) cycle(td, t);
    for (const w of this.winds) {
      const c = w.cfg;
      const tt = cycleTimeAt(c, t);
      const into = tt - c.telegraphTime;
      w.warn = into < 0 ? tt / c.telegraphTime : 0;
      w.power = into < 0 ? 0 : Math.max(0, Math.min(1, into / GUST_RAMP, (c.blowTime - into) / GUST_RAMP));
    }
    for (const l of this.lasers) {
      const c = l.cfg;
      l.angle = (c.initialAngle ?? 0) + c.angularSpeed * t;
      const n = Math.max(1, Math.min(4, Math.round(c.arms)));
      l.ends.length = n;
      for (let i = 0; i < n; i++) {
        const a = l.angle + (i * Math.PI * 2) / n;
        l.ends[i] = { x: c.pivot.x + Math.cos(a) * c.length, y: c.pivot.y + Math.sin(a) * c.length };
      }
    }
  }

  /** The raft whose deck contains point p (topmost = last). */
  raftAt(x: number, y: number): RaftRT | null {
    for (let i = this.rafts.length - 1; i >= 0; i--) {
      const r = this.rafts[i]!;
      if (pointInRect({ x, y }, r.pos, r.cfg.size)) return r;
    }
    return null;
  }

  /** The floating lily pad under this point, if any. */
  leafAt(x: number, y: number): LeafRT | null {
    return this.leaves.find((l) => (l.t ?? 0) < LEAF_HOLD * this.perk.crack && Math.hypot(x - l.cfg.pos.x, y - l.cfg.pos.y) <= l.cfg.radius) ?? null;
  }

  /** Is an open beat tile under this point? */
  beatAt(x: number, y: number): boolean {
    return this.beats.some((b) => b.on && onBeat(b, x, y));
  }

  /** Is a switched-on rainbow bridge under this point? */
  bridgeAt(x: number, y: number): boolean {
    return this.bridges.some((b) => b.cfg.color === this.prism && inRect(x, y, b.cfg.from, b.cfg.to));
  }

  /** Add the gusts blowing at p to `out`. */
  windAt(p: Vec2, out: Vec2): void {
    for (const w of this.winds) {
      if (!w.power || !inRect(p.x, p.y, w.cfg.from, w.cfg.to)) continue;
      out.x += w.cfg.push.x * w.power * this.perk.wind;
      out.y += w.cfg.push.y * w.power * this.perk.wind;
    }
  }

  /**
   * Resolve all contacts for the player this step. `prev` → `pos` is the swept movement,
   * used so a fast hop cannot tunnel through a locked gate.
   */
  interact(pos: Vec2, prev: Vec2, heading: number, airborne: boolean, out: InteractionEvent[]): void {
    // Pickups work in the air too (hop to grab a crystal).
    for (const c of this.crystals) {
      if (c.cooldown > 0) continue;
      // Swept test: a blink covers ~0.6 tiles per step.
      if (circleSegOverlap(c.cfg.pos, CRYSTAL_PICKUP_R, prev, pos)) {
        c.cooldown = c.cfg.respawnTime ?? 3;
        out.push({ kind: 'crystal', at: c.cfg.pos });
      }
    }
    for (const k of this.keys) {
      if (k.taken || !near(pos, k.cfg.pos, PICKUP_R + this.perk.magnet)) continue;
      k.taken = true;
      for (const g of this.gates) if (g.cfg.keyId === k.cfg.id) g.open = true;
      out.push({ kind: 'key', id: k.cfg.id, at: k.cfg.pos });
    }
    for (const s of this.stars) {
      if (s.taken || !near(pos, s.cfg.pos, PICKUP_R + this.perk.magnet)) continue;
      s.taken = true;
      out.push({ kind: 'star', id: s.cfg.id, at: s.cfg.pos });
    }

    for (const l of this.lanterns) {
      if (l.lit || !near(pos, l.cfg.pos, LANTERN_R)) continue;
      l.lit = true;
      out.push({ kind: 'lantern', at: l.cfg.pos });
    }
    for (const q of this.prisms) {
      if (q.cfg.color === this.prism || !circleSegOverlap(q.cfg.pos, PICKUP_R, prev, pos)) continue;
      this.prism = q.cfg.color;
      out.push({ kind: 'prism', at: q.cfg.pos, color: q.cfg.color });
    }

    const body = HITBOX_R * this.perk.body;
    // Locked gates are solid ice walls: lethal, even mid-hop (swept test).
    for (const g of this.gates) {
      if (g.open) continue;
      if (
        circleSegOverlap(pos, body, g.cfg.from, g.cfg.to, GATE_HALF_THICKNESS) ||
        segmentsIntersect(prev, pos, g.cfg.from, g.cfg.to)
      ) {
        out.push({ kind: 'death', cause: 'gate' });
        return;
      }
    }

    // Avalanche walls catch you in the air too.
    for (const a of this.avalanches) {
      if (a.state !== 'running') continue;
      const d = a.cfg.direction;
      const rx = pos.x - a.pos.x;
      const ry = pos.y - a.pos.y;
      const along = rx * d.x + ry * d.y;
      const lateral = Math.abs(-rx * d.y + ry * d.x);
      if (along < body && lateral < a.cfg.width / 2) {
        out.push({ kind: 'death', cause: 'avalanche' });
        return;
      }
    }

    const inLava = !airborne && this.tides.some((td) => td.phase === 'active' && inRect(pos.x, pos.y, td.cfg.from, td.cfg.to, TIDE_MARGIN));
    this.lavaSince = inLava ? (this.lavaSince ?? this.clock) : null;

    if (airborne) return; // the blink passes over saws, spikes, beams and bumpers

    for (const s of this.saws) {
      if (near(pos, s.pos, body + s.cfg.radius)) {
        out.push({ kind: 'death', cause: 'saw' });
        return;
      }
    }
    for (const sp of this.spikes) {
      if (sp.phase === 'active' && !this.perk.fireproof && near(pos, sp.cfg.pos, body + sp.cfg.radius)) {
        out.push({ kind: 'death', cause: 'spike' });
        return;
      }
    }
    if (this.lavaSince !== null && !this.perk.fireproof && this.clock - this.lavaSince >= this.perk.lavaGrace) {
      out.push({ kind: 'death', cause: 'lava' });
      return;
    }
    for (const l of this.lasers) {
      if (near(pos, l.cfg.pivot, body + LASER_HUB_R)) {
        out.push({ kind: 'death', cause: 'laser' });
        return;
      }
      for (const e of l.ends) {
        if (circleSegOverlap(pos, body, l.cfg.pivot, e, LASER_HALF_THICKNESS)) {
          out.push({ kind: 'death', cause: 'laser' });
          return;
        }
      }
    }
    if (this.bumperLock <= 0) {
      for (const b of this.bumpers) {
        const minD = VISUAL_R * 0.85 + b.cfg.radius;
        if (!near(pos, b.cfg.pos, minD)) continue;
        let nx = pos.x - b.cfg.pos.x;
        let ny = pos.y - b.cfg.pos.y;
        const d = Math.hypot(nx, ny) || 1e-6;
        nx /= d;
        ny /= d;
        const vx = Math.cos(heading);
        const vy = Math.sin(heading);
        const dot = vx * nx + vy * ny;
        const rx = dot < 0 ? vx - 2 * dot * nx : vx;
        const ry = dot < 0 ? vy - 2 * dot * ny : vy;
        b.hitT = 0;
        this.bumperLock = 0.08;
        out.push({
          kind: 'bounce',
          heading: Math.atan2(ry, rx),
          pos: { x: b.cfg.pos.x + nx * (minD + 0.02), y: b.cfg.pos.y + ny * (minD + 0.02) },
          at: { x: b.cfg.pos.x + nx * b.cfg.radius, y: b.cfg.pos.y + ny * b.cfg.radius },
        });
        break;
      }
    }
  }

  /** Collect every key and open the gates they belong to. */
  takeAllKeys(): void {
    for (const k of this.keys) k.taken = true;
    for (const g of this.gates) if (this.keys.some((k) => k.cfg.id === g.cfg.keyId)) g.open = true;
  }

  /** A checkpoint was reached: bank pickups, arm its avalanche, retire older ones. */
  commitCheckpoint(cp: CheckpointDef): void {
    for (const k of this.keys) if (k.taken) this.committedKeys.add(k.cfg.id);
    for (const s of this.stars) if (s.taken) this.committedStars.add(s.cfg.id);
    this.committedPrism = this.prism;
    for (const a of this.avalanches) {
      if (a.cfg.triggerCheckpointId === cp.id) {
        a.state = 'armed';
        a.armT = 0;
        a.pos = { ...a.cfg.startPos };
      } else if (a.state !== 'idle') {
        a.state = 'done';
      }
    }
    this.armCollapse(cp);
  }

  private armCollapse(cp: CheckpointDef): void {
    for (const c of this.collapses) {
      if (c.cfg.triggerCheckpointId === cp.id) {
        c.state = 'armed';
        c.armT = 0;
        c.front = -c.cfg.headStart;
      } else if (c.state !== 'idle') {
        c.state = 'done'; // what fell stays gone
      }
    }
  }

  /** Respawn at `cp`: revert unbanked pickups, re-arm the segment's avalanche, refill crystals. */
  resetToCheckpoint(cp: CheckpointDef): void {
    if (this.rewindOnRespawn) this.clock = 0;
    this.lavaSince = null;
    for (const k of this.keys) k.taken = this.committedKeys.has(k.cfg.id);
    for (const g of this.gates) {
      g.open = this.committedKeys.has(g.cfg.keyId);
      g.openT = g.open ? 1 : 0;
    }
    for (const s of this.stars) s.taken = this.committedStars.has(s.cfg.id);
    for (const c of this.crystals) c.cooldown = 0;
    for (const l of this.leaves) l.t = null;
    this.prism = this.committedPrism;
    for (const b of this.bridges) b.glow = b.cfg.color === this.prism ? 1 : 0;
    for (const b of this.bumpers) b.hitT = 1;
    for (const a of this.avalanches) {
      if (a.cfg.triggerCheckpointId === cp.id) {
        a.state = 'armed';
        a.armT = 0;
        a.pos = { ...a.cfg.startPos };
      } else if (a.state === 'armed' || a.state === 'running') {
        a.state = 'done';
      }
    }
    this.armCollapse(cp);
    this.pose(0);
  }

  /** Full level restart. */
  resetAll(spawn: CheckpointDef): void {
    this.clock = 0;
    this.committedKeys.clear();
    this.committedStars.clear();
    this.prism = this.committedPrism = 0;
    // Lanterns stay lit through deaths, so every try shows more of the way.
    for (const l of this.lanterns) {
      l.lit = false;
      l.glow = 0;
    }
    for (const a of this.avalanches) {
      a.state = 'idle';
      a.pos = { ...a.cfg.startPos };
    }
    for (const c of this.collapses) {
      c.state = 'idle';
      c.front = -c.cfg.headStart;
    }
    this.resetToCheckpoint(spawn);
  }
}

/** Ice tiles a collapse takes, each with the path distance at which it goes (a little ragged). */
const tilesAlong = (level: LevelData, e: Cfg<'collapse'>): Map<number, number> => {
  const s = pointsAlong(e.path, 0.25);
  const best = new Map<number, [number, number]>(); // key → [distance to path, path distance]
  const hw = e.width / 2;
  let run = 0;
  for (let i = 0; i < s.length; i++) {
    const p = s[i]!;
    if (i) run += Math.hypot(p.x - s[i - 1]!.x, p.y - s[i - 1]!.y);
    for (let y = Math.floor(p.y - hw); y <= p.y + hw; y++)
      for (let x = Math.floor(p.x - hw); x <= p.x + hw; x++) {
        const t = level.grid[y]?.[x] ?? TileType.Void;
        if (t === TileType.Void || t === TileType.Snow || t === TileType.Finish) continue;
        const d = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y);
        const k = y * level.width + x;
        if (d <= hw && d < (best.get(k)?.[0] ?? Infinity)) best.set(k, [d, run]);
      }
  }
  return new Map([...best].map(([k, [, d]]) => [k, d + ((k * 7919) % 10) * 0.08]));
};

/** Within the footprint of a beat tile, open or not. */
export const onBeat = (b: { cfg: { width: number }; pts: Vec2[] }, x: number, y: number): boolean => {
  const r2 = (b.cfg.width / 2) ** 2;
  for (let i = 1; i < b.pts.length; i++) if (pointSegDistSq({ x, y }, b.pts[i - 1]!, b.pts[i]!) <= r2) return true;
  return false;
};

const near = (a: Vec2, b: Vec2, r: number): boolean => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy < r * r;
};

/** Point in the axis-aligned rect spanned by two corners, shrunk by `m`. */
const inRect = (x: number, y: number, a: Vec2, b: Vec2, m = 0): boolean =>
  x >= Math.min(a.x, b.x) + m && x <= Math.max(a.x, b.x) - m && y >= Math.min(a.y, b.y) + m && y <= Math.max(a.y, b.y) - m;

/** Seconds into the current cycle. */
const cycleTimeAt = (c: { cycleTime: number; phaseOffset?: number }, t: number): number => {
  const u = (t / c.cycleTime + (c.phaseOffset ?? 0)) % 1;
  return (u < 0 ? u + 1 : u) * c.cycleTime;
};

/** Telegraph → active → idle hazards. */
const cycle = (h: SpikeRT | TideRT, t: number): void => {
  const c = h.cfg;
  const tt = cycleTimeAt(c, t);
  if (tt < c.telegraphTime) {
    h.phase = 'telegraph';
    h.progress = tt / c.telegraphTime;
  } else if (tt < c.telegraphTime + c.activeDuration) {
    h.phase = 'active';
    h.progress = (tt - c.telegraphTime) / c.activeDuration;
  } else {
    h.phase = 'idle';
    const idle = c.cycleTime - c.telegraphTime - c.activeDuration;
    h.progress = idle > 0 ? (tt - c.telegraphTime - c.activeDuration) / idle : 1;
  }
};

const cross = (ax: number, ay: number, bx: number, by: number): number => ax * by - ay * bx;

/** Proper segment intersection test (p1p2 vs q1q2). */
export const segmentsIntersect = (p1: Vec2, p2: Vec2, q1: Vec2, q2: Vec2): boolean => {
  const rx = p2.x - p1.x;
  const ry = p2.y - p1.y;
  if (rx === 0 && ry === 0) return false;
  const sx = q2.x - q1.x;
  const sy = q2.y - q1.y;
  const den = cross(rx, ry, sx, sy);
  if (den === 0) return false;
  const t = cross(q1.x - p1.x, q1.y - p1.y, sx, sy) / den;
  const u = cross(q1.x - p1.x, q1.y - p1.y, rx, ry) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
};

