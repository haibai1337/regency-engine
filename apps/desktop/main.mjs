/* global URL, Response */
import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, screen, session } from 'electron';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { createUpdater } from './updates.mjs';
import { defaultUpdateChannel } from './version.mjs';
import { openHD, PackError } from './hd-pack.mjs';
import { Worker } from 'node:worker_threads';
import {
  activateStage, atomicWrite, campaignStorage, contentFile, createStage, currentInstallation, discardStage,
  importError, inspectImage, recoverInterrupted, storageFile,
} from './installation.mjs';

const origin = 'regency://local';
const setup = origin + '/setup.html';
const game = origin + '/';
const base = import.meta.dirname;
const portable = dirname(app.getPath('exe'));
const root = join(process.env.LOCALAPPDATA || app.getPath('appData'), 'RegencyEngine');
const data = join(root, 'data');
const campaigns = campaignStorage(root);
const client = resolve(base, '../..');
const engine = join(client, 'engine');
const hdFile = join(portable, 'enhancements', 'HD.pack');
const hdMessage = 'HD.pack is missing, damaged or incompatible. Close Regency Engine and restore the entire enhancements folder from the matching ZIP. Your imported data and saves are safe.';
let presentation, packProblem = false, warned = false;
let win, active, selected, running, message = '';
let quitting = false;
const errorText = 'Regency Engine could not access its local data folder. Check free space and write permissions.';
app.setAppUserModelId('RegencyEngine');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-sync');
app.commandLine.appendSwitch('no-proxy-server');
protocol.registerSchemesAsPrivileged([{
  scheme: 'regency',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}]);

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.wav': 'audio/wav', '.txt': 'text/plain',
};
const deny = () => new Response(null, { status: 404 });
function serve(request) {
  try {
    const url = new URL(request.url);
    if (url.host !== 'local' || url.username || url.password || !['HEAD', 'GET'].includes(request.method))
      return deny();
    const key = decodeURIComponent(url.pathname.slice(1));
    let entry;
    if (/^setup\.(html|css|js)$/.test(key)) entry = { file: join(base, key) };
    else if (!active) return deny();
    else if (!key || /^assets\/[\w.-]+\.(js|css)$/.test(key))
      entry = { file: join(engine, key || 'index.html') };
    else entry = contentFile(active, key);
    if (!entry) return deny();
    if (entry.json) return new Response(entry.json, { headers: { 'Content-Type': 'application/json' } });
    const file = entry.file;
    const type = extname(file ?? key).toLowerCase();
    const headers = { 'Content-Type': types[type] ?? 'application/octet-stream',
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes' };
    if (type === '.html') headers['Content-Security-Policy'] =
      "default-src 'self'; base-uri 'none'; object-src 'none'; frame-src 'none'; connect-src 'self' blob: data:; " +
      "img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; media-src 'self' blob:; " +
      "worker-src 'self' blob:; script-src 'self'" + (key ? '' : " 'unsafe-eval'");
    const range = request.headers.get('range');
    const size = entry.bytes?.byteLength ?? statSync(file).size;
    let start = 0, end = size - 1;
    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (match) {
        start = Number(match[1]);
        if (match[2]) end = Math.min(end, Number(match[2]));
      }
      if (!match || start > end)
        return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
      headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;
    }
    headers['Content-Length'] = String(end - start + 1);
    const bytes = request.method === 'HEAD' ? null : (entry.bytes ?? readFileSync(file)).subarray(start, end + 1);
    return new Response(bytes, { headers, status: range ? 206 : 200 });
  } catch (error) {
    if (error instanceof PackError && !warned && !quitting) {
      warned = true;
      void dialog.showMessageBox(win, { type: 'error', title: 'Regency Engine', message: hdMessage });
    }
    return deny();
  }
}

