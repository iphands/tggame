import { isCard, type Card } from './cards.js';
import type { StateView, Task } from './types.js';
import { LOBBY_NO_ARGS, isLobbyMessage, type LobbyMessage } from '@tggame/base/party/protocol';

// ---- client → server

export type ClientMessage =
  | LobbyMessage
  | { type: 'settings'; rounds?: number }
  /** Pass one of your five cards to the left. */
  | { type: 'pass'; card: Card }
  /** Reach for a spoon. */
  | { type: 'grab' }
  /** Shout at whoever is slowest right now. */
  | { type: 'heckle' }
  /** Host: cut the result screen short. */
  | { type: 'skip' };

// ---- server → client

export type ServerMessage =
  /** `now` is the server clock, so clients can run timers that agree with it. */
  | { type: 'welcome'; selfId: string; token: string; now: number }
  | { type: 'full' }
  | { type: 'state'; state: StateView }
  | { type: 'task'; task: Task | null };

const NO_ARGS = new Set<string>([...LOBBY_NO_ARGS, 'grab', 'heckle', 'skip']);

/** Shape check for anything a socket sends. Deeper validation (whose card, which phase) is the game's job. */
export function isClientMessage(x: unknown): x is ClientMessage {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as Record<string, unknown>;
  if (typeof m.type !== 'string') return false;
  if (NO_ARGS.has(m.type)) return true;
  switch (m.type) {
    case 'settings':
      return m.rounds === undefined || typeof m.rounds === 'number';
    case 'pass':
      return isCard(m.card);
    default:
      return isLobbyMessage(m);
  }
}
