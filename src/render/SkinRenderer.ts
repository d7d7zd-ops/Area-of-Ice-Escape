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
