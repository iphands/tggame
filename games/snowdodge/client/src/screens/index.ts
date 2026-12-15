import { store } from '../store';
import { finaleScreen } from './finale';
import { lobbyScreen } from './lobby';
import { playScreen } from './play';
import { roundScreen } from './round';
import type { Screen } from '@tggame/base/party/shell';

export type { Screen };

/**
 * Which screen the current state calls for. A new key means "tear down and rebuild"; the same
 * key means "update in place". Each round gets a fresh play screen.
 */
export function screenKey(): string {
  const s = store.state;
  if (!s) return 'join';
  if (s.phase === 'lobby') return 'lobby';
  if (s.phase === 'finale') return `finale:${s.game}`;
  if (s.phase === 'roundover') return `round:${s.game}:${s.round}`;
  return `play:${s.game}:${s.round}`;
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

/** Round wins as pips: `wins` filled, out of the number that takes the match. */
export function pips(wins: number, of: number): string {
  return '●'.repeat(Math.min(of, wins)) + '○'.repeat(Math.max(0, of - wins));
}
