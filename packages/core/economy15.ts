/** Read-only Birthright 1.5 accounting companion to economy.ts.
 * No commands, collection, payments, RNG, receipts or save migrations occur here. */
import type { Birthright15Campaign, Scenario } from './schema';
import { courtCostProjection15 } from './court-actions-state15';
import { activeSourceHandler15, contractReader15 } from './trade-magic15';
import { activeHoldingLevel15 } from './holding-status15';
import { provinceTaxQuote15 } from './politics15';
import { regencyCollectionQuotes15, regencyForecast15, regencyPayrollQuote15 } from './regency15';
import type { PayrollSelection15 } from './regency-state15';
import { regencyPoints } from './quantities';
import { domainRulesOf } from './domain-rules';
import { findById, freezeData, frozenLookup, isImmutableData } from './immutable-data';
import { campaignMagicIncome15 } from './campaign-magic-income15';
import { rulerDeceased15 } from './character-lifecycle15';
import {
  goldUnits,
  goldFromGB,
  goldFromGBRatio,
  goldFromLegacyGB,
  type GoldUnits,
  GOLD_UNITS_PER_GB,
} from './quantities';
import { taxableBy, provinceController } from './domains';
import { npcPayrollExempt } from './economy';
import { completedMonster15, militaryUpkeepGB15 } from './monster-units15';
import {
  characterActor35,
  character35,
  skillCheck35,
  sourceHandler35,
  validateCharacterOverlays35,
  isRegencyOverlayVersion35,
  type CharacterOverlays35,
} from './character-sheets';

const zero = () => goldUnits(0n);
type Holding = Birthright15Campaign['holdings'][number];
const sum = (values: readonly GoldUnits[]) => goldUnits(values.reduce((a, b) => a + b, 0n));
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
function level(value: number): bigint {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new Error('Expected a nonnegative safe level');
  return BigInt(value);
}
function nonnegative(value: GoldUnits): GoldUnits {
  if (typeof value !== 'bigint' || value < 0n) throw new Error('Expected nonnegative exact money');
  return value;
}
const positive = (value: bigint) => goldUnits(value > 0n ? value : 0n);
export const courtUpkeep15 = (court: number) => goldFromGB(level(court));
export function provinceRevenue15(provinceLevel: number, modifier: GoldUnits = zero()): GoldUnits {
  const base = goldFromGB(level(provinceLevel));
  if (typeof modifier !== 'bigint' || modifier % GOLD_UNITS_PER_GB !== 0n || modifier * 2n > base)
    throw new Error('Tax modifier must be whole GB and at most +50% of province base');
  return positive(base + modifier);
}
export function holdingRevenue15(type: Holding['type'], activeLevel: bigint): GoldUnits {
  if (activeLevel < 0n) throw new Error('Negative holding level');
  return type === 'source' ? zero() : goldFromGBRatio(activeLevel * (type === 'law' ? 1n : 2n), 3n);
}
export function virtualGuildRevenue15(activeSourceLevel: bigint): GoldUnits {
  if (activeSourceLevel < 0n) throw new Error('Negative Source level');
  return goldFromGBRatio((activeSourceLevel > 4n ? activeSourceLevel - 4n : 0n) * 2n, 3n);
}
export type HoldingGroup15 = {
  key: string;
  realmId: string;
  provinceId: string;
  type: Holding['type'];
  activeLevel: bigint;
  records: { id: string; sourceId: string; level: number; activeLevel: number }[];
};
/** Stable identity of a realm's same-type holdings in one province (the group key). */
export const holdingGroupKey15 = (h: Pick<Holding, 'realmId' | 'provinceId' | 'type'>) =>
  JSON.stringify([h.realmId, h.provinceId, h.type]);
/** Groups of a deeply frozen holdings list, by identity: the list cannot change, so neither can
 * its groups. They are frozen as well; every caller only filters and reads them. */
const frozenHoldingGroups15 = new WeakMap<readonly Holding[], HoldingGroup15[]>();
/** The private shadow of a full Court replay mutates one list in place. Compare all
 * grouping inputs (including current suppression) on every read. No session or load
 * can reuse the shadow, and ordinary mutable callers continue to get fresh results. */
type ReplayHolding15 = Pick<Holding, 'id' | 'sourceId' | 'provinceId' | 'realmId' | 'type' | 'level'> &
  { active: number };
