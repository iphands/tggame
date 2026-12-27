/**
 * The looks the game can wear. Each is a whole picture and a whole set of controls, and each lets
 * the surfaces behave a little differently. Pure data: what a look draws is in `client/src/looks/`.
 *
 * Adrian is choosing between them. To drop one: delete its entry here, its line in
 * `client/src/looks/index.ts`, its `.ts` and `.css` in `client/`, and any file only it used.
 */
import type { SceneId } from '../scenes.js';

export type LookId = 'classic' | 'macro' | 'stitched' | 'deep' | 'pocket';

export type Look = {
  id: LookId;
  name: string;
  /** What is different, in a few words, for the chooser. */
  blurb: string;
  /** The browser's own bar, where it takes a colour. */
  themeColor: string;
  /** What this look calls a surface, and how it is played, where that differs from the Original. */
  scenes: Partial<Record<SceneId, { name: string; hint: string }>>;
};

export const LOOKS: readonly Look[] = [
  { id: 'classic', name: 'Original', blurb: 'The one you know', themeColor: '#2b2340', scenes: {} },
  {
    id: 'macro',
    name: 'Macro',
    blurb: 'So close you can feel it',
    themeColor: '#d9dee7',
    scenes: {
      slime: { name: 'Slime', hint: 'Peel the satin, crack the chocolate, then press, pull and stretch the slime.' },
      rain: { name: 'Window', hint: 'Wipe the fogged glass. It mists over again, slowly.' },
      bubbles: { name: 'Bubble wrap', hint: 'Press to pop. Slide to pop a whole row.' },
      paper: { name: 'Foil', hint: 'Drag to crumple the foil. It smooths itself out.' },
      keys: { name: 'Marimba', hint: 'Tap the polished bars.' },
      sand: { name: 'Zen sand', hint: 'Rake slow lines. They stay a good while.' },
    },
  },
  {
    id: 'stitched',
    name: 'Stitched',
    blurb: 'Felt, thread and sequins',
    themeColor: '#2c4a73',
    scenes: {
      slime: { name: 'Plushie', hint: 'Peel the fabric, crumble the biscuit, then sew a thread across the plushie.' },
      rain: { name: 'Beads', hint: 'Run a finger through the hanging beads and let them swing.' },
      bubbles: { name: 'Buttons', hint: 'Tap a button to pop it off. A new one is sewn on.' },
      paper: { name: 'Sequins', hint: 'Stroke one way, then the other. The sequins flip over.' },
      keys: { name: 'Felt keys', hint: 'Tap the soft bars.' },
      sand: { name: 'Sprinkles', hint: 'Push the sprinkles about with a finger.' },
    },
  },
  {
    id: 'deep',
    name: 'Deep',
    blurb: 'A dark sea that glows when touched',
    themeColor: '#02070f',
    scenes: {
      slime: { name: 'Jellyfish', hint: 'Open the lotus, break the ice, then swim with the jellyfish.' },
      rain: { name: 'Starfall', hint: 'Touch the still water and watch the rings meet.' },
      bubbles: { name: 'Lanterns', hint: 'Tap a lantern to let its light out into the water.' },
      paper: { name: 'Cracks', hint: 'Draw across the dark stone. Light leaks through, then heals.' },
      keys: { name: 'Harp', hint: 'Pluck a string, or stroke across them all.' },
      sand: { name: 'Plankton', hint: 'Stir the water. The plankton glow where it moves.' },
    },
  },
  {
    id: 'pocket',
    name: 'Pocket',
    blurb: 'A tiny pet in a tiny toy',
    themeColor: '#ffc933',
    scenes: {
      slime: { name: 'Pet', hint: 'Unwrap the present, crack the egg, and say hello to your slime.' },
      rain: { name: 'Puddle', hint: 'Tap to splash. Somebody has an umbrella.' },
      bubbles: { name: 'Bubbles', hint: 'Pop them all and make your pet jump.' },
      paper: { name: 'Scratch', hint: 'Scratch the silver off and see what is under it.' },
      keys: { name: 'Synth', hint: 'Tap a key. Your pet dances.' },
      sand: { name: 'Sand', hint: 'Hold and pour. The colours pile up.' },
    },
  },
];

/** Find a look by id, or the Original: an unknown or dropped id never leaves a blank page. */
export function findLook(id: string | null | undefined): Look {
  return LOOKS.find((l) => l.id === id) ?? LOOKS[0];
}

/** The look `by` places further on, round and round. */
export function stepLook(id: LookId, by: number): Look {
  const i = LOOKS.findIndex((l) => l.id === id);
  return LOOKS[(((i + by) % LOOKS.length) + LOOKS.length) % LOOKS.length];
}
