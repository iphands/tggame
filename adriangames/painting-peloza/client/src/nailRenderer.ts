/** Canvas-only rendering for selectable nail beds. Shared geometry stays DOM-free. */
import {
  lengthScale, nailMatrix, nailPath, nailPoint,
  type LengthId, type NailGeometry, type ShapeId,
} from '../../shared/src/nails';
import type { Nail } from '../../shared/src/surfaces';
import type { Op } from '../../shared/src/ops';
import { TIP_PROFILE } from '../../shared/src/tipProfile';

/** Trace a nail in plate coordinates, using the same path for art and clip. */
export function traceNailPath(
  ctx: CanvasRenderingContext2D,
  geometry: NailGeometry,
  shape: ShapeId,
  length: LengthId,
): void {
  ctx.beginPath();
  for (const command of nailPath(geometry, shape, length)) {
    switch (command.kind) {
      case 'move': {
        const [x, y] = nailPoint(geometry, command.x, command.y);
        ctx.moveTo(x, y);
        break;
      }
      case 'line': {
        const [x, y] = nailPoint(geometry, command.x, command.y);
        ctx.lineTo(x, y);
        break;
      }
      case 'curve': {
        const [c1x, c1y] = nailPoint(geometry, command.c1x, command.c1y);
        const [c2x, c2y] = nailPoint(geometry, command.c2x, command.c2y);
        const [x, y] = nailPoint(geometry, command.x, command.y);
        ctx.bezierCurveTo(c1x, c1y, c2x, c2y, x, y);
        break;
      }
      case 'close': ctx.closePath(); break;
    }
  }
}

/** The exact clip path for one nail: traced original outline, or the chosen vector shape. */
export function nailClipPath(nail: Nail, shape: ShapeId, length: LengthId, original: boolean): Path2D {
  if (original) return new Path2D(nail.contour);
  const path = new Path2D();
  const g = nail.geometry;
  for (const command of nailPath(g, shape, length)) {
    switch (command.kind) {
      case 'move': {
        const [x, y] = nailPoint(g, command.x, command.y);
        path.moveTo(x, y);
        break;
      }
      case 'line': {
        const [x, y] = nailPoint(g, command.x, command.y);
        path.lineTo(x, y);
        break;
      }
      case 'curve': {
        const [c1x, c1y] = nailPoint(g, command.c1x, command.c1y);
        const [c2x, c2y] = nailPoint(g, command.c2x, command.c2y);
        const [x, y] = nailPoint(g, command.x, command.y);
        path.bezierCurveTo(c1x, c1y, c2x, c2y, x, y);
        break;
      }
      case 'close': path.closePath(); break;
    }
  }
  return path;
}

/**
 * Fill the exact lighter-tip profile from the base picture, in nail-local
 * coordinates. The smile line is a slight quadratic curve, tilted to follow
 * the artwork's pale tip rather than a straight band.
 */
export function drawFrenchTip(
  ctx: CanvasRenderingContext2D,
  nail: Nail,
  length: LengthId,
): void {
  const w = nail.geometry.width;
  const h = nail.geometry.length * lengthScale(length);
  const smile = (u: number): number =>
    (TIP_PROFILE.a + TIP_PROFILE.b * u + TIP_PROFILE.c * u * u) * h;
  ctx.save();
  ctx.transform(...nailMatrix(nail.geometry));
  ctx.beginPath();
  // Run slightly past the nail walls: the exact nail clip trims the ends.
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const u = -0.6 + (1.2 * i) / steps;
    const x = u * w, y = smile(u);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.lineTo(w * 0.6, h + 4);
  ctx.lineTo(-w * 0.6, h + 4);
  ctx.closePath();
  ctx.fillStyle = TIP_PROFILE.colour;
  ctx.fill();
  ctx.restore();
}

