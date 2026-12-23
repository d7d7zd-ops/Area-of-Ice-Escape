import { along } from '../Bot';
import { TileType } from '../types';
import { Course, type LevelDef, crystalAt, hsaw, raft } from './course';

const E = 0;
const S = Math.PI / 2;
const W = Math.PI;

/** Standard snake U-turns between rows (east end turning down, west end turning down). */
const eastTurn = (x: number, y: number): { x: number; y: number }[] => [
  { x, y }, { x: x + 5, y: y + 1.5 }, { x: x + 7, y: y + 6 }, { x: x + 5, y: y + 11 }, { x: x - 2, y: y + 14 },
];
const westTurn = (x: number, y: number): { x: number; y: number }[] => [
  { x, y }, { x: x - 4.5, y: y + 2.5 }, { x: x - 6, y: y + 7 }, { x: x - 4.5, y: y + 11.5 }, { x: x + 4, y: y + 14 },
];

// ---------------------------------------------------------------------------
// L6 — Ice Hop: the blink unlocks. Floating gaps on straights, after bends and on a diagonal:
// line up first, then hop.
// ---------------------------------------------------------------------------
const l6 = (): LevelDef => {
  const c = new Course({ id: 6, chapter: 2, name: 'Ice Hop', theme: 'rift', unlockHop: true, parTime: 34, width: 66, height: 44 });
  const w = 2.8;
  c.pad(4, 8, E).lane([{ x: 4, y: 8.5 }, ...eastTurn(52, 8.5)], w);
  c.gap(13, 8.5, 1, 0).gap(29, 8.5, 1, 0).gap(45, 8.5, 1, 0).gap(59, 16, 0, 1, 1.8);
  c.pad(48, 22, W).lane(
    [{ x: 48, y: 22.5 }, { x: 40, y: 22.5 }, { x: 36, y: 25.5 }, { x: 30, y: 26.5 }, { x: 24, y: 24 }, { x: 18, y: 22.5 }, ...westTurn(10, 22.5)],
    w,
  );
  c.gap(43, 22.5, -1, 0, 1.8).gap(27, 25.25, -6, -2.5).gap(4.3, 29.5, 0, 1, 1.8);
  c.pad(14, 36, E).lane([{ x: 14, y: 36.5 }, { x: 58, y: 36.5 }], w);
  c.gap(22, 36.5, 1, 0).gap(38, 36.5, 1, 0).gap(54, 36.5, 1, 0);
  c.finish(58, 35, 61, 38);
  c.star(13, 7.6).star(27, 26.3).star(54, 37.4);
  return c.build();
};

// ---------------------------------------------------------------------------
// L7 — Thin Crust: long single-file channels of cracked ice. No circling to re-aim — a stray
// line can only be saved with a hop.
// ---------------------------------------------------------------------------
const l7 = (): LevelDef => {
  const c = new Course({ id: 7, chapter: 2, name: 'Thin Crust', theme: 'rift', unlockHop: true, parTime: 38, width: 66, height: 46 });
  const w = 2.4;
  const r1 = [{ x: 4, y: 8.5 }, { x: 12, y: 8.5 }, { x: 18, y: 6 }, { x: 24, y: 6 }, { x: 30, y: 10 }, { x: 36, y: 11 }, { x: 42, y: 8 }, { x: 50, y: 8.5 }];
  c.pad(4, 8, E).fork(
    () => c.lane([...r1, ...eastTurn(50, 8.5).slice(1)], w),
    () => c.go(...along([...r1.slice(0, -1), { x: 47.4, y: 8.1 }])).rungs(48, 7.5),
  );
  c.paint(r1.slice(1), 3.4, TileType.CrackedIce);
  c.pad(48, 22, W);
  const r2 = [{ x: 48, y: 22.5 }, { x: 10, y: 22.5 }, { x: 5.5, y: 25 }, { x: 4, y: 29.5 }];
  c.lane([...r2, { x: 5.5, y: 34 }, { x: 14, y: 36.5 }], w);
  c.paint([{ x: 43, y: 22.5 }, ...r2.slice(1)], 3.4, TileType.CrackedIce);
  c.gap(36, 22.5, -1, 0).gap(18, 22.5, -1, 0);
  c.pad(14, 36, E);
  const r3 = [{ x: 14, y: 36.5 }, { x: 22, y: 36.5 }, { x: 26, y: 33 }, { x: 32, y: 33 }, { x: 36, y: 36.5 }, { x: 40, y: 40 }, { x: 46, y: 40 }, { x: 50, y: 36.5 }, { x: 58, y: 36.5 }];
  c.lane(r3, w);
  c.paint(r3.slice(1, 8), 3.4, TileType.CrackedIce);
  c.gap(43, 40, 1, 0);
  c.finish(58, 35, 61, 38);
  c.star(24, 5.3).star(27, 23.4).star(29, 32.3);
  return c.build();
};

