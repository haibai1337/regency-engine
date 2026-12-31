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
// Initial edge flood for the original terrain analysis. The Harrowmarsh
// tongue is recovered below after placement, outside native provinces.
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
// The heavy dither at LGMAP's edges breaks even connected-colour tracing.
// These small, reviewed silhouettes follow its ink, including the thin outlet
// of the Ruide headwater. V1.13 corroborates the features, not these vertices.
const interruptedWater: [number, number][][] = [
  // Inlet at Leivika, on the north side of Tael Firth.
  [
    [49, 0],
    [139, 0],
    [133, 12],
    [117, 22],
    [101, 30],
    [104, 46],
    [110, 56],
    [126, 61],
    [140, 52],
    [151, 60],
    [154, 73],
    [181, 88],
    [150, 95],
    [0, 93],
    [0, 63],
    [19, 67],
    [50, 76],
    [63, 62],
    [60, 43],
    [54, 25],
    [46, 18],
  ],
  // Lake immediately north of Mettle and its connection to the Ruide.
  [
    [1574, 22],
    [1583, 19],
    [1594, 26],
    [1605, 32],
    [1634, 33],
    [1645, 30],
    [1661, 8],
    [1669, 10],
    [1681, 34],
    [1700, 45],
    [1711, 38],
    [1722, 42],
    [1744, 62],
    [1744, 75],
    [1731, 88],
    [1711, 97],
    [1689, 104],
    [1669, 125],
    [1662, 120],
    [1671, 104],
    [1685, 88],
    [1707, 77],
    [1708, 72],
    [1683, 68],
    [1662, 40],
    [1645, 37],
    [1628, 41],
    [1600, 38],
    [1587, 26],
  ],
  // North of the Asarwe mouths. The first tongue of the marsh enters LGMAP.
  [
    [1905, 1290],
    [1920, 1290],
    [1920, 1311],
    [1914, 1320],
    [1904, 1341],
    [1902, 1359],
    [1910, 1365],
    [1920, 1367],
    [1920, 1385],
    [1890, 1385],
    [1895, 1354],
    [1891, 1331],
  ],
];

/** Bounds around misread edge stipple, exclusive right and bottom. These are
 * inspection windows, not province masks. Keep the approved placement inputs
 * intact and correct only the final nonprovince shore field. */
export const sceneryWaterWindows = [
  { bounds: [455, 0, 571, 53] },
  { bounds: [1115, 0, 1195, 35] },
  { bounds: [1715, 0, 1764, 23] },
  { bounds: [0, 1873, 20, 1910] },
  { bounds: [0, 0, 182, 96], water: interruptedWater[0] },
  { bounds: [1574, 8, 1745, 126], water: interruptedWater[1] },
  { bounds: [1890, 1290, 1920, 1385], water: interruptedWater[2], marsh: true },
  // Dauren Arm, Aerele and southern frame. Stipple hidden by the old inset still
  // cast rectangular shallows. Recalculate depth without changing the shore.
  { bounds: [1894, 450, 1920, 635], depthOnly: true },
  { bounds: [0, 1664, 20, 1698], depthOnly: true },
  { bounds: [470, 2206, 545, 2234], depthOnly: true },
  { bounds: [628, 2090, 683, 2136], depthOnly: true },
] as const;
export function sceneryWaterOverride(x: number, y: number) {
  for (const window of sceneryWaterWindows) {
    const [l, t, r, b] = window.bounds;
    if (x < l || x >= r || y < t || y >= b) continue;
    if ('depthOnly' in window) continue;
    if (!('water' in window)) return false;
    if (window.water && insideRing(x, y, window.water)) return true;
    if ('marsh' in window && x >= 1898 && y >= 1311 && y < 1370) return false;
  }
  return undefined;
}

/** Reviewed against the native LGMAP artwork.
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
