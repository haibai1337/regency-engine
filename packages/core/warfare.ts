import { rulingRegent } from './regents';
import type { Army, Campaign, StoredCampaign, Province, Scenario } from './schema';
import { resolveBattle, type BattleResolver } from './combat';
import { autoDuels15 } from './auto-duels15';
import { autoLoss15, settleAutoFormation15, type AutoBattle15 } from './auto-officers15';
import type { Engagement15 } from './warfare-state15';
import { relation } from './selectors';
import { fortLevel, provinceController } from './domains';
import { compareIds } from './order';
import { randomInt } from './random';
import { RULESETS } from './rules';
import { movementCost } from './military';
import { charterBetween } from './maritime';
import { stackCharacters, stackSize, strategicStacks, syncStackCharacters } from './army-stacks';

// RULES.TXT §§113/150/155/129; source trace in docs/original/RULES_EVIDENCE.md, compatibility limits in docs/systems/GAMEPLAY_SYSTEMS.md.
function record(
  state: StoredCampaign,
  code: string,
  realmId: string,
  data: Campaign['log'][number]['data'],
) {
  state.log.push({ code, turn: state.turn, realmId, data });
}
export const unitsHere = (state: StoredCampaign, provinceId: string, realmId: string) =>
  state.armies
    .filter((a) => a.provinceId === provinceId && a.realmId === realmId)
    .reduce((n, a) => n + a.units.length, 0);
export const allied = (state: StoredCampaign, a: string, b: string) =>
  a === b ||
  ['pact', 'alliance', 'vassal'].includes(
    relation<StoredCampaign['treaties'][number]>(state, a, b)?.kind ?? '',
  );
const militaryAlly = (state: StoredCampaign, a: string, b: string) =>
  ['alliance', 'vassal'].includes(relation<StoredCampaign['treaties'][number]>(state, a, b)?.kind ?? '');

/** A local guarantee of the sovereign takes precedence over passage with
 * the invader. Shared full allies stay out. This grants no invasion rights. */
