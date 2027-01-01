import type { Scenario } from '../core/schema';
import { insideProvince, provinceRings } from '../core/geometry';
import { terrainFootprint, type TerrainAnchor } from './terrain-placement';
import {
  connectLandscape,
  type ConnectedLandscape,
  type LandscapeMaterials,
  type LandscapeSeeds,
} from './connected-terrain';
import { prepareWoodlandLowlands, type WoodlandLowlands } from './woodland-lowlands';
import {
  sceneryRegionsFor,
  scenerySupportAt,
  sourceLandCoverage,
  sourceOpenSea,
  sceneryWaterOverride,
  sceneryWaterWindows,
  type SceneryRegion,
} from './source-geography';
import {
  prepareTerrainTransitions,
  terrainCoverage,
  TRANSITION_CHANNELS,
  type TerrainTransitions,
} from './terrain-transitions';
import {
  forestCharacterAt,
  terrainProfileAt,
  distanceToMountainSpine,
  easternMountainSpine,
  terrainProfiles,
} from './terrain-regions';

// Keep even a 4x job small enough for a new camera position to take priority
// after at most one 516 x 516 bitmap pair (including the gutters).
export const TERRAIN_TILE_SIZE = 128;
export const TERRAIN_GUTTER = 2;
export const TERRAIN_CACHE_BYTES = 80 * 1024 * 1024;
const STEP = 4,
  CHANNELS = 11;
type Province = Scenario['provinces'][number];
export interface TerrainMaterial {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
}
export interface TerrainPilotPatch {
  x: number;
  y: number;
  worldWidth: number;
  worldHeight: number;
  material: TerrainMaterial;
  mask: Float32Array;
  gain?: readonly [number, number, number];
}
export interface BaseTerrainModel {
  /** Only supplementary scenery uses an offset/coarse shoreline grid. */
  origin?: [number, number];
  step?: number;
  distanceStep?: number;
  distanceColumns?: number;
  distanceRows?: number;
  exterior?: BaseTerrainModel;
  width: number;
  height: number;
  columns: number;
  rows: number;
  fields: Float32Array;
  distance: Float32Array;
  materials: TerrainMaterial[];
  pilot?: TerrainPilotPatch;
  landscape?: ConnectedLandscape;
  surface?: WoodlandLowlands;
  transitions?: TerrainTransitions;
}
export interface TerrainPage {
  x: number;
  y: number;
  width: number;
  height: number;
  resolution: number;
}
const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const smooth = (a: number, b: number, n: number) => {
  const t = clamp((n - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function hash(x: number, y: number) {
  let h = Math.imul(x + 71, 374761393) ^ Math.imul(y + 29, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, y: number) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    u = smooth(0, 1, x - ix),
    v = smooth(0, 1, y - iy);
  return (
    (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v) +
    (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v
  );
}

/** Distances are measured from the existing connected water mask, never new river paths. */
export function shorelineDistance(
  water: Uint8Array,
  width: number,
  height: number,
  sierraFrame = false,
) {
  // Close isolated dry stipple in continuous sea for the painted underlayer.
  // Never remove an original water pixel, including one-pixel river centerlines.
  let coast = water.slice();
  for (let pass = 0; pass < 2; pass++) {
    const next = coast.slice();
    for (let y = 1; y < height - 1; y++)
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        if (coast[i]) continue;
        let wet = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) wet += Number(Boolean(coast[i + dy * width + dx]));
        if (wet >= 6) next[i] = 2;
      }
    coast = next;
  }
  const d = new Float32Array(width * height);
  d.fill(64);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x,
        wet = Boolean(coast[i]);
      if (
        (x && Boolean(coast[i - 1]) !== wet) ||
        (x + 1 < width && Boolean(coast[i + 1]) !== wet) ||
        (y && Boolean(coast[i - width]) !== wet) ||
        (y + 1 < height && Boolean(coast[i + width]) !== wet)
      )
        d[i] = 0.5;
    }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x) d[i] = Math.min(d[i]!, d[i - 1]! + 1);
      if (y) d[i] = Math.min(d[i]!, d[i - width]! + 1);
      if (x && y) d[i] = Math.min(d[i]!, d[i - width - 1]! + Math.SQRT2);
      if (x + 1 < width && y) d[i] = Math.min(d[i]!, d[i - width + 1]! + Math.SQRT2);
    }
  for (let y = height - 1; y >= 0; y--)
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x;
      if (x + 1 < width) d[i] = Math.min(d[i]!, d[i + 1]! + 1);
      if (y + 1 < height) d[i] = Math.min(d[i]!, d[i + width]! + 1);
      if (x && y + 1 < height) d[i] = Math.min(d[i]!, d[i + width - 1]! + Math.SQRT2);
      if (x + 1 < width && y + 1 < height) d[i] = Math.min(d[i]!, d[i + width + 1]! + Math.SQRT2);
    }
  for (let i = 0; i < d.length; i++) if (coast[i]) d[i] = -d[i]!;
  // Round the painted coastline at sub-geographic scale instead of enlarging
  // retail stair steps. Narrow river corridors keep the original distance field.
  const horizontal = new Float32Array(d.length),
    kernel = [1, 4, 6, 4, 1];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (Math.abs(d[i]!) > 6) {
        horizontal[i] = d[i]!;
        continue;
      }
      let value = 0;
      for (let k = -2; k <= 2; k++)
        value += d[y * width + clamp(x + k, 0, width - 1)]! * kernel[k + 2]!;
      horizontal[i] = value / 16;
    }
  const result = d.slice();
  for (let y = 2; y < height - 2; y++)
    for (let x = 2; x < width - 2; x++) {
      const i = y * width + x;
      if (Math.abs(d[i]!) > 5) continue;
      let wet = 0;
      for (const dy of [-5, 0, 5])
        for (const dx of [-5, 0, 5]) {
          const xx = clamp(x + dx, 0, width - 1),
            yy = clamp(y + dy, 0, height - 1);
          wet += Number(Boolean(coast[yy * width + xx]));
        }
      if (wet < 4) continue;
      let value = 0;
      for (let k = -2; k <= 2; k++) value += horizontal[(y + k) * width + x]! * kernel[k + 2]!;
      result[i] = water[i] ? Math.min(-0.25, value / 16) : value / 16;
    }
  // LGMAP's dark bitmap frame is not a coastal strip. It was previously hidden
  // at the camera boundary; scenery beyond it must continue the interior sea.
  // Touch only that four-pixel frame, never a river or province interior.
  if (sierraFrame && width === 1920 && height === 2234) {
    const inset = 4;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        if (x >= inset && x < width - inset && y >= inset && y < height - inset) continue;
        result[y * width + x] =
          result[clamp(y, inset, height - inset - 1) * width + clamp(x, inset, width - inset - 1)]!;
      }
    // The reviewed open-ocean interiors have no shore here. Do not derive
    // shallow-water glow from the bitmap's decorative edge stipple/vignette.
    for (const area of sourceOpenSea)
      for (let y = area.y; y < area.y + area.height; y++)
        for (let x = area.x; x < area.x + area.width; x++) {
          const i = y * width + x;
          if (water[i]) result[i] = -64;
        }
  }
  return result;
}

