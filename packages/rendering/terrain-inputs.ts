import type { Scenario } from '../core/schema';
import { buildBaseTerrain, type TerrainMaterial, type TerrainPilotPatch } from './base-terrain';
import type { LandscapeMaterials } from './connected-terrain';
import { extendAnuireLandscape, landscapeBoundsFor } from './landscape-extent';
import type { SceneryRegion } from './source-geography';
import type { TerrainAnchor } from './terrain-placement';

export interface TerrainInputs {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  water: Uint8Array;
  provinces: Scenario['provinces'];
  material: TerrainMaterial;
  anchors: TerrainAnchor[];
  pilot?: TerrainPilotPatch;
  landscape?: LandscapeMaterials;
  scenery?: SceneryRegion[];
  expanded?: boolean;
}

// Shared by the browser worker and the offline preparation pass. In particular
// the meadow mips must use the same canvas resampler in both paths.
export function meadowMips(material: TerrainMaterial) {
  const source = new OffscreenCanvas(material.width, material.height);
  const cx = source.getContext('2d')!;
  const image = cx.createImageData(source.width, source.height);
  image.data.set(material.pixels);
  cx.putImageData(image, 0, 0);
  const materials = [material];
  for (const factor of [2, 4]) {
    const mip = new OffscreenCanvas(Math.ceil(source.width / factor), Math.ceil(source.height / factor));
    const context = mip.getContext('2d')!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, mip.width, mip.height);
    materials.push({
      width: mip.width,
      height: mip.height,
      pixels: context.getImageData(0, 0, mip.width, mip.height).data,
    });
  }
  return materials;
}

export function terrainModel(data: TerrainInputs, materials = meadowMips(data.material)) {
  const model = buildBaseTerrain(
    data.pixels, data.width, data.height, data.water, data.provinces, materials,
    // Supplementary sprites have their own ground fields. Feeding them into
    // native ridge linking could cast skirts inside the bitmap.
    data.expanded ? data.anchors.filter(a => a.region !== 'supplementary-landscape') : data.anchors,
    data.pilot, data.landscape, data.scenery,
  );
  if (data.expanded)
    extendAnuireLandscape(model, landscapeBoundsFor(data.provinces, model.width, model.height));
  return model;
}
