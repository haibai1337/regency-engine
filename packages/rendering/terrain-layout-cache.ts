import type { Scenario } from '../core/schema';
import { provinceRings } from '../core/geometry';
import exterior from './exterior-scenery.json';
import type { TerrainMaterial } from './base-terrain';
import type { SceneryRegion } from './source-geography';
import { terrainHash, terrainPlacementRevision } from './terrain-catalog';
import { TerrainCache, type TerrainSlot } from './terrain-cache';
import { traceTerrain, traceWater, type TerrainAnchor, type TerrainAspects } from './terrain-placement';

// HD.pack contains rendered ground, but the mask and individual sprite anchors
// are still needed by the live scene. Material colours do not affect placement.
export async function terrainLayout(
  cache: TerrainCache, source: TerrainMaterial, scenario: Scenario, aspects: TerrainAspects,
  scenery: SceneryRegion[], expanded: boolean,
) {
  const { pixels, width, height } = source;
  const count = scenario.provinces.length;
  const generation = cache.generation;
  let slot: TerrainSlot | undefined, mapHash: string | undefined;
  if (expanded && (count === 224 || count === 206) && typeof DecompressionStream !== 'undefined') {
    try {
      mapHash = await terrainHash(pixels.buffer as ArrayBuffer);
      const data = JSON.stringify([terrainPlacementRevision, mapHash, width, height, aspects,
        scenario.provinces.map(p => [p.id, provinceRings(p), p.terrain]), scenery, exterior]);
      slot = { key: count + '/layout', revision: await terrainHash(new TextEncoder().encode(data).buffer) };
      const hit = await cache.read(slot, async (blob, [length, size]) => {
        if (!length || !size || size > 8 * 1024 ** 2) throw Error('Invalid terrain layout');
        const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'));
        const bytes = await new Response(stream).arrayBuffer();
        if (bytes.byteLength !== size) throw Error('Incomplete terrain layout');
        const offset = width * height;
        const anchors: TerrainAnchor[] = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, offset)));
        if (!Array.isArray(anchors) || anchors.length !== length ||
            !anchors.every(a => Number.isFinite(a.x) && Number.isFinite(a.y) && a.width > 0 &&
              Number.isInteger(a.variant) && ['hills', 'forest', 'ridge'].includes(a.kind)))
          throw Error('Invalid terrain anchors');
        return { anchors, water: new Uint8Array(bytes.slice(0, offset)) };
      });
      if (hit) return { ...hit, mapHash, cached: true };
    } catch { /* Optional storage or hashing unavailable. */ }
  }

  const water = traceWater(pixels, width, height, scenario.provinces);
  const anchors = traceTerrain(pixels, width, height, scenario, water, aspects, scenery);
  if (slot && cache.writable && typeof CompressionStream !== 'undefined') {
    // Snapshot before supplementary anchors are appended or the mask is transferred.
    try {
      const snapshot = new Blob([water as Uint8Array<ArrayBuffer>, JSON.stringify(anchors)]);
      const info = [anchors.length, snapshot.size];
      const target = slot;
      void new Response(snapshot.stream().pipeThrough(new CompressionStream('gzip'))).blob()
        .then(blob => cache.write(target, blob, info, generation)).catch(() => {});
    } catch { /* Optional compression cannot prevent presenting the traced layout. */ }
  }
  return { anchors, water, mapHash, cached: false };
}
