import type { ClientMessage } from '../../shared/src/protocol';
import type { PlayerView, StateView } from '../../shared/src/types';
import { watchPref } from '@tggame/base/client/watch';
import { partyStore } from '@tggame/base/party/store';
import { getItem, savedBits, setItem } from '@tggame/base/client/storage';

/** Everything the client knows about the game's state. Screens read this and re-render when `main.ts` says so. */
export const { store, wire, send, refresh, player, me, nameOf, isHost } = partyStore<StateView, PlayerView, null, ClientMessage>()({});

export const isSeated = (): boolean => !!me() && !me()!.spectator;

/** Small persisted bits. */
export const saved = savedBits('lb');

/** Steer by swiping instead of tapping? Remembered on this device. */
export const swipes = {
  get: (): boolean => getItem('lb-swipe') === '1',
  set: (on: boolean): void => setItem('lb-swipe', on ? '1' : null),
};

/** Is this screen only watching (a TV)? Remembered, and settable with `?watch=1`. */
export const watching = watchPref('lb');
