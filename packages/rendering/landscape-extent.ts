import scenery from './exterior-scenery.json';
import { insideRing } from '../core/geometry';
import { shorelineDistance, type BaseTerrainModel } from './base-terrain';
import type { TerrainAnchor, TerrainAspects } from './terrain-placement';

export interface LandscapeBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
export const anuireLandscapeBounds: LandscapeBounds = {
  x: -512,
  y: -256,
  width: 3840,
  height: 2560,
};
export function landscapeBoundsFor(
  provinces: readonly { id: string }[],
  width: number,
  height: number,
): LandscapeBounds {
  return width === 1920 && height === 2234 && provinces.some((p) => p.id === 'anuire-province-070')
    ? anuireLandscapeBounds
    : { x: 0, y: 0, width, height };
}
type Point = [number, number];
/** Scenery only. Manually interpreted from the five user-supplied World Anvil
 * Anuire v1.12 screenshots, 2026-10-28. Approximate registration to Sierra's
 * frame, not surveyed coordinates. NEVER used inside the recovered raster.
 * The AI assembled reference is explicitly excluded as coastline evidence.
 * Keep the Dauren Arm and Gulf of Coeranys open; small islands are separate rings.
 */
export const exteriorCoasts = scenery.exteriorCoasts as { id: string; ring: Point[] }[];
const woods = scenery.woods as Point[][];
const ranges = scenery.ranges as Point[][];
const marshes = scenery.marshes as Point[][];
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
// Round manual control-point corners once. This is only supplementary scenery;
// no smoothing/retracing is applied to the recovered Sierra coast or geometry.
const coastalRings = exteriorCoasts.map(({ ring }) => {
  for (let pass = 0; pass < 2; pass++) {
    const next: Point[] = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!,
        b = ring[(i + 1) % ring.length]!;
      next.push(
        [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25],
        [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75],
      );
    }
    ring = next;
  }
  return ring;
});
function segmentDistance(x: number, y: number, a: Point, b: Point) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
function lineDistance(x: number, y: number, line: Point[]) {
  let d = Infinity;
  for (let i = 1; i < line.length; i++)
    d = Math.min(d, segmentDistance(x, y, line[i - 1]!, line[i]!));
  return d;
}
export function exteriorShoreDistance(x: number, y: number) {
  let result = -Infinity;
  for (const ring of coastalRings) {
    const d = Math.min(
      lineDistance(x, y, ring),
      segmentDistance(x, y, ring[ring.length - 1]!, ring[0]!),
    );
    result = Math.max(result, insideRing(x, y, ring) ? d : -d);
  }
  return result;
}
export function exteriorTerrainAt(x: number, y: number, shoreline?: number) {
  const distance = shoreline ?? exteriorShoreDistance(x, y),
    dry = clamp(distance / 24);
  const edge = Math.max(
    ...woods.map((r) =>
      insideRing(x, y, r)
        ? Math.min(lineDistance(x, y, r), segmentDistance(x, y, r[r.length - 1]!, r[0]!))
        : 0,
    ),
  );
  const forest =
    clamp((edge - 8 - Math.sin(x * 0.035) * 12 - Math.cos(y * 0.026) * 10) / 55) * dry * 0.82;
  const ridge = Math.max(...ranges.map((r) => clamp(1 - lineDistance(x, y, r) / 75))) * dry;
  const marshEdge = Math.max(
    ...marshes.map((r) =>
      insideRing(x, y, r)
        ? Math.min(lineDistance(x, y, r), segmentDistance(x, y, r[r.length - 1]!, r[0]!))
        : 0,
    ),
  );
  const marsh = clamp(marshEdge / 48) * dry * 0.85;
  const arid = 0.12 + 0.58 * clamp((x - 2280) / 240) * clamp((y - 1360) / 240);
  return { distance, forest, ridge, marsh, arid };
}

