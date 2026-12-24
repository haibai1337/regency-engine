/** Version-1 authored completion policy, separate from untouched Sierra unit data. */
import data from '../world-data/monster-units15.json';
import { z } from 'zod';
import type { Army, Scenario, StoredCampaign } from './schema';
import { rulingRegent } from './regents';
import { activeHoldingLevel15 } from './holding-status15';

const definitionSchema = z.object({
  icon: z.union([z.literal(25), z.literal(28), z.literal(29)]),
  nativeType: z.number().int().positive(),
  name: z.string().min(1),
  formation: z.object({ rows: z.number().int().positive(), columns: z.number().int().positive() }),
  upkeepGB: z.number().int().positive(),
  habitats: z.array(z.string()).nonempty(),
  sourceLevel: z.number().int().nonnegative(),
  fortLevel: z.number().int().nonnegative(),
  sourceAvatar: z.string().nullable(),
  referenceAvatar: z.string().optional(),
  artAttributes: z.number().int().nonnegative(),
  animation: z.string(),
  sound: z.string(),
  terrainSpeedExceptions: z.array(z.string()).optional(),
  notes: z.string(),
});
export const MONSTER_COMPLETION15 = z
  .object({
    version: z.literal(1),
    classification: z.string(),
    provider: z.object({
      eligibilityVersion: z.literal(2),
      classifications: z
        .array(
          z.object({
            regentId: z.string().min(1),
            kind: z.literal('awnsheghlien'),
          }),
        )
        .nonempty()
        .refine((rows) => new Set(rows.map((r) => r.regentId)).size === rows.length),
      bloodline: z.literal('Azrai'),
      homeTerritoryOnly: z.literal(true),
      seasonalTypeLimit: z.number().int().positive(),
      standingTypeLimit: z.number().int().positive(),
    }),
    units: z
      .array(definitionSchema)
      .length(3)
      .refine((u) => new Set(u.map((r) => r.icon)).size === 3),
  })
  .parse(data);
export function monsterDefinition15(type: string) {
  return MONSTER_COMPLETION15.units.find((u) => `pc-unit-${u.icon}` === type);
}
export function completedMonster15(unit: Army['units'][number]) {
  return unit.monsterCompletion?.version === 1 ? monsterDefinition15(unit.type) : undefined;
}
/** Old instances keep their saved/native economics; only explicitly acquired v1 troops change. */
export function militaryUpkeepGB15(
  profile: Scenario['units'][number],
  unit: Army['units'][number],
) {
  return completedMonster15(unit)?.upkeepGB ?? profile.upkeep;
}
export function monsterProvider15(s: StoredCampaign, sc: Scenario, actor: string) {
  const ruler = rulingRegent(sc, actor, s);
  const provider = MONSTER_COMPLETION15.provider;
  return (
    s.domainRules?.id === 'birthright-1.5' &&
    sc.policy?.strategicRules === 'pc-1997' &&
    provider.classifications.some((c) => c.regentId === ruler?.id && c.kind === 'awnsheghlien') &&
    ruler?.bloodline.derivation === provider.bloodline
  );
}
/** Species/provider checks; common military control, hostility and province muster cap follow. */
export function monsterRecruitmentProblem15(
  s: StoredCampaign,
  sc: Scenario,
  actor: string,
  provinceId: string,
  type: string,
): string | null {
  const rule = monsterDefinition15(type);
  if (!rule) return 'Unknown monster completion definition.';
  if (!monsterProvider15(s, sc, actor))
    return 'Monster pacts require Birthright 1.5 and an approved awnsheghlien provider with an Azrai bloodline.';
  const p = s.provinces.find((p) => p.id === provinceId);
  const original = sc.provinces.find((p) => p.id === provinceId);
  if (
    !p ||
    !original ||
    p.owner !== actor ||
    p.occupiedBy ||
    sc.initial.provinces.find((p) => p.id === provinceId)?.owner !== actor
  )
    return 'Monster pacts require uncontested sovereignty in the provider’s original home territory.';
  if (!rule.habitats.includes(original.terrain))
    return `Requires ${rule.habitats.join(' / ')} habitat.`;
  if (
    rule.sourceLevel &&
    !s.holdings.some(
      (h) =>
        h.realmId === actor &&
        h.provinceId === provinceId &&
        h.type === 'source' &&
        activeHoldingLevel15(h) >= rule.sourceLevel,
    )
  )
    return `Bound kennels require your active source ${rule.sourceLevel}.`;
  if (
    rule.fortLevel &&
    !s.fortifications?.some(
      (f) => f.realmId === actor && f.provinceId === provinceId && f.level >= rule.fortLevel,
    )
  )
    return `Bound kennels require your fort ${rule.fortLevel}.`;
  const count = s.armies
    .filter((a) => a.realmId === actor)
    .flatMap((a) => a.units)
    .filter((u) => u.type === type).length;
  if (count >= data.provider.standingTypeLimit)
    return `At most ${data.provider.standingTypeLimit} standing ${rule.name} units per domain.`;
  if (
    s.domainRules.id === 'birthright-1.5' &&
    'courtActions15' in s &&
    (s.courtActions15?.state.military?.reports ?? []).filter(
      (r) =>
        r.realmId === actor &&
        r.season === s.turn &&
        r.kind === 'muster' &&
        r.entries.some((e) => e.code === 'unit.recruited' && e.data.unit === type),
    ).length >= data.provider.seasonalTypeLimit
  )
    return `Only ${data.provider.seasonalTypeLimit} ${rule.name} pact per domain per season.`;
  return null;
}

/** The existing strategic projection uses only these verified Wyvern terrain exceptions. */
export function monsterTerrainBonus15(type: string, terrain: string) {
  return monsterDefinition15(type)?.terrainSpeedExceptions?.includes(terrain) ? 1 : 0;
}