const replayGroups15 = new WeakMap<readonly Holding[], {
  inputs: ReplayHolding15[];
  groups: HoldingGroup15[];
} | null>();
export function trackReplayHoldings15(holdings: readonly Holding[]) {
  replayGroups15.set(holdings, null);
}
export function economicHoldingGroups15(holdings: readonly Holding[]): HoldingGroup15[] {
  if (!isImmutableData(holdings)) {
    const prior = replayGroups15.get(holdings);
    if (prior === undefined) return holdingGroups15(holdings);
    if (prior && prior.inputs.length === holdings.length && prior.inputs.every((v, i) => {
      const h = holdings[i]!;
      return v.id === h.id && v.sourceId === h.sourceId && v.provinceId === h.provinceId &&
        v.realmId === h.realmId && v.type === h.type && Object.is(v.level, h.level) &&
        v.active === activeHoldingLevel15(h);
    })) return prior.groups;
    const groups = freezeData(holdingGroups15(holdings));
    const inputs = holdings.map((h) => ({
      id: h.id, sourceId: h.sourceId, provinceId: h.provinceId, realmId: h.realmId,
      type: h.type, level: h.level, active: activeHoldingLevel15(h),
    }));
    replayGroups15.set(holdings, { inputs, groups });
    return groups;
  }
  let groups = frozenHoldingGroups15.get(holdings);
  if (!groups) frozenHoldingGroups15.set(holdings, (groups = freezeData(holdingGroups15(holdings))));
  return groups;
}
function holdingGroups15(holdings: readonly Holding[]): HoldingGroup15[] {
  const groups = new Map<string, HoldingGroup15>(),
    seen = new Set<string>();
  for (const h of holdings) {
    if (seen.has(h.id)) throw new Error(`Duplicate holding identity ${h.id}`);
    seen.add(h.id);
    level(h.level);
    const key = holdingGroupKey15(h);
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        realmId: h.realmId,
        provinceId: h.provinceId,
        type: h.type,
        activeLevel: 0n,
        records: [],
      };
      groups.set(key, g);
    }
    const active = activeHoldingLevel15(h);
    g.activeLevel += BigInt(active);
    g.records.push({ id: h.id, sourceId: h.sourceId ?? h.id, level: h.level, activeLevel: active });
  }
  return [...groups.values()]
    .sort((a, b) => cmp(a.key, b.key))
    .map((g) => ({ ...g, records: g.records.sort((a, b) => cmp(a.id, b.id)) }));
}
/** Future bilateral-contract amount interface. This quote grants no route/capacity or revenue. */
export type TradeEndpointQuote15 = {
  groupKey: string;
  realmId: string;
  sourceIds: string[];
  seasonalShare: GoldUnits;
  status: 'quote-only';
};
export function tradeEndpointQuote15(group: HoldingGroup15): TradeEndpointQuote15 {
  if (group.type !== 'guild' || group.activeLevel <= 0n)
    throw new Error('Requires a positive real Guild group');
  return {
    groupKey: group.key,
    realmId: group.realmId,
    sourceIds: group.records.map((r) => r.sourceId),
    seasonalShare: goldFromGBRatio(group.activeLevel, 2n),
    status: 'quote-only',
  };
}
export type InfrastructurePrice15 = {
  id: string;
  realmId: string;
  kind: 'road' | 'bridge' | 'palace' | 'other';
  sourceIds: string[];
  reference: string;
  seasonalUpkeep: GoldUnits | null;
  /** Optional actual funded portion; does not hide the full infrastructure obligation. */
  administrateBase?: GoldUnits;
  evidence: 'verified-existing' | 'recorded-contract' | 'unclassified' | 'hypothetical';
  paid: boolean;
  supported: boolean;
};
export type Commitment15 = {
  id: string;
  realmId: string;
  sourceIds: string[];
  reference: string;
  amount: GoldUnits;
  status: 'outstanding' | 'reserved' | 'already-paid';
};
export type EconomicOptions15 = {
  /** Read-only cash planning may omit the unrelated RP/payroll display companion. */
  includeRegency?: boolean;
  regencyPayroll?: readonly { realmId: string; allocations: PayrollSelection15[] }[];
  overlays?: CharacterOverlays35;
  taxModifiers?: readonly { provinceId: string; amount: GoldUnits; authorizationId: string }[];
  /** Explicit derived cost projection; does not change the legacy court-tier save schema. */
  courtLevels?: readonly { realmId: string; level: number; sourceId: string }[];
  infrastructure?: readonly InfrastructurePrice15[];
  commitments?: readonly Commitment15[];
  administrate?: readonly {
    realmId: string;
    characterId: string;
    die?: number;
    alreadyApplied?: boolean;
  }[];
};
export type EconomicDiagnostic15 = {
  code: string;
  realmId: string;
  sourceIds: string[];
  detail: string;
};
export type EconomicLine15 = {
  key: string;
  realmId: string;
  stream: string;
  direction: 'income' | 'expense';
  sourceIds: string[];
  assetIds: string[];
  amount: GoldUnits | null;
  waiver: GoldUnits;
  reduction: GoldUnits;
  quotedPayment: GoldUnits | null;
  unfundedQuote: GoldUnits | null;
  counterparty: string | null;
  status: 'priced' | 'conditional' | 'unclassified' | 'hypothetical' | 'already-paid';
  note: string;
};
export type AdministrateQuote15 = {
  realmId: string;
  characterId: string | null;
  eligibleBase: GoldUnits;
  dcUnits: GoldUnits;
  modifier: number | null;
  die: number | null;
  potentialSaving: GoldUnits;
  discount: GoldUnits;
  eligible: boolean;
  success: boolean | null;
  reason: string;
  allocations: { key: string; reduction: GoldUnits }[];
};
export type EligibleInfrastructureCost15 = {
  key: string;
  amount: GoldUnits;
  kind: 'fort' | 'road' | 'bridge' | 'palace';
};
export type EconomicForecast15 = {
  /** RP projection is separate from the preserved all-GB cash comparison. */
  regency:
    | null
    | (ReturnType<typeof regencyForecast15> & {
        payroll: ReturnType<typeof regencyPayrollQuote15>;
        projectedRPAfterSelectedOperations: ReturnType<typeof regencyPoints> | null;
        projectedClosingAfterRecordedPayroll: GoldUnits | null;
      });
  kind: 'birthright-1.5-forecast';
  realmId: string;
  turn: number;
  accounting: 'ordinary' | 'inactive' | 'event-controller' | 'eliminated' | 'assimilated';
  openingTreasury: GoldUnits;
  lines: EconomicLine15[];
  diagnostics: EconomicDiagnostic15[];
  income: {
    province: GoldUnits;
    law: GoldUnits;
    guild: GoldUnits;
    temple: GoldUnits;
    virtualGuild: GoldUnits;
    ports: GoldUnits;
    contracted: GoldUnits;
    ordinary: GoldUnits;
  };
  conditional: {
    virtualGuild: GoldUnits;
    virtualMaximum: GoldUnits;
    handlerIds: string[];
    unpaidIncomingContracts: GoldUnits;
    unpricedSourceIds: string[];
  };
  expenses: {
    militaryGross: GoldUnits;
    npcPayrollWaiver: GoldUnits;
    militaryPayable: GoldUnits;
    forts: GoldUnits;
    court: GoldUnits;
    infrastructure: GoldUnits;
    occupation: GoldUnits;
    commitments: GoldUnits;
    transfers: GoldUnits;
    gross: GoldUnits;
    reductions: GoldUnits;
    payable: GoldUnits;
  };
  administrate: AdministrateQuote15;
  result: null | {
    income: GoldUnits;
    netOperating: GoldUnits;
    projectedClosing: GoldUnits;
    cashAfterQuotedTransfersAndOtherBills: GoldUnits;
    unfundedObligations: GoldUnits;
    unfundedTransfers: GoldUnits;
    otherCashShortfall: GoldUnits;
  };
};