export function defendsAlly15(state: StoredCampaign, p: Province, attacker: string, defender: string) {
  return state.domainRules?.id === 'birthright-1.5' && provinceController(p) === p.owner &&
    attacker !== defender && attacker !== p.owner && defender !== p.owner &&
    militaryAlly(state, defender, p.owner) && !allied(state, attacker, p.owner) &&
    !militaryAlly(state, attacker, defender);
}
export function fieldOpponents15(state: StoredCampaign, p: Province, a: string, b: string) {
  return !allied(state, a, b) || defendsAlly15(state, p, a, b) || defendsAlly15(state, p, b, a);
}
export function mayInvade(state: StoredCampaign, actor: string, target: string) {
  if (
    actor !== target &&
    state.realms.some((r) => (r.id === actor || r.id === target) && r.behavior === 'monsters')
  )
    return true;
  return state.warDeclarations
    ? state.warDeclarations.some((w) => w.actor === actor && w.target === target)
    : relation<StoredCampaign['treaties'][number]>(state, actor, target)?.kind === 'war';
}
export function mayEnter(state: StoredCampaign, actor: string, province: Province) {
  const controller = provinceController(province);
  return (
    province.owner === actor ||
    controller === actor ||
    allied(state, actor, controller) ||
    mayInvade(state, actor, controller)
  );
}
export function hostileFortLevel(state: StoredCampaign, p: Province, actor: string) {
  if (!state.fortifications) return allied(state, actor, p.fortOwner ?? p.owner) ? 0 : p.fort;
  return Math.max(
    0,
    ...state.fortifications
      .filter((f) => f.provinceId === p.id && f.level > 0 && !allied(state, actor, f.realmId))
      .map((f) => f.level),
  );
}
// The province summary only counts the sovereign's castles. BRCS ch. 6
// requires every province fortification to fall, regardless of its owner.
export function hasStandingFortification(state: StoredCampaign, p: Province) {
  if (!state.fortifications) return p.fort > 0;
  return state.fortifications.some((f) => f.provinceId === p.id && f.level > 0);
}
export function investitureGarrison(state: StoredCampaign, p: Province) {
  return Math.max(
    1,
    p.level +
      state.holdings
        .filter((h) => h.provinceId === p.id && h.type === 'law')
        .reduce((n, h) => n + h.level, 0),
  );
}
export const investitureGold = (priest: boolean) => (priest ? 1 : 4);
export function expireWarDeclarations(state: StoredCampaign) {
  if (!RULESETS[state.ruleset].warExpires) return;
  for (const treaty of state.treaties) if (treaty.kind === 'war') treaty.kind = 'peace';
  state.warDeclarations = [];
}
export function investitureTerms(
  state: StoredCampaign,
  scenario: Scenario,
  p: Province,
  actor: string,
  bid = 0,
) {
  const priest =
    rulingRegent(scenario, actor, state)?.class === 'priest' ||
    state.characters?.some(
      (c) =>
        c.realmId === actor &&
        scenario.regents?.some((r) => r.id === c.regentId && r.class === 'priest'),
    );
  return {
    gold: investitureGold(!!priest),
    regency: p.level + bid,
    actions: 1,
    threshold: Math.max(1, 10 - bid),
    garrison: investitureGarrison(state, p),
  };
}
export function investitureProblem(
  state: StoredCampaign,
  p: Province,
  actor: string,
): string | null {
  if (p.owner === actor) return 'You already hold legitimate sovereignty over this province.';
  if (p.occupiedBy !== actor) return 'Your army must occupy this province first.';
  if (state.armies.some((a) => a.units.length && a.provinceId === p.id && !allied(state, actor, a.realmId),
    ))
    return 'Enemy troops remain in the province.';
  if (state.domainRules?.id === 'birthright-1.5') {
    if (hasStandingFortification(state, p))
      return 'Reduce every castle and wizard tower to level 0.';
  } else if (unitsHere(state, p.id, actor) < hostileFortLevel(state, p, actor))
    return 'Neutralize each hostile castle or wizard tower with at least as many units as its level.';
  if (p.contested) return 'Military control is contested.';
  if (unitsHere(state, p.id, actor) < investitureGarrison(state, p))
    return `Investiture requires ${investitureGarrison(state, p)} units (province level plus law levels).`;
  if (
    p.investitureReadyTurn == null ||
    p.investitureReadyTurn > state.turn ||
    p.occupationInterruptedTurn === state.turn
  )
    return 'Maintain the required garrison across End season without an enemy attack before investing.';
  return null;
}
function clearPreparation(p: Province) {
  delete p.investitureReadyTurn;
}
function byProvince<T extends { provinceId: string }>(records: T[]) {
  const grouped = new Map<string, T[]>();
  for (const record of records) {
    const list = grouped.get(record.provinceId);
    if (list) list.push(record);
    else grouped.set(record.provinceId, [record]);
  }
  return grouped;
}
export function refreshOccupations(
  state: StoredCampaign, scenario: Scenario, syncForts = false, settleField = false,
) {
  const occupation = scenario.policy?.conquest === 'occupation';
  if (!occupation && !(syncForts && state.fortifications)) return;
  // Armies and forts do not change during this pass. Keep the existing selectors
  // and province/log order, narrowing only the two lists they search by province.
  const armies = byProvince(state.armies);
  const forts = state.fortifications && byProvince(state.fortifications);
  const local = { ...state };
  for (const p of state.provinces) {
    if (forts) {
      local.fortifications = forts.get(p.id) ?? [];
      if (syncForts) p.fort = fortLevel(local, p);
    }
    if (!occupation) continue;
    if (settleField) {
      // Only after the last battle. Passage can lapse beneath an army even
      // on undefended ground. Keep a surviving occupier and paid Occupy Own.
      const troops = (armies.get(p.id) ?? []).filter(a => a.units.length);
      if (p.occupiedBy && p.occupiedBy !== p.owner && allied(state, p.occupiedBy, p.owner))
        occupyOrLiberate(state, p, p.occupiedBy, p.occupiedBy);
      const controller = provinceController(p);
      if (!troops.some(a => a.realmId === controller)) {
        const visitor = troops.filter(a => !allied(state, a.realmId, p.owner))
          .sort((a, b) => compareIds(a.id, b.id))[0];
        if (visitor) occupyOrLiberate(state, p, visitor.realmId, controller);
      }
    }
    if (p.occupiedBy) {
      const occupier = p.occupiedBy;
      local.armies = armies.get(p.id) ?? [];
      const units = unitsHere(local, p.id, occupier);
      if (!units) {
        p.occupiedBy = null;
        p.contested = false;
        p.militaryContested = false;
        delete p.occupationSinceTurn;
        delete p.occupationInterruptedTurn;
        clearPreparation(p);
        record(state, 'occupation.ended', occupier, { province: p.id, target: p.owner });
      } else {
        p.contested =
          local.armies.some(
            (a) => a.units.length && a.provinceId === p.id && !allied(state, occupier, a.realmId),
          ) || units < hostileFortLevel(local, p, occupier);
        p.militaryContested = p.contested;
        if (p.contested || units < investitureGarrison(state, p))
          clearPreparation(p);
      }
    } else {
      // An independently owned, unneutralized fort can still contest an invested province.
      const hostile = hostileFortLevel(local, p, p.owner);
      if (hostile > 0) local.armies = armies.get(p.id) ?? [];
      const contested = hostile > 0 && hostile > unitsHere(local, p.id, p.owner);
      if (contested || p.militaryContested) p.contested = contested;
      p.militaryContested = contested;
    }
  }
}
export function matureOccupations(state: StoredCampaign, scenario: Scenario) {
  if (scenario.policy?.conquest !== 'occupation') return;
  for (const p of state.provinces) {
    if (
      p.occupiedBy &&
      p.occupiedBy !== p.owner && // Occupy Own never prepares Investiture of one's own land.
      !p.contested &&
      p.occupationInterruptedTurn !== state.turn &&
      unitsHere(state, p.id, p.occupiedBy) >= investitureGarrison(state, p)
    ) {
      // This records the garrison's uninterrupted occupation. A siege can
      // mature that requirement while the fort still blocks the ceremony.
      if (p.investitureReadyTurn == null) {
        p.investitureReadyTurn = state.turn + 1;
        record(state, 'occupation.prepared', p.occupiedBy, { province: p.id });
      }
    }
  }
}
export function resolveSieges(
  state: StoredCampaign,
  scenario: Scenario,
  funded: (provinceId: string, realmId: string, level: number) => boolean = () => true,
) {
  if (scenario.policy?.conquest !== 'occupation') return;
  if (state.fortifications) {
    for (const f of state.fortifications) {
      const p = state.provinces.find((p) => p.id === f.provinceId)!;
      const controller = provinceController(p);
      if (
        !allied(state, controller, f.realmId) &&
        f.level > 0 &&
        funded(p.id, controller, f.level) &&
        unitsHere(state, p.id, controller) >= f.level
      ) {
        f.level--;
        record(state, 'fort.besieged', controller, {
          province: p.id,
          level: f.level,
          target: f.realmId,
        });
      }
    }
    for (const p of state.provinces) p.fort = fortLevel(state, p);
  } else {
    for (const p of state.provinces) {
      const controller = provinceController(p);
      if (
        p.fort > 0 &&
        funded(p.id, controller, p.fort) &&
        !allied(state, controller, p.fortOwner ?? p.owner) &&
        unitsHere(state, p.id, controller) >= p.fort
      )
        p.fort--;
    }
  }
}
/** BIRTHV10 WINBR 0xB9479–0xB95CD. A final escape for the Gorgon's own
 * formation, in survey order. Never create a replacement ruler or troops. */
