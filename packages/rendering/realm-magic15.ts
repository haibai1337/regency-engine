import type { Birthright15Campaign, Scenario } from '../core/schema';
import { realmEffectActive15 } from '../core/trade-magic15';
import { playerControls } from '../core/fealty';
import { strategicStacks } from '../core/army-stacks';
import { goldFromGB } from '../core/quantities';

export type LandMagic = 'warding' | 'bless-land' | 'blight' | 'honest-dealing';
export type SurfaceMagic = LandMagic | 'death-plague' | 'dispel';
export const instantDurations = {
  legion: 4200, summoning: 3700, 'mass-destruction': 3230, transport: 3740, scry: 3160, stronghold: 3660,
  raze: 4320, alchemy: 3890, demagogue: 3110,
};
export type InstantMagic = keyof typeof instantDurations;
export type MagicKind = SurfaceMagic | 'bless-army' | InstantMagic;
export const instantMagic = (kind: string): kind is InstantMagic => Object.hasOwn(instantDurations, kind);
export const lastingMagic = (kind: MagicKind) => land(kind) || kind === 'bless-army';
export type MagicCompany = { id: string; type: string; stackId: string; provinceId: string; blessed: boolean };
export type MagicCast = {
  id: string;
  kind: InstantMagic;
  companies: MagicCompany[];
  // Only these stacks can give up their entire marker. Officers never travel or die.
  departing: string[];
  arriving: string[];
  destination?: string;
  officers?: { id: string; provinceId: string }[];
  fort?: { id: string; newTower: boolean; level: number };
  damage?: { id: string; previous: number; level: number; levels: number };
  goldTier?: number;
  influence?: { direction: 'raise' | 'lower'; previous: number; loyalty: number; owner: string };
};
type Target = {
  kind: MagicKind;
  provinceId: string;
  units?: string[];
};
type Active = Target & { id?: string; castId?: string };
export type MagicCue = Target & {
  phase: 'cast' | 'counter' | 'dispel' | 'expire';
  focus: boolean;
  cast?: MagicCast;
  delay?: number;
};
type Receipt = {
  targets: string[];
  units: string[];
  kind: MagicKind;
  removed?: string;
  own: boolean;
  destination?: string;
  stackId?: string;
  fortId?: string;
  levels?: number;
  goldTier?: number;
  direction?: 'raise' | 'lower';
  officers?: MagicCast['officers'];
};
export type MagicArmy = { provinceId: string; units: string[]; blessed: string[]; officers: string[] };
export interface RealmMagicView15 {
  viewer: string;
  active: Active[];
  armies: Map<string, MagicArmy>;
  companies: Map<string, MagicCompany>;
  forts: Map<string, { provinceId: string; level: number }>;
  loyalty: Map<string, { loyalty: number; owner: string }>;
  resolved: Map<string, Receipt>;
  descriptions: Map<string, string[]>;
}

function land(kind?: string): kind is LandMagic {
  return kind === 'warding' || kind === 'bless-land' || kind === 'blight' || kind === 'honest-dealing';
}

/** Pass the same spotted force projection as the roster, never the unfiltered campaign.
 * Province enchantments are public in the existing Dispel list. Orders are not. */
