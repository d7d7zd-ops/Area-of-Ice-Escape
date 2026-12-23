import { TileType, type Vec2 } from '../types';
import type { EntityWorld } from '../EntityWorld';
import type { PlayerPhysics } from '../../physics/PlayerPhysics';
import { Course, type LevelDef, bumper, crystalAt, hsaw, laser, loopSaw, raft, ring, spike, vsaw } from './course';

const E = 0;
const S = Math.PI / 2;
const W = Math.PI;
const N = -Math.PI / 2;
const V_ICE = 5.2;

const eastTurn = (x: number, y: number): Vec2[] => [
  { x, y }, { x: x + 5, y: y + 1.5 }, { x: x + 7, y: y + 6 }, { x: x + 5, y: y + 11 }, { x: x - 2, y: y + 14 },
];
const westTurn = (x: number, y: number): Vec2[] => [
  { x, y }, { x: x - 4.5, y: y + 2.5 }, { x: x - 6, y: y + 7 }, { x: x - 4.5, y: y + 11.5 }, { x: x + 4, y: y + 14 },
];

const headingNear = (p: PlayerPhysics, a: number, tol = 0.35): boolean =>
  Math.abs(Math.atan2(Math.sin(p.heading - a), Math.cos(p.heading - a))) < tol;

/**
 * A lily-pad ferry along a straight axis: snow dock (stand still, watch the raft), a 3×3 raft
 * that shuttles over open water, and a short ice landing. `dock` is the centre of the dock,
 * (dx, dy) the axis. `idx` is the raft's index in build order. Returns the point just past the
 * landing, where the caller's next lane should begin.
 */
export const ferry = (c: Course, idx: number, dock: Vec2, dx: number, dy: number, travel: number, speed: number, phase = 0): Vec2 => {
  const at = (d: number): Vec2 => ({ x: dock.x + dx * d, y: dock.y + dy * d });
  const box = (d0: number, d1: number, t: TileType): void => {
    const a = at(d0);
    const b = at(d1);
    const h = 1.5;
    c.rect(
      Math.floor(Math.min(a.x, b.x) - (dy ? h : 0)),
      Math.floor(Math.min(a.y, b.y) - (dx ? h : 0)),
      Math.ceil(Math.max(a.x, b.x) + (dy ? h : 0)) - 1,
      Math.ceil(Math.max(a.y, b.y) + (dx ? h : 0)) - 1,
      t,
    );
  };
  box(-1.5, 1.5, TileType.Snow);
  c.go({ to: at(0), stop: true });
  const a = at(3);
  const b = at(3 + travel);
  c.add(raft(3.0, a, b, speed, 0.9, phase));
  box(travel + 4.5, travel + 6.5, TileType.Ice);
  const fwd = Math.atan2(dy, dx);
  const along = (w: EntityWorld): number => ((w.rafts[idx]!.pos.x - a.x) * dx + (w.rafts[idx]!.pos.y - a.y) * dy) / travel;
  c.go(
    { to: at(travel + 9), until: (w, p) => w.raftAt(p.pos.x, p.pos.y) === w.rafts[idx]! },
    { raftOrbit: true, until: (w, p) => along(w) > 0.97 && headingNear(p, fwd) },
    { to: at(travel + 9), until: (_w, p) => (p.pos.x - b.x) * dx + (p.pos.y - b.y) * dy > 2.2 },
  );
  return at(travel + 6);
};

/** Spike pairs across a horizontal lane, pulsing in a wave that follows a skater at full speed. */
export const spikeWave = (c: Course, x0: number, y: number, dir: 1 | -1, n: number, padX: number, cyc = 2.2): void => {
  for (let k = 0; k < n; k++) {
    const x = x0 + dir * k * 1.8;
    const ph = -Math.abs(x - padX) / V_ICE / cyc;
    c.add(spike(x, y - 0.6, cyc, 0.7, ph, 0.7), spike(x, y + 0.6, cyc, 0.7, ph, 0.7));
  }
};

