/** What is drawn on a nail in code: the French tip and the stencils. Everything else is painted art. */
import { nailMatrix, type NailGeometry } from '../../shared/src/nails';
import type { NailArt } from '../../shared/src/nailArt';
import type { Op } from '../../shared/src/ops';
import { TIP_PROFILE } from '../../shared/src/tipProfile';

/**
 * Fill the free edge beyond the smile line of the artwork, so the tip follows the
 * curve that was painted on that very nail. The caller clips to the nail's outline.
 */
export function drawFrenchTip(ctx: CanvasRenderingContext2D, geometry: NailGeometry, art: NailArt): void {
  const w = geometry.width;
  const [a, b, c] = art.smile;
  ctx.save();
  ctx.transform(...nailMatrix(geometry));
  ctx.beginPath();
  // Run slightly past the nail walls: the exact nail clip trims the ends.
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const x = (-0.6 + (1.2 * i) / steps) * w;
    const y = a + b * x + c * x * x;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.lineTo(w * 0.9, art.tip + 6);
  ctx.lineTo(-w * 0.9, art.tip + 6);
  ctx.closePath();
  ctx.fillStyle = TIP_PROFILE.colour;
  ctx.fill();
  ctx.restore();
}

/** Draw a stencil in local nail coordinates, already transformed by the caller. */
export function drawStencilPattern(
  ctx: CanvasRenderingContext2D,
  op: Extract<Op, { kind: 'stencil' }>,
  width: number,
  tip: number,
): void {
  const w = width;
  const h = tip;
  const s = Math.min(w, h);
  ctx.save();
  ctx.fillStyle = op.colour;
  ctx.strokeStyle = op.colour;
  switch (op.stencil) {
    case 'french':
      // Local +y is the tip, including for the diagonal thumb and mirrored hand.
      ctx.fillRect(-w / 2 - 2, h * 0.68, w + 4, h * 0.32 + 4);
      break;
    case 'dots': {
      const gap = Math.max(8, s / 3);
      const r = gap * 0.24;
      for (let y = gap / 2; y < h + gap; y += gap) {
        for (let x = -w / 2 + gap / 2; x < w / 2 + gap; x += gap) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'stripes': {
      ctx.lineWidth = Math.max(4, s * 0.14);
      const gap = Math.max(8, s / 3);
      for (let d = -h; d < w + h; d += gap) {
        ctx.beginPath();
        ctx.moveTo(-w / 2 + d, -2);
        ctx.lineTo(-w / 2 + d - h, h + 2);
        ctx.stroke();
      }
      break;
    }
    case 'butterfly': {
      const k = s / 48;
      ctx.translate(0, h / 2);
      ctx.scale(k, k);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(side * 13, -8, 12, 9, side * -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(side * 12, 9, 10, 8, side * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.ellipse(0, 0, 4, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'heart': {
      const k = s / 48;
      ctx.translate(0, h / 2);
      ctx.scale(k, k);
      ctx.beginPath();
      ctx.moveTo(0, 20);
      ctx.bezierCurveTo(-26, -2, -16, -22, 0, -10);
      ctx.bezierCurveTo(16, -22, 26, -2, 0, 20);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'star': {
      const k = s / 48;
      ctx.translate(0, h / 2);
      ctx.scale(k, k);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 24 : 10.5;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const x = r * Math.cos(a), y = r * Math.sin(a);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}
