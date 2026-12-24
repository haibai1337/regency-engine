import type { Campaign, Scenario } from './schema';
import { rulingRegent } from './regents';
import { characterEdit } from './character-editor-state';
import type { CharacterEditorState } from './character-editor-state';

export function characterClasses(
  scenario: Scenario,
  realmId: string,
  state?: Pick<Campaign, 'realms'> & CharacterEditorState,
) {
  const r = rulingRegent(scenario, realmId, state);
  if (!r) return [];
  if (r.classes) return r.classes;
  const type = (
    { warrior: 'fighter', wizard: 'wizard', priest: 'priest', rogue: 'thief' } as const
  )[r.class];
  // Legacy synthetic fixtures have no original class/level data.
  return [{ type, level: 1 }];
}
export function bloodlineStrength(state: Campaign, scenario: Scenario, realmId: string): number {
  const ruler=rulingRegent(scenario,realmId,state), edited=ruler && characterEdit(state,ruler.id);
  if (edited) return edited.bloodline.score>255 ? edited.bloodline.score : state.realms.find((r)=>r.id===realmId)?.bloodlineStrength ?? edited.bloodline.score;
  return (
    state.realms.find((r) => r.id === realmId)?.bloodlineStrength ??
    rulingRegent(scenario, realmId, state)?.bloodline.strength ??
    0
  );
}
export function casterProfile(
  scenario: Scenario,
  realmId: string,
  holding: 'source' | 'temple',
  state?: Pick<Campaign, 'realms'> & CharacterEditorState,
) {
  const ruler=rulingRegent(scenario,realmId,state),edit=ruler&&characterEdit(state,ruler.id);
  if(edit) {
    if(holding==='source'&&edit.sourceMagic===false || holding==='temple'&&edit.templeMagic===false)return undefined;
    const level=holding==='source'?edit.effectiveWizardLevel??edit.innateCasterLevel:edit.innateCasterLevel;
    if(level!==null&&level!==undefined&&level>0)return {type:holding==='source'?'wizard' as const:'priest' as const,level};
  }
  return characterClasses(scenario, realmId, state).find((c) =>
    holding === 'temple' ? c.type === 'priest' : ['wizard', 'magician', 'bard'].includes(c.type),
  );
}
export function isTrueWizard(
  scenario: Scenario,
  realmId: string,
  state?: Pick<Campaign, 'realms'> & CharacterEditorState,
) {
  return characterClasses(scenario, realmId, state).some(
    (c) => c.type === 'wizard' || c.type === 'magician',
  );
}
