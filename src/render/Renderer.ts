import { THEMES, TILE_COLORS, VISUAL_R, HITBOX_R, getDpr, type ThemePalette } from '../config/constants';
import type { Camera } from '../engine/Camera';
import type { HopButton } from '../engine/InputManager';
import { TileType, type LevelData, type Vec2 } from '../level/types';
import type { EntityWorld } from '../level/EntityWorld';
import type { CrackState } from '../level/LevelManager';
import { CRACK_DELAY, CRACK_RESTORE } from '../config/constants';
import { EntityRenderer, drawCrackPattern } from './EntityRenderer';
import type { ParticleSystem } from './ParticleSystem';

/** Everything the renderer needs for one frame (interpolated already). */
export interface FrameView {
  level: LevelData;
  world: EntityWorld;
  cracks: ReadonlyMap<number, CrackState>;
  activeCheckpointId: number;
  player: {
    pos: Vec2;
    heading: number;
    visible: boolean;
    scale: number;
    hopReadiness: number;
    hopUnlocked: boolean;
    airborne: boolean;
    cursed: boolean;
    slip: number;
  };
  coinsTaken: ReadonlySet<number>;
  /** Personal-best ghost pose, if any. */
  ghost: { x: number; y: number; heading: number } | null;
  hud: { level: number; deaths: number; time: number; stars: number; show: boolean };
  touch: { hopButton: HopButton | null; stick: { origin: Vec2; pos: Vec2 } | null };
  overlay: { title: string; lines: string[] } | null;
  debug: { fps: number; text: string } | null;
  time: number;
}

/** Side-wall depth of the floating ice slabs, in tiles. */
const SLAB_DEPTH = 0.28;

/**
 * Milestone 1 renderer: clean, readable debug-grade visuals with a hint of the final
 * 2.5D slab look. The full baked/offscreen pipeline arrives in Milestone 4.
 */
