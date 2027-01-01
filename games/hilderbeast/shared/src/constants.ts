/** Every tunable number in the game. Rules read these; nothing else holds a magic number. */

// ---- the loop

/** 60 ticks a second, a snapshot every other tick. */
import { TICK_HZ } from '@tggame/base/shared/loop';

export { SNAP_EVERY_TICKS, TICK_HZ, TICK_MS } from '@tggame/base/shared/loop';

// ---- the table

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 24;
/**
 * Places for Cousins to start that every map marks. With more Cousins than places they double
 * up, a step apart (`World`). Not tied to `MAX_PLAYERS`: changing this changes every generated map.
 */
export const START_SPOTS = 10;
export const MAX_PAYLOAD_BYTES = 2048;

/** One for every seat, each told apart from the rest at a glance. */
export const PLAYER_COLORS = [
  '#ff5d73', '#ffd23f', '#3ddc97', '#4cc9f0', '#b388ff', '#ff9f43', '#f78fb3', '#9be564', '#e0e0e0', '#c98b5b',
  '#2ec4b6', '#e63946', '#f4d35e', '#5e60ce', '#80ed99', '#ff70a6', '#48bfe3', '#e9c46a', '#a44a3f', '#bdb2ff',
  '#70e000', '#ff7b00', '#8ecae6', '#d4a373',
] as const;

export const MODES = ['last', 'escape'] as const;
export const DEFAULT_MODE = 'last';

// ---- the house

/** Side of one map square, in world units. */
export const TILE = 40;
/**
 * How thick a wall is. A wall square is not a solid cube: it is a bar this thick through the
 * middle of the square, joined to the wall squares next to it. A block of four is filled in.
 */
export const WALL_T = 10;
/** A player is a circle this big. */
export const BODY_R = 13;
/** How far anyone sees, walls permitting. */
export const SIGHT_R = 400;

// ---- dread: a Cousin's sense that a Beast is near

/** A Cousin starts to feel a Beast this far off, walls or no walls. Further than they can see. */
export const DREAD_R = 560;
/** At this distance the dread is complete. */
export const DREAD_FULL_R = 110;
/** Dread is sent in this many steps: enough to feel it rise, too coarse to find the Beast by. */
export const DREAD_STEPS = 12;

// ---- moving

/** World units a second at 1.0x. */
export const BASE_SPEED = 190;

export const ROLE = {
  cousin: {
    speed: 1,
    /** Slower than the Beast's boost, but it lasts as long as the energy does. */
    boost: 1.35,
  },
  beast: {
    /** No faster than a Cousin on foot: a touch is a catch, so the Beast must earn it with its boosts, the doors and its friends. */
    speed: 1,
    /** A short, sharp burst. */
    boost: 1.7,
  },
} as const;

/**
 * How fast a round is played, picked by the host: everybody's walking, boosts and dashes are
 * multiplied by `x`. Clocks, cooldowns and traps keep their own time.
 */
export const SPEEDS = [
  { name: 'Default', x: 1 },
  { name: 'Fast', x: 1.25 },
  { name: 'Faster', x: 1.5 },
] as const;

// ---- a Cousin's energy

export const ENERGY_MAX = 100;
export const ENERGY_START = 80;
/** A full bar is four seconds of boost. */
export const ENERGY_DRAIN_PER_S = 25;
/** A boost cannot start on less than this, so an empty bar does not stutter. */
export const ENERGY_TO_START = 10;
export const PILL_ENERGY = 40;
/** A Cousin this near a pill takes it. */
export const PILL_R = 22;
export const PILL_BACK_MS = 20_000;

// ---- a Beast's burst

export const BEAST_BOOST_MS = 1200;
/** From the moment the burst starts. */
export const BEAST_BOOST_COOLDOWN_MS = 10_000;

// ---- catching, and the Beast's dash

