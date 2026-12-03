export const FEATURES = ['leaves', 'bark', 'flowers', 'fruit'] as const;
export type Feature = (typeof FEATURES)[number];

/** Label used in the R3 result text ("Match on bark: 66%"). */
export const RESULT_LABEL: Record<Feature, string> = {
  leaves: 'leaves',
  bark: 'bark',
  flowers: 'flowers',
  fruit: 'fruit',
};

/** Label shown on the feature card (R21). */
export const CARD_LABEL: Record<Feature, string> = {
  leaves: 'Leaves or needles',
  bark: 'Bark',
  flowers: 'Flowers',
  fruit: 'Fruit, seeds or cones',
};

export function isFeature(value: unknown): value is Feature {
  return typeof value === 'string' && (FEATURES as readonly string[]).includes(value);
}
