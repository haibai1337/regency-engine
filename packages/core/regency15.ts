import { characterEditorAtRevision } from './character-editor-state';
import { itemBloodlineBonus15 } from './strategic-items15';
/** Explicit Increment 4 transitions only. Never called by legacy commands or season scheduling. */
import { z } from 'zod';
import { maintenanceCash15 } from './maintenance-state15';
import type { Birthright15Campaign, Scenario } from './schema';
import { domainRulesOf } from './domain-rules';
import { rulingRegent } from './regents';
import { rulerDeceased15, characterSucceeded15, characterHired15 } from './character-lifecycle15';
import { canonicalOverlayEqual } from './overlay-fingerprint';
import { appendFrozen, freezeData, isFrozenAppend, isImmutableData, sameData } from './immutable-data';
import { encodeRegencyProjection15, forkCampaign15 } from './journal-sharing15';
import { activeHoldingLevel15 } from './holding-status15';
import {
  character35,
  characterActor35,
  casting35,
  rating35,
  ratingPercent35,
  eligibleRating35,
  wholeRatedRP35,
  validateCharacterOverlays35,
  isRegencyOverlayVersion35,
  type CharacterOverlays35,
} from './character-sheets';
import {
  regencyPoints as rp,
  goldUnits as gb,
  goldFromGB,
  GOLD_UNITS_PER_GB,
  type RegencyPoints,
  type GoldUnits,
} from './quantities';
import {
  regencyState15Codec,
  regencyProjection15Codec,
  regencyOperation15Codec,
  type RegencyState15,
  type RegencyProjection15,
  type RegencyOperation15,
  type RegencyAuthorization15,
  type CollectionQuote15,
  type RegencyReservation15,
  type PayrollSelection15,
} from './regency-state15';
import { economicForecast15, type EconomicForecast15 } from './economy15';

const categories = ['province', 'law', 'guild', 'temple', 'source'] as const;
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sum = (xs: readonly bigint[]) => xs.reduce((a, b) => a + b, 0n);
function integer(n: number) {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('Expected a nonnegative safe index/level');
  return BigInt(n);
}
function require15(state: Birthright15Campaign, scenario: Scenario) {
  if (domainRulesOf(state).id !== 'birthright-1.5')
    throw new Error('Requires explicit Birthright 1.5 rules');
  if (state.scenarioId !== scenario.id || state.scenarioFingerprint !== scenario.fingerprint)
    throw new Error('Regency scenario identity mismatch');
  integer(state.turn);
  if (
    new Set(state.provinces.map((p) => p.id)).size !== state.provinces.length ||
    new Set(state.holdings.map((h) => h.id)).size !== state.holdings.length
  )
    throw new Error('Duplicate RP source identity');
}
function originals(scenario: Scenario) {
  return [
    ...new Map(
      [...(scenario.regents ?? []), ...scenario.realms.map((r) => r.regent)].map((r) => [r.id, r]),
    ).values(),
  ].sort((a, b) => compare(a.id, b.id));
}
/** Scenario-only reference bloodlines in wire form; cached solely for deeply frozen scenarios. */
const bloodlineCache = new WeakMap<Scenario, { characterId: string; originalScore: string }[]>();
function originalBloodlines(scenario: Scenario) {
  const cached = bloodlineCache.get(scenario);
  if (cached) return cached;
  const value = originals(scenario).map((c) => ({
    characterId: c.id,
    originalScore: rp(integer(c.bloodline.strength)).toString(),
  }));
  if (isImmutableData(scenario)) bloodlineCache.set(scenario, value);
  return value;
}
function rulers(state: Birthright15Campaign, scenario: Scenario) {
  return [...state.realms]
    .sort((a, b) => compare(a.id, b.id))
    .map((r) => {
      const c = rulingRegent(scenario, r.id, state);
      if (!c) throw new Error('Missing ruler identity');
      return { realmId: r.id, characterId: c.id };
    });
}
function initialProjection(data: Omit<RegencyState15, 'state'>): RegencyProjection15 {
  const saved = data.opening.checkpoint;
  if (saved) {
    if (saved.closedSeason !== data.startedSeason - 1)
      throw Error('Regency checkpoint does not precede the opening Council');
    // Keep the baseline independent from all subsequent writes, including
    // commitment of a reservation that predates the retained event suffix.
    return structuredClone({
      accounts: data.opening.accounts,
      rulers: data.opening.rulers,
      bloodlines: saved.bloodlines,
      reservations: saved.reservations,
      receipts: saved.receipts,
      lastClosedSeason: saved.closedSeason,
      boundary: null,
    });
  }
  return {
    accounts: structuredClone(data.opening.accounts),
    rulers: structuredClone(data.opening.rulers),
    bloodlines: data.opening.bloodlines.map((b) => ({
      ...b,
      currentScore: b.originalScore,
      streak: 0,
      lastQualifiedBoundary: null,
      growthYear: Math.floor((data.startedSeason - 1) / 4),
      growthCount: 0,
    })),
    reservations: [],
    receipts: [],
    lastClosedSeason: null,
    boundary: null,
  };
}
const account = (p: RegencyProjection15, id: string) => {
  const a = p.accounts.find((a) => a.realmId === id);
  if (!a) throw new Error('Unknown resource account');
  return a;
};
const bloodline = (p: RegencyProjection15, id: string) => {
  const b = p.bloodlines.find((b) => b.characterId === id);
  if (!b) throw new Error('Unknown bloodline identity');
  return b;
};
function balances(p: RegencyProjection15, id: string) {
  const a = account(p, id),
    active = p.reservations.filter(
      (r) => !r.dmFunded && r.realmId === id && ['reserved', 'committed'].includes(r.status),
    );
  const reserved = rp(sum(active.filter((r) => r.status === 'reserved').map((r) => r.rp))),
    committed = rp(sum(active.filter((r) => r.status === 'committed').map((r) => r.rp)));
  return {
    stored: a.rp,
    reserved,
    committed,
    available: rp(a.rp - reserved - committed),
    goldAvailable: gb(a.gold - sum(active.map((r) => r.gold))),
  };
}
function checkAuthorization(p: RegencyProjection15, a: RegencyAuthorization15, rulerOnly = false) {
  const kinds = { basic: 'selected-policy', advanced: 'confirmation', expert: 'order' };
  if (kinds[a.mode] !== a.kind || !a.reference.trim())
    throw new Error('Explicit mode-appropriate authorization required');
  account(p, a.realmId);
  bloodline(p, a.characterId);
  if (rulerOnly && p.rulers.find((r) => r.realmId === a.realmId)?.characterId !== a.characterId)
    throw new Error('Only the current ruler may develop or sacrifice this bloodline');
}
function reservation(p: RegencyProjection15, id: string) {
  const r = p.reservations.find((r) => r.id === id);
  if (!r) throw new Error('Missing reservation');
  return r;
}
function reserve(p: RegencyProjection15, r: RegencyReservation15) {
  if (p.reservations.some((x) => x.id === r.id) || r.status !== 'reserved')
    throw new Error('Duplicate or malformed reservation');
  if (
    p.reservations.some(
      (x) =>
        x.realmId === r.realmId &&
        x.seasonIndex === r.seasonIndex &&
        x.obligationId === r.obligationId &&
        x.status !== 'released',
    )
  )
    throw new Error('Obligation is already reserved or paid');
  const free = balances(p, r.realmId);
  if (r.purpose === 'future-alchemy' && (r.rp === 0n || r.gold !== goldFromGB(1n)))
    throw new Error('Alchemy reservation requires positive RP and a separate funded 1 GB fee');
  if (r.purpose === 'pledge' && r.gold !== 0n)
    throw new Error('RP pledge must not bundle an unexplained GB transfer');
  if (r.purpose === 'pledge') {
    if (!r.targetRealmId || r.targetRealmId === r.realmId)
      throw new Error('RP pledge requires an immutable counterparty');
    account(p, r.targetRealmId);
    const known = p.boundary?.pledges.find(
      (x) => x.obligationId === r.obligationId && x.realmId === r.realmId,
    );
    if (known && (known.targetRealmId !== r.targetRealmId || r.rp > known.amount))
      throw new Error('Pledge differs from its recorded obligation');
  } else if (r.targetRealmId !== null) throw new Error('Unexpected resource counterparty');
  const promised = sum(
    knownPledgeStatus(p)
      .filter(
        (x) =>
          x.realmId === r.realmId && !(r.purpose === 'pledge' && x.obligationId === r.obligationId),
      )
      .map((x) => x.unreserved),
  );
  if (
    !r.dmFunded && (r.rp > (free.available > promised ? free.available - promised : 0n) ||
    r.gold > free.goldAvailable)
  )
    throw new Error('Insufficient uncommitted resources after known obligations');
  p.reservations.push(structuredClone(r));
}
function payReservation(p: RegencyProjection15, r: RegencyReservation15) {
  if (!['reserved', 'committed'].includes(r.status))
    throw new Error('Reservation already paid or released');
  const a = account(p, r.realmId);
  if (!r.dmFunded) {
    a.rp = rp(a.rp - r.rp);
    a.gold = gb(a.gold - r.gold);
  }
  r.status = 'paid';
}
function assertBoundary(p: RegencyProjection15, s: number) {
  if (p.boundary?.seasonIndex !== s) throw new Error('Requires the current open RP boundary');
  return p.boundary;
}
function collectionRecorded(p: RegencyProjection15, realmId: string, s: number) {
  return p.receipts.some(
    (r) =>
      r.seasonIndex === s && r.realmId === realmId && ['collection', 'withheld'].includes(r.kind),
  );
}
function scoreFor(state: Birthright15Campaign, scenario: Scenario, characterId: string) {
  const original = rp(
    integer(originals(scenario).find((c) => c.id === characterId)?.bloodline.strength ?? 0),
  );
  const derived = state.regency15?.state.bloodlines.find((c) => c.characterId === characterId);
  return {
    original: derived?.originalScore ?? original,
    current: derived?.currentScore ?? original,
  };
}
function ordinary(state: Birthright15Campaign, scenario: Scenario, realmId: string) {
  const r = state.realms.find((r) => r.id === realmId),
    d = scenario.realms.find((r) => r.id === realmId);
  return (
    !!r &&
    !!d &&
    !r.eliminated &&
    !r.lieutenantOf &&
    !r.incorporatedInto &&
    !rulerDeceased15(state, r, scenario) &&
    d.domainType !== 'inactive' &&
    d.domainType !== 'special' &&
    r.behavior !== 'monsters'
  );
}

