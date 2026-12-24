import { createHash } from 'node:crypto';
import { ADVENTURE_DISCOVERY_PROOF } from '../core/adventure-discovery.ts';
/** OriginalDisc prefix verification; no native code or disassembler runs in the importer. */
export function decodeAdventureDiscoveryProof(bytes: Uint8Array) {
  const p = ADVENTURE_DISCOVERY_PROOF, sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
  if (bytes.length !== p.bytes || sha(bytes) !== p.prefixSHA256 || p.ranges.some(r =>
    r.offset + r.bytes > bytes.length || sha(bytes.subarray(r.offset, r.offset + r.bytes)) !== r.sha256))
    throw Error('Changed/truncated retail Adventure discovery prefix.');
  return structuredClone(p);
}
