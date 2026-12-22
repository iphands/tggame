/** A platformer's socket: joining, snapshots, and held buttons sent only when they change. */
import { SocketClient, type ConnectionStatus } from '../../client/net.js';
import type { CoreClientMessage, Stamp } from '../protocol.js';

export type { ConnectionStatus };

export type PlatformerClientOptions<S, Snap> = {
  name: string;
  url: string;
  onWelcome?: (selfId: string, token: string) => void;
  /** Say the name again after joining: the seat behind the token may still go by an older one. */
  renamed?: boolean;
  /** The seat token of an earlier welcome, if any: a reconnect gets the same body back with it. */
  token?: () => string | undefined;
  /** True for a screen that only watches: asked at every join. */
  watch?: () => boolean;
  onSnapshot?: (snap: Snap) => void;
  onRenamed?: (id: string, name: string) => void;
  /** Anything else the server says (a game's own messages). */
  onOther?: (msg: S) => void;
  onStatus?: (status: ConnectionStatus) => void;
  /** The socket opened (again): whatever was known about the old connection is void. */
  onOpen?: () => void;
};

/** Auto-reconnects and re-joins under the same name. `X`: client messages of the game's own. */
export class PlatformerClient<X extends { type: string }, S extends { type: string }, Snap> extends SocketClient<CoreClientMessage | X, S> {
  private lastInput = '';
  private lastInputAt = 0;

  private readonly onOpen?: () => void;

  constructor(opts: PlatformerClientOptions<S, Snap>) {
    super({
      url: opts.url,
      name: opts.name,
      renamed: opts.renamed,
      token: opts.token,
      watch: opts.watch,
      onStatus: opts.onStatus,
      onMessage: (msg) => {
        if (msg.type === 'snapshot') opts.onSnapshot?.(msg as unknown as Snap);
        else if (msg.type === 'welcome') {
          const m = msg as unknown as { selfId: string; token: string };
          opts.onWelcome?.(m.selfId, m.token);
        } else if (msg.type === 'renamed') {
          const m = msg as unknown as { id: string; name: string };
          opts.onRenamed?.(m.id, m.name);
        } else opts.onOther?.(msg);
      },
    });
    this.onOpen = opts.onOpen;
  }

  protected override opened(): void {
    this.lastInput = '';
    this.onOpen?.();
  }

  /**
   * Let go of everything (the tab was hidden: its keys can no longer be seen coming up, and the
   * server would run our body on with the last thing it heard).
   */
  releaseAll(): void {
    this.lastInput = '';
    this.send({ type: 'input', left: false, right: false, jump: false });
  }

  /**
   * Send held-button state when it changes, plus a heartbeat every 400 ms so
   * a held key survives server-side resets (new round) and dropped messages.
   * `stamp` is asked for only when something is really sent.
   */
  sendInput(input: { left: boolean; right: boolean; jump: boolean }, stamp?: () => Stamp): void {
    const key = `${+input.left}${+input.right}${+input.jump}`;
    const now = performance.now();
    if (key === this.lastInput && now - this.lastInputAt < 400) return;
    this.lastInput = key;
    this.lastInputAt = now;
    // stamped with the tick it is for, when the prediction is running (see `stamps.ts`)
    this.send({ type: 'input', ...input, ...stamp?.() });
  }
}
