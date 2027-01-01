import { terrainHash } from './terrain-catalog';

// Independent of all campaign storage. Only regenerable terrain belongs here.
const database = 'birthright-hd.terrain';
export const TERRAIN_DISK_BYTES = 128 * 1024 ** 2;
const maxEntry = 24 * 1024 ** 2;
const stores = ['entries', 'payloads'];
let epoch = 0;

export interface TerrainSlot {
  key: string;
  revision: string;
}
interface Entry extends TerrainSlot {
  producer?: string;
  bytes: number;
  digest: string;
  used: number;
  info: number[];
}

function connect() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    let expired = false;
    const timeout = setTimeout(() => {
      expired = true;
      reject(Error('Terrain storage timeout'));
    }, 1000);
    request.onupgradeneeded = () => {
      for (const name of stores) request.result.createObjectStore(name);
    };
    request.onerror = () => {
      clearTimeout(timeout);
      reject(request.error);
    };
    request.onsuccess = () => {
      clearTimeout(timeout);
      const db = request.result;
      if (expired) return db.close();
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

// Keep metadata and its blob in one transaction. Never await hashing, decoding
// or a different task while holding the transaction open.
async function transaction<T>(
  mode: IDBTransactionMode, run: (entries: IDBObjectStore, payloads: IDBObjectStore) => () => T,
) {
  const db = await connect();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      const timeout = setTimeout(() => {
        try { tx.abort(); } catch { /* Already committed. */ }
        reject(Error('Terrain transaction timeout'));
      }, 2000);
      tx.onabort = () => { clearTimeout(timeout); reject(tx.error); };
      try {
        const finish = run(tx.objectStore(stores[0]!), tx.objectStore(stores[1]!));
        tx.oncomplete = () => {
          clearTimeout(timeout);
          try { resolve(finish()); } catch (error) { reject(error); }
        };
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  } finally { db.close(); }
}

export async function clearTerrainCache() {
  epoch++;
  await transaction('readwrite', (entries, payloads) => {
    entries.clear();
    payloads.clear();
    return () => {};
  });
}

export function terrainVictims(rows: Pick<Entry, 'key' | 'bytes' | 'used'>[], key: string, bytes: number) {
  const older = rows.filter(row => row.key !== key);
  let total = older.reduce((n, row) => n + row.bytes, bytes);
  const victims = [];
  if (total > TERRAIN_DISK_BYTES) {
    for (const row of older.sort((a, b) => a.used - b.used)) {
      victims.push(row.key);
      total -= row.bytes;
      if (total <= TERRAIN_DISK_BYTES) break;
    }
  }
  return { victims, total };
}

// Bind the payload to its slot, dependency revision and decoding parameters.
// The LRU timestamp alone is mutable.
async function seal(slot: TerrainSlot, blob: Blob, info: number[], producer?: string) {
  const header = JSON.stringify([slot.key, slot.revision, blob.size, info, producer]);
  return terrainHash(await new Blob([header, blob]).arrayBuffer());
}

export class TerrainCache {
  readonly stats = { hits: 0, misses: 0, invalid: 0, errors: 0, writes: 0, evictions: 0, bytes: 0 };
  private counted = false;
  private readonly known = new Map<string, string>();
  private disabled = false;
  private readOnly = false;
  get writable() { return !this.disabled && !this.readOnly; }
  get generation() { return epoch; }

  // A restored pack can make an old repair redundant. The initial layout
  // lookup inventories metadata, so normal packed reads incur no disk lookup.
  packed(key: string) {
    const digest = this.known.get(key);
    if (digest) this.update(key, digest, false, epoch);
  }

  private update(key: string, digest: string | undefined, keep: boolean, start: number) {
    if (!keep) this.known.delete(key);
    // A late touch/repair must not overwrite a newer generation or undo a clear.
    void transaction('readwrite', (entries, payloads) => {
      const current = entries.get(key);
      let removed = 0;
      current.onsuccess = () => {
        if (start !== epoch || current.result?.digest !== digest) return;
        if (keep && current.result) entries.put({ ...current.result, used: Date.now() }, key);
        else {
          removed = current.result?.bytes ?? 0;
          entries.delete(key);
          payloads.delete(key);
        }
      };
      return () => { this.stats.bytes = Math.max(0, this.stats.bytes - removed); };
    }).catch(() => this.stats.errors++);
  }

  async read<T>(slot: TerrainSlot, decode: (blob: Blob, info: number[]) => Promise<T>, shader?: string) {
    if (this.disabled) return;
    try {
      const start = epoch;
      const { entry, blob } = await transaction('readonly', (entries, payloads) => {
        const meta = entries.get(slot.key), data = payloads.get(slot.key);
        const sizes = this.counted ? null : entries.getAll();
        return () => {
          if (sizes && !this.counted) {
            for (const row of sizes.result) {
              if (!row?.key || !Number.isSafeInteger(row.bytes)) continue;
              this.known.set(row.key, row.digest);
              this.stats.bytes += row.bytes;
            }
            this.counted = true;
          }
          return { entry: meta.result as Entry | undefined, blob: data.result as Blob | undefined };
        };
      });
      if (!entry && !blob) {
        this.stats.misses++;
        return;
      }
      let result: T | undefined;
      try {
        if (entry && entry.key === slot.key && entry.revision === slot.revision &&
            blob instanceof Blob && blob.size === entry.bytes && blob.size > 0 && blob.size <= maxEntry &&
            (!entry.producer || entry.producer === shader) &&
            Array.isArray(entry.info) && entry.digest === await seal(slot, blob, entry.info, entry.producer)) {
          result = await decode(blob, entry.info);
        }
      } catch { /* An incomplete PNG or invalid placement is a cache miss. */ }
      if (result === undefined) this.stats.invalid++;
      else this.stats.hits++;
      this.update(slot.key, entry?.digest, result !== undefined, start);
      return result;
    } catch {
      this.stats.errors++;
      this.disabled = true;
    }
  }

  async write(slot: TerrainSlot, blob: Blob, info: number[], start: number, producer?: string) {
    if (!this.writable || start !== epoch || !blob.size || blob.size > maxEntry) return;
    try {
      const digest = await seal(slot, blob, info, producer);
      await transaction('readwrite', (entries, payloads) => {
        const all = entries.getAll();
        let change: ReturnType<typeof terrainVictims> | undefined;
        all.onsuccess = () => {
          if (start !== epoch) return;
          change = terrainVictims(all.result, slot.key, blob.size);
          for (const key of change.victims) {
            entries.delete(key);
            payloads.delete(key);
          }
          const entry: Entry = { ...slot, info, producer, digest, used: Date.now(), bytes: blob.size };
          try {
            payloads.put(blob, slot.key);
            entries.put(entry, slot.key);
          } catch { entries.transaction.abort(); }
        };
        return () => {
          if (!change) return;
          this.stats.writes++;
          this.known.set(slot.key, digest);
          for (const key of change.victims) this.known.delete(key);
          this.stats.evictions += change.victims.length;
          this.stats.bytes = change.total;
          this.counted = true;
        };
      });
    } catch {
      // Quota/abort leaves the previous committed pair and every other store intact.
      this.stats.errors++;
      this.readOnly = true;
    }
  }
}
