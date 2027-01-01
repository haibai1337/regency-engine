import {
  character35,
  derivedSheet35,
  skillRanks35,
  knownRealmSpells15,
  type CharacterOverlays35,
  type CharacterSheet35,
} from './character-sheets';
import { personalItems15, isPhysical15, itemSlot15, normalizeEquipment15 } from './personal-items15';
import { personalBook15, spellKey15 } from './personal-magic15';
import { ABILITIES35, SKILLS35 } from './character-rules35';
import {
  characterEdit,
  characterEditCommandSchema,
  characterEditValuesSchema,
  type CharacterEditValues,
} from './character-editor-state';
import type { Scenario, StoredCampaign } from './schema';
import { isBirthright15Campaign } from './player-flow15';
import { editHeightened15, hasBlood15 } from './blood-abilities15';
import { regencyPoints } from './quantities';
import { applyRegencyBatch15 } from './regency15';
import {
  initializeStrategicItems15,
  characterItems15,
} from './strategic-items15';

export function originalEditorValues(sheet: CharacterSheet35): CharacterEditValues {
  const s = sheet.reconstruction,
    monster = sheet.exceptionalProfile?.monsterSheet;
  const counts: Record<string, number> = {};
  for (const l of s?.levels ?? []) counts[l.classId] = (counts[l.classId] ?? 0) + 1;
  const native = sheet.original as { identity?: { attributes?: CharacterEditValues['abilities'] } };
  return {
    name: sheet.name,
    title: '',
    portrait: null,
    race: s?.race ?? (monster ? 'spider-monster' : 'unresolved'),
    culture: s?.culture ?? '',
    alignment: s?.alignment ?? monster?.alignment ?? 'TN',
    abilities: structuredClone(
      s?.abilities ??
        monster?.abilities ??
        native.identity?.attributes ??
        (Object.fromEntries(ABILITIES35.map((a) => [a, 0])) as CharacterEditValues['abilities']),
    ),
    classes: Object.entries(counts).map(([classId, level]) => ({ classId, level })),
    maximumHP: null,
    currentHP: null,
    armorClass: null,
    skills: skillRanks35(sheet),
    feats: (s?.feats ?? monster?.feats ?? []).map((f) => ({ id: f.id, target: f.target })),
    bloodline: structuredClone(sheet.bloodline),
    inventoryOverride: false,
    inventory: sheet.inventory.itemIds.map((id, i) => ({
      id: `source-${i}`,
      originalItemId: id,
      name: personalItems15[id]?.name ?? `Original item ${id}`,
      slot: null,
      charges: null,
      armorBonus: 0,
      attackBonus: 0,
      damageBonus: 0,
      saveBonus: 0,
      casterBonus: 0,
    })),
    spellbook: (s?.spellbook ?? []).map((p) => ({
      id: p.spell,
      level: p.spellLevel,
      classId: 'wizard',
    })),
    knownSpells: [
      ...(s?.spontaneousSpells ?? []).map((p) => ({
        id: p.spell,
        level: p.spellLevel,
        classId: 'bard',
      })),
      ...(sheet.sierraSpellEntitlement?.spells
        .filter((p) => p.scope === 'adventure')
        .map((p) => ({ id: p.id, level: p.sierraSpellLevel ?? 0, classId: 'innate' })) ?? []),
    ],
    preparedSpells: [],
    realmSpells: [...sheet.knownRealmSpells],
    effectiveWizardLevel: sheet.exceptionalProfile?.progression.effectiveWizardLevel ?? null,
    effectiveMartialLevel: sheet.exceptionalProfile?.progression.effectiveMartialLevel ?? null,
    innateCasterLevel: sheet.sierraSpellEntitlement?.effectiveCastingLevel ?? null,
    sourceMagic: null,
    templeMagic: null,
    allowOverrides: false,
  };
}
export function characterEditorWarnings(v: CharacterEditValues, sheet: CharacterSheet35): string[] {
  const warnings: string[] = [];
  if (v.currentHP !== null && v.maximumHP !== null && v.currentHP > v.maximumHP)
    warnings.push('Current HP exceeds maximum HP.');
  if (ABILITIES35.some((a) => v.abilities[a] === 0)) warnings.push('An ability score is zero.');
  if (v.bloodline.score > 255) warnings.push('Bloodline score exceeds the original game’s range.');
  const level =
    v.classes.reduce((n, c) => n + c.level, 0) ||
    sheet.exceptionalProfile?.monsterSheet?.racialHD.length ||
    0;
  if (Object.values(v.skills).some((r) => r > level + 3))
    warnings.push('Skill ranks exceed ordinary level caps.');
  if (Object.keys(v.skills).some((s) => !Object.hasOwn(SKILLS35, s)))
    warnings.push('Custom skills have no registered ability or strategic rule.');
  if (
    v.sourceMagic !== null ||
    v.templeMagic !== null ||
    (v.innateCasterLevel !== null && !sheet.sierraSpellEntitlement)
  )
    warnings.push('Explicit spell access or innate casting override.');
  if (v.classes.some((c) => c.classId === 'paladin') && v.alignment !== 'LG')
    warnings.push('Paladin alignment differs from ordinary 3.5 prerequisites.');
  if (v.preparedSpells.length) {
    const available = new Set(personalBook15(v).map(spellKey15));
    if (v.preparedSpells.some((p) => !available.has(spellKey15(p))))
      warnings.push('Prepared spell is unavailable for this adventurer.');
  }
  return warnings;
}
/** Open drafts from current campaign possessions/knowledge, keeping Reset's source baseline separate. */
export function currentEditorValues(
  sheet: CharacterSheet35,
  state: StoredCampaign,
  scenario: Scenario,
): CharacterEditValues {
  const values = structuredClone(characterEdit(state, sheet.id) ?? originalEditorValues(sheet));
  if (!isBirthright15Campaign(state)) {
    const score = state.realms.find(
      (r) => (r.regentId ?? scenario.realms.find((d) => d.id === r.id)?.regent.id) === sheet.id,
    )?.bloodlineStrength;
    if (score !== undefined && values.bloodline.score <= 255) values.bloodline.score = score;
    return values;
  }
  const score = state.regency15?.state.bloodlines.find(
    (b) => b.characterId === sheet.id,
  )?.currentScore;
  if (score !== undefined) values.bloodline.score = Number(score);
  values.realmSpells = knownRealmSpells15(state, {
    ...sheet,
    ...(characterEdit(state, sheet.id)
      ? { editorValues: values, knownRealmSpells: values.realmSpells }
      : {}),
  });
  if (state.courtActions15?.state.strategicItems || !values.inventoryOverride) {
    const runtime = characterItems15(state, scenario, sheet.id),
      used = new Set<string>();
    values.inventory = values.inventory.flatMap((item, index) => {
      if (!item.originalItemId || !isPhysical15(item.originalItemId)) return [item];
      const instance = runtime.find(
        (i) =>
          (item.instanceId ? i.id===item.instanceId : i.originalOwnerId===sheet.id&&i.sourceIndex===index) &&
          i.originalItemId === item.originalItemId &&
          !used.has(i.id),
      );
      if (!instance) return [];
      used.add(instance.id);
      delete item.quick;
      return [
        {
          ...item,
          instanceId:instance.id,
          ...(instance.quick?{quick:instance.quick}:{}),
          slot: instance.worn === null ? item.slot : instance.worn ? itemSlot15(instance.originalItemId)??item.slot : null,
          charges: instance.charges,
        },
      ];
    });
    for (const item of runtime.filter((i) => !used.has(i.id)))
      values.inventory.push({
        id: `runtime-${item.id}`,
        originalItemId: item.originalItemId,
        name:
          personalItems15[item.originalItemId]?.name ?? `Original item ${item.originalItemId}`,
        instanceId:item.id,
        ...(item.quick?{quick:item.quick}:{}),
        slot: item.worn ? itemSlot15(item.originalItemId)??null : null,
        charges: item.charges,
        armorBonus: 0,
        attackBonus: 0,
        damageBonus: 0,
        saveBonus: 0,
        casterBonus: 0,
      });
  }
  normalizeEquipment15(values);
  return values;
}
/** Editor-only delta in the existing HD strategic abstraction; baseline armies are unchanged. */
export function editorCombatPowerDelta(
  sheet: CharacterSheet35,
  values: CharacterEditValues | null,
  b: CharacterOverlays35,
) {
  if (!values) return 0;
  const original = derivedSheet35(sheet),
    effective = derivedSheet35(
      character35(b.characters!, sheet.id, {
        characterEditor: { version: 1, revisions: [{ characterId: sheet.id, values }] },
      }),
    );
  const power = (d: typeof effective, current: number | null) =>
    d ? Math.max(0, current ?? d.hp) / 20 + d.combat.melee / 5 + d.combat.unarmoredAC / 5 : 0;
  return power(effective, values.currentHP) - power(original, null);
}
export function validateCharacterEditorState(
  state: StoredCampaign,
  scenario: Scenario,
  b?: CharacterOverlays35,
) {
  const identities = new Set(
    [...(scenario.regents ?? []), ...scenario.realms.map((r) => r.regent)].map((c) => c.id),
  );
  for (const revision of state.characterEditor?.revisions ?? []) {
    if (!identities.has(revision.characterId)) throw Error('Unknown edited character identity');
    if (
      b?.characters &&
      revision.combatPowerDelta !== undefined &&
      revision.combatPowerDelta !==
        editorCombatPowerDelta(character35(b.characters, revision.characterId), revision.values, b)
    )
      throw Error('Edited character combat projection mismatch');
  }
}
/** Mutate only a parsed draft. The editor preview and command use the same deltas. */
export function projectBloodEdit15(state:StoredCampaign, original:CharacterSheet35, values:CharacterEditValues, b:CharacterOverlays35) {
  if (!isBirthright15Campaign(state)) return;
  const before = characterEdit(state,original.id) ?? originalEditorValues(original);
  editHeightened15(state.seed,original.id,original.bloodline,before,values);
  const delta = 2 * (Number(hasBlood15(values.bloodline,222)) - Number(hasBlood15(before.bloodline,222)));
  // An explicitly entered maximum is a final total. Keep an existing deficit.
  if (delta && values.maximumHP !== null && values.maximumHP === before.maximumHP)
    values.maximumHP = Math.max(1,values.maximumHP + delta);
  if (values.currentHP !== null && values.currentHP > 0 && values.currentHP === before.currentHP &&
      (delta || hasBlood15(before.bloodline,213) !== hasBlood15(values.bloodline,213) ||
       before.bloodline.derivation !== values.bloodline.derivation)) {
    const stats = derivedSheet35(character35(b.characters!,original.id,
      {characterEditor:{version:1,revisions:[{characterId:original.id,values}]}}));
    if (stats) values.currentHP = Math.min(stats.hp,Math.max(1,values.currentHP + delta));
  }
}

