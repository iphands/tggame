/** Accessories and expressions the customer can wear, in scene-pixel coordinates. */

export type AccessoryId = 'none' | 'bow' | 'pearls' | 'daisy' | 'headband' | 'hat' | 'beret';
export type FaceId = 'neutral' | 'happy' | 'sad' | 'mad' | 'duck';

export interface Accessory {
  readonly id: AccessoryId;
  readonly name: string;
  /** Picture in `art/`, or null for no accessory. */
  readonly art: string | null;
  /** Where it sits over the hair, in scene pixels. */
  readonly rect: readonly [number, number, number, number];
}

export const ACCESSORIES: readonly Accessory[] = [
  { id: 'none', name: 'None', art: null, rect: [0, 0, 0, 0] },
  { id: 'bow', name: 'Pink bow', art: 'acc-bow', rect: [548, 214, 758, 377] },
  { id: 'pearls', name: 'Pearl clip', art: 'acc-pearls', rect: [585, 345, 775, 393] },
  { id: 'daisy', name: 'Daisy clip', art: 'acc-daisy', rect: [330, 298, 480, 400] },
  { id: 'headband', name: 'Headband', art: 'acc-headband', rect: [368, 148, 656, 436] },
  { id: 'hat', name: 'Sun hat', art: 'acc-hat', rect: [282, 60, 742, 390] },
  { id: 'beret', name: 'Beret', art: 'acc-beret', rect: [302, 95, 722, 394] },
];

export const FACES: readonly { readonly id: FaceId; readonly name: string }[] = [
  { id: 'neutral', name: 'Smile' },
  { id: 'happy', name: 'Happy' },
  { id: 'sad', name: 'Sad' },
  { id: 'mad', name: 'Mad' },
  { id: 'duck', name: 'Duck lips' },
];

/** The rectangle cropped from each customer painting for the expression overlays. */
export const FACE_RECT = [320, 330, 704, 660] as const;

export const accessoryById = (id: AccessoryId): Accessory =>
  ACCESSORIES.find((item) => item.id === id) ?? ACCESSORIES[0];

export const isAccessoryId = (value: unknown): value is AccessoryId =>
  typeof value === 'string' && ACCESSORIES.some((item) => item.id === value);

export const isFaceId = (value: unknown): value is FaceId =>
  typeof value === 'string' && FACES.some((item) => item.id === value);

/** Picture key for a customer's painted expression overlay. */
export const expressionKey = (body: string, face: FaceId): string => `${body}-face-${face}`;
