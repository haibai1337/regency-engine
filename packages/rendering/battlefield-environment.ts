import mappingSource from '../import-tools/battlefield-environments-hd.json?raw';
import hqSource from '../import-tools/battlefield-environment-hq.json?raw';
import treatment from './battlefield-plains.ts?raw';
import regionalSource from '../import-tools/battlefield-environments-hq.json?raw';
import regionalTreatment from './battlefield-ground.ts?raw';
import selections from '../import-tools/art-selections.json';
import type {
  BattlefieldPack,
  BattlefieldResource,
  BattlefieldSceneId,
} from '../import-tools/battlefield';
import type { BattlefieldArt, SceneImage } from './battlefield-art';
import { battleProbe } from './battlefield-profile';
import type { BattleImageCache } from './battlefield-cache';

const hq: HdSelection = JSON.parse(hqSource);
const expansion: typeof import('../import-tools/battlefield-environments-hd.json') =
  JSON.parse(mappingSource);
const regional: typeof import('../import-tools/battlefield-environments-hq.json') =
  JSON.parse(regionalSource);
const release = selections.battlefieldEnvironmentRework;
const extension = selections.battlefieldEnvironmentRegional;
export function environmentArtworkApproved(id: BattlefieldSceneId) {
  const decision = id === 'BATLP0' ? release : extension;
  return (
    decision.status === 'approved' &&
    decision.treatment === 'varied-hq' &&
    decision.automaticAdoption === false &&
    (id === 'BATLP0' ? release.scope === id : extension.scenes.includes(id))
  );
}

async function digest(bytes: ArrayBuffer) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
}

// Pin the entire approved material registration and the shader that was reviewed.
// Both the review and the campaign use this same approved presentation.
export async function verifyEnvironmentRelease(id: BattlefieldSceneId) {
  const matches = async (text: string, pin: string) =>
    (await digest(new TextEncoder().encode(text).buffer)) === pin;
  if (
    !environmentArtworkApproved(id) ||
    !(await matches(hqSource, release.contentSha256)) ||
    !(await matches(treatment, release.treatmentSha256))
  )
    return false;
  if (id === 'BATLP0') return true;
  // The regional manifest pins the shared image pack and the original scene
  // membership lists. No withdrawn v1 pixels are selected by these lists.
  return (
    (await matches(regionalSource, extension.contentSha256)) &&
    regional.reuseSha256 === release.contentSha256 &&
    (await matches(mappingSource, regional.sceneMappingSha256)) &&
    (await matches(regionalTreatment, extension.treatmentSha256))
  );
}
interface HdImage {
  id: string;
  file: string;
  bytes: number;
  sha256: string;
  width: number;
  height: number;
  scale: number;
  pivot: number;
  uvRepeat?: number[];
  source?: BattlefieldResource;
}
interface HdSelection {
  version: number;
  id: string;
  sceneId: string;
  status: string;
  automaticAdoption: boolean;
  sources: Record<string, string>;
  images: HdImage[];
}
export function environmentSelection(id: BattlefieldSceneId): HdSelection {
  if (id === 'BATLP0') return hq;
  const scene = expansion.scenes[id];
  if (!scene) throw Error('HD environment is unavailable.');
  const images = new Map<string, HdImage>(
    [...hq.images, ...regional.images].map((image) => [image.id, image]),
  );
  return {
    version: 1,
    id: regional.id + '-' + id,
    sceneId: id,
    status: regional.status,
    automaticAdoption: regional.automaticAdoption || hq.automaticAdoption,
    sources: scene.sources,
    images: scene.imageIds.map((name) => {
      const image = images.get(name);
      if (!image) throw Error('Missing selected HD material ' + name);
      return { ...image, id: name.startsWith('HD/PANORAMA/') ? 'HD/PANORAMA' : name };
    }),
  };
}

