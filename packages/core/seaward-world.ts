/** Authored 1.5 harbour. Map units and winding match the existing scene
 * adapter. Offsets of -1 denote authored geometry, never disc addresses. */
import type { AdventureWorld } from './adventure-exploration';
import { freezeData } from './immutable-data.ts';
import { overlayFingerprint } from './overlay-fingerprint.ts';

export const quay = 160,
  deep = 8192;
export const below = (x: number) => x > deep / 2;
export const at = (x: number, y: number, lower = false) => ({
  x: x * quay + (lower ? deep : 0),
  y: y * quay,
});
export const grid = (p: { x: number; y: number }) => ({
  x: Math.round((p.x - (below(p.x) ? deep : 0)) / quay),
  y: Math.round(p.y / quay),
  lower: below(p.x),
});
// From centre to centre. Each portal is a full cell edge with a dead-end
// apron beyond it. Crossing back requires a fresh step from the landing.
export const passages = [
  { from: at(10, 8), dx: 0, dy: 1, to: at(10, 9, true), lock: 'bell' },
  { from: at(10, 9, true), dx: 0, dy: -1, to: at(10, 8), lock: 'bell' },
  { from: at(14, 4, true), dx: -1, dy: 0, to: at(10, 4), lock: 'shortcut' },
  { from: at(10, 4), dx: 1, dy: 0, to: at(14, 4, true), lock: 'shortcut' },
] as const;
export const bridgeTag = 31,
  prisonTag = 32;
export const onSpan = (p: { x: number; y: number }) =>
  Math.abs(p.x - deep - 12 * quay) < quay * 1.5 + 12 && Math.abs(p.y - 5 * quay) < quay / 2 + 12;

// Survey from south to north. Shared quays and counting houses, then
// the two different approaches to the toll. Blank spaces are open water.
type Tile =
  | 'deck'
  | 'plank'
  | 'pier'
  | 'office'
  | 'stone'
  | 'drain'
  | 'watch'
  | 'span'
  | 'apron'
  | 'canal'
  | 'crossing'
  | 'arcade';
export const canalBridges = [4, 8] as const;
export const bridgeHeight = (x: number) => (2 - Math.abs(x + 2)) * 16;
export function harbourLocation(p: { x: number; y: number }) {
  const { x, y, lower } = grid(p);
  if ((x <= 0 && y >= 2) || (y === 9 && x < 5) || (y === 5 && x === 1))
    return lower ? 'Lower Lantern Canal' : 'Lantern Canal';
  return lower ? 'Lower Seaward' : p.x < arrival.starboard ? 'Aboard ship · Seaward' : 'Seaward';
}
// Absolute positions for the ship, from stern to bow. The 96-unit opening
// shares exact vertices with the two edges of the gangplank.
export const arrival = {
  x: -344,
  y: 160,
  deck: 16,
  port: -440,
  starboard: -240,
  lip: -80,
  half: 48,
};
export function harbourPlan(lower: boolean) {
  const tiles: { x: number; y: number; tile: Tile }[] = [];
  function block(x1: number, x2: number, y1: number, y2: number, t: Tile = 'pier') {
    for (let x = x1; x <= x2; x++) for (let y = y1; y <= y2; y++) tiles.push({ x, y, tile: t });
  }
  if (!lower) {
    block(-2, -2, 1, 1, 'deck');
    block(-2, -2, 0, 0, 'deck');
    block(-2, -2, 2, 2, 'deck');
    block(-1, -1, 1, 1, 'plank');
  }
  block(0, 5, 1, 1);
  block(5, 5, 2, 2);
  block(1, 6, 3, 3, 'stone');
  block(2, 6, 4, 6, 'office');
  block(7, 9, 5, 5, lower ? 'pier' : 'drain');
  if (!lower) {
    block(7, 9, 3, 3, 'watch');
    block(10, 10, 3, 8);
    block(8, 9, 7, 8, 'watch');
    block(10, 10, 9, 9, 'apron');
    block(11, 11, 4, 4, 'apron');
  } else {
    block(5, 5, 7, 9);
    block(6, 10, 9, 9, 'stone');
    block(10, 10, 8, 8, 'apron');
    block(10, 10, 5, 5);
    block(11, 13, 5, 5, 'span');
    block(13, 13, 4, 4, 'apron');
    block(14, 16, 2, 4, 'stone');
    block(14, 18, 5, 5);
    block(15, 15, 6, 8, 'watch');
    block(18, 18, 6, 8, 'drain');
    block(15, 18, 9, 9);
  }
  // Lantern Canal lies west of the offices. Both banks are continuous.
  // Only the lower towpath carries on from the north quay to the bell.
  block(0, 0, 2, 9, 'canal');
  block(1, 1, 5, 5, 'canal');
  block(-4, -4, 4, 8, 'canal');
  for (const y of canalBridges) block(-3, -1, y, y, 'crossing');
  block(-5, -5, 6, 6, 'arcade');
  block(-6, -6, 5, 7, 'canal');
  block(1, lower ? 4 : 2, 9, 9, 'canal');
  return tiles;
}

