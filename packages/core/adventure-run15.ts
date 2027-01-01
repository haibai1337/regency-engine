/** Campaign authority for saved entrance visits and the explicit Ruidewash tutorial. */
import { adventureSettlement15, rememberSettlement15, settlementHistory15 } from './adventure-settlement15';
import { z } from 'zod';
import { birthright15CampaignCodec, type Birthright15Campaign as State, type Scenario } from './schema';
import { expeditionList, byVersion, rescueReward } from './adventure-expeditions';
import { VISIT_LIMIT, visitSites, adventureRun15Schema, adventureRunCommand15Schema, type AdventureRunSession15, type AdventureSettlement15 } from './adventure-campaign-state15';
import { createSavedVisit as createEntrance, exportSavedVisit as exportEntrance,
  replaySavedVisit as replayEntrance, savedVisitResult as entranceResult,
  endSavedVisit, isDungeonVisit, type SavedVisitWorld } from './adventure-saved-visit';
import type { DungeonWorld } from './adventure-dungeon';
import { expeditionParticipant, validateLiveAdventureParticipantInputs } from './adventure-participant';
import { partyMembers, type Adventurer, qualifiedAdventureParticipantSchema, validateAdventureParticipant, type AdmissionHPPolicy } from './adventure-participant-state';
import { characterEdit, characterEditorAtRevision, CHARACTER_EDITOR_REVISION_LIMIT } from './character-editor-state';
import { editorCombatPowerDelta } from './character-editor';
import { character35 } from './character-sheets';
import { initializeStrategicItems15 } from './strategic-items15';
import type { AdventureWorld } from './adventure-exploration';
import { applyCourtAction15, previewDevelopmentOrder15, actionOpportunitySummary15 } from './court-actions15';
import { courtEventCount15 } from './journal-sharing15';
import { playerAuthorization15 } from './player-flow15';
import { adventureSiteProblem15 } from './adventure-sites15';
import { overlayFingerprint, sameJSONForm } from './overlay-fingerprint';
import { freezeData, isImmutableData } from './immutable-data';
import type { CharacterOverlays35 } from './character-sheets';
import { rulingRegent } from './regents';