/** A Beast that touches a Cousin has caught them: their two bodies this near, with no wall between. */
export const TOUCH_R = BODY_R * 2 + 2;
/** After a catch that Beast cannot catch again for this long, so a huddle is not swept in one step. */
export const CATCH_COOLDOWN_MS = 800;
/** In Escape a catch leaves her winded for this long once the round goes on: harmless, slow and with no boosts, so the others can get away. */
export const WINDED_MS = 3000;
/** How fast she goes meanwhile. */
export const WINDED_SPEED = 0.33;
/** The Beast's second, smaller boost: a quick dash on its own short cooldown. */
export const DASH_MS = 260;
export const DASH_SPEED = 2;
/** From the moment the dash starts. */
export const DASH_COOLDOWN_MS = 4000;
/** Every catch stops the round, for everyone, while it is shown. */
export const CUTSCENE_MS = 4000;

// ---- a catch is judged by what the Beast saw

/** Everybody else is drawn this far behind the newest word of them, to move smoothly: even next to the server, that is what a player sees. */
export const VIEW_INTERP_MS = 75;
/** And a round trip older than that, for a player far away; but never more than this in all. */
export const VIEW_LAG_MAX_MS = 300;
/** How many ticks of where each body was are kept: more than the most anyone is looked back by. */
export const TRAIL_TICKS = 32;
/** How many ticks ago a player with this round trip saw what is on their screen now. */
export const viewTicks = (pingMs: number): number => Math.round((Math.min(VIEW_LAG_MAX_MS, Math.max(0, pingMs) + VIEW_INTERP_MS) * TICK_HZ) / 1000);
/** Once the round goes on, the Cousin just caught stands frozen and harmless for this long, then is a Beast. */
export const CONVERT_MS = 1200;

// ---- traps: they only ever trouble Cousins

/** How fast a Cousin wades through goo. */
export const GOO_SPEED = 0.5;
/** Spikes: one whole turn of down, warning, up. */
export const SPIKE_CYCLE_MS = 3000;
export const SPIKE_WARN_AT_MS = 1500;
export const SPIKE_UP_AT_MS = 2100;
/** Caught on the spikes: this much energy gone, and a limp (no boost) for this long. */
export const SPIKE_ENERGY = 30;
export const HURT_MS = 1600;
export const HURT_SPEED = 0.6;
/** One Cousin sets off creaky boards no more often than this. */
export const CREAK_EVERY_MS = 2500;
/** How often a bot Beast goes to look where a board creaked. (It always goes to the sound of a chore.) */
export const BOT_HEARS_CREAK = 0.6;

// ---- ghosts

/** A ghost drifts a little faster than anyone walks, and straight through walls. */
export const GHOST_SPEED = 1.3;

// ---- a ghost bumping the Beast

/** A ghost that touches the Beast throws her this far (walls stop her), over this long, and she can catch no one meanwhile... */
export const GHOST_SHOVE = 360;
export const GHOST_SHOVE_MS = 420;
/** ...and she lands dizzy: winded (slow, harmless, no boosts) for this long more, so a throw that drops her beside a Cousin is not a catch. */
export const GHOST_DIZZY_MS = 500;
/** ...and is itself thrown this far the other way, through the walls, over this long: less far than she goes. */
export const GHOST_FLING = 280;
export const GHOST_FLING_MS = 320;
/** After a bump, that ghost cannot bump again for this long for every ghost there is, counted from when it lands: a crowd of them bumps no oftener than one. */
export const GHOST_BUMP_COOLDOWN_MS = 2500;
export const ghostWaitMs = (ghosts: number): number => GHOST_BUMP_COOLDOWN_MS * Math.max(1, ghosts);
/** Once she has her breath back from a bump, no ghost can bump her for this long: always a moment to run or to catch. */
export const GHOST_STEADY_MS = 1000;

// ---- Beast doors

/**
 * Off for now: the doors took away from the chase. Everything about them is still here (the
 * maps keep their door squares, the rules and the drawing are untouched): set this to true and
 * they are back.
 */
export const PORTALS_ON: boolean = false;

