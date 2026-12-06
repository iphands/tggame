// This game's icon art. Run automatically before dev/build; output: client/public/icons/*.png
import { writeIcons } from '@tggame/base/icons';

// 16x16 wrestler on the clay: # outline, s sand, y body, r mawashi, w eyes
const ART = [
  '................',
  '.....######.....',
  '...##ssssss##...',
  '..#ssssssssss#..',
  '..#sssyyyysss#..',
  '.#ssyyyyyyyyss#.',
  '.#syywwyywwyys#.',
  '.#syyyyyyyyyyys#',
  '.#syyrrrrrryys#.',
  '.#ssrrrrrrrrss#.',
  '..#syyrrrryys#..',
  '..#ssyyyyyyss#..',
  '...##ssssss##...',
  '.....######.....',
  '................',
  '................',
];
const PAL = {
  '#': [31, 36, 64],
  s: [222, 178, 116],
  y: [255, 210, 63],
  r: [214, 64, 44],
  w: [255, 255, 255],
};

writeIcons({ art: ART, pal: PAL, bg: [[120, 70], [34, 24], [22, 16]] });
