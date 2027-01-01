/** Read-only bridge. Keep this side of the dependency graph out of combat replay. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import { STRATEGIC_ITEMS15 } from './strategic-items15';
import { sharedCampaignModel } from '../world-data/mieres-models';
import {
  character35,
  characterActor35,
  derivedSheet35,
  validateCharacterOverlays35,
  type CharacterOverlays35,
} from './character-sheets';
import { currentEditorValues, originalEditorValues } from './character-editor';
import { characterExperience15 } from './character-experience15';
import { characterDeceased15 } from './character-lifecycle15';
import { campaignCharacter, rulingRegent } from './regents';
import { overlayFingerprint } from './overlay-fingerprint';
import { tacticalCharacterSchema, type TacticalCharacter } from './tactical-character-state';
export {
  tacticalCharacterSchema,
  validateTacticalCharacter,
  type TacticalCharacter,
} from './tactical-character-state';

// Only the identity and location fields are shared by scenario and live deployments.
type Deployment = Pick<
  NonNullable<Scenario['initial']['characters']>[number],
  'id' | 'regentId' | 'typeCode' | 'realmId' | 'provinceId'
>;

// Historical REGENTS / GAMEMAP crosswalk by AVA ID (1000–1086). See CHARACTERS.md.
const avatarIcons = [
  46, 75, 38, 35, 53, 34, 45, 31, 48, 46, 48, 50, 43, 45, 37, 52, 54, 55, 57, 41, 39, 38, 30, 36,
  48, 54, 53, 54, 47, 52, 42, 51, 32, 46, 39, 33, 50, 38, 51, 32, 36, 30, 41, 48, 33, 47, 31, 40,
  56, 60, 56, 30, 31, 59, 62, 53, 61, 58, 72, 81, 75, 67, 83, 73, 78, 74, 75, 82, 77, 84, 76, 76,
  75, 74, 74, 70, 77, 90, 82, 76, 77, 51, 36, 91, 89, 91, 91,
];
function officerIcon(avatar: number, role: TacticalCharacter['role']) {
  const icon = avatarIcons[avatar - 1000];
  if (icon === undefined) return null;
  return role === 'lieutenant' && icon >= 30 && icon <= 59 ? icon + 33 : icon;
}

function qualify(scenario: Scenario, overlays: CharacterOverlays35, state?: State) {
  if (
    !scenario.fingerprint ||
    overlays.characters?.version !== '1.2.0' ||
    overlays.handlers?.version !== '1.2.0' ||
    (state &&
      (state.scenarioId !== scenario.id || state.scenarioFingerprint !== scenario.fingerprint))
  )
    throw Error(
      'A matching Anuire scenario and reviewed character and handler overlays are required.',
    );
  validateCharacterOverlays35(overlays, scenario, state?.domainRules.overlays);
}

function snapshot(
  scenario: Scenario,
  overlays: CharacterOverlays35,
  deployment: Deployment,
  role: TacticalCharacter['role'],
  live?: { state: State; armyId: string; field: boolean },
): TacticalCharacter {
  const id = deployment.regentId!;
  const state = live?.state;
  const source = character35(overlays.characters!, id);
  const sheet = state ? character35(overlays.characters!, id, state) : source;
  const avatarId = sheet.inventory.avatarId;
  const native = campaignCharacter(scenario, id);
  const sharedModel = live &&
    (source.original.sourceFormat === 'mieres-hd-v1' || source.original.sourceFormat === 'kiergard-hd-v1') &&
    sharedCampaignModel(id)?.avatarId === avatarId;
  if (
    !native ||
    !avatarId ||
    avatarId !== deployment.typeCode ||
    (!sheet.inventory.verified && !sharedModel) ||
    source.completion !== 'complete' ||
    source.review !== 'authored-checked'
  )
    throw Error('Character identity, inventory or reviewed character sheet is unavailable.');

  // Resolve worn, consumed and transferred instances before deriving equipment modifiers.
  const values = state
    ? currentEditorValues(source, state, scenario)
    : originalEditorValues(source);
  // The qualified 206-province reference predates personal item labels. Keep its
  // original display vocabulary and pins. Live officers use current possessions.
  if (!state) {
    for (const item of values.inventory) {
      const key = item.originalItemId;
      if (key !== null) item.name = STRATEGIC_ITEMS15[key]?.name ?? 'Original item ' + key;
    }
  }
  const stats = derivedSheet35(state ? { ...sheet, editorValues: values } : sheet);
  if (!stats) throw Error('A complete tactical character sheet is required.');
  const original = source.original as { identity?: { hitPoints?: number } };
  const originalHP = original.identity?.hitPoints;
  const racial = !!source.exceptionalProfile?.monsterSheet && originalHP === 0;
  const maximumHP = state || racial ? stats.hp : originalHP;
  // The field campaign can initialize a never-recorded life once at the
  // reviewed maximum. A cleared edit must never restore a previous injury.
  const first =
    live?.field &&
    values.currentHP === null &&
    !state?.characterEditor?.revisions.some(
      (r) => r.characterId === id && r.values?.currentHP != null,
    );
  const currentHP = state && !first ? values.currentHP : maximumHP;
  if (!currentHP || !maximumHP || currentHP < 0 || currentHP > maximumHP)
    throw Error('Tactical deployment requires recorded positive HP within the character maximum.');
  const classLevel = (id: string) =>
    stats.casting.classes.find((c) => c.classId === id)?.level ?? 0;
  const { originalXP, earnedXP } = characterExperience15(state ?? {}, overlays, id);
  const { fortitude, reflex, will, unarmoredAC, melee, ranged } = stats.combat;
  const body: Omit<TacticalCharacter, 'fingerprint'> = {
    version: 1,
    origin: state ? 'campaign' : 'reference',
    scenarioFingerprint: scenario.fingerprint!,
    turn: state?.turn ?? null,
    editorRevision: state ? (state.characterEditor?.revisions.length ?? 0) : null,
    id,
    name: values.name,
    role,
    realmId: deployment.realmId,
    armyId: live?.armyId ?? null,
    deploymentId: deployment.id,
    provinceId: deployment.provinceId,
    avatarId,
    officerIcon: officerIcon(avatarId, role),
    race: values.race,
    classes: (native.classes ?? []).map((c) => c.type),
    level: stats.level,
    wizardLevel: classLevel('wizard'),
    priestLevel: classLevel('cleric'),
    bardLevel: classLevel('bard'),
    paladinLevel: classLevel('paladin'),
    rangerLevel: classLevel('ranger'),
    innateCasterLevel: values.innateCasterLevel,
    abilities: values.abilities,
    bloodline: values.bloodline,
    leadershipBonus: stats.scionConditionalBenefits.leadershipBonus,
    hpAuthority: state
      ? first
        ? 'reviewed-opening'
        : 'character-editor'
      : racial
        ? 'racial-ledger'
        : 'ava-reference',
    currentHP,
    maximumHP,
    armorClass: unarmoredAC,
    melee,
    ranged,
    saves: { fortitude, reflex, will },
    originalXP,
    earnedXP,
    inventory: values.inventory,
    inventoryOverride: values.inventoryOverride,
    spellbook: values.spellbook,
    knownSpells: values.knownSpells,
    preparedSpells: values.preparedSpells,
  };
  return tacticalCharacterSchema.parse({ ...body, fingerprint: overlayFingerprint(body) });
}

/** Template deployments are distinct from an ongoing campaign and cannot authorize returns. */
export function tacticalReferenceCharacters(
  scenario: Scenario,
  overlays: CharacterOverlays35,
): TacticalCharacter[] {
  qualify(scenario, overlays);
  const deployments = scenario.initial.characters ?? [];
  return deployments.flatMap((d) => {
    const id = d.regentId;
    if (!id || deployments.filter((c) => c.regentId === id).length !== 1) return [];
    const source = character35(overlays.characters!, id);
    if (
      !source.inventory.verified ||
      source.completion !== 'complete' ||
      source.review !== 'authored-checked'
    )
      return [];
    const ruler = rulingRegent(scenario, d.realmId)?.id === id;
    const authority = ruler ? 'ruler' : 'lieutenant';
    const verified = overlays.handlers!.records.some(
      (h) =>
        h.characterId === id &&
        h.realmId === d.realmId &&
        h.authority === authority &&
        h.review === 'evidence-checked' &&
        h.validFromTurn <= 1 &&
        (h.validThroughTurn === null || h.validThroughTurn >= 1),
    );
    if (!verified) return [];
    return [snapshot(scenario, overlays, d, ruler ? 'regent' : 'lieutenant')];
  });
}