// ---------------------------------------------------------------------------
// 3-3 Firefly Ferry — ride lily pads over the glade while fireflies (saws) patrol the landings.
// Watch from the snow dock, then commit.
// ---------------------------------------------------------------------------
export const fireflyFerry = (): LevelDef => {
  const c = new Course({ id: 303, chapter: 3, name: 'Firefly Ferry', theme: 'fairy', unlockHop: true, parTime: 66, width: 72, height: 46 });
  const w = 3.2;
  // Row 1: one ferry, then two fireflies crossing the far lane.
  c.pad(4, 8, E).lane([{ x: 4, y: 8.5 }, { x: 13, y: 8.5 }], w);
  let p = ferry(c, 0, { x: 15, y: 8.5 }, 1, 0, 11, 3.0);
  c.lane([p, { x: 37, y: 8.5 }], w);
  c.rect(36, 7, 37, 9, TileType.Snow);
  c.go({ to: { x: 37, y: 8.5 }, stop: true });
  c.lane([{ x: 37, y: 8.5 }, { x: 56, y: 8.5 }, ...eastTurn(58, 8.5)], w);
  c.add(vsaw(42, 6.6, 10.4, 2.0, 0), vsaw(49, 6.6, 10.4, 2.0, 0.5));
  // Row 2 (west): two ferries back to back.
  c.pad(56, 22, W).lane([{ x: 56, y: 22.5 }, { x: 53, y: 22.5 }], w);
  p = ferry(c, 1, { x: 51, y: 22.5 }, -1, 0, 8, 3.0);
  c.lane([p, { x: 35, y: 22.5 }], w);
  p = ferry(c, 2, { x: 33, y: 22.5 }, -1, 0, 9, 3.2);
  c.lane([p, { x: 12, y: 22.5 }, ...westTurn(10, 22.5)], w);
  c.add(loopSaw(ring(14, 22.5, 1.4, 0, Math.PI * 2, 8).slice(0, 8).map((q) => [q.x, q.y] as [number, number]), 2.4));
  // Row 3: firefly ring, a crystal double-blink, then the finish.
  c.pad(14, 36, E).lane([{ x: 14, y: 36.5 }, { x: 40, y: 36.5 }], w, TileType.Ice, { route: false });
  c.add(hsaw(36.0, 22, 30, 2.6, 0.25));
  c.via([19, 37.5, 0.6], [32, 37.5, 0.6], [37, 36.5]);
  c.rect(40, 34, 42, 39, TileType.Void);
  c.add(crystalAt(41.6, 36.5));
  c.lane([{ x: 43, y: 36.5 }, { x: 58, y: 36.5 }], w);
  c.add(vsaw(49, 34.6, 38.4, 2.4, 0.25));
  c.finish(58, 35, 61, 38);
  c.star(24, 6.6).star(43, 21).star(41.5, 38);
  return c.build();
};

