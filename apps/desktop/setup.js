/* global document, window */
'use strict';
const ui = window.regency;
const el = id => document.getElementById(id);
const choose = el('choose'), begin = el('begin'), media = el('media');
const formats = el('file').textContent;
let busy = false, selected = false, installed = false;
function notice(message = '') {
  el('notice').textContent = message;
  el('notice').hidden = !message;
}
function update({ percent, label }) {
  el('fill').style.width = percent + '%';
  document.querySelector('.bar').setAttribute('aria-valuenow', String(percent));
  el('percent').textContent = percent + '%';
  el('label').textContent = label;
  if (percent >= 99) begin.disabled = true;
}
function setBusy(importing) {
  busy = importing;
  el('update-action').disabled = busy;
  choose.disabled = busy;
  el('progress').hidden = !busy;
  el('file').hidden = busy;
  el('back').hidden = !installed || busy;
  begin.disabled = !busy && !selected;
  begin.textContent = busy ? 'Cancel Import' : 'Import & Continue';
}
choose.onclick = () => media.click();
media.onchange = async () => {
  if (busy || !media.files.length) return;
  selected = false;
  choose.disabled = begin.disabled = true;
  notice();
  el('file').textContent = 'Checking the original disc…';
  try {
    const info = await ui.inspect();
    if (info.error) {
      el('file').textContent = formats;
      notice(info.error);
      return;
    }
    selected = true;
    el('file').textContent = info.name + '  ·  ' + info.format + '  ·  ' + info.profile;
  } catch {
    el('file').textContent = formats;
    notice('Unable to read the selected image. Select the file again.');
  } finally {
    media.value = '';
    choose.disabled = false;
    begin.disabled = !selected;
    (selected ? begin : choose).focus();
  }
};
begin.onclick = async () => {
  if (busy) {
    begin.disabled = true;
    el('label').textContent = 'Stopping the import…';
    ui.cancel();
    return;
  }
  if (!selected) return;
  notice();
  setBusy(true);
  update({ percent: 0, label: 'Preparing local storage' });
  try {
    const result = await ui.start();
    if (!result) return;
    notice(result.cancelled ? 'Import cancelled. Your existing data is unchanged.' : result.error);
  } catch {
    notice('Import interrupted. You can safely retry.');
  }
  setBusy(false);
};
el('exit').onclick = () => ui.exit();
el('back').onclick = () => ui.back();
ui.progress(update);
// The original disc and a new engine download are independent. Never wait
// for the feed to make the file picker or import controls available.
function showUpdate(status) {
  if (!status) return;
  const { phase, channel, next, received, bytes } = status;
  const track = channel === 'preview' ? 'Preview' : 'Stable';
  const action = el('update-action');
  let label, command, caption;
  if (phase === 'checking') label = 'Checking ' + track + ' for updates…';
  else if (phase === 'available') {
    label = track + ' ' + next + ' is available.';
    command = 'download';
    caption = 'Download update';
  } else if (phase === 'downloading') {
    label = 'Downloading ' + next + ' · ' + Math.floor(100 * received / bytes) + '%';
  } else if (phase === 'ready') {
    label = track + ' ' + next + ' is ready.';
    command = 'install';
    caption = 'Restart and install';
  } else if (phase === 'error') {
    label = 'Update unavailable. You can continue offline.';
    command = 'check';
    caption = 'Retry';
  } else if (status.autoCheck) label = 'No new update on ' + track + '.';
  else {
    label = track + ' updates';
    command = 'check';
    caption = 'Check for updates';
  }
  el('updates').hidden = false;
  el('update-status').textContent = label;
  action.hidden = !command;
  action.textContent = caption ?? '';
  action.disabled = busy;
  action.onclick = async () => {
    if (busy || !command) return;
    action.disabled = true;
    try { showUpdate(await ui.updates.request(command)); }
    catch { showUpdate({phase:'error', channel}); }
  };
}
ui.status().then(status => {
  const edition = document.querySelector('.edition');
  if (!edition.textContent.includes(status.version)) edition.textContent = status.version;
  if (status.hdVersion) edition.append('  ·  HD ' + status.hdVersion);
  if (status.packProblem) {
    document.querySelector('h2').textContent = 'HD.pack unavailable';
    for (const item of [choose, begin, el('file'), document.querySelector('.intro')]) item.hidden = true;
    notice(status.message);
    return;
  }
  installed = status.installed;
  el('back').hidden = !installed;
  if (installed) document.querySelector('h2').textContent = 'Repair game files';
  notice(status.message);
  if (!installed) {
    ui.updates.subscribe(showUpdate);
    ui.updates.ready();
    ui.updates.request('status').then(showUpdate).catch(() => {});
  }
});
