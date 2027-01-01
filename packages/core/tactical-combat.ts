import { z } from 'zod';
import { planTacticalSide, type TacticalPlan } from './tactical-ai';
import { randomInt } from './random';
import { tacticalCharacterSchema } from './tactical-character-state';
import {
  type BattleCommander,
  createCommander,
  refreshLeadership,
  copyCommander,
  checkAttachments,
  leadershipRatings,
  magicError,
  battleExperience,
  characterOutcome,
  officerCasualty,
  chooseMagic,
  enterField,
  magicSchema,
} from './tactical-commanders';
import { resolveTacticalMagic, tacticalMagicDefense, tacticalMagicProfile } from './tactical-magic';
import { fearDC15, fearSaveBonus15, savesAgainstFear15 } from './blood-abilities15';
import {
  isTacticalScene,
  tacticalLayout,
  terrainAt,
  terrainRate,
  terrainCharge,
  terrainRatings,
  terrainRoute,
  routeTicks,
} from './tactical-terrain';
import { COMBAT_PROFILES, hasFieldMajority, resistsCombatMorale } from './tactical-profiles';
export { COMBAT_PROFILES, resistsCombatMorale } from './tactical-profiles';
import {
  cellPosition,
  neighbours,
  validCell,
  NAVIGATION_FINGERPRINT,
  type Side,
  type MovementUnit,
} from './tactical-movement';

/** Independently implemented P2-D contract. Evidence/HD differences are recorded in
 * docs/original/MILITARY.md and docs/systems/TACTICAL_COMBAT.md. No campaign imports. */
export const COMBAT_CONTRACT = 'BATLP0-combat-v1';
export const MIXED_COMBAT_CONTRACT = 'BATLP0-combat-v2';
export const CAMPAIGN_COMBAT_CONTRACT = 'BATLP0-combat-v3';
export const ROSTER_COMBAT_CONTRACT = 'BATLP0-combat-v4';
export const TERRAIN_COMBAT_CONTRACT = 'battlefield-combat-v5';
export const CHARACTER_COMBAT_CONTRACT = 'battlefield-combat-v6';
export const AI_COMBAT_CONTRACT = 'battlefield-combat-v7';
export const FIELD_CAMPAIGN_CONTRACT = 'battlefield-campaign-v8';
// Multiple strategic stacks share the same five deployment lanes and a deeper reserve.
export const CAMPAIGN_UNITS_PER_SIDE = 30;
export const VICTORY_HOLD_TICKS = 50; // HD one action round; native UI-frame duration is unverified.
export const CARD_SHA256 = '0e95a12f7d68566c2ebed1e5e34dfd0fe3a802e4fd4f96e4d1bb7f17f4715a5d';
export const ACTION_TICKS = 50; // HD 2.5 s at the shared 20 Hz clock; retail time is unverified.
export const COMBAT_TICK_LIMIT = 12000;
const id = z.string().regex(/^[a-zA-Z0-9:/_-]{1,80}$/);
const cell = z.number().int().min(0).max(14);
const casterSchema = z
  .object({
    id: z.literal('anuire-regent-035'),
    wizardLevel: z.literal(3),
    prepared: z.tuple([z.literal(137)]),
  })
  .strict();
const encounterV1Schema = z
  .object({
    version: z.literal(1),
    id,
    navigation: z.literal(NAVIGATION_FINGERPRINT),
    seed: z.number().int().min(0).max(0xffffffff),
    units: z
      .array(
        z
          .object({
            id,
            sourceUnitId: id,
            side: z.enum(['home', 'away']),
            profile: z.literal(3),
            cell,
            strength: z.number().int().min(1).max(15),
            caster: casterSchema.optional(),
          })
          .strict(),
      )
      .min(2)
      .max(30),
  })
  .strict();
const encounterV2Schema = encounterV1Schema
  .extend({
    version: z.literal(2),
    units: z
      .array(
        encounterV1Schema.shape.units.element
          .extend({
            profile: z.union([z.literal(1), z.literal(3), z.literal(9)]),
            disposition: z.enum(['field', 'reserve']).optional(),
          })
          .strict(),
      )
      .min(2)
      .max(8),
  })
  .strict();
const encounterV3Schema = encounterV2Schema
  .extend({ version: z.literal(3), defenderSide: z.enum(['home', 'away']) })
  .strict();
const encounterV4Schema = encounterV3Schema.extend({
  version: z.literal(4),
  units: z
    .array(
      encounterV2Schema.shape.units.element
        .omit({ caster: true })
        .extend({
          profile: z.number().int().min(1).max(29),
          strength: z.number().int().positive(),
        })
        .refine(
          (u) => u.strength <= (COMBAT_PROFILES[u.profile]?.healthy ?? 0),
          'Strength exceeds this profile’s healthy strength',
        ),
    )
    .min(2)
    .max(8)
    .refine(
      (units) =>
        (['home', 'away'] as const).every(
          (side) => units.filter((u) => u.side === side).length <= 4,
        ),
      'At most four review units per side',
    ),
});
const encounterV5Schema = encounterV4Schema.extend({
  version: z.literal(5),
  scene: z.custom<import('./tactical-terrain').TacticalSceneId>(isTacticalScene),
  navigation: z.string().max(200),
});
const encounterV6Schema = encounterV5Schema.extend({
  version: z.literal(6),
  attachments: z
    .array(
      z
        .object({
          unit: id,
          character: tacticalCharacterSchema,
          prepared: z.array(z.number().int().positive()).max(256),
        })
        .strict(),
    )
    .min(1)
    .max(8),
});
const encounterV7Schema = encounterV6Schema.extend({
  version: z.literal(7),
  // The spectator review can field campaign-sized armies without campaign
  // identities or return authority. The earlier scenario editors stay at four.
  units: z.array(encounterV4Schema.shape.units.element).min(2).max(30).refine(
    (units) => (['home', 'away'] as const).every(
      (side) => units.filter((u) => u.side === side).length <= 15,
    ),
    'At most fifteen units per side',
  ),
  attachments: encounterV6Schema.shape.attachments.optional(),
});
const encounterV8Schema = encounterV7Schema.extend({
  version: z.literal(8),
  fortLevel: z.number().int().nonnegative(),
  attachments: encounterV6Schema.shape.attachments.max(2 * CAMPAIGN_UNITS_PER_SIDE).optional(),
  units: z
    .array(
      encounterV2Schema.shape.units.element
        .omit({ caster: true })
        .extend({
          armyId: id,
          realmId: id,
          blessed: z.boolean(),
          profile: z.number().int().min(1).max(29),
          strength: z.number().int().positive(),
          disposition: z.enum(['field', 'reserve']),
        })
        .refine(
          (u) =>
            u.id === u.sourceUnitId && u.strength <= (COMBAT_PROFILES[u.profile]?.healthy ?? 0),
        ),
    )
    .min(2)
    .max(2 * CAMPAIGN_UNITS_PER_SIDE)
    .refine((units) =>
      (['home', 'away'] as const).every(
        (side) => units.filter((u) => u.side === side).length <= CAMPAIGN_UNITS_PER_SIDE,
      ),
    ),
});
export const encounterSchema = z
  .discriminatedUnion('version', [
    encounterV1Schema,
    encounterV2Schema,
    encounterV3Schema,
    encounterV4Schema,
    encounterV5Schema,
    encounterV6Schema,
    encounterV7Schema,
    encounterV8Schema,
  ])
  .refine(
    (e) =>
      !('scene' in e) ||
      (isTacticalScene(e.scene) &&
        e.navigation === tacticalLayout(e.scene).navigation &&
        e.units.every(
          (u) =>
            Math.floor(u.cell / 5) === (u.side === 'home' ? 0 : 2) &&
            !tacticalLayout(e.scene).cells[u.cell]?.blocked,
        )),
    'Incorrect battlefield fingerprint or deployment zone',
  )
  .refine(
    (e) =>
      !('attachments' in e) ||
      !e.attachments ||
      checkAttachments(e.units, e.attachments, e.version === 8),
    'Invalid or duplicate officer, bodyguard assignment or spell preparation',
  );
