import {
  derivedSheet35,
  currentEditorValues,
  isBirthright15Campaign,
  character35, characterEdit,
  rulingRegent,
  characterDeceased15,
  characterExperience15,
  type CharacterOverlays35,
  type Scenario,
  type StoredCampaign,
  type CharacterSheet35,
} from '../../../packages/core';
import { adventureGear, baseArmor15 } from '../../../packages/core/adventure-gear';
import { bloodIds15 } from '../../../packages/core/blood-abilities15';
import { packName15 } from '../../../packages/core/personal-items15';
import type { AnuireResearch } from '../../../packages/world-data/anuire-research';
import { sharedCampaignModel } from '../../../packages/world-data/mieres-models';
import type { parseAvatarText } from '../../../packages/import-tools/campaign';

export type CharacterStatusTarget = { deploymentId: string } | { regentId: string };

/** Match the development dialog, including live equipment, stowed AVA gear and AC overrides. */
export function characterDetails15(sheet: CharacterSheet35, state: StoredCampaign, scenario: Scenario) {
  const values = currentEditorValues(sheet, state, scenario);
  const stats = derivedSheet35({ ...sheet, editorValues: values });
  let gear;
  try {
    gear = adventureGear(sheet.id, sheet.inventory.avatarId!);
  } catch {
    // Missing or mismatched AVA. Never substitute another person's equipment.
  }
  const ac = stats && stats.combat.unarmoredAC +
    (values.armorClass === null ? baseArmor15(values, gear?.equipment.nativeArmorBonus ?? 0) : 0);
  const equipped = values.inventory.flatMap(i => i.slot
    ? [{ slot: i.slot, name: packName15(i), itemId: i.originalItemId, instanceId: i.instanceId }]
    : []);
  if (gear) {
    for (const piece of ['armor', 'weapon'] as const) {
      const stowed = piece === 'armor' ? values.stowedArmor : values.stowedWeapon;
      const native = piece === 'armor' ? gear.equipment.nativeArmor : gear.equipment.nativeWeapon;
      if (native && !stowed && !equipped.some(i => i.slot === piece))
        equipped.unshift({slot: piece, name: piece === 'armor' ? gear.armorName : gear.weaponName,
          itemId: null, instanceId: undefined});
    }
  }
  // Campaign knowledge includes edits and learned spells, even without a Sierra inventory.
  const realmBook = values.realmSpells.map((id) => {
    const spell = scenario.spells.find((entry) => entry.id === id);
    return { id, name: spell?.name ?? id, spell };
  });
  // Match the authored powers by person, even after an oath or an equipment edit.
  const interpretation = sheet.provenance.find(
    (p) => p.category === 'reconstructed' && p.paths.includes('bloodline.abilities'),
  );
  const original = interpretation && scenario.regents?.find((r) => r.id === sheet.id)?.bloodline;
  const hdBlood = interpretation && original && original.derivation === values.bloodline.derivation
    ? { ids: bloodIds15(original), note: interpretation.rationale }
    : undefined;
  return { values, stats, ac, gear, equipped, realmBook, hdBlood };
}
const classes = ['Fighter', 'Paladin', 'Ranger', 'Priest', 'Wizard', 'Magician', 'Thief', 'Bard'];
const alignments = [
  'Non-Aligned',
  'Lawful Good',
  'Lawful Neutral',
  'Lawful Evil',
  'Neutral Good',
  'True Neutral',
  'Neutral Evil',
  'Chaotic Good',
  'Chaotic Neutral',
  'Chaotic Evil',
];
const derivations = ['Anduiras', 'Reynir', 'Brenna', 'Basaia', 'Masela', 'Vorynn', 'Azrai'];
export const STATUS_FIELDS = [
  ['class', 'Class:', 112],
  ['level', 'Level:', 128],
  ['bloodline', 'Bloodline:', 144],
  ['alignment', 'Alignment:', 159],
  ['strength', 'Strength:', 200],
  ['intelligence', 'Intelligence:', 216],
  ['dexterity', 'Dexterity:', 232],
  ['wisdom', 'Wisdom:', 248],
  ['constitution', 'Constitution:', 264],
  ['charisma', 'Charisma:', 280],
  ['attack', 'THAC0:', 296],
  ['experience', 'Experience:', 328],
  ['armor', 'Armor Class:', 344],
  ['maximumHP', 'Hit Points:', 360],
  ['currentHP', 'Current HP:', 376],
] as const;
export type StatusField = (typeof STATUS_FIELDS)[number][0];

/** Native Strength encodes 18/01–50 through 18/00 as 19–23; 24+ means score minus five. */
export function sierraStrength(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) return '—';
  if (value < 1) return 'N/A';
  const v = Math.min(30, value);
  return v < 19
    ? String(v)
    : v < 24
      ? `18/${[35, 65, 85, 96, 0][v - 19]!.toString().padStart(2, '0')}`
      : String(v - 5);
}

