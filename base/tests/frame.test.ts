import { describe, it, expect, vi, afterEach } from 'vitest';
import { frameGuard } from '../src/client/frame.js';

describe('frameGuard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lets a good frame through', () => {
    const seen: number[] = [];
    const guarded = frameGuard((now) => seen.push(now));
    guarded(1);
    guarded(2);
    expect(seen).toEqual([1, 2]);
  });

  it('reports a thrown frame once, through the page reporter, and carries on', () => {
    const reported: string[] = [];
    vi.stubGlobal('window', { reportPageError: (t: string) => reported.push(t) });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let n = 0;
    const guarded = frameGuard(() => {
      n++;
      if (n === 1) throw new Error('boom');
    });
    guarded(1);
    guarded(2); // the loop carries on: the frames after the bad one still run
    guarded(3);
    expect(n).toBe(3);
    expect(reported).toHaveLength(1); // the same failure every frame is said once, not sixty times a second
    expect(reported[0]).toContain('frame: boom');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('reports a different failure again', () => {
    const reported: string[] = [];
    vi.stubGlobal('window', { reportPageError: (t: string) => reported.push(t) });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let n = 0;
    const guarded = frameGuard(() => {
      n++;
      throw new Error(n === 1 ? 'first' : 'second');
    });
    guarded(1);
    guarded(2);
    expect(reported[0]).toContain('frame: first');
    expect(reported[1]).toContain('frame: second');
  });

  it('does not need a window at all', () => {
    // node has none: the guard must not blow up on it
    const guarded = frameGuard(() => {
      throw new Error('boom');
    });
    expect(() => guarded(1)).not.toThrow();
  });
});