/** Largest-remainder apportionment, exact ticks and stable ties; never per-record money rounding. */
function apportion(
  total: GoldUnits,
  weights: readonly { key: string; amount: GoldUnits }[],
): Map<string, GoldUnits> {
  const denominator = sum(weights.map((w) => nonnegative(w.amount)));
  if (total < 0n || total > denominator) throw new Error('Invalid allocation total');
  const rows = weights.map((w) => ({
    key: w.key,
    amount: denominator ? (total * w.amount) / denominator : 0n,
    remainder: denominator ? (total * w.amount) % denominator : 0n,
  }));
  let rest = total - rows.reduce((n, r) => n + r.amount, 0n);
  rows.sort((a, b) =>
    a.remainder === b.remainder ? cmp(a.key, b.key) : a.remainder > b.remainder ? -1 : 1,
  );
  for (const row of rows)
    if (rest > 0n) {
      row.amount++;
      rest--;
    }
  return new Map(rows.map((r) => [r.key, goldUnits(r.amount)]));
}
function quoteAdministrate(
  state: Birthright15Campaign,
  scenario: Scenario,
  bundle: CharacterOverlays35 | null,
  realmId: string,
  costs: readonly EligibleInfrastructureCost15[],
  nomination?: { characterId: string; die?: number; alreadyApplied?: boolean },
): AdministrateQuote15 {
  if (costs.some((c) => !['fort', 'road', 'bridge', 'palace'].includes(c.kind)))
    throw new Error('Administrate excludes this expense category');
  const base = sum(costs.map((c) => nonnegative(c.amount))),
    potential = goldFromGB(base / (4n * GOLD_UNITS_PER_GB));
  const result: AdministrateQuote15 = {
    realmId,
    characterId: nomination?.characterId ?? null,
    eligibleBase: base,
    dcUnits: goldUnits(10n * GOLD_UNITS_PER_GB + base),
    modifier: null,
    die: nomination?.die ?? null,
    potentialSaving: potential,
    discount: zero(),
    eligible: false,
    success: null,
    reason: 'no-nominated-reviewed-actor',
    allocations: [],
  };
  if (
    nomination?.die !== undefined &&
    (!Number.isInteger(nomination.die) || nomination.die < 1 || nomination.die > 20)
  )
    throw new Error('Administrate requires a d20 result');
  if (!nomination || !bundle?.characters) return result;
  const actor = characterActor35(bundle, scenario, state, realmId, nomination.characterId);
  if (!actor.eligible) return { ...result, reason: actor.reason };
  const modifier = skillCheck35(
    character35(bundle.characters, nomination.characterId, state),
    'administrate',
  )?.total;
  if (modifier === undefined || !Number.isSafeInteger(modifier * 2))
    return { ...result, reason: 'missing-reviewed-modifier' };
  result.modifier = modifier;
  result.eligible = true;
  if (nomination.alreadyApplied) return { ...result, reason: 'already-applied-this-season' };
  if (nomination.die === undefined) return { ...result, reason: 'check-not-rolled' };
  result.success =
    BigInt(nomination.die) * GOLD_UNITS_PER_GB + BigInt(modifier * 2) * (GOLD_UNITS_PER_GB / 2n) >=
    result.dcUnits;
  result.reason = result.success ? 'successful-quote' : 'failed-quote';
  if (result.success) {
    result.discount = potential;
    result.allocations = [...apportion(potential, costs)].map(([key, reduction]) => ({
      key,
      reduction,
    }));
  }
  return result;
}
export function administrateQuote15(
  state: Birthright15Campaign,
  scenario: Scenario,
  bundle: CharacterOverlays35 | null,
  realmId: string,
  costs: readonly EligibleInfrastructureCost15[],
  nomination?: { characterId: string; die?: number; alreadyApplied?: boolean },
): AdministrateQuote15 {
  return administrateQuotes15(state, scenario, bundle, [{ realmId, costs, nomination }])[0]!;
}
/** One validated context for a seasonal batch; every quote uses the same existing rule calculation. */
export function administrateQuotes15(
  state: Birthright15Campaign,
  scenario: Scenario,
  bundle: CharacterOverlays35 | null,
  requests: readonly {
    realmId: string;
    costs: readonly EligibleInfrastructureCost15[];
    nomination?: { characterId: string; die?: number; alreadyApplied?: boolean };
  }[],
): AdministrateQuote15[] {
  assertContext(state, scenario, { ...(bundle ? { overlays: bundle } : {}) });
  if (new Set(requests.map((r) => r.realmId)).size !== requests.length)
    throw new Error('Duplicate Administrate domain identity');
  return requests.map(({ realmId, costs, nomination }) => {
    if (new Set(costs.map((c) => c.key)).size !== costs.length)
      throw new Error('Duplicate Administrate cost identity');
    return quoteAdministrate(state, scenario, bundle, realmId, costs, nomination);
  });
}