// ---------------------------------------------------------------------------
// L8 — Crystal Chain: island hopping where every landing pad holds a crystal, then mid-air
// crystals for double and triple blinks over open sky.
// ---------------------------------------------------------------------------
const l8 = (): LevelDef => {
  const c = new Course({ id: 8, chapter: 2, name: 'Crystal Chain', theme: 'rift', unlockHop: true, parTime: 35, width: 62, height: 42 });
  const w = 2.2;
  c.pad(4, 8, E);
  c.rect(6, 7, 7, 9, TileType.Ice);
  for (let k = 0; k < 6; k++) {
    const x0 = 10 + k * 5;
    c.rect(x0, 7, x0 + 2, 9, TileType.Ice);
    c.add(crystalAt(x0 + 1.5, 8.5));
  }
  c.via([20, 8.5, 0.5], [40, 8.5, 0.5]);
  c.rect(40, 7, 43, 9, TileType.Ice);
  c.lane([{ x: 42, y: 8.5 }, ...eastTurn(48, 8.5)], w);
  c.pad(44, 22, W).lane([{ x: 44, y: 22.5 }, ...westTurn(8, 22.5)], w);
  // Two mid-air double blinks (3-tile voids: two 2.2 blinks leave ~1.4 tiles of slack).
  c.rect(34, 21, 36, 24, TileType.Void).add(crystalAt(35.6, 22.5));
  c.rect(16, 21, 18, 24, TileType.Void).add(crystalAt(17.6, 22.5));
  c.pad(12, 36, E);
  // Triple blink over a 5-tile void.
  c.lane([{ x: 12, y: 36.5 }, { x: 28, y: 36.5 }], w);
  c.rect(27, 35, 29, 37, TileType.Ice);
  c.add(crystalAt(31.3, 36.5), crystalAt(33.3, 36.5));
  c.rect(35, 35, 38, 37, TileType.Ice);
  c.lane([{ x: 38, y: 36.5 }, { x: 56, y: 36.5 }], w);
  c.finish(56, 35, 59, 38);
  c.star(21.5, 7.4).star(35.6, 21.6).star(32.5, 37.0);
  return c.build();
};

// ---- Raft riding helpers for the reference bot ----------------------------------------------
type W = import('../EntityWorld').EntityWorld;
type P = import('../../physics/PlayerPhysics').PlayerPhysics;
const headingNear = (p: P, a: number, tol = 0.3): boolean => Math.abs(Math.atan2(Math.sin(p.heading - a), Math.cos(p.heading - a))) < tol;
const raftOf = (w: W, i: number): { x: number; y: number } => w.rafts[i]!.pos;

