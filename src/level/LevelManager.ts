import { CRACK_DELAY, CRACK_RESTORE } from '../config/constants';
import { NO_PERK, type Perk } from '../config/perks';
import { gridTileAt, type Terrain } from '../physics/Collision';
import { EntityWorld } from './EntityWorld';
import { insideOutline, levelOutline } from './Outline';
import { TileType, type CheckpointDef, type LevelData, type Vec2 } from './types';

/** Radius (tiles) around a checkpoint centre that activates it. */
const CHECKPOINT_RADIUS = 1.6;

export type SessionState = 'ready' | 'playing' | 'dying' | 'cleared';

/** Runtime state of one cracked-ice tile. */
export interface CrackState {
  /** 'cracking' counts up to CRACK_DELAY, 'collapsed' counts up to CRACK_RESTORE. */
  phase: 'cracking' | 'collapsed';
  t: number;
}

/**
 * Runtime state of one level attempt: route / active checkpoint, timer, deaths (total and per
 * checkpoint, for the Frost Shield / skip offers), cracked-ice tiles, entities and the
 * terrain query that the physics uses.
 */
export class LevelManager implements Terrain {
  level!: LevelData;
  world!: EntityWorld;
  state: SessionState = 'ready';
  activeCheckpoint!: CheckpointDef;
  /** Ordered list: spawn first, then checkpoints. */
  private route: CheckpointDef[] = [];
  private routeIndex = 0;
  deaths = 0;
  deathsAtCheckpoint = 0;
  time = 0;
  timerRunning = false;
  /** Cracked tiles that are not intact, keyed by y * width + x. */
  readonly cracks = new Map<number, CrackState>();

  private perk: Perk = NO_PERK;

  setPerk(perk: Perk): void {
    this.perk = this.world.perk = perk;
  }

  load(level: LevelData): void {
    this.level = level;
    this.route = [level.spawn, ...level.checkpoints];
    this.world = new EntityWorld(level);
    this.world.perk = this.perk;
    this.restart();
  }

  restart(): void {
    this.routeIndex = 0;
    this.activeCheckpoint = this.level.spawn;
    this.deaths = 0;
    this.deathsAtCheckpoint = 0;
    this.time = 0;
    this.timerRunning = false;
    this.state = 'ready';
    this.cracks.clear();
    this.world.resetAll(this.level.spawn);
  }

  /** Effective ground: rafts float over anything, collapsed cracked ice is void. */
  surfaceAt(x: number, y: number): TileType {
    if (this.world.rafts.length && this.world.raftAt(x, y)) return TileType.Ice;
    if (this.world.bridges.length && this.world.bridgeAt(x, y)) return TileType.Ice;
    const t = gridTileAt(this.level.grid, x, y);
    if (t === TileType.Void && this.world.beats.length && this.world.beatAt(x, y)) return TileType.Ice;
    if (t === TileType.Void && this.world.leaves.length && this.world.leafAt(x, y)) return TileType.Ice;
    if (t === TileType.Void) return this.shoreAt(x, y);
    return this.collapsed(Math.floor(x), Math.floor(y)) ? TileType.Void : t;
  }

  private collapsed(tx: number, ty: number): boolean {
    if (this.world.collapses.length && this.world.goneAt(tx, ty)) return true;
    if (this.level.grid[ty]?.[tx] !== TileType.CrackedIce) return false;
    return this.cracks.get(ty * this.level.width + tx)?.phase === 'collapsed';
  }

  /** A void tile may still hold a sliver of smoothed coastline, which carries its neighbour's surface. */
  private shoreAt(x: number, y: number): TileType {
    if (!insideOutline(levelOutline(this.level), x, y)) return TileType.Void;
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const n = this.level.grid[ty + dy]?.[tx + dx] ?? TileType.Void;
      if (n !== TileType.Void && !this.collapsed(tx + dx, ty + dy)) return n;
    }
    return TileType.Void;
  }

  /** Advance timers, cracked tiles and entities. */
  tick(dt: number, playerMoving: boolean): void {
    if (this.timerRunning) this.time += dt;
    for (const [k, c] of this.cracks) {
      c.t += dt;
      if (c.phase === 'cracking' && c.t >= CRACK_DELAY * this.perk.crack) {
        c.phase = 'collapsed';
        c.t = 0;
      } else if (c.phase === 'collapsed' && c.t >= CRACK_RESTORE) {
        this.cracks.delete(k);
      }
    }
    this.world.update(dt, playerMoving);
  }

  /** Player is standing on (x,y): start the collapse timer if it is intact cracked ice. */
  touch(x: number, y: number): boolean {
    if (this.world.raftAt(x, y)) return false;
    const ground = gridTileAt(this.level.grid, x, y);
    if (ground === TileType.Void && this.world.leaves.length) {
      const leaf = this.world.leafAt(x, y);
      if (!leaf || leaf.t !== null) return false;
      leaf.t = 0;
      return true;
    }
    if (ground !== TileType.CrackedIce) return false;
    const k = Math.floor(y) * this.level.width + Math.floor(x);
    if (this.cracks.has(k)) return false;
    this.cracks.set(k, { phase: 'cracking', t: 0 });
    return true;
  }

  /** Activate any later checkpoint the player stands near. Returns it when newly reached. */
  checkCheckpoint(p: Vec2): CheckpointDef | null {
    for (let i = this.routeIndex + 1; i < this.route.length; i++) {
      const cp = this.route[i]!;
      if (Math.hypot(p.x - cp.pos.x, p.y - cp.pos.y) <= CHECKPOINT_RADIUS) {
        this.routeIndex = i;
        this.activeCheckpoint = cp;
        this.deathsAtCheckpoint = 0;
        this.world.commitCheckpoint(cp);
        return cp;
      }
    }
    return null;
  }

  /** Index of the next checkpoint after the active one (for "skip"), or null. */
  get nextCheckpoint(): CheckpointDef | null {
    return this.route[this.routeIndex + 1] ?? null;
  }

  /** Jump the route forward one checkpoint (help for a stuck player). */
  skipCheckpoint(): CheckpointDef | null {
    const next = this.nextCheckpoint;
    if (!next) return null;
    this.routeIndex++;
    this.activeCheckpoint = next;
    this.deathsAtCheckpoint = 0;
    // A key left behind in the skipped section must not lock a later gate for good.
    this.world.takeAllKeys();
    this.world.commitCheckpoint(next);
    return next;
  }

  isFinish(p: Vec2): boolean {
    return gridTileAt(this.level.grid, p.x, p.y) === TileType.Finish;
  }

  registerDeath(): void {
    this.deaths++;
    this.deathsAtCheckpoint++;
  }

  /** Reset the current segment for a respawn. */
  respawnReset(): void {
    this.cracks.clear();
    this.world.resetToCheckpoint(this.activeCheckpoint);
  }
}
