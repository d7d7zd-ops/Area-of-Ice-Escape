/**
 * Headless mechanics tests: drives LevelManager + PlayerPhysics exactly like Game.update does
 * (minus rendering) and asserts each terrain / entity behaves per spec.
 */
import { CRACK_DELAY, FIXED_DT, ICE_SPEED, NITRO_SPEED, HOP_COOLDOWN, HOP_DASH_TIME } from '../src/config/constants';
import { simStep, type SimEvent } from '../src/engine/SimCore';
import { LevelManager } from '../src/level/LevelManager';
import { validateLevel } from '../src/level/LevelValidator';
import { GhostRecorder, ghostCodec } from '../src/level/GhostRecorder';
import { generateDaily, utcDateKey } from '../src/level/DailyGenerator';
import { Assist, SKIP_DEATHS } from '../src/level/Assist';
import { solveLevel } from '../src/level/Bot';
import { GENERATED_IDS, WORLDS, getLevel, levelLabel, parOf } from '../src/level/campaign/worlds';
import { FROST_LEVELS, FrostEnergy, gradeFor } from '../src/level/FrostEnergy';
import { LESSONS, TIPS, mechanicsIn, practiceRoom, type Lesson, type Tip } from '../src/level/levels/practice';
import { Camera } from '../src/engine/Camera';
import { nitroFlow } from '../src/level/NitroFlow';
import { HALO_PERKS, NO_PERK, PERKS, TRAIL_PERKS, perkOf } from '../src/config/perks';
import { SKINS, TRAILS, type SkinId } from '../src/config/cosmetics';
import { Storage } from '../src/engine/Storage';
import { medalsFor, Progress } from '../src/level/Progress';
import { GridBuilder } from '../src/level/levels/builder';
import { TileType, stormPower, type EntityConfig, type LevelData } from '../src/level/types';
import { PlayerPhysics, type SteerInput } from '../src/physics/PlayerPhysics';

let failures = 0;
const check = (name: string, ok: boolean, info = ''): void => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  (${info})` : ''}`);
  if (!ok) failures++;
};

/** A straight 6-wide lane y∈[7,13) of `tile`, snow spawn at x 2..5. */
const lane = (tile: TileType, entities: EntityConfig[] = [], mod?: (b: GridBuilder) => void): LevelData => {
  const b = new GridBuilder(80, 20);
  b.rect(6, 7, 78, 12, tile);
  b.rect(2, 7, 5, 12, TileType.Snow);
  mod?.(b);
  return {
    id: 99, chapter: 1, name: 'T', theme: 'glacier', unlockHop: true, parTime: 99, silverMaxDeaths: 5,
    width: 80, height: 20, grid: b.grid,
    spawn: { id: 0, pos: { x: 4, y: 10 }, facing: 0 },
    checkpoints: [], entities,
  };
};

interface Sim {
  lv: LevelManager;
  p: PlayerPhysics;
  deaths: string[];
  events: SimEvent[];
  run(sec: number, input?: Partial<SteerInput>): void;
}

const sim = (level: LevelData): Sim => {
  const lv = new LevelManager();
  lv.load(level);
  const p = new PlayerPhysics();
  p.reset(level.spawn);
  p.hopUnlocked = level.unlockHop;
  const out: SimEvent[] = [];
  const s: Sim = {
    lv, p, deaths: [], events: [],
    run(sec, input = {}) {
      const steps = Math.round(sec / FIXED_DT);
      for (let i = 0; i < steps; i++) {
        const inp: SteerInput = { targetAngle: 0, turnAxis: 0, forward: false, hop: false, hopFromForward: false, intent: true, ...input };
        if (i > 0) inp.hop = false;
        simStep(lv, p, inp, FIXED_DT, out);
        for (const e of out) {
          s.events.push(e);
          if (e.kind === 'death') { s.deaths.push(e.cause); lv.state = 'playing'; return; }
        }
      }
    },
  };
  return s;
};

// ---- Spawn hold ----
{
  const s = sim(lane(TileType.Ice));
  s.run(0.5, { intent: false });
  check('spawn hold: stands still without input', s.p.pos.x === 4 && s.p.speed === 0);
}

// ---- Ice speed & turn radius ----
{
  const s = sim(lane(TileType.Ice));
  s.run(1.2);
  check('ice: constant speed', Math.abs(s.p.speed - ICE_SPEED) < 1e-6, `v=${s.p.speed.toFixed(3)}`);
  // Turn 180° with full lock and measure the lateral displacement ≈ 2R.
  const y0 = s.p.pos.y;
  s.run(Math.PI / 4.19, { targetAngle: Math.PI / 2 + 0.0001, turnAxis: 0 });
  s.run(0.37, { targetAngle: Math.PI });
  const dia = s.p.pos.y - y0;
  check('ice: 180° turn diameter ≈ 2·Rmin (2.48) + drift', dia > 2.2 && dia < 3.4, `Δy=${dia.toFixed(2)}`);
}

// ---- Snow: zero inertia ----
{
  const s = sim(lane(TileType.Ice));
  s.run(0.1, { targetAngle: Math.PI / 2 });
  s.run(FIXED_DT, { targetAngle: null });
  check('snow: stops instantly when input released', s.p.speed === 0);
}

// ---- Nitro ----
{
  const s = sim(lane(TileType.NitroIce));
  s.run(1.5);
  check('nitro: reaches 7.5 tiles/s', Math.abs(s.p.speed - NITRO_SPEED) < 1e-6, `v=${s.p.speed.toFixed(2)}`);
}

// ---- Curse ice inverts steering ----
{
  const s = sim(lane(TileType.CurseIce));
  s.run(0.8);
  const h0 = s.p.heading;
  s.run(0.1, { targetAngle: Math.PI / 2 }); // ask to turn clockwise (down)
  check('curse: steering is reversed', s.p.heading < h0 && s.p.cursed, `Δθ=${(s.p.heading - h0).toFixed(2)}`);
}

