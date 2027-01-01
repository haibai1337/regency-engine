import { Graphics } from 'pixi.js';
import type { Scenario } from '../core/schema';

type Province = Pick<Scenario['provinces'][number], 'id' | 'rings' | 'polygon'>;
type Point = [number, number];
interface Vertex {
  position: Point;
  edges: Edge[];
  fixed: boolean;
}
interface Edge {
  a: Vertex;
  b: Vertex;
  left: string;
  right?: string;
  used: boolean;
}
interface Border {
  left: string;
  right?: string;
  points: number[];
  closed: boolean;
}
type WarState = {
  treaties: readonly { a: string; b: string; kind: string }[];
  warDeclarations?: readonly { actor: string; target: string }[];
};

// Sample the actual painted frontier. Prefer its length-weighted centre,
// but keep alternatives on the line for busy crossings and divided realms.
function frontierPoints(lines: Border[]) {
  const points: Point[] = [];
  let x = 0,
    y = 0,
    length = 0;
  for (const { points: path, closed } of lines) {
    for (let i = 0; i < path.length - (closed ? 0 : 2); i += 2) {
      const j = (i + 2) % path.length;
      const ax = path[i]!,
        ay = path[i + 1]!,
        dx = path[j]! - ax,
        dy = path[j + 1]! - ay;
      const span = Math.hypot(dx, dy),
        count = Math.ceil(span / 8);
      x += (ax + dx / 2) * span;
      y += (ay + dy / 2) * span;
      length += span;
      for (let k = 0; k < count; k++) {
        const t = (k + 0.5) / count;
        points.push([ax + t * dx, ay + t * dy]);
      }
    }
  }
  x /= length;
  y /= length;
  const distance = ([u, v]: Point) => (u - x) ** 2 + (v - y) ** 2;
  return points.sort((a, b) => distance(a) - distance(b));
}
const other = (edge: Edge, vertex: Vertex) => (edge.a === vertex ? edge.b : edge.a);

/** Recovered rings are runs of 4-unit cells. Split at cell boundaries first:
 * a T junction in the middle of one run can be an endpoint on the other side.
 * The graph is presentation-only. Hit testing still uses the source rings. */
export function mapBorderGeometry(provinces: readonly Province[]) {
  const vertices = new Map<string, Vertex>();
  const outlines = new Map<string, Vertex[][]>();
  const vertexAt = (x: number, y: number) => {
    const key = x + ',' + y;
    let vertex = vertices.get(key);
    if (!vertex) {
      vertex = { position: [x, y], edges: [], fixed: false };
      vertices.set(key, vertex);
    }
    return vertex;
  };
  for (const province of provinces) {
    const rings = [];
    for (const ring of province.rings ?? [province.polygon]) {
      const points: Vertex[] = [];
      for (let i = 0; i < ring.length; i++) {
        const [x, y] = ring[i]!;
        const [endX, endY] = ring[(i + 1) % ring.length]!;
        const dx = endX - x,
          dy = endY - y;
        if (!dx && !dy) continue;
        // Keep arbitrary non-raster scenario outlines intact.
        const grid = !(dx && dy) && !(x % 4 || y % 4 || dx % 4 || dy % 4);
        const count = grid ? (Math.abs(dx) + Math.abs(dy)) / 4 : 1;
        let a = vertexAt(x, y);
        for (let step = 1; step <= count; step++) {
          const b =
            step === count
              ? vertexAt(endX, endY)
              : vertexAt(x + (dx * step) / count, y + (dy * step) / count);
          if (!grid) a.fixed = b.fixed = true;
          points.push(a);
          const existing = a.edges.find((edge) => other(edge, a) === b);
          if (existing) existing.right = province.id;
          else {
            const edge = { a, b, left: province.id, used: false };
            a.edges.push(edge);
            b.edges.push(edge);
          }
          a = b;
        }
      }
      if (points.length <= 4) for (const v of points) v.fixed = true;
      rings.push(points);
    }
    outlines.set(province.id, rings);
  }

  // Two symmetric binomial passes round raster steps. Shared vertices move
  // only once per pass. Junctions and single-cell islands/holes stay pinned.
  const mobile = [...vertices.values()].filter((v) => !v.fixed && v.edges.length === 2);
  for (let pass = 0; pass < 2; pass++) {
    const next = mobile.map((v): Point => {
      const [x, y] = v.position;
      const [ax, ay] = other(v.edges[0]!, v).position;
      const [bx, by] = other(v.edges[1]!, v).position;
      return [(ax + 2 * x + bx) / 4, (ay + 2 * y + by) / 4];
    });
    mobile.forEach((v, i) => {
      v.position = next[i]!;
    });
  }
  const redundant = new Set<Vertex>();
  for (const v of mobile) {
    const [x, y] = v.position;
    const [ax, ay] = other(v.edges[0]!, v).position;
    const [bx, by] = other(v.edges[1]!, v).position;
    if ((ax - x) * (by - y) === (ay - y) * (bx - x)) redundant.add(v);
  }
  const rings = new Map<string, Point[][]>();
  for (const [id, parts] of outlines)
    rings.set(
      id,
      parts.map((part) => part.filter((v) => !redundant.has(v)).map((v) => v.position)),
    );

  // Trace each shared line once between junctions, then any detached loops.
  const borders: Border[] = [];
  function trace(start: Vertex) {
    for (const first of start.edges) {
      if (first.used) continue;
      let vertex = start,
        edge = first;
      const points = [...vertex.position];
      do {
        edge.used = true;
        vertex = other(edge, vertex);
        if (vertex === start) break;
        if (!redundant.has(vertex)) points.push(...vertex.position);
        if (vertex.edges.length !== 2) break;
        edge = vertex.edges[0] === edge ? vertex.edges[1]! : vertex.edges[0]!;
      } while (!edge.used);
      borders.push({ left: first.left, right: first.right, points, closed: vertex === start });
    }
  }
  for (const v of vertices.values()) if (v.edges.length !== 2) trace(v);
  for (const v of vertices.values()) if (!redundant.has(v)) trace(v);
  return { borders, rings };
}

