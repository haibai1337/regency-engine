import {
  previewDevelopmentOrder15,
  type Birthright15Campaign as State,
  type Scenario,
  type CharacterOverlays35,
  type RegencyAuthorization15,
  type DevelopmentOrder15,
} from '../../../packages/core';

/** Read-only legal availability using the same quote as confirmation; never substitutes UI rules. */
export function specialActionReview15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  a: RegencyAuthorization15,
  order: DevelopmentOrder15,
) {
  try {
    const quote = previewDevelopmentOrder15(s, sc, b, a, order);
    return {
      quote,
      reason: quote.funded ? null : 'Available Treasury / Regency does not cover this order.',
    };
  } catch (e) {
    return { reason: (e as Error).message };
  }
}
