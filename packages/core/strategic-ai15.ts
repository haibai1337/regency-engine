/** Original-inspired priorities over the real 1.5 orders. Thresholds/bounds are HD policy;
 * source provenance and deliberately excluded Sierra subsidies are documented separately. */
import type { Army, Birthright15Campaign as State, Scenario } from './schema';
import type { CharacterOverlays35 } from './character-sheets';
import type { CourtRequest15, DevelopmentOrder15 } from './court-actions-state15';
import type { RegencyAuthorization15 } from './regency-state15';
import type { MilitaryAction15 } from './warfare-state15';
import { actionOpportunitySummary15, previewDevelopmentOrder15 } from './court-actions15';
import { courtEventCount15 } from './journal-sharing15';
import { militaryActionQuote15 } from './warfare15';
import { militaryDue15 } from './military-payment15';
import { recruitmentProblem, movementCost } from './military';
import { allied, mayEnter, mayInvade, investitureGarrison, hostileFortLevel } from './warfare';
import { provinceController } from './domains';
import { armyPower, relation } from './selectors';
import { autoResolve } from './combat';
import { diplomaticReaction } from './diplomacy';
import { playerControls } from './fealty';
import { rulingRegent } from './regents';
import { regencyResources15 } from './regency15';
import { economicForecasts15, npcDecisionForecast15, npcOperatingForecast15, type EconomicForecast15 } from './economy15';
import { findById, freezeData, frozenLookup, isImmutableData, sameData } from './immutable-data';
import { goldFromGB, goldFromLegacyGB, regencyPoints as rp } from './quantities';
import { compareIds } from './order';
import { npcPayrollExempt } from './economy';
import { realmSpellSupport15, SUMMONING_TYPES15 } from './trade-magic15';
import { holdingContact15 } from './holding-status15';
import { diplomaticAssetProblem15 } from './diplomacy15';
import {
  MONSTER_COMPLETION15, monsterRecruitmentProblem15, monsterProvider15,
} from './monster-units15';

const SOURCE_REALM_SPELLS = [
  'bless-land',
  'blight',
  'warding',
  'demagogue',
  'raze',
  'stronghold',
  'summoning',
  'bless-army',
  'death-plague',
  'legion-of-the-dead',
  'mass-destruction',
];

export const NPC_POLICY15 = Object.freeze({
  version: 1,
  freeOrders: 10,
  marchesPerArmy: 2,
  musters: 2,
  candidates: 8,
  pathNodes: 32,
  pathDepth: 4,
  attackMargin: 1.25,
});

/** Whether two campaigns hold exactly the same data apart from the RNG position and the
 * original-AI selector rows, the only things an NPC decision writes before it plans. */
function sameEconomicState15(a: State, b: State) {
  if (a.courtActions15?.events.length !== b.courtActions15?.events.length) return false;
  const keys = (x: object, y: object) => new Set([...Object.keys(x), ...Object.keys(y)]);
  for (const k of keys(a, b)) {
    if (k === 'rng') continue;
    const x = a[k as keyof State],
      y = b[k as keyof State];
    if (x === y) continue;
    if (k !== 'courtActions15' || !x || !y) {
      if (!sameData(x, y)) return false;
      continue;
    }
    const ja = x as unknown as Record<string, unknown>,
      jb = y as unknown as Record<string, unknown>;
    for (const j of keys(ja, jb)) {
      if (j !== 'state') {
        if (!sameData(ja[j], jb[j])) return false;
        continue;
      }
      const pa = ja.state as Record<string, unknown>,
        pb = jb.state as Record<string, unknown>;
      for (const m of keys(pa, pb)) if (m !== 'originalAI' && !sameData(pa[m], pb[m])) return false;
    }
  }
  return true;
}
let npcForecast15:
  | { s: WeakRef<State>; sc: Scenario; b: CharacterOverlays35; rows: readonly EconomicForecast15[] }
  | undefined;
/** Explicit all-domain quote. Identical shadows can reuse the last frozen result
 * while its snapshot is live, without keeping an old campaign alive for the cache.
 * The ordinary planner instead requests rows lazily within one decision. */
export function npcCashForecasts15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
): readonly EconomicForecast15[] {
  const known = npcForecast15, snapshot = known?.s.deref();
  if (known && snapshot && known.sc === sc && known.b === b && (snapshot === s || sameEconomicState15(snapshot, s)))
    return known.rows;
  const rows = economicForecasts15(s, sc, { overlays: b, includeRegency: false });
  if (isImmutableData(s) && isImmutableData(sc) && isImmutableData(b))
    npcForecast15 = { s: new WeakRef(s), sc, b, rows: freezeData(rows) };
  return rows;
}
export function npcCashForecast15(
  rows: readonly EconomicForecast15[],
  realmId: string,
): EconomicForecast15 {
  const row = rows.find((r) => r.realmId === realmId);
  if (!row) throw new Error(`Unknown economic domain ${realmId}`);
  return row;
}

export function npcAuthorization15(
  s: State,
  sc: Scenario,
  realmId: string,
): RegencyAuthorization15 {
  const ruler = rulingRegent(sc, realmId, s);
  if (!ruler) throw Error('No identified NPC ruler');
  return {
    realmId,
    characterId: ruler.id,
    mode: 'basic',
    kind: 'selected-policy',
    reference: 'strategic-npc-v1',
  };
}

// Court events, orders and military reports are appended in season order. Rounds
// need a separate check: Maintenance can precede round one in a new season.
function seasonRows15<T>(rows: T[], turn: number, season: (row: T) => number) {
  let lo = 0, hi = rows.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (season(rows[mid]!) < turn) lo = mid + 1;
    else hi = mid;
  }
  return lo ? rows.slice(lo) : rows;
}
function freeOrders15(s: State, actor: string) {
  const cp = s.courtActions15!.state;
  const free = seasonRows15(s.courtActions15!.events, s.turn, (e) => e.seasonIndex).filter((e) =>
    e.seasonIndex === s.turn && e.round === s.domainTurn!.round &&
    'authorization' in e.request && e.request.authorization.realmId === actor &&
    ![
      'reserve', 'commit', 'resolve', 'respond', 'npc-response',
      'diplomatic-response', 'original-npc-intent',
    ].includes(e.request.kind),
  );
  const freeStrategic = seasonRows15(cp.orders, s.turn, (o) => o.quote.seasonIndex).filter((o) =>
    o.status !== 'released' && o.quote.strategic && !o.quote.standard &&
    o.authorization.realmId === actor && o.quote.seasonIndex === s.turn &&
    o.quote.round === s.domainTurn!.round,
  ).length;
  return { free, allowFree: free.length + freeStrategic < NPC_POLICY15.freeOrders };
}

