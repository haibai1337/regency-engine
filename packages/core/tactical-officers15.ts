/** Campaign side of the tactical bridge. Only the Court reducer commits a
 * replay-verified terminal outcome, after resolving each army's retreat. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import { compareIds } from './order';
import { rulingRegent } from './regents';
import { character35, type CharacterOverlays35 } from './character-sheets';
import { CHARACTER_EDITOR_REVISION_LIMIT, characterEdit } from './character-editor-state';
import { editorCombatPowerDelta, originalEditorValues } from './character-editor';
import { recordCharacterExperience15 } from './character-experience15';
import { recordCharacterDeath15 } from './intelligence15';
import type { AutoBattle15 } from './auto-officers15';
import { overlayFingerprint } from './overlay-fingerprint';
import { campaignTacticalCharacter, type TacticalCharacter } from './tactical-characters';
import type { characterOutcome } from './tactical-commanders';
import { availableBattleSpells, readyBattleItems } from './tactical-magic';
import { openPack15 } from './strategic-items15';

type Outcome = ReturnType<typeof characterOutcome>;
type Attachment = { unit: string; character: TacticalCharacter; prepared: number[] };

/** Match only actual joined deployments. The regent has first choice of
 * existing guards. No additional regiment is generated for an officer. */
export function tacticalOfficers15(
  state: State,
  scenario: Scenario,
  overlays: CharacterOverlays35,
  armyIds: readonly string[],
): Attachment[] {
  const attachments: Attachment[] = [];
  const assigned = new Set<string>();
  for (const id of armyIds) {
    const army = state.armies.find((a) => a.id === id);
    if (!army) throw Error('A participating army is no longer present.');
    if (!army.characterIds?.length) continue;
    const ruler = rulingRegent(scenario, army.realmId, state)?.id;
    const officers = army.characterIds.map((deploymentId) => {
      const d = state.characters?.find((c) => c.id === deploymentId);
      if (
        !d?.regentId ||
        d.realmId !== army.realmId ||
        d.provinceId !== army.provinceId ||
        assigned.has(d.regentId)
      )
        throw Error('An officer deployment is missing, duplicated or assigned to another army.');
      assigned.add(d.regentId);
      return d.regentId;
    });
    officers.sort((a, b) => Number(b === ruler) - Number(a === ruler) || compareIds(a, b));
    const guards = army.units.filter((u) => u.strength > 0).sort((a, b) => compareIds(a.id, b.id));
    for (const [index, actor] of officers.slice(0, guards.length).entries()) {
      const character = campaignTacticalCharacter(state, scenario, overlays, id, actor, 'field');
      attachments.push({
        unit: guards[index]!.id,
        character,
        prepared: availableBattleSpells(character),
      });
    }
  }
  // An officer can require one combined HP and inventory revision on return.
  if (
    (state.characterEditor?.revisions.length ?? 0) + assigned.size >
    CHARACTER_EDITOR_REVISION_LIMIT
  )
    throw Error('Character history lacks room for this battle and its potential injuries.');
  return attachments;
}

function returnedValues(
  state: State,
  overlays: CharacterOverlays35,
  officer: TacticalCharacter,
  outcome: Outcome,
  hp: number,
) {
  const source = character35(overlays.characters!, officer.id);
  // Preserve the actual stored inventory. The tactical view may additionally
  // display transferred strategic relics, whose instances have a separate owner.
  const values = structuredClone(characterEdit(state, officer.id) ?? originalEditorValues(source));
  if (values.currentHP !== (officer.hpAuthority === 'reviewed-opening' ? null : officer.currentHP))
    throw Error('The saved officer HP owner changed during battle.');
  let changed = values.currentHP !== hp;
  values.currentHP = hp;
  const initial = readyBattleItems(officer);
  if (outcome.items.length !== initial.length) throw Error('An officer item is missing.');
  for (const [i, item] of outcome.items.entries()) {
    const opening = initial[i]!;
    const admitted=officer.inventory.find(v=>v.id===item.instanceId);
    const tracked=admitted?.instanceId?state.courtActions15!.state.strategicItems?.instances.find(i=>i.id===admitted.instanceId&&i.ownerId===officer.id&&!i.consumed):undefined;
    const local=values.inventory.find(v=>v.id===item.instanceId&&v.originalItemId===item.nativeId);
    const copy=admitted?.instanceId ? tracked : local;
    if (
      item.instanceId !== opening.instanceId ||
      item.nativeId !== opening.nativeId ||
      !copy ||
      copy.originalItemId !== item.nativeId ||
      copy.charges !== opening.charges ||
      !Number.isSafeInteger(item.charges) ||
      item.charges < 0 ||
      item.charges > opening.charges
    )
      throw Error('Tactical item ownership or remaining charges changed.');
    changed ||= copy.charges !== item.charges;
    copy.charges = item.charges;
    if(local)local.charges=item.charges;
  }
  return changed
    ? {
        characterId: officer.id,
        values,
        combatPowerDelta: editorCombatPowerDelta(source, values, overlays),
      }
    : null;
}

