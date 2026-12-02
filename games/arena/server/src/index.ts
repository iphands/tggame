/** Arena's server: the game, and the one message that is arena's own. Everything else is shared. */
import { servePlatformer } from '@tggame/base/platformer/server/serve';
import { Game } from './sim/game.js';
import { isClientMessage, stampOf, type ReleaseMessage } from '../../shared/src/protocol.js';
import { MATCH } from '../../shared/src/constants.js';

const PORT = Number(process.env.PORT ?? 8090);

const game = new Game();

servePlatformer<ReleaseMessage>({
  game,
  title: 'Last Survivor Arena',
  port: PORT,
  devPort: 5173,
  capacity: MATCH.capacity,
  isMessage: isClientMessage,
  other: (id, msg) => {
    if (msg.type === 'release') game.release(id, stampOf(msg));
  },
});