// ---- Cracked ice collapses after 0.35 s and drops a lingering skater ----
{
  const s = sim(lane(TileType.Ice, [], (b) => b.rect(8, 7, 70, 12, TileType.CrackedIce)));
  s.run(1.5);
  check('cracked: crossing at speed survives', s.deaths.length === 0 && s.lv.cracks.size > 0);
  const k = [...s.lv.cracks.values()][0]!;
  check('cracked: first tile collapsed after delay', k.phase === 'collapsed');
  // Circle tightly in place → returns onto collapsed tiles → falls.
  s.run(3, { targetAngle: null, turnAxis: 1 });
  check('cracked: circling on thin ice falls', s.deaths[0] === 'fall');
  void CRACK_DELAY;
}

// ---- Hop: distance, cooldown, crystal refill, coyote rescue ----
{
  const s = sim(lane(TileType.Ice, [{ type: 'crystal', pos: { x: 19, y: 10 } }], (b) => b.rect(14, 7, 15, 12, TileType.Void)));
  // Ride to the edge (x=14) and hop while the centre is just over the void (coyote).
  let t = 0;
  while (s.p.pos.x < 14.05 && t < 5) { s.run(FIXED_DT); t += FIXED_DT; }
  const x0 = s.p.pos.x;
  s.run(FIXED_DT, { hop: true });
  s.run(0.1);
  check('hop: coyote rescue over the gap', s.deaths.length === 0, `from x=${x0.toFixed(2)}`);
  check('hop: on cooldown after use', s.p.hopCooldown > 0 && s.p.hopCooldown <= HOP_COOLDOWN);
  s.run(0.6);
  check('crystal: refills the hop', s.p.hopCooldown === 0 && s.events.some((e) => e.kind === 'crystal'));
}
{
  const s = sim(lane(TileType.Ice, [], (b) => b.rect(14, 7, 15, 12, TileType.Void)));
  s.run(3);
  check('void: no hop → fall', s.deaths[0] === 'fall');
}

// ---- Crystal chain is humane: a late second press still chains over a 3-tile void ----
{
  const mk = (): Sim => sim(lane(TileType.Ice, [{ type: 'crystal', pos: { x: 16.4, y: 10 } }], (b) => b.rect(15, 7, 17, 12, TileType.Void)));
  for (const delay of [0.05, 0.3]) {
    const s = mk();
    while (s.p.pos.x < 14.6) s.run(FIXED_DT);
    s.run(FIXED_DT, { hop: true });
    s.run(delay - FIXED_DT);
    s.run(FIXED_DT, { hop: true });
    s.run(0.5);
    check(`crystal chain: second blink ${delay}s after the first still chains`, s.deaths.length === 0 && s.p.pos.x > 19, `x=${s.p.pos.x.toFixed(2)} ${s.deaths.join(',')}`);
  }
  const s = mk();
  while (s.p.pos.x < 14.6) s.run(FIXED_DT);
  s.run(FIXED_DT, { hop: true });
  s.run(1);
  check('crystal chain: no second blink → still falls after the hang time', s.deaths[0] === 'fall');
}

// ---- Saw / spike / laser lethal, hop passes the saw ----
{
  const s = sim(lane(TileType.Ice, [{ type: 'saw', waypoints: [{ x: 12, y: 10 }, { x: 12, y: 10.01 }], speed: 1, radius: 0.45 }]));
  s.run(3);
  check('saw: lethal', s.deaths[0] === 'saw');
  const h = sim(lane(TileType.Ice, [{ type: 'saw', waypoints: [{ x: 12, y: 10 }, { x: 12, y: 10.01 }], speed: 1, radius: 0.45 }]));
  while (h.p.pos.x < 10.9) h.run(FIXED_DT);
  h.run(FIXED_DT, { hop: true });
  h.run(1);
  check('saw: hopping over it survives', h.deaths.length === 0, `x=${h.p.pos.x.toFixed(1)}`);
}
{
  // Contact window with x=12 is t≈1.45..1.76 s. Phase 0.3 shifts it to idle/telegraph → safe.
  const s = sim(lane(TileType.Ice, [{ type: 'spike', pos: { x: 12, y: 10 }, radius: 0.55, cycleTime: 2.4, activeDuration: 0.7, telegraphTime: 0.8, phaseOffset: 0.3 }]));
  s.run(2.5);
  check('spike: passes during the idle window', s.deaths.length === 0);
  const k = sim(lane(TileType.Ice, [{ type: 'spike', pos: { x: 12, y: 10 }, radius: 0.55, cycleTime: 2.4, activeDuration: 0.7, telegraphTime: 0.8 }]));
  k.run(2.5);
  check('spike: lethal while active', k.deaths[0] === 'spike');
}
{
  const s = sim(lane(TileType.Ice, [{ type: 'laser', pivot: { x: 14, y: 13 }, length: 5, arms: 1, angularSpeed: 0, initialAngle: -Math.PI / 2 }]));
  s.run(3);
  check('laser: beam is lethal', s.deaths[0] === 'laser');
}

// ---- Bumper reflects with impulse ----
{
  const s = sim(lane(TileType.Ice, [{ type: 'bumper', pos: { x: 12, y: 10 }, radius: 0.48 }]));
  for (let i = 0; i < 200 && !s.events.some((e) => e.kind === 'bounce'); i++) s.run(FIXED_DT);
  const b = s.events.find((e) => e.kind === 'bounce');
  check('bumper: head-on bounce reverses heading', !!b && Math.abs(Math.abs(s.p.heading) - Math.PI) < 0.3, `θ=${s.p.heading.toFixed(2)}`);
  check('bumper: speed impulse ×1.15', s.p.speed > ICE_SPEED * 1.05, `v=${s.p.speed.toFixed(2)}`);
}

// ---- Key / gate ----
{
  const gate: EntityConfig = { type: 'gate', keyId: 'k', from: { x: 16, y: 7 }, to: { x: 16, y: 13 } };
  const s = sim(lane(TileType.Ice, [gate, { type: 'key', id: 'k', pos: { x: 30, y: 10 } }]));
  s.run(3);
  check('gate: locked gate is lethal', s.deaths[0] === 'gate');
  const o = sim(lane(TileType.Ice, [gate, { type: 'key', id: 'k', pos: { x: 10, y: 10 } }]));
  o.run(3);
  check('gate: key opens it', o.deaths.length === 0 && o.lv.world.gates[0]!.open);
  // Death before a checkpoint reverts the key.
  o.lv.respawnReset();
  check('gate: respawn re-locks an unbanked key', !o.lv.world.gates[0]!.open);
}

