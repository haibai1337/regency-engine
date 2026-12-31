import { z } from 'zod';
const id = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9][a-z0-9_-]*$/);
const n = z.number().int().safe().nonnegative();
export const characterProgress15Codec = z.strictObject({
  version: z.literal(1),
  rosters: z.array(
    z.strictObject({ realmId: id, season: n.positive(), characterIds: z.array(id).max(8) }),
  ),
  hires: z.array(
    z.strictObject({
      orderId: id,
      realmId: id,
      characterId: id,
      deploymentId: id,
      provinceId: id,
      season: n.positive(),
      level: n.positive(),
      bodyguard: id,
    }),
  ),
  awards: z.array(
    z.strictObject({
      orderId: id,
      targetIndex: n,
      characterId: id,
      realmId: id,
      season: n.positive(),
      round: n.min(1).max(3),
      category: z.string(),
      amount: n.positive(),
    }),
  ),
  purses: z.array(z.strictObject({characterId:id, gp:n, collected:n})).optional(),
  training: z.array(z.strictObject({characterId:id, level:n, classId:id})).optional(),
  pending: z.array(
    z.strictObject({
      characterId: id,
      reviewedLevel: n.positive(),
      eligibleLevel: n.positive(),
      earnedXP: n,
    }),
  ),
});
export type CharacterProgress15 = z.output<typeof characterProgress15Codec>;
