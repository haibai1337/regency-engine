import type { Scenario } from '../core/schema';
import { insideProvince, provinceRings } from '../core/geometry';

type Province = Scenario['provinces'][number];
type Point = [number, number];
type Site = { x: number; y: number; room: number };
export type HoldingMarker = { x: number; y: number; extent: number };

// Anuire's borders follow four-unit raster cells. Measure a square footprint, including
// the edge of every hole. A diagonal edge in another scenario gets a conservative bound.
export function roomAt(p: Province, x: number, y: number) {
  if (!insideProvince(x, y, p)) return 0;
  let room = 16;
  for (const ring of provinceRings(p)) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = ring[j]!,
        [c, d] = ring[i]!;
      const dx = Math.max(Math.min(a, c) - x, x - Math.max(a, c), 0);
      const dy = Math.max(Math.min(b, d) - y, y - Math.max(b, d), 0);
      if (dx >= room || dy >= room) continue;
      if (a === c || b === d) room = Math.max(dx, dy);
      else {
        const t = Math.max(
          0,
          Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2)),
        );
        room = Math.min(room, Math.hypot(x - a - t * (c - a), y - b - t * (d - b)) / Math.SQRT2);
      }
    }
  }
  return room;
}

// One layout per province and current list of preferred positions. Panning and
// zooming only change the scale of these sprites, never their world positions.
const cache = new WeakMap<Province, { key: string; markers: HoldingMarker[] }>();
export function holdingMarkers(
  p: Province,
  preferred: Point[],
  displayRings: Point[][],
  reserved: HoldingMarker[] = [],
): HoldingMarker[] {
  if (!preferred.length) return [];
  const key = preferred.join(';') + '|' + reserved.map(m => [m.x, m.y, m.extent].join(',')).join(';');
  const saved = cache.get(p);
  if (saved?.key === key) return saved.markers;

  const displayed = { ...p, rings: displayRings };
  const sites: Site[] = [];
  const add = (x: number, y: number) => {
    const room = roomAt(p, x, y);
    if (room >= 2 && (room >= 6 || roomAt(displayed, x, y) > 1.25)) sites.push({ x, y, room });
  };
  for (const [x, y] of preferred) add(x, y);
  // Search each component separately so outlying islands do not inflate the grid.
  for (const ring of provinceRings(p)) {
    const xs = ring.map((v) => v[0]),
      ys = ring.map((v) => v[1]);
    const left = Math.min(...xs),
      right = Math.max(...xs);
    const top = Math.min(...ys),
      bottom = Math.max(...ys);
    const step = Math.min(right - left, bottom - top) < 52 ? 4 : 8;
    for (let y = top + 2; y < bottom; y += step)
      for (let x = left + 2; x < right; x += step) add(x, y);
  }

  const markers: HoldingMarker[] = [];
  for (const radius of [16, 13, 10, 8, 6, 4, 2]) {
    markers.length = 0;
    for (const [px, py] of preferred) {
      let best: Site | undefined;
      let cost = Infinity;
      for (const site of sites) {
        const { x, y, room } = site;
        if (room < radius) continue;
        // Prefer the recovered point, leaving the central garrison and counter legible.
        const central =
          Math.abs(x - p.center[0]) < radius + 9 && Math.abs(y - p.center[1] - 4) < radius + 21;
        let score = (x - px) ** 2 + (y - py) ** 2 + (central ? 625 : 0);
        // Prefer clearance from existing buildings, but never push a site off a small island.
        for (const other of reserved) {
          const gap = Math.max(Math.abs(x - other.x), Math.abs(y - other.y));
          score += 16 * Math.max(0, radius + other.extent / 2 - gap) ** 2;
        }
        if (
          score >= cost ||
          markers.some(
            (other) => Math.abs(x - other.x) < 2 * radius && Math.abs(y - other.y) < 2 * radius,
          )
        )
          continue;
        cost = score;
        best = site;
      }
      if (!best) break;
      // Leave space for the stroke and smoothing of the displayed borders.
      markers.push({ x: best.x, y: best.y, extent: 2 * radius - Math.min(4, radius) });
    }
    if (markers.length === preferred.length) break;
  }
  cache.set(p, { key, markers });
  return markers;
}
