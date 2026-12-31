// The portable entry point stays beside the pinned Electron runtime. A signed
// client runs from a separate directory and never overwrites the working game.
import { app, dialog } from 'electron';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildNumber, engineVersion } from './version.mjs';
import { hash, releaseStore } from './update-format.mjs';

const portable = dirname(app.getPath('exe'));
const root = join(process.env.LOCALAPPDATA || app.getPath('appData'), 'RegencyEngine');
const base = {root:portable, version:engineVersion, build:buildNumber};
const runtime = process.versions.electron;

async function boot() {
  for (const dir of ['settings', 'saves', 'cache', 'logs']) mkdirSync(join(root, dir), {recursive:true});
  app.setPath('userData', join(root, 'cache'));
  app.setPath('sessionData', join(root, 'cache'));
  app.setAppLogsPath(join(root, 'logs'));
  if (!app.requestSingleInstanceLock()) return app.quit();
  let store, release;
  try {
    const dir = join(root, 'updates', hash(portable.toLowerCase()).slice(0,24));
    store = releaseStore(dir,base,runtime);
    release = store.select();
  } catch {
    // Update storage failures must never block the offline base installation.
    store = undefined;
    release = base;
  }
  let watchdog, closing = false;
  function failed() {
    if (closing || !store?.trial) return false;
    closing = true;
    // The marker is deliberately left unconfirmed for the next process.
    app.relaunch();
    app.quit();
    return true;
  }
  if (store?.trial) watchdog = setTimeout(failed,120000);
  function confirm() {
    clearTimeout(watchdog);
    if (store?.trial) store.confirm();
  }
  try {
    const entry = join(release.root,'resources/app/client.mjs');
    const client = await import(pathToFileURL(entry).href);
    client.launch({store, release, runtime, confirm, failed});
  } catch (error) {
    if (!failed()) throw error;
  }
}
await boot().catch(() => {
  dialog.showErrorBox('Regency Engine','Could not open the client. Check the portable folder and local file permissions.');
  app.quit();
});
