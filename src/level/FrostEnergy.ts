import { HITBOX_R, HOP_BUFFER } from '../config/constants';
import type { PlayerPhysics, SteerInput } from '../physics/PlayerPhysics';
import type { LevelManager } from './LevelManager';
import { TileType, type Vec2 } from './types';

/**
 * Campaign levels in the Frost Energy trial (saws, bends, nitro with the hop) and the style points
 * for an S: the best of the edge-riding lines the solver bot survives, so it is reachable.
 */
const S_POINTS: Record<number, number> = { 102: 4700, 106: 6100, 201: 2400 };
export const FROST_LEVELS: readonly number[] = Object.keys(S_POINTS).map(Number);

// ---- Tuning ----
/** The skater's centre is this close (tiles) to a drop on either side: skimming the edge. */
const SKIM_DIST = 0.6;
/** Clearance (tiles) between hitbox and hazard that still counts as a graze. */
const GRAZE_DIST = 0.6;
/** Energy per second while skimming / drifting, and per graze (1 = full). */
const SKIM_RATE = 0.4;
const DRIFT_RATE = 0.3;
const GRAZE_GAIN = 0.25;
/** Spikes come in rows: grazes this close together count once. */
const GRAZE_EVERY = 0.45;
/** A skim or drift must last this long before it pays. */
const MIN_HOLD = 0.2;
/** One drift pays for at most this long: circling on the spot is not a way to charge. */
const DRIFT_MAX = 0.9;
/** The chain breaks after this long without a move. */
const COMBO_TIME = 2.2;
const COMBO_MAX = 6;
/** Points per unit of energy earned, before the combo multiplier. */
const POINTS = 1000;

export type FrostMove = 'skim' | 'drift' | 'graze';
export type FrostEvent = { kind: 'move'; move: FrostMove; combo: number; at: Vec2 } | { kind: 'full' };

export type Grade = 'S' | 'A' | 'B' | 'C';
/** Share of the level's S score needed for each grade. */
const GRADES: [Grade, number][] = [['S', 1], ['A', 0.7], ['B', 0.35]];
/** Points count in full up to par time, then fade: dawdling to farm moves does not pay. */
export const gradeFor = (id: number, points: number, time: number, par: number): Grade => {
  const share = (points * Math.min(1, par / Math.max(time, 1))) / (S_POINTS[id] ?? par * 100);
  return GRADES.find(([, min]) => share >= min)?.[0] ?? 'C';
};

/**
 * Rewards risky, stylish sliding: skimming a drop, grazing saws and spikes, and hard drifts fill
 * a meter. Only a key press spends it, so it never changes a run that ignores it.
 */
export class FrostEnergy {
  enabled = false;
  /** 0..1 */
  energy = 0;
  combo = 0;
  readonly events: FrostEvent[] = [];
  /** Side of the drop being skimmed (-1 left, +1 right of travel, 0 none), for sparks. */
  skimSide = 0;

  private banked = 0;
  private section = 0;
  private comboT = 0;
  private lastMove: FrostMove | null = null;
  private skimT = 0;
  private driftT = 0;
  private driftDir = 0;
  private grazeWait = 0;
  private lastHeading = 0;
  /** Hazards in graze range right now. */
  private readonly near = new Set<object>();

  /** Style points; those since the last checkpoint are lost on a death. */
  get points(): number {
    return Math.round(this.banked + this.section);
  }

  get full(): boolean {
    return this.enabled && this.energy >= 1;
  }

  reset(): void {
    this.banked = 0;
    this.fail();
  }

  checkpoint(): void {
    this.banked += this.section;
    this.section = 0;
  }

  /** Death: the meter, the chain and this section's points are gone. */
  fail(): void {
    this.section = 0;
    this.energy = 0;
    this.interrupt();
  }

  /** The chain ends but the meter stays (shield rescue). */
  interrupt(): void {
    this.combo = 0;
    this.comboT = 0;
    this.lastMove = null;
    this.skimT = 0;
    this.driftT = 0;
    this.driftDir = 0;
    this.grazeWait = 0;
    this.skimSide = 0;
    this.near.clear();
    this.events.length = 0;
  }

