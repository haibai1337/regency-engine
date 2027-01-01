import {
  bidTurn15,
  courtResponder15,
  type CourtProjection15,
  regencyPoints,
  type Birthright15Campaign as State,
  type Scenario,
  type DevelopmentOrder15,
  type CourtRequest15,
  type RegencyAuthorization15,
} from '../../../packages/core';

/** Printed manual p10 / ACTNMENU expertise order; original DACTN sprite index is 1-based. */
export const SIERRA_ACTIONS15 = [
  {
    id: 'adventure',
    label: 'Adventure',
    icon: 1,
    orders: [],
    reason: 'Prepare a party or check your discoveries.',
  },
  {
    id: 'agitate',
    label: 'Agitate',
    icon: 2,
    orders: ['agitate'],
  },
  {
    id: 'build-road',
    label: 'Build Road',
    icon: 3,
    orders: ['build-road'],
  },
  {
    id: 'contest',
    label: 'Contest',
    icon: 4,
    orders: ['contest', 'restore-holding', 'military-suppress', 'military-destroy'],
  },
  { id: 'create-holding', label: 'Create Holding', icon: 5, orders: ['create-holding'] },
  {
    id: 'declare-war',
    label: 'Declare War',
    icon: 6,
    orders: ['declare-war'],
  },
  {
    id: 'diplomacy',
    label: 'Diplomacy',
    icon: 7,
    orders: ['diplomacy'],
  },
  {
    id: 'espionage',
    label: 'Espionage',
    icon: 8,
    orders: ['assassinate', 'spy-units', 'assassinate-character'],
  },
  { id: 'forge-ley', label: 'Forge Ley Line', icon: 9, orders: ['forge-ley'] },
  {
    id: 'fortify',
    label: 'Fortify',
    icon: 10,
    orders: ['fortify', 'build-palace'],
  },
  { id: 'hold-action', label: 'Hold Action', icon: 11, orders: [] },
  {
    id: 'investiture',
    label: 'Investiture',
    icon: 12,
    orders: ['investiture'],
  },
  {
    id: 'lieutenant',
    label: 'Lieutenant',
    icon: 13,
    orders: ['recruit-lieutenant'],
  },
  { id: 'lieutenant-action', label: 'Lieutenant Action', icon: 14, orders: [] },
  {
    id: 'muster',
    label: 'Muster Troops',
    icon: 15,
    orders: [],
    reason: 'Recruit troops in one of your provinces.',
  },
  { id: 'realm-spell', label: 'Realm Spell', icon: 16, orders: ['cast-realm'] },
  { id: 'rule', label: 'Rule', icon: 17, orders: ['rule-province', 'rule-holding', 'realm-rule'] },
  { id: 'trade-route', label: 'Trade Route', icon: 18, orders: ['trade-route'] },
] as const;
export type SierraAction15 = (typeof SIERRA_ACTIONS15)[number];
// Only actor-aware screens may follow the officer picker. Muster, ceremonies,
// recruitment and passing the slot use the ruler's authority.
export const delegatedActions15 = SIERRA_ACTIONS15.filter(action =>
  action.id === 'adventure' || (action.orders.length && !['lieutenant', 'investiture'].includes(action.id)));
export const orderName15 = (kind: DevelopmentOrder15['kind']) =>
  ({
    'adventure-entrance': 'Adventure entrance visit',
    'declare-war': 'Declare War',
    fortify: 'Fortify',
    'build-road': 'Build Road',
    agitate: 'Agitate',
    assassinate: 'Assassination',
    'spy-units': 'Spy on Units',
    'assassinate-character': 'Assassinate Character / Regent',
    'recruit-lieutenant': 'Recruit Lieutenant',
    investiture: 'Investiture',
    'incorporate-domain': 'Incorporate Subject',
    diplomacy: 'Diplomacy',
    'create-holding': 'Create Holding',
    'rule-holding': 'Rule Holding',
    'realm-rule': 'Rule Several Holdings',
    'rule-province': 'Rule Province',
    'increase-court': 'Improve Court',
    'build-palace': 'Build Palace',
    'trade-route': 'Create Trade Route',
    'forge-ley': 'Forge Ley Line',
    'cast-realm': 'Cast Realm Spell',
    'tax-decree': 'Tax Decree',
    seizure: 'Seize Income',
    contest: 'Contest Holding',
    'restore-holding': 'Restore Holding',
    'military-suppress': 'Suppress Holding',
    'military-destroy': 'Destroy Suppressed Holding',
  })[kind];
export const actionForOrder15 = (kind: DevelopmentOrder15['kind']) =>
  SIERRA_ACTIONS15.find((a) => (a.orders as readonly string[]).includes(kind));
export const provinceName15 = (sc: Scenario, id: string) =>
  sc.provinces.find((p) => p.id === id)?.name ?? 'Unknown province';
export const realmName15 = (sc: Scenario, id: string) =>
  sc.realms.find((r) => r.id === id)?.name ?? 'Unknown domain';
export const characterName15 = (sc: Scenario, id: string) =>
  sc.regents?.find((c) => c.id === id)?.name ??
  sc.realms.map((r) => r.regent).find((c) => c.id === id)?.name ??
  'Unidentified character';
