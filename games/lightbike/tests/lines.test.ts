import { describe, expect, it } from 'vitest';
import { meshLine, type LineOut } from '../client/src/gl/lines';

type Piece = { kind: 'run' | 'box' | 'pie'; x0: number; y0: number; x1: number; y1: number; area: number; a0?: number; a1?: number };

/** Gathers the pieces as boxes on the plane (a pie is the box round its slice) and adds up what they cover. */
function gather(): { out: LineOut; pieces: Piece[] } {
  const pieces: Piece[] = [];
  const out: LineOut = {
    run(x0, y0, x1, y1, w) {
      const along = Math.abs(x1 - x0) + Math.abs(y1 - y0);
      const h = w / 2;
      const across = x0 === x1;
      pieces.push({ kind: 'run', x0: Math.min(x0, x1) - (across ? h : 0), y0: Math.min(y0, y1) - (across ? 0 : h), x1: Math.max(x0, x1) + (across ? h : 0), y1: Math.max(y0, y1) + (across ? 0 : h), area: along * w });
    },
    box(x0, y0, x1, y1) {
      pieces.push({ kind: 'box', x0, y0, x1, y1, area: (x1 - x0) * (y1 - y0) });
    },
    pie(x, y, r, a0, a1) {
      // the box round the slice: the middle and the points along its arc
      let bx0 = x, by0 = y, bx1 = x, by1 = y;
      for (let i = 0; i <= 16; i++) {
        const a = a0 + ((a1 - a0) * i) / 16;
        bx0 = Math.min(bx0, x + Math.cos(a) * r);
        bx1 = Math.max(bx1, x + Math.cos(a) * r);
        by0 = Math.min(by0, y + Math.sin(a) * r);
        by1 = Math.max(by1, y + Math.sin(a) * r);
      }
      pieces.push({ kind: 'pie', x0: bx0, y0: by0, x1: bx1, y1: by1, area: ((a1 - a0) / 2) * r * r, a0, a1 });
    },
  };
  return { out, pieces };
}

const total = (pieces: Piece[]): number => pieces.reduce((sum, p) => sum + p.area, 0);
/** No two pieces' boxes share more than an edge. */
function apart(pieces: Piece[]): boolean {
  const eps = 1e-9;
  for (let i = 0; i < pieces.length; i++) {
    for (let j = i + 1; j < pieces.length; j++) {
      const a = pieces[i];
      const b = pieces[j];
      if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > eps && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > eps) return false;
    }
  }
  return true;
}

const W = 0.9;
const DISC = Math.PI * (W / 2) ** 2;

describe('meshLine', () => {
  it('lays a straight line as one run with a round end at each end', () => {
    const { out, pieces } = gather();
    meshLine([0, 0, 5, 0], W, true, out);
    expect(pieces.map((p) => p.kind).sort()).toEqual(['pie', 'pie', 'run']);
    expect(total(pieces)).toBeCloseTo(5 * W + DISC, 9);
    expect(apart(pieces)).toBe(true);
  });

  it('covers a corner once: what two strokes and a round join cover, and no more', () => {
    const { out, pieces } = gather();
    meshLine([0, 0, 5, 0, 5, 4], W, true, out);
    // the two stretches as far as the corner, the corner's own square less the quarter that is
    // rounded off, and the two ends
    const corner = W * W - (W / 2) ** 2 + DISC / 4;
    expect(total(pieces)).toBeCloseTo((5 - W / 2) * W + (4 - W / 2) * W + corner + DISC, 9);
    expect(apart(pieces)).toBe(true);
  });

  it('rounds the outside of a turn, whichever way it turns', () => {
    for (const pts of [[0, 0, 3, 0, 3, 3], [0, 0, 3, 0, 3, -3], [0, 0, 0, 3, 3, 3], [0, 0, 0, 3, -3, 3], [0, 0, -3, 0, -3, 3], [0, 0, 0, -3, 3, -3]]) {
      const { out, pieces } = gather();
      meshLine(pts, W, false, out);
      const pie = pieces.find((p) => p.kind === 'pie')!;
      const [cx, cy] = [pts[2], pts[3]];
      // the slice lies on the far side of the corner from both stretches
      const mid = (pie.a0! + pie.a1!) / 2;
      const away = [Math.cos(mid), Math.sin(mid)];
      const back = [Math.sign(pts[0] - cx), Math.sign(pts[1] - cy)];
      const on = [Math.sign(pts[4] - cx), Math.sign(pts[5] - cy)];
      expect(away[0] * back[0] + away[1] * back[1]).toBeLessThan(0);
      expect(away[0] * on[0] + away[1] * on[1]).toBeLessThan(0);
      expect(apart(pieces)).toBe(true);
    }
  });

  it('keeps its pieces apart down a staircase and back beside itself', () => {
    const { out, pieces } = gather();
    meshLine([0, 0, 2, 0, 2, 1, 3, 1, 3, 2, 0, 2, 0, 1, 1, 1], W, true, out);
    expect(apart(pieces)).toBe(true);
  });

  it('passes over points that add nothing', () => {
    const plain = gather();
    meshLine([0, 0, 5, 0, 5, 4], W, true, plain.out);
    const fussy = gather();
    meshLine([0, 0, 0, 0, 2, 0, 5, 0, 5, 0, 5, 1, 5, 4], W, true, fussy.out);
    expect(total(fussy.pieces)).toBeCloseTo(total(plain.pieces), 9);
  });

  it('takes an end that is a hair off the line as on it', () => {
    const plain = gather();
    meshLine([0, 0, 5, 0, 5, 4], W, true, plain.out);
    const off = gather();
    meshLine([0, 0, 5, 0, 5.003, 4], W, true, off.out);
    expect(off.pieces.map((p) => p.kind)).toEqual(plain.pieces.map((p) => p.kind));
    expect(total(off.pieces)).toBeCloseTo(total(plain.pieces), 1);
  });

  it('cuts square ends flush when asked to', () => {
    const { out, pieces } = gather();
    meshLine([0, 0, 5, 0], W, false, out);
    expect(pieces).toHaveLength(1);
    expect(total(pieces)).toBeCloseTo(5 * W, 9);
  });

  it('is a spot when it has gone nowhere yet', () => {
    const { out, pieces } = gather();
    meshLine([2, 2, 2, 2], W, true, out);
    expect(total(pieces)).toBeCloseTo(DISC, 9);
  });
});
