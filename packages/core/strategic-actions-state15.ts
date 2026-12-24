/** Additional original domain actions in the existing Court wire format. */
import { z } from 'zod';
import { regencyQuantityCodec as rp, nonnegativeGoldQuantityCodec as gold } from './quantities.ts';
const id = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9][a-z0-9_-]*$/);
const n = z.number().int().safe().nonnegative();
export const strategicOrders15 = [
  z.strictObject({ kind: z.literal('fortify'), provinceId: id }),
  z.strictObject({ kind: z.literal('build-road'), from: id, to: id }),
  z.strictObject({
    kind: z.literal('agitate'),
    targets: z
      .array(
        z.strictObject({
          provinceId: id,
          direction: z.enum(['raise', 'lower']),
          bid: rp,
          goldBid: gold,
        }),
      )
      .min(1)
      .max(206),
  }),
  z.strictObject({ kind: z.literal('assassinate'), unitId: id, bid: rp }),
  z.strictObject({ kind: z.literal('spy-units'), provinceId: id, targetRealmId: id, bid: rp }),
  z.strictObject({ kind: z.literal('assassinate-character'), characterId: id, bid: rp }),
] as const;
export const strategicQuote15Codec = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('fortify'),
    fortId: id.nullable(),
    targetLevel: n,
    constructionRoll: n.min(1).max(6),
    spentGB: n.min(1).max(6),
  }),
  z.strictObject({ kind: z.literal('build-road') }),
  z.strictObject({ kind: z.literal('agitate'), baseRP: rp }),
  z.strictObject({ kind: z.literal('spy-units'), provinceId: id, targetRealmId: id, guildLevel: n }),
  z.strictObject({ kind: z.literal('assassinate-character'), characterId: id,
    deploymentId: id, targetRealmId: id, targetLevel: n.positive(), guildLevel: n }),
  z.strictObject({
    kind: z.literal('assassinate'),
    unitId: id,
    targetRealmId: id,
    targetMusterGB: n,
    characterLevel: n.positive(),
  }),
]);
export type StrategicOrder15 = z.output<(typeof strategicOrders15)[number]>;
export type StrategicQuote15 = z.output<typeof strategicQuote15Codec>;
