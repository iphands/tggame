// This game's icon art. Run automatically before dev/build; output: client/public/icons/*.png
import { writeIcons } from '@tggame/base/icons';

// 16x16 snowball flying over its shadow: # outline, w snow, s shade, d shadow
const ART = [
  '................',
  '.....######.....',
  '...##wwwwww##...',
  '..#wwwwwwwwww#..',
  '..#wwwwwwwwws#..',
  '.#wwwwwwwwwwss#.',
  '.#wwwwwwwwwwss#.',
  '.#wwwwwwwwwsss#.',
  '.#swwwwwwwssss#.',
  '..#sswwwwssss#..',
  '..#sssssssss#...',
  '...##ssssss##...',
  '.....######.....',
  '................',
  '....dddddddd....',
  '......dddd......',
];
const PAL = {
  '#': [27, 36, 64],
  w: [250, 252, 255],
  s: [205, 222, 245],
  d: [14, 30, 64],
};

writeIcons({ art: ART, pal: PAL, bg: [[61, 139, 255], [29, 59, 110], [15, 34, 68]] });
