/* global require, window, location, document */
// Sandboxed Electron preload scripts use the limited CommonJS loader.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { contextBridge, ipcRenderer, webUtils } = require('electron');
const command = name => () => ipcRenderer.send('desktop', name);
function slot(key, value) {
  const reply = ipcRenderer.sendSync('slot', key, value);
  if (reply.error) throw Error(reply.error);
  return reply.value;
}
async function campaign(operation, key, value) {
  const reply = await ipcRenderer.invoke('campaign', operation, key, value);
  if (reply.error) throw Error(reply.error);
  return reply.value;
}
if (location.protocol === 'regency:' && location.host === 'local') {
  const common = { exit: command('exit'), fullscreen: command('fullscreen') };
  const updates = {
    ready: () => ipcRenderer.send('updates:ready'),
    request: (action, settings) => ipcRenderer.invoke('updates', action, settings),
    subscribe(listener) {
      const receive = (_event, status) => listener(status);
      ipcRenderer.on('updates:status', receive);
      return () => { ipcRenderer.removeListener('updates:status', receive); };
    },
  };
  window.addEventListener('keydown', event => {
    if (event.key === 'F11' || (event.key === 'Enter' && event.altKey)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) common.fullscreen();
    }
  }, true);
  if (location.pathname === '/setup.html') {
    contextBridge.exposeInMainWorld('regency', {
      ...common, updates,
      status: () => ipcRenderer.invoke('setup:status'),
      inspect: () => {
        const file = document.querySelector('#media').files[0];
        return file ? ipcRenderer.invoke('setup:inspect', webUtils.getPathForFile(file)) : null;
      },
      start: () => ipcRenderer.invoke('setup:import'),
      cancel: command('cancel'),
      back: command('back'),
      progress: listener => { ipcRenderer.on('setup:progress', (_event, progress) => listener(progress)); },
    });
  } else if (location.pathname === '/') {
    contextBridge.exposeInMainWorld('regency', {
      ...common, repair: command('repair'),
      updates,
      storage: {
        getItem: key => slot(key),
        setItem: (key, value) => slot(key, value),
        readCampaign: (key, previous) => campaign(previous ? 'previous' : 'read', key),
        writeCampaign: (key, value) => campaign('write', key, value),
      },
    });
  }
}
