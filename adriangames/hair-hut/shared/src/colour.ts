/** Hair dye: the shelf, and the sums behind the colour wheel. */
import { clamp } from '@tggame/base/shared/num';

export const DYES = [
  { name: 'Bubblegum', hex: '#f084b4' },
  { name: 'Cherry', hex: '#c92f4f' },
  { name: 'Copper', hex: '#cf6428' },
  { name: 'Honey', hex: '#e8b454' },
  { name: 'Mint', hex: '#5fcfae' },
  { name: 'Sky', hex: '#5fb0ea' },
  { name: 'Lilac', hex: '#a88be6' },
  { name: 'Grape', hex: '#62409f' },
  { name: 'Platinum', hex: '#efe2c8' },
  { name: 'Chestnut', hex: '#5b3622' },
  { name: 'Liquorice', hex: '#2c2024' },
] as const;

export const isHex = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

/** Hue in turns, the rest 0..1. */
export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 1) + 1) % 1;
  const a = clamp(s, 0, 1) * Math.min(clamp(l, 0, 1), 1 - clamp(l, 0, 1));
  const part = (n: number): string => {
    const k = (n + hue * 12) % 12;
    const v = clamp(l, 0, 1) - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255).toString(16).padStart(2, '0');
  };
  return `#${part(0)}${part(8)}${part(4)}`;
}
