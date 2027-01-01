/** Production entry points over the Increment 4–8 journals. No legacy numeric dispatch. */
import { z } from 'zod';
import type { Birthright15Campaign as State, StoredCampaign, Scenario } from './schema';
import { birthright15CampaignCodec, campaignEventOptionsSchema, campaignDifficultySchema,
} from './schema';
import { createBirthright15Foundation, type Birthright15NewGameOptions } from './engine';
import {
  references35,
  validateCharacterOverlays35,
  type CharacterOverlays35,
} from './character-sheets';
import { initializeRegency15, validateRegencyState15, applyRegency15, regencyResources15 } from './regency15';
import {
  applyCourtAction15,
  checkpointCampaign15,
  initializeCourtActions15,
  previewCourtRequest15,
  validateCourtActions15,
} from './court-actions15';
import { courtRequest15Codec } from './court-actions-state15';
import { courtResponder15 } from './regency-bidding15';
import { adventureCourtRequests15 } from './adventure-campaign-state15';
import { tacticalRequests15 } from './warfare-state15';
import { maintenanceBoundary15, continueMaintenance15, maintenanceRecommendation15,
} from './maintenance15';
import { rulingRegent } from './regents';
import { planOriginalNPC15 } from './original-npc-ai15';
import { economicAccountKind15 } from './economy15';
import type { RegencyAuthorization15 } from './regency-state15';
import { regencyQuantityCodec } from './quantities';
import { maintenancePlan15Codec } from './maintenance-state15';
import { playerControls } from './fealty';
import { campaignOutcomeBoundary15, campaignOutcomeDecision15 } from './campaign-outcomes15';
import { changedToolkit } from './dm-toolkit';
import { toolkitState, realmControlMode } from './dm-toolkit-state';
import { courtEventCount15, validateCampaignShape15 } from './journal-sharing15';

/** Opt in through the standing policy only with two full prices and a campaign
 * reserve. Maintenance rechecks qualification and actual funds after payroll. */
export function npcGrowthPolicy15(s: State, realmId: string) {
  const resources = s.regency15?.state;
  const ruler = resources?.rulers.find(r => r.realmId === realmId);
  const score = resources?.bloodlines.find(b => b.characterId === ruler?.characterId)?.currentScore;
  if (!score || s.courtActions15?.state.maintenance?.boundaries.at(-1)?.defaults.some(d => d.realmId === realmId))
    return false;
  return regencyResources15(s, realmId).availableForNewObligations >= 2n * (score + 1n) + 10n;
}

