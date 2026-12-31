/** In-session structural sharing for the Birthright 1.5 journals. Nothing here is persisted or
 * trusted across loads: it only avoids recopying data that is deeply frozen and write-once. */
import { z } from 'zod';
import {
  birthright15CampaignCodec,
  courtActions15Codec,
  type Birthright15Campaign as State,
  type CourtActionsState15,
} from './schema';
import {
  courtEvent15Codec,
  courtProjection15Codec,
  type CourtProjection15,
  type CourtRequest15,
} from './court-actions-state15';
import { maintenanceProjection15Codec } from './maintenance-state15';
import { characterProgress15Codec } from './character-progress-state15';
import { militaryProjection15Codec } from './warfare-state15';
import {
  regencyProjection15Codec,
  regencyState15Codec,
  type RegencyProjection15,
} from './regency-state15';
import { frozenLookup, isImmutableData, sameData, sameDefinedData } from './immutable-data';
import { verifiedCourtShape15 } from './court-actions15';
import { verifiedRegencyProjection15 } from './regency15';

export function courtEventCount15(s: State) {
  const d = s.courtActions15;
  return d ? (d.checkpoint?.eventOffset ?? 0) + d.events.length : 0;
}

export const courtJournalOpenings15 = [
  'checkpoint',
  'opening',
  'commerceOpening',
  'politicsOpening',
  'maintenanceOpening',
  'diplomacyOpening',
  'fealtyOpening',
  'warfareOpening',
  'campaignOpening',
  'outcomeOpening',
] as const;

const frozen = (v: unknown): v is object =>
  typeof v === 'object' && v !== null && isImmutableData(v);
type Item = Record<string, unknown>;
/** Lists whose recorded items are history: the reducers append to them and afterwards only read
 * them (a Maintenance boundary and an order once finished). Paths are from the campaign root. */
const historyLists15: readonly { path: readonly string[]; finished?: (item: Item) => boolean }[] = [
  { path: ['log'] },
  { path: ['characterEditor', 'revisions'] },
  { path: ['courtActions15', 'events'] },
  { path: ['courtActions15', 'state', 'endedSlots'] },
  {
    path: ['courtActions15', 'state', 'orders'],
    finished: (o) => o.status === 'completed' || o.status === 'released',
  },
  { path: ['courtActions15', 'state', 'military', 'reports'] },
  { path: ['courtActions15', 'state', 'characterProgress', 'awards'] },
  { path: ['courtActions15', 'state', 'campaignEvents', 'boundaries'] },
  {
    path: ['courtActions15', 'state', 'maintenance', 'boundaries'],
    finished: (b) => b.stage === 'closed',
  },
  { path: ['courtActions15', 'state', 'politics', 'collections'] },
  { path: ['courtActions15', 'state', 'commerce', 'collections'] },
];
const at = (root: unknown, path: readonly string[]) => {
  let v = root;
  for (const k of path) v = (v as Item | undefined)?.[k];
  return v;
};

/** A private, mutable copy of `s` for one reduction or plan. The Court journal's write-once
 * history (activation checkpoints and the recorded items of historyLists15) and, unless
 * `shareRegency` is false, the Regency journal are referenced instead of copied wherever they are
 * deeply frozen. A write to shared history throws (frozen data); it can never alter another state. */
