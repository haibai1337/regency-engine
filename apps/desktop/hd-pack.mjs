// Read-only consumer shared by the desktop shell and the private build verifier.
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const format = 1;
export const target = '0.9-b3';
export const cardFile = 'original/unit-battlecards/manifest.json';
export const rosterFile = 'original/enhanced/battlefield/roster-cards/v1/manifest.json';
const seawardFaces = 'art/seaward/faces.png';
const palace = 'art/anuire/palace-v1.png';
// Only the original Final Beta needs these two files alongside its unmodified pack.
const originalBeta3 = '5a54389a1e5943cc227d4b84507147e36eb51fbe15753e1cef1b7a0275e5afa2';
const supplements = [
  [seawardFaces, 'faces.png', 2679178, 'e9cfc3ad864e85071be788c223a4bad420f239768d741861efc7ddd4b3936ef1'],
  [palace, 'palace-v1.png', 48982, 'ac26318a61dcb7f7b0aa48cedbb0554020814572819dbd24e091061ec7e740d4'],
];
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const revisionOf = (registry, matrix, entries) =>
  sha256(JSON.stringify([format, target, 'BIRTHV10', registry, matrix, entries]));
const digest = /^[a-f0-9]{64}$/;
export class PackError extends Error {
  constructor(cause) {
    super('HD.pack is missing, damaged or incompatible.', { cause });
  }
}

export function hdPath(name) {
  return (
    typeof name === 'string' &&
    name.length < 280 &&
    name.split('/').every((part) => /^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(part)) &&
    (name === cardFile ||
      name === rosterFile ||
      name === seawardFaces ||
      /^enhancements\/[\w-]+\.json$/.test(name) ||
      /^(?:art\/(?:anuire|branding)\/|original\/(?:enhanced\/|unit-battlecards\/approved\/)).+\.(?:png|webp|frame\.svg)$/.test(
        name,
      ))
  );
}

export function openHD(file) {
  let db;
  try {
    const size = statSync(file).size;
    db = new DatabaseSync(file, { readOnly: true, allowExtension: false });
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA cache_size=-2048');
    const one = (q) => Object.values(db.prepare(q).get())[0];
    if (
      one('PRAGMA user_version') !== format ||
      one('PRAGMA page_count') * one('PRAGMA page_size') !== size ||
      one('PRAGMA freelist_count') !== 0 ||
      db
        .prepare("SELECT name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name")
        .all()
        .map((row) => row.name)
        .join() !== 'assets,header,payload'
    )
      throw Error('Invalid container');
    const meta = db.prepare('SELECT * FROM header').get();
    if (
      meta.target !== target ||
      meta.profile !== 'BIRTHV10' ||
      !digest.test(meta.matrix) ||
      !digest.test(meta.registry) ||
      one('SELECT count(*) FROM header') !== 1
    )
      throw Error('Unsupported presentation');
    const entries = db.prepare('SELECT id,name,bytes,hash FROM assets ORDER BY id').all();
    const index = new Map();
    for (const row of entries) {
      if (
        !hdPath(row.name) ||
        index.has(row.name) ||
        row.id !== index.size + 1 ||
        !Number.isSafeInteger(row.bytes) ||
        row.bytes < 1 ||
        row.bytes > 64 * 1024 * 1024 ||
        !digest.test(row.hash)
      )
        throw Error('Invalid asset index');
      index.set(row.name, row);
    }
    if (
      revisionOf(meta.registry, meta.matrix, entries) !== meta.revision ||
      ![
        cardFile,
        rosterFile,
        'enhancements/art-selections.json',
        'art/branding/birthright-logo-hd.png',
        'original/enhanced/menu-relief.webp',
      ].every((name) => index.has(name))
    )
      throw Error('Incomplete asset index');
    const extra = new Map();
    if (meta.revision === originalBeta3) {
      for (const [name, filename, bytes, hash] of supplements) {
        const path = join(dirname(file), '0.9-b3-fix', filename);
        if (statSync(path).size !== bytes) throw Error('Incomplete Final Beta update');
        const data = readFileSync(path);
        if (sha256(data) !== hash) throw Error('Damaged Final Beta update');
        extra.set(name, data);
        index.set(name, { name, bytes, hash });
      }
    } else if (!index.has(seawardFaces) || !index.has(palace)) {
      throw Error('Missing Seaward or palace artwork');
    }
    const fetch = db.prepare('SELECT data FROM payload WHERE id=? AND length(data)=?');
    function read(name) {
      try {
        if (extra.has(name)) return new Uint8Array(extra.get(name));
        const { id, bytes, hash } = index.get(name);
        const row = fetch.get(id, bytes);
        if (!row || sha256(row.data) !== hash) throw Error('Corrupt HD asset ' + name);
        return row.data;
      } catch (error) {
        throw new PackError(error);
      }
    }
    return {
      meta,
      index,
      read,
      check() {
        if (
          one('PRAGMA integrity_check') !== 'ok' ||
          one('SELECT count(*) FROM payload') !== entries.length
        )
          throw Error('Invalid HD payloads');
      },
      close: () => db.close(),
    };
  } catch (error) {
    db?.close();
    throw new PackError(error);
  }
}