function outline(x: number, y: number, lower: boolean): [number, number][] {
  const { port: l, starboard: r, y: mid, half, lip } = arrival;
  const south = mid - half,
    north = mid + half;
  if (!lower && x === -2 && y <= 2) {
    if (y === 0)
      return [
        [-418, -80],
        [l, 80],
        [r, 80],
        [-262, -80],
      ];
    if (y === 2)
      return [
        [l, 240],
        [-409, 345],
        [-368, 400],
        [-312, 400],
        [-271, 345],
        [r, 240],
      ];
    return [
      [l, 80],
      [l, 240],
      [r, 240],
      [r, north],
      [r, south],
      [r, 80],
    ];
  }
  if (!lower && x === -1 && y === 1)
    return [
      [r, south],
      [r, north],
      [lip, north],
      [lip, south],
    ];
  if (!lower && x === 0 && y === 1)
    return [
      [lip, 80],
      [lip, south],
      [lip, north],
      [lip, 240],
      [80, 240],
      [80, 80],
    ];
  const p = at(x, y, lower),
    d = quay / 2;
  return [
    [p.x - d, p.y - d],
    [p.x - d, p.y + d],
    [p.x + d, p.y + d],
    [p.x + d, p.y - d],
  ];
}

export function createSeawardWorld(): AdventureWorld {
  const wad: AdventureWorld['wad'] = {
    directoryOffset: -1,
    lumps: [],
    vertices: [],
    sectors: [],
    sides: [],
    lines: [],
    things: [],
    textures: [],
  };
  const cells: AdventureWorld['cells'] = [];
  const regions: NonNullable<AdventureWorld['regions']> = [];
  const corners = new Map<string, number>(),
    edges = new Map<string, number>();
  const vertex = (x: number, y: number) => {
    const key = x + ',' + y;
    if (!corners.has(key)) {
      corners.set(key, wad.vertices.length);
      wad.vertices.push({ id: wad.vertices.length, offset: -1, x, y });
    }
    return corners.get(key)!;
  };
  for (const lower of [false, true]) {
    for (const { x, y, tile } of harbourPlan(lower)) {
      const id = wad.sectors.length;
      const drain = tile === 'drain',
        inside = tile === 'watch' || tile === 'office' || drain;
      const stone =
        inside || tile === 'stone' || tile === 'canal' || tile === 'crossing' || tile === 'arcade';
      wad.sectors.push({
        id,
        offset: -1,
        floor:
          tile === 'deck'
            ? arrival.deck + (y === 1 ? 0 : 8)
            : tile === 'plank'
              ? arrival.deck / 2
              : tile === 'crossing'
                ? bridgeHeight(x)
                : 0,
        ceiling: drain ? 46 : inside || tile === 'arcade' ? 132 : 400,
        floorTexture:
          tile === 'span'
            ? 'SKY'
            : drain
              ? 'F_WATR02'
              : stone
                ? lower
                  ? 'F_DNGC01'
                  : 'F_SLABC1'
                : lower
                  ? 'F_IWOD03'
                  : 'F_WOD011',
        ceilingTexture: inside ? (lower ? 'C_DNGC02' : 'C_WOD011') : 'SKY',
        light: lower ? (inside ? 109 : 125) : inside ? 178 : 210,
        special: 0,
        tag: tile === 'span' ? bridgeTag : 0,
      });
      const ids = outline(x, y, lower).map(([vx, vy]) => vertex(vx, vy));
      const points = ids.map((i) => ({ x: wad.vertices[i]!.x, y: wad.vertices[i]!.y }));
      cells.push({ id, sector: id, points });
      regions.push({ sector: id, rings: [points] });
      ids.forEach((start, i) => {
        const end = ids[(i + 1) % ids.length]!,
          key = Math.min(start, end) + ':' + Math.max(start, end);
        const side = wad.sides.length;
        wad.sides.push({
          id: side,
          offset: -1,
          xOffset: 0,
          yOffset: 0,
          // The sky is open above the roofs and the freestanding arcade.
          upper: inside ? (lower ? 'DUNGC104' : 'BRIKC101') : '-',
          lower: 'BEAM01',
          middle: inside ? (lower ? 'DUNGC108' : tile === 'watch' ? 'BRIKC103' : 'CVWOD101') : '-',
          sector: id,
        });
        const other = edges.get(key);
        if (other === undefined) {
          const line = wad.lines.length;
          edges.set(key, line);
          wad.lines.push({
            id: line,
            offset: -1,
            start,
            end,
            flags: 1,
            special: 0,
            tag: 0,
            front: side,
            back: 65535,
          });
          return;
        }
        const l = wad.lines[other]!,
          front = wad.sides[l.front]!;
        l.back = side;
        l.flags = 4;
        wad.sides[side]!.middle = front.middle = '-';
        const a = wad.vertices[start]!,
          b = wad.vertices[end]!;
        const mx = (a.x + b.x) / 2,
          my = (a.y + b.y) / 2;
        const x0 = (mx - (lower ? deep : 0)) / quay,
          y0 = my / quay;
        const portal = passages.findIndex(
          (p) => p.from.x + (p.dx * quay) / 2 === mx && p.from.y + (p.dy * quay) / 2 === my,
        );
        if (portal >= 0) l.tag = portal + 1;
        else if (
          (x0 === 4.5 && y0 >= 4 && y0 <= 6) ||
          tile === 'apron' ||
          (wad.sectors[front.sector]!.floorTexture === 'SKY' && y0 !== 5) ||
          (!lower && y0 === 4.5 && x0 === 11) ||
          (lower && y0 === 4.5 && x0 === 13)
        )
          l.flags = 1;
        else if (lower && y0 === 3.5 && x0 >= 14) l.tag = prisonTag;
      });
    }
  }
  const place = (type: number, x: number, y: number, lower = false, angle = 180) =>
    wad.things.push({
      id: wad.things.length,
      offset: -1,
      type,
      ...at(x, y, lower),
      angle,
      flags: 7,
    });
  place(1, arrival.x / quay, arrival.y / quay, false, 0);
  place(68, 7.9, 3);
  place(68, 9.25, 3);
  place(136, 15, 7.45, true, 270);
  place(213, 1.25, 3.2);
  place(211, 8.15, 7.2);
  place(213, 4.2, 1.15, true);
  place(211, 17.1, 9.2, true);
  for (const lower of [false, true]) {
    place(150, 0.2, 1.34, lower);
    place(150, 4.55, 0.7, lower);
    place(169, 2.7, 5.75, lower);
    place(152, 6.2, 4.1, lower);
    place(150, 5.67, 2.7, lower);
    place(163, 1.35, 3.36, lower);
  }
  place(198, 15.3, 6.3, true);
  place(150, 17.68, 5.3, true);
  const data = {
    wad,
    cells,
    regions,
    tower: true,
    expedition: 'SEAWARD' as const,
    qualifiedSectors: wad.sectors.map((s) => s.id),
    dialogs: [],
    opening: 0,
    spawn: { id: 0, x: arrival.x, y: arrival.y, angle: 0 },
    door: { sector: -1, lines: [], closed: 0, open: 0, rate: 6 },
  };
  return freezeData({ ...data, fingerprint: overlayFingerprint(data) });
}
