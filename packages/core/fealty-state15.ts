import { z } from 'zod';
import { nonnegativeGoldQuantityCodec as gold, regencyQuantityCodec as rp } from './quantities.ts';
import { regencyAuthorization15Schema as authorization } from './regency-state15.ts';
const id = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9][a-z0-9_-]*$/);
export const titleOrders15 = [
  z.strictObject({ kind: z.literal('investiture'), provinceId: id, bid: rp }),
  z.strictObject({
    kind: z.literal('incorporate-domain'),
    targetRealmId: id,
    bid: rp,
    confirmed: z.literal(true),
  }),
] as const;
export const fealtyRequests15 = [
  z.strictObject({ kind: z.literal('incorporation-option'), allowed: z.boolean(), authorization }),
  z.strictObject({ kind: z.literal('fealty-pledge'), amount: rp, authorization }),
  z.strictObject({
    kind: z.literal('fealty-donation'),
    targetRealmId: id,
    amount: rp,
    authorization,
  }),
] as const;
export const titleQuote15Codec = z.strictObject({
  kind: z.enum(['investiture', 'incorporation']),
  targetRealmId: id,
  provinceIds: z.array(id),
  nonLanded: z.boolean(),
});
export const incorporation15Codec = z.strictObject({
  orderId: id,
  realmId: id,
  targetRealmId: id,
  season: z.number().int().positive(),
  provinceIds: z.array(id),
  assetIds: z.array(id),
  treasury: gold,
  retainedRP: rp,
  formerRegentId: id,
  nonLanded: z.boolean(),
});
