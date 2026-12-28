import type { Campaign, Command, Scenario } from './schema';
import { findById, frozenLookup } from './immutable-data';
type RoadState = Pick<Campaign, 'provinces' | 'roads'> & {
  treaties: ReadonlyArray<Pick<Campaign['treaties'][number], 'a' | 'b' | 'kind'>>;
};

export function routeLimit(level: number) {
  return Math.min(3, Math.ceil(level / 3));
}
export function roadEdges(state: RoadState, scenario: Scenario, from: string): string[] {
  return [
    ...new Set([
      ...(findById(scenario.provinces, from)?.movement ?? [])
        .filter((e) => e.code === 8 || e.code === 9)
        .map((e) => e.to),
      ...(state.roads ?? []).filter((e) => e.from === from).map((e) => e.to),
    ]),
  ].sort();
}
export function friendlyPassage(state: RoadState, realmId: string, provinceId: string) {
  const p = state.provinces.find((p) => p.id === provinceId);
  if (!p || (p.occupiedBy && p.occupiedBy !== p.owner) || p.contested || p.militaryContested)
    return false;
  return (
    p.owner === realmId ||
    state.treaties.some(
      (t) =>
        ['alliance', 'pact', 'vassal'].includes(t.kind) &&
        ((t.a === realmId && t.b === p.owner) || (t.b === realmId && t.a === p.owner)),
    )
  );
}
/** Native directed road codes 8/9; no inferred river or straight-line links. */
export function tradePath(
  state: RoadState,
  scenario: Scenario,
  realmId: string,
  from: string,
  to: string,
): string[] | null {
  // The original follower checks each destination's sovereign; the guild can begin abroad.
  const queue = [[from]],
    seen = new Set([from]);
  for (let i = 0; i < queue.length; i++) {
    const path = queue[i]!;
    for (const id of roadEdges(state, scenario, path.at(-1)!)) {
      if (seen.has(id) || !friendlyPassage(state, realmId, id)) continue;
      const next = [...path, id];
      if (id === to) return next;
      seen.add(id);
      queue.push(next);
    }
  }
  return null;
}
export function tradeIncome(state: Campaign, from: string, to: string) {
  return Math.floor(
    ((state.provinces.find((p) => p.id === from)?.level ?? 0) +
      (state.provinces.find((p) => p.id === to)?.level ?? 0)) /
      2,
  );
}
function originGuild(state: Campaign, route: Campaign['tradeRoutes'][number], index?: TradeIndex) {
  const guild =
    route.guildId && index
      ? index.holdings.get(route.guildId)
      : state.holdings.find((h) =>
          route.guildId
            ? h.id === route.guildId
            : h.provinceId === route.from &&
              h.realmId === route.realmId &&
              h.type === 'guild' &&
              !h.destroyed,
        );
  return guild && !guild.destroyed && guild.type === 'guild' ? guild : undefined;
}

// Only existence is queried during refresh/planning. Public tradePath still
// returns the exact sorted, directed path. Only frozen scenario links survive
// this synchronous pass. A new road or a changed treaty is visible next time.
function originalRoads(provinces: Scenario['provinces']) {
  const edges = new Map<string, string[]>();
  for (const p of provinces)
    if (!edges.has(p.id))
      edges.set(
        p.id,
        (p.movement ?? []).filter((e) => e.code === 8 || e.code === 9).map((e) => e.to),
      );
  return edges;
}
type TradeIndex = ReturnType<typeof tradeIndex>;
function tradeIndex(state: Campaign, scenario: Scenario) {
  const fixed =
    frozenLookup(scenario.provinces, originalRoads) ?? originalRoads(scenario.provinces);
  const roads = new Map<string, string[]>();
  for (const r of state.roads ?? []) {
    if (!roads.has(r.from)) roads.set(r.from, [...(fixed.get(r.from) ?? [])]);
    roads.get(r.from)!.push(r.to);
  }
  const holdings = new Map(state.holdings.map((h) => [h.id, h]));
  const provinces = new Map(state.provinces.map((p) => [p.id, p]));
  const allies = new Map<string, Set<string>>();
  function grant(a: string, b: string) {
    if (!allies.has(a)) allies.set(a, new Set());
    allies.get(a)!.add(b);
  }
  for (const t of state.treaties)
    if (t.kind === 'alliance' || t.kind === 'pact' || t.kind === 'vassal') {
      grant(t.a, t.b);
      grant(t.b, t.a);
    }
  const passage = (realm: string, id: string) => {
    const p = provinces.get(id);
    return (
      p &&
      (!p.occupiedBy || p.occupiedBy === p.owner) &&
      !p.contested &&
      !p.militaryContested &&
      (p.owner === realm || allies.get(realm)?.has(p.owner))
    );
  };
  const reachable = (realm: string, from: string, to: string) => {
    const seen = new Set([from]);
    for (const id of seen)
      for (const dest of roads.get(id) ?? fixed.get(id) ?? []) {
        if (seen.has(dest) || !passage(realm, dest)) continue;
        if (dest === to) return true;
        seen.add(dest);
      }
    return false;
  };
  // Keep the actual route objects: refresh updates status in route order.
  const incident = new Map<string, Campaign['tradeRoutes']>();
  for (const t of state.tradeRoutes)
    for (const id of new Set([t.from, t.to])) {
      if (!incident.has(id)) incident.set(id, []);
      incident.get(id)!.push(t);
    }
  return { holdings, provinces, passage, reachable, incident };
}

