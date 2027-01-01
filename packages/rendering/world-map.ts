import {
  Application,
  Assets,
  Container,
  CanvasSource,
  ImageSource,
  Graphics,
  Rectangle,
  Sprite,
  Text,
  Texture,
  TilingSprite,
} from 'pixi.js';
import type { StoredCampaign as Campaign, Scenario } from '../core/schema';
import { strategicStacks, strategicArmy, stackSize } from '../core/army-stacks';
import { insideProvince, insideRing, provinceRings } from '../core/geometry';
import { sourcePotential } from '../core/selectors';
import type { MapCallbacks, MapView } from './types';
import type { AnuireResearch } from '../world-data/anuire-research';
import { MapBorders } from './map-borders';
import { RealmMagicLayer } from './realm-magic-layer';
import type { MagicFocus, MagicPoint } from './realm-magic-casts';
import {
  loadMapSymbols,
  mapSymbol,
  occupationPennant,
  placeMapSign,
  type MapSign,
} from './map-sign-art';
import {
  realmFontSize,
  realmLabelLayout,
  realmLabelPosition,
  type RealmLabelLayout,
} from './realm-labels';
import { MaritimeRoutes } from './maritime-routes';
import { charterBetween } from '../core/maritime';
import { holdingMarkers, type HoldingMarker } from './holding-markers';
import { TerrainIllustration } from './terrain-art';
import { architecturalSites, campaignQuays, mapPalaces, palaceIcon, palaceMarkers, type ArchitecturalSite } from './architecture';
import { originalPlaceGraphicIndex } from '../import-tools/art-identities';
import { landscapeBoundsFor, originalBayMargin } from './landscape-extent';
import { figureColorGroup, figureLiveryHex, loadFigurePalette, namedLiveryGroup, recolorFigurePixels } from './figure-livery';
import {
  MovementSheetCache, movementSheet, movementDirection, movementFrame, marchProgress, marchColumn,
  marchSheetKey, reliefMovementSheet, reliefMarchColumn, reliefFrameSize, reliefFigureExtent,
} from './strategic-movement';
import monsterFigures from '../import-tools/strategic-monsters.json';
import {
  figureAtlases,
  originalCharacterFigureNames,
  armyFigureResource,
  characterFigureResource,
  characterFigurePriority,
  stackFigureCharacter,
  enhancedCharacterFigure,
  regentFigure,
  regentFigures,
  type EnhancedCharacterFigure,
  armyFigurePosition,
  characterFigurePosition,
  figureScreenExtent,
} from './strategic-figures';
interface OriginalMapArt {
  map?: string;
  images: Record<string, string>;
  icons: readonly string[];
  troopIcons?: Record<number, string>;
}
interface FigureMarch {
  key: string;
  name: string;
  owner: string;
  provinceId: string;
  started: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  direction: NonNullable<ReturnType<typeof movementDirection>>;
  sprite: Sprite;
  stationary: Texture;
  sheetKey?: string;
  stripKey?: string;
  frames?: Texture[];
  requested?: boolean;
  column: number;
}
// These designs use natural skin, feathers or scales even where their hue overlaps cloth.
const naturalMonsterColors = new Set(['C_HPY', 'C_WYV', 'C_SPD', 'C_HEL']);
const sourcePoint = (point: unknown, fallback: [number, number]): [number, number] =>
  Array.isArray(point) &&
  point.length === 2 &&
  point.every((v) => typeof v === 'number' && Number.isFinite(v))
    ? (point as [number, number])
    : fallback;

