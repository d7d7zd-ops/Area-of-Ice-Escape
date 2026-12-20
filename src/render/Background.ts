import { THEMES } from '../config/constants';
import type { Camera } from '../engine/Camera';
import { mulberry32 } from '../engine/MathUtil';
import { shade } from './color';

type Theme = keyof typeof THEMES;

interface Mote {
  x: number;
  y: number;
  z: number; // parallax depth 0.15 (far) .. 1 (near)
  s: number; // size
  p: number; // phase
}

/**
 * Screen-space abyss behind the ice: theme gradient + vignette, and one ambient layer with
 * camera parallax — drifting snow (Glacier), flowing aurora bands (Rift) or rising embers (Magma).
 */
export class Background {
  private grad: HTMLCanvasElement | null = null;
  private gradKey = '';
  private motes: Mote[] = [];

  constructor() {
    const rng = mulberry32(1234);
    for (let i = 0; i < 110; i++) this.motes.push({ x: rng(), y: rng(), z: 0.15 + rng() * 0.85, s: rng(), p: rng() * Math.PI * 2 });
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, theme: Theme, cam: Camera, time: number): void {
    const key = `${theme}:${w}x${h}`;
    if (key !== this.gradKey) {
      this.grad = this.bakeGradient(w, h, theme);
      this.gradKey = key;
    }
    ctx.drawImage(this.grad!, 0, 0, w, h);
    if (theme === 'glacier') this.snow(ctx, w, h, cam, time);
    else if (theme === 'rift') this.aurora(ctx, w, h, cam, time);
    else this.embers(ctx, w, h, cam, time);
  }

  private bakeGradient(w: number, h: number, theme: Theme): HTMLCanvasElement {
    const c = document.createElement('canvas');
    // Low-res is fine for smooth gradients and keeps memory tiny.
    c.width = Math.max(2, Math.round(w / 4));
    c.height = Math.max(2, Math.round(h / 4));
    const ctx = c.getContext('2d')!;
    const base = THEMES[theme].abyss;
    const lg = ctx.createLinearGradient(0, 0, 0, c.height);
    lg.addColorStop(0, shade(base, 0.12));
    lg.addColorStop(0.55, base);
    lg.addColorStop(1, shade(base, -0.45));
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, c.width, c.height);
    const glow = theme === 'magma' ? 'rgba(255,90,20,0.22)' : theme === 'rift' ? 'rgba(120,80,255,0.16)' : 'rgba(80,200,255,0.12)';
    const rg = ctx.createRadialGradient(c.width * 0.5, theme === 'magma' ? c.height * 1.05 : c.height * 0.25, 0, c.width * 0.5, c.height * 0.5, Math.max(c.width, c.height) * 0.75);
    rg.addColorStop(0, glow);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, c.width, c.height);
    // Vignette
    const vg = ctx.createRadialGradient(c.width / 2, c.height / 2, Math.min(c.width, c.height) * 0.35, c.width / 2, c.height / 2, Math.max(c.width, c.height) * 0.8);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, c.width, c.height);
    return c;
  }

  private snow(ctx: CanvasRenderingContext2D, w: number, h: number, cam: Camera, t: number): void {
    ctx.fillStyle = '#CFEFFF';
    for (const m of this.motes) {
      const par = m.z * 0.35;
      const x = wrap(m.x * w - cam.x * cam.scale * par + Math.sin(t * 0.6 + m.p) * 14 * m.z, w);
      const y = wrap(m.y * h - cam.y * cam.scale * par + t * (10 + 26 * m.z), h);
      ctx.globalAlpha = 0.18 + 0.4 * m.z;
      const r = 0.8 + m.s * 1.8 * m.z;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private aurora(ctx: CanvasRenderingContext2D, w: number, h: number, cam: Camera, t: number): void {
    const bands = [
      { y: 0.22, amp: 0.07, col: 'rgba(99,245,255,', par: 0.08, speed: 0.15, width: 0.16 },
      { y: 0.42, amp: 0.09, col: 'rgba(168,85,247,', par: 0.14, speed: -0.11, width: 0.2 },
      { y: 0.68, amp: 0.06, col: 'rgba(255,30,142,', par: 0.2, speed: 0.08, width: 0.12 },
    ];
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of bands) {
      const off = -cam.x * cam.scale * b.par;
      const baseY = b.y * h - cam.y * cam.scale * b.par * 0.5;
      const bw = b.width * h;
      for (let layer = 0; layer < 3; layer++) {
        ctx.beginPath();
        for (let i = 0; i <= 24; i++) {
          const x = (i / 24) * w;
          const u = (x - off) / w;
          const y = baseY + Math.sin(u * 5.5 + t * b.speed * 6 + layer) * b.amp * h + Math.sin(u * 13 - t * 0.4) * 8;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `${b.col}${0.05 + 0.02 * Math.sin(t * 0.7 + layer)})`;
        ctx.lineWidth = bw * (1 - layer * 0.3);
        ctx.stroke();
      }
    }
    ctx.restore();
    // Sparse stars.
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < 50; i++) {
      const m = this.motes[i]!;
      ctx.globalAlpha = 0.2 + 0.3 * (0.5 + 0.5 * Math.sin(t * 2 + m.p));
      ctx.fillRect(wrap(m.x * w - cam.x * cam.scale * 0.04, w), wrap(m.y * h - cam.y * cam.scale * 0.04, h), 1.5, 1.5);
    }
    ctx.globalAlpha = 1;
  }

  private embers(ctx: CanvasRenderingContext2D, w: number, h: number, cam: Camera, t: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const m of this.motes) {
      const par = m.z * 0.3;
      const x = wrap(m.x * w - cam.x * cam.scale * par + Math.sin(t * 1.3 + m.p) * 10, w);
      const y = wrap(m.y * h - cam.y * cam.scale * par - t * (18 + 40 * m.z), h);
      const flick = 0.5 + 0.5 * Math.sin(t * 9 + m.p * 7);
      ctx.fillStyle = m.s > 0.5 ? '#FF6B00' : '#FFB347';
      ctx.globalAlpha = (0.15 + 0.45 * m.z) * (0.6 + 0.4 * flick);
      const r = 0.7 + m.s * 1.6 * m.z;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

const wrap = (v: number, m: number): number => ((v % m) + m) % m;