// ---- Raft carries the skater ----
{
  const lvl = lane(TileType.Ice, [{ type: 'raft', size: { x: 6, y: 6 }, waypoints: [{ x: 40, y: 4 }, { x: 40, y: 16 }], speed: 2 }], (b) => b.rect(30, 0, 50, 19, TileType.Void));
  const s = sim(lvl);
  s.p.pos = { x: 40, y: 4 };
  s.p.spawnHold = false;
  s.p.speed = ICE_SPEED;
  s.p.lastGround = TileType.Ice;
  s.run(1.5, { targetAngle: null, turnAxis: 1 });
  const ry = s.lv.world.rafts[0]!.pos.y;
  check('raft: circling on the deck is safe', s.deaths.length === 0, s.deaths.join(','));
  check('raft: rider is carried along', Math.abs(s.p.pos.y - ry) < 2.6 && ry > 6.5, `y=${s.p.pos.y.toFixed(2)} raftY=${ry.toFixed(2)}`);
}

// ---- Avalanche chases from its checkpoint ----
{
  const lvl = lane(TileType.Ice, [{ type: 'avalanche', startPos: { x: 1, y: 10 }, direction: { x: 1, y: 0 }, speed: 8, triggerCheckpointId: 0, width: 10 }]);
  const s = sim(lvl);
  s.run(0.2, { intent: false });
  check('avalanche: armed and waiting during grace', s.lv.world.avalanches[0]!.state === 'armed');
  s.run(3);
  check('avalanche: a faster wall catches the skater', s.deaths[0] === 'avalanche');
}

// ---- Validator catches broken layouts ----
{
  const stars: EntityConfig[] = [0, 1, 2].map((id) => ({ type: 'star', id, pos: { x: 10 + id, y: 10 } }));
  const finish = (b: GridBuilder): void => void b.rect(70, 7, 72, 12, TileType.Finish);
  const ok = lane(TileType.Ice, stars, finish);
  check('validator: clean lane passes', validateLevel(ok).length === 0, validateLevel(ok).map((i) => i.message).join('; '));
  const narrow = lane(TileType.Ice, stars, (b) => { finish(b); b.rect(30, 7, 40, 12, TileType.Void); b.rect(30, 10, 40, 10, TileType.Ice); });
  check('validator: 1-tile strip is rejected', validateLevel(narrow).some((i) => i.message.includes('no route')));
  const gap = lane(TileType.Ice, stars, (b) => { finish(b); b.rect(30, 7, 32, 12, TileType.Void); });
  check('validator: 3-tile gap is rejected', validateLevel(gap).some((i) => i.message.includes('no route')));
  const gap2 = lane(TileType.Ice, stars, (b) => { finish(b); b.rect(30, 7, 31, 12, TileType.Void); });
  check('validator: 2-tile gap passes with hop', validateLevel(gap2).length === 0);
  const bad = lane(TileType.Ice, [{ type: 'gate', keyId: 'x', from: { x: 1, y: 1 }, to: { x: 2, y: 2 } }], finish);
  bad.spawn = { id: 0, pos: { x: 10, y: 10 }, facing: 0 };
  const msgs = validateLevel(bad).map((i) => i.message).join(' | ');
  check('validator: missing stars / key / snow spawn reported', msgs.includes('3 stars') && msgs.includes('no key') && msgs.includes('not on Snow'));
}

// ---- Ghost codec & recorder ----
{
  const frames = [{ x: 4, y: 8, a: 0 }, { x: 4.26, y: 8.01, a: 0.05 }, { x: 4.52, y: 8.4, a: NaN }, { x: 12.34, y: 5.67, a: -3.1 }];
  const back = ghostCodec.decode(ghostCodec.encode(frames));
  const same = back.length === frames.length && back.every((f, i) => Math.abs(f.x - frames[i]!.x) < 0.006 && Math.abs(f.y - frames[i]!.y) < 0.006 && (Number.isNaN(frames[i]!.a) ? Number.isNaN(f.a) : Math.abs(f.a - frames[i]!.a) < 0.006));
  check('ghost: encode/decode round-trip (incl. hidden frames)', same);
  const g = new GhostRecorder('test');
  for (let i = 0; i < 60; i++) g.record(i * 0.1, 5, 0, true);
  check('ghost: first run is a PB', g.finish(1.0) && g.bestTime === 1.0);
  check('ghost: slower run is not a PB', !g.finish(1.5));
  const mid = g.sample(0.5);
  check('ghost: 20 Hz playback interpolates', !!mid && Math.abs(mid.x - 3.0) < 0.11, `x=${mid?.x}`);
  const g2 = new GhostRecorder('test');
  check('ghost: persisted best reloads (memory fallback without localStorage)', g2.bestTime === 1.0 && g2.hasGhost);
}

// ---- Daily Drift: deterministic per UTC date, validated and solvable ----
{
  const a = generateDaily('2026-12-20');
  const b = generateDaily('2026-12-20');
  const c2 = generateDaily('2026-12-21');
  check('daily: same date → identical level', JSON.stringify(a.level) === JSON.stringify(b.level) && a.modifier === b.modifier);
  check('daily: different date → different level', JSON.stringify(a.level.grid) !== JSON.stringify(c2.level.grid) || a.modifier !== c2.modifier);
  let ok = 0;
  for (let i = 0; i < 30; i++) {
    const d = generateDaily(new Date(Date.UTC(2027, 0, 1) + i * 86400000).toISOString().slice(0, 10));
    const errs = validateLevel(d.level).filter((x) => x.severity === 'error').length;
    if (!errs && solveLevel(d.level, d.route, 6, d.timeScale).ok) ok++;
  }
  check('daily: 30 consecutive days validate and solve', ok === 30, `${ok}/30`);
  check('daily: utc key format', /^\d{4}-\d{2}-\d{2}$/.test(utcDateKey()));
}

