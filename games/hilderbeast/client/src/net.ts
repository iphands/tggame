import { wsUrl } from '@tggame/base/client/net';

/** The Vite dev server (port 5180) talks to the game server on :8097; see `wsUrl`. */
export const defaultWsUrl = (loc: Parameters<typeof wsUrl>[0]): string => wsUrl(loc, '5180', 8097);
