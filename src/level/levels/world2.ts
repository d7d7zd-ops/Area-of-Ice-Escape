import { along } from '../Bot';
import { TileType, type EntityConfig, type Vec2 } from '../types';
import { Course, type LevelDef, crystalAt, laser, ring, spike } from './course';

const E = 0;
const S = Math.PI / 2;
const W = Math.PI;
const N = -Math.PI / 2;

const eastTurn = (x: number, y: number): Vec2[] => [
  { x, y }, { x: x + 5, y: y + 1.5 }, { x: x + 7, y: y + 6 }, { x: x + 5, y: y + 11 }, { x: x - 2, y: y + 14 },
];
const westTurn = (x: number, y: number): Vec2[] => [
  { x, y }, { x: x - 4.5, y: y + 2.5 }, { x: x - 6, y: y + 7 }, { x: x - 4.5, y: y + 11.5 }, { x: x + 4, y: y + 14 },
];

/** Typical cruising speeds (tiles/s) used to phase "green wave" hazards. */
const V_ICE = 5.2;
const V_NITRO = 7.4;

/**
 * A beam that sweeps across a straight lane from a pivot `off` tiles to one side. Its phase is
 * set so the beam points straight away from the lane when a rider who left the segment's pad at
 * t = 0 passes at cruising speed `v` after `dist` tiles — a green wave for whoever keeps moving.
 */
export const sweepBeam = (x: number, laneY: number, off: number, len: number, w: number, dist: number, v: number, arms = 1): EntityConfig => {
  const py = laneY + off;
  const away = off < 0 ? N : S; // pointing away from the lane
  const a0 = away - w * (dist / v);
  return laser(x, +py.toFixed(2), len, arms, w, +a0.toFixed(3));
};

// ---------------------------------------------------------------------------
// 2-3 Cinder Steps — nitro run-ups into lava gaps, a weave of pulsing vents between hops,
// then two crystal double-blinks over wide lava.
// ---------------------------------------------------------------------------
export const cinderSteps = (): LevelDef => {
  const c = new Course({ id: 203, chapter: 2, name: 'Cinder Steps', theme: 'magma', unlockHop: true, parTime: 37, width: 72, height: 46 });
  const w = 3.4;
  // Row 1: nitro → gap → nitro weave between vents → gap.
  c.pad(4, 8, E);
  c.lane([{ x: 4, y: 8.5 }, { x: 56, y: 8.5 }], w, TileType.Ice, { route: false });
  c.paint([{ x: 8, y: 8.5 }, { x: 19, y: 8.5 }], w + 0.6, TileType.NitroIce);
  c.paint([{ x: 27, y: 8.5 }, { x: 40, y: 8.5 }], w + 0.6, TileType.NitroIce);
  c.gap(23, 8.5, 1, 0).gap(46, 8.5, 1, 0);
  c.add(spike(31, 7.6, 2.0, 0.7, 0), spike(36, 9.4, 2.0, 0.7, 0.5));
  c.via([12, 8.5], [20, 8.5], [27, 9.2], [31, 9.5], [36, 7.6], [41, 8.3], [50, 8.5]);
  c.lane([{ x: 52, y: 8.5 }, ...eastTurn(58, 8.5)], w);
  // Row 2: three stones over lava, each with two vents on alternating sides.
  c.pad(54, 22, W);
  c.lane([{ x: 54, y: 22.5 }, { x: 10, y: 22.5 }], w, TileType.Ice, { route: false });
  c.gap(48, 22.5, -1, 0).gap(32, 22.5, -1, 0).gap(16, 22.5, -1, 0);
  c.add(spike(42.5, 21.7, 2.2, 0.7, 0), spike(37, 23.3, 2.2, 0.7, 0.4), spike(26.5, 21.7, 2.2, 0.7, 0.2), spike(21, 23.3, 2.2, 0.7, 0.6));
  c.via([50, 22.5], [42.5, 23.4], [37, 21.6], [33.5, 22.3], [26.5, 23.4], [21, 21.6], [17.5, 22.3]);
  c.lane([{ x: 13, y: 22.5 }, ...westTurn(10, 22.5)], w);
  // Row 3: nitro into a double-blink, a landing crystal, then a second double-blink.
  c.pad(14, 36, E);
  c.lane([{ x: 14, y: 36.5 }, { x: 62, y: 36.5 }], w, TileType.Ice, { route: false });
  c.paint([{ x: 18, y: 36.5 }, { x: 27, y: 36.5 }], w + 0.6, TileType.NitroIce);
  c.rect(30, 34, 32, 39, TileType.Void);
  c.add(crystalAt(31.6, 36.5));
  c.add(crystalAt(38, 36.5));
  c.rect(45, 34, 47, 39, TileType.Void);
  c.add(crystalAt(46.6, 36.5));
  c.via([24, 36.5], [36, 36.5], [42, 36.5], [52, 36.5], [58, 36.5]);
  c.finish(60, 35, 63, 38);
  c.star(33.5, 9.4).star(24, 23.5).star(40.5, 35.1);
  return c.build();
};

