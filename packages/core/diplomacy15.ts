/** Quantity-safe adapter of existing Sierra diplomacy, not a second relationship model. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import {
  diplomacyFactors,
  diplomacyRollThreshold,
  diplomaticTargetAvailable,
  gorgonDiplomacyBlocked15,
  vassalageProblem,
  applyDiplomaticAgreement,
  diplomaticAssetReaction,
} from './diplomacy';
import { relation } from './selectors';
import { rulingRegent } from './regents';
import { characterActor35, type CharacterOverlays35 } from './character-sheets';
import { regencyResources15 } from './regency15';
import { courtQuote15, type DevelopmentQuote15 } from './court-actions-state15';
import type { DiplomaticOrder15, DiplomaticAsset15 } from './diplomacy-state15';
import type { RegencyAuthorization15 } from './regency-state15';
import { goldUnits, goldFromGB, goldFromLegacyGB, regencyPoints } from './quantities';
import { incorporationProblem15, refreshTitlePermissions15 } from './fealty15';
import { domainSurvives } from './domains';
import { holdingGroupKey15 } from './economy15';
import { transferProvinceTitle } from './warfare';
import { inspectContract15 } from './trade-magic15';
import { findById } from './immutable-data';

const crownUnavailable = "Diplomacy with Gorgon's Crown is disabled in Advanced Options.";

/** The existing diplomatic ownership rules, with the 1.5 suppression/frozen-entitlement guards. */
export function diplomaticAssetProblem15(
  s: State,
  actor: string,
  target: string,
  item: DiplomaticAsset15,
): string | null {
  if (gorgonDiplomacyBlocked15(s, actor, target)) return crownUnavailable;
  const owner = item.direction === 'offer' ? actor : target;
  if (item.kind !== 'province' && item.includeArmies !== undefined)
    return 'Stationed armies may accompany a province, never a holding-only offer.';
  const holding = item.kind === 'province' ? undefined : findById(s.holdings, item.id);
  const p = findById(s.provinces, item.kind === 'province' ? item.id : holding?.provinceId);
  if (!p) return 'Choose an existing province or holding.';
  if (p.contested || p.militaryContested)
    return 'Diplomatic assets must be in an uncontested province.';
  if (item.kind === 'province') {
    if (p.owner !== owner) return 'Only the current sovereign may offer this province.';
  } else {
    if (p.occupiedBy) return 'Holdings in occupied provinces cannot be negotiated.';
    const h = holding!;
    if (h.realmId !== owner || h.destroyed || h.suppression15?.military)
      return 'Only the actual owner’s surviving holding without military suppression may be negotiated.';
  }
  const cp = s.courtActions15?.state;
  const settled = (season: number) =>
    cp?.maintenance?.boundaries.some((m) => m.season === season && m.stage === 'closed');
  if (
    cp?.awaitingMaintenance ||
    cp?.maintenance?.boundaries.some((m) => m.stage !== 'closed') ||
    ((s.regency15?.state.boundary?.seasonIndex ?? 0) >= s.turn &&
      !settled(s.regency15!.state.boundary!.seasonIndex)) ||
    cp?.commerce?.collections.some((c) => c.seasonIndex >= s.turn && !settled(c.seasonIndex)) ||
    cp?.politics?.collections.some((c) => c.season >= s.turn && !settled(c.season))
  )
    return 'Finish frozen Maintenance and collection receipts before exchanging assets.';
  if (
    cp?.politics?.claims.some(
      (c) =>
        c.season >= s.turn &&
        c.provinceId === p.id &&
        !(cp?.politics?.collections ?? []).some(
          (r) => settled(r.season) && r.seizures.some((x) => x.claimId === c.id),
        ),
    )
  )
    return 'Settle this province’s pending Seizure claims before exchanging assets.';
  if (s.effects.some((e) => e.provinceId === p.id && (e.cast15?.remainingCollections ?? 0) > 0))
    return 'Settle this province’s promised spell collections before exchanging assets.';
  return null;
}
export function diplomaticAssetOptions15(s: State, actor: string, target: string) {
  const options: DiplomaticAsset15[] = [];
  for (const [kind, records] of [
    ['province', s.provinces],
    ['holding', s.holdings],
  ] as const)
    for (const record of records)
      for (const direction of ['offer', 'request'] as const) {
        const item: DiplomaticAsset15 = {
          kind,
          id: record.id,
          direction,
          ...(kind === 'province' ? { includeArmies: true } : {}),
        };
        if (!diplomaticAssetProblem15(s, actor, target, item)) options.push(item);
      }
  return options;
}
/** Snapshot every item before any ownership changes. Net survival is tested atomically. */
export function diplomaticAssetTerms15(
  s: State,
  sc: Scenario,
  actor: string,
  order: DiplomaticOrder15,
  ownOrderId?: string,
) {
  if (!order.assets?.length) return undefined;
  if (order.treaty === 'vassal')
    throw Error('Negotiate assets separately from an oath or incorporation.');
  if (order.assets.some((a) => a.includeArmies) && !s.courtActions15!.state.commerce)
    throw Error('Army transfers require the existing shared military/commerce replay checkpoint.');
  if (
    s.courtActions15!.state.orders.some(
      (o) => o.id !== ownOrderId && ['reserved', 'committed'].includes(o.status),
    )
  )
    throw Error('Finish or cancel already committed assets and orders before this exchange.');
  const seen = new Set<string>();
  const assets = order.assets.map((item) => {
    const key = `${item.kind}:${item.id}`;
    if (seen.has(key)) throw Error('Each asset may occur only once in an exchange.');
    seen.add(key);
    const problem = diplomaticAssetProblem15(s, actor, order.targetRealmId, item);
    if (problem) throw Error(problem);
    const holding = item.kind === 'holding' ? s.holdings.find((h) => h.id === item.id)! : null;
    const p = s.provinces.find((p) => p.id === (holding?.provinceId ?? item.id))!;
    const from = item.direction === 'offer' ? actor : order.targetRealmId;
    const armies =
      item.kind === 'province' && item.includeArmies
        ? s.armies
            .filter((a) => a.units.length && a.realmId === from && a.provinceId === p.id)
            .map((a) => ({
              id: a.id,
              units: a.units.map((u) => ({ id: u.id, type: u.type, strength: u.strength })),
              moved: a.moved,
              ...(a.retreatedTurn === undefined ? {} : { retreatedTurn: a.retreatedTurn }),
              ...(a.charteredTurn === undefined ? {} : { charteredTurn: a.charteredTurn }),
              musterValueUnits: a.units
                .reduce((sum, u) => {
                  const profile = sc.units.find((p) => p.id === u.type);
                  if (!profile?.pc)
                    throw Error('A recovered unit profile is required to value a negotiated army.');
                  return sum + goldFromLegacyGB(profile.cost);
                }, 0n)
                .toString(),
            }))
        : undefined;
    return {
      kind: item.kind,
      id: item.id,
      direction: item.direction,
      ...(item.includeArmies === undefined ? {} : { includeArmies: item.includeArmies }),
      from,
      to: item.direction === 'offer' ? order.targetRealmId : actor,
      provinceId: p.id,
      level: holding?.level ?? p.level,
      ...(armies ? { armies } : {}),
    };
  });
  const provinces = new Map(assets.filter((x) => x.kind === 'province').map((x) => [x.id, x.to]));
  const holdings = new Map(assets.filter((x) => x.kind === 'holding').map((x) => [x.id, x.to]));
  const armies = new Map(assets.flatMap((x) => (x.armies ?? []).map((a) => [a.id, x.to] as const)));
  const projected = {
    ...s,
    provinces: s.provinces.map((p) =>
      provinces.has(p.id) ? { ...p, owner: provinces.get(p.id)! } : p,
    ),
    holdings: s.holdings.map((h) =>
      holdings.has(h.id) ? { ...h, realmId: holdings.get(h.id)! } : h,
    ),
    armies: s.armies.map((a) => (armies.has(a.id) ? { ...a, realmId: armies.get(a.id)! } : a)),
  };
  if ([actor, order.targetRealmId].some((id) => !domainSurvives(projected, sc, id)))
    throw Error(
      'This exchange would extinguish a domain. Use an explicitly authorized incorporation instead.',
    );
  return assets;
}

