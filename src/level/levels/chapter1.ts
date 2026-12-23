import { TileType } from '../types';
import { along } from '../Bot';
import { Course, type LevelDef, crystalAt, hsaw, loopSaw, ring, spike, vsaw } from './course';

const E = 0;
const S = Math.PI / 2;
const W = Math.PI;

// ---------------------------------------------------------------------------
// L1 — First Slide: wide S-bends + a gentle 90° turn, over in twenty seconds. Guide coins teach
// the outside-apex-outside line without a word of text.
// ---------------------------------------------------------------------------
const l1 = (): LevelDef => {
  const c = new Course({ id: 1, chapter: 1, name: 'First Slide', theme: 'glacier', unlockHop: false, parTime: 22, width: 72, height: 36 });
  const w = 3.6;
  const s1 = [{ x: 6, y: 8 }, { x: 14, y: 8 }, { x: 20, y: 12 }, { x: 25, y: 17 }, { x: 31, y: 19 }, { x: 38, y: 17 }, { x: 43, y: 12 }, { x: 48, y: 10 }, { x: 53, y: 10 }];
  const s2 = [{ x: 57, y: 10 }, { x: 62, y: 10 }, { x: 65.6, y: 12.4 }, { x: 66.5, y: 17 }, { x: 65.5, y: 23 }, { x: 61, y: 27.5 }, { x: 54, y: 28.5 }, { x: 46, y: 28.5 }];
  c.pad(4, 8, E).lane(s1, w).guide(s1, w);
  c.pad(55, 10, E).lane(s2, w).guide(s2, w);
  c.finish(43, 26, 46, 30);
  c.star(22, 15).star(41, 13.2).star(66.5, 17);
  return c.build();
};

// ---------------------------------------------------------------------------
// L2 — Sawblade Alley: three saw groups. Counter-phased crossers, two lane-sweepers that force
// a weave from the low band to the high band, and a staggered trio.
// ---------------------------------------------------------------------------
const l2 = (): LevelDef => {
  const c = new Course({ id: 2, chapter: 1, name: 'Sawblade Alley', theme: 'glacier', unlockHop: false, parTime: 32, width: 58, height: 42 });
  const w = 3.0;
  c.pad(4, 8, E);
  c.b.corridor([{ x: 4, y: 8.5 }, { x: 44, y: 8.5 }], w, TileType.Ice, TileType.Void);
  c.via([12, 9.3], [15.5, 9.5], [17.8, 8.5], [20, 7.5], [22.3, 8.5], [24.5, 9.5], [28, 8.8]);
  c.lane([{ x: 30, y: 8.5 }, { x: 44, y: 8.5 }, { x: 49, y: 10 }, { x: 51, y: 14.5 }, { x: 49, y: 19.5 }, { x: 40, y: 22.5 }], w);
  // Half-lane crossers: weave low / high / low.
  c.add(vsaw(15.5, 7.45, 8.45, 1.4, 0), vsaw(20, 8.55, 9.55, 1.4, 0.5), vsaw(24.5, 7.45, 8.45, 1.4, 0));
  c.pad(40, 22, W);
  // Saw A sweeps the high band, saw B the low band: ride low past A, then high past B.
  c.b.corridor([{ x: 40, y: 22.5 }, { x: 10, y: 22.5 }], w, TileType.Ice, TileType.Void);
  c.add(hsaw(21.9, 33, 25, 2.6, 0), hsaw(23.1, 23, 15, 2.6, 0.5));
  c.via([36, 23.2], [33, 23.3], [25.5, 23.3], [23.5, 22.4], [21, 21.8], [16, 21.8], [12, 22.2]);
  c.lane([{ x: 10, y: 22.5 }, { x: 5.5, y: 25 }, { x: 4, y: 29.5 }, { x: 5.5, y: 34 }, { x: 14, y: 36.5 }], w);
  c.pad(14, 36, E);
  // Staggered trio, phased to the skater's travel time: one rhythm threads all three.
  c.b.corridor([{ x: 14, y: 36.5 }, { x: 50, y: 36.5 }], w, TileType.Ice, TileType.Void);
  const lag = 5 / 5.2 / 2; // travel time between saws / saw period
  c.add(vsaw(24.5, 35.4, 37.6, 2.2, 0), vsaw(29.5, 35.4, 37.6, 2.2, -lag), vsaw(34.5, 35.4, 37.6, 2.2, -2 * lag));
  c.via([19, 37], [22, 37.3], [37, 37.3], [44, 36.5], [49, 36.5]);
  c.finish(50, 35, 53, 37);
  c.star(17, 9.4).star(29, 21.4).star(32, 35.5);
  return c.build();
};

