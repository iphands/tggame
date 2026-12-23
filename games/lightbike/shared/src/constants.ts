/** Every number that shapes the game. Speeds are in cells per second, energy runs from 0 to 1. */

/** 60 ticks a second, a snapshot every other tick. */
export { SNAP_EVERY_TICKS, TICK_HZ, TICK_MS } from '@tggame/base/shared/loop';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 16;
export { NAME_MAX } from '@tggame/base/shared/text';
export const MAX_PAYLOAD_BYTES = 2048;

// ---- match flow

export const COUNTDOWN_MS = 3000;
/** The last crash plays out for this long before the round's result is shown. */
export const ROUND_END_MS = 1400;
/** How long the round's result stays up. */
export const CLEARED_MS = 5000;

/** How fast a bike goes with nothing helping it. */
export const PACES = ['chill', 'normal', 'spicy', 'silly'] as const;
export const PACE_SPEED = { chill: 11, normal: 15, spicy: 19, silly: 25 } as const;
export const DEFAULT_PACE = 'normal';

/** The match ends after the round in which somebody reaches this score (and leads alone). */
export const TARGETS = { short: 10, normal: 20, long: 35 } as const;
export const LENGTHS = ['short', 'normal', 'long'] as const;
export const DEFAULT_LENGTH = 'normal';

/** Points for each rider who crashes while you are still going. */
export const POINTS_OUTLIVE = 1;
/** Points when somebody crashes into your line. */
export const POINTS_CUT_OFF = 1;

// ---- the toys

/** Boost: speed gained per second of holding it, as a share of the pace. */
export const BOOST_GAIN = 0.45;
/** A full bar is this many seconds of boost. */
export const BOOST_SECONDS = 3.2;
/** Slipstream: speed gained per second of riding beside somebody else's line. */
export const SLIP_GAIN = 0.3;
/** How many cells to either side count as "beside". */
export const SLIP_REACH = 2;
/** Extra speed, however it was earned, is capped at this share of the pace. */
export const EXTRA_MAX = 0.8;
/** With neither boost nor slipstream the extra speed drains away at this share of the pace per second. */
export const EXTRA_DECAY = 0.25;
/** The bar refills in this many seconds while the boost is off. */
export const ENERGY_REFILL_SECONDS = 12;
/** Buster: what it costs, and how long the bike then passes through lines. */
export const BUST_COST = 0.5;
export const BUST_MS = 700;
/** Brake: speed lost per second of holding it, as a share of the pace, and the most it takes off. */
export const BRAKE_GAIN = 3;
export const BRAKE_MAX = 0.5;
/** Let go, the bike picks up its pace again at this share of it per second. */
export const BRAKE_RELEASE = 1.5;
/** A full bar is this many seconds of braking: it is for getting out of trouble, not for cruising. */
export const BRAKE_SECONDS = 1.5;
/** At most this many presses and releases of the brake wait for their time at once. */
export const BRAKE_QUEUE = 8;
/** A crashed rider's line fades over this long when the host has "erase" on. */
export const ERASE_FADE_MS = 1000;
/** Turns a rider may have waiting. Two quick taps make a U-turn. */
export const TURN_QUEUE = 2;
/**
 * The server holds more: a client rides ahead of it, so turns the client's bike has already
 * taken are still waiting here, and a third quick tap must not be refused for that.
 */
export const TURN_QUEUE_SERVER = 4;
/**
 * A turn may be booked for a cell at most this far ahead of where the server has the bike: as a
 * time, because how many cells a client is ahead depends on its line and on the bike's speed…
 */
export const TURN_LEAD_MS = 500;
/**
 * A turn that comes late is taken back to the cell it was made in, if that is no longer ago than
 * this much plus the rider's round trip…
 */
export const LATE_BASE_MS = 50;
/** …and never longer ago than this: the others have seen the bike ride on. */
export const LATE_MAX_MS = 300;
/** A turn is never kept to fewer cells ahead than this. */
export const TURN_LEAD_MIN_CELLS = 3;

// ---- the skid: a bike that meets something is held at its face for a moment before it is out

/** That moment is this many cells' worth of riding… */
export const SKID_CELLS = 1;
/** …plus the rider's round trip, up to this much: what they could not have seen in time. */
export const SKID_PING_MAX_MS = 300;
/** A skid used up is whole again after this much riding. */
export const SKID_REFILL_MS = 3000;

// ---- the walls close in

/** The rim starts moving inward this long into a round… */
export const SHRINK_AFTER_MS = 40_000;
/** …one cell at a time, this often. */
export const SHRINK_EVERY_MS = 700;

/** Once only bots are riding, the round runs this many times faster. */
export const FAST_FINISH = 4;

// ---- bots

/** How many cells a bot counts when it asks "how much room is that way?". */
export const BOT_LOOK_CELLS = 500;
/** How often a bot simply does not look (it is only a machine). */
export const BOT_BLUNDER = 0.012;
/** How often, per cell, a bot turns for no reason at all. */
export const BOT_WHIM = 0.03;

// ---- bit flags in a bike snapshot

export const FLAG_BOOST = 2;
export const FLAG_BUST = 4;
export const FLAG_SLIP = 8;
export const FLAG_BRAKE = 16;
/** From this bit up, the flags hold how many ticks of buster are left. */
export const FLAG_BUST_SHIFT = 8;

/** Bright enough to glow on a dark floor. */
export const PLAYER_COLORS = ['#3de0e0', '#ff6bcb', '#ffc23d', '#3ddc84', '#ff5d5d', '#4da3ff', '#c77dff', '#ff8c42', '#a3e635', '#f5f6fa', '#ff3d9a', '#7df9ff', '#ffe66d', '#9d7bff', '#2ec4b6', '#ffb3c6'] as const;

export const BOT_NAMES = ['Skid', 'Wheelie', 'Sprocket', 'Kickstand', 'Vroomhilda', 'Sir Skidsalot', 'Two-Stroke', 'Dynamo', 'Handlebar', 'Backfire', 'Clutch', 'Piston', 'Burnout', 'Sidecar', 'Throttle', 'Tailpipe', 'Gasket', 'Hubcap'] as const;