/** Accepted PC diplomacy supplies consensual title authority; no hostile occupation or extra fee.
 * Holdings retain their actual record IDs, unlike source merging. No other assets follow them. */
export function completeDiplomaticAssets15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  actor: string,
  order: DiplomaticOrder15,
  snapshot: NonNullable<DevelopmentQuote15['diplomatic']>['assets'],
  orderId: string,
) {
  const assets = diplomaticAssetTerms15(s, sc, actor, order, orderId);
  if (!assets || JSON.stringify(assets) !== JSON.stringify(snapshot))
    throw Error('The negotiated ownership, level or consent terms changed; the exchange is stale.');
  if (regencyResources15(s, order.targetRealmId).goldAvailable < order.demandGold)
    throw Error('The counterparty can no longer fund its accepted consideration.');
  for (const asset of assets) {
    if (asset.kind === 'province')
      transferProvinceTitle(
        s,
        asset.to,
        s.provinces.find((p) => p.id === asset.id)!,
        true,
      );
    else s.holdings.find((h) => h.id === asset.id)!.realmId = asset.to;
    for (const army of asset.armies ?? []) {
      const transferred = s.armies.find((a) => a.id === army.id)!;
      // Title bargains transfer troops, not the old owner's actual people.
      delete transferred.characterIds;
      transferred.realmId = asset.to;
    }
  }
  const provinces = new Set(assets.filter((a) => a.kind === 'province').map((a) => a.id));
  const holdings = new Set(assets.filter((a) => a.kind === 'holding').map((a) => a.id));
  // Contest follows the records. Its group key includes the owner, even on a partial sale.
  const politics = s.courtActions15!.state.politics;
  if (politics && holdings.size)
    politics.contested = politics.contested.flatMap((c) => {
      if (c.destroyed || c.restored) return c;
      const recordIds = c.recordIds.filter((id) => holdings.has(id));
      if (!recordIds.length) return c;
      const h = findById(s.holdings, recordIds[0])!;
      const moved = { ...c, owner: h.realmId, key: holdingGroupKey15(h), recordIds };
      return recordIds.length === c.recordIds.length
        ? moved
        : [{ ...c, recordIds: c.recordIds.filter((id) => !holdings.has(id)) }, moved];
    });
  for (const c of s.courtActions15!.state.consents)
    if (provinces.has(c.provinceId)) c.allowed = false;
  for (const route of s.tradeRoutes) {
    if (['terminated', 'destroyed'].includes(route.status ?? '')) continue;
    if (
      !holdings.has(route.guildId!) &&
      !holdings.has(route.contract15?.otherGuildId ?? '') &&
      !route.contract15?.path.some((id) => provinces.has(id))
    )
      continue;
    const q = inspectContract15(s, sc, route);
    if (!q.eligible) {
      route.status = 'inactive';
      route.reason = `Title transfer: ${q.reason}`;
    }
  }
  for (const line of s.leyLines ?? [])
    if (
      line.status !== 'destroyed' &&
      (holdings.has(line.fromHoldingId) || holdings.has(line.toHoldingId))
    ) {
      line.status = 'inactive';
      line.reason = 'Title transfer: current Source authority required';
    }
  refreshTitlePermissions15(s, sc, b);
}