/** Existing native sovereignty/occupation RP rights; no occupier gains sovereignty RP. */
function collectionQuote(
  state: Birthright15Campaign,
  scenario: Scenario,
  realmId: string,
  activeRulers: ReadonlyMap<string, number>,
  bundle?: CharacterOverlays35,
): CollectionQuote15 {
  const realm = state.realms.find((r) => r.id === realmId);
  if (!realm) throw new Error('Unknown RP domain');
  const ruler = rulingRegent(scenario, realmId, state),
    id = ruler?.id ?? null;
  const score = id ? scoreFor(state, scenario, id) : { original: rp(0n), current: rp(0n) };
  const itemBonus = id ? BigInt(itemBloodlineBonus15(state,id)) : 0n;
  const effectiveScore = score.current + itemBonus;
  const amounts: Record<(typeof categories)[number], bigint> = {
    province: 0n,
    law: 0n,
    guild: 0n,
    temple: 0n,
    source: 0n,
  };
  const ids: Record<(typeof categories)[number], string[]> = {
    province: [],
    law: [],
    guild: [],
    temple: [],
    source: [],
  };
  for (const p of state.provinces)
    if (p.owner === realmId && !p.occupiedBy && !p.contested) {
      amounts.province += integer(p.level);
      ids.province.push(p.id);
    }
  for (const h of state.holdings)
    if (h.realmId === realmId && !h.contested && !h.destroyed) {
      amounts[h.type] += integer(activeHoldingLevel15(h));
      ids[h.type].push(h.id);
    }
  const sheet = id && bundle?.characters ? character35(bundle.characters, id, state) : null;
  const duplicate = id && (activeRulers.get(id) ?? 0) > 1;
  const actor = id && bundle ? characterActor35(bundle, scenario, state, realmId, id) : null;
  const active = ordinary(state, scenario, realmId),
    reviewed = !!sheet && casting35(sheet).approved && !!actor?.eligible && !duplicate;
  let reason = !active
    ? 'domain-not-ordinary'
    : duplicate
      ? 'duplicate-ruler-identity'
      : !sheet
        ? 'missing-character-overlay'
        : !reviewed
          ? (actor?.reason ?? 'unreviewed-ruler')
          : effectiveScore === 0n
            ? 'unblooded'
            : 'qualified';
  const rows = categories.map((kind) => {
    const rated = sheet ? rating35(sheet, kind) : null;
    const gate = sheet ? eligibleRating35(sheet, kind) : null;
    const knownCasterFailure =
      sheet &&
      ((kind === 'source' && !casting35(sheet).sourceRealmMagic) ||
        (kind === 'temple' && !casting35(sheet).templeRealmMagic));
    const excluded = !active || !!duplicate || effectiveScore === 0n || !!knownCasterFailure;
    const unknown = !excluded && (!reviewed || !rated);
    return {
      kind,
      levels: rp(amounts[kind]),
      rating: rated?.raw ?? null,
      percent: unknown ? null : excluded ? 0 : (gate?.percent ?? 0),
      eligible: !excluded && !unknown && !!gate?.eligible,
      reason: excluded
        ? knownCasterFailure
          ? 'spellcasting-gate'
          : reason
        : unknown
          ? !rated
            ? 'missing-skill-ledger'
            : reason
          : (gate?.reason ?? reason),
      sourceIds: ids[kind].sort(compare),
    };
  });
  const unknown = rows.some((r) => r.levels > 0n && r.percent === null);
  const weighted = sum(rows.map((r) => r.levels * BigInt(r.percent ?? 0)));
  const qualified = wholeRatedRP35(
    rows.map((r) => ({ levels: r.levels, percent: r.percent ?? 0 })),
  );
  if (unknown && reason === 'qualified') reason = 'missing-skill-ledger';
  return {
    realmId,
    characterId: id,
    seasonIndex: state.turn,
    originalScore: score.original,
    currentScore: score.current,
    ...(state.courtActions15?.state.strategicItems ? { itemBloodlineBonus: rp(itemBonus) } : {}),
    reviewedRuler: reviewed,
    status: unknown
      ? 'unknown'
      : active && reviewed && effectiveScore > 0n
        ? 'eligible'
        : 'ineligible',
    reason,
    categories: rows,
    qualifiedRP: unknown ? null : rp(qualified),
    collectibleRP: unknown ? null : rp(qualified < effectiveScore ? qualified : effectiveScore),
    knownWeightedHundredths: rp(weighted),
    conditionalUpperRP: rp(
      unknown
        ? [sum(rows.map((r) => r.levels * BigInt(r.percent ?? 100))) / 100n, effectiveScore].reduce(
            (a, b) => (a < b ? a : b),
          )
        : 0n,
    ),
    openingRP: realm.regency,
  };
}

export function regencyCollectionQuotes15(
  state: Birthright15Campaign,
  scenario: Scenario,
  bundle?: CharacterOverlays35,
): CollectionQuote15[] {
  require15(state, scenario);
  if (bundle || state.domainRules.overlays.characters || state.domainRules.overlays.handlers)
    validateCharacterOverlays35(
      bundle ?? { characters: null, handlers: null },
      scenario,
      state.domainRules.overlays,
    );
  if (
    bundle &&
    (!isRegencyOverlayVersion35(bundle.characters?.version) ||
      !isRegencyOverlayVersion35(bundle.handlers?.version))
  )
    throw new Error('RP qualification requires an accepted reviewed overlay release');
  if (state.regency15) validateRegencyState15(state, scenario, false, bundle);
  const activeRulers = new Map<string, number>();
  for (const r of state.realms) {
    if (!ordinary(state, scenario, r.id)) continue;
    const id = rulingRegent(scenario, r.id, state)?.id;
    if (id) activeRulers.set(id, (activeRulers.get(id) ?? 0) + 1);
  }
  return [...state.realms]
    .sort((a, b) => compare(a.id, b.id))
    .map((r) => collectionQuote(state, scenario, r.id, activeRulers, bundle));
}
export function regencyCollectionQuote15(
  state: Birthright15Campaign,
  scenario: Scenario,
  realmId: string,
  bundle?: CharacterOverlays35,
) {
  const q = regencyCollectionQuotes15(state, scenario, bundle).find((q) => q.realmId === realmId);
  if (!q) throw new Error('Unknown RP domain');
  return q;
}

export const sacrificeQuote15 = (score: RegencyPoints, points: RegencyPoints) => {
  rp(score);
  rp(points);
  if (points > score) throw new Error('Sacrifice exceeds current bloodline');
  return {
    before: score,
    after: rp(score - points),
    points,
    gain: rp((points * (2n * score - points + 1n)) / 2n),
  };
};
export function regencyResources15(state: Birthright15Campaign, realmId: string) {
  if (domainRulesOf(state).id !== 'birthright-1.5')
    throw new Error('Requires explicit Birthright 1.5 resources');
  const p = state.regency15?.state;
  if (p) {
    const funds = balances(p, realmId),
      promised = rp(
        sum(
          knownPledgeStatus(p)
            .filter((x) => x.realmId === realmId)
            .map((x) => x.unreserved),
        ),
      );
    return {
      ...funds,
      unreservedKnownPledges: promised,
      availableForNewObligations: rp(funds.available > promised ? funds.available - promised : 0n),
    };
  }
  const a = state.realms.find((r) => r.id === realmId);
  if (!a) throw new Error('Unknown resource account');
  return {
    stored: a.regency,
    reserved: rp(0n),
    committed: rp(0n),
    available: a.regency,
    goldAvailable: a.treasury,
    unreservedKnownPledges: rp(0n),
    availableForNewObligations: a.regency,
  };
}
function pledgeCapacity(p: RegencyProjection15, realmId: string, excludeReservationId?: string) {
  const boundary = p.boundary;
  if (!boundary) throw Error('RP pledge requires an open boundary');
  const start = boundary.quotes.find((q) => q.realmId === realmId)?.openingRP;
  if (start === undefined) throw Error('RP pledges require an active ordinary source');
  const receipts = p.receipts.slice(boundary.receiptStart);
  const positive = (n: bigint) => (n > 0n ? n : 0n);
  const incoming = sum(
    receipts
      .filter((x) => x.kind === 'transfer' && x.targetRealmId === realmId)
      .map((x) => x.rpDebit),
  );
  const outgoing = sum(
    receipts.filter((x) => x.kind === 'transfer' && x.realmId === realmId).map((x) => x.rpDebit),
  );
  const ownCredits = sum(
    receipts
      .filter((x) => x.realmId === realmId && ['collection', 'sacrifice'].includes(x.kind))
      .map((x) => x.rpCredit),
  );
  const localSpent = sum(
    receipts.filter((x) => x.realmId === realmId && x.kind !== 'transfer').map((x) => x.rpDebit),
  );
  const active = p.reservations.filter(
    (x) => x.realmId === realmId && ['reserved', 'committed'].includes(x.status),
  );
  const nonPledge = sum(active.filter((x) => x.purpose !== 'pledge').map((x) => x.rp));
  const otherPledges = sum(
    active.filter((x) => x.purpose === 'pledge' && x.id !== excludeReservationId).map((x) => x.rp),
  );
  return rp(
    positive(
      start +
        ownCredits -
        outgoing -
        positive(localSpent - incoming) -
        positive(nonPledge - positive(incoming - localSpent)) -
        otherPledges,
    ),
  );
}
/** The same non-relay capacity used by actual I4 transfers, including existing commitments. */
export function regencyPledgeCapacity15(
  state: Birthright15Campaign,
  realmId: string,
  excludeReservationId?: string,
) {
  if (!state.regency15) throw Error('Regency journal required');
  return pledgeCapacity(state.regency15.state, realmId, excludeReservationId);
}
/** Financial preview only; reviewed actor authorization remains an independent gate. */
export function regencyReservationQuote15(
  state: Birthright15Campaign,
  realmId: string,
  entry: Omit<RegencyReservation15, 'status' | 'seasonIndex' | 'realmId' | 'characterId'>,
) {
  validateRegencyState15(state);
  const funds = regencyResources15(state, realmId);
  const r = state.regency15?.state.rulers.find((r) => r.realmId === realmId);
  if (!state.regency15 || !r)
    return {
      funded: false,
      reason: 'explicit-regency-initialization-required',
      before: funds,
      after: null,
      authorizationRequired: true as const,
    };
  const p = structuredClone(state.regency15.state);
  try {
    // Use the same strict wire/output validation and reservation primitive as execution.
    const proposed: RegencyReservation15 = {
      ...entry,
      realmId,
      characterId: r.characterId,
      seasonIndex: state.turn,
      status: 'reserved',
    };
    if (proposed.purpose === 'payroll')
      throw new Error('Payroll requires its validated allocation operation');
    z.encode(regencyState15Codec, {
      ...state.regency15,
      state: { ...p, reservations: [...p.reservations, proposed] },
    });
    reserve(p, proposed);
    return {
      funded: true,
      reason: 'funded-reservation-quote',
      before: funds,
      after: balances(p, realmId),
      authorizationRequired: true as const,
    };
  } catch (error) {
    return {
      funded: false,
      reason: error instanceof Error ? error.message : 'invalid-reservation',
      before: funds,
      after: null,
      authorizationRequired: true as const,
    };
  }
}
function growth(p: RegencyProjection15, realmId: string, seasonIndex: number) {
  const c = p.rulers.find((r) => r.realmId === realmId);
  if (!c) throw new Error('Missing ruler binding');
  const b = bloodline(p, c.characterId),
    funds = balances(p, realmId).available,
    unbooked = sum(
      knownPledgeStatus(p)
        .filter((x) => x.realmId === realmId)
        .map((x) => x.unreserved),
    ),
    free = rp(funds > unbooked ? funds - unbooked : 0n),
    price = rp(b.currentScore + 1n),
    year = Math.floor((seasonIndex - 1) / 4);
  const qualifies = b.currentScore > 0n && free > price;
  const streak = qualifies
    ? b.lastQualifiedBoundary === seasonIndex - 1
      ? Math.min(2, b.streak + 1)
      : 1
    : 0;
  const count = b.growthYear === year ? b.growthCount : 0;
  const reviewedBoundaryRuler =
    p.boundary?.quotes.some((q) => q.realmId === realmId && q.reviewedRuler) ?? false;
  return {
    characterId: c.characterId,
    currentScore: b.currentScore,
    price,
    requiredFreeReserve: rp(price + 1n),
    freeReserve: free,
    observedStreak: b.streak,
    lastQualifiedBoundary: b.lastQualifiedBoundary,
    streakAtBoundary: streak,
    year,
    growthCount: count,
    unreservedKnownPledges: rp(unbooked),
    qualifies,
    eligible:
      reviewedBoundaryRuler && p.boundary?.seasonIndex === seasonIndex && streak >= 2 && count < 2,
    reason: !p.boundary
      ? 'no-open-boundary'
      : !qualifies
        ? 'insufficient-qualifying-reserve'
        : count >= 2
          ? 'annual-growth-limit'
          : streak < 2
            ? 'requires-two-successive-boundaries'
            : 'funded-choice',
  };
}
function recordedPledges(state: Birthright15Campaign) {
  return state.treaties
    .filter((t) => t.kind === 'vassal' && t.vassal && (t.regencyPledge ?? 0n) > 0n)
    .map((t) => {
      const realmId = t.vassal!,
        targetRealmId = t.a === realmId ? t.b : t.a;
      return {
        realmId,
        targetRealmId,
        amount: t.regencyPledge!,
        obligationId: `fealty-rp:${state.turn}:${realmId}:${targetRealmId}`,
      };
    })
    .sort((a, b) => compare(a.obligationId, b.obligationId));
}
function knownPledgeStatus(p: RegencyProjection15) {
  return (p.boundary?.pledges ?? []).map((x) => {
    const paid = sum(
      p.receipts
        .filter(
          (r) =>
            r.kind === 'transfer' && r.realmId === x.realmId && r.obligationId === x.obligationId,
        )
        .map((r) => r.rpDebit),
    );
    const reserved = sum(
      p.reservations
        .filter(
          (r) =>
            r.realmId === x.realmId &&
            r.obligationId === x.obligationId &&
            ['reserved', 'committed'].includes(r.status),
        )
        .map((r) => r.rp),
    );
    const left = x.amount - paid - reserved;
    return { ...x, paid: rp(paid), reserved: rp(reserved), unreserved: rp(left > 0n ? left : 0n) };
  });
}
export function bloodlineGrowthQuote15(
  state: Birthright15Campaign,
  scenario: Scenario,
  realmId: string,
) {
  require15(state, scenario);
  if (state.regency15) {
    validateRegencyState15(state, scenario);
    return growth(state.regency15.state, realmId, state.turn);
  }
  const data = initialRegencyData(state, scenario);
  return growth(initialProjection(data), realmId, state.turn);
}

