import { BinaryReader } from './binary.ts';
import type { BattlefieldWad, MapPoint } from './battlefield.ts';

/** Neutral classic BSP records; raw IDs/offsets survive conversion. No Doom special dispatch. */
export function decodeSceneBsp(wad: BattlefieldWad, bytes: Uint8Array) {
  const r = new BinaryReader(bytes);
  function records<T>(name: string, stride: number, read: (p: number, id: number) => T) {
    const lump = wad.lumps.find((l) => l.name === name)!;
    if (lump.bytes % stride || lump.bytes / stride > 8192)
      throw Error(`Unsupported ${name} bounds`);
    return Array.from({ length: lump.bytes / stride }, (_, id) =>
      read(lump.offset + id * stride, id),
    );
  }
  const segs = records('SEGS', 12, (p, id) => ({
    id,
    offset: p,
    start: r.u16(p),
    end: r.u16(p + 2),
    angle: r.i16(p + 4),
    line: r.u16(p + 6),
    side: r.u16(p + 8),
    distance: r.i16(p + 10),
  }));
  const subsectors = records('SSECTORS', 4, (p, id) => ({
    id,
    offset: p,
    count: r.u16(p),
    first: r.u16(p + 2),
  }));
  const nodes = records('NODES', 28, (p, id) => ({
    id,
    offset: p,
    x: r.i16(p),
    y: r.i16(p + 2),
    dx: r.i16(p + 4),
    dy: r.i16(p + 6),
    boxes: Array.from({ length: 8 }, (_, i) => r.i16(p + 8 + i * 2)),
    children: [r.u16(p + 24), r.u16(p + 26)],
  }));
  if (
    !nodes.length ||
    !subsectors.length ||
    segs.some(
      (s) =>
        !wad.vertices[s.start] ||
        !wad.vertices[s.end] ||
        !wad.lines[s.line] ||
        s.side > 1 ||
        !wad.sides[s.side ? wad.lines[s.line]!.back : wad.lines[s.line]!.front],
    ) ||
    subsectors.some((s) => !s.count || s.first + s.count > segs.length) ||
    nodes.some(
      (n) =>
        (!n.dx && !n.dy) ||
        n.children.some((c) => (c & 0x8000 ? !subsectors[c & 0x7fff] : c >= n.id)),
    )
  )
    throw Error('Invalid BSP record reference or topology');
  return { segs, subsectors, nodes };
}
export type SceneBsp = ReturnType<typeof decodeSceneBsp>;
export const cross = (a: MapPoint, b: MapPoint, p: MapPoint) =>
  (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

function clip(poly: MapPoint[], a: MapPoint, b: MapPoint, right: boolean) {
  const out: MapPoint[] = [];
  const value = (p: MapPoint) => cross(a, b, p) * (right ? -1 : 1);
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!,
      q = poly[(i + 1) % poly.length]!,
      u = value(p),
      v = value(q);
    if (u >= -1e-7) out.push(p);
    if ((u < 0 && v > 0) || (u > 0 && v < 0)) {
      const t = u / (u - v);
      out.push({ x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) });
    }
  }
  return out.filter((p, i) => !i || Math.hypot(p.x - out[i - 1]!.x, p.y - out[i - 1]!.y) > 1e-6);
}
/** Clip native BSP half-planes and oriented leaf walls. Handles touching sector rings. */
export function sceneCells(wad: BattlefieldWad, bsp: SceneBsp) {
  const xs = wad.vertices.map((p) => p.x),
    ys = wad.vertices.map((p) => p.y);
  const rectangle = [
    { x: Math.min(...xs) - 1, y: Math.min(...ys) - 1 },
    { x: Math.max(...xs) + 1, y: Math.min(...ys) - 1 },
    { x: Math.max(...xs) + 1, y: Math.max(...ys) + 1 },
    { x: Math.min(...xs) - 1, y: Math.max(...ys) + 1 },
  ];
  const cells: { id: number; sector: number; points: MapPoint[] }[] = [];
  const visit = (child: number, polygon: MapPoint[], depth: number) => {
    if (depth > 256) throw Error('BSP depth exceeds scene budget');
    if (child & 0x8000) {
      const ss = bsp.subsectors[child & 0x7fff]!,
        segs = bsp.segs.slice(ss.first, ss.first + ss.count),
        first = segs[0]!,
        line = wad.lines[first.line]!;
      for (const seg of segs)
        polygon = clip(polygon, wad.vertices[seg.start]!, wad.vertices[seg.end]!, true);
      if (polygon.length >= 3)
        cells.push({
          id: ss.id,
          sector: wad.sides[first.side ? line.back : line.front]!.sector,
          points: polygon,
        });
    } else {
      const node = bsp.nodes[child]!,
        a = { x: node.x, y: node.y },
        b = { x: node.x + node.dx, y: node.y + node.dy };
      visit(node.children[0]!, clip(polygon, a, b, true), depth + 1);
      visit(node.children[1]!, clip(polygon, a, b, false), depth + 1);
    }
  };
  visit(bsp.nodes.length - 1, rectangle, 0);
  if (!cells.length) throw Error('BSP produced no original floor cells');
  return cells;
}
export function pointInConvex(p: MapPoint, points: MapPoint[]) {
  let positive = false,
    negative = false;
  for (let i = 0; i < points.length; i++) {
    const c = cross(points[i]!, points[(i + 1) % points.length]!, p);
    positive ||= c > 1e-5;
    negative ||= c < -1e-5;
  }
  return !(positive && negative);
}
export function pointSegmentDistance(p: MapPoint, a: MapPoint, b: MapPoint) {
  const length = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  const t = length
    ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / length))
    : 0;
  return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
}
