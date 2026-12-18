/**
 * The court drawn by the GPU: the game's only drawing. A screen with no WebGL is told it cannot
 * show the game (`base/src/client/gl/guard.ts`).
 *
 * The snow, the lines, the fence, shadows, markers and splashes are drawn flat from base's
 * `gl/stage.ts`, by the numbers in `art.ts`; a kid and a snowball are `art.ts`'s parts, each
 * baked once into the stage's atlas and put where `kidLayout` says. Nothing turns, bends or
 * changes shape from frame to frame: parts only move, which is what a slow screen (a TV) can
 * afford.
 */
import { clipTransform } from '@tggame/base/client/gl/batch';
import { colorOf } from '@tggame/base/client/gl/color';
import { about, theStage, type Box } from '@tggame/base/client/gl/stage';
import { bakeText } from '@tggame/base/client/label';
import { BODY_R, COURT_W, HALF_L, JAIL_D, TEAMS } from '../../../shared/src/constants';
import { BALL_GROW, BALL_R, COURT_LOOK, DRIFTS, INK, NIGHT, PART_BOX, SNOW, SPLAT_MS, SUN, kidCoat, kidHat, kidHead, kidLayout, kidMitt, markLook, selfRing, snowball, splatLook } from '../art';
import { FLOAT, FLOAT_MS, NAME, NAME_UP, YOU_BOX, YOU_UP, drawYou, floatAlpha, floatX, floatY, turn, type Renderer, type Rot, type Scene, type SceneKid } from '../scene';

/** A part's box in world units, from its box in units of the kid's radius. */
const boxOf = (b: { x0: number; y0: number; x1: number; y1: number }, r: number): Box => ({ x0: b.x0 * r, y0: b.y0 * r, x1: b.x1 * r, y1: b.y1 * r });

/** Can this screen draw with the GPU at all? (Asking makes the page's context, which is then kept.) */
export function glCan(): boolean {
  return !!theStage();
}

