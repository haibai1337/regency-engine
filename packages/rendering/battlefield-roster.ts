import * as THREE from 'three';
import { battleProbe } from './battlefield-profile';
import type { BattleImageCache } from './battlefield-cache';
import hashes from '../import-tools/battlefield-roster-hashes.json';
import type {
  RosterManifest,
  RosterProfile,
  RosterClip,
} from '../import-tools/battlefield-roster-types';
import {
  battlefieldRealms,
  battlefieldHasCloth,
  battlefieldNeedsMarker,
  battlefieldMask,
  makeBattlefieldLivery,
} from '../import-tools/battlefield-livery';
import { spriteView } from '../import-tools/sprite-pixels';
import { rosterBillboardBatch, type SceneFigure } from './scene-presentation';
import type { SceneImage } from './battlefield-art';
import { characterManifest, type CharacterPack } from '../import-tools/character-animation-types';
import { characterFamily, characterPose, originalCharacterFrames,
  type CharacterAction } from './character-animation';

export type RosterOptions = {
  icon: number;
  action: string;
  direction: 'camera' | number;
  material: 'original' | 'candidate' | 'cards';
  realm: number;
  opponent: number;
  layout: 'single' | 'pair' | 'formation' | 'mixed' | 'stress';
};
export const defaultRoster: RosterOptions = {
  icon: 3,
  action: 'A',
  direction: 6,
  material: 'original',
  realm: 3,
  opponent: 20,
  layout: 'single',
};
export const rosterMaterialName = {
  original: 'Original',
  candidate: 'Previous HD',
  cards: 'BattleCard HD',
} as const;

type FileRef = { file: string; bytes: number; sha256: string };
type Candidate = RosterClip & {
  icon?: number;
  profile?: string;
  mask?: FileRef;
  method: 'restored' | 'painted';
  pivots?: number[];
  baselines?: number[];
};
type ArtManifest = { version: 1; clips: Record<string, Candidate> };
type Library = Awaited<ReturnType<typeof loadRosterLibrary>>;
const sources = '/original/battlefield/roster/',
  candidates = import.meta.env.MODE === 'engine' ? '' : '/original/enhanced/battlefield/roster/',
  cards = '/original/enhanced/battlefield/roster-cards/v1/';
const atlasLimit = 4096;

import {verified} from './character-animation';

async function manifest(base: string, sha256: string, signal: AbortSignal) {
  const data = await verified(base, { file: 'manifest.json', sha256 }, signal);
  const result = JSON.parse(new TextDecoder().decode(data));
  if (result.version !== 1 || !result.clips || Object.keys(result.clips).length > 1200)
    throw Error('Unsupported battlefield roster');
  return result;
}

export async function loadRosterLibrary(signal: AbortSignal, cache?: BattleImageCache) {
  const source: RosterManifest = await manifest(sources, hashes.original, signal);
  if (source.profiles.length !== 29 || new Set(source.profiles.map((p) => p.icon)).size !== 29)
    throw Error('Incomplete unit roster');
  const [palette, shading] = await Promise.all([
    verified(sources, source.palette, signal),
    verified(sources, source.shading, signal),
  ]);
  const colors = new Map(
    battlefieldRealms.map(
      (r) => [r.index, makeBattlefieldLivery(palette, shading, r.index)] as const,
    ),
  );
  const realms = battlefieldRealms.map((r) => ({
    id: r.index,
    name: r.name,
    cloth: colors.get(r.index)!.cloth,
    trim: colors.get(r.index)!.trim,
  }));
  return { source, colors, realms, palette: palette.slice(8), cache };
}

// Two profiles can share a Sierra member, including all of its source frames.
// Each BattleCard painting is specific to the unit even in that case.
function matchesCardProfile(entry: Partial<Candidate> | undefined, profile: RosterProfile, code: string) {
  return entry?.method === 'painted' && entry.icon === profile.icon && entry.profile === profile.id &&
    entry.action === code[0] && entry.view === code[1] && entry.id === profile.clips[code];
}

