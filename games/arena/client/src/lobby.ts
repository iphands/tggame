/** DOM overlay: join screen, lobby panels, in-game buttons, connection pill. The workings are shared. */
import { MATCH } from '../../shared/src/constants';
import { LEVELS, levelAt } from '../../shared/src/levels';
import { store } from './store';
import { platformerLobby } from '@tggame/base/platformer/client/lobbyDom';

export type { Screen } from '@tggame/base/platformer/client/lobbyDom';

export const { showScreen, syncRestartButton, syncGfxButton, syncMuteButton, initLobbyDom, renderLobby } = platformerLobby({
  store,
  levelCount: LEVELS.length,
  levelAt,
  capacity: MATCH.capacity,
  texts: {
    full: 'Arena is full (16 players)',
    waiting: 'Waiting for challengers. Add a bot or press START to practice.',
  },
});
