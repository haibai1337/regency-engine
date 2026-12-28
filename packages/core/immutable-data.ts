/** Mark only recursively frozen plain data. Object.freeze on an outer object is insufficient. */
const immutable = new WeakSet<object>();
export function freezeData<T>(value: T): T {
  if (value === null || typeof value !== 'object' || immutable.has(value)) return value;
  if (
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  )
    throw Error('Immutable rules data must contain only plain objects and arrays');
  for (const child of Object.values(value)) freezeData(child);
  Object.freeze(value);
  immutable.add(value);
  return value;
}
export const isImmutableData = (value: object) => immutable.has(value);
// Only this constructor can prove an append. A cloned or decoded array, even
// one containing identical entries, has no such proof. Neither end is pinned.
const appended = new WeakMap<object, WeakSet<object>>();
export function appendFrozen<T>(prefix: readonly T[], tail: readonly T[]): T[] {
  if (!immutable.has(prefix)) throw Error('Expected a deeply frozen journal prefix');
  const result = [...prefix];
  for (const entry of tail) result.push(freezeData(entry));
  Object.freeze(result);
  immutable.add(result);
  appended.set(result, new WeakSet([prefix]));
  return result;
}
export function isFrozenAppend(prefix: readonly unknown[], result: readonly unknown[]): boolean {
  return prefix === result ? immutable.has(prefix) : appended.get(result)?.has(prefix) === true;
}
const lookups = new WeakMap<object, WeakMap<object, unknown>>();
/** A lookup derived from a deeply frozen value, built once per value: it can never change, so
 * neither can the lookup. A mutable value yields undefined and the caller scans it as before. */
export function frozenLookup<L extends object, R>(
  value: L | undefined,
  build: (value: L) => R,
): R | undefined {
  if (!value || !immutable.has(value)) return undefined;
  let built = lookups.get(build);
  if (!built) lookups.set(build, (built = new WeakMap()));
  if (!built.has(value)) built.set(value, build(value));
  return built.get(value) as R;
}
function firstById(list: readonly { id: string }[]) {
  const first = new Map<string, { id: string }>();
  for (const x of list) if (!first.has(x.id)) first.set(x.id, x);
  return first;
}
/** `list.find((x) => x.id === id)`: by index for a deeply frozen list, by that scan otherwise. */
export function findById<T extends { id: string }>(
  list: readonly T[] | undefined,
  id: string | undefined,
): T | undefined {
  if (!list || id === undefined) return undefined;
  const first = frozenLookup(list, firstById);
  return first ? (first.get(id) as T | undefined) : list.find((x) => x.id === id);
}
/** Exact structural equality of plain campaign data: same own keys (including keys holding
 * undefined), same array lengths and Object.is-identical primitives (bigint by value). */
export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return typeof a !== 'number' || Object.is(a, b);
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null)
    return typeof a === 'number' && typeof b === 'number' ? Object.is(a, b) : false;
  if (Array.isArray(a) !== Array.isArray(b) || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b))
    return false;
  if (Array.isArray(a)) {
    const y = b as unknown[];
    if (a.length !== y.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameData(a[i], y[i])) return false;
    return true;
  }
  const x = a as Record<string, unknown>,
    y = b as Record<string, unknown>,
    keys = Object.keys(x);
  if (keys.length !== Object.keys(y).length) return false;
  for (const k of keys) if (!Object.hasOwn(y, k) || !sameData(x[k], y[k])) return false;
  return true;
}
/** sameData, except that an object member holding undefined equals an absent one, as in every
 * serialized form of the data. Types, bigint values and array items are still compared exactly. */
export function sameDefinedData(a: unknown, b: unknown): boolean {
  if (a === b) return typeof a !== 'number' || Object.is(a, b);
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null)
    return typeof a === 'number' && typeof b === 'number' ? Object.is(a, b) : false;
  if (Array.isArray(a) !== Array.isArray(b) || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b))
    return false;
  if (Array.isArray(a)) {
    const y = b as unknown[];
    if (a.length !== y.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameDefinedData(a[i], y[i])) return false;
    return true;
  }
  const x = a as Record<string, unknown>,
    y = b as Record<string, unknown>;
  let defined = 0;
  for (const k of Object.keys(x)) {
    if (x[k] === undefined) continue;
    defined++;
    if (!Object.hasOwn(y, k) || !sameDefinedData(x[k], y[k])) return false;
  }
  for (const k of Object.keys(y)) if (y[k] !== undefined) defined--;
  return defined === 0;
}
