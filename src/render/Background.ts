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
  /** Baked far / near silhouette strips per theme+size. */
  private layers: { key: string; far: HTMLCanvasElement; near: HTMLCanvasElement } | null = null;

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
    if (theme === 'rift' || theme === 'fairy') this.aurora(ctx, w, h, cam, time, theme === 'fairy');
    if (theme === 'rainbow') this.rainbowSky(ctx, w, h, cam, time);
    this.silhouettes(ctx, w, h, theme, cam, time);
    if (theme === 'glacier') this.snow(ctx, w, h, cam, time);
    else if (theme === 'magma') this.embers(ctx, w, h, cam, time);
    else if (theme === 'fairy') this.fireflies(ctx, w, h, cam, time);
    else if (theme === 'rainbow') this.sparkles(ctx, w, h, cam, time);
  }

  /** Two parallax ranges of distant scenery (icebergs / floating isles / volcanoes). */
  private silhouettes(ctx: CanvasRenderingContext2D, w: number, h: number, theme: Theme, cam: Camera, t: number): void {
    const key = `${theme}:${w}x${h}`;
    if (!this.layers || this.layers.key !== key) {
      this.layers = { key, far: bakeRange(theme, w, h, 0), near: bakeRange(theme, w, h, 1) };
    }
    const draw = (img: HTMLCanvasElement, par: number, yOff: number): void => {
      const iw = img.width; // strip tiles horizontally
      const off = wrap(-cam.x * cam.scale * par, iw);
      const y = h - img.height + yOff - Math.max(-40, Math.min(40, cam.y * cam.scale * par * 0.15));
      ctx.drawImage(img, off - iw, y);
      ctx.drawImage(img, off, y);
      if (off + iw < w) ctx.drawImage(img, off + iw, y);
    };
    ctx.globalAlpha = 0.7;
    draw(this.layers.far, 0.05, 30);
    ctx.globalAlpha = 0.9;
    draw(this.layers.near, 0.11, 60);
    ctx.globalAlpha = 1;
    if (theme === 'magma') {
      // Lava glow breathing at the horizon.
      const a = 0.12 + 0.05 * Math.sin(t * 1.3);
      const g = ctx.createLinearGradient(0, h * 0.75, 0, h);
      g.addColorStop(0, 'rgba(255,90,0,0)');
      g.addColorStop(1, `rgba(255,90,0,${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, h * 0.75, w, h * 0.25);
    }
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
    const glow =
      theme === 'magma'
        ? 'rgba(255,90,20,0.22)'
        : theme === 'rift'
          ? 'rgba(120,80,255,0.16)'
          : theme === 'fairy'
            ? 'rgba(90,255,180,0.14)'
            : theme === 'rainbow'
              ? 'rgba(255,165,205,0.45)'
              : 'rgba(80,200,255,0.12)';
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

  private aurora(ctx: CanvasRenderingContext2D, w: number, h: number, cam: Camera, t: number, fairy = false): void {
    const bands = fairy
      ? [
          { y: 0.2, amp: 0.06, col: 'rgba(120,255,190,', par: 0.08, speed: 0.12, width: 0.16 },
          { y: 0.38, amp: 0.08, col: 'rgba(80,200,255,', par: 0.14, speed: -0.09, width: 0.18 },
        ]
      : [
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

  /** Spirit Glade: glowing fireflies that drift and pulse. */
  private fireflies(ctx: CanvasRenderingContext2D, w: number, h: number, cam: Camera, t: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 70; i++) {
      const m = this.motes[i]!;
      const par = m.z * 0.3;
      const x = wrap(m.x * w - cam.x * cam.scale * par + Math.sin(t * 0.7 + m.p) * 30 * m.z, w);
      const y = wrap(m.y * h - cam.y * cam.scale * par + Math.cos(t * 0.5 + m.p * 2) * 20 * m.z, h);
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.5 + m.p * 5);
      const r = (2 + m.s * 3) * m.z;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3);
      g.addColorStop(0, `rgba(220,255,140,${0.55 * pulse})`);
      g.addColorStop(1, 'rgba(220,255,140,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
    }
    ctx.restore();
  }

  /** Rainbow Dream: a huge soft rainbow arc high in the sky. */
  private rainbowSky(ctx: CanvasRenderingContext2D, w: number, h: number, cam: Camera, t: number): void {
    const cx = w * 0.55 - cam.x * cam.scale * 0.03;
    const cy = h * 1.05 - cam.y * cam.scale * 0.02;
    const R = Math.max(w, h) * 0.75;
    const cols = ['#FF6B8B', '#FFB36B', '#FFE66B', '#7DFF9B', '#6BD5FF', '#9B8BFF'];
    ctx.save();
    ctx.globalAlpha = 0.34 + 0.04 * Math.sin(t * 0.8);
    ctx.lineWidth = R * 0.035;
    cols.forEach((c, i) => {
      ctx.strokeStyle = c;
      ctx.beginPath();
      ctx.arc(cx, cy, R - i * R * 0.035, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
    });
    ctx.restore();
  }

  /** Rainbow Dream: twinkling pastel sparkles. */
  private sparkles(ctx: CanvasRenderingContext2D, w: number, h: number, cam: Camera, t: number): void {
    const cols = ['#FFFFFF', '#FFD1F0', '#D6F7FF', '#FFF4B8'];
    for (let i = 0; i < 80; i++) {
      const m = this.motes[i]!;
      const par = m.z * 0.3;
      const x = wrap(m.x * w - cam.x * cam.scale * par, w);
      const y = wrap(m.y * h - cam.y * cam.scale * par - t * 6 * m.z, h);
      const tw = Math.max(0, Math.sin(t * 3 + m.p * 6));
      const r = (1.5 + m.s * 3) * m.z * tw;
      if (r < 0.3) continue;
      ctx.strokeStyle = cols[i % cols.length]!;
      ctx.globalAlpha = 0.7 * tw;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x - r, y);
      ctx.lineTo(x + r, y);
      ctx.moveTo(x, y - r);
      ctx.lineTo(x, y + r);
      ctx.stroke();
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

/**
 * Bake one horizontally-tiling strip of scenery (width = 2 × screen so it repeats rarely).
 * depth 0 = far (dim, small), 1 = nearer (darker, larger).
 */
const bakeRange = (theme: Theme, w: number, h: number, depth: 0 | 1): HTMLCanvasElement => {
  const W = Math.max(512, Math.round(w)) * 2;
  const H = Math.round(h * (depth ? 0.42 : 0.5));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const rng = mulberry32(theme.length * 977 + depth * 131 + 7);
  const base = THEMES[theme].abyss;
  // Kept close to the sky colour so the playfield always stays the brightest thing on screen.
  const body = depth ? shade(base, -0.35) : shade(base, 0.1);
  const edge =
    theme === 'magma'
      ? 'rgba(255,120,40,0.22)'
      : theme === 'rift'
        ? 'rgba(160,120,255,0.2)'
        : theme === 'fairy'
          ? 'rgba(140,255,200,0.2)'
          : theme === 'rainbow'
            ? 'rgba(255,210,240,0.3)'
            : 'rgba(170,220,255,0.14)';

  if (theme === 'glacier') {
    // Jagged ice peaks with snow caps.
    const n = depth ? 7 : 11;
    for (let i = 0; i < n; i++) {
      const cx = ((i + rng() * 0.6) / n) * W;
      const pw = (depth ? 0.22 : 0.15) * W * (0.6 + rng() * 0.6) * 0.5;
      const ph = H * (0.45 + rng() * 0.5);
      const peakX = cx + (rng() - 0.5) * pw * 0.4;
      // tile horizontally: draw at cx and cx±W
      for (const sh of [-W, 0, W]) {
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.moveTo(cx - pw + sh, H);
        ctx.lineTo(cx - pw * 0.45 + sh, H - ph * 0.55);
        ctx.lineTo(peakX - pw * 0.12 + sh, H - ph * 0.92);
        ctx.lineTo(peakX + sh, H - ph);
        ctx.lineTo(peakX + pw * 0.2 + sh, H - ph * 0.8);
        ctx.lineTo(cx + pw * 0.55 + sh, H - ph * 0.45);
        ctx.lineTo(cx + pw + sh, H);
        ctx.closePath();
        ctx.fill();
        // lit face
        ctx.fillStyle = edge;
        ctx.beginPath();
        ctx.moveTo(peakX + sh, H - ph);
        ctx.lineTo(peakX + pw * 0.2 + sh, H - ph * 0.8);
        ctx.lineTo(cx + pw * 0.55 + sh, H - ph * 0.45);
        ctx.lineTo(peakX + pw * 0.05 + sh, H - ph * 0.55);
        ctx.closePath();
        ctx.fill();
        // snow cap
        ctx.fillStyle = depth ? 'rgba(220,240,255,0.16)' : 'rgba(220,240,255,0.1)';
        ctx.beginPath();
        ctx.moveTo(peakX - pw * 0.12 + sh, H - ph * 0.92);
        ctx.lineTo(peakX + sh, H - ph);
        ctx.lineTo(peakX + pw * 0.2 + sh, H - ph * 0.8);
        ctx.lineTo(peakX + pw * 0.05 + sh, H - ph * 0.78);
        ctx.lineTo(peakX - pw * 0.05 + sh, H - ph * 0.85);
        ctx.closePath();
        ctx.fill();
      }
    }
  } else if (theme === 'fairy') {
    // Giant glowing mushrooms and round spirit trees.
    const n = depth ? 6 : 10;
    for (let i = 0; i < n; i++) {
      const cx = ((i + rng() * 0.7) / n) * W;
      const sz = H * (depth ? 0.5 : 0.35) * (0.6 + rng() * 0.6);
      const mush = rng() < 0.55;
      for (const sh of [-W, 0, W]) {
        const x = cx + sh;
        ctx.fillStyle = body;
        if (mush) {
          ctx.fillRect(x - sz * 0.08, H - sz * 0.75, sz * 0.16, sz * 0.75);
          ctx.beginPath();
          ctx.ellipse(x, H - sz * 0.75, sz * 0.42, sz * 0.24, 0, Math.PI, 0);
          ctx.fill();
          ctx.fillStyle = depth ? 'rgba(130,255,200,0.3)' : 'rgba(130,255,200,0.18)';
          for (let k = 0; k < 4; k++) {
            ctx.beginPath();
            ctx.arc(x + (rng() - 0.5) * sz * 0.6, H - sz * 0.75 - rng() * sz * 0.15, sz * 0.03, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.fillRect(x - sz * 0.05, H - sz * 0.6, sz * 0.1, sz * 0.6);
          ctx.beginPath();
          for (const [ox, oy, r] of [[0, 0.75, 0.32], [-0.22, 0.6, 0.22], [0.22, 0.6, 0.22]] as const) {
            ctx.moveTo(x + ox * sz + r * sz, H - oy * sz);
            ctx.arc(x + ox * sz, H - oy * sz, r * sz, 0, Math.PI * 2);
          }
          ctx.fill();
        }
      }
    }
    ctx.fillStyle = body;
    ctx.fillRect(0, H - H * 0.06, W, H * 0.06);
  } else if (theme === 'rainbow') {
    // Puffy pastel cloud banks.
    const n = depth ? 6 : 9;
    for (let i = 0; i < n; i++) {
      const cx = ((i + rng() * 0.6) / n) * W;
      const sz = H * (depth ? 0.32 : 0.22) * (0.7 + rng() * 0.6);
      const cy = H - sz * (0.3 + rng() * 0.5);
      for (const sh of [-W, 0, W]) {
        const x = cx + sh;
        ctx.fillStyle = depth ? '#8266BE' : '#B08AD4';
        ctx.beginPath();
        const puff = (px: number, py: number, r: number): void => {
          ctx.moveTo(px + r, py);
          ctx.arc(px, py, r, 0, Math.PI * 2);
        };
        puff(x, cy, sz * 0.5);
        puff(x - sz * 0.55, cy + sz * 0.15, sz * 0.36);
        puff(x + sz * 0.55, cy + sz * 0.12, sz * 0.4);
        ctx.rect(x - sz * 0.9, cy + sz * 0.15, sz * 1.8, H);
        ctx.fill();
        // sunlit rims
        ctx.fillStyle = depth ? 'rgba(255,190,230,0.22)' : 'rgba(255,210,240,0.18)';
        ctx.beginPath();
        ctx.moveTo(x - sz * 0.2 + sz * 0.22, cy - sz * 0.25);
        ctx.arc(x - sz * 0.2, cy - sz * 0.25, sz * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (theme === 'rift') {
    // Floating rock isles with glowing crystals.
    const n = depth ? 5 : 8;
    for (let i = 0; i < n; i++) {
      const cx = ((i + rng()) / n) * W;
      const iw = W * (depth ? 0.07 : 0.045) * (0.7 + rng() * 0.6);
      const cy = H * (0.25 + rng() * 0.5);
      for (const sh of [-W, 0, W]) {
        const x = cx + sh;
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.moveTo(x - iw, cy);
        ctx.quadraticCurveTo(x, cy - iw * 0.35, x + iw, cy);
        ctx.lineTo(x + iw * 0.35, cy + iw * 0.6);
        ctx.lineTo(x + iw * 0.05, cy + iw * 1.25);
        ctx.lineTo(x - iw * 0.3, cy + iw * 0.55);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = edge;
        ctx.fillRect(x - iw, cy - 1, iw * 2, 2);
        // crystals
        ctx.fillStyle = depth ? 'rgba(99,245,255,0.32)' : 'rgba(99,245,255,0.2)';
        for (let k = 0; k < 3; k++) {
          const kx = x + (rng() - 0.5) * iw * 1.2;
          const kh = iw * (0.25 + rng() * 0.35);
          ctx.beginPath();
          ctx.moveTo(kx - kh * 0.18, cy - iw * 0.12);
          ctx.lineTo(kx, cy - iw * 0.12 - kh);
          ctx.lineTo(kx + kh * 0.18, cy - iw * 0.12);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  } else {
    // Volcanic ridges, one smoking cone with a glowing crater.
    const step = W / 24;
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, H);
    const heights: number[] = [];
    for (let i = 0; i <= 24; i++) heights.push(H * (0.35 + rng() * (depth ? 0.25 : 0.35)));
    heights[24] = heights[0]!;
    heights.forEach((v, i) => ctx.lineTo(i * step, H - v));
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    // ridge glow
    ctx.strokeStyle = edge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    heights.forEach((v, i) => (i ? ctx.lineTo(i * step, H - v) : ctx.moveTo(0, H - v)));
    ctx.stroke();
    if (!depth) {
      const vx = W * (0.3 + rng() * 0.4);
      const vh = H * 0.95;
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(vx - W * 0.12, H);
      ctx.lineTo(vx - W * 0.02, H - vh);
      ctx.lineTo(vx + W * 0.02, H - vh);
      ctx.lineTo(vx + W * 0.12, H);
      ctx.closePath();
      ctx.fill();
      // Keep the whole glow inside the strip, or its top is cut off flat.
      const gr = Math.min(W * 0.05, H - vh);
      const g = ctx.createRadialGradient(vx, H - vh, 0, vx, H - vh, gr);
      g.addColorStop(0, 'rgba(255,170,60,0.9)');
      g.addColorStop(1, 'rgba(255,80,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(vx - gr, H - vh - gr, gr * 2, gr * 2);
      // lava streak
      ctx.strokeStyle = 'rgba(255,110,20,0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(vx + W * 0.005, H - vh);
      ctx.quadraticCurveTo(vx + W * 0.03, H - vh * 0.5, vx + W * 0.06, H);
      ctx.stroke();
    }
  }
  return c;
};
