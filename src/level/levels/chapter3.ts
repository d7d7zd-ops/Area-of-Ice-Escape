import { TileType } from '../types';
import { Course, type LevelDef, bumper, crystalAt, laser, ring, spike, vsaw } from './course';

const E = 0;
const S = Math.PI / 2;
const W = Math.PI;
const N = -Math.PI / 2;

const eastTurn = (x: number, y: number): { x: number; y: number }[] => [
  { x, y }, { x: x + 5, y: y + 1.5 }, { x: x + 7, y: y + 6 }, { x: x + 5, y: y + 11 }, { x: x - 2, y: y + 14 },
];
const westTurn = (x: number, y: number): { x: number; y: number }[] => [
  { x, y }, { x: x - 4.5, y: y + 2.5 }, { x: x - 6, y: y + 7 }, { x: x - 4.5, y: y + 11.5 }, { x: x + 4, y: y + 14 },
];
type P = import('../../physics/PlayerPhysics').PlayerPhysics;
const headingNear = (p: P, a: number, tol = 0.35): boolean => Math.abs(Math.atan2(Math.sin(p.heading - a), Math.cos(p.heading - a))) < tol;

// ---------------------------------------------------------------------------
// L11 — Nitro Drift: long sweepers on Nitro Ice (7.5 tiles/s, wide 2.26 turning radius).
// Brake points don't exist — turn in early from the outside, clip the apex, drift out wide.
// ---------------------------------------------------------------------------
const l11 = (): LevelDef => {
  const c = new Course({ id: 11, chapter: 3, name: 'Nitro Drift', theme: 'magma', unlockHop: true, parTime: 38, width: 84, height: 48 });
  const w = 2.6;
  const r1 = [{ x: 4, y: 8.5 }, { x: 10, y: 8.5 }, { x: 17, y: 12.5 }, { x: 24, y: 8.5 }, { x: 31, y: 4.5 }, { x: 38, y: 8.5 }, { x: 45, y: 12.5 }, { x: 52, y: 8.5 }, { x: 58, y: 8.5 }];
  c.pad(4, 8, E).lane([...r1, ...eastTurn(58, 8.5).slice(1)], w).guide(r1.slice(1), w);
  c.paint(r1.slice(1, 8), 3.4, TileType.NitroIce);
  const r2 = [{ x: 56, y: 22.5 }, { x: 48, y: 22.5 }, { x: 43, y: 18.5 }, { x: 38, y: 22.5 }, { x: 33, y: 26.5 }, { x: 28, y: 22.5 }, { x: 22, y: 22.5 }, { x: 17, y: 19 }, { x: 10, y: 22.5 }];
  c.pad(56, 22, W).lane([...r2, ...westTurn(10, 22.5).slice(1)], w).guide(r2, w);
  c.paint(r2.slice(1, 8), 3.4, TileType.NitroIce);
  const r3 = [{ x: 14, y: 36.5 }, { x: 24, y: 36.5 }, { x: 33, y: 41 }, { x: 45, y: 42 }, { x: 55, y: 38 }, { x: 62, y: 33 }, { x: 70, y: 33 }, { x: 78, y: 33 }];
  c.pad(14, 36, E).lane(r3, w).guide(r3, w);
  c.paint(r3.slice(1, 7), 3.4, TileType.NitroIce);
  c.add(spike(45, 40.6, 2.2, 0.7, 0), spike(62.5, 34.4, 2.2, 0.7, 0.5));
  c.finish(78, 31, 81, 35);
  c.star(31, 3.5).star(43, 17.4).star(45, 43.3);
  return c.build();
};