// ---------------------------------------------------------------------------
// 2-7 Beam Forge — three straight forge halls of sweeping beams, phased as green waves:
// leave the pad on the beat and never lift off the throttle, and every beam swings clear.
// ---------------------------------------------------------------------------
export const beamForge = (): LevelDef => {
  const c = new Course({ id: 207, chapter: 2, name: 'Beam Forge', theme: 'magma', unlockHop: true, parTime: 38, width: 72, height: 46 });
  const w = 3.0;
  const off = 4.0;
  const len = 6.0;
  // Hall 1 (nitro, eastbound): single beams from alternating sides.
  c.pad(4, 8, E);
  c.lane([{ x: 4, y: 8.5 }, { x: 56, y: 8.5 }, ...eastTurn(58, 8.5).slice(1)], w);
  c.paint([{ x: 8, y: 8.5 }, { x: 52, y: 8.5 }], w + 0.6, TileType.NitroIce);
  [16, 25, 34, 43].forEach((x, i) => c.add(sweepBeam(x, 8.5, i % 2 ? off : -off, len, 1.8, x - 4, V_NITRO)));
  // Hall 2 (ice, westbound): twin-arm beams, faster beat.
  c.pad(54, 22, W);
  c.lane([{ x: 54, y: 22.5 }, { x: 10, y: 22.5 }, ...westTurn(10, 22.5).slice(1)], w);
  [45, 38, 31, 24].forEach((x, i) => c.add(sweepBeam(x, 22.5, i % 2 ? -off : off, len, 1.3, 54 - x, V_ICE, 2)));
  // Hall 3 (nitro, eastbound): beams from both sides at once, turning against each other.
  c.pad(14, 36, E);
  c.lane([{ x: 14, y: 36.5 }, { x: 64, y: 36.5 }], w);
  c.paint([{ x: 18, y: 36.5 }, { x: 60, y: 36.5 }], w + 0.6, TileType.NitroIce);
  for (const x of [27, 38, 49]) {
    c.add(sweepBeam(x, 36.5, -off, len, 1.6, x - 14, V_NITRO), sweepBeam(x, 36.5, off, len, -1.6, x - 14, V_NITRO));
  }
  c.finish(62, 35, 65, 38);
  c.star(20.5, 9.8).star(34.5, 21.2).star(43.5, 37.8);
  return c.build();
};

