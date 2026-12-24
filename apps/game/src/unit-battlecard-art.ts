import { decodeIndexedBitmap } from '../../../packages/import-tools/resources';
import { approvedBattleCards } from '../../../packages/import-tools/battlecard-release';
import {
  decodeStatusFont,
  loadStatusArt,
  remappedIndex,
  type StatusArt,
} from './character-status-art';
import type { RecoveredUnitCard } from './unit-battlecard-data';
type Painting = {
  id: string;
  icon: number;
  illustration: string;
  file: string;
  width: number;
  height: number;
  sha256: string;
};
export interface BattleCardManifest {
  version: number;
  paintings?: {
    background: { file: string };
    frames: Painting[];
    // Superseded strategic paintings need only their original identity in HD.pack.
    sources?: Pick<Painting, 'id' | 'icon' | 'illustration' | 'sha256'>[];
    overrides?: (Painting & { cardSha256: string })[];
    masterReviewSha256?: string;
    rosterSha256?: string;
  };
  font: { file: string };
  resources: { id: string; file: string; sha256: string }[];
  reconstructions: {
    icon: number;
    id: string;
    file: string;
    sha256: string;
    width: number;
    height: number;
    nominal: string;
  }[];
}
export interface BattleCardArt {
  art: StatusArt;
  manifest: BattleCardManifest;
  units: RecoveredUnitCard[];
  background: ReturnType<typeof decodeIndexedBitmap>;
}
const path = (file: string) => {
  if (!/^(indexed\/[A-Z0-9_.]+\.bin|units\.json)$/.test(file))
    throw Error('Invalid BattleCard resource path');
  return '/original/unit-battlecards/' + file;
};
async function bytes(file: string) {
  const r = await fetch(path(file));
  if (!r.ok) throw Error('Original BattleCard resource unavailable');
  return new Uint8Array(await r.arrayBuffer());
}
let pending: Promise<BattleCardArt> | undefined;
export function loadBattleCardArt() {
  pending ??= Promise.all([
    loadStatusArt(),
    fetch('/original/unit-battlecards/manifest.json').then(async (r) => {
      if (!r.ok) throw Error('BattleCard assets unavailable');
      const manifest = (await r.json()) as BattleCardManifest;
      if (manifest.version !== 1) throw Error('Invalid BattleCard manifest');
      const [font, registry, background] = await Promise.all([
        bytes(manifest.font.file),
        bytes('units.json'),
        bytes(manifest.resources.find((r) => r.id === 'UI/WARCARD.PCX')!.file),
      ]);
      const units = JSON.parse(new TextDecoder().decode(registry)) as RecoveredUnitCard[];
      if (units.length !== 29 || new Set(units.map((r) => r.id)).size !== 29)
        throw Error('Invalid BattleCard registry');
      return {
        manifest,
        units,
        font: decodeStatusFont(font),
        background: decodeIndexedBitmap(background),
      };
    }),
  ])
    .then(([shared, loaded]) => ({
      ...loaded,
      art: { ...shared, fonts: new Map([...shared.fonts, [4, loaded.font]]) },
    }))
    .catch((e: unknown) => {
      pending = undefined;
      throw e;
    });
  return pending;
}
const portraits = new Map<string, ReturnType<typeof decodeIndexedBitmap>>();
const requests = new Map<string, Promise<ReturnType<typeof decodeIndexedBitmap>>>();
export async function loadCardPortrait(data: BattleCardArt, id: string) {
  const cached = portraits.get(id);
  if (cached) {
    portraits.delete(id);
    portraits.set(id, cached);
    return cached;
  }
  if (requests.has(id)) return requests.get(id)!;
  const resource = data.manifest.resources.find((r) => r.id === id);
  if (!resource) throw Error('Original illustration not recovered');
  const request = bytes(resource.file)
    .then((b) => {
      const bitmap = decodeIndexedBitmap(b);
      portraits.set(id, bitmap);
      if (portraits.size > 12) portraits.delete(portraits.keys().next().value!);
      return bitmap;
    })
    .finally(() => requests.delete(id));
  requests.set(id, request);
  return request;
}
export function cardPixels(
  bitmap: ReturnType<typeof decodeIndexedBitmap>,
  art: StatusArt,
  realm: number | null = null,
) {
  const rgba = new Uint8ClampedArray(bitmap.width * bitmap.height * 4);
  bitmap.pixels.forEach((source, i) => {
    if (!source) return;
    const index = remappedIndex(source, realm, art.shading);
    rgba.set(
      [art.palette[index * 3]!, art.palette[index * 3 + 1]!, art.palette[index * 3 + 2]!, 255],
      i * 4,
    );
  });
  return rgba;
}
function reconstruction(manifest: BattleCardManifest, record: RecoveredUnitCard) {
  return manifest.reconstructions.find(
    (r) => record.id === 'pc-unit-' + r.icon && r.icon === record.icon && r.nominal === record.illustration,
  );
}

export function unitBattleCardArt(
  data: Pick<BattleCardArt, 'manifest'>,
  record: RecoveredUnitCard,
) {
  const original = data.manifest.resources.find((r) => r.id === record.illustration);
  if (original) return { id: record.illustration, authored: false, url: undefined };
  const fallback = reconstruction(data.manifest, record);
  return {
    id: fallback?.id ?? record.illustration,
    authored: !!fallback,
    url: fallback ? '/original/' + fallback.file : undefined,
  };
}

