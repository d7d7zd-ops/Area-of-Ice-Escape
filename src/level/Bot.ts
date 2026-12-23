import { FIXED_DT, HITBOX_R, HOP_DISTANCE } from '../config/constants';
import { pointSegDistSq } from '../physics/Collision';
import { simStep, type SimEvent } from '../engine/SimCore';
import { PlayerPhysics, type SteerInput } from '../physics/PlayerPhysics';
import { NO_PERK, type Perk } from '../config/perks';
import type { EntityWorld } from './EntityWorld';
import { LevelManager } from './LevelManager';
import { pointsAlong } from './levels/builder';
import { TileType, type LevelData, type Vec2 } from './types';

/**
 * Scripted "mouse" driver. Used by the level solver (proves every level can be cleared with
 * the real physics) and by the title-screen attract demo.
 */
export interface BotStep {
  /** Static aim point. */
  to?: Vec2;
  /** Moving aim point (e.g. a raft centre). */
  follow?: (w: EntityWorld) => Vec2;
  /** Reach radius for `to` / `follow` (default 1.0). */
  r?: number;
  /** Completion predicate; replaces the reach test when present. */
  until?: (w: EntityWorld, p: PlayerPhysics) => boolean;
  /** Circle around `follow`/`to` at this radius (tiles), clockwise unless negative. */
  orbit?: number;
  /** Hold full steering lock (-1 CCW / +1 CW) — the tightest possible circle, e.g. on a raft. */
  spin?: number;
  /** Use the raft auto-orbit (as a player keeping the cursor on the deck). */
  raftOrbit?: boolean;
  /** Press hop when this step completes. */
  hop?: boolean;
  /** Stand still at `to` (must be snow) before departing; its wait time is tunable. */
  stop?: boolean;
  /** Default wait for a stop step (seconds). */
  wait?: number;
  /** This stop is a checkpoint pad (vs. a plain snow rest stop). */
  cp?: boolean;
}


export type BotRoute = BotStep[];

/** Steps along a smooth curve through `pts`, one aim point every `spacing` tiles. */
export const along = (pts: Vec2[], spacing = 1.2, extra: Partial<BotStep> = {}): BotStep[] =>
  pointsAlong(pts, spacing, spacing).map((to) => ({ to, ...extra }));

export class Bot {
  idx = 0;
  private waitT = 0;
  private stopNo = 0;

  constructor(
    private readonly route: BotRoute,
    /** Wait override per stop step, in route order. */
    private readonly waits: number[] = [],
    /** Start at this route step (respawn verification); stops before it count as done. */
    startIdx = 0,
  ) {
    this.idx = startIdx;
    this.stopNo = route.slice(0, startIdx).filter((s) => s.stop).length;
  }

  /** Number of stop steps already departed from. */
  get stopsDone(): number {
    return this.stopNo;
  }

  input(lv: LevelManager, p: PlayerPhysics, dt: number): SteerInput {
    const out = this.steer(lv, p, dt);
    // Curse ice reverses steering: mirror the aim around the current heading.
    if (out.targetAngle !== null && lv.surfaceAt(p.pos.x, p.pos.y) === TileType.CurseIce) {
      out.targetAngle = 2 * p.heading - out.targetAngle;
    }
    out.turnAxis *= lv.surfaceAt(p.pos.x, p.pos.y) === TileType.CurseIce ? -1 : 1;
    if (p.hopUnlocked && !p.airborne && !p.spawnHold && p.hopCooldown <= 0) {
      // Coyote-time auto hop: the moment the centre slips over the void, blink forward.
      if (p.surface === TileType.Void) out.hop = true;
      // Blink through a beam that is about to sweep over us (if the landing is clear).
      else if (this.beamThreat(lv, p, 0.06, 0) && !this.beamThreat(lv, p, 0.12, HOP_DISTANCE)) out.hop = true;
    }
    return out;
  }

