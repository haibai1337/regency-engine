/** Bounded extension of the existing private UI preparation; no CD/resource re-audit. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import pins from './battlefield-roster-hashes.json' with { type: 'json' };
type Review = typeof import('./art-selections.json')['battlefieldRosterCards'];
type Paintings = typeof import('./unit-battlecard-art.json');
type Monsters = typeof import('./monster-unit-art.json');
const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
type Unit = { id: string; icon: number; illustration: string; illustrationRecovered: boolean };
type Source = { file: string; sha256: string };
type ReviewedFigure = {
  source: string;
  master: Source & { rect: [number, number, number, number] };
  reference: Source;
};

function verified(file: string, digest: string) {
  const bytes = readFileSync(file);
  if (sha(bytes) !== digest) throw Error('BattleCard release source differs: ' + file);
  return bytes;
}

// Keep the imported frames and monster commissions intact. The tactical
// checkpoint identifies those exact inputs, even for the revised profiles.
function releaseFigures(root: string, units: Unit[], selections: Paintings, authored: Monsters, release?: Review) {
  if (!release) return [];
  const directory = resolve(root, release.authoring);
  const review = resolve(directory, 'master-review.json');
  if (!existsSync(review)) return [];
  const { profiles } = JSON.parse(verified(review, release.masterReviewSha256).toString()) as {
    profiles: Record<string, ReviewedFigure>;
  };
  const icons = [1, 2, 4, 7, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28];
  if (Object.keys(profiles).length !== icons.length) throw Error('Unexpected BattleCard selection');
  return icons.map((icon) => {
    const id = 'pc-unit-' + icon;
    const unit = units.find((u) => u.id === id && u.icon === icon);
    const entry = profiles[id];
    const source = unit?.illustrationRecovered
      ? selections.frames.find((f) => f.id === id && f.icon === icon && f.illustration === unit.illustration)
      : authored.assets.find((a) => a.icon === icon && a.nominal === unit?.illustration);
    if (!unit || !entry || !source || entry.source !== source.sha256)
      throw Error('BattleCard release identity differs: ' + id);
    const { master, reference } = entry;
    const sheet = verified(resolve(root, master.file), master.sha256);
    const [x, y, w, h] = master.rect;
    if (x < 0 || y < 0 || w < 1 || h < 1 ||
        x + w > sheet.readUInt32BE(16) || y + h > sheet.readUInt32BE(20))
      throw Error('Invalid BattleCard master region: ' + id);
    // The reviewed PNG includes eight extra pixels on every side. Copy the
    // entire cutout, including its partially transparent edge detail.
    const file = 'approved/' + id + '.png';
    return {
      input: resolve(directory, reference.file),
      file,
      frame: {
        id, icon, illustration: unit.illustration, file: 'unit-battlecards/' + file,
        width: w + 16, height: h + 16, sha256: reference.sha256,
        cardSha256: entry.source, masterSha256: master.sha256, rect: master.rect,
      },
    };
  });
}

export function prepareUnitBattleCardAssets(root: string, originalOnly = false) {
  const input = resolve(root, 'reference/extracted/character-unit-ui');
  if (!existsSync(resolve(input, 'unit-battlecard/units.json'))) return;
  const output = resolve(root, 'reference/assets/unit-battlecards');
  const registryBytes = readFileSync(resolve(input, 'unit-battlecard/units.json'));
  const researchBytes = readFileSync(resolve(input, 'manifest.json'));
  const catalogBytes = readFileSync(resolve(root, 'reference/assets/manifest.json'));
  // A CD import has no review registry, production masters or HD input directory.
  const source = (name: string) => readFileSync(resolve(root, 'packages/import-tools', name));
  const authoredBytes = originalOnly ? Buffer.alloc(0) : source('monster-unit-art.json');
  const authored: Monsters | undefined = originalOnly ? undefined : JSON.parse(authoredBytes.toString());
  const selections: Paintings | undefined = originalOnly ? undefined : JSON.parse(source('unit-battlecard-art.json').toString());
  const review: Review | undefined = originalOnly ? undefined : JSON.parse(source('art-selections.json').toString()).battlefieldRosterCards;
  const approvedBattleCards = review?.status === 'approved' && review.scope === 'initial-release' &&
    review.automaticAdoption === false && review.contentSha256 === pins.cards ? review : undefined;
  const registry = JSON.parse(registryBytes.toString()) as Unit[];
  if (registry.length !== 29 || new Set(registry.map((r) => r.id)).size !== 29)
    throw Error('Invalid source BattleCard registry');
  // An installation with only the recovered pack can still display native cards.
  // A present file must match its selected revision before entering the manifest.
  const installed = (art: { file: string; sha256: string }) => {
    const file = resolve(root, 'reference/assets', art.file);
    if (!existsSync(file)) return false;
    if (sha(readFileSync(file)) !== art.sha256) throw Error('BattleCard HD differs: ' + art.file);
    return true;
  };
  const background = selections && installed(selections.background);
  const figures = background && authored ? releaseFigures(root, registry, selections, authored, approvedBattleCards) : [];
  const paintings = background
    ? {
        background: selections.background,
        frames: selections.frames.filter(installed),
        overrides: figures.map(({ frame }) => frame),
        masterReviewSha256: figures.length ? approvedBattleCards?.masterReviewSha256 : undefined,
        provenance: selections.provenance,
        classification: selections.classification,
      }
    : null;
  const fingerprint = sha(
    Buffer.concat([
      Buffer.from('battlecard-stage-3'),
      Buffer.from(JSON.stringify(paintings)),
      registryBytes,
      researchBytes,
      catalogBytes,
      authoredBytes,
    ]),
  );
  const target = resolve(output, 'manifest.json');
  if (existsSync(target)) {
    const prior = JSON.parse(readFileSync(target, 'utf8'));
    if (
      prior.fingerprint === fingerprint &&
      JSON.stringify(prior.paintings) === JSON.stringify(paintings) &&
      figures.every(({ file, frame }) =>
        prior.files.some((f: Source) => f.file === file && f.sha256 === frame.sha256),
      ) &&
      (authored?.assets ?? []).every(
        (a) =>
          existsSync(resolve(root, 'reference/assets', a.file)) &&
          sha(readFileSync(resolve(root, 'reference/assets', a.file))) === a.sha256,
      ) &&
      prior.files.every(
        (f: { file: string; sha256: string }) =>
          existsSync(resolve(output, f.file)) &&
          sha(readFileSync(resolve(output, f.file))) === f.sha256,
      )
    )
      return;
  }
  const research = JSON.parse(researchBytes.toString()) as {
    resources: { id: string; decodedFile: string; decodedSha256: string }[];
  };
  const catalog = JSON.parse(catalogBytes.toString()) as {
    records: { id: string; sha256: string }[];
  };
  const files: { file: string; sha256: string }[] = [];
  const put = (file: string, bytes: Uint8Array) => {
    const path = resolve(output, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
    files.push({ file, sha256: sha(bytes) });
    return file;
  };
  const resource = (id: string) => {
    const r = research.resources.find((r) => r.id === id);
    if (!r || catalog.records.find((c) => c.id === id)?.sha256 !== r.decodedSha256)
      throw Error('BattleCard resource mapping differs: ' + id);
    const bytes = readFileSync(resolve(input, r.decodedFile));
    if (sha(bytes) !== r.decodedSha256) throw Error('BattleCard source bytes differ: ' + id);
    return {
      id,
      file: put('indexed/' + id.split('/')[1] + '.bin', bytes),
      sha256: r.decodedSha256,
    };
  };
  const resources = [
    ...new Set([
      'UI/WARCARD.PCX',
      ...registry.filter((r) => r.illustrationRecovered).map((r) => r.illustration),
    ]),
  ].map(resource);
  const font = resource('FONT/SANS16.PCX');
  for (const frame of paintings?.frames ?? []) {
    const unit = registry.find((r) => r.id === frame.id && r.icon === frame.icon);
    const resource = resources.find((r) => r.id === frame.illustration);
    if (unit?.illustration !== frame.illustration || resource?.sha256 !== frame.sourceSha256)
      throw Error('BattleCard HD identity differs: ' + frame.id);
  }
  const reconstructions = !authored ? [] : authored.assets.map((a) => {
    if (catalog.records.some((r) => r.id === a.nominal))
      throw Error('Original card recovered; review fallback: ' + a.nominal);
    if (sha(readFileSync(resolve(root, 'reference/assets', a.file))) !== a.sha256)
      throw Error('Authored BattleCard differs: ' + a.file);
    return {
      ...a,
      classification: authored.classification,
      method: authored.tool,
      selected: true,
      masterDimensions: [a.width, a.height],
      runtimeRegion: [144, 4, 172, 176],
      runtimeDimensions: [a.width, a.height],
      sourceReferences: [a.reference, 'UI/WDC_SKL1.PCX', 'UI/WDC_SPD1.PCX'].map((id) => ({
        id,
        sourceSha256: catalog.records.find((r) => r.id === id)?.sha256 ?? null,
      })),
      revisions: [
        'Existing v1 full-body painting selected; no strategic atlas crop or regeneration.',
      ],
      interpretation:
        'Full-color hand-painted reconstruction; no indexed owner-remapping mask is asserted.',
    };
  });
  for (const { input, file, frame } of figures) {
    const bytes = verified(input, frame.sha256);
    if (bytes[25] !== 6 || bytes.readUInt32BE(16) !== frame.width || bytes.readUInt32BE(20) !== frame.height)
      throw Error('Unexpected BattleCard cutout: ' + frame.id);
    put(file, bytes);
  }
  put('units.json', registryBytes);
  writeFileSync(
    target,
    JSON.stringify({
      version: 1,
      fingerprint,
      registry: { file: 'units.json', sha256: sha(registryBytes) },
      font,
      resources,
      reconstructions,
      paintings,
      files,
    }) + '\n',
  );
  console.log(
    `BattleCards: 29 profiles, ${paintings?.frames.length ?? 0} Relief paintings, ${reconstructions.length} monster reconstructions, ${figures.length} approved overrides.`,
  );
}
