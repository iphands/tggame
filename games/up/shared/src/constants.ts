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
  /** With boxes: this far below its last box, and a cat is back in it. */
  boxH: 430,
  /** Everything weighs this much on the Moon. */
  moon: 0.52,
} as const;

/** What throws a cat about: speeds in px/s, times in ticks. */
export const HIT = {
  /** Side on into the duck, and on to its head. */
  duck: { vx: 500, vy: 520, stun: 22 },
  stomp: 1020,
  /** Straight up, and a bit to one side. */
  cucumber: { vx: 190, vy: 1430, stun: 12 },
  water: { vx: 440, vy: 640, stun: 20 },
  pigeon: { vx: 430, vy: 300, stun: 18 },
  boop: { vx: 470, vy: 430, stun: 17 },
  /** Whoever boops a loaf. */
  loaf: { vx: 380, vy: 420, stun: 14 },
  /** Nothing hits it again for this long. */
  safe: 62,
  awning: 1330,
  /** Jean Ralphio is soft. */
  jean: 1120,
  /** How fast a fan pushes, and how fast a warm vent lifts. */
  fan: 215,
  vent: 640,
} as const;

/** Ticks a biscuit holds, and stays gone. It holds for longer than any lead, so whoever stood on it, everybody knows in time. */
export const BISCUIT = { holds: 44, gone: 230 } as const;

/** What comes in a parcel. `0` is nothing. */
export const CATNIP = 1;
export const TUNA = 2;
export const TOAST = 3;
export const LOAF = 4;
export const YARN = 5;
export const ITEM_NAMES = ['', 'Catnip', 'Tuna rocket', 'Buttered toast', 'Loaf mode', 'Yarn'] as const;
/** What each is good for, in ticks. */
export const LASTS = { catnip: 270, tuna: 58, toast: 200, loaf: 400, pull: 60, rope: 540, /** The rope hangs from here on: by then every page knows of it. */ unroll: 30 } as const;
export const POWER = { zoom: 1.5, zoomJump: 1.12, tuna: 720, toastUp: 185, toastDown: 40, pull: 980, rope: 430, loafSpeed: 0.78 } as const;
/** A parcel that was taken is back after this many ticks. */
export const PARCEL_BACK = 420;

/** A swipe: how long it shows, how soon the next, and how far it reaches (from the middle, ahead and behind, up and down). */
export const PAW = { shows: 12, again: 34, ahead: 84, behind: 26, tall: 58, push: 130 } as const;
/** A boop goes by what the booper saw, up to this many ticks ago. */
export const SEEN_CAP = 20;
/** The glass stands this far from the right end of the top shelf. */
export const GLASS_IN = 34;
/** Ticks a cat sits in its box before it is off again. */
export const BOX_TICKS = 42;

export const COUNTDOWN_MS = 3500;
/** Nobody at the top by now: the highest cat wins. */
export const ROUND_MS = 6 * 60_000;
/** From when the first person (not a bot) is at the top, the rest have at the most this long to get there too. */
export const LAST_CALL_MS = 2 * 60_000;
/** Nobody at the top waits longer than this for a climber whose player has dropped off, or touches nothing. */
export const AWAY_MS = 15_000;
/** The last one up has this long for being pleased about it, before the glass goes. */
export const PLEASED_MS = 2600;
/** The round is over: up to the top to see the glass go, and down with it. */
export const OVER_MS = 6800;
export const FINALE_MS = 30_000;

/** What a player is holding down is said again this often, so that nothing sent before a stall is missed. */
export const HEARTBEAT_MS = 500;
/** Bots make up their minds every so many ticks, and dawdle for up to this long on each ledge. */
export const BOT_THINK_TICKS = 3;
export const BOT_DAWDLE_MS = [150, 1500] as const;

/** Ten units are a metre, as far as any cat is concerned. */
export const metres = (h: number): number => Math.max(0, Math.round(h / 10));

export const PLAYER_COLORS = [
  '#ff4f5e', '#2f9bff', '#2fc777', '#ffbf1f', '#b36bff', '#ff8c42', '#22c7c7', '#ff6bcb',
  '#7d8bff', '#a3d92f', '#e0457b', '#3f7d5a', '#c98644', '#5a6078', '#ff9e9e', '#f5f6fa',
] as const;

/** What a cat can look like: a number that picks one of each. */
export const BODIES = ['bean', 'bighead', 'upright'] as const;
export const COATS = ['orange', 'grey', 'tuxedo', 'calico', 'siamese', 'moo', 'void'] as const;
export const HATS = ['none', 'party', 'propeller', 'cowboy', 'saucepan', 'fish', 'toast', 'cone'] as const;
/** The face it has when nothing in particular is happening to it. Last, so older saved looks still mean the same outfit. */
export const FACES = ['unimpressed', 'derp', 'huge', 'smug', 'dots', 'shocked'] as const;
export const LOOKS = BODIES.length * COATS.length * HATS.length * FACES.length;
export const lookOf = (n: number) => ({ body: BODIES[n % 3], coat: COATS[Math.floor(n / 3) % 7], hat: HATS[Math.floor(n / 21) % 8], face: FACES[Math.floor(n / 168) % 6] });
export const lookNo = (body: number, coat: number, hat: number, face: number): number => body + coat * 3 + hat * 21 + face * 168;
