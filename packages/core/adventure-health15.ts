/** Bounded opt-in HP return. Source simulation stays separate; no media, IO or campaign RNG. */
import { z } from 'zod';
import { birthright15CampaignCodec, type Birthright15Campaign as State, type Scenario } from './schema';
import { adventureParticipant } from './adventure-participant';
import { validateAdventureParticipant, type AdventureParticipant } from './adventure-participant-state';
import { createPersonalEncounter, exportPersonal, replayPersonal, validatePersonalResult, type PersonalWorld } from './adventure-encounter';
import { adventureHealth15Schema, adventureHealthCommand15Schema, type AdventureHealthSession15 } from './adventure-health-state15';
import { characterEdit } from './character-editor-state';
import { character35, type CharacterOverlays35 } from './character-sheets';
import { editorCombatPowerDelta } from './character-editor';
import { initializeStrategicItems15 } from './strategic-items15';
import { overlayFingerprint, sameJSONForm } from './overlay-fingerprint';
import { rulingRegent } from './regents';
import { freezeData, isImmutableData } from './immutable-data';

// Derived by the existing original WAD/SCN/AVA importer/decoders, not substitute geometry.
export const HEALTH_WORLD15 = 'adb181a9057503dbc1b9416ec02f82775d5d44c73c8bf9044702c5d4859716c1';
const json = (v: unknown): z.infer<ReturnType<typeof z.json>> => JSON.parse(JSON.stringify(v));
export function checkedHealthWorld15(input: unknown): PersonalWorld {
  const data = z.json().parse(input);
  if (!data || Array.isArray(data) || typeof data !== 'object' || JSON.stringify(data).length > 1_000_000)
    throw Error('Adventure source world exceeds its bounded contract.');
  const { fingerprint, ...body } = data;
  if (fingerprint !== HEALTH_WORLD15 || overlayFingerprint(body) !== HEALTH_WORLD15)
    throw Error('Adventure health requires the exact qualified original TUTOR world.');
  return freezeData(data) as unknown as PersonalWorld;
}

/** Complete campaign body except this journal, whose checkpoints cannot change the opening. */
function bodyHash(s: State) {
  const { adventureHealth15: _health, ...body } = z.encode(birthright15CampaignCodec, s);
  return overlayFingerprint(body);
}

/** UI preview over an already captured snapshot; this never grants return authority. */
export function adventureHealthBlockReason15(s: State, sc: Scenario, participant?: AdventureParticipant): string | undefined {
    if (s.outcome !== 'ongoing' || s.adventureHealth15?.pending || s.adventureRun15?.pending ||
      s.courtActions15?.state.military?.tactical?.pending ||
      s.courtActions15?.state.orders.some(o => o.status === 'reserved' || o.status === 'committed') ||
      (s.adventureHealth15?.receipts.length ?? 0) >= 16)
      return 'Finish the pending encounter/order first; this trial retains at most sixteen openings.';
    if (participant && (participant.version !== 3 || participant.origin !== 'live-campaign' || participant.currentHP === null ||
      participant.currentHP <= 0 || participant.hpAuthority !== 'character-editor' ||
      rulingRegent(sc, s.playerRealm, s)?.id !== participant.id))
      return 'Health return requires Liliene as your living ruler with recorded positive current HP.';
    return undefined;
}
export function adventureHealthEligibility15(s: State, sc: Scenario, b: CharacterOverlays35) {
  try {
    const unavailable = adventureHealthBlockReason15(s, sc);
    if (unavailable) throw Error(unavailable);
    const participant = adventureParticipant(s, sc, b), reason = adventureHealthBlockReason15(s, sc, participant);
    if (reason) throw Error(reason);
    return { participant };
  } catch (e) { return { reason: e instanceof Error ? e.message : String(e) }; }
}

function sessionParticipant(session: AdventureHealthSession15, s: State) {
  const p = validateAdventureParticipant(session.participant);
  if (p.version !== 3 || p.origin !== 'live-campaign' || p.currentHP === null || p.currentHP <= 0 ||
    p.hpAuthority !== 'character-editor' || p.scenario !== s.scenarioId || p.scenarioFingerprint !== s.scenarioFingerprint ||
    !sameJSONForm(p.overlays, s.domainRules.overlays) || session.realmId !== s.playerRealm)
    throw Error('Unqualified live character authority in Adventure health opening.');
  return p;
}
function checkedReplay(session: AdventureHealthSession15, input: unknown, world: PersonalWorld, s: State) {
  const p = sessionParticipant(session, s),
    next = replayPersonal(input, world, p), prior = replayPersonal(session.checkpoint, world, p);
  if (next.descriptor.version !== 3 || next.descriptor.hpStart !== 'campaign-current' ||
    !sameJSONForm(next.descriptor, prior.descriptor) || next.exploration.tick < prior.exploration.tick ||
    next.inputs.length < prior.inputs.length || !sameJSONForm(next.inputs.slice(0, prior.inputs.length), prior.inputs))
    throw Error('Adventure checkpoint cannot be shortened, replaced or changed to maximum-HP review.');
  return { participant: p, state: next };
}

