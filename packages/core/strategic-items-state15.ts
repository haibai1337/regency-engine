import { z } from 'zod';

const id = z.string().min(1).max(100);
const count = z.number().int().safe().nonnegative();
export const strategicItem15Codec = z.strictObject({
  id,
  originalItemId: count,
  originalOwnerId: id,
  sourceIndex: count,
  ownerId: id,
  worn: z.boolean().nullable(),
  quick: count.min(1).max(6).optional(),
  charges: count.nullable(),
  consumed: z.boolean(),
});
export const strategicItems15Codec = z.strictObject({
  editorRevision:count.optional(),
  editorBackups:z.array(z.strictObject({characterId:id,instances:z.array(strategicItem15Codec)})).optional(),
  version: z.literal(1),
  instances: z.array(strategicItem15Codec),
  packs:z.array(id).optional(),
  learnedSpells: z.array(
    z.strictObject({ characterId: id, spellId: id, originalItemId: count, instanceId: id }),
  ),
  sightings: z.array(
    z.strictObject({
      realmId: id,
      unitId: id,
      characterId: id,
      season: count.positive(),
      round: count.min(1).max(3),
    }),
  ),
});
export const itemOpportunity15Codec = z.strictObject({
  instanceId: id,
  originalItemId: count,
  kind: z.enum(['forge', 'magic', 'action']),
});
export const strategicItemRequest15Codec = z.strictObject({
  kind: z.literal('strategic-item'),
  authorization: z.strictObject({
    realmId: id,
    characterId: id,
    mode: z.enum(['basic', 'advanced', 'expert']),
    kind: z.enum(['selected-policy', 'confirmation', 'order']),
    reference: z.string().min(1).max(240),
  }),
  instanceId: id,
  operation: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('transfer'), recipientId: id }),
    z.strictObject({ kind: z.literal('wear'), worn: z.boolean() }),
    z.strictObject({ kind: z.literal('use') }),
    z.strictObject({kind:z.literal('quick'),slot:count.max(6)}),
    z.strictObject({kind:z.literal('drop')}),
  ]),
});
export type StrategicItem15 = z.output<typeof strategicItem15Codec>;
export type ItemOpportunity15 = z.output<typeof itemOpportunity15Codec>;
