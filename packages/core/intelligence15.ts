import { rulerHasItem15 } from './strategic-items15';
import { syncStackCharacters } from './army-stacks';
/** Mission results in the existing Court projection. No independent RNG, dispatcher or fog of war. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import type { Intelligence15 } from './intelligence-state15';
import type { RegencyAuthorization15 } from './regency-state15';
import { compareIds } from './order';
import { rulingRegent } from './regents';
import { randomInt } from './random';
import { characterDeceased15 } from './character-lifecycle15';
import { character35, casting35, type CharacterOverlays35 } from './character-sheets';
import { characterEdit } from './character-editor-state';
import { recruitCandidateProblem15 } from './lieutenants15';
import { provinceController } from './domains';
import { relationsFor } from './selectors';
import { npcOperatingForecast15 } from './economy15';
import { spotMission15, spotted15 } from './spotting15';

function projection(s: State): Intelligence15 {
  return (s.courtActions15!.state.intelligence ??= { version: 1, missions: [], deaths: [] });
}
export function intelligenceUnit15(s: State, unitId: string) {
  const army = s.armies.find((a) => a.units.some((u) => u.id === unitId));
  const unit = army?.units.find((u) => u.id === unitId);
  if (!army || !unit) return null;
  const military = s.courtActions15?.state.military;
  return {
    unitId,
    armyId: army.id,
    realmId: army.realmId,
    provinceId: army.provinceId,
    type: unit.type,
    strength: unit.strength,
    blessed: !!unit.blessed,
    moved: army.moved,
    payroll: unit.payroll ?? ('auto' as const),
    marches:
      military?.reports.filter(
        (r) =>
          r.armyId === army.id && r.season === s.turn && ['march', 'withdraw'].includes(r.kind),
      ).length ?? 0,
    supportSeason: Math.max(
      0,
      ...(military?.funding.filter((f) => f.unitId === unitId).map((f) => f.season) ?? []),
    ),
  };
}
export function intelligenceReport15(s: State, viewer: string, unitId: string) {
  const mission = [...(s.courtActions15?.state.intelligence?.missions ?? [])]
    .reverse()
    .find((m) => m.realmId === viewer && m.units.some((u) => u.unitId === unitId));
  if (!mission) return null;
  const observation = mission.units.find((u) => u.unitId === unitId)!;
  const current = intelligenceUnit15(s, unitId);
  return {
    mission,
    observation,
    // CD Spotting Units supports continued location/owner tracking, not fresh readiness intelligence.
    location: current ? { provinceId: current.provinceId, realmId: current.realmId } : null,
    current:
      mission.season === s.turn &&
      mission.round === s.domainTurn?.round &&
      JSON.stringify(observation) === JSON.stringify(current),
  };
}
export function recordIntelligence15(
  s: State,
  sc: Scenario,
  a: RegencyAuthorization15,
  id: string,
  kind: 'spy' | 'scry',
  provinceId: string,
  success = true,
  overlays?: CharacterOverlays35,
) {
  const p = projection(s);
  if (p.missions.some((m) => m.id === id)) throw Error('Intelligence mission already resolved');
  const known = new Set(
    [...p.missions.filter((m) => m.realmId === a.realmId).flatMap((m) => m.units.map((u) => u.unitId)),
      ...(s.courtActions15?.state.strategicItems?.sightings.filter((x) => x.realmId === a.realmId).map((x) => x.unitId) ?? [])],
  );
  const origin = sc.provinces.find((p) => p.id === provinceId)!;
  const units: Intelligence15['missions'][number]['units'] = [];
  const officers: NonNullable<Intelligence15['missions'][number]['officers']> = [];
  const scryFinds = (id: string) => {
    const target = sc.provinces.find(p => p.id === id)!;
    const distance = Math.floor(Math.hypot(target.center[0] - origin.center[0], target.center[1] - origin.center[1]));
    return randomInt(s, 0, 599) > distance;
  };
  const candidates = s.armies
    .filter(
      (army) =>
        army.realmId !== a.realmId && s.realms.some((r) => r.id === army.realmId && !r.eliminated),
    )
    .flatMap((army) => army.units.map((unit) => ({ army, unit })))
    .sort(
      (a, b) =>
        compareIds(a.unit.sourceId ?? a.unit.id, b.unit.sourceId ?? b.unit.id) ||
        compareIds(a.unit.id, b.unit.id),
    );
  if (success)
    for (const { army, unit } of candidates) {
      if (kind === 'spy') {
        if (army.provinceId !== provinceId) continue;
      } else {
        if (known.has(unit.id)) continue;
        // ACTNMENU::PaintRealmSpell: random(600) > floor(native map distance).
        if (!scryFinds(army.provinceId)) continue;
      }
      units.push(intelligenceUnit15(s, unit.id)!);
    }
  if (success) {
    for (const c of s.characters ?? []) {
      if (!c.regentId || c.realmId === a.realmId || !s.realms.some(r => r.id === c.realmId && !r.eliminated)) continue;
      if (kind === 'spy' ? c.provinceId !== provinceId : spotted15(s, a.realmId, c.id) || !scryFinds(c.provinceId)) continue;
      officers.push({ deploymentId: c.id, characterId: c.regentId, realmId: c.realmId, provinceId: c.provinceId });
    }
    spotMission15(s, a.realmId, new Set([...units.map(u => u.unitId), ...officers.map(c => c.deploymentId)]));
  }
  // The target sovereign's balances are sampled once, after the RP response.
  // Never derive a historical report from the present-day treasury.
  let finances: Intelligence15['missions'][number]['finances'];
  if (success && kind === 'spy') {
    const owner = s.provinces.find(p => p.id === provinceId)!.owner;
    const target = s.realms.find(r => r.id === owner)!;
    if (!overlays) throw Error('A spy report requires the campaign economic inputs');
    const forecast = npcOperatingForecast15(s, sc, overlays, owner);
    finances = { realmId: owner, treasury: target.treasury, regency: target.regency,
      netIncome: forecast.result?.netOperating ?? null };
  }
  p.missions.push({
    id,
    realmId: a.realmId,
    characterId: a.characterId,
    kind,
    provinceId,
    season: s.turn,
    round: s.domainTurn!.round,
    success,
    units,
    ...(finances && { finances }),
    ...(officers.length && { officers }),
  });
  return units.map((u) => u.unitId);
}

/** UNITS.CPP DeleteUnit scans living officers in native record order. The
 * planner checks the same succession pool as the authoritative death event. */
