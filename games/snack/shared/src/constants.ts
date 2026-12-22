/** Every tunable number and palette lives here. Dependency-free (shared by client and server). */

/** One human can play alone: bot mice make up the crew. */
export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 16;
/** Fewer than this and bots join when the night begins: some things need two. */
export const MIN_CREW = 3;
/** From this many on a house has its extra jobs (`big` in `houses.ts`). */
export const BIG_CREW = 8;
export { NAME_MAX } from '@tggame/base/shared/text';

// ---- the clock the simulation runs on

/** 60 ticks a second, a snapshot every other tick. */
export { SNAP_EVERY_TICKS, TICK_HZ, TICK_MS } from '@tggame/base/shared/loop';

// ---- the house (world units, its top left at 0, 0)

export const HOUSE_W = 1600;
export const HOUSE_H = 1000;

// ---- a mouse

export const MOUSE_R = 13;
/** Flat out. A stick pushed part of the way goes slower. */
export const RUN = 250;
/** Up to this share of flat out is tiptoe: it makes no board squeak. */
export const TIPTOE = 0.55;
/** What holding TIPTOE makes of a full stick. */
export const TIPTOE_STICK = 0.5;
/** How near a thing's edge a mouse has to be to take hold of it. */
export const GRAB_REACH = 48;
/** The server allows this much more: the thing may have been moving where the player saw it. */
export const GRAB_SLACK = 45;
/** How far outside a thing's edge a mouse holding it stands. */
export const HOLD_OUT = 9;

// ---- things to carry

export type ItemKind = 'stool' | 'crate' | 'cushion' | 'mat' | 'books';
/**
 * How big each is, and how many mice it takes to lift. With fewer it is dragged: slow, and it scrapes.
 */
export const ITEMS: Record<ItemKind, { r: number; need: number; name: string }> = {
  stool: { r: 34, need: 2, name: 'stool' },
  crate: { r: 38, need: 3, name: 'crate' },
  cushion: { r: 38, need: 1, name: 'cushion' },
  mat: { r: 34, need: 1, name: 'rug' },
  books: { r: 27, need: 1, name: 'book' },
};
/** How fast a lifted thing goes, and a dragged one. */
export const CARRY = 185;
export const DRAG = 85;
/** How fast a carried thing answers the sticks (per second). */
export const CARRY_ACCEL = 8;
/** Within this of its outline a thing drops into place by itself. */
export const SLOT_R = 32;

// ---- noise: at 100 the humans wake

export const NOISE_MAX = 100;
/** It dies down by this much a second, once it has been quiet for `NOISE_REST_MS`. */
export const NOISE_FADE = 0.8;
export const NOISE_REST_MS = 1500;
/** What each thing costs. `mine` in a comment: one mouse's slip, shared out in a big crew (`slip`). */
export const NOISE = {
  /** The prize hits the floor with nothing under it, or lands on something soft. */
  crash: 55,
  soft: 5,
  /** An animal treads on a squeaky board. */
  creak: 22,
  /** A running mouse does. (mine) */
  squeak: 8,
  /** A second of dragging something too heavy. */
  scrape: 11,
  /** Caught moving with the light on. (mine) */
  spotted: 18,
  /** Bowled over by the robot vacuum. (mine) */
  bonk: 12,
  /** An animal has had to wait too long, and says so. */
  meow: 8,
  /** A second of the whole crew running about with empty hands: half of them, half of it. It is not loud enough to keep the rest from dying down. */
  patter: 3.6,
} as const;
/** Until the prize is down the two step lightly, and a creak costs this share: nobody has had time to lay a rug yet. */
export const CREAK_OUT = 0.3;
/** One mouse's slip costs this share of its price in a crew of `n`: less in a big one, but never so little that nobody minds. */
export const slip = (n: number): number => Math.max(0.4, Math.min(1, 4 / Math.max(1, n)));

/** An animal that waits this long complains, and again every `MEOW_AGAIN_MS`. */
export const MEOW_AFTER_MS = 16000;
export const MEOW_AGAIN_MS = 9000;

// ---- the landing light

