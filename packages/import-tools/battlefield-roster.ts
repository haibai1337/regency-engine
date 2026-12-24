import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { originalArtNames } from './art-identities.ts';
import { OriginalDisc } from './disc.ts';
import { decodeFlc, decodePalette, indexedPng } from './original-art.ts';
import { decodeResourceDirectory, unpackResource } from './resources.ts';
import { spriteMarker } from './sprite-pixels.ts';
import pins from './battlefield-roster-hashes.json' with { type: 'json' };
import pacts from '../world-data/monster-units15.json' with { type: 'json' };
import type {
  RosterClip,
  RosterFile,
  RosterManifest,
  RosterProfile,
} from './battlefield-roster-types.ts';

const hash = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const json = (value: unknown) => Buffer.from(JSON.stringify(value) + '\n');
const prefixHash = '7d77f6bc47ea8f727682053bbcd5a448a8ad02550d5d1507490b936a3cd9cf21';
const table = 1438628; // BIRTHV10 WINBR.EXE raw offset for VA 0x57d3a4
const tiers = ['LOWRES', 'MEDFTRES', 'MEDRTRES', 'MEDSTRES', 'HIGHRES'];

const actionRoles = {
  S: 'Stand',
  M: 'March',
  A: 'Attack',
  X: 'Expire',
  Z: 'Dead',
  D: 'Defend (historical battle follower, also fidget)',
  F: 'Alternate attack when permitted. Also used for magic, military use uncertain for Hellhounds',
  W: 'Walk (military use unverified)',
  C: 'Crouch',
  B: 'Bow gesture',
  G: 'Gesture',
  L: 'Listen',
  E: 'Sit gesture',
};

/** Separate coverage list. These art records are not unit definitions. */
const participants = [
  {
    role: 'Human regent / lieutenant art families',
    types: [
      101, 102, 103, 66, 67, 74, 86, 98, 99, 100, 95, 96, 63, 60, 93, 94, 70, 71, 87, 75, 76, 77,
    ],
    guardIcon: 2,
  },
  { role: 'Elven commanders', types: [81, 120, 79], guardIcon: 16 },
  { role: 'Dwarf commanders 1 and 2', types: [116, 89], guardIcon: 19 },
  { role: 'Dwarf commander 3 (default source branch)', types: [88], guardIcon: 2 },
  { role: 'Goblin commanders', types: [90, 92], guardIcon: 21 },
  { role: 'Gorgon', types: [130], guardIcon: 26 },
  { role: 'Spider King', types: [137], guardIcon: 27 },
  { role: 'Rhuobhe', types: [134], guardIcon: 17 },
  { role: 'Officer art / lower-memory alternatives', types: [27, 40, 45, 51, 57] },
  { role: 'Riderless horse, light / mercenary cavalry', types: [557], riderIcons: [9, 14] },
  { role: 'Riderless horse, knight / elven cavalry', types: [558], riderIcons: [8, 17] },
  {
    role: 'Arrows and effect art leads, deployment unverified',
    types: [408, 410, 412, 415, 416, 418, 420, 422, 509],
  },
];

interface Battlecard {
  id: string;
  icon: number;
  nativeType: number;
  typeOffset: number;
  artOffset: number;
  artStem: string;
  strategicIcon: string;
  illustration: string;
  illustrationRecovered: boolean;
  title: { displayedText: string };
}
interface Catalog {
  containers: { name: string; sha256: string; count: number }[];
  records: {
    id: string;
    source: string;
    offset: number;
    packedSize: number;
    sha256: string;
    width: number;
    height: number;
    frames: number;
    frameMs: number;
  }[];
}

/** Source-supported display footprint (AIBTLCAP.CPP:218–275), with the explicit 1.5 pact
 * decisions replacing the Harpy/Wyvern fallthrough. Never used to infer health or rules. */
