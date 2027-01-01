import { rescueReward } from './adventure-expeditions';
import { partyMembers } from './adventure-participant-state';
import { detachStackCharacter } from './army-stacks';
import { characterEditorAtRevision } from './character-editor-state';
import { validateLiveAdventureParticipantInputs } from './adventure-participant';
import { enableAdventureSites15, advanceAdventureSites15, adventureSiteProblem15 } from './adventure-sites15';
import { changedToolkit } from './dm-toolkit';
import { dmControls } from './dm-toolkit-state';
import { openPack15, initializeStrategicItems15, itemOpportunity15, modifyItemQuote15, reduceStrategicItem15, recordCrystalSight15 } from './strategic-items15';
/** Explicit Increment5 commands over the existing campaign, scheduler, RNG and RP journal. */
import { z } from 'zod';
import { reduceCampaignOutcome15, campaignOutcomeBoundary15 } from './campaign-outcomes15';
import { reduceCampaignEvents15 } from './campaign-events15';
import { advanceOriginalNPCIntent15 } from './original-npc-ai15';
import { rememberCampaign15, responsePolicy15 } from './npc-strategy15';
import { executeMilitary15, warProblem15, executeController15, controllerSlot15 } from './warfare15';
import { battleSides15, encounterEntries15, militaryRulesActive15, resolveEngagements15 } from './military-ordering15';
import { commitAutoOfficers15, commitTacticalOfficers15 } from './tactical-officers15';
import { autoBattle15 } from './auto-officers15';
import { autoFieldResolver15, fieldResolver15, checkTacticalCards, checkedCampaignReplay15, campaignBattleProjection15 } from './tactical-campaign15';
import { exportCombat } from './tactical-combat';
import { autoResolve } from './combat';
import { resolveMarch, refreshOccupations } from './warfare';
import { syncStackCharacters } from './army-stacks';
import { overlayFingerprint } from './overlay-fingerprint';
import { declarePCWar } from './diplomacy';
import { expireWarDeclarations } from './warfare';
import { expireIdleWars15 } from './war-activity15';
import {
  titleQuote15,
  isTitleOrder15,
  completeInvestiture15,
  incorporateDomain15,
  refreshTitlePermissions15,
} from './fealty15';
import { fealtyTo, nonLandedRegent, playerControls } from './fealty';
import {
  quoteDiplomacy15,
  resolveDiplomaticAgreement15,
  completeDiplomaticAssets15,
} from './diplomacy15';
import { breakAgreement } from './diplomacy';
import { diplomaticImprovementProblem15, revisedDiplomaticOffer15 } from './diplomacy-improve15';
import { npcDomainOpposition } from './domain-actions';
import { relation } from './selectors';
import { reduceMaintenance15 } from './maintenance15';
import {
  isPoliticalOrder15,
  quotePolitics15,
  resolvePolitics15,
  reducePoliticsRequest15,
  politicalResponseGroups15,
  refreshPoliticalMilitary15,
  markPoliticalOwnerOpportunity15,
  recordDemagoguePolitical15,
} from './politics15';
import { holdingContact15 } from './holding-status15';
import {
  isTradeMagicOrder15,
  quoteTradeMagic15,
  resolveTradeMagic15,
  reduceCommerceRequest15,
  leyResponders15,
  extensionResponseGroups15,
  expireRealmEffects15,
} from './trade-magic15';
import {
  courtActions15Codec,
  type Birthright15Campaign as State,
  type Scenario,
  type CourtActionsState15,
} from './schema';
import {
  courtRequest15Codec,
  courtProjection15Codec,
  courtEvent15Codec,
  courtQuote15,
  legalCourtSeat15,
  actionOrdinal15,
  palaceUpkeep15,
  courtCostProjection15,
  type CourtRequest15,
  type OriginalNPCIntent15,
  type CourtProjection15,
  type MilitaryVersion15,
  type DevelopmentOrder15,
  type DevelopmentQuote15,
} from './court-actions-state15';
import { initializeDomainTurn, nextDomainRound } from './domain-turn';
import { domainResponseOrder, rollDomainCheck } from './domain-actions';
import { compareIds } from './order';
import { recordIntelligence15, recordCharacterDeath15 } from './intelligence15';
import { deploymentIds15, refreshSpotting15 } from './spotting15';
import { openRecruitRoster15, recruitQuote15, recruitLieutenant15 } from './lieutenants15';
import { applySettlement15 } from './adventure-settlement15';
import { recoverCharacters15, trainComputerActors15, advanceCharacter15, personalDraft15, writePersonal15 } from './character-advancement15';
import { currentEditorValues } from './character-editor';
import { adventureGear } from './adventure-gear';
import { personalPreparation15 } from './personal-magic15';
import { awardResolvedExperience15, orderProgress15 } from './character-experience15';
import { characterDeceased15 } from './character-lifecycle15';
import { campaignCharacter, rulingRegent } from './regents';
import { bloodSense15 } from './blood-abilities15';
import { sourcePotential } from './selectors';
import { holdingCapacityLimit } from './domains';
import {
  characterActor35,
  character35,
  casting35,
  skillRanks35,
  validateCharacterOverlays35,
  type CharacterOverlays35,
} from './character-sheets';
import { sameJSONForm } from './overlay-fingerprint';
import {
  applyRegencyBatch15,
  checkpointRegency15,
  maintenanceRegencyCursor15,
  regencyReplayCursor15,
  regencyOperationForRequest15,
  regencyResources15,
  validateRegencyState15,
  verifiedRegencyProjection15,
  type RegencyRequest15,
} from './regency15';
import type { RegencyAuthorization15, RegencyProjection15 } from './regency-state15';
import { appendFrozen, freezeData, frozenLookup, isFrozenAppend, isImmutableData, sameData, sameDefinedData } from './immutable-data';
import {
  adoptHistory15,
  courtEventCount15,
  courtJournalOpenings15,
  encodeCourtProjection15,
  forkCampaign15,
  forkOrder15,
  shareUnchanged15,
} from './journal-sharing15';
import { compactCourtEvidence15, compactCourtProjection15 } from './court-retention15';
import { goldUnits, goldFromGB, regencyPoints, type GoldUnits } from './quantities';
import {
  isStrategicOrder15,
  freeStrategicOrder15,
  quoteStrategic15,
  resolveStrategic15,
  resolveAssassination15,
  continueCastleConstruction15,
  strategicGrievance15,
} from './strategic-actions15';
import {
  economicForecast15,
  economicHoldingGroups15,
  trackReplayHoldings15,
  administrateQuote15,
  type EconomicOptions15,
  type EligibleInfrastructureCost15,
} from './economy15';

// Equality of JSON forms (bigint as decimal strings, key order ignored), as the former
// normalized canonical-JSON string comparison, without building either string.
// Exactly equal data (the usual case) has equal JSON forms and is recognized first.
const equal = (a: unknown, b: unknown) =>
  a === undefined || b === undefined ? a === b : sameData(a, b) || sameJSONForm(a, b);
const phase = (s: State) => {
  if (!s.domainTurn) throw new Error('Missing existing domain scheduler');
  return s.domainTurn;
};
const data = (s: State) => {
  if (!s.courtActions15) throw new Error('Explicit court/action initialization required');
  return s.courtActions15;
};
const projection = (s: State) => data(s).state;
const realm = (s: State, id: string) => {
  const r = s.realms.find((r) => r.id === id);
  if (!r) throw new Error('Unknown domain');
  return r;
};
function hasActionBudget(scenario: Scenario, r: State['realms'][number]) {
  const d = scenario.realms.find((d) => d.id === r.id);
  return (
    !r.eliminated &&
    r.controller !== 'passive' &&
    !r.lieutenantOf &&
    d?.domainType !== 'special' &&
    d?.domainType !== 'inactive'
  );
}
function ordinary(s: State, scenario: Scenario, id: string) {
  const r = realm(s, id),
    d = scenario.realms.find((d) => d.id === id);
  if (
    r.eliminated ||
    r.controller === 'passive' ||
    r.lieutenantOf ||
    d?.domainType === 'special' ||
    d?.domainType === 'inactive'
  )
    throw new Error('Domain has no independent action budget');
}
function actor(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  a: RegencyAuthorization15,
  ruler = false,
) {
  ordinary(s, scenario, a.realmId);
  const kinds = { basic: 'selected-policy', advanced: 'confirmation', expert: 'order' };
  if (kinds[a.mode] !== a.kind || !a.reference.trim())
    throw new Error('Explicit mode-appropriate authorization required');
  const c = characterActor35(b, scenario, s, a.realmId, a.characterId);
  if (!c.eligible) throw new Error(`Unauthorized actor: ${c.reason}`);
  if (ruler && rulingRegent(scenario, a.realmId, s)?.id !== a.characterId)
    throw new Error('Current ruler authorization required');
  // Independent sovereigns are not lieutenants merely because a deployment or candidate exists.
  if (
    s.realms.some(
      (r) =>
        r.id !== a.realmId &&
        !r.eliminated &&
        r.controller !== 'passive' &&
        !r.lieutenantOf &&
        rulingRegent(scenario, r.id, s)?.id === a.characterId,
    )
  )
    throw new Error('An independent ruler retains their own action budget');
}
function context(s: State, scenario: Scenario, b: CharacterOverlays35) {
  if (
    s.domainRules.id !== 'birthright-1.5' ||
    s.scenarioId !== scenario.id ||
    s.scenarioFingerprint !== scenario.fingerprint
  )
    throw new Error('Birthright1.5 scenario mismatch');
  if (!s.regency15) throw new Error('Explicit Increment4 resource initialization required');
  validateCharacterOverlays35(b, scenario, s.domainRules.overlays);
  if (b.characters?.version !== '1.2.0' || b.handlers?.version !== '1.2.0')
    throw new Error('Increment5 requires the installed reviewed1.2.0 overlays');
}
function activeOrders(s: State) {
  return projection(s).orders.filter((o) => o.status !== 'released');
}
function personalAvailable(s: State, id: string) {
  return !activeOrders(s).some(
    (o) =>
      o.quote.seasonIndex === s.turn &&
      o.quote.round === phase(s).round &&
      o.quote.personal &&
      !o.quote.dmControl &&
      (o.quote.characterId === id || (o.order.kind==='adventure-entrance' && partyMembers(o.order.participant).some(p=>p.id===id))),
  );
}
function currentSlot(s: State, id: string) {
  const p = phase(s);
  if (projection(s).awaitingMaintenance || p.order[p.cursor] !== id)
    throw new Error('Not this domain scheduler slot');
}
function opportunities(s: State, id: string) {
  const p = phase(s),
    orders = activeOrders(s).filter(
      (o) => !o.quote.dmControl && o.quote.realmId === id && o.quote.seasonIndex === s.turn && o.quote.round === p.round,
    );
  return {
    standard: realm(s, id).actions > 0 && !orders.some((o) => o.quote.standard),
    court: Array.from({ length: courtQuote15(s, id).extraActions }, (_, i) => i).filter(
      (i) => !orders.some((o) => o.quote.courtSlots.includes(i)),
    ),
  };
}
function group(s: State, holdingId: string) {
  const h = s.holdings.find((h) => h.id === holdingId);
  if (!h || h.destroyed) throw new Error('Holding no longer exists');
  const g = economicHoldingGroups15(s.holdings).find(
    (g) => g.realmId === h.realmId && g.provinceId === h.provinceId && g.type === h.type,
  )!;
  const records = s.holdings.filter(
    (x) =>
      x.realmId === h.realmId && x.provinceId === h.provinceId && x.type === h.type && !x.destroyed,
  );
  if (records.some((x) => x.contested || x.suppression15?.political || x.suppression15?.military))
    throw new Error('Restoration uses Increment7, not Rule growth');
  return { h, g, records };
}
function sourceActor(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  realmId: string,
  characterId: string,
) {
  return (
    characterActor35(b, scenario, s, realmId, characterId).eligible &&
    casting35(character35(b.characters!, characterId, s)).sourceRealmMagic
  );
}
/** Choose a signer for a proposed response, never repair a submitted command.
 * The ruler still authorizes NPC policy. Only a qualified mage can sign even
 * a zero-RP non-political Source response. Retain every already valid choice. */
export function responseAuthorization15(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  order: CourtProjection15['orders'][number],
  proposed: RegencyAuthorization15,
): RegencyAuthorization15 {
  const target = order.quote.targets[order.index];
  const { realmId, characterId } = proposed;
  if (order.quote.political || target?.holdingType !== 'source' ||
      target.responders[order.responseIndex] !== realmId ||
      sourceActor(s, scenario, b, realmId, characterId))
    return proposed;
  const ruler = rulingRegent(scenario, realmId, s)?.id;
  if (ruler && ruler !== characterId && sourceActor(s, scenario, b, realmId, ruler))
    return { ...proposed, characterId: ruler };
  for (const c of s.characters ?? []) {
    if (c.realmId !== realmId || c.role !== 'lieutenant' || !c.regentId ||
        !sourceActor(s, scenario, b, realmId, c.regentId)) continue;
    if (!s.realms.some((r) => r.id !== realmId && !r.eliminated && r.controller !== 'passive' &&
        !r.lieutenantOf && rulingRegent(scenario, r.id, s)?.id === c.regentId))
      return { ...proposed, characterId: c.regentId };
  }
  // The normal authorization and Source checks must still reject this request.
  return proposed;
}
function modifierGroups(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  target: DevelopmentQuote15['targets'][number],
  realmId: string,
  characterId: string,
) {
  if (target.holdingType === null) return [];
  if (target.holdingType === 'source' && !sourceActor(s, scenario, b, realmId, characterId))
    return [];
  return economicHoldingGroups15(s.holdings).filter(
    (g) =>
      g.realmId === realmId &&
      g.provinceId === target.provinceId &&
      g.activeLevel > 0n &&
      g.key !== target.groupKey &&
      (g.type === target.holdingType ||
        (['guild', 'temple'].includes(target.holdingType!) && g.type === 'law')),
  );
}
/** Every option represents one eligible group, regardless of how many original records it contains. */
export function responseHoldingGroups15(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  order: CourtProjection15['orders'][number],
  { realmId, characterId }: RegencyAuthorization15,
) {
  const { quote, index } = order;
  const target = quote.targets[index];
  if (!target || !target.responders.includes(realmId)) return [];
  return (quote.political ? politicalResponseGroups15(s, quote.political, realmId) : null) ??
    (quote.extension ? extensionResponseGroups15(s, quote.extension, realmId) : null) ??
    modifierGroups(s, scenario, b, target, realmId, characterId);
}
function holdingContacts15(holdings: State['holdings']) {
  const provinces = new Map<string, { all: Set<string>; sources: Set<string> }>();
  for (const h of holdings) {
    if (!holdingContact15(h)) continue;
    let rows = provinces.get(h.provinceId);
    if (!rows) provinces.set(h.provinceId, (rows = { all: new Set(), sources: new Set() }));
    rows.all.add(h.realmId);
    if (h.type === 'source') rows.sources.add(h.realmId);
  }
  return provinces;
}
function responders15(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  t: DevelopmentQuote15['targets'][number],
) {
  // Filter in realm order as before. Frozen lists keep an index across quotes,
  // mutable replay worlds need just one scan of the current target's contacts.
  const index = frozenLookup(s.holdings, holdingContacts15);
  const rows = index?.get(t.provinceId);
  const contacts = new Set(t.holdingType === 'source' ? rows?.sources : rows?.all);
  if (!index)
    for (const h of s.holdings)
      if (h.provinceId === t.provinceId && (t.holdingType !== 'source' || h.type === 'source') &&
          holdingContact15(h))
        contacts.add(h.realmId);
  if (t.holdingType !== 'source')
    for (const p of s.provinces) if (p.id === t.provinceId) contacts.add(p.owner);
  // Keep the original authority checks even for unconnected realms. A malformed
  // character reference must still be reported before the geographic test.
  return domainResponseOrder(s.realms.filter((r) =>
    canRespond(s, scenario, b, t, r.id) && contacts.has(r.id),
  ).map((r) => r.id));
}
function canRespond(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  t: DevelopmentQuote15['targets'][number],
  id: string,
) {
  const r = s.realms.find((r) => r.id === id);
  if (!r || !hasActionBudget(scenario, r)) return false;
  const cid = rulingRegent(scenario, id, s)?.id;
  if (!cid) return false;
  if (!characterActor35(b, scenario, s, id, cid).eligible) return false;
  if (t.holdingType === 'source') {
    const actors = [
      cid,
      ...(s.characters ?? [])
        .filter((c) => c.realmId === id && c.role === 'lieutenant' && c.regentId)
        .map((c) => c.regentId!),
    ];
    // A reviewed mage's existing level0 Source contact permits an RP response,
    // while contributing zero typed levels. Those are independent qualifications.
    return actors.some((characterId) => sourceActor(s, scenario, b, id, characterId));
  }
  return true;
}
/** Shared by previews and resolution. A review has no responses yet. */
export function actionThreshold15(
  order: DevelopmentOrder15,
  quote: DevelopmentQuote15,
  t: DevelopmentQuote15['targets'][number],
  contributions: CourtProjection15['orders'][number]['contributions'] = [],
) {
  const signed = contributions.reduce(
    (n, c) => n + (c.side === 'support' ? 1n : -1n) * (BigInt(c.levels) + c.bid),
    0n,
  );
  // Native trade/ley formation RP is a fee, not an additional check modifier.
  const offensiveBid = quote.title
    ? t.bid - BigInt(t.level)
    : order.kind === 'diplomacy'
      ? 0n
      : order.kind === 'trade-route' || order.kind === 'forge-ley'
        ? order.bid
        : quote.strategic?.kind === 'agitate'
          ? t.bid - quote.strategic.baseRP
          : quote.political
            ? t.bid - quote.political.baseRP
            : t.bid;
  const rawThreshold =
    BigInt(t.dc - t.personalBonus - (t.intrinsicBonus ?? 0)) - offensiveBid - signed;
  return quote.title
    ? rawThreshold < 1n
      ? 1n
      : rawThreshold > 20n
        ? 20n
        : rawThreshold
    : rawThreshold;
}

