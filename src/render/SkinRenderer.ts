import type { SkinId } from '../config/cosmetics';

/** What the kitten's face shows. */
export type Mood = 'calm' | 'squint' | 'scared' | 'happy';

type P3 = readonly [number, number, number];

/** Coat and outfit of one skin. Every skin is the same kitten, so they all share its poses. */
interface Look {
  fur: string;
  rim: string;
  inner: string;
  eye: string;
  /** Round fur markings on the ball: direction on the unit sphere, angular radius, colour. */
  marks?: readonly (readonly [P3, number, string])[];
  /** Extras behind / over the standing kitten (x right, y down, unit = kitten size k). */
  back?: (ctx: CanvasRenderingContext2D, k: number, t: number) => void;
  wear?: (ctx: CanvasRenderingContext2D, k: number, t: number) => void;
  /** Extras around the ball (radius r) that do not roll with it. */
  shell?: (ctx: CanvasRenderingContext2D, r: number, t: number) => void;
}

const poly = (ctx: CanvasRenderingContext2D, k: number, pts: readonly number[], col: string): void => {
  ctx.fillStyle = col;
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i]! * k, pts[i + 1]! * k);
  ctx.closePath();
  ctx.fill();
};
const oval = (ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, col: string): void => {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
};
const RIM = 'rgba(190,230,255,0.95)';
/** A band of marks around the ball's waist. */
const belt = (col: string, y: number, n = 14, ang = 0.24): [P3, number, string][] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const q = Math.sqrt(1 - y * y);
    return [[Math.cos(a) * q, y, Math.sin(a) * q], ang, col];
  });

