import { z } from 'zod';

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const sessionId = z.number().int().min(1).max(16);
// JSON payloads are additionally source-hash/replay validated by adventure-health15.
// This wire schema has no dependency on campaign dispatch, media or personal simulation.
export const adventureHealthSession15Schema = z.strictObject({
  id: sessionId,
  authority: z.literal('campaign-health-v1'),
  realmId: z.string().min(1),
  baseHash: hash,
  participant: z.json(),
  checkpoint: z.json(),
});
export const adventureHealth15Schema = z.strictObject({
  version: z.literal(1),
  world: z.json(),
  receipts: z.array(z.discriminatedUnion('status', [
    z.strictObject({ status: z.literal('discarded'), session: adventureHealthSession15Schema }),
    z.strictObject({
      status: z.literal('committed'),
      session: adventureHealthSession15Schema,
      result: z.json(),
      editorRevision: z.number().int().positive(),
    }),
  ])).max(16),
  pending: adventureHealthSession15Schema.optional(),
});
export const adventureHealthCommand15Schema = z.strictObject({
  type: z.literal('AdventureHealth15'),
  request: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('begin'), participant: hash, world: z.json() }),
    z.strictObject({ kind: z.literal('save'), id: sessionId, replay: z.json() }),
    z.strictObject({ kind: z.literal('commit'), id: sessionId, replay: z.json(), result: z.json() }),
    z.strictObject({ kind: z.literal('discard'), id: sessionId }),
  ]),
});
export type AdventureHealthCommand15 = z.infer<typeof adventureHealthCommand15Schema>;
export type AdventureHealthSession15 = z.infer<typeof adventureHealthSession15Schema>;
