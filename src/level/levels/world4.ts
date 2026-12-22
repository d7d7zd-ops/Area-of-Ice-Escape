import { TileType, type Vec2 } from '../types';
import { Course, type LevelDef, bumper, crystalAt, laser, loopSaw, ring, spike, vsaw } from './course';
import { sweepBeam } from './world2';
import { ferry, spikeWave } from './world3';

const E = 0;
const W = Math.PI;
const V_ICE = 5.2;
const V_NITRO = 7.4;

const eastTurn = (x: number, y: number): Vec2[] => [
  { x, y }, { x: x + 5, y: y + 1.5 }, { x: x + 7, y: y + 6 }, { x: x + 5, y: y + 11 }, { x: x - 2, y: y + 14 },
];
const westTurn = (x: number, y: number): Vec2[] => [
  { x, y }, { x: x - 4.5, y: y + 2.5 }, { x: x - 6, y: y + 7 }, { x: x - 4.5, y: y + 11.5 }, { x: x + 4, y: y + 14 },
];
const points = (p: Vec2[]): [number, number][] => p.map((q) => [q.x, q.y]);

/** Snow rest stop across a horizontal lane: stand still and read what's ahead. */
const rest = (c: Course, x: number, y: number): void => {
  c.rect(x - 1, Math.floor(y) - 1, x, Math.floor(y) + 1, TileType.Snow);
  c.go({ to: { x, y }, stop: true });
};

// ---------------------------------------------------------------------------
// 4-3 Prism Path — light through a prism: a green-wave hall of twin beams, a bending path with
// bumpers and blooms, then two round prisms whose rainbow arms you thread.
// ---------------------------------------------------------------------------
export const prismPath = (): LevelDef => {
  const c = new Course({ id: 403, chapter: 3, name: 'Prism Path', theme: 'rainbow', unlockHop: true, parTime: 48, width: 72, height: 50 });
  const w = 3.2;
  // Row 1: twin-arm beams on the beat.
  c.pad(4, 8, E).lane([{ x: 4, y: 8.5 }, { x: 56, y: 8.5 }, ...eastTurn(58, 8.5).slice(1)], w);
  [17, 26, 35, 44].forEach((x, i) => c.add(sweepBeam(x, 8.5, i % 2 ? 4 : -4, 6, 1.5, x - 4, V_ICE, 2)));
  // Row 2 (west): bends with a bloom on every other apex.
  c.pad(56, 22, W).lane(
    [{ x: 56, y: 22.5 }, { x: 48, y: 20.5 }, { x: 40, y: 24.5 }, { x: 32, y: 20.5 }, { x: 24, y: 24.5 }, { x: 16, y: 22.5 }, ...westTurn(10, 22.5)],
    3.6,
  );
  c.add(spike(48, 19.6, 2.2, 0.7, 0), spike(40, 25.4, 2.2, 0.7, 0.33), spike(32, 19.6, 2.2, 0.7, 0.66), spike(24, 25.4, 2.2, 0.7, 0.1));
  // Row 3: two round prisms.
  c.pad(14, 39, E).lane([{ x: 14, y: 39.5 }, { x: 20, y: 39.5 }], w);
  const prism = (cx: number, dir: 1 | -1, phase: number): void => {
    c.b.disk(cx, 39.5, 7, TileType.Ice);
    c.add(laser(cx, 39.5, 5.6, 2, 0.7 * dir, phase));
    c.add(crystalAt(cx, 39.5 + 4.6 * dir));
    c.go(...ring(cx, 39.5, 4.6, W, dir > 0 ? 0 : Math.PI * 2, 12).map((to) => ({ to, r: 1.1 })));
    c.go({ to: { x: cx + 7.5, y: 39.5 }, r: 1.2 });
  };
  prism(27, 1, 0.4);
  c.lane([{ x: 33, y: 39.5 }, { x: 40, y: 39.5 }], w);
  rest(c, 39, 39.5);
  prism(47, -1, 1.9);
  c.lane([{ x: 53, y: 39.5 }, { x: 64, y: 39.5 }], w);
  c.finish(64, 38, 67, 41);
  c.star(22, 9.8).star(32, 18.9).star(47, 39.5);
  return c.build();
};

