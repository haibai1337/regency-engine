import {
  ABILITIES35,
  CLASSES35,
  FEATS35,
  SKILLS35,
  WIZARD_ACQUISITIONS35,
  BARD_KNOWN35,
  abilityModifier35,
  classSkill35,
  culturalSkills35,
  spellSlots35,
  type Ability35,
} from './character-rules35';
import {
  character35,
  derivedSheet35,
  knownRealmSpells15,
  type CharacterOverlays35,
} from './character-sheets';
import { characterExperience15, refreshAdvancement15 } from './character-experience15';
import { characterDeceased15 } from './character-lifecycle15';
import {
  characterEdit,
  CHARACTER_EDITOR_REVISION_LIMIT,
  type CharacterEditValues,
} from './character-editor-state';
import { editorCombatPowerDelta, originalEditorValues } from './character-editor';
import type { Birthright15Campaign as State, Scenario } from './schema';
import type { CourtRequest15 } from './court-actions-state15';
import { playableSpell15, spellName15, wizardChoices15 } from './personal-magic15';
import { playerControls } from './fealty';

type Choice = Partial<
  Omit<Extract<CourtRequest15, { kind: 'advance-character' }>, 'authorization' | 'kind'>
>;
// This failure is distinct from an invalid explicit selection. Only automatic
// training retries it, and only before the draft has been committed.
class ExhaustedBonusFeats15 extends Error {
  constructor(readonly grant: 'fighter' | 'wizard') {
    super('No eligible bonus feat remains for this class.');
  }
}
export function personalDraft15(s: State, b: CharacterOverlays35, id: string) {
  const sheet = character35(b.characters!, id, s);
  const v = structuredClone(characterEdit(s, id) ?? originalEditorValues(sheet));
  v.realmSpells = knownRealmSpells15(s, sheet);
  v.bloodline.score = Number(
    s.regency15?.state.bloodlines.find((row) => row.characterId === id)?.currentScore ??
      sheet.bloodline.score,
  );
  return v;
}
export function writePersonal15(
  s: State,
  b: CharacterOverlays35,
  id: string,
  values: CharacterEditValues,
) {
  s.characterEditor ??= { version: 1, revisions: [] };
  const rows = s.characterEditor.revisions;
  if (rows.length >= CHARACTER_EDITOR_REVISION_LIMIT) throw Error('Character history is full.');
  rows.push({
    characterId: id,
    values,
    combatPowerDelta: editorCombatPowerDelta(character35(b.characters!, id), values, b),
  });
  const items = s.courtActions15!.state.strategicItems;
  if (items) items.editorRevision = rows.length;
}
// Player and computer both use this projection. A selected skill is trained to its
// legal cap first, after the cultural point. Show the complete allocation before order.
export function advancement15(s: State, b: CharacterOverlays35, id: string, choice: Choice = {}) {
  const xp = characterExperience15(s, b, id),
    sheet = character35(b.characters!, id, s),
    r = sheet.reconstruction;
  if (!r || sheet.completion !== 'complete' || !xp.pendingLevels || characterDeceased15(s, id))
    return;
  const v = personalDraft15(s, b, id),
    level = xp.effectiveLevel! + 1;
  const prior = v.classes.map((c) => c.classId);
  const trained = s.courtActions15?.state.characterProgress?.training?.filter(
    (t) => t.characterId === id,
  );
  const last = trained?.at(-1)?.classId ?? r.levels.at(-1)?.classId;
  const allowed = (c: string) => {
    if (c === 'cleric') return prior.includes(c) && r.divineStanding === 'active' && !!r.deity;
    if (c === 'paladin') return prior.includes(c) && v.alignment === 'LG' && last === c;
    if (c === 'bard') return !v.alignment.startsWith('L');
    if (c === 'wizard')
      return (
        prior.includes(c) ||
        (v.race !== 'cerilian-dwarf' &&
          (v.bloodline.score > 0 || ['cerilian-elf', 'cerilian-half-elf'].includes(v.race)) &&
          v.abilities.intelligence >= 11)
      );
    return ['fighter', 'rogue', 'ranger'].includes(c);
  };
  const classes = [
    ...new Set([
      ...v.classes
        .slice()
        .sort((a, b) => b.level - a.level)
        .map((c) => c.classId),
      'fighter',
      'rogue',
      'ranger',
      'bard',
      'wizard',
    ]),
  ].filter(allowed);
  const classId = choice.classId ?? classes[0]!;
  if (!classes.includes(classId) || (choice.level !== undefined && choice.level !== level))
    throw Error('Class or advancement level unavailable.');
  let row = v.classes.find((c) => c.classId === classId);
  if (!row) {
    row = { classId, level: 0 };
    v.classes.push(row);
  }
  const rank = ++row.level,
    rule = CLASSES35[classId]!;
  const ability =
    level % 4 === 0
      ? (choice.ability ??
        (
          {
            wizard: 'intelligence',
            cleric: 'wisdom',
            bard: 'charisma',
            rogue: 'dexterity',
          } as Record<string, string>
        )[classId] ??
        'constitution')
      : undefined;
  if (
    (choice.ability !== undefined && !ability) ||
    (ability && !ABILITIES35.includes(ability as Ability35))
  )
    throw Error('Invalid ability increase.');
  if (ability) v.abilities[ability as Ability35]++;
  const culture = culturalSkills35(v.race),
    human = v.race.startsWith('human-');
  const budget =
    Math.max(1, rule.points + abilityModifier35(v.abilities.intelligence)) + Number(human);
  const current = [...prior, classId],
    classSkill = (k: string, c = classId) =>
      classSkill35(k, c, current, v.race, r.scionChoices, r.domains);
  const cap = (k: string) => (level + 3) * (current.some((c) => classSkill(k, c)) ? 1 : 0.5);
  const step = (k: string) => (classSkill(k) ? 1 : 0.5);
  const skills = Object.keys(SKILLS35)
    .filter((k) => (v.skills[k] ?? 0) + step(k) <= cap(k))
    .sort(
      (a, b) =>
        Number(classSkill(b)) - Number(classSkill(a)) || (v.skills[b] ?? 0) - (v.skills[a] ?? 0),
    );
  if (choice.skill && !skills.includes(choice.skill)) throw Error('Skill at cap or unavailable.');
  const gains: Record<string, number> = {};
  for (let i = 0; i < budget; i++) {
    const pool =
      i === 0 && human && culture.length ? skills.filter((k) => culture.includes(k)) : skills;
    const k =
      pool.find((k) => k === choice.skill && (v.skills[k] ?? 0) + step(k) <= cap(k)) ??
      pool.find((k) => (v.skills[k] ?? 0) + step(k) <= cap(k));
    if (!k) throw Error('No eligible skill allocation.');
    v.skills[k] = (v.skills[k] ?? 0) + step(k);
    gains[k] = (gains[k] ?? 0) + step(k);
  }
  const caster = v.classes.some(
    (c) =>
      ['wizard', 'cleric', 'bard'].includes(c.classId) ||
      (['ranger', 'paladin'].includes(c.classId) && c.level >= 4),
  );
  const grants: string[] = [];
  if (classId === 'fighter' && (rank === 1 || rank % 2 === 0)) grants.push('fighter');
  if (classId === 'wizard' && rank === 1 && !v.feats.some((f) => f.id === 'scribeScroll'))
    grants.push('scribeScroll');
  if (classId === 'wizard' && rank % 5 === 0) grants.push('wizard');
  if (level % 3 === 0) grants.push('general');
  const featOptions = grants.map((grant, i) => {
    const pool = Object.entries(FEATS35)
      .flatMap(([key, f]) => {
        if (
          (grant === 'fighter' && !('fighter' in f)) ||
          (grant === 'scribeScroll' && key !== 'scribeScroll') ||
          (grant === 'wizard' && !key.endsWith('Spell'))
        )
          return [];
        if (
          ('ability' in f && v.abilities[f.ability] < f.minimum) ||
          (!caster && ('caster' in f || key.endsWith('Spell') || key.startsWith('spell')))
        )
          return [];
        if (key === 'skillFocus') return Object.keys(SKILLS35).map((k) => key + '/' + k);
        if (key === 'weaponFocus')
          return current.includes('fighter')
            ? ['longsword', 'longbow', 'dagger', 'heavy-mace'].map((k) => key + '/' + k)
            : [];
        if (key === 'spellFocus')
          return [
            'abjuration',
            'conjuration',
            'divination',
            'enchantment',
            'evocation',
            'illusion',
            'necromancy',
            'transmutation',
          ].map((k) => key + '/' + k);
        return [key];
      })
      .filter((k) => !v.feats.some((f) => f.id + (f.target ? '/' + f.target : '') === k));
    if (!pool.length && (grant === 'fighter' || grant === 'wizard') && !choice.feats?.[i])
      throw new ExhaustedBonusFeats15(grant);
    const selected = choice.feats?.[i] ?? pool.find((k) => !k.includes('/')) ?? pool[0];
    if (!selected || !pool.includes(selected)) throw Error('Unavailable or duplicate feat.');
    const [key, target] = selected.split('/');
    v.feats.push({ id: key!, target: target ?? null });
    return { grant, pool, selected };
  });
  const spells = classId === 'wizard' ? v.spellbook : v.knownSpells;
  const score = classId === 'wizard' ? v.abilities.intelligence : v.abilities.charisma;
  const learnable = spellSlots35(classId, rank, score)
    .slice()
    .reverse()
    .flatMap((slot) =>
      !slot.total
        ? []
        : (
            classId === 'wizard' ? wizardChoices15(slot.spellLevel,WIZARD_ACQUISITIONS35[slot.spellLevel]??[]) : BARD_KNOWN35[slot.spellLevel] ?? []
          ).flatMap((name) =>
            spells.some((p) => spellName15(p.id) === spellName15(name) && p.classId === classId)
              ? []
              : [{ classId, level: slot.spellLevel, id: name }],
          ),
    )
    // Advancement chooses by name. Offer the lower eligible rank once when
    // Sierra and 3.5 disagree, without rewriting previously learned ranks.
    .filter((sp, i, rows) => !rows.slice(i + 1).some(other => spellName15(other.id) === spellName15(sp.id)))
    .sort((a, b) => Number(playableSpell15(b.id)) - Number(playableSpell15(a.id)));
  const count = Math.min(
    learnable.length,
    classId === 'wizard'
      ? rank === 1
        ? 3 + Math.max(0, abilityModifier35(score))
        : 2
      : classId === 'bard'
        ? 1
        : 0,
  );
  const learned = Array.from({ length: count }, (_, i) => {
    const p = learnable.find((p) => p.id === (choice.spells?.[i] ?? learnable[i]!.id));
    if (!p || spells.some((q) => q.id === p.id && q.classId === classId))
      throw Error('Invalid spell acquisition.');
    spells.push(p);
    return p.id;
  });
  if ((choice.feats?.length ?? 0) > grants.length || (choice.spells?.length ?? 0) > count)
    throw Error('Too many advancement choices.');
  const before = derivedSheet35(sheet)!;
  const after = () =>
    derivedSheet35(
      character35(b.characters!, id, {
        characterEditor: { version: 1, revisions: [{ characterId: id, values: v }] },
      }),
    )!;
  const natural = derivedSheet35({ ...sheet, editorValues: undefined })!.hp;
  if (v.maximumHP !== null)
    v.maximumHP += Math.max(
      1,
      derivedSheet35(
        character35(b.characters!, id, {
          characterEditor: {
            version: 1,
            revisions: [{ characterId: id, values: { ...v, maximumHP: null } }],
          },
        }),
      )!.hp - natural,
    );
  const result = after();
  if (v.currentHP !== null && v.currentHP > 0)
    v.currentHP = Math.min(result.hp, v.currentHP + result.hp - before.hp);
  return {
    classes,
    classId,
    level,
    ability,
    skills,
    budget,
    gains,
    featOptions,
    learnable,
    learned,
    before,
    result,
    values: v,
  };
}
export function advanceCharacter15(s: State, b: CharacterOverlays35, id: string, choice: Choice) {
  const plan = advancement15(s, b, id, choice);
  if (!plan) throw Error('No earned level available.');
  writePersonal15(s, b, id, plan.values);
  (s.courtActions15!.state.characterProgress!.training ??= []).push({
    characterId: id,
    level: plan.level,
    classId: plan.classId,
  });
  refreshAdvancement15(s, b, id);
}
/** Rest between seasons is independent of the Adventure admission reset. */
export function recoverCharacters15(s: State, b: CharacterOverlays35) {
  for (const id of new Set(s.characterEditor?.revisions.map((r) => r.characterId))) {
    const v = characterEdit(s, id);
    if (v?.currentHP == null || v.currentHP < 0 || characterDeceased15(s, id)) continue;
    const stats = derivedSheet35(character35(b.characters!, id, s));
    if (stats && v.currentHP < stats.hp)
      writePersonal15(s, b, id, {
        ...structuredClone(v),
        currentHP: Math.min(stats.hp, v.currentHP + Math.max(1, stats.level)),
      });
  }
}
export function trainComputerActors15(s: State, sc: Scenario, b: CharacterOverlays35) {
  const progress = s.courtActions15!.state.characterProgress;
  for (const p of progress?.pending.slice() ?? []) {
    const id = p.characterId;
    const realm =
      s.characters?.find((d) => d.regentId === id)?.realmId ??
      s.realms.find((d) => d.regentId === id)?.id;
    if (!realm || playerControls(s, sc, realm) || characterDeceased15(s, id)) continue;
    while (
      characterExperience15(s, b, id).pendingLevels &&
      character35(b.characters!, id, s).completion === 'complete'
    ) {
      try {
        advanceCharacter15(s, b, id, {});
      } catch (error) {
        if (!(error instanceof ExhaustedBonusFeats15)) throw error;
        // The supported bonus catalogue is finite. Re-plan the same earned
        // level in a legal class which does not require that exhausted grant.
        advanceCharacter15(s, b, id, { classId: error.grant === 'fighter' ? 'ranger' : 'rogue' });
      }
    }
  }
}
