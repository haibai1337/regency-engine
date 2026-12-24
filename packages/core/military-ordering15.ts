/** Increment 6 movement-resolution contract (source: MAPAI.CPP::DoNPCAction 4227-4351,
 * GAMEMAP.CPP::CheckUnitArrival 8477-9066, CheckUnit2ndMoveBlocked 6697-6726). Orders move
 * and pay when issued; arrival only co-locates. Hostile stacks fight after every domain in the
 * seasonal order has taken its slot, before the next action round or Maintenance. */
import type { Army, Birthright15Campaign as State, Scenario } from './schema';
import type { CharacterOverlays35 } from './character-sheets';
import type { Engagement15 } from './warfare-state15';
import { marchDefenders, resolveMarch, refreshOccupations, allied } from './warfare';
import { autoResolve } from './combat';
import { stackSize, STACK_CAPACITY, syncStackCharacters } from './army-stacks';
import { fortLevel } from './domains';
import { compareIds } from './order';
import { goldUnits } from './quantities';
import { campaignBattleOffer15 } from './tactical-campaign15';

/** Activated by the first newly stamped Court event; earlier history keeps immediate marches. */
export const militaryRulesActive15 = (s: Pick<State, 'courtActions15'>) =>
  !!s.courtActions15?.state.militaryRules15;
const militaryState = (s: State) => {
  const cp = s.courtActions15!.state;
  cp.military ??= { funding: [], reports: [] };
  return cp.military;
};
export const pendingEngagements15 = (s: Pick<State, 'courtActions15'>) =>
  (s.courtActions15?.state.military?.engagements ?? []).filter((e) => e.status === 'pending');
/** A stack that has entered contested ground cannot leave or reorganize before the sweep. */
export const engagedAttacker15 = (s: Pick<State, 'courtActions15'>, armyId: string) =>
  pendingEngagements15(s).find((e) => e.armyId === armyId);
/** Pending attackers into a province that its sovereign may lawfully confront there. */
export const pendingAttackersAt15 = (s: Pick<State, 'courtActions15'>, provinceId: string) =>
  pendingEngagements15(s).filter((e) => e.provinceId === provinceId);

/** Enter `dest` under the active contract. Hostile defenders -> recorded engagement; otherwise the
 * existing resolver moves/occupies immediately (no battle can occur without a defender). */
export function arriveMilitary15(
  s: State,
  sc: Scenario,
  actor: string,
  army: Army,
  destination: string,
  opts: { from: string | null; reference: string; origin: Engagement15['origin'] },
): 'engaged' | 'moved' {
  const dest = s.provinces.find((p) => p.id === destination)!;
  if (marchDefenders(s, sc, actor, dest, army.id).length && army.units.length) {
    army.provinceId = dest.id;
    army.moved = true;
    const m = militaryState(s);
    m.engagements ??= [];
    m.engagements.push({
      id: `${opts.reference}-encounter`,
      armyId: army.id,
      realmId: actor,
      provinceId: dest.id,
      from: opts.from,
      season: s.turn,
      round: s.domainTurn!.round,
      reference: opts.reference,
      origin: opts.origin,
      status: 'pending',
    });
    s.log.push({
      code: 'army.engaged',
      turn: s.turn,
      realmId: actor,
      data: { province: dest.id, ...(opts.from ? { from: opts.from } : {}) },
    });
    return 'engaged';
  }
  resolveMarch(s, sc, actor, army, dest, autoResolve);
  return 'moved';
}

/** The authoritative end-of-round sweep. Records resolve in creation (scheduler) order; each is
 * resolved once. A stack that left, merged away or was destroyed voids its own record. */
