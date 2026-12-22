// Draws cover.svg, the card on the Game Night shelf, with the game's own art: base's `SvgPen` is a
// canvas context that writes SVG instead of pixels. Run it again when the art changes:
// npx tsx scripts/make-cover.ts
import { writeFileSync } from 'node:fs';
import { CAT, DOG, face } from '@tggame/base/client/pals';
import { SvgPen } from '@tggame/base/client/svgPen';
import { INK, mouse, prize } from '../client/src/art';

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
at(196, 252, 1.75, 0.09, () => face(g, CAT, 'calm'));
at(612, 268, 1.62, -0.09, () => face(g, DOG, 'calm'));
at(404, 372, 2, 0, () => prize(g, 'chicken'));
for (const [x, y, a, color] of [[252, 440, -0.35, '#ffd23f'], [548, 444, Math.PI + 0.35, '#7bdff2'], [330, 470, -0.9, '#ff9bd2'], [478, 472, Math.PI + 0.9, '#b8f2a5']] as const) at(x, y, 1.45, a, () => mouse(g, color));

const star = (x: number, y: number, r: number): string => `<path d="M${x} ${y - r}l${r * 0.25} ${r * 0.75}l${r * 0.75} ${r * 0.25}l${-r * 0.75} ${r * 0.25}l${-r * 0.25} ${r * 0.75}l${-r * 0.25} ${-r * 0.75}l${-r * 0.75} ${-r * 0.25}l${r * 0.75} ${-r * 0.25}z" fill="#ffe9a8"/>`;
writeFileSync(
  new URL('../cover.svg', import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<!-- drawn by scripts/make-cover.ts: change it there -->
<defs><linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c3268"/><stop offset="1" stop-color="#4a529c"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#wall)"/>
<g stroke="${INK}" stroke-width="7" stroke-linejoin="round"><rect x="290" y="26" width="220" height="196" rx="6" fill="#14172f"/></g>
<circle cx="424" cy="92" r="42" fill="#ffe9a8"/><circle cx="406" cy="80" r="38" fill="#14172f"/>
${star(330, 70, 10)}${star(356, 168, 8)}${star(474, 176, 10)}${star(470, 52, 6)}${star(330, 124, 6)}
<path d="M400 26V222M290 124H510" stroke="#6b73bd" stroke-width="9"/><rect x="290" y="26" width="220" height="196" rx="6" fill="none" stroke="#6b73bd" stroke-width="12"/><rect x="282" y="18" width="236" height="212" rx="8" fill="none" stroke="${INK}" stroke-width="5"/>
<path d="M318 230L482 230L590 500H210z" fill="#dfe6ff" opacity=".12"/>
<rect x="-10" y="392" width="820" height="120" fill="#b97a4b" stroke="${INK}" stroke-width="6"/>
<path d="M-10 424H810M-10 466H810" stroke="#84502f" stroke-width="4" opacity=".6"/>
${pen.out.join('\n')}
</svg>
`,
);
console.log('cover.svg written');
