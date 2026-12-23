/** Every number the rules rest on. How a cat runs and jumps is base's platformer tuning (`PHYS`), plus `CLIMB`. */
export { PHYS } from '@tggame/base/platformer/constants';
export { MAX_CATCH_UP_MS, SNAP_EVERY_TICKS, TICK_HZ, TICK_MS } from '@tggame/base/shared/loop';

export const MAX_PLAYERS = 16;
export const MIN_PLAYERS = 1;
export const MAX_PAYLOAD_BYTES = 1024;

/** The tower is this wide, with a wall on either side. Heights are counted up from the ground, in the same units. */
export const TOWER_W = 900;

export const CLIMB = {
  /** Letting go in the air slows a cat sideways (px/s²), so that it comes down where it was aimed. */
  airFriction: 1500,
  /** Coming down this far below where it last stood is a fall worth counting. */
  fallH: 420,
} as const;

export const COUNTDOWN_MS = 3500;
/** Nobody at the top by now: the highest cat wins. */
export const ROUND_MS = 6 * 60_000;
/** Somebody has won: everybody may gape for a moment. */
export const OVER_MS = 4000;
export const FINALE_MS = 25_000;

/** What a player is holding down is said again this often, so that nothing sent before a stall is missed. */
export const HEARTBEAT_MS = 500;
/** Bots make up their minds every so many ticks, and dawdle for up to this long on each ledge. */
export const BOT_THINK_TICKS = 3;
export const BOT_DAWDLE_MS = [120, 1100] as const;

/** Ten units are a metre, as far as any cat is concerned. */
export const metres = (h: number): number => Math.max(0, Math.round(h / 10));

export const PLAYER_COLORS = [
  '#ff4f5e', '#2f9bff', '#2fc777', '#ffbf1f', '#b36bff', '#ff8c42', '#22c7c7', '#ff6bcb',
  '#7d8bff', '#a3d92f', '#e0457b', '#3f7d5a', '#c98644', '#5a6078', '#ff9e9e', '#f5f6fa',
] as const;