// ---------------------------------------------------------------------------
// 4-7 Mirror Maze — the whole maze is mirrored: left is right. Snow mats let you collect your
// thoughts before each saw, each room and each beam.
// ---------------------------------------------------------------------------
export const mirrorMaze = (): LevelDef => {
  const c = new Course({ id: 407, chapter: 3, name: 'Mirror Maze', theme: 'rainbow', unlockHop: true, parTime: 47, width: 72, height: 50 });
  const w = 3.6;
  // Row 1: two shuttle saws, each with a mat before it.
  c.pad(4, 8, E).lane([{ x: 4, y: 8.5 }, { x: 16, y: 8.5 }], w);
  rest(c, 16, 8.5);
  c.lane([{ x: 16, y: 8.5 }, { x: 34, y: 8.5 }], w);
  rest(c, 34, 8.5);
  c.lane([{ x: 34, y: 8.5 }, { x: 56, y: 8.5 }, ...eastTurn(58, 8.5).slice(1)], w);
  c.paint([{ x: 18, y: 8.5 }, { x: 31, y: 8.5 }], 4.2, TileType.CurseIce);
  c.paint([{ x: 36, y: 8.5 }, { x: 52, y: 8.5 }], 4.2, TileType.CurseIce);
  c.add(vsaw(24, 6.7, 10.3, 1.8, 0), vsaw(42, 6.7, 10.3, 2.0, 0.25), vsaw(48, 6.7, 10.3, 2.0, 0.75));
  // Row 2 (west): two mirrored rooms, each with an orbiting saw.
  c.pad(56, 22, W).lane([{ x: 56, y: 22.5 }, { x: 51, y: 22.5 }], w);
  const room = (cx: number, side: 1 | -1, speed: number): void => {
    c.b.disk(cx, 22.5, 5.5, TileType.CurseIce);
    c.add(loopSaw(points(ring(cx, 22.5, 1.6, 0, Math.PI * 2, 8).slice(0, 8)), speed));
    c.go({ to: { x: cx + 4, y: 22.5 + side * 1.5 } }, { to: { x: cx, y: 22.5 + side * 3.8 } }, { to: { x: cx - 4, y: 22.5 + side * 1.5 } });
    c.go({ to: { x: cx - 6.5, y: 22.5 }, r: 1.0 });
  };
  room(43, 1, 2.4);
  c.lane([{ x: 38, y: 22.5 }, { x: 29, y: 22.5 }], w, TileType.Ice, { route: false });
  rest(c, 33, 22.5);
  room(23, -1, 2.8);
  c.lane([{ x: 18, y: 22.5 }, { x: 14, y: 22.5 }, ...westTurn(10, 22.5)], w);
  // Row 3: beams over mirrored ice.
  c.pad(14, 36, E).lane([{ x: 14, y: 36.5 }, { x: 62, y: 36.5 }], w);
  c.paint([{ x: 20, y: 36.5 }, { x: 56, y: 36.5 }], 4.2, TileType.CurseIce);
  [26, 37, 48].forEach((x, i) => c.add(sweepBeam(x, 36.5, i % 2 ? -4.2 : 4.2, 6.2, 1.4, x - 14, V_ICE)));
  c.finish(62, 35, 65, 38);
  c.star(24, 6.8).star(23, 27).star(42, 37.8);
  return c.build();
};

// ---------------------------------------------------------------------------
// 4-11 Sherbet Slide — the melting avalanche: fizzy blue sherbet, grape ice that turns you
// around, and crystal blinks, with the slush wall always at your back.
// ---------------------------------------------------------------------------
export const sherbetSlide = (): LevelDef => {
  const c = new Course({ id: 411, chapter: 3, name: 'Sherbet Slide', theme: 'rainbow', unlockHop: true, parTime: 42, width: 76, height: 46 });
  const w = 3.4;
  // S1: nitro with two well-spaced gaps and bumpers lining the run.
  c.pad(4, 8, E);
  c.lane([{ x: 4, y: 8.5 }, { x: 58, y: 8.5 }], w);
  c.paint([{ x: 8, y: 8.5 }, { x: 52, y: 8.5 }], 4, TileType.NitroIce);
  c.gap(22, 8.5, 1, 0).gap(46, 8.5, 1, 0);
  c.add(bumper(34, 6.8, 0.45), bumper(34, 10.2, 0.45));
  c.lane([{ x: 58, y: 8.5 }, ...eastTurn(62, 8.5)], w);
  c.add({ type: 'avalanche', startPos: { x: -2, y: 8.5 }, direction: { x: 1, y: 0 }, speed: 4.8, triggerCheckpointId: 0, width: 9 });
  // S2 (west): grape chicanes, then a crystal double blink.
  c.pad(60, 22, W);
  c.lane([{ x: 60, y: 22.5 }, { x: 52, y: 22.5 }, { x: 46, y: 20.5 }, { x: 39, y: 24.5 }, { x: 32, y: 22.5 }, { x: 10, y: 22.5 }, ...westTurn(8, 22.5)], w);
  c.paint([{ x: 52, y: 22.5 }, { x: 46, y: 20.5 }, { x: 39, y: 24.5 }, { x: 32, y: 22.5 }], 4, TileType.CurseIce);
  c.rect(20, 20, 22, 25, TileType.Void);
  c.add(crystalAt(20.4, 22.5));
  c.add({ type: 'avalanche', startPos: { x: 70, y: 22.5 }, direction: { x: -1, y: 0 }, speed: 4.3, triggerCheckpointId: 1, width: 9 });
  // S3: blooms, a blink and a fizzy sprint home.
  c.pad(12, 36, E);
  c.lane([{ x: 12, y: 36.5 }, { x: 68, y: 36.5 }], w);
  spikeWave(c, 20, 36.5, 1, 5, 12, 2.0);
  c.gap(34, 36.5, 1, 0);
  c.paint([{ x: 38, y: 36.5 }, { x: 64, y: 36.5 }], 4, TileType.NitroIce);
  c.rect(57, 34, 59, 39, TileType.Void);
  c.add(crystalAt(58.6, 36.5));
  c.add({ type: 'avalanche', startPos: { x: 3, y: 36.5 }, direction: { x: 1, y: 0 }, speed: 4.6, triggerCheckpointId: 2, width: 9 });
  c.finish(68, 35, 71, 38);
  c.star(34, 8.5).star(39, 26).star(44, 37.8);
  return c.build();
};

