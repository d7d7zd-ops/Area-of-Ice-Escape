import { TileType, type Vec2 } from '../types';
import { Course, type LevelDef, bumper, crystalAt, laser, loopSaw, ring, spike, vsaw } from './course';
import { sweepBeam } from './world2';
import { ferry, spikeWave } from './world3';

const E = 0;
const S = Math.PI / 2;
const N = -Math.PI / 2;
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

// ---------------------------------------------------------------------------
// 4-5 Lollipop Lane — round candies on sticks. The next stick is a rainbow bridge: swing past the
// matching gem inside the candy, and mind the swirl.
// ---------------------------------------------------------------------------
export const lollipopLane = (): LevelDef => {
  const c = new Course({ id: 405, chapter: 3, name: 'Lollipop Lane', theme: 'rainbow', unlockHop: true, parTime: 42, width: 68, height: 48 });
  const w = 3.2;
  /** Candy at (x, y): the gem that opens the way on lies on side `good` (unit vector), the other opposite. */
  const candy = (x: number, y: number, open: 0 | 1, gx: number, gy: number, swirl: number): void => {
    c.b.disk(x, y, 6, TileType.Ice);
    c.add({ type: 'prism', color: open, pos: { x: x + gx * 4, y: y + gy * 4 } }, { type: 'prism', color: (1 - open) as 0 | 1, pos: { x: x - gx * 4, y: y - gy * 4 } });
    if (swirl) c.add(loopSaw(points(ring(x, y, 2, 0, Math.sign(swirl) * Math.PI * 2, 10).slice(0, 10)), Math.abs(swirl)));
  };
  // 1) An easy one.
  c.pad(4, 11, E).lane([{ x: 4, y: 11.5 }, { x: 12, y: 11.5 }], w);
  candy(18, 11.5, 1, 0, -1, 0);
  c.via([14.5, 9.2], [18, 7.6, 0.6], [22, 9.6], [25, 11.5]);
  c.add({ type: 'bridge', color: 1, from: { x: 23, y: 10 }, to: { x: 31, y: 13 } });
  c.lane([{ x: 31, y: 11.5 }, { x: 37, y: 11.5 }], w);
  // 2) With a swirl, and the stick points down.
  c.pad(38, 11, E).lane([{ x: 38, y: 11.5 }, { x: 47, y: 11.5 }], w);
  candy(52, 11.5, 0, 1, 0, 2.6);
  c.via([48.6, 9], [52, 7.4], [56, 11.2, 0.6], [54.4, 15], [52.2, 18]);
  c.add({ type: 'bridge', color: 0, from: { x: 50.5, y: 16.5 }, to: { x: 53.5, y: 25 } });
  c.lane([{ x: 52, y: 25 }, { x: 52, y: 32 }], w);
  // 3) Two candies in a row, turning against each other.
  c.pad(52, 33, W).lane([{ x: 52, y: 33.5 }, { x: 45, y: 33.5 }], w);
  candy(40, 33.5, 1, 0, 1, 2.8);
  c.via([43.4, 36], [40, 37.6, 0.6], [36, 35.6], [33, 33.5]);
  c.add({ type: 'bridge', color: 1, from: { x: 26, y: 32 }, to: { x: 35, y: 35 } });
  candy(21, 33.5, 0, 0, -1, -2.8);
  c.via([25, 32], [21, 29.4, 0.6], [17, 31.4], [14, 33.5]);
  c.add({ type: 'bridge', color: 0, from: { x: 8, y: 32 }, to: { x: 16, y: 35 } });
  c.lane([{ x: 8, y: 33.5 }, { x: 5, y: 33.5 }], w);
  c.finish(2, 32, 5, 35);
  c.star(18, 16.7).star(48.5, 15).star(21, 38.7);
  return c.build();
};

