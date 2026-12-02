import { ORDERS } from './constants.js';
import type { Order, PageRef, StateView, Task } from './types.js';
import { LOBBY_NO_ARGS, isLobbyMessage, type LobbyMessage } from '@tggame/base/party/protocol';

// ---- client → server

export type ClientMessage =
  | LobbyMessage
  | { type: 'settings'; order: Order }
  | { type: 'pick'; index: number }
  | { type: 'write'; text: string }
  | { type: 'draw'; strokes: unknown }
  | { type: 'guess'; text: string }
  | { type: 'skip'; playerId: string }
  | { type: 'heckle'; playerId: string }
  | { type: 'next' }
  | { type: 'heart'; book: number; page: number };

// ---- server → client

export type ServerMessage =
  | { type: 'welcome'; selfId: string; token: string }
  | { type: 'full' }
  | { type: 'state'; state: StateView }
  | { type: 'task'; task: Task | null }
  | { type: 'pages'; game: number; pages: PageRef[] };

const NO_ARGS = new Set<string>([...LOBBY_NO_ARGS, 'next']);

const isIndex = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1000;

/** Shape check for anything a socket sends. Deeper validation (drawings, turn order) is the game's job. */
export function isClientMessage(x: unknown): x is ClientMessage {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as Record<string, unknown>;
  if (typeof m.type !== 'string') return false;
  if (NO_ARGS.has(m.type)) return true;
  switch (m.type) {
    case 'settings':
      return (ORDERS as readonly unknown[]).includes(m.order);
    case 'pick':
      return isIndex(m.index);
    case 'draw':
      return Array.isArray(m.strokes);
    case 'write':
    case 'guess':
      return typeof m.text === 'string' && m.text.length <= 400;
    case 'skip':
    case 'heckle':
      return typeof m.playerId === 'string' && m.playerId.length <= 16;
    case 'heart':
      return isIndex(m.book) && isIndex(m.page);
    default:
      return isLobbyMessage(m);
  }
}