function initialRegencyData(
  state: Birthright15Campaign,
  scenario: Scenario,
): Omit<RegencyState15, 'state'> {
  return {
    version: 1,
    startedSeason: state.turn,
    opening: {
      accounts: [...state.realms]
        .sort((a, b) => compare(a.id, b.id))
        .map((r) => ({ realmId: r.id, rp: r.regency, gold: r.treasury })),
      bloodlines: originals(scenario).map((c) => ({
        characterId: c.id,
        originalScore: rp(integer(c.bloodline.strength)),
      })),
      rulers: rulers(state, scenario),
    },
    events: [],
  };
}
/** Explicit opt-in for old/new foundations, never an implicit load migration. */
export function initializeRegency15(
  state: Birthright15Campaign,
  scenario: Scenario,
): Birthright15Campaign {
  require15(state, scenario);
  if (state.regency15) throw new Error('Regency state already initialized');
  const data = initialRegencyData(state, scenario),
    next = structuredClone(state);
  next.regency15 = { ...data, state: initialProjection(data) };
  validateRegencyState15(next, scenario);
  return next;
}

/** Rebase a verified journal at Council, before any new-season transaction.
 * The Court owner validates its full journal before replacing both openings
 * together. In particular all historical cross-journal links still exist for
 * the first validation below. Never keep a reference to the discarded prefix. */
export function checkpointRegency15(
  state: Birthright15Campaign,
  scenario: Scenario,
  bundle: CharacterOverlays35,
): RegencyState15 {
  require15(state, scenario);
  validateCharacterOverlays35(bundle, scenario, state.domainRules.overlays);
  const prior = state.regency15;
  if (!prior || state.seasonFlow?.phase !== 'council' || state.turn < 2 ||
      prior.state.boundary || prior.state.lastClosedSeason !== state.turn - 1 ||
      prior.startedSeason >= state.turn || (prior.events.at(-1)?.seasonIndex ?? 0) >= state.turn)
    throw Error('Regency checkpoint requires a newly reached Council after financial closure');
  validateRegencyState15(state, scenario, false, bundle);
  const { accounts, rulers, bloodlines, lastClosedSeason: closedSeason } = prior.state;
  const receipts = prior.state.receipts.filter((r) => r.seasonIndex === closedSeason);
  const recent = new Set(receipts.map((r) => r.reservationId));
  // A payment just made can have been booked several seasons ago. Keep
  // its source alongside the receipt, as well as every outstanding hold.
  const reservations = prior.state.reservations.filter((r) =>
    r.status === 'reserved' || r.status === 'committed' ||
    r.seasonIndex === closedSeason || recent.has(r.id));
  const base: Omit<RegencyState15, 'state'> = {
    version: 1,
    startedSeason: state.turn,
    opening: structuredClone({
      accounts, rulers, bloodlines: prior.opening.bloodlines,
      checkpoint: {
        closedSeason,
        eventOffset: (prior.opening.checkpoint?.eventOffset ?? 0) + prior.events.length,
        receiptOffset: (prior.opening.checkpoint?.receiptOffset ?? 0) +
          prior.state.receipts.length - receipts.length,
        bloodlines, reservations, receipts,
      },
    }),
    events: [],
  };
  const next = { ...base, state: initialProjection(base) };
  if (isImmutableData(state)) freezeData(next);
  validateRegencyState15({ ...state, regency15: next }, scenario, false, bundle);
  return next;
}

/** These rows precede the retained events, so the ordinary event fold cannot
 * establish their internal consistency. Check them before using a new opening. */
function validateCheckpoint15(data: RegencyState15) {
  const saved = data.opening.checkpoint;
  if (!saved) return;
  const { closedSeason, bloodlines, reservations, receipts } = saved;
  if (closedSeason !== data.startedSeason - 1 || saved.eventOffset < 2 ||
      bloodlines.length !== data.opening.bloodlines.length)
    throw Error('Invalid Regency checkpoint boundary or bloodline coverage');
  for (const [i, b] of bloodlines.entries()) {
    const original = data.opening.bloodlines[i]!;
    const last = b.lastQualifiedBoundary;
    if (b.characterId !== original.characterId || b.originalScore !== original.originalScore ||
        b.growthYear > Math.floor((closedSeason - 1) / 4) ||
        (last === null) !== (b.streak === 0) ||
        (last !== null && (last > closedSeason || last < b.streak ||
          b.growthYear !== Math.floor((last - 1) / 4))))
      throw Error('Invalid Regency checkpoint bloodline progress');
  }
  const realms = new Set(data.opening.accounts.map((a) => a.realmId));
  const actors = new Set(bloodlines.map((b) => b.characterId));
  const held = new Map(reservations.map((r) => [r.id, r]));
  if (held.size !== reservations.length) throw Error('Duplicate Regency checkpoint reservation');
  const recent = new Set<string>();
  const payroll = new Set<string>();
  for (const [i, r] of receipts.entries()) {
    if (r.seasonIndex !== closedSeason || !r.id.endsWith(`:${saved.receiptOffset + i}`) ||
        !realms.has(r.realmId) || (r.characterId !== null && !actors.has(r.characterId)) ||
        (r.targetRealmId !== null && !realms.has(r.targetRealmId)))
      throw Error('Invalid Regency checkpoint receipt');
    if (r.reservationId !== null) {
      const source = held.get(r.reservationId);
      if (!source || source.obligationId !== r.obligationId ||
          (source.realmId !== r.realmId && !(r.kind === 'transfer' && source.realmId === r.targetRealmId)) ||
          (source.status !== 'paid' && !(r.kind === 'payroll' && source.status === 'reserved')))
        throw Error('Unmatched Regency checkpoint payment');
      recent.add(r.reservationId);
    }
    if (r.kind === 'payroll') {
      const coverage = r.coverageSeason ?? r.seasonIndex;
      const key = `${coverage}:${r.realmId}`;
      const cost = sum(r.payroll.map((a) => a.rpGold));
      if ((coverage !== closedSeason && coverage !== data.startedSeason) || payroll.has(key) ||
          !r.reservationId || held.get(r.reservationId)?.purpose !== 'payroll' ||
          new Set(r.payroll.map((a) => a.unitId)).size !== r.payroll.length ||
          sum(r.payroll.map((a) => a.gold)) !== r.goldDebit ||
          (5n * cost + GOLD_UNITS_PER_GB - 1n) / GOLD_UNITS_PER_GB !== r.rpDebit)
        throw Error('Invalid Regency checkpoint payroll');
      payroll.add(key);
    } else if (r.coverageSeason !== undefined || r.payroll.length)
      throw Error('Unexpected payroll in Regency checkpoint');
  }
  // Reuse normal reservation rules and check cumulative affordability even
  // for an empty suffix. Paid rows must not reduce the closing balance again.
  const active: RegencyProjection15 = {
    accounts: data.opening.accounts, rulers: data.opening.rulers, bloodlines,
    lastClosedSeason: closedSeason, boundary: null, reservations: [], receipts: [],
  };
  for (const r of reservations) {
    if (r.seasonIndex > closedSeason || !realms.has(r.realmId) || !actors.has(r.characterId) ||
        (r.targetRealmId !== null && !realms.has(r.targetRealmId)))
      throw Error('Invalid Regency checkpoint reservation');
    if (r.status === 'reserved' || r.status === 'committed')
      reserve(active, { ...r, status: 'reserved' });
    else if ((r.status === 'paid' && !recent.has(r.id)) ||
             (r.status === 'released' && r.seasonIndex !== closedSeason))
      throw Error('Unexpected settled reservation in Regency checkpoint');
  }
}

function validateSnapshot(p: RegencyProjection15, q: CollectionQuote15, s: number) {
  if (
    q.seasonIndex !== s ||
    !q.characterId ||
    p.rulers.find((r) => r.realmId === q.realmId)?.characterId !== q.characterId
  )
    throw new Error('Collection snapshot ruler/boundary mismatch');
  const b = bloodline(p, q.characterId);
  if (
    q.currentScore !== b.currentScore ||
    q.originalScore !== b.originalScore ||
    q.openingRP !== account(p, q.realmId).rp
  )
    throw new Error('Collection snapshot resource/bloodline mismatch');
  if (q.categories.length !== 5 || new Set(q.categories.map((c) => c.kind)).size !== 5)
    throw new Error('Collection category coverage mismatch');
  for (const c of q.categories) {
    if (c.percent !== null && ![0, 20, 40, 60, 80, 100].includes(c.percent))
      throw new Error('Invalid RP percentage');
    if (c.eligible && (c.rating === null || c.percent === null))
      throw new Error('Unreviewed RP category');
    if (c.eligible && c.percent !== ratingPercent35(c.rating!))
      throw new Error('Persisted RP bracket mismatch');
    if (!c.eligible && c.percent !== null && c.percent !== 0)
      throw new Error('Ineligible RP percentage');
  }
  const effectiveScore = b.currentScore + (q.itemBloodlineBonus ?? 0n);
  const weighted = sum(q.categories.map((c) => c.levels * BigInt(c.percent ?? 0))),
    unknown = q.categories.some((c) => c.levels > 0n && c.percent === null),
    full = weighted / 100n;
  const upper = unknown
    ? sum(q.categories.map((c) => c.levels * BigInt(c.percent ?? 100))) / 100n
    : 0n;
  if (
    q.knownWeightedHundredths !== weighted ||
    q.qualifiedRP !== (unknown ? null : full) ||
    q.collectibleRP !== (unknown ? null : full < effectiveScore ? full : effectiveScore) ||
    q.conditionalUpperRP !== (upper < effectiveScore ? upper : effectiveScore)
  )
    throw new Error('Collection snapshot formula mismatch');
  if ((q.status === 'unknown') !== unknown)
    throw new Error('Unknown RP must remain explicitly unknown');
}

