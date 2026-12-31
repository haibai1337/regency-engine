import type { Birthright15Campaign as State } from './schema';
import { provinceController } from './domains';

const pair = (a: string, b: string) => a < b ? a + '/' + b : b + '/' + a;

/** The planner can see the previous season. The expiry rule counts each report once. */
function reportedHostilities(s: State, since: number) {
  const active = new Set<string>();
  for (const p of s.provinces) if (p.occupiedBy) active.add(pair(p.owner, p.occupiedBy));
  const reports = s.courtActions15!.state.military?.reports ?? [];
  for (let i = reports.length - 1; i >= 0; i--) {
    const r = reports[i]!;
    if (r.season < since) break;
    if (r.battle)
      for (const a of r.battle.attackers) for (const b of r.battle.defenders) active.add(pair(a, b));
    if (r.kind === 'besiege') {
      const id = r.entries.find(e => e.code === 'fort.siege-started')?.data.fort;
      const fort = s.fortifications?.find(f => f.id === id);
      if (fort) active.add(pair(r.realmId, fort.realmId));
    }
  }
  return active;
}

export function activeHostilities15(s: State) {
  const active = reportedHostilities(s, s.turn - 1);
  return (a: string, b: string) => active.has(pair(a, b));
}

/** End of round three, after all engagements, before advancing the season. */
export function expireIdleWars15(s: State) {
  if (s.ruleset !== 'ENHANCED' || s.expireIdleWarsFrom === undefined || s.turn < s.expireIdleWarsFrom)
    return;
  const cp = s.courtActions15!.state;
  const active = reportedHostilities(s, s.turn);
  const provinces = new Map(s.provinces.map(p => [p.id, p]));
  const front = (actor: string, provinceId: string) => {
    const p = provinces.get(provinceId)!;
    active.add(pair(actor, p.owner));
    if (p.occupiedBy) active.add(pair(actor, p.occupiedBy));
  };
  // Offensive arrivals still count if the force withdrew or was destroyed before Council.
  const reports = cp.military?.reports ?? [];
  for (let i = reports.length - 1; i >= 0; i--) {
    const r = reports[i]!;
    if (r.season < s.turn) break;
    if (r.to && ['march', 'travel', 'controller-march', 'summon', 'transport', 'pillage'].includes(r.kind)
      && !r.entries.some(e => e.code === 'army.transported' && e.data.unwilling))
      front(r.realmId, r.to);
    for (const e of r.entries)
      if ((e.code === 'fort.besieged' || e.code === 'province.occupied') && typeof e.data.target === 'string')
        active.add(pair(r.realmId, e.data.target));
  }
  // A fort can belong to a third realm, independently of title and occupation.
  const garrisons = new Map<string, number>();
  for (const army of s.armies) if (army.units.length) {
    front(army.realmId, army.provinceId);
    if (provinceController(provinces.get(army.provinceId)!) === army.realmId)
      garrisons.set(army.provinceId, (garrisons.get(army.provinceId) ?? 0) + army.units.length);
  }
  for (const f of s.fortifications ?? [])
    if (f.level > 0 && (garrisons.get(f.provinceId) ?? 0) >= f.level)
      active.add(pair(provinceController(provinces.get(f.provinceId)!), f.realmId));

  const prior = new Map(cp.idleWars?.map(w => [pair(w.a, w.b), w.seasons]));
  const expired = new Set<string>();
  const quiet: NonNullable<typeof cp.idleWars> = [];
  for (const t of s.treaties) {
    if (t.kind !== 'war' || t.since >= s.turn) continue;
    const key = pair(t.a, t.b);
    if (active.has(key)) continue;
    const seasons = (prior.get(key) ?? 0) + 1;
    if (seasons < 8) {
      quiet.push({ a: t.a, b: t.b, seasons });
      continue;
    }
    // Lapse of military permission grants no diplomatic settlement or reaction bonus.
    expired.add(key);
    t.kind = 'peace';
    t.since = s.turn + 1;
    s.log.push({ code: 'war.expired', turn: s.turn, realmId: t.a, data: { target: t.b, seasons } });
  }
  if (quiet.length) cp.idleWars = quiet;
  else delete cp.idleWars;
  if (expired.size && s.warDeclarations)
    s.warDeclarations = s.warDeclarations.filter(w => !expired.has(pair(w.actor, w.target)));
}
