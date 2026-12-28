/** Scene-unit radii used by the hair mechanics. These are not screen sizes. */
export const HAIR_RADII = {
  scissors: 13,
  clippers: 34,
  brush: 74,
  tongs: 62,
  dye: 46,
  tonic: 80,
  shampoo: 74,
  shower: 88,
  towel: 96,
  dryer: 135,
} as const;

/** The local tools in the first guide pass; shower and dryer stay directional. */
export type GuideId = Exclude<keyof typeof HAIR_RADII, 'shower' | 'dryer'>;

/** Nominal local guide sizes, not a swept path or an exact affected-area map. */
export const GUIDE_RADIUS: Readonly<Record<GuideId, number>> = {
  scissors: HAIR_RADII.scissors,
  clippers: HAIR_RADII.clippers,
  brush: HAIR_RADII.brush,
  tongs: HAIR_RADII.tongs,
  dye: HAIR_RADII.dye,
  tonic: HAIR_RADII.tonic,
  shampoo: HAIR_RADII.shampoo,
  towel: HAIR_RADII.towel,
};
