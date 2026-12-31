import { BinaryReader } from './binary.ts';

/** Neutral, bounded classic WAD data. No Doom actor/special interpretation or game rules. */
export function decodeBattlefieldWad(bytes: Uint8Array, scene?: string) {
  const r = new BinaryReader(bytes);
  const name = (at: number, length = 8) =>
    new TextDecoder('windows-1252').decode(r.slice(at, length)).replace(/\0.*$/s, '');
  if (bytes.length > 16_000_000 || name(0, 4) !== 'PWAD') throw Error('Expected a bounded PWAD');
  const count = r.u32(4),
    directoryOffset = r.u32(8);
  if (count !== 11 || directoryOffset < 12) throw Error('Expected one classic map');
  r.range(directoryOffset, count * 16);
  const lumps = Array.from({ length: count }, (_, index) => {
    const p = directoryOffset + index * 16;
    const entry = { name: name(p + 8), offset: r.u32(p), bytes: r.u32(p + 4) };
    r.range(entry.offset, entry.bytes);
    return entry;
  });
  const expected = [
    'E1M1',
    'THINGS',
    'LINEDEFS',
    'SIDEDEFS',
    'VERTEXES',
    'SEGS',
    'SSECTORS',
    'NODES',
    'SECTORS',
    'REJECT',
    'BLOCKMAP',
  ];
  if (lumps.some((l, i) => l.name !== expected[i])) throw Error('Unsupported WAD lump order');
  function records<T>(lump: string, stride: number, read: (p: number, id: number) => T): T[] {
    const l = lumps.find((e) => e.name === lump)!;
    if (l.bytes % stride || l.bytes / stride > 65535) throw Error(`Invalid ${lump} stride/count`);
    return Array.from({ length: l.bytes / stride }, (_, i) => read(l.offset + i * stride, i));
  }
  const vertices = records('VERTEXES', 4, (p, id) => ({
    id,
    offset: p,
    x: r.i16(p),
    y: r.i16(p + 2),
  }));
  const sectors = records('SECTORS', 26, (p, id) => ({
    id,
    offset: p,
    floor: r.i16(p),
    ceiling: r.i16(p + 2),
    floorTexture: name(p + 4),
    ceilingTexture: name(p + 12),
    light: r.i16(p + 20),
    special: r.u16(p + 22),
    tag: r.u16(p + 24),
  }));
  const sides = records('SIDEDEFS', 30, (p, id) => ({
    id,
    offset: p,
    xOffset: r.i16(p),
    yOffset: r.i16(p + 2),
    upper: name(p + 4),
    lower: name(p + 12),
    middle: name(p + 20),
    sector: r.u16(p + 28),
  }));
  const lines = records('LINEDEFS', 14, (p, id) => ({
    id,
    offset: p,
    start: r.u16(p),
    end: r.u16(p + 2),
    flags: r.u16(p + 4),
    special: r.u16(p + 6),
    tag: r.u16(p + 8),
    front: r.u16(p + 10),
    back: r.u16(p + 12),
  }));
  const things = records('THINGS', 10, (p, id) => ({
    id,
    offset: p,
    x: r.i16(p),
    y: r.i16(p + 2),
    angle: r.i16(p + 4),
    type: r.u16(p + 6),
    flags: r.u16(p + 8),
  }));
  if (!vertices.length || !sectors.length) throw Error('Empty battlefield geometry');
  if (sides.some((s) => !sectors[s.sector])) throw Error('Sidedef references absent sector');
  if (
    lines.some(
      (l) =>
        !vertices[l.start] ||
        !vertices[l.end] ||
        !sides[l.front] ||
        (l.back !== 65535 && !sides[l.back]),
    )
  )
    throw Error('Linedef references absent vertex/side');
  // Retail closed spans. Preserve signed heights, including the negative openings.
  const inverted = sectors.filter(s => s.floor > s.ceiling);
  const expectedSpans = scene === 'HAES_KW' && bytes.length === 406369
    ? [[16,321692,112,96],[20,321796,80,64],[25,321926,96,80]]
    : scene === 'LOFTO_MW' && bytes.length === 360232 ? [[305,284038,0,-64]]
    : scene === 'BORD_KG' && bytes.length === 274159 ? [[84,195052,-166,-191]] : [];
  if (inverted.length !== expectedSpans.length || inverted.some((s,i) =>
    s.special || s.tag || [s.id,s.offset,s.floor,s.ceiling].some((v,j) => v !== expectedSpans[i]![j])))
    throw Error('Inverted sector height');
  const textures = [
    ...new Set([
      ...sides.flatMap((s) => [s.upper, s.lower, s.middle]),
      ...sectors.flatMap((s) => [s.floorTexture, s.ceilingTexture]),
    ]),
  ].filter((s) => s && s !== '-');
  return { directoryOffset, lumps, vertices, sectors, sides, lines, things, textures };
}
export type BattlefieldWad = ReturnType<typeof decodeBattlefieldWad>;
export type MapPoint = { x: number; y: number };

