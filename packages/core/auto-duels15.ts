import type { Army, Scenario, StoredCampaign } from './schema';
import type { BattleResult } from './combat';
import { campaignCharacter, rulingRegent } from './regents';
import { randomInt } from './random';
import { characterEdit } from './character-editor-state';

type Fighter = {
  id: string;
  power: number;
  officer?: 'protected' | 'regent' | 'lieutenant';
};

// RLMSTART character rows, indexed here by AVA rather than a stale troop icon.
// These values already include the officer's six points. See original/MILITARY.
function officerBase(avatar: number) {
  if (avatar === 1049) return 35;
  if (avatar === 1054 || avatar === 1056) return 39;
  if ([1029, 1015, 1055, 1026, 1004, 1025, 1016, 1027].includes(avatar)) return 21;
  if ([1017, 1050, 1048, 1018, 1084, 1077].includes(avatar)) return 22;
  return 16;
}

function formation(state: StoredCampaign, scenario: Scenario, armies: readonly Army[]) {
  const members: Fighter[] = [];
  for (const army of armies) {
    // HD stores the head and joined members in two ordered lists per stack.
    for (const id of army.characterIds ?? []) {
      const c = state.characters?.find(d => d.id === id);
      if (!c?.regentId) throw Error('Missing Auto officer deployment');
      // The Spider's strategic fallback is Wizard 13, but both AVA slots
      // used by Auto are empty. Respect explicit editor classes as elsewhere.
      const classes = c.typeCode === 1056 && !characterEdit(state, c.regentId)
        ? [] : campaignCharacter(scenario, c.regentId, state)?.classes ?? [];
      const caster = classes.slice(0, 2).find(slot =>
        slot.type === 'priest' || slot.type === 'wizard' || (slot.type === 'bard' && slot.level > 1));
      const bonus = !caster ? 0 : caster.type === 'wizard' ? Math.floor(1.5 * caster.level) : caster.level;
      members.push({
        id, power: officerBase(c.typeCode) + bonus,
        officer: c.typeCode === 1049 || c.typeCode === 1054 ? 'protected'
          : rulingRegent(scenario, army.realmId, state)?.id === c.regentId ? 'regent' : 'lieutenant',
      });
    }
    for (const unit of army.units) {
      const def = scenario.units.find(d => d.id === unit.type);
      if (!def) throw Error('Missing Auto troop card');
      const pc = def.pc;
      const power = pc ? pc.melee + pc.charge + 2 * pc.missile + Math.floor(1.5 * pc.defense) : def.power;
      members.push({ id: unit.id, power });
    }
  }
  if (!members.length || members.some(m => m.power <= 0)) throw Error('Invalid Auto formation');
  const power = members.reduce((sum, m) => sum + m.power, 0);
  return { members, power, total: power, count: members.length, score: 0 };
}

/** BIRTHV10 Auto. Only real battles enter this reducer, never AI estimates
 * or previews. The campaign owns the random stream and the casualty commit. */
export function autoDuels15(
  state: StoredCampaign, scenario: Scenario, attackers: readonly Army[], defenders: readonly Army[],
  stationaryHome: boolean, canWithdraw: (army: Army) => boolean, fallen: Set<string>,
): BattleResult {
  const attack = formation(state, scenario, attackers);
  const defense = formation(state, scenario, defenders);
  const [home, away] = stationaryHome ? [defense, attack] : [attack, defense];
  const killed = new Set<string>();
  const draw = (n: number) => Math.floor(randomInt(state, 0, 32767) * n / 32768);
  const fresh = (side: typeof attack) => {
    const base = side.members.at(-1)!.power;
    side.score = base + draw(Math.floor(base / 2));
  };
  fresh(home);
  fresh(away);
  const homeExit = canWithdraw((stationaryHome ? defenders : attackers).at(-1)!);
  const awayExit = canWithdraw((stationaryHome ? attackers : defenders).at(-1)!);
  function fight() {
    for (;;) {
      if (homeExit && home.total * 3 < away.total) return away;
      if (awayExit && away.total * 3 < home.total) return home;
      if (home.score === away.score) {
        home.score = Math.floor(home.score / (1 + Math.floor(away.total / home.total)));
        away.score = Math.floor(away.score / (1 + Math.floor(home.total / away.total)));
        if (home.score === away.score) {
          home.score = 1;
          away.score = 0;
        }
        continue;
      }
      const [winner, loser] = home.score > away.score ? [home, away] : [away, home];
      const tail = loser.members.at(-1)!;
      if (tail.officer === 'protected' || (tail.officer === 'regent' && draw(3) === 0)) return winner;
      (tail.officer ? fallen : killed).add(tail.id);
      loser.members.pop();
      if (!loser.members.length) return winner;
      loser.total -= tail.power;
      winner.score -= Math.floor(loser.score / 2);
      fresh(loser);
    }
  }
  const victor = fight();
  const loss = (side: typeof attack) => Math.round(100 * (side.count - side.members.length) / side.count);
  return {
    attackerWins: victor === attack, attackPower: attack.power, defensePower: defense.power,
    attackerLoss: loss(attack), defenderLoss: loss(defense),
    perUnit: [...attackers, ...defenders].flatMap(a => a.units.map(u =>
      ({ id: u.id, strength: killed.has(u.id) ? 0 : u.strength }))),
  };
}
