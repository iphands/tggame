/**
 * This game is played alone and everything the player does stays in their browser, so the server
 * only hands out the page and answers `/health` for the landing page.
 */
import { createGameServer } from '@tggame/base/server/http';

const PORT = Number(process.env.PORT ?? 8098);

const { listen } = createGameServer({
  title: 'Draw by Number',
  port: PORT,
  devPort: 5181,
  bg: '#fffaf0',
  fg: '#1f2440',
  maxPayload: 1024,
  health: () => ({ phase: 'play' }),
});

listen();
