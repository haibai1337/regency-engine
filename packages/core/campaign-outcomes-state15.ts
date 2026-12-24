import { z } from 'zod';

const id = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9][a-z0-9_-]*$/);
const count = z.number().int().safe().nonnegative();
export const empireScore15Codec = z.strictObject({
  sovereign: count,
  vassals: count,
  fullAlliances: count,
  permissiveAlliances: count,
  conquest: count,
  relics: count.optional(),
  total: count,
});
export type EmpireScore15 = z.output<typeof empireScore15Codec>;
export const campaignOutcomes15Codec = z.strictObject({
  version: z.literal(1),
  results: z.array(
    z.strictObject({
      id,
      kind: z.enum(['victory', 'defeat']),
      reason: z.enum(['empire', 'domain-eliminated', 'regent-death']),
      realmId: id,
      rulerId: id,
      season: count.positive(),
      round: count.min(1).max(3),
      difficulty: z.enum(['easy', 'medium', 'hard']),
      target: z.union([z.literal(300), z.literal(400), z.literal(500)]),
      score: empireScore15Codec,
    }),
  ),
  continuations: z.array(
    z.strictObject({
      id,
      resultId: id,
      season: count.positive(),
      round: count.min(1).max(3),
    }),
  ),
  eliminations: z.array(z.strictObject({ id, realmId: id, season: count.positive() })),
});
export const campaignOutcomeRequests15 = [
  z.strictObject({ kind: z.literal('campaign-outcome') }),
  z.strictObject({ kind: z.literal('continue-empire') }),
] as const;

/** CD RULES.TXT §§034/503. Difficulty and management/rules profile are separate settings. */
export const empireTarget15 = (difficulty: 'easy' | 'medium' | 'hard'): 300 | 400 | 500 =>
  (({ easy: 300, medium: 400, hard: 500 }) as const)[difficulty];
