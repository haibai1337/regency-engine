import { z } from 'zod';

const id = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9][a-z0-9_-]*$/);
const count = z.number().int().safe().nonnegative();
export const intelligence15Codec = z.strictObject({
  version: z.literal(1),
  missions: z.array(
    z.strictObject({
      id,
      realmId: id,
      characterId: id,
      kind: z.enum(['spy', 'scry']),
      provinceId: id,
      season: count.positive(),
      round: count.min(1).max(3),
      success: z.boolean(),
      units: z.array(
        z.strictObject({
          unitId: id,
          armyId: id,
          realmId: id,
          provinceId: id,
          type: id,
          strength: count.min(1).max(100),
          blessed: z.boolean(),
          moved: z.boolean(),
          payroll: z.enum(['auto', 'gold', 'regency', 'unpaid']),
          marches: count,
          supportSeason: count,
        }),
      ),
    }),
  ),
  deaths: z.array(
    z.strictObject({
      id,
      characterId: id,
      realmId: id,
      provinceId: id,
      deploymentId: id,
      season: count.positive(),
      round: count.min(1).max(3),
      ruler: z.boolean(),
      cause: z.enum(['duel', 'blocked-retreat']).optional(),
      successorId: id.optional(),
      successionVersion: z.literal(2).optional(),
      landChoice: z.strictObject({
        deploymentId: id,
        provinceId: id,
        allies: z.array(id),
      }).optional(),
    }),
  ),
});
export type Intelligence15 = z.output<typeof intelligence15Codec>;
