import type { ThemePalette } from '../config/constants';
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
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(x - sx / 2 + 0.12, y - sy / 2 + 0.35, sx, sy);
      ctx.fillStyle = pal.iceSide;
      ctx.fillRect(x - sx / 2, y + sy / 2 - 0.02, sx, 0.26);
      ctx.fillStyle = '#9FF3FF';
      ctx.fillRect(x - sx / 2, y - sy / 2, sx, sy);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 0.06;
      ctx.strokeRect(x - sx / 2 + 0.03, y - sy / 2 + 0.03, sx - 0.06, sy - 0.06);
      // Ripple highlight
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.moveTo(x - sx * 0.3, y - sy * 0.15);
      ctx.lineTo(x + sx * 0.1, y - sy * 0.3);
      ctx.stroke();
    }

    for (const sp of w.spikes) {
      const { x, y } = sp.cfg.pos;
      const r = sp.cfg.radius;
      // Base plate with vent holes
      ctx.fillStyle = 'rgba(20,30,50,0.35)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      if (sp.phase === 'telegraph') {
        ctx.strokeStyle = pal.hazard;
        ctx.lineWidth = 0.06;
        ctx.globalAlpha = 0.45 + 0.55 * sp.progress;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = pal.hazard;
        ctx.globalAlpha = 0.15 + 0.3 * sp.progress;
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
      ctx.fillStyle = '#E8F7FF';
      ctx.strokeStyle = pal.hazard;
      ctx.lineWidth = 0.04;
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
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(x, y + 0.15, r, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(x, y - 0.1);
      ctx.rotate(time * 14);
      ctx.fillStyle = pal.hazard;
      ctx.beginPath();
      const teeth = 10;
      for (let i = 0; i < teeth * 2; i++) {
        const a = (i / (teeth * 2)) * Math.PI * 2;
        const rr = i % 2 === 0 ? r : r * 0.78;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const l of w.lasers) {
      const { x, y } = l.cfg.pivot;
      for (const e of l.ends) {
        ctx.strokeStyle = pal.hazard;
        ctx.globalAlpha = 0.3 + 0.1 * Math.sin(time * 30);
        ctx.lineWidth = 0.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(e.x, e.y);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.lineWidth = 0.16;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(e.x, e.y);
        ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 0.06;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(e.x, e.y);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
      ctx.fillStyle = '#2A2F45';
      ctx.beginPath();
      ctx.arc(x, y, 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.hazard;
      ctx.beginPath();
      ctx.arc(x, y, 0.16, 0, Math.PI * 2);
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
        ctx.strokeStyle = 'rgba(255,92,240,0.3)';
        ctx.lineWidth = 0.04;
        ctx.beginPath();
        ctx.arc(x, y, 0.3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - c.cooldown / (c.cfg.respawnTime ?? 3)));
        ctx.stroke();
        continue;
      }
      ctx.fillStyle = '#FF5CF0';
      ctx.beginPath();
      ctx.moveTo(x, y - 0.42 + bob);
      ctx.lineTo(x + 0.24, y - 0.1 + bob);
      ctx.lineTo(x, y + 0.22 + bob);
      ctx.lineTo(x - 0.24, y - 0.1 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFD6FA';
      ctx.beginPath();
      ctx.moveTo(x, y - 0.42 + bob);
      ctx.lineTo(x + 0.24, y - 0.1 + bob);
      ctx.lineTo(x, y - 0.1 + bob);
      ctx.closePath();
      ctx.fill();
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
      drawStar(ctx, x, y - 0.15 + bob, 0.36, 0.16, time * 1.5);
      ctx.fillStyle = '#FFD400';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 0.04;
      ctx.stroke();
    }
  }

  /** Chasing avalanche walls (drawn on top of everything in the world). */
  drawAvalanches(w: EntityWorld, time: number): void {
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
      ctx.restore();
      if (a.state === 'armed') {
        const warn = 1 - a.armT / AVALANCHE_GRACE;
        ctx.fillStyle = `rgba(255,46,99,${0.25 + 0.25 * Math.sin(time * 20) * warn})`;
        ctx.fillRect(a.pos.x - nx * hw - 0.1, a.pos.y - ny * hw - 0.1, 0.2, 0.2);
      }
    }
  }
}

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
