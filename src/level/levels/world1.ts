import { TileType, type Storm, type Vec2 } from '../types';
import { pointsAlong } from './builder';
import { Course, type LevelDef, crystalAt, hsaw, loopSaw, ring, spike, vsaw } from './course';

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

/** Snow island across a straight lane: a safe spot to stop and time the next saw. */
const island = (c: Course, x: number, y: number): void => {
  c.rect(x, Math.floor(y) - 1, x + 1, Math.floor(y) + 1, TileType.Snow);
  c.go({ to: { x: x + 1, y }, stop: true });
};

// ---------------------------------------------------------------------------
// 1-3 Snowdrift Saws — saw timing with safe snowdrift islands between every saw lane.
// Wide river of ice: slide, stop on a drift, watch the saw, go.
// ---------------------------------------------------------------------------
export const snowdriftSaws = (): LevelDef => {
  const c = new Course({ id: 103, chapter: 1, name: 'Snowdrift Saws', theme: 'glacier', unlockHop: false, parTime: 34, width: 72, height: 30 });
  const w = 3.6;
  // Row 1: drifts at 14 and 32, saws sweep across the lane just past each drift.
  c.pad(4, 8, E);
  c.b.corridor([{ x: 4, y: 8.5 }, { x: 50, y: 8.5 }], w, TileType.Ice, TileType.Void);
  island(c, 14, 8.5);
  c.add(vsaw(19, 6.9, 10.1, 2.0, 0));
  c.via([18, 8.5]);
  island(c, 30, 8.5);
  c.add(vsaw(35, 6.9, 10.1, 2.2, 0.3), vsaw(38.5, 6.9, 10.1, 2.2, 0.8));
  c.via([34, 8.5], [42, 8.5]);
  c.lane([{ x: 46, y: 8.5 }, { x: 52, y: 8.5 }, ...eastTurn(56, 8.5).slice(1)], w);
  // Row 2: a lane-long sweeper you shadow from drift to drift.
  c.pad(52, 22, W);
  c.b.corridor([{ x: 52, y: 22.5 }, { x: 10, y: 22.5 }], w, TileType.Ice, TileType.Void);
  // Sweeper owns the upper half: hug the lower edge past it.
  island(c, 44, 22.5);
  c.add(hsaw(21.4, 41, 28, 2.4, 0));
  c.via([40, 23.2], [29, 23.2]);
  island(c, 23, 22.5);
  // One orbiting saw guards the finish.
  c.add(loopSaw(ring(16, 22.5, 1.5, 0, Math.PI * 2, 8).slice(0, 8).map((p) => [p.x, p.y] as [number, number]), 2.6));
  c.via([19, 22.5], [12, 22.5]);
  c.finish(6, 21, 9, 23);
  c.star(19, 7.2).star(34.5, 21.3).star(16, 24.1);
  return c.build();
};

// ---------------------------------------------------------------------------
// 1-8 Frostbite Bends — three rows of S-bends. Every bend hides a pulsing spike on its inside
// apex: cut the corner for speed (and time it), or swing wide and stay safe.
// ---------------------------------------------------------------------------
export const frostbiteBends = (): LevelDef => {
  const c = new Course({ id: 108, chapter: 1, name: 'Frostbite Bends', theme: 'glacier', unlockHop: true, parTime: 46, width: 70, height: 46 });
  const w = 3.4;
  const A = 2.0; // bend amplitude
  /** One row of bends. dir +1 = eastbound. Returns nothing; adds lane, spikes and an outside line. */
  const bends = (y: number, dir: 1 | -1, cycle: number, extra: (xs: number[]) => void): void => {
    const xs = [8, 17, 27, 37, 47, 56].map((x) => (dir > 0 ? x : 64 - x));
    const pts = xs.map((x, i) => ({ x, y: y + (i === 0 || i === xs.length - 1 ? 0 : i % 2 ? -A : A) }));
    c.b.corridor(pts, w, TileType.Ice, TileType.Void);
    for (let i = 1; i < xs.length - 1; i++) {
      const up = i % 2 ? -1 : 1; // apex direction
      // Inside of the bend is toward the row centre line.
      c.add(spike(xs[i]!, y + up * (A - 0.5), cycle, 0.8, i * 0.17));
      c.via([xs[i]!, y + up * (A + 0.9), 1.1]);
    }
    extra(xs);
    c.via([xs[xs.length - 1]!, y, 1.2]);
  };
  // Row 1
  c.pad(6, 8, E);
  bends(8.5, 1, 2.6, () => undefined);
  c.fork(
    () => c.lane([{ x: 56, y: 8.5 }, ...eastTurn(58, 8.5).slice(1)], w),
    () => c.via([56, 8.2]).rungs(57, 8.5),
  );
  // Row 2 (west): + saws crossing between bends.
  c.pad(56, 22, W);
  bends(22.5, -1, 2.4, (xs) => {
    c.add(vsaw((xs[1]! + xs[2]!) / 2, 20, 25, 2.6, 0), vsaw((xs[3]! + xs[4]!) / 2, 20, 25, 2.6, 0.5));
  });
  c.lane([{ x: 8, y: 22.5 }, ...westTurn(6, 22.5).slice(1)], w);
  // Row 3 (east): fastest pulse + an orbiting saw beside the middle bend, one hop to the line.
  c.pad(10, 36, E);
  bends(36.5, 1, 1.9, (xs) => {
    c.add(loopSaw(ring((xs[2]! + xs[3]!) / 2, 36.5, 1.1, 0, Math.PI * 2, 8).slice(0, 8).map((p) => [p.x, p.y] as [number, number]), 2.2, 0.25));
  });
  c.lane([{ x: 56, y: 36.5 }, { x: 64, y: 36.5 }], w);
  c.gap(59, 36.5, 1, 0);
  c.finish(63, 35, 66, 38);
  // Stars sit on the risky inside lines.
  c.star(17, 8.5 - A + 0.7).star(64 - 27, 22.5 + A - 0.7).star(37, 36.5 - A + 0.7);
  return c.build();
};

