import scenery from './exterior-scenery.json';
import { insideRing } from '../core/geometry';
import { terrainCoverage } from './terrain-transitions';
import { noise, type BaseTerrainModel } from './base-terrain';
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
    ? provinces.some((p) => p.id === 'mieres-seaward')
      ? { ...anuireLandscapeBounds, height: anuireLandscapeBounds.height + 256 }
      : anuireLandscapeBounds
    : { x: 0, y: 0, width, height };
}
type Point = [number, number];
/** Registered to LGMAP, in world units. The long closing segments run behind
 * the native frame or beyond the camera. See docs/systems/MAP.md for sources. */
export const exteriorCoasts = scenery.exteriorCoasts as { id: string; ring: Point[] }[];
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

// A single light corner cut keeps the narrow necks and skerries. Never round
// the Sierra rings. River endpoints stay pinned at mouths and junctions.
function round(points: Point[], closed: boolean) {
  const result: Point[] = closed ? [] : [points[0]!];
  for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
    const [x, y] = points[i]!,
      [u, v] = points[(i + 1) % points.length]!;
    result.push([x + (u - x) * 0.18, y + (v - y) * 0.18], [u + (x - u) * 0.18, v + (y - v) * 0.18]);
  }
  if (!closed) result.push(points[points.length - 1]!);
  return result;
}
function bounded(points: Point[]) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  return {
    points,
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}
type Shape = ReturnType<typeof bounded>;
const coasts = exteriorCoasts.map((c) => bounded(round(c.ring, true)));
const lakes = scenery.lakes.map((c) => bounded(round(c.ring as Point[], true)));
const rivers = scenery.rivers.map((c) => ({
  ...bounded(round(c.line as Point[], false)),
  radius: c.radius,
}));
const woods = (scenery.woods as Point[][]).map(bounded);
const ranges = (scenery.ranges as Point[][]).map(bounded);
const hills = (scenery.hills as Point[][]).map(bounded);
const marshes = (scenery.marshes as Point[][]).map(bounded);

function near(x: number, y: number, s: Shape, padding = 0) {
  return (
    x >= s.left - padding &&
    x <= s.right + padding &&
    y >= s.top - padding &&
    y <= s.bottom + padding
  );
}
function segmentSquared(x: number, y: number, a: Point, b: Point) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1));
  return (x - a[0] - t * dx) ** 2 + (y - a[1] - t * dy) ** 2;
}
function distanceTo(x: number, y: number, s: Shape, closed = true) {
  const line = s.points;
  let d = closed ? segmentSquared(x, y, line[line.length - 1]!, line[0]!) : Infinity;
  for (let i = 1; i < line.length; i++)
    d = Math.min(d, segmentSquared(x, y, line[i - 1]!, line[i]!));
  return Math.sqrt(d);
}
function interiorDepth(x: number, y: number, shapes: Shape[]) {
  let depth = 0;
  for (const s of shapes)
    if (near(x, y, s) && insideRing(x, y, s.points)) depth = Math.max(depth, distanceTo(x, y, s));
  return depth;
}

// Object footprints need uncapped clearances from the same shapes used
// by the page painter, including the banks of every river.
export function exteriorShoreDistance(x: number, y: number) {
  let land = -Infinity;
  for (const s of coasts) {
    if (!near(x, y, s, Math.max(0, -land))) continue;
    const d = distanceTo(x, y, s);
    land = Math.max(land, insideRing(x, y, s.points) ? d : -d);
  }
  if (land <= 0) return land;
  for (const s of lakes) {
    if (!near(x, y, s, land)) continue;
    const d = distanceTo(x, y, s);
    land = Math.min(land, insideRing(x, y, s.points) ? -d : d);
  }
  for (const r of rivers)
    if (near(x, y, r, land + r.radius))
      land = Math.min(land, distanceTo(x, y, r, false) - r.radius);
  return land;
}

