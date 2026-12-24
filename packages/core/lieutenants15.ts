import { hasStrategicItem15 } from './strategic-items15';
/** Native named recruitment over the existing Court, characters and financial journal. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import { character35, casting35, type CharacterOverlays35 } from './character-sheets';
import { characterDeceased15 } from './character-lifecycle15';
import { rulingRegent, campaignCharacter } from './regents';
import { compareIds } from './order';
import { randomInt } from './random';
import { nativeAlignmentAffinity } from './diplomacy';
import type { CharacterProgress15 } from './character-progress-state15';
import { legalCourtSeat15 } from './court-actions-state15';

export function progressProjection15(s: State): CharacterProgress15 {
  return (s.courtActions15!.state.characterProgress ??= {
    version: 1,
    rosters: [],
    hires: [],
    awards: [],
    pending: [],
  });
}
export function recruitCandidateProblem15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  realmId: string,
  characterId: string,
) {
  const c = campaignCharacter(sc,characterId,s),
    raw = c?.original;
  if (
    !c ||
    !raw ||
    Number(raw.index) < 69 ||
    raw.unitIndex !== 0 ||
    !(
      (Number(raw.avatarId) > 1000 && Number(raw.avatarId) < 1999) ||
      (Number(raw.avatarId) >= 2000 && Number(raw.avatarId) < 3000)
    ) ||
    Number(raw.realmIndex) <= 0 ||
    Number(raw.realmIndex) >= 37 ||
    !c.classes?.length
  )
    return 'Not a verified original available lieutenant identity';
  if (characterDeceased15(s, characterId)) return 'Character is deceased';
  if (
    s.characters?.some((d) => d.regentId === characterId) ||
    s.realms.some((r) => rulingRegent(sc, r.id, s)?.id === characterId) ||
    s.courtActions15?.state.characterProgress?.hires.some((h) => h.characterId === characterId)
  )
    return 'Character is already serving or has already been recruited';
  const origin = s.realms.find(
    (r) => Number(sc.realms.find((d) => d.id === r.id)?.original?.index) === Number(raw.realmIndex),
  );
  if (
    !origin ||
    origin.eliminated ||
    origin.controller === 'passive' ||
    origin.lieutenantOf ||
    origin.incorporatedInto
  )
    return 'Original home domain is retired or unavailable';
  const sheet = character35(b.characters!, characterId, s);
  if (!casting35(sheet).approved || !sheet.reconstruction)
    return 'Reviewed class and identity data required';
  if (
    s.courtActions15?.state.orders.some(
      (o) =>
        ['reserved', 'committed'].includes(o.status) &&
        o.order.kind === 'recruit-lieutenant' &&
        o.order.characterId === characterId,
    )
  )
    return 'Candidate is already reserved';
  if (!s.realms.some((r) => r.id === realmId && !r.eliminated && r.controller !== 'passive'))
    return 'No active hiring domain';
  return null;
}
export function openRecruitRoster15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  realmId: string,
) {
  const p = progressProjection15(s);
  if (p.rosters.some((r) => r.realmId === realmId && r.season === s.turn))
    throw Error("This season's recruitment roster is already recorded");
  const ruler = rulingRegent(sc, realmId, s)!;
  const ownAlign = (ruler.original?.identity as { alignment?: number } | undefined)?.alignment;
  if (ownAlign === undefined) throw Error('Verified ruler alignment required');
  const characterIds: string[] = [];
  for (const c of [...(sc.regents ?? [])].sort((a, b) => compareIds(a.id, b.id))) {
    if (characterIds.length === 8) break;
    if (recruitCandidateProblem15(s, sc, b, realmId, c.id)) continue;
    const align = (c.original?.identity as { alignment?: number } | undefined)?.alignment;
    if (align === undefined) continue;
    if (
      c.original!.realmIndex === sc.realms.find((r) => r.id === realmId)?.original?.index ||
      randomInt(s, 0, 99) < 20 + Math.trunc(nativeAlignmentAffinity(align, ownAlign) / 2)
    )
      characterIds.push(c.id);
  }
  p.rosters.push({ realmId, season: s.turn, characterIds });
}
export function recruitQuote15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  realmId: string,
  characterId: string,
  provinceId: string,
) {
  const reason = recruitCandidateProblem15(s, sc, b, realmId, characterId);
  if (reason) throw Error(reason);
  if (
    !s.courtActions15?.state.characterProgress?.rosters.some(
      (r) => r.realmId === realmId && r.season === s.turn && r.characterIds.includes(characterId),
    )
  )
    throw Error("Open this season's recorded Lieutenant offers first");
  const p = s.provinces.find((p) => p.id === provinceId);
  if (
    !p ||
    !legalCourtSeat15(s, realmId, provinceId) ||
    (p.occupiedBy && p.occupiedBy !== realmId) ||
    p.contested ||
    p.militaryContested ||
    s.armies.some(
      (a) => a.units.length > 0 && a.provinceId === provinceId && a.realmId !== realmId && a.realmId !== p.owner,
    ) ||
    s.effects.some(
      (e) =>
        e.kind === 'warding' &&
        e.provinceId === provinceId &&
        e.realmId !== realmId &&
        e.expiresTurn > s.turn,
    )
  )
    throw Error('Choose a peaceful owned or host-consented Court deployment province');
  const ruler = rulingRegent(sc, realmId, s)!,
    identity = ruler.original?.identity as { attributes?: { charisma?: number } } | undefined;
  const nativeCharisma = (identity?.attributes?.charisma ?? 0) + (hasStrategicItem15(s,ruler.id,236) ? 1 : 0);
  // PLAYSTAT::mfGetChr adds modifiers before a raising set; Torc never lowers a higher score.
  const charisma = hasStrategicItem15(s,ruler.id,127) ? Math.max(18,nativeCharisma) : nativeCharisma;
  const capacity = charisma + (ruler.bloodline.grade ?? 0);
  if (
    (s.characters ?? []).filter(
      (c) => c.realmId === realmId && c.regentId && c.regentId !== ruler.id,
    ).length >= capacity
  )
    throw Error('Ruler charisma and bloodline lieutenant capacity reached');
  const c = campaignCharacter(sc,characterId,s)!;
  const level = Math.max(...c.classes!.map((c) => c.level));
  if (level < 1) throw Error('Verified native hiring level required');
  return { characterId, provinceId, level, bodyguard: 'officer-attached' };
}
export function recruitLieutenant15(
  s: State,
  sc: Scenario,
  q: ReturnType<typeof recruitQuote15>,
  realmId: string,
  orderId: string,
) {
  if (
    s.characters?.some((c) => c.regentId === q.characterId) ||
    characterDeceased15(s, q.characterId)
  )
    throw Error('Candidate is no longer available');
  const c = sc.regents!.find((c) => c.id === q.characterId)!;
  const deploymentId = `character-${s.nextId++}`;
  s.characters!.push({
    id: deploymentId,
    sourceId: c.id,
    realmId,
    regentId: q.characterId,
    provinceId: q.provinceId,
    typeCode: Number(c.original!.avatarId),
    role: 'lieutenant',
  });
  progressProjection15(s).hires.push({ orderId, realmId, ...q, deploymentId, season: s.turn });
  s.courtActions15!.state.appointments.push({
    realmId,
    characterId: q.characterId,
    deploymentId,
    reference: orderId,
    seasonIndex: s.turn,
  });
  return deploymentId;
}
