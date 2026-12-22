import type { SkinId } from '../config/cosmetics';

/** What the kitten's face shows. */
export type Mood = 'calm' | 'squint' | 'scared' | 'happy';

type P3 = readonly [number, number, number];

/** A friend with its own build. Sizes in units of k standing, of the ball radius when rolled up. */
interface Animal {
  /** Standing outline: ellipses [x, y, rx, ry]. */
  blobs: readonly (readonly [number, number, number, number])[];
  /** Standing eyes, mirrored: far apart and low is what makes them look dopey. */
  eye: { x: number; y: number; r: number };
  /** White eyeballs whose pupils drift apart (radius of the pupil relative to the eye). */
  goggle?: number;
  /** Half-closed lids of this colour. */
  lid?: string;
  /** Markings under the eyes. */
  front: (ctx: CanvasRenderingContext2D, k: number, t: number) => void;
  /** Hat etc., over everything. */
  hat?: (ctx: CanvasRenderingContext2D, k: number, t: number) => void;
  ballEyes: readonly [P3, P3];
  ballEyeSize: number;
  /** Things sticking out of the ball: ears, eye bumps, an orange. `col` defaults to the fur. */
  knobs?: readonly { dir: P3; size: number; col?: string; hat?: boolean }[];
  /** Eyes sit on the first two knobs (frog) and stay round while they turn. */
  eyesOnKnobs?: boolean;
  /** Wide mouth drawn across the ball in this colour. */
  grin?: string;
  /** Bumpy outline of this many tufts. */
  wool?: number;
}