export function exteriorTerrainAt(x: number, y: number, shoreline?: number) {
  const distance = shoreline ?? exteriorShoreDistance(x, y),
    dry = clamp(distance / 18);
  if (!dry) return { distance, forest: 0, ridge: 0, hill: 0, marsh: 0, arid: 0 };
  const edge = interiorDepth(x, y, woods),
    variation = noise(x / 49, y / 63) - 0.5;
  let ridge = 0;
  for (const s of ranges) {
    const radius = 52 + variation * 20;
    if (near(x, y, s, radius)) ridge = Math.max(ridge, 1 - distanceTo(x, y, s, false) / radius);
  }
  ridge *= dry;
  const hill = clamp(interiorDepth(x, y, hills) / 37) * dry;
  const marsh = clamp(interiorDepth(x, y, marshes) / 30) * dry * (1 - ridge);
  const forest = clamp((edge - 3 - variation * 22) / 32) * dry * 0.92 * (1 - marsh);
  const arid =
    (0.08 +
      0.7 * clamp((x - 1900) / 290) * clamp((y - 1120 + variation * 80) / 280) +
      0.18 * clamp((y - 1690) / 320) * clamp((200 - x) / 200)) *
    (1 - marsh) *
    (1 - forest);
  return { distance, forest, ridge, hill, marsh, arid };
}

/** Continue the original map's stipple across the playable east bank.
 * The samples are small unlabelled sea, soil and wood swatches inside LGMAP.
 * The shared exterior shoreline and woods decide where to use each material.
 * Fade only beyond the new playing area into the wider landscape. */
export function originalBayMargin(source: CanvasImageSource) {
  const top = 260, width = 384, height = 800, step = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(source, 1536, top, width, height, 0, 0, width, height);
  const samples = ctx.getImageData(0, 0, width, height).data;
  const out = ctx.createImageData(width, height);
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const {distance,forest} = exteriorTerrainAt(1920 + x + 1, top + y + 1);
      const water = distance < 0;
      const alpha = clamp(Math.min(width - x, y, height - y) / 190);
      const wood = forest > 0 && noise(x / 8, y / 9) < forest;
      const u = wood ? 1536 : 1824;
      const v = water ? 480 : wood ? 728 : top + y < 730 ? 652 : 740;
      for (let j = 0; j < step; j++) for (let i = 0; i < step; i++) {
        // Exclude the dark rightmost frame pixel from every repeat.
        const sx = u - 1536 + 91 - ((x + i) % 92);
        const sy = v - top + ((y + j) % 64);
        const src = (sy * width + sx) * 4, dst = ((y + j) * width + x + i) * 4;
        const shade = Math.abs(distance) < 1.5 ? 0.75 : 1;
        for (let k = 0; k < 3; k++) out.data[dst + k] = samples[src + k]! * shade;
        out.data[dst + 3] = 255 * alpha;
      }
    }
  }
  ctx.putImageData(out, 0, 0);
  return { canvas, top };
}