// ---------------------------------------------------------------------------
// L12 — Pinball Ice: right-angled dead ends. Hit the bumper at 45° to kick out 90° (with a
// 1.15× speed burst) and thread the rotating beams.
// ---------------------------------------------------------------------------
const D = 0.34 + 0.8; // contact distance: 85% visual radius + bumper radius 0.8
const K = +(D * Math.SQRT1_2).toFixed(3);
const l12 = (): LevelDef => {
  const c = new Course({ id: 12, chapter: 3, name: 'Pinball Ice', theme: 'magma', unlockHop: true, parTime: 30, width: 72, height: 36 });
  const w = 2.4;
  // Leg 1 east → bumper → south.
  c.pad(4, 8, E).lane([{ x: 4, y: 8.5 }, { x: 30, y: 8.5 }], w);
  c.add(laser(18, 4.6, 4.6, 2, 1.3));
  c.rect(29, 6, 34, 10, TileType.Ice).add(bumper(31.5 + K, 8.5 - K, 0.8));
  c.go({ to: { x: 45, y: 8.5 }, until: (_w, p) => headingNear(p, S, 0.6) });
  c.lane([{ x: 31.5, y: 10 }, { x: 31.5, y: 23 }], w);
  c.add(laser(35.2, 16, 4.4, 1, 2.0));
  c.pad(32, 24, S);
  // Leg 2 south → bumper → east through two beam pairs → bumper → north.
  c.b.corridor([{ x: 31.5, y: 25 }, { x: 31.5, y: 29 }], w, TileType.Ice, TileType.Void);
  c.rect(29, 28, 34, 33, TileType.Ice).add(bumper(31.5 - K, 30.5 + K, 0.8));
  c.via([31.5, 26.5, 0.3]);
  c.go({ to: { x: 31.5, y: 40 }, until: (_w, p) => headingNear(p, E, 0.6) });
  c.lane([{ x: 34, y: 30.5 }, { x: 56, y: 30.5 }], w);
  c.add(laser(40, 26.6, 4.6, 2, 1.5), laser(49, 34.4, 4.6, 2, -1.5));
  c.rect(55, 28, 60, 33, TileType.Ice).add(bumper(57.5 + K, 30.5 + K, 0.8));
  c.go({ to: { x: 70, y: 30.5 }, until: (_w, p) => headingNear(p, N, 0.6) });
  c.lane([{ x: 57.5, y: 28 }, { x: 57.5, y: 15 }], w);
  c.pad(58, 14, N);
  // Leg 3 north → bumper → east to the line.
  c.b.corridor([{ x: 57.5, y: 12 }, { x: 57.5, y: 9 }], w, TileType.Ice, TileType.Void);
  c.rect(55, 5, 60, 10, TileType.Ice).add(bumper(57.5 - K, 8.5 - K, 0.8));
  c.via([57.5, 12, 0.3]);
  c.go({ to: { x: 57.5, y: 0 }, until: (_w, p) => headingNear(p, E, 0.6) });
  c.lane([{ x: 60, y: 8.5 }, { x: 67, y: 8.5 }], w);
  c.finish(66, 7, 69, 10);
  c.star(18, 9.6).star(29.5, 32.6).star(44.5, 29.4);
  return c.build();
};