// The original markers define display units. Upsampling must not change frame duration,
// actor identity, baseline, source facing or the sequence used for a hit.
export function checkRosterClip(
  clip: RosterClip,
  original: RosterClip,
  maxTexture: number,
  cardProfile?: RosterProfile,
) {
  const { frameW, frameH, width, height, columns, padding, frames, frameMs } = clip;
  const { pivots, baselines } = clip as Partial<Candidate>;
  if (cardProfile && !matchesCardProfile(clip, cardProfile, clip.action + clip.view))
    throw Error('BattleCard profile mismatch: ' + cardProfile.id);
  const invalid = (values: number[] | undefined, max: number) =>
    values !== undefined && (!Array.isArray(values) || values.length !== frames ||
      values.some(v => !Number.isFinite(v) || v < 0 || v > max));
  if (
    ![frameW, frameH, width, height, columns, padding, frames, frameMs].every(Number.isInteger) ||
    Math.min(frameW, frameH, columns, frames, frameMs) < 1 ||
    frames > 64 ||
    padding < 2 ||
    width > Math.min(atlasLimit, maxTexture) ||
    height > Math.min(atlasLimit, maxTexture) ||
    width !== columns * (frameW + padding * 2) ||
    height !== Math.ceil(frames / columns) * (frameH + padding * 2) ||
    !(clip.scale > 0 && clip.scale <= 256) ||
    !Number.isFinite(clip.pivot) ||
    !Number.isFinite(clip.baseline) ||
    clip.pivot < 0 ||
    clip.pivot > frameW ||
    clip.baseline < 0 ||
    clip.baseline > frameH ||
    invalid(pivots, frameW) ||
    invalid(baselines, frameH) ||
    clip.id !== original.id ||
    clip.action !== original.action ||
    clip.view !== original.view ||
    frames !== original.frames ||
    frameMs !== original.frameMs
  )
    throw Error('Roster atlas, sequence identity or registration mismatch: ' + original.id);
}

async function png(base: string, entry: FileRef, clip: RosterClip, signal: AbortSignal, cache?: BattleImageCache) {
  signal.throwIfAborted();
  const bytes = cache?.read(entry.sha256, entry.bytes) ?? await verified(base, entry, signal);
  const head = new DataView(bytes.buffer);
  if (
    bytes.length < 24 ||
    head.getUint32(0) !== 0x89504e47 ||
    head.getUint32(16) !== clip.width ||
    head.getUint32(20) !== clip.height
  )
    throw Error('Invalid roster PNG: ' + entry.file);
  const start = performance.now();
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  try {
    signal.throwIfAborted();
    if (bitmap.width !== clip.width || bitmap.height !== clip.height)
      throw Error('Invalid roster dimensions');
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.drawImage(bitmap, 0, 0);
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    canvas.width = canvas.height = 0;
    cache?.remember(entry.sha256, bytes);
    return new Uint8Array(data.buffer);
  } finally {
    bitmap.close();
    battleProbe()?.span('png', start);
  }
}

function split(clip: RosterClip, sheet: Uint8Array) {
  const { frameW, frameH, padding, columns, scale } = clip,
    hd = clip as Partial<Candidate>;
  return Array.from({ length: clip.frames }, (_, i): SceneImage => {
    const x = (i % columns) * (frameW + 2 * padding) + padding,
      y = Math.floor(i / columns) * (frameH + 2 * padding) + padding;
    const rgba = new Uint8Array(frameW * frameH * 4);
    for (let row = 0; row < frameH; row++) {
      const start = ((y + row) * clip.width + x) * 4;
      rgba.set(sheet.subarray(start, start + frameW * 4), row * frameW * 4);
    }
    const pivot = hd.pivots?.[i] ?? clip.pivot,
      baseline = hd.baselines?.[i] ?? clip.baseline;
    let alpha = 3;
    while (alpha < rgba.length && rgba[alpha]! < 128) alpha += 4;
    if (!Number.isFinite(pivot) || !Number.isFinite(baseline) || alpha >= rgba.length)
      throw Error('Invalid or empty roster frame: ' + clip.id + ' #' + (i + 1));
    return { width: frameW, height: frameH, scale, pivot, baseline, rgba };
  });
}

type Request = {
  icon: number;
  realm: number;
  action: string;
  capacity: number;
  direction: 'camera' | number;
};
type Batch = ReturnType<typeof rosterBillboardBatch>;
type Animation = { batch: Batch; clip: RosterClip; method: 'restored' | 'painted' | 'original' };
type FixtureFigure = SceneFigure & {
  realm: number;
  icon: number;
  action: string;
  direction: 'camera' | number;
};
// Creatures without owner pixels can share the same atlas across the two sides.
// Keep the strategic icon even when two military types use the same archive member.
const key = (icon: number, realm: number, id: string) =>
  icon + '/' + (battlefieldHasCloth(icon) ? realm : 0) + '/' + id;

// Applied after registration, to the entire local coordinate system including
// the pivot and any airborne gap. Never change troop records or packed cells.
export function creatureScale(icon: number) {
  return ({ 25: 1.6, 27: 1.4, 28: 1.25, 29: 2.5 } as Record<number, number>)[icon] ?? 1;
}

export function rosterPitch(icon: number) {
  if (icon === 27 || icon === 28) return 124;
  if (icon === 29) return 550;
  if (icon === 25) return 220;
  return [8, 9, 14, 17, 22].includes(icon) ? 105 : 80;
}