const LOOKS: Record<SkinId, Look> = {
  'black-cat': { fur: '#1C1B26', rim: RIM, inner: '#FF9EB6', eye: '#FFE36E' },
  // Scarf Cat: snow-white with a knitted red scarf.
  'frost-cube': {
    fur: '#F3F8FF',
    rim: '#2F5F86',
    inner: '#FFB3C4',
    eye: '#2A7FC0',
    marks: belt('#E2384D', 0.62),
    wear: (ctx, k, t) => {
      const sway = Math.sin(t * 5) * 0.04;
      poly(ctx, k, [0.12, 0.34, 0.34, 0.34, 0.42 + sway, 0.62, 0.24 + sway, 0.64], '#B9243A');
      oval(ctx, 0, 0.33 * k, 0.36 * k, 0.1 * k, '#E2384D');
      oval(ctx, 0.2 * k, 0.35 * k, 0.09 * k, 0.09 * k, '#F0596B');
    },
  },
  // Penguin Cat: a hooded onesie with a little beak on top.
  penguin: {
    fur: '#2B3A66',
    rim: 'rgba(200,225,255,0.95)',
    inner: '#FF9F1C',
    eye: '#1B2238',
    marks: [[[0, 0.02, 1], 0.72, '#F7FBFF'], [[0, -0.62, 0.78], 0.16, '#FF9F1C']],
    wear: (ctx, k) => {
      oval(ctx, 0, 0.02 * k, 0.4 * k, 0.32 * k, '#F7FBFF');
      poly(ctx, k, [-0.09, -0.36, 0.09, -0.36, 0, -0.2], '#FF9F1C');
      oval(ctx, 0, 0.36 * k, 0.17 * k, 0.13 * k, '#F7FBFF');
    },
  },
  // Neon Cat: night-blue fur, glowing outline and a visor.
  'cyber-skater': {
    fur: '#141431',
    rim: '#00E5F5',
    inner: '#FF2E9A',
    eye: '#00F0FF',
    marks: [[[-0.62, 0.1, 0.78], 0.3, '#FF2E9A'], [[-0.3, 0.02, 0.95], 0.34, '#FF2E9A'], [[0, 0, 1], 0.34, '#FF2E9A'], [[0.3, 0.02, 0.95], 0.34, '#FF2E9A'], [[0.62, 0.1, 0.78], 0.3, '#FF2E9A']],
    wear: (ctx, k) => {
      ctx.fillStyle = '#FF2E9A';
      ctx.beginPath();
      ctx.roundRect(-0.42 * k, -0.2 * k, 0.84 * k, 0.32 * k, 0.12 * k);
      ctx.fill();
    },
  },
  // Ember Cat: charcoal with glowing lava stripes.
  'lava-core': {
    fur: '#4A1518',
    rim: '#FF9A3D',
    inner: '#FFC24D',
    eye: '#FFE08A',
    marks: [[[0, -0.86, 0.5], 0.2, '#FF7A1F'], [[-0.34, -0.82, 0.46], 0.14, '#FF7A1F'], [[0.34, -0.82, 0.46], 0.14, '#FF7A1F'], [[0, 0.2, -0.98], 0.34, '#FF7A1F'], [[0.7, 0.4, -0.6], 0.22, '#FFB347'], [[-0.7, 0.4, -0.6], 0.22, '#FFB347'], [[0, -0.7, -0.7], 0.22, '#FFB347']],
    wear: (ctx, k, t) => {
      const c = Math.sin(t * 5) > 0 ? '#FF8A2A' : '#FF7A1F';
      poly(ctx, k, [-0.05, -0.45, 0.05, -0.45, 0, -0.2], c);
      poly(ctx, k, [-0.2, -0.42, -0.12, -0.44, -0.12, -0.24], c);
      poly(ctx, k, [0.2, -0.42, 0.12, -0.44, 0.12, -0.24], c);
      poly(ctx, k, [-0.5, 0.0, -0.36, 0.05, -0.49, 0.1], c);
      poly(ctx, k, [0.5, 0.0, 0.36, 0.05, 0.49, 0.1], c);
    },
  },
  // Crown Cat: royal ginger with a crown.
  'golden-crown': {
    fur: '#F2A93B',
    rim: '#7A4300',
    inner: '#FFE0C2',
    eye: '#3A2A00',
    marks: [[[0, 0.42, 0.9], 0.34, '#FFF0D6'], [[0, 0.2, -0.98], 0.4, '#D9861F'], [[0, -0.98, 0.12], 0.34, '#FFE14D'], [[0, -0.98, 0.12], 0.14, '#E0115F']],
    wear: (ctx, k) => {
      oval(ctx, 0, 0.14 * k, 0.17 * k, 0.11 * k, '#FFF0D6');
      poly(ctx, k, [-0.24, -0.36, -0.29, -0.72, -0.12, -0.54, 0, -0.8, 0.12, -0.54, 0.29, -0.72, 0.24, -0.36], '#7A4300');
      poly(ctx, k, [-0.2, -0.4, -0.24, -0.63, -0.11, -0.48, 0, -0.71, 0.11, -0.48, 0.24, -0.63, 0.2, -0.4], '#FFE14D');
      oval(ctx, 0, -0.47 * k, 0.05 * k, 0.05 * k, '#E0115F');
    },
  },
  // Astro Cat: lilac fur in a bubble helmet.
  'phantom-prism': {
    fur: '#8E7BE0',
    rim: '#4B3A9C',
    inner: '#FFC6F2',
    eye: '#2B1C66',
    marks: belt('#F4F6FF', 0.7, 12, 0.26),
    wear: (ctx, k, t) => {
      oval(ctx, 0, 0.4 * k, 0.26 * k, 0.13 * k, '#F4F6FF');
      oval(ctx, 0.1 * k, 0.4 * k, 0.035 * k, 0.035 * k, Math.sin(t * 4) > 0 ? '#FF5C8A' : '#7DFFB0');
      helmet(ctx, 0, -0.12 * k, 0.68 * k);
    },
    shell: (ctx, r) => helmet(ctx, 0, 0, r * 1.42),
  },
};

