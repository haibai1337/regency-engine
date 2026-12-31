import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const required = [
  'runtime.json', 'anuire.research.json', 'economy.research.json', 'magic.research.json',
  'strategy.research.json', 'ava-gear.json', 'tactical-layouts.json', 'relief/locations.json',
  'inventory/manifest.json', 'inventory/items.json', 'inventory/spells.json',
  'character-status/manifest.json', 'character-animation/manifest.json', 'unit-battlecards/manifest.json',
  'unit-battlecards/units.json', 'battlefield/manifest.json', 'battlefield/roster/manifest.json',
  'adventure/brak-nor-castle.json', 'adventure/elfwash-keep.json', 'adventure/barrow-hill.json', 'adventure/winterroot.json', 'adventure/barrow-mound.json', 'adventure/spirits-end.json',
  'adventure/castle-haes.json', 'adventure/gaelins-keep.json', 'adventure/lofton.json', 'adventure/ruorven.json', 'adventure/caer-callin.json', 'adventure/drak-mal-castle.json',
  'adventure/manifest.json', 'adventure/malentor.json', 'adventure/rose-palace.json', 'adventure/braeme.json', 'adventure/aerele.json', 'adventure/falcons-roost.json', 'adventure/kal-saitharak.json', 'adventure/tower-ruannoch.json', 'adventure/spiders-lair.json', 'adventure/stormpoint.json', 'adventure/castle-aglondier.json', 'adventure/caerlinien.json', 'adventure/ansien.json', 'adventure/bindier.json', 'adventure/black-stone.json',
];
const digest = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

export function finishLocalImport(root: string, destination: string) {
  const assets = resolve(root, 'reference/assets');
  for (const file of required.filter(f => f.endsWith('.research.json')))
    renameSync(join(root, 'reference/extracted/anuire', file), join(assets, file));
  const files = readdirSync(assets, { recursive: true, withFileTypes: true })
    .filter(e => e.isFile())
    .map(e => join(e.parentPath, e.name).slice(assets.length + 1).replaceAll('\\', '/')).sort();
  const names = new Set(files);
  const catalog = JSON.parse(readFileSync(join(assets, 'manifest.json'), 'utf8'));
  const runtime = JSON.parse(readFileSync(join(assets, 'runtime.json'), 'utf8'));
  type Record = { id: string; status: string; file: string; animation?: string[] };
  if (catalog.records.length !== 9801 || new Set(catalog.records.map((r: Record) => r.id)).size !== 9801 ||
      catalog.records.some((r: Record) => r.status !== 'decoded' || !names.has(r.file) ||
        r.animation?.some(f => !names.has(f))) ||
      Object.keys(runtime.assets).length !== 2809 ||
      Object.values(runtime.assets as { [key: string]: { file: string } }).some(r => !names.has(r.file)))
    throw Error('Incomplete BIRTHV10 resource catalog');
  const manifests = Object.fromEntries(required.map(file => [file, digest(join(assets, file))]));
  // The target does not exist until all stages and integrity checks have succeeded.
  const install = join(root, 'install');
  mkdirSync(install);
  renameSync(assets, join(install, 'original'));
  writeFileSync(join(install, 'import.json'), JSON.stringify({ version: 1, profile: 'BIRTHV10', manifests, files }));
  renameSync(install, destination);
  console.log('BIRTHV10 import complete. ' + files.length + ' files in ' + destination);
}

/** Check the small activation record and required manifests once, without the disc. */
export function openLocalContent(directory: string) {
  const content = resolve(directory, 'original');
  const receipt = JSON.parse(readFileSync(join(directory, 'import.json'), 'utf8'));
  if (receipt.version !== 1 || receipt.profile !== 'BIRTHV10' || !Array.isArray(receipt.files) ||
      !receipt.manifests || required.some(file => receipt.manifests[file] !== digest(join(content, file))))
    throw Error('Incomplete or incompatible BIRTHV10 installation');
  const files = new Set<string>(receipt.files);
  if (required.some(file => !files.has(file))) throw Error('Missing local manifest');
  return { content, files };
}
