import { spellSlots35 } from './character-rules35';
import type { TacticalCharacter } from './tactical-character-state';
import { COMBAT_PROFILES } from './tactical-profiles';
import { FEAR_ID } from './blood-abilities15';

type BattleResult = 'R' | 'D' | 'N';
type Element = 'fire' | 'cold' | 'magic';
type School = 'wizard' | 'priest';
export interface TacticalMagicProfile {
  readonly id: number;
  readonly name: string;
  readonly type: 'spell' | 'item' | 'blood';
  readonly school: School | null;
  readonly level: number;
  readonly result: BattleResult;
  readonly element: Element;
  readonly damage: number;
  readonly delayRounds: number;
  readonly undeadOnly: boolean;
}

// WINBR 0x15F256 establishes the preparation order. Use the battle-specific
// outcomes, never Adventure damage dice, saving throws, blast radii or durations.
function spell(
  id: number,
  name: string,
  level: number,
  result: BattleResult,
  element: Element = 'magic',
): TacticalMagicProfile {
  return Object.freeze({
    id,
    name,
    type: 'spell',
    school: id >= 170 ? 'priest' : 'wizard',
    level,
    result,
    element,
    damage: result === 'D' ? 10 : result === 'R' ? 6 : 0,
    delayRounds: result === 'N' ? 5 : 0,
    undeadOnly: id === 175,
  });
}

const spells = [
  spell(190, 'Holy Word', 7, 'D'),
  spell(189, 'Fire Storm', 7, 'D', 'fire'),
  spell(167, 'Meteor Swarm', 9, 'D', 'fire'),
  spell(168, 'Power Word Kill', 9, 'D'),
  spell(163, 'Improved Fireball', 7, 'D', 'fire'),
  spell(160, 'Death Spell', 6, 'D'),
  spell(159, 'Chain Lightning', 6, 'D'),
  spell(157, 'Disintegrate', 5, 'D'),
  spell(175, 'Turn Undead', 1, 'D'),
  spell(186, 'Flame Strike', 5, 'R', 'fire'),
  spell(156, 'Cone of Cold', 5, 'R', 'cold'),
  spell(153, 'Ice Storm', 4, 'R', 'cold'),
  spell(147, 'Fireball', 3, 'R', 'fire'),
  spell(151, 'Lightning Bolt', 3, 'R'),
  spell(145, 'Poison Arrow', 2, 'R'),
  spell(137, 'Magic Missile', 1, 'R'),
  spell(164, 'Power Word Stun', 7, 'N'),
  spell(165, 'Power Word Blind', 8, 'N'),
  spell(169, 'Time Stop', 9, 'N'),
];

function charged(ids: number[], name: string, element: Element, restricted = true) {
  return ids.map((id): TacticalMagicProfile =>
    Object.freeze({
      id,
      name,
      type: 'item',
      school: restricted ? 'wizard' : null,
      level: 0,
      result: 'R',
      damage: 6,
      element,
      delayRounds: 0,
      undeadOnly: false,
    }),
  );
}
const fear: TacticalMagicProfile = Object.freeze({
  id: FEAR_ID, name:'Fear', type:'blood', school:null, level:0,
  result:'N', damage:0, delayRounds:2, undeadOnly:false, element:'magic',
});
const profiles = new Map(
  [
    fear,
    ...spells,
    ...charged([91, 248, 249], 'Wand of Fire', 'fire'),
    ...charged([92, 250, 251], 'Wand of Frost', 'cold'),
    ...charged([94, 254, 255], 'Wand of Lightning', 'magic'),
    ...charged([50, 239, 240, 241, 242, 243, 244, 245], 'Necklace of Missiles', 'fire', false),
  ].map((p) => [p.id, p]),
);

export function tacticalMagicProfile(nativeId: number) {
  return profiles.get(nativeId);
}

type BattleCaster = Pick<
  TacticalCharacter,
  | 'currentHP'
  | 'abilities'
  | 'bloodline'
  | 'inventory'
  | 'spellbook'
  | 'knownSpells'
  | 'wizardLevel'
  | 'priestLevel'
  | 'bardLevel'
  | 'rangerLevel'
  | 'paladinLevel'
  | 'innateCasterLevel'
>;

function worn(character: BattleCaster, nativeId: number) {
  return character.inventory.some((i) => i.originalItemId === nativeId && !!i.slot);
}

const spellKey = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[-_ ]+/g, ' ');
const spellIds = new Map(spells.map((p) => [spellKey(p.name), p.id]));
spellIds.set("morelf's poison arrow", 145);

/**
 * CD §060 re-memorizes only spells the participant knows. Each returned entry
 * is one use. The six native hotboxes are shortcuts, not six total casts.
 * The HD character ledger supplies slot counts and required ability scores.
 */
