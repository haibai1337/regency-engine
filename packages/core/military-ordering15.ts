/** Increment 6 movement-resolution contract (source: MAPAI.CPP::DoNPCAction 4227-4351,
 * GAMEMAP.CPP::CheckUnitArrival 8477-9066, CheckUnit2ndMoveBlocked 6697-6726). Orders move
 * and pay when issued; arrival only co-locates. Hostile stacks fight after every domain in the
 * seasonal order has taken its slot, before the next action round or Maintenance. */
import type { Army, Birthright15Campaign as State, Scenario } from './schema';
import type { CharacterOverlays35 } from './character-sheets';
import type { MilitaryVersion15 } from './court-actions-state15';
import type { Engagement15 } from './warfare-state15';
import { allied, fieldOpponents15, fieldStack15, mayEnter, marchDefenders, resolveMarch, refreshOccupations, tacticalParticipants15 } from './warfare';
import { autoResolve } from './combat';
import { autoBattle15, type AutoBattle15 } from './auto-officers15';
import { stackSize, STACK_CAPACITY, strategicStacks, syncStackCharacters } from './army-stacks';
import { provinceController } from './domains';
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
  const officers = s.courtActions15?.state.militaryRules15?.version === 2;
  if (fieldStack15(s, army, officers) && marchDefenders(s, sc, actor, dest, army.id, opts.origin, officers).length) {
    // Raising troops can reinforce an arrival that already has a battle and a retreat origin.
    if (opts.origin === 'summon' && engagedAttacker15(s, army.id)) return 'engaged';
    army.provinceId = dest.id;
    army.moved = true;
    const m = militaryState(s);
    m.engagements ??= [];
    m.engagements.push({
      // One cast can fill several stacks, all linked to the same order.
      id: opts.origin === 'summon' ? `summon-${s.nextId++}-encounter` : `${opts.reference}-encounter`,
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
  resolveMarch(s, sc, actor, army, dest, autoResolve, opts.origin === 'summon' ? opts : undefined);
  return 'moved';
}

/** Capture who actually fought before any retreat, elimination or change of control.
 * The strategic resolver uses the arriving stack. The v8 field can include allied stacks. */
export function battleSides15(
  s: State, sc: Scenario, e: Engagement15, method: 'auto' | 'tactical', combined: boolean,
  officers = false,
) {
  const province = s.provinces.find(p => p.id === e.provinceId)!;
  const { attackers, defenders } = combined ? tacticalParticipants15(s, sc, e) : {
    attackers: [{ realmId: e.realmId }],
    defenders: marchDefenders(s, sc, e.realmId, province, e.armyId, e.origin, officers),
  };
  if (!defenders.length || !attackers.length) return;
  return {
    method,
    attackers: [...new Set(attackers.map(a => a.realmId))],
    defenders: [...new Set(defenders.map(a => a.realmId))],
  };
}

export function encounterEntries15(s: State, at: number, version: MilitaryVersion15) {
  return s.log.slice(at).map(({ code, data, realmId }) => ({
    code,
    data: version >= 2 && realmId && (code === 'army.retreated' || code === 'army.trapped')
      ? { ...data, realmId }
      : data,
  }));
}

/** Resolve arrivals first, then inspect the troops still present. A broken pact,
 * change of controller or peace settlement need not involve any movement.
 * Yield one encounter at a time so casualties, retreats and tactical pauses
 * cannot leave a second queued battle against a departed army. */
function* roundEngagements15(s: State, reference: string, version: MilitaryVersion15) {
  yield* pendingEngagements15(s);
  if (version < 3 || !s.courtActions15!.state.politics) return;
  const sites = new Map<string, Army[]>();
  const officers = version >= 4;
  for (const army of officers ? strategicStacks(s) : s.armies) {
    if (!fieldStack15(s, army, officers)) continue;
    const list = sites.get(army.provinceId);
    if (list) list.push(army);
    else sites.set(army.provinceId, [army]);
  }
  for (const p of s.provinces) {
    const local = sites.get(p.id);
    if (!local || local.length < 2) continue;
    // The local garrison defends. Resolve visiting stacks singly in stable order.
    const controller = provinceController(p);
    const rank = (a: Army) => a.realmId === controller ? 2 : Number(allied(s, a.realmId, controller));
    local.sort((a, b) => rank(a) - rank(b) || compareIds(a.id, b.id));
    const present = (a: Army) => a.provinceId === p.id && fieldStack15(s, a, officers);
    for (const a of local) {
      if (!present(a) || !local.some(b => present(b) && fieldOpponents15(s, p, a.realmId, b.realmId))) continue;
      if (!a.units.length && !s.armies.some(b => b.id === a.id)) s.armies.push(a);
      const e: Engagement15 = {
        id: `stationary-${s.nextId++}-encounter`, reference, origin: 'stationary', from: null,
        realmId: a.realmId, armyId: a.id, provinceId: p.id, season: s.turn,
        round: s.domainTurn!.round, status: 'pending',
      };
      (militaryState(s).engagements ??= []).push(e);
      s.log.push({ code: 'army.engaged', turn: s.turn, realmId: a.realmId, data: { province: p.id } });
      yield e;
    }
  }
}

/** The authoritative end-of-round sweep. Records resolve in creation (scheduler) order; each is
 * resolved once. A stack that left, merged away or was destroyed voids its own record. */
export function resolveEngagements15(
  s: State, sc: Scenario, reference: string, overlays?: CharacterOverlays35, militaryVersion: MilitaryVersion15 = 3,
  onAuto?: (e: Engagement15, destinations: ReadonlyMap<string, string | null>, auto?: AutoBattle15) => void,
) {
  const politics = s.courtActions15!.state.politics;
  const officers = militaryVersion >= 4;
  let processed = false;
  for (const e of roundEngagements15(s, reference, militaryVersion)) {
    processed = true;
    const m = militaryState(s);
    const army = s.armies.find((a) => a.id === e.armyId);
    const p = s.provinces.find((p) => p.id === e.provinceId)!;
    if (
      !army ||
      army.provinceId !== e.provinceId ||
      !fieldStack15(s, army, officers) ||
      army.realmId !== e.realmId ||
      // Peace after a march can revoke invasion rights. Leave the armies
      // on the field for the stationary check before settling control.
      (militaryVersion >= 3 && (e.origin === 'march' || e.origin === 'transport') &&
        !mayEnter(s, e.realmId, p))
    ) {
      e.status = 'void';
      continue;
    }
    // Another arrival may already have cleared the province. Settle control
    // without offering a second battle or reporting an empty encounter.
    if (e.origin === 'summon' && !marchDefenders(s, sc, e.realmId, p, army.id, e.origin, officers).length) {
      resolveMarch(s, sc, e.realmId, army, p, autoResolve, e);
      e.status = 'void';
      continue;
    }
    const at = s.log.length;
    if (m.tactical?.enabled) {
      if (m.tactical.pending) return true;
      const offer = officers && (!army.units.length || !marchDefenders(s, sc, e.realmId, p, army.id, e.origin).length)
        ? { reason: 'Unaccompanied officers fight with their personal guards in Auto.' }
        : campaignBattleOffer15(s, sc, e, overlays, militaryVersion === 1 ? 1 : 2);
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
    const battle = militaryVersion >= 2 ? battleSides15(s, sc, e, 'auto', false, officers) : undefined;
    const auto = autoBattle15(militaryVersion, overlays);
    const destinations = resolveMarch(s, sc, e.realmId, army, p, autoResolve, { ...e, militaryVersion, auto });
    e.status = 'resolved';
    if (destinations) onAuto?.(e, destinations, auto);
    const entries = encounterEntries15(s, at, militaryVersion);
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
      ...(battle && { battle }),
      entries,
    });
    if (s.outcome !== 'ongoing') break;
  }
  const settleField = militaryVersion >= 3 && !!politics;
  if (!processed && !settleField) return;
  if (processed) syncStackCharacters(s);
  refreshOccupations(s, sc, processed, settleField);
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