const shoreStep = 2;
function exteriorWater(native: BaseTerrainModel, bounds: LandscapeBounds) {
  const columns = Math.ceil(bounds.width / shoreStep) + 1,
    rows = Math.ceil(bounds.height / shoreStep) + 1;
  // terrainCoverage samples pixel centres. Register these samples exactly on
  // world grid nodes, including the last node at each camera limit.
  const grid = (x: number, y: number): Point => [
    (x - bounds.x) / shoreStep,
    (y - bounds.y) / shoreStep,
  ];
  const project = (s: Shape) => ({
    rings: [
      s.points.map(([x, y]): Point => {
        const [gx, gy] = grid(x, y);
        return [gx + 0.5, gy + 0.5];
      }),
    ],
  });
  const land = terrainCoverage(coasts.map(project), columns, rows);
  const inland = terrainCoverage(lakes.map(project), columns, rows);
  for (let i = 0; i < land.length; i++) if (inland[i]) land[i] = 0;
  // A binary distance transform visibly terraces oblique banks at high
  // zoom. Keep the fractional distance to each segment, bounded beyond the
  // 24-unit shallows and 18-unit material falloff. Sample only nearby nodes.
  const limit = 32;
  const distance = new Float32Array(land.length).fill(limit);
  function trace(points: Point[], closed: boolean, radius = 0) {
    const padding = limit + radius;
    for (let i = closed ? 0 : 1; i < points.length; i++) {
      const a = points[i ? i - 1 : points.length - 1]!,
        b = points[i]!;
      const [left, top] = grid(Math.min(a[0], b[0]) - padding, Math.min(a[1], b[1]) - padding);
      const [right, bottom] = grid(Math.max(a[0], b[0]) + padding, Math.max(a[1], b[1]) + padding);
      for (let y = Math.max(0, Math.ceil(top)); y <= Math.min(rows - 1, bottom); y++)
        for (let x = Math.max(0, Math.ceil(left)); x <= Math.min(columns - 1, right); x++) {
          const k = y * columns + x;
          const d =
            Math.sqrt(segmentSquared(bounds.x + x * shoreStep, bounds.y + y * shoreStep, a, b)) -
            radius;
          if (d < distance[k]!) distance[k] = d;
        }
    }
  }
  for (const s of [...coasts, ...lakes]) trace(s.points, true);
  for (let i = 0; i < distance.length; i++) if (!land[i]) distance[i]! *= -1;
  // Union each channel with water. An estuary cannot create a dry lip where
  // the centreline crosses the coastline or enters a lake.
  for (const river of rivers) trace(river.points, false, river.radius);
  // Lock the join to the actual edge. Beyond the short collar even narrow
  // straits use their own sign, independent of distant native shoals.
  const collar = 12;
  for (let gy = 0; gy < rows; gy++) {
    const y = bounds.y + gy * shoreStep,
      ny = clamp(y, 0, native.height);
    if (Math.abs(y - ny) > collar) continue;
    for (let gx = 0; gx < columns; gx++) {
      const x = bounds.x + gx * shoreStep;
      if (
        x < -collar ||
        x > native.width + collar ||
        (x > 0 && x < native.width && y > 0 && y < native.height)
      )
        continue;
      const nx = clamp(x, 0, native.width),
        t = clamp(Math.hypot(x - nx, y - ny) / collar);
      const k = gy * columns + gx;
      const nd =
        native.distance[
          Math.min(ny, native.height - 1) * native.width + Math.min(nx, native.width - 1)
        ]!;
      distance[k] = nd + (distance[k]! - nd) * t * t * (3 - 2 * t);
    }
  }
  return { distance, columns, rows };
}