export const PORTAL_R = 15;
/** Time spent out of sight between the two ends. */
export const PORTAL_TRANSIT_MS = 400;
/** Per Beast, from the moment it comes out. */
export const PORTAL_COOLDOWN_MS = 4000;

// ---- a round

/** No wait before a round: the Cousins run at once, and the count everyone sees is the Beast's. */
export const COUNTDOWN_MS = 0;
/** The first Beast is held where it starts for this long, counted down on every screen, while the Cousins get away. */
export const HEAD_START_MS = 3000;
/** The Beast starts somewhere different each round, never this near (in squares) to where a Cousin starts, nor in sight of one. */
export const BEAST_START_CLEAR = 9;
/** Last Cousin Standing: Cousins still free when this runs out have won. */
export const LAST_CLOCK_MS = 240_000;
/** Escape: the Beasts win when this runs out. */
export const ESCAPE_CLOCK_MS = 360_000;

// ---- Escape: chores and doors

/** One Cousin, working alone, finishes a chore in this long. */
export const TASK_WORK_MS = 8000;
export const TASK_R = 46;
/** Each helper after the first adds this much speed. */
export const HELP_RATE = 0.6;
/** The first of the work on each chore is quiet, for this long in all: walking off and coming back does not make it quiet again. */
export const NOISE_QUIET_MS = 3000;
/** After that, a chore being worked on is heard by the Beasts this often. */
export const NOISE_EVERY_MS = 3000;
/** Everyone at a chore when it is finished gets this much energy: something to run on, as she may be on her way. */
export const CHORE_ENERGY = 40;
/** How far off the true spot a noise may be reported. */
export const NOISE_BLUR = 110;
/** How long a noise stays on a Beast's screen. */
export const NOISE_SHOW_MS = 4000;
/** A Cousin who touches an open exit is out, at once: nothing to hold. */
export const EXIT_R = BODY_R + 14;
/** Chores in a round: one more than there are Cousins, within these bounds. */
export const TASKS_MIN = 3;
export const TASKS_MAX = 7;

export const tasksFor = (cousins: number): number => Math.min(TASKS_MAX, Math.max(TASKS_MIN, cousins + 1));

/**
 * How many of a round's `laidOut` chores must be done to open the exit: all but one. The Beast
 * cannot win by standing over the last chore, because there is always another that will do.
 */
export const TASKS_SPARE = 1;
export const tasksNeeded = (laidOut: number): number => Math.max(1, laidOut - TASKS_SPARE);

// ---- bots

export const BOT_THINK_MS = 150;

// ---- what a snapshot says about a body

export const F_BEAST = 1;
export const F_BOOST = 2;
/** Caught in Escape: a ghost, out of the game but free to roam the house and watch. */
export const F_GHOST = 4;
/** A Beast in its dash. */
export const F_DASH = 8;
/** A Cousin wading through goo. */
export const F_SLOW = 16;
/** Just caught: frozen while it turns into a Beast. */
export const F_CONVERT = 32;
/** Between two Beast doors: nowhere to be seen. */
export const F_PORTAL = 64;
/** Working on a chore, or on the way out of an exit. */
export const F_WORK = 128;
/** The first Beast, still held in its den. */
export const F_HELD = 256;
/** Escaped: out of the round. */
export const F_OUT = 512;
/** A Cousin limping after the spikes. */
export const F_HURT = 1024;
/**
 * How scared a Cousin is, 0 to 3, in the two bits from `F_SCARE_SHIFT` up: a Beast is near (see
 * dread). It only changes how they are drawn: a scared Cousin shivers, and moves just the same.
 */
export const F_SCARE_SHIFT = 11;
export const SCARE_MAX = 3;
/** A ghost thrown back from a bump: it goes where it is thrown, not where it steers. */
export const F_FLUNG = 8192;
/** A Beast winded by her catch, or dizzy from a ghost's bump (Escape): slow, and her touch is harmless. */
export const F_WINDED = 16384;
/** A Beast no ghost can bump just now: bumped a moment ago. */
export const F_STEADY = 32768;
