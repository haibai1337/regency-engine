import { adventureGear,baseArmor15 } from './adventure-gear';
import { partyIds, partyMembers, qualifiedAdventureParticipantSchema } from './adventure-participant-state';
import { REVIEW_CHARACTER, REVIEW_AVATAR_SHA, participantData, referenceParticipantData, qualifiedParticipantData, validateAdventureParticipant, equipmentModifiers, type AdventureParticipant } from './adventure-participant-state';
export * from './adventure-participant-state';
import { z } from 'zod';
import {
  character35,
  derivedSheet35,
  references35,
  type CharacterOverlays35,
} from './character-sheets';
import { currentEditorValues, originalEditorValues } from './character-editor';

import { characterEdit } from './character-editor-state';
import { abilityModifier35 } from './character-rules35';
import { bloodIds15 } from './blood-abilities15';
import { characterDeceased15 } from './character-lifecycle15';
import { serializeCampaign } from './persistence';
import { overlayFingerprint, sameJSONForm } from './overlay-fingerprint';

import type { Birthright15Campaign, Scenario } from './schema';


function qualify(
  data: (Omit<z.infer<typeof participantData>, 'id'|'avatar'|'avatarHash'> & {id:string;avatar:string;avatarHash:string}) | z.infer<typeof referenceParticipantData>,
  sheetAttack: number,
  campaign: z.infer<typeof qualifiedParticipantData>['campaign'],
): AdventureParticipant {
  const base = Object.fromEntries(Object.entries(data).filter(([key]) =>
    !['version', 'campaignHash', 'turn', 'origin'].includes(key)));
  const m = equipmentModifiers(data.values);
  const gear=adventureGear(data.id,Number(data.avatar.slice(9,-4))).equipment;
  const qualified = qualifiedParticipantData.parse({
    ...base, version: 3, origin: campaign ? 'live-campaign' : 'original-reference', campaign,
    hpAuthority: campaign ? data.currentHP === null ? 'unrecorded' : 'character-editor' : 'original-reference',
    armorClass: data.values.armorClass ?? 10 + baseArmor15(data.values,gear.nativeArmorBonus) + abilityModifier35(data.values.abilities.dexterity) + m.modifiers.armor,
    equipment: {
      ...gear,
      armorAuthority: data.values.armorClass === null ? 'native-default' : 'editor-total',
      dexterity: abilityModifier35(data.values.abilities.dexterity), sheetAttack, ...m,
    },
  });
  return validateAdventureParticipant({ ...qualified, fingerprint: overlayFingerprint(qualified) });
}

/** Read-only projection of a real campaign. No commands, preparation, item grants or RNG draws. */
function liveParticipant(
  state: Birthright15Campaign,
  scenario: Scenario,
  overlays: CharacterOverlays35,
  options: { legacy?: boolean } = {},
  campaignHash: () => string = () => overlayFingerprint(JSON.parse(serializeCampaign(state))),
  id:string = REVIEW_CHARACTER,
): AdventureParticipant {
  const refs = references35(overlays);
  if (
    !overlays.characters ||
    !refs.characters ||
    !refs.handlers ||
    !sameJSONForm(state.domainRules.overlays, refs) ||
    state.scenarioFingerprint !== scenario.fingerprint ||
    characterDeceased15(state, id)
  )
    throw Error('Requires matching current 1.5 overlays and a living campaign character.');
  const sheet = character35(overlays.characters, id, state),
    values = currentEditorValues(sheet, state, scenario);
  if (
    !sheet.reconstruction ||
    sheet.exceptionalProfile ||
    sheet.completion !== 'complete' ||
    (id===REVIEW_CHARACTER && values.race !== 'human-anuirean') ||
    (options.legacy && values.inventoryOverride)
  )
    throw Error(
      'An ordinary reviewed character sheet and supported equipment are required.',
    );
  const derived = derivedSheet35({ ...sheet, editorValues: values });
  if (!derived || !scenario.fingerprint) throw Error('Missing reviewed personal combat inputs.');
  const avatarId=sheet.inventory.avatarId!;
  const data = participantData.extend({id:z.string(),avatar:z.string(),avatarHash:z.string()}).parse({
    version: 1,
    id,
    name: values.name,
    scenario: state.scenarioId,
    scenarioFingerprint: scenario.fingerprint,
    campaignHash: campaignHash(),
    turn: state.turn,
    overlays: refs,
    avatar: 'SCENES/ID'+avatarId+'.AVA',
    avatarHash: adventureGear(id,avatarId).avatarHash,
    values,
    maximumHP: derived.hp,
    currentHP: values.currentHP,
    attack: derived.combat.melee,
    armorClass: derived.combat.unarmoredAC,
    strengthDamage: derived.modifiers.strength,
    equipmentDamage:
      'equipmentDamageBonus' in derived.combat ? derived.combat.equipmentDamageBonus : 0,
  });
  if (!options.legacy) {
    const revision = characterEdit(state, id);
    if (values.currentHP !== (revision?.currentHP ?? null)) throw Error('Unqualified current-HP owner.');
    const withoutItems = derivedSheet35({ ...sheet, editorValues: { ...values, inventory: [] } })!;
    return qualify(data, withoutItems.combat.melee, {
      hash: data.campaignHash, turn: data.turn, editorRevision: state.characterEditor?.revisions.length ?? 0,
      // Capture the same edited powers for every party member. A later campaign
      // revision cannot alter a replay or retroactively add a boss ability.
      opposition: ([[130,'033'],[134,'051'],[137,'057'],[571,'052']] as const).flatMap(([type,n])=>{
        const key='anuire-regent-'+n;
        if (!overlays.characters!.records.some(r=>r.id===key)) return [];
        const foe=character35(overlays.characters!,key,state);
        return [{type,level:Math.max(1,derivedSheet35(foe)?.level??1),abilities:bloodIds15(foe.bloodline)}];
      }),
    });
  }
  return validateAdventureParticipant({ ...data, fingerprint: overlayFingerprint(data) });
}

