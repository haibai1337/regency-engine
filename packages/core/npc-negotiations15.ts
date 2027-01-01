/** 1.5 only. These are reservation prices, never changes to a quote or a roll. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import type { CharacterOverlays35 } from './character-sheets';
import type { CourtRequest15, DevelopmentQuote15 } from './court-actions-state15';
import type { DiplomaticAsset15, DiplomaticOrder15 } from './diplomacy-state15';
import type { Strategy15 } from './npc-strategy15';
import { findById } from './immutable-data';
import { goldFromGB, goldFromLegacyGB, goldUnits, regencyPoints } from './quantities';
import { allied, mayInvade } from './warfare';
import { activeHostilities15 } from './war-activity15';
import { relation, relationsFor } from './selectors';
import { diplomaticReaction, diplomacyFactors, diplomacyRollThreshold, gorgonDiplomacyBlocked15, vassalageProblem } from './diplomacy';
import { diplomaticAssetProblem15 } from './diplomacy15';
import { conquestPremium15, empireScore15, empireTarget15 } from './campaign-outcomes15';
import { npcPayrollExempt } from './economy';
import { militaryUpkeepGB15, completedMonster15 } from './monster-units15';
import { npcOperatingForecast15 } from './economy15';
import { regencyResources15 } from './regency15';
import { compareIds } from './order';

type Assets = NonNullable<NonNullable<DevelopmentQuote15['diplomatic']>['assets']>;
type Quote = (order: DiplomaticOrder15, reserve: bigint, envoy?: string) => CourtRequest15 | null;
type Treaty = State['treaties'][number];
const gb = (n: number) => goldFromGB(BigInt(n));
const military = (kind?: string) => kind === 'alliance' || kind === 'vassal';
const credit = (t: Treaty | undefined, partner: string) =>
  t?.vassal === partner && t.kind === 'vassal' ? 3 : military(t?.kind) ? 2 : t?.kind === 'pact' ? 1 : 0;

/** No asset veto for ordinary treaties. An unfavourable deal remains subject
 * to the existing paid opposition policy and its seeded roll. */
export function treatyResponse15(
  s: State, sc: Scenario, actor: string, other: string,
  kind: Exclude<DiplomaticOrder15['treaty'], 'unchanged'>, p: Strategy15['p'], warm: boolean,
) {
  const ours = relationsFor(s.treaties, actor), theirs = relationsFor(s.treaties, other);
  const t = ours.get(other);
  if (kind === 'peace') {
    if (t?.kind !== 'war') return !military(t?.kind) && warm;
    if (activeHostilities15(s)(actor, other)) return false;
    const plan = s.courtActions15!.state.campaigns?.find(m => m.realmId === actor);
    return !(plan?.goal === 'invade' && plan.rival === other && plan.until >= s.turn) &&
      (s.turn - t.since >= 4 || p.caution >= p.aggression || findById(s.realms, actor)!.treasury < gb(4));
  }
  if (t?.kind === 'war' || t?.brokenBy || (t?.a === actor ? t.grievanceA : t?.grievanceB)) return false;
  const own = s.provinces.filter(x => x.owner === actor);
  const titles = s.provinces.filter(x => x.owner === other).length;
  const theirsGain = own.length * ((kind === 'vassal' ? 3 : kind === 'alliance' ? 2 : 1) - credit(t, actor));
  const ourGain = titles * ((kind === 'pact' ? 1 : 2) - credit(t, other));
  const target = empireTarget15(s.difficulty);
  if (ourGain < 0 || (theirsGain > 0 && empireScore15(s, sc, other).total + theirsGain >= target))
    return false;
  const common = [...ours].some(([id, r]) => r.kind === 'war' && theirs.get(id)?.kind === 'war');
  const local = own.some(x => findById(sc.provinces, x.id)?.adjacent.some(id =>
    findById(s.provinces, id)?.owner === other));
  if (kind === 'pact') return warm || local || common;
  if (dividedAllies15(s, actor, other)) return false;
  if (kind === 'vassal') return warm && common && local && titles > own.length * 2 &&
    p.ambition < 6 && p.caution > p.aggression;
  return common || (warm && local) || (ourGain > 0 && empireScore15(s, sc, actor).total + ourGain >= target);
}