  /** Will a laser beam touch the skater `dt` seconds from now, `ahead` tiles along the heading? */
  private beamThreat(lv: LevelManager, p: PlayerPhysics, dt: number, ahead: number): boolean {
    const w = lv.world;
    if (!w.lasers.length) return false;
    const v = p.velocity;
    const px = p.pos.x + v.x * dt + Math.cos(p.heading) * ahead;
    const py = p.pos.y + v.y * dt + Math.sin(p.heading) * ahead;
    const t = w.clock + dt;
    for (const l of w.lasers) {
      const c = l.cfg;
      const n = Math.max(1, Math.min(4, Math.round(c.arms)));
      if (Math.hypot(px - c.pivot.x, py - c.pivot.y) < HITBOX_R + 0.45) return true;
      for (let i = 0; i < n; i++) {
        const a = (c.initialAngle ?? 0) + c.angularSpeed * t + (i * Math.PI * 2) / n;
        const ex = c.pivot.x + Math.cos(a) * c.length;
        const ey = c.pivot.y + Math.sin(a) * c.length;
        if (pointSegDistSq({ x: px, y: py }, c.pivot, { x: ex, y: ey }) < (HITBOX_R + 0.2) ** 2) return true;
      }
    }
    return false;
  }

  private steer(lv: LevelManager, p: PlayerPhysics, dt: number): SteerInput {
    const out: SteerInput = { targetAngle: null, turnAxis: 0, forward: false, hop: false, hopFromForward: false, intent: true };
    for (let guard = 0; guard < 8; guard++) {
      const st = this.route[this.idx];
      if (!st) return out; // hold course into the finish
      const target = st.follow ? st.follow(lv.world) : st.to;
      if (st.stop && target) {
        const d = Math.hypot(target.x - p.pos.x, target.y - p.pos.y);
        const wait = this.waits[this.stopNo] ?? st.wait ?? 0;
        if (wait <= 0 && !p.spawnHold && d < 1.2) {
          // Zero wait: fly straight through the pad like a real player.
          this.stopNo++;
          this.idx++;
          continue;
        }
        if (d > 0.3 && !p.spawnHold) {
          out.targetAngle = Math.atan2(target.y - p.pos.y, target.x - p.pos.x);
          out.intent = true;
          return out;
        }
        this.waitT += dt;
        if (this.waitT < wait) {
          out.intent = false;
          return out;
        }
        this.waitT = 0;
        this.stopNo++;
        this.idx++;
        continue;
      }
      let done: boolean;
      if (st.until) done = st.until(lv.world, p);
      else if (target) done = Math.hypot(target.x - p.pos.x, target.y - p.pos.y) < (st.r ?? 1.0);
      else done = true;
      if (done) {
        if (st.hop) out.hop = true;
        this.idx++;
        continue;
      }
      if (st.raftOrbit) {
        out.orbit = true;
        return out;
      }
      if (st.spin) {
        out.turnAxis = st.spin;
        return out;
      }
      if (target && st.orbit) {
        // Tangent of a circle around the target, with a radial correction term.
        const rho = Math.abs(st.orbit);
        const dirSign = st.orbit > 0 ? 1 : -1;
        const dx = p.pos.x - target.x;
        const dy = p.pos.y - target.y;
        const d = Math.hypot(dx, dy) || 1e-6;
        const radial = Math.atan2(dy, dx);
        const corr = Math.max(-1.2, Math.min(1.2, (d - rho) * 2.5));
        out.targetAngle = radial + dirSign * (Math.PI / 2 + corr);
        return out;
      }
      if (target) out.targetAngle = Math.atan2(target.y - p.pos.y, target.x - p.pos.x);
      return out;
    }
    return out;
  }
}

export interface RunResult {
  result: 'finish' | 'death' | 'timeout';
  time: number;
  stopsDone: number;
  /** Highest stop index the run arrived at (waiting there). */
  stars: number;
  deathCause?: string;
  deathAt?: Vec2;
  /** Sampled path (every 3rd step) for debugging / demos. */
  path: Vec2[];
}