export function forkCampaign15(
  s: State,
  shareRegency = true,
  world?: 'orders' | 'military',
): State {
  const d = s.courtActions15;
  const lean: Item = { ...s };
  // Order placement, response and commitment change the Court projection and accounts.
  // A v2 march also needs provinces, characters and armies, but never changes treaties.
  // Political suppression is refreshed after *every* request and may write to holdings.
  const sharedWorld: Item = {};
  if (world) {
    const share = (k: keyof State) => {
      if (frozen(s[k])) {
        sharedWorld[k] = s[k];
        delete lean[k];
      }
    };
    share('treaties');
    share('reports');
    if (!d?.state.politics?.military.some((m) => m.active) &&
        frozenLookup(s.holdings, noSuppression15))
      share('holdings');
    if (world === 'orders') {
      share('armies');
      share('provinces');
      share('characters');
      share('fortifications');
    }
  }
  const regency = shareRegency && frozen(s.regency15) ? s.regency15 : undefined;
  if (regency) lean.regency15 = undefined;
  const shared: { path: readonly string[]; items: readonly unknown[]; keep?: boolean[] }[] = [];
  for (const { path, finished } of historyLists15) {
    const items = at(s, path);
    if (!Array.isArray(items) || !items.length) continue;
    const complete = frozen(items) && (!finished || items.every(finished));
    const keep = complete ? undefined : items.map((x) => frozen(x) && (!finished || finished(x as Item)));
    if (keep && !keep.includes(true)) continue;
    // Shallow-copy each container on the way down once, then leave a placeholder per kept item.
    let from = s as unknown as Item,
      to = lean;
    for (const k of path.slice(0, -1)) {
      from = from[k] as Item;
      if (to[k] === from) to[k] = { ...from };
      to = to[k] as Item;
    }
    to[path.at(-1)!] = keep ? items.map((x, i) => (keep[i] ? null : x)) : [];
    shared.push({ path, items, keep });
  }
  const openings = d ? courtJournalOpenings15.filter((k) => frozen(d[k])) : [];
  if (d && openings.length) {
    if (lean.courtActions15 === d) lean.courtActions15 = { ...d };
    for (const k of openings) (lean.courtActions15 as Item)[k] = undefined;
  }
  const n = structuredClone(lean) as State;
  Object.assign(n, sharedWorld);
  if (regency) n.regency15 = regency;
  if (d) for (const k of openings) Object.assign(n.courtActions15!, { [k]: d[k] });
  for (const { path, items, keep } of shared) {
    const copy = at(n, path) as unknown[];
    if (keep) {
      for (let i = 0; i < items.length; i++) if (keep[i]) copy[i] = items[i];
    } else for (const item of items) copy.push(item);
  }
  return n;
}
function noSuppression15(holdings: State['holdings']) {
  // Political flags alone do not require a write in refreshPoliticalMilitary15.
  return !holdings.some((h) => h.suppression15 && h.suppression15.military !== 0);
}

/** A short order, a non-final slot or military movement on a deeply frozen world.
 * The scheduler chooses that scope in forkStep15. Copy just the writable records
 * and append targets. Any write outside this set fails on a frozen object before
 * publication, leaving the full private-copy retry available. */
