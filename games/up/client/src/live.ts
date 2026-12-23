/** The tower as the page knows it right now, fed by `snap` messages; the play screen reads it every frame. */
import { SnapshotBuffer, lerp } from '@tggame/base/client/interp';
import { TICK_MS } from '../../shared/src/constants';
import type { SnapMessage } from '../../shared/src/protocol';
import { build, newDeck, setDeck, type Deck } from '../../shared/src/tower';
import { C_YARN, type Fx, type StateView } from '../../shared/src/types';
import { Predictor } from './predict';

export type CatView = { id: string; x: number; y: number; vy: number; flags: number; on: number; item: number };
export type View = { tick: number; cats: CatView[] };

export const live = {
  buffer: new SnapshotBuffer<SnapMessage>(),
  snap: null as SnapMessage | null,
  /** What our own cat did, the moment it is predicted. */
  onDid: null as ((did: number) => void) | null,
  /** The server does not know what we are holding (a new connection): say so again. */
  resend: false,
  /** What has happened to everybody, with the tick it was told at: played when the picture gets there. */
  news: [] as { k: number; fx: Fx }[],
  /** The tower for a screen that only watches (a player's is the predictor's own). */
  deck: newDeck(build([0, 0, 0])),
};
export const pred = new Predictor(live.deck.tower, (did) => live.onDid?.(did));

/** The sim time of a snapshot that would arrive right now: what the predictor stamps and draws against. null before the first. */
export const edgeNow = (now: number): number | null => live.buffer.simTime(now);

export function clearLive(): void {
  live.buffer.clear();
  live.snap = null;
  live.resend = true;
  live.news = [];
  pred.reset();
}

/** The game's state: another round is another tower. */
let built = '';
export function onState(s: StateView): void {
  const key = `${s.game}:${s.tower.join()}:${s.boxes}`;
  if (key === built) return;
  built = key;
  clearLive();
  const tower = build(s.tower);
  live.deck = newDeck(tower, s.boxes);
  pred.setTower(tower, s.boxes);
}

export function onSnap(msg: SnapMessage): void {
  live.snap = msg;
  live.buffer.push(msg, performance.now());
  // (after a stall several arrive together: the predictor keeps only the newest)
  pred.jitterMs = live.buffer.jitterMs;
  pred.onSnapshot(msg);
  for (const fx of msg.fx) live.news.push({ k: msg.k, fx });
  if (live.news.length > 60) live.news.splice(0, live.news.length - 60);
}

/** The tower as somebody who only watches sees it, at this tick. */
export function deckAt(tick: number): Deck {
  const { deck, snap } = live;
  if (snap) {
    deck.crumbs = new Map(snap.crumbs);
    deck.ropes = snap.ropes;
  }
  setDeck(deck, Math.floor(tick), TICK_MS);
  return deck;
}

/** Everybody between the two snapshots that bracket the render time, and the tick that is. */
export function viewNow(now: number): View | null {
  const br = live.buffer.bracket(now);
  if (!br) return null;
  const { a, b, alpha } = br;
  const was = new Map(a.cats.map((c) => [c[0], c]));
  const span = Math.max(1, b.simTimeMs - a.simTimeMs) / 1000;
  const cats = b.cats.map((q): CatView => {
    const p = was.get(q[0]) ?? q;
    // (it was put there: back in its box, say)
    const far = Math.hypot(p[1] - q[1], p[2] - q[2]) > (q[3] & C_YARN ? 400 : 190);
    return { id: q[0], x: far ? q[1] : lerp(p[1], q[1], alpha), y: far ? q[2] : lerp(p[2], q[2], alpha), vy: far ? 0 : (q[2] - p[2]) / span, flags: q[3], on: q[4], item: q[5] };
  });
  return { tick: lerp(a.simTimeMs, b.simTimeMs, alpha) / TICK_MS, cats };
}
