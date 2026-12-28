import type { Campaign, StoredCampaign, Scenario, Province } from './schema';
import { findById } from './immutable-data';

export function realmSelectable(
  scenario: Scenario,
  id: string,
  mode: 'CLASSIC' | 'UNRESTRICTED' = scenario.selection?.mode ?? 'CLASSIC',
) {
  const r = scenario.realms.find((r) => r.id === id);
  if (!r || r.technicalPlayable === false || r.domainType === 'inactive') return false;
  // The Anuire unlock exposes real landed realms, never holding-only or event-controller slots.
  if (
    mode === 'UNRESTRICTED' &&
    scenario.policy?.strategicRules === 'pc-1997' &&
    (r.domainType !== 'territorial' || !scenario.initial.provinces.some((p) => p.owner === id))
  )
    return false;
  return (
    scenario.selection?.overrides?.[id] ?? (mode === 'UNRESTRICTED' || r.originalPlayable !== false)
  );
}
export const provinceController = (p: Province) => p.occupiedBy ?? p.owner;
export function fortLevel(state: Pick<Campaign, 'fortifications'>, province: Province) {
  if (!state.fortifications) return province.fort;
  return Math.max(
    0,
    ...state.fortifications
      .filter(
        (f) => f.provinceId === province.id && f.realmId === province.owner && f.kind === 'castle',
      )
      .map((f) => f.level),
  );
}
export function taxableBy(province: Province, realmId: string) {
  return provinceController(province) === realmId && !province.contested && province.loyalty > 0;
}
export function domainSurvives(
  state: Pick<StoredCampaign, 'realms' | 'provinces' | 'holdings' | 'armies' | 'fortifications'>,
  scenario: Scenario,
  id: string,
  index?: ReturnType<typeof survivalAssets>,
) {
  if (index ? index.lieutenants.has(id) : state.realms.some((r) => r.id === id && r.lieutenantOf)) return true;
  const policy =
    findById(scenario.realms, id)?.survival ??
    scenario.policy?.survival ??
    'domain-assets';
  if (policy === 'persistent') return true;
  if (index ? index.landed.has(id) : state.provinces.some((p) => p.owner === id)) return true;
  if (policy === 'territory') return false;
  if (index) return index.assets.has(id);
  return (
    state.holdings.some((h) => h.realmId === id && !h.destroyed) ||
    state.armies.some((a) => a.units.length > 0 && a.realmId === id) ||
    (state.fortifications?.some((f) => f.realmId === id && f.level > 0) ?? false)
  );
}
/** Within one elimination pass each removal concerns only its own domain. */
export function survivalAssets(state: Pick<StoredCampaign, 'realms' | 'provinces' | 'holdings' | 'armies' | 'fortifications'>) {
  const lieutenants = new Set(state.realms.filter(r => r.lieutenantOf).map(r => r.id));
  const landed = new Set(state.provinces.map(p => p.owner));
  const assets = new Set<string>();
  for (const h of state.holdings) if (!h.destroyed) assets.add(h.realmId);
  for (const a of state.armies) if (a.units.length) assets.add(a.realmId);
  for (const f of state.fortifications ?? []) if (f.level > 0) assets.add(f.realmId);
  return { landed, assets, lieutenants };
}
export function holdingCapacityLimit(
  scenario: Scenario,
  provinceId: string,
  type: string,
  normal: number,
) {
  if (scenario.policy?.holdingCapacity !== 'preserve-template-excess') return normal;
  return Math.max(
    normal,
    scenario.initial.holdings
      .filter((h) => h.provinceId === provinceId && h.type === type && !h.destroyed)
      .reduce((n, h) => n + h.level, 0),
  );
}
