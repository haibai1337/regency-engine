/** Independent reconstruction of the historical strategic selector. Tables remain private data. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import type { CourtRequest15 } from './court-actions-state15';
import type { CharacterOverlays35 } from './character-sheets';
import {
  planStrategicNPC15,
  strategicDecision15,
  npcAuthorization15,
  planMonsterAcquisition15,
  needsDeputy15,
} from './strategic-ai15';
import { randomInt } from './random';
import { allied, mayInvade } from './warfare';
import { diplomaticReaction } from './diplomacy';
import { relationsFor } from './selectors';
import { npcDecisionForecast15, type EconomicForecast15 } from './economy15';
import { playerControls } from './fealty';
import { sha256Text } from './overlay-fingerprint';
import { findById, frozenLookup, isImmutableData } from './immutable-data';
import { controllerSlot15, planSpecialController15, warTargetAvailable15 } from './warfare15';
import { npcTemplateIndex15 } from './npc-strategy15';
import { observedForces15 } from './spotting15';
import { inheritedAllianceToRenounce15 } from './npc-negotiations15';

export const ORIGINAL_AI_ATTEMPTS15 = 50; // Two 25-attempt modes, then a bounded HD pass.
type OriginalMode15 = NonNullable<Scenario['originalStrategicAI']>['modes'][number];
/** Versioned HD correction; recovered tables and their fingerprint are never changed. */
export function originalNPCModeEntries15(
  mode: OriginalMode15,
  version: 1 | 2 = 1,
) {
  if (version === 1 || ![34, 37].includes(mode.id)) return mode.entries;
  const changes =
    mode.id === 34
      ? new Map([
          [4, 55],
          [5, 60],
          [6, 65],
        ])
      : new Map([[7, 60]]);
  const expected = mode.id === 34 ? [70, 70, 70] : [50];
  let n = 0;
  return mode.entries.map((entry, index) => {
    const cutoff = changes.get(index);
    if (cutoff === undefined) return entry;
    if (entry.cutoff !== expected[n++])
      throw Error('HD selector correction does not match recovered table');
    return { ...entry, cutoff };
  });
}
// Keep one entry per legal die face in numeric order. Cutoffs need not increase,
// so the first match, not a difference of adjacent cutoffs, defines the weight.
function legalFaces15(mode: OriginalMode15, version: 1 | 2) {
  const entries = originalNPCModeEntries15(mode, version);
  return Array.from({ length: 100 }, (_, roll) => entries.findIndex((e) => roll <= e.cutoff))
    .filter((index) => index >= 0);
}
const originalFaces15 = (mode: OriginalMode15) => legalFaces15(mode, 1);
const correctedFaces15 = (mode: OriginalMode15) => legalFaces15(mode, 2);
const verifiedCorpora = new WeakSet<object>();
function verifyCorpus(corpus: NonNullable<Scenario['originalStrategicAI']>) {
  if (isImmutableData(corpus) && verifiedCorpora.has(corpus)) return;
  const { format, version, evidence, commit, sources, actions, tests, modes, realms } = corpus;
  // Match the extractor's version-1 effective-content order. Corroborating raw CD metadata
  // is intentionally excluded: it cannot change any selector parameter.
  if (
    sha256Text(
      JSON.stringify({ format, version, evidence, commit, sources, actions, tests, modes, realms }),
    ) !== corpus.fingerprint
  )
    throw Error('Original AI content/fingerprint mismatch');
  if (isImmutableData(corpus)) verifiedCorpora.add(corpus);
}
export function originalNPCProfile15(sc: Scenario, actor: string) {
  const index = npcTemplateIndex15(findById(sc.realms, actor));
  return sc.originalStrategicAI?.realms.find((r) => r.index === index && r.index > 0);
}
function weightedMode(s: State, choices: { mode: number; weight: number }[]) {
  let roll = randomInt(s, 0, choices.reduce((n, c) => n + c.weight, 0) - 1);
  for (const c of choices) {
    roll -= c.weight;
    if (roll < 0) return c.mode;
  }
  throw Error('Invalid original AI mode weights');
}
type CashReader15 = (realmId: string) => EconomicForecast15 | undefined;
function triggerTargets15(sc: Scenario) {
  return sc.realms
    .filter((r) => npcTemplateIndex15(r) > 0 && npcTemplateIndex15(r) < 35)
    .sort((a, b) => npcTemplateIndex15(a) - npcTemplateIndex15(b));
}
function triggeredMode(
  s: State,
  sc: Scenario,
  actor: string,
  b: CharacterOverlays35,
  budget: CashReader15 = npcDecisionForecast15(s, sc, b),
) {
  const profile = originalNPCProfile15(sc, actor)!;
  const { armies } = observedForces15(s, actor);
  const owned = s.provinces.filter((p) => p.owner === actor);
  const ownIds = new Set(owned.map((p) => p.id));
  const defs = new Map(sc.provinces.map((p) => [p.id, p]));
  let neighbours: Set<string> | undefined;
  const bordering = (realmId: string) => {
    if (!neighbours) {
      const adjacent = new Set(owned.flatMap((p) => defs.get(p.id)!.adjacent));
      neighbours = new Set(s.provinces.filter((p) => adjacent.has(p.id)).map((p) => p.owner));
    }
    return neighbours.has(realmId);
  };
  const income = (id: string) => budget(id)?.result?.netOperating ?? 0n;
  const targets = frozenLookup(sc, triggerTargets15) ?? triggerTargets15(sc);
  let treaties: ReadonlyMap<string, State['treaties'][number]> | undefined;
  for (const [ordinal, trigger] of profile.triggers.entries())
    for (const def of targets) {
      const target = def.id,
        active = findById(s.realms, target);
      if (!active || !warTargetAvailable15(s, active)) continue;
      const mask = trigger.tests;
      let actualTarget = target;
      const test = (bit: number, condition: () => boolean) => !(mask & (1 << bit)) || condition();
      if (
        !test(
          0,
          () =>
            !allied(s, actor, target) &&
            armies.some((a) => a.realmId === target && ownIds.has(a.provinceId)),
        ) ||
        !test(1, () => {
          treaties ??= relationsFor(s.treaties, actor);
          const t = treaties.get(target);
          return !!t && !!(t.a === actor ? t.grievanceA : t.grievanceB);
        }) ||
        !test(3, () => bordering(target)) ||
        !test(2, () =>
          s.provinces.some(
            (p) =>
              p.owner === target &&
              defs.get(p.id)!.adjacent.some((id) => ownIds.has(id)) &&
              armies
                .filter((a) => a.realmId === target && a.provinceId === p.id)
                .reduce((n, a) => n + a.units.length, 0) > 5,
          ),
        ) ||
        !test(4, () => diplomaticReaction(s, actor, target) <= 25) ||
        !test(5, () => allied(s, actor, target)) ||
        !test(6, () => !allied(s, actor, target)) ||
        !test(7, () => s.realms.some((r) => mayInvade(s, target, r.id))) ||
        !test(8, () => {
          const enemy = s.realms.find((r) => r.id !== target && mayInvade(s, target, r.id));
          if (!allied(s, actor, target) || !enemy) return false;
          actualTarget = enemy.id;
          return true;
        }) ||
        !test(9, () =>
          s.provinces.some(
            (p) =>
              p.owner === target &&
              defs.get(p.id)!.adjacent.some((id) => ownIds.has(id)) &&
              !armies.some((a) => a.realmId === target && a.provinceId === p.id),
          ),
        ) ||
        !test(10, () => income(target) > income(actor)) ||
        !test(11, () => income(target) < income(actor)) ||
        !test(12, () => income(target) * 10n < income(actor) * 7n) ||
        !test(13, () => s.realms.find((r) => r.id === actor)!.treasury < 60n) ||
        !test(14, () => owned.some((p) => p.loyalty === 0)) ||
        !test(15, () => {
          const occupied = s.provinces.find((p) => p.owner !== actor && p.occupiedBy === actor);
          if (!occupied) return false;
          actualTarget = occupied.owner;
          return true;
        })
      )
        continue;
      if (randomInt(s, 0, 99) < trigger.chance || ordinal === 7)
        return { mode: trigger.mode, target: actualTarget };
      break; // Source tests the first matching realm for this trigger, not every matching realm.
    }
  return null;
}
/** Applies only selector RNG/intent; prices, opportunities and effects remain Court commands. */
export function advanceOriginalNPCIntent15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  actor: string,
  attempts: number,
  selectorVersion: 1 | 2 = 1,
  delegatePlayer = false,
  /** The cash forecasts of a state holding the same data as `s` apart from RNG/selector rows. */
  forecasts?: (() => readonly EconomicForecast15[]) | { budget: CashReader15 },
) {
  const corpus = sc.originalStrategicAI,
    profile = originalNPCProfile15(sc, actor),
    cp = s.courtActions15!.state;
  if (!corpus || !profile || (!delegatePlayer && playerControls(s, sc, actor)))
    throw Error('No independent original NPC profile');
  verifyCorpus(corpus);
  if (cp.originalAI && cp.originalAI.fingerprint !== corpus.fingerprint)
    throw Error('Original AI table fingerprint mismatch');
  cp.originalAI ??= { version: 1, fingerprint: corpus.fingerprint, realms: [] };
  let row = cp.originalAI.realms.find((r) => r.realmId === actor);
  const fresh = !row || row.season !== s.turn || row.round !== s.domainTurn!.round;
  if (!row) {
    row = {
      realmId: actor,
      mode: profile.initialMode,
      oldEnemy: null,
      season: s.turn,
      round: s.domainTurn!.round,
      tried: [],
      selected: null,
      index: null,
      target: null,
      attempts: 0,
      passedOnce: false,
    };
    cp.originalAI.realms.push(row);
  }
  if (fresh) {
    row.season = s.turn;
    row.round = s.domainTurn!.round;
    row.tried = [];
    row.attempts = 0;
    row.selected = null;
    row.index = null;
    row.target = null;
    row.passedOnce = false;
    if (row.mode >= corpus.modes.length || randomInt(s, 0, 99) < profile.fickleness)
      row.mode = weightedMode(s, profile.modeChoices);
    let rows: Map<string, EconomicForecast15> | undefined;
    const trigger = triggeredMode(s, sc, actor, b, typeof forecasts === 'function'
      ? (id) => (rows ??= new Map(forecasts().map((r) => [r.realmId, r]))).get(id)
      : forecasts?.budget);
    if (trigger) {
      row.mode = trigger.mode;
      row.target = trigger.target;
    }
  }
  for (let i = 0; i < attempts; i++) {
    if (row.selected !== null && row.index !== null && !row.tried.includes(row.index))
      row.tried.push(row.index);
    if (row.attempts >= ORIGINAL_AI_ATTEMPTS15) {
      row.selected = 81;
      row.index = null;
      break;
    }
    if (row.attempts > 0 && row.attempts % 25 === 0) {
      row.mode = weightedMode(s, profile.modeChoices);
      row.tried = [];
      row.target = null;
    }
    const mode = corpus.modes[row.mode]!;
    const build = selectorVersion === 1 ? originalFaces15 : correctedFaces15;
    const faces = frozenLookup(mode, build) ?? build(mode);
    const rolls = row.tried.length ? faces.filter((index) => !row!.tried.includes(index)) : faces;
    if (!rolls.length) {
      row.selected = 81;
      row.index = null;
      break;
    }
    row.index = rolls[randomInt(s, 0, rolls.length - 1)]!;
    row.selected = mode.entries[row.index]!.action;
    row.attempts++;
    if (row.selected === 81 && !row.passedOnce && s.difficulty !== 'easy') {
      row.passedOnce = true;
      row.mode = weightedMode(s, profile.modeChoices);
      row.tried = [];
      row.selected = null;
      row.index = null;
      i--; // One source-supported retry in another mode.
    }
  }
  return row;
}
export function planOriginalNPC15(s: State, sc: Scenario, b: CharacterOverlays35, delegatePlayer = false): CourtRequest15 {
  const cp = s.courtActions15!.state,
    actor = s.domainTurn!.order[s.domainTurn!.cursor]!;
  // MONSTERS keep their native slot but no Court actions; never an ordinary territorial planner.
  if (controllerSlot15(s, actor) && !cp.awaitingMaintenance) return planSpecialController15(s, sc);
  if (!sc.originalStrategicAI || cp.orders.some((o) => ['reserved', 'committed'].includes(o.status)))
    return planStrategicNPC15(s, sc, b, undefined, undefined, undefined, delegatePlayer);
  if ((!delegatePlayer && playerControls(s, sc, actor)) || cp.awaitingMaintenance)
    throw Error('The player or Maintenance owns this checkpoint');
  // All attempts and the existing choice read the same economic snapshot. The
  // shadow below changes only the selector and RNG, neither of which sets prices.
  const decision = strategicDecision15(s, sc, b, true);
  const strategy = decision.strategy!;
  const inherited = inheritedAllianceToRenounce15(s, strategy);
  if (inherited) return {
    kind: 'renounce-agreement', targetRealmId: inherited, authorization: npcAuthorization15(s, sc, actor),
  };
  const project = () => planStrategicNPC15(s, sc, b, undefined, undefined, decision, delegatePlayer);
  if (!originalNPCProfile15(sc, actor)) return project();
  const row = cp.originalAI?.realms.find((r) => r.realmId === actor);
  // After paying for a standard action, only concrete free orders can remain.
  // Never redraw the entire table for a second, unavailable standard action.
  if (cp.orders.some(o => o.authorization.realmId === actor && o.quote.seasonIndex === s.turn &&
      o.quote.round === s.domainTurn!.round && o.status === 'completed' && o.quote.standard && !o.quote.dmControl))
    return project();
  if (strategy.stage && !strategy.recovering && strategy.memory.units <
      strategy.memory.provinces * 2 + 15) {
    const monster = planMonsterAcquisition15(s, sc, undefined, delegatePlayer, strategy.reserve);
    if (monster) return monster;
  }
  const targetFor = (intent: NonNullable<typeof row>) =>
    intent.target ??
    (intent.selected !== null &&
    intent.selected >= 23 &&
    intent.selected <= 26 &&
    intent.oldEnemy &&
    s.realms.some((r) => r.id === intent.oldEnemy && warTargetAvailable15(s, r)) &&
    !allied(s, actor, intent.oldEnemy)
      ? intent.oldEnemy
      : undefined);
  const urgent = strategy.goal !== 'develop' || strategy.imperial || strategy.wars.length > 0;
  if (row?.season === s.turn && row.round === s.domainTurn!.round && row.selected !== null) {
    // Keep the native draw in the journal. The HD planner can give a live
    // emergency, a staged offensive or an institutional project precedence.
    if (row.selected === 81) return project();
    if (urgent || strategy.p.displaced ||
        needsDeputy15(s, sc, b, actor, strategy.p.ruler.id) ||
        (s.domainTurn!.round === 2 && s.difficulty !== 'easy')) {
      const priority = project();
      if (priority.kind !== 'end-slot') return priority;
    }
    const plan = planStrategicNPC15(s, sc, b, row.selected, targetFor(row), decision, delegatePlayer);
    if (plan.kind !== 'end-slot') return plan;
  }
  // Only the active selector row, its tried list and the RNG change while probing.
  // A new actor can append a row, so the list itself also belongs to this shadow.
  const originalAI = cp.originalAI && {
    ...cp.originalAI,
    realms: cp.originalAI.realms.map((r) => r === row ? { ...r, tried: [...r.tried] } : r),
  };
  const shadow: State = {
    ...s,
    courtActions15: {
      ...s.courtActions15!,
      state: { ...cp, ...(originalAI ? { originalAI } : {}) },
    },
  };
  // Unavailable actions are explored without committing money, units or action opportunities.
  let attempts = 0;
  // Keep the actual first selector draw. A live strategic override will
  // replace a failed native proposal without searching unrelated modes.
  while (++attempts <= ORIGINAL_AI_ATTEMPTS15) {
    const intent = advanceOriginalNPCIntent15(shadow, sc, b, actor, 1, 2, delegatePlayer, decision);
    if (
      intent.selected === 81 || (attempts === 1 && urgent && row?.selected == null && project().kind !== 'end-slot') ||
      planStrategicNPC15(shadow, sc, b, intent.selected!, targetFor(intent), decision, delegatePlayer).kind !==
        'end-slot'
    )
      break;
  }
  return {
    kind: 'original-npc-intent',
    authorization: npcAuthorization15(s, sc, actor),
    fingerprint: sc.originalStrategicAI!.fingerprint,
    attempts: Math.min(attempts, ORIGINAL_AI_ATTEMPTS15),
    selectorVersion: 2,
    ...(delegatePlayer && playerControls(s, sc, actor) ? { delegatedPlayer: true as const } : {}),
  };
}