// ---- Nitro arrows point the way the skater travels, on every campaign level and daily ----
{
  const wrong = new Set<string>();
  let tiles = 0;
  const checkFlow = (name: string, lv: LevelData, path: { x: number; y: number }[]): void => {
    const flow = nitroFlow(lv);
    for (let i = 0; i + 2 < path.length; i++) {
      const p = path[i]!;
      const q = path[i + 2]!;
      const x = Math.floor(p.x);
      const y = Math.floor(p.y);
      if (lv.grid[y]?.[x] !== TileType.NitroIce || Math.hypot(q.x - p.x, q.y - p.y) < 0.3) continue;
      tiles++;
      const a = flow.get(y * lv.width + x);
      if (a === undefined || Math.cos(a) * (q.x - p.x) + Math.sin(a) * (q.y - p.y) <= 0) wrong.add(name);
    }
  };
  for (const w of WORLDS) for (const l of w.levels) {
    const L = getLevel(l.id);
    if (L.data.nitroPaths) checkFlow(levelLabel(l.id), L.data, solveLevel(L.data, L.route).best.path);
  }
  let mirrored = 0;
  for (let i = 0; i < 40; i++) {
    const d = generateDaily(new Date(Date.UTC(2027, 0, 1) + i * 86400000).toISOString().slice(0, 10));
    if (d.modifier !== 'Mirror Mode' || !d.level.nitroPaths) continue;
    mirrored++;
    checkFlow(`daily ${d.date}`, d.level, solveLevel(d.level, d.route, 6).best.path);
  }
  check('nitro: arrows follow the lane', !wrong.size && tiles > 500 && mirrored > 0, wrong.size ? [...wrong].join(' ') : `${tiles} samples, ${mirrored} mirrored dailies`);
}

// ---- Gold par: one rule for the whole campaign ----
{
  const off = WORLDS.flatMap((w) => w.levels).filter((l) => {
    const L = getLevel(l.id);
    return parOf(l.id) !== L.data.parTime || L.data.parTime !== Math.ceil(solveLevel(L.data, L.route).best.time * 1.2);
  });
  check('par: every level is the bot time + 20%', !off.length, off.map((l) => levelLabel(l.id)).join(' '));
}

// ---- Help for stuck players ----
{
  const s = sim(lane(TileType.Ice, [{ type: 'saw', waypoints: [{ x: 14, y: 10 }, { x: 14, y: 10.01 }], speed: 0.01, radius: 0.45 }]));
  const a = new Assist();
  const die = (n: number): void => { for (let i = 0; i < n; i++) { s.lv.registerDeath(); a.onDeath(s.lv); } };
  die(NO_PERK.shieldDeaths);
  check('assist: nothing outside the campaign', !a.shield);
  s.lv.restart();
  a.enabled = true;
  die(NO_PERK.shieldDeaths - 1);
  check('assist: no shield before the 5th death', !a.shield);
  die(1);
  check('assist: shield on the 5th death at a checkpoint', a.shield && !a.canSkip(s.lv));
  const ev: SimEvent[] = [];
  const go = (sec: number): string | null => {
    for (let i = 0; i < sec / FIXED_DT; i++) {
      simStep(s.lv, s.p, { targetAngle: 0, turnAxis: 0, forward: false, hop: false, hopFromForward: false, intent: true }, FIXED_DT, ev);
      a.update(s.lv, s.p, FIXED_DT);
      for (const e of ev) if (e.kind === 'death' && !a.immuneTo(e.cause)) return e.cause;
    }
    return null;
  };
  const cause = go(5) as 'saw';
  const hitX = s.p.pos.x;
  const saved = a.rescue(s.p, cause);
  check('assist: shield rewinds to solid ground and waits', cause === 'saw' && saved && !a.shield && s.p.spawnHold && s.p.pos.x < hitX - 2 && s.lv.surfaceAt(s.p.pos.x, s.p.pos.y) === TileType.Ice, `x ${hitX.toFixed(1)} → ${s.p.pos.x.toFixed(1)}`);
  check('assist: brief immunity carries past the saw', go(1.2) === null && s.p.pos.x > 15.5);
  a.shield = true;
  check('assist: an avalanche ignores the shield', !a.rescue(s.p, 'avalanche') && a.shield);
  die(SKIP_DEATHS - NO_PERK.shieldDeaths);
  check('assist: skip offered after 10 deaths', a.canSkip(s.lv));
  check('assist: a skipped run earns Bronze only', medalsFor(s.lv.level, 1, 0, 3, true).join() === 'bronze');

  // Skip every section of every level that has gates: the last section must still be finishable.
  const stuck: string[] = [];
  for (const l of WORLDS.flatMap((w) => w.levels)) {
    const L = getLevel(l.id);
    if (!L.data.entities.some((e) => e.type === 'gate')) continue;
    const lv = new LevelManager();
    lv.load(L.data);
    while (lv.skipCheckpoint());
    lv.respawnReset();
    if (lv.world.gates.some((g) => !g.open)) stuck.push(levelLabel(l.id));
  }
  check('assist: skipping never leaves a gate locked', !stuck.length, stuck.join(' '));
}

// ---- Practice rooms: solvable, contain what they teach, and come before the real thing ----
{
  const bad: string[] = [];
  for (const m of Object.keys(LESSONS) as Lesson[]) {
    const r = practiceRoom(m, 'glacier');
    const s = solveLevel(r.data, r.route);
    const errs = validateLevel(r.data).filter((i) => i.severity === 'error' && !i.message.includes('3 stars'));
    if (!s.ok || s.best.time > 20) bad.push(`${m}: ${s.best.result} ${s.best.deathCause ?? ''} ${s.best.time.toFixed(1)}s at ${s.best.deathAt?.x.toFixed(1)}`);
    if (!mechanicsIn(r.data).lessons.includes(m)) bad.push(`${m}: not in its own room`);
    if (errs.length) bad.push(`${m}: ${errs[0]!.message}`);
  }
  check('practice: every room is solvable and shows its mechanic', !bad.length, bad.join(' | '));
  const first = new Map<string, number>();
  for (const l of WORLDS.flatMap((w) => w.levels)) {
    const ms = mechanicsIn(getLevel(l.id).data);
    for (const m of [...ms.lessons, ...ms.tips]) if (!first.has(m)) first.set(m, l.id);
  }
  const off = [...first].filter(([m, id]) => (LESSONS[m as Lesson] ?? TIPS[m as Tip]).intro !== id);
  check('practice: lessons come with the level that introduces the mechanic', first.size === 20 && !off.length, off.join(' '));
}

