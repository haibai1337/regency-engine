import {
  billboardBatch,
  percentiles,
  originalPanorama,
  type SceneFigure,
} from './scene-presentation';
import * as THREE from 'three';
import { battleProbe } from './battlefield-profile';
import type { BattleImageCache } from './battlefield-cache';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { spriteView } from '../import-tools/sprite-pixels';
import { createBattlefieldGeometry, sceneTexture } from './battlefield-geometry';
import { loadVariedEnvironment } from './battlefield-environment';
import { variedGround } from './battlefield-ground';
import type { BattlefieldSceneId } from '../import-tools/battlefield';
import {
  loadBattlefieldArt,
  loadBattlefieldCards,
  loadStrikeSequences,
  loadArcherTrial,
  type BattlefieldArt,
  type SceneImage,
} from './battlefield-art';
import { BattlefieldEffects } from './battlefield-effects';
import { archerTrial } from '../import-tools/battlefield-hd';
import {
  advanceRosterPlayback, defaultRoster, fixtureRequests, loadRosterLibrary, rosterFixture, rosterMaterialName, rosterFootprint, RosterSprites,
  type RosterOptions,
} from './battlefield-roster';
import { CombatFormations, sameFieldRoster, verifyCombatScene } from './battlefield-combat';
import { battlefieldRealm } from '../import-tools/battlefield-livery';
import { ArcherModel, loadArcherAnatomy, type ArcherEquipment } from './archer-model';
import {
  BATTLEFIELD_SOURCES,
  createMovement,
  MovementClock,
  issueMovement,
  planMovement,
  groundCell,
  cellPosition,
  unitPosition,
  stepMovement,
  exportMovement,
  TICK_MS,
  MAX_REVIEW_TICKS,
  type MovementPlan,
  type MovementCommand,
} from '../core/tactical-movement';
import { movementGuides } from './battlefield-movement';
import {
  CARD_SHA256,
  COMBAT_PROFILES,
  createCombat,
  stepCombat,
  issueCombat,
  validateCombat,
  combatRoute,
  exportCombat,
  replayCombat,
  combatResult,
  type CombatEncounter,
  type CombatState,
  type CombatCommand,
} from '../core/tactical-combat';

export interface ReviewSelection {
  id: string;
  label: string;
  source: string;
  x: number;
  y: number;
  nativeType?: number;
  group?: string;
}
export interface ReviewMetrics {
  ready: boolean;
  mode: 'sample' | 'stress' | 'movement' | 'combat' | 'archer' | 'roster';
  roster?: ReturnType<BattlefieldView['rosterInfo']>;
  archer?: ReturnType<BattlefieldView['archerInfo']>;
  environment: ReturnType<BattlefieldView['environmentInfo']>;
  simulationCpuMs: { p50: number; p95: number; p99: number };
  simulationTicks: number;
  movement?: ReturnType<BattlefieldView['movementInfo']>;
  combat?: ReturnType<BattlefieldView['combatInfo']>;
  figures: number;
  groups: number;
  frameCount: number;
  frameMs: { p50: number; p95: number; p99: number };
  renderCpuMs: { p50: number; p95: number; p99: number };
  inputMs: { p50: number; p95: number; p99: number };
  drawCalls: number;
  triangles: number;
  textureBytesEstimate: number;
  geometryBytes: number;
  sourceBytes: number;
  decodedBytes: number;
  loadMs: number;
  decodeMs: number;
  firstFrameMs: number;
  backend: string;
  maxTextureSize: number;
  camera: { position: number[]; target: number[] };
  viewport: number[];
  dpr: number;
  floorArea: number;
  wallCount: number;
  resources: number;
  animations: number;
  animatedFrames: number;
  animationTimeMs: number;
  paused: boolean;
  disposed: boolean;
  inputSamples: number;
  retainedPixelBytes: number;
}
type Figure = SceneFigure;
type Batch = ReturnType<typeof billboardBatch>;

// Three normally shades the panorama before drawing the entire opaque field
// over it. Use the same cubemap conversion and far-plane shader after the field,
// so the depth test can reject hidden sky pixels before sampling the panorama.
function battlefieldSky() {
  const material = new THREE.MeshBasicMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false,
  });
  material.onBeforeCompile = (shader) => {
    const sky = THREE.ShaderLib.backgroundCube!;
    shader.vertexShader = sky.vertexShader;
    shader.fragmentShader = sky.fragmentShader;
    shader.uniforms.backgroundRotation = shader.uniforms.envMapRotation!;
    shader.uniforms.backgroundIntensity = { value: 1 };
    shader.uniforms.backgroundBlurriness = { value: 0 };
  };
  const sky = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  sky.frustumCulled = false;
  sky.renderOrder = 1; // Before the depth-independent order and selection guides.
  return sky;
}

