import { FIXED_DT, MAX_FRAME_DT, MAX_STEPS_PER_FRAME } from '../config/constants';

export interface LoopCallbacks {
  /** Fixed 60 Hz simulation step. */
  update(dt: number): void;
  /** Render with interpolation factor alpha in [0,1) between the last two sim states. */
  render(alpha: number, realDt: number): void;
}

/**
 * Fixed-timestep accumulator loop. Real frame time is clamped so a background tab
 * never produces a huge catch-up step (no tunnelling through walls).
 */
export class GameLoop {
  private acc = 0;
  private last = 0;
  private rafId = 0;
  private running = false;
  /** When paused, update() is not called but render() keeps running. */
  paused = false;
  /** Simulation speed multiplier (debug slow-mo / daily modifiers). */
  timeScale = 1;
  /** Remaining real seconds of hit-stop (simulation frozen, render continues). */
  private freeze = 0;

  constructor(private readonly cb: LoopCallbacks) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.acc = 0;
    this.rafId = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  /** Freeze the simulation for `seconds` of real time (hit-stop). */
  hitstop(seconds: number): void {
    this.freeze = Math.max(this.freeze, seconds);
  }

  private frame = (now: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.frame);
    let realDt = (now - this.last) / 1000;
    this.last = now;
    if (realDt < 0) realDt = 0;
    if (realDt > MAX_FRAME_DT) realDt = MAX_FRAME_DT;

    if (!this.paused) {
      let simDt = realDt * this.timeScale;
      if (this.freeze > 0) {
        const f = Math.min(this.freeze, realDt);
        this.freeze -= f;
        simDt = Math.max(0, simDt - f * this.timeScale);
      }
      this.acc += simDt;
      let steps = 0;
      while (this.acc >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
        this.cb.update(FIXED_DT);
        this.acc -= FIXED_DT;
        steps++;
      }
      if (steps >= MAX_STEPS_PER_FRAME) this.acc = 0;
    }
    this.cb.render(this.paused ? 1 : this.acc / FIXED_DT, realDt);
  };
}
