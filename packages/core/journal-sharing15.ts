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
} from './court-actions-state15';
import { maintenanceProjection15Codec } from './maintenance-state15';
import {
  regencyProjection15Codec,
  regencyState15Codec,
  type RegencyProjection15,
} from './regency-state15';
import { isImmutableData, sameData, sameDefinedData } from './immutable-data';

export const courtJournalOpenings15 = [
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
  { path: ['courtActions15', 'events'] },
  { path: ['courtActions15', 'state', 'endedSlots'] },
  {
    path: ['courtActions15', 'state', 'orders'],
    finished: (o) => o.status === 'completed' || o.status === 'released',
  },
  { path: ['courtActions15', 'state', 'military', 'reports'] },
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
export function forkCampaign15(s: State, shareRegency = true): State {
  const d = s.courtActions15;
  const lean: Item = { ...s };
  const regency = shareRegency && frozen(s.regency15) ? s.regency15 : undefined;
  if (regency) lean.regency15 = undefined;
  const shared: { path: readonly string[]; items: readonly unknown[]; keep: boolean[] }[] = [];
  for (const { path, finished } of historyLists15) {
    const items = at(s, path);
    if (!Array.isArray(items) || !items.length) continue;
    const keep = items.map((x) => frozen(x) && (!finished || finished(x as Item)));
    if (!keep.includes(true)) continue;
    // Shallow-copy each container on the way down once, then leave a placeholder per kept item.
    let from = s as unknown as Item,
      to = lean;
    for (const k of path.slice(0, -1)) {
      from = from[k] as Item;
      if (to[k] === from) to[k] = { ...from };
      to = to[k] as Item;
    }
    to[path.at(-1)!] = items.map((x, i) => (keep[i] ? null : x));
    shared.push({ path, items, keep });
  }
  const openings = d ? courtJournalOpenings15.filter((k) => frozen(d[k])) : [];
  if (d && openings.length) {
    if (lean.courtActions15 === d) lean.courtActions15 = { ...d };
    for (const k of openings) (lean.courtActions15 as Item)[k] = undefined;
  }
  const n = structuredClone(lean) as State;
  if (regency) n.regency15 = regency;
  if (d) for (const k of openings) Object.assign(n.courtActions15!, { [k]: d[k] });
  for (const { path, items, keep } of shared) {
    const copy = at(n, path) as unknown[];
    for (let i = 0; i < items.length; i++) if (keep[i]) copy[i] = items[i];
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
    if (!Array.isArray(mine) || !Array.isArray(recorded)) continue;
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
      if (k === 'maintenance' && v) {
        const m = v as NonNullable<CourtProjection15['maintenance']>;
        noUnknownKeys(m, maintenanceProjection15Codec.shape);
        if (!Array.isArray(m.boundaries)) throw Error('Invalid Maintenance boundaries');
        wire[k] = { boundaries: m.boundaries.map((b) => encodePart(boundaryCodec15, b)) };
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
      if (!Array.isArray(v)) throw Error('Invalid Regency records');
      const record = regencyProjection15Codec.shape[k].element;
      wire[k] = v.map((x) => encodePart(record, x));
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
  try {
    const shape = birthright15CampaignCodec.shape as unknown as Record<string, Codec>;
    for (const k of Object.keys(shape)) {
      if (k === 'courtActions15' && s.courtActions15) courtJournalShape15(s.courtActions15);
      else if (k === 'regency15' && s.regency15) {
        const r = s.regency15,
          journal = regencyState15Codec.shape as unknown as Record<string, Codec>;
        noUnknownKeys(r, journal);
        if (!Array.isArray(r.events)) throw Error('Invalid Regency events');
        for (const j of Object.keys(journal))
          if (j === 'events')
            for (const e of r.events) encodePart(regencyState15Codec.shape.events.element, e);
          else if (j === 'state') encodeRegencyProjection15(r.state);
          else encodePart(journal[j]!, (r as Record<string, unknown>)[j]);
      } else encodePart(shape[k]!, (s as Record<string, unknown>)[k]);
    }
  } catch {
    z.encode(birthright15CampaignCodec, s);
  }
  if (isImmutableData(s)) shapedCampaigns.add(s);
}
function courtJournalShape15(d: CourtActionsState15): void {
  const shape = courtActions15Codec.shape as unknown as Record<string, Codec>;
  noUnknownKeys(d, shape);
  if (!Array.isArray(d.events)) throw Error('Invalid Court events');
  for (const k of Object.keys(shape))
    if (k === 'events') for (const e of d.events) encodePart(courtEvent15Codec, e);
    else if (k === 'state') encodeCourtProjection15(d.state);
    else encodePart(shape[k]!, (d as Record<string, unknown>)[k]);
}