export const PALACE_WORLD15 = '6370eecbf11ca2ae995bea8140ab8ff961ba15d05273e2451b9e7c71b293ed34';
type NormalScene = Exclude<typeof visitSites[keyof typeof visitSites]['scene'], 'tutor'>;
const versionFor = (tutorial: boolean, scene: NormalScene) => tutorial ? 4 : scene === 'nowel_kw' ? 5 : scene === 'doom_mw' ? 3 : scene === 'seaward' ? 30 : expeditionList.find(e=>e.scene===scene)!.version;
export const ENTRANCE_WORLD15 = '72328ec7dca4dfa1b70cf7e64dea71ee2d82d82143b733fa0ad3dfcdc8be85a2';
export const DUNGEON_WORLD15 = '45f090ed5dc90fe53fa8cb7537b587996b556c17cd3780d161ea2d609733ff6e';
const json = (v: unknown): z.infer<ReturnType<typeof z.json>> => JSON.parse(JSON.stringify(v));
export function checkedEntranceWorld15(input: unknown): AdventureWorld {
  return checkedVisitWorld(input, 3) as AdventureWorld;
}
export function checkedDungeonWorld15(input: unknown): DungeonWorld {
  return checkedVisitWorld(input, 4) as DungeonWorld;
}
function checkedVisitWorld(input: unknown, version: AdventureRunSession15['version']): SavedVisitWorld {
  const value = z.json().parse(input);
  // Only Ilien (2,725 BSP cells) and the paired Drak-mal world need
  // larger bounds. Use their exact serialized lengths and pinned hashes.
  const limit = version === 10 ? 2_038_657 : version === 23 ? 2_068_234 : 2_000_000;
  if (!value || Array.isArray(value) || typeof value !== 'object' || JSON.stringify(value).length > limit)
    throw Error('Adventure world exceeds the qualified entrance contract.');
  const { fingerprint, ...body } = value;
  const expected = version === 4 ? DUNGEON_WORLD15 : version === 5 ? PALACE_WORLD15 : version === 3 ? ENTRANCE_WORLD15 : byVersion(version)!.world;
  if (fingerprint !== expected || overlayFingerprint(body) !== expected)
    throw Error('This visit requires its exact qualified original Adventure world.');
  return freezeData(value) as unknown as SavedVisitWorld;
}
function bodyHash(s: State) {
  const { adventureRun15: _run, ...body } = z.encode(birthright15CampaignCodec, s);
  return overlayFingerprint(json(body));
}
export function entranceVisitProblem15(s: State, sc: Scenario, b: CharacterOverlays35, tutorial = false, scene: NormalScene = 'doom_mw', leader?:string): string | undefined {
  if (s.courtActions15?.state.adventuresDisabled) return 'Adventures are off in Options.';
  if (s.adventureHealth15?.pending || s.adventureRun15?.pending || s.outcome !== 'ongoing' ||
    s.courtActions15?.state.military?.tactical?.pending ||
    s.courtActions15?.state.orders.some(o => ['reserved', 'committed'].includes(o.status)))
    return 'Finish the pending order, battle or encounter first.';
  if ((s.adventureRun15?.receipts.length ?? 0) >= VISIT_LIMIT) return 'Adventure history is full ('+VISIT_LIMIT+' visits including cancellations).';
  const version = versionFor(tutorial, scene);
  if (!tutorial && s.adventureRun15?.receipts.some(r => r.status === 'returned' && r.session.version === version &&
    (r.result as { completed?: boolean })?.completed)) return version === 30 ? 'The Seaward expedition is complete.' : byVersion(version) ? byVersion(version)!.title + ' completed. ' + byVersion(version)!.quest.name + ' was recovered.' : version === 5 ? "Rose Palace completed. Danica's Crystal of Scrying was recovered." : 'Malentor’s Tower completed. The Hammer of Thunder was recovered.';
  if (tutorial && s.adventureRun15?.receipts.some(r => r.status === 'returned' && r.session.version === 4 &&
    (r.result as { completed?: boolean })?.completed)) return 'Ruidewash tutorial is already completed in this campaign.';
  const problem = tutorial ? undefined : adventureSiteProblem15(s, visitSites[version].siteId, scene);
  if (problem) return problem;
  try {
    const a = playerAuthorization15(s, sc, leader, s.playerRealm),
      opportunities = actionOpportunitySummary15(s, sc, b, s.playerRealm, a.characterId);
    if (!opportunities.standardAvailable || !opportunities.personalAvailable)
      throw Error('Actual standard or global character opportunity unavailable.');
  } catch (e) { return e instanceof Error ? e.message : String(e); }
  return undefined;
}
export function rulerEntranceEligibility15(s: State, sc: Scenario, b: CharacterOverlays35,
  hpPolicy: AdmissionHPPolicy = 'recorded-current-v1', tutorial = false, scene: NormalScene = 'doom_mw', members?:string[]) {
  try {
    const problem = entranceVisitProblem15(s, sc, b, tutorial, scene,members?.[0]);
    if (problem) throw Error(problem);
    const leader=members?.[0] ?? rulingRegent(sc,s.playerRealm,s)?.id;
    if(!leader) throw Error('A living expedition leader is required.');
    const initialize = hpPolicy === 'hd-first-admission-maximum-v1';
    const p=expeditionParticipant(s,sc,b,members??[leader]);
    const participant=validateLiveAdventureParticipantInputs(p,s,sc,b,initialize);
    if((s.characterEditor?.revisions.length??0)+partyMembers(p).reduce((n,m)=>n+(m.currentHP!==m.maximumHP?2:1),0)>CHARACTER_EDITOR_REVISION_LIMIT)
      throw Error('Character Editor history has no capacity for admission and the required HP return.');
    previewDevelopmentOrder15(s, sc, b, playerAuthorization15(s, sc, leader, s.playerRealm),
      visitOrder(participant, hpPolicy, versionFor(tutorial, scene)));
    return { participant };
  } catch (e) { return { reason: e instanceof Error ? e.message : String(e) }; }
}
const participantOf = (session: AdventureRunSession15) =>
  qualifiedAdventureParticipantSchema.parse(validateAdventureParticipant(session.participant));