export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private w = 1;
  private h = 1;
  private dpr = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D not supported');
    this.ctx = ctx;
    this.ents = new EntityRenderer(ctx);
  }

  private readonly ents: EntityRenderer;

  resize(w: number, h: number): void {
    this.dpr = getDpr();
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  render(cam: Camera, view: FrameView, particles: ParticleSystem): void {
    const ctx = this.ctx;
    const pal = THEMES[view.level.theme];
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = pal.abyss;
    ctx.fillRect(0, 0, this.w, this.h);

    // World transform: 1 unit = 1 tile.
    const s = cam.scale;
    ctx.setTransform(this.dpr * s, 0, 0, this.dpr * s, -cam.left * s * this.dpr, -cam.top * s * this.dpr);
    this.drawTiles(cam, view, pal);
    this.ents.drawGround(view.world, pal);
    this.drawCoins(view);
    this.drawCheckpoints(view);
    this.ents.drawUpright(view.world, pal, view.time);
    this.drawParticles(particles);
    this.drawGhost(view);
    this.drawPlayer(view);
    this.ents.drawAvalanches(view.world, view.time);

    // Screen-space UI.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (view.hud.show) this.drawHud(view);
    this.drawTouch(view);
    if (view.overlay) this.drawOverlay(view.overlay);
    if (view.debug) {
      ctx.font = '12px monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${view.debug.fps.toFixed(0)} fps  ${view.debug.text}`, 10, this.h - 8);
    }
  }

  private drawTiles(cam: Camera, view: FrameView, pal: ThemePalette): void {
    const ctx = this.ctx;
    const level = view.level;
    const x0 = Math.max(0, Math.floor(cam.left) - 1);
    const y0 = Math.max(0, Math.floor(cam.top) - 1);
    const x1 = Math.min(level.width - 1, Math.ceil(cam.left + cam.viewW / cam.scale) + 1);
    const y1 = Math.min(level.height - 1, Math.ceil(cam.top + cam.viewH / cam.scale) + 1);
    const g = level.grid;
    const W = level.width;
    const cracks = view.cracks;
    const solid = (x: number, y: number): boolean => {
      const t = g[y]?.[x];
      if (t === undefined || t === TileType.Void) return false;
      if (t === TileType.CrackedIce) return cracks.get(y * W + x)?.phase !== 'collapsed';
      return true;
    };

    // Pass 1: side walls where the tile below is void (floating slab depth).
    for (let y = y0; y <= y1; y++) {
      const row = g[y]!;
      for (let x = x0; x <= x1; x++) {
        if (!solid(x, y) || solid(x, y + 1)) continue;
        ctx.fillStyle = row[x] === TileType.Snow ? TILE_COLORS.snowSide : pal.iceSide;
        ctx.fillRect(x, y + 1, 1.001, SLAB_DEPTH);
      }
    }
    // Pass 2: top faces.
    const t = view.time;
    for (let y = y0; y <= y1; y++) {
      const row = g[y]!;
      for (let x = x0; x <= x1; x++) {
        const tt = row[x]!;
        if (tt === TileType.Void) continue;
        if (tt === TileType.CrackedIce) {
          const c = cracks.get(y * W + x);
          if (c?.phase === 'collapsed') {
            // Faint ghost outline while it reforms.
            const k = c.t / CRACK_RESTORE;
            if (k > 0.7) {
              ctx.fillStyle = `rgba(184,216,232,${(k - 0.7) * 1.2})`;
              ctx.fillRect(x + 0.05, y + 0.05, 0.9, 0.9);
            }
            continue;
          }
          const sev = c ? c.t / CRACK_DELAY : 0;
          const jx = c ? (Math.random() - 0.5) * 0.12 * sev : 0;
          const jy = c ? (Math.random() - 0.5) * 0.12 * sev : 0;
          ctx.fillStyle = c ? shade(TILE_COLORS.cracked, -0.25 * sev) : TILE_COLORS.cracked;
          ctx.fillRect(x + jx, y + jy, 1.001, 1.001);
          drawCrackPattern(ctx, x + jx, y + jy, sev);
          continue;
        }
        ctx.fillStyle = this.topColor(tt, pal, x, y);
        ctx.fillRect(x, y, 1.001, 1.001);
        if (tt === TileType.Finish && (x + y) % 2 === 0) {
          ctx.fillStyle = TILE_COLORS.finishB;
          ctx.fillRect(x, y, 0.5, 0.5);
          ctx.fillRect(x + 0.5, y + 0.5, 0.5, 0.5);
        } else if (tt === TileType.NitroIce) {
          // Scrolling chevrons.
          const off = (t * 2.5) % 1;
          ctx.strokeStyle = 'rgba(255,255,255,0.55)';
          ctx.lineWidth = 0.07;
          ctx.beginPath();
          const cx = x + off;
          ctx.moveTo(cx - 0.15, y + 0.3);
          ctx.lineTo(cx + 0.1, y + 0.5);
          ctx.lineTo(cx - 0.15, y + 0.7);
          ctx.stroke();
        } else if (tt === TileType.CurseIce) {
          ctx.strokeStyle = 'rgba(255,255,255,0.35)';
          ctx.lineWidth = 0.06;
          ctx.beginPath();
          ctx.arc(x + 0.5, y + 0.5, 0.28, t * 1.5, t * 1.5 + Math.PI * 1.3);
          ctx.stroke();
        }
      }
    }
    // Pass 3: crisp top-edge highlights where the tile above is void.
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (solid(x, y) && !solid(x, y - 1)) ctx.fillRect(x, y, 1.001, 0.06);
      }
    }
  }

  private topColor(t: TileType, pal: ThemePalette, x: number, y: number): string {
    switch (t) {
      case TileType.Snow:
        return TILE_COLORS.snowTop;
      case TileType.NitroIce:
        return TILE_COLORS.nitro;
      case TileType.CrackedIce:
        return TILE_COLORS.cracked;
      case TileType.CurseIce:
        return TILE_COLORS.curse;
      case TileType.Finish:
        return TILE_COLORS.finishA;
      default:
        // Very subtle checker so speed is readable on wide ice.
        return (x + y) % 2 === 0 ? pal.iceTop : shade(pal.iceTop, -0.06);
    }
  }

  private drawCoins(view: FrameView): void {
    const coins = view.level.guideCoins;
    if (!coins) return;
    const ctx = this.ctx;
    const pulse = 0.5 + 0.5 * Math.sin(view.time * 4);
    coins.forEach((c, i) => {
      if (view.coinsTaken.has(i)) return;
      ctx.beginPath();
      ctx.fillStyle = `rgba(255,255,255,${0.45 + 0.35 * pulse})`;
      ctx.arc(c.x, c.y, 0.11, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  private drawCheckpoints(view: FrameView): void {
    const ctx = this.ctx;
    const cps = [view.level.spawn, ...view.level.checkpoints];
    for (const cp of cps) {
      const active = cp.id === view.activeCheckpointId;
      ctx.strokeStyle = active ? '#33E1FF' : 'rgba(30,60,90,0.35)';
      ctx.lineWidth = 0.08;
      ctx.beginPath();
      ctx.arc(cp.pos.x, cp.pos.y, 1.1, 0, Math.PI * 2);
      ctx.stroke();
      // Flag
      ctx.fillStyle = '#4A5A6A';
      ctx.fillRect(cp.pos.x + 1.25, cp.pos.y - 1.6, 0.08, 1.4);
      ctx.fillStyle = active ? '#33E1FF' : '#8899AA';
      ctx.beginPath();
      ctx.moveTo(cp.pos.x + 1.33, cp.pos.y - 1.6);
      ctx.lineTo(cp.pos.x + 1.95, cp.pos.y - 1.38);
      ctx.lineTo(cp.pos.x + 1.33, cp.pos.y - 1.16);
      ctx.fill();
    }
  }

  private drawParticles(ps: ParticleSystem): void {
    const ctx = this.ctx;
    ps.forEach((p) => {
      const a = Math.min(1, p.life / (p.maxLife * 0.4));
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.shape === 'shard') {
        // shadow
        ctx.globalAlpha = a * 0.25;
        ctx.fillStyle = '#000';
        ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.3, p.size, p.size * 0.6);
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        const c = Math.cos(p.rot) * p.size;
        const sn = Math.sin(p.rot) * p.size;
        const y = p.y - p.z;
        ctx.beginPath();
        ctx.moveTo(p.x + c, y + sn);
        ctx.lineTo(p.x - sn * 0.7, y + c * 0.7);
        ctx.lineTo(p.x - c * 0.8, y - sn * 0.8);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y - p.z, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    ctx.globalAlpha = 1;
  }

  /** Translucent glowing cube replaying the personal best. */
  private drawGhost(view: FrameView): void {
    const g = view.ghost;
    if (!g) return;
    const ctx = this.ctx;
    const sz = VISUAL_R * 1.55;
    ctx.save();
    ctx.globalAlpha = 0.38;
    ctx.translate(g.x, g.y - 0.12);
    ctx.rotate(g.heading);
    ctx.shadowColor = '#7DF9FF';
    ctx.shadowBlur = 12;
    roundRect(ctx, -sz / 2, -sz / 2, sz, sz, sz * 0.25);
    ctx.fillStyle = '#B8FBFF';
    ctx.fill();
    ctx.lineWidth = 0.05;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.restore();
  }

  private drawPlayer(view: FrameView): void {
    const pl = view.player;
    if (!pl.visible) return;
    const ctx = this.ctx;
    const { x, y } = pl.pos;
    const r = VISUAL_R * pl.scale;
    const lift = pl.airborne ? 0.25 : 0;

    // Hop cooldown ring under the feet.
    if (pl.hopUnlocked) {
      ctx.lineWidth = 0.07;
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(x, y, 0.58, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = pl.hopReadiness >= 1 ? 'rgba(255,255,255,0.95)' : 'rgba(80,230,255,0.85)';
      ctx.beginPath();
      ctx.arc(x, y, 0.58, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pl.hopReadiness);
      ctx.stroke();
    }

    // Shadow
    ctx.fillStyle = 'rgba(0,20,40,0.28)';
    ctx.beginPath();
    ctx.ellipse(x, y + 0.12, r * 0.95, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // Body: default "Frost Cube" — a rounded cube leaning into the drift.
    ctx.save();
    ctx.translate(x, y - 0.12 - lift);
    ctx.rotate(pl.heading + pl.slip * 0.6);
    const sz = r * 1.55;
    roundRect(ctx, -sz / 2, -sz / 2, sz, sz, sz * 0.25);
    ctx.fillStyle = '#E9FBFF';
    ctx.fill();
    ctx.lineWidth = 0.05;
    ctx.strokeStyle = '#1E6B8C';
    ctx.stroke();
    // Eyes looking forward.
    ctx.fillStyle = '#0B1D3A';
    ctx.beginPath();
    ctx.arc(sz * 0.22, -sz * 0.17, sz * 0.09, 0, Math.PI * 2);
    ctx.arc(sz * 0.22, sz * 0.17, sz * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (pl.cursed) {
      ctx.fillStyle = '#A855F7';
      ctx.font = 'bold 0.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⇄', x, y - 0.85);
    }

    if (view.debug) {
      ctx.strokeStyle = '#FF2E63';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.arc(x, y, HITBOX_R, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  private drawHud(view: FrameView): void {
    const ctx = this.ctx;
    const pad = 14;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const badge = (x: number, label: string, bg: string): number => {
      ctx.font = 'bold 15px system-ui, sans-serif';
      const w = ctx.measureText(label).width + 20;
      ctx.fillStyle = bg;
      roundRect(ctx, x, pad, w, 30, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(label, x + 10, pad + 15.5);
      return x + w + 8;
    };
    let x = pad;
    x = badge(x, `LVL ${String(view.hud.level).padStart(2, '0')}`, 'rgba(0,0,0,0.45)');
    x = badge(x, `DEATHS: ${view.hud.deaths}`, 'rgba(255,46,99,0.85)');
    x = badge(x, formatTime(view.hud.time), 'rgba(0,0,0,0.45)');
    if (view.world.stars.length) badge(x, `★ ${view.hud.stars}/${view.world.stars.length}`, 'rgba(0,0,0,0.45)');
  }

  private drawTouch(view: FrameView): void {
    const ctx = this.ctx;
    const st = view.touch.stick;
    if (st) {
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(st.origin.x, st.origin.y, 46, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.beginPath();
      ctx.arc(st.pos.x, st.pos.y, 20, 0, Math.PI * 2);
      ctx.fill();
    }
    const b = view.touch.hopButton;
    if (b) {
      const ready = view.player.hopReadiness >= 1;
      ctx.fillStyle = ready ? 'rgba(80,230,255,0.32)' : 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r - 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * view.player.hopReadiness);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.round(b.r * 0.42)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('HOP', b.x, b.y + 1);
    }
  }

  private drawOverlay(o: { title: string; lines: string[] }): void {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(5,10,25,0.6)';
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#5CE1E6';
    ctx.font = `900 ${Math.round(Math.min(56, this.w / 10))}px system-ui, sans-serif`;
    ctx.fillText(o.title, this.w / 2, this.h / 2 - 40);
    ctx.fillStyle = '#fff';
    ctx.font = '600 18px system-ui, sans-serif';
    o.lines.forEach((l, i) => ctx.fillText(l, this.w / 2, this.h / 2 + 10 + i * 28));
  }
}

export const formatTime = (t: number): string => {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
};

const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

/** Lighten (+) / darken (−) a #RRGGBB colour. */
export const shade = (hex: string, amt: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number): number => Math.round(Math.max(0, Math.min(255, amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
};