// ---------------------------------------------------------------------------
// 3-7 Moonlit Ferry — the glade turns your steering inside out. Purple ice reverses left and
// right; pulsing blooms punish a slow correction, and the ferries give you time to breathe.
// ---------------------------------------------------------------------------
export const moonlitFerry = (): LevelDef => {
  const c = new Course({ id: 307, chapter: 3, name: 'Moonlit Ferry', theme: 'fairy', unlockHop: true, parTime: 53, width: 72, height: 46 });
  const w = 3.4;
  // Row 1: a gentle mirrored S-bend with a bloom on each apex.
  const r1 = [{ x: 4, y: 8.5 }, { x: 12, y: 8.5 }, { x: 20, y: 6 }, { x: 30, y: 11 }, { x: 40, y: 6 }, { x: 48, y: 8.5 }, { x: 58, y: 8.5 }];
  c.pad(4, 8, E).lane([...r1, ...eastTurn(58, 8.5).slice(1)], w);
  c.paint(r1.slice(1, 6), 4, TileType.CurseIce);
  c.add(spike(20, 7.2, 2.4, 0.7, 0), spike(30, 9.8, 2.4, 0.7, 0.33), spike(40, 7.2, 2.4, 0.7, 0.66));
  // Row 2 (west): ferry, mirrored landing, ferry.
  c.pad(56, 22, W).lane([{ x: 56, y: 22.5 }, { x: 53, y: 22.5 }], w);
  let p = ferry(c, 0, { x: 51, y: 22.5 }, -1, 0, 9, 3.0);
  c.lane([p, { x: 34, y: 22.5 }], w);
  c.paint([p, { x: 36, y: 22.5 }], 4, TileType.CurseIce);
  p = ferry(c, 1, { x: 32, y: 22.5 }, -1, 0, 8, 3.2, 0.3);
  c.lane([p, { x: 12, y: 22.5 }, ...westTurn(10, 22.5)], w);
  // Row 3: long mirrored run with a bloom wave and two blinks.
  c.pad(14, 36, E).lane([{ x: 14, y: 36.5 }, { x: 60, y: 36.5 }], w);
  c.paint([{ x: 18, y: 36.5 }, { x: 33, y: 36.5 }], 4, TileType.CurseIce);
  c.gap(37, 36.5, 1, 0);
  spikeWave(c, 42, 36.5, 1, 5, 14);
  c.gap(53, 36.5, 1, 0);
  c.finish(60, 35, 63, 38);
  c.star(30, 12.2).star(42, 21).star(37, 36.5);
  return c.build();
};

// ---------------------------------------------------------------------------
// 3-11 Glowcap Gauntlet — three rows of glowing traps: rolling spike waves, wisp beams that
// open as you arrive, and a long ferry through the mushroom shallows.
// ---------------------------------------------------------------------------
export const glowcapGauntlet = (): LevelDef => {
  const c = new Course({ id: 311, chapter: 3, name: 'Glowcap Gauntlet', theme: 'fairy', unlockHop: true, parTime: 50, width: 72, height: 46 });
  const w = 3.0;
  // Row 1: two spike waves with a gap between them.
  c.pad(4, 8, E).lane([{ x: 4, y: 8.5 }, { x: 58, y: 8.5 }, ...eastTurn(58, 8.5).slice(1)], w);
  spikeWave(c, 13, 8.5, 1, 7, 4);
  c.gap(29, 8.5, 1, 0);
  spikeWave(c, 35, 8.5, 1, 8, 4);
  // Row 2 (west): wisp beams from alternating banks.
  c.pad(56, 22, W).lane([{ x: 56, y: 22.5 }, { x: 12, y: 22.5 }, ...westTurn(10, 22.5)], w);
  [46, 37, 28, 19].forEach((x, i) => {
    const off = i % 2 ? -4 : 4;
    const speed = 1.6;
    const away = off < 0 ? N : S;
    c.add(laser(x, 22.5 + off, 6, 1, speed, +(away - speed * ((56 - x) / V_ICE)).toFixed(3)));
  });
  // Row 3: ferry past the glowcaps, then a mirrored sprint.
  c.pad(14, 36, E).lane([{ x: 14, y: 36.5 }, { x: 18, y: 36.5 }], w);
  const p = ferry(c, 0, { x: 20, y: 36.5 }, 1, 0, 14, 3.2);
  c.add(spike(28, 34.6, 2.0, 0.8, 0, 0.7, 0.55), spike(32, 38.4, 2.0, 0.8, 0.5, 0.7, 0.55));
  c.lane([p, { x: 60, y: 36.5 }], w);
  c.paint([{ x: 44, y: 36.5 }, { x: 54, y: 36.5 }], 3.6, TileType.CurseIce);
  c.finish(60, 35, 63, 38);
  c.star(29, 8.5).star(32.5, 21.4).star(30, 37.8);
  return c.build();
};

