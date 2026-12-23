/**
 * How Fleas! looks: its colours and the fleas, drawn in code. Jean Ralphio and Obie themselves are
 * base's (`@tggame/base/client/pals`), as more than one game is about them.
 */
export { COATS, FACE_BOX, HEAD_AT, PAWS, PET_BOX, TAIL_AT, drawPet, face, petBody, petHead, petPaw, petTail } from '@tggame/base/client/pals';

type Ctx = CanvasRenderingContext2D;

export const INK = '#22242e';
export const PAPER = '#fff6e8';
export const SUN = '#ffd23f';
export const RUN = '#ff4a4a';
export const HOLD = '#ffd23f';
export const WET = '#5ec8ff';
export const LAWN = '#7cc46a';
export const LAWN_2 = '#74bb62';
export const BEYOND = '#3f7d3a';
export const FENCE = '#c98d55';
export const HOSE = '#2fa36b';

// ---------------------------------------------------------------- a flea

/** Room for a flea, in units of its radius. */
export const FLEA_BOX = { x0: -1.7, y0: -1.7, x1: 1.7, y1: 1.7 };

/** A round little bug in its player's colour. `sipping`: head down, eyes shut. */
export function flea(g: Ctx, r: number, color: string, sipping: boolean): void {
  g.lineCap = 'round';
  g.strokeStyle = INK;
  g.lineWidth = r * 0.24;
  for (const s of [-1, 1]) {
    for (const [x, y, x1, y1] of [[0.6, 0.3, 1.35, 0.75], [0.45, 0.7, 1.0, 1.4], [0.7, -0.05, 1.45, -0.05]]) {
      g.beginPath();
      g.moveTo(s * x * r, y * r);
      g.lineTo(s * x1 * r, y1 * r);
      g.stroke();
    }
    // feelers
    g.beginPath();
    g.moveTo(s * 0.3 * r, -0.8 * r);
    g.quadraticCurveTo(s * 0.4 * r, -1.3 * r, s * 0.8 * r, -1.45 * r);
    g.stroke();
  }
  g.beginPath();
  g.ellipse(0, 0, r * 0.98, r * 1.05, 0, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = 'rgba(34,36,46,.2)';
  g.fillRect(-r, r * 0.35, 2 * r, r * 0.2);
  g.fillRect(-r, r * 0.72, 2 * r, r * 0.2);
  const lit = g.createRadialGradient(-r * 0.4, -r * 0.5, 0, -r * 0.2, -r * 0.2, r * 1.4);
  lit.addColorStop(0, 'rgba(255,255,255,.65)');
  lit.addColorStop(0.4, 'rgba(255,255,255,0)');
  lit.addColorStop(1, 'rgba(34,36,46,.35)');
  g.fillStyle = lit;
  g.fillRect(-r * 1.1, -r * 1.1, r * 2.2, r * 2.2);
  g.restore();
  g.lineWidth = r * 0.24;
  g.stroke();
  for (const s of [-1, 1]) {
    g.beginPath();
    if (sipping) {
      g.arc(s * 0.38 * r, -0.2 * r, r * 0.24, 0.1 * Math.PI, 0.9 * Math.PI);
      g.lineWidth = r * 0.17;
      g.stroke();
      continue;
    }
    g.arc(s * 0.38 * r, -0.28 * r, r * 0.36, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.fill();
    g.lineWidth = r * 0.14;
    g.stroke();
    g.beginPath();
    g.arc(s * 0.32 * r, -0.2 * r, r * 0.16, 0, Math.PI * 2);
    g.fillStyle = INK;
    g.fill();
  }
}