function helmet(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.fillStyle = 'rgba(200,235,255,0.2)';
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = r * 0.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.78, -2.7, -2.05);
  ctx.stroke();
}

/**
 * Draw a skin in local space where +x faces forward and the body spans roughly ±s/2. `t` is time
 * in seconds for idle animation. `heading` is the rotation already applied to the canvas (the
 * kitten uses it to stay upright facing the camera on snow, and to roll along its way on ice).
 */
export const drawSkin = (ctx: CanvasRenderingContext2D, id: SkinId, s: number, t: number, heading = 0, pose: SkinPose = { curl: 0, roll: 0 }): void => {
  const look = LOOKS[id];
  const k = s * 1.2;
  const c = pose.curl;
  const mood = pose.mood ?? 'calm';
  ctx.save();
  ctx.rotate(-heading); // upright, screen-aligned
  if (c < 0.5) {
    const sc = 1 - c * 0.7;
    ctx.scale(sc, sc);
    drawKitten(ctx, look, k, t, heading, mood);
  } else {
    const sc = 0.65 + (c - 0.5) * 0.7;
    ctx.scale(sc, sc);
    drawCatBall(ctx, look, k, pose.roll, heading, mood, pose.asleep);
    look.shell?.(ctx, 0.46 * k, t);
  }
  ctx.restore();
};

/** How large a skin is drawn relative to the player's radius. */
export const skinScale = (_id: SkinId): number => 1.85;

/** Main colours of a skin (shatter particles). */
export const skinColors = (id: SkinId): string[] => {
  const l = LOOKS[id];
  return [l.fur, l.fur, l.marks?.[0]?.[2] ?? '#E8314A'];
};

/** Pose of the kitten. */
export interface SkinPose {
  /** 0 = standing kitten, 1 = curled into a ball. */
  curl: number;
  /** Forward roll of the ball along its heading (radians); 0 = face to the viewer. */
  roll: number;
  /** Eyes closed (story scenes; curled kitten only). */
  asleep?: boolean;
  mood?: Mood;
}