/** A blank or under-minimum petition can be priced for display, but cannot be submitted. */
export function diplomaticOutlook15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  a: RegencyAuthorization15,
  order: DiplomaticOrder15,
  ownOrderId?: string,
) {
  const target = s.realms.find((r) => r.id === order.targetRealmId);
  if (gorgonDiplomacyBlocked15(s, a.realmId, order.targetRealmId)) throw Error(crownUnavailable);
  if (
    !diplomaticTargetAvailable(s, a.realmId, order.targetRealmId) ||
    !target ||
    target.lieutenantOf ||
    (!s.unrestrictedDiplomacy && s.realms.find((r) => r.id === a.realmId)?.behavior === 'monsters')
  )
    throw Error('Choose an active foreign domain that can negotiate.');
  const ruler = rulingRegent(sc, target.id, s);
  if (!ruler || !characterActor35(b, sc, s, target.id, ruler.id).eligible)
    throw Error('The foreign ruler has no reviewed diplomatic response authority.');
  const court = courtQuote15(s, a.realmId).effectiveLevel;
  if (!s.unrestrictedDiplomacy && !court)
    throw Error('A functioning Court is required for diplomacy.');
  const t = relation(s, a.realmId, target.id);
  if (t?.lastProposalTurn === s.turn)
    throw Error('This domain has already considered your proposal this season.');
  if (order.offerGold && order.demandGold) throw Error('Offer or request a payment, not both.');
  const assets = diplomaticAssetTerms15(s, sc, a.realmId, order, ownOrderId);
  const empty =
    order.treaty === 'unchanged' &&
    !assets &&
    !order.offerGold &&
    !order.demandGold &&
    order.offerTribute === undefined &&
    order.demandTribute === undefined;
  if (order.treaty === 'vassal') {
    if (sc.realms.find((r) => r.id === target.id)?.domainType === 'holding') {
      const problem = incorporationProblem15(s, sc, b, a.realmId, target.id, true, true);
      if (problem) throw Error(problem);
    }
    const problem = vassalageProblem(s, sc, a.realmId, target.id);
    if (problem) throw Error(problem);
  }
  if (regencyResources15(s, target.id).goldAvailable < order.demandGold)
    throw Error('The target cannot fund the requested payment.');
  const factors = diplomacyFactors(
    s,
    sc,
    a.realmId,
    target.id,
    order.treaty === 'unchanged' ? 'peace' : order.treaty,
    a.characterId,
  );
  const reaction =
    BigInt(factors.base + factors.align + factors.ability) * 120n +
    2n * order.offerGold -
    3n * order.demandGold +
    5n * (order.offerTribute ?? 0n) -
    10n * (order.demandTribute ?? 0n) +
    BigInt(diplomaticAssetReaction(s, sc, order.assets ?? [], false)) * 120n +
    (assets ?? []).reduce(
      (sum, asset) =>
        sum +
        (asset.direction === 'offer' ? 1n : -2n) *
          (asset.armies ?? []).reduce((value, a) => value + BigInt(a.musterValueUnits), 0n),
      0n,
    );
  const minimum =
    ['peace', 'unchanged'].includes(order.treaty) && order.demandGold
      ? 60
      : order.treaty === 'unchanged' &&
          !order.assets?.some((x) => x.direction === 'request') &&
          !order.demandTribute
        ? 0
        : factors.minimum;
  const refused = !s.unrestrictedDiplomacy && factors.ambassador < 10;
  const belowMinimum = !s.unrestrictedDiplomacy && reaction < BigInt(minimum) * 120n;
  const threshold = diplomacyRollThreshold(reaction / 600n + factors.divination, order.bid, court);
  return { empty, refused, belowMinimum, reaction, minimum, threshold, assets, provinceId: factors.provinceId };
}