function trappedOfficers(state: State, destinations: ReadonlyMap<string, string | null>) {
  const lost = new Set<string>();
  for (const [armyId, destination] of destinations) {
    if (destination !== null) continue;
    const army = state.armies.find(a => a.id === armyId);
    for (const id of army?.characterIds ?? []) lost.add(id);
  }
  return lost;
}

/** A personal defeat can kill an officer on either side. A failed
 * withdrawal also kills every surviving member of the trapped stack. */
export function commitAutoOfficers15(
  state: State, scenario: Scenario, overlays: CharacterOverlays35,
  engagementId: string, destinations: ReadonlyMap<string, string | null>,
  battlefield: string, auto?: AutoBattle15,
) {
  const lost = trappedOfficers(state, destinations);
  const revisions: NonNullable<ReturnType<typeof returnedValues>>[] = [];
  for (const [id, { characterId, outcome, injury, teleported }] of auto?.officers ?? []) {
    if (!outcome) continue;
    if (outcome === 'duel' || outcome === 'blocked-retreat') {
      lost.add(id);
      continue;
    }
    const deployment = state.characters?.find(d => d.id === id && d.regentId === characterId);
    if (!deployment || lost.has(id)) throw Error('Invalid Auto officer return.');
    if (injury) {
      const source = character35(overlays.characters!, characterId);
      const values = structuredClone(characterEdit(state, characterId) ?? originalEditorValues(source));
      values.currentHP = injury.hp;
      revisions.push({ characterId, values, combatPowerDelta: editorCombatPowerDelta(source, values, overlays) });
    }
    const withdrew = deployment.provinceId !== battlefield;
    state.log.push({
      turn: state.turn, code: withdrew ? 'army.retreated' : 'officer.survived', realmId: deployment.realmId,
      data: {
        province: battlefield, characterId, outcome,
        ...(withdrew && { destination: deployment.provinceId }),
        ...(teleported && { teleport: true }),
        ...(injury && { hpLost: injury.loss, remainingHP: injury.hp }),
      },
    });
  }
  if (!lost.size && !revisions.length) return { rulerDeaths: [] };
  const key = 'battle-' + overlayFingerprint([state.turn, state.domainTurn!.round, engagementId]);
  return settleOfficers(state, scenario, overlays, key, lost, [], revisions, [], battlefield, auto);
}

export function commitTacticalOfficers15(
  state: State,
  scenario: Scenario,
  overlays: CharacterOverlays35,
  engagementId: string,
  outcomes: readonly Outcome[],
  destinations: ReadonlyMap<string, string | null>,
) {
  const court = state.courtActions15!.state;
  const tactical = court.military?.tactical;
  const offer = tactical?.pending;
  if (
    !tactical ||
    !offer ||
    offer.engagementId !== engagementId ||
    offer.encounter.version !== 8 ||
    tactical.receipts.some((receipt) => receipt.engagementId === engagementId)
  )
    throw Error('Missing or already committed officer return.');
  const attachments = offer.encounter.attachments ?? [];
  if (
    attachments.length !== outcomes.length ||
    new Set(outcomes.map((o) => o.id)).size !== outcomes.length
  )
    throw Error('Expected exactly one result per attached officer.');
  const key = 'battle-' + offer.fingerprint;
  const revisions: NonNullable<ReturnType<typeof returnedValues>>[] = [];
  const awards: Parameters<typeof recordCharacterExperience15>[2][] = [];
  // Everyone left without a legal path is lost, including joined officers
  // who outnumbered their army's guards. Unattached characters stay clear.
  const lost = trappedOfficers(state, destinations);
  for (const [index, { unit, character: ch }] of attachments.entries()) {
    const result = outcomes.find((o) => o.id === ch.id);
    const army = state.armies.find((a) => a.id === ch.armyId);
    const destination = ch.armyId ? destinations.get(ch.armyId) : undefined;
    const deployment = state.characters?.find((d) => d.id === ch.deploymentId);
    if (
      !result ||
      !army ||
      !deployment ||
      destination === undefined ||
      (destination !== null && destination !== army.provinceId) ||
      !army.characterIds?.includes(ch.deploymentId) ||
      deployment.regentId !== ch.id ||
      army.realmId !== ch.realmId ||
      deployment.realmId !== ch.realmId ||
      ch.origin !== 'campaign' ||
      ch.turn !== state.turn ||
      ch.editorRevision !== (state.characterEditor?.revisions.length ?? 0) ||
      result.origin !== ch.origin ||
      result.fingerprint !== ch.fingerprint ||
      result.armyId !== ch.armyId ||
      result.deploymentId !== ch.deploymentId ||
      result.unit !== unit ||
      result.sourceUnitId !== unit ||
      result.role !== ch.role ||
      result.initialHP !== ch.currentHP ||
      result.injury !== ch.currentHP - result.hp ||
      !Number.isSafeInteger(result.hp) ||
      result.hp < 0 ||
      result.hp > ch.currentHP ||
      result.dead !== (result.hp === 0) ||
      result.originalXP !== ch.originalXP ||
      result.priorEarnedXP !== ch.earnedXP ||
      !Number.isSafeInteger(result.xp) ||
      result.xp < 0
    )
      throw Error('Officer return differs from the verified battle opening.');
    if (result.dead) lost.add(ch.deploymentId);
    const hp = lost.has(ch.deploymentId) ? 0 : result.hp;
    // The opening can read an untouched personal pack lazily. Settle charges
    // against those same instances, including on an officer's first battle.
    if (result.items.length) openPack15(state, scenario, ch.id);
    const revision = returnedValues(state, overlays, ch, result, hp);
    if (revision) revisions.push(revision);
    if (hp > 0 && result.xp > 0)
      awards.push({
        orderId: key,
        targetIndex: index,
        characterId: ch.id,
        realmId: ch.realmId,
        season: state.turn,
        round: state.domainTurn!.round,
        category: 'tactical-battle',
        amount: result.xp,
      });
  }
  return settleOfficers(state, scenario, overlays, key, lost, attachments, revisions, awards);
}