// ---------------------------------------------------------------------------
// 2-11 Eruption — the volcano blows: a lava wall chases every segment. Weave the vents on
// nitro, plunge down the crumbling chute, then blink across the lava lake to safety.
// ---------------------------------------------------------------------------
export const eruption = (): LevelDef => {
  const c = new Course({ id: 211, chapter: 2, name: 'Eruption', theme: 'magma', unlockHop: true, parTime: 28, width: 72, height: 58 });
  const w = 3.2;
  // S1: east, nitro vent weave, one gap.
  c.pad(4, 8, E);
  c.lane([{ x: 4, y: 8.5 }, { x: 56, y: 8.5 }, { x: 61, y: 10 }, { x: 62.5, y: 13 }], w, TileType.Ice, { route: false });
  c.paint([{ x: 8, y: 8.5 }, { x: 42, y: 8.5 }], w + 0.6, TileType.NitroIce);
  c.add(spike(26, 7.6, 1.8, 0.7, 0), spike(31, 9.4, 1.8, 0.7, 0.3), spike(36, 7.6, 1.8, 0.7, 0.6));
  c.gap(48, 8.5, 1, 0);
  c.via([16, 8.5], [22, 8.8], [26, 9.5], [31, 7.6], [36, 9.5], [41, 8.6], [53, 8.5], [59, 9.3]);
  c.add({ type: 'avalanche', startPos: { x: -1, y: 8.5 }, direction: { x: 1, y: 0 }, speed: 5.0, triggerCheckpointId: 0, width: 9 });
  // S2: south down the crumbling chute.
  c.pad(63, 15, S);
  const chute = [{ x: 62.5, y: 16 }, { x: 62.5, y: 46 }, { x: 61.5, y: 50 }, { x: 58, y: 52.5 }];
  c.lane(chute, w, TileType.Ice, { route: false });
  c.paint([{ x: 62.5, y: 18 }, { x: 62.5, y: 23 }], w + 0.6, TileType.NitroIce);
  c.paint([{ x: 62.5, y: 28 }, { x: 62.5, y: 39 }], w + 0.6, TileType.CrackedIce);
  c.gap(62.5, 25, 0, 1).gap(62.5, 41, 0, 1);
  c.add(spike(61.7, 31, 1.6, 0.6, 0), spike(63.3, 35, 1.6, 0.6, 0.5));
  c.via([62.5, 20], [62.5, 28], [63.4, 31], [61.6, 35], [62.4, 38.5], [62.5, 46], [61.5, 49.8], [59, 52.2]);
  c.rect(55, 50, 60, 54, TileType.Ice);
  c.add({ type: 'avalanche', startPos: { x: 62.5, y: 9 }, direction: { x: 0, y: 1 }, speed: 4.4, triggerCheckpointId: 1, width: 9 });
  // S3: west across the lava lake.
  c.pad(54, 52, W);
  c.lane([{ x: 54, y: 52.5 }, { x: 8, y: 52.5 }], w, TileType.Ice, { route: false });
  c.paint([{ x: 50, y: 52.5 }, { x: 43, y: 52.5 }], w + 0.6, TileType.NitroIce);
  c.rect(37, 50, 39, 55, TileType.Void);
  c.add(crystalAt(37.4, 52.5));
  c.add(crystalAt(31, 52.5));
  c.rect(22, 50, 24, 55, TileType.Void);
  c.add(crystalAt(22.4, 52.5));
  // Wobbling lane between the blinks.
  c.paint([{ x: 34, y: 52.5 }, { x: 31, y: 51.5 }, { x: 27, y: 53.5 }], w, TileType.CrackedIce);
  c.via([46, 52.5], [42, 52.5], [33, 52.5], [27, 52.5], [17, 52.5], [10, 52.5]);
  c.add({ type: 'avalanche', startPos: { x: 61, y: 52.5 }, direction: { x: -1, y: 0 }, speed: 4.6, triggerCheckpointId: 2, width: 9 });
  c.finish(4, 51, 7, 54);
  c.star(31, 7.4).star(61.4, 30).star(28.5, 51.2);
  return c.build();
};