// ---------------------------------------------------------------------------
// 1-13 Aurora Leap — a ring of floating floes around an aurora-lit abyss. Every gap holds a
// crystal: blink, grab, hang, blink again. Snow floes on the ring are checkpoints.
// ---------------------------------------------------------------------------
export const auroraLeap = (): LevelDef => {
  const c = new Course({ id: 113, chapter: 1, name: 'Aurora Leap', theme: 'glacier', unlockHop: true, parTime: 30, width: 50, height: 50 });
  const cx = 25;
  const cy = 25;
  // Archimedean spiral inward: two turns from r = 18 to r ≈ 6, floes spaced along the arc.
  const r = (t: number): number => 18 - (6 * t) / (Math.PI * 2);
  const P = (t: number): Vec2 => ({ x: cx + Math.cos(t - Math.PI / 2) * r(t), y: cy + Math.sin(t - Math.PI / 2) * r(t) });
  const floes: { p: Vec2; t: number; double: boolean }[] = [];
  let t = 0;
  let k = 0;
  while (r(t) > 5.8) {
    floes.push({ p: P(t), t, double: k % 2 === 1 });
    // Alternate a short gap (one blink) and a wide gap (crystal double-blink).
    const spacing = k % 2 === 0 ? 7.4 : 5.9;
    t += spacing / r(t);
    k++;
  }
  const last = floes.length - 1;
  floes.forEach((f, i) => {
    const ix = Math.round(f.p.x);
    const iy = Math.round(f.p.y);
    c.b.disk(ix, iy, 2.2, TileType.Ice);
    const tangent = f.t; // heading along the spiral (screen angle of the tangent)
    if (i % 7 === 0 && i < last - 2) {
      c.pad(ix, iy, tangent);
    } else if (i === last) {
      c.b.disk(ix, iy, 2.6, TileType.Ice);
      c.finish(ix - 1, iy - 1, ix, iy);
      c.via([ix, iy, 0.6]);
    } else {
      c.add(crystalAt(ix, iy)); // landing crystal recharges the blink
      c.via([ix, iy, 1.0]);
    }
    const nxt = floes[i + 1];
    if (nxt && !f.double) {
      // Wide gap: a crystal hangs halfway — blink, grab it, hang, blink again.
      const m = { x: (ix + Math.round(nxt.p.x)) / 2, y: (iy + Math.round(nxt.p.y)) / 2 };
      c.add(crystalAt(+m.x.toFixed(2), +m.y.toFixed(2)));
    }
  });
  // Stars float inside the spiral, a little off the line between floes.
  for (const fi of [3, 9, 15]) {
    const a = floes[Math.min(fi, last - 1)]!;
    const b = floes[Math.min(fi + 1, last)]!;
    const m = { x: (a.p.x + b.p.x) / 2, y: (a.p.y + b.p.y) / 2 };
    const d = Math.hypot(cx - m.x, cy - m.y);
    c.star(+(m.x + ((cx - m.x) / d) * 0.9).toFixed(2), +(m.y + ((cy - m.y) / d) * 0.9).toFixed(2));
  }
  return c.build();
};