function settleOfficers(
  state: State, scenario: Scenario, overlays: CharacterOverlays35, key: string, lost: Set<string>,
  attachments: readonly Attachment[],
  revisions: NonNullable<ReturnType<typeof returnedValues>>[],
  awards: Parameters<typeof recordCharacterExperience15>[2][],
  battlefield?: string,
  auto?: AutoBattle15,
) {
  const court = state.courtActions15!.state;
  const casualties = [...lost].map((id) => {
    const d = state.characters?.find((c) => c.id === id);
    if (!d?.regentId) throw Error('A lost deployment no longer matches an officer.');
    const actor = d.regentId;
    const leader = rulingRegent(scenario, d.realmId, state)?.id === actor;
    if (!attachments.some((a) => a.character.id === actor)) {
      const prior = characterEdit(state, actor);
      if (auto?.version === 6 || (prior?.currentHP != null && prior.currentHP > 0)) {
        const source = character35(overlays.characters!, actor);
        const values = { ...structuredClone(prior ?? originalEditorValues(source)), currentHP: 0 };
        revisions.push({
          characterId: actor,
          values,
          combatPowerDelta: editorCombatPowerDelta(source, values, overlays),
        });
      }
    }
    return { deployment: d, actor, leader };
  });
  // Remove fallen lieutenants before choosing successors. A simultaneous
  // casualty cannot inherit the realm.
  casualties.sort((a, b) => Number(a.leader) - Number(b.leader) || compareIds(a.actor, b.actor));
  if (revisions.length) {
    state.characterEditor ??= { version: 1, revisions: [] };
    const history = state.characterEditor.revisions;
    if (history.length + revisions.length > CHARACTER_EDITOR_REVISION_LIMIT)
      throw Error('Character history has no room for an officer return.');
    history.push(...revisions);
    // Only personal battlefield charges and HP changed. Reapplying a whole
    // inventory override would recreate transferred or consumed relics.
    if (court.strategicItems) court.strategicItems.editorRevision = history.length;
  }
  for (const award of awards) recordCharacterExperience15(state, overlays, award);
  const rulerDeaths = [];
  for (const [index, { deployment, actor }] of casualties.entries()) {
    const guard = attachments.find((a) => a.character.id === actor);
    // Recording each death re-syncs the remaining deployments to the stack,
    // which may already have reached its refuge.
    if (battlefield) deployment.provinceId = battlefield;
    if (guard) deployment.provinceId = guard.character.provinceId;
    const cause = auto?.version === 6
      ? auto.officers.get(deployment.id)?.outcome === 'duel' ? 'duel' : 'blocked-retreat'
      : undefined;
    const death = recordCharacterDeath15(
      state,
      scenario,
      actor,
      deployment.id,
      key + '-' + index,
      2,
      overlays,
      cause,
    );
    if (court.militaryRules15?.version === 2)
      state.log.push({
        turn: state.turn, code: 'officer.fallen', realmId: deployment.realmId,
        data: { province: deployment.provinceId, characterId: actor, ...(cause && { outcome: cause }) },
      });
    if (death) rulerDeaths.push(death);
  }
  return { rulerDeaths };
}
