import { z } from 'zod';
import { regencyAuthorization15Schema as authorization } from './regency-state15.ts';
import { nonnegativeGoldQuantityCodec as gold } from './quantities.ts';
import { CAMPAIGN_COMBAT_CONTRACT, FIELD_CAMPAIGN_CONTRACT, combatReplaySchema, encounterSchema } from './tactical-combat.ts';
const id = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9][a-z0-9_-]*$/);
const count = z.number().int().safe().nonnegative();
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const battleRef = { engagementId: id, fingerprint: digest };
// The development roster can never be stored as a pending campaign battle.
const campaignEncounter = encounterSchema.refine((e) => e.version === 3 || e.version === 8);
const campaignReplay = combatReplaySchema.refine(
  (r) => r.version === 8
    ? r.encounter.version === 8 && r.contract === FIELD_CAMPAIGN_CONTRACT &&
      r.inputs.every(({command})=>!['ai','home-ai','cast'].includes(command.kind))
    : r.version === 3 && r.encounter.version === 3 && r.contract === CAMPAIGN_COMBAT_CONTRACT &&
      r.inputs.every(({ command }) => command.kind !== 'home-ai' && command.kind !== 'ai'
        && command.kind !== 'magic' && command.kind !== 'group-move' && command.kind !== 'group-stop'),
);
export const tacticalRequests15 = [
  z.strictObject({
    kind: z.literal('battle-policy'),
    battleVersion:z.literal(8).optional(),
    authorization,
    enabled: z.boolean(),
    cards: z.array(z.number().int().min(0).max(4)).length(693).optional(),
  }),
  z.strictObject({ kind: z.literal('battle-auto'), authorization, ...battleRef }),
  z.strictObject({
    kind: z.literal('battle-save'),
    authorization,
    ...battleRef,
    replay: campaignReplay,
  }),
  z.strictObject({
    kind: z.literal('battle-complete'),
    authorization,
    ...battleRef,
    replay: campaignReplay,
  }),
] as const;
const tacticalCampaign = z.strictObject({
  battleVersion:z.literal(8).optional(),
  version: z.literal(1),
  enabled: z.boolean(),
  cards: z.array(z.number().int().min(0).max(4)).length(693),
  roundEnd: z.string().optional(),
  pending: z
    .strictObject({
      ...battleRef,
      realmId: id,
      encounter: campaignEncounter,
      replay: campaignReplay,
    })
    .optional(),
  receipts: z.array(
    z.strictObject({
      ...battleRef,
      method: z.enum(['auto', 'tactical']),
      replayDigest: digest.optional(),
      units: z
        .array(
          z.strictObject({
            id,
            before: count.max(100),
            after: count.max(100),
            mergedInto: id.nullable(),
          }),
        )
        .optional(),
    }),
  ),
});
export const warOrder15Codec = z.strictObject({
  kind: z.literal('declare-war'),
  targetRealmId: id,
});
export const militaryAction15Codec = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('muster'), provinceId: id, unitType: id,
    // A province has at most fifteen muster slots per season, including the first unit.
    additionalUnitTypes: z.array(id).min(1).max(14).optional(),
  }),
  z.strictObject({ kind: z.literal('march'), armyId: id, destination: id }),
  z.strictObject({ kind: z.literal('travel'), armyId: id, destination: id }),
  z.strictObject({ kind: z.literal('withdraw'), armyId: id, destination: id }),
  z.strictObject({
    kind: z.literal('split'),
    armyId: id,
    unitIds: z.array(id).max(15),
    characterIds: z.array(id).max(15).optional(),
  }),
  z.strictObject({ kind: z.literal('join'), armyId: id, otherArmyId: id }),
  z.strictObject({ kind: z.literal('disband'), armyId: id, unitId: id }),
  z.strictObject({
    kind: z.literal('fund'),
    armyId: id,
    coverage: z.enum(['current', 'next']).optional(),
  }),
  z.strictObject({ kind: z.literal('besiege'), armyId: id, fortId: id }),
  // Increment 6: CD §§113-117 own-province occupation and staged pillage.
  z.strictObject({ kind: z.literal('occupy-own'), provinceId: id }),
  z.strictObject({ kind: z.literal('release-own'), provinceId: id }),
  z.strictObject({ kind: z.literal('pillage'), provinceId: id }),
  // CD §036 Chalice of the Dead: one Skeleton for 1 GB during a muster action.
  z.strictObject({ kind: z.literal('chalice-muster'), provinceId: id }),
  // MAPAI.CPP DoNPCAction ACTION_MUSTER_CSKL/CSPD (native action identities 62/63).
  z.strictObject({
    kind: z.literal('native-muster'),
    provinceId: id,
    nativeAction: z.union([z.literal(62), z.literal(63)]),
  }),
]);
export const militaryRequest15Codec = z.strictObject({
  kind: z.literal('military'),
  authorization,
  action: militaryAction15Codec,
});
/** MONSTERS/Chaos special-controller slot: free movement only, never ordinary Court actions. */
export const controllerRequests15 = [
  z.strictObject({
    kind: z.literal('controller-military'),
    realmId: id,
    action: z.strictObject({ kind: z.literal('march'), armyId: id, destination: id }),
  }),
  z.strictObject({ kind: z.literal('controller-end'), realmId: id }),
] as const;
const engagement = z.strictObject({
  id,
  armyId: id,
  realmId: id,
  provinceId: id,
  // Magical arrivals and stationary forces retreat along their own legal borders.
  from: id.nullable(),
  season: count.positive(),
  round: count.min(1).max(3),
  reference: id,
  origin: z.enum(['march', 'controller', 'transport', 'summon', 'stationary']),
  status: z.enum(['pending', 'resolved', 'void']),
});
const pillage = z.strictObject({
  id,
  provinceId: id,
  realmId: id,
  orderedSeason: count.positive(),
  collectionSeason: count.positive(),
  status: z.enum(['staged', 'collected', 'applied', 'lapsed']),
  units: count,
  loot: gold,
  levelBefore: count.nullable(),
});
export const militaryProjection15Codec = z.strictObject({
  tactical: tacticalCampaign.optional(),
  funding: z.array(
    z.strictObject({
      unitId: id,
      realmId: id,
      season: z.number().int().positive(),
      amount: gold,
      reference: id,
    }),
  ),
  reports: z.array(
    z.strictObject({
      id,
      realmId: id,
      season: z.number().int().positive(),
      kind: z.string(),
      armyId: id.nullable(),
      battle: z.strictObject({
        method: z.enum(['auto', 'tactical']),
        attackers: z.array(id).min(1),
        defenders: z.array(id).min(1),
      }).optional(),
      from: id.nullable(),
      to: id.nullable(),
      gold,
      entries: z.array(
        z.strictObject({
          code: z.string(),
          data: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
        }),
      ),
    }),
  ),
  engagements: z.array(engagement).optional(),
  pillages: z.array(pillage).optional(),
});
/** Activated by the first newly stamped Court event; earlier history keeps immediate marches. */
export const militaryRules15Codec = z.strictObject({
  version: z.union([z.literal(1), z.literal(2)]),
  since: count,
});
export type MilitaryAction15 = z.output<typeof militaryAction15Codec>;
export type Engagement15 = z.output<typeof engagement>;
export type Pillage15 = z.output<typeof pillage>;
