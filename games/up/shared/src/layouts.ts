/**
 * The tower's floors, drawn by hand: three layouts for each zone, and a round takes one of each.
 *
 * A row is `[height above the zone's floor, x, width, ...what is there]`:
 *   duck       a robot vacuum goes to and fro on it, driven by a duck
 *   cuke       a cucumber lies on it
 *   sprinkler  a lawn sprinkler, on and off
 *   wet        it has just been mopped
 *   fanL fanR  a fan at one end, blowing left or right
 *   biscuit    it is a biscuit: it crumbles
 *   awning     it throws you up
 *   jean       Jean Ralphio is asleep on it. He is soft
 *   box        a cardboard box: a cat that falls a long way is back in the last one it reached
 *   parcel     something useful
 *   slide:dx,seconds[,phase]   it goes to and fro
 *   lift:dy,seconds[,phase]    it goes up and down, and Obie runs it
 * A biscuit is never the only way up: the cat in front breaks it, and all the others wait.
 * No duck directly above or below a biscuit: one says wait and the other says go, and nobody gets past.
 * And `air` is what hangs or flies: `pigeon` (in a tie, on its way to work), `vent` (warm air going
 * up from `h`, `tall` high) and `parcel`.
 */
export type Row = [h: number, x: number, w: number, ...tags: string[]];
export type Air = ['pigeon', h: number, seconds: number, phase?: number] | ['vent', h: number, x: number, tall: number] | ['parcel', h: number, x: number];
export type Layout = { rows: Row[]; air: Air[] };

const ROOFTOPS: Layout[] = [
  {
    rows: [
      [130, 110, 230], [130, 560, 240, 'parcel'],
      [265, 320, 250, 'duck'],
      [405, 60, 210, 'cuke'], [405, 630, 210],
      [565, 360, 180],
      [735, 110, 190, 'parcel'], [735, 600, 200, 'wet'],
      [900, 385, 140, 'chimney'],
      [1080, 385, 130, 'slide:190,5.5'],
      [1260, 50, 240, 'sprinkler'], [1260, 640, 210, 'parcel'],
      [1440, 370, 170, 'box'],
      [1640, 170, 150], [1640, 640, 150, 'awning'],
      [1830, 395, 130, 'chimney'],
      [2020, 610, 230, 'duck'], [2020, 90, 150, 'parcel'],
      [2205, 390, 120, 'slide:150,4.6,0.25'],
      [2390, 110, 200], [2390, 590, 200, 'cuke'],
    ],
    air: [['pigeon', 1000, 8], ['vent', 1480, 60, 560]],
  },
  {
    rows: [
      [140, 60, 200], [140, 375, 150, 'awning'], [140, 650, 190],
      [300, 200, 170], [300, 560, 160, 'parcel'],
      [470, 370, 160, 'wet'],
      [640, 70, 250, 'sprinkler'], [640, 600, 170, 'parcel'],
      [820, 390, 130, 'awning'],
      [1000, 130, 180], [1000, 600, 230, 'duck'],
      [1170, 380, 130, 'slide:180,5'],
      [1360, 80, 190, 'parcel'], [1360, 640, 170, 'cuke'],
      [1540, 365, 180, 'box'],
      [1730, 120, 160], [1730, 620, 150, 'wet'],
      [1920, 340, 220, 'jean'],
      [2120, 80, 170, 'parcel'], [2120, 640, 170, 'fanL'],
      [2300, 365, 170, 'cuke'],
    ],
    air: [['vent', 650, 830, 640], ['pigeon', 1830, 7, 0.4]],
  },
  {
    rows: [
      [130, 310, 280],
      [300, 80, 180, 'parcel'], [300, 640, 170],
      [480, 345, 150, 'chimney'],
      [650, 540, 240, 'duck'], [650, 120, 160, 'parcel'],
      [840, 340, 140, 'slide:170,5'],
      [1030, 70, 210, 'cuke'], [1030, 640, 190, 'fanL'],
      [1210, 360, 170, 'box'],
      [1400, 590, 160, 'parcel'], [1400, 120, 170, 'wet'],
      [1580, 360, 130, 'chimney'],
      [1760, 100, 210, 'sprinkler'], [1760, 610, 150],
      [1950, 370, 150, 'awning'],
      [2150, 120, 180, 'parcel'], [2150, 590, 230, 'duck'],
      [2330, 370, 160],
    ],
    air: [['pigeon', 570, 9], ['pigeon', 2050, 6.5, 0.5]],
  },
];

