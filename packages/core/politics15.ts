/** Approved F02/F03 reducers on the existing Court order journal and RP accounts. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import type {
  CourtRequest15,
  DevelopmentOrder15,
  DevelopmentQuote15,
} from './court-actions-state15';
import { actionOrdinal15 } from './court-actions-state15';
import type {
  PoliticalProjection15,
  PoliticalReceipt15,
  PoliticalQuote15,
} from './politics-state15';
import type { RegencyAuthorization15 } from './regency-state15';
import type { RegencyRequest15 } from './regency15';
import { economicHoldingGroups15, holdingGroupKey15, holdingRevenue15 } from './economy15';
import { npcPayrollExempt } from './economy';
import { completedMonster15, militaryUpkeepGB15 } from './monster-units15';
import { holdingContact15 } from './holding-status15';
import {
  casting35,
  character35,
  characterActor35,
  skillRanks35,
  type CharacterOverlays35,
} from './character-sheets';
import { provinceController, taxableBy } from './domains';
import { randomInt } from './random';
import {
  goldUnits as money,
  goldFromGB,
  goldFromLegacyGB,
  regencyPoints as rp,
} from './quantities';
import { compareIds } from './order';
import { assetPaymentRealms15 } from './fealty';
import { militaryDue15 } from './military-payment15';
import { allied } from './warfare';

export type PoliticalOrder15 = Extract<
  DevelopmentOrder15,
  {
    kind:
      | 'tax-decree'
      | 'seizure'
      | 'contest'
      | 'restore-holding'
      | 'military-suppress'
      | 'military-destroy';
  }
>;
export const isPoliticalOrder15 = (o: DevelopmentOrder15): o is PoliticalOrder15 =>
  [
    'tax-decree',
    'seizure',
    'contest',
    'restore-holding',
    'military-suppress',
    'military-destroy',
  ].includes(o.kind);
export const politicsState15 = (s: State) => {
  const p = s.courtActions15?.state.politics;
  if (!p) throw Error('Explicit enable-politics required');
  return p;
};
export const initialPolitics15 = (): PoliticalProjection15 => ({
  version: 1,
  taxes: [],
  contested: [],
  claims: [],
  consequences: [],
  explicitLoyalty: [],
  fortLinks: [],
  fortFunding: [],
  occupationFunding: [],
  preparations: [],
  military: [],
  revokedFunding: [],
  collections: [],
});
const ordinal = (s: State) => actionOrdinal15(s.turn, s.domainTurn!.round);
const group = (s: State, hid: string) => {
  const h = s.holdings.find((h) => h.id === hid && !h.destroyed);
  if (!h) throw Error('Existing nondestroyed holding required');
  const g = economicHoldingGroups15(s.holdings).find(
    (g) => g.realmId === h.realmId && g.type === h.type && g.provinceId === h.provinceId,
  )!;
  const records = s.holdings.filter(
    (x) =>
      x.realmId === h.realmId && x.provinceId === h.provinceId && x.type === h.type && !x.destroyed,
  );
  return { h, g, records, level: records.reduce((n, h) => n + h.level, 0) };
};
const arcane = (s: State, sc: Scenario, b: CharacterOverlays35, a: RegencyAuthorization15) =>
  characterActor35(b, sc, s, a.realmId, a.characterId).eligible &&
  casting35(character35(b.characters!, a.characterId, s)).sourceRealmMagic;
const boundarySeason = (s: State) =>
  s.turn + (politicsState15(s).collections.some((c) => c.season === s.turn) ? 1 : 0);
/** CD §§115/117: pillage = Severe-equivalent taxation at min(occupying units, province level);
 * the 1.5 severe ceiling is n + floor(n/2) GB. It replaces that province's collection once. */
