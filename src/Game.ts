import { DEATH_HITSTOP, DEATH_RESPAWN_AT, FIXED_DT, HOP_DISTANCE, SPAWN_POP_TIME, THEMES } from './config/constants';
import type { SkinId, TrailId } from './config/cosmetics';
import { Trail } from './render/TrailRenderer';
import { sound } from './audio/SoundEngine';
import { Camera } from './engine/Camera';
import { GameLoop } from './engine/GameLoop';
import { InputManager, type MetaKey } from './engine/InputManager';
import { easeOutBack, lerp } from './engine/MathUtil';
import { simStep, type DeathCause, type SimEvent } from './engine/SimCore';
import { Bot, type BotRoute } from './level/Bot';
import { GhostRecorder } from './level/GhostRecorder';
import { LevelManager } from './level/LevelManager';
import { TileType, type LevelData } from './level/types';
import { PlayerPhysics, mouseTargetAngle, type SteerInput } from './physics/PlayerPhysics';
import { ParticleSystem } from './render/ParticleSystem';
import { Renderer, formatTime, type FrameView } from './render/Renderer';

export type { DeathCause };

export interface LoadOptions {
  /** Simulation speed multiplier (daily "1.2x Speed"). */
  timeScale?: number;
  /** Ghost / best-time storage key (default `L<id>`). */
  ghostKey?: string;
}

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
  private readonly trail = new Trail();
  private hopFlash = 0;
  /** Equipped cosmetics. */
  skin: SkinId = 'frost-cube';
  trailStyle: TrailId = 'ice-mist';
  /** Called when the player asks for the next level from the clear screen. */
  onNext: (() => void) | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly opts: GameOptions,
  ) {
    this.renderer = new Renderer(canvas);
    this.input = new InputManager(canvas);
    this.input.onMetaKey = (k) => this.onMeta(k);
    canvas.addEventListener('pointerdown', () => {
      if (this.levels.state === 'cleared' && this.clearedT > 0.6) this.advance();
    });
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
    this.player.hopUnlocked = level.unlockHop || this.opts.forceHop;
    this.input.hopEnabled = this.player.hopUnlocked;
    this.restartLevel();
  }

  restartLevel(): void {
    this.trail.clear();
    if (this.autopilot) this.autopilot.bot = new Bot(this.autopilot.route, this.autopilot.waits);
    this.levels.restart();
    this.ghost.reset();
    this.newBest = false;
    this.coinsTaken.clear();
    this.particles.clear();
    this.spawnAt();
    this.camera.snap(this.levels.activeCheckpoint.pos);
    this.loop.paused = false;
  }

  private spawnAt(): void {
    this.player.reset(this.levels.activeCheckpoint);
    this.trail.cut();
    this.spawnPopT = 0;
    this.input.flush();
    this.particles.puff(this.player.pos.x, this.player.pos.y, 10, '#FFFFFF', 2.2);
  }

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
      else if (this.levels.state === 'cleared') this.advance();
    }
  }

  /** From the clear screen: next level when available, otherwise replay. */
  private advance(): void {
    if (this.onNext) this.onNext();
    else this.restartLevel();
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
      lv.tick(dt, false);
      this.input.sample();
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
    simStep(lv, p, steer, dt, this.events);
    if (lv.timerRunning || this.events.some((e) => e.kind === 'finish')) this.ghost.record(p.pos.x, p.pos.y, p.heading, true);
    for (const ev of this.events) {
      switch (ev.kind) {
        case 'death':
          this.kill(ev.cause);
          return;
        case 'hop': {
          sound.hop();
          const to = { x: ev.from.x + Math.cos(p.heading) * HOP_DISTANCE, y: ev.from.y + Math.sin(p.heading) * HOP_DISTANCE };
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
          break;
        case 'key':
          sound.key();
          this.particles.puff(ev.at.x, ev.at.y, 12, '#FFD400', 3);
          break;
        case 'star':
          sound.star();
          this.particles.burstShards(ev.at.x, ev.at.y, ['#FFD400', '#FFF3A0'], 10);
          break;
        case 'checkpoint':
          sound.checkpoint();
          this.particles.puff(p.pos.x, p.pos.y, 14, '#33E1FF', 3);
          break;
        case 'finish':
          this.clearedT = 0;
          sound.stopContinuous();
          sound.victory();
          this.newBest = this.ghost.finish(lv.time);
          for (let i = 0; i < 4; i++) this.particles.burstShards(p.pos.x, p.pos.y, ['#FF2E63', '#FFD400', '#5CE1E6', '#FFFFFF'], 10);
          break;
        default:
          break;
      }
    }

    if (p.moving && !p.airborne) this.trail.push(p.pos, this.simTime);
    this.trail.prune(this.simTime);
    if (this.hopFlash > 0) this.hopFlash = Math.max(0, this.hopFlash - dt * 3.5);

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
    if (f.mouseScreen) target = mouseTargetAngle(this.player.pos, this.camera.screenToWorld(f.mouseScreen));
    else if (f.stickAngle !== null) target = f.stickAngle;
    const intent = this.input.intent;
    this.input.intent = false;
    return {
      targetAngle: target,
      turnAxis: f.turnAxis,
      forward: f.forward,
      hop: f.hop,
      hopFromForward: f.hopFromForward,
      intent,
    };
  }

  /** Death: shatter, 70 ms hit-stop, shake, camera pull, respawn at 320 ms. */
  kill(cause: DeathCause): void {
    this.lastDeathCause = cause;
    const lv = this.levels;
    if (lv.state === 'dying' || lv.state === 'cleared') return;
    const p = this.player;
    const pal = THEMES[lv.level.theme];
    const n = 18 + Math.floor(Math.random() * 7);
    this.particles.burstShards(p.pos.x, p.pos.y, ['#E9FBFF', pal.iceTop, '#FFFFFF', pal.iceSide], n);
    lv.registerDeath();
    sound.crash();
    sound.stopContinuous();
    lv.state = 'dying';
    this.dyingT = 0;
    this.pulling = false;
    this.loop.hitstop(DEATH_HITSTOP);
    this.camera.shake(0.22, 0.25);
  }

  private ghostView(): FrameView['ghost'] {
    if (this.opts.capture || !this.ghost.hasGhost) return null;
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
    const p = this.player;
    const lv = this.levels;
    const dying = lv.state === 'dying';
    const a = Math.min(1, Math.max(0, alpha));
    const pos = { x: lerp(p.prevPos.x, p.pos.x, a), y: lerp(p.prevPos.y, p.pos.y, a) };
    const capture = this.opts.capture;
    const touch = this.input.mode === 'touch' && !capture;

    let overlay: FrameView['overlay'] = null;
    if (lv.state === 'cleared' && !capture) {
      overlay = {
        title: 'LEVEL CLEARED!',
        lines: [
          `Time ${formatTime(lv.time)}   ·   Deaths ${lv.deaths}   ·   Stars ${lv.world.starsTaken}/${lv.world.stars.length}`,
          this.newBest ? 'NEW PERSONAL BEST!' : `Best ${this.ghost.bestTime !== null ? formatTime(this.ghost.bestTime) : '--'}   ·   Par ${formatTime(lv.level.parTime)}`,
          this.onNext ? 'Enter / tap: next level  ·  R: replay' : 'Enter / tap / R: replay',
        ],
      };
    } else if (this.loop.paused) {
      overlay = { title: 'PAUSED', lines: ['Esc / Enter to resume  ·  R to restart'] };
    }

    const view: FrameView = {
      level: lv.level,
      world: lv.world,
      cracks: lv.cracks,
      activeCheckpointId: lv.activeCheckpoint.id,
      player: {
        pos,
        heading: p.heading,
        visible: !dying,
        scale: easeOutBack(this.spawnPopT),
        hopReadiness: p.hopReadiness,
        hopUnlocked: p.hopUnlocked,
        airborne: p.airborne,
        cursed: p.cursed,
        slip: p.slip,
        hopFlash: this.hopFlash,
        skin: this.skin,
      },
      trail: { trail: this.trail, style: this.trailStyle, now: this.simTime },
      coinsTaken: this.coinsTaken,
      ghost: this.ghostView(),
      hud: { level: lv.level.id, deaths: lv.deaths, time: lv.time, stars: lv.world.starsTaken, show: !capture },
      touch: {
        hopButton: touch && p.hopUnlocked ? this.input.hopButton : null,
        stick: touch ? this.input.stick : null,
      },
      overlay,
      debug: this.opts.debug
        ? {
            fps: this.fps,
            text: `q:${this.renderer.renderQuality.toFixed(2)} mode:${this.input.mode} spd:${p.speed.toFixed(2)} surf:${TileType[p.surface]} slip:${p.slip.toFixed(2)} cd:${p.hopCooldown.toFixed(2)}`,
          }
        : null,
      time: this.simTime,
    };
    this.renderer.render(this.camera, view, this.particles);
  }
}