/** Rank unresolved fronts before trying a real, funded Court order. */
export function peace15(
  s: State, sc: Scenario, plan: Strategy15, funds: bigint, reserve: bigint, available: bigint,
  court: number, deficit: boolean, quote: Quote,
) {
  const { p, forces, objective, goal, memory: { realmId: actor } } = plan;
  if (available < 1n || !plan.wars.length) return null;
  const ties = relationsFor(s.treaties, actor);
  const power = forces.get(actor) ?? 0;
  const urgent = plan.recovering || p.displaced || funds < reserve + gb(2);
  const envoys = [p.ruler.id, ...(s.characters ?? []).flatMap(c =>
    c.realmId === actor && c.role === 'lieutenant' && c.regentId && c.regentId !== p.ruler.id
      ? [c.regentId] : [])];
  const offers = [];
  for (const id of plan.wars) {
    if (gorgonDiplomacyBlocked15(s, actor, id)) continue;
    const t = ties.get(id);
    if (t?.kind !== 'war' || (t.lastProposalTurn ?? -10) >= s.turn - 1 ||
        plan.fighting(actor, id) || findById(s.realms, id)?.eliminated) continue;
    const age = s.turn - t.since;
    const distant = !plan.frontOwners.has(id);
    const stronger = (forces.get(id) ?? 0) > power * 1.5;
    // Same-season declarations by a full partner are a clue, not proof of origin.
    const joint = distant && s.warDeclarations?.some(w => w.target === id && w.turn === t.since &&
      military(ties.get(w.actor)?.kind));
    const stalled = plan.prolonged.has(id) && (deficit || !power || !plan.stage ||
      (plan.largest.get(objective?.id ?? '') ?? 0) * p.margin >= power);
    const offensive = objective?.owner === id && ((goal === 'invade' && !stalled) ||
      (goal === 'prepare' && (plan.homelands.has(objective.id) || !plan.prolonged.has(id))));
    if (offensive && !urgent && !stronger) continue;
    if (!urgent && !stronger && !plan.prolonged.has(id) && !(distant && age >= (joint || deficit ? 2 : 4))) continue;
    const saved = urgent ? gb(1) : reserve;
    const priority = Math.min(age, 20) + (distant ? 18 : 0) + (joint ? 6 : 0) +
      (stronger ? 10 : 0) - (offensive ? 18 : 0);
    for (const envoy of envoys) {
      const f = diplomacyFactors(s, sc, actor, id, 'peace', envoy);
      if (f.ambassador < 10) continue;
      const reaction = f.ambassador + f.ability;
      let gift = Math.max(0, Math.ceil((f.minimum - reaction) / 2));
      if (saved + gb(gift + 1) > funds) continue;
      const threshold = () => diplomacyRollThreshold(BigInt(Math.floor((reaction + gift * 2) / 5)) + f.divination, 0n, court);
      const desired = BigInt(Math.max(0, threshold() - 2));
      const bid = envoy !== p.ruler.id ? 0n : desired < available ? desired : available - 1n;
      // An admitted deputy cannot bid RP. Spend surplus GB only for a better roll.
      const aim = Math.max(3, threshold() - Number(bid) - 5);
      while (threshold() - Number(bid) > aim) {
        const next = Math.ceil(((Math.floor((reaction + gift * 2) / 5) + 1) * 5 - reaction) / 2);
        if (saved + gb(next + 1) > funds) break;
        gift = next;
      }
      offers.push({ id, envoy, gift, bid, saved,
        rank: priority - gift / 3 - (threshold() - Number(bid)) * 2 });
    }
  }
  for (const o of offers.sort((a,b) => b.rank - a.rank || compareIds(a.id,b.id) || compareIds(a.envoy,b.envoy))) {
    const deal = quote({ kind: 'diplomacy', treaty: 'peace', targetRealmId: o.id,
      offerGold: gb(o.gift), demandGold: gb(0), bid: regencyPoints(o.bid) }, o.saved, o.envoy);
    if (deal) return deal;
  }
  return null;
}

function recentTransfer(s: State, id: string) {
  return s.courtActions15!.state.orders.some(o => o.status === 'completed' && o.results[0]?.success &&
    o.quote.seasonIndex + 12 > s.turn && o.quote.diplomatic?.assets?.some(a => a.id === id));
}