function gorgonRetreat15(state: StoredCampaign, army: Army, from: string, survivors: readonly string[]) {
  const crown = 'anuire-realm-17';
  if (army.realmId !== crown || !survivors.length) return;
  const gorgon = state.characters?.find(c => c.regentId === 'anuire-regent-033' && c.realmId === crown);
  if (!gorgon || !survivors.includes(gorgon.id)) return;
  const stacks = strategicStacks(state);
  return state.provinces.find(p => p.id !== from && p.owner === crown &&
    allied(state, crown, provinceController(p)) &&
    !stacks.some(a => a.provinceId === p.id && fieldStack15(state, a, true) &&
      !allied(state, crown, a.realmId)))?.id;
}

function exitRank(state: StoredCampaign, realm: string, province: Province) {
  const owner = provinceController(province);
  if (owner === realm) return 0;
  if (allied(state, realm, owner)) return 1;
  return relation<StoredCampaign['treaties'][number]>(state, realm, owner)?.kind === 'war' ? 2 : 3;
}

function resolveAuto15(
  state: StoredCampaign, scenario: Scenario, province: string, attackers: Army[], defenders: Army[],
  auto: AutoBattle15,
) {
  // The initial check for conceding a lopsided fight is deliberately less
  // restrictive than the final search for an actual withdrawal destination.
  const exits = scenario.provinces.find(p => p.id === province)!.adjacent;
  const stacks = strategicStacks(state);
  const canWithdraw = (army: Army) => exits.some(id =>
    exitRank(state, army.realmId, state.provinces.find(p => p.id === id)!) < 3 &&
    !stacks.some(a => a.provinceId === id && fieldStack15(state, a, true) &&
      !allied(state, army.realmId, a.realmId)));
  return autoDuels15(state, scenario, attackers, defenders,
    defenders.some(a => a.realmId === state.playerRealm), canWithdraw, auto);
}

