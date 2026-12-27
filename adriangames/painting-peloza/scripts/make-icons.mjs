// This game's icon art. Run automatically before dev/build; output: client/public/icons/*.png
import { writeIcons } from '@tggame/base/icons';

// 16x16 paintbrush on a grid: # outline, P pink bristles, p shade, w shine, h handle
const ART = [
  '................',
  '.............###',
  '............#Ph#',
  '...........#PPp#',
  '..###......#PPp#',
  '.#hhh#....#PPp#',
  '.#hhh#...#PPp#.',
  '.#hhh#..#PPp#..',
  '.#hhh#.#PPp#...',
  '.#hhh##PPp#....',
  '..###PPP#......',
  '.....#PP#......',
  '......##.......',
  '................',
  '................',
  '................',
];
const PAL = {
  '#': [58, 35, 64],
  P: [255, 111, 165],
  p: [214, 58, 110],
  w: [255, 255, 255],
  h: [255, 210, 63],
};

writeIcons({ art: ART, pal: PAL, bg: [[255, 246], [236, 200], [255, 111]] });