/** Coat and outfit of one skin. Cats share one build; the friends bring their own. */
interface Look {
  fur: string;
  rim: string;
  inner: string;
  eye: string;
  animal?: Animal;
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
  // Ghost Cat: spent its nine lives and stayed for the skating.
  'ghost-cat': {
    fur: '#E3EDFF', rim: '#6573E8', inner: '#B9A8FF', eye: '#372C8C',
    marks: [[[0, 0.34, 0.94], 0.13, '#372C8C'], [[0, 0.75, -0.66], 0.42, '#C3D2FF'], [[0.4, 0.3, -0.86], 0.3, '#C3D2FF'], [[-0.4, 0.2, -0.9], 0.3, '#C3D2FF']],
    back: (ctx, k, t) => aura(ctx, 0, 0.02 * k, 0.95 * k, t),
    wear: (ctx, k, t) => {
      // The body ends in a waving hem.
      for (const [pad, col] of [[0.045, '#6573E8'], [0, '#E3EDFF']] as const) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo((-0.3 - pad) * k, 0.26 * k);
        for (let i = 0; i < 4; i++) {
          const x = -0.3 - pad + (i + 0.5) * ((0.6 + pad * 2) / 4);
          const low = 0.6 + pad * 1.6 + Math.sin(t * 5 + i * 1.6) * 0.05;
          ctx.quadraticCurveTo(x * k, low * k, (-0.3 - pad + (i + 1) * ((0.6 + pad * 2) / 4)) * k, 0.4 * k);
        }
        ctx.lineTo((0.3 + pad) * k, 0.26 * k);
        ctx.fill();
      }
      oval(ctx, 0, 0.15 * k, 0.05 * k, 0.065 * k, '#372C8C');
      wisps(ctx, 0.66 * k, k, t);
    },
    shell: (ctx, r, t) => {
      aura(ctx, 0, 0, r * 1.7, t);
      wisps(ctx, r * 1.35, r * 2.1, t);
    },
  },
  // Seal pup: a loaf with shiny eyes, whiskers and a tongue that never quite goes back in.
  seal: {
    fur: '#9FB8D2', rim: '#24405F', inner: '#FF9EB6', eye: '#16202F',
    marks: [[[0, 0.42, 0.91], 0.5, '#F4F9FF'], [[0, 0.24, 0.97], 0.12, '#24304A'], [[0.03, 0.62, 0.78], 0.13, '#FF8FA8'], [[0.3, -0.75, -0.55], 0.17, '#7E9ABB'], [[-0.45, -0.5, -0.74], 0.22, '#7E9ABB'], [[0.2, 0.1, -0.97], 0.26, '#7E9ABB'], [[-0.3, -0.9, 0.2], 0.1, '#7E9ABB']],
    animal: {
      blobs: [[0, 0.3, 0.42, 0.24], [0, -0.02, 0.5, 0.42], [-0.5, 0.42, 0.16, 0.08], [0.5, 0.42, 0.16, 0.08]],
      eye: { x: 0.27, y: -0.02, r: 0.105 },
      front: (ctx, k) => {
        for (const [x, y, r] of [[-0.2, -0.32, 0.05], [0.05, -0.36, 0.04], [0.24, -0.29, 0.055]] as const) oval(ctx, x * k, y * k, r * k, r * 0.8 * k, '#7E9ABB');
        oval(ctx, 0, 0.36 * k, 0.24 * k, 0.13 * k, '#F4F9FF');
        oval(ctx, 0.02 * k, 0.24 * k, 0.05 * k, 0.07 * k, '#FF8FA8');
        for (const sg of [-1, 1]) oval(ctx, sg * 0.085 * k, 0.14 * k, 0.12 * k, 0.095 * k, '#F4F9FF');
        oval(ctx, 0, 0.07 * k, 0.06 * k, 0.04 * k, '#24304A');
        strokes(ctx, k, '#24405F', 0.018, [[0.18, 0.12, 0.4, 0.08], [0.18, 0.17, 0.4, 0.19], [-0.18, 0.12, -0.4, 0.08], [-0.18, 0.17, -0.4, 0.19]]);
      },
      ballEyes: [[-0.62, 0, 0.78], [0.62, 0, 0.78]],
      ballEyeSize: 0.25,
    },
  },
  // Capybara: nothing bothers it. It took its orange along from the hot spring.
  capybara: {
    fur: '#A8744A', rim: '#4A2A16', inner: '#D99A78', eye: '#2A1710',
    marks: [[[0, 0.42, 0.91], 0.52, '#8A5A38'], [[-0.14, 0.22, 0.96], 0.08, '#3A2014'], [[0.14, 0.22, 0.96], 0.08, '#3A2014'], [[0, 0.62, 0.78], 0.1, '#3A2014'], [[0, 0.1, -0.99], 0.4, '#96643E']],
    animal: {
      blobs: [[0, 0.32, 0.36, 0.22], [0, -0.06, 0.45, 0.38], [0, 0.1, 0.4, 0.28], [-0.36, -0.38, 0.12, 0.11], [0.36, -0.38, 0.12, 0.11]],
      eye: { x: 0.31, y: -0.12, r: 0.09 },
      lid: '#8A5A38',
      front: (ctx, k) => {
        for (const sg of [-1, 1]) oval(ctx, sg * 0.36 * k, -0.38 * k, 0.06 * k, 0.055 * k, '#D99A78');
        oval(ctx, 0, 0.13 * k, 0.27 * k, 0.2 * k, '#8A5A38');
        for (const sg of [-1, 1]) oval(ctx, sg * 0.09 * k, 0.05 * k, 0.035 * k, 0.045 * k, '#3A2014');
        strokes(ctx, k, '#3A2014', 0.028, [[0, 0.14, 0, 0.22], [-0.09, 0.24, 0, 0.22], [0, 0.22, 0.09, 0.24]]);
      },
      hat: (ctx, k, t) => {
        const w = Math.sin(t * 2.2) * 0.02 * k;
        oval(ctx, w, -0.53 * k, 0.2 * k, 0.185 * k, '#7A3A08');
        oval(ctx, w, -0.53 * k, 0.165 * k, 0.15 * k, '#FF9A2E');
        oval(ctx, w - 0.05 * k, -0.58 * k, 0.045 * k, 0.03 * k, '#FFD08A');
        poly(ctx, k, [0, -0.67, 0.16, -0.78, 0.13, -0.65], '#4E9A36');
      },
      ballEyes: [[-0.64, -0.2, 0.74], [0.64, -0.2, 0.74]],
      ballEyeSize: 0.21,
      knobs: [{ dir: [-0.72, -0.66, 0.1], size: 0.27 }, { dir: [0.72, -0.66, 0.1], size: 0.27 }, { dir: [0, -1, 0.05], size: 0.34, col: '#FF9A2E', hat: true }],
    },
  },
  // Frog: one eye on the track, the other one somewhere else.
  frog: {
    fur: '#6DB33F', rim: '#1C4218', inner: '#FF9EB6', eye: '#1B2A12',
    marks: [[[0, 0.84, 0.54], 0.5, '#F2F7C8'], [[0.24, 0.44, 0.86], 0.13, '#FF8FA8'], [[-0.08, -0.04, 1], 0.035, '#1C4218'], [[0.08, -0.04, 1], 0.035, '#1C4218'], [[0.3, -0.3, -0.9], 0.26, '#549A2E'], [[-0.4, 0.25, -0.88], 0.2, '#549A2E']],
    animal: {
      blobs: [[0, 0.32, 0.38, 0.21], [0, 0.03, 0.52, 0.35], [-0.27, -0.32, 0.19, 0.18], [0.27, -0.32, 0.19, 0.18], [-0.4, 0.45, 0.17, 0.07], [0.4, 0.45, 0.17, 0.07]],
      eye: { x: 0.27, y: -0.33, r: 0.14 },
      goggle: 0.48,
      front: (ctx, k) => {
        oval(ctx, 0, 0.35 * k, 0.25 * k, 0.14 * k, '#F2F7C8');
        // A long flat smile with the tip of a tongue.
        oval(ctx, 0.14 * k, 0.17 * k, 0.05 * k, 0.065 * k, '#FF8FA8');
        ctx.strokeStyle = '#1C4218';
        ctx.lineWidth = 0.032 * k;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-0.3 * k, 0.08 * k);
        ctx.quadraticCurveTo(0, 0.18 * k, 0.3 * k, 0.08 * k);
        ctx.stroke();
        for (const sg of [-1, 1]) oval(ctx, sg * 0.05 * k, -0.04 * k, 0.014 * k, 0.018 * k, '#1C4218');
      },
      hat: (ctx, k, t) => {
        ctx.save();
        ctx.translate(0, -0.35 * k);
        ctx.rotate(Math.sin(t * 2.6) * 0.12);
        strokes(ctx, k, '#2F7A4A', 0.03, [[0, 0.06, 0, -0.14]]);
        poly(ctx, k, [0, -0.12, 0.09, -0.27, 0.24, -0.25, 0.15, -0.12], '#3FA35C');
        poly(ctx, k, [0, -0.12, -0.08, -0.22, -0.2, -0.2, -0.13, -0.1], '#57BE74');
        ctx.restore();
      },
      eyesOnKnobs: true,
      grin: '#1C4218',
      ballEyes: [[-0.5, -0.66, 0.56], [0.5, -0.66, 0.56]],
      ballEyeSize: 0.27,
      knobs: [{ dir: [-0.56, -0.8, 0.22], size: 0.38 }, { dir: [0.56, -0.8, 0.22], size: 0.38 }],
    },
  },
  // Sheep: a cloud that fell asleep and forgot to stay up.
  sheep: {
    fur: '#FFF6EC', rim: '#6A5398', inner: '#FF9EB6', eye: '#FFFFFF',
    marks: [[[0, 0.18, 0.98], 0.66, '#6B4A63'], [[0, 0.55, 0.83], 0.12, '#FF8FA8'], [[0, 0.32, 0.95], 0.09, '#3A2438'], [[0, -0.55, 0.83], 0.34, '#FFF6EC'], [[-0.34, -0.42, 0.84], 0.22, '#FFF6EC'], [[0.34, -0.42, 0.84], 0.22, '#FFF6EC'], [[0.3, 0.1, -0.95], 0.2, '#F3DDE8'], [[-0.4, -0.4, -0.82], 0.18, '#F3DDE8']],
    animal: {
      blobs: [[0, 0.3, 0.36, 0.22], ...Array.from({ length: 11 }, (_, i): [number, number, number, number] => [Math.cos((i / 11) * 6.283) * 0.38, -0.05 + Math.sin((i / 11) * 6.283) * 0.31, 0.155, 0.15])],
      eye: { x: 0.18, y: -0.01, r: 0.085 },
      goggle: 0.55,
      lid: '#543850',
      front: (ctx, k) => {
        oval(ctx, 0, -0.05 * k, 0.4 * k, 0.34 * k, '#FFF6EC');
        for (const sg of [-1, 1]) {
          ctx.save();
          ctx.translate(sg * 0.4 * k, 0.03 * k);
          ctx.rotate(sg * 0.45);
          oval(ctx, 0, 0, 0.17 * k, 0.085 * k, '#6B4A63');
          oval(ctx, sg * 0.01 * k, 0.01 * k, 0.1 * k, 0.04 * k, '#C98AA6');
          ctx.restore();
        }
        oval(ctx, 0, 0.06 * k, 0.29 * k, 0.27 * k, '#6B4A63');
        oval(ctx, 0.03 * k, 0.26 * k, 0.045 * k, 0.065 * k, '#FF8FA8');
        for (const sg of [-1, 1]) oval(ctx, sg * 0.04 * k, 0.13 * k, 0.018 * k, 0.022 * k, '#3A2438');
        strokes(ctx, k, '#3A2438', 0.024, [[-0.07, 0.2, 0, 0.22], [0, 0.22, 0.07, 0.2]]);
        // Woolly fringe.
        for (const [x, y, r] of [[-0.16, -0.22, 0.12], [0.16, -0.22, 0.12], [0, -0.25, 0.15]] as const) oval(ctx, x * k, y * k, r * k, r * 0.85 * k, '#FFF6EC');
      },
      ballEyes: [[-0.38, 0, 0.92], [0.38, 0, 0.92]],
      ballEyeSize: 0.2,
      knobs: [{ dir: [-0.98, 0.1, 0.2], size: 0.24, col: '#6B4A63' }, { dir: [0.98, 0.1, 0.2], size: 0.24, col: '#6B4A63' }],
      wool: 11,
    },
  },
};