// ---------------------------------------------------------------------------
// L13 — Clockwork: three round plazas, each with a slow 4-arm inner rotor and a long, fast
// counter-rotating outer rotor. Skirt the rim, or cut inside — and blink through the beams.
// ---------------------------------------------------------------------------
const l13 = (): LevelDef => {
  const c = new Course({ id: 13, chapter: 3, name: 'Clockwork', theme: 'magma', unlockHop: true, parTime: 35, width: 82, height: 50 });
  const R = 7.5;
  const plaza = (cx: number, cy: number, dir: 1 | -1, north: boolean, phase: number): void => {
    c.b.disk(cx, cy, R, TileType.Ice);
    c.add(laser(cx, cy, 3.2, 4, 0.8 * dir, phase), laser(cx, cy, 7.3, 2, -0.9 * dir, phase + Math.PI / 4));
    const a0 = dir > 0 ? Math.PI : 0;
    const a1 = dir > 0 ? (north ? Math.PI * 2 : 0) : north ? -Math.PI : Math.PI;
    const arc = ring(cx, cy, 5.4, a0, a1, 14);
    c.add(crystalAt(arc[7]!.x, arc[7]!.y));
    c.go(...arc.slice(1).map((to) => ({ to, r: 1.1 })));
  };
  const link = (x0: number, x1: number, y: number, padX: number, facing: number): void => {
    c.lane([{ x: x0, y: y + 0.5 }, { x: x1, y: y + 0.5 }], 2.2, TileType.Ice, { route: false });
    c.pad(padX, y, facing);
  };
  // Row 1, eastbound.
  c.pad(4, 12, E).lane([{ x: 4, y: 12.5 }, { x: 10, y: 12.5 }], 2.2);
  plaza(16, 12, 1, true, 0);
  link(22, 33, 12, 28, E);
  plaza(40, 12, 1, false, 0.6);
  // U-turn down the east side, around a lone rotor.
  c.lane([{ x: 46, y: 12.5 }, { x: 56, y: 12.5 }, { x: 62, y: 16 }, { x: 64, y: 24 }, { x: 62, y: 32 }, { x: 56, y: 36.5 }], 2.4);
  c.add(laser(68.5, 24, 4.8, 1, 1.2));
  c.pad(54, 36, W);
  // Row 2, westbound.
  c.lane([{ x: 54, y: 36.5 }, { x: 46, y: 36.5 }], 2.2);
  plaza(40, 36, -1, true, 1.2);
  link(33, 22, 36, 28, W);
  plaza(16, 36, -1, false, 1.8);
  c.lane([{ x: 10, y: 36.5 }, { x: 4, y: 36.5 }], 2.2);
  c.finish(2, 35, 5, 38);
  c.star(16, 12 - 4.4).star(40, 12 + 1.9).star(40, 36 - 6.8);
  return c.build();
};

// ---------------------------------------------------------------------------
// L14 — Avalanche Run: a wall of ice chases every segment. Checkpoints give 1.5 s to breathe;
// circling to stall is not an option.
// ---------------------------------------------------------------------------
const l14 = (): LevelDef => {
  const c = new Course({ id: 14, chapter: 3, name: 'Avalanche Run', theme: 'magma', unlockHop: true, parTime: 42, width: 66, height: 46 });
  const w = 2.2;
  const r1 = [{ x: 4, y: 8.5 }, { x: 14, y: 8.5 }, { x: 20, y: 5.5 }, { x: 26, y: 8.5 }, { x: 32, y: 11.5 }, { x: 38, y: 8.5 }, { x: 52, y: 8.5 }];
  c.pad(4, 8, E).lane([...r1, ...eastTurn(52, 8.5).slice(1)], w);
  c.gap(44, 8.5, 1, 0);
  c.add({ type: 'avalanche', startPos: { x: -1, y: 8.5 }, direction: { x: 1, y: 0 }, speed: 4.3, triggerCheckpointId: 0, width: 9 });
  const r2 = [{ x: 50, y: 22.5 }, { x: 40, y: 22.5 }, { x: 34, y: 19.5 }, { x: 28, y: 22.5 }, { x: 22, y: 25.5 }, { x: 16, y: 22.5 }, { x: 10, y: 22.5 }];
  c.pad(50, 22, W).lane([...r2, ...westTurn(10, 22.5).slice(1)], w);
  c.paint(r2.slice(1, 6), 3, TileType.CrackedIce);
  c.gap(45, 22.5, -1, 0);
  c.add({ type: 'avalanche', startPos: { x: 57, y: 22.5 }, direction: { x: -1, y: 0 }, speed: 4.4, triggerCheckpointId: 1, width: 9 });
  c.pad(14, 36, E).lane([{ x: 14, y: 36.5 }, { x: 24, y: 36.5 }, { x: 30, y: 39 }, { x: 36, y: 36.5 }, { x: 58, y: 36.5 }], w);
  c.gap(42, 36.5, 1, 0).gap(52, 36.5, 1, 0);
  c.add(crystalAt(48, 36.5));
  c.add(bumper(30, 37.2, 0.45));
  c.add({ type: 'avalanche', startPos: { x: 7, y: 36.5 }, direction: { x: 1, y: 0 }, speed: 4.6, triggerCheckpointId: 2, width: 9 });
  c.finish(58, 35, 61, 38);
  c.star(20, 4.6).star(22, 26.4).star(48, 35.4);
  return c.build();
};

