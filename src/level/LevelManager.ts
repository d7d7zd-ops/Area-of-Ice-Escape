import { gridTileAt, type Terrain } from '../physics/Collision';
import { TileType, type CheckpointDef, type LevelData, type Vec2 } from './types';

/** Radius (tiles) around a checkpoint centre that activates it. */
const CHECKPOINT_RADIUS = 1.6;

export type SessionState = 'ready' | 'playing' | 'dying' | 'cleared';

/**
 * Runtime state of one level attempt: active checkpoint, timer, deaths (total and per
 * checkpoint, used later for the Frost Shield / skip offers) and the terrain query.
 */
export class LevelManager implements Terrain {
  level!: LevelData;
  state: SessionState = 'ready';
  activeCheckpoint!: CheckpointDef;
  /** Ordered list: spawn first, then checkpoints. */
  private route: CheckpointDef[] = [];
  private routeIndex = 0;
  deaths = 0;
  deathsAtCheckpoint = 0;
  time = 0;
  timerRunning = false;

  load(level: LevelData): void {
    this.level = level;
    this.route = [level.spawn, ...level.checkpoints];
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
  }

  surfaceAt(x: number, y: number): TileType {
    return gridTileAt(this.level.grid, x, y);
  }

  tick(dt: number): void {
    if (this.timerRunning) this.time += dt;
  }

  /** Activate any later checkpoint the player stands near. Returns it when newly reached. */
  checkCheckpoint(p: Vec2): CheckpointDef | null {
    for (let i = this.routeIndex + 1; i < this.route.length; i++) {
      const cp = this.route[i]!;
      if (Math.hypot(p.x - cp.pos.x, p.y - cp.pos.y) <= CHECKPOINT_RADIUS) {
        this.routeIndex = i;
        this.activeCheckpoint = cp;
        this.deathsAtCheckpoint = 0;
        return cp;
      }
    }
    return null;
  }

  isFinish(p: Vec2): boolean {
    return this.surfaceAt(p.x, p.y) === TileType.Finish;
  }

  registerDeath(): void {
    this.deaths++;
    this.deathsAtCheckpoint++;
  }
}