/** The renderer, or null where WebGL is not to be had. */
export function createGlRenderer(): Renderer | null {
  const got = theStage();
  if (!got) return null;
  const st = got;
  const { gl, canvas } = st;
  let calls = 0;
  let sc: Scene;
  const night = colorOf(NIGHT);
  const q = [0, 0, 0, 0, 0, 0, 0, 0];
  const names = new Map<string, string>();
  const floats = new Map<string, string>();
  const keyOf = (made: Map<string, string>, head: string, text: string): string => {
    let key = made.get(text);
    if (key === undefined) made.set(text, (key = `${head}|${text}`));
    return key;
  };
  const r = BODY_R;

  const S = {
    name: (text: string) => st.had(keyOf(names, 'name', text)) ?? st.word(keyOf(names, 'name', text), () => bakeText(text, NAME, sc.dpr)),
    float: (text: string, color: string) => {
      const key = keyOf(floats, `float|${color}`, text);
      return st.had(key) ?? st.word(key, () => bakeText(text, { ...FLOAT, color }, sc.dpr));
    },
    you: () => st.had('you') ?? st.sprite('you', YOU_BOX, drawYou, sc.dpr),
    ball: () => st.had('ball') ?? st.sprite('ball', about(BALL_R + 2), (g) => snowball(g, BALL_R)),
    coat: (team: number) => st.had(`coat|${team}`) ?? st.sprite(`coat|${team}`, boxOf(PART_BOX.coat, r), (g) => kidCoat(g, r, TEAMS[team].color, TEAMS[team].dark)),
    mitt: (team: number) => st.had(`mitt|${team}`) ?? st.sprite(`mitt|${team}`, boxOf(PART_BOX.mitt, r), (g) => kidMitt(g, r, TEAMS[team].dark)),
    head: () => st.had('head') ?? st.sprite('head', boxOf(PART_BOX.head, r), (g) => kidHead(g, r)),
    hat: (color: string) => st.had(`hat|${color}`) ?? st.sprite(`hat|${color}`, boxOf(PART_BOX.hat, r), (g) => kidHat(g, r, color)),
  };

  /** A world rectangle, turned for the screen, filled flat. */
  function rect(x0: number, y0: number, x1: number, y1: number, rot: Rot, color: string, alpha = 1): void {
    const a = turn(x0, y0, rot);
    const b = turn(x1, y0, rot);
    const c = turn(x1, y1, rot);
    const d = turn(x0, y1, rot);
    q[0] = a.x;
    q[1] = a.y;
    q[2] = b.x;
    q[3] = b.y;
    q[4] = c.x;
    q[5] = c.y;
    q[6] = d.x;
    q[7] = d.y;
    st.flat(q, color, alpha);
  }

  /** A world line, turned for the screen. */
  function line(x0: number, y0: number, x1: number, y1: number, rot: Rot, w: number, color: string, alpha = 1): void {
    const a = turn(x0, y0, rot);
    const b = turn(x1, y1, rot);
    st.line(null, a.x, a.y, b.x, b.y, w, color, alpha);
  }

  function courtFloor(): void {
    const { rot } = sc.view;
    const half = sc.half;
    const w2 = COURT_W / 2;
    const L = COURT_LOOK;
    // the ink round everything, then the deep snow the squeeze has taken, then the live halves
    rect(-HALF_L - JAIL_D - L.edge, -w2 - L.edge, HALF_L + JAIL_D + L.edge, w2 + L.edge, rot, INK);
    rect(-HALF_L - JAIL_D, -w2, HALF_L + JAIL_D, w2, rot, L.lost.color, L.lost.alpha);
    rect(-half, -w2, half, w2, rot, SNOW);
    for (const [x, y, s] of DRIFTS) {
      if (Math.abs(x) > half - s) continue;
      const p = turn(x, y, rot);
      st.oval(p.x, p.y, s * 1.6, s * 0.7, L.drift.color, L.drift.alpha);
    }
    // the jails, each behind a back line: team 0's prisoners stand behind team 1
    for (const team of [0, 1] as const) {
      const s = team === 0 ? 1 : -1;
      const x0 = s * half;
      const x1 = s * (half + JAIL_D);
      rect(Math.min(x0, x1), -w2, Math.max(x0, x1), w2, rot, TEAMS[team].light);
      for (let y = -w2 + L.jailBars.every / 2; y < w2; y += L.jailBars.every) line(x0, y, x1, y, rot, L.jailBars.w, TEAMS[team].dark, L.jailBars.alpha);
      line(x1, -w2, x1, w2, rot, L.edge, INK);
    }
    // the back lines, dashed in their team's colour
    for (const team of [0, 1] as const) {
      const x = (team === 0 ? -1 : 1) * half;
      line(x, -w2, x, w2, rot, L.back.w + 4, INK);
      for (let y = -w2; y < w2; y += L.back.dash + L.back.gap) line(x, y, x, Math.min(w2, y + L.back.dash), rot, L.back.w, TEAMS[team].color);
    }
    // the fence down the middle
    line(0, -w2, 0, w2, rot, L.fence.w + 5, INK);
    line(0, -w2, 0, w2, rot, L.fence.w, L.fence.color);
    for (let y = -w2; y <= w2 + 1; y += L.fence.every) {
      const p = turn(0, y, rot);
      st.disc(p.x, p.y, L.fence.post + 2.5, INK, 1);
      st.disc(p.x, p.y, L.fence.post, L.fence.color, 1);
    }
  }

  function kid(o: SceneKid): void {
    const alpha = o.away ? 0.55 : 1;
    const at = kidLayout(r, o.fx, o.fy, o.pose, o.charge);
    // packing a ball: a ring filling round it; while the hands are empty its faint track shows,
    // so standing still to pack is visible before it begins, and the fill reads on the track
    if (o.self && o.empty) st.ring(o.x, o.y, r + 7, 5, INK, 0.22 * alpha);
    if (o.scoop > 0) st.ring(o.x, o.y, r + 7, 5, SNOW, 0.9 * alpha, -Math.PI / 2, -Math.PI / 2 + o.scoop * Math.PI * 2);
    const mitt = S.mitt(o.team);
    st.put(mitt, o.x + at.left.x, o.y + at.left.y, 1, alpha);
    st.put(mitt, o.x + at.right.x, o.y + at.right.y, 1, alpha);
    st.put(S.coat(o.team), o.x, o.y, 1, alpha);
    st.put(S.head(), o.x + at.head.x, o.y + at.head.y, 1, alpha);
    st.put(S.hat(o.hat), o.x + at.head.x, o.y + at.head.y - r * 0.08, 1, alpha);
    if (at.ball) st.put(S.ball(), o.x + at.ball.x, o.y + at.ball.y, 1, alpha);
    if (o.flash > 0) {
      st.ring(o.x, o.y, r + 6 + (1 - o.flash) * 22, 6, SNOW, o.flash);
      st.circle(o.x, o.y, r + 2, SNOW, o.flash * 0.55);
    }
    if (o.self) {
      const g = selfRing(r, sc.now);
      st.dashRing(o.x, o.y, g.r, g.w, g.color, g.alpha, g.dash + g.w, Math.max(0.5, g.gap - g.w), g.offset + g.w / 2);
    }
  }

  return {
    canvas,
    alive: () => st.alive(),
    info: () => `gl max${st.longest} ${calls} draws`,
    stale() {
      st.stale();
    },
    draw(scene) {
      if (st.lost()) return;
      sc = scene;
      const { now, view, dpr } = sc;
      const { cw, ch, scale } = view;
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      const px = scale * dpr;
      const batch = st.batch;
      st.frame(Math.min(3, Math.ceil(px * 4) / 4), px);

      gl.viewport(0, 0, w, h);
      gl.clearColor(night[0], night[1], night[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const world = clipTransform(px, (dpr * cw) / 2, dpr * (ch / 2 + view.dy), w, h);
      const screen = clipTransform(dpr, 0, 0, w, h);
      batch.begin(world);
      batch.texture(st.atlas.texture());

      courtFloor();

      // where each ball will come down, and the shadow under it as it flies
      for (const b of sc.balls) {
        const m = markLook(b.k);
        const color = b.threat ? '#ff3b3b' : TEAMS[b.team].color;
        st.dashRing(b.x1, b.y1, m.r, b.threat ? m.w + 2 : m.w, color, m.alpha, m.dash, m.gap, (now / 30) % (m.dash + m.gap));
        const lift = Math.min(1, b.h / 260);
        st.oval(b.x, b.y, BALL_R * (1.1 - lift * 0.4), BALL_R * (0.6 - lift * 0.25), INK, 0.28 * (1 - lift * 0.5));
      }
      // the aim of a throw being wound up
      const aim = sc.aim;
      if (aim) {
        const dx = aim.x - aim.fromX;
        const dy = aim.y - aim.fromY;
        const n = Math.max(1, Math.floor(Math.hypot(dx, dy) / 40));
        for (let i = 1; i < n; i++) st.disc(aim.fromX + (dx * i) / n, aim.fromY + (dy * i) / n, 3.5, SUN, 0.75);
        st.dashRing(aim.x, aim.y, 36, 5, INK, 0.9, 12, 9, (now / 25) % 21);
        st.ring(aim.x, aim.y, 30, 4, SUN, 0.9, -Math.PI / 2, -Math.PI / 2 + Math.max(0.05, aim.charge) * Math.PI * 2);
      }

      // the kids, jailed ones first, ours last
      for (const o of sc.kids) if (o.jailed && !o.self) kid(o);
      for (const o of sc.kids) if (!o.jailed && !o.self) kid(o);
      for (const o of sc.kids) if (o.self) kid(o);

      // the balls in the air, over everything on the ground
      for (const b of sc.balls) st.put(S.ball(), b.x, b.y - b.h, 1 + b.h * BALL_GROW);
      for (const s of sc.splats) {
        const t = (now - s.at) / SPLAT_MS;
        if (t >= 1) continue;
        const look = splatLook(t);
        for (let i = 0; i < 7; i++) {
          const a = s.seed + i * 0.9;
          const f = look.fly * (0.6 + ((i * 37) % 10) / 20);
          st.disc(s.x + Math.cos(a) * f, s.y + Math.sin(a) * f * 0.7, look.r + 1.5, INK, look.alpha * 0.6);
          st.disc(s.x + Math.cos(a) * f, s.y + Math.sin(a) * f * 0.7, look.r, SNOW, look.alpha);
        }
        st.oval(s.x, s.y, 26 * (1 - t * 0.3), 15 * (1 - t * 0.3), SNOW, look.alpha);
      }

      // everything below is drawn in screen pixels
      batch.begin(screen);
      batch.texture(st.atlas.texture());
      const sx = (x: number): number => x * scale + cw / 2;
      const sy = (y: number): number => y * scale + ch / 2 + view.dy;
      for (const o of sc.kids) {
        if (o.self) st.put(S.you(), sx(o.x), sy(o.y) - r * scale - YOU_UP);
        else if (o.name) st.put(S.name(o.name), sx(o.x), sy(o.y) - r * scale - NAME_UP, 1, o.away ? 0.6 : 1);
      }
      for (const f of sc.floats) {
        const t = (now - f.at) / FLOAT_MS;
        st.put(S.float(f.text, f.color), floatX(sx(f.x), cw), floatY(sy(f.y), ch, t), 1, floatAlpha(t));
      }
      calls = st.end();
    },
  };
}