export function rosterStagger(icon: number, slot: number) {
  return icon === 27 || icon === 28 ? (slot % 2 ? 56 : -56) : 0;
}

export function rosterFootprint(icon: number, columns: number, rows: number) {
  const radius = icon === 29 ? 238 : icon === 25 ? 102 : icon === 27 || icon === 28 ? 70 : 55;
  return {
    width: radius + (columns - 1) * rosterPitch(icon) / 2 + (columns === 6 ? 34 : 0),
    depth: (rows - 1) * 50 + (icon === 29 ? 119 : icon === 25 ? 80 : 60) +
      (columns > 1 ? rosterStagger(icon, 1) : 0),
  };
}

export function rosterDirection(
  profile: RosterProfile,
  action: string,
  bearing: number,
  facing: number,
) {
  const view = spriteView(bearing, facing);
  if (!profile.clips[action + '3'] && profile.clips[action + '0'])
    return { code: '0', mirror: false };
  return view;
}

// Inspection only. Every staggered slot shares the source period. Advance by
// at most one period per draw, carrying the rest until the display catches up.
// Combat poses are always resolved from the simulation's own timeline.
export function advanceRosterPlayback(elapsedMs: number, lagMs: number, dt: number, frameMs: number) {
  const pending = lagMs + dt;
  const step = Math.min(pending, frameMs);
  return { elapsedMs: elapsedMs + step, lagMs: pending - step };
}

export function rosterFrame(
  clip: Pick<RosterClip, 'frames' | 'frameMs' | 'action'>,
  elapsed: number,
  dead?: Pick<RosterClip, 'frames' | 'frameMs'>,
) {
  const frame = Math.max(0, Math.floor(elapsed / clip.frameMs));
  const settled = clip.action === 'X' && !!dead && frame >= clip.frames;
  // The first march pose is an entry stance. The mounted pairs are authored
  // as a single figure. Loop their full stride together, without a rest beat.
  const stride = clip.action === 'M' && frame > 0 && clip.frames > 1;
  const local = settled
    ? Math.min(dead!.frames - 1, Math.floor((elapsed - clip.frameMs * clip.frames) / dead!.frameMs))
    : clip.action === 'X' || clip.action === 'Z'
      ? Math.min(clip.frames - 1, frame)
      : stride
        ? 1 + ((frame - 1) % (clip.frames - 1))
        : frame % clip.frames;
  return {
    local,
    settled,
    frame: settled ? clip.frames + local : local,
    frameCount: clip.frames + (dead?.frames ?? 0),
  };
}

type CombatAction = 'S' | 'M' | 'A' | 'X';
type Defense = { elapsed: number; facing: number };

/** Attack and defense play once, even when the combat window is longer
 * than the stored action. Rotation changes the view, never the pose time. */
export function combatRosterPose(
  profile: RosterProfile,
  clips: RosterManifest['clips'],
  action: CombatAction,
  elapsed: number,
  bearing: number,
  facing: number,
  defense?: Defense,
) {
  let pose: CombatAction | 'D' = action;
  if (defense && (action === 'A' || action === 'S')) {
    const defend = clips[profile.clips.D0!]!;
    if (defense.elapsed < defend.frames * defend.frameMs) {
      pose = 'D';
      facing = defense.facing;
      elapsed = defense.elapsed;
    }
  }
  if (pose === 'A') {
    const attack = clips[profile.clips.A0!]!;
    if (elapsed >= attack.frames * attack.frameMs) pose = 'S';
  }
  const { code, mirror } = rosterDirection(profile, pose, bearing, facing);
  const clip = clips[profile.clips[pose + code]!]!;
  const dead = pose === 'X' ? clips[profile.clips.Z0!] : undefined;
  const { local, settled } = rosterFrame(clip, elapsed, dead);
  return { id: settled ? dead!.id : clip.id, frame: local, mirror };
}

