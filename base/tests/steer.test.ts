import { describe, expect, it } from 'vitest';
import { createSteer, type SteerView } from '../src/client/steer.js';

const view: SteerView = { x: 0, y: 0, scale: 1, cw: 100, ch: 100 };

/** A fake element and window: the steer only reads events and asks the box for its corner. */
function fakeEnv() {
  const onEl = new Map<string, (e: never) => void>();
  const onWin = new Map<string, (e: never) => void>();
  const el = {
    addEventListener: (t: string, f: (e: never) => void) => void onEl.set(t, f),
    removeEventListener: (t: string) => void onEl.delete(t),
    setPointerCapture: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  } as unknown as HTMLElement;
  (globalThis as { window?: unknown }).window = {
    addEventListener: (t: string, f: (e: never) => void) => void onWin.set(t, f),
    removeEventListener: (t: string) => void onWin.delete(t),
  };
  const noPrevent = { preventDefault: () => {} };
  return {
    el,
    fire: (t: string, e: Record<string, unknown>) => onEl.get(t)?.({ ...noPrevent, ...e } as never),
    fireWin: (t: string, e: Record<string, unknown>) => onWin.get(t)?.({ ...noPrevent, ...e } as never),
  };
}

const at = (over: Record<string, unknown> = {}) => ({
  pointerType: 'touch',
  pointerId: 1,
  clientX: 0,
  clientY: 0,
  ...over,
});

const key = (k: string, type = 'keydown', over: Record<string, unknown> = {}) => ({
  key: k,
  type,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  ...over,
});

describe('createSteer', () => {
  it('starts from the position, then pushes with the keys to the leash', () => {
    const { el, fireWin } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    expect(steer.aim({ x: 5, y: 6 }, view)).toEqual({ x: 5, y: 6 });
    fireWin('keydown', key('ArrowRight'));
    expect(steer.aim({ x: 5, y: 6 }, view)).toEqual({ x: 105, y: 6 });
    fireWin('keyup', key('ArrowRight', 'keyup'));
    expect(steer.aim({ x: 5, y: 6 }, view)).toEqual({ x: 105, y: 6 }); // keys gone, aim holds
  });

  it('normalises a diagonal so a corner is no faster', () => {
    const { el, fireWin } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    fireWin('keydown', key('d'));
    fireWin('keydown', key('s'));
    const aim = steer.aim({ x: 0, y: 0 }, view);
    expect(aim.x).toBeCloseTo(100 / Math.SQRT2, 6);
    expect(aim.y).toBeCloseTo(100 / Math.SQRT2, 6);
  });

  it('ignores a key pressed with a modifier', () => {
    const { el, fireWin } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    fireWin('keydown', key('d', 'keydown', { metaKey: true }));
    expect(steer.aim({ x: 0, y: 0 }, view)).toEqual({ x: 0, y: 0 });
  });

  it('lets go of the keys when the window blurs', () => {
    const { el, fireWin } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    fireWin('keydown', key('d'));
    steer.aim({ x: 0, y: 0 }, view);
    fireWin('blur', {});
    steer.reset();
    expect(steer.aim({ x: 0, y: 0 }, view)).toEqual({ x: 0, y: 0 });
  });

  it('points with the mouse through the camera', () => {
    const { el, fire } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    fire('pointermove', at({ pointerType: 'mouse', clientX: 150, clientY: 50 }));
    const cam: SteerView = { x: 0, y: 0, scale: 2, cw: 100, ch: 100 };
    expect(steer.aim({ x: 0, y: 0 }, cam)).toEqual({ x: 50, y: 0 });
  });

  it('clamps the aim to the leash however far the mouse points', () => {
    const { el, fire } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    fire('pointermove', at({ pointerType: 'mouse', clientX: 1000, clientY: 50 }));
    expect(steer.aim({ x: 0, y: 0 }, view)).toEqual({ x: 100, y: 0 });
  });

  it('turns finger travel into aim at the gain, and consumes it once', () => {
    const { el, fire } = fakeEnv();
    const steer = createSteer(el, { leash: 100, gain: 2 });
    fire('pointerdown', at({ clientX: 0, clientY: 0 }));
    fire('pointermove', at({ clientX: 10, clientY: 0 }));
    const cam: SteerView = { x: 0, y: 0, scale: 2, cw: 100, ch: 100 };
    expect(steer.aim({ x: 0, y: 0 }, cam)).toEqual({ x: 10, y: 0 }); // 10 px / 2 * 2
    expect(steer.aim({ x: 0, y: 0 }, cam)).toEqual({ x: 10, y: 0 }); // travel spent
  });

  it('release() lets go of the keys and the finger', () => {
    const { el, fire, fireWin } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    fireWin('keydown', key('d'));
    steer.release();
    expect(steer.aim({ x: 0, y: 0 }, view)).toEqual({ x: 0, y: 0 });

    fire('pointerdown', at({ clientX: 0, clientY: 0 }));
    fire('pointermove', at({ clientX: 50, clientY: 0 }));
    steer.aim({ x: 0, y: 0 }, view); // the 50 px spent: 50 * 1.6
    steer.release();
    fire('pointermove', at({ clientX: 100, clientY: 0 })); // no finger to follow
    expect(steer.aim({ x: 0, y: 0 }, view)).toEqual({ x: 80, y: 0 });
  });

  it('reset() starts again from the position', () => {
    const { el, fireWin } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    fireWin('keydown', key('d'));
    steer.aim({ x: 0, y: 0 }, view);
    fireWin('keyup', key('d', 'keyup'));
    steer.aim({ x: 0, y: 0 }, view);
    steer.reset();
    expect(steer.aim({ x: 7, y: 8 }, view)).toEqual({ x: 7, y: 8 });
  });

  it('destroy() takes the listeners away', () => {
    const { el, fire, fireWin } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    steer.destroy();
    fireWin('keydown', key('d'));
    fire('pointermove', at({ pointerType: 'mouse', clientX: 50, clientY: 50 }));
    expect(steer.aim({ x: 0, y: 0 }, view)).toEqual({ x: 0, y: 0 });
  });
});