export function rosterFormation(icon: number) {
  if ([25, 29].includes(icon)) return { rows: 1, columns: 1 };
  if ([27, 28].includes(icon)) return { rows: 1, columns: 6 };
  if (icon === 7) return { rows: 2, columns: 5 };
  if ([2, 6, 8, 15, 18, 24, 26].includes(icon)) return { rows: 3, columns: 7 };
  if (icon >= 1 && icon <= 29 && Number.isInteger(icon)) return { rows: 3, columns: 5 };
  throw Error('Unknown military icon');
}

export function readArt(exe: Buffer, type: number) {
  const offset = table + type * 20;
  const stem = exe.toString('ascii', offset, offset + 6);
  if (!/^[A-Z_0-9]{6}$/.test(stem) || stem !== originalArtNames[type] || exe[offset + 6] !== 0)
    throw Error('Unknown retail art record: ' + type);
  return {
    type,
    offset,
    stem,
    link: exe.readInt16LE(offset + 7),
    attributes: exe.readUInt32LE(offset + 9),
    raw: exe.toString('hex', offset, offset + 20),
  };
}

function formationEvidence(exe: Buffer, icon: number) {
  const tableOffset = 0x56860 + (icon - 1) * 4;
  const targetVA = exe.readUInt32LE(tableOffset);
  const offset = targetVA - 0x40fc00;
  const rows = exe.readUInt16LE(offset + 13),
    columns = exe.readUInt16LE(offset + 22);
  const review = rosterFormation(icon);
  if (rows !== review.rows || columns !== review.columns) throw Error('Formation changed: ' + icon);
  return {
    tableOffset,
    targetVA,
    rows,
    columns,
    overwritten: targetVA === 0x4666b8,
    conditionalRowReductionVA: 0x56e1c0,
    pact: pacts.units.some((u) => u.icon === icon),
  };
}

function selectProfile(card: Battlecard, exe: Buffer) {
  const { id, icon, nativeType, artStem } = card;
  const base = readArt(exe, nativeType);
  if (
    exe.readInt16LE(card.typeOffset) !== nativeType ||
    card.artOffset !== base.offset ||
    artStem !== base.stem ||
    id !== 'pc-unit-' + icon
  )
    throw Error('BattleCard identity mismatch: ' + id);
  if (!Number.isInteger(icon) || icon < 1 || icon > 29) throw Error('Profile mismatch: ' + id);
  const chain = [base];
  // Follow the documented 121 → 122 → 651 chain explicitly. Never infer a suffix.
  if (base.link !== -1) chain.push(readArt(exe, base.link));
  if (nativeType === 121) {
    if (chain[1]?.type !== 122 || chain[1].link !== 651) throw Error('Gnoll art chain changed');
    chain.push(readArt(exe, chain[1].link));
  }
  const selected = chain.at(-1)!;
  const profile: RosterProfile = {
    id,
    icon,
    title: card.title.displayedText,
    nativeType,
    artStem,
    link: base.link,
    linkedStem: chain[1]?.stem ?? null,
    formation: rosterFormation(icon),
    clips: {},
  };
  const pact = pacts.units.find((u) => u.icon === icon);
  if (
    pact &&
    (pact.nativeType !== nativeType ||
      pact.formation.rows !== profile.formation.rows ||
      pact.formation.columns !== profile.formation.columns)
  )
    throw Error('Pact identity mismatch: ' + id);
  // All six have real medium base archives. Trace the independently linked type
  // with the same base stem only for the comparison inventory.
  const related = base.link === -1 ? readArt(exe, originalArtNames.indexOf(base.stem)) : undefined;
  const alternate = related && related.link !== -1 ? [related, readArt(exe, related.link)] : [];
  return { profile, chain, selected, alternate, formationEvidence: formationEvidence(exe, icon) };
}

/** Same column-major conversion and marker replacement as indexedRgba, retaining source
 * indices so masks can use native ramps without guessing from RGB. No resampling. */