// ---------------------------------------------------------------------------
// 2-15 Heart of the Volcano — the Ember Peaks finale. A lighthouse beam turns over the
// caldera: race it round the rim for the first key, blaze the beam hall, climb the crumbling
// vent for the second key, then outrun the eruption through the double gate.
// ---------------------------------------------------------------------------
export const heartOfTheVolcano = (): LevelDef => {
  const c = new Course({ id: 215, chapter: 2, name: 'Heart of the Volcano', theme: 'magma', unlockHop: true, parTime: 48, width: 78, height: 62 });
  const cx = 26;
  const cy = 30;
  const R = 14;
  // --- S1: caldera rim, three quarters clockwise, chased by the lighthouse beam ---
  c.pad(cx, cy - 20, S);
  c.lane([{ x: cx, y: cy - 19 }, { x: cx, y: cy - R }], 3.2, TileType.Ice, { route: false });
  const rim = ring(cx, cy, R, N, W, 36);
  c.lane(rim, 3.4, TileType.Ice, { route: false });
  c.paint(ring(cx, cy, R, 0.6, 1.8, 10), 4, TileType.NitroIce);
  c.add(laser(cx, cy, 16.4, 1, 0.3, N - 1.35));
  // Vents on alternating edges of the rim.
  const vents = [-0.85, -0.25, 0.25, 1.0, 1.6, 2.25, 2.7];
  vents.forEach((a, i) => {
    const r = i % 2 ? R - 1.15 : R + 1.15;
    c.add(spike(+(cx + Math.cos(a) * r).toFixed(2), +(cy + Math.sin(a) * r).toFixed(2), 2.2, 0.7, i * 0.21));
  });
  c.add({ type: 'key', id: 'k1', pos: { x: cx + R, y: cy } });
  c.via([cx, cy - R + 0.5, 0.8]);
  // Rider line weaves opposite the vents.
  const line: Vec2[] = [];
  for (let a = N + 0.25; a <= W - 0.2; a += 0.14) {
    let r = R;
    for (let i = 0; i < vents.length; i++) {
      const d = Math.abs(a - vents[i]!);
      if (d < 0.22) r = i % 2 ? R + 0.75 : R - 0.75;
    }
    line.push({ x: +(cx + Math.cos(a) * r).toFixed(2), y: +(cy + Math.sin(a) * r).toFixed(2) });
  }
  c.go(...line.map((to) => ({ to, r: 1.0 })));
  c.lane([{ x: cx - R, y: cy }, { x: cx - 19, y: cy }], 3.2, TileType.Ice, { route: false });
  // --- S2: south, then the beam hall eastbound on nitro ---
  c.pad(6, cy, W);
  const hallY = 54.5;
  c.lane([{ x: 6.5, y: cy + 1 }, { x: 6.5, y: 47 }, { x: 7.5, y: 51.5 }, { x: 9, y: 52.5 }], 3.0);
  c.pad(10, 54, E);
  c.lane([{ x: 10, y: hallY }, { x: 62, y: hallY }, { x: 67, y: 53 }, { x: 69.5, y: 49 }], 3.0);
  c.paint([{ x: 14, y: hallY }, { x: 58, y: hallY }], 3.6, TileType.NitroIce);
  for (const x of [24, 34, 44, 54]) c.add(sweepBeam(x, hallY, 4.0, 6.0, 1.7, x - 10, V_NITRO));
  // --- S3: north up the crumbling vent: gaps, crystal chain, key 2 ---
  c.pad(70, 46, N);
  const vent = [{ x: 69.5, y: 44 }, { x: 69.5, y: 14 }];
  c.lane(vent, 2.8, TileType.Ice, { route: false });
  c.paint([{ x: 69.5, y: 38 }, { x: 69.5, y: 28 }], 3.4, TileType.CrackedIce);
  c.gap(69.5, 40, 0, -1);
  c.rect(68, 23, 71, 25, TileType.Void);
  c.add(crystalAt(69.5, 24.4));
  c.add(crystalAt(69.5, 21));
  c.add({ type: 'key', id: 'k2', pos: { x: 69.5, y: 18.5 } });
  c.via([69.5, 37], [69.5, 29], [69.5, 21], [69.5, 16]);
  // --- S4: west along the summit, outrunning the eruption, through the double gate ---
  c.pad(70, 11, N);
  c.lane([{ x: 69.5, y: 9 }, { x: 68, y: 5.5 }, { x: 64, y: 4.5 }, { x: 40, y: 4.5 }], 2.8);
  const cyc = 2.0;
  for (let k = 0; k < 7; k++) {
    const x = 60 - k * 2.4;
    const ph = -(k * 2.4) / V_ICE / cyc;
    c.add(spike(x, 3.9, cyc, 0.7, ph, 0.7), spike(x, 5.1, cyc, 0.7, ph, 0.7));
  }
  c.add({ type: 'avalanche', startPos: { x: 86, y: 4.5 }, direction: { x: -1, y: 0 }, speed: 4.4, triggerCheckpointId: 4, width: 7 });
  c.add({ type: 'gate', keyId: 'k1', from: { x: 45, y: 2.5 }, to: { x: 45, y: 6.5 } });
  c.add({ type: 'gate', keyId: 'k2', from: { x: 43, y: 2.5 }, to: { x: 43, y: 6.5 } });
  c.finish(37, 3, 40, 6);
  c.star(cx + 2, cy + R - 1.2).star(39, hallY + 1.1).star(68.4, 33);
  return c.build();
};