/** The seller protects the last title, actual seat, fortified positions, trade
 * endpoints and its core. A territorial exchange must improve geographic fit. */
function valuation(s: State, sc: Scenario, from: string, to: string, item: DiplomaticAsset15) {
  if (recentTransfer(s, item.id)) return null;
  if (item.kind === 'holding') {
    const h = findById(s.holdings, item.id);
    if (!h || h.realmId !== from || h.type === 'source' || !h.level ||
        findById(s.provinces, h.provinceId)?.owner !== to ||
        findById(sc.realms, from)?.domainType === 'holding' ||
        !s.provinces.some(t => t.owner === from) ||
        !s.holdings.some(x => x.realmId === from && x.id !== h.id && !x.destroyed) ||
        s.tradeRoutes.some(r => r.guildId === h.id || r.contract15?.otherGuildId === h.id)) return null;
    // At least twelve collections of the nominal income plus the local foothold.
    return { price: gb(4 + h.level * (h.type === 'law' ? 5 : 9)), upkeep: 0n, home: false };
  }
  const t = findById(s.provinces, item.id);
  if (!t || t.owner !== from || !item.includeArmies || t.fort ||
      !s.provinces.some(x => x.owner === from && x.id !== t.id) ||
      s.courtActions15!.state.courts.some(c => c.seat === t.id && c.realmId === from) ||
      findById(sc.realms, from)?.capital === t.id ||
      s.fortifications?.some(f => f.provinceId === t.id && f.level) ||
      s.characters?.some(c => c.realmId === from && c.provinceId === t.id)) return null;
  const original = findById(sc.initial.provinces, t.id)?.owner;
  const home = original === to;
  const edges = findById(sc.provinces, t.id)?.adjacent ?? [];
  const neighbours = (id: string) => edges.filter(e => findById(s.provinces, e)?.owner === id).length;
  const influence = s.holdings.some(h => h.provinceId === t.id && h.realmId === to && !h.destroyed && h.level);
  const displaced = !s.provinces.some(x => x.owner === to);
  const exposed = neighbours(from) <= 1;
  // A patron may grant a protected foothold to a displaced ally for full value.
  // Never resell a restored homeland or a buyer's consolidated border to that bidder.
  const patron = displaced && influence && allied(s, to, from) && t.level <= 4 && (exposed ||
    s.courtActions15!.state.consents.some(c => c.allowed && c.hostRealmId === from &&
      c.guestRealmId === to && c.provinceId === t.id));
  if (!home && !patron &&
      !(original !== from && exposed && neighbours(to) > neighbours(from))) return null;
  if (home && !exposed && !displaced && !influence) return null;
  const port = s.ports?.find(p => p.provinceId === t.id);
  const income = t.level * (port?.kind === 'seaport' ? 2 : port ? 1.5 : 1);
  const premium = conquestPremium15(sc, from)(t.id);
  const cost = stationedCost(s, sc, t.id, from, to);
  if (!cost) return null;
  const price = gb(36 + 14 * income + 15 * premium + (exposed ? 0 : 35)) + cost.price;
  return { price, upkeep: cost.upkeep, home };
}

function stationedCost(s: State, sc: Scenario, provinceId: string, from: string, to: string) {
  let price = 0n;
  let upkeep = 0n;
  const exempt = npcPayrollExempt(s, sc, to);
  for (const a of s.armies) if (a.realmId === from && a.provinceId === provinceId)
    for (const u of a.units) {
      const unit = findById(sc.units, u.type);
      if (!unit?.pc) return null;
      price += goldFromLegacyGB(unit.cost);
      if (!exempt || completedMonster15(u)) upkeep += goldFromLegacyGB(militaryUpkeepGB15(unit, u));
    }
  return { price, upkeep };
}

