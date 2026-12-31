import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  unlinkSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { parentPort } from 'node:worker_threads';
import path from 'node:path';
import { checkBirthV10, discImage } from '../packages/import-tools/birthv10.ts';
import { importAnuireCampaign } from '../packages/import-tools/anuire-disc.ts';
import { readDiscNPCStrategy } from '../packages/import-tools/original-npc-ai.ts';
import { prepareDiscRegistries } from '../packages/import-tools/disc-registries.ts';
import { finishLocalImport } from './local-content.ts';
import { OriginalDisc } from '../packages/import-tools/disc.ts';
import { prepareCharacterStatusAssets } from '../packages/import-tools/character-status-assets.ts';
import { prepareBattlefieldAssets } from '../packages/import-tools/battlefield-assets.ts';
import { prepareAdventureAssets } from '../packages/import-tools/adventure-assets.ts';
import { decodeEconomicRecords } from '../packages/import-tools/economy.ts';
import { extractMagicRecords } from '../packages/import-tools/magic.ts';
import {
  extractStrategyRecords,
  preserveOriginalStrategyAI,
} from '../packages/import-tools/strategy.ts';
import { extractMapLocations } from '../packages/import-tools/map-visuals.ts';
import { decodeStrings } from '../packages/import-tools/strings.ts';
import { recoverCouncil } from '../packages/import-tools/council.ts';
import {
  decodeIndexedBitmap,
  decodeResourceDirectory,
  unpackResource,
} from '../packages/import-tools/resources.ts';
import {
  decodeFlc,
  decodePalette,
  indexedPng,
  inspectWave,
} from '../packages/import-tools/original-art.ts';
import { originalArtNames, originalMapIcons } from '../packages/import-tools/art-identities.ts';
import {
  originalAudioIdentity,
  originalMusic,
  originalEffects,
} from '../packages/import-tools/audio.ts';

const args = process.argv.slice(2);
const local = args.includes('--local');
const progress = (percent: number, label: string) => parentPort?.postMessage({ percent, label });
if (local && (args.length !== 3 || args[0] !== '--local' || !args[1] || !args[2]))
  throw Error('Usage: npm run assets:local -- IMAGE NEW_DIRECTORY');
