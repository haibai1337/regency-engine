import exterior from './exterior-scenery.json';
import { Container, ImageSource, Rectangle, Sprite, Texture } from 'pixi.js';
import type { Scenario } from '../core/schema';
import {
  TERRAIN_CACHE_BYTES,
  TERRAIN_GUTTER,
  cachedTerrainPage,
  terrainPageKey,
  terrainPageQueue,
  terrainPageBytes,
  type TerrainMaterial,
  type TerrainPage,
  type TerrainPilotPatch,
} from './base-terrain';
import type { TerrainBitmap } from './base-terrain.worker';
import { TerrainReader, closeTerrain, fetchTerrainCatalog } from './terrain-reader';
import { TerrainCache } from './terrain-cache';
import { TerrainMotion, TERRAIN_SETTLE_MS, terrainReadLimit, type TerrainCamera } from './terrain-camera';
import { landscapeBoundsFor } from './landscape-extent';
import type { TerrainAnchor } from './terrain-placement';
import type { LandscapeMaterials } from './connected-terrain';
import type { SceneryRegion } from './source-geography';

interface CachedPage {
  page: TerrainPage;
  ground: Sprite;
  water: Sprite | null;
  data: TerrainBitmap;
  textures: Texture[];
  bytes: number;
  used: number;
}
const bytes = (data: TerrainBitmap) => 4 * (
  data.ground.width * data.ground.height +
  (data.water && data.water !== data.ground ? data.water.width * data.water.height : 0)
);
const frameBudget = Math.max(terrainPageBytes(4), 4 * terrainPageBytes(2));
const extentKey = (pages: TerrainPage[]) => pages.length
  ? terrainPageKey(pages[0]!) + '/' + terrainPageKey(pages.at(-1)!) : '';

/** Progressive detail, asynchronous reads and a bounded LRU. The complete painted
 * overview is always present, so a cold page never leaves a hole in the map. */
export class TiledTerrainBase {
  readonly disk = new TerrainCache();
  readonly ground = new Container();
  readonly water = new Container();
  waterTexture: Texture | null = null;
  oceanTexture: Texture | null = null;
  private preview: CachedPage | null = null;
  /** Borrow the resident overview for local refraction. Never pin a detail page. */
  get overview() { return this.preview?.ground; }
  private fallbackWater = new Map<string, Sprite>();
  private fallbackTextures: Texture[] = [];
  private reader?: TerrainReader;
  private readonly lifetime = new AbortController();
  private index?: ReturnType<typeof fetchTerrainCatalog>;
  private cache = new Map<string, CachedPage>();
  private wanted = new Map<string, TerrainPage>();
  private queue = new Map<string, TerrainPage>();
  private active = new Map<string, AbortController>();
  private decoded = new Map<string, TerrainBitmap>();
  private motion = new TerrainMotion();
  private camera?: TerrainCamera;
  private width = 0;
  private height = 0;
  private coverage = '';
  private blockedAt = 0;
  private settleTimer?: number;
  private frame?: number;
  private lost = false;
  private restore = new Set<CachedPage>();
  private stopped = false;
  private clock = 0;
  private limit = 1;
  stats = {
    disk: this.disk.stats,
    synthesis: undefined as TerrainReader['synthesis'] | undefined,
    layoutMs: 0,
    layoutCached: false,
    memoryHits: 0,
    memoryRequests: 0,
    packed: false,
    reads: 0,
    fallbacks: 0,
    cancelled: 0,
    peakBytes: 0,
    peakUpload: 0,
    opaque: true,
    resident: 0,
    visible: 0,
    bytes: 0,
    pending: 0,
    resolution: 1,
    generated: 0,
    initMs: 0,
    lastPageMs: 0,
    error: '',
    pilot: false,
    terrainFirst: false,
    woodlandLowlands: false,
    terrainTransitions: false,
    wetlands: false,
    sourceGeography: false,
    sceneryObjects: 0,
    expandedLandscape: false,
    supplementaryObjects: 0,
    landscapeLinks: 0,
    crossProvinceLinks: 0,
  };
  constructor(
    private changed: () => void,
    private upload: (source: ImageSource) => void = () => {},
  ) {}