// ---------------------------------------------------------------------------
// L15 — Frost Nightmare: nitro into reversed-steering curse ice, mid-air crystal blinks,
// crossing beams, a saw gate, and a triple blink into a final curse slalom.
// ---------------------------------------------------------------------------
const l15 = (): LevelDef => {
  const c = new Course({ id: 15, chapter: 3, name: 'Frost Nightmare', theme: 'magma', unlockHop: true, parTime: 45, width: 84, height: 46 });
  const w = 2.2;
  // S1: nitro → curse zigzag → double blink.
  const r1 = [{ x: 4, y: 8.5 }, { x: 24, y: 8.5 }, { x: 28, y: 6 }, { x: 32, y: 8.5 }, { x: 36, y: 11 }, { x: 40, y: 8.5 }, { x: 43, y: 8.5 }];
  c.pad(4, 8, E).lane(r1, w);
  c.paint([{ x: 7, y: 8.5 }, { x: 23, y: 8.5 }], 3, TileType.NitroIce);
  c.paint(r1.slice(1, 6), 3.2, TileType.CurseIce);
  c.rect(44, 6, 47, 11, TileType.Void).add(crystalAt(45.6, 8.5));
  c.rect(48, 7, 50, 9, TileType.Ice);
  c.lane([{ x: 49, y: 8.5 }, ...eastTurn(54, 8.5)], w);
  // S2: beams and a curse kink.
  const r2 = [{ x: 52, y: 22.5 }, { x: 30, y: 22.5 }, { x: 26, y: 20 }, { x: 20, y: 22.5 }, { x: 10, y: 22.5 }];
  c.pad(52, 22, W).lane([...r2, ...westTurn(10, 22.5).slice(1)], w);
  c.add(laser(41, 18.8, 4.6, 2, 1.4), laser(16, 26.2, 4.6, 3, -1.0));
  c.paint(r2.slice(1, 4), 3.2, TileType.CurseIce);
  // S3: saw gate and nitro to the last checkpoint.
  c.pad(14, 36, E).lane([{ x: 14, y: 36.5 }, { x: 44, y: 36.5 }], w, TileType.Ice, { route: false });
  c.add(vsaw(22, 35.4, 37.6, 2.2, 0), vsaw(25, 35.4, 37.6, 2.2, -3 / 5.2 / 2));
  c.via([19, 37.2, 0.6], [27, 37.2, 0.6], [34, 36.5], [40, 36.5]);
  c.paint([{ x: 28, y: 36.5 }, { x: 41, y: 36.5 }], 3, TileType.NitroIce);
  // S4: triple blink, then a curse slalom to the line.
  c.pad(44, 36, E).lane([{ x: 44, y: 36.5 }, { x: 49, y: 36.5 }], w);
  c.rect(48, 35, 49, 37, TileType.Ice);
  c.add(crystalAt(51.4, 36.5), crystalAt(53.6, 36.5));
  const r4 = [{ x: 57, y: 36.5 }, { x: 60, y: 36.5 }, { x: 64, y: 34 }, { x: 68, y: 36.5 }, { x: 72, y: 39 }, { x: 78, y: 39 }];
  c.rect(56, 35, 58, 37, TileType.Ice);
  c.lane(r4, w);
  c.paint(r4.slice(1, 5), 3.2, TileType.CurseIce);
  c.finish(77, 37, 80, 41);
  c.star(28, 5).star(26, 18.9).star(52.5, 36.0);
  return c.build();
};

export const chapter3Defs: LevelDef[] = [l11(), l12(), l13(), l14(), l15()];