// ---- Camera: road visible ahead, in seconds, once settled ----
{
  const ahead = (w: number, h: number, v: number): number => {
    const c = new Camera();
    c.resize(w, h);
    let x = 0;
    for (let i = 0; i < 240; i++) c.follow({ x: (x += v / 60), y: 0 }, { x: v, y: 0 }, 1 / 60);
    return (c.left + w / c.scale - x) / v;
  };
  const r = ([[1280, 720], [390, 844], [844, 390]] as const).map(([w, h]) => `${w}×${h}: ice ${ahead(w, h, ICE_SPEED).toFixed(2)}s nitro ${ahead(w, h, NITRO_SPEED).toFixed(2)}s`);
  check('camera: a portrait phone sees at least 1.2 s ahead on nitro', ahead(390, 844, NITRO_SPEED) >= 1.2, r.join(', '));
}

// ---- Frost Energy ----
{
  const still: SteerInput = { targetAngle: 0, turnAxis: 0, forward: false, hop: false, hopFromForward: false, intent: true };
  const ride = (level: LevelData, y: number, sec: number, input: (i: number) => Partial<SteerInput> = () => ({})): { f: FrostEnergy; s: Sim; moves: string[]; died: boolean } => {
    const s = sim(level);
    s.p.reset({ id: 0, pos: { x: 8, y }, facing: 0 });
    const f = new FrostEnergy();
    f.enabled = true;
    const moves: string[] = [];
    let died = false;
    const ev: SimEvent[] = [];
    for (let i = 0; i < sec * 60 && !died; i++) {
      const inp = { ...still, ...input(i) };
      f.spend(s.p, inp);
      simStep(s.lv, s.p, inp, FIXED_DT, ev);
      died = ev.some((e) => e.kind === 'death');
      if (!died) f.update(s.lv, s.p, FIXED_DT);
      for (const e of f.events) moves.push(e.kind === 'move' ? e.move : e.kind);
    }
    return { f, s, moves, died };
  };
  const mid = ride(lane(TileType.Ice), 10, 3);
  check('frost: safe sliding earns nothing', mid.f.points === 0 && mid.f.energy === 0);
  const edge = ride(lane(TileType.Ice), 12.6, 2);
  check('frost: skimming the edge charges', edge.moves.join() === 'skim' && edge.f.energy > 0.5 && !edge.died, `energy ${edge.f.energy.toFixed(2)}`);
  const saw = (y: number): EntityConfig => ({ type: 'saw', waypoints: [{ x: 14, y }, { x: 14, y: y + 0.01 }], speed: 0.01, radius: 0.45 });
  const gr = ride(lane(TileType.Ice, [saw(9)]), 10, 2.5);
  check('frost: grazing a saw pays once', gr.moves.join() === 'graze' && !gr.died, gr.moves.join());
  const circle = ride(lane(TileType.Ice), 10, 8, () => ({ targetAngle: null, turnAxis: 1 }));
  check('frost: circling on the spot cannot fill the meter', !circle.died && circle.f.energy < 0.35, `energy ${circle.f.energy.toFixed(2)}`);

  const fill = (hop: boolean): ReturnType<typeof ride> => {
    const r = ride({ ...lane(TileType.Ice), unlockHop: hop }, 10, 1);
    r.f.energy = 1;
    return r;
  };
  const a = fill(false);
  const before = a.s.p.speed;
  const used = a.f.spend(a.s.p, { ...still, hop: true });
  a.s.run(0.5);
  check('frost: a full meter gives a rush without the hop', used === 'rush' && a.s.p.speed > before * 1.25 && a.f.energy === 0, `v ${before.toFixed(1)} → ${a.s.p.speed.toFixed(1)}`);
  a.s.run(2);
  check('frost: the rush wears off', Math.abs(a.s.p.speed - ICE_SPEED) < 0.01);
  const b = fill(true);
  check('frost: a ready hop does not cost energy', b.f.spend(b.s.p, { ...still, hop: true }) === null && b.f.full);
  b.s.p.hopCooldown = HOP_COOLDOWN;
  const x = b.s.p.pos.x;
  const extra = b.f.spend(b.s.p, { ...still, hop: true });
  b.s.run(0.1, { hop: true });
  check('frost: a full meter gives an extra hop while recharging', extra === 'hop' && b.s.p.pos.x - x > 2);
  b.f.checkpoint();
  const kept = b.f.points;
  b.f.energy = 0.5;
  b.f.fail();
  check('frost: a death empties the meter but keeps banked points', b.f.energy === 0 && b.f.points === kept);
  check('frost: trial levels exist and grades are ordered', FROST_LEVELS.every((id) => getLevel(id)) && FROST_LEVELS.every((id) => gradeFor(id, 0, 30, 30) === 'C' && gradeFor(id, 6100, 30, 30) === 'S' && gradeFor(id, 6100, 90, 30) !== 'S'));
}

// ---- World mechanics ----
{
  const far = 30;
  const gust: EntityConfig = { type: 'wind', from: { x: 8, y: 0 }, to: { x: far, y: 20 }, push: { x: 0, y: 2 }, cycleTime: 4, blowTime: 3, telegraphTime: 0.5 };
  const w = sim(lane(TileType.Ice, [gust]));
  w.run(0.4);
  const y0 = w.p.pos.y;
  w.run(1.6);
  check('wind: pushes sideways on ice', w.p.pos.y - y0 > 0.8, `Δy=${(w.p.pos.y - y0).toFixed(2)}`);
  const snow = sim(lane(TileType.Snow, [gust]));
  snow.run(2);
  check('wind: snow shelters', snow.p.pos.y === 10);

  const tide = (phaseOffset: number): EntityConfig => ({ type: 'tide', from: { x: 12, y: 0 }, to: { x: 16, y: 20 }, cycleTime: 4, activeDuration: 2, telegraphTime: 1, phaseOffset });
  const hot = sim(lane(TileType.Ice, [tide(0)]));
  hot.run(3);
  check('tide: flooded ice kills', hot.deaths[0] === 'lava', hot.deaths.join());
  const cool = sim(lane(TileType.Ice, [tide(0.5)]));
  cool.run(3);
  check('tide: safe between waves', cool.deaths.length === 0);

  const gapLane = lane(TileType.Ice, [
    { type: 'prism', color: 1, pos: { x: 9, y: 10 } },
    { type: 'bridge', color: 1, from: { x: 14, y: 8 }, to: { x: 21, y: 12 } },
  ]);
  for (const row of gapLane.grid) for (let x = 14; x < 21; x++) row[x] = TileType.Void;
  const on = sim(gapLane);
  on.run(3.6);
  check('bridge: the matching prism makes it solid', on.deaths.length === 0 && on.p.pos.x > 21, `x=${on.p.pos.x.toFixed(1)} ${on.deaths.join()}`);
  const off = sim({ ...gapLane, entities: gapLane.entities.filter((e) => e.type !== 'prism') });
  off.run(3.6);
  check('bridge: gone while its colour is off', off.deaths[0] === 'fall');
  on.lv.respawnReset();
  check('bridge: a respawn restores the banked colour', on.lv.world.prism === 0);

  const lit = sim(lane(TileType.Ice, [{ type: 'lantern', pos: { x: 10, y: 10 } }]));
  lit.run(2);
  lit.lv.respawnReset();
  const stays = lit.lv.world.lanterns[0]!.lit;
  lit.lv.restart();
  check('lantern: stays lit through deaths, out after a restart', stays && !lit.lv.world.lanterns[0]!.lit);
}

