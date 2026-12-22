import { DEATH_HITSTOP, DEATH_RESPAWN_AT, FIXED_DT, HOP_DISTANCE, SPAWN_POP_TIME, THEMES } from './config/constants';
import type { HaloId, SkinId, TrailId } from './config/cosmetics';
import { NO_PERK, perkOf } from './config/perks';
import { PRISM } from './render/EntityRenderer';
import { skinColors, type Mood } from './render/SkinRenderer';
import { Trail } from './render/TrailRenderer';
import { sound } from './audio/SoundEngine';
import { Camera } from './engine/Camera';
import { GameLoop } from './engine/GameLoop';
import { InputManager, type MetaKey } from './engine/InputManager';
import { easeOutBack, lerp } from './engine/MathUtil';
import { simStep, type DeathCause, type SimEvent } from './engine/SimCore';
import { Assist } from './level/Assist';
import { FrostEnergy, type FrostMove } from './level/FrostEnergy';
import { Bot, type BotRoute } from './level/Bot';
import { GhostRecorder } from './level/GhostRecorder';
import { LevelManager } from './level/LevelManager';
import { TileType, type LevelData, type Vec2 } from './level/types';
import { PlayerPhysics, mouseTargetAngle, type SteerInput } from './physics/PlayerPhysics';
import { ParticleSystem } from './render/ParticleSystem';
import { Renderer, type FrameView, type FxItem } from './render/Renderer';

export type { DeathCause };

export interface LoadOptions {
  /** Simulation speed multiplier (daily "1.2x Speed"). */
  timeScale?: number;
  /** Ghost / best-time storage key (default `L<id>`). */
  ghostKey?: string;
  /** Offer the Frost Shield and section skip to a stuck player. */
  assist?: boolean;
  /** Frost Energy trial. */
  frost?: boolean;
  /** Next level of the same run: a spent cushion stays spent. */
  sameRun?: boolean;
}

const MOVE_TEXT: Record<FrostMove, string> = { skim: 'EDGE', drift: 'DRIFT', graze: 'CLOSE!' };

export interface GameOptions {
  capture: boolean;
  debug: boolean;
  /** Force-enable the hop regardless of level (playtesting). */
  forceHop: boolean;
}

/**
 * Top-level orchestrator: owns the loop, input, physics, level session, camera and renderer,
 * and runs the death → hitstop → camera pull → respawn timeline.
 */
export class Game {
  readonly loop: GameLoop;
  readonly input: InputManager;
  readonly camera = new Camera();
  readonly levels = new LevelManager();
  readonly player = new PlayerPhysics();
  readonly assist = new Assist();
  readonly frost = new FrostEnergy();
  readonly particles = new ParticleSystem(700);
  private readonly renderer: Renderer;