/** Read-only presentation selector. No commands, state defaults, random rolls or possession inference. */
export function characterStatusModel(
  scenario: Scenario,
  state: StoredCampaign,
  viewerRealm: string,
  target: CharacterStatusTarget,
  overlays?: CharacterOverlays35,
) {
  const deployment =
    'deploymentId' in target
      ? state.characters?.find((c) => c.id === target.deploymentId)
      : state.characters?.find((c) => c.regentId === target.regentId);
  const regentId = 'deploymentId' in target ? deployment?.regentId : target.regentId;
  if (!regentId) return null; // Troops and unlinked avatars never become a fabricated character.
  const currentRuler = rulingRegent(scenario, viewerRealm, state)?.id;
  if (
    'regentId' in target &&
    target.regentId !== currentRuler &&
    deployment?.realmId !== viewerRealm
  )
    return null;
  const original = (
    scenario.originalData as unknown as AnuireResearch | undefined
  )?.campaign?.regents.find((r) => r.id === regentId);
  // The added rulers can also serve as lieutenants. Their art is shared,
  // their statistics and inventory belong to the actual campaign person.
  const model = sharedCampaignModel(regentId);
  const authored = model && scenario.regents?.find(r =>
    r.id === regentId && r.original?.avatarId === model.avatarId);
  const avatarId = original?.avatarId ?? authored?.original?.avatarId;
  if ((!original && !authored) || typeof avatarId !== 'number') return null;
  const owner = deployment?.realmId ?? (currentRuler === regentId ? viewerRealm : undefined);
  if (!owner) return null;
  const own = owner === viewerRealm;
  const masked = !!original && [33, 51, 57].includes(original.index);
  const identity = (original?.identity ?? authored?.original?.identity) as
    Partial<NonNullable<ReturnType<typeof parseAvatarText>>> | null;
  const nativeClasses = identity?.classes?.filter((c) => c.classCode >= 0) ?? [];
  const fields: Record<StatusField, string> = {
    class: nativeClasses.length
      ? nativeClasses.map((c) => classes[c.classCode] ?? 'unknown').join('/')
      : 'Monster',
    level: nativeClasses.length ? nativeClasses.map((c) => String(c.level)).join('/') : '—',
    bloodline: original
      ? `${original.bloodline.strength}/${derivations[original.bloodline.derivation] ?? 'unknown'}`
      : `${authored!.bloodline.strength}/${authored!.bloodline.derivation}`,
    alignment: identity?.alignment !== undefined ? (alignments[identity.alignment] ?? 'unknown') : '—',
    strength: sierraStrength(identity?.attributes?.strength),
    intelligence: '—',
    dexterity: '—',
    wisdom: '—',
    constitution: '—',
    charisma: '—',
    attack: '—',
    armor: '—',
    maximumHP: identity?.hitPoints !== undefined ? String(identity.hitPoints) : '—',
    currentHP: '—',
    experience: identity?.classes?.length
      ? String(identity.classes.reduce((sum, c) => sum + c.experience, 0))
      : '—',
  };
  if (authored?.classes?.length) {
    fields.class = authored.classes.map(c => c.type.charAt(0).toUpperCase()+c.type.slice(1)).join('/');
    fields.level = authored.classes.map(c => c.level).join('/');
    fields.strength = String(identity?.attributes?.strength ?? '—');
  }
  for (const field of [
    'intelligence',
    'dexterity',
    'wisdom',
    'constitution',
    'charisma',
  ] as const) {
    const value = identity?.attributes?.[field];
    fields[field] = value === undefined ? '—' : value < 1 ? 'N/A' : String(value);
  }
  if (masked)
    for (const [field] of STATUS_FIELDS)
      if (!['class', 'bloodline', 'alignment'].includes(field)) fields[field] = 'unknown';
  const edit = characterEdit(state, regentId);
  const candidate =
    own && (!masked || edit) && overlays?.characters ? character35(overlays.characters,regentId,state) : undefined;
  const sheet =
    candidate?.review === 'authored-checked' &&
    (candidate.reconstruction || candidate.exceptionalProfile?.monsterSheet)
      ? candidate
      : undefined;
  const converted = sheet ? derivedSheet35(sheet) : null;
  const domain = scenario.realms.find((r) => r.id === owner);
  const figureRealm = Number(domain?.original?.index);
  const role = rulingRegent(scenario, owner, state)?.id === regentId
    ? 'Regent' : deployment?.role === 'lieutenant' ? 'Lieutenant' : 'Character';
  const campaign = isBirthright15Campaign(state) ? state : undefined;
  const purse = own ? campaign?.courtActions15?.state.characterProgress?.purses
    ?.find(p => p.characterId === regentId)?.gp : undefined;
  return {
    id: regentId,
    role,
    domainName: domain?.name ?? owner,
    domainColor: domain?.color,
    // Map controls also query this model just to check availability. Resolve the
    // personal pack only on inspection, behind the same intelligence gate.
    campaignDetails: sheet && campaign
      ? () => characterDetails15(sheet, campaign, scenario) : undefined,
    personalGold: purse,
    deceased: campaign ? characterDeceased15(campaign, regentId) : false,
    purse: own && campaign?.courtActions15 ? purse ?? 0 : undefined,
    progression: own && sheet && overlays ? characterExperience15(state,overlays,regentId) : null,
    index: original?.index ?? -1,
    avatarId,
    name: edit?.name ?? authored?.name ?? identity?.name ?? 'Unidentified character',
    portrait: edit?.portrait,
    owner,
    own,
    masked,
    fields,
    figureRealm:
      Number.isInteger(figureRealm) && figureRealm >= 0 && figureRealm < 37 ? figureRealm : null,
    inventory: {
      permitted: own,
      available: own,
      reason: own
        ? authored ? 'Browse campaign inventory.' : 'Browse preserved source inventory.'
        : 'Foreign character inventory is unavailable.',
    },
    converted:
      converted && sheet
        ? {
            hp: converted.hp,
            combat:converted.combat,
            currentHP:sheet.editorValues?.currentHP,
            edited:!!sheet.editorValues,
            bloodline: sheet.bloodline,
            note: sheet.editorValues ? 'Campaign editor values · original Sierra statistics are preserved separately.' : 'Approved 1.5 maximum HP and bloodline; not Sierra statistics or live current HP.',
          }
        : null,
  };
}
export type CharacterStatusModel = NonNullable<ReturnType<typeof characterStatusModel>>;