function directions15(provinces: Scenario['provinces']) {
  return new Map(provinces.map((p) => [p.id, Object.freeze([...p.adjacent].sort(compareIds))]));
}

// These probes depend on the exact stack and destination. The cache exists for
// one decision, never across an applied order, and records negative results too.
function armyProbe15<T>(probe: (army: Army, goal: string) => T) {
  const cache = new Map<Army, Map<string, T>>();
  return (army: Army, goal: string) => {
    let goals = cache.get(army);
    if (!goals) cache.set(army, (goals = new Map()));
    if (goals.has(goal)) return goals.get(goal) as T;
    const value = probe(army, goal);
    goals.set(goal, value);
    return value;
  };
}

// One actor's view for this decision. Both false and a zero reaction are results.
function realmProbe15<T extends boolean | number>(probe: (id: string) => T) {
  const cache = new Map<string, T>();
  return (id: string) => {
    const known = cache.get(id);
    if (known !== undefined) return known;
    const result = probe(id);
    cache.set(id, result);
    return result;
  };
}

function militaryContext15(s: State, sc: Scenario, actor: string) {
  const cp = s.courtActions15!.state;
  const { free, allowFree } = freeOrders15(s, actor);
  const provinces = new Map(s.provinces.map((p) => [p.id, p]));
  const at = new Map<string, Army[]>();
  for (const army of s.armies) {
    if (!army.units.length) continue;
    const list = at.get(army.provinceId);
    if (list) list.push(army);
    else at.set(army.provinceId, [army]);
  }
  const armies = s.armies.filter((a) => a.units.length && a.realmId === actor).sort((a, b) => compareIds(a.id, b.id));
  const own = s.provinces.filter((p) => p.owner === actor).sort((a, b) => compareIds(a.id, b.id));
  const occupied = s.provinces
    .filter((p) => p.occupiedBy === actor && p.owner !== actor)
    .sort((a, b) => compareIds(a.id, b.id));
  const funds = regencyResources15(s, actor);
  const isAlly = realmProbe15((id) => allied(s, actor, id));
  const canInvade = realmProbe15((id) => mayInvade(s, actor, id));
  const reaction = realmProbe15((id) => diplomaticReaction(s, actor, id));
  // Invasion is directional. The reverse query belongs to hostility only.
  const hostile = realmProbe15((id) => !isAlly(id) && (canInvade(id) || mayInvade(s, id, actor)));
  const edges = frozenLookup(sc.provinces, directions15) ?? directions15(sc.provinces);
  const adjacent = (id: string) => edges.get(id) ?? [];
  const powerAt = (id: string, friendly: boolean) =>
    (at.get(id) ?? [])
      .filter((a) => (friendly ? a.realmId === actor : hostile(a.realmId)))
      .reduce((n, a) => n + armyPower(a, sc), 0);
  const pressure = new Map<string, number>();
  for (const p of [...own, ...occupied])
    pressure.set(
      p.id,
      powerAt(p.id, false) + adjacent(p.id).reduce((n, id) => Math.max(n, powerAt(id, false)), 0),
    );
  const reports = seasonRows15(cp.military?.reports ?? [], s.turn, (r) => r.season).filter(
    (r) => r.realmId === actor && r.season === s.turn,
  );
  const musterCount = free.filter(
    (e) => e.request.kind === 'military' && ['muster', 'native-muster'].includes(e.request.action.kind),
  ).length;
  const moves = free.filter(
    (e) => e.request.kind === 'military' && ['march', 'withdraw'].includes(e.request.action.kind),
  );
  const moved = (a: Army) =>
    moves.filter(
      (e) =>
        e.request.kind === 'military' &&
        'armyId' in e.request.action &&
        e.request.action.armyId === a.id,
    ).length;
  const visited = (a: Army, id: string) =>
    reports.some(
      (r) =>
        r.armyId === a.id &&
        ['march', 'withdraw'].includes(r.kind) &&
        (r.from === id || r.to === id),
    );
  const native = (a: Army) => a.units.every((u) => sc.units.some((p) => p.id === u.type && p.pc));
  const debts = new Map<Army, bigint | null>();
  const due = (a: Army) => {
    if (!debts.has(a))
      debts.set(a, native(a) ? a.units.reduce((n, u) => n + militaryDue15(s, sc, actor, u.id), 0n) : null);
    return debts.get(a) ?? null;
  };
  const safeAttack = armyProbe15((a: Army, id: string) => {
    const defenders = (at.get(id) ?? []).filter((e) => !isAlly(e.realmId));
    const result = autoResolve.resolve({
      attacker: a,
      defenders,
      provinceId: id,
      state: s,
      scenario: sc,
    });
    return result.attackPower > result.defensePower * NPC_POLICY15.attackMargin;
  });

  // Bounded directed BFS: move only toward a concrete threatened province/front, never patrol aimlessly.
  const route = armyProbe15((a: Army, goal: string) => {
    const queue = [{ id: a.provinceId, first: '', depth: 0 }],
      seen = new Set([a.provinceId]);
    for (let i = 0; i < queue.length && i < NPC_POLICY15.pathNodes; i++) {
      const here = queue[i]!;
      if (here.depth >= NPC_POLICY15.pathDepth) continue;
      for (const id of adjacent(here.id)) {
        if (seen.has(id) || movementCost(s, sc, { ...a, provinceId: here.id }, id) === null)
          continue;
        seen.add(id);
        const p = provinces.get(id)!;
        if (
          !mayEnter(s, actor, p) ||
          ((at.get(id) ?? []).some((e) => !isAlly(e.realmId)) &&
            (id !== goal || !safeAttack(a, id)))
        )
          continue;
        const first = here.first || id;
        if (id === goal) return first;
        if (isAlly(provinceController(p)))
          queue.push({ id, first, depth: here.depth + 1 });
      }
    }
    return null;
  });
  return {
    allowFree, provinces, at, armies, own, occupied, funds, isAlly, canInvade, reaction, hostile,
    adjacent, powerAt, pressure,
    musterCount, moved, visited, native, due, safeAttack, route,
  };
}

