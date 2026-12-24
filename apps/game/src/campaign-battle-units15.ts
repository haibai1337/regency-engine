import { COMBAT_PROFILES, type CombatEncounter } from '../../../packages/core/tactical-combat';
import type { Scenario } from '../../../packages/core/schema';
import { realmName15 } from './sierra-navigation15';

export type CampaignField15 = Extract<CombatEncounter, { version: 8 }>;
export type CampaignLabels15 = ReturnType<typeof campaignLabels15>;

/** Campaign IDs are opaque. Keep numbers stable through withdrawals and casualties. */
export function campaignLabels15(field: CampaignField15, scenario: Scenario) {
  const slots = { home: 0, away: 0 };
  const stacks = [...new Set(field.units.map((unit) => unit.armyId))];
  return new Map(
    field.units.map((unit) => {
      const slot = ++slots[unit.side];
      const owner = realmName15(scenario, unit.realmId);
      const stack = stacks.indexOf(unit.armyId) + 1;
      const type = COMBAT_PROFILES[unit.profile]!.label;
      const name = `${unit.side === 'home' ? 'Home' : 'Away'} ${slot} · ${type}`;
      const source = `${owner} · Army ${stack}`;
      return [unit.id, { slot, name, source, armyId: unit.armyId, blessed: unit.blessed }];
    }),
  );
}
