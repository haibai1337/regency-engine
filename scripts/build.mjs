import {
  copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync,
  unlinkSync, writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { rolldown } from 'rolldown';
import { Data, NtExecutable, NtExecutableResource, Resource } from 'resedit';
import { openHD, patchAssets, sha256, target as version } from '../apps/desktop/hd-pack.mjs';
const runtime = '45.8.2';
const runtimeHash = '995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3';
const archive = 'electron-v' + runtime + '-win32-x64.zip';
const root = resolve(import.meta.dirname, '..');
const out = join(root, 'build');
const desktop = join(root, 'apps/desktop');
const app = join(out, 'resources/app');
const executable = join(out, 'RegencyEngine.exe');
const licenses = join(out, 'licenses');
const scratch = join(root, '.runtime');
const release = process.argv[2] && resolve(process.argv[2]);
const icon = release && join(release, 'resources/app/icon.ico');
const portable = !!release;
if (portable && (process.platform !== 'win32' || process.arch !== 'x64'))
  throw Error('Windows x64 required');
if (existsSync(out)) throw Error('Move the previous build directory before rebuilding.');
if (portable) {
  const meta = JSON.parse(readFileSync(join(release, 'resources/app/package.json'), 'utf8'));
  if (meta.name !== 'regency-engine' || meta.version !== version || meta.runtime !== runtime)
    throw Error('Use the matching release for external data.');
}
function installRuntime() {
  const zip = join(scratch, archive);
  mkdirSync(scratch, { recursive: true });
  if (!existsSync(zip)) {
    const url = 'https://github.com/electron/electron/releases/download/v' + runtime + '/' + archive;
    execFileSync('curl.exe', ['-fsSL', '--retry', '2', '--proto', '=https', '--proto-redir', '=https',
      '--max-time', '300', '-o', zip + '.part', url], { windowsHide: true });
    renameSync(zip + '.part', zip);
  }
  if (createHash('sha256').update(readFileSync(zip)).digest('hex') !== runtimeHash)
    throw Error('Invalid Electron runtime archive');
  mkdirSync(out, { recursive: true });
  execFileSync('tar.exe', ['-xf', zip, '-C', out, '--exclude=resources/default_app.asar'], { windowsHide: true });
  const unbranded = join(out, 'electron.exe');
  const exe = NtExecutable.from(readFileSync(unbranded), { ignoreCert: true });
  const res = NtExecutableResource.from(exe);
  const icons = Data.IconFile.from(readFileSync(icon)).icons.map(row => row.data);
  const group = Resource.IconGroupEntry.fromEntries(res.entries)[0];
  Resource.IconGroupEntry.replaceIconsForResource(res.entries, group.id, group.lang, icons);
  const info = Resource.VersionInfo.fromEntries(res.entries)[0];
  info.setFileVersion(0, 9, 0, 3);
  info.setProductVersion(0, 9, 0, 3);
  for (const language of info.getAvailableLanguages()) info.setStringValues(language, {
    FileDescription: 'Regency Engine', ProductName: 'Regency Engine', ProductVersion: version,
    FileVersion: version, OriginalFilename: 'RegencyEngine.exe', InternalName: 'RegencyEngine',
    CompanyName: 'Regency Engine',
  });
  info.outputToResourceEntries(res.entries);
  res.outputResource(exe);
  writeFileSync(executable, Buffer.from(exe.generate()), { flag: 'wx' });
  unlinkSync(unbranded);
  for (const name of ['LICENSE','LICENSES.chromium.html']) renameSync(join(out,name),join(licenses,name));
  console.log('Windows x64 runtime ready.');
}

async function compile(input, name) {
  const bundle = await rolldown({
    input: join(root, input), external: ['electron'], platform: 'node',
    transform: { define: { 'import.meta.env.MODE': '"engine"' } },
  });
  try {
    await bundle.write({ file: join(app, name + '.mjs'), format: 'esm', minify: true, codeSplitting: false });
  } finally { await bundle.close(); }
}

mkdirSync(licenses, {recursive: true});
if (portable) installRuntime();
mkdirSync(app, {recursive: true});
writeFileSync(join(app, 'package.json'), JSON.stringify({
  name: 'regency-engine', productName: 'Regency Engine', version, runtime, main: 'main.mjs'
}));
await compile('apps/desktop/bootstrap.mjs', 'main');
await compile('apps/desktop/main.mjs', 'client');
await compile('scripts/import-original-assets.ts', 'import');
for (const file of ['preload.cjs', 'setup.html', 'setup.css', 'setup.js'])
  copyFileSync(join(desktop, file), join(app, file));
cpSync(join(root, 'apps/game/dist-engine'), join(out, 'engine'), {recursive: true});
if (portable) {
  for (const name of ['LICENSE','THIRD_PARTY_NOTICES.md','DEPENDENCIES.txt'])
    copyFileSync(join(root, name), join(licenses, name === 'LICENSE' ? 'GPL-2.0.txt' : name));
  mkdirSync(join(out, 'enhancements'));
  for (const name of ['resources/app/icon.ico','engine/runtime.json','enhancements/HD.pack',
                      'README.txt','DISCLAIMER.txt'])
    copyFileSync(join(release, name), join(out, name));
  const hd = openHD(join(release, 'enhancements/HD.pack'));
  try {
    for (const { path, sha256: expected } of patchAssets) {
      // The fixed Beta 3 pack embeds two images also supplied for the original.
      if (!existsSync(join(release, path))) continue;
      const bytes = readFileSync(join(release, path));
      if (sha256(bytes) !== expected) throw Error('Damaged HD supplement: ' + path);
      mkdirSync(dirname(join(out, path)), { recursive: true });
      writeFileSync(join(out, path), bytes, { flag: 'wx' });
    }
  } finally { hd.close(); }
}
console.log(portable ? executable : 'Compiled renderer, launcher and importer in build/');