export function adventureParticipant(state: Birthright15Campaign, scenario: Scenario,
  overlays: CharacterOverlays35, options: { legacy?: boolean } = {}): AdventureParticipant {
  return liveParticipant(state, scenario, overlays, options);
}

export function expeditionParticipant(state:Birthright15Campaign, sc:Scenario,b:CharacterOverlays35,
  ids:string[], hash=overlayFingerprint(JSON.parse(serializeCampaign(state)))) {
  partyIds.parse(ids);
  if(new Set(ids).size!==ids.length) throw Error('Duplicate expedition member.');
  const [first,...companions]=ids.map(id=>qualifiedAdventureParticipantSchema.parse(liveParticipant(state,sc,b,{},()=>hash,id)));
  if(!companions.length) return first!;
  const {fingerprint:_,...base}=first!;
  const data={...base,companions};
  return qualifiedAdventureParticipantSchema.parse(validateAdventureParticipant({...data,fingerprint:overlayFingerprint(data)}));
}

/** Reconstruct captured inputs during Court replay without recursively serializing that journal.
 * The opening hash is historical identity, never a substitute for the live selectors below. */
export function validateLiveAdventureParticipantInputs(input: unknown, state: Birthright15Campaign,
  scenario: Scenario, overlays: CharacterOverlays35, initialize = false) {
  const p = validateAdventureParticipant(input);
  if (p.version !== 3 || p.origin !== 'live-campaign' || !p.campaign ||
    (initialize
      ? p.hpAuthority !== 'unrecorded' || p.currentHP !== null
      : p.hpAuthority !== 'character-editor' || p.currentHP === null || p.currentHP < 0))
    throw Error('Admission must match the recorded HP source of a living character.');
  const members=partyMembers(p);
  const expected = expeditionParticipant(state,scenario,overlays,members.map(m=>m.id),p.campaign.hash);
  if (!sameJSONForm(p, expected)) throw Error('Captured Adventure character inputs do not match their campaign revision.');
  return p;
}

/** Original/reviewed reference sheet, with no campaign creation, save access or invented loadout. */
export function adventureReferenceParticipant(
  scenario: Scenario,
  overlays: CharacterOverlays35,
  options: { legacy?: boolean } = {},
): AdventureParticipant {
  const refs = references35(overlays);
  if (!overlays.characters || !refs.characters || !refs.handlers || !scenario.fingerprint)
    throw Error('Missing original character inputs for the Adventure review.');
  const sheet = character35(overlays.characters, REVIEW_CHARACTER),
    values = originalEditorValues(sheet),
    derived = derivedSheet35({ ...sheet, editorValues: values });
  if (!derived || !sheet.reconstruction || sheet.exceptionalProfile ||
    sheet.completion !== 'complete' || values.race !== 'human-anuirean' || values.inventoryOverride)
    throw Error('Missing reviewed Liliene reference sheet.');
  const data = referenceParticipantData.parse({
    version: 2,
    origin: 'original-reference',
    id: REVIEW_CHARACTER,
    name: values.name,
    scenario: scenario.id,
    scenarioFingerprint: scenario.fingerprint,
    overlays: refs,
    avatar: 'SCENES/ID1028.AVA',
    avatarHash: REVIEW_AVATAR_SHA,
    values,
    maximumHP: derived.hp,
    currentHP: null,
    attack: derived.combat.melee,
    armorClass: derived.combat.unarmoredAC,
    strengthDamage: derived.modifiers.strength,
    equipmentDamage: 'equipmentDamageBonus' in derived.combat ? derived.combat.equipmentDamageBonus : 0,
  });
  if (!options.legacy) return qualify(data, derived.combat.melee, null);
  return validateAdventureParticipant({ ...data, fingerprint: overlayFingerprint(data) });
}
