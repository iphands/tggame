/**
 * Painting Palooza is played alone and everything the player paints stays in their browser, so
 * the server only hands out the page and answers `/health` for the landing page. No game state,
 * no messages, nothing uploaded.
 */
import { createGameServer } from '@tggame/base/server/http';

const PORT = Number(process.env.PORT ?? 8105);

const { server, wss, listen } = createGameServer({
  title: 'Painting Palooza',
  port: PORT,
  devPort: 5201,
  bg: '#fff6ec',
  fg: '#3a2340',
  maxPayload: 1024,
  health: () => ({ phase: 'play' }),
});

// This game never opens a socket, so nobody gets to.
wss.close();

listen();