const destination = local ? path.resolve(args[2]!) : undefined;
if (destination && existsSync(destination)) throw Error('Select a new directory. Existing data was left intact.');
const image = local ? discImage(args[1]!) : args.find(arg => !arg.startsWith('--')) ?? 'reference/original/RPGBGA.BIN';
if (!local && !existsSync('reference/extracted/anuire/anuire.research.json')) {
  const result = spawnSync(
    process.execPath,
    ['--experimental-strip-types', 'packages/import-tools/reconstruct-anuire.ts', image],
    { stdio: 'inherit' },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error('Anuire extraction failed. See diagnostics above.');
}
const disc = new OriginalDisc(image, !image.toLowerCase().endsWith('.iso'));
if (destination) mkdirSync(path.dirname(destination), { recursive: true });
const root = destination ? mkdtempSync(path.join(path.dirname(destination), '.birthv10-')) : path.resolve('.');
const output = path.join(root, 'reference/assets');
const campaign = path.join(root, 'reference/extracted/anuire');
const hash = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
type RecordInfo = {
  id: string;
  source: string;
  offset: number;
  packedSize: number;
  sha256?: string;
  file?: string;
  status: string;
  category: string;
  width?: number;
  height?: number;
  palette?: string;
  transparentIndex?: number | null;
  frames?: number;
  frameMs?: number;
  animation?: string[];
  audio?: ReturnType<typeof inspectWave>;
  audioId?: number;
  audioRole?: string;
};
const records: RecordInfo[] = [],
  containers: { name: string; count: number; sha256: string }[] = [],
  palettes: { source: string; sha256: string; header: number[]; file: string }[] = [];
const put = (file: string, b: Uint8Array | string) => {
  if (local && (file.split('/').some(part => !part || /[. ]$/.test(part)) || /[\\:\p{Cc}<>"|?*]/u.test(file)))
    throw Error('Unsafe resource path');
  const full = path.join(output, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, b);
  return file;
};
try {
  progress(1, 'Checking the original disc');
  const exe = local ? checkBirthV10(disc) : undefined;
  progress(3, 'Reading the Anuire campaign');
  mkdirSync(output, { recursive: true });
  mkdirSync(campaign, { recursive: true });
  const anuireFile = path.join(campaign, 'anuire.research.json');
  const data = local ? importAnuireCampaign(disc) : JSON.parse(readFileSync(anuireFile, 'utf8'));
  if (local) writeFileSync(anuireFile, JSON.stringify(data));
  const magic = extractMagicRecords(data,
    name => disc.entries.some(e => e.name === name) ? disc.file(name) : undefined);
  writeFileSync(path.join(campaign, 'magic.research.json'), JSON.stringify(magic, null, 2) + '\n');
  const campaignBytes = disc.file('RLMSTART.DAT');
  put(
    'relief/locations.json',
    JSON.stringify(
      extractMapLocations(
        data,
        campaignBytes,
        disc.file('RESFILES/UI.RES'),
      ),
      null,
      2,
    ) + '\n',
  );
  const strategyFile = path.join(campaign, 'strategy.research.json');
  const priorStrategy = existsSync(strategyFile)
    ? JSON.parse(readFileSync(strategyFile, 'utf8'))
    : undefined;
  const strategy = extractStrategyRecords(data, campaignBytes);
  writeFileSync(
    strategyFile,
    JSON.stringify(
      exe
        ? { ...strategy, originalAI: readDiscNPCStrategy(campaignBytes, exe) }
        : preserveOriginalStrategyAI(strategy, priorStrategy, campaignBytes),
      null,
      2,
    ) + '\n',
  );
  writeFileSync(
    path.join(campaign, 'economy.research.json'),
    JSON.stringify(
      {
        format: 'birthright-hd-economy-research',
        version: 1,
        sourceSha256: hash(campaignBytes),
        sourceBytes: campaignBytes.length,
        provenance: local
          ? 'RLMSTART.DAT'
          : 'RLMSTART.DAT; economic place chains, MAPICON.HXX codes and raw tribute/court fields',
        ...decodeEconomicRecords(campaignBytes),
      },
      null,
      2,
    ) + '\n',
  );
  // Reuse complete outputs only when their original archives/palettes/music still match.
  // This never deletes assets that current screens do not use.
  let reuse = false;
  try {
    const prior = JSON.parse(readFileSync(path.join(output, 'manifest.json'), 'utf8')) as {
      records: RecordInfo[];
      containers: typeof containers;
      palettes: typeof palettes;
    };
    const files = new Set(
      readdirSync(output, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => path.relative(output, path.join(e.parentPath, e.name)).replaceAll('\\', '/')),
    );
    const originalMusic = disc.entries.filter((e) => /^MUSIC\/[^/]+\.WAV$/.test(e.name));
    reuse =
      !process.argv.includes('--force') &&
      files.has('runtime.json') &&
      prior.containers.every(
        (c) => prior.records.filter((r) => r.source === c.name).length === c.count,
      ) &&
      prior.records.every(
        (r) =>
          r.status === 'decoded' &&
          !!r.file &&
          files.has(r.file) &&
          (r.animation ?? []).every((f) => files.has(f)),
      ) &&
      prior.containers.length === 13 &&
      prior.containers.every((c) => hash(disc.file(c.name)) === c.sha256) &&
      prior.palettes.length === 9 &&
      prior.palettes.every((p) => files.has(p.file) && hash(disc.file(p.source)) === p.sha256) &&
      originalMusic.every((e) =>
        prior.records.some((r) => r.source === e.name && r.sha256 === hash(disc.file(e.name))),
      );
  } catch {
    /* Missing or mismatched outputs need decoding below. */
  }
  if (reuse)
    console.log('Original assets unchanged: reusing all recovered records; no decoding required.');
  else {
    const paletteBytes = disc.file('GRAPHICS/DEFAULT.COL'),
      palette = decodePalette(paletteBytes);
    for (const p of disc.entries.filter((e) => /^GRAPHICS\/[^/]+\.COL$/.test(e.name))) {
      const b = disc.file(p.name);
      palettes.push({
        source: p.name,
        sha256: hash(b),
        header: Array.from(b.slice(0, 8)),
        file: put('palettes/' + path.basename(p.name), b),
      });
    }
    const archives = disc.entries.filter((e) => /^RESFILES\/[^/]+\.RES$/.test(e.name));
    for (const container of archives) {
      const bytes = disc.file(container.name),
        entries = decodeResourceDirectory(bytes),
        group = path.basename(container.name, '.RES');
      containers.push({ name: container.name, count: entries.length, sha256: hash(bytes) });
      for (const entry of entries) {
        const record: RecordInfo = {
          id: group + '/' + entry.name,
          source: container.name,
          offset: entry.offset,
          packedSize: entry.packedSize,
          status: 'pending',
          category:
            group === 'WAVE'
              ? 'effects'
              : group === 'FONT'
                ? 'font'
                : group === 'MAP'
                  ? 'map'
                  : /^LG|^SM/.test(entry.name) && group === 'UI'
                    ? 'portrait'
                    : group === 'UI'
                      ? 'interface'
                      : group === 'TEXTURES'
                        ? 'terrain-texture'
                        : 'illustration/sprite',
        };
        try {
          const b = unpackResource(entry);
          record.sha256 = hash(b);
          if (entry.name.endsWith('.PCX')) {
            const bitmap = decodeIndexedBitmap(b),
              transparent =
                !['MAP', 'FONT', 'INTRO', 'FINALE'].includes(group) &&
                !['FILLPANL.PCX', 'DTURN_BK.PCX'].includes(entry.name);
            const pal =
              group === 'INTRO' ? decodePalette(disc.file('GRAPHICS/INTROPAL.COL')) : palette;
            record.width = bitmap.width;
            record.height = bitmap.height;
            record.palette = group === 'INTRO' ? 'GRAPHICS/INTROPAL.COL' : 'GRAPHICS/DEFAULT.COL';
            record.transparentIndex = transparent ? 0 : null;
            record.file = put(
              'images/' + group + '/' + entry.name + '.png',
              indexedPng(bitmap.width, bitmap.height, bitmap.pixels, pal, transparent),
            );
          } else if (entry.name.endsWith('.FLC')) {
            const animation = decodeFlc(b, palette, group === 'UI');
            record.width = animation.width;
            record.height = animation.height;
            record.frames = animation.frameCount;
            record.frameMs = animation.frameMs;
            record.palette = 'embedded FLC / DEFAULT.COL';
            record.transparentIndex = 0;
            record.animation = animation.frames.map((f, i) =>
              put(
                'images/' + group + '/' + entry.name + '.' + i + '.png',
                indexedPng(animation.width, animation.height, f.pixels, f.palette, true),
              ),
            );
            record.file = record.animation[0];
          } else if (entry.name.endsWith('.WAV')) {
            record.audio = inspectWave(b);
            record.file = put('audio/effects/' + entry.name, b);
            if (record.audio.format !== 1) throw new Error('Non-PCM effect requires conversion');
          } else throw new Error('Unclassified resource');
          record.status = 'decoded';
        } catch (e) {
          if (local) throw Error('Could not decode ' + record.id, { cause: e });
          record.status = String(e);
        }
        records.push(record);
        if (parentPort && (records.length % 64 === 0 || entry === entries.at(-1)))
          progress(7 + Math.floor(36 * Math.min(records.length / 9492, 1)),
            'Decoding ' + group + ' · ' + records.length.toLocaleString('en-US') + ' resources');
      }
      console.log(
        group,
        entries.length,
        'records',
        records.filter((r) => r.source === container.name && r.status !== 'decoded').length,
        'unresolved',
      );
    }
    for (const entry of disc.entries.filter((e) => /^MUSIC\/[^/]+\.WAV$/.test(e.name))) {
      const b = disc.file(entry.name),
        audio = inspectWave(b);
      records.push({
        id: entry.name,
        source: entry.name,
        offset: entry.extent * 2048,
        packedSize: entry.bytes,
        sha256: hash(b),
        file: put('audio/' + entry.name, b),
        status: audio.format === 1 ? 'decoded' : 'conversion required',
        category: 'music',
        audio,
      });
    }
    // Retain a previously supplied extra recording; the disc's realm cue uses WAVE00/105.
    if (!local) try {
      const cueFile = path.resolve('reference/original/MUSIC/105.WAV');
      const b = readFileSync(cueFile),
        audio = inspectWave(b);
      if (audio.format !== 1) throw new Error('105.WAV must be PCM');
      records.push({
        id: 'MUSIC/105.WAV',
        source: 'PRIVATE:MUSIC/105.WAV',
        offset: 0,
        packedSize: b.length,
        sha256: hash(b),
        file: put('audio/MUSIC/105.WAV', b),
        status: 'decoded',
        category: 'music',
        audio,
      });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    const assets = Object.fromEntries(
      records
        .filter((r) => r.file && r.status === 'decoded')
        .map((r) => [
          r.id,
          {
            file: r.file!,
            width: r.width,
            height: r.height,
            frames: r.animation,
            frameMs: r.frameMs,
          },
        ]),
    );
    const portraits: Record<string, string> = {};
    for (const entry of disc.entries.filter((e) => /^SCENES\/ID\d+\.AVA$/.test(e.name))) {
      const lines = new TextDecoder('windows-1252')
        .decode(disc.file(entry.name))
        .split(/\r?\n/)
        .map((s) => s.replace(/#.*$/, '').trim())
        .filter(Boolean);
      if (lines[0] !== '0') continue;
      const id = path.basename(entry.name, '.AVA').slice(2),
        name = originalArtNames[Number(lines[1])],
        key = `UI/LG${name}.PCX`;
      if (assets[key]) portraits[id] = key;
    }
    const troopIcons = Object.fromEntries(
      originalArtNames
        .map((name, index) => [index, name.replace(/\d$/, '')])
        .filter(([, name]) => assets[`UI/${name}.PCX`]),
    );
    const manifest = {
      version: 1,
      disc: local ? disc.volume : path.basename(image),
      paletteSha256: hash(paletteBytes),
      containers,
      palettes,
      records,
      assets,
      portraits,
      mapIcons: originalMapIcons,
      troopIcons,
      music: originalMusic,
      effects: originalEffects,
    };
    put('manifest.json', JSON.stringify(manifest, null, 2));
    put(
      'runtime.json',
      JSON.stringify({
        version: manifest.version,
        assets: Object.fromEntries(
          Object.entries(assets).filter(
            ([id]) =>
              /^(?:UI|MAP|MUSIC)\//.test(id) || Object.values(manifest.effects).includes(id),
          ),
        ),
        portraits,
        mapIcons: originalMapIcons,
        troopIcons,
        music: manifest.music,
        effects: manifest.effects,
      }),
    );
    console.log(
      'Original game assets:',
      output,
      'records',
      records.length,
      'decoded',
      records.filter((r) => r.status === 'decoded').length,
    );
  }
  progress(44, 'Preparing recordings and cinematics');
  // Add streamed loose audio even when the expensive graphics/archive decode was reused.
  // Preserve every source path and ID, including different IDs with identical sample bytes.
  const manifest = JSON.parse(readFileSync(path.join(output, 'manifest.json'), 'utf8')) as {
    records: RecordInfo[];
    assets: Record<
      string,
      { file: string; frames?: string[]; frameMs?: number; width?: number; height?: number }
    >;
    music: typeof originalMusic;
    effects: typeof originalEffects;
    eventReports?: Record<string, string>;
  };
  const looseAudio = disc.entries.filter((e) =>
    /^(?:MUSIC|WAVE00|WAVE10|WAVE20|WAVE30|WAVE384|WAVELOOP)\/[^/]+\.WAV$/.test(e.name),
  );
  for (const entry of looseAudio) {
    try {
      const bytes = disc.file(entry.name),
        audio = inspectWave(bytes),
        sha256 = hash(bytes);
      if (audio.format !== 1) throw Error(`Unsupported WAV encoding ${audio.format}`);
      const file = 'audio/' + entry.name;
      if (
        !existsSync(path.join(output, file)) ||
        hash(readFileSync(path.join(output, file))) !== sha256
      )
        put(file, bytes);
      const record: RecordInfo = {
        id: entry.name,
        source: entry.name,
        offset: entry.extent * 2048,
        packedSize: entry.bytes,
        sha256,
        file,
        status: 'decoded',
        audio,
        ...originalAudioIdentity(entry.name),
      };
      const index = manifest.records.findIndex((r) => r.id === entry.name);
      if (index < 0) manifest.records.push(record);
      else manifest.records[index] = record;
      manifest.assets[entry.name] = { file };
    } catch (error) {
      throw Error(`Audio recovery failed for ${entry.name}: ${String(error)}`, { cause: error });
    }
  }
  for (const id of [
    originalMusic.campaign,
    originalMusic.battle,
    originalMusic.credits,
    ...Object.values(originalEffects),
  ])
    if (!manifest.assets[id]) throw Error(`Required original audio is missing: ${id}`);
  manifest.music = originalMusic;
  manifest.effects = originalEffects;
  // Loose campaign movies were outside the WAD recovery pass. Reuse complete outputs.
  for (const entry of disc.entries.filter((e) =>
    /^(?:INTRO\/GORGON[234]\.FLC|TEXT\/GORGON[123]\.TXT)$/.test(e.name),
  )) {
    const bytes = disc.file(entry.name),
      sha256 = hash(bytes);
    const previous = manifest.records.find((r) => r.id === entry.name);
    if (
      previous?.sha256 === sha256 &&
      previous.file &&
      existsSync(path.join(output, previous.file)) &&
      (!entry.name.endsWith('.FLC') ||
        (previous.animation?.length === previous.frames &&
          previous.animation!.every((f) => existsSync(path.join(output, f)))))
    )
      continue;
    const record: RecordInfo = {
      id: entry.name,
      source: entry.name,
      offset: entry.extent * 2048,
      packedSize: entry.bytes,
      sha256,
      category: 'campaign-cinematic',
      status: 'decoded',
    };
    try {
      if (entry.name.endsWith('.TXT'))
        record.file = put('text/' + path.basename(entry.name), bytes);
      else {
        const paletteSource = 'GRAPHICS/' + path.basename(entry.name, '.FLC') + '.COL';
        const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        if (
          header.getUint16(6, true) > 1000 ||
          header.getUint16(6, true) * header.getUint16(8, true) * header.getUint16(10, true) >
            128_000_000
        )
          throw Error('Campaign movie exceeds bounded frame budget');
        const movie = decodeFlc(bytes, decodePalette(disc.file(paletteSource)), true);
        record.width = movie.width;
        record.height = movie.height;
        record.frames = movie.frameCount;
        record.frameMs = movie.frameMs;
        record.palette = paletteSource;
        record.animation = movie.frames.map((f, i) =>
          put(
            `images/${entry.name}.${i}.png`,
            indexedPng(movie.width, movie.height, f.pixels, f.palette, false),
          ),
        );
        record.file = record.animation[0];
      }
      manifest.assets[record.id] = {
        file: record.file!,
        frames: record.animation,
        frameMs: record.frameMs,
        width: record.width,
        height: record.height,
      };
    } catch (error) {
      record.status = `campaign fallback: ${String(error)}`;
    }
    const index = manifest.records.findIndex((r) => r.id === record.id);
    if (index < 0) manifest.records.push(record);
    else manifest.records[index] = record;
  }
  const stringBytes = disc.file('STRDAT.DAT'),
    catalog = decodeStrings(stringBytes);
  // STRENUM.H numeric IDs + REPORT.CPP immediate subjects. Private text stays in imported data.
  const reportIds: Record<string, number> = {
    4: 3155,
    5: 3159,
    6: 3163,
    7: 3167,
    8: 3176,
    17: 3002,
  };
  for (let i = 9; i <= 16; i++) reportIds[i] = 3195;
  manifest.eventReports = Object.fromEntries(
    Object.entries(reportIds).map(([event, id]) => [event, catalog.entries[id]!.text]),
  );
  const reportFile = put(
    'text/campaign-event-reports.json',
    JSON.stringify(
      {
        source: 'STRDAT.DAT',
        sha256: hash(stringBytes),
        reports: Object.entries(reportIds).map(([eventId, stringId]) => ({
          eventId: Number(eventId),
          ...catalog.entries[stringId]!,
        })),
      },
      null,
      2,
    ),
  );
  const reportRecord: RecordInfo = {
    id: 'TEXT/CAMPAIGN-EVENT-REPORTS',
    source: 'STRDAT.DAT',
    offset: disc.entries.find((entry) => entry.name === 'STRDAT.DAT')!.extent * 2048,
    packedSize: stringBytes.length,
    sha256: hash(stringBytes),
    category: 'campaign-event-reports',
    file: reportFile,
    status: 'decoded',
  };
  const priorReport = manifest.records.findIndex((r) => r.id === reportRecord.id);
  if (priorReport < 0) manifest.records.push(reportRecord);
  else manifest.records[priorReport] = reportRecord;
  const council = recoverCouncil(disc);
  for (const text of council.texts) {
    const file = put('text/' + path.basename(text.id), disc.file(text.id));
    const record: RecordInfo = {
      id: text.id, source: text.id, offset: text.offset, packedSize: text.bytes,
      sha256: text.sha256, file, category: 'council-text', status: 'decoded',
    };
    const index = manifest.records.findIndex((r) => r.id === record.id);
    if (index < 0) manifest.records.push(record);
    else manifest.records[index] = record;
    manifest.assets[record.id] = { file };
  }
  manifest.assets['TEXT/COUNCIL-REPORTS'] = {
    file: put('text/council-reports.json', JSON.stringify(council)),
  };
  put('manifest.json', JSON.stringify(manifest, null, 2));
  const runtime = JSON.parse(readFileSync(path.join(output, 'runtime.json'), 'utf8')) as {
    assets: Record<string, { file: string }>;
    music: typeof originalMusic;
    effects: typeof originalEffects;
    eventReports?: Record<string, string>;
  };
  for (const record of manifest.records.filter((r) => r.audio && r.file && r.status === 'decoded'))
    runtime.assets[record.id] = manifest.assets[record.id]!;
  for (const record of manifest.records.filter(
    (r) => r.category === 'campaign-cinematic' && r.file && r.status === 'decoded',
  ))
    runtime.assets[record.id] = manifest.assets[record.id]!;
  runtime.music = originalMusic;
  runtime.effects = originalEffects;
  runtime.eventReports = manifest.eventReports;
  runtime.assets['TEXT/COUNCIL-REPORTS'] = manifest.assets['TEXT/COUNCIL-REPORTS']!;
  for (const text of council.texts) runtime.assets[text.id] = manifest.assets[text.id]!;
  put('runtime.json', JSON.stringify(runtime));
  console.log(
    'Original audio:',
    manifest.records.filter((r) => r.audio).length,
    'recordings; realm',
    originalMusic.campaign,
    '; battle',
    originalMusic.battle,
  );
  if (exe) {
    progress(47, 'Matching characters, items and spells');
    prepareDiscRegistries(root, disc, exe, data, magic);
  } else {
    put(
      'IMPORT_INFO.txt',
      'Original Birthright assets. Reproduce with npm run assets:import. All recovered assets are retained for future screens, battles and adventures.\n',
    );
    if (existsSync(path.join(output, 'PRIVATE_LOCAL_ASSETS.txt')))
      unlinkSync(path.join(output, 'PRIVATE_LOCAL_ASSETS.txt'));
    put(
      'catalog.html',
      readFileSync(new URL('../packages/import-tools/asset-catalog.html', import.meta.url), 'utf8'),
    );
  }
  progress(50, 'Preparing portraits and BattleCards');
  prepareCharacterStatusAssets(root, disc, local);
  progress(53, 'Reading battlefield layouts');
  prepareBattlefieldAssets(root, disc, parentPort ? fraction =>
    progress(55 + Math.floor(14 * fraction), 'Preparing battlefield animations') : undefined);
  prepareAdventureAssets(root, disc, parentPort ? (current, total, title) =>
    progress(70 + Math.floor(27 * (current - 1) / total),
      `Adventure ${current}/${total} · ${title}`) : undefined);
  progress(97, 'Checking required game data');
  if (destination) finishLocalImport(root, destination);
} finally {
  disc.close();
  // Only the fresh, process-owned scratch directory. Never the selected destination.
  if (destination && path.dirname(root) === path.dirname(destination) &&
      /^\.birthv10-[a-zA-Z0-9]{6}$/.test(path.basename(root)))
    rmSync(root, { recursive: true, force: true });
}
