/** Original event engine, executed inside one existing Court transaction before Maintenance. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import type { CharacterOverlays35 } from './character-sheets';
import type { CourtRequest15 } from './court-actions-state15';
import type { RegencyRequest15 } from './regency15';
import { regencyResources15 } from './regency15';
import { goldFromLegacyGB, goldUnits, regencyPoints } from './quantities';
import { strategicEvents, treasuryIncidents, type OriginalEventHooks } from './strategic-events';
import { gorgonDiplomacyBlocked15, seasonalDiplomacy } from './diplomacy';
import { playerControls } from './fealty';
import { incorporateDomain15, refreshTitlePermissions15 } from './fealty15';
import { refreshOccupations } from './warfare';
import { refreshPoliticalMilitary15 } from './politics15';
import { expireRealmEffects15 } from './trade-magic15';

export function reduceCampaignEvents15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  request: CourtRequest15,
  eventId: string,
  finance: (id: string, request: RegencyRequest15) => void,
): boolean {
  if (!['campaign-events', 'campaign-options', 'campaign-scene'].includes(request.kind))
    return false;
  const cp = s.courtActions15!.state;
  cp.campaignEvents ??= { version: 1, boundaries: [], takeovers: [] };
  if (request.kind === 'campaign-options') {
    if (request.gorgonAnuireDiplomacy !== undefined) {
      if (!request.gorgonAnuireDiplomacy && cp.orders.some(o =>
        (o.status === 'reserved' || o.status === 'committed') &&
        o.order.kind === 'diplomacy' &&
        gorgonDiplomacyBlocked15({ ...s, gorgonAnuireDiplomacy: false }, o.authorization.realmId, o.order.targetRealmId)
      )) throw Error('Finish the pending negotiation with the Gorgon before changing this option.');
      s.gorgonAnuireDiplomacy = request.gorgonAnuireDiplomacy;
    }
    if (request.options) s.eventOptions = { ...request.options };
    if (request.difficulty) s.difficulty = request.difficulty;
    if (s.ruleset === 'ENHANCED' && request.expireIdleWars !== undefined) {
      if (request.expireIdleWars) {
        // A switch during the action rounds cannot make the partial season count.
        s.expireIdleWarsFrom ??= s.turn + (s.seasonFlow?.phase === 'actions' ? 1 : 0);
      } else {
        delete s.expireIdleWarsFrom;
        delete cp.idleWars;
      }
    }
    return true;
  }
  if (request.kind === 'campaign-scene') {
    if (s.pendingGorgonScenes[0] !== request.stage)
      throw Error('Acknowledge the first pending original campaign scene');
    s.pendingGorgonScenes.shift();
    return true;
  }
  if (request.kind !== 'campaign-events') return false;
  if (
    !cp.awaitingMaintenance ||
    s.seasonFlow?.phase !== 'council' ||
    s.turn < 2 ||
    cp.orders.some((o) => ['reserved', 'committed'].includes(o.status)) ||
    cp.maintenance?.boundaries.some((m) => m.stage !== 'closed') ||
    s.regency15!.state.boundary
  )
    throw Error(
      'Original campaign events require the completed three-round Council boundary before frozen Maintenance',
    );
  if (
    cp.campaignEvents.boundaries.some((x) => x.season === s.turn) ||
    s.lastCampaignEventTurn === s.turn
  )
    throw Error('This seasonal event phase has already completed');
  const boundary = {
    season: s.turn,
    eventId,
    resources: [] as NonNullable<typeof cp.campaignEvents>['boundaries'][number]['resources'],
  };
  cp.campaignEvents.boundaries.push(boundary);
  const deltas = new Map<string, bigint>();
  const hooks: OriginalEventHooks = {
    credit(realmId, goldGB, points, source) {
      if (!Number.isSafeInteger(points) || points < 0)
        throw Error('Invalid original event RP award');
      const gold = goldFromLegacyGB(Math.abs(goldGB));
      boundary.resources.push({
        realmId,
        source,
        goldCredit: goldGB >= 0 ? gold : goldUnits(0n),
        goldDebit: goldGB < 0 ? gold : goldUnits(0n),
        rpCredit: regencyPoints(BigInt(points)),
      });
      deltas.set(realmId, (deltas.get(realmId) ?? 0n) + (goldGB < 0 ? -gold : gold));
    },
    availableGold: (id) => regencyResources15(s, id).goldAvailable + (deltas.get(id) ?? 0n),
    takeover(gorgon, target) {
      if (playerControls(s, sc, target) || playerControls(s, sc, gorgon))
        throw Error('Plot cannot absorb a player-controlled domain');
      if (
        s.regency15!.state.reservations.some(
          (r) => r.realmId === target && ['reserved', 'committed'].includes(r.status),
        )
      )
        return false;
      const assets = [...s.holdings, ...s.armies, ...(s.fortifications ?? []), ...(s.ports ?? [])]
        .filter((a) => a.realmId === target)
        .flatMap((a) => ('units' in a ? [a.id, ...a.units.map((u) => u.id)] : [a.id]));
      incorporateDomain15(s, sc, b, gorgon, target, eventId, false, goldUnits(0n), true);
      cp.campaignEvents!.takeovers.push({
        season: s.turn,
        realmId: gorgon,
        targetRealmId: target,
        assetIds: assets,
      });
      return true;
    },
  };
  expireRealmEffects15(s);
  // Existing pre-event seasonal bookkeeping stays before the unchanged 0–17/plot/spawn sequence.
  seasonalDiplomacy(s, sc);
  treasuryIncidents(s, sc, hooks);
  strategicEvents(s, sc, hooks);
  const takeover = cp.campaignEvents.takeovers.find((x) => x.season === s.turn);
  const report = s.log
    .filter((e) => e.turn === s.turn && e.code === 'event.gorgon-plot' && e.data.stage === 3)
    .at(-1);
  if (report) {
    if (takeover)
      Object.assign(report.data, {
        target: takeover.targetRealmId,
        provinces:
          s.courtActions15!.state.incorporations?.find((x) => x.orderId === eventId)?.provinceIds
            .length ?? 0,
      });
    else report.data.absorbed = false;
  }
  refreshOccupations(s, sc);
  refreshPoliticalMilitary15(s, sc, b);
  refreshTitlePermissions15(s, sc, b);
  if (boundary.resources.length)
    finance(`inc5-${eventId}-events`, {
      kind: 'campaign-resources',
      boundaryId: eventId,
      resources: boundary.resources,
    });
  // Original automatic NPC top-ups/conversion are not part of the approved 1.5 economy.
  // All resulting armies enter the ordinary frozen Maintenance/support calculation below.
  return true;
}
