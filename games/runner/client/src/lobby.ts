/** DOM overlay: join screen, lobby panels, in-game buttons, connection pill. The workings are shared. */
import { MATCH } from '../../shared/src/constants';
import { LEVELS, levelAt } from '../../shared/src/levels';
import { raceTime } from './view/hud';
import { store } from './store';
import { platformerLobby } from '@tggame/base/platformer/client/lobbyDom';

export type { Screen } from '@tggame/base/platformer/client/lobbyDom';

export const { showScreen, syncRestartButton, syncGfxButton, syncMuteButton, initLobbyDom, renderLobby } = platformerLobby({
  store,
  levelCount: LEVELS.length,
  levelAt: (i) => levelAt(i),
  capacity: MATCH.capacity,
  texts: {
    full: 'Game is full (16 players)',
    waiting: 'Waiting for runners. Add a bot or press START to practice.',
  },
  // who to beat on this course
  extra: (snap) => {
    const best = store.records[levelAt(snap.nextLevel).id];
    const bestText = best ? `🏆 Best: ${best.name}${best.bot ? ' 🤖' : ''}  ${raceTime(best.timeMs)}` : '🏆 No finisher yet. Be the first!';
    const bestEl = document.getElementById('lvl-best');
    if (bestEl && bestEl.textContent !== bestText) {
      bestEl.textContent = bestText;
      bestEl.classList.toggle('open', !best);
    }
  },
});