export function rosterIndices(animation: ReturnType<typeof decodeFlc>, marker?: number) {
  const w = animation.height,
    h = animation.width;
  const indices = new Uint8Array(w * h * animation.frames.length);
  const bounds = animation.frames.map(({ pixels }, i) => {
    let left = w,
      top = h,
      right = -1,
      bottom = -1,
      opaque = 0,
      cloth = 0,
      trim = 0;
    const at = i * w * h;
    for (let x = 0; x < w; x++)
      for (let y = 0; y < h; y++) {
        let value = pixels[x * h + y]!;
        if (y === 0 && x === marker && value >= 247) value = pixels[Math.min(x + 1, w - 1) * h]!;
        indices[at + y * w + x] = value;
        if (value) {
          left = Math.min(left, x);
          top = Math.min(top, y);
          right = Math.max(right, x);
          bottom = Math.max(bottom, y);
          opaque++;
          if (value >= 56 && value < 80) cloth++;
          if (value >= 80 && value < 104) trim++;
        }
      }
    return {
      left,
      top,
      right,
      bottom,
      opaque,
      cloth,
      trim,
      sha256: hash(indices.subarray(at, at + w * h)),
    };
  });
  return { indices, bounds };
}

export function packRosterIndices(raw: Uint8Array, w: number, h: number, count: number) {
  if (
    ![w, h, count].every((n) => Number.isSafeInteger(n) && n > 0) ||
    count > 64 ||
    raw.length !== w * h * count
  )
    throw Error('Invalid roster frame sizes');
  const padding = 2,
    dx = w + padding * 2,
    dy = h + padding * 2;
  const columns = Math.min(count, Math.ceil(Math.sqrt((count * dy) / dx)));
  const width = columns * dx,
    height = Math.ceil(count / columns) * dy;
  if (width > 2048 || height > 2048) throw Error('Roster sheet exceeds packing limit');
  const pixels = new Uint8Array(width * height);
  for (let i = 0; i < count; i++) {
    const x = (i % columns) * dx + padding,
      y = Math.floor(i / columns) * dy + padding;
    for (let j = 0; j < h; j++) {
      const start = (i * h + j) * w;
      pixels.set(raw.subarray(start, start + w), (y + j) * width + x);
    }
  }
  return { width, height, columns, padding, pixels };
}

/** Reuse the pinned private child without a disc read or rewriting any art. A missing
 * optional research pack must not disable the existing original battlefield. */
export function ensureBattlefieldRoster(root: string, disc?: OriginalDisc, progress?: (fraction: number) => void) {
  const directory = resolve(root, 'reference/assets/battlefield/roster');
  const index = resolve(directory, 'manifest.json');
  const { original } = pins;
  if (existsSync(index)) {
    const bytes = readFileSync(index);
    if (hash(bytes) === original) {
      const pack = JSON.parse(bytes.toString()) as RosterManifest;
      const files = [
        pack.palette,
        pack.shading,
        pack.matrix,
        ...[...Object.values(pack.clips), ...Object.values(pack.details)].flatMap((c) => [
          c,
          c.indices,
        ]),
      ];
      const unique = new Map(files.map((f) => [f.file, f]));
      // Vite development must not read every sprite before a viewer is opened.
      // Explicit disc imports and production builds check every file. The browser
      // checks each requested resource again before it can enter an atlas.
      const available = new Set(
        readdirSync(directory, { recursive: true }).map((name) => name.toString().replaceAll('\\', '/')),
      );
      const verifyAll = disc !== undefined || process.env.NODE_ENV === 'production';
      if (
        [...unique.values()].every((f) => {
          if (!available.has(f.file)) return false;
          if (!verifyAll && f.file.includes('/')) return true;
          return hash(readFileSync(resolve(directory, f.file))) === f.sha256;
        })
      )
        return;
    }
  }
  if (!existsSync(resolve(root, 'reference/assets/unit-battlecards/units.json'))) return;
  const rebuilt = prepareBattlefieldRoster(root, disc, progress);
  if (rebuilt.sha256 !== original)
    throw Error('Battlefield roster differs from the verified source pack');
}

