import type { InteractionEvent } from '../level/EntityWorld';
import type { LevelManager } from '../level/LevelManager';
import { TileType, type CheckpointDef, type PrismColor, type Vec2 } from '../level/types';
import type { PlayerPhysics, SteerInput } from '../physics/PlayerPhysics';

export type DeathCause = 'fall' | 'saw' | 'spike' | 'laser' | 'gate' | 'avalanche' | 'lava';

/** Everything that happened during one fixed simulation step (for effects, audio, AI). */
export type SimEvent =
  | { kind: 'death'; cause: DeathCause }
  | { kind: 'hop'; from: Vec2 }
  | { kind: 'hop-ready' }
  | { kind: 'land' }
  | { kind: 'crack'; at: Vec2 }
  | { kind: 'bounce'; at: Vec2 }
  | { kind: 'crystal'; at: Vec2 }
  | { kind: 'key'; at: Vec2 }
  | { kind: 'star'; at: Vec2; id: number }
  | { kind: 'lantern'; at: Vec2 }
  | { kind: 'prism'; at: Vec2; color: PrismColor }
  | { kind: 'checkpoint'; cp: CheckpointDef }
  | { kind: 'finish' };

const contacts: InteractionEvent[] = [];

/**
 * One fixed step of gameplay rules shared by the real game, the headless tests, the level
 * solver bot and the title-screen demo — so all of them obey exactly the same physics.
 * Only runs while the session is 'ready' or 'playing'. Stops at the first death / finish.
 */
export const simStep = (lv: LevelManager, p: PlayerPhysics, input: SteerInput, dt: number, out: SimEvent[]): void => {
  out.length = 0;
  if (lv.state !== 'ready' && lv.state !== 'playing') return;

  // Entities move first so rafts carry the player by exactly their displacement.
  lv.tick(dt, !p.spawnHold);
  const raft = p.airborne ? null : lv.world.raftAt(p.pos.x, p.pos.y);
  p.carry.x = raft ? raft.vel.x : 0;
  p.carry.y = raft ? raft.vel.y : 0;
  // Gusts push sideways on ice; snow shelters, and rafts hold you.
  if (!raft && !p.airborne && !p.spawnHold && p.surface !== TileType.Snow) lv.world.windAt(p.pos, p.carry);
  p.deck = raft ? { x: raft.pos.x, y: raft.pos.y, hx: raft.cfg.size.x / 2, hy: raft.cfg.size.y / 2 } : null;
  p.step(dt, input, lv);

  if (!p.spawnHold && (lv.state === 'ready' || !lv.timerRunning)) {
    lv.state = 'playing';
    lv.timerRunning = true;
  }

  for (const ev of p.events) {
    if (ev === 'hop') out.push({ kind: 'hop', from: { ...p.prevPos } });
    else if (ev === 'hop-ready') out.push({ kind: 'hop-ready' });
    else if (ev === 'land') out.push({ kind: 'land' });
    else if (ev === 'fall') {
      // The crumbling track counts as an avalanche: a rescue would only drop you again.
      out.push({ kind: 'death', cause: lv.world.goneAt(Math.floor(p.pos.x), Math.floor(p.pos.y)) ? 'avalanche' : 'fall' });
      return;
    }
  }

  if (!p.airborne && lv.touch(p.pos.x, p.pos.y)) out.push({ kind: 'crack', at: { ...p.pos } });

  contacts.length = 0;
  lv.world.interact(p.pos, p.prevPos, p.velDir, p.airborne, contacts);
  for (const ev of contacts) {
    switch (ev.kind) {
      case 'death':
        out.push({ kind: 'death', cause: ev.cause });
        return;
      case 'bounce':
        p.bounce(ev.heading, ev.pos);
        out.push({ kind: 'bounce', at: ev.at });
        break;
      case 'crystal':
        p.refillHop();
        out.push({ kind: 'crystal', at: ev.at });
        break;
      case 'lantern':
        out.push({ kind: 'lantern', at: ev.at });
        break;
      case 'prism':
        out.push({ kind: 'prism', at: ev.at, color: ev.color });
        break;
      case 'key':
        out.push({ kind: 'key', at: ev.at });
        break;
      case 'star':
        out.push({ kind: 'star', at: ev.at, id: ev.id });
        break;
    }
  }

  const cp = lv.checkCheckpoint(p.pos);
  if (cp) out.push({ kind: 'checkpoint', cp });

  if (lv.isFinish(p.pos)) {
    lv.state = 'cleared';
    lv.timerRunning = false;
    out.push({ kind: 'finish' });
  }
};

/** Put the player back on the active checkpoint and reset the segment (cracks, pickups, avalanche). */
export const respawn = (lv: LevelManager, p: PlayerPhysics): void => {
  lv.respawnReset();
  p.reset(lv.activeCheckpoint);
};