/** Replay also verifies the persisted projection; completed receipts never run through gameplay. */
function replay(
  data: Omit<RegencyState15, 'state'>,
  checkpoint?: (count: number, projection: RegencyProjection15) => void,
  prefix?: { eventCount: number; projection: RegencyProjection15 },
  end = data.events.length,
  seen?: Set<string>,
): RegencyProjection15 {
  // Only the atomic writer supplies a prefix, after validating its complete input journal.
  const p = prefix?.projection ?? initialProjection(data),
    eventIds = seen ?? new Set(data.events.slice(0, prefix?.eventCount ?? 0).map((e) => e.id));
  let count = prefix?.eventCount ?? 0;
  let previousSeason = data.events[count - 1]?.seasonIndex ?? data.startedSeason;
  let scanned = 0;
  const open: RegencyProjection15['reservations'] = [];
  checkpoint?.(count, p);
  for (let index = count; index < end; index++) {
    const e = data.events[index]!;
    if (eventIds.has(e.id)) throw new Error('RP transaction identity already applied');
    eventIds.add(e.id);
    if (
      !Number.isSafeInteger(e.seasonIndex) ||
      e.seasonIndex < previousSeason ||
      e.seasonIndex >
        Math.max(data.startedSeason, (p.lastClosedSeason ?? data.startedSeason - 1) + 1)
    )
      throw new Error('Invalid RP transaction chronology');
    previousSeason = e.seasonIndex;
    const s = e.seasonIndex,
      op = e.operation;
    const record = (
      kind: RegencyProjection15['receipts'][number]['kind'],
      realmId: string,
      characterId: string | null,
      fields: Partial<RegencyProjection15['receipts'][number]> = {},
    ) => {
      p.receipts.push({
        id: `${e.id}:${(data.opening.checkpoint?.receiptOffset ?? 0) + p.receipts.length}`,
        seasonIndex: s,
        realmId,
        characterId,
        kind,
        obligationId: null,
        reservationId: null,
        targetRealmId: null,
        rpDebit: rp(0n),
        rpCredit: rp(0n),
        goldDebit: gb(0n),
        scoreBefore: null,
        scoreAfter: null,
        payroll: [],
        ...fields,
      });
    };
    if ('authorization' in op) checkAuthorization(p, op.authorization, op.kind === 'sacrifice');
    // Only these four operations write bloodline records. The other operations
    // can retain the complete, previously checked, frozen roster by identity.
    if ((op.kind === 'editor-score' || op.kind === 'sync-rulers' ||
         op.kind === 'sacrifice' || op.kind === 'close') && isImmutableData(p.bloodlines))
      p.bloodlines = p.bloodlines.map((b) => ({ ...b }));
    switch (op.kind) {
      case 'editor-score': {
        bloodline(p,op.characterId).currentScore=rp(op.score);
        break;
      }
      case 'campaign-resources': {
        if (p.boundary || p.receipts.some((r) => r.obligationId === op.boundaryId))
          throw Error('Campaign resources require one unfrozen seasonal event boundary');
        for (const change of op.resources) {
          const a = account(p, change.realmId);
          if (balances(p, change.realmId).goldAvailable + change.goldCredit < change.goldDebit)
            throw Error('Campaign incident cannot spend reserved or missing Treasury');
          a.gold = gb(a.gold + change.goldCredit - change.goldDebit);
          a.rp = rp(a.rp + change.rpCredit);
          record('campaign-event', change.realmId, null, { obligationId: op.boundaryId,
            goldCredit: change.goldCredit, goldDebit: change.goldDebit, rpCredit: change.rpCredit });
        }
        break;
      }
      case 'controller-fee': {
        if (p.receipts.some((r) => r.kind === 'controller-fee' && r.obligationId === op.reference))
          throw Error('Controller movement fee already paid');
        if (op.gold <= 0n || balances(p, op.realmId).goldAvailable < op.gold)
          throw Error('Special controller cannot spend reserved or missing Treasury');
        const a = account(p, op.realmId);
        a.gold = gb(a.gold - op.gold);
        record('controller-fee', op.realmId, null, { obligationId: op.reference, goldDebit: op.gold });
        break;
      }
      case 'fealty-transfer': {
        if (
          p.receipts.some(
            (r) =>
              r.realmId === op.authorization.realmId &&
              r.obligationId === op.reference &&
              (r.goldDebit > 0n || r.rpDebit > 0n),
          )
        )
          throw Error('Fealty transfer already delivered');
        const source = account(p, op.authorization.realmId),
          target = account(p, op.targetRealmId),
          free = balances(p, source.realmId);
        if (
          source.realmId === target.realmId ||
          free.goldAvailable < op.gold ||
          free.available < op.points
        )
          throw Error('Fealty transfer requires conserved available source reserves');
        source.gold = gb(source.gold - op.gold);
        target.gold = gb(target.gold + op.gold);
        source.rp = rp(source.rp - op.points);
        target.rp = rp(target.rp + op.points);
        record('transfer', source.realmId, op.authorization.characterId, {
          goldDebit: op.gold,
          rpDebit: op.points,
          targetRealmId: target.realmId,
          obligationId: op.reference,
        });
        record('transfer', target.realmId, null, {
          goldCredit: op.gold,
          rpCredit: op.points,
          targetRealmId: source.realmId,
          obligationId: op.reference,
        });
        break;
      }
      case 'settlement-cash': {
        assertBoundary(p, s);
        if (
          op.boundaryId !== `maintenance-${s}` ||
          p.receipts.some((r) => r.obligationId === op.boundaryId)
        )
          throw new Error('Seasonal cash collection already delivered or invalid boundary');
        if (
          new Set(op.production.map((x) => x.realmId)).size !== op.production.length ||
          new Set(op.transfers.map((x) => x.id)).size !== op.transfers.length
        )
          throw new Error('Duplicate seasonal cash identity');
        // Transfers use the pre-transfer pool; incoming money cannot fund outgoing cycles.
        const outgoing = new Map<string, bigint>();
        for (const x of op.production)
          account(p, x.realmId).gold = gb(account(p, x.realmId).gold + x.amount);
        for (const x of op.transfers)
          outgoing.set(x.realmId, (outgoing.get(x.realmId) ?? 0n) + x.amount);
        for (const [id, amount] of outgoing)
          if (balances(p, id).goldAvailable < amount) throw new Error('Unfunded seasonal transfer');
        for (const x of op.production)
          record('settlement-cash', x.realmId, null, {
            goldCredit: x.amount,
            obligationId: op.boundaryId,
          });
        for (const x of op.transfers) {
          account(p, x.realmId).gold = gb(account(p, x.realmId).gold - x.amount);
          account(p, x.targetRealmId).gold = gb(account(p, x.targetRealmId).gold + x.amount);
          record('settlement-cash', x.realmId, null, {
            goldDebit: x.amount,
            targetRealmId: x.targetRealmId,
            obligationId: x.id,
          });
          record('settlement-cash', x.targetRealmId, null, {
            goldCredit: x.amount,
            targetRealmId: x.realmId,
            obligationId: x.id,
          });
        }
        break;
      }
      case 'alchemy': {
        const r = reservation(p, op.reservationId);
        if (
          r.purpose !== 'future-alchemy' ||
          r.status !== 'committed' ||
          r.realmId !== op.authorization.realmId ||
          r.characterId !== op.authorization.characterId ||
          op.amount <= 0n ||
          r.rp !== op.amount + op.extraRP ||
          r.gold !== goldFromGB(1n)
        )
          throw new Error('Invalid committed Alchemy conversion');
        payReservation(p, r);
        const a = account(p, r.realmId),
          output = goldFromGB(op.amount);
        a.gold = gb(a.gold + output);
        record('alchemy', r.realmId, op.authorization.characterId, {
          reservationId: r.id,
          obligationId: r.obligationId,
          rpDebit: r.dmFunded ? rp(0n) : r.rp,
          goldDebit: r.dmFunded ? gb(0n) : r.gold,
          goldCredit: output,
        });
        break;
      }
      case 'sync-rulers': {
        if (p.boundary) throw new Error('Cannot replace RP rulers during a frozen boundary');
        if (
          op.rulers.length !== p.accounts.length ||
          new Set(op.rulers.map((r) => r.realmId)).size !== p.accounts.length
        )
          throw new Error('Ruler synchronization coverage mismatch');
        for (const r of op.rulers) {
          account(p, r.realmId);
          bloodline(p, r.characterId);
          const old = p.rulers.find((x) => x.realmId === r.realmId);
          if (old?.characterId !== r.characterId)
            for (const id of [old?.characterId, r.characterId])
              if (id) {
                const b = bloodline(p, id);
                b.streak = 0;
                b.lastQualifiedBoundary = null;
              }
        }
        p.rulers = structuredClone(op.rulers);
        break;
      }
      case 'open': {
        if (
          p.boundary ||
          s !== (p.lastClosedSeason === null ? data.startedSeason : p.lastClosedSeason + 1)
        )
          throw new Error('RP boundary already opened/closed or skipped');
        const domains = new Set<string>(),
          people = new Set<string>(),
          assets = new Set<string>();
        for (const q of op.quotes) {
          validateSnapshot(p, q, s);
          if (domains.has(q.realmId) || people.has(q.characterId!))
            throw new Error('One regent cannot collect for multiple domains');
          domains.add(q.realmId);
          people.add(q.characterId!);
          for (const c of q.categories)
            for (const id of c.sourceIds) {
              if (assets.has(id)) throw new Error('Duplicate collection asset');
              assets.add(id);
            }
        }
        if (new Set(op.pledges.map((x) => x.obligationId)).size !== op.pledges.length)
          throw new Error('Duplicate recorded RP obligation');
        for (const x of op.pledges) {
          account(p, x.realmId);
          account(p, x.targetRealmId);
          if (x.realmId === x.targetRealmId) throw new Error('Self pledge');
        }
        p.boundary = {
          seasonIndex: s,
          receiptStart: p.receipts.length,
          quotes: structuredClone(op.quotes),
          pledges: structuredClone(op.pledges),
        };
        break;
      }
      case 'collect':
      case 'withhold': {
        const boundary = assertBoundary(p, s),
          q = boundary.quotes.find((q) => q.realmId === op.realmId);
        if (!q) throw new Error('Domain has no frozen RP entitlement');
        if (
          collectionRecorded(p, op.realmId, s) ||
          p.receipts.some(
            (r) =>
              r.seasonIndex === s &&
              r.characterId === q.characterId &&
              ['collection', 'withheld'].includes(r.kind),
          )
        )
          throw new Error('Regent RP collection already recorded');
        if (op.kind === 'collect' && q.collectibleRP === null)
          throw new Error('Unknown RP qualification is withheld, never credited');
        if (op.kind === 'withhold' && q.collectibleRP !== null)
          throw new Error('Withholding acknowledgement requires unknown qualification');
        const amount = op.kind === 'collect' ? q.collectibleRP! : rp(0n),
          a = account(p, op.realmId);
        a.rp = rp(a.rp + amount);
        record(op.kind === 'collect' ? 'collection' : 'withheld', op.realmId, q.characterId, {
          rpCredit: amount,
        });
        break;
      }
      case 'reserve': {
        const r = op.reservation;
        if (
          r.realmId !== op.authorization.realmId ||
          r.characterId !== op.authorization.characterId ||
          r.seasonIndex !== s
        )
          throw new Error('Reservation source/authorization mismatch');
        if (['payroll'].includes(r.purpose))
          throw new Error('Payroll requires its validated allocation operation');
        reserve(p, r);
        break;
      }
      case 'commit':
      case 'release':
      case 'pay':
      case 'diplomatic-gold':
      case 'transfer': {
        const r = reservation(p, op.reservationId);
        if (r.realmId !== op.authorization.realmId)
          throw new Error('Reservation belongs to another actual source');
        if (!['reserved', 'committed'].includes(r.status))
          throw new Error('Reservation already paid or released');
        if (op.kind === 'commit') {
          if (r.status !== 'reserved') throw new Error('Reservation already committed');
          r.status = 'committed';
          break;
        }
        if (op.kind === 'release') {
          r.status = 'released';
          break;
        }
        if (op.kind === 'pay') {
          if (!['bid', 'obligation'].includes(r.purpose))
            throw new Error(
              'This purpose requires dedicated validated execution; Alchemy remains guarded',
            );
          payReservation(p, r);
          record('spend', r.realmId, op.authorization.characterId, {
            rpDebit: r.dmFunded ? rp(0n) : r.rp,
            goldDebit: r.dmFunded ? gb(0n) : r.gold,
            reservationId: r.id,
            obligationId: r.obligationId,
          });
          break;
        }
        if (op.kind === 'diplomatic-gold') {
          if (
            r.purpose !== 'obligation' ||
            r.rp !== 0n ||
            r.gold <= 0n ||
            r.realmId === op.targetRealmId ||
            r.status !== 'committed'
          )
            throw Error('Invalid diplomatic payment');
          const target = account(p, op.targetRealmId);
          payReservation(p, r);
          target.gold = gb(target.gold + r.gold);
          record('transfer', r.realmId, op.authorization.characterId, {
            goldDebit: r.dmFunded ? gb(0n) : r.gold,
            reservationId: r.id,
            obligationId: r.obligationId,
            targetRealmId: op.targetRealmId,
          });
          record('transfer', op.targetRealmId, null, {
            goldCredit: r.gold,
            reservationId: r.id,
            obligationId: r.obligationId,
            targetRealmId: r.realmId,
          });
          break;
        }
        assertBoundary(p, s);
        if (
          r.purpose !== 'pledge' ||
          r.targetRealmId !== op.targetRealmId ||
          r.realmId === op.targetRealmId ||
          r.rp === 0n
        )
          throw new Error('Invalid paid RP pledge');
        const capacity = pledgeCapacity(p, r.realmId, r.id);
        if (r.rp > capacity)
          throw new Error('Same-boundary incoming RP cannot finance a relay or circular pledge');
        const target = account(p, op.targetRealmId);
        payReservation(p, r);
        target.rp = rp(target.rp + r.rp);
        record('transfer', r.realmId, op.authorization.characterId, {
          rpDebit: r.rp,
          reservationId: r.id,
          obligationId: r.obligationId,
          targetRealmId: op.targetRealmId,
        });
        break;
      }
      case 'sacrifice': {
        if (p.boundary && !collectionRecorded(p, op.authorization.realmId, s))
          throw new Error('Record collection/withholding before changing a frozen bloodline');
        const b = bloodline(p, op.authorization.characterId),
          q = sacrificeQuote15(b.currentScore, op.points),
          a = account(p, op.authorization.realmId);
        b.currentScore = q.after;
        if (op.points > 0n) {
          b.streak = 0;
          b.lastQualifiedBoundary = null;
        }
        a.rp = rp(a.rp + q.gain);
        record('sacrifice', a.realmId, b.characterId, {
          rpCredit: q.gain,
          scoreBefore: q.before,
          scoreAfter: q.after,
        });
        break;
      }
      case 'payroll': {
        assertBoundary(p, s);
        const coverage = op.coverageSeason ?? s;
        if (coverage !== s && coverage !== s + 1)
          throw new Error('Payroll coverage must be current or the next real season');
        if (!collectionRecorded(p, op.authorization.realmId, s))
          throw new Error('Record actual collection/withholding before payroll');
        const priced = pricePayroll(op.bills, op.allocations);
        if (
          p.receipts.some(
            (r) =>
              r.realmId === op.authorization.realmId &&
              (r.coverageSeason ?? r.seasonIndex) === coverage &&
              r.kind === 'payroll',
          )
        )
          throw new Error('Payroll RP rounding/allocation is once per domain per season');
        const r: RegencyReservation15 = {
          id: `payroll:${e.id}`,
          realmId: op.authorization.realmId,
          characterId: op.authorization.characterId,
          seasonIndex: s,
          obligationId: `military-payroll:${coverage}:${op.authorization.realmId}`,
          purpose: 'payroll',
          rp: priced.rpCost,
          gold: priced.goldCost,
          status: 'reserved',
          targetRealmId: null,
        };
        reserve(p, r);
        // reserve() stores a copy; versioned payroll settles that stored reservation itself.
        payReservation(p, op.payrollVersion === 1 ? reservation(p, r.id) : r);
        record('payroll', r.realmId, r.characterId, {
          rpDebit: r.rp,
          goldDebit: r.gold,
          obligationId: r.obligationId,
          reservationId: r.id,
          payroll: structuredClone(op.allocations),
          ...(op.coverageSeason === undefined ? {} : { coverageSeason: coverage }),
        });
        break;
      }
      case 'payroll-settlement': {
        // Older payroll debited its gold/RP but left the stored reservation 'reserved', so it
        // kept encumbering later seasons. Mark exactly those paid; nothing is debited again.
        if (new Set(op.reservationIds).size !== op.reservationIds.length)
          throw new Error('Duplicate payroll settlement');
        for (const id of op.reservationIds) {
          const r = reservation(p, id);
          if (r.purpose !== 'payroll' || r.status !== 'reserved')
            throw new Error('Only already-debited payroll reservations can be settled');
          r.status = 'paid';
        }
        break;
      }
      case 'close': {
        const boundary = assertBoundary(p, s),
          choices = new Map(op.growth.map((a) => [a.realmId, a]));
        if (choices.size !== op.growth.length) throw new Error('Duplicate growth choice');
        for (const a of op.growth) {
          checkAuthorization(p, a, true);
          if (!boundary.quotes.some((q) => q.realmId === a.realmId))
            throw new Error('Growth requires an ordinary active domain');
        }
        for (const q of boundary.quotes) {
          if (!collectionRecorded(p, q.realmId, s))
            throw new Error(
              'Every frozen domain needs one actual collection or explicit unknown withholding',
            );
          const b = bloodline(p, q.characterId!),
            g = growth(p, q.realmId, s),
            choice = choices.get(q.realmId);
          b.growthYear = g.year;
          b.growthCount = g.growthCount;
          b.streak = q.reviewedRuler ? g.streakAtBoundary : 0;
          b.lastQualifiedBoundary = b.streak ? s : null;
          if (choice) {
            if (!q.reviewedRuler || !g.eligible)
              throw new Error('Bloodline growth is not an eligible funded choice');
            const a = account(p, q.realmId),
              before = b.currentScore;
            a.rp = rp(a.rp - g.price);
            b.currentScore = rp(before + 1n);
            b.growthCount++;
            b.streak = 0;
            b.lastQualifiedBoundary = null;
            record('growth', q.realmId, b.characterId, {
              rpDebit: g.price,
              scoreBefore: before,
              scoreAfter: b.currentScore,
              obligationId: `bloodline-growth:${s}:${b.characterId}`,
            });
          }
        }
        p.lastClosedSeason = s;
        p.boundary = null;
        break;
      }
    }
    // Same checks and order as balances() per account, over the reservations still open (it
    // rescanned every reservation ever made once per account: quadratic in journal length).
    // Reservations are only appended, and 'paid'/'released' are terminal, so the open list in
    // reservation order equals balances()' filter.
    for (; scanned < p.reservations.length; scanned++) open.push(p.reservations[scanned]!);
    let kept = 0;
    for (const r of open) if (r.status === 'reserved' || r.status === 'committed') open[kept++] = r;
    open.length = kept;
    const first = new Map<string, RegencyProjection15['accounts'][number]>(),
      active = new Map<string, { reserved: bigint[]; committed: bigint[]; gold: bigint[] }>();
    for (const a of p.accounts) if (!first.has(a.realmId)) first.set(a.realmId, a);
    for (const r of open)
      if (!r.dmFunded && (r.status === 'reserved' || r.status === 'committed')) {
        let x = active.get(r.realmId);
        if (!x) active.set(r.realmId, (x = { reserved: [], committed: [], gold: [] }));
        (r.status === 'reserved' ? x.reserved : x.committed).push(r.rp);
        x.gold.push(r.gold);
      }
    for (const a of p.accounts) {
      rp(a.rp);
      if (a.gold < 0n) throw new Error('Negative exact gold balance');
      const own = first.get(a.realmId)!,
        x = active.get(a.realmId);
      const reserved = rp(sum(x?.reserved ?? [])),
        committed = rp(sum(x?.committed ?? []));
      rp(own.rp - reserved - committed);
      gb(own.gold - sum(x?.gold ?? []));
    }
    checkpoint?.(++count, p);
  }
  return p;
}