/** Cached large-world renderer. Geometry is built once; selection never rebuilds the map. */
export class WorldMap {
  private app: Application | null = null;
  private world = new Container();
  private markers = new Container();
  private signs = new Container({ eventMode: 'none' });
  private signTextures = new Map<string, Texture>();
  private signMarkers = new Map<Sprite, MapSign>();
  private borders = new Container();
  private frontiers = new MapBorders();
  private magic: RealmMagicLayer;
  private names = new Container();
  private sites = new Container();
  private architecturalSprites = new Map<string, Sprite>();
  private architecturalBottom = new Map<string, number>();
  private lastSiteScale: number | undefined;
  private routes = new Graphics();
  private sailings = new MaritimeRoutes();
  private roadPreview = new Graphics();
  private contextLost = false;
  private terrainRedraw?: number;
  private onContextLost = () => {
    this.contextLost = true;
    this.terrain.contextLost(true);
  };
  private onContextRestored = () => {
    this.contextLost = false;
    this.terrain.contextLost(false);
  };
  private drawTerrain = () => {
    this.terrainRedraw = undefined;
    if (!this.ready || this.stopped || this.contextLost || this.tween !== null) return;
    // A tile commit changes neither the camera nor any overlays. A tween
    // already draws the complete scene on its next animation frame.
    this.host.dataset.baseTerrain = JSON.stringify(this.terrain.baseStats);
    this.app?.render();
  };
  private terrain = new TerrainIllustration(() => {
    if (this.drag) this.terrainRedraw ??= requestAnimationFrame(this.drawTerrain);
    else this.drawTerrain();
  }, source => this.app?.renderer.texture.initSource(source));
  private ocean: TilingSprite | null = null;
  private reliefReady = false;
  private sceneMarkers = new Map<
    Sprite,
    {
      role: 'army' | 'character' | 'site';
      provinceId: string;
      owner: string;
      width: number;
      figureId?: string;
      stackId?: string;
      resource?: string;
      regentId?: string;
      extent?: number;
      mirrored?: boolean;
      architecture?: ArchitecturalSite;
      holdingExtent?: number;
      holdingType?: string;
      palaceBadge?: Text;
    }
  >();
  private highlights = new Graphics();
  private selectedStack: string | undefined;
  private preparedMarch: string | undefined;
  private observer: ResizeObserver | null = null;
  private stopped = false;
  private ready = false;
  private scale = 1;
  private minimum = 1;
  private state: Campaign | null = null;
  private view: MapView = {
    selected: '',
    overlay: 'political',
    labels: true,
    presentation: 'relief',
    realmTint: false,
  };
  private lastState: Campaign | null = null;
  private overlay = '';
  private drag: { x: number; y: number; wx: number; wy: number; distance: number } | null = null;
  private hovered: string | null = null;
  private shapes = new Map<
    string,
    {
      graphics: Graphics;
      label: Text;
      tint: number;
      detail: number;
      bounds: number[];
      center: [number, number];
    }
  >();
  private realmLabels: { text: Text; layout?: RealmLabelLayout }[] = [];
  private visibleForces = new Set<string>();
  private owners = new Map<string, string>();
  private controls: { x: number; y: number; w: number; h: number }[] = [];
  private fitScale = 1;
  private originalArt: OriginalMapArt | null = null;
  private originalBackground: Sprite | null = null;
  private bayMargin: Sprite | null = null;
  private exteriorProvinces = false;
  private textures = new Map<string, Texture>();
  private holdingTextures = new Map<string, Texture>();
  private hdFigures = new Map<string, Texture>();
  private enhancedFigures = new Map<string, Texture>();
  private requestedEnhancedFigures = new Set<string>();
  private figurePalette: Uint8Array | null = null;
  private liveryTextures = new Map<string, Texture>();
  private liveryPixels = new Map<Texture, ImageData>();
  private activeLiveries = new Set<string>();
  private figureGrounding = new Map<Sprite, Graphics>();
  private foremostFigures = new Map<string, Sprite>();
  private tween: number | null = null;
  private cameraRevision = 0;
  private marches = new Map<string, FigureMarch>();
  private marchRAF: number | null = null;
  private movingFrames = new WeakMap<Texture, Texture[]>();
  private marchStrips = new Map<string, Texture>();
  private loadingMovement = new Set<() => void>();
  private movementCache = new MovementSheetCache<Texture>(
    (name) => this.loadMovementSheet(name),
    (texture) => {
      this.liveryPixels.delete(texture);
      texture.destroy(true);
    },
  );
  private textStyles = new WeakMap<Text, string>();
  private get illustrated() {
    return this.reliefReady && this.view.presentation !== 'original';
  }
  setOriginalArt(art: OriginalMapArt) {
    this.originalArt = art;
  }
  constructor(
    private host: HTMLElement,
    private scenario: Scenario,
    private callbacks: MapCallbacks,
  ) {
    this.magic = new RealmMagicLayer(scenario, this.frontiers, () => {
      this.orderMagic();
      if (!this.contextLost && !this.stopped && this.tween === null && this.marchRAF === null) this.app?.render();
    });
  }
  private get size() {
    return this.scenario.map ?? { width: 1400, height: 940 };
  }
  private get landscapeBounds() {
    return this.originalArt?.map
      ? landscapeBoundsFor(this.scenario.provinces, this.size.width, this.size.height)
      : { x: 0, y: 0, ...this.size };
  }
  private text(text: string, x: number, y: number, size = 16, color = '#f2e9cf') {
    const t = new Text({
      text,
      style: {
        fontFamily: 'Georgia, serif',
        fontWeight: this.originalArt ? 'bold' : 'normal',
        fontSize: size,
        fill: color,
        stroke: { color: '#253a35', width: 3 },
        align: 'center',
      },
    });
    t.anchor.set(0.5);
    t.position.set(x, y);
    return t;
  }
  private async loadFigures(art: OriginalMapArt) {
    const names = [
      ...new Set([
        ...art.icons,
        ...Object.values(art.troopIcons ?? {}),
        'A_INF',
        'CROWNA_A',
        ...originalCharacterFigureNames,
      ]),
    ];
    const icons = Promise.allSettled(
      names.map(async (name) => {
        const url = art.images[`UI/${name}.PCX`];
        if (url) {
          const t = await Assets.load<Texture>(url);
          if (this.stopped) return;
          t.source.scaleMode = 'linear';
          const trimmed = this.trimSprite(t);
          this.textures.set(name, trimmed);

        }
      }),
    ).then((results) => {
      if (this.stopped) return;
      this.host.dataset.originalIcons = results.every((r) => r.status === 'fulfilled')
        ? 'ready'
        : 'partial';
    });
    const atlases = Promise.allSettled(
      figureAtlases.map(async (atlas) => {
        const texture = await Assets.load<Texture>(
          '/original/enhanced/strategic-figures/' + atlas.file,
        );
        if (this.stopped) return;
        if (texture.width !== atlas.width || texture.height !== atlas.height)
          throw Error('Strategic atlas dimensions differ from its manifest');
        texture.source.scaleMode = 'linear';
        for (const frame of atlas.frames)
          this.hdFigures.set(
            frame.name,
            new Texture({
              source: texture.source,
              frame: new Rectangle(frame.x, frame.y, frame.width, frame.height),
            }),
          );
      }),
    );
    // Keep the earlier atlas as fallback if the small corrected monster pack is absent.
    const creatures = Assets.load<Texture>('/original/enhanced/strategic-figures/' + monsterFigures.file)
      .catch(() => undefined);
    const palace = Assets.load<Texture>(palaceIcon).catch(() => undefined);
    const sheet = loadMapSymbols().catch(() => undefined);
    const [, , corrected, building, symbols] = await Promise.all([
      icons, atlases, creatures, palace, sheet,
    ]);
    if (this.stopped) return;
    this.host.dataset.mapSymbols = symbols ? 'MAGIC40' : 'unavailable';
    if (symbols) {
      for (const kind of ['war', 'rebellion'] as const) {
        this.signTextures.set(kind, mapSymbol(symbols, kind, false));
        this.signTextures.set(kind + '-relief', mapSymbol(symbols, kind, true));
      }
    }
    if (building) {
      building.source.autoGenerateMipmaps = true;
      this.textures.set('palace', building);
    }
    if (corrected?.width === monsterFigures.width && corrected.height === monsterFigures.height) {
      corrected.source.scaleMode = 'linear';
      for (const f of monsterFigures.frames) {
        this.hdFigures.get(f.name)?.destroy(false);
        this.hdFigures.set(f.name, new Texture({
          source: corrected.source, frame: new Rectangle(f.x, f.y, f.width, f.height),
        }));
      }
    }
    this.host.dataset.figureArtwork = JSON.stringify({
      hd: this.hdFigures.size,
      required: figureAtlases.reduce((n, a) => n + a.frames.length, 0),
      fallback: 'original Sierra map figurine',
    });
    try {
      this.figurePalette = await loadFigurePalette();
      this.host.dataset.figureColors = 'native two-range realm palette';
    } catch {
      this.host.dataset.figureColors = 'source colors: native palette unavailable';
    }
  }
  async init() {
    // Pixi's inferred root drops the host for custom schemes ("regency://original/...").
    if (window.location.protocol === 'regency:')
      Assets.resolver.rootPath = new URL('/', window.location.href).href;
    const app = new Application();
    try {
      await app.init({
        resizeTo: this.host,
        preference: 'webgl',
        antialias: true,
        autoDensity: true,
        resolution: Math.min(window.devicePixelRatio, 2),
        background: '#304d53',
        autoStart: false,
      });
      if (this.stopped) {
        app.destroy(true, { children: true });
        return;
      }
      this.app = app;
      app.canvas.addEventListener('webglcontextlost', this.onContextLost);
      app.canvas.addEventListener('webglcontextrestored', this.onContextRestored);
      this.host.appendChild(app.canvas);
      app.canvas.setAttribute('role', 'img');
      app.canvas.setAttribute(
        'aria-label',
        'Strategic province map. Use the province list for keyboard selection.',
      );
      app.stage.addChild(this.world);
      this.world.addChild(
        new Graphics()
          .rect(
            this.landscapeBounds.x,
            this.landscapeBounds.y,
            this.landscapeBounds.width,
            this.landscapeBounds.height,
          )
          .fill('#304d53'),
      );
      // The Original fallback also needs the rings to draw the eastern provinces.
      this.frontiers.init(this.scenario.provinces);
      if (this.originalArt?.map) {
        const texture = await Assets.load<Texture>(this.originalArt.map);
        if (this.stopped) {
          app.destroy(true, { children: true });
          return;
        }
        texture.source.scaleMode = 'linear';
        const background = new Sprite(texture);
        this.originalBackground = background;
        background.width = this.size.width;
        background.height = this.size.height;
        const east = this.scenario.provinces.filter(p =>
          provinceRings(p).some(ring => ring.some(([x]) => x > this.size.width)));
        this.exteriorProvinces = east.length > 0;
        this.world.addChild(background);
        this.host.dataset.originalMap = 'aligned-1-to-1';
        const figures = this.loadFigures(this.originalArt);
        try {
          await this.terrain.load(texture, this.scenario);
          if (this.stopped) {
            this.terrain.destroy();
            return;
          }
          this.reliefReady = true;
          this.world.addChild(this.terrain.ground, this.terrain.objects, this.terrain.water);
          this.ocean = new TilingSprite({
            texture: this.terrain.oceanTexture!,
            width: this.host.clientWidth,
            height: this.host.clientHeight,
          });
          this.ocean.alpha = 0.58;
          app.stage.addChildAt(this.ocean, 0);
        } catch (error) {
          this.host.dataset.terrainError =
            error instanceof Error ? error.message : 'Illustrated terrain unavailable';
          // An optional illustration failure leaves the original map and all interactions usable.
          if (east.length) {
            const land = new Graphics();
            for (const p of east)
              this.path(land, p, p.terrain === 'forest' ? 0x526540 : p.terrain === 'hills' ? 0x987849 : 0xa28e61, 1);
            this.world.addChildAt(land, this.world.getChildIndex(background));
          }
        }
        // Keep the unscaled Sierra sprite above the supplementary landscape
        // in Original. Relief hides that sprite. Both use the same camera.
        if (east.length && this.reliefReady) this.world.addChild(background);
        if (east.some(p => p.regionId === 'kiergard-brechtur')) {
          const margin = originalBayMargin(texture.source.resource as HTMLImageElement);
          this.bayMargin = new Sprite(Texture.from(margin.canvas));
          this.bayMargin.position.set(this.size.width, margin.top);
          this.world.addChild(this.bayMargin);
        }
        this.host.dataset.terrainObjects = String(this.terrain.anchors.length);
        this.host.dataset.terrainKinds = JSON.stringify(
          this.terrain.anchors.reduce<Record<string, number>>(
            (counts, a) => ({ ...counts, [a.kind]: (counts[a.kind] ?? 0) + 1 }),
            {},
          ),
        );
        this.host.dataset.worldWidth = String(this.size.width);
        this.host.dataset.worldHeight = String(this.size.height);
        this.host.dataset.landscapeBounds = JSON.stringify(this.landscapeBounds);
        await figures;
        if (this.stopped) return;
      }
      this.world.addChild(
        this.routes,
        this.sailings.graphics,
        this.borders,
        this.magic.layer,
        this.frontiers.graphics,
        this.sites,
        this.magic.air,
        this.signs,
        this.markers,
        this.magic.gleams,
        this.names,
        this.highlights,
        this.roadPreview,
      );
      this.sites.sortableChildren = true;
      for (const p of this.scenario.provinces) {
        const graphics = new Graphics(),
          text = this.text(
            p.name,
            p.center[0],
            p.center[1] + 12,
            16,
            this.originalArt ? '#211a10' : '#f2e9cf',
          ),
          points = provinceRings(p).flat();
        this.shapes.set(p.id, {
          graphics,
          label: text,
          tint: -1,
          detail: 1.38,
          center: p.center,
          bounds: [
            Math.min(...points.map((p) => p[0])),
            Math.min(...points.map((p) => p[1])),
            Math.max(...points.map((p) => p[0])),
            Math.max(...points.map((p) => p[1])),
          ],
        });
        if (this.originalArt) text.style.stroke = { color: '#dccb9e', width: 1.5 };
        this.borders.addChild(graphics);
        this.names.addChild(text);
      }
      for (const r of this.scenario.realms) {
        const text = this.text(r.name.toUpperCase(), 0, 0, 19);
        text.label = r.id;
        this.realmLabels.push({ text });
        this.names.addChild(text);
      }
      this.host.dataset.sceneBuilds = '1';
      this.host.dataset.provinces = String(this.shapes.size);
      this.ready = true;
      this.host.addEventListener('pointerdown', this.down);
      this.host.addEventListener('pointermove', this.move);
      this.host.addEventListener('pointerup', this.up);
      this.host.addEventListener('contextmenu', this.inspect);
      this.host.addEventListener('pointercancel', this.cancel);
      this.host.addEventListener('pointerleave', this.leave);
      this.host.addEventListener('wheel', this.wheel, { passive: false });
      let viewportWidth = this.host.clientWidth,
        viewportHeight = this.host.clientHeight;
      // Maintenance can give way to the wider Actions map while assets are
      // loading, before the observer is registered. Size the first frame too.
      if (viewportWidth && viewportHeight &&
          (app.screen.width !== viewportWidth || app.screen.height !== viewportHeight)) {
        app.renderer.resize(viewportWidth, viewportHeight);
        if (this.ocean) {
          this.ocean.width = viewportWidth;
          this.ocean.height = viewportHeight;
        }
      }
      this.observer = new ResizeObserver(() => {
        if (viewportWidth === this.host.clientWidth && viewportHeight === this.host.clientHeight)
          return;
        if (!this.host.clientWidth || !this.host.clientHeight) return;
        const center = [
          (viewportWidth / 2 - this.world.x) / this.scale,
          (viewportHeight / 2 - this.world.y) / this.scale,
        ];
        const fitted = Math.abs(this.scale - this.fitScale) < 0.001;
        viewportWidth = this.host.clientWidth;
        viewportHeight = this.host.clientHeight;
        if (this.app) {
          this.app.renderer.resize(this.host.clientWidth, this.host.clientHeight);
          if (this.ocean) {
            this.ocean.width = viewportWidth;
            this.ocean.height = viewportHeight;
          }
          if (fitted) this.fit();
          else {
            this.minimum = Math.min(
              viewportWidth / this.landscapeBounds.width,
              viewportHeight / this.landscapeBounds.height,
            );
            this.scale = Math.max(this.minimum, this.scale);
            this.world.scale.set(this.scale);
            this.world.position.set(
              viewportWidth / 2 - center[0]! * this.scale,
              viewportHeight / 2 - center[1]! * this.scale,
            );
            this.constrain();
            this.labels();
            this.highlight();
          }
        }
      });
      this.observer.observe(this.host);
      this.fit(false);
      if (this.originalArt) {
        this.scale =
          Math.max(
            this.host.clientWidth / this.size.width,
            this.host.clientHeight / this.size.height,
          ) * 1.12;
        // Frame the peninsula and the whole strait on the native bitmap.
        // The extra southern margin remains available when panning.
        const region = this.scenario.provinces.find(p=>p.id === this.view.selected)?.regionId;
        if (region === 'mieres') this.scale = Math.max(this.scale, Math.min(this.host.clientWidth/830,this.host.clientHeight/500));
        if (region === 'kiergard-brechtur')
          this.scale = Math.max(this.scale, Math.min(this.host.clientWidth/710,this.host.clientHeight/570));
        this.world.scale.set(this.scale);
        const center = this.scenario.provinces.find((p) => p.id === this.view.selected)?.center ?? [
          this.size.width / 2,
          this.size.height / 2,
        ];
        this.world.position.set(
          this.host.clientWidth / 2 - center[0]! * this.scale,
          Math.max(
            this.host.clientHeight - this.size.height * this.scale,
            Math.min(0, this.host.clientHeight / 2 - center[1]! * this.scale),
          ),
        );
        this.constrain();
      }
      if (this.state) this.update(this.state, this.view);
      else this.render();
      this.callbacks.ready();
    } catch (error) {
      if (!this.stopped)
        this.callbacks.error(error instanceof Error ? error.message : 'Unable to initialize map');
    }
  }
  private raisedMagic = false;
  private orderMagic() {
    // Keep an airborne spell in front of the selection stroke, while the
    // markers, label ink and hit lists keep their normal priority.
    if (this.magic.foreground === this.raisedMagic) return;
    this.raisedMagic = this.magic.foreground;
    this.world.setChildIndex(this.highlights, this.world.getChildIndex(
      this.raisedMagic ? this.magic.air : this.names));
  }
  private render() {
    this.sailings.draw(this.scenario.maritimeRoutes,this.view,this.scale,this.hovered);
    if (this.originalBackground)
      this.originalBackground.visible = !this.illustrated || !this.terrain.baseStats.opaque;
    if (this.bayMargin) this.bayMargin.visible = !this.illustrated;
    this.host.dataset.cameraX = String(this.world.x);
    this.host.dataset.cameraY = String(this.world.y);
    this.host.dataset.mapScale = String(this.scale);
    this.host.dataset.presentation = this.illustrated ? 'relief' : 'original';
    this.host.dataset.selectedStack = this.view.selectedStack ?? this.selectedStack ?? '';
    const width = this.host.clientWidth,
      height = this.host.clientHeight;
    const compact = width < 1150 || height < 650;
    const selectedStack = this.view.selectedStack ?? this.selectedStack;
    this.foremostFigures.clear();
    for (const [sprite, ground] of this.figureGrounding) {
      const meta = this.sceneMarkers.get(sprite)!;
      // Co-located bodies otherwise show through the gaps between legs and wings.
      // Retain every independent stack for cycling and for separate marches.
      sprite.renderable = true;
      if (sprite.visible && (!this.marches.size || !this.marches.has(meta.role + ':' + meta.figureId))) {
        const front = this.foremostFigures.get(meta.provinceId);
        if (front && this.sceneMarkers.get(front)?.stackId === selectedStack) {
          sprite.renderable = false;
          ground.visible = false;
          continue;
        }
        if (front) {
          front.renderable = false;
          this.figureGrounding.get(front)!.visible = false;
        }
        this.foremostFigures.set(meta.provinceId, sprite);
      }
      ground.visible = this.illustrated && sprite.visible;
      if (!ground.visible) continue;
      ground.children[0]!.visible = meta.stackId === selectedStack;
      ground.position.copyFrom(sprite.position);
      const role = meta.role;
      const factor =
        role === 'army' || role === 'character'
          ? figureScreenExtent(role, compact, this.scale) / figureScreenExtent(role, compact)
          : 1;
      ground.scale.set(factor / this.scale);
    }
    const selectedFigure = selectedStack
      ? [...this.sceneMarkers].find(
          ([, m]) => m.role !== 'site' && m.stackId === selectedStack,
        )?.[0]
      : undefined;
    if (selectedFigure?.parent === this.markers)
      this.markers.setChildIndex(selectedFigure, this.markers.children.length - 1);
    if (selectedFigure && this.view.marchTargets)
      this.callbacks.stackAnchor?.(
        this.world.x + selectedFigure.x * this.scale,
        this.world.y + selectedFigure.y * this.scale,
        this.view.marchTargets.map((id) => {
          const [x, y] = this.scenario.provinces.find(p => p.id === id)!.center;
          return [this.world.x + x * this.scale, this.world.y + y * this.scale];
        }),
      );
    // Warm only the selected, visible figure. Leave direction and livery
    // creation until an actual move. Camera updates reuse the same request.
    if (!selectedStack) this.preparedMarch = undefined;
    if (this.illustrated && selectedFigure?.visible && this.view.animateMarches !== false) {
      const meta = this.sceneMarkers.get(selectedFigure);
      const key = meta?.resource && marchSheetKey(meta.resource, true, meta.regentId);
      if (key && key !== this.preparedMarch) {
        this.preparedMarch = key;
        const active = new Set([...this.marches.values()].map((m) => m.sheetKey ?? ''));
        void this.movementCache.get(key, active);
      }
    }
    this.magic.position({ x: this.world.x, y: this.world.y, zoom: this.scale, width, height },
      { markers: this.sceneMarkers, ground: this.figureGrounding });
    this.orderMagic();
    this.terrain.cull(this.world.x, this.world.y, this.scale, width, height);
    this.host.dataset.terrainBase = this.reliefReady ? 'tiled-reconstruction' : 'original';
    this.host.dataset.baseTerrain = JSON.stringify(this.terrain.baseStats);
    if (this.ocean) this.ocean.visible = this.illustrated;
    if (this.terrainRedraw !== undefined) {
      cancelAnimationFrame(this.terrainRedraw);
      this.terrainRedraw = undefined;
    }
    if (!this.contextLost) this.app?.render();
  }
  fit = (draw = true) => {
    this.stopTween();
    this.minimum = Math.min(
      this.host.clientWidth / this.landscapeBounds.width,
      this.host.clientHeight / this.landscapeBounds.height,
    );
    // Fit Anuire itself. The full supplementary landscape remains available
    // farther out and still defines the camera limits.
    this.fitScale = Math.min(
      this.host.clientWidth / this.size.width,
      this.host.clientHeight / this.size.height,
    );
    this.scale = this.fitScale;
    this.world.scale.set(this.scale);
    this.world.position.set(
      (this.host.clientWidth - this.size.width * this.scale) / 2,
      (this.host.clientHeight - this.size.height * this.scale) / 2,
    );
    this.constrain();
    if (draw) {
      this.labels();
      this.highlight();
    }
  };
  zoom(factor: number, x = this.host.clientWidth / 2, y = this.host.clientHeight / 2) {
    const old = this.scale;
    const maximum =
      Math.min(this.host.clientWidth / this.size.width, this.host.clientHeight / this.size.height) *
      14;
    const target = Math.max(this.minimum, Math.min(maximum, old * factor));
    this.animate(
      target,
      x - ((x - this.world.x) * target) / old,
      y - ((y - this.world.y) * target) / old,
      [x, y],
    );
  }
  focus(id: string) {
    const p = this.scenario.provinces.find((p) => p.id === id);
    if (!p) return;
    const scale = Math.max(this.minimum * 3.8, 1.1);
    // The road inspector occupies the right half; frame its route in the exposed map.
    const centerX = this.host.clientWidth * (this.view?.roadPreview?.length ? 0.25 : 0.5);
    this.animate(
      scale,
      centerX - p.center[0] * scale,
      this.host.clientHeight / 2 - p.center[1] * scale,
    );
  }
  private focusMagic: MagicFocus = (ids, instant, sequence, headroom = 0) => {
    if (this.view.observeOnly || this.drag) return;
    const width = this.view.magicViewportWidth ?? this.host.clientWidth, height = this.host.clientHeight;
    const origin = sequence?.origin, end = sequence?.destination;
    if (origin && sequence) {
      const { above, below, radius } = sequence.bounds;
      const close = sequence.cast.kind === 'raze';
      const fit = (dx: number, dy: number) => Math.max(this.minimum, Math.min(
        (width - 30) / (radius * 2 + dx), (height - 110) / (above + below + dy),
        Math.max(close ? 3.65 : 2.6, this.scale), this.fitScale * 14));
      const pair = end && fit(Math.abs(origin.x - end.x), Math.abs(origin.y - end.y));
      const together = pair && pair >= 1.5;
      const zoom = together ? pair : fit(0, 0);
      const frame = (point: MagicPoint, ms: number) => {
        const x = width / 2 - point.x * zoom;
        const y = height / 2 + 20 - (point.y - (above - below) / 2) * zoom;
        if (instant) {
          this.stopTween();
          this.scale = zoom;
          this.world.scale.set(zoom);
          this.world.position.copyFrom(this.constrainedPosition(x, y, zoom));
          this.labels();
        } else this.animate(zoom, x, y, undefined, ms);
      };
      const first = end && together ? { x: (origin.x + end.x) / 2, y: (origin.y + end.y) / 2 }
        : instant && end ? end : origin;
      const pan = this.scale < (close ? Math.min(3.2, zoom) : 1.85) || [first, ...(end && together ? [origin, end] : [])].some(a =>
        this.world.x + (a.x - radius) * this.scale < 12 || this.world.x + (a.x + radius) * this.scale > width - 12 ||
        this.world.y + (a.y - above) * this.scale < 65 || this.world.y + (a.y + below) * this.scale > height - 20);
      if (pan) frame(first, 310);
      const revision = this.cameraRevision;
      return { pan: pan && !instant, follow: end && !together && !instant ? () => {
        if (revision === this.cameraRevision && this.illustrated && !this.view.observeOnly && !this.drag)
          frame(end, 650);
      } : undefined };
    }
    const bounds = ids.flatMap(id => this.shapes.get(id)?.bounds ?? []);
    if (!bounds.length) return;
    const side = (index: number) => bounds.filter((_, i) => i % 4 === index);
    const left = Math.min(...side(0)), right = Math.max(...side(2));
    const top = Math.min(...side(1)) - headroom, bottom = Math.max(...side(3));
    const scale = Math.max(this.minimum, Math.min(
      (width - 52) / (right - left), (height - 160) / (bottom - top + 32),
      Math.max(2.35, this.scale), this.fitScale * 14,
    ));
    if (this.scale >= Math.min(1.75, scale) && this.world.x + left * this.scale > 24 &&
        this.world.x + right * this.scale < width - 24 && this.world.y + top * this.scale > 108 &&
        this.world.y + bottom * this.scale < height - 46) return;
    const x = width / 2 - (left + right) * 0.5 * scale;
    const y = height / 2 + 38 - (top + bottom) * 0.5 * scale;
    if (!instant) this.animate(scale, x, y, undefined, 310);
    else {
      this.stopTween();
      this.scale = scale;
      this.world.scale.set(scale);
      this.world.position.copyFrom(this.constrainedPosition(x, y, scale));
    }
    return { pan: !instant };
  };
  private constrainedPosition(x: number, y: number, scale: number) {
    const b = this.landscapeBounds;
    const clamp = (v: number, origin: number, extent: number, viewport: number) =>
      extent * scale < viewport
        ? (viewport - extent * scale) / 2 - origin * scale
        : Math.max(viewport - (origin + extent) * scale, Math.min(-origin * scale, v));
    return {
      x: clamp(x, b.x, b.width, this.host.clientWidth),
      y: clamp(y, b.y, b.height, this.host.clientHeight),
    };
  }
  private constrain() {
    this.world.position.copyFrom(this.constrainedPosition(this.world.x, this.world.y, this.scale));
  }
  private stopTween() {
    this.cameraRevision++;
    if (this.tween !== null) cancelAnimationFrame(this.tween);
    this.tween = null;
    this.terrain.predict();
  }
  private animate(scale: number, x: number, y: number, cursor?: readonly [number, number], duration = 150) {
    this.stopTween();
    if (this.illustrated) this.terrain.predict({
      ...this.constrainedPosition(x, y, scale), scale, cursor,
    });
    const start = performance.now(),
      oldScale = this.scale,
      ox = this.world.x,
      oy = this.world.y;
    const frame = (time: number) => {
      if (this.stopped) return;
      // A costly first terrain frame can deliver an rAF timestamp preceding
      // this tween's start. Keep interpolation inside its intended interval.
      const progress = Math.max(0, Math.min(1, (time - start) / duration)),
        ease = 1 - (1 - progress) ** 3;
      this.scale = oldScale + (scale - oldScale) * ease;
      this.world.scale.set(this.scale);
      this.world.position.set(ox + (x - ox) * ease, oy + (y - oy) * ease);
      this.constrain();
      if (progress === 1) this.terrain.predict();
      this.labels();
      this.highlight();
      this.tween = progress < 1 ? requestAnimationFrame(frame) : null;
    };
    this.tween = requestAnimationFrame(frame);
  }
  private location(event: MouseEvent) {
    const b = this.host.getBoundingClientRect();
    // Scaled Full HD surfaces receive pointer positions in viewport pixels.
    return [
      (event.clientX - b.left) * this.host.clientWidth / b.width,
      (event.clientY - b.top) * this.host.clientHeight / b.height,
    ] as const;
  }
  private hit(x: number, y: number, routes = false) {
    const wx = (x - this.world.x) / this.scale,
      wy = (y - this.world.y) / this.scale;
    return (
      this.scenario.provinces.find((p) => {
        const b = this.shapes.get(p.id)!.bounds;
        return (
          wx >= b[0]! && wy >= b[1]! && wx <= b[2]! && wy <= b[3]! && insideProvince(wx, wy, p)
        );
      })?.id ?? (routes ? this.sailings.hit(wx,wy) : null)
    );
  }
  private down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.stopTween();
    const [x, y] = this.location(e);
    this.drag = { x: x!, y: y!, wx: this.world.x, wy: this.world.y, distance: 0 };
    this.host.setPointerCapture(e.pointerId);
  };
  private move = (e: PointerEvent) => {
    const [x, y] = this.location(e);
    if (this.drag) {
      this.drag.distance = Math.max(
        this.drag.distance,
        Math.hypot(x! - this.drag.x, y! - this.drag.y),
      );
      if (this.drag.distance > 4) {
        if (this.hovered) {
          this.hovered = null;
          this.callbacks.hover(null);
          this.highlight(false);
        }
        this.world.position.set(this.drag.wx + x! - this.drag.x, this.drag.wy + y! - this.drag.y);
        this.constrain();
        // All placed labels move with the world. Recheck the screen edges
        // periodically and on release instead of laying out every pointer event.
        if (
          Math.max(Math.abs(this.world.x - this.layoutX), Math.abs(this.world.y - this.layoutY)) >=
          32
        )
          this.labels();
        this.render();
      }
      return;
    }
    const id = this.hit(x!, y!, true);
    if (id !== this.hovered) {
      this.hovered = id;
      this.host.style.cursor = id ? 'pointer' : 'grab';
      this.callbacks.hover(id);
      this.labels();
      this.highlight();
    }
  };
  private up = (e: PointerEvent) => {
    if (e.button !== 0) return;
    if (this.drag && this.drag.distance <= 4) {
      const [x, y] = this.location(e);
      // Pointer capture keeps map drags reliable but retargets pointerup away
      // from Pixi's canvas. Resolve existing marker bounds in this same path.
      const figures = [...this.sceneMarkers].reverse().filter(([sprite, meta]) => {
        if (meta.role === 'site' || !sprite.visible) return false;
        const target = sprite.renderable ? sprite : this.foremostFigures.get(meta.provinceId);
        return target?.getBounds().containsPoint(x!, y!);
      });
      const current = this.view.selectedStack ?? this.selectedStack;
      // Start on the visible figure. Cycle by stable stack ID after selection
      // so bringing the chosen figure forward cannot change the cycle.
      if (current && figures.some(([, meta]) => meta.stackId === current))
        figures.sort((a, b) => (a[1].stackId ?? '').localeCompare(b[1].stackId ?? ''));
      const prior = figures.findIndex(([, meta]) => meta.stackId === current);
      const meta = prior < 0
        ? figures.find(([sprite]) => sprite.renderable)?.[1]
        : figures[(prior + 1) % figures.length]?.[1];
      if (meta?.stackId && this.callbacks.selectArmy) {
        this.selectedStack = meta.stackId;
        this.callbacks.selectArmy(meta.stackId);
        this.render();
      }
      else {
        const id = meta?.provinceId ?? this.hit(x!, y!, true);
        if (id) {
          // Building icons are inspection targets. Only open ground starts a paid march.
          const site = this.view.marchTargets?.includes(id) && [...this.sceneMarkers].some(
            ([sprite, marker]) => marker.role === 'site' && sprite.visible && sprite.renderable &&
              (sprite.getBounds().containsPoint(x, y) ||
                (marker.palaceBadge?.visible && marker.palaceBadge.getBounds().containsPoint(x, y))),
          );
          this.callbacks.select(id, site);
        }
      }
    }
    this.cancel(e);
  };
  private inspect = (e: MouseEvent) => {
    if (this.drag) return;
    const [x, y] = this.location(e);
    const hits = [...this.sceneMarkers].reverse().filter(([sprite, meta]) =>
      meta.role !== 'site' && sprite.visible && sprite.renderable && sprite.getBounds().containsPoint(x, y),
    );
    const top = (hits.find(([, meta]) => meta.stackId === (this.view.selectedStack ?? this.selectedStack)) ?? hits[0])?.[1];
    // Respect the same visible stack order/bounds as left-click, in either presentation.
    if (!top?.figureId) return;
    const stack = top.stackId && this.state ? strategicArmy(this.state, top.stackId) : undefined;
    if (stack && stackSize(stack) > 1 && this.callbacks.inspectArmy) {
      e.preventDefault(); this.callbacks.inspectArmy(stack.id);
    } else if (top.role === 'character' && this.callbacks.inspectCharacter &&
        this.state?.characters?.some((c) => c.id === top.figureId && c.regentId)) {
      e.preventDefault(); this.callbacks.inspectCharacter(top.figureId);
    } else if (top.role === 'army' && this.callbacks.inspectArmy &&
        this.state?.armies.some((a) => a.id === top.figureId)) {
      e.preventDefault(); this.callbacks.inspectArmy(top.figureId);
    }
  };
  private cancel = (e: PointerEvent) => {
    const moved = this.drag && this.drag.distance > 4;
    this.drag = null;
    if (moved) {
      this.hovered = null;
      this.callbacks.hover(null);
      this.labels();
      this.highlight();
    }
    if (this.host.hasPointerCapture(e.pointerId)) this.host.releasePointerCapture(e.pointerId);
  };
  private leave = () => {
    if (!this.drag && this.hovered) {
      this.hovered = null;
      this.callbacks.hover(null);
      this.labels();
      this.highlight();
    }
  };
  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    const [x, y] = this.location(e);
    this.zoom(Math.exp(-Math.max(-160, Math.min(160, e.deltaY)) * 0.0014), x, y);
  };
  private layoutX = NaN;
  private layoutY = NaN;
  private labels() {
    this.layoutX = this.world.x;
    this.layoutY = this.world.y;
    const width = this.host.clientWidth,
      height = this.host.clientHeight,
      z = this.scale;
    const compact = width < 1150 || height < 650;
    const closeDetail = this.originalArt ? z > 1.05 : z > this.minimum * 3;
    this.frontiers.zoom(z);
    const sx = (x: number) => this.world.x + x * z;
    const sy = (y: number) => this.world.y + y * z;
    type Box = { x: number; y: number; w: number; h: number };
    // Measure the actual map chrome outside the drag loop. Review hosts
    // without controls reserve no space.
    if (!this.drag) {
      const map = this.host.getBoundingClientRect();
      const localX = width / map.width, localY = height / map.height;
      this.controls = [];
      const cover = (el: Element | null | undefined) => {
        if (!el) return;
        const b = el.getBoundingClientRect();
        if (
          b.width &&
          b.height &&
          b.bottom > map.top &&
          b.top < map.bottom &&
          b.right > map.left &&
          b.left < map.right
        )
          this.controls.push({
            x: (b.left - map.left + b.width / 2) * localX,
            y: (b.top - map.top + b.height / 2) * localY,
            w: b.width * localX,
            h: b.height * localY,
          });
      };
      cover(this.host.parentElement?.querySelector('.map-tools'));
      cover(this.host.parentElement?.querySelector('.map-presentation'));
      cover(this.host.ownerDocument.querySelector('.autoplay-controls'));
    }
    const occupied: Box[] = this.controls.slice();
    const overlaps = (box: Box, boxes = occupied, pad = 3) => {
      for (const other of boxes)
        if (
          Math.abs(other.x - box.x) < (other.w + box.w) / 2 + pad &&
          Math.abs(other.y - box.y) < (other.h + box.h) / 2 + pad
        ) return true;
      return false;
    };
    const outside = (x: number, y: number, margin: number) =>
      x < -margin || x > width + margin || y < -margin || y > height + margin;
    // A dense holdings view can contain hundreds of symbols. Only test
    // those in the screen rows crossed by the candidate text.
    const icons: Box[][] = [];
    const row = (y: number) => Math.max(0, Math.floor(y / 48));
    const icon = (s: Sprite) => {
      const w = s.width * z,
        h = s.height * z;
      const box = { x: sx(s.x), y: sy(s.y) + (0.5 - s.anchor.y) * h, w, h };
      for (let i = row(box.y - h / 2); i <= row(box.y + h / 2); i++)
        (icons[i] ??= []).push(box);
    };
    const overlapsIcon = (box: Box) => {
      const half = box.h / 2 + 1;
      for (let i = row(box.y - half); i <= row(box.y + half); i++) {
        const group = icons[i];
        if (group && overlaps(box, group, 1)) return true;
      }
      return false;
    };
    for (const site of this.architecturalSprites.values()) {
      const meta = this.sceneMarkers.get(site)!;
      site.visible =
        !outside(sx(site.x), sy(site.y), Math.max(site.height, site.width) * z + 32) &&
        (site.label !== 'guild-seat' || z >= 0.72 || meta.provinceId === this.view.selected);
      if (site.visible && site.label !== 'guild-seat') icon(site);
    }
    const forceRight = new Map<string, number>();
    const counters: Text[] = [];
    let selectedPalace = false;
    for (const child of this.markers.children) {
      if (child instanceof Text) {
        if (child.label !== 'palace-badge') counters.push(child);
        continue;
      }
      if (!(child instanceof Sprite)) continue;
      const meta = this.sceneMarkers.get(child)!;
      const figure = meta.role !== 'site';
      child.visible =
        !outside(sx(child.x), sy(child.y), 140) &&
        (!figure ||
          (this.view.showUnits !== false &&
            (!this.illustrated ||
              closeDetail ||
              this.view.overlay === 'military' ||
              meta.provinceId === this.view.selected ||
              this.visibleForces.has(meta.owner))));
      if (meta.palaceBadge) {
        const badge = meta.palaceBadge;
        const size = Math.min(72, Math.max(15, meta.width * z));
        child.scale.set(size / (z * Math.max(child.texture.width, child.texture.height)));
        badge.visible = child.visible && size >= 23;
        if (child.visible) {
          occupied.push({ x: sx(child.x), y: sy(child.y), w: size, h: size });
          if (badge.visible) {
            if (meta.provinceId === this.view.selected) selectedPalace = true;
            badge.scale.set(1 / z);
            badge.position.set(child.x + child.width * 0.39, child.y + child.height * 0.35);
            occupied.push({ x: sx(badge.x), y: sy(badge.y), w: badge.width * z, h: badge.height * z });
          }
        }
        continue;
      }
      if (!child.visible && this.lastSiteScale === z) continue;
      const markerScale =
        (meta.holdingExtent !== undefined
          ? Math.min(compact ? 29 : 33, meta.holdingExtent * z)
          : meta.role !== 'site'
          ? figureScreenExtent(meta.role, compact, z, meta.resource, meta.regentId)
          : compact
            ? 20
            : 24) /
        ((meta.extent ?? Math.max(child.texture.width, child.texture.height)) * z);
      child.scale.set(meta.mirrored ? -markerScale : markerScale, markerScale);
      if (!child.visible) continue;
      if (figure) {
        forceRight.set(
          meta.provinceId,
          Math.max(forceRight.get(meta.provinceId) ?? -Infinity, child.x + child.width / 2),
        );
      }
      icon(child);
    }
    // Signs are passive overlays. Reserve their visible bounds before names
    // and counters, and try a smaller clear spot before sharing space with art.
    const signCost = (wx: number, wy: number, size: number) => {
      const x = sx(wx), y = sy(wy);
      if (x < size / 2 || x > width - size / 2 || y < size / 2 || y > height - size / 2)
        return Infinity;
      const box = { x, y, w: size, h: size };
      if (overlaps(box)) return Infinity;
      return overlapsIcon(box) ? 1 : 0;
    };
    const signedProvinces = new Set<string>();
    for (const [sprite, sign] of this.signMarkers) {
      const point = placeMapSign(sign, z, signCost);
      sprite.visible = !!point;
      if (!point) continue;
      const { x, y, size } = point;
      if (sign.province) signedProvinces.add(sign.province.id);
      sprite.position.set(x, y);
      sprite.scale.set(size / (z * sprite.texture.width));
      occupied.push({ x: sx(x), y: sy(y), w: size, h: size });
    }
    const measure = (text: Text, pixels: number, realm: boolean) => {
      text.scale.set(1 / z);
      const styleKey = `${pixels}:${this.illustrated}`;
      if (this.textStyles.get(text) !== styleKey) {
        text.style.fontSize = pixels;
        text.style.stroke = {
          color: this.illustrated ? '#211d15' : this.originalArt ? '#f4e4bc' : '#243931',
          width: this.illustrated ? 3.5 : 2.5,
        };
        text.style.fill = this.illustrated
          ? realm
            ? '#ffdc90'
            : '#fff6dc'
          : this.originalArt
            ? '#211a10'
            : '#f2e9cf';
        this.textStyles.set(text, styleKey);
      }
      return { w: text.width * z, h: text.height * z };
    };
    const province = (id: string, force = false) => {
      const item = this.shapes.get(id);
      if (!item || (!this.view.labels && !force)) return;
      const [cx, cy] = item.center;
      const bottom = this.architecturalBottom.get(id) ?? -Infinity;
      // The coastal port and keep flank the capital. Leave the space
      // between them for its two-line name and province levels.
      const anchors: [number, number][] = [
        [cx, id === 'mieres-seaward' ? cy + 31 / z : Math.max(cy + 24 / z, bottom + 20 / z)],
        item.center,
      ];
      if (!anchors.some(([x, y]) => !outside(sx(x), sy(y), 56))) return;
      const text = item.label;
      const pixels = id === this.view.selected ? (compact ? 17 : 19) : compact ? 14 : 16;
      const { w, h } = measure(text, pixels, false);
      // Allow the two-line name to sit on either side of central warning art.
      if (signedProvinces.has(id)) {
        const shift = (w / 2 + 29) / z;
        anchors.push([cx + shift, cy], [cx - shift, cy]);
      }
      const offsets = [0, -0.65 * h, h, -1.6 * h];
      for (let pass = 0; pass <= Number(force); pass++) {
        for (const [wx, wy] of anchors) {
          const x = sx(wx);
          if (x - w / 2 < 4 || x + w / 2 > width - 4) continue;
          for (const dy of offsets) {
            const y = sy(wy) + dy;
            if (y - h / 2 < 4 || y + h / 2 > height - 4) continue;
            const box = { x, y, w, h };
            if (overlaps(box) || (!pass && overlapsIcon(box)) || this.hit(x, y) !== id) continue;
            text.position.set(wx, wy + dy / z);
            text.visible = true;
            occupied.push(box);
            return;
          }
        }
      }
    };
    for (const item of this.shapes.values()) item.label.visible = false;
    // At inspection zoom a realm title can otherwise take the only gap below the palace.
    const selectedFirst = selectedPalace || this.view.selected.startsWith('mieres-') ||
      this.view.selected.startsWith('kiergard-');
    if (selectedFirst) province(this.view.selected, true);
    const base = compact ? (z < 0.36 ? 13 : z < 0.65 ? 15 : 18) : 20;
    const titleCost = (wx: number, wy: number, w: number, h: number) => {
      const x = sx(wx), y = sy(wy);
      if (x - w / 2 < 4 || x + w / 2 > width - 4 || y - h / 2 < 4 || y + h / 2 > height - 4)
        return Infinity;
      const box = { x, y, w, h };
      if (overlaps(box)) return Infinity;
      // At overview, prefer a nearby gap over covering a small symbol.
      if (z >= 0.36 && overlapsIcon(box)) return z < 0.7 ? 32 : Infinity;
      return 0;
    };
    for (const { text, layout } of this.realmLabels) {
      text.visible = false;
      if (!this.view.labels || !layout) continue;
      if (!layout.parts.some(({ anchors }) => anchors.some(({ x, y }) => !outside(sx(x), sy(y), 0))))
        continue;
      const pixels = realmFontSize(base, layout.area);
      const { w, h } = measure(text, pixels, true);
      const point = realmLabelPosition(layout, z, base, pixels, w, h, titleCost);
      if (!point) continue;
      text.position.set(point.x, point.y);
      text.scale.set(point.scale / z);
      text.visible = true;
      occupied.push({ x: sx(point.x), y: sy(point.y), w: w * point.scale, h: h * point.scale });
    }
    if (!selectedFirst) province(this.view.selected, true);
    if (this.hovered && this.hovered !== this.view.selected) province(this.hovered, true);
    for (const child of counters) {
      const army = child.label.startsWith('army-');
      const characterCounter = child.label.startsWith('characters:');
      const construction = child.label.startsWith('construction:');
      const id = child.label.split(':')[1]!;
      const p = army || characterCounter ? this.shapes.get(id) : undefined;
      const relevant = army
        ? this.view.showUnits !== false &&
          (child.label.startsWith('army-friendly:') ||
            id === this.view.selected ||
            this.view.overlay === 'military' ||
            closeDetail)
        : construction || this.view.overlay !== 'political' || closeDetail;
      if (!relevant || outside(sx(p?.center[0] ?? child.x), sy(p?.center[1] ?? child.y), 108)) {
        child.visible = false;
        continue;
      }
      child.scale.set(1 / z);
      const key = `marker:${compact}`;
      if (this.textStyles.get(child) !== key) {
        child.style.fontSize = compact ? 15 : 17;
        child.style.stroke = { color: '#253029', width: 3 };
        this.textStyles.set(child, key);
      }
      const w = child.width * z;
      if (p)
        child.position.set(
          Math.max(p.center[0] + (characterCounter ? 0 : 12), forceRight.get(id) ?? p.center[0]) +
            (w / 2 + 8) / z,
          p.center[1] - 14 / z,
        );
      const box = { x: sx(child.x), y: sy(child.y), w, h: 22 };
      child.visible = !overlaps(box);
      if (child.visible) occupied.push(box);
    }
    for (const [id, item] of this.shapes) {
      if (id === this.view.selected || id === this.hovered) continue;
      if (this.originalArt ? z < item.detail : z <= this.minimum * 2.7) continue;
      province(id);
    }
    if (this.lastSiteScale !== this.scale)
      this.host.dataset.siteSizes = JSON.stringify(
        this.sites.children
          .filter((s): s is Sprite => s instanceof Sprite)
          .map((s) => ({
            id: this.sceneMarkers.get(s)?.architecture?.id,
            worldWidth: s.width,
            screenWidth: s.width * this.scale,
            screenHeight: s.height * this.scale,
          })),
      );
    // Start work after the normal marker cull. Panning onto a moving stack
    // requests its sheet once, without restarting its presentation clock.
    for (const march of this.marches.values())
      if (march.sprite.visible && !march.requested) this.requestMarchFrames(march);
    this.lastSiteScale = this.scale;
    this.host.dataset.visibleRealms = String(this.realmLabels.filter((r) => r.text.visible).length);
    this.host.dataset.visibleLabels = String(
      [...this.shapes.values()].filter((s) => s.label.visible).length,
    );
    this.host.dataset.mapScale = String(this.scale);
  }
  /** One lazy override upload per scene. Missing art keeps the shared HD/Sierra fallback. */
  private requestEnhancedFigure(figure: EnhancedCharacterFigure | undefined) {
    if (!figure) return;
    const asset = figure.runtime;
    const url = '/original/enhanced/' + (figure.atlas ?? 'chimaera') + '/' + asset.file;
    if (this.requestedEnhancedFigures.has(url)) return;
    this.requestedEnhancedFigures.add(url);
    void Assets.load<Texture>(url).then((texture) => {
      if (this.stopped) return;
      if (texture.width !== asset.width || texture.height !== asset.height)
        throw Error('Enhanced character dimensions differ from its manifest');
      texture.source.scaleMode = 'linear';
      // The named rulers share a single upload and a single scene update.
      for (const body of figure.atlas ? regentFigures.values() : [figure]) {
        const frame = body.runtime.frame;
        this.enhancedFigures.set(body.id, new Texture({
          source: texture.source,
          frame: new Rectangle(frame.x, frame.y, frame.width, frame.height),
        }));
      }
      if (this.ready && this.state) {
        this.lastState = null;
        this.update(this.state, this.view);
      }
    }).catch(() => { /* Retain shared artwork without per-frame retries. */ });
  }
  /** Crop transparent padding at texture upload; source images stay untouched. */
  private liveryTexture(base: Texture, name: string, group: number, hd: boolean) {
    if (hd && naturalMonsterColors.has(name)) return base;
    if (!this.figurePalette || !group) return base;
    const key = `${hd ? 'hd' : 'original'}:${name}:${group}`;
    this.activeLiveries.add(key);
    const cached = this.liveryTextures.get(key);
    if (cached) return cached;
    const resource = base.source.resource;
    if (
      !(resource instanceof HTMLImageElement) &&
      !(typeof ImageBitmap !== 'undefined' && resource instanceof ImageBitmap)
    )
      return base;
    const canvas = document.createElement('canvas'),
      frame = base.frame;
    canvas.width = frame.width;
    canvas.height = frame.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return base;
    let pixels = this.liveryPixels.get(base);
    if (!pixels) {
      ctx.drawImage(
        resource,
        frame.x,
        frame.y,
        frame.width,
        frame.height,
        0,
        0,
        frame.width,
        frame.height,
      );
      pixels = ctx.getImageData(0, 0, frame.width, frame.height);
      this.liveryPixels.set(base, pixels);
    }
    const variant = ctx.createImageData(canvas.width, canvas.height);
    variant.data.set(
      recolorFigurePixels(
        pixels.data,
        canvas.width,
        canvas.height,
        this.figurePalette,
        group,
        hd,
        name,
      ),
    );
    ctx.putImageData(variant, 0, 0);
    const texture = new Texture({
      source: new CanvasSource({
        resource: canvas,
        scaleMode: 'linear',
        autoGenerateMipmaps: true,
      }),
    });
    this.liveryTextures.set(key, texture);
    return texture;
  }
  private loadMovementSheet(key: string): Promise<Texture> {
    const sheet = key.startsWith('hd:') ? reliefMovementSheet(key.slice(3)) : movementSheet(key);
    const url = sheet && ('id' in sheet
      ? typeof sheet.id === 'string' && this.originalArt?.images[sheet.id]
      : sheet.file);
    if (!sheet || !url) return Promise.reject(Error('Movement sheet unavailable'));
    return new Promise((resolve, reject) => {
      const image = new Image();
      const cleanup = () => {
        image.onload = null;
        image.onerror = null;
        this.loadingMovement.delete(cancel);
      };
      const cancel = () => { cleanup(); image.src = ''; reject(Error('Movement load cancelled')); };
      this.loadingMovement.add(cancel);
      const ready = () => {
        cleanup();
        if (this.stopped || image.naturalWidth !== sheet.width || image.naturalHeight !== sheet.height) {
          reject(Error('Movement sheet dimensions differ')); return;
        }
        resolve(new Texture({ source: new ImageSource({ resource: image, scaleMode: 'linear' }) }));
      };
      const failed = () => { cleanup(); reject(Error('Movement sheet could not load')); };
      if (key.startsWith('hd:') && typeof image.decode === 'function') {
        image.decoding = 'async';
        image.src = url;
        void image.decode().then(ready, failed);
      } else {
        image.onload = ready;
        image.onerror = failed;
        image.src = url;
      }
    });
  }
  /** Recolour and upload only four frames for the chosen direction. This keeps
   * transient animated variants out of the larger static-figure cache. */
  private marchStrip(sheet: Texture, march: FigureMarch, design: string, group: number) {
    if (this.marchStrips.size >= 24) {
      const active = new Set([...this.marches.values()].map(m => m.stripKey));
      const idle = [...this.marchStrips.keys()].find(key => !active.has(key));
      if (!idle) return;
      this.marchStrips.get(idle)!.destroy(true);
      this.marchStrips.delete(idle);
    }
    const canvas = document.createElement('canvas'), size = reliefFrameSize;
    canvas.width = size * 4;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || !(sheet.source.resource instanceof HTMLImageElement)) return;
    ctx.drawImage(sheet.source.resource, 0, -march.direction.row * size);
    if (group && this.figurePalette) {
      const pixels = ctx.getImageData(0, 0, canvas.width, size);
      pixels.data.set(recolorFigurePixels(
        pixels.data, canvas.width, size, this.figurePalette, group, true, design,
      ));
      ctx.putImageData(pixels, 0, 0);
    }
    const strip = new Texture({ source: new CanvasSource({
      resource: canvas, scaleMode: 'linear', autoGenerateMipmaps: true,
    }) });
    this.marchStrips.set(march.stripKey!, strip);
    this.movingFrames.set(strip, Array.from({ length: 4 }, (_, column) => new Texture({
      source: strip.source, frame: new Rectangle(column * size, 0, size, size),
    })));
    return strip;
  }
  private requestMarchFrames(march: FigureMarch) {
    const key = march.sheetKey;
    march.requested = true;
    if (!key) return;
    const hd = key.startsWith('hd:');
    const design = hd ? key.slice(3) : march.name;
    // Violet skin and the natural colours of monsters are not cloth.
    let group = figureColorGroup(this.scenario, march.owner);
    if (hd) {
      if (design !== march.name) group = namedLiveryGroup(design);
      else if (naturalMonsterColors.has(design) || ['AWNSH1', 'AWNSH2', 'AWNSH3'].includes(design)) group = 0;
      march.stripKey = key + ':' + march.direction.row + ':' + group;
      const cached = this.marchStrips.get(march.stripKey);
      if (cached) {
        march.frames = this.movingFrames.get(cached);
        return;
      }
    }
    const active = new Set([...this.marches.values()].map(m => m.sheetKey ?? ''));
    void this.movementCache.get(key, active).then(sheet => {
      if (!sheet || this.stopped || this.marches.get(march.key) !== march || march.sheetKey !== key) return;
      if (hd) {
        const strip = this.marchStrips.get(march.stripKey!) ?? this.marchStrip(sheet, march, design, group);
        if (strip) march.frames = this.movingFrames.get(strip);
        return;
      }
      const metadata = movementSheet(march.name)!;
      const variant = this.liveryTexture(sheet, march.name + '_M', group, false);
      let frames = this.movingFrames.get(variant);
      if (!frames) {
        frames = Array.from({ length: 20 }, (_, index) => {
          const frame = movementFrame(metadata, Math.floor(index / 4), index % 4);
          return new Texture({ source: variant.source, frame: new Rectangle(frame.x, frame.y, frame.width, frame.height) });
        });
        this.movingFrames.set(variant, frames);
      }
      march.frames = frames;
    });
  }
  private paintMarch(march: FigureMarch, now: number) {
    const previousColumn = march.column;
    const progress = this.view.animateMarches === false ? 1 : marchProgress(now - march.started);
    const sprite = march.sprite;
    sprite.position.set(march.fromX + (march.toX - march.fromX) * progress, march.fromY + (march.toY - march.fromY) * progress);
    const meta = this.sceneMarkers.get(sprite);
    const moving = progress < 1 && march.frames;
    const hd = march.sheetKey?.startsWith('hd:');
    const column = hd
      ? reliefMarchColumn(progress, Math.hypot(march.toX - march.fromX, march.toY - march.fromY), march.name)
      : marchColumn(progress);
    sprite.texture = moving ? moving[(hd ? 0 : march.direction.row * 4) + column]! : march.stationary;
    const mirrored = Boolean(moving && march.direction.mirror);
    sprite.scale.x = Math.abs(sprite.scale.x) * (mirrored ? -1 : 1);
    if (meta) {
      meta.mirrored = mirrored;
      meta.extent = moving && hd ? reliefFigureExtent : Math.max(march.stationary.width, march.stationary.height);
    }
    march.column = moving ? column : -1;
    if (progress >= 1) this.marches.delete(march.key);
    return previousColumn !== march.column || progress >= 1;
  }
  private marchDiagnostics() {
    this.host.dataset.movementAnimations = JSON.stringify([...this.marches.values()].map(m => ({
      id: m.key, resource: m.name, direction: m.direction.name, row: m.direction.row,
      column: m.column, mirrored: Boolean(m.column >= 0 && m.direction.mirror),
      artwork: m.column < 0 ? 'stationary' : m.sheetKey,
      started: m.started,
    })));
    this.host.dataset.movementSheets = String(this.movementCache.size);
    this.host.dataset.movementStrips = String(this.marchStrips.size);
  }
  private tickMarches = (now: number) => {
    this.marchRAF = null;
    if (this.stopped) return;
    let changed = false;
    for (const [key, march] of this.marches) {
      if (march.sprite.destroyed) {
        this.marches.delete(key);
        changed = true;
      } else changed = this.paintMarch(march, now) || changed;
    }
    if (changed) this.marchDiagnostics();
    this.labels();
    this.render();
    if (this.marches.size) this.marchRAF = requestAnimationFrame(this.tickMarches);
  };
  // Share the original sprite and its small owner-colour tab across matching holdings.
  private holdingTexture(name: string, texture: Texture, color: string) {
    const key = name + ':' + color;
    const cached = this.holdingTextures.get(key);
    if (cached) return cached;
    const image = texture.source.resource;
    if (!(image instanceof HTMLImageElement) && !(typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap))
      return texture;
    const { x, y, width, height } = texture.frame;
    const canvas = document.createElement('canvas');
    canvas.width = width * 2 + 8;
    canvas.height = height * 2 + 8;
    const ctx = canvas.getContext('2d');
    if (!ctx) return texture;
    ctx.shadowColor = '#1c1007';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 2;
    ctx.drawImage(image, x, y, width, height, 4, 2, width * 2, height * 2);
    ctx.shadowColor = 'transparent';
    const center = canvas.width / 2;
    ctx.fillStyle = '#25170b';
    ctx.fillRect(center - 14, canvas.height - 10, 28, 10);
    ctx.fillStyle = '#f6df95';
    ctx.fillRect(center - 12, canvas.height - 9, 24, 8);
    ctx.fillStyle = color;
    ctx.fillRect(center - 11, canvas.height - 8, 22, 6);
    const variant = Texture.from(canvas);
    this.holdingTextures.set(key, variant);
    return variant;
  }
  private trimSprite(texture: Texture) {
    const image = texture.source.resource;
    if (
      !(image instanceof HTMLImageElement) &&
      !(typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap)
    )
      return texture;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
      canvas.height = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return texture;
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let left = canvas.width,
        top = canvas.height,
        right = -1,
        bottom = -1;
      for (let y = 0; y < canvas.height; y++)
        for (let x = 0; x < canvas.width; x++)
          if (pixels[(y * canvas.width + x) * 4 + 3]! > 16) {
            left = Math.min(left, x);
            top = Math.min(top, y);
            right = Math.max(right, x);
            bottom = Math.max(bottom, y);
          }
      return right >= left
        ? new Texture({
            source: texture.source,
            frame: new Rectangle(left, top, right - left + 1, bottom - top + 1),
          })
        : texture;
    } catch {
      return texture;
    }
  }
  private path(g: Graphics, p: Scenario['provinces'][number], tint: number, alpha = 1) {
    const rings = this.frontiers.rings(p.id),
      area = (r: typeof p.polygon) =>
        r.reduce((sum, a, i) => {
          const b = r[(i + 1) % r.length]!;
          return sum + a[0] * b[1] - a[1] * b[0];
        }, 0);
    for (const outer of rings.filter((r) => area(r) > 0)) {
      g.poly(outer.flat()).fill({ color: tint, alpha });
      for (const hole of rings.filter((r) => area(r) < 0 && insideRing(r[0]![0], r[0]![1], outer)))
        g.poly(hole.flat()).cut();
    }
  }
  update(state: Campaign, view: MapView) {
    this.state = state;
    this.view = view;
    if (view.animateMarches === false) {
      for (const march of this.marches.values()) this.paintMarch(march, performance.now());
      this.marchDiagnostics();
      if (this.marchRAF !== null) cancelAnimationFrame(this.marchRAF);
      this.marchRAF = null;
    }
    if (!this.app || !this.ready) return;
    this.magic.restore();
    this.magic.update(view.realmMagic, this.illustrated && !view.magicCovered,
      { markers: this.sceneMarkers, ground: this.figureGrounding });
    this.roadPreview.clear();
    this.host.dataset.roadPreview = JSON.stringify(view.roadPreview ?? []);
    for (const edge of view.roadPreview ?? []) {
      const a = this.scenario.provinces.find((p) => p.id === edge.from)?.center;
      const b = this.scenario.provinces.find((p) => p.id === edge.to)?.center;
      if (!a || !b) continue;
      const color = { existing: 0xe9bb51, proposed: 0x49d7ff, available: 0x78b984, unavailable: 0xce695e }[edge.status];
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
      if (!length) continue;
      const width = edge.status === 'proposed' ? 7 : 4;
      if (edge.status === 'unavailable') {
        for (let n = 0; n < length; n += 16) this.roadPreview.moveTo(a[0] + dx * n / length, a[1] + dy * n / length).lineTo(a[0] + dx * Math.min(n + 8, length) / length, a[1] + dy * Math.min(n + 8, length) / length).stroke({ color, width, alpha: 0.9 });
      } else this.roadPreview.moveTo(...a).lineTo(...b).stroke({ color, width, alpha: 0.95 });
      const x = a[0] + dx * 0.72, y = a[1] + dy * 0.72;
      this.roadPreview.moveTo(x - dx / length * 13 - dy / length * 8, y - dy / length * 13 + dx / length * 8).lineTo(x, y).lineTo(x - dx / length * 13 + dy / length * 8, y - dy / length * 13 - dx / length * 8).stroke({ color, width });
    }
    const visualKey = `${view.overlay}:${view.presentation}:${view.realmTint}:${view.showUnits}:${view.showHoldings}`;
    const changed =
      !this.lastState ||
      state.provinces !== this.lastState.provinces ||
      state.treaties !== this.lastState.treaties ||
      state.warDeclarations !== this.lastState.warDeclarations ||
      state.armies !== this.lastState.armies ||
      state.characters !== this.lastState.characters ||
      state.holdings !== this.lastState.holdings ||
      state.fortifications !== this.lastState.fortifications ||
      mapPalaces(state) !== mapPalaces(this.lastState) ||
      state.ports !== this.lastState.ports ||
      state.playerRealm !== this.lastState.playerRealm;
    if (changed || visualKey !== this.overlay) {
      const landscape = this.illustrated || (this.exteriorProvinces && this.reliefReady);
      this.terrain.objects.visible = landscape;
      this.terrain.ground.visible = landscape;
      this.terrain.water.visible = landscape;
      const provinces = new Map(state.provinces.map((p) => [p.id, p])),
        realms = new Map(this.scenario.realms.map((r) => [r.id, r]));
      this.frontiers.update(provinces, state.playerRealm);
      // Armies, occupations and view changes only affect collisions. Rebuild
      // the territory of both parties when sovereignty actually changes.
      const transferred = new Set<string>();
      for (const { id, owner } of state.provinces) {
        const previous = this.owners.get(id);
        if (previous === owner) continue;
        if (previous) transferred.add(previous);
        transferred.add(owner);
        this.owners.set(id, owner);
      }
      for (const realm of this.realmLabels) {
        if (!transferred.has(realm.text.label)) continue;
        realm.layout = realmLabelLayout(
          this.scenario.provinces.filter((p) => this.owners.get(p.id) === realm.text.label),
        );
      }
      this.realmLabels.sort(
        (a, b) =>
          Number(b.text.label === state.playerRealm) - Number(a.text.label === state.playerRealm) ||
          (b.layout?.area ?? 0) - (a.layout?.area ?? 0) ||
          a.text.label.localeCompare(b.text.label),
      );
      this.visibleForces = new Set([
        state.playerRealm,
        ...state.realms.filter((r) => r.behavior === 'monsters').map((r) => r.id),
      ]);
      for (const w of state.warDeclarations ?? []) {
        if (w.actor === state.playerRealm) this.visibleForces.add(w.target);
        if (w.target === state.playerRealm) this.visibleForces.add(w.actor);
      }
      const military = new Map<string, number>();
      for (const a of state.armies)
        military.set(a.provinceId, (military.get(a.provinceId) ?? 0) + a.units.length);
      for (const def of this.scenario.provinces) {
        const p = provinces.get(def.id)!,
          item = this.shapes.get(def.id)!;
        const source = sourcePotential(this.scenario, p.id, p.level);
        item.label.text = this.originalArt ? `${def.name}\n${p.level}/${source}` : def.name;
        item.detail = Math.min(def.regionId === 'kiergard-brechtur' ? 1 : def.regionId === 'mieres' ? 1.2 : 1.38, 1.38 - Math.min(5, p.level) * 0.1);
        let tint = Number.parseInt((realms.get(p.owner)?.color ?? '#aaaa88').slice(1), 16);
        if (view.overlay === 'economic')
          tint = [0xb4ae81, 0xa6aa79, 0x8e9e6e, 0x6d8c62, 0x467858][
            Math.min(4, Math.floor(p.level / 2))
          ]!;
        if (view.overlay === 'magical')
          tint = source > 3 ? 0x9d8bb5 : 0xb4aaa2;
        if (view.overlay === 'military') tint = military.has(p.id) ? 0xb28266 : 0x82977b;
        if (tint !== item.tint || visualKey !== this.overlay) {
          item.graphics.clear();
          if (!this.originalArt || view.overlay !== 'political' || view.realmTint)
            this.path(
              item.graphics,
              def,
              tint,
              !this.originalArt
                ? 1
                : this.illustrated || view.overlay === 'political'
                  ? 0.13
                  : 0.38,
            );
          item.tint = tint;
        }
      }
      const priorFigures = new Map([...this.sceneMarkers].flatMap(([sprite, meta]) =>
        meta.figureId ? [[`${meta.role}:${meta.figureId}`, { x: sprite.x, y: sprite.y, ...meta }] as const] : [],
      ));
      const seenMarches = new Set<string>();
      for (const child of this.markers.removeChildren()) child.destroy({ children: true });
      for (const child of this.signs.removeChildren()) child.destroy();
      this.signMarkers.clear();
      const addSign = (
        kind: MapSign['kind'],
        id: string,
        anchors: [number, number][],
        province?: Scenario['provinces'][number],
        color?: string,
      ) => {
        const key = color ? 'flag:' + color : kind + (this.illustrated ? '-relief' : '');
        if (color && !this.signTextures.has(key)) this.signTextures.set(key, occupationPennant(color));
        const texture = this.signTextures.get(key);
        if (!texture) return;
        const sprite = new Sprite(texture);
        sprite.label = kind + ':' + id;
        sprite.anchor.set(0.5);
        this.signs.addChild(sprite);
        this.signMarkers.set(sprite, { kind, anchors, province });
      };
      for (const front of this.frontiers.warFrontiers(state))
        addSign('war', front.pair, front.anchors);
      this.sceneMarkers.clear();
      this.figureGrounding.clear();
      this.activeLiveries.clear();
      this.routes.clear();
      if (this.illustrated)
        for (const road of state.roads ?? []) {
          const a = this.scenario.provinces.find((p) => p.id === road.from),
            b = this.scenario.provinces.find((p) => p.id === road.to);
          if (a && b)
            this.routes
              .moveTo(...a.center)
              .lineTo(...b.center)
              .stroke({ color: '#ddd1a0', width: 3, alpha: 0.75 });
        }
      this.architecturalBottom.clear();
      this.lastSiteScale = undefined;
      const renderedSites: {
        id: string;
        provinceId: string;
        x: number;
        y: number;
        role: string;
        width: number;
        texture: number | string;
        representedIds: string[];
        sourceId?: string;
        level?: number;
        building?: boolean;
        owner?: string;
      }[] = [];
      const retainedSites = new Set<string>();
      const renderedFigures: {
        id: string;
        stackId?: string;
        resource: string;
        role: string;
        provinceId: string;
        owner: string | null;
        x: number;
        y: number;
        hd: boolean;
        colorGroup: number;
        artwork: string;
      }[] = [];
      const palaces = mapPalaces(state);
      const buildings = this.illustrated || palaces?.length
        ? architecturalSites(this.scenario, state, this.terrain.locations) : [];
      for (const plan of this.illustrated ? buildings : []) {
        const { id, provinceId, owner, x, y, width, role, texture, representedIds, sourceId } =
          plan;
        const sprite = this.terrain.site(
          texture,
          x,
          y,
          width,
          plan.anchorY,
          this.architecturalSprites.get(id),
        );
        sprite.label = role;
        sprite.alpha = plan.alpha ?? 1;
        this.architecturalSprites.set(id, sprite);
        retainedSites.add(id);
        this.sceneMarkers.set(sprite, {
          role: 'site',
          provinceId,
          owner,
          width,
          architecture: plan,
        });
        this.sites.addChild(sprite);
        if (role !== 'guild-seat')
          this.architecturalBottom.set(
            provinceId,
            Math.max(
              this.architecturalBottom.get(provinceId) ?? -Infinity,
              sprite.y + sprite.height * (1 - sprite.anchor.y),
            ),
          );
        renderedSites.push({
          id,
          provinceId,
          x,
          y,
          role,
          width,
          texture,
          representedIds,
          sourceId,
        });
      }
      for (const [id, sprite] of this.architecturalSprites)
        if (!retainedSites.has(id)) {
          sprite.destroy();
          this.architecturalSprites.delete(id);
        }
      const availableStacks = strategicStacks(state);
      for (const def of this.scenario.provinces) {
        const p = provinces.get(def.id)!,
          count = view.showUnits === false ? 0 : (military.get(p.id) ?? 0),
          people =
            view.showUnits === false
              ? []
              : (state.characters?.filter((c) => c.provinceId === p.id) ?? []),
          characters = people.length;
        const rebellion = p.loyalty === 0 && this.signTextures.has('rebellion');
        if (rebellion) addSign('rebellion', p.id, [def.center], def);
        if (p.occupiedBy)
          addSign('occupation', p.id, [def.center], def, realms.get(p.occupiedBy)?.color ?? '#dc9d52');
        // The old centre dot and fort stub would paint through the fist.
        // The actual castle sprite remains a separate site.
        if (!rebellion && (!this.illustrated || p.contested)) {
          const g = new Graphics();
          if (!this.illustrated) g.circle(...def.center, 2).fill('#fff2c8');
          if (!this.illustrated && p.fort > 0)
            g.rect(def.center[0] - 6, def.center[1] - 8, 12, 8).fill('#e6d5a5');
          if (p.contested)
            g.moveTo(def.center[0] - 8, def.center[1] - 8)
              .lineTo(def.center[0] + 8, def.center[1] + 8)
              .moveTo(def.center[0] + 8, def.center[1] - 8)
              .lineTo(def.center[0] - 8, def.center[1] + 8)
              .stroke({ color: '#e9b567', width: 3 });
          this.markers.addChild(g);
        }
        if (
          this.illustrated &&
          state.fortifications?.some(
            (f) =>
              f.provinceId === p.id &&
              f.constructionTarget !== undefined &&
              f.constructionTarget > f.level,
          )
        ) {
          const progress = this.text('⚒', def.center[0] - 22, def.center[1] - 12, 17, '#f5d999');
          progress.label = 'construction:' + p.id;
          this.markers.addChild(progress);
        }
        if (this.originalArt) {
          const sprite = (
            name: string,
            x: number,
            y: number,
            role: 'army' | 'character' | 'site' = 'site',
            owner = p.owner,
            figureId = '',
            override?: EnhancedCharacterFigure,
            stackId?: string,
            holding?: HoldingMarker,
            holdingType?: string,
          ) => {
            const army = role === 'army',
              figure = role !== 'site';
            const dedicated = this.illustrated && override ? this.enhancedFigures.get(override.id) : undefined;
            const enhanced = dedicated ?? (figure && this.illustrated ? this.hdFigures.get(name) : undefined);
            const t =
              enhanced ??
              this.textures.get(name) ??
              (figure ? this.textures.get(army ? 'A_INF' : 'FITRM1') : undefined);
            if (!t) return;
            const colorGroup = figure || holding ? figureColorGroup(this.scenario, owner) : 0;
            const ownerColor = this.figurePalette
              ? figureLiveryHex(this.figurePalette, colorGroup)
              : (realms.get(owner)?.color ?? '#c5af74');
            const design = dedicated ? override!.regentId : name;
            const livery = dedicated ? namedLiveryGroup(design) : colorGroup;
            const s = new Sprite(
              holding ? this.holdingTexture(name, t, ownerColor) :
              figure && livery ? this.liveryTexture(t, design, livery, Boolean(enhanced)) : t,
            );
            s.anchor.set(0.5, holding ? 0.5 : 1);
            s.position.set(x, y);
            s.scale.set(0.5);
            s.label = role;
            if (figure) {
              const ground = new Graphics()
                .ellipse(0, 0, 9, 2.5)
                .fill({ color: 0x101910, alpha: 0.2 })
                .ellipse(0, 1, 7, 1.6)
                .stroke({
                  color: ownerColor,
                  width: 1.5,
                  alpha: 0.9,
                });
              ground.addChild(
                new Graphics()
                  .ellipse(0, 0, 10, 3.3)
                  .stroke({ color: 0xffe2a2, width: 1, alpha: 0.55 }),
              );
              ground.eventMode = 'none';
              this.figureGrounding.set(s, ground);
              this.markers.addChild(ground);
              renderedFigures.push({
                id: figureId,
                stackId,
                resource: name,
                role,
                provinceId: p.id,
                owner,
                x,
                y,
                hd: Boolean(enhanced),
                colorGroup,
                artwork: dedicated ? override!.id : enhanced ? 'shared-hd:' + name : 'original:' + name,
              });
            }
            if (figure) s.eventMode = 'none';
            this.sceneMarkers.set(s, {
              role,
              provinceId: p.id,
              owner,
              width: army ? 32 : 24,
              figureId,
              stackId,
              resource: name,
              regentId: override?.regentId,
              extent: figure ? Math.max(s.texture.width, s.texture.height) : undefined,
              holdingExtent: holding?.extent,
              holdingType,
            });
            this.markers.addChild(s);
            if (figure) {
              const key = `${role}:${figureId}` as const;
              seenMarches.add(key);
              const prior = priorFigures.get(key);
              let march = this.marches.get(key);
              if (march && (march.provinceId !== p.id || march.name !== name || march.owner !== owner)) {
                this.marches.delete(key);
                march = undefined;
              }
              if (!march && prior && prior.provinceId !== p.id && prior.owner === owner && prior.resource === name &&
                  view.animateMarches !== false && !this.magic.transporting(stackId) &&
                  !charterBetween(this.scenario,prior.provinceId,p.id)) {
                const origin = this.shapes.get(prior.provinceId)?.center;
                const hasRoute = origin && movementDirection(def.center[0] - origin[0], def.center[1] - origin[1]);
                const direction = hasRoute && movementDirection(x - prior.x, y - prior.y);
                if (direction) {
                  march = { key, name, owner, provinceId: p.id, started: performance.now(), fromX: prior.x, fromY: prior.y, toX: x, toY: y, direction, sprite: s, stationary: s.texture, column: -1 };
                  this.marches.set(key, march);
                }
              }
              if (march) {
                march.sprite = s;
                march.stationary = s.texture;
                march.toX = x;
                march.toY = y;
                const sheetKey = marchSheetKey(name, this.illustrated, override?.regentId);
                if (march.sheetKey !== sheetKey) {
                  march.sheetKey = sheetKey;
                  march.stripKey = undefined;
                  march.frames = undefined;
                  march.requested = false;
                }
                if (!this.illustrated) {
                  this.activeLiveries.add(`original:${name}_M:${colorGroup}`);
                  if (!march.requested) this.requestMarchFrames(march);
                }
                this.paintMarch(march, performance.now());
              }
            }
          };
          const raw = this.scenario.originalData as unknown as AnuireResearch | undefined;
          const localPalaces = palaces?.filter(a => a.provinceId === p.id) ?? [];
          const palacePositions = localPalaces.length
            ? palaceMarkers(def, this.frontiers.rings(p.id), buildings, localPalaces.length) : [];
          palacePositions.forEach(({ x, y, extent }, i) => {
            const { id, level, realmId: owner, builds } = localPalaces[i]!;
            const building = builds.some(b => !b.completed);
            const texture = this.textures.has('palace') ? 'palace' : 'CROWNA_A';
            const art = this.textures.get(texture);
            if (!art) return;
            const palace = new Sprite(art);
            palace.anchor.set(0.5);
            palace.position.set(x, y);
            palace.label = 'palace';
            palace.alpha = level ? 1 : 0.65;
            const badge = this.text(building ? '⚒' : String(level), x, y, 16, '#ffec9c');
            badge.label = 'palace-badge';
            const width = extent + 4;
            this.sceneMarkers.set(palace, { role: 'site', provinceId: p.id, owner, width, palaceBadge: badge });
            this.markers.addChild(palace, badge);
            renderedSites.push({ id, provinceId: p.id, x, y, role: 'palace', width, texture,
              owner, level, building, representedIds: [id] });
          });
          for (const f of this.illustrated
            ? []
            : (state.fortifications?.filter((f) => f.provinceId === p.id && f.level > 0) ?? [])) {
            const source = raw?.campaign.forts.find(
                (s) => `anuire-place-${s.index}` === f.sourceId,
              ),
              center = sourcePoint(source?.center, f.id==='mieres-keep' ? [758,1985] : def.center);
            const graphic = source
              ? originalPlaceGraphicIndex(Number(source.iconCode), f.level)
              : undefined;
            const name = graphic !== undefined ? this.originalArt.icons[graphic] : 'CASTLE1';
            if (name) sprite(name, center[0], center[1]);
          }
          if (!this.illustrated && this.originalArt.icons[94]) {
            const port = state.ports?.find(port => port.provinceId === p.id && campaignQuays[port.id]);
            if (port) sprite(this.originalArt.icons[94], ...campaignQuays[port.id]!);
          }
          const selected = view.selectedStack ?? this.selectedStack;
          const stacks = view.showUnits === false ? [] : availableStacks
            .filter((a) => a.provinceId === p.id)
            .map((band) => {
              const character = stackFigureCharacter(state, band, this.scenario);
              const priority = band.id === selected ? Infinity
                : (def.regionId === 'mieres' || def.regionId === 'kiergard-brechtur') && band.realmId === state.playerRealm ? 2000
                : character ? characterFigurePriority(state, character, this.scenario) : 0;
              return { band, character, priority };
            });
          // Several independent deployments can share one anchor (e.g. Lyssan).
          // Preserve stack membership and paint the highest priority figure last.
          for (const { band, character } of stacks.sort((a, b) => a.priority - b.priority)) {
            if (!character) {
              sprite(
                armyFigureResource(
                  band,
                  this.scenario,
                  this.originalArt.icons,
                  this.originalArt.troopIcons,
                ),
                ...armyFigurePosition(def.center, 0),
                'army',
                band.realmId,
                band.id,
                undefined,
                band.id,
              );
            } else {
              const mode = this.illustrated ? 'relief' : 'original';
              const override = enhancedCharacterFigure(character, mode) ?? regentFigure(character.regentId, mode);
              this.requestEnhancedFigure(override);
              sprite(
                characterFigureResource(character),
                ...characterFigurePosition(def.center, 0),
                'character',
                character.realmId,
                character.id,
                override,
                band.id,
              );
            }
          }
          if (view.showHoldings ?? (view.overlay === 'economic' || view.overlay === 'magical')) {
            const holdings = state.holdings.filter(h =>
              h.provinceId === p.id && !h.destroyed && h.level > 0 &&
              (view.showHoldings === true || (h.type === 'source') === (view.overlay === 'magical')),
            ).map(h => {
              const source = raw?.campaign.holdings.find(s => s.id === h.sourceId);
              return {
                name: source ? this.originalArt!.icons[Number(source.iconCode)] : h.type.toUpperCase() + '1',
                preferred: sourcePoint(source?.center, def.center),
                owner: h.realmId,
                type: h.type,
              };
            });
            const positions = holdingMarkers(def, holdings.map(h => h.preferred), this.frontiers.rings(p.id), palacePositions);
            positions.forEach((point, i) => {
              const { name, owner } = holdings[i]!;
              if (name) sprite(name, point.x, point.y, 'site', owner, '', undefined, undefined, point, holdings[i]!.type);
            });
          }
        }
        if (count || characters) {
          const marker = this.text(
            count ? String(count) : `${characters} regent${characters === 1 ? '' : 's'}`,
            def.center[0] + 22,
            def.center[1] - 26 / this.scale,
            12,
          );
          marker.label = count
            ? `army-${state.armies.some((a) => a.provinceId === p.id && a.realmId === state.playerRealm) ? 'friendly' : 'foreign'}:${p.id}`
            : `characters:${p.id}`;
          this.markers.addChild(marker);
        }
        if (view.overlay === 'economic' || view.overlay === 'magical' || !this.originalArt && view.showHoldings) {
          const holdings = state.holdings
            .filter(
              (h) =>
                h.provinceId === p.id &&
                !h.destroyed &&
                !h.contested &&
                (view.showHoldings === true ||
                  (view.overlay === 'economic' ? h.type !== 'source' : h.type === 'source')),
            )
            .reduce((n, h) => n + h.level, 0);
          const marker = this.text(
            `${holdings} H${p.fort ? ' · F' + p.fort : ''}`,
            def.center[0],
            def.center[1] + 28,
            12,
          );
          marker.label = 'holdings:' + p.id;
          this.markers.addChild(marker);
        }
      }
      this.lastState = state;
      this.overlay = visualKey;
      this.host.dataset.siteAnchors = JSON.stringify(renderedSites);
      this.host.dataset.figureSprites = JSON.stringify(renderedFigures);
      for (const key of this.marches.keys()) if (!seenMarches.has(key)) this.marches.delete(key);
      this.marchDiagnostics();
      if (!this.marches.size && this.marchRAF !== null) {
        cancelAnimationFrame(this.marchRAF);
        this.marchRAF = null;
      }
      if (this.marches.size && this.marchRAF === null) this.marchRAF = requestAnimationFrame(this.tickMarches);
      // Keep active variants plus a bounded cache for revisited states. No
      // recoloring or texture allocations happen while panning/zooming.
      for (const [key, texture] of this.liveryTextures) {
        if (this.liveryTextures.size <= 256) break;
        if (!this.activeLiveries.has(key) && !this.magic.uses(texture)) {
          texture.destroy(true);
          this.liveryTextures.delete(key);
        }
      }
      this.host.dataset.figureVariants = String(this.liveryTextures.size);
      this.host.dataset.characterPositions = JSON.stringify(
        state.characters?.map((c) => ({
          id: c.id,
          provinceId: c.provinceId,
          realmId: c.realmId,
          regentId: c.regentId,
          typeCode: c.typeCode,
        })) ?? [],
      );
      this.host.dataset.armyPositions = JSON.stringify(
        state.armies.map((a) => ({
          id: a.id,
          provinceId: a.provinceId,
          realmId: a.realmId,
          count: a.units.length,
        })),
      );
      this.host.dataset.provinceControl = JSON.stringify(
        state.provinces.map((p) => ({
          id: p.id,
          owner: p.owner,
          occupier: p.occupiedBy,
          contested: p.contested,
        })),
      );
      this.host.dataset.stateUpdates = String(Number(this.host.dataset.stateUpdates ?? 0) + 1);
    }
    this.labels();
    this.magic.anchor({ markers: this.sceneMarkers, ground: this.figureGrounding }, {
      overview: this.terrain.overview,
      terrain: this.terrain.anchors,
      wet: (x, y) => this.terrain.waterAt(x, y),
      shield: this.callbacks.magicShield,
      figure: type => {
        const icon = this.scenario.units.find(u => u.id === type)?.pc?.icon;
        const name = icon && this.originalArt?.icons[icon];
        if (!name) return;
        return { name, texture: this.hdFigures.get(name) ?? this.textures.get(name) };
      },
      steps: name => this.movementCache.get('hd:' + name,
        new Set([...this.marches.values()].map(m => m.sheetKey ?? ''))),
    }, this.focusMagic);
    this.highlight();
  }
  private highlight(draw = true) {
    if (!this.app) return;
    this.highlights.clear();
    for (const id of this.view.marchTargets ?? []) {
      for (const ring of this.frontiers.rings(id))
        this.highlights.poly(ring.flat()).stroke({
          join: 'round', color: 0x9dffc1, width: 2 / this.scale, alpha: 0.9,
        });
    }
    for (const [id, hover] of [
      [this.view.selected, false],
      [this.hovered, true],
    ] as const) {
      const p = this.scenario.provinces.find((p) => p.id === id);
      if (!p) continue;
      const marchTarget = hover && this.view.marchTargets?.includes(p.id);
      for (const ring of this.frontiers.rings(p.id))
        this.highlights.poly(ring.flat()).stroke({
          join: 'round',
          cap: 'round',
          color: marchTarget ? 0xc3ffad : hover ? 0xffffff : 0xffe2a2,
          width: (marchTarget ? 3.5 : hover ? 1.5 : 2.5) / this.scale,
          alpha: 0.95,
        });
      if (!hover && this.view.overlay === 'military')
        for (const edge of p.movement ?? []) {
          const to = this.scenario.provinces.find((n) => n.id === edge.to)!;
          const [x, y] = p.center,
            [tx, ty] = to.center,
            angle = Math.atan2(ty - y, tx - x),
            length = 6 / this.scale;
          this.highlights
            .moveTo(x, y)
            .lineTo(tx, ty)
            .stroke({ color: 0xffe2a2, width: 0.8 / this.scale, alpha: 0.55 });
          this.highlights
            .poly([
              tx,
              ty,
              tx - length * Math.cos(angle - 0.4),
              ty - length * Math.sin(angle - 0.4),
              tx - length * Math.cos(angle + 0.4),
              ty - length * Math.sin(angle + 0.4),
            ])
            .fill({ color: 0xffe2a2, alpha: 0.7 });
        }
    }
    if (draw) this.render();
  }
  destroy() {
    this.stopped = true;
    this.magic.destroy();
    if (this.terrainRedraw !== undefined) cancelAnimationFrame(this.terrainRedraw);
    this.app?.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.app?.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    if (this.marchRAF !== null) cancelAnimationFrame(this.marchRAF);
    this.marchRAF = null;
    this.marches.clear();
    this.movementCache.clear();
    for (const strip of this.marchStrips.values()) strip.destroy(true);
    this.marchStrips.clear();
    for (const cancel of this.loadingMovement) cancel();
    this.loadingMovement.clear();
    this.stopTween();
    this.observer?.disconnect();
    this.host.removeEventListener('pointerdown', this.down);
    this.host.removeEventListener('pointermove', this.move);
    this.host.removeEventListener('pointerup', this.up);
    this.host.removeEventListener('contextmenu', this.inspect);
    this.host.removeEventListener('pointercancel', this.cancel);
    this.host.removeEventListener('pointerleave', this.leave);
    this.host.removeEventListener('wheel', this.wheel);
    this.bayMargin?.destroy({ texture: true, textureSource: true });
    this.bayMargin = null;
    this.app?.destroy(true, { children: true });
    this.terrain.destroy();
    for (const texture of this.signTextures.values()) texture.destroy(true);
    this.signTextures.clear();
    this.signMarkers.clear();
    for (const texture of this.holdingTextures.values()) texture.destroy(true);
    this.holdingTextures.clear();
    for (const texture of this.hdFigures.values()) texture.destroy(false);
    this.hdFigures.clear();
    for (const texture of this.enhancedFigures.values()) texture.destroy(false);
    this.enhancedFigures.clear();
    this.requestedEnhancedFigures.clear();
    for (const texture of this.liveryTextures.values()) texture.destroy(true);
    this.liveryTextures.clear();
    this.liveryPixels.clear();
    this.activeLiveries.clear();
    this.figureGrounding.clear();
    this.foremostFigures.clear();
    this.app = null;
  }
}
