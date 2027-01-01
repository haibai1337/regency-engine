import { abilityModifier35, spellSlots35 } from './character-rules35';
import type { CharacterEditValues } from './character-editor-state';

import { personalBonuses15 } from './personal-items15';
import { randomInt } from './random';
type Spell = CharacterEditValues['preparedSpells'][number];
// Ordered by native item ID, including the three shared spell names.
// The retail rank is separate from an already learned 3.5 spell's slot.
const wizard = [
  ['detect magic', 'feather fall', 'jump', 'light', 'magic missile', 'reduce', 'shocking grasp'],
  [
    'blindness',
    'continual light',
    'knock',
    'levitate',
    'locate object',
    "morelf's poison arrow",
    'strength',
  ],
  ['fireball', 'fly', 'stone undead', 'infravision', 'lightning bolt'],
  ['confusion', 'ice storm', 'minor globe of invulnerability', 'stoneskin'],
  ['cone of cold', 'disintegrate', 'teleport'],
  ['chain lightning', 'death spell', 'globe of invulnerability', 'flesh to stone'],
  ['improved fireball', 'power word stun'],
  ['power word blind', 'spell immunity'],
  ['meteor swarm', 'power word kill', 'time stop'],
];
const priest = [
  ['cure light wounds', 'detect evil', 'detect magic', 'light', 'shillelagh', 'turn undead'],
  ['barkskin', 'find traps', 'find treasure', 'resist fire', 'spiritual hammer'],
  ['magical vestment', 'continual light'],
  ['cure serious wounds', 'protection from evil'],
  ['cure critical wounds', 'flame strike', 'true seeing'],
  ['heal'],
  ['fire storm', 'holy word', 'resurrection'],
];
export const sceneSpells15 = [wizard, priest]
  .flatMap((list, i) =>
    list.flatMap((names, rank) =>
      names.map((name) => ({ classId: i ? 'cleric' : 'wizard', level: rank + 1, name })),
    ),
  )
  .map((row, i) => ({ ...row, itemId: 133 + i }));
const aliases: Record<string, string> = {
  'stone skin': 'stoneskin',
  'minor globe/invuln': 'minor globe of invulnerability',
  'globe of invuln.': 'globe of invulnerability',
  'globe of invuln': 'globe of invulnerability',
  'morelfs poison arrow': "morelf's poison arrow",
  "serten's spell immunity": 'spell immunity',
};
export function spellName15(id: string) {
  const name = id.toLowerCase().replace(/[-_]/g, ' ').replace(/’/g, "'").trim();
  return Object.hasOwn(aliases, name) ? aliases[name]! : name;
}
export const attacks15 = [
  'magic missile',
  'shocking grasp',
  'blindness',
  "morelf's poison arrow",
  'fireball',
  'stone undead',
  'lightning bolt',
  'confusion',
  'ice storm',
  'cone of cold',
  'disintegrate',
  'chain lightning',
  'death spell',
  'flesh to stone',
  'improved fireball',
  'power word stun',
  'power word blind',
  'meteor swarm',
  'power word kill',
  'turn undead',
  'spiritual hammer',
  'flame strike',
  'fire storm',
  'scorching ray',
  'delayed blast fireball',
  'sunburst',
];
const extra = [
  'detect secret doors',
  'expeditious retreat',
  'protection from energy',
  'shield',
  'mage armor',
  'mirror image',
  'resist energy',
  'haste',
  'cure moderate wounds',
  'scorching ray',
  'delayed blast fireball',
  'sunburst',
];
export const playableSpell15 = (id: string) => {
  const name = spellName15(id);
  return extra.includes(name) || sceneSpells15.some((row) => row.name === name);
};
export const spellTarget15 = (name: string) =>
  attacks15.includes(name)
    ? 'enemy'
    : name === 'teleport'
      ? 'map'
      : name === 'knock'
        ? 'door'
        : name === 'resurrection' ||
            name.startsWith('cure ') ||
            [
              'strength',
              'heal',
              'spell immunity',
              'shield',
              'mage armor',
              'mirror image',
              'resist energy',
              'protection from energy',
              'haste',
              'expeditious retreat',
            ].includes(name)
          ? 'ally'
          : 'caster';