/** Journal-only validation results for deeply frozen Regency journals (in memory only). */
const checkedRegency15 = new WeakMap<
  RegencyState15,
  { wire: z.input<typeof regencyState15Codec>; actual: RegencyProjection15 }
>();
/** The independently replayed position, never a projection taken on trust from a save.
 * The table receives entries only after the complete frozen journal has passed replay. */
export function verifiedRegencyProjection15(data: RegencyState15) {
  return regencyCrossCheck15 ? undefined : checkedRegency15.get(data)?.actual;
}
let regencyCrossCheck15 = false;
const regencyCounts15 = { cached: 0, resumed: 0, full: 0 };
/** Diagnostics: with cross-check on, every reused or continued journal result is recomputed
 * from the opening and compared exactly (throws on any difference). */
export function setRegencyReplayCheck15(on: boolean) {
  regencyCrossCheck15 = on;
}
export function regencyReplayCounts15(reset = false) {
  const counts = { ...regencyCounts15 };
  if (reset) Object.assign(regencyCounts15, { cached: 0, resumed: 0, full: 0 });
  return counts;
}
/** Exists only during immediate validation. Retaining this edge after validation would
 * keep every earlier journal, projection and encoded wire alive through the newest one. */
const regencyParent15 = new WeakMap<RegencyState15, RegencyState15>();
/** Scope a single Court replay's nested Maintenance checks. The quote readers
 * still call validateRegencyState15, which checks the whole opening and prefix
 * identity before it can continue a prior fold. Keep at most one checked view
 * and release the candidate parent edge even if a reducer rejects a request. */
export function maintenanceRegencyCursor15() {
  let prior: RegencyState15 | undefined;
  return (data: RegencyState15, read: () => void) => {
    const parent = isImmutableData(data) && prior !== data && !regencyParent15.has(data)
      ? prior : undefined;
    if (parent) regencyParent15.set(data, parent);
    try {
      read();
      if (checkedRegency15.has(data)) prior = data;
    } finally {
      if (parent) regencyParent15.delete(data);
    }
  };
}
/** Deeply frozen journal event -> the deeply frozen Court record it was last matched against
 * (its Maintenance boundary or campaign-event boundary). Both are immutable, so the same pair
 * always compares the same; anything else is compared again. In memory only. */
const matchedRecord15 = new WeakMap<object, object>();
/** Per frozen overlay bundle: a frozen `open` event whose quotes passed the pinned-overlay
 * qualification at these editor revisions, and the quotes that still depend on a succession. */
const openQualified15 = new WeakMap<
  object,
  WeakMap<
    object,
    { revisions: readonly unknown[] | undefined; succession: { realmId: string; characterId: string }[] }
  >
>();
/** The child extends exactly the parent's journal: same opening and the same event objects. */
function resumableRegency15(parent: RegencyState15, data: RegencyState15) {
  if (
    parent.opening !== data.opening ||
    parent.version !== data.version ||
    parent.startedSeason !== data.startedSeason ||
    data.events.length < parent.events.length
  )
    return false;
  if (!isFrozenAppend(parent.events, data.events))
    for (let i = 0; i < parent.events.length; i++) if (parent.events[i] !== data.events[i]) return false;
  return true;
}
/** The codec has no cross-field checks and the prefix events already passed it; the projection
 * is encoded record by record (a frozen record only once). A failure re-encodes the whole journal
 * to raise its usual error. */
const regencyJournalTail15 = regencyState15Codec.omit({ state: true, opening: true });
function encodeRegencyTail15(
  data: RegencyState15,
  from: number,
  opening: z.input<typeof regencyState15Codec>['opening'],
): z.input<typeof regencyState15Codec> {
  try {
    // resumableRegency15 checked the exact frozen opening identity.
    const { state, opening: _opening, ...journal } = data;
    return {
      ...z.encode(regencyJournalTail15, { ...journal, events: data.events.slice(from) }),
      opening,
      state: encodeRegencyProjection15(state),
    };
  } catch {
    return z.encode(regencyState15Codec, data);
  }
}
/** A private copy of a projection to append events to. Receipts are only ever appended and a
 * 'paid' or 'released' reservation is terminal (every writer checks the status first), so the
 * deeply frozen ones are referenced instead of copied. */
function forkProjection15(p: RegencyProjection15): RegencyProjection15 {
  if (isImmutableData(p)) {
    // The verified journal never mutates old receipts or settled reservations.
    return {
      ...p,
      accounts: p.accounts.map((a) => ({ ...a })),
      // rulers and boundary are replaced wholesale. Bloodlines are copied
      // immediately before their first write in replay().
      receipts: p.receipts.slice(),
      reservations: p.reservations.map((r) =>
        r.status === 'paid' || r.status === 'released' ? r : { ...r },
      ),
    };
  }
  const settled = (r: RegencyProjection15['reservations'][number]) =>
    (r.status === 'paid' || r.status === 'released') && isImmutableData(r);
  const n = structuredClone({
    ...p,
    receipts: p.receipts.map((r) => (isImmutableData(r) ? null : r)),
    reservations: p.reservations.map((r) => (settled(r) ? null : r)),
  }) as unknown as RegencyProjection15;
  for (let i = 0; i < p.receipts.length; i++)
    if (isImmutableData(p.receipts[i]!)) n.receipts[i] = p.receipts[i]!;
  for (let i = 0; i < p.reservations.length; i++)
    if (settled(p.reservations[i]!)) n.reservations[i] = p.reservations[i]!;
  return n;
}
/** Reject inconsistent journals/projections/accounts instead of silently resetting them. */
/** Read-only prefix view for another scoped command journal's exact before/after handoff. */
export function regencyProjectionAt15(
  state: Birthright15Campaign,
  eventCount: number,
): RegencyProjection15 {
  const d = state.regency15;
  if (!d || !Number.isSafeInteger(eventCount) || eventCount < 0 || eventCount > d.events.length)
    throw new Error('Invalid Regency journal checkpoint');
  return replay({ ...d, events: d.events.slice(0, eventCount) });
}
/** Continue a prefix view obtained from this same journal prefix by regencyProjectionAt15/
 * regencyProjectionsAt15: the identical fold resumes at `from` instead of the opening. */
