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

/** Slime comes first: it is the main surface and what a fresh visit opens on. */
export const SCENES: readonly Scene[] = [
  { id: 'slime', name: 'Slime', hint: 'Drag to peel the bow, then poke the shell — or tap Unwrap all.', touch: 'A rustle, a crack, then soft slime underneath.' },
  { id: 'rain', name: 'Rain', hint: 'Drag slowly across the glass.', touch: 'Droplets and ripples, under a soft rain bed.' },
  { id: 'bubbles', name: 'Bubbles', hint: 'Tap a bubble to pop it.', touch: 'A crisp pop, higher toward the right.' },
  { id: 'paper', name: 'Paper', hint: 'Drag across the page.', touch: 'A crinkle that follows how fast you move.' },
  { id: 'keys', name: 'Keys', hint: 'Tap the wooden keys.', touch: 'A soft wooden note for each key, low to high.' },
  { id: 'sand', name: 'Sand', hint: 'Sweep through the grains.', touch: 'Fine, quiet ticks as grains roll aside.' },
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

// ---- the slime's rainbow -------------------------------------------------------

/**
 * The slime's colours, in order: red, orange, yellow, green, cyan, blue, violet, pink.
 * Pink (322°) is not on the spectral rainbow, so it is listed as its own step rather
 * than left to fall out of a 0–360 wheel.
 */
export const RAINBOW_HUES: readonly number[] = [0, 32, 55, 130, 185, 230, 272, 322];

/** The step a fresh slime starts on: pink (322°), the colour she asked for by default. */
export const DEFAULT_SLIME_STEP = 7;

/** Advance the rainbow by `delta` — unless the colour is locked, in which case it stays. */
export function advanceSlimeStep(step: number, delta: number, locked: boolean): number {
  return locked ? step : step + delta;
}

/** The hue for a slime step; any step, however large or negative, wraps round. */
export function hueAt(step: number): number {
  const n = RAINBOW_HUES.length;
  const i = Math.round(step) % n;
  return RAINBOW_HUES[i < 0 ? i + n : i];
}

/** A pastel CSS colour for a slime step, e.g. `hsl(322, 70%, 78%)` for pastel pink. */
export function rainbowCss(step: number, saturation = 70, lightness = 78): string {
  return `hsl(${hueAt(step)}, ${saturation}%, ${lightness}%)`;
}

// ---- drawing maths (pure, so the picture can be tested like the sound) ----------

/** Straight-line interpolation between `a` and `b`, with `t` clamped to 0..1. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

/** Fast start, soft landing — for ripples, pops and anything that should settle. */
export function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

/** Slow, fast, slow — for things that travel, like a key being pressed. */
export function easeInOutCubic(t: number): number {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

/**
 * The rainbow hue for a fractional step, gliding between palette stops instead of
 * jumping. Takes the short way round the wheel, so the pink stop (322°) flows on
 * to red through 360°, never backwards through the whole spectrum. Any step,
 * however large or negative, wraps. Returns 0..360.
 */
export function continuousHue(step: number): number {
  const hues = RAINBOW_HUES;
  const n = hues.length;
  const i = Math.floor(step);
  const frac = step - i;
  const from = hues[((i % n) + n) % n];
  let delta = hues[(((i + 1) % n) + n) % n] - from;
  if (delta < -180) delta += 360;
  if (delta > 180) delta -= 360;
  return (((from + delta * frac) % 360) + 360) % 360;
}

/** A pastel CSS colour gliding along the rainbow, e.g. for a drag flowing through pink. */
export function continuousHueCss(step: number, saturation = 70, lightness = 78): string {
  return `hsl(${continuousHue(step)}, ${saturation}%, ${lightness}%)`;
}

/**
 * A wobbling edge: radius at `angle` for a blob of base radius `base`, breathing
 * with time `t` (seconds). Integer harmonics only, so the edge joins seamlessly
 * at 0 and 2π. Amplitude `amp` (0..1 of `base`) stays modest — goo, not jelly.
 */
export function wobbleRadius(base: number, angle: number, t: number, amp = 0.05): number {
  return (
    base *
    (1 +
      amp *
        (0.62 * Math.sin(3 * angle + t * 1.35) +
          0.38 * Math.sin(5 * angle - t * 0.9 + 1.7)))
  );
}

/** How many splash droplets a touch throws up: a soft tap is a couple, a hard one a crown. */
export function splashCount(level: number): number {
  return 2 + Math.round(6 * clamp01(level));
}

// ---- the slime's continuous voice -------------------------------------------------

/** Playback rate of the slime voice: lower on the left, higher on the right, faster when moving fast. */
export function slimeVoiceRate(xFrac: number, speedPxPerSec: number): number {
  return 0.8 + 0.35 * clamp01(xFrac) + 0.2 * speedToLevel(speedPxPerSec, 1200);
}

/** Filter cutoff of the slime voice in hertz: slow pokes stay low and wet, fast sweeps open up. */
export function slimeFilterFrequency(xFrac: number, speedPxPerSec: number): number {
  return 500 + 700 * clamp01(xFrac) + 1800 * speedToLevel(speedPxPerSec, 1200);
}

/** Volume of the slime voice from movement level (0..1): a still finger is barely audible. */
export function slimeVoiceGain(level: number): number {
  return 0.12 + 0.5 * clamp01(level);
}

/** Which key a tap at fraction `frac` across the key row lands on. */
export function keyAt(frac: number): number {
  return Math.min(SCALE.length - 1, Math.max(0, Math.floor(clamp01(frac) * SCALE.length)));
}

// ---- the wrapped slime: fabric bow, crunchy shell, slime ------------------------

/** Fabric patches around the bow; each is peeled by dragging across it. */
export const BOW_PATCH_COUNT = 8;
/** Crunchy shell patches; one poke breaks a patch away. */
export const SHELL_PATCH_COUNT = 10;

/** Where the unwrap stands: bow on, shell showing, or slime free. */
export type WrapPhase = 'wrapped' | 'shell' | 'free';

export function wrapPhase(bowRemaining: number, shellRemaining: number): WrapPhase {
  if (bowRemaining > 0) return 'wrapped';
  if (shellRemaining > 0) return 'shell';
  return 'free';
}

/** The slime blob's centre and radius for a `w` × `h` stage, in CSS pixels. */
export function slimeBlobGeometry(w: number, h: number): { cx: number; cy: number; r: number } {
  return { cx: w / 2, cy: h * 0.52, r: Math.max(40, Math.min(w, h) * 0.34) };
}

/**
 * Which angular patch of `count` wedges a point falls in, measured from the blob
 * centre. Always returns 0..count-1, even for a point exactly on the centre.
 */
export function patchIndexAt(x: number, y: number, cx: number, cy: number, count: number): number {
  const a = Math.atan2(y - cy, x - cx);
  return Math.floor(((a + Math.PI) / (Math.PI * 2)) * count) % count;
}

/**
 * Peel progress of a bow patch after dragging `dragPx` across it: about 90 px of
 * drag peels a patch, and progress never goes past 1 (peeled) or below 0.
 */
export function bowPeelProgress(current: number, dragPx: number): number {
  return clamp01(current + dragPx / 90);
}

/** Fraction of a layer that has gone, 0 (all on) to 1 (all off). */
export function layerCoverage(gone: number, total: number): number {
  return total > 0 ? clamp01(gone / total) : 1;
}

// ---- charms inside the slime ---------------------------------------------------

export type Charm = { id: string; emoji: string; name: string; keywords: string };

/** The emoji charms a player can pick. All off by default; the count is separate. */
export const CHARMS: readonly Charm[] = [
  { id: 'heart', emoji: '❤️', name: 'Heart', keywords: 'heart love pink red valentine' },
  { id: 'star', emoji: '⭐', name: 'Star', keywords: 'star shine sparkle' },
  { id: 'moon', emoji: '🌙', name: 'Moon', keywords: 'moon night crescent sleep' },
  { id: 'flower', emoji: '🌸', name: 'Flower', keywords: 'flower blossom pink cherry' },
  { id: 'sparkle', emoji: '✨', name: 'Sparkle', keywords: 'sparkle shine twinkle magic' },
  { id: 'paw', emoji: '🐾', name: 'Paw', keywords: 'paw print cat dog animal' },
  { id: 'gem', emoji: '💎', name: 'Gem', keywords: 'gem jewel diamond crystal shiny' },
  { id: 'butterfly', emoji: '🦋', name: 'Butterfly', keywords: 'butterfly insect animal' },
  { id: 'mushroom', emoji: '🍄', name: 'Mushroom', keywords: 'mushroom fungi toadstool' },
  { id: 'rainbow', emoji: '🌈', name: 'Rainbow', keywords: 'rainbow colours sky' },
  { id: 'frog', emoji: '🐸', name: 'Frog', keywords: 'frog animal green' },
  { id: 'bubble', emoji: '🫧', name: 'Bubble', keywords: 'bubble soap water' },
  // The second batch Adrian picked: hearts, stars, animals, sweets and sea.
  { id: 'smiling-face', emoji: '🥰', name: 'Smiling face', keywords: 'face smile love hearts happy' },
  { id: 'sparkling-heart', emoji: '💖', name: 'Sparkling heart', keywords: 'heart love sparkle shine' },
  { id: 'growing-heart', emoji: '💗', name: 'Growing heart', keywords: 'heart love pink' },
  { id: 'blue-heart', emoji: '💙', name: 'Blue heart', keywords: 'heart love blue' },
  { id: 'orange-heart', emoji: '🧡', name: 'Orange heart', keywords: 'heart love orange' },
  { id: 'glowing-star', emoji: '🌟', name: 'Glowing star', keywords: 'star glow shine' },
  { id: 'dizzy-star', emoji: '💫', name: 'Dizzy star', keywords: 'star dizzy sparkle' },
  { id: 'shooting-star', emoji: '🌠', name: 'Shooting star', keywords: 'star shooting wish sky' },
  { id: 'smiling-sun', emoji: '🌞', name: 'Smiling sun', keywords: 'sun smile happy' },
  { id: 'sun', emoji: '☀️', name: 'Sun', keywords: 'sun sunny sky' },
  { id: 'rabbit', emoji: '🐰', name: 'Rabbit', keywords: 'rabbit bunny animal' },
  { id: 'octopus', emoji: '🐙', name: 'Octopus', keywords: 'octopus sea animal' },
  { id: 'unicorn', emoji: '🦄', name: 'Unicorn', keywords: 'unicorn magic horse animal' },
  { id: 'bee', emoji: '🐝', name: 'Bee', keywords: 'bee insect animal' },
  { id: 'turtle', emoji: '🐢', name: 'Turtle', keywords: 'turtle animal' },
  { id: 'sunflower', emoji: '🌻', name: 'Sunflower', keywords: 'sunflower flower yellow' },
  { id: 'strawberry', emoji: '🍓', name: 'Strawberry', keywords: 'strawberry fruit sweet red' },
  { id: 'candy', emoji: '🍬', name: 'Candy', keywords: 'candy sweet sugar' },
  { id: 'cupcake', emoji: '🧁', name: 'Cupcake', keywords: 'cupcake cake sweet' },
  { id: 'clover', emoji: '🍀', name: 'Clover', keywords: 'clover lucky green leaf' },
  { id: 'shell', emoji: '🐚', name: 'Shell', keywords: 'shell sea beach' },
  { id: 'dolphin', emoji: '🐬', name: 'Dolphin', keywords: 'dolphin sea animal ocean' },
  { id: 'droplet', emoji: '💧', name: 'Droplet', keywords: 'droplet water drop blue' },
  { id: 'wave', emoji: '🌊', name: 'Wave', keywords: 'wave water sea ocean' },
  { id: 'bow', emoji: '🎀', name: 'Bow', keywords: 'bow ribbon gift' },
];

/** Charms matching a search, by name, keywords or the emoji itself. Empty query: all of them. */
export function filterCharms(query: string): Charm[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...CHARMS];
  return CHARMS.filter((c) => `${c.emoji} ${c.name} ${c.keywords}`.toLowerCase().includes(q));
}

/** Charm counts run 1 to 100, by dragging the bar at the bottom of the panel. */
export const CHARM_COUNT_MIN = 1;
export const CHARM_COUNT_MAX = 100;
/** The count a fresh slime starts on, once any emoji is picked. */
export const DEFAULT_CHARM_COUNT = 50;

/** Clamp a stored or dragged charm count into 1..100; anything odd falls back to the default. */
export function clampCharmCount(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_CHARM_COUNT;
  return Math.min(CHARM_COUNT_MAX, Math.max(CHARM_COUNT_MIN, Math.round(n)));
}

/**
 * Spread `total` charms over `kinds` emoji types, round-robin, so every picked
 * type gets a fair share and the shares differ by at most one. Empty with no types.
 */
export function distributeCharms(total: number, kinds: number): number[] {
  if (kinds <= 0 || total <= 0) return [];
  return Array.from({ length: total }, (_, i) => i % kinds);
}

/** The `index`-th charm's orbit: golden-angle spread, radius growing with the square root. */
export function charmPlacement(index: number, total: number): { angle: number; radiusFrac: number } {
  const n = Math.max(1, total);
  return {
    angle: (index * 2.399963229728653) % (Math.PI * 2),
    radiusFrac: Math.min(0.92, Math.sqrt((index + 0.5) / n) * 0.92),
  };
}

/** A point on an ellipse at `angle`, `radiusFrac` (0 centre, 1 edge) of its radii. */
export function charmHome(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angle: number,
  radiusFrac: number,
): { x: number; y: number } {
  return { x: cx + Math.cos(angle) * rx * radiusFrac, y: cy + Math.sin(angle) * ry * radiusFrac };
}