// ---------------------------------------------------------------------------
// L3 — Key Loop: a plaza with a saw circling its centre — arc 270° to the key and drift back out
// through the gate; then a ring track with an inner orbiting saw and a second gate. A floe in the
// middle of the ring lets a good hopper go straight for the key.
// ---------------------------------------------------------------------------
const l3 = (): LevelDef => {
  const c = new Course({ id: 3, chapter: 1, name: 'Key Loop', theme: 'glacier', unlockHop: true, parTime: 36, width: 66, height: 40 });
  const w = 2.6;
  // Segment 1: entry lane + plaza.
  c.pad(4, 20, E).lane([{ x: 6, y: 20.5 }, { x: 19, y: 20.5 }], w);
  c.rect(19, 13, 34, 27, TileType.Ice);
  c.add(loopSaw([[25, 18], [29, 18], [29, 22], [25, 22]], 2.6));
  c.add({ type: 'key', id: 'a', pos: { x: 32.3, y: 18 } });
  c.add({ type: 'gate', keyId: 'a', from: { x: 25.8, y: 12.6 }, to: { x: 29.2, y: 12.6 } });
  c.via([21, 21.5], [23.5, 24.6], [28, 25.2], [31.6, 23], [32.3, 18.5], [31, 15.2], [28.6, 13.2], [27.5, 11]);
  c.lane([{ x: 27.5, y: 13 }, { x: 27.5, y: 8.5 }, { x: 30.5, y: 5.5 }, { x: 36, y: 5.5 }], w);
  c.pad(38, 5, E);
  // Segment 2: ring track, inner orbiting saw, key at the bottom, gate on the west exit.
  c.lane([{ x: 40, y: 5.5 }, { x: 48, y: 6 }, { x: 53, y: 9.5 }, { x: 56, y: 15 }], w);
  const ringPts = ring(56, 22, 7, -Math.PI / 2, (Math.PI * 3) / 2, 32);
  c.b.corridor(ringPts, w, TileType.Ice, TileType.Void);
  c.add(loopSaw(ring(56, 22, 5.2, Math.PI * 1.5, -Math.PI / 2, 12).slice(0, 12).map((p) => [p.x, p.y] as [number, number]), 3.0));
  c.add({ type: 'key', id: 'b', pos: { x: 56, y: 29.3 } });
  c.b.disk(56, 22, 4.2, TileType.Ice);
  c.add(crystalAt(56, 24.4));
  const round = (from: number): void => void c.go(...ring(56, 22, 7.2, from, Math.PI, 18).slice(1).map((to) => ({ to, r: 1.1 })));
  c.fork(
    () => round(-Math.PI / 2),
    () => {
      c.via([56, 19.5], [56, 25], [56, 29, 0.7]);
      round(Math.PI * 0.6);
    },
  );
  c.lane([{ x: 49, y: 22.5 }, { x: 43, y: 22.5 }], w);
  c.add({ type: 'gate', keyId: 'b', from: { x: 46, y: 21 }, to: { x: 46, y: 24 } });
  c.pad(41, 22, S);
  // Segment 3: down and back west through two orbiting saws.
  c.lane([{ x: 41, y: 24 }, { x: 41, y: 29 }, { x: 37.5, y: 33.5 }, { x: 32, y: 34.5 }, { x: 10, y: 34.5 }], w);
  c.add(loopSaw(ring(26, 34.5, 1.3, 0, Math.PI * 2, 8).slice(0, 8).map((p) => [p.x, p.y] as [number, number]), 2.4));
  c.add(loopSaw(ring(17, 34.5, 1.3, 0, Math.PI * 2, 8).slice(0, 8).map((p) => [p.x, p.y] as [number, number]), 2.4, 0.5));
  c.gap(21, 34.5, -1, 0);
  c.finish(6, 32, 9, 36);
  c.star(20.5, 26).star(62.2, 22).star(30, 33.6);
  return c.build();
};

/**
 * A travelling wave of spike rows along a straight run: row k lags row 0 by the skater's travel
 * time, so riding right behind the retracting row is always safe.
 */
const spikeWave = (
  c: Course,
  from: { x: number; y: number },
  dir: { x: number; y: number },
  rows: number,
  spacing: number,
  laneOffsets: number[],
  cycle: number,
  active: number,
  telegraph: number,
  phase0 = 0,
): void => {
  const lag = spacing / 5.2 / cycle;
  for (let k = 0; k < rows; k++) {
    const cx = from.x + dir.x * spacing * k;
    const cy = from.y + dir.y * spacing * k;
    for (const o of laneOffsets) c.add(spike(+(cx - dir.y * o).toFixed(2), +(cy + dir.x * o).toFixed(2), cycle, active, phase0 - k * lag, telegraph));
  }
};