// ---------------------------------------------------------------------------
// 3-15 Queen of Wisps — the Spirit Glade finale. Circle the Queen's mirrored court for the
// first key, ride her ferry for the second, then flee the closing mist to the double gate.
// ---------------------------------------------------------------------------
export const queenOfWisps = (): LevelDef => {
  const c = new Course({ id: 315, chapter: 3, name: 'Queen of Wisps', theme: 'fairy', unlockHop: true, parTime: 63, width: 72, height: 62 });
  const w = 3.2;
  // S1: entry lane, then the Queen's court: a mirrored ring with two orbiting wisps.
  c.pad(4, 14, E).lane([{ x: 4, y: 14.5 }, { x: 14, y: 14.5 }], w);
  const cx = 24;
  const cy = 14.5;
  c.b.disk(cx, cy, 8.5, TileType.CurseIce);
  c.add(loopSaw(ring(cx, cy, 2.6, 0, Math.PI * 2, 12).slice(0, 12).map((q) => [q.x, q.y] as [number, number]), 2.4, 0));
  c.add(loopSaw(ring(cx, cy, 2.6, 0, Math.PI * 2, 12).slice(0, 12).map((q) => [q.x, q.y] as [number, number]), 2.4, 0.5));
  c.add({ type: 'key', id: 'k1', pos: { x: cx, y: cy + 5.5 } });
  c.go(...ring(cx, cy, 5.5, W, 0, 14).map((to) => ({ to, r: 1.1 })));
  c.go(...ring(cx, cy, 5.5, Math.PI * 2, Math.PI * 1.5, 6).slice(1).map((to) => ({ to, r: 1.1 })));
  c.go({ to: { x: 31, y: 13 }, r: 1.2 });
  c.lane([{ x: 31, y: 14.5 }, { x: 40, y: 14.5 }], w);
  // S2: the Queen's ferry, carrying the second key.
  c.pad(42, 14, E).lane([{ x: 42, y: 14.5 }, { x: 45, y: 14.5 }], w);
  let p = ferry(c, 0, { x: 47, y: 14.5 }, 1, 0, 12, 3.0);
  c.add({ type: 'key', id: 'k2', pos: { x: 56, y: 14.5 } });
  c.lane([p, { x: 66, y: 14.5 }, { x: 68, y: 18 }, { x: 68, y: 26 }], w);
  // S3: south then west through the mirrored hall with blooms.
  c.pad(68, 28, S).lane([{ x: 68, y: 29 }, { x: 68, y: 34 }, { x: 65, y: 36.5 }, { x: 58, y: 36.5 }], w);
  c.lane([{ x: 58, y: 36.5 }, { x: 16, y: 36.5 }, ...westTurn(12, 36.5).slice(0, 4), { x: 12, y: 50.5 }], w);
  c.paint([{ x: 54, y: 36.5 }, { x: 40, y: 36.5 }], 3.8, TileType.CurseIce);
  c.gap(34, 36.5, -1, 0);
  spikeWave(c, 29, 36.5, -1, 6, 68);
  // S4: the mist rises — sprint, blink, and slip through both gates.
  c.pad(14, 50, E).lane([{ x: 14, y: 50.5 }, { x: 62, y: 50.5 }], w);
  c.paint([{ x: 20, y: 50.5 }, { x: 28, y: 50.5 }], 3.8, TileType.CurseIce);
  c.gap(33, 50.5, 1, 0);
  c.rect(50, 48, 52, 53, TileType.Void);
  c.add(crystalAt(51.6, 50.5));
  c.add({ type: 'avalanche', startPos: { x: 5, y: 50.5 }, direction: { x: 1, y: 0 }, speed: 4.3, triggerCheckpointId: 3, width: 9 });
  c.add({ type: 'gate', keyId: 'k1', from: { x: 56, y: 48.5 }, to: { x: 56, y: 52.5 } });
  c.add({ type: 'gate', keyId: 'k2', from: { x: 58, y: 48.5 }, to: { x: 58, y: 52.5 } });
  c.finish(60, 49, 63, 52);
  c.star(cx, cy - 7).star(56, 15.4).star(51.6, 49.2);
  return c.build();
};