// ---------------------------------------------------------------------------
// 2-14 Pyroclast — the mountain falls apart behind you. Every stretch of ice crumbles into the
// lava right on your heels, up the slope and round the crater to the one spot that holds.
// ---------------------------------------------------------------------------
export const pyroclast = (): LevelDef => {
  const c = new Course({ id: 214, chapter: 2, name: 'Pyroclast', theme: 'magma', unlockHop: true, parTime: 52, width: 74, height: 64 });
  const w = 3.2;
  const run = (path: Vec2[], cp: number, speed: number, headStart = 4): void => {
    c.lane(path, w);
    c.add({ type: 'collapse', path, width: 6, speed, headStart, triggerCheckpointId: cp });
  };
  // 1) Learn it: open bends, a break that is slower than you.
  c.pad(4, 57, E);
  run([{ x: 4, y: 57.5 }, { x: 14, y: 57.5 }, { x: 21, y: 54.5 }, { x: 29, y: 54.5 }, { x: 36, y: 58 }, { x: 44, y: 58 }, { x: 51, y: 55 }, { x: 60, y: 55 }], 0, 4.3);
  // 2) Up and west between the vents, with a hop.
  c.pad(62, 55, N);
  run([{ x: 62, y: 55 }, { x: 62, y: 49 }, { x: 58.5, y: 44 }, { x: 51, y: 42.5 }, { x: 43, y: 44.5 }, { x: 34, y: 42 }, { x: 25, y: 44 }, { x: 14, y: 42.5 }], 1, 4.5);
  c.gap(47, 43.5, -1, 0.2);
  c.add(spike(43, 43.3, 1.9, 0.7, 0), spike(34, 43.2, 1.9, 0.7, 0.35), spike(25, 42.8, 1.9, 0.7, 0.7));
  // 3) Flat out on blue ice up the west face.
  c.pad(14, 42, N);
  const face = [{ x: 14, y: 42 }, { x: 14, y: 34 }, { x: 11, y: 27 }, { x: 11, y: 18 }, { x: 14, y: 11 }, { x: 21, y: 7.5 }, { x: 32, y: 7.5 }, { x: 42, y: 7.5 }];
  run(face, 2, 5.8);
  c.paint([{ x: 14, y: 36 }, ...face.slice(1, 5).filter((p) => p.y < 34), { x: 17, y: 8.8 }], w + 0.8, TileType.NitroIce);
  c.gap(29, 7.5, 1, 0);
  // 4) Round the crater rim and in to the summit. The rim is one leap from the inner turn.
  c.pad(43, 7, E);
  const cx = 56;
  const cy = 18;
  const turn = (a: number): Vec2 => {
    const r = 10.5 - (5 * (a - N)) / (Math.PI * 2);
    return { x: +(cx + Math.cos(a) * r).toFixed(2), y: +(cy + Math.sin(a) * r).toFixed(2) };
  };
  const spiral = (from: number, to: number): Vec2[] => Array.from({ length: Math.round((to - from) / 0.3) + 1 }, (_, i) => turn(from + i * 0.3));
  const rim = [{ x: 43, y: 7.5 }, { x: 50, y: 7.2 }, ...spiral(N + 0.15, N + 8.25), { x: cx - 0.5, y: cy - 0.5 }];
  const leap = N + 2.1;
  c.fork(
    () => run(rim, 3, 4.7),
    () => {
      c.go(...along([...rim.slice(0, 2), ...spiral(N + 0.15, leap)]));
      const inner = turn(leap + Math.PI * 2);
      c.via([inner.x, inner.y, 0.9]);
      c.go(...along([inner, ...spiral(leap + Math.PI * 2 + 0.3, N + 8.25), { x: cx - 0.5, y: cy - 0.5 }]));
    },
  );
  c.finish(cx - 2, cy - 2, cx, cy);
  const far = turn(N + 4.2);
  c.star(25, 55.6).star(34, 40.9).star(far.x, far.y);
  return c.build();
};

export const world2Hand = { cinderSteps, beamForge, eruption, heartOfTheVolcano, pyroclast };
