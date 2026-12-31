// Shared by the release writer, offline verification and the immutable portable entry point.
import { createHash, createPublicKey, verify, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync,
  renameSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { releaseKey } from './release-key.mjs';
import { hdCompatibility } from './version.mjs';

export const hash = data => createHash('sha256').update(data).digest('hex');
export const payloadName = version => 'RegencyEngine-' + version + '.rgu';
const digest = /^[a-f0-9]{64}$/;
export function checkManifest(raw, runtime, channel, key = releaseKey) {
  if (raw.length > 16384) throw Error('Oversized update description');
  const { release: m, signature } = JSON.parse(raw);
  if (!m || typeof signature !== 'string' || !verify(null, Buffer.from(JSON.stringify(m)),
      createPublicKey({key:Buffer.from(key, 'base64'), type:'spki', format:'der'}),
      Buffer.from(signature,'base64'))) throw Error('Invalid update signature');
  if (m.format !== 1 || m.product !== 'regency-engine-win32-x64' ||
      !['stable','preview'].includes(m.channel) || (channel && channel !== m.channel) ||
      !Number.isSafeInteger(m.build) || m.build < 1 ||
      typeof m.version !== 'string' || !/^\d+\.\d+(?:\.\d+)?(?:-[a-z]+\d+(?:\.\d+)?)?$/.test(m.version) ||
      !Number.isSafeInteger(m.bytes) || m.bytes < 1 || m.bytes > 64*1024*1024 ||
      typeof m.sha256 !== 'string' || !digest.test(m.sha256) ||
      typeof m.notes !== 'string' || m.notes.length > 2000) throw Error('Invalid update description');
  if (m.hd !== hdCompatibility || m.runtime !== runtime) throw Error('Full portable release required');
  return m;
}

// No shell, general ZIP extraction, links, absolute paths or user-controlled target directories.
const allowed = /^(?:engine\/(?:index\.html|runtime\.json|assets\/[\w.-]+\.(?:js|css))|resources\/app\/(?:client\.mjs|import\.mjs|icon\.ico|preload\.cjs|package\.json|setup\.(?:html|css|js))|enhancements\/[\w.-]+\/(?:[\w.-]+\/)*[\w.-]+\.(?:json|png|webp))$/;
export function unpackRelease(m, payload) {
  if (payload.length !== m.bytes || hash(payload) !== m.sha256) throw Error('Corrupt update');
  const rows = JSON.parse(gunzipSync(payload, {maxOutputLength:128*1024*1024}));
  if (!Array.isArray(rows) || rows.length > 4096) throw Error('Invalid file inventory');
  const files = new Map(), seen = new Set();
  for (const {path, data} of rows) {
    if (typeof path !== 'string' || path.length > 200 || !allowed.test(path) ||
        path.split('/').some(s => s.endsWith('.') || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)) ||
        seen.has(path.toLowerCase()) || typeof data !== 'string') throw Error('Invalid update member');
    seen.add(path.toLowerCase());
    files.set(path, Buffer.from(data, 'base64'));
  }
  for (const path of ['engine/index.html','engine/runtime.json','resources/app/client.mjs',
    'resources/app/preload.cjs','resources/app/import.mjs','resources/app/setup.html',
    'resources/app/setup.js','resources/app/setup.css','resources/app/icon.ico','resources/app/package.json'])
    if (!files.get(path)?.length) throw Error('Incomplete update');
  const meta = JSON.parse(files.get('resources/app/package.json'));
  if (meta.name !== 'regency-engine' || meta.version !== m.version || meta.runtime !== m.runtime)
    throw Error('Client and update versions differ');
  return files;
}

export function writeRecord(file, value) {
  const temp = join(dirname(file), randomUUID() + '.tmp');
  try {
    writeFileSync(temp, JSON.stringify(value), {flag:'wx',flush:true});
    renameSync(temp, file);
  } finally { if (existsSync(temp)) unlinkSync(temp); }
}

function folder(path) {
  if (!lstatSync(path).isDirectory() || realpathSync(path) !== resolve(path))
    throw Error('Invalid update folder');
  return path;
}
function read(path, limit) {
  const info = lstatSync(path);
  if (!info.isFile() || info.size > limit) throw Error('Invalid update file');
  return readFileSync(path);
}