export function forkOrder15(
  s: State,
  request: CourtRequest15,
  intentRealm?: string,
): State {
  const military = request.kind === 'military' || request.kind === 'controller-military';
  const d = s.courtActions15!, p = d.state;
  if (!isImmutableData(s))
    return forkCampaign15(s, true, request.kind === 'resolve' ? undefined : military ? 'military' : 'orders');
  const state = { ...p };
  const n = {
    ...s,
    realms: s.realms.map((r) => ({ ...r })),
    courtActions15: { ...d, state },
  };
  // Post-incorporation permission checks can rewrite status/reason on
  // transferred contracts and lines, even during an otherwise narrow order.
  if (p.incorporations?.length) {
    n.tradeRoutes = s.tradeRoutes.map(r => r.reason?.startsWith('Title transfer:') ? { ...r } : r);
    if (s.leyLines)
      n.leyLines = s.leyLines.map(l => l.reason?.startsWith('Title transfer:') ? { ...l } : l);
  }
  if (request.kind === 'end-slot' || request.kind === 'controller-end') {
    n.domainTurn = { ...s.domainTurn! };
    state.endedSlots = p.endedSlots.slice();
  }
  if (request.kind === 'reserve') state.orders = p.orders.slice();
  else if ('orderId' in request)
    state.orders = p.orders.map((o) => o.id === request.orderId ? structuredClone(o) : o);
  if (request.kind === 'resolve') {
    // Earned training appends a new revision. Earlier character sheets remain immutable.
    if (s.characterEditor)
      n.characterEditor = { ...s.characterEditor, revisions: s.characterEditor.revisions.slice() };
    const order = p.orders.find((o) => o.id === request.orderId);
    const kind = order?.order.kind;
    if (kind === 'rule-province' || kind === 'rule-holding' || kind === 'realm-rule' ||
        kind === 'create-holding') {
      const target = order!.quote.targets[order!.index]?.provinceId;
      if (kind === 'rule-province')
        n.provinces = s.provinces.map((r) => r.id === target ? { ...r } : r);
      n.holdings = kind === 'create-holding' ? s.holdings.slice()
        : s.holdings.map((h) => h.provinceId === target ? { ...h } : h);
    } else if (order?.order.kind === 'diplomacy' && !order.order.assets?.length &&
        order.order.treaty !== 'vassal') {
      // Payment is journaled separately. No property or court can change
      // hands here. The agreement can replace a treaty and remove declarations.
      const { targetRealmId } = order.order;
      const from = order.authorization.realmId;
      n.treaties = s.treaties.map(t => t.a === from && t.b === targetRealmId ||
        t.b === from && t.a === targetRealmId ? { ...t } : t);
      if (s.tributes) n.tributes = s.tributes.slice();
    } else if (kind === 'build-road') {
      if (s.roads) n.roads = s.roads.slice();
    } else if (kind === 'fortify') {
      if (s.fortifications) n.fortifications = structuredClone(s.fortifications);
      n.provinces = s.provinces.map((r) => ({ ...r }));
    } else return forkCampaign15(s);
    if (p.characterProgress)
      state.characterProgress = {
        ...p.characterProgress, awards: p.characterProgress.awards.slice(),
        ...(p.characterProgress.training ? { training: p.characterProgress.training.slice() } : {}),
      };
  }
  const actor = 'authorization' in request ? request.authorization.realmId : undefined;
  if (p.originalAI)
    state.originalAI = {
      ...p.originalAI,
      realms: p.originalAI.realms.map((r) => r.realmId === actor || r.realmId === intentRealm
        ? { ...r, tried: r.tried.slice() } : r),
    };
  if (p.strategicItems)
    state.strategicItems = { ...p.strategicItems, sightings: p.strategicItems.sightings.slice() };
  if (p.politics) {
    const politics = p.politics;
    state.politics = {
      ...politics,
      contested: politics.contested.map((c) => ({ ...c })),
      preparations: politics.preparations.map((c) => ({ ...c })),
      military: politics.military.map((c) => ({ ...c })),
      occupationFunding: military ? politics.occupationFunding.slice() : politics.occupationFunding,
    };
    if (politics.military.some((m) => m.active) || !frozenLookup(s.holdings, noSuppression15))
      n.holdings = structuredClone(s.holdings);
  }
  if (military) {
    n.log = s.log.slice();
    n.provinces = s.provinces.map((r) => ({ ...r }));
    if (s.characters) n.characters = s.characters.map((r) => ({ ...r }));
    n.armies = s.armies.map((a) => ({ ...a, units: a.units.map((u) => ({ ...u })) }));
    if (p.military) {
      const m = p.military;
      state.military = { ...m, reports: m.reports.slice(), funding: m.funding.slice() };
      if (m.engagements) state.military.engagements = m.engagements.slice();
      if (m.pillages) state.military.pillages = m.pillages.slice();
    }
  }
  return n;
}

/** History items of the private copy `shadow` that hold exactly the frozen state's recorded
 * data (a member holding undefined counting as absent) become the state's own frozen items, so
 * that later copies of the shadow share them. Contents are unchanged. */
export function adoptHistory15(shadow: State, s: State): void {
  for (const { path, finished } of historyLists15) {
    const mine = at(shadow, path),
      recorded = at(s, path);
    if (mine === recorded || !Array.isArray(mine) || !Array.isArray(recorded) || isImmutableData(mine)) continue;
    for (let i = 0; i < mine.length && i < recorded.length; i++) {
      const item = recorded[i];
      if (
        item !== mine[i] &&
        frozen(item) &&
        (!finished || finished(item as Item)) &&
        sameDefinedData(mine[i], item)
      )
        mine[i] = item;
    }
  }
}

/** After a reduction of the deeply frozen `parent`, parts of the private copy `next` that still
 * hold exactly the parent's data are replaced by the parent's own frozen objects. Contents are
 * unchanged; the next step then neither re-freezes nor re-validates them. */
export function shareUnchanged15(next: State, parent: State): void {
  // A move refreshes all provinces, and resource transfers visit all balances.
  // Keep the exact old rows even when another row changes. The per-row codecs
  // then have to validate only those rows that were actually written.
  for (const k of ['realms', 'provinces', 'armies', 'holdings'] as const) {
    const list: unknown[] = next[k], old = parent[k];
    if (list === old || !isImmutableData(old) || isImmutableData(list)) continue;
    for (let i = 0; i < list.length && i < old.length; i++)
      if (list[i] !== old[i] && sameData(list[i], old[i])) list[i] = old[i];
  }
  const share = (to: Record<string, unknown>, from: Record<string, unknown>, skip: string[]) => {
    for (const k of Object.keys(to)) {
      const v = to[k],
        old = from[k];
      if (!skip.includes(k) && v !== old && frozen(old) && typeof v === 'object' && sameData(v, old))
        to[k] = old;
    }
  };
  // Journals are shared piecewise by forkCampaign15 and the Regency batch instead.
  share(next, parent, ['courtActions15', 'regency15']);
  if (next.courtActions15 && parent.courtActions15)
    share(next.courtActions15.state, parent.courtActions15.state, ['maintenance']);
}

