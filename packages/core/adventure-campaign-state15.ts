/** Normal-site wire data. Inspection/health contracts remain separate and unchanged. */
import { expeditions, seaward } from './adventure-expeditions';
import { z } from 'zod';
import { regencyAuthorization15Schema as authorization } from './regency-state15';
import { partyIds, qualifiedAdventureParticipantSchema, admissionHPPolicySchema } from './adventure-participant-state';
export const VISIT_LIMIT = 128;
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
  z.strictObject({ kind: z.literal('adventure-policy'), authorization, enabled: z.boolean() }),
  z.strictObject({ kind: z.literal('adventure-checkpoint'), authorization, orderId: id,
    tick: count.max(72000), inputs: count.max(8192), digest: hash }),
] as const;
export const adventureCheckpoint15Codec = z.strictObject({ orderId: id, tick: count.max(72000), inputs: count.max(8192), digest: hash });
const party = { participant: qualifiedAdventureParticipantSchema, hpPolicy: admissionHPPolicySchema };
export const visitSites = {
  3: {siteId:'original-adventure-13', scene:'doom_mw', authority:'campaign-ruler-entrance-v3'},
  4: {siteId:'tutorial-ruidewash', scene:'tutor', authority:'campaign-ruidewash-v1'},
  5: {siteId:'original-adventure-05', scene:'nowel_kw', authority:'campaign-rose-palace-v1'},
  6: expeditions.BLACK_PW,
  7: expeditions.BINDI_MW,
  8: expeditions.ANSIE_TW,
  9: expeditions.CAERL_KW,
  10: expeditions.ILIEN_MW,
  11: expeditions.STORM_KW,
  12: expeditions.BRAEM_MW,
  13: expeditions.AEREL_MW,
  14: expeditions.FALCOMW,
  15: expeditions.FELLP_KW,
  16: expeditions.RHOUB_KW,
  17: expeditions.SPIDFELL,
  18: expeditions.HAES_KW,
  19: expeditions.MOONS_KW,
  20: expeditions.LOFTO_MW,
  21: expeditions.ROURV_MW,
  22: expeditions.CALRI_KW,
  23: expeditions.SONNE_KW,
  24: expeditions.ENDIE_MW,
  25: expeditions.BORD_KG,
  26: expeditions.BARRO_MW,
  27: expeditions.WINTE_XX,
  28: expeditions.SHADC_MW,
  29: expeditions.SHADG_TW,
  30: seaward,
} as const;
const visitCatalog = Object.values(visitSites);
const visitVersion = z.literal([3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30]);
const normalScenes = visitCatalog.flatMap(site => site.scene === 'tutor' ? [] : [site.scene]);
export const adventureOrder15Codec = z.strictObject({ kind: z.literal('adventure-entrance'),
  version: visitVersion, siteId: z.enum(visitCatalog.map(s=>s.siteId)), scene: z.enum(visitCatalog.map(s=>s.scene)),
  ...party }).superRefine((o,ctx)=>{
    if(o.siteId !== visitSites[o.version].siteId || o.scene !== visitSites[o.version].scene)
      ctx.addIssue({code:'custom',message:'Adventure order version and scene disagree.'});
  });
const sessionBody = {
  id: count.min(1).max(VISIT_LIMIT),
  orderId: id, authorization, season: count.positive(), round: count.min(1).max(3),
  stage: z.enum(['prepared', 'entered']), baseHash: hash, checkpoint: z.json(),
  ...party,
  initialization: z.strictObject({ editorRevision: count.positive() }).optional(),
};
const session = z.strictObject({ ...sessionBody, version: visitVersion, authority: z.enum(visitCatalog.map(s=>s.authority)) }).superRefine((s,ctx)=>{
  if(s.authority!==visitSites[s.version].authority)ctx.addIssue({code:'custom',message:'Adventure authority and version disagree.'});
});
export const adventureSettlementSchema=z.strictObject({
  claims:z.array(id).max(8192),
  study:z.array(z.strictObject({id,source:id,spells:z.array(z.strictObject({
    id:z.string().min(1).max(100).regex(/^[a-z][a-z ']*$/),level:count.min(1).max(9),classId:z.literal('wizard')
  })).min(1).max(5)})).max(4096).optional(),
  shares:z.array(z.strictObject({id,killXP:count,questXP:count,goldXP:count,gp:count,banked:count,lethal:z.boolean()})).max(4),
  awards:z.array(z.strictObject({ownerId:id,instanceId:id,sourceIndex:count,nativeType:count,originalItemId:count,charges:count.nullable(),worn:z.literal(true).optional()})).max(4096),
  equipment:z.array(z.strictObject({id,ownerId:id,charges:count.nullable(),worn:z.boolean(),consumed:z.boolean()})).max(4000),
});
export type AdventureSettlement15=z.infer<typeof adventureSettlementSchema>;
export const adventureRun15Schema = z.strictObject({
  version: z.literal(2), worlds: z.strictObject({ seaward: z.json().optional(), endie_mw:z.json().optional(), bord_kg:z.json().optional(), barro_mw:z.json().optional(), winte_xx:z.json().optional(), shadc_mw:z.json().optional(), shadg_tw:z.json().optional(), sonne_kw:z.json().optional(), calri_kw:z.json().optional(), rourv_mw:z.json().optional(), lofto_mw:z.json().optional(), moons_kw:z.json().optional(), haes_kw:z.json().optional(), braem_mw:z.json().optional(), aerel_mw:z.json().optional(), falcomw:z.json().optional(), fellp_kw:z.json().optional(), rhoub_kw:z.json().optional(), spidfell:z.json().optional(), storm_kw:z.json().optional(), ilien_mw:z.json().optional(), caerl_kw:z.json().optional(), ansie_tw:z.json().optional(), bindi_mw:z.json().optional(), black_pw:z.json().optional(), nowel_kw: z.json().optional(), doom_mw: z.json().optional(), tutor: z.json().optional() }),
  receipts: z.array(z.discriminatedUnion('status', [
    z.strictObject({ status: z.literal('cancelled'), session }),
    z.strictObject({ status: z.literal('returned'), session, result: z.json(),
      settlement: adventureSettlementSchema,
      reward: z.strictObject({ ownerId:id, instanceId:id, nativeType:count, originalItemId:count, sourceIndex:count }).optional(),
      editorRevision: count.positive().optional() }),
  ])).max(VISIT_LIMIT),
  pending: session.optional(),
});
export const adventureRunCommand15Schema = z.strictObject({
  type: z.literal('AdventureRun15'), request: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('prepare-ruler'), scene: z.enum(normalScenes).optional(), world: z.json(), members: partyIds.optional(), participant: hash, hpPolicy: admissionHPPolicySchema }),
    z.strictObject({ kind: z.literal('prepare-tutorial'), world: z.json(), members: partyIds.optional(), participant: hash, hpPolicy: admissionHPPolicySchema }),
    z.strictObject({ kind: z.literal('enter'), id: count.min(1).max(VISIT_LIMIT) }),
    z.strictObject({ kind: z.literal('save'), id: count.min(1).max(VISIT_LIMIT), replay: z.json() }),
    z.strictObject({ kind: z.literal('return'), id: count.min(1).max(VISIT_LIMIT), replay: z.json().optional() }),
    z.strictObject({ kind: z.literal('cancel'), id: count.min(1).max(VISIT_LIMIT) }),
  ]),
});
export type AdventureRunCommand15 = z.infer<typeof adventureRunCommand15Schema>;
export type AdventureRunSession15 = z.infer<typeof session>;
