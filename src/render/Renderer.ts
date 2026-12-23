import { THEMES, TILE_COLORS, VISUAL_R, HITBOX_R, getDpr, type ThemePalette } from '../config/constants';
import type { HaloId, SkinId, TrailId } from '../config/cosmetics';
import { Background } from './Background';
import { shade } from './color';
import { drawSkin, skinScale, type Mood } from './SkinRenderer';
import { SLAB_DEPTH, TileBaker } from './TileBaker';
import { drawHalo } from './HaloRenderer';
import { drawTrail, type Trail } from './TrailRenderer';
import type { Camera } from '../engine/Camera';
import type { HopButton } from '../engine/InputManager';
import { nitroFlow } from '../level/NitroFlow';
import { TileType, stormPower, type LevelData, type Vec2 } from '../level/types';
import type { EntityWorld } from '../level/EntityWorld';
import type { CrackState } from '../level/LevelManager';
import { CRACK_DELAY, CRACK_RESTORE } from '../config/constants';
import { EntityRenderer, drawCrackPattern } from './EntityRenderer';
import type { ParticleSystem } from './ParticleSystem';

/** Word floating over the skater. */
export interface FxItem {
  age: number;
  life: number;
  color: string;
  text: string;
}

/** Crown of the Elder Tree from above: boughs, then clumps of leaves that sway a little. */
const drawTree = (ctx: CanvasRenderingContext2D, tree: { pos: Vec2; radius: number }, time: number): void => {
  const { x, y } = tree.pos;
  const R = tree.radius;
  ctx.lineCap = 'round';
  for (const [col, k] of [['#24170F', 1], ['#5A3A22', 0.62]] as const) {
    ctx.strokeStyle = col;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.2;
      const bend = i % 2 ? 0.35 : -0.35;
      for (const [r0, r1, lw] of [[0, 0.55, 2.4], [0.5, 0.95, 1.2]] as const) {
        ctx.lineWidth = lw * k;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a + bend * r0) * R * r0, y + Math.sin(a + bend * r0) * R * r0);
        ctx.quadraticCurveTo(x + Math.cos(a) * R * (r0 + r1) * 0.5, y + Math.sin(a) * R * (r0 + r1) * 0.5, x + Math.cos(a + bend * r1) * R * r1, y + Math.sin(a + bend * r1) * R * r1);
        ctx.stroke();
      }
    }
  }
  for (const [col, off, size] of [['#0D3B2C', 0.22, 1], ['#14583D', 0, 0.86], ['#1F7A50', -0.25, 0.5]] as const) {
    ctx.fillStyle = col;
    for (let i = 0; i < 46; i++) {
      const a = i * 2.39996;
      const r = R * (0.3 + 0.72 * Math.sqrt((i + 1) / 46));
      const q = (1.5 + ((i * 7) % 5) * 0.28) * size;
      const sway = Math.sin(time * 0.8 + i) * 0.08;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r + sway, y + Math.sin(a) * r + off, q, 0, Math.PI * 2);
      ctx.fill();
    }
  }
};

/** A crumbling track glows and cracks this far ahead of the break, and falls over this many tiles behind it. */
const WARN_TILES = 3.5;
const FALL_TILES = 2.6;
interface BrokenTile {
  x: number;
  y: number;
  ahead: number;
}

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
    /** 1 → 0 white flash when the hop becomes ready. */
    hopFlash: number;
    skin: SkinId;
    halo: HaloId;
    /** Size of the light around the skater on dark levels. */
    light: number;
    /** Cat pose: 0 standing → 1 curled ball, and the ball's roll angle. */
    curl: number;
    roll: number;
    /** Face the kitten makes. */
    mood: Mood;
    /** Falling off: 0 = just slipped, 1 = gone; null while alive. */
    fall: number | null;
    /** Off-beat of the flicker while immune after a rescue. */
    blink: boolean;
    /** Frost Energy 0..1, or null where the level has none. */
    frost: number | null;
    /** Label of the touch action button. */
    action: 'HOP' | 'RUSH';
  };
  trail: { trail: Trail; style: TrailId; now: number };
  fx: readonly FxItem[];
  /** 0..1 full-screen flash (death). */
  flash: number;
  coinsTaken: ReadonlySet<number>;
  /** Personal-best ghost pose, if any. */
  ghost: { x: number; y: number; heading: number } | null;
  hud: { level: number; deaths: number; time: number; stars: number; show: boolean };
  touch: { hopButton: HopButton | null; stick: { origin: Vec2; pos: Vec2 } | null };
  overlay: { title: string; lines: string[] } | null;
  debug: { fps: number; text: string } | null;
  time: number;
}

