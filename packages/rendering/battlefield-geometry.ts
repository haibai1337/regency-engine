import * as THREE from 'three';
import {
  pointInRing,
  sectorRings,
  type BattlefieldWad,
  type MapPoint,
} from '../import-tools/battlefield';
import type { BattlefieldArt, SceneImage } from './battlefield-art';
import { pointInConvex } from '../import-tools/scene-space';

export function sceneTexture(image: SceneImage) {
  const texture = new THREE.DataTexture(image.rgba, image.width, image.height);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}
export function ringArea(r: MapPoint[]) {
  return Math.abs(
    r.reduce((sum, a, i) => {
      const b = r[(i + 1) % r.length]!;
      return sum + a.x * b.y - b.x * a.y;
    }, 0) / 2,
  );
}
/** Earcut receives explicit holes; never fill each boundary independently. */
export function sectorTriangles(wad: BattlefieldWad, id: number, touching = false) {
  const rings = sectorRings(wad, id, touching);
  const parents = rings.map(
    (r, i) =>
      rings
        .map((outer, j) => ({ j, area: ringArea(outer) }))
        .filter(({ j, area }) => j !== i && area > ringArea(r) && pointInRing(r[0]!, rings[j]!))
        .sort((a, b) => a.area - b.area)[0]?.j ?? -1,
  );
  const depth = (i: number): number => (parents[i] === -1 ? 0 : 1 + depth(parents[i]!));
  const triangles: MapPoint[][] = [];
  rings.forEach((r, i) => {
    if (depth(i) % 2) return;
    const holes = rings.filter((_, j) => parents[j] === i);
    const points = [...r, ...holes.flat()];
    for (const tri of THREE.ShapeUtils.triangulateShape(
      r.map((p) => new THREE.Vector2(p.x, p.y)),
      holes.map((h) => h.map((p) => new THREE.Vector2(p.x, p.y))),
    ))
      triangles.push(tri.map((index) => points[index]!));
  });
  return triangles;
}

