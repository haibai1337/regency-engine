import {
  derivedSheet35,
  character35, characterEdit,
  rulingRegent,
  characterDeceased15,
  characterExperience15,
  type CharacterOverlays35,
  type Scenario,
  type StoredCampaign,
  type Birthright15Campaign,
} from '../../../packages/core';
import type { AnuireResearch } from '../../../packages/world-data/anuire-research';
import type { parseAvatarText } from '../../../packages/import-tools/campaign';

export type CharacterStatusTarget = { deploymentId: string } | { regentId: string };
type StatusState = Pick<StoredCampaign, 'characters' | 'realms' | 'turn' | 'characterEditor'> & {
  courtActions15?: Birthright15Campaign['courtActions15'];
};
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
  state: StatusState,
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
  if (!original) return null;
  const owner = deployment?.realmId ?? (currentRuler === regentId ? viewerRealm : undefined);
  if (!owner) return null;
  const own = owner === viewerRealm;
  const masked = [33, 51, 57].includes(original.index);
  const identity = original.identity as ReturnType<typeof parseAvatarText> | null;
  const nativeClasses = identity?.classes.filter((c) => c.classCode >= 0) ?? [];
  const fields: Record<StatusField, string> = {
    class: nativeClasses.length
      ? nativeClasses.map((c) => classes[c.classCode] ?? 'unknown').join('/')
      : 'Monster',
    level: nativeClasses.length ? nativeClasses.map((c) => String(c.level)).join('/') : '—',
    bloodline: `${original.bloodline.strength}/${derivations[original.bloodline.derivation] ?? 'unknown'}`,
    alignment: identity ? (alignments[identity.alignment] ?? 'unknown') : '—',
    strength: sierraStrength(identity?.attributes.strength),
    intelligence: '—',
    dexterity: '—',
    wisdom: '—',
    constitution: '—',
    charisma: '—',
    attack: '—',
    armor: '—',
    maximumHP: identity ? String(identity.hitPoints) : '—',
    currentHP: '—',
    experience: identity?.classes.length
      ? String(identity.classes.reduce((sum, c) => sum + c.experience, 0))
      : '—',
  };
  for (const field of [
    'intelligence',
    'dexterity',
    'wisdom',
    'constitution',
    'charisma',
  ] as const) {
    const value = identity?.attributes[field];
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
  const figureRealm = Number(scenario.realms.find((r) => r.id === owner)?.original?.index);
  return {
    id: original.id,
    deceased: characterDeceased15(state, original.id),
    purse:own&&state.courtActions15?state.courtActions15.state.characterProgress?.purses?.find(p=>p.characterId===regentId)?.gp??0:undefined,
    progression: own && sheet && overlays ? characterExperience15(state,overlays,original.id) : null,
    index: original.index,
    avatarId: original.avatarId,
    name: edit?.name ?? identity?.name ?? 'Unidentified character',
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
        ? 'Browse preserved source inventory.'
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