export type CombatEncounter = z.infer<typeof encounterSchema>;
// Campaign armies can field more than the four units per side in review.
// planGroup also checks actual membership, side and availability.
const groupIds = z.array(id).min(2).max(15);
const commandSchema = z.discriminatedUnion('kind', [
  magicSchema,
  z
    .object({
      kind: z.literal('group-move'),
      ids: groupIds,
      target: cell,
      append: z.boolean(),
    })
    .strict(),
  z.object({ kind: z.literal('group-stop'), ids: groupIds }).strict(),
  z.object({ kind: z.literal('retreat') }).strict(),
  z.object({ kind: z.literal('move'), unit: id, target: cell, append: z.boolean() }).strict(),
  z.object({ kind: z.literal('engage'), unit: id, target: id }).strict(),
  z.object({ kind: z.literal('shoot'), unit: id, target: id }).strict(),
  z.object({ kind: z.literal('cast'), unit: id, target: id, spell: z.literal(137) }).strict(),
  z.object({ kind: z.literal('stop'), unit: id }).strict(),
  z.object({ kind: z.literal('withdraw'), unit: id }).strict(),
  z.object({ kind: z.literal('deploy'), unit: id, target: cell }).strict(),
  z.object({ kind: z.literal('ai'), enabled: z.boolean() }).strict(),
  z.object({ kind: z.literal('home-ai'), enabled: z.boolean() }).strict(),
]);
export type CombatCommand = z.infer<typeof commandSchema>;
export type CombatUnit = {
  -readonly [
    K in keyof Omit<
      MovementUnit,
      'move' | 'queue' | 'status' | 'edge' | 'nativeType' | 'strategicIcon'
    >
  ]: MovementUnit[K];
} & {
  move: number;
  nativeType: number;
  strategicIcon: number;
  queue: number[];
  status: string;
  edge?: { to: number; distance: number };
  sourceUnitId: string;
  strength: number;
  armyId?: string;
  realmId?: string;
  blessed?: boolean;
  initialStrength: number;
  healthy: number;
  defense: number;
  melee: number;
  missile: number;
  morale: number;
  disposition: 'field' | 'reserve' | 'destroyed';
  intent?: string;
  engaged?: string;
  charging?: boolean;
  readyAt: number;
  attackUntil: number;
  attackStarted: number;
  forced?: 'fallback' | 'rout';
  retreatTrail?: number[];
  rallyAt?: number;
  action?: { kind: 'shoot' | 'cast'; target: string } | z.infer<typeof magicSchema>;
  commander?: BattleCommander;
  leadership?: { attack: number; defense: number; melee: number; noRout: boolean };
  disabledUntil?: number;
  caster?: { id: 'anuire-regent-035'; charges: number; used: number };
};
export interface CombatEvent {
  /** Resolved action at its actual positions, before any follow-up displacement. */
  strike?: {
    method:'shoot'|'charge'|'melee'|'magic';
    from:{x:number;y:number};
    to:{x:number;y:number};
    magic?:number;
    resisted?:boolean;
    collateral?:boolean;
  };
  tick: number;
  kind: 'order' | 'attack' | 'morale' | 'casualty' | 'withdrawal' | 'end';
  actor: string;
  target?: string;
  detail: string;
  card?: number;
  outcome?: number;
  damage?: number;
  roll?: number;
  row?: number;
  column?: number;
  fromFigures?: number;
  toFigures?: number;
  x?: number;
  y?: number;
  facing?: number;
}
export interface CombatState {
  contract:
    | typeof COMBAT_CONTRACT
    | typeof MIXED_COMBAT_CONTRACT
    | typeof CAMPAIGN_COMBAT_CONTRACT
    | typeof ROSTER_COMBAT_CONTRACT
    | typeof TERRAIN_COMBAT_CONTRACT
    | typeof CHARACTER_COMBAT_CONTRACT
    | typeof AI_COMBAT_CONTRACT
    | typeof FIELD_CAMPAIGN_CONTRACT;
  plans?: Partial<Record<Side, TacticalPlan>>;
  lastLossTick?: number;
  encounter: CombatEncounter;
  cards: readonly number[];
  cardSha256: string;
  tick: number;
  rng: number;
  ai: boolean;
  homeAi?: boolean;
  units: CombatUnit[];
  events: CombatEvent[];
  inputs: { tick: number; command: CombatCommand }[];
  phase: 'running' | 'ended';
  completion?: { started: boolean; majority?: Side; since?: number };
  end?: {
    reason: 'annihilation' | 'field-cleared' | 'review-limit' | 'majority' | 'retreat';
    winner: Side | null;
  };
}
export function createCombat(
  input: unknown,
  cards: readonly number[],
  sha256 = CARD_SHA256,
): CombatState {
  const encounter = encounterSchema.parse(input);
  if (
    cards.length !== 693 ||
    cards.some((n) => !Number.isInteger(n) || n < 0 || n > 4) ||
    !/^[0-9a-f]{64}$/.test(sha256)
  )
    throw Error('Invalid bounded combat-card data');
  const ids = new Set(encounter.units.map((u) => u.id));
  if (
    ids.size !== encounter.units.length ||
    new Set(encounter.units.map((u) => u.sourceUnitId)).size !== ids.size
  )
    throw Error('Duplicate unit identity');
  const field = encounter.units.filter((u) => !('disposition' in u) || u.disposition !== 'reserve');
  if (new Set(field.map((u) => `${u.side}:${u.cell}`)).size !== field.length)
    throw Error('Occupied side slot');
  if (new Set(field.map((u) => u.side)).size !== 2) throw Error('Both sides are required');
  if (encounter.units.filter((u) => 'caster' in u && u.caster).length > 1)
    throw Error('The qualified commander cannot be duplicated');
  const state: CombatState = {
    contract:
      encounter.version === 1
        ? COMBAT_CONTRACT
        : encounter.version === 2
          ? MIXED_COMBAT_CONTRACT
          : encounter.version === 3
            ? CAMPAIGN_COMBAT_CONTRACT
            : encounter.version === 4
              ? ROSTER_COMBAT_CONTRACT
              : encounter.version === 5
                ? TERRAIN_COMBAT_CONTRACT
                : encounter.version === 6
                  ? CHARACTER_COMBAT_CONTRACT
                  : encounter.version === 7
                    ? AI_COMBAT_CONTRACT
                    : FIELD_CAMPAIGN_CONTRACT,
    encounter,
    cards: [...cards],
    cardSha256: sha256,
    tick: 0,
    rng: encounter.seed,
    ai: true,
    events: [],
    inputs: [],
    phase: 'running',
    ...(encounter.version >= 3 ? { completion: { started: false } } : {}),
    ...(encounter.version >= 4 ? { homeAi: encounter.version === 7 } : {}),
    units: encounter.units.map((u) => {
      const profile = COMBAT_PROFILES[u.profile]!;
      return {
        id: u.id,
        sourceUnitId: u.sourceUnitId,
        side: u.side,
        ...('armyId' in u ? { armyId: u.armyId, realmId: u.realmId, blessed: u.blessed } : {}),
        nativeType: profile.nativeType,
        strategicIcon: u.profile,
        move: profile.move,
        cell: u.cell,
        queue: [],
        facing: u.side === 'home' ? 0 : Math.PI,
        waits: 0,
        status: 'Ready',
        strength: u.strength,
        initialStrength: u.strength,
        healthy: profile.healthy,
        defense: profile.defense,
        melee: profile.melee,
        missile: profile.missile,
        morale: profile.morale,
        disposition: 'disposition' in u && u.disposition === 'reserve' ? 'reserve' : 'field',
        readyAt: 0,
        attackUntil: 0,
        attackStarted: 0,
        caster:
          'caster' in u && u.caster
            ? { id: u.caster.id, charges: Math.floor(u.caster.wizardLevel / 3), used: 0 }
            : undefined,
      };
    }),
  };
  if ('attachments' in encounter && encounter.attachments) {
    const assigned = new Set<Side>();
    for (const { unit, character, prepared } of encounter.attachments) {
      const u = state.units.find((v) => v.id === unit)!;
      u.commander = createCommander(character, prepared, !assigned.has(u.side), ACTION_TICKS);
      assigned.add(u.side);
      if (onField(u)) enterField(u.commander);
    }
    refreshLeadership(state);
  }
  // Initial engagement is intentionally excluded: it would lack an arrival/defender order.
  if (field.some((u) => field.some((v) => v.side !== u.side && v.cell === u.cell)))
    throw Error('Initial opposing overlap needs engagement history');
  return state;
}
const onField = (u: CombatUnit) => u.disposition === 'field' && u.strength > 0;
export function combatFigureCount(u: Pick<CombatUnit, 'strategicIcon' | 'strength' | 'healthy'>) {
  const { rows, columns } = COMBAT_PROFILES[u.strategicIcon]!;
  return Math.ceil((u.strength * rows * columns) / u.healthy);
}
const distance = (a: number, b: number) =>
  Math.abs((a % 5) - (b % 5)) + Math.abs(Math.floor(a / 5) - Math.floor(b / 5));
