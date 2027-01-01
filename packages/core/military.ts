import { rulerHasItem15 } from './strategic-items15';
import type { Army, StoredCampaign, Command, Scenario } from './schema';
import records from '../world-data/pc-units.json';
import { provinceController } from './domains';
import { relation } from './selectors';
import { findById, frozenLookup } from './immutable-data';
import { fieldOpponents15, hostileFortLevel, unitsHere } from './warfare';
import { charterBetween, charterFare } from './maritime';
import { activeHoldingLevel15 } from './holding-status15';
import { monsterDefinition15, monsterRecruitmentProblem15 } from './monster-units15';
import { materializeStack, stackSize, STACK_CAPACITY, strategicArmy, syncStackCharacters } from './army-stacks';

export const usesPCStrategy = (s: Scenario) => s.policy?.strategicRules === 'pc-1997';
export const goldBars = (n: number) => Math.round(n * 10) / 10;
export const PC_UNITS: Scenario['units'] = records.map((r) => ({
  id: `pc-unit-${r.icon}`,
  name: r.name,
  // CD help takes priority over the modified source's reversed gnoll muster prices.
  cost: r.icon === 23 ? 3 : r.icon === 24 ? 2 : r.cost,
  upkeep: r.upkeep,
  minLevel: r.minLevel,
  recruitable: r.icon <= 24,
  mobility: [8, 9, 14, 17, 22].includes(r.icon) ? 'mounted' : 'foot',
  power: Math.max(1, Math.round(r.melee + r.defense + r.morale + r.missile / 2 + r.charge / 2)),
  pc: {
    icon: r.icon,
    move: r.move,
    defense: r.defense,
    melee: r.melee,
    charge: r.charge,
    missile: r.missile,
    morale: r.morale,
    bonus: r.bonus,
    race: r.race as 'human' | 'elf' | 'dwarf' | 'goblin' | 'gnoll' | 'monster',
    mercenary: r.mercenary,
  },
  provenance: {
    status: 'INFERRED',
    source: import.meta.env?.MODE === 'engine'
      ? 'CD RULES.TXT §§073/158/226 and BIRTHV10 unit profiles'
      : 'CD RULES.TXT §§073/158/226',
    note: 'Original unit characteristics and cost tables. Scalar power is an explicit HD auto-resolution projection, not a retail formula.',
  },
}));

