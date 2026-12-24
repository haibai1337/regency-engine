import {
  economicHoldingGroups15, holdingContact15, previewDevelopmentOrder15, quotePolitics15, legalCourtSeat15, formatGold, regencyPoints,
  type Birthright15Campaign, type Scenario, type CharacterOverlays35,
  type RegencyAuthorization15, type DevelopmentOrder15,
} from '../../../packages/core';

export const isDevelopmentScreen15 = (kind: string) =>
  ['create-holding', 'rule-province', 'rule-holding', 'realm-rule', 'contest', 'restore-holding'].includes(kind);
export type DevelopmentInput15 = {
  provinceId: string; holdingId: string; targetHoldingId: string;
  holdingType: 'law' | 'guild' | 'temple' | 'source'; targets: string[]; bid: string;
};
/** Presentation conversion only. Costs, eligibility and resolution stay in Court. */
export function developmentOrder15(kind: string, d: DevelopmentInput15): DevelopmentOrder15 {
  if (!/^\d+$/.test(d.bid)) throw Error('Regency influence must be a whole nonnegative number.');
  const bid = regencyPoints(BigInt(d.bid));
  switch (kind) {
    case 'create-holding': return { kind, provinceId: d.provinceId, holdingType: d.holdingType, bid };
    case 'rule-province': return { kind, provinceId: d.provinceId, ...(bid > 0n ? {bid} : {}) };
    case 'rule-holding': return { kind, holdingId: d.holdingId, bid };
    case 'realm-rule': return { kind, targets: d.targets.map((holdingId) => ({ holdingId, bid })) };
    case 'contest': return { kind, attackingHoldingId: d.holdingId, targetHoldingId: d.targetHoldingId, bid };
    case 'restore-holding': return { kind, targetHoldingId: d.holdingId, bid };
    default: throw Error('Choose a development action.');
  }
}
export function developmentReview15(s: Birthright15Campaign, sc: Scenario, b: CharacterOverlays35,
  a: RegencyAuthorization15, kind: string, d: DevelopmentInput15) {
  try {
    const order = developmentOrder15(kind, d);
    const quote = previewDevelopmentOrder15(s, sc, b, a, order);
    return { order, quote, reason: quote.funded ? null : 'Available Treasury / Regency does not cover this order.' };
  } catch (e) { return { reason: (e as Error).message }; }
}

export function contestChoices15(s: Birthright15Campaign, realm: string, restore: boolean) {
  const records = new Map(s.holdings.filter(h => !h.destroyed).map(h => [h.id, h]));
  const groups = economicHoldingGroups15(s.holdings).flatMap(g => {
    const active = g.records.flatMap(r => records.get(r.id) ?? []);
    return active.length ? [{...g, records: active}] : [];
  });
  const attackers = groups.filter(g => g.realmId === realm &&
    (g.activeLevel > 0n || (g.type === 'source' && g.records.some(holdingContact15))));
  const targets = groups.flatMap(target => {
    const holding = target.records[0]!;
    if (restore) {
      const suppressed = target.realmId === realm && s.courtActions15?.state.politics?.contested.some(
        c => c.key === target.key && !c.destroyed && !c.restored);
      return suppressed ? [{holding, attackers: []}] : [];
    }
    if (target.realmId === realm) return [];
    const matching = attackers.filter(g => g.provinceId === target.provinceId &&
      (g.type === target.type || (g.type === 'law' && ['guild', 'temple'].includes(target.type))))
      .map(g => g.records[0]!);
    return matching.length ? [{holding, attackers: matching}] : [];
  });
  return targets;
}

export function palaceSites15(s: Birthright15Campaign, realm: string) {
  return s.provinces.filter(p => p.owner === realm && legalCourtSeat15(s, realm, p.id) &&
    !s.courtActions15!.state.palaces.some(a => a.realmId === realm && a.provinceId === p.id &&
      a.builds.some(build => !build.completed)));
}

// Use the political quote independently of funds and action slots. Changing the direction
// can make a level-zero or capped province invalid even when the realm still owns it.
export function taxTargets15(s: Birthright15Campaign, sc: Scenario, b: CharacterOverlays35,
  a: RegencyAuthorization15, direction: 'raise' | 'lower') {
  return s.provinces.filter(p => {
    if (p.owner !== a.realmId) return false;
    try {
      quotePolitics15(s, sc, b, a, {kind: 'tax-decree', provinceIds: [p.id], direction, opportunity: 'court'});
      return true;
    } catch { return false; }
  });
}

export function courtOptions15(s: Birthright15Campaign, sc: Scenario, b: CharacterOverlays35,
  a: RegencyAuthorization15) {
  const used = (kind: string) => s.courtActions15!.state.orders.some(o =>
    o.authorization.realmId === a.realmId && o.quote.seasonIndex === s.turn &&
    o.status !== 'released' && o.order.kind === kind);
  const option = (name: string, hint: string, order: DevelopmentOrder15 | undefined, reason: string) => {
    if (order) {
      try {
        const q = previewDevelopmentOrder15(s, sc, b, a, order);
        return {name, hint, cost: formatGold(q.gold), reason: q.funded ? '' : 'Insufficient funds'};
      } catch { /* The description below explains the missing requirement. */ }
    }
    return {name, hint, cost: '', reason};
  };
  const site = palaceSites15(s, a.realmId)[0];
  const raise = taxTargets15(s, sc, b, a, 'raise')[0];
  const tax = raise ?? taxTargets15(s, sc, b, a, 'lower')[0];
  return [
    option('Improve Court', 'Raise the Court one level', {kind: 'increase-court', opportunity: 'court'},
      used('increase-court') ? 'Already improved this season' : 'Needs a funded Court with a legal seat and spare capacity'),
    option('Build Palace', 'Start a palace level to increase Court capacity',
      site && {kind: 'build-palace', opportunity: 'court', provinceId: site.id}, 'No eligible owned building site'),
    option('Tax Decree', 'Raise or lower taxes in one or more provinces',
      tax && {kind: 'tax-decree', direction: raise ? 'raise' : 'lower', opportunity: 'court', provinceIds: [tax.id]},
      used('tax-decree') ? 'Already issued this season' : 'No eligible owned province'),
  ];
}

export const SIERRA_ACTION_HELP15: Partial<Record<DevelopmentOrder15['kind'], string>> = {
  'rule-province': 'Rule develops a province or one of your holdings. Choose a level in the province and holding grid.',
  'rule-holding': 'Develop one of your holdings. The current level, political constraints and actual price are reviewed before payment.',
  'realm-rule': 'Develop several holdings together. Select at least two; Court determines the required action opportunities.',
  'create-holding': 'Choose a realm and province, then establish a Law, Guild, Temple or Source holding at level zero.',
  contest: 'Choose a province where you have influence, then a rival holding and your own attacking holding. Opposition is resolved before the result.',
  'restore-holding': 'Restore your own contested holding through the existing political action.',
  fortify: 'Choose an owned province. Compare existing castles with the next level and review this season’s construction payment.',
  agitate: 'Select provinces and raise or lower loyalty. Each selected province has its own gold and Regency influence.',
  'build-road': 'Choose a start province and an eligible neighbor. The map previews the directed connection before construction.',
  assassinate: 'Choose a realm and an actual military target. Finding an agent and the final strike are separate checks.',
  'spy-units': 'Choose a foreign realm and province. A paid mission records its real intelligence report in Court.',
  'assassinate-character': 'Choose a deployed foreign character. A successful strike can cause death and succession.',
  'recruit-lieutenant': 'Review this season’s named candidates, choose a Court seat and confirm the exact hiring fee.',
};
