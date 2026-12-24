/** Proved paid coverage; no collection, new payroll receipt or free future credit. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import { assetPaymentRealms15 } from './fealty';
import { findById, frozenLookup } from './immutable-data';
import { npcPayrollExempt } from './economy';
import { goldFromLegacyGB, goldUnits } from './quantities';
import { completedMonster15, militaryUpkeepGB15 } from './monster-units15';
type Receipts15 = NonNullable<State['regency15']>['state']['receipts'];
type Funding15 = NonNullable<NonNullable<State['courtActions15']>['state']['military']>['funding'];
type Army15 = State['armies'][number];
/** Each unit's first record in army order, with its army. */
function unitsById15(armies: State['armies']) {
  const first = new Map<string, { unit: Army15['units'][number]; army: Army15 }>();
  for (const army of armies)
    for (const unit of army.units) if (!first.has(unit.id)) first.set(unit.id, { unit, army });
  return first;
}
/** Every payroll receipt line per unit: its coverage season, payer and amount. */
function payrollByUnit15(receipts: Receipts15) {
  const paid = new Map<string, { season: number; realmId: string; amount: bigint }[]>();
  for (const r of receipts)
    if (r.kind === 'payroll')
      for (const p of r.payroll) {
        const line = {
          season: r.coverageSeason ?? r.seasonIndex,
          realmId: r.realmId,
          amount: p.gold + p.rpGold,
        };
        const lines = paid.get(p.unitId);
        if (lines) lines.push(line);
        else paid.set(p.unitId, [line]);
      }
  return paid;
}
function fundingByUnit15(funding: Funding15) {
  const paid = new Map<string, Funding15>();
  for (const p of funding) {
    const lines = paid.get(p.unitId);
    if (lines) lines.push(p);
    else paid.set(p.unitId, [p]);
  }
  return paid;
}
export function militaryPaid15(s: State, realmId: string, unitId: string, season = s.turn) {
  const units = frozenLookup(s.armies, unitsById15);
  const army = units
    ? units.get(unitId)?.army
    : s.armies.find((a) => a.units.some((u) => u.id === unitId));
  const payers = assetPaymentRealms15(s, realmId, unitId);
  for (const payer of assetPaymentRealms15(s, realmId, army?.id ?? unitId)) payers.add(payer);
  // Unit identity survives splits/joins after an incorporation. Match only that unit's
  // proved invoice, while following absorbed domains (ordinary vassals never qualify).
  for (const recipient of payers)
    for (const i of s.courtActions15?.state.incorporations ?? [])
      if (i.realmId === recipient && i.season <= s.turn) payers.add(i.targetRealmId);
  // The same sums as the scans below, read from per-unit lookups when the lists are frozen.
  const receipts = s.regency15!.state.receipts,
    paid = frozenLookup(receipts, payrollByUnit15);
  const payroll = paid
    ? (paid.get(unitId) ?? [])
        .filter((p) => p.season === season && payers.has(p.realmId))
        .reduce((n, p) => n + p.amount, 0n)
    : receipts
        .filter(
          (r) =>
            r.kind === 'payroll' &&
            (r.coverageSeason ?? r.seasonIndex) === season &&
            payers.has(r.realmId),
        )
        .flatMap((r) => r.payroll)
        .filter((p) => p.unitId === unitId)
        .reduce((n, p) => n + p.gold + p.rpGold, 0n);
  const funding = s.courtActions15?.state.military?.funding ?? [],
    funded = frozenLookup(funding, fundingByUnit15);
  const early = (funded ? (funded.get(unitId) ?? []) : funding)
    .filter((p) => p.unitId === unitId && p.season === season && payers.has(p.realmId))
    .reduce((n, p) => n + p.amount, 0n);
  return goldUnits(payroll + early);
}
export function militaryDue15(
  s: State,
  sc: Scenario,
  realmId: string,
  unitId: string,
  season = s.turn,
) {
  const units = frozenLookup(s.armies, unitsById15);
  const unit = units
    ? units.get(unitId)?.unit
    : s.armies.flatMap((a) => a.units).find((u) => u.id === unitId);
  const profile = findById(sc.units, unit?.type);
  if (!unit || !profile?.pc) throw Error('A recovered military profile is required.');
  const cost = !completedMonster15(unit) && npcPayrollExempt(s, sc, realmId)
    ? 0n
    : goldFromLegacyGB(militaryUpkeepGB15(profile, unit));
  const due = cost - militaryPaid15(s, realmId, unitId, season);
  return goldUnits(due > 0n ? due : 0n);
}
