import type { SnapshotMessage } from '../../shared/src/protocol';
import type { Fx, PlayerState, Records } from '../../shared/src/types';
import type { GameClient } from './net';
import { platformerStore } from '@tggame/base/platformer/client/store';
import { Predictor } from './predict';

/** Mutable state shared by the network client, the Phaser scenes and the DOM overlay. Our own runner is `predictor`. */
export const { store, onSnapshot, resetPrediction, selfState } = platformerStore<SnapshotMessage, Fx, PlayerState, GameClient>()((onFx) => new Predictor(onFx), {
  /** Best finishing time on each course, by course id. */
  records: {} as Records,
});