const visitOrder = (participant: AdventureRunSession15['participant'], hpPolicy: AdmissionHPPolicy, version: AdventureRunSession15['version']) => ({
  kind: 'adventure-entrance' as const, version, siteId: visitSites[version].siteId, scene: visitSites[version].scene, participant, hpPolicy,
});
function checkedReplay(session: AdventureRunSession15, input: unknown, world: SavedVisitWorld) {
  // validateAdventureRun15 already replayed the pending checkpoint. Compare
  // its sealed input prefix with the new, fully simulated command stream.
  const p = participantOf(session), next = replayEntrance(input, world, p, session.hpPolicy);
  const prior = session.checkpoint as unknown as ReturnType<typeof exportEntrance>;
  if (!sameJSONForm(next.descriptor, prior.descriptor) || next.tick < prior.tick || next.inputs.length < prior.inputs.length ||
    (next.inputs[prior.inputs.length]?.tick ?? prior.tick) < prior.tick ||
    !sameJSONForm(next.inputs.slice(0, prior.inputs.length), prior.inputs))
    throw Error('Adventure checkpoint cannot be rewound, replaced or changed to another scene.');
  return next;
}
// The rescued visitor stays alive in party custody. Give changes the escort.
function exchange(version: number, state: ReturnType<typeof replayEntrance>) {
  const site = byVersion(version);
  if (!site || !('rescue' in site) || isDungeonVisit(state) || state.phase !== 'ended' ||
      state.reason !== 'returned' || !state.tower?.hp || !state.tower.taken.includes(site.quest.thing)) return;
  const party = state.team;
  const escort = party?.members.find(m => m.items.includes(site.quest.thing));
  if (!party || !escort) throw Error('Missing rescued visitor.');
  const owner = escort.hp > 0 ? escort : party.members[party.active];
  if (!owner?.hp) throw Error('Missing living rescue recipient.');
  return rescueReward(version, owner.sheet.id);
}
const validated = new WeakSet<State>();
export function validateAdventureRun15(s: State) {
  const orders = s.courtActions15?.state.orders.filter(o => o.order.kind === 'adventure-entrance') ?? [];
  if (!s.adventureRun15) {
    if (orders.length) throw Error('Adventure action is missing its saved opening authority.');
    return;
  }
  if (isImmutableData(s) && validated.has(s)) return;
  if (s.adventureRun15.pending && s.adventureHealth15?.pending) throw Error('Two Adventure authorities cannot be pending together.');
  const run = adventureRun15Schema.parse(s.adventureRun15),
    sessions = [...run.receipts.map(r => r.session), ...(run.pending ? [run.pending] : [])];
  if (orders.length !== sessions.length || sessions.some((a, i) => a.id !== i + 1) ||
    new Set(sessions.map(a => a.orderId)).size !== sessions.length)
    throw Error('Adventure openings and Court action identities disagree.');

  if (Object.keys(run.worlds).some(key=>!sessions.some(v=>visitSites[v.version].scene===key)))
    throw Error('Adventure world has no corresponding Court order.');
  const court = s.courtActions15;
  const events = court?.checkpoint?.evidence?.length
    ? [...court.checkpoint.evidence, ...court.events]
    : court?.events ?? [];
  const completed = new Set<number>(), history=settlementHistory15();
  const checked = new Map<AdventureRunSession15['version'],SavedVisitWorld>();
  for (const session of sessions) {
    if (session.version === 30 && adventureSiteProblem15(s, visitSites[30].siteId, visitSites[30].scene))
      throw Error('Missing Seaward invitation.');
    if (completed.has(session.version)) throw Error('Adventure was already completed.');
    const world = checked.get(session.version) ?? checkedVisitWorld(run.worlds[visitSites[session.version].scene], session.version);
    checked.set(session.version,world);
    const o = orders.find(o => o.id === session.orderId), p = participantOf(session), state = replayEntrance(session.checkpoint, world, p, session.hpPolicy);
    if (!o || !sameJSONForm(o.authorization, session.authorization) || o.authorization.realmId !== s.playerRealm ||
      o.order.kind !== 'adventure-entrance' || o.quote.seasonIndex !== session.season || o.quote.round !== session.round ||
      !o.quote.standard || !o.quote.personal || o.quote.dmControl || o.quote.gold !== 0n || o.quote.rp !== 0n ||
      !sameJSONForm(state.descriptor, createEntrance(world, p, session.hpPolicy).descriptor) ||
      o.order.version !== session.version || o.order.hpPolicy !== session.hpPolicy || !sameJSONForm(o.order.participant, session.participant))
      throw Error('Invalid saved Adventure action, source or inspection identity.');
    if (p && (p.version !== 3 || p.origin !== 'live-campaign' || !p.campaign || p.campaign.turn !== session.season ||
      p.id !== session.authorization.characterId || p.scenario !== s.scenarioId || p.scenarioFingerprint !== s.scenarioFingerprint ||
      !sameJSONForm(p.overlays, s.domainRules.overlays) || p.campaign.editorRevision > (s.characterEditor?.revisions.length ?? 0)))
      throw Error('Invalid captured ruler identity or campaign revision.');
    const members=partyMembers(p), initial=members.filter(m=>m.currentHP!==m.maximumHP);
    const initializes = session.hpPolicy === 'hd-first-admission-maximum-v1';
    if (p.campaign && p.campaign.editorRevision + initial.length + members.length > CHARACTER_EDITOR_REVISION_LIMIT)
      throw Error('Adventure admission did not retain capacity for its required HP revisions.');
    if (p.version !== 3 || !p.campaign || (initializes
      ? p.currentHP !== null || p.hpAuthority !== 'unrecorded'
      : p.currentHP === null || p.currentHP < 0 || p.hpAuthority !== 'character-editor'))
      throw Error('Invalid admission HP policy.');
    const opening=p.campaign.editorRevision;
    const verifyHP=(m:Adventurer,index:number,hp:number,study?:AdventureSettlement15['study'])=>{
      const before=characterEdit({characterEditor:characterEditorAtRevision(s,index)},m.id)??m.values;
      const after=s.characterEditor?.revisions[index];
      if(!after || after.characterId!==m.id || !sameJSONForm(after.values,returnValues(before,m.id,hp,study)))
        throw Error('Adventure HP does not match its once-only Character Editor revision.');
    };
    if(initial.length && session.stage==='entered'){
      const entry=events.find(e=>e.request.kind==='commit' && e.request.orderId===session.orderId);
      if(!entry || session.initialization?.editorRevision!==opening+initial.length || (entry.characterRevision??0)!==opening)
        throw Error('Admission does not match its full HP revision.');
      initial.forEach((m,i)=>verifyHP(m,opening+i,m.maximumHP));
    } else if(session.initialization) throw Error('Only committed entry may restore HP.');
    const marks = events.filter(e => e.request.kind === 'adventure-checkpoint' && e.request.orderId === session.orderId);
    for (const event of marks) {
      const m = event.request;
      if (m.kind !== 'adventure-checkpoint' || m.tick > state.tick || m.inputs > state.inputs.length) throw Error('Adventure checkpoint mark exceeds its replay.');
      const prefix = { version: state.descriptor.version, descriptor: state.descriptor, tick: m.tick, inputs: state.inputs.slice(0, m.inputs) };
      // The entire stream was replayed above. An export contains only its
      // descriptor, clock and commands. Verify both boundaries of each mark,
      // including any idle ticks before the first command in the suffix.
      if ((state.inputs[m.inputs-1]?.tick ?? 0) > m.tick ||
          (state.inputs[m.inputs]?.tick ?? m.tick) < m.tick ||
          overlayFingerprint(prefix) !== m.digest)
        throw Error('Adventure checkpoint history does not match its saved replay.');
    }
    const mark = s.courtActions15!.state.adventureCheckpoints?.find(m => m.orderId === session.orderId);
    if (session.stage === 'prepared') {
      if (mark || !sameJSONForm(session.checkpoint, exportEntrance(createEntrance(world, p, session.hpPolicy)))) throw Error('An unentered reservation cannot contain exploration progress.');
    } else if (!mark || mark.tick !== state.tick || mark.inputs !== state.inputs.length || mark.digest !== overlayFingerprint(exportEntrance(state)))
      throw Error('Adventure checkpoint is not the latest committed save mark.');
    const receipt = run.receipts.find(r => r.session.id === session.id);
    if (receipt?.status === 'cancelled') {
      if (session.stage !== 'prepared' || o.status !== 'released') throw Error('Only an unentered reservation can be cancelled without charge.');
    } else if (receipt?.status === 'returned') {
      if (session.stage !== 'entered' || o.status !== 'completed') throw Error('Adventure return is not a completed action.');
      if (!sameJSONForm(receipt.result, entranceResult(state))) throw Error('Adventure result does not match its saved replay.');
      const settlement=adventureSettlement15(s,session,state,world,history);
      const recorded=events.flatMap(({request:r})=>r.kind==='resolve'&&r.orderId===session.orderId?[r.expedition]:[]);
      if(!sameJSONForm(settlement,receipt.settlement)||!sameJSONForm(recorded,[settlement]))throw Error('Adventure rewards do not match the saved replay.');
      rememberSettlement15(history,settlement);
      const reward = exchange(session.version, state);
      const awards = events.flatMap(({request:r}) =>
        r.kind === 'resolve' && r.orderId === session.orderId && r.rescueOwnerId ? [r.rescueOwnerId] : []);
      if (!sameJSONForm(receipt.reward ?? null, reward ?? null) ||
          !sameJSONForm(awards, reward ? [reward.ownerId] : []))
        throw Error('Rescue settlement does not match the saved expedition.');
      if ((receipt.result as {completed?:boolean}).completed) completed.add(session.version);
      const changes=returnHP(state,members,settlement!.study);
      const index=opening+initial.length;
      changes.forEach(({member,hp},i)=>verifyHP(member,index+i,hp,settlement.study));
      if(receipt.editorRevision!==(changes.length?index+changes.length:undefined))
        throw Error('Return revision does not match party injuries.');
    } else if (o.status !== (session.stage === 'prepared' ? 'reserved' : 'committed') ||
      s.turn !== session.season || s.domainTurn?.round !== session.round ||
      bodyHash(s) !== session.baseHash)
      throw Error('Pending Adventure action or campaign body has changed.');
    if (!receipt && ((session.initialization?.editorRevision ?? p.campaign.editorRevision) !== (s.characterEditor?.revisions.length ?? 0) ||
      members.some(m=>(characterEdit(s,m.id)?.currentHP??null)!==(session.stage==='entered'?m.maximumHP:m.currentHP))))
      throw Error('Pending ruler HP authority has changed.');
  }
  if (isImmutableData(s)) validated.add(s);
}
// A tome and injuries share the one reserved return revision for this member.
function returnValues(before:Adventurer['values'],id:string,hp:number,study?:AdventureSettlement15['study']){
  const spells=study?.filter(r=>r.id===id).flatMap(r=>r.spells)??[];
  return {...before,currentHP:hp,...(spells.length?{spellbook:[...before.spellbook,...spells]}:{})};
}
function returnHP(state:ReturnType<typeof replayEntrance>,members:Adventurer[],study?:AdventureSettlement15['study']){
  return members.flatMap((member,i)=>{
    const hp=state.team?.members[i]?.hp;
    return hp!==undefined && (isDungeonVisit(state)||hp!==member.maximumHP||study?.some(r=>r.id===member.id))?[{member,hp}]:[];
  });
}
function recordHP(n:State,p:Adventurer,hp:number,b:CharacterOverlays35,study?:AdventureSettlement15['study']){
  const values=returnValues(structuredClone(characterEdit(n,p.id)??p.values),p.id,hp,study);
  n.characterEditor??={version:1,revisions:[]};
  n.characterEditor.revisions.push({characterId:p.id,values,combatPowerDelta:editorCombatPowerDelta(character35(b.characters!,p.id),values,b)});
}

