import {
  existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statfsSync,
  statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import fs, { rm } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { OriginalDisc } from '../../packages/import-tools/disc.ts';
import { checkBirthV10, discImage } from '../../packages/import-tools/birthv10.ts';
import { cardFile, PackError } from './hd-pack.mjs';
import { openLocalContent } from '../../scripts/local-content.ts';

const idPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const read = file => JSON.parse(readFileSync(file, 'utf8'));
export function inspectImage(file) {
  const format = { '.bin': 'BIN', '.cue': 'BIN/CUE', '.iso': 'ISO' }[extname(file).toLowerCase()];
  const image = discImage(file);
  const disc = new OriginalDisc(image, !image.toLowerCase().endsWith('.iso'));
  try {
    checkBirthV10(disc);
    return { name: basename(file), format, profile: disc.volume };
  } finally { disc.close(); }
}

export function importError(error) {
  const message = String(error?.message ?? error);
  if (error?.code === 'ENOSPC' || /ENOSPC|disk full/i.test(message))
    return 'Not enough free space. Free at least 650 MB on the drive containing your local app data and retry.';
  if (/EACCES|EPERM|EROFS|EBUSY/.test(error?.code ?? '') || /EACCES|EPERM|EROFS|EBUSY/.test(message))
    return 'Access denied. Check that the image is readable and that you can write to your local app data.';
  if (error?.code === 'ENOENT' || /ENOENT/.test(message))
    return 'A required file was not found. Keep the image available and any matching BIN beside its CUE.';
  if (/CUE layout|BIN must be beside/.test(message))
    return 'Select a single MODE1/2352 CUE and its matching BIN in the same folder.';
  if (/primary ISO9660|Unsupported disc|Expected a BIN|Unsupported BIRTHV10/.test(message))
    return 'This disc is not supported. Select an original BIRTHV10 BIN, BIN/CUE or ISO image.';
  if (/presentation/.test(message))
    return 'The application’s HD files are missing or incompatible. Restore the portable folder and try again.';
  if (/Missing|Incomplete|missing/.test(message))
    return 'Required game resources are missing. Select a complete BIRTHV10 image.';
  return 'The image is damaged or incomplete. Check your original game files and try again.';
}

export function atomicWrite(file, text) {
  const temp = join(dirname(file), '.' + randomUUID() + '.tmp');
  try {
    writeFileSync(temp, text, { flag: 'wx', flush: true });
    renameSync(temp, file);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
}

// Only the app's fixed slots cross IPC. No renderer-supplied path reaches the filesystem.
export function storageFile(root, key) {
  if (key === 'birthright-hd.settings') return join(root, 'settings', 'preferences.json');
  if (typeof key !== 'string' || !/^birthright-hd\.(auto|save)\.[a-zA-Z0-9._-]{1,200}$/.test(key))
    throw Error('Invalid slot');
  const id = createHash('sha256').update(key).digest('hex').slice(0, 24);
  return join(root, 'saves', (key.startsWith('birthright-hd.auto.') ? 'auto-' : 'manual-') + id + '.json');
}

const slotBytes = 128 * 1024 * 1024;
const tooLarge = 'Campaign exceeds the supported file size. The existing save was left intact.';

async function readSlot(file) {
  const handle = await fs.open(file, 'r').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!handle) return null;
  try {
    if ((await handle.stat()).size > slotBytes) throw Error(tooLarge);
    return await handle.readFile('utf8');
  } finally { await handle.close(); }
}

async function replaceSlot(file, value, recovering) {
  if (typeof value !== 'string' || !value) throw Error('Invalid campaign data.');
  if (Buffer.byteLength(value) > slotBytes) throw Error(tooLarge);
  const temp = join(dirname(file), '.' + randomUUID() + '.tmp');
  const backup = temp + '.previous';
  try {
    await fs.writeFile(temp, value, { flag: 'wx', flush: true });
    if (!recovering) {
      // The old file is immutable. Publish a second name for it before replacing
      // the primary. Fall back to a flushed copy on volumes without hard links.
      let exists = true;
      try {
        await fs.link(file, backup);
      } catch (error) {
        if (error.code === 'ENOENT') exists = false;
        else {
          if (!['EPERM', 'ENOTSUP', 'ENOSYS', 'EXDEV', 'EINVAL'].includes(error.code)) throw error;
          const prior = await readSlot(file);
          if (prior === null) exists = false;
          else await fs.writeFile(backup, prior, { flag: 'wx', flush: true });
        }
      }
      if (exists) await fs.rename(backup, file + '.previous');
    }
    await fs.rename(temp, file);
  } catch (error) {
    await Promise.all([temp, backup].map(path => fs.unlink(path).catch(() => {})));
    throw error;
  }
}

/** Serialize the sandboxed renderer's requests, including recovery after a failed
 * load. Never rotate a rejected primary over the copy used to resume play. */
export function campaignStorage(root) {
  const recovering = new Set();
  let tail;
  async function access(operation, key, value) {
    try {
      if (key === 'birthright-hd.settings') throw Error('Invalid slot');
      const file = storageFile(root, key);
      if (operation === 'read') return { value: await readSlot(file) };
      if (operation === 'previous') {
        const prior = await readSlot(file + '.previous');
        if (prior !== null) recovering.add(file);
        return { value: prior };
      }
      if (operation !== 'write') throw Error('Invalid slot');
      await replaceSlot(file, value, recovering.has(file));
      recovering.delete(file);
      return { value: true };
    } catch (error) {
      if (error.message === tooLarge) return { error: tooLarge };
      if (['ENOSPC', 'EDQUOT'].includes(error.code))
        return { error: 'The save drive is full. Free space and retry.' };
      return { error: 'Cannot access this campaign. Check the local save folder and permissions.' };
    }
  }
  return {
    get pending() { return tail; },
    request(...args) {
      const job = Promise.resolve(tail).then(() => access(...args));
      tail = job;
      void job.then(() => { if (tail === job) tail = undefined; });
      return job;
    },
  };
}

export function createStage(data) {
  mkdirSync(data, { recursive: true });
  const volume = statfsSync(data);
  if (volume.bavail * volume.bsize < 650_000_000)
    throw Object.assign(Error('Insufficient space'), { code: 'ENOSPC' });
  const id = randomUUID();
  const scratch = join(data, '.import-' + id);
  mkdirSync(scratch);
  return { id, scratch, ready: join(scratch, 'ready') };
}

// Only an app-created, unpublished transaction can be reclaimed here.
export async function discardStage(data, scratch) {
  const name = basename(scratch);
  if (dirname(scratch) !== data || !name.startsWith('.import-') || !idPattern.test(name.slice(8)))
    throw Error('Unexpected import directory');
  if (existsSync(scratch) && realpathSync(scratch) === join(realpathSync(data), name))
    await rm(scratch, { recursive: true, force: true, maxRetries: 2 });
}
export async function recoverInterrupted(data) {
  if (!existsSync(data)) return false;
  const stale = readdirSync(data, { withFileTypes: true })
    .filter(d => d.isDirectory() && d.name.startsWith('.import-') && idPattern.test(d.name.slice(8)));
  for (const dir of stale) await discardStage(data, join(data, dir.name));
  return stale.length > 0;
}

export function currentInstallation(data, presentation) {
  const record = join(data, 'active.json');
  if (!existsSync(record)) return null;
  const { id } = read(record);
  if (typeof id !== 'string' || !idPattern.test(id)) throw Error('Incomplete installation');
  return loadInstallation(join(data, id), presentation);
}

export function loadInstallation(directory, presentation) {
  const { content, files } = openLocalContent(directory);
  for (const name of ['images/UI/MAINPANL.PCX.png', 'images/MAP/LGMAP.PCX.png', 'audio/WAVE00/105.WAV']) {
    if (!files.has(name) || !statSync(join(content, name)).size) throw Error('Missing essential resource');
  }
  const cards = read(join(directory, cardFile));
  const roster = read(join(content, 'battlefield/roster/manifest.json'));
  const { hd, tables } = presentation;
  if (cards.registry.sha256 !== hd.meta.registry || roster.matrix.sha256 !== hd.meta.matrix)
    throw new PackError(Error('Incompatible BIRTHV10 bindings'));
  let approval;
  try {
    approval = JSON.parse(Buffer.from(hd.read(cardFile)).toString('utf8'));
    if (!approval.paintings || !approval.reconstructions) throw Error('Missing card artwork');
  } catch (error) { throw new PackError(error); }
  const combined = JSON.stringify({ ...cards, paintings: approval.paintings, reconstructions: approval.reconstructions });
  return { content, files, hd, tables, combined };
}

export function activateStage(data, stage, presentation) {
  if (!idPattern.test(stage.id) || stage.ready !== join(data, '.import-' + stage.id, 'ready'))
    throw Error('Unexpected installation');
  const installation = loadInstallation(stage.ready, presentation);
  const destination = join(data, stage.id);
  renameSync(stage.ready, destination);
  // A crash before this replace leaves the last accepted installation selected.
  try {
    atomicWrite(join(data, 'active.json'), JSON.stringify({ id: stage.id }));
  } catch (error) {
    renameSync(destination, stage.ready);
    throw error;
  }
  return { ...installation, content: join(destination, 'original') };
}

export function contentFile(installation, key) {
  if (!installation || /[\\:\p{Cc}]/u.test(key) ||
      key.split('/').some(s => !s || s.startsWith('.') || /[. ]$/.test(s))) return null;
  if (key === cardFile) return { json: installation.combined };
  if (Object.hasOwn(installation.tables, key)) return { json: installation.tables[key] };
  if (installation.hd.index.has(key)) return { bytes: installation.hd.read(key) };
  // Beta 3 packs have no precomputed Relief pages. Tell the renderer to use
  // local terrain synthesis without reporting an installation error.
  if (key === 'enhancements/terrain-224.json' || key === 'enhancements/terrain-206.json')
    return { json: 'null' };
  if (!key.startsWith('original/') || key.startsWith('original/enhanced/')) return null;
  const name = key.slice(9);
  if (name === 'manifest.json' || !installation.files.has(name)) return null;
  const base = installation.content;
  const file = realpathSync(resolve(base, name));
  return file.startsWith(realpathSync(base) + sep) ? { file } : null;
}
