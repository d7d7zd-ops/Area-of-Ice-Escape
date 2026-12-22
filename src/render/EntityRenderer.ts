import { HAZARD_EDGE, type ThemePalette } from '../config/constants';
import { AVALANCHE_GRACE, type EntityWorld } from '../level/EntityWorld';

/**
 * Draws all dynamic entities in world space (ctx already transformed to 1 unit = 1 tile).
 * Split into ground-level (rafts, telegraphs) and upright layers so the player sorts between.
 */
export class EntityRenderer {
  constructor(private readonly ctx: CanvasRenderingContext2D) {}

  /** Rafts, spike bases, gates' sockets: drawn right after the tiles. */
  drawGround(w: EntityWorld, pal: ThemePalette): void {
    const ctx = this.ctx;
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

  /** Saws, spikes (active), lasers, bumpers, pickups, gates. */
  drawUpright(w: EntityWorld, pal: ThemePalette, time: number): void {
    const ctx = this.ctx;

    for (const sp of w.spikes) {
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
