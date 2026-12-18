/** Every tunable number and palette lives here. Dependency-free (shared by client and server). */

/** One human can play alone: the start deals a bot onto the other team. */
export const MIN_PLAYERS = 1;
/** Eight a side. */
export const MAX_PLAYERS = 16;
export { NAME_MAX } from '@tggame/base/shared/text';

// ---- the clock the simulation runs on

/** 60 ticks a second, a snapshot every other tick. */
export { SNAP_EVERY_TICKS, TICK_HZ, TICK_MS } from '@tggame/base/shared/loop';
import { TICK_MS } from '@tggame/base/shared/loop';

// ---- the court
//
// World units, the fence on x = 0. Team 0 plays on the left (x < 0), team 1 on the right. Each
// team's prisoners stand in the jail behind the other team's back line, so a jail is on the far
// side of the court from its prisoners' own half: team 0's jail is at x > HALF_L.

/** How deep each team's half is, fence to back line, before the squeeze. */
export const HALF_L = 640;
/** Across the court (y runs from -COURT_W/2 to COURT_W/2). */
export const COURT_W = 760;
/** How deep a jail strip is, behind a back line. */
export const JAIL_D = 130;
/** The back lines hold this long into a round, then creep in toward the fence. */
export const SQUEEZE_AFTER_MS = 50_000;
/** And take this long to close in to `MIN_HALF`. */
export const SQUEEZE_MS = 50_000;
/** A half never gets shallower than this. */
export const MIN_HALF = 240;
/** No round lasts longer than this. The squeeze decides them long before: this is a guard. */
export const MAX_ROUND_MS = 150_000;

/** How deep each half is `tMs` into a round's play. Pure, so the client draws the same court. */
export function halfAt(tMs: number): number {
  if (tMs <= SQUEEZE_AFTER_MS) return HALF_L;
  const k = Math.min(1, (tMs - SQUEEZE_AFTER_MS) / SQUEEZE_MS);
  return HALF_L - (HALF_L - MIN_HALF) * k;
}

/** Which way a team's half lies from the fence: -1 for team 0 (left), 1 for team 1. */
export const sideOf = (team: number): number => (team === 0 ? -1 : 1);

// ---- bodies

export const BODY_R = 30;
/** Running speed, world units a second. */
export const SPEED = 330;
/** How fast a body gets up to the speed the stick asks for (per second: higher is snappier). */
export const ACCEL = 14;
/** Winding up a throw slows you down to this share of your speed. */
export const WIND_SLOW = 0.55;
/** Holding the wind-up this long gives a throw its full charge. */
export const CHARGE_MS = 700;

/** Standing still with empty hands this long packs a snowball; in jail, where the snow is trodden flat, this long. */
export const SCOOP_MS = 420;
export const JAIL_SCOOP_MS = 900;
/** Slower than this counts as standing still, for scooping. */
export const SCOOP_STILL = 40;

/** A dive: this fast, this long, then a wait before the next. */
export const DIVE_SPEED = 1000;
export const DIVE_MS = 200;
export const DIVE_WAIT_MS = 2200;

/** A catch: feet planted and arms out for this long; a ball coming down right on you meanwhile is caught. */
export const CATCH_MS = 240;
/** After a catch attempt, this long before the next (counted from the press). */
export const CATCH_WAIT_MS = 1000;

// ---- snowballs

/** A ball lands on whoever is this close to where it comes down (plus their own radius). */
export const HIT_R = 32;
/**
 * To catch one it has to come down this close to your middle: a ball on the edge of the splash
 * still hits a kid with their arms out.
 */
export const CATCH_R = 30;
/** No throw goes further than this. */
export const RANGE = 1150;
/** No throw goes shorter than this (a throw at your own feet lands just ahead of them). */
export const MIN_THROW = 60;
/** How long a lob is in the air: a base, plus this much per unit of distance… */
export const FLIGHT_BASE_MS = 650;
export const FLIGHT_PER_UNIT_MS = 0.55;
/** …cut by up to this share by a full charge, and never shorter than `FLIGHT_MIN_MS`. */
export const CHARGE_CUT = 0.3;
export const FLIGHT_MIN_MS = 600;
/** How high an uncharged lob goes at the top of its arc, per unit of distance (a charged one is flatter). */
export const ARC_PER_UNIT = 0.32;
export const ARC_FLAT = 0.6;

