import { rulerHasItem15 } from './strategic-items15';
import { stackSize, syncStackCharacters } from './army-stacks';
/** Resumable Maintenance transitions inside the existing Court and Regency journals. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import type { CharacterOverlays35 } from './character-sheets';
import { characterActor35 } from './character-sheets';
import {
  matureOccupations,
  resolveSieges,
  refreshOccupations,
  expireWarDeclarations,
} from './warfare';
import { militaryPaid15 } from './military-payment15';
import { assetPaymentRealms15 } from './fealty';
import type { CourtRequest15 } from './court-actions-state15';
import { applyCourtAction15 } from './court-actions15';
import { actionOrdinal15, legalCourtSeat15, courtCostProjection15 } from './court-actions-state15';
import { fortLevel } from './domains';
import {
  economicForecasts15,
  administrateQuotes15,
  type EligibleInfrastructureCost15,
} from './economy15';
import {
  regencyCollectionQuotes15,
  regencyResources15,
  regencyPledgeCapacity15,
  bloodlineGrowthQuote15,
  type RegencyRequest15,
} from './regency15';
import { goldUnits as gb, goldFromGB, regencyPoints as rp } from './quantities';
import { rulingRegent } from './regents';
import { randomInt } from './random';
import { compareIds } from './order';
import {
  politicalSettlementPreview15,
  politicalLoyaltyHandoff15,
  fundedUnits15,
  duePillage15,
} from './politics15';
import { commerceEntitlements15, collectionEffectHandoff15 } from './trade-magic15';
import {
  maintenanceCash15,
  type Maintenance15,
  type MaintenancePlan15,
  type MaintenanceLine15,
} from './maintenance-state15';
import type { RegencyAuthorization15 } from './regency-state15';
type Boundary = Maintenance15['boundaries'][number];
type Financial = (id: string, request: RegencyRequest15) => void;
const min = (a: bigint, b: bigint) => (a < b ? a : b);
const positive = (a: bigint) => (a > 0n ? a : 0n);
const due = (l: MaintenanceLine15) => positive((l.amount ?? 0n) - l.waiver - l.paid - l.reduction);
/** Lines with Administrate reductions; `realmId` limits the copy to one account (same values). */
const fundingLines = (m: Boundary, realmId?: string) => {
  const reductions = new Map<string, bigint>();
  for (const a of m.administrate)
    for (const x of a.allocations) reductions.set(x.key, (reductions.get(x.key) ?? 0n) + x.reduction);
  return m.snapshot.lines
    .filter((l) => realmId === undefined || l.realmId === realmId)
    .map((l) => ({ ...l, reduction: gb(reductions.get(l.key) ?? 0n) }));
};
function courtCapacity(s: State, realmId: string, palaces: MaintenancePlan15['palaceLevels']) {
  const c = s.courtActions15!.state.courts.find((c) => c.realmId === realmId)!;
  if (c.seat === null) return c.grandfather ? 1 : 0;
  if (!legalCourtSeat15(s, realmId, c.seat)) return 0;
  return (
    s.provinces.find((p) => p.id === c.seat)!.level +
    s
      .courtActions15!.state.palaces.filter((p) => p.realmId === realmId && p.provinceId === c.seat)
      .reduce((n, p) => n + (palaces.find((a) => a.id === p.id)?.level ?? 0), 0)
  );
}
function endOccupation(p: State['provinces'][number]) {
  p.occupiedBy = null;
  p.contested = false;
  p.militaryContested = false;
  delete p.investitureReadyTurn;
  delete p.occupationSinceTurn;
  delete p.occupationInterruptedTurn;
}
export const maintenanceBoundary15 = (s: State) =>
  s.courtActions15?.state.maintenance?.boundaries.at(-1) ?? null;