/** Type, icon and retail identity must all agree. Several profiles share one WD resource. */
export function battleCardPainting(
  data: Pick<BattleCardArt, 'manifest'>,
  record: RecoveredUnitCard,
) {
  const paintings = data.manifest.paintings;
  const matches = (p: Pick<Painting, 'id' | 'icon' | 'illustration'>) =>
    p.id === record.id && p.icon === record.icon && p.illustration === record.illustration;
  const frame = paintings?.frames.find(matches);
  if (paintings && approvedBattleCards &&
      (import.meta.env.MODE === 'engine'
        ? paintings.rosterSha256 === approvedBattleCards.contentSha256
        : paintings.masterReviewSha256 === approvedBattleCards.masterReviewSha256)) {
    const selected = paintings.overrides?.find(matches);
    const source = frame ?? paintings.sources?.find(matches) ?? reconstruction(data.manifest, record);
    if (
      selected && source &&
      selected.cardSha256 === source.sha256 &&
      selected.file === 'unit-battlecards/approved/' + record.id + '.png'
    ) return selected;
  }
  return frame;
}

/** Translate only the saturated blue and violet cloth templates through the actual
 * BattleCard DEFAULT.SHD rows. Keep warm materials and neutral highlights intact. */
export function paintBattleCardLivery(
  rgba: Uint8ClampedArray,
  art: Pick<StatusArt, 'palette' | 'shading'>,
  realm: number | null,
) {
  if (
    realm === null ||
    realm <= 0 ||
    !Number.isInteger(realm) ||
    (68 + 32 * realm) * 256 > art.shading.length
  )
    return;
  const ramp = Array.from({ length: 48 }, (_, i) => remappedIndex(56 + i, realm, art.shading) * 3);
  for (let i = 0; i < rgba.length; i += 4) {
    if (!rgba[i + 3]) continue;
    const r = rgba[i]!,
      g = rgba[i + 1]!,
      b = rgba[i + 2]!;
    if (b < g + 9 || b < r - 10) continue;
    const peak = Math.max(r, b),
      delta = peak - Math.min(r, g);
    const hue = 240 + (60 * (r - g)) / delta;
    if (hue < 201 || hue > 315 || delta / peak < 0.21) continue;
    const blend = Math.min(1, (delta / peak - 0.21) * 4, (hue - 201) / 12, (315 - hue) / 10);
    const shade = Math.min(23, Math.max(0, (peak - 18) / 8.3));
    const lo = Math.floor(shade),
      fraction = shade - lo;
    const at = hue < 259 ? 0 : 24;
    const dark = ramp[at + lo]!,
      light = ramp[at + Math.min(lo + 1, 23)]!;
    for (let channel = 0; channel < 3; channel++) {
      const color =
        art.palette[dark + channel]! * (1 - fraction) + art.palette[light + channel]! * fraction;
      rgba[i + channel] = color * blend + rgba[i + channel]! * (1 - blend);
    }
  }
}

const painted = new Map<string, ImageData>();
const paintingRequests = new Map<string, Promise<ImageData>>();
async function cardImage(unit: { file: string; sha256: string }) {
  const image = new Image();
  const url = '/original/' + unit.file;
  if (unit.file.startsWith('unit-battlecards/approved/')) {
    const response = await fetch(url);
    if (!response.ok) throw Error('BattleCard figure unavailable');
    const bytes = await response.arrayBuffer();
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('');
    if (digest !== unit.sha256) throw Error('BattleCard figure hash mismatch');
    image.src = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
    try {
      await image.decode();
    } finally {
      URL.revokeObjectURL(image.src);
    }
  } else {
    image.src = url;
    await image.decode();
  }
  return image;
}

export async function loadCardPainting(
  data: BattleCardArt,
  record: RecoveredUnitCard,
  realm: number | null,
  thumbnail = false,
) {
  const frame = battleCardPainting(data, record);
  const unit = frame ?? reconstruction(data.manifest, record);
  if (!unit) throw Error('BattleCard painting unavailable');
  const key = [unit.sha256, realm, thumbnail].join(':');
  const hit = painted.get(key);
  if (hit) {
    painted.delete(key);
    painted.set(key, hit);
    return hit;
  }
  if (paintingRequests.has(key)) return paintingRequests.get(key)!;
  const request = cardImage(unit)
    .then((image) => {
      if (image.naturalWidth !== unit.width || image.naturalHeight !== unit.height)
        throw Error('Unexpected BattleCard painting size');
      const canvas = document.createElement('canvas');
      const scale = thumbnail ? Math.min(1, 96 / Math.max(unit.width, unit.height)) : 1;
      canvas.width = Math.round(unit.width * scale);
      canvas.height = Math.round(unit.height * scale);
      const context = canvas.getContext('2d')!;
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      if (frame && record.illustrationRecovered && record.icon !== 27)
        paintBattleCardLivery(pixels.data, data.art, realm);
      painted.set(key, pixels);
      if (painted.size > 12) painted.delete(painted.keys().next().value!);
      return pixels;
    })
    .finally(() => paintingRequests.delete(key));
  paintingRequests.set(key, request);
  return request;
}
