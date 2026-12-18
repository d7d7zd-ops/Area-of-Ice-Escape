import { TileType, type LevelData } from '../types';
import { GridBuilder } from './builder';

/**
 * Developer test lab (?level=0): one straight course exercising every tile type and every
 * entity type. Not part of the campaign.
 */
const buildTestLab = (): LevelData => {
  const b = new GridBuilder(120, 20);
  b.rect(6, 8, 86, 11, TileType.Ice);
  b.rect(58, 5, 66, 14, TileType.Ice); // laser plaza
  b.rect(32, 8, 38, 11, TileType.NitroIce);
  b.rect(40, 8, 44, 11, TileType.CrackedIce);
  b.rect(46, 8, 50, 11, TileType.CurseIce);
  b.rect(74, 8, 75, 11, TileType.Void); // hop gap
  b.rect(87, 8, 95, 11, TileType.Void); // raft crossing
  b.rect(96, 8, 112, 11, TileType.Ice);
  b.rect(2, 8, 5, 11, TileType.Snow);
  b.rect(52, 8, 55, 11, TileType.Snow);
  b.rect(100, 8, 103, 11, TileType.Snow);
  b.rect(113, 7, 116, 12, TileType.Finish);
  return {
    id: 0,
    chapter: 1,
    name: 'Test Lab',
    theme: 'glacier',
    unlockHop: true,
    parTime: 40,
    silverMaxDeaths: 5,
    width: b.width,
    height: b.height,
    grid: b.grid,
    spawn: { id: 0, pos: { x: 4, y: 10 }, facing: 0 },
    checkpoints: [
      { id: 1, pos: { x: 54, y: 10 }, facing: 0 },
      { id: 2, pos: { x: 102, y: 10 }, facing: 0 },
    ],
    entities: [
      { type: 'saw', waypoints: [{ x: 14, y: 8.3 }, { x: 14, y: 11.7 }], speed: 2.2, radius: 0.45 },
      { type: 'saw', waypoints: [{ x: 19, y: 9 }, { x: 21, y: 9 }, { x: 21, y: 11 }, { x: 19, y: 11 }], closedLoop: true, speed: 3, radius: 0.45 },
      { type: 'spike', pos: { x: 25, y: 9 }, radius: 0.55, cycleTime: 2.4, activeDuration: 0.7, telegraphTime: 0.8 },
      { type: 'spike', pos: { x: 25, y: 11 }, radius: 0.55, cycleTime: 2.4, activeDuration: 0.7, telegraphTime: 0.8, phaseOffset: 0.5 },
      { type: 'spike', pos: { x: 28, y: 10 }, radius: 0.55, cycleTime: 2.4, activeDuration: 0.7, telegraphTime: 0.8, phaseOffset: 0.25 },
      { type: 'laser', pivot: { x: 62.5, y: 10 }, length: 3.2, arms: 2, angularSpeed: 1.2 },
      { type: 'bumper', pos: { x: 70, y: 9 }, radius: 0.48 },
      { type: 'crystal', pos: { x: 72.5, y: 10 } },
      { type: 'key', id: 'a', pos: { x: 78, y: 9 } },
      { type: 'gate', keyId: 'a', from: { x: 82, y: 7.9 }, to: { x: 82, y: 12.1 } },
      { type: 'raft', size: { x: 2.2, y: 2.2 }, waypoints: [{ x: 88.2, y: 10 }, { x: 94.8, y: 10 }], speed: 1.6, pauseAtEnds: 0.8 },
      { type: 'avalanche', startPos: { x: 97, y: 10 }, direction: { x: 1, y: 0 }, speed: 3, triggerCheckpointId: 2, width: 8 },
      { type: 'star', id: 0, pos: { x: 12, y: 9 } },
      { type: 'star', id: 1, pos: { x: 62.5, y: 6 } },
      { type: 'star', id: 2, pos: { x: 108, y: 10 } },
    ],
  };
};

export const testLab: LevelData = buildTestLab();
