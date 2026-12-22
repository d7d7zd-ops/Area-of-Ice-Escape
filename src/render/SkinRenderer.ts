import type { SkinId } from '../config/cosmetics';

const rr = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

/**
 * Procedural character skins, drawn in local space where +x faces forward and the body spans
 * roughly ±s/2. `t` is time in seconds for idle animation. `heading` is the rotation already
 * applied to the canvas (the cat uses it to stay upright).
 */
export const drawSkin = (
  ctx: CanvasRenderingContext2D,
  id: SkinId,
  s: number,
  t: number,
  heading = 0,
  pose: SkinPose = { curl: 0, roll: 0 },
): void => {
  switch (id) {
    case 'black-cat':
      drawCat(ctx, s, t, heading, pose);
      break;
    case 'penguin': {
      ctx.fillStyle = '#1B2238';
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.55, s * 0.47, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F7FBFF';
      ctx.beginPath();
      ctx.ellipse(s * 0.12, 0, s * 0.36, s * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FF9F1C';
      ctx.beginPath();
      ctx.moveTo(s * 0.5, -s * 0.09);
      ctx.lineTo(s * 0.74, 0);
      ctx.lineTo(s * 0.5, s * 0.09);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0B1020';
      ctx.beginPath();
      ctx.arc(s * 0.32, -s * 0.17, s * 0.06, 0, Math.PI * 2);
      ctx.arc(s * 0.32, s * 0.17, s * 0.06, 0, Math.PI * 2);
      ctx.fill();
      // Flippers
      ctx.fillStyle = '#2A3456';
      const flap = Math.sin(t * 10) * 0.1;
      ctx.beginPath();
      ctx.ellipse(-s * 0.05, -s * 0.5, s * 0.22, s * 0.08, -0.4 + flap, 0, Math.PI * 2);
      ctx.ellipse(-s * 0.05, s * 0.5, s * 0.22, s * 0.08, 0.4 - flap, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'cyber-skater': {
      rr(ctx, -s / 2, -s / 2, s, s, s * 0.18);
      ctx.fillStyle = '#141428';
      ctx.fill();
      ctx.shadowColor = '#00F0FF';
      ctx.shadowBlur = 10;
      ctx.strokeStyle = '#00F0FF';
      ctx.lineWidth = s * 0.07;
      ctx.stroke();
      ctx.fillStyle = '#00F0FF';
      rr(ctx, s * 0.12, -s * 0.34, s * 0.2, s * 0.68, s * 0.08);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#FF2E9A';
      ctx.fillRect(-s * 0.38, -s * 0.05, s * 0.36, s * 0.1);
      break;
    }
    case 'lava-core': {
      const pulse = 0.6 + 0.4 * Math.sin(t * 5);
      ctx.fillStyle = '#3A0D0D';
      ctx.beginPath();
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const r = s * (0.5 + ((i * 7919) % 5) * 0.015);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.shadowColor = '#FF6B00';
      ctx.shadowBlur = 8 * pulse;
      ctx.strokeStyle = `rgba(255,${120 + 60 * pulse},0,1)`;
      ctx.lineWidth = s * 0.06;
      ctx.beginPath();
      ctx.moveTo(-s * 0.3, -s * 0.2);
      ctx.lineTo(0, 0);
      ctx.lineTo(s * 0.25, -s * 0.3);
      ctx.moveTo(0, 0);
      ctx.lineTo(-s * 0.05, s * 0.35);
      ctx.moveTo(0, 0);
      ctx.lineTo(s * 0.35, s * 0.1);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#FFE08A';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.09, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'golden-crown': {
      rr(ctx, -s / 2, -s / 2, s, s, s * 0.22);
      const g = ctx.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2);
      g.addColorStop(0, '#FFF3A0');
      g.addColorStop(0.5, '#FFD400');
      g.addColorStop(1, '#C48A00');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = '#8A5A00';
      ctx.lineWidth = s * 0.05;
      ctx.stroke();
      // Crown points (toward the back) + gem.
      ctx.fillStyle = '#FFE45C';
      ctx.beginPath();
      ctx.moveTo(-s * 0.35, -s * 0.3);
      for (let i = 0; i < 3; i++) {
        const y = -s * 0.3 + i * s * 0.3;
        ctx.lineTo(-s * 0.7, y + s * 0.15);
        ctx.lineTo(-s * 0.35, y + s * 0.3);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#E0115F';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3A2A00';
      ctx.beginPath();
      ctx.arc(s * 0.26, -s * 0.16, s * 0.06, 0, Math.PI * 2);
      ctx.arc(s * 0.26, s * 0.16, s * 0.06, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'phantom-prism': {
      const hue = (t * 60) % 360;
      ctx.globalAlpha *= 0.85;
      ctx.beginPath();
      ctx.moveTo(s * 0.62, 0);
      ctx.lineTo(-s * 0.45, -s * 0.52);
      ctx.lineTo(-s * 0.45, s * 0.52);
      ctx.closePath();
      const g = ctx.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2);
      g.addColorStop(0, `hsl(${hue},90%,80%)`);
      g.addColorStop(0.5, '#C9B6FF');
      g.addColorStop(1, `hsl(${(hue + 120) % 360},90%,75%)`);
      ctx.fillStyle = g;
      ctx.shadowColor = '#7A5CFF';
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = s * 0.05;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s * 0.62, 0);
      ctx.lineTo(-s * 0.1, 0);
      ctx.stroke();
      ctx.globalAlpha /= 0.85;
      break;
    }
    default: {
      // Frost Cube
      rr(ctx, -s / 2, -s / 2, s, s, s * 0.25);
      const g = ctx.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(1, '#BDEFFF');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = s * 0.07;
      ctx.strokeStyle = '#1E6B8C';
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      rr(ctx, -s * 0.34, -s * 0.34, s * 0.3, s * 0.18, s * 0.08);
      ctx.fill();
      ctx.fillStyle = '#0B1D3A';
      ctx.beginPath();
      ctx.arc(s * 0.22, -s * 0.17, s * 0.09, 0, Math.PI * 2);
      ctx.arc(s * 0.22, s * 0.17, s * 0.09, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(s * 0.25, -s * 0.19, s * 0.03, 0, Math.PI * 2);
      ctx.arc(s * 0.25, s * 0.15, s * 0.03, 0, Math.PI * 2);
      ctx.fill();
    }
  }
};

/** How large each skin is drawn relative to the player's radius (the kitten gets extra room). */
export const skinScale = (id: SkinId): number => (id === 'black-cat' ? 1.85 : 1.55);

/** Extra pose info for skins that animate with movement (the cat). */
export interface SkinPose {
  /** 0 = standing kitten, 1 = curled into a ball. */
  curl: number;
  /** Forward roll of the ball along its heading (radians); 0 = face to the viewer. */
  roll: number;
}

/**
 * Midnight Cat (the hero): a simple chibi black kitten that stays upright facing the camera
 * when standing on snow, and curls into a rolling ball while it slides on ice.
 */
const drawCat = (ctx: CanvasRenderingContext2D, size: number, t: number, heading: number, pose: SkinPose): void => {
  const k = size * 1.2;
  ctx.save();
  ctx.rotate(-heading); // upright, screen-aligned
  const c = pose.curl;
  if (c < 0.5) {
    const sc = 1 - c * 0.7;
    ctx.scale(sc, sc);
    drawKitten(ctx, k, t, heading);
  } else {
    const sc = 0.65 + (c - 0.5) * 0.7;
    ctx.scale(sc, sc);
    drawCatBall(ctx, k, pose.roll, heading);
  }
  ctx.restore();
};

const FUR = '#1C1B26';
const RIM = 'rgba(190,230,255,0.95)';
const PINK = '#FF9EB6';

/** Standing kitten: round head, two ears, big eyes, blush, a little tail. Nothing else. */
const drawKitten = (ctx: CanvasRenderingContext2D, k: number, t: number, heading: number): void => {
  const fx = Math.cos(heading);
  const fy = Math.sin(heading);
  ctx.translate(0, Math.sin(t * 5) * 0.015 * k);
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
  const shape = (pad: number): void => {
    ctx.beginPath();
    ctx.ellipse(0, 0.3 * k, 0.3 * k + pad, 0.22 * k + pad, 0, 0, Math.PI * 2);
    ctx.moveTo(0.5 * k + pad, -0.04 * k);
    ctx.ellipse(0, -0.04 * k, 0.5 * k + pad, 0.43 * k + pad, 0, 0, Math.PI * 2);
    for (const sg of [-1, 1]) {
      ctx.moveTo(sg * 0.14 * k, -0.38 * k);
      ctx.quadraticCurveTo(sg * (0.34 * k + pad), -(0.8 * k + pad), sg * (0.46 * k + pad * 0.5), -0.22 * k);
      ctx.closePath();
    }
  };
  ctx.fillStyle = RIM;
  shape(0.045 * k);
  ctx.fill();
  ctx.fillStyle = FUR;
  shape(0);
  ctx.fill();
  // Inner ears
  ctx.fillStyle = PINK;
  for (const sg of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sg * 0.2 * k, -0.38 * k);
    ctx.quadraticCurveTo(sg * 0.34 * k, -0.64 * k, sg * 0.4 * k, -0.32 * k);
    ctx.closePath();
    ctx.fill();
  }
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
    if (blink) {
      ctx.strokeStyle = '#FFE36E';
      ctx.lineWidth = 0.035 * k;
      ctx.beginPath();
      ctx.arc(ex, ey + 0.03 * k, 0.09 * k, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = '#FFE36E';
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

type P3 = readonly [number, number, number];

/** Markings painted on the ball, as directions on a unit sphere (x right, y down, z to the viewer). */
const BALL = {
  bellyFur: [0, 0.9, 0.42] as P3,
  eyes: [[-0.36, -0.08, 0.93], [0.36, -0.08, 0.93]] as P3[],
  glints: [[-0.42, -0.2, 0.88], [0.3, -0.2, 0.93]] as P3[],
  cheeks: [[-0.6, 0.22, 0.77], [0.6, 0.22, 0.77]] as P3[],
  nose: [0, 0.16, 0.99] as P3,
  paws: [[-0.34, 0.8, 0.5], [0.34, 0.8, 0.5], [-0.36, 0.78, -0.5], [0.36, 0.78, -0.5]] as P3[],
  ears: [-1, 1].map((sg) => ({
    base: [[sg * 0.2, -0.93, 0.3], [sg * 0.8, -0.55, 0.22]] as [P3, P3],
    tip: [sg * 0.82, -1.3, 0.12] as P3,
  })),
  /** Tail from the rump over the back; the last points are the pale tip. */
  tail: Array.from({ length: 13 }, (_, i): P3 => {
    const a = 1.05 - (i / 12) * 2.3;
    const x = 0.34 * Math.sin((i / 12) * Math.PI);
    const c = Math.sqrt(1 - x * x);
    return [x, Math.sin(a) * c, -Math.cos(a) * c];
  }),
};

/** Camera tilt the ball is seen under: 0 = straight down, PI/2 = from the side. */
const BALL_TILT = 0.85;

/**
 * Curled-up ball, rolled for real: face, paws and tail are painted on a sphere that turns about
 * the axis across the direction of travel, so the face tips forward, disappears underneath and
 * comes back over the top. At every full turn the kitten looks straight out, right way up.
 */
const drawCatBall = (ctx: CanvasRenderingContext2D, k: number, roll: number, heading: number): void => {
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
  const ear = (e: (typeof BALL.ears)[number], front: boolean): void => {
    const tip = turn(e.tip);
    if (tip[2] > 0 !== front) return;
    const a = turn(e.base[0]);
    const b = turn(e.base[1]);
    const tri = (f: number): void => {
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      ctx.beginPath();
      ctx.moveTo((mx + (a[0] - mx) * f) * r, (my + (a[1] - my) * f) * r);
      ctx.lineTo((mx + (tip[0] - mx) * f) * r, (my + (tip[1] - my) * f) * r);
      ctx.lineTo((mx + (b[0] - mx) * f) * r, (my + (b[1] - my) * f) * r);
      ctx.closePath();
    };
    ctx.lineJoin = 'round';
    tri(1);
    ctx.strokeStyle = RIM;
    ctx.lineWidth = 0.1 * k;
    ctx.stroke();
    ctx.fillStyle = FUR;
    ctx.fill();
    if (front) {
      tri(0.6);
      ctx.fillStyle = PINK;
      ctx.fill();
    }
  };

  ctx.save();
  // A little bounce, once per turn.
  ctx.translate(0, 0.06 * k - Math.abs(Math.sin(roll / 2)) * 0.07 * k);
  for (const e of BALL.ears) ear(e, false);
  ctx.fillStyle = RIM;
  ctx.beginPath();
  ctx.arc(0, 0, r + 0.05 * k, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = FUR;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.clip();
  patch(BALL.bellyFur, 0.62, '#4B4866');
  for (const q of BALL.paws) {
    patch(q, 0.2, '#F4F1FF');
    patch(q, 0.1, PINK);
  }
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.17 * k;
  for (let i = 1; i < BALL.tail.length; i++) {
    const a = turn(BALL.tail[i - 1]!);
    const b = turn(BALL.tail[i]!);
    if (a[2] <= 0 || b[2] <= 0) continue;
    ctx.strokeStyle = i > 9 ? '#F4F1FF' : '#6C688F';
    ctx.beginPath();
    ctx.moveTo(a[0] * r, a[1] * r);
    ctx.lineTo(b[0] * r, b[1] * r);
    ctx.stroke();
  }
  for (const q of BALL.cheeks) patch(q, 0.14, 'rgba(255,120,160,0.55)');
  for (const q of BALL.eyes) patch(q, 0.25, '#FFE36E');
  for (const q of BALL.glints) patch(q, 0.08, '#FFFFFF');
  patch(BALL.nose, 0.07, PINK);
  ctx.restore();
  for (const e of BALL.ears) ear(e, true);
  // Fixed glossy highlight (does not spin) sells the sphere.
  ctx.fillStyle = 'rgba(210,230,255,0.22)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.45, -r * 0.55, r * 0.28, r * 0.13, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
};
