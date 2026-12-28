import { isFrozenAppend } from './immutable-data';

/** Difference between two plain-data values (objects, arrays, primitives, bigint). Parts that are
 * the same object, or hold equal data, are left out; `patchData` on data equal to `prev` yields
 * data equal to `next` and keeps every untouched part of `prev` by reference. */
export type DataPatch =
  | { v: unknown } // replaced
  | { o: Record<string, DataPatch>; d?: string[] } // changed and deleted members
  | { a: number; i: [number, DataPatch][] }; // new length and changed items
const container = (v: unknown): v is object => typeof v === 'object' && v !== null;
/** `undefined` means no difference. */
export function diffData(prev: unknown, next: unknown): DataPatch | undefined {
  if (Object.is(prev, next)) return undefined;
  if (!container(prev) || !container(next) || Array.isArray(prev) !== Array.isArray(next))
    return { v: next };
  if (Array.isArray(next)) {
    const before = prev as unknown[],
      i: [number, DataPatch][] = [];
    const start = isFrozenAppend(before, next) ? before.length : 0;
    for (let k = start; k < next.length; k++) {
      const d = k < before.length ? diffData(before[k], next[k]) : { v: next[k] };
      if (d) i.push([k, d]);
    }
    return i.length || next.length !== before.length ? { a: next.length, i } : undefined;
  }
  const before = prev as Record<string, unknown>,
    after = next as Record<string, unknown>,
    o: Record<string, DataPatch> = {};
  let changed = false;
  for (const k of Object.keys(after)) {
    const d = Object.hasOwn(before, k) ? diffData(before[k], after[k]) : { v: after[k] };
    if (d) {
      o[k] = d;
      changed = true;
    }
  }
  const d = Object.keys(before).filter((k) => !Object.hasOwn(after, k));
  return changed || d.length ? { o, ...(d.length ? { d } : {}) } : undefined;
}
export function patchData<T>(prev: T, patch: DataPatch | undefined): T {
  if (!patch) return prev;
  if ('v' in patch) return patch.v as T;
  if ('a' in patch) {
    const copy = (prev as unknown[]).slice(0, patch.a);
    for (const [k, d] of patch.i) copy[k] = patchData(copy[k], d);
    return copy as T;
  }
  const copy = { ...(prev as Record<string, unknown>) };
  for (const k of patch.d ?? []) delete copy[k];
  for (const [k, d] of Object.entries(patch.o)) copy[k] = patchData(copy[k], d);
  return copy as T;
}
