import { createHash } from 'node:crypto';
import type { OriginalDisc } from './disc.ts';
import { decodeStrings } from './strings.ts';
import { decodeOriginalCampaign } from './campaign.ts';
import { decodeResourceDirectory, unpackResource, decodeIndexedBitmap } from './resources.ts';
import { traceProvinceGeometry } from './geometry.ts';
import { validateAnuireResearch } from '../world-data/anuire-research.ts';

/** The CD-only portion of the Anuire extractor. No filesystem or research inputs. */
export function readAnuireDisc(disc: OriginalDisc) {
  const sources: { id: string; location: string; sha256: string; bytes: number; scope: string }[] =
    [];
  const evidence = (id: string, location: string, bytes: Uint8Array, scope: string) => {
    sources.push({
      id,
      location,
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      scope,
    });
    return bytes;
  };
  const template = evidence(
    'cd-template',
    'CD:RLMSTART.DAT',
    disc.file('RLMSTART.DAT'),
    'Original CD initialization template, not a claim of post-New-Game values',
  );
  const stringBytes = evidence(
    'cd-strings',
    'CD:STRDAT.DAT',
    disc.file('STRDAT.DAT'),
    'Original PC string catalog',
  );
  // Supplied raw image is missing WINBR.EXE's final sector. The name pool is earlier.
  // Explicit prefix read: never zero-pad or pretend that the whole EXE was recovered.
  const exe = evidence(
    'cd-exe-prefix',
    'CD:WINBR.EXE[0:1600000]',
    disc.filePrefix('WINBR.EXE', 1_600_000),
    'PE header and complete province-name section; explicitly a prefix, not a full executable',
  );
  const strings = decodeStrings(stringBytes),
    available = new Set(disc.entries.map((e) => e.name));
  const avatarCache = new Map<number, Uint8Array>();
  const avatar = (id: number) => {
    if (avatarCache.has(id)) return avatarCache.get(id);
    const member = `SCENES/ID${id}.AVA`;
    if (!available.has(member)) return undefined;
    const bytes = evidence(
      `avatar-${id}`,
      `CD:${member}`,
      disc.file(member),
      'Text character definition; no execution',
    );
    avatarCache.set(id, bytes);
    return bytes;
  };
  const campaign = decodeOriginalCampaign(template, exe, strings, avatar);
  evidence(
    'cd-rules',
    'CD:RULES.TXT',
    disc.file('RULES.TXT'),
    'Original PC rule reference; private input only, no prose redistribution',
  );
  const evidenceRange = (offset: number, length: number, sourceIds = ['cd-template']) => ({
    sourceIds,
    offset,
    length,
    confidence: 'HIGH_OBSERVED_TEMPLATE',
    scope: 'Stored original record; not certified post-New-Game state',
  });
  for (const p of campaign.provinces)
    Object.assign(p, { evidence: evidenceRange(p.offset, 32, ['cd-template', 'cd-exe-prefix']) });
  for (const r of campaign.realms)
    Object.assign(r, { evidence: evidenceRange(r.offset, 20, ['cd-template', 'cd-strings']) });
  for (const r of campaign.regents)
    Object.assign(r, {
      evidence: evidenceRange(r.offset, 14, ['cd-template', `avatar-${r.avatarId}`]),
    });
  for (const h of [...campaign.holdings, ...campaign.forts])
    Object.assign(h, { evidence: evidenceRange(h.offset, 20) });
  for (const u of campaign.troops) Object.assign(u, { evidence: evidenceRange(u.offset, 14) });
  const mapBytes = evidence(
    'cd-map',
    'CD:RESFILES/MAP.RES',
    disc.file('RESFILES/MAP.RES'),
    'Private original resource archive; never bundled',
  );
  const resources = decodeResourceDirectory(mapBytes);
  const maps = resources.map((entry) => {
    const decoded = unpackResource(entry),
      bitmap = decodeIndexedBitmap(decoded);
    return {
      name: entry.name,
      ...bitmap,
      payloadSha256: createHash('sha256').update(decoded).digest('hex'),
    };
  });
  const hitMap = maps.find((m) => m.name === 'PROVMAP.PCX'),
    large = maps.find((m) => m.name === 'LGMAP.PCX');
  if (
    !hitMap ||
    !large ||
    Math.ceil(large.width / 4) !== hitMap.width ||
    Math.ceil(large.height / 4) !== hitMap.height
  )
    throw new Error('Unexpected original map scale');
  const geometries = campaign.provinces.map((p) =>
    traceProvinceGeometry(hitMap, p.index, p.center, 4),
  );
  return { sources, evidence, template, strings, campaign, avatarCache, maps, hitMap, large, geometries };
}

export function importAnuireCampaign(disc: OriginalDisc) {
  const { sources, campaign, large, geometries } = readAnuireDisc(disc);
  if (campaign.provinces.length !== 206 || campaign.realms.length !== 51 ||
      campaign.regents.length !== 116 || large.width !== 1920 || large.height !== 2234)
    throw Error('Incomplete BIRTHV10 Anuire campaign');
  return validateAnuireResearch({
    format: 'birthright-hd-anuire-research',
    version: 1,
    status: 'research-preview',
    sources: sources.map(s => ({ ...s, scope: 'BIRTHV10' })),
    provenance: { status: 'VERIFIED_ORIGINAL', source: 'BIRTHV10', note: 'CD template' },
    campaign,
    map: { width: large.width, height: large.height, coordinateScale: 4, geometries },
    validation: { errors: [], warnings: [], readinessBlockers: [] },
  });
}
