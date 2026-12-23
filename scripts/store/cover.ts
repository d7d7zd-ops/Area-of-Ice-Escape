/** Key art for the store page, drawn with the game's own characters. Runs in a browser (see make.mjs). */
import type { SkinId } from '../../src/config/cosmetics';
import { drawSkin, type Mood } from '../../src/render/SkinRenderer';
import { glow, stamp, twinkle } from '../../src/render/TrailRenderer';

type Pt = { x: number; y: number };
type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

interface Layout {
  /** Track from far to near, in fractions of width / height. */
  path: [Pt, Pt, Pt, Pt];
  /** Half width of the track at the near end, fraction of the shorter side. */
  road: number;
  hero: { u: number; size: number };
  title: { x: number; y: number; size: number };
  moon: Pt;
}
const p = (x: number, y: number): Pt => ({ x, y });
const layoutOf = (w: number, h: number): Layout => {
  const r = w / h;
  if (r > 1.4) return { path: [p(1.04, 0.3), p(0.42, 0.3), p(1.2, 0.6), p(0.4, 1.22)], road: 0.72, hero: { u: 0.77, size: 0.4 }, title: { x: 0.27, y: 0.36, size: 0.235 }, moon: p(0.77, 0.17) };
  if (r < 0.8) return { path: [p(1.04, 0.4), p(-0.2, 0.4), p(1.2, 0.66), p(0.3, 1.16)], road: 0.72, hero: { u: 0.76, size: 0.48 }, title: { x: 0.5, y: 0.18, size: 0.25 }, moon: p(0.85, 0.335) };
  return { path: [p(1.04, 0.48), p(-0.1, 0.48), p(1.22, 0.72), p(0.32, 1.25)], road: 0.66, hero: { u: 0.7, size: 0.36 }, title: { x: 0.5, y: 0.225, size: 0.21 }, moon: p(0.9, 0.44) };
};

const bez = (q: readonly Pt[], u: number): Pt => {
  const v = 1 - u;
  const f = (k: 'x' | 'y'): number => v * v * v * q[0]![k] + 3 * v * v * u * q[1]![k] + 3 * v * u * u * q[2]![k] + u * u * u * q[3]![k];
  return { x: f('x'), y: f('y') };
};

const rnd = (n: number): number => {
  const s = Math.sin(n * 91.7 + 13.1) * 43758.5453;
  return s - Math.floor(s);
};

const sky = (c: Ctx, w: number, h: number, moon: Pt): void => {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#0B1548');
  g.addColorStop(0.45, '#1B4C9C');
  g.addColorStop(1, '#0A2350');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  const m = Math.min(w, h);
  // Aurora: soft upright rays along two waves.
  for (const [base, amp, tall, seed, hues] of [[0.36, 0.05, 0.42, 0, ['40,255,170', '60,160,255']], [0.3, 0.07, 0.34, 3, ['80,230,255', '190,90,255']]] as const) {
    for (let x = -20; x < w + 20; x += m * 0.006) {
      const t = x / m;
      const y = h * (base + amp * Math.sin(t * 3.1 + seed) + amp * 0.5 * Math.sin(t * 7.3 + seed));
      const len = m * tall * (0.6 + 0.4 * Math.sin(t * 11 + seed * 2) * Math.sin(t * 4.1));
      const ray = c.createLinearGradient(0, y, 0, y - len);
      ray.addColorStop(0, `rgba(${hues[0]},0)`);
      ray.addColorStop(0.12, `rgba(${hues[0]},0.2)`);
      ray.addColorStop(0.55, `rgba(${hues[1]},0.12)`);
      ray.addColorStop(1, `rgba(${hues[1]},0)`);
      c.fillStyle = ray;
      c.fillRect(x, y - len, m * 0.012, len);
    }
  }
  for (let i = 0; i < 130; i++) stamp(c, glow('255,255,255'), rnd(i) * w, rnd(i + 500) * h * 0.75, m * (0.002 + 0.004 * rnd(i + 900)), 0.9);
  for (let i = 0; i < 12; i++) stamp(c, twinkle('150,210,255'), rnd(i + 40) * w, rnd(i + 70) * h * 0.55, m * (0.012 + 0.014 * rnd(i + 90)), 0.9);
  stamp(c, glow('255,240,190'), moon.x * w, moon.y * h, m * 0.3, 0.75);
  c.fillStyle = '#FFF6D2';
  c.beginPath();
  c.arc(moon.x * w, moon.y * h, m * 0.075, 0, TAU);
  c.fill();
};