function baseQuote(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  a: RegencyAuthorization15,
  order: DevelopmentOrder15,
  skipOpportunity = false,
): DevelopmentQuote15 {
  actor(s, scenario, b, a);
  currentSlot(s, a.realmId);
  const court = projection(s).courts.find((c) => c.realmId === a.realmId)!;
  const nativeFree = isStrategicOrder15(order) && freeStrategicOrder15(s, scenario, a, order);
  const itemFree = !nativeFree && itemOpportunity15(s,scenario,a.realmId,a.characterId,order);
  const freeStrategic = nativeFree || !!itemFree;
  const standard =
    !freeStrategic && (!('opportunity' in order) || order.opportunity === 'standard');
  const extra = nativeFree
    ? 0
    : order.kind === 'realm-rule'
      ? order.targets.length - 1
      : (standard || itemFree)
        ? 0
        : 1;
  const available = opportunities(s, a.realmId);
  const dm = dmControls(s, a.realmId, a);
  if (dm) available.court = Array.from({ length: extra }, (_, i) => i);
  if (
    !skipOpportunity && !dm &&
    ((standard && !available.standard) ||
      extra > available.court.length ||
      (standard && !personalAvailable(s, a.characterId)))
  )
    throw new Error('Actual standard, Court or global character opportunity unavailable');
  if (order.kind === 'adventure-entrance') {
    if (projection(s).adventuresDisabled) throw Error('Adventures are off in Options.');
    // Ruidewash is an explicitly selected tutorial, never a fabricated discovery.
    const problem = order.version === 4 ? undefined : adventureSiteProblem15(s, order.siteId, order.scene);
    if (problem) throw Error(problem);
    if (a.realmId !== s.playerRealm || dm)
      throw Error('An expedition requires the player domain and an available full action.');
    if (validateLiveAdventureParticipantInputs(order.participant, s, scenario, b,
      order.hpPolicy === 'hd-first-admission-maximum-v1').id !== a.characterId)
      throw Error('The first adventurer must be the authorized actor.');
    const ruler = rulingRegent(scenario,s.playerRealm,s)?.id;
    for(const member of partyMembers(order.participant).slice(1)){
      if(member.id===ruler) throw Error('A lieutenant expedition excludes the ruler.');
      actor(s,scenario,b,{...a,characterId:member.id});
      if(!skipOpportunity && !personalAvailable(s,member.id)) throw Error(member.name+' is already committed.');
    }
    // Bounded HD admission policy: one full action, no additional GB/RP fee or invented check.
    return { seasonIndex: s.turn, round: phase(s).round, realmId: a.realmId, characterId: a.characterId,
      standard: true, personal: true, courtSlots: [], targets: [], gold: goldUnits(0n), rp: regencyPoints(0n), skill: 'none' };
  }
  if (isStrategicOrder15(order)) {
    const q = quoteStrategic15(s, scenario, b, a, order);
    return {
      ...q,
      seasonIndex: s.turn,
      round: phase(s).round,
      realmId: a.realmId,
      characterId: a.characterId,
      standard,
      personal: standard,
      courtSlots: [],
    };
  }
  if (order.kind === 'recruit-lieutenant') {
    if (rulingRegent(scenario,a.realmId,s)?.id !== a.characterId) throw Error('Only the current ruler may recruit a lieutenant');
    const recruit = recruitQuote15(s,scenario,b,a.realmId,order.characterId,order.provinceId);
    return { seasonIndex:s.turn, round:phase(s).round, realmId:a.realmId, characterId:a.characterId,
      standard, personal:standard, courtSlots:[], targets:[], gold:goldFromGB(BigInt(recruit.level)),
      rp:regencyPoints(0n), skill:'none', recruit };
  }
  if (order.kind === 'diplomacy') {
    if (!projection(s).politics)
      throw Error('Diplomacy requires the existing political relationship journal.');
    return {
      ...quoteDiplomacy15(s, scenario, b, a, order),
      seasonIndex: s.turn,
      round: phase(s).round,
      realmId: a.realmId,
      characterId: a.characterId,
      standard,
      personal: standard,
      courtSlots: [],
    };
  }
  if (order.kind === 'declare-war') {
    warProblem15(s, order.targetRealmId, a.realmId);
    return {
      seasonIndex: s.turn,
      round: phase(s).round,
      realmId: a.realmId,
      characterId: a.characterId,
      standard,
      personal: standard,
      courtSlots: [],
      targets: [],
      gold: goldUnits(0n),
      rp: regencyPoints(0n),
      skill: 'none',
    };
  }
  if (isTitleOrder15(order))
    return {
      ...titleQuote15(s, scenario, b, a, order),
      seasonIndex: s.turn,
      round: phase(s).round,
      realmId: a.realmId,
      characterId: a.characterId,
      standard,
      personal: standard,
      courtSlots: [],
    };
  if (isPoliticalOrder15(order)) {
    const q = quotePolitics15(s, scenario, b, a, order);
    return {
      ...q,
      seasonIndex: s.turn,
      round: phase(s).round,
      realmId: a.realmId,
      characterId: a.characterId,
      standard,
      personal: standard,
      courtSlots: available.court.slice(0, extra),
    };
  }
  if (isTradeMagicOrder15(order)) {
    const q = quoteTradeMagic15(s, scenario, b, a, order);
    for (const t of q.targets) {
      t.personalBonus =
        q.skill === 'diplomacy'
          ? Math.floor((skillRanks35(character35(b.characters!, a.characterId, s)).diplomacy ?? 0) / 5)
          : 0;
      t.responders =
        q.extension?.kind === 'ley'
          ? leyResponders15(s, scenario, b, q.extension.path)
          : responders15(s, scenario, b, t);
    }
    return {
      ...q,
      seasonIndex: s.turn,
      round: phase(s).round,
      realmId: a.realmId,
      characterId: a.characterId,
      standard,
      personal: standard,
      courtSlots: [],
    };
  }
  const bonus = Math.floor(
    (skillRanks35(character35(b.characters!, a.characterId, s)).administrate ?? 0) / 5,
  );
  if (
    !character35(b.characters!, a.characterId, s).reconstruction &&
    !character35(b.characters!, a.characterId, s).exceptionalProfile?.monsterSheet
  )
    throw new Error('Unknown reviewed skill ranks');
  const targets: DevelopmentQuote15['targets'] = [];
  const target = (
    pid: string,
    hid: string | null,
    ht: DevelopmentQuote15['targets'][number]['holdingType'],
    gkey: string | null,
    l: number,
    cost: GoldUnits,
    bid: bigint,
  ) => {
    const p = s.provinces.find((p) => p.id === pid);
    if (!p) throw new Error('Unknown province');
    const t = {
      provinceId: pid,
      holdingId: hid,
      holdingType: ht,
      groupKey: gkey,
      level: l,
      dc: 10 + l,
      personalBonus: standard ? bonus : 0,
      gold: cost,
      bid: regencyPoints(bid),
      responders: [] as string[],
    };
    if (ht) t.responders = responders15(s, scenario, b, t);
    targets.push(t);
  };
  if (order.kind === 'create-holding') {
    if (
      s.holdings.some(
        (h) =>
          h.realmId === a.realmId &&
          h.provinceId === order.provinceId &&
          h.type === order.holdingType &&
          !h.destroyed,
      )
    )
      throw new Error('Equivalent active contact already exists');
    if (order.holdingType === 'source' && !sourceActor(s, scenario, b, a.realmId, a.characterId))
      throw new Error('Source development requires a reviewed true-arcane actor');
    target(order.provinceId, null, order.holdingType, null, 0, goldFromGB(1n), order.bid);
  } else if (order.kind === 'rule-holding' || order.kind === 'realm-rule') {
    const requested = order.kind === 'rule-holding' ? [order] : order.targets;
    const provinces = new Set<string>(),
      hosts = new Set<string>(),
      types = new Set<string>();
    for (const t of requested) {
      const { h, g, records } = group(s, t.holdingId),
        p = s.provinces.find((p) => p.id === h.provinceId)!;
      if (h.realmId !== a.realmId) throw new Error('Only the legal holding owner can Rule');
      if (h.type === 'source' && !sourceActor(s, scenario, b, a.realmId, a.characterId))
        throw new Error('Source development requires a reviewed true-arcane actor');
      const used = s.holdings
        .filter((x) => x.provinceId === p.id && x.type === h.type && !x.destroyed)
        .reduce((n, x) => n + x.level, 0);
      const cap = h.type === 'source' ? sourcePotential(scenario, p.id, p.level) : p.level;
      if (used >= cap || g.activeLevel >= 10n || !records.some((r) => r.level < 15))
        throw new Error('No lawful capacity; imported excess is preserved, not expanded');
      if (provinces.has(p.id)) throw new Error('Repeat logical target/province in Realm Rule');
      provinces.add(p.id);
      hosts.add(p.owner);
      types.add(h.type);
      target(p.id, h.id, h.type, g.key, Number(g.activeLevel), goldFromGB(1n), t.bid);
    }
    if (hosts.size !== 1 || types.size !== 1)
      throw new Error('Realm Rule requires one host sovereignty and one holding type');
  } else if (order.kind === 'rule-province') {
    const p = s.provinces.find((p) => p.id === order.provinceId),
      def = scenario.provinces.find((p) => p.id === order.provinceId);
    if (
      !p ||
      p.owner !== a.realmId ||
      (p.occupiedBy && p.occupiedBy !== a.realmId) ||
      p.militaryContested ||
      p.contested
    )
      throw new Error('Rule Province requires uncontested sovereignty without hostile occupation');
    if (p.level >= Math.min(10, def?.maxLevel ?? 10))
      throw new Error('Province development capacity reached');
    if (
      activeOrders(s).some(
        (o) =>
          o.quote.realmId === a.realmId &&
          o.quote.seasonIndex === s.turn &&
          o.order.kind === 'rule-province',
      )
    )
      throw new Error('One Rule Province attempt per domain/season');
    const bid = order.bid ?? 0n;
    if (bid && !s.domainRules.allowProvinceBids)
      throw Error('Rule Province RP bids are disabled for this campaign.');
    // Province checks have no responders. Stop at a required roll of one.
    if (bid > 0n && bid > BigInt(9 + p.level - (standard ? bonus : 0)))
      throw Error('This bid exceeds the RP needed for a guaranteed success.');
    target(p.id, null, null, null, p.level, goldFromGB(BigInt(p.level)), bid);
  } else if (order.kind === 'increase-court') {
    if (
      activeOrders(s).some(
        (o) =>
          o.quote.realmId === a.realmId &&
          o.quote.seasonIndex === s.turn &&
          o.order.kind === 'increase-court',
      )
    )
      throw new Error('Court increase limited to +1 per domain/season');
    const q = courtQuote15(s, a.realmId);
    if (!q.legalSeat || q.capacity < court.level + 1 || q.effectiveLevel < court.level)
      throw new Error('Court increase needs a reviewed legal seat and funded capacity');
  } else {
    if (!legalCourtSeat15(s, a.realmId, order.provinceId))
      throw new Error('Palace needs a lawful owned/permitted location');
    if (
      projection(s).palaces.some(
        (p) =>
          p.realmId === a.realmId &&
          p.provinceId === order.provinceId &&
          p.builds.some((b) => !b.completed),
      )
    )
      throw new Error('Palace level already under construction');
  }
  return {
    seasonIndex: s.turn,
    round: phase(s).round,
    realmId: a.realmId,
    characterId: a.characterId,
    standard,
    courtSlots: available.court.slice(0, extra),
    personal: standard,
    targets,
    gold: goldUnits(
      targets.reduce(
        (n, t) => n + t.gold,
        order.kind === 'increase-court' ? 120n : order.kind === 'build-palace' ? 720n : 0n,
      ),
    ),
    rp: regencyPoints(targets.reduce((n, t) => n + t.bid, 0n)),
    skill: 'administrate',
  };
}
function internalQuote(s: State, sc: Scenario, b: CharacterOverlays35, a: RegencyAuthorization15,
  order: DevelopmentOrder15, skip = false, itemRules = !!s.courtActions15?.state.strategicItems) {
  const source = itemRules ? s : { ...s, courtActions15: { ...s.courtActions15!, state: { ...projection(s), strategicItems: undefined } } };
  const q = baseQuote(source,sc,b,a,order,skip);
  const line = campaignCharacter(sc,a.characterId,source)?.bloodline;
  // Diplomacy quotes include divination before the bounded conversion.
  if (order.kind!=='diplomacy' && line && bloodSense15(line) === 'Vorynn')
    for (const t of q.targets) if (t.dc > 0) t.personalBonus++;
  if (dmControls(s, a.realmId, a)) q.dmControl = true;
  if (!itemRules) return q;
  const nativeFree = isStrategicOrder15(order) && freeStrategicOrder15(source,sc,a,order);
  const allowance = !nativeFree && itemOpportunity15(source,sc,a.realmId,a.characterId,order);
  if (allowance) {
    q.standard = false; q.personal = false; q.itemOpportunity = allowance;
    // Realm Rule still pays its actual extra Court slots.
  }
  return modifyItemQuote15(source,a,order,q);
}
export function developmentOrderQuote15(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  a: RegencyAuthorization15,
  order: DevelopmentOrder15,
) {
  context(s, scenario, b);
  validateCourtActions15(s, scenario, b);
  const parsed = z.encode(courtRequest15Codec, {
    kind: 'reserve',
    orderId: 'quote',
    authorization: a,
    order,
  });
  void parsed;
  return previewDevelopmentOrder15(s, scenario, b, a, order);
}
/** Pure candidate quote on accepted state. Execution always revalidates the complete journals. */
export function previewDevelopmentOrder15(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  a: RegencyAuthorization15,
  order: DevelopmentOrder15,
) {
  const source = s.courtActions15!.state.strategicItems ? s : {
    ...s, courtActions15: { ...s.courtActions15!, state: { ...projection(s) } },
  };
  if (!source.courtActions15!.state.strategicItems) initializeStrategicItems15(source,scenario);
  const quote = internalQuote(source, scenario, b, a, newRealmOrder15(order)),
    funds = regencyResources15(s, a.realmId);
  return {
    ...quote,
    funded: !!quote.dmControl || (quote.gold <= funds.goldAvailable && quote.rp <= funds.availableForNewObligations),
  };
}
/** Read-only shared handoff for later magic/political orders. It grants no action type. */
export function actionOpportunities15(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  realmId: string,
  characterId: string,
) {
  context(s, scenario, b);
  validateCourtActions15(s, scenario, b);
  return actionOpportunitySummary15(s, scenario, b, realmId, characterId);
}
/** Pure display of an already accepted state. Quotes/commands still perform full validation. */
export function actionOpportunitySummary15(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  realmId: string,
  characterId: string,
) {
  let permission = characterActor35(b, scenario, s, realmId, characterId);
  try {
    actor(s, scenario, b, {
      realmId,
      characterId,
      mode: 'expert',
      kind: 'order',
      reference: 'read-only-availability',
    });
  } catch (error) {
    permission = {
      eligible: false,
      reason: error instanceof Error ? error.message : 'unavailable-actor',
    };
  }
  const pending = projection(s).orders.find((o) => o.status === 'committed');
  const inSlot =
    !pending && !projection(s).awaitingMaintenance && phase(s).order[phase(s).cursor] === realmId;
  const available = opportunities(s, realmId);
  return {
    realmId,
    characterId,
    seasonIndex: s.turn,
    round: phase(s).round,
    actor: permission,
    standardAvailable: permission.eligible && inSlot && (dmControls(s, realmId) || available.standard),
    personalAvailable: permission.eligible && (dmControls(s, realmId) || personalAvailable(s, characterId)),
    courtSlots: permission.eligible && inSlot ? available.court : [],
    awaitingMaintenance: projection(s).awaitingMaintenance,
    pendingOrderId: pending?.id ?? null,
  };
}
type Financial = (id: string, request: RegencyRequest15) => void;
function financialReservation(
  f: Financial,
  id: string,
  a: RegencyAuthorization15,
  gold: GoldUnits,
  bid: bigint,
  stage: 'reserve' | 'commit' | 'release' | 'pay',
  purpose?: 'future-alchemy',
) {
  if (stage === 'reserve')
    f(`${id}-reserve`, {
      kind: 'reserve',
      authorization: a,
      reservation: {
        id,
        obligationId: id,
        purpose: purpose ?? (bid > 0n ? 'bid' : 'obligation'),
        gold,
        rp: regencyPoints(bid),
        targetRealmId: null,
      },
    });
  else f(`${id}-${stage}`, { kind: stage, authorization: a, reservationId: id });
}
const paymentId = (id: string, i: number) => `inc5-${id}-${i}`;
function orderPayments(
  o: CourtProjection15['orders'][number],
  f: Financial,
  stage: 'reserve' | 'commit' | 'release' | 'pay',
) {
  const entries = o.quote.targets.length
    ? o.quote.targets
    : [{ gold: o.quote.gold, bid: o.quote.rp }];
  entries.forEach((t, i) =>
    financialReservation(
      f,
      paymentId(o.id, i),
      o.authorization,
      t.gold,
      t.bid,
      stage,
      o.quote.extension?.kind === 'cast' && o.quote.extension.spellId === 'alchemy'
        ? 'future-alchemy'
        : undefined,
    ),
  );
  if (o.order.kind === 'diplomacy' && o.order.offerGold > 0n && stage !== 'pay')
    financialReservation(f, `inc5-${o.id}-offer`, o.authorization, o.order.offerGold, 0n, stage);
}
function completeBuildings(s: State) {
  for (const p of projection(s).palaces)
    for (const b of p.builds)
      if (!b.completed && b.dueOrdinal <= actionOrdinal15(s.turn, phase(s).round)) {
        b.completed = true;
        p.level++;
        // Capital does not include upkeep. Newly completed levels require real support payment.
      }
}
function checkBattleDefeat15(
  s: State, scenario: Scenario, eventId: string,
  { rulerDeaths }: ReturnType<typeof commitTacticalOfficers15>,
) {
  const death = rulerDeaths.find(d => d.realmId === s.playerRealm &&
    !projection(s).intelligence?.deaths.find(row => row.id === d.sourceEventId)?.successorId);
  if (death && campaignOutcomeBoundary15(s))
    reduceCampaignOutcome15(s, scenario, eventId, 'campaign-outcome', death);
}