export function applyCharacterEditorCommand<T extends StoredCampaign>(
  state: T,
  scenario: Scenario,
  actor: string,
  input: unknown,
  b: CharacterOverlays35,
): T {
  if (actor !== state.playerRealm)
    throw Error('The campaign player controls the Character Editor.');
  if (isBirthright15Campaign(state) && state.courtActions15?.state.military?.tactical?.pending)
    throw Error('Resolve the pending battle before editing characters.');
  if (!b.characters) throw Error('Character source sheets are unavailable.');
  const cmd = characterEditCommandSchema.parse(input),
    original = character35(b.characters, cmd.characterId);
  if (
    !(scenario.regents ?? scenario.realms.map((r) => r.regent)).some(
      (c) => c.id === cmd.characterId,
    )
  )
    throw Error('Unknown character identity.');
  const values =
    cmd.type === 'ApplyCharacterEdit' ? characterEditValuesSchema.parse(cmd.values) : null;
  if (values) {
    projectBloodEdit15(state,original,values,b);
    const warnings = characterEditorWarnings(values, original);
    if (warnings.length && !values.allowOverrides)
      throw Error(warnings.join(' ') + ' Enable intentional overrides to apply.');
  }
  let next = structuredClone(state);
  if (!isBirthright15Campaign(next)) {
    for (const realm of next.realms) {
      const ruler = realm.regentId ?? scenario.realms.find((r) => r.id === realm.id)?.regent.id;
      if (ruler !== cmd.characterId) continue;
      const score = values?.bloodline.score ?? original.bloodline.score;
      if (score <= 255 && score !== (realm.bloodlineStrength ?? original.bloodline.score))
        realm.bloodlineStrength = score;
    }
  }
  next.characterEditor ??= { version: 1, revisions: [] };
  next.characterEditor.revisions.push({
    characterId: cmd.characterId,
    values,
    combatPowerDelta: editorCombatPowerDelta(original, values, b),
  });
  if (isBirthright15Campaign(next) && next.courtActions15?.state.strategicItems)
    initializeStrategicItems15(next, scenario);
  // Bloodline score changes are real, replayable resource operations, preserving the original score.
  if (isBirthright15Campaign(next) && next.regency15)
    next = applyRegencyBatch15(next, scenario, b, [
      {
        id: `editor-score-${next.characterEditor!.revisions.length}`,
        request: {
          kind: 'editor-score',
          characterId: cmd.characterId,
          score: regencyPoints(BigInt(values?.bloodline.score ?? original.bloodline.score)),
        },
      },
    ]) as T;
  // Derivation, equipment, spell and combat selectors consume the same effective sheet.
  derivedSheet35(character35(b.characters, cmd.characterId, next));
  return next;
}
export { characterEdit };
