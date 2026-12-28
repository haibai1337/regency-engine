import {
  allied,
  commandCost,
  dmControls,
  hostileFortLevel,
  investitureGarrison,
  marchDefenders,
  monsterEncounter,
  provinceController,
  strategicArmy,
  strategicStacks,
  unitsHere,
  validateCommand,
  type Army,
  type Campaign,
  type Scenario,
} from '../../../packages/core';
import { errors } from '../../../packages/ui/strings';

/** Consequences worth confirming even on a zero-cost road. No battle or roll is simulated. */
function marchWarnings(state: Campaign, scenario: Scenario, army: Army, id: string, gold: number) {
  const actor = army.realmId;
  const origin = state.provinces.find((p) => p.id === army.provinceId)!;
  const destination = state.provinces.find((p) => p.id === id)!;
  const warnings: string[] = [];
  const defenders = marchDefenders(state, scenario, actor, destination, army.id);
  if (defenders.length) {
    const units = defenders.reduce((n, other) => n + other.units.length, 0);
    warnings.push(
      `Battle against ${units} enemy ${units === 1 ? 'unit' : 'units'}. Defeat may force retreat or destroy this army.`,
    );
  } else if (origin === destination) warnings.push('Resolve the local encounter.');
  if (army.units.length && !allied(state, actor, provinceController(destination)))
    warnings.push('This march may change military control of the province.');
  const fort = hostileFortLevel(state, destination, actor);
  if (fort) warnings.push(`Hostile fortification · level ${fort}.`);
  if (origin !== destination && army.units.length && provinceController(origin) === actor) {
    const remaining = unitsHere(state, origin.id, actor) - army.units.length;
    if (origin.occupiedBy === actor && !remaining)
      warnings.push('Leaving will end your occupation here.');
    else if (remaining < hostileFortLevel(state, origin, actor))
      warnings.push('The remaining garrison cannot contain the hostile fort here.');
    else if (origin.occupiedBy === actor && remaining < investitureGarrison(state, origin))
      warnings.push('The remaining garrison is too small for investiture.');
  }
  const treasury = state.realms.find((realm) => realm.id === actor)!.treasury;
  if (gold > 0 && gold * 2 >= treasury)
    warnings.push(`Treasury after payment · ${Number((treasury - gold).toFixed(2))} GB.`);
  return warnings;
}

/** Legacy prices a single directed crossing, including roads, via commandCost → movementCost. */
export function legacyMarch(state: Campaign, scenario: Scenario, armyId: string) {
  const army = strategicArmy(state, armyId);
  if (!army) return;
  const actor = state.playerRealm;
  const local = strategicStacks(state).filter((a) => a.provinceId === army.provinceId);
  const position = local.findIndex((a) => a.id === army.id);
  const readOnly = army.realmId !== actor ? 'Foreign forces · Inspection only' : '';
  const targets: string[] = [];
  const quotes = new Map<string, { price: string; problem?: string; warnings: string[] }>();
  if (!readOnly) {
    const origin = scenario.provinces.find((p) => p.id === army.provinceId)!;
    const candidates = monsterEncounter(state, army)
      ? [origin.id, ...origin.adjacent]
      : origin.adjacent;
    for (const destination of candidates) {
      const command = { type: 'MoveArmy', armyId, destination } as const;
      const invalid = validateCommand(state, scenario, actor, command);
      const cost = commandCost(state, scenario, command, actor);
      const gold = dmControls(state, actor) ? 0 : cost.gold;
      const price = `${gold} GB`;
      if (invalid) {
        const problem =
          invalid.code === 'GOLD'
            ? `March costs ${price}. Insufficient funds.`
            : (invalid.detail
                ?.replace('passable recovered border', 'passable border')
                .replace(' (strategic compatibility rule)', '') ?? errors[invalid.code]);
        quotes.set(destination, { price, problem, warnings: [] });
      } else {
        targets.push(destination);
        quotes.set(destination, {
          price,
          warnings: marchWarnings(state, scenario, army, destination, gold),
        });
      }
    }
  }
  return { army, local, position, readOnly, quotes, targets };
}
