import type { Army, StoredCampaign, Scenario } from './schema';
import { armyPower } from './selectors';
import { RULESETS } from './rules';
import { fortLevel } from './domains';
import { hostileFortLevel } from './warfare';
import { PC_UNITS, usesPCStrategy } from './military';
import { completedMonster15, monsterTerrainBonus15 } from './monster-units15';
export interface BattleRequest {
  attacker: Army;
  defenders: Army[];
  provinceId: string;
  state: StoredCampaign;
  scenario: Scenario;
  officers?: boolean;
}
export interface BattleResult {
  /** Tactical projection or Auto duels. Every participating unit must occur once. */
  perUnit?: { id: string; strength: number }[];
  attackerWins: boolean;
  attackerLoss: number;
  defenderLoss: number;
  attackPower: number;
  defensePower: number;
}
export interface BattleResolver {
  resolve(request: BattleRequest): BattleResult;
}
export function editedCharacterBattlePower(state:StoredCampaign,army:Army) {
  return (army.characterIds??[]).reduce((power,deploymentId)=>{
    const id=state.characters?.find((c)=>c.id===deploymentId)?.regentId;
    const edit=[...(state.characterEditor?.revisions??[])].reverse().find((r)=>r.characterId===id);
    return power+(edit?.combatPowerDelta??0);
  },0);
}
/** CD §074: an independent commander brings a personal guard. Use its existing
 * card rating only for an otherwise empty stack. No unit, payroll or occupation
 * is created, and an officer already travelling with troops adds no second guard. */
function personalGuardPower(state: StoredCampaign, army: Army) {
  if (army.units.length) return 0;
  return (army.characterIds ?? []).reduce((total, id) => {
    const officer = state.characters?.find(c => c.id === id);
    if (!officer?.regentId) return total;
    // Gorgon, Spider King, Rhuobhe and the usual Elite Infantry guard.
    const icon = officer.typeCode === 1049 ? 26 : officer.typeCode === 1056 ? 27 :
      officer.typeCode === 1054 ? 17 : 2;
    return total + PC_UNITS.find(unit => unit.pc?.icon === icon)!.power;
  }, 0);
}
/** Explicit HD projection of native battle-card attributes; no claim of retail auto-battle parity. */
export function strategicBattlePower(
  army: Army,
  enemies: Army[],
  scenario: Scenario,
  terrain: string,
) {
  const opposition = enemies
    .flatMap((a) => a.units)
    .map((u) => scenario.units.find((d) => d.id === u.type));
  const mounted =
    opposition.filter((u) => u?.mobility === 'mounted').length / Math.max(1, opposition.length);
  const pikes =
    opposition.filter(
      (u) => u?.pc?.bonus === 'pikemen' || u?.name.toLowerCase().includes('irregular'),
    ).length / Math.max(1, opposition.length);
  return army.units.reduce((n, u) => {
    const d = scenario.units.find((d) => d.id === u.type),
      pc = d?.pc;
    if (!pc) return n + (((d?.power ?? 0) + (u.blessed ? 1 : 0)) * u.strength) / 100;
    let bonus =
      pc.bonus.includes('vs-cavalry') || pc.bonus === 'pikemen'
        ? mounted
        : pc.bonus.includes('pikes-irreg')
          ? pikes
          : 0;
    // Terrain immunity preserves native scouts/elf/spider identities in the compatibility resolver.
    if (completedMonster15(u)) bonus += monsterTerrainBonus15(u.type, terrain);
    else if (pc.bonus === 'ignore-terrain' && terrain !== 'plains' && terrain !== 'coast') bonus++;
    return n + ((d!.power + (u.blessed ? 1 : 0) + bonus) * u.strength) / 100;
  }, 0);
}
// Tactical adapter must return these authoritative casualties; it never owns campaign state.
export const autoResolve: BattleResolver = {
  resolve({ attacker, defenders, provinceId, state, scenario, officers }) {
    const province = state.provinces.find((p) => p.id === provinceId);
    const terrain = scenario.provinces.find((p) => p.id === provinceId)?.terrain ?? 'plains';
    const ward = state.effects.some(
      (e) => !e.kind && e.provinceId === provinceId && e.realmId === province?.owner,
    )
      ? RULESETS[state.ruleset].wardPower
      : 0;
    const pc = usesPCStrategy(scenario);
    const power = (army: Army, enemies: Army[]) => Math.max(0,
      (pc ? strategicBattlePower(army, enemies, scenario, terrain) : armyPower(army, scenario)) +
      editedCharacterBattlePower(state, army) + (officers ? personalGuardPower(state, army) : 0));
    const attackPower = power(attacker, defenders);
    const defensePower =
      defenders.reduce((n, a) => n + power(a, [attacker]), 0) +
      (province
        ? scenario.policy?.conquest === 'occupation'
          ? attacker.units.length < hostileFortLevel(state, province, attacker.realmId)
            ? hostileFortLevel(state, province, attacker.realmId)
            : 0
          : fortLevel(state, province)
        : 0) *
        3 +
      (pc ? 0 : (province?.level ?? 0)) +
      (RULESETS[state.ruleset].terrainDefense[terrain] ?? 0) +
      ward;
    const attackerWins = attackPower > defensePower;
    return {
      attackerWins,
      attackPower,
      defensePower,
      attackerLoss: attackerWins
        ? Math.min(70, Math.floor((defensePower / Math.max(1, attackPower)) * 65))
        : scenario.policy?.conquest === 'occupation'
          ? 75
          : 100,
      defenderLoss: attackerWins
        ? scenario.policy?.conquest === 'occupation'
          ? 75
          : 100
        : Math.min(70, Math.floor((attackPower / Math.max(1, defensePower)) * 65)),
    };
  },
};
// The built-in strength calculation is synchronous and read-only. In particular
// it never needs a copy of the complete Court and Regency journals. Keep custom
// resolvers isolated even if the public autoResolve method was replaced.
const builtInResolution = autoResolve.resolve;
export function resolveBattle(battle: BattleResolver, request: BattleRequest) {
  if (battle === autoResolve && battle.resolve === builtInResolution)
    return builtInResolution(request);
  return battle.resolve({
    ...request,
    attacker: structuredClone(request.attacker),
    defenders: structuredClone(request.defenders),
    state: structuredClone(request.state),
  });
}