// ---------------------------------------------------------------------------
// 1-15 Frost King's Gate — the Frozen Wilds finale. Weave the saw hall, circle the guarded
// plaza for the first key, hop the crumbling bridge, crystal-chain to the second key, then
// race an avalanche down the pulse stairs and through the King's double gate.
// ---------------------------------------------------------------------------
export const frostKingsGate = (): LevelDef => {
  const c = new Course({ id: 115, chapter: 1, name: "Frost King's Gate", theme: 'glacier', unlockHop: true, parTime: 40, width: 66, height: 58 });
  // --- S1: saw hall → guarded plaza (key 1) ---
  c.pad(5, 46, E);
  c.b.corridor([{ x: 5, y: 46.5 }, { x: 29, y: 46.5 }], 3.2, TileType.Ice, TileType.Void);
  c.add(hsaw(45.5, 10, 18, 2.4, 0), hsaw(47.5, 20, 27, 2.4, 0.5));
  c.via([9, 47.3], [18.5, 47.4], [19.5, 45.6], [27.5, 45.6]);
  c.rect(28, 39, 42, 53, TileType.Ice);
  c.add(loopSaw([[32.8, 43.8], [37.2, 43.8], [37.2, 48.2], [32.8, 48.2]], 2.8));
  c.add({ type: 'key', id: 'k1', pos: { x: 40.4, y: 44 } });
  c.via([30, 50.2], [35, 51.3], [39.6, 49.4], [40.4, 44.6], [39, 41], [35.5, 39.8]);
  c.lane([{ x: 35.5, y: 39 }, { x: 35.5, y: 32 }], 3);
  // --- S2: crumbling bridge with two gaps ---
  c.pad(36, 30, N);
  const bridge = [{ x: 35.5, y: 28 }, { x: 35, y: 24 }, { x: 31, y: 21.5 }, { x: 14, y: 21.5 }, { x: 9.5, y: 18.5 }, { x: 9.5, y: 13 }, { x: 13, y: 9.5 }];
  c.lane(bridge, 2.8);
  c.paint(bridge.slice(1, 5), 3.6, TileType.CrackedIce);
  c.gap(27, 21.5, -1, 0).gap(18, 21.5, -1, 0);
  c.add(crystalAt(22.5, 21.5));
  // --- S3: crystal chains to key 2 ---
  c.pad(15, 9, E);
  c.lane([{ x: 15, y: 9.5 }, { x: 22, y: 9.5 }], 2.8);
  c.add(crystalAt(24.6, 9.5));
  c.rect(26, 8, 31, 10, TileType.Ice);
  c.add(crystalAt(29, 9.5));
  c.add(crystalAt(33.6, 9.5));
  c.rect(35, 8, 37, 10, TileType.Ice);
  c.via([30, 9.5]);
  c.lane([{ x: 36, y: 9.5 }, { x: 50, y: 9.5 }, { x: 55, y: 11 }, { x: 58, y: 15 }, { x: 58, y: 20 }], 2.8);
  c.add({ type: 'key', id: 'k2', pos: { x: 41.5, y: 9.2 } });
  // --- S4: avalanche down the pulse stairs, through the King's gate ---
  c.pad(58, 22, S);
  c.lane([{ x: 58, y: 23 }, { x: 58, y: 50 }], 2.8);
  const cyc = 2.2;
  for (let k = 0; k < 9; k++) {
    const y = 27 + k * 1.7;
    const ph = -(k * 1.7) / 5.2 / cyc;
    c.add(spike(57.4, y, cyc, 0.7, ph, 0.7), spike(58.6, y, cyc, 0.7, ph, 0.7));
  }
  c.add({ type: 'avalanche', startPos: { x: 58, y: 16 }, direction: { x: 0, y: 1 }, speed: 4.3, triggerCheckpointId: 3, width: 9 });
  c.add({ type: 'gate', keyId: 'k1', from: { x: 56, y: 45 }, to: { x: 60, y: 45 } });
  c.add({ type: 'gate', keyId: 'k2', from: { x: 56, y: 47 }, to: { x: 60, y: 47 } });
  c.finish(56, 50, 60, 53);
  c.star(14, 45.4).star(41.2, 40.2).star(24.6, 8.2);
  return c.build();
};

