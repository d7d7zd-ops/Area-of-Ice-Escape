import { HAZARD_EDGE, type ThemePalette } from '../config/constants';
import { AVALANCHE_GRACE, LEAF_BACK, LEAF_HOLD, type EntityWorld, type BeatRT, type LeafRT, type TideRT, type WindRT } from '../level/EntityWorld';
import type { PrismColor } from '../level/types';
import { shade } from './color';

/** Bridge colours: pink diamond and gold ring, so they differ in shape too. */
export const PRISM: Record<PrismColor, string> = { 0: '#F0479A', 1: '#E8A200' };
/** Colours of the two groups of beat tiles. */
export const BEAT = ['#12BE94', '#A9D62B'] as const;

const prismSymbol = (ctx: CanvasRenderingContext2D, color: PrismColor, x: number, y: number, r: number, col: string): void => {
  ctx.beginPath();
  if (color === 0) {
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r * 0.8, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r * 0.8, y);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
  } else {
    ctx.arc(x, y, r * 0.7, 0, Math.PI * 2);
    ctx.strokeStyle = col;
    ctx.lineWidth = r * 0.45;
    ctx.stroke();
  }
};

/**
 * Draws all dynamic entities in world space (ctx already transformed to 1 unit = 1 tile).
 * Split into ground-level (rafts, telegraphs) and upright layers so the player sorts between.
 */
export class EntityRenderer {
  constructor(private readonly ctx: CanvasRenderingContext2D) {}