const PIGEON_CITY: Layout[] = [
  {
    rows: [
      [150, 90, 230], [150, 590, 210, 'parcel'],
      [320, 325, 160],
      [480, 110, 120, 'biscuit'], [480, 660, 120, 'biscuit'],
      [650, 330, 230],
      [1010, 385, 130, 'lift:190,7'],
      [1370, 100, 190, 'box'], [1370, 610, 200, 'parcel'],
      [1550, 370, 150],
      [1730, 90, 160], [1730, 660, 120, 'biscuit'],
      [1900, 350, 190, 'cuke'],
      [2090, 120, 200, 'fanR'], [2090, 610, 120, 'biscuit', 'parcel'],
      [2280, 380, 140, 'slide:180,5'],
      [2470, 80, 210, 'parcel'], [2470, 600, 240, 'duck'],
      [2650, 350, 190],
    ],
    air: [['pigeon', 570, 6], ['pigeon', 1640, 5.4, 0.3], ['pigeon', 2370, 5, 0.7], ['vent', 700, 60, 560]],
  },
  {
    rows: [
      [150, 320, 260],
      [330, 100, 160], [330, 660, 120, 'biscuit', 'parcel'],
      [510, 375, 150],
      [690, 60, 240, 'duck'], [690, 620, 200, 'fanL', 'parcel'],
      [870, 370, 150, 'awning'],
      [1070, 110, 160], [1070, 640, 150, 'parcel'],
      [1260, 380, 140, 'slide:200,6'],
      [1450, 80, 210, 'box'], [1450, 620, 190, 'cuke'],
      [1640, 375, 150],
      [1810, 180, 120, 'biscuit'], [1810, 600, 120, 'biscuit'],
      [1990, 330, 230, 'jean'],
      [2180, 80, 190, 'parcel'], [2180, 640, 170, 'wet'],
      [2360, 375, 140],
      [2550, 120, 120, 'biscuit'], [2550, 650, 120, 'biscuit', 'parcel'],
      [2720, 340, 210],
    ],
    air: [['pigeon', 430, 6.5], ['pigeon', 1360, 5, 0.6], ['pigeon', 2090, 5.6, 0.2]],
  },
  {
    rows: [
      [150, 80, 200, 'parcel'], [150, 620, 200],
      [500, 385, 130, 'lift:170,6'],
      [840, 100, 210, 'cuke'], [840, 580, 240, 'duck'],
      [1020, 370, 150],
      [1200, 150, 120, 'biscuit', 'parcel'], [1200, 610, 170, 'wet'],
      [1380, 360, 180, 'box'],
      [1570, 610, 120, 'biscuit'], [1570, 150, 120, 'biscuit', 'parcel'],
      [1750, 340, 220, 'sprinkler'],
      [1940, 80, 180, 'parcel'], [1940, 640, 180, 'fanL'],
      [2290, 385, 130, 'lift:170,5.6,0.5'],
      [2630, 110, 190], [2630, 610, 190, 'parcel'],
      [2800, 350, 190, 'cuke'],
    ],
    air: [['pigeon', 950, 5.6], ['pigeon', 1660, 5, 0.4], ['pigeon', 2120, 6, 0.8], ['vent', 2000, 40, 540]],
  },
];

const MOON: Layout[] = [
  {
    rows: [
      [300, 110, 210], [300, 590, 210, 'parcel'],
      [600, 365, 170],
      [900, 90, 240, 'duck'], [900, 640, 160, 'parcel'],
      [1210, 385, 130, 'slide:260,7'],
      [1530, 120, 210, 'box'], [1530, 610, 180, 'cuke'],
      [1850, 370, 170],
      [2160, 110, 160], [2160, 640, 160, 'parcel'],
      [2470, 330, 250, 'duck'],
      [2790, 380, 130, 'slide:240,5.5'],
      [3110, 110, 170, 'parcel'], [3110, 630, 170, 'cuke'],
      [3420, 370, 160],
    ],
    air: [['pigeon', 760, 9], ['pigeon', 2000, 8, 0.5], ['parcel', 1700, 450]],
  },
  {
    rows: [
      [300, 320, 260],
      [620, 90, 240, 'duck'], [620, 660, 130, 'biscuit', 'parcel'],
      [940, 375, 150, 'awning'],
      [1270, 90, 190, 'cuke'], [1270, 630, 180, 'parcel'],
      [1600, 390, 120, 'slide:250,6.5'],
      [1910, 110, 200, 'box'], [1910, 610, 180],
      [2230, 370, 160],
      [2550, 100, 170, 'parcel'], [2550, 630, 170, 'cuke'],
      [2870, 330, 240, 'jean'],
      [3190, 120, 160], [3190, 620, 160, 'parcel'],
      [3490, 360, 180],
    ],
    air: [['pigeon', 1100, 8], ['pigeon', 2700, 7, 0.3]],
  },
  {
    rows: [
      [300, 80, 190, 'parcel'], [300, 620, 190],
      [770, 385, 130, 'lift:240,7'],
      [1310, 100, 240, 'duck'], [1310, 600, 190, 'parcel'],
      [1630, 370, 160],
      [1950, 130, 190, 'box'], [1950, 590, 190, 'cuke'],
      [2270, 385, 130, 'slide:240,6'],
      [2590, 100, 160], [2590, 640, 160, 'parcel'],
      [2910, 375, 150, 'awning'],
      [3260, 120, 170, 'parcel'], [3260, 590, 240, 'duck'],
      [3560, 370, 160],
    ],
    air: [['pigeon', 1480, 8, 0.2], ['pigeon', 2440, 7], ['parcel', 3080, 160]],
  },
];

export const ZONES = [
  { name: 'Rooftops', layouts: ROOFTOPS, gap: 200 },
  { name: 'Pigeon City', layouts: PIGEON_CITY, gap: 200 },
  { name: 'The Moon', layouts: MOON, gap: 310 },
] as const;