/** Recompute a small collar around the interrupted LGMAP features after
 * material/anchor selection. A correction cannot change a province's coast,
 * support fields or the ordering of its scenery candidates. */
export function refineSceneryShore(
  distance: Float32Array,
  width: number,
  height: number,
  provinces: Uint8Array,
) {
  if (width !== 1920 || height !== 2234) return;
  // The painter uses at most 24 units for shallow water. Leave an extra
  // kernel radius plus that distance on either side of the write window.
  const pad = 56,
    feather = 26;
  for (const window of sceneryWaterWindows) {
    const [l, t, r, b] = window.bounds;
    const x0 = Math.max(0, l - pad),
      y0 = Math.max(0, t - pad),
      w = Math.min(width, r + pad) - x0,
      h = Math.min(height, b + pad) - y0;
    const mask = new Uint8Array(w * h);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = x0 + i,
          y = y0 + j,
          k = y * width + x;
        const change = provinces[k] ? undefined : sceneryWaterOverride(x + 0.5, y + 0.5);
        mask[j * w + i] = Number(change ?? distance[k]! < 0);
      }
    const local = shorelineDistance(mask, w, h);
    for (let y = Math.max(0, t - feather); y < Math.min(height, b + feather); y++)
      for (let x = Math.max(0, l - feather); x < Math.min(width, r + feather); x++) {
        const k = y * width + x;
        if (provinces[k] || ('depthOnly' in window && distance[k]! >= 0)) continue;
        distance[k] = local[(y - y0) * w + (x - x0)]!;
      }
  }
}

/** Only broad semantic coverage is retained from the retail bitmap, not its RGB pixels,
 * baked borders, stippling or mountain symbols. Verified visual footprints ground
 * the HD objects in this same tiled material, without a second background layer. */
