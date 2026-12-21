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
 * roughly ±s/2. `t` is time in seconds for idle animation.
 */
export const drawSkin = (ctx: CanvasRenderingContext2D, id: SkinId, s: number, t: number): void => {
  switch (id) {
    case 'black-cat':
      drawCat(ctx, s, t);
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
 * Midnight Cat (the hero), seen from above: black fur with a cool rim light so it reads on dark
 * skies, a red scarf whose tail streams behind, glowing yellow-green eyes and a swaying tail.
 */
const drawCat = (ctx: CanvasRenderingContext2D, size: number, t: number): void => {
  const s = size * 1.18; // a touch larger than the cube so the silhouette reads at speed
  const rim = '#9FDcff';
  const fur = '#15151D';
  const sway = Math.sin(t * 7) * 0.22;
  // --- tail (behind) ---
  const tail = (w: number, col: string): void => {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.42, 0);
    ctx.quadraticCurveTo(-s * 0.85, s * (0.05 + sway), -s * 0.98, s * (0.32 + sway * 1.4));
    ctx.stroke();
  };
  tail(s * 0.2, rim);
  tail(s * 0.13, fur);
  // --- scarf end streaming back ---
  const flap = Math.sin(t * 11) * 0.06;
  ctx.fillStyle = '#C21F38';
  ctx.beginPath();
  ctx.moveTo(s * 0.1, -s * 0.2);
  ctx.quadraticCurveTo(-s * 0.25, -s * (0.42 + flap), -s * 0.55, -s * (0.36 - flap));
  ctx.lineTo(-s * 0.5, -s * (0.24 - flap));
  ctx.quadraticCurveTo(-s * 0.2, -s * 0.26, s * 0.06, -s * 0.08);
  ctx.closePath();
  ctx.fill();
  // --- body + head silhouettes with rim light ---
  const silhouette = (pad: number): void => {
    ctx.beginPath();
    ctx.ellipse(-s * 0.08, 0, s * 0.42 + pad, s * 0.33 + pad, 0, 0, Math.PI * 2);
    ctx.moveTo(s * 0.3 + s * 0.29 + pad, 0);
    ctx.arc(s * 0.3, 0, s * 0.29 + pad, 0, Math.PI * 2);
    // ears
    for (const sg of [-1, 1]) {
      ctx.moveTo(s * 0.2, sg * (s * 0.14));
      ctx.lineTo(s * 0.36 + pad, sg * (s * 0.42 + pad));
      ctx.lineTo(s * 0.46, sg * (s * 0.16));
      ctx.closePath();
    }
  };
  ctx.fillStyle = rim;
  silhouette(s * 0.04);
  ctx.fill();
  ctx.fillStyle = fur;
  silhouette(0);
  ctx.fill();
  // Inner ears
  ctx.fillStyle = '#5A2A3A';
  for (const sg of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 0.26, sg * (s * 0.17));
    ctx.lineTo(s * 0.35, sg * (s * 0.34));
    ctx.lineTo(s * 0.41, sg * (s * 0.18));
    ctx.closePath();
    ctx.fill();
  }
  // Back sheen
  ctx.fillStyle = 'rgba(160,200,255,0.16)';
  ctx.beginPath();
  ctx.ellipse(-s * 0.14, -s * 0.1, s * 0.22, s * 0.09, -0.2, 0, Math.PI * 2);
  ctx.fill();
  // Scarf band around the neck
  ctx.strokeStyle = '#E8314A';
  ctx.lineWidth = s * 0.09;
  ctx.beginPath();
  ctx.moveTo(s * 0.08, -s * 0.26);
  ctx.quadraticCurveTo(s * 0.14, 0, s * 0.08, s * 0.26);
  ctx.stroke();
  // Eyes: glowing almonds with slit pupils
  for (const sg of [-1, 1]) {
    ctx.fillStyle = '#D7FF4F';
    ctx.beginPath();
    ctx.ellipse(s * 0.42, sg * s * 0.11, s * 0.07, s * 0.05, sg * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0A0A0F';
    ctx.beginPath();
    ctx.ellipse(s * 0.44, sg * s * 0.11, s * 0.018, s * 0.045, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Nose + whiskers
  ctx.fillStyle = '#FF8FA3';
  ctx.beginPath();
  ctx.moveTo(s * 0.6, 0);
  ctx.lineTo(s * 0.55, -s * 0.035);
  ctx.lineTo(s * 0.55, s * 0.035);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(220,235,255,0.75)';
  ctx.lineWidth = s * 0.018;
  for (const sg of [-1, 1]) {
    for (const k of [0, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 0.52, sg * s * (0.06 + k * 0.03));
      ctx.lineTo(s * 0.74, sg * s * (0.16 + k * 0.1));
      ctx.stroke();
    }
  }
};