// A review formation is display geometry only. The mixed fixture faces two pairs
// of companies across a gap. The benchmark fills the last company only up to 450.
export function rosterFixture(
  profiles: RosterProfile[],
  options: RosterOptions,
  floor: (x: number, y: number) => number,
) {
  const { icon, layout, realm, opponent, direction } = options;
  const selected = profiles.find((p) => p.icon === icon)!;
  const capacity = selected.formation.rows * selected.formation.columns;
  const count =
    layout === 'stress'
      ? Math.ceil(450 / capacity)
      : layout === 'mixed'
        ? 4
        : layout === 'pair'
          ? 2
          : 1;
  const across = Math.ceil(Math.sqrt(count));
  const figures: FixtureFigure[] = [];
  const mixed = [icon, ...[1, 3, 9, 2].filter((i) => i !== icon)];
  const markers: {
    x: number;
    y: number;
    z: number;
    width: number;
    depth: number;
    realm: number;
  }[] = [];
  for (let group = 0; group < count; group++) {
    const profile = layout === 'mixed' ? profiles.find((p) => p.icon === mixed[group])! : selected;
    const action = profile.clips[options.action + '0'] ? options.action : 'S';
    const away =
      layout === 'mixed'
        ? group > 1
        : layout === 'pair'
          ? group === 1
          : layout === 'stress' && group >= count / 2;
    const reverse = away && layout !== 'pair';
    const single = layout === 'single' || layout === 'pair';
    const { rows, columns } = single ? { rows: 1, columns: 1 } : profile.formation;
    // Review spacing follows the historical 80×100 pitch. Give mounted and
    // broad creatures extra lateral space so adjacent sprites remain legible.
    const step = rosterPitch(profile.icon);
    const cx =
      layout === 'stress'
        ? ((group % across) - (across - 1) / 2) * (columns * step + 65)
        : layout === 'mixed'
          ? (group % 2 === 0 ? -1 : 1) * 300
          : layout === 'pair'
            ? (away ? 1 : -1) * Math.max(step * 0.6, [8, 17].includes(profile.icon) ? 106 : step > 80 ? 80 : 60)
            : 0;
    const cy =
      layout === 'stress'
        ? (Math.floor(group / across) - (Math.ceil(count / across) - 1) / 2) * (rows * 100 + 65)
        : layout === 'mixed'
          ? away
            ? 235
            : -235
          : 0;
    const owner = away ? opponent : realm;
    if (battlefieldNeedsMarker(profile.icon))
      markers.push({
        x: cx,
        y: floor(cx, cy) + 1.5,
        z: -cy,
        ...rosterFootprint(profile.icon, columns, rows),
        realm: owner,
      });
    for (let n = 0; n < rows * columns && figures.length < 450; n++) {
      const x = cx + ((n % columns) - (columns - 1) / 2) * step,
        y = cy + (Math.floor(n / columns) - (rows - 1) / 2) * 100 +
          (single ? 0 : rosterStagger(profile.icon, n));
      figures.push({
        id: 'roster/' + profile.icon + '/' + group + '/' + n,
        group: 'company-' + group,
        label: profile.title,
        source: 'Military ' + profile.nativeType + ' · icon ' + profile.icon,
        x,
        y,
        ground: floor(x, y),
        nativeType: profile.nativeType,
        facing: reverse ? Math.PI : 0,
        phase: single || action === 'X' || action === 'Z' ? 0 : (group * 97 + n * 31) % 1200,
        kind: profile.icon,
        icon: profile.icon,
        realm: owner,
        action,
        direction: direction === 'camera' ? direction : (direction + (reverse ? 4 : 0)) % 8,
      });
    }
  }
  return { figures, markers, groups: count };
}

export function fixtureRequests(figures: FixtureFigure[]): Request[] {
  const requests = new Map<string, Request>();
  for (const f of figures) {
    for (const action of f.action === 'X' ? ['X', 'Z'] : [f.action]) {
      const id = key(f.icon, f.realm, action + f.direction);
      const entry = requests.get(id) ?? {
        icon: f.icon,
        realm: f.realm,
        action,
        direction: f.direction,
        capacity: 0,
      };
      entry.capacity++;
      requests.set(id, entry);
    }
  }
  return [...requests.values()];
}

async function nativeFrames(clip: RosterClip, lib: Library, icon: number, signal: AbortSignal) {
  const [pixels, indices] = await Promise.all([
    png(sources, clip, clip, signal),
    verified(sources, clip.indices, signal),
  ]);
  if (indices.length !== clip.frameW * clip.frameH * clip.frames)
    throw Error('Invalid original frame indices');
  const start = performance.now();
  const mask = battlefieldMask(indices, icon);
  const size = clip.frameW * clip.frameH;
  battleProbe()?.span('nativeColor', start);
  return (realm: number) => {
    const start = performance.now();
    const frames = split(clip, pixels), colors = lib.colors.get(realm);
    frames.forEach((f, i) => colors?.apply(f.rgba, mask.subarray(i * size, (i + 1) * size)));
    battleProbe()?.span('nativeColor', start);
    return frames;
  };
}

/** Clean up isolated weak color detections and pale specks inside broad
 * painted cloth. Never extend a material beyond its authored channel.
 * The padded sheet is a disposable decode, separate from the pinned PNG. */
