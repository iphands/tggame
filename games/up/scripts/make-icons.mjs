// This game's icon art. Run automatically before dev/build; output: client/public/icons/*.png
import { writeIcons } from '@tggame/base/icons';

// 16x16 cat looking up over a roof: # outline, f fur, e ear, g eye, n nose, s scarf, r roof
const ART = [
  '................',
  '..##........##..',
  '..#e#......#e#..',
  '..#ee######ee#..',
  '..#ffffffffff#..',
  '.#ffgfffffgfff#.',
  '.#ffgfffffgfff#.',
  '.#ffffffffffff#.',
  '.#fffffnnfffff#.',
  '..#ffffffffff#..',
  '...##########...',
  '...#ssssssss#...',
  '################',
  '#rrrrrrrrrrrrrr#',
  '#r##r##r##r##rr#',
  '################',
];
const PAL = { '#': [42, 32, 54], f: [255, 246, 232], e: [255, 179, 181], g: [42, 32, 54], n: [240, 118, 139], s: [47, 155, 255], r: [232, 116, 97] };

writeIcons({ art: ART, pal: PAL, bg: [[255, 208, 143], [255, 159, 110], [150, 99, 140]] });
