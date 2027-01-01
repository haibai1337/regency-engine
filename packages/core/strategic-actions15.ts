import { itemConstructionCost15 } from './strategic-items15';
import { stackSize } from './army-stacks';
/** Independent, quantity-safe adapters; historical source is evidence, never implementation. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import type { CharacterOverlays35 } from './character-sheets';
import { character35, characterActor35 } from './character-sheets';
import type { DevelopmentQuote15 } from './court-actions-state15';
import type { RegencyAuthorization15 } from './regency-state15';
import type { RegencyRequest15 } from './regency15';
import { regencyResources15 } from './regency15';
import type { StrategicOrder15, StrategicQuote15 } from './strategic-actions-state15';
import { holdingContact15 } from './holding-status15';
import { economicHoldingGroups15 } from './economy15';
import { roadCost, roadProblem } from './trade';
import { goldFromGB, goldUnits, regencyPoints } from './quantities';
import { rulingRegent, campaignCharacter } from './regents';
import { domainResponseOrder, rollDomainCheck } from './domain-actions';
import { fortLevel } from './domains';
import { refreshOccupations } from './warfare';
import { randomInt } from './random';
import { compareIds } from './order';
import { characterDeceased15 } from './character-lifecycle15';
import { spotted15 } from './spotting15';

export const isStrategicOrder15 = (o: { kind: string }): o is StrategicOrder15 =>
  ['fortify', 'build-road', 'agitate', 'assassinate', 'spy-units', 'assassinate-character'].includes(o.kind);
export function freeStrategicOrder15(
  s: State,
  sc: Scenario,
  a: RegencyAuthorization15,
  o: StrategicOrder15,
) {
  if (o.kind === 'build-road') return true;
  const ruler = rulingRegent(sc, a.realmId, s);
  const espionage = ['assassinate', 'spy-units', 'assassinate-character'];
  const profession = o.kind === 'agitate' ? 'priest' : espionage.includes(o.kind) ? 'rogue' : null;
  return (
    !!profession &&
    ruler?.id === a.characterId &&
    ruler.class === profession &&
    !s.courtActions15!.state.orders.some(
      (x) =>
        x.status !== 'released' &&
        x.authorization.realmId === a.realmId &&
        x.quote.seasonIndex === s.turn &&
        (espionage.includes(o.kind) ? espionage.includes(x.order.kind) : x.order.kind === o.kind) &&
        !x.quote.standard,
    )
  );
}
function safeProvince(s: State, id: string, actor: string) {
  const p = s.provinces.find((p) => p.id === id);
  if (
    !p ||
    p.owner !== actor ||
    (p.occupiedBy && p.occupiedBy !== actor) ||
    p.contested ||
    p.militaryContested ||
    s.armies.some((a) => a.units.length > 0 && a.provinceId === id && a.realmId !== actor)
  )
    throw Error('Construction requires peaceful, uncontested owned territory');
  return p;
}
function castle(s: State, id: string, actor: string) {
  const fs = (s.fortifications ?? []).filter((f) => f.provinceId === id && f.kind === 'castle');
  if (fs.some((f) => f.realmId !== actor) || fs.length > 1)
    throw Error('Independent or ambiguous castle ownership cannot be replaced');
  return fs[0];
}
function eligibleResponders(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  ids: string[],
  actor: string,
) {
  return domainResponseOrder(
    ids.filter((id) => {
      const r = s.realms.find((r) => r.id === id),
        def = sc.realms.find((r) => r.id === id);
      const cid = rulingRegent(sc, id, s)?.id;
      return (
        id !== actor &&
        !!r &&
        !r.eliminated &&
        r.controller !== 'passive' &&
        !['special', 'inactive'].includes(def?.domainType ?? '') &&
        !!cid &&
        characterActor35(b, sc, s, id, cid).eligible
      );
    }),
  );
}
export function quoteStrategic15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  a: RegencyAuthorization15,
  o: StrategicOrder15,
): Pick<DevelopmentQuote15, 'gold' | 'rp' | 'targets' | 'skill' | 'strategic'> {
  if (!s.courtActions15?.state.commerce || !s.courtActions15.state.politics)
    throw Error('Strategic actions require the existing commerce and political journals');
  const targets: DevelopmentQuote15['targets'] = [];
  const target = (
    provinceId: string,
    dc: number,
    gold: bigint,
    bid: bigint,
    responders: string[],
  ) =>
    targets.push({
      provinceId,
      holdingId: null,
      holdingType: null,
      groupKey: null,
      level: 0,
      dc: Math.max(0, dc),
      personalBonus: Math.max(0, -dc),
      gold: goldUnits(gold),
      bid: regencyPoints(bid),
      responders,
    });
  if (o.kind === 'build-road') {
    const problem = roadProblem(s, sc, a.realmId, o.from, o.to);
    if (problem) throw Error(problem);
    const cost = roadCost(sc, o.from, o.to);
    if (!cost) throw Error('Road terrain price is missing');
    return {
      gold: goldFromGB(BigInt(cost)),
      rp: regencyPoints(0n),
      targets,
      skill: 'none',
      strategic: { kind: o.kind },
    };
  }
  if (o.kind === 'fortify') {
    const p = safeProvince(s, o.provinceId, a.realmId),
      f = castle(s, p.id, a.realmId);
    if (f?.construction15 && f.constructionPaidTurn === s.turn)
      throw Error('Castle construction has already been funded this season');
    if ((f?.constructionTarget ?? f?.level ?? 0) > (f?.level ?? 0))
      throw Error('Existing castle construction must finish before ordering another level');
    if ((f?.level ?? 0) >= Math.min(p.level, sc.policy?.maxFort ?? 15))
      throw Error('Castle is at the province construction limit');
    // Read-only quote of the next serialized roll. Commit rejects a stale RNG/price quote.
    const constructionRoll = randomInt({ rng: s.rng }, 1, 6);
    return {
      gold: goldFromGB(BigInt(constructionRoll)),
      rp: regencyPoints(0n),
      targets,
      skill: 'none',
      strategic: {
        kind: o.kind,
        fortId: f?.id ?? null,
        targetLevel: (f?.level ?? 0) + 1,
        constructionRoll,
        spentGB: constructionRoll,
      },
    };
  }
  if (o.kind === 'agitate') {
    if (new Set(o.targets.map((t) => t.provinceId)).size !== o.targets.length)
      throw Error('Duplicate Agitate province');
    for (const t of o.targets) {
      const p = s.provinces.find((p) => p.id === t.provinceId);
      if (!p) throw Error('Unknown Agitate province');
      const contacts = s.holdings.filter((h) => h.provinceId === p.id && holdingContact15(h));
      if (p.owner !== a.realmId && !contacts.some((h) => h.realmId === a.realmId))
        throw Error('Agitate requires sovereignty or an active local holding contact');
      if (
        s.effects.some(
          (e) => e.provinceId === p.id && e.kind === 'honest-dealing' && e.expiresTurn > s.turn,
        )
      )
        throw Error('Honest Dealing prevents Agitate');
      const maximum = Math.max(4, sc.initial.provinces.find((x) => x.id === p.id)?.loyalty ?? 4);
      if (t.direction === 'raise' ? p.loyalty >= maximum : p.loyalty <= 0)
        throw Error('Loyalty is at its limit');
      if (t.goldBid % 120n) throw Error('Agitate modifiers require whole GB');
      if (t.goldBid / 120n > BigInt(Number.MAX_SAFE_INTEGER) - 100n)
        throw Error('Agitate GB modifier exceeds the exact check range');
      const groups = economicHoldingGroups15(s.holdings).filter((g) => g.provinceId === p.id);
      const influence = Math.max(
        -1,
        ...groups
          .filter((g) => g.realmId === a.realmId && g.records.some(holdingContact15))
          .map((g) => Number(g.activeLevel)),
      );
      const law = groups
        .filter((g) => g.realmId === p.owner && g.type === 'law')
        .reduce((n, g) => n + Number(g.activeLevel), 0);
      const dc =
        10 + p.level - influence + (p.owner === a.realmId ? -law : law) - Number(t.goldBid / 120n);
      target(
        p.id,
        dc,
        120n + t.goldBid,
        1n + t.bid,
        eligibleResponders(s, sc, b, [p.owner, ...contacts.map((h) => h.realmId)], a.realmId),
      );
    }
    return {
      gold: goldUnits(targets.reduce((n, t) => n + t.gold, 0n)),
      rp: regencyPoints(targets.reduce((n, t) => n + t.bid, 0n)),
      targets,
      skill: 'none',
      strategic: { kind: o.kind, baseRP: regencyPoints(1n) },
    };
  }
  if (o.kind === 'spy-units' || o.kind === 'assassinate-character') {
    const deployment = o.kind === 'assassinate-character'
      ? s.characters?.find((c) => c.regentId === o.characterId) : undefined;
    const provinceId = o.kind === 'spy-units' ? o.provinceId : deployment?.provinceId;
    const p = s.provinces.find((p) => p.id === provinceId);
    const targetRealmId = o.kind === 'spy-units' ? o.targetRealmId : deployment?.realmId;
    const realm = s.realms.find((r) => r.id === targetRealmId);
    if (!p || !realm || realm.id === a.realmId || realm.eliminated || realm.controller === 'passive' ||
      ['special', 'inactive'].includes(sc.realms.find((r) => r.id === realm.id)?.domainType ?? '') ||
      realm.behavior === 'monsters' || (o.kind === 'spy-units' ? p.owner !== realm.id : p.owner === a.realmId))
      throw Error('Espionage requires a current foreign domain and an eligible real target province');
    if (s.effects.some((e) => e.provinceId === p.id && e.kind === 'honest-dealing' && e.expiresTurn > s.turn))
      throw Error('Honest Dealing prevents Espionage');
    const guild = economicHoldingGroups15(s.holdings).find((g) =>
      g.provinceId === p.id && g.realmId === a.realmId && g.type === 'guild');
    const guildLevel = Number(guild?.activeLevel ?? 0n);
    const sheet = character35(b.characters!, a.characterId, s);
    const lieutenantPenalty = rulingRegent(sc, a.realmId, s)?.id !== a.characterId &&
      !sheet.reconstruction?.levels.some((l) => l.classId === 'rogue') ? 3 : 0;
    target(p.id, 20 - p.level - guildLevel + lieutenantPenalty, 120n, o.bid,
      eligibleResponders(s, sc, b, [realm.id], a.realmId));
    if (o.kind === 'spy-units') return {
      gold: goldFromGB(1n), rp: o.bid, targets, skill: 'none',
      strategic: { kind: o.kind, provinceId: p.id, targetRealmId: realm.id, guildLevel },
    };
    if (!deployment || !spotted15(s, a.realmId, deployment.id) || characterDeceased15(s, o.characterId))
      throw Error('Choose a spotted, living foreign character');
    if (s.courtActions15!.state.orders.some((order) =>
      ['reserved', 'committed'].includes(order.status) && order.authorization.characterId === o.characterId))
      throw Error('Finish the target character’s pending order before resolving a lethal mission');
    const native = campaignCharacter(sc,o.characterId,s);
    const targetLevel = Math.max(0, ...(native?.classes?.map((c) => c.level) ?? []));
    if (!targetLevel) throw Error('Verified native target character levels required');
    return {
      gold: goldFromGB(1n), rp: o.bid, targets, skill: 'none',
      strategic: { kind: o.kind, characterId: o.characterId, deploymentId: deployment.id,
        targetRealmId: realm.id, targetLevel, guildLevel },
    };
  }
  const army = s.armies.find((x) => x.units.some((u) => u.id === o.unitId)),
    unit = army?.units.find((u) => u.id === o.unitId);
  const def = sc.units.find((x) => x.id === unit?.type),
    p = s.provinces.find((p) => p.id === army?.provinceId);
  if (
    !army ||
    !unit ||
    !spotted15(s, a.realmId, o.unitId) ||
    !def?.pc ||
    !p ||
    army.realmId === a.realmId ||
    !s.realms.some((r) => r.id === army.realmId && !r.eliminated && r.controller !== 'passive')
  )
    throw Error(
      'Assassination requires an identified foreign military unit; regents/characters are separate',
    );
  if (
    s.effects.some(
      (e) => e.provinceId === p.id && e.kind === 'honest-dealing' && e.expiresTurn > s.turn,
    )
  )
    throw Error('Honest Dealing prevents Espionage');
  const sheet = character35(b.characters!, a.characterId, s);
  const level =
    sheet.reconstruction?.levels.length ??
    sheet.exceptionalProfile?.monsterSheet?.racialHD.length ??
    0;
  if (!level) throw Error('Reviewed acting character level required');
  target(
    p.id,
    20 - p.level - level,
    120n,
    o.bid,
    eligibleResponders(s, sc, b, [army.realmId], a.realmId),
  );
  return {
    gold: goldFromGB(1n),
    rp: o.bid,
    targets,
    skill: 'none',
    strategic: {
      kind: o.kind,
      unitId: o.unitId,
      targetRealmId: army.realmId,
      targetMusterGB: def.cost,
      characterLevel: level,
    },
  };
}

export function strategicGrievance15(s: State, actor: string, target: string) {
  if (actor === target) return;
  let t = s.treaties.find((t) => [t.a, t.b].includes(actor) && [t.a, t.b].includes(target));
  if (!t) {
    t = { a: actor, b: target, kind: 'peace', opinion: 0, since: s.turn };
    s.treaties.push(t);
  }
  if (t.a === target) t.grievanceA = true;
  else t.grievanceB = true;
}
export function resolveStrategic15(
  s: State,
  sc: Scenario,
  a: RegencyAuthorization15,
  o: StrategicOrder15,
  q: StrategicQuote15,
  id: string,
  index: number,
) {
  if (o.kind === 'build-road') {
    s.roads ??= [];
    s.roads.push({ from: o.from, to: o.to });
    if (sc.provinces.find((p) => p.id === o.to)?.adjacent.includes(o.from))
      s.roads.push({ from: o.to, to: o.from });
  } else if (o.kind === 'fortify' && q.kind === 'fortify') {
    safeProvince(s, o.provinceId, a.realmId);
    if (randomInt(s, 1, 6) !== q.constructionRoll) throw Error('Construction quote RNG changed');
    s.fortifications ??= [];
    let f = q.fortId ? s.fortifications.find((f) => f.id === q.fortId) : undefined;
    if (!f) {
      f = {
        id: `fort-${s.nextId++}`,
        realmId: a.realmId,
        provinceId: o.provinceId,
        kind: 'castle',
        level: 0,
      };
      s.fortifications.push(f);
    }
    f.construction15 = true;
    f.constructionTarget = q.targetLevel;
    f.constructionPaidTurn = s.turn;
    const progress = (f.constructionSpent ?? 0) + q.spentGB;
    f.level += Math.floor(progress / 8);
    f.constructionSpent = progress % 8;
    for (const p of s.provinces) p.fort = fortLevel(s, p);
  } else if (o.kind === 'agitate') {
    const t = o.targets[index]!,
      p = s.provinces.find((p) => p.id === t.provinceId)!;
    const delta = t.direction === 'raise' ? 1 : -1;
    p.loyalty += delta;
    s.courtActions15!.state.politics!.explicitLoyalty.push({
      id: `agitate-${id}-${p.id}`,
      provinceId: p.id,
      season: s.turn,
      delta,
      alreadyApplied: true,
      origin: 'agitate',
    });
    if (delta < 0) strategicGrievance15(s, a.realmId, p.owner);
  }
  return { kind: 'strategic' as const, assetIds: [id], output: goldUnits(0n) };
}
/** Second source-supported assassination roll, after locating an agent through the RP response window. */
export function resolveAssassination15(
  s: State,
  sc: Scenario,
  a: RegencyAuthorization15,
  q: Extract<StrategicQuote15, { kind: 'assassinate' }>,
  firstRoll: number,
  threshold: bigint,
) {
  const base = threshold < 1n ? 1n : threshold;
  const margin = BigInt(firstRoll) - base;
  const agentLevel = margin / 2n + 3n;
  const dc = 10n + BigInt(q.targetMusterGB + 1) - agentLevel;
  const finalDC = dc < 1n ? 1n : dc > 21n ? 21n : dc;
  const result = rollDomainCheck(s, finalDC);
  if (result.success) {
    const army = s.armies.find(
      (x) => x.realmId === q.targetRealmId && x.units.some((u) => u.id === q.unitId),
    );
    if (!army) throw Error('Assassination unit changed during response');
    army.units = army.units.filter((u) => u.id !== q.unitId);
    s.armies = s.armies.filter((x) => stackSize(x));
    strategicGrievance15(s, a.realmId, q.targetRealmId);
    refreshOccupations(s, sc);
  }
  return { ...result, threshold: finalDC.toString() };
}

