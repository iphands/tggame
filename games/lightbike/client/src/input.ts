/** Fingers and keys, turned into "go this way", "brake", "turn left/right", "boost" and "bust". */

export type Controls = {
  /** Go this way on the screen: 0 right, 1 down, 2 left, 3 up. True when that is straight back, and brakes until `ease`. */
  face(d: number): boolean;
  /** Let go of the brake. */
  ease(): void;
  /** Turn left (-1) or right (+1) of the way the bike is heading. */
  veer(side: -1 | 1): void;
  boost(on: boolean): void;
  bust(): void;
};

/** A finger has to travel this far to count as a swipe. Short, because the turn waits for it. */
const SWIPE_PX = 16;
/** The middle of the arrow pad says nothing: this share of its half-width. */
const PAD_DEAD = 0.18;
/** A thumb sliding over the pad has to be this much more on another arrow than on its own to change to it. */
const PAD_STICKY = 1.35;

const FACE: Record<string, number> = { ArrowRight: 0, KeyD: 0, ArrowDown: 1, KeyS: 1, ArrowLeft: 2, KeyA: 2, ArrowUp: 3, KeyW: 3 };
const VEER: Record<string, -1 | 1> = { KeyQ: -1, KeyE: 1, Comma: -1, Period: 1 };

/** Which way (dx, dy) points on the screen. */
const pointing = (dx: number, dy: number): number => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3);

/**
 * The arrow a thumb is on, `dx` and `dy` from the middle of the pad in shares of its half-width,
 * when it was on `was` (-1: on none). Along a diagonal it stays with the one it was on, so a
 * trembling thumb does not send the bike round corners.
 */
export function padArrow(dx: number, dy: number, was = -1): number {
  if (Math.hypot(dx, dy) < PAD_DEAD) return was;
  const d = pointing(dx, dy);
  if (was < 0 || (d + was) % 2 === 0) return d;
  const [long, short] = [Math.max(Math.abs(dx), Math.abs(dy)), Math.min(Math.abs(dx), Math.abs(dy))];
  // still pointing the old way as well, and not by much less
  const old = was % 2 === 0 ? dx * (was === 0 ? 1 : -1) : dy * (was === 1 ? 1 : -1);
  return old > 0 && long < short * PAD_STICKY ? was : d;
}

/**
 * Touch: the arrow pad (`pad`) goes the way of the arrow under the thumb, the moment it lands, and
 * again whenever it slides onto another; a swipe anywhere else does the same.
 * Keys: arrows or WASD, the same again; Q and E turn left and right, Shift boosts, Space busts.
 * Whichever of them asked to go straight back holds the brake until it lets go or points elsewhere.
 */
export function createInput(el: HTMLElement, pad: HTMLElement, c: Controls): { destroy(): void } {
  const swipes = new Map<number, { x: number; y: number }>();
  /** The thumb on the pad, and the arrow it is on. */
  let thumb: number | null = null;
  let arrow = -1;
  /** The key or finger that holds the brake. */
  let braking: string | number | null = null;

  const letGo = (by: string | number): void => {
    if (by !== braking) return;
    braking = null;
    c.ease();
  };
  const go = (d: number, by: string | number): void => {
    if (c.face(d)) braking = by;
    else letGo(by);
  };

  const slide = (e: PointerEvent): void => {
    const box = pad.getBoundingClientRect();
    const d = padArrow((e.clientX - box.left) / (box.width / 2) - 1, (e.clientY - box.top) / (box.height / 2) - 1, arrow);
    if (d === arrow) return;
    arrow = d;
    pad.dataset.on = String(d);
    go(d, e.pointerId);
  };
  const down = (e: PointerEvent): void => {
    const on = e.target as HTMLElement;
    if (pad.contains(on)) {
      e.preventDefault();
      if (thumb !== null) return;
      thumb = e.pointerId;
      pad.setPointerCapture(e.pointerId);
      return slide(e);
    }
    if (!on.closest('button')) swipes.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: PointerEvent): void => {
    if (e.pointerId === thumb) return slide(e);
    const f = swipes.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    if (Math.hypot(dx, dy) < SWIPE_PX) return;
    // a finger kept down can swipe again from here
    Object.assign(f, { x: e.clientX, y: e.clientY });
    go(pointing(dx, dy), e.pointerId);
  };
  const up = (e: PointerEvent): void => {
    swipes.delete(e.pointerId);
    if (e.pointerId === thumb) {
      thumb = null;
      arrow = -1;
      delete pad.dataset.on;
    }
    letGo(e.pointerId);
  };
  const key = (e: KeyboardEvent): void => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code in FACE) go(FACE[e.code], e.code);
    else if (e.code in VEER) c.veer(VEER[e.code]);
    else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') c.boost(true);
    else if (e.code === 'Space') c.bust();
    else return;
    e.preventDefault();
  };
  const keyUp = (e: KeyboardEvent): void => {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') c.boost(false);
    else letGo(e.code);
  };
  const blur = (): void => {
    c.boost(false);
    if (braking !== null) letGo(braking);
  };

  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  window.addEventListener('keydown', key);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', blur);

  return {
    destroy() {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', blur);
    },
  };
}