export function assetName15(s: State, sc: Scenario, id: string): string {
  const h = s.holdings.find((h) => h.id === id);
  if (h)
    return `${provinceName15(sc, h.provinceId)} · ${h.type[0]!.toUpperCase() + h.type.slice(1)} ${h.level} · ${realmName15(sc, h.realmId)}`;
  const f = s.fortifications?.find((f) => f.id === id);
  if (f) return `${provinceName15(sc, f.provinceId)} · ${f.kind} ${f.level}`;
  const a = s.armies.find((a) => a.units.some((u) => u.id === id));
  if (a) {
    const i = a.units.findIndex((u) => u.id === id),
      unit = a.units[i]!;
    return `${sc.units.find((u) => u.id === unit.type)?.name ?? 'Company'} ${i + 1} · ${provinceName15(sc, a.provinceId)}`;
  }
  const palace = s.courtActions15?.state.palaces.find((p) => p.id === id);
  if (palace) return `${provinceName15(sc, palace.provinceId)} palace`;
  if (s.provinces.some((p) => p.id === id)) return provinceName15(sc, id);
  if (s.realms.some((r) => r.id === id)) return realmName15(sc, id);
  return 'Domain obligation';
}
export const streamName15 = (stream: string) =>
  ({
    province: 'Province taxes',
    'item-coffer': "Farid's Coffer",
    law: 'Law income',
    guild: 'Guild income',
    temple: 'Temple income',
    source: 'Source',
    'virtual-guild': 'Source commerce',
    'trade-contract': 'Trade income',
    trade: 'Trade income',
    port: 'Ports',
    military: 'Army payroll',
    court: 'Court',
    infrastructure: 'Palace and infrastructure',
    fort: 'Fort support',
    occupation: 'Occupation',
    'contract-transfer': 'Contract payment',
    spell: 'Realm magic',
    commitment: 'Commitment',
    frozen: 'Preparing seasonal accounts',
    collected: 'Income collected',
    funding: 'Allocate seasonal budget',
    paid: 'Payments settled',
    reconciled: 'Final seasonal review',
    closed: 'Season complete',
    'unfunded-rp-pledge': 'Unpaid Regency pledge',
  })[stream] ?? stream.replaceAll('-', ' ');
export const consequenceName15 = (kind: string) =>
  ({
    'unit-lost': 'Company disbanded',
    'mercenary-defection': 'Mercenaries defect',
    'fort-loses-one-level': 'Fort loses one level',
    'occupation-ends': 'Occupation ends',
    'court-reduced': 'Court reduced',
    'palace-support-reduced': 'Palace support reduced',
    'unfunded-obligation': 'Obligation unpaid',
  })[kind] ?? streamName15(kind);

/** Shape only the fields relevant to the chosen spell. Core quotes still validate legality/costs. */
export function spellOrderFromInput15(input: {
  spellId: string;
  provinceId: string;
  targets: string[];
  units: string[];
  amount: string;
  levels: number;
  effect: string;
  fort: string;
  direction: 'raise' | 'lower';
  summonTypes?: string[];
  destination?: string;
  itemInstanceId?: string;
}): Extract<DevelopmentOrder15, { kind: 'cast-realm' }> {
  const { spellId, provinceId } = input;
  if (spellId === 'alchemy' && !/^[1-9][0-9]*$/.test(input.amount))
    throw Error('Spell quantity must be a positive whole number.');
  return {
    kind: 'cast-realm',
    spellId,
    provinceId,
    additionalProvinces: ['death-plague', 'warding', 'demagogue', 'bless-land', 'blight', 'honest-dealing'].includes(spellId)
      ? input.targets.filter((t) => t !== provinceId)
      : [],
    unitIds: ['bless-army', 'mass-destruction', 'transport'].includes(spellId) ? input.units : [],
    ...(spellId === 'summoning' ? { summonTypes: input.summonTypes ?? [] } : {}),
    ...(spellId === 'transport' && input.destination ? { destinationId: input.destination } : {}),
    ...(spellId === 'transport' && input.itemInstanceId ? { itemInstanceId: input.itemInstanceId } : {}),
    ...(spellId === 'alchemy' ? { amount: regencyPoints(BigInt(input.amount)) } : {}),
    ...(spellId === 'raze' ? { levels: input.levels } : {}),
    ...(input.effect && ['dispel-realm-magic', 'divine-dispel'].includes(spellId)
      ? { effectId: input.effect }
      : {}),
    ...(input.fort && ['stronghold', 'raze'].includes(spellId)
      ? { fortificationId: input.fort }
      : {}),
    ...(spellId === 'demagogue' ? { direction: input.direction } : {}),
  };
}

type Progress = {
  id: string;
  status: string;
  authorization: RegencyAuthorization15;
  index: number;
  responseIndex: number;
  bidding?: CourtProjection15['orders'][number]['bidding'];
  quote: { targets: { responders: string[] }[] };
};

/** Court also journals the acting domain's place in some response lists.
 * Only another domain (including a separately controlled vassal) gets a prompt. */
export function otherResponders15(target: { responders: string[] }, realmId: string) {
  return target.responders.filter(id => id !== realmId);
}

export function orderResponder15(pending: Progress | undefined) {
  if (pending?.status !== 'committed') return;
  const realm = courtResponder15(pending);
  return realm === pending.authorization.realmId && pending.bidding?.stage !== 'counter' ? undefined : realm;
}

/** UI continuation of the player's one explicit confirmation, using only existing requests. */
export function confirmedOrderStep15(
  pending: Progress | undefined,
  confirmedId: string | null,
): CourtRequest15 | null {
  if (!pending || pending.id !== confirmedId) return null;
  if (pending.status === 'reserved')
    return { kind: 'commit', orderId: pending.id, authorization: pending.authorization };
  if (pending.status !== 'committed') return null;
  if (pending.bidding?.stage === 'counter') return null;
  const { id: orderId, authorization } = pending;
  const responder = pending.quote.targets[pending.index]?.responders[pending.responseIndex];
  if (!responder) return { kind: 'resolve', orderId, authorization };
  if (responder !== authorization.realmId) return null;
  return { kind: 'respond', orderId, ...bidTurn15(pending), authorization, side: 'support', bid: regencyPoints(0n), holdingIds: [] };
}
