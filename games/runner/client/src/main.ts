import './prefs';
import { startPlatformer } from '@tggame/base/platformer/client/start';
import { initLobbyDom, renderLobby, showScreen } from './lobby';
import { defaultWsUrl } from './net';
import { store, onSnapshot, resetPrediction } from './store';
import { BootScene } from './scenes/BootScene';
import { LobbyScene } from './scenes/LobbyScene';
import { ArenaScene } from './scenes/ArenaScene';
import { HudScene } from './scenes/HudScene';

startPlatformer({
  url: defaultWsUrl(window.location),
  debugName: 'runner',
  store,
  onSnapshot,
  resetPrediction,
  initLobbyDom,
  renderLobby,
  showScreen,
  onOther: (msg) => {
    if (msg.type !== 'records') return;
    store.records = msg.records;
    renderLobby();
  },
  scenes: [BootScene, LobbyScene, ArenaScene, HudScene], // Hud renders above Arena
});
