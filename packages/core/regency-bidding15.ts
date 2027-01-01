import type { CourtProjection15, DevelopmentOrder15, DevelopmentQuote15 } from './court-actions-state15';
import { GOLD_UNITS_PER_GB, goldUnits, regencyPoints } from './quantities';

type Order = CourtProjection15['orders'][number];
type Target = DevelopmentQuote15['targets'][number];
type Cursor = Pick<Order, 'index' | 'responseIndex' | 'bidding'> & {
  authorization: { realmId: string };
  quote: { targets: { responders: string[] }[] };
};

export function repeatedBidding15(kind: DevelopmentOrder15['kind']) {
  return [
    'create-holding', 'contest', 'agitate', 'forge-ley', 'trade-route', 'investiture',
    'spy-units', 'assassinate', 'assassinate-character', 'diplomacy',
    'rule-holding', 'realm-rule', 'restore-holding',
  ].includes(kind);
}

/** The first pass through the frozen queue may include the acting domain's holdings.
 * Its last word after opposition is a separate decision, even if it owns no holdings. */
export function courtResponder15(o: Cursor) {
  return o.bidding?.stage === 'counter'
    ? o.authorization.realmId
    : o.quote.targets[o.index]?.responders[o.responseIndex];
}

/** An order and responder identify the first window. Bind later submissions to
 * the particular target and exchange, even when a client retries under a new event ID. */
export function bidTurn15(o: Pick<Cursor, 'index' | 'bidding'>) {
  const b = o.bidding;
  return b && (o.index || b.round || b.stage === 'counter')
    ? { bidTurn: `${o.index}-${b.round}-${b.stage}` }
    : {};
}

export function startBidding15(o: Order) {
  if (!repeatedBidding15(o.order.kind)) return;
  const target = o.quote.targets[o.index];
  if (!target) delete o.bidding;
  else o.bidding = { stage: target.responders.length ? 'responses' : 'roll', round: 0, opposed: false };
}

export function advanceBid15(o: Order, changed: boolean, opposition: boolean) {
  const b = o.bidding;
  if (!b) {
    o.responseIndex++;
    return;
  }
  if (b.stage === 'counter') {
    if (!changed) {
      b.stage = 'roll';
      return;
    }
    b.round++;
    b.opposed = false;
    b.stage = 'responses';
    o.responseIndex = 0;
  } else {
    if (changed && opposition) b.opposed = true;
    o.responseIndex++;
  }
  const queue = o.quote.targets[o.index]!.responders;
  // The actor already made the new bid. Never ask them twice in the same round.
  if (b.round && queue[o.responseIndex] === o.authorization.realmId) o.responseIndex++;
  if (o.responseIndex < queue.length) return;
  const veto = o.order.kind === 'diplomacy' &&
    (o.order.assets?.length || o.diplomaticImprovement) &&
    !o.contributions.some(c => c.consent === true);
  b.stage = b.opposed && !veto ? 'counter' : 'roll';
}

export function openingInfluence15(order: DevelopmentOrder15, quote: DevelopmentQuote15, t: Target) {
  // The diplomatic DC already includes the opening RP. Agitate embeds GB in its DC.
  const rp = quote.title ? t.bid - BigInt(t.level)
    : order.kind === 'diplomacy' || order.kind === 'trade-route' || order.kind === 'forge-ley' ? order.bid
    : quote.strategic?.kind === 'agitate' ? t.bid - quote.strategic.baseRP
    : quote.political ? t.bid - quote.political.baseRP : t.bid;
  const gold = order.kind === 'agitate' ? t.gold - GOLD_UNITS_PER_GB : 0n;
  return { rp, gold };
}

export function contributionValue15(c: Order['contributions'][number]) {
  return BigInt(c.levels) + c.bid + (c.goldBid ?? 0n) / GOLD_UNITS_PER_GB;
}

/** Preserve unclamped differences across exchanges. Only the final display/check
 * clamps Investiture. Proposals are signed and never enter the journal. */
export function rawActionThreshold15(
  order: DevelopmentOrder15,
  quote: DevelopmentQuote15,
  t: Target,
  contributions: Order['contributions'] = [],
  proposed = 0n,
) {
  const signed = contributions.reduce(
    (n, c) => n + (c.side === 'support' ? 1n : -1n) * contributionValue15(c), proposed,
  );
  const offensive = order.kind === 'diplomacy' ? 0n : openingInfluence15(order, quote, t).rp;
  return BigInt(t.dc - t.personalBonus - (t.intrinsicBonus ?? 0)) - offensive - signed;
}

export function actionThreshold15(...args: Parameters<typeof rawActionThreshold15>) {
  const raw = rawActionThreshold15(...args);
  const quote = args[1];
  return quote.title ? (raw < 1n ? 1n : raw > 20n ? 20n : raw) : raw;
}

/** Base fees and opening bids are already in the quote. Include the actor's
 * subsequent payments in receipts without including another domain's costs. */
export function orderSpend15(o: Order) {
  let gold = BigInt(o.quote.gold), rp = BigInt(o.quote.rp);
  for (const result of o.results)
    for (const c of result.contributions ?? []) {
      if (c.realmId !== o.authorization.realmId) continue;
      gold += c.goldBid ?? 0n;
      rp += c.bid;
    }
  return { gold: goldUnits(gold), rp: regencyPoints(rp) };
}