export function consentToExchange15(
  s: State, sc: Scenario, b: CharacterOverlays35, actor: string, other: string,
  order: DiplomaticOrder15, assets: Assets,
) {
  if (order.treaty !== 'unchanged' || order.demandTribute || order.demandGold ||
      mayInvade(s, other, actor) || mayInvade(s, actor, other)) return false;
  let price = 0n, received = 0n, future = 0n;
  // A ruler giving property unconditionally has already authorised the gift.
  // The recipient still budgets every soldier. Seller safeguards apply when
  // the NPC itself parts with property, including both legs of a swap.
  const gift = assets.length > 0 && assets.every(item => item.to === actor);
  for (const item of assets) {
    if (gift) {
      if (recentTransfer(s, item.id)) return false;
      if (item.kind === 'province' && item.includeArmies) {
        const cost = stationedCost(s, sc, item.provinceId, item.from, actor);
        if (!cost) return false;
        future += cost.upkeep;
      }
      continue;
    }
    const v = valuation(s, sc, item.from, item.to, item);
    if (!v) return false;
    if (item.from === actor) price += v.price;
    else {
      received += v.price;
      future += v.upkeep;
    }
  }
  if (price > order.offerGold + received || (!gift && !price && !received)) return false;
  if (future > 0n) {
    const row = npcOperatingForecast15(s, sc, b, actor);
    if (row.income.ordinary - row.expenses.payable < future ||
        regencyResources15(s, actor).goldAvailable < future * 4n) return false;
  }
  return allied(s, actor, other) || diplomaticReaction(s, actor, other) >= 35;
}

export function buyAssets15(
  s: State, sc: Scenario, plan: Strategy15, gold: bigint, surplus: bigint,
  reserve: bigint, bid: bigint, quote: Quote,
) {
  const { p, memory: { realmId: actor }, homelands, count } = plan;
  if (p.institution || gold < gb(9)) return null;
  const bonus = conquestPremium15(sc, actor);
  const ties = relationsFor(s.treaties, actor);
  const choices: { item: DiplomaticAsset15; owner: string; rank: number }[] = [];
  for (const t of s.provinces) {
    if (t.owner === actor || (count.get(t.owner) ?? 0) < 2) continue;
    const home = homelands.has(t.id);
    if (!home && !(p.displaced ? plan.contacts.has(t.id) : plan.neighbours.has(t.owner))) continue;
    const gain = 3 + bonus(t.id) - credit(ties.get(t.owner), t.owner);
    choices.push({ item: { kind: 'province', id: t.id, direction: 'request', includeArmies: true },
      owner: t.owner, rank: (home ? 150 : 60) + (plan.contacts.has(t.id) ? 18 : 0) - t.level +
        (plan.imperial ? gain * (plan.directShortfall ? 10 : 4) : 0) +
        (plan.close && gain >= plan.gap ? 180 : 0) });
  }
  if (!p.displaced && !plan.recovering)
    for (const h of s.holdings) {
      if (h.realmId === actor || !h.level || h.destroyed || h.type === 'source' ||
          findById(s.provinces, h.provinceId)?.owner !== actor ||
          (p.focus !== h.type && h.type !== 'law')) continue;
      choices.push({ item: { kind: 'holding', id: h.id, direction: 'request' },
        owner: h.realmId, rank: h.level + Number(h.type === p.focus) * 5 });
    }
  for (const { item, owner } of choices.sort((a,b) => b.rank - a.rank || compareIds(a.item.id, b.item.id))) {
    if (gorgonDiplomacyBlocked15(s, actor, owner)) continue;
    const r = findById(s.realms, owner), t = relation(s, actor, owner);
    if (!r || r.eliminated || r.controller === 'passive' || r.behavior ||
        t?.kind === 'war' || (t?.lastProposalTurn ?? -10) >= s.turn - 1 ||
        (!allied(s, owner, actor) && diplomaticReaction(s, owner, actor) < 35)) continue;
    const value = valuation(s, sc, owner, actor, item);
    if (!value || value.upkeep > (surplus > 0n ? surplus : 0n) ||
        diplomaticAssetProblem15(s, actor, owner, item)) continue;
    const assets = [item];
    let price = value.price;
    // Exchange two misplaced titles only if both improve their positions.
    if (item.kind === 'province' && value.home && !p.displaced)
      for (const t of s.provinces) {
        if (t.owner !== actor || findById(sc.initial.provinces, t.id)?.owner !== owner) continue;
        const offer = { kind: 'province', id: t.id, direction: 'offer', includeArmies: true } as const;
        const v = valuation(s, sc, actor, owner, offer);
        if (!v || v.price > price || diplomaticAssetProblem15(s, actor, owner, offer)) continue;
        price -= v.price;
        assets.push(offer);
        break;
      }
    if (price + gb(1) + value.upkeep * 4n > gold || (!p.displaced && price * 3n > gold)) continue;
    const request = quote({ kind: 'diplomacy', treaty: 'unchanged', targetRealmId: owner,
      offerGold: goldUnits(price), demandGold: gb(0), bid: regencyPoints(bid), assets },
      reserve + value.upkeep * 4n);
    if (request) return request;
  }
  return null;
}