function strokes(ctx: CanvasRenderingContext2D, k: number, col: string, w: number, lines: readonly (readonly [number, number, number, number])[]): void {
  ctx.strokeStyle = col;
  ctx.lineWidth = w * k;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [a, b, c, d] of lines) {
    ctx.moveTo(a * k, b * k);
    ctx.lineTo(c * k, d * k);
  }
  ctx.stroke();
}

/** Pale light around a ghost. */
function aura(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number): void {
  const g = ctx.createRadialGradient(x, y, r * 0.35, x, y, r);
  g.addColorStop(0, `rgba(140,160,255,${0.42 + 0.12 * Math.sin(t * 3)})`);
  g.addColorStop(1, 'rgba(140,160,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** Three little spirit flames circling at distance r. */
function wisps(ctx: CanvasRenderingContext2D, r: number, k: number, t: number): void {
  for (let i = 0; i < 3; i++) {
    const a = t * 1.8 + (i * Math.PI * 2) / 3;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r * 0.75;
    for (const [s, col] of [[1, '#5B7BFF'], [0.55, '#E6FBFF']] as const) {
      const w = 0.07 * k * s;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x - w, y);
      ctx.quadraticCurveTo(x - w, y - w * 1.4, x + Math.sin(t * 9 + i) * w * 0.5, y - w * 2.8);
      ctx.quadraticCurveTo(x + w, y - w * 1.4, x + w, y);
      ctx.arc(x, y, w, 0, Math.PI);
      ctx.fill();
    }
  }
}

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
    if (look.animal) drawFriend(ctx, look, look.animal, k, t, heading, mood);
    else drawKitten(ctx, look, k, t, heading, mood);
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

/** Standing friend: outlined blobs, markings, then a dopey face. */
const drawFriend = (ctx: CanvasRenderingContext2D, look: Look, a: Animal, k: number, t: number, heading: number, mood: Mood): void => {
  if (mood === 'happy') {
    const st = Math.sin(Math.min(1, (t * 0.9) % 2) * Math.PI) * 0.14;
    ctx.scale(1 - st * 0.5, 1 + st);
  }
  // Slow, sleepy breathing instead of the kitten's bounce.
  const br = Math.sin(t * 2.6) * 0.02;
  ctx.scale(1 + br, 1 - br);
  for (const [pad, col] of [[0.045 * k, look.rim], [0, look.fur]] as const) for (const [x, y, rx, ry] of a.blobs) oval(ctx, x * k, y * k, rx * k + pad, ry * k + pad, col);
  a.front(ctx, k, t);
  const { x, y, r } = a.eye;
  for (const sg of [-1, 1]) if (!a.goggle) oval(ctx, sg * (x + 0.06) * k, (y + 0.15) * k, 0.07 * k, 0.04 * k, 'rgba(255,120,160,0.5)');
  const gx = Math.cos(heading) * 0.02;
  const gy = Math.sin(heading) * 0.015;
  const blink = t % 4.6 < 0.22;
  for (const sg of [-1, 1]) {
    const ex = sg * x * k;
    const ey = y * k;
    if (blink || mood === 'happy') {
      ctx.strokeStyle = look.eye;
      ctx.lineWidth = 0.035 * k;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ex, ey + 0.03 * k, r * 0.85 * k, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      continue;
    }
    if (a.goggle) {
      oval(ctx, ex, ey, r * k, r * k, '#FFFFFF');
      oval(ctx, ex + (sg * r * 0.3 + gx) * k, ey + (sg * r * 0.12 + gy) * k, r * a.goggle * k, r * a.goggle * k, '#15151D');
    } else {
      oval(ctx, ex + gx * k, ey + gy * k, r * k, r * 1.05 * k, look.eye);
      oval(ctx, ex + (gx - r * 0.32) * k, ey + (gy - r * 0.35) * k, r * 0.34 * k, r * 0.34 * k, '#FFFFFF');
    }
    if (a.lid) {
      ctx.fillStyle = a.lid;
      ctx.beginPath();
      ctx.arc(ex + (a.goggle ? 0 : gx * k), ey + (a.goggle ? 0 : gy * k), r * 1.12 * k, Math.PI, Math.PI * 2);
      ctx.fill();
    }
  }
  a.hat?.(ctx, k, t);
};

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** The kitten's key features as directions on a unit sphere (x right, y down, z to the viewer). */
const BALL = {
  eyes: [[-0.41, -0.06, 0.91], [0.41, -0.06, 0.91]] as P3[],
  glints: [[-0.48, -0.19, 0.86], [0.32, -0.19, 0.93]] as P3[],
  nose: [0, 0.28, 0.96] as P3,
  ears: [[-0.56, -0.8, 0.2], [0.56, -0.8, 0.2]] as P3[],
};

/** A direction on the sphere moved a little across its surface. */
const nudge = ([x, y, z]: P3, dx: number, dy: number): P3 => {
  const l = Math.hypot(x + dx, y + dy, z);
  return [(x + dx) / l, (y + dy) / l, z / l];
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
  const pet = look.animal;
  const eyes: readonly P3[] = pet?.ballEyes ?? BALL.eyes;
  const eyeSize = pet?.ballEyeSize ?? 0.34;
  const ears = pet ? [] : BALL.ears.map(turn);
  const knobs = (pet?.knobs ?? []).map((n) => ({ ...n, at: turn(n.dir) }));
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
    for (const n of knobs) if (!n.hat || n.at[2] < 0) oval(ctx, n.at[0] * r, n.at[1] * r, n.size * r + pad, n.size * r + pad, pad ? col : (n.col ?? col));
    for (let i = 0; i < (pet?.wool ?? 0); i++) {
      const a = (i / pet!.wool!) * Math.PI * 2 + roll * 0.4;
      oval(ctx, Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86, 0.29 * r + pad, 0.29 * r + pad, col);
    }
    ctx.fillStyle = col;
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
  if (pet?.grin) {
    ctx.strokeStyle = pet.grin;
    ctx.lineWidth = 0.075 * r;
    ctx.lineCap = 'round';
    ctx.beginPath();
    let pen = false;
    for (let i = -6; i <= 6; i++) {
      const a = i * 0.1;
      const [x, y, z] = turn(nudge([Math.sin(a), 0.36 - 0.16 * (i / 6) ** 2, Math.cos(a)], 0, 0));
      if (z > 0.05) ctx[pen ? 'lineTo' : 'moveTo'](x * r, y * r);
      pen = z > 0.05;
    }
    ctx.stroke();
  }
  if (asleep) {
    ctx.strokeStyle = look.eye;
    ctx.lineWidth = 0.09 * r;
    ctx.lineCap = 'round';
    for (const q of eyes) {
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
    eyes.forEach((q, i) => {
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
  } else if (pet?.eyesOnKnobs) {
    knobs.slice(0, 2).forEach((n, i) => {
      const [x, y, z] = n.at;
      if (z < -0.15) return;
      const sg = i ? 1 : -1;
      const q = n.size * r * (mood === 'scared' ? 0.86 : 0.74);
      oval(ctx, x * r, y * r, q, q, '#FFFFFF');
      const pupil = q * (mood === 'scared' ? 0.28 : (pet.goggle ?? 0.5));
      oval(ctx, x * r + sg * q * 0.28, y * r + sg * q * 0.14, pupil, pupil, '#15151D');
    });
  } else if (mood === 'scared') {
    // Wide white eyes with tiny pupils.
    for (const q of eyes) patch(q, pet ? eyeSize + 0.08 : 0.42, look.fur === '#F3F8FF' ? '#BFE2FF' : '#FFFFFF');
    for (const q of eyes) patch(q, pet ? 0.1 : 0.13, '#15151D');
  } else if (pet) {
    eyes.forEach((q, i) => {
      const sg = i ? 1 : -1;
      patch(q, eyeSize, pet.goggle ? '#FFFFFF' : look.eye);
      if (pet.goggle) patch(nudge(q, sg * 0.09, sg * 0.03), eyeSize * pet.goggle, '#15151D');
      else patch(nudge(q, -0.07, -0.08), eyeSize * 0.34, '#FFFFFF');
      if (pet.lid) patch(nudge(q, 0, -eyeSize * 1.3), eyeSize * 1.1, pet.lid);
    });
  } else {
    for (const q of eyes) patch(q, eyeSize, look.eye);
    for (const q of BALL.glints) patch(q, 0.11, '#FFFFFF');
  }
  if (!pet) patch(BALL.nose, 0.06, PINK);
  // An orange balances on the near side of the ball too.
  for (const n of knobs) {
    if (!n.hat || n.at[2] < 0) continue;
    oval(ctx, n.at[0] * r, n.at[1] * r, n.size * r + 0.03 * k, n.size * r + 0.03 * k, RIM);
    oval(ctx, n.at[0] * r, n.at[1] * r, n.size * r, n.size * r, n.col ?? FUR);
  }
  ctx.restore();
};