/** Run one deterministic attempt with the real rules; stops at the first death. */
export const runBot = (
  level: LevelData,
  route: BotRoute,
  waits: number[],
  maxTime = 180,
  timeScale = 1,
  /**
   * Respawn test: play normally until checkpoint `respawnAt` activates, then die on the spot
   * and respawn there (hazards rewind, unbanked pickups revert) and carry on with
   * `respawnWait` seconds of waiting on the pad.
   */
  respawnAt = 0,
  respawnWait = 0,
  perk: Perk = NO_PERK,
): RunResult => {
  const lv = new LevelManager();
  lv.load(level);
  lv.setPerk(perk);
  const p = new PlayerPhysics();
  p.perk = perk;
  p.hopUnlocked = level.unlockHop;
  p.reset(lv.activeCheckpoint);
  let bot = new Bot(route, waits);
  let respawned = respawnAt <= 0;
  const ev: SimEvent[] = [];
  const path: Vec2[] = [];
  const dt = FIXED_DT * timeScale;
  for (let i = 0; i < maxTime / FIXED_DT; i++) {
    simStep(lv, p, bot.input(lv, p, dt), dt, ev);
    if (i % 3 === 0) path.push({ x: p.pos.x, y: p.pos.y });
    for (const e of ev) {
      if (e.kind === 'death') {
        return { result: 'death', time: lv.time, stopsDone: bot.stopsDone, stars: lv.world.starsTaken, deathCause: e.cause, deathAt: { ...p.pos }, path };
      }
      if (e.kind === 'finish') return { result: 'finish', time: lv.time, stopsDone: bot.stopsDone, stars: lv.world.starsTaken, path };
      if (e.kind === 'checkpoint' && !respawned && e.cp.id === respawnAt) {
        respawned = true;
        lv.respawnReset();
        p.reset(lv.activeCheckpoint);
        const w2 = waits.slice();
        w2[stopOrdinal(route, respawnAt)] = respawnWait;
        bot = new Bot(route, w2, stopIndex(route, respawnAt));
      }
    }
  }
  return { result: 'timeout', time: lv.time, stopsDone: bot.stopsDone, stars: lv.world.starsTaken, deathAt: { ...p.pos }, path };
};

/** Ordinal (among all stops) of the k-th checkpoint stop. */
const stopOrdinal = (route: BotRoute, k: number): number => {
  const idx = stopIndex(route, k);
  return route.slice(0, idx).filter((s) => s.stop).length;
};

/** Route index of the k-th stop step. */
const stopIndex = (route: BotRoute, k: number): number => {
  let n = -1;
  for (let i = 0; i < route.length; i++) if (route[i]!.stop && route[i]!.cp && ++n === k) return i;
  return route.length;
};

/**
 * Respawn check for levels whose hazards rewind on death (avalanche levels): from a fresh
 * respawn at every checkpoint, the next stop must be reachable after waiting at most `maxWait`.
 */
export const verifyRespawns = (level: LevelData, route: BotRoute, maxWait = 1.4, baseWaits: number[] = []): { ok: boolean; failedAt: number[] } => {
  const cps = route.filter((s) => s.stop && s.cp).length;
  const failedAt: number[] = [];
  const waitsBase = baseWaits.length ? baseWaits : solveLevel(level, route).waits;
  for (let k = 1; k < cps; k++) {
    let ok = false;
    for (let w = 0; w <= maxWait + 1e-9 && !ok; w += 0.1) {
      const r = runBot(level, route, waitsBase, 180, 1, k, w);
      ok = r.result === 'finish' || r.stopsDone > stopOrdinal(route, k) + 1;
    }
    if (!ok) failedAt.push(k);
  }
  return { ok: failedAt.length === 0, failedAt };
};

/**
 * Greedy departure-timing search: for each stop in order, find the smallest wait (0.1 s grid)
 * that lets the bot reach the next stop (or the finish) alive.
 */
export const solveLevel = (
  level: LevelData,
  route: BotRoute,
  maxWait = 8,
  timeScale = 1,
  perk: Perk = NO_PERK,
): { ok: boolean; waits: number[]; best: RunResult } => {
  const stops = route.filter((s) => s.stop).length;
  const waits: number[] = route.filter((s) => s.stop).map((s) => s.wait ?? 0);
  let best = runBot(level, route, waits, 180, timeScale, 0, 0, perk);
  for (let k = 0; k < stops; k++) {
    if (best.result === 'finish') break;
    if (best.stopsDone > k + 1) continue;
    let found = false;
    for (let w = 0; w <= maxWait + 1e-9; w += 0.1) {
      waits[k] = +w.toFixed(1);
      const r = runBot(level, route, waits, 180, timeScale, 0, 0, perk);
      if (r.result === 'finish' || r.stopsDone > k + 1) {
        best = r;
        found = true;
        break;
      }
      if (r.stopsDone > best.stopsDone || (r.stopsDone === best.stopsDone && r.time > best.time)) best = r;
    }
    if (!found) return { ok: false, waits, best };
  }
  return { ok: best.result === 'finish', waits, best };
};
