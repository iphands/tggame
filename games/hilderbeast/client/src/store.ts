import type { ClientMessage } from '../../shared/src/protocol';
import type { PlayerView, StateView } from '../../shared/src/types';
import { glPref } from '@tggame/base/client/gl/pref';
import { watchPref } from '@tggame/base/client/watch';
import { partyStore } from '@tggame/base/party/store';
import { savedBits } from '@tggame/base/client/storage';

/** Everything the client knows about the game's state. Screens read this and re-render when `main.ts` says so. */
export const { store, wire, send, refresh, player, me, nameOf, isHost, isSeated } = partyStore<StateView, PlayerView, null, ClientMessage>()({});

/** Small persisted bits. */
export const saved = savedBits('hb');

/** Is this screen only watching (a TV)? Remembered, and settable with `?watch=1`. */
export const watching = watchPref('hb');

/** Should the GPU draw the house (`gl/renderer.ts`)? Off unless asked for with `?gl=1`, and remembered. */
export const glWanted = glPref('hb');