export function buildBaseTerrain(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  water: Uint8Array,
  provinces: Province[],
  materials: TerrainMaterial[],
  anchors: TerrainAnchor[] = [],
  pilot?: TerrainPilotPatch,
  landscapeMaterials?: LandscapeMaterials,
  scenery: SceneryRegion[] = sceneryRegionsFor(provinces, width, height),
): BaseTerrainModel {
  const columns = Math.ceil((width - 1) / STEP) + 1,
    rows = Math.ceil((height - 1) / STEP) + 1;
  const fields = new Float32Array(columns * rows * CHANNELS);
  const sourceColour = scenery.length ? new Float32Array(columns * rows * 3) : undefined,
    nativeCells = scenery.length ? new Uint8Array(columns * rows) : undefined;
  // Reuse one summed-area table instead of keeping full-resolution copies per material.
  const sum = new Float32Array((width + 1) * (height + 1)),
    pitch = width + 1;
  for (let channel = 0; channel < 5; channel++) {
    sum.fill(0);
    for (let y = 0; y < height; y++) {
      let line = 0;
      for (let x = 0; x < width; x++) {
        const i = y * width + x,
          r = pixels[i * 4]!,
          g = pixels[i * 4 + 1]!,
          b = pixels[i * 4 + 2]!;
        const value =
          channel === 0
            ? g > r * 1.25 && g > b * 1.25
            : channel === 1
              ? r === g && g === b && r >= 31 && r < 103
              : channel === 2
                ? r > 125 && r > g * 1.35 && g < b * 1.28 && g > b
                : channel === 3
                  ? !water[i] &&
                    ((r === g && g === b && r >= 103) || (b > r + 5 && r > g + 3 && b - g < 52))
                  : Boolean(water[i]);
        line += Number(value);
        sum[(y + 1) * pitch + x + 1] = sum[y * pitch + x + 1]! + line;
      }
    }
    for (let gy = 0; gy < rows; gy++)
      for (let gx = 0; gx < columns; gx++) {
        const x = Math.min(width - 1, gx * STEP),
          y = Math.min(height - 1, gy * STEP),
          radius = channel === 4 ? 16 : 12;
        const x0 = Math.max(0, x - radius),
          x1 = Math.min(width, x + radius + 1),
          y0 = Math.max(0, y - radius),
          y1 = Math.min(height, y + radius + 1);
        const v =
          (sum[y1 * pitch + x1]! -
            sum[y0 * pitch + x1]! -
            sum[y1 * pitch + x0]! +
            sum[y0 * pitch + x0]!) /
          ((x1 - x0) * (y1 - y0));
        const i = (gy * columns + gx) * CHANNELS;
        if (channel === 0) fields[i] = v * 1.8;
        if (channel === 1) fields[i] = fields[i]! + v * 2;
        if (channel === 2) fields[i + 2] = smooth(0.06, 0.5, v);
        if (channel === 3) fields[i + 1] = smooth(0.025, 0.22, v);
        if (channel === 4) fields[i + 5] = v;
        if (sourceColour && [0, 1, 3].includes(channel))
          sourceColour[(gy * columns + gx) * 3 + (channel === 3 ? 2 : channel)] = v;
      }
  }
  const bounds = provinces.map((p) => {
    const points = provinceRings(p).flat();
    return {
      p,
      x0: Math.min(...points.map((p) => p[0])),
      x1: Math.max(...points.map((p) => p[0])),
      y0: Math.min(...points.map((p) => p[1])),
      y1: Math.max(...points.map((p) => p[1])),
    };
  });
  const nativeForest = new Float32Array(columns * rows),
    forestLimit = new Float32Array(columns * rows);
  const cultivation = landscapeMaterials?.ground ? new Float32Array(columns * rows) : undefined;
  const landscapeSeeds: LandscapeSeeds | undefined = landscapeMaterials
    ? {
        hills: new Float32Array(columns * rows),
        mountains: new Float32Array(columns * rows),
        harsh: new Float32Array(columns * rows),
      }
    : undefined;
  for (let gy = 0; gy < rows; gy++)
    for (let gx = 0; gx < columns; gx++) {
      const x = gx * STEP,
        y = gy * STEP,
        i = (gy * columns + gx) * CHANNELS;
      const p = bounds.find(
        (b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && insideProvince(x, y, b.p),
      )?.p;
      const k = gy * columns + gx;
      if (nativeCells) nativeCells[k] = Number(Boolean(p));
      const support =
        !p && sourceColour
          ? scenerySupportAt(scenery, x, y, {
              green: sourceColour[k * 3]!,
              dark: sourceColour[k * 3 + 1]!,
              rock: sourceColour[k * 3 + 2]!,
              pink: 0,
              rockShadow: 0,
              highlight: 0,
              water: fields[i + 5]!,
            })
          : undefined;
      nativeForest[k] = p ? Number(p.terrain === 'forest') : (support?.forest ?? 0);
      const profile = p
        ? terrainProfileAt(p, x, y)
        : (support?.profile ?? (scenery.length ? terrainProfiles.plains : undefined));
      if (cultivation && p && (p.terrain === 'plains' || p.terrain === 'coast')) {
        const level = typeof p.original?.level === 'number' ? p.original.level : 0,
          radius = 65 + level * 12,
          distance = Math.hypot(x - p.center[0], y - p.center[1]);
        // Visual settlement context, not a claim to recovered individual farm locations.
        cultivation[gy * columns + gx] =
          smooth(0, 6, level) * Math.exp(-((distance / radius) ** 2));
      }
      if (landscapeSeeds && profile) {
        const k = gy * columns + gx,
          realm = p?.original?.realmIndex,
          coastal = realm === 30,
          markazor = realm === 19,
          mountain =
            profile.relief === 'heavy-mountains'
              ? 1
              : profile.relief === 'mountains'
                ? 0.85
                : profile.relief === 'outcrop'
                  ? 0.24
                  : 0;
        landscapeSeeds.hills[k] = profile.hills ? 1 : (markazor || coastal) && mountain ? 0.7 : 0;
        landscapeSeeds.mountains[k] = mountain * (markazor ? 0.42 : coastal ? 0.48 : 1);
        landscapeSeeds.harsh[k] = realm === 17 || realm === 24 ? 1 : markazor ? 0.65 : 0;
        if (!p) {
          landscapeSeeds.mountains[k] = support?.mountain ?? 0;
          landscapeSeeds.harsh[k] = support?.arid ?? 0;
        }
      }
      forestLimit[gy * columns + gx] = profile?.forestFloor ?? 1;
      fields[i + 1] =
        fields[i + 1]! * (profile?.relief === 'none' ? (profile.hills ? 0.25 : 0.06) : 1);
      if (profile?.origin === easternMountainSpine.id)
        fields[i + 1] = Math.max(
          fields[i + 1]!,
          0.32 * (1 - smooth(12, 40, distanceToMountainSpine(x, y))),
        );
      fields[i + 3] = Number(p?.terrain === 'swamp');
      fields[i + 4] = Number(Boolean(profile?.hills));
      fields[i + 6] = noise(x / 48, y / 48) * 0.7 + noise(x / 19, y / 19) * 0.3;
      fields[i + 7] = noise(x / 77 + 13, y / 77 + 37);
      fields[i + 10] = forestCharacterAt(x, y);
    }
  // Ease categorical underlayers over a narrow visual transition, never edit province data.
  for (const channel of [3, 4]) {
    const copy = fields.slice();
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < columns; x++) {
        let v = 0,
          n = 0;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const xx = clamp(x + dx, 0, columns - 1),
              yy = clamp(y + dy, 0, rows - 1);
            v += copy[(yy * columns + xx) * CHANNELS + channel]!;
            n++;
          }
        fields[(y * columns + x) * CHANNELS + channel] = v / n;
      }
  }
  const forestGeography = new Float32Array(columns * rows),
    rockGeography = new Float32Array(columns * rows);
  for (let gy = 0; gy < rows; gy++)
    for (let gx = 0; gx < columns; gx++) {
      let context = 0;
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++)
          context +=
            nativeForest[clamp(gy + dy, 0, rows - 1) * columns + clamp(gx + dx, 0, columns - 1)]!;
      const k = gy * columns + gx,
        i = k * CHANNELS,
        raw = fields[i]!,
        wood = smooth(0.3, 0.95, raw);
      // Brown forest floor needs native context, eased across administrative edges.
      fields[i] = Math.min(
        forestLimit[k]!,
        wood + (1 - wood) * (context / 49) * smooth(0.1, 0.35, raw) * 0.82,
      );
      forestGeography[k] = fields[i]! * (1 - fields[i + 1]!);
      rockGeography[k] = fields[i + 1]!;
    }
  const elevation = new Float32Array(columns * rows);
  for (const a of anchors) {
    const forest = a.kind === 'forest',
      footprint = terrainFootprint(a),
      cx = footprint.x,
      cy = footprint.y,
      rx = footprint.rx * (forest ? 1.18 : 1.4),
      ry = footprint.ry * (forest ? 1.35 : 1.65);
    for (
      let gy = Math.max(0, Math.floor((cy - ry * 1.2) / STEP));
      gy <= Math.min(rows - 1, Math.ceil((cy + ry * 1.2) / STEP));
      gy++
    )
      for (
        let gx = Math.max(0, Math.floor((cx - rx * 1.2) / STEP));
        gx <= Math.min(columns - 1, Math.ceil((cx + rx * 1.2) / STEP));
        gx++
      ) {
        const x = gx * STEP,
          y = gy * STEP,
          i = (gy * columns + gx) * CHANNELS;
        // Two world-space variations break the outline into irregular shoulders
        // and leaf-litter edges; neighboring masses merge before page synthesis.
        const warp = (fields[i + 6]! - 0.5) * 0.42 + (fields[i + 7]! - 0.5) * 0.3;
        const q = Math.hypot((x - cx) / rx, (y - cy) / ry) + warp;
        const compatibility = forest
          ? !forestLimit[gy * columns + gx]
            ? 0
            : 1 - smooth(0.55, 0.95, rockGeography[gy * columns + gx]!)
          : 1 - smooth(0.22, 0.65, forestGeography[gy * columns + gx]!);
        const skirt = (1 - smooth(0.25, 1.06, q)) * compatibility;
        const contact =
          (1 -
            smooth(
              0.12,
              0.95,
              Math.hypot((x - cx) / (rx * 0.65), (y - cy - ry * 0.14) / (ry * 0.55)) + warp,
            )) *
          (forest ? 0.17 : 0.14) *
          compatibility;
        fields[i + 8] = Math.max(fields[i + 8]!, contact);
        if (forest) {
          fields[i] = Math.min(
            forestLimit[gy * columns + gx]!,
            Math.max(fields[i]!, skirt * (a.role === 'woodland-edge' ? 0.48 : 0.84)),
          );
        } else {
          const arid = a.evidence === 'retail-sandstone';
          fields[i + 1] = Math.max(fields[i + 1]!, skirt * (arid ? 0.62 : 0.78));
          if (arid) fields[i + 2] = Math.max(fields[i + 2]!, skirt * 0.85);
          elevation[gy * columns + gx] = Math.max(
            elevation[gy * columns + gx]!,
            skirt * (a.heightScale ?? 0.7),
          );
          if (
            landscapeSeeds &&
            nativeCells &&
            !nativeCells[gy * columns + gx] &&
            !a.provinceId &&
            a.policy?.startsWith('sierra-scenery:')
          ) {
            // Verified exterior crests also ground the gaps between their source
            // strokes. Existing native seeds are preserved; the same connected
            // shoulders continue over the administrative coverage edge.
            landscapeSeeds.mountains[gy * columns + gx] = Math.max(
              landscapeSeeds.mountains[gy * columns + gx]!,
              skirt * 0.62,
            );
            if (arid)
              landscapeSeeds.harsh[gy * columns + gx] = Math.max(
                landscapeSeeds.harsh[gy * columns + gx]!,
                skirt * 0.55,
              );
          }
        }
      }
  }
  // Broad directional slopes beneath the ridge, with light from the atlas's NW.
  // Stored once at initialization, so detail pages need no per-object work.
  for (let gy = 1; gy < rows - 1; gy++)
    for (let gx = 1; gx < columns - 1; gx++) {
      const k = gy * columns + gx;
      fields[k * CHANNELS + 9] = clamp(
        (elevation[k + 1]! -
          elevation[k - 1]! +
          elevation[k + columns]! -
          elevation[k - columns]!) *
          2.5,
        -1,
        1,
      );
    }
  const model: BaseTerrainModel = {
    width,
    height,
    columns,
    rows,
    fields,
    distance: shorelineDistance(
      water,
      width,
      height,
      provinces.some((p) => p.id === 'anuire-province-070'),
    ),
    materials,
    pilot,
    surface:
      cultivation && landscapeSeeds && !landscapeMaterials?.wetland
        ? prepareWoodlandLowlands(
            provinces,
            width,
            height,
            water,
            columns,
            rows,
            STEP,
            landscapeSeeds,
            nativeForest,
            cultivation,
          )
        : undefined,
    landscape:
      landscapeMaterials && landscapeSeeds
        ? connectLandscape(
            landscapeSeeds,
            anchors,
            columns,
            rows,
            STEP,
            water,
            width,
            landscapeMaterials,
            noise,
          )
        : undefined,
  };
  if (scenery.length || (model.landscape && landscapeMaterials?.wetland)) {
    const nativeCoverage = terrainCoverage(
      provinces.map((p) => ({ rings: provinceRings(p) })),
      width,
      height,
    );
    if (scenery.length) refineSceneryShore(model.distance, width, height, nativeCoverage);
    if (!model.landscape || !landscapeMaterials?.wetland) return model;
    const forest = new Float32Array(columns * rows);
    for (let k = 0; k < forest.length; k++) forest[k] = fields[k * CHANNELS]!;
    model.transitions = prepareTerrainTransitions({
      width,
      height,
      columns,
      rows,
      step: STEP,
      wetland: terrainCoverage(
        provinces.filter((p) => p.terrain === 'swamp').map((p) => ({ rings: provinceRings(p) })),
        width,
        height,
      ),
      coverage: scenery.length
        ? sourceLandCoverage(pixels, width, height, model.distance, nativeCoverage)
        : nativeCoverage,
      forest,
      cultivation: cultivation ?? new Float32Array(columns * rows),
      landscape: model.landscape,
      shoreline: model.distance,
      noise,
    });
  }
  return model;
}