// ---- Generated campaign levels ----
{
  const gens = GENERATED_IDS.map((id) => getLevel(id).data);
  const all = WORLDS.flatMap((w) => w.levels.map((l) => getLevel(l.id).data));
  const uses = (t: EntityConfig['type'], w: number): number => all.filter((l) => Math.floor(l.id / 100) === w && l.entities.some((e) => e.type === t)).length;
  check('worlds: each has its own mechanic', uses('wind', 1) >= 2 && uses('tide', 2) >= 3 && uses('lantern', 3) >= 3 && uses('bridge', 4) >= 4 && uses('beat', 4) >= 3, [uses('wind', 1), uses('tide', 2), uses('lantern', 3), uses('bridge', 4), uses('beat', 4)].join('/'));
  const vertical = gens.filter((l) => l.height > l.width).length;
  check('worlds: layouts vary', vertical >= 8 && vertical <= 24, `${vertical}/${gens.length} taller than wide`);
}

// ---- Collapsing track, whiteouts, shortcuts ----
{
  const path = [{ x: 6, y: 10 }, { x: 40, y: 10 }];
  const crumble = (speed: number): LevelData => lane(TileType.Ice, [{ type: 'collapse', path, width: 6, speed, headStart: 2, triggerCheckpointId: 0 }]);
  const slow = sim(crumble(3));
  slow.run(4);
  check('collapse: the track behind is gone, ahead it holds', slow.deaths.length === 0 && slow.lv.surfaceAt(7.5, 10.5) === TileType.Void && slow.lv.surfaceAt(slow.p.pos.x + 1, 10) === TileType.Ice, `${slow.deaths.join()} front ${slow.lv.world.collapses[0]!.front.toFixed(1)} x ${slow.p.pos.x.toFixed(1)} ${slow.lv.surfaceAt(7.5, 10.5)} ${slow.lv.surfaceAt(slow.p.pos.x + 1, 10)}`);
  slow.lv.respawnReset();
  check('collapse: a respawn restores the track', slow.lv.surfaceAt(7.5, 10.5) === TileType.Ice);
  const fast = sim(crumble(9));
  fast.run(4);
  check('collapse: a faster break catches the skater', fast.deaths[0] === 'avalanche', fast.deaths.join());
  const storm = { cycleTime: 6, blowTime: 2 };
  check('storm: clear, white, clear again', stormPower(storm, 3.9) === 0 && stormPower(storm, 5) === 1 && stormPower(storm, 6.1) === 0);
  const slowCuts = WORLDS.flatMap((w) => w.levels).flatMap((l) => {
    const L = getLevel(l.id);
    if (!L.fast) return [];
    const f = solveLevel(L.data, L.fast);
    return f.ok && f.best.time < solveLevel(L.data, L.route).best.time - 0.4 ? [] : [levelLabel(l.id)];
  });
  check('shortcuts: every one works and saves time', !slowCuts.length, slowCuts.join(' '));
  check('hop: unlocked from 1-4 on', WORLDS[0]!.levels.every((l) => l.hop === l.id >= 104));
}

// ---- Lily pads ----
{
  const lv = lane(TileType.Ice, [{ type: 'leaf', pos: { x: 15, y: 10 }, radius: 2 }]);
  for (const row of lv.grid) for (let x = 13; x < 78; x++) row[x] = TileType.Void;
  const s = sim(lv);
  s.run(2.1); // on the pad
  const held = s.deaths.length === 0 && s.lv.surfaceAt(15, 10) === TileType.Ice && s.lv.world.leaves[0]!.t !== null;
  s.lv.world.update(1.2, false);
  const sunk = s.lv.surfaceAt(15, 10) === TileType.Void;
  s.lv.respawnReset();
  check('leaf: carries, sinks once used, back after a respawn', held && sunk && s.lv.surfaceAt(15, 10) === TileType.Ice, `${held} ${sunk} x ${s.p.pos.x.toFixed(1)}`);
}

// ---- Beat ice ----
{
  const T = 3;
  const lv = lane(TileType.Ice, [
    { type: 'beat', group: 0, path: [{ x: 14, y: 10 }, { x: 20, y: 10 }], width: 6, cycleTime: T },
    { type: 'beat', group: 1, path: [{ x: 21, y: 10 }, { x: 27, y: 10 }], width: 6, cycleTime: T },
  ]);
  for (const row of lv.grid) for (let x = 13; x < 28; x++) row[x] = TileType.Void;
  const s = sim(lv);
  const at = (t: number, x: number): TileType => { s.lv.world.clock = t; s.lv.world.update(0, false); return s.lv.surfaceAt(x, 10); };
  check('beat: groups take turns and overlap', at(0.5, 17) === TileType.Ice && at(2.5, 17) === TileType.Void && at(T - 0.1, 24) === TileType.Ice && at(1.7, 17) === TileType.Ice && at(1.7, 24) === TileType.Ice && at(1.0, 24) === TileType.Void);
  const good = sim(lv);
  good.lv.world.clock = T - 1.7; // reaches the first tile as it opens
  good.run(5);
  check('beat: ride the rhythm across', good.deaths.length === 0 && good.p.pos.x > 28, `${good.deaths.join()} x ${good.p.pos.x.toFixed(1)}`);
  const bad = sim(lv);
  bad.lv.world.clock = T * 0.65 - 1.9; // reaches it as it closes
  bad.run(5);
  check('beat: a closed tile drops you', bad.deaths[0] === 'fall', bad.deaths.join());
}