export function regencyProjectionFrom15(
  state: Birthright15Campaign,
  from: { eventCount: number; projection: RegencyProjection15 },
  eventCount: number,
): RegencyProjection15 {
  const d = state.regency15;
  if (
    !d ||
    !Number.isSafeInteger(eventCount) ||
    eventCount < from.eventCount ||
    eventCount > d.events.length
  )
    throw new Error('Invalid Regency journal checkpoint');
  return replay(d, undefined, {
    eventCount: from.eventCount,
    projection: forkProjection15(from.projection),
  }, eventCount);
}
/** Court replay consumes monotonically increasing before-event counts. Keep one position
 * instead of holding a full copy for each distinct count. Only the private, unexposed
 * mutable projection may advance in place. Frozen views are forked before continuing. */
export function regencyReplayCursor15(
  state: Birthright15Campaign,
  initial?: { eventCount: number; projection: RegencyProjection15 },
) {
  const d = state.regency15!;
  let eventCount = initial?.eventCount ?? 0;
  let projection = initial?.projection;
  let seen: Set<string> | undefined;
  return (end: number) => {
    if (!Number.isSafeInteger(end) || end < eventCount || end > d.events.length)
      throw Error('Invalid Regency journal checkpoint');
    if (projection && end === eventCount) return projection;
    seen ??= new Set(d.events.slice(0, eventCount).map((e) => e.id));
    const prefix = projection && {
      eventCount,
      projection: projection === initial?.projection || isImmutableData(projection)
        ? forkProjection15(projection)
        : projection,
    };
    projection = replay(d, undefined, prefix, end, seen);
    eventCount = end;
    return projection;
  };
}
/** Validate/replay a journal prefix once and copy only the requested before-event views.
 * This is local to the caller: mutable states and later loads cannot inherit cached proofs. */
export function regencyProjectionsAt15(
  state: Birthright15Campaign,
  eventCounts: readonly number[],
) {
  const d = state.regency15;
  if (!d || eventCounts.some((n) => !Number.isSafeInteger(n) || n < 0 || n > d.events.length))
    throw Error('Invalid Regency journal checkpoint');
  const wanted = new Set(eventCounts),
    projections = new Map<number, RegencyProjection15>();
  if (!wanted.size) return projections;
  const last = Math.max(...eventCounts);
  replay({ ...d, events: d.events.slice(0, last) }, (count, p) => {
    if (wanted.has(count)) projections.set(count, structuredClone(p));
  });
  return projections;
}
type ResourceEvent15 = RegencyState15['events'][number];
type ResourceChecks15 = {
  links: ResourceEvent15[];
  approvals: ResourceEvent15[];
  season?: number;
  actors: Set<string>;
};
const resourceChecks15 = new WeakMap<RegencyState15, ResourceChecks15>();
/** Cross-journal references and the first occurrence of each authorization check.
 * The authorization gate reads season, editor revision, realm and character only.
 * The operation itself (including all fields of its authorization) still replays.
 * Keep each open/close in order: their independent checks are never coalesced. */
function resourceChecksFor15(data: RegencyState15, parent?: RegencyState15): ResourceChecks15 {
  const known = resourceChecks15.get(data);
  if (known) return known;
  const prior = parent && resourceChecks15.get(parent);
  const checks: ResourceChecks15 = prior
    ? { links: prior.links.slice(), approvals: prior.approvals.slice(),
        season: prior.season, actors: new Set(prior.actors) }
    : { links: [], approvals: [], actors: new Set() };
  for (let i = prior ? parent!.events.length : 0; i < data.events.length; i++) {
    const e = data.events[i]!, op = e.operation;
    switch (op.kind) {
      case 'campaign-resources':
      case 'controller-fee':
      case 'payroll-settlement':
      case 'alchemy':
      case 'fealty-transfer':
      case 'diplomatic-gold':
      case 'settlement-cash':
        checks.links.push(e);
    }
    if (op.kind === 'open' || op.kind === 'close') checks.approvals.push(e);
    if (!('authorization' in op)) continue;
    if (checks.season !== e.seasonIndex) {
      checks.actors.clear();
      checks.season = e.seasonIndex;
    }
    const { realmId, characterId } = op.authorization;
    const key = `${e.characterRevision ?? 0}:${realmId.length}:${realmId}${characterId}`;
    if (checks.actors.has(key)) continue;
    checks.actors.add(key);
    checks.approvals.push(e);
  }
  resourceChecks15.set(data, checks);
  return checks;
}
export function validateRegencyState15(
  state: Birthright15Campaign,
  scenario?: Scenario,
  allowRulerSync = false,
  bundle?: CharacterOverlays35,
): void {
  const data = state.regency15;
  if (!data) return;
  const frozen = isImmutableData(data),
    known = frozen ? checkedRegency15.get(data) : undefined,
    parent = !known && frozen ? regencyParent15.get(data) : undefined,
    base = parent ? checkedRegency15.get(parent) : undefined,
    from = parent && base && resumableRegency15(parent, data) ? parent.events.length : undefined;
  const checks = frozen && !regencyCrossCheck15
    ? resourceChecksFor15(data, from === undefined ? undefined : parent)
    : undefined;
  // Court events by ID, in journal order (first match as before), built only when needed.
  type CourtEvent = NonNullable<Birthright15Campaign['courtActions15']>['events'][number];
  let courtById: Map<string, CourtEvent[]> | undefined;
  const courtEvents = (id: string) => {
    if (!courtById) {
      courtById = new Map();
      for (const x of state.courtActions15?.events ?? []) {
        if (x.request.kind !== 'campaign-events' && x.request.kind !== 'controller-military' &&
            x.request.kind !== 'maintenance-collect') continue;
        const list = courtById.get(x.id);
        if (list) list.push(x);
        else courtById.set(x.id, [x]);
      }
    }
    return courtById.get(id) ?? [];
  };
  const matched = (e: object, record: object) =>
    isImmutableData(e) && matchedRecord15.get(e) === record;
  const remember = (e: object, record: object) => {
    if (isImmutableData(e) && isImmutableData(record)) matchedRecord15.set(e, record);
  };
  for (const e of checks?.links ?? data.events)
    if (e.operation.kind === 'campaign-resources') {
      const op = e.operation;
      const boundary = state.courtActions15?.state.campaignEvents?.boundaries.find((x) => x.eventId === op.boundaryId);
      const court = courtEvents(op.boundaryId).find((x) => x.request.kind === 'campaign-events');
      if (!boundary || !court || boundary.season !== e.seasonIndex || court.seasonIndex !== e.seasonIndex ||
          (!matched(e, boundary) &&
            !canonicalOverlayEqual(z.encode(regencyOperation15Codec, op), z.encode(regencyOperation15Codec, { kind: 'campaign-resources', boundaryId: boundary.eventId, resources: boundary.resources }))))
        throw Error('Campaign resource change requires its exact original-event journal');
      remember(e, boundary);
    } else if (e.operation.kind === 'controller-fee') {
      const op = e.operation;
      const court = op.reference.endsWith('-march')
        ? courtEvents(op.reference.slice(0, -'-march'.length)).find(
            (x) => x.request.kind === 'controller-military',
          )
        : undefined;
      if (
        !court ||
        court.seasonIndex !== e.seasonIndex ||
        court.request.kind !== 'controller-military' ||
        court.request.realmId !== op.realmId ||
        state.realms.find((r) => r.id === op.realmId)?.behavior !== 'monsters'
      )
        throw Error('Controller fee requires its exact special-controller march');
    } else if (e.operation.kind === 'payroll-settlement') {
      // Court-owned only: Court replay requires every inc5- entry to come from its own event.
      if (!e.id.startsWith('inc5-') || !e.id.endsWith('-payroll-settlement'))
        throw Error('Payroll settlement requires its Court event');
    } else if (e.operation.kind === 'alchemy') validateAlchemyOrder15(state, e.operation);
    else if (e.operation.kind === 'fealty-transfer') validateFealtyTransfer15(state, e.operation);
    else if (e.operation.kind === 'diplomatic-gold') validateDiplomaticGold15(state, e.operation);
    else if (e.operation.kind === 'settlement-cash') {
      const op = e.operation,
        m = state.courtActions15?.state.maintenance?.boundaries.find((x) => x.id === op.boundaryId);
      const event = courtEvents(e.id.replace(/^inc5-/, '')).find(
        (x) => x.request.kind === 'maintenance-collect',
      );
      if (
        !m ||
        !event ||
        event.seasonIndex !== e.seasonIndex ||
        (!matched(e, m) &&
          !canonicalOverlayEqual(
            z.encode(regencyOperation15Codec, op),
            z.encode(regencyOperation15Codec, maintenanceCash15(m)),
          ))
      )
        throw new Error('Seasonal cash requires its exact typed Maintenance collection');
      remember(e, m);
    }
  // The journal-only part (schema check, replay and its consistency) is reused for the same
  // deeply frozen journal, or continued from its validated parent journal; every check below
  // that reads the rest of the campaign state still runs.
  const wire =
    known?.wire ??
    (from === undefined
      ? z.encode(regencyState15Codec, data) // validates canonical quantities without coercion
      : encodeRegencyTail15(data, from, base!.wire.opening));
  if (
    data.events.length &&
    (!isRegencyOverlayVersion35(state.domainRules.overlays.characters?.version) ||
      !isRegencyOverlayVersion35(state.domainRules.overlays.handlers?.version))
  )
    throw new Error('RP journal requires accepted character/handler overlay references');
  const allRealms = state.realms.map((r) => r.id).sort(compare),
    allAccounts = data.opening.accounts.map((r) => r.realmId).sort(compare);
  if (
    !canonicalOverlayEqual(allRealms, allAccounts) ||
    new Set(allAccounts).size !== allAccounts.length
  )
    throw new Error('RP account coverage mismatch');
  if (
    new Set(data.opening.bloodlines.map((b) => b.characterId)).size !==
    data.opening.bloodlines.length
  )
    throw new Error('Duplicate bloodline identity');
  if (
    data.opening.rulers.length !== allRealms.length ||
    new Set(data.opening.rulers.map((r) => r.realmId)).size !== allRealms.length
  )
    throw new Error('Opening ruler coverage mismatch');
  for (const r of data.opening.rulers)
    if (
      !allRealms.includes(r.realmId) ||
      !data.opening.bloodlines.some((b) => b.characterId === r.characterId)
    )
      throw new Error('Invalid original ruler binding');
  if (!known && from === undefined) validateCheckpoint15(data);
  const actual =
    known?.actual ??
    (from === undefined
      ? replay(data)
      : replay(data, undefined, { eventCount: from, projection: forkProjection15(base!.actual) }));
  // A replay holding exactly the recorded projection (the usual case) has the wire form already
  // encoded above; otherwise it is encoded and compared.
  const exact = !known && sameData(actual, data.state);
  if (
    !known &&
    !exact &&
    !canonicalOverlayEqual(z.encode(regencyProjection15Codec, actual), wire.state)
  )
    throw new Error('Regency journal/projection inconsistency');
  // The frozen result continues later journals; an exact one is the recorded projection itself.
  if (!known && frozen)
    checkedRegency15.set(data, { wire, actual: exact ? data.state : freezeData(actual) });
  regencyCounts15[known ? 'cached' : from === undefined ? 'full' : 'resumed']++;
  if (regencyCrossCheck15 && (known || from !== undefined)) {
    const full = z.encode(regencyState15Codec, data);
    if (
      !sameData(replay(data), actual) ||
      !sameData(full.state, wire.state) ||
      !sameData(full.opening, wire.opening)
    )
      throw Error('Reused Regency journal validation diverged from the full replay');
  }
  // The replay above establishes nondecreasing chronology, including across a resume.
  if (data.startedSeason > state.turn || (data.events.at(-1)?.seasonIndex ?? 0) > state.turn)
    throw new Error('RP state belongs to a future season');
  if (actual.boundary && actual.boundary.seasonIndex !== state.turn)
    throw new Error('Open RP boundary does not match the current season');
  if (
    !allowRulerSync &&
    state.realms.some(
      (r) =>
        r.regentId && actual.rulers.find((x) => x.realmId === r.id)?.characterId !== r.regentId,
    )
  )
    throw new Error('Ruler replacement requires explicit RP synchronization');
  for (const a of actual.accounts) {
    const r = state.realms.find((r) => r.id === a.realmId)!;
    if (r.regency !== a.rp || r.treasury !== a.gold)
      throw new Error('Regency journal/resource balance inconsistency');
  }
  if (scenario) {
    if (!canonicalOverlayEqual(originalBloodlines(scenario), wire.opening.bloodlines))
      throw new Error('Preserved original bloodline reference mismatch');
    if (
      !allowRulerSync &&
      !canonicalOverlayEqual(actual.rulers, rulers(state, scenario))
    )
      throw new Error('Ruler replacement requires explicit RP synchronization');
  }
  if (bundle?.characters && bundle.handlers) {
    // Within one call the state is fixed: an actor's sheet approval and current eligibility at
    // one editor revision are derived once, however many journal events they authorized.
    const qualified = new Map<string, boolean>();
    const reviewedAuthorization = (a: RegencyAuthorization15, season: number, revision?:number) => {
      const key = `${revision ?? 0}:${a.realmId.length}:${a.realmId}${a.characterId}`;
      let eligible = qualified.get(key);
      if (eligible === undefined) {
        const historical={...state,characterEditor:characterEditorAtRevision(state,revision)};
        if (!casting35(character35(bundle.characters!, a.characterId,historical)).approved)
          throw new Error('Persisted RP resource actor lacks reviewed authorization');
        eligible = !!(
          scenario && characterActor35(bundle, scenario, historical, a.realmId, a.characterId).eligible
        );
        qualified.set(key, eligible);
      }
      if (
        (!eligible &&
          !characterSucceeded15(state, a.realmId, a.characterId, season) && !characterHired15(state,a.realmId,a.characterId,season) && !bundle.handlers!.records.some(
            (h) =>
              h.realmId === a.realmId &&
              h.characterId === a.characterId &&
              h.review === 'evidence-checked' &&
              h.validFromTurn <= season &&
              (h.validThroughTurn === null || h.validThroughTurn >= season),
          ))
      )
        throw new Error('Persisted RP resource actor lacks reviewed authorization');
    };
    for (const e of checks?.approvals ?? data.events) {
      if ('authorization' in e.operation)
        reviewedAuthorization(e.operation.authorization, e.seasonIndex,e.characterRevision);
      if (e.operation.kind === 'close')
        e.operation.growth.forEach((a) => reviewedAuthorization(a, e.seasonIndex,e.characterRevision));
      if (e.operation.kind === 'open') {
        // Sheets, handler records and recorded categories depend only on the frozen event, the
        // frozen overlays and the editor revisions; only a succession reads the current state.
        const editor = characterEditorAtRevision(state, e.characterRevision),
          reusable =
            isImmutableData(e) &&
            isImmutableData(bundle) &&
            (!editor || editor.revisions.every((r) => isImmutableData(r))),
          known = reusable ? openQualified15.get(bundle)?.get(e) : undefined;
        if (
          known &&
          (known.revisions?.length ?? -1) === (editor?.revisions.length ?? -1) &&
          (known.revisions ?? []).every((r, i) => r === editor!.revisions[i])
        ) {
          for (const q of known.succession)
            if (!characterSucceeded15(state, q.realmId, q.characterId, e.seasonIndex))
              throw new Error('Persisted RP actor lacks reviewed authority');
          continue;
        }
        const succession: { realmId: string; characterId: string }[] = [];
        for (const q of e.operation.quotes) {
          const sheet = character35(bundle.characters, q.characterId!, {characterEditor:editor});
          if (q.reviewedRuler) {
            const recorded = bundle.handlers.records.some(
              (h) =>
                h.realmId === q.realmId &&
                h.characterId === q.characterId &&
                h.authority === 'ruler' &&
                h.review === 'evidence-checked' &&
                h.validFromTurn <= e.seasonIndex &&
                (h.validThroughTurn === null || h.validThroughTurn >= e.seasonIndex),
            );
            if (
              !casting35(sheet).approved ||
              (!characterSucceeded15(state, q.realmId, q.characterId!, e.seasonIndex) && !recorded)
            )
              throw new Error('Persisted RP actor lacks reviewed authority');
            if (!recorded) succession.push({ realmId: q.realmId, characterId: q.characterId! });
          }
          for (const c of q.categories) {
            const rating = rating35(sheet, c.kind),
              magic = casting35(sheet),
              gate = eligibleRating35(sheet, c.kind);
            if (c.rating !== (rating?.raw ?? null))
              throw new Error('Persisted RP ranks differ from the pinned character overlay');
            const excluded =
              (q.currentScore + (q.itemBloodlineBonus ?? 0n)) === 0n ||
              (c.kind === 'source' && !magic.sourceRealmMagic) ||
              (c.kind === 'temple' && !magic.templeRealmMagic);
            const unknown = !excluded && (!q.reviewedRuler || !rating);
            if (
              c.eligible !== (!excluded && !unknown && gate.eligible) ||
              c.percent !== (unknown ? null : excluded ? 0 : gate.percent)
            )
              throw new Error('Persisted RP category lacks character qualification');
          }
        }
        if (reusable) {
          let events = openQualified15.get(bundle);
          if (!events) openQualified15.set(bundle, (events = new WeakMap()));
          events.set(e, { revisions: editor?.revisions, succession });
        }
      }
    }
  }
}

