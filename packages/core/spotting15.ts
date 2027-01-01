import type { Birthright15Campaign as State, Scenario } from './schema';
import { strategicStacks } from './army-stacks';
import { rulerHasItem15 } from './strategic-items15';
import { compareIds } from './order';

/** Public deployments need no row. This includes the opening roster and
 * anyone who has joined a publicly visible stack. */
export function spotted15(s: State, viewer: string, id: string) {
  const row = s.courtActions15?.state.spotting?.find(r => r.id === id);
  return !row || row.seenBy.includes(viewer) || rulerHasItem15(s, viewer, 128);
}

/** A read-only view for map picking, inspection and planning. Never use the
 * reduced forces to settle combat, movement, maintenance or ownership. */
export function observedForces15(s: State, viewer: string): State {
  const rows = s.courtActions15?.state.spotting;
  if (!rows?.length || rulerHasItem15(s, viewer, 128)) return s;
  const hidden = new Set(rows.filter(r => !r.seenBy.includes(viewer)).map(r => r.id));
  if (!hidden.size) return s;
  const armies = s.armies.flatMap(a => {
    if (a.realmId === viewer) return [a];
    const units = a.units.filter(u => !hidden.has(u.id));
    const characterIds = a.characterIds?.filter(id => !hidden.has(id));
    if (!units.length && !characterIds?.length) return [];
    if (units.length === a.units.length && characterIds?.length === a.characterIds?.length) return [a];
    return [{ ...a, units, ...(characterIds && { characterIds }) }];
  });
  const characters = s.characters?.filter(c => c.realmId === viewer || !hidden.has(c.id));
  return { ...s, armies, ...(characters && { characters }) };
}

export function deploymentIds15(s: State) {
  const ids = new Set(s.characters?.map(c => c.id));
  for (const a of s.armies) for (const u of a.units) ids.add(u.id);
  return ids;
}

/** At a Court boundary the prior IDs distinguish new deployments from the
 * opening roster. Intermediate march stops only update existing contacts.
 * Reporters identify contacts in their province, scouts also see across a
 * land border. Direct vassals and their liege report local troop contact. */
export function refreshSpotting15(s: State, sc: Scenario, before?: Set<string>) {
  const cp = s.courtActions15!.state;
  const previous = new Map(cp.spotting?.map(r => [r.id, r]));
  const pending: { ids: string[]; realmId: string; provinceId: string }[] = [];
  for (const army of strategicStacks(s)) {
    const ids = [...army.units.map(u => u.id), ...(army.characterIds ?? [])];
    // A public member makes the entire stack public. A new recruit has no
    // prior row either, but was absent from the pre-order roster.
    if (ids.some(id => !previous.has(id) && (!before || before.has(id)))) continue;
    pending.push({ ids, realmId: army.realmId, provinceId: army.provinceId });
  }
  if (!pending.length) {
    if (cp.spotting) delete cp.spotting;
    return;
  }
  const observers = new Map<string, Set<string>>();
  function see(province: string, realm: string) {
    let watchers = observers.get(province);
    if (!watchers) observers.set(province, watchers = new Set());
    watchers.add(realm);
  }
  for (const p of s.provinces) {
    see(p.id, p.owner);
    if (p.occupiedBy) see(p.id, p.occupiedBy);
  }
  const vassals = s.treaties.filter(t => t.kind === 'vassal');
  for (const army of s.armies) {
    if (!army.units.length) continue;
    see(army.provinceId, army.realmId);
    for (const t of vassals) {
      if (t.a === army.realmId) see(army.provinceId, t.b);
      if (t.b === army.realmId) see(army.provinceId, t.a);
    }
    if (army.units.some(u => u.type === 'pc-unit-7'))
      for (const neighbor of sc.provinces.find(p => p.id === army.provinceId)?.adjacent ?? [])
        see(neighbor, army.realmId);
  }
  for (const c of s.characters ?? []) see(c.provinceId, c.realmId);
  const crystals = s.realms.filter(r => !r.eliminated && rulerHasItem15(s, r.id, 128)).map(r => r.id);
  cp.spotting = pending.flatMap(({ ids, realmId, provinceId }) => {
    // Store the union on every member so a later split preserves discovery
    // for exactly the realms that have seen either force.
    const seen = new Set([realmId]);
    for (const id of ids) for (const realm of previous.get(id)?.seenBy ?? []) seen.add(realm);
    for (const realm of observers.get(provinceId) ?? []) seen.add(realm);
    for (const realm of crystals) seen.add(realm);
    const seenBy = [...seen].sort(compareIds);
    return ids.map(id => ({ id, seenBy }));
  });
}

export function spotMission15(s: State, viewer: string, ids: Set<string>) {
  const cp = s.courtActions15!.state;
  if (cp.spotting) cp.spotting = cp.spotting.map(row =>
    ids.has(row.id) && !row.seenBy.includes(viewer)
      ? { ...row, seenBy: [...row.seenBy, viewer].sort(compareIds) } : row);
}
