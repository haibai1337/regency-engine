/** JSON canonical form v1: sorted object keys, ordered arrays, JSON scalar encoding.
 * Deliberately rejects values JSON would silently discard or coerce. */
export function canonicalOverlayJSON(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${Array.from(value, canonicalOverlayJSON).join(',')}]`;
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype)
    return `{${Object.keys(value)
      .sort()
      .map(
        (k) =>
          `${JSON.stringify(k)}:${canonicalOverlayJSON((value as Record<string, unknown>)[k])}`,
      )
      .join(',')}}`;
  throw new Error('Overlay content must be plain, finite JSON');
}

/** Same result as comparing two canonicalOverlayJSON strings, without building them.
 * Unsupported (non-plain, non-finite or undefined) values throw the same error. */
export function canonicalOverlayEqual(a: unknown, b: unknown): boolean {
  const scalar = (v: unknown) =>
    v === null ||
    typeof v === 'string' ||
    typeof v === 'boolean' ||
    (typeof v === 'number' && Number.isFinite(v));
  const plain = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
  if (!scalar(a) && !Array.isArray(a) && !plain(a)) throw new Error('Overlay content must be plain, finite JSON');
  if (!scalar(b) && !Array.isArray(b) && !plain(b)) throw new Error('Overlay content must be plain, finite JSON');
  if (scalar(a) || scalar(b)) return a === b;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!canonicalOverlayEqual(a[i], b[i])) return false;
    return true;
  }
  const x = a as Record<string, unknown>,
    y = b as Record<string, unknown>,
    keys = Object.keys(x);
  if (keys.length !== Object.keys(y).length) return false;
  for (const k of keys) if (!Object.hasOwn(y, k) || !canonicalOverlayEqual(x[k], y[k])) return false;
  return true;
}

/** Same result as comparing canonicalOverlayJSON(JSON.parse(JSON.stringify(x, bigint→string)))
 * for both values: equality of their JSON forms, with bigint as decimal strings, regardless of
 * key order. Neither string is built. Top-level values must not be undefined. */
export function sameJSONForm(a: unknown, b: unknown): boolean {
  return sameForm(jsonForm(a, ''), jsonForm(b, ''));
}
const omittedJSON = (v: unknown) =>
  v === undefined || typeof v === 'function' || typeof v === 'symbol';
/** One JSON.stringify property step: toJSON, the bigint replacer, primitive wrappers, numbers. */
function jsonForm(v: unknown, key: string): unknown {
  if (
    (typeof v === 'object' || typeof v === 'bigint') &&
    v !== null &&
    typeof (v as { toJSON?: unknown }).toJSON === 'function'
  )
    v = (v as { toJSON(k: string): unknown }).toJSON(key);
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Number || v instanceof String || v instanceof Boolean) v = v.valueOf();
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  return omittedJSON(v) ? undefined : v;
}
function sameForm(a: unknown, b: unknown): boolean {
  // Omitted values serialize as null inside arrays (object members are dropped by the caller).
  if (a === undefined) a = null;
  if (b === undefined) b = null;
  const oa = typeof a === 'object' && a !== null,
    ob = typeof b === 'object' && b !== null;
  if (!oa || !ob) return !oa && !ob && a === b;
  if (a === b) return true; // One object has one JSON form.
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const y = b as unknown[];
    if (a.length !== y.length) return false;
    for (let i = 0; i < a.length; i++)
      if (!sameForm(jsonForm(a[i], String(i)), jsonForm(y[i], String(i)))) return false;
    return true;
  }
  const x = a as Record<string, unknown>,
    y = b as Record<string, unknown>;
  let present = 0;
  for (const k of Object.keys(x)) {
    const v = jsonForm(x[k], k);
    if (v === undefined) continue;
    present++;
    if (!Object.hasOwn(y, k)) return false;
    const w = jsonForm(y[k], k);
    if (w === undefined || !sameForm(v, w)) return false;
  }
  let other = 0;
  for (const k of Object.keys(y)) if (jsonForm(y[k], k) !== undefined) other++;
  return present === other;
}

// SHA-256 (FIPS 180-4). Synchronous so the existing save loader stays synchronous;
// no Node/filesystem dependency is introduced into the browser/headless core.
const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
const rotr = (n: number, b: number) => (n >>> b) | (n << (32 - b));
export function sha256Text(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const size = Math.ceil((bytes.length + 9) / 64) * 64;
  const data = new Uint8Array(size);
  data.set(bytes);
  data[bytes.length] = 0x80;
  const view = new DataView(data.buffer);
  view.setUint32(size - 8, Math.floor(bytes.length / 0x20000000));
  view.setUint32(size - 4, bytes.length * 8);
  const hash = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const w = new Uint32Array(64);
  for (let offset = 0; offset < size; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15]!,
        b = w[i - 2]!;
      w[i] =
        (w[i - 16]! +
          (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) +
          w[i - 7]! +
          (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10))) >>>
        0;
    }
    let [a, b, c, d, e, f, g, h] = hash as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    for (let i = 0; i < 64; i++) {
      const t1 =
        (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => (hash[i] = (hash[i]! + v) >>> 0));
  }
  return hash.map((v) => v.toString(16).padStart(8, '0')).join('');
}
export const overlayFingerprint = (content: unknown) => sha256Text(canonicalOverlayJSON(content));