export function createBattlefieldGeometry(
  art: Pick<BattlefieldArt, 'wad' | 'images'>,
  options?: {
    fallbackCells?: { sector: number; points: MapPoint[] }[];
    cells?: { sector: number; points: MapPoint[] }[];
    sectors?: number[];
    skipCeilings?: number[];
    movingFloors?: number[];
    componentBySector?: number[];
    skipLines?: number[];
    nativePegging?: boolean;
    touchingRings?: boolean;
  },
) {
  const group = new THREE.Group(),
    floors: THREE.Mesh[] = [],
    textures = new Map<string, THREE.DataTexture>();
  const materials = new Map<string, THREE.MeshBasicMaterial>();
  const texture = (id: string) => {
    if (!textures.has(id)) {
      const image = art.images.get(id);
      if (!image) throw Error(`Missing scene material ${id}`);
      textures.set(id, sceneTexture(image));
    }
    return textures.get(id)!;
  };
  const material = (name: string, light: number, transparent: boolean) => {
    const id = `TEXTURES/${name}.PCX`,
      key = `${id}:${light}:${transparent}`;
    if (!materials.has(key))
      materials.set(
        key,
        new THREE.MeshBasicMaterial({
          map: texture(id),
          color: new THREE.Color().setScalar(Math.max(0, Math.min(255, light)) / 255),
          alphaTest: transparent ? 0.5 : 0,
          side: THREE.DoubleSide,
        }),
      );
    return materials.get(key)!;
  };
  let floorArea = 0,
    wallCount = 0;
  const geometry = (positions: number[], uv: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return g;
  };
  const sectorMeshes: { id: number; rings: MapPoint[][] }[] = [];
  for (const sector of art.wad.sectors) {
    if (options?.sectors && !options.sectors.includes(sector.id)) continue;
    const fallback = options?.fallbackCells?.filter(c=>c.sector===sector.id);
    const cells = options?.cells?.filter((c) => c.sector === sector.id) ?? (fallback?.length ? fallback : undefined);
    sectorMeshes.push({
      id: sector.id,
      rings: cells ? cells.map((c) => c.points) : sectorRings(art.wad, sector.id, options?.touchingRings),
    });
    const triangles = cells
      ? cells.flatMap((c) =>
          c.points.slice(1, -1).map((p, i) => [c.points[0]!, p, c.points[i + 2]!]),
        )
      : sectorTriangles(art.wad, sector.id, options?.touchingRings);
    floorArea += triangles.reduce((n, t) => n + ringArea(t), 0);
    for (const surface of ['floor', 'ceiling'] as const) {
      if (surface === 'ceiling' && options?.skipCeilings?.includes(sector.id)) continue;
      const name = surface === 'floor' ? sector.floorTexture : sector.ceilingTexture;
      if (name.includes('SKY')) continue;
      const image = art.images.get(`TEXTURES/${name}.PCX`)!;
      if (!image || image.scale <= 0) throw Error(`Invalid floor texture ${name}`);
      const positions: number[] = [],
        uv: number[] = [];
      for (const triangle of triangles)
        for (const p of triangle) {
          positions.push(p.x, sector[surface], -p.y);
          uv.push(
            (p.y * image.scale) / (5 * image.width),
            (p.x * image.scale) / (5 * image.height),
          );
        }
      const mesh = new THREE.Mesh(geometry(positions, uv), material(name, sector.light, false));
      mesh.userData = { kind: surface, sector: sector.id };
      group.add(mesh);
      if (surface === 'floor') floors.push(mesh);
    }
  }
  const walls = new Map<string, { sector: number; positions: number[]; uv: number[]; material: THREE.Material }>();
  for (const line of art.wad.lines)
    for (const sideIndex of [line.front, line.back]) {
      if (options?.skipLines?.includes(line.id)) continue;
      const side = art.wad.sides[sideIndex];
      if (!side) continue;
      const sector = art.wad.sectors[side.sector]!;
      if (options?.sectors && !options.sectors.includes(sector.id)) continue;
      const other = art.wad.sides[sideIndex === line.front ? line.back : line.front];
      const adjacent = other && art.wad.sectors[other.sector];
      const a = art.wad.vertices[sideIndex === line.front ? line.start : line.end]!;
      const b = art.wad.vertices[sideIndex === line.front ? line.end : line.start]!;
      const span = Math.hypot(b.x - a.x, b.y - a.y);
      const sections = [
        {
          name: side.middle,
          part: 'middle',
          bottom: Math.max(sector.floor, adjacent?.floor ?? sector.floor),
          top: Math.min(sector.ceiling, adjacent?.ceiling ?? sector.ceiling),
        },
      ];
      if (adjacent && adjacent.floor > sector.floor &&
        ![sector.id, adjacent.id].some(id=>options?.movingFloors?.includes(id)))
        sections.push({
          name: side.lower,
          part: 'lower',
          bottom: sector.floor,
          top: adjacent.floor,
        });
      if (adjacent && adjacent.ceiling < sector.ceiling)
        sections.push({
          name: side.upper,
          part: 'upper',
          bottom: adjacent.ceiling,
          top: sector.ceiling,
        });
      for (const { name, bottom, top, part } of sections) {
        if (!name || name === '-' || name.includes('SKY') || top <= bottom) continue;
        const image = art.images.get(`TEXTURES/${name}.PCX`)!;
        if (!image || image.scale <= 0) throw Error(`Invalid wall material ${name}`);
        const key = `${name}:${sector.light}:${options?.componentBySector?.[sector.id] ?? 0}`;
        if (!walls.has(key)) {
          const m = material(name, sector.light, true).clone();
          m.side = THREE.FrontSide; // independent front/back sidedefs, no coplanar double draw
          walls.set(key, { sector:sector.id, positions: [], uv: [], material: m });
        }
        const wall = walls.get(key)!;
        const u0 = (side.xOffset * image.scale) / (5 * image.width),
          u1 = u0 + (span * image.scale) / (5 * image.width);
        // This fixture has only flags 1/4: no special pegging. Other flags remain explicitly unsupported.
        const anchor = options?.nativePegging
          ? part === 'upper' && line.flags & 8
            ? top
            : part === 'lower' && line.flags & 16
              ? bottom
              : 0
          : 0;
        const vTop = ((side.yOffset + anchor - top) * image.scale) / (5 * image.height);
        const vBottom = ((side.yOffset + anchor - bottom) * image.scale) / (5 * image.height);
        wall.positions.push(
          a.x,
          bottom,
          -a.y,
          b.x,
          bottom,
          -b.y,
          b.x,
          top,
          -b.y,
          a.x,
          bottom,
          -a.y,
          b.x,
          top,
          -b.y,
          a.x,
          top,
          -a.y,
        );
        wall.uv.push(u0, vBottom, u1, vBottom, u1, vTop, u0, vBottom, u1, vTop, u0, vTop);
        wallCount++;
      }
    }
  for (const wall of walls.values()) {
    const mesh = new THREE.Mesh(geometry(wall.positions, wall.uv), wall.material);
    if (options?.componentBySector) mesh.userData.sector = wall.sector;
    group.add(mesh);
  }
  const floorAt = (x: number, y: number) => {
    if (options?.cells) {
      const cell = options.cells.find((c) => pointInConvex({ x, y }, c.points));
      if (!cell) throw Error(`Position outside original BSP floor: ${x},${y}`);
      return art.wad.sectors[cell.sector]!.floor;
    }
    const sector = sectorMeshes.find((s) =>
      s.rings.reduce((inside, ring) => inside !== pointInRing({ x, y }, ring), false),
    );
    if (!sector) throw Error(`Position outside original floor: ${x},${y}`);
    return art.wad.sectors[sector.id]!.floor;
  };
  return { group, floors, floorAt, texture, textures, floorArea, wallCount };
}