// ---- Old saves after the reorder ----
{
  const rec = (bestTime: number, stars: number[]) => ({ cleared: true, bestTime, bestDeaths: 0, medals: ['bronze', 'gold'], stars, plays: 1 });
  Storage.set('save', { v: 2, hints: ['cat-hero', 'skins-2', 'trails-2', 'levels-2'], oneLife: {}, levels: { 101: rec(20, [0]), 102: rec(30, []), 103: rec(40, []), 104: rec(35, [1]), 105: rec(38, []), 106: rec(60, [0, 1, 2]) } });
  const p = new Progress();
  check('save: records follow their level through the reorder', p.record(106).stars.join() === '1' && p.record(108).stars.length === 3 && !p.record(104).cleared && p.record(108).bestTime === null && p.record(102).bestTime === 30 && p.record(106).medals.includes('gold'));
  check('save: the next level is the new Ice Hop, and nothing cleared is locked', p.nextLevelId([101, 102, 103, 104, 105]) === 104 && p.isUnlocked(108) && new Progress().record(108).stars.length === 3);
  Storage.remove('save');
}

// ---- World friends ----
{
  const p = new Progress();
  const clear = (id: number) => p.finishRun({ level: getLevel(id).data, time: 99, deaths: 9, starIds: [] });
  const ok: boolean[] = [];
  (['seal', 'capybara', 'frog', 'sheep'] as const).forEach((id, i) => {
    const base = (i + 1) * 100;
    for (let n = 1; n < 15; n++) clear(base + n);
    ok.push(!p.isSkinUnlocked(id));
    ok.push(clear(base + 15).unlocked.skins.includes(id));
  });
  check('friends: each finished world unlocks its own', ok.length === 8 && ok.every(Boolean), ok.join());
}

// ---- Character perks ----
{
  const withPerk = (level: LevelData, id: SkinId): Sim => {
    const s = sim(level);
    s.p.perk = PERKS[id];
    s.lv.setPerk(PERKS[id]);
    s.p.reset(level.spawn);
    return s;
  };
  const both = (level: LevelData, id: SkinId, go: (s: Sim) => number): [number, number] => [go(sim(level)), go(withPerk(level, id))];
  const show = (v: [number, number]): string => v.map((x) => x.toFixed(2)).join(' → ');

  const offEdge = lane(TileType.Ice);
  const fall = both(offEdge, 'black-cat', (s) => { s.run(1); s.run(6, { targetAngle: Math.PI / 2 }); return s.lv.time; });
  check('perk cat: falls later', fall[1] - fall[0] > 0.04, show(fall));
  const turned = both(lane(TileType.Ice), 'penguin', (s) => { s.run(1); s.run(0.3, { targetAngle: 3 }); return s.p.heading; });
  check('perk penguin: turns tighter', turned[1] > turned[0] * 1.08, show(turned));
  const gust: EntityConfig = { type: 'wind', from: { x: 5, y: 0 }, to: { x: 39, y: 20 }, push: { x: 0, y: 2 }, cycleTime: 9, blowTime: 8, telegraphTime: 0.1 };
  const blown = both(lane(TileType.Ice, [gust]), 'frost-cube', (s) => { s.run(1.2); return s.p.pos.y - 10; });
  check('perk scarf: wind pushes half', Math.abs(blown[1] / blown[0] - 0.5) < 0.05, show(blown));
  const crack = both(lane(TileType.CrackedIce), 'seal', (s) => { s.run(1.6); const k = [...s.lv.cracks.values()].filter((c) => c.phase === 'cracking').length; return k; });
  check('perk seal: thin ice holds longer', crack[1] > crack[0], show(crack));
  const hopLane = { ...lane(TileType.Ice), unlockHop: true };
  const charge = both(hopLane, 'cyber-skater', (s) => { s.run(1); s.run(FIXED_DT, { hop: true }); return s.p.hopCooldown; });
  check('perk neon: hop recharges faster', Math.abs(charge[1] - charge[0] * 0.8) < 0.01, show(charge));
  const reach = both(hopLane, 'frog', (s) => { s.run(1); const x = s.p.pos.x; s.run(HOP_DASH_TIME, { hop: true }); s.run(FIXED_DT); return s.p.pos.x - x; });
  check('perk frog: hops farther', reach[1] - reach[0] > 0.2, show(reach));
  const flood = (seconds: number): EntityConfig => ({ type: 'tide', from: { x: 12, y: 0 }, to: { x: 12 + ICE_SPEED * seconds, y: 20 }, cycleTime: 9, activeDuration: 8, telegraphTime: 0.1 });
  const burnt = [flood(0.3), flood(0.8)].map((e) => { const s = withPerk(lane(TileType.Ice, [e]), 'lava-core'); s.run(3.5); return s.deaths.length; });
  check('perk ember: crosses a short burn, not a long one', burnt.join() === '0,1', burnt.join());
  const star: EntityConfig = { type: 'star', id: 0, pos: { x: 12, y: 11.2 } };
  const got = both(lane(TileType.Ice, [star]), 'golden-crown', (s) => { s.run(2.5); return s.lv.world.starsTaken; });
  check('perk crown: picks up from farther', got.join() === '0,1', got.join());

  const a = new Assist();
  a.enabled = true;
  a.perk = PERKS.capybara;
  a.reset();
  const calm = sim(lane(TileType.Ice));
  for (let i = 0; i < 3; i++) { calm.lv.registerDeath(); a.onDeath(calm.lv); }
  check('perk capybara: shield after 3 deaths', a.shield);
  const w = new Assist();
  w.perk = PERKS.sheep;
  w.reset();
  const sh = sim(lane(TileType.Ice));
  for (let i = 0; i < 120; i++) { sh.run(FIXED_DT); w.update(sh.lv, sh.p, FIXED_DT); }
  const fell = w.rescue(sh.p, 'fall');
  const first = w.rescue(sh.p, 'saw');
  sh.p.spawnHold = false;
  for (let i = 0; i < 60; i++) { sh.run(FIXED_DT); w.update(sh.lv, sh.p, FIXED_DT); }
  const second = w.rescue(sh.p, 'saw');
  w.reset(true);
  const carried = w.cushion;
  w.reset();
  check('perk sheep: one saw hit per run, falls not covered', !fell && first && !second && !carried && w.cushion);

  const p = new Progress();
  check('skins: a new player owns only the black cat', new Set(SKINS.map((s) => s.unlock.kind === 'free')).size === 2 && SKINS.filter((s) => s.unlock.kind === 'free').length === 1 && SKINS.every((s) => PERKS[s.id].text) && p.skin === 'black-cat');
}

