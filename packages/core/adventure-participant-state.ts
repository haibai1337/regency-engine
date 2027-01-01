import { adventureGear,baseArmor15 } from './adventure-gear';
import { sharedCampaignModel } from '../world-data/mieres-models';
import { z } from 'zod';
import { characterEditValuesSchema } from './character-editor-state';
import { abilityModifier35 } from './character-rules35';
import { overlayFingerprint, sameJSONForm } from './overlay-fingerprint';
import { freezeData } from './immutable-data';

export const REVIEW_CHARACTER = 'anuire-regent-001' as const;
// The wire tag distinguishes the captured HP source only. All new visits start at maximum.
export const admissionHPPolicySchema = z.enum(['recorded-current-v1', 'hd-first-admission-maximum-v1']);
export type AdmissionHPPolicy = z.infer<typeof admissionHPPolicySchema>;
export const REVIEW_AVATAR_SHA = '00a608107f35efe0c198c08fbf8584d490c5943854375677bf6885af591c148f';
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const ref = z.strictObject({ version: z.string().max(20), fingerprint: hash });
const integer = z.number().int().safe();
export const participantData = z.strictObject({
  version: z.literal(1),
  id: z.literal(REVIEW_CHARACTER),
  name: z.string().min(1).max(160),
  scenario: z.string().min(1),
  scenarioFingerprint: z.string().min(1),
  campaignHash: hash,
  turn: integer.nonnegative(),
  overlays: z.strictObject({ characters: ref, handlers: ref }),
  avatar: z.literal('SCENES/ID1028.AVA'),
  avatarHash: z.literal(REVIEW_AVATAR_SHA),
  values: characterEditValuesSchema,
  maximumHP: integer.positive(),
  currentHP: integer.nullable(),
  attack: integer,
  armorClass: integer,
  strengthDamage: integer,
  equipmentDamage: integer,
});
export const referenceParticipantData = participantData
  .omit({ version: true, campaignHash: true, turn: true })
  .extend({ version: z.literal(2), origin: z.literal('original-reference'), currentHP: z.null() });
// Native plate mail is type 10, distinct from native full plate (type 6).
// ARMOR.CPP:96 + PLAYSTAT.CPP:427: descending AC 3 replaces the AVA's base AC.
// The ascending conversion + reviewed Dexterity is an explicit hybrid review policy.
export const PARTY_LIMIT = 4;
const participantId = z.string().refine(id => /^anuire-regent-\d{3}$/.test(id) || !!sharedCampaignModel(id));
export const partyIds = z.array(participantId).min(1).max(PARTY_LIMIT);
const equipmentProjection = z.strictObject({
  policy: z.enum(['Liliene-native-equipment-v1','AVA-equipment-v1','HD-shared-equipment-v1']),
  nativeArmor: integer,
  nativeDescendingAC: integer,
  nativeWeapon: integer,
  weaponDamage: z.strictObject({ count: integer, sides: integer, bonus: integer }),
  armorAuthority: z.enum(['native-default', 'editor-total']),
  nativeArmorBonus: integer,
  dexterity: integer,
  sheetAttack: integer,
  modifiers: z.strictObject({ armor: integer, attack: integer, damage: integer }),
  equippedCopies: z.array(z.string().min(1).max(160)).max(1000),
});
const singleParticipant = participantData
  .omit({ version: true, campaignHash: true, turn: true })
  .extend({
    version: z.literal(3),
    id: participantId,
    avatar:z.string().regex(/^SCENES\/ID\d+\.AVA$/), avatarHash:hash,
    origin: z.enum(['original-reference', 'live-campaign']),
    campaign: z.strictObject({ hash, turn: integer.nonnegative(), editorRevision: integer.nonnegative(),
      opposition: z.array(z.strictObject({
        type: z.literal([130,134,137,571]), level: integer.positive(),
        abilities: z.array(integer.min(210).max(226)).max(17),
      })).max(4).optional(),
    }).nullable(),
    hpAuthority: z.enum(['original-reference', 'unrecorded', 'character-editor']),
    equipment: equipmentProjection,
  });