export function maintenanceChoiceRealm15(s: State, sc: Scenario): string | null {
  const m = maintenanceBoundary15(s);
  return m?.stage === 'funding'
    ? (m.policies.find(
        (p) =>
          p.mode !== 'basic' &&
          playerControls(s, sc, p.realmId) &&
          !m.plans.some((a) => a.authorization.realmId === p.realmId),
      )?.realmId ?? null)
    : null;
}
/** The saved root player is unchanged; controlled domains act only in their own slots/windows. */
export function playerCommandRealm15(s: State, sc: Scenario): string {
  const battle = s.courtActions15?.state.military?.tactical?.pending;
  if (battle) return battle.realmId;
  const funding = maintenanceChoiceRealm15(s, sc);
  if (funding) return funding;
  const o = s.courtActions15?.state.orders.find(
    (o) => o.status === 'reserved' || o.status === 'committed',
  );
  const response =
    o?.status === 'committed' ? courtResponder15(o) : null;
  if (response && playerControls(s, sc, response)) return response;
  if (o && playerControls(s, sc, o.authorization.realmId)) return o.authorization.realmId;
  const current = s.domainTurn?.order[s.domainTurn.cursor];
  return current && playerControls(s, sc, current) ? current : (toolkitState(s)?.focusRealm ?? s.playerRealm);
}
/** Read-only continuation boundary shared by UI batching; it grants no order permission. */
export function canAdvanceOther15(s: State, sc: Scenario): boolean {
  if (s.outcome !== 'ongoing' || s.adventureHealth15?.pending || s.adventureRun15?.pending) return false;
  const p = s.courtActions15?.state;
  if (!p || p.awaitingMaintenance || p.military?.tactical?.pending) return false;
  const pending = p.orders.find((o) => o.status === 'reserved' || o.status === 'committed');
  if (pending) {
    const responder =
      pending.status === 'committed'
        ? courtResponder15(pending)
        : null;
    return !playerControls(s, sc, responder ?? pending.authorization.realmId);
  }
  const actor = s.domainTurn?.order[s.domainTurn.cursor];
  return !!actor && !playerControls(s, sc, actor);
}
/** Keep every committed movement and important political result visible between worker replies. */
export function hasForeignDevelopment15(before: State, after: State): boolean {
  const old = before.courtActions15!.state,
    next = after.courtActions15!.state;
  return (
    (next.military?.reports ?? [])
      .slice(old.military?.reports.length ?? 0)
      .some((r) =>
        [
          'march', 'travel', 'withdraw', 'muster', 'besiege', 'encounter', 'controller-march',
          'native-muster', 'chalice-muster', 'occupy-own', 'pillage', 'summon', 'transport',
        ].includes(r.kind),
      ) ||
    next.orders.some(
      (o, i) =>
        o !== old.orders[i] &&
        o.status === 'completed' &&
        ['declare-war', 'diplomacy', 'investiture'].includes(o.order.kind) &&
        (old.orders[i]?.id === o.id ? old.orders[i] : old.orders.find((p) => p.id === o.id))
          ?.status !== 'completed',
    )
  );
}

export const playerCommand15Codec = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('SetRealmControl'), realmId: z.string(), mode: realmControlMode.optional(),
  }),
  z.strictObject({ type: z.literal('ContinueEmpire15') }),
  z.strictObject({ type: z.literal('SetCampaignOptions'), eventOptions: campaignEventOptionsSchema.optional(), difficulty: campaignDifficultySchema.optional(),
    gorgonAnuireDiplomacy: z.boolean().optional(),
    expireIdleWars: z.boolean().optional(),
  }),
  z.strictObject({ type: z.literal('AcknowledgeCampaignScene'), stage: z.number().int().min(1).max(3),
  }),
  z.strictObject({
    type: z.literal('CompleteCouncil15'),
    adventures: z.union([z.literal(false), adventureCourtRequests15[0].pick({ catalog: true, proof: true })]).optional(),
    battleCards: tacticalRequests15[0].shape.cards,
  }),
  z.strictObject({ type: z.literal('Court15'), request: courtRequest15Codec }),
  z.strictObject({ type: z.literal('AdvanceOther15') }),
  z.strictObject({ type: z.literal('AutoplayStep15') }),
  z.strictObject({ type: z.literal('BeginMaintenance15') }),
  z.strictObject({ type: z.literal('ContinueMaintenance15') }),
  z.strictObject({ type: z.literal('CollectTaxes15') }),
  z.strictObject({ type: z.literal('SelectActions15') }),
  z.strictObject({
    type: z.literal('Sacrifice15'),
    points: regencyQuantityCodec,
    confirmed: z.literal(true),
  }),
  z.strictObject({ type: z.literal('FundingDraft15'), plan: maintenancePlan15Codec }),
  z.strictObject({
    type: z.literal('Management15'),
    policy: birthright15CampaignCodec.shape.playerManagement15.unwrap(),
  }),
]);
export type PlayerCommand15 = z.output<typeof playerCommand15Codec>;
/** One decision over the live checkpoint. Running/paused status belongs to the UI session;
 * each delegated response/selector records its authority in the existing replay journal. */
