/** Additional 1.5 proposals use the same order quote as recovered requests. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import type { CourtRequest15, DevelopmentOrder15 } from './court-actions-state15';
import { courtQuote15, legalCourtSeat15 } from './court-actions-state15';
import type { RegencyAuthorization15 } from './regency-state15';
import { injured15, type Strategy15 } from './npc-strategy15';
import { observedForces15 } from './spotting15';
import { allied } from './warfare';
import { compareIds } from './order';
import { relation, sourcePotential } from './selectors';
import { diplomacyFactors, diplomaticReaction, gorgonDiplomacyBlocked15 } from './diplomacy';
import { tradeCanonicalKey15, realmEffectActive15, sourceAccess15 } from './trade-magic15';
import { tradePath } from './trade';
import { findById } from './immutable-data';
import { goldFromGB, regencyPoints as rp } from './quantities';
import { regencyResources15 } from './regency15';
import { activeHoldingLevel15, holdingContact15 } from './holding-status15';
import { nonLandedRegent } from './fealty';
import type { EconomicForecast15 } from './economy15';
import { diplomaticAssetProblem15 } from './diplomacy15';
import { alliances15, buyAssets15, peace15, renunciation15 } from './npc-negotiations15';

type Quote = (o: DevelopmentOrder15, reserve?: bigint, envoy?: string) => CourtRequest15 | null;
type Cast = Extract<DevelopmentOrder15, { kind: 'cast-realm' }>;

/** A level costs the same and faces the same check at equal population.
 * Prefer the port whose extra collection will actually belong to this ruler. */
export function provinceProjects15(s: State, sc: Scenario, actor: string, own: State['provinces']) {
  const ports = new Map((s.ports ?? []).filter(port => port.realmId === actor)
    .map(port => [port.provinceId, port.kind === 'seaport' ? 2 : 1]));
  const sources = s.holdings.filter(h => h.realmId === actor && !h.destroyed && h.type === 'source');
  return own.filter(t => !t.contested && !t.militaryContested && (!t.occupiedBy || t.occupiedBy === actor) &&
    t.level < Math.min(10, findById(sc.provinces, t.id)?.maxLevel ?? 10) &&
    !sources.some(h => h.provinceId === t.id && h.level > sourcePotential(sc, t.id, t.level + 1)))
    .sort((a, b) => a.level - b.level || (ports.get(b.id) ?? 0) - (ports.get(a.id) ?? 0) ||
      compareIds(a.id, b.id));
}

/** Use only the ruler's own completed rolls. One paid retry per season can
 * address the observed shortfall, without predicting future opposition. */
export function restorationBid15(
  s: State,
  strategy: Strategy15,
  holdingId: string,
  bid: bigint,
  available: bigint,
) {
  const attempts = s.courtActions15!.state.orders.filter(
    (o) =>
      o.quote.seasonIndex === s.turn &&
      o.authorization.realmId === strategy.memory.realmId &&
      o.status === 'completed' &&
      o.order.kind === 'restore-holding' &&
      o.order.targetHoldingId === holdingId,
  );
  if (!attempts.length) return rp(bid);
  const first = attempts[0]!;
  const result = first.results[0];
  if (attempts.length > 1 || !result || result.success || first.order.kind !== 'restore-holding')
    return null;
  const previous = first.order.bid;
  const desired = BigInt(result.threshold) - BigInt(12 - strategy.p.reserves);
  const needed = previous + (desired > 0n ? desired : 1n);
  const limit = BigInt(strategy.p.breadth + strategy.p.reserves + 3);
  const next = [needed, limit, available - strategy.reserveRP].reduce((a, b) => (a < b ? a : b));
  return next > previous ? rp(next) : null;
}