function assertContext(
  state: Birthright15Campaign,
  scenario: Scenario,
  options: EconomicOptions15,
) {
  const rules = domainRulesOf(state);
  if (rules.id !== 'birthright-1.5')
    throw new Error('Birthright 1.5 forecasting requires its explicit domain-rules identity');
  if (state.scenarioId !== scenario.id || state.scenarioFingerprint !== scenario.fingerprint)
    throw new Error('Forecast scenario identity mismatch');
  if (options.overlays || rules.overlays.characters || rules.overlays.handlers)
    validateCharacterOverlays35(
      options.overlays ?? { characters: null, handlers: null },
      scenario,
      rules.overlays,
    );
  for (const r of state.realms) nonnegative(r.treasury);
  const realms = new Set(state.realms.map((r) => r.id));
  for (const [name, rows, key] of [
    ['tax modifiers', options.taxModifiers ?? [], 'provinceId'],
    ['court levels', options.courtLevels ?? [], 'realmId'],
    ['infrastructure', options.infrastructure ?? [], 'id'],
    ['commitments', options.commitments ?? [], 'id'],
    ['Administrate nominations', options.administrate ?? [], 'realmId'],
    ['RP payroll plans', options.regencyPayroll ?? [], 'realmId'],
  ] as const) {
    const ids = rows.map((r) => (r as unknown as Record<string, string>)[key]);
    if (new Set(ids).size !== ids.length) throw new Error(`Duplicate ${name}`);
  }
  for (const c of [...(options.infrastructure ?? []), ...(options.commitments ?? [])]) {
    if (!realms.has(c.realmId) || !c.id || !c.reference || !c.sourceIds.length)
      throw new Error('Priced facts require an owner, identity and source reference');
  }
  for (const c of options.commitments ?? []) nonnegative(c.amount);
  for (const c of options.infrastructure ?? [])
    if (c.seasonalUpkeep !== null) {
      nonnegative(c.seasonalUpkeep);
      if (c.administrateBase !== undefined && nonnegative(c.administrateBase) > c.seasonalUpkeep)
        throw new Error('Administrate base exceeds the real infrastructure obligation');
    }
  const commitmentIds = new Set((options.commitments ?? []).map((c) => c.id));
  if ((options.infrastructure ?? []).some((i) => commitmentIds.has(i.id)))
    throw new Error('Infrastructure duplicates a committed bill');
  for (const c of options.courtLevels ?? [])
    if (!realms.has(c.realmId) || !c.sourceId)
      throw new Error('Derived court requires its domain/source identity');
  for (const t of options.taxModifiers ?? [])
    if (!t.authorizationId || !state.provinces.some((p) => p.id === t.provinceId))
      throw new Error('Tax modifier requires an existing province and authorization');
}

export function economicForecasts15(
  state: Birthright15Campaign,
  scenario: Scenario,
  options: EconomicOptions15 = {},
): EconomicForecast15[] {
  return forecastRows15(state, scenario, forecastInputs15(state, scenario, options));
}

/** One synchronous decision only. The caller may advance the selector/RNG, but must
 * discard this reader before any economic input changes. No state-keyed cache:
 * replay also uses this reader on the private, mutable Court shadow. */