function bilinear(data: Float32Array, width: number, height: number, x: number, y: number) {
  x = clamp(x, 0, width - 1);
  y = clamp(y, 0, height - 1);
  const ix = Math.floor(x),
    iy = Math.floor(y),
    xx = Math.min(ix + 1, width - 1),
    yy = Math.min(iy + 1, height - 1),
    u = x - ix,
    v = y - iy;
  return (
    (data[iy * width + ix]! * (1 - u) + data[iy * width + xx]! * u) * (1 - v) +
    (data[yy * width + ix]! * (1 - u) + data[yy * width + xx]! * u) * v
  );
}
// Mirrored sampling is continuous at material edges; two warped frequencies hide repetition.
const mirror = (x: number, size: number) => {
  let n = Math.floor(x) % (size * 2);
  if (n < 0) n += size * 2;
  return n < size ? n : size * 2 - n - 1;
};
function landscapeSample(mat: TerrainMaterial, x: number, y: number, out: Float32Array) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    u = x - ix,
    v = y - iy,
    x0 = mirror(ix, mat.width),
    x1 = mirror(ix + 1, mat.width),
    y0 = mirror(iy, mat.height),
    y1 = mirror(iy + 1, mat.height);
  for (let c = 0; c < 3; c++)
    out[c] =
      (mat.pixels[(y0 * mat.width + x0) * 4 + c]! * (1 - u) +
        mat.pixels[(y0 * mat.width + x1) * 4 + c]! * u) *
        (1 - v) +
      (mat.pixels[(y1 * mat.width + x0) * 4 + c]! * (1 - u) +
        mat.pixels[(y1 * mat.width + x1) * 4 + c]! * u) *
        v;
}

/** Every sample uses absolute world coordinates, including gutters, so neighboring
 * pages and all LODs depict the same landscape without per-tile random seeds. */
