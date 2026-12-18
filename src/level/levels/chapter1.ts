import { TileType, type LevelData, type Vec2 } from '../types';
import { GridBuilder, pointsAlong } from './builder';

// ---------------------------------------------------------------------------
// L1 — First Slide: wide S-bends and a gentle 90° turn, guide coins teach early turning.
// (Milestone 1 playtest layout; entities/stars are added with Milestone 2/3.)
// ---------------------------------------------------------------------------
const L1_W = 74;
const L1_H = 44;
const L1_WIDTH = 3.6;

const l1Seg1: Vec2[] = [
  { x: 5, y: 8 },
  { x: 14, y: 8 },
  { x: 20, y: 12 },
  { x: 24, y: 18 },
  { x: 30, y: 22 },
  { x: 37, y: 22 },
  { x: 42, y: 18 },
  { x: 46, y: 12 },
  { x: 52, y: 9 },
  { x: 59, y: 9 },
];
const l1Seg2: Vec2[] = [
  { x: 61, y: 9 },
  { x: 66, y: 9 },
  { x: 68.6, y: 11.4 },
  { x: 69.5, y: 15 },
  { x: 69.5, y: 24 },
];
const l1Seg3: Vec2[] = [
  { x: 69.5, y: 26 },
  { x: 69.5, y: 31 },
  { x: 67, y: 35 },
  { x: 60, y: 36.5 },
  { x: 51, y: 36.5 },
  { x: 45, y: 33.5 },
  { x: 38, y: 36 },
  { x: 32, y: 38 },
  { x: 25, y: 38 },
];

const buildL1 = (): LevelData => {
  const b = new GridBuilder(L1_W, L1_H);
  b.corridor(l1Seg1, L1_WIDTH, TileType.Ice);
  b.corridor(l1Seg2, L1_WIDTH, TileType.Ice);
  b.corridor(l1Seg3, L1_WIDTH, TileType.Ice);
  b.rect(2, 6, 5, 9, TileType.Snow); // spawn
  b.rect(58, 7, 61, 10, TileType.Snow); // CP1
  b.rect(68, 23, 71, 26, TileType.Snow); // CP2
  b.rect(21, 35, 25, 41, TileType.Finish);
  return {
    id: 1,
    chapter: 1,
    name: 'First Slide',
    theme: 'glacier',
    unlockHop: false,
    parTime: 28,
    silverMaxDeaths: 5,
    width: L1_W,
    height: L1_H,
    grid: b.grid,
    spawn: { id: 0, pos: { x: 4, y: 8 }, facing: 0 },
    checkpoints: [
      { id: 1, pos: { x: 60, y: 9 }, facing: 0 },
      { id: 2, pos: { x: 70, y: 25 }, facing: Math.PI / 2 },
    ],
    entities: [
      { type: 'star', id: 0, pos: { x: 22, y: 15 } },
      { type: 'star', id: 1, pos: { x: 69.5, y: 17 } },
      { type: 'star', id: 2, pos: { x: 45, y: 33.5 } },
    ],
    guideCoins: [
      ...pointsAlong(l1Seg1, 1.7, 9, 3),
      ...pointsAlong(l1Seg2, 1.7, 3, 3),
      ...pointsAlong(l1Seg3, 1.7, 3, 4),
    ],
  };
};

export const chapter1: LevelData[] = [buildL1()];
