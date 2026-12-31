/** Exact wire extension of the existing diplomatic proposal and Court order journal. */
import { z } from 'zod';
import { nonnegativeGoldQuantityCodec as gold, regencyQuantityCodec as rp } from './quantities.ts';
const id = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9][a-z0-9_-]*$/);
export const diplomaticAsset15Codec = z.strictObject({
  kind: z.enum(['province', 'holding']),
  id,
  direction: z.enum(['offer', 'request']),
  includeArmies: z.boolean().optional(),
});
export const diplomaticOrder15Codec = z.strictObject({
  kind: z.literal('diplomacy'),
  targetRealmId: id,
  treaty: z.enum(['peace', 'pact', 'alliance', 'vassal', 'unchanged']),
  bid: rp,
  offerGold: gold,
  demandGold: gold,
  offerTribute: gold.optional(),
  demandTribute: gold.optional(),
  assets: z.array(diplomaticAsset15Codec).min(1).max(12).optional(),
});
export const diplomaticQuote15Codec = z.strictObject({
  reactionUnits: z.string().regex(/^-?(0|[1-9][0-9]*)$/),
  minimum: z.number().int().nonnegative(),
  threshold: z.number().int().min(1).max(21),
  assets: z
    .array(
      diplomaticAsset15Codec.extend({
        from: id,
        to: id,
        provinceId: id,
        level: z.number().int().nonnegative(),
        armies: z
          .array(
            z.strictObject({
              id,
              units: z
                .array(z.strictObject({ id, type: id, strength: z.number().int().min(1).max(100) }))
                .min(1),
              moved: z.boolean(),
              retreatedTurn: z.number().int().nonnegative().optional(),
              charteredTurn: z.number().int().nonnegative().optional(),
              musterValueUnits: z.string().regex(/^(0|[1-9][0-9]*)$/),
            }),
          )
          .optional(),
      }),
    )
    .min(1)
    .max(12)
    .optional(),
});
export type DiplomaticOrder15 = z.output<typeof diplomaticOrder15Codec>;
export type DiplomaticAsset15 = z.output<typeof diplomaticAsset15Codec>;