  preload(count: number) {
    this.index = fetchTerrainCatalog(count, this.lifetime.signal);
  }

  async load(
    source: TerrainMaterial,
    water: Uint8Array,
    provinces: Scenario['provinces'],
    material: TerrainMaterial,
    anchors: TerrainAnchor[],
    pilot?: TerrainPilotPatch,
    landscape?: LandscapeMaterials,
    scenery: SceneryRegion[] = [],
    expanded = false,
    mapHash?: string,
  ) {
    this.stats.pilot = Boolean(pilot);
    this.stats.terrainFirst = Boolean(landscape);
    this.stats.woodlandLowlands = Boolean(landscape?.ground);
    this.stats.terrainTransitions = Boolean(landscape?.wetland);
    this.stats.wetlands = Boolean(landscape?.wetland);
    this.stats.sourceGeography = scenery.length > 0;
    this.stats.expandedLandscape = expanded;
    this.stats.supplementaryObjects = anchors.filter(
      (a) => a.policy === exterior.policy,
    ).length;
    this.stats.sceneryObjects = anchors.filter(
      (a) => !a.provinceId && a.policy?.startsWith('sierra-scenery:'),
    ).length;
    if (this.stopped) return;
    const start = performance.now();
    const { width, height } = source;
    const reader = this.reader = new TerrainReader({
      get pixels() { return source.pixels; },
      width, height, water, provinces, material, anchors, pilot, landscape, scenery, expanded,
    }, this.disk);
    await reader.open(this.index, mapHash);
    this.stats.synthesis = reader.synthesis;
    this.index = undefined;
    this.stats.packed = reader.available;
    if (reader.available || this.stats.layoutCached) {
      const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
      this.limit = terrainReadLimit(navigator.hardwareConcurrency || 2, memory);
    }
    const bounds = expanded ? landscapeBoundsFor(provinces, width, height) : { x: 0, y: 0, width, height };
    const data = await reader.read({ ...bounds, resolution: expanded ? 0.5 : 1 }, undefined, true);
    if (this.stopped) {
      closeTerrain(data);
      return;
    }
    this.preview = this.install(data, false);
    this.waterTexture = this.preview.water?.texture ?? null;
    // A small seamless open-sea material, rather than repeating a cropped
    // map fragment containing transparent coastal pixels outside the world.
    const sea = document.createElement('canvas');
    sea.width = sea.height = 128;
    const context = sea.getContext('2d')!,
      image = context.createImageData(128, 128);
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) {
        const phase = (Math.PI * 2) / 128;
        const light =
          Math.sin(x * phase + Math.cos(y * phase)) * 0.8 +
          Math.cos((x + y * 2) * phase) * 0.6;
        const i = (y * 128 + x) * 4;
        image.data.set([37 + light, 72 + light, 79 + light, 255], i);
      }
    context.putImageData(image, 0, 0);
    this.oceanTexture = Texture.from(sea);
    this.stats.initMs = performance.now() - start;
    this.stats.reads = reader.hits;
    this.stats.fallbacks = reader.fallbacks;
    this.stats.landscapeLinks = data.landscapeLinks;
    this.stats.crossProvinceLinks = data.crossProvinceLinks;
  }

  private install(data: TerrainBitmap, tiled: boolean): CachedPage {
    const textures: Texture[] = [];
    const gutter = tiled ? TERRAIN_GUTTER : 0;
    const { page } = data;
    const width = page.width * page.resolution, height = page.height * page.resolution;
    const source = (resource: ImageBitmap) => {
      const image = new ImageSource({ resource, scaleMode: 'linear' });
      if (tiled) this.upload(image);
      return image;
    };
    const sprite = (image: ImageSource, host: Container, offset = 0) => {
      const texture = new Texture({
        source: image, frame: new Rectangle(gutter, gutter + offset, width, height),
      });
      textures.push(texture);
      const s = new Sprite(texture);
      s.position.set(page.x, page.y);
      s.width = page.width;
      s.height = page.height;
      s.visible = !tiled;
      host.addChild(s);
      return s;
    };
    const ground = source(data.ground);
    return {
      data, page, textures,
      ground: sprite(ground, this.ground),
      water: !data.water ? null : data.water === data.ground
        ? sprite(ground, this.water, height + 2 * gutter)
        : sprite(source(data.water), this.water),
      bytes: bytes(data),
      used: ++this.clock,
    };
  }

  private release(page: CachedPage) {
    this.restore.delete(page);
    if (!page.ground.destroyed) page.ground.destroy();
    if (page.water && !page.water.destroyed) page.water.destroy();
    const sources = new Set(page.textures.map(t => t.source));
    for (const texture of page.textures) texture.destroy(false);
    for (const source of sources) source.destroy();
    closeTerrain(page.data);
  }

  // Reserve before allocating a texture. A speculative page can never evict a
  // visible pair or its requested replacement, even when both levels coexist.
  private reserve(data: TerrainBitmap) {
    let extra = this.stats.bytes + bytes(data) - TERRAIN_CACHE_BYTES;
    if (extra <= 0) return true;
    const { x, y } = data.page;
    const replace = this.wanted.has(terrainPageKey(data.page));
    const victims = [...this.cache].filter(([key, p]) => {
      if (this.wanted.has(key)) return false;
      if (replace && p.page.x === x && p.page.y === y) return true;
      // A 2x substitute just uploaded in this batch isn't visible until present().
      if (p.ground.visible) return false;
      return !this.visibleCell(p.page) || this.cache.has(
        terrainPageKey({ ...p.page, resolution: this.stats.resolution }),
      );
    });
    victims.sort(([, a], [, b]) =>
      Number(a.ground.visible) - Number(b.ground.visible) || a.used - b.used,
    );
    let n = 0;
    while (extra > 0 && n < victims.length) extra -= victims[n++]![1].bytes;
    if (extra > 0) return false;
    for (const [key, page] of victims.slice(0, n)) {
      this.release(page);
      this.cache.delete(key);
      this.stats.bytes -= page.bytes;
    }
    return true;
  }

  private visibleCell(page: TerrainPage) {
    return this.wanted.has(terrainPageKey({ ...page, resolution: this.stats.resolution }));
  }

  private pump() {
    if (this.stopped || this.lost || !this.reader) return;
    for (const [key, page] of this.queue) {
      if (this.active.size >= this.limit || this.active.size + this.decoded.size >= this.limit + 1) break;
      if (this.active.has(key) || this.decoded.has(key)) continue;
      const controller = new AbortController();
      this.active.set(key, controller);
      const start = performance.now();
      this.reader.read(page, controller.signal).then(data => {
        if (this.stopped || !this.queue.has(key)) return closeTerrain(data);
        this.stats.lastPageMs = performance.now() - start;
        this.decoded.set(key, data);
        this.frame ??= requestAnimationFrame(this.flush);
      }).catch((error: Error) => {
        if (controller.signal.aborted || this.stopped) return;
        this.queue.delete(key);
        this.stats.error = error.message;
        this.changed();
      }).finally(() => {
        this.active.delete(key);
        this.pump();
      });
    }
  }

  contextLost(lost: boolean) {
    this.lost = lost;
    if (lost || this.stopped || !this.preview || !this.reader) return;
    // Pixi has invalidated its GL handles. Keep the bitmaps and re-admit
    // visible pairs through the same bounded queue as ordinary uploads.
    this.restore = new Set(this.cache.values());
    this.present();
    this.frame ??= requestAnimationFrame(this.flush);
    this.changed();
  }

  private flush = () => {
    this.frame = undefined;
    if (this.stopped || this.lost) return;
    let uploaded = 0, redraw = false;
    if (this.restore.size) {
      for (const target of this.wanted.values()) {
        const page = this.resident(target);
        if (!page || !this.restore.has(page)) continue;
        if (uploaded + page.bytes > frameBudget) break;
        for (const source of new Set(page.textures.map(t => t.source))) this.upload(source as ImageSource);
        this.restore.delete(page);
        uploaded += page.bytes;
        redraw = true;
      }
    }
    // Process decoded pages in current priority order, not network completion order.
    for (const key of this.queue.keys()) {
      const data = this.decoded.get(key);
      if (!data) continue;
      if (uploaded + bytes(data) > frameBudget) break;
      this.decoded.delete(key);
      this.queue.delete(key);
      if (!this.reserve(data)) {
        closeTerrain(data);
        // On zoom-out a viewport full of pinned 4× substitutes can leave no
        // room for new cells. Let smaller replacements through before retrying.
        if (this.wanted.has(key)) this.blockedAt ||= this.stats.pending;
        continue;
      }
      const cached = this.install(data, true);
      this.cache.set(key, cached);
      this.stats.bytes += cached.bytes;
      this.stats.generated++;
      uploaded += cached.bytes;
      redraw ||= this.visibleCell(data.page);
    }
    this.stats.peakUpload = Math.max(this.stats.peakUpload, uploaded);
    this.stats.peakBytes = Math.max(this.stats.peakBytes, this.stats.bytes);
    this.stats.resident = this.cache.size;
    this.stats.reads = this.reader!.hits;
    this.stats.fallbacks = this.reader!.fallbacks;
    if (redraw) {
      this.present();
      this.changed();
    }
    // Retry only after progress. Camera changes and settling replan separately.
    if (!this.queue.size && this.stats.pending < this.blockedAt &&
        !this.motion.moving && !this.motion.target) this.plan(true);
    if (this.decoded.size) this.frame ??= requestAnimationFrame(this.flush);
    this.pump();
  };

  // Create views of the shared water mask only for holes in partial coverage.
  // Drawing the whole mask behind detail would fill in transparent riverbanks.
  private showOverviewWater({ x, y, width, height }: TerrainPage) {
    const key = `${x}:${y}`;
    let sprite = this.fallbackWater.get(key);
    if (!sprite) {
      const { x: ox, y: oy, resolution: r } = this.preview!.page;
      const texture = new Texture({
        source: this.waterTexture!.source,
        frame: new Rectangle((x - ox) * r, this.waterTexture!.frame.y + (y - oy) * r, width * r, height * r),
      });
      sprite = new Sprite(texture);
      sprite.position.set(x, y);
      sprite.width = width;
      sprite.height = height;
      this.water.addChild(sprite);
      this.fallbackWater.set(key, sprite);
      this.fallbackTextures.push(texture);
    }
    sprite.visible = true;
  }
  private resident(target: TerrainPage) {
    const high = this.motion.moving && this.cache.get(terrainPageKey({ ...target, resolution: 4 }));
    return high || cachedTerrainPage(this.cache, target);
  }

  private present() {
    const preview = this.preview!;
    const missing: TerrainPage[] = [];
    const visible = new Set<CachedPage>();
    this.stats.pending = 0;
    for (const target of this.wanted.values()) {
      let page = this.resident(target);
      if (page && this.restore.has(page)) {
        this.frame ??= requestAnimationFrame(this.flush);
        page = undefined;
      }
      if (!page || !this.cache.has(terrainPageKey(target))) this.stats.pending++;
      if (!page) {
        missing.push(target);
        continue;
      }
      page.used = ++this.clock;
      visible.add(page);
    }
    for (const page of this.cache.values()) {
      page.ground.visible = visible.has(page);
      if (page.water) page.water.visible = page.ground.visible;
    }
    this.stats.visible = visible.size;
    preview.ground.visible = !this.wanted.size || missing.length > 0;
    if (preview.water) {
      for (const sprite of this.fallbackWater.values()) sprite.visible = false;
      preview.water.visible = !this.stats.visible;
      if (this.stats.visible) for (const page of missing) this.showOverviewWater(page);
    }
  }
  predict(target?: TerrainCamera) {
    const previous = this.motion.target;
    this.motion.target = target;
    if (this.camera && (target || (previous && !this.motion.moving))) this.plan(true);
  }

  view(x: number, y: number, scale: number, width: number, height: number) {
    if (!this.preview || this.stopped) return;
    const camera = { x, y, scale };
    const opening = !this.camera && this.stats.packed && scale >= 0.55 && scale < 0.8;
    const moved = this.motion.update(camera, performance.now());
    if (!moved && width === this.width && height === this.height) return;
    this.camera = camera;
    this.width = width;
    this.height = height;
    window.clearTimeout(this.settleTimer);
    if (this.motion.moving) {
      this.settleTimer = window.setTimeout(() => {
        this.motion.settle();
        this.plan(true);
        this.changed();
      }, TERRAIN_SETTLE_MS);
    }
    if (opening) {
      // The first campaign view is usually just below detail zoom. Warm the
      // opening province's Focus footprint only, never the entire overview.
      const focus = 1.1;
      this.motion.target = {
        x: width / 2 - (width / 2 - x) * focus / scale,
        y: height / 2 - (height / 2 - y) * focus / scale,
        scale: focus,
      };
    }
    this.plan();
    if (opening) this.motion.target = undefined;
  }

  private plan(force = false) {
    if (!this.preview || this.stopped || !this.camera) return;
    const bounds = this.preview.page;
    const { visible, forecast } = this.motion.plan(this.camera, this.width, this.height, bounds);
    const coverage = [extentKey(visible), extentKey(forecast.ahead), forecast.moving].join('|');
    if (!force && coverage === this.coverage) return;
    this.coverage = coverage;
    this.blockedAt = 0;
    const next = new Map(visible.map(p => [terrainPageKey(p), p]));
    for (const key of next.keys()) {
      if (this.wanted.has(key)) continue;
      this.stats.memoryRequests++;
      if (this.cache.has(key)) this.stats.memoryHits++;
    }
    this.wanted = next;
    this.stats.resolution = visible[0]?.resolution ?? bounds.resolution;
    const { x, y, scale } = this.camera;
    const cursor = this.motion.target?.cursor;
    const jobs = terrainPageQueue(visible, this.cache, bounds,
      ((cursor?.[0] ?? this.width / 2) - x) / scale,
      ((cursor?.[1] ?? this.height / 2) - y) / scale, forecast);
    this.queue = new Map(jobs.map(p => [terrainPageKey(p), p]));
    for (const [key, controller] of this.active) {
      if (!this.queue.has(key) && !controller.signal.aborted) {
        controller.abort();
        this.stats.cancelled++;
      }
    }
    for (const [key, data] of this.decoded) {
      if (this.queue.has(key)) continue;
      this.decoded.delete(key);
      closeTerrain(data);
    }
    this.present();
    this.pump();
  }

  destroy() {
    this.stopped = true;
    this.lifetime.abort();
    window.clearTimeout(this.settleTimer);
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    for (const controller of this.active.values()) controller.abort();
    this.reader?.destroy();
    this.reader = undefined;
    for (const data of this.decoded.values()) closeTerrain(data);
    this.decoded.clear();
    this.queue.clear();
    for (const page of this.cache.values()) this.release(page);
    for (const sprite of this.fallbackWater.values()) {
      if (!sprite.destroyed) sprite.destroy();
    }
    for (const texture of this.fallbackTextures) texture.destroy(false);
    this.fallbackTextures = [];
    this.fallbackWater.clear();
    this.cache.clear();
    if (this.preview) this.release(this.preview);
    this.preview = null;
    this.waterTexture = null;
    this.oceanTexture?.destroy(true);
    this.oceanTexture = null;
    for (const c of [this.ground, this.water]) if (!c.destroyed) c.destroy({ children: true });
  }
}
