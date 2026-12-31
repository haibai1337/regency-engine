/** Optional Increment6 content in the existing Court journal; no clock or accounts. */
import { z } from 'zod';
import { regencyQuantityCodec as rp, nonnegativeGoldQuantityCodec as money } from './quantities.ts';
export const commerceId15 = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9][a-z0-9_-]*$/);
const id = commerceId15,
  n = z.number().int().safe().nonnegative();
export const tradeMagicOrder15Codecs = [
  z.strictObject({
    kind: z.literal('trade-route'),
    fromHoldingId: id,
    toHoldingId: id,
    bid: rp,
    transportUnitId: id.optional(),
    mode: z.enum(['land', 'sea']),
  }),
  z.strictObject({ kind: z.literal('forge-ley'), fromHoldingId: id, toHoldingId: id, bid: rp }),
  z.strictObject({
    kind: z.literal('cast-realm'),
    spellId: id,
    provinceId: id,
    additionalProvinces: z.array(id),
    unitIds: z.array(id),
    amount: rp.optional(),
    levels: n.positive().optional(),
    effectId: id.optional(),
    fortificationId: id.optional(),
    direction: z.enum(['raise', 'lower']).optional(),
    // Absent on historical orders: retain the original one-season Bless Army reducer.
    durationVersion: z.literal(2).optional(),
    // Absent on Legion orders priced before the 1.0.0.4-baseline count: retail one Skeleton.
    unitCountVersion: z.literal(2).optional(),
    // Increment 6 unit spells: Summoning type selection and Transport destination/staff.
    summonTypes: z.array(id).min(1).max(4).optional(),
    destinationId: id.optional(),
    itemInstanceId: z.string().min(1).max(100).optional(),
  }),
] as const;
export const tradeMagicRequests15Codecs = [
  z.strictObject({
    kind: z.literal('enable-commerce'),
    authorization: z.lazy(() => authorization),
  }),
  z.strictObject({
    kind: z.literal('trade-consent'),
    authorization: z.lazy(() => authorization),
    fromHoldingId: id,
    toHoldingId: id,
    allowed: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal('terminate-contract'),
    authorization: z.lazy(() => authorization),
    routeId: id,
  }),
  z.strictObject({
    kind: z.literal('source-handler'),
    authorization: z.lazy(() => authorization),
    characterId: id.nullable(),
  }),
  z.strictObject({
    kind: z.literal('reserve-transport'),
    authorization: z.lazy(() => authorization),
    unitId: id,
    reservationId: id,
    purpose: z.literal('troop-transport'),
  }),
  z.strictObject({
    kind: z.literal('release-transport'),
    authorization: z.lazy(() => authorization),
    reservationId: id,
  }),
  z.strictObject({
    kind: z.literal('freeze-commerce'),
    authorization: z.lazy(() => authorization),
    boundaryId: id,
  }),
] as const;
import { regencyAuthorization15Schema as authorization } from './regency-state15.ts';
export const access15Codec = z.strictObject({
  holdingId: id,
  owner: id,
  level: n,
  provinceId: id,
  path: z.array(id).min(1),
  leyIds: z.array(id),
  distance: n,
  surcharge: rp,
  restrictionKey: z.string(),
});
export const tradeContract15Codec = z.strictObject({
  orderId: id,
  canonicalKey: z.string(),
  otherGuildId: id,
  owners: z.tuple([id, id]),
  consentIds: z.array(id),
  path: z.array(id).min(2),
  transportUnitId: id.nullable(),
  payer: id,
});
export const tradeMagicQuote15Codec = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('trade'),
    canonicalKey: z.string(),
    fromHoldingId: id,
    toHoldingId: id,
    owners: z.tuple([id, id]),
    consentIds: z.array(id),
    path: z.array(id),
    transportUnitId: id.nullable(),
  }),
  z.strictObject({
    kind: z.literal('ley'),
    fromHoldingId: id,
    toHoldingId: id,
    path: z.array(id),
    distance: n,
  }),
  z.strictObject({
    kind: z.literal('cast'),
    spellId: id,
    effect: z.string(),
    casterLevel: n,
    access: access15Codec,
    targets: z.array(id),
    unitIds: z.array(id),
    baseRP: rp,
    extraRP: rp,
    output: money,
    provinceRP: z.array(z.strictObject({ provinceId: id, points: rp })).optional(),
    // Exact units a Legion/Summoning cast will create, or a Transport cast will move.
    units15: z.array(z.strictObject({ type: id, count: n.positive() })).optional(),
    summonGrievanceRealmId: id.optional(),
    transport15: z
      .strictObject({
        destinationId: id,
        distance: n,
        unwilling: z.boolean(),
        ownerRealmId: id,
        itemInstanceId: z.string().min(1).max(100).nullable(),
        engagement: z.boolean(),
      })
      .optional(),
  }),
]);
export const castEffect15Codec = z.strictObject({
  castId: id,
  characterId: id,
  startedSeason: n.positive(),
  expiresSeason: n.positive(),
  unitIds: z.array(id),
  remainingCollections: n.nullable(),
  magnitude: money,
  receiptKey: id,
  durationVersion: z.literal(2).optional(),
  collectionPolicy: z.literal('next-eligible').optional(),
});
const entry = z.strictObject({
  key: z.string(),
  realmId: id,
  stream: z.enum(['trade', 'virtual-guild', 'spell']),
  sourceIds: z.array(id),
  amount: money,
  effectId: id.nullable(),
});
export const commerceProjection15Codec = z.strictObject({
  version: z.literal(1),
  consents: z.array(
    z.strictObject({ canonicalKey: z.string(), realmId: id, allowed: z.boolean(), reference: id }),
  ),
  handlers: z.array(z.strictObject({ realmId: id, characterId: id.nullable(), reference: id })),
  transport: z.array(
    z.strictObject({
      id,
      realmId: id,
      unitId: id,
      purpose: z.enum(['trade', 'troop-transport']),
      orderId: id.nullable(),
      released: z.boolean(),
    }),
  ),
  collections: z.array(
    z.strictObject({
      boundaryId: id,
      seasonIndex: n.positive(),
      entries: z.array(entry),
      status: z.literal('pending-unified-settlement'),
    }),
  ),
});
export type TradeMagicQuote15 = z.output<typeof tradeMagicQuote15Codec>;
export type CommerceProjection15 = z.output<typeof commerceProjection15Codec>;