/** Private child of the same original battlefield pack. Preserves all archive identities
 * in the source matrix. Only selected clips and their matched medium references
 * produce PNGs and index planes. */
export function prepareBattlefieldRoster(root: string, existingDisc?: OriginalDisc, progress?: (fraction: number) => void) {
  const assets = resolve(root, 'reference/assets'),
    directory = resolve(assets, 'battlefield/roster');
  const put = (file: string, bytes: Uint8Array): RosterFile => {
    const target = resolve(directory, file);
    mkdirSync(dirname(target), { recursive: true });
    const sha256 = hash(bytes);
    if (!existsSync(target) || hash(readFileSync(target)) !== sha256) writeFileSync(target, bytes);
    return { file, bytes: bytes.length, sha256 };
  };
  const disc = existingDisc ?? new OriginalDisc(resolve(root, 'reference/original/RPGBGA.BIN'));
  try {
    const exe = Buffer.from(disc.filePrefix('WINBR.EXE', 1693696));
    if (hash(exe) !== prefixHash) throw Error('Unqualified BIRTHV10 executable prefix');
    const cards: Battlecard[] = JSON.parse(
      readFileSync(resolve(assets, 'unit-battlecards/units.json'), 'utf8'),
    );
    if (cards.length !== 29 || cards.some((c, i) => c.icon !== i + 1))
      throw Error('Incomplete military roster');
    const selections = cards.map((c) => selectProfile(c, exe));
    const catalog: Catalog = JSON.parse(readFileSync(resolve(assets, 'manifest.json'), 'utf8'));
    const records = new Map(catalog.records.map((r) => [r.id, r]));
    const col = disc.file('GRAPHICS/NOVA_B.COL'),
      shd = disc.file('GRAPHICS/NOVA_B.SHD');
    if (
      hash(col) !== '9190f75bc0abf70cb7caa5a593ae48d97fd82cf707ff03b3ab7552830ce5c502' ||
      hash(shd) !== 'e476c17b4f2f494ebd00512138613f21d3345d146f48ece90bf228390c67b992'
    )
      throw Error('Unqualified battlefield palette or shading');
    const palette = decodePalette(col);
    const clips: Record<string, RosterClip> = {},
      details: Record<string, RosterClip> = {},
      palettes: Record<string, number[]> = {};
    const members = [],
      containers = [];
    const stems = new Set(
      selections.flatMap((s) => [...s.chain, ...s.alternate].map((c) => c.stem)),
    );
    const additionalRoles = participants.map(({ types, ...role }) => ({
      ...role,
      art: types.map((type) => {
        const chain = [readArt(exe, type)];
        while (chain.at(-1)!.link !== -1) {
          if (chain.length >= 3) throw Error('Unexpected non-military link chain');
          chain.push(readArt(exe, chain.at(-1)!.link));
        }
        return chain.map((a) => ({
          ...a,
          catalogued: catalog.records
            .filter((r) => r.id.endsWith('.FLC') && r.id.split('/')[1]?.slice(0, 6) === a.stem)
            .map((r) => r.id),
        }));
      }),
    }));
    for (const tier of tiers) {
      const source = 'RESFILES/' + tier + '.RES',
        archive = disc.file(source);
      const sha256 = hash(archive);
      if (sha256 !== catalog.containers.find((c) => c.name === source)?.sha256)
        throw Error('Archive changed: ' + source);
      // The decoder checks every directory identity against its member header.
      // Compare with the first-pass catalog and the pinned final pack as well.
      const entries = decodeResourceDirectory(archive);
      if (entries.length !== catalog.containers.find((c) => c.name === source)?.count) throw Error('Archive count changed: ' + source);
      containers.push({ source, sha256, bytes: archive.length, entries: entries.length });
      for (const [index, entry] of entries.entries()) {
        if (progress && index % 100 === 0)
          progress((tiers.indexOf(tier) + index / entries.length) / tiers.length);
        const match = /^([A-Z_0-9]{6})([A-Z])([0-9])\.FLC$/.exec(entry.name);
        if (!match || !stems.has(match[1]!)) continue;
        const stem = match[1]!,
          action = match[2]!,
          view = match[3]!,
          key = action + view;
        const id = tier + '/' + entry.name,
          header = records.get(id),
          raw = unpackResource(entry);
        if (
          header?.source !== source ||
          header.offset !== entry.offset ||
          header.packedSize !== entry.packedSize ||
          header.sha256 !== hash(raw) ||
          raw.length > 16_000_000 ||
          header.frames > 64 ||
          header.frames * header.width * header.height > 8_000_000
        )
          throw Error('Unsupported or changed member: ' + id);
        const animation = decodeFlc(raw, palette, true);
        const { width: frameH, height: frameW, frameMs, frameCount: frames } = animation;
        if (
          header.width !== frameH ||
          header.height !== frameW ||
          header.frames !== frames ||
          header.frameMs !== frameMs ||
          !(frameMs > 0)
        )
          throw Error('Catalog mismatch: ' + id);
        const first = animation.frames[0]!,
          { marker, scale } = spriteMarker(frameH, frameW, first.pixels);
        const pivot = marker ?? 0,
          baseline = frameH;
        const { indices, bounds } = rosterIndices(animation, marker);
        const paletteHashes = animation.frames.map((f) => hash(f.palette)),
          paletteSha256 = paletteHashes[0]!;
        const selectedBy = selections.filter(
          (s) =>
            s.selected.stem === stem &&
            'SMADFWXZ'.includes(action) &&
            (s.profile.link === -1
              ? tier === 'MEDRTRES' || tier === 'MEDFTRES'
              : tier === 'LOWRES'),
        );
        // Only a verified adjacent link in a profile's chain can pair two archives.
        // A shared base does not qualify as a reverse link for the unlinked profile.
        const detailFor =
          tier === 'MEDFTRES' || tier === 'MEDRTRES'
            ? selections
                .filter(
                  (s) =>
                    s.chain.at(-2)?.stem === stem && s.profile.clips[key]?.startsWith('LOWRES/'),
                )
                .map((s) => s.profile.clips[key]!)
            : [];
        if (selectedBy.length || detailFor.length) {
          // A_IRR1W3 changes unused palette entries. Verify every displayed index.
          const altered = animation.frames.some(
            (f, i) =>
              paletteHashes[i] !== paletteSha256 &&
              f.palette.some(
                (v, j) => v !== first.palette[j] && f.pixels.includes(Math.floor(j / 3)),
              ),
          );
          if (altered || marker === undefined || bounds.some((b) => !b.opaque))
            throw Error('Unqualified selected frame palette, marker or alpha: ' + id);
          palettes[paletteSha256] ??= Array.from(first.palette);
          const { pixels, ...layout } = packRosterIndices(indices, frameW, frameH, frames);
          const clip = {
            id,
            action,
            view,
            frames,
            frameMs,
            frameW,
            frameH,
            scale,
            pivot,
            baseline,
            paletteSha256,
            ...layout,
            ...put(
              'sheets/' + id + '.png',
              indexedPng(layout.width, layout.height, pixels, first.palette, true),
            ),
            indices: put('indices/' + id + '.bin', indices),
          };
          if (selectedBy.length) clips[id] = clip;
          for (const low of detailFor) details[low] = clip;
          for (const { profile } of selectedBy) {
            if (profile.clips[key])
              throw Error('Ambiguous selected clip ' + profile.id + ' ' + key);
            profile.clips[key] = id;
          }
        }
        members.push({
          id,
          source,
          offset: entry.offset,
          packedSize: entry.packedSize,
          bytes: raw.length,
          sha256: header.sha256,
          packedSha256: hash(entry.payload),
          resourceFlags: entry.flags,
          stem,
          action,
          view,
          frames,
          frameMs,
          storedWidth: frameH,
          storedHeight: frameW,
          frameW,
          frameH,
          marker: marker ?? null,
          markerIndex: marker === undefined ? null : first.pixels[marker * frameH],
          scale,
          pivot,
          baseline,
          transparentIndex: 0,
          paletteSha256,
          paletteChanges: paletteHashes.flatMap((p, i) =>
            i && p !== paletteHashes[i - 1] ? [{ frame: i + 1, sha256: p }] : [],
          ),
          bounds,
          selectedBy: selectedBy.map((s) => s.profile.id),
          detailFor: [...new Set(detailFor)],
          recovered: true,
          decoded: true,
        });
      }
    }
    const profiles = selections.map((s) => s.profile);
    for (const p of profiles) {
      for (const action of 'SMADFWXZ') {
        if ('FW'.includes(action) && !Object.keys(p.clips).some((k) => k[0] === action)) continue;
        const views = Object.keys(p.clips)
          .filter((k) => k[0] === action)
          .map((k) => k[1])
          .sort()
          .join('');
        if (views !== ('XZ'.includes(action) ? '0' : '03579'))
          throw Error('Missing/extra views for ' + p.id + ' ' + action);
      }
    }
    const idsByStem = new Map<string, string[]>();
    for (const { stem, id } of members) {
      if (!idsByStem.has(stem)) idsByStem.set(stem, []);
      idsByStem.get(stem)!.push(id);
    }
    const matrix = put(
      'matrix.json',
      json({
        version: 1,
        source: 'WINBR.EXE',
        prefixHash,
        table,
        containers,
        actionRoles,
        combatActions: ['S', 'M', 'A', 'X', 'Z'],
        combatIcons: [1, 3, 9],
        octants: ['0', '3 mirrored', '5 mirrored', '7 mirrored', '9', '7', '5', '3'],
        profiles: selections.map(
          ({ profile, chain, selected, alternate, formationEvidence }, i) => {
            const card = cards[i]!;
            const ids = (stem: string) => idsByStem.get(stem) ?? [];
            const provenance = (id: string) => {
              const r = records.get(id);
              return r
                ? {
                    id,
                    source: r.source,
                    offset: r.offset,
                    packedSize: r.packedSize,
                    sha256: r.sha256,
                  }
                : null;
            };
            const avatar = 'SCENES/ID' + profile.nativeType + '.AVA';
            const ava = disc.entries.find((e) => e.name === avatar);
            return {
              ...profile,
              chain,
              selected,
              card,
              formationEvidence,
              illustration: provenance(card.illustration),
              strategicIcon: provenance(card.strategicIcon),
              avatar: ava
                ? {
                    id: avatar,
                    extent: ava.extent,
                    bytes: ava.bytes,
                    sha256: hash(disc.file(avatar)),
                  }
                : null,
              members: chain.flatMap((r) => ids(r.stem)),
              alternate,
              alternateMembers: alternate.slice(1).flatMap((r) => ids(r.stem)),
              missing: [
                ...chain.filter((r) => !ids(r.stem).length).map((r) => r.stem + '*.FLC'),
                ...(!card.illustrationRecovered ? [card.illustration] : []),
                ...(!ava ? [avatar] : []),
              ],
              selection:
                profile.link === -1
                  ? 'Unlinked, verified medium base'
                  : chain.length === 3
                    ? 'Two-hop LOWRES'
                    : 'Linked LOWRES',
              fRole:
                selected.attributes & 0x00400000
                  ? 'Magic, military playback uncertain'
                  : selected.attributes & 0x00800000
                    ? 'Second attack disabled'
                    : 'Historical alternate attack',
            };
          },
        ),
        members,
        additionalRoles,
      }),
    );
    const manifest: RosterManifest = {
      version: 1,
      profiles,
      clips,
      details,
      palettes,
      palette: put('NOVA_B.COL', col),
      shading: put('NOVA_B.SHD', shd),
      matrix,
    };
    return put('manifest.json', json(manifest));
  } finally {
    if (!existingDisc) disc.close();
  }
}
