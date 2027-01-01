import exterior from './exterior-scenery.json';
import { provinceRings } from '../core/geometry';
import { TERRAIN_GUTTER, TERRAIN_TILE_SIZE } from './base-terrain';
import type { TerrainInputs } from './terrain-inputs';

export const terrainGenerator = '__TERRAIN_GENERATOR__';
export const terrainPlacementRevision = '__TERRAIN_PLACEMENT__';
export const terrainShaderRevision = '__TERRAIN_SHADER__';

export async function terrainHash(bytes: ArrayBuffer) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, n => n.toString(16).padStart(2, '0')).join('');
}

// Compare effective decoded inputs, independent of file names, campaign state,
// engine-only provenance fields or how the assets were delivered.
export async function terrainFingerprint(data: TerrainInputs, mapHash?: string, local = false) {
  const l = data.landscape;
  if (!data.expanded) return;
  const complete = data.scenery?.length && !data.pilot && l?.ground && l.wetland;
  if (!complete && !local) return;
  const materials = [];
  for (const raster of [
    data, data.material, l?.hills, l?.granite, l?.ground?.lowlands, l?.ground?.woodland,
    l?.wetland?.marsh, l?.wetland?.sierra,
  ]) {
    if (!raster) {
      materials.push(null);
      continue;
    }
    materials.push([raster.width, raster.height, raster === data && mapHash
      ? mapHash : await terrainHash(raster.pixels.buffer as ArrayBuffer)]);
  }
  // Keep the exact v1 HD.pack encoding for the canonical material set.
  // A local variant with missing material roles or a pilot needs its own identity.
  if (!complete) {
    const p = data.pilot;
    materials.push(p ? [p.x, p.y, p.worldWidth, p.worldHeight, p.gain, p.material.width,
      p.material.height, await terrainHash(p.material.pixels.buffer as ArrayBuffer),
      await terrainHash(p.mask.buffer as ArrayBuffer)] : 'partial');
  }
  const input = JSON.stringify([
    TERRAIN_TILE_SIZE, TERRAIN_GUTTER, materials, await terrainHash(data.water.buffer as ArrayBuffer),
    data.provinces.map(p => [
      p.id, provinceRings(p), p.terrain, p.center, p.original?.level, p.original?.realmIndex,
    ]),
    data.anchors.filter(a => a.region !== 'supplementary-landscape')
      .map(a => [a.x, a.y, a.kind, a.variant, a.width, a.heightScale, a.aspect, a.provinceId, a.role]),
    data.scenery, { ...exterior, policy: '' },
  ]);
  return terrainHash(new TextEncoder().encode(input).buffer);
}