/** Floating rocks with snow on top. */
const rock = (c: Ctx, x: number, y: number, r: number, dim: number): void => {
  c.save();
  c.translate(x, y);
  c.fillStyle = `rgba(${20 + dim * 20},${48 + dim * 40},${104 + dim * 60},1)`;
  c.beginPath();
  c.moveTo(-r, 0);
  c.lineTo(-r * 0.55, r * 0.55);
  c.lineTo(-r * 0.15, r * 1.15);
  c.lineTo(r * 0.3, r * 0.65);
  c.lineTo(r, 0);
  c.fill();
  c.fillStyle = dim > 0.5 ? '#A9D6FA' : '#DDF3FF';
  c.beginPath();
  c.moveTo(-r * 1.04, 0.05 * r);
  c.quadraticCurveTo(-r * 0.9, -r * 0.3, -r * 0.3, -r * 0.26);
  c.quadraticCurveTo(r * 0.2, -r * 0.46, r * 0.6, -r * 0.2);
  c.quadraticCurveTo(r * 1.05, -r * 0.18, r * 1.04, 0.05 * r);
  c.quadraticCurveTo(r * 0.7, r * 0.26, r * 0.4, r * 0.08);
  c.quadraticCurveTo(0, r * 0.34, -r * 0.35, r * 0.1);
  c.quadraticCurveTo(-r * 0.75, r * 0.26, -r * 1.04, 0.05 * r);
  c.fill();
  c.restore();
};

const saw = (c: Ctx, x: number, y: number, r: number): void => {
  stamp(c, glow('255,40,80'), x, y, r * 2, 0.6);
  c.save();
  c.translate(x, y);
  c.scale(1, 0.86);
  for (const [k, col] of [[1.12, '#2A0612'], [1, '#FF2E57']] as const) {
    c.fillStyle = col;
    c.beginPath();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU + 0.1;
      const q = r * k * (i % 2 ? 0.76 : 1.06);
      c.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    }
    c.fill();
  }
  const g = c.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, '#FFFFFF');
  g.addColorStop(0.5, '#A9B6CC');
  g.addColorStop(1, '#5B6880');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, r * 0.62, 0, TAU);
  c.fill();
  c.fillStyle = '#27324A';
  c.beginPath();
  c.arc(0, 0, r * 0.2, 0, TAU);
  c.fill();
  c.restore();
};

const starShape = (c: Ctx, x: number, y: number, r: number, turn: number): void => {
  stamp(c, glow('255,215,60'), x, y, r * 2.2, 0.8);
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.lineJoin = 'round';
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i / 10) * TAU;
    const q = i % 2 ? r * 0.48 : r;
    c.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  c.closePath();
  c.strokeStyle = '#8A4B00';
  c.lineWidth = r * 0.32;
  c.stroke();
  c.strokeStyle = '#FFFFFF';
  c.lineWidth = r * 0.16;
  c.stroke();
  const g = c.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, '#FFF08A');
  g.addColorStop(1, '#FFB300');
  c.fillStyle = g;
  c.fill();
  c.restore();
};

