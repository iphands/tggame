// This game's icon art. Run automatically before dev/build; output: client/public/icons/*.png
import { writeIcons } from '@tggame/base/icons';

// 16x16 flea: # outline, y body, d stripes, w eye
const ART = [
  '...#........#...',
  '....#......#....',
  '.....#....#.....',
  '.....######.....',
  '...##yyyyyy##...',
  '..#wwwyyyywww#..',
  '..#w##wyyw##w#..',
  '###w##wyyw##w###',
  '..#wwwyyyywww#..',
  '..#yyyyyyyyyy#..',
  '###dddddddddd###',
  '..#yyyyyyyyyy#..',
  '..#dddddddddd#..',
  '.#.##yyyyyy##.#.',
  '#....######....#',
  '................',
];
const PAL = {
  '#': [34, 36, 46],
  y: [255, 210, 63],
  d: [214, 160, 40],
  w: [255, 255, 255],
};

writeIcons({ art: ART, pal: PAL, bg: [[139, 212, 80], [77, 148, 70], [43, 92, 42]] });
