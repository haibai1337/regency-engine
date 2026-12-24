import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { OriginalDisc } from './disc.ts';
import { decodeStrings } from './strings.ts';
import { originalMapIcons } from './art-identities.ts';
import { itemFields, itemClassification } from './item-fields.ts';
import { decodeResourceDirectory, unpackResource } from './resources.ts';
import { battlefieldNavigation } from './battlefield-navigation.ts';
import type { BattlefieldSceneId } from './battlefield.ts';
import type { extractMagicRecords } from './magic.ts';
import type { AnuireResearch } from '../world-data/anuire-research.ts';

const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const artTable = 0x57d3a4 - 0x41e000;
type Entry = { id: string; source: string; file: string; sha256: string };
type Catalog = { records: Entry[]; portraits: Record<string, string> };

export function readDiscUI(exe: Buffer, disc: OriginalDisc, ids: Set<string>) {
  const strings = decodeStrings(disc.file('STRDAT.DAT')).entries;
  const stringAt = (id: number) => {
    const row = strings[id];
    if (!row || row.id !== id) throw Error('Missing BIRTHV10 string ' + id);
    return { ...row, displayedText: row.text.startsWith('~') ? '' : row.text };
  };
  const string = (start: number, limit: number) => {
    if (start < 0 || start + limit > exe.length) throw Error('Invalid BIRTHV10 resource pointer');
    const end = exe.subarray(start, start + limit).indexOf(0);
    if (end < 1) throw Error('Unterminated BIRTHV10 resource name');
    return exe.toString('ascii', start, start + end);
  };
  const fonts = [0, 1, 2, 3, 4, 6, 11, 13].map(selector => {
    const address = exe.readUInt32LE(0x150444 + 10 * selector);
    return { selector, resource: string(address - (address < 0x560000 ? 0x40fc00 : 0x41e000), 14) };
  });
  const units = Array.from({ length: 29 }, (_, index) => {
    const icon = index + 1;
    const typeOffset = 0x570bd0 - 0x41e000 + icon * 2;
    const nativeType = exe.readUInt16LE(typeOffset);
    const artOffset = artTable + nativeType * 20;
    const artStem = string(artOffset, 7);
    const illustration = ('UI/WD' + artStem + '.PCX').toUpperCase();
    const offset = 0x57178a - 0x41e000 + icon * 18;
    const read = (field: number) => exe.readInt16LE(offset + field * 2);
    const stats = {
      class: read(0), move: read(1), defense: read(2), melee: read(3), charge: read(4),
      missile: read(5), morale: read(6), magic: read(7), bonusStringId: read(8),
    };
    return {
      id: 'pc-unit-' + icon, icon, nativeType, typeOffset, artOffset, artStem, illustration,
      strategicIcon: ('UI/' + originalMapIcons[icon] + '.PCX').toUpperCase(),
      title: stringAt(exe.readUInt32LE(0x57ced8 - 0x41e000 + icon * 4)),
      offset, stats, bonus: stringAt(stats.bonusStringId),
      realmRemap: '(67 + 32 * realmIndex) * 256 in GRAPHICS/DEFAULT.SHD',
      illustrationRecovered: ids.has(illustration),
      ...(!ids.has(illustration) ? {
        limitation: 'Retail lookup requests this member, absent from the complete UI.RES catalog. No substitute assigned.',
      } : {}),
    };
  });

  // Ordered, NUL-terminated icon stems have variable length, including I_BLANK.
  let start = 0x14a12c;
  const items = itemFields.map(([type, description], itemId) => {
    const nativeType = type ? exe.readUInt32LE(type) : 0;
    const artOffset = artTable + nativeType * 20;
    const iconStem = string(start, 13);
    start += iconStem.length + 1;
    const requestedIcons = ['A', 'B'].map(state => ('UI/' + iconStem + '_' + state + '.PCX').toUpperCase());
    return {
      itemId, ...itemClassification(itemId), nativeType, artOffset,
      name: stringAt(exe.readUInt32LE(artOffset + 16)), iconStem,
      description: stringAt(exe.readUInt32LE(description)), requestedIcons,
      icons: requestedIcons.map(id => ids.has(id) ? id : 'UI/I_BLANK.PCX'),
      confidence: 'BIRTHV10 with reviewed item classification',
    };
  });
  const spells = items.filter(item => item.categorySymbol === 'IC_SPELL').map((item, sourceTableIndex) => {
    const offset = 0x17808c + sourceTableIndex * 13;
    const tradition = exe.readUInt8(offset), level = exe.readUInt8(offset + 1), mask = exe.readUInt8(offset + 10);
    if (tradition > 1 || level < 1 || level > 9 || (mask !== 2 && mask !== 6))
      throw Error('Invalid spell mapping at ' + sourceTableIndex);
    return {
      itemId: item.itemId, sourceTableIndex, type: tradition ? 'WIZARD' : 'PRIEST', level,
      where: mask === 6 ? 'SCENE|BATTLE' : 'SCENE', name: item.name, icons: item.icons, confidence: 'BIRTHV10',
    };
  });
  if (items.length !== 264 || spells.length !== 59 || units.filter(u => u.illustrationRecovered).length !== 26)
    throw Error('Incomplete item, spell or card data');
  return { items, spells, units, fonts, string };
}

/** Rebuild the inputs consumed by the existing UI and animation packers.
 * The scratch registries are never mounted or shipped. */