// ---------------------------------------------------------------------------
// 4-8 Gumdrop Drops — meet the beat: two colours of ice that open in turns. First a straight
// run, then drop to drop, then round the corner without missing one.
// ---------------------------------------------------------------------------
export const gumdropDrops = (): LevelDef => {
  const c = new Course({ id: 408, chapter: 3, name: 'Gumdrop Drops', theme: 'rainbow', unlockHop: true, parTime: 40, width: 62, height: 48 });
  const w = 3.4;
  const T = 3;
  const drop = (x: number, y: number): void => {
    c.b.disk(x, y, 2.6, TileType.Snow);
    c.go({ to: { x, y }, stop: true });
  };
  // 1) Three in a row, then a rest.
  c.pad(4, 8, E).lane([{ x: 4, y: 8.5 }, { x: 10, y: 8.5 }], w);
  rest(c, 11, 8.5);
  c.beat(0, [{ x: 13, y: 8.5 }, { x: 19, y: 8.5 }], T).beat(1, [{ x: 20.6, y: 8.5 }, { x: 27, y: 8.5 }], T).beat(0, [{ x: 28.6, y: 8.5 }, { x: 35, y: 8.5 }], T);
  c.lane([{ x: 35.5, y: 8.5 }, { x: 46, y: 8.5 }], w);
  c.pad(47, 8, S);
  // 2) Drop to drop: every gumdrop is a place to turn and to listen.
  c.lane([{ x: 47, y: 9 }, { x: 47, y: 13 }], w);
  c.beat(0, [{ x: 47, y: 14 }, { x: 47, y: 19 }], T);
  drop(47, 22);
  c.beat(1, [{ x: 44, y: 22.5 }, { x: 37, y: 23.5 }], T);
  drop(34, 24);
  c.beat(0, [{ x: 31, y: 23.5 }, { x: 24, y: 22.5 }], T);
  drop(21, 22);
  c.beat(1, [{ x: 18, y: 22.2 }, { x: 13, y: 22.4 }], T);
  c.lane([{ x: 13, y: 22.5 }, { x: 9, y: 22.5 }], w);
  // 3) Down and round. The straight line home is a leap over the corner.
  c.pad(8, 22, S);
  c.lane([{ x: 8, y: 23 }, { x: 8, y: 26 }], w);
  c.beat(0, [{ x: 8, y: 27 }, { x: 8, y: 33 }], T);
  c.beat(1, [{ x: 8.2, y: 34.4 }, { x: 9.6, y: 38 }, { x: 13.5, y: 40 }], T);
  c.beat(0, [{ x: 15, y: 40.2 }, { x: 21.5, y: 40 }], T);
  c.beat(1, [{ x: 23, y: 39.8 }, { x: 29.5, y: 38.5 }], T);
  c.lane([{ x: 31, y: 38.4 }, { x: 46, y: 38.5 }], w);
  c.gap(38, 38.4, 1, 0);
  c.finish(46, 37, 49, 40);
  c.star(24, 9.6).star(34, 26).star(9.2, 38.4);
  return c.build();
};

// ---------------------------------------------------------------------------
// 4-10 Dream Pulse — two lanes side by side that breathe in turns. Change lanes on every beat.
// ---------------------------------------------------------------------------
export const dreamPulse = (): LevelDef => {
  const c = new Course({ id: 410, chapter: 3, name: 'Dream Pulse', theme: 'rainbow', unlockHop: true, parTime: 38, width: 66, height: 46 });
  const w = 3.6;
  const T = 2.8;
  /** Twin lanes from x0 to x1 (either way); starts on the upper one. */
  const twins = (x0: number, x1: number, y: number): void => {
    c.beat(0, [{ x: x0, y: y - 1.35 }, { x: x1, y: y - 1.35 }], T, 2.7, false);
    c.beat(1, [{ x: x0, y: y + 1.35 }, { x: x1, y: y + 1.35 }], T, 2.7, false);
    const dir = Math.sign(x1 - x0);
    const half = (T / 2) * V_ICE * 0.985;
    let k = 0;
    for (let d = half * 0.5; d < Math.abs(x1 - x0); d += half, k++) {
      const yy = y + (k % 2 ? 1.05 : -1.05);
      c.via([x0 + dir * (d - 1.6), yy, 0.8], [x0 + dir * (d + 1.4), yy, 0.8]);
    }
    c.via([x1 + dir * 3, y]);
  };
  // 1) Twins across the clouds.
  c.pad(4, 8, E).lane([{ x: 4, y: 8.5 }, { x: 10, y: 8.5 }], w);
  rest(c, 11, 8.5);
  twins(13, 40, 8.5);
  c.lane([{ x: 41, y: 8.5 }, { x: 48, y: 8.5 }, ...eastTurn(48, 8.5).slice(1)], w);
  // 2) Zigzag: one step, one beat.
  c.pad(46, 22, W).lane([{ x: 46, y: 22.5 }, { x: 42, y: 22.5 }], w);
  rest(c, 41, 22.5);
  const z: Vec2[] = [{ x: 38, y: 22.5 }, { x: 32, y: 20 }, { x: 25.8, y: 23.4 }, { x: 19.6, y: 20 }, { x: 13.4, y: 23 }];
  for (let i = 1; i < z.length; i++) c.beat((i % 2 ? 0 : 1) as 0 | 1, [z[i - 1]!, z[i]!], T, 3.0);
  c.lane([{ x: 13, y: 22.8 }, { x: 8, y: 23.5 }, { x: 6, y: 28 }, { x: 8, y: 34 }, { x: 13, y: 36.5 }], w);
  // 3) Longer twins with blooms between them, and one last hop.
  c.pad(14, 36, E).lane([{ x: 14, y: 36.5 }, { x: 18, y: 36.5 }], w);
  rest(c, 19, 36.5);
  twins(21, 48, 36.5);
  c.lane([{ x: 49, y: 36.5 }, { x: 60, y: 36.5 }], w);
  c.gap(54, 36.5, 1, 0);
  c.finish(60, 35, 63, 38);
  c.star(26.5, 10.9).star(25.8, 25).star(34.5, 34.1);
  return c.build();
};

