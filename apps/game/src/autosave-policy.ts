import {
  courtEventCount15,
  isBirthright15Campaign,
  playerControls,
  type Birthright15Campaign,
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

/** Council may retire an entire prefix between two worker replies. Locate
 * new events by cumulative position even when the retained list shrinks. */
function newCourtEvents(prev: StoredCampaign, next: Birthright15Campaign) {
  const before = isBirthright15Campaign(prev) ? courtEventCount15(prev) : 0;
  const start = Math.max(0, before - (next.courtActions15?.checkpoint?.eventOffset ?? 0));
  return next.courtActions15?.events.slice(start) ?? [];
}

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
  return newCourtEvents(prev, next).some(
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
        newCourtEvents(prev, next).some((e) =>
          ['battle-policy', 'battle-save', 'battle-auto', 'battle-complete', 'adventure-enable', 'adventure-policy'].includes(
            e.request.kind,
          ),
        ))) ||
    endsPlayerRound(prev, next, scenario)
  );
}