export function prepareDiscRegistries(
  root: string, disc: OriginalDisc, exe: Buffer, data: AnuireResearch, magic: ReturnType<typeof extractMagicRecords>,
) {
  const output = resolve(root, 'reference/assets');
  const input = resolve(root, 'reference/extracted/character-unit-ui');
  const write = (name: string, bytes: Uint8Array | string) => {
    const file = resolve(input, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  };
  const save = (name: string, value: unknown) => write(name, JSON.stringify(value, null, 2) + '\n');
  const catalog: Catalog = JSON.parse(readFileSync(resolve(output, 'manifest.json'), 'utf8'));
  const ids = new Set(catalog.records.map(r => r.id));
  const { items, spells, units, fonts, string } = readDiscUI(exe, disc, ids);
  const resources = [];
  for (const archive of ['RESFILES/FONT.RES', 'RESFILES/UI.RES']) {
    const entries = new Map(decodeResourceDirectory(disc.file(archive)).map(e => [e.name, e]));
    const needed = new Set(archive === 'RESFILES/FONT.RES'
      ? fonts.map(f => 'FONT/' + f.resource.toUpperCase())
      : ['UI/WARCARD.PCX', ...units.filter(u => u.illustrationRecovered).map(u => u.illustration)]);
    for (const row of catalog.records.filter(r => r.source === archive)) {
      let decodedFile;
      if (needed.has(row.id)) {
        const entry = entries.get(row.id.split('/')[1]!);
        if (!entry) throw Error('Missing original UI resource ' + row.id);
        const bytes = unpackResource(entry);
        if (digest(bytes) !== row.sha256) throw Error('Changed UI resource ' + row.id);
        decodedFile = 'resources/' + row.id.replace('/', '__');
        write(decodedFile, bytes);
      }
      resources.push({
        id: row.id, decodedFile, decodedSha256: row.sha256,
        importedFileSha256: digest(readFileSync(resolve(output, row.file))),
      });
    }
  }
  save('manifest.json', { resources });
  save('evidence.json', { fonts });
  for (const extension of ['COL', 'ANT', 'SHD'])
    write('shared/DEFAULT.' + extension, disc.file('GRAPHICS/DEFAULT.' + extension));
  save('inventory/items.json', items);
  save('spellbook/spells.json', spells);
  save('unit-battlecard/units.json', units);

  const gear: Record<string, (string | number)[]> = {};
  const flcs = [...ids].filter(id => id.endsWith('.FLC'));
  const characters = data.campaign.regents.map(r => {
    const avatarId = Number(r.avatarId);
    const member = 'SCENES/ID' + avatarId + '.AVA';
    const bytes = disc.file(member);
    const sha256 = digest(bytes);
    const lines = Buffer.from(bytes).toString('latin1').split(/\r?\n/).map(s => s.replace(/#.*$/, '').trim()).filter(Boolean);
    const nativeType = Number(lines[1]);
    const artOffset = artTable + nativeType * 20;
    const artStem = string(artOffset, 7);
    const animationCandidates = flcs.filter(id => id.split('/')[1]!.startsWith(artStem.toUpperCase()));
    const standResourceCandidates = animationCandidates.filter(id => id.split('/')[1] === artStem.toUpperCase() + 'S0.FLC');
    const inventory = magic.characters.find(c => c.regentId === r.id);
    const inventoryMember = 'SCENES/ID' + avatarId + '.INV';
    if (!inventory) throw Error('Missing personal inventory link for ' + r.id);
    // Preserve the reviewed gear membership. ID1054 has a malformed strike.
    // The shared ID1999 has a qualified equipment row only for regent 093.
    if (avatarId !== 1054 && (avatarId !== 1999 || r.id === 'anuire-regent-093')) {
      const match = /^\(\s*(-?\d+)\s+(-?\d+)\s+(-?\d+)\s*\)/.exec(lines[21]!);
      const fields = [Number(lines[16]), Number(lines[17]), Number(lines[15]),
        ...(match ? match.slice(1).map(Number) : [0, 0, 0])];
      if (!match || gear[avatarId] || !fields.every(Number.isSafeInteger))
        throw Error('Invalid AVA equipment in ' + member);
      gear[avatarId] = [r.id, ...fields, sha256];
    }
    return {
      id: r.id, index: r.index, avatarId, name: r.identity?.name ?? null, realmIndex: r.realmIndex,
      identity: r.identity, bloodline: r.bloodline, member, sha256, nativeType, artOffset, artStem,
      portrait: catalog.portraits[avatarId] ?? null, animationCandidates, inventory, inventoryMember,
      inventorySha256: inventory.inventoryVerified ? digest(disc.file(inventoryMember)) : null,
      // Preserve the byte identity required by the existing animation manifest.
      limitation: 'Animation sequence/rotation resolution is separately qualified; LG portrait is not the Status body.',
      standResourceCandidates,
      standResource: standResourceCandidates.find(id => id.startsWith('HIGHRES/')) ?? standResourceCandidates[0] ?? null,
    };
  });
  if (Object.keys(gear).length !== 110) throw Error('Incomplete personal gear');
  save('character-status/characters.json', characters);
  writeFileSync(resolve(output, 'ava-gear.json'), JSON.stringify(gear));

  const layouts: Record<string, unknown> = {};
  for (const family of ['M', 'P', 'S', 'W'] as const) {
    for (const variant of [0, 1, 2, 3] as const) {
      const id: BattlefieldSceneId = `BATL${family}${variant}`;
      const wad = disc.file('WADS/' + id + '.WAD'), scn = disc.file('SCENES/' + id + '.SCN');
      layouts[id] = { wad: digest(wad), scn: digest(scn), ...battlefieldNavigation(id, wad, scn) };
    }
  }
  writeFileSync(resolve(output, 'tactical-layouts.json'), JSON.stringify(layouts));
}
