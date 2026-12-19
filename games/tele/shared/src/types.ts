import type { Drawing } from '@tggame/base/party/draw/kit';
import type { SeatView } from '@tggame/base/party/types';

export type { Drawing, Stroke } from '@tggame/base/party/draw/kit';

export type Phase = 'lobby' | 'pick' | 'draw' | 'guess' | 'reveal' | 'finale';

/** One page of a sketchbook. `skipped` pages were filled in by the host skipping a stalled player. */
export type Page =
  | { kind: 'word'; text: string; by: string; skipped?: boolean }
  | { kind: 'drawing'; strokes: Drawing; by: string; skipped?: boolean };

/** A person at the table. `spectator`: Joined mid-game: watching until the next one. */
export type PlayerView = SeatView & {
  /** Has handed in this turn's page. */
  done: boolean;
};

/** What a player has to do right now. This is the only secret a client ever holds. */
export type Task =
  | { kind: 'pick'; card: string[] }
  | { kind: 'draw'; word: string; from: string }
  | { kind: 'guess'; strokes: Drawing; from: string };

export type RevealView = {
  /** Index of the book being read aloud. */
  book: number;
  /** How many of its pages are face up. */
  shown: number;
  pageCount: number;
  ownerId: string;
};

/** A finished player shouting at a slow one. Everyone at the table sees it. */
export type Heckle = {
  /** Goes up with every heckle, so clients can tell a new one from the one they have shown. */
  seq: number;
  targetId: string;
  byId: string;
  text: string;
  /** 1 (nudge) to 3 (the whole table yelling). */
  level: number;
};

export type Order = 'fixed' | 'round' | 'turn';
export type Settings = { order: Order };

/** Public, per-player game state. Never contains pages; those arrive separately once revealed. */
export type StateView = {
  /** Increments every time a game starts; clients drop cached pages when it changes. */
  game: number;
  phase: Phase;
  /** 0 = picking words, then 1..turns. */
  turn: number;
  turns: number;
  selfId: string;
  hostId: string | null;
  players: PlayerView[];
  /** Ids of the players in this game, in passing order (book `i` belongs to `seats[i]`). */
  seats: string[];
  /** True when this player has handed in the current turn. */
  submitted: boolean;
  reveal: RevealView | null;
  /** `"book:page"` → heart count. */
  hearts: Record<string, number>;
  /** Keys this player has hearted. */
  myHearts: string[];
  /** The latest heckle of this turn, if any. */
  heckle: Heckle | null;
  /** Server time (epoch ms) from which this player may heckle again; 0 if they have not heckled this game. */
  heckleReadyAt: number;
  settings: Settings;
};

/** A page that has become visible to a player. */
export type PageRef = { book: number; index: number; page: Page };