// ---------------------------------------------------------------------------
// L9 — Drifting Rafts (benchmark level).
//  S1: a 3.0 raft shuttles over a gap (4 s cycle) — you cannot stop on it, so circle the deck.
//  S2: a 2.8 raft carries you toward a shore guarded by a patrolling saw — blink over it.
//  S3: two rafts pass in opposite directions with a ~1.2 s crossing window — switch decks.
//  S4: cracked runway, a crystal and two blinks to the line.
// Deck sizes are ≥2.8 because the minimum turning circle (Ø 2.48) must fit on the raft.
// ---------------------------------------------------------------------------
const l9 = (): LevelDef => {
  const c = new Course({ id: 9, chapter: 2, name: 'Drifting Rafts', theme: 'rift', unlockHop: true, parTime: 46, width: 66, height: 46 });
  const w = 2.2;
  // S1
  const cy1 = 8.5;
  c.pad(4, 8, E).lane([{ x: 4, y: 8.5 }, { x: 14, y: 8.5 }], w);
  // Snow dock: stand still here and step aboard when the raft arrives.
  c.rect(12, 7, 14, 9, TileType.Snow);
  c.add(raft(3.0, { x: 16.5, y: cy1 }, { x: 20.5, y: cy1 }, 4 / 1.4, 1.0, 0.2));
  c.go(
    { to: { x: 30, y: 8.5 }, until: (wd, p) => p.pos.x >= raftOf(wd, 0).x - 0.45 && !!wd.raftAt(p.pos.x, p.pos.y) },
    { raftOrbit: true, until: (wd, p) => raftOf(wd, 0).x > 20.3 && headingNear(p, 0) },
    { to: { x: 30, y: 8.5 }, until: (_wd, p) => p.pos.x > 24 },
  );
  c.rect(22, 7, 24, 9, TileType.Ice);
  c.lane([{ x: 23, y: 8.5 }, ...eastTurn(50, 8.5)], w);
  c.star(18.5, cy1 - 2.1);
  // S2
  const cy2 = 22.5;
  c.pad(48, 22, W).lane([{ x: 48, y: 22.5 }, { x: 45, y: 22.5 }], w);
  c.rect(44, 21, 46, 23, TileType.Snow);
  c.add(raft(2.8, { x: 42.6, y: cy2 }, { x: 33.2, y: cy2 }, 2.5, 0.8, 0.077));
  c.add({ type: 'saw', waypoints: [{ x: 31, y: 19 }, { x: 31, y: 25 }], speed: 2.2, radius: 0.45 });
  c.go(
    { to: { x: 20, y: 22.5 }, until: (wd, p) => p.pos.x <= raftOf(wd, 1).x + 0.45 && !!wd.raftAt(p.pos.x, p.pos.y) },
    { raftOrbit: true, until: (wd, p) => raftOf(wd, 1).x < 33.4 && headingNear(p, Math.PI) },
    { to: { x: 20, y: 22.5 }, until: (_wd, p) => p.pos.x < 28 },
  );
  c.rect(27, 21, 29, 23, TileType.Ice);
  c.lane([{ x: 28, y: 22.5 }, ...westTurn(10, 22.5)], w);
  c.star(37.5, cy2 + 1.1);
  // S3: deck switch
  const cyA = 36.5;
  const cyB = cyA + 3;
  c.pad(14, 36, E).lane([{ x: 14, y: 36.5 }, { x: 20, y: 36.5 }], w);
  c.rect(18, 35, 20, 37, TileType.Snow);
  c.add(raft(3.0, { x: 22.5, y: cyA }, { x: 30.5, y: cyA }, 2.5, 0.6, 0.567), raft(3.0, { x: 30.5, y: cyB }, { x: 38.5, y: cyB }, 2.5, 0.6, 0.067));
  c.go(
    { to: { x: 40, y: 36.5 }, until: (wd, p) => p.pos.x >= raftOf(wd, 2).x - 0.45 && !!wd.raftAt(p.pos.x, p.pos.y) },
    { raftOrbit: true, until: (wd, p) => raftOf(wd, 2).x > 30.2 && Math.abs(raftOf(wd, 3).x - 30.5) < 0.4 && headingNear(p, Math.PI / 2) },
    { follow: (wd) => ({ x: raftOf(wd, 3).x, y: cyB + 4 }), until: (_wd, p) => p.pos.y >= cyB - 0.6 },
    { raftOrbit: true, until: (wd, p) => raftOf(wd, 3).x > 38.3 && headingNear(p, 0) },
    { to: { x: 48, y: cyB }, until: (_wd, p) => p.pos.x > 41 },
  );
  c.star(30.5, cyB + 2.2);
  // S4
  const y4 = cyB;
  c.pad(42, Math.round(y4), E);
  c.lane([{ x: 40, y: y4 }, { x: 62, y: y4 }], w);
  c.paint([{ x: 45, y: y4 }, { x: 57, y: y4 }], 3, TileType.CrackedIce);
  c.gap(47, y4, 1, 0).gap(52, y4, 1, 0);
  c.add(crystalAt(49.5, y4));
  c.finish(58, Math.round(y4) - 2, 61, Math.round(y4) + 1);
  return c.build();
};