/** The specular streak for the drawn (non-original) nail styles, in plate coordinates. */
export function drawVectorGloss(
  ctx: CanvasRenderingContext2D,
  nail: Nail,
  shape: ShapeId,
  length: LengthId,
): void {
  const g = nail.geometry;
  const h = g.length * lengthScale(length);
  ctx.save();
  ctx.clip(nailClipPath(nail, shape, length, false));
  ctx.transform(...nailMatrix(g));
  ctx.beginPath();
  ctx.moveTo(-g.width * 0.18, h * 0.18);
  ctx.lineTo(-g.width * 0.18, h * 0.62);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = Math.max(2, g.width * 0.09);
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

interface CoverBox { x: number; y: number; w: number; h: number }

function coverBox(nail: Nail, plateW: number, plateH: number): CoverBox {
  const pad = 20;
  const x = Math.max(0, Math.floor(nail.bbox[0] - pad));
  const y = Math.max(0, Math.floor(nail.bbox[1] - pad));
  const right = Math.min(plateW, Math.ceil(nail.bbox[2] + pad));
  const bottom = Math.min(plateH, Math.ceil(nail.bbox[3] + pad));
  return { x, y, w: right - x, h: bottom - y };
}

/**
 * Remove the old nail and its outline without painting a flat skin-coloured
 * patch over the approved picture. A small diffusion fill interpolates the
 * skin around the dilated original mask; only that mask is drawn back over the
 * base, so the rest of the hand remains pixel-for-pixel unchanged.
 */
export function drawNailCover(
  ctx: CanvasRenderingContext2D,
  nail: Nail,
  maskImage: HTMLImageElement,
  plateImage: CanvasImageSource,
  plateW: number,
  plateH: number,
): void {
  const box = coverBox(nail, plateW, plateH);
  const source = document.createElement('canvas');
  source.width = box.w;
  source.height = box.h;
  const sctx = source.getContext('2d')!;
  sctx.drawImage(plateImage, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);

  const mask = document.createElement('canvas');
  mask.width = box.w;
  mask.height = box.h;
  const mctx = mask.getContext('2d')!;
  const offsets: [number, number][] = [[0, 0]];
  // The source mask stops at the nail bed; include its dark outline too.
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    offsets.push([Math.round(Math.cos(a) * 5), Math.round(Math.sin(a) * 5)]);
  }
  for (const [dx, dy] of offsets) {
    mctx.drawImage(maskImage, box.x, box.y, box.w, box.h, dx, dy, box.w, box.h);
  }
  // Also erase the exact traced contour and its outline, so switching away from
  // the original style never leaves a pale nail fringe on the skin.
  mctx.save();
  mctx.translate(-box.x, -box.y);
  mctx.fillStyle = '#ffffff';
  mctx.strokeStyle = '#ffffff';
  mctx.lineWidth = 8;
  mctx.fill(new Path2D(nail.contour));
  mctx.stroke(new Path2D(nail.contour));
  mctx.restore();

  const image = sctx.getImageData(0, 0, box.w, box.h);
  const maskData = mctx.getImageData(0, 0, box.w, box.h).data;
  const count = box.w * box.h;
  const hole = new Uint8Array(count);
  for (let i = 0; i < count; i++) hole[i] = maskData[i * 4 + 3] > 0 ? 1 : 0;

  // Start with the average colour of the skin touching the hole. Diffusion
  // then carries those boundary colours through the old nail, following the
  // illustration's existing light and shade instead of replacing them.
  const initial = [0, 0, 0];
  let initialCount = 0;
  for (let y = 0; y < box.h; y++) {
    for (let x = 0; x < box.w; x++) {
      const i = y * box.w + x;
      if (!hole[i]) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= box.w || ny >= box.h) continue;
          const n = ny * box.w + nx;
          if (hole[n]) continue;
          const p = n * 4;
          initial[0] += image.data[p];
          initial[1] += image.data[p + 1];
          initial[2] += image.data[p + 2];
          initialCount++;
        }
      }
    }
  }
  if (initialCount === 0) {
    for (let i = 0; i < count; i++) {
      if (hole[i]) continue;
      initial[0] += image.data[i * 4];
      initial[1] += image.data[i * 4 + 1];
      initial[2] += image.data[i * 4 + 2];
      initialCount++;
    }
  }
  const fallback = initialCount > 0
    ? initial.map((v) => v / initialCount)
    : [245, 190, 145];
  let current = new Uint8ClampedArray(image.data);
  let next = new Uint8ClampedArray(image.data);
  for (let i = 0; i < count; i++) {
    if (!hole[i]) continue;
    const p = i * 4;
    current[p] = fallback[0];
    current[p + 1] = fallback[1];
    current[p + 2] = fallback[2];
    current[p + 3] = 255;
  }

  // Jacobi diffusion: known skin pixels stay fixed and hole pixels average
  // their neighbours. The boxes are small, so this is cheaper than an asset
  //-generation step and works for either hand without any network access.
  for (let pass = 0; pass < 72; pass++) {
    next.set(current);
    for (let y = 0; y < box.h; y++) {
      for (let x = 0; x < box.w; x++) {
        const i = y * box.w + x;
        if (!hole[i]) continue;
        let r = 0, g = 0, b = 0, n = 0;
        if (x > 0) { const p = (i - 1) * 4; r += current[p]; g += current[p + 1]; b += current[p + 2]; n++; }
        if (x + 1 < box.w) { const p = (i + 1) * 4; r += current[p]; g += current[p + 1]; b += current[p + 2]; n++; }
        if (y > 0) { const p = (i - box.w) * 4; r += current[p]; g += current[p + 1]; b += current[p + 2]; n++; }
        if (y + 1 < box.h) { const p = (i + box.w) * 4; r += current[p]; g += current[p + 1]; b += current[p + 2]; n++; }
        const p = i * 4;
        next[p] = r / n;
        next[p + 1] = g / n;
        next[p + 2] = b / n;
        next[p + 3] = 255;
      }
    }
    [current, next] = [next, current];
  }
  image.data.set(current);
  for (let i = 0; i < count; i++) image.data[i * 4 + 3] = hole[i] ? maskData[i * 4 + 3] : 0;
  sctx.putImageData(image, 0, 0);
  ctx.drawImage(source, box.x, box.y, box.w, box.h);
}