/** Bind HD interpretations to source identities; they never supply terrain or movement data. */
export function validateEnvironmentSource(original: BattlefieldPack) {
  const selected = environmentSelection(original.sceneId);
  if (original.sceneId !== selected.sceneId || selected.version !== 1 || selected.automaticAdoption)
    throw Error('Unsupported HD environment selection.');
  for (const [id, hash] of Object.entries(selected.sources))
    if (original.resources[id]?.sha256 !== hash)
      throw Error(`HD environment source mismatch: ${id}`);
  const environment = original.environments?.[original.sceneId];
  const required = environment
    ? new Set([
        ...environment.resources.filter(
          (id) =>
            (id.startsWith('TEXTURES/') && !/SKY|BACK/.test(id)) || id.startsWith('THINGPCX/'),
        ),
        'HD/PANORAMA',
      ])
    : new Set(hq.images.map((im) => im.id));
  if (
    selected.images.length !== required.size ||
    new Set(selected.images.map((im) => im.id)).size !== required.size ||
    selected.images.some((im) => !required.has(im.id))
  )
    throw Error('HD environment coverage mismatch.');
  for (const im of selected.images) {
    if (
      !/^battlefield\/environments?-hq-v2\/images\/[\w.]+\.png$/.test(im.file) ||
      im.bytes > 8_000_000 ||
      im.width > 4096 ||
      im.height > 2048
    )
      throw Error('Unsafe HD environment image.');
    if (
      im.uvRepeat &&
      (!/^TEXTURES\/(?:F_(?:PLN|FRS|MTN|SWP|RVR|WATR)|X_(?:ROK|STN))/.test(im.id) ||
        im.uvRepeat.length !== 2 ||
        im.uvRepeat.some((n) => !Number.isFinite(n) || n < 0.01 || n > 1))
    )
      throw Error('Unsafe HD material sampling.');
    if (im.source) {
      const current = original.resources[im.id];
      for (const key of [
        'sha256',
        'source',
        'offset',
        'packedSize',
        'bytes',
        'width',
        'height',
        'resourceFlags',
      ] as const)
        if (!current || current[key] !== im.source[key])
          throw Error(`HD environment identity mismatch: ${im.id}`);
    } else if (im.id !== 'HD/PANORAMA') throw Error('Unbound environment image.');
  }
  return selected;
}

export async function loadVariedEnvironment(signal: AbortSignal, art: BattlefieldArt, cache?: BattleImageCache) {
  const selected = validateEnvironmentSource(art.pack);
  if (!(await verifyEnvironmentRelease(art.pack.sceneId)))
    throw Error('The approved battlefield artwork has changed.');
  const images = new Map<string, SceneImage>();
  const start = performance.now();
  let sourceBytes = 0,
    decodedBytes = 0;
  const load = async (im: HdImage) => {
    signal.throwIfAborted();
    let bytes = cache?.read(im.sha256, im.bytes);
    if (!bytes) {
      const r = await fetch('/original/enhanced/' + im.file, { signal });
      if (!r.ok) throw Error(`Missing HD environment image: ${im.id}`);
      bytes = new Uint8Array(await r.arrayBuffer());
      if (bytes.byteLength !== im.bytes || await digest(bytes.buffer) !== im.sha256)
        throw Error(`HD environment image hash mismatch: ${im.id}`);
    }
    signal.throwIfAborted();
    const pngStart = performance.now();
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    try {
      signal.throwIfAborted();
      if (bitmap.width !== im.width || bitmap.height !== im.height)
        throw Error('HD environment dimensions mismatch.');
      const c = document.createElement('canvas');
      c.width = im.width;
      c.height = im.height;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(bitmap, 0, 0);
      const rgba = new Uint8Array(ctx.getImageData(0, 0, im.width, im.height).data.buffer);
      c.width = c.height = 0;
      const original = art.images.get(im.id);
      if (
        original &&
        (im.width / im.scale !== original.width / original.scale ||
          im.height / im.scale !== original.height / original.scale ||
          im.pivot / im.scale !== original.pivot / original.scale)
      )
        throw Error(`HD environment registration mismatch: ${im.id}`);
      sourceBytes += bytes.byteLength;
      cache?.remember(im.sha256, bytes);
      decodedBytes += rgba.byteLength;
      images.set(im.id, {
        width: im.width,
        height: im.height,
        scale: im.scale,
        pivot: im.pivot,
        rgba,
        uvRepeat: im.uvRepeat,
      });
    } finally {
      bitmap.close();
      battleProbe()?.span('hqPng', pngStart);
    }
  };
  // Two independent lanes hide small-file latency without decoding a whole biome at once.
  let next = 0;
  const lane = async () => {
    while (next < selected.images.length) await load(selected.images[next++]!);
  };
  try {
    await Promise.all(cache ? [lane(), lane()] : [lane()]);
  } catch (error) {
    next = selected.images.length;
    throw error;
  }
  return { images, sourceBytes, decodedBytes, loadMs: performance.now() - start };
}
