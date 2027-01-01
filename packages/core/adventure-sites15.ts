import { bySite, seaward } from './adventure-expeditions';
/** Source-qualified site scheduling in the existing Court/RNG journal. No media or actor simulation. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import { validateAdventureAdmission } from './adventure-admission';
import { validateDiscoveryProof } from './adventure-discovery';
import { randomInt } from './random';
type Sites = NonNullable<NonNullable<State['courtActions15']>['state']['adventures']>;
const json = (v: unknown): Sites['catalog'] => JSON.parse(JSON.stringify(v));
const scaledRandom = (s: State, n: number) => Math.floor(randomInt(s, 0, 32767) * n / 32768);
function selectSite(s: State, a: Sites, date: number, reference: string, initial: boolean) {
  if (a.boundaries.some(b => b.date === date && b.initial === initial)) throw Error('Adventure discovery boundary already consumed.');
  const catalog = validateAdventureAdmission(a.catalog), before = s.rng,
    chanceRoll = initial ? null : scaledRandom(s, 100);
  let siteId: string | null = null;
  if (initial || (chanceRoll! < 25 && date > 1)) {
    const divisor = { easy: 10, medium: 5, hard: 2 }[s.difficulty], level = Math.floor(date / divisor) + 1,
      eligible = catalog.sites.filter(site => a.available[site.index] === 0 && site.difficulty <= level),
      lowest = Math.min(...eligible.map(site => a.counts[site.index]!)),
      pool = eligible.filter(site => a.counts[site.index] === lowest);
    if (pool.length) {
      const chosen = pool[scaledRandom(s, pool.length)]!;
      siteId = chosen.id;
      a.available[chosen.index] = 1;
      a.counts[chosen.index]!++;
    }
  }
  a.boundaries.push({ date, reference, initial, chanceRoll, siteId, before, after: s.rng });
}
export function enableAdventureSites15(s: State, sc: Scenario, catalogInput: unknown, proofInput: unknown, reference: string) {
  const p = s.courtActions15!.state;
  if (p.adventures) throw Error('Adventure discoveries are already enabled; they cannot be rerolled.');
  if (p.orders.some(o => ['reserved', 'committed'].includes(o.status)) || p.awaitingMaintenance || s.adventureHealth15?.pending)
    throw Error('Finish the pending order or encounter before enabling discoveries.');
  const catalog = validateAdventureAdmission(catalogInput), proof = validateDiscoveryProof(proofInput),
    realm = sc.realms.find(r => r.id === s.playerRealm), home = realm?.original?.index;
  // Playable HD additions have no home sites in the Sierra catalog.
  const addedRealm = sc.id === 'anuire-template' && realm?.technicalPlayable &&
    !realm.original && sc.selection?.overrides?.[realm.id] === true;
  if (!addedRealm && !Number.isSafeInteger(home)) throw Error('A recovered native home-realm identity is required.');
  const a: Sites = { version: 1, policy: 'retail-season-discovery-v1', catalog: json(catalog), proof: json(proof),
    enabledSeason: s.turn, homeRealm: s.playerRealm,
    available: catalog.sites.map(site => site.realmIndex === home ? -1 : 0),
    counts: Array.from({ length: 26 }, () => 0), boundaries: [] };
  p.adventures = a;
  delete p.adventuresDisabled;
  // New campaigns match native date0. Existing saves opt in now, without invented past discoveries.
  selectSite(s, a, s.turn - 1, reference, true);
}
export function advanceAdventureSites15(s: State, reference: string) {
  const a = s.courtActions15?.state.adventures;
  if (!a || s.courtActions15?.state.adventuresDisabled) return;
  selectSite(s, a, s.turn - 1, reference, false);
}
export function adventureSiteProblem15(s: State, siteId: string, scene: string): string | undefined {
  if (siteId === seaward.siteId && scene === seaward.scene)
    return s.scenarioId === 'anuire-template' && s.seawardInvitation15 === 'seaward-letter-first-action-v1'
      ? undefined : 'This campaign has no sea passage to Seaward.';
  const a = s.courtActions15?.state.adventures;
  if (!a) return 'Turn on Adventures in Options first.';
  const c = validateAdventureAdmission(a.catalog), site = c.sites.find(site => site.id === siteId);
  if (!site || site.scene !== scene) return 'The site and recovered scene do not match.';
  if (a.available[site.index] !== 1) return a.available[site.index] === -1
    ? 'The original schedule excludes sites in your home realm.' : 'This site has not been discovered in this campaign.';
  if (!(siteId === 'original-adventure-13' && scene === 'doom_mw') &&
      !(siteId === 'original-adventure-05' && scene === 'nowel_kw') && bySite(siteId)?.scene !== scene) return 'This discovered site has no qualified playable entrance yet.';
  // Six CD entries identify an exact scene but the fort projection is
  // missing or disagrees. Never infer a province or override home exclusion.
  const entrance = bySite(siteId);
  if (entrance && 'sceneRealm' in entrance && entrance.sceneRealm === site.realmIndex) return undefined;
  if (site.locationCandidates.length !== 1 || site.locationCandidates[0]?.realmIndex !== site.realmIndex)
    return 'The source location is not qualified.';
  return undefined;
}