export function survivingLieutenant15(
  s: State, sc: Scenario, realmId: string, rulerId: string,
  successionVersion?: 2, b?: CharacterOverlays35,
) {
  const candidates = sc.realms.find(r => r.id === realmId)?.regentCandidates;
  return s.characters?.filter(c =>
    c.realmId === realmId && c.regentId && c.regentId !== rulerId &&
    !characterDeceased15(s, c.regentId) &&
    (successionVersion !== 2 || (!!b?.characters &&
      casting35(character35(b.characters, c.regentId, s)).approved &&
      !s.realms.some(r => r.id !== realmId && !r.eliminated && r.controller !== 'passive' &&
        rulingRegent(sc, r.id, s)?.id === c.regentId))) &&
    (c.role === 'lieutenant' || (!c.role && candidates?.includes(c.regentId)))
  ).sort((a, b) => compareIds(a.regentId!, b.regentId!))[0];
}

/** HD Land's Choice. The land calls a free blooded character only after the
 * last serving officer is gone. Never deploy a replacement into a battle. */
function landsChoice15(s: State, sc: Scenario, b: CharacterOverlays35, realm: State['realms'][number]) {
  const def = sc.realms.find(r => r.id === realm.id);
  if (!b.characters || !def || realm.controller !== 'ai' || realm.id === s.playerRealm ||
      realm.eliminated || realm.behavior || realm.lieutenantOf || realm.incorporatedInto ||
      def.domainType === 'special' || def.domainType === 'inactive') return;
  const capital = s.courtActions15!.state.courts.find(c => c.realmId === realm.id)?.seat ?? def.capital;
  const seat = s.provinces.filter(p =>
    p.owner === realm.id && provinceController(p) === realm.id && !p.contested && !p.militaryContested &&
    !s.armies.some(a => a.provinceId === p.id && a.realmId !== realm.id && a.units.length)
  ).sort((a, b) => Number(b.id === capital) - Number(a.id === capital) ||
    b.level - a.level || compareIds(a.id, b.id))[0];
  if (!seat) return;
  const pool = b.characters;
  const candidate = (sc.regents ?? []).filter(c =>
    !recruitCandidateProblem15(s, sc, b, realm.id, c.id) && characterEdit(s, c.id)?.currentHP !== 0
  ).map(c => ({
    c,
    local: def.original?.index !== undefined && Number(c.original?.realmIndex) === Number(def.original.index),
    strength: character35(pool, c.id, s).bloodline.score,
  })).filter(x => x.strength > 0).sort((a, b) =>
    Number(b.local) - Number(a.local) || b.strength - a.strength || compareIds(a.c.id, b.c.id)
  )[0]?.c;
  if (!candidate) return;
  return {
    id: `character-${s.nextId++}`, sourceId: candidate.id, regentId: candidate.id,
    realmId: realm.id, provinceId: seat.id, typeCode: Number(candidate.original!.avatarId),
    role: 'regent' as const,
  };
}

