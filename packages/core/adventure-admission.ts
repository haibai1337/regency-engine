import { bySite } from './adventure-expeditions.ts';
/** Read-only source qualification. This catalogue cannot authorize or spend a Court action. */
import { z } from 'zod';
import { overlayFingerprint } from './overlay-fingerprint.ts';
import { freezeData } from './immutable-data.ts';
const count = z.number().int().nonnegative(), hash = z.string().regex(/^[a-f0-9]{64}$/);
const source = z.strictObject({ id: z.string(), extent: count, bytes: count, sha256: hash });
const location = z.strictObject({
  placeIndex: count, offset: count, rawHex: z.string().regex(/^[a-f0-9]{40}$/),
  provinceId: z.string().nullable(), provinceName: z.string().nullable(), realmIndex: count,
});
export const adventureAdmissionData = z.strictObject({
  version: z.literal(1),
  sources: z.strictObject({
    executablePrefix: source, template: source, strings: source, rules: source,
  }),
  table: z.strictObject({ offset: z.literal(1392552), templateOffset: z.literal(65818),
    stride: z.literal(16), count: z.literal(26), sha256: hash }),
  namesOffset: z.literal(1482112),
  sites: z.array(z.strictObject({
    id: z.string().regex(/^original-adventure-\d{2}$/), index: count.max(25), offset: count,
    templateOffset: count, rawHex: z.string().regex(/^[a-f0-9]{32}$/),
    scenePointer: count, sceneOffset: count, scene: z.string().regex(/^[a-z0-9_]{1,8}$/),
    difficulty: count.min(1).max(4), availability: z.number().int().min(-1).max(1),
    realmIndex: count.positive(), realmName: z.string(), placeNameId: count.max(64),
    namePointer: count, nameOffset: count, name: z.string(),
    locationCandidates: z.array(location).max(20),
  })).length(26),
  tutorial: z.strictObject({
    scene: z.literal('tutor'), name: z.literal('Ruidewash Keep'),
    realmIndex: z.literal(11), provinceId: z.literal('anuire-province-116'),
    placeNameId: z.literal(64), evidence: z.literal('historical-source'), sourceSha256: hash,
  }),
  time: z.strictObject({ section: z.literal(33), offset: count, bytes: count,
    sha256: hash, domainActions: z.literal(1), months: z.literal(1) }),
});
export type AdventureAdmissionData = z.infer<typeof adventureAdmissionData>;
export type AdventureAdmissionCatalog = AdventureAdmissionData & { fingerprint: string };
// Exact private-CD-derived metadata; no executable or proprietary resource bytes are distributed.
export const ADVENTURE_ADMISSION_FINGERPRINT = '02eb397b70e3e21597d22eb44999066c586ccbb05097aa7f5f25a3cf3681cdfd';
export function validateAdventureAdmission(input: unknown): AdventureAdmissionCatalog {
  const parsed = adventureAdmissionData.extend({ fingerprint: hash }).parse(input),
    { fingerprint, ...body } = parsed;
  if (fingerprint !== ADVENTURE_ADMISSION_FINGERPRINT || overlayFingerprint(body) !== fingerprint ||
    body.sites.some((s, i) => s.index !== i || s.offset !== body.table.offset + i * 16 ||
      s.templateOffset !== body.table.templateOffset + i * 16 || s.id !== `original-adventure-${String(i).padStart(2, '0')}`))
    throw Error('Unqualified or changed original Adventure admission catalogue.');
  return freezeData(parsed);
}

export const adventureAdmissionRequest = z.strictObject({
  version: z.literal(1), siteId: z.string().max(80), scene: z.string().max(80),
});
/** Physical resources, source pool membership and a live discovery are separate facts. */
export function qualifyAdventureAdmission(catalogue: AdventureAdmissionCatalog, input: unknown) {
  const c = validateAdventureAdmission(catalogue), request = adventureAdmissionRequest.parse(input),
    site = c.sites.find(s => s.id === request.siteId),
    scene = request.scene.replace(/\.(SCN|WAD)$/i, '').toLowerCase();
  const reasons: string[] = [];
  if (scene === c.tutorial.scene)
    reasons.push('Ruidewash Keep is the tutorial scene, not a normal campaign site.');
  if (!site) reasons.push('No matching original campaign site identity.');
  else {
    if (site.scene !== scene) reasons.push('The selected site and scene do not match.');
    if (site.locationCandidates.length !== 1 || site.locationCandidates[0]?.provinceId === null ||
      site.locationCandidates[0]?.realmIndex !== site.realmIndex)
      reasons.push('The template location is missing, ambiguous or disagrees with the site realm.');
  }
  reasons.push('The catalogue records the original pool. The Court checks discoveries and action availability in this campaign.');
  if (site && site.scene === scene && (bySite(site.id) || ['doom_mw', 'nowel_kw'].includes(scene)))
    reasons.push('Only a confirmed Court reservation admits the ruler to this expedition.');
  return freezeData({ version: 1 as const, entryAllowed: false as const,
    siteId: site?.id ?? null, reasons,
    sourceTime: { domainActions: c.time.domainActions, months: c.time.months },
    // No inferred zero fees or unqualified 1.5 personal-opportunity allocation.
    gold: null, regency: null, personalOpportunity: null });
}