// ---------------------------------------------------------------------------
// 3-2 Lily Pads — a pond of round leaves that sink once you have stood on them. Every leaf holds
// a dewdrop (crystal), so the next hop is always ready: find a rhythm and never look back.
// ---------------------------------------------------------------------------
const leaf = (c: Course, x: number, y: number, r = 2.1): void => {
  c.add({ type: 'leaf', pos: { x, y }, radius: r }, crystalAt(x, y));
  c.via([x, y, 0.9]);
};
export const lilyPads = (): LevelDef => {
  const c = new Course({ id: 302, chapter: 3, name: 'Lily Pads', theme: 'fairy', unlockHop: true, parTime: 45, width: 62, height: 54 });
  const w = 3.0;
  // 1) A first row of leaves, close together.
  c.pad(4, 9, E).lane([{ x: 4, y: 9.5 }, { x: 10, y: 9.5 }], w);
  for (const [x, y] of [[14, 9], [20, 7], [26, 10], [32, 8]] as const) leaf(c, x, y);
  c.lane([{ x: 36, y: 9 }, { x: 44, y: 9.5 }], w);
  c.pad(46, 9, S);
  // 2) A floating flower carries you over the deep water.
  c.lane([{ x: 46.5, y: 10 }, { x: 46.5, y: 13 }], w);
  const p = ferry(c, 0, { x: 46.5, y: 14.5 }, 0, 1, 9, 3.0);
  c.lane([p, { x: 46.5, y: 34 }], w);
  c.pad(46, 35, W);
  // 3) The wide pond. The leaves swing out and back; straight over the middle there are only two.
  c.lane([{ x: 45, y: 35.5 }, { x: 40, y: 35.5 }], w);
  c.fork(
    () => {
      for (const [x, y] of [[36, 38], [36, 44], [31, 48], [25, 49], [19, 47], [15, 42.5], [13, 37]] as const) leaf(c, x, y);
    },
    () => {
      for (const [x, y] of [[36, 33], [30.5, 33], [25, 34], [20, 34], [15, 33]] as const) leaf(c, x, y, 1.9);
    },
  );
  c.lane([{ x: 12, y: 33.5 }, { x: 6, y: 33.5 }], w);
  c.finish(3, 32, 6, 35);
  c.star(20, 5.2).star(44.4, 20).star(25, 50.8);
  return c.build();
};