export function paintTerrainPage(
  native: BaseTerrainModel,
  page: TerrainPage,
  gutter = TERRAIN_GUTTER,
) {
  const { resolution: r, x: originX, y: originY } = page,
    width = page.width * r + gutter * 2,
    height = page.height * r + gutter * 2;
  const ground = new Uint8ClampedArray(width * height * 4),
    water = new Uint8ClampedArray(ground.length);
  const f = new Float32Array(CHANNELS),
    materialLevel = r >= 4 ? 0 : r >= 2 ? 1 : 2;
  const land = new Float32Array(4),
    transition = new Float32Array(TRANSITION_CHANNELS),
    wetColor = new Float32Array(3),
    sierraColor = new Float32Array(3),
    hillColor = new Float32Array(3),
    rockColor = new Float32Array(3),
    surfaceColor = new Float32Array(3);
  const { width: matWidth, height: matHeight, pixels } =
    native.materials[Math.min(materialLevel, native.materials.length - 1)]!;
  const mip = 2 ** materialLevel;
  // Keep the fallback shader out of the unified material loop. Reuse
  // scratch storage for all samples of this page, including its gutters.
  const legacy = new Float64Array(3);
  function paintLegacy(
    model: BaseTerrainModel,
    x: number,
    y: number,
    fx: number,
    fy: number,
    a: number,
    b: number,
    c: number,
    d: number,
    u: number,
    v: number,
    red: number,
    green: number,
    blue: number,
    waterAlpha: number,
    wood: number,
    arid: number,
    dread: number,
    blight: number,
    hillShade: number,
  ) {
    const surface = model.surface,
      groundMaterials = model.landscape?.materials.ground;
    let woodlandWeight = 0,
      woodlandRed = 0,
      woodlandGreen = 0,
      woodlandBlue = 0;
    const coverage =
      surface?.mask[
        clamp(Math.floor(y), 0, model.height - 1) * model.width +
          clamp(Math.floor(x), 0, model.width - 1)
      ] ?? 0;
    if (surface && groundMaterials && coverage && waterAlpha < 1) {
      const woodland = Math.max(
          wood,
          bilinear(surface.woodland, model.columns, model.rows, fx, fy) * 0.94,
        ),
        farms = bilinear(surface.cultivation, model.columns, model.rows, fx, fy),
        wx = x + (f[6]! - 0.5) * 14,
        wy = y + (f[7]! - 0.5) * 12,
        open = (coverage / 255) * (1 - woodland) * (0.35 + farms * 0.6),
        dry = clamp(arid * 0.75 + (f[7]! - 0.45) * 0.3);
      if (open > 0.005) {
        const m = groundMaterials.lowlands;
        landscapeSample(m, (wx / 240) * m.width, (wy / 160) * m.height, surfaceColor);
        red += (surfaceColor[0]! * 0.9 + dry * 27 - red) * open;
        green += (surfaceColor[1]! * 0.99 - dry * 9 - green) * open;
        blue += (surfaceColor[2]! * 1.08 + dry * 12 - blue) * open;
      }
      if (woodland > 0.005) {
        const m = groundMaterials.woodland;
        landscapeSample(m, (wx / 132) * m.width, (wy / 92) * m.height, surfaceColor);
        woodlandWeight = (coverage / 255) * woodland * 0.9;
        woodlandRed = surfaceColor[0]! * 0.7 - dread * 11 + blight * 14;
        woodlandGreen = surfaceColor[1]! * 0.85 - dread * 14 - blight * 16;
        woodlandBlue = surfaceColor[2]! * 1.04 + dread * 2 + blight * 7;
      }
    }
    red = (red + hillShade) * (1 - f[8]!);
    green = (green + hillShade) * (1 - f[8]!);
    blue = (blue + hillShade) * (1 - f[8]!);
    if (model.landscape) {
      const landscape = model.landscape,
        source = landscape.fields,
        la = (a / CHANNELS) * 4,
        lb = (b / CHANNELS) * 4,
        lc = (c / CHANNELS) * 4,
        ld = (d / CHANNELS) * 4;
      if (
        source[la] ||
        source[la + 1] ||
        source[lb] ||
        source[lb + 1] ||
        source[lc] ||
        source[lc + 1] ||
        source[ld] ||
        source[ld + 1]
      ) {
        for (let k = 0; k < 4; k++)
          land[k] =
            (source[la + k]! * (1 - u) + source[lb + k]! * u) * (1 - v) +
            (source[lc + k]! * (1 - u) + source[ld + k]! * u) * v;
        const hill = smooth(0.03, 0.84, land[0]!) * (1 - wood * 0.55),
          mountain = smooth(0.025, 0.83, land[1]!) * (1 - wood * 0.38),
          harsh = land[2]!,
          shade = land[3]! * 24,
          wx = x + (f[6]! - 0.5) * 12,
          wy = y + (f[7]! - 0.5) * 10;
        if (hill > 0) {
          const mat = landscape.materials.hills;
          landscapeSample(mat, (wx / 224) * mat.width, (wy / 160) * mat.height, hillColor);
          red += (hillColor[0]! * 0.9 + harsh * 13 + shade - red) * hill;
          green += (hillColor[1]! * 0.97 - harsh * 11 + shade - green) * hill;
          blue += (hillColor[2]! * 1.08 + harsh * 3 + shade - blue) * hill;
        }
        if (mountain > 0) {
          const mat = landscape.materials.granite;
          landscapeSample(
            mat,
            ((wx + wy * 0.08) / 238) * mat.width,
            (wy / 168) * mat.height,
            rockColor,
          );
          red += (rockColor[0]! * 0.97 + harsh * 18 + shade - red) * mountain;
          green += (rockColor[1]! * (0.97 - harsh * 0.14) + shade - green) * mountain;
          blue += (rockColor[2]! * (1.05 - harsh * 0.16) + shade - blue) * mountain;
        }
      }
    }
    // Woodland ground dresses the connected slopes, rather than being erased
    // by their broad shoulders. The scope mask still protects all relief ground.
    if (woodlandWeight) {
      red += ((woodlandRed + hillShade) * (1 - f[8]!) - red) * woodlandWeight;
      green += ((woodlandGreen + hillShade) * (1 - f[8]!) - green) * woodlandWeight;
      blue += ((woodlandBlue + hillShade) * (1 - f[8]!) - blue) * woodlandWeight;
    }
    legacy[0] = red;
    legacy[1] = green;
    legacy[2] = blue;
  }
  let waterPixels = 0;
  // Keep the hot sampler independent of the changing bitmap dimensions.
  // Overview and detail jobs share the same world-coordinate calculation.
  function paintPixel(x: number, y: number, i: number) {
    const model =
      x < 0 || y < 0 || x >= native.width || y >= native.height
        ? (native.exterior ?? native)
        : native;
    const lx = x - (model.origin?.[0] ?? 0),
      ly = y - (model.origin?.[1] ?? 0);
    const fx = clamp(lx / (model.step ?? STEP), 0, model.columns - 1),
      fy = clamp(ly / (model.step ?? STEP), 0, model.rows - 1),
      ix = Math.floor(fx),
      iy = Math.floor(fy),
      u = fx - ix,
      v = fy - iy;
    const a = (iy * model.columns + ix) * CHANNELS,
      b = (iy * model.columns + Math.min(ix + 1, model.columns - 1)) * CHANNELS;
    const c = (Math.min(iy + 1, model.rows - 1) * model.columns + ix) * CHANNELS,
      d =
        (Math.min(iy + 1, model.rows - 1) * model.columns + Math.min(ix + 1, model.columns - 1)) *
        CHANNELS;
    for (let k = 0; k < CHANNELS; k++)
      f[k] =
        (model.fields[a + k]! * (1 - u) + model.fields[b + k]! * u) * (1 - v) +
        (model.fields[c + k]! * (1 - u) + model.fields[d + k]! * u) * v;
    const dist = model.distanceStep
      ? bilinear(
          model.distance,
          model.distanceColumns ?? model.columns,
          model.distanceRows ?? model.rows,
          lx / model.distanceStep,
          ly / model.distanceStep,
        )
      : bilinear(model.distance, model.width, model.height, x - 0.5, y - 0.5);
    const shallow = 1 - smooth(0, 24, -dist),
      ripple = (f[6]! - 0.5) * 6;
    const foam = (1 - smooth(0.3, 1.1, Math.abs(dist + 1.2))) * 6;
    const wr = 37 + shallow * 18 + ripple + foam,
      wg = 72 + shallow * 25 + ripple + foam,
      wb = 79 + shallow * 15 + ripple + foam;
    // In an opaque water sample, all land terms have zero weight.
    // Keep exactly the same sea colour in both layers, including gutters.
    if (dist <= -0.45) {
      ground[i] = water[i] = wr;
      ground[i + 1] = water[i + 1] = wg;
      ground[i + 2] = water[i + 2] = wb;
      ground[i + 3] = water[i + 3] = 255;
      waterPixels++;
      return;
    }
    const unified =
      model.transitions &&
      (!model.transitions.coverage ||
        model.transitions.coverage[
          clamp(Math.floor(y), 0, model.height - 1) * model.width +
            clamp(Math.floor(x), 0, model.width - 1)
        ]);
    const waterAlpha = 1 - smooth(-0.45, 0.45, dist);
    const m1 =
      (mirror((y * 3.6 + f[7]! * 90) / mip, matHeight) * matWidth +
        mirror((x * 3.6 + f[6]! * 90) / mip, matWidth)) *
      4;
    const m2 =
      (mirror((y * 1.3 + x * 0.73 + 853) / mip, matHeight) * matWidth +
        mirror((x * 1.3 - y * 0.73 + 1731) / mip, matWidth)) *
      4;
    const mr = pixels[m1]! * 0.7 + pixels[m2]! * 0.3,
      mg = pixels[m1 + 1]! * 0.7 + pixels[m2 + 1]! * 0.3,
      mb = pixels[m1 + 2]! * 0.7 + pixels[m2 + 2]! * 0.3;
    const detail = (mr + mg + mb - 300) * 0.14,
      broad = (f[6]! - 0.5) * 12,
      wood = unified ? 0 : f[0]!,
      arid = f[2]! * (1 - wood * 0.65);
    let red = mr * 0.82 + 21 + broad,
      green = mg * 0.86 + 25 + broad,
      blue = mb * 0.85 + 17 + broad;
    const dread = Math.max(0, -f[10]!),
      blight = Math.max(0, f[10]!);
    red += (58 - dread * 19 + blight + detail - red) * wood * 0.85;
    green += (80 - dread * 28 - blight * 26 + detail - green) * wood * 0.85;
    blue += (43 - dread * 3 + blight * 2 + detail - blue) * wood * 0.85;
    red += (157 + detail + broad - red) * arid;
    green += (119 + detail + broad - green) * arid;
    blue += (92 + detail + broad - blue) * arid;
    const gravel = f[1]! * (1 - wood * 0.5) * 0.7;
    red += ((arid ? 155 : 123) + detail * 1.7 - red) * gravel;
    green += ((arid ? 121 : 119) + detail * 1.5 - green) * gravel;
    blue += ((arid ? 100 : 91) + detail * 1.3 - blue) * gravel;
    if (!unified) {
      red += (70 + detail - red) * f[3]! * 0.55;
      green += (103 + detail - green) * f[3]! * 0.55;
      blue += (65 + detail - blue) * f[3]! * 0.55;
    }
    const hillShade = (f[7]! - 0.5) * f[4]! * 18 + f[9]! * 24;
    if (!unified) {
      paintLegacy(
        model,
        x,
        y,
        fx,
        fy,
        a,
        b,
        c,
        d,
        u,
        v,
        red,
        green,
        blue,
        waterAlpha,
        wood,
        arid,
        dread,
        blight,
        hillShade,
      );
      red = legacy[0]!;
      green = legacy[1]!;
      blue = legacy[2]!;
    } else {
      const source = model.transitions!.fields,
        la = (a / CHANNELS) * TRANSITION_CHANNELS,
        lb = (b / CHANNELS) * TRANSITION_CHANNELS,
        lc = (c / CHANNELS) * TRANSITION_CHANNELS,
        ld = (d / CHANNELS) * TRANSITION_CHANNELS;
      for (let k = 0; k < TRANSITION_CHANNELS; k++)
        transition[k] =
          (source[la + k]! * (1 - u) + source[lb + k]! * u) * (1 - v) +
          (source[lc + k]! * (1 - u) + source[ld + k]! * u) * v;
      const landscape = model.landscape!,
        materials = landscape.materials,
        wx = x + (f[6]! - 0.5) * 12,
        wy = y + (f[7]! - 0.5) * 10,
        farms = transition[6]!,
        moisture = transition[5]!,
        dry = clamp(arid * 0.75 + (f[7]! - 0.45) * 0.3);
      const l = (k: number) =>
        (landscape.fields[(a / CHANNELS) * 4 + k]! * (1 - u) +
          landscape.fields[(b / CHANNELS) * 4 + k]! * u) *
          (1 - v) +
        (landscape.fields[(c / CHANNELS) * 4 + k]! * (1 - u) +
          landscape.fields[(d / CHANNELS) * 4 + k]! * u) *
          v;
      const harsh = l(2),
        shade = l(3) * 24;
      if (materials.ground && transition[0]! > 0.001) {
        const mat = materials.ground.lowlands;
        landscapeSample(mat, (wx / 240) * mat.width, (wy / 160) * mat.height, surfaceColor);
        const strength = (0.35 + farms * 0.6) * (1 - moisture * 0.5);
        red += (surfaceColor[0]! * 0.9 + dry * 27 - red) * strength;
        green += (surfaceColor[1]! * 0.99 - dry * 9 - green) * strength;
        blue += (surfaceColor[2]! * 1.08 + dry * 12 - blue) * strength;
      }
      // Wet meadow is a ground-moisture transition, with pools reserved for
      // supported marsh interior. No new water alpha or river path is created.
      red += (76 + detail - red) * moisture * 0.2;
      green += (96 + detail - green) * moisture * 0.2;
      blue += (59 + detail - blue) * moisture * 0.2;
      let rr = red * transition[0]!,
        gg = green * transition[0]!,
        bb = blue * transition[0]!;
      if (transition[1]! > 0.001) {
        const mat = materials.ground?.woodland;
        if (mat)
          landscapeSample(mat, (wx / 132) * mat.width, (wy / 92) * mat.height, surfaceColor);
        else surfaceColor.set([83 + detail, 94 + detail, 46 + detail]);
        rr += (surfaceColor[0]! * 0.7 - dread * 11 + blight * 14) * transition[1]!;
        gg += (surfaceColor[1]! * 0.85 - dread * 14 - blight * 16) * transition[1]!;
        bb += (surfaceColor[2]! * 1.04 + dread * 2 + blight * 7) * transition[1]!;
      }
      if (transition[2]! > 0.001) {
        const mat = materials.hills;
        landscapeSample(mat, (wx / 224) * mat.width, (wy / 160) * mat.height, hillColor);
        rr += (hillColor[0]! * 0.9 + harsh * 13 + shade) * transition[2]!;
        gg += (hillColor[1]! * 0.97 - harsh * 11 + shade) * transition[2]!;
        bb += (hillColor[2]! * 1.08 + harsh * 3 + shade) * transition[2]!;
      }
      if (transition[3]! > 0.001) {
        const mat = materials.granite;
        landscapeSample(
          mat,
          ((wx + wy * 0.08) / 238) * mat.width,
          (wy / 168) * mat.height,
          rockColor,
        );
        rr += (rockColor[0]! * 0.97 + harsh * 18 + shade) * transition[3]!;
        gg += (rockColor[1]! * (0.97 - harsh * 0.14) + shade) * transition[3]!;
        bb += (rockColor[2]! * (1.05 - harsh * 0.16) + shade) * transition[3]!;
      }
      if (transition[4]! > 0.001) {
        const mat = materials.wetland!.marsh,
          sierra = materials.wetland!.sierra;
        landscapeSample(mat, (wx / 148) * mat.width, (wy / 104) * mat.height, wetColor);
        // Retain the recovered F_SWMP01 surface at a fine secondary frequency;
        // its palette/grain is supporting detail, never geographic evidence.
        landscapeSample(sierra, x * 3.1, y * 3.1, sierraColor);
        const grain = ((sierraColor[0]! + sierraColor[1]! + sierraColor[2]!) / 3 - 45) * 0.06,
          pool =
            smooth(2, 16, wetColor[2]! - wetColor[0]!) *
            smooth(2, 20, wetColor[1]! - wetColor[0]!),
          dryPool = pool * (1 - transition[7]!),
          peat = (f[7]! - 0.5) * 9;
        // Open marsh receives more ambient light than the sheltered woodland
        // reference. Keep peat dark, but let reeds and shallow water read at
        // the primary laptop scale without recolouring surrounding terrain.
        rr +=
          (wetColor[0]! * (1 - dryPool) + (66 + detail) * dryPool + grain + peat + 12) *
          transition[4]!;
        gg +=
          (wetColor[1]! * (1 - dryPool) + (82 + detail) * dryPool + grain - peat * 0.4 + 14) *
          transition[4]!;
        bb +=
          (wetColor[2]! * (1 - dryPool) + (44 + detail) * dryPool + grain + 9) * transition[4]!;
      }
      red = (rr + hillShade) * (1 - f[8]!);
      green = (gg + hillShade) * (1 - f[8]!);
      blue = (bb + hillShade) * (1 - f[8]!);
    }
    const pilot = model.pilot;
    if (
      pilot &&
      x >= pilot.x &&
      y >= pilot.y &&
      x < pilot.x + pilot.worldWidth &&
      y < pilot.y + pilot.worldHeight
    ) {
      // World-aligned illustrated relief, sampled afresh at every LOD. Existing
      // geometry supplies the inner feather; water and strategic overlays stay later.
      const lx = x - pilot.x,
        ly = y - pilot.y,
        weight = bilinear(pilot.mask, pilot.worldWidth, pilot.worldHeight, lx - 0.5, ly - 0.5),
        art = pilot.material,
        sx = clamp((lx / pilot.worldWidth) * art.width - 0.5, 0, art.width - 1),
        sy = clamp((ly / pilot.worldHeight) * art.height - 0.5, 0, art.height - 1),
        ax = Math.floor(sx),
        ay = Math.floor(sy),
        bx = Math.min(ax + 1, art.width - 1),
        by = Math.min(ay + 1, art.height - 1),
        u = sx - ax,
        v = sy - ay;
      const channel = (c: number) =>
        (art.pixels[(ay * art.width + ax) * 4 + c]! * (1 - u) +
          art.pixels[(ay * art.width + bx) * 4 + c]! * u) *
          (1 - v) +
        (art.pixels[(by * art.width + ax) * 4 + c]! * (1 - u) +
          art.pixels[(by * art.width + bx) * 4 + c]! * u) *
          v;
      red += (channel(0) * (pilot.gain?.[0] ?? 1) - red) * weight;
      green += (channel(1) * (pilot.gain?.[1] ?? 1) - green) * weight;
      blue += (channel(2) * (pilot.gain?.[2] ?? 1) - blue) * weight;
    }
    const sea = smooth(0.22, 0.6, f[5]!),
      bank = (1 - smooth(0.4, 2 + sea * 2.2, dist)) * (1 - waterAlpha);
    const dampBank = unified ? transition[5]! : 0;
    red += (115 + sea * 59 + detail - dampBank * 47 - red) * bank;
    green += (124 + sea * 28 + detail - dampBank * 39 - green) * bank;
    blue += (86 + sea * 23 + detail - dampBank * 32 - blue) * bank;
    ground[i] = red * (1 - waterAlpha) + wr * waterAlpha;
    ground[i + 1] = green * (1 - waterAlpha) + wg * waterAlpha;
    ground[i + 2] = blue * (1 - waterAlpha) + wb * waterAlpha;
    ground[i + 3] = 255;
    water[i] = wr;
    water[i + 1] = wg;
    water[i + 2] = wb;
    water[i + 3] = Math.round(waterAlpha * 255);
    if (waterAlpha > 0) waterPixels++;
  }
  for (let py = 0; py < height; py++) {
    const y = originY + (py - gutter + 0.5) / r;
    for (let px = 0; px < width; px++)
      paintPixel(originX + (px - gutter + 0.5) / r, y, (py * width + px) * 4);
  }
  return { width, height, ground, water: waterPixels ? water : null };
}