/** The items of a frozen list per province, in list order. */
function byProvince(list: readonly { provinceId: string }[]) {
  const local = new Map<string, { provinceId: string }[]>();
  for (const x of list) {
    const items = local.get(x.provinceId);
    if (items) items.push(x);
    else local.set(x.provinceId, [x]);
  }
  return local;
}
export function recruitmentProblem(
  state: StoredCampaign,
  scenario: Scenario,
  actor: string,
  provinceId: string,
  unitType: string,
): string | null {
  return checkRecruitment(state, scenario, actor, provinceId, unitType);
}
/** Scoped to one read-only planner call. Monster rules still see the full world. */
export function recruitmentPlanner(state: StoredCampaign, scenario: Scenario, actor: string) {
  const local = { holdings: byProvince(state.holdings), armies: byProvince(state.armies) };
  return (provinceId: string, unitType: string) =>
    !checkRecruitment(state, scenario, actor, provinceId, unitType, local);
}
function checkRecruitment(
  state: StoredCampaign,
  scenario: Scenario,
  actor: string,
  provinceId: string,
  unitType: string,
  local?: { holdings: ReturnType<typeof byProvince>; armies: ReturnType<typeof byProvince> },
): string | null {
  const p = findById(state.provinces, provinceId),
    unit = findById(scenario.units, unitType);
  const monster = monsterDefinition15(unitType);
  if (!p || !unit?.pc || (!unit.recruitable && !monster)) return 'Choose a supported original military type.';
  if (monster) {
    const problem = monsterRecruitmentProblem15(state, scenario, actor, provinceId, unitType);
    if (problem) return problem;
  }
  if (p.contested) return 'Recruitment requires uncontested military control.';
  const localHoldings = local?.holdings ?? frozenLookup(state.holdings, byProvince),
    localArmies = local?.armies ?? frozenLookup(state.armies, byProvince);
  const held = ((localHoldings ? (localHoldings.get(p.id) ?? []) : state.holdings) as typeof state.holdings).filter(
    (h) => h.realmId === actor && h.provinceId === p.id && !h.destroyed && !h.contested,
  );
  const threshold = [1, 3, 5].includes(unit.pc.icon)
    ? 4
    : unit.pc.icon === 4
      ? 3
      : unit.pc.icon === 7
        ? 2
        : Infinity;
  const holdingRight = held.some(
    (h) =>
      (unit.pc!.icon === 7 ? h.type === 'guild' : ['law', 'guild', 'temple'].includes(h.type)) &&
      (state.domainRules?.id === 'birthright-1.5' ? activeHoldingLevel15(h) : h.level) >= threshold,
  );
  const control = provinceController(p) === actor;
  const mercenaryRight =
    unit.pc.mercenary &&
    held.length > 0 &&
    ['pact', 'alliance', 'vassal'].includes(
      relation<StoredCampaign['treaties'][number]>(state, actor, provinceController(p))?.kind ?? '',
    );
  if (!control && !holdingRight && !mercenaryRight)
    return 'Requires military control, the original qualifying holding, or allied mercenary recruitment rights.';
  if (p.level < unit.minLevel && !holdingRight)
    return `Province level ${unit.minLevel} is required.`;
  if (
    ((localArmies ? (localArmies.get(p.id) ?? []) : state.armies) as typeof state.armies).some(
      (a) =>
        a.units.length > 0 &&
        a.provinceId === p.id &&
        a.realmId !== actor &&
        !['pact', 'alliance', 'vassal'].includes(
          relation<StoredCampaign['treaties'][number]>(state, actor, a.realmId)?.kind ?? '',
        ),
    )
  )
    return 'Foreign troops prevent mustering here.';
  const district = findById(scenario.provinces, p.id);
  const population = district?.original?.population as
    Record<string, boolean> | undefined;
  if (!monster && !unit.pc.mercenary && !population?.[unit.pc.race] && !district?.musterPopulation?.includes(unit.pc.race))
    return `This province has no recovered ${unit.pc.race} population for this unit.`;
  if ((p.musteredTurn === state.turn ? (p.musteredCount ?? 0) : 0) >= p.level)
    return 'The province has reached its total seasonal muster limit (province level).';
  return null;
}
const terrainCosts = [0, 2, 1, 4, 255, 3, 2, 4, 0, 0];
/** Spawned raiders, or their local defenders, can resolve a field encounter in place. */
export function monsterEncounter(state: StoredCampaign, army: Army) {
  return (
    army.units.length > 0 && (
    (state.realms.some((r) => r.id === army.realmId && r.behavior === 'monsters') &&
      state.provinces.some(
        (p) => p.id === army.provinceId && provinceController(p) !== army.realmId,
      )) ||
    state.armies.some(
      (a) =>
        a.units.length > 0 &&
        a.realmId !== army.realmId &&
        a.provinceId === army.provinceId &&
        state.realms.some(
          (r) => (r.id === a.realmId || r.id === army.realmId) && r.behavior === 'monsters',
        ),
    ))
  );
}
export function movementCost(
  state: StoredCampaign,
  scenario: Scenario,
  army: Army,
  destination: string,
): number | null {
  if (army.provinceId === destination && monsterEncounter(state, army)) return 0;
  const charter = state.domainRules?.id === 'birthright-1.5' && charterBetween(scenario, army.provinceId, destination);
  if (charter) return charterFare(charter, army);
  const def = scenario.provinces.find((p) => p.id === army.provinceId);
  if (!def?.adjacent.includes(destination)) return null;
  const borders = def.original?.borders as
    { provinceIndex: number; movementCode: number }[] | undefined;
  const target = scenario.provinces.find((p) => p.id === destination);
  const index = target?.original?.index as number | undefined;
  const code = state.roads?.some((r) => r.from === def.id && r.to === destination)
    ? 8
    : borders && index !== undefined
      ? borders.find((b) => b.provinceIndex === index)?.movementCode
      : def.movement?.find(m => m.to === destination)?.code;
  if (code === undefined || terrainCosts[code] === undefined || terrainCosts[code]! >= 100)
    return null;
  return goldBars(
    (army.units.reduce((n, u) => {
      const race = scenario.units.find((d) => d.id === u.type)?.pc?.race;
      const cost =
        (code === 1 && race === 'elf') || ([3, 6].includes(code) && race === 'dwarf')
          ? 1
          : terrainCosts[code]!;
      return n + Math.max(0,cost - (state.domainRules?.id === 'birthright-1.5' && rulerHasItem15(state,army.realmId,125) ? 1 : 0));
    }, 0) + (army.characterIds?.length ?? 0) * Math.max(0, terrainCosts[code]! -
      (state.domainRules?.id === 'birthright-1.5' && rulerHasItem15(state, army.realmId, 125) ? 1 : 0))) / 10,
  );
}
// Readiness belongs to the whole stack. Moving on land alone does not impose a delay.
function regrouping15(state: StoredCampaign, army: Army) {
  if (state.domainRules?.id !== 'birthright-1.5') return;
  if (army.retreatedTurn === state.turn) return 'retreat';
  if (army.charteredTurn === state.turn) return 'landing';
}

