import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readArt } from './battlefield-roster.ts';
import { OriginalDisc } from './disc.ts';
import { decodeResourceDirectory, unpackResource } from './resources.ts';
import { decodeFlc } from './flc.ts';
import { spriteMarker } from './sprite-pixels.ts';
import { characterManifest, type CharacterPack, type CharacterEntry, type CharacterSource } from './character-animation-types.ts';

const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

// Each file concatenates unchanged FLC members for ONE family. The renderer
// can load only the assigned people, even on deployments with shared bodies.
export function prepareCharacterAnimation(root: string, existingDisc?: OriginalDisc) {
  const directory = resolve(root, 'reference/assets/character-animation');
  const index = resolve(directory, 'manifest.json');
  const registry = resolve(root, 'reference/extracted/character-unit-ui/character-status/characters.json');
  if (!existsSync(registry)) return;
  const bytes = readFileSync(registry);
  const pack: CharacterPack = { version: 1, registry: digest(bytes), archives: {}, people: {}, families: {} };
  if (existsSync(index)) {
    const data = readFileSync(index);
    if (digest(data) === characterManifest) {
      const prior: CharacterPack = JSON.parse(data.toString());
      if (prior.registry === pack.registry && Object.values(prior.families).every(f =>
        existsSync(resolve(directory, f.file)) && digest(readFileSync(resolve(directory, f.file))) === f.sha256))
        return characterManifest;
    }
  }
  const image = resolve(root, 'reference/original/RPGBGA.BIN');
  if (!existingDisc && !existsSync(image)) return;
  const disc = existingDisc ?? new OriginalDisc(image);
  try {
    const exe = Buffer.from(disc.filePrefix('WINBR.EXE', 1693696));
    if (digest(exe) !== '7d77f6bc47ea8f727682053bbcd5a448a8ad02550d5d1507490b936a3cd9cf21')
      throw Error('Unqualified Windows art table');
    const catalog: { records: CharacterEntry[] } = JSON.parse(readFileSync(resolve(root, 'reference/assets/manifest.json'), 'utf8'));
    const records = new Map(catalog.records.map(r => [r.id, r]));
    const pieces = new Map<string, Uint8Array[]>();
    for (const { id, avatarId, nativeType, artStem, member, sha256 } of JSON.parse(bytes.toString()) as CharacterSource[]) {
      const ava = Buffer.from(disc.file('SCENES/ID' + avatarId + '.AVA'));
      const art = readArt(exe, nativeType);
      if (member !== 'SCENES/ID' + avatarId + '.AVA' || digest(ava) !== sha256 ||
        Number(ava.toString('latin1').split(/\r?\n/)[4]) !== nativeType || art.stem !== artStem ||
        !/^anuire-regent-\d{3}$/.test(id) || pack.people[id]) throw Error('Unqualified character ' + id);
      // A few AVAs already name the medium family. Do not follow them to LOWRES.
      const family = records.has('MEDRTRES/' + artStem + 'S0.FLC') ? artStem : readArt(exe, art.link).stem;
      pack.people[id] = { id, avatarId, nativeType, artStem, member, sha256, family };
      if (!pieces.has(family)) {
        pieces.set(family, []);
        pack.families[family] = { file: family + '.bin', bytes: 0, sha256: '', clips: {} };
      }
    }
    if (Object.keys(pack.people).length !== 116 || pieces.size !== 34) throw Error('Unexpected AVA coverage');
    const palette = disc.file('GRAPHICS/NOVA_B.COL').slice(8);
    for (const [tier, hash] of [
      ['MEDRTRES','162fb2f44daa09ee6e9eddd7d82c11e170191e354465e260a1f90f7c4352e2b2'],
      ['MEDFTRES','bbaa33860b2045a6f014347c1d358b591a8636891177c71a06ceee402a32edcf'],
    ] as const) {
      const source = 'RESFILES/' + tier + '.RES';
      const archive = disc.file(source);
      if (digest(archive) !== hash) throw Error('Character archive mismatch ' + tier);
      pack.archives[source] = hash;
      for (const entry of decodeResourceDirectory(archive)) {
        const stem = entry.name.slice(0, 6), key = entry.name.slice(6, 8);
        const family = pack.families[stem];
        if (!family || !/^[A-Z_0-9]{6}[A-Z][03579]\.FLC$/.test(entry.name)) continue;
        const id = tier + '/' + entry.name, row = records.get(id);
        if (!row || row.source !== source || row.offset !== entry.offset || row.packedSize !== entry.packedSize ||
          family.clips[key] || entry.unpackedSize > 2_000_000 || row.frames * row.width * row.height > 2_000_000)
          throw Error('Character resource mismatch ' + id);
        const raw = unpackResource(entry);
        if (digest(raw) !== row.sha256) throw Error('Character hash mismatch ' + id);
        const { frames, frameCount, width, height, frameMs } = decodeFlc(raw, palette, true);
        const { marker, scale } = spriteMarker(width, height, frames[0]!.pixels);
        // L_PSM2F5 has no marker. Register from HIGHRES/PRSTM2F5 (91 of
        // 159 pixels, scale 12), retaining the medium clip's own 142 ms clock.
        if ((marker === undefined && id !== 'MEDFTRES/L_PSM2F5.FLC') ||
          frameCount !== row.frames || frameMs !== row.frameMs ||
          width !== row.width || height !== row.height || frameCount > 64 || frameMs < 1)
          throw Error('Character sequence mismatch ' + id);
        family.clips[key] = { id, source, offset: entry.offset, packedSize: entry.packedSize,
          sha256: row.sha256, start: family.bytes, bytes: raw.length, frames: frameCount, width, height,
          frameMs, scale: marker === undefined ? 6 : scale,
          pivot: marker ?? Math.round(91 * height / 159), baseline: width };
        family.bytes += raw.length;
        pieces.get(stem)!.push(raw);
      }
    }
    for (const [stem, parts] of pieces) {
      const family = pack.families[stem]!;
      for (const action of 'SMWADF') for (const view of '03579')
        if (!family.clips[action + view]) throw Error('Missing ' + stem + action + view);
      if (!family.clips.X0 || !family.clips.Z0) throw Error('Missing ending ' + stem);
      family.sha256 = digest(Buffer.concat(parts));
    }
    const manifest = Buffer.from(JSON.stringify(pack) + '\n');
    if (digest(manifest) !== characterManifest) throw Error('Unqualified character pack revision');
    mkdirSync(directory, { recursive: true });
    for (const [stem, parts] of pieces) {
      const family = pack.families[stem]!;
      const file = resolve(directory, family.file);
      if (!existsSync(file) || digest(readFileSync(file)) !== family.sha256) writeFileSync(file, Buffer.concat(parts));
    }
    writeFileSync(index, manifest);
    return characterManifest;
  } finally {
    if (!existingDisc) disc.close();
  }
}
