/** Optional Increment7 content in the existing Court journal. No independent clock/accounts. */
import { z } from 'zod';
import { regencyAuthorization15Schema as authorization } from './regency-state15.ts';
import { regencyQuantityCodec as rp, nonnegativeGoldQuantityCodec as money } from './quantities.ts';
import { commerceId15 as id } from './trade-magic-state15.ts';
const n = z.number().int().safe().nonnegative();
// Derived keys include the bounded order and province IDs; do not truncate their identity.
const derivedId = z
  .string()
  .min(1)
  .max(240)
  .regex(/^[a-z0-9][a-z0-9_-]*$/);
export const politicalOrders15 = [
  z.strictObject({
    kind: z.literal('tax-decree'),
    provinceIds: z.array(id).min(1),
    direction: z.enum(['raise', 'lower']),
    opportunity: z.enum(['standard', 'court']),
  }),
  z.strictObject({
    kind: z.literal('seizure'),
    lawHoldingId: id,
    victimReceiptIds: z.array(z.string()).min(1),
    bid: rp,
  }),
  z.strictObject({
    kind: z.literal('contest'),
    attackingHoldingId: id,
    targetHoldingId: id,
    bid: rp,
  }),
  z.strictObject({ kind: z.literal('restore-holding'), targetHoldingId: id, bid: rp }),
  z.strictObject({
    kind: z.literal('military-suppress'),
    targetHoldingId: id,
    unitIds: z.array(id).min(1),
  }),
  z.strictObject({ kind: z.literal('military-destroy'), targetHoldingId: id }),
] as const;
export const politicalRequests15 = [
  z.strictObject({ kind: z.literal('enable-politics'), authorization }),
  z.strictObject({
    kind: z.literal('fund-occupation'),
    authorization,
    provinceId: id,
    season: n.positive().optional(),
  }),
  z.strictObject({
    kind: z.literal('prepare-occupation'),
    authorization,
    provinceId: id,
    unitIds: z.array(id).min(1),
  }),
  z.strictObject({
    kind: z.literal('invalidate-occupation'),
    authorization,
    provinceId: id,
    reason: z.enum(['withdrawal', 'enemy-battle', 'funding-lost']),
  }),
  z.strictObject({
    kind: z.literal('link-institution-fort'),
    authorization,
    holdingId: id,
    fortificationId: id,
  }),
  z.strictObject({
    kind: z.literal('fund-political-fort'),
    authorization,
    fortificationId: id,
    season: n.positive().optional(),
  }),
  z.strictObject({ kind: z.literal('freeze-politics'), authorization, boundaryId: id }),
] as const;
export const politicalReceipt15 = z.strictObject({
  key: z.string(),
  realmId: id,
  provinceId: id,
  type: z.enum(['province', 'guild', 'temple']),
  assetIds: z.array(id),
  level: n,
  amount: money,
});
const debit = z.strictObject({ receiptId: z.string(), realmId: id, amount: money });
const loyalty = z.strictObject({
  key: z.string(),
  provinceId: id,
  before: n.max(4),
  modifier: z.number().int().safe(),
  taxDelta: z.number().int().safe(),
  occupationDelta: z.number().int(),
  control: n,
  coercion: n.max(2),
  explicitDelta: z.number().int(),
  alreadyApplied: z.array(derivedId),
  delta: z.number().int().safe(),
  after: n.max(4),
});
const claim = z.strictObject({
  id: derivedId,
  orderId: id,
  realmId: id,
  provinceId: id,
  season: n.positive(),
  boundaryId: id,
  die: n.min(1).max(6),
  lawLevel: n,
  amount: money,
  selected: z.array(politicalReceipt15),
  reserved: z.array(debit),
});
export const politicalQuote15 = z.strictObject({
  kind: z.enum(['tax', 'seizure', 'contest', 'restore', 'military-suppress', 'military-destroy']),
  provinceId: id,
  groupKey: z.string().nullable(),
  recordIds: z.array(id),
  attackerGroupKey: z.string().nullable(),
  stage: z.enum(['suppress', 'destroy', 'restore', 'none']),
  victims: z.array(politicalReceipt15),
  unitIds: z.array(id),
  ordinal: n,
  baseRP: rp,
});
export const politicsProjection15 = z.strictObject({
  version: z.literal(1),
  taxes: z.array(
    z.strictObject({ provinceId: id, modifier: z.number().int().safe(), orderId: id }),
  ),
  contested: z.array(
    z.strictObject({
      key: z.string(),
      recordIds: z.array(id),
      owner: id,
      orderId: id,
      since: n,
      ownerResponded: z.boolean(),
      destroyed: z.boolean(),
      restored: z.boolean(),
    }),
  ),
  claims: z.array(claim),
  consequences: z.array(
    z.strictObject({
      key: z.string(),
      orderId: id,
      realmId: id,
      provinceId: id,
      season: n.positive(),
      victims: z.array(id),
      sovereign: z.boolean(),
      hostilitySeason: n.positive(),
    }),
  ),
  explicitLoyalty: z.array(
    z.strictObject({
      id: derivedId,
      provinceId: id,
      season: n.positive(),
      delta: z.number().int(),
      alreadyApplied: z.boolean(),
      origin: z.enum(['demagogue', 'agitate', 'event', 'seizure']),
    }),
  ),
  fortLinks: z.array(z.strictObject({ groupKey: z.string(), fortId: id, approvals: z.array(id) })),
  fortFunding: z.array(
    z.strictObject({ fortId: id, realmId: id, season: n.positive(), reference: id }),
  ),
  occupationFunding: z.array(
    z.strictObject({ provinceId: id, realmId: id, season: n.positive(), reference: id }),
  ),
  preparations: z.array(
    z.strictObject({
      provinceId: id,
      realmId: id,
      since: n,
      unitIds: z.array(id),
      interrupted: z.boolean(),
      reference: id,
    }),
  ),
  military: z.array(
    z.strictObject({
      id,
      groupKey: z.string(),
      recordIds: z.array(id),
      provinceId: id,
      realmId: id,
      unitIds: z.array(id),
      levels: n,
      since: n,
      lastDestruction: n,
      active: z.boolean(),
    }),
  ),
  revokedFunding: z.array(z.strictObject({ unitId: id, season: n.positive() })),
  collections: z.array(
    z.strictObject({
      boundaryId: id,
      season: n.positive(),
      receipts: z.array(politicalReceipt15),
      loyalty: z.array(loyalty),
      seizures: z.array(
        z.strictObject({ claimId: derivedId, realmId: id, amount: money, debits: z.array(debit) }),
      ),
      status: z.literal('pending-unified-settlement'),
    }),
  ),
});
export type PoliticalProjection15 = z.output<typeof politicsProjection15>;
export type PoliticalQuote15 = z.output<typeof politicalQuote15>;
export type PoliticalReceipt15 = z.output<typeof politicalReceipt15>;
