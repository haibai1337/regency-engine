import type { Scenario } from '../core/schema';
import { insideProvince, provinceRings } from '../core/geometry';
import { terrainCoverage } from './terrain-transitions';

type Province = Scenario['provinces'][number];
type Anchor = { x: number; y: number; distance: number };

// Match the native province grid. An empty rim keeps four-way neighbours
// on the same row and separates islands that only touch at a corner.
const step = 4;
export function realmLabelLayout(owned: Province[]) {
  if (!owned.length) return;
  const points = owned.flatMap((p) => provinceRings(p).flat());
  const xs = points.map(([x]) => x),
    ys = points.map(([, y]) => y);
  const left = Math.min(...xs) - step,
    top = Math.min(...ys) - step;
  const cols = Math.ceil((Math.max(...xs) - left) / step) + 1;
  const rows = Math.ceil((Math.max(...ys) - top) / step) + 1;
  const mask = terrainCoverage(
    owned.map((p) => ({
      rings: provinceRings(p).map((ring) =>
        ring.map(([x, y]): [number, number] => [(x - left) / step, (y - top) / step]),
      ),
    })),
    cols,
    rows,
  );

  // Sum the union, with province seams removed and holes still empty.
  // This also gives constant-time coverage of the measured title at any zoom.
  const sums = new Uint32Array(mask.length);
  for (let y = 1; y < rows; y++) {
    let count = 0;
    for (let i = y * cols + 1; i < (y + 1) * cols; i++) {
      count += mask[i]!;
      sums[i] = sums[i - cols]! + count;
    }
  }
  const area = sums.at(-1)! * step * step;
  const at = (col: number, row: number) =>
    sums[Math.max(0, Math.min(row, rows - 1)) * cols + Math.max(0, Math.min(col, cols - 1))]!;
  function coverage(x: number, y: number, width: number, height: number) {
    const l = Math.floor((x - left - width / 2) / step) - 1;
    const r = Math.ceil((x - left + width / 2) / step) - 1;
    const t = Math.floor((y - top - height / 2) / step) - 1;
    const b = Math.ceil((y - top + height / 2) / step) - 1;
    return (at(r, b) - at(l, b) - at(r, t) + at(l, t)) / ((r - l) * (b - t));
  }

  // Search outward from each landmass's area centroid. Only owned cells
  // are candidates, even when the centroid itself falls in a bay or enclave.
  const parts: { size: number; anchors: Anchor[] }[] = [];
  for (let seed = 0; seed < mask.length; seed++) {
    if (!mask[seed]) continue;
    const cells = [seed];
    mask[seed] = 0;
    let cx = 0,
      cy = 0;
    for (const i of cells) {
      cx += i % cols;
      cy += Math.floor(i / cols);
      for (const next of [i - 1, i + 1, i - cols, i + cols]) {
        if (!mask[next]) continue;
        mask[next] = 0;
        cells.push(next);
      }
    }
    cx /= cells.length;
    cy /= cells.length;
    // Keep the search local. A sliver at the edge of the viewport shouldn't
    // drag the title away from its realm. Start at the closest owned cell so
    // even a crescent with its centre in the sea has a usable search area.
    const radius = Math.sqrt(cells.length) * step * 0.3;
    let nearest = Infinity;
    const candidates: Anchor[] = [];
    for (const i of cells) {
      const col = i % cols,
        row = Math.floor(i / cols);
      const distance = Math.hypot(col - cx, row - cy) * step;
      if (distance > nearest + radius) continue;
      if (distance >= nearest && distance > 36 && (col % 2 || row % 2)) continue;
      nearest = Math.min(nearest, distance);
      candidates.push({ x: left + (col + 0.5) * step, y: top + (row + 0.5) * step, distance });
    }
    const anchors = candidates.filter((a) => a.distance <= nearest + radius);
    anchors.sort((a, b) => a.distance - b.distance);
    parts.push({ size: cells.length, anchors });
  }
  // Non-raster scenarios may have provinces smaller than one sample.
  if (!area) {
    for (const p of owned) {
      const [x, y] = p.center;
      if (insideProvince(x, y, p)) parts.push({ size: 0, anchors: [{ x, y, distance: 0 }] });
    }
  }
  parts.sort((a, b) => b.size - a.size);
  return { area, parts, coverage };
}

export type RealmLabelLayout = NonNullable<ReturnType<typeof realmLabelLayout>>;

// Ordinary Anuire realms span roughly 280 world units at equal width and
// height. Grow with linear extent above that, capped for late-game empires.
export function realmFontSize(base: number, area: number) {
  const growth = Math.max(0, Math.min(0.8, (Math.sqrt(area) - 280) / 450));
  return Math.round(base * (1 + growth));
}

export function realmLabelPosition(
  layout: RealmLabelLayout,
  zoom: number,
  base: number,
  pixels: number,
  width: number,
  height: number,
  collisionCost: (x: number, y: number, w: number, h: number) => number,
) {
  const sizes = [pixels];
  if (pixels - base >= 4) sizes.push(Math.round((pixels + base) / 2));
  if (pixels > base) sizes.push(base);
  for (const part of layout.parts) {
    let best: { x: number; y: number; scale: number } | undefined;
    let cost = Infinity;
    for (const { x, y, distance } of part.anchors) {
      if (distance * zoom >= cost) break;
      for (const size of sizes) {
        const scale = size / pixels,
          w = width * scale,
          h = height * scale;
        // A slightly smaller title near the centre beats a large one at the frontier.
        const score = distance * zoom + (pixels - size) * 4;
        if (score >= cost) continue;
        const covered = layout.coverage(x, y, w / zoom, h / zoom);
        if (size > base && covered < 1) continue;
        const placement = score + (1 - covered) * w;
        if (placement >= cost) continue;
        const total = placement + collisionCost(x, y, w, h);
        if (total >= cost) continue;
        best = { x, y, scale };
        cost = total;
      }
    }
    if (best) return best;
  }
}