export function applyAdventureRun15(s: State, sc: Scenario, actor: string, b: CharacterOverlays35, input: unknown): State {
  const c = adventureRunCommand15Schema.parse(input).request;
  if (actor !== s.playerRealm) throw Error('Only the campaign player can manage this entrance visit.');
  validateAdventureRun15(s);
  if (c.kind === 'prepare-ruler' || c.kind === 'prepare-tutorial') {
    const tutorial = c.kind === 'prepare-tutorial', scene = tutorial ? 'doom_mw' : c.scene ?? 'doom_mw';
    const version = versionFor(tutorial, scene);
    const problem = entranceVisitProblem15(s, sc, b, tutorial, scene,c.members?.[0]);
    if (problem) throw Error(problem);
    const eligible = rulerEntranceEligibility15(s, sc, b, c.hpPolicy, tutorial, scene,c.members);
    if (!eligible.participant || c.participant !== eligible.participant.fingerprint)
      throw Error(eligible.reason ?? 'The live ruler snapshot changed before preparation.');
    const p = eligible.participant;
    const world = checkedVisitWorld(c.world, version), id = (s.adventureRun15?.receipts.length ?? 0) + 1,
      orderId = `adventure-visit-${id}`, authorization = playerAuthorization15(s, sc, p.id, s.playerRealm);
    let n = applyCourtAction15(s, sc, b, `${orderId}-reserve`, { kind: 'reserve', orderId, authorization,
      order: visitOrder(p, c.hpPolicy, version) });
    n = structuredClone(n);
    n.adventureRun15 ??= { version: 2, worlds: {}, receipts: [] };
    n.adventureRun15.worlds[visitSites[version].scene] = json(world);
    const session = { id, orderId, authorization,
      season: s.turn, round: s.domainTurn!.round, stage: 'prepared', baseHash: bodyHash(n),
      checkpoint: json(exportEntrance(createEntrance(world, p, c.hpPolicy))) } as const;
    n.adventureRun15.pending = { ...session, version, authority: visitSites[version].authority, participant: p, hpPolicy: c.hpPolicy };
    validateAdventureRun15(freezeData(n));
    return n;
  }
  const pending = s.adventureRun15?.pending;
  if (!pending || pending.id !== c.id) throw Error('Adventure visit is absent, stale or already consumed.');
  const world = checkedVisitWorld(s.adventureRun15!.worlds[visitSites[pending.version].scene], pending.version), a = pending.authorization;
  const members=partyMembers(pending.participant), initial=members.filter(m=>m.currentHP!==m.maximumHP);
  validateLiveAdventureParticipantInputs(pending.participant,
    { ...s, characterEditor: characterEditorAtRevision(s, pending.participant.campaign!.editorRevision) }, sc, b,
    pending.hpPolicy === 'hd-first-admission-maximum-v1');
  let n: State;
  if (c.kind === 'cancel') {
    if (pending.stage !== 'prepared') throw Error('Entry already spent the action. End the visit rather than refunding it.');
    n = applyCourtAction15(s, sc, b, `${pending.orderId}-cancel`, { kind: 'release', orderId: pending.orderId, authorization: a });
    n = structuredClone(n);
    n.adventureRun15!.receipts.push({ status: 'cancelled', session: structuredClone(pending) });
    delete n.adventureRun15!.pending;
  } else {
    if (c.kind === 'enter') {
      if (pending.stage !== 'prepared') throw Error('Adventure entry was already committed.');
      n = applyCourtAction15(s, sc, b, `${pending.orderId}-enter`, { kind: 'commit', orderId: pending.orderId, authorization: a });
      if (initial.length) {
        n=structuredClone(n);
        for(const m of initial) recordHP(n,m,m.maximumHP,b);
        if (n.courtActions15?.state.strategicItems) initializeStrategicItems15(n, sc);
      }
    } else {
      if (pending.stage !== 'entered') throw Error('Enter the prepared visit before saving exploration or returning.');
      n = s;
    }
    let state = checkedReplay(pending, 'replay' in c && c.replay !== undefined ? c.replay : pending.checkpoint, world);
    // A valid save may use its last input at the current tick. Let the existing
    // budget transition end it without demanding an extra command or a renderer.
    if (c.kind === 'return') state = endSavedVisit(state, world);
    const checkpoint = exportEntrance(state);
    n = applyCourtAction15(n, sc, b, `${pending.orderId}-checkpoint-${courtEventCount15(n)}`, {
      kind: 'adventure-checkpoint', authorization: a, orderId: pending.orderId,
      tick: state.tick, inputs: state.inputs.length, digest: overlayFingerprint(checkpoint),
    });
    const reward = c.kind === 'return' ? exchange(pending.version, state) : undefined;
    const history=settlementHistory15();
    for(const r of s.adventureRun15!.receipts)if(r.status==='returned')rememberSettlement15(history,r.settlement);
    const settlement=c.kind==='return'?adventureSettlement15(s,pending,state,world,history):undefined;
    if (c.kind === 'return') n = applyCourtAction15(n, sc, b, `${pending.orderId}-return`, { kind: 'resolve', orderId: pending.orderId, authorization: a, expedition:settlement, ...(reward ? { rescueOwnerId: reward.ownerId } : {}) });
    n = structuredClone(n);
    const session = { ...structuredClone(pending), stage: 'entered' as const, checkpoint: json(checkpoint), baseHash: bodyHash(n),
      ...(c.kind === 'enter' && initial.length>0
        ? { initialization: { editorRevision: n.characterEditor!.revisions.length } } : {}) };
    if (c.kind === 'return') {
      let editorRevision: number | undefined;
      const changes=returnHP(state,members,settlement!.study);
      if(changes.length){
        for(const {member,hp} of changes) recordHP(n,member,hp,b,settlement!.study);
        n.characterEditor??={version:1,revisions:[]};
        editorRevision = n.characterEditor.revisions.length;
        if (n.courtActions15?.state.strategicItems) initializeStrategicItems15(n, sc);
      }
      n.adventureRun15!.receipts.push({ status: 'returned', session, settlement:settlement!,result: json(entranceResult(state)), ...(reward ? {reward} : {}), ...(editorRevision ? { editorRevision } : {}) });
      delete n.adventureRun15!.pending;
    } else n.adventureRun15!.pending = session;
  }
  validateAdventureRun15(freezeData(n));
  return n;
}
