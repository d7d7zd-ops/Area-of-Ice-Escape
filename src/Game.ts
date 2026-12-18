import { DEATH_HITSTOP, DEATH_RESPAWN_AT, SPAWN_POP_TIME, THEMES } from './config/constants';
import { Camera } from './engine/Camera';
import { GameLoop } from './engine/GameLoop';
import { InputManager } from './engine/InputManager';
import { easeOutBack, lerp } from './engine/MathUtil';
import type { InteractionEvent } from './level/EntityWorld';
import { LevelManager } from './level/LevelManager';
import { TileType, type LevelData } from './level/types';
import { PlayerPhysics, mouseTargetAngle, type SteerInput } from './physics/PlayerPhysics';
import { ParticleSystem } from './render/ParticleSystem';
import { Renderer, formatTime, type FrameView } from './render/Renderer';

export type DeathCause = 'fall' | 'saw' | 'spike' | 'laser' | 'gate' | 'avalanche';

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
  private readonly contacts: InteractionEvent[] = [];
  lastDeathCause: DeathCause = 'fall';

  constructor(
    canvas: HTMLCanvasElement,
    private readonly opts: GameOptions,
  ) {
    this.renderer = new Renderer(canvas);
    this.input = new InputManager(canvas);
    this.input.onMetaKey = (k) => this.onMeta(k);
    canvas.addEventListener('pointerdown', () => {
      if (this.levels.state === 'cleared' && this.clearedT > 0.6) this.restartLevel();
    });
    this.loop = new GameLoop({
      update: (dt) => this.update(dt),
      render: (alpha, realDt) => this.render(alpha, realDt),
    });
  }

  start(level: LevelData): void {
    this.loadLevel(level);
    this.loop.start();
  }

  resize(w: number, h: number): void {
    this.camera.resize(w, h);
    this.renderer.resize(w, h);
    this.input.setViewport(w, h);
  }

  loadLevel(level: LevelData): void {
    this.levels.load(level);
    this.player.hopUnlocked = level.unlockHop || this.opts.forceHop;
    this.input.hopEnabled = this.player.hopUnlocked;
    this.restartLevel();
  }

  restartLevel(): void {
    this.levels.restart();
    this.coinsTaken.clear();
    this.particles.clear();
    this.spawnAt();
    this.camera.snap(this.levels.activeCheckpoint.pos);
    this.loop.paused = false;
  }

  private spawnAt(): void {
    this.player.reset(this.levels.activeCheckpoint);
    this.spawnPopT = 0;
    this.input.flush();
    this.particles.puff(this.player.pos.x, this.player.pos.y, 10, '#FFFFFF', 2.2);
  }

  private onMeta(k: 'pause' | 'restart' | 'confirm'): void {
    if (k === 'pause') {
      if (this.levels.state !== 'cleared') this.loop.paused = !this.loop.paused;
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
    // Entities move first so rafts can carry the player by exactly their displacement.
    lv.tick(dt, !p.spawnHold);
    const raft = p.airborne ? null : lv.world.raftAt(p.pos.x, p.pos.y);
    p.carry.x = raft ? raft.vel.x : 0;
    p.carry.y = raft ? raft.vel.y : 0;
    p.step(dt, steer, lv);

    if (!p.spawnHold && (lv.state === 'ready' || !lv.timerRunning)) {
      lv.state = 'playing';
      lv.timerRunning = true;
    }

    for (const ev of p.events) {
      if (ev === 'hop') {
        this.particles.puff(p.prevPos.x, p.prevPos.y, 8, 'rgba(200,250,255,0.9)', 1.2);
      } else if (ev === 'fall') {
        this.kill('fall');
        return;
      }
    }

    // Thin ice starts to give way under the skater.
    if (!p.airborne && lv.touch(p.pos.x, p.pos.y)) {
      this.particles.puff(p.pos.x, p.pos.y, 5, 'rgba(184,216,232,0.9)', 1.4);
    }

    // Entity contacts: hazards, bumpers, pickups.
    this.contacts.length = 0;
    lv.world.interact(p.pos, p.prevPos, p.velDir, p.airborne, this.contacts);
    for (const ev of this.contacts) {
      switch (ev.kind) {
        case 'death':
          this.kill(ev.cause);
          return;
        case 'bounce':
          p.bounce(ev.heading, ev.pos);
          this.camera.shake(0.08, 0.12);
          this.particles.puff(ev.at.x, ev.at.y, 8, '#FFD400', 2.5);
          break;
        case 'crystal':
          p.refillHop();
          this.particles.puff(ev.at.x, ev.at.y, 12, '#FF5CF0', 3);
          break;
        case 'key':
          this.particles.puff(ev.at.x, ev.at.y, 12, '#FFD400', 3);
          break;
        case 'star':
          this.particles.burstShards(ev.at.x, ev.at.y, ['#FFD400', '#FFF3A0'], 10);
          break;
      }
    }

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

    if (lv.checkCheckpoint(p.pos)) {
      this.particles.puff(p.pos.x, p.pos.y, 14, '#33E1FF', 3);
    }

    if (lv.isFinish(p.pos)) {
      lv.state = 'cleared';
      lv.timerRunning = false;
      this.clearedT = 0;
      for (let i = 0; i < 4; i++) this.particles.burstShards(p.pos.x, p.pos.y, ['#FF2E63', '#FFD400', '#5CE1E6', '#FFFFFF'], 10);
    }

    this.camera.follow(p.pos, p.velocity, dt);
  }

  private resolveInput(): SteerInput {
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
    lv.state = 'dying';
    this.dyingT = 0;
    this.pulling = false;
    this.loop.hitstop(DEATH_HITSTOP);
    this.camera.shake(0.22, 0.25);
  }

  // ------------------------------------------------------------------ rendering
  private render(alpha: number, realDt: number): void {
    this.fpsAcc += realDt;
    this.fpsFrames++;
    if (this.fpsAcc >= 0.5) {
      this.fps = this.fpsFrames / this.fpsAcc;
      this.fpsAcc = 0;
      this.fpsFrames = 0;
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
        lines: [`Time ${formatTime(lv.time)}   ·   Deaths ${lv.deaths}`, 'Press Enter / tap to replay'],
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
      },
      coinsTaken: this.coinsTaken,
      hud: { level: lv.level.id, deaths: lv.deaths, time: lv.time, stars: lv.world.starsTaken, show: !capture },
      touch: {
        hopButton: touch && p.hopUnlocked ? this.input.hopButton : null,
        stick: touch ? this.input.stick : null,
      },
      overlay,
      debug: this.opts.debug
        ? {
            fps: this.fps,
            text: `mode:${this.input.mode} spd:${p.speed.toFixed(2)} surf:${TileType[p.surface]} slip:${p.slip.toFixed(2)} cd:${p.hopCooldown.toFixed(2)}`,
          }
        : null,
      time: this.simTime,
    };
    this.renderer.render(this.camera, view, this.particles);
  }
}