/** A pact grants passage without the duty to join a declaration. */
function* divisions(s: Pick<State, 'treaties'>, a: string, b: string) {
  const left = relationsFor(s.treaties, a), right = relationsFor(s.treaties, b);
  for (const [id, t] of left) {
    const other = right.get(id);
    if (!other) continue;
    if (t.kind === 'war' && military(other.kind)) yield { enemy: a, id, war: t, ally: other };
    if (other.kind === 'war' && military(t.kind)) yield { enemy: b, id, war: other, ally: t };
  }
}
export function dividedAllies15(s: Pick<State, 'treaties'>, a: string, b: string) {
  return !divisions(s, a, b).next().done;
}

/** Renunciation is a free Court action, but costs trust, passage and points.
 * Keep oaths, host courts, troop corridors and tribute. Never chain breaks. */
function dependsOnTreaty15(s: State, actor: string, id: string) {
  return s.tributes?.some(x => (x.payer === id && x.recipient === actor) ||
      (x.payer === actor && x.recipient === id)) ||
    s.courtActions15!.state.consents.some(c => c.allowed &&
      ((c.hostRealmId === id && c.guestRealmId === actor) || (c.hostRealmId === actor && c.guestRealmId === id))) ||
    s.armies.some(a => (a.realmId === actor || a.realmId === id) &&
      findById(s.provinces, a.provinceId)?.owner === (a.realmId === actor ? id : actor));
}

/** Once, before the chosen regent finishes their first slot, reconsider one inherited guarantee. */
export function inheritedAllianceToRenounce15(s: State, plan: Strategy15) {
  const { p, memory: { realmId: actor }, wars } = plan;
  const d = p.accession;
  const court = s.courtActions15!;
  if (!d?.landChoice?.allies.length || !court.state.politics || plan.goal === 'defend' ||
      s.turn > d.season + 1 || court.state.campaigns?.some(m => m.realmId === actor && m.ruler === p.ruler.id) ||
      court.events.some(e => e.seasonIndex >= d.season && e.request.kind === 'renounce-agreement' &&
        e.request.authorization.realmId === actor && e.request.authorization.characterId === p.ruler.id)) return;
  return d.landChoice.allies.find(id => {
    const t = relation<Treaty>(s, actor, id);
    return t?.kind === 'alliance' && !t.brokenBy && t.since <= d.season && p.affinity(id) < 0 &&
      !wars.some(w => relation(s, id, w)?.kind === 'war') && !dependsOnTreaty15(s, actor, id);
  });
}

export function renunciation15(s: State, plan: Strategy15) {
  const { p, memory: { realmId: actor }, forces, count, wars, neighbours } = plan;
  if (!s.courtActions15!.state.politics || p.loyalty > 5 || p.institution || p.displaced ||
      plan.recovering || plan.goal === 'defend' || plan.close ||
      s.courtActions15!.events.some(e => e.seasonIndex === s.turn &&
        e.request.kind === 'renounce-agreement' && e.request.authorization.realmId === actor)) return;
  const ties = relationsFor(s.treaties, actor);
  for (const [id, t] of ties) {
    if ((t.kind !== 'pact' && t.kind !== 'alliance') || t.since + 2 * p.horizon >= s.turn ||
        t.brokenBy || dependsOnTreaty15(s, actor, id)) continue;
    if (t.kind === 'pact') {
      if (!wars.length && neighbours.has(id) && p.loyalty <= 3 && p.aggression >= 6 &&
          (t.a === actor ? t.grievanceA : t.grievanceB) && diplomaticReaction(s, actor, id) < 30 &&
          (forces.get(actor) ?? 0) > (forces.get(id) ?? 0) * 1.5) return id;
      continue;
    }
    if (neighbours.has(id) || wars.some(w => relation(s, id, w)?.kind === 'war')) continue;
    const loss = 2 * (count.get(id) ?? 0);
    // Drop a remote, redundant guarantee only if it conflicts with a more
    // important regional commitment and its loss is small for this court.
    for (const clash of divisions(s, actor, id))
      if (clash.enemy === id && (plan.borderPower.has(clash.id) || clash.ally.kind === 'vassal') &&
          plan.fighting(id, clash.id) && loss < (count.get(clash.id) ?? 0) &&
          loss + p.loyalty < p.ambition + p.aggression) return id;
  }
}