/** Shared slot advancement; retiring an eliminated actor grants no actions or payments. */
function advanceCourtSlot15(
  s: State, scenario: Scenario, b: CharacterOverlays35, militaryVersion: MilitaryVersion15,
  eventId: string, resume = false,
) {
  const p = projection(s),
    ph = phase(s);
  if (resume) ph.cursor = ph.order.length;
  else ph.cursor++;
  while (true) {
    if (ph.cursor >= ph.order.length) {
      // MAPAI.CPP::DoNPCAction: every domain has acted; marches have arrived, so co-located
      // hostile stacks fight now, before the next round or Maintenance.
      if (
        militaryRulesActive15(s) &&
        resolveEngagements15(s, scenario, `round-${s.turn}-${ph.round}`, b, militaryVersion,
          (e, destinations, auto) => checkBattleDefeat15(s, scenario, eventId,
            commitAutoOfficers15(s, scenario, b, e.id, destinations, e.provinceId, auto)))
      ) {
        ph.cursor = ph.order.length - 1; // Valid existing scheduler shape; roundEnd marks suspension.
        return;
      }
      if (p.military?.tactical) delete p.military.tactical.roundEnd;
      if (s.outcome !== 'ongoing') {
        ph.cursor = ph.order.length - 1;
        return;
      }
      if (!nextDomainRound(ph)) {
        ph.cursor = ph.order.length - 1;
        p.awaitingMaintenance = true;
        recoverCharacters15(s,b);
        advanceAdventureSites15(s, `adventure-season-${s.turn}`);
        expireIdleWars15(s);
        if (data(s).opening.maintenanceFirst) {
          s.turn++;
          p.seasonIndex = s.turn;
          expireWarDeclarations(s);
          for (const army of s.armies) army.moved = false;
          s.seasonFlow = { phase: 'council', transitionId: `turn-${s.turn}` };
        }
        break;
      }
      completeBuildings(s);
    }
    if (
      !hasActionBudget(scenario, realm(s, ph.order[ph.cursor]!)) &&
      !controllerSlot15(s, ph.order[ph.cursor]!)
    ) {
      ph.cursor++;
      continue;
    }
    break;
  }
}
function reduceCore(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  eventId: string,
  r: CourtRequest15,
  f: Financial,
  lifecycleVersion?: 1,
  militaryVersion: MilitaryVersion15 = 1,
) {
  const p = projection(s),
    ph = phase(s);
  if (p.military?.tactical?.pending && !['battle-auto', 'battle-save', 'battle-complete'].includes(r.kind))
    throw Error('Resolve the pending battle before other campaign actions. Auto-resolution remains available.');
  if (s.outcome !== 'ongoing' && r.kind !== 'continue-empire')
    throw Error('This campaign has ended');
  if (r.kind === 'toolkit-control') {
    if (p.orders.some((o) => ['reserved', 'committed'].includes(o.status)) ||
      (p.maintenance && p.maintenance.boundaries.some((m) => m.stage !== 'closed')))
      throw Error('Finish the pending order or frozen Maintenance before changing realm control.');
    p.toolkit = changedToolkit(s, scenario, r.realmId, r.mode);
    return;
  }
  if (r.kind === 'campaign-outcome' || r.kind === 'continue-empire') {
    reduceCampaignOutcome15(s, scenario, eventId, r.kind);
    if (r.kind === 'campaign-outcome' && s.outcome === 'ongoing' &&
      realm(s, ph.order[ph.cursor]!).eliminated) advanceCourtSlot15(s, scenario, b, militaryVersion, eventId);
    return;
  }
  if (r.kind === 'adventure-policy') {
    if (r.authorization.realmId !== s.playerRealm || !playerControls(s, scenario, s.playerRealm))
      throw Error('Only the campaign player may change Adventures.');
    if (r.enabled) {
      if (!p.adventures) throw Error('The original Adventure catalogue is required.');
      delete p.adventuresDisabled;
    } else p.adventuresDisabled = true;
    return;
  }
  if (r.kind === 'adventure-enable' || r.kind === 'adventure-checkpoint') {
    actor(s, scenario, b, r.authorization);
    currentSlot(s, r.authorization.realmId);
    if (r.authorization.realmId !== s.playerRealm) throw Error('Only the campaign player may manage this Adventure trial.');
    if (r.kind === 'adventure-enable') {
      enableAdventureSites15(s, scenario, r.catalog, r.proof, eventId);
    } else {
      const order = p.orders.find(o => o.id === r.orderId);
      if (!order || order.order.kind !== 'adventure-entrance' || order.status !== 'committed' || !equal(order.authorization, r.authorization))
        throw Error('Adventure checkpoint requires its exact committed full-action order.');
      const prior = p.adventureCheckpoints?.find(m => m.orderId === r.orderId);
      if (prior && (r.tick < prior.tick || r.inputs < prior.inputs)) throw Error('Adventure checkpoint cannot move backwards.');
      const mark = { orderId: r.orderId, tick: r.tick, inputs: r.inputs, digest: r.digest };
      p.adventureCheckpoints ??= [];
      if (prior) Object.assign(prior, mark); else p.adventureCheckpoints.push(mark);
    }
    return;
  }
  if (reduceCampaignEvents15(s, scenario, b, r, eventId, f)) return;
  if (r.kind === 'recruit-roster') {
    actor(s,scenario,b,r.authorization,true);
    currentSlot(s,r.authorization.realmId);
    if (p.orders.some((o) => ['reserved','committed'].includes(o.status))) throw Error('Finish the pending order before opening recruitment');
    openRecruitRoster15(s,scenario,b,r.authorization.realmId);
    return;
  }
  if (
    p.orders.some((o) => o.status === 'committed') &&
    !['respond', 'resolve', 'diplomatic-response', 'npc-response', 'improve-diplomacy'].includes(r.kind)
  )
    throw new Error('Finish the existing deterministic response window first');
  if (reduceMaintenance15(s, scenario, b, eventId, r, f)) {
    if (r.kind === 'maintenance-advance')
      reduceCore(s, scenario, b, eventId, { kind: 'resume-season' }, f);
    return;
  }
  if (
    p.maintenance?.boundaries.at(-1)?.stage &&
    p.maintenance.boundaries.at(-1)!.stage !== 'closed'
  )
    throw new Error('Frozen Maintenance must finish before any further action');
  if (r.kind === 'resume-season') {
    const maintenanceFirst = data(s).opening.maintenanceFirst;
    if (
      !p.awaitingMaintenance ||
      s.turn !== p.seasonIndex + (maintenanceFirst ? 0 : 1) ||
      s.regency15?.state.boundary ||
      s.regency15?.state.lastClosedSeason !== s.turn - (maintenanceFirst ? 0 : 1)
    )
      throw new Error('Real orchestrator must finish the previous season and RP boundary first');
    if (p.orders.some((o) => o.status === 'reserved' || o.status === 'committed'))
      throw new Error('Pending orders block a new season');
    if (!(maintenanceFirst && s.turn === data(s).opening.seasonIndex))
      initializeDomainTurn(s, false);
    p.seasonIndex = s.turn;
    p.awaitingMaintenance = false;
    for (const realm of s.realms) realm.actions = hasActionBudget(scenario, realm) ? 3 : 0;
    while (
      !hasActionBudget(scenario, realm(s, phase(s).order[phase(s).cursor]!)) &&
      !controllerSlot15(s, phase(s).order[phase(s).cursor]!)
    ) {
      phase(s).cursor++;
      if (phase(s).cursor >= phase(s).order.length)
        throw new Error('No ordinary domain has an action budget');
    }
    completeBuildings(s);
    continueCastleConstruction15(s, scenario, f);
    if (p.commerce) expireRealmEffects15(s);
    return;
  }
  if (s.turn !== p.seasonIndex) throw new Error('Explicit seasonal action handoff required');
  if (r.kind === 'controller-military' || r.kind === 'controller-end') {
    // Special MONSTERS slot: free movement only; no Court opportunity, actor or subsidy.
    currentSlot(s, r.realmId);
    if (realm(s, r.realmId).behavior !== 'monsters' || !militaryRulesActive15(s))
      throw Error('Only the active MONSTERS special controller uses this slot');
    if (p.orders.some((o) => o.status === 'reserved' || o.status === 'committed'))
      throw Error('Resolve pending orders before the special controller acts');
    if (r.kind === 'controller-military') {
      executeController15(s, scenario, eventId, r, f);
      return;
    }
    p.endedSlots.push({ seasonIndex: s.turn, round: ph.round, realmId: r.realmId });
    advanceCourtSlot15(s, scenario, b, militaryVersion, eventId);
    return;
  }
  if (!('authorization' in r)) throw new Error('Unsupported non-actor transition');
  actor(s, scenario, b, r.authorization, ['host-consent', 'seat', 'appoint'].includes(r.kind));
  if (r.kind === 'advance-character' || r.kind === 'prepare-personal' || r.kind === 'base-equipment') {
    currentSlot(s,r.authorization.realmId);
    const id=r.authorization.characterId;
    if(p.orders.some(o=>o.status==='reserved'||o.status==='committed')||characterDeceased15(s,id))
      throw Error('A living, available character is required. Finish pending orders first.');
    if(r.kind==='advance-character') advanceCharacter15(s,b,id,r);
    else {
      const v=personalDraft15(s,b,id);
      const subject=character35(b.characters!,id,s);
      if(r.kind==='base-equipment'){
        const {equipment}=adventureGear(id,subject.inventory.avatarId!);
        const key=r.piece==='armor'?'stowedArmor':'stowedWeapon';
        if(!!v[key]===r.stowed||!(r.piece==='armor'?equipment.nativeArmor:equipment.nativeWeapon))throw Error('Base equipment unavailable or unchanged.');
        v[key]=r.stowed;
      }else{
        v.preparedSpells=structuredClone(r.spells);
        personalPreparation15({...currentEditorValues(subject,s,scenario),preparedSpells:v.preparedSpells},true);
      }
      writePersonal15(s,b,id,v);
    }
    return;
  }
  if (r.kind === 'strategic-item') {
    currentSlot(s,r.authorization.realmId);
    reduceStrategicItem15(s,scenario,b,r);
    return;
  }
  if (r.kind === 'battle-policy') {
    if (!playerControls(s, scenario, r.authorization.realmId))
      throw Error('Only a controlled realm may choose battle presentation.');
    p.military ??= { funding: [], reports: [] };
    const t = p.military.tactical;
    if (r.enabled) {
      const cards = r.cards ?? t?.cards ?? [];
      checkTacticalCards(cards);
      p.military.tactical = {
        version: 1,
        enabled: true,
        ...(r.battleVersion===8 ? {battleVersion:8 as const} : {}),
        cards: [...cards],
        receipts: t?.receipts ?? [],
      };
    } else if (t) t.enabled = false;
    return;
  }
  if (r.kind === 'battle-auto' || r.kind === 'battle-save' || r.kind === 'battle-complete') {
    const m = p.military!,
      t = m?.tactical,
      offer = t?.pending;
    if (
      !t ||
      !offer ||
      offer.realmId !== r.authorization.realmId ||
      !playerControls(s, scenario, offer.realmId) ||
      offer.engagementId !== r.engagementId ||
      offer.fingerprint !== r.fingerprint
    )
      throw Error('This battle offer is absent, stale or already committed.');
    const e = m.engagements!.find((e) => e.id === offer.engagementId && e.status === 'pending');
    if (!e) throw Error('Battle already resolved.');
    const replay = r.kind === 'battle-auto' ? undefined : checkedCampaignReplay15(s, scenario, r, b);
    if (r.kind === 'battle-save') {
      offer.replay = exportCombat(replay!);
      return;
    }
    const projection =
      r.kind === 'battle-complete' ? campaignBattleProjection15(s, replay!) : undefined;
    const army = s.armies.find((a) => a.id === e.armyId)!,
      province = s.provinces.find((p) => p.id === e.provinceId)!;
    const at = s.log.length;
    const resolver = projection
      ? {
          resolve: (request: Parameters<typeof autoResolve.resolve>[0]) => ({
            ...autoResolve.resolve(request),
            attackerWins:
              projection.result.winner ===
              offer.encounter.units.find((u) => u.sourceUnitId === army.units[0]!.id)!.side,
            attackerLoss:
              100 -
              Math.floor(
                projection.units
                  .filter((u) => army.units.some((v) => v.id === u.id))
                  .reduce((n, u) => n + u.after, 0) / army.units.length,
              ),
            defenderLoss:
              100 -
              Math.floor(
                projection.units
                  .filter((u) => !army.units.some((v) => v.id === u.id))
                  .reduce((n, u) => n + u.after, 0) /
                  (projection.units.length - army.units.length),
              ),
            perUnit: projection.units.map((u) => ({ id: u.id, strength: u.after })),
          }),
        }
      : autoResolve;
    const field = offer.encounter.version === 8 && (projection || militaryVersion >= 2)
      ? offer.encounter : undefined;
    const battle = militaryVersion >= 2
      ? battleSides15(s, scenario, e, projection ? 'tactical' : 'auto', !!field)
      : undefined;
    const auto = projection ? undefined : autoBattle15(militaryVersion, b);
    if (field) {
      const escapes = resolveMarch(s, scenario, e.realmId, army, province,
        projection ? fieldResolver15(field, projection) : autoFieldResolver15(field),
        { from: e.from, tactical: e, militaryVersion, auto,
          fallenDeployments: new Set(projection?.result.characters?.filter(c => c.dead).map(c => c.deploymentId)) });
      if (projection) {
        const { rulerDeaths } = commitTacticalOfficers15(s, scenario, b, offer.engagementId,
          projection.result.characters ?? [], escapes);
        if (militaryVersion < 4 && rulerDeaths.length) f(`inc5-${eventId}-succession`, {kind:'sync-rulers'});
        checkBattleDefeat15(s, scenario, eventId, { rulerDeaths });
      } else if (militaryVersion >= 4)
        checkBattleDefeat15(s, scenario, eventId, commitAutoOfficers15(s, scenario, b, e.id, escapes, e.provinceId, auto));
      // One combined engagement may settle several recorded arrivals here.
      for (const other of m.engagements!)
        if (other.status==='pending' && other.provinceId===e.provinceId &&
          field.units.some(u=>u.armyId===other.armyId)) other.status='resolved';
    } else {
      const escapes = resolveMarch(s, scenario, e.realmId, army, province, resolver, { ...e, militaryVersion, auto });
      if (escapes && militaryVersion >= 4)
        checkBattleDefeat15(s, scenario, eventId, commitAutoOfficers15(s, scenario, b, e.id, escapes, e.provinceId, auto));
    }
    e.status = 'resolved';
    if (p.politics) {
      for (const prep of p.politics.preparations)
        if (prep.provinceId === e.provinceId) prep.interrupted = true;
      for (const suppression of p.politics.military)
        if (suppression.provinceId === e.provinceId) suppression.active = false;
    }
    m.reports.push({
      id: `${e.id}-resolved`,
      realmId: e.realmId,
      season: s.turn,
      kind: 'encounter',
      armyId: e.armyId,
      from: e.from,
      to: e.provinceId,
      gold: goldUnits(0n),
      ...(battle && { battle }),
      entries: encounterEntries15(s, at, militaryVersion),
    });
    // Reserves can still be trapped after field cleanup. Record their final
    // strength before the next engagement can change the armies again.
    if (projection) {
      const survivors = new Map(
        s.armies.flatMap((a) => a.units.map((u) => [u.id, u.strength] as const)),
      );
      for (const row of projection.units) row.after = survivors.get(row.id) ?? 0;
    }
    t.receipts.push({
      engagementId: e.id,
      fingerprint: offer.fingerprint,
      method: projection ? 'tactical' : 'auto',
      ...(projection
        ? {
            replayDigest: overlayFingerprint(
              JSON.parse(JSON.stringify(r.kind === 'battle-complete' ? r.replay : null)),
            ),
            units: projection.units,
          }
        : {}),
    });
    delete t.pending;
    delete t.roundEnd;
    syncStackCharacters(s);
    refreshOccupations(s, scenario);
    if(s.outcome==='ongoing') advanceCourtSlot15(s, scenario, b, militaryVersion, eventId, true);
    return;
  }
  if (r.kind === 'original-npc-intent') {
    currentSlot(s, r.authorization.realmId);
    if (
      p.orders.some((o) => ['reserved', 'committed'].includes(o.status)) ||
      r.authorization.characterId !== rulingRegent(scenario, r.authorization.realmId, s)?.id ||
      r.fingerprint !== scenario.originalStrategicAI?.fingerprint
    )
      throw Error('Invalid original NPC decision checkpoint');
    advanceOriginalNPCIntent15(
      s,
      scenario,
      b,
      r.authorization.realmId,
      r.attempts,
      r.selectorVersion ?? 1,
      r.delegatedPlayer === true,
    );
    return;
  }
  if (r.kind === 'military') {
    currentSlot(s, r.authorization.realmId);
    executeMilitary15(s, scenario, r.authorization, r.action, eventId, f);
    return;
  }
  if (r.kind === 'incorporation-option') {
    if (r.authorization.realmId !== s.playerRealm)
      throw Error('Only the main campaign regent may change incorporation policy');
    actor(s, scenario, b, r.authorization, true);
    s.allowLandedVassalIncorporation = r.allowed;
    return;
  }
  if (r.kind === 'fealty-pledge' || r.kind === 'fealty-donation') {
    actor(s, scenario, b, r.authorization, true);
    const fealty = fealtyTo(s, r.authorization.realmId);
    if (!fealty) throw Error('Only an actual vassal may pledge or donate to its immediate liege');
    if (r.kind === 'fealty-pledge') fealty.treaty.regencyPledge = r.amount;
    else {
      if (r.targetRealmId !== fealty.liege || r.amount <= 0n)
        throw Error('Donate a positive amount to the actual immediate liege');
      f(`inc5-${eventId}-donation`, {
        kind: 'fealty-transfer',
        authorization: r.authorization,
        targetRealmId: fealty.liege,
        gold: goldUnits(0n),
        points: r.amount,
        reference: eventId,
      });
    }
    return;
  }
  if (r.kind === 'renounce-agreement') {
    if (p.orders.some((o) => o.status === 'reserved'))
      throw Error('Cancel reserved orders before ending fealty or an agreement');
    actor(s, scenario, b, r.authorization, true);
    if (
      !projection(s).politics ||
      !['pact', 'alliance', 'vassal'].includes(
        relation(s, r.authorization.realmId, r.targetRealmId)?.kind ?? '',
      )
    )
      throw Error('Choose an existing alliance or oath to renounce.');
    breakAgreement(s, r.authorization.realmId, r.targetRealmId);
    return;
  }
  if (reducePoliticsRequest15(s, scenario, b, r, eventId, f)) return;
  if (reduceCommerceRequest15(s, scenario, b, r, eventId)) return;
  if (r.kind === 'host-consent') {
    if (!s.provinces.some((p) => p.id === r.provinceId && p.owner === r.authorization.realmId))
      throw new Error('Only actual sovereign may grant host consent');
    realm(s, r.guestRealmId);
    const prior = p.consents.find(
      (c) => c.provinceId === r.provinceId && c.guestRealmId === r.guestRealmId,
    );
    const consent = {
      provinceId: r.provinceId,
      hostRealmId: r.authorization.realmId,
      guestRealmId: r.guestRealmId,
      allowed: r.allowed,
    };
    if (prior) Object.assign(prior, consent);
    else p.consents.push(consent);
    return;
  }
  if (r.kind === 'seat') {
    if (!legalCourtSeat15(s, r.authorization.realmId, r.provinceId))
      throw new Error('No owned seat or real positive holding with host consent');
    p.courts.find((c) => c.realmId === r.authorization.realmId)!.seat = r.provinceId;
    return;
  }
  if (r.kind === 'appoint') {
    const e = b.handlers!.records.find(
      (h) =>
        h.realmId === r.authorization.realmId &&
        h.characterId === r.characterId &&
        h.authority === 'lieutenant' &&
        h.review === 'evidence-checked' &&
        h.validFromTurn <= s.turn &&
        (h.validThroughTurn === null || h.validThroughTurn >= s.turn),
    );
    const origin = s.characters?.find(
      (c) => c.regentId === r.characterId && c.realmId === r.authorization.realmId,
    )?.originRealm;
    const transferred =
      origin &&
      s.realms.some(
        (x) =>
          x.id === origin &&
          x.controller === 'passive' &&
          (x.incorporatedInto === r.authorization.realmId ||
            x.lieutenantOf === r.authorization.realmId),
      ) &&
      b.handlers!.records.some(
        (h) =>
          h.realmId === origin &&
          h.characterId === r.characterId &&
          h.review === 'evidence-checked' &&
          h.validFromTurn <= s.turn &&
          (h.validThroughTurn === null || h.validThroughTurn >= s.turn),
      );
    if ((!e && !transferred) || !casting35(character35(b.characters!, r.characterId, s)).approved)
      throw new Error('Appointment requires a reviewed character-side authority context');
    if (
      s.realms.some(
        (x) =>
          !x.eliminated &&
          x.controller !== 'passive' &&
          !x.lieutenantOf &&
          rulingRegent(scenario, x.id, s)?.id === r.characterId,
      )
    )
      throw new Error('Independent ruler cannot be appointed as an assimilated lieutenant');
    if (!personalAvailable(s, r.characterId)) throw new Error('Actor already reserved this round');
    const d = s.characters?.find(
      (c) => c.regentId === r.characterId && c.realmId === r.authorization.realmId,
    );
    if (
      !d ||
      !s.provinces.some((p) => p.id === r.provinceId) ||
      s.characters!.filter((c) => c.regentId === r.characterId).length !== 1
    )
      throw new Error(
        'A genuine unique character deployment is required; candidate lists do not appoint',
      );
    d.role = 'lieutenant';
    // The appointment moves only this deployment. A character in another
    // province cannot stay attached to the former army on save or replay.
    if (d.provinceId !== r.provinceId) detachStackCharacter(s, d.id);
    d.provinceId = r.provinceId;
    if (p.appointments.some((a) => a.characterId === r.characterId))
      throw new Error('Character already explicitly appointed');
    p.appointments.push({
      realmId: d.realmId,
      characterId: r.characterId,
      deploymentId: d.id,
      reference: eventId,
      seasonIndex: s.turn,
    });
    return;
  }
  if (r.kind === 'nominate-administrate') {
    const collectionSeason = s.turn + (data(s).opening.maintenanceFirst ? 1 : 0);
    if (
      p.nominations.some(
        (n) =>
          n.seasonIndex === collectionSeason &&
          (n.realmId === r.authorization.realmId || n.characterId === r.authorization.characterId),
      )
    )
      throw new Error('One named Administrate nominee per domain and global actor/season');
    if (s.regency15?.state.boundary)
      throw new Error('Nominate before the forthcoming obligation snapshot');
    if (!personalAvailable(s, r.authorization.characterId))
      throw new Error('Named actor is unavailable');
    p.nominations.push({
      realmId: r.authorization.realmId,
      characterId: r.authorization.characterId,
      seasonIndex: collectionSeason,
      reference: eventId,
      status: 'pending-maintenance',
    });
    return;
  }
  if (r.kind === 'fund-palace' || r.kind === 'fund-court') {
    let cost: GoldUnits;
    if (r.kind === 'fund-palace') {
      const a = p.palaces.find((a) => a.id === r.palaceId && a.realmId === r.authorization.realmId);
      if (!a || !legalCourtSeat15(s, a.realmId, a.provinceId))
        throw new Error('Unavailable or foreign palace');
      const funded = a.fundedSeason === s.turn ? a.fundedLevel : 0;
      if (a.level <= funded) throw new Error('Palace upkeep already funded or no completed levels');
      cost = palaceUpkeep15(a.level - funded);
      a.fundedSeason = s.turn;
      a.fundedLevel = a.level;
    } else {
      const c = p.courts.find((c) => c.realmId === r.authorization.realmId)!;
      if (c.fundedThroughSeason >= s.turn) throw new Error('Court support already recorded');
      cost = courtQuote15(s, c.realmId).upkeep;
      c.fundedThroughSeason = s.turn;
    }
    const id = paymentId(eventId, 0);
    for (const stage of ['reserve', 'commit', 'pay'] as const)
      financialReservation(f, id, r.authorization, cost, 0n, stage);
    return;
  }
  if (r.kind === 'end-slot') {
    currentSlot(s, r.authorization.realmId);
    if (p.orders.some((o) => o.status === 'reserved' || o.status === 'committed'))
      throw new Error('Resolve or release all pending orders before advancing');
    if (r.strategyVersion) {
      if (r.authorization.reference !== 'strategic-npc-v1' ||
          r.authorization.characterId !== rulingRegent(scenario, r.authorization.realmId, s)?.id)
        throw Error('A campaign plan requires the actual automatic ruler.');
      rememberCampaign15(s, scenario, b, r.authorization.realmId, r.strategyVersion);
    }
    const spent = activeOrders(s).some(
      (o) =>
        o.quote.realmId === r.authorization.realmId &&
        o.quote.seasonIndex === s.turn &&
        o.quote.round === ph.round &&
        !o.quote.dmControl &&
        o.quote.standard,
    );
    if (!spent)
      realm(s, r.authorization.realmId).actions = Math.max(
        0,
        realm(s, r.authorization.realmId).actions - 1,
      );
    p.endedSlots.push({ seasonIndex: s.turn, round: ph.round, realmId: r.authorization.realmId });
    advanceCourtSlot15(s, scenario, b, militaryVersion, eventId);
    return;
  }
  if (r.kind === 'reserve') {
    if (p.orders.some((o) => o.id === r.orderId)) throw new Error('Duplicate development order ID');
    if (p.orders.some((o) => o.status === 'committed'))
      throw new Error('Existing deterministic response window must finish first');
    const quote = internalQuote(s, scenario, b, r.authorization, r.order);
    const o = {
      id: r.orderId,
      authorization: r.authorization,
      order: r.order,
      quote,
      status: 'reserved' as const,
      index: 0,
      responseIndex: 0,
      contributions: [],
      results: [],
    };
    orderPayments(o, f, 'reserve');
    p.orders.push(o);
    return;
  }
  if (!('orderId' in r)) throw new Error('Unsupported Court request');
  const o = p.orders.find((o) => o.id === r.orderId);
  if (!o) throw new Error('Unknown development order');
  if (
    r.kind !== 'respond' &&
    r.kind !== 'improve-diplomacy' &&
    r.kind !== 'diplomatic-response' &&
    r.kind !== 'npc-response' &&
    !equal(r.authorization, o.authorization)
  )
    throw new Error('Only the exact authorizing actor may advance this order');
  if (r.kind === 'release') {
    if (o.status !== 'reserved')
      throw new Error('Committed or resolved order cannot be canceled or rerolled');
    orderPayments(o, f, 'release');
    o.status = 'released';
    return;
  }
  if (r.kind === 'commit') {
    if (o.status !== 'reserved' || p.orders.some((x) => x.status === 'committed'))
      throw new Error('Order is not exclusively reserved');
    // Requote against live assets after removing only this order's opportunity holds.
    o.status = 'released';
    const q = internalQuote(s, scenario, b, o.authorization, o.order, false, !!o.quote.itemRulesVersion);
    o.status = 'reserved';
    if (!equal(q, o.quote))
      throw new Error('Order quote is stale; release and submit a fresh order');
    orderPayments(o, f, 'commit');
    if (!(o.quote.extension?.kind === 'cast' && o.quote.extension.spellId === 'alchemy'))
      orderPayments(o, f, 'pay');
    o.status = 'committed';
    if (o.quote.standard && !o.quote.dmControl) realm(s, o.quote.realmId).actions--;
    return;
  }
  if (o.status !== 'committed') throw new Error('Order is not pending resolution');
  if (o.order.kind === 'cast-realm') {
    if (r.kind !== 'resolve' || o.quote.extension?.kind !== 'cast')
      throw new Error('Automatic realm spells have no invented bid/roll window');
    const q = o.quote.extension;
    o.execution = resolveTradeMagic15(s, scenario, o.authorization, o.order, q, o.id);
    if (q.effect === 'demagogue')
      recordDemagoguePolitical15(s, o.id, q.targets, o.order.direction === 'raise' ? 1 : -1);
    o.status = 'completed';
    if (q.spellId === 'alchemy')
      f(`${paymentId(o.id, 0)}-alchemy`, {
        kind: 'alchemy',
        authorization: o.authorization,
        reservationId: paymentId(o.id, 0),
        castId: o.id,
        amount: q.baseRP,
        extraRP: q.extraRP,
      });
    return;
  }
  const t = o.quote.targets[o.index];
  if (r.kind === 'improve-diplomacy') {
    const problem = diplomaticImprovementProblem15(s, scenario, o);
    if (problem) throw Error(problem);
    if (o.order.kind !== 'diplomacy' || r.authorization.realmId !== o.order.targetRealmId ||
        r.authorization.characterId !== rulingRegent(scenario, o.order.targetRealmId, s)?.id)
      throw Error('The current recipient ruler must request the improvement.');
    // Keep every original snapshot; never refresh changed titles or attached troops silently.
    const live = quoteDiplomacy15(s, scenario, b, o.authorization, o.order, o.id);
    if (!equal(live.diplomatic?.assets, o.quote.diplomatic?.assets))
      throw Error('The proposal property or stationed troops changed; refuse the expired offer.');
    const originalOrder = structuredClone(o.order), originalQuote = structuredClone(o.quote);
    const candidate = revisedDiplomaticOffer15(s, scenario, b, { ...o, order: o.order });
    let revised: ReturnType<typeof quoteDiplomacy15> | undefined;
    if (candidate) {
      try {
        revised = quoteDiplomacy15(s, scenario, b, o.authorization, candidate, o.id);
        if (regencyResources15(s, o.authorization.realmId).goldAvailable + originalOrder.offerGold < candidate.offerGold)
          revised = undefined;
      } catch { /* An incompatible or unfundable revision ends this negotiation, never partly executes it. */ }
    }
    o.diplomaticImprovement = { version: 1, status: revised ? 'revised' : 'unavailable', originalOrder, originalQuote };
    if (!candidate || !revised) {
      o.contributions.push({ realmId: r.authorization.realmId, characterId: r.authorization.characterId,
        side: 'support', groupKeys: [], levels: 0, bid: regencyPoints(0n), consent: false });
      o.responseIndex++;
      return;
    }
    if (originalOrder.offerGold > 0n) f(`inc5-${eventId}-release-original`, {
      kind: 'release', authorization: o.authorization, reservationId: `inc5-${o.id}-offer`,
    });
    if (candidate.offerGold > 0n) for (const stage of ['reserve', 'commit'] as const)
      financialReservation(f, `inc5-${o.id}-improved-offer`, o.authorization, candidate.offerGold, 0n, stage);
    o.order = candidate;
    o.quote = { ...o.quote, ...revised };
    return;
  }
  if (r.kind === 'npc-response') {
    if (
      !t ||
      t.responders[o.responseIndex] !== r.authorization.realmId ||
      (playerControls(s, scenario, r.authorization.realmId) && !r.delegatedPlayer) ||
      r.authorization.characterId !== rulingRegent(scenario, r.authorization.realmId, s)?.id
    )
      throw Error('Not an independent NPC response window.');
    const policy = r.strategyVersion && responsePolicy15(s, scenario, b, r.authorization.realmId, o, r.strategyVersion);
    const available = regencyResources15(s, r.authorization.realmId).availableForNewObligations;
    const spendable = !policy ? available : policy.pass || available <= policy.reserve ? 0n : available - policy.reserve;
    if (o.order.kind === 'diplomacy') {
      if (policy && o.quote.diplomatic) {
        // A withheld signature already blocks the exchange. Avoid spending RP
        // on a second veto and leave the opposition RNG untouched.
        const bid = policy.consent
          ? npcDomainOpposition(s, 'ProposeTreaty', o.quote.diplomatic.threshold, spendable)
          : 0n;
        reduceCore(s, scenario, b, eventId, {
          kind: 'respond', orderId: o.id, authorization: r.authorization,
          holdingIds: [], side: 'oppose', bid: regencyPoints(bid),
          ...(o.order.assets?.length || o.diplomaticImprovement?.status === 'revised' ? { consent: policy.consent } : {}),
        }, f);
        return;
      }
      reduceCore(s, scenario, b, eventId, { ...r, kind: 'diplomatic-response' }, f);
      return;
    }
    const side = r.authorization.realmId === o.authorization.realmId ? 'support' : 'oppose';
    const legal = responseHoldingGroups15(s, scenario, b, o, r.authorization);
    const sourceAllowed =
      t.holdingType !== 'source' ||
      sourceActor(s, scenario, b, r.authorization.realmId, r.authorization.characterId);
    const kind = (
      {
        'create-holding': 'CreateHolding',
        contest: 'ContestHolding',
        'trade-route': 'CreateTradeRoute',
        'forge-ley': 'ForgeLeyLine',
        agitate: 'Agitate',
        assassinate: 'ContestHolding',
      } as const
    )[
      o.order.kind as
        'create-holding' | 'contest' | 'trade-route' | 'forge-ley' | 'agitate' | 'assassinate'
    ];
    const raw =
      BigInt(t.dc - t.personalBonus - (t.intrinsicBonus ?? 0)) -
      (o.quote.strategic?.kind === 'agitate' ? t.bid - o.quote.strategic.baseRP : t.bid);
    const threshold = Number(raw < -100n ? -100n : raw > 100n ? 100n : raw);
    const bid =
      sourceAllowed && side === 'oppose' && kind
        ? npcDomainOpposition(
            s,
            kind,
            threshold,
            spendable,
          )
        : 0n;
    reduceCore(
      s,
      scenario,
      b,
      eventId,
      {
        kind: 'respond',
        orderId: o.id,
        // Keep the ruler's original bid and chosen influence unchanged.
        authorization: sourceAllowed ? r.authorization : responseAuthorization15(s, scenario, b, o, r.authorization),
        side,
        holdingIds: sourceAllowed && !policy?.pass ? legal.map((g) => g.records[0]!.id) : [],
        bid: regencyPoints(bid),
      },
      f,
    );
    return;
  }
  if (r.kind === 'diplomatic-response') {
    if (
      o.order.kind !== 'diplomacy' ||
      !o.quote.diplomatic ||
      (playerControls(s, scenario, r.authorization.realmId) && !r.delegatedPlayer) ||
      t?.responders[o.responseIndex] !== r.authorization.realmId ||
      r.authorization.characterId !== rulingRegent(scenario, r.authorization.realmId, s)?.id
    )
      throw Error('Not the foreign ruler’s diplomatic response window.');
    const bid = regencyPoints(
      npcDomainOpposition(
        s,
        'ProposeTreaty',
        o.quote.diplomatic.threshold,
        regencyResources15(s, r.authorization.realmId).availableForNewObligations,
      ),
    );
    reduceCore(
      s,
      scenario,
      b,
      eventId,
      {
        kind: 'respond',
        orderId: o.id,
        authorization: r.authorization,
        side: 'oppose',
        holdingIds: [],
        bid,
        ...(o.order.assets?.length ? { consent: true } : {}),
      },
      f,
    );
    return;
  }
  if (r.kind === 'respond') {
    if (!t || t.responders[o.responseIndex] !== r.authorization.realmId)
      throw new Error('Not the current deterministic response window');
    if (o.order.kind === 'diplomacy' && o.diplomaticImprovement?.status === 'revised' && r.consent === true) {
      const live = quoteDiplomacy15(s, scenario, b, o.authorization, o.order, o.id);
      if (!equal(live.diplomatic?.assets, o.quote.diplomatic?.assets))
        throw Error('The improved property or stationed troops changed; refuse the expired offer.');
    }
    if (r.consent !== undefined && (o.order.kind !== 'diplomacy' || (!o.order.assets?.length && o.diplomaticImprovement?.status !== 'revised')))
      throw Error('Asset consent belongs only to the negotiated diplomatic exchange.');
    if (
      o.order.kind === 'diplomacy' &&
      (o.order.assets?.length || o.diplomaticImprovement?.status === 'revised') &&
      r.authorization.characterId !== rulingRegent(scenario, r.authorization.realmId, s)?.id
    )
      throw Error('The actual foreign ruler must authorize an asset exchange.');
    if (
      o.order.kind === 'diplomacy' &&
      (r.holdingIds.length || (r.side === 'support' && r.bid > 0n))
    )
      throw Error(
        'Diplomatic responses use the foreign ruler’s RP opposition, without holding modifiers.',
      );
    if (
      t.holdingType === 'source' &&
      !sourceActor(s, scenario, b, r.authorization.realmId, r.authorization.characterId) &&
      (!o.quote.political || r.holdingIds.length > 0 || r.bid > 0n)
    )
      throw new Error('Source response requires the actual qualified mage');
    if (o.contributions.some((c) => c.realmId === r.authorization.realmId))
      throw new Error('One contribution per responder/target');
    const legal = responseHoldingGroups15(s, scenario, b, o, r.authorization),
      keys = new Set<string>();
    let levels = 0;
    for (const id of r.holdingIds) {
      const g = economicHoldingGroups15(s.holdings).find((g) => g.records.some((h) => h.id === id));
      if (!g) throw new Error('Unknown typed holding');
      if (!legal.some((x) => x.key === g.key) || keys.has(g.key))
        throw new Error('Illegal or duplicated typed holding modifier');
      keys.add(g.key);
      levels += Number(g.activeLevel);
    }
    if (r.authorization.realmId === o.quote.realmId && r.side === 'oppose')
      throw new Error('Acting domain cannot create opposition to its own order');
    if (r.bid > 0n)
      for (const stage of ['reserve', 'commit', 'pay'] as const)
        financialReservation(
          f,
          paymentId(eventId, 0),
          r.authorization,
          goldUnits(0n),
          r.bid,
          stage,
        );
    o.contributions.push({
      realmId: r.authorization.realmId,
      characterId: r.authorization.characterId,
      side: r.side,
      groupKeys: [...keys].sort(compareIds),
      levels,
      bid: r.bid,
      ...(r.consent === undefined ? {} : { consent: r.consent }),
    });
    o.responseIndex++;
    return;
  }
  if (t && o.responseIndex < t.responders.length)
    throw new Error('Required response windows remain open');
  if (t) {
    const threshold = actionThreshold15(o.order, o.quote, t, o.contributions);
    const result = rollDomainCheck(s, threshold);
    const consentTarget =
      o.order.kind === 'diplomacy' && (o.order.assets?.length || o.diplomaticImprovement) ? o.order.targetRealmId : null;
    if (
      consentTarget &&
      !o.contributions.some((c) => c.realmId === consentTarget && c.consent === true)
    )
      result.success = false; // A passed response, even at a winning roll, is not owner consent.
    o.results.push({ provinceId: t.provinceId, ...result, threshold: threshold.toString() });
    if (o.order.kind === 'spy-units' && o.quote.strategic?.kind === 'spy-units') {
      const unitIds = recordIntelligence15(s, scenario, o.authorization, o.id, 'spy', t.provinceId, result.success, b);
      o.execution = { kind: 'strategic', assetIds: unitIds, output: goldUnits(0n) };
      o.index++; o.responseIndex = 0; o.status = 'completed';
      return;
    }
    if (o.order.kind === 'assassinate-character' && o.quote.strategic?.kind === 'assassinate-character') {
      let death;
      if (result.success) {
        const base = threshold < 1n ? 1n : threshold;
        const agent = (BigInt(result.roll) - base) / 2n + 3n;
        const raw = 10n + BigInt(o.quote.strategic.targetLevel) - agent;
        const dc = raw < 1n ? 1n : raw > 21n ? 21n : raw;
        const strike = rollDomainCheck(s, dc);
        o.results.push({ provinceId: t.provinceId, ...strike, threshold: dc.toString() });
        if (strike.success) {
          death = recordCharacterDeath15(s, scenario, o.order.characterId,
            o.quote.strategic.deploymentId, o.id, lifecycleVersion === 1 ? 2 : undefined, b);
          if (death) f(`inc5-${o.id}-succession`, { kind: 'sync-rulers' });
          strategicGrievance15(s, o.authorization.realmId, o.quote.strategic.targetRealmId);
        }
      }
      s.log.push({ code: 'domain.action', turn: s.turn, realmId: o.authorization.realmId,
        data: { action: 'Assassinate Character', character: o.order.characterId, province: t.provinceId,
          success: characterDeceased15(s, o.order.characterId), located: result.success } });
      o.execution = { kind: 'strategic', assetIds: [o.order.characterId], output: goldUnits(0n) };
      o.index++; o.responseIndex = 0; o.status = 'completed';
      if (death?.realmId === s.playerRealm && campaignOutcomeBoundary15(s) &&
        !(lifecycleVersion === 1 && p.intelligence?.deaths.find((d) => d.id === o.id)?.successorId))
        reduceCampaignOutcome15(s, scenario, eventId, 'campaign-outcome', death);
      return;
    }
    if (o.order.kind === 'assassinate' && o.quote.strategic?.kind === 'assassinate') {
      let killed = false;
      if (result.success) {
        const final = resolveAssassination15(
          s,
          scenario,
          o.authorization,
          o.quote.strategic,
          result.roll,
          threshold,
        );
        o.results.push({ provinceId: t.provinceId, ...final });
        killed = final.success;
      }
      s.log.push({
        code: 'domain.action',
        turn: s.turn,
        realmId: o.authorization.realmId,
        data: {
          action: 'Assassinate',
          province: t.provinceId,
          unit: o.order.unitId,
          target: o.quote.strategic.targetRealmId,
          located: result.success,
          success: killed,
          roll: result.roll,
          threshold: threshold.toString(),
        },
      });
      o.execution = { kind: 'strategic', assetIds: [o.order.unitId], output: goldUnits(0n) };
      o.index++;
      o.responseIndex = 0;
      o.status = 'completed';
      return;
    }
    if (o.quote.title && isTitleOrder15(o.order)) {
      if (o.order.kind === 'investiture' && result.success)
        completeInvestiture15(s, o.authorization.realmId, o.order.provinceId);
      o.index++;
      o.responseIndex = 0;
      o.contributions = [];
      if (o.index >= o.quote.targets.length) {
        o.status = 'completed';
        if (o.order.kind === 'incorporate-domain' && o.results.every((x) => x.success)) {
          const transfer = incorporateDomain15(
            s,
            scenario,
            b,
            o.authorization.realmId,
            o.order.targetRealmId,
            o.id,
            o.quote.title.nonLanded,
          );
          if (transfer.treasury > 0n)
            f(`inc5-${o.id}-treasury`, {
              kind: 'fealty-transfer',
              authorization: {
                realmId: o.order.targetRealmId,
                characterId: transfer.characterId,
                mode: 'expert',
                kind: 'order',
                reference: o.id,
              },
              targetRealmId: o.authorization.realmId,
              gold: transfer.treasury,
              points: regencyPoints(0n),
              reference: o.id,
            });
        }
      }
      return;
    }
    if (o.order.kind === 'diplomacy' && o.quote.diplomatic) {
      const targetRealmId = o.order.targetRealmId;
      const nonLanded =
        o.order.treaty === 'vassal' &&
        scenario.realms.find((r) => r.id === targetRealmId)?.domainType === 'holding';
      const salary = goldUnits(
        (o.order.offerTribute ?? 0n) +
          (o.order.offerTribute === undefined
            ? 0n
            : (s.tributes ?? [])
                .filter((t) => t.payer === o.authorization.realmId && t.recipient === targetRealmId)
                .reduce((n, t) => n + t.amount, 0n)),
      );
      resolveDiplomaticAgreement15(
        s,
        o.authorization,
        o.order,
        o.quote.diplomatic.reactionUnits,
        result.success,
      );
      if (result.success && o.order.assets?.length)
        completeDiplomaticAssets15(
          s,
          scenario,
          b,
          o.authorization.realmId,
          o.order,
          o.quote.diplomatic.assets,
          o.id,
        );
      if (o.order.offerGold > 0n)
        f(
          `inc5-${o.id}-offer-settle`,
          result.success
            ? {
                kind: 'diplomatic-gold',
                authorization: o.authorization,
            reservationId: `inc5-${o.id}-${o.diplomaticImprovement?.status === 'revised' ? 'improved-offer' : 'offer'}`,
                targetRealmId: o.order.targetRealmId,
              }
            : {
                kind: 'release',
                authorization: o.authorization,
                reservationId: `inc5-${o.id}-${o.diplomaticImprovement?.status === 'revised' ? 'improved-offer' : 'offer'}`,
              },
        );
      if (result.success && o.order.demandGold > 0n) {
        const a: RegencyAuthorization15 = {
          realmId: o.order.targetRealmId,
          characterId: rulingRegent(scenario, o.order.targetRealmId, s)!.id,
          mode: 'basic',
          kind: 'selected-policy',
          reference: 'npc-diplomatic-response',
        };
        for (const stage of ['reserve', 'commit'] as const)
          financialReservation(f, `inc5-${o.id}-demand`, a, o.order.demandGold, 0n, stage);
        f(`inc5-${o.id}-demand-settle`, {
          kind: 'diplomatic-gold',
          authorization: a,
          reservationId: `inc5-${o.id}-demand`,
          targetRealmId: o.authorization.realmId,
        });
      }
      o.index++;
      o.responseIndex = 0;
      o.status = 'completed';
      if (result.success && nonLanded && nonLandedRegent(scenario, o.order.targetRealmId))
        incorporateDomain15(
          s,
          scenario,
          b,
          o.authorization.realmId,
          o.order.targetRealmId,
          o.id,
          true,
          salary,
        );
      return;
    }
    if (result.success) {
      const province = s.provinces.find((p) => p.id === t.provinceId)!;
      if (isStrategicOrder15(o.order) && o.quote.strategic) {
        o.execution = resolveStrategic15(
          s,
          scenario,
          o.authorization,
          o.order,
          o.quote.strategic,
          o.id,
          o.index,
        );
      } else if (isPoliticalOrder15(o.order) && o.quote.political) {
        o.execution = resolvePolitics15(
          s,
          scenario,
          b,
          o.authorization,
          o.order,
          o.quote.political,
          o.id,
        );
      } else if (isTradeMagicOrder15(o.order) && o.quote.extension) {
        o.execution = resolveTradeMagic15(
          s,
          scenario,
          o.authorization,
          o.order,
          o.quote.extension,
          o.id,
        );
      } else if (o.order.kind === 'rule-province') {
        const oldPotential = sourcePotential(scenario, province.id, province.level);
        province.level++;
        const potential = sourcePotential(scenario, province.id, province.level);
        // Reuse the recovered capacity and grandfather policy. Never delete Source identities.
        // Elven/geographic exceptions and initial excess survive; only later developed excess can fall.
        if (potential < oldPotential) {
          const sources = s.holdings.filter(
            (h) => h.provinceId === province.id && h.type === 'source' && !h.destroyed,
          );
          let excess =
            sources.reduce((n, h) => n + h.level, 0) -
            holdingCapacityLimit(scenario, province.id, 'source', potential);
          while (excess-- > 0) {
            const largest = sources
              .filter((h) => h.level > 0)
              .sort((a, b) => b.level - a.level || compareIds(a.id, b.id))[0];
            if (largest) largest.level--;
          }
        }
      } else if (o.order.kind === 'create-holding') {
        const id = `holding-${s.nextId++}`;
        if (s.holdings.some((h) => h.id === id))
          throw new Error('Cannot safely allocate a new holding identity');
        s.holdings.push({
          id,
          realmId: o.quote.realmId,
          provinceId: province.id,
          type: t.holdingType!,
          level: 0,
          contested: false,
        });
      } else {
        const { records } = group(s, t.holdingId!);
        const writable = [...records]
          .filter((h) => h.level < 15)
          .sort((a, b) => compareIds(a.id, b.id))[0];
        if (!writable) throw new Error('No safe constituent record for development');
        writable.level++;
      }
    }
    o.index++;
    o.responseIndex = 0;
    o.contributions = [];
  }
  if (!t || o.index === o.quote.targets.length) {
    if (o.order.kind === 'recruit-lieutenant' && o.quote.recruit)
      o.execution = { kind:'strategic', assetIds:[recruitLieutenant15(s,scenario,o.quote.recruit,o.authorization.realmId,o.id)], output:goldUnits(0n) };
    if (!t && isStrategicOrder15(o.order) && o.quote.strategic)
      o.execution = resolveStrategic15(
        s,
        scenario,
        o.authorization,
        o.order,
        o.quote.strategic,
        o.id,
        0,
      );
    if (o.order.kind === 'declare-war') {
      warProblem15(s, o.order.targetRealmId, o.authorization.realmId);
      declarePCWar(s, scenario, o.authorization.realmId, o.order.targetRealmId);
    }
    if (!t && isPoliticalOrder15(o.order) && o.quote.political)
      o.execution = resolvePolitics15(
        s,
        scenario,
        b,
        o.authorization,
        o.order,
        o.quote.political,
        o.id,
      );
    if (o.order.kind === 'increase-court') {
      const c = p.courts.find((c) => c.realmId === o.quote.realmId)!;
      c.level++;
      c.actionLevels.push({ ordinal: actionOrdinal15(s.turn, ph.round) + 1, level: c.level });
      c.upkeepLevels.push({ seasonIndex: s.turn + 1, level: c.level });
    }
    if (o.order.kind === 'build-palace') {
      let palace = p.palaces.find(
        (a) =>
          a.realmId === o.quote.realmId &&
          a.provinceId === (o.order as { provinceId: string }).provinceId,
      );
      if (!palace) {
        palace = {
          id: `palace-${s.nextId++}`,
          realmId: o.quote.realmId,
          provinceId: o.order.provinceId,
          level: 0,
          fundedSeason: s.turn,
          fundedLevel: 0,
          builds: [],
        };
        p.palaces.push(palace);
      }
      palace.builds.push({
        orderId: o.id,
        builtSeason: s.turn,
        dueOrdinal: actionOrdinal15(s.turn, ph.round) + 1,
        completed: false,
      });
    }
    o.status = 'completed';
  }
}
function reduce(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  eventId: string,
  r: CourtRequest15,
  f: Financial,
  lifecycleVersion?: 1,
  strategicItemsVersion?: 1,
  militaryVersion?: MilitaryVersion15,
  payrollVersion?: 1,
  /** The second reduction of one event (an NPC decision's action) does not settle again. */
  continuation = false,
) {
  // Explicit DM action waivers live on their exact financial reservations. Maintenance
  // and AI authorizations keep real prices, even when the realm also has DM authority.
  const ordinaryFinance = f;
  f = (id, request) => ordinaryFinance(id,
    request.kind === 'reserve' && dmControls(s, request.authorization.realmId, request.authorization) &&
      !r.kind.startsWith('maintenance-')
      ? { ...request, reservation: { ...request.reservation, dmFunded: true } } : request);
  if (payrollVersion === 1) {
    // Older payroll left its paid reservation 'reserved' (still encumbering gold). The first
    // versioned event settles all of those once; versioned payroll then settles its own.
    const stale = (s.regency15?.state.reservations ?? [])
      .filter((x) => x.purpose === 'payroll' && x.status === 'reserved')
      .map((x) => x.id);
    if (stale.length && !continuation)
      f(`inc5-${eventId}-payroll-settlement`, { kind: 'payroll-settlement', reservationIds: stale });
    const unversioned = f;
    f = (id, request) =>
      unversioned(id, request.kind === 'payroll' ? { ...request, payrollVersion: 1 } : request);
  }
  // Increment 6 checkpoint: older events keep immediate marches; new events activate once.
  if (militaryVersion) {
    const cp = projection(s);
    if (!cp.militaryRules15)
      cp.militaryRules15 = { version: militaryVersion >= 4 ? 2 : 1, since: courtEventCount15(s) };
    else if (militaryVersion >= 4 && cp.militaryRules15.version === 1)
      cp.militaryRules15 = { ...cp.militaryRules15, version: 2 };
  }
  if (strategicItemsVersion) initializeStrategicItems15(s,scenario);
  if(r.kind==='reserve'&&r.order.kind==='adventure-entrance')
    for(const member of partyMembers(r.order.participant))openPack15(s,scenario,member.id);
  recordCrystalSight15(s);
  // Only resolve can append a result or complete an order. Other requests used to
  // allocate and compare the entire order ledger twice for every selector and step.
  const prior = lifecycleVersion && r.kind === 'resolve' ? orderProgress15(s) : undefined;
  const priorDeaths = projection(s).intelligence?.deaths.length ?? 0;
  const before = ['original-npc-intent', 'reserve', 'commit', 'release', 'respond', 'npc-response',
    'diplomatic-response'].includes(r.kind) ? undefined : deploymentIds15(s);
  reduceCore(s, scenario, b, eventId, r, f, lifecycleVersion, militaryVersion);
  // A single round boundary can resolve several battles and successions.
  // The financial journal must see the final ruler set exactly once.
  if (militaryVersion && militaryVersion >= 4 &&
      projection(s).intelligence?.deaths.slice(priorDeaths).some(d => d.ruler && d.id.startsWith('battle-')))
    f(`inc5-${eventId}-succession`, { kind: 'sync-rulers' });
  if (prior) awardResolvedExperience15(s,scenario,b,prior);
  if (prior||r.kind==='battle-complete') trainComputerActors15(s,scenario,b);
  recordCrystalSight15(s);
  if (r.kind === 'resolve') {
    const order = projection(s).orders.find((o) => o.id === r.orderId);
    if (r.expedition) {
      if(order?.order.kind!=='adventure-entrance'||order.status!=='completed')throw Error('Expedition rewards require a completed Adventure.');
      const realmId=order.authorization.realmId;
      const gp=applySettlement15(s,b,order.id,realmId,r.expedition);
      if(gp)f('inc5-'+order.id+'-gold',{kind:'adventure-gold',realmId,reference:eventId,gold:goldUnits(BigInt(gp/50)*3n)});
      const dead=r.expedition.shares.filter(a=>a.lethal).map(a=>a.id);
      const ruler=rulingRegent(scenario,realmId,s)?.id;
      dead.sort((a,b)=>Number(a===ruler)-Number(b===ruler)||compareIds(a,b));
      for(const [i,id] of dead.entries()){
        const d=s.characters?.find(d=>d.realmId===realmId&&d.regentId===id);
        if(!d)throw Error('Missing expedition casualty.');
        const key=order.id+'-death-'+i;
        const death=recordCharacterDeath15(s,scenario,id,d.id,key,2,b);
        if(death){
          f('inc5-'+order.id+'-succession',{kind:'sync-rulers'});
          if(death.realmId===s.playerRealm&&!projection(s).intelligence?.deaths.find(d=>d.id===key)?.successorId&&campaignOutcomeBoundary15(s))
            reduceCampaignOutcome15(s,scenario,eventId,'campaign-outcome',death);
        }
      }
      recordCrystalSight15(s);
    }
    if (r.rescueOwnerId) {
      if (order?.status !== 'completed' || order.order.kind !== 'adventure-entrance' ||
          !partyMembers(order.order.participant).some(m => m.id === r.rescueOwnerId))
        throw Error('Invalid rescue recipient or order.');
      const reward = rescueReward(order.order.version, r.rescueOwnerId);
      const inventory = projection(s).strategicItems;
      if (!inventory || inventory.instances.some(i => i.id === reward.instanceId))
        throw Error('Missing strategic inventory or duplicate rescue.');
      inventory.instances = [...inventory.instances, {
        id: reward.instanceId, originalItemId: reward.originalItemId, sourceIndex: reward.sourceIndex,
        originalOwnerId: reward.ownerId, ownerId: reward.ownerId, worn: null, charges: null, consumed: false,
      }];
    }
    const intent = projection(s).originalAI?.realms.find(
      (a) => a.realmId === r.authorization.realmId,
    );
    if (intent && order?.status === 'completed' && order.order.kind === 'declare-war')
      intent.oldEnemy = order.order.targetRealmId;
  }
  if (
    'authorization' in r &&
    (r.kind === 'reserve' ||
      r.kind === 'end-slot' ||
      (r.kind === 'military' && !['fund', 'join', 'split'].includes(r.action.kind)))
  ) {
    const intent = projection(s).originalAI?.realms.find(
      (a) => a.realmId === r.authorization.realmId,
    );
    if (intent) {
      intent.selected = null;
      intent.index = null;
    }
  }
  if ('authorization' in r && ['end-slot', 'reserve'].includes(r.kind))
    markPoliticalOwnerOpportunity15(s, r.authorization.realmId);
  if (r.kind === 'respond' || r.kind === 'npc-response') {
    const target = projection(s).orders.find((o) => o.id === r.orderId)?.quote.political?.groupKey;
    if (target) markPoliticalOwnerOpportunity15(s, r.authorization.realmId, target);
  }
  refreshPoliticalMilitary15(s, scenario, b);
  if (projection(s).incorporations?.length) refreshTitlePermissions15(s, scenario, b);
  if (before) refreshSpotting15(s, scenario, before);
}
function openingProjection(open: CourtActionsState15['opening'], scenario?: Scenario): CourtProjection15 {
  return {
    ...(open.toolkit ? { toolkit: structuredClone(open.toolkit) } : {}),
    seasonIndex: open.seasonIndex,
    awaitingMaintenance: false,
    courts: open.realms.map((r) => ({
      realmId: r.id,
      level: r.court ?? 1,
      seat: scenario?.realms.find(realm => realm.id === r.id)?.capital ?? null,
      grandfather: (r.court ?? 1) === 1 && !scenario?.realms.find(realm => realm.id === r.id)?.capital,
      fundedThroughSeason: open.seasonIndex,
      actionLevels: [
        { ordinal: actionOrdinal15(open.seasonIndex, open.domainTurn.round), level: r.court ?? 1 },
      ],
      upkeepLevels: [{ seasonIndex: open.seasonIndex, level: r.court ?? 1 }],
    })),
    consents: [],
    palaces: [],
    appointments: [],
    orders: [],
    endedSlots: [],
    nominations: [],
  };
}
function courtOpening15(n: State, maintenanceFirst: boolean, seasonIndex = n.turn) {
  return {
    ...(n.dmToolkit ? { toolkit: structuredClone(n.dmToolkit) } : {}),
    ...(maintenanceFirst ? { maintenanceFirst: true as const } : {}),
    seasonIndex,
    rng: n.rng,
    nextId: n.nextId,
    domainTurn: structuredClone(n.domainTurn!),
    realms: n.realms.map((r) => ({
      id: r.id,
      regentId: r.regentId,
      actions: r.actions,
      eliminated: r.eliminated,
      controller: r.controller,
      lieutenantOf: r.lieutenantOf,
      incorporatedInto: r.incorporatedInto,
      court: r.court,
    })),
    provinces: structuredClone(n.provinces),
    holdings: structuredClone(n.holdings),
    ...(n.characters ? { characters: structuredClone(n.characters) } : {}),
  };
}