function validateAlchemyOrder15(
  state: Birthright15Campaign,
  op: Extract<RegencyOperation15, { kind: 'alchemy' }>,
) {
  const o = state.courtActions15?.state.orders.find((o) => o.id === op.castId),
    q = o?.quote.extension;
  if (
    !o ||
    o.status !== 'completed' ||
    o.order.kind !== 'cast-realm' ||
    o.order.spellId !== 'alchemy' ||
    q?.kind !== 'cast' ||
    q.spellId !== 'alchemy' ||
    o.order.amount !== op.amount ||
    q.extraRP !== op.extraRP ||
    o.quote.rp !== op.amount + op.extraRP ||
    o.quote.gold !== goldFromGB(1n) ||
    o.execution?.output !== goldFromGB(op.amount) ||
    op.reservationId !== `inc5-${op.castId}-0` ||
    !state.courtActions15!.events.some(
      (e) => e.request.kind === 'resolve' && e.request.orderId === op.castId,
    )
  )
    throw new Error('Alchemy requires its completed genuine Court casting order');
}
function validateDiplomaticGold15(
  s: Birthright15Campaign,
  op: Extract<RegencyOperation15, { kind: 'diplomatic-gold' }>,
) {
  const o = s.courtActions15?.state.orders.find(
    (o) =>
      o.order.kind === 'diplomacy' &&
      op.reservationId ===
        `inc5-${o.id}-${o.authorization.realmId === op.authorization.realmId ? o.diplomaticImprovement?.status === 'revised' ? 'improved-offer' : 'offer' : 'demand'}`,
  );
  if (
    !o ||
    o.order.kind !== 'diplomacy' ||
    o.status !== 'completed' ||
    !o.results[0]?.success ||
    !s.courtActions15!.events.some(
      (e) => e.request.kind === 'resolve' && e.request.orderId === o.id,
    )
  )
    throw Error('Diplomatic gold requires a completed accepted proposal');
  const offered = op.authorization.realmId === o.authorization.realmId;
  const r = s.regency15!.state.reservations.find((r) => r.id === op.reservationId);
  if (
    !r ||
    r.gold !== (offered ? o.order.offerGold : o.order.demandGold) ||
    op.targetRealmId !== (offered ? o.order.targetRealmId : o.authorization.realmId) ||
    (!offered && op.authorization.realmId !== o.order.targetRealmId)
  )
    throw Error('Diplomatic payment terms do not match the accepted proposal');
}
function validateFealtyTransfer15(
  s: Birthright15Campaign,
  op: Extract<RegencyOperation15, { kind: 'fealty-transfer' }>,
) {
  const event = s.courtActions15?.events.find(
    (e) => e.id === op.reference && e.request.kind === 'fealty-donation',
  );
  if (
    event &&
    event.request.kind === 'fealty-donation' &&
    event.request.targetRealmId === op.targetRealmId &&
    event.request.authorization.realmId === op.authorization.realmId &&
    event.request.authorization.characterId === op.authorization.characterId &&
    op.points === event.request.amount &&
    op.gold === 0n
  )
    return;
  const record = s.courtActions15?.state.incorporations?.find(
    (i) =>
      i.orderId === op.reference &&
      i.targetRealmId === op.authorization.realmId &&
      i.realmId === op.targetRealmId &&
      i.treasury === op.gold &&
      !i.nonLanded,
  );
  if (
    !record ||
    op.points !== 0n ||
    record.formerRegentId !== op.authorization.characterId ||
    !s.courtActions15!.state.orders.some(
      (o) =>
        o.id === record.orderId &&
        o.status === 'completed' &&
        o.order.kind === 'incorporate-domain' &&
        o.results.every((r) => r.success),
    )
  )
    throw Error('Fealty transfer requires its exact completed incorporation or donation');
}
export type RegencyRequest15 =
  | {kind:'editor-score';characterId:string;score:RegencyPoints}
  | Extract<RegencyOperation15, { kind: 'campaign-resources' }>
  | Extract<RegencyOperation15, { kind: 'controller-fee' }>
  | Extract<RegencyOperation15, { kind: 'payroll-settlement' }>
  | Extract<RegencyOperation15, { kind: 'fealty-transfer' }>
  | Extract<RegencyOperation15, { kind: 'diplomatic-gold' }>
  | Extract<RegencyOperation15, { kind: 'settlement-cash' }>
  | Extract<RegencyOperation15, { kind: 'alchemy' }>
  | { kind: 'open' }
  | { kind: 'sync-rulers' }
  | { kind: 'collect'; realmId: string }
  | { kind: 'withhold'; realmId: string; reason: string }
  | {
      kind: 'reserve';
      authorization: RegencyAuthorization15;
      reservation: Omit<RegencyReservation15, 'status' | 'seasonIndex' | 'realmId' | 'characterId'>;
    }
  | {
      kind: 'commit' | 'release' | 'pay';
      authorization: RegencyAuthorization15;
      reservationId: string;
    }
  | {
      kind: 'transfer';
      authorization: RegencyAuthorization15;
      reservationId: string;
      targetRealmId: string;
    }
  | { kind: 'sacrifice'; authorization: RegencyAuthorization15; points: RegencyPoints }
  | {
      kind: 'payroll';
      authorization: RegencyAuthorization15;
      allocations: PayrollSelection15[];
      coverageSeason?: number;
      payrollVersion?: 1;
    }
  | { kind: 'close'; growth: RegencyAuthorization15[] };

/** Atomic, deterministic and opt-in; no generic command dispatch or season advance. */
export function applyRegency15(
  state: Birthright15Campaign,
  scenario: Scenario,
  bundle: CharacterOverlays35,
  id: string,
  request: RegencyRequest15,
): Birthright15Campaign {
  return applyRegencyBatch15(state, scenario, bundle, [{ id, request }]);
}
/** One atomic Court transition may generate many resource entries. Validate the complete
 * input/output journals once, while executing every operation in order on a private clone. */