export function availableBattleSpells(character: BattleCaster): number[] {
  if (character.currentHP <= 0) return [];
  const { intelligence, wisdom, charisma } = character.abilities;
  const slots = (classId: string, level: number, score: number) =>
    spellSlots35(classId, level, score).map((s) => Math.min(20, s.total));
  const wizard = slots('wizard', character.wizardLevel, intelligence);
  const bard = slots('bard', character.bardLevel, charisma);
  const cleric = slots('cleric', character.priestLevel, wisdom);
  const ranger = slots('ranger', character.rangerLevel >= 8 ? character.rangerLevel : 0, wisdom);
  const paladin = slots(
    'paladin',
    character.paladinLevel >= 9 ? character.paladinLevel : 0,
    wisdom,
  );
  const multiply = worn(character, 117) ? 2 : 1;
  // The Spider's native entitlement specifies an effective casting level and
  // individual IDs. Only the overlapping battlefield entries get base slots.
  const innate = spellSlots35('wizard', character.innateCasterLevel ?? 0, intelligence);
  const inventory = new Set(character.inventory.map((i) => i.originalItemId));
  const known = [...character.spellbook, ...character.knownSpells].map((s) => ({
    ...s,
    nativeId: spellIds.get(spellKey(s.id)),
  }));
  const choices: { id: number; pool: string; count: number }[] = [];
  for (const p of spells) {
    const records = known.filter(
      (s) => s.nativeId === p.id && (s.level === p.level || (p.id === 157 && s.level === 6)),
    );
    // Disintegrate is fifth level on CD and sixth in the 1.5 spellbook.
    const level = p.id === 157 && records.some((s) => s.level === 6) ? 6 : p.level;
    const pool = p.school + '/' + level;
    const has = (classId: string) =>
      inventory.has(p.id) || records.some((s) => s.classId === classId);
    // Highest qualifying class per school and level, never the sum. Bards
    // have lesser arcane magic, so none of these offensive spells above 2nd.
    const count =
      p.school === 'wizard'
        ? Math.max(
            has('wizard') ? (wizard[level] ?? 0) * multiply : 0,
            has('bard') && level <= 2 ? (bard[level] ?? 0) * multiply : 0,
            records.some((s) => s.classId === 'innate') ? (innate[level]?.base ?? 0) : 0,
          )
        : Math.max(
            has('cleric') || has('priest') ? (cleric[level] ?? 0) : 0,
            has('ranger') ? (ranger[level] ?? 0) : 0,
            has('paladin') ? (paladin[level] ?? 0) : 0,
          );
    if (count > 0) choices.push({ id: p.id, pool, count: Math.min(20, count) });
  }
  // §060 promises automatic preparation of known battle spells. Reserve one
  // use of each where possible before repeating the highest priority spell.
  const spent = new Map<string, number>();
  const prepared: number[] = [];
  for (const limit of [1, 20]) {
    for (const { id, pool, count } of choices) {
      const used = spent.get(pool) ?? 0;
      const copies = Math.max(0, Math.min(limit, count - used));
      for (let i = 0; i < copies; i++) prepared.push(id);
      spent.set(pool, used + copies);
    }
  }
  return prepared;
}

export function readyBattleItems(character: BattleCaster) {
  const ready: { nativeId: number; instanceId: string; charges: number }[] = [];
  if (character.currentHP <= 0) return ready;
  for (const { id, originalItemId, charges } of character.inventory) {
    // Catalogue capacities and item artwork never replenish a live copy.
    if (originalItemId === null || charges === null || charges <= 0) continue;
    const p = profiles.get(originalItemId);
    if (p?.type !== 'item') continue;
    if (p.school && character.wizardLevel < 1 && character.bardLevel < 1) continue;
    ready.push({ nativeId: p.id, instanceId: id, charges });
  }
  return ready;
}

export interface TacticalMagicDefense {
  magicResistance: number;
  fireImmune: boolean;
}

export function tacticalMagicDefense(character?: BattleCaster): TacticalMagicDefense {
  if (!character || character.currentHP <= 0) return { magicResistance: 0, fireImmune: false };
  const blood = character.bloodline.abilities.includes('blood-resistance') ? 50 : 0;
  const ring = worn(character, 80) ? 75 : worn(character, 79) ? 50 : worn(character, 78) ? 25 : 0;
  return { magicResistance: Math.min(100, blood + ring), fireImmune: worn(character, 71) };
}

/** Spatial, side, readiness and possession checks belong to the common order validator. */
export function tacticalMagicTargetError(nativeId: number, targetIcon: number): string | null {
  const p = profiles.get(nativeId);
  if (!p) return 'No battlefield effect for this spell or item.';
  if (!COMBAT_PROFILES[targetIcon]) return 'Missing military target.';
  if (nativeId === FEAR_ID && targetIcon === 26) return 'Undead are immune to Fear.';
  if (p.undeadOnly && targetIcon !== 26) return 'Turn Undead requires a skeleton unit.';
  return null;
}

/** No mutation. The combat runner supplies its serialized RNG, consumes the
 * resource and applies the result, including any unit-specific rout immunity. */
export function resolveTacticalMagic(
  nativeId: number,
  targetIcon: number,
  defense: TacticalMagicDefense,
  draw: (maxInclusive: number) => number,
) {
  const p = profiles.get(nativeId);
  if (!p) throw Error('Unsupported battlefield magic');
  const resisted =
    !!tacticalMagicTargetError(nativeId, targetIcon) ||
    (p.element === 'fire' && defense.fireImmune) ||
    defense.magicResistance >= 100 ||
    (defense.magicResistance > 0 && draw(99) < defense.magicResistance);
  return {
    result: resisted ? ('N' as const) : p.result,
    damage: resisted ? 0 : p.damage,
    delayRounds: resisted ? 0 : p.delayRounds,
    resisted,
  };
}
