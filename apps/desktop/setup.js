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
ui.status().then(status => {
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
});
