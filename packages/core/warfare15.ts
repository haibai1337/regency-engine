/** Paid 1.5 adapters over the original HD military mechanics. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import type { RegencyAuthorization15 } from './regency-state15';
import type { RegencyRequest15 } from './regency15';
import type { MilitaryAction15 } from './warfare-state15';
import { charterBetween } from './maritime';
import { refreshSpotting15 } from './spotting15';
import type { CourtRequest15 } from './court-actions-state15';
import {
  militaryProblem,
  recruitmentProblem,
  movementCost,
  musterMilitaryUnit,
  organizeMilitaryArmy,
} from './military';
import { allied, defendsAlly15, fieldOpponents15, mayEnter, mayInvade, resolveMarch, refreshOccupations, marchDefenders, hostileFortLevel } from './warfare';
import { autoResolve } from './combat';
import { provinceController } from './domains';
import { goldFromLegacyGB, goldUnits, regencyPoints } from './quantities';
import { militaryDue15 } from './military-payment15';
import { regencyResources15 } from './regency15';
import { RULESETS } from './rules';
import { monsterDefinition15 } from './monster-units15';
import { compareIds } from './order';
import { materializeStack, strategicArmy, syncStackCharacters } from './army-stacks';
import { fundedUnits15 } from './politics15';
import { hasStrategicItem15 } from './strategic-items15';
import { rulingRegent } from './regents';
import { dmControls } from './dm-toolkit-state';
import { playerControls } from './fealty';
import {
  arriveMilitary15,
  engagedAttacker15,
  militaryRulesActive15,
  pendingAttackersAt15,
  pendingBattleForArmy15,
  retireArrival15,
} from './military-ordering15';

/** ACTNMENU.CPP UnitMusterCost[C_SKL_UNIT_ICON]; UnitMaintCost is zero for Skeletons. */
export const NATIVE_SKELETON_MUSTER_GB = 4;
export const SKELETON_UNIT = 'pc-unit-26';

/** A vacant throne suspends the court, not foreign claims on its remaining land. */
export function warTargetAvailable15(s: State, realm: State['realms'][number]) {
  if (realm.eliminated || realm.lieutenantOf || realm.incorporatedInto) return false;
  if (realm.controller !== 'passive') return true;
  return !realm.behavior && !!s.courtActions15?.state.intelligence?.deaths.some(d =>
    d.realmId === realm.id && d.ruler && !d.successorId &&
    (!realm.regentId || d.characterId === realm.regentId)) &&
    s.provinces.some(p => p.owner === realm.id);
}

export function warProblem15(s: State, target: string, actor: string) {
  const t = s.realms.find((r) => r.id === target);
  if (!t || !warTargetAvailable15(s, t) || actor === target)
    throw Error('Choose an active foreign domain.');
  if (s.warDeclarations?.some((w) => w.actor === actor && w.target === target))
    throw Error('War is already declared against this domain.');
  if (RULESETS[s.ruleset].warExpires && s.domainTurn!.round === 3)
    throw Error('Classic declarations cannot be made in the final action round.');
}
const foreignTroops = (s: State, actor: string, provinceId: string) =>
  s.armies.some(
    (a) => a.units.length && a.provinceId === provinceId && a.realmId !== actor && !allied(s, actor, a.realmId),
  );
/** Shared CD §§073/158 province conditions for the original special muster branches. */
function specialMusterProblem(s: State, actor: string, provinceId: string) {
  const p = s.provinces.find((p) => p.id === provinceId);
  if (!p || p.owner !== actor || provinceController(p) !== actor)
    return 'Requires your own sovereign province under your control.';
  if (p.contested || p.militaryContested) return 'Recruitment requires uncontested military control.';
  if (foreignTroops(s, actor, provinceId)) return 'Foreign troops prevent mustering here.';
  if ((p.musteredTurn === s.turn ? (p.musteredCount ?? 0) : 0) >= p.level)
    return 'The province has reached its total seasonal muster limit (province level).';
  return null;
}
/** Maintenance that collects a pillage staged now (Maintenance-first: the next season's). */
export const pillageCollectionSeason15 = (s: State) =>
  s.turn + (s.courtActions15?.opening.maintenanceFirst ? 1 : 0);