/** The same opening data starts each subsystem at first use or at a seasonal checkpoint. */
function courtOpenings15(n: State, atEventIndex: number) {
  return {
    outcomeOpening: () => ({
      atEventIndex, outcome: n.outcome, crowned: n.crowned,
      victoryTarget: n.victoryTarget, campaignOutcomes15: structuredClone(n.campaignOutcomes15),
    }),
    campaignOpening: () => ({
      atEventIndex, eventOptions: structuredClone(n.eventOptions), difficulty: n.difficulty,
      gorgonAnuireDiplomacy: n.gorgonAnuireDiplomacy,
      ...(n.expireIdleWarsFrom !== undefined ? { expireIdleWarsFrom: n.expireIdleWarsFrom } : {}),
      gorgonPlotStage: n.gorgonPlotStage, gorgonAllyRealmId: n.gorgonAllyRealmId,
      pendingGorgonScenes: [...n.pendingGorgonScenes], lastCampaignEventTurn: n.lastCampaignEventTurn,
      eventHistory: structuredClone(n.eventHistory), log: structuredClone(n.log),
      surplus: n.realms.map((r) => ({ realmId: r.id, amount: r.surplusIncome })),
    }),
    warfareOpening: () => ({ atEventIndex, log: structuredClone(n.log) }),
    fealtyOpening: () => ({
      atEventIndex,
      allowLandedVassalIncorporation: n.allowLandedVassalIncorporation ?? false,
      ...(n.ports ? { ports: structuredClone(n.ports) } : {}),
    }),
    diplomacyOpening: () => ({
      atEventIndex,
      ...(n.tributes ? { tributes: structuredClone(n.tributes) } : {}),
      ...(n.warDeclarations ? { warDeclarations: structuredClone(n.warDeclarations) } : {}),
    }),
    maintenanceOpening: () => ({
      atEventIndex,
      reports: structuredClone(n.reports),
      ...(n.seasonFlow
        ? {
            seasonFlow: {
              phase: n.seasonFlow.phase,
              transitionId: n.seasonFlow.transitionId,
              ...(n.seasonFlow.initialCouncil === undefined
                ? {}
                : { initialCouncil: n.seasonFlow.initialCouncil }),
            },
          }
        : {}),
    }),
    politicsOpening: () => ({ atEventIndex, treaties: structuredClone(n.treaties) }),
    commerceOpening: () => ({
      atEventIndex,
      armies: structuredClone(n.armies),
      effects: structuredClone(n.effects),
      tradeRoutes: structuredClone(n.tradeRoutes),
      ...(n.fortifications ? { fortifications: structuredClone(n.fortifications) } : {}),
      ...(n.leyLines ? { leyLines: structuredClone(n.leyLines) } : {}),
      ...(n.roads ? { roads: structuredClone(n.roads) } : {}),
    }),
  };
}