function nailGradient(
  ctx: CanvasRenderingContext2D,
  geometry: NailGeometry,
  length: LengthId,
): CanvasGradient {
  const h = geometry.length * lengthScale(length);
  const [x0, y0] = nailPoint(geometry, 0, 0);
  const [x1, y1] = nailPoint(geometry, 0, h);
  const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
  gradient.addColorStop(0, geometry.nailShade);
  gradient.addColorStop(0.55, geometry.nail);
  gradient.addColorStop(0.82, geometry.nail);
  gradient.addColorStop(1, '#fff1dc');
  return gradient;
}

/** Draw the visible nail with one outline; the shine lives in the gloss layer above paint. */
export function drawVectorNail(
  ctx: CanvasRenderingContext2D,
  nail: Nail,
  shape: ShapeId,
  length: LengthId,
): void {
  const g = nail.geometry;

  ctx.save();
  traceNailPath(ctx, g, shape, length);
  ctx.fillStyle = nailGradient(ctx, g, length);
  ctx.fill();
  ctx.strokeStyle = '#6b3f2a';
  ctx.lineWidth = 1.8;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

/** Draw a stencil in local nail coordinates, already transformed by the caller. */
export function drawStencilPattern(
  ctx: CanvasRenderingContext2D,
  op: Extract<Op, { kind: 'stencil' }>,
  geometry: NailGeometry,
  length: LengthId,
): void {
  const w = geometry.width;
  const h = geometry.length * lengthScale(length);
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
