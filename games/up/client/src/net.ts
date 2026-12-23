import { wsUrl } from '@tggame/base/client/net';

/** The Vite dev server (port 5186) talks to the game server on :8103; see `wsUrl`. */
export const defaultWsUrl = (loc: Parameters<typeof wsUrl>[0]): string => wsUrl(loc, '5186', 8103);