export function npcDecisionForecast15(
  state: Birthright15Campaign,
  scenario: Scenario,
  overlays: CharacterOverlays35,
) {
  let inputs: ReturnType<typeof forecastInputs15> | undefined;
  const rows = new Map<string, EconomicForecast15>();
  return (realmId: string) => {
    if (!rows.has(realmId)) {
      inputs ??= forecastInputs15(state, scenario, { overlays, includeRegency: false });
      // Only a participant needs transfer settlement. Bilateral trade still
      // inspects the whole world even when a single row is requested.
      for (const row of forecastRows15(state, scenario, inputs, realmId))
        rows.set(row.realmId, row);
    }
    const row = rows.get(realmId);
    if (!row) throw Error(`Unknown economic domain ${realmId}`);
    return row;
  };
}
export function npcOperatingForecast15(
  state: Birthright15Campaign,
  scenario: Scenario,
  overlays: CharacterOverlays35,
  realmId: string,
): EconomicForecast15 {
  return npcDecisionForecast15(state, scenario, overlays)(realmId);
}
function holdingGroupsByRealm15(groups: readonly HoldingGroup15[]) {
  const byRealm = new Map<string, HoldingGroup15[]>();
  for (const group of groups) {
    const list = byRealm.get(group.realmId);
    if (list) list.push(group);
    else byRealm.set(group.realmId, [group]);
  }
  return byRealm;
}
function forecastInputs15(
  state: Birthright15Campaign,
  scenario: Scenario,
  options: EconomicOptions15,
) {
  if (state.courtActions15?.state.politics && options.taxModifiers?.length)
    throw new Error('Persistent political tax modifiers cannot be replaced by forecast overrides');
  if (state.courtActions15) {
    if (options.courtLevels)
      throw new Error('Actual court state cannot be replaced by hypothetical Court levels');
    const costs = courtCostProjection15(state);
    options = {
      ...options,
      courtLevels: costs.courtLevels,
      infrastructure: [...costs.infrastructure, ...(options.infrastructure ?? [])],
    };
  }
  assertContext(state, scenario, options);
  const groups = economicHoldingGroups15(state.holdings);
  const groupsByRealm = frozenLookup(groups, holdingGroupsByRealm15) ?? holdingGroupsByRealm15(groups);
  // Province owners by ID, once per forecast instead of one scan per road/group and domain.
  const provinceOwners = new Map<string, Set<string>>();
  for (const p of state.provinces) {
    const owners = provinceOwners.get(p.id);
    if (owners) owners.add(p.owner);
    else provinceOwners.set(p.id, new Set([p.owner]));
  }
  return { options, groupsByRealm, provinceOwners, inspect: contractReader15(state, scenario, groups) };
}
function forecastRows15(
  state: Birthright15Campaign,
  scenario: Scenario,
  { options, groupsByRealm, provinceOwners, inspect }: ReturnType<typeof forecastInputs15>,
  onlyRealm?: string,
): EconomicForecast15[] {
  const seen = new Set<string>(),
    all: EconomicForecast15[] = [];
  const requested = onlyRealm === undefined ? undefined : new Set([onlyRealm]);
  if (requested && state.tributes?.some(t => requested.has(t.payer) || requested.has(t.recipient))) {
    for (const t of state.tributes) {
      requested.add(t.payer);
      requested.add(t.recipient);
    }
  }
  const realms = state.realms.filter(r => !requested || requested.has(r.id))
    .sort((a, b) => cmp(a.id, b.id));
  for (const realm of realms) {
    const def = findById(scenario.realms, realm.id);
    if (!def) throw new Error(`Unknown forecast realm ${realm.id}`);
    const accounting = economicAccountKind15(realm, scenario, state);
    const lines: EconomicLine15[] = [],
      diagnostics: EconomicDiagnostic15[] = [],
      adminCosts: EligibleInfrastructureCost15[] = [];
    const diagnostic = (code: string, sourceIds: string[], detail: string) =>
      diagnostics.push({ code, realmId: realm.id, sourceIds, detail });
    function line(
      stream: string,
      direction: 'income' | 'expense',
      assetIds: string[],
      sourceIds: string[],
      amount: GoldUnits | null,
      status: EconomicLine15['status'] = 'priced',
      note = '',
    ): EconomicLine15 {
      const key = JSON.stringify([state.turn, realm.id, direction, stream, assetIds]);
      if (seen.has(key)) throw new Error('Duplicate forecast source/stream identity');
      seen.add(key);
      const row: EconomicLine15 = {
        key,
        realmId: realm.id,
        stream,
        direction,
        sourceIds: [...sourceIds],
        assetIds: [...assetIds],
        amount,
        waiver: zero(),
        reduction: zero(),
        quotedPayment: null,
        unfundedQuote: null,
        counterparty: null,
        status,
        note,
      };
      lines.push(row);
      return row;
    }
    const income = {
      province: zero(),
      law: zero(),
      guild: zero(),
      temple: zero(),
      virtualGuild: zero(),
      ports: zero(),
      contracted: zero(),
      ordinary: zero(),
    };
    let virtualMaximum = zero(),
      conditionalVirtual = zero();
    // Only actual rulers and explicitly appointed live lieutenants are considered.
    // All qualification/authorization decisions remain in the completed character selectors.
    let handlerIds = [
      ...new Set([
        realm.regentId ?? def.regent.id,
        ...(state.characters ?? [])
          .filter((c) => c.realmId === realm.id && c.role === 'lieutenant' && c.regentId)
          .map((c) => c.regentId!),
      ]),
    ]
      .filter(
        (id) =>
          options.overlays &&
          sourceHandler35(options.overlays, scenario, state, realm.id, id).eligible,
      )
      .sort(cmp);
    if (state.courtActions15?.state.commerce && options.overlays) {
      const selected = activeSourceHandler15(state, scenario, options.overlays, realm.id);
      handlerIds = selected ? [selected] : [];
    }
    for (const p of state.provinces)
      if (provinceController(p) === realm.id) {
        const policy = state.courtActions15?.state.politics?.taxes.find(
            (t) => t.provinceId === p.id,
          ),
          modifier =
            options.taxModifiers?.find((t) => t.provinceId === p.id) ??
            (policy
              ? {
                  amount: goldUnits(BigInt(policy.modifier) * 120n),
                  authorizationId: policy.orderId,
                }
              : undefined),
          politicalTax = state.courtActions15?.state.politics
            ? provinceTaxQuote15(state, p.id, scenario)
            : undefined,
          baseAmount = politicalTax
            ? politicalTax.amount
            : taxableBy(p, realm.id)
              ? provinceRevenue15(p.level, modifier?.amount)
              : zero();
        const eventIncome = campaignMagicIncome15(state, p.id, 'province', baseAmount), amount = eventIncome.amount;
        income.province = goldUnits(income.province + amount);
        line(
          'province',
          'income',
          [p.id],
          [p.sourceId ?? p.id, ...(modifier ? [modifier.authorizationId] : []), ...eventIncome.effectIds],
          amount,
          'priced',
          politicalTax && !['not-occupied', 'funded'].includes(politicalTax.occupationStatus)
            ? `Occupation income withheld: ${politicalTax.occupationStatus}`
            : politicalTax?.adjustedForChangedLevel
              ? 'Current population bounds applied; original signed tax policy retained'
              : taxableBy(p, realm.id)
                ? 'P plus explicitly authorized modifier'
                : 'No current taxable entitlement',
        );
      }
    for (const g of groupsByRealm.get(realm.id) ?? []) {
      if (!provinceOwners.has(g.provinceId))
        throw new Error('Holding group requires an existing province');
      const assets = g.records.map((r) => r.id),
        sources = g.records.map((r) => r.sourceId);
      const eventIncome = campaignMagicIncome15(state, g.provinceId, g.type, holdingRevenue15(g.type, g.activeLevel), g.activeLevel), amount = eventIncome.amount;
      line(
        g.type,
        'income',
        assets,
        [...sources, ...eventIncome.effectIds],
        amount,
        'priced',
        `Aggregated active level ${g.activeLevel}; inactive records retained`,
      );
      if (g.type !== 'source') income[g.type] = goldUnits(income[g.type] + amount);
      else {
        const possible = virtualGuildRevenue15(g.activeLevel);
        virtualMaximum = goldUnits(virtualMaximum + possible);
        const qualified = handlerIds.length > 0;
        line(
          'virtual-guild',
          'income',
          assets,
          sources,
          possible,
          qualified ? 'priced' : 'conditional',
          qualified
            ? `Qualified named actor ${handlerIds[0]}`
            : 'No currently approved same-domain handler; not credited',
        );
        if (qualified) income.virtualGuild = goldUnits(income.virtualGuild + possible);
        else conditionalVirtual = goldUnits(conditionalVirtual + possible);
      }
    }
    for (const port of state.ports ?? [])
      if (port.realmId === realm.id) {
        const p = state.provinces.find((p) => p.id === port.provinceId);
        if (!p) throw new Error('Port requires its existing province');
        // Occupy Own keeps the sovereign's port; only foreign occupation or rebellion stop it.
        const amount =
          (p.occupiedBy && p.occupiedBy !== p.owner) || p.contested
            ? zero()
            : goldFromGBRatio(level(p.level), port.kind === 'river-port' ? 2n : 1n);
        income.ports = goldUnits(income.ports + amount);
        line('port', 'income', [port.id], [port.sourceId], amount);
      }
    for (const route of state.tradeRoutes.filter(
      (r) => r.realmId === realm.id || r.contract15?.owners.includes(realm.id),
    )) {
      if (route.contract15) {
        let quote;
        try {
          quote = inspect(route);
        } catch {
          quote = { eligible: false, reason: 'Current real endpoint is missing', shares: [] };
        }
        const amount = goldUnits(
          quote.shares.filter((s) => s.realmId === realm.id).reduce((n, s) => n + s.amount, 0n),
        );
        income.contracted = goldUnits(income.contracted + amount);
        line(
          'trade-contract',
          'income',
          [route.id],
          [route.id, route.guildId!, route.contract15.otherGuildId],
          amount,
          'priced',
          quote.reason,
        );
        continue;
      }
      line(
        'trade-contract',
        'income',
        [route.id],
        [route.id],
        null,
        'unclassified',
        'Legacy route lacks the approved bilateral contract/transport/reservation evidence',
      );
      diagnostic(
        'trade-contract-unresolved',
        [route.id],
        'No speculative route income or trade RP is credited.',
      );
    }
    const expenses = {
      militaryGross: zero(),
      npcPayrollWaiver: zero(),
      militaryPayable: zero(),
      forts: zero(),
      court: zero(),
      infrastructure: zero(),
      occupation: zero(),
      commitments: zero(),
      transfers: zero(),
      gross: zero(),
      reductions: zero(),
      payable: zero(),
    };
    const waived = npcPayrollExempt(state, scenario, realm.id);
    for (const army of state.armies.filter((a) => a.realmId === realm.id))
      for (const unit of army.units) {
        const profile = findById(scenario.units, unit.type),
          sourceIds = [unit.sourceId ?? unit.id, unit.type];
        if (!profile) {
          line(
            'military',
            'expense',
            [unit.id],
            sourceIds,
            null,
            'unclassified',
            'Unit profile missing',
          );
          diagnostic(
            'unit-upkeep-missing',
            sourceIds,
            'No muster-based replacement or invented zero price.',
          );
          continue;
        }
        const amount = nonnegative(goldFromLegacyGB(militaryUpkeepGB15(profile, unit))),
          row = line(
            'military',
            'expense',
            [unit.id],
            sourceIds,
            amount,
            'priced',
            `${completedMonster15(unit) ? 'Monster completion v1' : 'Native profile'} ${profile.id}; payable owner ${army.realmId}`,
          );
        expenses.militaryGross = goldUnits(expenses.militaryGross + amount);
        if (waived && !completedMonster15(unit)) {
          row.waiver = amount;
          expenses.npcPayrollWaiver = goldUnits(expenses.npcPayrollWaiver + amount);
        }
        if (profile.pc && amount === 0n && (profile.pc.race === 'monster' || profile.pc.icon > 24))
          diagnostic(
            'costless-monster-profile',
            sourceIds,
            'Recorded zero native upkeep; uncertain profile, not an inferred general monster exemption.',
          );
        if (!profile.pc)
          diagnostic(
            'non-native-unit-profile',
            sourceIds,
            'Using the represented static profile, not claiming a recovered Sierra price.',
          );
        if (unit.payroll === 'regency' || unit.payroll === 'unpaid')
          diagnostic(
            'payroll-allocation-not-executed',
            sourceIds,
            'Gross obligation retained; RP funding/default execution belongs to later increments.',
          );
      }
    expenses.militaryPayable = goldUnits(expenses.militaryGross - expenses.npcPayrollWaiver);
    for (const fort of state.fortifications ?? [])
      if (fort.realmId === realm.id) {
        const supported = fort.level > 0 && fort.supported !== false,
          amount = supported ? goldFromGB(1n) : zero();
        const row = line(
          'fort',
          'expense',
          [fort.id],
          [fort.sourceId ?? fort.id],
          amount,
          'priced',
          supported
            ? 'One supported asset, independent of level'
            : 'No supported active asset obligation',
        );
        expenses.forts = goldUnits(expenses.forts + amount);
        if (supported) adminCosts.push({ key: row.key, amount, kind: 'fort' });
      }
    if (state.fortifications === undefined)
      for (const p of state.provinces.filter(
        (p) => (p.fortOwner ?? p.owner) === realm.id && p.fort > 0,
      ))
        diagnostic(
          'fort-identity-missing',
          [p.id],
          'Province fort summary is not an independently identified supported asset; no duplicate fort bill invented.',
        );
    const court = options.courtLevels?.find((c) => c.realmId === realm.id);
    expenses.court = courtUpkeep15(court?.level ?? realm.court ?? 1);
    line(
      'court',
      'expense',
      [realm.id],
      [court?.sourceId ?? realm.id],
      expenses.court,
      'priced',
      court
        ? 'Explicit derived court-cost projection; no progression/extra actions granted'
        : 'Current derived court, opening tier 1 maps to 1',
    );
    // GAMEMAP.CPP domain_maint adds cOccupiedProv, which also counts Occupy Own provinces.
    for (const p of state.provinces.filter((p) => p.occupiedBy === realm.id)) {
      const amount = goldFromGB(1n);
      expenses.occupation = goldUnits(expenses.occupation + amount);
      line(
        'occupation',
        'expense',
        [p.id],
        [p.sourceId ?? p.id],
        amount,
        'priced',
        p.owner === realm.id
          ? 'Own-province occupation support (CD §117); unpaid support ends the occupation'
          : 'Existing foreign occupation obligation; no new suppression order',
      );
    }
    for (const c of state.characters ?? [])
      if (c.realmId === realm.id && c.role === 'lieutenant') {
        if (c.salary === undefined) {
          diagnostic(
            'lieutenant-salary-unknown',
            [c.sourceId],
            'No recorded salary amount; no invented obligation.',
          );
          continue;
        }
        const amount = nonnegative(c.salary);
        expenses.commitments = goldUnits(expenses.commitments + amount);
        line('lieutenant-salary', 'expense', [c.id], [c.sourceId], amount);
      }
    for (const c of options.commitments ?? [])
      if (c.realmId === realm.id) {
        if (
          (state.tributes ?? []).some((t) => t.id === c.id) ||
          (state.characters ?? []).some((ch) => ch.id === c.id) ||
          (state.fortifications ?? []).some((f) => f.id === c.id)
        )
          throw new Error('Commitment duplicates an existing obligation');
        line(
          'commitment',
          'expense',
          [c.id],
          c.sourceIds,
          c.amount,
          c.status === 'already-paid' ? 'already-paid' : 'priced',
          c.reference,
        );
        if (c.status !== 'already-paid')
          expenses.commitments = goldUnits(expenses.commitments + c.amount);
      }
    for (const i of options.infrastructure ?? [])
      if (i.realmId === realm.id) {
        if ((state.fortifications ?? []).some((f) => f.id === i.id))
          throw new Error('Infrastructure duplicates a fort asset');
        if ((state.ports ?? []).some((p) => p.id === i.id || i.sourceIds.includes(p.sourceId)))
          throw new Error('Ordinary ports have no separate maintenance fee');
        const represented = ['verified-existing', 'recorded-contract'].includes(i.evidence),
          priced = represented && i.paid && i.supported && i.seasonalUpkeep !== null;
        const status =
          i.evidence === 'hypothetical' ? 'hypothetical' : priced ? 'priced' : 'unclassified';
        const row = line(
          'infrastructure',
          'expense',
          [i.id],
          i.sourceIds,
          i.seasonalUpkeep,
          status,
          i.reference,
        );
        if (priced) {
          const amount = i.seasonalUpkeep!;
          expenses.infrastructure = goldUnits(expenses.infrastructure + amount);
          if (i.kind !== 'other')
            adminCosts.push({ key: row.key, amount: i.administrateBase ?? amount, kind: i.kind });
        } else
          diagnostic(
            `infrastructure-${status}`,
            i.sourceIds,
            'Only separately priced, paid, supported and represented infrastructure enters ordinary expenses.',
          );
      }
    for (const road of state.roads ?? [])
      if (
        provinceOwners.get(road.from)?.has(realm.id) &&
        !(options.infrastructure ?? []).some(
          (i) =>
            i.realmId === realm.id &&
            i.sourceIds.includes(road.from) &&
            i.sourceIds.includes(road.to),
        )
      )
        diagnostic(
          'road-upkeep-unpriced',
          [road.from, road.to],
          'An edge has no recorded maintenance price/payer proof; no bill inferred.',
        );
    const admin = quoteAdministrate(
      state,
      scenario,
      options.overlays ?? null,
      realm.id,
      adminCosts,
      options.administrate?.find((a) => a.realmId === realm.id),
    );
    for (const allocation of admin.allocations)
      lines.find((l) => l.key === allocation.key)!.reduction = allocation.reduction;
    expenses.reductions = admin.discount;
    expenses.gross = sum([
      expenses.militaryGross,
      expenses.forts,
      expenses.court,
      expenses.infrastructure,
      expenses.occupation,
      expenses.commitments,
    ]);
    expenses.payable = goldUnits(expenses.gross - expenses.npcPayrollWaiver - expenses.reductions);
    income.ordinary = sum([
      income.province,
      income.law,
      income.guild,
      income.temple,
      income.virtualGuild,
      income.ports,
    ]);
    all.push({
      regency: null,
      kind: 'birthright-1.5-forecast',
      realmId: realm.id,
      turn: state.turn,
      accounting,
      openingTreasury: realm.treasury,
      lines,
      diagnostics,
      income,
      conditional: {
        virtualGuild: conditionalVirtual,
        virtualMaximum,
        handlerIds,
        unpaidIncomingContracts: zero(),
        unpricedSourceIds: [
          ...new Set([
            ...lines.filter((l) => l.status === 'unclassified').flatMap((l) => l.sourceIds),
            ...diagnostics
              .filter((d) => /unknown|missing|unpriced/.test(d.code))
              .flatMap((d) => d.sourceIds),
          ]),
        ].sort(cmp),
      },
      expenses,
      administrate: admin,
      result: null,
    });
  }
  // Recorded transfers: forecast available funding once, before incoming transfers.
  // No empty reciprocal promises, same-boundary relay or duplicated credits.
  const byRealm = new Map(all.map((r) => [r.realmId, r])),
    validRealm = (id: string) => byRealm.has(id) || (requested && state.realms.some(r => r.id === id)),
    transferIds = new Set<string>();
  for (const t of state.tributes ?? []) {
    if (
      transferIds.has(t.id) ||
      t.payer === t.recipient ||
      !validRealm(t.payer) ||
      !validRealm(t.recipient)
    )
      throw new Error('Invalid recorded transfer identity');
    transferIds.add(t.id);
    nonnegative(t.amount);
  }
  for (const payer of all) {
    const transfers = (state.tributes ?? [])
      .filter((t) => t.payer === payer.realmId)
      .sort((a, b) => cmp(a.id, b.id));
    const active = transfers.filter(
      (t) => payer.accounting === 'ordinary' && byRealm.get(t.recipient)!.accounting === 'ordinary',
    );
    const reserved = sum(
      (options.commitments ?? [])
        .filter((c) => c.realmId === payer.realmId && c.status === 'reserved')
        .map((c) => c.amount),
    );
    const due = sum(active.map((t) => t.amount)),
      available = positive(payer.openingTreasury + payer.income.ordinary - reserved),
      funding = apportion(
        goldUnits(available < due ? available : due),
        active.map((t) => ({ key: t.id, amount: t.amount })),
      );
    for (const t of transfers) {
      const recipient = byRealm.get(t.recipient)!,
        paid = funding.get(t.id) ?? zero(),
        valid = active.includes(t);
      const key = JSON.stringify([state.turn, t.payer, 'transfer', t.id]);
      const base = {
        sourceIds: [t.id],
        assetIds: [t.id],
        waiver: zero(),
        reduction: zero(),
        quotedPayment: paid,
        unfundedQuote: goldUnits(t.amount - paid),
        status: valid ? ('priced' as const) : ('unclassified' as const),
        note: 'Read-only funding quote; incoming same-boundary transfers cannot relay. No payment recorded.',
      };
      payer.lines.push({
        ...base,
        key,
        realmId: t.payer,
        direction: 'expense',
        stream: 'contract-transfer',
        amount: t.amount,
        counterparty: t.recipient,
      });
      recipient.lines.push({
        ...base,
        key: JSON.stringify([state.turn, t.recipient, 'transfer-in', t.id]),
        realmId: t.recipient,
        direction: 'income',
        stream: 'contract-transfer',
        amount: paid,
        counterparty: t.payer,
      });
      if (valid) {
        payer.expenses.transfers = goldUnits(payer.expenses.transfers + t.amount);
        recipient.income.contracted = goldUnits(recipient.income.contracted + paid);
        recipient.conditional.unpaidIncomingContracts = goldUnits(
          recipient.conditional.unpaidIncomingContracts + t.amount - paid,
        );
      } else
        payer.diagnostics.push({
          code: 'transfer-outside-ordinary-accounting',
          realmId: payer.realmId,
          sourceIds: [t.id],
          detail: 'Inactive/special controller transfer is not an ordinary entitlement.',
        });
    }
  }
  for (const row of all) {
    row.conditional.unpricedSourceIds = [
      ...new Set([
        ...row.conditional.unpricedSourceIds,
        ...row.lines.filter((l) => l.status === 'unclassified').flatMap((l) => l.sourceIds),
      ]),
    ].sort(cmp);
    const ownBills = row.expenses.payable;
    row.expenses.gross = goldUnits(row.expenses.gross + row.expenses.transfers);
    row.expenses.payable = goldUnits(row.expenses.payable + row.expenses.transfers);
    if (row.accounting !== 'ordinary') continue;
    const paidOut = sum(
      row.lines
        .filter(
          (l) =>
            l.direction === 'expense' && l.stream === 'contract-transfer' && l.status === 'priced',
        )
        .map((l) => l.quotedPayment!),
    );
    const unpaidTransfers = goldUnits(row.expenses.transfers - paidOut),
      income = goldUnits(row.income.ordinary + row.income.contracted),
      net = goldUnits(income - row.expenses.payable);
    const cash = goldUnits(row.openingTreasury + income - paidOut - ownBills),
      shortfall = positive(-cash);
    row.result = {
      income,
      netOperating: net,
      projectedClosing: goldUnits(row.openingTreasury + net),
      cashAfterQuotedTransfersAndOtherBills: cash,
      unfundedObligations: goldUnits(shortfall + unpaidTransfers),
      unfundedTransfers: unpaidTransfers,
      otherCashShortfall: shortfall,
    };
  }
  if (options.includeRegency === false) return all;
  // Old accepted payloads still support their original cash forecasts. RP never silently
  // uses the superseded character release or substitutes a new overlay for a saved one.
  const accepted =
    !options.overlays || isRegencyOverlayVersion35(options.overlays.characters?.version);
  if (accepted) {
    const quotes = regencyCollectionQuotes15(state, scenario, options.overlays);
    for (const row of all) {
      const quote = quotes.find((q) => q.realmId === row.realmId)!;
      const rp = regencyForecast15(state, scenario, quote);
      const payroll = regencyPayrollQuote15(
        state,
        scenario,
        row,
        options.regencyPayroll?.find((p) => p.realmId === row.realmId)?.allocations,
      );
      row.regency = {
        ...rp,
        payroll,
        projectedRPAfterSelectedOperations:
          rp.projectedAvailableAfterKnownObligations !== null &&
          rp.projectedAvailableAfterKnownObligations >= payroll.selected.rpCost
            ? regencyPoints(rp.projectedAvailableAfterKnownObligations - payroll.selected.rpCost)
            : null,
        projectedClosingAfterRecordedPayroll: row.result
          ? goldUnits(row.result.projectedClosing + payroll.currentCoveredPayroll)
          : null,
      };
    }
  } else
    for (const row of all)
      row.diagnostics.push({
        code: 'regency-overlay-release-not-accepted',
        realmId: row.realmId,
        sourceIds: [],
        detail:
          'RP remains unknown until explicitly using the accepted character release; original cash forecast preserved.',
      });
  return all;
}
/** Shared account classification for UI orchestration; no forecast or resource mutation. */
export function economicAccountKind15(
  realm: Birthright15Campaign['realms'][number],
  scenario: Scenario,
  state?: Pick<Birthright15Campaign, 'courtActions15'>,
): EconomicForecast15['accounting'] {
  const def = scenario.realms.find((r) => r.id === realm.id);
  if (!def) throw Error(`Unknown forecast realm ${realm.id}`);
  return realm.eliminated
    ? 'eliminated'
    : realm.lieutenantOf || realm.incorporatedInto
      ? 'assimilated'
      : def.domainType === 'inactive' || (state && rulerDeceased15(state, realm, scenario))
        ? 'inactive'
        : def.domainType === 'special' || realm.behavior === 'monsters'
          ? 'event-controller'
          : 'ordinary';
}
export function economicForecast15(
  state: Birthright15Campaign,
  scenario: Scenario,
  realmId: string,
  options: EconomicOptions15 = {},
): EconomicForecast15 {
  const row = economicForecasts15(state, scenario, options).find((r) => r.realmId === realmId);
  if (!row) throw new Error(`Unknown economic domain ${realmId}`);
  return row;
}