/** Save/load proof: exact source world, contiguous opening IDs and replay-derived HP-only edits. */
const validated = new WeakSet<State>();
export function validateAdventureHealth15(s: State) {
  if (!s.adventureHealth15) return;
  if (isImmutableData(s) && validated.has(s)) return;
  const h = adventureHealth15Schema.parse(s.adventureHealth15), world = checkedHealthWorld15(h.world);
  const sessions = [...h.receipts.map(r => r.session), ...(h.pending ? [h.pending] : [])];
  if (sessions.length > 16 || sessions.some((session, i) => session.id !== i + 1))
    throw Error('Adventure health opening IDs are duplicated or out of order.');
  let lastAppliedRevision = 0;
  for (const r of h.receipts) {
    const p = sessionParticipant(r.session, s),
      state = replayPersonal(r.session.checkpoint, world, p);
    if (!sameJSONForm(state.descriptor, createPersonalEncounter(world, p, 'campaign-current').descriptor))
      throw Error('An inspection-only replay cannot authorize campaign health.');
    if (r.status === 'committed') {
      const result = validatePersonalResult(r.result, r.session.checkpoint, world, p);
      const index = r.editorRevision - 1, revisions = s.characterEditor?.revisions ?? [],
        before = [...revisions.slice(0, index)].reverse().find(x => x.characterId === p.id)?.values,
        after = revisions[index];
      if (!before || !after || r.editorRevision <= lastAppliedRevision || index !== p.campaign!.editorRevision || after.characterId !== p.id ||
        before.currentHP !== p.currentHP || result.character.hp > p.currentHP! ||
        !sameJSONForm(after.values, { ...before, currentHP: result.character.hp }))
        throw Error('Adventure health receipt does not match its HP-only editor revision.');
      lastAppliedRevision = r.editorRevision;
    }
  }
  if (h.pending) {
    const p = sessionParticipant(h.pending, s),
      checkpoint = replayPersonal(h.pending.checkpoint, world, p);
    if (p.campaign!.editorRevision !== (s.characterEditor?.revisions.length ?? 0) || characterEdit(s, p.id)?.currentHP !== p.currentHP ||
      !sameJSONForm(checkpoint.descriptor, createPersonalEncounter(world, p, 'campaign-current').descriptor) ||
      bodyHash(s) !== h.pending.baseHash)
      throw Error('Adventure health opening is stale or its checkpoint is invalid.');
  }
  if (isImmutableData(s)) validated.add(s);
}

export function applyAdventureHealth15(s: State, sc: Scenario, actor: string, b: CharacterOverlays35, input: unknown): State {
  const { request: c } = adventureHealthCommand15Schema.parse(input);
  if (actor !== s.playerRealm) throw Error('Only the campaign player may return personal HP.');
  validateAdventureHealth15(s);
  if (c.kind === 'begin') {
    const eligible = adventureHealthEligibility15(s, sc, b);
    if (!eligible.participant) throw Error(eligible.reason);
    const p = eligible.participant, world = checkedHealthWorld15(c.world);
    if (c.participant !== p.fingerprint) throw Error('The live character snapshot has changed.');
    const checkpoint = exportPersonal(createPersonalEncounter(world, p, 'campaign-current'));
    const n = structuredClone(s);
    n.adventureHealth15 ??= { version: 1, world: json(world), receipts: [] };
    n.adventureHealth15.pending = {
      id: n.adventureHealth15.receipts.length + 1, authority: 'campaign-health-v1',
      realmId: s.playerRealm, baseHash: bodyHash(s), participant: json(p), checkpoint: json(checkpoint),
    };
    validateAdventureHealth15(freezeData(n));
    return n;
  }
  const h = s.adventureHealth15, pending = h?.pending;
  if (!h || !pending || pending.id !== c.id) throw Error('Adventure health opening is absent, stale or already consumed.');
  const n = structuredClone(s), next = n.adventureHealth15!;
  if (c.kind === 'discard') {
    next.receipts.push({ status: 'discarded', session: structuredClone(pending) });
    delete next.pending;
    validateAdventureHealth15(freezeData(n));
    return n;
  }
  const world = checkedHealthWorld15(h.world), checked = checkedReplay(pending, c.replay, world, s);
  if (bodyHash(s) !== pending.baseHash) throw Error('Campaign changed after the Adventure opening.');
  if (c.kind === 'save') {
    next.pending!.checkpoint = json(exportPersonal(checked.state));
  } else {
    const result = validatePersonalResult(c.result, c.replay, world, checked.participant);
    if (result.character.hp > checked.participant.currentHP!) throw Error('This return cannot heal the campaign character.');
    // Recheck current source/sheet/ownership; only the journal's own changes may alter its hash.
    const current = adventureParticipant(s, sc, b);
    if (current.version !== 3 || current.origin !== 'live-campaign' ||
      rulingRegent(sc, s.playerRealm, s)?.id !== current.id ||
      !sameJSONForm({ ...current, fingerprint: null, campaign: { ...current.campaign, hash: null } },
        { ...checked.participant, fingerprint: null, campaign: { ...checked.participant.campaign, hash: null } }))
      throw Error('Character inputs no longer match the health opening.');
    const raw = characterEdit(s, current.id);
    if (!raw || raw.currentHP !== current.currentHP) throw Error('The saved HP owner has changed.');
    const values = { ...structuredClone(raw), currentHP: result.character.hp };
    n.characterEditor!.revisions.push({ characterId: current.id, values,
      combatPowerDelta: editorCombatPowerDelta(character35(b.characters!, current.id), values, b) });
    // Same ownership/wear data; advance the existing editor projection prefix without granting items.
    if (n.courtActions15?.state.strategicItems) initializeStrategicItems15(n, sc);
    const session = { ...structuredClone(pending), checkpoint: json(exportPersonal(checked.state)) };
    next.receipts.push({ status: 'committed', session, result: json(result), editorRevision: n.characterEditor!.revisions.length });
    delete next.pending;
  }
  validateAdventureHealth15(freezeData(n));
  return n;
}