function trusted(event, url) {
  return win && !win.isDestroyed() && event.sender === win.webContents &&
    event.senderFrame === win.webContents.mainFrame && event.senderFrame.url === url;
}
function showSetup(reason = '') {
  if (running) return;
  selected = undefined;
  message = reason;
  void win.loadURL(setup);
}
function report(progress) {
  if (!quitting && !win.isDestroyed()) win.webContents.send('setup:progress', progress);
}
async function runImport(task) {
  let stage;
  try {
    stage = createStage(data);
    const worker = new Worker(join(base, 'import.mjs'), {
      argv: ['--local', selected, stage.ready], stdout: true, stderr: true,
    });
    task.worker = worker;
    worker.stdout.resume();
    worker.stderr.resume();
    await new Promise((resolve, reject) => {
      worker.on('message', info => { if (!task.cancelled) report(info); });
      worker.once('error', error => {
        console.error('Import failed', error.message);
        reject(error);
      });
      worker.once('exit', code => code === 0 ? resolve() : reject(Error('Import interrupted')));
    });
    if (task.cancelled) return;
    report({ percent: 99, label: 'Activating the local installation' });
    active = activateStage(data, stage, presentation);
    report({ percent: 100, label: 'Opening Birthright HD' });
    selected = undefined;
    if (!quitting) void win.loadURL(game);
  } catch (error) {
    if (!task.cancelled) return { error: error instanceof PackError ? hdMessage : importError(error) };
  } finally {
    if (stage) await discardStage(data, stage.scratch).catch(() => {});
    running = undefined;
  }
}
function cancel() {
  if (!running) return;
  running.cancelled = true;
  return running.worker?.terminate();
}
function fullscreen() {
  win.setFullScreen(!win.isFullScreen());
}
function registerActions(version) {
  ipcMain.handle('setup:status', event => trusted(event, setup) ? {
    message, installed: !!active, packProblem, version, hdVersion: presentation?.hd.version,
  } : null);
  ipcMain.handle('setup:inspect', (event, file) => {
    if (packProblem || !trusted(event, setup) || running || typeof file !== 'string') return;
    selected = undefined;
    try {
      const info = inspectImage(file);
      selected = file;
      return info;
    } catch (error) { return { error: importError(error) }; }
  });
  ipcMain.handle('setup:import', event => {
    if (packProblem || !trusted(event, setup) || running || !selected) return;
    const task = { cancelled: false };
    running = task;
    task.done = runImport(task);
    return task.done.then(result => task.cancelled ? { cancelled: true } : result);
  });
  ipcMain.on('desktop', (event, command) => {
    if (!trusted(event, setup) && !trusted(event, game)) return;
    if (command === 'exit') win.close();
    if (command === 'cancel') void cancel();
    if (command === 'fullscreen') fullscreen();
    if (command === 'repair' && trusted(event, game)) showSetup();
    if (command === 'back' && active && !running && trusted(event, setup)) void win.loadURL(game);
  });
  ipcMain.on('slot', (event, key, value) => {
    try {
      if (!trusted(event, game) || key !== 'birthright-hd.settings') throw Error('Invalid settings');
      const file = storageFile(root, key);
      if (value === undefined)
        event.returnValue = { value: existsSync(file) ? readFileSync(file, 'utf8') : null };
      else {
        if (typeof value !== 'string' || value.length > 64 * 1024) throw Error('Invalid settings');
        atomicWrite(file, value);
        event.returnValue = { value: true };
      }
    } catch { event.returnValue = { error: 'Check the local save folder, permissions and free space.' }; }
  });
  ipcMain.handle('campaign', (event, operation, key, value) => {
    if (!trusted(event, game) || quitting) return { error: 'Campaign storage is unavailable.' };
    return campaigns.request(operation, key, value);
  });
}
async function start(boot) {
  Menu.setApplicationMenu(null);
  protocol.handle('regency', serve);
  const local = session.defaultSession;
  local.setPermissionCheckHandler(() => false);
  local.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  local.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (_details, respond) => respond({ cancel: true }));
  local.on('will-download', (_event, item) => {
    if (!item.getURL().startsWith('blob:')) return item.cancel();
    item.setSaveDialogOptions({ defaultPath: join(root, 'saves', 'campaign.json'),
      filters: [{ name: 'Birthright campaign', extensions: ['json'] }] });
  });
  const interrupted = recoverInterrupted(data).catch(() => false);
  const tables = JSON.parse(readFileSync(join(engine, 'runtime.json'), 'utf8'));
  try {
    presentation = { tables, hd: openHD(hdFile, join(client,'enhancements')) };
    active = currentInstallation(data, presentation);
  } catch (error) {
    packProblem = error instanceof PackError;
    message = packProblem ? hdMessage :
      'Your installation is incomplete. Select the original disc image to repair it. Your saves are safe.';
  }
  if (await interrupted && !active && !packProblem)
    message = 'The previous import was interrupted. Select your disc image to try again.';
  const { workAreaSize: area } = screen.getPrimaryDisplay();
  win = new BrowserWindow({
    title: 'Regency Engine', icon: join(base, 'icon.ico'), show: false, useContentSize: true,
    width: Math.min(1366, area.width - 18), height: Math.min(768, area.height - 42),
    minWidth: Math.min(1000, area.width), minHeight: Math.min(620, area.height),
    backgroundColor: '#160e09', autoHideMenuBar: true,
    webPreferences: {
      preload: join(base, 'preload.cjs'), nodeIntegration: false, sandbox: true,
      contextIsolation: true, webSecurity: true, devTools: false, spellcheck: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.on('close', event => {
    if (!running) {
      if (campaigns.pending) {
        event.preventDefault();
        void campaigns.pending.then(reply => {
          // Re-enter the normal close path. The page may still be packing a
          // later checkpoint and must have the opportunity to veto unloading.
          if (!reply.error && !win.isDestroyed()) win.close();
        });
      }
      return;
    }
    event.preventDefault();
    if (quitting) return;
    quitting = true;
    const done = running.done;
    void cancel();
    void done.finally(() => win.destroy());
  });
  win.once('ready-to-show', () => win.show());
  registerActions(boot.release.version);
  const repair = process.argv.includes('--repair');
  // Only an update actually requested before import can confirm at setup.
  // An installed game that loses access to its data must still roll back.
  const firstInstall = () => !active && !packProblem && !existsSync(join(data, 'active.json'));
  if (boot.store?.trial && !active && !(boot.store.setupTrial && firstInstall())) return boot.failed();
  let restart;
  const updater = boot.store && createUpdater({
    ...boot,
    hdVersion: presentation?.hd.version,
    notify: status => {
      if (!win.isDestroyed() && (win.webContents.getURL() === game ||
        (win.webContents.getURL() === setup && firstInstall())))
        win.webContents.send('updates:status', status);
    },
    restart: id => {
      if (running || campaigns.pending || quitting) throw Error('Busy');
      restart = {id, fromSetup:win.webContents.getURL() === setup && firstInstall()};
      // Respect the ordinary close sequence, including a veto from the page.
      win.webContents.once('will-prevent-unload', () => { restart = undefined; });
      win.close();
    },
  });
  ipcMain.handle('updates', (event, command, value) => {
    if (running || quitting || restart) return;
    if (!trusted(event, game) && !(trusted(event, setup) && firstInstall() &&
        ['status','check','download','install'].includes(command))) return;
    if (!updater) return {
      version:boot.release.version, hdVersion:presentation?.hd.version,
      autoCheck:false, autoDownload:false, channel:defaultUpdateChannel(boot.release.version),
      phase:'error', message:'Update storage is unavailable. You can play offline.',
    };
    return updater.request(command, value);
  });
  ipcMain.on('updates:ready', event => {
    if (trusted(event,game)) boot.confirm();
    else if (trusted(event,setup) && firstInstall()) {
      if (boot.store?.setupTrial) boot.confirm();
    } else return;
    updater?.start();
  });
  win.once('closed', () => {
    if (!restart) return;
    try {
      boot.store.schedule(restart.id, restart.fromSetup);
      app.relaunch();
    } catch {
      dialog.showErrorBox('Regency Engine','Could not activate this update. Reopen the game to continue.');
    }
  });
  await win.loadURL(active && !repair ? game : setup);
}
export function launch(boot) {
  app.on('second-instance', () => { if (win) { win.restore(); win.focus(); } });
  app.on('will-quit', () => presentation?.hd.close());
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => start(boot)).catch(() => {
    if (boot.failed()) return;
    dialog.showErrorBox('Regency Engine', errorText);
    app.quit();
  });
}