/** Cached line work above province fills. Camera translation and changes to
 * military control, forts or holdings never rebuild the stroke geometry. */
export class MapBorders {
  readonly graphics = new Graphics();
  private geometry!: ReturnType<typeof mapBorderGeometry>;
  private owners = new Map<string, string>();
  private playerRealm = '';
  private level = NaN;

  init(provinces: readonly Province[]) {
    this.geometry = mapBorderGeometry(provinces);
  }
  rings(id: string) {
    return this.geometry.rings.get(id)!;
  }
  get lines() {
    return this.geometry.borders;
  }
  warFrontiers(state: WarState) {
    // As in the diplomacy panel, either declaration direction or an active
    // war treaty qualifies. Only sovereignty on a shared edge locates a sign.
    const pair = (a: string, b: string) => (a < b ? a + ':' + b : b + ':' + a);
    const wars = new Set((state.warDeclarations ?? []).map((w) => pair(w.actor, w.target)));
    for (const t of state.treaties) if (t.kind === 'war') wars.add(pair(t.a, t.b));
    const fronts = new Map<string, Border[]>();
    if (wars.size)
      for (const line of this.geometry.borders) {
        if (!line.right) continue;
        const a = this.owners.get(line.left),
          b = this.owners.get(line.right);
        if (!a || !b || a === b) continue;
        const key = pair(a, b);
        if (!wars.has(key)) continue;
        const lines = fronts.get(key) ?? [];
        lines.push(line);
        fronts.set(key, lines);
      }
    return Array.from(fronts, ([pair, lines]) => ({ pair, anchors: frontierPoints(lines) }));
  }
  update(provinces: ReadonlyMap<string, { owner: string }>, playerRealm: string) {
    if (this.playerRealm !== playerRealm) {
      this.playerRealm = playerRealm;
      this.level = NaN;
    }
    for (const [id, { owner }] of provinces) {
      if (this.owners.get(id) === owner) continue;
      this.owners.set(id, owner);
      this.level = NaN;
    }
  }
  zoom(scale: number) {
    const level = Math.round(Math.log2(scale) * 2);
    if (this.level === level || !this.owners.size) return;
    this.level = level;
    const unit = 2 ** (-level / 2);
    const inner: Border[] = [],
      coast: Border[] = [],
      realm: Border[] = [],
      player: Border[] = [];
    for (const line of this.geometry.borders) {
      if (!line.right) {
        coast.push(line);
        continue;
      }
      const left = this.owners.get(line.left),
        right = this.owners.get(line.right);
      if (left === right) inner.push(line);
      else if (left === this.playerRealm || right === this.playerRealm) player.push(line);
      else realm.push(line);
    }
    const stroke = (lines: Border[], width: number, color: number, alpha: number) => {
      if (!lines.length) return;
      for (const line of lines) this.graphics.poly(line.points, line.closed);
      this.graphics.stroke({ width: width * unit, color, alpha, cap: 'round', join: 'round' });
    };
    this.graphics.clear();
    if (level > -4) stroke(inner, 1, 0x37291b, level < -1 ? 0.44 : 0.66);
    stroke(coast, 1.45, 0x32271b, 0.8);
    stroke([...realm, ...player], 3.9, 0xf6d797, 0.84);
    stroke(realm, 2.35, 0x321b14, 0.97);
    stroke(player, 2.35, 0x741d1b, 0.98);
  }
}
