import { insideRing } from '../core/geometry';
import type { TerrainProfile } from './terrain-regions';

export interface SceneryRegion {
  id: string;
  polygon: [number, number][];
  forest: boolean;
  ridges: boolean;
  source: string;
}
/** Reviewed OPEN WATER interiors in LGMAP, clear of shore/island geometry.
 * The bitmap-edge vignette uses land-like palette entries. These are sea
 * certainty areas, not replacement coastlines; the named islands are excluded. */
export const sourceOpenSea = [
  { x: 0, y: 180, width: 16, height: 1500 },
  { x: 1760, y: 1480, width: 160, height: 754 },
  { x: 650, y: 2110, width: 1270, height: 124 },
] as const;
// The retail right-edge vignette beside Mhowe is sea, not a vertical shore.
// Unlike deep-water certainty areas, retain its actual coast-distance shading.
export const sourceSeaFrame = [
  { x: 1904, y: 1288, width: 16, height: 192 },
  // Independently reviewed open water in the native LGMAP edge vignette.
  // These exclude the western coast, Ice Haven, Albiele and Caelcorwynn.
  { x: 0, y: 80, width: 112, height: 870 },
  { x: 0, y: 950, width: 64, height: 340 },
  { x: 1888, y: 480, width: 32, height: 120 },
  // Southern open water follows the diagonal mainland edge, not a rectangle.
  { x: 600, y: 2160, width: 50, height: 40 },
  { x: 560, y: 2200, width: 90, height: 34 },
  { x: 520, y: 2220, width: 40, height: 14 },
] as const;
export function completeSourceOcean(
  mask: Uint8Array,
  width: number,
  height: number,
  protectedLand: (x: number, y: number) => boolean,
) {
  const seeds: number[] = [];
  if (width !== 1920 || height !== 2234) return seeds;
  for (const area of [...sourceOpenSea, ...sourceSeaFrame]) {
    let seeded = false;
    for (let y = area.y; y < area.y + area.height; y++)
      for (let x = area.x; x < area.x + area.width; x++) {
        if (protectedLand(x, y)) continue;
        const i = y * width + x;
        mask[i] = 2;
        if (!seeded) {
          seeds.push(i);
          seeded = true;
        }
      }
  }
  return seeds;
}
/** Reviewed against the native LGMAP artwork, never the unavailable fan map.
 * These are evidence search areas, not terrain silhouettes or political units.
 * Local canopy/shadow/rock evidence and the original water mask still decide
 * whether a feature exists. Native province profiles take precedence. */
export const anuireSceneryRegions: SceneryRegion[] = [
  {
    id: 'northern-margin-groves',
    polygon: [
      [0, 0],
      [1920, 0],
      [1920, 320],
      [0, 320],
    ],
    forest: true,
    ridges: false,
    source:
      'MAP/LGMAP.PCX: small NW groves and shaded northern woodland continuing across the top frame; open ochre land between them remains open.',
  },
  {
    id: 'northern-margin-ridges',
    polygon: [
      [945, 0],
      [1260, 0],
      [1230, 170],
      [1110, 320],
      [970, 245],
    ],
    forest: true,
    ridges: true,
    source:
      'MAP/LGMAP.PCX: discrete pale shaded ridge strokes north of the recovered province raster, continuing toward the existing northern highlands.',
  },
  {
    id: 'northeastern-margin-ridges',
    polygon: [
      [1620, 0],
      [1920, 0],
      [1920, 810],
      [1760, 800],
      [1710, 580],
      [1690, 340],
    ],
    forest: true,
    ridges: true,
    source:
      'MAP/LGMAP.PCX: northeastern gray and pink relief strokes continuing beyond the Crown/Mur-Kilad province coverage; pink ground without rock structure is not a ridge.',
  },
  {
    id: 'eastern-margin-landscape',
    polygon: [
      [1740, 540],
      [1920, 540],
      [1920, 1460],
      [1760, 1460],
      [1720, 1140],
      [1790, 940],
    ],
    forest: true,
    ridges: true,
    source:
      'MAP/LGMAP.PCX: wooded eastern margin and pale southern ridge strokes, interrupted by the existing lake, rivers and sea.',
  },
  {
    id: 'southern-shore-and-ridges',
    polygon: [
      [0, 1710],
      [480, 1750],
      [1120, 1920],
      [1120, 2234],
      [0, 2234],
    ],
    forest: true,
    ridges: true,
    source:
      'MAP/LGMAP.PCX: southern land, coastal woodland, small islands and the two visible pale ridge chains within the existing bottom frame. No political identity inferred.',
  },
  {
    id: 'southeastern-island-woodland',
    polygon: [
      [1480, 1810],
      [1800, 1810],
      [1800, 2110],
      [1480, 2110],
    ],
    forest: true,
    ridges: false,
    source:
      'MAP/LGMAP.PCX: detached wooded island in the southeastern sea; shoreline and extent are the original artwork, not a new province.',
  },
];

