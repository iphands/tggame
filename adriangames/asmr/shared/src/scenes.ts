/**
 * The touch surfaces of Soft Sounds. Pure data and pure maths only: no DOM, no `Date.now()`,
 * no `Math.random()` — the client passes in positions, speeds and times, and tests can call
 * these directly.
 */

export type SceneId = 'rain' | 'bubbles' | 'paper' | 'keys' | 'sand' | 'slime';

export type Scene = {
  id: SceneId;
  /** What the picker chip says. */
  name: string;
  /** One calm line under the surface, in the player's own words. */
  hint: string;
  /** What a touch does, for the hint line. */
  touch: string;
};

export const SCENES: readonly Scene[] = [
  { id: 'rain', name: 'Rain', hint: 'Drag slowly across the glass.', touch: 'Droplets and ripples, under a soft rain bed.' },
  { id: 'bubbles', name: 'Bubbles', hint: 'Tap a bubble to pop it.', touch: 'A crisp pop, higher toward the right.' },
  { id: 'paper', name: 'Paper', hint: 'Drag across the page.', touch: 'A crinkle that follows how fast you move.' },
  { id: 'keys', name: 'Keys', hint: 'Tap the wooden keys.', touch: 'A soft wooden note for each key, low to high.' },
  { id: 'sand', name: 'Sand', hint: 'Sweep through the grains.', touch: 'Fine, quiet ticks as grains roll aside.' },
  { id: 'slime', name: 'Slime', hint: 'Poke it, then drag to stretch it.', touch: 'A wet slap on a poke, a crunch while it stretches.' },
];

/** Find a scene by id, or the first one — an unknown id never crashes the picker. */
export function findScene(id: string | null | undefined): Scene {
  return SCENES.find((s) => s.id === id) ?? SCENES[0];
}

// ---- scales and pitches -------------------------------------------------------

/** Twelve wooden keys, two octaves of a C pentatonic: always sounds pleasant, never sour. */
export const SCALE: readonly number[] = [
  261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66,
];

/** The frequency of the key at index `i`; out-of-range clamps to the ends of the scale. */
export function keyFrequency(i: number): number {
  return SCALE[Math.min(SCALE.length - 1, Math.max(0, Math.trunc(i)))];
}

/**
 * Map a fraction across the screen (0 left, 1 right) to a pitch between `min` and `max`,
 * on a musical (exponential) scale, so pops and droplets sweep evenly by ear.
 */
export function pitchForX(frac: number, min: number, max: number): number {
  const f = clamp01(frac);
  return min * Math.pow(max / min, f);
}

// ---- how loud, how often ------------------------------------------------------

/** 0..1, clamped. Negative and over-1 speeds and positions are common; keep them sane. */
export function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/**
 * Touch speed (pixels per second) to a sound level (0..1). Slow touches stay whisper-quiet,
 * a brisk sweep is full, and anything above `fullSpeed` stays at full instead of shouting.
 */
export function speedToLevel(speedPxPerSec: number, fullSpeed = 900): number {
  return clamp01(speedPxPerSec / fullSpeed);
}

/**
 * Whether a sound may play now: at most one every `minGapMs` milliseconds. Stops a fast
 * drag or a held finger turning into a buzz. `lastMs` is -1 before the first sound.
 */
export function shouldSound(lastMs: number, nowMs: number, minGapMs: number): boolean {
  if (lastMs < 0) return true; // no sound yet: the first one is always allowed
  return nowMs - lastMs >= minGapMs;
}

/** A slime slap's pitch from where across the screen it was poked: lower on the left. */
export function slapFrequency(xFrac: number): number {
  return pitchForX(xFrac, 140, 320);
}

/**
 * A stretch's squeak pitch from drag speed: slow stretches squeak low, fast ones climb.
 * Clamped, so a flick never whistles.
 */
export function stretchFrequency(speedPxPerSec: number): number {
  return 280 + 420 * speedToLevel(speedPxPerSec, 1200);
}

/**
 * How many crunch grains a squish makes at this level (0..1): a soft poke is a few,
 * a hard one is a shower. Capped, so grains never sum into a buzz.
 */
export function crunchCount(level: number): number {
  return 4 + Math.round(8 * clamp01(level));
}

// ---- the slime's rainbow -------------------------------------------------------

/**
 * The slime's colours, in order: red, orange, yellow, green, cyan, blue, violet, pink.
 * Pink (322°) is not on the spectral rainbow, so it is listed as its own step rather
 * than left to fall out of a 0–360 wheel.
 */
export const RAINBOW_HUES: readonly number[] = [0, 32, 55, 130, 185, 230, 272, 322];

/** The hue for a slime step; any step, however large or negative, wraps round. */
export function hueAt(step: number): number {
  const n = RAINBOW_HUES.length;
  const i = Math.round(step) % n;
  return RAINBOW_HUES[i < 0 ? i + n : i];
}

/** A CSS colour for a slime step, e.g. `hsl(322, 82%, 60%)` for pink. */
export function rainbowCss(step: number, saturation = 82, lightness = 60): string {
  return `hsl(${hueAt(step)}, ${saturation}%, ${lightness}%)`;
}

// ---- slime grains from the recording -------------------------------------------

/** Pitch of a slime grain: lower on the left, higher on the right, faster when moving fast. */
export function slapGrainRate(xFrac: number, speedPxPerSec: number): number {
  return 0.85 + 0.3 * clamp01(xFrac) + 0.15 * speedToLevel(speedPxPerSec, 1200);
}

/** Length of a slime grain in seconds: a slow drift is a whisper, a fast sweep a longer smear. */
export function slapGrainDuration(speedPxPerSec: number): number {
  return 0.05 + 0.1 * speedToLevel(speedPxPerSec, 1200);
}

/** Crunch grains in one stretch burst: slow drags are sparse, fast ones are packed. */
export function stretchCrunchCount(speedPxPerSec: number): number {
  return 5 + Math.round(7 * speedToLevel(speedPxPerSec, 1200));
}

/** Which key a tap at fraction `frac` across the key row lands on. */
export function keyAt(frac: number): number {
  return Math.min(SCALE.length - 1, Math.max(0, Math.floor(clamp01(frac) * SCALE.length)));
}
