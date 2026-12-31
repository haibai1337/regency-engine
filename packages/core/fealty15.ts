import { hasStrategicItem15 } from './strategic-items15';
import { detachStackCharacter, syncStackCharacters } from './army-stacks';
/** Title and fealty adapters over existing sovereignty, institutions, scheduler and Court journal. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import type { DevelopmentOrder15, DevelopmentQuote15 } from './court-actions-state15';
import { actionOrdinal15 } from './court-actions-state15';
import type { RegencyAuthorization15 } from './regency-state15';
import { fealtyTo, nonLandedRegent, transferDomainInstitutions, playerControls } from './fealty';
import { investitureProblem, investitureGold, transferProvinceTitle } from './warfare';
import {
  characterActor35,
  character35,
  casting35,
  type CharacterOverlays35,
} from './character-sheets';
import { rulingRegent } from './regents';
import { domainFocus } from './selectors';
import { goldFromGB, goldUnits, regencyPoints } from './quantities';
import { inspectContract15, tradeCanonicalKey15 } from './trade-magic15';
export type TitleOrder15 = Extract<
  DevelopmentOrder15,
  { kind: 'investiture' | 'incorporate-domain' }
>;
export const isTitleOrder15 = (o: DevelopmentOrder15): o is TitleOrder15 =>
  o.kind === 'investiture' || o.kind === 'incorporate-domain';
export function incorporationProblem15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  liege: string,
  target: string,
  nonLanded = false,
  prospective = false,
): string | null {
  const r = s.realms.find((r) => r.id === target);
  if (
    !r ||
    r.eliminated ||
    r.controller === 'passive' ||
    target === liege ||
    r.incorporatedInto ||
    r.lieutenantOf
  )
    return 'Choose an independent active subject.';
  if (!prospective && fealtyTo(s, target)?.liege !== liege)
    return 'Only the immediate liege may incorporate this subject.';
  const provinces = s.provinces.filter((p) => p.owner === target);
  if (!nonLanded && !s.allowLandedVassalIncorporation)
    return 'Allow Landed Vassal Incorporation is off; this subject remains independent.';
  if (nonLanded && !nonLandedRegent(sc, target))
    return 'A verified institutional regent is required for non-landed incorporation.';
  const ruler = nonLanded ? nonLandedRegent(sc, target) : rulingRegent(sc, target, s);
  if (!ruler || !casting35(character35(b.characters!, ruler.id, s)).approved)
    return 'The original ruler must have a reviewed character profile.';
  if ((s.characters ?? []).filter((c) => c.regentId === ruler.id).length > 1)
    return 'Resolve duplicate character deployments before incorporation.';
  if (provinces.some((p) => p.occupiedBy || p.contested || p.militaryContested))
    return 'Incorporation requires uncontested, unoccupied sovereign provinces.';
  if (
    !nonLanded &&
    (s.provinces.some((p) => p.occupiedBy === target) ||
      s.warDeclarations?.some((w) => w.actor === target || w.target === target) ||
      s.treaties.some((t) => t.kind === 'war' && (t.a === target || t.b === target)))
  )
    return 'Resolve the subject’s foreign occupations and wars before incorporation.';
  if (
    s.holdings.some(
      (h) =>
        h.realmId === target &&
        (h.contested || h.suppression15?.political || h.suppression15?.military),
    )
  )
    return 'Resolve the subject’s suppressed or contested institutions first.';
  if (
    s.courtActions15!.state.palaces.some(
      (p) => p.realmId === target && p.builds.some((x) => !x.completed),
    )
  )
    return 'Finish the subject’s palace construction before incorporation.';
  if (
    s.regency15!.state.reservations.some(
      (r) => r.realmId === target && ['reserved', 'committed'].includes(r.status),
    )
  )
    return 'Resolve the subject’s outstanding resource reservations first.';
  if (s.courtActions15!.state.orders.some((o) => ['reserved', 'committed'].includes(o.status)))
    return 'Finish or cancel every pending order before incorporation.';
  const boundaries = s.courtActions15!.state.maintenance?.boundaries ?? [];
  if (boundaries.some(m => m.stage !== 'closed'))
    return 'Finish collecting taxes and paying expenses in Maintenance before transferring title.';
  // With Maintenance first, the immutable collection snapshots still carry this
  // season's index after settlement. Only a matching closed boundary clears them.
  const unsettled = (season: number) => season >= s.turn &&
    !boundaries.some(m => m.season === season && m.stage === 'closed');
  if (
    s.courtActions15!.state.commerce?.collections.some(c => unsettled(c.seasonIndex)) ||
    s.courtActions15!.state.politics?.collections.some(c => unsettled(c.season))
  )
    return 'Seasonal income is still unsettled. Complete Maintenance before incorporating this domain.';
  if (
    s.courtActions15!.state.politics?.claims.some(
      (c) =>
        c.season >= s.turn &&
        (c.realmId === target || c.reserved.some((d) => d.realmId === target)),
    )
  )
    return 'Settle the subject’s pending Seizure receipts before incorporation.';
  if (
    s.effects.some(
      (e) =>
        e.realmId === target &&
        e.cast15?.remainingCollections != null &&
        e.cast15.remainingCollections > 0,
    )
  )
    return 'Settle the subject’s remaining spell collections before incorporation.';
  if (
    !s.characters?.some((c) => c.realmId === liege) &&
    !s.provinces.some((p) => p.owner === liege)
  )
    return 'A real host location is required for the former ruler.';
  return null;
}
function requireInvestiture15(s: State, province: State['provinces'][number], actor: string) {
  const problem = investitureProblem(s, province, actor);
  if (problem || province.militaryContested)
    throw Error(problem ?? 'Military control is contested.');
}

export function titleQuote15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  a: RegencyAuthorization15,
  o: TitleOrder15,
): Omit<
  DevelopmentQuote15,
  'seasonIndex' | 'round' | 'realmId' | 'characterId' | 'standard' | 'personal' | 'courtSlots'
> {
  const provinces =
    o.kind === 'investiture'
      ? s.provinces.filter((p) => p.id === o.provinceId)
      : s.provinces.filter((p) => p.owner === o.targetRealmId);
  const target = o.kind === 'investiture' ? provinces[0]?.owner : o.targetRealmId;
  if (!target || (!provinces.length && o.kind === 'investiture'))
    throw Error('Choose a real province.');
  if (o.kind === 'investiture') {
    requireInvestiture15(s, provinces[0]!, a.realmId);
  } else {
    const problem = incorporationProblem15(
      s,
      sc,
      b,
      a.realmId,
      target,
      sc.realms.find((r) => r.id === target)?.domainType === 'holding',
    );
    if (problem) throw Error(problem);
  }
  if (a.characterId !== rulingRegent(sc, a.realmId, s)!.id)
    throw Error('Title ceremonies require the current regent’s personal authorization.');
  const priest = b.characters!.records.some(
    (c) =>
      characterActor35(b, sc, s, a.realmId, c.id).eligible &&
      casting35(character35(b.characters!,c.id,s)).classes.some((k) => k.classId === 'cleric' && k.level > 0),
  );
  const cost = goldFromGB(BigInt(investitureGold(priest || hasStrategicItem15(s,a.characterId,119))));
  const targets = provinces.map((p) => ({
    provinceId: p.id,
    holdingId: null,
    holdingType: null,
    groupKey: null,
    level: p.level,
    dc: 10,
    personalBonus: 0,
    gold: cost,
    bid: regencyPoints(BigInt(p.level) + o.bid),
    responders:
      o.kind === 'investiture'
        ? [
            ...new Set([
              p.owner,
              ...s.holdings
                .filter((h) => h.provinceId === p.id && !h.destroyed)
                .map((h) => h.realmId),
            ]),
          ]
            .filter(
              (id) =>
                id !== a.realmId &&
                s.realms.some((r) => r.id === id && !r.eliminated && r.controller !== 'passive') &&
                !!rulingRegent(sc, id, s) &&
                characterActor35(b, sc, s, id, rulingRegent(sc, id, s)!.id).eligible,
            )
            .sort()
        : [],
  }));
  if (!targets.length)
    targets.push({
      provinceId: domainFocus(s, target),
      holdingId: null,
      holdingType: null,
      groupKey: null,
      level: 0,
      dc: 10,
      personalBonus: 0,
      gold: cost,
      bid: o.bid,
      responders: [],
    });
  return {
    targets,
    gold: goldUnits(targets.reduce((n, t) => n + t.gold, targets.length ? 0n : cost)),
    rp: regencyPoints(targets.reduce((n, t) => n + t.bid, 0n)),
    skill: 'none',
    title: {
      kind: o.kind === 'investiture' ? 'investiture' : 'incorporation',
      targetRealmId: target,
      provinceIds: provinces.map((p) => p.id),
      nonLanded: sc.realms.find((r) => r.id === target)?.domainType === 'holding',
    },
  };
}
export function completeInvestiture15(s: State, actor: string, provinceId: string) {
  const province = s.provinces.find((p) => p.id === provinceId);
  if (!province) throw Error('Choose a real province.');
  requireInvestiture15(s, province, actor);
  transferProvinceTitle(s, actor, province);
}

export function refreshTitlePermissions15(s: State, sc: Scenario, b: CharacterOverlays35) {
  for (const route of s.tradeRoutes.filter(
    (r) =>
      !['terminated', 'destroyed'].includes(r.status ?? '') &&
      r.reason?.startsWith('Title transfer:'),
  )) {
    try {
      const q = inspectContract15(s, sc, route);
      route.status = q.eligible ? 'active' : 'inactive';
      route.reason = q.eligible ? undefined : `Title transfer: ${q.reason}`;
    } catch {
      route.status = 'inactive';
      route.reason = 'Title transfer: endpoint requires review';
    }
  }
  for (const line of (s.leyLines ?? []).filter(
    (l) => l.status !== 'destroyed' && l.reason?.startsWith('Title transfer:'),
  )) {
    const mage = b.characters!.records.some(
      (c) =>
        characterActor35(b, sc, s, line.realmId, c.id).eligible && casting35(character35(b.characters!,c.id,s)).sourceRealmMagic,
    );
    const owned = [line.fromHoldingId, line.toHoldingId].every((id) =>
      s.holdings.some(
        (h) => h.id === id && h.realmId === line.realmId && h.type === 'source' && !h.destroyed,
      ),
    );
    line.status = owned && mage ? 'active' : 'inactive';
    line.reason =
      owned && mage
        ? undefined
        : 'Title transfer: reviewed authorized mage and owned Source endpoints required';
  }
}
export function incorporateDomain15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  liege: string,
  target: string,
  orderId: string,
  nonLanded: boolean,
  salary = goldUnits(0n),
  scripted = false,
) {
  const cp = s.courtActions15!.state,
    source = s.realms.find((r) => r.id === target)!;
  const original = nonLanded ? nonLandedRegent(sc, target)! : rulingRegent(sc, target, s)!;
  const provinceIds = s.provinces.filter((p) => p.owner === target).map((p) => p.id);
  const assets = [
    ...s.holdings,
    ...(s.fortifications ?? []),
    ...(s.ports ?? []),
    ...s.armies,
    ...(s.leyLines ?? []),
    ...s.tradeRoutes,
    ...s.effects,
    ...cp.palaces,
  ]
    .filter((x) => x.realmId === target)
    .map((x) => x.id)
    .filter((id): id is string => !!id);
  const treasury = nonLanded ? goldUnits(0n) : source.treasury;
  for (const p of s.provinces.filter((p) => p.owner === target)) {
    p.owner = liege;
    if (p.fortOwner === target) p.fortOwner = liege;
  }
  transferDomainInstitutions(s, target, liege);
  for (const army of s.armies) if (army.realmId === target) army.realmId = liege;
  // Already paid effects keep their caster, target, duration and receipt identity.
  for (const effect of s.effects) if (effect.realmId === target) effect.realmId = liege;
  for (const palace of cp.palaces) if (palace.realmId === target) palace.realmId = liege;
  const location =
    s.characters?.find((c) => c.realmId === liege && c.regentId === rulingRegent(sc, liege, s)?.id)
      ?.provinceId ??
    s.provinces.find((p) => p.owner === liege)?.id ??
    s.holdings.find((h) => h.realmId === liege)?.provinceId;
  if (!location) throw Error('No legitimate host location');
  s.characters ??= [];
  let former = s.characters.find(
    (c) => c.regentId === original.id && (!scripted || c.realmId === target),
  );
  if (!former && !scripted) {
    former = {
      id: `character-${s.nextId++}`,
      sourceId: original.id,
      regentId: original.id,
      realmId: target,
      provinceId: location,
      typeCode: 0,
    };
    s.characters.push(former);
  }
  const transferredCharacters = s.characters.filter((c) => c.realmId === target);
  for (const c of transferredCharacters) {
    c.realmId = liege;
    c.originRealm ??= target;
    delete c.role;
  }
  if (former) {
    detachStackCharacter(s, former.id);
    former.realmId = liege;
    former.originRealm ??= target;
    former.provinceId = location;
  }
  if (nonLanded) {
    if (!former) throw Error('Institutional incorporation requires its real character');
    former.role = 'lieutenant';
    former.salary = salary;
    source.lieutenantOf = liege;
    cp.appointments.push({
      realmId: liege,
      characterId: original.id,
      deploymentId: former.id,
      reference: orderId,
      seasonIndex: s.turn,
    });
  } else source.incorporatedInto = liege;
  if (scripted) {
    source.eliminated = true;
    source.lieutenantOf = liege;
    for (const r of s.realms.filter((r) => r.id !== target)) {
      if (r.lieutenantOf === target) r.lieutenantOf = liege;
      if (r.incorporatedInto === target) r.incorporatedInto = liege;
    }
    for (const c of transferredCharacters) c.role = 'lieutenant';
  }
  source.controller = 'passive';
  source.actions = 0;
  source.court = 0;
  const court = cp.courts.find((c) => c.realmId === target)!;
  court.level = 0;
  court.seat = null;
  court.grandfather = false;
  court.fundedThroughSeason = 0;
  court.actionLevels.push({ ordinal: actionOrdinal15(s.turn, s.domainTurn!.round), level: 0 });
  court.upkeepLevels.push({ seasonIndex: s.turn, level: 0 });
  const current = s.domainTurn!.order[s.domainTurn!.cursor]!;
  s.domainTurn!.order = s.domainTurn!.order.filter((id) => id !== target);
  s.domainTurn!.cursor = s.domainTurn!.order.indexOf(current);
  if (s.domainTurn!.cursor < 0) {
    if (!scripted) throw Error('Cannot incorporate the currently acting subject');
    s.domainTurn!.cursor = 0; // Parked seasonal boundary; fresh legal slots follow Maintenance.
  }
  // Children remain independent; only the extinguished immediate liege is replaced.
  const children = s.treaties.filter(
    (t) =>
      t.kind === 'vassal' && t.vassal && t.vassal !== target && (t.a === target || t.b === target),
  );
  for (const t of children) {
    if (t.a === target) t.a = liege;
    else t.b = liege;
  }
  s.treaties = s.treaties.filter(
    (t) =>
      !children.some(
        (c) => c !== t && ((c.a === t.a && c.b === t.b) || (c.a === t.b && c.b === t.a)),
      ),
  );
  for (const t of s.treaties.filter((t) => t.a === target || t.b === target)) {
    t.kind = 'peace';
    delete t.vassal;
    delete t.regencyPledge;
  }
  s.tributes = (s.tributes ?? [])
    .map((t) => ({
      ...t,
      payer: t.payer === target ? liege : t.payer,
      recipient: t.recipient === target ? liege : t.recipient,
    }))
    .filter((t) => t.payer !== t.recipient);
  cp.consents = cp.consents.filter((c) => c.hostRealmId !== target && c.guestRealmId !== target);
  if (cp.commerce) {
    cp.commerce.handlers = cp.commerce.handlers.filter((h) => h.realmId !== target);
    cp.commerce.consents = cp.commerce.consents.filter((c) => c.realmId !== target);
    for (const t of cp.commerce.transport) if (t.realmId === target) t.realmId = liege;
  }
  cp.nominations = cp.nominations.filter((n) => n.realmId !== target);
  if (cp.politics) {
    cp.politics.fortLinks = cp.politics.fortLinks.filter((l) => !l.approvals.includes(target));
    for (const funding of cp.politics.fortFunding)
      if (funding.realmId === target) funding.realmId = liege;
    cp.politics.occupationFunding = cp.politics.occupationFunding.filter(
      (f) => f.realmId !== target,
    );
  }
  for (const p of s.provinces)
    if (p.occupiedBy === target) {
      p.occupiedBy = null;
      delete p.investitureReadyTurn;
      delete p.occupationSinceTurn;
    }
  for (const t of s.tradeRoutes)
    if (
      t.contract15?.owners.includes(target) &&
      !['terminated', 'destroyed'].includes(t.status ?? '')
    ) {
      const c = t.contract15;
      c.owners = c.owners.map((id) => (id === target ? liege : id)) as [string, string];
      if (c.payer === target) c.payer = liege;
      c.canonicalKey = tradeCanonicalKey15(s, t.guildId!, c.otherGuildId);
      c.consentIds = [];
      t.status = 'inactive';
      t.reason = 'Title transfer: current bilateral consent and passage required';
    }
  for (const l of s.leyLines ?? [])
    if (assets.includes(l.id) && l.status !== 'destroyed') {
      l.status = 'inactive';
      l.reason = 'Title transfer: current Source authority required';
    }
  s.warDeclarations = s.warDeclarations?.filter((w) => w.actor !== target && w.target !== target);
  cp.incorporations ??= [];
  cp.incorporations.push({
    orderId,
    realmId: liege,
    targetRealmId: target,
    season: s.turn,
    provinceIds,
    assetIds: assets,
    treasury,
    retainedRP: source.regency,
    formerRegentId: original.id,
    nonLanded,
  });
  refreshTitlePermissions15(s, sc, b);
  syncStackCharacters(s);
  return { treasury, characterId: original.id };
}
export const controlledDomains15 = (s: State, sc: Scenario) =>
  s.realms.filter(
    (r) => playerControls(s, sc, r.id) && r.controller !== 'passive' && !r.eliminated,
  );