/** Coarse supplementary fields share the existing painter and materials. Native
 * full-resolution coast distance and terrain are retained, not reprojected.
 * A short collar continues the *native* boundary before joining the manual
 * supplementary coast. This avoids a straight rectangular frame in the sea.
 */
export function extendAnuireLandscape(native: BaseTerrainModel) {
  const bounds = anuireLandscapeBounds,
    step = 8;
  const columns = Math.ceil(bounds.width / step) + 1,
    rows = Math.ceil(bounds.height / step) + 1;
  // Scan-convert the reviewed rings once, then reuse the existing linear-time
  // shore distance transform. Avoid hundreds of analytic segment distances at
  // every grid node; those are needed only for the sparse object anchors.
  const coast = new Uint8Array(columns * rows).fill(2);
  for (const ring of coastalRings)
    for (let gy = 0; gy < rows; gy++) {
      const y = bounds.y + gy * step,
        hits: number[] = [];
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!,
          b = ring[(i + 1) % ring.length]!;
        if (a[1] > y !== b[1] > y) hits.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      }
      hits.sort((a, b) => a - b);
      for (let h = 0; h + 1 < hits.length; h += 2) {
        const start = Math.max(0, Math.ceil((hits[h]! - bounds.x) / step)),
          end = Math.min(columns, Math.ceil((hits[h + 1]! - bounds.x) / step));
        coast.fill(0, gy * columns + start, gy * columns + end);
      }
    }
  const coastDistance = shorelineDistance(coast, columns, rows);
  const fields = new Float32Array(columns * rows * 11),
    distance = new Float32Array(columns * rows),
    land = new Float32Array(columns * rows * 4),
    transitions = new Float32Array(columns * rows * 8);
  for (let gy = 0; gy < rows; gy++)
    for (let gx = 0; gx < columns; gx++) {
      const x = bounds.x + gx * step,
        y = bounds.y + gy * step,
        k = gy * columns + gx,
        i = k * 11;
      // This model is sampled only outside the recovered raster. Keep its
      // boundary nodes, but avoid classifying the unused native interior.
      if (x >= step && x <= native.width - step && y >= step && y <= native.height - step) continue;
      const t = exteriorTerrainAt(x, y, coastDistance[k]! * step),
        nx = clamp(x, 0, native.width),
        ny = clamp(y, 0, native.height),
        outside = Math.hypot(x - nx, y - ny),
        mix = clamp(outside / 80),
        materialMix = clamp(outside / 32),
        fx = clamp(nx / (native.step ?? 4), 0, native.columns - 1),
        fy = clamp(ny / (native.step ?? 4), 0, native.rows - 1),
        ix = Math.floor(fx),
        iy = Math.floor(fy),
        u = fx - ix,
        v = fy - iy,
        a = iy * native.columns + ix,
        b = iy * native.columns + Math.min(ix + 1, native.columns - 1),
        c = Math.min(iy + 1, native.rows - 1) * native.columns + ix,
        d =
          Math.min(iy + 1, native.rows - 1) * native.columns + Math.min(ix + 1, native.columns - 1),
        nd =
          native.distance[
            Math.min(native.height - 1, Math.floor(ny)) * native.width +
              Math.min(native.width - 1, Math.floor(nx))
          ]!;
      const sample = (field: Float32Array, channels: number, channel: number) =>
        (field[a * channels + channel]! * (1 - u) + field[b * channels + channel]! * u) * (1 - v) +
        (field[c * channels + channel]! * (1 - u) + field[d * channels + channel]! * u) * v;
      const wave =
        (Math.sin(x * 0.023 + Math.cos(y * 0.017)) + Math.cos(y * 0.031 - x * 0.009)) * 0.12;
      distance[k] = nd * (1 - mix) + clamp(t.distance, -64, 64) * mix;
      // Match the actual boundary sample, including shade and material weights.
      // The former eight-unit inset/nearest node produced a visible rectangle.
      for (let channel = 0; channel < 11; channel++)
        fields[i + channel] = sample(native.fields, 11, channel) * (1 - mix);
      const forest = sample(native.fields, 11, 0) * (1 - materialMix) + t.forest * materialMix,
        ridge = fields[i + 1]! + t.ridge * mix;
      fields[i] = forest;
      fields[i + 1] = ridge;
      fields[i + 2]! += t.arid * mix;
      fields[i + 3]! += t.marsh * mix;
      fields[i + 5]! += Number(distance[k]! < 0) * mix;
      fields[i + 6]! += (0.5 + wave) * mix;
      fields[i + 7]! += (0.5 + wave * 0.7) * mix;
      const relief = [ridge * 0.55, ridge * 0.85, t.arid, wave * ridge];
      for (let c = 0; c < 4; c++)
        land[k * 4 + c] =
          (native.landscape ? sample(native.landscape.fields, 4, c) : relief[c]!) * (1 - mix) +
          relief[c]! * mix;
      const mountain = ridge * 0.7,
        wood = clamp((forest - 0.2) / 0.6) * (1 - mountain),
        wet = t.marsh * (1 - mountain - wood),
        total = mountain + wood + wet;
      transitions[k * 8] = 1 - total;
      transitions[k * 8 + 1] = wood;
      transitions[k * 8 + 3] = mountain;
      transitions[k * 8 + 4] = wet;
      transitions[k * 8 + 5] = t.marsh * 0.8;
      transitions[k * 8 + 7] = t.marsh;
      if (native.transitions)
        for (let c = 0; c < 8; c++)
          transitions[k * 8 + c] =
            sample(native.transitions.fields, 8, c) * (1 - materialMix) +
            transitions[k * 8 + c]! * materialMix;
    }
  native.exterior = {
    width: bounds.width,
    height: bounds.height,
    columns,
    rows,
    fields,
    distance,
    origin: [bounds.x, bounds.y],
    step,
    distanceStep: step,
    materials: native.materials,
    landscape: native.landscape
      ? {
          ...native.landscape,
          fields: land,
          slope: new Float32Array(columns * rows),
          links: 0,
          crossProvinceLinks: 0,
        }
      : undefined,
    transitions: native.landscape?.materials.wetland ? { fields: transitions } : undefined,
  };
}

