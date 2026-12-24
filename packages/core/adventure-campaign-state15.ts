/** Normal-site wire data. Inspection/health contracts remain separate and unchanged. */
import { z } from 'zod';
import { regencyAuthorization15Schema as authorization } from './regency-state15';
import { partyIds, qualifiedAdventureParticipantSchema, admissionHPPolicySchema } from './adventure-participant-state';
const id = z.string().min(1).max(100).regex(/^[a-z0-9][a-z0-9_-]*$/);
const count = z.number().int().safe().nonnegative();
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const rng = count.max(0xffffffff);
export const adventureDiscovery15Codec = z.strictObject({
  version: z.literal(1), policy: z.literal('retail-season-discovery-v1'),
  catalog: z.json(), proof: z.json(), enabledSeason: count.positive(), homeRealm: id,
  available: z.array(z.union([z.literal(-1), z.literal(0), z.literal(1)])).length(26),
  counts: z.array(count).length(26),
  boundaries: z.array(z.strictObject({
    date: count, reference: z.string(), initial: z.boolean(),
    chanceRoll: count.max(99).nullable(), siteId: id.nullable(), before: rng, after: rng,
  })),
});
export const adventureCourtRequests15 = [
  z.strictObject({ kind: z.literal('adventure-enable'), authorization, catalog: z.json(), proof: z.json() }),
  z.strictObject({ kind: z.literal('adventure-checkpoint'), authorization, orderId: id,
    tick: count.max(72000), inputs: count.max(8192), digest: hash }),
] as const;
export const adventureCheckpoint15Codec = z.strictObject({ orderId: id, tick: count.max(72000), inputs: count.max(8192), digest: hash });
const party = { participant: qualifiedAdventureParticipantSchema, hpPolicy: admissionHPPolicySchema };
export const visitSites = {
  3: {siteId:'original-adventure-13', scene:'doom_mw', authority:'campaign-ruler-entrance-v3'},
  4: {siteId:'tutorial-ruidewash', scene:'tutor', authority:'campaign-ruidewash-v1'},
  5: {siteId:'original-adventure-05', scene:'nowel_kw', authority:'campaign-rose-palace-v1'},
} as const;
const visitVersion = z.union([z.literal(3),z.literal(4),z.literal(5)]);
export const adventureOrder15Codec = z.strictObject({ kind: z.literal('adventure-entrance'),
  version: visitVersion, siteId: z.enum(['original-adventure-13','tutorial-ruidewash','original-adventure-05']), scene: z.enum(['doom_mw','tutor','nowel_kw']),
  ...party }).superRefine((o,ctx)=>{
    if(o.siteId !== visitSites[o.version].siteId || o.scene !== visitSites[o.version].scene)
      ctx.addIssue({code:'custom',message:'Adventure order version and scene disagree.'});
  });
const sessionBody = {
  id: count.min(1).max(4),
  orderId: id, authorization, season: count.positive(), round: count.min(1).max(3),
  stage: z.enum(['prepared', 'entered']), baseHash: hash, checkpoint: z.json(),
  ...party,
  initialization: z.strictObject({ editorRevision: count.positive() }).optional(),
};
const session = z.strictObject({ ...sessionBody, version: visitVersion, authority: z.enum(['campaign-ruler-entrance-v3','campaign-ruidewash-v1','campaign-rose-palace-v1']) }).superRefine((s,ctx)=>{
  if(s.authority!==visitSites[s.version].authority)ctx.addIssue({code:'custom',message:'Adventure authority and version disagree.'});
});
export const adventureRun15Schema = z.strictObject({
  version: z.literal(2), worlds: z.strictObject({ nowel_kw: z.json().optional(), doom_mw: z.json().optional(), tutor: z.json().optional() }),
  receipts: z.array(z.discriminatedUnion('status', [
    z.strictObject({ status: z.literal('cancelled'), session }),
    z.strictObject({ status: z.literal('returned'), session, result: z.json(), editorRevision: count.positive().optional() }),
  ])).max(4),
  pending: session.optional(),
});
export const adventureRunCommand15Schema = z.strictObject({
  type: z.literal('AdventureRun15'), request: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('prepare-ruler'), scene: z.enum(['doom_mw','nowel_kw']).optional(), world: z.json(), members: partyIds.optional(), participant: hash, hpPolicy: admissionHPPolicySchema }),
    z.strictObject({ kind: z.literal('prepare-tutorial'), world: z.json(), members: partyIds.optional(), participant: hash, hpPolicy: admissionHPPolicySchema }),
    z.strictObject({ kind: z.literal('enter'), id: count.min(1).max(4) }),
    z.strictObject({ kind: z.literal('save'), id: count.min(1).max(4), replay: z.json() }),
    z.strictObject({ kind: z.literal('return'), id: count.min(1).max(4), replay: z.json().optional() }),
    z.strictObject({ kind: z.literal('cancel'), id: count.min(1).max(4) }),
  ]),
});
export type AdventureRunCommand15 = z.infer<typeof adventureRunCommand15Schema>;
export type AdventureRunSession15 = z.infer<typeof session>;
