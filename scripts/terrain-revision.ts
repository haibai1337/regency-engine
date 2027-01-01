import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

// Pin the renderer source, not a minified function or a machine-specific build ID.
export function terrainRevision(root: string, watch?: (file: string) => void) {
  const hash = createHash('sha256');
  for (const name of [
    '../core/geometry', 'base-terrain', 'connected-terrain', 'landscape-extent',
    'terrain-inputs', 'terrain-placement', 'terrain-regions', 'terrain-transitions',
    'source-geography', 'woodland-lowlands',
  ]) {
    const file = join(root, 'packages/rendering', name + '.ts');
    watch?.(file);
    const source = readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
    hash.update(name === 'base-terrain' ? source.split('// Runtime paging')[0]! : source);
  }
  return hash.digest('hex');
}

export const terrainTransform: Plugin['transform'] = function (code, id) {
  if (!id.endsWith('/terrain-catalog.ts')) return;
  const root = id.slice(0, id.lastIndexOf('/packages/rendering/'));
  const revision = (...names: string[]) => {
    const hash = createHash('sha256');
    for (const name of names) {
      const file = join(root, 'packages/rendering', name + '.ts');
      this.addWatchFile(file);
      hash.update(readFileSync(file, 'utf8').replaceAll('\r\n', '\n'));
    }
    return hash.digest('hex');
  };
  return code.replace('__TERRAIN_GENERATOR__', terrainRevision(root, file => this.addWatchFile(file)))
    .replace('__TERRAIN_PLACEMENT__', revision('../core/geometry', 'terrain-placement', 'terrain-regions', 'source-geography'))
    .replace('__TERRAIN_SHADER__', revision('terrain-gpu'));
};
