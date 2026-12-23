/** Every tunable number and palette lives here. Dependency-free (shared by client and server). */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export { NAME_MAX } from '@tggame/base/shared/text';

// ---- the clock the simulation runs on

/** 60 ticks a second, a snapshot every other tick. */
export { SNAP_EVERY_TICKS, TICK_HZ, TICK_MS } from '@tggame/base/shared/loop';

// ---- the ring

/** The arena is this square, in world units; the ring sits at its centre. */
export const ARENA = 1200;
/** The ring's radius at the start of a round. */
export const RING_R = 430;
/** The ring holds this long before it starts to close in. */
export const GRACE_MS = 15_000;
/** Once it closes, this many world units per second. */
export const SHRINK_RATE = 10;
/**
 * The ring stops closing at this radius, and that is what decides every round: below it two bodies
 * can no longer both fit inside it, so `collideBodies` forces them apart and one of them has to
 * fall. See `CRUSH_RING_R` — `MIN_RING_R` must stay under it or a standoff becomes immortal.
 */
export const MIN_RING_R = 40;
/** A body's centre this far past the rim and it is falling. */
export const FALL_MARGIN = 10;

/** The ring's radius `tMs` into a round. Pure, so the client can draw the same ring. */
export function ringRadius(tMs: number): number {
  return tMs <= GRACE_MS ? RING_R : Math.max(MIN_RING_R, RING_R - (SHRINK_RATE * (tMs - GRACE_MS)) / 1000);
}

// ---- bodies

export const BODY_R = 60;
export const BODY_MASS = 1;
/** Acceleration towards the aim point, world units per second squared. */
export const ACCEL = 1500;
/** Speed decays by this factor per second (exponential). */
export const FRICTION = 3.5;
/** A hard cap on speed: nothing walks near it, only a dash does. */
export const MAX_SPEED = 1500;
/** Speed a dash adds at once, and the cooldown after one. */
export const DASH_IMPULSE = 560;
export const DASH_CD_MS = 2200;
/** How springy a body-vs-body bump is. */
export const RESTITUTION = 0.35;
/** A bump closing faster than this (units/s) is worth a sound and some sparks. */
export const HIT_SPEED = 130;
/** The aim point is kept within this distance of the body. */
export const AIM_LEASH = 260;
/** The last body to bump somebody counts for their fall for this long. */
export const PUSH_MEMORY_MS = 4000;

// ---- knockback

/** Every way a bump can be shared out. Which of them a match may use is `KNOCKBACKS_OFFERED`. */
export const KNOCKBACKS = ['classic', 'middle', 'momentum', 'sumo', 'blast'] as const;
export type Knockback = (typeof KNOCKBACKS)[number];
export const DEFAULT_KNOCKBACK: Knockback = 'sumo';
/** What the host may pick. With only one there is nothing to pick, and the lobby shows no buttons for it. */
export const KNOCKBACKS_OFFERED: readonly Knockback[] = [DEFAULT_KNOCKBACK];

/** Driving at this speed (units/s) counts as a full charge: a dash lands somewhere about here. */
export const CHARGE_REF = 600;
/** A hit closing at least this hard (units/s) is worth a blast. */
export const BLAST_MIN = HIT_SPEED;
/** The most extra speed one blast may add to a body: past this a stall would teleport the drawn body. */
export const BLAST_MAX = 240;

/**
 * One row per mode, and the whole of a mode's idea:
 * - `centre` and `charge` are the weights of the two advantages a body can hold, normalised
 *   against each other (0.6/0.4 means holding the middle counts for more than driving);
 * - `edge` is how big a difference between the two bodies earns the whole anchor. Only the
 *   difference counts: two bodies equally planted, or equally fast, trade the usual bump;
 * - `anchor` is what a whole edge is worth as mass: heavier means it shoves the other harder and
 *   is pushed back less, which is all "knockback" here;
 * - `restitution` is how springy the bump is;
 * - `shove` is the extra speed a hit adds to *both* bodies, per unit of closing speed (0 but Blast).
 */
