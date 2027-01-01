/** One NPC revision of an incoming offer, independently reconstructed from retail/source evidence. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import type { CourtProjection15 } from './court-actions-state15';
import type { DiplomaticOrder15, DiplomaticAsset15 } from './diplomacy-state15';
import { diplomaticAssetProblem15 } from './diplomacy15';
import { playerControls } from './fealty';
import { rulingRegent } from './regents';
import { character35, type CharacterOverlays35 } from './character-sheets';
import { economicForecast15 } from './economy15';
import { regencyResources15 } from './regency15';
import { diplomaticReaction } from './diplomacy';
import { randomInt } from './random';
import { goldUnits, goldFromGB, GOLD_UNITS_PER_GB as GB } from './quantities';

type Pending = CourtProjection15['orders'][number];
const alliance = (o: DiplomaticOrder15) => ['pact', 'alliance', 'vassal'].includes(o.treaty);

/** Read-only eligibility: inspecting a response never draws random numbers or quotes a new order. */
export function diplomaticImprovementProblem15(s: State, sc: Scenario, p: Pending): string | null {
  if (p.order.kind !== 'diplomacy' || p.status !== 'committed')
    return 'No incoming proposal is awaiting a response.';
  if (p.diplomaticImprovement) return 'Only one improvement may be requested for this proposal.';
  if (p.bidding?.round || p.bidding?.stage === 'counter')
    return 'Terms are fixed once Regency bidding begins.';
  if (playerControls(s, sc, p.authorization.realmId))
    return 'Improve is available only for offers made by an independent NPC.';
  if (
    p.quote.targets[p.index]?.responders[p.responseIndex] !== p.order.targetRealmId ||
    !playerControls(s, sc, p.order.targetRealmId)
  )
    return 'Only the current player recipient may request an improvement.';
  if (
    s.courtActions15!.state.orders.some(
      (o) => o.id !== p.id && ['reserved', 'committed'].includes(o.status),
    )
  )
    return 'Finish other reserved proposals before requesting an improvement.';
  const terms = p.order.assets ?? [];
  if (
    terms.some(
      (a) => terms.filter((b) => a.kind === b.kind && a.direction === b.direction).length > 1,
    )
  )
    return 'The original improvement supports one province and one holding in each direction; this larger exchange keeps its existing terms.';
  if (!alliance(p.order) && !terms.some((a) => a.direction === 'request') && !p.order.demandTribute)
    return 'The original proposer has no supported demand or alliance terms to revise.';
  return null;
}