/** The stairs creak, then the light is on. Anybody seen moving is in trouble. */
export const WARN_MS = 1500;
export const LIGHT_MS = 2300;
/** Moving is forgiven for this long after the light comes on. */
export const LIGHT_GRACE_MS = 300;
/** Whoever is caught waits in a cage by the mouse hole: this long from when the light goes off, or until a friend touches it. */
export const CAGE_MS = 30_000;
export const CAGE_R = 30;
export const CAGE_TOUCH = 50;
/** Somebody stirs this often (between the two, by chance), and when the noise first passes each of these. */
export const STIR_EVERY_MS = [15000, 25000] as const;
export const STIR_AT_NOISE = [45, 75] as const;
/** A player is judged by what their own screen was showing, but never by one further behind than this. */
export const SEEN_CAP_TICKS = 24;

// ---- the grandfather clock: while it strikes, nothing can be heard

export const CHIME_EVERY_MS = 18000;
export const CHIME_MS = 4500;
/** A signal that is early by no more than this is as good: Jean Ralphio keeps his paw on it until the first stroke. */
export const SIGNAL_EARLY_MS = 1200;

// ---- the robot vacuum

export const VAC_R = 34;
export const VAC_SPEED = 120;
/** Bowled over for this long, thrown this far, and then left alone this long. */
export const STUN_MS = 900;
export const STUN_THROW = 80;
export const STUN_SAFE_MS = 1400;

// ---- Jean Ralphio and Obie

/** The cat is 0 and the dog is 1, everywhere an animal is numbered. */
export { CAT, DOG, type Kind } from '@tggame/base/client/pals';
export const PET_NAMES = ['Jean Ralphio', 'Obie'] as const;
/** They are drawn this much smaller than life. */
export const PET_SCALE = 0.6;
export const PET_SPEED = 105;
/** With the prize in their teeth. */
export const PET_CARRY_SPEED = 66;
export const PET_TURN = 5;
/** Room an animal needs round its middle to get past something. */
export const PET_CLEAR = 38;
/** The prize is stuck: this many mice (fewer in a small crew) round Obie, for this long, and it moves again. */
export const HEAVE_R = 105;
export const HEAVE_NEED = 4;
export const HEAVE_MS = 3000;
export const LEAP_MS = 520;
/** How long Jean Ralphio takes to nudge the prize off, and how long it falls. */
export const NUDGE_MS = 2600;
export const FALL_MS = 420;

/** Touching cheese is eating it, and a contented mouse is a quiet one: each takes this much off the noise. */
export const CHEESE_R = 26;
export const CHEESE_QUIET = 6;

// ---- the match

export const COUNTDOWN_MS = 5000;
export const ROUND_END_MS = 7000;
export const FINALE_MS = 16000;
/** How often the crew may wake the house (or be caught by the dawn) before it is all over. */
export const LIVES = 3;
export const NIGHTS_CHOICES = [3, 5] as const;
export const DEFAULT_NIGHTS = 5;
export const LEVELS = ['low', 'med', 'high'] as const;
/** How lightly the humans sleep: everything's noise is times this. */
export type Level = (typeof LEVELS)[number];
export const DEFAULT_LEVEL: Level = 'med';
export const LEVEL_NOISE: Record<Level, number> = { low: 0.65, med: 1, high: 1.35 };
/** A star for getting it home, one with this share of the night to spare, one for never passing this much noise. */
export const STAR_LEFT = 0.3;
export const STAR_NOISE = 60;

export const BOT_THINK_MS = 150;
/** How long a bot takes to notice the stairs creak (between the two), and how often it does not notice at all. */
export const BOT_FREEZE_MS = [350, 1100] as const;
export const BOT_LAPSE = 0.25;
/** Louder than this and a bot goes on tiptoe. */
export const BOT_HUSH = 50;
/** Bots work at this share of a player's speed, so the humans are the quick ones. */
export const BOT_PACE = 0.66;
/** And stop to wash their whiskers between jobs, for up to this long. */
export const BOT_DAWDLE_MS = 3200;

/** Say what the stick is this often even when it has not changed: it carries what our screen shows. */
export const HEARTBEAT_MS = 100;

export const PLAYER_COLORS = ['#ffd23f', '#ff5d73', '#7bdff2', '#b8f2a5', '#ffb26b', '#cdb4ff', '#f79f79', '#9be7c4', '#ff9bd2', '#a0c4ff', '#e4e07a', '#ff8a5c', '#8fd3ff', '#c6e377', '#e0a3ff', '#f2c6a0'] as const;
/** Longest message a client may send, in bytes. */
export const MAX_PAYLOAD_BYTES = 2048;
