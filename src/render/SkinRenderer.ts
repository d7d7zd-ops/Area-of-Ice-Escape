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
export const drawSkin = (ctx: CanvasRenderingContext2D, id: SkinId, s: number, t: number, heading = 0): void => {
  switch (id) {
    case 'black-cat':
      drawCat(ctx, s, t, heading);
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

/**
 * Midnight Cat (the hero), a chibi black kitten. Unlike the other skins it always faces the
 * camera: the canvas arrives rotated to the heading, so it is turned back upright and the
 * heading only drives the gaze, the tail and a slight lean. Big round head, huge sparkly eyes,
 * blush, a tiny "ω" mouth, white socks and a red collar with a golden bell.
 */
const drawCat = (ctx: CanvasRenderingContext2D, size: number, t: number, heading: number): void => {
  const k = size * 1.22;
  const fx = Math.cos(heading);
  const fy = Math.sin(heading);
  ctx.save();
  ctx.rotate(-heading); // upright
  ctx.rotate(Math.max(-0.22, Math.min(0.22, fx * 0.16))); // lean into the slide
  const bob = Math.sin(t * 12) * 0.02 * k;
  ctx.translate(0, bob);

  const fur = '#1C1B26';
  const rim = 'rgba(190,230,255,0.95)';
  const pink = '#FF9EB6';

  // --- tail, trailing opposite the slide, with a curl ---
  const sway = Math.sin(t * 6) * 0.12;
  const tx = -fx >= 0 ? 1 : -1;
  const tail = (w: number, col: string): void => {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tx * 0.22 * k, 0.36 * k);
    ctx.bezierCurveTo(tx * 0.62 * k, (0.42 + sway) * k, tx * 0.72 * k, (0.02 + sway) * k, tx * 0.56 * k, (-0.1 + sway) * k);
    ctx.stroke();
  };
  tail(0.17 * k, rim);
  tail(0.11 * k, fur);

  // --- silhouette (body, head, ears) with a rim-light outline ---
  const shape = (pad: number): void => {
    ctx.beginPath();
    ctx.ellipse(0, 0.3 * k, 0.32 * k + pad, 0.24 * k + pad, 0, 0, Math.PI * 2);
    ctx.moveTo(0.52 * k + pad, -0.04 * k);
    ctx.ellipse(0, -0.04 * k, 0.52 * k + pad, 0.45 * k + pad, 0, 0, Math.PI * 2);
    for (const sg of [-1, 1]) {
      ctx.moveTo(sg * 0.16 * k, -0.4 * k);
      ctx.quadraticCurveTo(sg * (0.36 * k + pad), -(0.82 * k + pad), sg * (0.48 * k + pad * 0.5), -0.24 * k);
      ctx.closePath();
    }
  };
  ctx.fillStyle = rim;
  shape(0.045 * k);
  ctx.fill();
  ctx.fillStyle = fur;
  shape(0);
  ctx.fill();

  // Inner ears
  ctx.fillStyle = pink;
  for (const sg of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sg * 0.22 * k, -0.4 * k);
    ctx.quadraticCurveTo(sg * 0.36 * k, -0.68 * k, sg * 0.42 * k, -0.34 * k);
    ctx.closePath();
    ctx.fill();
  }

  // Soft top-of-head sheen
  ctx.fillStyle = 'rgba(200,220,255,0.14)';
  ctx.beginPath();
  ctx.ellipse(-0.12 * k, -0.3 * k, 0.22 * k, 0.08 * k, -0.3, 0, Math.PI * 2);
  ctx.fill();

  // White socks
  ctx.fillStyle = '#F4F7FF';
  for (const sg of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(sg * 0.15 * k, 0.5 * k, 0.1 * k, 0.065 * k, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Collar + golden bell
  ctx.strokeStyle = '#E8314A';
  ctx.lineWidth = 0.07 * k;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.24 * k, 0.33 * k);
  ctx.quadraticCurveTo(0, 0.43 * k, 0.24 * k, 0.33 * k);
  ctx.stroke();
  ctx.fillStyle = '#FFD23F';
  ctx.beginPath();
  ctx.arc(0, 0.45 * k, 0.065 * k, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#B8860B';
  ctx.fillRect(-0.04 * k, 0.455 * k, 0.08 * k, 0.012 * k);

  // Blush
  ctx.fillStyle = 'rgba(255,120,160,0.55)';
  for (const sg of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(sg * 0.33 * k, 0.12 * k, 0.09 * k, 0.05 * k, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyes: huge and sparkly; pupils look where we slide; blink every few seconds.
  const blink = t % 3.4 < 0.12;
  const gx = fx * 0.04 * k;
  const gy = fy * 0.03 * k;
  for (const sg of [-1, 1]) {
    const ex = sg * 0.2 * k;
    const ey = -0.04 * k;
    if (blink) {
      ctx.strokeStyle = '#FFE36E';
      ctx.lineWidth = 0.035 * k;
      ctx.beginPath();
      ctx.arc(ex, ey + 0.03 * k, 0.1 * k, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = '#FFE36E';
    ctx.beginPath();
    ctx.arc(ex, ey, 0.155 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#100F18';
    ctx.beginPath();
    ctx.ellipse(ex + gx, ey + gy, 0.115 * k, 0.125 * k, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex + gx - 0.045 * k, ey + gy - 0.05 * k, 0.045 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + gx + 0.04 * k, ey + gy + 0.045 * k, 0.02 * k, 0, Math.PI * 2);
    ctx.fill();
  }

  // Nose + "ω" mouth
  ctx.fillStyle = pink;
  ctx.beginPath();
  ctx.moveTo(-0.035 * k, 0.085 * k);
  ctx.lineTo(0.035 * k, 0.085 * k);
  ctx.lineTo(0, 0.12 * k);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#F4F7FF';
  ctx.lineWidth = 0.022 * k;
  ctx.beginPath();
  ctx.arc(-0.04 * k, 0.13 * k, 0.04 * k, 0.1 * Math.PI, 0.9 * Math.PI);
  ctx.arc(0.04 * k, 0.13 * k, 0.04 * k, 0.1 * Math.PI, 0.9 * Math.PI);
  ctx.stroke();

  // Whiskers
  ctx.strokeStyle = 'rgba(230,240,255,0.7)';
  ctx.lineWidth = 0.014 * k;
  for (const sg of [-1, 1]) {
    for (const dy of [-0.02, 0.04]) {
      ctx.beginPath();
      ctx.moveTo(sg * 0.38 * k, (0.08 + dy) * k);
      ctx.lineTo(sg * 0.6 * k, (0.04 + dy * 2) * k);
      ctx.stroke();
    }
  }
  ctx.restore();
};
