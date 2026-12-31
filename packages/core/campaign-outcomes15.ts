import { itemEmpirePoints15 } from './strategic-items15';
/** Strategic outcomes over the current world; no numeric legacy accounts, RNG or rewards. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import { domainSurvives, survivalAssets } from './domains';
import { rulingRegent } from './regents';
import { characterDeceased15 } from './character-lifecycle15';
import { survivingLieutenant15 } from './intelligence15';
import { relationsFor } from './selectors';
import { findById } from './immutable-data';
import { empireTarget15, type EmpireScore15 } from './campaign-outcomes-state15';

export { empireTarget15 } from './campaign-outcomes-state15';

/** Same original-owner exclusions for actual scoring and prospective title valuation. */
export function conquestPremium15(sc: Scenario, realmId: string) {
  const excluded = sc.victory.excludedBonusRealms?.includes(realmId);
  const lesser = sc.initial.provinces.some(
    (p) => p.owner === realmId && sc.victory.conquestPoints?.[p.id] === 2,
  );
  return (provinceId: string) => {
    const bonus = sc.victory.conquestPoints?.[provinceId] ?? 0;
    return excluded || (lesser && bonus === 2) ? 0 : bonus;
  };
}
export function empireScore15(s: State, sc: Scenario, realmId = s.playerRealm): EmpireScore15 {
  const score: EmpireScore15 = {
    sovereign: 0,
    vassals: 0,
    fullAlliances: 0,
    permissiveAlliances: 0,
    conquest: 0,
    total: 0,
  };
  const bonus = conquestPremium15(sc, realmId);
  const relations = relationsFor(s.treaties, realmId);
  for (const p of s.provinces) {
    if (p.owner === realmId) {
      score.sovereign += 3;
      score.conquest += bonus(p.id);
    } else if (!findById(s.realms, p.owner)?.eliminated) {
      const t = relations.get(p.owner);
      if (t?.kind === 'vassal' && t.vassal === p.owner) score.vassals += 3;
      else if (t?.kind === 'alliance' || t?.kind === 'vassal') score.fullAlliances += 2;
      else if (t?.kind === 'pact') score.permissiveAlliances++;
    }
  }
  const relics = itemEmpirePoints15(s,realmId);
  if (relics) score.relics = relics;
  score.total =
    score.sovereign +
    score.vassals +
    score.fullAlliances +
    score.permissiveAlliances +
    score.conquest + relics;
  return score;
}

/** After a complete command, never within a response, Council scene or frozen settlement. */
export function campaignOutcomeBoundary15(s: State): boolean {
  const p = s.courtActions15?.state;
  return (
    !!p &&
    s.seasonFlow?.phase === 'actions' &&
    !p.awaitingMaintenance &&
    !p.orders.some((o) => o.status === 'reserved' || o.status === 'committed') &&
    !p.maintenance?.boundaries.some((m) => m.stage !== 'closed') &&
    !s.regency15?.state.boundary &&
    !(s.eventOptions.gorgonPlot && s.pendingGorgonScenes.length > 0)
  );
}

/** Legal character-death producers supply this fact from their own Court event.
 * This hook is not a player command; Court assassination supplies a replayed death record. */
