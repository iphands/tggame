/** What is on the table, and what each thing does to hair. */
import { clamp } from '@tggame/base/shared/num';
import type { CurlMode, Hair, Rgb } from '../../shared/src/hair';
import { HAIR_RADII } from '../../shared/src/radii';
import { sfx } from './audio';
import { BUBBLE, DROP, PUFF, SPARKLE, type Bits } from './bits';

export type Station = 'chair' | 'wash' | 'dry';
export type ToolId = 'scissors' | 'clippers' | 'brush' | 'tongs' | 'dye' | 'tonic' | 'shampoo' | 'shower' | 'towel' | 'dryer';

export interface Tool {
  readonly id: ToolId;
  readonly name: string;
  readonly station: Station;
  /** Picture in `art/`. */
  readonly art: string;
  /** The working end, as a share of the picture. */
  readonly tip: readonly [number, number];
  /** Height in scene pixels when held. */
  readonly size: number;
  /** Degrees it leans in the hand. */
  readonly lean: number;
  readonly hint: string;
}

export const TOOLS: readonly Tool[] = [
  { id: 'scissors', name: 'Scissors', station: 'chair', art: 'scissors', tip: [0.459, 0.25], size: 330, lean: 0, hint: 'Swipe across the hair: it is cut right where the blades go' },
  { id: 'clippers', name: 'Clippers', station: 'chair', art: 'clippers', tip: [0.6, 0.05], size: 300, lean: -14, hint: 'Rub close to the head for a very short cut' },
  { id: 'brush', name: 'Brush', station: 'chair', art: 'brush', tip: [0.46, 0.23], size: 330, lean: -16, hint: 'Stroke the hair to smooth it and sweep it where you like' },
  { id: 'tongs', name: 'Tongs', station: 'chair', art: 'tongs', tip: [0.5, 0.24], size: 330, lean: -24, hint: 'Hold on the hair to curl it, or make it straight' },
  { id: 'dye', name: 'Dye', station: 'chair', art: 'dyebrush', tip: [0.5, 0.06], size: 250, lean: -14, hint: 'Pick a bottle, then paint the hair' },
  { id: 'tonic', name: 'Grow', station: 'chair', art: 'tonic', tip: [0.5, 0.12], size: 210, lean: 132, hint: 'Cut too much? Pour this on and it grows back' },
  { id: 'shampoo', name: 'Shampoo', station: 'wash', art: 'shampoo', tip: [0.5, 0.06], size: 270, lean: -12, hint: 'Rub until the hair is full of bubbles' },
  { id: 'shower', name: 'Shower', station: 'wash', art: 'shower', tip: [0.52, 0.17], size: 330, lean: 0, hint: 'Rinse all the bubbles out' },
  { id: 'towel', name: 'Towel', station: 'dry', art: 'towel', tip: [0.5, 0.5], size: 210, lean: -8, hint: 'Rub to take the worst of the water off' },
  { id: 'dryer', name: 'Dryer', station: 'dry', art: 'dryer', tip: [0.05, 0.3], size: 290, lean: 0, hint: 'Blow the hair dry: it goes where the air goes' },
];

export const toolById = (id: ToolId): Tool => TOOLS.find((tool) => tool.id === id)!;

/** Everything a tool may need to know while it is working. */
export interface Hold {
  x: number; y: number;
  /** How far it has moved since the last step. */
  dx: number; dy: number;
  /** Which way the dryer blows. */
  aim: readonly [number, number];
  dye: Rgb;
  curl: CurlMode;
}

/** How far in front of its nozzle the dryer works. */
const REACH = 120;

/**
 * One sixtieth of a second of a tool on the hair (scissors and clippers cut in `main.ts`, from
 * the pointer's own events). Returns how many strands it touched.
 */
export function work(id: ToolId, hair: Hair, h: Hold, bits: Bits): number {
  const { x, y, dx, dy } = h;
  const moved = Math.hypot(dx, dy);
  // A fast stroke is worked in small steps, so that it leaves no gaps.
  const steps = clamp(Math.ceil(moved / 24), 1, 8);
  let n = 0;
  const along = (each: (px: number, py: number) => number): void => {
    for (let i = 1; i <= steps; i++) n += each(x - dx * (1 - i / steps), y - dy * (1 - i / steps));
  };
  const chance = (p: number): boolean => Math.random() < p;
  switch (id) {
    case 'brush':
      if (moved < 0.5) return 0;
      along((px, py) => hair.brush(px, py, dx / steps, dy / steps, HAIR_RADII.brush));
      if (n) { sfx.brush(); if (chance(0.1)) bits.add(SPARKLE, x, y, 90); }
      break;
    case 'dye':
      along((px, py) => hair.dye(px, py, h.dye, HAIR_RADII.dye));
      if (n) sfx.dye();
      break;
    case 'tongs':
      n = hair.tongs(x, y, h.curl, HAIR_RADII.tongs);
      if (n) { sfx.sizzle(); if (chance(0.15)) bits.add(PUFF, x, y, 50, 0, -1.6); }
      break;
    case 'tonic':
      n = hair.grow(x, y, HAIR_RADII.tonic);
      if (chance(0.3)) bits.add(DROP, x, y, 36, 0, 1);
      if (n) { sfx.grow(); if (chance(0.18)) bits.add(SPARKLE, x, y, 130); }
      break;
    case 'shampoo':
      along((px, py) => hair.shampoo(px, py, HAIR_RADII.shampoo));
      if (n) { sfx.foam(); if (chance(0.28)) bits.add(BUBBLE, x, y, 130, 0, -1); }
      break;
    case 'shower':
      n = hair.rinse(x, y + 70, HAIR_RADII.shower);
      for (let i = 0; i < 3; i++) bits.add(DROP, x, y + 10, 74, 0, 5);
      sfx.water();
      break;
    case 'towel':
      if (moved < 0.5) return 0;
      along((px, py) => hair.dry(px, py, HAIR_RADII.towel, 0.035, 0.3));
      if (n) sfx.towel();
      break;
    case 'dryer':
      n = hair.dry(x + h.aim[0] * REACH, y + h.aim[1] * REACH, HAIR_RADII.dryer, 0.03);
      if (chance(0.22)) bits.add(PUFF, x + h.aim[0] * 30, y + h.aim[1] * 30, 24, h.aim[0] * 7, h.aim[1] * 7);
      sfx.air();
      break;
    default:
  }
  return n;
}

/** The dryer's air: strongest at the nozzle, in a widening cone, never quite steady. */
export function wind(h: Hold, time: number): (x: number, y: number, wet: number, out: [number, number]) => void {
  const [ax, ay] = h.aim;
  return (x, y, wet, out) => {
    const rx = x - h.x, ry = y - h.y;
    const ahead = rx * ax + ry * ay;
    if (ahead < -30 || ahead > 430) return;
    const aside = Math.abs(rx * ay - ry * ax);
    const wide = 60 + ahead * 0.42;
    if (aside > wide) return;
    const flutter = 1 + 0.55 * Math.sin(time * 19 + x * 0.03 + y * 0.05) + 0.3 * Math.sin(time * 31 + y * 0.09);
    const push = 5.2 * (1 - aside / wide) * (1 - ahead / 460) * flutter * (1 - 0.55 * wet);
    out[0] = ax * push;
    out[1] = ay * push - push * 0.22;
  };
}
