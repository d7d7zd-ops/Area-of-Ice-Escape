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
 * The abyss below the ice, seen from above: pack ice, lava crust, forest canopy or clouds, a light
 * grade with vignette, and drifting snow / embers / fireflies / sparkles in front.
 */
export class Background {
  private grad: HTMLCanvasElement | null = null;
  private gradKey = '';
  private motes: Mote[] = [];
  private ground: { theme: Theme; img: HTMLCanvasElement } | null = null;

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
    this.floor(ctx, w, h, theme, cam, time);
    if (theme === 'glacier' || theme === 'rift') this.snow(ctx, w, h, cam, time);
    else if (theme === 'magma') this.embers(ctx, w, h, cam, time);
    else if (theme === 'fairy') this.fireflies(ctx, w, h, cam, time);
    else if (theme === 'rainbow') this.sparkles(ctx, w, h, cam, time);
  }

  /** The world far below, seen from straight above like the track: one repeating picture with parallax. */
  private floor(ctx: CanvasRenderingContext2D, w: number, h: number, theme: Theme, cam: Camera, t: number): void {
    if (this.ground?.theme !== theme) this.ground = { theme, img: bakeGround(theme) };
    const img = this.ground.img;
    // Scales with the zoom, so it stays "down there" on every screen.
    const size = TILE * cam.scale;
    const ox = wrap(-cam.x * cam.scale * DEPTH + w / 2, size) - size;
    const oy = wrap(-cam.y * cam.scale * DEPTH + h / 2, size) - size;
    if (theme === 'magma') ctx.globalAlpha = 0.9 + 0.1 * Math.sin(t * 1.3);
    for (let y = oy; y < h; y += size) for (let x = ox; x < w; x += size) ctx.drawImage(img, x, y, size + 1, size + 1);
    ctx.globalAlpha = 1;
    this.life(ctx, w, h, theme, cam, t);
    ctx.drawImage(this.grad!, 0, 0, w, h);
  }

  /** A few slow inhabitants of the deep: fish, lava bubbles. */
  private life(ctx: CanvasRenderingContext2D, w: number, h: number, theme: Theme, cam: Camera, t: number): void {
    const s = cam.scale;
    if (theme === 'glacier' || theme === 'rift') {
      for (let i = 0; i < 9; i++) {
        const m = this.motes[i]!;
        const big = i === 0;
        const a = m.p + Math.sin(t * 0.13 + m.p) * 0.5;
        const len = s * (big ? 3.4 : 0.55 + m.s * 0.4);
        const W = w + len * 4;
        const H = h + len * 4;
        const v = big ? 0.5 : 0.9 + m.z * 0.5;
        const x = wrap(m.x * W - cam.x * s * DEPTH + Math.cos(m.p) * t * v * s, W) - len * 2;
        const y = wrap(m.y * H - cam.y * s * DEPTH + Math.sin(m.p) * t * v * s, H) - len * 2;
        const wag = Math.sin(t * (big ? 1.4 : 7) + m.p) * 0.3;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a);
        ctx.fillStyle = 'rgba(4,14,36,0.5)';
        ctx.beginPath();
        ctx.ellipse(0, 0, len * 0.5, len * 0.17, 0, 0, Math.PI * 2);
        ctx.moveTo(-len * 0.4, 0);
        ctx.lineTo(-len * 0.72, len * (wag * 0.4 - 0.18));
        ctx.lineTo(-len * 0.72, len * (wag * 0.4 + 0.18));
        ctx.fill();
        ctx.restore();
      }
    } else if (theme === 'magma') {
      for (let i = 0; i < 12; i++) {
        const m = this.motes[i]!;
        const k = (t * 0.35 + m.p) % 1;
        const x = wrap(m.x * w - cam.x * s * DEPTH, w);
        const y = wrap(m.y * h - cam.y * s * DEPTH, h);
        ctx.strokeStyle = `rgba(255,150,60,${0.35 * (1 - k)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, s * (0.05 + k * 0.4), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  private bakeGradient(w: number, h: number, theme: Theme): HTMLCanvasElement {
    const c = document.createElement('canvas');
    // Low-res is fine for smooth gradients and keeps memory tiny.
    c.width = Math.max(2, Math.round(w / 4));
    c.height = Math.max(2, Math.round(h / 4));
    const ctx = c.getContext('2d')!;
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
    const rg = ctx.createRadialGradient(c.width * 0.5, c.height * 0.3, 0, c.width * 0.5, c.height * 0.5, Math.max(c.width, c.height) * 0.75);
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

/** Side of the repeating ground picture, in tiles; its resolution; and how far below it seems. */
const TILE = 26;
const PX = 1024;
const DEPTH = 0.45;

/** Convex cell of `sites[i]` among its neighbours on a wrapping square. */
const voronoi = (sites: [number, number][], i: number): [number, number][] => {
  const [sx, sy] = sites[i]!;
  let poly: [number, number][] = [[sx - PX, sy - PX], [sx + PX, sy - PX], [sx + PX, sy + PX], [sx - PX, sy + PX]];
  sites.forEach(([qx, qy], j) => {
    for (const ox of [-PX, 0, PX])
      for (const oy of [-PX, 0, PX]) {
        if (j === i && !ox && !oy) continue;
        const nx = qx + ox - sx;
        const ny = qy + oy - sy;
        const lim = (nx * nx + ny * ny) / 2;
        const side = (p: [number, number]): number => (p[0] - sx) * nx + (p[1] - sy) * ny - lim;
        const out: [number, number][] = [];
        poly.forEach((a, k) => {
          const b = poly[(k + 1) % poly.length]!;
          const da = side(a);
          const db = side(b);
          if (da <= 0) out.push(a);
          if (da * db < 0) out.push([a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)]);
        });
        poly = out;
      }
  });
  return poly;
};

/** Bake the top-down ground of a world. Everything is drawn wrapped, so the picture tiles. */
const bakeGround = (theme: Theme): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = c.height = PX;
  const ctx = c.getContext('2d')!;
  const rng = mulberry32(theme.length * 977 + 7);
  const base = THEMES[theme].abyss;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, PX, PX);
  /** Run a drawing at every wrapped copy that may touch the picture. */
  const wrapped = (draw: () => void): void => {
    for (const ox of [-PX, 0, PX])
      for (const oy of [-PX, 0, PX]) {
        ctx.save();
        ctx.translate(ox, oy);
        draw();
        ctx.restore();
      }
  };
  /** Jittered grid of points: even cover without a visible raster. */
  const scatter = (n: number, jitter: number): [number, number][] =>
    Array.from({ length: n * n }, (_, i) => [((i % n) + 0.5 + (rng() - 0.5) * jitter) * (PX / n), (Math.floor(i / n) + 0.5 + (rng() - 0.5) * jitter) * (PX / n)]);
  const blob = (x: number, y: number, r: number, col: string): void => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  /** Rounded polygon: the cell shrunk toward its site. */
  const plate = (poly: [number, number][], [sx, sy]: [number, number], k: number): void => {
    const q = poly.map(([x, y]): [number, number] => [sx + (x - sx) * k, sy + (y - sy) * k]);
    ctx.beginPath();
    q.forEach((a, i) => {
      const b = q[(i + 1) % q.length]!;
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      if (i) ctx.quadraticCurveTo(a[0], a[1], mx, my);
      else ctx.moveTo(mx, my);
    });
    const a = q[0]!;
    const b = q[1]!;
    ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    ctx.closePath();
  };

  if (theme === 'magma') {
    // Cooled crust drifting on rivers of lava.
    ctx.fillStyle = '#8A2A0C';
    ctx.fillRect(0, 0, PX, PX);
    for (const [x, y] of scatter(6, 1)) {
      const r = 60 + rng() * 70;
      wrapped(() => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(255,140,40,0.55)');
        g.addColorStop(1, 'rgba(255,110,20,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      });
    }
    const sites = scatter(7, 0.9);
    sites.forEach((s, i) => {
      const poly = voronoi(sites, i);
      const k = 0.86 + rng() * 0.1;
      const tone = rng() * 0.12;
      wrapped(() => {
        plate(poly, s, k);
        ctx.fillStyle = '#3A120C';
        ctx.fill();
        plate(poly, s, k - 0.06);
        ctx.fillStyle = shade(base, tone);
        ctx.fill();
      });
    });
  } else if (theme === 'fairy') {
    // Tree crowns from above, with dark pools and glowing caps between them.
    for (const [x, y] of scatter(3, 0.9)) {
      const r = 70 + rng() * 50;
      wrapped(() => {
        blob(x, y, r, '#0A3A44');
        blob(x - r * 0.1, y - r * 0.1, r * 0.8, '#0D4850');
      });
      for (let i = 0; i < 3; i++) {
        const a = rng() * 6.3;
        const lx = x + Math.cos(a) * r * 0.5;
        const ly = y + Math.sin(a) * r * 0.5;
        wrapped(() => {
          ctx.fillStyle = '#1D6B52';
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.arc(lx, ly, 15, a, a + 5.7);
          ctx.fill();
        });
      }
    }
    for (const [x, y] of scatter(8, 0.8)) {
      if (rng() < 0.32) continue;
      const r = 42 + rng() * 34;
      const leaf = 7 + Math.floor(rng() * 3);
      const rot = rng() * 6.3;
      const leafy = shade('#12463A', (rng() - 0.6) * 0.3);
      wrapped(() => {
        for (const [d, m, col] of [[0, 1, shade(base, -0.45)], [-6, 0.92, leafy], [-11, 0.55, shade(leafy, 0.09)]] as const) {
          for (let i = 0; i < leaf; i++) {
            const a = rot + (i / leaf) * Math.PI * 2;
            blob(x + d + Math.cos(a) * r * 0.55 * m, y + d + Math.sin(a) * r * 0.55 * m, r * 0.5 * m, col);
          }
          blob(x + d, y + d, r * 0.6 * m, col);
        }
      });
    }
    for (const [x, y] of scatter(4, 1)) {
      const r = 10 + rng() * 9;
      const col = rng() < 0.5 ? '95,214,190' : '150,130,235';
      wrapped(() => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
        g.addColorStop(0, `rgba(${col},0.35)`);
        g.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
        blob(x, y, r, `rgba(${col},0.5)`);
        blob(x - r * 0.35, y - r * 0.2, r * 0.2, 'rgba(255,255,255,0.4)');
        blob(x + r * 0.3, y + r * 0.3, r * 0.16, 'rgba(255,255,255,0.4)');
      });
    }
  } else if (theme === 'rainbow') {
    // A sea of dusk clouds.
    for (const [layer, col, hi] of [[0, '#5A48A8', '#6350B2'], [1, '#6B55B8', '#7B63C6'], [2, '#8A6CC8', '#A07BD0']] as const) {
      for (const [x, y] of scatter(5, 1)) {
        if (rng() < 0.25 + layer * 0.15) continue;
        const r = 40 + rng() * 34;
        const puffs = Array.from({ length: 6 }, (_, i): [number, number, number] => [x + (i - 2.5) * r * 0.62, y + (rng() - 0.5) * r * 0.7, r * (0.55 + rng() * 0.4) * (1 - Math.abs(i - 2.5) * 0.14)]);
        wrapped(() => {
          for (const [a, b, q] of puffs) blob(a + 10, b + 16, q, 'rgba(30,18,80,0.12)');
          for (const [a, b, q] of puffs) blob(a, b, q, col);
          for (const [a, b, q] of puffs) blob(a - q * 0.12, b - q * 0.16, q * 0.72, hi);
        });
      }
    }
  } else {
    // Pack ice on a deep sea.
    for (const [x, y] of scatter(5, 1)) {
      const r = 80 + rng() * 80;
      wrapped(() => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, theme === 'rift' ? 'rgba(110,70,220,0.22)' : 'rgba(40,120,190,0.24)');
        g.addColorStop(1, 'rgba(40,120,190,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      });
    }
    const sites = scatter(9, 0.95);
    sites.forEach((s, i) => {
      if (rng() < 0.45) return;
      const poly = voronoi(sites, i);
      const k = 0.5 + rng() * 0.38;
      const ice = shade(theme === 'rift' ? '#33246B' : '#1B4570', (rng() - 0.6) * 0.25);
      wrapped(() => {
        ctx.save();
        ctx.translate(5, 9);
        plate(poly, s, k);
        ctx.fillStyle = shade(base, -0.4);
        ctx.fill();
        ctx.restore();
        plate(poly, s, k);
        ctx.fillStyle = shade(ice, 0.16);
        ctx.fill();
        plate(poly, s, k * 0.93);
        ctx.fillStyle = ice;
        ctx.fill();
      });
    });
  }
  return c;
};
