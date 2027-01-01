import { TERRAIN_GUTTER, terrainPageKey, type TerrainPage } from './base-terrain';
import type { TerrainBitmap, TerrainTiming, TerrainWorkerReply, TerrainWorkerRequest } from './base-terrain.worker';
import { terrainFingerprint, terrainGenerator, terrainHash, terrainShaderRevision } from './terrain-catalog';
import { TerrainCache } from './terrain-cache';
import type { TerrainMode } from './terrain-gpu';
import {
  isTerrainCatalog, terrainFile, terrainIndex, validTerrainTile, type TerrainCatalog,
} from './terrain-format';
import type { TerrainInputs } from './terrain-inputs';

export function closeTerrain(data: TerrainBitmap) {
  data.ground.close();
  if (data.water !== data.ground) data.water?.close();
}

// Start the small index read alongside the atlases. Do not start a deadline
// immediately before the synchronous canopy and coast preparation.
export async function fetchTerrainCatalog(count: number, signal: AbortSignal) {
  if (count !== 224 && count !== 206) return;
  try {
    const response = await fetch('/' + terrainIndex(count), {
      cache: 'no-cache', signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    });
    if (!response.ok) return;
    const catalog: unknown = await response.json();
    if (isTerrainCatalog(catalog, terrainGenerator)) return catalog;
  } catch {
    // Older packs can lack the optional index entirely.
  }
}

export async function readTerrainTile(
  catalog: TerrainCatalog, page: TerrainPage, overview: boolean, signal: AbortSignal,
): Promise<TerrainBitmap> {
  const tile = catalog.tiles[overview ? 'overview' : terrainPageKey(page)];
  if (!tile || !validTerrainTile(tile))
    throw Error('Missing terrain tile');
  const [hash, planes] = tile;
  const response = await fetch('/' + terrainFile(hash), {
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  });
  if (!response.ok) throw Error('Terrain tile unavailable');
  const bytes = await response.arrayBuffer();
  if (await terrainHash(bytes) !== hash) throw Error('Incompatible terrain tile');
  signal.throwIfAborted();
  return decodeTerrain(bytes, page, overview, planes, catalog);
}

async function decodeTerrain(
  bytes: ArrayBuffer | Blob, page: TerrainPage, overview: boolean, planes: number,
  links: Pick<TerrainBitmap, 'landscapeLinks' | 'crossProvinceLinks'>,
): Promise<TerrainBitmap> {
  const gutter = overview ? 0 : TERRAIN_GUTTER * 2;
  const width = page.width * page.resolution + gutter;
  const height = (page.height * page.resolution + gutter) * planes;
  const header = new DataView(bytes instanceof Blob ? await bytes.slice(0, 24).arrayBuffer() : bytes);
  if ((planes !== 1 && planes !== 2) || header.byteLength < 24 || header.getUint32(0) !== 0x89504e47 ||
      header.getUint32(16) !== width || header.getUint32(20) !== height ||
      !Number.isSafeInteger(links.landscapeLinks) || !Number.isSafeInteger(links.crossProvinceLinks))
    throw Error('Incompatible terrain tile');
  const bitmap = await createImageBitmap(bytes instanceof Blob ? bytes : new Blob([bytes], { type: 'image/png' }));
  if (bitmap.width !== width || bitmap.height !== height) {
    bitmap.close();
    throw Error('Invalid terrain extent');
  }
  // Ground and water share one allocation and one decode, but remain separate
  // Pixi frames on opposite sides of the trees and mountains.
  return {
    page, ground: bitmap, water: planes === 2 ? bitmap : null,
    landscapeLinks: links.landscapeLinks, crossProvinceLinks: links.crossProvinceLinks,
  };
}

export class TerrainReader {
  private catalog?: TerrainCatalog;
  private worker?: Worker;
  private pending?: { resolve: (result: TerrainBitmap) => void; reject: (error: Error) => void };
  private serial = Promise.resolve();
  private failure?: Error;
  private readonly lifetime = new AbortController();
  hits = 0;
  fallbacks = 0;
  private fingerprint?: string;
  private revision?: Promise<string>;
  private readonly mode: TerrainMode;
  readonly synthesis = {
    cpu: 0, gpu: 0, modelMs: 0, cpuMs: 0, gpuMs: 0, gpuError: '',
    comparison: undefined as TerrainTiming['diff'],
  };
  get available() { return Boolean(this.catalog); }

  constructor(private readonly inputs: TerrainInputs, private readonly disk = new TerrainCache()) {
    const mode = new URLSearchParams(globalThis.location?.search).get('terrainGpu');
    this.mode = mode === 'cpu' || mode === 'gpu' || mode === 'compare' ? mode : 'auto';
  }

  async open(index = fetchTerrainCatalog(this.inputs.provinces.length, this.lifetime.signal), mapHash?: string) {
    if (!this.inputs.expanded) return;
    const catalog = await index;
    if (this.lifetime.signal.aborted) return;
    try {
      this.fingerprint = await terrainFingerprint(this.inputs, mapHash);
      if (catalog && catalog.inputs === this.fingerprint) this.catalog = catalog;
      this.fingerprint ??= await terrainFingerprint(this.inputs, mapHash, true);
    } catch {
      // Without a verifiable fingerprint keep using the original worker.
    }
  }

