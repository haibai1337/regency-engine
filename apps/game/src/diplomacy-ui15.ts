/** Diplomacy presentation adapters. Court remains the sole authority for price and execution. */
import {
  characterActor35,
  diplomaticReaction,
  diplomaticOutlook15,
  diplomaticTargetAvailable,
  gorgonDiplomacyBlocked15,
  goldUnits,
  playerAuthorization15,
  playerControls,
  previewDevelopmentOrder15,
  regencyPoints,
  relation,
  rulingRegent,
  formatGold,
  type Birthright15Campaign as State,
  type Scenario,
  type CharacterOverlays35,
  type CourtProjection15,
  type DevelopmentOrder15,
  type DevelopmentQuote15,
  type DiplomaticAsset15,
  type CourtRequest15,
  type RegencyAuthorization15,
} from '../../../packages/core';
import { actionPercent } from './action-chance';
import { parseGoldInput15 } from './player-input15';
import { provinceName15, realmName15 } from './sierra-navigation15';

/** Colour of the other realm's attitude toward the viewer, as in the diplomacy list. */
export function diplomacyRelationClass15(s: State, viewer: string, other: string) {
  const t = relation(s, viewer, other);
  if (
    t?.kind === 'war' ||
    s.warDeclarations?.some(
      (w) => (w.actor === viewer && w.target === other) || (w.actor === other && w.target === viewer),
    )
  )
    return 'war';
  if (diplomaticReaction(s, other, viewer) < 25) return 'dislike';
  if (t?.kind === 'vassal') return 'vassal';
  if (t?.kind === 'alliance') return 'alliance';
  if (t?.kind === 'pact') return 'pact';
  return 'neutral';
}

export type DiplomaticProposal15 = Extract<DevelopmentOrder15, { kind: 'diplomacy' }>;
export type DiplomaticProgress15 = CourtProjection15['orders'][number] & {
  order: DiplomaticProposal15;
};
export type DiplomacyDraft15 = {
  targetRealmId: string;
  treaty: DiplomaticProposal15['treaty'];
  bid: string;
  offerGold: string;
  demandGold: string;
  offerPayment: boolean;
  demandPayment: boolean;
  offerTribute: string;
  demandTribute: string;
  changeOfferTribute: boolean;
  changeDemandTribute: boolean;
  assets: DiplomaticAsset15[];
};
export const DIPLOMATIC_TREATIES15 = {
  unchanged: 'Keep existing agreement',
  peace: 'Make peace / payment agreement',
  pact: 'Seek Permissive Alliance',
  alliance: 'Seek Full Alliance',
  vassal: 'Seek Oath of Fealty',
};
export const emptyDiplomacyDraft15 = (targetRealmId = ''): DiplomacyDraft15 => ({
  targetRealmId,
  treaty: 'unchanged',
  bid: '0',
  offerGold: '0',
  demandGold: '0',
  offerPayment: false,
  demandPayment: false,
  offerTribute: '0',
  demandTribute: '0',
  changeOfferTribute: false,
  changeDemandTribute: false,
  assets: [],
});
export function diplomacyBid15(value: string) {
  if (!/^\d+$/.test(value)) throw Error('Regency influence must be a whole nonnegative number.');
  return regencyPoints(BigInt(value));
}
export function diplomacyOrder15(d: DiplomacyDraft15): DiplomaticProposal15 {
  if (!d.targetRealmId) throw Error('Select a foreign realm.');
  return {
    kind: 'diplomacy',
    targetRealmId: d.targetRealmId,
    treaty: d.treaty,
    bid: diplomacyBid15(d.bid),
    offerGold: parseGoldInput15(d.offerPayment ? d.offerGold : '0'),
    demandGold: parseGoldInput15(d.demandPayment ? d.demandGold : '0'),
    ...(d.changeOfferTribute ? { offerTribute: parseGoldInput15(d.offerTribute) } : {}),
    ...(d.changeDemandTribute ? { demandTribute: parseGoldInput15(d.demandTribute) } : {}),
    ...(d.assets.length ? { assets: d.assets } : {}),
  };
}
export function diplomacyDraftReview15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  realmId: string,
  actorId: string,
  draft: DiplomacyDraft15,
) {
  try {
    const authorization = playerAuthorization15(s, sc, actorId, realmId);
    const order = diplomacyOrder15(draft);
    const quote = previewDevelopmentOrder15(s, sc, b, authorization, order);
    return {
      order,
      quote,
      reason: quote.funded
        ? null
        : 'Available GB / RP do not cover the attempt and offered payment.',
    };
  } catch (e) {
    return { reason: (e as Error).message };
  }
}
export const consideration15 = (units: bigint) => formatGold(goldUnits(units)).replace(' GB', '%');