const title = (c: Ctx, w: number, h: number, at: Layout['title'], stacked: boolean): void => {
  const size = at.size * Math.min(w, h * 1.1);
  const lines = stacked ? ['FROST', 'DRIFT'] : ['FROST DRIFT'];
  c.save();
  c.translate(at.x * w, at.y * h);
  c.rotate(-0.045);
  c.transform(1, 0, -0.1, 1, 0, 0);
  c.font = `900 ${size}px "Inter Display", "Inter", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.lineJoin = 'round';
  const cap = size * 0.73;
  const step = size * 0.93;
  const row = (i: number): number => (i - (lines.length - 1) / 2) * step + cap / 2;
  const each = (fn: (t: string, y: number) => void): void => lines.forEach((t, i) => fn(t, row(i)));
  c.strokeStyle = 'rgba(3,10,40,0.55)';
  c.lineWidth = size * 0.26;
  each((t, y) => c.strokeText(t, 0, y + size * 0.07));
  c.strokeStyle = '#0A1E5E';
  c.lineWidth = size * 0.24;
  each((t, y) => c.strokeText(t, 0, y));
  c.strokeStyle = '#2F8DFF';
  c.lineWidth = size * 0.11;
  each((t, y) => c.strokeText(t, 0, y));
  lines.forEach((t, i) => {
    const y = row(i);
    // Fill, lower shade and snow cap share the letters as a mask.
    const m = document.createElement('canvas');
    m.width = Math.ceil(size * (stacked ? 4 : 8));
    m.height = Math.ceil(size * 1.4);
    const k = m.getContext('2d')!;
    k.font = c.font;
    k.textAlign = 'center';
    const bx = m.width / 2;
    const by = size * 1.1;
    k.fillText(t, bx, by);
    k.globalCompositeOperation = 'source-in';
    const g = k.createLinearGradient(0, by - cap, 0, by);
    g.addColorStop(0, '#C9F6FF');
    g.addColorStop(0.5, '#62DBFF');
    g.addColorStop(0.52, '#35B8F7');
    g.addColorStop(1, '#8CEBFF');
    k.fillStyle = g;
    k.fillRect(0, 0, m.width, m.height);
    k.globalCompositeOperation = 'source-atop';
    for (const [drop, col] of [[0.035, 'rgba(20,90,190,0.55)'], [0, '#FFFFFF']] as const) {
      k.fillStyle = col;
      k.beginPath();
      k.moveTo(0, 0);
      for (let x = 0; x <= m.width; x += size * 0.02) {
        const v = x / size;
        k.lineTo(x, by - cap + size * (0.17 + drop + 0.045 * Math.sin(v * 13 + i) + 0.035 * Math.sin(v * 23 + 1)));
      }
      k.lineTo(m.width, 0);
      k.fill();
    }
    c.drawImage(m, -bx, y - by);
  });
  c.restore();
};

const friend = (c: Ctx, id: SkinId, x: number, y: number, size: number, look: number, tilt: number, mood: Mood = 'calm'): void => {
  c.fillStyle = 'rgba(0,40,90,0.35)';
  c.beginPath();
  c.ellipse(x, y + size * 0.52, size * 0.5, size * 0.13, 0, 0, TAU);
  c.fill();
  c.save();
  c.translate(x, y);
  c.rotate(tilt + look);
  drawSkin(c, id, size / 1.2, 0.5, look, { curl: 0, roll: 0, mood });
  c.restore();
};

export const drawCover = (canvas: HTMLCanvasElement, w: number, h: number): void => {
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  const L = layoutOf(w, h);
  const m = Math.min(w, h);
  sky(c, w, h, L.moon);
  for (const [x, y, r, d] of [[0.06, 0.66, 0.05, 1], [0.93, 0.56, 0.06, 1], [0.6, 0.47, 0.03, 1], [0.1, 0.84, 0.1, 0], [0.95, 0.84, 0.11, 0]] as const) rock(c, x * w, y * h, r * m, d);

  const path = L.path.map((q) => ({ x: q.x * w, y: q.y * h }));
  const N = 160;
  /** Nearer means larger: depth grows steeply towards the viewer. */
  const near = (u: number): number => 0.035 + 0.965 * u ** 2.1;
  const nodes = Array.from({ length: Math.round(N * 1.3) }, (_, i) => {
    const u = i / N;
    const a = bez(path, Math.max(0, u - 0.004));
    const b = bez(path, u + 0.004);
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // Sideways direction, flattened as if seen from behind and above.
    let nx = -(b.y - a.y) / l;
    let ny = ((b.x - a.x) / l) * 0.55;
    if (nx > 0) { nx = -nx; ny = -ny; }
    return { u, ...bez(path, u), nx, ny, half: L.road * m * near(u) };
  });
  const strip = (from: number, to: number, col: string | CanvasGradient, u0 = 0, u1 = 2, down = 0): void => {
    const s = nodes.filter((q) => q.u >= u0 && q.u <= u1);
    c.fillStyle = col;
    c.beginPath();
    for (const q of s) c.lineTo(q.x + q.nx * q.half * from, q.y + q.ny * q.half * from + down * q.half);
    for (const q of s.slice().reverse()) c.lineTo(q.x + q.nx * q.half * to, q.y + q.ny * q.half * to + down * q.half);
    c.fill();
  };
  for (let d = 12; d >= 1; d--) strip(-1.02, 1.02, d > 9 ? '#0B2C66' : '#17589B', 0, 2, d * 0.022);
  strip(-1.03, 1.03, '#FFFFFF');
  const ice = c.createLinearGradient(0, path[0]!.y, 0, h);
  ice.addColorStop(0, '#A5F2FF');
  ice.addColorStop(0.5, '#4FDDF0');
  ice.addColorStop(1, '#25B6E6');
  strip(-0.93, 0.93, ice);
  // Glints carved into the ice.
  for (let i = 0; i < 26; i++) {
    const u = 0.25 + 0.75 * rnd(i + 3);
    const at = -0.8 + 1.6 * rnd(i + 33);
    strip(at, at + 0.018, 'rgba(255,255,255,0.45)', u, u + 0.03 + 0.04 * rnd(i + 63));
  }

  const spot = (u: number, side: number): { x: number; y: number; k: number } => {
    const q = nodes[Math.round(u * N)]!;
    return { x: q.x + q.nx * q.half * side, y: q.y + q.ny * q.half * side, k: q.half };
  };
  const hero = spot(L.hero.u, 0);

  // Rainbow trail up to the kitten.
  const bands = ['#FF3B5C', '#FF8A1F', '#FFD92E', '#3DDC6B', '#22C7FF', '#4A6BFF', '#B04BFF'];
  strip(-0.46, 0.46, 'rgba(255,255,255,0.55)', 0.02, L.hero.u);
  bands.forEach((col, i) => strip(-0.41 + (i * 0.82) / 7, -0.41 + ((i + 1.08) * 0.82) / 7, col, 0.02, L.hero.u));
  strip(-0.41, -0.3, 'rgba(255,255,255,0.35)', 0.02, L.hero.u);

  // Danger and friends on the way.
  const far = L.hero.u;
  for (const [du, side, r] of [[-0.04, -0.84, 0.24]] as const) {
    const q = spot(far + du, side);
    saw(c, q.x, q.y - q.k * 0.1, q.k * r);
  }
  for (const [id, du, side, tilt] of [['seal', -0.3, -0.62, 0.1], ['penguin', -0.21, -0.7, 0.1], ['frog', -0.17, 0.8, -0.08]] as const) {
    const q = spot(far + du, side);
    friend(c, id, q.x, q.y - q.k * 0.3, q.k * 0.8, Math.PI * 0.7, tilt);
  }
  for (const [du, side, up, r, turn] of [[0.05, 0.8, 0.35, 0.13, -0.25]] as const) {
    const q = spot(far + du, side);
    starShape(c, q.x, q.y - q.k * up, q.k * r, turn);
  }

  // Ice spray around the braking kitten.
  const size = L.hero.size * m;
  for (let i = 0; i < 46; i++) {
    const a = Math.PI * (0.02 + 0.96 * rnd(i + 11));
    const d = size * (0.42 + 0.48 * rnd(i + 21));
    const x = hero.x + Math.cos(a) * d * 1.15;
    const y = hero.y + size * 0.12 + Math.sin(a) * d * 0.42 - size * 0.2 * rnd(i + 31);
    const r = size * (0.015 + 0.035 * rnd(i + 41));
    c.fillStyle = ['#FFFFFF', '#D6FBFF', '#8BEAFF'][i % 3]!;
    c.beginPath();
    c.moveTo(x, y - r * 1.6);
    c.lineTo(x + r, y);
    c.lineTo(x - r * 0.3, y + r);
    c.lineTo(x - r, y - r * 0.2);
    c.fill();
  }
  stamp(c, glow('190,245,255'), hero.x, hero.y - size * 0.2, size * 0.95, 0.65);
  friend(c, 'black-cat', hero.x, hero.y - size * 0.28, size, Math.PI * 0.62, -0.13);

  // Snow in the air, some of it close to the lens.
  for (let i = 0; i < 70; i++) stamp(c, glow('255,255,255'), rnd(i + 200) * w, rnd(i + 300) * h, m * (0.004 + (i % 9 === 0 ? 0.02 : 0.006) * rnd(i + 400)), i % 9 === 0 ? 0.45 : 0.85);
  title(c, w, h, L.title, true);
};

Object.assign(window, { drawCover });