export function realmMagicView15(s: Birthright15Campaign, sc: Scenario, viewer: string): RealmMagicView15 {
  const active: Active[] = [], armies = new Map<string, MagicArmy>();
  const resolved = new Map<string, Receipt>(), descriptions = new Map<string, string[]>();
  const describe = (id: string, text: string) => {
    const rows = descriptions.get(id) ?? [];
    rows.push(text);
    descriptions.set(id, rows);
  };
  const blessed = new Map<string, string[]>();
  for (const effect of s.effects) {
    if (!effect.kind || !realmEffectActive15(s, effect)) continue;
    const { id, kind, provinceId, cast15 } = effect;
    const seasons = effect.expiresTurn - s.turn;
    const duration = cast15?.durationVersion === 2 ? 'permanent'
      : cast15?.remainingCollections ? 'next eligible collection'
      : seasons === 1 ? 'until next season' : `${seasons} seasons left`;
    if (kind === 'bless-army') {
      const members: string[] = [];
      for (const army of s.armies) {
        const ids = army.units.filter(u => u.blessed && cast15?.unitIds.includes(u.id)).map(u => u.id);
        if (!ids.length) continue;
        members.push(...ids);
        blessed.set(army.id, [...(blessed.get(army.id) ?? []), ...ids]);
        describe(army.provinceId, `Bless Army · ${ids.length} of ${army.units.length} in stack · ${duration}`);
      }
      if (members.length) active.push({ id, kind, provinceId, units: members, castId: cast15?.castId });
    } else {
      const spell = sc.spells.find(sp => sp.id === effect.spellId);
      if (spell) describe(provinceId, `${spell.name} · ${duration}` + (kind === 'honest-dealing'
        ? ' · Guild minimum · Agitate and Espionage protection' : ''));
      if (land(kind)) active.push({ id, kind, provinceId, castId: cast15?.castId });
    }
  }
  const forts = new Map((s.fortifications ?? []).map(f => [f.id, { provinceId: f.provinceId, level: f.level }]));
  const loyalty = new Map(s.provinces.map(p => [p.id, { loyalty: p.loyalty, owner: p.owner }]));
  const companies = new Map<string, MagicCompany>();
  const deployments = new Map((s.characters ?? []).map(c => [c.id, c.provinceId]));
  for (const a of strategicStacks(s)) {
    armies.set(a.id, {
      provinceId: a.provinceId, units: a.units.map(u => u.id), blessed: blessed.get(a.id) ?? [],
      officers: a.characterIds ?? [],
    });
    for (const u of a.units) companies.set(u.id, {
      id: u.id, type: u.type, stackId: a.id, provinceId: a.provinceId, blessed: !!u.blessed,
    });
  }
  const witnessed = (id: string) =>
    s.provinces.some(p => p.id === id && (p.owner === viewer || p.occupiedBy === viewer)) ||
    s.holdings.some(h => h.provinceId === id && h.realmId === viewer && !h.destroyed) ||
    s.armies.some(a => a.provinceId === id && a.realmId === viewer);
  for (const o of s.courtActions15?.state.orders ?? []) {
    const q = o.quote.extension;
    if (o.status !== 'completed' || o.order.kind !== 'cast-realm' || o.execution?.kind !== 'spell' ||
        q?.kind !== 'cast' || o.results.some(r => !r.success)) continue;
    const kind = q.effect;
    const own = playerControls(s, sc, o.authorization.realmId);
    if (instantMagic(kind)) {
      const { provinceId } = o.order;
      const { assetIds } = o.execution;
      const receipt: Receipt = { kind, targets: [provinceId], own, units: [] };
      resolved.set(o.id, receipt);
      if (kind === 'scry') {
        const mission = o.authorization.realmId === viewer && s.courtActions15?.state.intelligence?.missions.find(
          m => m.id === o.id && m.kind === 'scry' && m.success && m.realmId === viewer && m.provinceId === provinceId);
        if (!mission) receipt.targets = [];
        else {
          receipt.units = mission.units.filter(u => companies.get(u.unitId)?.provinceId === u.provinceId).map(u => u.unitId);
          receipt.officers = (mission.officers ?? []).filter(c => deployments.get(c.deploymentId) === c.provinceId)
            .map(c => ({ id: c.deploymentId, provinceId: c.provinceId }));
        }
      } else if (kind === 'demagogue') {
        receipt.direction = o.order.direction;
        receipt.targets = q.targets.filter(id => own || witnessed(id));
      } else if (kind === 'alchemy') {
        const output = o.execution.output;
        if (!output || output <= 0n || (!own && !witnessed(provinceId))) receipt.targets = [];
        // A witness sees the same modest cascade for every foreign cast.
        else if (own && viewer === o.authorization.realmId)
          receipt.goldTier = output >= goldFromGB(20n) ? 3 : output >= goldFromGB(5n) ? 2 : 1;
      } else if (kind === 'raze') {
        if (own || witnessed(provinceId)) {
          receipt.fortId = o.order.fortificationId;
          receipt.levels = o.order.levels;
        }
      } else if (kind === 'stronghold') {
        if (own || witnessed(provinceId)) receipt.fortId = o.order.fortificationId ?? assetIds[0];
      } else if (kind === 'transport') {
        receipt.stackId = assetIds[0];
        receipt.destination = q.transport15?.destinationId;
        receipt.units = q.unitIds.filter(id => companies.get(id)?.stackId === receipt.stackId);
      } else if (kind === 'mass-destruction') {
        // Only the preceding observed projection can identify the casualties.
        receipt.units = q.unitIds;
      } else receipt.units = assetIds.filter(id => companies.has(id));
      continue;
    }
    if (!land(kind) && kind !== 'bless-army' && kind !== 'death-plague' && kind !== 'dispel') continue;
    // Keep an empty receipt for unseen resolutions too. Acquiring sight later cannot replay them.
    const targets = q.targets.filter(id => own || witnessed(id) ||
      active.some(a => a.castId === o.id && a.provinceId === id));
    const units = kind === 'bless-army' ? active.find(e => e.castId === o.id)?.units ?? [] : [];
    resolved.set(o.id, { kind, targets, own, units, removed: o.order.effectId });
  }
  return { viewer, active, armies, companies, forts, loyalty, resolved, descriptions };
}