export function autoplayCommand15(s: State, sc: Scenario): PlayerCommand15 {
  if (s.outcome !== 'ongoing') throw Error('Autoplay stops at the campaign result');
  const battle = s.courtActions15?.state.military?.tactical?.pending;
  if (battle)
    return {
      type: 'Court15',
      request: {
        kind: 'battle-auto',
        authorization: playerAuthorization15(s, sc),
        engagementId: battle.engagementId,
        fingerprint: battle.fingerprint,
      },
    };
  if (s.eventOptions.gorgonPlot && s.pendingGorgonScenes[0])
    return { type: 'AcknowledgeCampaignScene', stage: s.pendingGorgonScenes[0] };
  if (s.seasonFlow?.phase === 'council') return { type: 'CompleteCouncil15' };
  if (s.seasonFlow?.phase === 'maintenance') {
    const m = maintenanceBoundary15(s);
    if (m?.stage === 'frozen') return { type: 'CollectTaxes15' };
    const realmId = maintenanceChoiceRealm15(s, sc);
    if (realmId) return { type: 'Court15', request: {
      kind: 'maintenance-decide', plan: maintenanceRecommendation15(s, sc, realmId),
    },
      };
    return { type: 'SelectActions15' };
  }
  if (s.courtActions15?.state.awaitingMaintenance) return { type: 'BeginMaintenance15' };
  return { type: 'AutoplayStep15' };
}
export const isBirthright15Campaign = (s: StoredCampaign): s is State =>
  s.domainRules?.id === 'birthright-1.5';