export function inspectTradeRoute(
  state: Campaign,
  scenario: Scenario,
  route: Campaign['tradeRoutes'][number],
) {
  return inspect(state, scenario, route);
}
function inspect(
  state: Campaign,
  scenario: Scenario,
  route: Campaign['tradeRoutes'][number],
  index?: TradeIndex,
) {
  if (route.status === 'terminated' || route.status === 'destroyed')
    return {
      status: route.status,
      reason: route.reason ?? route.status,
      income: 0,
      realmId: route.realmId,
    };
  const guild = originGuild(state, route, index);
  if (!guild)
    return {
      status: 'destroyed' as const,
      reason: 'Origin guild destroyed',
      income: 0,
      realmId: route.realmId,
    };
  const owner = guild.realmId;
  const endpoints = index
    ? [index.provinces.get(route.from), index.provinces.get(route.to)].filter(
        (p) => p !== undefined,
      )
    : state.provinces.filter((p) => p.id === route.from || p.id === route.to);
  let reason = '';
  if (guild.contested) reason = 'Origin guild contested';
  else if (
    endpoints.some(
      (p) => (p.occupiedBy && p.occupiedBy !== p.owner) || p.contested || p.militaryContested,
    )
  )
    reason = 'Endpoint occupied or contested';
  else if (
    !(index
      ? index.reachable(owner, route.from, route.to)
      : tradePath(state, scenario, owner, route.from, route.to))
  )
    reason = 'Road passage unavailable (ownership, alliance or occupation)';
  else if (endpoints.some((p) => p.level === 0)) reason = 'Endpoint has no route capacity';
  else if (
    endpoints.some(
      (p) =>
        (index ? (index.incident.get(p.id) ?? []) : state.tradeRoutes)
          .filter(
            (t) =>
              (t.from === p.id || t.to === p.id) &&
              !['terminated', 'destroyed'].includes(t.status ?? '') &&
              (index && t.guildId
                ? index.holdings.has(t.guildId) && !index.holdings.get(t.guildId)!.destroyed
                : state.holdings.some(
                    (h) =>
                      (t.guildId
                        ? h.id === t.guildId
                        : h.provinceId === t.from &&
                          h.realmId === t.realmId &&
                          h.type === 'guild') && !h.destroyed,
                  )),
          )
          .sort((a, b) => a.id.localeCompare(b.id))
          .findIndex((t) => t.id === route.id) >= routeLimit(p.level),
    )
  )
    reason = 'Endpoint route capacity reduced';
  return {
    status: reason ? ('inactive' as const) : ('active' as const),
    reason,
    realmId: owner,
    income: reason ? 0 : tradeIncome(state, route.from, route.to),
  };
}
export function refreshTradeRoutes(state: Campaign, scenario: Scenario) {
  if (!state.tradeRoutes.length) return;
  const index = tradeIndex(state, scenario);
  for (const route of state.tradeRoutes) {
    const { income: _income, ...info } = inspect(state, scenario, route, index);
    Object.assign(route, info);
  }
}
/** A transferred guild can redirect a route even before the next refresh. */
export function realmTradeIncome(state: Campaign, scenario: Scenario, realmId: string) {
  let total = 0;
  for (const route of state.tradeRoutes) {
    if (route.status === 'destroyed' || route.status === 'terminated') continue;
    if (originGuild(state, route)?.realmId === realmId)
      total += inspectTradeRoute(state, scenario, route).income;
  }
  return total;
}
const terrainRoadCost: Record<string, number> = {
  plains: 1,
  coast: 1,
  forest: 2,
  hills: 2,
  mountains: 2,
  swamp: 3,
  'heavy-mountains': 4,
};
export function roadCost(scenario: Scenario, from: string, to: string) {
  return [from, to].reduce(
    (n, id) =>
      n + (terrainRoadCost[scenario.provinces.find((p) => p.id === id)?.terrain ?? ''] ?? 0),
    0,
  );
}
// Both active and suspended contracts consume capacity. Passage, income and
// endpoint limits can suspend a contract but never decide whether it still exists.
function existingRoutes(state: Campaign) {
  return state.tradeRoutes.filter(
    (t) => t.status !== 'terminated' && t.status !== 'destroyed' && originGuild(state, t),
  );
}

/** One read-only planner pass. Keep the same destination order and legality checks
 * as individual commands, but inspect the existing contracts only once. */
