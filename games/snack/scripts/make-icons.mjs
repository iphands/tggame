// This game's icon art. Run automatically before dev/build; output: client/public/icons/*.png
import { writeIcons } from '@tggame/base/icons';

// 16x16 roast chicken on its plate under the moon: # outline, y moon, c crust, h shine, b bone, p plate
const ART = [
  '................',
  '...yyy..........',
  '..yy............',
  '..yy......y.....',
  '..yyy.y.........',
  '...yyyy.####....',
  '......##cccc##..',
  '.....#chhcccc##.',
  '....#chhccccccc#',
  '.##.#chccccccc##',
  '#bb##cccccccc#b#',
  '#bbb#ccccccc#bb#',
  '.##############.',
  '#pppppppppppppp#',
  '.#pppppppppppp#.',
  '..############..',
];
const PAL = {
  '#': [34, 36, 46],
  y: [255, 233, 168],
  c: [213, 128, 58],
  h: [255, 201, 138],
  b: [255, 246, 232],
  p: [223, 230, 245],
};

writeIcons({ art: ART, pal: PAL, bg: [[71, 79, 150], [44, 50, 104], [20, 23, 47]] });