export function exteriorTerrainAnchors(aspects: TerrainAspects): TerrainAnchor[] {
  const anchors: TerrainAnchor[] = [],
    b = anuireLandscapeBounds;
  for (let y = b.y + 40; y < b.y + b.height - 40; y += 48)
    for (let x = b.x + 40; x < b.x + b.width - 40; x += 48) {
      let hash = Math.imul(x + 117, 374761393) ^ Math.imul(y + 93, 668265263);
      hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
      hash = (hash ^ (hash >>> 16)) >>> 0;
      const ax = x + (hash % 29) - 14,
        ay = y + ((hash >>> 8) % 29) - 14,
        t = exteriorTerrainAt(ax, ay);
      if (ax >= 0 && ax < 1920 && ay >= 0 && ay < 2234) continue;
      if (t.distance < 55 || (t.forest < 0.4 && t.ridge < 0.6) || hash % 13 === 0) continue;
      const ridge = t.ridge > 0.6,
        variant = (hash % 4) + (ridge ? 4 : 0);
      // Fill the unsupported empty canopy collar, but retain the existing
      // mountain buffer so no new peaks intrude into Sierra's native ridges.
      if (ridge && ax > -64 && ax < 1984 && ay > -64 && ay < 2298) continue;
      anchors.push({
        x: ax,
        y: ay,
        kind: ridge ? 'ridge' : 'forest',
        width: ridge ? 78 : 70 + (hash % 26),
        heightScale: ridge ? 0.65 : 0.8,
        variant,
        aspect: (ridge ? aspects.ridge : aspects.forest)[variant],
        policy: scenery.policy,
        region: 'supplementary-landscape',
      });
    }
  return anchors;
}
