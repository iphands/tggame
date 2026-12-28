import { clamp } from '@tggame/base/shared/num';

/** The ready-made looks in the style machine. Choosing one applies it immediately. */
export const HAIR_STYLES = [
  { id: 'long', name: 'Long layers' },
  { id: 'bob', name: 'Soft bob' },
  { id: 'pixie', name: 'Pixie' },
  { id: 'curls', name: 'Curls' },
] as const;

export type HairStyle = (typeof HAIR_STYLES)[number]['id'];

export const isHairStyle = (value: unknown): value is HairStyle =>
  typeof value === 'string' && HAIR_STYLES.some((style) => style.id === value);

export interface Customer {
  readonly id: string;
  readonly name: string;
  readonly skin: string;
  readonly shirt: string;
  readonly hairColour: string;
  readonly style: HairStyle;
}

/** Three deterministic customers; there is no random or networked customer generator. */
export const CUSTOMERS: readonly Customer[] = [
  { id: 'mia', name: 'Mia', skin: '#edbd98', shirt: '#b7a4ed', hairColour: '#5d3b32', style: 'long' },
  { id: 'lulu', name: 'Lulu', skin: '#9a624b', shirt: '#f4b6ce', hairColour: '#302528', style: 'curls' },
  { id: 'sol', name: 'Sol', skin: '#edbd98', shirt: '#a9dfd2', hairColour: '#b86b3f', style: 'pixie' },
];

export const customerById = (id: string): Customer =>
  CUSTOMERS.find((customer) => customer.id === id) ?? CUSTOMERS[0];

export const STRAND_COUNT = 15;

export interface HairState {
  readonly style: HairStyle;
  /** The original/default colour, retained for older saves and the hair underpainting. */
  readonly colour: string;
  /** One colour per lock, including the part of each lock on the top of the head. */
  readonly colours: readonly string[];
  /** One relative length per lock, from short (0.05) to full (1). */
  readonly strands: readonly number[];
  readonly wet: boolean;
  readonly clean: boolean;
  readonly brushed: boolean;
  /** The last style applied by the machine; retained for saved-state compatibility. */
  readonly guide: HairStyle | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** A colour the canvas can use, in the short or long hex form. */
export const isHexColour = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$/.test(value);

/** A fresh customer, with slightly different lock lengths but no chance involved. */
export function initialHair(customer: Customer): HairState {
  const offset = customer.id.length;
  return {
    style: customer.style,
    colour: customer.hairColour,
    colours: Array.from({ length: STRAND_COUNT }, () => customer.hairColour),
    strands: Array.from({ length: STRAND_COUNT }, (_, index) =>
      clamp(0.88 + ((index * 7 + offset) % 5) * 0.03, 0.05, 1),
    ),
    wet: false,
    clean: false,
    brushed: false,
    guide: null,
  };
}

/** Trim one lock and a little of its neighbours, as a scissor swipe would. */
export function cutHair(hair: HairState, index: number, amount: number): HairState {
  const at = Math.round(clamp(index, 0, STRAND_COUNT - 1));
  const cut = clamp(amount, 0, 0.25);
  const strands = hair.strands.map((length, strand) => {
    const distance = Math.abs(strand - at);
    const weight = distance === 0 ? 1 : distance === 1 ? 0.45 : 0;
    return clamp(length - cut * weight, 0.05, 1);
  });
  return { ...hair, strands, brushed: false };
}

/** Brushing changes the finish, never the length or colour. */
export function brushHair(hair: HairState): HairState {
  return { ...hair, brushed: true };
}

/** The sink cleans and wets the hair; there is no timer. */
export function washHair(hair: HairState): HairState {
  return { ...hair, wet: true, clean: true, brushed: false };
}

/** The dryer station removes the wetness. */
export function dryHair(hair: HairState): HairState {
  return { ...hair, wet: false };
}

/** Dye a few neighbouring locks under the finger, never the whole head at once. */
export function dyeHair(hair: HairState, colour: string, index: number): HairState {
  if (!isHexColour(colour) || !Number.isFinite(index)) return hair;
  const at = Math.round(clamp(index, 0, STRAND_COUNT - 1));
  const dyed = colour.toLowerCase();
  const colours = hair.colours.map((current, strand) =>
    Math.abs(strand - at) <= 1 ? dyed : current,
  );
  if (colours.every((saved, strand) => saved === hair.colours[strand])) return hair;
  return { ...hair, colours };
}

/** Apply a fresh full style immediately, preserving colour and wash/dry state. */
export function applyHairStyle(hair: HairState, style: HairStyle): HairState {
  if (!isHairStyle(style)) return hair;
  return {
    ...hair,
    style,
    guide: style,
    strands: Array.from({ length: STRAND_COUNT }, () => 1),
    brushed: false,
  };
}

export const encodeHair = (hair: HairState): string => JSON.stringify(hair);

/** Saved storage is untrusted: keep good fields and fall back to a fresh customer. */
export function decodeHair(text: string | null, customer: Customer): HairState {
  const fallback = initialHair(customer);
  if (!text) return fallback;
  try {
    const value: unknown = JSON.parse(text);
    if (!isRecord(value)) return fallback;
    const colour = isHexColour(value.colour) ? value.colour.toLowerCase() : fallback.colour;
    const strands = Array.isArray(value.strands) && value.strands.length === STRAND_COUNT
      ? value.strands.map((length, index) =>
        isFiniteNumber(length) ? clamp(length, 0.05, 1) : fallback.strands[index],
      )
      : fallback.strands;
    const colours = Array.isArray(value.colours) && value.colours.length === STRAND_COUNT
      ? value.colours.map((saved) => isHexColour(saved) ? saved.toLowerCase() : colour)
      : Array.from({ length: STRAND_COUNT }, () => colour);
    const style = isHairStyle(value.style) ? value.style : fallback.style;
    const savedGuide = isHairStyle(value.guide) ? value.guide : null;
    // Old saves could contain a guide that was never applied. Discard that mismatch
    // rather than resetting the customer's cut hair during decoding.
    return {
      style,
      colour,
      colours,
      strands,
      wet: value.wet === true,
      clean: value.clean === true,
      brushed: value.brushed === true,
      guide: savedGuide && savedGuide !== style ? null : savedGuide,
    };
  } catch {
    return fallback;
  }
}

/** Convert a colour-wheel hue/saturation/lightness triplet to a saved hex colour. */
export function hslToHex(hue: number, saturation: number, lightness: number): string {
  const h = (((hue % 360) + 360) % 360) / 360;
  const s = clamp(saturation, 0, 100) / 100;
  const l = clamp(lightness, 0, 100) / 100;
  if (s === 0) {
    const grey = Math.round(l * 255)
      .toString(16)
      .padStart(2, '0');
    return `#${grey}${grey}${grey}`;
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (offset: number): number => {
    let t = h + offset;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const hex = (value: number): string => Math.round(clamp(value, 0, 1) * 255).toString(16).padStart(2, '0');
  return `#${hex(channel(1 / 3))}${hex(channel(0))}${hex(channel(-1 / 3))}`;
}