type CouncilBase15 = NonNullable<CourtActionsState15['checkpoint']>;
/** Covers the two synchronized openings, including all previously active subsystems.
 * This detects accidental damage. Local saves are not authenticated audit logs. */
function councilFingerprint15(s: State) {
  const d = s.courtActions15!;
  // Exclude the checkpoint's own digest from the serialized input.
  const base = { ...d.checkpoint!, fingerprint: undefined };
  const content = {
    scenario: s.scenarioFingerprint, rules: s.domainRules, opening: d.opening, base,
    modules: base.activated.map(k => d[k]), resources: s.regency15!.opening,
  };
  return overlayFingerprint(JSON.parse(JSON.stringify(content, (_, v) =>
    typeof v === 'bigint' ? v.toString() : v)));
}

/** Roll both verified journals together only at a closed, parked Council. */
export function checkpointCampaign15(s: State, scenario: Scenario, b: CharacterOverlays35): State {
  const previous = s.courtActions15;
  if (!previous?.opening.maintenanceFirst || s.turn < 2 || s.fullHistory15 ||
      s.seasonFlow?.phase !== 'council' || previous.checkpoint?.seasonIndex === s.turn ||
      s.regency15?.events.at(-1)?.seasonIndex === s.turn) return s;
  const projection = compactCourtProjection15(s);
  if (projection === previous.state) return s;
  validateCourtActions15(s, scenario, b);
  const recent = (entry: { turn: number }) => entry.turn >= s.turn - 1;
  const n: State = {
    ...s,
    regency15: checkpointRegency15(s, scenario, b),
    log: s.log.filter(recent),
    eventHistory: s.eventHistory.filter(recent),
    reports: s.reports.filter(recent),
  };
  const factories = courtOpenings15(n, 0);
  const activated = (Object.keys(factories) as CouncilBase15['activated']).filter(k => previous[k]);
  const checkpoint: CouncilBase15 = {
    version: 1, seasonIndex: s.turn, eventOffset: courtEventCount15(s),
    logOffset: (previous.checkpoint?.logOffset ?? 0) + s.log.length - n.log.length,
    characterRevision: s.characterEditor?.revisions.length ?? 0,
    projection: isImmutableData(s) ? projection : structuredClone(projection),
    evidence: compactCourtEvidence15(s), activated, fingerprint: '',
  };
  // The original season is still needed for the initial Council's special rules.
  n.courtActions15 = {
    version: 1, opening: courtOpening15(n, true, previous.opening.seasonIndex),
    checkpoint, events: [], state: projection,
  };
  for (const k of activated) Object.assign(n.courtActions15, { [k]: factories[k]() });
  checkpoint.fingerprint = councilFingerprint15(n);
  const result = isImmutableData(s) ? freezeData(n) : structuredClone(n);
  validateCourtActions15(result, scenario, b);
  return result;
}

