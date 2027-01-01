import { earcut, MeshGeometry } from 'pixi.js';
import { insideProvince, insideRing, provinceRings } from '../core/geometry';
import type { Scenario } from '../core/schema';
import type { MapBorders } from './map-borders';

type Province = Scenario['provinces'][number];
export type Anchor = { x: number; y: number; seed: number };
export const fract = (x: number) => x - Math.floor(x);
export const variant = (i: number) => fract(Math.sin(i * 35.721 + 1.94) * 43758.5453);

/** Static stencil expressed as triangles. Islands inside holes get their own outer pass. */
export function magicSurface(p: Province) {
  const rings = provinceRings(p).filter(r => r.length >= 3);
  const parents = rings.map(r => rings.filter(other => other !== r && insideRing(...r[0]!, other)));
  const positions: number[] = [], indices: number[] = [];
  rings.forEach((outer, i) => {
    const depth = parents[i]!.length;
    if (depth % 2) return;
    const points = outer.flat(), holes: number[] = [];
    rings.forEach((ring, j) => {
      if (parents[j]!.length === depth + 1 && parents[j]!.includes(outer)) {
        holes.push(points.length / 2);
        points.push(...ring.flat());
      }
    });
    const offset = positions.length / 2;
    indices.push(...earcut(points, holes).map(index => index + offset));
    positions.push(...points);
  });
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

export function magicZone(p: Province) {
  const points = provinceRings(p).flat();
  const xs = points.map(a => a[0]), ys = points.map(a => a[1]);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  const cx = (left + right) / 2, cy = (top + bottom) / 2;
  const rx = Math.max(1, (right - left) / 2), ry = Math.max(1, (bottom - top) / 2);
  const motes: Anchor[] = [];
  for (let i = 0; motes.length < 60 && i < 420; i++) {
    const seed = i + cx * 3 + cy;
    const x = left + variant(seed) * rx * 2, y = top + variant(seed + 500) * ry * 2;
    if (insideProvince(x, y, p)) motes.push({ x, y, seed: variant(seed + 990) });
  }
  return { cx, cy, rx, ry, left, right, top, bottom, motes };
}
export type MagicZone = ReturnType<typeof magicZone>;

export function wardLines(lines: MapBorders['lines'], id: string, wards: ReadonlySet<string>,
  leaving: ReadonlySet<string> = new Set()) {
  // An active ward wins over a fading neighbour. Break ties once by the
  // orientation already assigned by MapBorders, independent of order dates.
  return lines.filter(({ left, right }) => {
    if (left !== id && right !== id) return false;
    const keepLeft = wards.has(left) && (!right || !wards.has(right) || !leaving.has(left) || leaving.has(right));
    return keepLeft ? left === id : right === id;
  });
}

/** The upper strip is extruded by the shader. The second lies across the base
 * and catches reflected light even on a north/south section seen edge-on. */
export function curtainGeometry(lines: MapBorders['lines']) {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [], anchors: Anchor[] = [];
  for (const { points, closed } of lines) {
    const n = points.length / 2;
    if (n < 2) continue;
    let length = 0, next = 7 + variant(points[0]! + 3 * points[1]!) * 13;
    for (let i = 0; i < n + Number(closed); i++) {
      const current = i % n, prior = current ? current - 1 : closed ? n - 1 : 0;
      const after = current + 1 === n ? closed ? 0 : current : current + 1;
      const x = points[current * 2]!, y = points[current * 2 + 1]!;
      const ax = points[prior * 2]!, ay = points[prior * 2 + 1]!;
      const dx = points[after * 2]! - ax, dy = points[after * 2 + 1]! - ay;
      const w = 7 / (Math.hypot(dx, dy) || 1);
      const step = i ? Math.hypot(x - ax, y - ay) : 0;
      while (next < length + step) {
        const t = (next - length) / step;
        const seed = variant(next + points[0]!);
        anchors.push({ x: ax + (x - ax) * t, y: ay + (y - ay) * t, seed });
        next += 12 + seed * 9;
      }
      length += step;
      const k = positions.length / 2;
      positions.push(x, y, x, y, x - dy * w, y + dx * w, x + dy * w, y - dx * w);
      uvs.push(length, 0, length, 1, length, -1, length, -3);
      if (i) {
        for (const a of [k - 4, k - 2]) indices.push(a, a + 1, a + 4, a + 4, a + 1, a + 5);
      }
    }
  }
  const geometry = new MeshGeometry({
    positions: new Float32Array(positions), uvs: new Float32Array(uvs), indices: new Uint32Array(indices),
  });
  return { geometry, anchors };
}