/** Oriented sector boundaries, including holes and disconnected regions. Reject ambiguous branches. */
export function sectorRings(wad: BattlefieldWad, sector: number, touching = false): MapPoint[][] {
  let edges: { start: number; end: number }[] = [];
  for (const line of wad.lines) {
    const front = wad.sides[line.front]!.sector,
      back = wad.sides[line.back]?.sector;
    if (front === back) continue;
    if (front === sector) edges.push({ start: line.end, end: line.start });
    if (back === sector) edges.push({ start: line.start, end: line.end });
  }
  if (touching) {
    // Split collinear overlaps before face traversal. TUTOR line 326 duplicates
    // the last 32 units of line 45; count that physical boundary exactly once.
    // Keep the first source index at each pair of signed 16-bit coordinates.
    // A linear lookup avoids comparing every pair of vertices for each room.
    const first = new Map<number, number>();
    const canonical = wad.vertices.map((p, i) => {
      const key = p.x * 65536 + p.y;
      const prior = first.get(key);
      if (prior !== undefined) return prior;
      first.set(key, i);
      return i;
    });
    const split = edges.flatMap((edge) => {
      const a = wad.vertices[edge.start]!,
        b = wad.vertices[edge.end]!,
        dx = b.x - a.x,
        dy = b.y - a.y,
        length = dx * dx + dy * dy;
      const onEdge: {id:number; t:number}[] = [];
      for (let i = 0; i < wad.vertices.length; i++) {
        const p = wad.vertices[i]!;
        if (Math.abs(dx * (p.y - a.y) - dy * (p.x - a.x)) >= 1e-7) continue;
        const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / length;
        if (t >= 0 && t <= 1) onEdge.push({id: canonical[i]!, t});
      }
      const points = onEdge
        .sort((p, q) => p.t - q.t)
        .filter((p, i, all) => !i || p.id !== all[i - 1]!.id);
      return points.slice(1).map((p, i) => ({ start: points[i]!.id, end: p.id }));
    });
    edges = [...new Map(split.map((e) => [`${e.start}:${e.end}`, e])).values()];
    const directions = new Set(edges.map((e) => `${e.start}:${e.end}`));
    edges = edges.filter((e) => !directions.has(`${e.end}:${e.start}`));
  }
  const remaining = new Map<number, number[]>();
  for (const edge of edges) {
    if (!touching && remaining.has(edge.start))
      throw Error(`Ambiguous sector ${sector} boundary at vertex ${edge.start}`);
    remaining.set(edge.start, [...(remaining.get(edge.start) ?? []), edge.end]);
  }
  const rings: MapPoint[][] = [];
  while (remaining.size) {
    const start = remaining.keys().next().value!;
    const ring: MapPoint[] = [];
    let next = start,
      previous: number | undefined;
    do {
      const candidates = remaining.get(next);
      if (!candidates?.length || ring.length > edges.length)
        throw Error(`Open sector ${sector} boundary`);
      // Follow the face on the left of each oriented edge. At a touching vertex,
      // the first clockwise edge from the reverse incoming edge closes that face.
      const p = wad.vertices[next]!,
        incoming = previous === undefined ? undefined : wad.vertices[previous]!;
      const angle = incoming ? Math.atan2(incoming.y - p.y, incoming.x - p.x) : 0;
      const end = [...candidates].sort((a, b) => {
        const turn = (id: number) =>
          (angle - Math.atan2(wad.vertices[id]!.y - p.y, wad.vertices[id]!.x - p.x) + 2 * Math.PI) %
          (2 * Math.PI);
        return turn(a) - turn(b) || a - b;
      })[0]!;
      ring.push(wad.vertices[next]!);
      const rest = candidates.filter((id) => id !== end);
      if (rest.length) remaining.set(next, rest);
      else remaining.delete(next);
      previous = next;
      next = end;
    } while (next !== start);
    if (ring.length < 3) throw Error('Degenerate sector ring');
    rings.push(ring);
  }
  return rings;
}
export function pointInRing(p: MapPoint, ring: MapPoint[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!,
      b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
      inside = !inside;
  }
  return inside;
}

