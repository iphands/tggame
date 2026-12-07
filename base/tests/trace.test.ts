import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createTrace, gapsLine, jsLine, traceLine } from '../src/client/trace.js';

describe('traceLine', () => {
  it('reads the frame rate, the picture and the line in one breath', () => {
    expect(traceLine({ fps: '58 fps · 17.2 ms', canvas: '960×540', tier: 2, rtt: 128, jitter: 20 })).toBe(
      '58 fps · 17.2 ms · canvas 960×540 · tier 2 · rtt 128 ± 20 ms',
    );
  });

  it('says nothing about the line until there is one', () => {
    expect(traceLine({ fps: '', canvas: '1920×1080', tier: 0, rtt: 0, jitter: 0 })).toBe('… · canvas 1920×1080 · tier 0');
  });
});

describe('gapsLine', () => {
  it('shares the gaps out by how many refreshes each frame stood for', () => {
    expect(gapsLine([90, 8, 0, 2])).toBe('gaps ≤25:90% ≤45:8% >65:2%');
  });

  it('says nothing with no frames to count', () => {
    expect(gapsLine([0, 0, 0, 0])).toBe('');
  });

  it('goes into the heartbeat after the frame rate', () => {
    expect(traceLine({ fps: '25 fps · 40.0 ms', gaps: 'gaps ≤45:100%', canvas: '960×540', tier: 2, rtt: 0, jitter: 0 })).toBe(
      '25 fps · 40.0 ms · gaps ≤45:100% · canvas 960×540 · tier 2',
    );
  });
});

describe('jsLine', () => {
  it('gives the mean of the frames and the longest of them', () => {
    expect(jsLine(31, 10, 41.4)).toBe('js 3.1 ms, worst 41');
  });

  it('says nothing for a screen that does not time itself', () => {
    expect(jsLine(0, 0, 0)).toBe('');
  });

  it('goes into the heartbeat between the frame rate and the gaps', () => {
    expect(traceLine({ fps: '45 fps · 22.2 ms', js: 'js 3.1 ms, worst 41', gaps: 'gaps ≤25:67% ≤45:33%', canvas: '960×540', tier: 2, rtt: 0, jitter: 0 })).toBe(
      '45 fps · 22.2 ms · js 3.1 ms, worst 41 · gaps ≤25:67% ≤45:33% · canvas 960×540 · tier 2',
    );
  });
});

describe('createTrace', () => {
  const state = { debug: true, hidden: false };
  const posts: { url: string; body: string }[] = [];

  beforeEach(() => {
    state.debug = true;
    state.hidden = false;
    posts.length = 0;
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', { getItem: (k: string): string | null => (k === 'page-error-debug' && state.debug ? '1' : null) });
    vi.stubGlobal('document', { get hidden(): boolean { return state.hidden; } });
    vi.stubGlobal('location', { href: 'https://play.example.test/play/sumo/' });
    vi.stubGlobal('navigator', { userAgent: 'SmartTV/10' });
    vi.stubGlobal(
      'XMLHttpRequest',
      class {
        url = '';
        open(_method: string, url: string): void {
          this.url = url;
        }
        setRequestHeader(): void {}
        send(body: string): void {
          posts.push({ url: this.url, body });
        }
      },
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const read = (): { canvas: string; tier: number } => ({ canvas: '960×540', tier: 2 });

  it('posts a heartbeat while the switch is on', () => {
    const trace = createTrace(read);
    trace.feed(100); // ten frames a second
    vi.advanceTimersByTime(3000);
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe('/__errors');
    const body = JSON.parse(posts[0].body) as { kind: string; page: string; text: string };
    expect(body.kind).toBe('trace');
    expect(body.page).toContain('/play/sumo/');
    expect(body.text).toBe('10 fps · 100.0 ms · gaps >65:100% · canvas 960×540 · tier 2');
    trace.stop();
  });

  it('keeps beating, and carries the newest frame rate', () => {
    const trace = createTrace(read);
    trace.feed(100);
    vi.advanceTimersByTime(3000);
    for (let i = 0; i < 200; i++) trace.feed(50); // settle at twenty frames a second
    vi.advanceTimersByTime(3000);
    expect(posts).toHaveLength(2);
    expect(posts[1].body).toContain('20 fps');
    trace.stop();
  });

  it('carries how long the page took over its own frames, counted afresh each beat', () => {
    const trace = createTrace(read);
    trace.feed(20);
    trace.work(2);
    trace.work(6);
    vi.advanceTimersByTime(3000);
    expect(posts[0].body).toContain('js 4.0 ms, worst 6 · gaps');
    vi.advanceTimersByTime(3000);
    expect(posts[1].body).not.toContain('js ');
    trace.stop();
  });

  it('is silent while the switch is off', () => {
    state.debug = false;
    const trace = createTrace(read);
    trace.feed(16);
    vi.advanceTimersByTime(9000);
    expect(posts).toHaveLength(0);
    trace.stop();
  });

  it('is silent while the tab is hidden', () => {
    state.hidden = true;
    const trace = createTrace(read);
    trace.feed(16);
    vi.advanceTimersByTime(3000);
    expect(posts).toHaveLength(0);
    trace.stop();
  });

  it('stops when asked to', () => {
    const trace = createTrace(read);
    trace.feed(16);
    vi.advanceTimersByTime(3000);
    expect(posts).toHaveLength(1);
    trace.stop();
    vi.advanceTimersByTime(9000);
    expect(posts).toHaveLength(1);
  });
});