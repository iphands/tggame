/**
 * The five nights: each a house, what is in it, and the plan Jean Ralphio and Obie follow through
 * it. Pure data, the same on both sides, so none of it is ever sent.
 *
 * A house is 1600 by 1000, seen from above. A **slot** is a dashed outline that wants one kind of
 * thing (or `n` of them, stacked). A **pad** is a ring that wants mice standing in it: while
 * enough are, its door is open, or (a `signal`) the cat takes it as "now!". A **board** squeaks
 * unless the rug in its slot covers it. Doors stop only the two animals: a mouse goes under.
 *
 * A plan is a list of beats, done one after the other. The cat's and the dog's run side by side
 * and wait for each other with flags.
 */
import { HEAVE_NEED, type ItemKind } from './constants.js';

export type SolidStyle = 'counter' | 'stove' | 'fridge' | 'table' | 'wall' | 'sofa' | 'shelf' | 'mantel' | 'dresser' | 'plant';
export type Solid = { x: number; y: number; w: number; h: number; style: SolidStyle };
export type Prize = 'chicken' | 'salmon' | 'sausages' | 'cheeseboard' | 'cake';
/** `job`: what the checklist says. */
export type Slot = { id: string; takes: ItemKind; x: number; y: number; n: number; job: string };
export type Pad = { x: number; y: number; r: number; need: number; job: string; /** The door it holds open; none: a signal. */ door?: number };
export type Door = { x: number; y: number; w: number; h: number };
export type Board = { x: number; y: number; w: number; h: number; /** The slot whose rug covers it. */ slot: number };

export type Beat =
  /** Trot there, round the furniture. */
  | { do: 'go'; x: number; y: number }
  /** Sit until a slot is full; until a pad is held; until a flag is up. */
  | { do: 'slot'; slot: string }
  | { do: 'pad'; pad: number }
  | { do: 'wait'; flag: string }
  | { do: 'set'; flag: string }
  /** Leap onto the furniture, or back down; and walk along the top. */
  | { do: 'up'; x: number; y: number }
  | { do: 'down'; x: number; y: number }
  | { do: 'along'; x: number; y: number }
  /** Tug at something (a fridge door) for a while. */
  | { do: 'tug'; ms: number; at: { x: number; y: number } }
  /** Nudge the prize over the edge, to land there. Something soft in `slot` saves the day. */
  | { do: 'nudge'; x: number; y: number; slot?: string }
  | { do: 'take' }
  /** It is stuck. Everybody round Obie, and heave. */
  | { do: 'heave' }
  /** The prize is in the bed: they have done it. */
  | { do: 'give' };

export type House = {
  title: string;
  prize: Prize;
  /** What is new tonight, in a line. */
  hint: string;
  ms: number;
  solids: Solid[];
  slots: Slot[];
  pads: Pad[];
  doors: Door[];
  boards: Board[];
  items: { kind: ItemKind; x: number; y: number }[];
  /** One lies on a squeaky board: worth it, on tiptoe. */
  cheese: [number, number][];
  /** Where the prize waits, up high. */
  at: { x: number; y: number };
  bed: { x: number; y: number };
  /** The mouse hole. */
  hole: { x: number; y: number };
  /** The robot vacuum goes round and round through these. */
  vac?: [number, number][];
  /** There is a grandfather clock, here. */
  clock?: { x: number; y: number };
  /** Flag that opens the fridge (only a picture). */
  fridge?: string;
  start: [{ x: number; y: number }, { x: number; y: number }];
  plans: [Beat[], Beat[]];
};

/** As written below: a `big` entry is only there for a big crew. */
type Extra<T> = T & { big?: true };
type Draft = Omit<House, 'solids' | 'slots' | 'boards' | 'items'> & {
  solids: [number, number, number, number, SolidStyle][];
  slots: Extra<Omit<Slot, 'n'> & { n?: number }>[];
  /** By the id of the slot that covers it. */
  boards: [number, number, number, number, string][];
  items: Extra<{ kind: ItemKind; x: number; y: number }>[];
};

