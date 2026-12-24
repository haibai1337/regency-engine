import {
  isBirthright15Campaign,
  playerControls,
  type Scenario,
  type StoredCampaign,
} from '../../../packages/core';

/** Rare player-made checkpoints that always autosave (user decision, 8 November). */
const CHECKPOINT_COMMANDS = new Set([
  'CompleteCouncil',
  'CompleteCouncil15',
  'AcknowledgeCampaignScene',
  'ContinueCampaign',
  'ContinueEmpire15',
  'ApplyCharacterEdit',
  'ResetCharacterEdit',
  'AdventureHealth15',
  'AdventureRun15',
  'SetCampaignOptions',
  'SetRealmControl',
  'Management15',
]);

/** True when a player-controlled domain's slot ended between the two states (legacy rules:
 * also the player's End Turn advancing the season). NPC/autoplay steps, including the one that
 * closes a 1.5 season after the player's last slot, and orders inside the round do not. */
export function endsPlayerRound(
  prev: StoredCampaign,
  next: StoredCampaign,
  scenario: Scenario,
): boolean {
  const modern = isBirthright15Campaign(prev) && isBirthright15Campaign(next);
  if (!modern && next.turn !== prev.turn) return true;
  const p = prev.domainTurn,
    actor = p?.order[p.cursor];
  if (
    p &&
    actor &&
    playerControls(prev, scenario, actor) &&
    (next.domainTurn?.round !== p.round || next.domainTurn?.cursor !== p.cursor)
  )
    return true;
  if (!modern) return false;
  return (next.courtActions15?.events ?? [])
    .slice(prev.courtActions15?.events.length ?? 0)
    .some(
      (e) =>
        e.request.kind === 'end-slot' &&
        playerControls(next, scenario, e.request.authorization.realmId),
    );
}

/** Autosave only at the end of the player's round and at explicit one-off checkpoints. */
export function autosaveDue(
  prev: StoredCampaign,
  next: StoredCampaign,
  scenario: Scenario,
  commandType?: string,
): boolean {
  return (
    (commandType !== undefined && CHECKPOINT_COMMANDS.has(commandType)) ||
    (isBirthright15Campaign(next) &&
      (next.courtActions15?.state.military?.tactical?.pending?.fingerprint !==
        (isBirthright15Campaign(prev)
          ? prev.courtActions15?.state.military?.tactical?.pending?.fingerprint
          : undefined) ||
        next.courtActions15?.events
          .slice(isBirthright15Campaign(prev) ? (prev.courtActions15?.events.length ?? 0) : 0)
          .some((e) =>
            ['battle-policy', 'battle-save', 'battle-auto', 'battle-complete', 'adventure-enable'].includes(
              e.request.kind,
            ),
          ))) ||
    endsPlayerRound(prev, next, scenario)
  );
}
