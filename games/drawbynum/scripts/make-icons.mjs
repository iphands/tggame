// This game's icon art. Run automatically before dev/build; output: client/public/icons/*.png
import { writeIcons } from '@tggame/base/icons';

// 16x16 half-coloured heart on a grid: # outline, R red, r shade, w shine, g a cell still to do
const ART = [
  '................',
  '..###....###....',
  '.#RRR#..#ggg#...',
  '#RwRRR##ggggg#..',
  '#RwRRRRRggggg#..',
  '#RRRRRRRggggg#..',
  '#RRRRRRRggggg#..',
  '.#RRRRRRgggg#...',
  '..#RRRRRggg#....',
  '...#rRRRgg#.....',
  '....#rRRg#......',
  '.....#rR#.......',
  '......##........',
  '................',
  '................',
  '................',
];
const PAL = {
  '#': [31, 36, 64],
  R: [255, 93, 115],
  r: [214, 58, 84],
  w: [255, 255, 255],
  g: [233, 236, 245],
};

writeIcons({ art: ART, pal: PAL, bg: [[30, 40], [63, 50], [148, 70]] });
