/** Increment 8 content in the Court journal; quantities still belong to Regency. */
import { z } from 'zod';
import { nonnegativeGoldQuantityCodec as money, regencyQuantityCodec as rp } from './quantities.ts';
import {
  regencyAuthorization15Schema as authorization,
  collectionQuote15Codec,
  payrollSelection15Codec,
} from './regency-state15.ts';
import { politicsProjection15 } from './politics-state15.ts';
import { commerceProjection15Codec } from './trade-magic-state15.ts';
const id = z.string().min(1).max(240);
const n = z.number().int().safe().nonnegative();
export const maintenanceLine15Codec = z.strictObject({
  key: id,
  realmId: id,
  stream: id,
  direction: z.enum(['income', 'expense']),
  assetIds: z.array(id),
  sourceIds: z.array(id),
  amount: money.nullable(),
  waiver: money,
  paid: money,
  reduction: money,
  status: z.string(),
  counterparty: id.nullable(),
});
export const maintenancePlan15Codec = z.strictObject({
  authorization,
  courtLevel: n,
  palaceLevels: z.array(z.strictObject({ id, level: n })),
  funding: z.array(z.strictObject({ key: id, amount: money })),
  payroll: z.array(payrollSelection15Codec),
  growth: z.boolean(),
  acceptDefaults: z.boolean(),
});
export const maintenancePolicy15Codec = z.strictObject({
  realmId: id,
  mode: z.enum(['basic', 'advanced', 'expert']),
  payroll: z.enum(['gold-first', 'rp-first']),
  growth: z.boolean(),
  reference: id,
});
export const maintenanceRequests15 = [
  z.strictObject({
    kind: z.literal('maintenance-begin'),
    policies: z.array(maintenancePolicy15Codec),
  }),
  z.strictObject({ kind: z.literal('maintenance-collect') }),
  z.strictObject({ kind: z.literal('maintenance-prepare') }),
  z.strictObject({ kind: z.literal('maintenance-automatic') }),
  z.strictObject({ kind: z.literal('maintenance-decide'), plan: maintenancePlan15Codec }),
  z.strictObject({ kind: z.literal('maintenance-pay') }),
  z.strictObject({ kind: z.literal('maintenance-reconcile') }),
  z.strictObject({ kind: z.literal('maintenance-advance') }),
] as const;
export const maintenanceProjection15Codec = z.strictObject({
  boundaries: z.array(
    z.strictObject({
      id,
      season: n.positive(),
      stage: z.enum(['frozen', 'collected', 'funding', 'paid', 'reconciled', 'closed']),
      policies: z.array(maintenancePolicy15Codec),
      snapshot: z.strictObject({
        lines: z.array(maintenanceLine15Codec),
        rp: z.array(collectionQuote15Codec),
        accounts: z.array(z.strictObject({ realmId: id, gold: money, rp, freeGold: money })),
        courts: z.array(z.strictObject({ realmId: id, level: n })),
        palaces: z.array(z.strictObject({ id, realmId: id, level: n })),
        politics: politicsProjection15.shape.collections.element,
        commerce: commerceProjection15Codec.shape.collections.element,
        diagnostics: z.array(z.string()),
      }),
      administrate: z.array(
        z.strictObject({
          realmId: id,
          characterId: id.nullable(),
          die: n.min(1).max(20).nullable(),
          modifier: z.number().nullable(),
          dc: money,
          base: money,
          saving: money,
          reason: z.string(),
          allocations: z.array(z.strictObject({ key: id, reduction: money })),
        }),
      ),
      plans: z.array(maintenancePlan15Codec),
      defaults: z.array(
        z.strictObject({
          realmId: id,
          key: id,
          kind: z.string(),
          amount: money,
          rp: rp.optional(),
        }),
      ),
      delivered: z.array(id),
      closing: z.array(z.strictObject({ realmId: id, gold: money, rp })),
    }),
  ),
});
export type Maintenance15 = z.output<typeof maintenanceProjection15Codec>;
export type MaintenancePlan15 = z.output<typeof maintenancePlan15Codec>;
export type MaintenancePolicy15 = z.output<typeof maintenancePolicy15Codec>;
export type MaintenanceLine15 = z.output<typeof maintenanceLine15Codec>;
export function maintenanceCash15(m: Maintenance15['boundaries'][number]) {
  const production = m.snapshot.accounts.map((a) => ({
    realmId: a.realmId,
    amount: 0n as typeof a.gold,
  }));
  const byRealm = new Map(production.map((a) => [a.realmId, a]));
  for (const l of m.snapshot.lines.filter(
    (l) => l.direction === 'income' && l.stream !== 'contract-transfer' && l.status === 'priced',
  )) {
    const a = byRealm.get(l.realmId);
    if (a) a.amount = (a.amount + (l.amount ?? 0n)) as typeof a.amount;
  }
  const left = new Map(
    m.snapshot.accounts.map((a) => [a.realmId, a.freeGold + (byRealm.get(a.realmId)?.amount ?? 0n)]),
  );
  // One pass groups outgoing contract lines per account, preserving snapshot order.
  const contracts = new Map<string, typeof m.snapshot.lines>();
  for (const l of m.snapshot.lines)
    if (l.direction === 'expense' && l.stream === 'contract-transfer' && l.status === 'priced')
      contracts.set(l.realmId, [...(contracts.get(l.realmId) ?? []), l]);
  const transfers: {
    id: string;
    realmId: string;
    targetRealmId: string;
    amount: (typeof production)[number]['amount'];
  }[] = [];
  for (const c of m.snapshot.politics.seizures)
    for (const d of c.debits) {
      if (d.amount && (!left.has(d.realmId) || !left.has(c.realmId)))
        throw Error('Seizure outside ordinary accounts');
      transfers.push({
        id: `${c.claimId}-${d.receiptId}`,
        realmId: d.realmId,
        targetRealmId: c.realmId,
        amount: d.amount,
      });
      left.set(d.realmId, (left.get(d.realmId) ?? 0n) - d.amount);
    }
  // Seizure receipts and other incoming transfers do not finance outgoing contracts in this boundary.
  for (const a of m.snapshot.accounts) {
    const lines = contracts.get(a.realmId) ?? [];
    const total = lines.reduce((n, l) => n + (l.amount ?? 0n), 0n),
      available = left.get(a.realmId) ?? 0n;
    if (available < 0n) throw Error('Seizure exceeds its actual source pool');
    const budget = available < total ? available : total;
    const shares = lines.map((l) => ({
      l,
      amount: total ? (budget * (l.amount ?? 0n)) / total : 0n,
      remainder: total ? (budget * (l.amount ?? 0n)) % total : 0n,
    }));
    let rest = budget - shares.reduce((n, s) => n + s.amount, 0n);
    shares.sort((a, b) =>
      a.remainder === b.remainder
        ? a.l.key < b.l.key
          ? -1
          : 1
        : a.remainder > b.remainder
          ? -1
          : 1,
    );
    for (const share of shares) {
      if (rest > 0n) {
        share.amount++;
        rest--;
      }
      transfers.push({
        id: `transfer-${m.season}-${share.l.assetIds[0]}`,
        realmId: a.realmId,
        targetRealmId: share.l.counterparty!,
        amount: share.amount as typeof a.gold,
      });
    }
  }
  return { kind: 'settlement-cash' as const, boundaryId: m.id, production, transfers };
}