export function strategicProjects15(
  s: State,
  sc: Scenario,
  strategy: Strategy15,
  authorization: RegencyAuthorization15,
  order: Quote,
  reserve: bigint,
  allowFree: boolean,
  budget: EconomicForecast15,
) {
  const { p, objective, contacts, wars, goal, count } = strategy;
  const actor = authorization.realmId,
    cp = s.courtActions15!.state;
  const funds = regencyResources15(s, actor),
    available = funds.availableForNewObligations - strategy.reserveRP;
  const gold = funds.goldAvailable - reserve;
  const bid = rp(available > 10n ? BigInt(p.reserves) : available >= 3n ? 1n : 0n);
  const investment = available >= 80n ? rp(9n) : available >= 35n ? rp(bid + 3n) : bid;
  const own = s.provinces.filter((t) => t.owner === actor);
  const holdings = s.holdings.filter((h) => h.realmId === actor && !h.destroyed);
  const temples = holdings.filter((h) => h.type === 'temple' && h.level > 0);
  const sources = holdings.filter((h) => h.type === 'source');
  const guilds = holdings.filter((h) => h.type === 'guild' && h.level > 0);
  const province = (id: string) => findById(s.provinces, id)!;
  const hostile = (id: string) => wars.includes(id) || injured15(relation(s, actor, id), actor);
  const sameSeason = cp.orders.filter(
    (o) => o.authorization.realmId === actor && o.quote.seasonIndex === s.turn,
  );
  // Default can permanently reduce the court to zero. A grandfathered
  // capacity is not legal authority to raise it. Seek a seat before paying.
  const court = courtQuote15(s, actor);
  if (!court.effectiveLevel && funds.goldAvailable >= goldFromGB(2n)) {
    if (!court.legalSeat && allowFree) {
      const sites = [...own, ...cp.consents.filter(c => c.allowed && c.guestRealmId === actor)
        .map(c => province(c.provinceId))].filter(t => t.level && legalCourtSeat15(s, actor, t.id));
      const seat = sites.sort((a,b) => Number(b.owner === actor) - Number(a.owner === actor) ||
        b.fort - a.fort || b.level - a.level || compareIds(a.id,b.id))[0];
      if (seat) return { kind: 'seat', authorization, provinceId: seat.id } as const;
    }
    if (court.legalSeat && !court.paidLevel &&
        budget.income.ordinary - budget.expenses.payable >= goldFromGB(1n)) {
      const q = order({ kind: 'increase-court', opportunity: 'standard' }, goldFromGB(1n));
      if (q) return q;
    }
  }
  if (allowFree && own.length && p.loyalty >= 3 && !strategy.recovering) {
    for (const guest of cp.courts) {
      const id = guest.realmId, r = findById(s.realms, id);
      if (id === actor || guest.level || count.get(id) || !r || r.eliminated || r.controller === 'passive' ||
          findById(sc.realms, id)?.domainType !== 'territorial' || hostile(id) ||
          (!allied(s, actor, id) && !(p.loyalty >= 5 && diplomaticReaction(s,actor,id) >= 50)) ||
          cp.consents.some(c => c.guestRealmId === id && c.allowed && legalCourtSeat15(s, id, c.provinceId))) continue;
      const h = s.holdings.find(h => h.realmId === id && activeHoldingLevel15(h) > 0 &&
        province(h.provinceId).owner === actor && province(h.provinceId).level &&
        !province(h.provinceId).occupiedBy && !province(h.provinceId).militaryContested &&
        !cp.consents.some(c => c.provinceId === h.provinceId && c.guestRealmId === id));
      if (h) return { kind: 'host-consent', authorization, provinceId: h.provinceId,
        guestRealmId: id, allowed: true } as const;
    }
  }
  const cast = (
    spellId: string,
    provinceId: string,
    params: Partial<Cast> = {},
    save = reserve,
  ) => {
    if (!p.spells.has(spellId)) return null;
    return order(
      { kind: 'cast-realm', spellId, provinceId, unitIds: [], additionalProvinces: [], ...params },
      save,
    );
  };
  if (gold < 360n && available >= 3n) {
    const need = (360n - gold + 119n) / 120n + 1n;
    for (const h of sources.slice(0, p.breadth)) {
      const q = cast(
        'alchemy',
        h.provinceId,
        { amount: rp(available < need ? available : need) },
        0n,
      );
      if (q) return q;
    }
  }
  // Recover before committing cash to an offensive or another court.
  for (const h of holdings
    .filter((h) => h.contested || h.suppression15?.political)
    .slice(0, p.breadth)) {
    const q = order({ kind: 'restore-holding', targetHoldingId: h.id, bid: investment }, 0n);
    if (q) return q;
  }
  // A landless Source domain pays a court even when all of its holdings are
  // below the virtual Guild threshold. Concentrate its first two paying levels
  // where the actual remaining potential permits them. Preserve next court.
  if (p.institution && p.focus === 'source' && !own.length && available >= 6n) {
    const levels = new Map<string, number>();
    for (const h of sources)
      levels.set(h.provinceId, (levels.get(h.provinceId) ?? 0) + activeHoldingLevel15(h));
    if ([...levels.values()].reduce((n, l) => n + Math.max(0, l - 4), 0) < 2) {
      const sites = sources.filter(holdingContact15).map(h => {
        const current = levels.get(h.provinceId)!;
        const used = s.holdings.reduce((n, other) =>
          n + (other.provinceId === h.provinceId && other.type === 'source' && !other.destroyed
            ? other.level : 0), 0);
        const room = sourcePotential(sc, h.provinceId, province(h.provinceId).level) - used;
        return { h, current, ceiling: Math.min(6, current + room) };
      }).filter(t => t.ceiling >= 5 && t.ceiling > t.current)
        .sort((a, b) => b.ceiling - a.ceiling || b.current - a.current || compareIds(a.h.id, b.h.id));
      for (const { h, current } of sites.slice(0, p.breadth)) {
        const target = BigInt(8 + current);
        const q = order({
          kind: 'rule-holding', holdingId: h.id, bid: rp(available / 2n < target ? available / 2n : target),
        }, goldFromGB(1n));
        if (q) return q;
      }
    }
  }
  for (const e of s.effects) {
    if (
      e.realmId === actor ||
      !e.kind ||
      !['blight', 'warding'].includes(e.kind) ||
      (!contacts.has(e.provinceId) && province(e.provinceId).owner !== actor) ||
      !realmEffectActive15(s, e)
    )
      continue;
    const q =
      cast('dispel-realm-magic', e.provinceId, { effectId: e.id }) ??
      cast('divine-dispel', e.provinceId, { effectId: e.id });
    if (q) return q;
  }
  const low = own
    .filter((t) => t.loyalty <= 1)
    .sort((a, b) => a.loyalty - b.loyalty || compareIds(a.id, b.id))[0];
  if (low) {
    const q =
      cast('demagogue', low.id, { direction: 'raise' }) ??
      order(
        {
          kind: 'agitate',
          targets: [{ provinceId: low.id, direction: 'raise', bid, goldBid: goldFromGB(0n) }],
        },
        reserve,
      );
    if (q) return q;
  }
  const tried = sameSeason.some((o) => o.order.kind === 'diplomacy');
  const political = !tried && !strategy.recovering && goal !== 'defend' && s.turn > 1 &&
    (strategy.close || (strategy.imperial && strategy.directShortfall > 0 && p.ambition >= 6));
  if (political) {
    const deal = alliances15(s, sc, strategy, gold, reserve, available, order, true);
    if (deal) return deal;
  }
  if (!tried) {
    const q = peace15(s, sc, strategy, funds.goldAvailable, reserve, available, court.effectiveLevel,
      budget.income.ordinary < budget.expenses.payable, order);
    if (q) return q;
  }
  if (!tried && available > 0n && (p.displaced || strategy.recovering ||
      (s.turn > 2 && gold >= goldFromGB(65n) && goal !== 'defend'))) {
    const q = buyAssets15(s, sc, strategy, gold, budget.income.ordinary - budget.expenses.payable,
      reserve, available >= 12n ? 5n : 0n, order);
    if (q) return q;
  }
  // A territorial ruler can seek a local institution's oath directly. The
  // native minimum is expensive. Pay the actual shortfall plus a sustainable
  // salary, with provision for four seasons before relying on any new income.
  if (!tried && own.length && !p.institution && gold >= goldFromGB(35n) && !strategy.recovering &&
      goal !== 'defend' && goal !== 'invade' && available > 1n) {
    const hosts = new Set(own.map(t => t.id));
    const presence = new Map<string, number>();
    for (const h of s.holdings) {
      if (h.realmId === actor || !hosts.has(h.provinceId) || !holdingContact15(h)) continue;
      presence.set(h.realmId, (presence.get(h.realmId) ?? 0) + activeHoldingLevel15(h));
    }
    const candidates = [...presence].filter(([id, levels]) =>
      !gorgonDiplomacyBlocked15(s, actor, id) &&
      levels >= (p.diplomacy || p.ambition >= 6 ? 2 : 3) && !hostile(id) &&
      !count.get(id) && nonLandedRegent(sc, id) &&
      (relation(s, actor, id)?.lastProposalTurn ?? -10) < s.turn - 1 &&
      !s.tributes?.some(t => t.payer === actor && t.recipient === id))
      .sort(([a, x], [b, y]) => y - x || compareIds(a, b));
    for (const [id, levels] of candidates.slice(0, p.breadth)) {
      const salary = Math.min(3, Math.ceil(levels / 4));
      const f = diplomacyFactors(s, sc, actor, id, 'vassal', authorization.characterId);
      const price = Math.max(0, Math.ceil((f.minimum - f.base - f.align - f.ability - 5 * salary) / 2));
      if (f.ambassador < 10 || gold < goldFromGB(BigInt(price + 1 + 4 * salary)) ||
          budget.income.ordinary - budget.expenses.payable < goldFromGB(BigInt(salary + 1)))
        continue;
      const q = order({
        kind: 'diplomacy', treaty: 'vassal', targetRealmId: id,
        offerGold: goldFromGB(BigInt(price)), offerTribute: goldFromGB(BigInt(salary)),
        demandGold: goldFromGB(0n), bid: rp(0n),
      }, reserve + goldFromGB(BigInt(4 * salary)));
      if (q) return q;
    }
  }
  // Negotiate an outlying, nonessential holding with its host. Keep the
  // last foothold, productive Sources, route endpoints and existing tribute.
  // A recurring payment covers lost ordinary revenue. An urgent sale instead
  // asks for a lump sum and leaves the prior treaty in force.
  if (!tried && !p.displaced && holdings.length > 1 && funds.goldAvailable >= goldFromGB(1n) &&
      !cp.orders.some(o => o.authorization.realmId === actor && o.order.kind === 'diplomacy' &&
        o.order.assets?.length && o.quote.seasonIndex >= s.turn - 1)) {
    const urgent = funds.goldAvailable < goldFromGB(5n);
    for (const h of holdings.filter(h => h.level > 0 && h.type !== 'source' &&
      !gorgonDiplomacyBlocked15(s, actor, province(h.provinceId).owner) &&
      !cp.orders.some(o => o.results[0]?.success && o.quote.seasonIndex + 12 > s.turn &&
        o.quote.diplomatic?.assets?.some(a => a.id === h.id)) &&
      (h.type !== p.focus || (urgent && !p.institution)) && province(h.provinceId).owner !== actor &&
      (urgent || h.type === 'law') &&
      !s.tradeRoutes.some(r => r.guildId === h.id || r.contract15?.otherGuildId === h.id))
      .sort((a, b) => a.level - b.level || compareIds(a.id, b.id)).slice(0, p.breadth)) {
      const id = province(h.provinceId).owner;
      const asset = { kind: 'holding', direction: 'offer', id: h.id } as const;
      if (hostile(id) || diplomaticAssetProblem15(s, actor, id, asset) ||
          (relation(s, actor, id)?.lastProposalTurn ?? -10) >= s.turn - 1 ||
          s.tributes?.some(t => (t.payer === actor && t.recipient === id) ||
            (t.payer === id && t.recipient === actor))) continue;
      const rate = Math.ceil(h.level * (h.type === 'law' ? 1 : 2) / 3);
      const q = order({
        kind: 'diplomacy', targetRealmId: id, treaty: 'unchanged', assets: [asset],
        offerGold: goldFromGB(0n), demandGold: goldFromGB(urgent ? BigInt(2 * (1 + h.level)) : 0n),
        ...(!urgent ? { demandTribute: goldFromGB(BigInt(rate)) } : {}), bid,
      }, urgent ? 0n : reserve);
      if (q) return q;
    }
  }
  if (allowFree && gold > 720n && !tried) {
    const id = renunciation15(s, strategy);
    if (id) return { kind: 'renounce-agreement', targetRealmId: id, authorization } as const;
  }
  if (!tried && s.turn > 1 && !p.institution) {
    const deal = alliances15(s, sc, strategy, gold, reserve, available, order);
    if (deal) return deal;
  }
  const enemy = objective && objective.owner !== actor ? objective.owner : strategy.memory.rival;
  const intel = cp.intelligence?.missions ?? [];
  const observed = observedForces15(s, actor);
  if (
    enemy &&
    !allied(s, actor, enemy) &&
    s.difficulty !== 'easy' &&
    gold >= 120n &&
    !intel.some((m) => m.realmId === actor && m.season >= s.turn - 1) &&
    !sameSeason.some(
      (o) =>
        o.order.kind === 'spy-units' ||
        (o.order.kind === 'cast-realm' && o.order.spellId === 'scry'),
    )
  ) {
    const target = s.provinces.find(
      (t) =>
        t.owner === enemy &&
        (objective?.id === t.id || (contacts.has(t.id) &&
          observed.armies.some((a) => a.realmId === enemy && a.provinceId === t.id))),
    );
    if (target) {
      const q =
        cast('scry', target.id) ??
        (p.ruler.class === 'rogue' || (s.difficulty === 'hard' && goal === 'prepare')
          ? order({ kind: 'spy-units', provinceId: target.id, targetRealmId: enemy, bid }, reserve)
          : null);
      if (q) return q;
    }
  }
  if (goal === 'defend' && objective) {
    const q =
      cast('warding', objective.id) ??
      (p.style === 'dwarf' || objective.id === strategy.capital
        ? order({ kind: 'fortify', provinceId: objective.id }, reserve + 120n)
        : null);
    if (q) return q;
  }
  if (enemy && wars.includes(enemy) && objective?.owner === enemy) {
    const units = observed.armies.filter(a => a.provinceId === objective.id && a.realmId === enemy)
      .flatMap(a => a.units).sort((a,b) => (findById(sc.units, b.type)?.power ?? 0) * b.strength -
        (findById(sc.units, a.type)?.power ?? 0) * a.strength || compareIds(a.id,b.id));
    const castle = s.fortifications?.find(f => f.provinceId === objective.id &&
      f.kind === 'castle' && f.level && !allied(s, actor, f.realmId));
    if (p.spells.has('mass-destruction'))
      for (let n = Math.min(units.length, 6); n; n--) {
        const q = cast('mass-destruction', objective.id, { unitIds: units.slice(0,n).map(u => u.id) });
        if (q) return q;
      }
    const q =
      (castle && available >= 10n && cast('raze', objective.id, { fortificationId: castle.id,
        levels: Math.min(castle.level, available >= 40n ? 4 : Number(available / 10n)) })) ||
      (p.aggression >= 6 && cast('blight', objective.id));
    if (q) return q;
  }
  if (p.spells.has('bless-army') && (strategy.stage || wars.length)) {
    const stack = s.armies.filter(a => a.realmId === actor && a.units.some(u => !u.blessed))
      .sort((a,b) => Number(b.provinceId === strategy.stage?.id) - Number(a.provinceId === strategy.stage?.id) ||
        b.units.length - a.units.length || compareIds(a.id,b.id))[0];
    if (stack) {
      const ids = stack.units.filter(u => !u.blessed).map(u => u.id);
      for (let n = Math.min(ids.length, 8); n; n--) {
        const q = cast('bless-army', stack.provinceId, { unitIds: ids.slice(0,n) });
        if (q) return q;
      }
    }
  }
  if (strategy.stage && gold >= goldFromGB(15n) && allowFree &&
      !sameSeason.some(o => o.order.kind === 'build-road')) {
    const to = strategy.stage.id;
    for (const t of own.filter(t => findById(sc.provinces,t.id)?.adjacent.includes(to) &&
        !s.roads?.some(r => r.from === t.id && r.to === to) &&
        s.armies.some(a => a.realmId === actor && a.provinceId === t.id && a.units.length >= 2))) {
      const q = order({ kind: 'build-road', from: t.id, to }, reserve);
      if (q) return q;
    }
  }
  if (!sameSeason.some((o) => o.order.kind === 'cast-realm' && o.order.spellId === 'bless-land'))
    for (const h of temples
      .filter(
        (h) =>
          allied(s, actor, province(h.provinceId).owner) ||
          (p.institution && !hostile(province(h.provinceId).owner)),
      )
      .sort((a, b) => b.level - a.level || compareIds(a.id, b.id))
      .slice(0, p.breadth)) {
      const t = province(h.provinceId);
      if (
        t.level < 3 ||
        s.effects.some(
          (e) => e.provinceId === t.id && e.kind === 'bless-land' && realmEffectActive15(s, e),
        )
      )
        continue;
      const q = cast('bless-land', t.id);
      if (q) return q;
    }
  // Buy reach for a known spell at an actual target. An existing sufficient
  // path, including an indirect one, already covers that project.
  if (
    sources.length >= 2 &&
    gold >= 240n &&
    !cp.orders.some(o => o.authorization.realmId === actor &&
      o.quote.seasonIndex >= s.turn - 1 && o.order.kind === 'forge-ley')
  ) {
    const start = [...sources].sort((a, b) => b.level - a.level || compareIds(a.id, b.id))[0]!;
    const thresholds = sc.spells.filter(spell => p.spells.has(spell.id) &&
      spell.holding === 'source' && spell.minLevel <= start.level);
    if (start.level >= 3)
      for (const h of sources
        .filter((h) => h.level < start.level && h.provinceId !== start.provinceId)
        .sort((a, b) => a.level - b.level || compareIds(a.id, b.id))
        .slice(0, p.breadth)) {
        const owner = province(h.provinceId).owner;
        const needed = thresholds.find(spell => spell.minLevel > h.level && (
          (spell.id === 'stronghold' && owner === actor) ||
          (spell.id === 'warding' && owner === actor && wars.length) ||
          (spell.id === 'demagogue' && owner === actor && province(h.provinceId).loyalty <= 1) ||
          (hostile(owner) && ['mass-destruction', 'raze', 'blight', 'death-plague'].includes(spell.id)) ||
          (owner === enemy && spell.id === 'scry')
        ));
        if (!needed) continue;
        try {
          sourceAccess15(s, sc, actor, h.provinceId, needed.minLevel);
          continue;
        } catch { /* No current route. The paid order still checks both endpoints. */ }
        const q = order(
          { kind: 'forge-ley', fromHoldingId: start.id, toHoldingId: h.id, bid },
          reserve,
        );
        if (q) return q;
      }
  }
  if (guilds.length && cp.commerce && gold >= 120n) {
    const terrain = (id: string) => findById(sc.provinces, id)?.terrain;
    const ends = s.holdings
      .filter(
        (h) => h.type === 'guild' && !h.destroyed && h.level > 0 && allied(s, actor, h.realmId),
      )
      .sort(
        (a, b) =>
          Number(b.realmId === actor) - Number(a.realmId === actor) ||
          b.level - a.level ||
          compareIds(a.id, b.id),
      );
    let checked = 0;
    routes: for (const from of guilds.slice(0, 3))
      for (const to of ends) {
        if (terrain(from.provinceId) === terrain(to.provinceId)) continue;
        if (checked++ >= p.breadth) break routes;
        if (!tradePath(s, sc, actor, from.provinceId, to.provinceId)) continue;
        const ids = { fromHoldingId: from.id, toHoldingId: to.id };
        if (to.realmId !== actor) {
          const key = tradeCanonicalKey15(s, from.id, to.id);
          const consent = cp.commerce.consents.filter((c) => c.canonicalKey === key);
          if (
            allowFree &&
            !consent.some((c) => c.realmId === actor) &&
            !consent.some((c) => !c.allowed) &&
            !s.courtActions15!.events.some(
              (e) =>
                e.seasonIndex === s.turn &&
                e.request.kind === 'trade-consent' &&
                e.request.authorization.realmId === actor,
            )
          )
            return { kind: 'trade-consent', authorization, ...ids, allowed: true } as const;
        }
        const q = order({ kind: 'trade-route', ...ids, bid, mode: 'land' }, reserve);
        if (q) return q;
      }
  }
  const developProvince = () => {
    if (sameSeason.some(o => o.order.kind === 'rule-province')) return null;
    for (const t of provinceProjects15(s, sc, actor, own).slice(0, p.breadth)) {
      const q = order({ kind: 'rule-province', provinceId: t.id }, reserve);
      if (q) return q;
    }
    return null;
  };
  // A solvent ruler can afford a longer project before another cheap holding roll.
  const surplus = gold >= goldFromGB(20n) && !strategy.recovering;
  if (surplus) {
    const provinceOrder = developProvince();
    if (provinceOrder) return provinceOrder;
    if (!sameSeason.some(o => o.order.kind === 'fortify')) {
      const seats = own.filter(t => t.id === strategy.capital ||
        findById(sc.provinces, t.id)?.adjacent.some(id => hostile(province(id).owner)));
      for (const t of seats.filter(t => t.fort < (t.id === strategy.capital ? 3 : 2))
        .sort((a,b) => Number(b.id === strategy.capital) - Number(a.id === strategy.capital) ||
          b.level - a.level || compareIds(a.id, b.id)).slice(0, p.breadth)) {
        const q = order({ kind: 'fortify', provinceId: t.id }, reserve);
        if (q) return q;
      }
    }
  }
  // Each province/type is probed repeatedly while sorting possible expansion sites.
  const remaining = new Map<string, number>();
  const capacity = (id: string, type: typeof p.focus) => {
    const key = type + ':' + id;
    const cached = remaining.get(key);
    if (cached !== undefined) return cached;
    const t = province(id);
    const value =
      (type === 'source' ? sourcePotential(sc, id, t.level) : t.level) -
      s.holdings.reduce(
        (n, h) => n + (!h.destroyed && h.provinceId === id && h.type === type ? h.level : 0),
        0,
      );
    remaining.set(key, value);
    return value;
  };
  const growth = holdings
    .filter((h) => capacity(h.provinceId, h.type) > 0)
    .sort(
      (a, b) =>
        Number(b.type === p.focus) - Number(a.type === p.focus) ||
        Number(b.type === 'source' && b.level === 3) -
          Number(a.type === 'source' && a.level === 3) ||
        a.level - b.level ||
        compareIds(a.id, b.id),
    );
  for (const h of growth.slice(0, p.breadth)) {
    const q = order({ kind: 'rule-holding', holdingId: h.id, bid: investment }, reserve);
    if (q) return q;
  }
  if (p.institution || p.displaced || surplus || p.style === 'elf' || p.style === 'rhuobhe') {
    const type = !p.displaced && (p.style === 'elf' || p.style === 'rhuobhe') ? 'source' : p.focus;
    const reach = new Set(
      [...contacts, ...own.map((t) => t.id)].flatMap((id) => [
        id,
        ...(findById(sc.provinces, id)?.adjacent ?? []),
      ]),
    );
    const sites = [...reach]
      .filter(
        (id) =>
          (p.institution || p.displaced || type === 'source' || province(id).owner === actor) &&
          !holdings.some((h) => h.provinceId === id && h.type === type) && capacity(id, type) > 0,
      )
      .sort((a, b) => capacity(b, type) - capacity(a, type) || compareIds(a, b));
    for (const provinceId of sites.slice(0, p.breadth)) {
      const q = order({ kind: 'create-holding', provinceId, holdingType: type, bid: investment }, reserve);
      if (q) return q;
    }
    for (const h of holdings.filter((h) => h.type === type).slice(0, p.breadth)) {
      const target = s.holdings.find(
        (t) =>
          t.type === type &&
          t.provinceId === h.provinceId &&
          !t.destroyed &&
          !allied(s, actor, t.realmId) &&
          (hostile(t.realmId) || diplomaticReaction(s, actor, t.realmId) < 40),
      );
      if (target) {
        const q = order(
          { kind: 'contest', attackingHoldingId: h.id, targetHoldingId: target.id, bid: investment },
          reserve,
        );
        if (q) return q;
      }
    }
  }
  return surplus ? null : developProvince();
}