// ---------------------------------------------------------------------------
// 1-14 Whiteout Run — blizzards swallow the track. Pairs of trail flags are all that shows, so
// steer from gate to gate; the way without flags is short, and a leap into the white.
// ---------------------------------------------------------------------------
export const whiteoutRun = (): LevelDef => {
  const storm: Storm = { cycleTime: 6.4, blowTime: 2.8 };
  const c = new Course({ id: 114, chapter: 1, name: 'Whiteout Run', theme: 'glacier', unlockHop: true, parTime: 44, width: 66, height: 58, storm });
  const w = 3.4;
  /** Flag gates on both edges along a path. */
  const gates = (pts: Vec2[], every = 4.6, half = 1.45): void => {
    const p = pointsAlong(pts, every, every / 2);
    p.forEach((q, i) => {
      const a = p[Math.max(0, i - 1)]!;
      const b = p[Math.min(p.length - 1, i + 1)]!;
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      for (const k of [-half, half]) c.add({ type: 'flag', pos: { x: +(q.x - ((b.y - a.y) / l) * k).toFixed(2), y: +(q.y + ((b.x - a.x) / l) * k).toFixed(2) } });
    });
  };
  /** Gusts come with the whiteout, never without it. */
  const wind = (x0: number, y0: number, x1: number, y1: number, px: number, py: number): void => {
    const telegraphTime = 0.9;
    c.add({ type: 'wind', from: { x: x0, y: y0 }, to: { x: x1, y: y1 }, push: { x: px, y: py }, cycleTime: storm.cycleTime, blowTime: storm.blowTime, telegraphTime, phaseOffset: (storm.blowTime + telegraphTime) / storm.cycleTime });
  };
  // 1) Learn to read the flags: open bends, no other danger.
  c.pad(4, 8, E);
  const s1 = [{ x: 4, y: 8.5 }, { x: 13, y: 8.5 }, { x: 20, y: 6 }, { x: 28, y: 9 }, { x: 36, y: 12 }, { x: 44, y: 9 }, { x: 52, y: 8.5 }];
  c.lane(s1, w);
  gates(s1);
  wind(24, 4, 48, 15, 0, 1.0);
  // 2) The frozen lake: holes in the ice, one marked way round them, a saw on patrol.
  c.pad(54, 8, S);
  c.lane([{ x: 54, y: 9 }, { x: 54, y: 17 }], w);
  c.rect(38, 16, 60, 32, TileType.Ice);
  for (const [x, y, r] of [[49.5, 21, 2.6], [43, 23.5, 2], [56, 26.5, 2], [47, 29.6, 1.8]] as const) c.b.disk(x, y, r, TileType.Void);
  const lake = [{ x: 54, y: 17 }, { x: 54.6, y: 21.5 }, { x: 51.8, y: 25.2 }, { x: 47, y: 25.6 }, { x: 43, y: 27.8 }, { x: 37, y: 28.5 }, { x: 32, y: 28.5 }];
  c.lane(lake, w);
  gates(lake, 4.2, 1.2);
  c.add(loopSaw(ring(49.5, 21, 3.4, 0, Math.PI * 2, 12).slice(0, 12).map((p) => [p.x, p.y] as [number, number]), 2.6));
  // 3) The marked way swings wide. Straight down lies nothing but white… and two floes.
  c.pad(32, 28, W);
  c.fork(
    () => {
      const far = [{ x: 32, y: 28.5 }, { x: 24, y: 28.5 }, { x: 18, y: 31 }, { x: 15.5, y: 35.5 }, { x: 18, y: 40 }, { x: 24, y: 42.5 }, { x: 32, y: 42.5 }];
      c.lane(far, w);
      gates(far);
    },
    () => c.rungs(31, 28.5),
  );
  wind(13, 26, 26, 45, 1.0, 0);
  // 4) Home stretch: gaps, with flags on their edges.
  c.pad(32, 42, E);
  const home = [{ x: 32, y: 42.5 }, { x: 42, y: 42.5 }, { x: 47.5, y: 45.5 }, { x: 47, y: 51 }, { x: 40, y: 53.5 }, { x: 28, y: 53.5 }, { x: 13, y: 53.5 }];
  c.lane(home, w);
  gates(home, 4.4);
  c.gap(32, 53.5, -1, 0).gap(17, 53.5, -1, 0);
  wind(20, 50, 38, 57, 0, -1.0);
  c.finish(9, 52, 12, 55);
  c.star(40.5, 18.2).star(31.5, 36).star(48.6, 48);
  return c.build();
};

export const world1Hand = { snowdriftSaws, frostbiteBends, auroraLeap, whiteoutRun, frostKingsGate };
