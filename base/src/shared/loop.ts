/** The clock every real-time game's simulation runs on. Plain constants: hot code reads them directly. */

/** Simulation rate. */
export const TICK_HZ = 60;
export const TICK_MS = 1000 / TICK_HZ;
/** A snapshot is broadcast every N sim ticks (2 → 30 Hz). */
export const SNAP_EVERY_TICKS = 2;
/** After a stall (a sleeping laptop) the simulation catches up by at most this much. */
export const MAX_CATCH_UP_MS = 250;