/** Isolated review controller/presentation. No Campaign, campaign dispatcher or campaign RNG enters it. */
export class BattlefieldView {
  readonly loaded: Promise<boolean>;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private sky = battlefieldSky();
  private camera = new THREE.PerspectiveCamera(48, 1, 4, 60000);
  private controls: OrbitControls;
  private abort = new AbortController();
  private observer: ResizeObserver;
  private frame = 0;
  private disposed = false;
  private art?: BattlefieldArt;
  private terrain?: ReturnType<typeof createBattlefieldGeometry>;
  private batches: Batch[] = [];
  private scenery?: Batch;
  private hdScenery?: Batch;
  private sceneryView?: { batch: Batch; x: number; z: number };
  private environmentMode: 'original' | 'varied' = 'original';
  private groundDetail?: ReturnType<typeof variedGround>;
  private environmentArt?: Awaited<ReturnType<typeof loadVariedEnvironment>>;
  private environmentLoading?: Promise<void>;
  private environmentMessage = 'Original BATLP0 map artwork.';
  private originalSky?: THREE.Texture;
  private hdSky?: THREE.Texture;
  private environmentTextures = new Map<string, THREE.Texture>();
  private environmentBindings: {
    material: THREE.MeshBasicMaterial;
    original: THREE.Texture;
    hd: THREE.Texture;
  }[] = [];
  private spriteOffsets: Record<string, number>[] = [];
  private mode: ReviewMetrics['mode'] = 'sample';
  private rosterOptions = defaultRoster;
  private rosterLibrary?: Awaited<ReturnType<typeof loadRosterLibrary>>;
  private rosterActors?: ReturnType<typeof rosterFixture>;
  private rosterPose?: ReturnType<RosterSprites['inspect']>;
  private rosterLagMs = 0;
  private rosterSprites?: RosterSprites;
  private rosterRequest?: AbortController;
  private rosterLoadingLabel = '';
  private rosterStatus = '';
  private combatFallback = '';
  private combatRealms = new Map<string, number>();
  private combatOriginal = 0;
  private combatMaterial: RosterOptions['material'] = 'original';
  private combatFormations?: CombatFormations;
  private battleEffects?: BattlefieldEffects;
  private archerBatch?: Batch;
  private archerHdBatch?: Batch;
  private archerArt?: Awaited<ReturnType<typeof loadArcherTrial>>;
  private archerLoading?: Promise<void>;
  private archerOffsets: Record<string, number> = {};
  private archerFigures: Figure[] = [];
  private archerAction: 'S' | 'M' | 'A' | 'X' | 'Z' = 'A';
  private archerMaterial: 'original' | 'candidate' | 'model' = 'original';
  private archerModel?: ArcherModel;
  private archerAnatomy?: Awaited<ReturnType<typeof loadArcherAnatomy>>;
  private archerEquipment: ArcherEquipment = 'elite';
  private archerLights = new THREE.Group();
  private archerCloth = '#5b6167';
  private archerTrim = '#c1b8a0';
  private archerDirection: '5' | 'camera' = '5';
  private archerCrowd = false;
  private archerMessage = 'Candidate is not approved. Original art is selected.';
  private combat?: CombatState;
  private previousCombat?: CombatState;
  private combatClock = new MovementClock();
  private combatBatch?: Batch;
  private combatOffsets: Record<string, number> = {};
  private combatSelection: string[] = [];
  private combatHover?: { target: number; append: boolean };
  private combatPreview?: MovementPlan;
  private get combatSelected() {
    return this.combatSelection.at(-1) ?? '';
  }
  private get terrainBattle() {
    return this.mode === 'combat' && (this.combat?.encounter.version ?? 0) >= 5;
  }
  private combatGround(x: number, y: number) {
    return this.terrainBattle ? this.terrain!.floorAt(x, y) : 0;
  }
  private combatTarget = '';
  private combatMessage = 'Select a friendly unit and an opponent, then choose an order.';
  private combatDeaths = new Map<string, { tick: number; x: number; y: number }>();
  private combatMarkers?: THREE.InstancedMesh;
  private combatLoading?: Promise<void>;
  private combatEndMs = 0;
  private movement = createMovement();
  private previousMovement = this.movement;
  private movementClock = new MovementClock();
  private speed: 0.5 | 1 | 2 = 1;
  private movementIds: string[] = [];
  private movementMessage = 'Select a friendly unit, then right-click a destination.';
  private movementPreview?: MovementPlan;
  private previewCommand?: MovementCommand;
  private movementBatch?: Batch;
  private movementOffsets: Record<string, number> = {};
  private movementLoading?: Promise<void>;
  private guides?: ReturnType<typeof movementGuides>;
  private simulationTimes: number[] = [];
  private simulationTicks = 0;
  private box = document.createElement('div');
  private wasHidden = false;
  private ready = false;
  private paused = false;
  private animationMs = 0;
  private lastTime = 0;
  private started = performance.now();
  private firstFrameMs = 0;
  private frameTimes: number[] = [];
  private cpuTimes: number[] = [];
  private inputTimes: number[] = [];
  private pendingInput?: number;
  private frames = 0;
  private selected?: ReviewSelection;
  private down?: { x: number; y: number; button: number };
  private ray = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private selectionRing = new THREE.Mesh(
    new THREE.RingGeometry(42, 48, 48),
    new THREE.MeshBasicMaterial({ color: 0xf3d58b, side: THREE.DoubleSide, depthTest: false }),
  );
  private backend: string;
  private lastUi = 0;
  private spectator = false;
  constructor(
    private host: HTMLElement,
    private onSelection: (s: ReviewSelection | undefined) => void,
    private onMetrics: (m: ReviewMetrics) => void,
    private onError: (error: string) => void,
    private sceneId: BattlefieldSceneId = 'BATLP0',
    private campaignImages?: BattleImageCache,
  ) {
    const glStart = performance.now();
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x151c16);
    const gl = this.renderer.getContext(),
      debug = gl.getExtension('WEBGL_debug_renderer_info');
    this.backend = `${gl.getParameter(gl.VERSION)} / ${debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)}`;
    const canvas = this.renderer.domElement;
    canvas.setAttribute('aria-label', `Original ${this.sceneId} battlefield`);
    this.environmentMessage = `Original ${this.sceneId} map artwork.`;
    canvas.tabIndex = 0;
    this.host.append(canvas);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controls.minDistance = 180;
    this.controls.maxDistance = 13000;
    this.controls.minPolarAngle = 0.15;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controls.maxTargetRadius = 5000;
    this.controls.screenSpacePanning = false;
    this.controls.enableDamping = false;
    this.controls.addEventListener('change', this.cameraChanged);
    this.selectionRing.rotation.x = -Math.PI / 2;
    this.selectionRing.visible = false;
    this.selectionRing.renderOrder = 20;
    this.scene.add(this.selectionRing);
    this.box.className = 'bf-drag-box';
    this.host.append(this.box);
    canvas.addEventListener('pointerdown', this.pointerDown);
    canvas.addEventListener('pointerup', this.pointerUp);
    canvas.addEventListener('pointermove', this.pointerMove);
    canvas.addEventListener('pointerleave', this.pointerLeave);
    canvas.addEventListener('pointercancel', this.pointerCancel);
    document.addEventListener('visibilitychange', this.visibilityChanged);
    canvas.addEventListener('dblclick', this.doubleClick);
    canvas.addEventListener('keydown', this.keyDown);
    canvas.addEventListener('wheel', this.input, { passive: true });
    canvas.addEventListener('webglcontextlost', this.contextLost);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
    this.resetCamera();
    this.resize();
    battleProbe()?.span('webgl', glStart);
    this.loaded = this.load();
  }
  private cameraChanged = () => {
    this.pendingInput ??= performance.now();
  };
  private input = () => {
    this.pendingInput = performance.now();
  };
  private contextLost = (event: Event) => {
    event.preventDefault();
    if (!this.disposed) this.onError('The WebGL context was lost. Close and reopen the review.');
  };
  private resize = () => {
    if (this.disposed) return;
    const { clientWidth: width, clientHeight: height } = this.host;
    this.renderer.setSize(Math.max(1, width), Math.max(1, height));
    this.camera.aspect = Math.max(1, width) / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  };
  private async load() {
    try {
      const art = await loadBattlefieldArt(
        this.abort.signal,
        undefined,
        false,
        false,
        this.sceneId,
        !!this.campaignImages,
      );
      if (this.disposed) return false;
      this.art = art;
      battleProbe()?.span('scene', this.started);
      const sceneStart = performance.now();
      this.terrain = createBattlefieldGeometry(art, art.cells ? { cells: art.cells } : undefined);
      this.scene.add(this.terrain.group);
      this.originalSky = originalPanorama(art);
      this.sky.material.envMap = this.originalSky;
      this.scene.add(this.sky);
      const sceneryIds = [...new Set(Object.values(art.pack.scenery))];
      this.scenery = billboardBatch(
        sceneryIds.map((id) => art.images.get(id)!),
        art.wad.things.length,
        this.renderer.capabilities.maxTextureSize,
      );
      this.scenery.figures = art.wad.things
        .filter((t) => art.pack.scenery[t.type])
        .map((t) => ({
          id: `${this.sceneId}/THINGS/${t.id}`,
          label: art.pack.scenery[t.type]!.split('/')[1]!.replace('.PCX', ''),
          source: `WADS/${this.sceneId}.WAD @ ${t.offset}; ${art.pack.scenery[t.type]}`,
          x: t.x,
          y: t.y,
          nativeType: t.type,
          facing: (t.angle * Math.PI) / 180,
          phase: sceneryIds.indexOf(art.pack.scenery[t.type]!),
          kind: -1,
          ground: this.terrain!.floorAt(t.x, t.y),
        }));
      this.scenery.mesh.count = this.scenery.figures.length;
      this.scene.add(this.scenery.mesh);
      for (const actor of this.campaignImages ? [] : art.pack.actors) {
        const images: SceneImage[] = [],
          offsets: Record<string, number> = {};
        for (const [view, id] of Object.entries(actor.views)) {
          offsets[view] = images.length;
          images.push(...art.sequences.get(id)!.frames);
        }
        this.spriteOffsets.push(offsets);
        const batch = billboardBatch(images, 150, this.renderer.capabilities.maxTextureSize);
        this.batches.push(batch);
        this.scene.add(batch.mesh);
      }
      this.setMode('sample');
      this.ready = true;
      battleProbe()?.span('geometry', sceneStart);
      this.pendingInput = undefined;
      this.frame = requestAnimationFrame(this.tick);
      return true;
    } catch (error) {
      if (!this.disposed) this.onError(String(error));
      return false;
    }
  }
  setMode(mode: 'sample' | 'stress') {
    this.clearCombatPreview();
    this.releaseRoster();
    this.mode = mode;
    this.hideArcher();
    if (this.guides) this.guides.group.visible = false;
    if (this.movementBatch) this.movementBatch.mesh.visible = false;
    if (this.combatBatch) this.combatBatch.mesh.visible = false;
    if (this.combatMarkers) this.combatMarkers.visible = false;
    this.controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
    this.controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY;
    if (!this.art || this.campaignImages) return;
    this.batches.forEach((batch) => {
      batch.mesh.visible = true;
      batch.figures = [];
    });
    const groups = mode === 'stress' ? 30 : 3,
      figures = mode === 'stress' ? 15 : 1;
    for (let group = 0; group < groups; group++)
      for (let n = 0; n < figures; n++) {
        const kind = group % 3,
          actor = this.art.pack.actors[kind]!;
        const x =
          mode === 'stress' ? ((group % 5) - 2) * 580 + ((n % 5) - 2) * 60 : (group - 1) * 350;
        const y =
          mode === 'stress'
            ? (Math.floor(group / 5) - 2.5) * 500 + (Math.floor(n / 5) - 1) * 65
            : 0;
        this.batches[kind]!.figures.push({
          id: `review/${group}/${n}/${actor.id}`,
          group: `review-unit-${group + 1}`,
          label: actor.label,
          source: `${actor.id} · original A sequence`,
          x,
          y,
          nativeType: actor.nativeType,
          kind,
          facing: group % 2 ? Math.PI : 0,
          phase: (group * 97 + n * 31) % 1200,
          ground: this.terrain!.floorAt(x, y),
        });
      }
    this.batches.forEach((b) => {
      b.mesh.count = b.figures.length;
    });
    this.select(undefined);
    this.resetProfile();
  }
  resetCamera = () => {
    if (this.combat?.encounter.version === 8 && this.mode === 'combat') {
      // The wide campaign viewport sits above the orders rail. Align home
      // along the bottom edge just like the fixed command grid.
      const fit = Math.max(1, 1.65 / this.camera.aspect);
      this.camera.position.set(0, 1570 * fit, 2440 * fit);
      this.controls.target.set(0, 0, 0);
    } else if (this.spectator) {
      const scale = Math.max(1, 1.55 / this.camera.aspect);
      this.camera.position.set(0, 1670 * scale, 3490 * scale);
      this.controls.target.set(0, 0, -170);
    } else {
      this.camera.position.set(3400, 2800, 4300);
      this.controls.target.set(0, 0, 0);
    }
    this.controls.update();
    this.resetProfile();
  };
  private hideArcher() {
    this.controls.minDistance = 180;
    if (this.archerBatch) this.archerBatch.mesh.visible = false;
    if (this.archerHdBatch) this.archerHdBatch.mesh.visible = false;
    if (this.archerModel) this.archerModel.root.visible = false;
    this.archerLights.visible = false;
  }
  environmentInfo() {
    return {
      mode: this.environmentMode,
      sceneId: this.sceneId,
      family: this.art?.pack.environments?.[this.sceneId]?.family ?? 'Plains',
      approved: this.environmentMode === 'varied' && !!this.groundDetail,
      loading: !!this.environmentLoading,
      message: this.environmentMessage,
      ready: !!this.environmentArt,
      images: this.environmentArt?.images.size ?? 0,
      sourceBytes: this.environmentArt?.sourceBytes ?? 0,
      decodedBytes: this.environmentArt?.decodedBytes ?? 0,
      loadMs: this.environmentArt?.loadMs ?? 0,
      scenery: this.scenery?.figures.length ?? 0,
    };
  }
  private activeScenery() {
    return this.environmentMode !== 'original' ? this.hdScenery : this.scenery;
  }
  private clearGroundDetail() {
    this.groundDetail?.dispose();
    this.groundDetail = undefined;
  }
  private releaseEnvironmentArt() {
    this.clearGroundDetail();
    for (const binding of this.environmentBindings) binding.material.map = binding.original;
    this.sky.material.envMap = this.originalSky!;
    if (this.scenery) this.scenery.mesh.visible = true;
    if (this.hdScenery) {
      this.scene.remove(this.hdScenery.mesh);
      this.hdScenery.mesh.geometry.dispose();
      const materials = Array.isArray(this.hdScenery.mesh.material)
        ? this.hdScenery.mesh.material
        : [this.hdScenery.mesh.material];
      materials.forEach((material) => material.dispose());
      this.hdScenery.sheet.texture.dispose();
      this.hdScenery.mesh.dispose();
      this.hdScenery = undefined;
    }
    for (const texture of this.environmentTextures.values()) texture.dispose();
    this.environmentTextures.clear();
    this.environmentBindings = [];
    this.hdSky?.dispose();
    this.hdSky = undefined;
    this.environmentArt = undefined;
    this.environmentMode = 'original';
  }
  async setEnvironment(mode: 'original' | 'varied') {
    if (mode !== 'original' && mode !== 'varied') return;
    if (
      !this.ready ||
      !this.art ||
      !this.terrain ||
      !this.scenery ||
      this.disposed ||
      this.environmentLoading
    )
      return;
    if (mode === this.environmentMode) return;
    if (mode === 'original') this.clearGroundDetail();
    this.input();
    if (mode !== 'original' && !this.environmentArt) {
      this.environmentMessage = 'Loading Varied HQ. Original map visible…';
      this.environmentLoading = (async () => {
        try {
          const groundStart = performance.now();
          const art = await loadVariedEnvironment(this.abort.signal, this.art!, this.campaignImages);
          if (this.disposed) return;
          const ids = [...new Set(Object.values(this.art!.pack.scenery))];
          const batch = billboardBatch(
            ids.map((id) => art.images.get(id)!),
            this.art!.wad.things.length,
            this.renderer.capabilities.maxTextureSize,
          );
          batch.figures = this.scenery!.figures;
          batch.mesh.count = batch.figures.length;
          batch.mesh.visible = false;
          batch.sheet.texture.magFilter = THREE.LinearFilter;
          this.hdScenery = batch;
          this.scene.add(batch.mesh);
          for (const [id] of this.terrain!.textures) {
            const image = art.images.get(id);
            if (!image) continue;
            const texture = sceneTexture(image);
            texture.magFilter = THREE.LinearFilter;
            texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
            if (id.startsWith('TEXTURES/F_') || id.startsWith('TEXTURES/X_'))
              texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
            // The 512-unit mountain panels run from v=-512/510 to 0.
            // Align one full ridge to ground and clamp the two spare units
            // to transparent sky instead of repeating its base overhead.
            if (id.startsWith('TEXTURES/MTNHL')) {
              texture.offset.y = 1;
              texture.wrapT = THREE.ClampToEdgeWrapping;
            }
            if (image.uvRepeat) texture.repeat.set(image.uvRepeat[0]!, image.uvRepeat[1]!);
            this.environmentTextures.set(id, texture);
          }
          const originals = new Map(
            [...this.terrain!.textures].map(([id, texture]) => [texture, id]),
          );
          this.terrain!.group.traverse((object) => {
            if (!(object instanceof THREE.Mesh)) return;
            for (const material of Array.isArray(object.material)
              ? object.material
              : [object.material]) {
              if (!(material instanceof THREE.MeshBasicMaterial) || !material.map) continue;
              const id = originals.get(material.map as THREE.DataTexture),
                hd = id && this.environmentTextures.get(id);
              if (hd) this.environmentBindings.push({ material, original: material.map, hd });
            }
          });
          this.hdSky = sceneTexture(art.images.get('HD/PANORAMA')!);
          this.hdSky.magFilter = THREE.LinearFilter;
          this.hdSky.mapping = THREE.EquirectangularReflectionMapping;
          this.hdSky.wrapT = THREE.ClampToEdgeWrapping;
          // Canvas rows start at the zenith; equirectangular DataTexture v increases upward.
          this.hdSky.flipY = true;
          this.environmentArt = art;
          battleProbe()?.span('hq', groundStart);
        } catch (error) {
          if (this.disposed) return;
          this.releaseEnvironmentArt();
          this.environmentMessage = String(error);
        }
      })().finally(() => {
        this.environmentLoading = undefined;
        if (!this.disposed) this.onMetrics(this.metrics());
      });
      this.onMetrics(this.metrics());
      await this.environmentLoading;
    }
    if (this.disposed) return;
    if (mode !== 'original' && !this.environmentArt) return;
    this.environmentMode = mode;
    for (const binding of this.environmentBindings)
      binding.material.map = mode !== 'original' ? binding.hd : binding.original;
    this.scenery.mesh.visible = mode === 'original';
    if (this.hdScenery) this.hdScenery.mesh.visible = mode !== 'original';
    this.sky.material.envMap = mode !== 'original' ? this.hdSky! : this.originalSky!;
    this.environmentMessage = 'Original ' + this.sceneId + ' map artwork.';
    if (mode === 'varied') {
      this.groundDetail = variedGround(this.sceneId, this.terrain.floors, this.environmentTextures, this.hdScenery!);
      if (this.groundDetail) {
        this.scene.add(this.groundDetail.shadows);
        this.environmentMessage = 'Varied HQ · Original geometry and placements.';
      } else {
        this.releaseEnvironmentArt();
        this.environmentMessage = 'Varied ground unavailable. Original map restored.';
      }
    }
    this.resetProfile();
    this.onMetrics(this.metrics());
  }
  private releaseRoster() {
    this.rosterRequest?.abort();
    this.rosterRequest = undefined;
    this.rosterSprites?.dispose();
    this.rosterSprites = undefined;
    this.rosterActors = undefined;
    this.rosterPose = undefined;
    this.rosterLagMs = 0;
    this.rosterStatus = '';
    this.combatFallback = '';
    this.combatRealms.clear();
    this.combatMaterial = 'original';
  }

  async enterRoster(options: Partial<RosterOptions> = {}) {
    if (!this.ready || this.disposed) return;
    if (this.mode === 'roster') return this.setRoster(options);
    this.setMode('sample');
    this.mode = 'roster';
    this.batches.forEach((b) => (b.mesh.visible = false));
    await this.setRoster(options);
    if (this.disposed || this.mode !== 'roster' || this.rosterRequest) return;
    const { layout } = this.rosterOptions;
    if (layout === 'single' || layout === 'pair') this.rosterCloseup();
    else if (layout === 'stress') this.resetCamera();
    else this.rosterFormation();
  }

  async setRoster(options: Partial<RosterOptions>) {
    if (this.mode !== 'roster' || !this.terrain || this.disposed) return;
    this.rosterRequest?.abort();
    const request = (this.rosterRequest = new AbortController());
    this.rosterLoadingLabel = rosterMaterialName[options.material ?? this.rosterOptions.material];
    const signal = request.signal;
    this.input();
    this.onMetrics(this.metrics());
    try {
      const library = this.rosterLibrary ?? (await loadRosterLibrary(signal));
      signal.throwIfAborted();
      this.rosterLibrary = library;
      const next = { ...this.rosterOptions, ...options };
      const profile = library.source.profiles.find((p) => p.icon === next.icon);
      if (
        !profile ||
        !library.colors.has(next.realm) ||
        !library.colors.has(next.opponent) ||
        (next.direction !== 'camera' &&
          (!Number.isInteger(next.direction) || next.direction < 0 || next.direction > 7))
      )
        throw Error('Unsupported actor, facing or owner.');
      if (!profile.clips[next.action + '0']) next.action = 'S';
      const actors = rosterFixture(library.source.profiles, next, (x, y) =>
        this.terrain!.floorAt(x, y),
      );
      const sprites = await RosterSprites.prepare(
        library,
        fixtureRequests(actors.figures),
        next.material,
        this.renderer.capabilities.maxTextureSize,
        signal,
      );
      if (signal.aborted) {
        sprites.dispose();
        return;
      }
      if (
        !this.rosterActors ||
        next.icon !== this.rosterOptions.icon ||
        next.action !== this.rosterOptions.action
      ) {
        this.animationMs = 0;
        this.rosterLagMs = 0;
      }
      this.rosterSprites?.dispose();
      this.rosterActors = actors;
      this.rosterSprites = sprites;
      this.rosterOptions = next;
      this.rosterStatus = sprites.message;
      sprites.mount(this.scene, actors.markers);
      this.rosterPose = sprites.inspect(actors.figures, this.camera, this.animationMs);
      if (this.selected?.id.startsWith('roster/'))
        this.select(actors.figures.find((f) => f.id === this.selected!.id));
      this.resetProfile();
    } catch (error) {
      if (!signal.aborted) this.rosterStatus = 'Could not load unit art. ' + String(error);
    } finally {
      if (!signal.aborted) {
        this.rosterRequest = undefined;
        this.onMetrics(this.metrics());
      }
    }
  }

  rosterInfo() {
    return {
      ...this.rosterOptions,
      profiles: this.rosterLibrary?.source.profiles ?? [],
      realms: this.rosterLibrary?.realms ?? [],
      cardViews: this.rosterSprites?.cardViews.get(this.rosterOptions.icon) ?? [],
      frame: 0,
      frameCount: 0,
      frameMs: 0,
      lagMs: this.rosterLagMs,
      view: '',
      mirror: false,
      source: '',
      method: 'original',
      ...this.rosterPose,
      original: this.rosterSprites?.original ?? 0,
      enhanced: this.rosterSprites?.enhanced ?? 0,
      loading: !!this.rosterRequest,
      message: this.rosterRequest ? 'Loading ' + this.rosterLoadingLabel + '…' : this.rosterStatus,
    };
  }

  setRosterFrame(frame: number) {
    if (
      this.mode !== 'roster' ||
      !this.rosterPose ||
      !this.rosterSprites ||
      !this.rosterActors ||
      !Number.isInteger(frame) ||
      frame < 0 ||
      frame >= this.rosterPose.frameCount
    )
      return;
    this.animationMs = frame * this.rosterPose.frameMs;
    this.rosterLagMs = 0;
    this.rosterPose = this.rosterSprites.inspect(
      this.rosterActors.figures,
      this.camera,
      this.animationMs,
    );
    this.setPaused(true);
  }

  rosterCloseup() {
    const ground = this.terrain?.floorAt(0, 0) ?? 0;
    const tall = [8, 9, 14, 17, 22, 25, 29].includes(this.rosterOptions.icon);
    const { icon, layout } = this.rosterOptions;
    const distance = icon === 29 ? (layout === 'pair' ? 1120 : 680) :
      icon === 25 || icon === 28 ? 435 : tall ? 345 : 220;
    const height = icon === 29 ? 155 : tall ? 72 : 46;
    this.camera.position.set(0, ground + height + distance * 0.21, distance);
    this.controls.target.set(0, ground + height, 0);
    this.controls.update();
    this.camera.updateMatrixWorld();
    this.resetProfile();
  }

  rosterFormation() {
    const ground = this.terrain?.floorAt(0, 0) ?? 0;
    const k = this.rosterOptions.layout === 'mixed' ? 1.5 : 1;
    this.camera.position.set(165 * k, ground + 460 * k, 670 * k);
    this.controls.target.set(0, ground + 38, 0);
    this.controls.update();
    this.camera.updateMatrixWorld();
    this.resetProfile();
  }

  async setCombatRoster(choice: boolean | RosterOptions['material'], owners?: ReadonlyMap<string, number>) {
    if (this.mode !== 'combat' || !this.combat || this.disposed) return;
    // Historical preview callers still use true for Previous HD.
    const material = typeof choice === 'boolean' ? (choice ? 'candidate' : 'original') : choice;
    // Roster encounters use the verified roster for all materials. Keep the current art
    // visible during a swap, even when a candidate request fails or is retried.
    const fullRoster = this.combat.encounter.version >= 4;
    if (fullRoster) this.rosterRequest?.abort();
    else {
      this.releaseRoster();
      this.combatBatch!.mesh.visible = true;
    }
    this.input();
    if (material === 'original' && !fullRoster) {
      this.onMetrics(this.metrics());
      return;
    }
    const request = (this.rosterRequest = new AbortController());
    this.rosterLoadingLabel = rosterMaterialName[material];
    const signal = request.signal;
    this.onMetrics(this.metrics());
    const preview = this.campaignImages && !this.rosterSprites && this.combat.phase === 'running'
      ? this.combatFormations : undefined;
    try {
      const library = this.rosterLibrary ?? (await loadRosterLibrary(signal, this.campaignImages));
      signal.throwIfAborted();
      this.rosterLibrary = library;
      const realms = new Map<string, number>();
      const encounter = this.combat.encounter;
      const campaignRealms = encounter.version === 8
        ? new Map(encounter.units.map((unit) => [unit.id, battlefieldRealm(unit.realmId) ?? -1]))
        : undefined;
      const requests = this.combat.units.flatMap((u) => {
        // An absent campaign owner stays untinted. Isolated skirmishes use the two review schemes.
        const realm = campaignRealms?.get(u.id) ?? (owners && !fullRoster
          ? (owners.get(u.id) ?? -1)
          : u.side === 'home'
            ? defaultRoster.realm
            : defaultRoster.opponent);
        // Legacy v3 draws the original batch as its fallback. The full roster
        // uses the same sprite loader even when no palette row is known.
        if (!fullRoster && !library.colors.has(realm)) return [];
        realms.set(u.id, realm);
        const profile = COMBAT_PROFILES[u.strategicIcon]!;
        const actions = fullRoster ? ['S','M','A','D','X','Z'] : ['S','M','A','X','Z'];
        return actions.map((action) => ({
          icon: u.strategicIcon,
          realm,
          action,
          direction: 'camera' as const,
          capacity: fullRoster ? profile.rows * profile.columns : 15,
        }));
      });
      const officers = async (sprites: RosterSprites) => {
        const start = performance.now();
        if (!signal.aborted && this.combat)
          await sprites.prepareOfficers(this.combat.units.flatMap(u => u.commander ? [u.commander.character] : []),
            this.renderer.capabilities.maxTextureSize, signal);
        battleProbe()?.span('officers', start);
      };
      const spriteStart = performance.now();
      const sprites = await RosterSprites.prepare(
        library,
        requests,
        material,
        this.renderer.capabilities.maxTextureSize,
        signal,
        this.spectator ? (complete, total) => {
          this.rosterLoadingLabel = rosterMaterialName[material] + ' · ' + complete + ' / ' + total;
        } : undefined,
        preview ? {
          actions: preview.openingActions(this.combat, this.camera, realms),
          show: async (opening) => {
            await officers(opening);
            signal.throwIfAborted();
            this.combatRealms = realms;
            this.combatMaterial = opening.hasEnhanced ? material : 'original';
            this.rosterSprites = opening;
            opening.mount(this.scene);
            this.input();
          },
        } : undefined,
      );
      battleProbe()?.span(material, spriteStart);
      if (!preview) await officers(sprites);
      if (signal.aborted) {
        sprites.dispose();
        return;
      }
      if (this.rosterSprites !== sprites) this.rosterSprites?.dispose();
      this.combatRealms = realms;
      this.combatMaterial = sprites.hasEnhanced ? material : 'original';
      this.rosterSprites = sprites;
      sprites.mount(this.scene);
      this.rosterStatus = sprites.message;
      this.combatFallback = sprites.fallback;
      if (sprites.hasEnhanced && realms.size < this.combat.units.length) {
        this.combatFallback ||= 'Original fallback for unknown owners';
        this.rosterStatus += ' · Unknown owners use Original';
      }
    } catch (error) {
      if (!signal.aborted) {
        if (preview) this.rosterSprites = undefined;
        this.combatFallback = 'Could not load ' + rosterMaterialName[material];
        if (this.rosterSprites || !fullRoster)
          this.combatFallback += ' · ' + rosterMaterialName[this.combatMaterial] + ' retained';
        this.rosterStatus = this.combatFallback + '. ' + String(error);
        if (fullRoster && !this.rosterSprites) this.onError(this.rosterStatus);
      }
    } finally {
      if (!signal.aborted) {
        this.rosterRequest = undefined;
        this.onMetrics(this.metrics());
      }
    }
  }

  async enterArcherTrial() {
    if (this.sceneId !== 'BATLP0') return;
    if (!this.ready || !this.art) return;
    if (this.archerLoading) return this.archerLoading;
    this.archerLoading = (async () => {
      try {
        // Reuse the full original decoder extension without entering or stepping combat.
        if (!this.archerBatch) {
          const art = await loadBattlefieldArt(this.abort.signal, this.art, true);
          if (this.disposed) return;
          this.art = art;
          const frames: SceneImage[] = [];
          for (const action of ['S', 'M', 'A', 'X', 'Z'])
            for (const view of action === 'X' || action === 'Z'
              ? ['0']
              : ['0', '3', '5', '7', '9']) {
              const id = `LOWRES/A_BOW2${action}${view}.FLC`;
              this.archerOffsets[id] = frames.length;
              frames.push(...art.sequences.get(id)!.frames);
            }
          this.archerBatch = billboardBatch(frames, 450, this.renderer.capabilities.maxTextureSize);
          this.scene.add(this.archerBatch.mesh);
        }
        this.releaseRoster();
        this.mode = 'archer';
        this.batches.forEach((b) => (b.mesh.visible = false));
        if (this.movementBatch) this.movementBatch.mesh.visible = false;
        if (this.combatBatch) this.combatBatch.mesh.visible = false;
        if (this.combatMarkers) this.combatMarkers.visible = false;
        if (this.guides) this.guides.group.visible = false;
        this.archerBatch.mesh.visible = true;
        if (this.archerHdBatch) this.archerHdBatch.mesh.visible = true;
        this.controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
        this.controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY;
        this.setArcherCrowd(this.archerCrowd);
        this.select(undefined);
        this.onMetrics(this.metrics());
      } catch (error) {
        this.archerMessage = String(error);
        if (!this.disposed) this.onMetrics(this.metrics());
      }
    })().finally(() => {
      this.archerLoading = undefined;
    });
    return this.archerLoading;
  }
  async setArcherMaterial(material: 'original' | 'candidate' | 'model') {
    if (this.mode !== 'archer' || !this.art || this.archerLoading) return;
    this.input();
    if (material === 'model') {
      if (!this.archerModel) {
        this.archerLoading = (async () => {
          try {
            // Yield for cached anatomy too: loading ownership must be assigned
            // before the completion handler clears it on equipment replacement.
            this.archerAnatomy = await (this.archerAnatomy ?? loadArcherAnatomy(this.abort.signal));
            if (this.disposed || this.mode !== 'archer') return;
            this.archerModel = new ArcherModel(this.archerAnatomy.data, this.archerEquipment);
            this.archerModel.root.scale.setScalar(this.archerModel.nativeScale);
            this.archerModel.root.rotation.y = Math.PI;
            this.archerModel.setRealmColors(this.archerCloth, this.archerTrim);
            this.scene.add(this.archerModel.root);
            if (!this.archerLights.children.length) {
              this.archerLights.add(new THREE.HemisphereLight(0xffecd8, 0x5e7063, 2.1));
              const key = new THREE.DirectionalLight(0xffeddc, 3.1);
              key.position.set(-140, 220, -150);
              this.archerLights.add(key);
              const fill = new THREE.DirectionalLight(0xd4e0ff, 1.1);
              fill.position.set(120, 110, 80);
              this.archerLights.add(fill);
              this.scene.add(this.archerLights);
            }
          } catch (error) {
            this.archerMessage = String(error);
          } finally {
            this.archerLoading = undefined;
          }
        })();
        await this.archerLoading;
      }
      if (this.disposed || this.mode !== 'archer') return;
      if (this.archerModel) {
        this.archerMaterial = 'model';
        this.archerAction = 'S';
        this.setArcherCrowd(false);
        this.archerMessage =
          '3D mesh trial: standing and interpreted draw poses. One archer; no combat adoption.';
        this.archerModelCloseup();
      }
      this.onMetrics(this.metrics());
      return;
    }
    if (material === 'candidate' && !this.archerHdBatch) {
      this.archerLoading = (async () => {
        try {
          const art = await loadArcherTrial(this.abort.signal, this.art!);
          if (this.disposed) return;
          const batch = billboardBatch(
            art.sequence.frames,
            450,
            this.renderer.capabilities.maxTextureSize,
          );
          this.archerArt = art;
          this.archerHdBatch = batch;
          this.scene.add(batch.mesh);
          batch.mesh.visible = this.mode === 'archer';
          this.archerMessage =
            'Unapproved candidate: A5 only. Other actions/views use original art.';
        } catch (error) {
          this.archerMessage = String(error);
        } finally {
          this.archerLoading = undefined;
        }
      })();
      await this.archerLoading;
    }
    if (this.disposed) return;
    this.archerMaterial = material === 'candidate' && this.archerHdBatch ? 'candidate' : 'original';
    if (material === 'original')
      this.archerMessage = 'Original directional sprites; unchanged native identity and timing.';
    else if (this.archerHdBatch)
      this.archerMessage = 'Unapproved candidate: A5 only. Other actions/views use original art.';
    this.onMetrics(this.metrics());
  }
  async setArcherEquipment(equipment: ArcherEquipment) {
    if (
      this.mode !== 'archer' ||
      this.archerMaterial !== 'model' ||
      !this.archerAnatomy ||
      this.archerLoading
    )
      return;
    if (!['ordinary', 'elite'].includes(equipment) || equipment === this.archerEquipment) return;
    this.archerModel?.dispose();
    this.archerModel = undefined;
    this.archerEquipment = equipment;
    await this.setArcherMaterial('model');
  }
  setArcherRealmColors(cloth: string, trim: string) {
    if (!/^#[0-9a-f]{6}$/i.test(cloth) || !/^#[0-9a-f]{6}$/i.test(trim)) return;
    this.archerCloth = cloth;
    this.archerTrim = trim;
    this.archerModel?.setRealmColors(cloth, trim);
    this.input();
    this.onMetrics(this.metrics());
  }
  archerModelCloseup() {
    this.controls.minDistance = 110;
    this.camera.position.set(-90, 73, -112);
    this.controls.target.set(0, 41, 0);
    this.controls.update();
    this.resetProfile();
  }
  async exportArcherModel() {
    if (!this.archerModel || this.archerLoading) throw Error('Choose 3D archer first.');
    const result = await this.archerModel.exportGlb();
    return result;
  }
  archerModelInfo() {
    return this.archerModel?.info();
  }
  setArcherAction(action: 'S' | 'M' | 'A' | 'X' | 'Z') {
    if (!['S', 'M', 'A', 'X', 'Z'].includes(action)) return;
    this.archerAction = action;
    this.input();
    this.onMetrics(this.metrics());
  }
  setArcherDirection(direction: '5' | 'camera') {
    this.archerDirection = direction;
    this.input();
    this.onMetrics(this.metrics());
  }
  setArcherCrowd(crowd: boolean) {
    if (crowd && this.archerMaterial === 'model') return;
    this.archerCrowd = crowd;
    this.archerFigures = Array.from({ length: crowd ? 450 : 1 }, (_, i) => {
      const group = Math.floor(i / 15),
        n = i % 15;
      const x = crowd ? ((group % 5) - 2) * 580 + ((n % 5) - 2) * 60 : 0;
      const y = crowd ? (Math.floor(group / 5) - 2.5) * 500 + (Math.floor(n / 5) - 1) * 65 : 0;
      return {
        id: `archer-trial/${group}/${n}/native:628`,
        group: `archer-trial-${group}`,
        label: 'Anuirean archer',
        source: 'native:628 · icon 3 · original timing and map scale',
        x,
        y,
        nativeType: 628,
        kind: 0,
        ground: this.terrain?.floorAt(x, y) ?? 0,
        facing: 0,
        phase: crowd ? (group * 97 + n * 31) % 1200 : 0,
      };
    });
    // The same identity moves when the display fixture changes; keep feedback on it.
    if (this.selected?.id.startsWith('archer-trial/'))
      this.select(this.archerFigures.find((f) => f.id === this.selected!.id));
    this.resetProfile();
    this.onMetrics(this.metrics());
  }
  archerCloseup() {
    this.camera.position.set(-210, 100, 0);
    this.controls.target.set(0, 48, 0);
    this.controls.update();
    this.resetProfile();
  }
  setArcherFrame(frame: number) {
    if (this.mode !== 'archer' || !Number.isInteger(frame) || frame < 0 || frame > 16) return;
    this.animationMs = frame * 71;
    this.setPaused(true);
  }
  archerInfo() {
    const frameCount = { S: 1, M: 9, A: 17, X: 9, Z: 1 }[this.archerAction];
    return {
      material: this.archerMaterial,
      action: this.archerAction,
      direction: this.archerDirection,
      crowd: this.archerCrowd,
      frame: Math.floor(this.animationMs / 71) % frameCount,
      candidateFigures: this.archerHdBatch?.figures.length ?? 0,
      originalFigures: this.archerBatch?.figures.length ?? 0,
      model: this.archerModel?.info(),
      modelFigures:
        this.archerMaterial === 'model' && ['S', 'A'].includes(this.archerAction) ? 1 : 0,
      equipment: this.archerEquipment,
      realmCloth: this.archerCloth,
      realmTrim: this.archerTrim,
      candidateReady: !!this.archerArt,
      message: this.archerMessage,
      candidateSourceBytes: this.archerArt?.sourceBytes ?? 0,
      candidateLoadMs: this.archerArt?.loadMs ?? 0,
      candidateDecodeMs: this.archerArt?.decodeMs ?? 0,
      coverage: 'A5: 17/145 frames; S/M/X/Z and other A views remain original',
      originalFrameCount: this.archerBatch?.sheet.frames.length ?? 0,
    };
  }
  private renderArcher() {
    if (!this.archerBatch || !this.art) return;
    this.archerBatch.figures = [];
    if (this.archerHdBatch) this.archerHdBatch.figures = [];
    const model =
      this.archerMaterial === 'model' && ['S', 'A'].includes(this.archerAction) && this.archerModel;
    if (this.archerModel) this.archerModel.root.visible = !!model;
    this.archerLights.visible = !!model;
    if (model) {
      const figure = this.archerFigures[0]!;
      model.root.position.set(figure.x, figure.ground, -figure.y);
      model.pose(this.animationMs, this.archerAction as 'S' | 'A');
    }
    for (const figure of this.archerFigures) {
      if (model) continue;
      const direction =
        this.archerDirection === '5'
          ? { code: '5', mirror: false }
          : spriteView(
              Math.atan2(this.camera.position.x - figure.x, -this.camera.position.z - figure.y),
              figure.facing,
            );
      const view = this.archerAction === 'X' || this.archerAction === 'Z' ? '0' : direction.code;
      const id = `LOWRES/A_BOW2${this.archerAction}${view}.FLC`;
      const sequence = this.art.sequences.get(id)!;
      const frame =
        Math.floor((this.animationMs + figure.phase) / sequence.frameMs) % sequence.frames.length;
      const hd =
        this.archerMaterial === 'candidate' && id === archerTrial.sourceId && this.archerHdBatch;
      const batch = hd || this.archerBatch;
      const index = batch.figures.length;
      batch.figures.push(figure);
      batch.set(
        index,
        hd ? frame : this.archerOffsets[id]! + frame,
        figure,
        this.camera,
        figure.ground,
        direction.mirror,
      );
    }
    for (const batch of [this.archerBatch, this.archerHdBatch])
      if (batch) {
        batch.mesh.count = batch.figures.length;
        batch.mesh.instanceMatrix.needsUpdate = true;
        batch.rect.needsUpdate = true;
      }
  }
  async enterMovement() {
    if (this.sceneId !== 'BATLP0') return;
    if (!this.ready || !this.art) return;
    if (this.movementLoading) return this.movementLoading;
    this.movementLoading = (async () => {
      try {
        if (!this.movementBatch) {
          if (
            this.art!.pack.resources['WADS/BATLP0.WAD']?.sha256 !== BATTLEFIELD_SOURCES.wad ||
            this.art!.pack.resources['SCENES/BATLP0.SCN']?.sha256 !== BATTLEFIELD_SOURCES.scene ||
            this.art!.wad.sectors.some((s) => s.special !== 0) ||
            this.art!.scene.sections.find((s) => s.name === 'BtlExceptions')?.lines.join() !== '0'
          )
            throw Error(
              'Movement requires the qualified normal-terrain BATLP0 source fingerprint.',
            );
          const art = await loadBattlefieldArt(this.abort.signal, this.art);
          if (this.disposed) return;
          this.art = art;
          const images: SceneImage[] = [];
          for (const action of ['stand', 'march'] as const)
            for (const [view, id] of Object.entries(art.pack.movement![action])) {
              this.movementOffsets[action + view] = images.length;
              images.push(...art.sequences.get(id)!.frames);
            }
          this.movementBatch = billboardBatch(
            images,
            60,
            this.renderer.capabilities.maxTextureSize,
          );
          this.scene.add(this.movementBatch.mesh);
          for (const unit of this.movement.units)
            for (let n = 0; n < 15; n++) {
              const p = unitPosition(unit);
              this.movementBatch.figures.push({
                id: `${unit.id}/figure-${n}`,
                group: unit.id,
                label: `${unit.id} · Anuirean archers`,
                source: 'native:628 · strategic icon 3 · original S/M sequences',
                ...p,
                nativeType: 628,
                kind: 0,
                phase: n * 31,
                facing: unit.facing,
                ground: 0,
              });
            }
          this.movementBatch.mesh.count = 60;
        }
        this.releaseRoster();
        this.mode = 'movement';
        this.hideArcher();
        if (this.combatBatch) this.combatBatch.mesh.visible = false;
        if (this.combatMarkers) this.combatMarkers.visible = false;
        this.batches.forEach((b) => (b.mesh.visible = false));
        if (!this.guides) {
          this.guides = movementGuides();
          this.scene.add(this.guides.group);
        }
        this.movementBatch!.mesh.visible = true;
        this.guides.group.visible = true;
        this.controls.mouseButtons.LEFT = null;
        this.controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
        this.select(undefined);
        this.resetProfile();
        this.onMetrics(this.metrics());
      } catch (error) {
        if (!this.disposed) this.onError(String(error));
      }
    })().finally(() => {
      // Re-entry with a cached atlas has no await. Clear the assigned promise
      // after it settles so later fixture switches still release the prior art.
      this.movementLoading = undefined;
    });
    return this.movementLoading;
  }
  movementInfo() {
    return structuredClone({
      tick: this.movement.tick,
      units: this.movement.units,
      selected: this.movementIds,
      message:
        this.movement.tick >= MAX_REVIEW_TICKS
          ? 'Review tick budget reached; reopen the fixture.'
          : this.movementMessage,
      speed: this.speed,
      backlogMs: this.movementClock.backlogMs,
      preview: this.movementPreview,
    });
  }
  movementSnapshot() {
    return structuredClone(this.movement);
  }
  movementReplay() {
    return exportMovement(this.movementSnapshot());
  }
  async enterCombat(encounter: CombatEncounter, options?: {
    spectator?: true;
    material?: 'cards' | 'original';
    replay?: ReturnType<typeof exportCombat>;
  }) {
    if (encounter.version < 5 && this.sceneId !== 'BATLP0') return;
    if (!this.ready || !this.art) return;
    if (this.combatLoading) return this.combatLoading;
    this.combatLoading = (async () => {
      try {
        const fullRoster = encounter.version >= 4;
        const reuse = this.campaignImages && this.rosterSprites && !this.rosterRequest &&
          this.combat && this.combatMaterial === options?.material &&
          sameFieldRoster(this.combat.encounter, encounter);
        const replace = this.combat && (
          this.combat.encounter.version !== encounter.version ||
          (fullRoster && (this.mode === 'combat' ||
            JSON.stringify(this.combat.encounter) !== JSON.stringify(encounter)))
        );
        if ('scene' in encounter) {
          const layout = verifyCombatScene(this.art!, encounter);
          if (!this.art!.combatCards) {
            const start = performance.now();
            const cards = await loadBattlefieldCards(this.abort.signal);
            if (this.disposed) return;
            this.art!.combatCards = cards;
            this.art!.sourceBytes += cards.length;
            this.art!.loadMs += performance.now() - start;
          }
          if (this.mode !== 'combat') this.resetCamera();
          if (!reuse) this.setMode('sample');
          this.batches.forEach((batch) => (batch.mesh.visible = false));
          if (!this.guides) {
            this.guides = movementGuides(this.terrain!.floorAt, layout.cells);
            this.scene.add(this.guides.group);
          }
          this.guides.group.visible = true;
          this.controls.mouseButtons.LEFT = null;
          this.controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
        } else {
          // v1–v4 retain the original BATLP0-only source and movement guard.
          await this.enterMovement();
          if (!this.movementBatch || this.disposed) return;
        }
        if (fullRoster) this.paused = true;
        if (fullRoster && !this.battleEffects) {
          // A missing optional pack must never prevent an encounter from opening.
          const effectsStart = performance.now();
          const clips = await loadStrikeSequences(this.abort.signal, this.art!).catch(() => undefined);
          if (this.disposed) return;
          if (clips) {
            this.art!.sourceBytes += clips.sourceBytes;
            this.art!.decodedBytes += clips.decodedBytes;
          }
          this.battleEffects = new BattlefieldEffects(
            clips?.sequences ?? new Map(), this.renderer.capabilities.maxTextureSize,
          );
          this.scene.add(this.battleEffects.group);
          battleProbe()?.span('effects', effectsStart);
        }
        this.clearCombatPreview();
        if (replace) {
          this.battleEffects?.clear();
          const batch = this.combatBatch;
          if (batch) {
            this.scene.remove(batch.mesh);
            batch.mesh.dispose();
            batch.mesh.geometry.dispose();
            batch.mesh.material.dispose();
            batch.sheet.texture.dispose();
          }
          this.combatBatch = undefined;
          this.combatFormations = undefined;
          this.combatOriginal = 0;
          this.combat = this.previousCombat = undefined;
          this.combatOffsets = {};
          this.combatClock = new MovementClock();
          this.combatDeaths.clear();
          this.combatEndMs = 0;
          this.combatSelection = [];
          this.combatTarget = '';
          this.combatMessage = 'New isolated fixture; select a friendly unit and a target.';
        }
        if (!this.combatBatch && !this.combatFormations) {
          if (encounter.version < 5) {
            const art = await loadBattlefieldArt(
              this.abort.signal,
              this.art,
              true,
              encounter.version === 2 || encounter.version === 3,
            );
            if (this.disposed) return;
            this.art = art;
            if (art.pack.resources[art.pack.combat!.cards]?.sha256 !== CARD_SHA256)
              throw Error('Unqualified combat-card table');
          }
          if (!fullRoster) {
            const art = this.art!;
            const images: SceneImage[] = [];
            const ids =
              encounter.version !== 1
                ? Object.values(art.pack.mixedCombat!).flatMap((p) => [
                    ...Object.values(p.stand),
                    ...Object.values(p.march),
                    ...Object.values(p.attack),
                    p.expire,
                    p.dead,
                  ])
                : [
                    ...Object.values(art.pack.movement!.stand),
                    ...Object.values(art.pack.movement!.march),
                    ...Object.values(art.pack.actors[0]!.views),
                    art.pack.combat!.expire,
                    art.pack.combat!.dead,
                  ];
            for (const id of ids) {
              this.combatOffsets[id] = images.length;
              images.push(...art.sequences.get(id)!.frames);
            }
            this.combatBatch = billboardBatch(images, 120, this.renderer.capabilities.maxTextureSize);
            this.scene.add(this.combatBatch.mesh);
          }
          if (!this.combatMarkers)
            this.combatMarkers = new THREE.InstancedMesh(
              new THREE.RingGeometry(164, 171, 40),
              new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, depthTest: false }),
              60,
            );
          this.combatMarkers.frustumCulled = false;
          this.combatMarkers.renderOrder = 13;
          this.scene.add(this.combatMarkers);
        }
        if (!this.combat) {
          if (encounter.version < 7 && encounter.units.length > 8)
            throw Error('This renderer fixture supports at most eight units');
          this.combat = options?.replay
            ? replayCombat(options.replay, this.art!.combatCards!)
            : createCombat(encounter, this.art!.combatCards!);
          if (options?.replay && JSON.stringify(this.combat.encounter) !== JSON.stringify(encounter))
            throw Error('Different battle replay.');
          this.previousCombat = this.combat;
          if (options?.replay) {
            this.combatSelection = [];
            this.combatMessage = 'Saved battle restored. Resume when ready.';
          } else this.selectInitialCommander();
          if (fullRoster) this.combatFormations = this.createFormations(this.combat);
          else this.combatBatch!.figures = this.combat.units.flatMap((unit) =>
            Array.from({ length: 15 }, (_, n) => ({
              id: `${unit.id}/figure-${n}`,
              group: unit.id,
              label: unit.id,
              source: `native:${unit.nativeType} · original S/M/A/X/Z sequences`,
              ...unitPosition(unit),
              nativeType: unit.nativeType,
              kind: 0,
              phase: n * 31,
              facing: unit.facing,
              ground: 0,
            })),
          );
        }
        this.mode = 'combat';
        this.spectator = !!options?.spectator;
        if (this.spectator) {
          if (encounter.version !== 7 || !this.combat.homeAi || !this.combat.ai)
            throw Error('Two active AI captains are required.');
          this.controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
          if (this.guides) this.guides.group.visible = false;
          this.resetCamera();
        }
        if (this.movementBatch) this.movementBatch.mesh.visible = false;
        this.combatMarkers!.visible = true;
        if (this.combatBatch) {
          this.combatBatch.mesh.visible = true;
          this.combatBatch.mesh.count = this.combatBatch.figures.length;
        } else {
          this.combatMarkers!.count = 0;
          if (this.campaignImages) this.resetCamera();
          if (!reuse) await this.setCombatRoster(options?.material ?? 'original');
          if (this.disposed || this.mode !== 'combat') return;
        }
        this.select(undefined);
        this.resetProfile();
        this.lastTime = 0;
        this.onMetrics(this.metrics());
      } catch (error) {
        if (!this.disposed) this.onError(String(error));
      }
    })().finally(() => {
      this.combatLoading = undefined;
    });
    return this.combatLoading;
  }
  private createFormations(state: CombatState) {
    const start = performance.now();
    const result = new CombatFormations(state, state.encounter.version >= 5 ? this.terrain!.floorAt : undefined);
    battleProbe()?.span('formations', start);
    return result;
  }
  private selectInitialCommander() {
    if (!this.combat || this.combat.encounter.version < 6) return;
    const unit = this.combat.units.find(u => u.side === 'home' && u.commander && u.disposition === 'field');
    this.combatSelection = unit ? [unit.id] : [];
    if (this.combat.encounter.version === 7) {
      this.combatMessage = 'Resume for AI play. Turn off Home AI to give orders yourself.';
      return;
    }
    this.combatMessage = unit
      ? 'Select an opposing unit for orders or battle magic.'
      : 'Select a home unit and an opponent.';
  }
  combatInfo() {
    if (!this.combat) return;
    return structuredClone({
      version: this.combat.encounter.version,
      scene: this.sceneId,
      tick: this.combat.tick,
      commandCount: this.combat.inputs.length,
      effects: this.battleEffects?.info() ?? {
        active: 0, volleys: 0, spells: 0, impacts: 0, melee: 0, horses: 0, originalClips: 0,
      },
      units: this.combat.units,
      selected: this.combatSelected,
      selectedIds: this.combatSelection,
      preview: this.combatPreview,
      target: this.combatTarget,
      message: this.combatMessage,
      roster: this.mode === 'combat' && this.combatMaterial !== 'original',
      rosterMaterial: this.combatMaterial,
      rosterFallback: this.rosterRequest ? '' : this.combatFallback,
      rosterLoading: !!this.rosterRequest,
      rosterMessage: this.rosterRequest ? 'Loading ' + this.rosterLoadingLabel + '…' : this.rosterStatus,
      enhanced: this.rosterSprites?.enhanced ?? 0,
      original: this.combatOriginal + (this.rosterSprites?.original ?? 0),
      officers: this.rosterSprites?.officers ?? [],
      speed: this.speed,
      ai: this.combat.ai,
      homeAi: this.combat.homeAi ?? false,
      plans: this.combat.plans,
      phase: this.combat.phase,
      events: this.combat.events.slice(this.combat.encounter.version >= 4 ? -32 : -8),
      result: combatResult(this.combat),
    });
  }
  combatSnapshot() {
    return this.combat ? structuredClone(this.combat) : undefined;
  }
  combatReplay() {
    return this.combat ? exportCombat(this.combat) : undefined;
  }
  restoreCombat(input: unknown) {
    if (!this.combat || !this.art?.combatCards) throw Error('Battle presentation is not ready.');
    const restored = replayCombat(input, this.art.combatCards);
    if (JSON.stringify(restored.encounter) !== JSON.stringify(this.combat.encounter))
      throw Error('Different battle replay.');
    this.combat = this.previousCombat = restored;
    this.battleEffects?.clear();
    if (restored.encounter.version >= 4) this.combatFormations = this.createFormations(restored);
    this.clearCombatPreview();
    if (restored.encounter.version >= 5) {
      this.combatSelection = [];
      this.combatTarget = '';
      this.select(undefined);
    }
    this.combatClock = new MovementClock();
    this.combatDeaths.clear();
    this.combatEndMs = 0;
    this.combatMessage = 'Saved battle restored. Resume when ready.';
    this.setPaused(true);
    this.onMetrics(this.metrics());
  }
  retreatCombat() {
    this.submitCombat({ kind: 'retreat' });
  }
  resetCombat() {
    if (this.mode !== 'combat' || !this.combat) return;
    this.combat = createCombat(this.combat.encounter, this.combat.cards, this.combat.cardSha256);
    this.battleEffects?.clear();
    if (this.combat.encounter.version >= 4) {
      this.paused = true;
      this.combatFormations = this.createFormations(this.combat);
    }
    this.previousCombat = this.combat;
    this.combatClock = new MovementClock();
    this.combatDeaths.clear();
    this.combatEndMs = 0;
    this.combatSelection = [];
    this.clearCombatPreview();
    this.combatTarget = '';
    this.combatMessage = 'New isolated skirmish; select a friendly unit and a target.';
    this.selectInitialCommander();
    this.select(undefined);
    this.input();
    this.onMetrics(this.metrics());
  }
  private activeCombatIds(ids: string[]) {
    return [...new Set(ids)].filter((id) =>
      this.combat?.units.some((u) => u.id === id && u.side === 'home' && u.disposition === 'field'),
    );
  }
  private selectCombatGroup(ids: string[], add = false) {
    this.combatSelection = this.activeCombatIds(add ? [...this.combatSelection, ...ids] : ids);
    this.focusCombatSelection(this.combatSelected);
  }
  selectCombat(id: string, add = false) {
    if (this.mode !== 'combat') return;
    const unit = this.combat?.units.find((u) => u.id === id);
    if (!unit) return;
    if (unit.side === 'home') {
      if (this.terrainBattle && add && unit.disposition === 'field') {
        return this.selectCombatGroup(this.combatSelection.includes(id)
          ? this.combatSelection.filter((key) => key !== id)
          : [...this.combatSelection, id]);
      }
      this.combatSelection = [id];
    } else this.combatTarget = id;
    this.focusCombatSelection(id);
  }
  private focusCombatSelection(id: string) {
    this.clearCombatPreview();
    const unit = this.combat?.units.find((u) => u.id === id);
    this.select(unit && {
      id: unit.id,
      label: `${unit.id} · ${COMBAT_PROFILES[unit.strategicIcon]!.label}`,
      source: `native:${unit.nativeType} · icon ${unit.strategicIcon}`,
      ...unitPosition(unit),
    });
    this.input();
    this.onMetrics(this.metrics());
  }
  combatOrder(kind: 'engage' | 'shoot' | 'cast' | 'stop' | 'withdraw') {
    if (kind === 'stop' && this.terrainBattle && this.combatSelection.length > 1)
      return this.submitCombat({ kind: 'group-stop', ids: this.combatSelection });
    const unit = this.combatSelected,
      target = this.combatTarget;
    this.submitCombat(
      kind === 'cast'
        ? { kind, unit, target, spell: 137 }
        : kind === 'stop' || kind === 'withdraw'
          ? { kind, unit }
          : { kind, unit, target },
    );
  }
  /** Read-only checks for the campaign command grid. Use the same orders as scene clicks. */
  combatMoveCheck(target: number, append = false) {
    if (this.combat) return validateCombat(this.combat, this.combatDestination(target, append));
  }
  combatAttackOptions(target: string) {
    const state = this.combat, unit = this.combatSelected;
    if (!state) return;
    return {
      engage: validateCombat(state, { kind: 'engage', unit, target }).ok,
      shoot: validateCombat(state, { kind: 'shoot', unit, target }).ok,
    };
  }
  combatDeploymentProblem(cell:number): string|undefined {
    if(!this.combat) return 'Battle is not ready.';
    const check=validateCombat(this.combat,{kind:'deploy',unit:this.combatSelected,target:cell});
    return check.ok ? undefined : check.reason;
  }
  combatMove(target: number, append = false) {
    this.submitCombat(this.combatDestination(target, append));
  }
  private magicOrder(magic: number, itemId?: string): CombatCommand {
    return {
      kind: 'magic',
      unit: this.combatSelected,
      target: this.combatTarget,
      magic,
      ...(itemId !== undefined ? { itemId } : {}),
    };
  }
  combatMagicProblem(magic: number, itemId?: string) {
    if (!this.combat) return 'No active battle.';
    const result = validateCombat(this.combat, this.magicOrder(magic, itemId));
    return result.ok ? null : result.reason;
  }
  combatMagic(magic: number, itemId?: string) {
    this.submitCombat(this.magicOrder(magic, itemId));
  }
  private combatDestination(target: number, append: boolean): CombatCommand {
    if (this.terrainBattle && this.combatSelection.length > 1)
      return { kind: 'group-move', ids: this.combatSelection, target, append };
    const selected = this.combat?.units.find((u) => u.id === this.combatSelected);
    return selected?.disposition === 'reserve'
      ? { kind: 'deploy', unit: this.combatSelected, target }
      : { kind: 'move', unit: this.combatSelected, target, append };
  }
  private clearCombatPreview() {
    this.combatHover = undefined;
    this.combatPreview = undefined;
  }
  private refreshCombatPreview() {
    if (!this.combat || !this.combatHover) return;
    const { target, append } = this.combatHover;
    const check = validateCombat(this.combat, this.combatDestination(target, append));
    this.combatPreview = check.ok
      ? { ok: true, orders: check.orders ?? [
          { id: this.combatSelected, target, path: check.path ?? [target] },
        ] }
      : check;
  }
  previewCombatMove(target?: number, append = false) {
    if (!this.terrainBattle) return;
    if (target === undefined || !this.combatSelection.length) {
      if (!this.combatHover) return;
      this.clearCombatPreview();
    } else {
      if (target === this.combatHover?.target && append === this.combatHover.append)
        return this.combatPreview;
      this.combatHover = { target, append };
      this.refreshCombatPreview();
    }
    this.onMetrics(this.metrics());
    return this.combatPreview;
  }
  setCombatAi(enabled: boolean) {
    this.submitCombat({ kind: 'ai', enabled });
  }
  setCombatHomeAi(enabled: boolean) {
    this.submitCombat({ kind: 'home-ai', enabled });
  }
  private submitCombat(command: CombatCommand) {
    if (this.mode !== 'combat' || !this.combat) return;
    const next = issueCombat(this.combat, command);
    this.combat = next.state;
    if (this.combatSelection.length > 1)
      this.combatSelection = this.activeCombatIds(this.combatSelection);
    this.clearCombatPreview();
    // Deployment has no traversed edge. Its first rendered pose must use the new
    // cell even while paused; other units retain their interpolation history.
    if (next.result.ok && command.kind === 'deploy' && this.previousCombat) {
      const deployed = this.combat.units.find((u) => u.id === command.unit)!;
      this.previousCombat = {
        ...this.previousCombat,
        units: this.previousCombat.units.map((u) => (u.id === deployed.id ? deployed : u)),
      };
    }
    this.combatMessage = next.result.ok
      ? `${command.kind} accepted at tick ${this.combat.tick}`
      : next.result.reason;
    this.input();
    this.onMetrics(this.metrics());
  }
  private renderCombat(dt: number) {
    if (!this.combat || (!this.combatBatch && !this.rosterSprites)) return;
    const tick = this.combat.tick;
    this.combatClock.advance(
      this.wasHidden ? 0 : dt,
      this.speed,
      !this.paused && !document.hidden && this.combat.phase === 'running',
      () => {
        const start = performance.now();
        this.previousCombat = this.combat!;
        this.combat = stepCombat(this.combat!);
        this.simulationTimes.push(performance.now() - start);
        this.simulationTicks++;
        if (this.simulationTimes.length > 1800) this.simulationTimes.shift();
        if (this.combatFormations) return;
        for (const unit of this.combat.units) {
          const previous = this.previousCombat.units.find((u) => u.id === unit.id)!;
          for (let n = unit.strength; n < previous.strength; n++) {
            const p = unitPosition(unit);
            this.combatDeaths.set(`${unit.id}/figure-${n}`, {
              tick: this.combat.tick,
              x: p.x + ((n % 5) - 2) * 55,
              y: p.y + (Math.floor(n / 5) - 1) * 55,
            });
          }
        }
      },
    );
    this.wasHidden = false;
    if (this.terrainBattle && this.combat.tick !== tick) {
      if (this.combatSelection.length > 1)
        this.combatSelection = this.activeCombatIds(this.combatSelection);
      this.refreshCombatPreview();
    }
    const alpha = this.combatClock.alpha;
    // Conceding while paused disables Resume. Let terminal poses finish once,
    // including the last volley and horses, without ever advancing the battle.
    if (this.combat.phase === 'ended' && (!this.paused || this.combatFormations) && !document.hidden)
      this.combatEndMs = Math.min(6000, this.combatEndMs + dt * this.speed);
    this.rosterSprites?.begin();
    this.combatOriginal = 0;
    this.combatFormations?.render(
      this.combat,
      this.previousCombat!,
      alpha,
      this.combatEndMs,
      this.camera,
      this.rosterSprites!,
      this.combatRealms,
    );
    if (this.combatFormations)
      this.battleEffects?.render(this.combat, alpha, this.combatEndMs, this.camera,
        (x, y) => this.combatGround(x, y));
    this.combatBatch?.figures.forEach((figure, i) => {
      const unit = this.combat!.units.find((u) => u.id === figure.group)!,
        previous = this.previousCombat!.units.find((u) => u.id === unit.id)!;
      const a = unitPosition(
          previous.disposition === 'reserve' && unit.disposition === 'field' ? unit : previous,
        ),
        b = unitPosition(unit),
        n = i % 15,
        death = this.combatDeaths.get(figure.id);
      figure.x = death?.x ?? a.x + (b.x - a.x) * alpha + ((n % 5) - 2) * 55;
      figure.y = death?.y ?? a.y + (b.y - a.y) * alpha + (Math.floor(n / 5) - 1) * 55;
      figure.facing = unit.facing;
      const direction = spriteView(
        Math.atan2(this.camera.position.x - figure.x, -this.camera.position.z - figure.y),
        figure.facing,
      );
      let id: string, elapsed: number;
      const unitArt = this.art!.pack.mixedCombat?.[unit.nativeType];
      if (death) {
        const expire = this.art!.sequences.get(unitArt?.expire ?? this.art!.pack.combat!.expire)!;
        elapsed = (this.combat!.tick + alpha - death.tick) * TICK_MS + this.combatEndMs;
        id =
          elapsed < expire.frames.length * expire.frameMs
            ? expire.id
            : (unitArt?.dead ?? this.art!.pack.combat!.dead);
      } else if (unit.attackUntil > this.combat!.tick) {
        id = (unitArt?.attack ?? this.art!.pack.actors[0]!.views)[direction.code]!;
        elapsed = (this.combat!.tick + alpha - unit.attackStarted) * TICK_MS;
      } else {
        id = (unitArt ?? this.art!.pack.movement!)[unit.edge ? 'march' : 'stand'][direction.code]!;
        elapsed = (this.combat!.tick + alpha) * TICK_MS + figure.phase;
      }
      const sequence = this.art!.sequences.get(id)!,
        frame =
          death ||
          (this.combat!.encounter.version !== 1 &&
            unit.attackUntil > this.combat!.tick &&
            !unit.edge)
            ? Math.min(sequence.frames.length - 1, Math.floor(elapsed / sequence.frameMs))
            : Math.floor(elapsed / sequence.frameMs) % sequence.frames.length;
      // Removed survivors are hidden; casualty slots keep their original world location.
      const visible = !!death || (unit.disposition === 'field' && n < unit.initialStrength);
      const replaced = visible && this.rosterSprites?.show(
        unit.strategicIcon, this.combatRealms.get(unit.id)!, id, frame, figure,
        this.camera, !death && direction.mirror,
      );
      if (visible && !replaced) this.combatOriginal++;
      this.combatBatch!.set(
        i,
        this.combatOffsets[id]! + frame,
        figure,
        this.camera,
        !visible || replaced ? -10000 : 0,
        death ? false : direction.mirror,
      );
    });
    this.rosterSprites?.finish();
    if (this.combatBatch) {
      this.combatBatch.mesh.visible = !this.rosterSprites || this.combatOriginal > 0;
      this.combatBatch.mesh.boundingSphere = null;
      this.combatBatch.mesh.instanceMatrix.needsUpdate = true;
      this.combatBatch.rect.needsUpdate = true;
    }
    const active = this.combat.units.filter((u) => u.disposition === 'field');
    this.guides!.update(
      { units: active },
      this.combatSelection,
      this.combatPreview,
      (_state, id, target, from) => {
        const unit = this.combat!.units.find((u) => u.id === id)!;
        return combatRoute(this.combat!, unit, target, unit.intent, from);
      },
      !this.combatFormations,
    );
    const object = new THREE.Object3D();
    this.combatMarkers!.count = active.length;
    active.forEach((u, i) => {
      const p = unitPosition(u);
      object.position.set(p.x, this.combatGround(p.x, p.y) + 3, -p.y);
      object.rotation.x = -Math.PI / 2;
      if (this.combatFormations) {
        const { rows, columns } = COMBAT_PROFILES[u.strategicIcon]!;
        const { width, depth } = rosterFootprint(u.strategicIcon, columns, rows);
        object.scale.set(width / 171, depth / 171, 1);
      }
      object.updateMatrix();
      this.combatMarkers!.setMatrixAt(i, object.matrix);
      const selected = this.combatFormations && (u.id === this.selected?.id ||
        (!this.spectator && this.combatSelection.includes(u.id)));
      this.combatMarkers!.setColorAt(i, new THREE.Color(selected ? 0xf3d58b :
        u.side === 'home' ? 0x8fd5ef : 0xe26e54));
    });
    for (const officer of this.rosterSprites?.officers ?? []) {
      if (officer.pose === 'X0' || officer.pose === 'Z0') continue;
      const i = this.combatMarkers!.count++;
      object.position.set(officer.x, officer.ground + 3, -officer.y);
      object.scale.set(0.25, 0.25, 1);
      object.updateMatrix();
      this.combatMarkers!.setMatrixAt(i, object.matrix);
      this.combatMarkers!.setColorAt(i, new THREE.Color(0xffd568));
    }
    this.combatMarkers!.instanceMatrix.needsUpdate = true;
    if (this.combatMarkers!.instanceColor) this.combatMarkers!.instanceColor.needsUpdate = true;
    const selected = this.combat.units.find((u) => u.id === this.selected?.id);
    if (selected && this.selected) {
      Object.assign(this.selected, unitPosition(selected));
      const { x, y } = this.selected;
      this.selectionRing.position.set(x, this.combatGround(x, y) + 3, -y);
      this.selectionRing.visible = !this.combatFormations && selected.disposition === 'field';
    }
  }
  setSpeed(speed: 0.5 | 1 | 2) {
    if ([0.5, 1, 2].includes(speed)) this.speed = speed;
    this.input();
    this.onMetrics(this.metrics());
  }
  selectUnits(ids: string[], append = false) {
    const valid = ids.filter((id) =>
      this.movement.units.some((u) => u.id === id && u.side === 'home'),
    );
    this.movementIds = append
      ? [...new Set([...this.movementIds, ...valid])].sort()
      : [...new Set(valid)].sort();
    const u = this.movement.units.find((u) => u.id === this.movementIds[0]);
    if (u)
      this.select({
        id: u.id,
        label: 'Anuirean archers',
        source: 'native:628 · icon 3',
        ...unitPosition(u),
      });
    else this.select(undefined);
    this.movementPreview = undefined;
    this.previewCommand = undefined;
    this.input();
    this.onMetrics(this.metrics());
  }
  previewMove(target: number, append = false) {
    const command: MovementCommand = { kind: 'move', ids: this.movementIds, target, append };
    if (JSON.stringify(command) === JSON.stringify(this.previewCommand))
      return this.movementPreview;
    this.previewCommand = command;
    this.movementPreview = planMovement(this.movement, command);
    this.onMetrics(this.metrics());
    return this.movementPreview;
  }
  orderMove(target: number, append = false) {
    this.submitMovement({ kind: 'move', ids: this.movementIds, target, append });
  }
  stopMovement() {
    this.submitMovement({ kind: 'stop', ids: this.movementIds });
  }
  private submitMovement(command: MovementCommand) {
    if (this.mode !== 'movement') return;
    const next = issueMovement(this.movement, command);
    this.movement = next.state;
    this.movementMessage = next.result.ok
      ? command.kind === 'stop'
        ? 'Stop accepted; any active step finishes before releasing its reservation.'
        : `${command.append ? 'Queued' : 'Ordered'}: ${next.result.orders.map((o) => `${o.id} → ${o.target + 1}`).join(', ')}`
      : next.result.reason;
    this.movementPreview = undefined;
    this.previewCommand = undefined;
    this.input();
    this.onMetrics(this.metrics());
  }
  projectCells() {
    const r = this.renderer.domElement.getBoundingClientRect();
    return Array.from({ length: 15 }, (_, cell) => {
      const at = cellPosition(cell),
        p = new THREE.Vector3(at.x, this.combatGround(at.x, at.y), -at.y).project(this.camera);
      return { cell, x: r.left + ((p.x + 1) * r.width) / 2, y: r.top + ((1 - p.y) * r.height) / 2 };
    });
  }
  focus = () => {
    const { x, y } = this.selected ?? { x: 0, y: 0 };
    const target = new THREE.Vector3(x, this.combatGround(x, y), -y);
    const officer = this.combat?.units.find(u => u.id === this.selected?.id)?.commander;
    const actor = officer && this.rosterSprites?.officers.find(o => o.id === officer.character.id);
    if (actor) target.lerp(new THREE.Vector3(actor.x, actor.ground + 45, -actor.y), 0.6);
    this.controls.target.copy(target);
    this.camera.position.copy(target).add(new THREE.Vector3(430, 310, 650));
    this.controls.update();
  };
  rotate = (direction: number) => {
    this.camera.position
      .sub(this.controls.target)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), (direction * Math.PI) / 8)
      .add(this.controls.target);
    this.controls.update();
  };
  setPaused(paused: boolean) {
    if (this.spectator && this.paused && !paused) this.lastTime = 0;
    this.paused = paused;
    this.input();
    this.onMetrics(this.metrics());
  }
  resetProfile() {
    this.frameTimes = [];
    this.cpuTimes = [];
    this.inputTimes = [];
    this.frames = 0;
    this.simulationTimes = [];
    this.simulationTicks = 0;
    this.lastTime = 0;
  }
  private keyDown = (event: KeyboardEvent) => {
    if (event.key.toLowerCase() === 'f') {
      event.preventDefault();
      this.focus();
    }
    if (event.key.toLowerCase() === 'r') {
      event.preventDefault();
      this.resetCamera();
    }
    if (event.key.toLowerCase() === 'q' || event.key.toLowerCase() === 'e') {
      event.preventDefault();
      this.rotate(event.key.toLowerCase() === 'q' ? -1 : 1);
    }
    const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    const dz = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (dx || dz) {
      event.preventDefault();
      const movement = new THREE.Vector3(dx * 120, 0, dz * 120).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        this.controls.getAzimuthalAngle(),
      );
      this.camera.position.add(movement);
      this.controls.target.add(movement);
      this.controls.update();
    }
  };
  private pointerDown = (event: PointerEvent) => {
    if (this.spectator || (this.campaignImages && this.combatLoading)) return;
    if (
      event.button === 0 ||
      ((this.mode === 'movement' || this.mode === 'combat') && event.button === 2)
    ) {
      this.down = { x: event.clientX, y: event.clientY, button: event.button };
      this.renderer.domElement.setPointerCapture(event.pointerId);
      this.renderer.domElement.focus({ preventScroll: true });
    }
  };
  private boxedUnits(down: { x: number; y: number }, event: PointerEvent) {
    return this.projectFigures(true)
      .filter(
        (f) =>
          f.x >= Math.min(down.x, event.clientX) &&
          f.x <= Math.max(down.x, event.clientX) &&
          f.y >= Math.min(down.y, event.clientY) &&
          f.y <= Math.max(down.y, event.clientY),
      )
      .map((f) => f.id.slice(0, f.id.lastIndexOf('/figure-')));
  }
  private pointerUp = (event: PointerEvent) => {
    if (!this.down || event.button !== this.down.button) return;
    const click = Math.hypot(event.clientX - this.down.x, event.clientY - this.down.y) < 5;
    const down = this.down;
    this.down = undefined;
    this.box.style.display = 'none';
    if (this.mode === 'combat') {
      if (click && event.button === 2) {
        const p = this.groundAt(event.clientX, event.clientY);
        this.combatMove(p ? (groundCell(p.x, p.y) ?? -1) : -1, event.shiftKey);
      } else if (click && event.button === 0) {
        this.pick(event.clientX, event.clientY);
        if (this.selected?.group) this.selectCombat(this.selected.group, event.shiftKey);
        else if (this.terrainBattle && !event.shiftKey) this.selectCombatGroup([]);
      } else if (this.terrainBattle && event.button === 0) {
        this.selectCombatGroup(this.boxedUnits(down, event), event.shiftKey);
      }
      return;
    }
    if (this.mode === 'movement') {
      if (event.button === 2 && click) {
        const ground = this.groundAt(event.clientX, event.clientY);
        this.orderMove(ground ? (groundCell(ground.x, ground.y) ?? -1) : -1, event.shiftKey);
      } else if (event.button === 0) {
        if (click) {
          this.pick(event.clientX, event.clientY);
          const id = this.selected?.group;
          if (id) this.selectUnits([id], event.shiftKey);
          else if (!event.shiftKey) this.selectUnits([]);
        } else {
          this.selectUnits(this.boxedUnits(down, event), event.shiftKey);
        }
      }
      return;
    }
    if (click) {
      this.input();
      this.pick(event.clientX, event.clientY);
    }
  };
  private pointerCancel = () => {
    this.down = undefined;
    this.box.style.display = 'none';
    this.clearCombatPreview();
  };
  private pointerLeave = () => {
    if (this.terrainBattle) this.previewCombatMove();
  };
  private visibilityChanged = () => {
    this.wasHidden = true;
    this.lastTime = 0;
    this.pointerCancel();
  };
  private pointerMove = (event: PointerEvent) => {
    if (this.spectator) return;
    if (this.mode !== 'movement' && !this.terrainBattle) return;
    if (this.down?.button === 0) {
      const r = this.host.getBoundingClientRect();
      const sx = this.host.clientWidth / r.width, sy = this.host.clientHeight / r.height;
      Object.assign(this.box.style, {
        display: 'block',
        left: `${(Math.min(this.down.x, event.clientX) - r.left) * sx}px`,
        top: `${(Math.min(this.down.y, event.clientY) - r.top) * sy}px`,
        width: `${Math.abs(this.down.x - event.clientX) * sx}px`,
        height: `${Math.abs(this.down.y - event.clientY) * sy}px`,
      });
    } else if (!this.down && this.terrainBattle && this.combatSelection.length) {
      const p = this.groundAt(event.clientX, event.clientY);
      this.previewCombatMove(p && groundCell(p.x, p.y), event.shiftKey);
    } else if (!this.down && this.mode === 'movement' && this.movementIds.length) {
      const p = this.groundAt(event.clientX, event.clientY);
      this.previewMove(p ? (groundCell(p.x, p.y) ?? -1) : -1, event.shiftKey);
    }
  };
  private groundAt(x: number, y: number) {
    if (!this.terrain) return;
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2);
    this.ray.setFromCamera(this.pointer, this.camera);
    const p = this.ray.intersectObjects(this.terrain.floors)[0]?.point;
    return p ? { x: p.x, y: -p.z } : undefined;
  }
  private doubleClick = () => this.focus();
  private pick(x: number, y: number) {
    if (!this.terrain) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((x - rect.left) / rect.width) * 2 - 1,
      (-(y - rect.top) / rect.height) * 2 + 1,
    );
    this.ray.setFromCamera(this.pointer, this.camera);
    if (this.mode === 'archer' && this.archerModel?.root.visible) {
      if (this.ray.intersectObject(this.archerModel.root, true).length) {
        this.select(this.archerFigures[0]);
        return;
      }
    }
    const scenery = this.terrainBattle ? undefined : this.activeScenery();
    const batches = [...this.activeBatches(), ...(scenery ? [scenery] : [])];
    for (const hit of this.ray.intersectObjects(batches.map((b) => b.mesh))) {
      if (hit.instanceId === undefined || !hit.uv) continue;
      const batch = batches.find((b) => b.mesh === hit.object)!,
        f = batch.current[hit.instanceId]!;
      if (!f) continue;
      const figure = batch.figures[hit.instanceId];
      if (this.terrainBattle && figure && 'death' in figure && figure.death) continue;
      const r = batch.rect,
        u = r.getX(hit.instanceId) + hit.uv.x * r.getZ(hit.instanceId),
        v = r.getY(hit.instanceId) + hit.uv.y * r.getW(hit.instanceId);
      const px = Math.max(0, Math.min(f.image.width - 1, Math.floor(u * batch.sheet.width - f.x)));
      const py = Math.max(
        0,
        Math.min(f.image.height - 1, Math.floor(v * batch.sheet.height - f.y)),
      );
      if (batch.alphaAt(hit.instanceId, px, py) < 255 * batch.mesh.material.alphaTest) continue;
      this.select(figure);
      return;
    }
    if (this.terrainBattle) return this.select(undefined);
    const ground = this.ray.intersectObjects(this.terrain.floors)[0];
    if (ground)
      this.select({
        id: `${this.sceneId}/SECTORS/${ground.object.userData.sector}`,
        label: `Ground · sector ${ground.object.userData.sector}`,
        source: `WADS/${this.sceneId}.WAD · original map units`,
        x: ground.point.x,
        y: -ground.point.z,
      });
  }
  private select(selection: ReviewSelection | undefined) {
    this.selected = selection;
    this.selectionRing.visible = !!selection && this.mode !== 'movement';
    if (selection) {
      const { x, y } = selection;
      const ground = this.mode === 'roster' ? this.terrain!.floorAt(x, y) : this.combatGround(x, y);
      this.selectionRing.position.set(x, ground + 3, -y);
    }
    this.onSelection(selection);
  }
  private tick = (now: number) => {
    if (this.disposed || !this.art || !this.terrain) return;
    // No sample actors or empty full-speed renders behind the campaign loading screen.
    if (this.campaignImages && (!this.rosterSprites ||
      (this.paused && this.rosterRequest && this.pendingInput === undefined && now - this.lastTime < 150))) {
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    // Keep an idle spectator tab light. Resume with a fresh simulation clock.
    if (this.spectator && (this.paused || this.combatEndMs >= 6000) &&
      this.pendingInput === undefined && now - this.lastTime < 250) {
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    const begin = performance.now(),
      dt = this.lastTime ? now - this.lastTime : 0;
    this.lastTime = now;
    if (this.battleEffects)
      this.battleEffects.group.visible = this.mode === 'combat' && !!this.combatFormations;
    if (this.mode === 'combat') this.renderCombat(dt);
    if (this.mode === 'movement') {
      this.movementClock.advance(
        this.wasHidden ? 0 : dt,
        this.speed,
        !this.paused && !document.hidden,
        () => {
          const start = performance.now();
          this.previousMovement = this.movement;
          this.movement = stepMovement(this.movement);
          this.simulationTimes.push(performance.now() - start);
          this.simulationTicks++;
          if (this.previewCommand)
            this.movementPreview = planMovement(this.movement, this.previewCommand);
          if (this.simulationTimes.length > 1800) this.simulationTimes.shift();
        },
      );
      this.wasHidden = false;
      const alpha = this.movementClock.alpha;
      this.movementBatch!.figures.forEach((figure, i) => {
        const unit = this.movement.units.find((u) => u.id === figure.group)!,
          previous = this.previousMovement.units.find((u) => u.id === unit.id)!;
        const a = unitPosition(previous),
          b = unitPosition(unit),
          n = i % 15;
        figure.x = a.x + (b.x - a.x) * alpha + ((n % 5) - 2) * 55;
        figure.y = a.y + (b.y - a.y) * alpha + (Math.floor(n / 5) - 1) * 55;
        figure.facing = unit.facing;
        const action = unit.edge ? 'march' : 'stand';
        const direction = spriteView(
          Math.atan2(this.camera.position.x - figure.x, -this.camera.position.z - figure.y),
          figure.facing,
        );
        const sequence = this.art!.sequences.get(
          this.art!.pack.movement![action][direction.code]!,
        )!;
        const frame =
          Math.floor(((this.movement.tick + alpha) * TICK_MS + figure.phase) / sequence.frameMs) %
          sequence.frames.length;
        this.movementBatch!.set(
          i,
          this.movementOffsets[action + direction.code]! + frame,
          figure,
          this.camera,
          0,
          direction.mirror,
        );
      });
      this.movementBatch!.mesh.instanceMatrix.needsUpdate = true;
      this.movementBatch!.rect.needsUpdate = true;
      this.guides!.update(this.movement, this.movementIds, this.movementPreview);
      const selectedUnit = this.movement.units.find((u) => u.id === this.selected?.id);
      if (this.selected && selectedUnit) Object.assign(this.selected, unitPosition(selectedUnit));
    }
    if (!this.paused) {
      if (this.mode === 'roster' && this.rosterPose) {
        if (!document.hidden && dt > 0) {
          const next = advanceRosterPlayback(this.animationMs, this.rosterLagMs, dt, this.rosterPose.frameMs);
          this.animationMs = next.elapsedMs;
          this.rosterLagMs = next.lagMs;
        }
      } else this.animationMs += dt;
    }
    if (this.mode === 'archer') this.renderArcher();
    if (this.mode === 'roster' && this.rosterActors && this.rosterSprites)
      this.rosterPose = this.rosterSprites.inspect(this.rosterActors.figures, this.camera, this.animationMs);
    if (dt > 0 && !document.hidden) {
      this.frameTimes.push(dt);
      if (this.frameTimes.length > 1800) this.frameTimes.shift();
    }
    this.batches.forEach((batch, kind) => {
      if (this.mode !== 'sample' && this.mode !== 'stress') return;
      const actor = this.art!.pack.actors[kind]!;
      batch.figures.forEach((figure, i) => {
        const direction = spriteView(
          Math.atan2(this.camera.position.x - figure.x, -this.camera.position.z - figure.y),
          figure.facing,
        );
        const sequence = this.art!.sequences.get(actor.views[direction.code]!)!;
        const frame =
          Math.floor((this.animationMs + figure.phase) / sequence.frameMs) % sequence.frames.length;
        batch.set(
          i,
          this.spriteOffsets[kind]![direction.code]! + frame,
          figure,
          this.camera,
          figure.ground,
          direction.mirror,
        );
      });
      batch.mesh.instanceMatrix.needsUpdate = true;
      batch.rect.needsUpdate = true;
    });
    const scenery = this.activeScenery()!;
    // Scenery is fixed. Only the horizontal eye position turns its billboards.
    const { x, z } = this.camera.position;
    if (this.sceneryView?.batch !== scenery || this.sceneryView.x !== x || this.sceneryView.z !== z) {
      scenery.figures.forEach((figure, i) =>
        scenery.set(i, figure.phase, figure, this.camera, figure.ground),
      );
      scenery.mesh.instanceMatrix.needsUpdate = true;
      scenery.rect.needsUpdate = true;
      this.sceneryView = { batch: scenery, x, z };
    }
    this.groundDetail?.update(this.activeBatches());
    // The retail panorama is a backdrop, not terrain beyond the WAD. Keep its horizon
    // level for an elevated review camera; retain azimuth and the original panel order.
    const direction = this.camera.getWorldDirection(new THREE.Vector3());
    const level = new THREE.Vector3(direction.x, 0, direction.z).normalize();
    // The highest painted summit sits 32 degrees above the panorama midpoint.
    // Register the ridge below the top of the 48-degree vertical field of view.
    if (this.environmentMode === 'varied' && this.sceneId[4] === 'M')
      level.setY(Math.tan(THREE.MathUtils.degToRad(14))).normalize();
    this.sky.position.copy(this.camera.position);
    this.sky.material.envMapRotation.setFromQuaternion(
      new THREE.Quaternion().setFromUnitVectors(level, direction),
    );
    this.renderer.render(this.scene, this.camera);
    if (this.mode === 'combat' && this.rosterSprites?.drawn)
      battleProbe()?.rendered(this.renderer.domElement, this.rosterSprites.enhanced > 0,
        this.environmentMode === 'varied', this.camera.position.toArray());
    this.frames++;
    if (!this.firstFrameMs) this.firstFrameMs = performance.now() - this.started;
    this.cpuTimes.push(performance.now() - begin);
    if (this.cpuTimes.length > 1800) this.cpuTimes.shift();
    if (this.pendingInput !== undefined) {
      this.inputTimes.push(performance.now() - this.pendingInput);
      this.pendingInput = undefined;
    }
    if (now - this.lastUi > 750) {
      this.lastUi = now;
      this.onMetrics(this.metrics());
    }
    this.frame = requestAnimationFrame(this.tick);
  };
  metrics(): ReviewMetrics {
    const textures = new Set<THREE.Texture>(),
      geometries = new Set<THREE.BufferGeometry>();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
        geometries.add(object.geometry);
        const ms = Array.isArray(object.material) ? object.material : [object.material];
        for (const m of ms)
          for (const value of Object.values(m))
            if (value instanceof THREE.Texture) textures.add(value);
        if (object instanceof THREE.SkinnedMesh && object.skeleton.boneTexture)
          textures.add(object.skeleton.boneTexture);
      }
    });
    for (const texture of this.terrain?.textures.values() ?? []) textures.add(texture);
    for (const texture of this.environmentTextures.values()) textures.add(texture);
    if (this.originalSky) textures.add(this.originalSky);
    if (this.hdSky) textures.add(this.hdSky);
    let textureBytesEstimate = 0,
      geometryBytes = 0;
    const pixelBuffers = new Set<ArrayBufferLike>();
    this.battleEffects?.collectPixels(pixelBuffers);
    for (const image of this.art?.images.values() ?? []) pixelBuffers.add(image.rgba.buffer);
    for (const s of this.art?.sequences.values() ?? [])
      for (const f of s.frames) pixelBuffers.add(f.rgba.buffer);
    for (const f of this.archerArt?.sequence.frames ?? []) pixelBuffers.add(f.rgba.buffer);
    // Roster picking uses the atlas data counted with the textures below.
    for (const image of this.environmentArt?.images.values() ?? [])
      pixelBuffers.add(image.rgba.buffer);
    for (const t of textures) {
      const image = t.image as { width: number; height: number; data?: Uint8Array };
      // Bone textures use float components; their typed storage is larger than RGBA8.
      const baseBytes = image.data?.byteLength ?? image.width * image.height * 4;
      textureBytesEstimate += baseBytes * (t.generateMipmaps ? 4 / 3 : 1);
      if (image.data) pixelBuffers.add(image.data.buffer);
    }
    for (const g of geometries) {
      for (const a of Object.values(g.attributes)) geometryBytes += a.array.byteLength;
      for (const attrs of Object.values(g.morphAttributes))
        for (const a of attrs ?? []) geometryBytes += a.array.byteLength;
      geometryBytes += g.index?.array.byteLength ?? 0;
    }
    for (const b of [
      ...this.batches,
      ...(this.scenery ? [this.scenery] : []),
      ...(this.hdScenery ? [this.hdScenery] : []),
      ...(this.movementBatch ? [this.movementBatch] : []),
      ...(this.combatBatch ? [this.combatBatch] : []),
      ...(this.archerBatch ? [this.archerBatch] : []),
      ...(this.archerHdBatch ? [this.archerHdBatch] : []),
      ...(this.rosterSprites?.batches ?? []),
    ])
      geometryBytes += b.mesh.instanceMatrix.array.byteLength;
    if (this.groundDetail)
      geometryBytes += this.groundDetail.shadows.instanceMatrix.array.byteLength;
    return {
      ready: this.ready,
      mode: this.mode,
      archer: this.mode === 'archer' ? this.archerInfo() : undefined,
      roster: this.mode === 'roster' ? this.rosterInfo() : undefined,
      environment: this.environmentInfo(),
      figures: this.mode === 'roster' ? (this.rosterActors?.figures.length ?? 0) :
        this.mode === 'archer'
          ? this.archerFigures.length
          : this.mode === 'combat'
            ? (this.combatFormations?.capacity ?? this.combatBatch?.figures.length ?? 0)
            : this.mode === 'movement'
              ? 60
              : this.batches.reduce((n, b) => n + b.figures.length, 0),
      groups: this.mode === 'roster' ? (this.rosterActors?.groups ?? 0) :
        this.mode === 'archer'
          ? this.archerCrowd
            ? 30
            : 1
          : this.mode === 'combat'
            ? (this.combat?.units.length ?? 0)
            : this.mode === 'movement'
              ? 4
              : this.mode === 'stress'
                ? 30
                : 3,
      simulationCpuMs: percentiles(this.simulationTimes),
      simulationTicks: this.simulationTicks,
      movement: this.mode === 'movement' ? this.movementInfo() : undefined,
      combat: this.mode === 'combat' ? this.combatInfo() : undefined,
      frameCount: this.frames,
      frameMs: percentiles(this.frameTimes),
      renderCpuMs: percentiles(this.cpuTimes),
      inputMs: percentiles(this.inputTimes),
      inputSamples: this.inputTimes.length,
      retainedPixelBytes: [...pixelBuffers].reduce((n, b) => n + b.byteLength, 0),
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      textureBytesEstimate,
      geometryBytes,
      sourceBytes: (this.art?.sourceBytes ?? 0) + (this.archerArt?.sourceBytes ?? 0) + (this.rosterSprites?.sourceBytes ?? 0),
      decodedBytes: (this.art?.decodedBytes ?? 0) + (this.archerArt?.decodedBytes ?? 0) + (this.rosterSprites?.decodedBytes ?? 0),
      loadMs: (this.art?.loadMs ?? 0) + (this.archerArt?.loadMs ?? 0) + (this.rosterSprites?.loadMs ?? 0),
      decodeMs: (this.art?.decodeMs ?? 0) + (this.archerArt?.decodeMs ?? 0),
      firstFrameMs: this.firstFrameMs,
      backend: this.backend,
      maxTextureSize: this.renderer.capabilities.maxTextureSize,
      camera: { position: this.camera.position.toArray(), target: this.controls.target.toArray() },
      viewport: [this.host.clientWidth, this.host.clientHeight],
      dpr: this.renderer.getPixelRatio(),
      floorArea: this.terrain?.floorArea ?? 0,
      wallCount: this.terrain?.wallCount ?? 0,
      resources: Object.keys(this.art?.pack.resources ?? {}).length,
      animations: this.art?.sequences.size ?? 0,
      animatedFrames: [...(this.art?.sequences.values() ?? [])].reduce(
        (n, s) => n + s.frames.length,
        0,
      ),
      animationTimeMs: this.animationMs,
      paused: this.paused,
      disposed: this.disposed,
    };
  }
  diagnostics() {
    return [
      ...(this.art?.pack.unsupported ?? []),
      ...(this.mode === 'archer' ? archerTrial.unsupported : []),
    ];
  }
  private activeBatches() {
    if (this.mode === 'roster' || (this.mode === 'combat' && (this.rosterSprites || this.combatFormations)))
      return [...(this.rosterSprites?.batches ?? []), ...(this.mode === 'combat' && this.combatBatch ? [this.combatBatch] : [])]
        .filter((b) => b.mesh.visible);
    if (this.mode === 'archer')
      return [this.archerBatch, this.archerHdBatch].filter(
        (b): b is Batch => !!b && b.mesh.visible,
      );
    return this.mode === 'combat' && this.combatBatch
      ? [this.combatBatch]
      : this.mode === 'movement' && this.movementBatch
        ? [this.movementBatch]
        : this.batches;
  }
  animationSamples() {
    return this.activeBatches().flatMap((b) =>
      b.figures.map((f, i) => ({
        id: f.id,
        source: b.mesh.name,
        atlasRect: Array.from(b.rect.array.slice(i * 4, i * 4 + 4)),
      })),
    );
  }
  /** Review automation uses real projected identities, not hard-coded screen coordinates. */
  projectFigures(livingOnly = false) {
    if (this.mode === 'archer' && this.archerModel?.root.visible) {
      const figure = this.archerFigures[0]!,
        r = this.renderer.domElement.getBoundingClientRect();
      const p = new THREE.Vector3(figure.x, figure.ground + 42, -figure.y).project(this.camera);
      return [
        {
          id: figure.id,
          x: r.left + ((p.x + 1) * r.width) / 2,
          y: r.top + ((1 - p.y) * r.height) / 2,
        },
      ];
    }
    return this.activeBatches().flatMap((b) =>
      b.figures.flatMap((f, i) => {
        if (livingOnly && 'death' in f && f.death) return [];
        const matrix = new THREE.Matrix4();
        b.mesh.getMatrixAt(i, matrix);
        const p = new THREE.Vector3().setFromMatrixPosition(matrix).project(this.camera),
          r = this.renderer.domElement.getBoundingClientRect();
        return {
          id: f.id,
          x: r.left + ((p.x + 1) * r.width) / 2,
          y: r.top + ((1 - p.y) * r.height) / 2,
        };
      }),
    );
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.ready = false;
    this.abort.abort();
    this.releaseRoster();
    this.rosterLibrary = undefined;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.controls.removeEventListener('change', this.cameraChanged);
    this.controls.dispose();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.pointerDown);
    canvas.removeEventListener('pointerup', this.pointerUp);
    canvas.removeEventListener('pointermove', this.pointerMove);
    canvas.removeEventListener('pointerleave', this.pointerLeave);
    canvas.removeEventListener('pointercancel', this.pointerCancel);
    document.removeEventListener('visibilitychange', this.visibilityChanged);
    this.box.remove();
    canvas.removeEventListener('dblclick', this.doubleClick);
    canvas.removeEventListener('keydown', this.keyDown);
    canvas.removeEventListener('wheel', this.input);
    canvas.removeEventListener('webglcontextlost', this.contextLost);
    this.archerModel?.dispose();
    this.archerModel = undefined;
    this.archerAnatomy = undefined;
    this.clearGroundDetail();
    const textures = new Set<THREE.Texture>(),
      materials = new Set<THREE.Material>(),
      geometries = new Set<THREE.BufferGeometry>();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
        geometries.add(o.geometry);
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          materials.add(m);
          if ('map' in m && m.map instanceof THREE.Texture) textures.add(m.map);
        }
        if (o instanceof THREE.InstancedMesh) o.dispose();
      }
    });
    for (const texture of this.terrain?.textures.values() ?? []) textures.add(texture);
    for (const texture of this.environmentTextures.values()) textures.add(texture);
    if (this.originalSky) textures.add(this.originalSky);
    if (this.hdSky) textures.add(this.hdSky);
    textures.forEach((t) => t.dispose());
    materials.forEach((m) => m.dispose());
    geometries.forEach((g) => g.dispose());
    this.scene.clear();
    this.sky.material.envMap = null;
    this.batches = [];
    this.movementBatch = undefined;
    this.combatBatch = undefined;
    this.combatFormations = undefined;
    this.archerBatch = undefined;
    this.archerHdBatch = undefined;
    this.archerArt = undefined;
    this.archerFigures = [];
    this.combatMarkers = undefined;
    this.battleEffects = undefined;
    this.combatDeaths.clear();
    this.combat = undefined;
    this.previousCombat = undefined;
    this.guides = undefined;
    this.previewCommand = undefined;
    this.scenery = undefined;
    this.hdScenery = undefined;
    this.sceneryView = undefined;
    this.environmentArt = undefined;
    this.environmentBindings = [];
    this.environmentTextures.clear();
    this.originalSky = undefined;
    this.hdSky = undefined;
    this.art = undefined;
    this.terrain = undefined;
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    canvas.remove();
  }
}
