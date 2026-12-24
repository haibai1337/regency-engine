/** Small Inventory stage of the existing private asset pipeline; no archive rescan. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
export function prepareInventoryAssets(root: string, originalOnly = false) {
  const input = resolve(root, 'reference/extracted/character-unit-ui');
  if (!existsSync(resolve(input, 'inventory/items.json'))) return;
  const output = resolve(root, 'reference/assets/inventory');
  const items = readFileSync(resolve(input, 'inventory/items.json'));
  const spells = readFileSync(resolve(input, 'spellbook/spells.json'));
  const researchBytes = readFileSync(resolve(input, 'manifest.json'));
  const evidenceBytes = readFileSync(resolve(input, 'evidence.json'));
  const catalogBytes = readFileSync(resolve(root, 'reference/assets/manifest.json'));
  const fingerprint = hash(
    Buffer.concat([
      Buffer.from('inventory-stage-2\n'),
      items,
      spells,
      researchBytes,
      evidenceBytes,
      catalogBytes,
    ]),
  );
  const target = resolve(output, 'manifest.json');
  if (existsSync(target)) {
    const prior = JSON.parse(readFileSync(target, 'utf8')) as {
      fingerprint: string;
      files: { file: string; sha256: string }[];
    };
    if (
      prior.fingerprint === fingerprint &&
      prior.files.every(
        (f) =>
          existsSync(resolve(output, f.file)) &&
          hash(readFileSync(resolve(output, f.file))) === f.sha256,
      )
    )
      return;
  }
  const research = JSON.parse(researchBytes.toString()) as {
    resources: {
      id: string;
      decodedFile: string;
      decodedSha256: string;
      importedFile: string;
      importedFileSha256: string;
    }[];
  };
  const evidence = JSON.parse(evidenceBytes.toString()) as {
    fonts: { selector: number; resource: string }[];
  };
  const catalog = JSON.parse(catalogBytes.toString()) as {
    records: { id: string; file: string; sha256: string; width: number; height: number }[];
  };
  const registry = JSON.parse(items.toString()) as { itemId: number; icons: string[] }[];
  if (registry.length !== 264 || new Set(registry.map((i) => i.itemId)).size !== 264)
    throw Error('Unexpected recovered Inventory registry');
  const files: { file: string; sha256: string }[] = [];
  const put = (file: string, bytes: Uint8Array) => {
    const path = resolve(output, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
    files.push({ file, sha256: hash(bytes) });
    return file;
  };
  // Status already supplies selectors 2/3/6/13 and all palette tables.
  const fonts = [0, 1, 11].map((selector) => {
    const font = evidence.fonts.find((f) => f.selector === selector)!;
    const id = `FONT/${font.resource.toUpperCase()}`;
    const source = research.resources.find((r) => r.id === id)!;
    const bytes = readFileSync(resolve(input, source.decodedFile));
    if (hash(bytes) !== source.decodedSha256) throw Error('Changed Inventory font: ' + id);
    return {
      id,
      selector,
      file: put(`fonts/${font.resource.toUpperCase()}.bin`, bytes),
      sha256: source.decodedSha256,
    };
  });
  const ids = new Set(['UI/INV_PANL.PCX', 'UI/I_BLANK.PCX', ...registry.flatMap((i) => i.icons)]);
  for (const id of ['UI/I_ADSUBA.PCX', 'UI/I_ADSUBB.PCX', 'UI/HELP_LG.PCX', 'UI/HLPBTNAA.PCX'])
    ids.add(id);
  for (const stem of [
    ...Array.from({ length: 8 }, (_, i) => `INVBTN${i + 1}`),
    'INVBTNS',
    'INVBTNX',
    'INVBTNU',
    'INVBTND',
  ])
    for (const state of ['A', 'B']) ids.add(`UI/${stem}${state}.PCX`);
  const images = [...ids].map((id) => {
    const entry = catalog.records.find((r) => r.id === id);
    const source = research.resources.find((r) => r.id === id);
    if (!entry || !source || entry.sha256 !== source.decodedSha256)
      throw Error('Inventory source mapping differs: ' + id);
    if (
      hash(readFileSync(resolve(root, 'reference/assets', entry.file))) !==
      source.importedFileSha256
    )
      throw Error('Inventory PNG differs: ' + id);
    return {
      id,
      file: entry.file,
      sourceSha256: entry.sha256,
      pngSha256: source.importedFileSha256,
      width: entry.width,
      height: entry.height,
    };
  });
  const registryFile = put('items.json', items); // Reuse the recovered registry byte-for-byte.
  const spellFile = put('spells.json', spells);
  mkdirSync(output, { recursive: true });
  writeFileSync(
    target,
    JSON.stringify({
      version: 1,
      fingerprint,
      classification:
        'Original images and qualified recovered item mappings; no live equipment state.',
      registry: {
        file: registryFile,
        sha256: hash(items),
        source: originalOnly ? 'BIRTHV10' : 'reference/extracted/character-unit-ui/inventory/items.json',
      },
      spells: {
        file: spellFile,
        sha256: hash(spells),
        source: originalOnly ? 'BIRTHV10' : 'reference/extracted/character-unit-ui/spellbook/spells.json',
        classification:
          'Qualified historical spell levels and contexts; not grants or prepared state.',
      },
      fonts,
      images,
      files,
    }) + '\n',
  );
  console.log(`Inventory: ${registry.length} preserved item mappings; existing UI PNGs reused.`);
}