/** Called only inside a validated Court transaction. Cash and property remain entirely unexecuted. */
export function revisedDiplomaticOffer15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  pending: Pending & { order: DiplomaticOrder15 },
): DiplomaticOrder15 | null {
  const original = pending.order,
    proposer = pending.authorization.realmId,
    recipient = original.targetRealmId;
  const order = structuredClone(original);
  const assets = order.assets ?? [];
  const requestedHolding = () =>
    assets.find((a) => a.kind === 'holding' && a.direction === 'request');
  const offeredHolding = () => assets.find((a) => a.kind === 'holding' && a.direction === 'offer');
  const holding = (a: DiplomaticAsset15 | undefined) => s.holdings.find((h) => h.id === a?.id);
  const value = (a: DiplomaticAsset15 | undefined) => {
    const h = holding(a);
    return h ? goldFromGB(BigInt(h.level) * (h.type === 'guild' ? 5n : 3n)) : 0n;
  };
  const sheet = character35(b.characters!, rulingRegent(sc, proposer, s)!.id, s);
  const classes = (sheet.reconstruction?.levels ?? []).map((c) => c.classId);
  if (
    (sheet.editorValues?.effectiveWizardLevel ??
      sheet.exceptionalProfile?.progression.effectiveWizardLevel ??
      0) > 0
  )
    classes.push('wizard');
  const protectedType = classes.includes('wizard')
    ? 'source'
    : classes.includes('cleric')
      ? 'temple'
      : classes.includes('bard')
        ? 'source'
        : 'guild';
  const legal = (direction: 'offer' | 'request') =>
    s.holdings.filter(
      (h) =>
        !diplomaticAssetProblem15(s, proposer, recipient, { kind: 'holding', id: h.id, direction }),
    );
  const replaceRequest = (id: string) => {
    const old = requestedHolding();
    if (old) old.id = id;
  };
  const chooseRequested = (excludedId?: string) => {
    const excludedProvince = holding(offeredHolding())?.provinceId;
    const candidates = legal('request').filter(
      (h) => h.id !== excludedId && h.provinceId !== excludedProvince,
    );
    let best: State['holdings'][number] | undefined,
      score = 0;
    const consider = (h: State['holdings'][number], next: number) => {
      if (next > score || (next === score && next !== 0 && randomInt(s, 0, 2) === 0)) {
        best = h;
        score = next;
      }
    };
    for (const h of candidates.filter((h) =>
      s.provinces.some((p) => p.id === h.provinceId && p.owner === proposer),
    ))
      consider(h, 20 + (h.type === 'law' ? 20 : 0) + randomInt(s, 0, 4));
    if (!best)
      for (const h of candidates.filter((h) => h.level > 0 && h.type !== 'law')) {
        const reaction = diplomaticReaction(s, recipient, proposer);
        const preference =
          (h.type === 'temple' && classes.includes('cleric')) ||
          (h.type === 'source' && (classes.includes('wizard') || classes.includes('bard')));
        consider(h, reaction + (preference ? 20 : 0) + randomInt(s, 0, 14) + (10 - h.level) * 3);
      }
    return best && best.level > 0 ? best : undefined;
  };
  const available = (id: string) =>
    regencyResources15(s, id).goldAvailable + (id === proposer ? original.offerGold : 0n);
  const forecasts = new Map<string, ReturnType<typeof economicForecast15>>();
  const operatingIncome = (id = proposer) => {
    if (!forecasts.has(id))
      forecasts.set(id, economicForecast15(s, sc, id, { overlays: b, includeRegency: false }));
    return forecasts.get(id)!.result?.netOperating ?? 0n;
  };
  // Native CanAfford also tests nonnegative surplus for an immediate payment,
  // unless the treasury exceeds 500 GB. Its fallback leaves one whole GB.
  const affordableCash = (id: string, amount: bigint) =>
    amount <= available(id) && (available(id) > goldFromGB(500n) || operatingIncome(id) >= 0n);
  const affordableTribute = (amount: bigint) =>
    available(proposer) > goldFromGB(500n) || amount <= operatingIncome();
  if (alliance(order)) {
    let balance =
      goldFromGB(BigInt(randomInt(s, 0, 9))) -
      original.demandGold +
      original.offerGold +
      3n * (original.offerTribute ?? 0n);
    if (requestedHolding()) {
      balance -= value(requestedHolding());
      const alternative = chooseRequested(requestedHolding()!.id);
      if (alternative) {
        replaceRequest(alternative.id);
        balance += value(requestedHolding());
      }
    }
    if (!offeredHolding() && balance >= 0n) {
      const offered = legal('offer')
        .filter((h) => h.type !== 'law' && h.type !== protectedType)
        .reduce<State['holdings'][number] | undefined>(
          (best, h) => (!best || h.level < best.level ? h : best),
          undefined,
        );
      if (offered && offered.level > 0) {
        assets.push({ kind: 'holding', id: offered.id, direction: 'offer' });
        balance -= value(offeredHolding());
      }
    }
    let demanded = 0n,
      offered = 0n,
      tribute = 0n;
    if (balance < 0n) {
      demanded = -balance;
      if (!affordableCash(recipient, demanded)) demanded = (available(recipient) / GB - 1n) * GB;
      if (demanded < 0n) demanded = 0n;
      balance += demanded;
    }
    if (balance > 0n) {
      tribute = (balance / (3n * GB)) * GB;
      if (!affordableTribute(tribute)) tribute = (operatingIncome() / GB) * GB - GB;
      if (tribute < 0n) tribute = 0n;
      balance -= 3n * tribute;
    }
    if (balance > 0n) {
      offered = balance;
      if (!affordableCash(proposer, offered)) offered = (available(proposer) / GB - 1n) * GB;
      if (offered < 0n) offered = 0n;
      balance -= offered;
    }
    if (balance > goldFromGB(5n)) return null;
    order.demandGold = goldUnits(demanded);
    order.offerGold = goldUnits(offered);
    if (tribute > 0n || original.offerTribute === 0n) order.offerTribute = goldUnits(tribute);
    else delete order.offerTribute; // Native zero adds no tribute; do not invent cancellation of an existing obligation.
  } else {
    if (assets.some((a) => a.kind === 'province' && a.direction === 'request')) {
      order.offerGold = goldUnits(order.offerGold + goldFromGB(BigInt(randomInt(s, 1, 4))));
      if (!affordableCash(proposer, order.offerGold)) return null;
    }
    if (requestedHolding()) {
      const alternative = chooseRequested(offeredHolding()?.id);
      if (!alternative) return null;
      replaceRequest(alternative.id);
    }
    if (order.demandTribute) {
      order.offerGold = goldUnits(order.offerGold + goldFromGB(BigInt(randomInt(s, 1, 4))));
      if (!affordableCash(proposer, order.offerGold)) return null;
    }
  }
  if (assets.length) order.assets = assets;
  return order;
}
