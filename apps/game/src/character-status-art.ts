import { decodeFlc } from '../../../packages/import-tools/flc';
import { decodeIndexedBitmap } from '../../../packages/import-tools/resources';
import { spriteMarker } from '../../../packages/import-tools/sprite-pixels';

export type StatusAction = 'stand' | 'attack1' | 'attack2' | 'defend' | 'bow';
export const STATUS_ACTIONS: StatusAction[] = ['attack1', 'attack2', 'defend', 'bow', 'stand'];
/** A delivered RAF timestamp may precede an effect's start after an expensive map frame. */
export function statusFrameAt(elapsed: number, frameMs: number, frameCount: number, loop: boolean) {
  const tick = Math.floor(Math.max(0, elapsed) / Math.max(20, frameMs || 71));
  return {
    index: loop ? tick % frameCount : Math.min(tick, frameCount - 1),
    finished: !loop && tick >= frameCount,
  };
}
export interface StatusArtManifest {
  version: 1;
  fonts: { id: string; selector: number; file: string }[];
  palette: { id: string; file: string }[];
  characters: {
    id: string;
    index: number;
    avatarId: number;
    nativeType: number;
    sequences: Record<StatusAction, string | null>;
  }[];
  resources: Record<
    string,
    { file: string; width: number; height: number; frames: number; frameMs: number; sha256: string }
  >;
}
export function statusAssetUrl(file: string) {
  if (!/^(?:fonts|palettes|animations)\/[A-Za-z0-9_.-]+$/.test(file) || file.includes('..'))
    throw Error('Invalid Character Status resource path');
  return '/original/character-status/' + file;
}
async function bytes(file: string) {
  const response = await fetch(statusAssetUrl(file));
  if (!response.ok) throw Error('Character Status resource unavailable: ' + file);
  return new Uint8Array(await response.arrayBuffer());
}
export interface StatusFont {
  height: number;
  glyphs: Map<number, { width: number; pixels: { x: number; y: number; ink: number }[] }>;
}
/** The original first-column boundary strip gives variable glyph advances, starting at ASCII 32. */
export function decodeStatusFont(data: Uint8Array): StatusFont {
  const bitmap = decodeIndexedBitmap(data);
  const marks = Array.from({ length: bitmap.height }, (_, y) => y).filter(
    (y) => bitmap.pixels[y * bitmap.width],
  );
  const glyphs: StatusFont['glyphs'] = new Map();
  marks.slice(0, -1).forEach((start, i) => {
    const width = marks[i + 1]! - start;
    const pixels = [];
    for (let x = 0; x < width; x++)
      for (let y = 0; y < bitmap.width - 1; y++) {
        const ink = bitmap.pixels[(start + x) * bitmap.width + y + 1]!;
        if (ink) pixels.push({ x, y, ink });
      }
    glyphs.set(i + 32, { width, pixels });
  });
  return { height: bitmap.width - 1, glyphs };
}
export interface StatusArt {
  manifest: StatusArtManifest;
  fonts: Map<number, StatusFont>;
  palette: Uint8Array;
  antialias: Uint8Array;
  shading: Uint8Array;
}
let art: Promise<StatusArt> | undefined;
export function loadStatusArt() {
  art ??= fetch('/original/character-status/manifest.json')
    .then(async (r) => {
      if (!r.ok)
        throw Error('Character Status artwork is unavailable. Prepare the recovered assets.');
      const manifest = (await r.json()) as StatusArtManifest;
      if (manifest.version !== 1 || !manifest.characters?.length || !manifest.resources)
        throw Error('Invalid Character Status asset manifest');
      const [fonts, palettes] = await Promise.all([
        Promise.all(
          manifest.fonts.map(
            async (f) => [f.selector, decodeStatusFont(await bytes(f.file))] as const,
          ),
        ),
        Promise.all(manifest.palette.map(async (p) => [p.id, await bytes(p.file)] as const)),
      ]);
      const tables = new Map(palettes);
      const palette = tables.get('GRAPHICS/DEFAULT.COL')!.slice(8);
      const antialias = tables.get('GRAPHICS/DEFAULT.ANT')!;
      const shading = tables.get('GRAPHICS/DEFAULT.SHD')!;
      if (palette.length !== 768 || antialias.length !== 65536 || shading.length !== 320256)
        throw Error('Invalid Status palette tables');
      return { manifest, fonts: new Map(fonts), palette, antialias, shading };
    })
    .catch((e: unknown) => {
      art = undefined;
      throw e;
    });
  return art;
}

export type StatusAnimation = ReturnType<typeof decodeFlc>;
const cache = new Map<string, StatusAnimation>();
const pending = new Map<string, Promise<StatusAnimation>>();
const animationBytes = (a: StatusAnimation) =>
  a.frames.reduce((n, f) => n + f.pixels.byteLength + f.palette.byteLength, 0);
