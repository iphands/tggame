import { store } from '../store';
import { finaleScreen } from './finale';
import { lobbyScreen } from './lobby';
import { playScreen } from './play';
import { roundScreen } from './round';
import type { Screen } from '@tggame/base/party/shell';

export type { Screen };

/**
 * Which screen the current state calls for. A new key means "tear down and rebuild"; the same
 * key means "update in place". Each go at a night gets a fresh play screen.
 */
export function screenKey(): string {
  const s = store.state;
  if (!s) return 'join';
  if (s.phase === 'lobby') return 'lobby';
  if (s.phase === 'finale') return `finale:${s.game}`;
  if (s.phase === 'roundover') return `round:${s.game}:${s.tries}`;
  return `play:${s.game}:${s.tries}`;
}

export function makeScreen(key: string): Screen {
  switch (key.split(':')[0]) {
    case 'lobby':
      return lobbyScreen();
    case 'finale':
      return finaleScreen();
    case 'round':
      return roundScreen();
    default:
      return playScreen();
  }
}