// Installation is scoped to the particular portable directory. The base engine is
// always available. Pending changes take effect only at a normal process boundary.
export function releaseStore(dir, base, runtime, key = releaseKey) {
  mkdirSync(dir, {recursive:true});
  folder(dir);
  const marker = join(dir,'active.json');
  let state = {active:null};
  try { if (existsSync(marker)) state = JSON.parse(read(marker,4096)); }
  catch { /* A damaged pointer cannot grant authority to execute a file. */ }
  if (!state || typeof state !== 'object' || Array.isArray(state)) state = {active:null};
  const save = next => { writeRecord(marker,next); state = next; };
  function load(id) {
    if (id === null) return { ...base, id: null };
    if (typeof id !== 'string' || !digest.test(id)) throw Error('Invalid release reference');
    const root = folder(join(dir, id));
    const m = checkManifest(read(join(root,'manifest.json'),16384), runtime, null, key);
    if (id !== m.sha256 || m.build <= base.build) throw Error('Obsolete or invalid release');
    const files = unpackRelease(m, read(join(root,'payload.rgu'),m.bytes));
    // Recheck extracted executable content on each launch, including preload and workers.
    const expected = new Set(['manifest.json','payload.rgu', ...files.keys()]);
    function walk(parent, prefix) {
      for (const entry of readdirSync(parent, {withFileTypes:true})) {
        const path = prefix + entry.name, file = join(parent,entry.name);
        if (entry.isDirectory() && !entry.isSymbolicLink()) walk(folder(file),path+'/');
        else if (!entry.isFile() || !expected.delete(path) ||
          (files.has(path) && !read(file, files.get(path).length).equals(files.get(path))))
          throw Error('Installed files have changed');
      }
    }
    walk(root, '');
    if (expected.size) throw Error('Missing installed files');
    return {...m, root, id};
  }
  function stage(raw, payload, channel) {
    const m = checkManifest(raw, runtime, channel, key);
    if (m.build <= base.build || m.build < (state.highest ?? 0)) throw Error('Obsolete update');
    const files = unpackRelease(m, payload);
    const destination = join(dir,m.sha256);
    if (!existsSync(destination)) {
      const temp = join(dir,randomUUID()+'.part');
      mkdirSync(temp);
      writeFileSync(join(temp,'manifest.json'), raw, {flag:'wx'});
      writeFileSync(join(temp,'payload.rgu'), payload, {flag:'wx'});
      for (const [path, bytes] of files) {
        const file = join(temp,path);
        mkdirSync(dirname(file),{recursive:true});
        writeFileSync(file,bytes,{flag:'wx'});
      }
      renameSync(temp,destination);
    }
    return load(m.sha256);
  }
  function select() {
    // A previous trial never confirmed a working start screen.
    if (state.trial) save({active:state.previous ?? null, highest:state.highest, failed:state.active});
    if (state.pending !== undefined) {
      const candidate = state.pending;
      let next;
      try {
        next = load(candidate);
      } catch {
        save({active:state.active, highest:state.highest, failed:candidate});
      }
      if (next) {
        save({active:candidate, previous:state.active, trial:true, setupTrial:state.pendingSetup === true,
          highest:Math.max(state.highest ?? 0,next.build)});
        return next;
      }
    }
    try { return load(state.active ?? null); }
    catch {
      const failed = state.active;
      let fallback;
      try { fallback = load(state.previous ?? null); } catch { fallback = load(null); }
      save({active:fallback.id, highest:state.highest, failed});
      return fallback;
    }
  }
  return {
    dir, stage, select,
    get trial() { return !!state.trial; },
    get setupTrial() { return !!state.trial && state.setupTrial === true; },
    get highest() { return state.highest ?? 0; },
    get failed() { return state.failed; },
    previous() { return state.previous === undefined ? undefined : load(state.previous); },
    schedule(id, fromSetup = false) {
      const candidate = load(id);
      if (id === state.active || (id !== state.previous && candidate.build <= (state.highest ?? base.build)))
        throw Error('Cannot activate this release');
      save({...state,pending:id,pendingSetup:fromSetup});
    },
    confirm() { if (state.trial) save({...state,trial:false}); },
  };
}
