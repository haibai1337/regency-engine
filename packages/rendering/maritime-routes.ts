import { Graphics } from 'pixi.js';
import type { MaritimeRoute } from '../core/maritime';
import type { MapView } from './types';

type Point = [number, number];
type Lane = { destination: string; path: Point[]; ship: Point };
function segments(course: Point[]) {
  return course.slice(1).map(([x, y], i) => {
    const [a, b] = course[i]!,
      dx = x - a,
      dy = y - b;
    return { a, b, dx, dy, length: Math.hypot(dx, dy) };
  });
}
function shipPosition(path: Point[]): Point {
  const legs = segments(path);
  let remaining = legs.reduce((d, l) => d + l.length, 0) * 0.46;
  for (const { a, b, dx, dy, length } of legs) {
    if (remaining <= length) return [a + (dx * remaining) / length, b + (dy * remaining) / length];
    remaining -= length;
  }
  return path[0]!;
}

/** Course graphics and their pointer targets use the same world coordinates.
 * The ink, ship and hit radius stay legible in screen pixels at close zoom. */
export class MaritimeRoutes {
  graphics = new Graphics();
  private lanes: Lane[] = [];
  private key = '';
  private zoom = 1;
  draw(routes: MaritimeRoute[] | undefined, view: MapView, zoom: number, hover: string | null) {
    if (!routes?.length) return;
    const key = [view.selected, view.marchTargets?.join(','), zoom, hover].join('|');
    if (this.key === key) return;
    this.key = key;
    this.zoom = zoom;
    this.lanes = [];
    const g = this.graphics.clear();
    for (const route of routes) {
      if (route.from !== view.selected && route.to !== view.selected) continue;
      const destination = route.from === view.selected ? route.to : route.from;
      const path = route.course,
        ship = shipPosition(path);
      this.lanes.push({ destination, path, ship });
      const active = hover === destination,
        available = view.marchTargets?.includes(destination);
      const ink = active ? 0xffde80 : available ? 0xb7f8dd : 0xf9ecc4;
      const scale = 1 / zoom;
      for (const { a, b, dx, dy, length } of segments(path)) {
        const steps = Math.max(1, Math.round((length * zoom) / 12));
        for (let i = 0; i < steps; i++) {
          const start = i / steps,
            end = (i + 0.56) / steps;
          g.moveTo(a + dx * start, b + dy * start).lineTo(a + dx * end, b + dy * end);
        }
      }
      g.stroke({ color: ink, width: (active ? 2 : 1.35) * scale, alpha: active ? 1 : 0.68 });
      const [x, y] = ship,
        unit = scale * Math.min(1, Math.max(0.53, zoom * 1.6));
      const hull = (pts: number[]) => pts.map((v, i) => (i % 2 ? y : x) + v * unit);
      const outline = { color: 0x152635, width: 1.4 * unit, join: 'round' as const };
      g.poly(hull([-11, 3, 11, 3, 6, 8, -6, 8]))
        .fill(0xb37638)
        .stroke(outline);
      g.poly(hull([-1, -11, -1, 2, -9, 2]))
        .fill(ink)
        .stroke(outline);
      g.poly(hull([1, -9, 9, 1, 1, 1]))
        .fill(ink)
        .stroke(outline);
      g.moveTo(x - 7 * unit, y + 10 * unit)
        .lineTo(x + 7 * unit, y + 10 * unit)
        .stroke({ color: ink, width: unit });
    }
  }
  hit(x: number, y: number) {
    let best = 7 / this.zoom,
      destination: string | null = null;
    for (const lane of this.lanes) {
      const [sx, sy] = lane.ship;
      if (Math.hypot(x - sx, y - sy) < 11 / this.zoom) return lane.destination;
      for (const { a, b, dx, dy, length } of segments(lane.path)) {
        const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (length * length)));
        const d = Math.hypot(x - a - dx * t, y - b - dy * t);
        if (d < best) {
          best = d;
          destination = lane.destination;
        }
      }
    }
    return destination;
  }
}