export function quoteDiplomacy15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  a: RegencyAuthorization15,
  order: DiplomaticOrder15,
  ownOrderId?: string,
): Omit<
  DevelopmentQuote15,
  'seasonIndex' | 'round' | 'realmId' | 'characterId' | 'standard' | 'personal' | 'courtSlots'
> {
  const { empty, refused, belowMinimum, reaction, minimum, threshold, assets, provinceId } =
    diplomaticOutlook15(s, sc, b, a, order, ownOrderId);
  if (empty) throw Error('Select assets or payment terms to negotiate.');
  if (refused) throw Error('The target refuses an audience at its current reaction and alignment.');
  if (belowMinimum)
    throw Error(
      `The offer is below the ${minimum}% consideration threshold. RP affects the roll only after your offer qualifies.`,
    );
  if (a.characterId !== rulingRegent(sc, a.realmId, s)!.id && order.bid > 0n)
    throw Error('A lieutenant may negotiate but cannot modify the roll with the regent’s RP.');
  return {
    targets: [
      {
        provinceId,
        holdingId: null,
        holdingType: null,
        groupKey: null,
        level: 0,
        dc: threshold,
        personalBonus: 0,
        gold: goldFromGB(1n),
        bid: regencyPoints(1n + order.bid),
        responders: [order.targetRealmId],
      },
    ],
    gold: goldUnits(goldFromGB(1n) + order.offerGold),
    rp: regencyPoints(1n + order.bid),
    skill: 'none',
    diplomatic: {
      reactionUnits: reaction.toString(),
      minimum,
      threshold,
      ...(assets ? { assets } : {}),
    },
  };
}
export function resolveDiplomaticAgreement15(
  s: State,
  a: RegencyAuthorization15,
  order: DiplomaticOrder15,
  reactionUnits: string,
  accepted: boolean,
) {
  if (gorgonDiplomacyBlocked15(s, a.realmId, order.targetRealmId)) throw Error(crownUnavailable);
  let t = relation(s, a.realmId, order.targetRealmId);
  if (!t) {
    t = {
      a: a.realmId,
      b: order.targetRealmId,
      kind: 'peace',
      opinion: 0,
      reactionA: 50,
      reactionB: 50,
      since: s.turn,
    };
    s.treaties.push(t);
  }
  t.lastProposalTurn = s.turn;
  if (!accepted) return;
  const reaction = BigInt(reactionUnits) / 120n;
  if (order.treaty !== 'unchanged')
    applyDiplomaticAgreement(
      s,
      a.realmId,
      order.targetRealmId,
      order.treaty,
      Number(reaction < 0n ? 0n : reaction > 150n ? 150n : reaction),
    );
  for (const [payer, recipient, amount] of [
    [a.realmId, order.targetRealmId, order.offerTribute],
    [order.targetRealmId, a.realmId, order.demandTribute],
  ] as const) {
    if (amount === undefined) continue;
    s.tributes = (s.tributes ?? []).filter(
      (t) => !(t.payer === payer && t.recipient === recipient),
    );
    if (amount > 0n) s.tributes.push({ id: `tribute-${s.nextId++}`, payer, recipient, amount });
  }
}