export function refinePaintedMask(mask: Uint8Array, width: number) {
  const stride = 4 * width;
  if (!Number.isInteger(width) || width < 3 || mask.length % stride)
    throw Error('Invalid painted mask dimensions');
  const offsets = [-stride - 4, -stride, -stride + 4, -4, 4, stride - 4, stride, stride + 4];
  const edits: number[] = [];
  for (let i = stride; i < mask.length - stride; i += 4) {
    const cloth = mask[i]!, trim = mask[i + 1]!;
    if ((!cloth && !trim) || (cloth && trim) || cloth + trim >= 192) continue;
    if (i % stride === 0 || i % stride === stride - 4) continue;
    const channel = trim ? 1 : 0;
    let adjacent = 0, strong = 0, mixed = false;
    for (const delta of offsets) {
      const neighbor = i + delta;
      if (mask[neighbor + 1 - channel]) mixed = true;
      const weight = mask[neighbor + channel]!;
      if (weight) adjacent++;
      if (weight >= 192) strong++;
    }
    if (mixed) continue;
    if (adjacent === 0) edits.push(i + channel, 0);
    else if (strong >= 6) edits.push(i + channel, 192);
  }
  // Read every neighborhood before writing. Otherwise a single repair can
  // spread to the next pixel and shift the result between mirrored frames.
  for (let n = 0; n < edits.length; n += 2) mask[edits[n]!] = edits[n + 1]!;
}

/** Give linear filtering a neighboring edge color instead of transparent
 * black. Only hidden RGB is written, after livery, inside one cut frame. */
export function extendPaintedEdges(rgba: Uint8Array, width: number) {
  const stride = width * 4;
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i]) continue;
    let best = i;
    if (i >= stride && rgba[i - stride]! > rgba[best]!) best = i - stride;
    if (i + stride < rgba.length && rgba[i + stride]! > rgba[best]!) best = i + stride;
    const x = i % stride;
    if (x >= 4 && rgba[i - 4]! > rgba[best]!) best = i - 4;
    if (x < stride - 1 && rgba[i + 4]! > rgba[best]!) best = i + 4;
    if (best === i) continue;
    rgba[i - 3] = rgba[best - 3]!;
    rgba[i - 2] = rgba[best - 2]!;
    rgba[i - 1] = rgba[best - 1]!;
  }
}

async function candidateFrames(
  base: string,
  clip: Candidate,
  lib: Library,
  icon: number,
  signal: AbortSignal,
) {
  if (!['painted', 'restored'].includes(clip.method) || (battlefieldHasCloth(icon) && !clip.mask))
    throw Error('Candidate lacks qualified treatment or realm mask');
  const [pixels, mask] = await Promise.all([
    png(base, clip, clip, signal, lib.cache),
    clip.mask && png(base, clip.mask, clip, signal, lib.cache),
  ]);
  const start = performance.now();
  if (mask && battlefieldHasCloth(icon) && clip.method === 'painted') refinePaintedMask(mask, clip.width);
  battleProbe()?.span('hdColor', start);
  return (realm: number, last: boolean) => {
    const start = performance.now();
    // The last owner may consume this disposable decode. Never tint a shared source.
    const sheet = last ? pixels : pixels.slice();
    if (mask && battlefieldHasCloth(icon)) lib.colors.get(realm)?.applyCandidate(sheet, mask);
    const frames = split(clip, sheet);
    if (clip.method === 'painted')
      for (const frame of frames) extendPaintedEdges(frame.rgba, frame.width);
    battleProbe()?.span('hdColor', start);
    return frames;
  };
}

// A complete set replaces the previous display atomically. In combat, only the
// existing active encounter's icons are requested, with S/M/A/D/X/Z transitions.
export class RosterSprites {
  drawn = false;
  private officerArt = new Map<string, {
    family: CharacterPack['families'][string];
    batches: Map<string, Batch>;
  }>();
  readonly officers: { id: string; pose: string; frame: number; x: number; y: number; ground: number }[] = [];

