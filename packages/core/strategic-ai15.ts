/** Original-inspired priorities over the real 1.5 orders. Thresholds/bounds are HD policy;
 * source provenance and deliberately excluded Sierra subsidies are documented separately. */
import type { Army, Birthright15Campaign as State, Scenario } from './schema';
import type { CharacterOverlays35 } from './character-sheets';
import type { CourtRequest15, DevelopmentOrder15 } from './court-actions-state15';
import type { RegencyAuthorization15 } from './regency-state15';
import type { MilitaryAction15 } from './warfare-state15';
import { actionOpportunitySummary15, actionThreshold15, previewDevelopmentOrder15 } from './court-actions15';
import { courtEventCount15 } from './journal-sharing15';
import { courtResponder15, bidTurn15 } from './regency-bidding15';
import { STACK_CAPACITY, stackSize, strategicStacks } from './army-stacks';
import { hasStrategicItem15 } from './strategic-items15';
import { observedForces15 } from './spotting15';
import { engagedAttacker15, pendingAttackersAt15, pendingBattleForArmy15 } from './military-ordering15';
import { militaryActionQuote15 } from './warfare15';
import { militaryDue15 } from './military-payment15';
import { charterBetween, militaryDestinations15 } from './maritime';
import { recruitmentProblem, movementCost } from './military';
import { allied, defendsAlly15, fieldOpponents15, fieldStack15, hasAutoRetreat15, mayEnter, mayInvade, investitureGarrison, hostileFortLevel } from './warfare';
import { autoPower15 } from './auto-duels15';
import { officerHealth15 } from './auto-officers15';
import { provinceController } from './domains';
import { armyPower, relation } from './selectors';
import { autoResolve } from './combat';
import { diplomaticReaction, gorgonDiplomacyBlocked15 } from './diplomacy';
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
import { campaignStrategy15, warAllowed15, type Strategy15 } from './npc-strategy15';
import { provinceProjects15, restorationBid15, strategicProjects15 } from './npc-development15';
import { peace15 } from './npc-negotiations15';
import { courtQuote15 } from './court-actions-state15';
import { survivingLieutenant15 } from './intelligence15';
import { recruitCandidateProblem15 } from './lieutenants15';
import {
  MONSTER_COMPLETION15, militaryUpkeepGB15, monsterRecruitmentProblem15, monsterProvider15,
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

export function needsDeputy15(s: State, sc: Scenario, b: CharacterOverlays35, actor: string, ruler: string) {
  return s.courtActions15!.state.intelligence?.deaths.some(d => d.realmId === actor) &&
    s.provinces.some(p => p.owner === actor) && !survivingLieutenant15(s, sc, actor, ruler, 2, b);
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

function militaryContext15(s: State, sc: Scenario, b: CharacterOverlays35, actor: string, strategy?: Strategy15) {
  const cp = s.courtActions15!.state;
  const { free, allowFree } = freeOrders15(s, actor);
  const provinces = new Map(s.provinces.map((p) => [p.id, p]));
  const at = new Map<string, Army[]>();
  const observed = observedForces15(s, actor);
  for (const army of observed.armies) {
    if (!army.units.length) continue;
    const list = at.get(army.provinceId);
    if (list) list.push(army);
    else at.set(army.provinceId, [army]);
  }
  // Independent officers can join a guard below. Never dispatch them as a lone assault column.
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
  const destinations = new Map<string, readonly string[]>();
  const adjacent = (id: string) => {
    if (!strategy || !sc.maritimeRoutes?.length) return edges.get(id) ?? [];
    if (!destinations.has(id))
      destinations.set(id, militaryDestinations15(sc, findById(sc.provinces, id)!).sort(compareIds));
    return destinations.get(id)!;
  };
  const powerAt = (id: string, friendly: boolean) =>
    (at.get(id) ?? [])
      .filter((a) => (friendly ? a.realmId === actor : hostile(a.realmId)))
      .reduce((n, a) => n + armyPower(a, sc), 0);
  // Auto can send only one lead stack against all our local defenders.
  // Enemy reserves matter in a prolonged campaign, not as one giant attack.
  const reinforcements = (id: string) =>
    adjacent(id).reduce((n, near) => strategy
      ? Math.max(n, ...(at.get(near) ?? []).filter(a => hostile(a.realmId)).map(a => armyPower(a, sc)))
      : Math.max(n, powerAt(near, false)), 0);
  const pressure = new Map<string, number>();
  for (const p of [...own, ...occupied])
    pressure.set(
      p.id,
      powerAt(p.id, false) + reinforcements(p.id),
    );
  const reports = seasonRows15(cp.military?.reports ?? [], s.turn, (r) => r.season).filter(
    (r) => r.realmId === actor && r.season === s.turn,
  );
  const musterCount = free.filter(
    (e) => e.request.kind === 'military' && ['muster', 'native-muster'].includes(e.request.action.kind),
  ).length;
  const disbanded = free.some(e => e.request.kind === 'military' && e.request.action.kind === 'disband');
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
  const oppositionAt = (id: string) => (at.get(id) ?? []).filter(e =>
    !isAlly(e.realmId) || defendsAlly15(s, provinces.get(id)!, actor, e.realmId));
  const ruler = strategy && s.characters?.find(d => d.realmId === actor && d.regentId === strategy.p.ruler.id);
  let vulnerability: number | undefined;
  const safeAttack = armyProbe15((a: Army, id: string) => {
    const defenders = oppositionAt(id);
    let rulerMargin = 0;
    if (strategy && ruler && a.characterIds?.includes(ruler.id)) {
      // Troop-only estimates miss independent defenders and unusually powerful officers.
      if (observed.characters?.some(d => d.provinceId === id && d.realmId !== actor))
        defenders.push(...strategicStacks(observed).filter(d => !d.units.length && d.provinceId === id &&
          fieldStack15(s, d, true) && fieldOpponents15(s, provinces.get(id)!, actor, d.realmId)));
      if (defenders.length) {
        if (autoPower15(s, sc, defenders) > 1.5 * autoPower15(s, sc, [a])) return false;
        if (vulnerability === undefined) {
          const { current, maximum } = officerHealth15(s, b, strategy.p.ruler.id);
          const wounds = current * 4 < maximum ? 0.25 : current * 2 < maximum ? 0.12 : 0;
          vulnerability = wounds + (survivingLieutenant15(s, sc, actor, strategy.p.ruler.id, 2, b) ? 0 : 0.1);
        }
        const trapped = hasAutoRetreat15(s, sc, a, id) ? 0 : 0.3;
        rulerMargin = (vulnerability + trapped) * (1.25 - 0.08 * strategy.p.risk);
      }
    }
    const result = autoResolve.resolve({
      attacker: a,
      defenders,
      provinceId: id,
      state: s,
      scenario: sc,
      officers: !!ruler && a.characterIds?.includes(ruler.id),
    });
    if (!strategy) return result.attackPower > result.defensePower * NPC_POLICY15.attackMargin;
    const dest = provinces.get(id)!;
    if (dest.owner === actor && !defenders.length) return true;
    // An empty province can still be untenable. Apply the same visible threat
    // test as the withdrawal below before paying for an immediate round trip.
    if (!defenders.length && canInvade(dest.owner) && !isAlly(dest.owner) &&
        wouldAbandon15(reinforcements(id), armyPower(a, sc) + powerAt(id, true))) return false;
    // Public adjacent stacks are a contingency, never extra friendly power.
    // Paid intelligence can reduce the uncertainty for reported troops.
    const fresh = cp.intelligence?.missions.some(m => m.realmId === actor && m.season === s.turn &&
      m.success && m.units.some(u => u.provinceId === id));
    const support = adjacent(id).reduce((max, near) => Math.max(max,
      ...(at.get(near) ?? []).filter(e => e.realmId === dest.owner && !isAlly(e.realmId))
        .map(e => armyPower(e,sc))),0);
    const leader = (a.characterIds ?? []).length ? 0.03 : 0;
    const response = s.difficulty === 'easy' ? 0 : s.difficulty === 'hard' ? 0.32 : 0.18;
    const exposed = defenders.length > 1 || !!charterBetween(sc, a.provinceId, id);
    // Extra uncertainty for divided fronts and landings. Never count a later
    // arrival as part of this Auto battle or sacrifice an inferior first wave.
    const margin = Math.max(1.25, strategy.p.margin - leader) + (exposed ? 0.06 : 0) + rulerMargin;
    return result.attackPower > result.defensePower * margin &&
      result.attackPower + powerAt(id, true) > result.defensePower +
      support * response * (fresh ? 0.8 : 1);
  });

  // Bounded directed BFS: move only toward a concrete threatened province/front, never patrol aimlessly.
  const route = armyProbe15((a: Army, goal: string) => {
    // A second stack cannot join a full assault group. Repeatedly emptying
    // the interior to supply a safe staging point also triggers fresh musters.
    // Check the final goal even on a multi-step approach. Leave urgent
    // defense, liberation, siege support and direct retreats available.
    const target = provinces.get(goal)!;
    if (strategy && target.owner === actor && provinceController(target) === actor &&
        powerAt(goal, true) >= (pressure.get(goal) ?? 0) &&
        !adjacent(goal).some(id => powerAt(id, false) > powerAt(goal, true))) {
      const stationed = (at.get(goal) ?? []).reduce(
        (n, army) => n + (army.realmId === actor ? army.units.length : 0), 0);
      if (stationed >= STACK_CAPACITY && !(strategy.stage?.id === goal && strategy.objective &&
          stationed < investitureGarrison(s, strategy.objective))) return null;
    }
    const queue = [{ id: a.provinceId, first: '', depth: 0 }],
      seen = new Set([a.provinceId]);
    for (let i = 0; i < queue.length && i < NPC_POLICY15.pathNodes; i++) {
      const here = queue[i]!;
      if (here.depth >= NPC_POLICY15.pathDepth) continue;
      for (const id of adjacent(here.id)) {
        // A charter is its own paid move, never an intermediate land edge.
        if (charterBetween(sc, here.id, id) && (here.depth || id !== goal)) continue;
        if (seen.has(id) || movementCost(s, sc, { ...a, provinceId: here.id }, id) === null)
          continue;
        const p = provinces.get(id)!;
        if (strategy && s.effects.some(e => e.kind === 'warding' && e.realmId !== actor &&
            e.expiresTurn > s.turn && (e.provinceId === id || e.provinceId === here.id))) continue;
        seen.add(id);
        if (
          !mayEnter(s, actor, p) ||
          (oppositionAt(id).length &&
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
    musterCount, disbanded, moved, visited, native, due, safeAttack, route, oppositionAt,
  };
}

const wouldAbandon15 = (threat: number, strength: number) => threat > strength * 1.75;

/** Separate ongoing solvency from money provisioned for a real operation.
 * The march may use its war chest. Purchases cannot. All values are 1/120 GB. */
export function campaignBudget15(row: EconomicForecast15, strategy: Strategy15) {
  const { p, wars, stage, goal, recovering } = strategy;
  const net = row.income.ordinary - row.expenses.payable;
  const shortfall = net < 0n ? -net : 0n;
  const fixed = row.expenses.court + row.expenses.forts + row.expenses.commitments +
    row.expenses.infrastructure + row.expenses.transfers;
  const survival = goldFromGB(BigInt(p.caution >= 6 ? 2 : 1)) + shortfall * BigInt(p.reserves + Number(recovering)) +
    (fixed + row.expenses.militaryPayable) / BigInt(recovering ? 3 : 6);
  // Hold a crossing, two seasons of occupation and the non-priest ceremony.
  const active = wars.filter(id => !strategy.prolonged.has(id) || id === strategy.memory.rival);
  const campaign = goldFromGB(BigInt(active.length * 2 + (stage ? 10 : goal === 'consolidate' ? 6 : 0)));
  return { survival, campaign, net };
}

/** The selector varies only RNG and intent. Reuse its read-only inputs for all
 * candidate attempts, then discard both caches before the next command. */
export function strategicDecision15(s: State, sc: Scenario, b: CharacterOverlays35, advanced = false) {
  const actor = s.domainTurn!.order[s.domainTurn!.cursor]!;
  let world: ReturnType<typeof militaryContext15> | undefined;
  const strategy = advanced ? campaignStrategy15(s, sc, b, actor) : undefined;
  return {
    strategy,
    budget: npcDecisionForecast15(s, sc, b),
    military: () => (world ??= militaryContext15(s, sc, b, actor, strategy)),
  };
}

/** Authored 1.5 choice; never edits recovered selector tables or consumes event RNG. */
export function planMonsterAcquisition15(
  s: State, sc: Scenario, onlyIcon?: number, delegatePlayer = false, reserve = 0n,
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
      if (p.owner !== actor || monsterRecruitmentProblem15(s, sc, actor, p.id, unitType)) continue;
      const action = { kind: 'muster' as const, provinceId: p.id, unitType };
      try {
        const quote = militaryActionQuote15(s, sc, actor, action);
        // Retain two seasons of actual paid support plus a modest operating reserve.
        if (quote.funded && regencyResources15(s, actor).goldAvailable - quote.gold >= reserve + goldFromLegacyGB(2 + rule.upkeepGB * 2))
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
        ? courtResponder15(pending)
        : null;
    if (responder && (delegatePlayer || !playerControls(s, sc, responder)))
      return {
        kind: 'npc-response',
        ...bidTurn15(pending),
        ...(sc.originalStrategicAI ? { strategyVersion: 3 as const } : {}),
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
  const decision = typeof sharedEconomy === 'object' ? sharedEconomy : undefined;
  const strategy = decision?.strategy;
  const end: CourtRequest15 = { kind: 'end-slot', authorization, ...(strategy ? { strategyVersion: 3 as const } : {}) };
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
    !warAllowed15(s)
  )
    return end;
  const availability = actionOpportunitySummary15(s, sc, b, actor, authorization.characterId);
  if (!availability.actor.eligible) return end;
  if (sourceAction === 61) return planMonsterAcquisition15(s, sc, 25, delegatePlayer) ?? end;
  if (sourceAction === undefined && !strategy) {
    const monster = planMonsterAcquisition15(s, sc, undefined, delegatePlayer);
    if (monster) return monster;
  }
  const {
    allowFree, provinces, at, armies, own, occupied, funds, isAlly, canInvade, reaction, hostile,
    adjacent, powerAt, pressure,
    musterCount, disbanded, moved, visited, native, due, safeAttack, route, oppositionAt,
  } = decision ? decision.military() : militaryContext15(s, sc, b, actor);
  let economic: EconomicForecast15 | undefined;
  const economy = () =>
    (economic ??= decision ? decision.budget(actor)
      : typeof sharedEconomy === 'function' ? sharedEconomy()
      : npcOperatingForecast15(s, sc, b, actor));
  const stationed = (id: string) => (at.get(id) ?? []).reduce(
    (n, a) => n + (a.realmId === actor ? a.units.length : 0), 0);
  const inContact = (id: string) => (at.get(id) ?? []).some(a =>
    fieldOpponents15(s, provinces.get(id)!, actor, a.realmId));
  const garrison = (t: State['provinces'][number]) =>
    Math.max(investitureGarrison(s, t), hostileFortLevel(s, t, actor));
  const objective = strategy?.objective;
  const staging = strategy?.stage;
  const assaultNeed = !staging || !objective ? 0 : Math.max(
    garrison(objective), 3,
    Math.min(STACK_CAPACITY, Math.ceil((oppositionAt(objective.id)
      .reduce((n,a) => n + armyPower(a,sc),0) *
        (strategy?.p.margin ?? 1.25) + 10) / 10)),
  );
  const localJob = (id: string) => {
    const t = provinces.get(id)!;
    if (t.occupiedBy === actor && t.owner !== actor) return garrison(t);
    if (t.owner !== actor) return 0;
    const frontier = adjacent(id).some(e => !isAlly(provinces.get(e)!.owner));
    const guard = id === strategy?.capital ? 2 : frontier ? 1 : 0;
    return Math.max(guard, Math.ceil((pressure.get(id) ?? 0) / 11));
  };
  const canSpare = (a: Army) => {
    if (!strategy) return (pressure.get(a.provinceId) ?? 0) === 0;
    return !engagedAttacker15(s, a.id) && a.retreatedTurn !== s.turn &&
      a.charteredTurn !== s.turn && stationed(a.provinceId) - a.units.length >=
        localJob(a.provinceId) + (a.provinceId === staging?.id ? assaultNeed : 0);
  };
  const detached = (id: string) => cp.military?.reports.some(r =>
    r.realmId === actor && r.kind === 'split' && r.season === s.turn && r.from === id);
  const operatingReserve = () => {
    const row = economy();
    const gap = row.expenses.payable > row.income.ordinary
      ? row.expenses.payable - row.income.ordinary
      : 0n;
    if (!strategy) return gap;
    const { survival, campaign } = campaignBudget15(row, strategy);
    return survival + campaign;
  };
  let sourceMarchGoal: string | undefined;
  const military = (action: MilitaryAction15, reserve = 0n): CourtRequest15 | null => {
    if (!allowFree) return null;
    if (sourceAction !== undefined) {
      const moving = sourceAction >= 1 && sourceAction <= 11;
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
  const order = (proposal: DevelopmentOrder15, reserve = 0n, envoy?: string): CourtRequest15 | null => {
    if (strategy && proposal.kind === 'restore-holding') {
      const bid = restorationBid15(s, strategy, proposal.targetHoldingId, proposal.bid, funds.availableForNewObligations);
      if (bid === null) return null;
      proposal = { ...proposal, bid };
    }
    const o = proposal;
    if (strategy) {
      if (o.kind === 'rule-holding' && cp.orders.some(prior =>
        prior.authorization.realmId === actor && prior.quote.seasonIndex === s.turn &&
        prior.order.kind === 'rule-holding' && prior.order.holdingId === o.holdingId &&
        prior.status === 'completed' && !prior.results[0]?.success)) return null;
      if (o.kind === 'declare-war' && (!warAllowed15(s) || strategy.goal !== 'prepare' ||
          strategy.objective?.owner !== o.targetRealmId || strategy.recovering)) return null;
      if (o.kind === 'diplomacy' && strategy.recovering &&
          (o.treaty === 'vassal' || o.demandGold || o.demandTribute)) return null;
      if (o.kind === 'fortify' && ((economy().result?.netOperating ?? 0n) < 120n || funds.goldAvailable < reserve + 720n))
        return null;
    }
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
      // The ordinary quote checks a deputy's appointment and personal opportunity.
      const signer = envoy && o.kind === 'diplomacy' ? { ...authorization, characterId: envoy } : authorization;
      let q = previewDevelopmentOrder15(s, sc, b, signer, o);
      // At home, cash can replace discretionary RP one for one. Buy only
      // the improvement still useful before opposition, never the base fee.
      if (strategy && o.kind === 'agitate' && o.targets.length === 1 &&
          funds.goldAvailable - reserve >= goldFromGB(20n)) {
        const target = o.targets[0]!;
        const site = provinces.get(target.provinceId);
        if (target.direction === 'raise' && site?.owner === actor && site.loyalty <= 1) {
          const need = actionThreshold15(o, q, q.targets[0]!) + target.bid - 1n;
          const spare = (funds.goldAvailable - reserve - q.gold) / 120n;
          const goldBid = goldFromGB(need <= 0n ? 0n : need < spare ? need : spare);
          if (target.bid || goldBid) {
            proposal = { ...o, targets: [{ ...target, bid: rp(0n), goldBid }] };
            q = previewDevelopmentOrder15(s, sc, b, signer, proposal);
          }
        }
      }
      if (strategy && q.rp > 0n && o.kind !== 'investiture' && o.kind !== 'cast-realm' &&
          funds.availableForNewObligations - q.rp < strategy.reserveRP) return null;
      if (
        q.standard ? !availability.standardAvailable ||
          (signer === authorization && !availability.personalAvailable) : !allowFree
      )
        return null;
      return q.funded && funds.goldAvailable - q.gold >= reserve
        ? {
            kind: 'reserve',
            authorization: signer,
            orderId: `npc-v1-${s.turn}-${courtEventCount15(s)}`,
            order: proposal,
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
    if (strategy && !withdraw) {
      if (a.charteredTurn === s.turn) return null;
      if (visited(a, destination)) return null;
      if (a.provinceId === strategy.capital && (pressure.get(a.provinceId) ?? 0) > 0 &&
          powerAt(a.provinceId, true) - armyPower(a, sc) < pressure.get(a.provinceId)!) return null;
      const target = provinces.get(destination)!;
      if (!isAlly(provinceController(target)) && !safeAttack(a, destination)) return null;
      if (target.owner !== actor && !isAlly(provinceController(target)) &&
          (strategy.goal !== 'invade' || strategy.objective?.id !== destination ||
            a.units.length < Math.min(assaultNeed, STACK_CAPACITY - (a.characterIds?.length ?? 0)))) return null;
    }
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
              ...cp.military,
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
      const buffer = strategy ? campaignBudget15(economy(), strategy).survival : operatingReserve();
      if (funds.goldAvailable < cost + q.gold + occupation + (withdraw ? 0n : buffer))
        return null;
      return cost ? military({ kind: 'fund', armyId: a.id }) : military(action);
    } catch {
      return null;
    }
  };
  if (strategy && sourceAction === undefined) {
    // A treaty can expire under a visiting stack. Leave vacant ground by a
    // quoted withdrawal. Opposing troops still present face the battle sweep.
    for (const a of armies) {
      const p = provinces.get(a.provinceId)!;
      if (mayEnter(s, actor, p) || inContact(p.id) || engagedAttacker15(s, a.id) ||
          a.retreatedTurn === s.turn || a.charteredTurn === s.turn) continue;
      const exits = adjacent(p.id).map(id => provinces.get(id)!)
        .filter(t => isAlly(provinceController(t)) && !inContact(t.id))
        .sort((a, b) => Number(provinceController(b) === actor) - Number(provinceController(a) === actor) ||
          compareIds(a.id, b.id));
      for (const exit of exits) {
        const request = executeMarch(a, exit.id, true);
        if (request) return request;
      }
    }
    // Withdraw before spending scarce money on an indefensible siege.
    for (const a of armies) {
      if (!occupied.some(p => p.id === a.provinceId) ||
          (!wouldAbandon15(pressure.get(a.provinceId) ?? 0, powerAt(a.provinceId, true)) &&
           funds.goldAvailable >= (due(a) ?? 0n) + 120n)) continue;
      for (const id of adjacent(a.provinceId).filter(id => provinces.get(id)?.owner === actor && !powerAt(id, false))) {
        const request = executeMarch(a, id, true);
        if (request) return request;
      }
    }
  }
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
    // The provincial RP fee never improves the ceremony roll. Only bid out
    // of surplus after its fee and the next front's reserve are protected.
    const spare = funds.availableForNewObligations - BigInt(p.level) - (strategy?.reserveRP ?? 0n);
    const titleBid = strategy && spare >= 12n ? 9n : spare > 1n && strategy ? spare / 2n : 0n;
    const title = order({ kind: 'investiture', provinceId: p.id, bid: rp(titleBid) });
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
  // Give an exposed ruler first choice of real guards before filling the army
  // with other reinforcements. The normal quote still checks both formations.
  if (allowFree && cp.military?.engagements?.some(e => e.status === 'pending')) {
    const engaged = armies.filter(a => stackSize(a) < STACK_CAPACITY && pendingBattleForArmy15(s, sc, a));
    if (engaged.length) {
      const ruler = rulingRegent(sc, actor, s)?.id;
      const guardsRuler = (a: Army) => a.characterIds?.some(id =>
        s.characters?.some(c => c.id === id && c.regentId === ruler));
      const officers = strategicStacks(s).filter(a => a.realmId === actor && !a.units.length)
        .sort((a, b) => Number(guardsRuler(b)) - Number(guardsRuler(a)) || compareIds(a.id, b.id));
      for (const other of officers)
        for (const a of engaged) {
          if (a.provinceId !== other.provinceId ||
              (!guardsRuler(other) && a.units.length < (a.characterIds?.length ?? 0) + stackSize(other))) continue;
          const request = military({ kind: 'join', armyId: a.id, otherArmyId: other.id });
          if (request) return request;
        }
    }
  }
  // A deployment is a real one-member strategic stack. Joining it uses a
  // member slot and a normal order. Keep the final company slot for the siege.
  if (strategy && allowFree && sourceAction === undefined && (staging || strategy.goal === 'defend')) {
    const here = staging?.id ?? objective?.id;
    const lead = armies.find(a => a.provinceId === here && !a.characterIds?.length &&
      a.units.length >= 2 && stackSize(a) < STACK_CAPACITY && assaultNeed < STACK_CAPACITY);
    if (lead && s.characters?.some(c => c.realmId === actor && c.provinceId === here && c.regentId)) {
      const officer = strategicStacks(s).find(a => a.realmId === actor && !a.units.length &&
        a.provinceId === here && !!a.characterIds?.length && stackSize(a) + stackSize(lead) <= STACK_CAPACITY &&
        a.characterIds.every(id => s.characters?.some(c => c.id === id && c.regentId)));
      if (officer) {
        const q = military({kind:'join', armyId:lead.id, otherArmyId:officer.id});
        if (q) return q;
      }
    }
  }
  // Consolidate actual stacks; never manufacture units or reset retreat restrictions.
  for (const a of armies)
    for (const other of at.get(a.provinceId) ?? []) {
      if (
        other.realmId === actor &&
        compareIds(a.id, other.id) < 0 &&
        stackSize(a) + stackSize(other) <= STACK_CAPACITY &&
        (!strategy || engagedAttacker15(s, a.id) || engagedAttacker15(s, other.id) ||
          (!detached(a.provinceId) && a.retreatedTurn !== s.turn && other.retreatedTurn !== s.turn &&
          a.charteredTurn !== s.turn && other.charteredTurn !== s.turn))
      ) {
        const request = military({ kind: 'join', armyId: a.id, otherArmyId: other.id });
        if (request) return request;
      }
    }
  const threatened = [...own, ...occupied]
    .filter((p) => (pressure.get(p.id) ?? 0) > powerAt(p.id, true))
    .sort(
      (a, b) =>
        Number(b.id === strategy?.capital) - Number(a.id === strategy?.capital) ||
        pressure.get(b.id)! - powerAt(b.id, true) - (pressure.get(a.id)! - powerAt(a.id, true)) ||
        compareIds(a.id, b.id),
    );
  // Defend home before offensives. Withdraw only when clearly outmatched, into real safety.
  for (const a of armies) {
    if (!native(a) || a.retreatedTurn === s.turn) continue;
    const p = provinces.get(a.provinceId)!;
    if (
      p.owner !== actor &&
      (wouldAbandon15(pressure.get(p.id) ?? powerAt(p.id, false),
          strategy ? powerAt(p.id, true) : armyPower(a, sc)) ||
        (!p.occupiedBy && strategy?.prolonged.has(p.owner) && !visited(a, p.id)))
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
      .filter(p => !strategy || (enemy ? p.id === strategy.objective?.id :
        p.id === strategy.stage?.id || threatened.some(t => t.id === p.id)))
      .filter((p) =>
        enemy
          ? canInvade(p.owner) && (!sourceTarget || p.owner === sourceTarget)
          : p.owner === actor,
      )
      .filter((p) => {
        const count = stationed(p.id);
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
          (strategy ? !canSpare(a) : (pressure.get(a.provinceId) ?? 0) >= armyPower(a, sc)) ||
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
  const understrengthGarrisons = occupied.filter((p) => stationed(p.id) < garrison(p));
  const reinforcement = [...threatened, ...understrengthGarrisons];
  // Keep converging on a single reachable staging point across decisions. A
  // besieging stack still needs the actual paid garrison, even at zero upkeep.
  if (strategy && sourceAction === undefined && strategy.stage && strategy.objective) {
    const need = assaultNeed;
    const mustered = (at.get(strategy.stage.id) ?? []).filter(a => a.realmId === actor);
    if (stationed(strategy.stage.id) < need || (stationed(strategy.stage.id) < STACK_CAPACITY &&
        !mustered.some(a => a.units.length >= need && safeAttack(a, strategy.objective!.id))))
      reinforcement.push(strategy.stage);
  }
  if (strategy && sourceAction === undefined && !reinforcement.length && strategy.p.loyalty >= 5 &&
      s.difficulty !== 'easy' && strategy.wars.length) {
    // Defend a reachable partner against a mutual enemy. Passage alone is
    // insufficient. Neither their armies nor their actions are ours to spend.
    const help = s.provinces.find(p => {
      if (p.owner === actor || powerAt(p.id, true)) return false;
      const t = relation(s, actor, p.owner);
      return (t?.kind === 'alliance' || t?.kind === 'vassal') &&
        adjacent(p.id).some(id => strategy.wars.some(enemy => mayInvade(s, enemy, p.owner) &&
          (at.get(id) ?? []).some(a => a.realmId === enemy)));
    });
    if (help) reinforcement.push(help);
  }
  for (const target of reinforcement.slice(0, 4))
    for (const a of armies) {
      if (
        a.provinceId === target.id ||
        occupied.some((p) => p.id === a.provinceId) ||
        !canSpare(a) || (strategy && stationed(target.id) >= Math.max(
          target.id === staging?.id ? assaultNeed : 0, localJob(target.id), target.owner !== actor ? 1 : 0))
      )
        continue;
      const id = route(a, target.id);
      if (id && !visited(a, id)) {
        const request = executeMarch(a, id, false, target.id);
        if (request) return request;
      }
    }
  // A border army can supply a detachment even when moving everyone
  // would invite a counterattack. Keep officers with the local guard.
  if (strategy && allowFree && sourceAction === undefined && funds.goldAvailable > operatingReserve()) {
    for (const t of reinforcement.slice(0, 4)) {
      const need = Math.max(localJob(t.id), t.id === staging?.id ? assaultNeed : 0) - stationed(t.id);
      if (need <= 0) continue;
      for (const a of armies) {
        const from = a.provinceId;
        if (from === t.id || from === staging?.id || provinces.get(from)?.owner !== actor ||
            a.units.length < 3 || a.retreatedTurn === s.turn || a.charteredTurn === s.turn ||
            moved(a) || detached(from) || engagedAttacker15(s,a.id)) continue;
        const spare = Math.min(need, a.units.length - 1, stationed(from) - localJob(from));
        if (spare < 1 || !route(a,t.id)) continue;
        const units = [...a.units].sort((x,y) => y.strength - x.strength || compareIds(x.id,y.id));
        const split = military({kind:'split',armyId:a.id,unitIds:units.slice(0,spare).map(u=>u.id)});
        if (split) return split;
      }
    }
  }
  // A declaration must have a reachable, favorable target, a grievance/hostile reaction,
  // and money for the subsequent march. Existing treaties and liege chains retain protection.
  const spearheads = strategy ? armies.filter(a => objective && staging &&
    adjacent(a.provinceId).includes(objective.id) && !engagedAttacker15(s, a.id))
    .sort((a,b) => armyPower(b,sc) - armyPower(a,sc) || compareIds(a.id,b.id)) : armies;
  for (const a of spearheads) {
    if (
      occupied.some((p) => p.id === a.provinceId) ||
      (pressure.get(a.provinceId) ?? 0) > powerAt(a.provinceId, true) ||
      moved(a) >= NPC_POLICY15.marchesPerArmy
    )
      continue;
    for (const id of adjacent(a.provinceId)) {
      const p = provinces.get(id)!,
        target = provinceController(p);
      if (strategy && strategy.objective?.id !== id) continue;
      if (target === actor || isAlly(target) || visited(a, id) || !safeAttack(a, id))
        continue;
      if (strategy && (strategy.goal === 'recover' ||
          a.units.length < Math.min(assaultNeed, STACK_CAPACITY - (a.characterIds?.length ?? 0)) ||
          (assaultNeed > a.units.length && stationed(a.provinceId) < assaultNeed) ||
          (pendingAttackersAt15(s, id).some(e => e.realmId === actor) &&
            !armies.some(lead => lead.provinceId === id && engagedAttacker15(s, lead.id) &&
              lead.charteredTurn !== s.turn && stackSize(lead) + stackSize(a) <= STACK_CAPACITY)) ||
          funds.availableForNewObligations < BigInt(p.level))) continue;
      if (canInvade(target)) {
        const request = executeMarch(a, id);
        if (request) return request;
      } else {
        const t = relation(s, actor, target),
          grievance = t && (t.a === actor ? t.grievanceA : t.grievanceB);
        const price = movementCost(s, sc, a, id),
          funding = due(a);
        if (
          (strategy?.goal === 'prepare' || hostile(target) ||
            grievance ||
            reaction(target) <= (sourceAction !== undefined ? 39 : 25)) &&
          // Imperial City is excluded from opportunistic war in the inspected source.
          findById(sc.realms, target)?.original?.index !== 3 &&
          a.charteredTurn !== s.turn &&
          (!charterBetween(sc, a.provinceId, id) ||
            (isAlly(provinceController(provinces.get(a.provinceId)!)) &&
              [a.provinceId, id].every(pid => s.ports?.some(port => port.provinceId === pid && port.kind === 'seaport')))) &&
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
              !defendsAlly15(s, p, actor, e.realmId) &&
              !canInvade(e.realmId),
          )
        ) {
          const request = order({ kind: 'declare-war', targetRealmId: target },
            strategy ? funding + goldFromLegacyGB(price) + 240n + operatingReserve() : 0n);
          if (request) return request;
        }
      }
    }
  }
  // Approach existing war fronts from the interior without leaving required occupation garrisons.
  const fronts = own
    .filter((p) =>
      adjacent(p.id).some((id) => (!strategy || strategy.objective?.id === id) &&
        canInvade(provinceController(provinces.get(id)!))),
    )
    .slice(0, 4);
  for (const a of strategy ? [] : armies) {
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
  const mission = (id: string) => {
    const here = provinces.get(id)!;
    if (here.occupiedBy === actor && here.owner !== actor) return garrison(here);
    if (id === staging?.id && objective) {
      const lead = (at.get(id) ?? []).some(a => a.realmId === actor &&
        a.units.length >= Math.min(assaultNeed, STACK_CAPACITY - (a.characterIds?.length ?? 0)) &&
        safeAttack(a, objective.id));
      const need = lead ? assaultNeed : Math.min(STACK_CAPACITY, Math.max(assaultNeed, stationed(id) + 2));
      return Math.max(assaultNeed, need, localJob(id));
    }
    return localJob(id);
  };
  // A displaced ruler has no home garrison to trim. Once a host permits a
  // court, allow one release per round until its first level is sustainable.
  const displaced = strategy?.p.displaced && !occupied.length;
  const court = displaced && courtQuote15(s, actor);
  const reopen = court && court.legalSeat && !court.paidLevel &&
    surplus < goldFromGB(1n) && surplus + forecast.expenses.militaryPayable >= goldFromGB(1n);
  if (strategy && allowFree && sourceAction === undefined &&
      (reopen || (surplus < 0n && funds.goldAvailable < reserve)) &&
      forecast.expenses.militaryPayable && !npcPayrollExempt(s, sc, actor) &&
      !(reopen ? disbanded : cp.military?.reports.some(r =>
        r.realmId === actor && r.kind === 'disband' && r.season === s.turn))) {
    const excess = armies.filter(a => !inContact(a.provinceId) && !pendingAttackersAt15(s, a.provinceId).length &&
      (displaced ? strategy.memory.units > 1 && canSpare(a) && !moved(a)
        : provinces.get(a.provinceId)?.owner === actor && stationed(a.provinceId) > mission(a.provinceId)))
      .flatMap(a => a.units.map(u => {
        const profile = findById(sc.units, u.type);
        const upkeep = profile ? militaryUpkeepGB15(profile, u) : 0;
        return { a, u, power: (profile?.power ?? 0) + Number(!!u.blessed), upkeep };
      }))
      .filter(x => x.upkeep > 0)
      .sort((a,b) => a.u.strength * a.power / a.upkeep -
        b.u.strength * b.power / b.upkeep || compareIds(a.u.id,b.u.id))[0];
    if (excess) {
      const request = military({kind:'disband', armyId:excess.a.id, unitId:excess.u.id});
      if (request) return request;
    }
  }
  const project = (): CourtRequest15 | null => {
    if (!strategy || sourceAction !== undefined || !availability.standardAvailable)
      return null;
    if (!availability.personalAvailable) {
      if (!strategy.wars.length || cp.orders.some(o => o.authorization.realmId === actor &&
          o.quote.seasonIndex === s.turn && o.order.kind === 'diplomacy')) return null;
      return peace15(s, sc, strategy, funds.goldAvailable, reserve,
        funds.availableForNewObligations - strategy.reserveRP, courtQuote15(s, actor).effectiveLevel,
        surplus < 0n, order);
    }
    // Rebuild a landed court after losing its last eligible deputy, including
    // when the deputy succeeded. Opening the roster is a real seeded command.
    // Do not preview its draws or promote the recruit on appointment.
    if (needsDeputy15(s, sc, b, actor, authorization.characterId) &&
        funds.goldAvailable >= reserve + goldFromGB(1n)) {
      const roster = cp.characterProgress?.rosters.find(r => r.realmId === actor && r.season === s.turn);
      if (!roster && allowFree &&
          (strategy.p.ruler.original?.identity as { alignment?: number } | undefined)?.alignment !== undefined &&
          sc.regents?.some(c => !recruitCandidateProblem15(s, sc, b, actor, c.id)))
        return { kind: 'recruit-roster', authorization };
      if (roster?.characterIds.length) {
        const seats = [...own].sort((a, b) =>
          Number(b.id === strategy.capital) - Number(a.id === strategy.capital) ||
          b.level - a.level || compareIds(a.id, b.id));
        for (const seat of seats)
          for (const characterId of roster.characterIds) {
            const hire = order({ kind: 'recruit-lieutenant', characterId, provinceId: seat.id }, reserve);
            if (hire) return hire;
          }
      }
    }
    return strategicProjects15(s, sc, strategy, authorization, order, reserve, allowFree, forecast);
  };
  // Give an old defensive war a chance to settle before raising an
  // expedition that would require a fresh declaration in the other direction.
  const seekPeace = objective && strategy?.prolonged.has(objective.owner) &&
    !canInvade(objective.owner) && !strategy.homelands.has(objective.id) &&
    !own.some(t => t.occupiedBy === objective.owner);
  const canMuster = allowFree && musterCount < NPC_POLICY15.musters;
  const mobilize = !seekPeace && staging && canMuster &&
    (strategy?.goal === 'invade' || warAllowed15(s)) && stationed(staging.id) < mission(staging.id);
  if (!mobilize) {
    const request = project();
    if (request) return request;
  }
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
      const targets = observedForces15(s, actor).armies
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
    if (!strategy && (sourceAction === 28 || sourceAction === 29)) {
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
            !gorgonDiplomacyBlocked15(s, actor, x.owner) &&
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
    if (!strategy && (sourceAction === 27 || sourceAction === 30)) {
      const neighbors = [
        ...new Set(own.flatMap((p) => adjacent(p.id).map((id) => provinces.get(id)!.owner))),
      ].filter((id) => id !== actor && (!sourceTarget || id === sourceTarget) &&
        !gorgonDiplomacyBlocked15(s, actor, id));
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
  if (canMuster && (sourceAction === 62 || sourceAction === 63)) {
    for (const p of [...own].sort((a, b) => stationed(a.id) - stationed(b.id) || compareIds(a.id, b.id))) {
      if (strategy && stationed(p.id) >= mission(p.id)) continue;
      const request = military(
        { kind: 'native-muster', provinceId: p.id, nativeAction: sourceAction },
        reserve,
      );
      if (request) return request;
    }
    return end;
  }
  if (canMuster && (sourceAction === undefined || (sourceAction >= 37 && sourceAction <= 60))) {
    const transit = staging && staging.owner !== actor ? own.filter(t => adjacent(t.id).includes(staging.id)) : [];
    const targets = [
      ...new Map(
        [
          ...threatened,
          ...(strategy?.stage ? [strategy.stage] : []),
          ...transit,
          ...understrengthGarrisons,
          ...fronts,
          ...own.filter((p) => strategy ? stationed(p.id) < localJob(p.id) : !powerAt(p.id, true)),
        ].map((p) => [p.id, p]),
      ).values(),
    ].slice(0, NPC_POLICY15.candidates);
    // One modest peacetime garrison per province; active fronts recruit only to a real need.
    for (const p of targets) {
      const count = stationed(p.id);
      const preparing = strategy?.stage?.id === p.id;
      const target = strategy?.objective;
      const front = fronts.some(f => f.id === p.id);
      let need = front || (pressure.get(p.id) ?? 0) > powerAt(p.id, true) ? 6 : 1;
      if (p.occupiedBy === actor) need = investitureGarrison(s, p);
      if (strategy) need = mission(p.id);
      if (staging && transit[0]?.id === p.id && stationed(staging.id) < assaultNeed)
        need += assaultNeed - stationed(staging.id);
      if (count >= need) continue;
      const opposition = target ? oppositionAt(target.id).flatMap(a => a.units) : [];
      const mounted = opposition.some(u => findById(sc.units, u.type)?.mobility === 'mounted');
      const light = opposition.some(u => [4,5].includes(findById(sc.units,u.type)?.pc?.icon ?? -1));
      const terrain = findById(sc.provinces, target?.id ?? p.id)?.terrain;
      const field = preparing || transit.includes(p) || (pressure.get(p.id) ?? 0) > 0;
      const exempt = npcPayrollExempt(s, sc, actor);
      const investing = field && funds.goldAvailable > reserve + 1200n && (surplus >= 240n || exempt);
      const local = (at.get(p.id) ?? []).filter(a => a.realmId === actor);
      const command = local.some(a => a.characterIds?.length);
      const bonus = strategy?.p.spells.has('bless-army') && funds.availableForNewObligations > 10n;
      const value = (unit: Scenario['units'][number]) => {
        const racial = strategy?.p.style === 'rhuobhe' ? 'elf' : strategy?.p.style;
        const matches = !!racial && unit.pc?.race === racial;
        const card = unit.pc!;
        const counter = (mounted && (card.bonus === 'pikemen' || card.bonus.includes('vs-cavalry'))) ||
          (light && card.bonus.includes('pikes-irreg'));
        if (!strategy) return (unit.power + (matches ? 2 : 0) + (counter ? 3 : 0)) / Math.max(1,unit.cost + unit.upkeep);
        const rough = terrain !== 'coast' && terrain !== 'plains' && card.bonus === 'ignore-terrain';
        const repeat = local.flatMap(a => a.units).filter(u => u.type === unit.id).length;
        const power = unit.power + (counter ? 4 : 0) + (matches ? 2 : 0) + (rough ? 2 : 0) +
          card.defense * (field ? 0.6 : 0.35) + card.move * (field ? 0.7 : 0.1) +
          (command ? card.morale * 0.3 : 0) + (bonus ? card.missile * 0.4 : 0) -
          Math.min(4, repeat) * (field ? 0.8 : 0.4);
        const cost = unit.cost + (exempt ? 0 : unit.upkeep * strategy.p.horizon);
        return power - cost * (investing ? 0.32 : field ? 0.9 : 1.15);
      };
      if (strategy && field && sourceAction === undefined && hasStrategicItem15(s, authorization.characterId, 111)) {
        const q = military({kind:'chalice-muster',provinceId:p.id}, reserve);
        if (q) return q;
      }
      const budget = strategy ? campaignBudget15(forecast, strategy).survival : reserve;
      const batch = [];
      let totalCost = 0n, totalUpkeep = 0n;
      const slots = Math.min(need - count, p.level - (p.musteredTurn === s.turn ? p.musteredCount ?? 0 : 0),
        strategy && sourceAction === undefined && field ? 3 : 1);
      if (slots <= 0) continue;
      for (const unit of sc.units
        .filter((u) => u.pc && u.recruitable && (sourceAction === undefined || u.pc.icon === sourceAction - 36))
        .sort(
          (a, b) =>
            value(b) - value(a) ||
            compareIds(a.id, b.id),
        )) {
        const upkeep = exempt ? 0n : goldFromLegacyGB(unit.upkeep), cost = goldFromLegacyGB(unit.cost);
        if (surplus < totalUpkeep + upkeep || funds.goldAvailable < budget + totalCost + cost +
            (totalUpkeep + upkeep) * 2n || recruitmentProblem(s, sc, actor, p.id, unit.id)) continue;
        batch.push(unit.id);
        totalCost += cost;
        totalUpkeep += upkeep;
        if (batch.length >= slots) break;
      }
      if (batch.length) {
        const request = military({ kind: 'muster', provinceId: p.id, unitType: batch[0]!,
          ...(batch.length > 1 ? { additionalUnitTypes: batch.slice(1) } : {}) },
          budget + totalUpkeep * 2n);
        if (request) return request;
      }
    }
  }
  if (mobilize) {
    const request = project();
    if (request) return request;
  }
  // The HD project scan already covered discretionary orders. A recovered
  // Rule proposal still needs its own typed candidates before the next draw.
  if (strategy && (sourceAction === undefined || sourceAction < 75 || sourceAction > 79)) return end;
  // Peace when unable to sustain the front; friendly neighbors may negotiate real passage.
  const neighbors = [
    ...new Set(own.flatMap((p) => adjacent(p.id).map((id) => provinces.get(id)!.owner))),
  ]
    .filter((id) => id !== actor && !gorgonDiplomacyBlocked15(s, actor, id))
    .sort(compareIds)
    .slice(0, NPC_POLICY15.candidates);
  for (const target of strategy ? [] : neighbors) {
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
  const requestedType = strategy && sourceAction !== undefined
    ? ['law', 'guild', 'temple', 'source'][sourceAction - 76] : undefined;
  for (const h of s.holdings
    .filter((h) => h.realmId === actor && !h.destroyed && (!strategy || h.type === requestedType))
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
  if (strategy && sourceAction !== 75) return end;
  const development = strategy ? provinceProjects15(s, sc, actor, own) : own;
  for (const p of development.slice(0, 3)) {
    const request = order({ kind: 'rule-province', provinceId: p.id }, reserve + 240n);
    if (request) return request;
  }
  return end;
}