// ---------------------------------------------------------------------------
// 4-12 Kaleidoscope — a great wheel of coloured petals that opens and closes on the beat. Ride
// the rim, turn in at the spoke, and follow the inner wheel to its heart.
// ---------------------------------------------------------------------------
export const kaleidoscope = (): LevelDef => {
  const cx = 28;
  const cy = 28;
  const c = new Course({ id: 412, chapter: 3, name: 'Kaleidoscope', theme: 'rainbow', unlockHop: true, parTime: 48, width: 56, height: 56 });
  const T = 2.7;
  const R = 17;
  const Q = Math.PI / 2;
  const P = (a: number, r: number): Vec2 => ({ x: +(cx + Math.cos(a) * r).toFixed(2), y: +(cy + Math.sin(a) * r).toFixed(2) });
  /** `n` petals along an arc, taking turns; returns the group after the last. */
  const petals = (r: number, a0: number, a1: number, n: number, first: 0 | 1, route = true): void => {
    const step = (a1 - a0) / n;
    const trim = (Math.sign(step) * 0.75) / r;
    for (let i = 0; i < n; i++) c.beat(((first + i) % 2) as 0 | 1, ring(cx, cy, r, a0 + i * step + trim, a0 + (i + 1) * step - trim, 6), T, 3.2, route);
  };
  const lead = 2.6 / R; // half a pad plus a little
  const sill = (a: number, r: number, dir: 1 | -1): void => void c.lane(ring(cx, cy, r, a + (dir * 1.6) / r, a + (dir * 4.4) / r, 3), 3.2);
  // 1) Quarter by quarter round the rim.
  c.pad(cx, cy - R, E);
  sill(-Q, R, 1);
  petals(R, -Q + 4 / R, -lead, 3, 0);
  c.pad(cx + R, cy, S);
  sill(0, R, 1);
  petals(R, 4 / R, Q - lead, 3, 0);
  c.pad(cx, cy + R, W);
  sill(Q, R, 1);
  petals(R, Q + 4 / R, Math.PI - lead, 3, 0);
  // 2) In along the spoke, and on round the inner wheel.
  c.pad(cx - R, cy, E);
  c.lane([{ x: cx - R + 1, y: cy }, { x: cx - 8.4, y: cy }], 3.2);
  const r2 = 8;
  c.b.disk(cx - r2, cy, 2.3, TileType.Snow);
  c.go({ to: { x: cx - r2, y: cy }, stop: true });
  petals(r2, Math.PI + 2.6 / r2, Math.PI * 2.5 - 2.2 / r2, 5, 0);
  c.b.disk(cx, cy + r2, 2.3, TileType.Ice);
  c.via([cx + 0.4, cy + r2 - 0.6]);
  c.beat(1, [{ x: cx, y: cy + 5 }, { x: cx, y: cy + 3 }], T);
  c.b.disk(cx, cy, 2.6, TileType.Ice);
  c.finish(cx - 2, cy - 2, cx + 1, cy + 1);
  // The rest of the pattern: petals all round, and the quarter you never ride.
  petals(R, Math.PI + lead, Q * 3 - 4 / R, 3, 1, false);
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * Math.PI * 2;
    c.beat((i % 2) as 0 | 1, [P(a, R + 4.3), P(a, R + 7)], T, 2, false);
    c.beat(((i + 1) % 2) as 0 | 1, [P(a, 11.6), P(a, 13)], T, 1.7, false);
  }
  for (const [a, r] of [[-Q / 2, R + 1.2], [Q / 2, R - 1.2], [-Q / 2, r2 + 1.1]] as const) {
    const p = P(a, r);
    c.star(p.x, p.y);
  }
  return c.build();
};

