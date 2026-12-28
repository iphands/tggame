/**
 * Hair Hut is a local salon toy. The server only hands out the page and answers `/health`;
 * hair, colour and customer choices stay in the browser. No sockets or uploads.
 */
import { createGameServer } from '@tggame/base/server/http';

const PORT = Number(process.env.PORT ?? 8106);

const { server, wss, listen } = createGameServer({
  title: 'Hair Hut',
  port: PORT,
  devPort: 5202,
  bg: '#fff0f7',
  fg: '#573b55',
  maxPayload: 1024,
  health: () => ({ phase: 'play', players: 1 }),
});

// There is no game socket: close the base server's unused WebSocket endpoint.
wss.close();

// Keep the page and its own files separate from other sites.
server.prependListener('request', (_req, res) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
});

listen();
