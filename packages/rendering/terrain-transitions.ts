import type { ConnectedLandscape } from './connected-terrain';
import { soften } from './connected-terrain';

export const TRANSITION_CHANNELS = 8;
// Meadow, woodland, hills, rock, marsh are a partition of unity. The remaining
// channels describe moisture, cultivation and standing-water detail, not rules.
export interface TerrainTransitions {
  fields: Float32Array;
  /** Explicit geographic coverage, independent of any administrative partition. */
  coverage?: Uint8Array;
}
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Rasterize the union of source regions, including even-odd holes/islands.
 * Inputs are geographic rings: no province count, owner, ID or campaign extent
 * is part of this interface. Future source regions can use the same fields. */
export function terrainCoverage(
  regions: { rings: readonly (readonly (readonly [number, number])[])[] }[],
  width: number,
  height: number,
) {
  const mask = new Uint8Array(width * height);
  for (const { rings } of regions) {
    const points = rings.flat();
    if (!points.length) continue;
    const top = Math.max(0, Math.ceil(Math.min(...points.map((p) => p[1])) - 0.5)),
      bottom = Math.min(height, Math.ceil(Math.max(...points.map((p) => p[1])) - 0.5));
    for (let y = top; y < bottom; y++) {
      const crossings: number[] = [],
        sy = y + 0.5;
      for (const ring of rings)
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const a = ring[i]!,
            b = ring[j]!;
          if (a[1] > sy !== b[1] > sy)
            crossings.push(a[0] + ((sy - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
        }
      crossings.sort((a, b) => a - b);
      for (let k = 0; k + 1 < crossings.length; k += 2) {
        const left = Math.max(0, Math.ceil(crossings[k]! - 0.5)),
          right = Math.min(width, Math.ceil(crossings[k + 1]! - 0.5));
        if (right > left) mask.fill(1, y * width + left, y * width + right);
      }
    }
  }
  return mask;
}

/** Bounded signed chamfer distance, negative inside the source union. All
 * administrative seams disappear before distances are measured. Empty/full
 * inputs retain their correct sign and never produce NaN/Infinity. */
export function terrainEdgeDistance(mask: Uint8Array, width: number, height: number, limit = 64) {
  const distance = new Float32Array(mask.length).fill(limit);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const k = y * width + x,
        inside = Boolean(mask[k]);
      if (
        (x && Boolean(mask[k - 1]) !== inside) ||
        (y && Boolean(mask[k - width]) !== inside) ||
        (x + 1 < width && Boolean(mask[k + 1]) !== inside) ||
        (y + 1 < height && Boolean(mask[k + width]) !== inside)
      )
        distance[k] = 0.5;
    }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const k = y * width + x;
      if (x) distance[k] = Math.min(distance[k]!, distance[k - 1]! + 1);
      if (y) distance[k] = Math.min(distance[k]!, distance[k - width]! + 1);
      if (x && y) distance[k] = Math.min(distance[k]!, distance[k - width - 1]! + Math.SQRT2);
      if (x + 1 < width && y)
        distance[k] = Math.min(distance[k]!, distance[k - width + 1]! + Math.SQRT2);
    }
  for (let y = height - 1; y >= 0; y--)
    for (let x = width - 1; x >= 0; x--) {
      const k = y * width + x;
      if (x + 1 < width) distance[k] = Math.min(distance[k]!, distance[k + 1]! + 1);
      if (y + 1 < height) distance[k] = Math.min(distance[k]!, distance[k + width]! + 1);
      if (x && y + 1 < height)
        distance[k] = Math.min(distance[k]!, distance[k + width - 1]! + Math.SQRT2);
      if (x + 1 < width && y + 1 < height)
        distance[k] = Math.min(distance[k]!, distance[k + width + 1]! + Math.SQRT2);
    }
  for (let k = 0; k < mask.length; k++) if (mask[k]) distance[k] = -distance[k]!;
  return distance;
}

/** Canopy thins on the wooded side; source-reviewed open marsh/plain remains
 * clear. Absolute coordinates scallop the feather without per-sprite seeds. */
export function canopyEdgeOpacity(distance: number, x: number, y: number) {
  if (distance <= 0) return 0;
  return smooth(0, 13, distance + Math.sin(x * 0.17 + Math.sin(y * 0.13)) * 2);
}

/** Pair-specific influence widths, normalized once on the existing world grid.
 * This consumes geographic fields, not province polygons. Water is still drawn
 * from the original shoreline distance field after the ground composition. */
export function prepareTerrainTransitions(input: {
  width: number;
  height: number;
  columns: number;
  rows: number;
  step: number;
  wetland: Uint8Array;
  coverage?: Uint8Array;
  forest: Float32Array;
  cultivation: Float32Array;
  landscape: ConnectedLandscape;
  shoreline: Float32Array;
  noise: (x: number, y: number) => number;
}): TerrainTransitions {
  const { width, height, columns, rows, step, landscape, noise } = input,
    edge = terrainEdgeDistance(input.wetland, width, height),
    woods = soften(input.forest, columns, rows, 3),
    farms = soften(input.cultivation, columns, rows, 6),
    fields = new Float32Array(columns * rows * TRANSITION_CHANNELS);
  for (let gy = 0; gy < rows; gy++)
    for (let gx = 0; gx < columns; gx++) {
      const k = gy * columns + gx,
        x = Math.min(width - 1, gx * step),
        y = Math.min(height - 1, gy * step),
        d = edge[y * width + x]!,
        hill = smooth(0.03, 0.84, landscape.fields[k * 4]!),
        rock = smooth(0.025, 0.83, landscape.fields[k * 4 + 1]!),
        // Relief has priority: no flooded steep faces from a broad marsh feather.
        slope = landscape.slope[k]!,
        low = (1 - rock * 0.95) * (1 - hill * 0.72) * (1 - smooth(0.08, 0.32, slope)),
        irregular = (noise(x / 31 + 91, y / 29 + 17) - 0.5) * 7,
        moisture = (1 - smooth(-18, 26, d + irregular)) * low,
        marsh = smooth(0.24, 0.94, moisture),
        wood = clamp(woods[k]!) * 0.9 * (1 - marsh * 0.72),
        mountain = rock * (1 - wood * 0.38),
        hills = hill * (1 - wood * 0.55) * (1 - mountain),
        remaining = (1 - mountain - hills) * (1 - wood),
        i = k * TRANSITION_CHANNELS;
      // Convex composition: no layer-order colour bias at three-way junctions.
      fields[i] = remaining * (1 - marsh);
      fields[i + 1] = wood;
      fields[i + 2] = hills * (1 - wood);
      fields[i + 3] = mountain * (1 - wood);
      fields[i + 4] = remaining * marsh;
      fields[i + 5] = moisture;
      fields[i + 6] = clamp(farms[k]!) * (1 - wood) * (1 - moisture) * (1 - hill) * (1 - rock);
      // Only native wetland interior gets open-pool detail. River proximity can
      // strengthen saturation there, but cannot invent a marsh or water route.
      const bank = 1 - smooth(2, 24, Math.abs(input.shoreline[y * width + x]!));
      fields[i + 7] = smooth(0, 10, -d) * low * (0.72 + bank * 0.15 + noise(x / 23, y / 19) * 0.13);
    }
  return { fields, coverage: input.coverage };
}