// ---------------------------------------------------------------------------
// 4-13 Lullaby Loop — a figure of eight inside a music box whose pins pop up in rhythm. The far
// loop turns to grape ice, and the way out only opens when you have been all the way round.
// ---------------------------------------------------------------------------
export const lullabyLoop = (): LevelDef => {
  const c = new Course({ id: 413, chapter: 3, name: 'Lullaby Loop', theme: 'rainbow', unlockHop: true, parTime: 38, width: 58, height: 42 });
  const R = 11;
  const y = 19;
  const L = 16;
  const Q = Math.PI / 2;
  const right = L + 2 * R;
  const w = 3.4;
  // Left loop, over the top.
  c.pad(L - R, y, N);
  c.lane(ring(L, y, R, Math.PI, Math.PI * 2, 14), w);
  c.rect(L + R - 2, y - 2, L + R + 1, y + 1, TileType.Snow);
  c.go({ to: { x: L + R, y }, stop: true });
  // Right loop, anticlockwise from the crossing: first half plain, second half purple.
  c.lane(ring(right, y, R, Math.PI, 0, 14), w);
  c.pad(right + R, y, N);
  c.lane(ring(right, y, R, 0, -Math.PI, 14), w);
  c.paint(ring(right, y, R, -0.5, -Math.PI + 0.55, 12), 4.2, TileType.CurseIce);
  c.add({ type: 'key', id: 'tune', pos: { x: right, y: y - R } });
  // Back through the crossing, under the left loop and out.
  c.go({ to: { x: L + R, y }, stop: true });
  c.lane([...ring(L, y, R, 0, Q, 8), { x: L - 5, y: y + R + 1 }, { x: 5, y: y + R + 2 }], w);
  c.gap(L + 1, y + R, -1, 0);
  const g = 0.75;
  c.add({ type: 'gate', keyId: 'tune', from: { x: +(L + Math.cos(g) * (R - 2.2)).toFixed(2), y: +(y + Math.sin(g) * (R - 2.2)).toFixed(2) }, to: { x: +(L + Math.cos(g) * (R + 2.2)).toFixed(2), y: +(y + Math.sin(g) * (R + 2.2)).toFixed(2) } });
  // The pins of the music box: single notes over the left loop, chords under the right one.
  const note = (x: number, a: number, off: number, cyc: number, ph: number): void =>
    void c.add(spike(+(x + Math.cos(a) * (R + off)).toFixed(2), +(y + Math.sin(a) * (R + off)).toFixed(2), cyc, 0.7, ph, 0.7));
  for (let i = 0; i < 8; i++) note(L, Math.PI + 0.42 + i * 0.3, i % 2 ? 0.75 : -0.75, 2.4, i * 0.21);
  for (let i = 0; i < 9; i++) for (const off of [-0.6, 0.6]) note(right, Math.PI - 0.5 - i * 0.24, off, 2.2, -(i * 0.24 * R) / V_ICE / 2.2);
  c.finish(2, y + R, 5, y + R + 3);
  c.star(L, y - R - 1.1).star(right, y + R + 1.1).star(right + 7.8, y - 7.8);
  return c.build();
};

export const world4Hand = { prismPath, mirrorMaze, sherbetSlide, homeSweetHome, lollipopLane, gumdropDrops, dreamPulse, kaleidoscope, lullabyLoop };
