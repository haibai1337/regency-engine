import {
  formatGold,
  militaryActionQuote15,
  militaryDestinations15,
  charterBetween,
  charterFare,
  strategicArmy,
  strategicStacks,
  observedForces15,
  type Birthright15Campaign,
  type Scenario,
} from '../../../packages/core';

export function mapMarch15(
  state: Birthright15Campaign,
  scenario: Scenario,
  realm: string,
  armyId: string,
  canOrder: boolean,
  display = observedForces15(state, realm),
) {
  const army = strategicArmy(display, armyId);
  if (!army) return;
  const local = strategicStacks(display).filter((a) => a.provinceId === army.provinceId);
  const position = local.findIndex((a) => a.id === armyId);
  const readOnly = army.realmId !== realm
    ? 'Foreign stack · Inspection only'
    : !canOrder ? 'March during your domain action.' : '';
  const targets: string[] = [];
  const quotes = new Map<string, { price: string; problem?: string }>();
  // Quote only a single directed edge. A route search could silently buy a detour.
  const source = scenario.provinces.find((p) => p.id === army.provinceId);
  if (!readOnly) {
    for (const id of source ? militaryDestinations15(scenario, source) : []) {
      if (id === army.provinceId) continue;
      try {
        const quote = militaryActionQuote15(state, scenario, realm, {
          kind: 'march', armyId, destination: id,
        });
        const price = formatGold(quote.gold);
        if (quote.funded) {
          targets.push(id);
          quotes.set(id, { price });
        } else {
          quotes.set(id, { price, problem: 'Insufficient funds for this march (' + price + ').' });
        }
      } catch (e) {
        const charter = charterBetween(scenario,army.provinceId,id);
        quotes.set(id, { price: charter ? charterFare(charter,army).toFixed(1)+' GB' : '', problem: (e as Error).message });
      }
    }
  }
  return { army, local, position, readOnly, quotes, targets };
}

export type MapMarch15 = NonNullable<ReturnType<typeof mapMarch15>>;