/**
 * Main render pipeline: parallax abyss → baked 2.5D ice chunks → live tiles (cracked ice,
 * animated nitro/curse overlays) → ground entities → trail → upright entities → particles →
 * ghost → player (+ diegetic hop ring) → avalanche walls → screen-space HUD.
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
  private readonly baker = new TileBaker();
  private readonly bg = new Background();

  /** Render-resolution multiplier (0.5..1) lowered by the governor on slow devices. */
  private quality = 1;

  setQuality(q: number): void {
    const nq = Math.max(0.5, Math.min(1, q));
    if (Math.abs(nq - this.quality) < 0.01) return;
    this.quality = nq;
    this.resize(this.w, this.h);
  }

  get renderQuality(): number {
    return this.quality;
  }

  resize(w: number, h: number): void {
    this.dpr = Math.max(0.5, getDpr() * this.quality);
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
    this.bg.draw(ctx, this.w, this.h, view.level.theme, cam, view.time);

    // World transform: 1 unit = 1 tile.
    const s = cam.scale;
    ctx.setTransform(this.dpr * s, 0, 0, this.dpr * s, -cam.left * s * this.dpr, -cam.top * s * this.dpr);
    this.baker.prepare(view.level, pal, s * this.dpr);
    if (view.level.tree) drawTree(ctx, view.level.tree, view.time);
    const broken = this.brokenTiles(cam, view);
    if (broken.length) {
      // Cut the fallen tiles out of the baked track.
      ctx.save();
      const keep = new Path2D();
      keep.rect(cam.left - 1, cam.top - 1, this.w / s + 2, this.h / s + 2);
      for (const k of this.fallenCells(broken, view)) keep.rect(k % view.level.width, Math.floor(k / view.level.width), 1, 1);
      ctx.clip(keep, 'evenodd');
    }
    this.baker.draw(ctx, cam.left, cam.top, this.w / s, this.h / s);
    if (broken.length) {
      ctx.restore();
      this.drawBreak(broken, view.time);
    }
    this.drawLiveTiles(cam, view, pal);
    this.ents.drawGround(view.world, pal, view.time, this.baker.coast);
    this.drawCoins(view);
    this.drawCheckpoints(view);
    if (view.player.visible) drawTrail(ctx, view.trail.trail, view.trail.style, view.trail.now, view.player.pos, view.player.skin);
    this.ents.drawUpright(view.world, pal, view.time);
    this.drawParticles(particles);
    this.drawGhost(view);
    this.drawPlayer(view);
    this.ents.drawAvalanches(view.world, pal, view.time);
    if (view.level.dark) this.drawVeil(cam, view, 'rgba(2,12,18,0.86)', 5.2);
    const white = view.level.storm ? stormPower(view.level.storm, view.world.clock) : 0;
    if (white > 0) {
      this.drawVeil(cam, view, `rgba(228,239,250,${0.97 * white})`, 3.4);
      this.drawBlizzard(cam, view.time, white);
    }
    this.ents.drawFlags(view.world, view.time);
    this.drawFx(view);

    // Screen-space UI.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (view.flash > 0) {
      const g = ctx.createRadialGradient(this.w / 2, this.h / 2, Math.min(this.w, this.h) * 0.2, this.w / 2, this.h / 2, Math.max(this.w, this.h) * 0.7);
      g.addColorStop(0, `rgba(200,240,255,${0.08 * view.flash})`);
      g.addColorStop(1, `rgba(200,240,255,${0.45 * view.flash})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.w, this.h);
    }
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

  private night: HTMLCanvasElement | null = null;

  /** Tiles a collapse has taken (ahead < 0, in tiles) or is about to take. */
  private brokenTiles(cam: Camera, view: FrameView): BrokenTile[] {
    const out: BrokenTile[] = [];
    const W = view.level.width;
    for (const c of view.world.collapses) {
      if (c.state === 'idle' || c.front <= -WARN_TILES) continue;
      const x1 = cam.left + cam.viewW / cam.scale + 1;
      const y1 = cam.top + cam.viewH / cam.scale + 1;
      for (const [k, d] of c.tiles) {
        const ahead = d - c.front;
        if (ahead > WARN_TILES || (ahead > 0 && c.state !== 'running')) continue;
        const x = k % W;
        const y = (k - x) / W;
        if (x < cam.left - 2 || y < cam.top - 2 || x > x1 || y > y1) continue;
        out.push({ x, y, ahead });
      }
    }
    return out;
  }

  /** Fallen tiles plus the empty cells around them that only held their rims and side walls. */
  private fallenCells(tiles: readonly BrokenTile[], view: FrameView): Set<number> {
    const { grid, width: W, height: H } = view.level;
    const out = new Set<number>();
    const standing = (x: number, y: number): boolean => (grid[y]?.[x] ?? TileType.Void) !== TileType.Void && !view.world.goneAt(x, y);
    const around = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [dx, dy] as const));
    for (const b of tiles) {
      if (b.ahead >= 0) continue;
      for (const [dx, dy] of around) {
        const x = b.x + dx;
        const y = b.y + dy;
        if (x < 0 || y < 0 || x >= W || y >= H || out.has(y * W + x)) continue;
        if (!dx && !dy) out.add(y * W + x);
        else if (!around.some(([ex, ey]) => (!dx || !dy ? !ex || !ey : true) && standing(x + ex, y + ey))) out.add(y * W + x);
      }
    }
    return out;
  }

  /** Cracks and heat just ahead of the break, plates tumbling into the lava just behind it. */
  private drawBreak(tiles: readonly BrokenTile[], time: number): void {
    const ctx = this.ctx;
    // One clip for all of them: the coastline is a long path.
    if (tiles.some((b) => b.ahead >= 0)) {
      ctx.save();
      ctx.clip(this.baker.coast);
      for (const { x, y, ahead } of tiles) {
        if (ahead < 0) continue;
        const sev = 1 - ahead / WARN_TILES;
        ctx.fillStyle = `rgba(255,105,15,${0.8 * sev * (0.8 + 0.2 * Math.sin(time * 20 + x))})`;
        ctx.fillRect(x, y, 1, 1);
        drawCrackPattern(ctx, x, y, sev);
      }
      ctx.restore();
    }
    for (const { x, y, ahead } of tiles) {
      if (ahead < 0 && ahead > -FALL_TILES) {
        const f = -ahead / FALL_TILES;
        const g = ctx.createRadialGradient(x + 0.5, y + 0.6, 0, x + 0.5, y + 0.6, 1);
        g.addColorStop(0, `rgba(255,150,40,${0.6 * (1 - f)})`);
        g.addColorStop(1, 'rgba(255,90,10,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 0.5, y - 0.4, 2, 2);
        const q = 0.92 * (1 - 0.65 * f);
        ctx.save();
        ctx.globalAlpha = 1 - f * f;
        ctx.translate(x + 0.5, y + 0.5 + f * f * 0.9);
        ctx.rotate(((x * 7 + y * 13) % 5 - 2) * 0.35 * f);
        ctx.fillStyle = '#2C5364';
        roundRect(ctx, -q / 2, -q / 2 + 0.14, q, q, 0.12);
        ctx.fill();
        ctx.fillStyle = shade('#74EBD5', -0.55 * f);
        roundRect(ctx, -q / 2, -q / 2, q, q, 0.12);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  /** Driving snow over the whiteout, in screen space. */
  private drawBlizzard(cam: Camera, time: number, power: number): void {
    const ctx = this.ctx;
    const w = this.w / cam.scale;
    const h = this.h / cam.scale;
    ctx.lineCap = 'round';
    ctx.lineWidth = 0.05;
    ctx.strokeStyle = `rgba(150,180,212,${0.55 * power})`;
    ctx.beginPath();
    for (let i = 0; i < 70; i++) {
      const v = 14 + (i % 7) * 2.5;
      const x = cam.left + ((((i * 5.37 + time * v - cam.left) % (w + 3)) + w + 3) % (w + 3)) - 1.5;
      const y = cam.top + ((((i * 3.91 + time * v * 0.22 - cam.top) % (h + 2)) + h + 2) % (h + 2)) - 1;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 0.5 - (i % 4) * 0.2, y - 0.14);
    }
    ctx.stroke();
  }

  /** Darkness or whiteout, with soft holes around the kitten, lit lanterns, the active checkpoint and hazards. */
  private drawVeil(cam: Camera, view: FrameView, color: string, sight: number): void {
    const K = 6; // light is soft: a sixth of the resolution is plenty
    const c = (this.night ??= document.createElement('canvas'));
    const w = Math.ceil(this.w / K);
    const h = Math.ceil(this.h / K);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const n = c.getContext('2d')!;
    n.globalCompositeOperation = 'source-over';
    n.clearRect(0, 0, w, h);
    n.fillStyle = color;
    n.fillRect(0, 0, w, h);
    n.globalCompositeOperation = 'destination-out';
    const s = cam.scale / K;
    const light = (p: Vec2, r: number, power: number): void => {
      const x = (p.x - cam.left) * s;
      const y = (p.y - cam.top) * s;
      const q = r * s;
      if (power <= 0 || x < -q || y < -q || x > w + q || y > h + q) return;
      const g = n.createRadialGradient(x, y, 0, x, y, q);
      g.addColorStop(0, `rgba(0,0,0,${power})`);
      g.addColorStop(0.55, `rgba(0,0,0,${power * 0.85})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      n.fillStyle = g;
      n.fillRect(x - q, y - q, q * 2, q * 2);
    };
    light(view.player.pos, sight * view.player.light, 1);
    for (const l of view.world.lanterns) light(l.cfg.pos, 1.2 + 4.6 * l.glow, 0.35 + 0.65 * l.glow);
    for (const cp of [view.level.spawn, ...view.level.checkpoints]) light(cp.pos, 3.4, cp.id === view.activeCheckpointId ? 1 : 0.5);
    // Danger always glows a little: the dark hides the way, never what kills you.
    for (const o of view.world.saws) light(o.pos, 1.5, 0.8);
    for (const o of view.world.spikes) if (o.phase !== 'idle') light(o.cfg.pos, 1.4, 0.8);
    for (const o of view.world.gates) if (!o.open) light({ x: (o.cfg.from.x + o.cfg.to.x) / 2, y: (o.cfg.from.y + o.cfg.to.y) / 2 }, 2.4, 0.8);
    for (const o of view.world.lasers) {
      light(o.cfg.pivot, 1.6, 0.8);
      for (const e of o.ends) for (const u of [0.35, 0.7, 1]) light({ x: o.cfg.pivot.x + (e.x - o.cfg.pivot.x) * u, y: o.cfg.pivot.y + (e.y - o.cfg.pivot.y) * u }, 1.5, 0.7);
    }
    for (const o of view.world.stars) if (!o.taken) light(o.cfg.pos, 1.1, 0.6);
    for (const o of view.world.keys) if (!o.taken) light(o.cfg.pos, 1.4, 0.8);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.drawImage(c, cam.left, cam.top, (w * K) / cam.scale, (h * K) / cam.scale);
  }

  /** Tiles that change every frame: cracked ice states and animated nitro / curse overlays. */
  private drawLiveTiles(cam: Camera, view: FrameView, pal: ThemePalette): void {
    const ctx = this.ctx;
    const level = view.level;
    const x0 = Math.max(0, Math.floor(cam.left) - 1);
    const y0 = Math.max(0, Math.floor(cam.top) - 1);
    const x1 = Math.min(level.width - 1, Math.ceil(cam.left + cam.viewW / cam.scale) + 1);
    const y1 = Math.min(level.height - 1, Math.ceil(cam.top + cam.viewH / cam.scale) + 1);
    const g = level.grid;
    const W = level.width;
    const cracks = view.cracks;
    const t = view.time;
    const flow = nitroFlow(level);
    const solidAt = (x: number, y: number): boolean => {
      const tt = g[y]?.[x];
      if (tt === undefined || tt === TileType.Void) return false;
      if (tt === TileType.CrackedIce) return cracks.get(y * W + x)?.phase !== 'collapsed';
      return true;
    };
    const thin: [number, number][] = [];
    for (let y = y0; y <= y1; y++) {
      const row = g[y]!;
      for (let x = x0; x <= x1; x++) {
        const tt = row[x]!;
        if (tt < TileType.NitroIce || tt === TileType.Finish || (view.world.collapses.length && view.world.goneAt(x, y))) continue;
        if (tt === TileType.NitroIce) {
          // White chevrons scrolling along the lane, fading at both ends of their tile.
          const off = (t * 2.2 + (x % 2) * 0.5) % 1;
          const a = flow.get(y * W + x) ?? 0;
          const c = Math.cos(a);
          const s = Math.sin(a);
          const tip = off - 0.5;
          const at = (u: number, v: number): [number, number] => [x + 0.5 + u * c - v * s, y + 0.5 + u * s + v * c];
          ctx.strokeStyle = `rgba(255,255,255,${0.65 * Math.min(1, Math.sin(off * Math.PI) * 1.8)})`;
          ctx.lineWidth = 0.08;
          ctx.beginPath();
          ctx.moveTo(...at(tip - 0.18, -0.22));
          ctx.lineTo(...at(tip + 0.08, 0));
          ctx.lineTo(...at(tip - 0.18, 0.22));
          ctx.stroke();
        } else if (tt === TileType.CurseIce) {
          // Slowly rotating vortex.
          ctx.strokeStyle = 'rgba(255,255,255,0.35)';
          ctx.lineWidth = 0.06;
          const a = -t * 1.4 + (x + y) * 0.7;
          ctx.beginPath();
          ctx.arc(x + 0.5, y + 0.5, 0.3, a, a + Math.PI * 1.1);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(x + 0.5, y + 0.5, 0.14, a + Math.PI, a + Math.PI * 2);
          ctx.stroke();
        } else if (tt === TileType.CrackedIce) thin.push([x, y]);
      }
    }
    if (!thin.length) return;
    // One clip for all thin ice: the coastline is a long path.
    ctx.save();
    ctx.clip(this.baker.coastWithWalls);
    for (const [x, y] of thin) {
      const c = cracks.get(y * W + x);
      if (c?.phase === 'collapsed') {
        const k = c.t / CRACK_RESTORE;
        if (k > 0.7) {
          ctx.fillStyle = `rgba(184,216,232,${(k - 0.7) * 1.4})`;
          ctx.fillRect(x + 0.08, y + 0.08, 0.84, 0.84);
        }
        continue;
      }
      const sev = c ? c.t / CRACK_DELAY : 0;
      const jx = c ? (Math.random() - 0.5) * 0.14 * sev : 0;
      const jy = c ? (Math.random() - 0.5) * 0.14 * sev : 0;
      if (!solidAt(x, y + 1)) {
        const wg = ctx.createLinearGradient(0, y + 1, 0, y + 1 + SLAB_DEPTH);
        wg.addColorStop(0, shade(pal.iceSide, 0.2));
        wg.addColorStop(1, shade(pal.iceSide, -0.4));
        ctx.fillStyle = wg;
        ctx.fillRect(x + jx + 0.035, y + 0.8 + jy, 0.93, SLAB_DEPTH + 0.17);
      }
      // Each thin-ice tile is its own little plate: inset, rounded, cracked.
      const px0 = x + jx + 0.035;
      const py0 = y + jy + 0.035;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      roundRect(ctx, px0, py0, 0.93, 0.93, 0.14);
      ctx.fill();
      ctx.fillStyle = c ? shade(TILE_COLORS.cracked, -0.28 * sev) : TILE_COLORS.cracked;
      roundRect(ctx, px0 + 0.03, py0 + 0.05, 0.9, 0.88, 0.12);
      ctx.fill();
      drawCrackPattern(ctx, x + jx, y + jy, sev);
    }
    ctx.restore();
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
    const t = view.time;
    for (const cp of cps) {
      const active = cp.id === view.activeCheckpointId;
      const { x, y } = cp.pos;
      // Soft glowing ring painted on the snow.
      ctx.strokeStyle = active ? `rgba(51,225,255,${0.55 + 0.25 * Math.sin(t * 3)})` : 'rgba(120,150,180,0.35)';
      ctx.lineWidth = 0.09;
      ctx.setLineDash([0.32, 0.18]);
      ctx.lineDashOffset = active ? -t * 0.6 : 0;
      ctx.beginPath();
      ctx.arc(x, y, 1.1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // Flag pole with a waving pennant.
      const px = x + 1.25;
      const py = y - 0.2;
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.beginPath();
      ctx.ellipse(px + 0.05, py + 0.05, 0.16, 0.06, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5B6B7C';
      ctx.fillRect(px - 0.035, py - 1.45, 0.07, 1.45);
      ctx.fillStyle = '#E6EEF6';
      ctx.beginPath();
      ctx.arc(px, py - 1.47, 0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = active ? '#33E1FF' : '#9AA8B8';
      ctx.beginPath();
      ctx.moveTo(px + 0.03, py - 1.42);
      const segs = 6;
      for (let k = 1; k <= segs; k++) {
        const u = k / segs;
        ctx.lineTo(px + 0.03 + u * 0.72, py - 1.42 + u * 0.22 + Math.sin(t * 6 - u * 4) * 0.05 * u);
      }
      for (let k = segs; k >= 0; k--) {
        const u = k / segs;
        ctx.lineTo(px + 0.03 + u * 0.72, py - 1.0 - u * 0.2 + Math.sin(t * 6 - u * 4) * 0.05 * u);
      }
      ctx.closePath();
      ctx.fill();
      if (active) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(px + 0.3, py - 1.22, 0.07, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /** Short-lived world-space feedback: rings and floating labels. */
  private drawFx(view: FrameView): void {
    const ctx = this.ctx;
    for (const f of view.fx) {
      const k = f.age / f.life;
      if (k >= 1) continue;
      ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      ctx.font = '900 0.45px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const yy = view.player.pos.y - 1.45 - k * 0.45; // clear of the halo
      ctx.lineWidth = 0.1;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.strokeText(f.text, view.player.pos.x, yy);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, view.player.pos.x, yy);
    }
    ctx.globalAlpha = 1;
  }

  private drawParticles(ps: ParticleSystem): void {
    const ctx = this.ctx;
    ps.forEach((p) => {
      const a = Math.min(1, p.life / (p.maxLife * 0.4));
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.shape === 'after') {
        // Blink afterimage: a fading silhouette.
        ctx.globalAlpha = a * 0.45;
        ctx.save();
        ctx.translate(p.x, p.y - 0.12);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        roundRect(ctx, -p.size / 2, -p.size / 2, p.size, p.size, p.size * 0.25);
        ctx.fill();
        ctx.restore();
      } else if (p.shape === 'shard') {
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

  /** Translucent glowing skater replaying the personal best. */
  private drawGhost(view: FrameView): void {
    const g = view.ghost;
    if (!g) return;
    const ctx = this.ctx;
    ctx.save();
    // Cheap glow (no shadowBlur): a soft halo disc, then the translucent skin.
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = '#7DF9FF';
    ctx.beginPath();
    ctx.arc(g.x, g.y - 0.12, VISUAL_R * 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.38;
    ctx.translate(g.x, g.y - 0.12);
    ctx.rotate(g.heading);
    drawSkin(ctx, view.player.skin, VISUAL_R * skinScale(view.player.skin), view.time, g.heading, { curl: 1, roll: view.time * 7.5 });
    ctx.restore();
  }

  private drawPlayer(view: FrameView): void {
    const pl = view.player;
    if (!pl.visible) return;
    const ctx = this.ctx;
    if (pl.fall !== null) {
      // Tumbles away into the depths.
      const k = pl.fall;
      ctx.save();
      ctx.globalAlpha = 1 - k * k;
      ctx.translate(pl.pos.x, pl.pos.y - 0.12 + k * 0.5);
      ctx.rotate(pl.heading);
      drawSkin(ctx, pl.skin, VISUAL_R * skinScale(pl.skin) * (1 - 0.75 * k), view.time, pl.heading, { curl: 1, roll: pl.roll + k * 5, mood: 'scared' });
      ctx.restore();
      return;
    }
    const { x, y } = pl.pos;
    const r = VISUAL_R * pl.scale;
    const lift = pl.airborne ? 0.25 : 0;

    // Hop cooldown under the feet: the only ring on the skater. Energy and shield are in the HUD.
    if (pl.hopUnlocked) {
      const ready = pl.hopReadiness >= 1;
      ctx.lineWidth = 0.07;
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.arc(x, y + 0.05, 0.66, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = ready ? 'rgba(255,255,255,0.85)' : 'rgba(80,230,255,0.9)';
      ctx.lineWidth = 0.07 + 0.06 * pl.hopFlash; // swells for a moment when ready
      ctx.beginPath();
      ctx.arc(x, y + 0.05, 0.66, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pl.hopReadiness);
      ctx.stroke();
    }

    // Contact shadow
    ctx.fillStyle = 'rgba(0,20,40,0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y + 0.14, r * (pl.airborne ? 0.7 : 0.95), r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y - 0.12 - lift);
    // Lean into the drift: body faces slightly past the velocity.
    const lean = pl.heading + pl.slip * 0.6;
    ctx.rotate(lean);
    if (pl.blink) ctx.globalAlpha = 0.35;
    drawSkin(ctx, pl.skin, r * skinScale(pl.skin), view.time, lean, { curl: pl.curl, roll: pl.roll, mood: pl.mood });
    ctx.restore();

    // Close over the rolling ball, higher over the ears of a standing friend.
    drawHalo(ctx, pl.halo, x, y - 0.12 - lift - (0.88 - 0.2 * pl.curl) * pl.scale, view.time, pl.scale);
    if (pl.cursed) this.drawCurseIcon(x, y - (pl.halo === 'halo-none' ? 1.05 : 1.35), view.time);

    if (view.debug) {
      ctx.strokeStyle = '#FF2E63';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.arc(x, y, HITBOX_R, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /** Purple reversed-steering badge floating over the skater. */
  private drawCurseIcon(x: number, y: number, t: number): void {
    const ctx = this.ctx;
    const bob = Math.sin(t * 6) * 0.05;
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.fillStyle = 'rgba(168,85,247,0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 0.05;
    ctx.lineCap = 'round';
    // Two opposing arrows.
    ctx.beginPath();
    ctx.moveTo(-0.16, -0.07);
    ctx.lineTo(0.16, -0.07);
    ctx.lineTo(0.08, -0.14);
    ctx.moveTo(0.16, 0.07);
    ctx.lineTo(-0.16, 0.07);
    ctx.lineTo(-0.08, 0.14);
    ctx.stroke();
    ctx.restore();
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
      const rush = view.player.action === 'RUSH';
      const level = rush ? (view.player.frost ?? 0) : view.player.hopReadiness;
      const ready = level >= 1;
      ctx.fillStyle = ready ? 'rgba(80,230,255,0.32)' : 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r - 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * level);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.round(b.r * (rush ? 0.36 : 0.42))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(view.player.action, b.x, b.y + 1);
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

export { shade };