/** The selector varies only RNG and intent. Reuse its read-only inputs for all
 * candidate attempts, then discard both caches before the next command. */
export function strategicDecision15(s: State, sc: Scenario, b: CharacterOverlays35) {
  const actor = s.domainTurn!.order[s.domainTurn!.cursor]!;
  let world: ReturnType<typeof militaryContext15> | undefined;
  return {
    budget: npcDecisionForecast15(s, sc, b),
    military: () => (world ??= militaryContext15(s, sc, actor)),
  };
}

/** Authored 1.5 choice; never edits recovered selector tables or consumes event RNG. */
export function planMonsterAcquisition15(
  s: State, sc: Scenario, onlyIcon?: number, delegatePlayer = false,
): CourtRequest15 | null {
  const actor = s.domainTurn?.order[s.domainTurn.cursor];
  if (!actor || (!delegatePlayer && playerControls(s, sc, actor)) || !monsterProvider15(s, sc, actor)) return null;
  const cp = s.courtActions15?.state;
  if (!cp || cp.awaitingMaintenance || cp.orders.some((o) => ['reserved', 'committed'].includes(o.status))) return null;
  const { free, allowFree } = freeOrders15(s, actor);
  if (
    !allowFree ||
    free.filter((e) => e.request.kind === 'military' && e.request.action.kind === 'muster').length >= NPC_POLICY15.musters
  ) return null;
  const authorization = npcAuthorization15(s, sc, actor);
  for (const rule of MONSTER_COMPLETION15.units.filter((u) => onlyIcon === undefined || u.icon === onlyIcon))
    for (const p of [...s.provinces].sort((a, b) => compareIds(a.id, b.id))) {
      const unitType = `pc-unit-${rule.icon}`;
      if (monsterRecruitmentProblem15(s, sc, actor, p.id, unitType)) continue;
      const action = { kind: 'muster' as const, provinceId: p.id, unitType };
      try {
        const quote = militaryActionQuote15(s, sc, actor, action);
        // Retain two seasons of actual paid support plus a modest operating reserve.
        if (quote.funded && regencyResources15(s, actor).goldAvailable - quote.gold >= goldFromLegacyGB(2 + rule.upkeepGB * 2))
          return { kind: 'military', authorization, action };
      } catch { /* Same invalid-candidate behavior as ordinary NPC military planning. */ }
    }
  return null;
}

/** One journaled transition per scheduler continuation. No hidden loop, RNG or external intent.
 * Pending orders, quotas and visited locations derive entirely from saved Court history. */
