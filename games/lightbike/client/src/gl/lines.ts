/**
 * A line of light as pieces that never lie over one another.
 *
 * A canvas strokes a path as one shape: however it winds, a see-through stroke is the same
 * strength everywhere. Drawn as a quad for each stretch with a round spot at each corner, the same
 * stroke would be twice as strong wherever two pieces met, and a glow would have a bright bead at
 * every turn. So the line is cut up instead: straight runs, and at each corner what a round join
 * adds and no more.
 *
 * It only works because of what these lines are: every stretch runs along the grid (a hair off it
 * is taken as on it), every turn is square, and no stroke is wider than a cell (so a line running back beside itself, a cell away,
 * never touches itself). The one place pieces may overlap is where the far end is nearer than half
 * the stroke's width to the last corner, for the few frames after a turn; the bike is drawn there.
 */

/** Who is handed the pieces. Angles are clockwise from the x axis, as a canvas has them (y is down). */
export type LineOut = {
  /** A straight run from `(x0, y0)` to `(x1, y1)` (along x or along y), `w` wide. */
  run(x0: number, y0: number, x1: number, y1: number, w: number): void;
  /** A solid box, corner to corner. */
  box(x0: number, y0: number, x1: number, y1: number): void;
  /** A slice of a disc of radius `r` about `(x, y)`, from angle `a0` round to `a1`. */
  pie(x: number, y: number, r: number, a0: number, a1: number): void;
};

/** The angle a direction `(dx, dy)` along the grid points at. */
const angleOf = (dx: number, dy: number): number => (dx > 0 ? 0 : dy > 0 ? Math.PI / 2 : dx < 0 ? Math.PI : -Math.PI / 2);

/**
 * Cut the line through `pts` (x then y of each point, every stretch along x or y) into pieces for
 * a stroke `w` wide with round joins, and round ends too if `roundEnds` (else cut square, flush
 * with the end points). Points that add nothing (the same place twice, a point on a straight) are
 * passed over.
 */
export function meshLine(pts: ArrayLike<number>, w: number, roundEnds: boolean, out: LineOut): void {
  const h = w / 2;
  const n = pts.length / 2;
  // the stretch being built: from (ax, ay) heading (dx, dy), trimmed at its start by `trim`
  let ax = pts[0];
  let ay = pts[1];
  let dx = 0;
  let dy = 0;
  let px = ax;
  let py = ay;
  let trim = 0;
  let any = false;
  /** Lay the run from the start of this stretch to `(px, py)`. */
  const lay = (): void => {
    const sx = ax + dx * trim;
    const sy = ay + dy * trim;
    // (a stretch shorter than its own trim has nothing left to lay)
    if ((px - sx) * dx + (py - sy) * dy > 1e-9) out.run(sx, sy, px, py, w);
  };
  for (let i = 1; i < n; i++) {
    const x = pts[i * 2];
    const y = pts[i * 2 + 1];
    // which way this point lies: along whichever axis it is further (a bike being eased onto its
    // line is a hair off it, and is still riding along it)
    const far = Math.max(Math.abs(x - px), Math.abs(y - py));
    if (far < 1e-6) continue;
    const alongX = Math.abs(x - px) >= Math.abs(y - py);
    const ex = alongX ? Math.sign(x - px) : 0;
    const ey = alongX ? 0 : Math.sign(y - py);
    if (!any) {
      // the first stretch: its round end, behind the first point
      any = true;
      dx = ex;
      dy = ey;
      if (roundEnds) {
        const a = angleOf(dx, dy);
        out.pie(ax, ay, h, a + Math.PI / 2, a + (Math.PI * 3) / 2);
      }
    } else if (ex === -dx && ey === -dy) {
      // straight back the way it came (no line of light does this; a guess at one might): no corner to it
      lay();
      ax = px;
      ay = py;
      dx = ex;
      dy = ey;
      trim = 0;
    } else if (ex !== dx || ey !== dy) {
      // a turn at (px, py): this stretch runs right up to it,
      lay();
      // the next starts half a width on, and between them go the far half of the corner's square
      // on the next stretch's side, solid, and on the other side the round of the join
      const fx = px + dx * h;
      const fy = py + dy * h;
      const gx = px + ex * h;
      const gy = py + ey * h;
      out.box(Math.min(px, fx + ex * h, gx, fx), Math.min(py, fy + ey * h, gy, fy), Math.max(px, fx + ex * h, gx, fx), Math.max(py, fy + ey * h, gy, fy));
      // (from straight on, a quarter turn away from the way the line goes next)
      const a = angleOf(dx, dy);
      const left = dx * ey - dy * ex < 0;
      if (left) out.pie(px, py, h, a, a + Math.PI / 2);
      else out.pie(px, py, h, a - Math.PI / 2, a);
      ax = px;
      ay = py;
      dx = ex;
      dy = ey;
      trim = h;
    }
    px = x;
    py = y;
  }
  if (!any) {
    // nowhere to go: a round end is a spot, a square one is nothing
    if (roundEnds) out.pie(ax, ay, h, 0, Math.PI * 2);
    return;
  }
  lay();
  if (roundEnds) {
    const a = angleOf(dx, dy);
    out.pie(px, py, h, a - Math.PI / 2, a + Math.PI / 2);
  }
}