/** Standing kitten: round head, two ears, big eyes, blush, a little tail, plus the skin's outfit. */
const drawKitten = (ctx: CanvasRenderingContext2D, look: Look, k: number, t: number, heading: number, mood: Mood): void => {
  const { fur: FUR, rim: RIM, inner: PINK } = look;
  const fx = Math.cos(heading);
  const fy = Math.sin(heading);
  if (mood === 'happy') {
    // A long, proud stretch.
    const st = Math.sin(Math.min(1, (t * 0.9) % 2) * Math.PI) * 0.14;
    ctx.scale(1 - st * 0.5, 1 + st);
  }
  ctx.translate(0, Math.sin(t * 5) * 0.015 * k);
  look.back?.(ctx, k, t);
  // Tail
  const tx = fx > 0 ? -1 : 1;
  const sway = Math.sin(t * 5) * 0.1;
  for (const [w, col] of [[0.16, RIM], [0.1, FUR]] as const) {
    ctx.strokeStyle = col;
    ctx.lineWidth = w * k;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tx * 0.2 * k, 0.34 * k);
    ctx.quadraticCurveTo(tx * 0.62 * k, (0.36 + sway) * k, tx * 0.52 * k, (0.02 + sway) * k);
    ctx.stroke();
  }
  // Silhouette: body + head + ears, outlined
  const shape = (pad: number, col: string): void => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(0, 0.3 * k, 0.3 * k + pad, 0.22 * k + pad, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -0.04 * k, 0.5 * k + pad, 0.43 * k + pad, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const sg of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sg * 0.14 * k, -0.38 * k);
      ctx.quadraticCurveTo(sg * (0.34 * k + pad), -(0.8 * k + pad), sg * (0.46 * k + pad * 0.5), -0.22 * k);
      ctx.closePath();
      ctx.fill();
    }
  };
  shape(0.045 * k, RIM);
  shape(0, FUR);
  // Inner ears
  ctx.fillStyle = PINK;
  for (const sg of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sg * 0.2 * k, -0.38 * k);
    ctx.quadraticCurveTo(sg * 0.34 * k, -0.64 * k, sg * 0.4 * k, -0.32 * k);
    ctx.closePath();
    ctx.fill();
  }
  look.wear?.(ctx, k, t);
  // Blush
  ctx.fillStyle = 'rgba(255,120,160,0.5)';
  for (const sg of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(sg * 0.31 * k, 0.1 * k, 0.08 * k, 0.045 * k, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Eyes: big, simple, one highlight; they glance toward the slide; occasional blink.
  const blink = t % 3.4 < 0.12;
  const gx = fx * 0.035 * k;
  const gy = fy * 0.025 * k;
  for (const sg of [-1, 1]) {
    const ex = sg * 0.19 * k;
    const ey = -0.03 * k;
    if (blink || mood === 'happy') {
      ctx.strokeStyle = look.eye;
      ctx.lineWidth = 0.035 * k;
      ctx.beginPath();
      ctx.arc(ex, ey + 0.03 * k, 0.09 * k, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = look.eye;
    ctx.beginPath();
    ctx.ellipse(ex + gx, ey + gy, 0.12 * k, 0.135 * k, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex + gx - 0.04 * k, ey + gy - 0.05 * k, 0.04 * k, 0, Math.PI * 2);
    ctx.fill();
  }
  // Tiny nose
  ctx.fillStyle = PINK;
  ctx.beginPath();
  ctx.ellipse(0, 0.1 * k, 0.03 * k, 0.02 * k, 0, 0, Math.PI * 2);
  ctx.fill();
};

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** The kitten's key features as directions on a unit sphere (x right, y down, z to the viewer). */
const BALL = {
  eyes: [[-0.41, -0.06, 0.91], [0.41, -0.06, 0.91]] as P3[],
  glints: [[-0.48, -0.19, 0.86], [0.32, -0.19, 0.93]] as P3[],
  nose: [0, 0.28, 0.96] as P3,
  ears: [[-0.56, -0.8, 0.2], [0.56, -0.8, 0.2]] as P3[],
};

/** Camera tilt the ball is seen under: 0 = straight down, PI/2 = from the side. */
const BALL_TILT = 1.2;

/**
 * Curled-up ball, rolled for real: just the kitten's ears, eyes and nose on a sphere that turns about
 * the axis across the direction of travel, so the face tips forward, disappears underneath and
 * comes back over the top. At every full turn the kitten looks straight out, right way up.
 */
const drawCatBall = (ctx: CanvasRenderingContext2D, look: Look, k: number, roll: number, heading: number, mood: Mood, asleep = false): void => {
  const { fur: FUR, rim: RIM, inner: PINK } = look;
  const r = 0.46 * k;
  const hx = Math.cos(heading);
  const hy = Math.sin(heading);
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  // World up and the travel direction as this tilted camera sees them. Rolling turns up into travel.
  const up: P3 = [0, -Math.sin(BALL_TILT), Math.cos(BALL_TILT)];
  const go: P3 = [hx, hy * Math.cos(BALL_TILT), hy * Math.sin(BALL_TILT)];
  const turn = (p: P3): P3 => {
    const u = p[0] * up[0] + p[1] * up[1] + p[2] * up[2];
    const g = p[0] * go[0] + p[1] * go[1] + p[2] * go[2];
    const du = u * c - g * s - u;
    const dg = g * c + u * s - g;
    return [p[0] + du * up[0] + dg * go[0], p[1] + du * up[1] + dg * go[1], p[2] + du * up[2] + dg * go[2]];
  };
  /** A round marking of angular radius `ang`, foreshortened as it nears the rim. */
  const patch = (dir: P3, ang: number, col: string): void => {
    const [x, y, z] = turn(dir);
    if (z <= 0.02) return;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(x * r * Math.cos(ang), y * r * Math.cos(ang), r * Math.sin(ang) * z, r * Math.sin(ang), Math.atan2(y, x), 0, Math.PI * 2);
    ctx.fill();
  };
  const ears = BALL.ears.map(turn);
  /** A rounded ear from `from`·r outward: fixed width, so it never thins to a line as it turns. */
  const ear = (e: P3, from: number, width: number, length: number): void => {
    const flat = Math.hypot(e[0], e[1]) || 1e-6;
    const ux = e[0] / flat;
    const uy = e[1] / flat;
    const bx = e[0] * r * from;
    const by = e[1] * r * from;
    const len = flat * length;
    ctx.beginPath();
    ctx.moveTo(bx - uy * width, by + ux * width);
    ctx.quadraticCurveTo(bx + ux * len, by + uy * len, bx + uy * width, by - ux * width);
    ctx.closePath();
    ctx.fill();
  };
  const silhouette = (pad: number, col: string): void => {
    ctx.fillStyle = col;
    for (const e of ears) ear(e, 0.7, 0.44 * r + pad, 1.32 * r + pad * 2);
    ctx.beginPath();
    ctx.arc(0, 0, r + pad, 0, Math.PI * 2);
    ctx.fill();
  };

  ctx.save();
  ctx.translate(0, 0.06 * k);
  silhouette(0.045 * k, RIM);
  silhouette(0, FUR);
  // Pink inner ears show while the face side is toward us and the ear stands up from the ball.
  const facing = turn([0, 0, 1])[2];
  ctx.save();
  const alpha = ctx.globalAlpha;
  ctx.fillStyle = PINK;
  for (const e of ears) {
    ctx.globalAlpha = alpha * clamp01(facing * 2.5) * clamp01((Math.hypot(e[0], e[1]) - 0.6) * 4);
    ear(e, 0.86, 0.24 * r, 0.66 * r);
  }
  ctx.restore();
  for (const [dir, ang, col] of look.marks ?? []) patch(dir, ang, col);
  if (asleep) {
    ctx.strokeStyle = look.eye;
    ctx.lineWidth = 0.09 * r;
    ctx.lineCap = 'round';
    for (const q of BALL.eyes) {
      const [x, y] = turn(q);
      ctx.beginPath();
      ctx.arc(x * r, y * r - 0.08 * r, 0.24 * r, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
  } else if (mood === 'squint' || mood === 'happy') {
    // > < while carving hard, ^ ^ when pleased.
    ctx.strokeStyle = look.eye;
    ctx.lineWidth = 0.13 * r;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    BALL.eyes.forEach((q, i) => {
      const [x, y, z] = turn(q);
      if (z <= 0.15) return;
      const sg = i ? 1 : -1;
      const w = 0.2 * r * z;
      ctx.beginPath();
      if (mood === 'squint') {
        ctx.moveTo(x * r + sg * w, y * r - 0.17 * r);
        ctx.lineTo(x * r - sg * w, y * r);
        ctx.lineTo(x * r + sg * w, y * r + 0.17 * r);
      } else {
        ctx.arc(x * r, y * r + 0.08 * r, 0.22 * r * z, Math.PI * 1.15, Math.PI * 1.85);
      }
      ctx.stroke();
    });
  } else if (mood === 'scared') {
    // Wide white eyes with tiny pupils.
    for (const q of BALL.eyes) patch(q, 0.42, look.fur === '#F3F8FF' ? '#BFE2FF' : '#FFFFFF');
    for (const q of BALL.eyes) patch(q, 0.13, '#15151D');
  } else {
    for (const q of BALL.eyes) patch(q, 0.34, look.eye);
    for (const q of BALL.glints) patch(q, 0.11, '#FFFFFF');
  }
  patch(BALL.nose, 0.06, PINK);
  ctx.restore();
};
