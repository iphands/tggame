/** The ring on a 2D canvas: the usual drawing where there is no GPU to draw it, and the fallback. */
import { EARTH, INK, drawArena, drawBody, drawBumper, drawPower, drawPrints, drawSelfRim } from './art';
import { BUMPER_R } from '../../shared/src/constants';
import { FLOAT, FLOAT_MS, NAME, NAME_UP, SPARK_MS, YOU_UP, drawYou, floatAlpha, floatX, floatY, sparkFly, sparkR, type Renderer } from './scene';

export function createRenderer2d(): Renderer {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  return {
    kind: '2d',
    canvas,
    alive: () => true,
    info: () => '2d',
    stale() {},
    draw(sc) {
      const { now, view, dpr } = sc;
      const { cw, ch, scale } = view;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = EARTH;
      ctx.fillRect(0, 0, cw, ch);
      // the camera jolts when something lands
      ctx.translate(sc.shx, sc.shy);
      ctx.translate(cw / 2, ch / 2);
      ctx.scale(scale, scale);
      ctx.translate(-view.x, -view.y);
      const x0 = view.x - cw / 2 / scale;
      const x1 = view.x + cw / 2 / scale;
      const y0 = view.y - ch / 2 / scale;
      const y1 = view.y + ch / 2 / scale;
      drawArena(ctx, now, sc.ringR, x0, y0, x1, y1);
      // the clay remembers: prints under every body's feet, dust off a hard drive
      drawPrints(ctx, sc.prints, sc.puffs, now);

      // the bumpers standing on the clay, each flashing when it fires
      for (const b of sc.bumpers) drawBumper(ctx, b.x, b.y, BUMPER_R, now, b.age, b.hitAge);
      for (const p of sc.powers) drawPower(ctx, p.kind, p.x, p.y, now, p.age);

      // bodies: ours last, so a pile-up at the closing rim never buries the one you are
      for (const o of sc.bodies) {
        drawBody(ctx, o.x, o.y, o.r, o.color, o.flags, o.fdx, o.fdy, now, o.pulse);
        if (o.self) drawSelfRim(ctx, o.x, o.y, o.r, now);
      }

      // the ones that went out: each plays its own two seconds, in the frame where it went out
      for (const o of sc.outs) o.inst.draw(ctx, o.frame, o.t, o.color);

      for (const s of sc.sparks) {
        const t = (now - s.at) / SPARK_MS;
        ctx.globalAlpha = 1 - t;
        ctx.beginPath();
        ctx.arc(s.x + s.vx * sparkFly(t), s.y + s.vy * sparkFly(t), sparkR(t), 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = INK;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // everything below is drawn in screen pixels
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const sx = (x: number): number => (x - view.x) * scale + cw / 2;
      const sy = (y: number): number => (y - view.y) * scale + ch / 2;
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.font = NAME.font;
      for (const o of sc.bodies) {
        if (o.self) continue;
        const px = sx(o.x);
        const ty = sy(o.y) - o.r * scale - NAME_UP;
        ctx.lineWidth = NAME.inkWidth!;
        ctx.strokeStyle = NAME.ink!;
        ctx.strokeText(o.name, px, ty);
        ctx.fillStyle = NAME.color;
        ctx.fillText(o.name, px, ty);
      }
      // and the small tag over your own body
      for (const o of sc.bodies) {
        if (!o.self) continue;
        ctx.save();
        ctx.translate(sx(o.x), sy(o.y) - o.r * scale - YOU_UP);
        drawYou(ctx);
        ctx.restore();
      }
      ctx.font = FLOAT.font;
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      for (const f of sc.floats) {
        const t = (now - f.at) / FLOAT_MS;
        const px = floatX(sx(f.x), cw);
        const py = floatY(sy(f.y), ch, t);
        ctx.globalAlpha = floatAlpha(t);
        ctx.lineWidth = FLOAT.inkWidth!;
        ctx.strokeStyle = FLOAT.ink!;
        ctx.strokeText(f.text, px, py);
        ctx.fillStyle = FLOAT.color;
        ctx.fillText(f.text, px, py);
      }
      ctx.globalAlpha = 1;
    },
  };
}
