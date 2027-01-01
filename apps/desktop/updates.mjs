// HTTPS lives only in the main process. The renderer never supplies a URL or path.
import { get } from 'node:https';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkManifest, payloadName, writeRecord } from './update-format.mjs';
import { defaultUpdateChannel } from './version.mjs';

const releases = 'https://github.com/haibai1337/regency-engine/releases/download/';
const hosts = new Set(['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com',
  'github-releases.githubusercontent.com']);
export async function fetchAsset(url, limit, progress, signal = AbortSignal.timeout(12000), redirects = 0) {
  const target = new URL(url);
  if (target.protocol !== 'https:' || target.port || target.username || target.password ||
      !hosts.has(target.hostname) || redirects > 4) throw Error('Unexpected release address');
  const response = await new Promise((ok,fail) => {
    get(target,{signal,headers:{'User-Agent':'RegencyEngine-Updater','Accept':'application/octet-stream'}},ok)
      .once('error',fail);
  });
  const code = response.statusCode;
  if (code !== 200 || Number(response.headers['content-length']) > limit) {
    response.destroy();
    if (code === 404) return null;
    if ([301,302,303,307,308].includes(code) && response.headers.location)
      return fetchAsset(new URL(response.headers.location,target),limit,progress,signal,redirects+1);
    throw Error('Download unavailable');
  }
  const chunks = [];
  let length = 0, tick = 0;
  for await (const chunk of response) {
    length += chunk.length;
    if (length > limit) throw Error('Oversize download');
    chunks.push(chunk);
    if (progress && Date.now() >= tick) { progress(length); tick = Date.now()+180; }
  }
  if (!response.complete) throw Error('Incomplete response');
  return Buffer.concat(chunks,length);
}

function settings(value) {
  if (!value || typeof value.autoCheck !== 'boolean' || typeof value.autoDownload !== 'boolean' ||
    !['stable','preview'].includes(value.channel)) throw Error('Invalid settings');
  return {autoCheck:value.autoCheck,autoDownload:value.autoDownload,channel:value.channel};
}
export function createUpdater({store, release, runtime, hdVersion, notify, restart, fetch = fetchAsset, key}) {
  const prefsPath = join(store.dir,'settings.json');
  let prefs = {autoCheck:true,autoDownload:false,channel:defaultUpdateChannel(release.version)}, previous;
  try {
    const saved = JSON.parse(readFileSync(prefsPath,'utf8'));
    prefs = {...settings(saved),skip:typeof saved.skip === 'string' ? saved.skip : undefined};
  } catch { /* First start or invalid preferences. */ }
  try { previous = store.previous(); } catch { /* Never offer a broken fallback. */ }
  let raw, offer, staged, checking = false, started = false;
  let info = store.failed
    ? {phase:'error',message:'An update failed to start. Your previous version has been restored.'}
    : {phase:'idle'};
  const status = () => ({...settings(prefs), version:release.version, hdVersion, previous:previous?.version, ...info});
  function publish(value) {
    info = value;
    notify(status());
    return status();
  }
  function save(next) {
    writeRecord(prefsPath,next);
    prefs = next;
  }
  async function download() {
    const details = {next:offer.version,notes:offer.notes,bytes:offer.bytes};
    const progress = received => publish({phase:'downloading',...details,received});
    progress(0);
    const data = await fetch(releases+offer.version+'/'+payloadName(offer.version),
      offer.bytes,progress,AbortSignal.timeout(180000));
    if (!data) throw Error('Download unavailable');
    staged = store.stage(raw,data,prefs.channel);
    return publish({phase:'ready',...details,received:data.length});
  }
  async function check(automatic) {
    publish({phase:'checking'});
    staged = offer = undefined;
    raw = await fetch(releases+'updates/'+prefs.channel+'.json',16384);
    if (!raw) return publish({phase:'current',message:'No update has been published for this channel.'});
    const next = checkManifest(raw,runtime,prefs.channel,key);
    if (next.sha256 === store.failed)
      return publish({phase:'error',message:'This update failed to start. Your previous version has been restored.'});
    if (next.build <= release.build || next.build < store.highest ||
      (next.build === store.highest && next.sha256 !== previous?.id) ||
      (automatic && next.version === prefs.skip))
      return publish({phase:automatic ? 'idle':'current'});
    offer = next;
    if (prefs.autoDownload) return download();
    return publish({phase:'available',next:next.version,notes:next.notes,bytes:next.bytes});
  }
  async function request(command,value,automatic=false) {
    if (command === 'status' || checking) return status();
    checking = true;
    try {
      if (command === 'settings') {
        const next = settings(value);
        const change = next.channel !== prefs.channel;
        save({...next,skip:change ? undefined : prefs.skip});
        if (change) {
          offer = raw = staged = undefined;
          return publish({phase:'idle'});
        }
        return publish(info);
      }
      if (command === 'check') return await check(automatic);
      if (command === 'skip' && offer) {
        save({...prefs,skip:offer.version});
        staged = offer = undefined;
        return publish({phase:'idle'});
      }
      if (command === 'download' && offer && info.phase === 'available') return await download();
      if (command === 'install' && staged && info.phase === 'ready') restart(staged.id);
      if (command === 'restore' && previous) {
        save({...prefs,skip:release.version});
        restart(previous.id);
      }
      return status();
    } catch (error) {
      const message = error.message === 'Full portable release required'
        ? 'This version needs a new Windows package. Download the full release from GitHub.'
        : command === 'check' ? 'Cannot verify an update right now. You can play offline.'
        : 'Update unsuccessful. Check free space and permissions. Your installed game is unchanged.';
      return publish({phase:'error',message});
    } finally { checking = false; }
  }
  return {
    request,
    start() {
      if (started) return;
      started = true;
      if (prefs.autoCheck) void request('check',undefined,true);
    },
  };
}