// ---------------------------------------------------------------------------
// 3-6 Topsy Grove — night among the trees. The path keeps changing between plain and purple ice,
// so your hands have to change with it; bouncy mushrooms wait where you turn the wrong way.
// ---------------------------------------------------------------------------
export const topsyGrove = (): LevelDef => {
  const c = new Course({ id: 306, chapter: 3, name: 'Topsy Grove', theme: 'fairy', unlockHop: true, parTime: 40, width: 62, height: 50, dark: true });
  const w = 3.6;
  // 1) One bend plain, one bend purple.
  const s1 = [{ x: 4, y: 8.5 }, { x: 11, y: 8.5 }, { x: 18, y: 6 }, { x: 25, y: 10 }, { x: 32, y: 6 }, { x: 39, y: 10 }, { x: 47, y: 8.5 }];
  c.pad(4, 8, E).lane(s1, w).wisps(s1);
  c.paint([{ x: 22, y: 8 }, { x: 25, y: 10 }, { x: 28.5, y: 8 }], 5, TileType.CurseIce);
  c.paint([{ x: 36, y: 8.2 }, { x: 39, y: 10 }, { x: 43, y: 9 }], 5, TileType.CurseIce);
  // 2) The grove: trunks to round, a purple heart in the middle.
  c.pad(49, 8, S);
  c.lane([{ x: 49, y: 9 }, { x: 49, y: 16 }], w);
  c.b.disk(46, 23, 9, TileType.Ice);
  c.b.disk(46, 23, 4.6, TileType.CurseIce);
  for (const [x, y, r] of [[52, 21, 1.6], [46, 17.5, 1.3], [40.5, 21, 1.5], [46, 28.6, 1.4]] as const) c.b.disk(x, y, r, TileType.Void);
  c.add(bumper(46, 23, 0.6), bumper(43.4, 25, 0.5), bumper(48.8, 24.8, 0.5));
  c.via([49, 17.5], [49, 20.5], [46.4, 21], [43.6, 22.4], [40.8, 25], [38, 28]);
  c.lane([{ x: 40, y: 27.5 }, { x: 36, y: 31 }, { x: 35, y: 36 }], w);
  c.wisps([{ x: 49, y: 12 }, { x: 49, y: 19 }, { x: 42, y: 22 }, { x: 40, y: 27 }, { x: 35, y: 35 }], 5);
  // 3) Quick changes, two hops, then out of the wood.
  c.pad(35, 37, S);
  const s3 = [{ x: 35, y: 37 }, { x: 35, y: 42 }, { x: 31, y: 45.5 }, { x: 25, y: 45 }, { x: 18, y: 42.5 }, { x: 11, y: 45 }, { x: 5, y: 45 }];
  c.lane(s3, w).wisps(s3);
  c.paint([{ x: 28, y: 45.5 }, { x: 24.5, y: 45 }], 5, TileType.CurseIce);
  c.paint([{ x: 19, y: 42.6 }, { x: 15, y: 43.4 }], 5, TileType.CurseIce);
  c.gap(22, 44, -1, -0.35);
  c.finish(2, 43, 5, 46);
  c.star(39, 11.2).star(53.4, 25).star(18, 41.2);
  return c.build();
};

// ---------------------------------------------------------------------------
// 3-9 Hollow Roots — down into the dark for a key, along roots that crumble behind you, and back
// out through a gate that was in plain sight all the time.
// ---------------------------------------------------------------------------
export const hollowRoots = (): LevelDef => {
  const c = new Course({ id: 309, chapter: 3, name: 'Hollow Roots', theme: 'fairy', unlockHop: true, parTime: 45, width: 60, height: 50, dark: true });
  const w = 3.0;
  // 1) The hollow: the way on is locked, the key lies at the end of the root loop below.
  c.pad(4, 10, E).lane([{ x: 4, y: 10.5 }, { x: 13, y: 10.5 }], w);
  c.b.disk(19, 10.5, 6, TileType.Ice);
  c.b.disk(19, 9, 1.8, TileType.Void);
  const root = [{ x: 16.5, y: 15 }, { x: 13.5, y: 19 }, { x: 13.5, y: 24 }, { x: 18, y: 27.5 }, { x: 23.5, y: 25 }, { x: 24, y: 19.5 }, { x: 22, y: 14.5 }];
  c.via([14.5, 12.2]).lane(root, w).wisps(root, 6);
  c.paint(root.slice(1, 6), 4, TileType.CrackedIce);
  c.add({ type: 'key', id: 'k', pos: { x: 18, y: 27.4 } });
  c.add(spike(13.4, 21.5, 2.4, 0.7, 0.2), spike(24.2, 22, 2.4, 0.7, 0.6));
  c.via([22.4, 12], [24, 10.5]);
  c.lane([{ x: 24, y: 10.5 }, { x: 37, y: 10.5 }], w);
  c.add({ type: 'gate', keyId: 'k', from: { x: 28, y: 8 }, to: { x: 28, y: 13 } });
  // 2) Down the main root: blooms on the inside of every bend.
  c.pad(38, 10, S);
  const down = [{ x: 38.5, y: 11 }, { x: 38.5, y: 16 }, { x: 42.5, y: 20.5 }, { x: 42, y: 26 }, { x: 37, y: 30 }, { x: 37, y: 36 }];
  c.lane(down, w).wisps(down, 6);
  c.add(spike(41.4, 20.9, 2.2, 0.7, 0), spike(38.2, 30.3, 2.2, 0.7, 0.4));
  c.gap(37, 33, 0, 1);
  // 3) The last roots are thin: weave west and keep moving.
  c.pad(37, 38, W);
  const out = [{ x: 37, y: 38.5 }, { x: 31, y: 39 }, { x: 26, y: 42.5 }, { x: 20, y: 41 }, { x: 14, y: 37 }, { x: 8, y: 38.5 }, { x: 5, y: 38.5 }];
  c.lane(out, w).wisps(out, 6);
  c.paint(out.slice(1, 5), 4, TileType.CrackedIce);
  c.gap(23, 42, -1, -0.2);
  c.finish(2, 37, 5, 40);
  c.star(19, 5.4).star(43.4, 22.5).star(12.6, 38.2);
  return c.build();
};