function retreatRoute(
  state: StoredCampaign,
  scenario: Scenario,
  army: Army,
  from: string,
  excluded: string,
  preferred?: string | null,
  officers = false,
  survivors = army.characterIds ?? [],
  duels = false,
) {
  // V8 checks the recorded origin against the *return* edge, then tries friendly
  // territory before allied territory. Keep the legacy resolver's ID order.
  const priority = (id: string) => {
    if (duels) return exitRank(state, army.realmId, state.provinces.find(p => p.id === id)!);
    if (preferred === undefined || preferred === id) return 0;
    const province = state.provinces.find((p) => p.id === id)!;
    return provinceController(province) === army.realmId ? 1 : 2;
  };
  // A defeated landing party can return on its own charter. Defenders do
  // not receive free transport to unrelated overseas ports.
  const exits = [...(scenario.provinces.find((p) => p.id === from)?.adjacent ?? [])];
  if (preferred && army.charteredTurn === state.turn && charterBetween(scenario,from,preferred))
    exits.push(preferred);
  const stacks = officers ? strategicStacks(state) : state.armies;
  const safe = exits
    .sort((a, b) => priority(a) - priority(b) || (duels ? 0 : compareIds(a, b)))
    .map((id) => state.provinces.find((p) => p.id === id)!)
    .find(
      (p) =>
        (duels || p.id !== excluded) &&
        movementCost(state, scenario, { ...army, provinceId: from }, p.id) !== null &&
        ![from, p.id].some((id) =>
          state.effects.some(
            (e) =>
              e.kind === 'warding' &&
              e.realmId !== army.realmId &&
              e.provinceId === id &&
              e.expiresTurn > state.turn,
          ),
        ) &&
        (duels || allied(state, army.realmId, provinceController(p))) &&
        !stacks.some(
          (a) => a.provinceId === p.id && fieldStack15(state, a, officers) && !allied(state, army.realmId, a.realmId),
        ),
    );
  const target = safe?.id ?? (officers ? gorgonRetreat15(state, army, from, survivors) : undefined);
  return { target, teleport: !!target && !safe };
}

/** Project the return edge from a proposed march, without moving the stack or rolling. */
export function hasAutoRetreat15(state: StoredCampaign, scenario: Scenario, army: Army, field: string) {
  const origin = army.provinceId;
  const landing = charterBetween(scenario, origin, field) ? { ...army, charteredTurn: state.turn } : army;
  return !!retreatRoute(state, scenario, landing, field, field, origin, true, army.characterIds, true).target;
}

function retreat(
  state: StoredCampaign, scenario: Scenario, army: Army, from: string, excluded: string,
  preferred?: string | null, officers = false, survivors = army.characterIds ?? [], auto?: AutoBattle15,
) {
  const { target, teleport } = retreatRoute(state, scenario, army, from, excluded, preferred, officers, survivors, !!auto);
  const personal = auto?.version === 6;
  if (personal) {
    settleAutoFormation15(state, auto, army, !target ? 'blocked' : teleport ? 'teleport' : 'retreat');
    survivors = survivors.filter(id => auto.officers.get(id)?.outcome !== 'duel');
    if (!army.units.length && !survivors.length) return null;
  }
  // V6 records the individual destination and outcome together at Court commit.
  const reportArmy = !personal || army.units.length > 0;
  if (target) {
    const characterId = officers && !army.units.length && survivors.length === 1
      ? state.characters?.find(c => c.id === survivors[0])?.regentId : undefined;
    army.provinceId = target;
    // The next losing formation must see this destination as occupied immediately.
    if (officers) for (const c of stackCharacters(state, army)) c.provinceId = target;
    army.moved = true;
    if (preferred !== undefined || scenario.policy?.strategicRules === 'pc-1997')
      army.retreatedTurn = state.turn;
    if (reportArmy) record(state, 'army.retreated', army.realmId, {
      province: from, destination: target, ...(teleport && !personal && { teleport: true }),
      ...(characterId && { characterId }),
    });
  } else {
    army.units = [];
    if (reportArmy) record(state, 'army.trapped', army.realmId, { province: from });
  }
  return target ?? null;
}

/** Unattached officers are real deployments. Their personal guards fight only
 * in Auto, never as recruitable troops, occupying forces or siege strength. */
export function fieldStack15(state: StoredCampaign, army: Army, officers: boolean) {
  return army.units.length > 0 || (officers && !!army.characterIds?.length &&
    state.realms.some(r => r.id === army.realmId && !r.eliminated) &&
    army.characterIds.every(id => state.characters?.some(c =>
      c.id === id && c.regentId && c.realmId === army.realmId && c.provinceId === army.provinceId)));
}

/** Field stacks an entering army must fight; shared by immediate and end-of-round resolution. */
export function marchDefenders(
  state: StoredCampaign,
  scenario: Scenario,
  actor: string,
  p: Province,
  excludeArmyId?: string,
  origin?: Engagement15['origin'],
  officers = false,
) {
  const originalRules = scenario.policy?.conquest === 'occupation';
  const stacks = officers && state.characters?.some(c => c.provinceId === p.id)
    ? strategicStacks(state) : state.armies;
  return stacks.filter(
    (a) =>
      a.id !== excludeArmyId &&
      a.provinceId === p.id &&
      a.realmId !== actor &&
      fieldStack15(state, a, officers) &&
      // Stationary forces, including summons, need mutual passage to coexist.
      // This test grants no right to enter a province (GAMEMAP.CPP:8553-8573).
      (origin === 'summon' || origin === 'stationary'
        ? fieldOpponents15(state, p, actor, a.realmId)
        : mayInvade(state, actor, a.realmId) || defendsAlly15(state, p, actor, a.realmId) ||
          (originalRules &&
            !allied(state, actor, a.realmId) &&
            (p.owner === actor || p.occupiedBy === a.realmId))),
  );
}