export function firstTradeDestination(
  state: Campaign,
  scenario: Scenario,
  actor: string,
  guildId: string,
  owners: ReadonlySet<string>,
) {
  return tradePlanner(state, scenario, actor, owners)(guildId);
}
export function tradePlanner(
  state: Campaign,
  scenario: Scenario,
  actor: string,
  owners: ReadonlySet<string>,
) {
  const index = tradeIndex(state, scenario);
  const routes = state.tradeRoutes.filter(
    (t) => t.status !== 'terminated' && t.status !== 'destroyed' && originGuild(state, t, index),
  );
  return (guildId: string) =>
    scenario.provinces.find(
      (p) =>
        owners.has(index.provinces.get(p.id)!.owner) &&
        !checkTrade(
          state,
          scenario,
          actor,
          { type: 'CreateTradeRoute', guildId, destination: p.id },
          routes,
          index,
        ),
    );
}

export function tradeProblem(
  state: Campaign,
  scenario: Scenario,
  actor: string,
  cmd: Command,
): string | null {
  return checkTrade(state, scenario, actor, cmd);
}
function checkTrade(
  state: Campaign,
  scenario: Scenario,
  actor: string,
  cmd: Command,
  existing?: Campaign['tradeRoutes'],
  index?: TradeIndex,
): string | null {
  if (cmd.type === 'CreateTradeRoute') {
    const h = index
      ? index.holdings.get(cmd.guildId)
      : state.holdings.find((h) => h.id === cmd.guildId);
    const a =
        index && h
          ? index.provinces.get(h.provinceId)
          : state.provinces.find((p) => p.id === h?.provinceId),
      b = index
        ? index.provinces.get(cmd.destination)
        : state.provinces.find((p) => p.id === cmd.destination);
    if (!h || h.type !== 'guild' || h.realmId !== actor || h.destroyed || h.contested || !a || !b)
      return 'Select your own surviving, uncontested guild (level zero is sufficient).';
    if (a.id === b.id) return 'Choose two different provinces.';
    if (findById(scenario.provinces, a.id)?.terrain === findById(scenario.provinces, b.id)?.terrain)
      return 'Land trade requires different terrain at the endpoints.';
    if (
      [a, b].some(
        (p) => (p.occupiedBy && p.occupiedBy !== p.owner) || p.contested || p.militaryContested,
      )
    )
      return 'Trade endpoints must be free of occupation and contest.';
    if (!(index ? index.passage(actor, b.id) : friendlyPassage(state, actor, b.id)))
      return 'The destination sovereign must be your domain or an ally for road passage.';
    const routes = existing ?? existingRoutes(state);
    if (
      routes.some(
        (t) =>
          t.realmId === actor &&
          ((t.from === a.id && t.to === b.id) || (t.from === b.id && t.to === a.id)),
      )
    )
      return 'Your domain already has a route between these provinces.';
    if (
      [a, b].some(
        (p) => routes.filter((t) => t.from === p.id || t.to === p.id).length >= routeLimit(p.level),
      )
    )
      return 'Endpoint route limit reached: levels 1–3: one; 4–6: two; 7+: three.';
    if (
      !(index ? index.reachable(actor, a.id, b.id) : tradePath(state, scenario, actor, a.id, b.id))
    )
      return 'No continuous road through your own or allied destination provinces. River links alone are not roads.';
  }
  if (cmd.type === 'EndTradeRoute') {
    const route = state.tradeRoutes.find((t) => t.id === cmd.routeId);
    if (
      !route ||
      inspectTradeRoute(state, scenario, route).realmId !== actor ||
      ['terminated', 'destroyed'].includes(route.status ?? '')
    )
      return 'Only the route owner can end an existing route.';
  }
  if (cmd.type === 'BuildRoad') {
    return roadProblem(state, scenario, actor, cmd.from, cmd.to);
  }
  return null;
}
/** Shared construction legality; balances and rules-profile dispatch stay with each executor. */
export function roadProblem(
  state: RoadState,
  scenario: Scenario,
  actor: string,
  from: string,
  to: string,
): string | null {
  const a = state.provinces.find((p) => p.id === from),
    b = state.provinces.find((p) => p.id === to);
  if (
    !a ||
    !b ||
    a.owner !== actor ||
    !friendlyPassage(state, actor, a.id) ||
    !friendlyPassage(state, actor, b.id)
  )
    return 'Road building requires your start province and your own or allied destination, with uncontested control.';
  if (!scenario.provinces.find((p) => p.id === a.id)?.adjacent.includes(b.id))
    return 'Road endpoints must be adjacent.';
  if (roadEdges(state, scenario, a.id).includes(b.id))
    return 'A road already connects these provinces.';
  if (
    [a, b].every(
      (p) => scenario.provinces.find((d) => d.id === p.id)?.terrain === 'heavy-mountains',
    )
  )
    return 'Roads cannot join two high-mountain provinces.';
  return null;
}