  async prepareOfficers(people: { id: string; avatarId: number }[], maxTexture: number, signal: AbortSignal) {
    if (!people.length) return;
    const base = '/original/character-animation/';
    let pack: CharacterPack;
    const unavailable = (error: unknown) => {
      if (signal.aborted) return;
      if (!this.fallback.includes('Officer art unavailable'))
        this.fallback = [this.fallback, 'Officer art unavailable'].filter(Boolean).join(' · ');
      this.message += ' · ' + String(error);
    };
    try {
      const bytes = await verified(base, { file: 'manifest.json', sha256: characterManifest }, signal);
      pack = JSON.parse(new TextDecoder().decode(bytes));
    } catch (error) {
      unavailable(error);
      return;
    }
    // Missing art for one person must not hide another officer or lend them a different body.
    const groups = new Map<string, string[]>();
    for (const person of people) {
      try {
        const stem = characterFamily(pack, person);
        groups.set(stem, [...(groups.get(stem) ?? []), person.id]);
      } catch (error) {
        unavailable(error);
      }
    }
    for (const [stem, ids] of groups) {
      if (signal.aborted) return;
      try {
        const family = pack.families[stem]!;
        const data = await verified(base, family, signal);
        this.sourceBytes += data.length;
        const batches = new Map<string, Batch>();
        for (const [key, clip] of Object.entries(family.clips)) {
          if (!'SMADFXZ'.includes(key[0]!)) continue;
          const frames = originalCharacterFrames(family, key, data, this.library.palette);
          const batch = rosterBillboardBatch(frames, ids.length, Math.min(maxTexture, atlasLimit));
          this.decodedBytes += frames.reduce((n, f) => n + f.rgba.length, 0);
          batch.mesh.name = clip.id;
          batch.mesh.visible = false;
          batch.mesh.count = 0;
          batch.mesh.material.alphaTest = 0.35;
          this.batches.push(batch);
          batches.set(key, batch);
        }
        for (const id of ids) this.officerArt.set(id, { family, batches });
      } catch (error) {
        unavailable(error);
      }
    }
  }

  showOfficer(id: string, figure: SceneFigure, camera: THREE.Camera, action: CharacterAction, elapsed: number) {
    const art = this.officerArt.get(id);
    if (!art) return;
    const bearing = Math.atan2(camera.position.x - figure.x, -camera.position.z - figure.y);
    const { key, frame, mirror } = characterPose(art.family.clips, action, elapsed, bearing, figure.facing);
    const batch = art.batches.get(key)!;
    batch.set(batch.figures.length, frame, figure, camera, figure.ground, mirror);
    batch.figures.push(figure);
    const { x, y, ground } = figure;
    this.officers.push({ id, pose: key, frame, x, y, ground });
  }