function arrivalsHere(state: StoredCampaign, provinceId: string) {
  const recorded = 'courtActions15' in state ? state.courtActions15?.state.military?.engagements : undefined;
  return (recorded ?? []).filter((a) =>
    a.status === 'pending' && a.season === state.turn && a.round === state.domainTurn?.round &&
    a.provinceId === provinceId);
}

/** V8 only. Use actual current stacks for both the offer and its commitment.
 * Local defenders protect their sovereign ally. Offensive support still
 * requires a full military tie and participation in the war. */
export function tacticalParticipants15(state: StoredCampaign, scenario: Scenario, e: Engagement15) {
  const lead = state.armies.find((a) => a.id === e.armyId);
  const p = state.provinces.find((p) => p.id === e.provinceId);
  if (!p || !lead?.units.length || lead.provinceId !== p.id || lead.realmId !== e.realmId ||
    e.status !== 'pending' || e.season !== state.turn)
    return { attackers: [], defenders: [] };
  const actor = lead.realmId;
  const pending = arrivalsHere(state, e.provinceId);
  const byId = (a: Army, b: Army) => compareIds(a.id, b.id);
  const full = (a: string, b: string) => militaryAlly(state, a, b);
  const hostile = (a: string, b: string) => mayInvade(state, a, b) || mayInvade(state, b, a);
  // A sovereign can meet a pending invasion without a reciprocal declaration.
  // Do not turn another neutral visitor into a defender on that basis.
  const direct = marchDefenders(state, scenario, actor, p, lead.id, e.origin).filter((a) =>
    e.origin === 'summon' || e.origin === 'stationary' || defendsAlly15(state, p, actor, a.realmId) ||
    (!allied(state, actor, a.realmId) &&
      (hostile(actor, a.realmId) || p.occupiedBy === a.realmId ||
        pending.some((arrival) => arrival.armyId === a.id && arrival.realmId === a.realmId))));
  const defenders = new Set(direct.map((a) => a.realmId));
  const opponents = [...defenders];
  const present = state.armies.filter((a) =>
    a.id !== lead.id && a.provinceId === p.id && a.units.length).sort(byId);
  for (const { realmId } of present) {
    if (!allied(state, realmId, actor) && hostile(realmId, actor) &&
      opponents.some((d) => full(realmId, d))) defenders.add(realmId);
  }
  const support = (id: string) => full(id, actor) &&
    opponents.some((d) => hostile(id, d)) && ![...defenders].some((d) => allied(state, id, d));
  return {
    attackers: [lead, ...present.filter((a) => a.realmId === actor || support(a.realmId))],
    defenders: present.filter((a) => defenders.has(a.realmId)),
  };
}

function occupyOrLiberate(state: StoredCampaign, p: Province, actor: string, oldController: string) {
  p.occupiedBy =
    allied(state, actor, p.owner) ||
    (state.realms.some((r) => r.id === oldController && r.behavior === 'monsters') &&
      !mayInvade(state, actor, p.owner))
      ? null
      : actor;
  clearPreparation(p);
  delete p.occupationInterruptedTurn;
  if (p.occupiedBy) {
    p.occupationSinceTurn = state.turn;
    p.loyalty = 1;
    record(state, 'province.occupied', actor, { province: p.id, target: p.owner });
  } else {
    delete p.occupationSinceTurn;
    record(state, 'province.liberated', actor, { province: p.id });
  }
}

type MarchArgs = [
  state: StoredCampaign, scenario: Scenario, actor: string, army: Army, p: Province, battle: BattleResolver,
];
type Arrival = {
  from: string | null;
  origin?: Engagement15['origin'];
  tactical?: Engagement15;
  militaryVersion?: number;
  fallenDeployments?: ReadonlySet<string>;
  auto?: AutoBattle15;
};
type TacticalArrival = Arrival & { tactical: Engagement15 };

/** Apply an already replay-verified per-unit projection. The Court owns the
 * engagement journal and officer consequences, including trapped deployments. */