const go = (x: number, y: number): Beat => ({ do: 'go', x, y });
const wait = (flag: string): Beat => ({ do: 'wait', flag });
const set = (flag: string): Beat => ({ do: 'set', flag });
const slot = (id: string): Beat => ({ do: 'slot', slot: id });
const pad = (n: number): Beat => ({ do: 'pad', pad: n });
const heave: Beat = { do: 'heave' };

const DRAFTS: Draft[] = [
  {
    title: 'The Roast Chicken',
    prize: 'chicken',
    hint: 'Carry things to their outlines. Heavy ones want more of you.',
    ms: 110_000,
    solids: [
      [260, 0, 900, 120, 'counter'], [1160, 0, 190, 120, 'stove'], [1350, 0, 250, 170, 'fridge'], [620, 430, 330, 170, 'table'],
      [0, 480, 250, 30, 'wall'], [1500, 860, 100, 140, 'plant'],
    ],
    slots: [
      { id: 'step', takes: 'stool', x: 400, y: 172, job: 'The stool, to the counter' },
      { id: 'soft', takes: 'cushion', x: 960, y: 200, job: 'The cushion, under the chicken' },
      { id: 'mat1', takes: 'mat', x: 420, y: 700, job: 'A rug, over the squeaky board' },
      { id: 'mat2', takes: 'mat', x: 1080, y: 330, job: 'A rug, by the stove', big: true },
      { id: 'mat3', takes: 'mat', x: 720, y: 700, job: 'A rug, by the table', big: true },
    ],
    pads: [],
    doors: [],
    boards: [[360, 640, 120, 120, 'mat1'], [1020, 270, 120, 120, 'mat2'], [660, 640, 120, 120, 'mat3']],
    items: [
      { kind: 'stool', x: 1220, y: 760 }, { kind: 'cushion', x: 1420, y: 420 }, { kind: 'mat', x: 130, y: 300 },
      { kind: 'mat', x: 900, y: 900, big: true }, { kind: 'mat', x: 1450, y: 640, big: true },
    ],
    cheese: [[120, 160], [560, 340], [1230, 200], [1540, 260], [1040, 620], [1340, 920], [640, 920], [450, 670]],
    at: { x: 900, y: 62 },
    bed: { x: 170, y: 800 },
    hole: { x: 780, y: 950 },
    start: [{ x: 210, y: 620 }, { x: 330, y: 880 }],
    plans: [
      [go(400, 270), slot('step'), { do: 'up', x: 400, y: 62 }, { do: 'along', x: 820, y: 62 }, { do: 'nudge', x: 960, y: 200, slot: 'soft' }, set('fallen'), { do: 'along', x: 620, y: 62 }, { do: 'down', x: 560, y: 220 }, go(250, 660)],
      [go(1130, 330), wait('fallen'), go(1010, 225), { do: 'take' }, go(1080, 330), go(1000, 660), heave, go(720, 700), go(420, 700), go(185, 800), { do: 'give' }],
    ],
  },
  {
    title: 'The Whole Salmon',
    prize: 'salmon',
    hint: 'Stand in the ring together to hold the door for them.',
    ms: 120_000,
    solids: [
      [1340, 0, 260, 190, 'fridge'], [940, 0, 400, 110, 'counter'], [780, 0, 40, 380, 'wall'], [780, 560, 40, 440, 'wall'], [1060, 640, 300, 170, 'table'], [170, 880, 380, 120, 'sofa'], [0, 440, 70, 110, 'plant'],
    ],
    slots: [
      { id: 'step', takes: 'crate', x: 1270, y: 164, job: 'The crate, beside the fridge' },
      { id: 'soft', takes: 'cushion', x: 1470, y: 262, job: 'The cushion, under the salmon' },
      { id: 'mat1', takes: 'mat', x: 620, y: 470, job: 'A rug, by the door' },
      { id: 'mat2', takes: 'mat', x: 350, y: 380, job: 'A rug, near the bed' },
      { id: 'mat3', takes: 'mat', x: 1100, y: 470, job: 'A rug, in the kitchen', big: true },
    ],
    pads: [{ x: 700, y: 260, r: 62, need: 2, job: 'Hold the door', door: 0 }],
    doors: [{ x: 786, y: 380, w: 28, h: 180 }],
    boards: [[560, 410, 120, 120, 'mat1'], [290, 320, 120, 120, 'mat2'], [1040, 410, 120, 120, 'mat3']],
    items: [
      { kind: 'crate', x: 930, y: 880 }, { kind: 'cushion', x: 300, y: 740 }, { kind: 'mat', x: 960, y: 220 }, { kind: 'mat', x: 1480, y: 880 }, { kind: 'mat', x: 100, y: 680, big: true },
      { kind: 'crate', x: 1500, y: 560, big: true },
    ],
    cheese: [[620, 100], [90, 90], [650, 440], [700, 900], [900, 640], [1540, 420], [1420, 740], [1200, 930], [90, 780]],
    at: { x: 1470, y: 90 },
    bed: { x: 170, y: 230 },
    hole: { x: 660, y: 940 },
    fridge: 'open',
    start: [{ x: 330, y: 200 }, { x: 220, y: 370 }],
    plans: [
      [go(690, 430), pad(0), go(900, 430), go(1180, 260), slot('step'), wait('open'), { do: 'up', x: 1270, y: 62 }, { do: 'along', x: 1390, y: 80 }, { do: 'nudge', x: 1470, y: 262, slot: 'soft' }, set('fallen'), { do: 'along', x: 1270, y: 62 }, { do: 'down', x: 1190, y: 220 }, go(900, 430), pad(0), go(690, 430), go(330, 200)],
      [go(690, 520), pad(0), go(900, 500), go(1500, 285), { do: 'tug', ms: 3800, at: { x: 1470, y: 150 } }, set('open'), go(1480, 420), wait('fallen'), go(1450, 290), { do: 'take' }, go(1100, 470), heave, go(900, 470), pad(0), go(620, 470), go(350, 380), go(185, 235), { do: 'give' }],
    ],
  },
  {
    title: 'A String of Sausages',
    prize: 'sausages',
    hint: 'The robot vacuum is out. Keep clear of it.',
    ms: 140_000,
    solids: [
      [1240, 0, 360, 110, 'shelf'], [1100, 0, 36, 230, 'wall'], [1100, 400, 36, 196, 'wall'], [1100, 560, 500, 36, 'wall'], [480, 600, 290, 120, 'table'], [500, 0, 400, 110, 'counter'], [0, 420, 60, 120, 'plant'],
    ],
    slots: [
      { id: 'step', takes: 'books', x: 1290, y: 162, n: 3, job: 'Three books, to climb on' },
      { id: 'soft', takes: 'cushion', x: 1490, y: 190, job: 'The cushion, under the sausages' },
      { id: 'mat1', takes: 'mat', x: 960, y: 315, job: 'A rug, outside the pantry' },
      { id: 'mat2', takes: 'mat', x: 430, y: 280, job: 'A rug, near the bed' },
      { id: 'mat3', takes: 'mat', x: 690, y: 300, job: 'A rug, by the counter', big: true },
    ],
    pads: [],
    doors: [],
    boards: [[900, 255, 120, 120, 'mat1'], [370, 220, 120, 120, 'mat2'], [630, 240, 120, 120, 'mat3']],
    items: [
      { kind: 'books', x: 180, y: 900 }, { kind: 'books', x: 660, y: 920 }, { kind: 'books', x: 1300, y: 860 }, { kind: 'cushion', x: 1480, y: 720 }, { kind: 'mat', x: 420, y: 920 }, { kind: 'mat', x: 1080, y: 900 },
      { kind: 'mat', x: 1530, y: 920, big: true },
    ],
    cheese: [[620, 480], [620, 780], [1540, 500], [1180, 60], [1180, 500], [980, 60], [120, 620], [880, 920], [1220, 660], [460, 250]],
    at: { x: 1450, y: 56 },
    bed: { x: 170, y: 200 },
    hole: { x: 1180, y: 950 },
    vac: [[300, 500], [960, 500], [960, 810], [300, 810]],
    start: [{ x: 330, y: 130 }, { x: 200, y: 350 }],
    plans: [
      [go(960, 260), go(1210, 260), slot('step'), { do: 'up', x: 1290, y: 56 }, { do: 'along', x: 1375, y: 56 }, { do: 'nudge', x: 1490, y: 190, slot: 'soft' }, set('fallen'), { do: 'along', x: 1290, y: 56 }, { do: 'down', x: 1200, y: 260 }, go(960, 260), go(330, 130)],
      [go(960, 380), go(1250, 400), wait('fallen'), go(1450, 230), { do: 'take' }, go(1200, 320), heave, go(960, 315), go(690, 300), heave, go(430, 280), go(185, 205), { do: 'give' }],
    ],
  },
  {
    title: 'The Cheese Board',
    prize: 'cheeseboard',
    hint: 'No cushion tonight. Give the signal so it falls while the clock strikes.',
    ms: 120_000,
    solids: [
      [640, 0, 640, 110, 'mantel'], [420, 0, 40, 330, 'wall'], [420, 510, 40, 490, 'wall'], [1400, 0, 200, 260, 'dresser'], [800, 560, 360, 150, 'sofa'], [1500, 860, 100, 140, 'plant'],
    ],
    slots: [
      { id: 'step', takes: 'crate', x: 720, y: 164, job: 'The crate, to the mantelpiece' },
      { id: 'mat1', takes: 'mat', x: 600, y: 420, job: 'A rug, outside the bedroom' },
      { id: 'mat2', takes: 'mat', x: 230, y: 520, job: 'A rug, near the bed' },
      { id: 'mat3', takes: 'mat', x: 900, y: 400, job: 'A rug, by the sofa', big: true },
    ],
    pads: [
      { x: 330, y: 200, r: 62, need: 2, job: 'Hold the door', door: 0 },
      { x: 1290, y: 470, r: 62, need: 2, job: 'Signal: as the clock strikes!' },
    ],
    doors: [{ x: 426, y: 330, w: 28, h: 180 }],
    boards: [[540, 360, 120, 120, 'mat1'], [170, 460, 120, 120, 'mat2'], [840, 340, 120, 120, 'mat3']],
    items: [
      { kind: 'crate', x: 1320, y: 860 }, { kind: 'mat', x: 640, y: 880 }, { kind: 'mat', x: 1520, y: 420 }, { kind: 'mat', x: 100, y: 100, big: true },
    ],
    cheese: [[560, 80], [630, 390], [980, 820], [1540, 640], [1340, 100], [90, 420], [330, 640], [760, 920], [1240, 640]],
    at: { x: 1010, y: 56 },
    bed: { x: 190, y: 800 },
    hole: { x: 1080, y: 950 },
    clock: { x: 1500, y: 130 },
    start: [{ x: 200, y: 640 }, { x: 320, y: 860 }],
    plans: [
      [go(350, 390), pad(0), go(540, 390), go(720, 260), slot('step'), { do: 'up', x: 720, y: 56 }, { do: 'along', x: 935, y: 56 }, pad(1), { do: 'nudge', x: 1060, y: 200 }, set('fallen'), { do: 'along', x: 720, y: 56 }, { do: 'down', x: 640, y: 230 }, go(540, 390), pad(0), go(350, 390), go(200, 640)],
      [go(350, 450), pad(0), go(540, 450), go(1180, 300), wait('fallen'), go(1100, 235), { do: 'take' }, go(900, 400), heave, go(600, 420), go(540, 420), pad(0), go(350, 420), go(230, 520), go(200, 790), { do: 'give' }],
    ],
  },
  {
    title: 'The Birthday Cake',
    prize: 'cake',
    hint: 'Everything at once. It is a very big cake.',
    ms: 160_000,
    solids: [
      [1180, 0, 420, 115, 'dresser'], [500, 0, 40, 400, 'wall'], [500, 580, 40, 420, 'wall'], [1040, 0, 40, 330, 'wall'], [1040, 510, 40, 490, 'wall'], [700, 520, 180, 130, 'table'], [1260, 640, 240, 120, 'sofa'], [600, 0, 380, 100, 'counter'],
    ],
    slots: [
      { id: 'step', takes: 'crate', x: 1230, y: 168, job: 'The crate, to the dresser' },
      { id: 'top', takes: 'books', x: 1330, y: 165, n: 2, job: 'Two books, to reach the top' },
      { id: 'soft', takes: 'cushion', x: 1500, y: 205, job: 'The cushion, under the cake' },
      { id: 'mat1', takes: 'mat', x: 930, y: 420, job: 'A rug, by the archway' },
      { id: 'mat2', takes: 'mat', x: 340, y: 490, job: 'A rug, near the bed' },
      { id: 'mat3', takes: 'mat', x: 640, y: 420, job: 'A rug, by the door', big: true },
    ],
    pads: [{ x: 400, y: 200, r: 66, need: 2, job: 'Hold the door', door: 0 }],
    doors: [{ x: 506, y: 400, w: 28, h: 180 }],
    boards: [[870, 360, 120, 120, 'mat1'], [280, 430, 120, 120, 'mat2'], [580, 360, 120, 120, 'mat3']],
    items: [
      { kind: 'crate', x: 780, y: 900 }, { kind: 'books', x: 120, y: 120 }, { kind: 'books', x: 1520, y: 880 }, { kind: 'cushion', x: 380, y: 900 }, { kind: 'mat', x: 1160, y: 900 }, { kind: 'mat', x: 600, y: 180 },
      { kind: 'mat', x: 1540, y: 520, big: true },
    ],
    cheese: [[920, 180], [960, 930], [560, 940], [1120, 80], [1360, 900], [1540, 400], [240, 940], [80, 300], [300, 80], [960, 390], [1180, 560]],
    at: { x: 1470, y: 58 },
    bed: { x: 170, y: 640 },
    hole: { x: 620, y: 780 },
    vac: [[620, 300], [960, 300], [960, 800], [620, 800]],
    clock: { x: 1560, y: 290 },
    start: [{ x: 200, y: 470 }, { x: 310, y: 760 }],
    plans: [
      [go(430, 460), pad(0), go(620, 460), go(1140, 420), slot('step'), slot('top'), { do: 'up', x: 1230, y: 58 }, { do: 'along', x: 1395, y: 58 }, { do: 'nudge', x: 1500, y: 205, slot: 'soft' }, set('fallen'), { do: 'along', x: 1250, y: 58 }, { do: 'down', x: 1180, y: 280 }, go(1140, 390), go(620, 460), pad(0), go(430, 460), go(200, 470)],
      [go(430, 520), pad(0), go(620, 520), go(1140, 450), go(1300, 420), wait('fallen'), go(1470, 250), { do: 'take' }, go(1250, 420), heave, go(1140, 420), go(930, 420), go(780, 420), heave, go(640, 420), go(620, 490), pad(0), go(430, 490), go(340, 490), heave, go(185, 630), { do: 'give' }],
    ],
  },
];

