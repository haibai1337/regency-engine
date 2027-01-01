import { z } from 'zod';
import { type TacticalCharacter, validateTacticalCharacter } from './tactical-character-state';
import {
  availableBattleSpells,
  readyBattleItems,
  tacticalMagicProfile,
  tacticalMagicTargetError,
} from './tactical-magic';
import { COMBAT_PROFILES } from './tactical-profiles';
import type { CombatState, CombatUnit } from './tactical-combat';
import { FEAR_ID, FEAR_USES, fearImmune15, hasBlood15 } from './blood-abilities15';

const unitId = z.string().regex(/^[a-zA-Z0-9:/_-]{1,80}$/);
export const magicSchema = z
  .object({
    kind: z.literal('magic'),
    unit: unitId,
    target: unitId,
    magic: z.number().int().positive(),
    itemId: z.string().min(1).max(200).optional(),
  })
  .strict();
type MagicOrder = z.infer<typeof magicSchema>;

export interface BattleCommander {
  character: TacticalCharacter;
  lead: boolean;
  hp: number;
  prepared: number[];
  spent: number[];
  items: ReturnType<typeof readyBattleItems>;
  xp: number;
  deployed: boolean;
  magicReadyAt: number;
  fearUsed?: number;
  effects: string[];
}
export function checkAttachments(
  units: readonly { id: string; side: string; armyId?: string }[],
  attachments: readonly { unit: string; character: TacticalCharacter; prepared: number[] }[],
  campaign = false,
) {
  const identities = new Set<string>(),
    assigned = new Set<string>(),
    relics = new Set<number>();
  const sides = new Map<string, string>();
  for (const { unit, character, prepared } of attachments) {
    const troop = units.find((u) => u.id === unit);
    if (
      !troop ||
      assigned.has(unit) ||
      identities.has(character.id) ||
      !validateTacticalCharacter(character) ||
      character.currentHP <= 0 ||
      character.origin !== attachments[0]!.character.origin
    )
      return false;
    if (!campaign && character.hpAuthority === 'reviewed-opening') return false;
    if (campaign && (character.origin !== 'campaign' || character.armyId !== troop.armyId))
      return false;
    if (character.origin === 'campaign') {
      if (!character.armyId || !character.deploymentId) return false;
      const army = sides.get(troop.side);
      if (!campaign && army && army !== character.armyId) return false;
      if (!campaign && !army && [...sides.values()].includes(character.armyId)) return false;
      sides.set(troop.side, character.armyId);
    }
    assigned.add(unit);
    identities.add(character.id);
    // Acquired artifacts with a unique source identity cannot be shared.
    for (const entry of character.inventory) {
      const native = entry.originalItemId;
      if (native !== null && [107, 108, 122, 123].includes(native)) {
        if (relics.has(native)) return false;
        relics.add(native);
      }
    }
    const available = [...availableBattleSpells(character)];
    for (const spell of prepared) {
      const slot = available.indexOf(spell);
      if (slot < 0) return false;
      available.splice(slot, 1);
    }
  }
  return true;
}

// DOS 1.0.0.3 item 7. Use the higher eligible class award as in BATTLE.CPP.
// These are deltas. Missing original XP is never inferred from level.
const awards = {
  participate: [500, 500, 300, 500],
  field: [1000, 500, 300, 500],
  magic: [50, 200, 50, 200],
  command: [1000, 500, 500, 500],
  outnumbered: [1000, 500, 500, 500],
};
export function battleExperience(c: TacticalCharacter, event: keyof typeof awards) {
  return Math.max(
    0,
    ...c.classes.slice(0, 2).map((name) => {
      const col = ['fighter', 'paladin', 'ranger'].includes(name)
        ? 0
        : name === 'priest'
          ? 1
          : ['thief', 'bard'].includes(name)
            ? 2
            : name === 'wizard'
              ? 3
              : -1;
      return awards[event][col] ?? 0;
    }),
  );
}
export function createCommander(
  character: TacticalCharacter,
  prepared: number[],
  lead: boolean,
  readyAt: number,
): BattleCommander {
  return {
    character,
    lead,
    hp: character.currentHP,
    prepared: [...prepared],
    spent: [],
    items: readyBattleItems(character).map((i) => ({ ...i })),
    xp: battleExperience(character, 'participate'),
    deployed: false,
    magicReadyAt: readyAt,
    effects: [],
  };
}
export function enterField(c: BattleCommander) {
  if (!c.deployed) c.xp += battleExperience(c.character, 'field');
  c.deployed = true;
}
export function copyCommander(c: BattleCommander): BattleCommander {
  return {
    ...c,
    prepared: [...c.prepared],
    spent: [...c.spent],
    items: c.items.map((i) => ({ ...i })),
    effects: [...c.effects],
  };
}