/** Score the change on both sides. A full military guarantee must buy
 * protection, a useful front or a credible route to the throne. */
export function alliances15(
  s: State, sc: Scenario, plan: Strategy15, gold: bigint, reserve: bigint, available: bigint, quote: Quote,
  priorityOnly = false,
) {
  const { p, count, forces, score, gap, wars, threat, imperial, close, memory: { realmId: actor } } = plan;
  if (p.institution || available < 1n || gold < gb(2)) return null;
  const endangered = plan.recovering || p.displaced || plan.goal === 'defend';
  if (!endangered && !wars.length && !imperial && !threat && !p.diplomacy && s.domainTurn!.round !== 2)
    return null;
  const strength = forces.get(actor) ?? 0;
  const target = empireTarget15(s.difficulty);
  const ties = relationsFor(s.treaties, actor);
  const guarantees = [...ties].filter(([,t]) => military(t.kind));
  const localAllies = guarantees.filter(([id]) => plan.borderPower.has(id) && forces.has(id));
  const danger = wars.filter(w => plan.frontOwners.has(w) || plan.fighting(actor,w));
  if (threat && !danger.includes(threat)) danger.push(threat);
  const covered = new Set(danger.filter(w => localAllies.some(([id]) => relation(s,id,w)?.kind === 'war')));
  const prospects = [];
  for (const [id, titles] of count) {
    if (gorgonDiplomacyBlocked15(s, actor, id)) continue;
    const realm = findById(s.realms, id), t = ties.get(id);
    if (id === actor || !realm || realm.behavior || realm.eliminated || realm.controller === 'passive' ||
        t?.kind === 'war' || t?.kind === 'vassal' || t?.brokenBy ||
        (t?.lastProposalTurn ?? -10) >= s.turn - 1 ||
        (id === plan.objective?.owner && plan.goal === 'prepare')) continue;
    const previous = credit(t, id);
    if (priorityOnly && !previous && !close) continue;
    const local = plan.borderPower.has(id);
    const regional = local || plan.neighbours.has(id);
    const partner = relationsFor(s.treaties, id);
    const common = danger.find(w => partner.get(w)?.kind === 'war' && !covered.has(w)) ??
      danger.find(w => partner.get(w)?.kind === 'war');
    const power = forces.get(id) ?? 0;
    const help = power > 0 && (local || (!!common && (plan.fighting(id, common) ||
      s.courtActions15!.state.campaigns?.find(c => c.realmId === id)?.neighbours.some(x => x.realmId === common))));
    const host = p.displaced && s.courtActions15!.state.consents.some(c =>
      c.allowed && c.hostRealmId === id && c.guestRealmId === actor);
    const reaction = diplomaticReaction(s, actor, id) + p.affinity(id);
    const grievance = t && (t.a === actor ? t.grievanceA : t.grievanceB);
    const rival = plan.historicalRival(id);
    if ((!regional && !common && !host && !previous && !close) ||
        ((grievance || rival) && !common && !endangered) ||
        (reaction < (common || endangered ? 25 : 42) && !previous)) continue;
    if (['rhuobhe','spider','raiders'].includes(p.style) && !common && !endangered && reaction < 75) continue;
    const stronger = strength > power * 1.45 && plan.memory.provinces >= titles;
    const oath = imperial && stronger && (p.ambition >= 5 || close) && !endangered &&
      (previous === 2 || (previous === 1 && (close || plan.directShortfall || local)) ||
        (p.style === 'gorgon' && local)) && (t?.since ?? 0) + 2 < s.turn &&
      !vassalageProblem(s, sc, actor, id);
    if (previous === 2 && !oath) continue;
    const protect = help && (endangered || !!threat) && power > strength;
    const useful = protect || host || (common && help) || (local && power && reaction >= 60);
    const exposure = [...partner].filter(([enemy, treaty]) =>
      treaty.kind === 'war' && ties.get(enemy)?.kind !== 'war').length;
    const divisionsHere = previous === 2 ? [] : [...divisions(s, actor, id)];
    const offers: ('alliance' | 'pact' | 'vassal')[] = [];
    if (oath) offers.push('vassal');
    if (previous < 2 && (useful || close)) offers.push('alliance');
    if (!previous && (regional || common || host || close)) offers.push('pact');
    let theirScore: number | undefined;
    for (const treaty of offers) {
      const full = treaty !== 'pact', subject = treaty === 'vassal';
      const gain = titles * ((subject ? 3 : full ? 2 : 1) - previous);
      const partnerGain = plan.memory.provinces * ((full ? 2 : 1) - previous);
      const decisive = gap > 0 && gain >= gap;
      if (priorityOnly && !subject && !decisive) continue;
      if (p.style === 'gorgon' && !subject && !common && reaction < 65) continue;
      if (full && !subject && !useful && !(decisive && previous === 1)) continue;
      if (full && divisionsHere.length) {
        // A mature passage treaty can close the gap despite dormant third-party
        // wars. Never cross an oath, live battle, occupation or local defence.
        if (!decisive || previous !== 1 || endangered || s.turn - t!.since < p.horizon ||
            divisionsHere.some(c => c.ally.kind === 'vassal' || plan.fighting(c.enemy, c.id) ||
              s.turn - c.war.since < 3 || plan.borderPower.has(c.id))) continue;
      }
      const f = diplomacyFactors(s, sc, actor, id, treaty, p.ruler.id);
      if (f.ambassador < 10) continue;
      const price = Math.max(0, Math.ceil((f.minimum - f.ambassador - f.ability) / 2));
      if (gb(price + 1) > gold || price > 8 + gain * (imperial ? 9 : 5) +
          (common || endangered ? 32 : 0) + (subject ? 25 : 0) + (decisive ? 40 : 0)) continue;
      theirScore ??= empireScore15(s, sc, id).total;
      if (partnerGain > 0 && theirScore < target && theirScore + partnerGain >= target) continue;
      const competition = theirScore >= Math.max(score.total, target * 0.65) ? 3 : 0.4;
      const redundancy = (local ? localAllies.length : guarantees.length) *
        (common && !covered.has(common) ? 0.5 : 3);
      const risk = partnerGain * competition + (rival || grievance ? 22 : 0) +
        (full && previous < 2 ? redundancy + exposure * (help ? 3 : 6) + divisionsHere.length * 12 : 0);
      const security = (common ? help ? covered.has(common) ? 12 : 36 : 5 : 0) +
        (local ? 10 : 0) + (host ? 60 : 0) + (protect ? Math.min(42, power / 8) : 0);
      const reliable = (reaction - 50) / 5 + (realm.treasury < gb(4) ? -12 : realm.treasury >= gb(25) ? 4 : 0);
      const ambition = imperial ? close ? 6 : plan.directShortfall && !subject ? 1 : 3 : 1;
      const interest = gain * ambition + (decisive ? 200 : 0) + security + reliable +
        (subject ? p.ambition * 3 + (plan.directShortfall ? titles * 4 : 0) : 0) -
        risk - price * (imperial ? 0.45 : 0.85);
      if (interest <= 0) continue;
      const needed = BigInt(Math.max(0, 23 - Math.floor((f.ambassador + f.ability + price * 2) / 5)));
      const bid = needed < available ? needed : available - 1n;
      prospects.push({ id, treaty, price, bid, interest });
    }
  }
  for (const c of prospects.sort((a,b) => b.interest - a.interest || compareIds(a.id,b.id)).slice(0,p.breadth)) {
    const deal = quote({ kind: 'diplomacy', treaty: c.treaty, targetRealmId: c.id,
      offerGold: gb(c.price), demandGold: gb(0), bid: regencyPoints(c.bid) }, reserve);
    if (deal) return deal;
  }
  return null;
}