export function decodeBattlefieldScene(bytes: Uint8Array) {
  if (bytes.length > 64_000) throw Error('SCN exceeds review budget');
  const text = new TextDecoder('windows-1252').decode(bytes);
  const sections: { name: string; lines: string[] }[] = [];
  for (const raw of text.replace(/\x1a/g, '').split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    if (/^\[.+\]$/.test(line)) sections.push({ name: line.slice(1, -1), lines: [] });
    else {
      if (!sections.length) throw Error('SCN data outside a section');
      sections.at(-1)!.lines.push(line);
    }
  }
  const get = (name: string) => sections.find((s) => s.name === name)?.lines ?? [];
  if (get('Version')[0] !== '1.0') throw Error('Unsupported SCN format version');
  const wad = get('Wad')[0],
    palette = get('Pallet')[0],
    panorama = get('Panorama');
  if (
    !wad ||
    !/^[\w]+\.wad$/i.test(wad) ||
    !palette ||
    !/^\w+$/.test(palette) ||
    panorama.length !== 10 ||
    panorama.some((v) => !/^\w+$/.test(v))
  )
    throw Error('Invalid SCN resource references');
  const unsupported = sections
    .filter(
      (s) =>
        !['Version', 'Wad', 'Pallet', 'Panorama', 'Map', 'Music', 'BtlExceptions'].includes(s.name),
    )
    .map((s) => `SCN [${s.name}] is retained but not interpreted`);
  if (get('BtlExceptions').join() !== '0')
    unsupported.push('Nonzero battle exceptions require separate battlefield navigation validation');
  return { text, sections, wad, palette, panorama, unsupported };
}

export interface BattlefieldResource {
  id: string;
  file: string;
  source: string;
  offset: number;
  bytes: number;
  sha256: string;
  packedSize?: number;
  extent?: number;
  width?: number;
  height?: number;
  frames?: number;
  resourceFlags?: number;
  sourceSha256?: string;
  sourceBytes?: number;
}
export interface BattlefieldPack {
  effectSequences?: BattlefieldResource[];
  version: 1;
  fingerprint: string;
  sceneId: BattlefieldSceneId;
  environments?: Partial<Record<BattlefieldSceneId, BattlefieldEnvironment>>;
  resources: Record<string, BattlefieldResource>;
  scenery: Record<number, string>;
  actors: {
    id: string;
    label: string;
    nativeType: number;
    strategicIcon: number | null;
    views: Record<string, string>;
  }[];
  movement?: { nativeType: 628; stand: Record<string, string>; march: Record<string, string> };
  combat?: { cards: string; expire: string; dead: string };
  mixedCombat?: Record<
    string,
    {
      nativeType: number;
      strategicIcon: number;
      stand: Record<string, string>;
      march: Record<string, string>;
      attack: Record<string, string>;
      expire: string;
      dead: string;
    }
  >;
  unsupported: string[];
}

export type BattlefieldSceneId = `BATL${'M' | 'P' | 'S' | 'W'}${0 | 1 | 2 | 3}`;
export interface BattlefieldEnvironment {
  id: BattlefieldSceneId;
  family: 'Mountains' | 'Plains' | 'Swamp' | 'Woodland';
  resources: string[];
  scenery: Record<number, string>;
  geometry: 'rings' | 'bsp';
  sourceHashes: Record<string, string>;
}
