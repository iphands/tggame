/** What a platformer's page knows: shared by its socket, its Phaser scenes and its DOM overlay. */
import { clock } from '../../client/clock.js';
import { SnapshotBuffer } from '../../client/interp.js';
import type { ConnectionStatus } from '../../client/net.js';
import { netMeterShown, setNetExtra } from '../../client/netMeter.js';
import { QualityManager } from '../quality.js';
import { isMoveFx } from '../stamps.js';

type FxLike = { k: string };
type SnapLike<F, P> = { selfId: string; simTimeMs: number; fx: F[]; players: P[] };
/** What the store asks of a game's predictor (a `StampLead` with its replay). */
type PredictorLike<Snap> = {
  leadMs: number;
  jitterMs: number;
  late: number;
  corrections: number;
  lastCorrection: number;
  readonly active: boolean;
  seedLead(rttMs: number, jitterMs: number): void;
  onSnapshot(snap: Snap): void;
  reset(): void;
};

/**
 * Builds the store and what feeds it. `makePredictor` is given the sink for the effects our own
 * body causes in the prediction; `extra` holds the fields only this game has.
 */
export function platformerStore<Snap extends SnapLike<F, P>, F extends FxLike, P extends { id: string }, Client>() {
  return <Pred extends PredictorLike<Snap>, Extra extends object>(makePredictor: (onFx: (fx: F) => void) => Pred, extra: Extra) => {
    /** Mutable state shared by the network client, the Phaser scenes and the DOM overlay. */
    const store = {
      conn: 'connecting' as ConnectionStatus,
      selfId: null as string | null,
      name: '',
      joined: false,
      /** This screen only watches (a TV): it has no body of its own. */
      watching: false,
      client: null as Client | null,
      /** Most recent snapshot (HUD / phase decisions). */
      snapshot: null as Snap | null,
      /** Interpolation buffer (world rendering). */
      buffer: new SnapshotBuffer<Snap>(),
      /** Effects waiting for the render clock to reach their sim time. */
      fxQueue: [] as { t: number; fx: F }[],
      /** Effects our own body caused in the prediction: played at once. */
      localFx: [] as F[],
      /** Our own body, carried ahead of the snapshots (the game's `predict.ts`). */
      predictor: makePredictor((fx) => localFx(fx)),
      /** When each of our own shots was shown ahead of the server's word (local clock, ms). */
      ownShots: [] as number[],
      /** Has the predictor's lead been set from the measured line yet? */
      leadSeeded: false,
      touchMode: false,
      /** Graphics tier (set up at start-up from the saved setting). */
      quality: new QualityManager('auto'),
      ...extra,
    };

    /** Was this shot of ours already shown? (One shown and never confirmed is forgotten after a while.) */
    function takeOwnShot(): boolean {
      const now = performance.now();
      while (store.ownShots.length && now - store.ownShots[0] > 1500) store.ownShots.shift();
      return store.ownShots.shift() !== undefined;
    }

    function localFx(fx: F): void {
      store.localFx.push(fx);
      if (store.localFx.length > 40) store.localFx.shift();
    }

    /** A new connection is a new body: nothing predicted for the old one holds. */
    function resetPrediction(): void {
      store.predictor.reset();
      store.leadSeeded = false;
      store.localFx.length = 0;
    }

    function onSnapshot(snap: Snap): void {
      store.snapshot = snap;
      store.selfId = snap.selfId || store.selfId;
      store.buffer.push(snap, performance.now());
      const pred = store.predictor;
      if (!store.leadSeeded && clock.synced) {
        pred.seedLead(clock.rtt, clock.jitter);
        store.leadSeeded = true;
      }
      pred.jitterMs = clock.jitter;
      // several snapshots after a stall each land here; the predictor only ever keeps the newest
      pred.onSnapshot(snap);
      if (netMeterShown()) {
        setNetExtra('lead', `${pred.leadMs.toFixed(0)} ms · late ${pred.late}×`);
        setNetExtra('fixed', `${pred.corrections}× · last ${pred.lastCorrection.toFixed(0)} px`);
        setNetExtra('others', `${store.buffer.delayMs.toFixed(0)} ms behind · ran dry ${store.buffer.underruns}×`);
      }
      for (const fx of snap.fx) {
        const by = (fx as { id?: string }).id;
        // our own jumps and landings were already played, from the prediction
        if (pred.active && isMoveFx(fx) && by === snap.selfId) continue;
        // …and so was the flash and bang of a shot we showed the moment the trigger was pulled
        if (fx.k === 'shot' && by === snap.selfId && takeOwnShot()) continue;
        store.fxQueue.push({ t: snap.simTimeMs, fx });
      }
      if (store.fxQueue.length > 400) store.fxQueue.splice(0, store.fxQueue.length - 400);
    }

    function selfState(): P | null {
      const snap = store.snapshot;
      if (!snap || !store.selfId) return null;
      return snap.players.find((p) => p.id === store.selfId) ?? null;
    }

    return { store, onSnapshot, resetPrediction, selfState };
  };
}