const sorted = (units: CombatUnit[]) =>
  [...units].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
function copy(s: CombatState): CombatState {
  return {
    ...s,
    units: s.units.map((u) => ({
      ...u,
      queue: [...u.queue],
      edge: u.edge ? { ...u.edge } : undefined,
      caster: u.caster ? { ...u.caster } : undefined,
      ...(u.commander ? { commander: copyCommander(u.commander) } : {}),
    })),
    events: [...s.events],
    inputs: [...s.inputs],
    ...(s.completion ? { completion: { ...s.completion } } : {}),
  };
}
function emit(s: CombatState, event: Omit<CombatEvent, 'tick'>) {
  s.events.push({ tick: s.tick, ...event });
}
export function combatRoute(
  s: CombatState,
  u: CombatUnit,
  target: number,
  enemyId?: string,
  from = u.edge?.to ?? u.cell,
) {
  if (!validCell(target)) return;
  const blocked = new Set<number>();
  for (const other of s.units.filter((v) => v.id !== u.id && onField(v))) {
    if (!(
      other.side !== u.side &&
      other.id === enemyId &&
      other.cell === target &&
      !other.edge &&
      !other.engaged
    ))
      blocked.add(other.cell);
    if (other.edge) blocked.add(other.edge.to);
  }
  if (blocked.has(target)) return;
  if ('scene' in s.encounter) return terrainRoute(s.encounter.scene, u, from, target, blocked);
  const paths = [[from]],
    seen = new Set([from]);
  for (let i = 0; i < paths.length && i < 15; i++) {
    const path = paths[i]!,
      last = path.at(-1)!;
    if (last === target) return path;
    for (const next of neighbours(last))
      if (!seen.has(next) && !blocked.has(next)) {
        seen.add(next);
        paths.push([...path, next]);
      }
  }
}
type GroupOrder = { id: string; target: number; path: number[] };
type CombatCheck =
  | { ok: true; command: CombatCommand; path?: number[]; orders?: GroupOrder[] }
  | { ok: false; reason: string };

// Find a compact formation near the clicked square. For equally compact
// arrangements favor the selected row, then actual travel ticks and ID/cell order.
function planGroup(
  s: CombatState,
  c: Extract<CombatCommand, { ids: string[] }>,
  side: Side,
): CombatCheck {
  if (!('scene' in s.encounter))
    return { ok: false, reason: 'Group orders require terrain combat.' };
  const scene = s.encounter.scene;
  const members = sorted(s.units.filter((u) => c.ids.includes(u.id)));
  if (
    members.length !== c.ids.length ||
    members.some((u) => u.side !== side || !onField(u) || u.engaged || u.forced)
  )
    return { ok: false, reason: 'Select distinct active, unengaged units on your side.' };
  if (c.kind === 'group-stop') return { ok: true, command: c };
  if (c.append && members.some((u) => u.queue.length >= 8))
    return { ok: false, reason: 'Eight destinations maximum.' };
  const reserved = new Set(
    s.units
      .filter((u) => onField(u) && u.side === side && !c.ids.includes(u.id))
      .flatMap((u) => u.queue),
  );
  const options = members.map((u) =>
    Array.from({ length: 15 }, (_, cell) => cell)
      .flatMap((target) => {
        if (reserved.has(target)) return [];
        const from = (c.append ? u.queue.at(-1) : undefined) ?? u.edge?.to ?? u.cell;
        const path = combatRoute(s, u, target, undefined, from);
        if (!path) return [];
        return [
          {
            order: { id: u.id, target, path },
            radius: distance(target, c.target),
            offRow: Number(Math.floor(target / 5) !== Math.floor(c.target / 5)),
            ticks: routeTicks(scene, u, path),
          },
        ];
      })
      .sort((a, b) => a.radius - b.radius || a.offRow - b.offRow || a.ticks - b.ticks),
  );
  const anchor = c.target;
  if (!options.some((list) => list.some((o) => o.order.target === anchor)))
    return { ok: false, reason: 'Group destination is blocked, reserved or unreachable.' };
  // One bit per destination. With members in stable order, the chosen cells
  // determine the next member and all remaining choices. Solve each set once
  // instead of enumerating permutations on a crowded field.
  type Assignment = { radius: number; offRow: number; ticks: number; orders: GroupOrder[] };
  const memo = new Map<number, Assignment | null>();
  function assign(index: number, used: number): Assignment | null {
    if (index === members.length)
      return used & (1 << anchor) ? { radius: 0, offRow: 0, ticks: 0, orders: [] } : null;
    const cached = memo.get(used);
    if (cached !== undefined) return cached;
    let best: Assignment | null = null;
    for (const option of options[index]!) {
      const bit = 1 << option.order.target;
      if (used & bit) continue;
      const rest = assign(index + 1, used | bit);
      if (!rest) continue;
      const radius = option.radius + rest.radius;
      const offRow = option.offRow + rest.offRow;
      const ticks = option.ticks + rest.ticks;
      if (
        !best || radius < best.radius ||
        (radius === best.radius && (offRow < best.offRow || (offRow === best.offRow && ticks < best.ticks)))
      )
        best = { radius, offRow, ticks, orders: [option.order, ...rest.orders] };
    }
    memo.set(used, best);
    return best;
  }
  const best = assign(0, 0);
  return best
    ? { ok: true, command: c, orders: best.orders }
    : { ok: false, reason: 'No reachable formation for this group.' };
}

