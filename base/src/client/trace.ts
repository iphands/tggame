/**
 * The perf heartbeat: while the DEBUG switch is on, the page posts a line of its own numbers —
 * frame rate, canvas size, picture step, round trip — to the shelf's log catcher, the same door
 * the error reporter uses (`/__errors`). In the container that log is `docker logs`, which is how
 * a page far from a console — a TV, say — gets measured instead of photographed: the frames it
 * manages, the pixels it paints and the line it is on, read off the server instead of off the screen.
 *
 * It rides the same switch as the errors: debug off, silence. A heartbeat is a nicety, so nothing
 * here may throw into the page it is measuring.
 */
import { clock } from './clock.js';
import { createFpsLine } from './fps.js';

/** The key the DEBUG switch and the inline reporter read and write; it must keep matching. */
const KEY = 'page-error-debug';
/** How often the heartbeat posts while the switch is on. */
const BEAT_MS = 3000;

function debugOn(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** What one heartbeat carries, as a line for the log. */
export type TraceRead = { canvas: string; tier: number };

/** One heartbeat's words: the smoothed frame rate, then what the picture and the line look like. */
export function traceLine(n: { fps: string; canvas: string; tier: number; rtt: number; jitter: number; gaps?: string }): string {
  const net = n.rtt > 0 ? ` · rtt ${n.rtt.toFixed(0)} ± ${n.jitter.toFixed(0)} ms` : '';
  return `${n.fps || '…'}${n.gaps ? ` · ${n.gaps}` : ''} · canvas ${n.canvas} · tier ${n.tier}${net}`;
}

/** Gaps between frames are sorted by these, in ms: up to one refresh of a 50 Hz screen, up to two, up to three, and longer. */
const GAP_EDGES = [25, 45, 65];

/**
 * How the gaps between frames since the last beat were shared out, as `gaps ≤25:90% ≤45:8% …`.
 * A frame rate is a mean, and a screen shows no means: it shows a frame for one of its refreshes
 * or for two. A page that needs 21 ms a frame on a 50 Hz screen and one that needs 39 both read
 * "25 fps"; this is what tells a screen that nearly keeps up from one that never does.
 */
export function gapsLine(counts: number[]): string {
  const all = counts.reduce((a, b) => a + b, 0);
  if (!all) return '';
  const parts: string[] = [];
  counts.forEach((n, i) => {
    if (n) parts.push(`${i < GAP_EDGES.length ? `≤${GAP_EDGES[i]}` : `>${GAP_EDGES[GAP_EDGES.length - 1]}`}:${Math.round((100 * n) / all)}%`);
  });
  return `gaps ${parts.join(' ')}`;
}

/**
 * The heartbeat for one screen. `read` is asked at each beat for what only that screen knows (its
 * canvas and its picture step); the frame rate is fed per frame and the line is read off the
 * shared clock. `feed` takes the raw gap between frames, never a clamped dt.
 */
export function createTrace(read: () => TraceRead): { feed: (dtMs: number) => void; stop: () => void } {
  const fps = createFpsLine();
  let lastFps = '';
  const gaps = GAP_EDGES.map(() => 0).concat(0);
  const beat = (): void => {
    const shared = gapsLine(gaps);
    gaps.fill(0);
    // a hidden tab's frames mean nothing, and the switch may have gone off since the last beat
    if (!debugOn() || (typeof document !== 'undefined' && document.hidden)) return;
    const r = read();
    post(traceLine({ fps: lastFps, gaps: shared, canvas: r.canvas, tier: r.tier, rtt: clock.rtt, jitter: clock.jitter }));
  };
  const timer = setInterval(beat, BEAT_MS);
  return {
    feed(dtMs: number): void {
      lastFps = fps(dtMs);
      // (a stall or a hidden tab is not a frame)
      if (dtMs > 0 && dtMs < 2000) {
        let i = 0;
        while (i < GAP_EDGES.length && dtMs > GAP_EDGES[i]) i++;
        gaps[i] += 1;
      }
    },
    stop(): void {
      clearInterval(timer);
    },
  };
}

/** One line to the shelf's log catcher. The log is a nicety: never let it break the page. */
function post(text: string): void {
  try {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/__errors', true);
    xhr.setRequestHeader('content-type', 'text/plain');
    xhr.send(JSON.stringify({ kind: 'trace', at: new Date().toISOString(), page: location.href, ua: navigator.userAgent, text }));
  } catch {
    /* no console, no network, no log: the game goes on */
  }
}