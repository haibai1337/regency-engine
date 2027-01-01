/** Increment5 wire types. Exact finances remain exclusively in the Increment4 journal. */
import { z } from 'zod';
import { adventureOrder15Codec, adventureCourtRequests15, adventureDiscovery15Codec, adventureCheckpoint15Codec } from './adventure-campaign-state15';
import { dmToolkitSchema, realmControlMode } from './dm-toolkit-state';
import { adventureSettlementSchema } from './adventure-campaign-state15';
import { strategicItems15Codec, strategicItemRequest15Codec, itemOpportunity15Codec,
} from './strategic-items-state15.ts';
import { campaignOutcomeRequests15 } from './campaign-outcomes-state15.ts';
import { campaignEventRequests15, campaignEventsProjection15Codec,
} from './campaign-events-state15.ts';
import {
  warOrder15Codec,
  militaryRequest15Codec,
  militaryProjection15Codec,
  controllerRequests15,
  militaryRules15Codec,
  tacticalRequests15,
} from './warfare-state15.ts';
import {
  titleOrders15,
  fealtyRequests15,
  titleQuote15Codec,
  incorporation15Codec,
} from './fealty-state15.ts';
import { diplomaticOrder15Codec, diplomaticQuote15Codec } from './diplomacy-state15.ts';
import { strategicOrders15, strategicQuote15Codec } from './strategic-actions-state15.ts';
import { intelligence15Codec, spotting15Codec } from './intelligence-state15.ts';
import { characterProgress15Codec } from './character-progress-state15.ts';
import { maintenanceRequests15, maintenanceProjection15Codec } from './maintenance-state15.ts';
import { activeHoldingLevel15 } from './holding-status15.ts';
import { regencyAuthorization15Schema as authorization } from './regency-state15.ts';
import {
  politicalOrders15,
  politicalRequests15,
  politicalQuote15,
  politicsProjection15,
} from './politics-state15.ts';
import {
  tradeMagicOrder15Codecs,
  tradeMagicRequests15Codecs,
  tradeMagicQuote15Codec,
  commerceProjection15Codec,
} from './trade-magic-state15.ts';
import {
  nonnegativeGoldQuantityCodec as money,
  regencyQuantityCodec as rp,
  goldFromGB,
  goldFromGBRatio,
} from './quantities.ts';
const id = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9][a-z0-9_-]*$/);
const count = z.number().int().safe().nonnegative();
const type = z.enum(['law', 'guild', 'temple', 'source']);
export const developmentOrder15Codec = z.discriminatedUnion('kind', [
  adventureOrder15Codec,
  warOrder15Codec,
  ...titleOrders15,
  diplomaticOrder15Codec,
  ...strategicOrders15,
  ...politicalOrders15,
  ...tradeMagicOrder15Codecs,
  z.strictObject({ kind: z.literal('recruit-lieutenant'), characterId: id, provinceId: id }),
  z.strictObject({ kind: z.literal('create-holding'), provinceId: id, holdingType: type, bid: rp }),
  z.strictObject({ kind: z.literal('rule-holding'), holdingId: id, bid: rp }),
  z.strictObject({
    kind: z.literal('realm-rule'),
    targets: z.array(z.strictObject({ holdingId: id, bid: rp })).min(2),
  }),
  z.strictObject({ kind: z.literal('rule-province'), provinceId: id, bid: rp.optional() }),
  z.strictObject({ kind: z.literal('increase-court'), opportunity: z.enum(['standard', 'court']) }),
  z.strictObject({
    kind: z.literal('build-palace'),
    provinceId: id,
    opportunity: z.enum(['standard', 'court']),
  }),
]);
export const originalNPCIntent15Codec = z.strictObject({
  kind: z.literal('original-npc-intent'),
  authorization,
  delegatedPlayer: z.literal(true).optional(),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  attempts: z.number().int().min(1).max(50),
  selectorVersion: z.literal(2).optional(),
});
export const courtRequest15Codec = z.discriminatedUnion('kind', [
  ...adventureCourtRequests15,
  ...tacticalRequests15,
  z.strictObject({ kind: z.literal('toolkit-control'), realmId: z.string(), mode: realmControlMode.optional(),
  }),
  strategicItemRequest15Codec,
  ...campaignOutcomeRequests15,
  ...campaignEventRequests15,
  originalNPCIntent15Codec,
  militaryRequest15Codec,
  ...controllerRequests15,
  ...fealtyRequests15,
  z.strictObject({ kind: z.literal('diplomatic-response'), orderId: id, authorization, delegatedPlayer: z.literal(true).optional(),
  }),
  z.strictObject({ kind: z.literal('improve-diplomacy'), version: z.literal(1), orderId: id, authorization,
  }),
  z.strictObject({ kind: z.literal('npc-response'), orderId: id, authorization, delegatedPlayer: z.literal(true).optional(),
    bidTurn: id.optional(),
    strategyVersion: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  }),
  z.strictObject({ kind: z.literal('renounce-agreement'), targetRealmId: id, authorization }),
  ...maintenanceRequests15,
  ...politicalRequests15,
  ...tradeMagicRequests15Codecs,
  z.strictObject({
    kind: z.literal('reserve'),
    orderId: id,
    authorization,
    order: developmentOrder15Codec,
  }),
  z.strictObject({ kind: z.literal('commit'), orderId: id, authorization }),
  z.strictObject({ kind: z.literal('release'), orderId: id, authorization }),
  z.strictObject({ kind: z.literal('resolve'), orderId: id, authorization, rescueOwnerId: id.optional(), expedition:adventureSettlementSchema.optional() }),
  z.strictObject({ kind: z.literal('recruit-roster'), authorization }),
  z.strictObject({kind:z.literal('advance-character'), authorization,
    level:count.min(2).max(20), classId:id, ability:z.string().optional(), skill:z.string().optional(),
    feats:z.array(z.string().max(100)).max(3).optional(), spells:z.array(z.string().max(100)).max(16).optional()}),
  z.strictObject({kind:z.literal('base-equipment'), authorization, piece:z.enum(['armor','weapon']), stowed:z.boolean()}),
  z.strictObject({kind:z.literal('prepare-personal'), authorization,
    spells:z.array(z.strictObject({id:z.string().min(1).max(100),classId:id,level:count.max(9),count:count.min(1).max(100)})).max(100)}),
  z.strictObject({
    kind: z.literal('respond'),
    orderId: id,
    authorization,
    side: z.enum(['support', 'oppose']),
    holdingIds: z.array(id),
    bid: rp,
    bidTurn: id.optional(),
    goldBid: money.optional(),
    consent: z.boolean().optional(),
  }),
  z.strictObject({ kind: z.literal('end-slot'), authorization, strategyVersion: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional() }),
  z.strictObject({ kind: z.literal('seat'), authorization, provinceId: id }),
  z.strictObject({
    kind: z.literal('host-consent'),
    authorization,
    provinceId: id,
    guestRealmId: id,
    allowed: z.boolean(),
  }),
  z.strictObject({ kind: z.literal('appoint'), authorization, characterId: id, provinceId: id }),
  z.strictObject({ kind: z.literal('nominate-administrate'), authorization }),
  z.strictObject({ kind: z.literal('fund-palace'), authorization, palaceId: id }),
  z.strictObject({ kind: z.literal('fund-court'), authorization }),
  // Called only after the real future seasonal orchestrator advances turn. Never advances turn itself.
  z.strictObject({ kind: z.literal('resume-season') }),
]);
const target = z.strictObject({
  provinceId: id,
  holdingId: id.nullable(),
  holdingType: type.nullable(),
  groupKey: z.string().nullable(),
  level: count,
  dc: count,
  personalBonus: count,
  intrinsicBonus: count.optional(),
  gold: money,
  bid: rp,
  responders: z.array(id),
});
export const developmentQuote15Codec = z.strictObject({
  dmControl: z.literal(true).optional(),
  itemRulesVersion: z.literal(1).optional(),
  itemModifiers: z.array(z.string()).optional(),
  itemOpportunity: itemOpportunity15Codec.optional(),
  seasonIndex: count.positive(),
  round: count.min(1).max(3),
  realmId: id,
  characterId: id,
  standard: z.boolean(),
  courtSlots: z.array(count),
  personal: z.boolean(),
  targets: z.array(target),
  gold: money,
  rp,
  skill: z.enum(['administrate', 'diplomacy', 'none']),
  extension: tradeMagicQuote15Codec.optional(),
  political: politicalQuote15.optional(),
  diplomatic: diplomaticQuote15Codec.optional(),
  title: titleQuote15Codec.optional(),
  strategic: strategicQuote15Codec.optional(),
  recruit: z.strictObject({ characterId: id, provinceId: id, level: count.positive(), bodyguard: id }).optional(),
});
const contribution = z.strictObject({
  realmId: id,
  characterId: id,
  side: z.enum(['support', 'oppose']),
  groupKeys: z.array(z.string()),
  levels: count,
  bid: rp,
  goldBid: money.optional(),
  consent: z.boolean().optional(),
});
const outcome = z.strictObject({
  provinceId: id,
  roll: count.min(1).max(20),
  threshold: z.string().regex(/^-?(0|[1-9][0-9]*)$/),
  success: z.boolean(),
  contributions: z.array(contribution).optional(),
});
const order = z.strictObject({
  id,
  authorization,
  order: developmentOrder15Codec,
  quote: developmentQuote15Codec,
  status: z.enum(['reserved', 'committed', 'completed', 'released']),
  index: count,
  responseIndex: count,
  bidding: z.strictObject({
    stage: z.enum(['responses', 'counter', 'roll']),
    round: count,
    opposed: z.boolean(),
  }).optional(),
  contributions: z.array(contribution),
  results: z.array(outcome),
  diplomaticImprovement: z.strictObject({
    version: z.literal(1),
    status: z.enum(['revised', 'unavailable']),
    originalOrder: diplomaticOrder15Codec,
    originalQuote: developmentQuote15Codec,
  }).optional(),
  execution: z
    .strictObject({
      kind: z.enum(['trade', 'ley', 'spell', 'political', 'strategic']),
      assetIds: z.array(id),
      output: money,
    })
    .optional(),
});
// Derived during the automatic end of a slot, never supplied as player-authored targets.
const campaignPlan15Codec = z.strictObject({
  realmId: id,
  ruler: id,
  season: count.positive(),
  until: count.positive(),
  goal: z.enum(['recover', 'defend', 'consolidate', 'prepare', 'invade', 'develop', 'influence']),
  objective: id.nullable(),
  rival: id.nullable(),
  provinces: count,
  units: count,
  neighbours: z.array(z.strictObject({ realmId: id, provinces: count })).max(64),
});
export type CampaignPlan15 = z.output<typeof campaignPlan15Codec>;
export const courtProjection15Codec = z.strictObject({
  idleWars: z.array(z.strictObject({ a: id, b: id, seasons: count.min(1).max(7) })).optional(),
  campaigns: z.array(campaignPlan15Codec).max(64).optional(),
  adventures: adventureDiscovery15Codec.optional(),
  adventuresDisabled: z.literal(true).optional(),
  adventureCheckpoints: z.array(adventureCheckpoint15Codec).optional(),
  toolkit: dmToolkitSchema.optional(),
  strategicItems: strategicItems15Codec.optional(),
  characterProgress: characterProgress15Codec.optional(),
  intelligence: intelligence15Codec.optional(),
  spotting: spotting15Codec.optional(),
  campaignEvents: campaignEventsProjection15Codec.optional(),
  originalAI: z
    .strictObject({
      version: z.literal(1),
      fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
      realms: z.array(
        z.strictObject({
          realmId: id,
          mode: count.max(48),
          oldEnemy: id.nullable(),
          season: count.positive(),
          round: count.min(1).max(3),
          tried: z.array(count.max(99)).max(100),
          selected: count.max(81).nullable(),
          index: count.max(99).nullable(),
          target: id.nullable(),
          attempts: count.max(50),
          passedOnce: z.boolean(),
        }),
      ),
    })
    .optional(),
  military: militaryProjection15Codec.optional(),
  militaryRules15: militaryRules15Codec.optional(),
  incorporations: z.array(incorporation15Codec).optional(),
  maintenance: maintenanceProjection15Codec.optional(),
  politics: politicsProjection15.optional(),
  commerce: commerceProjection15Codec.optional(),
  seasonIndex: count.positive(),
  awaitingMaintenance: z.boolean(),
  courts: z.array(
    z.strictObject({
      realmId: id,
      level: count,
      seat: id.nullable(),
      grandfather: z.boolean(),
      fundedThroughSeason: count,
      actionLevels: z.array(z.strictObject({ ordinal: count, level: count })),
      upkeepLevels: z.array(z.strictObject({ seasonIndex: count, level: count })),
    }),
  ),
  consents: z.array(
    z.strictObject({ provinceId: id, hostRealmId: id, guestRealmId: id, allowed: z.boolean() }),
  ),
  palaces: z.array(
    z.strictObject({
      id,
      realmId: id,
      provinceId: id,
      level: count,
      fundedSeason: count,
      fundedLevel: count,
      builds: z.array(
        z.strictObject({
          orderId: id,
          builtSeason: count,
          dueOrdinal: count,
          completed: z.boolean(),
        }),
      ),
    }),
  ),
  appointments: z.array(
    z.strictObject({
      realmId: id,
      characterId: id,
      deploymentId: id,
      reference: id,
      seasonIndex: count.positive(),
    }),
  ),
  orders: z.array(order),
  endedSlots: z.array(
    z.strictObject({ seasonIndex: count.positive(), round: count.min(1).max(3), realmId: id }),
  ),
  nominations: z.array(
    z.strictObject({
      realmId: id,
      characterId: id,
      seasonIndex: count.positive(),
      reference: id,
      status: z.literal('pending-maintenance'),
    }),
  ),
});
export const courtEvent15Codec = z.strictObject({
  // 8 Nov: an NPC's original-AI decision and the action it leads to form one event; the
  // decision is reduced first. Standalone decision events (older journals) remain valid.
  npcIntent: originalNPCIntent15Codec.optional(),
  characterRevision: count.optional(),
  strategicItemsVersion: z.literal(1).optional(),
  lifecycleVersion: z.literal(1).optional(),
  // Increment 6: end-of-round encounters, own occupation, staged pillage and controller slots.
  militaryVersion: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]).optional(),
  // 4 Nov: payroll settles its own reservation; the first such event settles older ones.
  payrollVersion: z.literal(1).optional(),
  id,
  seasonIndex: count.positive(),
  round: count.min(1).max(3),
  resourceEventCount: count,
  request: courtRequest15Codec,
});
export type DevelopmentOrder15 = z.output<typeof developmentOrder15Codec>;
export type MilitaryVersion15 = NonNullable<z.output<typeof courtEvent15Codec>['militaryVersion']>;
export type CourtRequest15 = z.output<typeof courtRequest15Codec>;
export type OriginalNPCIntent15 = z.output<typeof originalNPCIntent15Codec>;
export type DevelopmentQuote15 = z.output<typeof developmentQuote15Codec>;
export type CourtProjection15 = z.output<typeof courtProjection15Codec>;
export const courtExtraActions15 = (c: number) => {
  if (!Number.isSafeInteger(c) || c < 0) throw new Error('Invalid Court level');
  return c < 3 ? 0 : c < 5 ? 1 : c === 5 ? 2 : c < 8 ? 3 : c < 10 ? 4 : 5;
};
export const actionOrdinal15 = (season: number, round: number) => {
  const ordinal = (season - 1) * 3 + round - 1;
  if (
    !Number.isSafeInteger(ordinal) ||
    season < 1 ||
    !Number.isInteger(round) ||
    round < 1 ||
    round > 3
  )
    throw new Error('Invalid action round/season');
  return ordinal;
};
type CourtContext = {
  turn: number;
  domainTurn?: { round: number };
  provinces: readonly {
    id: string;
    owner: string;
    level: number;
    occupiedBy?: string | null;
    militaryContested?: boolean;
  }[];
  holdings: readonly {
    provinceId: string;
    realmId: string;
    level: number;
    contested?: boolean;
    destroyed?: boolean;
  }[];
  courtActions15?: { state: CourtProjection15 };
};
export function legalCourtSeat15(s: CourtContext, realmId: string, provinceId: string): boolean {
  const p = s.provinces.find((p) => p.id === provinceId);
  if (!p || p.militaryContested || (p.occupiedBy && p.occupiedBy !== realmId)) return false;
  if (p.owner === realmId) return true;
  return (
    s.holdings.some(
      (h) =>
        h.realmId === realmId &&
        h.provinceId === provinceId &&
        activeHoldingLevel15(h) > 0 &&
        !h.contested &&
        !h.destroyed,
    ) &&
    !!s.courtActions15?.state.consents.some(
      (c) =>
        c.provinceId === provinceId &&
        c.hostRealmId === p.owner &&
        c.guestRealmId === realmId &&
        c.allowed,
    )
  );
}
export function courtQuote15(s: CourtContext, realmId: string) {
  const c = s.courtActions15?.state.courts.find((c) => c.realmId === realmId);
  if (!c) throw new Error('Explicit court/action initialization required');
  const legal = !!c.seat && legalCourtSeat15(s, realmId, c.seat),
    p = s.provinces.find((p) => p.id === c.seat);
  const palaceLevel = s
    .courtActions15!.state.palaces.filter(
      (a) => a.realmId === realmId && a.provinceId === c.seat && a.fundedSeason === s.turn,
    )
    .reduce((n, a) => n + Math.min(a.level, a.fundedLevel), 0);
  const capacity = legal ? p!.level + palaceLevel : c.grandfather && c.seat === null ? 1 : 0;
  const effective = c.fundedThroughSeason >= s.turn ? Math.min(c.level, capacity) : 0;
  const ordinal = actionOrdinal15(s.turn, s.domainTurn?.round ?? 1);
  const actionLevel = [...c.actionLevels].reverse().find((x) => x.ordinal <= ordinal)?.level ?? 0;
  const upkeepLevel =
    [...c.upkeepLevels].reverse().find((x) => x.seasonIndex <= s.turn)?.level ?? 0;
  return {
    realmId,
    paidLevel: c.level,
    effectiveLevel: effective,
    seat: c.seat,
    legalSeat: legal,
    capacity,
    fundedPalaceLevel: palaceLevel,
    extraActions: courtExtraActions15(Math.min(actionLevel, effective)),
    upkeep: goldFromGB(BigInt(upkeepLevel)),
    nextSeasonUpkeep: goldFromGB(BigInt(c.level)),
    grandfather: c.grandfather && c.seat === null,
  };
}
export const palaceUpkeep15 = (level: number) => {
  if (!Number.isSafeInteger(level) || level < 0) throw new Error('Invalid palace level');
  return goldFromGBRatio(BigInt(level), 2n);
};

/** Priced derived assets only. No fabricated opening palace or additional ordinary port bill. */
export function courtCostProjection15(s: CourtContext) {
  const p = s.courtActions15?.state;
  if (!p) return { courtLevels: [], infrastructure: [] };
  return {
    courtLevels: p.courts.map((c) => ({
      realmId: c.realmId,
      level: [...c.upkeepLevels].reverse().find((x) => x.seasonIndex <= s.turn)?.level ?? 0,
      sourceId: `court15-${c.realmId}`,
    })),
    infrastructure: p.palaces
      .filter((a) => a.level > 0)
      .map((a) => ({
        id: a.id,
        realmId: a.realmId,
        kind: 'palace' as const,
        sourceIds: [a.id],
        reference: 'F01-A runtime palace',
        seasonalUpkeep: palaceUpkeep15(a.level),
        evidence: 'recorded-contract' as const,
        paid: true, // The capital asset exists; seasonal support is separately recorded below.
        administrateBase: palaceUpkeep15(
          a.fundedSeason === s.turn ? Math.min(a.fundedLevel, a.level) : 0,
        ),
        supported: legalCourtSeat15(s, a.realmId, a.provinceId),
      })),
  };
}
