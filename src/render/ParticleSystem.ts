/**
 * Pooled particles. Particles live in world space with a fake height axis (z) so shards can
 * arc up and fall back onto the ice in the 2.5D view.
 */
export type ParticleShape = 'shard' | 'dot' | 'spark' | 'after';

export interface Particle {
  active: boolean;
  shape: ParticleShape;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  rot: number;
  vrot: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

const makeParticle = (): Particle => ({
  active: false,
  shape: 'dot',
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  gravity: 0,
  drag: 0,
  rot: 0,
  vrot: 0,
  size: 0.1,
  life: 0,
  maxLife: 1,
  color: '#fff',
});

export class ParticleSystem {
  private readonly pool: Particle[];
  private cursor = 0;

  constructor(capacity = 600) {
    this.pool = Array.from({ length: capacity }, makeParticle);
  }

  /** Grab a particle slot (recycles the oldest when full). */
  spawn(): Particle {
    for (let i = 0; i < this.pool.length; i++) {
      const idx = (this.cursor + i) % this.pool.length;
      const p = this.pool[idx]!;
      if (!p.active) {
        this.cursor = (idx + 1) % this.pool.length;
        p.active = true;
        return p;
      }
    }
    const p = this.pool[this.cursor]!;
    this.cursor = (this.cursor + 1) % this.pool.length;
    p.active = true;
    return p;
  }

  /** Low-poly ice shards exploding with gravity (death). */
  burstShards(x: number, y: number, colors: string[], count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.spawn();
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 4.5;
      p.shape = 'shard';
      p.x = x;
      p.y = y;
      p.z = 0.1 + Math.random() * 0.2;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp;
      p.vz = 2.5 + Math.random() * 4;
      p.gravity = 16;
      p.drag = 1.6;
      p.rot = Math.random() * Math.PI * 2;
      p.vrot = (Math.random() * 2 - 1) * 14;
      p.size = 0.09 + Math.random() * 0.13;
      p.life = p.maxLife = 0.7 + Math.random() * 0.5;
      p.color = colors[i % colors.length]!;
    }
  }

  /** Small ice chips sprayed sideways while carving. */
  chips(x: number, y: number, dirX: number, dirY: number, color: string): void {
    const p = this.spawn();
    p.shape = 'spark';
    p.x = x;
    p.y = y;
    p.z = 0.02;
    const sp = 1 + Math.random() * 2;
    p.vx = dirX * sp + (Math.random() - 0.5);
    p.vy = dirY * sp + (Math.random() - 0.5);
    p.vz = 1 + Math.random() * 1.5;
    p.gravity = 10;
    p.drag = 3;
    p.rot = 0;
    p.vrot = 0;
    p.size = 0.04 + Math.random() * 0.04;
    p.life = p.maxLife = 0.25 + Math.random() * 0.2;
    p.color = color;
  }

  /** Soft puff (spawn / hop afterimage dust). */
  puff(x: number, y: number, count: number, color: string, speed = 1.5): void {
    for (let i = 0; i < count; i++) {
      const p = this.spawn();
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      p.shape = 'dot';
      p.x = x;
      p.y = y;
      p.z = 0;
      p.vx = Math.cos(a) * speed;
      p.vy = Math.sin(a) * speed;
      p.vz = 0;
      p.gravity = 0;
      p.drag = 4;
      p.rot = 0;
      p.vrot = 0;
      p.size = 0.08 + Math.random() * 0.06;
      p.life = p.maxLife = 0.35 + Math.random() * 0.15;
      p.color = color;
    }
  }

  /** Afterimages along a blink path. */
  afterimages(from: { x: number; y: number }, to: { x: number; y: number }, heading: number, color: string, n = 4): void {
    for (let i = 0; i < n; i++) {
      const k = i / n;
      const p = this.spawn();
      p.shape = 'after';
      p.x = from.x + (to.x - from.x) * k;
      p.y = from.y + (to.y - from.y) * k;
      p.z = 0;
      p.vx = p.vy = p.vz = 0;
      p.gravity = 0;
      p.drag = 0;
      p.rot = heading;
      p.vrot = 0;
      p.size = 0.62;
      p.life = p.maxLife = 0.12 + k * 0.18;
      p.color = color;
    }
  }

  update(dt: number): void {
    for (const p of this.pool) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vz -= p.gravity * dt;
      p.z += p.vz * dt;
      if (p.z < 0) {
        p.z = 0;
        p.vz = -p.vz * 0.3;
        p.vx *= 0.6;
        p.vy *= 0.6;
        p.vrot *= 0.5;
      }
      p.rot += p.vrot * dt;
    }
  }

  clear(): void {
    for (const p of this.pool) p.active = false;
  }

  forEach(fn: (p: Particle) => void): void {
    for (const p of this.pool) if (p.active) fn(p);
  }
}