  private animations = new Map<string, Animation>();
  private inspection?: ReturnType<RosterSprites['resolveInspection']>;
  private markers?: THREE.InstancedMesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  batches: Batch[] = [];
  loadMs = 0;
  sourceBytes = 0;
  decodedBytes = 0;
  enhanced = 0;
  original = 0;
  hasEnhanced = false;
  fallback = '';
  readonly cardViews = new Map<number, string[]>();
  message = '';
  private constructor(private library: Library) {}
  static async prepare(
    lib: Library,
    requests: Request[],
    material: RosterOptions['material'],
    maxTexture: number,
    signal: AbortSignal,
    progress?: (complete: number, total: number) => void,
    opening?: { actions: Set<string>; show: (sprites: RosterSprites) => Promise<void> },
  ) {
    const set = new RosterSprites(lib);
    const start = performance.now();
    let trial: ArtManifest | undefined;
    let clipError = '';
    const repaint = material === 'cards';
    const base = repaint ? cards : candidates;
    if (repaint || (material === 'candidate' && candidates)) {
      try {
        const pin = repaint ? (hashes as Record<string, string>).cards : hashes.candidate;
        if (!pin) throw Error('BattleCard artwork has no pinned revision');
        const pack = await manifest(base, pin, signal);
        if (repaint && (pack.revision !== 'cards-v1' || pack.status !== 'candidate' ||
            pack.sourceSha256 !== hashes.original || pack.matrixSha256 !== lib.source.matrix.sha256 ||
            pack.automaticAdoption !== false))
          throw Error('Unexpected BattleCard revision');
        if (repaint) {
          for (const profile of lib.source.profiles) {
            const codes = Object.keys(profile.clips).filter((code) =>
              matchesCardProfile(pack.clips[profile.icon + '-' + code], profile, code),
            );
            set.cardViews.set(profile.icon, codes.sort());
          }
        }
        trial = pack;
      } catch (error) {
        signal.throwIfAborted();
        clipError = String(error);
      }
    }
    // One fetch/decode per profile and view, with independent atlases per owner.
    type Job = { clip: RosterClip; icon: number; owners: Map<number, number> };
    const jobs = new Map<string, Job>();
    for (const { icon, realm, action, direction, capacity } of requests) {
      const profile = lib.source.profiles.find((p) => p.icon === icon)!;
      const views =
        direction === 'camera'
          ? ['0', '3', '5', '7', '9']
          : [rosterDirection(profile, action, (direction * Math.PI) / 4, 0).code];
      for (const view of views) {
        const id = profile.clips[action + view];
        if (!id) continue;
        const job = key(icon, 0, id);
        const clip = lib.source.clips[id]!;
        checkRosterClip(clip, clip, maxTexture);
        const owners = jobs.get(job)?.owners ?? new Map<number, number>();
        const owner = battlefieldHasCloth(icon) ? realm : 0;
        owners.set(owner, capacity + (owners.get(owner) ?? 0));
        jobs.set(job, { clip, icon, owners });
      }
    }
    const build = async ({ icon, owners, clip }: Job) => {
      const create = (frames: SceneImage[], method: Animation['method'], capacity: number) => {
        signal.throwIfAborted();
        const multiplier = creatureScale(icon);
        for (const frame of frames) frame.scale /= multiplier;
        const batch = rosterBillboardBatch(frames, capacity, Math.min(maxTexture, atlasLimit));
        if (battleProbe()) batch.mesh.onAfterRender = () => { set.drawn = true; };
        batch.mesh.name = clip.id;
        set.batches.push(batch);
        batch.mesh.visible = false;
        batch.mesh.count = 0;
        batch.mesh.material.alphaTest = 0.35;
        if (method !== 'original') batch.sheet.texture.magFilter = THREE.LinearFilter;
        set.decodedBytes += frames.reduce((n, f) => n + f.rgba.byteLength, 0);
        return { clip, batch, method };
      };
      const candidate = trial?.clips[icon + '-' + clip.action + clip.view];
      let paint: Awaited<ReturnType<typeof candidateFrames>> | undefined;
      if (candidate) {
        try {
          const profile = repaint ? lib.source.profiles.find((p) => p.icon === icon)! : undefined;
          checkRosterClip(candidate, clip, maxTexture, profile);
          paint = await candidateFrames(base, candidate, lib, icon, signal);
          set.sourceBytes += candidate.bytes + (candidate.mask?.bytes ?? 0);
        } catch (error) {
          signal.throwIfAborted();
          clipError ||= String(error);
        }
      } else if (trial) clipError ||= 'Missing view: ' + clip.id;
      let original: Awaited<ReturnType<typeof nativeFrames>> | undefined;
      let remaining = owners.size;
      for (const [realm, capacity] of owners) {
        const id = key(icon, realm, clip.id);
        if (paint && candidate) {
          try {
            set.animations.set(id, create(paint(realm, --remaining === 0), candidate.method, capacity));
            set.hasEnhanced = true;
            continue;
          } catch (error) {
            signal.throwIfAborted();
            clipError ||= String(error);
          }
        }
        if (!original) {
          original = await nativeFrames(clip, lib, icon, signal);
          set.sourceBytes += clip.bytes + clip.indices.bytes;
        }
        set.animations.set(id, create(original(realm), 'original', capacity));
      }
    };
    try {
      const tasks = [...jobs.values()];
      let completed = 0;
      const run = async (work: Job[]) => {
        let next = 0;
        const lane = async () => {
          try {
            while (next < work.length) {
              signal.throwIfAborted();
              await build(work[next++]!);
              progress?.(++completed, jobs.size);
            }
          } catch (error) {
            next = work.length;
            throw error;
          }
        };
        const results = await Promise.allSettled(Array.from({ length: 4 }, lane));
        for (const result of results) if (result.status === 'rejected') throw result.reason;
      };
      if (opening) {
        const visible = (job: Job) => opening.actions.has(job.icon + job.clip.action);
        await run(tasks.filter(visible));
        signal.throwIfAborted();
        await opening.show(set);
        await run(tasks.filter(job => !visible(job)));
      } else await run(tasks);
      signal.throwIfAborted();
      set.loadMs = performance.now() - start;
      const label = rosterMaterialName[material];
      if (material !== 'original' && (clipError || !set.hasEnhanced)) {
        const fallback = set.hasEnhanced
          ? 'Original fallback for some ' + label + ' views'
          : 'Original fallback · ' + label + ' unavailable';
        set.fallback = [fallback, set.fallback].filter(Boolean).join(' · ');
        set.message = fallback + (clipError ? '. ' + clipError : '') + set.message;
      } else set.message = (material === 'original' ? 'Original poses' : label) + ' · realm colors' + set.message;
      return set;
    } catch (error) {
      set.dispose();
      throw error;
    }
  }