export function sceneryRegionsFor(
  provinces: readonly { id: string }[],
  width: number,
  height: number,
): SceneryRegion[] {
  return width === 1920 && height === 2234 && provinces.some((p) => p.id === 'anuire-province-070')
    ? anuireSceneryRegions
    : [];
}

export interface SceneryEvidence {
  green: number;
  dark: number;
  rock: number;
  pink: number;
  rockShadow: number;
  highlight: number;
  water: number;
}
export interface ScenerySupport {
  region: string;
  forest: number;
  mountain: number;
  arid: number;
  profile: TerrainProfile;
}
const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** Conservative scenery classification: recovered painted feature structure
 * inside an explicitly reviewed area, never a province inferred from RGB. */
export function scenerySupportAt(
  regions: readonly SceneryRegion[],
  x: number,
  y: number,
  e: SceneryEvidence,
): ScenerySupport | undefined {
  const matching = regions.filter((r) => insideRing(x, y, r.polygon));
  if (!matching.length || e.water > 0.18) return undefined;
  const forest =
    matching.some((r) => r.forest) && e.green > 0.1 && e.dark > 0.025
      ? clamp(e.green * 2 + e.dark * 2)
      : 0;
  const sandstone = e.pink > 0.24 && e.rockShadow > 0.08 && e.highlight > 0.018;
  const mountain =
    matching.some((r) => r.ridges) && e.water < 0.025 && (e.rock > 0.06 || sandstone)
      ? clamp(e.rock * 3.5 + (sandstone ? 0.4 : 0)) * 0.72
      : 0;
  if (!forest && !mountain) return undefined;
  const region = matching.find((r) => (mountain ? r.ridges : r.forest))!.id;
  return {
    region,
    forest,
    mountain,
    arid: sandstone ? 0.55 : 0,
    profile: {
      forestWidth: forest ? (mountain ? 56 : 96) : 0,
      forestHeight: mountain ? 0.5 : 0.8,
      forestFloor: forest ? (mountain ? 0.4 : 1) : 0,
      relief: mountain ? 'mountains' : 'none',
      hills: false,
      origin: 'sierra-scenery:' + region,
    },
  };
}

/** Complete the physical land mask from the existing shoreline and source soil
 * / vegetation. Flood only connected DRY pixels; river centre lines, holes and
 * islands retain their original water separation. No province is constructed.
 * The bounded native-size queue is temporary preprocessing, never frame work. */
export function sourceLandCoverage(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  shoreline: Float32Array,
  native: Uint8Array,
) {
  const coverage = native.slice(),
    queued = new Uint8Array(native.length),
    queue = new Uint32Array(native.length);
  let head = 0,
    tail = 0;
  const sierra = width === 1920 && height === 2234;
  const dry = (i: number) => {
    const x = i % width,
      y = Math.floor(i / width);
    // The black four-pixel frame has no soil color. Continue only confirmed
    // dry shoreline through it, so material selection does not change at y=0.
    const frame = sierra && (x < 4 || y < 4 || x >= width - 4 || y >= height - 4);
    return (
      shoreline[i]! >= 0 &&
      (frame || Math.max(pixels[i * 4]!, pixels[i * 4 + 1]!, pixels[i * 4 + 2]!) > 20)
    );
  };
  for (let i = 0; i < coverage.length; i++) {
    if (!dry(i)) continue;
    const r = pixels[i * 4]!,
      g = pixels[i * 4 + 1]!,
      b = pixels[i * 4 + 2]!;
    if (coverage[i] || (r > g * 1.1 && g > b * 1.1) || (g > r * 1.25 && g > b * 1.25)) {
      queued[i] = 1;
      queue[tail++] = i;
      coverage[i] = 1;
    }
  }
  while (head < tail) {
    const i = queue[head++]!,
      x = i % width,
      y = Math.floor(i / width);
    for (const n of [
      x ? i - 1 : -1,
      x + 1 < width ? i + 1 : -1,
      y ? i - width : -1,
      y + 1 < height ? i + width : -1,
    ]) {
      if (n < 0 || queued[n] || !dry(n)) continue;
      queued[n] = 1;
      coverage[n] = 1;
      queue[tail++] = n;
    }
  }
  return coverage;
}
