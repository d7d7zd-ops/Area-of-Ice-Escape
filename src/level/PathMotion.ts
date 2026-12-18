import type { Vec2 } from './types';

/**
 * Deterministic motion along waypoints as a pure function of time: closed loops or
 * ping-pong with optional pauses at both ends. Used by saws and rafts.
 */
export class PathMotion {
  private readonly pts: Vec2[];
  private readonly cum: number[] = [0];
  readonly length: number;
  readonly period: number;
  private readonly travel: number;

  constructor(
    waypoints: Vec2[],
    private readonly speed: number,
    private readonly closed: boolean,
    private readonly pause = 0,
    private readonly phase = 0,
  ) {
    this.pts = waypoints.length > 0 ? waypoints.map((p) => ({ ...p })) : [{ x: 0, y: 0 }];
    if (closed && this.pts.length > 2) this.pts.push({ ...this.pts[0]! });
    let L = 0;
    for (let i = 1; i < this.pts.length; i++) {
      L += Math.hypot(this.pts[i]!.x - this.pts[i - 1]!.x, this.pts[i]!.y - this.pts[i - 1]!.y);
      this.cum.push(L);
    }
    this.length = L;
    this.travel = speed > 0 ? L / speed : 0;
    this.period = closed ? this.travel : 2 * (this.travel + pause);
  }

  /** Position at absolute time t (seconds). */
  at(t: number, out: Vec2 = { x: 0, y: 0 }): Vec2 {
    if (this.length <= 0 || this.period <= 0) {
      out.x = this.pts[0]!.x;
      out.y = this.pts[0]!.y;
      return out;
    }
    let u = (t / this.period + this.phase) % 1;
    if (u < 0) u += 1;
    let tt = u * this.period;
    let d: number;
    if (this.closed) {
      d = tt * this.speed;
    } else {
      // [pause at start][travel forward][pause at end][travel back]
      if (tt < this.pause) d = 0;
      else if ((tt -= this.pause) < this.travel) d = tt * this.speed;
      else if ((tt -= this.travel) < this.pause) d = this.length;
      else d = this.length - (tt - this.pause) * this.speed;
    }
    return this.pointAt(d, out);
  }

  pointAt(d: number, out: Vec2): Vec2 {
    d = Math.max(0, Math.min(this.length, d));
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i]! < d) i++;
    const a = this.pts[i - 1]!;
    const b = this.pts[i]!;
    const seg = this.cum[i]! - this.cum[i - 1]! || 1;
    const k = (d - this.cum[i - 1]!) / seg;
    out.x = a.x + (b.x - a.x) * k;
    out.y = a.y + (b.y - a.y) * k;
    return out;
  }
}