export function pillageLoot15(units: number, level: number) {
  const n = Math.max(0, Math.min(units, level));
  return { units: n, loot: goldFromGB(BigInt(n + Math.floor(n / 2))) };
}
/** A staged pillage due at this Maintenance whose occupying force and control still hold. */
export function duePillage15(s: State, provinceId: string, sc?: Scenario) {
  const p = s.provinces.find((p) => p.id === provinceId);
  const x = s.courtActions15?.state.military?.pillages?.find(
    (x) =>
      x.provinceId === provinceId &&
      x.collectionSeason === s.turn &&
      ['staged', 'collected'].includes(x.status),
  );
  if (!p || !x || !sc) return null;
  if (x.status === 'collected') return { pillage: x, units: x.units, loot: x.loot };
  if (p.occupiedBy !== x.realmId || p.contested || p.militaryContested || p.level <= 0) return null;
  const funded = fundedUnits15(s, sc, undefined, x.realmId, p.id).length;
  if (!funded) return null;
  return { pillage: x, ...pillageLoot15(funded, p.level) };
}
export function provinceTaxQuote15(s: State, provinceId: string, sc?: Scenario) {
  const p = s.provinces.find((p) => p.id === provinceId);
  if (!p) throw Error('Unknown province');
  const modifier =
    s.courtActions15?.state.politics?.taxes.find((t) => t.provinceId === p.id)?.modifier ?? 0;
  const unbounded = p.level + modifier,
    max = p.level + Math.floor(p.level / 2),
    bounded = Math.max(0, Math.min(max, unbounded));
  // CD §117 / ProvinceInfo: occupying one's own province keeps its taxation (1 GB is billed separately).
  const occupationStatus = !p.occupiedBy
    ? 'not-occupied'
    : p.occupiedBy === p.owner
      ? 'own-occupation'
      : !s.courtActions15?.state.politics?.occupationFunding.some(
          (f) => f.provinceId === p.id && f.realmId === p.occupiedBy && f.season === s.turn,
        )
      ? 'unfunded-upkeep'
      : !sc
        ? 'missing-funding-context'
        : fundedUnits15(s, sc, undefined, p.occupiedBy, p.id).length
          ? 'funded'
          : 'unfunded-force';
  const taxable =
    taxableBy(p, provinceController(p)) &&
    ['not-occupied', 'own-occupation', 'funded'].includes(occupationStatus);
  const pillage = taxable ? duePillage15(s, provinceId, sc) : null;
  return {
    provinceId,
    realmId: provinceController(p),
    modifier,
    amount: pillage ? pillage.loot : taxable ? goldFromGB(BigInt(bounded)) : money(0n),
    level: p.level,
    adjustedForChangedLevel: !pillage && bounded !== unbounded,
    occupationStatus,
    ...(pillage ? { pillage: { id: pillage.pillage.id, units: pillage.units } } : {}),
  };
}
export function fundedUnits15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35 | undefined,
  realmId: string,
  provinceId: string,
) {
  void b;
  if (
    s.courtActions15?.warfareOpening &&
    s.courtActions15.events.length >= s.courtActions15.warfareOpening.atEventIndex
  ) {
    const revoked = politicsState15(s).revokedFunding;
    return s.armies
      .filter((a) => a.realmId === realmId && a.provinceId === provinceId)
      .flatMap((a) => a.units)
      .filter(
        (u) =>
          u.strength > 0 &&
          !revoked.some((r) => r.unitId === u.id && r.season === s.turn) &&
          !!sc.units.find((p) => p.id === u.type)?.pc &&
          militaryDue15(s, sc, realmId, u.id) === 0n,
      )
      .map((u) => u.id)
      .sort(compareIds);
  }
  const p = politicsState15(s);
  return s.armies
    .filter((a) => a.realmId === realmId && a.provinceId === provinceId)
    .flatMap((a) => a.units.map((u) => ({ u, payers: assetPaymentRealms15(s, realmId, a.id) })))
    .filter(({ u, payers }) => {
      if (u.strength <= 0 || p.revokedFunding.some((r) => r.unitId === u.id && r.season === s.turn))
        return false;
      const bill = s.regency15!.events.some(
          (e) =>
            e.operation.kind === 'payroll' &&
            (e.operation.coverageSeason ?? e.seasonIndex) === s.turn &&
            payers.has(e.operation.authorization.realmId) &&
            e.operation.bills.some((x) => x.unitId === u.id),
        ),
        profile = sc.units.find((p) => p.id === u.type),
        paid = s
          .regency15!.state.receipts.filter(
            (r) =>
              r.kind === 'payroll' &&
              (r.coverageSeason ?? r.seasonIndex) === s.turn &&
              payers.has(r.realmId),
          )
          .flatMap((r) => r.payroll)
          .filter((x) => x.unitId === u.id)
          .reduce((n, x) => n + x.gold + x.rpGold, 0n);
      return (
        !!bill &&
        !!profile &&
        paid >= (!completedMonster15(u) && npcPayrollExempt(s, sc, realmId)
          ? 0n
          : goldFromLegacyGB(militaryUpkeepGB15(profile, u)))
      );
    })
    .map(({ u }) => u.id)
    .sort(compareIds);
}
export function institutionProtection15(s: State, holdingId: string) {
  const p = politicsState15(s),
    holding = s.holdings.find((h) => h.id === holdingId && !h.destroyed);
  if (!holding) throw Error('Existing nondestroyed holding required');
  // Performance: only linked groups need the full group scan (same key as the group builder).
  const key = holdingGroupKey15(holding);
  if (!p.fortLinks.some((l) => l.groupKey === key)) return { protected: false, fortId: null };
  const { g, h, level } = group(s, holdingId);
  const links = p.fortLinks.filter((l) => l.groupKey === g.key);
  for (const link of links) {
    const f = s.fortifications?.find((f) => f.id === link.fortId);
    if (
      f &&
      f.provinceId === h.provinceId &&
      f.level > 0 &&
      f.level >= level &&
      !f.breached15 &&
      f.supported !== false &&
      [h.realmId, f.realmId].every((id) => link.approvals.includes(id)) &&
      p.fortFunding.some((x) => x.fortId === f.id && x.realmId === f.realmId && x.season === s.turn)
    )
      return { protected: true, fortId: f.id };
  }
  return { protected: false, fortId: null };
}
export function politicalReceipts15(s: State, sc?: Scenario): PoliticalReceipt15[] {
  const receipts: PoliticalReceipt15[] = [];
  for (const p of s.provinces) {
    const q = provinceTaxQuote15(s, p.id, sc);
    if (q.amount > 0n)
      receipts.push({
        key: `province:${p.id}:${q.realmId}`,
        realmId: q.realmId,
        provinceId: p.id,
        type: 'province',
        assetIds: [p.id],
        level: p.level,
        amount: q.amount,
      });
  }
  for (const g of economicHoldingGroups15(s.holdings).filter(
    (g) => ['guild', 'temple'].includes(g.type) && g.activeLevel > 0n,
  )) {
    if (institutionProtection15(s, g.records.find((r) => r.activeLevel > 0)!.id).protected)
      continue;
    receipts.push({
      key: `holding:${g.key}`,
      realmId: g.realmId,
      provinceId: g.provinceId,
      type: g.type as 'guild' | 'temple',
      assetIds: g.records.map((r) => r.id),
      level: Number(g.activeLevel),
      amount: holdingRevenue15(g.type, g.activeLevel),
    });
  }
  return receipts.sort((a, b) => compareIds(a.key, b.key));
}
/** Exact proportional allocation; no floats, no negative receipts, stable largest remainders. */
export function allocatePoliticalTicks15(
  amount: bigint,
  rows: readonly { key: string; amount: bigint }[],
) {
  const total = rows.reduce((n, r) => n + r.amount, 0n);
  if (
    amount < 0n ||
    amount > total ||
    rows.some((r) => r.amount < 0n) ||
    new Set(rows.map((r) => r.key)).size !== rows.length
  )
    throw Error('Invalid conserved receipt allocation');
  if (!total) return rows.map((r) => ({ key: r.key, amount: money(0n) }));
  const shares = rows.map((r) => ({
    key: r.key,
    amount: (amount * r.amount) / total,
    remainder: (amount * r.amount) % total,
  }));
  let remainder = amount - shares.reduce((n, r) => n + r.amount, 0n);
  for (const r of [...shares].sort((a, b) =>
    a.remainder === b.remainder ? compareIds(a.key, b.key) : a.remainder > b.remainder ? -1 : 1,
  )) {
    if (remainder <= 0n) break;
    r.amount++;
    remainder--;
  }
  return shares.map((r) => ({ key: r.key, amount: money(r.amount) }));
}
function availableVictims(
  s: State,
  sc: Scenario,
  realmId: string,
  provinceId: string,
  selected: readonly string[],
) {
  if (new Set(selected).size !== selected.length) throw Error('Duplicate victim receipt');
  const p = politicsState15(s),
    season = boundarySeason(s),
    receipts = politicalReceipts15(s, sc);
  return [...selected].sort(compareIds).map((key) => {
    const r = receipts.find(
      (r) => r.key === key && r.realmId !== realmId && r.provinceId === provinceId,
    );
    if (!r)
      throw Error(
        'Real third-party eligible province/Guild/Temple receipt required; protected or inactive receipts excluded',
      );
    const reserved = p.claims
      .filter((c) => c.season === season)
      .flatMap((c) => c.reserved)
      .filter((d) => d.receiptId === key)
      .reduce((n, d) => n + d.amount, 0n);
    if (reserved >= r.amount) throw Error('Shared victim receipt pool is already committed');
    return { ...r, amount: money(r.amount - reserved) };
  });
}
function occupationCheck(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  realmId: string,
  provinceId: string,
  ids: readonly string[],
) {
  const p = s.provinces.find((p) => p.id === provinceId),
    pol = politicsState15(s);
  if (!p || p.occupiedBy !== realmId || p.contested || p.militaryContested)
    throw Error('Actual uninterrupted uncontested occupation required');
  const friendly = (other: string) =>
    other === realmId ||
    s.treaties.some(
      (t) =>
        ['pact', 'alliance', 'vassal'].includes(t.kind) &&
        [t.a, t.b].includes(realmId) &&
        [t.a, t.b].includes(other),
    );
  if (s.armies.some((a) => a.provinceId === p.id && !friendly(a.realmId) && a.units.length))
    throw Error('Enemy troops interrupt occupation');
  const funded = fundedUnits15(s, sc, b, realmId, p.id);
  if (
    s.fortifications?.some(
      (f) =>
        f.provinceId === p.id && f.level > funded.length && !f.breached15 && !friendly(f.realmId),
    )
  )
    throw Error('Unresolved hostile fort blocks suppression');
  if (
    p.owner !== realmId &&
    !pol.occupationFunding.some(
      (f) => f.realmId === realmId && f.provinceId === p.id && f.season === s.turn,
    )
  )
    throw Error('Separate foreign occupation upkeep is unfunded');
  if (!ids.length || new Set(ids).size !== ids.length || ids.some((id) => !funded.includes(id)))
    throw Error('Distinct actually stationed fully funded units required');
}
function fullRound(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  realmId: string,
  provinceId: string,
  ids: readonly string[],
) {
  occupationCheck(s, sc, b, realmId, provinceId, ids);
  const prep = politicsState15(s).preparations.find(
    (x) => x.provinceId === provinceId && x.realmId === realmId && !x.interrupted,
  );
  if (!prep || ordinal(s) <= prep.since || ids.some((id) => !prep.unitIds.includes(id)))
    throw Error('One full uninterrupted funded action round of preparation required');
  return prep;
}
export function refreshPoliticalMilitary15(s: State, sc: Scenario, b: CharacterOverlays35) {
  const p = s.courtActions15?.state.politics;
  if (!p) return;
  for (const prep of p.preparations.filter((x) => !x.interrupted))
    try {
      const funded = fundedUnits15(s, sc, b, prep.realmId, prep.provinceId);
      prep.unitIds = prep.unitIds.filter((id) => funded.includes(id));
      occupationCheck(s, sc, b, prep.realmId, prep.provinceId, prep.unitIds);
    } catch {
      prep.interrupted = true;
    }
  for (const m of p.military.filter((m) => m.active)) {
    try {
      const funded = fundedUnits15(s, sc, b, m.realmId, m.provinceId);
      m.unitIds = m.unitIds.filter((id) => funded.includes(id));
      m.levels = Math.min(m.levels, m.unitIds.length);
      occupationCheck(s, sc, b, m.realmId, m.provinceId, m.unitIds);
      if (
        !p.preparations.some(
          (x) => x.realmId === m.realmId && x.provinceId === m.provinceId && !x.interrupted,
        )
      )
        throw Error('Interrupted preparation');
    } catch {
      m.active = false;
    }
  }
  for (const h of s.holdings)
    if (h.suppression15 && h.suppression15.military !== 0) h.suppression15.military = 0;
  for (const m of p.military.filter((m) => m.active)) {
    let left = m.levels;
    for (const id of [...m.recordIds].sort(compareIds)) {
      const h = s.holdings.find((h) => h.id === id && !h.destroyed);
      if (!h) continue;
      const count = Math.min(left, h.level);
      h.suppression15 ??= { political: null, military: 0 };
      h.suppression15.military += count;
      left -= count;
    }
    if (left > 0) m.levels -= left;
    m.unitIds = m.unitIds.slice(0, m.levels);
    if (m.levels === 0) m.active = false;
  }
}
export function politicalResponseGroups15(s: State, q: PoliticalQuote15, realmId: string) {
  const target = q.recordIds.length ? s.holdings.find((h) => h.id === q.recordIds[0]) : null;
  return economicHoldingGroups15(s.holdings).filter(
    (g) =>
      g.realmId === realmId &&
      g.provinceId === q.provinceId &&
      g.activeLevel > 0n &&
      g.key !== q.attackerGroupKey &&
      (q.kind === 'seizure'
        ? ['law', 'guild', 'temple'].includes(g.type)
        : g.type === target?.type ||
          (['guild', 'temple'].includes(target?.type ?? '') && g.type === 'law')),
  );
}
export function quotePolitics15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  a: RegencyAuthorization15,
  o: PoliticalOrder15,
): Pick<DevelopmentQuote15, 'gold' | 'rp' | 'targets' | 'skill' | 'political'> {
  const p = politicsState15(s),
    ord = ordinal(s),
    orders = s.courtActions15!.state.orders.filter((o) => o.status !== 'released');
  let provinceId = '',
    recordIds: string[] = [],
    groupKey: string | null = null,
    attackerGroupKey: string | null = null,
    stage: PoliticalQuote15['stage'] = 'none',
    victims: PoliticalReceipt15[] = [],
    unitIds: string[] = [],
    level = 0,
    intrinsic = 0,
    gold = money(0n),
    baseRP = 0n,
    bid = 0n,
    kind: PoliticalQuote15['kind'] = 'tax',
    ht: State['holdings'][number]['type'] | null = null;
  if (o.kind === 'tax-decree') {
    if (
      new Set(o.provinceIds).size !== o.provinceIds.length ||
      orders.some(
        (x) =>
          x.order.kind === 'tax-decree' &&
          x.quote.realmId === a.realmId &&
          x.quote.seasonIndex === s.turn,
      )
    )
      throw Error('One domain-wide Tax Decree per season');
    for (const id of o.provinceIds) {
      const prov = s.provinces.find((p) => p.id === id),
        mod =
          (p.taxes.find((t) => t.provinceId === id)?.modifier ?? 0) +
          (o.direction === 'raise' ? 1 : -1);
      if (
        !prov ||
        prov.owner !== a.realmId ||
        prov.level + mod < 0 ||
        prov.level + mod > prov.level + Math.floor(prov.level / 2) ||
        orders.some(
          (x) =>
            x.order.kind === 'tax-decree' &&
            x.quote.seasonIndex === s.turn &&
            x.order.provinceIds.includes(id),
        )
      )
        throw Error(
          'Tax target requires actual sovereignty and an exactly legal modifier; no clamping',
        );
    }
    provinceId = o.provinceIds[0]!;
    gold = goldFromGB(1n);
  } else if (o.kind === 'seizure') {
    const x = group(s, o.lawHoldingId);
    if (x.h.type !== 'law' || x.h.realmId !== a.realmId || x.g.activeLevel <= 0n)
      throw Error('Actual positive active Law owner required');
    provinceId = x.h.provinceId;
    groupKey = x.g.key;
    attackerGroupKey = x.g.key;
    intrinsic = Number(x.g.activeLevel);
    recordIds = x.records.map((h) => h.id);
    kind = 'seizure';
    ht = 'law';
    gold = goldFromGB(1n);
    bid = o.bid;
    if (
      orders.some(
        (x) =>
          x.order.kind === 'seizure' &&
          x.quote.realmId === a.realmId &&
          x.quote.seasonIndex === s.turn &&
          x.quote.political?.provinceId === provinceId,
      )
    )
      throw Error('One Seizure per Law-owner/province/season');
    victims = availableVictims(s, sc, a.realmId, provinceId, o.victimReceiptIds);
    level = Math.max(...victims.map((r) => r.level));
  } else {
    const x = group(s, o.targetHoldingId);
    provinceId = x.h.provinceId;
    groupKey = x.g.key;
    // A transfer can put a disputed record alongside an active holding of the same type.
    const disputed = o.kind === 'contest' || o.kind === 'restore-holding'
      ? x.records.filter((h) => h.contested || h.suppression15?.political)
      : [];
    recordIds = (disputed.length ? disputed : x.records).map((h) => h.id);
    level = x.level;
    ht = x.h.type;
    if (o.kind === 'contest') {
      kind = 'contest';
      baseRP = 1n;
      bid = o.bid;
      const attack = group(s, o.attackingHoldingId);
      if (
        attack.h.realmId !== a.realmId ||
        attack.h.provinceId !== provinceId ||
        attack.h.realmId === x.h.realmId ||
        !(
          attack.h.type === x.h.type ||
          (attack.h.type === 'law' && ['guild', 'temple'].includes(x.h.type))
        ) ||
        (!attack.g.activeLevel &&
          (attack.h.type !== 'source' || !attack.records.some(holdingContact15)))
      )
        throw Error('Active eligible same-type/Law holding access required');
      if (x.h.type === 'source' && !arcane(s, sc, b, a))
        throw Error('Source Contest requires a reviewed true-arcane actor, not virtual handling');
      attackerGroupKey = attack.g.key;
      intrinsic = Number(attack.g.activeLevel);
      stage = disputed.length ? 'destroy' : 'suppress';
      if (p.contested.some((c) =>
        c.key === groupKey && !c.destroyed && !c.restored && (ord <= c.since || !c.ownerResponded),
      ))
        throw Error('Destructive Contest needs a later round and genuine owner response');
    } else if (o.kind === 'restore-holding') {
      kind = 'restore';
      stage = 'restore';
      gold = goldFromGB(1n);
      bid = o.bid;
      if (x.h.realmId !== a.realmId || !disputed.length)
        throw Error('Only the owner can restore existing political suppression');
      if (x.h.type === 'source' && !arcane(s, sc, b, a))
        throw Error('Source restoration requires reviewed true-arcane qualification');
    } else {
      kind = o.kind;
      gold = goldFromGB(1n);
      if (x.h.type === 'source') throw Error('Sources are immune to generic military suppression');
      if (institutionProtection15(s, x.h.id).protected)
        throw Error('This specific institution has funded unbreached fort protection');
      const military = p.military.find(
        (m) => m.groupKey === groupKey && m.realmId === a.realmId && m.active,
      );
      const host = s.provinces.find((q) => q.id === provinceId)!;
      // CD §114 Reduce Foreign Holdings, bounded by approved F03: own occupation coerces only
      // non-allied foreign Law/Guild/Temple, after the same funded full round.
      if (host.owner === a.realmId && (x.h.realmId === a.realmId || allied(s, a.realmId, x.h.realmId)))
        throw Error('Own-province occupation can suppress only non-allied foreign institutions');
      if (o.kind === 'military-suppress') {
        if (military || p.military.some((m) => m.groupKey === groupKey && m.active))
          throw Error('Holding already has a live military suppression');
        unitIds = [...o.unitIds].sort(compareIds);
        fullRound(s, sc, b, a.realmId, provinceId, unitIds);
        if (unitIds.some((id) => p.military.some((m) => m.active && m.unitIds.includes(id))))
          throw Error('One stationed unit cannot support two holding groups');
      } else {
        if (
          !military ||
          !military.levels ||
          ord <= military.lastDestruction ||
          ord <= military.since
        )
          throw Error(
            'Destruction requires a previously suppressed level and another paid full round',
          );
        unitIds = military.unitIds;
        fullRound(s, sc, b, a.realmId, provinceId, unitIds);
      }
    }
  }
  const q: PoliticalQuote15 = {
    kind,
    provinceId,
    groupKey,
    recordIds,
    attackerGroupKey,
    stage,
    victims,
    unitIds,
    ordinal: ord,
    baseRP: rp(baseRP),
  };
  const check = ['seizure', 'contest', 'restore'].includes(kind);
  const hostile = p.consequences.some(
    (c) =>
      !c.sovereign &&
      c.realmId === a.realmId &&
      c.provinceId === provinceId &&
      c.hostilitySeason === s.turn,
  )
    ? 1
    : 0;
  const responders = check
    ? [
        ...new Set([
          s.provinces.find((p) => p.id === provinceId)!.owner,
          ...victims.map((v) => v.realmId),
          ...s.holdings
            .filter(
              (h) =>
                h.provinceId === provinceId &&
                !h.destroyed &&
                (ht !== 'source' || h.type === 'source'),
            )
            .map((h) => h.realmId),
        ]),
      ]
        .filter((id) => {
          const r = s.realms.find((r) => r.id === id),
            def = sc.realms.find((r) => r.id === id);
          return (
            r &&
            !r.eliminated &&
            !r.lieutenantOf &&
            r.controller !== 'passive' &&
            !['inactive', 'special'].includes(def?.domainType ?? '')
          );
        })
        .sort(compareIds)
    : [];
  return {
    gold,
    rp: rp(baseRP + bid),
    skill: check ? 'administrate' : 'none',
    political: q,
    targets: check
      ? [
          {
            provinceId,
            holdingId: recordIds[0] ?? null,
            holdingType: ht,
            groupKey,
            level,
            dc: 10 + level + hostile,
            personalBonus: Math.floor(
              (skillRanks35(character35(b.characters!, a.characterId, s)).administrate ?? 0) / 5,
            ),
            intrinsicBonus: intrinsic,
            gold,
            bid: rp(baseRP + bid),
            responders,
          },
        ]
      : [],
  };
}
function recordSuppression(s: State, q: PoliticalQuote15, id: string) {
  for (const hid of q.recordIds) {
    const h = s.holdings.find((h) => h.id === hid)!;
    h.suppression15 ??= { political: null, military: 0 };
    h.suppression15.political = id;
  }
}
export function contestDestroysHolding15(s: State, _sc: Scenario, q: PoliticalQuote15) {
  if (q.kind !== 'contest') return false;
  const level = q.recordIds.reduce((n, id) => n + s.holdings.find(h => h.id === id)!.level, 0);
  return q.stage === 'destroy' || level === 0;
}
export function resolvePolitics15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  a: RegencyAuthorization15,
  o: PoliticalOrder15,
  q: PoliticalQuote15,
  id: string,
) {
  const p = politicsState15(s),
    assets = [...q.recordIds];
  if (o.kind === 'tax-decree')
    for (const provinceId of o.provinceIds) {
      const old = p.taxes.find((t) => t.provinceId === provinceId),
        value = {
          provinceId,
          modifier: (old?.modifier ?? 0) + (o.direction === 'raise' ? 1 : -1),
          orderId: id,
        };
      if (old) Object.assign(old, value);
      else p.taxes.push(value);
    }
  if (o.kind === 'seizure') {
    const die = randomInt(s, 1, 6),
      lawLevel = Number(
        economicHoldingGroups15(s.holdings).find((g) => g.key === q.groupKey)!.activeLevel,
      ),
      available = q.victims.reduce((n, r) => n + r.amount, 0n),
      limit = goldFromGB(BigInt(Math.min(die, lawLevel))),
      amount = money(limit < available ? limit : available);
    const shares = allocatePoliticalTicks15(
        amount,
        q.victims.map((r) => ({ key: r.key, amount: r.amount })),
      ),
      season = boundarySeason(s);
    p.claims.push({
      id: `claim-${id}`,
      orderId: id,
      realmId: a.realmId,
      provinceId: q.provinceId,
      season,
      boundaryId: `politics-${season}`,
      die,
      lawLevel,
      amount,
      selected: q.victims,
      reserved: shares.map((d) => ({
        receiptId: d.key,
        realmId: q.victims.find((r) => r.key === d.key)!.realmId,
        amount: d.amount,
      })),
    });
    const victims = [...new Set(q.victims.map((v) => v.realmId))].sort(compareIds),
      sovereign = s.provinces.find((x) => x.id === q.provinceId)!.owner === a.realmId;
    p.consequences.push({
      key: `consequence-${id}`,
      orderId: id,
      realmId: a.realmId,
      provinceId: q.provinceId,
      season: s.turn,
      victims,
      sovereign,
      hostilitySeason: s.turn + 1,
    });
    if (sovereign)
      p.explicitLoyalty.push({
        id: `loyalty-${id}`,
        provinceId: q.provinceId,
        season,
        delta: -1,
        alreadyApplied: false,
        origin: 'seizure',
      });
    for (const victim of victims) {
      let t = s.treaties.find((t) => [t.a, t.b].includes(a.realmId) && [t.a, t.b].includes(victim));
      if (!t) {
        t = { a: victim, b: a.realmId, kind: 'peace', opinion: 0, since: s.turn };
        s.treaties.push(t);
      }
      t.opinion = Math.max(-100, t.opinion - 1);
      const side = t.a === victim ? 'reactionA' : 'reactionB';
      t[side] = Math.max(
        0,
        (t[side] ??
          (t.originalStatusA !== undefined || t.originalStatusB !== undefined
            ? 50
            : t.opinion + 51)) - 1,
      );
    }
  }
  if (o.kind === 'contest') {
    if (contestDestroysHolding15(s, sc, q)) {
      for (const hid of q.recordIds) {
        const h = s.holdings.find((h) => h.id === hid)!;
        h.destroyed = true;
        h.level = 0;
      }
      for (const c of p.contested)
        if (c.key === q.groupKey && !c.restored && !c.destroyed) c.destroyed = true;
    } else {
      recordSuppression(s, q, id);
      p.contested.push({
        key: q.groupKey!,
        recordIds: q.recordIds,
        owner: s.holdings.find((h) => h.id === q.recordIds[0])!.realmId,
        orderId: id,
        since: ordinal(s),
        ownerResponded: false,
        destroyed: false,
        restored: false,
      });
    }
  }
  if (o.kind === 'restore-holding') {
    for (const hid of q.recordIds) {
      const h = s.holdings.find((h) => h.id === hid)!;
      if (h.contested) h.contested = false;
      if (h.suppression15) h.suppression15.political = null;
    }
    for (const c of p.contested)
      if (c.key === q.groupKey && !c.restored && !c.destroyed) c.restored = true;
  }
  if (o.kind === 'military-suppress') {
    const level = q.recordIds.reduce((n, id) => n + s.holdings.find((h) => h.id === id)!.level, 0);
    if (!level) {
      for (const hid of q.recordIds) s.holdings.find((h) => h.id === hid)!.destroyed = true;
    } else
      p.military.push({
        id,
        groupKey: q.groupKey!,
        recordIds: q.recordIds,
        provinceId: q.provinceId,
        realmId: a.realmId,
        unitIds: q.unitIds.slice(0, Math.min(level, q.unitIds.length)),
        levels: Math.min(level, q.unitIds.length),
        since: ordinal(s),
        lastDestruction: ordinal(s),
        active: true,
      });
  }
  if (o.kind === 'military-destroy') {
    const m = p.military.find(
      (m) => m.groupKey === q.groupKey && m.realmId === a.realmId && m.active,
    )!;
    const h = q.recordIds
      .map((id) => s.holdings.find((h) => h.id === id)!)
      .filter((h) => !h.destroyed && h.level > 0 && h.suppression15?.military)
      .sort((a, b) => compareIds(a.id, b.id))[0];
    if (!h) throw Error('No actually suppressed surviving level');
    h.level--;
    m.levels--;
    m.lastDestruction = ordinal(s);
    if (!m.levels) m.active = false;
  }
  refreshPoliticalMilitary15(s, sc, b);
  return { kind: 'political' as const, assetIds: assets, output: money(0n) };
}
/** Owner may defend via the next response window, act, or explicitly pass their actual slot. */
export function markPoliticalOwnerOpportunity15(s: State, realmId: string, groupKey?: string) {
  const p = s.courtActions15?.state.politics;
  if (!p) return;
  for (const c of p.contested)
    if (
      c.owner === realmId &&
      !c.destroyed &&
      !c.restored &&
      (groupKey === undefined || c.key === groupKey)
    )
      c.ownerResponded = true;
}
export function recordDemagoguePolitical15(
  s: State,
  orderId: string,
  provinceIds: readonly string[],
  delta: number,
) {
  const p = s.courtActions15?.state.politics;
  if (!p) return;
  for (const pid of provinceIds)
    p.explicitLoyalty.push({
      id: `demagogue-${orderId}-${pid}`,
      provinceId: pid,
      season: s.turn,
      delta,
      alreadyApplied: true,
      origin: 'demagogue',
    });
}
export function politicalLoyaltyPreview15(s: State, sc: Scenario, b: CharacterOverlays35) {
  const p = politicsState15(s),
    season = boundarySeason(s);
  // One group pass for every province's controlling Law (was rebuilt per province).
  const law = new Map(
    economicHoldingGroups15(s.holdings)
      .filter((g) => g.type === 'law')
      .map((g) => [`${g.realmId}\u0000${g.provinceId}`, g.activeLevel]),
  );
  return s.provinces.map((prov) => {
    const modifier = p.taxes.find((t) => t.provinceId === prov.id)?.modifier ?? 0,
      taxDelta = modifier === 0 ? 0 : -modifier,
      occupationDelta = prov.occupiedBy ? -1 : 0,
      controller = provinceController(prov);
    const control = prov.occupiedBy
      ? fundedUnits15(s, sc, b, controller, prov.id).length
      : Number(law.get(`${controller}\u0000${prov.id}`) ?? 0n);
    const max =
        prov.level > 0 && control >= prov.level
          ? 2
          : prov.level > 0 && control * 2 >= prov.level
            ? 1
            : 0,
      base = taxDelta + occupationDelta,
      coercion = Math.min(Math.max(0, -base), max);
    const effects = p.explicitLoyalty.filter(
        (e) => e.provinceId === prov.id && e.season === season,
      ),
      explicitDelta = effects.filter((e) => !e.alreadyApplied).reduce((n, e) => n + e.delta, 0),
      delta = base + coercion + explicitDelta;
    return {
      key: `loyalty-${season}-${prov.id}`,
      provinceId: prov.id,
      before: prov.loyalty,
      modifier,
      taxDelta,
      occupationDelta,
      control,
      coercion,
      explicitDelta,
      alreadyApplied: effects.filter((e) => e.alreadyApplied).map((e) => e.id),
      delta,
      after: Math.max(0, Math.min(4, prov.loyalty + delta)),
    };
  });
}
export function politicalSettlementPreview15(s: State, sc: Scenario, b: CharacterOverlays35) {
  const p = politicsState15(s),
    season = boundarySeason(s),
    receipts = politicalReceipts15(s, sc),
    left = new Map(receipts.map((r) => [r.key, r.amount]));
  const seizures = p.claims
    .filter((c) => c.season === season)
    .map((c) => {
      const debits = c.reserved.map((d) => {
        const current = receipts.find((r) => r.key === d.receiptId && r.realmId === d.realmId),
          available = current ? (left.get(d.receiptId) ?? 0n) : 0n,
          amount = money(available < d.amount ? available : d.amount);
        left.set(d.receiptId, money(available - amount));
        return { ...d, amount };
      });
      return {
        claimId: c.id,
        realmId: c.realmId,
        amount: money(debits.reduce((n, d) => n + d.amount, 0n)),
        debits,
      };
    });
  return {
    boundaryId: `politics-${season}`,
    season,
    receipts,
    loyalty: politicalLoyaltyPreview15(s, sc, b),
    seizures,
    status: 'pending-unified-settlement' as const,
  };
}
/** Future Maintenance applies the frozen delta, preserving later already-applied spell/event changes. */
export function politicalLoyaltyHandoff15(
  snapshot: PoliticalProjection15['collections'][number]['loyalty'][number],
  current: number,
  delivered: readonly string[],
) {
  if (
    !Number.isSafeInteger(current) ||
    current < 0 ||
    current > 4 ||
    !Number.isSafeInteger(snapshot.delta)
  )
    throw Error('Invalid political grade/delta');
  if (delivered.includes(snapshot.key)) throw Error('Political loyalty already applied');
  return {
    key: snapshot.key,
    loyalty: Math.max(0, Math.min(4, current + snapshot.delta)),
    deliveredKeys: [...delivered, snapshot.key],
    executionActive: false as const,
  };
}
type Financial = (id: string, r: RegencyRequest15) => void;
export function reducePoliticsRequest15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  r: CourtRequest15,
  eventId: string,
  f: Financial,
) {
  if (r.kind === 'enable-politics') {
    if (s.holdings.some((h) => h.suppression15))
      throw Error('Political activation cannot import unexplained suppression');
    if (!s.courtActions15!.state.commerce) throw Error('Increment6 enable-commerce required');
    if (s.courtActions15!.state.politics) throw Error('Politics already enabled');
    s.courtActions15!.state.politics = initialPolitics15();
    return true;
  }
  if (
    ![
      'fund-occupation',
      'prepare-occupation',
      'invalidate-occupation',
      'link-institution-fort',
      'fund-political-fort',
      'freeze-politics',
    ].includes(r.kind)
  )
    return false;
  const p = politicsState15(s);
  const fundingSeason = ('season' in r ? r.season : undefined) ?? s.turn;
  if (
    fundingSeason !== s.turn &&
    (!s.courtActions15!.state.awaitingMaintenance || fundingSeason !== s.turn + 1)
  )
    throw Error('Future support requires the actual parked Maintenance handoff');
  const pay = (cost: bigint, key: string) => {
    const id = `inc5-${eventId}-${key}`,
      a = ('authorization' in r ? r.authorization : null)!;
    f(`${id}-reserve`, {
      kind: 'reserve',
      authorization: a,
      reservation: {
        id,
        obligationId: id,
        purpose: 'obligation',
        rp: rp(0n),
        gold: money(cost),
        targetRealmId: null,
      },
    });
    f(`${id}-commit`, { kind: 'commit', authorization: a, reservationId: id });
    f(`${id}-pay`, { kind: 'pay', authorization: a, reservationId: id });
  };
  if (r.kind === 'fund-occupation') {
    const prov = s.provinces.find((x) => x.id === r.provinceId);
    if (
      !prov ||
      prov.occupiedBy !== r.authorization.realmId ||
      prov.owner === r.authorization.realmId ||
      p.occupationFunding.some(
        (x) =>
          x.provinceId === prov.id &&
          x.realmId === r.authorization.realmId &&
          x.season === fundingSeason,
      )
    )
      throw Error('Existing foreign occupation and one seasonal funding identity required');
    pay(goldFromGB(1n), 'occupation');
    p.occupationFunding.push({
      provinceId: prov.id,
      realmId: r.authorization.realmId,
      season: fundingSeason,
      reference: eventId,
    });
  }
  if (r.kind === 'prepare-occupation') {
    occupationCheck(s, sc, b, r.authorization.realmId, r.provinceId, r.unitIds);
    if (
      p.preparations.some(
        (x) =>
          x.realmId === r.authorization.realmId && x.provinceId === r.provinceId && !x.interrupted,
      )
    )
      throw Error('Continuous occupation already observed; cannot reset its history');
    p.preparations.push({
      provinceId: r.provinceId,
      realmId: r.authorization.realmId,
      since: ordinal(s),
      unitIds: [...r.unitIds].sort(compareIds),
      interrupted: false,
      reference: eventId,
    });
  }
  if (r.kind === 'invalidate-occupation') {
    const prov = s.provinces.find((x) => x.id === r.provinceId);
    if (!prov || prov.occupiedBy !== r.authorization.realmId)
      throw Error('Only the actual occupier may relinquish continuity');
    for (const x of p.preparations.filter(
      (x) => x.realmId === r.authorization.realmId && x.provinceId === prov.id,
    ))
      x.interrupted = true;
    for (const m of p.military.filter(
      (m) => m.realmId === r.authorization.realmId && m.provinceId === prov.id,
    ))
      m.active = false;
    if (r.reason === 'funding-lost')
      for (const u of s.armies
        .filter((a) => a.realmId === r.authorization.realmId && a.provinceId === prov.id)
        .flatMap((a) => a.units))
        if (!p.revokedFunding.some((x) => x.unitId === u.id && x.season === s.turn))
          p.revokedFunding.push({ unitId: u.id, season: s.turn });
    if (r.reason === 'withdrawal' || r.reason === 'funding-lost') {
      prov.occupiedBy = null;
      prov.contested = false;
      prov.militaryContested = false;
      delete prov.investitureReadyTurn;
      delete prov.occupationSinceTurn;
      delete prov.occupationInterruptedTurn;
    }
    if (r.reason === 'enemy-battle') prov.occupationInterruptedTurn = s.turn;
    refreshPoliticalMilitary15(s, sc, b);
  }
  if (r.kind === 'link-institution-fort') {
    const x = group(s, r.holdingId),
      fort = s.fortifications?.find((f) => f.id === r.fortificationId);
    if (
      !fort ||
      fort.provinceId !== x.h.provinceId ||
      ![fort.realmId, x.h.realmId].includes(r.authorization.realmId) ||
      x.h.type === 'source'
    )
      throw Error(
        'Actual institution/fort owner permission and same-province mundane target required',
      );
    let link = p.fortLinks.find((l) => l.groupKey === x.g.key && l.fortId === fort.id);
    if (!link) {
      link = { groupKey: x.g.key, fortId: fort.id, approvals: [] };
      p.fortLinks.push(link);
    }
    if (link.approvals.includes(r.authorization.realmId))
      throw Error('Fort link permission already recorded');
    link.approvals.push(r.authorization.realmId);
  }
  if (r.kind === 'fund-political-fort') {
    const fort = s.fortifications?.find(
      (f) => f.id === r.fortificationId && f.realmId === r.authorization.realmId && f.level > 0,
    );
    if (!fort || p.fortFunding.some((x) => x.fortId === fort.id && x.season === fundingSeason))
      throw Error('Existing owned fort and unique seasonal support required');
    pay(goldFromGB(1n), 'fort');
    fort.supported = true;
    p.fortFunding.push({
      fortId: fort.id,
      realmId: fort.realmId,
      season: fundingSeason,
      reference: eventId,
    });
  }
  if (r.kind === 'freeze-politics') {
    if (
      s.regency15!.state.boundary?.seasonIndex !== s.turn ||
      r.boundaryId !== `politics-${s.turn}` ||
      p.collections.some((x) => x.season === s.turn)
    )
      throw Error('One political snapshot at the actual open collection boundary required');
    p.collections.push(politicalSettlementPreview15(s, sc, b));
  }
  return true;
}