export function validateCombat(s: CombatState, input: unknown, side: Side = 'home'): CombatCheck {
  const parsed = commandSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: 'Unsupported or malformed combat order.' };
  if (s.phase !== 'running') return { ok: false, reason: 'This review encounter has ended.' };
  if (s.inputs.length >= 2048 || s.events.length >= 4000)
    return { ok: false, reason: 'Review command/event budget reached.' };
  const c = parsed.data;
  if ('ids' in c) return planGroup(s, c, side);
  if (c.kind === 'retreat')
    return s.encounter.version >= 3 && (side === 'home' || s.encounter.version >= 7)
      ? { ok: true, command: c }
      : { ok: false, reason: 'Battle retreat requires combat version 3 or later.' };
  if (s.encounter.version === 1 && (c.kind === 'withdraw' || c.kind === 'deploy'))
    return { ok: false, reason: 'Reserve orders require the mixed-unit v2 contract.' };
  if (c.kind === 'ai' || c.kind === 'home-ai')
    return side === 'home' &&
      s.encounter.version !== 3 &&
      s.encounter.version !== 8 &&
      (c.kind === 'ai' || s.encounter.version >= 4)
      ? { ok: true, command: c }
      : { ok: false, reason: 'Only the review player can change AI control.' };
  const u = s.units.find((u) => u.id === c.unit);
  if (c.kind === 'deploy') {
    if (!u || u.side !== side || u.disposition !== 'reserve' || !u.strength)
      return { ok: false, reason: 'Select a surviving reserve unit on your side.' };
    if (u.rallyAt !== undefined)
      return { ok: false, reason: 'Routed reserves must rally before redeploying.' };
    if (Math.floor(c.target / 5) !== (side === 'home' ? 0 : 2))
      return { ok: false, reason: 'Reserves deploy to your back row only.' };
    if ('scene' in s.encounter && tacticalLayout(s.encounter.scene).cells[c.target]!.blocked)
      return { ok: false, reason: 'Deployment cell is impassable.' };
    if (s.units.some((v) => onField(v) && (v.cell === c.target || v.edge?.to === c.target)))
      return { ok: false, reason: 'Deployment cell is occupied or reserved.' };
    return { ok: true, command: c };
  }
  if (!u || u.side !== side || !onField(u))
    return { ok: false, reason: 'Select an active unit on your side.' };
  if ((u.disabledUntil ?? 0) > s.tick && ['engage', 'shoot', 'cast', 'magic'].includes(c.kind))
    return {
      ok: false,
      reason: 'Battle magic prevents attacks until tick ' + u.disabledUntil + '.',
    };
  if (u.forced)
    return { ok: false, reason: 'A falling-back or routing unit cannot accept orders.' };
  if (c.kind === 'stop')
    return u.engaged
      ? {
          ok: false,
          reason: 'An engaged unit cannot cancel melee or retreat through this control.',
        }
      : { ok: true, command: c };
  if (u.engaged) return { ok: false, reason: 'Engaged units cannot move, shoot or cast.' };
  if (c.kind === 'withdraw') {
    if (
      u.edge ||
      u.queue.length ||
      u.action ||
      Math.floor(u.cell / 5) !== (side === 'home' ? 0 : 2)
    )
      return {
        ok: false,
        reason: 'Withdraw from your back row while stationary, with orders stopped.',
      };
    return { ok: true, command: c };
  }
  if (c.kind === 'move') {
    if (c.append && u.queue.length >= 8)
      return { ok: false, reason: 'Eight destinations maximum.' };
    const path = combatRoute(
      s,
      u,
      c.target,
      undefined,
      c.append ? (u.queue.at(-1) ?? u.edge?.to ?? u.cell) : (u.edge?.to ?? u.cell),
    );
    return path
      ? { ok: true, command: c, path }
      : { ok: false, reason: 'Occupied, reserved or unreachable cell.' };
  }
  const target = s.units.find((v) => v.id === c.target);
  if (!target || target.side === side || !onField(target))
    return { ok: false, reason: 'Choose an active opposing unit.' };
  if (c.kind === 'engage') {
    if (target.edge || target.engaged || target.forced)
      return { ok: false, reason: 'Engage needs a stationary, unengaged opponent.' };
    const path = combatRoute(s, u, target.cell, target.id);
    return path
      ? { ok: true, command: c, path }
      : { ok: false, reason: 'No legal engagement route.' };
  }
  if (u.edge || u.queue.length || u.action || u.readyAt > s.tick)
    return { ok: false, reason: 'Unit is moving, has an action queued, or is reorganizing.' };
  if (c.kind === 'shoot' && u.missile === 0)
    return { ok: false, reason: 'This unit has no missile attack.' };
  if (s.encounter.version < 4 && (target.edge || target.engaged))
    return {
      ok: false,
      reason: 'Moving or engaged targets are excluded from this ranged fixture.',
    };
  // The source assigns the destination slot on departure. Retain both movement
  // reservations, but use only that logical destination for missile range.
  const range = distance(u.cell, target.edge?.to ?? target.cell);
  if (range > 1 || (range === 0 && s.encounter.version < 4))
    return { ok: false, reason: 'Target must be in a cardinally adjacent cell (range one).' };
  if (c.kind === 'cast' && (!u.caster || u.caster.charges < 1))
    return { ok: false, reason: 'No prepared Magic Missile charge on this unit.' };
  if (c.kind === 'magic') {
    const reason = magicError(s, u, target, c);
    if (reason) return { ok: false, reason };
  }
  return { ok: true, command: c };
}
function setMarch(u: CombatUnit, target?: number, append = false) {
  u.intent = undefined;
  u.action = undefined;
  if (target === undefined) {
    u.queue = [];
    u.status = u.edge ? 'Stopping at next cell' : 'Stopped';
  } else {
    u.queue = append ? [...u.queue, target] : [target];
    u.status = 'Move ordered';
    u.waits = 0;
  }
}
function accept(s: CombatState, c: CombatCommand, side: Side, external: boolean) {
  const check = validateCombat(s, c, side);
  if (!check.ok) return check;
  if (external) s.inputs.push({ tick: s.tick, command: c });
  if (c.kind === 'retreat') {
    finishFieldBattle(s, side === 'home' ? 'away' : 'home', 'retreat');
    return check;
  }
  if (c.kind === 'ai') s.ai = c.enabled;
  else if (c.kind === 'home-ai') s.homeAi = c.enabled;
  else if ('ids' in c) {
    for (const u of sorted(s.units.filter((v) => c.ids.includes(v.id)))) {
      if (c.kind === 'group-stop') setMarch(u);
      else setMarch(u, check.orders!.find((o) => o.id === u.id)!.target, c.append);
    }
  } else {
    const u = s.units.find((u) => u.id === c.unit)!;
    if (c.kind === 'withdraw') reserve(s, u, true);
    if (c.kind === 'deploy') {
      u.disposition = 'field';
      if (u.commander) enterField(u.commander);
      u.cell = c.target;
      u.facing = u.side === 'home' ? 0 : Math.PI;
      u.readyAt = Math.max(u.readyAt, s.tick + 13);
      u.status = 'Reorganizing';
      emit(s, {
        kind: 'withdrawal',
        actor: u.id,
        detail: `Deployed from reserves to cell ${c.target + 1}`,
      });
    }
    if (c.kind === 'stop') setMarch(u);
    if (c.kind === 'move') setMarch(u, c.target, c.append);
    if (c.kind === 'engage') {
      u.queue = [s.units.find((v) => v.id === c.target)!.cell];
      u.intent = c.target;
      u.action = undefined;
      u.status = 'Engage ordered';
      u.waits = 0;
    }
    if (c.kind === 'magic') {
      u.action = { ...c };
      u.status = tacticalMagicProfile(c.magic)!.name + ' queued';
    }
    if (c.kind === 'shoot' || c.kind === 'cast') {
      u.action = { kind: c.kind, target: c.target };
      u.status = `${c.kind} queued`;
    }
  }
  emit(s, {
    kind: 'order',
    actor: 'ids' in c ? [...c.ids].sort().join(', ') : 'unit' in c ? c.unit : 'review',
    detail: `${external ? 'Player' : 'AI'} ${c.kind}`,
  });
  return check;
}
export function issueCombat(s: CombatState, input: unknown) {
  const result = validateCombat(s, input);
  if (!result.ok) return { state: s, result };
  const state = copy(s);
  accept(state, result.command, 'home', true);
  return { state, result };
}
function unlink(s: CombatState, u: CombatUnit) {
  if (u.engaged) {
    const other = s.units.find((v) => v.id === u.engaged);
    if (other) {
      other.engaged = undefined;
      if (s.encounter.version !== 1) other.charging = undefined;
      other.status = 'Disengaged';
      other.readyAt = s.tick + ACTION_TICKS;
    }
  }
  u.engaged = undefined;
  if (s.encounter.version !== 1) u.charging = undefined;
  u.intent = undefined;
  u.action = undefined;
  u.queue = [];
  u.edge = undefined;
}
function damage(s: CombatState, u: CombatUnit, points: number, friendlyFire?: string,
  collateralShot?: CombatEvent['strike']) {
  const loss = Math.min(u.strength, Math.max(0, points));
  const before = combatFigureCount(u);
  u.strength -= loss;
  if (loss && s.encounter.version >= 7) s.lastLossTick = s.tick;
  if (s.encounter.version >= 4 && u.strength * 4 < u.healthy * 3) u.charging = false;
  if (loss)
    emit(s, {
      kind: 'casualty',
      actor: u.id,
      damage: loss,
      ...(collateralShot ? { strike: collateralShot } : {}),
      detail:
        (friendlyFire ? `Friendly fire from ${friendlyFire} · −${loss} · ` : '') +
        `${u.strength}/${u.healthy} strength`,
      ...(s.encounter.version >= 4
        ? {
            fromFigures: before,
            toFigures: combatFigureCount(u),
            ...combatPosition(u),
            facing: u.facing,
          }
        : {}),
    });
  if (!u.strength) {
    unlink(s, u);
    u.forced = undefined;
    u.disposition = 'destroyed';
    u.status = 'Destroyed';
    if (u.commander) {
      const c = u.commander;
      officerCasualty(c, points - loss);
      refreshLeadership(s);
      emit(s, {
        kind: 'casualty',
        actor: u.id,
        detail: c.character.name + (c.hp === 0 ? ' fell' : ' withdrew with ' + c.hp + ' HP'),
      });
    }
  }
}
function combatPosition(u: CombatUnit) {
  const start = cellPosition(u.cell, u.side);
  if (!u.edge) return start;
  const end = cellPosition(u.edge.to, u.side);
  const t = u.edge.distance / 768;
  return { x: start.x + t * (end.x - start.x), y: start.y + t * (end.y - start.y) };
}
function forceBack(s: CombatState, u: CombatUnit, rout: boolean, magical: boolean) {
  if (!onField(u)) return;
  if (rout && u.leadership?.noRout) {
    emit(s, { kind: 'morale', actor: u.id, detail: 'Banner of Roele prevented rout' });
    return;
  }
  if (
    s.encounter.version >= 4 &&
    resistsCombatMorale(u.strategicIcon, magical ? 'magic' : 'military')
  ) {
    emit(s, { kind: 'morale', actor: u.id, detail: 'Immune to forced movement' });
    return;
  }
  const roll = randomInt(s, 0, 3 - u.morale); // known archers: 0 or 1; missing-leader automatic failure is not reproduced
  emit(s, {
    kind: 'morale',
    actor: u.id,
    roll,
    detail: roll === 0 ? 'Morale held' : rout ? 'Rout' : 'Fall back',
  });
  if (roll === 0) return;
  // An incoming hit cannot downgrade an existing rout. Return an interrupted
  // march to its reserved origin without teleporting the formation.
  if (s.encounter.version >= 4 && u.forced === 'rout') return;
  const interrupted = s.encounter.version >= 4 ? u.edge : undefined;
  unlink(s, u);
  if (interrupted) {
    u.edge = { to: u.cell, distance: 768 - interrupted.distance };
    u.cell = interrupted.to;
    u.facing = Math.atan2(-Math.sin(u.facing), -Math.cos(u.facing));
  }
  u.forced = rout ? 'rout' : 'fallback';
  u.status = rout ? 'Routing' : 'Falling back';
}
/** CD charge eligibility overrides the later source's two-thirds/defender behavior. */
function chargeEligible(s: CombatState, a: CombatUnit, d: CombatUnit) {
  if (
    'scene' in s.encounter &&
    (!terrainCharge(a.strategicIcon, terrainAt(s.encounter.scene, a)) ||
      terrainAt(s.encounter.scene, d) !== 'normal')
  )
    return false;
  return (
    COMBAT_PROFILES[a.strategicIcon]!.charge > 0 &&
    a.strength * 4 >= a.healthy * 3 &&
    COMBAT_PROFILES[d.strategicIcon]!.bonus !== 'pikemen'
  );
}

