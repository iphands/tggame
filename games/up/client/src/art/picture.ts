/** One cat on a small canvas of its own, for the pages around the climb. */
import { h } from '@tggame/base/client/dom';
import { CAT_BOX, cat, type Face, type Pose } from './cats';
import { sticker } from './pen';

export type CatPicture = { el: HTMLCanvasElement; draw(look: number, color: string, pose?: Pose, frame?: number, face?: Face): void };

/** `size`: how tall on the page, in CSS pixels. */
export function catPicture(size: number): CatPicture {
  const k = Math.min(3, Math.max(1.5, window.devicePixelRatio || 1));
  const tall = CAT_BOX.y1 - CAT_BOX.y0 + 16;
  const wide = CAT_BOX.x1 - CAT_BOX.x0 + 16;
  const s = (size * k) / tall;
  const el = h('canvas', { class: 'cat', width: Math.round(wide * s), height: Math.round(size * k), style: `width:${Math.round((wide * size) / tall)}px;height:${size}px` }) as HTMLCanvasElement;
  return {
    el,
    draw(look, color, pose = 'idle', frame = 0, face) {
      const g = el.getContext('2d')!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, el.width, el.height);
      g.setTransform(s, 0, 0, s, (8 - CAT_BOX.x0) * s, (8 - CAT_BOX.y0) * s);
      sticker(g, (p) => cat(p, look, color, pose, frame, face));
    },
  };
}
