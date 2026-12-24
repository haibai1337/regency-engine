import { createHash } from 'node:crypto';
import { BinaryReader } from './binary.ts';
import { readPeStrings } from './pe.ts';
import { decodeOriginalCampaign } from './campaign.ts';
import { decodeStrings } from './strings.ts';
import { adventureAdmissionData, type AdventureAdmissionCatalog } from '../core/adventure-admission.ts';
import { overlayFingerprint } from '../core/overlay-fingerprint.ts';
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const hex = (b: Uint8Array) => Array.from(b, v => v.toString(16).padStart(2, '0')).join('');
/** Bounded PE data inspection over the same CD prefix and template as the campaign importer.
 * Never load or execute historical code. Keep native pointers, signed availability and bytes. */
export function decodeAdventureAdmission(input: {
  executablePrefix: Uint8Array; template: Uint8Array; strings: Uint8Array; rules: Uint8Array;
  extents: { executablePrefix: number; template: number; strings: number; rules: number };
}): AdventureAdmissionCatalog {
  if (input.executablePrefix.length !== 1_600_000 ||
    sha(input.executablePrefix) !== 'c32c69b5f367b4284846d61b8b4b518983f5a7f19c33695f6e08d933d71916d1' ||
    sha(input.template) !== '34cdf204908be6fa43438f1341a9078d672865988a59f7a0f0eb596f1fe094e6' ||
    sha(input.rules) !== '9757f81a666a222bd4e20c85e78c0fdb229859f9a15bcc25936f4e4e57885077' ||
    sha(input.strings) !== '7e814b227f2888046b47c99ac15c1a775e89eda4fa362074a1461f20746e71e5')
    throw Error('Unsupported original Adventure source revision or truncated input.');
  const r = new BinaryReader(input.executablePrefix), pe = readPeStrings(input.executablePrefix),
    campaign = decodeOriginalCampaign(input.template, input.executablePrefix, decodeStrings(input.strings), () => undefined),
    block = campaign.layout.blocks.find(b => b.name === 'adventureSites')!,
    tableOffset = 1392552, namesOffset = 1482112;
  if (block.count !== 26 || block.stride !== 16 || block.offset !== 65818)
    throw Error('Unsupported original Adventure template table.');
  const table = r.slice(tableOffset, 26 * 16);
  if (hex(table) !== hex(input.template.subarray(block.offset, block.end)))
    throw Error('Retail executable and initialization site tables disagree.');
  const sources = Object.fromEntries((['executablePrefix', 'template', 'strings', 'rules'] as const).map(key => [key, {
    id: { executablePrefix: 'WINBR.EXE[0:1600000]', template: 'RLMSTART.DAT', strings: 'STRDAT.DAT', rules: 'RULES.TXT' }[key],
    extent: input.extents[key], bytes: input[key].length, sha256: sha(input[key]),
  }]));
  const sites = Array.from({ length: 26 }, (_, index) => {
    const offset = tableOffset + index * 16, scenePointer = r.u32(offset),
      scene = pe.stringAt(scenePointer), placeNameId = r.i16(offset + 14),
      namePointer = r.u32(namesOffset + placeNameId * 4), name = pe.stringAt(namePointer),
      realmIndex = r.u32(offset + 10);
    return { id: `original-adventure-${String(index).padStart(2, '0')}`, index, offset,
      templateOffset: block.offset + index * 16, rawHex: hex(r.slice(offset, 16)),
      scenePointer, sceneOffset: scene.offset, scene: scene.text,
      difficulty: r.i16(offset + 4), availability: r.u32(offset + 6) | 0, realmIndex,
      realmName: campaign.realms.find(x => x.index === realmIndex)?.name ?? '',
      placeNameId, namePointer, nameOffset: name.offset, name: name.text,
      locationCandidates: campaign.forts.filter(f => f.nameIndex === placeNameId).map(f => {
        const province = campaign.provinces.find(p => p.index === f.provinceIndex);
        return { placeIndex: f.index, offset: f.offset, rawHex: hex(input.template.subarray(f.offset, f.offset + 20)),
          provinceId: province?.id ?? null, provinceName: province?.name ?? null, realmIndex: f.realmIndex };
      }),
    };
  });
  const rules = new TextDecoder('windows-1252').decode(input.rules), offset = rules.indexOf('^#033'),
    end = rules.indexOf('^#', offset + 2);
  if (offset < 0 || end < offset || !rules.slice(offset, end).includes('one month of game time'))
    throw Error('Missing original monthly Adventure action evidence.');
  const body = adventureAdmissionData.parse({ version: 1, sources,
    table: { offset: tableOffset, templateOffset: block.offset, stride: 16, count: 26, sha256: sha(table) },
    namesOffset, sites,
    tutorial: { scene: 'tutor', name: 'Ruidewash Keep', realmIndex: 11, provinceId: 'anuire-province-116',
      placeNameId: 64, evidence: 'historical-source',
      sourceSha256: '9ded50a980d5e8edfbcbb87dda76b55e8402c850c76032073c81b116e3d87001' },
    time: { section: 33, offset, bytes: end - offset, sha256: sha(input.rules.subarray(offset, end)), domainActions: 1, months: 1 },
  });
  return { ...body, fingerprint: overlayFingerprint(body) };
}