// ---------------------------------------------------------------------------
// 4-15 Home Sweet Home — one last trip through everything: a cloud ferry (the Wilds), the
// candy beam hall (the Peaks), the mirrored garden (the Glade), and a final dash up the
// rainbow with the storm behind, through two doors to the warm window.
// ---------------------------------------------------------------------------
export const homeSweetHome = (): LevelDef => {
  const c = new Course({ id: 415, chapter: 3, name: 'Home Sweet Home', theme: 'rainbow', unlockHop: true, parTime: 72, width: 76, height: 64 });
  const w = 3.2;
  // S1: saws, then the cloud ferry.
  c.pad(4, 8, E).lane([{ x: 4, y: 8.5 }, { x: 24, y: 8.5 }], w);
  c.add(vsaw(13, 6.9, 10.1, 2.0, 0));
  rest(c, 24, 8.5);
  c.lane([{ x: 24, y: 8.5 }, { x: 28, y: 8.5 }], w);
  const p = ferry(c, 0, { x: 30, y: 8.5 }, 1, 0, 14, 3.2);
  c.lane([p, { x: 60, y: 8.5 }, ...eastTurn(62, 8.5)], w);
  // S2 (west): the candy beam hall, key one along the way.
  c.pad(60, 22, W).lane([{ x: 60, y: 22.5 }, { x: 14, y: 22.5 }, ...westTurn(10, 22.5)], w);
  c.paint([{ x: 56, y: 22.5 }, { x: 20, y: 22.5 }], 3.8, TileType.NitroIce);
  [50, 40, 30].forEach((x, i) => c.add(sweepBeam(x, 22.5, i % 2 ? -4 : 4, 6, 1.6, 60 - x, V_NITRO)));
  c.add({ type: 'key', id: 'k1', pos: { x: 24, y: 22.5 } });
  // S3: the mirrored garden — two loop saws and blooms on grape ice, key two.
  c.pad(14, 36, E).lane([{ x: 14, y: 36.5 }, { x: 22, y: 36.5 }], w);
  c.b.disk(29, 36.5, 7, TileType.CurseIce);
  c.add(loopSaw(points(ring(29, 36.5, 2.2, 0, Math.PI * 2, 10).slice(0, 10)), 2.4, 0));
  c.go(...ring(29, 36.5, 5, W, Math.PI * 2, 10).map((to) => ({ to, r: 1.1 })));
  c.go({ to: { x: 37, y: 36.5 }, r: 1.1 });
  c.lane([{ x: 35, y: 36.5 }, { x: 64, y: 36.5 }, ...eastTurn(66, 36.5)], w);
  c.gap(40, 36.5, 1, 0);
  spikeWave(c, 45, 36.5, 1, 6, 14);
  c.add({ type: 'key', id: 'k2', pos: { x: 58, y: 36.5 } });
  // S4 (west): the storm. Blink, blink, and in through both doors.
  c.pad(64, 50, W).lane([{ x: 64, y: 50.5 }, { x: 8, y: 50.5 }], w);
  c.paint([{ x: 58, y: 50.5 }, { x: 48, y: 50.5 }], 3.8, TileType.NitroIce);
  c.gap(44, 50.5, -1, 0);
  c.paint([{ x: 40, y: 50.5 }, { x: 30, y: 50.5 }], 3.8, TileType.CrackedIce);
  c.rect(23, 48, 25, 53, TileType.Void);
  c.add(crystalAt(23.4, 50.5));
  c.add({ type: 'avalanche', startPos: { x: 73, y: 50.5 }, direction: { x: -1, y: 0 }, speed: 4.3, triggerCheckpointId: 3, width: 9 });
  c.add({ type: 'gate', keyId: 'k1', from: { x: 18, y: 48.5 }, to: { x: 18, y: 52.5 } });
  c.add({ type: 'gate', keyId: 'k2', from: { x: 15, y: 48.5 }, to: { x: 15, y: 52.5 } });
  c.finish(8, 49, 11, 52);
  c.star(37, 6.6).star(29, 30.6).star(23.4, 49);
  return c.build();
};

export const world4Hand = { prismPath, mirrorMaze, sherbetSlide, homeSweetHome };