function chaliceUsedThisRound(s: State, actor: string) {
  return s.courtActions15!.events.some(
    (e) =>
      e.seasonIndex === s.turn &&
      e.round === s.domainTurn!.round &&
      e.request.kind === 'military' &&
      e.request.action.kind === 'chalice-muster' &&
      e.request.authorization.realmId === actor,
  );
}
export function militaryActionQuote15(
  s: State,
  sc: Scenario,
  actor: string,
  action: MilitaryAction15,
  characterId?: string,
) {
  const cp = s.courtActions15?.state;
  if (
    !cp?.politics ||
    !cp.commerce ||
    cp.awaitingMaintenance ||
    s.seasonFlow?.phase !== 'actions' ||
    s.domainTurn?.order[s.domainTurn.cursor] !== actor
  )
    throw Error('Military orders require this domain’s own action slot.');
  if (cp.orders.some((o) => ['reserved', 'committed'].includes(o.status)))
    throw Error('Finish or cancel the pending order first.');
  if (cp.military?.tactical?.pending)
    throw Error('Resolve the pending battle before other campaign actions.');
  const v2 = militaryRulesActive15(s);
  const army = 'armyId' in action ? strategicArmy(s, action.armyId) : undefined;
  const other = action.kind === 'join' ? strategicArmy(s, action.otherArmyId) : undefined;
  if ('armyId' in action && (!army || army.realmId !== actor))
    throw Error('Choose an army belonging to this domain.');
  if (
    [army, other].some(stack => stack?.characterIds?.some(
      (id) => !s.characters?.some((c) => c.id === id && c.realmId === actor && c.regentId),
    ))
  )
    throw Error('This stack contains a character without deployment command authority.');
  if (
    v2 && army && ['march', 'travel', 'split'].includes(action.kind) &&
    pendingBattleForArmy15(s, sc, army)
  )
    throw Error(
      'This army is engaged on contested ground. It cannot march or split before the round-end battle.',
    );
  let gold = goldUnits(0n);
  if (action.kind === 'travel') {
    const route = militaryRoute15(s, sc, actor, action.armyId, action.destination);
    gold = route.gold;
  } else if (action.kind === 'muster') {
    const types = [action.unitType, ...(action.additionalUnitTypes ?? [])];
    const province = s.provinces.find(p => p.id === action.provinceId);
    if (!province) throw Error('Choose a province for this muster.');
    const used = province.musteredTurn === s.turn ? (province.musteredCount ?? 0) : 0;
    if (used + types.length > province.level)
      throw Error('This order exceeds the seasonal muster limit (province level).');
    // Check every row before reserving funds. A pact is limited to one per type this season.
    for (const [i, type] of types.entries()) {
      const problem = recruitmentProblem(s, sc, actor, action.provinceId, type);
      if (problem) throw Error(problem);
      const monster = monsterDefinition15(type);
      if (monster && types.indexOf(type) !== i)
        throw Error(`Only one ${monster.name} pact per domain per season.`);
      gold = goldUnits(gold + goldFromLegacyGB(
        sc.units.find((u) => u.id === type)!.cost + (monster?.upkeepGB ?? 0),
      ));
    }
  } else if (action.kind === 'chalice-muster') {
    const holder = characterId ?? rulingRegent(sc, actor, s)?.id;
    if (!holder || !hasStrategicItem15(s, holder, 111))
      throw Error('The acting character must hold the Chalice of the Dead.');
    const problem = specialMusterProblem(s, actor, action.provinceId);
    if (problem) throw Error(problem);
    if (chaliceUsedThisRound(s, actor))
      throw Error('The Chalice raises one Skeleton per domain-action round (CD §036; patch 1.0.0.2 item 15).');
    gold = goldFromLegacyGB(1);
  } else if (action.kind === 'native-muster') {
    if (playerControls(s, sc, actor))
      throw Error('Native special acquisition 62/63 belongs to the original NPC selector.');
    if (action.nativeAction === 63)
      throw Error(
        'Original action 63 (ACTION_MUSTER_CSPD) has no province case in MAPAI.CPP::FindProv; the native executor rerolls without creating Spiders.',
      );
    const problem = specialMusterProblem(s, actor, action.provinceId);
    if (problem) throw Error(problem);
    gold = goldFromLegacyGB(NATIVE_SKELETON_MUSTER_GB);
  } else if (action.kind === 'occupy-own') {
    const p = s.provinces.find((p) => p.id === action.provinceId);
    if (!p || p.owner !== actor) throw Error('Occupy Own applies only to your own sovereign province.');
    if (p.occupiedBy)
      throw Error(
        p.occupiedBy === actor
          ? 'Your troops already occupy this province.'
          : 'A foreign occupation must end before you can occupy your own province.',
      );
    if (p.contested || p.militaryContested) throw Error('Military control is contested.');
    if (foreignTroops(s, actor, p.id)) throw Error('Foreign troops in the province prevent own occupation.');
    if (!fundedUnits15(s, sc, undefined, actor, p.id).length)
      throw Error('Station at least one fully funded military unit in this province.');
    gold = cp.politics.occupationFunding.some(
      (f) => f.realmId === actor && f.provinceId === p.id && f.season === s.turn,
    )
      ? goldUnits(0n)
      : goldFromLegacyGB(1);
  } else if (action.kind === 'release-own') {
    const p = s.provinces.find((p) => p.id === action.provinceId);
    if (!p || p.owner !== actor || p.occupiedBy !== actor)
      throw Error('Only an active own-province occupation can be released.');
  } else if (action.kind === 'pillage') {
    const p = s.provinces.find((p) => p.id === action.provinceId);
    if (!p || p.occupiedBy !== actor)
      throw Error(
        'Pillage requires your own military occupation of this province (Occupy Own in your own lands).',
      );
    if (p.contested || p.militaryContested) throw Error('Military control is contested.');
    if (foreignTroops(s, actor, p.id)) throw Error('Enemy troops prevent pillage.');
    if (!fundedUnits15(s, sc, undefined, actor, p.id).length)
      throw Error('At least one fully funded occupying unit is required.');
    if (p.level <= 0) throw Error('A level-0 province has nothing left to pillage.');
    const season = pillageCollectionSeason15(s);
    if (
      cp.military?.pillages?.some(
        (x) => x.provinceId === p.id && x.collectionSeason === season && x.status !== 'lapsed',
      )
    )
      throw Error('This province already has a pillage staged for its next collection.');
  } else if (action.kind === 'fund') {
    if (!army!.units.length) throw Error('Characters have no military payroll.');
    const season = action.coverage === 'next' ? s.turn + 1 : s.turn;
    if (
      action.coverage === 'next' &&
      (s.domainTurn!.round !== 3 || army!.units.some((u) => militaryDue15(s, sc, actor, u.id) > 0n))
    )
      throw Error(
        'Explicit next-season GB support requires the final action round and a currently funded army.',
      );
    gold = goldUnits(
      army!.units.reduce((n, u) => n + militaryDue15(s, sc, actor, u.id, season), 0n),
    );
    const province = s.provinces.find((p) => p.id === army!.provinceId)!;
    if (
      action.coverage === 'next' &&
      province.occupiedBy === actor &&
      !cp.politics.occupationFunding.some(
        (p) => p.realmId === actor && p.provinceId === province.id && p.season === season,
      )
    ) {
      if (
        !cp.politics.occupationFunding.some(
          (p) => p.realmId === actor && p.provinceId === province.id && p.season === s.turn,
        )
      )
        throw Error('Fund the current occupation before continuing it across the boundary.');
      gold = goldUnits(gold + 120n);
    }
    if (!gold) throw Error('This army’s current-season military upkeep is already covered.');
  } else if (action.kind === 'march' || action.kind === 'withdraw') {
    const dest = s.provinces.find((p) => p.id === action.destination);
    if (!dest) throw Error('Choose a real destination.');
    if (
      !army!.units.length &&
      s.armies.some(
        (a) => a.units.length && a.provinceId === dest.id && fieldOpponents15(s, dest, actor, a.realmId),
      )
    )
      throw Error('Characters cannot initiate a field battle without military units.');
    if (army!.units.some((u) => militaryDue15(s, sc, actor, u.id) > 0n))
      throw Error('Fund this army’s current-season upkeep before marching.');
    if (army!.retreatedTurn === s.turn)
      throw Error('This army must regroup until the next season.');
    const crossing = charterBetween(sc, army!.provinceId, dest.id);
    const retreat = action.kind === 'withdraw' && engagedAttacker15(s, army!.id)?.from === dest.id;
    if (army!.charteredTurn === s.turn && !retreat)
      throw Error('After disembarking, regroup until next season or withdraw to the embarkation port during the encounter.');
    if (crossing) {
      if (!army!.units.length) throw Error('A troop charter requires at least one military unit.');
      const departure = s.provinces.find(p => p.id === army!.provinceId)!;
      if (![departure,dest].every(p => s.ports?.some(port => port.provinceId === p.id && port.kind === 'seaport')))
        throw Error('Both charter endpoints must have seaports.');
      if (!retreat && !allied(s,actor,provinceController(departure)))
        throw Error('Embark at a port under your military control or with allied passage.');
      if (!mayEnter(s,actor,dest))
        throw Error('A landing needs military access or a declaration of war against the controlling domain.');
    }
    const cost = movementCost(s, sc, army!, dest.id);
    if (cost === null)
      throw Error('No passable recovered directed border connects these provinces.');
    if (
      [army!.provinceId, dest.id].some((id) =>
        s.effects.some(
          (e) =>
            e.kind === 'warding' &&
            e.provinceId === id &&
            e.realmId !== actor &&
            e.expiresTurn > s.turn,
        ),
      )
    )
      throw Error('An enemy Ward prevents entry or withdrawal.');
    if (action.kind === 'withdraw') {
      if (
        dest.id === army!.provinceId ||
        !allied(s, actor, provinceController(dest)) ||
        s.armies.some(
          (a) => a.units.length && a.provinceId === dest.id && !allied(s, actor, a.realmId),
        )
      )
        throw Error('Withdraw along a legal border into a safe own or allied province.');
    } else {
      const problem = militaryProblem(s, sc, actor, {
        type: 'MoveArmy',
        armyId: army!.id,
        destination: dest.id,
      });
      if (problem) throw Error(problem);
      if (!mayEnter(s, actor, dest))
        throw Error('Passage rights or a real declaration of war are required.');
      if (
        s.armies.some(
          (a) =>
            a.units.length > 0 &&
            a.provinceId === dest.id &&
            a.realmId !== actor &&
            !allied(s, actor, a.realmId) &&
            !mayInvade(s, actor, a.realmId) &&
            !defendsAlly15(s, dest, actor, a.realmId) &&
            !(dest.owner === actor && dest.occupiedBy === a.realmId) &&
            // The sovereign may always confront a stack that has entered its land to attack.
            !(v2 && dest.owner === actor && pendingAttackersAt15(s, dest.id).some((e) => e.armyId === a.id)),
        )
      )
        throw Error('A neutral foreign army blocks this march; resolve diplomacy first.');
    }
    gold = goldFromLegacyGB(cost);
  } else if (action.kind === 'besiege') {
    if (!army!.units.length) throw Error('A siege requires military units.');
    const fort = s.fortifications?.find((f) => f.id === action.fortId);
    if (
      !fort ||
      fort.level === 0 ||
      fort.provinceId !== army!.provinceId ||
      allied(s, actor, fort.realmId)
    )
      throw Error('Choose a hostile castle or tower in this army’s province.');
    if (provinceController(s.provinces.find((p) => p.id === fort.provinceId)!) !== actor)
      throw Error('Establish military control before besieging this fort.');
    const funded = s.armies
      .filter((a) => a.realmId === actor && a.provinceId === fort.provinceId)
      .flatMap((a) => a.units)
      .filter((u) => militaryDue15(s, sc, actor, u.id) === 0n);
    if (funded.length < fort.level)
      throw Error('Station at least one fully funded unit per hostile fort level.');
    if (
      cp.military?.reports.some(
        (r) =>
          r.kind === 'besiege' &&
          r.season === s.turn &&
          r.entries.some((e) => e.data.fort === fort.id),
      )
    )
      throw Error('This siege is already recorded for the season.');
  } else {
    const cmd =
      action.kind === 'split'
        ? {
            type: 'SplitArmy' as const,
            armyId: army!.id,
            unitIds: action.unitIds,
            characterIds: action.characterIds,
          }
        : action.kind === 'join'
          ? { type: 'JoinArmies' as const, armyId: army!.id, otherArmyId: action.otherArmyId }
          : { type: 'DisbandUnit' as const, armyId: army!.id, unitId: action.unitId };
    const problem = militaryProblem(s, sc, actor, cmd);
    if (problem) throw Error(problem);
    if (other && army!.charteredTurn === s.turn &&
        engagedAttacker15(s, army!.id)?.from !== engagedAttacker15(s, other.id)?.from)
      throw Error('Landing parties can merge only if they share the same withdrawal port.');
  }
  return { gold, funded: dmControls(s, actor) || regencyResources15(s, actor).goldAvailable >= gold };
}
/** Bounded deterministic directed routing. Each edge uses the ordinary paid march checks.
 * Intermediate battles are excluded: an encounter terminates movement at its destination. */
