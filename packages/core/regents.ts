import type { Campaign, Scenario } from './schema';
import { characterEdit, type CharacterEditorState } from './character-editor-state';
import { findById } from './immutable-data';

/** Original candidate identities are supplied by the data adapter, never inferred from names. */
export function realmRegentCandidates(scenario: Scenario, realmId: string) {
  const realm = scenario.realms.find((realm) => realm.id === realmId);
  if (!realm) return [];
  return (realm.regentCandidates ?? [realm.regent.id]).map((id) =>
    id === realm.regent.id ? realm.regent : scenario.regents!.find((regent) => regent.id === id)!,
  );
}

/** Old saves retain their template ruler; new campaigns persist the chosen character ID. */
export function rulingRegent(
  scenario: Scenario,
  realmId: string,
  state?: { realms: ReadonlyArray<Pick<Campaign['realms'][number], 'id' | 'regentId'>> } & CharacterEditorState,
) {
  const realm = findById(scenario.realms, realmId);
  const id = findById(state?.realms, realmId)?.regentId;
  const original = id && id !== realm?.regent.id
    ? findById(scenario.regents, id)
    : realm?.regent;
  return effectiveCharacterRecord(original,state);
}
export function campaignCharacter(scenario:Scenario,id:string,state?:CharacterEditorState) {
  return effectiveCharacterRecord(scenario.regents?.find((c)=>c.id===id)??scenario.realms.find((r)=>r.regent.id===id)?.regent,state);
}
function effectiveCharacterRecord(original:Scenario['realms'][number]['regent']|undefined,state?:CharacterEditorState) {
  const v = original && characterEdit(state,original.id);
  if (!original || !v) return original;
  const nativeClass = (c:string) => c === 'cleric' ? 'priest' : c === 'rogue' ? 'thief' : c;
  const primary=v.classes.find((c)=>!c.classId.startsWith('scion:'))?.classId;
  return {...original,name:v.name,class:primary ? (['wizard','magician'].includes(primary)?'wizard':primary==='cleric'?'priest':['rogue','bard'].includes(primary)?'rogue':'warrior') as typeof original.class : original.class,
    classes:v.classes.filter((c) => !c.classId.startsWith('scion:')).map((c) =>
    ({type:nativeClass(c.classId) as NonNullable<typeof original.classes>[number]['type'],level:c.level})),
    bloodline:{...original.bloodline,strength:v.bloodline.score,derivation:v.bloodline.derivation,abilities:v.bloodline.abilities},
    realmSpells:v.realmSpells,...(v.inventoryOverride?{inventory:v.inventory.flatMap((i) => i.originalItemId ? [`original-item-${i.originalItemId}`] : []),inventoryVerified:true}:{})};
}