export function militaryProblem(
  state: StoredCampaign,
  scenario: Scenario,
  actor: string,
  cmd: Command,
): string | null {
  if (cmd.type === 'RecruitUnit')
    return recruitmentProblem(state, scenario, actor, cmd.provinceId, cmd.unitType);
  if (!['MoveArmy', 'DisbandUnit', 'SplitArmy', 'JoinArmies'].includes(cmd.type)) return null;
  if (!('armyId' in cmd)) return null;
  const a = strategicArmy(state, cmd.armyId);
  if (!a || a.realmId !== actor) return 'Choose an army belonging to your domain.';
  if (cmd.type === 'DisbandUnit')
    return a.units.some((u) => u.id === cmd.unitId) ? null : 'Choose a unit in this army.';
  if (cmd.type === 'SplitArmy') {
    const characters = cmd.characterIds ?? [], count = cmd.unitIds.length + characters.length;
    return count > 0 && count < stackSize(a) &&
      count <= STACK_CAPACITY && stackSize(a) - count <= STACK_CAPACITY &&
      new Set(cmd.unitIds).size === cmd.unitIds.length &&
      new Set(characters).size === characters.length &&
      cmd.unitIds.every((id) => a.units.some((u) => u.id === id)) &&
      characters.every((id) => a.characterIds?.includes(id))
      ? null
      : 'Split a distinct proper subset of this stack (up to 15 total members per stack).';
  }
  if (cmd.type === 'JoinArmies') {
    const b = strategicArmy(state, cmd.otherArmyId);
    if (!b || b.id === a.id || b.realmId !== actor || b.provinceId !== a.provinceId ||
        stackSize(a) + stackSize(b) > STACK_CAPACITY)
      return 'Join two of your stacks in the same province, up to 15 total units and characters.';
    if (regrouping15(state, a) !== regrouping15(state, b))
      return 'These armies have different regrouping restrictions. They can merge next season.';
    return null;
  }
  if (cmd.type === 'MoveArmy') {
    if (!a.units.length && state.armies.some((b) => b.units.length && b.provinceId === cmd.destination && b.realmId !== actor &&
      !['pact', 'alliance', 'vassal'].includes(relation<StoredCampaign['treaties'][number]>(state, actor, b.realmId)?.kind ?? '')))
      return 'Characters cannot initiate a field battle without military units.';
    if (a.retreatedTurn === state.turn)
      return 'This army retreated and must reorganize until the next season (strategic compatibility rule).';
    if (cmd.destination === a.provinceId && monsterEncounter(state, a)) return null;
    if (movementCost(state, scenario, a, cmd.destination) === null)
      return 'No passable recovered border connects these provinces; mountain ranges are impassable.';
    const here = state.provinces.find((p) => p.id === a.provinceId)!;
    if (
      state.armies.some(
        (b) =>
          b.units.length > 0 &&
          b.id !== a.id &&
          b.provinceId === a.provinceId &&
          b.realmId !== actor &&
          fieldOpponents15(state, here, actor, b.realmId),
      )
    )
      return 'Troops are engaged with a foreign force.';
    const dest = state.provinces.find((p) => p.id === cmd.destination)!;
    if (
      unitsHere(state, here.id, actor) < hostileFortLevel(state, here, actor) &&
      dest.owner !== actor &&
      dest.occupiedBy !== actor
    )
      return 'A hostile fort blocks further foreign advance; neutralize it or withdraw to your land.';
  }
  return null;
}

