import { wsUrl } from '@tggame/base/client/net';

/** The Vite dev server (port 5175) talks to the game server on :8092; see `wsUrl`. */
export const defaultWsUrl = (loc: Parameters<typeof wsUrl>[0]): string => wsUrl(loc, '5175', 8092);