// Runtime paging
// Both RGBA planes can be present, including on an otherwise dry tile with a wet gutter.
export const terrainPageBytes = (resolution: number) =>
  (TERRAIN_TILE_SIZE * resolution + TERRAIN_GUTTER * 2) ** 2 * 8;

export function visibleTerrainPages(
  width: number,
  height: number,
  x: number,
  y: number,
  scale: number,
  viewportWidth: number,
  viewportHeight: number,
  originX = 0,
  originY = 0,
  requested = scale < 0.8 ? 0 : scale > 1.6 ? 4 : 2,
) {
  const pages: TerrainPage[] = [];
  if (!requested || scale <= 0 || viewportWidth <= 0 || viewportHeight <= 0) return pages;
  // Budget for the worst alignment at this zoom. A small pan must not repeatedly
  // switch the entire viewport between resolutions when an edge tile enters.
  const span = (world: number, viewport: number) =>
    Math.min(Math.ceil(world / TERRAIN_TILE_SIZE), Math.ceil(viewport / scale / TERRAIN_TILE_SIZE) + 1);
  const count = span(width, viewportWidth) * span(height, viewportHeight);
  let resolution = requested;
  while (count * terrainPageBytes(resolution) > TERRAIN_CACHE_BYTES) {
    if (resolution === 1) return pages;
    resolution /= 2;
  }
  const x0 = Math.max(
      Math.floor(originX / TERRAIN_TILE_SIZE),
      Math.floor(-x / scale / TERRAIN_TILE_SIZE),
    ),
    y0 = Math.max(
      Math.floor(originY / TERRAIN_TILE_SIZE),
      Math.floor(-y / scale / TERRAIN_TILE_SIZE),
    );
  const x1 = Math.min(
      Math.ceil((originX + width) / TERRAIN_TILE_SIZE),
      Math.ceil((viewportWidth - x) / scale / TERRAIN_TILE_SIZE),
    ),
    y1 = Math.min(
      Math.ceil((originY + height) / TERRAIN_TILE_SIZE),
      Math.ceil((viewportHeight - y) / scale / TERRAIN_TILE_SIZE),
    );
  for (let row = y0; row < y1; row++)
    for (let column = x0; column < x1; column++) {
      const xx = column * TERRAIN_TILE_SIZE,
        yy = row * TERRAIN_TILE_SIZE;
      pages.push({
        x: xx,
        y: yy,
        width: Math.min(TERRAIN_TILE_SIZE, originX + width - xx),
        height: Math.min(TERRAIN_TILE_SIZE, originY + height - yy),
        resolution,
      });
    }
  return pages;
}
export const terrainPageKey = (p: TerrainPage) => `${p.x}:${p.y}:${p.resolution}`;

