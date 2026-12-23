import {
  CAMERA_FOLLOW_RATE,
  CAMERA_LOOK_RATE,
  CAMERA_LOOK_MAX,
  CAMERA_LOOK_TIME,
  CAMERA_MAX_PX,
  CAMERA_MIN_PX,
  CAMERA_MIN_TILES_X,
  CAMERA_VISIBLE_AREA,
} from '../config/constants';
import type { Vec2 } from '../level/types';
import { clamp, easeOutCubic, expFactor } from './MathUtil';

/**
 * World camera: velocity look-ahead with exponential smoothing, trauma-style screen shake,
 * and an eased "pull back to checkpoint" used by the respawn sequence.
 */
export class Camera {
  /** Smoothed camera centre in world tiles. */
  x = 0;
  y = 0;
  /** Pixels per tile (CSS px). */
  scale = 48;
  viewW = 1;
  viewH = 1;

  private look: Vec2 = { x: 0, y: 0 };
  private shakeAmp = 0;
  private shakeDur = 0;
  private shakeT = 0;
  private shakeOff: Vec2 = { x: 0, y: 0 };

  private pull: { from: Vec2; to: Vec2; t: number; dur: number } | null = null;

  resize(w: number, h: number): void {
    this.viewW = w;
    this.viewH = h;
    this.scale = clamp(Math.min(Math.sqrt((w * h) / CAMERA_VISIBLE_AREA), w / CAMERA_MIN_TILES_X), CAMERA_MIN_PX, CAMERA_MAX_PX);
  }

  snap(p: Vec2): void {
    this.x = p.x;
    this.y = p.y;
    this.look = { x: 0, y: 0 };
    this.pull = null;
  }

  /** Smoothly follow `target`, leading along `vel` (tiles/s). */
  follow(target: Vec2, vel: Vec2, dt: number): void {
    if (this.pull) return;
    const mx = (this.viewW / this.scale) * CAMERA_LOOK_MAX;
    const my = (this.viewH / this.scale) * CAMERA_LOOK_MAX;
    const lx = clamp(vel.x * CAMERA_LOOK_TIME, -mx, mx);
    const ly = clamp(vel.y * CAMERA_LOOK_TIME, -my, my);
    const kl = expFactor(CAMERA_LOOK_RATE, dt);
    this.look.x += (lx - this.look.x) * kl;
    this.look.y += (ly - this.look.y) * kl;
    const k = expFactor(CAMERA_FOLLOW_RATE, dt);
    this.x += (target.x + this.look.x - this.x) * k;
    this.y += (target.y + this.look.y - this.y) * k;
  }

  /** Begin an easeOutCubic pull from the current centre to `to` over `dur` seconds. */
  pullTo(to: Vec2, dur: number): void {
    this.pull = { from: { x: this.x, y: this.y }, to: { ...to }, t: 0, dur };
    this.look = { x: 0, y: 0 };
  }

  get pulling(): boolean {
    return this.pull !== null;
  }

  shake(amp: number, dur: number): void {
    if (amp >= this.shakeAmp * (1 - this.shakeT / Math.max(this.shakeDur, 1e-6))) {
      this.shakeAmp = amp;
      this.shakeDur = dur;
      this.shakeT = 0;
    }
  }

  /** Advance time-based effects; runs on real time so it works during hit-stop. */
  tick(dt: number): void {
    if (this.pull) {
      this.pull.t += dt;
      const e = easeOutCubic(this.pull.t / this.pull.dur);
      this.x = this.pull.from.x + (this.pull.to.x - this.pull.from.x) * e;
      this.y = this.pull.from.y + (this.pull.to.y - this.pull.from.y) * e;
      if (this.pull.t >= this.pull.dur) this.pull = null;
    }
    if (this.shakeT < this.shakeDur) {
      this.shakeT += dt;
      const k = 1 - this.shakeT / this.shakeDur;
      const a = this.shakeAmp * k * k;
      this.shakeOff.x = (Math.random() * 2 - 1) * a;
      this.shakeOff.y = (Math.random() * 2 - 1) * a;
    } else {
      this.shakeOff.x = 0;
      this.shakeOff.y = 0;
    }
  }

  /** Top-left world coordinate of the view (including shake). */
  get left(): number {
    return this.x + this.shakeOff.x - this.viewW / 2 / this.scale;
  }
  get top(): number {
    return this.y + this.shakeOff.y - this.viewH / 2 / this.scale;
  }

  worldToScreen(p: Vec2): Vec2 {
    return { x: (p.x - this.left) * this.scale, y: (p.y - this.top) * this.scale };
  }

  /** Screen → world, ignoring shake so steering never jitters. */
  screenToWorld(s: Vec2): Vec2 {
    return {
      x: (s.x - this.viewW / 2) / this.scale + this.x,
      y: (s.y - this.viewH / 2) / this.scale + this.y,
    };
  }
}