export const NIGHTS = DRAFTS.length;

function build(d: Draft, big: boolean): House {
  const keep = (e: { big?: true }): boolean => big || !e.big;
  const slots = d.slots.filter(keep).map(({ big: _, ...s }): Slot => ({ ...s, n: s.n ?? 1 }));
  const at = (id: string): number => slots.findIndex((s) => s.id === id);
  return {
    ...d,
    solids: d.solids.map(([x, y, w, h, style]) => ({ x, y, w, h, style })),
    slots,
    // (a board whose rug is only for a big crew is only there for one)
    boards: d.boards.filter((b) => at(b[4]) >= 0).map(([x, y, w, h, id]) => ({ x, y, w, h, slot: at(id) })),
    items: d.items.filter(keep).map(({ kind, x, y }) => ({ kind, x, y })),
  };
}
const HOUSES: [House, House][] = DRAFTS.map((d) => [build(d, false), build(d, true)]);

/** The house of night `no` (from 1), as a big crew finds it or a small one. */
export const houseOf = (no: number, big: boolean): House => HOUSES[Math.max(0, Math.min(NIGHTS - 1, no - 1))][big ? 1 : 0];

/** How many it takes to heave, in a crew of `crew`: never every one of a small one. */
export const heaveNeed = (crew: number): number => Math.max(1, Math.min(HEAVE_NEED, crew - 1));
/** And how many a pad wants. */
export const padNeed = (p: Pad, crew: number): number => Math.max(1, Math.min(p.need, crew - 1));