function resolveTacticalMarch(
  state: StoredCampaign,
  scenario: Scenario,
  actor: string,
  army: Army,
  p: Province,
  battle: BattleResolver,
  { from, tactical: e, militaryVersion, fallenDeployments, auto }: TacticalArrival,
): ReadonlyMap<string, string | null> {
  const { attackers, defenders } = tacticalParticipants15(state, scenario, e);
  if (scenario.policy?.conquest !== 'occupation' || !defenders.length ||
    actor !== e.realmId || attackers[0] !== army || from !== e.from ||
    state.provinces.find((province) => province.id === e.provinceId) !== p)
    throw Error('Tactical encounter no longer matches the arriving army and its opponents.');
  const result = auto
    ? resolveAuto15(state, scenario, p.id, attackers, defenders, auto)
    : resolveBattle(battle, { attacker: army, defenders, provinceId: p.id, state, scenario });
  const armies = [...attackers, ...defenders];
  const ids = armies.flatMap((a) => a.units.map((u) => u.id));
  const strengths = new Map(result.perUnit?.map((row) => [row.id, row.strength]));
  if (!result.perUnit || typeof result.attackerWins !== 'boolean' ||
    ![result.attackerLoss, result.defenderLoss].every((n) => Number.isFinite(n) && n >= 0 && n <= 100) ||
    ![result.attackPower, result.defensePower].every(Number.isFinite) ||
    new Set(armies.map((a) => a.id)).size !== armies.length ||
    ids.length !== new Set(ids).size || strengths.size !== ids.length ||
    result.perUnit.length !== ids.length || ids.some((id) => !strengths.has(id)) ||
    result.perUnit.some((u) => !Number.isInteger(u.strength) || u.strength < 0 || u.strength > 100))
    throw Error('Invalid per-unit tactical battle outcome.');
  // Consolidation can increase one row, but never the original stack's total
  // for that type. The replay adapter already applied the minimum-strength rule.
  for (const a of armies) {
    const losses = new Map<string, number>();
    for (const u of a.units)
      losses.set(u.type, (losses.get(u.type) ?? 0) + u.strength - strengths.get(u.id)!);
    if ([...losses.values()].some((n) => n < 0))
      throw Error('Tactical consolidation cannot add strength or transfer it across stacks.');
  }
  const oldController = provinceController(p);
  if (p.occupiedBy && p.occupiedBy !== actor) {
    p.occupationInterruptedTurn = state.turn;
    clearPreparation(p);
  }
  for (const a of armies) {
    for (const u of a.units) u.strength = strengths.get(u.id)!;
    a.units = a.units.filter((u) => u.strength > 0);
  }
  army.moved = true;
  const won = result.attackerWins;
  const winners = won ? attackers : defenders;
  const losers = won ? defenders : attackers;
  const destinations = new Map<string, string | null>();
  const arrivals = arrivalsHere(state, e.provinceId);
  for (const a of winners) {
    destinations.set(a.id, p.id);
    if (auto?.version === 6) settleAutoFormation15(state, auto, a, 'held');
  }
  for (const a of losers) {
    // A surviving officer can escape after losing the last bodyguard. Never
    // assign the lead army's origin to a different stack or owner.
    const origin = a === army ? from : arrivals.find((r) =>
      r.armyId === a.id && r.realmId === a.realmId)?.from;
    const officers = (militaryVersion ?? 0) >= 4;
    const survivors = (a.characterIds ?? []).filter(id => !officers ||
      (auto ? auto.officers.get(id)?.outcome !== 'duel' : !fallenDeployments?.has(id)));
    destinations.set(a.id, a.units.length || survivors.length
      ? retreat(state, scenario, a, p.id, won ? (from ?? p.id) : p.id, origin ?? null, officers, survivors, auto)
      : null);
  }
  syncStackCharacters(state);
  record(state, won ? 'battle.won' : 'battle.lost', actor, {
    province: p.id, attack: Math.round(result.attackPower), defense: Math.round(result.defensePower),
    attackerLoss: auto?.version === 6 ? autoLoss15(auto, attackers) : result.attackerLoss,
    defenderLoss: auto?.version === 6 ? autoLoss15(auto, defenders) : result.defenderLoss,
  });
  // Co-located invasions resolve together. A lost lead stack cannot occupy
  // through an ally's troops. Only a surviving, entitled realm can do so.
  const survivors = winners.filter((a) => a.units.length);
  const claimant = survivors.find((a) => a.realmId === (won ? actor : oldController)) ??
    survivors.find((a) => allied(state, a.realmId, p.owner)) ??
    survivors.find((a) => mayInvade(state, a.realmId, oldController) &&
      (won || arrivals.some((r) => r.armyId === a.id && r.realmId === a.realmId)));
  if (claimant && !allied(state, claimant.realmId, oldController))
    occupyOrLiberate(state, p, claimant.realmId, oldController);
  refreshOccupations(state, scenario);
  return destinations;
}