type Codec = z.ZodType;
/** Codec results for deeply frozen values, by identity: the same immutable object always encodes
 * to the same wire form (or the same error). Mutable values are encoded every time. */
const wires = new WeakMap<Codec, WeakMap<object, unknown>>();
function encodePart(codec: Codec, value: unknown): unknown {
  if (!frozen(value)) return z.encode(codec, value as never);
  let known = wires.get(codec);
  if (!known) wires.set(codec, (known = new WeakMap()));
  if (known.has(value)) return known.get(value);
  const wire = z.encode(codec, value as never);
  known.set(value, wire);
  return wire;
}
const noUnknownKeys = (value: object, shape: object) => {
  for (const k of Object.keys(value)) if (!Object.hasOwn(shape, k)) throw Error('Unrecognized key');
};
const boundaryCodec15 = maintenanceProjection15Codec.shape.boundaries.element;
const recordWires = new WeakMap<Codec, WeakMap<object, unknown[]>>();
// Only arrays without array-level constraints may be split this way. Index explicitly
// so that a sparse element is still checked by its codec, just as in Zod.
function records(codec: Codec, values: unknown) {
  if (!Array.isArray(values)) throw Error('Expected journal records');
  let known: WeakMap<object, unknown[]> | undefined;
  if (frozen(values)) {
    known = recordWires.get(codec);
    if (!known) recordWires.set(codec, (known = new WeakMap()));
    const prior = known.get(values);
    if (prior) return prior;
  }
  const wire = new Array<unknown>(values.length);
  for (let i = 0; i < values.length; i++) wire[i] = encodePart(codec, values[i]);
  if (known) {
    Object.freeze(wire);
    known.set(values, wire);
  }
  return wire;
}

function encodeMilitary(value: NonNullable<CourtProjection15['military']>) {
  const shape = militaryProjection15Codec.shape;
  noUnknownKeys(value, shape);
  const encoded: Record<string, unknown> = {};
  for (const k of Object.keys(shape) as (keyof typeof shape)[])
    encoded[k] = k === 'reports' ? records(shape.reports.element, value.reports) : encodePart(shape[k], value[k]);
  return encoded;
}
/** z.encode(courtProjection15Codec, p), member by member: these strict objects have no
 * cross-field checks, so each member (and each Maintenance boundary) is encoded on its own and a
 * frozen one only once. Any failure re-encodes the whole projection to raise its usual error. */
export function encodeCourtProjection15(p: CourtProjection15): z.input<typeof courtProjection15Codec> {
  try {
    const shape = courtProjection15Codec.shape as unknown as Record<string, Codec>,
      wire: Record<string, unknown> = {};
    noUnknownKeys(p, shape);
    for (const k of Object.keys(shape)) {
      const v = (p as Record<string, unknown>)[k];
      if (k === 'orders' || k === 'endedSlots') {
        wire[k] = records(courtProjection15Codec.shape[k].element, v);
      } else if (k === 'military' && p.military) {
        wire[k] = encodeMilitary(p.military);
      } else if (k === 'characterProgress' && p.characterProgress) {
        // XP is cumulative even in recent history. A new award must not force a
        // fresh schema walk over every unchanged award from earlier seasons.
        const progress = p.characterProgress;
        const fields = characterProgress15Codec.shape;
        noUnknownKeys(progress, fields);
        const encoded: Record<string, unknown> = {};
        for (const key of Object.keys(fields) as (keyof typeof fields)[])
          if (key === 'awards') encoded[key] = records(fields.awards.element, progress.awards);
          else if (Object.hasOwn(progress, key) || (key !== 'purses' && key !== 'training'))
            encoded[key] = encodePart(fields[key], progress[key]);
        wire[k] = encoded;
      } else if (k === 'maintenance' && v) {
        const m = v as NonNullable<CourtProjection15['maintenance']>;
        noUnknownKeys(m, maintenanceProjection15Codec.shape);
        wire[k] = { boundaries: records(boundaryCodec15, m.boundaries) };
      } else wire[k] = encodePart(shape[k]!, v);
    }
    return wire as z.input<typeof courtProjection15Codec>;
  } catch {
    return z.encode(courtProjection15Codec, p);
  }
}
/** z.encode(regencyProjection15Codec, p) in the same way: receipts and reservations are encoded
 * record by record, a frozen record only once. */