// ---------------------------------------------------------------------------
// 3-13 Elder Tree — climb the great tree in one long spiral of boughs to the very top, then
// race down the other way round on a slide of blue ice.
// ---------------------------------------------------------------------------
export const elderTree = (): LevelDef => {
  const cx = 26;
  const cy = 26;
  const c = new Course({ id: 313, chapter: 3, name: 'Elder Tree', theme: 'fairy', unlockHop: true, parTime: 48, width: 56, height: 56, tree: { pos: { x: cx, y: cy }, radius: 23 } });
  const TURN = Math.PI * 2;
  const pt = (a: number, r: number): Vec2 => ({ x: +(cx + Math.cos(a) * r).toFixed(2), y: +(cy + Math.sin(a) * r).toFixed(2) });
  const rUp = (a: number): number => 21 - (12 * (a - W)) / TURN;
  /** Points from angle a to b along a spiral arm. */
  const arm = (r: (a: number) => number, a: number, b: number): Vec2[] => {
    const n = Math.max(2, Math.round(Math.abs(b - a) / 0.32));
    return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n).map((q) => pt(q, r(q)));
  };
  const padAt = (p: Vec2, facing: number): void => void c.pad(Math.round(p.x), Math.round(p.y), facing);
  const w = 3.2;
  // --- Up: clockwise, inwards. Blooms on alternate sides of the bough, two broken spots.
  const top = W + 7.75;
  const mid = W + 3.5;
  padAt(pt(W, rUp(W)), N);
  c.lane(arm(rUp, W + 0.1, mid), w);
  padAt(pt(mid, rUp(mid)), mid + Math.PI / 2);
  c.lane([...arm(rUp, mid, top), { x: cx + 1.5, y: cy + 1 }], w);
  for (const [a, side] of [[0.8, 1], [1.25, -1], [2.6, 1], [4.6, 1], [5.4, -1]] as const) {
    const p = pt(W + a, rUp(W + a) + side * 0.75);
    c.add(spike(p.x, p.y, 2.2, 0.7, a * 0.37));
  }
  for (const a of [1.95, 6.3]) {
    const p = pt(W + a, rUp(W + a));
    c.gap(p.x, p.y, -Math.sin(W + a), Math.cos(W + a), 2, 4.4);
  }
  // --- The top.
  c.pad(cx, cy, W);
  // --- Down: the other arm, anticlockwise, outwards, on blue ice.
  const rDown = (a: number): number => rUp(a) - 6;
  const start = W + 5.6;
  const rest = W + 2.2;
  const exit = W - 1.9;
  const down1 = [{ x: cx - 2, y: cy - 1 }, ...arm(rDown, start, rest)];
  c.lane(down1, w);
  c.paint(arm(rDown, start - 0.9, rest + 0.35), 4, TileType.NitroIce);
  padAt(pt(rest, rDown(rest)), rest - Math.PI / 2);
  const last = arm(rDown, rest, exit);
  c.lane(last, w);
  c.paint(arm(rDown, rest - 0.3, exit + 0.35), 4, TileType.NitroIce);
  const leap = pt(W + 0.55, rDown(W + 0.55));
  c.gap(leap.x, leap.y, Math.sin(W + 0.55), -Math.cos(W + 0.55), 2, 4.4);
  const f = last[last.length - 1]!;
  c.finish(Math.round(f.x) - 2, Math.round(f.y) - 2, Math.round(f.x) + 1, Math.round(f.y) + 1);
  for (const [a, r] of [[1.95, rUp(W + 1.95) + 0.8], [6.3, rUp(W + 6.3) - 0.7], [-0.5, rDown(W - 0.5) + 1]] as const) {
    const p = pt(W + a, r);
    c.star(p.x, p.y);
  }
  c.wisps(arm(rUp, W, top), 9).wisps(arm(rDown, start, exit), 12);
  return c.build();
};