// ---- Trails ----
{
  check('trails: none by default, nine to earn, each with a perk', new Progress().trail === 'none' && TRAILS.length === 10 && TRAILS.filter((t) => t.unlock.kind === 'free').length === 1 && TRAILS.every((t) => t.id === 'none' || !!TRAIL_PERKS[t.id].text));
  check('trails: no trail adds nothing', perkOf('frog', 'none') === PERKS.frog);
  const both = perkOf('black-cat', 'cloud');
  check('trails: character and trail add up', Math.abs(both.coyote - PERKS['black-cat'].coyote * 1.3) < 1e-9 && perkOf('golden-crown', 'rainbow').magnet > PERKS['golden-crown'].magnet && perkOf('sheep', 'snow').cushion);
  // A trail must stay weaker than the character with the same talent.
  const pairs = [['seal', 'snow', 'crack'], ['black-cat', 'cloud', 'coyote'], ['penguin', 'water', 'turn'], ['cyber-skater', 'phantom', 'hopCooldown'], ['golden-crown', 'rainbow', 'magnet'], ['frost-cube', 'aurora', 'wind'], ['lava-core', 'flame', 'lavaGrace'], ['phantom-prism', 'stardust', 'airChain']] as const;
  check('trails: weaker than characters', pairs.every(([s, t, k]) => Math.abs(TRAIL_PERKS[t][k] - NO_PERK[k]) < Math.abs(PERKS[s][k] - NO_PERK[k]) * 0.5));
}

// ---- Rewards of Hard and One Life ----
{
  Storage.remove('save'); // earlier tests finished the campaign
  const p = new Progress();
  const clear = (id: number, mode: 'normal' | 'hard') => p.finishRun({ level: getLevel(id).data, time: 999, deaths: 9, starIds: [], mode }).unlocked;
  const world = (w: number, mode: 'normal' | 'hard') => Array.from({ length: 15 }, (_, i) => clear(w * 100 + i + 1, mode)).pop()!;
  const normal = [1, 2, 3, 4].map((w) => world(w, 'normal'));
  check('halo: frost after all four worlds, not before', normal.map((u) => u.halos.join()).join('|') === '|||halo-frost');
  const hard = [1, 2, 3, 4].map((w) => world(w, 'hard'));
  check('hard: each world gives its reward', hard.map((u) => [...u.trails, ...u.skins, ...u.halos].join()).join('|') === 'aurora|flame|firefly|phantom-prism,halo-ember', hard.map((u) => [...u.trails, ...u.skins, ...u.halos].join()).join('|'));
  const got = (w: number, n: number) => { const u = p.recordRun(w, n); return [...u.trails, ...u.skins, ...u.halos].join(); };
  const runs = [got(1, 4), got(2, 5), got(1, 5), got(3, 15), got(1, 15), got(2, 15), got(4, 14), got(4, 15)];
  check('one life: 5 levels, a world, all worlds', runs.join('|') === '|stardust||ghost-cat||||halo-gold', runs.join('|'));
  check('halo: equips only when earned', p.equipHalo('halo-gold') && p.halo === 'halo-gold' );
  Storage.remove('save');
  check('halo: a new player has none', new Progress().halo === 'halo-none' && !new Progress().equipHalo('halo-gold'));

  // Ghost Cat: a saw that just grazes others misses it.
  const saw: EntityConfig = { type: 'saw', radius: 0.4, waypoints: [{ x: 12, y: 10 + 0.4 + 0.245 }, { x: 12, y: 10 + 0.4 + 0.245 }], speed: 1 };
  const hits = (['black-cat', 'ghost-cat'] as const).map((id) => {
    const s = sim(lane(TileType.Ice, [saw]));
    s.p.perk = PERKS[id];
    s.lv.setPerk(PERKS[id]);
    s.run(2.5);
    return s.deaths.length;
  });
  check('perk ghost: near misses', hits.join() === '1,0', hits.join());
}

// ---- Halo perks ----
{
  const spike: EntityConfig = { type: 'spike', pos: { x: 12, y: 10 }, radius: 0.5, cycleTime: 9, activeDuration: 8.8, telegraphTime: 0.05 };
  const tide: EntityConfig = { type: 'tide', from: { x: 18, y: 0 }, to: { x: 26, y: 20 }, cycleTime: 9, activeDuration: 8.8, telegraphTime: 0.05 };
  const die = (e: EntityConfig, perk: typeof NO_PERK) => {
    const s = sim(lane(TileType.Ice, [e]));
    s.p.perk = perk;
    s.lv.setPerk(perk);
    s.run(4);
    return s.deaths.length > 0;
  };
  const ember = perkOf('black-cat', 'none', 'halo-ember');
  const seen = [die(spike, NO_PERK), die(spike, ember), die(tide, NO_PERK), die(tide, ember)].join();
  check('halo ember: spikes and lava tide do nothing', seen === 'true,false,true,false', seen);

  const run = (id: 'halo-frost' | 'halo-gold') => {
    const a = new Assist();
    a.perk = HALO_PERKS[id];
    const out: boolean[] = [];
    a.reset();
    out.push(a.shield); // start of a run
    a.shield = false; // spent
    a.checkpoint();
    out.push(a.shield); // next checkpoint
    a.shield = false;
    a.reset(true);
    out.push(a.shield); // next level of a One Life run
    a.reset();
    out.push(a.shield); // new run
    return out.join();
  };
  check('halo frost: one shield per run', run('halo-frost') === 'true,false,false,true', run('halo-frost'));
  check('halo gold: a shield at every checkpoint', run('halo-gold') === 'true,true,true,true', run('halo-gold'));
  check('halo: none adds nothing', perkOf('seal', 'none', 'halo-none') === PERKS.seal);
}

console.log(failures ? `\n${failures} FAILED` : '\nAll mechanics tests passed.');
if (failures) process.exit(1);