/** One complete ground/water pair per cell. Prefer the requested material mip,
 * but keep another resident level on screen while the worker catches up. */
export function cachedTerrainPage<T>(cache: ReadonlyMap<string, T>, p: TerrainPage) {
  const cell = `${p.x}:${p.y}:`;
  return cache.get(cell + p.resolution) ?? cache.get(cell + 2) ?? cache.get(cell + 4) ?? cache.get(cell + 1);
}

export interface TerrainForecast {
  moving: boolean;
  ahead: TerrainPage[];
  focusX: number;
  focusY: number;
}

/** Visible gaps, visible upgrades, then a constrained look-ahead. During a
 * fast traverse defer the expensive upgrades until the camera settles. */
export function terrainPageQueue(
  pages: TerrainPage[],
  cache: ReadonlyMap<string, unknown>,
  bounds: Omit<TerrainPage, 'resolution'>,
  cx: number,
  cy: number,
  forecast?: TerrainForecast,
) {
  const size = TERRAIN_TILE_SIZE;
  const first = pages[0], last = pages.at(-1);
  const byDistance = (x: number, y: number) => {
    const distance = (p: TerrainPage) =>
      (p.x + p.width / 2 - x) ** 2 + (p.y + p.height / 2 - y) ** 2;
    return (a: TerrainPage, b: TerrainPage) => distance(a) - distance(b);
  };
  const nearest = byDistance(cx, cy);
  const missing: TerrainPage[] = [], refine: TerrainPage[] = [];
  for (const page of pages) {
    if (cache.has(terrainPageKey(page))) continue;
    const resident = cachedTerrainPage(cache, page);
    if (page.resolution === 4) {
      // A low-resolution substitute still needs a 2x pass during motion.
      if (!cache.has(terrainPageKey({ ...page, resolution: 2 }))) {
        (resident ? refine : missing).push({ ...page, resolution: 2 });
      }
      if (!forecast?.moving) refine.push(page);
    } else if (resident) {
      if (!forecast?.moving || !cache.has(terrainPageKey({ ...page, resolution: 4 })))
        refine.push(page);
    } else missing.push(page);
  }
  const queue = [...missing.sort(nearest), ...refine.sort((a,b) => a.resolution - b.resolution || nearest(a,b))];
  const visible = new Set(pages.map(p => p.x + ':' + p.y));
  const spare = TERRAIN_CACHE_BYTES - (first ? pages.length * terrainPageBytes(first.resolution) : 0);
  const resolution = Math.min(2, first?.resolution ?? 2);
  let budget = spare;
  const warm = (p: TerrainPage) => {
    const bytes = terrainPageBytes(p.resolution);
    const cell = p.x + ':' + p.y;
    if (budget < bytes || visible.has(cell) || cachedTerrainPage(cache, p)) return;
    visible.add(cell);
    budget -= bytes;
    queue.push(p);
  };
  if (forecast) {
    for (const p of forecast.ahead.slice().sort(byDistance(forecast.focusX, forecast.focusY)))
      warm({ ...p, resolution: Math.min(2, p.resolution) });
  }
  if (!first || !last) return queue;
  const nearby: TerrainPage[] = [];
  const add = (x: number, y: number) => {
    if (x < bounds.x || y < bounds.y || x >= bounds.x + bounds.width || y >= bounds.y + bounds.height) return;
    nearby.push({
      x, y, resolution,
      width: Math.min(size, bounds.x + bounds.width - x),
      height: Math.min(size, bounds.y + bounds.height - y),
    });
  };
  for (let x = first.x; x <= last.x; x += size) {
    add(x, first.y - size);
    add(x, last.y + size);
  }
  for (let y = first.y; y <= last.y; y += size) {
    add(first.x - size, y);
    add(last.x + size, y);
  }
  for (const page of nearby.sort(nearest)) warm(page);
  return queue;
}