/** Compare otherwise identical petitions. Keep the unrounded consideration separate
 * from the chance to pass the roll, including the audience and minimum checks. */
export function diplomacyForecast15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  authorization: RegencyAuthorization15,
  draft: DiplomacyDraft15,
) {
  const evaluate = (d: DiplomacyDraft15) => {
    try {
      const terms = diplomaticOutlook15(s, sc, b, authorization, diplomacyOrder15(d));
      const chance = terms.refused || terms.belowMinimum ? 0 : actionPercent(terms.threshold);
      return { ...terms, chance };
    } catch {
      // Bad amounts and illegal exchanges have no odds. The Court review supplies the reason.
      return null;
    }
  };
  const current = evaluate(draft);
  if (!current) return null;
  return {
    ...current,
    compare(patch: Partial<DiplomacyDraft15>, selected: boolean) {
      const other = evaluate({ ...draft, ...patch });
      if (!other) return null;
      const [withTerm, without] = selected ? [current, other] : [other, current];
      return {
        chance: withTerm.chance - without.chance,
        consideration: withTerm.reaction - without.reaction,
      };
    },
  };
}
export type DiplomacyForecast15 = ReturnType<typeof diplomacyForecast15>;

export function chanceChange15(points: number) {
  return `${points > 0 ? '+' : ''}${points} pp`;
}
export function diplomaticCounterpartyProblem15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  realmId: string,
  target: string,
) {
  if (gorgonDiplomacyBlocked15(s, realmId, target))
    return 'Diplomacy with the Gorgon is off in Campaign Access.';
  if (
    !diplomaticTargetAvailable(s, realmId, target) ||
    s.realms.find((r) => r.id === target)?.lieutenantOf
  )
    return 'This realm is unavailable for negotiation.';
  const ruler = rulingRegent(sc, target, s);
  if (!ruler || !characterActor35(b, sc, s, target, ruler.id).eligible)
    return 'No authorized diplomatic ruler is available.';
  if (relation(s, realmId, target)?.lastProposalTurn === s.turn)
    return 'This realm has already considered your proposal this season.';
  return null;
}
export function diplomaticAssetName15(
  s: State,
  sc: Scenario,
  asset: DiplomaticAsset15,
  snapshot?: NonNullable<DevelopmentQuote15['diplomatic']>['assets'],
) {
  const saved = snapshot?.find((a) => a.id === asset.id && a.kind === asset.kind);
  const holding = asset.kind === 'holding' ? s.holdings.find((h) => h.id === asset.id) : undefined;
  const province = saved?.provinceId ?? holding?.provinceId ?? asset.id;
  const level = saved?.level ?? holding?.level ?? s.provinces.find((p) => p.id === province)?.level;
  return `${provinceName15(sc, province)} · ${holding?.type ?? (asset.kind === 'holding' ? 'holding' : 'province')} (${level ?? 'unknown'})`;
}
export function diplomacySummary15(
  s: State,
  sc: Scenario,
  proposer: string,
  order: DiplomaticProposal15,
  quote?: DevelopmentQuote15,
) {
  const petitions = [DIPLOMATIC_TREATIES15[order.treaty]];
  const demands: string[] = [],
    offers: string[] = [];
  if (order.demandGold > 0n) petitions.push(`Request Gold: ${formatGold(order.demandGold)}`);
  for (const asset of order.assets ?? []) {
    (asset.direction === 'offer' ? offers : demands).push(
      diplomaticAssetName15(s, sc, asset, quote?.diplomatic?.assets),
    );
  }
  if (order.demandTribute !== undefined)
    demands.push(
      `Tribute: ${formatGold(order.demandTribute)} / season${order.demandTribute === 0n ? ' (end this obligation)' : ''}`,
    );
  if (order.offerTribute !== undefined)
    offers.push(
      `Tribute: ${formatGold(order.offerTribute)} / season${order.offerTribute === 0n ? ' (end this obligation)' : ''}`,
    );
  if (order.offerGold > 0n) offers.push(`Gold: ${formatGold(order.offerGold)}`);
  return {
    petitions,
    demands,
    offers,
    from: realmName15(sc, proposer),
    to: realmName15(sc, order.targetRealmId),
  };
}
export function diplomaticResponse15(
  s: State,
  sc: Scenario,
  pending: DiplomaticProgress15,
  decision: 'accept' | 'oppose' | 'refuse',
  bid = '0',
): CourtRequest15 {
  const realmId = pending.quote.targets[pending.index]?.responders[pending.responseIndex];
  if (pending.status !== 'committed' || !realmId || !playerControls(s, sc, realmId))
    throw Error('This is not your diplomatic response window.');
  const consentRequired =
    !!pending.order.assets?.length || pending.diplomaticImprovement?.status === 'revised';
  if (decision === 'refuse' && !consentRequired)
    throw Error(
      'Treaty-only proposals use RP opposition and a roll; they have no asset-consent veto.',
    );
  return {
    kind: 'respond',
    orderId: pending.id,
    authorization: playerAuthorization15(s, sc, undefined, realmId),
    side: decision === 'oppose' ? 'oppose' : 'support',
    holdingIds: [],
    bid: decision === 'oppose' ? diplomacyBid15(bid) : regencyPoints(0n),
    ...(consentRequired ? { consent: decision !== 'refuse' } : {}),
  };
}

