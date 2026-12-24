/** Independent reconstruction of the historical strategic selector. Tables remain private data. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import type { CourtRequest15 } from './court-actions-state15';
import type { CharacterOverlays35 } from './character-sheets';
import {
  planStrategicNPC15,
  npcAuthorization15,
  planMonsterAcquisition15,
  npcCashForecasts15,
  npcCashForecast15,
} from './strategic-ai15';
import { randomInt } from './random';
import { allied, mayInvade } from './warfare';
import { diplomaticReaction } from './diplomacy';
import { relation } from './selectors';
import type { EconomicForecast15 } from './economy15';
import { playerControls } from './fealty';
import { sha256Text } from './overlay-fingerprint';
import { isImmutableData } from './immutable-data';
import { controllerSlot15, planSpecialController15 } from './warfare15';

export const ORIGINAL_AI_ATTEMPTS15 = 50; // Two 25-attempt modes, then a bounded HD pass.
/** Versioned HD correction; recovered tables and their fingerprint are never changed. */
export function originalNPCModeEntries15(
  mode: NonNullable<Scenario['originalStrategicAI']>['modes'][number],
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
  const index = sc.realms.find((r) => r.id === actor)?.original?.index;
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
function triggeredMode(
  s: State,
  sc: Scenario,
  actor: string,
  b: CharacterOverlays35,
  forecasts?: () => readonly EconomicForecast15[],
) {
  const profile = originalNPCProfile15(sc, actor)!;
  const owned = s.provinces.filter((p) => p.owner === actor);
  const defs = new Map(sc.provinces.map((p) => [p.id, p]));
  const bordering = (realmId: string) =>
    owned.some((p) =>
      defs
        .get(p.id)!
        .adjacent.some((id) => s.provinces.some((q) => q.id === id && q.owner === realmId)),
    );
  let budgets: Map<string, bigint> | undefined;
  const income = (id: string) => {
    budgets ??= new Map(
      (forecasts ? forecasts() : npcCashForecasts15(s, sc, b)).map((r) => [
        r.realmId,
        r.result?.netOperating ?? 0n,
      ]),
    );
    return budgets.get(id) ?? 0n;
  };
  const targets = sc.realms
    .filter((r) => Number(r.original?.index) > 0 && Number(r.original?.index) < 35)
    .sort((a, b) => Number(a.original!.index) - Number(b.original!.index));
  for (const [ordinal, trigger] of profile.triggers.entries())
    for (const def of targets) {
      const target = def.id,
        active = s.realms.find((r) => r.id === target);
      if (!active || active.eliminated || active.controller === 'passive') continue;
      const mask = trigger.tests,
        t = relation(s, actor, target);
      let actualTarget = target;
      const test = (bit: number, condition: () => boolean) => !(mask & (1 << bit)) || condition();
      if (
        !test(
          0,
          () =>
            !allied(s, actor, target) &&
            s.armies.some((a) => a.realmId === target && owned.some((p) => p.id === a.provinceId)),
        ) ||
        !test(1, () => !!t && !!(t.a === actor ? t.grievanceA : t.grievanceB)) ||
        !test(3, () => bordering(target)) ||
        !test(2, () =>
          s.provinces.some(
            (p) =>
              p.owner === target &&
              defs.get(p.id)!.adjacent.some((id) => owned.some((q) => q.id === id)) &&
              s.armies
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
              defs.get(p.id)!.adjacent.some((id) => owned.some((q) => q.id === id)) &&
              !s.armies.some((a) => a.realmId === target && a.provinceId === p.id),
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
  forecasts?: () => readonly EconomicForecast15[],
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
    const trigger = triggeredMode(s, sc, actor, b, forecasts);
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
    const entries = originalNPCModeEntries15(mode, selectorVersion);
    // Preserve the first-match meaning of all 100 rolls, including nonmonotone source cutoffs.
    const rolls = Array.from({ length: 100 }, (_, roll) =>
      entries.findIndex((e) => roll <= e.cutoff),
    ).filter((index) => index >= 0 && !row!.tried.includes(index));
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
  if (
    !originalNPCProfile15(sc, actor) ||
    cp.orders.some((o) => ['reserved', 'committed'].includes(o.status))
  )
    return planStrategicNPC15(s, sc, b, undefined, undefined, undefined, delegatePlayer);
  if ((!delegatePlayer && playerControls(s, sc, actor)) || cp.awaitingMaintenance)
    throw Error('The player or Maintenance owns this checkpoint');
  const monster = planMonsterAcquisition15(s, sc, undefined, delegatePlayer);
  if (monster) return monster;
  const row = cp.originalAI?.realms.find((r) => r.realmId === actor);
  const targetFor = (intent: NonNullable<typeof row>) =>
    intent.target ??
    (intent.selected !== null &&
    intent.selected >= 23 &&
    intent.selected <= 26 &&
    intent.oldEnemy &&
    s.realms.some((r) => r.id === intent.oldEnemy && !r.eliminated && r.controller !== 'passive') &&
    !allied(s, actor, intent.oldEnemy)
      ? intent.oldEnemy
      : undefined);
  if (row?.season === s.turn && row.round === s.domainTurn!.round && row.selected !== null) {
    const plan = planStrategicNPC15(s, sc, b, row.selected, targetFor(row), undefined, delegatePlayer);
    if (plan.kind !== 'end-slot' || row.selected === 81) return plan;
  }
  // The selector writes only its RNG position and its own rows, and planning only reads: the
  // shadow copies exactly those two and shares everything else with `s`.
  const shadow: State = {
    ...s,
    courtActions15: {
      ...s.courtActions15!,
      state: { ...cp, ...(cp.originalAI ? { originalAI: structuredClone(cp.originalAI) } : {}) },
    },
  };
  // The shadow differs from `s` only in selector RNG/intent, which no forecast reads: the
  // selector's income tests and the planner share the one forecast of `s`.
  let cash: readonly EconomicForecast15[] | undefined;
  const forecasts = () => (cash ??= npcCashForecasts15(s, sc, b));
  let budget: EconomicForecast15 | undefined;
  const economy = () => (budget ??= npcCashForecast15(forecasts(), actor));
  // Unavailable actions are explored without committing money, units or action opportunities.
  let attempts = 0;
  while (++attempts <= ORIGINAL_AI_ATTEMPTS15) {
    const intent = advanceOriginalNPCIntent15(shadow, sc, b, actor, 1, 2, delegatePlayer, forecasts);
    if (
      intent.selected === 81 ||
      planStrategicNPC15(shadow, sc, b, intent.selected!, targetFor(intent), economy, delegatePlayer).kind !==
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
