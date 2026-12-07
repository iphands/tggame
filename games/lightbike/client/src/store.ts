import { glPref } from '@tggame/base/client/gl/pref';
import type { ClientMessage } from '../../shared/src/protocol';
import type { PlayerView, StateView } from '../../shared/src/types';
import { watchPref } from '@tggame/base/client/watch';
import { partyStore } from '@tggame/base/party/store';
import { getItem, savedBits, setItem } from '@tggame/base/client/storage';

/** Everything the client knows about the game's state. Screens read this and re-render when `main.ts` says so. */
export const { store, wire, send, refresh, player, me, nameOf, isHost, isSeated } = partyStore<StateView, PlayerView, null, ClientMessage>()({});

/** Small persisted bits. */
export const saved = savedBits('lb');

/** Steer by swiping instead of tapping? Remembered on this device. */
export const swipes = {
  get: (): boolean => getItem('lb-swipe') === '1',
  set: (on: boolean): void => setItem('lb-swipe', on ? '1' : null),
};

/** Is this screen only watching (a TV)? Remembered, and settable with `?watch=1`. */
export const watching = watchPref('lb');

/** Should the GPU draw the floor (`gl/renderer.ts`)? Only where this screen asked: the lobby's switch or `?gl=1`, remembered. */
export const glWanted = glPref('lb');
