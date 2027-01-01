import type { CharacterEditValues } from './character-editor-state';
import { BLOOD_ABILITY_IDS } from './realm-spells';
import { randomInt } from './random';

type Line = { abilities: readonly string[]; derivation: string };
type Attribute = keyof CharacterEditValues['abilities'];
export const bloodIds15 = (line: Line) =>
  [...new Set(line.abilities)].flatMap((key) => {
    const index = BLOOD_ABILITY_IDS.indexOf(key);
    return index < 0 ? [] : [210 + index];
  });
export const hasBlood15 = (line: Line | undefined, id: number) =>
  !!line?.abilities.includes(BLOOD_ABILITY_IDS[id - 210]!);
export const bloodSense15 = (line: Line) =>
  !hasBlood15(line, 217)
    ? undefined
    : ['Azrai', 'Brenna', 'Vorynn'].includes(line.derivation)
      ? line.derivation
      : 'Anduiras';
export const bloodWrath15 = (line?: Line) => (hasBlood15(line, 212) ? 3 : 0);
/** Map edges bordering explored sectors only. Never change collision or lock state. */
export function adventureEdge15(flags: number, both: boolean, reveal: boolean) {
  if (both) return 'normal';
  if (flags & 0x80 && !reveal) return 'hidden';
  return flags & (reveal ? 0xa0 : 0x20) ? (reveal ? 'revealed' : 'wall') : 'normal';
}
export const FEAR_ID = 218;
export const FEAR_USES = 3;
export const fearSaveBonus15 = (line?: Line) =>
  (hasBlood15(line, FEAR_ID) ? 2 : 0) + (hasBlood15(line, 223) ? 2 : 0);
export const fearImmune15 = (line?: Line) => hasBlood15(line, 211);
export const fearDC15 = (level: number) => 10 + Math.floor(level / 2);
export function savesAgainstFear15(state: { rng: number }, dc: number, bonus: number) {
  const face = randomInt(state, 1, 20);
  return face === 20 || (face !== 1 && face + bonus >= dc);
}

const targets: Record<string, Attribute[]> = {
  Anduiras: ['charisma', 'strength'],
  Reynir: ['constitution'],
  Basaia: ['intelligence'],
  Vorynn: ['wisdom'],
  Brenna: ['dexterity'],
  Azrai: ['charisma', 'intelligence'],
  Masela: ['charisma'],
};
function attributes(derivation: string): Attribute[] {
  return Object.hasOwn(targets, derivation) ? targets[derivation]! : ['charisma'];
}

// Sierra's finished scores already include 213. Apply only transitions in the editor.
// A stable roll per campaign/person/derivation prevents rerolling by removing a power.
export function editHeightened15(
  seed: number,
  id: string,
  native: Line,
  before: CharacterEditValues,
  next: CharacterEditValues,
) {
  const was = hasBlood15(before.bloodline, 213),
    now = hasBlood15(next.bloodline, 213);
  const old = before.bloodline.derivation,
    current = next.bloodline.derivation;
  delete next.heightened;
  if (was && now && old === current) {
    if (before.heightened) next.heightened = { ...before.heightened };
    return;
  }
  function roll(derivation: string) {
    const stream = { rng: seed };
    for (const c of id + '/' + derivation)
      stream.rng = Math.imul(stream.rng ^ c.charCodeAt(0), 16777619) >>> 0;
    const options = attributes(derivation);
    const key = options[randomInt(stream, 0, options.length - 1)]!;
    const embedded = hasBlood15(native, 213) && native.derivation === derivation;
    return { key, amount: embedded || next.abilities[key] >= 14 ? 1 : randomInt(stream, 1, 6) };
  }
  if (was) {
    const { key, amount } = before.heightened ?? roll(old);
    next.abilities[key] = Math.max(0, next.abilities[key] - amount);
  }
  if (now) {
    const gain = (next.heightened = roll(current));
    next.abilities[gain.key] += gain.amount;
  }
}

export function adventureBloodLimit15(line: Line, id: number) {
  if (!hasBlood15(line, id)) return 0;
  if (id === FEAR_ID) return FEAR_USES;
  if (id === 217 && bloodSense15(line) === 'Anduiras') return 3;
  if (id === 226) return 1;
  if (id >= 219 && id <= 221 && !bloodIds15(line).some((n) => n > id && n <= 221)) return id - 218;
  return 0;
}

const names = [
  'Battlewise',
  'Courage',
  'Divine Wrath',
  'Heightened Ability',
  'Bloodmark',
  'Detect Illusion',
  'Divine Aura',
  'Enhanced Sense',
  'Fear',
  'Healing Minor',
  'Healing Major',
  'Healing Great',
  'Iron Will',
  'Protection From Evil',
  'Regeneration',
  'Resistance',
  'Travel',
];
export const bloodName15 = (id: number) => names[id - 210]!;
export function bloodDescription15(
  line: Line,
  id: number,
  gain?: CharacterEditValues['heightened'],
) {
  const limit = adventureBloodLimit15(line, id);
  const sense = bloodSense15(line);
  const effect: Record<number, string> = {
    210: 'All units gain +1 attack and +1 defense while you serve on the field or in reserve. Applies once.',
    211: 'All units gain +1 morale (maximum 3). You and your bodyguard are immune to blood Fear.',
    212: 'Personal weapon strikes gain +3 to hit and +3 damage. In Auto you gain +3 on your own duel roll.',
    213: gain
      ? '+' + gain.amount + ' ' + gain.key + ' included in your scores.'
      : 'Already included in your scores. New grants raise ' +
        attributes(line.derivation).join(' or ') +
        ' by +1 at 14 or higher, otherwise +1d6.',
    214: 'As envoy, add 10 reaction points after admission. Divine Aura takes precedence.',
    215: 'Reveal secret and concealed edges of explored rooms in green on the Adventure map (M).',
    216: 'As envoy, add 15 reaction points after admission. Replaces Bloodmark.',
    217:
      sense === 'Vorynn'
        ? 'Divination grants +1 on your rolled domain actions.'
        : sense === 'Azrai'
          ? 'Dark rooms are 50% brighter while you lead an expedition.'
          : sense === 'Brenna'
            ? 'Infravision reveals heat sources on the Adventure map within 1,500 units.'
            : 'Detect all foes within 1,500 units on the Adventure map for 20 seconds per character level.',
    218: 'Frighten the nearest visible susceptible foe within 240 units for 6s. In battle, prevent attacks at range 1 for 2 rounds, 3 uses. Will DC 10 + half level. +2 on Fear saves.',
    219: 'Recover all missing HP yourself. Only the highest Healing grade applies.',
    220: 'Recover all missing HP yourself. Only the highest Healing grade applies.',
    221: 'Recover all missing HP yourself. Only the highest Healing grade applies.',
    222: 'Your maximum includes +2 HP. This is separate from the Iron Will feat.',
    223: 'Evil creatures take −2 to hit the expedition. The party and your bodyguard gain +2 on Fear saves. Applies once.',
    224: 'Regain 1 HP per 60 seconds of active exploration, up to maximum. No revival.',
    225: '50% magic resistance against battle magic and hostile Fear, combined with a worn ring up to 100%.',
    226: 'Move the living party to safe, explored ground on this map. Choose Travel on the large map (M twice).',
  };
  return {
    name: bloodName15(id),
    effect: effect[id]!,
    limit,
    mode: limit
      ? id === FEAR_ID
        ? 'Active + Passive'
        : 'Active'
      : id >= 219 && id <= 221
        ? 'Superseded'
        : 'Passive',
  };
}
