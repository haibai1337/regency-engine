import type { Birthright15Campaign, Scenario } from './schema';
import type { CharacterOverlays35 } from './character-sheets';
import { canonicalOverlayEqual, overlayFingerprint } from './overlay-fingerprint';
import { checkTacticalCards } from './tactical-campaign15';
import { campaignTacticalCharacter } from './tactical-characters';
import {
  type CombatEncounter,
  encounterSchema,
  combatResult,
  replayCombat,
} from './tactical-combat';

/**
 * Read-only character consequences. The caller must supply the independently
 * trusted opening. This cannot offer a battle, verify territorial eligibility,
 * commit an award, or replace the campaign's pending-engagement checks.
 */
export function validateTacticalCharacterReturn(
  state: Birthright15Campaign,
  scenario: Scenario,
  overlays: CharacterOverlays35,
  opening: CombatEncounter,
  result: unknown,
  replay: unknown,
  cards: readonly number[],
) {
  const expected = encounterSchema.parse(opening);
  if (expected.version !== 6 || expected.attachments.some((a) => a.character.origin !== 'campaign'))
    throw Error('A campaign character opening is required');
  checkTacticalCards(cards);
  for (const a of expected.attachments) {
    const ch = a.character;
    const fresh = campaignTacticalCharacter(state, scenario, overlays, ch.armyId!, ch.id);
    if (!canonicalOverlayEqual(fresh, ch)) throw Error('Stale character, equipment or assignment');
    const troop = expected.units.find((u) => u.id === a.unit)!;
    const army = state.armies.find((m) => m.id === ch.armyId);
    const guard = army?.units.find((g) => g.id === troop.sourceUnitId);
    if (
      !guard ||
      guard.strength <= 0 ||
      scenario.units.find((t) => t.id === guard.type)?.pc?.icon !== troop.profile
    )
      throw Error('Bodyguard identity or type changed');
  }
  const battle = replayCombat(replay, cards);
  if (
    !canonicalOverlayEqual(battle.encounter, expected) ||
    battle.inputs.some(({ command }) => command.kind === 'home-ai' || command.kind === 'ai')
  )
    throw Error('Replay does not belong to the trusted character opening');
  const verified = combatResult(battle);
  if (
    !verified?.characters ||
    !verified.winner ||
    verified.reason === 'review-limit' ||
    !canonicalOverlayEqual(verified, result)
  )
    throw Error('Character return requires a matching terminal result');
  const consequences = {
    version: 1 as const,
    encounterId: expected.id,
    opening: overlayFingerprint(expected),
    replay: overlayFingerprint(replay),
    winner: verified.winner,
    characters: verified.characters.map((row) => {
      const character = expected.attachments.find((a) => a.character.id === row.id)!.character;
      return {
        ...row,
        editorRevision: character.editorRevision,
        equipment: row.items.map((item) => {
          const before = character.inventory.find((entry) => entry.id === item.instanceId)!;
          if (
            before.originalItemId !== item.nativeId ||
            before.charges === null ||
            item.charges < 0 ||
            item.charges > before.charges
          )
            throw Error('Invalid item use');
          return { ...item, initialCharges: before.charges, used: before.charges - item.charges };
        }),
      };
    }),
  };
  return { ...consequences, fingerprint: overlayFingerprint(consequences) };
}
