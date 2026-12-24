import type { Scenario, StoredCampaign } from '../../../packages/core';
export interface RecoveredUnitCard {
  id: string;
  icon: number;
  nativeType: number;
  illustration: string;
  illustrationRecovered: boolean;
  strategicIcon: string;
  title: { id: number; text: string; displayedText: string };
  stats: {
    move: number;
    defense: number;
    morale: number;
    melee: number;
    charge: number;
    missile: number;
    bonusStringId: number;
  };
  bonus: { id: number; text: string | null; displayedText: string | null };
}
export const CARD_RATINGS = [
  ['Move', 'move'],
  ['Defense', 'defense'],
  ['Morale', 'morale'],
  ['Melee', 'melee'],
  ['Charge', 'charge'],
  ['Missile', 'missile'],
] as const;
export function unitCardModel(profile: Scenario['units'][number], registry: RecoveredUnitCard[]) {
  const source = registry.find((r) => r.id === profile.id && r.icon === profile.pc?.icon);
  if (!source || !profile.pc || CARD_RATINGS.some(([, k]) => source.stats[k] !== profile.pc![k]))
    return null;
  const raw = source.bonus.text;
  return {
    source,
    title: source.title.displayedText ?? source.title.text,
    ratings: CARD_RATINGS.map(([label, key]) => ({ label, key, value: profile.pc![key] })),
    bonus: raw?.startsWith('~') ? '' : (source.bonus.displayedText ?? raw ?? ''),
    bonusState:
      raw === null ? 'unknown' : raw.startsWith('~') ? 'sentinel' : raw ? 'text' : 'empty',
  };
}
export function cardRealmIndex(scenario: Scenario, realmId: string) {
  const index = scenario.realms.find((r) => r.id === realmId)?.original?.index;
  return typeof index === 'number' && Number.isInteger(index) ? index : null;
}
/** Membership is authoritative; geography and owner do not merge independent stacks. */
export function inspectionStack(state: Pick<StoredCampaign, 'armies'>, armyId: string) {
  const clicked = state.armies.find((a) => a.id === armyId);
  return clicked
    ? [clicked]
        .flatMap((a) =>
          a.units.map((unit) => ({
            armyId: a.id,
            realmId: a.realmId,
            provinceId: a.provinceId,
            unit,
          })),
        )
    : [];
}
