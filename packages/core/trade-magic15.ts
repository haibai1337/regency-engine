/** Increment6 eligibility and effects. Executed only by the existing Court order journal. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import { stackSize, STACK_CAPACITY, syncStackCharacters } from './army-stacks';
import { allied, defendsAlly15, fieldOpponents15, mayEnter, mayInvade, marchDefenders, refreshOccupations } from './warfare';
import {
  arriveMilitary15,
  originalProvinceDistance15,
  placeNewUnits15,
} from './military-ordering15';
import { strategicGrievance15 } from './strategic-actions15';
import { spotted15 } from './spotting15';
import { transportItemSupport15 } from './strategic-items15';
import { holdingContact15, activeHoldingLevel15 } from './holding-status15';
import type {
  DevelopmentOrder15,
  DevelopmentQuote15,
  CourtRequest15,
} from './court-actions-state15';
import type { TradeMagicQuote15, CommerceProjection15 } from './trade-magic-state15';
import type { RegencyAuthorization15 } from './regency-state15';
import {
  characterActor35,
  character35,
  characterSpellAccess35,
  casting35,
  sourceHandler35,
} from './character-sheets';
import type { CharacterOverlays35 } from './character-sheets';
import {
  economicHoldingGroups15,
  virtualGuildRevenue15,
  tradeEndpointQuote15,
  economicAccountKind15,
} from './economy15';
import { friendlyPassage, roadEdges, tradePath } from './trade';
import { legalProvincePath15 } from './ley-lines';
import { compareIds } from './order';
import { rulingRegent } from './regents';
import { fortLevel } from './domains';
import { recordIntelligence15 } from './intelligence15';
import { goldFromGB, goldUnits, regencyPoints as rp, type GoldUnits } from './quantities';

export type TradeMagicOrder15 = Extract<
  DevelopmentOrder15,
  { kind: 'trade-route' | 'forge-ley' | 'cast-realm' }
>;
export const isTradeMagicOrder15 = (o: DevelopmentOrder15): o is TradeMagicOrder15 =>
  ['trade-route', 'forge-ley', 'cast-realm'].includes(o.kind);
export function commerceState15(s: State): CommerceProjection15 {
  const c = s.courtActions15?.state.commerce;
  if (!c) throw new Error('Explicit Increment6 enable-commerce required');
  return c;
}
export const initialCommerce15 = (): CommerceProjection15 => ({
  version: 1,
  consents: [],
  handlers: [],
  transport: [],
  collections: [],
});
function economicGroup(s: State, id: string, type: 'guild' | 'source') {
  const h = s.holdings.find((h) => h.id === id && !h.destroyed && h.type === type);
  if (!h) throw new Error(`Requires a real ${type} holding; virtual Guilds are not endpoints`);
  return economicHoldingGroups15(s.holdings).find(
    (g) => g.realmId === h.realmId && g.provinceId === h.provinceId && g.type === type,
  )!;
}
export function tradeCanonicalKey15(s: State, a: string, b: string) {
  return JSON.stringify(
    [economicGroup(s, a, 'guild').key, economicGroup(s, b, 'guild').key].sort(compareIds),
  );
}
export const guildCapacity15 = (h: bigint) => (h <= 0n ? 0 : h <= 3n ? 1 : h <= 6n ? 2 : 3);
const warded = (s: State, realm: string, id: string) =>
  s.effects.some(
    (e) =>
      e.provinceId === id && e.kind === 'warding' && e.realmId !== realm && e.expiresTurn > s.turn,
  );
const usableSource = (s: State, id: string, realm: string) =>
  s.holdings.find(
    (h) => h.id === id && h.realmId === realm && h.type === 'source' && holdingContact15(h),
  );
export function sourceAccess15(
  s: State,
  scenario: Scenario,
  realm: string,
  provinceId: string,
  minLevel: number,
) {
  if (
    !s.holdings.some(
      (h) =>
        h.realmId === realm &&
        h.provinceId === provinceId &&
        h.type === 'source' &&
        holdingContact15(h),
    )
  )
    throw new Error(
      'Own uncontested local Source endpoint required, including a legal Source0 contact',
    );
  const candidates: ReturnType<typeof sourceAccessRecord>[] = [];
  function sourceAccessRecord(h: State['holdings'][number], path: string[], leyIds: string[]) {
    return {
      holdingId: h.id,
      owner: realm,
      level: h.level,
      provinceId: h.provinceId,
      path,
      leyIds,
      distance: path.length - 1,
      surcharge: rp(BigInt(path.length - 1)),
      restrictionKey: JSON.stringify(
        path.map((id) => [
          id,
          scenario.provinces.find((p) => p.id === id)?.adjacent ?? [],
          s.effects
            .filter((e) => e.provinceId === id && e.expiresTurn > s.turn)
            .map((e) => [e.id, e.kind, e.realmId, e.expiresTurn]),
        ]),
      ),
    };
  }
  for (const start of s.holdings
    .filter(
      (h) =>
        h.realmId === realm && h.type === 'source' && holdingContact15(h) && h.level >= minLevel,
    )
    .sort((a, b) => compareIds(a.id, b.id))) {
    const queue = [{ id: start.id, path: [start.provinceId], leys: [] as string[] }],
      best = new Map<string, string>();
    while (queue.length) {
      queue.sort(
        (a, b) =>
          a.path.length - b.path.length ||
          compareIds(a.path.join('|'), b.path.join('|')) ||
          compareIds(a.id, b.id),
      );
      const item = queue.shift()!,
        local = usableSource(s, item.id, realm);
      if (!local) continue;
      if (best.has(item.id)) continue;
      best.set(item.id, item.path.join('|'));
      if (local.provinceId === provinceId) {
        candidates.push(sourceAccessRecord(start, item.path, item.leys));
        break;
      }
      for (const line of [...(s.leyLines ?? [])].sort((a, b) => compareIds(a.id, b.id))) {
        if (
          line.realmId !== realm ||
          line.fromHoldingId !== item.id ||
          ['destroyed', 'inactive'].includes(line.status ?? '')
        )
          continue;
        const to = usableSource(s, line.toHoldingId, realm);
        if (!to || line.path[0] !== local.provinceId || line.path.at(-1) !== to.provinceId)
          continue;
        if (
          line.path
            .slice(1)
            .some(
              (id, i) =>
                !scenario.provinces.find((p) => p.id === line.path[i])?.adjacent.includes(id) ||
                warded(s, realm, id),
            )
        )
          continue;
        queue.push({
          id: to.id,
          path: [...item.path, ...line.path.slice(1)],
          leys: [...item.leys, line.id],
        });
      }
    }
  }
  // The current request mandates shortest sufficient access. Prefer strongest real Source on tied paths.
  candidates.sort(
    (a, b) =>
      a.distance - b.distance ||
      b.level - a.level ||
      compareIds(a.path.join('|'), b.path.join('|')) ||
      compareIds(a.holdingId, b.holdingId),
  );
  if (!candidates.length)
    throw new Error(
      'No sufficient Source on a legal directed ley path; wards, ownership and actual edges apply',
    );
  return candidates[0]!;
}
export function activeSourceHandler15(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  realmId: string,
) {
  const chosen = s.courtActions15?.state.commerce?.handlers.find((h) => h.realmId === realmId);
  const ids = chosen
    ? chosen.characterId
      ? [chosen.characterId]
      : []
    : [
        rulingRegent(scenario, realmId, s)?.id,
        ...(s.characters ?? [])
          .filter((c) => c.realmId === realmId && c.role === 'lieutenant')
          .map((c) => c.regentId),
      ].filter((id): id is string => !!id);
  return (
    [...new Set(ids)]
      .sort(compareIds)
      .find((id) => sourceHandler35(b, scenario, s, realmId, id).eligible) ?? null
  );
}
function unitTransport(s: State, scenario: Scenario, realm: string, unitId: string) {
  const army = s.armies.find((a) => a.realmId === realm && a.units.some((u) => u.id === unitId));
  const unit = army?.units.find((u) => u.id === unitId),
    profile = scenario.units.find((d) => d.id === unit?.type);
  if (!unit || !profile?.transport)
    throw new Error(
      'Existing owned unit with explicit verified transport capability required; no original ships/cargo are invented',
    );
  return { unit, army: army!, capability: profile.transport };
}
function transportFree(s: State, id: string) {
  return (
    !commerceState15(s).transport.some((r) => r.unitId === id && !r.released) &&
    !s.courtActions15!.state.orders.some(
      (o) =>
        ['reserved', 'committed'].includes(o.status) &&
        o.quote.extension?.kind === 'trade' &&
        o.quote.extension.transportUnitId === id,
    )
  );
}
export function inspectContract15(
  s: State,
  scenario: Scenario,
  route: State['tradeRoutes'][number],
) {
  return inspectEndpoints15(s, scenario, route, id => economicGroup(s, id, 'guild'));
}

/** One synchronous forecast/collection already owns the exact economic groups.
 * Index only real, surviving Guild records. Never retain this across a command,
 * even when a replay edits its holdings in place. */
