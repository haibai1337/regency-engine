/** Independently transcribed scalar CD facts, qualified by the bounded static audit. */
import { z } from 'zod';
import { overlayFingerprint, sameJSONForm } from './overlay-fingerprint.ts';
import { freezeData } from './immutable-data.ts';
const ranges = [
  { name: 'selection', va: 0x4ab8a0, offset: 638112, bytes: 382, sha256: '3a64465a53a1980882b34cd3112abd7ef2d9197db03617be4dadd26274e32166' },
  { name: 'seasonBoundary', va: 0x4bc5c8, offset: 707016, bytes: 141, sha256: 'b19e02198423821b14bb1465d1431bcf6369f9cd63b5ad7494974f055c78314d' },
  { name: 'initialSelection', va: 0x4aa302, offset: 632578, bytes: 40, sha256: '36cd69a4ada4847dd61e37c3b78ee3036695c5e07847073f3bdfa7a3d69d2afe' },
  { name: 'homeRealmExclusion', va: 0x4a9f68, offset: 631656, bytes: 46, sha256: '702fc94dc3f29039285f07c933e67ffa9e394ddfb80e07fe5a6031bce7c3dd5a' },
  { name: 'selectableMenu', va: 0x4644e8, offset: 346344, bytes: 38, sha256: '62257846c7e2fcdd7450a3d6546e9d12efae7fc349f36666eb91a281d3748238' },
  { name: 'nativeRandom', va: 0x53e3f2, offset: 1239026, bytes: 35, sha256: '928fae3c05db54c8faad3c07597cced0b6204819bf37559e410a472309064d06' },
];
const facts = { version: 1 as const, source: 'WINBR.EXE[0:1600000]', bytes: 1_600_000,
  prefixSHA256: 'c32c69b5f367b4284846d61b8b4b518983f5a7f19c33695f6e08d933d71916d1', ranges,
  initialDate: 0, seasonalAfterDate: 1, chance: 25, outOf: 100,
  difficultyDivisors: { easy: 10, medium: 5, hard: 2 },
  sites: 26, pool: 0, selectable: 1, disallowed: -1, leastUsed: true, excludeHomeRealm: true };
export const ADVENTURE_DISCOVERY_PROOF = freezeData({ ...facts, fingerprint: overlayFingerprint(facts) });
export function validateDiscoveryProof(input: unknown) {
  const value = z.json().parse(input);
  if (!sameJSONForm(value, ADVENTURE_DISCOVERY_PROOF)) throw Error('Unqualified retail Adventure discovery evidence.');
  return ADVENTURE_DISCOVERY_PROOF;
}
