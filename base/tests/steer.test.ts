import { describe, expect, it } from 'vitest';
import { createSteer, type SteerView } from '../src/client/steer.js';

const view: SteerView = { x: 0, y: 0, scale: 1, cw: 100, ch: 100 };

class FakeNode {
  style: Record<string, string> = {};
  className = '';
  hidden = false;
  kids: FakeNode[] = [];
  append(...kids: FakeNode[]): void {
    this.kids.push(...kids);
  }
}

/** A fake element, document and window: the steer reads events, asks the box for its corner, and draws a stick of two elements. */
function fakeEnv() {
  const onEl = new Map<string, (e: never) => void>();
  const onWin = new Map<string, (e: never) => void>();
  const kids: FakeNode[] = [];
  Object.assign(globalThis, { Node: FakeNode, HTMLInputElement: class {}, document: { createElement: () => new FakeNode() } });
  const el = {
    append: (kid: FakeNode) => void kids.push(kid),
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
    /** The stick: hidden until a finger is down. */
    stick: () => kids[0],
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

const key = (code: string, over: Record<string, unknown> = {}) => ({
  code,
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
    fireWin('keyup', key('ArrowRight'));
    expect(steer.aim({ x: 5, y: 6 }, view)).toEqual({ x: 5, y: 6 }); // keys gone: it stops
  });

  it('normalises a diagonal so a corner is no faster', () => {
    const { el, fireWin } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    fireWin('keydown', key('KeyD'));
    fireWin('keydown', key('KeyS'));
    const aim = steer.aim({ x: 0, y: 0 }, view);
    expect(aim.x).toBeCloseTo(100 / Math.SQRT2, 6);
    expect(aim.y).toBeCloseTo(100 / Math.SQRT2, 6);
  });

  it('ignores a key pressed with a modifier', () => {
    const { el, fireWin } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    fireWin('keydown', key('KeyD', { metaKey: true }));
    expect(steer.aim({ x: 0, y: 0 }, view)).toEqual({ x: 0, y: 0 });
  });

  it('lets go of the keys when the window blurs', () => {
    const { el, fireWin } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    fireWin('keydown', key('KeyD'));
    steer.aim({ x: 0, y: 0 }, view);
    fireWin('blur', {});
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

  it('shows a stick under the finger, wherever it lands, until it lifts', () => {
    const { el, fire, stick } = fakeEnv();
    createSteer(el, { leash: 100 });
    expect(stick().hidden).toBe(true);
    fire('pointerdown', at({ clientX: 40, clientY: 70 }));
    expect(stick()).toMatchObject({ hidden: false, className: 'stick', style: { left: '40px', top: '70px' } });
    fire('pointerup', at());
    expect(stick().hidden).toBe(true);
  });

  it('heads the way the stick points for as long as it is held, and stops when it is let go', () => {
    const { el, fire } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    fire('pointerdown', at({ clientX: 40, clientY: 40 }));
    fire('pointermove', at({ clientX: 40, clientY: 70 }));
    expect(steer.aim({ x: 0, y: 0 }, view)).toEqual({ x: 0, y: 100 });
    expect(steer.aim({ x: 0, y: 30 }, view)).toEqual({ x: 0, y: 130 }); // the finger is still, the body is not
    fire('pointerup', at());
    expect(steer.aim({ x: 3, y: 60 }, view)).toEqual({ x: 3, y: 60 });
  });

  it('keeps the knob inside its ring, and a finger at rest pushes nothing', () => {
    const { el, fire, stick } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    fire('pointerdown', at());
    fire('pointermove', at({ clientX: 5 }));
    expect(steer.aim({ x: 0, y: 0 }, view)).toEqual({ x: 0, y: 0 });
    fire('pointermove', at({ clientX: 400 }));
    expect(stick().kids[0].style.translate).toBe('46px 0px');
  });

  it('says how hard the stick is pushed, and nothing for the keys or the mouse', () => {
    const { el, fire, fireWin } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    expect(steer.push()).toBeNull();
    fire('pointerdown', at());
    fire('pointermove', at({ clientX: 5 }));
    expect(steer.push()).toBeNull(); // at rest
    fire('pointermove', at({ clientX: 23 }));
    expect(steer.push()).toBeCloseTo((0.5 - 0.18) / 0.82, 6);
    fire('pointermove', at({ clientX: 400 }));
    expect(steer.push()).toBe(1);
    fireWin('keydown', key('KeyD'));
    expect(steer.push()).toBeNull();
    fireWin('keyup', key('KeyD'));
    fire('pointerup', at());
    expect(steer.push()).toBeNull();
  });

  it('follows the first finger only', () => {
    const { el, fire } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    fire('pointerdown', at());
    fire('pointermove', at({ clientX: 50 }));
    fire('pointerdown', at({ pointerId: 2, clientX: 90 }));
    fire('pointermove', at({ pointerId: 2, clientX: -90 }));
    fire('pointerup', at({ pointerId: 2 }));
    expect(steer.aim({ x: 0, y: 0 }, view)).toEqual({ x: 100, y: 0 });
  });

  it('release() lets go of the keys, the stick and the mouse', () => {
    const { el, fire, fireWin, stick } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    fireWin('keydown', key('KeyD'));
    fire('pointerdown', at());
    fire('pointermove', at({ clientX: 50 }));
    fire('pointermove', at({ pointerType: 'mouse', pointerId: 9, clientX: 80, clientY: 80 }));
    steer.release();
    fire('pointermove', at({ clientX: 90 })); // no finger to follow
    expect(steer.aim({ x: 0, y: 0 }, view)).toEqual({ x: 0, y: 0 });
    expect(stick().hidden).toBe(true);
  });

  it('reset() drops the stick and leaves the keys', () => {
    const { el, fire, fireWin } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    fire('pointerdown', at());
    fire('pointermove', at({ clientX: -50 }));
    steer.reset();
    expect(steer.aim({ x: 7, y: 8 }, view)).toEqual({ x: 7, y: 8 });
    fireWin('keydown', key('KeyD'));
    steer.reset();
    expect(steer.aim({ x: 7, y: 8 }, view)).toEqual({ x: 107, y: 8 });
  });

  it('destroy() takes the listeners away', () => {
    const { el, fire, fireWin } = fakeEnv();
    const steer = createSteer(el, { leash: 100 });
    steer.destroy();
    fireWin('keydown', key('KeyD'));
    fire('pointermove', at({ pointerType: 'mouse', clientX: 50, clientY: 50 }));
    expect(steer.aim({ x: 0, y: 0 }, view)).toEqual({ x: 0, y: 0 });
  });

  it('says which way it is pushed, and tells the game at once', () => {
    const env = fakeEnv();
    let told = 0;
    const steer = createSteer(env.el, { leash: 1, changed: () => told++ });
    env.fireWin('keydown', key('KeyA'));
    env.fireWin('keydown', key('KeyA')); // (held down: it repeats)
    expect(steer.stick()).toEqual({ x: -1, y: 0 });
    expect(told).toBe(1);
    env.fireWin('keyup', key('KeyA'));
    expect(steer.stick()).toEqual({ x: 0, y: 0 });
    env.fire('pointerdown', at({ clientX: 100, clientY: 100 }));
    env.fire('pointermove', at({ clientX: 100, clientY: 146 }));
    expect(steer.stick()).toEqual({ x: 0, y: 1 });
    env.fire('pointermove', at({ clientX: 103, clientY: 100 }));
    expect(steer.stick()).toEqual({ x: 0, y: 0 });
    env.fire('pointerup', at());
    expect(told).toBe(5);
    steer.destroy();
  });
});