function instantCast(id: string, r: Receipt, before: RealmMagicView15, now: RealmMagicView15): MagicCast | undefined {
  const province = r.targets[0];
  if (!province || !instantMagic(r.kind)) return;
  const cast: MagicCast = { id, kind: r.kind, companies: [], departing: [], arriving: [] };
  if (r.kind === 'alchemy') {
    cast.goldTier = r.goldTier ?? 1;
    return cast;
  }
  if (r.kind === 'raze') {
    if (!r.fortId || !r.levels) return;
    const old = before.forts.get(r.fortId), current = now.forts.get(r.fortId);
    const level = current?.level ?? 0;
    if (!old || old.provinceId !== province || (current && current.provinceId !== province) ||
        old.level - level !== r.levels || level < 0) return;
    cast.damage = { id: r.fortId, previous: old.level, level, levels: r.levels };
    return cast;
  }
  if (r.kind === 'stronghold') {
    const fort = r.fortId && now.forts.get(r.fortId);
    if (!r.fortId || !fort || fort.provinceId !== province) return;
    const old = before.forts.get(r.fortId);
    if (fort.level <= (old?.level ?? 0)) return;
    cast.fort = { id: r.fortId, newTower: !old, level: fort.level };
    return cast;
  }
  if (r.kind === 'scry') {
    cast.companies = r.units.map(u => now.companies.get(u)!);
    cast.officers = r.officers;
    return cast;
  }
  const leaving = r.kind === 'mass-destruction' || r.kind === 'transport';
  for (const unit of r.units) {
    const old = before.companies.get(unit), current = now.companies.get(unit);
    if (leaving) {
      if (!old || old.provinceId !== province) continue;
      if (r.kind === 'transport') {
        if (!current || current.provinceId !== r.destination || current.stackId !== r.stackId) continue;
        cast.destination = r.destination;
      } else if (current) continue;
      cast.companies.push(old);
    } else if (!old && current?.provinceId === province) cast.companies.push(current);
  }
  if (!cast.companies.length) return;
  const included = new Set(cast.companies.map(u => u.id));
  const whole = (a?: MagicArmy) => a && !a.officers.length && a.units.every(u => included.has(u));
  for (const stack of new Set(cast.companies.map(u => u.stackId))) {
    if (leaving && whole(before.armies.get(stack)) && !now.armies.has(stack)) cast.departing.push(stack);
    if (!leaving && whole(now.armies.get(stack)) && !before.armies.has(stack)) cast.arriving.push(stack);
  }
  if (cast.destination && r.stackId && whole(now.armies.get(r.stackId))) cast.arriving.push(r.stackId);
  return cast;
}

/** Session mount (including Load) establishes a baseline. No simulation clock or saved cursor. */
export function realmMagicCues15(before: RealmMagicView15 | undefined, now: RealmMagicView15): MagicCue[] {
  if (!before || before.viewer !== now.viewer) return [];
  const cues: MagicCue[] = [];
  const removed = new Set<Active>();
  const fadeUnits = (a: Active, phase: 'expire' | 'dispel', focus: boolean) => {
    // Follow survivors across splits. The casting province can be empty by now.
    for (const army of now.armies.values()) {
      const units = army.units.filter(u => a.units?.includes(u) && !army.blessed.includes(u));
      if (units.length) cues.push({ kind: 'bless-army', units, provinceId: army.provinceId, phase, focus });
    }
  };
  for (const [id, r] of now.resolved) {
    if (before.resolved.has(id)) continue;
    const focus = r.own;
    if (r.kind === 'demagogue' && r.direction) {
      let n = 0;
      for (const provinceId of r.targets) {
        const old = before.loyalty.get(provinceId), current = now.loyalty.get(provinceId);
        if (!old || !current || current.loyalty - old.loyalty !== (r.direction === 'raise' ? 1 : -1)) continue;
        const influence = { direction: r.direction, previous: old.loyalty, ...current };
        const cast: MagicCast = { id, kind: r.kind, companies: [], departing: [], arriving: [], influence };
        cues.push({ kind: r.kind, provinceId, phase: 'cast', focus, cast, delay: Math.min(360, n++ * 118) });
      }
      continue;
    }
    if (instantMagic(r.kind)) {
      const cast = instantCast(id, r, before, now);
      if (cast) cues.push({ kind: r.kind, provinceId: r.targets[0]!, phase: 'cast', focus, cast });
      continue;
    }
    if (r.kind === 'dispel') {
      const old = before.active.find(a => a.id === r.removed);
      if (old) removed.add(old);
      if (old?.kind === 'bless-army') {
        fadeUnits(old, 'dispel', focus);
      } else {
        for (const provinceId of r.targets)
          cues.push({ kind: old?.kind ?? 'dispel', provinceId, phase: 'dispel', focus });
      }
      continue;
    }
    for (const provinceId of r.targets) {
      if (r.kind === 'bless-army' && !r.units.length) continue;
      const opposite = r.kind === 'blight' ? 'bless-land' : r.kind === 'bless-land' ? 'blight' : null;
      const counter = before.active.find(a => a.kind === opposite && a.provinceId === provinceId);
      if (counter && !now.active.some(a => a.castId === id && a.provinceId === provinceId)) {
        removed.add(counter);
        cues.push({ kind: counter.kind, provinceId, phase: 'counter', focus });
      } else {
        cues.push({ kind: r.kind, provinceId, units: r.units, phase: 'cast', focus });
      }
    }
  }
  for (const a of before.active) {
    if (removed.has(a)) continue;
    if (a.kind === 'bless-army') fadeUnits(a, 'expire', false);
    else if (!now.active.some(b => a.kind === b.kind && a.provinceId === b.provinceId))
      cues.push({ kind: a.kind, provinceId: a.provinceId, phase: 'expire', focus: false });
  }
  return cues;
}
