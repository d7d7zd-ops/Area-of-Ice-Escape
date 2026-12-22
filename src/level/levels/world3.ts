import { TileType, type Vec2 } from '../types';
import type { EntityWorld } from '../EntityWorld';
import type { PlayerPhysics } from '../../physics/PlayerPhysics';
import { Course, type LevelDef, crystalAt, hsaw, laser, loopSaw, raft, ring, spike, vsaw } from './course';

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

export const world3Hand = { fireflyFerry, moonlitFerry, glowcapGauntlet, queenOfWisps };