export function militaryRoute15(
  s: State,
  sc: Scenario,
  actor: string,
  armyId: string,
  destination: string,
) {
  const army = strategicArmy(s, armyId);
  if (!army || army.realmId !== actor) throw Error('Choose a stack belonging to this domain.');
  if (destination === army.provinceId) throw Error('Choose a different destination.');
  // A voyage is always purchased on its own. Never insert one into a land
  // itinerary or use Seaward as a shortcut between mainland ports.
  if (charterBetween(sc,army.provinceId,destination)) {
    const quote = militaryActionQuote15(s,sc,actor,{kind:'march',armyId,destination});
    return {path:[destination],gold:quote.gold};
  }
  const costs = new Map<string, bigint>([[army.provinceId, 0n]]);
  const paths = new Map<string, string[]>([[army.provinceId, []]]);
  const pending = new Set([army.provinceId]);
  let directProblem: string | undefined;
  while (pending.size) {
    const from = [...pending].sort((a, b) =>
      costs.get(a)! < costs.get(b)! ? -1 : costs.get(a)! > costs.get(b)! ? 1 : compareIds(a, b),
    )[0]!;
    pending.delete(from);
    if (from === destination) return { path: paths.get(from)!, gold: goldUnits(costs.get(from)!) };
    if (
      from !== army.provinceId &&
      s.armies.some((a) => a.units.length && a.provinceId === from &&
        fieldOpponents15(s, s.provinces.find(p => p.id === from)!, actor, a.realmId))
    )
      continue;
    const projected = { ...army, provinceId: from };
    const shadow = { ...s, armies: [...s.armies.filter((a) => a.id !== armyId), projected] };
    for (const to of sc.provinces.find((p) => p.id === from)?.adjacent ?? []) {
      let quote: ReturnType<typeof militaryActionQuote15>;
      try {
        quote = militaryActionQuote15(shadow, sc, actor, {
          kind: 'march',
          armyId,
          destination: to,
        });
      } catch (error) {
        if (from === army.provinceId && to === destination)
          directProblem = (error as Error).message;
        continue;
      }
      const cost = costs.get(from)! + quote.gold;
      if (costs.has(to) && costs.get(to)! <= cost) continue;
      costs.set(to, cost);
      paths.set(to, [...paths.get(from)!, to]);
      pending.add(to);
    }
  }
  if (directProblem) throw Error(directProblem);
  throw Error(
    'No legal directed route reaches this province. Check terrain, passage, Wards, forces and funding.',
  );
}
function payMilitary(
  f: (id: string, r: RegencyRequest15) => void,
  a: RegencyAuthorization15,
  eventId: string,
  gold: bigint,
) {
  if (gold <= 0n) return;
  const id = `inc5-${eventId}-military`;
  f(id, {
    kind: 'reserve',
    authorization: a,
    reservation: {
      id,
      obligationId: id,
      purpose: 'obligation',
      rp: regencyPoints(0n),
      gold: goldUnits(gold),
      targetRealmId: null,
    },
  });
  f(`${id}-commit`, { kind: 'commit', authorization: a, reservationId: id });
  f(`${id}-pay`, { kind: 'pay', authorization: a, reservationId: id });
}
export function executeMilitary15(
  s: State,
  sc: Scenario,
  a: RegencyAuthorization15,
  action: MilitaryAction15,
  eventId: string,
  f: (id: string, r: RegencyRequest15) => void,
) {
  const quote = militaryActionQuote15(s, sc, a.realmId, action, a.characterId);
  const route =
    action.kind === 'travel'
      ? militaryRoute15(s, sc, a.realmId, action.armyId, action.destination).path
      : undefined;
  if (!quote.funded) throw Error('Available GB do not cover this military order.');
  payMilitary(f, a, eventId, quote.gold);
  const cp = s.courtActions15!.state;
  cp.military ??= { funding: [], reports: [] };
  const v2 = militaryRulesActive15(s);
  const actor = a.realmId,
    army = 'armyId' in action ? materializeStack(s, action.armyId) : undefined;
  const from = army?.provinceId ?? null,
    at = s.log.length;
  const log = (code: string, data: Record<string, string | number | boolean>) =>
    s.log.push({ code, turn: s.turn, realmId: actor, data });
  if (action.kind === 'fund') {
    const season = action.coverage === 'next' ? s.turn + 1 : s.turn;
    for (const u of army!.units) {
      const amount = militaryDue15(s, sc, actor, u.id, season);
      if (amount)
        cp.military.funding.push({
          unitId: u.id,
          realmId: actor,
          season,
          amount,
          reference: eventId,
        });
    }
    const province = s.provinces.find((p) => p.id === army!.provinceId)!;
    if (
      action.coverage === 'next' &&
      province.occupiedBy === actor &&
      !cp.politics!.occupationFunding.some(
        (p) => p.realmId === actor && p.provinceId === province.id && p.season === season,
      )
    )
      cp.politics!.occupationFunding.push({
        provinceId: province.id,
        realmId: actor,
        season,
        reference: eventId,
      });
  }
  if (action.kind === 'muster') for (const type of [action.unitType, ...(action.additionalUnitTypes ?? [])]) {
    const mustered = musterMilitaryUnit(s, sc, actor, action.provinceId, type);
    const monster = monsterDefinition15(type);
    if (monster) {
      const unit = mustered.units.at(-1)!;
      unit.nativeIcon = monster.icon;
      unit.nativeTypeCode = monster.nativeType;
      unit.monsterCompletion = {
        version: 1,
        acquiredSeason: s.turn,
        providerProvinceId: action.provinceId,
      };
      cp.military.funding.push({
        unitId: unit.id,
        realmId: actor,
        season: s.turn,
        amount: goldFromLegacyGB(monster.upkeepGB),
        reference: eventId,
      });
    }
    log('unit.recruited', { province: action.provinceId, unit: type });
  }
  if (action.kind === 'chalice-muster' || action.kind === 'native-muster') {
    const mustered = musterMilitaryUnit(s, sc, actor, action.provinceId, SKELETON_UNIT);
    mustered.units.at(-1)!.acquisition15 = {
      version: 1,
      kind: action.kind === 'chalice-muster' ? 'chalice' : 'native-62',
      season: s.turn,
      reference: eventId,
    };
    log('unit.recruited', {
      province: action.provinceId,
      unit: SKELETON_UNIT,
      acquisition: action.kind === 'chalice-muster' ? 'chalice' : 'native-62',
    });
  }
  if (action.kind === 'occupy-own') {
    const p = s.provinces.find((p) => p.id === action.provinceId)!;
    p.occupiedBy = actor;
    p.occupationSinceTurn = s.turn;
    p.contested = false;
    p.militaryContested = false;
    delete p.occupationInterruptedTurn;
    delete p.investitureReadyTurn;
    if (
      !cp.politics!.occupationFunding.some(
        (x) => x.realmId === actor && x.provinceId === p.id && x.season === s.turn,
      )
    )
      cp.politics!.occupationFunding.push({
        provinceId: p.id,
        realmId: actor,
        season: s.turn,
        reference: eventId,
      });
    log('province.self-occupied', { province: p.id });
  }
  if (action.kind === 'release-own') {
    const p = s.provinces.find((p) => p.id === action.provinceId)!;
    p.occupiedBy = null;
    p.contested = false;
    p.militaryContested = false;
    delete p.occupationSinceTurn;
    delete p.occupationInterruptedTurn;
    delete p.investitureReadyTurn;
    log('occupation.ended', { province: p.id, target: p.owner });
  }
  if (action.kind === 'pillage') {
    cp.military.pillages ??= [];
    cp.military.pillages.push({
      id: eventId,
      provinceId: action.provinceId,
      realmId: actor,
      orderedSeason: s.turn,
      collectionSeason: pillageCollectionSeason15(s),
      status: 'staged',
      units: 0,
      loot: goldUnits(0n),
      levelBefore: null,
    });
    log('province.pillage-staged', { province: action.provinceId });
  }
  if (action.kind === 'split')
    organizeMilitaryArmy(s, {
      type: 'SplitArmy',
      armyId: action.armyId,
      unitIds: action.unitIds,
      characterIds: action.characterIds,
    });
  if (action.kind === 'join') {
    const survivor = organizeMilitaryArmy(s, {
      type: 'JoinArmies',
      armyId: action.armyId,
      otherArmyId: action.otherArmyId,
    });
    retireArrival15(s, action.otherArmyId, survivor);
  }
  if (action.kind === 'disband') {
    organizeMilitaryArmy(s, { type: 'DisbandUnit', armyId: action.armyId, unitId: action.unitId });
    if (!s.armies.includes(army!)) retireArrival15(s, action.armyId);
    log('unit.disbanded', { unit: action.unitId, province: from! });
  }
  if ((action.kind === 'march' || action.kind === 'travel' || action.kind === 'withdraw') &&
      charterBetween(sc,from!,action.destination)) {
    army!.charteredTurn = s.turn;
    log('army.chartered',{province:from!,destination:action.destination});
  }
  if ((action.kind === 'march' || action.kind === 'travel') && v2) {
    // Orders move and pay immediately; a hostile destination only co-locates until the sweep.
    let origin = army!.provinceId;
    for (const destination of route ?? [action.destination]) {
      if (
        arriveMilitary15(s, sc, actor, army!, destination, {
          from: origin,
          reference: eventId,
          origin: 'march',
        }) === 'engaged' ||
        !s.armies.includes(army!)
      )
        break;
      if (destination !== action.destination && cp.spotting?.length) {
        syncStackCharacters(s);
        refreshSpotting15(s, sc);
      }
      origin = destination;
    }
  } else if (action.kind === 'march' || action.kind === 'travel') {
    for (const destination of route ?? [action.destination]) {
      resolveMarch(
        s,
        sc,
        actor,
        army!,
        s.provinces.find((p) => p.id === destination)!,
        autoResolve,
      );
      if (destination !== action.destination && cp.spotting?.length) {
        syncStackCharacters(s);
        refreshSpotting15(s, sc);
      }
    }
    if (s.log.slice(at).some((l) => l.code.startsWith('battle.'))) {
      for (const prep of cp.politics!.preparations)
        if (prep.provinceId === action.destination) prep.interrupted = true;
      for (const suppression of cp.politics!.military)
        if (suppression.provinceId === action.destination) suppression.active = false;
    }
  }
  if (action.kind === 'withdraw') {
    retireArrival15(s, action.armyId);
    army!.provinceId = action.destination;
    army!.moved = true;
    army!.retreatedTurn = s.turn;
    log('army.retreated', { province: from!, destination: action.destination });
  }
  if (action.kind === 'besiege')
    log('fort.siege-started', { province: from!, fort: action.fortId });
  syncStackCharacters(s);
  refreshOccupations(s, sc, true);
  cp.military.reports.push({
    id: eventId,
    realmId: actor,
    season: s.turn,
    kind: action.kind,
    armyId: army?.id ?? null,
    from,
    to:
      'destination' in action
        ? action.destination
        : 'provinceId' in action
          ? action.provinceId
          : from,
    gold: quote.gold,
    entries: s.log.slice(at).map((l) => ({ code: l.code, data: l.data })),
  });
}

