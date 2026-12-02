import type { ReleaseMessage, ServerMessage, SnapshotMessage } from '../../shared/src/protocol';
import { wsUrl } from '@tggame/base/client/net';
import type { ConnectionStatus, PlatformerClient } from '@tggame/base/platformer/client/net';

export type { ConnectionStatus };

/** The Vite dev server (port 5173) talks to the game server on :8090; see `wsUrl`. */
export const defaultWsUrl = (loc: Parameters<typeof wsUrl>[0]): string => wsUrl(loc, '5173', 8090);

/** This game's socket. */
export type GameClient = PlatformerClient<ReleaseMessage, ServerMessage, SnapshotMessage>;