export function resolveEngagements15(s: State, sc: Scenario, reference: string, overlays?: CharacterOverlays35) {
  const m = s.courtActions15?.state.military;
  if (!m?.engagements?.some((e) => e.status === 'pending')) return;
  const politics = s.courtActions15!.state.politics;
  for (const e of m.engagements.filter((e) => e.status === 'pending')) {
    const army = s.armies.find((a) => a.id === e.armyId);
    const p = s.provinces.find((p) => p.id === e.provinceId)!;
    if (
      !army ||
      army.provinceId !== e.provinceId ||
      !army.units.length ||
      army.realmId !== e.realmId
    ) {
      e.status = 'void';
      continue;
    }
    const at = s.log.length;
    if (m.tactical?.enabled) {
      if (m.tactical.pending) return true;
      const offer = campaignBattleOffer15(s, sc, e, overlays);
      if (!('reason' in offer)) {
        m.tactical.pending = offer;
        m.tactical.roundEnd = reference;
        return true;
      }
      s.log.push({
        code: 'battle.auto-only',
        turn: s.turn,
        realmId: e.realmId,
        data: { province: e.provinceId, reason: offer.reason! },
      });
    }
    resolveMarch(s, sc, e.realmId, army, p, autoResolve, { from: e.from });
    e.status = 'resolved';
    const entries = s.log.slice(at);
    if (entries.some((l) => l.code.startsWith('battle.')) && politics) {
      for (const prep of politics.preparations)
        if (prep.provinceId === e.provinceId) prep.interrupted = true;
      for (const suppression of politics.military)
        if (suppression.provinceId === e.provinceId) suppression.active = false;
    }
    m.reports.push({
      id: `${e.id}-resolved`,
      realmId: e.realmId,
      season: s.turn,
      kind: 'encounter',
      armyId: e.armyId,
      from: e.from,
      to: e.provinceId,
      gold: goldUnits(0n),
      entries: entries.map((l) => ({ code: l.code, data: l.data })),
    });
    void reference;
  }
  syncStackCharacters(s);
  refreshOccupations(s, sc);
  if (s.fortifications) for (const p of s.provinces) p.fort = fortLevel(s, p);
}

/** Province where `actor` may lawfully place newly created troops without a new encounter. */
export function unitPlacementProblem15(
  s: State,
  sc: Scenario,
  actor: string,
  provinceId: string,
  mayEnter: (p: State['provinces'][number]) => boolean,
) {
  const p = s.provinces.find((p) => p.id === provinceId);
  if (!p) return 'Choose a real province.';
  if (!mayEnter(p)) return 'Troops may appear only where this domain may lawfully stand.';
  if (
    s.armies.some(
      (a) =>
        a.units.length &&
        a.provinceId === p.id &&
        a.realmId !== actor &&
        !allied(s, actor, a.realmId),
    )
  )
    return 'Newly raised troops cannot appear among non-allied forces.';
  void sc;
  return null;
}
/** Append real units to an existing own stack with capacity, else a new stack. No muster quota. */
export function placeNewUnits15(
  s: State,
  actor: string,
  provinceId: string,
  type: string,
  count: number,
  tag: NonNullable<State['armies'][number]['units'][number]['acquisition15']>,
) {
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    let army = s.armies
      .filter(
        (a) => a.realmId === actor && a.provinceId === provinceId && stackSize(a) < STACK_CAPACITY,
      )
      .sort((a, b) => compareIds(a.id, b.id))[0];
    if (!army) {
      army = { id: `army-${s.nextId++}`, realmId: actor, provinceId, units: [], moved: false };
      s.armies.push(army);
    }
    const id = `unit-${s.nextId++}`;
    army.units.push({ id, type, strength: 100, acquisition15: tag });
    ids.push(id);
  }
  return ids;
}

/** MAPAI.CPP::ProvDist (1148-1180), terrain ignored as ACTNMENU's Transport list requests: a
 * greedy walk toward the target's centre. Adjacent provinces return 0, so the source test
 * `distance < level` admits destinations within `level` borders (CD: one province per level). */
export function originalProvinceDistance15(sc: Scenario, from: string, to: string) {
  const defs = new Map(sc.provinces.map((p) => [p.id, p]));
  const target = defs.get(to);
  if (!target || from === to) return 0;
  const seen = new Set<string>();
  let current = from,
    steps = 0;
  for (let guard = 0; guard < sc.provinces.length; guard++) {
    seen.add(current);
    let best: string | null = null,
      min = Infinity;
    for (const id of defs.get(current)?.adjacent ?? []) {
      const p = defs.get(id);
      if (!p || seen.has(id)) continue;
      const d = (target.center[0] - p.center[0]) ** 2 + (target.center[1] - p.center[1]) ** 2;
      if (d < min) {
        min = d;
        best = id;
      }
    }
    // HD safety correction: the source returns its partial count at a dead end; treat as unreachable.
    if (!best) return Number.POSITIVE_INFINITY;
    if (best === to) return steps;
    current = best;
    steps++;
  }
  return steps;
}