export function recordCharacterDeath15(
  s: State,
  sc: Scenario,
  characterId: string,
  deploymentId: string,
  id: string,
  successionVersion?: 2,
  b?: CharacterOverlays35,
  cause?: Intelligence15['deaths'][number]['cause'],
) {
  const deployment = s.characters?.find((c) => c.id === deploymentId && c.regentId === characterId);
  if (!deployment || characterDeceased15(s, characterId))
    throw Error('Character death target changed or is already deceased');
  const realm = s.realms.find((r) => r.id === deployment.realmId)!;
  const ruler =
    (realm.regentId ?? sc.realms.find((r) => r.id === realm.id)!.regent.id) === characterId;
  const lieutenant = ruler
    ? survivingLieutenant15(s, sc, realm.id, characterId, successionVersion, b)
    : undefined;
  const chosen = ruler && !lieutenant && successionVersion === 2 && b
    ? landsChoice15(s, sc, b, realm) : undefined;
  const successor = lieutenant ?? chosen;
  const cp = s.courtActions15!.state;
  if (chosen) {
    s.characters!.push(chosen);
    if (cp.campaigns) cp.campaigns = cp.campaigns.filter(m => m.realmId !== realm.id);
    if (cp.originalAI) cp.originalAI.realms = cp.originalAI.realms.filter(m => m.realmId !== realm.id);
  }
  projection(s).deaths.push({
    id,
    characterId,
    deploymentId,
    realmId: realm.id,
    provinceId: deployment.provinceId,
    season: s.turn,
    round: s.domainTurn!.round,
    ruler,
    ...(cause && { cause }),
    ...(successionVersion ? { successionVersion } : {}),
    ...(successor ? { successorId: successor.regentId! } : {}),
    ...(chosen ? { landChoice: {
      deploymentId: chosen.id, provinceId: chosen.provinceId,
      allies: [...relationsFor(s.treaties, realm.id)].filter(([, t]) => t.kind === 'alliance')
        .map(([ally]) => ally).sort(compareIds),
    } } : {}),
  });
  s.characters = s.characters!.filter((c) => c.regentId !== characterId);
  syncStackCharacters(s);
  cp.appointments = cp.appointments.filter((a) => a.characterId !== characterId);
  if (cp.commerce)
    cp.commerce.handlers = cp.commerce.handlers.filter((h) => h.characterId !== characterId);
  cp.nominations = cp.nominations.filter(
    (n) => n.characterId !== characterId || n.seasonIndex < s.turn,
  );
  if (successor) {
    realm.regentId = successor.regentId!;
    successor.role = 'regent';
    cp.appointments = cp.appointments.filter((a) => a.characterId !== successor.regentId);
  } else if (ruler && realm.id !== s.playerRealm) realm.controller = 'passive';
  return ruler ? { realmId: realm.id, characterId, sourceEventId: id } : undefined;
}

/** Acquired identity/location only, distinct from paid operational dossiers. */
export function crystalSight15(s: State, realmId: string) {
  const ids = new Set(s.courtActions15?.state.strategicItems?.sightings.filter((x) => x.realmId === realmId).map((x) => x.unitId));
  return s.armies.filter((a) => a.realmId !== realmId).flatMap((a) => a.units.filter((u) =>
    ids.has(u.id) || rulerHasItem15(s,realmId,128)).map((u) => ({
      unitId:u.id,realmId:a.realmId,provinceId:a.provinceId,type:u.type,
  })));
}