export function contractReader15(
  s: State,
  scenario: Scenario,
  groups: ReturnType<typeof economicHoldingGroups15>,
) {
  const endpoints = new Map<string, (typeof groups)[number]>();
  if (s.tradeRoutes.some(r => r.contract15)) {
    for (const g of groups)
      if (g.type === 'guild') for (const h of g.records) endpoints.set(h.id, g);
    for (const h of s.holdings) if (h.destroyed) endpoints.delete(h.id);
  }
  const endpoint = (id: string) => {
    const g = endpoints.get(id);
    if (!g) throw new Error('Requires a real guild holding; virtual Guilds are not endpoints');
    return g;
  };
  return (route: State['tradeRoutes'][number]) => inspectEndpoints15(s, scenario, route, endpoint);
}
function inspectEndpoints15(
  s: State,
  scenario: Scenario,
  route: State['tradeRoutes'][number],
  endpoint: (id: string) => ReturnType<typeof economicGroup>,
) {
  const c = route.contract15;
  const no = (reason: string) => ({
    eligible: false,
    reason,
    shares: [] as { realmId: string; amount: GoldUnits }[],
  });
  if (!c) return no('Missing bilateral1.5 contract metadata');
  if (route.status === 'terminated' || route.status === 'destroyed')
    return no('Contract terminated/destroyed');
  const a = endpoint(route.guildId!),
    b = endpoint(c.otherGuildId);
  if (a.activeLevel === 0n || b.activeLevel === 0n)
    return no('Positive uncontested Guild endpoints required');
  if (a.realmId !== c.owners[0] || b.realmId !== c.owners[1])
    return no('Endpoint owner changed; current bilateral consent required');
  if (
    a.realmId !== b.realmId &&
    !c.owners.every((owner) =>
      commerceState15(s).consents.some(
        (x) => x.canonicalKey === c.canonicalKey && x.realmId === owner && x.allowed,
      ),
    )
  )
    return no('Bilateral consent revoked');
  if (
    c.path[0] !== a.provinceId ||
    c.path.at(-1) !== b.provinceId ||
    c.path
      .slice(1)
      .some(
        (id, i) =>
          !scenario.provinces.find((p) => p.id === c.path[i])?.adjacent.includes(id) ||
          !roadEdges(s, scenario, c.path[i]!).includes(id) ||
          !friendlyPassage(s, c.payer, id) ||
          warded(s, c.payer, id),
      )
  )
    return no('Actual directed road, passage or ward restriction failed');
  if (
    [a, b].some((g) => {
      const p = s.provinces.find((p) => p.id === g.provinceId);
      return !p || (p.occupiedBy && p.occupiedBy !== p.owner) || p.contested || p.militaryContested;
    })
  )
    return no('Endpoint occupied or contested');
  for (const g of [a, b]) {
    const using = s.tradeRoutes
      .filter(
        (r) =>
          r.contract15 &&
          !['terminated', 'destroyed'].includes(r.status ?? '') &&
          [r.guildId, r.contract15.otherGuildId].some((id) => {
            try {
              return endpoint(id!).key === g.key;
            } catch {
              return false;
            }
          }),
      )
      .sort((a, b) => compareIds(a.id, b.id));
    if (using.findIndex((r) => r.id === route.id) >= guildCapacity15(g.activeLevel))
      return no('Aggregated endpoint capacity reduced');
  }
  if (c.transportUnitId) {
    try {
      const t = unitTransport(s, scenario, c.payer, c.transportUnitId);
      if (!t.capability.tradeCapable) return no('Transport capability lost');
    } catch {
      return no('Transport unit lost or no longer authorized');
    }
    if (
      !commerceState15(s).transport.some(
        (r) => r.unitId === c.transportUnitId && r.orderId === c.orderId && !r.released,
      )
    )
      return no('Exclusive transport reservation unavailable');
  }
  return {
    eligible: true,
    reason: 'valid-bilateral-road-contract',
    shares: [
      { realmId: a.realmId, amount: tradeEndpointQuote15(a).seasonalShare },
      { realmId: b.realmId, amount: tradeEndpointQuote15(b).seasonalShare },
    ],
  };
}
/** CD RULES.TXT §016 Summoning bands over ACTNMENU.CPP MonsterUnits {G_INF, G_CAV, N_INF, C_SKL}:
 * Goblin Skirmishers, Goblin Wolf-riders, Gnoll Infantry, Skeletons (recovered native profiles). */
export const SUMMONING_TYPES15 = [
  { type: 'pc-unit-20', minimumLevel: 1 },
  { type: 'pc-unit-22', minimumLevel: 4 },
  { type: 'pc-unit-23', minimumLevel: 7 },
  { type: 'pc-unit-26', minimumLevel: 10 },
] as const;
/** Version baseline 1.0.0.4 (cumulative patches): 1.0.0.2 item 16 and ACTNMENU.CPP:7840-7866
 * ("patch 1") raise one Skeleton per wizard level over 6. Version-1 orders keep the retail CD
 * §016 single Skeleton so previously priced or resolved casts replay unchanged. */
export const legionSkeletons15 = (casterLevel: number, unitCountVersion?: 2) =>
  casterLevel < 7 ? 0 : unitCountVersion === 2 ? casterLevel - 6 : 1;
/** Native transport cost per unit: 4 RP own, doubled unwilling, Corgandal's Staff 1 RP. */
export const transportUnitRP15 = (unwilling: boolean, staff: boolean) =>
  staff ? 1n : unwilling ? 8n : 4n;
