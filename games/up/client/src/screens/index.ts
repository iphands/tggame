import type { Screen } from '@tggame/base/party/shell';
import { store } from '../store';
import { finaleScreen } from './finale';
import { lobbyScreen } from './lobby';
import { playScreen } from './play';

export type { Screen };

/** Which screen the state calls for. A new key means "tear down and rebuild"; the same key, "update in place". */
export function screenKey(): string {
  const s = store.state;
  if (!s) return 'join';
  return s.phase === 'lobby' ? 'lobby' : s.phase === 'finale' ? `finale:${s.game}` : `play:${s.game}`;
}

export function makeScreen(key: string): Screen {
  const kind = key.split(':')[0];
  return kind === 'lobby' ? lobbyScreen() : kind === 'finale' ? finaleScreen() : playScreen();
}