export function extendAnuireLandscape(native: BaseTerrainModel, bounds = anuireLandscapeBounds) {
  const step = 8;
  const columns = Math.ceil(bounds.width / step) + 1,
    rows = Math.ceil(bounds.height / step) + 1;
  const shore = exteriorWater(native, bounds);
  const fields = new Float32Array(columns * rows * 11),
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
      const t = exteriorTerrainAt(
          x,
          y,
          shore.distance[(gy * shore.columns + gx) * (step / shoreStep)]!,
        ),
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
          Math.min(iy + 1, native.rows - 1) * native.columns + Math.min(ix + 1, native.columns - 1);
      const sample = (field: Float32Array, channels: number, channel: number) =>
        (field[a * channels + channel]! * (1 - u) + field[b * channels + channel]! * u) * (1 - v) +
        (field[c * channels + channel]! * (1 - u) + field[d * channels + channel]! * u) * v;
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
      fields[i + 5]! += Number(t.distance < 0) * mix;
      fields[i + 4]! += t.hill * mix;
      // Use the same world-space frequencies and NW lighting as native ground.
      fields[i + 6]! += (noise(x / 48, y / 48) * 0.7 + noise(x / 19, y / 19) * 0.3) * mix;
      fields[i + 7]! += noise(x / 77 + 13, y / 77 + 37) * mix;
      const relief = [t.hill, t.ridge, t.arid, 0];
      for (let c = 0; c < 4; c++)
        land[k * 4 + c] =
          (native.landscape ? sample(native.landscape.fields, 4, c) : relief[c]!) * (1 - mix) +
          relief[c]! * mix;
      const mountain = ridge * 0.7,
        wood = clamp((forest - 0.2) / 0.6) * (1 - mountain),
        hill = t.hill * (1 - mountain - wood),
        wet = t.marsh * (1 - mountain - wood - hill),
        total = mountain + wood + hill + wet;
      transitions[k * 8] = 1 - total;
      transitions[k * 8 + 1] = wood;
      transitions[k * 8 + 2] = hill;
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
  if (native.landscape) {
    const heightAt = (k: number) => land[k * 4 + 1]! + land[k * 4]! * 0.35;
    for (let y = 1; y < rows - 1; y++)
      for (let x = 1; x < columns - 1; x++) {
        const k = y * columns + x;
        const outside = Math.max(
          -bounds.x - x * step,
          -bounds.y - y * step,
          bounds.x + x * step - native.width,
          bounds.y + y * step - native.height,
        );
        if (outside <= 0) continue;
        const slope =
          heightAt(k + 1) - heightAt(k - 1) + heightAt(k + columns) - heightAt(k - columns);
        land[k * 4 + 3]! += clamp(slope * 1.4, -1, 1) * clamp(outside / 80);
      }
  }
  native.exterior = {
    width: bounds.width,
    height: bounds.height,
    columns,
    rows,
    fields,
    distance: shore.distance,
    distanceColumns: shore.columns,
    distanceRows: shore.rows,
    origin: [bounds.x, bounds.y],
    step,
    distanceStep: shoreStep,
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

export function exteriorTerrainAnchors(
  aspects: TerrainAspects,
  b = anuireLandscapeBounds,
): TerrainAnchor[] {
  const anchors: TerrainAnchor[] = [];
  for (let y = b.y + 40; y < b.y + b.height - 40; y += 48)
    for (let x = b.x + 40; x < b.x + b.width - 40; x += 48) {
      let hash = Math.imul(x + 117, 374761393) ^ Math.imul(y + 93, 668265263);
      hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
      hash = (hash ^ (hash >>> 16)) >>> 0;
      const ax = x + (hash % 29) - 14,
        ay = y + ((hash >>> 8) % 29) - 14;
      const outside = Math.max(-ax, ax - 1920, -ay, ay - 2234);
      if (outside < 25 || hash % 13 === 0) continue;
      const t = exteriorTerrainAt(ax, ay);
      const ridge = t.ridge > 0.48;
      if (!ridge && t.forest < 0.36) continue;
      const variant = ridge ? 4 + (hash % 4) : hash % 12;
      const aspect = (ridge ? aspects.ridge : aspects.forest)[variant] ?? 0.85;
      const heightScale = ridge ? 0.65 : 0.8;
      // Bound the entire sprite against the shore (including rivers) and
      // Sierra. Allow for the final shore grid and the native collar.
      const radius = Math.hypot(0.5, (ridge ? 0.52 : 0.64) * aspect * heightScale);
      const width = Math.min(
        ridge ? 78 : 70 + (hash % 26),
        Math.min(t.distance - 3, outside - 12) / radius,
      );
      if (width < (ridge ? 62 : 28)) continue;
      anchors.push({
        x: ax,
        y: ay,
        kind: ridge ? 'ridge' : 'forest',
        width,
        heightScale,
        variant,
        aspect,
        policy: scenery.policy,
        region: 'supplementary-landscape',
      });
    }
  return anchors;
}
