import { z } from 'zod';
import { campaignEventOptionsSchema, campaignDifficultySchema } from './schema.ts';
import { nonnegativeGoldQuantityCodec as gold, regencyQuantityCodec as rp } from './quantities.ts';
const id = z.string().min(1).max(240);
export const campaignResource15Codec = z.strictObject({
  realmId: id,
  source: id,
  goldCredit: gold,
  goldDebit: gold,
  rpCredit: rp,
});
export const campaignEventRequests15 = [
  z.strictObject({ kind: z.literal('campaign-events') }),
  z.strictObject({
    kind: z.literal('campaign-options'),
    options: z.lazy(() => campaignEventOptionsSchema).optional(),
    difficulty: z.lazy(() => campaignDifficultySchema).optional(),
  }),
  z.strictObject({ kind: z.literal('campaign-scene'), stage: z.number().int().min(1).max(3) }),
] as const;
export const campaignEventsProjection15Codec = z.strictObject({
  version: z.literal(1),
  boundaries: z.array(
    z.strictObject({
      season: z.number().int().positive(),
      eventId: id,
      resources: z.array(campaignResource15Codec),
    }),
  ),
  takeovers: z.array(
    z.strictObject({
      season: z.number().int().positive(),
      realmId: id,
      targetRealmId: id,
      assetIds: z.array(id),
    }),
  ),
});
