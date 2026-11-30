/** Small pictures drawn cell by cell. */
import type { Art } from '../puzzle.js';

const INK = '#1f2440';

export const heart: Art = {
  id: 'heart',
  title: 'Heart',
  palette: { k: INK, r: '#ff5d73', d: '#d63a54', w: '#ffffff' },
  rows: [
    '................',
    '..kkkk....kkkk..',
    '.krrrrk..krrrrk.',
    'krwwrrrkkrrrrrdk',
    'krwrrrrrrrrrrrdk',
    'krrrrrrrrrrrrrdk',
    'krrrrrrrrrrrrddk',
    '.krrrrrrrrrrddk.',
    '..krrrrrrrrddk..',
    '...krrrrrrddk...',
    '....krrrrddk....',
    '.....krrddk.....',
    '......kddk......',
    '.......kk.......',
    '................',
    '................',
  ],
};

export const duck: Art = {
  id: 'duck',
  title: 'Duck',
  palette: { y: '#ffd23f', w: '#f0b400', o: '#ff8c42', k: INK, b: '#7bdff2' },
  rows: [
    '................',
    '......yyyy......',
    '.....yyyyyy.....',
    '.....yykyyyoo...',
    '.....yyyyyyooo..',
    '.....yyyyyy.....',
    '......yyyy......',
    '.y...yyyyyy.....',
    '.yy.yyyyyyyy....',
    '.yyyyywwwyyyy...',
    '.yyyyyywwwyyy...',
    '..yyyyyywwyyy...',
    '...yyyyyyyyy....',
    'bbbbyyyyyyybbbbb',
    'bbbbbbbbbbbbbbbb',
    '................',
  ],
};

export const fish: Art = {
  id: 'fish',
  title: 'Clownfish',
  palette: { k: INK, o: '#ff8c42', w: '#ffffff', b: '#7bdff2' },
  rows: [
    '..............b.',
    '............b...',
    '.....kkkkkk.....',
    'kk..koowwoookk..',
    'kok.koowwoooook.',
    'kookoowwooookok.',
    'kooooowwoooooook',
    'kooooowwoooooook',
    'kookoowwoooooook',
    'kok.koowwoooook.',
    'kk..koowwoookk..',
    '.....kkkkkk.....',
    '................',
    '..b.............',
    '.b..............',
    '................',
  ],
};

export const apple: Art = {
  id: 'apple',
  title: 'Apple',
  palette: { k: INK, r: '#e63946', d: '#b3202e', w: '#ffffff', g: '#3ddc97' },
  rows: [
    '........kk......',
    '.......kgk......',
    '...kkk.kkkkk....',
    '..krrrkkrrrrk...',
    '.krwrrrrrrrrrk..',
    '.krwrrrrrrrrrk..',
    'krrrrrrrrrrrrdk.',
    'krrrrrrrrrrrrdk.',
    'krrrrrrrrrrrrdk.',
    'krrrrrrrrrrrddk.',
    '.krrrrrrrrrddk..',
    '.krrrrrrrrrddk..',
    '..krrrrrrrddk...',
    '...kkkrrkkkk....',
    '......kk........',
    '................',
  ],
};
