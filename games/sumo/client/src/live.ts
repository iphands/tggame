/**
 * The ring as it is right now: bodies, powers, bumpers and the countdown, fed by `snap` messages.
 * Kept apart from the party store because it changes 30 times a second and nothing re-renders on
 * it; the play screen reads it every frame.
 */
import { SnapshotBuffer } from '@tggame/base/client/interp';
import type { OutVariant } from '../../shared/src/constants';
import type { SnapMessage } from '../../shared/src/protocol';
import type { BodySnap } from '../../shared/src/types';

type BodyFrame = { simTimeMs: number; bodies: BodySnap[] };

/** A power-up lying on the ring, as the page knows it. */
export type PowerView = { id: number; kind: number; x: number; y: number; tx: number; ty: number; at: number };

/** A pinball bumper standing on the ring, as the page knows it: fixed where it dropped. */
export type BumperView = { id: number; x: number; y: number; at: number };

/** Something the play screen may want to react to with sound or sparkle. */
export type LiveEvent =
  | { kind: 'ko'; id: string; x: number; y: number; variant: OutVariant }
  | { kind: 'hit'; a: string; b: string; speed: number; x: number; y: number }
  | { kind: 'dash'; id: string; x: number; y: number }
  | { kind: 'spawn'; power: PowerView }
  | { kind: 'grab'; id: string; power: number; x: number; y: number }
  | { kind: 'bumperSpawn'; id: number; x: number; y: number }
  | { kind: 'bumperHit'; id: number; body: string; speed: number; x: number; y: number };

export const live = {
  round: 0,
  ringR: 0,
  buffer: new SnapshotBuffer<BodyFrame>(),
  /** Countdown left before the round starts, as of `stampedAt`. */
  cd: 0,
  stampedAt: 0,
  powers: new Map<number, PowerView>(),
  bumpers: new Map<number, BumperView>(),
  /** Where every body was in the newest snapshot (one that fell keeps its last spot). */
  seen: new Map<string, { x: number; y: number }>(),
  onEvent: null as ((e: LiveEvent) => void) | null,
};

export function onSnap(msg: SnapMessage): void {
  const now = performance.now();
  live.cd = msg.cd;
  live.round = msg.round;
  live.ringR = msg.ringR;
  live.stampedAt = now;
  live.buffer.push({ simTimeMs: msg.simTimeMs, bodies: msg.bodies }, now);
  for (const b of msg.bodies) live.seen.set(b[0], { x: b[1], y: b[2] });

  // the powers on the ring: the list is small and whole, so each snapshot simply restates it
  const here = new Set(msg.powers.map((p) => p[0]));
  for (const p of msg.powers) {
    let v = live.powers.get(p[0]);
    if (!v) {
      v = { id: p[0], kind: p[1], x: p[2], y: p[3], tx: p[2], ty: p[3], at: now };
      live.powers.set(p[0], v);
    }
    v.tx = p[2];
    v.ty = p[3];
  }
  for (const id of [...live.powers.keys()]) if (!here.has(id)) live.powers.delete(id);

  // the bumpers on the ring: static while they stand, so the list only says which are still there
  const standing = new Set(msg.bumpers.map((b) => b[0]));
  for (const b of msg.bumpers) {
    if (!live.bumpers.has(b[0])) live.bumpers.set(b[0], { id: b[0], x: b[1], y: b[2], at: now });
  }
  for (const id of [...live.bumpers.keys()]) if (!standing.has(id)) live.bumpers.delete(id);

  for (const fx of msg.fx) {
    const at = (id: string): { x: number; y: number } => live.seen.get(id) ?? { x: 0, y: 0 };
    if (fx[0] === 'ko') {
      const p = at(fx[1]);
      live.onEvent?.({ kind: 'ko', id: fx[1], x: p.x, y: p.y, variant: fx[2] });
    } else if (fx[0] === 'hit') {
      const a = at(fx[1]);
      const b = at(fx[2]);
      live.onEvent?.({ kind: 'hit', a: fx[1], b: fx[2], speed: fx[3], x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    } else if (fx[0] === 'dash') {
      const p = at(fx[1]);
      live.onEvent?.({ kind: 'dash', id: fx[1], x: p.x, y: p.y });
    } else if (fx[0] === 'spawn') {
      const v = live.powers.get(fx[1]);
      if (v) {
        v.at = now;
        live.onEvent?.({ kind: 'spawn', power: v });
      }
    } else if (fx[0] === 'bumperSpawn') {
      live.onEvent?.({ kind: 'bumperSpawn', id: fx[1], x: fx[2], y: fx[3] });
    } else if (fx[0] === 'bumperHit') {
      const b = live.bumpers.get(fx[1]);
      live.onEvent?.({ kind: 'bumperHit', id: fx[1], body: fx[2], speed: fx[3], x: b ? b.x : 0, y: b ? b.y : 0 });
    } else {
      // grabbed: the power is already off the list, the body kept it
      const p = at(fx[2]);
      live.onEvent?.({ kind: 'grab', id: fx[2], power: fx[3], x: p.x, y: p.y });
    }
  }
}

/** Forget the ring (back in the lobby, or disconnected for good). */
export function clearLive(): void {
  live.round = 0;
  live.ringR = 0;
  live.powers.clear();
  live.bumpers.clear();
  live.seen.clear();
  live.buffer.clear();
}

/** Countdown left before the round starts, counted down locally between snapshots. */
export function countdownLeft(now: number, aheadMs = 0): number {
  return live.cd > 0 ? Math.max(0, live.cd - (now - live.stampedAt) - aheadMs) : 0;
}