export type CampaignDeathFact15 = { realmId: string; characterId: string; sourceEventId: string };
export function campaignOutcomeDecision15(s: State, sc: Scenario, death?: CampaignDeathFact15) {
  if (!death) {
    const fact = s.courtActions15?.state.intelligence?.deaths.find((d) =>
      d.ruler && d.realmId === s.playerRealm && !(d.successionVersion === 2 && d.successorId));
    if (fact) death = { ...fact, sourceEventId: fact.id };
  }
  const assets = survivalAssets(s);
  const eliminated = s.realms
    .filter((r) => {
      const def = findById(sc.realms, r.id);
      if (r.eliminated || r.lieutenantOf || r.incorporatedInto ||
          ['special', 'inactive'].includes(def?.domainType ?? '') || r.behavior === 'monsters')
        return false;
      // Some independent institutions have a registered ruler but no map
      // deployment. A recorded death ends that authority. Check even passive
      // estates, which can lose their last province after the ruler dies.
      if (!assets.landed.has(r.id)) {
        const ruler = r.regentId ?? def?.regent.id;
        if ((!ruler || characterDeceased15(s, ruler)) &&
            !survivingLieutenant15(s, sc, r.id, ruler ?? '')) return true;
      }
      return r.controller !== 'passive' && !domainSurvives(s, sc, r.id, assets);
    })
    .map((r) => r.id)
    .sort();
  const recordedDeath = death && s.courtActions15?.state.intelligence?.deaths.some((d) =>
    d.ruler && d.realmId === death.realmId && d.characterId === death.characterId && d.id === death.sourceEventId);
  if (
    death &&
    (!death.sourceEventId || (!recordedDeath && death.characterId !== rulingRegent(sc, death.realmId, s)?.id))
  )
    throw Error('A regent-death outcome requires a legal producer and the actual current ruler');
  const defeated =
    !!findById(s.realms, s.playerRealm)?.eliminated ||
    eliminated.includes(s.playerRealm);
  const record = death && s.courtActions15?.state.intelligence?.deaths.find((d) =>
    d.id === death.sourceEventId && d.characterId === death.characterId && d.realmId === death.realmId);
  const succeeded = record?.successionVersion === 2 && record.successorId &&
    !characterDeceased15(s,record.successorId) && rulingRegent(sc,record.realmId,s)?.id === record.successorId;
  const dead = death?.realmId === s.playerRealm && !succeeded;
  const rulerId = dead ? death!.characterId : rulingRegent(sc,s.playerRealm,s)?.id;
  const score = empireScore15(s, sc);
  const target = empireTarget15(s.difficulty);
  const kind =
    defeated || dead
      ? ('defeat' as const)
      : sc.victory.metric === 'empire-points' && !s.crowned && score.total >= target
        ? ('victory' as const)
        : null;
  return {
    eliminated,
    result:
      kind && rulerId && s.outcome === 'ongoing'
        ? {
            kind,
            reason: dead
              ? ('regent-death' as const)
              : defeated
                ? ('domain-eliminated' as const)
                : ('empire' as const),
            realmId: s.playerRealm,
            rulerId,
            score,
            target,
            difficulty: s.difficulty,
          }
        : null,
  };
}

/** Called only by an existing journaled Court transition, also reconstructed on a private replay shadow. */
export function reduceCampaignOutcome15(
  s: State,
  sc: Scenario,
  eventId: string,
  kind: 'campaign-outcome' | 'continue-empire',
  death?: CampaignDeathFact15,
) {
  if (!campaignOutcomeBoundary15(s))
    throw Error('Campaign outcomes require a completed action/settlement boundary');
  if (kind === 'continue-empire') {
    const result = s.campaignOutcomes15?.results.at(-1);
    if (
      s.outcome !== 'victory' ||
      result?.kind !== 'victory' ||
      s.campaignOutcomes15!.continuations.some((c) => c.resultId === result.id)
    )
      throw Error('Only the completed player victory may continue as Emperor');
    s.campaignOutcomes15!.continuations.push({
      id: eventId,
      resultId: result.id,
      season: s.turn,
      round: s.domainTurn!.round,
    });
    s.outcome = 'ongoing';
    s.crowned = true;
    return;
  }
  if (s.outcome !== 'ongoing') throw Error('This campaign already has a terminal result');
  const decision = campaignOutcomeDecision15(s, sc, death);
  if (!decision.eliminated.length && !decision.result) throw Error('No new strategic outcome');
  s.campaignOutcomes15 ??= { version: 1, results: [], continuations: [], eliminations: [] };
  for (const realmId of decision.eliminated) {
    s.realms.find((r) => r.id === realmId)!.eliminated = true;
    s.campaignOutcomes15.eliminations.push({ id: eventId, realmId, season: s.turn });
  }
  if (decision.result) {
    s.campaignOutcomes15.results.push({
      ...decision.result,
      id: eventId,
      season: s.turn,
      round: s.domainTurn!.round,
    });
    s.outcome = decision.result.kind;
    s.victoryTarget = decision.result.target;
    if (s.outcome === 'victory') s.crowned = true;
  }
}
