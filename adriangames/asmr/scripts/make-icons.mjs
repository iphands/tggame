// This game's icon art. Run automatically before dev/build; output: client/public/icons/*.png
import { writeIcons } from '@tggame/base/icons';

// 16x16: a bubble and a rain droplet on a calm plum ground. # outline, B bubble, D droplet, w shine
const ART = [
  '................',
  '....####........',
  '..##BBBB##......',
  '.#BBBBBB#..##...',
  '.#wBBBBB#.#DD#..',
  '.#BBBBBB#.#DD#..',
  '..#BBBB#...#D#..',
  '...####....#D#..',
  '............#D#.',
  '............#D#.',
  '.............##.',
  '................',
  '................',
  '................',
  '................',
  '................',
];
const PAL = {
  '#': [240, 234, 255],
  B: [184, 169, 232],
  D: [140, 190, 255],
  w: [255, 255, 255],
};

writeIcons({ art: ART, pal: PAL, bg: [[43, 35, 64], [43, 35, 64], [43, 35, 64]] });
