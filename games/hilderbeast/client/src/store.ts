import type { ClientMessage } from '../../shared/src/protocol';
import type { PlayerView, StateView } from '../../shared/src/types';
import { watchPref } from '@tggame/base/client/watch';
import { partyStore } from '@tggame/base/party/store';
import { getItem, savedBits, setItem } from '@tggame/base/client/storage';
import { isLook } from '../../shared/src/constants';

/** Everything the client knows about the game's state. Screens read this and re-render when `main.ts` says so. */
export const { store, wire, send, refresh, player, me, nameOf, isHost, isSeated } = partyStore<StateView, PlayerView, null, ClientMessage>()({});

/** Small persisted bits. */
export const saved = savedBits('hb');

/** The Cousin this player chose to look like, sent again on every connection; null until they have chosen. */
export const savedLook = {
  get: (): number | null => {
    const n = Number(getItem('hb-look') ?? NaN);
    return isLook(n) ? n : null;
  },
  set: (n: number) => setItem('hb-look', String(n)),
};

/** Is this screen only watching (a TV)? Remembered, and settable with `?watch=1`. */
export const watching = watchPref('hb');