function validateCouncilBase15(s: State) {
  const d = s.courtActions15!, base = d.checkpoint, r = s.regency15!;
  if (!base) {
    if (r.opening.checkpoint) throw Error('Missing matching Court checkpoint');
    return;
  }
  const last = base.projection.maintenance?.boundaries.at(-1);
  if (s.fullHistory15 || !d.opening.maintenanceFirst || !r.opening.checkpoint ||
      base.seasonIndex !== r.startedSeason || base.seasonIndex !== r.opening.checkpoint.closedSeason + 1 ||
      base.seasonIndex <= d.opening.seasonIndex || base.seasonIndex > s.turn ||
      base.projection.seasonIndex !== base.seasonIndex || !base.projection.awaitingMaintenance ||
      last?.stage !== 'closed' || last.season !== base.seasonIndex - 1 ||
      d.maintenanceOpening?.seasonFlow?.phase !== 'council' ||
      d.opening.domainTurn.round !== 3 ||
      d.opening.domainTurn.cursor !== d.opening.domainTurn.order.length - 1 ||
      base.characterRevision > (s.characterEditor?.revisions.length ?? 0) ||
      !base.activated.includes('commerceOpening') || !base.activated.includes('politicsOpening') ||
      !base.activated.includes('maintenanceOpening') ||
      new Set(base.activated).size !== base.activated.length ||
      base.activated.some(k => d[k]?.atEventIndex !== 0) ||
      base.evidence.some(e => e.seasonIndex >= base.seasonIndex) ||
      base.fingerprint !== councilFingerprint15(s))
    throw Error('Invalid Court / Regency Council checkpoint');
}

export function initializeCourtActions15(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  maintenanceFirst = false,
): State {
  context(s, scenario, b);
  validateRegencyState15(s, scenario, false, b);
  if (s.seasonFlow && s.seasonFlow.phase !== 'actions')
    throw new Error(
      'Court actions require an explicit action-phase checkpoint; Council/Maintenance are not bypassed',
    );
  if (s.courtActions15 || s.pendingDomainAction)
    throw new Error('Court/action state already initialized or legacy dispute pending');
  if (
    (s.domainTurn && (s.domainTurn.round !== 1 || s.domainTurn.cursor !== 0)) ||
    s.realms.some((r) => hasActionBudget(scenario, r) && r.actions !== 3)
  )
    throw new Error(
      'An unused seasonal action checkpoint is required; prior actor/slot usage is never invented',
    );
  const n = structuredClone(s);
  if (!n.domainTurn) initializeDomainTurn(n, true);
  const opening = courtOpening15(n, maintenanceFirst);
  n.courtActions15 = { version: 1, opening, events: [], state: openingProjection(opening, scenario) };
  validateCourtActions15(n, scenario, b);
  return n;
}
/** Replay position after a validated journal's last event. In memory only: never persisted,
 * never trusted across loads, and never mutated after capture (a resume works on a clone). */
type CourtCheckpoint15 = {
  shadow: State;
  expectedFinancial?: Set<string>;
  resourceCount: number;
  eventCount: number;
  resourcePrefix?: { eventCount: number; projection: RegencyProjection15 };
};
/** Verdicts for deeply frozen states validated against these exact frozen rules inputs. */
const verifiedCourt15 = new WeakMap<
  State,
  { scenario: Scenario; b: CharacterOverlays35; strict: boolean; checkpoint: CourtCheckpoint15 }
>();
let courtReplayMode15: 'incremental' | 'full' | 'cross-check' = 'incremental';
/** Read-only evidence for the command's structural check. Mutable states and
 * cross-checks never acquire a shortcut here. */
export function verifiedCourtShape15(s: State) {
  return courtReplayMode15 === 'incremental' && verifiedCourt15.has(s);
}
const replayCounts15 = { cached: 0, resumed: 0, full: 0 };
/** Diagnostics: 'full' restores unconditional replay from the opening; 'cross-check' also runs
 * that full replay after every resume and throws if the replay positions differ (exactly, a
 * member holding undefined counting as absent). */
export function setCourtReplayMode15(mode: typeof courtReplayMode15) {
  courtReplayMode15 = mode;
}
export function courtReplayCounts15(reset = false) {
  const counts = { ...replayCounts15 };
  if (reset) Object.assign(replayCounts15, { cached: 0, resumed: 0, full: 0 });
  return counts;
}
/** Structure of a resumed journal's new part. The events prefix and checkpoints are identical to
 * the validated parent's (resumable15), and the codec has no cross-field checks, so they encode
 * as before; any failure re-encodes the whole journal to raise its usual error. */
const courtJournalTail15 = courtActions15Codec.pick({ version: true, events: true });
function encodeCourtTail15(d: CourtActionsState15, eventCount: number) {
  try {
    z.encode(courtJournalTail15, { version: d.version, events: d.events.slice(eventCount) });
    // Projection members that are deeply frozen and already encoded keep that wire form.
    return { state: encodeCourtProjection15(d.state) };
  } catch {
    return z.encode(courtActions15Codec, d);
  }
}
const campaignReplayFields15 = [
  'eventOptions', 'gorgonAnuireDiplomacy', 'expireIdleWarsFrom', 'difficulty', 'gorgonPlotStage',
  'gorgonAllyRealmId', 'pendingGorgonScenes', 'lastCampaignEventTurn', 'eventHistory',
] as const;
/** Fields a full replay rebuilds from the journal openings and events instead of inheriting. */
function replayOwnedFields15(d: CourtActionsState15) {
  const owned = new Set<string>([
    'turn',
    'rng',
    'nextId',
    'domainTurn',
    'provinces',
    'holdings',
    'characters',
    'courtActions15',
    'regency15',
    'characterEditor',
    'realms',
  ]);
  const add = (...keys: string[]) => keys.forEach((k) => owned.add(k));
  if (d.outcomeOpening) add('outcome', 'crowned', 'victoryTarget', 'campaignOutcomes15');
  if (d.maintenanceOpening) add('reports', 'seasonFlow');
  // Before its reset the chronicle is append-only scratch: reducers only slice their own new
  // entries, and the Gorgon report lookup runs after the campaign-event reset.
  if (d.campaignOpening) add(...campaignReplayFields15, 'log');
  if (d.warfareOpening) add('log');
  if (d.fealtyOpening) add('ports', 'allowLandedVassalIncorporation');
  if (d.diplomacyOpening) add('tributes', 'warDeclarations');
  if (d.politicsOpening) add('treaties');
  if (d.commerceOpening)
    add('armies', 'fortifications', 'effects', 'leyLines', 'roads', 'tradeRoutes');
  return owned;
}
const replayOwnedRealmFields15 = [
  'regentId',
  'actions',
  'eliminated',
  'controller',
  'lieutenantOf',
  'incorporatedInto',
  'court',
  'treasury',
  'regency',
];
// The first post-opening Council installs these checkpoints at the next event.
// Full replay seeds the formerly inherited fields from them *before* processing
// the prefix. Reuse that prefix only if it would have had exactly the same inputs.
// The chronicle is reset at the event itself, after its earlier warfare reset.
function matchesCouncilOpening15(parent: State, d: CourtActionsState15, count: number) {
  const prior = parent.courtActions15!, opening = d.campaignOpening;
  if (!prior.warfareOpening || prior.campaignOpening || !opening ||
      opening.atEventIndex !== count || d.events[count]?.request.kind !== 'campaign-events')
    return false;
  for (const key of [...campaignReplayFields15, 'log'] as const)
    if (!sameData(opening[key], parent[key])) return false;
  if (!sameDefinedData(opening.surplus, parent.realms.map(r => ({ realmId: r.id, amount: r.surplusIncome }))))
    return false;
  // encodeCourtTail15 checks only new events and the projection. Validate every
  // new opening here, including unknown fields and exact quantity types.
  z.encode(courtActions15Codec.shape.campaignOpening, opening);
  if (prior.diplomacyOpening) return sameData(prior.diplomacyOpening, d.diplomacyOpening);
  const dp = d.diplomacyOpening;
  if (!dp || dp.atEventIndex !== count || !sameData(dp.tributes, parent.tributes) ||
      !sameData(dp.warDeclarations, parent.warDeclarations)) return false;
  z.encode(courtActions15Codec.shape.diplomacyOpening, dp);
  return true;
}
/** A child journal may resume its parent's replay position only when a full replay of the child
 * would reach that same position: identical openings, event and Regency prefixes, character
 * revisions and every field the replay inherits. Anything else replays from the opening. */
function resumable15(parent: State, s: State, from: CourtCheckpoint15) {
  const pd = parent.courtActions15,
    d = s.courtActions15,
    pr = parent.regency15,
    r = s.regency15;
  if (!pd || !d || !pr || !r || pd.version !== d.version) return false;
  if (pd.events.length !== from.eventCount || d.events.length <= from.eventCount) return false;
  const council = !pd.campaignOpening && d.campaignOpening && matchesCouncilOpening15(parent, d, from.eventCount);
  for (const k of courtJournalOpenings15) {
    if (council && (k === 'campaignOpening' || k === 'diplomacyOpening')) continue;
    if (!sameData(pd[k], d[k])) return false;
  }
  if (!isFrozenAppend(pd.events, d.events))
    for (let i = 0; i < from.eventCount; i++) if (!sameData(pd.events[i], d.events[i])) return false;
  const regencyKeys = new Set([...Object.keys(pr), ...Object.keys(r)]);
  for (const k of regencyKeys)
    if (k !== 'events' && k !== 'state' && !sameData(pr[k as keyof typeof pr], r[k as keyof typeof r]))
      return false;
  if (r.events.length < pr.events.length) return false;
  if (!isFrozenAppend(pr.events, r.events))
    for (let i = 0; i < pr.events.length; i++) if (!sameData(pr.events[i], r.events[i])) return false;
  if (!sameData(parent.characterEditor, s.characterEditor)) {
    // A resolution can train an NPC. Replaying that one event reproduces and checks
    // the new personal revisions below. The entire previous prefix must be intact.
    const old = parent.characterEditor, next = s.characterEditor;
    const tail = d.events[from.eventCount];
    if (!old || !next || old.version !== next.version || d.events.length !== from.eventCount + 1 ||
        tail?.request.kind !== 'resolve' || tail.characterRevision !== old.revisions.length ||
        next.revisions.length <= old.revisions.length ||
        !old.revisions.every((v, i) => sameData(v, next.revisions[i]))) return false;
  }
  const owned = replayOwnedFields15(d);
  for (const k of new Set([...Object.keys(parent), ...Object.keys(s)]))
    if (!owned.has(k) && !sameData(parent[k as keyof State], s[k as keyof State])) return false;
  if (parent.realms.length !== s.realms.length) return false;
  const ownedRealm = new Set(replayOwnedRealmFields15);
  if (d.campaignOpening) ownedRealm.add('surplusIncome');
  for (let i = 0; i < s.realms.length; i++) {
    const a = parent.realms[i]!,
      c = s.realms[i]!;
    if (a.id !== c.id) return false;
    for (const k of new Set([...Object.keys(a), ...Object.keys(c)]))
      if (!ownedRealm.has(k) && !sameData(a[k as keyof typeof a], c[k as keyof typeof c]))
        return false;
  }
  return true;
}
/** Validates deterministic effects and financial links; never credits or executes anything on load. */
export function validateCourtActions15(
  s: State,
  scenario?: Scenario,
  b?: CharacterOverlays35,
  allowSeasonHandoff = false,
) {
  // Serialization needs only the structural checks below. The exact frozen state
  // already passed those (including duplicate IDs) during its strict semantic replay.
  if (!scenario && !b && courtReplayMode15 === 'incremental' && verifiedCourt15.get(s)?.strict)
    return;
  verifyCourtActions15(s, scenario, b, allowSeasonHandoff, {});
}
/** Same verdict as validateCourtActions15(s), resuming from `parent`'s validated replay position
 * when a full replay of `s` provably reaches it; otherwise replays from the opening. */
export function validateCourtActionsAfter15(
  s: State,
  parent: State,
  scenario: Scenario,
  b: CharacterOverlays35,
) {
  const checkpoint = verifyCourtActions15(parent, scenario, b, false, { capture: true });
  verifyAfter15(s, parent, scenario, b, checkpoint);
}
/** The narrow private fork can encounter a newly writable branch. Discard its
 * uncommitted shadow and require the complete independent replay in that case. */
function verifyAfter15(
  s: State,
  parent: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  checkpoint?: CourtCheckpoint15,
) {
  try {
    verifyCourtActions15(s, scenario, b, false, { resume: { parent, checkpoint } });
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    verifyCourtActions15(s, scenario, b, false, {});
  }
}
/** Full semantic replay, or (in-session only) a cached verdict for the same deeply frozen state
 * and rules inputs, or a resume from the parent's validated replay position. */
