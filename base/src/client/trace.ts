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

/** What one heartbeat carries, as a line for the log. `phases` is the screen's own: where its frame's milliseconds go. */
export type TraceRead = { canvas: string; tier: number; phases?: string };

/** One heartbeat's words: the smoothed frame rate, then the picture and the line, then where the ms went. */
export function traceLine(n: { fps: string; canvas: string; tier: number; rtt: number; jitter: number; phases?: string }): string {
  const net = n.rtt > 0 ? ` · rtt ${n.rtt.toFixed(0)} ± ${n.jitter.toFixed(0)} ms` : '';
  const phases = n.phases ? ` · ${n.phases}` : '';
  return `${n.fps || '…'} · canvas ${n.canvas} · tier ${n.tier}${net}${phases}`;
}

/**
 * The heartbeat for one screen. `read` is asked at each beat for what only that screen knows (its
 * canvas and its picture step); the frame rate is fed per frame and the line is read off the
 * shared clock. `feed` takes the raw gap between frames, never a clamped dt.
 */
export function createTrace(read: () => TraceRead): { feed: (dtMs: number) => void; stop: () => void } {
  const fps = createFpsLine();
  let lastFps = '';
  const beat = (): void => {
    // a hidden tab's frames mean nothing, and the switch may have gone off since the last beat
    if (!debugOn() || (typeof document !== 'undefined' && document.hidden)) return;
    const r = read();
    post(traceLine({ fps: lastFps, canvas: r.canvas, tier: r.tier, rtt: clock.rtt, jitter: clock.jitter, phases: r.phases }));
  };
  const timer = setInterval(beat, BEAT_MS);
  return {
    feed(dtMs: number): void {
      lastFps = fps(dtMs);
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