function unpaidLines(
  s: State,
  m: Boundary,
  p: MaintenancePlan15,
  transfers = maintenanceCash15(m).transfers,
) {
  return fundingLines(m, p.authorization.realmId)
    .filter((l) => l.direction === 'expense')
    .flatMap((line) => {
      const covered =
        line.paid +
        (line.stream === 'contract-transfer'
          ? (transfers.find((t) => t.id === `transfer-${m.season}-${line.assetIds[0]}`)?.amount ??
            0n)
          : 0n) +
        (p.funding.find((f) => f.key === line.key)?.amount ?? 0n) +
        (p.payroll.find((f) => f.unitId === line.assetIds[0])?.gold ?? 0n) +
        (p.payroll.find((f) => f.unitId === line.assetIds[0])?.rpGold ?? 0n);
      const amount = gb(positive((line.amount ?? 0n) - line.waiver - covered - line.reduction));
      const unsupportedFort =
        line.stream === 'fort' &&
        s.fortifications?.some(
          (f) => f.id === line.assetIds[0] && f.level > 0 && f.supported === false,
        );
      return amount || unsupportedFort ? [{ line, amount }] : [];
    });
}
/** Read-only decision view; recommendations never consume RNG or commit funds. */
export function maintenanceFunding15(s: State, sc: Scenario) {
  const m = maintenanceBoundary15(s);
  if (!m || m.stage !== 'funding') throw Error('Maintenance funding stage required');
  const transfers = maintenanceCash15(m).transfers;
  return {
    boundaryId: m.id,
    lines: fundingLines(m),
    administrate: structuredClone(m.administrate),
    decisions: m.policies.map((p) => {
      const recommendation = maintenanceRecommendation15(s, sc, p.realmId);
      const accepted = m.plans.find((a) => a.authorization.realmId === p.realmId) ?? null;
      return {
        realmId: p.realmId,
        mode: p.mode,
        accepted: structuredClone(accepted),
        recommendation,
        defaults: planDefaults(s, sc, unpaidLines(s, m, accepted ?? recommendation, transfers)),
        resources: regencyResources15(s, p.realmId),
      };
    }),
  };
}
/** Same default preview for edited UI allocations; no payment, RNG or alternate consequence rules. */
export function maintenancePlanDefaults15(s: State, sc: Scenario, plan: MaintenancePlan15) {
  const m = maintenanceBoundary15(s);
  if (!m || m.stage !== 'funding') throw Error('Maintenance funding stage required');
  return planDefaults(s, sc, unpaidLines(s, m, plan));
}
function planDefaults(s: State, sc: Scenario, unpaid: ReturnType<typeof unpaidLines>) {
  return unpaid.map(({ line, amount }) => ({
    key: line.key,
    kind: line.stream,
    assetIds: [...line.assetIds],
    amount,
    consequence:
      line.stream === 'military'
        ? sc.units.find(
            (u) =>
              u.id ===
              s.armies.flatMap((a) => a.units).find((u) => u.id === line.assetIds[0])?.type,
          )?.pc?.mercenary
          ? 'mercenary-defection'
          : 'unit-lost'
        : line.stream === 'fort'
          ? 'fort-loses-one-level'
          : line.stream === 'occupation'
            ? 'occupation-ends'
            : line.stream === 'court'
              ? 'court-reduced'
              : line.stream === 'infrastructure'
                ? 'palace-support-reduced'
                : 'unfunded-obligation',
  }));
}
function authorization(
  s: State,
  sc: Scenario,
  m: Boundary,
  realmId: string,
): RegencyAuthorization15 {
  const p = m.policies.find((p) => p.realmId === realmId)!;
  return {
    realmId,
    characterId: rulingRegent(sc, realmId, s)!.id,
    mode: p.mode,
    kind: ({ basic: 'selected-policy', advanced: 'confirmation', expert: 'order' } as const)[
      p.mode
    ],
    reference: p.reference,
  };
}
function regular(s: State, sc: Scenario, id: string) {
  for (const army of s.armies) {
    const unit = army.units.find((u) => u.id === id);
    if (unit) return sc.units.find((p) => p.id === unit.type)?.pc?.mercenary === false;
  }
  return false;
}
function priorPaid(s: State, l: MaintenanceLine15) {
  if (l.stream === 'military') {
    if (
      s.courtActions15?.warfareOpening &&
      s.courtActions15.events.length >= s.courtActions15.warfareOpening.atEventIndex
    )
      return militaryPaid15(s, l.realmId, l.assetIds[0]!);
    const army = s.armies.find((a) => a.units.some((u) => u.id === l.assetIds[0]));
    const payers = assetPaymentRealms15(s, l.realmId, l.assetIds[0]!);
    for (const payer of assetPaymentRealms15(s, l.realmId, army?.id ?? l.assetIds[0]!))
      payers.add(payer);
    return s
      .regency15!.state.receipts.filter(
        (r) =>
          r.kind === 'payroll' &&
          (r.coverageSeason ?? r.seasonIndex) === s.turn &&
          payers.has(r.realmId),
      )
      .flatMap((r) => r.payroll)
      .filter((p) => p.unitId === l.assetIds[0])
      .reduce((n, p) => n + p.gold + p.rpGold, 0n);
  }
  const p = s.courtActions15!.state;
  if (
    l.stream === 'fort' &&
    p.politics!.fortFunding.some(
      (f) => f.fortId === l.assetIds[0] && f.realmId === l.realmId && f.season === s.turn,
    )
  )
    return goldFromGB(1n);
  if (
    l.stream === 'occupation' &&
    p.politics!.occupationFunding.some(
      (f) => f.provinceId === l.assetIds[0] && f.realmId === l.realmId && f.season === s.turn,
    )
  )
    return goldFromGB(1n);
  if (l.stream !== 'court' && l.stream !== 'infrastructure') return 0n;
  const events = s.courtActions15!.events.filter(
    (e) =>
      e.seasonIndex === s.turn &&
      ((l.stream === 'court' &&
        e.request.kind === 'fund-court' &&
        e.request.authorization.realmId === l.realmId) ||
        (l.stream === 'infrastructure' &&
          e.request.kind === 'fund-palace' &&
          e.request.palaceId === l.assetIds[0])),
  );
  return events.reduce(
    (n, e) =>
      n +
      s
        .regency15!.state.receipts.filter(
          (r) => r.kind === 'spend' && r.reservationId?.startsWith(`inc5-${e.id}-`),
        )
        .reduce((n, r) => n + r.goldDebit, 0n),
    0n,
  );
}
function snapshot(s: State, sc: Scenario, b: CharacterOverlays35): Boundary['snapshot'] {
  const forecasts = economicForecasts15(s, sc, { overlays: b }).filter(
      (f) => f.accounting === 'ordinary',
    ),
    eligible = new Set(forecasts.map((f) => f.realmId));
  // The RP companion was computed by regencyCollectionQuotes15 from this
  // same state in the same realm-ID order. A frozen boundary takes precedence.
  const quotes = s.regency15!.state.boundary?.quotes ??
    (forecasts.length && forecasts.every(f => f.regency)
      ? forecasts.map(f => f.regency!.quote)
      : regencyCollectionQuotes15(s, sc, b).filter((q) => eligible.has(q.realmId)));
  const politics =
    s.courtActions15!.state.politics!.collections.find((c) => c.season === s.turn) ??
    politicalSettlementPreview15(s, sc, b);
  const commerce = s.courtActions15!.state.commerce!.collections.find(
    (c) => c.seasonIndex === s.turn,
  ) ?? {
    boundaryId: `commerce-${s.turn}`,
    seasonIndex: s.turn,
    entries: commerceEntitlements15(s, sc, b).entries.filter((e) => eligible.has(e.realmId)),
    status: 'pending-unified-settlement' as const,
  };
  const lines = forecasts.flatMap((f) =>
    f.lines.map((l) => ({
      key: l.key,
      realmId: l.realmId,
      stream: l.stream,
      direction: l.direction,
      assetIds: l.assetIds,
      sourceIds: l.sourceIds,
      amount: l.amount,
      waiver: l.waiver,
      paid: gb(0n),
      reduction: gb(0n),
      status: l.status,
      counterparty: l.counterparty,
    })),
  );
  for (const l of lines)
    if (l.direction === 'expense')
      l.paid = gb(min(priorPaid(s, l), positive((l.amount ?? 0n) - l.waiver)));
  // Frozen commerce is authoritative if a rights handoff was already recorded. Do not add it twice.
  for (let i = lines.length - 1; i >= 0; i--)
    if (
      lines[i]!.direction === 'income' &&
      ['trade-contract', 'virtual-guild'].includes(lines[i]!.stream)
    )
      lines.splice(i, 1);
  for (const e of commerce.entries)
    lines.push({
      key: `commerce-${s.turn}-${e.key}`,
      realmId: e.realmId,
      stream: e.stream,
      direction: 'income',
      assetIds: e.sourceIds,
      sourceIds: e.sourceIds,
      amount: e.amount,
      waiver: gb(0n),
      paid: gb(0n),
      reduction: gb(0n),
      status: 'priced',
      counterparty: null,
    });
  // CD coffer: once on positive Treasury at the seasonal boundary, before ordinary collection.
  // Frozen as an ordinary income line, so continuation cannot compound it or use forecast income.
  if (!(s.courtActions15!.opening.maintenanceFirst && s.turn === s.courtActions15!.opening.seasonIndex))
    for (const account of forecasts) {
      const realm = s.realms.find((r) => r.id === account.realmId)!;
      if (rulerHasItem15(s,realm.id,115)) lines.push({
        key: `coffer-${s.turn}-${realm.id}`, realmId: realm.id, stream: 'item-coffer', direction: 'income',
        assetIds: ['original-item-115'], sourceIds: ['original-item-115'],
        amount: gb(positive(realm.treasury) / 5n), waiver: gb(0n), paid: gb(0n), reduction: gb(0n),
        status: 'priced', counterparty: null,
      });
    }
  return {
    lines,
    rp: quotes,
    accounts: forecasts.map((f) => {
      const a = s.realms.find((r) => r.id === f.realmId)!;
      return {
        realmId: a.id,
        gold: a.treasury,
        rp: a.regency,
        freeGold: regencyResources15(s, a.id).goldAvailable,
      };
    }),
    courts: s
      .courtActions15!.state.courts.filter((c) => eligible.has(c.realmId))
      .map((c) => ({ realmId: c.realmId, level: c.level })),
    palaces: s
      .courtActions15!.state.palaces.filter((p) => eligible.has(p.realmId) && p.level > 0)
      .map((p) => ({ id: p.id, realmId: p.realmId, level: p.level })),
    politics: structuredClone(politics),
    commerce: structuredClone(commerce),
    diagnostics: forecasts.flatMap((f) =>
      f.diagnostics.map((d) => `${d.realmId}: ${d.code}: ${d.detail}`),
    ),
  };
}
/** A deterministic affordable policy, deliberately not personality AI. It never sacrifices bloodline. */
export function maintenanceRecommendation15(
  s: State,
  sc: Scenario,
  realmId: string,
): MaintenancePlan15 {
  const m = maintenanceBoundary15(s);
  if (!m || m.stage !== 'funding') throw Error('Maintenance funding stage required');
  const a = authorization(s, sc, m, realmId),
    policy = m.policies.find((p) => p.realmId === realmId)!;
  const lines = fundingLines(m, realmId).filter((l) => l.direction === 'expense');
  let gold: bigint = regencyResources15(s, realmId).goldAvailable,
    points: bigint = regencyResources15(s, realmId).availableForNewObligations;
  const plan: MaintenancePlan15 = {
    authorization: a,
    courtLevel: 0,
    palaceLevels: [],
    funding: [],
    payroll: [],
    growth: false,
    acceptDefaults: true,
  };
  const payrollRecorded = s.regency15!.state.receipts.some(
    (r) =>
      r.realmId === realmId &&
      r.kind === 'payroll' &&
      (r.coverageSeason ?? r.seasonIndex) === s.turn,
  );
  let rpGold = 0n;
  for (const l of lines
    .filter((l) => l.stream === 'military')
    .sort((a, b) => compareIds(a.key, b.key))) {
    const cost = due(l);
    if (!cost) continue;
    const oldGold = gold,
      oldRP = rpGold;
    let cash = 0n,
      rg = 0n;
    const useRP = () => {
      if (!payrollRecorded && regular(s, sc, l.assetIds[0]!)) {
        rg = min(cost - cash, positive((points * 120n) / 5n - rpGold));
        rpGold += rg;
      }
    };
    if (policy.payroll === 'rp-first') useRP();
    cash = min(cost - rg, gold);
    gold -= cash;
    if (policy.payroll === 'gold-first') useRP();
    if (cash + rg < cost) {
      gold = oldGold;
      rpGold = oldRP;
      continue;
    }
    if (payrollRecorded) {
      if (cash) plan.funding.push({ key: l.key, amount: gb(cash) });
    } else if (cash || rg)
      plan.payroll.push({ unitId: l.assetIds[0]!, gold: gb(cash), rpGold: gb(rg) });
  }
  points = rp(points - (rpGold * 5n + 119n) / 120n);
  for (const l of lines
    .filter((l) => !['military', 'court', 'infrastructure', 'contract-transfer'].includes(l.stream))
    .sort((a, b) => compareIds(a.key, b.key))) {
    const cost = due(l),
      amount = min(cost, gold);
    if (amount === cost && amount) {
      plan.funding.push({ key: l.key, amount: gb(amount) });
      gold -= amount;
    }
  }
  for (const p of m.snapshot.palaces.filter((p) => p.realmId === realmId)) {
    const l = lines.find((l) => l.stream === 'infrastructure' && l.assetIds.includes(p.id))!;
    const palace = s.courtActions15!.state.palaces.find((a) => a.id === p.id)!;
    const level = legalCourtSeat15(s, realmId, palace.provinceId)
      ? Number(min(BigInt(p.level), (gold + l.paid + l.reduction) / 60n))
      : 0;
    const cost = positive(BigInt(level) * 60n - l.paid - l.reduction);
    plan.palaceLevels.push({ id: p.id, level });
    if (cost) {
      plan.funding.push({ key: l.key, amount: gb(cost) });
      gold -= cost;
    }
  }
  const court = lines.find((l) => l.stream === 'court')!;
  plan.courtLevel = Math.min(
    courtCapacity(s, realmId, plan.palaceLevels),
    m.snapshot.courts.find((c) => c.realmId === realmId)!.level,
    Number(
      min(
        BigInt(m.snapshot.courts.find((c) => c.realmId === realmId)!.level),
        (gold + court.paid) / 120n,
      ),
    ),
  );
  const courtCost = positive(BigInt(plan.courtLevel) * 120n - court.paid);
  if (courtCost) plan.funding.push({ key: court.key, amount: gb(courtCost) });
  if (policy.growth) {
    const growth = bloodlineGrowthQuote15(s, sc, realmId);
    plan.growth = growth.eligible && points > growth.price;
  }
  return plan;
}
function checkPlan(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  m: Boundary,
  p: MaintenancePlan15,
) {
  const id = p.authorization.realmId,
    policy = m.policies.find((x) => x.realmId === id),
    a = authorization(s, sc, m, id);
  if (
    !policy ||
    p.authorization.mode !== policy.mode ||
    p.authorization.kind !== a.kind ||
    p.authorization.characterId !== a.characterId ||
    !p.authorization.reference.trim() ||
    !characterActor35(b, sc, s, id, p.authorization.characterId).eligible
  )
    throw Error('Explicit current ruler and selected management authorization required');
  if (!p.acceptDefaults) throw Error('Explicit acceptance of the listed default outcomes required');
  const lines = fundingLines(m, id).filter((l) => l.direction === 'expense'),
    court = lines.find((l) => l.stream === 'court')!;
  if (p.courtLevel > m.snapshot.courts.find((c) => c.realmId === id)!.level)
    throw Error('Maintenance cannot increase Court');
  if (
    new Set(p.funding.map((f) => f.key)).size !== p.funding.length ||
    new Set(p.payroll.map((f) => f.unitId)).size !== p.payroll.length ||
    new Set(p.palaceLevels.map((f) => f.id)).size !== p.palaceLevels.length
  )
    throw Error('Duplicate funding identity');
  const palaces = m.snapshot.palaces.filter((a) => a.realmId === id);
  if (p.palaceLevels.length !== palaces.length)
    throw Error('Explicit palace support levels required');
  for (const a of p.palaceLevels)
    if (!palaces.some((x) => x.id === a.id && a.level <= x.level))
      throw Error('Invalid palace support');
  if (p.courtLevel > courtCapacity(s, id, p.palaceLevels))
    throw Error('Court exceeds legal seat and funded palace capacity');
  for (const a of p.palaceLevels)
    if (
      a.level &&
      !legalCourtSeat15(
        s,
        id,
        s.courtActions15!.state.palaces.find((x) => x.id === a.id)!.provinceId,
      )
    )
      throw Error('Palace support requires a legal seat');
  const hasPayroll = s.regency15!.state.receipts.some(
    (r) =>
      r.realmId === id && r.kind === 'payroll' && (r.coverageSeason ?? r.seasonIndex) === s.turn,
  );
  if (hasPayroll && p.payroll.length) throw Error('Aggregate payroll was already recorded');
  let gold = 0n,
    rg = 0n;
  for (const f of p.funding) {
    const l = lines.find((l) => l.key === f.key);
    if (
      !l ||
      l.status !== 'priced' ||
      l.stream === 'contract-transfer' ||
      (l.stream === 'military' && !hasPayroll)
    )
      throw Error('Unknown or duplicate paid obligation');
    let cost = due(l);
    if (l.stream === 'court') cost = positive(BigInt(p.courtLevel) * 120n - l.paid);
    if (l.stream === 'infrastructure') {
      const pal = p.palaceLevels.find((a) => l.assetIds.includes(a.id));
      if (!pal) throw Error('Unsupported infrastructure payment');
      cost = positive(BigInt(pal.level) * 60n - l.paid - l.reduction);
    }
    if (f.amount !== cost)
      throw Error('Obligation must be fully funded at the selected legal level');
    gold += f.amount;
  }
  if (
    (p.funding.find((f) => f.key === court.key)?.amount ?? 0n) !==
    positive(BigInt(p.courtLevel) * 120n - court.paid)
  )
    throw Error('Court funding does not match selected level');
  for (const a of p.palaceLevels) {
    const l = lines.find((l) => l.assetIds.includes(a.id) && l.stream === 'infrastructure')!;
    if (
      (p.funding.find((f) => f.key === l.key)?.amount ?? 0n) !==
      positive(BigInt(a.level) * 60n - l.paid - l.reduction)
    )
      throw Error('Palace funding does not match support level');
  }
  for (const f of p.payroll) {
    const l = lines.find((l) => l.stream === 'military' && l.assetIds[0] === f.unitId);
    if (!l || f.gold + f.rpGold !== due(l) || (f.rpGold && !regular(s, sc, f.unitId)))
      throw Error('Invalid regular/mercenary payroll allocation');
    gold += f.gold;
    rg += f.rpGold;
  }
  const resources = regencyResources15(s, id);
  if (
    gold > resources.goldAvailable ||
    (rg * 5n + 119n) / 120n > resources.availableForNewObligations
  )
    throw Error('Unfunded Maintenance allocation');
  if (p.growth) {
    const g = bloodlineGrowthQuote15(s, sc, id);
    if (!g.eligible || resources.availableForNewObligations - (rg * 5n + 119n) / 120n <= g.price)
      throw Error('Growth must remain eligible after payroll');
  }
}
function pay(
  f: Financial,
  eventId: string,
  a: RegencyAuthorization15,
  index: number,
  gold: bigint,
  points = 0n,
  purpose: 'obligation' | 'pledge' = 'obligation',
  obligation?: string,
  target: string | null = null,
) {
  const id = `inc5-${eventId}-${index}`;
  f(`${id}-reserve`, {
    kind: 'reserve',
    authorization: a,
    reservation: {
      id,
      obligationId: obligation ?? id,
      purpose,
      rp: rp(points),
      gold: gb(gold),
      targetRealmId: target,
    },
  });
  f(`${id}-commit`, { kind: 'commit', authorization: a, reservationId: id });
  f(
    `${id}-pay`,
    target
      ? { kind: 'transfer', authorization: a, reservationId: id, targetRealmId: target }
      : { kind: 'pay', authorization: a, reservationId: id },
  );
}
/** Returns true only for a Maintenance request. Caller owns the sole journal and final resume. */
export function reduceMaintenance15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  eventId: string,
  r: CourtRequest15,
  f: Financial,
): boolean {
  if (!r.kind.startsWith('maintenance-')) return false;
  const cp = s.courtActions15!.state;
  const opening = s.courtActions15!.opening;
  const initial =
    opening.maintenanceFirst &&
    s.turn === opening.seasonIndex &&
    !cp.endedSlots.length &&
    s.domainTurn?.round === 1 &&
    s.domainTurn.cursor === 0;
  if (
    (!cp.awaitingMaintenance && !initial) ||
    (s.domainTurn?.round !== 3 && !initial) ||
    s.turn !== cp.seasonIndex ||
    cp.orders.some((o) => ['reserved', 'committed'].includes(o.status))
  )
    throw Error('Genuine completed round-three Maintenance checkpoint required');
  if (r.kind === 'maintenance-begin') {
    if (
      !cp.commerce ||
      !cp.politics ||
      (s.regency15!.state.boundary && s.regency15!.state.boundary.seasonIndex !== s.turn) ||
      s.regency15!.state.lastClosedSeason === s.turn ||
      maintenanceBoundary15(s)?.season === s.turn
    )
      throw Error('One unified new boundary with commerce and politics required');
    if (
      s.seasonFlow &&
      s.seasonFlow.phase !== 'actions' &&
      !(opening.maintenanceFirst && s.seasonFlow.phase === 'council')
    )
      throw Error('Council or existing Maintenance cannot be bypassed');
    const snap = snapshot(s, sc, b),
      ids = snap.accounts.map((a) => a.realmId).sort(compareIds);
    if (
      r.policies.length !== ids.length ||
      new Set(r.policies.map((p) => p.realmId)).size !== ids.length ||
      r.policies.some((p) => !ids.includes(p.realmId))
    )
      throw Error('Explicit standing policy for every ordinary domain required');
    cp.maintenance ??= { boundaries: [] };
    cp.awaitingMaintenance = true;
    cp.maintenance.boundaries.push({
      id: `maintenance-${s.turn}`,
      season: s.turn,
      stage: 'frozen',
      policies: structuredClone(r.policies),
      snapshot: snap,
      administrate: [],
      plans: [],
      defaults: [],
      delivered: [],
      closing: [],
    });
    if (!cp.politics.collections.some((c) => c.season === s.turn))
      cp.politics.collections.push(structuredClone(snap.politics));
    // Staged pillage is frozen with this collection: its loot replaced the province receipt above.
    for (const x of cp.military?.pillages ?? [])
      if (x.collectionSeason === s.turn && x.status === 'staged') {
        const due = duePillage15(s, x.provinceId, sc);
        if (due?.pillage.id === x.id) {
          x.status = 'collected';
          x.units = due.units;
          x.loot = due.loot;
        } else x.status = 'lapsed';
      }
    if (!cp.commerce.collections.some((c) => c.seasonIndex === s.turn))
      cp.commerce.collections.push(structuredClone(snap.commerce));
    s.seasonFlow = {
      phase: 'maintenance',
      transitionId: `turn-${s.turn}`,
      maintenance: { stage: 'choices' },
    };
    if (!s.regency15!.state.boundary) f(`inc5-${eventId}`, { kind: 'open' });
    return true;
  }
  const m = maintenanceBoundary15(s);
  if (!m || m.season !== s.turn) throw Error('Maintenance boundary is missing');
  if (r.kind === 'maintenance-collect') {
    if (m.stage !== 'frozen') throw Error('Ordinary collection already delivered');
    f(`inc5-${eventId}`, maintenanceCash15(m));
    for (const q of m.snapshot.rp)
      if (
        !s.regency15!.state.receipts.some(
          (r) =>
            r.seasonIndex === s.turn &&
            r.realmId === q.realmId &&
            ['collection', 'withheld'].includes(r.kind),
        )
      )
        f(
          `inc5-${eventId}-rp-${q.realmId}`,
          q.collectibleRP === null
            ? { kind: 'withhold', realmId: q.realmId, reason: 'unknown-frozen-qualification' }
            : { kind: 'collect', realmId: q.realmId },
        );
    m.stage = 'collected';
    s.seasonFlow!.maintenance!.stage = 'collected';
    return true;
  }
  if (r.kind === 'maintenance-prepare') {
    if (m.stage !== 'collected')
      throw Error('Actual collection before one Administrate/transfer pass required');
    let index = 0;
    const pledges = s.regency15!.state.boundary!.pledges.map((pledge) => {
      const paid = s
        .regency15!.state.receipts.filter(
          (x) =>
            x.kind === 'transfer' &&
            x.seasonIndex === s.turn &&
            x.obligationId === pledge.obligationId &&
            x.realmId === pledge.realmId,
        )
        .reduce((n, x) => n + x.rpDebit, 0n);
      const held = s.regency15!.state.reservations.filter(
        (x) =>
          x.realmId === pledge.realmId &&
          x.obligationId === pledge.obligationId &&
          x.targetRealmId === pledge.targetRealmId &&
          ['reserved', 'committed'].includes(x.status),
      );
      return {
        ...pledge,
        paid,
        held,
        unreserved: positive(pledge.amount - paid - held.reduce((n, x) => n + x.rp, 0n)),
      };
    });
    const allocated = new Map<string, bigint>();
    for (const pledge of pledges) {
      const { paid, held } = pledge;
      if (!m.policies.some((p) => p.realmId === pledge.realmId)) continue;
      let scheduled = paid;
      for (const reservation of held) {
        // An action can have booked a valid treaty pledge before the checkpoint.  Honour that
        // exact reservation; Maintenance must never reserve the obligation a second time.
        if (reservation.rp > regencyPledgeCapacity15(s, pledge.realmId, reservation.id)) continue;
        const actor = {
          ...authorization(s, sc, m, pledge.realmId),
          characterId: reservation.characterId,
        };
        if (reservation.status === 'reserved')
          f(`inc5-${eventId}-pledge-${index++}-commit`, {
            kind: 'commit',
            authorization: actor,
            reservationId: reservation.id,
          });
        f(`inc5-${eventId}-pledge-${index++}-transfer`, {
          kind: 'transfer',
          authorization: actor,
          reservationId: reservation.id,
          targetRealmId: pledge.targetRealmId,
        });
        scheduled += reservation.rp;
      }
      const remaining = positive(pledge.amount - scheduled);
      // A partial pre-booking cannot be supplemented: the financial journal deliberately
      // permits only one active reservation per obligation.  Record the exact shortfall.
      const prior = allocated.get(pledge.realmId) ?? 0n;
      const otherPromises = pledges
        .filter((x) => x.realmId === pledge.realmId && x.obligationId !== pledge.obligationId)
        .reduce((n, x) => n + x.unreserved, 0n);
      const amount =
        held.length || paid > 0n
          ? 0n
          : min(
              remaining,
              min(
                positive(regencyPledgeCapacity15(s, pledge.realmId) - prior),
                positive(regencyResources15(s, pledge.realmId).available - prior - otherPromises),
              ),
            );
      if (amount > 0n) {
        pay(
          f,
          eventId,
          authorization(s, sc, m, pledge.realmId),
          index++,
          0n,
          amount,
          'pledge',
          pledge.obligationId,
          pledge.targetRealmId,
        );
        scheduled += amount;
        allocated.set(pledge.realmId, prior + amount);
        pledge.unreserved = positive(pledge.unreserved - amount);
      }
      if (scheduled < pledge.amount)
        m.defaults.push({
          realmId: pledge.realmId,
          key: pledge.obligationId,
          kind: 'unfunded-rp-pledge',
          amount: gb(0n),
          rp: rp(pledge.amount - scheduled),
        });
    }
    const infrastructure = courtCostProjection15(s).infrastructure;
    const requests = m.snapshot.accounts.map((a) => {
      const nomination = cp.nominations.find(
        (n) => n.realmId === a.realmId && n.seasonIndex === s.turn,
      );
      const costs: EligibleInfrastructureCost15[] = m.snapshot.lines
        .filter(
          (l) =>
            l.realmId === a.realmId &&
            l.direction === 'expense' &&
            l.status === 'priced' &&
            (l.stream === 'fort' ||
              (l.stream === 'infrastructure' &&
                cp.palaces.some(
                  (p) =>
                    l.assetIds.includes(p.id) && p.fundedSeason === s.turn && p.fundedLevel > 0,
                ))),
        )
        .map((l) => {
          const eligible =
            l.stream === 'fort'
              ? due(l)
              : min(
                  due(l),
                  positive(
                    (infrastructure.find((p) => l.assetIds.includes(p.id))?.administrateBase ??
                      0n) - l.paid,
                  ),
                );
          return {
            key: l.key,
            amount: gb(eligible),
            kind: l.stream === 'fort' ? 'fort' : 'palace',
          };
        });
      return {
        realmId: a.realmId,
        costs,
        nomination: nomination
          ? { characterId: nomination.characterId, die: undefined as number | undefined }
          : undefined,
      };
    });
    const eligibility = administrateQuotes15(s, sc, b, requests);
    for (const [i, q] of eligibility.entries())
      if (q.eligible) requests[i]!.nomination!.die = randomInt(s, 1, 20);
    const results = eligibility.some((q) => q.eligible)
      ? administrateQuotes15(s, sc, b, requests)
      : eligibility;
    for (const result of results) {
      // Snapshot is immutable. Discount allocations are separate execution records, applied only to unpaid obligations.
      m.administrate.push({
        realmId: result.realmId,
        characterId: result.characterId,
        die: result.die,
        modifier: result.modifier,
        dc: result.dcUnits,
        base: result.eligibleBase,
        saving: result.discount,
        reason: result.reason,
        allocations: result.allocations,
      });
    }
    m.stage = 'funding';
    return true;
  }
  if (r.kind === 'maintenance-decide') {
    if (
      m.stage !== 'funding' ||
      m.plans.some((p) => p.authorization.realmId === r.plan.authorization.realmId)
    )
      throw Error('One accepted plan per realm required');
    checkPlan(s, sc, b, m, r.plan);
    m.plans.push(structuredClone(r.plan));
    return true;
  }
  if (r.kind === 'maintenance-automatic') {
    if (m.stage !== 'funding') throw Error('Automatic policy requires the funding stage');
    const policies = m.policies.filter(
      (p) => p.mode === 'basic' && !m.plans.some((x) => x.authorization.realmId === p.realmId),
    );
    if (!policies.length) throw Error('No pending automatic decisions');
    for (const policy of policies) {
      const plan = maintenanceRecommendation15(s, sc, policy.realmId);
      checkPlan(s, sc, b, m, plan);
      m.plans.push(plan);
    }
    return true;
  }
  if (r.kind === 'maintenance-pay') {
    if (m.stage !== 'funding' || m.plans.length !== m.policies.length)
      throw Error('All Advanced/Expert decisions must be explicitly accepted before funding');
    let index = 0;
    for (const p of [...m.plans].sort((a, b) =>
      compareIds(a.authorization.realmId, b.authorization.realmId),
    )) {
      checkPlan(s, sc, b, m, p);
      if (p.payroll.length)
        f(`inc5-${eventId}-payroll-${p.authorization.realmId}`, {
          kind: 'payroll',
          authorization: p.authorization,
          allocations: p.payroll,
        });
      for (const x of p.funding) if (x.amount) pay(f, eventId, p.authorization, index++, x.amount);
    }
    m.stage = 'paid';
    return true;
  }
  if (r.kind === 'maintenance-reconcile') {
    if (m.stage !== 'paid') throw Error('Actual payments required before reconciliation');
    const mutinies: State['armies'] = [],
      monsters = s.realms.find((r) => r.behavior === 'monsters' && !r.eliminated),
      transfers = maintenanceCash15(m).transfers; // Snapshot-only: identical for every plan.
    for (const p of [...m.plans].sort((a, b) =>
      compareIds(a.authorization.realmId, b.authorization.realmId),
    )) {
      const realmId = p.authorization.realmId;
      for (const { line: l, amount } of unpaidLines(s, m, p, transfers)) {
        m.defaults.push({ realmId, key: l.key, kind: l.stream, amount });
        if (l.stream === 'military')
          for (const army of s.armies.filter((a) => a.realmId === realmId)) {
            const unit = army.units.find((u) => u.id === l.assetIds[0]);
            if (!unit) continue;
            army.units = army.units.filter((u) => u.id !== unit.id);
            if (sc.units.find((d) => d.id === unit.type)?.pc?.mercenary && monsters) {
              let band = mutinies.find(
                (a) => a.provinceId === army.provinceId && a.units.length < 15,
              );
              if (!band) {
                band = {
                  id: `army-${s.nextId++}`,
                  realmId: monsters.id,
                  provinceId: army.provinceId,
                  units: [],
                  moved: false,
                };
                mutinies.push(band);
              }
              band.units.push(unit);
            }
          }
        if (l.stream === 'fort') {
          const fort = s.fortifications?.find((f) => f.id === l.assetIds[0]);
          if (fort) fort.level = Math.max(0, fort.level - 1);
        }
        if (l.stream === 'occupation') {
          const prov = s.provinces.find((p) => p.id === l.assetIds[0]);
          if (prov) {
            endOccupation(prov);
          }
        }
      }
      const court = cp.courts.find((c) => c.realmId === realmId)!;
      const supportSeason = s.turn + (opening.maintenanceFirst ? 0 : 1);
      court.level = p.courtLevel;
      court.fundedThroughSeason = supportSeason;
      court.actionLevels.push({ ordinal: actionOrdinal15(supportSeason, 1), level: p.courtLevel });
      court.upkeepLevels.push({ seasonIndex: supportSeason, level: p.courtLevel });
      for (const a of p.palaceLevels) {
        const palace = cp.palaces.find((x) => x.id === a.id)!;
        palace.fundedSeason = supportSeason;
        palace.fundedLevel = a.level;
      }
    }
    s.armies = [...s.armies.filter((a) => stackSize(a)), ...mutinies];
    syncStackCharacters(s);
    if (s.fortifications) for (const p of s.provinces) p.fort = fortLevel(s, p);
    // A lost occupying force also ends control even if its separate one-GB fee was paid.
    for (const prov of s.provinces.filter((p) => p.occupiedBy))
      if (!fundedUnits15(s, sc, b, prov.occupiedBy!, prov.id).length) {
        endOccupation(prov);
      }
    for (const l of m.snapshot.politics.loyalty) {
      const p = s.provinces.find((p) => p.id === l.provinceId)!;
      const h = politicalLoyaltyHandoff15(l, p.loyalty, m.delivered);
      p.loyalty = h.loyalty;
      m.delivered = h.deliveredKeys;
    }
    // CD §§115/117: after the collected loot, the province loses one level and one loyalty grade;
    // Law/Guild/Temple above the new level shrink to it. Sources and holding identities remain.
    for (const x of cp.military?.pillages ?? []) {
      if (x.collectionSeason !== s.turn || x.status !== 'collected') continue;
      const prov = s.provinces.find((p) => p.id === x.provinceId)!;
      x.levelBefore = prov.level;
      prov.level = Math.max(0, prov.level - 1);
      prov.loyalty = Math.max(0, prov.loyalty - 1);
      prov.pillagedTurn = s.turn;
      for (const type of ['law', 'guild', 'temple'] as const) {
        const holdings = s.holdings
          .filter((h) => h.provinceId === prov.id && h.type === type && !h.destroyed)
          .sort((a, b) => compareIds(a.id, b.id));
        let excess = holdings.reduce((n, h) => n + h.level, 0) - prov.level;
        for (const h of holdings.slice().reverse()) {
          const cut = Math.max(0, Math.min(h.level, excess));
          h.level -= cut;
          excess -= cut;
        }
      }
      x.status = 'applied';
      const entry = {
        code: 'province.pillaged',
        data: { province: prov.id, gold: Number(x.loot), units: x.units, level: prov.level },
      };
      s.log.push({ ...entry, turn: s.turn, realmId: x.realmId });
      cp.military!.reports.push({
        id: `pillage-${x.id}`,
        realmId: x.realmId,
        season: s.turn,
        kind: 'pillage-result',
        armyId: null,
        from: null,
        to: prov.id,
        gold: x.loot,
        entries: [entry],
      });
    }
    for (const e of m.snapshot.commerce.entries.filter((e) => e.effectId)) {
      const effect = s.effects.find((x) => x.id === e.effectId);
      if (!effect?.cast15) throw Error('Promised collection effect is missing');
      const handoff = collectionEffectHandoff15(
        effect.cast15,
        m.snapshot.commerce.boundaryId,
        m.delivered,
      );
      m.delivered = handoff.deliveredKeys;
      effect.cast15 = handoff.next;
      if (handoff.expireAfterReceipt) s.effects = s.effects.filter((x) => x.id !== effect.id);
    }
    f(`inc5-${eventId}`, {
      kind: 'close',
      growth: m.plans.filter((p) => p.growth).map((p) => p.authorization),
    });
    if (
      s.courtActions15?.fealtyOpening &&
      s.courtActions15.events.length >= s.courtActions15.fealtyOpening.atEventIndex
    )
      matureOccupations(s, sc);
    if (
      s.courtActions15?.warfareOpening &&
      s.courtActions15.events.length >= s.courtActions15.warfareOpening.atEventIndex
    ) {
      const beforeSiege = s.log.length;
      resolveSieges(
        s,
        sc,
        (provinceId, controller, level) =>
          fundedUnits15(s, sc, b, controller, provinceId).length >= level,
      );
      refreshOccupations(s, sc);
      matureOccupations(s, sc);
      const entries = s.log.slice(beforeSiege);
      if (entries.length) {
        cp.military ??= { funding: [], reports: [] };
        for (const realmId of [...new Set(entries.map((e) => e.realmId))]) {
          const own = entries.filter((e) => e.realmId === realmId);
          cp.military.reports.push({
            id: `siege-${eventId}-${realmId}`,
            realmId,
            season: s.turn,
            kind: 'siege-result',
            armyId: null,
            from: null,
            to: typeof own[0]?.data.province === 'string' ? own[0].data.province : null,
            gold: gb(0n),
            entries: own.map((e) => ({ code: e.code, data: e.data })),
          });
        }
      }
    }
    m.stage = 'reconciled';
    return true;
  }
  if (r.kind === 'maintenance-advance') {
    if (
      m.stage !== 'reconciled' ||
      s.regency15!.state.boundary ||
      s.regency15!.state.lastClosedSeason !== s.turn
    )
      throw Error('Closed financial reconciliation required before one season advance');
    m.closing = m.snapshot.accounts.map((a) => {
      const r = s.realms.find((r) => r.id === a.realmId)!;
      return { realmId: r.id, gold: r.treasury, rp: r.regency };
    });
    for (const a of m.snapshot.accounts) {
      const r = s.realms.find((r) => r.id === a.realmId)!,
        lines = m.snapshot.lines.filter((l) => l.realmId === a.realmId),
        plan = m.plans.find((p) => p.authorization.realmId === a.realmId)!,
        income = (streams: string[]) =>
          gb(
            lines
              .filter(
                (l) =>
                  l.direction === 'income' && streams.includes(l.stream) && l.status === 'priced',
              )
              .reduce((n, l) => n + (l.amount ?? 0n), 0n),
          ),
        cashPaid = (stream: string) =>
          gb(
            plan.funding
              .filter((f) => lines.some((l) => l.key === f.key && l.stream === stream))
              .reduce((n, f) => n + f.amount, 0n),
          ),
        military = gb(cashPaid('military') + plan.payroll.reduce((n, p) => n + p.gold, 0n)),
        maintenance = gb(plan.funding.reduce((n, f) => n + f.amount, 0n) - cashPaid('military'));
      s.reports.push({
        realmId: a.realmId,
        turn: s.turn,
        taxes: income(['province', 'port']),
        holdings: income(['law', 'guild', 'temple', 'virtual-guild']),
        trade: income(['trade']),
        maintenance,
        military,
        forts: cashPaid('fort'),
        court: cashPaid('court'),
        occupation: cashPaid('occupation'),
        regency: m.snapshot.rp.find((q) => q.realmId === a.realmId)?.collectibleRP ?? rp(0n),
        net: gb(r.treasury - a.gold),
        opening: a.gold,
        closing: r.treasury,
        unpaid: gb(
          m.defaults.filter((x) => x.realmId === a.realmId).reduce((n, x) => n + x.amount, 0n),
        ),
      });
    }
    m.stage = 'closed';
    if (!opening.maintenanceFirst) s.turn++;
    if (
      !opening.maintenanceFirst &&
      s.courtActions15?.warfareOpening &&
      s.courtActions15.events.length >= s.courtActions15.warfareOpening.atEventIndex
    )
      expireWarDeclarations(s);
    if (!opening.maintenanceFirst) for (const a of s.armies) a.moved = false;
    s.seasonFlow = { phase: 'actions', transitionId: `turn-${s.turn}` };
    return true;
  }
  throw Error('Unsupported Maintenance transition');
}
/** Drives only deterministic stages. Advanced/Expert return at funding until an explicit plan arrives. */
export function continueMaintenance15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  transactionId: string,
): State {
  let n = s;
  const step = (request: CourtRequest15) => {
    const id = `${transactionId}-${maintenanceBoundary15(n)!.season}-${request.kind}`;
    n = applyCourtAction15(n, sc, b, id, request);
  };
  for (let guard = 0; guard < 10; guard++) {
    const m = maintenanceBoundary15(n);
    if (!m) throw Error('Begin Maintenance at the real checkpoint first');
    if (m.stage === 'closed') return n;
    if (m.stage === 'frozen') step({ kind: 'maintenance-collect' });
    else if (m.stage === 'collected') step({ kind: 'maintenance-prepare' });
    else if (m.stage === 'funding') {
      if (
        m.policies.some(
          (p) => p.mode === 'basic' && !m.plans.some((x) => x.authorization.realmId === p.realmId),
        )
      )
        step({ kind: 'maintenance-automatic' });
      else if (m.plans.length < m.policies.length) return n;
      else step({ kind: 'maintenance-pay' });
    } else if (m.stage === 'paid') step({ kind: 'maintenance-reconcile' });
    else step({ kind: 'maintenance-advance' });
  }
  throw Error('Maintenance did not reach its bounded decision/action checkpoint');
}