function verifyCourtActions15(
  s: State,
  scenario: Scenario | undefined,
  b: CharacterOverlays35 | undefined,
  allowSeasonHandoff: boolean,
  run: { capture?: boolean; resume?: { parent: State; checkpoint?: CourtCheckpoint15 } },
): CourtCheckpoint15 | undefined {
  if (scenario && b && courtReplayMode15 !== 'full') {
    const known = verifiedCourt15.get(s);
    if (known && known.scenario === scenario && known.b === b && (known.strict || allowSeasonHandoff)) {
      replayCounts15.cached++;
      return known.checkpoint;
    }
  }
  const d = s.courtActions15;
  if (!d && s.regency15?.opening.checkpoint) throw Error('Missing matching Court checkpoint');
  if (!d && s.campaignOutcomes15) throw Error('Campaign outcomes require their Court execution journal');
  if (s.holdings.some((h) => h.suppression15) && !d?.state.politics)
    throw new Error('Holding suppression requires its political execution journal');
  if (!d) return;
  const fullResources = courtReplayMode15 === 'incremental' && s.regency15 &&
    verifiedRegencyProjection15(s.regency15);
  const from =
    scenario &&
    b &&
    courtReplayMode15 !== 'full' &&
    run.resume?.checkpoint &&
    (fullResources || run.resume.checkpoint.expectedFinancial) &&
    resumable15(run.resume.parent, s, run.resume.checkpoint)
      ? run.resume.checkpoint
      : undefined;
  const wire = from ? encodeCourtTail15(d, from.eventCount) : z.encode(courtActions15Codec, d);
  if (!s.regency15) throw new Error('Court actions require the shared RP journal');
  const replayed = from ? d.events.slice(from.eventCount) : d.events;
  const lastId = d.events.at(-1)?.id;
  if (from && d.events.length === from.eventCount + 1
      ? d.events.findIndex((e) => e.id === lastId) !== from.eventCount
      : new Set(d.events.map((e) => e.id)).size !== d.events.length)
    throw new Error('Duplicate court/action transaction ID');
  // Structure alone is sufficient for serialization; full semantic replay is mandatory on load/execution.
  if (!scenario || !b) return;
  if (!from) validateCouncilBase15(s);
  const base = d.checkpoint;
  const alreadyActive = (opening: { atEventIndex: number } | undefined) =>
    !!opening && base?.activated.some(k => d[k] === opening);
  const cacheable = isImmutableData(s) && isImmutableData(scenario) && isImmutableData(b);
  replayCounts15[from ? 'resumed' : 'full']++;
  // A resumed shadow shares its closed Maintenance boundaries (see the checkpoint below).
  const single = from && replayed.length === 1 ? replayed[0] : undefined;
  const shadow = from
    ? forkStep15(from.shadow, scenario, single?.request, single?.npcIntent)
    // Both journals are rebuilt immediately from their openings and event prefixes.
    : structuredClone({ ...s, courtActions15: undefined, regency15: undefined }) as State,
    open = d.opening;
  const oo = d.outcomeOpening;
  // resumable15 proved the entire prefix and its activation indices identical.
  // A new activation can therefore occur only in the tail. For the two one-shot
  // systems a second activation in that tail still invalidates the journal.
  const first = (
    opening: { atEventIndex: number } | undefined,
    matches: (event: CourtActionsState15['events'][number]) => boolean,
  ) => {
    if (alreadyActive(opening)) return 0;
    if (from && opening && opening.atEventIndex < from.eventCount) return opening.atEventIndex;
    const i = replayed.findIndex(matches);
    return i < 0 ? -1 : (from?.eventCount ?? 0) + i;
  };
  const firstOutcome = first(oo, e => opensOutcome15(e.request, e.militaryVersion));
  if ((firstOutcome >= 0 && (!oo || oo.atEventIndex !== firstOutcome)) ||
    (firstOutcome < 0 && oo) || (!oo && s.campaignOutcomes15))
    throw Error('Missing campaign outcome execution checkpoint');
  if (oo && !from) {
    shadow.outcome = oo.outcome;
    shadow.crowned = oo.crowned;
    shadow.victoryTarget = oo.victoryTarget;
    shadow.campaignOutcomes15 = structuredClone(oo.campaignOutcomes15);
  }
  const mo = d.maintenanceOpening,
    begin = first(mo, (e) => e.request.kind === 'maintenance-begin');
  if ((mo && mo.atEventIndex !== begin) || (!mo && begin >= 0))
    throw new Error('Missing Maintenance execution checkpoint');
  if (mo && !from) {
    shadow.reports = structuredClone(mo.reports);
    shadow.seasonFlow = structuredClone(mo.seasonFlow);
  }
  if (!base && (
    open.domainTurn.round !== 1 ||
    open.domainTurn.cursor !== 0 ||
    open.realms.some(
      (r) => hasActionBudget(scenario, { ...realm(s, r.id), ...r }) && r.actions !== 3,
    )
  ))
    throw new Error('Invalid unused seasonal action checkpoint');
  if (!from) {
    shadow.turn = base?.seasonIndex ?? open.seasonIndex;
    shadow.rng = open.rng;
    shadow.nextId = open.nextId;
    shadow.domainTurn = structuredClone(open.domainTurn);
    shadow.provinces = structuredClone(open.provinces);
    shadow.holdings = structuredClone(open.holdings);
    if (courtReplayMode15 !== 'full') trackReplayHoldings15(shadow.holdings);
    shadow.characters = structuredClone(open.characters);
  }
  const cp = d.commerceOpening;
  const eo = d.campaignOpening;
  const firstCampaign = first(eo, (e) => ['campaign-events', 'campaign-options', 'campaign-scene', 'adventure-enable'].includes(e.request.kind));
  if ((firstCampaign >= 0 && (!eo || eo.atEventIndex !== firstCampaign)) || (firstCampaign < 0 && eo))
    throw Error('Missing original campaign-event execution checkpoint');
  if (eo && !from) {
    for (const key of campaignReplayFields15)
      Object.assign(shadow, { [key]: structuredClone(eo[key]) });
    for (const r of eo.surplus) {
      if (r.amount === undefined) delete realm(shadow, r.realmId).surplusIncome;
      else realm(shadow, r.realmId).surplusIncome = r.amount;
    }
  }
  const fo = d.fealtyOpening;
  const mandatoryFealty = (r: CourtRequest15) =>
    ['incorporation-option', 'fealty-pledge', 'fealty-donation'].includes(r.kind) ||
    (r.kind === 'reserve' && isTitleOrder15(r.order));
  const firstMandatory = first(fo, (e) => mandatoryFealty(e.request));
  const activation = fo && d.events[fo.atEventIndex]?.request;
  if (
    (!fo && firstMandatory >= 0) ||
    (fo && !alreadyActive(fo) &&
      (!activation ||
        (firstMandatory >= 0 && firstMandatory < fo.atEventIndex) ||
        !(
          mandatoryFealty(activation) ||
          activation.kind === 'end-slot' ||
          activation.kind === 'campaign-events' ||
          (activation.kind === 'reserve' &&
            activation.order.kind === 'diplomacy' &&
            activation.order.treaty === 'vassal')
        )))
  )
    throw Error('Missing fealty/title execution checkpoint');
  if (fo && !from) {
    shadow.ports = structuredClone(fo.ports);
    shadow.allowLandedVassalIncorporation = fo.allowLandedVassalIncorporation;
  }
  const wf = d.warfareOpening;
  // An empty saved suffix has no first event to restore the prior chronicle.
  if (!from && base && !d.events.length && (eo || wf))
    shadow.log = structuredClone((eo ?? wf)!.log);
  const firstWarfare = first(wf, (e) => opensWarfare15(e.request, e.militaryVersion));
  if ((firstWarfare >= 0 && (!wf || wf.atEventIndex !== firstWarfare)) || (firstWarfare < 0 && wf))
    throw Error('Missing warfare execution checkpoint');
  const dp = d.diplomacyOpening;
  const firstDiplomacy = first(dp,
    (e) =>
      ['incorporation-option', 'fealty-pledge', 'fealty-donation'].includes(e.request.kind) ||
      e.request.kind === 'campaign-events' ||
      (e.request.kind === 'reserve' && isTitleOrder15(e.request.order)) ||
      e.request.kind === 'renounce-agreement' ||
      (e.request.kind === 'reserve' && ['diplomacy', 'declare-war', 'assassinate-character'].includes(e.request.order.kind)),
  );
  if (
    (firstDiplomacy >= 0 && (!dp || dp.atEventIndex !== firstDiplomacy)) ||
    (firstDiplomacy < 0 && dp)
  )
    throw Error('Missing or invalid diplomatic execution checkpoint');
  if (dp && !from) {
    shadow.tributes = structuredClone(dp.tributes);
    shadow.warDeclarations = structuredClone(dp.warDeclarations);
  }
  const pp = d.politicsOpening,
    politicalEnables = replayed
      .map((e, i) => (e.request.kind === 'enable-politics' ? i : -1))
      .filter((i) => i >= 0);
  if (
    (pp && !from && !base && (politicalEnables.length !== 1 || politicalEnables[0] !== pp.atEventIndex)) ||
    ((!pp || from || base) && politicalEnables.length)
  )
    throw new Error('Missing or duplicated Increment7 activation checkpoint');
  if (pp && !from) shadow.treaties = structuredClone(pp.treaties);
  const enables = replayed
    .map((e, i) => (e.request.kind === 'enable-commerce' ? i : -1))
    .filter((i) => i >= 0);
  if ((cp && !from && !base && (enables.length !== 1 || enables[0] !== cp.atEventIndex)) ||
      ((!cp || from || base) && enables.length))
    throw new Error('Missing or duplicated Increment6 activation checkpoint');
  if (cp && !from)
    for (const k of [
      'armies',
      'fortifications',
      'effects',
      'leyLines',
      'roads',
      'tradeRoutes',
    ] as const)
      Object.assign(shadow, { [k]: structuredClone(cp[k]) });
  if (!from) for (const r of open.realms) {
    const dest = realm(shadow, r.id);
    for (const k of [
      'regentId',
      'actions',
      'eliminated',
      'controller',
      'lieutenantOf',
      'incorporatedInto',
      'court',
    ] as const) {
      if (r[k] === undefined) delete dest[k];
      else Object.assign(dest, { [k]: r[k] });
    }
  }
  const priorCourt = single && run.resume?.parent.courtActions15;
  const sharedEvents = priorCourt && isFrozenAppend(priorCourt.events, d.events)
    ? priorCourt.events : undefined;
  if (from) {
    // As in a full replay, the journal's own events and checkpoints are referenced, not copied.
    const j = shadow.courtActions15!;
    j.events = sharedEvents ?? d.events.slice(0, from.eventCount);
    for (const k of courtJournalOpenings15) if (d[k] !== undefined) Object.assign(j, { [k]: d[k] });
  } else shadow.courtActions15 = {
    version: 1,
    opening: open,
    events: [],
    state: base ? structuredClone(base.projection) : openingProjection(open, scenario),
    ...(base ? { checkpoint: base } : {}),
    ...(cp ? { commerceOpening: cp } : {}),
    ...(pp ? { politicsOpening: pp } : {}),
    ...(mo ? { maintenanceOpening: mo } : {}),
    ...(dp ? { diplomacyOpening: dp } : {}),
    ...(fo ? { fealtyOpening: fo } : {}),
    ...(wf ? { warfareOpening: wf } : {}),
    ...(eo ? { campaignOpening: eo } : {}),
    ...(oo ? { outcomeOpening: oo } : {}),
  };
  // An independently verified Regency journal has globally unique IDs. Every
  // Court link consumes a different increasing index and matches that ID, so a
  // new link cannot repeat any from the verified prefix. Retain the tail only.
  // Without this proof (including diagnostics) retain and compare every link.
  const expectedFinancial = new Set<string>(fullResources ? undefined : from?.expectedFinancial);
  // Only the private replay shadow sees the cursor. Reducers inspect the before-event
  // balances and emit financial requests, never writing to this journal. Advance the
  // private projection and event list in place, freezing only a retained checkpoint
  // or a Maintenance view (nested resource validations may then reuse its proof).
  // The independent diagnostic path continues to copy every before-event projection.
  const resources = s.regency15;
  const priorResources = single && run.resume?.parent.regency15;
  const priorPosition = fullResources && priorResources && isFrozenAppend(priorResources.events, resources.events)
    ? verifiedRegencyProjection15(priorResources) : undefined;
  const cursor = regencyReplayCursor15(s, from?.resourcePrefix);
  const resourceAt = (count: number) => fullResources && count === resources.events.length
    ? fullResources : priorPosition && count === priorResources!.events.length
      ? priorPosition : cursor(count);
  let resourceCount = from?.resourceCount ?? 0;
  const frozenResources = courtReplayMode15 !== 'full' && isImmutableData(resources);
  const checkMaintenance = maintenanceRegencyCursor15();
  let resourceEvents: typeof resources.events = [];
  const byRealm = new Map<string, State['realms'][number]>();
  for (const r of shadow.realms) if (!byRealm.has(r.id)) byRealm.set(r.id, r);
  const validateFutureCoverage = (from: number, to: number) => {
    for (let i = from; i < to && i < resources.events.length; i++) {
      const e = resources.events[i]!;
      const op = e.operation;
      if (
        op.kind === 'payroll' &&
        op.coverageSeason !== undefined &&
        op.coverageSeason !== e.seasonIndex &&
        (!shadow.courtActions15!.state.politics ||
          !shadow.courtActions15!.state.awaitingMaintenance ||
          shadow.turn !== e.seasonIndex ||
          op.coverageSeason !== e.seasonIndex + 1)
      )
        throw new Error('Future payroll has no genuine parked action/season checkpoint');
    }
  };
  let battleRevision = from ? shadow.characterEditor?.revisions.length ?? 0 : base?.characterRevision ?? 0;
  for (const e of replayed) {
    if ((e.characterRevision??0)<battleRevision) throw Error('Court event precedes a battle character revision');
    shadow.characterEditor=characterEditorAtRevision(s,e.characterRevision);
    if (wf && e === d.events[wf.atEventIndex]) shadow.log = structuredClone(wf.log);
    if (eo && e === d.events[eo.atEventIndex]) shadow.log = structuredClone(eo.log);
    validateFutureCoverage(resourceCount, e.resourceEventCount);
    if (e.request.kind === 'resume-season') shadow.turn = e.seasonIndex;
    if (e.seasonIndex !== shadow.turn || e.round !== phase(shadow).round)
      throw new Error('Court event season/round replay mismatch');
    if (e.resourceEventCount < resourceCount)
      throw new Error('Order resources cannot precede earlier commitments');
    const resourcePrefix = resourceAt(e.resourceEventCount);
    if (!frozenResources || e.resourceEventCount === resources.events.length) {
      resourceEvents = frozenResources ? resources.events : resources.events.slice(0, e.resourceEventCount);
    } else if (priorPosition && e.resourceEventCount === priorResources!.events.length) {
      resourceEvents = priorResources!.events;
    } else if (resourceEvents.length === 0) {
      resourceEvents = resources.events.slice(0, e.resourceEventCount);
    } else if (resourceEvents.length < e.resourceEventCount) {
      if (isImmutableData(resourceEvents)) resourceEvents = resourceEvents.slice();
      while (resourceEvents.length < e.resourceEventCount)
        resourceEvents.push(resources.events[resourceEvents.length]!);
    }
    // The before-event view of a direct child can be its exact verified parent.
    // Preserve that identity for nested Maintenance validation. A reconstructed
    // projection, an imported prefix or a different opening takes the usual path.
    if (resourcePrefix === resources.state && resourceEvents === resources.events)
      shadow.regency15 = resources;
    else if (
      priorResources && priorPosition && priorResources.opening === resources.opening &&
      resourcePrefix === priorResources.state && resourceEvents === priorResources.events
    )
      shadow.regency15 = priorResources;
    else shadow.regency15 = {
      ...resources,
      events: resourceEvents,
      state: frozenResources ? resourcePrefix : structuredClone(resourcePrefix),
    };
    for (const a of shadow.regency15.state.accounts) {
      const r = byRealm.get(a.realmId);
      if (!r) throw Error('Unknown domain');
      r.treasury = a.gold;
      r.regency = a.rp;
    }
    let financeIndex = e.resourceEventCount;
    const finance: Financial = (id, request) => {
      if (expectedFinancial.has(id)) throw new Error('Duplicate financial link');
      expectedFinancial.add(id);
      const entry = s.regency15!.events[financeIndex++];
      // A genuine maintenance-advance can resume the next season and fund its queued castles.
      if (!entry || entry.id !== id || entry.seasonIndex !== shadow.turn)
        throw new Error('Missing or reordered order resource commitment');
      const actual = entry.operation;
      if (request.kind === 'reserve' && actual.kind === 'reserve') {
        if (
          !equal(actual.authorization, request.authorization) ||
          !equal(
            {
              ...actual.reservation,
              status: undefined,
              seasonIndex: undefined,
              realmId: undefined,
              characterId: undefined,
            },
            request.reservation,
          )
        )
          throw new Error('Order resource price or payer mismatch');
      } else if (!equal(actual, regencyOperationForRequest15(shadow, scenario, b, request)))
        throw new Error('Order resource lifecycle mismatch');
    };
    const versions = [e.lifecycleVersion, e.strategicItemsVersion, e.militaryVersion, e.payrollVersion] as const;
    if (e.npcIntent) reduce(shadow, scenario, b, e.id, e.npcIntent, finance, ...versions);
    // Only the opening and growth-plan stages make nested resource queries.
    // Keep their derived positions immutable, including their receipts. The
    // cursor forks before advancing, so a later season cannot alter them.
    if (frozenResources && (e.request.kind === 'maintenance-begin' ||
        e.request.kind === 'maintenance-decide' || e.request.kind === 'maintenance-automatic' ||
        e.request.kind === 'maintenance-pay'))
      checkMaintenance(freezeData(shadow.regency15), () =>
        reduce(shadow, scenario, b, e.id, e.request, finance, ...versions, !!e.npcIntent));
    else reduce(shadow, scenario, b, e.id, e.request, finance, ...versions, !!e.npcIntent);
    if ((shadow.characterEditor?.revisions.length??0)>(e.characterRevision??0) ||
        e.request.kind==='battle-complete' && e.request.replay.version===8) {
      const revisions=shadow.characterEditor?.revisions??[];
      if(!equal(revisions,characterEditorAtRevision(s,revisions.length)?.revisions??[]))
        throw Error('Battle character editor replay mismatch or invalid personal progression');
      battleRevision=revisions.length;
    }
    resourceCount = financeIndex;
    if (sharedEvents) shadow.courtActions15!.events = d.events;
    else shadow.courtActions15!.events.push(e);
  }
  // Only an outstanding inventory edit can change the replay projection at
  // finalization. Ordinary training already advanced the item revision in reduce.
  const pendingEdit = !!(s.courtActions15?.state.strategicItems && s.characterEditor &&
    shadow.courtActions15!.state.strategicItems?.editorRevision !== s.characterEditor.revisions.length);
  let checkpoint: CourtCheckpoint15 | undefined;
  if (run.capture || cacheable || (from && courtReplayMode15 === 'cross-check')) {
    // The journal and Regency prefix are re-attached from the child state on resume. After the
    // loop the shadow is only read, except by the strategic-item finalization below, so a copy
    // is needed only then; a resume always works on a clone of the checkpoint.
    // Finished history replayed exactly as the frozen state records it becomes the state's own
    // frozen items, so a shadow kept privately (see below) is still copied without its history.
    if (cacheable && courtReplayMode15 !== 'full') adoptHistory15(shadow, s);
    const last = d.events.at(-1),
      journal: Record<string, unknown> = { ...shadow.courtActions15!, events: [] };
    for (const k of courtJournalOpenings15) delete journal[k];
    const detached = { ...shadow, regency15: undefined, courtActions15: journal } as unknown as State;
    checkpoint = {
      shadow:
        pendingEdit
          ? structuredClone(detached)
          : detached,
      expectedFinancial: fullResources ? undefined : expectedFinancial,
      resourceCount,
      eventCount: d.events.length,
      ...(last
        ? {
            resourcePrefix: {
              eventCount: last.resourceEventCount,
              projection: frozenResources
                ? freezeData(resourceAt(last.resourceEventCount))
                : resourceAt(last.resourceEventCount),
            },
          }
        : {}),
    };
  }
  validateFutureCoverage(resourceCount, s.regency15.events.length);
  // The parent's verified, identical prefix is already covered. The expected set
  // only gains IDs and no old link can become invalid when the tail is appended.
  const checkedResources = from ? run.resume!.parent.regency15!.events.length : 0;
  for (let index = checkedResources; index < s.regency15.events.length; index++) {
    const e = s.regency15.events[index]!;
    const op = e.operation;
    const reservationId =
      'reservationId' in op ? op.reservationId : op.kind === 'reserve' ? op.reservation.id : null;
    if (
      (e.id.startsWith('inc5-') || reservationId?.startsWith('inc5-') || (op.kind === 'reserve' && op.reservation.dmFunded)) &&
      !expectedFinancial.has(e.id)
    )
      throw new Error('Court-owned resource commitment was changed outside its order');
  }
  shadow.characterEditor=s.characterEditor;
  if(s.courtActions15?.state.strategicItems && s.characterEditor) initializeStrategicItems15(shadow,scenario);
  // A replayed projection holding exactly the recorded data (the usual case) has the wire form
  // the journal encode above already produced and accepted; anything else is encoded and compared.
  if (courtReplayMode15 === 'full' || !sameData(shadow.courtActions15!.state, d.state)) {
    const projectionWire = z.encode(courtProjection15Codec, shadow.courtActions15!.state);
    if (!equal(projectionWire, wire.state))
      throw new Error('Court/action journal projection mismatch');
  }
  const handoff =
    allowSeasonHandoff &&
    shadow.courtActions15!.state.awaitingMaintenance &&
    shadow.turn + 1 === s.turn;
  if (
    (shadow.turn !== s.turn && !handoff) ||
    shadow.rng !== s.rng ||
    shadow.nextId !== s.nextId ||
    !equal(shadow.domainTurn, s.domainTurn) ||
    !equal(shadow.provinces, s.provinces) ||
    !equal(shadow.holdings, s.holdings) ||
    !equal(shadow.characters, s.characters)
  )
    throw new Error('Court/action world, scheduler or RNG replay mismatch');
  if (cp)
    for (const k of [
      'armies',
      'fortifications',
      'effects',
      'leyLines',
      'roads',
      'tradeRoutes',
    ] as const)
      if (!equal(shadow[k], s[k])) throw new Error('Trade/magic world or effect replay mismatch');
  if (pp && !equal(shadow.treaties, s.treaties))
    throw new Error('Political relation replay mismatch');
  if (
    fo &&
    (!equal(shadow.ports, s.ports) ||
      (shadow.allowLandedVassalIncorporation ?? false) !==
        (s.allowLandedVassalIncorporation ?? false))
  )
    throw Error('Fealty option/port replay mismatch');
  if (
    dp &&
    (!equal(shadow.tributes, s.tributes) || !equal(shadow.warDeclarations, s.warDeclarations))
  )
    throw Error('Diplomatic agreement or obligation replay mismatch');
  if (wf && !equal(shadow.log, s.log)) throw Error('Warfare chronicle replay mismatch');
  if (eo) {
    for (const key of [...campaignReplayFields15, 'log'] as const)
      if (!equal(shadow[key], s[key])) throw Error('Original campaign-event state or history replay mismatch');
    if (!equal(shadow.realms.map((r) => r.surplusIncome), s.realms.map((r) => r.surplusIncome)))
      throw Error('Original event surplus replay mismatch');
  }
  if (mo && (!equal(shadow.seasonFlow, s.seasonFlow) || !equal(shadow.reports, s.reports)))
    throw new Error('Maintenance phase/report replay mismatch');
  if (oo)
    for (const key of ['outcome', 'crowned', 'victoryTarget', 'campaignOutcomes15'] as const)
      if (!equal(shadow[key], s[key])) throw Error('Campaign outcome or continued-play replay mismatch');
  for (const r of shadow.realms) {
    const actual = realm(s, r.id);
    if (r.actions !== actual.actions) throw new Error('Fabricated domain action credits');
    for (const k of [
      'regentId',
      'eliminated',
      'controller',
      'lieutenantOf',
      'incorporatedInto',
      'court',
    ] as const)
      if (r[k] !== actual[k])
        throw new Error('Action authority changed outside its recorded handoff');
  }
  if (from && courtReplayMode15 === 'cross-check') {
    courtReplayMode15 = 'full';
    try {
      const full = verifyCourtActions15(s, scenario, b, allowSeasonHandoff, { capture: true })!;
      if (
        !sameDefinedData(full.shadow, checkpoint!.shadow) ||
        !sameData([...full.expectedFinancial!], [...checkpoint!.expectedFinancial!]) ||
        full.resourceCount !== checkpoint!.resourceCount ||
        !sameData(full.resourcePrefix, checkpoint!.resourcePrefix)
      )
        throw Error('Incremental Court replay diverged from the full replay');
    } finally {
      courtReplayMode15 = 'cross-check';
    }
  }
  // The replay reached exactly the recorded data (the usual case): the frozen state's own data
  // then is the replay position, and later resumes share its history instead of a private copy.
  if (
    checkpoint &&
    cacheable &&
    courtReplayMode15 !== 'full' &&
    !pendingEdit &&
    sameReplayPosition15(checkpoint.shadow, s)
  ) {
    const journal: Record<string, unknown> = { ...d, events: [] };
    for (const k of courtJournalOpenings15) delete journal[k];
    checkpoint = {
      ...checkpoint,
      shadow: freezeData({ ...s, regency15: undefined, courtActions15: journal }) as unknown as State,
    };
  }
  if (cacheable && courtReplayMode15 !== 'full')
    verifiedCourt15.set(s, { scenario, b, strict: shadow.turn === s.turn, checkpoint: checkpoint! });
  return checkpoint;
}
/** Whether a detached replay shadow holds exactly the state's data, a member holding undefined
 * counting as absent (a replay writes some members a recorded or loaded state omits). Realm
 * balances are excluded: every replayed event first re-derives them from its Regency prefix. */