  private dyingT = 0;
  private pulling = false;
  private spawnPopT = 1;
  private simTime = 0;
  private coinsTaken = new Set<number>();
  private fpsAcc = 0;
  private fpsFrames = 0;
  private fps = 60;
  private chipAcc = 0;
  private clearedT = 0;
  private readonly events: SimEvent[] = [];
  lastDeathCause: DeathCause = 'fall';
  private ghost = new GhostRecorder('none');
  /** Scripted driver (title-screen demo / automated playtests); null = human input. */
  private autopilot: { route: BotRoute; waits: number[]; bot: Bot } | null = null;
  private newBest = false;
  private ghostEnabled = true;
  private clearedSent = false;
  private readonly trail = new Trail();
  private hopFlash = 0;
  private readonly fx: FxItem[] = [];
  private flash = 0;
  /** Cat pose: curls into a ball while sliding on ice, uncurls on snow. */
  private curl = 0;
  private roll = 0;
  /** Equipped cosmetics. */
  skin: SkinId = 'black-cat';
  trailStyle: TrailId = 'none';
  halo: HaloId = 'halo-none';
  /** UI hooks. */
  onCleared: ((r: { time: number; deaths: number; starIds: number[]; newBest: boolean; skipped: boolean; style: number | null }) => void) | null = null;
  onDeath: ((cause: DeathCause) => void) | null = null;
  onMetaKey: ((k: MetaKey) => void) | null = null;
  /** Called every rendered frame (HUD refresh). */
  onFrame: (() => void) | null = null;
  /** Fires once, the first time the raft auto-orbit engages. */
  onFirstRaft: (() => void) | null = null;
  /** Attract-mode demo: silent autopilot; `onDemoEnd` fires when the run ends. */
  demo = false;
  onDemoEnd: (() => void) | null = null;
  /** Fires each time Frost Energy fills up. */
  onFrostFull: (() => void) | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly opts: GameOptions,
  ) {
    this.renderer = new Renderer(canvas);
    this.input = new InputManager(canvas);
    this.input.onMetaKey = (k) => (this.onMetaKey ? this.onMetaKey(k) : this.onMeta(k));
    this.loop = new GameLoop({
      update: (dt) => this.update(dt),
      render: (alpha, realDt) => this.render(alpha, realDt),
    });
  }

  start(level: LevelData, opts: LoadOptions = {}): void {
    this.loadLevel(level, opts);
    this.loop.start();
  }

  resize(w: number, h: number): void {
    this.camera.resize(w, h);
    this.renderer.resize(w, h);
    this.input.setViewport(w, h);
  }

  loadLevel(level: LevelData, opts: LoadOptions = {}): void {
    this.levels.load(level);
    this.loop.timeScale = opts.timeScale ?? 1;
    this.ghost.load(opts.ghostKey ?? `L${level.id}`);
    this.ghostEnabled = opts.ghostKey !== '__demo';
    this.assist.enabled = !!opts.assist;
    this.player.hopUnlocked = level.unlockHop || this.opts.forceHop;
    this.frost.enabled = !!opts.frost;
    this.input.hopEnabled = this.player.hopUnlocked || this.frost.enabled;
    this.restartLevel(opts.sameRun);
  }

  restartLevel(sameRun = false): void {
    // Demos follow a route timed for the plain rules.
    const perk = this.demo ? NO_PERK : perkOf(this.skin, this.trailStyle, this.halo);
    this.player.perk = this.assist.perk = perk;
    this.levels.setPerk(perk);
    this.trail.clear();
    if (this.autopilot) this.autopilot.bot = new Bot(this.autopilot.route, this.autopilot.waits);
    this.levels.restart();
    this.assist.reset(sameRun);
    this.frost.reset();
    this.ghost.reset();
    this.newBest = false;
    this.clearedSent = false;
    this.coinsTaken.clear();
    this.particles.clear();
    this.fx.length = 0;
    this.spawnAt();
    this.camera.snap(this.levels.activeCheckpoint.pos);
    this.loop.paused = false;
  }

  private spawnAt(): void {
    this.player.reset(this.levels.activeCheckpoint);
    this.assist.clearSpots();
    this.mood = 'calm';
    this.curl = 0;
    this.trail.cut();
    this.spawnPopT = 0;
    this.input.flush();
    this.particles.puff(this.player.pos.x, this.player.pos.y, 10, '#FFFFFF', 2.2);
  }

  get paused(): boolean {
    return this.loop.paused;
  }

  pause(): void {
    this.loop.paused = true;
    this.input.releaseAll();
    sound.stopContinuous();
  }

  resume(): void {
    this.loop.paused = false;
    this.input.flush();
  }

  /** Run a level as a silent self-driving attract demo. */
  startDemo(level: LevelData, route: BotRoute, waits: number[]): void {
    this.demo = true;
    sound.setHostMuted(true, 'demo');
    this.setAutopilot(route, waits);
    this.loadLevel(level, { ghostKey: '__demo' });
    this.loop.start();
  }

  stopDemo(): void {
    if (!this.demo) return;
    this.demo = false;
    sound.setHostMuted(false, 'demo');
    this.setAutopilot(null);
  }

  /** Fallback meta-key handling when no UI is attached (dev / capture). */
  private onMeta(k: MetaKey): void {
    if (k === 'mute') {
      sound.toggleMute();
    } else if (k === 'pause') {
      if (this.levels.state !== 'cleared') this.loop.paused = !this.loop.paused;
      if (this.loop.paused) sound.stopContinuous();
    } else if (k === 'restart') {
      this.restartLevel();
    } else if (k === 'confirm') {
      if (this.loop.paused) this.loop.paused = false;
      else if (this.levels.state === 'cleared') this.restartLevel();
    }
  }

  // ------------------------------------------------------------------ simulation
  private update(dt: number): void {
    this.simTime += dt;
    const lv = this.levels;
    this.particles.update(dt);
    if (this.spawnPopT < 1) this.spawnPopT = Math.min(1, this.spawnPopT + dt / SPAWN_POP_TIME);

    if (lv.state === 'dying') {
      this.dyingT += dt;
      if (lv.timerRunning) this.ghost.record(this.player.pos.x, this.player.pos.y, 0, false);
      if (!this.pulling) {
        // Hit-stop has elapsed (the loop froze the sim); pull the camera home.
        this.pulling = true;
        this.camera.pullTo(lv.activeCheckpoint.pos, DEATH_RESPAWN_AT - DEATH_HITSTOP);
      }
      lv.tick(dt, false);
      if (this.dyingT >= DEATH_RESPAWN_AT - DEATH_HITSTOP) {
        lv.state = 'playing';
        lv.respawnReset();
        this.spawnAt();
      }
      this.input.sample(); // drop input during the death beat
      return;
    }

    if (lv.state === 'cleared') {
      this.clearedT += dt;
      if (!this.clearedSent && this.clearedT > 0.7) {
        this.clearedSent = true;
        if (this.demo) this.onDemoEnd?.();
        else
          this.onCleared?.({
            time: lv.time,
            deaths: lv.deaths,
            starIds: lv.world.stars.filter((s) => s.taken).map((s) => s.cfg.id),
            newBest: this.newBest,
            skipped: this.assist.skipped,
            style: this.frost.enabled ? this.frost.points : null,
          });
      }
      lv.tick(dt, false);
      this.input.sample();
      this.curl += -this.curl * Math.min(1, dt * 6); // stand up and stretch
      this.player.speed *= Math.exp(-4 * dt);
      this.player.prevPos = { ...this.player.pos };
      const v = this.player.velocity;
      this.player.pos.x += v.x * dt;
      this.player.pos.y += v.y * dt;
      this.camera.follow(this.player.pos, { x: 0, y: 0 }, dt);
      return;
    }

    const steer = this.resolveInput();
    const p = this.player;
    const spent = this.frost.spend(p, steer);
    if (spent) this.onFrostSpent(spent);
    simStep(lv, p, steer, dt, this.events);
    this.assist.update(lv, p, dt);
    if (this.ghostEnabled && (lv.timerRunning || this.events.some((e) => e.kind === 'finish'))) this.ghost.record(p.pos.x, p.pos.y, p.heading, true);
    for (const ev of this.events) {
      switch (ev.kind) {
        case 'death':
          if (this.assist.immuneTo(ev.cause)) break;
          if (this.assist.rescue(p, ev.cause)) this.onRescued();
          else this.kill(ev.cause);
          return;
        case 'hop': {
          sound.hop();
          const reach = HOP_DISTANCE * p.perk.hopRange;
          const to = { x: ev.from.x + Math.cos(p.heading) * reach, y: ev.from.y + Math.sin(p.heading) * reach };
          this.particles.afterimages(ev.from, to, p.heading, '#BFF6FF');
          this.particles.puff(ev.from.x, ev.from.y, 8, 'rgba(200,250,255,0.9)', 1.2);
          this.trail.cut();
          break;
        }
        case 'land':
          this.particles.puff(p.pos.x, p.pos.y, 6, 'rgba(255,255,255,0.8)', 1.6);
          break;
        case 'hop-ready':
          this.hopFlash = 1;
          sound.hopReady();
          break;
        case 'crack':
          sound.crack();
          this.particles.puff(ev.at.x, ev.at.y, 5, 'rgba(184,216,232,0.9)', 1.4);
          break;
        case 'bounce':
          sound.bounce();
          this.camera.shake(0.08, 0.12);
          this.particles.puff(ev.at.x, ev.at.y, 8, '#FFD400', 2.5);
          break;
        case 'crystal':
          sound.crystal();
          this.particles.puff(ev.at.x, ev.at.y, 12, '#FF5CF0', 3);
          this.addFx('ring', ev.at.x, ev.at.y, '#FF8DF3', 0.45, undefined, 1.2);
          break;
        case 'lantern':
          sound.lantern();
          this.particles.puff(ev.at.x, ev.at.y - 0.4, 10, '#E6FF96', 2);
          break;
        case 'prism':
          sound.prism(ev.color);
          this.particles.puff(ev.at.x, ev.at.y, 12, PRISM[ev.color], 3);
          this.addFx('ring', ev.at.x, ev.at.y, PRISM[ev.color], 0.5, undefined, 1.8);
          break;
        case 'key':
          sound.key();
          this.particles.puff(ev.at.x, ev.at.y, 12, '#FFD400', 3);
          break;
        case 'star':
          sound.star();
          this.particles.burstShards(ev.at.x, ev.at.y, ['#FFD400', '#FFF3A0'], 10);
          this.addFx('ring', ev.at.x, ev.at.y, '#FFE14D', 0.5, undefined, 1.6);
          this.addFx('text', ev.at.x, ev.at.y, '#FFE14D', 1.0, '+★', 0.6);
          break;
        case 'checkpoint':
          this.frost.checkpoint();
          sound.checkpoint();
          this.particles.puff(p.pos.x, p.pos.y, 14, '#33E1FF', 3);
          this.addFx('ring', ev.cp.pos.x, ev.cp.pos.y, '#33E1FF', 0.6, undefined, 2.2);
          this.addFx('text', ev.cp.pos.x, ev.cp.pos.y - 0.6, '#BFF6FF', 1.1, this.assist.checkpoint() ? 'NEW SHIELD!' : 'CHECKPOINT', 0.42);
          break;
        case 'finish':
          this.clearedT = 0;
          sound.stopContinuous();
          sound.victory();
          this.newBest = this.ghostEnabled && !this.assist.skipped ? this.ghost.finish(lv.time) : false;
          for (let i = 0; i < 7; i++) this.particles.burstShards(p.pos.x, p.pos.y, ['#FF2E63', '#FFD400', '#5CE1E6', '#FFFFFF', '#A855F7', '#7CFF6B'], 10);
          this.addFx('ring', p.pos.x, p.pos.y, '#FFFFFF', 0.7, undefined, 3);
          break;
        default:
          break;
      }
    }

    this.updateFrost(dt);
    this.updateMood(dt);
    // Fireproof fur is not forever: it smokes while it holds.
    if (lv.world.lavaSince !== null && Math.random() < dt * 40) this.particles.puff(p.pos.x, p.pos.y, 2, '#FFC24D', 1.6);
    if (p.moving && !p.airborne) this.trail.push(p.pos, this.simTime);
    this.trail.prune(this.simTime);
    if (this.hopFlash > 0) this.hopFlash = Math.max(0, this.hopFlash - dt * 3.5);
    const sliding = p.moving && (p.airborne || (p.surface !== TileType.Snow && p.surface !== TileType.Finish));
    this.curl += ((sliding ? 1 : 0) - this.curl) * Math.min(1, dt * 14);
    // Roll forward with travel, slower than a no-slip ball so the turning face stays readable.
    if (this.curl < 0.05) this.roll = 0;
    else this.roll += (Math.hypot(p.velocity.x, p.velocity.y) / 0.7) * dt;

    // Ice chips while carving hard.
    if (!p.airborne && p.surface !== TileType.Snow && p.surface !== TileType.Void && p.turnIntensity > 0.55) {
      this.chipAcc += dt * 40 * p.turnIntensity;
      while (this.chipAcc >= 1) {
        this.chipAcc -= 1;
        const side = p.slip >= 0 ? -1 : 1;
        const nx = Math.cos(p.velDir + (side * Math.PI) / 2);
        const ny = Math.sin(p.velDir + (side * Math.PI) / 2);
        this.particles.chips(p.pos.x + nx * 0.25, p.pos.y + ny * 0.25, nx, ny, '#FFFFFF');
      }
    }

    // Guide coins (purely cosmetic pickups).
    const coins = lv.level.guideCoins;
    if (coins) {
      for (let i = 0; i < coins.length; i++) {
        if (this.coinsTaken.has(i)) continue;
        const c = coins[i]!;
        if (Math.abs(c.x - p.pos.x) < 0.55 && Math.abs(c.y - p.pos.y) < 0.55) this.coinsTaken.add(i);
      }
    }

    this.camera.follow(p.pos, p.velocity, dt);
    this.updateAudio();
  }

  /**
   * Dynamic resolution: if the frame rate sags for ~1.5 s, render fewer pixels (down to half
   * resolution); climb back slowly when there is headroom. Keeps 60 FPS on low-end devices.
   */
  private slowSamples = 0;
  private fastSamples = 0;
  private governQuality(): void {
    if (this.loop.paused || document.hidden) return;
    const q = this.renderer.renderQuality;
    if (this.fps < 50) {
      this.fastSamples = 0;
      if (++this.slowSamples >= 3 && q > 0.5) {
        this.renderer.setQuality(q - 0.15);
        this.slowSamples = 0;
      }
    } else if (this.fps > 58) {
      this.slowSamples = 0;
      if (++this.fastSamples >= 20 && q < 1) {
        this.renderer.setQuality(q + 0.1);
        this.fastSamples = 0;
      }
    }
  }

  /** Skate hiss follows speed / carving; the avalanche rumbles louder as it closes in. */
  private updateAudio(): void {
    const p = this.player;
    const surf = p.surface;
    const onIce = !p.airborne && surf !== TileType.Snow && surf !== TileType.Void;
    sound.updateSlide(p.speed, p.turnIntensity, onIce, surf === TileType.NitroIce);
    let rumble = 0;
    for (const a of this.levels.world.avalanches) {
      if (a.state !== 'running') continue;
      const d = (p.pos.x - a.pos.x) * a.cfg.direction.x + (p.pos.y - a.pos.y) * a.cfg.direction.y;
      rumble = Math.max(rumble, 1 - Math.min(1, Math.max(0, d) / 9));
    }
    sound.updateRumble(rumble);
    this.zoneSounds();
  }

  private gusting = false;
  private flooding = false;
  /** Announce gusts and tides close to the player. */
  private zoneSounds(): void {
    const { x, y } = this.player.pos;
    const close = (c: { from: Vec2; to: Vec2 }): boolean => Math.hypot(x - (c.from.x + c.to.x) / 2, y - (c.from.y + c.to.y) / 2) < 9;
    const w = this.levels.world;
    const gust = w.winds.some((g) => g.power > 0 && close(g.cfg));
    const flood = w.tides.some((t) => t.phase === 'active' && t.progress < 0.3 && close(t.cfg));
    if (gust && !this.gusting) sound.gust();
    if (flood && !this.flooding) sound.lava();
    this.gusting = gust;
    this.flooding = flood;
  }

  private mood: Mood = 'calm';
  private moodT = 0;
  /** The kitten squints through hard carves and panics when it is about to slide off. */
  private updateMood(dt: number): void {
    const p = this.player;
    this.moodT -= dt;
    let next: Mood = 'calm';
    if (p.moving && !p.airborne && p.surface !== TileType.Snow) {
      const v = p.velocity;
      const ahead = this.levels.surfaceAt(p.pos.x + v.x * 0.16, p.pos.y + v.y * 0.16);
      if (p.surface === TileType.Void || ahead === TileType.Void) next = 'scared';
      else if (p.turnIntensity > 0.9 && Math.abs(p.slip) > 0.3) next = 'squint';
    }
    // Hold a face for a moment so it reads and never flickers.
    if (next === this.mood || (next === 'calm' && this.moodT > 0)) return;
    this.mood = next;
    this.moodT = 0.3;
  }

  private addFx(kind: FxItem['kind'], x: number, y: number, color: string, life: number, text?: string, size?: number): void {
    if (this.fx.length > 24) this.fx.shift();
    this.fx.push({ kind, x, y, age: 0, life, color, ...(text !== undefined ? { text } : {}), ...(size !== undefined ? { size } : {}) });
  }

  /** Hand the controls to a route-following bot (or back to the player with null). */
  setAutopilot(route: BotRoute | null, waits: number[] = []): void {
    this.autopilot = route ? { route, waits, bot: new Bot(route, waits) } : null;
  }

  private resolveInput(): SteerInput {
    if (this.autopilot) {
      this.input.sample();
      return this.autopilot.bot.input(this.levels, this.player, FIXED_DT);
    }
    const f = this.input.sample();
    let target: number | null = null;
    const p = this.player;
    const raft = p.airborne ? null : this.levels.world.raftAt(p.pos.x, p.pos.y);
    let orbit = false;
    if (f.mouseScreen) {
      const aim = this.camera.screenToWorld(f.mouseScreen);
      target = mouseTargetAngle(p.pos, aim);
      // Raft assist: cursor kept on the raft you ride → circle its deck automatically.
      if (raft) {
        const hx = raft.cfg.size.x / 2 + 0.3;
        const hy = raft.cfg.size.y / 2 + 0.3;
        orbit = Math.abs(aim.x - raft.pos.x) <= hx && Math.abs(aim.y - raft.pos.y) <= hy;
      }
    } else if (f.stickAngle !== null) target = f.stickAngle;
    else if (f.mode === 'touch' && raft) orbit = true; // stick released on a raft
    if (orbit && raft && this.onFirstRaft) {
      this.onFirstRaft();
      this.onFirstRaft = null;
    }
    const intent = this.input.intent;
    this.input.intent = false;
    return {
      targetAngle: target,
      turnAxis: f.turnAxis,
      forward: f.forward,
      hop: f.hop,
      hopFromForward: f.hopFromForward,
      intent,
      orbit,
    };
  }

  /** The Frost Shield took the hit: burst the bubble and wait for the player to steer again. */
  private onRescued(): void {
    const { x, y } = this.player.pos;
    this.frost.interrupt();
    this.curl = 0;
    this.trail.cut();
    this.input.flush();
    sound.stopContinuous();
    sound.crystal();
    this.camera.shake(0.12, 0.15);
    this.particles.burstShards(x, y, ['#DFFBFF', '#8FF6FF', '#FFFFFF'], 12);
    this.addFx('ring', x, y, '#BFF6FF', 0.6, undefined, 1.8);
    this.addFx('text', x, y, '#BFF6FF', 1.1, 'SAVED!', 0.5);
  }

  /** Charge Frost Energy and show what earned it. */
  private updateFrost(dt: number): void {
    const f = this.frost;
    if (!f.enabled || this.levels.state === 'cleared') return;
    const p = this.player;
    f.update(this.levels, p, dt);
    if (f.skimSide && Math.random() < dt * 45) {
      const a = p.velDir + (f.skimSide * Math.PI) / 2;
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      this.particles.chips(p.pos.x + nx * 0.45, p.pos.y + ny * 0.45, nx, ny, '#DFFBFF');
    }
    for (const e of f.events) {
      if (e.kind === 'full') {
        sound.frostFull();
        this.addFx('ring', p.pos.x, p.pos.y, '#FFE14D', 0.5, undefined, 1.6);
        this.onFrostFull?.();
      } else {
        sound.chain(e.combo);
        const text = MOVE_TEXT[e.move] + (e.combo > 1 ? ` ×${e.combo}` : '');
        this.addFx('text', e.at.x, e.at.y, e.move === 'graze' ? '#FFE14D' : '#FFFFFF', 0.7, text, 0.36 + 0.03 * e.combo);
      }
    }
  }

  private onFrostSpent(kind: 'hop' | 'rush'): void {
    const { x, y } = this.player.pos;
    this.addFx('ring', x, y, '#FFE14D', 0.45, undefined, 2);
    this.particles.burstShards(x, y, ['#FFE14D', '#FFFFFF', '#8FF6FF'], 8);
    if (kind === 'rush') {
      sound.rush();
      this.addFx('text', x, y, '#FFE14D', 0.9, 'RUSH!', 0.55);
    }
  }

  /** Move on to the next checkpoint, or clear the level when stuck on its last section. */
  skipSection(): void {
    const lv = this.levels;
    if (!this.assist.canSkip(lv)) return;
    this.assist.skipped = true;
    if (lv.skipCheckpoint()) {
      lv.state = 'playing';
      lv.respawnReset();
      this.spawnAt();
      this.camera.pullTo(lv.activeCheckpoint.pos, 0.35);
      sound.checkpoint();
    } else {
      lv.state = 'cleared';
      lv.timerRunning = false;
      this.clearedT = 0;
      this.player.speed = 0;
      sound.stopContinuous();
    }
  }

  /** Death: shatter, 70 ms hit-stop, shake, camera pull, respawn at 320 ms. */
  kill(cause: DeathCause): void {
    this.lastDeathCause = cause;
    const lv = this.levels;
    if (lv.state === 'dying' || lv.state === 'cleared') return;
    const p = this.player;
    const pal = THEMES[lv.level.theme];
    const n = 18 + Math.floor(Math.random() * 7);
    if (cause === 'fall') this.particles.puff(p.pos.x, p.pos.y, 6, '#FFFFFF', 1.6); // tumbles down instead of shattering
    else if (cause === 'lava') {
      this.particles.burstShards(p.pos.x, p.pos.y, ['#FF8A2A', '#FFC24D', '#3A2A2A'], n);
      this.particles.puff(p.pos.x, p.pos.y, 10, 'rgba(90,80,85,0.9)', 1.8);
    } else this.particles.burstShards(p.pos.x, p.pos.y, [...skinColors(this.skin), pal.iceTop, '#FFFFFF'], n);
    lv.registerDeath();
    this.assist.onDeath(lv);
    this.frost.fail();
    sound.crash();
    sound.stopContinuous();
    lv.state = 'dying';
    this.dyingT = 0;
    this.pulling = false;
    this.loop.hitstop(DEATH_HITSTOP);
    this.camera.shake(0.22, 0.25);
    this.flash = 1;
    if (this.demo) this.onDemoEnd?.();
    else this.onDeath?.(cause);
  }

  private ghostView(): FrameView['ghost'] {
    if (this.opts.capture || this.demo || !this.ghostEnabled || !this.ghost.hasGhost) return null;
    const f = this.ghost.sample(this.levels.time);
    return f ? { x: f.x, y: f.y, heading: f.a } : null;
  }

  // ------------------------------------------------------------------ rendering
  private render(alpha: number, realDt: number): void {
    this.fpsAcc += realDt;
    this.fpsFrames++;
    if (this.fpsAcc >= 0.5) {
      this.fps = this.fpsFrames / this.fpsAcc;
      this.fpsAcc = 0;
      this.fpsFrames = 0;
      this.governQuality();
    }
    this.camera.tick(realDt);
    for (const f of this.fx) f.age += realDt;
    while (this.fx.length && this.fx[0]!.age > this.fx[0]!.life) this.fx.shift();
    if (this.flash > 0) this.flash = Math.max(0, this.flash - realDt * 5);
    const p = this.player;
    const lv = this.levels;
    const dying = lv.state === 'dying';
    const falling = dying && this.lastDeathCause === 'fall';
    const a = Math.min(1, Math.max(0, alpha));
    const pos = { x: lerp(p.prevPos.x, p.pos.x, a), y: lerp(p.prevPos.y, p.pos.y, a) };
    const touch = this.input.mode === 'touch' && !this.opts.capture && !this.demo && this.input.enabled;

    const view: FrameView = {
      level: lv.level,
      world: lv.world,
      cracks: lv.cracks,
      activeCheckpointId: lv.activeCheckpoint.id,
      player: {
        pos,
        heading: p.heading,
        visible: !dying || falling,
        fall: falling ? Math.min(1, this.dyingT / (DEATH_RESPAWN_AT - DEATH_HITSTOP)) : null,
        mood: lv.state === 'cleared' ? 'happy' : this.mood,
        scale: easeOutBack(this.spawnPopT),
        hopReadiness: p.hopReadiness,
        hopUnlocked: p.hopUnlocked,
        airborne: p.airborne,
        cursed: p.cursed,
        slip: p.slip,
        hopFlash: this.hopFlash,
        curl: this.curl,
        roll: this.roll,
        shield: this.assist.shield ? 1 : this.assist.immunity > 0 ? 0.35 + 0.35 * Math.sin(this.simTime * 24) : 0,
        frost: this.frost.enabled ? this.frost.energy : null,
        action: p.hopUnlocked ? 'HOP' : 'RUSH',
        skin: this.skin,
        halo: this.halo,
        light: p.perk.light,
      },
      trail: { trail: this.trail, style: this.trailStyle, now: this.simTime },
      coinsTaken: this.coinsTaken,
      fx: this.fx,
      flash: this.demo ? 0 : this.flash,
      ghost: this.ghostView(),
      hud: { level: lv.level.id, deaths: lv.deaths, time: lv.time, stars: lv.world.starsTaken, show: false },
      touch: {
        hopButton: touch && this.input.hopEnabled ? this.input.hopButton : null,
        stick: touch ? this.input.stick : null,
      },
      overlay: null,
      debug: this.opts.debug
        ? {
            fps: this.fps,
            text: `q:${this.renderer.renderQuality.toFixed(2)} mode:${this.input.mode} spd:${p.speed.toFixed(2)} surf:${TileType[p.surface]} slip:${p.slip.toFixed(2)} cd:${p.hopCooldown.toFixed(2)}`,
          }
        : null,
      time: this.simTime,
    };
    this.renderer.render(this.camera, view, this.particles);
    this.onFrame?.();
  }

  /** Snapshot for the DOM HUD. */
  get hud(): { id: number; name: string; deaths: number; time: number; stars: number; starsTotal: number; par: number; canSkip: boolean; skipped: boolean; style: number | null; combo: number } {
    const lv = this.levels;
    return { id: lv.level.id, name: lv.level.name, deaths: lv.deaths, time: lv.time, stars: lv.world.starsTaken, starsTotal: lv.world.stars.length, par: lv.level.parTime, canSkip: this.assist.canSkip(lv), skipped: this.assist.skipped, style: this.frost.enabled ? this.frost.points : null, combo: this.frost.combo };
  }
}

