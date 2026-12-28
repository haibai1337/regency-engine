import type { Campaign, Command, Scenario } from './schema';
import { planNextAI } from './ai';
import { commandRealm } from './fealty';
import { commandCost } from './validation';
import { usesPCDomainActions } from './domain-actions';
import { dmControls } from './dm-toolkit-state';

/** Legacy campaigns retain their normal command/season resolver and saved player identity. */
export function autoplayCommand(s: Campaign, sc: Scenario, paidActions = false): { actor: string; command: Command } {
  if (s.outcome !== 'ongoing') throw Error('Autoplay stops at the campaign result');
  const actor = s.pendingDomainAction
    ? commandRealm(s, sc)
    : s.seasonFlow?.phase === 'actions'
      ? (s.domainTurn?.order[s.domainTurn.cursor] ?? commandRealm(s, sc))
      : commandRealm(s, sc);
  let command: Command;
  if (s.eventOptions.gorgonPlot && s.pendingGorgonScenes[0])
    return {
      actor: s.playerRealm,
      command: { type: 'AcknowledgeCampaignScene', stage: s.pendingGorgonScenes[0] },
    };
  if (s.pendingEvents.some((e) => e.realmId === actor))
    return {
      actor,
      command: {
        type: 'ResolveEvent',
        choice: s.realms.find((r) => r.id === actor)!.treasury >= 4 ? 'relief' : 'decline',
      },
    };
  if (s.seasonFlow?.phase === 'council') command = { type: 'CompleteCouncil' };
  else if (s.seasonFlow?.phase === 'maintenance')
    command = {
      type: s.seasonFlow.maintenance?.stage === 'collected' ? 'SelectActions' : 'CollectTaxes',
    };
  else if (s.pendingDomainAction) command = { type: 'RespondDomainAction', regency: 0 };
  else {
    // Same bounded free-order allowance as the existing legacy scheduler, not a turn cap.
    let free = 0;
    for (let i = s.history.length - 1; i >= 0; i--) {
      const h = s.history[i]!;
      if (h.turn !== s.turn) break;
      if (h.actor !== actor) continue;
      if (h.command.type === 'AutoplayStep' || (paidActions && h.command.type === 'SetRealmControl')) continue;
      if (
        h.command.type === 'HoldAction' ||
        ((paidActions || !dmControls(s, actor)) && commandCost(s, sc, h.command, actor).actions > 0)
      )
        break;
      free++;
    }
    command = (free < 4 ? planNextAI(s, sc, actor, paidActions)?.command : null) ?? {
      type: usesPCDomainActions(sc) ? 'HoldAction' : 'EndTurn',
    };
  }
  return { actor, command };
}