/** The actor ID and the joined deployment ID are distinct. A nearby courtier,
 * available hire or independent ruler is never attached just because they exist. */
export function campaignTacticalCharacter(
  state: State,
  scenario: Scenario,
  overlays: CharacterOverlays35,
  armyId: string,
  characterId: string,
  mode: 'recorded' | 'field' = 'recorded',
): TacticalCharacter {
  qualify(scenario, overlays, state);
  const court = state.courtActions15?.state;
  if (
    state.outcome !== 'ongoing' ||
    state.adventureHealth15?.pending ||
    state.adventureRun15?.pending ||
    (court?.military?.tactical?.pending &&
      (mode !== 'field' || court.military.tactical.pending.encounter.version !== 8)) ||
    characterDeceased15(state, characterId) ||
    court?.orders.some(
      (o) =>
        (o.status === 'reserved' || o.status === 'committed') &&
        o.quote.characterId === characterId &&
        o.quote.personal,
    )
  )
    throw Error('The character is unavailable, deceased or already committed.');
  const army = state.armies.find((a) => a.id === armyId);
  const deployment = state.characters?.find((c) => c.regentId === characterId);
  if (
    !army?.units.length ||
    !deployment ||
    deployment.realmId !== army.realmId ||
    deployment.provinceId !== army.provinceId ||
    !army.characterIds?.includes(deployment.id) ||
    state.armies.flatMap((a) => a.characterIds ?? []).filter((id) => id === deployment.id)
      .length !== 1 ||
    state.characters?.filter((c) => c.id === deployment.id || c.regentId === characterId).length !==
      1
  )
    throw Error('The character must be uniquely assigned to this field army in the same province.');
  const realm = state.realms.find((r) => r.id === army.realmId);
  if (
    !realm ||
    realm.eliminated ||
    realm.controller === 'passive' ||
    state.realms.some(
      (r) =>
        r.id !== realm.id &&
        !r.eliminated &&
        r.controller !== 'passive' &&
        rulingRegent(scenario, r.id, state)?.id === characterId,
    )
  )
    throw Error('The character must serve a single active domain.');
  const ruler = rulingRegent(scenario, realm.id, state)?.id === characterId;
  // Initial non-player deployments can omit their role. Resolve a candidate
  // against the same reviewed lieutenant handler without changing the state.
  const actors =
    mode === 'field' && !ruler && !deployment.role
      ? {
          ...state,
          characters: state.characters!.map((c) =>
            c === deployment ? { ...c, role: 'lieutenant' as const } : c,
          ),
        }
      : state;
  const actor = characterActor35(overlays, scenario, actors, realm.id, characterId);
  if (!actor.eligible || (deployment.role && deployment.role !== (ruler ? 'regent' : 'lieutenant')))
    throw Error('No current authority or employment for this commander.');
  const original = scenario.initial.characters?.find((c) => c.regentId === characterId);
  const hired = court?.characterProgress?.hires.some(
    (h) =>
      h.realmId === realm.id &&
      h.characterId === characterId &&
      h.deploymentId === deployment.id &&
      h.season <= state.turn,
  );
  const chosen = court?.intelligence?.deaths.some(d =>
    d.realmId === (deployment.originRealm ?? realm.id) && d.successorId === characterId &&
    d.landChoice?.deploymentId === deployment.id && d.season <= state.turn);
  if (
    !(
      original &&
      original.id === deployment.id &&
      original.sourceId === deployment.sourceId &&
      original.realmId === (deployment.originRealm ?? realm.id)
    ) &&
    !((hired || chosen) && deployment.sourceId === characterId)
  )
    throw Error('The character deployment is missing its original or employment record.');
  return snapshot(scenario, overlays, deployment, ruler ? 'regent' : 'lieutenant', {
    state,
    armyId,
    field: mode === 'field',
  });
}
