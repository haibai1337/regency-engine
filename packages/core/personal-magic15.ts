import { abilityModifier35, spellSlots35 } from './character-rules35';
import type { CharacterEditValues } from './character-editor-state';

type Spell = CharacterEditValues['preparedSpells'][number];
export const attacks15 = [
  'magic missile',
  'scorching ray',
  'fireball',
  'lightning bolt',
  'ice storm',
  'cone of cold',
  'disintegrate',
  'chain lightning',
  'flame strike',
  'fire storm',
  'delayed blast fireball',
  'sunburst',
];
const support = [
  'detect magic',
  'detect secret doors',
  'expeditious retreat',
  'protection from energy',
  'shield',
  'mage armor',
  'stoneskin',
  'mirror image',
  'resist energy',
  'fly',
  'levitate',
  'light',
  'haste',
  'protection from evil',
  'barkskin',
  'resist fire',
  'magical vestment',
  'cure light wounds',
  'cure moderate wounds',
  'cure serious wounds',
  'cure critical wounds',
  'heal',
  'resurrection',
];
export const playableSpell15 = (id: string) => [...attacks15, ...support].includes(spellName15(id));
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
export const spellName15 = (id: string) => id.toLowerCase().replace(/[-_]/g, ' ').trim();
export const spellKey15 = (sp: Pick<Spell, 'classId' | 'level' | 'id'>) =>
  sp.classId + '/' + sp.level + '/' + spellName15(sp.id);
export function personalBook15(v: CharacterEditValues) {
  const magicRing = v.inventory.some((i) => i.originalItemId === 117 && i.slot);
  const known = [...v.spellbook, ...v.knownSpells];
  const sources = [
    ...v.classes,
    ...(v.innateCasterLevel ? [{ classId: 'innate', level: v.innateCasterLevel }] : []),
  ];
  return sources.flatMap(({ classId, level }) => {
    const power = classId === 'wizard' ? (v.effectiveWizardLevel ?? level) : level;
    const stone = classId === 'wizard' ? 40 : classId === 'bard' ? 44 : 41;
    const score =
      classId === 'innate'
        ? 19
        : (classId === 'wizard'
            ? v.abilities.intelligence
            : classId === 'bard'
              ? v.abilities.charisma
              : v.abilities.wisdom) +
          Number(v.inventory.some((i) => i.slot && i.originalItemId === stone));
    const casterLevel =
      (['paladin', 'ranger'].includes(classId) ? Math.floor(level / 2) : power) +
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
        remaining: count,
        enemy: row.enemy,
        dc: row.dc,
        classId: p.classId,
      },
    ];
  });
}