// ---------------------------------------------------------------------------
// L4 — Pulse Floor: spike waves that retract in step with the skater. Ride the wave, then hop on.
// ---------------------------------------------------------------------------
const l4 = (): LevelDef => {
  const c = new Course({ id: 4, chapter: 1, name: 'Pulse Floor', theme: 'glacier', unlockHop: true, parTime: 38, width: 62, height: 46 });
  const w = 2.4;
  c.pad(4, 8, E).fork(
    () => c.lane([{ x: 4, y: 8.5 }, { x: 42, y: 8.5 }, { x: 47, y: 10 }, { x: 49, y: 14.5 }, { x: 47, y: 19.5 }, { x: 40, y: 22.5 }], w),
    () => c.go(...along([{ x: 4, y: 8.5 }, { x: 36, y: 8.5 }, { x: 39, y: 8.1 }])).rungs(40, 8.5),
  );
  spikeWave(c, { x: 12, y: 8.5 }, { x: 1, y: 0 }, 12, 1.6, [-0.6, 0.6], 2.4, 0.7, 0.8);
  c.pad(40, 22, W).lane([{ x: 40, y: 22.5 }, { x: 10, y: 22.5 }, { x: 5.5, y: 25 }, { x: 4, y: 29.5 }, { x: 5.5, y: 34 }, { x: 14, y: 36.5 }], w);
  c.gap(4.3, 29.5, 0, 1, 1.8);
  // Faster, tighter wave on the way back.
  spikeWave(c, { x: 34, y: 22.5 }, { x: -1, y: 0 }, 13, 1.6, [-0.6, 0.6], 1.8, 0.6, 0.6);
  c.pad(14, 36, E).lane(
    [{ x: 14, y: 36.5 }, { x: 22, y: 36.5 }, { x: 26, y: 33.5 }, { x: 31, y: 32.5 }, { x: 35, y: 35 }, { x: 38, y: 38.5 }, { x: 43, y: 39.5 }, { x: 48, y: 37 }, { x: 54, y: 36.5 }],
    3.0,
  );
  c.gap(19, 36.5, 1, 0);
  // Apex spikes guard the greedy inside line.
  c.add(spike(26.6, 34.6, 2.0, 0.8, 0), spike(36.2, 35.2, 2.0, 0.8, 0.35), spike(43.3, 38.3, 2.0, 0.8, 0.7));
  c.finish(54, 35, 57, 38);
  c.star(21, 7.4).star(25, 23.5).star(31, 31.3);
  return c.build();
};

// ---------------------------------------------------------------------------
// L5 — Glacier Trial: saw S-bends → key plaza → the first avalanche, chasing you home.
// ---------------------------------------------------------------------------
const l5 = (): LevelDef => {
  const c = new Course({ id: 5, chapter: 1, name: 'Glacier Trial', theme: 'glacier', unlockHop: true, parTime: 38, width: 78, height: 42 });
  const w = 2.6;
  // 1) S-bends with crossing saws and a gap.
  c.pad(4, 8, E).lane(
    [{ x: 4, y: 8.5 }, { x: 14, y: 8.5 }, { x: 19, y: 5.5 }, { x: 25, y: 5.5 }, { x: 30, y: 9 }, { x: 36, y: 11.5 }, { x: 42, y: 9 }, { x: 52, y: 8.5 }],
    w,
  );
  c.add(vsaw(22, 4.4, 6.6, 1.8, 0), vsaw(36, 10.4, 12.6, 1.8, 0.3));
  c.gap(46, 8.6, 1, 0);
  // 2) Key plaza with a circling saw; the exit gate is on the south side.
  c.pad(52, 8, E);
  c.b.corridor([{ x: 52, y: 8.5 }, { x: 58, y: 8.5 }], w, TileType.Ice, TileType.Void);
  c.rect(58, 3, 70, 15, TileType.Ice);
  c.add(loopSaw([[62, 7], [66, 7], [66, 11], [62, 11]], 2.4, 0.25));
  c.add({ type: 'key', id: 'k', pos: { x: 68.6, y: 10 } });
  c.add({ type: 'gate', keyId: 'k', from: { x: 62.7, y: 15.4 }, to: { x: 65.3, y: 15.4 } });
  c.via([59, 7.5], [61, 4.8], [66, 4.6], [68.6, 6.8], [68.6, 10.5], [67, 13.3], [64.5, 14], [64, 16.5]);
  c.lane([{ x: 64, y: 15 }, { x: 64, y: 24 }], w);
  c.pad(64, 24, S);
  // 3) The mountain comes down: weave west, two hops, never stop.
  c.lane([{ x: 64, y: 24 }, { x: 64, y: 29 }, { x: 60, y: 33.5 }, { x: 52, y: 34.5 }, { x: 43, y: 32.5 }, { x: 34, y: 35 }, { x: 26, y: 33 }, { x: 12, y: 33.5 }], 3.2);
  c.gap(48, 33.6, -1, -0.2).gap(20, 33.2, -1, 0);
  c.add(spike(43, 33.6, 2.0, 0.7, 0), spike(34, 33.9, 2.0, 0.7, 0.4));
  c.add({ type: 'avalanche', startPos: { x: 78, y: 33.5 }, direction: { x: -1, y: 0 }, speed: 4.4, triggerCheckpointId: 2, width: 10 });
  c.finish(9, 32, 12, 35);
  c.star(22, 4.6).star(58.7, 14).star(34, 33.6);
  return c.build();
};

export const chapter1Defs: LevelDef[] = [l1(), l2(), l3(), l4(), l5()];