/** Shared recruitment mutation; callers own authorization, exact pricing and journals. */
export function musterMilitaryUnit(
  state: StoredCampaign,
  scenario: Scenario,
  actor: string,
  provinceId: string,
  unitType: string,
) {
  let army = state.armies.find(
    (a) =>
      a.realmId === actor &&
      a.provinceId === provinceId &&
      !regrouping15(state, a) &&
      (usesPCStrategy(scenario) ? stackSize(a) < STACK_CAPACITY : !a.moved),
  );
  if (!army) {
    army = { id: `army-${state.nextId++}`, realmId: actor, provinceId, units: [], moved: false };
    state.armies.push(army);
  }
  army.units.push({ id: `unit-${state.nextId++}`, type: unitType, strength: 100 });
  if (usesPCStrategy(scenario)) {
    const p = state.provinces.find((p) => p.id === provinceId)!;
    p.musteredCount = (p.musteredTurn === state.turn ? (p.musteredCount ?? 0) : 0) + 1;
    p.musteredTurn = state.turn;
  }
  return army;
}
export function organizeMilitaryArmy(
  state: StoredCampaign,
  cmd: Extract<Command, { type: 'SplitArmy' | 'JoinArmies' | 'DisbandUnit' }>,
) {
  const army = materializeStack(state, cmd.armyId);
  if (cmd.type === 'DisbandUnit') {
    army.units = army.units.filter((u) => u.id !== cmd.unitId);
    state.armies = state.armies.filter((a) => stackSize(a));
  }
  if (cmd.type === 'SplitArmy') {
    const units = army.units.filter((u) => cmd.unitIds.includes(u.id));
    const characterIds = (army.characterIds ?? []).filter((id) => cmd.characterIds?.includes(id));
    army.units = army.units.filter((u) => !cmd.unitIds.includes(u.id));
    if (army.characterIds) army.characterIds = army.characterIds.filter((id) => !characterIds.includes(id));
    state.armies.push({ ...army, id: `army-${state.nextId++}`, units, ...(characterIds.length ? { characterIds } : { characterIds: undefined }) });
  }
  if (cmd.type === 'JoinArmies') {
    const other = materializeStack(state, cmd.otherArmyId);
    army.units.push(...other.units);
    if (other.characterIds?.length) army.characterIds = [...(army.characterIds ?? []), ...other.characterIds];
    army.moved ||= other.moved;
    if (other.charteredTurn !== undefined)
      army.charteredTurn = Math.max(army.charteredTurn ?? 0, other.charteredTurn);
    army.retreatedTurn = Math.max(army.retreatedTurn ?? 0, other.retreatedTurn ?? 0);
    state.armies = state.armies.filter((a) => a.id !== other.id);
  }
  syncStackCharacters(state);
  return army;
}