export function wizardChoices15(rank: number, standard: readonly string[]) {
  return [
    ...new Set([
      ...standard,
      ...(wizard[rank - 1] ?? []).filter((n) => !standard.some((s) => spellName15(s) === n)),
    ]),
  ];
}
export function readTome15(
  rng: Parameters<typeof randomInt>[0],
  id: number,
  known: Pick<Spell, 'id'>[],
) {
  const low = 1 + 3 * (id - 129);
  const pool = sceneSpells15.filter(
    (sp) =>
      sp.classId === 'wizard' &&
      sp.level >= low &&
      sp.level < low + 3 &&
      !known.some((k) => spellName15(k.id) === sp.name),
  );
  return Array.from({ length: Math.min(pool.length, id === 129 ? 5 : id === 130 ? 3 : 1) }, () => {
    const [sp] = pool.splice(randomInt(rng, 0, pool.length - 1), 1);
    return { classId: 'wizard' as const, level: sp!.level, id: sp!.name };
  });
}
const divine: Record<string, string[][]> = {
  cleric: [
    ['light'],
    ['cure light wounds', 'protection from evil'],
    ['cure moderate wounds', 'resist energy'],
    ['cure serious wounds', 'magical vestment'],
    ['cure critical wounds'],
    ['flame strike'],
    ['heal'],
    ['resurrection'],
    ['fire storm'],
  ],
  paladin: [
    [],
    ['cure light wounds', 'protection from evil'],
    ['resist energy'],
    ['cure moderate wounds'],
    ['cure serious wounds'],
  ],
  ranger: [
    [],
    [],
    ['cure light wounds', 'barkskin'],
    ['cure moderate wounds'],
    ['cure serious wounds'],
  ],
};
// Clerics prepare from their class list. Keep the existing 3.5 ranks available.
priest.forEach((names, i) => {
  const rows = divine.cleric![i + 1]!;
  for (const name of names) if (!rows.includes(name)) rows.push(name);
});
export const spellKey15 = (sp: Pick<Spell, 'classId' | 'level' | 'id'>) =>
  sp.classId + '/' + sp.level + '/' + spellName15(sp.id);
export function personalBook15(v: CharacterEditValues) {
  const bonus = personalBonuses15(v);
  const magicRing = v.inventory.some((i) => i.originalItemId === 117 && i.slot);
  const known = [...v.spellbook, ...v.knownSpells];
  const sources = [
    ...v.classes,
    ...(v.innateCasterLevel ? [{ classId: 'innate', level: v.innateCasterLevel }] : []),
  ];
  return sources.flatMap(({ classId, level }) => {
    const adjusted = level + bonus.level(classId);
    const power =
      (classId === 'wizard' ? (v.effectiveWizardLevel ?? level) : level) + bonus.level(classId);
    const score =
      classId === 'innate'
        ? 19
        : classId === 'wizard'
          ? bonus.abilities.intelligence
          : classId === 'bard'
            ? bonus.abilities.charisma
            : bonus.abilities.wisdom;
    const casterLevel =
      (['paladin', 'ranger'].includes(classId) ? Math.floor(adjusted / 2) : power) +
      v.inventory.filter((i) => i.slot).reduce((n, i) => n + i.casterBonus, 0);
    const rows =
      divine[classId]?.flatMap((ids, level) => ids.map((id) => ({ classId, level, id }))) ??
      known.filter((p) => p.classId === classId);
    return spellSlots35(classId === 'innate' ? 'wizard' : classId, power, score).flatMap((slot) => {
      const limit = slot.total * (magicRing && classId === 'wizard' ? 2 : 1);
      return !limit || casterLevel < 1
        ? []
        : rows
            .filter((sp) => sp.level === slot.spellLevel && playableSpell15(sp.id))
            .map((sp) => ({
              ...sp,
              limit,
              casterLevel,
              name: spellName15(sp.id),
              enemy: attacks15.includes(spellName15(sp.id)),
              dc:
                10 +
                sp.level +
                abilityModifier35(score) +
                Number(
                  v.feats.some((f) => f.id === 'spellFocus' && f.target === 'evocation') &&
                    attacks15.includes(spellName15(sp.id)),
                ),
            }));
    });
  });
}
/** A stale editor loadout (e.g. removing the ring) may never create extra casts. */
export function personalPreparation15(v: CharacterEditValues, strict = false) {
  const book = personalBook15(v),
    used = new Map<string, number>(),
    seen = new Set<string>();
  return v.preparedSpells.flatMap((p) => {
    const key = spellKey15(p),
      row = book.find((x) => spellKey15(x) === key);
    const group = p.classId + '/' + p.level,
      spent = used.get(group) ?? 0;
    const count = Math.min(p.count, (row?.limit ?? 0) - spent);
    if (strict && (!row || count !== p.count || seen.has(key)))
      throw Error('Unknown, duplicate or over-prepared personal spell.');
    if (!row || count <= 0 || seen.has(key)) return [];
    seen.add(key);
    used.set(group, spent + count);
    return [
      {
        name: row.name,
        level: row.casterLevel,
        rank: p.level,
        prepared: count,
        remaining: count,
        enemy: row.enemy,
        dc: row.dc,
        classId: p.classId,
      },
    ];
  });
}