export function planStrategicNPC15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  sourceAction?: number,
  sourceTarget?: string,
  sharedEconomy?: (() => EconomicForecast15) | ReturnType<typeof strategicDecision15>,
  delegatePlayer = false,
): CourtRequest15 {
  const cp = s.courtActions15!.state,
    phase = s.domainTurn!;
  const pending = cp.orders.find((o) => o.status === 'reserved' || o.status === 'committed');
  if (pending) {
    const responder =
      pending.status === 'committed'
        ? pending.quote.targets[pending.index]?.responders[pending.responseIndex]
        : null;
    if (responder && (delegatePlayer || !playerControls(s, sc, responder)))
      return {
        kind: 'npc-response',
        orderId: pending.id,
        authorization: npcAuthorization15(s, sc, responder),
        ...(delegatePlayer && playerControls(s, sc, responder) ? { delegatedPlayer: true as const } : {}),
      };
    if (responder || (!delegatePlayer && playerControls(s, sc, pending.authorization.realmId)))
      throw Error('A player decision is required');
    return {
      kind: pending.status === 'reserved' ? 'commit' : 'resolve',
      orderId: pending.id,
      authorization: pending.authorization,
    };
  }
  const actor = phase.order[phase.cursor]!;
  if (cp.awaitingMaintenance || (!delegatePlayer && playerControls(s, sc, actor)))
    throw Error('The player or Maintenance owns this checkpoint');
  const authorization = npcAuthorization15(s, sc, actor);
  const end: CourtRequest15 = { kind: 'end-slot', authorization };
  // Explicit gaps in the 1.5 command catalogue: no numeric legacy API is used as a shortcut.
  if (sourceAction !== undefined && [0, 35, 36, 81].includes(sourceAction)) return end;
  if (
    sourceAction !== undefined &&
    sourceAction >= 64 &&
    sourceAction <= 74 &&
    !realmSpellSupport15(sc, SOURCE_REALM_SPELLS[sourceAction - 64]!).implemented
  )
    return end;
  if (
    sourceAction !== undefined &&
    sourceAction >= 23 &&
    sourceAction <= 26 &&
    s.turn <= { easy: 4, medium: 3, hard: 2 }[s.difficulty] &&
    !cp.orders.some(
      (o) =>
        o.status === 'completed' &&
        o.order.kind === 'declare-war' &&
        o.authorization.realmId === s.playerRealm,
    ) &&
    !s.history.some(
      (h) =>
        h.actor === s.playerRealm && h.command.type === 'ProposeTreaty' && h.command.kind === 'war',
    )
  )
    return end;
  const availability = actionOpportunitySummary15(s, sc, b, actor, authorization.characterId);
  if (!availability.actor.eligible) return end;
  if (sourceAction === 61) return planMonsterAcquisition15(s, sc, 25, delegatePlayer) ?? end;
  if (sourceAction === undefined) {
    const monster = planMonsterAcquisition15(s, sc, undefined, delegatePlayer);
    if (monster) return monster;
  }
  const decision = typeof sharedEconomy === 'object' ? sharedEconomy : undefined;
  const {
    allowFree, provinces, at, armies, own, occupied, funds, isAlly, canInvade, reaction, hostile,
    adjacent, powerAt, pressure,
    musterCount, moved, visited, native, due, safeAttack, route,
  } = decision ? decision.military() : militaryContext15(s, sc, actor);
  let economic: EconomicForecast15 | undefined;
  const economy = () =>
    (economic ??= decision ? decision.budget(actor)
      : typeof sharedEconomy === 'function' ? sharedEconomy()
      : npcOperatingForecast15(s, sc, b, actor));
  const operatingReserve = () => {
    const row = economy();
    return row.expenses.payable > row.income.ordinary
      ? row.expenses.payable - row.income.ordinary
      : 0n;
  };
  let sourceMarchGoal: string | undefined;
  const military = (action: MilitaryAction15, reserve = 0n): CourtRequest15 | null => {
    if (!allowFree) return null;
    if (sourceAction !== undefined) {
      const moving = sourceAction >= 1 && sourceAction <= 11;
      if (
        action.kind === 'muster' &&
        sc.units.find((u) => u.id === action.unitType)?.pc?.icon !== sourceAction - 36
      )
        return null;
      if (action.kind === 'muster' && (sourceAction < 37 || sourceAction > 60)) return null;
      if (action.kind === 'native-muster' && action.nativeAction !== sourceAction) return null;
      if (action.kind !== 'native-muster' && (sourceAction === 62 || sourceAction === 63))
        return null;
      if (
        ['fund', 'join', 'split', 'besiege'].includes(action.kind) &&
        !moving &&
        sourceAction !== 34
      )
        return null;
      if ((action.kind === 'march' || action.kind === 'withdraw') && !moving) return null;
      if (action.kind === 'withdraw' && sourceAction !== 9) return null;
      if (action.kind === 'march') {
        if (sourceAction === 9) return null;
        const name = sc.originalStrategicAI!.actions[sourceAction]!.name;
        const p = provinces.get(sourceMarchGoal ?? action.destination)!;
        if (name.endsWith('_FOE') && p.owner === actor) return null;
        if (name.endsWith('_OWN') && p.owner !== actor) return null;
        if (
          name.includes('ATTACK') &&
          !(at.get(p.id) ?? []).some((a) => !isAlly(a.realmId))
        )
          return null;
        if (sourceTarget && p.owner !== actor && p.owner !== sourceTarget && p.occupiedBy !== actor)
          return null;
      }
    }
    try {
      const q = militaryActionQuote15(s, sc, actor, action);
      return q.funded && funds.goldAvailable - q.gold >= reserve
        ? { kind: 'military', authorization, action }
        : null;
    } catch {
      return null;
    } // Ineligible candidates are expected; accepted commands still fully validate.
  };
  const order = (o: DevelopmentOrder15, reserve = 0n): CourtRequest15 | null => {
    if (sourceAction !== undefined) {
      const holdingType = ['law', 'guild', 'temple', 'source'];
      const matches =
        (o.kind === 'declare-war' && sourceAction >= 23 && sourceAction <= 26) ||
        (o.kind === 'investiture' && sourceAction === 34) ||
        (o.kind === 'diplomacy' && [27, 28, 29, 30].includes(sourceAction)) ||
        (o.kind === 'agitate' && [12, 13].includes(sourceAction)) ||
        (o.kind === 'build-road' && sourceAction === 14) ||
        (o.kind === 'assassinate' && sourceAction === 31) ||
        (o.kind === 'fortify' && sourceAction === 32) ||
        (o.kind === 'create-holding' &&
          sourceAction >= 19 &&
          sourceAction <= 22 &&
          o.holdingType === holdingType[sourceAction - 19]) ||
        (o.kind === 'contest' &&
          sourceAction >= 15 &&
          sourceAction <= 18 &&
          s.holdings.find((h) => h.id === o.targetHoldingId)?.type ===
            holdingType[sourceAction - 15]) ||
        (o.kind === 'rule-province' && sourceAction === 75) ||
        (o.kind === 'rule-holding' &&
          sourceAction >= 76 &&
          sourceAction <= 79 &&
          s.holdings.find((h) => h.id === o.holdingId)?.type === holdingType[sourceAction - 76]) ||
        (o.kind === 'restore-holding' &&
          sourceAction >= 76 &&
          sourceAction <= 79 &&
          s.holdings.find((h) => h.id === o.targetHoldingId)?.type ===
            holdingType[sourceAction - 76]) ||
        (o.kind === 'forge-ley' && sourceAction === 33) ||
        (o.kind === 'trade-route' && sourceAction === 80) ||
        (o.kind === 'cast-realm' && sourceAction >= 64 && sourceAction <= 74);
      if (!matches || (sourceTarget && 'targetRealmId' in o && o.targetRealmId !== sourceTarget))
        return null;
    }
    try {
      const q = previewDevelopmentOrder15(s, sc, b, authorization, o);
      if (
        q.standard ? !availability.standardAvailable || !availability.personalAvailable : !allowFree
      )
        return null;
      return q.funded && funds.goldAvailable - q.gold >= reserve
        ? {
            kind: 'reserve',
            authorization,
            orderId: `npc-v1-${s.turn}-${courtEventCount15(s)}`,
            order: o,
          }
        : null;
    } catch {
      return null;
    }
  };
  const ready = (a: Army) => {
    const cost = due(a);
    return cost !== null && (cost === 0n || !!military({ kind: 'fund', armyId: a.id }));
  };
  const executeMarch = (a: Army, destination: string, withdraw = false, goal = destination) => {
    sourceMarchGoal = goal;
    if (!allowFree || moved(a) >= NPC_POLICY15.marchesPerArmy || !ready(a)) return null;
    // Check the real march now on a read-only funded projection; no invented funding is executed.
    const cost = due(a)!;
    let projection = s;
    if (cost) {
      projection = {
        ...s,
        courtActions15: {
          ...s.courtActions15!,
          state: {
            ...cp,
            military: {
              reports: cp.military?.reports ?? [],
              funding: [
                ...(cp.military?.funding ?? []),
                ...a.units.map((u) => ({
                  unitId: u.id,
                  realmId: actor,
                  season: s.turn,
                  amount: militaryDue15(s, sc, actor, u.id),
                  reference: 'read-only-funding-quote',
                })),
              ],
            },
          },
        },
      };
    }
    const action: MilitaryAction15 = {
      kind: withdraw ? 'withdraw' : 'march',
      armyId: a.id,
      destination,
    };
    try {
      const q = militaryActionQuote15(projection, sc, actor, action);
      // Foreign occupation needs both current and next seasonal support before campaigning.
      const dest = provinces.get(destination)!;
      const occupation =
        dest.owner !== actor && !isAlly(provinceController(dest)) ? 240n : 0n;
      if (funds.goldAvailable < cost + q.gold + occupation + (withdraw ? 0n : operatingReserve()))
        return null;
      return cost ? military({ kind: 'fund', armyId: a.id }) : military(action);
    } catch {
      return null;
    }
  };
  // Keep occupation real, paid and stationary. Existing seasonal resolver owns siege damage.
  for (const p of occupied.slice(0, NPC_POLICY15.candidates)) {
    const local = armies.filter((a) => a.provinceId === p.id);
    for (const a of local)
      if (due(a)) {
        const request = military({ kind: 'fund', armyId: a.id });
        if (request) return request;
      }
    if (
      (sourceAction === undefined ||
        sourceAction === 34 ||
        (sourceAction >= 1 && sourceAction <= 11)) &&
      allowFree &&
      local.length &&
      !cp.politics!.occupationFunding.some(
        (f) => f.realmId === actor && f.provinceId === p.id && f.season === s.turn,
      ) &&
      funds.goldAvailable >= 120n
    )
      return { kind: 'fund-occupation', provinceId: p.id, authorization };
    const title = order({ kind: 'investiture', provinceId: p.id, bid: rp(0n) });
    if (title) return title;
    for (const a of local) {
      if (phase.round === 3) {
        const request = military({ kind: 'fund', armyId: a.id, coverage: 'next' });
        if (request) return request;
      }
      for (const f of (s.fortifications ?? [])
        .filter((f) => f.provinceId === p.id && f.level > 0 && !isAlly(f.realmId))
        .slice(0, 2)) {
        const request = military({ kind: 'besiege', armyId: a.id, fortId: f.id });
        if (request) return request;
      }
    }
  }
  // Consolidate actual stacks; never manufacture units or reset retreat restrictions.
  for (const a of armies)
    for (const other of at.get(a.provinceId) ?? []) {
      if (
        other.realmId === actor &&
        compareIds(a.id, other.id) < 0 &&
        a.units.length + (a.characterIds?.length ?? 0) + other.units.length + (other.characterIds?.length ?? 0) <= 15
      ) {
        const request = military({ kind: 'join', armyId: a.id, otherArmyId: other.id });
        if (request) return request;
      }
    }
  const threatened = [...own, ...occupied]
    .filter((p) => (pressure.get(p.id) ?? 0) > powerAt(p.id, true))
    .sort(
      (a, b) =>
        pressure.get(b.id)! - powerAt(b.id, true) - (pressure.get(a.id)! - powerAt(a.id, true)) ||
        compareIds(a.id, b.id),
    );
  // Defend home before offensives. Withdraw only when clearly outmatched, into real safety.
  for (const a of armies) {
    if (!native(a) || a.retreatedTurn === s.turn) continue;
    const p = provinces.get(a.provinceId)!;
    if (
      p.owner !== actor &&
      (pressure.get(p.id) ?? powerAt(p.id, false)) > armyPower(a, sc) * 1.75
    ) {
      for (const id of adjacent(p.id).filter(
        (id) => provinces.get(id)?.owner === actor && !powerAt(id, false),
      )) {
        const request = executeMarch(a, id, true);
        if (request) return request;
      }
    }
    for (const id of adjacent(p.id)) {
      const dest = provinces.get(id)!;
      if (dest.owner === actor && provinceController(dest) !== actor && safeAttack(a, id)) {
        const request = executeMarch(a, id);
        if (request) return request;
      }
    }
  }
  if (sourceAction !== undefined && sourceAction >= 1 && sourceAction <= 11 && sourceAction !== 9) {
    const name = sc.originalStrategicAI!.actions[sourceAction]!.name;
    const enemy = name.endsWith('_FOE');
    const goals = s.provinces
      .filter((p) =>
        enemy
          ? canInvade(p.owner) && (!sourceTarget || p.owner === sourceTarget)
          : p.owner === actor,
      )
      .filter((p) => {
        const count = (at.get(p.id) ?? [])
          .filter((a) => a.realmId === actor)
          .reduce((n, a) => n + a.units.length, 0);
        return name.includes('ATTACK')
          ? (at.get(p.id) ?? []).some((a) => !isAlly(a.realmId))
          : name.includes('REINFORCE')
            ? count > 0
            : name.includes('FILL') || name.includes('UNOCCUP')
              ? count === 0
              : true;
      })
      .sort((a, b) => powerAt(a.id, true) - powerAt(b.id, true) || compareIds(a.id, b.id))
      .slice(0, NPC_POLICY15.candidates);
    for (const goal of goals)
      for (const a of armies) {
        if (
          a.provinceId === goal.id ||
          occupied.some((p) => p.id === a.provinceId) ||
          (pressure.get(a.provinceId) ?? 0) >= armyPower(a, sc) ||
          (!enemy && powerAt(goal.id, true) >= armyPower(a, sc)) ||
          !safeAttack(a, goal.id)
        )
          continue;
        const id = route(a, goal.id);
        if (id && !visited(a, id)) {
          const request = executeMarch(a, id, false, goal.id);
          if (request) return request;
        }
      }
  }
  const reinforcement = [
    ...threatened,
    ...occupied.filter(
      (p) =>
        (at.get(p.id) ?? [])
          .filter((a) => a.realmId === actor)
          .reduce((n, a) => n + a.units.length, 0) <
        Math.max(investitureGarrison(s, p), hostileFortLevel(s, p, actor)),
    ),
  ];
  for (const target of reinforcement.slice(0, 4))
    for (const a of armies) {
      if (
        a.provinceId === target.id ||
        occupied.some((p) => p.id === a.provinceId) ||
        (pressure.get(a.provinceId) ?? 0) > 0
      )
        continue;
      const id = route(a, target.id);
      if (id && !visited(a, id)) {
        const request = executeMarch(a, id);
        if (request) return request;
      }
    }
  // A declaration must have a reachable, favorable target, a grievance/hostile reaction,
  // and money for the subsequent march. Existing treaties and liege chains retain protection.
  for (const a of armies) {
    if (
      occupied.some((p) => p.id === a.provinceId) ||
      (pressure.get(a.provinceId) ?? 0) > armyPower(a, sc) ||
      moved(a) >= NPC_POLICY15.marchesPerArmy
    )
      continue;
    for (const id of adjacent(a.provinceId)) {
      const p = provinces.get(id)!,
        target = provinceController(p);
      if (target === actor || isAlly(target) || visited(a, id) || !safeAttack(a, id))
        continue;
      if (canInvade(target)) {
        const request = executeMarch(a, id);
        if (request) return request;
      } else {
        const t = relation(s, actor, target),
          grievance = t && (t.a === actor ? t.grievanceA : t.grievanceB);
        const price = movementCost(s, sc, a, id),
          funding = due(a);
        if (
          (hostile(target) ||
            grievance ||
            reaction(target) <= (sourceAction !== undefined ? 39 : 25)) &&
          // Imperial City is excluded from opportunistic war in the inspected source.
          findById(sc.realms, target)?.original?.index !== 3 &&
          price !== null &&
          funding !== null &&
          funds.goldAvailable >= funding + goldFromLegacyGB(price) + 240n + operatingReserve() &&
          ![a.provinceId, id].some((provinceId) =>
            s.effects.some(
              (e) =>
                e.kind === 'warding' &&
                e.provinceId === provinceId &&
                e.realmId !== actor &&
                e.expiresTurn > s.turn,
            ),
          ) &&
          !(at.get(id) ?? []).some(
            (e) =>
              e.realmId !== target &&
              !isAlly(e.realmId) &&
              !canInvade(e.realmId),
          )
        ) {
          const request = order({ kind: 'declare-war', targetRealmId: target });
          if (request) return request;
        }
      }
    }
  }
  // Approach existing war fronts from the interior without leaving required occupation garrisons.
  const fronts = own
    .filter((p) =>
      adjacent(p.id).some((id) => canInvade(provinceController(provinces.get(id)!))),
    )
    .slice(0, 4);
  for (const a of armies) {
    if (
      occupied.some((p) => p.id === a.provinceId) ||
      fronts.some((p) => p.id === a.provinceId) ||
      (pressure.get(a.provinceId) ?? 0) > 0
    )
      continue;
    for (const p of fronts) {
      const id = route(a, p.id);
      if (id && !visited(a, id)) {
        const request = executeMarch(a, id);
        if (request) return request;
      }
    }
  }
  // Forecast once, lazily, only for discretionary recruitment/development/diplomacy.
  if (!allowFree && !availability.standardAvailable) return end;
  const forecast = economy();
  const reserve = operatingReserve();
  const surplus = forecast.income.ordinary - forecast.expenses.payable;
  if (sourceAction !== undefined) {
    const holdings = s.holdings
      .filter((h) => h.realmId === actor && !h.destroyed)
      .sort((a, b) => compareIds(a.id, b.id));
    if (sourceAction === 12 || sourceAction === 13) {
      const targets = s.provinces
        .filter((p) =>
          sourceAction === 13
            ? p.owner === actor
            : p.owner !== actor &&
              !isAlly(p.owner) &&
              (!sourceTarget || p.owner === sourceTarget) &&
              (hostile(p.owner) || reaction(p.owner) <= 25),
        )
        .sort((a, b) =>
          sourceAction === 13
            ? a.loyalty - b.loyalty || compareIds(a.id, b.id)
            : b.loyalty - a.loyalty || compareIds(a.id, b.id),
        );
      for (const p of targets.slice(0, NPC_POLICY15.candidates)) {
        const request = order(
          {
            kind: 'agitate',
            targets: [
              {
                provinceId: p.id,
                direction: sourceAction === 13 ? 'raise' : 'lower',
                bid: rp(0n),
                goldBid: goldFromGB(0n),
              },
            ],
          },
          reserve,
        );
        if (request) return request;
      }
    }
    if (sourceAction === 32) {
      const targets = [...own].sort(
        (a, b) =>
          Number(adjacent(b.id).some((id) => provinces.get(id)!.owner !== actor)) -
            Number(adjacent(a.id).some((id) => provinces.get(id)!.owner !== actor)) ||
          a.fort - b.fort ||
          compareIds(a.id, b.id),
      );
      for (const p of targets.slice(0, NPC_POLICY15.candidates)) {
        const request = order({ kind: 'fortify', provinceId: p.id }, reserve);
        if (request) return request;
      }
    }
    if (sourceAction === 14) {
      let checked = 0;
      for (const p of own.filter((p) =>
        holdings.some((h) => h.provinceId === p.id && h.type === 'guild'),
      )) {
        for (const to of adjacent(p.id)) {
          if (++checked > NPC_POLICY15.candidates) break;
          const request = order({ kind: 'build-road', from: p.id, to }, reserve);
          if (request) return request;
        }
        if (checked >= NPC_POLICY15.candidates) break;
      }
    }
    if (sourceAction === 31) {
      // MAPAI::FindUnitToAssinate: own territory, full ally territory, own border, elsewhere.
      // Stable ties preserve preview purity instead of reproducing native random candidate skips.
      const priority = (provinceId: string) => {
        if (s.difficulty === 'easy') return 0; // Native caller uses FindUnit, without geographic tiers.
        const owner = s.provinces.find((p) => p.id === provinceId)?.owner;
        const treaty = owner && relation<State['treaties'][number]>(s, actor, owner);
        return owner === actor ? 0 : treaty && ['alliance', 'vassal'].includes(treaty.kind) ? 1
          : own.some((p) => adjacent(p.id).includes(provinceId)) ? 2 : 3;
      };
      const targets = s.armies
        .filter(
          (a) =>
            a.realmId !== actor &&
            !isAlly(a.realmId) &&
            (!sourceTarget || a.realmId === sourceTarget) &&
            (hostile(a.realmId) || reaction(a.realmId) <= 25),
        )
        .sort((a, b) => priority(a.provinceId) - priority(b.provinceId) || compareIds(a.id, b.id))
        .flatMap((a) => a.units.map((u) => ({ army: a, unit: u })))
        .slice(0, NPC_POLICY15.candidates);
      for (const { unit } of targets) {
        const request = order({ kind: 'assassinate', unitId: unit.id, bid: rp(0n) }, reserve);
        if (request) return request;
      }
    }
    if (sourceAction === 28 || sourceAction === 29) {
      const reach = new Set([
        ...own.map((p) => p.id),
        ...own.flatMap((p) => adjacent(p.id)),
        ...holdings.map((h) => h.provinceId),
      ]);
      const assets = (
        sourceAction === 28
          ? s.provinces.map((p) => ({
              kind: 'province' as const,
              id: p.id,
              provinceId: p.id,
              owner: p.owner,
              level: p.level,
            }))
          : s.holdings
              .filter((h) => !h.destroyed)
              .map((h) => ({
                kind: 'holding' as const,
                id: h.id,
                provinceId: h.provinceId,
                owner: h.realmId,
                level: h.level,
              }))
      )
        .filter(
          (x) =>
            x.owner !== actor &&
            reach.has(x.provinceId) &&
            !isAlly(x.owner) &&
            (!sourceTarget || x.owner === sourceTarget) &&
            relation(s, actor, x.owner)?.lastProposalTurn !== s.turn &&
            s.realms.some((r) => r.id === x.owner && !r.eliminated && r.controller !== 'passive'),
        )
        .sort((a, b) => a.level - b.level || compareIds(a.id, b.id))
        .slice(0, NPC_POLICY15.candidates);
      for (const x of assets) {
        const item = {
          kind: x.kind,
          id: x.id,
          direction: 'request' as const,
          ...(x.kind === 'province' ? { includeArmies: true } : {}),
        };
        if (diplomaticAssetProblem15(s, actor, x.owner, item)) continue;
        const request = order(
          {
            kind: 'diplomacy',
            targetRealmId: x.owner,
            treaty: 'unchanged',
            bid: rp(0n),
            offerGold: goldFromGB(0n),
            demandGold: goldFromGB(0n),
            assets: [item],
          },
          reserve,
        );
        if (request) return request;
      }
    }
    if (sourceAction >= 19 && sourceAction <= 22) {
      const type = (['law', 'guild', 'temple', 'source'] as const)[sourceAction - 19]!;
      const footholds = [
        ...new Set([...own.map((p) => p.id), ...holdings.map((h) => h.provinceId)]),
      ];
      for (const provinceId of footholds.slice(0, NPC_POLICY15.candidates)) {
        const request = order(
          { kind: 'create-holding', provinceId, holdingType: type, bid: rp(0n) },
          reserve + 120n,
        );
        if (request) return request;
      }
    }
    if (sourceAction >= 15 && sourceAction <= 18) {
      const type = ['law', 'guild', 'temple', 'source'][sourceAction - 15];
      const targets = s.holdings
        .filter(
          (h) =>
            h.realmId !== actor &&
            h.type === type &&
            !h.destroyed &&
            !isAlly(h.realmId) &&
            (!sourceTarget || h.realmId === sourceTarget) &&
            (hostile(h.realmId) || reaction(h.realmId) <= 25),
        )
        .slice(0, NPC_POLICY15.candidates);
      for (const target of targets)
        for (const attacker of holdings
          .filter((h) => h.provinceId === target.provinceId)
          .slice(0, 2)) {
          const request = order(
            {
              kind: 'contest',
              attackingHoldingId: attacker.id,
              targetHoldingId: target.id,
              bid: rp(0n),
            },
            reserve,
          );
          if (request) return request;
        }
    }
    if (sourceAction === 33 || sourceAction === 80) {
      const type = sourceAction === 33 ? 'source' : 'guild';
      const origins = holdings.filter((h) => h.type === type).slice(0, 3);
      const ends = s.holdings
        .filter(
          (h) =>
            h.type === type &&
            !h.destroyed &&
            (sourceAction === 33 ? h.realmId === actor : isAlly(h.realmId)),
        )
        .slice(0, NPC_POLICY15.candidates);
      for (const origin of origins)
        for (const target of ends) {
          const request = order(
            sourceAction === 33
              ? { kind: 'forge-ley', fromHoldingId: origin.id, toHoldingId: target.id, bid: rp(0n) }
              : {
                  kind: 'trade-route',
                  fromHoldingId: origin.id,
                  toHoldingId: target.id,
                  bid: rp(0n),
                  mode: 'land',
                },
            reserve,
          );
          if (request) return request;
        }
    }
    if (sourceAction >= 64 && sourceAction <= 74) {
      const effect = SOURCE_REALM_SPELLS[sourceAction - 64];
      const spell = sc.spells.find((p) => p.id === effect || p.effect === effect);
      const offensive = [65, 68, 72, 74].includes(sourceAction);
      const targets =
        effect === 'raze'
          ? s.provinces.filter((p) =>
              s.fortifications?.some((f) =>
                f.provinceId === p.id && f.kind === 'castle' && f.level > 0 &&
                !isAlly(f.realmId) && (!sourceTarget || f.realmId === sourceTarget) &&
                (hostile(f.realmId) || reaction(f.realmId) <= 25)),
            )
          : effect === 'stronghold'
            ? s.provinces.filter((p) =>
                s.fortifications?.some((f) => f.provinceId === p.id && f.realmId === actor) ||
                s.holdings.some((h) => h.provinceId === p.id && h.realmId === actor &&
                  h.type === 'source' && holdingContact15(h)),
              )
            : effect === 'legion-of-the-dead' || effect === 'summoning'
              // MAPAI.CPP::FindProv 1703-1708: a province holding the caster's own Source 3+.
              ? s.provinces.filter((p) =>
                  s.holdings.some((h) => h.provinceId === p.id && h.realmId === actor &&
                    h.type === 'source' && !h.destroyed && h.level >= 3),
                )
            : offensive
              ? s.provinces.filter((p) =>
                  !isAlly(p.owner) &&
                  (!sourceTarget || p.owner === sourceTarget) &&
                  (hostile(p.owner) || reaction(p.owner) <= 25),
                )
              : own;
      if (spell)
        for (const p of targets.slice(0, NPC_POLICY15.candidates)) {
          const units = ['bless-army', 'mass-destruction'].includes(effect!)
            ? (at.get(p.id) ?? [])
                .filter((a) => (offensive ? hostile(a.realmId) : a.realmId === actor))
                .flatMap((a) => a.units)
                .filter((u) => effect !== 'bless-army' || !u.blessed)
                .map((u) => u.id)
                .slice(0, 1)
            : [];
          if (
            [66, 67].includes(sourceAction) &&
            s.effects.some(
              (e) => e.provinceId === p.id && e.kind === effect && e.expiresTurn > s.turn,
            )
          )
            continue;
          if (
            sourceAction === 71 &&
            !(at.get(p.id) ?? []).some(
              (a) => a.realmId === actor && a.units.some((u) => !u.blessed),
            )
          )
            continue;
          const forts = (s.fortifications ?? []).filter(
            (f) =>
              f.provinceId === p.id &&
              (effect === 'raze'
                ? f.kind === 'castle' && f.level > 0 && !isAlly(f.realmId)
                : effect === 'stronghold' && f.realmId === actor),
          );
          // Quote each actual fort; a full first fort must not hide another legal target.
          const fortTargets = effect === 'raze'
            ? forts
            : effect === 'stronghold' ? [...forts, undefined] : [undefined];
          // Native NPC Summoning raises one unit; quote each source-supported type, strongest first.
          const summons = effect === 'summoning'
            ? [...SUMMONING_TYPES15].reverse().map((t) => [t.type])
            : [undefined];
          for (const fort of fortTargets)
            for (const summonTypes of summons) {
              const request = order(
                {
                  kind: 'cast-realm',
                  spellId: spell.id,
                  provinceId: p.id,
                  additionalProvinces: [],
                  unitIds: units,
                  ...(sourceAction === 67 ? { direction: 'raise' as const } : {}),
                  ...(fort ? { fortificationId: fort.id } : {}),
                  ...(effect === 'raze' ? { levels: 1 } : {}),
                  ...(summonTypes ? { summonTypes } : {}),
                },
                reserve,
              );
              if (request) return request;
            }
        }
    }
    if (sourceAction === 27 || sourceAction === 30) {
      const neighbors = [
        ...new Set(own.flatMap((p) => adjacent(p.id).map((id) => provinces.get(id)!.owner))),
      ].filter((id) => id !== actor && (!sourceTarget || id === sourceTarget));
      for (const target of neighbors.slice(0, NPC_POLICY15.candidates)) {
        const t = relation(s, actor, target);
        if (t?.kind === 'vassal' || t?.kind === 'alliance' || t?.lastProposalTurn === s.turn)
          continue;
        const request = order(
          {
            kind: 'diplomacy',
            targetRealmId: target,
            treaty: t?.kind === 'war' ? 'peace' : t?.kind === 'pact' ? 'alliance' : 'pact',
            bid: rp(0n),
            offerGold: goldFromGB(0n),
            demandGold: goldFromGB(0n),
            ...(sourceAction === 30 ? { demandTribute: goldFromGB(1n) } : {}),
          },
          reserve,
        );
        if (request) return request;
      }
    }
  }
  // MAPAI.CPP ACTION_MUSTER_CSKL (62): FindProv's own-province/muster-cap/fewest-units choice,
  // ordinary free muster, UnitMusterCost 4 GB and zero native upkeep. ACTION_MUSTER_CSPD (63) has
  // no FindProv province case, so the native executor rerolls; the shared quote reports that.
  if ((sourceAction === 62 || sourceAction === 63) && allowFree && musterCount < NPC_POLICY15.musters) {
    const units = (id: string) =>
      (at.get(id) ?? []).filter((a) => a.realmId === actor).reduce((n, a) => n + a.units.length, 0);
    for (const p of [...own].sort((a, b) => units(a.id) - units(b.id) || compareIds(a.id, b.id))) {
      const request = military(
        { kind: 'native-muster', provinceId: p.id, nativeAction: sourceAction },
        operatingReserve(),
      );
      if (request) return request;
    }
    return end;
  }
  if (
    allowFree &&
    musterCount < NPC_POLICY15.musters
  ) {
    const targets = [
      ...new Map(
        [
          ...threatened,
          ...occupied.filter(
            (p) =>
              (at.get(p.id) ?? [])
                .filter((a) => a.realmId === actor)
                .reduce((n, a) => n + a.units.length, 0) <
              Math.max(investitureGarrison(s, p), hostileFortLevel(s, p, actor)),
          ),
          ...fronts,
          ...own.filter((p) => !powerAt(p.id, true)),
        ].map((p) => [p.id, p]),
      ).values(),
    ].slice(0, NPC_POLICY15.candidates);
    // One modest peacetime garrison per province; active fronts recruit only to a real need.
    for (const p of targets) {
      const count = (at.get(p.id) ?? [])
        .filter((a) => a.realmId === actor)
        .reduce((n, a) => n + a.units.length, 0);
      const need =
        p.occupiedBy === actor
          ? investitureGarrison(s, p)
          : (pressure.get(p.id) ?? 0) > powerAt(p.id, true) || fronts.some((f) => f.id === p.id)
            ? 6
            : 1;
      if (count >= need) continue;
      for (const unit of sc.units
        .filter((u) => u.pc && u.recruitable)
        .sort(
          (a, b) =>
            b.power / Math.max(1, b.cost + b.upkeep) - a.power / Math.max(1, a.cost + a.upkeep) ||
            compareIds(a.id, b.id),
        )) {
        const upkeep = npcPayrollExempt(s, sc, actor) ? 0n : goldFromLegacyGB(unit.upkeep);
        if (surplus < upkeep || recruitmentProblem(s, sc, actor, p.id, unit.id)) continue;
        const request = military(
          { kind: 'muster', provinceId: p.id, unitType: unit.id },
          reserve + upkeep * 2n,
        );
        if (request) return request;
      }
    }
  }
  // Peace when unable to sustain the front; friendly neighbors may negotiate real passage.
  const neighbors = [
    ...new Set(own.flatMap((p) => adjacent(p.id).map((id) => provinces.get(id)!.owner))),
  ]
    .filter((id) => id !== actor)
    .sort(compareIds)
    .slice(0, NPC_POLICY15.candidates);
  for (const target of neighbors) {
    const t = relation(s, actor, target);
    if (t?.kind === 'vassal' || t?.lastProposalTurn === s.turn) continue;
    const peace = hostile(target) && (surplus < 0n || threatened.length > 0);
    const passage =
      !hostile(target) && !isAlly(target) && reaction(target) >= 75;
    if (peace || passage) {
      const request = order(
        {
          kind: 'diplomacy',
          targetRealmId: target,
          treaty: peace ? 'peace' : 'pact',
          offerGold: goldFromGB(0n),
          demandGold: goldFromGB(0n),
          bid: rp(0n),
        },
        reserve,
      );
      if (request) return request;
    }
  }
  for (const h of s.holdings
    .filter((h) => h.realmId === actor && !h.destroyed)
    .sort(
      (a, b) =>
        Number(!!b.contested || !!b.suppression15?.political) -
          Number(!!a.contested || !!a.suppression15?.political) || compareIds(a.id, b.id),
    )
    .slice(0, NPC_POLICY15.candidates)) {
    const request = order(
      h.contested || h.suppression15?.political
        ? { kind: 'restore-holding', targetHoldingId: h.id, bid: rp(0n) }
        : { kind: 'rule-holding', holdingId: h.id, bid: rp(0n) },
      reserve + 120n,
    );
    if (request) return request;
  }
  // Development is lower priority than retaining military and seasonal obligations.
  for (const p of own.slice(0, 3)) {
    const request = order({ kind: 'rule-province', provinceId: p.id }, reserve + 240n);
    if (request) return request;
  }
  return end;
}