// ---------------------------------------------------------------------------
// L10 — Rift Escape: thin-ice gaps, a long cramped raft ride, then three crystals in a row.
// ---------------------------------------------------------------------------
const l10 = (): LevelDef => {
  const c = new Course({ id: 10, chapter: 2, name: 'Rift Escape', theme: 'rift', unlockHop: true, parTime: 45, width: 70, height: 46 });
  const w = 2.0;
  // S1: narrow cracked channel with gaps.
  const r1 = [{ x: 4, y: 8.5 }, { x: 12, y: 8.5 }, { x: 18, y: 6 }, { x: 26, y: 6 }, { x: 32, y: 9.5 }, { x: 40, y: 10 }, { x: 52, y: 8.5 }];
  c.pad(4, 8, E).lane([...r1, ...eastTurn(52, 8.5).slice(1)], 2.3);
  c.paint(r1.slice(1), 3, TileType.CrackedIce);
  c.gap(22, 6, 1, 0).gap(42, 9.8, 1, -0.1, 1.8);
  // S2: long cramped raft ride, then three crystals in a row.
  const cy = 22.5;
  c.pad(50, 22, W).lane([{ x: 50, y: 22.5 }, { x: 47, y: 22.5 }], w);
  c.rect(46, 21, 48, 23, TileType.Snow);
  c.add(raft(2.8, { x: 44.6, y: cy }, { x: 30.4, y: cy }, 2.2, 0.8));
  c.add(hsaw(cy - 2.4, 44, 30, 2.2, 0.5));
  c.go(
    { to: { x: 20, y: 22.5 }, until: (wd, p) => p.pos.x <= raftOf(wd, 0).x + 0.45 && !!wd.raftAt(p.pos.x, p.pos.y) },
    { raftOrbit: true, until: (wd, p) => raftOf(wd, 0).x < 30.6 && headingNear(p, Math.PI) },
    { to: { x: 0, y: 22.5 }, until: (_wd, p) => p.pos.x < 26.5 },
  );
  c.rect(27, 21, 28, 23, TileType.Ice);
  // Three islands, each with a crystal: blink, grab, blink, grab, blink.
  for (let k = 0; k < 3; k++) {
    const a = 22 - k * 5;
    c.rect(a, 21, a + 2, 23, TileType.Ice);
    c.add(crystalAt(a + 1.5, 22.5));
  }
  c.rect(6, 21, 9, 23, TileType.Ice);
  c.via([7, 22.5, 0.6]);
  c.lane([{ x: 7, y: 22.5 }, { x: 4.5, y: 25.5 }, { x: 4, y: 29.5 }, { x: 5.5, y: 34 }, { x: 12, y: 36.5 }], w);
  // S3: cracked sprint with a mid-air double blink to the line.
  c.pad(12, 36, E);
  c.lane([{ x: 12, y: 36.5 }, { x: 30, y: 36.5 }, { x: 36, y: 33.5 }, { x: 44, y: 33.5 }], w);
  c.paint([{ x: 16, y: 36.5 }, { x: 30, y: 36.5 }, { x: 36, y: 33.5 }, { x: 44, y: 33.5 }], 3, TileType.CrackedIce);
  c.gap(24, 36.5, 1, 0);
  c.rect(44, 32, 47, 35, TileType.Void).add(crystalAt(46.4, 33.5));
  c.lane([{ x: 48, y: 33.5 }, { x: 62, y: 33.5 }], w);
  c.rect(48, 32, 49, 34, TileType.Ice);
  c.finish(62, 32, 65, 35);
  c.star(26, 5.2).star(37.5, cy - 1.2).star(17, 21.4);
  return c.build();
};

export const chapter2Defs: LevelDef[] = [l6(), l7(), l8(), l9(), l10()];
void S;
