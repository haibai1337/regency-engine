/** Character Status stage of the existing private asset pipeline. Never runs historical code. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { OriginalDisc } from './disc.ts';
import { decodeResourceDirectory, unpackResource } from './resources.ts';
import { prepareInventoryAssets } from './inventory-assets.ts';
import { prepareUnitBattleCardAssets } from './unit-battlecard-assets.ts';

const hash = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
const actions = { stand: 'S', attack1: 'A', attack2: 'F', defend: 'D', bow: 'B' } as const;
type Entry = {
  id: string;
  source: string;
  sha256: string;
  width: number;
  height: number;
  frames?: number;
  frameMs?: number;
};
type Registry = {
  id: string;
  index: number;
  avatarId: number;
  nativeType: number;
  artStem: string;
  animationCandidates: string[];
  standResource: string;
};

export function prepareCharacterStatusAssets(root: string, existingDisc?: OriginalDisc, originalOnly = false) {
  prepareInventoryAssets(root, originalOnly);
  prepareUnitBattleCardAssets(root, originalOnly);
  const input = resolve(root, 'reference/extracted/character-unit-ui');
  if (!existsSync(resolve(input, 'character-status/characters.json'))) return;
  const directory = resolve(root, 'reference/assets/character-status');
  const registryBytes = readFileSync(resolve(input, 'character-status/characters.json'));
  const parentBytes = readFileSync(resolve(root, 'reference/assets/manifest.json'));
  const fingerprint = hash(
    Buffer.concat([Buffer.from('character-status-stage-1\n'), registryBytes, parentBytes]),
  );
  const manifestPath = resolve(directory, 'manifest.json');
  if (existsSync(manifestPath)) {
    const prior = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      fingerprint: string;
      files: { file: string; sha256: string }[];
    };
    if (
      prior.fingerprint === fingerprint &&
      prior.files.every(
        (f) =>
          existsSync(resolve(directory, f.file)) &&
          hash(readFileSync(resolve(directory, f.file))) === f.sha256,
      )
    )
      return;
  }
  const registry = JSON.parse(registryBytes.toString()) as Registry[];
  const catalog = JSON.parse(parentBytes.toString()) as { records: Entry[] };
  const evidence = JSON.parse(readFileSync(resolve(input, 'evidence.json'), 'utf8'));
  const researchManifest = JSON.parse(readFileSync(resolve(input, 'manifest.json'), 'utf8')) as {
    resources: { id: string; decodedFile: string; decodedSha256: string }[];
  };
  const files: { file: string; sha256: string }[] = [];
  const put = (file: string, data: Uint8Array) => {
    const target = resolve(directory, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, data);
    files.push({ file, sha256: hash(data) });
    return file;
  };
  const fonts = [2, 3, 6, 13].map((selector) => {
    const font = evidence.fonts.find((f: { selector: number }) => f.selector === selector);
    const id = `FONT/${font.resource.toUpperCase()}`;
    const record = researchManifest.resources.find((r) => r.id === id)!;
    const bytes = readFileSync(resolve(input, record.decodedFile));
    if (hash(bytes) !== record.decodedSha256) throw Error(`Character Status font changed: ${id}`);
    return {
      id,
      selector,
      file: put(`fonts/${font.resource.toUpperCase()}.bin`, bytes),
      sha256: record.decodedSha256,
    };
  });
  const palette = ['COL', 'ANT', 'SHD'].map((extension) => {
    const name = `DEFAULT.${extension}`;
    const bytes = readFileSync(resolve(input, `shared/${name}`));
    return { id: `GRAPHICS/${name}`, file: put(`palettes/${name}`, bytes), sha256: hash(bytes) };
  });
  const selected = new Map<string, Entry>();
  const characters = registry.map((c) => {
    const sequences = Object.fromEntries(
      Object.entries(actions).map(([action, suffix]) => {
        const candidates = c.animationCandidates.filter(
          (id) => id.split('/')[1] === `${c.artStem}${suffix}0.FLC`,
        );
        const id =
          candidates.find((id) => id.startsWith('HIGHRES/')) ??
          candidates.find((id) => id.startsWith('MEDRTRES/')) ??
          candidates[0];
        if (id) {
          const entry = catalog.records.find((r) => r.id === id);
          if (!entry) throw Error(`Uncatalogued Status animation ${id}`);
          selected.set(id, entry);
        }
        return [action, id ?? null];
      }),
    );
    return {
      id: c.id,
      index: c.index,
      avatarId: c.avatarId,
      nativeType: c.nativeType,
      artStem: c.artStem,
      sequences,
    };
  });
  const disc = existingDisc ?? new OriginalDisc(resolve(root, 'reference/original/RPGBGA.BIN'));
  const resources: Record<string, Entry & { file: string }> = {};
  try {
    // Decode one archive at a time. Existing catalog identities/hashes are authoritative.
    for (const source of new Set([...selected.values()].map((r) => r.source))) {
      const entries = decodeResourceDirectory(disc.file(source));
      for (const r of [...selected.values()].filter((r) => r.source === source)) {
        const member = entries.find((e) => e.name.toUpperCase() === r.id.split('/')[1]);
        if (!member) throw Error(`Missing Status resource ${r.id}`);
        const bytes = unpackResource(member);
        if (hash(bytes) !== r.sha256) throw Error(`Status import hash differs: ${r.id}`);
        resources[r.id] = { ...r, file: put(`animations/${r.id.replace('/', '__')}`, bytes) };
      }
    }
  } finally {
    if (!existingDisc) disc.close();
  }
  const output = {
    version: 1,
    fingerprint,
    parentManifest: 'manifest.json',
    classification:
      'Original Sierra resources; source-supported Status sequence selection; no live timing certification.',
    fonts,
    palette,
    characters,
    resources,
    files,
  };
  mkdirSync(directory, { recursive: true });
  writeFileSync(manifestPath, JSON.stringify(output) + '\n');
  console.log(
    `Character Status: ${characters.length} native identities, ${selected.size} lazy animation resources.`,
  );
}
