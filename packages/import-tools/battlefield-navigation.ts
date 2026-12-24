import {
  decodeBattlefieldWad,
  decodeBattlefieldScene,
  type BattlefieldSceneId,
} from './battlefield.ts';
import { decodeSceneBsp, sceneCells, pointInConvex } from './scene-space.ts';

// Separate from the general SCN inventory. Only these battle records have been
// qualified. Never infer a blocker from rendered wall/foliage geometry.
export function battlefieldNavigation(
  scene: BattlefieldSceneId,
  wadBytes: Uint8Array,
  scnBytes: Uint8Array,
) {
  const scn = decodeBattlefieldScene(scnBytes);
  const exceptions = scn.sections.filter((s) => s.name === 'BtlExceptions');
  if (
    !/^BATL[MPWS][0-3]$/.test(scene) ||
    scn.wad.toUpperCase() !== scene + '.WAD' ||
    exceptions.length !== 1 ||
    scn.sections.some(
      (s) =>
        !['Version', 'Wad', 'Pallet', 'Panorama', 'Map', 'Music', 'BtlExceptions'].includes(s.name),
    )
  )
    throw Error('Unsupported battle scene or WAD pairing');
  const [count, ...records] = exceptions[0]!.lines;
  if (String(records.length) !== count || records.length > 15)
    throw Error('Invalid BtlExceptions count');
  const blocked: number[] = [];
  const incomplete: string[] = [];
  for (const record of records) {
    if (/^BATLM[023]$/.test(scene) && records.length === 1 && record === '1 0') {
      // The final type is absent even on the CD. Preserve the ambiguity.
      incomplete.push(record);
      continue;
    }
    const match = /^([012])\s+([0-4])\s+1$/.exec(record);
    if (!match) throw Error('Unknown battle exception');
    const cell = Number(match[1]) * 5 + Number(match[2]);
    if (blocked.includes(cell)) throw Error('Repeated battle exception');
    blocked.push(cell);
  }

  const wad = decodeBattlefieldWad(wadBytes);
  const bsp = decodeSceneBsp(wad, wadBytes);
  if (
    wad.lines.some((l) => l.special || l.tag) ||
    wad.sectors.some((s) => s.tag || ![0, 60, 61, 63, 64].includes(s.special))
  )
    throw Error('Unqualified battle transition or sector');
  const polygons = sceneCells(wad, bsp);
  function sectorAt(x: number, y: number) {
    let index = bsp.nodes.length - 1;
    for (let depth = 0; depth < 128; depth++) {
      if (index & 0x8000) {
        const leaf = bsp.subsectors[index & 0x7fff]!;
        const seg = bsp.segs[leaf.first]!;
        const line = wad.lines[seg.line]!;
        return wad.sides[seg.side ? line.back : line.front]!.sector;
      }
      const node = bsp.nodes[index]!;
      index = node.children[(x - node.x) * node.dy >= (y - node.y) * node.dx ? 0 : 1]!;
    }
    throw Error('Battle BSP traversal limit');
  }
  // Check all thirty side positions against the independent clipped polygons.
  for (let row = 0; row < 6; row++)
    for (let col = 0; col < 5; col++) {
      const x = -1536 + 768 * col,
        y = -960 + 384 * row;
      const sector = sectorAt(x, y);
      if (!polygons.some((p) => p.sector === sector && pointInConvex({ x, y }, p.points)))
        throw Error(scene + ' unsupported slot ' + x + ',' + y);
    }
  // Store only changes in sector special on the eleven possible captain tracks.
  const tracks = Array.from({ length: 11 }, (_, i) => {
    let last = 0;
    const changes: number[] = [];
    for (let t = 0; t <= (i < 6 ? 3072 : 1920); t++) {
      const sector =
        i < 6 ? sectorAt(t - 1536, i * 384 - 960) : sectorAt((i - 6) * 768 - 1536, t - 960);
      const current = wad.sectors[sector]!.special;
      if (current !== last) {
        changes.push(t, current);
        last = current;
      }
    }
    return changes;
  });
  return { blocked, incomplete, tracks };
}
