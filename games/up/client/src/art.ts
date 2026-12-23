/** Plain shapes, for now: a cat you can follow, and somewhere for it to stand. */
import type { Box } from '@tggame/base/client/gl/stage';
import type { LedgeKind } from '../../shared/src/tower';

type Ctx = CanvasRenderingContext2D;
export const INK = '#2a2036';
export const PAPER = '#fff6e8';
export const SUN = '#ffd23f';

export type Pose = 'idle' | 'run' | 'jump' | 'fall';
export const RUN_FRAMES = 6;
/** Room for a cat about its feet, in world units, nose to the right. */
export const CAT_BOX: Box = { x0: -40, y0: -66, x1: 42, y1: 6 };

export function cat(g: Ctx, color: string, pose: Pose, frame: number): void {
  const a = (frame / RUN_FRAMES) * Math.PI * 2;
  const swing = pose === 'run' ? [Math.sin(a), Math.sin(a + 0.8), -Math.sin(a), -Math.sin(a + 0.8)] : pose === 'jump' ? [-0.9, -0.7, 0.9, 0.7] : pose === 'fall' ? [-0.35, -0.15, 0.35, 0.15] : [0, 0, 0, 0];
  const line = (w: number, style: string, path: () => void): void => {
    g.beginPath();
    path();
    g.lineWidth = w;
    g.strokeStyle = style;
    g.stroke();
  };
  const shape = (fill: string, path: () => void): void => {
    g.beginPath();
    path();
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = 2.4;
    g.strokeStyle = INK;
    g.stroke();
  };
  g.lineCap = g.lineJoin = 'round';
  g.save();
  g.translate(0, -20);
  g.rotate(pose === 'jump' ? -0.32 : 0);
  const fur = '#f2ede4';
  const tail = (): void => {
    g.moveTo(-17, -4);
    if (pose === 'fall') g.quadraticCurveTo(-28, -18, -22, -36);
    else if (pose === 'idle') g.quadraticCurveTo(-32, -8, -27, -26);
    else g.quadraticCurveTo(-28, -6, -36, 2);
  };
  line(10, INK, tail);
  line(5.4, fur, tail);
  [-13, -8, 9, 14].forEach((x, i) => {
    const leg = (): void => {
      g.moveTo(x, 4);
      g.lineTo(x + Math.sin(swing[i]) * 14, 4 + Math.cos(swing[i]) * 13);
    };
    line(9.6, INK, leg);
    line(5, i % 2 ? '#d8d0c4' : fur, leg);
  });
  shape(fur, () => g.roundRect(-21, -12, 42, 21, 10));
  // the head, and the scarf that says whose it is
  shape(fur, () => {
    g.moveTo(6, -24);
    g.lineTo(7, -39);
    g.lineTo(16, -31);
    g.lineTo(23, -31);
    g.lineTo(32, -39);
    g.lineTo(33, -24);
  });
  shape(fur, () => g.ellipse(19, -20, 15, 12.5, 0, 0, Math.PI * 2));
  shape(color, () => g.roundRect(4, -11, 27, 7.5, 3.7));
  const back = pose === 'idle' ? [2, 6] : pose === 'fall' ? [-6, -22] : [-14, -8];
  shape(color, () => {
    g.moveTo(6, -10);
    g.lineTo(back[0], back[1]);
    g.lineTo(back[0] + 7, back[1] + 3);
    g.lineTo(12, -5);
    g.closePath();
  });
  g.fillStyle = INK;
  for (const x of [15, 26]) {
    g.beginPath();
    g.ellipse(x, -21, 2, 3, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#f0768b';
  g.beginPath();
  g.ellipse(21, -16.5, 2.2, 1.6, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

export const LEDGE_LOOK: Record<LedgeKind, { top: string; body: string; deep: number }> = {
  ground: { top: '#8fbf6a', body: '#6b4a4a', deep: 90 },
  roof: { top: '#e87461', body: '#b9705a', deep: 26 },
  chimney: { top: '#d9b0a0', body: '#a0604f', deep: 60 },
  cradle: { top: '#ffd23f', body: '#8c97e6', deep: 18 },
  top: { top: '#fff0b8', body: '#c99a6b', deep: 26 },
};