// CD §§036,074,234. A bearer in reserves participates. A defeated bodyguard no
// longer projects leadership, including when a regent is awaiting retreat.
export function refreshLeadership(s: CombatState) {
  if (s.encounter.version < 6) return;
  for (const side of ['home', 'away'] as const) {
    const troops = s.units.filter((u) => u.side === side);
    const abilities = new Set<string>(),
      relics = new Set<number>();
    for (const u of troops) {
      const c = u.commander;
      if (!c) continue;
      c.effects = [];
      if (c.hp <= 0 || u.disposition === 'destroyed') continue;
      for (const ability of c.character.bloodline.abilities) abilities.add(ability);
      for (const i of c.character.inventory)
        if (i.originalItemId !== null) relics.add(i.originalItemId);
    }
    for (const u of troops) {
      const c = u.commander;
      const sword =
        !!c &&
        c.hp > 0 &&
        u.disposition !== 'destroyed' &&
        c.character.inventory.some((i) => i.originalItemId === 122);
      const wise = abilities.has('blood-battlewise'),
        courage = abilities.has('blood-courage');
      const banner = relics.has(108) && u.strategicIcon <= 14;
      const bonus = Number(wise) + Number(relics.has(123));
      u.leadership = {
        attack: bonus,
        defense: Number(wise) + Number(sword),
        melee: Number(sword),
        noRout: banner,
      };
      u.morale = Math.min(
        3,
        COMBAT_PROFILES[u.strategicIcon]!.morale +
          Number(courage) +
          Number(sword) +
          Number(relics.has(107)),
      );
      if (c && u.disposition !== 'destroyed') {
        if (wise) c.effects.push('Battlewise +1 attack and defense');
        if (courage) c.effects.push('Courage +1 morale');
        if (relics.has(107)) c.effects.push('Amulet of Inspiration +1 morale');
        if (banner) c.effects.push('Banner of Roele prevents rout');
        if (relics.has(123)) c.effects.push('Scepter of Cuiraecen +1 attack');
        if (sword) c.effects.push('Sword of Roele +1 melee, defense and morale');
      }
    }
  }
}
export function leadershipRatings(a: CombatUnit, d: CombatUnit, kind: 'melee' | 'shoot') {
  return {
    attack: (a.leadership?.attack ?? 0) + (kind === 'melee' ? (a.leadership?.melee ?? 0) : 0),
    defense: d.leadership?.defense ?? 0,
  };
}

export function battleFearLeft(c:BattleCommander) {
  return c.hp>0 && hasBlood15(c.character.bloodline,FEAR_ID) ? FEAR_USES-(c.fearUsed??0) : 0;
}
export function battleActions(c:BattleCommander) {
  return [
    ...Array.from(new Set(c.prepared), (magic) => ({ magic })),
    ...c.items.filter((i) => (i.charges ?? 0) > 0)
      .map((i) => ({ magic: i.nativeId, itemId: i.instanceId })),
    ...(battleFearLeft(c)>0 ? [{magic:FEAR_ID}] : []),
  ];
}
export function magicError(s: CombatState, u: CombatUnit, target: CombatUnit, order: MagicOrder) {
  const c = u.commander;
  if (s.encounter.version < 6 || !c || c.hp <= 0) return 'Select a living officer.';
  if (c.magicReadyAt > s.tick) return 'Battle magic is not ready.';
  const profile = tacticalMagicProfile(order.magic);
  if (!profile) return 'No battlefield effect for this resource.';
  if (profile.type === 'blood') {
    if (order.itemId!==undefined || !battleFearLeft(c)) return 'No use of Fear available.';
    if (fearImmune15(target.commander?.character.bloodline)) return 'Courage prevents Fear.';
    if ((target.disabledUntil??0)>s.tick) return 'The target is already unable to attack.';
  } else if (order.itemId !== undefined) {
    const item = c.items.find((i) => i.instanceId === order.itemId && i.nativeId === order.magic);
    if (profile.type !== 'item' || !item || item.charges === null || item.charges <= 0)
      return 'No available charge on that item.';
  } else if (profile.type !== 'spell' || !c.prepared.includes(order.magic))
    return 'No remaining preparation of this battle spell.';
  return tacticalMagicTargetError(order.magic, target.strategicIcon);
}
export function chooseMagic(
  u: CombatUnit,
  enemies: CombatUnit[],
  legal: (order: MagicOrder) => boolean,
) {
  const c = u.commander;
  if (!c) return;
  // Respect prepared priority. Never knowingly hit a friendly engagement.
  const attacks = battleActions(c);
  for (const entry of attacks)
    for (const d of enemies) {
      if (d.engaged) continue;
      const cmd: MagicOrder = { kind: 'magic', unit: u.id, target: d.id, ...entry };
      if (legal(cmd)) return cmd;
    }
}

// The CD specifies survival with a remaining guard. With none, non-regents
// are removed. A regent can escape. Only overflow from the final actual hit
// reaches a regent's recorded HP (HD), never a synthetic field cleanup.
export function officerCasualty(c: BattleCommander, overflow: number) {
  c.hp = c.character.role === 'regent' ? Math.max(0, c.hp - Math.max(0, overflow)) : 0;
}

export function characterOutcome(u: CombatUnit) {
  const c = u.commander!,
    ch = c.character;
  return {
    id: ch.id,
    name: ch.name,
    role: ch.role,
    lead: c.lead,
    unit: u.id,
    sourceUnitId: u.sourceUnitId,
    side: u.side,
    armyId: ch.armyId,
    deploymentId: ch.deploymentId,
    origin: ch.origin,
    fingerprint: ch.fingerprint,
    initialHP: ch.currentHP,
    hp: c.hp,
    injury: ch.currentHP - c.hp,
    dead: c.hp === 0,
    requiresEscape: c.hp > 0 && u.disposition === 'destroyed',
    xp: c.xp,
    originalXP: ch.originalXP,
    priorEarnedXP: ch.earnedXP,
    prepared: [...c.prepared],
    spent: [...c.spent],
    items: c.items.map((item) => ({ ...item })),
  };
}
