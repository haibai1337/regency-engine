import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import type { OriginalDisc } from './disc.ts';

const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

/** A single data track, starting at sector zero. No paths outside the CUE directory. */
export function discImage(file: string) {
  const full = realpathSync(file);
  const ext = extname(full).toLowerCase();
  if (ext === '.bin' || ext === '.iso') return full;
  if (ext !== '.cue' || statSync(full).size > 16_384)
    throw Error('Expected a BIN, single-track BIN/CUE or ISO image.');
  const cue = readFileSync(full, 'utf8').replace(/^\s*REM\b.*$/gim, '').trim();
  const match = /^FILE\s+(?:"([^"\\/:*\r\n]+\.bin)"|([^\s"\\/:*]+\.bin))\s+BINARY\s+TRACK\s+01\s+MODE1\/2352\s+INDEX\s+01\s+00:00:00$/i.exec(cue);
  if (!match) throw Error('Unsupported CUE layout. Expected one MODE1/2352 binary track.');
  const bin = realpathSync(resolve(dirname(full), (match[1] ?? match[2])!));
  if (dirname(bin) !== dirname(full)) throw Error('The BIN must be beside the CUE.');
  return bin;
}

/** Only qualified input ranges. Some BIRTHV10 images lack the last WINBR sector. */
export function checkBirthV10(disc: OriginalDisc) {
  if (disc.volume !== 'BIRTHV10') throw Error('Unsupported disc. Expected BIRTHV10.');
  const entries = new Set<string>();
  for (const { name } of disc.entries) {
    const key = name.toUpperCase();
    if (entries.has(key) || /[\p{Cc}<>:"|?*\\]|[. ](?:\/|$)/u.test(name))
      throw Error('Invalid BIRTHV10 directory entry');
    entries.add(key);
  }
  for (const name of ['STRDAT.DAT', 'RESFILES/UI.RES', 'RESFILES/MAP.RES', 'GRAPHICS/DEFAULT.COL'])
    if (!entries.has(name)) throw Error('Incomplete BIRTHV10 disc. Missing ' + name);
  const exe = Buffer.from(disc.filePrefix('WINBR.EXE', 1_693_696));
  if (digest(exe) !== '7d77f6bc47ea8f727682053bbcd5a448a8ad02550d5d1507490b936a3cd9cf21' ||
      digest(disc.file('RLMSTART.DAT')) !== '34cdf204908be6fa43438f1341a9078d672865988a59f7a0f0eb596f1fe094e6')
    throw Error('Unsupported BIRTHV10 executable prefix or campaign template.');
  return exe;
}