export const KNOCKBACK_RULE: Record<Knockback, { centre: number; charge: number; edge: number; anchor: number; restitution: number; shove: number }> = {
  classic: { centre: 0, charge: 0, edge: 0, anchor: 0, restitution: RESTITUTION, shove: 0 },
  middle: { centre: 1, charge: 0, edge: 0.2, anchor: 1.2, restitution: 0.3, shove: 0 },
  momentum: { centre: 0, charge: 1, edge: 0.4, anchor: 1.2, restitution: 0.45, shove: 0 },
  sumo: { centre: 0.6, charge: 0.4, edge: 0.25, anchor: 1.3, restitution: RESTITUTION, shove: 0 },
  blast: { centre: 0, charge: 0, edge: 0, anchor: 0, restitution: RESTITUTION, shove: 0.35 },
};

/** What the host's button says. */
export const KNOCKBACK_LABEL: Record<Knockback, string> = {
  classic: 'Classic',
  middle: 'Middle',
  momentum: 'Momentum',
  sumo: 'Sumo rule',
  blast: 'Blast',
};

/** What the mode does, in a line: the button's hint, and the lobby's summary for everybody else. */
export const KNOCKBACK_BLURB: Record<Knockback, string> = {
  classic: 'bump for bump — everybody trades momentum',
  middle: 'the nearer the rim, the harder you fly; the middle is solid',
  momentum: 'the faster body wins the exchange, and takes less from it',
  sumo: 'middle and speed both count — hold the centre, then charge',
  blast: 'every hard hit explodes both bodies apart',
};

// ---- power-ups

/** What can lie on the ring. A body picks one up by touching it. */
export const POWERS = ['heavy', 'grease', 'over', 'feather'] as const;
export type Power = (typeof POWERS)[number];
/** How long each one lasts once picked up. */
export const POWER_MS: Record<Power, number> = { heavy: 8000, grease: 6000, over: 9000, feather: 6000 };
/** Heavy: this much mass, and this much bigger. */
export const HEAVY_MASS = 2.4;
export const HEAVY_SCALE = 1.22;
/** Grease: friction this share of normal. */
export const GREASE_FRICTION = 0.45;
/** Overcharge: dashes this much stronger while it lasts. */
export const OVER_DASH = 1.9;
/** Feather: this much mass, this much smaller, this much quicker. */
export const FEATHER_MASS = 0.55;
export const FEATHER_SCALE = 0.84;
export const FEATHER_SPEED = 1.3;
/** A power-up lying on the ring. */
export const POWER_R = 17;
/** A new power-up is offered this often… */
export const POWER_EVERY_MS = 4200;
/** …up to this many at once. */
export const MAX_POWERS = 2;
/** Keep a new power-up this far from bodies and from each other. */
export const POWER_SPACING = 150;
/** …and spawn it within this share of the ring's radius. */
export const POWER_RING_SHARE = 0.7;

/** Bits of a body's `flags` in a snapshot, one per power it is carrying. */
export const FLAG_HEAVY = 1;
export const FLAG_GREASE = 2;
export const FLAG_OVER = 4;
export const FLAG_FEATHER = 8;

// ---- bumpers: pinball furniture that turns up as the round goes on

/** A bumper's radius: smaller than a body's, so there is always a way past one. */
export const BUMPER_R = 55;
/** The first bumper drops the moment the ring starts to close — never before. */
export const BUMPER_FIRST_MS = GRACE_MS;
/** …and after that, one this often, while the ring still has room for it. */
export const BUMPER_EVERY_MS = 9_000;
/** Round one of the match allows this many at most; every later round allows one more… */
export const BUMPER_BASE = 3;
/** …up to this many, so a long match stays playable. */
export const BUMPER_CAP = 6;
/** The speed a pop adds along the normal, on top of the bounce: the energy the table puts in. */
export const BUMPER_KICK = 620;
/** How springy a bumper's bounce is: livelier than any bump between bodies. */
export const BUMPER_RESTITUTION = 0.9;
/** Arriving slower than this is a graze: the body bounces off and slides along, the bumper does not fire. */
export const BUMPER_MIN_POP = 90;
/** Keep a new bumper this far from bodies and from other bumpers… */
export const BUMPER_SPACING = 230;
/** …and this far in from the rim, so it never hangs over the straw. */
export const BUMPER_RIM_MARGIN = 30;

