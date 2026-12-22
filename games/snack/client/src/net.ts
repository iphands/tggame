import { wsUrl } from '@tggame/base/client/net';

/** The Vite dev server (port 5185) talks to the game server on :8102; see `wsUrl`. */
export const defaultWsUrl = (loc: Parameters<typeof wsUrl>[0]): string => wsUrl(loc, '5185', 8102);
