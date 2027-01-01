export const terrainVersion = 1;
export const terrainIndex = (count: number) => 'enhancements/terrain-' + count + '.json';
export const terrainFile = (hash: string) => 'art/anuire/terrain/' + hash + '.png';

export interface TerrainCatalog {
  version: number;
  generator: string;
  inputs: string;
  landscapeLinks: number;
  crossProvinceLinks: number;
  tiles: Record<string, [hash: string, planes: 1 | 2]>;
}

const digest = /^[a-f0-9]{64}$/;
export function isTerrainCatalog(value: unknown, generator: string): value is TerrainCatalog {
  const c = value as TerrainCatalog | null;
  return !!c && c.version === terrainVersion && c.generator === generator && digest.test(c.inputs)
    && Number.isSafeInteger(c.landscapeLinks) && Number.isSafeInteger(c.crossProvinceLinks)
    && !!c.tiles && typeof c.tiles === 'object' && !Array.isArray(c.tiles);
}

export function validTerrainTile(tile?: TerrainCatalog['tiles'][string]) {
  return Array.isArray(tile) && tile.length === 2 && typeof tile[0] === 'string'
    && digest.test(tile[0]) && (tile[1] === 1 || tile[1] === 2);
}
