// Draws cover.svg, the card on the Game Night shelf, with the game's own Jean Ralphio, Obie and
// fleas: a canvas context that writes SVG instead of pixels, for just the calls art.ts makes.
// Run it again when they change: npx tsx scripts/make-cover.ts
import { writeFileSync } from 'node:fs';
import { SvgPen } from '@tggame/base/client/svgPen';
import { CAT, DOG } from '../shared/src/constants';
import { INK, face, flea } from '../client/src/art';

const W = 800;
const H = 500;
const pen = new SvgPen();
const g = pen as unknown as CanvasRenderingContext2D;
const at = (x: number, y: number, size: number, a: number, draw: () => void): void => {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(size, size);
  draw();
  g.restore();
};
at(268, 296, 2.05, -0.07, () => face(g, CAT, 'calm'));
at(566, 318, 1.85, 0.08, () => face(g, DOG, 'itchy'));
for (const [x, y, r, color, a, sip] of [[196, 116, 19, '#ffd23f', -0.3, false], [412, 88, 24, '#ff9bd2', 0.2, false], [560, 128, 19, '#7bdff2', 0.1, true], [704, 118, 21, '#ffb26b', 0.4, false], [84, 214, 17, '#b8f2a5', -0.4, false]] as const) at(x, y, 1, a, () => flea(g, r, color, sip));

const daisy = (x: number, y: number, s: number): string => `<use href="#daisy" transform="translate(${x} ${y}) scale(${s})"/>`;
const hop = (d: string): string => `<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 14"/>`;
writeFileSync(
  new URL('../cover.svg', import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<!-- drawn by scripts/make-cover.ts: change it there -->
<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5ec8ff"/><stop offset="1" stop-color="#d9f4ff"/></linearGradient>
<g id="daisy"><g fill="#fff" stroke="${INK}" stroke-width="2"><circle cx="-7" r="6"/><circle cx="7" r="6"/><circle cy="-7" r="6"/><circle cy="7" r="6"/></g><circle r="5" fill="#ffd23f"/></g>
<path id="plank" d="M4 260V136L34 108L64 136V260z" fill="#c98d55" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/></defs>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
${Array.from({ length: 12 }, (_, i) => `<use href="#plank" x="${i * 68 - 8}"/>`).join('')}
<path d="M-10 262Q200 226 400 246T810 240V510H-10z" fill="#7cc46a" stroke="${INK}" stroke-width="6"/>
<path d="M-10 400Q200 372 400 388T810 380V510H-10z" fill="#66b155"/>
${daisy(60, 330, 1)}${daisy(742, 300, 0.9)}${daisy(116, 452, 1.3)}${daisy(420, 464, 1.2)}${daisy(724, 440, 1.3)}
${hop('M220 108Q300 20 384 74')}${hop('M442 76Q510 30 552 98')}
${pen.out.join('\n')}
</svg>
`,
);
console.log('cover.svg written');
