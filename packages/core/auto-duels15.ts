import type { Army, Scenario, StoredCampaign } from './schema';
import type { BattleResult } from './combat';
import { campaignCharacter, rulingRegent } from './regents';
import { randomInt } from './random';
import { characterEdit } from './character-editor-state';
import type { AutoBattle15, AutoOfficer15 } from './auto-officers15';
import { stackSize } from './army-stacks';
import { bloodWrath15, FEAR_ID, FEAR_USES, fearDC15, fearImmune15, fearSaveBonus15, hasBlood15, savesAgainstFear15 } from './blood-abilities15';

type Fighter = {
  id: string;
  power: number;
  officer?: AutoOfficer15;
  line?: Scenario['realms'][number]['regent']['bloodline'];
  evil?: boolean;
  level?: number;
  fear?: number;
  undead?: boolean;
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

function formation(state: StoredCampaign, scenario: Scenario, armies: readonly Army[], auto?: AutoBattle15) {
  const members: Fighter[] = [];
  const supported = new Set(armies.filter(a => a.units.length).map(a => a.realmId));
  for (const army of armies) {
    auto?.sizes.set(army.id, stackSize(army));
    // HD stores the head and joined members in two ordered lists per stack.
    for (const id of army.characterIds ?? []) {
      const c = state.characters?.find(d => d.id === id);
      if (!c?.regentId || auto?.officers.has(id)) throw Error('Missing or duplicate Auto officer deployment');
      // The Spider's strategic fallback is Wizard 13, but both AVA slots
      // used by Auto are empty. Respect explicit editor classes as elsewhere.
      const person = campaignCharacter(scenario,c.regentId,state);
      const edit = characterEdit(state,c.regentId);
      const classes = c.typeCode === 1056 && !edit ? [] : person?.classes ?? [];
      const alignment=(person?.original?.identity as {alignment?:number}|undefined)?.alignment;
      const caster = classes.slice(0, 2).find(slot =>
        slot.type === 'priest' || slot.type === 'wizard' || (slot.type === 'bard' && slot.level > 1));
      const bonus = !caster ? 0 : caster.type === 'wizard' ? Math.floor(1.5 * caster.level) : caster.level;
      const officer = {
        characterId: c.regentId, ruler: rulingRegent(scenario, army.realmId, state)?.id === c.regentId,
        protected: c.typeCode === 1049 || c.typeCode === 1054,
        withTroops: supported.has(army.realmId), defeated: false,
      };
      auto?.officers.set(id, officer);
      members.push({
        id, power: officerBase(c.typeCode) + bonus,
        line:person?.bloodline, level:Math.max(1,classes.reduce((n,k)=>n+k.level,0)),
        evil:edit ? ['LE','NE','CE'].includes(edit.alignment) : [3,6,9].includes(alignment??0),
        fear:hasBlood15(person?.bloodline,FEAR_ID) ? FEAR_USES : 0,
        officer,
      });
    }
    for (const unit of army.units) {
      const def = scenario.units.find(d => d.id === unit.type);
      if (!def) throw Error('Missing Auto troop card');
      const pc = def.pc;
      const power = pc ? pc.melee + pc.charge + 2 * pc.missile + Math.floor(1.5 * pc.defense) : def.power;
      members.push({ id: unit.id, power, undead:pc?.icon===26, evil:pc?.icon===26 });
    }
  }
  if (!members.length || members.some(m => m.power <= 0)) throw Error('Invalid Auto formation');
  // Pop from the tail. Stable sorting preserves the prior order within each
  // group across all participating stacks, including allies and vassals.
  const rank = (m: Fighter) => !m.officer ? 2 : m.officer.ruler ? 0 : 1;
  if (auto?.version === 6) members.sort((a, b) => rank(a) - rank(b));
  const power = members.reduce((sum, m) => sum + m.power, 0);
  return { members, power, total: power, count: members.length, score: 0 };
}

/** The unboosted side total can inform a march without simulating any duels. */
export function autoPower15(state: StoredCampaign, scenario: Scenario, armies: readonly Army[]) {
  return formation(state, scenario, armies).power;
}

/** BIRTHV10 Auto. Only real battles enter this reducer, never AI estimates
 * or previews. The campaign owns the random stream and the casualty commit. */
export function autoDuels15(
  state: StoredCampaign, scenario: Scenario, attackers: readonly Army[], defenders: readonly Army[],
  stationaryHome: boolean, canWithdraw: (army: Army) => boolean, auto: AutoBattle15,
): BattleResult {
  const attack = formation(state, scenario, attackers, auto);
  const defense = formation(state, scenario, defenders, auto);
  const [home, away] = stationaryHome ? [defense, attack] : [attack, defense];
  const killed = new Set<string>();
  const draw = (n: number) => Math.floor(randomInt(state, 0, 32767) * n / 32768);
  const fresh = (side: typeof attack) => {
    const member = side.members.at(-1)!;
    const base = member.power;
    side.score = base + draw(Math.floor(base / 2)) + bloodWrath15(member.line);
  };
  fresh(home);
  fresh(away);
  const homeExit = canWithdraw((stationaryHome ? defenders : attackers).at(-1)!);
  const awayExit = canWithdraw((stationaryHome ? attackers : defenders).at(-1)!);
  // Auto delegates both sides. One attempt per new opponent, never again
  // on a tie. A failed save halves the current exchange, not army power.
  function challenge(side:typeof attack, opposing:typeof attack) {
    const actor=side.members.at(-1)!, target=opposing.members.at(-1)!;
    if (actor.evil && hasBlood15(target.line,223)) side.score=Math.max(1,side.score-2);
    if (!actor.fear || target.undead || fearImmune15(target.line)) return;
    actor.fear--;
    if (hasBlood15(target.line,225) && randomInt(state,1,100)<=50) return;
    const will=Math.floor((target.level??0)/3)+fearSaveBonus15(target.line);
    if (!savesAgainstFear15(state,fearDC15(actor.level!),will))
      opposing.score=Math.max(1,Math.floor(opposing.score/2));
  }
  function fight() {
    let newOpponent=true;
    for (;;) {
      if (homeExit && home.total * 3 < away.total) return away;
      if (awayExit && away.total * 3 < home.total) return home;
      if (newOpponent) {
        challenge(home,away);
        challenge(away,home);
        newOpponent=false;
      }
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
      if (tail.officer) {
        // Only recorded v5 events draw during the duel and concede on a save.
        if (auto.version === 5) {
          if (tail.officer.protected || (tail.officer.ruler && draw(3) === 0)) return winner;
          tail.officer.outcome = 'duel';
        }
        tail.officer.defeated = true;
      } else killed.add(tail.id);
      loser.members.pop();
      if (!loser.members.length) return winner;
      loser.total -= tail.power;
      winner.score -= Math.floor(loser.score / 2);
      fresh(loser);
      newOpponent=true;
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
