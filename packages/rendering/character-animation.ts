import type { CharacterPack } from '../import-tools/character-animation-types';
import { avatarRecordOwner } from '../world-data/mieres-models';
import { decodeFlc } from '../import-tools/flc.ts';
import { indexedRgba, spriteMarker, spriteView } from '../import-tools/sprite-pixels.ts';
import type { SceneImage } from './battlefield-art';

export type CharacterAction = 'S' | 'M' | 'W' | 'C' | 'A' | 'D' | 'F' | 'X' | 'Z' | 'G' | 'B' | 'L';
type Clip = { frames: number; frameMs: number };
type Family = CharacterPack['families'][string];

export function characterIdentity(pack: CharacterPack, person: { id: string; avatarId: number }) {
  const identity = pack.people[avatarRecordOwner(person.id, person.avatarId)];
  if (!identity || identity.avatarId !== person.avatarId) throw Error('Unmatched officer ' + person.id);
  return identity;
}

export function characterFamily(pack: CharacterPack, person: { id: string; avatarId: number }) {
  return characterIdentity(pack, person).family;
}

// Both scene hosts convert their world axes to a camera bearing before sampling.
// A march starts on the entry pose. A walk loops, a crouch holds, a fall settles.
export function characterPose<T extends Clip>(
  clips: Record<string, T>, action: CharacterAction, elapsed: number, bearing: number, facing: number,
): { key: string; frame: number; code: string; mirror: boolean } {
  const view = spriteView(bearing, facing);
  const directional = !!clips[action + '3'];
  const code = directional ? view.code : '0';
  const key = action + code;
  const clip = clips[key];
  if (!clip) throw Error('Missing character action ' + key);
  const n = Math.max(0, Math.floor(elapsed / clip.frameMs));
  const result = (frame: number) => ({ key, frame, code, mirror: directional && view.mirror });
  if (action === 'M' && n && clip.frames > 1) return result(1 + (n - 1) % (clip.frames - 1));
  if (action === 'S' || action === 'W') return result(n % clip.frames);
  if (n < clip.frames) return result(n);
  if (action === 'C' || action === 'Z' || action === 'L') return result(clip.frames - 1);
  const rest = action === 'X' ? 'Z' : 'S';
  return characterPose<T>(clips, rest, elapsed - clip.frames * clip.frameMs, bearing, facing);
}

export function originalCharacterFrames(
  family: Family, key: string, data: Uint8Array, palette: Uint8Array,
): SceneImage[] {
  const clip = family.clips[key]!;
  const bytes = data.subarray(clip.start, clip.start + clip.bytes);
  const flc = decodeFlc(bytes, palette, true);
  if (flc.frameCount !== clip.frames || flc.frameMs !== clip.frameMs ||
      flc.width !== clip.width || flc.height !== clip.height) throw Error('Changed FLC ' + clip.id);
  const { marker } = spriteMarker(flc.width, flc.height, flc.frames[0]!.pixels);
  return flc.frames.map(frame => ({
    ...indexedRgba(frame.pixels, flc.width, flc.height, frame.palette, true, true, marker),
    scale: clip.scale, pivot: clip.pivot, baseline: clip.baseline,
  }));
}

export async function verified(
  base: string,
  entry: {file:string;sha256:string; bytes?: number },
  signal: AbortSignal,
) {
  if (
    !/^[\w./-]+$/.test(entry.file) ||
    entry.file.startsWith('/') ||
    entry.file.includes('..') ||
    !/^[0-9a-f]{64}$/.test(entry.sha256) ||
    (entry.bytes ?? 0) > 16_000_000
  )
    throw Error('Unqualified roster resource');
  const response = await fetch(base + entry.file, { signal });
  if (!response.ok || Number(response.headers.get('content-length')) > 16_000_000)
    throw Error('Roster resource unavailable: ' + entry.file);
  const buffer = await response.arrayBuffer();
  if (
    buffer.byteLength > 16_000_000 ||
    (entry.bytes !== undefined && buffer.byteLength !== entry.bytes)
  )
    throw Error('Roster resource length mismatch: ' + entry.file);
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('');
  if (digest !== entry.sha256) throw Error('Roster hash mismatch: ' + entry.file);
  signal.throwIfAborted();
  return new Uint8Array(buffer);
}