const unsupported: Record<string, string> = {
  'investiture-ritual':
    'Use supported occupation/title-specific investiture; no generic bypass is authorized.',
};
export function realmSpellSupport15(scenario: Scenario, id: string) {
  const spell = scenario.spells.find((x) => x.id === id);
  const supported = [
    'demagogue',
    'alchemy',
    'death-plague',
    'dispel-realm-magic',
    'mass-destruction',
    'raze',
    'stronghold',
    'warding',
    'bless-army',
    'divine-dispel',
    'bless-land',
    'blight',
    'honest-dealing',
    'scry',
    'legion-of-the-dead',
    'summoning',
    'transport',
  ];
  // Legacy catalogue flags predate these 1.5 executors; the support list is authoritative.
  const executors = ['scry', 'legion-of-the-dead', 'summoning', 'transport'];
  const reason =
    unsupported[id] ??
    (spell?.implemented === false && !executors.includes(id) ? spell.unavailableReason : undefined) ??
    (!supported.includes(id)
      ? 'No complete approved1.5 execution adapter exists for this definition.'
      : undefined);
  return {
    implemented: !!spell && !reason,
    reason:
      reason ??
      (!spell
        ? 'No supported realm definition; adventure spells retain their separate scope.'
        : null),
  };
}
export function quoteTradeMagic15(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  a: RegencyAuthorization15,
  o: TradeMagicOrder15,
): Pick<DevelopmentQuote15, 'gold' | 'rp' | 'targets' | 'skill' | 'extension'> {
  commerceState15(s);
  const target = (
    provinceId: string,
    holdingId: string | null,
    ht: 'guild' | 'source' | null,
    key: string | null,
    l: number,
    dc: number,
    gold: GoldUnits,
    bid: bigint,
    intrinsicBonus = 0,
  ): DevelopmentQuote15['targets'][number] => ({
    provinceId,
    holdingId,
    holdingType: ht,
    groupKey: key,
    level: l,
    dc,
    personalBonus: 0,
    intrinsicBonus,
    gold,
    bid: rp(bid),
    responders: [],
  });
  if (o.kind === 'trade-route') {
    if (o.mode === 'sea')
      throw new Error(
        'Unsupported-execution: the retained PC formation rules prohibit new sea routes; verified naval formation/transport rules are missing',
      );
    const ga = economicGroup(s, o.fromHoldingId, 'guild'),
      gb = economicGroup(s, o.toHoldingId, 'guild');
    if (ga.realmId !== a.realmId || ga.activeLevel <= 0n || gb.activeLevel <= 0n)
      throw new Error('Two positive real Guild groups with an authorized payer are required');
    if (
      ga.provinceId === gb.provinceId ||
      scenario.provinces.find((p) => p.id === ga.provinceId)!.terrain ===
        scenario.provinces.find((p) => p.id === gb.provinceId)!.terrain
    )
      throw new Error('Existing land-trade geography requires distinct provinces and terrain');
    const key = tradeCanonicalKey15(s, o.fromHoldingId, o.toHoldingId),
      state = commerceState15(s);
    const consents = state.consents.filter(
      (c) => c.canonicalKey === key && c.allowed && [ga.realmId, gb.realmId].includes(c.realmId),
    );
    if (
      ga.realmId !== gb.realmId &&
      ![ga.realmId, gb.realmId].every((id) => consents.some((c) => c.realmId === id))
    )
      throw new Error('Actual bilateral Guild-owner consent required');
    const pending = s
      .courtActions15!.state.orders.filter(
        (x) => ['reserved', 'committed'].includes(x.status) && x.quote.extension?.kind === 'trade',
      )
      .map((x) => x.quote.extension as Extract<TradeMagicQuote15, { kind: 'trade' }>);
    const contracts = s.tradeRoutes.filter(
      (r) => r.contract15 && !['terminated', 'destroyed'].includes(r.status ?? ''),
    );
    if (
      contracts.some((c) => c.contract15!.canonicalKey === key) ||
      pending.some((c) => c.canonicalKey === key)
    )
      throw new Error(
        'Canonical contract already exists; reversed routes do not duplicate capacity',
      );
    for (const g of [ga, gb]) {
      const used =
        contracts.filter((c) =>
          [c.guildId, c.contract15!.otherGuildId].some(
            (id) => economicGroup(s, id!, 'guild').key === g.key,
          ),
        ).length +
        pending.filter((c) =>
          [c.fromHoldingId, c.toHoldingId].some(
            (id) => economicGroup(s, id, 'guild').key === g.key,
          ),
        ).length;
      if (used >= guildCapacity15(g.activeLevel))
        throw new Error('Real aggregated endpoint capacity is reserved');
    }
    const path = tradePath(s, scenario, a.realmId, ga.provinceId, gb.provinceId);
    if (
      !path ||
      path.some((id) => warded(s, a.realmId, id)) ||
      path
        .slice(1)
        .some((id, i) => !scenario.provinces.find((p) => p.id === path[i])?.adjacent.includes(id))
    )
      throw new Error('Actual directed roads, bridge/passage rights or wards prevent transport');
    if (
      [ga, gb].some((g) => {
        const p = s.provinces.find((p) => p.id === g.provinceId)!;
        return (p.occupiedBy && p.occupiedBy !== p.owner) || p.contested || p.militaryContested;
      })
    )
      throw new Error('Trade endpoint occupied/contested');
    if (o.transportUnitId) {
      const t = unitTransport(s, scenario, a.realmId, o.transportUnitId);
      if (
        t.capability.kind !== 'caravan' ||
        !t.capability.tradeCapable ||
        !transportFree(s, o.transportUnitId)
      )
        throw new Error('Cargo/vessel already reserved, incompatible or incapable');
    }
    const t = target(
      ga.provinceId,
      o.fromHoldingId,
      'guild',
      ga.key,
      Number(ga.activeLevel),
      10,
      goldFromGB(1n),
      1n + o.bid,
      Number(ga.activeLevel),
    );
    return {
      gold: t.gold,
      rp: t.bid,
      targets: [t],
      skill: 'diplomacy',
      extension: {
        kind: 'trade',
        canonicalKey: key,
        fromHoldingId: o.fromHoldingId,
        toHoldingId: o.toHoldingId,
        owners: [ga.realmId, gb.realmId],
        consentIds: consents.map((c) => c.reference).sort(compareIds),
        path,
        transportUnitId: o.transportUnitId ?? null,
      },
    };
  }
  if (o.kind === 'forge-ley') {
    if (!casting35(character35(b.characters!, a.characterId, s)).sourceRealmMagic)
      throw new Error('Ley construction requires reviewed true-arcane capability');
    const from = usableSource(s, o.fromHoldingId, a.realmId),
      to = usableSource(s, o.toHoldingId, a.realmId);
    if (!from || !to || from.provinceId === to.provinceId)
      throw new Error('Real owned uncontested Source endpoints in different provinces required');
    const lines = (s.leyLines ?? []).filter((l) => l.status !== 'destroyed');
    if (
      lines.some(
        (l) =>
          (l.fromHoldingId === from.id && l.toHoldingId === to.id) ||
          (l.fromHoldingId === to.id && l.toHoldingId === from.id),
      )
    )
      throw new Error('Existing creation rules reject duplicate/reversed ley endpoint pairs');
    const pending = s
      .courtActions15!.state.orders.filter(
        (x) => ['reserved', 'committed'].includes(x.status) && x.quote.extension?.kind === 'ley',
      )
      .map((x) => x.quote.extension as Extract<TradeMagicQuote15, { kind: 'ley' }>);
    if (
      lines.filter((l) => l.fromHoldingId === from.id).length +
        pending.filter((l) => l.fromHoldingId === from.id).length >=
      3
    )
      throw new Error('Three outgoing Source endpoint slots already reserved');
    const path = legalProvincePath15(
      scenario,
      from.provinceId,
      to.provinceId,
      (id) => !warded(s, a.realmId, id),
    );
    if (!path) throw new Error('No legal directed geographical path for ley construction');
    const distance = path.length - 1,
      t = target(
        from.provinceId,
        from.id,
        'source',
        JSON.stringify([a.realmId, from.provinceId, 'source']),
        from.level,
        5,
        goldFromGB(BigInt(distance)),
        BigInt(distance) + o.bid,
        from.level,
      );
    return {
      gold: t.gold,
      rp: t.bid,
      targets: [t],
      skill: 'none',
      extension: { kind: 'ley', fromHoldingId: from.id, toHoldingId: to.id, path, distance },
    };
  }
  const access = characterSpellAccess35(b, scenario, s, a.realmId, a.characterId, o.spellId);
  if (!access.eligible)
    throw new Error('Actual reviewed caster, office and known spell entitlement required');
  if (access.access?.scope !== 'realm')
    throw new Error('Adventure spell entitlement cannot execute as realm magic');
  const support = realmSpellSupport15(scenario, o.spellId);
  if (!support.implemented) throw new Error(`Unsupported-execution: ${support.reason}`);
  const spell = scenario.spells.find((x) => x.id === o.spellId)!;
  const cl =
    access.access!.basis === 'sierra-monster-inventory' || access.access!.basis === 'editor-override'
      ? access.access!.effectiveCastingLevel
      : Math.max(
          0,
          ...casting35(character35(b.characters!, a.characterId, s))
            .classes.filter((c) =>
              spell.holding === 'source'
                ? c.classId === 'wizard'
                : ['cleric', 'ranger', 'paladin'].includes(c.classId),
            )
            .map((c) => c.casterLevel),
        );
  if (cl < (spell.casterLevel ?? 1)) throw new Error('Caster level is insufficient');
  const targets = [o.provinceId, ...o.additionalProvinces];
  if (
    new Set(targets).size !== targets.length ||
    targets.some((id) => !s.provinces.some((p) => p.id === id))
  )
    throw new Error('Distinct real spell target provinces required');
  const area = [
      'death-plague',
      'warding',
      'demagogue',
      'bless-land',
      'blight',
      'honest-dealing',
    ].includes(spell.effect),
    baseLevel = ['bless-land', 'blight'].includes(spell.effect) ? 1 : (spell.casterLevel ?? 1),
    max = 1 + Math.floor(Math.max(0, cl - baseLevel) / 2);
  if (
    (!area && targets.length > 1) ||
    targets.length > max ||
    targets
      .slice(1)
      .some((id) => !scenario.provinces.find((p) => p.id === o.provinceId)!.adjacent.includes(id))
  )
    throw new Error('Caster-level and original directed area target restrictions apply');
  // CD §036 Corgandal's Staff: Transport at Source 0 and 1 RP/unit, only with a known charge.
  let staff: ReturnType<typeof transportItemSupport15> = null;
  if (o.itemInstanceId !== undefined) {
    if (spell.effect !== 'transport') throw new Error('Only Transport has a strategic item modifier');
    staff = transportItemSupport15(s, a.characterId);
    if (!staff || staff.instanceId !== o.itemInstanceId)
      throw new Error("The casting character must hold this Corgandal's Staff of Transport");
    if (staff.remainingCharges === null)
      throw new Error(
        "This staff's remaining charges are unknown; staff-assisted Transport stays unavailable. Ordinary Transport remains possible.",
      );
    if (staff.remainingCharges <= 0) throw new Error('The staff has no remaining charges');
  }
  let selected: ReturnType<typeof sourceAccess15>;
  if (spell.holding === 'source')
    selected = sourceAccess15(s, scenario, a.realmId, o.provinceId, staff ? 0 : spell.minLevel);
  else {
    const temple = s.holdings
      .filter(
        (h) =>
          h.type === 'temple' &&
          h.realmId === a.realmId &&
          h.provinceId === o.provinceId &&
          holdingContact15(h) &&
          activeHoldingLevel15(h) >= spell.minLevel,
      )
      .sort((a, b) => b.level - a.level || compareIds(a.id, b.id))[0];
    if (!temple) throw new Error('Actual sufficient local Temple holding required');
    selected = {
      holdingId: temple.id,
      owner: a.realmId,
      level: activeHoldingLevel15(temple),
      provinceId: o.provinceId,
      path: [o.provinceId],
      leyIds: [],
      distance: 0,
      surcharge: rp(0n),
      restrictionKey: 'local-temple',
    };
  }
  let base = BigInt(spell.regency),
    gold = goldFromGB(BigInt(spell.gold)),
    output = goldUnits(0n);
  let provinceCosts: { provinceId: string; points: bigint }[] | undefined;
  if (spell.effect === 'alchemy') {
    if (!o.amount || o.amount <= 0n) throw new Error('Alchemy requires a positive exact RP amount');
    base = o.amount;
    output = goldFromGB(o.amount);
  } else if (o.amount !== undefined)
    throw new Error('Unbounded amount is an Alchemy-only parameter');
  if (spell.effect === 'death-plague') {
    if (targets.some((id) => s.provinces.find((p) => p.id === id)!.level === 0))
      throw new Error('Death Plague requires populated targets');
    base = targets.reduce((n, id) => n + BigInt(s.provinces.find((p) => p.id === id)!.level), 0n);
  }
  if (['bless-land', 'blight'].includes(spell.effect)) {
    provinceCosts = targets.map((id) => {
      const templeLevel = Math.max(
        0,
        ...s.holdings
          .filter(
            (h) =>
              h.realmId === a.realmId &&
              h.provinceId === id &&
              h.type === 'temple' &&
              holdingContact15(h),
          )
          .map(activeHoldingLevel15),
      );
      return {
        provinceId: id,
        points: BigInt(Math.max(1, s.provinces.find((p) => p.id === id)!.level - templeLevel)),
      };
    });
    base = provinceCosts.reduce((n, p) => n + p.points, 0n);
  }
  if (spell.effect === 'honest-dealing') {
    provinceCosts = targets.map((provinceId) => ({ provinceId, points: base }));
    base *= BigInt(targets.length);
  }
  if (spell.effect === 'warding') {
    base *= BigInt(targets.length);
    gold = goldFromGB(BigInt(spell.gold) * BigInt(targets.length));
  }
  if (spell.effect === 'demagogue') {
    if (
      !o.direction ||
      targets.some((id) => {
        const p = s.provinces.find((p) => p.id === id)!;
        return o.direction === 'raise'
          ? p.loyalty >=
              Math.max(3, scenario.initial.provinces.find((p) => p.id === id)?.loyalty ?? 3)
          : p.loyalty <= 0;
      })
    )
      throw new Error(
        'Demagogue requires an explicit direction and targets within original loyalty limits',
      );
    base *= BigInt(targets.length);
  } else if (o.direction !== undefined)
    throw new Error('Loyalty direction belongs only to Demagogue');
  if (['bless-army', 'mass-destruction'].includes(spell.effect)) {
    if (
      !o.unitIds.length ||
      new Set(o.unitIds).size !== o.unitIds.length ||
      o.unitIds.length > (spell.effect === 'bless-army' ? cl : Math.ceil(cl / 3))
    )
      throw new Error('Distinct unit targets within caster limit required');
    for (const id of o.unitIds)
      if (
        !spotted15(s, a.realmId, id) ||
        !s.armies.some(
          (army) =>
            army.provinceId === o.provinceId &&
            (spell.effect === 'bless-army'
              ? army.realmId === a.realmId
              : army.realmId !== a.realmId) &&
            army.units.some((u) => u.id === id && (spell.effect !== 'bless-army' || !u.blessed)),
        )
      )
        throw new Error('Spell target must be an eligible actual military unit, never a character');
    base *= BigInt(o.unitIds.length);
  } else if (o.unitIds.length && spell.effect !== 'transport')
    throw new Error('This spell has no unit target parameter');
  let units15: { type: string; count: number }[] | undefined;
  let summonGrievanceRealmId: string | undefined;
  let transport15: NonNullable<Extract<TradeMagicQuote15, { kind: 'cast' }>['transport15']> | undefined;
  if (o.unitCountVersion !== undefined && spell.effect !== 'legion')
    throw new Error('Unit-count versions belong only to Legion of the Dead');
  if (spell.effect === 'legion' || spell.effect === 'summoning') {
    // ACTNMENU.CPP:7856-7863,7987-7991. The sovereign can object even if
    // there is no garrison. Casting requires Source access, never passage.
    const owner = s.provinces.find((p) => p.id === o.provinceId)!.owner;
    if (!allied(s, a.realmId, owner)) summonGrievanceRealmId = owner;
    if (spell.effect === 'legion') {
      if (o.summonTypes) throw new Error('Legion of the Dead raises Skeletons only');
      units15 = [{ type: 'pc-unit-26', count: legionSkeletons15(cl, o.unitCountVersion) }];
    } else {
      const types = o.summonTypes ?? [],
        max = Math.min(SUMMONING_TYPES15.length, Math.floor(cl / 3));
      if (!types.length || new Set(types).size !== types.length || types.length > max)
        throw new Error(
          `Choose 1-${max} distinct summoned unit types: one unit per three wizard levels (CD §016).`,
        );
      for (const type of types) {
        const band = SUMMONING_TYPES15.find((x) => x.type === type);
        if (!band || cl < band.minimumLevel)
          throw new Error('This summoned unit type requires a higher wizard level (CD §016 bands)');
      }
      units15 = types.map((type) => ({ type, count: 1 }));
      base *= BigInt(types.length);
      gold = goldFromGB(BigInt(spell.gold) * BigInt(types.length));
    }
  } else if (o.summonTypes) throw new Error('Unit types belong only to Summoning');
  if (spell.effect === 'transport') {
    const ids = o.unitIds,
      owners = new Set<string>();
    if (!ids.length || new Set(ids).size !== ids.length || ids.length > STACK_CAPACITY)
      throw new Error('Choose 1-15 distinct military units in the casting province');
    for (const id of ids) {
      const army = s.armies.find((x) => x.provinceId === o.provinceId && x.units.some((u) => u.id === id));
      if (!army || !spotted15(s, a.realmId, id))
        throw new Error('Transport targets must be actual military units in the casting province, never characters');
      owners.add(army.realmId);
    }
    if (owners.size !== 1) throw new Error("Transport moves one domain's units per casting");
    const owner = [...owners][0]!,
      unwilling = owner !== a.realmId;
    if (unwilling && !mayInvade(s, a.realmId, owner))
      throw new Error(
        'Unwilling Transport requires a real state of war; allied or neutral units are never moved without consent',
      );
    const destination = o.destinationId;
    if (!destination || destination === o.provinceId || !s.provinces.some((p) => p.id === destination))
      throw new Error('Choose a different real destination province');
    if (
      !s.holdings.some(
        (h) => h.provinceId === destination && h.realmId === a.realmId && h.type === 'source' && !h.destroyed,
      )
    )
      throw new Error('The destination must contain one of your own Source holdings (original Transport list)');
    const distance = originalProvinceDistance15(scenario, o.provinceId, destination);
    if (!(distance < cl))
      throw new Error(`Transport reaches ${cl} province(s) at caster level ${cl} (one province per level)`);
    if (
      [o.provinceId, destination].some((id) =>
        s.effects.some(
          (e) => e.kind === 'warding' && e.provinceId === id && e.realmId !== owner && e.expiresTurn > s.turn,
        ),
      )
    )
      throw new Error('A Ward prevents these units from leaving or entering');
    const dest = s.provinces.find((p) => p.id === destination)!;
    let engagement = false;
    if (unwilling) {
      if (
        s.armies.some(
          (x) => x.units.length && x.provinceId === destination && fieldOpponents15(s, dest, owner, x.realmId),
        )
      )
        throw new Error(
          'Unwilling units cannot be set down among forces hostile to them; no encounter is invented',
        );
    } else {
      if (!mayEnter(s, a.realmId, dest))
        throw new Error('Passage rights or a real declaration of war are required at the destination');
      if (
        s.armies.some(
          (x) =>
            x.units.length &&
            x.provinceId === destination &&
            x.realmId !== a.realmId &&
            !allied(s, a.realmId, x.realmId) &&
            !defendsAlly15(s, dest, a.realmId, x.realmId) &&
            !mayInvade(s, a.realmId, x.realmId),
        )
      )
        throw new Error('A neutral foreign army stands at the destination; resolve diplomacy first');
      engagement = marchDefenders(s, scenario, a.realmId, dest).length > 0;
    }
    base = transportUnitRP15(unwilling, !!staff) * BigInt(ids.length);
    transport15 = {
      destinationId: destination,
      distance,
      unwilling,
      ownerRealmId: owner,
      itemInstanceId: staff?.instanceId ?? null,
      engagement,
    };
  } else if (o.destinationId !== undefined)
    throw new Error('A destination belongs only to Transport');
  if (spell.effect === 'raze') {
    const f = s.fortifications?.find(
      (f) => f.id === o.fortificationId && f.kind === 'castle' && f.provinceId === o.provinceId,
    );
    if (!f || !o.levels || o.levels > f.level)
      throw new Error('Raze needs a real castle and a legal positive level reduction');
    base *= BigInt(o.levels);
    gold = goldFromGB(BigInt(spell.gold) * BigInt(o.levels));
  } else if (o.levels !== undefined) throw new Error('Fort reduction levels are Raze-only');
  if (spell.effect === 'stronghold') {
    const fort = s.fortifications?.find((f) => f.id === o.fortificationId);
    if (
      o.fortificationId &&
      (!fort || fort.realmId !== a.realmId || fort.provinceId !== o.provinceId)
    )
      throw new Error('Stronghold may improve only an owned fort here');
    if (
      !o.fortificationId &&
      s.fortifications?.some(
        (f) =>
          f.realmId === a.realmId &&
          f.provinceId === o.provinceId &&
          f.kind === 'wizard-tower' &&
          f.level > 0,
      )
    )
      throw new Error('Select the actual existing wizard tower');
    if (
      (fort?.level ?? 0) >=
      Math.min(scenario.policy?.maxFort ?? 5, s.provinces.find((p) => p.id === o.provinceId)!.level)
    )
      throw new Error('Stronghold fort/province capacity reached');
  }
  if (spell.effect === 'dispel') {
    const effect = s.effects.find(
      (e) =>
        e.id === o.effectId &&
        realmEffectActive15(s, e) &&
        e.kind &&
        (e.provinceId === o.provinceId ||
          (e.kind === 'bless-army' &&
            s.armies.some(
              (army) =>
                army.provinceId === o.provinceId &&
                army.units.some((u) => e.cast15?.unitIds.includes(u.id)),
            ))),
    );
    if (!effect) throw new Error('Select a real active realm effect at the target');
    base = effect.regencyCost ?? 0n;
  }
  const resistance = (id: string) =>
    s.effects
      .filter((e) => e.provinceId === id && e.kind === 'antimagic' && e.expiresTurn > s.turn)
      .reduce((n, e) => n + BigInt((e.resistance ?? 0) + 1), 0n);
  const anti = targets.reduce((n, id) => n + resistance(id), 0n);
  const extra = selected.surcharge + anti;
  return {
    gold,
    rp: rp(base + extra),
    targets: [],
    skill: 'none',
    extension: {
      kind: 'cast',
      spellId: spell.id,
      effect: spell.effect,
      casterLevel: cl,
      access: selected,
      targets,
      unitIds: [...o.unitIds],
      baseRP: rp(base),
      extraRP: rp(extra),
      output,
      ...(provinceCosts
        ? {
            provinceRP: provinceCosts.map((p) => ({
              provinceId: p.provinceId,
              points: rp(p.points + resistance(p.provinceId)),
            })),
          }
        : {}),
      ...(units15 ? { units15 } : {}),
      ...(summonGrievanceRealmId ? { summonGrievanceRealmId } : {}),
      ...(transport15 ? { transport15 } : {}),
    },
  };
}
export function leyResponders15(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  path: string[],
) {
  return s.realms
    .filter(
      (r) =>
        !r.eliminated &&
        !r.lieutenantOf &&
        r.controller !== 'passive' &&
        !['special', 'inactive'].includes(
          scenario.realms.find((d) => d.id === r.id)?.domainType ?? '',
        ) &&
        [
          rulingRegent(scenario, r.id, s)?.id,
          ...(s.characters ?? [])
            .filter((c) => c.realmId === r.id && c.role === 'lieutenant')
            .map((c) => c.regentId),
        ].some(
          (id) =>
            !!id &&
            characterActor35(b, scenario, s, r.id, id).eligible &&
            casting35(character35(b.characters!, id, s)).sourceRealmMagic,
        ) &&
        s.holdings.some(
          (h) =>
            h.realmId === r.id &&
            h.type === 'source' &&
            holdingContact15(h) &&
            path.includes(h.provinceId),
        ),
    )
    .map((r) => r.id)
    .sort(compareIds);
}
export function extensionResponseGroups15(s: State, q: TradeMagicQuote15, realmId: string) {
  return q.kind === 'ley'
    ? economicHoldingGroups15(s.holdings).filter(
        (g) =>
          g.type === 'source' &&
          g.realmId === realmId &&
          q.path.includes(g.provinceId) &&
          g.activeLevel > 0n &&
          g.records.every((r) => r.id !== q.fromHoldingId),
      )
    : null;
}
export function resolveTradeMagic15(
  s: State,
  scenario: Scenario,
  a: RegencyAuthorization15,
  o: TradeMagicOrder15,
  q: TradeMagicQuote15,
  orderId: string,
) {
  const ids: string[] = [];
  if (q.kind === 'trade' && o.kind === 'trade-route') {
    const id = `route-${s.nextId++}`;
    s.tradeRoutes.push({
      id,
      realmId: a.realmId,
      from: q.path[0]!,
      to: q.path.at(-1)!,
      guildId: q.fromHoldingId,
      status: 'active',
      contract15: {
        orderId,
        canonicalKey: q.canonicalKey,
        otherGuildId: q.toHoldingId,
        owners: q.owners,
        consentIds: q.consentIds,
        path: q.path,
        transportUnitId: q.transportUnitId,
        payer: a.realmId,
      },
    });
    if (q.transportUnitId)
      commerceState15(s).transport.push({
        id: `cargo-${id}`,
        realmId: a.realmId,
        unitId: q.transportUnitId,
        purpose: 'trade',
        orderId,
        released: false,
      });
    ids.push(id);
  }
  if (q.kind === 'ley') {
    const id = `ley-${s.nextId++}`;
    s.leyLines ??= [];
    s.leyLines.push({
      id,
      realmId: a.realmId,
      fromHoldingId: q.fromHoldingId,
      toHoldingId: q.toHoldingId,
      path: q.path,
      status: 'active',
    });
    ids.push(id);
  }
  if (q.kind === 'cast' && o.kind === 'cast-realm') {
    if (q.effect === 'scry')
      ids.push(...recordIntelligence15(s, scenario, a, orderId, 'scry', o.provinceId));
    if (q.effect === 'demagogue')
      for (const id of q.targets)
        s.provinces.find((p) => p.id === id)!.loyalty += o.direction === 'raise' ? 1 : -1;
    if (q.effect === 'death-plague')
      for (const pid of q.targets) {
        const p = s.provinces.find((p) => p.id === pid)!;
        p.level--;
        for (const type of ['law', 'guild', 'temple']) {
          const hs = s.holdings.filter(
            (h) => h.provinceId === pid && h.type === type && !h.destroyed,
          );
          let excess = hs.reduce((n, h) => n + h.level, 0) - p.level;
          while (excess-- > 0) {
            const h = hs
              .filter((h) => h.level > 0)
              .sort((a, b) => b.level - a.level || compareIds(a.id, b.id))[0];
            if (h) h.level--;
          }
        }
      }
    if ((q.effect === 'legion' || q.effect === 'summoning') && q.units15) {
      const created = q.units15.flatMap((u) =>
        placeNewUnits15(s, a.realmId, o.provinceId, u.type, u.count, {
          version: 1,
          kind: q.effect === 'legion' ? 'legion' : 'summoning',
          season: s.turn,
          reference: orderId,
        }),
      );
      ids.push(...created);
      if (q.summonGrievanceRealmId)
        strategicGrievance15(s, a.realmId, q.summonGrievanceRealmId);
      // Finish the entire cast before testing for opposition, including overflow
      // and multiple Summoning types that joined the same friendly stack.
      const raised = new Set(created);
      const stacks = s.armies
        .filter((army) => army.units.some((u) => raised.has(u.id)))
        .sort((a, b) => compareIds(a.id, b.id));
      for (const army of stacks)
        arriveMilitary15(s, scenario, a.realmId, army, o.provinceId, {
          from: null,
          reference: orderId,
          origin: 'summon',
        });
      refreshOccupations(s, scenario);
      const entries = created.map((unitId) => ({
        code: 'unit.summoned',
        data: {
          province: o.provinceId,
          unit: s.armies.flatMap((x) => x.units).find((u) => u.id === unitId)!.type,
          spell: q.spellId,
        },
      }));
      for (const e of entries) s.log.push({ ...e, turn: s.turn, realmId: a.realmId });
      const m = (s.courtActions15!.state.military ??= { funding: [], reports: [] });
      m.reports.push({
        id: `${orderId}-summon`,
        realmId: a.realmId,
        season: s.turn,
        kind: 'summon',
        armyId: stacks[0]?.id ?? null,
        from: null,
        to: o.provinceId,
        gold: goldUnits(0n),
        entries,
      });
    }
    if (q.effect === 'transport' && q.transport15) {
      const t = q.transport15,
        moving = s.armies.flatMap((x) => x.units.filter((u) => q.unitIds.includes(u.id)));
      for (const army of s.armies) army.units = army.units.filter((u) => !q.unitIds.includes(u.id));
      s.armies = s.armies.filter((x) => stackSize(x) > 0);
      const stack = {
        id: `army-${s.nextId++}`,
        realmId: t.ownerRealmId,
        provinceId: o.provinceId,
        units: moving,
        moved: true,
      };
      s.armies.push(stack);
      const at = s.log.length;
      s.log.push({
        code: 'army.transported',
        turn: s.turn,
        realmId: a.realmId,
        data: { province: o.provinceId, destination: t.destinationId, units: moving.length, unwilling: t.unwilling },
      });
      // Willing arrivals use the ordinary arrival contract; unwilling ones are only set down.
      if (t.unwilling) stack.provinceId = t.destinationId;
      else
        arriveMilitary15(s, scenario, a.realmId, stack, t.destinationId, {
          from: null,
          reference: orderId,
          origin: 'transport',
        });
      if (t.itemInstanceId) {
        const item = s.courtActions15!.state.strategicItems!.instances.find((i) => i.id === t.itemInstanceId)!;
        item.charges = item.charges! - 1;
      }
      syncStackCharacters(s);
      refreshOccupations(s, scenario);
      ids.push(stack.id);
      const m = (s.courtActions15!.state.military ??= { funding: [], reports: [] });
      m.reports.push({
        id: `${orderId}-transport`,
        realmId: a.realmId,
        season: s.turn,
        kind: 'transport',
        armyId: stack.id,
        from: o.provinceId,
        to: t.destinationId,
        gold: goldUnits(0n),
        entries: s.log.slice(at).map((l) => ({ code: l.code, data: l.data })),
      });
    }
    if (q.effect === 'mass-destruction') {
      for (const army of s.armies) army.units = army.units.filter((u) => !q.unitIds.includes(u.id));
      s.armies = s.armies.filter((a) => stackSize(a) > 0);
    }
    if (q.effect === 'bless-army')
      for (const army of s.armies)
        for (const u of army.units) if (q.unitIds.includes(u.id)) u.blessed = true;
    if (q.effect === 'raze')
      s.fortifications!.find((f) => f.id === o.fortificationId)!.level -= o.levels!;
    if (q.effect === 'stronghold') {
      s.fortifications ??= [];
      const f = s.fortifications.find((f) => f.id === o.fortificationId);
      if (f) f.level++;
      else {
        const id = `fort-${s.nextId++}`;
        s.fortifications.push({
          id,
          realmId: a.realmId,
          provinceId: o.provinceId,
          kind: 'wizard-tower',
          level: 1,
        });
        ids.push(id);
      }
    }
    if (q.effect === 'dispel') {
      const f = s.effects.find((e) => e.id === o.effectId)!;
      if (f.kind === 'bless-army' && f.cast15)
        for (const army of s.armies)
          for (const u of army.units) if (f.cast15.unitIds.includes(u.id)) u.blessed = false;
      s.effects = s.effects.filter((e) => e.id !== o.effectId);
    }
    if (['warding', 'bless-army', 'bless-land', 'blight', 'honest-dealing'].includes(q.effect))
      for (const pid of q.targets) {
        const spell = scenario.spells.find((x) => x.id === q.spellId)!,
          id = `effect-${s.nextId++}`;
        if (q.effect === 'warding')
          s.effects = s.effects.filter((e) => e.provinceId !== pid || e.kind !== q.effect);
        if (['bless-land', 'blight', 'honest-dealing'].includes(q.effect)) {
          const opposite =
            q.effect === 'bless-land' ? 'blight' : q.effect === 'blight' ? 'bless-land' : null;
          if (
            opposite &&
            s.effects.some(
              (e) => e.provinceId === pid && e.kind === opposite && realmEffectActive15(s, e),
            )
          ) {
            s.effects = s.effects.filter((e) => e.provinceId !== pid || e.kind !== opposite);
            continue; // Native counter-cast cancels the opposite without installing a new extreme.
          }
          s.effects = s.effects.filter(
            (e) => e.provinceId !== pid || e.kind !== q.effect || !realmEffectActive15(s, e),
          );
        }
        const permanent = q.effect === 'bless-army' && o.durationVersion === 2;
        const collection = ['bless-land', 'blight'].includes(q.effect);
        const expires = permanent
          ? Number.MAX_SAFE_INTEGER
          : s.turn + (collection ? 2 : spell.duration);
        s.effects.push({
          id,
          spellId: spell.id,
          provinceId: pid,
          realmId: a.realmId,
          kind: q.effect as NonNullable<State['effects'][number]['kind']>,
          expiresTurn: expires,
          regencyCost:
            q.provinceRP?.find((p) => p.provinceId === pid)?.points ??
            rp(
              (q.baseRP + q.extraRP) / BigInt(q.targets.length) +
                (pid === q.targets[0] ? (q.baseRP + q.extraRP) % BigInt(q.targets.length) : 0n),
            ),
          cast15: {
            castId: orderId,
            characterId: a.characterId,
            startedSeason: s.turn,
            expiresSeason: expires,
            unitIds: q.unitIds,
            remainingCollections: collection ? 1 : null,
            magnitude: goldUnits(0n),
            receiptKey: `receipt-${id}`,
            ...(permanent ? { durationVersion: 2 as const } : {}),
            ...(collection ? { collectionPolicy: 'next-eligible' as const } : {}),
          },
        });
        ids.push(id);
      }
    if (s.fortifications) for (const p of s.provinces) p.fort = fortLevel(s, p);
  }
  return {
    kind: q.kind === 'cast' ? ('spell' as const) : q.kind,
    assetIds: ids,
    output: q.kind === 'cast' ? q.output : goldUnits(0n),
  };
}
export function expireRealmEffects15(s: State) {
  for (const e of s.effects)
    if (
      e.cast15 &&
      e.cast15.durationVersion !== 2 &&
      e.expiresTurn <= s.turn &&
      e.cast15.remainingCollections === null &&
      e.kind === 'bless-army'
    )
      for (const a of s.armies)
        for (const u of a.units) if (e.cast15.unitIds.includes(u.id)) u.blessed = false;
  s.effects = s.effects.filter(
    (e) =>
      realmEffectActive15(s, e) &&
      (e.kind !== 'bless-army' ||
        e.cast15?.durationVersion !== 2 ||
        s.armies.some((a) => a.units.some((u) => e.cast15!.unitIds.includes(u.id)))),
  );
}
export function realmEffectActive15(s: State, e: State['effects'][number]) {
  return (
    e.cast15?.durationVersion === 2 ||
    e.expiresTurn > s.turn ||
    (e.cast15?.remainingCollections ?? 0) > 0
  );
}
export function commerceEntitlements15(s: State, scenario: Scenario, b: CharacterOverlays35) {
  const entries: CommerceProjection15['collections'][number]['entries'] = [],
    diagnostics: string[] = [];
  // Income is already included in the frozen ordinary streams. These zero-value
  // handoffs consume each cast once, including a zero-production collection.
  for (const e of s.effects.filter((e) => e.cast15 && (e.cast15.remainingCollections ?? 0) > 0)) {
    const province = s.provinces.find((p) => p.id === e.provinceId)!;
    // A caster can lose its domain before someone else's affected taxes are collected.
    const recipient = [
      province.occupiedBy ?? province.owner,
      ...s.holdings
        .filter((h) => h.provinceId === e.provinceId && ['guild', 'temple'].includes(h.type))
        .map((h) => h.realmId),
      e.realmId,
    ].find((id) => {
      const realm = s.realms.find((r) => r.id === id);
      return realm && economicAccountKind15(realm, scenario, s) === 'ordinary';
    });
    if (recipient)
      entries.push({
        key: e.cast15!.receiptKey,
        realmId: recipient,
        stream: 'spell',
        sourceIds: [e.id!],
        amount: goldUnits(0n),
        effectId: e.id!,
      });
  }
  const groups = economicHoldingGroups15(s.holdings);
  const inspect = contractReader15(s, scenario, groups);
  for (const route of s.tradeRoutes.filter(
    (r) => r.contract15 && !['terminated', 'destroyed'].includes(r.status ?? ''),
  )) {
    let quote;
    try {
      quote = inspect(route);
    } catch (e) {
      diagnostics.push(`${route.id}: missing current endpoint`);
      continue;
    }
    if (!quote.eligible) {
      diagnostics.push(`${route.id}: ${quote.reason}`);
      continue;
    }
    quote.shares.forEach((share, i) =>
      entries.push({
        key: `trade-${route.id}-${i}`,
        realmId: share.realmId,
        stream: 'trade',
        sourceIds: [route.id, route.guildId!, route.contract15!.otherGuildId],
        amount: share.amount,
        effectId: null,
      }),
    );
  }
  for (const g of groups.filter(
    (g) => g.type === 'source' && g.activeLevel > 4n,
  )) {
    const handler = activeSourceHandler15(s, scenario, b, g.realmId);
    if (!handler) {
      diagnostics.push(`${g.key}: no active reviewed handler`);
      continue;
    }
    entries.push({
      key: `virtual-${g.key}`,
      realmId: g.realmId,
      stream: 'virtual-guild',
      sourceIds: g.records.map((r) => r.id),
      amount: virtualGuildRevenue15(g.activeLevel),
      effectId: null,
    });
  }
  return { entries, diagnostics, status: 'entitlement-only' as const };
}
export function reduceCommerceRequest15(
  s: State,
  scenario: Scenario,
  b: CharacterOverlays35,
  r: CourtRequest15,
  eventId: string,
): boolean {
  if (r.kind === 'enable-commerce') {
    if (s.courtActions15!.state.commerce) throw new Error('Commerce already enabled');
    s.courtActions15!.state.commerce = initialCommerce15();
    return true;
  }
  if (
    ![
      'trade-consent',
      'terminate-contract',
      'source-handler',
      'reserve-transport',
      'release-transport',
      'freeze-commerce',
    ].includes(r.kind)
  )
    return false;
  const p = commerceState15(s);
  if (r.kind === 'trade-consent') {
    const key = tradeCanonicalKey15(s, r.fromHoldingId, r.toHoldingId),
      owners = [
        economicGroup(s, r.fromHoldingId, 'guild').realmId,
        economicGroup(s, r.toHoldingId, 'guild').realmId,
      ];
    if (!owners.includes(r.authorization.realmId))
      throw new Error('Only an actual endpoint owner can consent');
    const prior = p.consents.find(
        (c) => c.canonicalKey === key && c.realmId === r.authorization.realmId,
      ),
      value = {
        canonicalKey: key,
        realmId: r.authorization.realmId,
        allowed: r.allowed,
        reference: eventId,
      };
    if (prior) Object.assign(prior, value);
    else p.consents.push(value);
  }
  if (r.kind === 'terminate-contract') {
    const route = s.tradeRoutes.find(
      (t) => t.id === r.routeId && t.contract15?.owners.includes(r.authorization.realmId),
    );
    if (!route || route.status === 'terminated')
      throw new Error('Only a real party may terminate an active contract');
    route.status = 'terminated';
    for (const x of p.transport) if (x.orderId === route.contract15!.orderId) x.released = true;
  }
  if (r.kind === 'source-handler') {
    if (
      r.characterId &&
      !sourceHandler35(b, scenario, s, r.authorization.realmId, r.characterId).eligible
    )
      throw new Error('Handler is not currently qualified, appointed and authorized');
    const prior = p.handlers.find((h) => h.realmId === r.authorization.realmId),
      value = { realmId: r.authorization.realmId, characterId: r.characterId, reference: eventId };
    if (prior) Object.assign(prior, value);
    else p.handlers.push(value);
  }
  if (r.kind === 'reserve-transport') {
    const t = unitTransport(s, scenario, r.authorization.realmId, r.unitId);
    if (
      !t.capability.troopCapacity ||
      !transportFree(s, r.unitId) ||
      p.transport.some((x) => x.id === r.reservationId)
    )
      throw new Error('Transport/cargo reservation conflict');
    p.transport.push({
      id: r.reservationId,
      realmId: r.authorization.realmId,
      unitId: r.unitId,
      purpose: 'troop-transport',
      orderId: null,
      released: false,
    });
  }
  if (r.kind === 'release-transport') {
    const x = p.transport.find(
      (x) => x.id === r.reservationId && x.realmId === r.authorization.realmId,
    );
    if (!x || x.released || x.purpose === 'trade')
      throw new Error('Transport reservation is not independently releasable');
    x.released = true;
  }
  if (r.kind === 'freeze-commerce') {
    if (
      s.regency15?.state.boundary?.seasonIndex !== s.turn ||
      r.boundaryId !== `commerce-${s.turn}` ||
      p.collections.some((c) => c.seasonIndex === s.turn)
    )
      throw new Error('One immutable handoff at the actual open RP/collection boundary required');
    const eligible = new Set(s.regency15.state.boundary.quotes.map((q) => q.realmId));
    p.collections.push({
      boundaryId: r.boundaryId,
      seasonIndex: s.turn,
      entries: commerceEntitlements15(s, scenario, b).entries.filter((e) =>
        eligible.has(e.realmId),
      ),
      status: 'pending-unified-settlement',
    });
  }
  return true;
}
/** Pure future-settlement transition: return the last receipt before expiring, never credit money. */
export function collectionEffectHandoff15(
  effect: NonNullable<State['effects'][number]['cast15']>,
  boundaryId: string,
  alreadyDelivered: readonly string[],
) {
  if (effect.remainingCollections === null || effect.remainingCollections <= 0)
    throw new Error('No remaining collection effect');
  const season = Number(/^commerce-([1-9][0-9]*)$/.exec(boundaryId)?.[1]);
  if (
    !Number.isSafeInteger(season) ||
    season < effect.startedSeason ||
    (season > effect.expiresSeason && effect.collectionPolicy !== 'next-eligible')
  )
    throw new Error('Collection lies outside the supported effect boundary');
  const key = `${boundaryId}-${effect.receiptKey}`;
  if (alreadyDelivered.includes(key)) throw new Error('Collection receipt already delivered');
  const next = { ...effect, remainingCollections: effect.remainingCollections - 1 };
  return {
    key,
    amount: effect.magnitude,
    next,
    expireAfterReceipt: next.remainingCollections === 0,
    deliveredKeys: [...alreadyDelivered, key],
    executionActive: false as const,
  };
}
