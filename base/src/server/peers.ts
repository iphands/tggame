/** The sockets of a game server: what every game does with them before its own messages begin. */
import { WebSocket, type WebSocketServer } from 'ws';

/** A table nobody is connected to goes back to an empty lobby after this long. */
export const ABANDON_MS = 90_000;

/** What every game keeps per socket. A game adds its own fields. */
export type Peer = {
  /** The player this socket is, once it has joined. */
  id: string | null;
  /** Messages it may still send this second. */
  budget: number;
};

export function send(ws: WebSocket, msg: unknown): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

/**
 * Send an envelope `{"type":<type>,"<type>":<payload>}` where `payload` is the already-serialized
 * JSON of the payload. The games compare that string against the last one they sent, so the
 * payload is never re-serialized here. Callers must pass `JSON.stringify(...)` output —
 * anything else is dropped rather than sent.
 */
export function sendEnvelope(ws: WebSocket, type: string, payload: string): void {
  if (ws.readyState !== WebSocket.OPEN || typeof payload !== 'string' || payload.length === 0) return;
  ws.send(`{"type":"${type}","${type}":${payload}}`);
}

/** A seat reclaimed from another socket (a second tab, or a reconnect racing the old one's close): that one lets go. */
export function reclaimSeat<P extends { id: string | null }>(peers: Map<WebSocket, P>, peer: P, id: string): void {
  for (const [otherWs, other] of peers) {
    if (other !== peer && other.id === id) {
      other.id = null;
      otherWs.close(4000, 'replaced');
    }
  }
}

type Table = { humansConnected(): number; players: { size: number }; reset(): void };

/**
 * An abandoned table (everyone closed the tab) must not strand the next visitor in a dead game.
 * Returns the check to run whenever who is connected may have changed.
 */
export function abandonWatch(game: Table, ms = ABANDON_MS): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return () => {
    const empty = game.humansConnected() === 0 && game.players.size > 0;
    if (!empty) {
      if (timer) clearTimeout(timer);
      timer = null;
    } else if (!timer) {
      timer = setTimeout(() => {
        timer = null;
        if (game.humansConnected() === 0) game.reset();
      }, ms);
    }
  };
}

export type PumpOptions<M, P extends Peer> = {
  peers: Map<WebSocket, P>;
  /** Max messages a socket may send per second before extras are dropped. */
  budgetPerSec: number;
  /**
   * How much unused budget a socket may save up (a second's worth, unless told). A line that
   * stalls lets go of everything at once: a game where each message is a piece of something, and
   * a lost one leaves a hole, allows for the longest stall it means to survive. The rate over
   * time stays `budgetPerSec`.
   */
  burst?: number;
  /** The game's own check of a parsed message. */
  isMessage: (msg: unknown) => msg is M;
  /** A new socket's peer, less the two fields every peer has. */
  open: () => Omit<P, keyof Peer>;
  /** A message that parsed, passed `isMessage` and was within budget. */
  message: (ws: WebSocket, peer: P, msg: M) => void;
  /** The socket closed or failed. Called once; `peer.id` is cleared afterwards. */
  closed: (peer: P) => void;
};

/**
 * Takes messages off every socket: the budget, the parse, the game's check, then the game's
 * handler. The handlers are bound here, once; per message nothing is looked up.
 */
export function pump<M, P extends Peer>(wss: WebSocketServer, opts: PumpOptions<M, P>): void {
  const { peers, budgetPerSec, burst = budgetPerSec, isMessage, open, message, closed } = opts;

  wss.on('connection', (ws) => {
    const peer = { ...open(), id: null, budget: burst } as P;
    peers.set(ws, peer);

    ws.on('message', (raw) => {
      if (peer.budget <= 0) return;
      peer.budget--;
      let msg: unknown;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (isMessage(msg)) message(ws, peer, msg);
    });

    const drop = (): void => {
      if (!peers.delete(ws)) return;
      closed(peer);
      peer.id = null;
    };
    ws.on('close', drop);
    ws.on('error', drop);
  });

  setInterval(() => {
    for (const peer of peers.values()) peer.budget = Math.min(burst, peer.budget + budgetPerSec);
  }, 1000);
}