  private async slot(page: TerrainPage, overview: boolean) {
    if (!this.fingerprint || this.mode === 'compare') return;
    // The v1 pack fingerprint orders materials by role. Include the two extra
    // placement flags consumed by the live painter without changing HD.pack.
    const key = overview ? 'overview' : terrainPageKey(page);
    const tile = this.catalog?.tiles[key];
    this.revision ??= terrainHash(new TextEncoder().encode(JSON.stringify([
      'relief-png-1', terrainGenerator, this.fingerprint,
      'map,meadow,hills,granite,lowlands,woodland,marsh,sierra',
      this.inputs.anchors.filter(a => a.region !== 'supplementary-landscape')
        .map(a => [a.evidence, a.policy]),
    ])).buffer);
    return {
      key: this.inputs.provinces.length + '/' + key,
      revision: JSON.stringify([await this.revision, page.x, page.y, page.width, page.height,
        page.resolution, overview ? 0 : TERRAIN_GUTTER, validTerrainTile(tile) ? tile : null]),
    };
  }

  async read(page: TerrainPage, signal = this.lifetime.signal, overview = false) {
    signal.throwIfAborted();
    if (this.catalog) {
      try {
        const data = await readTerrainTile(this.catalog, page, overview, signal);
        this.hits++;
        this.disk.packed(this.inputs.provinces.length + '/' + (overview ? 'overview' : terrainPageKey(page)));
        return data;
      } catch {
        signal.throwIfAborted();
      }
    }
    const generation = this.disk.generation;
    const slot = await this.slot(page, overview).catch(() => undefined);
    if (slot) {
      const local = await this.disk.read(slot, (blob, info) =>
        decodeTerrain(blob, page, overview, info[0]!, {
          landscapeLinks: info[1]!, crossProvinceLinks: info[2]!,
        }), terrainShaderRevision);
      if (local) return local;
    }
    // Serialize only synthesis. A slow missing PNG must not stall valid reads.
    const result = this.serial.then(() => {
      signal.throwIfAborted();
      if (this.failure) throw this.failure;
      this.fallbacks++;
      return new Promise<TerrainBitmap>((resolve, reject) => {
        this.pending = { resolve, reject };
        const request: TerrainWorkerRequest = {
          type: 'page', page, overview, mode: this.mode,
          store: slot && this.disk.writable ? { slot, generation } : undefined,
        };
        if (this.worker) this.worker.postMessage(request);
        else this.startWorker(request);
      });
    });
    this.serial = result.then(() => {}, () => {});
    return result;
  }

  private startWorker(request: TerrainWorkerRequest) {
    const worker = new Worker(new URL('./base-terrain.worker.ts', import.meta.url), { type: 'module' });
    this.worker = worker;
    worker.onerror = event => this.stopWorker(Error(event.message));
    worker.onmessage = ({ data }: MessageEvent<TerrainWorkerReply>) => {
      if (data.type === 'error') return this.stopWorker(Error(data.message));
      if (data.type === 'store') {
        void this.disk.write(data.slot, data.blob, data.info, data.generation,
          data.gpu ? terrainShaderRevision : undefined);
        return;
      }
      if (data.type === 'loaded') {
        const input = this.inputs;
        const { landscape, material, pilot } = input;
        const init: TerrainWorkerRequest = {
          type: 'init', mode: this.mode, batch: !this.catalog, ...input,
        };
        worker.postMessage(init, [
          input.pixels.buffer, input.water.buffer, material.pixels.buffer,
          ...(pilot ? [pilot.material.pixels.buffer, pilot.mask.buffer] : []),
          ...(landscape ? [landscape.hills.pixels.buffer, landscape.granite.pixels.buffer] : []),
          ...(landscape?.ground
            ? [landscape.ground.lowlands.pixels.buffer, landscape.ground.woodland.pixels.buffer] : []),
          ...(landscape?.wetland
            ? [landscape.wetland.marsh.pixels.buffer, landscape.wetland.sierra.pixels.buffer] : []),
        ]);
        worker.postMessage(request);
        return;
      }
      const timing = data.timing;
      this.synthesis.modelMs = timing.modelMs;
      if (timing.diff) this.synthesis.comparison = timing.diff;
      if (timing.error || timing.gpuMs !== undefined) this.synthesis.gpuError = timing.error ?? '';
      if (timing.cpuMs !== undefined) {
        this.synthesis.cpu++;
        this.synthesis.cpuMs += timing.cpuMs;
      }
      if (timing.gpuMs !== undefined) {
        this.synthesis.gpu++;
        this.synthesis.gpuMs += timing.gpuMs;
      }
      if (this.pending) this.pending.resolve(data);
      else closeTerrain(data);
      this.pending = undefined;
    };
  }

  private stopWorker(error: Error) {
    this.failure = error;
    this.pending?.reject(error);
    this.pending = undefined;
    this.worker?.terminate();
    this.worker = undefined;
  }

  destroy() {
    this.lifetime.abort();
    this.stopWorker(Error('Terrain renderer disposed'));
  }
}