export function combatAttackValues(
  s: CombatState,
  a: CombatUnit,
  d: CombatUnit,
  kind: 'melee' | 'shoot',
) {
  const attacker = COMBAT_PROFILES[a.strategicIcon]!;
  const defender = COMBAT_PROFILES[d.strategicIcon]!;
  const charge =
    s.encounter.version !== 1 && kind === 'melee' && a.charging && chargeEligible(s, a, d)
      ? attacker.charge
      : 0;
  const base = kind === 'shoot' ? a.missile : charge || a.melee;
  const vsMounted =
    defender.mounted &&
    (attacker.bonus === 'pikemen' ||
      attacker.bonus === 'vs-cavalry' ||
      (attacker.bonus === 'missile-vs-cavalry' && kind === 'shoot'));
  const vsLine =
    (defender.bonus === 'pikemen' || defender.irregular) &&
    (attacker.bonus === 'vs-pikes-irreg' ||
      (attacker.bonus === 'melee-vs-pikes-irreg' && kind === 'melee'));
  const bonus = vsMounted || vsLine ? 1 : 0;
  // CD Bless Army (205) applies once to a military attack, never to spell damage.
  const blessing = s.encounter.version === 8 && a.blessed ? 1 : 0;
  const defenseBonus = defender.bonus === 'pikemen' && attacker.mounted ? 1 : 0;
  const scaled = Math.floor((base * a.strength) / a.healthy);
  const command = leadershipRatings(a, d, kind);
  const terrain =
    'scene' in s.encounter
      ? terrainRatings(
          s.encounter.scene,
          a,
          d,
          kind,
          scaled + bonus + blessing + command.attack,
          d.defense + defenseBonus + command.defense,
        )
      : undefined;
  const attack = terrain?.attack ?? scaled + bonus;
  const defense = terrain?.defense ?? d.defense + defenseBonus;
  return {
    ...(terrain ? { terrain } : {}),
    attack,
    defense,
    defenseBonus,
    scaled,
    charge: Boolean(charge),
    bonus,
    row: 4 * attacker.classIndex + defender.classIndex,
    column: Math.max(-3, Math.min(3, attack - defense)) + 3,
  };
}
function strike(s: CombatState, a: CombatUnit, d: CombatUnit, kind: 'melee' | 'shoot' | 'cast') {
  if (!onField(a) || !onField(d)) return;
  if (s.completion) s.completion.started = true;
  let result = 3,
    card: number | undefined,
    points = 0;
  const values = kind === 'cast' ? undefined : combatAttackValues(s, a, d, kind);
  if (kind !== 'cast') {
    const { row, column } = values!;
    card = randomInt(s, 0, 8);
    result = s.cards[card * 77 + row * 7 + column]!;
    // CD §094 takes priority for F/D meanings. Damage quanta from qualified source H=4;
    // missile H=6; F is a hit plus a morale test. v3 corrects D to major damage;
    // v1/v2 retain their superseded outright-kill interpretation for replay compatibility.
    points =
      result === 2 || result === 1 || result === 3
        ? kind === 'shoot'
          ? 6
          : 4
        : result === 4
          ? s.encounter.version >= 3
            ? kind === 'shoot'
              ? 10
              : 7
            : d.strength
          : 0;
  } else {
    points = 6;
    a.caster!.charges--;
    a.caster!.used++;
  }
  a.readyAt = s.tick + ACTION_TICKS;
  a.attackStarted = s.tick;
  a.attackUntil = s.tick + 24;
  a.status = kind === 'cast' ? 'Magic Missile' : kind === 'shoot' ? 'Firing' : 'Melee';
  const p = cellPosition(a.cell, a.side),
    q = combatPosition(d);
  a.facing = Math.atan2(q.x - p.x, q.y - p.y);
  const outcome =
    result === 4 && s.encounter.version >= 3
      ? 'major hit'
      : ['no effect', 'fallback', 'hit', 'rout', 'destroyed'][result];
  const collateral =
    s.encounter.version >= 4 && kind === 'shoot' && d.engaged
      ? s.units.find((u) => u.id === d.engaged && u.side === a.side && u.engaged === d.id)
      : undefined;
  const detail = !values
    ? 'Magic Missile · native item 137'
    : values.terrain
      ? `${values.charge ? 'charge' : kind} · ${outcome} · ${values.terrain.from} ${values.attack} vs ${values.terrain.to} ${values.defense} · card ${card! + 1} [${values.row},${values.column}] · −${Math.min(d.strength, points)}`
      : s.encounter.version === 4
        ? `${values.charge ? 'charge' : kind} · ${outcome} · ${values.scaled}${values.bonus ? '+1' : ''} vs ${d.defense}${values.defenseBonus ? '+1' : ''} · card ${card! + 1} [${values.row},${values.column}] · −${Math.min(d.strength, points)}`
        : `${kind} · ${outcome}${s.encounter.version !== 1 ? ` · attack ${values.attack} vs defense ${d.defense}${values.charge ? ' · charge' : ''}${values.bonus ? ' · mounted bonus' : ''}` : ''}`;
  emit(s, {
    kind: 'attack',
    actor: a.id,
    target: d.id,
    card,
    outcome: result,
    damage: Math.min(d.strength, points),
    ...(s.encounter.version>=4 ? {strike:{
      from:{x:p.x,y:p.y},to:q,
      method:kind==='shoot'?'shoot' as const:values?.charge?'charge' as const:'melee' as const,
    }}:{}),
    ...(s.encounter.version >= 4 && values ? { row: values.row, column: values.column } : {}),
    detail,
  });
  damage(s, d, points);
  if (result === 1 || result === 3) forceBack(s, d, result === 3, kind === 'cast');
  // A failed check that breaks melee releases the partner before collateral.
  // A lethal hit still strikes both units present when the shot landed.
  if (collateral && points && !d.forced)
    damage(s, collateral, points, a.id, {
      method: 'shoot', from: p, to: combatPosition(collateral), collateral: true,
    });
}
/** Queuing is reversible. Only the revalidated action consumes a spell or item. */
function castBattleMagic(s: CombatState, a: CombatUnit, cmd: z.infer<typeof magicSchema>) {
  const d = s.units.find((u) => u.id === cmd.target)!;
  const c = a.commander!,
    profile = tacticalMagicProfile(cmd.magic)!;
  if (profile.type === 'blood') {
    c.fearUsed=(c.fearUsed??0)+1;
  } else if (cmd.itemId !== undefined) {
    const item = c.items.find((i) => i.instanceId === cmd.itemId)!;
    item.charges = item.charges! - 1;
  } else {
    c.prepared.splice(c.prepared.indexOf(cmd.magic), 1);
    c.spent.push(cmd.magic);
  }
  if (profile.type !== 'blood') c.xp += battleExperience(c.character, 'magic');
  a.readyAt = c.magicReadyAt = s.tick + ACTION_TICKS;
  a.attackStarted = s.tick;
  a.attackUntil = s.tick + 24;
  a.status = 'Casting';
  const p = combatPosition(a),
    q = combatPosition(d);
  a.facing = Math.atan2(q.x - p.x, q.y - p.y);
  s.completion!.started = true;
  const partner =
    d.engaged && s.units.find((u) => u.id === d.engaged && u.engaged === d.id && u.side === a.side);
  function affect(target: CombatUnit, collateral: boolean) {
    const effect = resolveTacticalMagic(
      cmd.magic,
      target.strategicIcon,
      tacticalMagicDefense(target.commander?.character),
      (max) => randomInt(s, 0, max),
    );
    if (profile.type==='blood' && !effect.resisted) {
      const officer=target.commander?.character;
      const bonus=(officer?.saves.will ?? target.morale)+fearSaveBonus15(officer?.bloodline);
      if (savesAgainstFear15(s,fearDC15(c.character.level),bonus)) {
        emit(s,{kind:'attack',actor:a.id,target:target.id,detail:'Fear · Will save succeeded'});
        return false;
      }
    }
    const loss = Math.min(target.strength, effect.damage);
    const detail = effect.resisted
      ? 'resisted'
      : effect.delayRounds
        ? effect.delayRounds + ' rounds without attacks'
        : effect.result === 'D'
          ? 'major hit'
          : 'rout check';
    emit(s, {
      kind: 'attack',
      actor: a.id,
      target: target.id,
      damage: loss,
      strike:{method:'magic',from:p,to:combatPosition(target),magic:cmd.magic,resisted:effect.resisted,collateral},
      detail: `${collateral ? 'Friendly fire · ' : ''}${profile.name} · ${detail} · −${loss}`,
    });
    if (effect.resisted) return false;
    if (effect.delayRounds) {
      target.action = undefined;
      target.disabledUntil = Math.max(
        target.disabledUntil ?? 0,
        s.tick + effect.delayRounds * ACTION_TICKS,
      );
      target.readyAt = Math.max(target.readyAt, target.disabledUntil);
      target.status = profile.name;
    }
    if (effect.damage) damage(s, target, effect.damage, collateral ? a.id : undefined);
    if (effect.result === 'R') forceBack(s, target, true, true);
    return effect.damage > 0;
  }
  if (affect(d, false) && partner && onField(partner)) affect(partner, true);
}
function reserve(s: CombatState, u: CombatUnit, voluntary = false) {
  if (s.encounter.version >= 4 && u.forced === 'rout') u.rallyAt = s.tick + 1;
  unlink(s, u);
  u.forced = undefined;
  if (s.encounter.version >= 4) u.retreatTrail = undefined;
  u.disposition = 'reserve';
  u.status = voluntary ? 'Withdrew to reserves' : 'Routed to reserves';
  emit(s, {
    kind: 'withdrawal',
    actor: u.id,
    detail:
      s.encounter.version === 1
        ? 'Removed from field to reserves; deployment/return is outside this fixture'
        : `${voluntary ? 'Withdrew' : 'Routed'} to reserves; strength and charges retained`,
  });
}
function forcedDestination(s: CombatState, u: CombatUnit) {
  const row = Math.floor(u.cell / 5);
  if (row === (u.side === 'home' ? 0 : 2)) {
    reserve(s, u);
    return;
  }
  const back = u.cell + (u.side === 'home' ? -5 : 5);
  const candidates = [back, ...neighbours(u.cell).filter((n) => Math.floor(n / 5) === row)];
  const target = candidates.find(
    (n) => !u.retreatTrail?.includes(n) && combatRoute(s, u, n)?.length === 2,
  );
  if (target === undefined) {
    damage(s, u, u.strength);
    return;
  }
  if (s.encounter.version >= 4 && u.forced === 'rout')
    u.retreatTrail = [...(u.retreatTrail ?? []), u.cell];
  u.queue = [target];
}

