import { NO_PERK, type Perk } from '../config/perks';
import type { DeathCause } from '../engine/SimCore';
import { gridTileAt } from '../physics/Collision';
import type { PlayerPhysics } from '../physics/PlayerPhysics';
import type { LevelManager } from './LevelManager';
import { TileType, type Vec2 } from './types';

/** Deaths at one checkpoint that offer to skip the section (the shield's count is a perk value). */
export const SKIP_DEATHS = 10;
/** Seconds of saw / spike / laser / lava immunity after a rescue, counted from the first move. */
export const RESCUE_IMMUNITY = 1.2;

const SAMPLE = 0.1; // s between remembered spots
const REWIND = 0.6; // s, how far back a rescue prefers to go
const MEMORY = 40; // spots (4 s)

/**
 * Help for a player stuck at one checkpoint. The Frost Shield absorbs one death by putting the
 * skater back on solid ground a moment earlier, standing still until they steer again.
 */
export class Assist {
  /** Only campaign runs help after repeated deaths. Perks work everywhere. */
  enabled = false;
  shield = false;
  perk: Perk = NO_PERK;
  /** Woolly cushion still unused: takes one saw or spike hit, in any mode. */
  cushion = false;
  /** A section was skipped: the run earns Bronze only and sets no records. */
  skipped = false;
  immunity = 0;
  private spots: { pos: Vec2; facing: number }[] = [];
  private acc = 0;

  /** New run, or the next level of the same One Life run: what was spent there stays spent. */
  reset(sameRun = false): void {
    this.cushion = this.perk.cushion && (!sameRun || this.cushion);
    this.shield = this.perk.guard === 2 || (this.perk.guard === 1 && (!sameRun || this.shield));
    this.skipped = false;
    this.clearSpots();
  }

  /** (Re)spawned: older spots belong to another attempt. */
  clearSpots(): void {
    this.spots.length = 0;
    this.acc = 0;
    this.immunity = 0;
  }

  /** Reached a new checkpoint. Returns true when that brought a new shield. */
  checkpoint(): boolean {
    if (this.perk.guard < 2 || this.shield) return false;
    this.shield = true;
    return true;
  }

  onDeath(lv: LevelManager): void {
    if (this.enabled && lv.deathsAtCheckpoint === this.perk.shieldDeaths) this.shield = true;
  }

  canSkip(lv: LevelManager): boolean {
    return this.enabled && lv.state !== 'cleared' && lv.deathsAtCheckpoint >= SKIP_DEATHS;
  }

  /** Call once per live step: remembers safe spots and runs down the immunity. */
  update(lv: LevelManager, p: PlayerPhysics, dt: number): void {
    if (p.spawnHold) return;
    if (this.immunity > 0) this.immunity = Math.max(0, this.immunity - dt);
    this.acc += dt;
    if (this.acc < SAMPLE) return;
    this.acc = 0;
    if (p.airborne || !this.solid(lv, p.pos)) return;
    this.spots.push({ pos: { ...p.pos }, facing: p.heading });
    if (this.spots.length > MEMORY) this.spots.shift();
  }

  /** True when this death must be ignored. Gates and avalanches always count. */
  immuneTo(cause: DeathCause): boolean {
    return this.immunity > 0 && (cause === 'saw' || cause === 'spike' || cause === 'laser' || cause === 'lava');
  }

  /**
   * Spend the cushion or the shield on a death. Returns false (and keeps the shield) when it cannot help: an
   * avalanche would only catch the skater again.
   */
  rescue(p: PlayerPhysics, cause: DeathCause): boolean {
    const wool = this.cushion && (cause === 'saw' || cause === 'spike');
    if (!wool && (!this.shield || cause === 'avalanche')) return false;
    const back = Math.round(REWIND / SAMPLE);
    const spot = this.spots[Math.max(0, this.spots.length - back)];
    if (!spot) return false;
    if (wool) this.cushion = false;
    else this.shield = false;
    p.reset({ id: -1, pos: spot.pos, facing: spot.facing });
    this.clearSpots();
    this.immunity = RESCUE_IMMUNITY;
    return true;
  }

  /** Ground that is still there after a pause: no rafts, no thin ice. */
  private solid(lv: LevelManager, p: Vec2): boolean {
    const t = gridTileAt(lv.level.grid, p.x, p.y);
    return t !== TileType.Void && t !== TileType.CrackedIce && !lv.world.raftAt(p.x, p.y);
  }
}