/** Once per season after Maintenance: continue authorized queues using actual remaining cash. */
export function continueCastleConstruction15(
  s: State,
  sc: Scenario,
  finance: (id: string, request: RegencyRequest15) => void,
) {
  const budgets = new Map<string, bigint>();
  for (const f of [...(s.fortifications ?? [])].sort((a, b) => compareIds(a.id, b.id))) {
    if (
      !f.construction15 ||
      f.constructionTarget === undefined ||
      f.level >= f.constructionTarget ||
      f.constructionPaidTurn === s.turn
    )
      continue;
    const r = s.realms.find((r) => r.id === f.realmId);
    if (!r || r.eliminated || r.controller === 'passive') continue;
    try {
      safeProvince(s, f.provinceId, f.realmId);
    } catch {
      continue;
    }
    const p = s.provinces.find((p) => p.id === f.provinceId)!;
    if (f.constructionTarget > Math.min(p.level, sc.policy?.maxFort ?? 15)) continue;
    const ruler = rulingRegent(sc, f.realmId, s);
    if (!ruler) continue;
    const remaining = (f.constructionTarget - f.level) * 8 - (f.constructionSpent ?? 0);
    const cash = budgets.get(r.id) ?? regencyResources15(s, r.id).goldAvailable;
    const roll = randomInt(s, 1, 6);
    let spent = Math.min(roll, remaining);
    while (spent > 0 && itemConstructionCost15(s,ruler.id,BigInt(spent)*120n,true) > cash) spent--;
    f.constructionPaidTurn = s.turn;
    if (!spent) continue;
    const gold = itemConstructionCost15(s,ruler.id,BigInt(spent)*120n,true);
    budgets.set(r.id, cash - gold);
    const id = `inc5-construction-${s.turn}-${f.id}`;
    const authorization: RegencyAuthorization15 = {
      realmId: r.id,
      characterId: ruler.id,
      mode: 'expert',
      kind: 'order',
      reference: id,
    };
    finance(id + '-reserve', {
      kind: 'reserve',
      authorization,
      reservation: {
        id,
        obligationId: id,
        purpose: 'obligation',
        gold,
        rp: regencyPoints(0n),
        targetRealmId: null,
      },
    });
    for (const kind of ['commit', 'pay'] as const)
      finance(id + '-' + kind, { kind, authorization, reservationId: id });
    const progress = (f.constructionSpent ?? 0) + spent;
    f.level += Math.floor(progress / 8);
    f.constructionSpent = progress % 8;
  }
  if (s.fortifications) for (const p of s.provinces) p.fort = fortLevel(s, p);
}