// ---- why the ring can decide a round on its own

/**
 * The radius at which the ring stops being able to hold two bodies: past it, any two centres inside
 * the ring are closer together than two bodies can be, so they overlap, get pushed apart, and at
 * least one of them lands outside the rim. Two Heavies are the worst case — the biggest radii, and
 * equal masses, so the push leaves them symmetric at `BODY_R * HEAVY_SCALE` from the middle.
 *
 * `MIN_RING_R` sits under this, which is what lets the ring decide every round without a clock:
 * once it closes this far there is nothing left to wait for. It is a backstop rather than the usual
 * path — a round is normally decided while the ring is still much larger.
 */
export const CRUSH_RING_R = BODY_R * HEAVY_SCALE - FALL_MARGIN;

// ---- going out

/** The ways a body can go out of the ring, in the order the server may pick. The client draws them. */
export const OUT_VARIANTS = ['cartwheel', 'pop', 'noodle', 'flop'] as const;
export type OutVariant = (typeof OUT_VARIANTS)[number];
/** How long one of them lasts, on the client's own clock. */
export const OUT_MS = 2000;
/**
 * The round waits this long after the last body falls before it is called over, so the fall can be
 * seen. A beat, not a phase: the ring keeps running while it counts.
 */
export const KO_BEAT_MS = 2200;

// ---- the match

export const COUNTDOWN_MS = 2400;
/** The pause between rounds, while the winner is announced. */
export const ROUND_END_MS = 3000;
/** First to this many round wins takes the match. */
export const ROUNDS_TO_WIN = 3;
/**
 * A crash-guard, not a rule. The ring closes to `MIN_RING_R`, which is under `CRUSH_RING_R`, so
 * from there on bodies cannot both fit and somebody falls: no round can last for ever, and this is
 * never reached in play (the ring is at the floor 54s in; the longest round measured is 53s). It is
 * here only so that a future change to the ring cannot hang a round — and then whoever holds the
 * middle takes it, as before.
 */
export const MAX_ROUND_MS = 180_000;

// ---- bots

/** A bot picks a new plan this often. */
export const BOT_THINK_MS = 220;
/** Bots keep this far from the rim when they can help it… */
export const BOT_EDGE_MARGIN = 80;
/** …but never more than this share of the ring: a ring closing past `BOT_EDGE_MARGIN` would
 * otherwise leave every spot "unsafe", and the bots would stop charging and pile into the middle. */
export const BOT_EDGE_SHARE = 0.4;

// ---- clay memory: the footprints every body leaves on the clay (client garnish, the server never sees them)

/** One footprint per this much travel, alternating left foot and right foot. */
export const PRINT_STEP_UNITS = 42;
/** How long a footprint takes to fade out of the clay. */
export const PRINT_FADE_MS = 1400;
/** A body moving faster than this (units/s) kicks up dust… */
export const PUFF_MIN_SPEED = 380;
/** …but at most one puff per body this often… */
export const PUFF_COOLDOWN_MS = 260;
/** …and a puff fades out over this long. */
export const PUFF_FADE_MS = 700;

/** Rim colours handed to players in join order. */
export const PLAYER_COLORS = ['#ffd23f', '#ff5d73', '#7bdff2', '#b8f2a6', '#ffb26b', '#cdb4ff', '#f7a072', '#9be7c4'] as const;

/** Largest WebSocket frame a client may send. */
export const MAX_PAYLOAD_BYTES = 4 * 1024;