/** MONSTERS keep a RealmOrder slot (MAPAI.CPP:4366-4423) but reroll every Court action; only free
 * movement remains. A slot opens only while Chaos has a real field force. */
export function controllerSlot15(s: State, realmId: string) {
  const r = s.realms.find((r) => r.id === realmId);
  return (
    militaryRulesActive15(s) &&
    !!r &&
    !r.eliminated &&
    r.behavior === 'monsters' &&
    s.armies.some((a) => a.realmId === realmId && a.units.length > 0)
  );
}
function controllerMarchedThisRound(s: State, armyId: string) {
  return s.courtActions15!.events.some(
    (e) =>
      e.seasonIndex === s.turn &&
      e.round === s.domainTurn!.round &&
      e.request.kind === 'controller-military' &&
      e.request.action.armyId === armyId,
  );
}
export function controllerMarchQuote15(
  s: State,
  sc: Scenario,
  realmId: string,
  action: { kind: 'march'; armyId: string; destination: string },
) {
  const cp = s.courtActions15?.state;
  const r = s.realms.find((x) => x.id === realmId);
  if (!militaryRulesActive15(s) || !r || r.behavior !== 'monsters' || r.eliminated)
    throw Error('Only the active MONSTERS special controller uses this slot.');
  if (
    !cp?.politics ||
    !cp.commerce ||
    cp.awaitingMaintenance ||
    s.seasonFlow?.phase !== 'actions' ||
    s.domainTurn?.order[s.domainTurn.cursor] !== realmId ||
    cp.orders.some((o) => ['reserved', 'committed'].includes(o.status))
  )
    throw Error('The special controller acts only in its own scheduler slot.');
  const army = s.armies.find((a) => a.id === action.armyId);
  if (!army || army.realmId !== realmId || !army.units.length)
    throw Error('Choose a real field force of the special controller.');
  if (controllerMarchedThisRound(s, army.id))
    throw Error('Each special-controller stack moves at most once per action round.');
  if (engagedAttacker15(s, army.id)) throw Error('This force is already engaged.');
  if (army.retreatedTurn === s.turn) throw Error('This force must regroup until the next season.');
  const dest = s.provinces.find((p) => p.id === action.destination);
  if (!dest) throw Error('Choose a real province.');
  let gold = goldUnits(0n);
  if (dest.id === army.provinceId) {
    if (!marchDefenders(s, sc, realmId, dest, army.id).length)
      throw Error('No co-located field force to engage.');
  } else {
    if (charterBetween(sc, army.provinceId, dest.id))
      throw Error('The special controller cannot charter troop transports.');
    const cost = movementCost(s, sc, army, dest.id);
    if (cost === null) throw Error('No passable recovered directed border connects these provinces.');
    const problem = militaryProblem(s, sc, realmId, {
      type: 'MoveArmy',
      armyId: army.id,
      destination: dest.id,
    });
    if (problem) throw Error(problem);
    if (
      [army.provinceId, dest.id].some((id) =>
        s.effects.some(
          (e) => e.kind === 'warding' && e.provinceId === id && e.realmId !== realmId && e.expiresTurn > s.turn,
        ),
      )
    )
      throw Error('A Ward prevents entry or withdrawal.');
    gold = goldFromLegacyGB(cost);
  }
  if (regencyResources15(s, realmId).goldAvailable < gold)
    throw Error('The special controller cannot pay this march from its own Treasury.');
  return { gold };
}
export function executeController15(
  s: State,
  sc: Scenario,
  eventId: string,
  r: Extract<CourtRequest15, { kind: 'controller-military' }>,
  f: (id: string, r: RegencyRequest15) => void,
) {
  const q = controllerMarchQuote15(s, sc, r.realmId, r.action);
  if (q.gold > 0n)
    f(`inc5-${eventId}-controller`, {
      kind: 'controller-fee',
      realmId: r.realmId,
      reference: `${eventId}-march`,
      gold: q.gold,
    });
  const cp = s.courtActions15!.state;
  cp.military ??= { funding: [], reports: [] };
  const army = s.armies.find((a) => a.id === r.action.armyId)!,
    from = army.provinceId,
    at = s.log.length;
  arriveMilitary15(s, sc, r.realmId, army, r.action.destination, {
    from: r.action.destination === from ? null : from,
    reference: eventId,
    origin: 'controller',
  });
  syncStackCharacters(s);
  refreshOccupations(s, sc, true);
  cp.military.reports.push({
    id: eventId,
    realmId: r.realmId,
    season: s.turn,
    kind: 'controller-march',
    armyId: army.id,
    from,
    to: r.action.destination,
    gold: q.gold,
    entries: s.log.slice(at).map((l) => ({ code: l.code, data: l.data })),
  });
}
/** Bounded deterministic HD intent over the native MONSTERS-executable MOVE entries of
 * profile 23 (UNOCCUP_FOE / ATTACK_FOE / REINFORCE_FOE). No selector RNG, Court action or subsidy. */