/** `arrival` resolves a stack already standing in `p` at the recorded end-of-round boundary;
 * its recorded origin (or null for magical arrival) governs withdrawal exactly as a march. */
export function resolveMarch(...args: [...MarchArgs, arrival: TacticalArrival]): ReadonlyMap<string, string | null>;
export function resolveMarch(...args: [...MarchArgs, arrival?: Arrival]): ReadonlyMap<string, string | null> | undefined;
export function resolveMarch(
  state: StoredCampaign,
  scenario: Scenario,
  actor: string,
  army: Army,
  p: Province,
  battle: BattleResolver,
  arrival?: Arrival,
) {
  if (arrival?.tactical)
    return resolveTacticalMarch(state, scenario, actor, army, p, battle, {
      ...arrival, tactical: arrival.tactical,
    });
  const originalRules = scenario.policy?.conquest === 'occupation';
  const from = arrival ? (arrival.from ?? p.id) : army.provinceId;
  const oldController = provinceController(p);
  const stationary = arrival?.origin === 'stationary';
  if (arrival?.origin !== 'summon' && !stationary) army.moved = true;
  const officers = (arrival?.militaryVersion ?? 0) >= 4;
  const defenders = marchDefenders(state, scenario, actor, p, army.id, arrival?.origin, officers);
  // A castle by itself does not create a field army. It contests/suffers siege separately.
  const fight =
    defenders.length > 0 ||
    (!originalRules &&
      oldController !== actor &&
      relation<StoredCampaign['treaties'][number]>(state, actor, oldController)?.kind === 'war');
  let won = true;
  let destinations: Map<string, string | null> | undefined;
  if (fight) {
    if (originalRules && p.occupiedBy && p.occupiedBy !== actor) {
      p.occupationInterruptedTurn = state.turn;
      clearPreparation(p);
    }
    // Keep virtual, one-member stacks read-only until their actual encounter.
    // From here they must carry retreat state and be available to the death commit.
    if (officers)
      for (const a of defenders)
        if (!a.units.length && !state.armies.includes(a)) state.armies.push(a);
    const auto = arrival?.auto;
    const result = auto
      ? resolveAuto15(state, scenario, p.id, [army], defenders, auto)
      : resolveBattle(battle, { attacker: army, defenders, provinceId: p.id, state, scenario, officers });
    if (
      ![result.attackerLoss, result.defenderLoss].every(
        (n) => Number.isFinite(n) && n >= 0 && n <= 100,
      ) ||
      ![result.attackPower, result.defensePower].every(Number.isFinite)
    )
      throw new Error('Invalid battle outcome');
    if (result.perUnit) {
      const units = [army, ...defenders].flatMap((a) => a.units),
        ids = new Set(result.perUnit.map((u) => u.id));
      if (
        ids.size !== units.length ||
        result.perUnit.length !== units.length ||
        units.some((u) => !ids.has(u.id)) ||
        result.perUnit.some(
          (u) => !Number.isInteger(u.strength) || u.strength < 0 || u.strength > 100,
        )
      )
        throw Error('Invalid per-unit tactical battle outcome');
      for (const u of units) u.strength = result.perUnit.find((r) => r.id === u.id)!.strength;
    } else {
      for (const u of army.units) u.strength = Math.max(0, u.strength - result.attackerLoss);
      for (const a of defenders)
        for (const u of a.units) u.strength = Math.max(0, u.strength - result.defenderLoss);
    }
    for (const a of [army, ...defenders])
      a.units = a.units.filter((u) => u.strength >= (originalRules && !auto ? 25 : 1));
    won = result.attackerWins && fieldStack15(state, army, officers);
    if (officers) {
      destinations = new Map();
      const losers = won ? defenders : [army];
      const arrivals = arrivalsHere(state, p.id);
      for (const a of won ? [army] : defenders) {
        destinations.set(a.id, p.id);
        if (auto?.version === 6) settleAutoFormation15(state, auto, a, 'held');
      }
      for (const a of losers) {
        const survivors = (a.characterIds ?? []).filter(id => auto?.officers.get(id)?.outcome !== 'duel');
        if (!a.units.length && !survivors.length) continue;
        // Even when every soldier falls, a defeated officer must find a legal exit.
        const origin = a === army ? arrival?.from : arrivals.find(r =>
          r.armyId === a.id && r.realmId === a.realmId)?.from;
        destinations.set(a.id, retreat(state, scenario, a, p.id, won ? from : p.id,
          origin ?? null, true, survivors, auto));
      }
    } else if (won) {
      army.provinceId = p.id;
      if (originalRules)
        for (const a of defenders.filter((a) => a.units.length))
          retreat(state, scenario, a, p.id, from);
    } else if (originalRules && army.units.length) {
      // Attacker can withdraw to its original province only if it is still safe.
      const origin = state.provinces.find((p) => p.id === from)!;
      if (
        (arrival && from === p.id) ||
        !allied(state, actor, provinceController(origin)) ||
        state.armies.some(
          (a) =>
            a.units.length &&
            a.id !== army.id &&
            a.provinceId === from &&
            !allied(state, actor, a.realmId),
        )
      )
        retreat(state, scenario, army, p.id, p.id);
      else {
        if (scenario.policy?.strategicRules === 'pc-1997') army.retreatedTurn = state.turn;
        if (arrival) army.provinceId = from;
        record(state, 'army.retreated', actor, { province: p.id, destination: from });
      }
    }
    state.armies = state.armies.filter((a) => stackSize(a) > 0);
    record(state, won ? 'battle.won' : 'battle.lost', actor, {
      province: p.id,
      attack: Math.round(result.attackPower),
      defense: Math.round(result.defensePower),
      attackerLoss: auto?.version === 6 ? autoLoss15(auto, [army]) : result.attackerLoss,
      defenderLoss: auto?.version === 6 ? autoLoss15(auto, defenders) : result.defenderLoss,
    });
  } else if (arrival?.origin !== 'summon' && !stationary) {
    army.provinceId = p.id;
    record(state, 'army.moved', actor, { province: p.id });
  }
  syncStackCharacters(state);
  if (
    won &&
    army.units.length > 0 &&
    oldController !== actor &&
    !allied(state, actor, oldController)
  ) {
    if (originalRules) {
      occupyOrLiberate(state, p, actor, oldController);
    } else {
      // Covenant Marches remains the explicit legacy conquest regression fixture.
      p.owner = actor;
      p.loyalty = 1;
      p.fort = Math.max(0, p.fort - 1);
    }
  }
  return destinations;
}
export function investProvince(
  state: Campaign,
  scenario: Scenario,
  actor: string,
  p: Province,
  bid: number,
) {
  const threshold = investitureTerms(state, scenario, p, actor, bid).threshold;
  const roll = randomInt(state, 1, 20);
  const previous = p.owner;
  if (roll < threshold) {
    record(state, 'investiture.failed', actor, {
      province: p.id,
      roll,
      threshold,
      target: previous,
    });
    return;
  }
  transferProvinceTitle(state, actor, p);
  record(state, 'province.invested', actor, { province: p.id, target: previous, roll, threshold });
}
/** Shared lawful title mutation, separate from payment, permission and the seeded roll. */
export function transferProvinceTitle(
  state: StoredCampaign,
  actor: string,
  p: Province,
  preserveForts = false,
) {
  const previous = p.owner;
  p.owner = actor;
  // A negotiated title change cannot end a third realm's occupation.
  if (!p.occupiedBy || p.occupiedBy === previous || p.occupiedBy === actor) {
    p.occupiedBy = null;
    p.contested = false;
    p.militaryContested = false;
    delete p.occupationSinceTurn;
    delete p.occupationInterruptedTurn;
    clearPreparation(p);
  }
  // Documented last-province exception applies to the defeated sovereign's forts only.
  // Independent holdings/domains are preserved (future unrestricted-domain compatibility).
  if (!preserveForts && !state.provinces.some((q) => q.owner === previous)) {
    for (const f of state.fortifications ?? [])
      if (f.provinceId === p.id && f.realmId === previous) f.realmId = actor;
  }
  if (state.fortifications) p.fort = fortLevel(state, p);
  else if (p.fort > 0)
    p.fortOwner =
      preserveForts || state.provinces.some((q) => q.owner === previous) ? previous : actor;
}
export function pillageProvince(state: Campaign, actor: string, p: Province) {
  const level = Math.min(p.level, unitsHere(state, p.id, actor));
  const range = RULESETS[state.ruleset].tax.severe[level] ?? [0, 0];
  const gold = randomInt(state, range[0], range[1]);
  state.realms.find((r) => r.id === actor)!.treasury += gold;
  p.level--;
  p.loyalty = Math.max(0, p.loyalty - 1);
  p.pillagedTurn = state.turn;
  clearPreparation(p);
  // Keep all holding IDs and owners. Sources are not civilization-dependent.
  for (const type of ['law', 'guild', 'temple'] as const) {
    const holdings = state.holdings
      .filter((h) => h.provinceId === p.id && h.type === type)
      .sort((a, b) => compareIds(a.id, b.id));
    let excess = holdings.reduce((n, h) => n + h.level, 0) - p.level;
    for (const h of holdings.slice().reverse()) {
      const cut = Math.max(0, Math.min(h.level, excess));
      h.level -= cut;
      excess -= cut;
    }
  }
  record(state, 'province.pillaged', actor, { province: p.id, gold, level: p.level });
}