  /** Rafts, spike bases, gates' sockets: drawn right after the tiles. */
  drawGround(w: EntityWorld, pal: ThemePalette, time: number, coast: Path2D): void {
    const ctx = this.ctx;
    this.drawZones(w, pal, time, coast);
    for (const r of w.rafts) {
      const { x, y } = r.pos;
      const sx = r.cfg.size.x;
      const sy = r.cfg.size.y;
      const x0 = x - sx / 2;
      const y0 = y - sy / 2;
      // Water-ring shadow, thick floe side, bevelled top with frost.
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      rr(ctx, x0 + 0.1, y0 + 0.4, sx, sy, 0.5);
      ctx.fill();
      ctx.fillStyle = pal.iceSide;
      rr(ctx, x0, y0 + 0.28, sx, sy, 0.5);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      rr(ctx, x0, y0, sx, sy, 0.5);
      ctx.fill();
      ctx.fillStyle = '#A8F4FF';
      rr(ctx, x0 + 0.05, y0 + 0.08, sx - 0.05, sy - 0.08, 0.46);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 0.05;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - sx * 0.32, y - sy * 0.05);
      ctx.lineTo(x - sx * 0.05, y - sy * 0.3);
      ctx.moveTo(x - sx * 0.2, y + sy * 0.1);
      ctx.lineTo(x - sx * 0.05, y - sy * 0.05);
      ctx.stroke();
      // Little rope-post corners make it read as a raft.
      ctx.fillStyle = '#6B4A2B';
      for (const [cx, cy] of [[x0 + 0.3, y0 + 0.3], [x0 + sx - 0.3, y0 + 0.3], [x0 + 0.3, y0 + sy - 0.3], [x0 + sx - 0.3, y0 + sy - 0.3]]) {
        ctx.beginPath();
        ctx.arc(cx!, cy!, 0.08, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const sp of w.spikes) {
      if (w.goneAt(Math.floor(sp.cfg.pos.x), Math.floor(sp.cfg.pos.y))) continue;
      const { x, y } = sp.cfg.pos;
      const r = sp.cfg.radius;
      // Steel vent plate with slots
      ctx.fillStyle = 'rgba(15,25,45,0.55)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(160,190,220,0.35)';
      ctx.lineWidth = 0.04;
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      for (let k = -1; k <= 1; k++) ctx.fillRect(x - r * 0.55, y + k * r * 0.35 - 0.03, r * 1.1, 0.06);
      if (sp.phase === 'telegraph') {
        ctx.strokeStyle = HAZARD_EDGE;
        ctx.lineWidth = 0.16;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = pal.hazard;
        ctx.lineWidth = 0.08;
        ctx.globalAlpha = 0.6 + 0.4 * sp.progress;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = pal.hazard;
        ctx.globalAlpha = 0.35 + 0.45 * sp.progress;
        ctx.beginPath();
        ctx.arc(x, y, r * sp.progress, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    for (const g of w.gates) {
      ctx.fillStyle = '#2A3550';
      for (const p of [g.cfg.from, g.cfg.to]) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /** World mechanics painted on the track: lava tide, gusts, rainbow bridges. */
  private drawZones(w: EntityWorld, pal: ThemePalette, time: number, coast: Path2D): void {
    const ctx = this.ctx;
    if (w.tides.length || w.winds.length) {
      ctx.save();
      ctx.clip(coast);
      for (const t of w.tides) this.drawTide(t, pal, time);
      for (const g of w.winds) this.drawWind(g, time);
      ctx.restore();
    }
    for (const l of w.leaves) this.drawLeaf(l, time);
    for (const b of w.beats) this.drawBeat(b, false);
    for (const b of w.beats) this.drawBeat(b, true);
    for (const b of w.bridges) {
      const { from, to, color } = b.cfg;
      const x0 = Math.min(from.x, to.x);
      const y0 = Math.min(from.y, to.y);
      const bw = Math.abs(to.x - from.x);
      const bh = Math.abs(to.y - from.y);
      const col = PRISM[color];
      if (b.glow < 1) {
        // Switched off: only an outline and its symbol.
        ctx.strokeStyle = rgbaOf(col, 0.75);
        ctx.lineWidth = 0.08;
        ctx.setLineDash([0.35, 0.25]);
        rr(ctx, x0 + 0.05, y0 + 0.05, bw - 0.1, bh - 0.1, 0.3);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (b.glow > 0) {
        ctx.globalAlpha = b.glow;
        ctx.fillStyle = shade(col, -0.45);
        rr(ctx, x0, y0 + 0.24, bw, bh, 0.3);
        ctx.fill();
        ctx.fillStyle = col;
        rr(ctx, x0, y0, bw, bh, 0.3);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        rr(ctx, x0 + 0.14, y0 + 0.14, bw - 0.28, bh - 0.28, 0.2);
        ctx.fill();
      }
      ctx.globalAlpha = 0.35 + 0.5 * b.glow;
      const n = Math.max(1, Math.floor(Math.max(bw, bh) / 1.8));
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n;
        prismSymbol(ctx, color, bw > bh ? x0 + bw * u : x0 + bw / 2, bw > bh ? y0 + bh / 2 : y0 + bh * u, 0.26, b.glow > 0.5 ? '#FFFFFF' : col);
      }
      ctx.globalAlpha = 1;
    }
  }

  /** A lily pad with its notch and veins; it dips and fades as it sinks, and floats back up. */
  private drawLeaf(l: LeafRT, time: number): void {
    const ctx = this.ctx;
    const { pos, radius } = l.cfg;
    const t = l.t ?? 0;
    const sunk = t < LEAF_HOLD ? 0 : Math.min(1, (t - LEAF_HOLD) / 0.35, (LEAF_BACK - t) / 0.7);
    const heavy = l.t !== null && t < LEAF_HOLD ? t / LEAF_HOLD : 0;
    const turn = pos.x * 1.7 + pos.y * 0.9;
    const shake = heavy > 0.45 ? Math.sin(time * 45) * 0.05 * heavy : 0;
    // Ripple on the water.
    ctx.strokeStyle = `rgba(190,255,235,${0.25 + 0.3 * heavy})`;
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y + 0.1, radius + 0.2 + 0.12 * Math.sin(time * 2 + pos.x), 0, Math.PI * 2);
    ctx.stroke();
    if (sunk >= 1) return;
    const r = radius * (1 - 0.25 * sunk);
    ctx.save();
    ctx.globalAlpha = 1 - sunk;
    ctx.translate(pos.x + shake, pos.y + 0.12 * heavy + 0.3 * sunk);
    const pad = (q: number, dy: number, col: string): void => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(Math.cos(turn) * q * 0.35, dy + Math.sin(turn) * q * 0.35);
      ctx.arc(0, dy, q, turn + 0.13, turn - 0.13 + Math.PI * 2);
      ctx.closePath();
      ctx.fill();
    };
    pad(r, 0.26, '#0F5A3C');
    pad(r, 0, '#D8FFC9');
    pad(r - 0.1, 0, shade('#4FCB6B', -0.35 * heavy));
    pad(r * 0.72, 0, `rgba(170,245,150,${0.45 - 0.3 * heavy})`);
    ctx.strokeStyle = 'rgba(20,110,60,0.55)';
    ctx.lineWidth = 0.07;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 1; i < 9; i++) {
      const a = turn + (i / 9) * Math.PI * 2;
      ctx.moveTo(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2);
      ctx.lineTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84);
    }
    ctx.stroke();
    ctx.restore();
  }

  /** Ice that opens like a petal on its turn, flashes before it closes, and leaves a dotted outline. */
  private drawBeat(b: BeatRT, top: boolean): void {
    const ctx = this.ctx;
    const { width, group } = b.cfg;
    const col = BEAT[group];
    const trace = (lw: number, style: string, dy = 0): void => {
      ctx.strokeStyle = style;
      ctx.lineWidth = lw;
      ctx.beginPath();
      b.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y + dy) : ctx.moveTo(p.x, p.y + dy)));
      ctx.stroke();
    };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (!top) {
      // Where it will be: a faint bed that brightens just before its turn.
      const soon = b.on ? 0 : Math.max(0, 1 - b.left / 0.5);
      trace(width, rgbaOf(col, 0.16 + 0.3 * soon));
      trace(width * 0.86, `rgba(40,28,92,${0.35 - 0.15 * soon})`);
    } else if (b.glow > 0) {
      const w = width * (0.35 + 0.65 * b.glow);
      const ending = b.on && b.left < 0.5 && Math.sin(b.left * 40) > 0;
      ctx.globalAlpha = b.glow;
      trace(w, shade(col, -0.45), 0.24);
      trace(w, '#FFFFFF');
      trace(w - 0.22, ending ? shade(col, 0.75) : col);
      trace(w * 0.5, 'rgba(255,255,255,0.28)');
      ctx.globalAlpha = 1;
    }
    if (top !== b.glow > 0) return;
    // Notes: round ones for one group, diamonds for the other.
    ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.55 * b.glow})`;
    const step = Math.max(1, Math.round(b.pts.length / 3));
    const marks = b.pts.length === 2 ? [0.2, 0.5, 0.8].map((u) => ({ x: b.pts[0]!.x + (b.pts[1]!.x - b.pts[0]!.x) * u, y: b.pts[0]!.y + (b.pts[1]!.y - b.pts[0]!.y) * u })) : b.pts.filter((_, i) => i % step === step >> 1);
    for (const p of marks) {
      ctx.beginPath();
      if (group) for (const [dx, dy] of [[0, -0.28], [0.28, 0], [0, 0.28], [-0.28, 0]] as const) ctx.lineTo(p.x + dx, p.y + dy);
      else ctx.arc(p.x, p.y, 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawTide(t: TideRT, pal: ThemePalette, time: number): void {
    const ctx = this.ctx;
    const x0 = Math.min(t.cfg.from.x, t.cfg.to.x);
    const y0 = Math.min(t.cfg.from.y, t.cfg.to.y);
    const w = Math.abs(t.cfg.to.x - t.cfg.from.x);
    const h = Math.abs(t.cfg.to.y - t.cfg.from.y);
    // Scorched ice marks the reach of the tide even at rest.
    ctx.fillStyle = 'rgba(60,30,40,0.3)';
    ctx.fillRect(x0, y0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, w, h);
    ctx.clip();
    const heat = t.phase === 'telegraph' ? t.progress : t.phase === 'active' ? 1 : Math.max(0, 1 - t.progress * 2.5) * 0.6;
    ctx.strokeStyle = `rgba(255,120,40,${0.3 + 0.7 * heat})`;
    ctx.lineWidth = 0.05 + 0.1 * heat;
    ctx.beginPath();
    for (let k = -1; k < w + h; k += 1.3) {
      ctx.moveTo(x0 + k, y0);
      ctx.lineTo(x0 + k - 0.5, y0 + h * 0.35);
      ctx.lineTo(x0 + k + 0.4, y0 + h * 0.6);
      ctx.lineTo(x0 + k - 0.2, y0 + h);
    }
    ctx.stroke();
    if (t.phase === 'active') {
      const a = Math.min(1, t.progress * 8, (1 - t.progress) * 6 + 0.35);
      ctx.globalAlpha = a;
      ctx.fillStyle = '#FF6A1F';
      ctx.fillRect(x0, y0, w, h);
      ctx.fillStyle = '#FFC24D';
      for (let i = 0; i < 9; i++) {
        const px = x0 + (((i * 0.618) % 1) + 0.03 * Math.sin(time * 5 + i)) * w;
        const py = y0 + ((i * 0.377 + time * 0.25) % 1) * h;
        ctx.beginPath();
        ctx.ellipse(px, py, 0.34, 0.12, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // Shared danger colour on the border as soon as it means business.
    if (t.phase !== 'idle') {
      const k = t.phase === 'active' ? 1 : t.progress;
      for (const [col, lw] of [[HAZARD_EDGE, 0.26], [pal.hazard, 0.14]] as const) {
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.35 + 0.65 * k;
        ctx.lineWidth = lw;
        ctx.strokeRect(x0 + 0.1, y0 - 1, w - 0.2, h + 2);
      }
      ctx.globalAlpha = 1;
    }
  }

  private drawWind(g: WindRT, time: number): void {
    const ctx = this.ctx;
    const { from, to, push } = g.cfg;
    const x0 = Math.min(from.x, to.x);
    const y0 = Math.min(from.y, to.y);
    const w = Math.abs(to.x - from.x);
    const h = Math.abs(to.y - from.y);
    ctx.fillStyle = `rgba(255,255,255,${0.1 + 0.2 * g.power})`;
    ctx.fillRect(x0, y0, w, h);
    const a = Math.atan2(push.y, push.x);
    // Arrows show the push direction at rest, blink as a warning, and stream while it blows.
    const alpha = g.power > 0 ? 0.9 : g.warn > 0 ? 0.35 + 0.5 * Math.abs(Math.sin(g.warn * Math.PI * 3)) : 0.3;
    ctx.strokeStyle = `rgba(20,70,120,${alpha})`;
    ctx.lineWidth = 0.1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const c = Math.cos(a);
    const s = Math.sin(a);
    const drift = g.power > 0 ? (time * 3) % 1.1 : 0;
    const long = w > h ? w : h;
    for (let i = 0.9; i < long; i += 1.8)
      for (let k = -2.2; k <= 2.3; k += 1.1) {
        const u = k + drift;
        const cx = w > h ? x0 + i : x0 + w / 2 + u * c;
        const cy = w > h ? y0 + h / 2 + u * s : y0 + i;
        const at = (p: number, q: number): [number, number] => [cx + p * c - q * s, cy + p * s + q * c];
        ctx.moveTo(...at(-0.12, -0.24));
        ctx.lineTo(...at(0.14, 0));
        ctx.lineTo(...at(-0.12, 0.24));
      }
    ctx.stroke();
  }

  /** Saws, spikes (active), lasers, bumpers, pickups, gates. */
  drawUpright(w: EntityWorld, pal: ThemePalette, time: number): void {
    const ctx = this.ctx;

    for (const sp of w.spikes) {
      if (w.goneAt(Math.floor(sp.cfg.pos.x), Math.floor(sp.cfg.pos.y))) continue;
      if (sp.phase !== 'active') continue;
      const { x, y } = sp.cfg.pos;
      const r = sp.cfg.radius;
      const pop = Math.min(1, sp.progress * 8);
      const n = 7;
      // Lit base plate: dark edge, danger fill, white rim.
      disc(ctx, x, y, r + 0.07, HAZARD_EDGE);
      disc(ctx, x, y, r, '#FFFFFF');
      disc(ctx, x, y, r - 0.06, pal.hazard);
      ctx.fillStyle = '#F4FBFF';
      ctx.strokeStyle = HAZARD_EDGE;
      ctx.lineWidth = 0.055;
      ctx.lineJoin = 'round';
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const bx = x + Math.cos(a) * r * 0.55;
        const by = y + Math.sin(a) * r * 0.55;
        const h = 0.55 * pop;
        ctx.beginPath();
        ctx.moveTo(bx - 0.12, by);
        ctx.lineTo(bx, by - h);
        ctx.lineTo(bx + 0.12, by);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(x - 0.15, y);
      ctx.lineTo(x, y - 0.75 * pop);
      ctx.lineTo(x + 0.15, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    for (const s of w.saws) {
      const { x, y } = s.pos;
      const r = s.cfg.radius;
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(x, y + 0.16, r, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Danger halo
      ctx.fillStyle = rgbaOf(pal.hazard, 0.18);
      ctx.beginPath();
      ctx.arc(x, y - 0.1, r * 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(x, y - 0.1);
      ctx.rotate(time * 14);
      // Teeth, with a dark outline drawn behind them
      ctx.fillStyle = pal.hazard;
      ctx.strokeStyle = HAZARD_EDGE;
      ctx.lineWidth = 0.13;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const teeth = 12;
      for (let i = 0; i < teeth * 2; i++) {
        const a = (i / (teeth * 2)) * Math.PI * 2;
        const rr2 = i % 2 === 0 ? r : r * 0.74;
        ctx.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
      disc(ctx, 0, 0, r * 0.74, '#FFFFFF');
      // Steel disc
      const g = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 0, 0, 0, r * 0.75);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.5, '#C9D3DE');
      g.addColorStop(1, '#6E7C8C');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
      ctx.fill();
      // Motion streaks
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.48, 0, 1.2);
      ctx.moveTo(Math.cos(Math.PI) * r * 0.48, Math.sin(Math.PI) * r * 0.48);
      ctx.arc(0, 0, r * 0.48, Math.PI, Math.PI + 1.2);
      ctx.stroke();
      ctx.fillStyle = '#39424F';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const l of w.lasers) {
      const { x, y } = l.cfg.pivot;
      ctx.save();
      ctx.lineCap = 'round';
      const flick = 0.85 + 0.15 * Math.sin(time * 40);
      for (const e of l.ends) {
        ctx.strokeStyle = rgbaOf(pal.hazard, 0.18 * flick);
        ctx.lineWidth = 0.6;
        line(ctx, x, y, e.x, e.y);
        ctx.strokeStyle = HAZARD_EDGE;
        ctx.lineWidth = 0.3;
        line(ctx, x, y, e.x, e.y);
        ctx.strokeStyle = pal.hazard;
        ctx.lineWidth = 0.2;
        line(ctx, x, y, e.x, e.y);
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = 0.06;
        line(ctx, x, y, e.x, e.y);
        // End flare
        ctx.fillStyle = rgbaOf(pal.hazard, 0.5);
        ctx.beginPath();
        ctx.arc(e.x, e.y, 0.14 * flick, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      // Emitter: steel ring + glowing core
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(x, y + 0.14, 0.38, 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      const g = ctx.createRadialGradient(x - 0.1, y - 0.12, 0, x, y, 0.38);
      g.addColorStop(0, '#9AA6B4');
      g.addColorStop(1, '#2A2F3D');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.hazard;
      ctx.beginPath();
      ctx.arc(x, y, 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(x - 0.05, y - 0.05, 0.06, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const b of w.bumpers) {
      const { x, y } = b.cfg.pos;
      const squash = b.hitT < 0.25 ? 1 + 0.25 * Math.sin((b.hitT / 0.25) * Math.PI) : 1;
      const r = b.cfg.radius * squash;
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(x, y + 0.18, r, r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFD400';
      ctx.beginPath();
      ctx.arc(x, y - 0.12, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FF8A00';
      ctx.beginPath();
      ctx.arc(x, y - 0.12, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF6B0';
      ctx.beginPath();
      ctx.arc(x - r * 0.3, y - 0.12 - r * 0.3, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const g of w.gates) {
      const a = 1 - g.openT;
      if (a <= 0.01) continue;
      const { from, to } = g.cfg;
      ctx.globalAlpha = a;
      ctx.strokeStyle = '#FFD400';
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      ctx.strokeStyle = '#7A5A00';
      ctx.setLineDash([0.18, 0.18]);
      ctx.lineWidth = 0.12;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    const bob = Math.sin(time * 3) * 0.08;
    for (const q of w.prisms) {
      const { x, y } = q.cfg.pos;
      const on = w.prism === q.cfg.color;
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(x, y + 0.24, 0.3, 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
      const yy = y - 0.14 + (on ? 0 : bob);
      disc(ctx, x, yy, 0.46, on ? 'rgba(255,255,255,0.5)' : '#FFFFFF');
      disc(ctx, x, yy, 0.39, on ? rgbaOf(PRISM[q.cfg.color], 0.45) : PRISM[q.cfg.color]);
      prismSymbol(ctx, q.cfg.color, x, yy, 0.2, '#FFFFFF');
    }
    for (const l of w.lanterns) {
      const { x, y } = l.cfg.pos;
      const yy = y - 0.5 + bob;
      const r = 0.12 + 0.1 * l.glow;
      const g = ctx.createRadialGradient(x, yy, 0, x, yy, r * 5);
      g.addColorStop(0, `rgba(230,255,150,${0.35 + 0.45 * l.glow})`);
      g.addColorStop(1, 'rgba(230,255,150,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r * 5, yy - r * 5, r * 10, r * 10);
      for (let i = 0; i < 3; i++) {
        const a = time * 1.7 + (i * Math.PI * 2) / 3;
        disc(ctx, x + Math.cos(a) * r * 2, yy + Math.sin(a) * r * 1.3, r * 0.45, '#F4FFC2');
      }
      disc(ctx, x, yy, r, '#FBFFE0');
    }
    for (const c of w.crystals) {
      const { x, y } = c.cfg.pos;
      if (c.cooldown > 0) {
        ctx.strokeStyle = 'rgba(255,92,240,0.35)';
        ctx.lineWidth = 0.05;
        ctx.beginPath();
        ctx.arc(x, y, 0.3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - c.cooldown / (c.cfg.respawnTime ?? 3)));
        ctx.stroke();
        continue;
      }
      const yy = y - 0.15 + bob;
      const halo = ctx.createRadialGradient(x, yy, 0, x, yy, 0.7);
      halo.addColorStop(0, 'rgba(255,120,245,0.45)');
      halo.addColorStop(1, 'rgba(255,120,245,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(x - 0.7, yy - 0.7, 1.4, 1.4);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(x, y + 0.2, 0.18, 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
      // Faceted gem
      const facet = (pts: number[], col: string): void => {
        ctx.fillStyle = col;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i += 2) ctx.lineTo(x + pts[i]!, yy + pts[i + 1]!);
        ctx.closePath();
        ctx.fill();
      };
      facet([0, -0.32, 0.22, -0.02, 0, 0.3, -0.22, -0.02], '#E64BD8');
      facet([0, -0.32, 0.22, -0.02, 0, 0.02], '#FF8DF3');
      facet([0, -0.32, -0.22, -0.02, 0, 0.02], '#FFC6FA');
      facet([-0.22, -0.02, 0, 0.3, 0, 0.02], '#B12FA6');
      // Twinkle
      const tw = Math.max(0, Math.sin(time * 3 + x));
      ctx.strokeStyle = `rgba(255,255,255,${tw})`;
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.moveTo(x + 0.18, yy - 0.3);
      ctx.lineTo(x + 0.18, yy - 0.14);
      ctx.moveTo(x + 0.1, yy - 0.22);
      ctx.lineTo(x + 0.26, yy - 0.22);
      ctx.stroke();
    }

    for (const k of w.keys) {
      if (k.taken) continue;
      const { x, y } = k.cfg.pos;
      ctx.strokeStyle = '#FFD400';
      ctx.lineWidth = 0.09;
      ctx.beginPath();
      ctx.arc(x - 0.12, y - 0.15 + bob, 0.15, 0, Math.PI * 2);
      ctx.moveTo(x + 0.03, y - 0.15 + bob);
      ctx.lineTo(x + 0.35, y - 0.15 + bob);
      ctx.moveTo(x + 0.27, y - 0.15 + bob);
      ctx.lineTo(x + 0.27, y - 0.02 + bob);
      ctx.stroke();
    }

    for (const s of w.stars) {
      if (s.taken) continue;
      const { x, y } = s.cfg.pos;
      const yy = y - 0.15 + bob;
      const halo = ctx.createRadialGradient(x, yy, 0, x, yy, 0.75);
      halo.addColorStop(0, 'rgba(255,220,60,0.45)');
      halo.addColorStop(1, 'rgba(255,220,60,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(x - 0.75, yy - 0.75, 1.5, 1.5);
      const spin = Math.sin(time * 2.2) * 0.25;
      ctx.save();
      ctx.translate(x, yy);
      ctx.scale(1, 1);
      ctx.rotate(spin);
      drawStar(ctx, 0, 0, 0.4, 0.18, 0);
      ctx.fillStyle = '#FFB800';
      ctx.fill();
      drawStar(ctx, -0.02, -0.03, 0.33, 0.15, 0);
      ctx.fillStyle = '#FFE14D';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 0.05;
      drawStar(ctx, 0, 0, 0.4, 0.18, 0);
      ctx.stroke();
      // Cute shine
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.ellipse(-0.1, -0.12, 0.06, 0.035, -0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /** Trail flags. Drawn over the whiteout: they are what you steer by. */
  drawFlags(w: EntityWorld, time: number): void {
    const ctx = this.ctx;
    for (const { x, y } of w.flags) {
      const wave = Math.sin(time * 7 + x * 2 + y);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#3A2417';
      ctx.lineWidth = 0.13;
      line(ctx, x, y, x, y - 0.95);
      ctx.fillStyle = '#FF9A1F';
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.moveTo(x, y - 0.95);
      ctx.quadraticCurveTo(x + 0.3, y - 0.95 + wave * 0.08, x + 0.62, y - 0.72 + wave * 0.1);
      ctx.quadraticCurveTo(x + 0.3, y - 0.55 + wave * 0.06, x, y - 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  /** Chasing avalanche walls (drawn on top of everything in the world). */
  drawAvalanches(w: EntityWorld, pal: ThemePalette, time: number): void {
    const ctx = this.ctx;
    for (const a of w.avalanches) {
      if (a.state === 'idle' || a.state === 'done') continue;
      const d = a.cfg.direction;
      const nx = -d.y;
      const ny = d.x;
      const hw = a.cfg.width / 2;
      const depth = 30;
      ctx.save();
      ctx.translate(a.pos.x, a.pos.y);
      ctx.rotate(Math.atan2(d.y, d.x));
      // Body behind the front (negative x in local space).
      ctx.fillStyle = 'rgba(235,245,255,0.92)';
      ctx.beginPath();
      ctx.moveTo(-depth, -hw);
      const steps = Math.ceil(a.cfg.width * 2);
      for (let i = 0; i <= steps; i++) {
        const yy = -hw + (i / steps) * a.cfg.width;
        const jag = 0.25 * Math.sin(yy * 5 + time * 9) + 0.15 * Math.sin(yy * 11 - time * 13);
        ctx.lineTo(jag, yy);
      }
      ctx.lineTo(-depth, hw);
      ctx.closePath();
      ctx.fill();
      // Lethal front edge
      ctx.lineJoin = 'round';
      for (const [col, lw] of [[HAZARD_EDGE, 0.2], [pal.hazard, 0.1]] as const) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const yy = -hw + (i / steps) * a.cfg.width;
          ctx.lineTo(0.25 * Math.sin(yy * 5 + time * 9) + 0.15 * Math.sin(yy * 11 - time * 13), yy);
        }
        ctx.stroke();
      }
      ctx.restore();
      if (a.state === 'armed') {
        const warn = 1 - a.armT / AVALANCHE_GRACE;
        ctx.fillStyle = `rgba(255,46,99,${0.25 + 0.25 * Math.sin(time * 20) * warn})`;
        ctx.fillRect(a.pos.x - nx * hw - 0.1, a.pos.y - ny * hw - 0.1, 0.2, 0.2);
      }
    }
  }
}

const rr = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

const disc = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, col: string): void => {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
};

const line = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void => {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
};

const rgbaOf = (hex: string, a: number): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/** Draw cracks on a cracked-ice tile. */
export const drawCrackPattern = (ctx: CanvasRenderingContext2D, x: number, y: number, severity: number): void => {
  ctx.strokeStyle = severity > 0 ? `rgba(30,60,90,${0.45 + 0.5 * severity})` : 'rgba(40,80,110,0.45)';
  ctx.lineWidth = 0.035 + 0.04 * severity;
  ctx.beginPath();
  const h = ((x * 73856093) ^ (y * 19349663)) >>> 0;
  const r = (k: number): number => (((h >> k) & 15) / 15) * 0.6 + 0.2;
  ctx.moveTo(x + r(0), y);
  ctx.lineTo(x + 0.5, y + r(4));
  ctx.lineTo(x + 1, y + r(8));
  ctx.moveTo(x + 0.5, y + r(4));
  ctx.lineTo(x + r(12), y + 1);
  ctx.stroke();
};

const drawStar = (ctx: CanvasRenderingContext2D, x: number, y: number, ro: number, ri: number, rot: number): void => {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? ro : ri;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
};