export function planSpecialController15(s: State, sc: Scenario): CourtRequest15 {
  const realmId = s.domainTurn!.order[s.domainTurn!.cursor]!;
  const end: CourtRequest15 = { kind: 'controller-end', realmId };
  if (!controllerSlot15(s, realmId)) return end;
  const stacks = s.armies
    .filter((a) => a.realmId === realmId && a.units.length)
    .sort((a, b) => compareIds(a.id, b.id));
  const defs = new Map(sc.provinces.map((p) => [p.id, p]));
  for (const a of stacks) {
    if (controllerMarchedThisRound(s, a.id) || engagedAttacker15(s, a.id) || a.retreatedTurn === s.turn)
      continue;
    const here = s.provinces.find((p) => p.id === a.provinceId)!;
    const candidates: string[] = [];
    // Original sweep: co-located hostile stacks always fight.
    if (marchDefenders(s, sc, realmId, here, a.id).length) candidates.push(here.id);
    else {
      const holding =
        here.occupiedBy === realmId && !stacks.some((o) => o.id !== a.id && o.provinceId === here.id);
      const visited = new Set(s.courtActions15!.state.military?.reports
        .filter(r => r.realmId === realmId && r.armyId === a.id && r.season === s.turn)
        .map(r => r.from));
      const adjacent = [...(defs.get(here.id)?.adjacent ?? [])]
        .filter(id => !visited.has(id))
        .sort((left, right) => {
          const value = (id: string) => {
            const p = s.provinces.find(p => p.id === id)!;
            return p.level - hostileFortLevel(s, p, realmId);
          };
          return value(right) - value(left) || compareIds(left, right);
        });
      for (const id of adjacent) {
        const p = s.provinces.find((p) => p.id === id)!;
        const defenders = marchDefenders(s, sc, realmId, p);
        if (!defenders.length) continue;
        const result = autoResolve.resolve({ attacker: a, defenders, provinceId: id, state: s, scenario: sc });
        if (result.attackPower > result.defensePower * 1.25) candidates.push(id);
      }
      if (!holding)
        for (const id of adjacent) {
          const p = s.provinces.find((p) => p.id === id)!;
          if (
            provinceController(p) !== realmId &&
            !s.armies.some((x) => x.units.length && x.provinceId === id)
          )
            candidates.push(id);
        }
    }
    for (const destination of candidates)
      try {
        const action = { kind: 'march' as const, armyId: a.id, destination };
        controllerMarchQuote15(s, sc, realmId, action);
        return { kind: 'controller-military', realmId, action };
      } catch {
        /* Illegal or unaffordable candidates are skipped; accepted requests fully revalidate. */
      }
  }
  return end;
}
