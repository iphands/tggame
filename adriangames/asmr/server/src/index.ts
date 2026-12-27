/**
 * Soft Sounds is played alone and every sound is made live in the browser, so the server
 * only hands out the page and answers `/health` for the landing page. No game state,
 * no messages, nothing uploaded.
 */
import { createGameServer } from '@tggame/base/server/http';

const PORT = Number(process.env.PORT ?? 8104);

const { server, wss, listen } = createGameServer({
  title: 'Soft Sounds',
  port: PORT,
  devPort: 5199,
  bg: '#2b2340',
  fg: '#efe9ff',
  maxPayload: 1024,
  health: () => ({ phase: 'play' }),
});

// This game never opens a socket, so nobody gets to.
wss.close();

// The page may load and talk to its own files only, and no other site may frame it.
const HEADERS = {
  'content-security-policy':
    "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};
server.prependListener('request', (_req, res) => {
  for (const [name, value] of Object.entries(HEADERS)) res.setHeader(name, value);
});

listen();