export function applyRegencyBatch15(
  state: Birthright15Campaign,
  scenario: Scenario,
  bundle: CharacterOverlays35,
  requests: readonly { id: string; request: RegencyRequest15 }[],
  /** The caller's own private, mutable copy: updated in place instead of being copied again. */
  owned = false,
): Birthright15Campaign {
  require15(state, scenario);
  if (!state.regency15) throw new Error('Explicit Regency initialization required');
  validateCharacterOverlays35(bundle, scenario, state.domainRules.overlays);
  if (
    !isRegencyOverlayVersion35(bundle.characters?.version) ||
    !isRegencyOverlayVersion35(bundle.handlers?.version)
  )
    throw new Error('Regency requires an accepted reviewed character/handler release');
  validateRegencyState15(state, scenario, requests.some((r) => r.request.kind === 'sync-rulers'), bundle);
  // A deeply frozen journal is shared, not copied: its event objects are reused and only the
  // projection is cloned for the appended events. The new journal is frozen in turn, so its
  // validation below continues from the parent's validated replay.
  const parent = isImmutableData(state.regency15) ? state.regency15 : undefined;
  const next = owned ? state : forkCampaign15(state);
  let data = next.regency15!;
  const eventIds = new Set(data.events.map((e) => e.id));
  for (const { id, request } of requests) {
    const authorize = (a: RegencyAuthorization15) => {
      if (
        (!ordinary(next, scenario, a.realmId) &&
          request.kind !== 'fealty-transfer' &&
          request.kind !== 'diplomatic-gold') ||
        !characterActor35(bundle, scenario, next, a.realmId, a.characterId).eligible
      )
        throw new Error('Unreviewed or unauthorized RP actor');
    };
    if ('authorization' in request) authorize(request.authorization);
    if (request.kind === 'alchemy') validateAlchemyOrder15(next, request);
    if (request.kind === 'fealty-transfer') validateFealtyTransfer15(next, request);
    if (request.kind === 'diplomatic-gold') validateDiplomaticGold15(next, request);
    if (request.kind === 'close') request.growth.forEach(authorize);
    const operation = regencyOperationForRequest15(next, scenario, bundle, request);
    const event = { id, seasonIndex: next.turn, operation: structuredClone(operation), ...(next.characterEditor ? {characterRevision:next.characterEditor.revisions.length} : {}) };
    z.encode(regencyState15Codec.shape.events.element, event);
    // The opening quote validates the journal again. Keep the exact verified
    // parent available until the first write, then isolate the entire batch.
    if (parent && data === parent) {
      data = { ...parent, events: parent.events.slice(), state: forkProjection15(parent.state) };
      next.regency15 = data;
    }
    const eventCount = data.events.length;
    data.events.push(event);
    data.state = replay(data, undefined, { eventCount, projection: data.state }, data.events.length, eventIds);
    for (const a of data.state.accounts) {
      const r = next.realms.find((r) => r.id === a.realmId)!;
      r.regency = a.rp;
      r.treasury = a.gold;
    }
  }
  if (parent && data !== parent) {
    // The writer only appended private, cloned operations. Publish one frozen
    // append for the whole batch, leaving no back-reference to the parent.
    data.events = appendFrozen(parent.events, data.events.slice(parent.events.length));
    freezeData(data);
    regencyParent15.set(data, parent);
  }
  try {
    validateRegencyState15(next, scenario);
  } finally {
    if (parent && data !== parent) regencyParent15.delete(data);
  }
  return next;
}
/** Shared wire materialization for the Court journal's semantic financial replay. */
export function regencyOperationForRequest15(
  state: Birthright15Campaign,
  scenario: Scenario,
  bundle: CharacterOverlays35,
  request: RegencyRequest15,
): RegencyOperation15 {
  let operation: RegencyOperation15;
  if (request.kind === 'open') {
    const quotes = regencyCollectionQuotes15(state, scenario, bundle).filter((q) =>
      ordinary(state, scenario, q.realmId),
    );
    if (quotes.some((q) => q.reason === 'duplicate-ruler-identity'))
      throw new Error('One ruler cannot collect as several independent people');
    operation = { kind: 'open', quotes, pledges: recordedPledges(state) };
  } else if (request.kind === 'sync-rulers')
    operation = { kind: 'sync-rulers', rulers: rulers(state, scenario) };
  else if (request.kind === 'reserve')
    operation = {
      ...request,
      reservation: {
        ...request.reservation,
        realmId: request.authorization.realmId,
        characterId: request.authorization.characterId,
        seasonIndex: state.turn,
        status: 'reserved',
      },
    };
  else if (request.kind === 'payroll') {
    if (
      request.coverageSeason !== undefined &&
      request.coverageSeason !== state.turn &&
      (!state.courtActions15?.state.politics ||
        !state.courtActions15.state.awaitingMaintenance ||
        request.coverageSeason !== state.turn + 1)
    )
      throw new Error('Future payroll requires the actual parked political/Maintenance handoff');
    const frozen = state.courtActions15?.state.maintenance?.boundaries.find(
      (m) => m.season === state.turn,
    );
    const forecast = frozen
      ? {
          realmId: request.authorization.realmId,
          lines: frozen.snapshot.lines.filter((l) => l.realmId === request.authorization.realmId),
        }
      : economicForecast15(state, scenario, request.authorization.realmId, { overlays: bundle });
    operation = { ...request, bills: payrollBills(state, scenario, forecast) };
  } else operation = request;
  return operation;
}

type PayrollBill15 = { unitId: string; amount: GoldUnits; regular: boolean; waived: GoldUnits };
function payrollBills(
  state: Birthright15Campaign,
  scenario: Scenario,
  forecast: {
    realmId: string;
    lines: readonly Pick<
      EconomicForecast15['lines'][number],
      'stream' | 'direction' | 'amount' | 'assetIds' | 'waiver'
    >[];
  },
): PayrollBill15[] {
  return forecast.lines
    .filter((l) => l.stream === 'military' && l.direction === 'expense' && l.amount !== null)
    .map((l) => {
      if (l.assetIds.length !== 1)
        throw new Error('Payroll requires one identified unit per obligation');
      const unitId = l.assetIds[0]!,
        army = state.armies.find(
          (a) => a.realmId === forecast.realmId && a.units.some((u) => u.id === unitId),
        );
      const unit = army?.units.find((u) => u.id === unitId),
        profile = scenario.units.find((p) => p.id === unit?.type);
      if (!unit || !profile) throw new Error('Payroll unit/profile ownership mismatch');
      return {
        unitId,
        amount: l.amount!,
        regular: profile.pc?.mercenary === false,
        waived: l.waiver,
      };
    });
}
function pricePayroll(bills: readonly PayrollBill15[], allocations: readonly PayrollSelection15[]) {
  if (
    new Set(bills.map((b) => b.unitId)).size !== bills.length ||
    new Set(allocations.map((a) => a.unitId)).size !== allocations.length
  )
    throw new Error('Duplicate payroll obligation');
  let rpGold = 0n,
    gold = 0n;
  if (bills.some((b) => b.waived > b.amount)) throw new Error('Malformed payroll waiver');
  for (const a of allocations) {
    const b = bills.find((b) => b.unitId === a.unitId);
    if (
      typeof a.rpGold !== 'bigint' ||
      typeof a.gold !== 'bigint' ||
      a.rpGold < 0n ||
      a.gold < 0n ||
      !b ||
      b.waived > b.amount ||
      a.rpGold + a.gold > b.amount - b.waived
    )
      throw new Error('Payroll allocation exceeds the actual payable obligation');
    if (a.rpGold > 0n && (!b.regular || b.waived > 0n))
      throw new Error('RP payroll excludes mercenary, unknown and waived obligations');
    rpGold += a.rpGold;
    gold += a.gold;
  }
  return {
    rpGold: gb(rpGold),
    goldCost: gb(gold),
    rpCost: rp((5n * rpGold + GOLD_UNITS_PER_GB - 1n) / GOLD_UNITS_PER_GB),
  };
}
export function regencyPayrollQuote15(
  state: Birthright15Campaign,
  scenario: Scenario,
  forecast: Pick<EconomicForecast15, 'realmId' | 'turn'> & {
    lines: readonly Pick<
      EconomicForecast15['lines'][number],
      'stream' | 'direction' | 'amount' | 'assetIds' | 'waiver'
    >[];
  },
  allocations: readonly PayrollSelection15[] = [],
) {
  require15(state, scenario);
  if (forecast.realmId === undefined || forecast.turn !== state.turn)
    throw new Error('Payroll quote boundary mismatch');
  const bills = payrollBills(state, scenario, forecast),
    priced = pricePayroll(bills, allocations),
    resources = regencyResources15(state, forecast.realmId);
  const paid = state.regency15?.state.receipts.find(
    (r) =>
      r.realmId === forecast.realmId &&
      (r.coverageSeason ?? r.seasonIndex) === state.turn &&
      r.kind === 'payroll',
  );
  const regular = gb(sum(bills.filter((b) => b.regular).map((b) => b.amount - b.waived))),
    covered = gb(sum(paid?.payroll.map((a) => a.rpGold) ?? [])),
    paidGold = paid?.goldDebit ?? gb(0n);
  // Historical payment is conserved after casualties; only surviving obligations need coverage.
  const remainingRegular =
    regular -
    sum(
      (paid?.payroll ?? [])
        .filter((a) => bills.find((b) => b.unitId === a.unitId)?.regular)
        .map((a) => a.rpGold + a.gold),
    );
  const currentCoveredPayroll = gb(
    sum(
      bills.map((b) => {
        const allocation = paid?.payroll.find((a) => a.unitId === b.unitId),
          covered = (allocation?.gold ?? 0n) + (allocation?.rpGold ?? 0n),
          payable = b.amount - b.waived;
        return covered < payable ? covered : payable;
      }),
    ),
  );
  return {
    status: 'quote-only' as const,
    bills,
    regularPayable: regular,
    maximumAllRegularRPCost: rp((5n * regular + 119n) / 120n),
    selected: priced,
    alreadyAllocated: !!paid,
    paidByRP: covered,
    paidByGold: paidGold,
    currentCoveredPayroll,
    actualRPSpent: paid?.rpDebit ?? rp(0n),
    remainingRegularPayroll: gb(remainingRegular > 0n ? remainingRegular : 0n),
    fundedNow:
      !paid &&
      priced.rpCost <= resources.availableForNewObligations &&
      priced.goldCost <= resources.goldAvailable,
    projectedRPAfterSelectedAllocation: paid
      ? resources.available
      : priced.rpCost <= resources.available
        ? rp(resources.available - priced.rpCost)
        : null,
    createsSpendableGB: false as const,
  };
}
/** Reservation arithmetic only: no spell qualification, fee financing or casting opportunity is supplied. */
export function alchemyResourceQuote15(
  state: Birthright15Campaign,
  realmId: string,
  amount: RegencyPoints,
) {
  rp(amount);
  if (amount === 0n) throw new Error('Alchemy quantity must be positive');
  const free = regencyResources15(state, realmId),
    fee = goldFromGB(1n);
  return {
    rpCost: amount,
    fee,
    grossOutput: gb(amount * GOLD_UNITS_PER_GB),
    netGoldChange: gb(amount * GOLD_UNITS_PER_GB - fee),
    reservable: amount <= free.availableForNewObligations && fee <= free.goldAvailable,
    executionActive: false as const,
    required: [
      'known Alchemy entitlement',
      'eligible actual caster',
      'legal Source/ley access',
      'casting opportunity',
      'funded separate fee before output',
    ],
  };
}
/** RP companion data, kept separate from cash production and economic handler qualifications. */
export function regencyForecast15(
  state: Birthright15Campaign,
  scenario: Scenario,
  quote: CollectionQuote15,
) {
  const resources = regencyResources15(state, quote.realmId),
    p = state.regency15?.state;
  const actual = p?.receipts.find(
    (r) =>
      r.realmId === quote.realmId &&
      r.seasonIndex === state.turn &&
      ['collection', 'withheld'].includes(r.kind),
  );
  const pending = actual ? rp(0n) : quote.collectibleRP;
  const incoming = rp(
    sum(
      p?.receipts
        .filter(
          (r) =>
            r.kind === 'transfer' &&
            r.targetRealmId === quote.realmId &&
            r.seasonIndex === state.turn,
        )
        .map((r) => r.rpDebit) ?? [],
    ),
  );
  const receipts =
    p?.receipts.filter((r) => r.realmId === quote.realmId && r.seasonIndex === state.turn) ?? [];
  const projected = pending === null ? null : rp(resources.available + pending);
  return {
    quote,
    resources,
    actualReceipt: actual ?? null,
    forecastNewRP: pending,
    projectedUncommittedRP: projected,
    projectedAvailableAfterKnownObligations:
      projected === null
        ? null
        : rp(
            projected > resources.unreservedKnownPledges
              ? projected - resources.unreservedKnownPledges
              : 0n,
          ),
    knownPledges: p?.boundary
      ? knownPledgeStatus(p).filter((x) => x.realmId === quote.realmId)
      : recordedPledges(state).filter((x) => x.realmId === quote.realmId),
    receivedTransfers: incoming,
    spent: rp(sum(receipts.filter((r) => r.kind === 'spend').map((r) => r.rpDebit))),
    sacrificeGain: rp(sum(receipts.filter((r) => r.kind === 'sacrifice').map((r) => r.rpCredit))),
    growthSpent: rp(sum(receipts.filter((r) => r.kind === 'growth').map((r) => r.rpDebit))),
    payrollSpent: rp(sum(receipts.filter((r) => r.kind === 'payroll').map((r) => r.rpDebit))),
    growth: growth(
      p ?? initialProjection(initialRegencyData(state, scenario)),
      quote.realmId,
      state.turn,
    ),
    executionScope: 'explicit-regency-only' as const,
  };
}