function sameReplayPosition15(shadow: State, s: State) {
  const keys = (x: object, y: object) => new Set([...Object.keys(x), ...Object.keys(y)]);
  for (const k of keys(shadow, s)) {
    if (k === 'regency15' || k === 'courtActions15') continue;
    if (k !== 'realms') {
      if (!sameDefinedData(shadow[k as keyof State], s[k as keyof State])) return false;
      continue;
    }
    if (shadow.realms.length !== s.realms.length) return false;
    for (let i = 0; i < s.realms.length; i++) {
      const a = shadow.realms[i] as unknown as Record<string, unknown>,
        c = s.realms[i] as unknown as Record<string, unknown>;
      for (const f of keys(a, c))
        if (f !== 'treasury' && f !== 'regency' && !sameDefinedData(a[f], c[f])) return false;
    }
  }
  return (
    shadow.courtActions15!.version === s.courtActions15!.version &&
    sameDefinedData(shadow.courtActions15!.state, s.courtActions15!.state)
  );
}
/** Share frozen world lists only when the reducer's writes are confined to the order
 * ledger, the account/actor data or military movement. A slot ending the round can
 * trigger battles, so keep its full private world. Other requests use the full fork. */
function forkStep15(
  s: State,
  scenario: Scenario,
  request?: CourtRequest15,
  intent?: OriginalNPCIntent15,
) {
  const kind = request?.kind;
  if (kind === 'military' || kind === 'controller-military' || kind === 'resolve')
    return forkOrder15(s, request, intent?.authorization.realmId);
  if (kind === 'end-slot' || kind === 'controller-end') {
    const ph = s.domainTurn!;
    const next = ph.order[ph.cursor + 1];
    if (next && hasActionBudget(scenario, realm(s, next)))
      return forkOrder15(s, request, intent?.authorization.realmId);
  }
  if (kind === 'original-npc-intent' || kind === 'reserve' || kind === 'commit' ||
      kind === 'release' || kind === 'respond' || kind === 'npc-response' ||
      kind === 'diplomatic-response')
    return forkOrder15(s, request, intent?.authorization.realmId);
  return forkCampaign15(s);
}
export function applyCourtAction15(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  id: string,
  request: CourtRequest15,
  /** The NPC's original-AI decision that selected `request`, recorded in the same event. */
  npcIntent?: OriginalNPCIntent15,
): State {
  if (npcIntent && request.kind === 'original-npc-intent')
    throw new Error('One original NPC decision per event');
  // Only new submissions receive current duration semantics. Replay and continuation
  // of an existing reserved/committed order use its unchanged recorded request.
  if (request.kind === 'reserve')
    request = { ...request, order: newRealmOrder15(request.order) };
  context(s, scenario, b);
  validateRegencyState15(s, scenario, false, b);
  const parent = verifyCourtActions15(s, scenario, b, request.kind === 'resume-season', {
    capture: true,
  });
  // Deeply frozen inputs yield deeply frozen outputs. Court reduction never writes the Regency
  // journal (resources go through applyRegencyBatch15) or the journal's finished history, so
  // frozen ones are shared, not copied. Shared data is frozen: had a reduction ever written it
  // (a TypeError), the same step is redone below on a complete private copy.
  const frozenIn = isImmutableData(s) && isImmutableData(scenario) && isImmutableData(b);
  let result: State;
  try {
    result = reduceCourtAction15(forkStep15(s, scenario, request, npcIntent), s, scenario, b, id, request, npcIntent);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    result = reduceCourtAction15(
      frozenIn && s.regency15
        ? { ...structuredClone({ ...s, regency15: undefined }), regency15: s.regency15 }
        : structuredClone(s),
      s, scenario, b, id, request, npcIntent,
    );
  }
  // A frozen output's verdict can then be reused once. Members the step left exactly as they
  // were become the input's own frozen objects again.
  if (frozenIn) {
    shareUnchanged15(result, s);
    freezeData(result);
  }
  verifyAfter15(result, s, scenario, b, parent);
  return result;
}
// The same activation checks apply to live play and to every replayed event.
function opensOutcome15(request: CourtRequest15, version?: MilitaryVersion15) {
  return request.kind === 'campaign-outcome' || request.kind === 'continue-empire' ||
    (request.kind === 'battle-complete' && request.replay.version === 8) ||
    ((version ?? 0) >= 4 && ['end-slot', 'controller-end', 'battle-auto', 'battle-complete'].includes(request.kind)) ||
    (request.kind === 'reserve' && request.order.kind === 'assassinate-character');
}
// A round can now log a battle even if nobody gave a military order.
function opensWarfare15(request: CourtRequest15, version?: MilitaryVersion15) {
  return request.kind === 'military' || request.kind === 'controller-military' ||
    ((version ?? 0) >= 3 && ['end-slot', 'controller-end', 'campaign-outcome'].includes(request.kind)) ||
    (request.kind === 'reserve' && ['declare-war', 'assassinate', 'assassinate-character'].includes(request.order.kind));
}
/** One accepted event on the private copy `n` of the validated state `s`. */
function reduceCourtAction15(
  n: State,
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  id: string,
  request: CourtRequest15,
  npcIntent?: OriginalNPCIntent15,
): State {
  const d = data(n);
  const openings = courtOpenings15(n, d.events.length);
  const militaryVersion = 6 as const;
  if (opensOutcome15(request, militaryVersion) && !d.outcomeOpening)
    d.outcomeOpening = openings.outcomeOpening();
  if (['campaign-events', 'campaign-options', 'campaign-scene', 'adventure-enable'].includes(request.kind) && !d.campaignOpening)
    d.campaignOpening = openings.campaignOpening();
  if (opensWarfare15(request, militaryVersion) && !d.warfareOpening)
    d.warfareOpening = openings.warfareOpening();
  const fealtyEvent =
    ['incorporation-option', 'fealty-pledge', 'fealty-donation'].includes(request.kind) ||
    (request.kind === 'reserve' &&
      (isTitleOrder15(request.order) ||
        (request.order.kind === 'diplomacy' && request.order.treaty === 'vassal')));
  if ((fealtyEvent || request.kind === 'end-slot' || request.kind === 'campaign-events') && !d.fealtyOpening)
    d.fealtyOpening = openings.fealtyOpening();
  if (
    !d.diplomacyOpening &&
    (request.kind === 'renounce-agreement' ||
      request.kind === 'campaign-events' ||
      fealtyEvent ||
      (request.kind === 'reserve' && request.order.kind === 'declare-war') ||
      (request.kind === 'reserve' && request.order.kind === 'assassinate-character') ||
      (request.kind === 'reserve' && request.order.kind === 'diplomacy'))
  )
    d.diplomacyOpening = openings.diplomacyOpening();
  if (request.kind === 'maintenance-begin' && !d.maintenanceOpening)
    d.maintenanceOpening = openings.maintenanceOpening();
  if (request.kind === 'enable-politics') {
    if (d.politicsOpening || n.holdings.some((h) => h.suppression15))
      throw new Error('Political state requires its original execution journal');
    d.politicsOpening = openings.politicsOpening();
  }
  if (request.kind === 'enable-commerce') {
    if (d.commerceOpening) throw new Error('Increment6 is already initialized');
    if (n.effects.some((e) => e.cast15) || n.tradeRoutes.some((r) => r.contract15))
      throw new Error('Increment6 cast/contract metadata requires its original execution journal');
    d.commerceOpening = openings.commerceOpening();
  }
  if (d.events.some((e) => e.id === id) || s.regency15!.events.some((e) => e.id === id))
    throw new Error('Duplicate transaction ID');
  const event = {
    ...(s.characterEditor ? {characterRevision:s.characterEditor.revisions.length} : {}),
    lifecycleVersion: 1 as const,
    strategicItemsVersion: 1 as const,
    // V6 settles Auto officer survival after the field result and route checks.
    militaryVersion,
    payrollVersion: 1 as const,
    id,
    seasonIndex: s.turn,
    round: phase(s).round,
    resourceEventCount: s.regency15!.events.length,
    ...(npcIntent ? { npcIntent } : {}),
    request,
  };
  // The input journal was fully encoded by validateCourtActions15 above and the result is
  // fully encoded again below; here only the new event needs its codec check.
  z.encode(courtEvent15Codec, event);
  const finances: { id: string; request: RegencyRequest15 }[] = [];
  const collect: Financial = (id, request) => void finances.push({ id, request });
  if (npcIntent) reduce(n, scenario, b, id, structuredClone(npcIntent), collect, 1, 1, event.militaryVersion, 1);
  reduce(n, scenario, b, id, structuredClone(request), collect, 1, 1, event.militaryVersion, 1, !!npcIntent);
  const recorded = structuredClone(event);
  if (isImmutableData(d.events)) d.events = appendFrozen(d.events, [recorded]);
  else d.events.push(recorded);
  // `n` is already this step's private copy: the resource entries are applied to it in place.
  return finances.length ? applyRegencyBatch15(n, scenario, b, finances, true) : n;
}
/** The state an NPC decision leads to, for planning the action recorded with it. Runs the
 * same reduction as execution on a private copy; nothing is validated, journaled or paid. */
export function previewCourtRequest15(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  request: OriginalNPCIntent15,
): State {
  // Court reduction never writes the Regency journal or finished history: frozen ones are shared.
  const preview = (n: State) => {
    reduce(n, scenario, b, 'preview', structuredClone(request), () => undefined, 1, 1, 2, 1);
    return n;
  };
  try {
    return preview(forkStep15(s, scenario, request));
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return preview(structuredClone(s));
  }
}
function newRealmOrder15(order: DevelopmentOrder15): DevelopmentOrder15 {
  if (order.kind === 'cast-realm' && order.spellId === 'legion-of-the-dead')
    return { ...order, unitCountVersion: 2 };
  return order.kind === 'cast-realm' && order.spellId === 'bless-army'
    ? { ...order, durationVersion: 2 }
    : order;
}
export function courtEconomicOptions15(
  s: State,
): Pick<EconomicOptions15, 'courtLevels' | 'infrastructure'> {
  return courtCostProjection15(s);
}
export function administrateNominationQuote15(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  realmId: string,
  infrastructure: NonNullable<EconomicOptions15['infrastructure']> = [],
) {
  context(s, scenario, b);
  validateCourtActions15(s, scenario, b);
  const nomination = projection(s).nominations.find(
    (n) =>
      n.realmId === realmId &&
      n.seasonIndex === s.turn + (data(s).opening.maintenanceFirst ? 1 : 0),
  );
  const all = [...courtCostProjection15(s).infrastructure, ...infrastructure];
  const forecast = economicForecast15(s, scenario, realmId, { overlays: b, infrastructure });
  const eligible = new Map(
    all
      .filter(
        (a) =>
          ['palace', 'road', 'bridge'].includes(a.kind) &&
          a.paid &&
          a.supported &&
          ['recorded-contract', 'verified-existing'].includes(a.evidence),
      )
      .map((a) => [
        a.id,
        { kind: a.kind as EligibleInfrastructureCost15['kind'], base: a.administrateBase },
      ]),
  );
  const costs: EligibleInfrastructureCost15[] = forecast.lines
    .filter(
      (l) =>
        l.direction === 'expense' &&
        (l.stream === 'fort' ||
          (l.stream === 'infrastructure' && l.assetIds.some((id) => eligible.has(id)))) &&
        l.status === 'priced' &&
        l.amount !== null,
    )
    .map((l) => ({
      key: l.key,
      kind: l.stream === 'fort' ? 'fort' : eligible.get(l.assetIds[0]!)!.kind,
      amount: l.stream === 'fort' ? l.amount! : (eligible.get(l.assetIds[0]!)!.base ?? l.amount!),
    }));
  const quote = administrateQuote15(
    s,
    scenario,
    b,
    realmId,
    costs,
    nomination ? { characterId: nomination.characterId } : undefined,
  );
  return {
    nomination: nomination ?? null,
    quote,
    status: 'pending-maintenance' as const,
    executionActive: false as const,
    handoffKey: nomination ? `administrate-${nomination.seasonIndex}-${realmId}` : null,
    requiresAvailabilityAtSnapshot: true,
  };
}