/** Compare the two saved offers; no quote, valuation or game-state mutation occurs here. */
export function diplomaticRevisionChanges15(
  s: State,
  sc: Scenario,
  p: DiplomaticProgress15,
): string[] {
  const prior = p.diplomaticImprovement;
  if (!prior || prior.status !== 'revised') return [];
  const changes: string[] = [];
  for (const [field, label, seasonal] of [
    ['offerGold', 'Gold offered', false],
    ['demandGold', 'Gold requested', false],
    ['offerTribute', 'Tribute offered', true],
    ['demandTribute', 'Tribute requested', true],
  ] as const) {
    const before = prior.originalOrder[field],
      after = p.order[field];
    if (before !== after)
      changes.push(
        `${label}: ${before === undefined ? 'keep current' : formatGold(before)} → ${after === undefined ? 'keep current' : formatGold(after)}${seasonal ? ' / season' : ''}`,
      );
  }
  for (const direction of ['offer', 'request'] as const) {
    const before = prior.originalOrder.assets?.find(
      (a) => a.kind === 'holding' && a.direction === direction,
    );
    const after = p.order.assets?.find((a) => a.kind === 'holding' && a.direction === direction);
    if (before?.id !== after?.id)
      changes.push(
        `${direction === 'offer' ? 'Holding offered' : 'Holding requested'}: ${before ? diplomaticAssetName15(s, sc, before, prior.originalQuote.diplomatic?.assets) : 'none'} → ${after ? diplomaticAssetName15(s, sc, after, p.quote.diplomatic?.assets) : 'none'}`,
      );
  }
  return changes;
}