// ---------------------------------------------------------------------------
// 3-14 Starlit Crossing — connect the stars. Shooting-star lanes of blue ice run from node to
// node through the night; brake into each node, turn, and fly on.
// ---------------------------------------------------------------------------
export const starlitCrossing = (): LevelDef => {
  const c = new Course({ id: 314, chapter: 3, name: 'Starlit Crossing', theme: 'fairy', unlockHop: true, parTime: 38, width: 66, height: 54, dark: true });
  /** Fly from node to node; gaps are given per leg as a share of the way. */
  const constellation = (nodes: Vec2[], gaps: Record<number, number>, blue: number[]): void => {
    nodes.forEach((n, i) => {
      if (i && i < nodes.length - 1) {
        c.b.disk(n.x, n.y, 3, TileType.Ice);
        c.add({ type: 'lantern', pos: { x: n.x, y: n.y } });
      }
    });
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1]!;
      const b = nodes[i]!;
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      const at = (d: number): Vec2 => ({ x: +(a.x + ((b.x - a.x) * d) / l).toFixed(2), y: +(a.y + ((b.y - a.y) * d) / l).toFixed(2) });
      c.lane([a, b], 3.2);
      if (blue.includes(i)) c.paint([at(3.4), at(l - 4.2)], 4, TileType.NitroIce);
      const g = gaps[i];
      if (g) {
        const m = at(l * g);
        c.gap(m.x, m.y, b.x - a.x, b.y - a.y);
      }
      c.add({ type: 'lantern', pos: at(l / 2) });
    }
  };
  c.pad(5, 8, E);
  constellation([{ x: 5, y: 8.5 }, { x: 18, y: 14 }, { x: 31, y: 6 }, { x: 44, y: 14 }, { x: 58, y: 9 }], { 2: 0.5 }, [2, 4]);
  c.pad(58, 9, S);
  constellation([{ x: 58.5, y: 9 }, { x: 56, y: 24 }, { x: 40, y: 20 }, { x: 28, y: 29 }, { x: 10, y: 24 }], { 1: 0.55, 4: 0.5 }, [1, 4]);
  c.add(vsaw(49, 19, 26, 2.6, 0.2));
  c.pad(9, 24, S);
  constellation([{ x: 9.5, y: 24 }, { x: 10, y: 40 }, { x: 25, y: 46 }, { x: 38, y: 36 }, { x: 56, y: 40 }], { 1: 0.5, 3: 0.5 }, [1, 2, 4]);
  c.add(vsaw(46, 34, 42, 2.8, 0.5));
  c.finish(55, 38, 58, 41);
  c.star(31, 4.2).star(27.6, 30.8).star(9, 42);
  return c.build();
};

export const world3Hand = { fireflyFerry, moonlitFerry, glowcapGauntlet, queenOfWisps, lilyPads, topsyGrove, hollowRoots, elderTree, starlitCrossing };