/** Ticks a throw is in the air, from how far it goes and its charge (0 to 1). */
export function flightTicks(dist: number, charge: number): number {
  const ms = Math.max(FLIGHT_MIN_MS, (FLIGHT_BASE_MS + dist * FLIGHT_PER_UNIT_MS) * (1 - CHARGE_CUT * charge));
  return Math.max(1, Math.round(ms / TICK_MS));
}

// ---- landings and the slow line

/**
 * A landing on a player waits until their commands up to its tick are all in, and never longer
 * than this: a catch or a step made in time on their screen is not beaten by its own trip to the
 * server (AGENTS.md rule 8).
 */
export const HOLD_CAP_MS = 300;
/** While on the court, a page says where its stick is at least this often, so the server knows nothing more is on its way. */
export const HEARTBEAT_MS = 100;

// ---- the match

/** The count into each round. Bodies may walk and scoop, but nothing is thrown. */
export const COUNTDOWN_MS = 3000;
/** After the last body on a side is jailed, this long before the round is called, so it is seen. */
export const LAST_BEAT_MS = 1100;
/** The pause between rounds. */
export const ROUND_END_MS = 3500;
/** How long the match's results stay up before the lobby takes everybody back: a rematch is started from there, like in every other game's lobby. */
export const FINALE_MS = 8000;
/** How many round wins take a match: the host picks one of these. */
export const ROUND_GOALS = [2, 3, 5] as const;
export const DEFAULT_ROUNDS = 3;

// ---- bots

export const BOT_THINK_MS = 100;
/** The bot skill the host picks in the lobby: a step down the list is a facet a tenth worse. */
export const BOT_SKILL_LEVELS = ['low', 'med', 'high'] as const;
export type BotSkill = (typeof BOT_SKILL_LEVELS)[number];
export const DEFAULT_BOT_SKILL: BotSkill = 'med';
/** What each skill does to a bot: how long it takes to notice a ball in the air (about what a player
    a trip away loses to the line, plus a blink), how likely it is to try a catch instead of getting
    out of the way, how likely it is to dive out of a landing instead of running, and how many hit
    radii its throw lands off its lead point at most. High is the old sharp tuning, med a tenth worse,
    low a tenth worse again. */
export const BOT_SKILLS: Record<BotSkill, { reactMs: readonly [number, number]; catchChance: number; diveChance: number; aimScatter: number }> = {
  high: { reactMs: [180, 420], catchChance: 0.1, diveChance: 0.5, aimScatter: 1.6 },
  med: { reactMs: [198, 462], catchChance: 0.09, diveChance: 0.45, aimScatter: 1.76 },
  low: { reactMs: [218, 508], catchChance: 0.081, diveChance: 0.405, aimScatter: 1.94 },
};

// ---- looks

/** The two teams: what they are called and their colours. */
export const TEAMS = [
  { name: 'Frost', color: '#3d8bff', dark: '#1d4fa8', light: '#cfe3ff' },
  { name: 'Ember', color: '#ff6a3d', dark: '#b33a17', light: '#ffd9cc' },
] as const;

/** Every player keeps a colour of their own too: their hat. */
export const PLAYER_COLORS = ['#ffd23f', '#ff5d73', '#7bdff2', '#b8f2a6', '#ffb26b', '#cdb4ff', '#f7a072', '#9be7c4', '#ff9bd2', '#a0c4ff', '#ffe066', '#c0eb75', '#e599f7', '#74c0fc', '#ffa94d', '#63e6be'] as const;

/** Max size of one incoming WebSocket message. */
export const MAX_PAYLOAD_BYTES = 4 * 1024;