  /**
   * Spend a full meter on this step's hop press: an extra hop while the hop recharges, or a
   * speed rush on levels without the hop. Call before the sim step. Returns what was used.
   */
  spend(p: PlayerPhysics, input: SteerInput): 'hop' | 'rush' | null {
    if (!this.full || !input.hop || p.airborne || p.spawnHold || p.surface === TileType.Snow) return null;
    if (p.hopUnlocked) {
      if (p.hopCooldown <= HOP_BUFFER) return null; // the normal hop is (almost) ready anyway
      p.hopCooldown = 0;
      this.energy = 0;
      return 'hop';
    }
    if (input.hopFromForward) return null;
    p.rush();
    this.energy = 0;
    return 'rush';
  }

  /** Call after every live sim step that did not end in a death. */
  update(lv: LevelManager, p: PlayerPhysics, dt: number): void {
    this.events.length = 0;
    if (!this.enabled) return;
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) {
        this.combo = 0;
        this.lastMove = null;
      }
    }
    const sliding = !p.spawnHold && !p.airborne && !p.deck && p.speed > 1 && p.surface !== TileType.Snow && p.surface !== TileType.Void && p.surface !== TileType.Finish;
    this.skim(lv, p, dt, sliding);
    this.drift(p, dt, sliding);
    this.grazeWait -= dt;
    this.graze(lv, p, sliding);
  }

  private skim(lv: LevelManager, p: PlayerPhysics, dt: number, sliding: boolean): void {
    this.skimSide = 0;
    if (sliding) {
      for (const side of [-1, 1]) {
        const a = p.velDir + (side * Math.PI) / 2;
        if (lv.surfaceAt(p.pos.x + Math.cos(a) * SKIM_DIST, p.pos.y + Math.sin(a) * SKIM_DIST) === TileType.Void) this.skimSide = side;
      }
    }
    if (!this.skimSide) {
      this.skimT = 0;
      return;
    }
    const before = this.skimT;
    this.skimT += dt;
    if (this.skimT < MIN_HOLD) return;
    if (before < MIN_HOLD) this.move('skim', p.pos);
    this.gain(SKIM_RATE * dt);
  }

  private drift(p: PlayerPhysics, dt: number, sliding: boolean): void {
    const d = Math.atan2(Math.sin(p.heading - this.lastHeading), Math.cos(p.heading - this.lastHeading));
    this.lastHeading = p.heading;
    if (!sliding || p.turnIntensity < 0.8) {
      // A drift only starts over in the other direction or after a real pause.
      this.driftT = Math.max(0, this.driftT - dt * 0.5);
      return;
    }
    const dir = Math.sign(d);
    if (dir && dir !== this.driftDir) {
      this.driftDir = dir;
      this.driftT = 0;
    }
    const before = this.driftT;
    this.driftT += dt;
    if (this.driftT < MIN_HOLD || before > DRIFT_MAX) return;
    if (before < MIN_HOLD) this.move('drift', p.pos);
    this.gain(DRIFT_RATE * dt);
  }

  private graze(lv: LevelManager, p: PlayerPhysics, sliding: boolean): void {
    const check = (key: object, at: Vec2, r: number, live: boolean): void => {
      const d = Math.hypot(at.x - p.pos.x, at.y - p.pos.y) - r - HITBOX_R;
      if (live && sliding && d < GRAZE_DIST) this.near.add(key);
      else if (this.near.has(key) && (d > GRAZE_DIST + 0.2 || !live)) {
        // Paid on the way out: you have to survive it.
        this.near.delete(key);
        if (!sliding || this.grazeWait > 0) return;
        this.grazeWait = GRAZE_EVERY;
        this.move('graze', p.pos);
        this.gain(GRAZE_GAIN);
      }
    };
    for (const s of lv.world.saws) check(s, s.pos, s.cfg.radius, true);
    for (const s of lv.world.spikes) check(s, s.cfg.pos, s.cfg.radius, s.phase === 'active');
  }

  /** A new move: extends the chain. The same skim or drift again keeps it alive but adds nothing. */
  private move(m: FrostMove, at: Vec2): void {
    if (m === 'graze' || m !== this.lastMove) this.combo = Math.min(COMBO_MAX, this.combo + 1);
    this.lastMove = m;
    this.comboT = COMBO_TIME;
    this.events.push({ kind: 'move', move: m, combo: this.combo, at: { ...at } });
  }

  private gain(e: number): void {
    this.comboT = COMBO_TIME;
    const mul = 1 + 0.2 * (this.combo - 1);
    this.section += e * mul * POINTS;
    if (this.energy >= 1) return;
    this.energy = Math.min(1, this.energy + e * mul);
    if (this.energy >= 1) this.events.push({ kind: 'full' });
  }
}