export function encodeRegencyProjection15(
  p: RegencyProjection15,
): z.input<typeof regencyProjection15Codec> {
  try {
    const shape = regencyProjection15Codec.shape as unknown as Record<string, Codec>,
      wire: Record<string, unknown> = {};
    noUnknownKeys(p, shape);
    for (const k of Object.keys(shape)) {
      const v = (p as Record<string, unknown>)[k];
      if (k !== 'receipts' && k !== 'reservations') {
        wire[k] = encodePart(shape[k]!, v);
        continue;
      }
      const record = regencyProjection15Codec.shape[k].element;
      wire[k] = records(record, v);
    }
    return wire as z.input<typeof regencyProjection15Codec>;
  } catch {
    return z.encode(regencyProjection15Codec, p);
  }
}
/** Same acceptance as z.encode(birthright15CampaignCodec, s), member by member, with the Court
 * and Regency journals checked per checkpoint, event and projection member. A deeply frozen part
 * that already passed is not encoded again; any failure runs the whole encode for its error. */
const shapedCampaigns = new WeakSet<State>();
export function validateCampaignShape15(s: State): void {
  if (isImmutableData(s) && shapedCampaigns.has(s)) return;
  campaignMembers15(s, true);
  if (isImmutableData(s)) shapedCampaigns.add(s);
}
/** The very same member encodings used to validate a command, in schema order.
 * The caller stringifies immediately. Never expose mutable cache entries to the UI. */
export function encodeCampaign15(s: State): z.input<typeof birthright15CampaignCodec> {
  return campaignMembers15(s, false);
}
function campaignMembers15(s: State, validateOnly: boolean): z.input<typeof birthright15CampaignCodec> {
  try {
    const shape = birthright15CampaignCodec.shape as unknown as Record<string, Codec>;
    const wire: Record<string, unknown> = {};
    for (const k of Object.keys(shape)) {
      if (k === 'courtActions15' && s.courtActions15) {
        // A resumed check validates each new event, opening and projection. The
        // strict outer key set must still be checked even on this exact state.
        if (validateOnly && verifiedCourtShape15(s))
          noUnknownKeys(s.courtActions15, courtActions15Codec.shape);
        else wire[k] = encodeCourtJournal15(s.courtActions15);
      }
      else if (k === 'regency15' && s.regency15) {
        if (validateOnly && verifiedRegencyProjection15(s.regency15)) continue;
        const r = s.regency15,
          journal = regencyState15Codec.shape as unknown as Record<string, Codec>,
          encoded: Record<string, unknown> = {};
        noUnknownKeys(r, journal);
        for (const j of Object.keys(journal))
          if (j === 'events') encoded[j] = records(regencyState15Codec.shape.events.element, r.events);
          else if (j === 'state') encoded[j] = encodeRegencyProjection15(r.state);
          else encoded[j] = encodePart(journal[j]!, (r as Record<string, unknown>)[j]);
        wire[k] = encoded;
      } else if (k === 'log' || k === 'realms' || k === 'provinces' || k === 'armies' || k === 'holdings')
        wire[k] = records(birthright15CampaignCodec.shape[k].element, s[k]);
      else wire[k] = encodePart(shape[k]!, (s as Record<string, unknown>)[k]);
    }
    return wire as z.input<typeof birthright15CampaignCodec>;
  } catch {
    return z.encode(birthright15CampaignCodec, s);
  }
}
function encodeCourtJournal15(d: CourtActionsState15) {
  const shape = courtActions15Codec.shape as unknown as Record<string, Codec>;
  const wire: Record<string, unknown> = {};
  noUnknownKeys(d, shape);
  for (const k of Object.keys(shape))
    if (k === 'events') wire[k] = records(courtEvent15Codec, d.events);
    else if (k === 'state') wire[k] = encodeCourtProjection15(d.state);
    else wire[k] = encodePart(shape[k]!, (d as Record<string, unknown>)[k]);
  return wire;
}