// Compare adjacent attacks, preferring a shot on a tie. Avoid charging into
// pikes when a shot is legal. Never select a shot into friendly melee.
function rosterOrder(s: CombatState, u: CombatUnit, enemies: CombatUnit[]) {
  const candidates: { order: CombatCommand; score: number }[] = [];
  for (const target of enemies) {
    if (target.engaged) continue;
    const shot = { kind: 'shoot', unit: u.id, target: target.id } as const;
    const canShoot = u.missile > 0 && validateCombat(s, shot, u.side).ok;
    if (canShoot) {
      const { attack, defense } = combatAttackValues(s, u, target, 'shoot');
      candidates.push({ order: shot, score: attack - defense });
    }
    if (
      distance(u.cell, target.cell) !== 1 ||
      (canShoot &&
        COMBAT_PROFILES[u.strategicIcon]!.mounted &&
        COMBAT_PROFILES[target.strategicIcon]!.bonus === 'pikemen')
    )
      continue;
    const order = { kind: 'engage', unit: u.id, target: target.id } as const;
    if (validateCombat(s, order, u.side).ok) {
      const { attack, defense } = combatAttackValues(
        s,
        { ...u, cell: target.cell, charging: true },
        target,
        'melee',
      );
      candidates.push({ order, score: attack - defense });
    }
  }
  return candidates.sort((a, b) => b.score - a.score)[0]?.order;
}

const tacticalRules = { route: combatRoute, ratings: combatAttackValues, validate: validateCombat };

function directArmies(s: CombatState) {
  // Both captains see the same public positions, before any new orders are submitted.
  const sides = (['home', 'away'] as const).filter((side) => (side === 'home' ? s.homeAi : s.ai));
  const plans = sides.map((side) => planTacticalSide(s, side, tacticalRules));
  s.plans = {};
  for (const { side, objective, orders } of plans) {
    const accepted: TacticalPlan['orders'] = [];
    for (const { actor, reason, command } of orders) {
      if (accept(s, command, side, false).ok) accepted.push({ actor, reason, kind: command.kind });
      if (s.end) break;
    }
    s.plans[side] = { tick: s.tick, objective, orders: accepted };
    if (s.end) break;
  }
}

