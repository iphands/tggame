/** Every tunable number and palette lives here. Dependency-free (shared by client and server). */

/** One human can play alone: bots fill the other places. */
export const MIN_PLAYERS = 1;
/** The cat, the dog and fourteen fleas. */
export const MAX_PLAYERS = 16;
export { NAME_MAX } from '@tggame/base/shared/text';

// ---- the clock the simulation runs on

/** 60 ticks a second, a snapshot every other tick. */
export { SNAP_EVERY_TICKS, TICK_HZ, TICK_MS } from '@tggame/base/shared/loop';

// ---- the yard (world units, its middle at 0, 0)

export const YARD_W = 1200;
export const YARD_H = 800;
/** Where the tap is, on the top fence, and how near the cat has to be to turn it on. */
export const TAP = { x: -330, y: -340 } as const;
export const TAP_R = 85;
/** Where the hose's end lies until the dog fetches it, and goes back to after a soak. */
export const REEL = { x: 480, y: 290 } as const;
/** How near the dog's mouth has to be to pick it up. */
export const HOSE_R = 70;
/** How far round its end the hose soaks: an animal is soaked when its middle is this near. */
export const SPRAY_R = 170;

// ---- the animals

/** The cat is 0 and the dog is 1, everywhere an animal is numbered. */
export type Kind = 0 | 1;
export const CAT = 0;
export const DOG = 1;

/**
 * Jean Ralphio, a big long-haired cat, and Obie, a small curly dog no bigger than him. An animal's
 * fur is an oval, `a` from its middle to its nose end and `b` to its side. The nose is `nose`
 * ahead of the middle.
 */
export const PETS = [
  { name: 'Jean Ralphio', a: 100, b: 48, nose: 132, speed: 245, turn: 4.4 },
  { name: 'Obie', a: 98, b: 51, nose: 130, speed: 235, turn: 4 },
] as const;
/** How fast an animal gets up to speed (per second: higher is snappier). */
export const PET_ACCEL = 9;
/** Dragging the hose slows the dog to this share of its speed. */
export const HOSE_SLOW = 0.7;

/** Its friend's fur is in reach when the spot is this near the nose. */
export const GROOM_REACH = 70;
/** How far past the nose a lick or a nuzzle lands. */
export const GROOM_AHEAD = 34;
/** The groomer may be this much further off when it lands (their friend is drawn where they were a moment ago). */
export const GROOM_SLACK = 95;

/** The cat's lick: slow, a small patch, and it takes every flea in it. */
export const LICK_MS = 750;
export const LICK_WAIT_MS = 300;
export const LICK_R = 33;
/** The dog's nuzzle: quick and wide, and it takes only the fleas that are not holding on. */
export const NUZZLE_MS = 520;
export const NUZZLE_WAIT_MS = 700;
export const NUZZLE_R = 70;
/** Scratching your own neck: only the front of you, and only the fleas that are not holding on. */
export const SCRATCH_MS = 480;
export const SCRATCH_WAIT_MS = 1300;
/** What an animal can reach of itself: fur further forward than this share of `a`. The rest is its back. */
export const NECK = 0.34;

/** The cat turning the tap. */
export const TAP_MS = 500;
/** From the turn of the tap to the water: time for the friends to run in, and for the fleas to jump off. */
export const SPUTTER_MS = 1700;
/** How long the water is seen, before the hose winds itself back. */
export const SPRAY_MS = 1300;
/** Before the tap works at the start of a round, and again after a soak. */
export const TAP_FIRST_MS = 9000;
export const TAP_WAIT_MS = 20_000;

// ---- the fleas

export const FLEA_R = 8;
/** Crawling through fur, and through grass. */
export const CRAWL = 78;
export const GRASS_CRAWL = 60;
/** How far a jump goes, from anywhere, and how long it is in the air. */
export const JUMP_R = 200;
export const JUMP_MS = 430;
/** A little hop, to somewhere else on the same animal. */
export const HOP_R = 74;
export const HOP_MS = 260;
/** From one jump's landing to the next. */
export const JUMP_WAIT_MS = 900;
/** A flea aiming at an animal may be this much further off than it thought: the animal has moved since its screen drew it. */
export const JUMP_SLACK = 150;
/** Knocked off: this far out from the animal, and this long in the air. */
export const KNOCK_MIN = 150;
export const KNOCK_MAX = 230;
export const KNOCK_MS = 600;

// ---- fur, and drinking

/** Each animal's fur is a grid of patches, nose to tail and side to side. */
export const FUR_COLS = 8;
export const FUR_ROWS = 4;
/** One flea drinks a patch dry in this long; a dry one takes this long to come back. */
export const PATCH_MS = 3600;
export const REGROW_MS = 26_000;
/** What a flea scores for a second's drinking (and the itch it makes). */
export const SIP_PER_S = 10;

// ---- the round

/** The count into each round. Everybody may move, but nothing bites. */
export const COUNTDOWN_MS = 4000;
/** Bath time. */
export const ROUND_MS = 60_000;
/** The pause between rounds. */
export const ROUND_END_MS = 5000;
/** How long the match's results stay up before the lobby takes everybody back. */
export const FINALE_MS = 12_000;
/** There are never fewer fleas than this: bots make them up. */
export const MIN_FLEAS = 5;

/** How many times everybody is the cat or the dog: the host picks one of these. */
export const TURNS = [1, 2] as const;
export const DEFAULT_TURNS = 1;

/**
 * How much itch the two can bear, for the number of fleas on them. More fleas get in each other's
 * way and are knocked off in handfuls, so it grows more slowly than they do.
 */
export function itchCap(fleas: number): number {
  return Math.round(ITCH_BASE * Math.pow(Math.max(1, fleas), ITCH_POW));
}
const ITCH_BASE = 560;
const ITCH_POW = 0.83;

// ---- the slow line

/**
 * A lick, a nuzzle, a scratch or a soak is judged for each flea once that flea's own screen has
 * shown it land (their commands say what they have seen), and never longer after than this
 * (AGENTS.md rule 8).
 */
export const HOLD_CAP_MS = 350;
/** During a round a page says where its stick is at least this often, so the server knows what it has seen. */
export const HEARTBEAT_MS = 100;

// ---- bots

export const BOT_THINK_MS = 100;
export const BOT_SKILL_LEVELS = ['low', 'med', 'high'] as const;
export type BotSkill = (typeof BOT_SKILL_LEVELS)[number];
export const DEFAULT_BOT_SKILL: BotSkill = 'med';
/**
 * `reactMs`: how long a flea takes to notice a lick coming. `notice`: how likely it is to do
 * anything about it. `petMs`: how long an animal dawdles before each lick or scratch.
 */
export const BOT_SKILLS: Record<BotSkill, { reactMs: readonly [number, number]; notice: number; petMs: readonly [number, number] }> = {
  low: { reactMs: [330, 700], notice: 0.45, petMs: [500, 1300] },
  med: { reactMs: [260, 560], notice: 0.62, petMs: [250, 800] },
  high: { reactMs: [180, 420], notice: 0.8, petMs: [80, 350] },
};

// ---- looks

export const PLAYER_COLORS = ['#ffd23f', '#ff5d73', '#7bdff2', '#b8f2a6', '#ffb26b', '#cdb4ff', '#f7a072', '#9be7c4', '#ff9bd2', '#a0c4ff', '#ffe066', '#c0eb75', '#e599f7', '#74c0fc', '#ffa94d', '#63e6be'] as const;

/** Max size of one incoming WebSocket message. */
export const MAX_PAYLOAD_BYTES = 4 * 1024;