  mount(scene: THREE.Scene, markers: ReturnType<typeof rosterFixture>['markers'] = []) {
    for (const b of this.batches) if (b.mesh.parent !== scene) scene.add(b.mesh);
    if (!markers.length) return;
    // Keep an owner ring separate from the gold selection feedback. Never paint fur or skin.
    const rings = (this.markers = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.965, 1, 56),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
      markers.length,
    ));
    markers.forEach((m, i) => {
      const o = new THREE.Object3D();
      o.rotation.x = -Math.PI / 2;
      o.position.set(m.x, m.y, m.z);
      o.scale.set(m.width, m.depth, 1);
      o.updateMatrix();
      rings.setMatrixAt(i, o.matrix);
      rings.setColorAt(i, new THREE.Color(this.library.colors.get(m.realm)!.cloth));
    });
    scene.add(rings);
  }
  begin() {
    this.drawn = false;
    this.officers.length = 0;
    this.enhanced = this.original = 0;
    for (const b of this.batches) b.figures.length = 0;
  }
  show(
    icon: number,
    realm: number,
    id: string,
    frame: number,
    figure: SceneFigure,
    camera: THREE.Camera,
    mirror: boolean,
  ) {
    const animation = this.animations.get(key(icon, realm, id));
    if (!animation || frame < 0 || frame >= animation.clip.frames) return;
    return this.submit(animation, frame, figure, camera, mirror);
  }
  private submit({ batch, method }: Animation, frame: number, figure: SceneFigure, camera: THREE.Camera, mirror: boolean) {
    batch.set(batch.figures.length, frame, figure, camera, figure.ground, mirror);
    batch.figures.push(figure);
    if (method === 'original') this.original++;
    else this.enhanced++;
    return method;
  }
  /** Resolve by the profile's clip table. Some military types use shared, chained
   * or unlinked art, so a native type or filename alone does not identify a pose. */
  showCombat(
    icon: number,
    realm: number,
    figure: SceneFigure,
    camera: THREE.Camera,
    action: CombatAction,
    elapsed: number,
    center: { x: number; y: number } = figure,
    defense?: Defense,
  ) {
    const profile = this.library.source.profiles.find((p) => p.icon === icon)!;
    // Sample one octant for the whole rank. At sector boundaries the flanks
    // should not switch from profile to front view at different times.
    const { id, frame, mirror } = combatRosterPose(
      profile,
      this.library.source.clips,
      action,
      elapsed,
      Math.atan2(camera.position.x - center.x, -camera.position.z - center.y),
      figure.facing,
      defense,
    );
    return this.show(icon, realm, id, frame, figure, camera, mirror);
  }
  // Review fixtures are fixed for the lifetime of a selection. Resolve the
  // profile, view and realm once per camera position, not per pose per soldier.
  private resolveInspection(figures: FixtureFigure[], camera: THREE.Camera) {
    const { x, z } = camera.position;
    const slots = figures.map((f) => {
      const p = this.library.source.profiles.find((p) => p.icon === f.icon)!;
      const { code, mirror } =
        f.direction === 'camera'
          ? rosterDirection(
              p,
              f.action,
              Math.atan2(camera.position.x - f.x, -camera.position.z - f.y),
              f.facing,
            )
          : rosterDirection(p, f.action, (f.direction * Math.PI) / 4, 0);
      const clip = this.library.source.clips[p.clips[f.action + code]!]!;
      const dead = f.action === 'X' ? this.library.source.clips[p.clips.Z0!] : undefined;
      const animation = this.animations.get(key(f.icon, f.realm, clip.id))!;
      const ending = dead && this.animations.get(key(f.icon, f.realm, dead.id));
      return { f, code, mirror, animation, ending };
    });
    return { figures, x, z, slots };
  }
  inspect(figures: FixtureFigure[], camera: THREE.Camera, ms: number) {
    const { x, z } = camera.position;
    if (this.inspection?.figures !== figures || this.inspection.x !== x || this.inspection.z !== z)
      this.inspection = this.resolveInspection(figures, camera);
    this.begin();
    let first;
    for (const { f, code, mirror, animation, ending } of this.inspection.slots) {
      const { clip } = animation;
      const { frame, frameCount, local, settled } = rosterFrame(clip, ms + f.phase, ending?.clip);
      const pose = settled ? ending! : animation;
      const method = this.submit(pose, local, f, camera, mirror);
      first ??= {
        source: pose.clip.id,
        view: code,
        mirror,
        method,
        frame,
        frameCount,
        frameMs: clip.frameMs,
      };
    }
    this.finish();
    return first!;
  }
  finish() {
    for (const b of this.batches) b.finish();
  }
  dispose() {
    this.inspection = undefined;
    if (this.markers) {
      this.markers.removeFromParent();
      this.markers.geometry.dispose();
      this.markers.material.dispose();
      this.markers.dispose();
      this.markers = undefined;
    }
    for (const b of this.batches) {
      b.mesh.removeFromParent();
      b.mesh.dispose();
      b.mesh.geometry.dispose();
      b.mesh.material.dispose();
      b.sheet.texture.dispose();
    }
    this.batches = [];
    this.animations.clear();
    this.officerArt.clear();
  }
}