const singleSnapshot = singleParticipant.extend({fingerprint:hash});
export const qualifiedParticipantData = singleParticipant.extend({
  companions:z.array(singleSnapshot).min(1).max(PARTY_LIMIT-1).optional(),
});
export type Adventurer = z.infer<typeof singleSnapshot>;
export const partyMembers=(p:z.infer<typeof qualifiedParticipantData> & {fingerprint:string}): Adventurer[] => [p,...p.companions??[]];
export const avatarNumber=(p:Adventurer)=>Number(p.avatar.slice(9,-4));
export const qualifiedAdventureParticipantSchema = qualifiedParticipantData.extend({ fingerprint: hash });
export const adventureParticipantSchema = z.discriminatedUnion('version', [
  participantData.extend({ fingerprint: hash }),
  referenceParticipantData.extend({ fingerprint: hash }),
  qualifiedAdventureParticipantSchema,
]);
export type AdventureParticipant = z.infer<typeof adventureParticipantSchema>;

export function validateAdventureParticipant(input: unknown): AdventureParticipant {
  const snapshot = adventureParticipantSchema.parse(input),
    { fingerprint, ...data } = snapshot;
  if (
    overlayFingerprint(data) !== fingerprint ||
    (snapshot.currentHP !== null &&
      ((snapshot.version !== 3 && snapshot.currentHP <= 0) || snapshot.currentHP > snapshot.maximumHP))
  )
    throw Error('Invalid or altered Adventure participant snapshot');
  if (snapshot.version === 3) {
    const { values: v, equipment: e } = snapshot, m = equipmentModifiers(v);
    const gear = adventureGear(snapshot.id,avatarNumber(snapshot));
    if(gear.avatarHash!==snapshot.avatarHash) throw Error('Adventure avatar identity mismatch');
    if(snapshot.companions) {
      const members=partyMembers(snapshot);
      if(new Set(members.map(p=>p.id)).size!==members.length || !snapshot.campaign ||
        snapshot.companions.some(p=>!sameJSONForm(p.campaign,snapshot.campaign)||(validateAdventureParticipant(p).currentHP??0) < 0))
        throw Error('Invalid or duplicate party member.');
    }
    const expected = {
      ...e, ...gear.equipment,
      armorAuthority: v.armorClass === null ? 'native-default' : 'editor-total',
      dexterity: abilityModifier35(v.abilities.dexterity),
      modifiers: m.modifiers,
      equippedCopies: m.equippedCopies,
    };
    if (!sameJSONForm(e, expected) || snapshot.attack !== e.sheetAttack + m.modifiers.attack ||
      snapshot.armorClass !== (v.armorClass ?? 10 + baseArmor15(v,e.nativeArmorBonus) + e.dexterity + m.modifiers.armor) ||
      snapshot.strengthDamage !== abilityModifier35(v.abilities.strength) ||
      snapshot.equipmentDamage !== m.modifiers.damage || snapshot.currentHP !== v.currentHP ||
      (v.maximumHP !== null && snapshot.maximumHP !== v.maximumHP) ||
      (snapshot.origin === 'original-reference'
        ? !!sharedCampaignModel(snapshot.id) || snapshot.campaign !== null || snapshot.hpAuthority !== 'original-reference' || snapshot.currentHP !== null
        : snapshot.campaign === null || snapshot.hpAuthority !== (v.currentHP === null ? 'unrecorded' : 'character-editor')))
      throw Error('Invalid equipment or HP authority in Adventure participant snapshot');
  }
  return freezeData(snapshot);
}

export function equipmentModifiers(values: z.infer<typeof characterEditValuesSchema>) {
  const equipped = values.inventory.filter(i => !!i.slot);
  const slots=new Map<string,number>();
  for (const i of equipped) {
    const slot=i.slot!;
    const n=(slots.get(slot)??0)+1;
    if(slot==='weapon'&&![7,9,10,116,122].includes(i.originalItemId??0))throw Error('Unqualified equipment replacement.');
    if(!/^(ring|weapon|shield|armor|cloak|hands|amulet|ioun-\d+)$/.test(slot)||n>(slot==='ring'?2:1))
      throw Error('Unqualified equipment replacement or slot limit.');
    if(slot==='shield'&&!values.classes.some(c=>['fighter','ranger','cleric','bard','paladin','scion:Anduiras','scion:Basaia','scion:Masela'].includes(c.classId)))throw Error('Shield proficiency required.');
    slots.set(slot,n);
  }
  const sum = (key: 'armorBonus' | 'attackBonus' | 'damageBonus') => equipped.reduce((n, i) => n + i[key], 0);
  return { equippedCopies: equipped.map(i => i.id), modifiers: { armor: sum('armorBonus'), attack: sum('attackBonus'), damage: sum('damageBonus') } };
}