/** Pure bounded AI chooses orders; it never mutates state or consumes random draws. */
export function chooseCombatOrder(s: CombatState, u: CombatUnit): CombatCommand | undefined {
  if (s.encounter.version >= 7)
    return planTacticalSide(s, u.side, tacticalRules).orders.find(
      (o) => o.actor === u.id || o.command.kind === 'retreat',
    )?.command;
  if (s.encounter.version !== 1 && u.disposition === 'reserve' && u.strength > 0) {
    const start = u.side === 'home' ? 0 : 10;
    const columns = 'scene' in s.encounter ? [2, 1, 3, 0, 4] : [0, 1, 2, 3, 4];
    for (const column of columns) {
      const target = start + column;
      const c: CombatCommand = { kind: 'deploy', unit: u.id, target };
      if (validateCombat(s, c, u.side).ok) return c;
    }
    return;
  }
  if (
    !onField(u) ||
    u.forced ||
    u.engaged ||
    u.edge ||
    u.queue.length ||
    u.action ||
    u.readyAt > s.tick
  )
    return;
  const enemies = sorted(s.units.filter((v) => v.side !== u.side && onField(v))).sort(
    (a, b) =>
      a.strength - b.strength ||
      distance(u.cell, a.cell) - distance(u.cell, b.cell) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  if (u.commander && u.commander.magicReadyAt <= s.tick) {
    const magic = chooseMagic(u, enemies, (order) => validateCombat(s, order, u.side).ok);
    if (magic) return magic;
  }
  if (u.caster?.charges)
    for (const target of enemies) {
      const c: CombatCommand = { kind: 'cast', unit: u.id, target: target.id, spell: 137 };
      if (validateCombat(s, c, u.side).ok) return c;
    }
  // Deliberate bounded HD policy: healthy cavalry prefers a legal adjacent charge
  // over its weak missile attack. No planning RNG or privileged execution.
  if (s.encounter.version >= 4) {
    const best = rosterOrder(s, u, enemies);
    if (best) return best;
  } else if (s.encounter.version !== 1 && u.strategicIcon === 9 && u.strength * 4 >= u.healthy * 3)
    for (const target of enemies) {
      const c: CombatCommand = { kind: 'engage', unit: u.id, target: target.id };
      if (distance(u.cell, target.cell) === 1 && validateCombat(s, c, u.side).ok) return c;
    }
  if (s.encounter.version < 4)
    for (const target of enemies) {
      const c: CombatCommand = { kind: 'shoot', unit: u.id, target: target.id };
      if (validateCombat(s, c, u.side).ok) return c;
    }
  for (const target of enemies) {
    const route = combatRoute(s, u, target.cell, target.id);
    if (route && route.length > 2) {
      const c: CombatCommand = { kind: 'move', unit: u.id, target: route[1]!, append: false };
      if (validateCombat(s, c, u.side).ok) return c;
    }
    const c: CombatCommand = { kind: 'engage', unit: u.id, target: target.id };
    if (validateCombat(s, c, u.side).ok) return c;
  }
}
export function stepCombat(original: CombatState): CombatState {
  if (original.phase !== 'running') return original;
  const s = copy(original);
  s.tick++;
  if (s.tick >= COMBAT_TICK_LIMIT || s.events.length >= 4000) {
    s.phase = 'ended';
    s.end = { reason: 'review-limit', winner: null };
    return s;
  }
  // The historical UI checked a routed reserve on selection. Schedule recovery
  // on the simulation clock so rejected clicks cannot generate random draws.
  if (s.encounter.version >= 4) {
    for (const u of sorted(s.units)) {
      if (u.rallyAt === undefined || u.rallyAt > s.tick) continue;
      const roll = randomInt(s, 0, 3 - u.morale);
      u.rallyAt = roll === 0 ? undefined : s.tick + ACTION_TICKS;
      u.status = roll === 0 ? 'Rallied in reserves' : 'Rally failed';
      emit(s, { kind: 'morale', actor: u.id, roll, detail: u.status });
    }
  }
  if ((s.ai || s.homeAi) && s.tick % 20 === 0 && s.encounter.version >= 7) {
    directArmies(s);
    if (s.end) return s;
  } else if ((s.ai || s.homeAi) && s.tick % 20 === 0)
    for (const u of sorted(s.units.filter((u) => (u.side === 'away' ? s.ai : s.homeAi)))) {
      const c = chooseCombatOrder(s, u);
      if (c) accept(s, c, u.side, false);
    }
  for (const u of sorted(s.units)) {
    if (!onField(u)) continue;
    if (u.disabledUntil !== undefined && u.disabledUntil <= s.tick) {
      u.disabledUntil = undefined;
      if (!u.forced) u.status = u.engaged ? 'Engaged' : u.edge ? 'Marching' : 'Ready';
    }
    if (u.action) {
      const action = u.action;
      u.action = undefined;
      const cmd: CombatCommand =
        action.kind === 'magic'
          ? action
          : action.kind === 'cast'
            ? { kind: 'cast', unit: u.id, target: action.target, spell: 137 }
            : { kind: 'shoot', unit: u.id, target: action.target };
      const check = validateCombat(s, cmd, u.side);
      if (!check.ok) u.status = `Order cancelled: ${check.reason}`;
      else {
        const target = s.units.find((v) => v.id === action.target)!;
        // An earlier arrival this tick can turn a clear shot into friendly fire.
        // Only player orders were queued before the tick, even after an AI toggle.
        if (
          s.encounter.version >= 4 &&
          target.engaged &&
          !original.units.some((v) => v.id === u.id && v.action)
        )
          u.status = 'Fire held: ally in melee';
        else if (action.kind === 'magic') castBattleMagic(s, u, action);
        else strike(s, u, target, action.kind);
      }
    }
    if (u.engaged) {
      const opponent = s.units.find((v) => v.id === u.engaged);
      if (opponent && onField(opponent) && u.readyAt <= s.tick) strike(s, u, opponent, 'melee');
      continue;
    }
    if (u.forced && !u.edge && !u.queue.length) forcedDestination(s, u);
    if (!onField(u)) continue;
    if (!u.edge && u.queue.length) {
      while (u.queue[0] === u.cell) u.queue.shift();
      if (u.queue.length) {
        const route = combatRoute(s, u, u.queue[0]!, u.intent);
        if (!route || route.length < 2) {
          u.waits++;
          u.status = 'Route blocked';
          if (u.waits >= 200) {
            u.queue = [];
            u.intent = undefined;
            u.status = 'Order cancelled after 200 blocked ticks';
          }
        } else {
          const p = cellPosition(u.cell, u.side),
            q = cellPosition(route[1]!, u.side);
          u.edge = { to: route[1]!, distance: 0 };
          u.facing = Math.atan2(q.x - p.x, q.y - p.y);
          u.waits = 0;
          u.status = u.forced === 'rout' ? 'Routing' : u.forced ? 'Falling back' : 'Marching';
        }
      }
    }
    if (u.edge) {
      const rate =
        'scene' in s.encounter
          ? terrainRate(u.strategicIcon, terrainAt(s.encounter.scene, u))
          : 5 * u.move;
      u.edge.distance = Math.min(768, u.edge.distance + rate);
      if (u.edge.distance === 768) {
        u.cell = u.edge.to;
        u.edge = undefined;
        // A fast move cannot erase an outstanding action cooldown.
        u.readyAt = Math.max(s.encounter.version >= 4 ? u.readyAt : 0, s.tick + 13);
        if (u.queue[0] === u.cell) u.queue.shift();
        if (u.forced === 'fallback') u.forced = undefined;
        const defender = s.units.find(
          (v) => v.side !== u.side && onField(v) && v.cell === u.cell && !v.edge,
        );
        if (defender) {
          u.queue = [];
          u.intent = undefined;
          defender.queue = [];
          defender.action = undefined;
          if (s.encounter.version >= 4) {
            defender.intent = undefined;
            defender.forced = undefined;
            defender.retreatTrail = undefined;
          }
          u.engaged = defender.id;
          defender.engaged = u.id;
          if (s.encounter.version !== 1) {
            u.charging = chargeEligible(s, u, defender);
            defender.charging = false;
          }
          u.status = defender.status = 'Engaged';
          // A defender already recovering gets priority at its next legal
          // opportunity. Movement reorganization restricts shooting, not melee.
          if (s.encounter.version >= 4) {
            const recover = (actor: CombatUnit) =>
              Math.max(
                actor.disabledUntil ?? 0,
                actor.attackStarted ? actor.attackStarted + ACTION_TICKS : 0,
              );
            defender.readyAt = Math.max(s.tick, recover(defender));
            u.readyAt = Math.max(defender.readyAt + 1, recover(u));
            if (defender.readyAt === s.tick) strike(s, defender, u, 'melee');
          } else {
            u.readyAt = s.tick + 1;
            strike(s, defender, u, 'melee');
          }
        } else if (!u.forced && !u.queue.length) u.status = 'Reorganizing';
      }
    }
    if (
      !u.edge &&
      !u.queue.length &&
      !u.forced &&
      !u.engaged &&
      u.readyAt <= s.tick &&
      ['Reorganizing', 'Firing', 'Magic Missile', 'Casting', 'Disengaged'].includes(u.status)
    )
      u.status = 'Ready';
  }
  const remaining = ['home', 'away'].filter((side) =>
    s.units.some((u) => u.side === side && onField(u)),
  ) as Side[];
  if (s.encounter.version >= 3) {
    checkFieldCompletion(s);
    return s;
  }
  if (remaining.length < 2) {
    s.phase = 'ended';
    s.end = {
      reason: s.units.some((u) => u.disposition === 'reserve') ? 'field-cleared' : 'annihilation',
      winner: remaining[0] ?? null,
    };
    emit(s, {
      kind: 'end',
      actor: 'review',
      detail: `${s.end.reason}; this is not a campaign result commit`,
    });
  }
  return s;
}
function finishFieldBattle(
  s: CombatState,
  winner: Side,
  reason: 'annihilation' | 'majority' | 'retreat',
) {
  // CD §§089/096: defeated troops still on the field are lost; reserves can escape.
  for (const u of sorted(s.units)) if (u.side !== winner && onField(u)) damage(s, u, u.strength);
  if (s.encounter.version >= 6) {
    const lead = s.units.find((u) => u.side === winner && u.commander?.lead)?.commander;
    if (lead && lead.hp > 0) {
      const starting = (side: Side) =>
        s.units.filter((u) => u.side === side).reduce((sum, u) => sum + u.initialStrength, 0);
      lead.xp += battleExperience(lead.character, 'command');
      if (starting(winner) < starting(winner === 'home' ? 'away' : 'home'))
        lead.xp += battleExperience(lead.character, 'outnumbered');
    }
  }
  s.phase = 'ended';
  s.end = { winner, reason };
  emit(s, {
    kind: 'end',
    actor: 'battle',
    detail:
      s.encounter.version >= 4
        ? `${winner} wins · ${reason}`
        : `${reason}; ${winner} wins; reserves retained for campaign withdrawal`,
  });
}
function checkFieldCompletion(s: CombatState) {
  if (!('defenderSide' in s.encounter)) return;
  const alive = (side: Side) => s.units.filter((u) => u.side === side && u.strength > 0);
  const home = alive('home'),
    away = alive('away');
  if (!home.length || !away.length) {
    finishFieldBattle(
      s,
      !home.length && !away.length ? s.encounter.defenderSide : home.length ? 'home' : 'away',
      'annihilation',
    );
    return;
  }
  if (!s.completion!.started) return;
  const strength = (units: CombatUnit[]) =>
    units.filter(onField).reduce((n, u) => n + u.strength, 0);
  const a = strength(home),
    b = strength(away);
  const majority: Side | undefined =
    hasFieldMajority(a, b) ? 'home' : hasFieldMajority(b, a) ? 'away' : undefined;
  if (!majority) {
    s.completion = { started: true };
    return;
  }
  if (s.completion!.majority !== majority)
    s.completion = { started: true, majority, since: s.tick };
  if (s.tick - s.completion!.since! + 1 >= VICTORY_HOLD_TICKS)
    finishFieldBattle(s, majority, 'majority');
}
/** Local §096 accounting only. Never feed these rows to the v3 campaign adapter.
 * Preserve actual battlefield strength separately from same-type consolidation. */
function reviewSurvivors(units: CombatUnit[]) {
  const rows = sorted(units).map((u) => ({
    unit: u,
    survivingStrength: u.strength,
    mergedInto: null as string | null,
  }));
  for (const [i, row] of rows.entries()) {
    if (!row.survivingStrength || row.unit.commander) continue;
    for (const donor of rows.slice(i + 1)) {
      if (
        !donor.survivingStrength ||
        donor.unit.commander ||
        row.unit.side !== donor.unit.side ||
        row.unit.armyId !== donor.unit.armyId ||
        row.unit.strategicIcon !== donor.unit.strategicIcon ||
        row.survivingStrength + donor.survivingStrength >= row.unit.healthy
      )
        continue;
      row.survivingStrength += donor.survivingStrength;
      donor.survivingStrength = 0;
      donor.mergedInto = row.unit.id;
    }
    if (row.survivingStrength * 4 < row.unit.healthy) row.survivingStrength = 0;
  }
  return new Map(
    rows.map(({ unit, survivingStrength, mergedInto }) => [
      unit.id,
      {
        strategicIcon: unit.strategicIcon,
        militaryType: COMBAT_PROFILES[unit.strategicIcon]!.militaryType,
        healthy: unit.healthy,
        survivingStrength,
        mergedInto,
      },
    ]),
  );
}
export function combatResult(s: CombatState) {
  if (!s.end) return;
  const survivors = s.encounter.version >= 4 && s.end.winner ? reviewSurvivors(s.units) : undefined;
  return {
    version: s.encounter.version,
    contract: s.contract,
    encounterId: s.encounter.id,
    ...('attachments' in s.encounter && s.encounter.attachments
      ? { characters: sorted(s.units.filter((u) => u.commander)).map(characterOutcome) }
      : {}),
    ...('scene' in s.encounter ? { scene: s.encounter.scene } : {}),
    navigation: s.encounter.navigation,
    cardSha256: s.cardSha256,
    seed: s.encounter.seed,
    finalRng: s.rng,
    ticks: s.tick,
    ...s.end,
    units: s.units.map((u) => ({
      id: u.id,
      sourceUnitId: u.sourceUnitId,
      side: u.side,
      initialStrength: u.initialStrength,
      remainingStrength: u.strength,
      losses: u.initialStrength - u.strength,
      disposition: u.disposition,
      spell137Used: u.commander?.spent.filter((x) => x === 137).length ?? u.caster?.used ?? 0,
      ...survivors?.get(u.id),
    })),
  };
}
export function exportCombat(s: CombatState) {
  return structuredClone({
    version: s.encounter.version,
    contract: s.contract,
    cardSha256: s.cardSha256,
    encounter: s.encounter,
    tick: s.tick,
    inputs: s.inputs,
  });
}
export const combatReplaySchema = z
  .object({
    version: z.union([
      z.literal(1),
      z.literal(2),
      z.literal(3),
      z.literal(4),
      z.literal(5),
      z.literal(6),
      z.literal(7),
      z.literal(8),
    ]),
    contract: z.enum([
      COMBAT_CONTRACT,
      MIXED_COMBAT_CONTRACT,
      CAMPAIGN_COMBAT_CONTRACT,
      ROSTER_COMBAT_CONTRACT,
      TERRAIN_COMBAT_CONTRACT,
      CHARACTER_COMBAT_CONTRACT,
      AI_COMBAT_CONTRACT,
      FIELD_CAMPAIGN_CONTRACT,
    ]),
    cardSha256: z.string().regex(/^[a-f0-9]{64}$/),
    encounter: encounterSchema,
    tick: z.number().int().min(0).max(COMBAT_TICK_LIMIT),
    inputs: z
      .array(z.object({ tick: z.number().int().min(0), command: commandSchema }).strict())
      .max(2048),
  })
  .strict();
export function replayCombat(
  input: unknown,
  cards: readonly number[],
  expectedSha256 = CARD_SHA256,
) {
  const r = combatReplaySchema.parse(input);
  if (r.cardSha256 !== expectedSha256) throw Error('Combat-card fingerprint mismatch');
  let s = createCombat(r.encounter, cards, r.cardSha256);
  if (r.version !== r.encounter.version || r.contract !== s.contract)
    throw Error('Replay contract/version mismatch');
  for (const entry of r.inputs) {
    if (entry.tick < s.tick || entry.tick > r.tick) throw Error('Invalid command chronology');
    while (s.tick < entry.tick) {
      const next = stepCombat(s);
      if (next === s) throw Error('Command follows terminal result');
      s = next;
    }
    const issued = issueCombat(s, entry.command);
    if (!issued.result.ok) throw Error(issued.result.reason);
    s = issued.state;
  }
  while (s.tick < r.tick) {
    const next = stepCombat(s);
    if (next === s) throw Error('Replay extends beyond terminal tick');
    s = next;
  }
  return s;
}
/** Recompute, compare every field, and return a fresh result. This is validation,
 * never authorization to apply losses, XP, items or occupation to a campaign. */
export function validateCombatResult(
  input: unknown,
  replay: unknown,
  cards: readonly number[],
  sha256 = CARD_SHA256,
) {
  const expected = combatResult(replayCombat(replay, cards, sha256));
  if (!expected || JSON.stringify(input) !== JSON.stringify(expected))
    throw Error('Result does not match deterministic replay');
  return expected;
}