export function statusAnimationCache() {
  return {
    entries: cache.size,
    bytes: [...cache.values()].reduce((n, a) => n + animationBytes(a), 0),
    pending: pending.size,
  };
}
export async function loadStatusAnimation(id: string, art: StatusArt) {
  const cached = cache.get(id);
  if (cached) {
    cache.delete(id);
    cache.set(id, cached);
    return cached;
  }
  if (pending.has(id)) return pending.get(id)!;
  const resource = art.manifest.resources[id];
  if (!resource) throw Error('Unknown Status animation');
  const request = bytes(resource.file)
    .then((data) => {
      const result = decodeFlc(data, art.palette, true);
      if (
        result.width !== resource.width ||
        result.height !== resource.height ||
        result.frameCount !== resource.frames
      )
        throw Error('Status animation does not match its catalog');
      const size = animationBytes(result);
      if (size <= 24 * 1024 * 1024) {
        cache.set(id, result);
        while (cache.size > 8 || statusAnimationCache().bytes > 24 * 1024 * 1024)
          cache.delete(cache.keys().next().value!);
      }
      return result;
    })
    .finally(() => pending.delete(id));
  pending.set(id, request);
  return request;
}

/** Original detect_scale plus the negative-height bitmap transpose. All coordinates remain native. */
export function statusFrameLayout(
  animation: Pick<StatusAnimation, 'width' | 'height' | 'frames'>,
  campaignIndex: number,
) {
  const { marker, scale } = spriteMarker(animation.width, animation.height, animation.frames[0]!.pixels);
  const argument = campaignIndex === 33 ? Math.floor(512 / 3) : 128;
  const factor = ((scale / 5) * argument) / 256;
  const width = Math.floor(animation.height / factor),
    height = Math.floor(animation.width / factor);
  const center = Math.floor((marker ?? 0) / factor);
  return { marker, width, height, center, factor, x: 92 - center, y: 312 - height };
}
export function remappedIndex(index: number, realm: number | null, shading: Uint8Array) {
  const offset = realm === null ? -1 : (67 + 32 * realm) * 256;
  return offset >= 0 && offset + 256 <= shading.length ? shading[offset + index]! : index;
}
/** Pure pixel conversion, shared by runtime rendering and orientation/remap tests. */
export function statusFramePixels(
  animation: StatusAnimation,
  frame: number,
  campaignIndex: number,
  realm: number | null,
  shading: Uint8Array,
) {
  const source = animation.frames[frame]!;
  const layout = statusFrameLayout(animation, campaignIndex);
  const width = animation.height,
    height = animation.width;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let x = 0; x < width; x++)
    for (let y = 0; y < height; y++) {
      let index = source.pixels[x * height + y]!;
      // Marker belongs to scaling metadata, not to the character's silhouette.
      if (y === 0 && x === layout.marker && index >= 247)
        index = source.pixels[Math.min(x + 1, width - 1) * height]!;
      if (!index) continue;
      index = remappedIndex(index, realm, shading);
      const at = (y * width + x) * 4;
      rgba[at] = source.palette[index * 3]!;
      rgba[at + 1] = source.palette[index * 3 + 1]!;
      rgba[at + 2] = source.palette[index * 3 + 2]!;
      rgba[at + 3] = 255;
    }
  return { rgba, width, height, layout };
}

export function statusTextWidth(art: StatusArt, text: string, selector = 2) {
  const font = art.fonts.get(selector)!;
  return [...text.replaceAll('—', '-')].reduce(
    (n, c) => n + (font.glyphs.get(c.codePointAt(0)!)?.width ?? font.glyphs.get(63)!.width) + 1,
    0,
  );
}
/** Plain Sierra text painted into indexed UI pixels, using the original ANT table. */
export function paintSierraIndexedText(
  art: StatusArt,
  pixels: Uint8Array,
  width: number,
  height: number,
  text: string,
  selector: number,
  x: number,
  y: number,
  color = 1,
) {
  const font = art.fonts.get(selector)!;
  for (const char of text) {
    const glyph = font.glyphs.get(char.codePointAt(0)!) ?? font.glyphs.get(63)!;
    for (const pixel of glyph.pixels) {
      const px = x + pixel.x,
        py = y + pixel.y;
      if (px >= 0 && px < width && py >= 0 && py < height) {
        const at = py * width + px;
        pixels[at] = pixel.ink === 31 ? color : art.antialias[color * 256 + pixels[at]!]!;
      }
    }
    x += glyph.width + 1;
  }
}
export function statusTextCanvas(
  art: StatusArt,
  text: string,
  selector: number,
  color: number,
  native = false,
) {
  const font = art.fonts.get(selector)!;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, statusTextWidth(art, text, selector));
  canvas.height = font.height;
  const ctx = canvas.getContext('2d')!;
  const data = ctx.createImageData(canvas.width, canvas.height);
  let x = 0;
  for (const char of text.replaceAll('—', '-')) {
    const glyph = font.glyphs.get(char.codePointAt(0)!) ?? font.glyphs.get(63)!;
    for (const pixel of glyph.pixels) {
      const ink = native ? pixel.ink : color;
      const at = (pixel.y * canvas.width + x + pixel.x) * 4;
      data.data[at] = art.palette[ink * 3]!;
      data.data[at + 1] = art.palette[ink * 3 + 1]!;
      data.data[at + 2] = art.palette[ink * 3 + 2]!;
      data.data[at + 3] = native || pixel.ink === 31 ? 255 : 135;
    }
    x += glyph.width + 1;
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}
