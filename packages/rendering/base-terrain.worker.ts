import { paintTerrainPage, type BaseTerrainModel, type TerrainPage } from './base-terrain';
import { terrainModel, type TerrainInputs } from './terrain-inputs';
import { gpuCandidate, TerrainGPU, type TerrainMode } from './terrain-gpu';
import type { TerrainSlot } from './terrain-cache';

type Store = { slot: TerrainSlot; generation: number };
type Pixels = ReturnType<typeof paintTerrainPage>;
export interface TerrainTiming {
  modelMs: number;
  cpuMs?: number;
  gpuMs?: number;
  gpuBytes?: number;
  diff?: ReturnType<typeof differences>;
  error?: string;
}

export type TerrainWorkerRequest =
  | ({ type: 'init'; mode: TerrainMode; batch: boolean } & TerrainInputs)
  | { type: 'page'; page: TerrainPage; overview: boolean; mode: TerrainMode; store?: Store };

export interface TerrainBitmap {
  page: TerrainPage;
  ground: ImageBitmap;
  water: ImageBitmap | null;
  landscapeLinks: number;
  crossProvinceLinks: number;
}
export type TerrainWorkerReply =
  | { type: 'loaded' }
  | ({ type: 'page'; timing: TerrainTiming } & TerrainBitmap)
  | ({ type: 'store'; blob: Blob; info: number[]; gpu: boolean } & Store)
  | { type: 'error'; message: string };

const scope = self as unknown as {
  onmessage: (event: MessageEvent<TerrainWorkerRequest>) => void;
  postMessage: (message: TerrainWorkerReply, transfer?: Transferable[]) => void;
};
let model: BaseTerrainModel | undefined;
let modelMs = 0, gpu: TerrainGPU | undefined, gpuError = '', lastMiss = -Infinity;
let idle: ReturnType<typeof setTimeout> | undefined;

function differences(cpu: Pixels, accelerated: Pixels) {
  let max = 0, sum = 0, different = 0, alpha = 0, waterPixels = 0;
  for (let i = 0; i < cpu.ground.length; i += 4) {
    const mask = cpu.water?.[i+3] ?? 0;
    if (mask) waterPixels++;
    if (mask !== (accelerated.water?.[i+3] ?? 0)) alpha++;
    let delta = 0;
    for (let j = i; j < i+3; j++) {
      const error = Math.abs(cpu.ground[j]! - accelerated.ground[j]!);
      const wet = mask ? Math.abs(cpu.water![j]! - (accelerated.water?.[j] ?? 0)) : 0;
      delta = Math.max(delta, error, wet);
      sum += error + wet;
    }
    if (delta) different++;
    max = Math.max(max, delta);
  }
  return { max, sum, different, alpha, waterPixels, pixels: cpu.width*cpu.height };
}

function prepareGPU() {
  if (!gpu && !gpuError) {
    try { gpu = new TerrainGPU(); }
    catch (error) { gpuError = String(error); }
  }
}

// Use one packed backing and the same two Pixi frames as HD.pack. Start PNG
// encoding on a snapshot before transferring the image to the main thread.
let encoding: Promise<void> | undefined;
async function deliver(result: Pixels, page: TerrainPage, timing: TerrainTiming, store?: Store) {
  const { width, height, ground, water } = result;
  const canvas = new OffscreenCanvas(width, height * (water ? 2 : 1));
  const cx = canvas.getContext('2d', { willReadFrequently: true })!;
  const put = (pixels: Uint8ClampedArray, offset: number) =>
    cx.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, width, height), 0, offset);
  put(ground, 0);
  if (water) put(water, height);
  const landscapeLinks = model!.landscape?.links ?? 0;
  const crossProvinceLinks = model!.landscape?.crossProvinceLinks ?? 0;
  if (store && typeof canvas.convertToBlob === 'function') {
    // At most one encode plus the current worker job can hold a snapshot.
    await encoding;
    const info = [water ? 2 : 1, landscapeLinks, crossProvinceLinks];
    const encode = async () => {
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      scope.postMessage({ type: 'store', ...store, blob, info, gpu: timing.cpuMs === undefined });
    };
    encoding = encode().catch(() => { /* The transferable result remains usable without storage. */ });
  }
  const bitmap = canvas.transferToImageBitmap();
  scope.postMessage({
    type: 'page', page, ground: bitmap, water: water ? bitmap : null,
    landscapeLinks, crossProvinceLinks, timing,
  }, [bitmap]);
}

scope.onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      if (data.mode === 'compare' || data.mode === 'gpu' ||
          (data.mode === 'auto' && data.batch && data.landscape?.ground && data.landscape.wetland))
        prepareGPU(); // Overlap link with model preparation when the whole index is missing.
      const start = performance.now();
      model = terrainModel(data);
      modelMs = performance.now() - start;
      return;
    }
    if (!model) throw Error('Terrain worker has not received its source masks');
    const { page, overview } = data;
    const timing: TerrainTiming = { modelMs };
    let result: Pixels | undefined;
    const eligible = !overview && data.mode !== 'cpu' && gpuCandidate(model, page);
    // A cold link cost more than an isolated repair on UHD 620. Start it
    // during the second consecutive CPU job and reuse it for the burst.
    const prepare = eligible && data.mode === 'auto' && !gpu && performance.now() - lastMiss < 1500;
    if (prepare) {
      prepareGPU();
      timing.error = gpuError || undefined;
    }
    if (eligible && !prepare && (data.mode !== 'auto' || gpu)) {
      clearTimeout(idle);
      const start = performance.now();
      prepareGPU();
      if (gpu && !gpu.lost && !gpuError) {
        try {
          if (data.mode !== 'auto' || !gpu.compiling) {
            result = await gpu.paint(model, page);
            timing.gpuMs = performance.now() - start;
            timing.gpuBytes = gpu.bytes;
          }
        } catch (error) {
          if (!gpu.lost) gpuError = String(error);
          gpu.destroy();
        }
      }
      timing.error = gpuError || (gpu?.lost ? 'Terrain context lost' : undefined);
    }
    if (eligible) {
      lastMiss = performance.now();
      if (gpu) {
        clearTimeout(idle);
        idle = setTimeout(() => gpu?.destroy(), 15000);
      }
    }
    if (!result || data.mode === 'compare') {
      const start = performance.now();
      const cpu = paintTerrainPage(model, page, overview ? 0 : undefined);
      timing.cpuMs = performance.now() - start;
      if (result) timing.diff = differences(cpu, result);
      result = cpu;
    }
    await deliver(result, page, timing, data.store);
    if (overview && page.resolution < 1) {
      // Exercise the full-resolution material path while the UI presents the
      // overview. In Chromium, going straight from 0.5x to 2x left even repeated
      // tiles slow until the first 4x sample. Only warm a 32 x 32 texel patch.
      paintTerrainPage(model, {
        x: Math.floor(model.width / 2),
        y: Math.floor(model.height / 2),
        width: 8,
        height: 8,
        resolution: 4,
      }, 0);
    }
  } catch (error) {
    scope.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : 'Terrain synthesis failed',
    });
  }
};
scope.postMessage({ type: 'loaded' });