export function playerAuthorization15(
  s: State,
  sc: Scenario,
  characterId?: string,
  realmId = playerCommandRealm15(s, sc),
): RegencyAuthorization15 {
  const mode = s.playerManagement15?.mode ?? 'expert';
  return {
    realmId,
    characterId: characterId ?? rulingRegent(sc, realmId, s)!.id,
    mode,
    kind: ({ basic: 'selected-policy', advanced: 'confirmation', expert: 'order' } as const)[mode],
    reference: 'player-interface',
  };
}
export function createBirthright15Campaign(
  sc: Scenario,
  realmId: string,
  b: CharacterOverlays35,
  options: Birthright15NewGameOptions = {},
  mode: 'basic' | 'advanced' | 'expert' = 'advanced',
  history: 'recent' | 'full' = 'recent',
): State {
  validateCharacterOverlays35(b, sc, options.overlays ?? references35(b));
  const s = initializeRegency15(
    createBirthright15Foundation(sc, realmId, { ...options, overlays: references35(b) }),
    sc,
  );
  s.playerManagement15 = { version: 1, mode, payroll: 'gold-first', growth: false };
  if (history === 'full') s.fullHistory15 = true;
  return s;
}
/** Each accepted step remains an existing validated Court transition. IDs derive only from saved history. */
function executePlayerCommandBody15(
  s: State,
  sc: Scenario,
  actor: string,
  b: CharacterOverlays35,
  input: unknown,
): State {
  if (actor !== s.playerRealm) throw Error('Only the player may issue interface commands');
  validateCharacterOverlays35(b, sc, s.domainRules.overlays);
  validateCampaignShape15(s);
  try {
    z.encode(playerCommand15Codec, input as PlayerCommand15);
  } catch {
    throw Error(
      'This command has no authorized Birthright 1.5 adapter or contains invalid fields. Legacy numeric commands remain guarded.',
    );
  }
  const cmd = input as PlayerCommand15;
  if (
    s.courtActions15?.state.military?.tactical?.pending &&
    !(
      cmd.type === 'Court15' &&
      ['battle-save', 'battle-complete', 'battle-auto'].includes(cmd.request.kind)
    )
  )
    throw Error('Resolve the pending battle first. Auto-resolution remains available.');
  // The preceding round's autosave still includes its command. Seal that
  // season before the first transaction of the following Council.
  if (s.playerManagement15 && s.seasonFlow?.phase === 'council') s = checkpointCampaign15(s, sc, b);
  if (!s.playerManagement15)
    throw Error(
      'This headless/foundation save has no player-flow activation. Start an explicit Birthright 1.5 campaign; no automatic migration is available.',
    );
  const step = (state: State, request: z.output<typeof courtRequest15Codec>) =>
    applyCourtAction15(
      state,
      sc,
      b,
      `ui-${state.turn}-${courtEventCount15(state)}`,
      request,
    );
  if (cmd.type === 'SetRealmControl') {
    if (s.outcome !== 'ongoing') throw Error('The campaign has ended');
    changedToolkit(s, sc, cmd.realmId, cmd.mode);
    if (!s.courtActions15) return { ...s, dmToolkit: changedToolkit(s, sc, cmd.realmId, cmd.mode) };
    return step(s, { kind: 'toolkit-control', realmId: cmd.realmId, mode: cmd.mode });
  }
  if (cmd.type === 'ContinueEmpire15') {
    if (!s.courtActions15) throw Error('No completed campaign victory');
    return step(s, { kind: 'continue-empire' });
  }
  if (s.outcome !== 'ongoing')
    throw Error('The campaign has ended; choose Continue Empire or begin another reign');
  const beginMaintenance = (state: State) => {
    const policy = state.playerManagement15!;
    return step(state, {
      kind: 'maintenance-begin',
      policies: state.realms
        .filter((r) => economicAccountKind15(r, sc, state) === 'ordinary')
        .map(({ id: realmId }) => ({
          realmId,
          mode: playerControls(state, sc, realmId) ? policy.mode : 'basic',
          payroll: playerControls(state, sc, realmId) ? policy.payroll : 'gold-first',
          growth: playerControls(state, sc, realmId) ? policy.growth :
            !!sc.originalStrategicAI && npcGrowthPolicy15(state, realmId),
          reference: playerControls(state, sc, realmId)
            ? 'player-standing-policy'
            : 'npc-maintenance-policy',
        })),
    });
  };
  const scenePending = (state: State) =>
    state.eventOptions.gorgonPlot && state.pendingGorgonScenes.length > 0;
  const finishEventPresentation = (state: State) =>
    state.seasonFlow?.phase === 'council' &&
    state.courtActions15?.state.awaitingMaintenance &&
    state.lastCampaignEventTurn === state.turn &&
    !scenePending(state)
      ? beginMaintenance(state)
      : state;
  if (cmd.type === 'SetCampaignOptions') {
    if (!s.courtActions15)
      return {
        ...s,
        ...(cmd.gorgonAnuireDiplomacy !== undefined ? { gorgonAnuireDiplomacy: cmd.gorgonAnuireDiplomacy } : {}),
        ...(cmd.expireIdleWars !== undefined && s.ruleset === 'ENHANCED'
          ? { expireIdleWarsFrom: cmd.expireIdleWars ? s.turn : undefined } : {}),
        eventOptions: { ...(cmd.eventOptions ?? s.eventOptions) },
        difficulty: cmd.difficulty ?? s.difficulty,
      };
    return finishEventPresentation(
      step(s, { kind: 'campaign-options', options: cmd.eventOptions, difficulty: cmd.difficulty,
        gorgonAnuireDiplomacy: cmd.gorgonAnuireDiplomacy,
        expireIdleWars: cmd.expireIdleWars }),
    );
  }
  if (cmd.type === 'AcknowledgeCampaignScene') {
    if (!s.courtActions15) throw Error('No pending campaign scene');
    return finishEventPresentation(step(s, { kind: 'campaign-scene', stage: cmd.stage }));
  }
  if (cmd.type === 'CompleteCouncil15') {
    if (
      s.seasonFlow?.phase === 'council' &&
      s.courtActions15?.opening.maintenanceFirst &&
      s.courtActions15.state.awaitingMaintenance
    ) {
      const next = s.lastCampaignEventTurn === s.turn ? s : step(s, { kind: 'campaign-events' });
      return scenePending(next) ? next : beginMaintenance(next);
    }
    if (
      s.seasonFlow?.phase !== 'council' ||
      !s.seasonFlow.initialCouncil ||
      s.turn !== 1 ||
      s.courtActions15 ||
      s.domainTurn ||
      s.regency15?.events.length
    )
      throw Error('An initial or parked seasonal Council is required');
    // This explicit Council decision performs the previously missing legal handoff.
    const n = structuredClone(s);
    n.seasonFlow = { phase: 'actions', transitionId: s.seasonFlow.transitionId };
    let next = initializeCourtActions15(n, sc, b, true);
    next = step(next, { kind: 'enable-commerce', authorization: playerAuthorization15(next, sc) });
    next = step(next, { kind: 'enable-politics', authorization: playerAuthorization15(next, sc) });
    const authorization = playerAuthorization15(next, sc);
    if (cmd.adventures === false)
      next = step(next, { kind: 'adventure-policy', authorization, enabled: false });
    else if (cmd.adventures)
      next = step(next, { kind: 'adventure-enable', authorization, ...cmd.adventures });
    if (cmd.battleCards)
      next = step(next, { kind: 'battle-policy', authorization, enabled: true, battleVersion: 8, cards: cmd.battleCards });
    return beginMaintenance(next);
  }
  if (cmd.type === 'Management15') {
    validateRegencyState15(s, sc, false, b);
    validateCourtActions15(s, sc, b);
    const m = maintenanceBoundary15(s);
    if (m && m.stage !== 'closed')
      throw Error('Current Maintenance policies are frozen; finish its saved decision first');
    return { ...s, playerManagement15: structuredClone(cmd.policy) };
  }
  if (!s.courtActions15?.state.commerce || !s.courtActions15.state.politics)
    throw Error('Complete the initial Council before issuing domain orders');
  if (scenePending(s)) throw Error('Acknowledge the pending campaign scene before continuing');
  if (cmd.type === 'FundingDraft15') {
    validateRegencyState15(s, sc, false, b);
    validateCourtActions15(s, sc, b);
    const m = maintenanceBoundary15(s);
    if (
      !m ||
      m.stage !== 'funding' ||
      !playerControls(s, sc, cmd.plan.authorization.realmId) ||
      cmd.plan.authorization.characterId !== rulingRegent(sc, cmd.plan.authorization.realmId, s)!.id
    )
      throw Error("A funding draft requires this player's current paused Maintenance");
    return {
      ...s,
      playerManagement15: {
        ...s.playerManagement15,
        fundingDraft: { boundaryId: m.id, plan: structuredClone(cmd.plan) },
      },
    };
  }
  if (cmd.type === 'Sacrifice15') {
    if (
      s.courtActions15.state.awaitingMaintenance ||
      s.courtActions15.state.orders.some((o) => o.status === 'committed')
    )
      throw Error(
        'Finish the current response window or frozen Maintenance before a separate resource order',
      );
    validateCourtActions15(s, sc, b);
    const authorization = {
      ...playerAuthorization15(s, sc),
      reference: 'explicit-player-sacrifice',
    };
    const resourceCount = (s.regency15!.opening.checkpoint?.eventOffset ?? 0) + s.regency15!.events.length;
    const next = applyRegency15(s, sc, b, `ui-resource-${s.turn}-${resourceCount}`, {
      kind: 'sacrifice',
      authorization,
      points: cmd.points,
    });
    validateCourtActions15(next, sc, b);
    return next;
  }
  if (cmd.type === 'Court15') {
    const r = cmd.request;
    if (!('authorization' in r) && r.kind !== 'maintenance-decide')
      throw Error('System transitions require the seasonal interface commands');
    const a =
      r.kind === 'maintenance-decide'
        ? r.plan.authorization
        : 'authorization' in r
          ? r.authorization
          : null;
    if (!a || !playerControls(s, sc, a.realmId))
      throw Error('Another domain must supply its own consent or response');
    if (
      [
        'enable-commerce',
        'npc-response',
        'diplomatic-response',
        'enable-politics',
        'freeze-commerce',
        'freeze-politics',
        'invalidate-occupation',
      ].includes(r.kind)
    )
      throw Error('This transition belongs to its existing system executor');
    return step(s, r);
  }
  // An original-AI decision and the action it selects form one journal event (8 Nov): the
  // action is planned exactly as the next step would plan it, from the decision's own result.
  const npcStep = (delegate: boolean) => {
    const plan = planOriginalNPC15(s, sc, b, delegate);
    if (plan.kind !== 'original-npc-intent') return step(s, plan);
    const action = planOriginalNPC15(previewCourtRequest15(s, sc, b, plan), sc, b, delegate);
    if (action.kind === 'original-npc-intent') return step(s, plan);
    return applyCourtAction15(
      s,
      sc,
      b,
      `ui-${s.turn}-${courtEventCount15(s)}`,
      action,
      plan,
    );
  };
  if (cmd.type === 'AdvanceOther15') return npcStep(false);
  if (cmd.type === 'AutoplayStep15') return npcStep(true);
  if (cmd.type === 'BeginMaintenance15') {
    if (s.courtActions15.opening.maintenanceFirst)
      throw Error('Dismiss Council to begin Maintenance');
    return beginMaintenance(s);
  }
  if (cmd.type === 'CollectTaxes15') {
    if (s.seasonFlow?.phase !== 'maintenance' || maintenanceBoundary15(s)?.stage !== 'frozen')
      throw Error('Collect Taxes requires uncollected Maintenance');
    // RP collection and Administrate retain their 1.5 timing; no payment or season advance.
    return step(step(s, { kind: 'maintenance-collect' }), { kind: 'maintenance-prepare' });
  }
  if (cmd.type === 'SelectActions15') {
    const m = maintenanceBoundary15(s);
    if (
      s.seasonFlow?.phase !== 'maintenance' ||
      !m ||
      !['collected', 'funding', 'paid', 'reconciled'].includes(m.stage)
    )
      throw Error('Collect Taxes before selecting Domain Actions');
    // Older saves may stop between their already-delivered collection and funding preparation.
    if (m.stage === 'collected') return step(s, { kind: 'maintenance-prepare' });
    if (maintenanceChoiceRealm15(s, sc))
      throw Error('Confirm each controlled domain funding plan before selecting Domain Actions');
    return continueMaintenance15(s, sc, b, 'ui-maintenance');
  }
  if (cmd.type === 'ContinueMaintenance15') {
    if (s.courtActions15.opening.maintenanceFirst)
      throw Error('Use Collect Taxes and Select Actions to complete interactive Maintenance');
    validateRegencyState15(s, sc, false, b);
    validateCourtActions15(s, sc, b);
    return continueMaintenance15(s, sc, b, 'ui-maintenance');
  }
  throw Error('Unavailable Birthright 1.5 command; legacy execution is guarded');
}

/** Automatic system handoff after the complete accepted command, never from quotes or load. */
export function executePlayerCommand15(
  s: State,
  sc: Scenario,
  actor: string,
  b: CharacterOverlays35,
  input: unknown,
): State {
  const next = executePlayerCommandBody15(s, sc, actor, b, input);
  const type = (input as PlayerCommand15).type;
  if (
    ['Management15', 'FundingDraft15', 'ContinueEmpire15'].includes(type) ||
    next.outcome !== 'ongoing' ||
    next.courtActions15?.state.military?.tactical?.pending ||
    !campaignOutcomeBoundary15(next)
  )
    return next;
  const decision = campaignOutcomeDecision15(next, sc);
  if (!decision.eliminated.length && !decision.result) return next;
  return applyCourtAction15(
    next,
    sc,
    b,
    `ui-outcome-${next.turn}-${courtEventCount15(next)}`,
    {
      kind: 'campaign-outcome',
    },
  );
}
